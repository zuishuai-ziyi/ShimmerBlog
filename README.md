（本项目使用 GLM 5.3, DeepSeek-V4 等模型构建）
# 微光博客 · ShimmerBlog

一个「在深空里写字」的个人博客：纯黑星空背景 + 蓝色毛玻璃前景（白字、无渐变），卡片沿时间轴错落排布，顶栏是常驻的胶囊形浮层。

前后端分离，自带后台控制台（文章、用户、站点配置全都能在页面里改）。

## 技术栈

| 层 | 选型 |
| --- | --- |
| 后端 | Node.js 24 · Express 5 · MySQL 8（mysql2）· JWT · bcryptjs · multer · nodemailer |
| 前端 | Vue 3.5 · TypeScript · Vite · Pinia · Vue Router · axios · marked + DOMPurify |
| 视觉 | 纯 CSS（自定义属性色板 + backdrop-filter 毛玻璃）+ Canvas 星空 |

## 目录结构

```
ShimmerBlog/
├── server/                 # Express API（默认 3010）
│   ├── src/
│   │   ├── index.js        # 启动 + 未捕获异常落盘 crash.log
│   │   ├── app.js          # 路由挂载 / 上传静态 / 前端 SPA 托管 / 统一错误处理
│   │   ├── config.js       # .env 读取
│   │   ├── db.js           # 连接池 + initDatabase()（建库建表 + 管理密码种子）
│   │   ├── uploads.js      # multer（头像 / 文章配图）
│   │   ├── routes/         # auth / articles / admin / site / health
│   │   ├── middleware/     # authRequired / adminRequired
│   │   ├── services/       # mailer（验证码/欢迎/测试邮件）· settings（站点配置 + 邮件模板注册表）
│   │   └── scripts/        # smoke-*.mjs 冒烟脚本、seed-demo.mjs 演示数据
│   └── uploads/            # 运行期上传文件（不提交）
├── web/                    # Vue SPA（dev 5180）
│   └── src/
│       ├── components/     # StarField / TopBar / SiteFooter / TimelineList / ArticleCard / ArticleEditor
│       ├── views/          # Home / Article / About / Login / AuthCallback / Console
│       ├── stores/         # auth（登录态）· site（站点配置）
│       ├── styles/tokens.css  # 9 色板 + 玻璃变量
│       └── api/http.ts     # axios 实例（自动带 Bearer）
├── .github/workflows/      # deploy.yml：推 v* 标签自动构建部署
├── style.txt               # 配色来源
└── logo.png
```

## 快速开始

前置：Node.js ≥ 20、MySQL 8 已启动。

```bash
# 1) 后端依赖与配置
cd server && npm install
cp .env.example .env        # 按需修改；注意下列「坑」

# 2) 前端依赖
cd ../web && npm install

# 3) 启动后端（首次启动会自动建库建表 + 创建管理员）
cd ../server && npm start

# 4) 启动前端
cd ../web && npm run dev
```

打开 http://127.0.0.1:5180/ 。后台登录密码初始为 server/.env 的 `ADMIN_PASSWORD`（开发默认 `shimmer-admin`；首次启动自动以它种子到数据库，之后以数据库为准），登录后台后请在「站点设置 → 修改密码」中立即更换。

### `.env` 两个坑

1. **密码含 `#`、`$` 等字符必须用单引号包住**，否则 dotenv 会把 `#` 之后当注释截断：
   `DB_PASSWORD='p@ss#word$1'`
2. `JWT_SECRET` 务必改成足够长的随机串。

``.env` 关键项见 `server/.env.example`：`PORT`、`JWT_SECRET`、`DB_*`、`ADMIN_PASSWORD`（管理后台密码，首次启动建库时写入哈希；不设管理员邮箱，无管理员用户）、`GITHUB_CLIENT_ID/SECRET`（第三方登录环境变量，仍受支持：首次启动时自动迁移为一条 `github` 登录方式（一次性）；运行时改到后台「SSO 登录」页管理）、`SMTP_*`（可留空）。

## 站点配置（可在后台改，不必改 .env）

登录管理员 → 控制台 → **站点配置**：

| 键 | 作用 |
| --- | --- |
| `site_title` / `site_subtitle` | 顶栏标题、首页副标题与浏览器标题 |
| `site_description` | 站点描述（关于页/SEO 用） |
| `register_open` | 关闭后 `/api/auth/register` 返回 403，登录页隐藏注册 tab |
| （第三方登录） | GitHub / Google / 其他 OAuth2 方式**不再**放在站点设置里，改由后台「SSO 登录」页管理（存 `oauth_providers` 表）；`.env` 里的 `GITHUB_CLIENT_ID/SECRET`、`GOOGLE_CLIENT_ID/SECRET` 仍受支持，首次启动时自动迁移为对应登录方式（一次性，迁移后不再重复导入） |
| `oauth_proxy_url` | 可选。服务器侧访问 GitHub/Google API 走的 HTTP(S) 代理（如 `http://127.0.0.1:7890`），供国内服务器使用第三方登录；留空直连 |
| `avatar_redirect_hops` / `avatar_timeout_seconds` | 第三方头像下载限制：重定向跟随上限（0–12 跳，默认 12）与总超时（1–300 秒，默认 60），后台「SSO 登录」页可改 |
| `default_name_color` | 默认用户名颜色：用户未自定义名称颜色时全站显示的颜色（后台「用户管理」页可改）；内置默认 `#8cc6e2`（前台强调色 --accent） |
| `captcha_enabled` / `captcha_provider` | 行为验证码开关与服务类型：`captcha_provider` = `gocaptcha`（点选，默认）/ `tianai`（天爱滑块，自建 [tianai-captcha](https://github.com/dromara/tianai-captcha) 服务）/ `recaptcha`（Google reCAPTCHA v2 勾选框，后台可切换） |
| `captcha_api` / `captcha_id` / `captcha_verify_api` | GoCaptcha：`captcha_api` 为 go-captcha-service 公开地址（前端取题用，如 `https://go-captcha.xiaoziyi.com`）；`captcha_id` 取题实例（默认 `click-default-ch`）；`captcha_verify_api` 可选，后端二次校验地址（留空用服务地址；同机部署可填内网 `http://127.0.0.1:9700` 免依赖公网证书）。tianai 复用 `captcha_api`（服务公开地址如 `https://tianai-captcha.xiaoziyi.com`）与 `captcha_verify_api`（可选二次验证地址，留空用服务地址；同机可填内网 `http://127.0.0.1:21001`）；`captcha_id` 不用 |
| `recaptcha_site_key` / `recaptcha_secret_key` / `recaptcha_verify_api` | reCAPTCHA v2：`site_key` 前端渲染勾选框；`secret_key` 后端 siteverify 用（后台掩码保存）；`recaptcha_verify_api` 可选校验地址（默认官方国内镜像 `https://recaptcha.net/recaptcha/api/siteverify`，大陆可达） |
| `web_origin` | 站点地址（第三方登录回调后跳回的前端地址，生产环境改成你的域名）；也用于拼 SSO 回调地址 `{web_origin}/api/auth/{slug}/callback`，以及通行密钥 RP 域名的推导源 |
| `passkey_enabled` / `passkey_rp_id` / `passkey_max_per_user` / `passkey_require_uv` | 通行密钥登录：总开关 / RP 域名（留空自动取 `web_origin` 主机名）/ 每用户密钥上限（1–20，默认 5）/ 用户验证档位（`preferred` 或 `required`）；后台「通行密钥」页管理，详见下文「通行密钥登录」 |

- 后台存的值优先于 `.env`；密钥字段读接口只返回掩码（`__KEEP__` 表示保持原值，`__CLEAR__` 表示清空）。
- **关于页副标题**：后台「站点」页可自定义关于页标题下方的副标题（`about_subtitle`）；留空时使用内置默认「一个会发光的角落」。
- **站点 Logo / 用户默认头像**：后台「站点」页上传（`POST/DELETE /api/admin/logo`、`POST/DELETE /api/admin/default-avatar`）。默认头像对所有无头像用户生效（文章卡/文章页/顶栏/控制台/空间页统一回退到 `GET /api/site` 的 `defaultAvatarUrl`）；未设置时使用内置 `web/src/assets/default-avatar.svg`。
- **第三方登录（后台「SSO 登录」页）**：每种登录方式（GitHub / Google / 任意 OAuth2）单独一条记录，填好 Client ID / Secret 并启用后，登录页自动出现对应按钮（按排序值先后展示）；停用只是隐藏入口、用户绑定保留；删除会级联解绑。后台会直接展示当前环境的回调地址。详见下文「SSO/第三方登录管理」。
  - GitHub：GitHub → Settings → Developer settings → OAuth Apps，Authorization callback URL 填 `https://你的域名/api/auth/github/callback`（本地联调填 `http://127.0.0.1:3010/api/auth/github/callback`）。
  - Google：Google Cloud 控制台 → API 和服务 → 凭据，创建 OAuth 客户端（Web 应用），已获授权的重定向 URI 填 `https://你的域名/api/auth/google/callback`（本地联调填 `http://127.0.0.1:3010/api/auth/google/callback`）。注意 Google 对未验证应用默认只允许「测试用户」登录。
  - 回调后按第三方 id 找用户 → 否则按已验证邮箱并档 → 否则建新号（视为已验证邮箱），随后带 token 跳回 `web_origin/auth/callback`。
  - **账号绑定与密码**：个人中心「个人资料」页可修改/设置密码（第三方注册用户首设免验当前密码），并管理 GitHub/Google 绑定——未绑定点「绑定」跳第三方授权（回调仅绑定不登录/建号，目标 id 被其他账号占用时报错），已绑定可解绑（解绑后须仍保留密码或另一第三方，避免无法登录）。`users.publicUser.has_password` 标记是否已设密码。前端把改密做成邮箱栏下方的「修改/设置密码」入口，点开弹窗（`web/src/components/ChangePasswordDialog.vue`）用邮箱验证码改密，第三方绑定小节也并入同一张个人资料卡内。
  - **头像本地化**：第三方登录注册（含邮箱并档）时，服务端后台异步下载第三方头像（不阻塞注册/登录），走与用户上传同规格的校验（png/jpg/gif/webp、≤2MB、魔数嗅探，另加 https 强制、`githubusercontent.com`/`googleusercontent.com`/`ggpht.com` 域名白名单、重定向逐跳复检，跳数上限 0–12 与总超时 1–300 秒后台可配）后转存为本站文件；校验不过则回落默认头像（不影响注册），原始第三方头像地址存 `users.remote_avatar_url`，且每次第三方登录都会刷新（换号重登一次即可更新来源）。绑定过第三方的用户可在个人中心/空间页点「从第三方同步头像」手动重新拉取（GitHub 由用户 id 直接构造公开地址；Google 优先用记录的原始地址，老用户记录缺失时若现有头像仍是白名单域名外链会自动回填当来源；绑定了多个第三方时前端分开按钮让用户选择来源，接口也支持 `body.provider`；每用户 60 秒限频）。历史外链头像用户也可手动同步一键转本站链接。
  - **国内服务器**：直连不了 GitHub/Google API 时，在后台「第三方登录」页填「出站代理」（或环境变量 `OAUTH_PROXY_URL`），令牌换取、用户信息与第三方头像下载请求自动走代理；访客浏览器仍需能自行打开 GitHub / Google 授权页。
  - **VLESS/Reality 节点**：代理字段只认 HTTP(S)/CONNECT 代理，不能直接填 `vless://` 链接——需在应用所在服务器跑一个 sing-box/xray 客户端把节点转成本地 HTTP 端口（sing-box inbound 用 `mixed`，同端口兼 HTTP+SOCKS），再填 `http://127.0.0.1:端口`。线上 198 机现用自建 gost `http://127.0.0.1:3128`（后台已填）。
- **邮件（验证码 / 欢迎 / 测试）**：配置 SMTP 后验证码发到邮箱；未配置时后端把验证码打到服务端控制台，并在 `/api/auth/send-code` 响应里带 `devCode`（前端会显示「开发模式验证码」）。生产环境请务必配置 SMTP。
- **注册需邮箱验证**：注册表单须先点「发送验证码」（`POST /api/auth/send-code` 带 `purpose=register`，邮箱已被占用时直接 409），再带 6 位验证码提交；后端校验通过后建号并直接标记 `email_verified=1`，不再存在未验证账号。测试脚本统一用 `server/scripts/_test-lib.mjs` 的 `registerUser()` 完成「发码→取码→注册」。
- **邮件模板全自定义（后台「邮件」页）**：验证码、注册欢迎、后台测试三类邮件的主题与正文均可在后台自定义并持久化，置空即回退内置默认；正文支持占位符 `{site}`（站点名）/ `{code}`（验证码）/ `{name}`（用户昵称），点击占位符 chip 插入光标处。新用户注册（含验证码首登自动注册、GitHub/Google 首次授权）后自动发送欢迎邮件（SMTP 未配置时静默跳过，不影响注册流程）。
- **发件人格式**：必须包含邮箱地址，推荐 `名称 <you@domain.com>`；只填名称会被自动包装成 `"名称" <SMTP 账号>`（否则 nodemailer 拿不到地址，信封 Return-Path 为空、无 From 头，外域邮箱会拒收或进垃圾桶，且退信也发不回来）。
- **行为验证码（可切换三引擎）**：后台「行为验证码」页可在 GoCaptcha / 天爱滑块 / Google reCAPTCHA v2 之间切换（`captcha_provider`），均做进程内一次一用防重放；验证码服务不可用时 fail-closed（502，不放行）。UI 文案随站点返回的 `captchaEnabled/captchaProvider` 自动启停，未开启时零打扰。
  - **GoCaptcha 点选**：接入独立部署的 [go-captcha-service](https://github.com/wenlng/go-captcha)。填服务地址后生效；前端弹窗取题（`GET {captcha_api}/api/v1/public/get-data?id={captcha_id}`），后端二次校验（`POST {captcha_verify_api‖captcha_api}/api/v1/public/check-data`）并防重放（服务端校验成功后 key 并不立刻作废）。
  - **天爱滑块（tianai）**：接入自建 [tianai-captcha](https://github.com/dromara/tianai-captcha) 服务（Spring Boot，本项目部署于 `tianai-captcha.xiaoziyi.com`）。服务端开二次验证（`captcha.secondary.enabled=true`）：前端 SDK（tac-web，静态资源随站点发布在 `/tac/` 下）自己取题滑块（`GET {captcha_api}/gen?type=SLIDER`）并校验（`POST {captcha_api}/check`），通过后拿验证 `id` 随业务请求提交；后端 GET `{captcha_verify_api‖captcha_api}/check2?id=` 二次确认（一次一用，进程内防重放）。
  - **reCAPTCHA v2 勾选框**：前端用官方国内镜像 recaptcha.net 加载组件（大陆可达，暗色主题适配弹窗），勾选通过后 token 随业务请求提交；后端向 siteverify（默认 `https://recaptcha.net/recaptcha/api/siteverify`）POST secret+response 校验，token 一次一用由 Google 保证 + 本端防重放。
  - **强验证端点**（未验证直接拦截）：登录、发送邮箱验证码、发布文章、上传图片、后台登录。
  - **信用制免二次验证**：注册 / 魔法链接登录（`/auth/login/code`）在「发送邮箱验证码」时验证一次，提交时凭信用（10 分钟内一次）免二次验证，不打扰正常用户；无信用且未带验证码返回 `CAPTCHA_REQUIRED`，前端自动弹窗补验后重提交（攻击者仍需一次真实验证 + 邮箱码，安全性不降）。
  - **风控验证**：修改资料（昵称/简介）10 分钟窗口内前 2 次免验证，超出频率要求完成验证码（带码直接验证通过）；携带验证码的请求必须验证通过，失败不影响信用。
  - **弹窗体验**：原生 `<dialog>.showModal()`（打开时焦点困在弹窗内、背景不可 Tab/交互、页面滚动锁定、点击遮罩不关闭）；验证未通过/失效时弹窗内下方小字提示并自动换题，无需重试整个操作；业务错误（如密码错误）关闭弹窗由表单层展示。错误响应带 `code`（`CAPTCHA_REQUIRED` / `CAPTCHA_FAILED` / `CAPTCHA_UNAVAILABLE`）供前端区分处理。

## SSO/第三方登录管理

第三方登录方式统一存 `oauth_providers` 表，在后台「SSO 登录」页增删改，不再用站点设置里的 `github_client_id` / `github_client_secret` / `google_client_id` / `google_client_secret` 四个键。

| 字段 | 说明 |
| --- | --- |
| `slug` | 登录方式标识（小写字母/数字/`_`/`-`，≤50 字符；保留字如 `login`/`bind`/`oauth` 不可用，`github`/`google` 可用）。决定路由 `/api/auth/:slug` 与回调地址；改 slug 不会丢用户绑定 |
| `name` | 登录页展示的名称（≤100 字符） |
| `type` | `github` / `google` / `generic`：前两者端点留空时用内置预设；`generic` 必须自行填三个端点 |
| `client_id` / `client_secret` | 第三方应用凭据；密钥只写不读（接口返回 `__KEEP__` 表示已设置，另给 `secret_set`） |
| `authorize_url` / `token_url` / `userinfo_url` / `scope` | 授权 / 令牌 / 用户信息端点（须 `https://`）与授权范围（`scope` ≤200） |
| `enabled` | 是否启用（停用后登录页不再出现入口，用户绑定保留） |
| `sort_order` | 展示顺序（越小越靠前） |

- **回调地址**：固定为 `{站点地址}/api/auth/{slug}/callback`（站点地址取 `web_origin`，不依赖请求头）；后台编辑框里直接给出可复制的完整地址，填到第三方应用的回调地址 / redirect URI。
- **内置预设**：`github` → `https://github.com/login/oauth/authorize`、`https://github.com/login/oauth/access_token`、`https://api.github.com/user`（scope `read:user user:email`）；`google` → `https://accounts.google.com/o/oauth2/v2/auth`、`https://oauth2.googleapis.com/token`、`https://openidconnect.googleapis.com/v1/userinfo`（scope `openid email profile`）。
- **用户绑定**：绑定关系存 `user_oauth_accounts`（`user_id` + `provider_slug` + `provider_user_id` + 第三方头像地址），一个用户可同时绑定多个登录方式；绑定 / 解绑接口为 `GET /api/auth/bind/:slug` 与 `DELETE /api/auth/oauth/:slug`。
- **删除即解绑**：删除某种登录方式会级联删除该方式的所有用户绑定（`DELETE /api/admin/oauth-providers/:id`），不可恢复。
- **旧配置迁移**：首次启动时把 `.env` / 旧站点设置里的 `GITHUB_CLIENT_ID/SECRET`、`GOOGLE_CLIENT_ID/SECRET` 自动迁移成 `github` / `google` 两条 provider（`client_id` 与 `client_secret` 齐全才启用），`users.github_id` / `users.google_id` 的历史绑定回填到 `user_oauth_accounts`；迁移后站点设置不再读写那四个键。

## 通行密钥登录（Passkey / WebAuthn）

主站用户可用指纹 / 面容 / PIN / 安全钥匙等通行密钥登录（审核员与管理员仍走原登录方式）。后台「通行密钥」页开启后，登录页出现「使用通行密钥登录」按钮：

- **两种登录姿势**：不填邮箱直接点按钮（discoverable / usernameless，凭据里已存账号）；或先填邮箱，服务端只放行该邮箱绑定的密钥（精确匹配，邮箱未绑密钥时给出引导）。支持 Chrome / Edge 等的**条件式 UI**（邮箱框自动弹出密钥建议，`autocomplete="username webauthn"`）。
- **绑定管理**：控制台「账户设置」卡内添加（注册成功立即引导命名）/ 重命名 / 删除；每账号上限 `passkey_max_per_user`（默认 5）。删除最后一种登录方式会被拦截（须保留密码 / 其他密钥 / 第三方绑定之一，与 OAuth 解绑同语义）。
- **管理员**：用户管理对任意用户「通行密钥」查看并强制撤销（不受最后登录方式限制）。
- **防重放**：注册/登录 challenge 存服务端内存 150 秒、一次性消费；认证器计数器回退（克隆迹象）拒绝登录；挑战里带 `userHandle` / `email` 一致性校验，防止凭据被挪到别的账号。
- **登录提醒**：与密码登录一样发登录提醒邮件（已订阅时）。
- **部署要求**：浏览器 WebAuthn 需要 **HTTPS**（`localhost` 例外）。RP 域名默认取 `web_origin` 主机名（生产 `blog.example.com` → RP ID `blog.example.com`），同 RP ID 的服务可共享凭据；后台可显式指定 `passkey_rp_id`（改为裸 `localhost` 会被拒）。注意 **RP ID 变更后已绑定密钥全部失效**，需重新绑定。
- **数据表**：`user_passkeys`（凭据 id（sha256 索引去重）/ COSE 公钥 / 计数器 / 设备类型与是否云备份 / 名称 / 上次使用时间）；删除用户级联清除。服务端依赖 `@simplewebauthn/server`（MIT）。

## 后台控制台（/admin）

- **七个功能页**：站点 / 邮件 / SSO 登录 / 通行密钥 / **用户 / 文章 / 审核**（后三页已拆成独立组件，切换不丢状态）。
- **数据互关联**：文章列表点作者 → 用户详情；审核记录点标题 → 文章详情、点作者 → 用户详情；详情抽屉内作者↔文章继续互跳（抽屉叠加，后开在上，Esc 点遮罩即关）。
- **用户详情**（`GET /api/admin/users/:id`）：资料（头像/昵称/名称色/邮箱验证/状态/权限/简介/注册时间）+ 写作统计（总文章/已发布/草稿/待审/审核总数/通行密钥数）+ 第三方绑定 + 「TA 的文章」列表；可直接编辑资料、管理通行密钥、跳前台空间、删号。
- **文章详情**（`GET /api/admin/articles/:id`）：完整正文（Markdown 渲染）+ 作者卡 + 审核流水（AI 判定/理由/模型、人工审核员、拒绝理由、时间线）；可置顶/前台打开（已发布）/删除。文章列表支持按标题/摘要/作者昵称搜索、按作者筛选。
- 操作反馈统一右下角 toast（修复了老版用户/文章/审核页提示无显示点的问题）。

## API 概览

| 方法 & 路径 | 说明 |
| --- | --- |
| `GET /api/health` | 健康检查（含数据库连通性） |
| `GET /api/site` | 公开站点信息（标题/副标题/是否开放注册/已启用的第三方登录方式 `oauthProviders`（slug+名称+类型）与 GitHub、Google 是否可用/行为验证码配置与类型/关于页副标题 aboutSubtitle） |
| `POST /api/auth/register` | 邮箱 + 密码 + **邮箱验证码**注册（验证码校验通过即视为邮箱已验证） |
| `POST /api/auth/login` | 密码登录（15 分钟 10 次限流） |
| `POST /api/auth/send-code` | 发送 6 位邮箱验证码（10 分钟有效、一次性；`purpose`：`login` / `register` / `reset` / `change-password`——`register` 要求邮箱未被占用，`reset` 仅向已注册邮箱发送，`change-password` 需登录态且邮箱与当前账号一致，挂行为验证码；未登录 401「未登录」，邮箱与当前账号不符 403「邮箱与当前账号不匹配」） |
| `POST /api/auth/login/code` | 验证码登录（邮箱不存在则自动注册） |
| `POST /api/auth/reset-password` | 忘记密码：邮箱验证码重置密码（每小时 10 次限流） |
| `GET /api/auth/:slug` · `/api/auth/:slug/callback` | 第三方 OAuth 授权跳转 / 回调（`:slug` 为后台「SSO 登录」页配置的登录方式标识，如 `github` / `google` / `gitee`；该方式未配置或未启用返回 501） |
| `GET /api/auth/me` · `PUT /api/auth/profile` · `POST /api/auth/avatar` · `POST /api/auth/avatar/refresh-oauth` | 当前用户 / 改名 / 换头像 / 从第三方同步头像（绑定过 GitHub/Google/其他 OAuth2 才可用，`body.provider` 可指定来源，60s 限频） |
| `PUT /api/auth/password` | 修改/设置密码（15 分钟 5 次；已设密码可验 `currentPassword`，或带邮箱验证码 `code` 免验当前密码（第三方用户首设免验）；带 `code` 时忽略 `currentPassword`：账号未绑定邮箱 400「当前账号未绑定邮箱」，验证码错误/已过期 401「验证码错误或已过期」；`newPassword` 6–100 位，返回 `{ user, message }`） |
| `GET /api/auth/bind/:slug` · `DELETE /api/auth/oauth/:slug` | 绑定第三方（登录态 302 到授权页，回调仅绑定不登录）/ 解绑（解绑后须仍保留密码或另一第三方可登录）；`:slug` 同上 |
| `POST /api/auth/passkey/options` · `POST /api/auth/passkey/verify` | 通行密钥登录：生成认证选项（`body.email` 可选，带则精确匹配该邮箱的密钥、不带则 discoverable）→ 提交断言验证，签发 7 天 JWT（响应与 `POST /login` 同形状，发登录提醒邮件；总开关关闭时 503） |
| `GET /api/auth/passkeys` · `POST /api/auth/passkeys/register/options` · `POST /api/auth/passkeys/register/verify` · `PUT /api/auth/passkeys/:id` · `DELETE /api/auth/passkeys/:id` | 通行密钥管理（登录态）：列表 / 注册选项 / 注册验证（同名密钥已被其他账号占用 409）/ 重命名 / 删除（删除后须保留至少一种登录方式） |
| `GET /api/articles` | 公开文章列表（分页，置顶优先，按发布时间倒序） |
| `GET /api/articles/:id` | 文章详情（草稿仅作者或管理员可见） |
| `GET /api/articles/mine` | 我的文章（含草稿） |
| `POST /api/articles` · `PUT /api/articles/:id` · `DELETE /api/articles/:id` | 发布 / 编辑 / 删除（作者或管理员） || `POST /api/articles/:id/pin` | 置顶 / 取消置顶（管理员） |
| `POST /api/articles/upload-image` | 正文插图上传 |
| `GET /api/admin/users` · `PATCH /api/admin/users/:id` · `DELETE /api/admin/users/:id` | 用户列表 / 禁用启用・权限・名字颜色・改名・改绑邮箱・重置密码 / 删除用户（彻底删除：该用户所有信息清除，文章经外键级联删除，原邮箱可重新注册） |
| `GET /api/admin/settings` · `PUT /api/admin/settings` | 站点配置读写（含邮件模板与默认值元数据，管理员；第三方登录四个键已迁出，不再读写；通行密钥四键：布尔/域名格式/1–20 clamp/枚举校验） |
| `GET /api/admin/users/:id/passkeys` · `DELETE /api/admin/users/:id/passkeys/:pid` | 查看任意用户的通行密钥 / 强制撤销（管理员） |
| `GET /api/admin/oauth-providers` · `POST /api/admin/oauth-providers` · `PUT /api/admin/oauth-providers/:id` · `DELETE /api/admin/oauth-providers/:id` | SSO 登录方式增删改查（`oauth_providers` 表，管理员）：列表含停用项，按 `sort_order`、id 排序；`client_secret` 只返回 `__KEEP__`（已设置）/ `''`（未设置）并另给 `secret_set`；写入时 `__KEEP__`/缺省=不改、`__CLEAR__`=清空；校验失败 400 `{error,message}`、slug 重复 409；删除会级联解绑该方式的所有用户绑定 |

## 界面实现要点

- **星空**（`web/src/components/StarField.vue`）：`<canvas>` 全屏绘制，星点半径 0.4–1.9、速度 0.15–1.0、基础透明度 0.25–1.0、闪烁频率均随机；每帧 `y -= speed * dt/16.7` 向上漂浮，飘出顶部后从底部重生；数量按视口面积自适应（`max(120, w*h/2400)`，1444×828 视口约 500 颗）。纯黑底 + 纯星点，无光晕。
- **毛玻璃 / 透明卡**（`web/src/styles/tokens.css`）：`.glass { background: rgb(61 120 169 / 50%); backdrop-filter: blur(18px) saturate(140%); border: 1px solid rgb(20 138 195 / 45%) }`——顶栏浮层用更实的 `rgb(61 103 125 / 64%)`，关于页区块等仍用玻璃蓝；**文章卡片不用玻璃**：半透明蓝底 `rgb(52 128 191 / 28%)`（比玻璃面的 52% 透明度高，星空可透出）、无 backdrop-filter，细描边 `rgb(140 198 226 / 22%)` + 圆角，hover 提亮到 `rgb(61 140 205 / 42%)` 与边框提亮；输入框提示文本 `::placeholder` 全局设 `rgba(233 244 250 / 60%)`（默认浏览器灰在深底上太暗）；正文与标题统一纯白 `#fff`，全站不使用渐变（按钮/选中态/徽标为半透明白 `rgb(255 255 255 / 15%)`，叠在深底上成淡白胶囊）。色板仍取自 `style.txt`（`#03045e → #caf0f8` 共 9 色）。
- **透明色要按「叠黑后的最终效果」调**：rgba 叠在纯黑上亮度 = 颜色 × alpha——`rgb(61 120 169 / 50%)` 实际渲染为 `rgb(31,60,85)`；卡片 hover `rgb(61 140 205 / 52%)` → `rgb(32,73,107)`（更亮、不位移）；顶栏胶囊 `rgb(61 103 125 / 64%)` → `rgb(39,66,80)`；输入框 `rgb(180 218 238 / 16%)` 叠在面板上 → `rgb(52,98,121)`。实心填充已改半透明白 `--fill: rgb(255 255 255 / 15%)` / `--fill-hover: rgb(255 255 255 / 25%)`；强调色（边框/细线/标签/聚焦环）从同一色相提亮为 `rgb(140,198,226)`。顶栏收缩成胶囊后 `margin-top: 14px`，与视口顶部留空。
- **「登录」按钮**刻意不用工具栏那套玻璃蓝或 `--fill`，改用 `var(--accent)` 淡蓝实心底 + 深色字（对比度 9.03:1），在胶囊里一眼可辨；无阴影、hover 只换底色不位移。
- **胶囊顶栏**（`TopBar.vue`）：常驻胶囊形浮层，不再有「撑满顶部 → 收缩」的展开态——宽度恒为 `min(760px, 100vw - 32px)`、圆角 `999px`、内边距 `8px 18px`、`margin-top: 14px` 与视口顶部留出距离、背景固定 `--glass-bg-strong`；因此不需要滚动监听，滚动时外观也不变化。
- **时间轴**（`TimelineList.vue`）：卡片横向偏移以文章 id 为种子伪随机生成，刷新后位置不变；用 `getBoundingClientRect` 实测每张卡片位置后，在覆盖层 SVG 里用 Catmull-Rom → 三次贝塞尔（张力 1/4，转折圆滑）连接「上一张底部中心 → 下一张顶部中心」，无端点圆点；连线本身近乎透明（opacity 0.18、固定不变、无呼吸动画），每条线上叠一条白色长脉冲（`#ffffff`、opacity 0.38，亮段约线长 45%，间隔段 > 线长保证单光效）以恒定 160px/s 自下而上匀速巡游，走完后停约 1.2s 再重新出现（时长 = 线长/速度，逐条实测 `getTotalLength()`，节奏约 6–10s 贴近旧闪烁感）；`ResizeObserver` + 字体加载后重算；窄于 720px 时归零偏移保证可读。
- **关于页**：普通文档流自上而下排布（4 个玻璃区块 + 配色色板）。

## 验证

```bash
cd server
node scripts/smoke-auth.mjs       # 58 项：注册（含邮箱验证码校验）/登录/验证码/OAuth 绑定（user_oauth_accounts 表）/头像/改名/第三方头像同步（provider 选择/来源回填）/改密与首设/绑定入口与解绑保护
node scripts/smoke-articles.mjs   # 24 项：草稿可见性/权限/分页/置顶/图片上传/测试用户自清理
node scripts/smoke-admin.mjs      # 102 项：用户管理/扩展操作/删除用户/站点配置/密钥掩码/第三方登录与出站代理与头像下载限制配置/默认用户名颜色/注册开关/邮件模板元数据/数据关联与详情（用户详情统计、文章详情全文与审核流水、按作者筛选与搜索）
node scripts/e2e-mail-tpl.mjs     # 20 项：邮件模板全自定义（元数据/持久化/渲染/置空回退默认+还原原值，测试用户自清理）
node scripts/smoke-captcha.mjs    # 48 项：行为验证码三引擎（mock 服务：强验证端点拦截/放行、注册与魔法登录信用制免二次验证、错码兑底拦截、资料修改风控窗口、一 key 一用防重放、服务不可用 502 fail-closed；reCAPTCHA 切换/siteverify/重放/502；tianai 切换/check2 二次验证/重放/502；配置还原）
node scripts/smoke-passkey.mjs     # 41 项：通行密钥登录（虚拟 ES256 认证器）：开关三态/注册/邮箱精确匹配与 usernameless 登录/挑战一次性/计数器回退/userHandle 防挪用/重命名/管理员查看撤销/删除保护/后台设置校验/用户删除级联
cd ../web && npm run build        # vue-tsc 类型检查 + 生产构建
```

冒烟脚本会创建 `@shimmer.dev` / `@test.local` 测试账号与少量文章，跑完请自行清理（或用管理员在控制台删除）。

## 部署（GitHub Actions 自动部署）

**只有推送 `v*` 标签才会触发部署**（`.github/workflows/deploy.yml` 的触发条件是 `on: push: tags: ['v*']`，普通 push 到 `main` 不触发）。触发后由 Actions 构建并部署到线上服务器（`blog.xiaoziyi.com`）的 `/www/wwwroot/ShimmerBlog`（宝塔面板服务器）；也可在 Actions 页面用 `workflow_dispatch` 手动触发（手动触发不会创建 Release）。

一次部署做四件事（部署后服务器上的 `web/dist` 由 Node 直接托管，单端口 3010 同时提供 API 与前端）：`web` 上 `npm ci && npm run build` → `rsync` 后端源码与 `web/dist` 到服务器（`.env`、`node_modules`、`server/uploads`、日志既不覆盖也不删除）→ 服务器 `npm ci --omit=dev` 并重启宝塔 Node 项目 → `curl /api/health` 健康检查（失败即红并打印最近日志）。部署成功后，若本次是 `v*` 标签触发，还会自动 `gh release create --generate-notes` 创建对应的 GitHub Release。

### 发版三步（推送 `v*` 标签即部署）

发布新版本号时，先把 `web/package.json`、`server/package.json` 与 `web/package-lock.json`、`server/package-lock.json` 的根级 `version` 一起改成目标版本（本仓库不会自动 bump，需手动同步这四处）。

```bash
# 1) 提交改动并推送 main
git add <本次改动的文件>   # 或 git add -u（只收已跟踪文件的改动）
git commit -m "chore: release vX.Y.Z"
git push origin main

# 2) 打带注释的版本标签
git tag -a vX.Y.Z -m "release vX.Y.Z"

# 3) 推送标签：触发 deploy.yml 构建部署，成功后自动创建 GitHub Release
git push origin vX.Y.Z
```

### 1. 仓库 Secrets

| Secret | 内容 |
| --- | --- |
| `SSH_HOST` | 服务器地址 |
| `SSH_PORT` | SSH 端口 |
| `SSH_USER` | 部署用户（需可写 `/www/wwwroot` 并能重启服务） |
| `SSH_PRIVATE_KEY` | 该用户 SSH 私钥全文 |

本地已登录 `gh` 时可直接写入：`gh secret set SSH_PRIVATE_KEY --repo <owner>/<repo> < ~/.ssh/<私钥>`。私钥只放 Secrets，绝不入库。

### 2. 服务器一次性准备（宝塔）

1. **数据库**：MySQL 建库 `shimmerblog`（`utf8mb4`），建一个仅授权该库的账号。
2. **`server/.env`**（放服务器上，不入库）：`PORT=3010`、`JWT_SECRET` 用随机长串、`DB_*` 指向上面的库、`ADMIN_PASSWORD` 首次启动写入管理员哈希、SMTP 与生产域名按实际填。
3. **宝塔「网站 → Node 项目 → 添加」**：项目名 `ShimmerBlog`（须与 workflow 里 `NODE_PROJECT` 一致）、项目目录 `/www/wwwroot/ShimmerBlog/server`、启动命令 `npm run start`、端口 `3010`。宝塔会生成重启脚本 `/www/server/nodejs/vhost/scripts/ShimmerBlog.sh` 与 pid 文件，workflow 依赖它们重启；找不到脚本时退化为 `nohup npm run start`。
4. **站点**：宝塔「Node 项目」会自动生成一条 `proxy_pass http://127.0.0.1:3010` 的整站反代站点——直接给它绑定域名、申请 SSL 即可。**不需要**另建静态站点，也**不需要** Nginx 做 `/api`、`/uploads` 的部分路径反代：前端构建产物由 Node 自己托管（`server/src/app.js` 用 `express.static` 提供 `web/dist` 并做 SPA history 回退，路径默认 `../web/dist`，可用环境变量 `WEB_DIST` 覆盖；`/assets` 带 hash 长缓存，入口 HTML 不缓存）。
5. 首次部署前建好目录：`mkdir -p /www/wwwroot/ShimmerBlog/server /www/wwwroot/ShimmerBlog/web/dist`，属主 `www:www`。

### 3. 部署后自检

`curl https://<域名>/api/health` 返回 `{"ok":true,"db":true}`；后台「站点配置 → 前端地址（`web_origin`）」填生产域名。

## 开发注意

- 前端 dev server 绑定 `127.0.0.1:5180`（不是 `localhost`，避免 IPv6/IPv4 解析差异），并通过 Vite 代理把 `/api`、`/uploads` 转发到 `127.0.0.1:3010`。
- 生产部署见上方「部署」一节（GitHub Actions 自动 rsync + 重启宝塔 Node 项目）。手工部署等价于：`cd web && npm run build` → `rsync` 到服务器 → `server` 目录 `npm ci --omit=dev` → 重启 Node。**前端由 Node 托管**（`web/dist` 存在即自动生效，开发时没有 dist 也不影响），因此生产只暴露一个 3010 端口；`web_origin` 改生产域名。
- 上传文件在 `server/uploads/`（头像 `avatars/`、配图 `images/`），已加入 `.gitignore`，备份时别漏。
