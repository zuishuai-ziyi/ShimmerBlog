/**
 * 通行密钥（WebAuthn）冒烟测试：node scripts/smoke-passkey.mjs
 * 前置：本地服务已起（默认 http://localhost:3010，SB_BASE 可覆盖），MySQL 可连。
 * 覆盖：
 *   总开关(503/启用/站点公开标志) → 虚拟认证器完整注册 → 邮箱精确匹配登录 → challenge 单次消费 →
 *   计数器回退 401 → usernameless 登录(userHandle 校验) → 重命名 → 管理员查看/强制撤销 →
 *   删除保护(无密码无其他登录 400) → 重新注册 → 后台设置校验(rp_id/上限 clamp/uv 枚举) → 清理
 * 虚拟认证器：Node crypto ES256(P-256) + 手工 CBOR（fmt=none, attStmt={}），
 *   覆盖 simplewebauthn v14 verifyRegistrationResponse / verifyAuthenticationResponse 真实校验路径。
 */
import crypto from 'node:crypto';
import { pool } from '../src/db.js';
import { registerUser } from './_test-lib.mjs';

const BASE = (process.env.SB_BASE || 'http://localhost:3010/api').replace(/\/+$/, '');
const B = `${BASE}/auth`;
const A = `${BASE}/admin`;

/* ---------- 最小 CBOR 编码（attestationObject / COSE key 用） ---------- */
function cborHead(major, len) {
  if (len < 24) return Buffer.from([(major << 5) | len]);
  if (len < 256) return Buffer.from([(major << 5) | 24, len]);
  const b = Buffer.alloc(3);
  b[0] = (major << 5) | 25;
  b.writeUInt16BE(len, 1);
  return b;
}
const cborText = (s) => Buffer.concat([cborHead(3, s.length), Buffer.from(s, 'utf8')]);
const cborBytes = (b) => Buffer.concat([cborHead(2, b.length), b]);
const b64url = (b) => Buffer.from(b).toString('base64url');

/* ---------- 虚拟认证器（ES256，计数器自增） ---------- */
function makeAuthenticator() {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
  const credentialId = crypto.randomBytes(32);
  const credentialIdB64 = b64url(credentialId);
  // SPKI 尾部 65 字节 = 0x04 || x(32) || y(32)
  const spki = publicKey.export({ type: 'spki', format: 'der' });
  const point = spki.subarray(-65); // 0x04 || x(32) || y(32)
  const x = point.subarray(1, 33);
  const y = point.subarray(33, 65);
  // COSE EC2 key: {1:2(kty), 3:-7(alg ES256), -1:1(crv P-256), -2:x bstr, -3:y bstr}
  const coseKey = Buffer.concat([
    Buffer.from([0xa5]),
    Buffer.from([0x01, 0x02]),
    Buffer.from([0x03, 0x26]),
    Buffer.from([0x20, 0x01]),
    Buffer.from([0x21, 0x58, 0x20]), x,
    Buffer.from([0x22, 0x58, 0x20]), y,
  ]);
  /** 注册断言：flags UP|UV|AT，signCount=0 */
  function makeCredential({ challenge, rpId, origin, transports = ['internal', 'hybrid'] }) {
    const rpIdHash = crypto.createHash('sha256').update(rpId).digest();
    const flags = Buffer.from([0x45]);
    const signCount = Buffer.alloc(4); // 0
    const aaguid = Buffer.alloc(16);
    const credIdLen = Buffer.alloc(2);
    credIdLen.writeUInt16BE(credentialId.length);
    const authData = Buffer.concat([rpIdHash, flags, signCount, aaguid, credIdLen, credentialId, coseKey]);
    const attestationObject = Buffer.concat([
      Buffer.from([0xa3]),
      cborText('fmt'), cborText('none'),
      cborText('attStmt'), Buffer.from([0xa0]),
      cborText('authData'), cborBytes(authData),
    ]);
    const clientDataJSON = JSON.stringify({ type: 'webauthn.create', challenge, origin });
    return {
      id: credentialIdB64,
      rawId: credentialIdB64,
      type: 'public-key',
      response: {
        clientDataJSON: b64url(clientDataJSON),
        attestationObject: b64url(attestationObject),
      },
      transports,
    };
  }
  /** 登录断言：flags UP|UV，可指定 counter（测回退用） */
  function makeAssertion({ challenge, rpId, origin, userHandle, counter }) {
    const rpIdHash = crypto.createHash('sha256').update(rpId).digest();
    const flags = Buffer.from([0x05]);
    const signCount = Buffer.alloc(4);
    signCount.writeUInt32BE(counter);
    const authData = Buffer.concat([rpIdHash, flags, signCount]);
    const clientDataJSON = JSON.stringify({ type: 'webauthn.get', challenge, origin });
    const dataHash = crypto.createHash('sha256').update(clientDataJSON).digest();
    const signature = crypto.sign('sha256', Buffer.concat([authData, dataHash]), {
      key: privateKey,
      // 默认 DER（ASN.1 SEQUENCE r,s）——simplewebauthn 用 @peculiar/asn1-schema 解析 ECDSASigValue，
      // 需要 DER 而非 IEEE-P1363 原始 r||s
    });
    return {
      id: credentialIdB64,
      rawId: credentialIdB64,
      type: 'public-key',
      response: {
        authenticatorData: b64url(authData),
        clientDataJSON: b64url(clientDataJSON),
        signature: b64url(signature),
        ...(userHandle ? { userHandle: b64url(userHandle) } : {}),
      },
    };
  }
  return { credentialIdB64, makeCredential, makeAssertion };
}

/* ---------- 测试骨架 ---------- */
let pass = 0;
let fail = 0;
const check = (name, cond, extra = '') => {
  if (cond) {
    pass += 1;
    console.log(`  PASS  ${name}`);
  } else {
    fail += 1;
    console.log(`  FAIL  ${name} ${extra}`);
  }
};
async function req(method, url, { token, body } = {}) {
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const res = await fetch(url, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  const data = await res.json().catch(() => ({}));
  return { status: res.status, data };
}
const post = (path, body, token) => req('POST', B + path, { token, body });
const put = (path, body, token) => req('PUT', B + path, { token, body });
const del = (path, token) => req('DELETE', B + path, { token });
const aReq = (method, path, { token, body } = {}) => req(method, A + path, { token, body });

async function getSetting(key, fallback) {
  const [rows] = await pool.query('SELECT value FROM settings WHERE `key` = ? LIMIT 1', [key]);
  return rows[0]?.value ?? fallback;
}
async function setSetting(key, value) {
  await pool.query('INSERT INTO settings (`key`, value) VALUES (?, ?) ON DUPLICATE KEY UPDATE value = VALUES(value)', [key, value]);
}

const rnd = () => Math.random().toString(36).slice(2, 8);

async function main() {
  const auth = makeAuthenticator();

  console.log('\n== 准备：注册测试用户 ==');
  const MAIL = `pk-${rnd()}@shimmer.dev`;
  const reg = await registerUser(BASE, { email: MAIL, password: 'pass123456', name: '通行密钥冒烟' });
  check('新建用户 201', reg.status === 201 && reg.data?.token, JSON.stringify(reg.data).slice(0, 120));
  const token = reg.data.token;
  const [urows] = await pool.query('SELECT id, password_hash FROM users WHERE email = ? LIMIT 1', [MAIL]);
  const userId = urows[0].id;
  const savedPwHash = urows[0].password_hash;
  // userHandle 须等于 base64url(8 字节大端 user_id) —— 与服务端 userIdBuffer 一致
  const userHandle = Buffer.alloc(8);
  userHandle.writeBigUInt64BE(BigInt(userId));

  const origin = await getSetting('web_origin', 'http://localhost:5180');
  console.log(`  (web_origin=${origin}, userId=${userId})`);

  console.log('\n== 总开关 ==');
  const adminLogin = await aReq('POST', '/login', { body: { password: process.env.ADMIN_PASSWORD || process.env.SB_ADMIN_PASSWORD || '123456' } });
  check('管理员登录 200', adminLogin.status === 200 && !!adminLogin.data?.token, `${adminLogin.status} ${adminLogin.data?.error ?? ''}`);
  const adminToken = adminLogin.data?.token;

  // 经后台 API 切开关（settings 有缓存，直写 DB 不失效，务必走 API）
  const disable = await aReq('PUT', '/settings', { token: adminToken, body: { passkey_enabled: '0' } });
  check('PUT 关闭通行密钥 200', disable.status === 200, `${disable.status} ${disable.data?.error ?? ''}`);
  const site0 = await req('GET', `${BASE}/site`);
  check('关闭时 /site passkeyEnabled=false', site0.data?.passkeyEnabled === false, JSON.stringify(site0.data?.passkeyEnabled));
  const off = await post('/passkey/options', {});
  check('关闭时 options 503', off.status === 503, `${off.status} ${off.data?.error ?? ''}`);

  const enable = await aReq('PUT', '/settings', { token: adminToken, body: { passkey_enabled: '1' } });
  check('PUT 开启通行密钥 200', enable.status === 200, `${enable.status} ${enable.data?.error ?? ''}`);
  const site1 = await req('GET', `${BASE}/site`);
  check('开启后 /site passkeyEnabled=true', site1.data?.passkeyEnabled === true);

  const notReg = await post('/passkey/options', { email: `nobody-${rnd()}@x.com` });
  check('未注册邮箱 400', notReg.status === 400 && /未注册/.test(notReg.data?.error ?? ''), notReg.data?.error);

  console.log('\n== 注册通行密钥（虚拟认证器） ==');
  const noAuth = await req('POST', `${B}/passkeys/register/options`, {});
  check('未登录注册选项 401', noAuth.status === 401, String(noAuth.status));
  const ro = await post('/passkeys/register/options', {}, token);
  check('注册选项 200', ro.status === 200 && !!ro.data?.options?.challenge, `${ro.status}`);
  const regOpts = ro.data.options;
  check('注册选项含 rp.id / user.id', !!regOpts.rp?.id && !!regOpts.user?.id, JSON.stringify(regOpts.rp));
  check('注册选项 attestation=none residentKey=required', regOpts.attestation === 'none' && regOpts.authenticatorSelection?.residentKey === 'required');
  const rpId = regOpts.rp.id;

  const cred = auth.makeCredential({ challenge: regOpts.challenge, rpId, origin });
  const rv = await post('/passkeys/register/verify', { credential: cred, name: '冒烟密钥' }, token);
  check('注册验证 200', rv.status === 200 && rv.data?.passkey?.id > 0, `${rv.status} ${rv.data?.error ?? ''}`);
  const pkId = rv.data?.passkey?.id;
  check('回传列表含新密钥', Array.isArray(rv.data?.passkeys) && rv.data.passkeys.some((k) => k.id === pkId));
  check('密钥视图 transports 存储正确', JSON.stringify(rv.data?.passkey?.transports) === JSON.stringify(['internal', 'hybrid']), JSON.stringify(rv.data?.passkey?.transports));
  check('密钥视图 deviceType=singleDevice', rv.data?.passkey?.deviceType === 'singleDevice', String(rv.data?.passkey?.deviceType));

  const myKeys = await req('GET', `${B}/passkeys`, { token });
  check('我的密钥列表 200 且 1 把', myKeys.status === 200 && myKeys.data?.passkeys?.length === 1, `${myKeys.status}`);

  console.log('\n== 邮箱精确匹配登录 ==');
  const noKey = await post('/passkey/options', { email: MAIL });
  check('有密钥后邮箱模式 200', noKey.status === 200 && noKey.data?.options?.allowCredentials?.length === 1, `${noKey.status}`);
  check('allowCredentials id 匹配', noKey.data?.options?.allowCredentials?.[0]?.id === auth.credentialIdB64);
  const loginCred = auth.makeAssertion({ challenge: noKey.data.options.challenge, rpId, origin, userHandle, counter: 1 });
  const lv = await post('/passkey/verify', { credential: loginCred, email: MAIL });
  check('密钥登录 200', lv.status === 200 && lv.data?.token && lv.data?.user?.email === MAIL, `${lv.status} ${lv.data?.error ?? ''}`);
  const token2 = lv.data?.token;

  const replay = await post('/passkey/verify', { credential: loginCred, email: MAIL });
  check('同一 challenge 重放 400', replay.status === 400 && /过期/.test(replay.data?.error ?? ''), `${replay.status} ${replay.data?.error ?? ''}`);

  const lo2 = await post('/passkey/options', { email: MAIL });
  const badCounter = auth.makeAssertion({ challenge: lo2.data.options.challenge, rpId, origin, userHandle, counter: 1 });
  const reg2 = await post('/passkey/verify', { credential: badCounter, email: MAIL });
  check('计数器回退 401', reg2.status === 401 && /校验失败/.test(reg2.data?.error ?? ''), `${reg2.status} ${reg2.data?.error ?? ''}`);

  console.log('\n== usernameless 登录 ==');
  const lo3 = await post('/passkey/options', {});
  check('无邮箱选项 200 无 allowCredentials', lo3.status === 200 && !lo3.data?.options?.allowCredentials, `${lo3.status}`);
  const nlCred = auth.makeAssertion({ challenge: lo3.data.options.challenge, rpId, origin, userHandle, counter: 2 });
  const nl = await post('/passkey/verify', { credential: nlCred });
  check('usernameless 登录 200', nl.status === 200 && nl.data?.token, `${nl.status} ${nl.data?.error ?? ''}`);

  const wrongHandleBuf = Buffer.alloc(8);
  wrongHandleBuf.writeBigUInt64BE(BigInt(userId + 1));
  const lo4 = await post('/passkey/options', {});
  const whCred = auth.makeAssertion({ challenge: lo4.data.options.challenge, rpId, origin, userHandle: wrongHandleBuf, counter: 3 });
  const wh = await post('/passkey/verify', { credential: whCred });
  check('userHandle 不匹配 401', wh.status === 401 && /不匹配/.test(wh.data?.error ?? ''), `${wh.status} ${wh.data?.error ?? ''}`);

  console.log('\n== 重命名 / 管理员管理 ==');
  const rn = await put(`/passkeys/${pkId}`, { name: '改名后的密钥' }, token2);
  check('重命名 200', rn.status === 200 && rn.data?.passkeys?.some((k) => k.id === pkId && k.name === '改名后的密钥'), `${rn.status}`);
  const rn404 = await put('/passkeys/999999', { name: 'x' }, token2);
  check('重命名不存在 404', rn404.status === 404, String(rn404.status));

  const aKeys = await aReq('GET', `/users/${userId}/passkeys`, { token: adminToken });
  check('管理员查看用户密钥 200', aKeys.status === 200 && aKeys.data?.passkeys?.length === 1, `${aKeys.status}`);
  check('管理员看到的名称正确', aKeys.data?.passkeys?.[0]?.name === '改名后的密钥');

  console.log('\n== 删除保护 ==');
  await pool.query('UPDATE users SET password_hash = NULL WHERE id = ?', [userId]);
  const prot = await del(`/passkeys/${pkId}`, token2);
  check('无密码且唯一密钥删除 400', prot.status === 400 && /无法登录/.test(prot.data?.error ?? ''), `${prot.status} ${prot.data?.error ?? ''}`);
  await pool.query('UPDATE users SET password_hash = ? WHERE id = ?', [savedPwHash, userId]);

  const aDel = await aReq('DELETE', `/users/${userId}/passkeys/${pkId}`, { token: adminToken });
  check('管理员强制撤销 200', aDel.status === 200, `${aDel.status} ${JSON.stringify(aDel.data ?? {}).slice(0, 80)}`);
  const afterRevoke = await req('GET', `${B}/passkeys`, { token: token2 });
  check('撤销后用户列表为空', afterRevoke.status === 200 && afterRevoke.data?.passkeys?.length === 0, JSON.stringify(afterRevoke.data?.passkeys));

  console.log('\n== 撤销后重新注册 + 再登录 ==');
  const ro2 = await post('/passkeys/register/options', {}, token2);
  const cred2 = auth.makeCredential({ challenge: ro2.data.options.challenge, rpId, origin, transports: ['usb'] });
  const rv2 = await post('/passkeys/register/verify', { credential: cred2 }, token2);
  check('重新注册 200', rv2.status === 200 && rv2.data?.passkey?.id > 0, `${rv2.status} ${rv2.data?.error ?? ''}`);
  const pkId2 = rv2.data?.passkey?.id;
  const lo5 = await post('/passkey/options', { email: MAIL });
  const c5 = auth.makeAssertion({ challenge: lo5.data.options.challenge, rpId, origin, counter: 4 });
  const lv2 = await post('/passkey/verify', { credential: c5, email: MAIL });
  check('重新注册后登录 200', lv2.status === 200 && lv2.data?.token, `${lv2.status} ${lv2.data?.error ?? ''}`);

  const selfDel = await del(`/passkeys/${pkId2}`, lv2.data?.token);
  check('有密码时自行删除 200', selfDel.status === 200 && selfDel.data?.passkeys?.length === 0, `${selfDel.status}`);

  console.log('\n== 后台设置校验 ==');
  const badRp = await aReq('PUT', '/settings', { token: adminToken, body: { passkey_rp_id: 'http://bad..domain' } });
  check('非法 RP 域名 400', badRp.status === 400 && /RP 域名/.test(badRp.data?.error ?? ''), `${badRp.status} ${badRp.data?.error ?? ''}`);
  const bigMax = await aReq('PUT', '/settings', { token: adminToken, body: { passkey_max_per_user: 99 } });
  const bigMaxView = await aReq('GET', '/settings', { token: adminToken });
  check('上限 99 clamp 到 20', bigMax.status === 200 && bigMaxView.data?.settings?.passkey_max_per_user === '20', `${bigMax.status} ${String(bigMaxView.data?.settings?.passkey_max_per_user)}`);
  const badUv = await aReq('PUT', '/settings', { token: adminToken, body: { passkey_require_uv: 'sometimes' } });
  check('非法 UV 档位 400', badUv.status === 400, `${badUv.status} ${badUv.data?.error ?? ''}`);
  const adminView = await aReq('GET', '/settings', { token: adminToken });
  check('后台可见 4 个 passkey 键', ['passkey_enabled', 'passkey_rp_id', 'passkey_max_per_user', 'passkey_require_uv'].every((k) => k in (adminView.data?.settings ?? {})));

  console.log('\n== 生产 origin 形态回归（v0.4.1 修复） ==');
  // v0.4.0 缺陷：expectedOrigins 给无端口 web_origin 追加 https://host:443 形式，
  // @simplewebauthn 要求 expected origin 满足 new URL(o).origin === o（显式默认端口直接抛 BAD_ARGUMENT）
  const savedWebOrigin = await getSetting('web_origin', 'http://localhost:5180');
  const portless = 'https://portless.example';

  // ① 无端口的 https 域名（生产形态，浏览器 clientDataJSON.origin 不带默认端口）
  await aReq('PUT', '/settings', { token: adminToken, body: { web_origin: portless } });
  const auth2 = makeAuthenticator();
  const roP = await post('/passkeys/register/options', {}, token2);
  check('无端口域名注册选项 200', roP.status === 200 && roP.data?.options?.rp?.id === 'portless.example', `${roP.status} ${JSON.stringify(roP.data?.options?.rp ?? {})}`);
  const credP = auth2.makeCredential({ challenge: roP.data.options.challenge, rpId: 'portless.example', origin: portless });
  const rvP = await post('/passkeys/register/verify', { credential: credP, name: '无端口' }, token2);
  check('无端口域名注册验证 200', rvP.status === 200 && rvP.data?.passkey?.id > 0, `${rvP.status} ${rvP.data?.error ?? ''}`);
  const loP = await post('/passkey/options', { email: MAIL });
  const cP = auth2.makeAssertion({ challenge: loP.data.options.challenge, rpId: 'portless.example', origin: portless, userHandle, counter: 1 });
  const lvP = await post('/passkey/verify', { credential: cP, email: MAIL });
  check('无端口域名登录 200', lvP.status === 200 && lvP.data?.token, `${lvP.status} ${lvP.data?.error ?? ''}`);

  // ② 误配显式 :443 的 web_origin（应规范化后仍校验通过，rp.id 取 hostname 不含端口）
  await aReq('PUT', '/settings', { token: adminToken, body: { web_origin: 'https://portless.example:443' } });
  const auth3 = makeAuthenticator();
  const roE = await post('/passkeys/register/options', {}, token2);
  check(':443 误配注册选项 200 且 rp.id 无端口', roE.status === 200 && roE.data?.options?.rp?.id === 'portless.example', `${roE.status} ${JSON.stringify(roE.data?.options?.rp ?? {})}`);
  const credE = auth3.makeCredential({ challenge: roE.data.options.challenge, rpId: 'portless.example', origin: portless });
  const rvE = await post('/passkeys/register/verify', { credential: credE, name: '误配443' }, token2);
  check(':443 误配注册验证 200', rvE.status === 200 && rvE.data?.passkey?.id > 0, `${rvE.status} ${rvE.data?.error ?? ''}`);
  const loE = await post('/passkey/options', { email: MAIL });
  const cE = auth3.makeAssertion({ challenge: loE.data.options.challenge, rpId: 'portless.example', origin: portless, userHandle, counter: 1 });
  const lvE = await post('/passkey/verify', { credential: cE, email: MAIL });
  check(':443 误配登录 200', lvE.status === 200 && lvE.data?.token, `${lvE.status} ${lvE.data?.error ?? ''}`);

  // 恢复 web_origin（务必走 API，settings 有缓存）
  await aReq('PUT', '/settings', { token: adminToken, body: { web_origin: savedWebOrigin } });

  console.log('\n== 清理 ==');
  await pool.query('DELETE FROM users WHERE id = ?', [userId]);
  const [leftover] = await pool.query('SELECT COUNT(*) AS c FROM user_passkeys WHERE user_id = ?', [userId]);
  check('用户删除后密钥级联清除', Number(leftover[0].c) === 0, String(leftover[0].c));
  // 经后台 API 复位（settings 有缓存，直写 DB 不失效）
  await aReq('PUT', '/settings', { token: adminToken, body: { passkey_enabled: '0', passkey_max_per_user: '5', web_origin: savedWebOrigin } });
  await setSetting('passkey_max_per_user', '5');
  const siteEnd = await req('GET', `${BASE}/site`);
  check('开关已复位 passkeyEnabled=false', siteEnd.data?.passkeyEnabled === false);

  console.log(`\n结果：${pass} passed, ${fail} failed\n`);
  if (fail) process.exitCode = 1;
}

main()
  .catch((e) => {
    console.error('冒烟脚本异常:', e);
    process.exitCode = 1;
  })
  .finally(async () => {
    await pool.end().catch(() => {});
  });
