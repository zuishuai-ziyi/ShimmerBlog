/**
 * task-6 冒烟：站点公开配置 / 后台用户管理 / 后台站点配置 / 个人资料
 * 用法：node scripts/smoke-admin.mjs
 */
import { registerUser } from './_test-lib.mjs';

const BASE = process.env.SB_BASE || 'http://127.0.0.1:3010/api';

let pass = 0;
let fail = 0;
function check(name, cond, extra = '') {
  if (cond) {
    pass += 1;
    console.log(`  PASS  ${name}`);
  } else {
    fail += 1;
    console.log(`  FAIL  ${name} ${extra}`);
  }
}

async function req(method, path, { token, body } = {}) {
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  let payload;
  if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
    payload = JSON.stringify(body);
  }
  const res = await fetch(`${BASE}${path}`, { method, headers, body: payload });
  const text = await res.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = text;
  }
  return { status: res.status, data };
}

const rnd = () => Math.random().toString(36).slice(2, 8);

async function main() {
  console.log('\n== 站点公开配置 ==');
  const site = await req('GET', '/site');
  check('GET /site 200', site.status === 200, JSON.stringify(site.data));
  check('/site 含 title/subtitle/registerOpen/githubEnabled/aboutSubtitle', ['title', 'subtitle', 'registerOpen', 'githubEnabled', 'aboutSubtitle'].every((k) => k in site.data));

  console.log('\n== 后台鉴权 ==');
  const adminLogin = await req('POST', '/admin/login', { body: { password: process.env.SB_ADMIN_PASSWORD || '123456' } });
  check('管理员登录 200', adminLogin.status === 200 && !!adminLogin.data?.token, JSON.stringify(adminLogin.data));
  const adminToken = adminLogin.data?.token;

  // 普通用户
  const email = `smoke${rnd()}@test.local`;
  const reg = await registerUser(BASE, { email, password: 'secret123', name: '冒烟用户' });
  check('新建普通用户 201', reg.status === 201, JSON.stringify(reg.data));
  const userToken = reg.data?.token;
  const userId = reg.data?.user?.id;

  const denied = await req('GET', '/admin/users', { token: userToken });
  check('普通用户访问 /admin/users 401', denied.status === 401, String(denied.status));

  const anon = await req('GET', '/admin/settings');
  check('匿名访问 /admin/settings 401', anon.status === 401, String(anon.status));

  console.log('\n== 用户管理 ==');
  const list = await req('GET', '/admin/users?page=1&pageSize=5', { token: adminToken });
  check('用户列表 200', list.status === 200);
  check('用户列表含 total/stats', typeof list.data?.total === 'number' && !!list.data?.stats, JSON.stringify(list.data?.stats));
  check('用户列表每页 5 条', (list.data?.users?.length ?? 0) <= 5);
  check('列表不含 password_hash', !JSON.stringify(list.data?.users || []).includes('password_hash'));

  const search = await req('GET', `/admin/users?q=smoke${rnd().slice(0, 0)}`, { token: adminToken });
  check('用户搜索接口可用', search.status === 200);

  const rolePatch = await req('PATCH', `/admin/users/${userId}`, { token: adminToken, body: { role: 'user' } });
  check('已废弃 role 字段 400', rolePatch.status === 400, String(rolePatch.status));

  const disable = await req('PATCH', `/admin/users/${userId}`, { token: adminToken, body: { status: 'disabled' } });
  check('禁用用户 200 且 status=disabled', disable.status === 200 && disable.data?.user?.status === 'disabled', JSON.stringify(disable.data));

  const disabledLogin = await req('POST', '/auth/login', { body: { email, password: 'secret123' } });
  check('被禁用用户登录 403', disabledLogin.status === 403, String(disabledLogin.status));

  const enable = await req('PATCH', `/admin/users/${userId}`, { token: adminToken, body: { status: 'active' } });
  check('启用用户 200', enable.status === 200 && enable.data?.user?.status === 'active');

  const perms = await req('PATCH', `/admin/users/${userId}`, { token: adminToken, body: { permissions: ['post'] } });
  const permArr = typeof perms.data?.user?.permissions === 'string' ? JSON.parse(perms.data.user.permissions) : perms.data?.user?.permissions;
  check('设置用户权限 200', perms.status === 200 && Array.isArray(permArr) && permArr.includes('post'), JSON.stringify(perms.data?.user?.permissions));
  const color = await req('PATCH', `/admin/users/${userId}`, { token: adminToken, body: { name_color: '#2563eb' } });
  check('设置名字颜色 200', color.status === 200 && color.data?.user?.name_color === '#2563eb');

  console.log('\n== 用户扩展操作（第 38 轮） ==');
  const uEmptyName = await req('PATCH', `/admin/users/${userId}`, { token: adminToken, body: { name: '   ' } });
  check('空昵称 400', uEmptyName.status === 400, String(uEmptyName.status));
  const badMail = await req('PATCH', `/admin/users/${userId}`, { token: adminToken, body: { email: 'not-an-email' } });
  check('非法邮箱 400', badMail.status === 400, String(badMail.status));
  const shortPwd = await req('PATCH', `/admin/users/${userId}`, { token: adminToken, body: { password: '123' } });
  check('短密码 400', shortPwd.status === 400, String(shortPwd.status));
  const rename = await req('PATCH', `/admin/users/${userId}`, { token: adminToken, body: { name: '改名' + rnd() } });
  check('改名 200', rename.status === 200 && !!rename.data?.user?.name, JSON.stringify(rename.data));
  const newMail = `moved${rnd()}@test.local`;
  const chMail = await req('PATCH', `/admin/users/${userId}`, { token: adminToken, body: { email: newMail } });
  check('改邮箱 200 且重置验证态', chMail.status === 200 && chMail.data?.user?.email === newMail && chMail.data?.user?.email_verified === 0, JSON.stringify(chMail.data));
  const dupMail = await registerUser(BASE, { email: `other${rnd()}@test.local`, password: 'secret123', name: '占用邮箱' });
  const dupId = dupMail.data?.user?.id;
  const dupRes = await req('PATCH', `/admin/users/${userId}`, { token: adminToken, body: { email: dupMail.data?.user?.email } });
  check('改到已占用邮箱 409', dupRes.status === 409, String(dupRes.status));
  const oldLogin = await req('POST', '/auth/login', { body: { email: email, password: 'secret123' } });
  check('旧邮箱登录 401', oldLogin.status === 401, String(oldLogin.status));
  const newLogin = await req('POST', '/auth/login', { body: { email: newMail, password: 'secret123' } });
  check('新邮箱旧密码登录 200', newLogin.status === 200);
  const rp = await req('PATCH', `/admin/users/${userId}`, { token: adminToken, body: { password: 'newpass456' } });
  check('重置密码 200', rp.status === 200);
  const rpLogin = await req('POST', '/auth/login', { body: { email: newMail, password: 'newpass456' } });
  check('新密码登录 200', rpLogin.status === 200);
  const ghost = await req('DELETE', `/admin/users/99999999`, { token: adminToken });
  check('删除不存在用户 404', ghost.status === 404, String(ghost.status));
  // 删除用户（硬删除：文章级联删除）
  const del = await req('DELETE', `/admin/users/${dupId}`, { token: adminToken });
  check('删除用户 200', del.status === 200 && del.data?.ok === true, JSON.stringify(del.data));
  const delAgain = await req('DELETE', `/admin/users/${dupId}`, { token: adminToken });
  check('删除不存在用户 404', delAgain.status === 404, String(delAgain.status));
  const tSpace = await req('GET', `/space/${dupId}`);
  check('删除后空间 404', tSpace.status === 404, String(tSpace.status));
  const gone = await req('POST', '/auth/login', { body: { email: dupMail.data?.user?.email, password: 'secret123' } });
  check('已删用户登录 401', gone.status === 401, String(gone.status));
  const reReg = await registerUser(BASE, { email: dupMail.data?.user?.email, password: 'secret123', name: '邮箱释放回归' });
  check('释放后的邮箱可重新注册 201', reReg.status === 201, String(reReg.status));
  const freedId = reReg.data?.user?.id;

  const badField = await req('PATCH', `/admin/users/${userId}`, { token: adminToken, body: { status: 'hacked' } });
  check('非法 status 400', badField.status === 400, String(badField.status));

  console.log('\n== 邮件模板（第 36 轮新增） ==');
  const tplSet = await req('GET', '/admin/settings', { token: adminToken });
  const tpls = tplSet.data?.mailTemplates ?? [];
  check('mailTemplates 全量八类（三类基础 + 五类通知）', ['code', 'welcome', 'test', 'notify_login', 'notify_review_pending', 'notify_review_approved', 'notify_review_rejected', 'notify_reviewer_new_task'].every((k) => tpls.some((t) => t.kind === k)), JSON.stringify(tpls.map((t) => t.kind)));

  console.log('\n== 数据关联与详情 ==');
  // 专用用户 + 文章 + 审核记录，验证新增详情接口与列表关联字段（作者可点、互跳的数据源）
  const linkUser = await registerUser(BASE, { email: `link${rnd()}@test.local`, password: 'secret123', name: '关联测试用户' + rnd() });
  check('关联测试用户注册 201', linkUser.status === 201, JSON.stringify(linkUser.data));
  const linkToken = linkUser.data?.token;
  const linkId = linkUser.data?.user?.id;

  const detail = await req('GET', `/admin/users/${linkId}`, { token: adminToken });
  check('用户详情 200', detail.status === 200 && detail.data?.user?.id === linkId, JSON.stringify(detail.status));
  check(
    '用户详情含 stats 六项',
    ['articles_total', 'published', 'drafts', 'review_pending', 'review_total', 'passkeys'].every((k) => typeof detail.data?.stats?.[k] === 'number'),
    JSON.stringify(detail.data?.stats)
  );
  check('用户详情 oauth_providers 为数组', Array.isArray(detail.data?.oauth_providers));
  check('用户详情不含 password_hash', !JSON.stringify(detail.data || {}).includes('password_hash'));
  const ghostDetail = await req('GET', '/admin/users/99999999', { token: adminToken });
  check('用户详情不存在 404', ghostDetail.status === 404, String(ghostDetail.status));
  const uDetailDenied = await req('GET', `/admin/users/${linkId}`, { token: userToken });
  check('普通用户访问用户详情 401', uDetailDenied.status === 401, String(uDetailDenied.status));

  // 开启人工审核以产生一条 review_record（测完还原原值）
  const flowBefore = (await req('GET', '/admin/settings', { token: adminToken })).data?.settings?.review_flow;
  const flowOn = await req('PUT', '/admin/settings', { token: adminToken, body: { review_flow: { enabled: true, stages: ['human'] } } });
  check('开启人工审核 200', flowOn.status === 200, JSON.stringify(flowOn.data));

  const art = await req('POST', '/articles', { token: linkToken, body: { title: '关联测试文章', summary: '详情抽屉冒烟', content: '# 正文\n内容一', status: 'published' } });
  check('发文送审 201', art.status === 201, JSON.stringify(art.data));
  const artId = art.data?.article?.id;

  const artDetail = await req('GET', `/admin/articles/${artId}`, { token: adminToken });
  check(
    '文章详情 200 且含全文/作者',
    artDetail.status === 200 && String(artDetail.data?.article?.content ?? '').includes('内容一') && artDetail.data?.author?.id === linkId,
    JSON.stringify(artDetail.status)
  );
  check(
    '文章详情草稿/待审状态可见',
    artDetail.data?.article?.status === 'draft' && artDetail.data?.article?.review_state === 'pending',
    JSON.stringify(artDetail.data && [artDetail.data.article.status, artDetail.data.article.review_state])
  );
  check('文章详情审核流水 ≥1 条', Array.isArray(artDetail.data?.review) && artDetail.data.review.length >= 1, JSON.stringify(artDetail.data?.review?.length));
  const artGhost = await req('GET', '/admin/articles/99999999', { token: adminToken });
  check('文章详情不存在 404', artGhost.status === 404, String(artGhost.status));

  const byAuthor = await req('GET', `/admin/articles?author=${linkId}`, { token: adminToken });
  check(
    '按作者筛选文章',
    byAuthor.status === 200 && (byAuthor.data?.total ?? 0) >= 1 && (byAuthor.data?.items ?? []).every((i) => i.author_id === linkId),
    JSON.stringify(byAuthor.data?.total)
  );
  check(
    '文章列表含作者头像/状态/邮箱字段',
    (byAuthor.data?.items ?? []).length > 0 && byAuthor.data.items.every((i) => 'author_avatar_url' in i && 'author_status' in i && 'author_email' in i)
  );
  const byName = await req('GET', `/admin/articles?q=${encodeURIComponent(linkUser.data?.user?.name)}`, { token: adminToken });
  check(
    '按作者昵称搜索文章',
    byName.status === 200 && (byName.data?.items ?? []).some((i) => i.id === artId),
    JSON.stringify(byName.data?.total)
  );

  const stats2 = await req('GET', `/admin/users/${linkId}`, { token: adminToken });
  check(
    '用户详情统计更新（1 文 / 1 待审）',
    stats2.data?.stats?.articles_total === 1 && stats2.data?.stats?.review_pending === 1,
    JSON.stringify(stats2.data?.stats)
  );

  const rr = await req('GET', '/admin/review/records?pageSize=5', { token: adminToken });
  const rrItem = (rr.data?.items ?? [])[0];
  check(
    '审核记录含作者色/头像/审核员名字',
    rr.status === 200 && (!rrItem || ('author_name_color' in rrItem && 'author_avatar_url' in rrItem && 'reviewer_display_name' in rrItem && 'reviewer_username' in rrItem)),
    JSON.stringify(rrItem && Object.keys(rrItem).filter((k) => k.includes('author') || k.includes('reviewer')))
  );
  check('审核记录指向关联测试文章', rrItem?.article_id === artId, JSON.stringify(rrItem && rrItem.article_id));

  // 清理：删文章（作废待审记录）→ 删用户 → 还原审核流程配置（原值缺失时回到默认关闭，避免残留 enabled 污染后续用例）
  check('删除关联测试文章 200', (await req('DELETE', `/admin/articles/${artId}`, { token: adminToken })).status === 200);
  check('删除关联测试用户 200', (await req('DELETE', `/admin/users/${linkId}`, { token: adminToken })).status === 200);
  const flowRestore = await req('PUT', '/admin/settings', {
    token: adminToken,
    body: { review_flow: flowBefore === undefined ? { enabled: false, stages: ['ai', 'human'] } : flowBefore },
  });
  check('还原审核流程配置 200', flowRestore.status === 200, JSON.stringify(flowRestore.data));

  console.log('\n== 站点配置 ==');
  const getSet = await req('GET', '/admin/settings', { token: adminToken });
  check('读取配置 200', getSet.status === 200);
  const setObj = getSet.data?.settings || {};
  const before = setObj.site_title;

  // OAuth 配置已迁移到 oauth_providers 表（第 48 轮）：旧 settings 键不再回传，防回归
  check(
    '旧 oauth settings 键已从 /admin/settings 移除',
    ['github_client_secret', 'google_client_secret', 'github_client_id', 'google_client_id'].every((k) => !(k in setObj)),
    JSON.stringify(Object.keys(setObj).filter((k) => k.includes('client')))
  );

  console.log('\n== 第三方登录 provider（oauth_providers 表） ==');
  check('配置返回 githubEnabled/googleEnabled', 'githubEnabled' in getSet.data && 'googleEnabled' in getSet.data);
  check('公开 /site 含 googleEnabled', 'googleEnabled' in (await req('GET', '/site')).data);

  // provider 增改查：密钥永不回传明文（__KEEP__/secret_set）；更新哨兵 __KEEP__ 保留 / __CLEAR__ 清空
  const slug = `smoke${rnd()}`;
  const prov = await req('POST', '/admin/oauth-providers', {
    token: adminToken,
    body: { slug, name: '冒烟 Provider', type: 'github', client_id: 'cid-1', client_secret: 'sec-1', enabled: true },
  });
  check('新建 provider 200', prov.status === 200 && prov.data?.item?.slug === slug, JSON.stringify(prov.data));
  const provId = prov.data?.item?.id;
  check('新建后密钥掩码 __KEEP__ 且 secret_set', prov.data?.item?.client_secret === '__KEEP__' && prov.data?.item?.secret_set === true, JSON.stringify(prov.data?.item?.client_secret));

  const provList = await req('GET', '/admin/oauth-providers', { token: adminToken });
  check('provider 列表含新建项且密钥不明文', provList.status === 200 && (provList.data?.items ?? []).some((p) => p.id === provId && p.client_secret === '__KEEP__'));

  await req('PUT', `/admin/oauth-providers/${provId}`, { token: adminToken, body: { name: '改名冒烟' } });
  const kept = await req('GET', '/admin/oauth-providers', { token: adminToken });
  check('更新缺省 secret 保留原值', (kept.data?.items ?? []).find((p) => p.id === provId)?.secret_set === true);
  await req('PUT', `/admin/oauth-providers/${provId}`, { token: adminToken, body: { client_secret: '__CLEAR__' } });
  const clearedP = await req('GET', '/admin/oauth-providers', { token: adminToken });
  check('__CLEAR__ 清空 provider 密钥', (clearedP.data?.items ?? []).find((p) => p.id === provId)?.secret_set === false);
  await req('PUT', `/admin/oauth-providers/${provId}`, { token: adminToken, body: { client_secret: 'sec-2' } });
  const renewP = await req('GET', '/admin/oauth-providers', { token: adminToken });
  check('新密钥写入后 secret_set 回 true', (renewP.data?.items ?? []).find((p) => p.id === provId)?.secret_set === true);
  const dupSlug = await req('POST', '/admin/oauth-providers', { token: adminToken, body: { slug, name: '重复', type: 'github', client_id: 'x' } });
  check('重复 slug 409', dupSlug.status === 409, String(dupSlug.status));

  // google 登录入口：配置 google provider 后 /auth/google 302 到 Google；测后清理
  const googleExisting = (provList.data?.items ?? []).find((p) => p.slug === 'google');
  if (!googleExisting) {
    const gp = await req('POST', '/admin/oauth-providers', {
      token: adminToken,
      body: { slug: 'google', name: 'Google', type: 'google', client_id: 'test-google-id', client_secret: 'test-google-secret', enabled: true },
    });
    check('临时 google provider 200', gp.status === 200, JSON.stringify(gp.data));
    const gAuth = await fetch(`${BASE}/auth/google`, { redirect: 'manual' });
    check('已配置后 /auth/google 302 到 Google', gAuth.status === 302 && String(gAuth.headers.get('location') || '').includes('accounts.google.com'), `${gAuth.status} ${gAuth.headers.get('location')}`);
    check('清理临时 google provider', (await req('DELETE', `/admin/oauth-providers/${gp.data?.item?.id}`, { token: adminToken })).status === 200);
  } else {
    console.log('  （已存在 google provider，跳过 302 探测）');
  }

  check('删除冒烟 provider 200', (await req('DELETE', `/admin/oauth-providers/${provId}`, { token: adminToken })).status === 200);

  // 出站代理（oauth_proxy_url）：保存回读 / 清空 / 未配置时 /auth/google 不受影响
  await req('PUT', '/admin/settings', { token: adminToken, body: { oauth_proxy_url: 'http://127.0.0.1:7890' } });
  const pSet = await req('GET', '/admin/settings', { token: adminToken });
  check('oauth_proxy_url 保存并回读', pSet.data?.settings?.oauth_proxy_url === 'http://127.0.0.1:7890', String(pSet.data?.settings?.oauth_proxy_url));
  const pAuth = await fetch(`${BASE}/auth/google`, { redirect: 'manual' });
  check('配代理后授权跳转不受影响', pAuth.status === 501 || pAuth.status === 302, String(pAuth.status));
  await req('PUT', '/admin/settings', { token: adminToken, body: { oauth_proxy_url: '' } });
  const pCleared = await req('GET', '/admin/settings', { token: adminToken });
  check('oauth_proxy_url 清空', pCleared.data?.settings?.oauth_proxy_url === '', String(pCleared.data?.settings?.oauth_proxy_url));

  // 第三方头像下载限制：跳数/超时保存回读；超出范围鍳制；非整数拒收
  await req('PUT', '/admin/settings', { token: adminToken, body: { avatar_redirect_hops: 99, avatar_timeout_seconds: 5 } });
  const avSet = await req('GET', '/admin/settings', { token: adminToken });
  check('avatar 限制保存且跳数鍳至上限 12', avSet.data?.settings?.avatar_redirect_hops === '12' && avSet.data?.settings?.avatar_timeout_seconds === '5', `${avSet.data?.settings?.avatar_redirect_hops}/${avSet.data?.settings?.avatar_timeout_seconds}`);
  const avBad = await req('PUT', '/admin/settings', { token: adminToken, body: { avatar_timeout_seconds: 'abc' } });
  check('avatar 限制非整数 400', avBad.status === 400, String(avBad.status));
  await req('PUT', '/admin/settings', { token: adminToken, body: { avatar_redirect_hops: 12, avatar_timeout_seconds: 60 } });
  const avBack = await req('GET', '/admin/settings', { token: adminToken });
  check('avatar 限制已还原默认', avBack.data?.settings?.avatar_redirect_hops === '12' && avBack.data?.settings?.avatar_timeout_seconds === '60', `${avBack.data?.settings?.avatar_redirect_hops}/${avBack.data?.settings?.avatar_timeout_seconds}`);

  const newTitle = `微光博客·${rnd()}`;
  const put = await req('PUT', '/admin/settings', { token: adminToken, body: { site_title: newTitle, github_client_secret: '__KEEP__' } });
  check('保存配置 200', put.status === 200, JSON.stringify(put.data));

  const site2 = await req('GET', '/site');
  check('公开 /site 立即反映新标题', site2.data?.title === newTitle, String(site2.data?.title));

  // 关于页副标题（第 43 轮，替代原页脚小字）：自定义；置空回退默认；测后还原原值
  const beforeSub = setObj.about_subtitle ?? '';
  const customSub = `光 · ${rnd()}`;
  await req('PUT', '/admin/settings', { token: adminToken, body: { about_subtitle: customSub } });
  const siteF = await req('GET', '/site');
  check('关于页副标题自定义生效', siteF.data?.aboutSubtitle === customSub, String(siteF.data?.aboutSubtitle));
  await req('PUT', '/admin/settings', { token: adminToken, body: { about_subtitle: '' } });
  const siteFd = await req('GET', '/site');
  check('关于页副标题置空回退默认', siteFd.data?.aboutSubtitle === '一个会发光的角落', String(siteFd.data?.aboutSubtitle));
  await req('PUT', '/admin/settings', { token: adminToken, body: { about_subtitle: beforeSub } });
  check('关于页副标题已还原测试前原值', (await req('GET', '/admin/settings', { token: adminToken })).data?.settings?.about_subtitle === beforeSub);

  // ---------- 默认用户名颜色（default_name_color）：保存回读 / 格式校验 / 公开接口回填 ----------
  console.log('\n== 默认用户名颜色 ==');
  const beforeDefColor = (await req('GET', '/admin/settings', { token: adminToken })).data?.settings?.default_name_color ?? '';
  await req('PUT', '/admin/settings', { token: adminToken, body: { default_name_color: '#ff8800' } });
  check('default_name_color 保存并回读', ((await req('GET', '/admin/settings', { token: adminToken })).data?.settings?.default_name_color) === '#ff8800');
  check('default_name_color 非法值 400', (await req('PUT', '/admin/settings', { token: adminToken, body: { default_name_color: 'zzz##' } })).status === 400);
  await req('PUT', '/admin/settings', { token: adminToken, body: { default_name_color: 'aabbcc' } });
  check('default_name_color 无#自动补#', ((await req('GET', '/admin/settings', { token: adminToken })).data?.settings?.default_name_color) === '#aabbcc');
  await req('PUT', '/admin/settings', { token: adminToken, body: { default_name_color: '#ff8800' } });
  // 未自定义颜色的用户：注册响应 / 公开文章列表 / 空间资料都应回填默认色
  const dcReg = await registerUser(BASE, { email: `dc${rnd()}@test.local`, password: 'secret123', name: '默认色用户' });
  check('默认色测试用户注册 201', dcReg.status === 201, JSON.stringify(dcReg.data));
  const dcToken = dcReg.data?.token;
  const dcId = dcReg.data?.user?.id;
  check('注册响应 name_color 回填默认色', dcReg.data?.user?.name_color === '#ff8800', String(dcReg.data?.user?.name_color));
  const dcArt = await req('POST', '/articles', { token: dcToken, body: { title: '默认色验证文章', summary: '', content: '默认色验证正文', status: 'published' } });
  check('默认色用户发文 201', dcArt.status === 201, JSON.stringify(dcArt.data));
  const dcItemId = dcArt.data?.article?.id;
  const dcItem = (await req('GET', `/articles/${dcItemId}`)).data?.article;
  check('文章详情回填默认名字色', !!dcItem && dcItem.author_name_color === '#ff8800', JSON.stringify(dcItem && [dcItem.author_name, dcItem.author_name_color]));
  check('空间资料回填默认名字色', (await req('GET', `/space/${dcId}`)).data?.user?.name_color === '#ff8800');
  // 设置自定义色后优先后端默认色
  await req('PATCH', `/admin/users/${dcId}`, { token: adminToken, body: { name_color: '#123456' } });
  const dcItem2 = (await req('GET', `/articles/${dcItemId}`)).data?.article;
  check('自定义色优先后端默认色', dcItem2?.author_name_color === '#123456', String(dcItem2?.author_name_color));
  // 清理：删文章、删用户、还原默认色
  check('默认色用户删文 200', (await req('DELETE', `/articles/${dcItemId}`, { token: dcToken })).data?.ok === true);
  check('默认色测试用户删除 200', (await req('DELETE', `/admin/users/${dcId}`, { token: adminToken })).data?.ok === true);
  await req('PUT', '/admin/settings', { token: adminToken, body: { default_name_color: beforeDefColor } });
  check('default_name_color 已还原', ((await req('GET', '/admin/settings', { token: adminToken })).data?.settings?.default_name_color) === (beforeDefColor || ''));

  console.log('\n== 注册开关 ==');
  const closeReg = await req('PUT', '/admin/settings', { token: adminToken, body: { register_open: false } });
  check('关闭注册 200', closeReg.status === 200);
  const blocked = await req('POST', '/auth/register', { body: { email: `x${rnd()}@test.local`, password: 'secret123' } });
  check('关闭注册后注册 403', blocked.status === 403, String(blocked.status));
  const site3 = await req('GET', '/site');
  check('/site registerOpen=false', site3.data?.registerOpen === false);
  await req('PUT', '/admin/settings', { token: adminToken, body: { register_open: true } });
  const reopened = await registerUser(BASE, { email: `y${rnd()}@test.local`, password: 'secret123' });
  check('重新开放注册后注册 201', reopened.status === 201, String(reopened.status));

  // 还原标题
  await req('PUT', '/admin/settings', { token: adminToken, body: { site_title: before } });
  const restored = await req('GET', '/site');
  check('标题已还原', restored.data?.title === before, String(restored.data?.title));

  console.log('\n== 个人资料 ==');
  const newName = `改名${rnd()}`;
  const prof = await req('PUT', '/auth/profile', { token: reopened.data.token, body: { name: newName } });
  check('修改昵称 200', prof.status === 200 && prof.data?.user?.name === newName, JSON.stringify(prof.data));

  const emptyName = await req('PUT', '/auth/profile', { token: reopened.data.token, body: { name: '' } });
  check('空昵称 400', emptyName.status === 400, String(emptyName.status));

  // 清理冒烟用户（硬删除）
  for (const id of [userId, dupId, freedId, reopened.data.user.id].filter(Boolean)) {
    await req('DELETE', `/admin/users/${id}`, { token: adminToken });
  }

  console.log(`\n结果：${pass} passed, ${fail} failed\n`);
  if (fail) process.exitCode = 1;
}

main().catch((e) => {
  console.error('冒烟脚本异常:', e);
  process.exitCode = 1;
});
