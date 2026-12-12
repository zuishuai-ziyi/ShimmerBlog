import crypto from 'node:crypto';
import {
  generateAuthenticationOptions,
  generateRegistrationOptions,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
} from '@simplewebauthn/server';
import { pool } from '../db.js';
import {
  passkeyEnabled,
  passkeyRpId,
  passkeyMaxPerUser,
  passkeyRequireUv,
  webOrigin,
} from './settings.js';

/**
 * 通行密钥（WebAuthn/FIDO2）服务层。
 *
 * challenge 存单实例内存 Map（与 oauthStates 同思路）：150 秒有效、单次使用，用完即删。
 * 选项 JSON 本身不下发额外的 state token——challenge 就是防重放凭据，验证时按 Map 删除即完成单次消费。
 */

const CHALLENGE_TTL_MS = 150 * 1000;

/** 注册 challenge -> { userId, expires, requireUv }（登录态注册，必属于某用户） */
const registerChallenges = new Map();
/** 登录 challenge -> { userId: number | null, expires }（usernameless 登录 userId 为 null） */
const authChallenges = new Map();

function pruneChallenges(map) {
  const now = Date.now();
  for (const [key, value] of map) {
    if (value.expires <= now) map.delete(key);
  }
}

setInterval(() => {
  pruneChallenges(registerChallenges);
  pruneChallenges(authChallenges);
}, 60 * 1000).unref();

/** 计数器：每次写入都顺带清理过期项（Map 很小，代价可忽略） */
function putChallenge(map, challenge, payload) {
  pruneChallenges(map);
  map.set(challenge, { ...payload, expires: Date.now() + CHALLENGE_TTL_MS });
}

/** 单次消费：取出并删除。不存在 / 已过期返回 null。 */
function consumeChallenge(map, challenge) {
  const value = map.get(String(challenge ?? ''));
  if (!value) return null;
  map.delete(String(challenge ?? ''));
  if (value.expires <= Date.now()) return null;
  return value;
}

/** credential_id（base64url，可能很长）→ sha256 hex（64 字符，用于唯一索引与查找） */
export function credentialIdHash(credentialId) {
  return crypto.createHash('sha256').update(String(credentialId ?? '')).digest('hex');
}

/** RP origin 列表：web_origin 本身 + 同 host 显式端口形式（localhost 调试时 5180/3010 都能过） */
async function expectedOrigins() {
  const origin = await webOrigin();
  const origins = [origin];
  try {
    const u = new URL(origin);
    // 生产域名（443/80）额外允许显式端口号形式，兼容反代时误配的 https://host:443
    if (u.port === '' || u.port === '443' || u.port === '80') {
      origins.push(`${u.protocol}//${u.hostname}:${u.protocol === 'https:' ? 443 : 80}`);
    }
  } catch {
    /* web_origin 非法时按原样只传一个 */
  }
  return origins;
}

/** db 行 → 前端/管理端可见的密钥信息（不含公钥原始数据） */
export function passkeyView(row) {
  return {
    id: Number(row.id),
    name: row.name || '',
    transports: row.transports ? String(row.transports).split(',').filter(Boolean) : [],
    deviceType: row.device_type,
    backedUp: Number(row.backed_up) === 1,
    counter: Number(row.counter),
    lastUsedAt: row.last_used_at ?? null,
    createdAt: row.created_at,
    credentialId: String(row.credential_id).slice(0, 16) + '…', // 仅供肉眼比对，不完整下发
  };
}

/** 用户已绑定的通行密钥（按创建时间倒序） */
export async function getUserPasskeys(userId) {
  const [rows] = await pool.query(
    'SELECT * FROM user_passkeys WHERE user_id = ? ORDER BY created_at DESC, id DESC',
    [userId]
  );
  return rows.map(passkeyView);
}

/* ---------- 注册（登录态绑定新密钥） ---------- */

/**
 * 生成注册选项。返回的 options 里含 challenge（库随机生成），前端原样带回。
 * excludeCredentials 传该用户已有密钥，避免同一 authenticator 重复注册到同一账号。
 */
export async function createRegistrationOptions(user) {
  const [rpID, requireUv] = await Promise.all([passkeyRpId(), passkeyRequireUv()]);
  const existing = await getUserPasskeys(user.id);
  if (existing.length >= (await passkeyMaxPerUser())) {
    const err = new Error(`每个账号最多绑定 ${await passkeyMaxPerUser()} 个通行密钥，请先删除不再使用的密钥`);
    err.status = 400;
    throw err;
  }
  const options = await generateRegistrationOptions({
    rpName: 'ShimmerBlog',
    rpID,
    userID: userIdBuffer(user.id),
    userName: String(user.email || `user-${user.id}`),
    userDisplayName: String(user.name || ''),
    attestationType: 'none',
    excludeCredentials: [],
    authenticatorSelection: {
      residentKey: 'required', // usernameless 登录需要 discoverable credential
      userVerification: requireUv,
    },
  });
  // excludeCredentials 需要完整 base64url credential_id：重查原始行
  const [rawRows] = await pool.query(
    'SELECT credential_id FROM user_passkeys WHERE user_id = ? ORDER BY created_at DESC, id DESC',
    [user.id]
  );
  options.excludeCredentials = rawRows.map((r) => ({ id: r.credential_id, transports: undefined }));
  putChallenge(registerChallenges, options.challenge, { userId: user.id, requireUv });
  return options;
}

/** 注册结果验证 + 入库。返回新密钥的 passkeyView。 */
export async function verifyRegistration(user, credential, name) {
  // 从 clientDataJSON 解出 challenge（verify 也用它，但 Map 消费需要提前拿到）
  const challenge = challengeFromClientData(credential?.response?.clientDataJSON);
  if (!challenge) {
    const err = new Error('注册请求格式不正确');
    err.status = 400;
    throw err;
  }
  const reg = consumeChallenge(registerChallenges, challenge);
  if (!reg || reg.userId !== user.id) {
    const err = new Error('注册会话已过期，请重新添加通行密钥');
    err.status = 400;
    throw err;
  }
  const [rpID, requireUv, origins] = await Promise.all([passkeyRpId(), passkeyRequireUv(), expectedOrigins()]);
  let verification;
  try {
    verification = await verifyRegistrationResponse({
      response: credential,
      expectedChallenge: challenge,
      expectedOrigin: origins,
      expectedRPID: rpID,
      requireUserVerification: requireUv === 'required',
    });
  } catch (e) {
    const err = new Error(`通行密钥注册校验失败：${e?.message || e}`);
    err.status = 400;
    throw err;
  }
  if (!verification?.verified || !verification.registrationInfo) {
    const err = new Error('通行密钥注册校验未通过');
    err.status = 400;
    throw err;
  }
  const { credential: webAuthnCredential, credentialDeviceType, credentialBackedUp } = verification.registrationInfo;
  const transports = Array.isArray(credential?.transports) ? credential.transports : [];
  // 入库：跨用户重复绑定由唯一索引兜底（ER_DUP_ENTRY → 上层转成友好提示）
  const [result] = await pool
    .query(
      `INSERT INTO user_passkeys
        (user_id, credential_id, credential_id_hash, public_key, counter, transports, device_type, backed_up, name, last_used_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, NOW())`,
      [
        user.id,
        webAuthnCredential.id,
        credentialIdHash(webAuthnCredential.id),
        Buffer.from(webAuthnCredential.publicKey).toString('base64url'),
        webAuthnCredential.counter || 0,
        transports.join(','),
        credentialDeviceType,
        credentialBackedUp ? 1 : 0,
        String(name || '').slice(0, 100),
      ]
    )
    .catch(async (e) => {
      if (e?.code === 'ER_DUP_ENTRY') {
        const err = new Error('该通行密钥已绑定过（可能绑定了其他账号），请换一个密钥或先在原账号解绑');
        err.status = 409;
        throw err;
      }
      throw e;
    });
  const [row] = await pool.query('SELECT * FROM user_passkeys WHERE id = ? LIMIT 1', [result.insertId]);
  return passkeyView(row[0]);
}

/* ---------- 登录 ---------- */

/**
 * 生成登录选项。
 * - email 给了且该用户有密钥：allowCredentials = 该用户的密钥（精确匹配模式）
 * - email 给了但无密钥 / 用户不存在：抛 400（引导用其他方式）
 * - email 未给：usernameless（discoverable credential，浏览器列出站点密钥由用户选）
 */
export async function createAuthenticationOptions(email) {
  const [rpID, requireUv] = await Promise.all([passkeyRpId(), passkeyRequireUv()]);
  let allowCredentials;
  let userId = null;
  if (email != null && String(email).trim() !== '') {
    const mail = String(email).trim().toLowerCase();
    const [rows] = await pool.query(
      `SELECT u.id FROM users u WHERE u.email = ? AND u.status = 'active' LIMIT 1`,
      [mail]
    );
    const user = rows[0];
    if (!user) {
      const err = new Error('该邮箱未注册，请先注册或使用其他登录方式');
      err.status = 400;
      throw err;
    }
    const [keys] = await pool.query(
      'SELECT credential_id, transports FROM user_passkeys WHERE user_id = ?',
      [user.id]
    );
    if (keys.length === 0) {
      const err = new Error('该邮箱未绑定通行密钥，请使用密码或邮箱验证码登录');
      err.status = 400;
      throw err;
    }
    userId = user.id;
    allowCredentials = keys.map((k) => ({
      id: k.credential_id,
      transports: k.transports ? String(k.transports).split(',').filter(Boolean) : undefined,
    }));
  }
  const options = await generateAuthenticationOptions({
    rpID,
    allowCredentials,
    userVerification: requireUv,
  });
  putChallenge(authChallenges, options.challenge, { userId });
  return options;
}

/**
 * 验证登录断言。成功返回 { user, passkeyRow }；失败抛带 status 的 Error。
 * @param {object} credential navigator.credentials.get() 的 toJSON() 结果
 * @param {string|null} email 可选：邮箱精确匹配模式下必须与密钥属主一致
 */
export async function verifyAuthentication(credential, email) {
  const challenge = challengeFromClientData(credential?.response?.clientDataJSON);
  if (!challenge) {
    const err = new Error('登录请求格式不正确');
    err.status = 400;
    throw err;
  }
  const pending = consumeChallenge(authChallenges, challenge);
  if (!pending) {
    const err = new Error('登录会话已过期，请重试');
    err.status = 400;
    throw err;
  }
  if (!credential?.id) {
    const err = new Error('登录请求缺少凭据 ID');
    err.status = 400;
    throw err;
  }
  // 按凭据 ID 找密钥行（跨用户唯一）
  const [rows] = await pool.query('SELECT * FROM user_passkeys WHERE credential_id_hash = ? LIMIT 1', [
    credentialIdHash(credential.id),
  ]);
  const passkeyRow = rows[0];
  if (!passkeyRow) {
    const err = new Error('该通行密钥未在本站注册或已被删除');
    err.status = 401;
    throw err;
  }
  // 精确匹配模式：pending 记录了发起 options 时的 userId，必须与密钥属主一致
  if (pending.userId != null && Number(pending.userId) !== Number(passkeyRow.user_id)) {
    const err = new Error('通行密钥与邮箱不匹配');
    err.status = 401;
    throw err;
  }
  // 载入用户（禁用账号拒绝登录）
  const [users] = await pool.query('SELECT * FROM users WHERE id = ? LIMIT 1', [passkeyRow.user_id]);
  const user = users[0];
  if (!user || user.status !== 'active') {
    const err = new Error('账号不可用');
    err.status = 403;
    throw err;
  }
  if (email != null && String(email).trim() !== '') {
    const mail = String(email).trim().toLowerCase();
    if (String(user.email ?? '').toLowerCase() !== mail) {
      const err = new Error('通行密钥与邮箱不匹配');
      err.status = 401;
      throw err;
    }
  }
  // userHandle（若 authenticator 回传）必须等于 base64url(user_id)
  const userHandle = credential?.response?.userHandle;
  if (userHandle) {
    const expected = Buffer.from(userIdBuffer(user.id)).toString('base64url');
    if (String(userHandle) !== expected) {
      const err = new Error('通行密钥与账号不匹配');
      err.status = 401;
      throw err;
    }
  }
  const [rpID, requireUv, origins] = await Promise.all([passkeyRpId(), passkeyRequireUv(), expectedOrigins()]);
  let verification;
  try {
    verification = await verifyAuthenticationResponse({
      response: credential,
      expectedChallenge: challenge,
      expectedOrigin: origins,
      expectedRPID: rpID,
      requireUserVerification: requireUv === 'required',
      credential: {
        id: passkeyRow.credential_id,
        publicKey: Buffer.from(String(passkeyRow.public_key), 'base64url'),
        counter: Number(passkeyRow.counter) || 0,
        transports: passkeyRow.transports ? String(passkeyRow.transports).split(',').filter(Boolean) : undefined,
      },
    });
  } catch (e) {
    // 计数器回退（克隆检测）等：库直接抛错，统一转 401 文案
    const err = new Error(`通行密钥校验失败：${e?.message || e}`);
    err.status = 401;
    throw err;
  }
  if (!verification?.verified || !verification.authenticationInfo) {
    const err = new Error('通行密钥校验未通过');
    err.status = 401;
    throw err;
  }
  // 更新计数器 / 备份状态 / 最后使用时间（不阻塞登录主流程之外的部分）
  const { newCounter, credentialBackedUp, credentialDeviceType } = verification.authenticationInfo;
  await pool.query(
    'UPDATE user_passkeys SET counter = ?, backed_up = ?, device_type = ?, last_used_at = NOW() WHERE id = ?',
    [newCounter, credentialBackedUp ? 1 : 0, credentialDeviceType, passkeyRow.id]
  );
  return { user, passkeyId: passkeyRow.id };
}

/** 总开关快捷判断（路由层入口统一拒绝用） */
export { passkeyEnabled };

/* ---------- 内部工具 ---------- */

/** user.id → 8 字节大端 Buffer（WebAuthn userID 规范做法） */
function userIdBuffer(id) {
  const buf = Buffer.alloc(8);
  buf.writeBigUInt64BE(BigInt(id));
  return buf;
}

/** 从 clientDataJSON（base64url）解出 challenge 字段；解析失败返回 null */
function challengeFromClientData(clientDataJSON) {
  try {
    const json = JSON.parse(Buffer.from(String(clientDataJSON ?? ''), 'base64url').toString('utf8'));
    return typeof json.challenge === 'string' ? json.challenge : null;
  } catch {
    return null;
  }
}
