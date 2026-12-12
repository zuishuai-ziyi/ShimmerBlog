import { Router } from 'express';
import { pool } from '../db.js';
import { authRequired } from '../middleware/auth.js';
import {
  passkeyEnabled,
  getUserPasskeys,
  createRegistrationOptions,
  verifyRegistration,
  createAuthenticationOptions,
  verifyAuthentication,
} from '../services/passkey.js';
import { notifyUser } from '../services/notify.js';
import { signToken, publicUser, makeLimiter, getUserOAuthAccounts } from '../utils.js';

/**
 * 通行密钥（WebAuthn）登录与管理路由。
 * 挂载前缀与 auth.js 相同（/api/auth），路由名带 /passkey(s) 前缀不冲突：
 *   POST /api/auth/passkey/options          登录取选项（无邮箱=用户名不到就能登录的 usernameless 模式）
 *   POST /api/auth/passkey/verify           登录断言验证
 *   GET  /api/auth/passkeys                 我的密钥列表（登录态）
 *   POST /api/auth/passkeys/register/options  生成注册选项（登录态）
 *   POST /api/auth/passkeys/register/verify   注册验证入库（登录态）
 *   PUT  /api/auth/passkeys/:id             重命名
 *   DELETE /api/auth/passkeys/:id           删除（保留登录方式检查）
 */
export const passkeyRouter = Router();

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** 客户端 IP：优先 x-forwarded-for 首段（登录提醒邮件用，与 auth.js 一致） */
function clientIp(req) {
  const xff = String(req.headers?.['x-forwarded-for'] ?? '').split(',')[0].trim();
  return String(xff || req.ip || '').slice(0, 64);
}

/** 登录提醒：异步发送不阻塞响应（notifyUser 内部吞异常） */
function notifyLogin(user, req) {
  notifyUser(user.id, 'login', {
    time: new Date().toLocaleString('zh-CN'),
    ip: clientIp(req),
  }).catch(() => {});
}

async function publicUserView(u) {
  if (!u) return null;
  return publicUser(u, await getUserOAuthAccounts(u.id));
}

/** 通行密钥总开关关闭时所有接口 503（前端按钮本就不展示，兜底） */
function passkeyGuard(handler) {
  return async (req, res, next) => {
    try {
      if (!(await passkeyEnabled())) return res.status(503).json({ error: '通行密钥登录未开启' });
      await handler(req, res, next);
    } catch (e) {
      next(e);
    }
  };
}

/* ---------- 登录（无需登录态） ---------- */

// 生成/验证登录选项限频：按 IP（比密码登录宽松，浏览器 conditional UI 会静默预取）
const authOptionsLimiter = makeLimiter({
  windowMs: 15 * 60 * 1000,
  max: 30,
  keyOf: (req) => String(req.ip || ''),
  message: '通行密钥请求过于频繁，请稍后再试',
});

const authVerifyLimiter = makeLimiter({
  windowMs: 15 * 60 * 1000,
  max: 15,
  keyOf: (req) => String(req.ip || ''),
  message: '通行密钥登录尝试过于频繁，请 15 分钟后再试',
});

/** POST /api/auth/passkey/options — body { email? }；返回 PublicKeyCredentialRequestOptionsJSON */
passkeyRouter.post(
  '/passkey/options',
  authOptionsLimiter,
  passkeyGuard(async (req, res) => {
    const { email } = req.body ?? {};
    if (email != null && String(email).trim() !== '' && !EMAIL_RE.test(String(email))) {
      return res.status(400).json({ error: '邮箱格式不正确' });
    }
    const options = await createAuthenticationOptions(email);
    res.json({ options });
  })
);

/** POST /api/auth/passkey/verify — body { credential, email? }；成功返回 { token, user } */
passkeyRouter.post(
  '/passkey/verify',
  authVerifyLimiter,
  passkeyGuard(async (req, res) => {
    const { credential, email } = req.body ?? {};
    const { user } = await verifyAuthentication(credential, email);
    notifyLogin(user, req);
    res.json({ token: signToken(user), user: await publicUserView(user) });
  })
);

/* ---------- 密钥管理（登录态） ---------- */

/** GET /api/auth/passkeys — 我的密钥列表 */
passkeyRouter.get(
  '/passkeys',
  authRequired,
  passkeyGuard(async (req, res) => {
    res.json({ passkeys: await getUserPasskeys(req.user.id) });
  })
);

/** POST /api/auth/passkeys/register/options — 生成注册选项 */
passkeyRouter.post(
  '/passkeys/register/options',
  authRequired,
  passkeyGuard(async (req, res) => {
    const options = await createRegistrationOptions(req.user);
    res.json({ options });
  })
);

/** POST /api/auth/passkeys/register/verify — body { name?, credential }；成功返回新密钥 */
passkeyRouter.post(
  '/passkeys/register/verify',
  authRequired,
  passkeyGuard(async (req, res) => {
    const { credential, name } = req.body ?? {};
    if (!credential || typeof credential !== 'object') {
      return res.status(400).json({ error: '注册请求缺少凭据数据' });
    }
    const passkey = await verifyRegistration(req.user, credential, name);
    res.json({ passkey, passkeys: await getUserPasskeys(req.user.id) });
  })
);

/** PUT /api/auth/passkeys/:id — 重命名 */
passkeyRouter.put(
  '/passkeys/:id',
  authRequired,
  passkeyGuard(async (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: '参数不正确' });
    const name = String(req.body?.name ?? '').trim().slice(0, 100);
    const [result] = await pool.query('UPDATE user_passkeys SET name = ? WHERE id = ? AND user_id = ?', [
      name,
      id,
      req.user.id,
    ]);
    if (result.affectedRows === 0) return res.status(404).json({ error: '通行密钥不存在' });
    res.json({ passkeys: await getUserPasskeys(req.user.id) });
  })
);

/** DELETE /api/auth/passkeys/:id — 删除（删完必须还剩一种登录方式，与第三方解绑同语义） */
passkeyRouter.delete(
  '/passkeys/:id',
  authRequired,
  passkeyGuard(async (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: '参数不正确' });
    const [rows] = await pool.query('SELECT id FROM user_passkeys WHERE id = ? AND user_id = ? LIMIT 1', [
      id,
      req.user.id,
    ]);
    if (rows.length === 0) return res.status(404).json({ error: '通行密钥不存在' });
    // 删除前登录方式检查：密码 / 其他通行密钥 / 第三方绑定，至少剩一种（与 OAuth 解绑一致）
    const [remain] = await pool.query(
      `SELECT
         (SELECT COUNT(*) FROM user_passkeys WHERE user_id = ? AND id <> ?) AS other_passkeys,
         (SELECT COUNT(*) FROM user_oauth_accounts WHERE user_id = ?) AS oauth`,
      [req.user.id, id, req.user.id]
    );
    const hasPassword = Boolean(req.user.password_hash);
    const hasOther = Number(remain[0]?.other_passkeys || 0) > 0 || Number(remain[0]?.oauth || 0) > 0;
    if (!hasPassword && !hasOther) {
      return res
        .status(400)
        .json({ error: '删除后将无法登录：请先设置密码，或保留至少一个通行密钥/第三方登录' });
    }
    await pool.query('DELETE FROM user_passkeys WHERE id = ? AND user_id = ?', [id, req.user.id]);
    res.json({ passkeys: await getUserPasskeys(req.user.id) });
  })
);
