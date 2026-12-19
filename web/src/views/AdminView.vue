<template>
  <div class="admin">
    <!-- 校验登录状态中：已过期令牌不会先闪出后台内容 -->
    <div v-if="booting" class="boot">正在验证登录状态…</div>

    <!-- ======== 登录门 ======== -->
    <div v-else-if="!admin.authed" class="gate-col">
      <div class="gate">
        <div class="gate-card">
          <h1><span class="grad">ShimmerBlog</span> 管理后台</h1>
          <p class="gate-sub">请输入管理密码进入</p>
          <form @submit.prevent="doLogin">
            <input
              v-model="password"
              type="password"
              placeholder="管理密码"
              autocomplete="current-password"
            />
            <button type="submit" :disabled="busy">{{ busy ? '验证中…' : '进入后台' }}</button>
          </form>
          <p v-if="gateError" class="gate-err">{{ gateError }}</p>
          <CaptchaDialog v-model:open="gateCaptchaOpen" :action="doLoginWithCaptcha" inline />
          </div>
      </div>
      <SiteFooter tone="light" />
    </div>

    <!-- ======== 后台主体 ======== -->
    <div v-else class="shell">
      <aside class="side">
        <div class="side-brand"><span class="grad">ShimmerBlog</span><br />管理后台</div>
        <nav>
          <button :class="{ on: tab === 'site' }" @click="tab = 'site'">站点</button>
          <button :class="{ on: tab === 'mail' }" @click="tab = 'mail'">邮件</button>
          <button :class="{ on: tab === 'oauth' }" @click="tab = 'oauth'">SSO 登录</button>
          <button :class="{ on: tab === 'passkey' }" @click="tab = 'passkey'">通行密钥</button>
          <button :class="{ on: tab === 'users' }" @click="tab = 'users'">用户</button>
          <button :class="{ on: tab === 'articles' }" @click="tab = 'articles'">文章</button>
          <button :class="{ on: tab === 'review' }" @click="tab = 'review'">审核</button>
        </nav>
        <div class="side-foot">
          <button class="ghost" @click="changePwd">改管理密码</button>
          <button class="ghost danger" @click="logout">退出</button>
        </div>
      </aside>

      <div class="main-col">
        <main class="main">
          <!-- ============ 站点 ============ -->
          <section v-if="tab === 'site'" class="pane">
            <div class="card">
              <h2>站点信息</h2>
              <label class="row"><span>主标题</span><input v-model.trim="siteForm.site_title" /></label>
              <label class="row"><span>副标题</span><input v-model.trim="siteForm.site_subtitle" /></label>
              <label class="row"><span>站点描述</span><input v-model="siteForm.site_description" /></label>
                  <label class="row"><span>关于页副标题</span><input v-model="siteForm.about_subtitle" placeholder="留空用默认：一个会发光的角落" /></label>
            </div>

            <div class="card">
              <h2>站点 Logo</h2>
              <div class="logo-box">
                <img v-if="logoUrl" :src="logoUrl" alt="logo" class="logo-preview" />
                <span v-else class="logo-empty">未设置（使用默认 logo.png）</span>
                <div class="logo-ops">
                  <label class="file-btn">
                    上传新 Logo
                    <input type="file" accept="image/*" hidden @change="uploadLogo" />
                  </label>
                  <button v-if="logoUrl" class="ghost danger" @click="removeLogo">恢复默认</button>
                </div>
              </div>

              <h2 class="mt">用户默认头像</h2>
              <div class="logo-box">
                <img v-if="defaultAvatarUrl" :src="defaultAvatarUrl" alt="默认头像" class="logo-preview" />
                <span v-else class="logo-empty">未设置（使用内置 default 头像）</span>
                <div class="logo-ops">
                  <label class="file-btn">
                    上传默认头像
                    <input type="file" accept="image/*" hidden @change="uploadDefaultAvatar" />
                  </label>
                  <button v-if="defaultAvatarUrl" class="ghost danger" @click="removeDefaultAvatar">恢复内置</button>
                </div>
              </div>
            </div>

            <div class="card">
              <h2>关于页面内容（HTML）</h2>
              <p class="hint">留空则显示内置介绍。仅允许文本、链接、图片、标题、列表等安全标签。</p>
              <textarea v-model="siteForm.about_html" class="ta mono" rows="10" spellcheck="false" />
            </div>

            <div class="card">
              <h2>外站跳转白名单</h2>
              <p class="hint">
                白名单中的域名点击后直接跳转，不再弹出「是否前往外站」确认气泡。每行一个域名（也可用逗号分隔）：<code>example.com</code> 同时匹配 <code>www.example.com</code> 等子域；
                <code>.example.com</code> / <code>*.example.com</code> 只匹配子域（不含 <code>example.com</code> 本身）；可直接粘贴完整 URL，保存时自动只取主机名。
              </p>
              <textarea v-model="siteForm.external_link_whitelist" class="ta mono" rows="6" spellcheck="false" placeholder="example.com&#10;.example.org&#10;https://github.com" />
              <p class="hint" :class="{ ok: whitelistPreview.length > 0 }">
                {{ whitelistPreview.length ? `✓ 归一化后 ${whitelistPreview.length} 条：${whitelistPreview.join('、')}` : '当前未设置白名单（所有站外链接都会弹出确认气泡）' }}
              </p>
              <div class="ops inline">
                <button class="primary" :disabled="saving" @click="saveWhitelistSettings">{{ saving ? '保存中…' : '保存白名单' }}</button>
              </div>
            </div>

            <div class="card">
              <h2>行为验证码</h2>
              <p class="hint">
                启用后，登录、注册、发送邮件验证码、发布文章、上传图片、修改资料与后台登录均需先完成验证。
                支持 GoCaptcha 点选（自建 go-captcha-service）、天爱滑块（自建 tianai-captcha）与 Google reCAPTCHA v2 勾选框（官方国内镜像 recaptcha.net，大陆可达）。
              </p>
              <label class="row check"><input type="checkbox" v-model="captchaEnabledBool" /><span>启用行为验证码</span></label>
              <label class="row">
                <span>验证服务</span>
                <select v-model="captchaForm.captcha_provider">
                  <option value="gocaptcha">GoCaptcha 点选（自建服务）</option>
                  <option value="tianai">天爱滑块（自建 tianai-captcha）</option>
                  <option value="recaptcha">Google reCAPTCHA v2 勾选框</option>
                </select>
              </label>
              <template v-if="captchaForm.captcha_provider === 'gocaptcha'">
                <label class="row"><span>服务地址</span><input v-model.trim="captchaForm.captcha_api" placeholder="https://go-captcha.xiaoziyi.com" /></label>
                <label class="row"><span>实例 ID</span><input v-model.trim="captchaForm.captcha_id" placeholder="click-default-ch" /></label>
                <label class="row"><span>内部校验地址</span><input v-model.trim="captchaForm.captcha_verify_api" placeholder="可选，留空用服务地址；同机可填 http://127.0.0.1:9700" /></label>
                <div class="type-picker">
                  <span class="type-picker-label">可用题型（多选 · 出题时随机取一种 · 至少保留一种）</span>
                  <div class="type-picker-opts">
                    <label v-for="opt in captchaTypeOptions.gocaptcha" :key="opt" class="perm">
                      <input type="checkbox" :value="opt" v-model="captchaTypeValue.gocaptcha" :disabled="isLastType(captchaTypeValue.gocaptcha, opt)" />
                      <span>{{ typeLabel(opt) }}</span>
                    </label>
                  </div>
                </div>
              </template>
              <template v-else-if="captchaForm.captcha_provider === 'tianai'">
                <label class="row"><span>服务地址</span><input v-model.trim="captchaForm.captcha_api" placeholder="https://tianai-captcha.xiaoziyi.com" /></label>
                <label class="row"><span>内部校验地址</span><input v-model.trim="captchaForm.captcha_verify_api" placeholder="可选，留空用服务地址；同机可填 http://127.0.0.1:21001" /></label>
                <p class="hint">前端取题与后端二次验证（/check2）都用服务地址；SDK 静态资源已随站点发布在 /tac/ 下，无需额外配置。</p>
                <div class="type-picker">
                  <span class="type-picker-label">可用题型（多选 · 出题时随机取一种 · 至少保留一种）</span>
                  <div class="type-picker-opts">
                    <label v-for="opt in captchaTypeOptions.tianai" :key="opt" class="perm">
                      <input type="checkbox" :value="opt" v-model="captchaTypeValue.tianai" :disabled="isLastType(captchaTypeValue.tianai, opt)" />
                      <span>{{ typeLabel(opt) }}</span>
                    </label>
                  </div>
                </div>
              </template>
              <template v-else-if="captchaForm.captcha_provider === 'recaptcha'">
                <label class="row"><span>Site Key</span><input v-model.trim="captchaForm.recaptcha_site_key" placeholder="6Le…" /></label>
                <label class="row">
                  <span>Secret Key</span>
                  <input v-model.trim="captchaForm.recaptcha_secret_key" type="password" :placeholder="rcSecretSet ? '已配置，留空保持不变' : '6Le…'" />
                </label>
                <label class="row"><span>校验地址</span><input v-model.trim="captchaForm.recaptcha_verify_api" placeholder="可选，留空用 https://recaptcha.net/recaptcha/api/siteverify" /></label>
              </template>
              <p class="hint" :class="{ ok: captchaOn }">{{ captchaOn ? '✓ 当前已生效：访客与后台均需完成验证' : '当前未启用' }}</p>
              <div class="ops inline">
                <button class="primary" :disabled="saving" @click="saveCaptchaSettings">{{ saving ? '保存中…' : '保存验证码设置' }}</button>
              </div>
            </div>

            <div class="ops">
              <button class="primary" :disabled="saving" @click="saveSettings(['site_title', 'site_subtitle', 'site_description', 'about_subtitle', 'about_html', 'external_link_whitelist'])">
                {{ saving ? '保存中…' : '保存站点设置' }}
              </button>
              <span v-if="flash" class="flash">{{ flash }}</span>
            </div>
          </section>

          <!-- ============ 邮件 ============ -->
          <section v-if="tab === 'mail'" class="pane">
            <div class="card">
              <h2>邮件模板</h2>
              <p class="hint">所有系统邮件的主题与正文均可自定义，留空使用内置默认；点击占位符可插入到正文光标处。</p>

              <div v-for="t in mailTemplates" :key="t.kind" class="tpl">
                <div class="tpl-head">
                  <div>
                    <div class="tpl-name">{{ t.label }}</div>
                    <div class="tpl-desc">{{ t.desc }}</div>
                  </div>
                  <button class="ghost sm" type="button" @click="resetTpl(t)">恢复默认</button>
                </div>
                <label class="row"><span>主题</span><input v-model="mailForm[t.subjectKey]" :placeholder="'默认：' + t.defaultSubject" /></label>
                <div class="body-row"><span>正文</span>
                  <textarea
                    :ref="(el) => setBodyRef(t.kind, el)"
                    v-model="mailForm[t.bodyKey]"
                    class="ta mono"
                    rows="5"
                    spellcheck="false"
                    :placeholder="'默认：' + t.defaultBody"
                  />
                </div>
                <div class="ph-row">
                  <span class="ph-label">占位符</span>
                  <button v-for="p in t.placeholders" :key="p" type="button" class="ph-chip" @click="insertPh(t, p)">{{ p }}</button>
                </div>
              </div>
            </div>

            <div class="card">
              <h2>SMTP 发信配置</h2>
              <p class="hint status" :class="{ ok: smtpEnabled }">{{ smtpEnabled ? '● 已配置，可以发信' : '○ 未配置（将无法发送任何邮件）' }}</p>
              <div class="grid">
                <label class="row"><span>SMTP 主机</span><input v-model.trim="mailForm.smtp_host" placeholder="smtp.example.com" /></label>
                <label class="row"><span>端口</span><input v-model.trim="mailForm.smtp_port" placeholder="465" /></label>
                <label class="row"><span>发件人</span><input v-model.trim="mailForm.smtp_from" placeholder="ShimmerBlog &lt;no-reply@example.com&gt;" /></label>
                <p class="hint">发件人必须包含邮箱地址，推荐格式：<code>名称 &lt;邮箱&gt;</code>；只填名称会导致外域邮箱拒收（信封无地址）。</p>
                <label class="row"><span>账号</span><input v-model.trim="mailForm.smtp_user" /></label>
                <label class="row"><span>密码/授权码</span><input v-model="mailForm.smtp_pass" type="password" :placeholder="smtpPassSet ? '已配置，留空保持不变' : '未配置'" /></label>
                <label class="row check"><input type="checkbox" v-model="smtpSecureBool" /><span>SSL/TLS（465 端口通常勾选）</span></label>
              </div>
            </div>

            <div class="card">
              <h2>发送测试邮件</h2>
              <p class="hint">使用「测试邮件」模板向指定邮箱发一封真实邮件，验证 SMTP 配置。</p>
              <div class="row send-row">
                <input v-model.trim="testTo" placeholder="接收邮箱" />
                <button class="ghost" :disabled="testing" @click="sendTest">{{ testing ? '发送中…' : '发送' }}</button>
              </div>
              <p v-if="testResult" class="hint" :class="{ ok: testOk }">{{ testResult }}</p>
            </div>

            <div class="ops">
              <button class="primary" :disabled="saving" @click="saveMailSettings">
                {{ saving ? '保存中…' : '保存邮件设置' }}
              </button>
              <span v-if="flash" class="flash">{{ flash }}</span>
            </div>
          </section>

          <!-- ============ SSO 登录 ============ -->
          <section v-if="tab === 'oauth'" class="pane">
            <div class="card">
              <div class="list-head">
                <h2>SSO 登录方式 <small>{{ providers.length }} 种</small></h2>
                <button class="primary" :disabled="providerBusy" @click="openProviderCreate()">+ 添加登录方式</button>
              </div>
              <p class="hint">
                登录页按排序展示「已启用且 Client ID / Secret 齐全」的登录方式。停用只是隐藏登录入口，用户绑定仍保留；删除会同时解除所有用户与该方式的绑定。
              </p>
              <div v-if="!providers.length" class="hint">还没有配置任何登录方式，点右上角「添加登录方式」新建（GitHub / Google / 任意兼容 OAuth2 的站点）。</div>
              <div v-else class="tbl-wrap">
                <table class="tbl">
                  <thead>
                    <tr><th>名称</th><th>图标</th><th>标识</th><th>类型</th><th>Client ID</th><th>状态</th><th>排序</th><th></th></tr>
                  </thead>
                  <tbody>
                    <tr v-for="p in providers" :key="p.id">
                      <td>{{ p.name }}</td>
                      <td class="dim">
                        <OauthIcon :icon="p.icon" :icon-url="p.icon_url" :type="p.type" :slug="p.slug" :size="18" />
                      </td>
                      <td class="dim"><code>{{ p.slug }}</code></td>
                      <td><span class="pill type-tag" :class="p.type">{{ providerTypeLabel(p.type) }}</span></td>
                      <td class="dim"><code :title="p.client_id">{{ shortenId(p.client_id) }}</code></td>
                      <td>
                        <button class="pill" :class="providerState(p).cls" :disabled="providerBusy" :title="p.enabled ? '点击停用' : '点击启用'" @click="toggleProvider(p)">
                          {{ providerState(p).text }}
                        </button>
                      </td>
                      <td class="dim">{{ p.sort_order }}</td>
                      <td class="row-ops">
                        <button class="ghost sm" @click="openProviderEdit(p)">编辑</button>
                        <button class="ghost sm danger" :disabled="providerBusy" @click="removeProvider(p)">删除</button>
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>

            <div class="card">
              <h2>出站代理（可选）</h2>
              <p class="hint">服务器直连不了 GitHub / Google API（如国内服务器）时填写 HTTP(S) 代理，例如 <code>http://127.0.0.1:7890</code>；留空直连。仅作用于服务器侧的令牌换取与用户信息请求；访客浏览器仍需能自行打开 GitHub / Google 授权页。</p>
              <label class="row"><span>代理地址</span><input v-model.trim="oauthForm.oauth_proxy_url" placeholder="http://127.0.0.1:7890" autocomplete="off" /></label>
            </div>

            <div class="card">
              <h2>第三方头像</h2>
              <p class="hint">第三方登录头像转存本站时的下载限制：重定向跟随上限 0–12 跳、总超时 1–300 秒；注册/登录时后台异步下载，不阻塞用户操作。</p>
              <label class="row"><span>重定向跳数上限</span><input v-model.trim="oauthForm.avatar_redirect_hops" type="number" min="0" max="12" /></label>
              <label class="row"><span>下载超时（秒）</span><input v-model.trim="oauthForm.avatar_timeout_seconds" type="number" min="1" max="300" /></label>
            </div>

            <div class="ops">
              <button class="primary" :disabled="saving" @click="saveOauthSettings">
                {{ saving ? '保存中…' : '保存代理与头像设置' }}
              </button>
              <span v-if="flash" class="flash">{{ flash }}</span>
            </div>
          </section>

          <!-- ============ 通行密钥 ============ -->
          <section v-if="tab === 'passkey'" class="pane">
            <div class="card">
              <h2>通行密钥登录（WebAuthn）</h2>
              <p class="hint">允许用户在登录页用指纹 / 面容 / PIN / 安全密钥等通行密钥登录，并在「控制台 → 账户设置」中绑定与管理。需用户浏览器支持 WebAuthn（Chrome / Edge / Safari / Firefox 近年版本均可）；生产环境必须 HTTPS，本机 localhost 开发可用。</p>
              <label class="row check"><input type="checkbox" v-model="passkeyEnabledBool" /><span>启用通行密钥登录</span></label>
              <label class="row"><span>RP 域名</span><input v-model.trim="passkeyForm.passkey_rp_id" placeholder="留空自动取站点地址主机名" autocomplete="off" /></label>
              <p class="hint">Relaying Party 域名（不含协议与端口），必须与用户访问站点的域名一致。只在单一域名下访问时留空即可（自动取「站点设置 → 站点地址」的主机名）；换域名后需同步修改，旧密钥在新域名下将无法使用。</p>
              <label class="row"><span>每用户密钥上限</span><input v-model.trim="passkeyForm.passkey_max_per_user" type="number" min="1" max="20" /></label>
              <p class="hint">每位用户最多可同时绑定的通行密钥数量（1–20，默认 5），超出需先删除旧的。</p>
              <label class="row">
                <span>本机验证（UV）</span>
                <select v-model="passkeyForm.passkey_require_uv">
                  <option value="preferred">preferred（推荐）</option>
                  <option value="required">required（更严格）</option>
                </select>
              </label>
              <p class="hint">required 强制每次使用密钥时都做指纹 / PIN 等本机验证（设备被他人拿到也无法滥用，但个别旧设备不支持）；preferred 尽量验证但不强制。</p>
            </div>

            <div class="card">
              <h2>用户密钥管理</h2>
              <p class="hint">在「用户」标签页点击某用户行内的「通行密钥」按钮，可查看其绑定的密钥并强制撤销（如设备丢失）。用户本人可在控制台「账户设置」中自行绑定 / 重命名 / 删除。用户注销时其密钥随账号一并删除。</p>
            </div>

            <div class="ops">
              <button class="primary" :disabled="saving" @click="savePasskeySettings">
                {{ saving ? '保存中…' : '保存通行密钥设置' }}
              </button>
              <span v-if="flash" class="flash">{{ flash }}</span>
            </div>
          </section>

          <!-- ============ 用户 / 文章 / 审核（独立组件，KeepAlive 缓存实例保留状态） ============ -->
          <KeepAlive>
            <UsersPane v-if="tab === 'users'" />
            <ArticlesPane v-else-if="tab === 'articles'" />
            <ReviewPane v-else-if="tab === 'review'" />
          </KeepAlive>
        </main>
        <SiteFooter tone="light" />
      </div>
    </div>

    <!-- 改管理密码弹层 -->
    <div v-if="pwdOpen" class="modal-mask" @click.self="pwdOpen = false">
      <div class="modal">
        <h3>修改管理密码</h3>
        <input v-model="newPwd" type="password" placeholder="新密码（至少 6 位）" />
        <div class="modal-ops">
          <button class="ghost" @click="pwdOpen = false">取消</button>
          <button class="primary" :disabled="saving" @click="savePwd">保存</button>
        </div>
        <p v-if="pwdMsg" class="hint" :class="{ ok: pwdOk }">{{ pwdMsg }}</p>
      </div>
    </div>
    <!-- SSO 登录方式（新增 / 编辑）弹层 -->
    <div v-if="providerOpen" class="modal-mask" @click.self="closeProvider()">
      <div class="modal wide">
        <h3>{{ providerEditing ? '编辑登录方式' : '添加登录方式' }}</h3>
        <label class="row"><span>名称</span><input v-model.trim="providerForm.name" placeholder="登录页展示的名称，如 GitHub / Gitee" /></label>
        <label class="row"><span>标识 slug</span><input v-model.trim="providerForm.slug" placeholder="小写字母 / 数字 / 下划线 / 短横线，如 gitee" /></label>
        <p class="hint">slug 决定登录与回调地址（/api/auth/{slug}/callback），只能用小写字母、数字、下划线或短横线；改 slug 不会丢用户绑定。</p>
        <label class="row">
          <span>类型</span>
          <select v-model="providerForm.type" @change="onProviderTypeChange">
            <option value="github">GitHub（内置端点）</option>
            <option value="google">Google（内置端点）</option>
            <option value="generic">通用 OAuth2（自定义端点）</option>
          </select>
        </label>
        <p v-if="providerForm.type === 'github'" class="hint">
          在 <a :href="ghAppUrl" target="_blank" rel="noopener">GitHub OAuth Apps</a> 创建应用，Authorization callback URL 填下面的回调地址。
        </p>
        <p v-else-if="providerForm.type === 'google'" class="hint">
          在 <a :href="ggAppUrl" target="_blank" rel="noopener">Google Cloud 控制台</a> 创建 OAuth 客户端（Web 应用），已获授权的重定向 URI 填下面的回调地址。
        </p>
        <!-- 图标：内置图标库 + 自定义图片上传（登录页按钮上的图标） -->
        <div class="icon-pick">
          <span class="icon-pick-label">图标</span>
          <div class="icon-pick-body">
            <div class="icon-preview">
              <OauthIcon :icon="providerForm.icon" :icon-url="providerForm.icon_url" :type="providerForm.type" :slug="providerForm.slug" :size="22" />
              <span class="dim">登录页按钮上显示的图标</span>
            </div>
            <div class="icon-grid">
              <button
                v-for="ic in OAUTH_ICONS"
                :key="ic.key"
                type="button"
                class="icon-cell"
                :class="{ on: providerForm.icon === ic.key && !providerForm.icon_url }"
                :title="ic.label"
                @click="pickProviderIcon(ic.key)"
              >
                <OauthIcon :icon="ic.key" :size="18" />
              </button>
            </div>
            <div class="ops inline">
              <label class="file-btn">
                {{ providerIconBusy ? '上传中…' : '上传自定义图标' }}
                <input type="file" accept="image/png,image/jpeg,image/gif,image/webp" hidden @change="uploadProviderIcon" />
              </label>
              <button v-if="providerForm.icon_url" type="button" class="ghost sm" :disabled="providerIconBusy" @click="trimProviderIcon">裁掉透明边距</button>
              <button v-if="providerForm.icon_url" type="button" class="ghost sm danger" :disabled="providerIconBusy" @click="clearProviderIconUrl">移除自定义图片</button>
            </div>
            <p class="hint">上传的图片优先于内置图标；支持 png / jpg / gif / webp（≤ 8MB）。上传时会自动裁掉透明边距并缩到 512px，图标大小与内置图标一致；选内置图标会清除已上传的图片。</p>
          </div>
        </div>
        <label class="row"><span>Client ID</span><input v-model.trim="providerForm.client_id" placeholder="第三方应用的 Client ID" autocomplete="off" /></label>
        <label class="row"><span>Client Secret</span><input v-model="providerForm.client_secret" type="password" :placeholder="providerSecretPlaceholder" autocomplete="new-password" @input="onProviderSecretInput" /></label>
        <div class="ops inline">
          <button v-if="providerSecretSet" class="ghost sm" @click="clearProviderSecret()">清除密钥</button>
          <span v-if="providerSecretClear" class="hint">保存后将清空该密钥</span>
        </div>
        <details class="adv">
          <summary>高级选项（授权 / 令牌 / 用户信息端点）</summary>
          <label class="row"><span>授权地址</span><input v-model.trim="providerForm.authorize_url" :placeholder="providerEndpointPlaceholder('authorize_url')" /></label>
          <label class="row"><span>令牌地址</span><input v-model.trim="providerForm.token_url" :placeholder="providerEndpointPlaceholder('token_url')" /></label>
          <label class="row"><span>用户信息地址</span><input v-model.trim="providerForm.userinfo_url" :placeholder="providerEndpointPlaceholder('userinfo_url')" /></label>
          <label class="row"><span>scope</span><input v-model.trim="providerForm.scope" :placeholder="providerEndpointPlaceholder('scope')" /></label>
          <p class="hint">GitHub / Google 留空即用内置预设端点；通用类型三个地址必填且须以 https:// 开头。</p>
        </details>
        <label class="row check"><input type="checkbox" v-model="providerForm.enabled" /><span>启用（登录页展示该方式）</span></label>
        <label class="row"><span>排序</span><input v-model.number="providerForm.sort_order" type="number" min="0" step="1" /></label>
        <p class="hint cb">回调地址：<code>{{ providerCallbackUrl }}</code></p>
        <p class="hint">{{ providerCallbackHint }}</p>
        <div class="modal-ops">
          <button class="ghost" @click="closeProvider()">取消</button>
          <button class="primary" :disabled="providerBusy" @click="saveProvider()">{{ providerBusy ? '保存中…' : '保存' }}</button>
        </div>
        <p v-if="providerMsg" class="hint err">{{ providerMsg }}</p>
      </div>
    </div>
    <!-- 详情抽屉：用户 / 文章互跳（z 序递增，后开的在上层） -->
    <UserDetailDrawer v-if="userDrawerId" :key="'u' + userDrawerId" :user-id="userDrawerId" :z="userDrawerZ" @close="userDrawerId = null" />
    <ArticleDetailDrawer v-if="articleDrawerId" :key="'a' + articleDrawerId" :article-id="articleDrawerId" :z="articleDrawerZ" @close="articleDrawerId = null" />

    <!-- 全局轻提示（toast）：pane / 抽屉的操作反馈 -->
    <div class="toast-wrap">
      <div v-for="t in toasts" :key="t.id" class="toast">{{ t.msg }}</div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, onUnmounted, provide, reactive, ref, watch } from 'vue';
import adminHttp, { ADMIN_UNAUTHORIZED_EVENT, errMsg } from '../api/adminHttp';
import { isCaptchaFailure } from '../api/http';
import { useAdminStore } from '../stores/admin';
import { useSiteStore } from '../stores/site';
import { useSilentPolling } from '../stores/polling';
import { normalizeWhitelistEntries } from '../utils/externalLink';
import SiteFooter from '../components/SiteFooter.vue';
import CaptchaDialog from '../components/CaptchaDialog.vue';
import OauthIcon from '../components/OauthIcon.vue';
import { OAUTH_ICONS, OAUTH_TYPE_ICON } from '../utils/oauthIcons';
import UsersPane from '../components/admin/UsersPane.vue';
import ArticlesPane from '../components/admin/ArticlesPane.vue';
import ReviewPane from '../components/admin/ReviewPane.vue';
import UserDetailDrawer from '../components/admin/UserDetailDrawer.vue';
import ArticleDetailDrawer from '../components/admin/ArticleDetailDrawer.vue';
import { ADMIN_CROSS } from '../components/admin/adminCross';
import '../styles/admin-shared.css';

const admin = useAdminStore();
// 已有本地令牌时先进入「验证中」态，避免过期令牌先渲染后台内容再跳回登录门
const booting = ref(!!admin.token && !admin.checked);

type Tab = 'site' | 'mail' | 'oauth' | 'passkey' | 'users' | 'articles' | 'review';
const tab = ref<Tab>('site');

/* ---- 登录门 ---- */
const password = ref('');
const busy = ref(false);
const gateError = ref('');
const site = useSiteStore();
const gateCaptchaOpen = ref(false);
const gateCaptchaArg = ref<{ key: string; value: string } | undefined>(undefined);

if (!site.loaded) site.fetch();

async function doLogin() {
  if (!password.value) return;
  // 启用行为验证码时先弹窗验证，验证通过后带 captcha 提交
  if (site.info.captchaEnabled && !gateCaptchaArg.value) {
    gateCaptchaOpen.value = true;
    return;
  }
  busy.value = true;
  gateError.value = '';
  try {
    await admin.login(password.value, gateCaptchaArg.value);
    password.value = '';
    // 登录成功：清掉「登录状态已过期」等登录门提示
    gateError.value = '';
    await bootstrap();
    // 用户 / 文章列表由各 pane（KeepAlive 缓存）首次激活时自行加载
  } catch (e) {
    if (isCaptchaFailure(e)) throw e; // 验证码未通过：抛给弹窗处理（弹窗内提示+自动换题），吞掉会被弹窗误认为成功而关闭
    gateError.value = errMsg(e);
  } finally {
    busy.value = false;
    gateCaptchaArg.value = undefined;
  }
}

async function doLoginWithCaptcha(c: { key: string; value: string }) {
  gateCaptchaArg.value = c;
  try {
    await doLogin();
  } finally {
    // 成功时 doLogin 已把 arg 清空；失败时也清空以便下次重新弹窗
    gateCaptchaArg.value = undefined;
  }
}

function logout() {
  admin.logout();
}

/* ---- 会话过期提示 ---- */
/**
 * 会话过期（401）时在登录门给出可见提示，避免用户被静默退回登录门却不知原因。
 *
 * api/adminHttp.ts 的响应拦截器会广播 ADMIN_UNAUTHORIZED_EVENT：
 * - detail.hadToken === true  → 原本有令牌但已失效（会话过期）→ 提示重新登录
 * - detail.hadToken === false → 本来就没登录（登录门下的正常 401）→ 不提示
 *
 * 文案只写在视图层：store 只负责复位登录态，不携带 UI 文案。
 */
function onAdminUnauthorized(e: Event) {
  const hadToken = (e as CustomEvent<{ hadToken?: boolean }>).detail?.hadToken === true;
  if (!hadToken) return;
  gateError.value = '登录状态已过期，请重新登录';
}

/* ---- 管理密码 ---- */
const pwdOpen = ref(false);
const newPwd = ref('');
const pwdMsg = ref('');
const pwdOk = ref(false);

function changePwd() {
  newPwd.value = '';
  pwdMsg.value = '';
  pwdOpen.value = true;
}

async function savePwd() {
  pwdMsg.value = '';
  try {
    await adminHttp.put('/admin/password', { password: newPwd.value });
    pwdOk.value = true;
    pwdMsg.value = '已更新，下次登录使用新密码。';
  } catch (e) {
    pwdOk.value = false;
    pwdMsg.value = errMsg(e);
  }
}

/* ---- 通用保存 ---- */
const saving = ref(false);
const flash = ref('');
/** flash 展示位置（site/mail/... 用空串；审核区按区块区分，避免多个提示同时出现） */
const flashScope = ref('');
let flashTimer: ReturnType<typeof setTimeout> | undefined;

function showFlash(msg: string) {
  flash.value = msg;
  clearTimeout(flashTimer);
  flashTimer = setTimeout(() => (flash.value = ''), 2600);
}

const siteForm = reactive({ site_title: '', site_subtitle: '', site_description: '', about_subtitle: '', about_html: '', default_name_color: '', external_link_whitelist: '' });
const oauthForm = reactive({ oauth_proxy_url: '', avatar_redirect_hops: '12', avatar_timeout_seconds: '60' });
// 行为验证码（GoCaptcha 点选 / reCAPTCHA v2 勾选框，后台可切换）
const captchaForm = reactive({
  captcha_provider: 'gocaptcha',
  captcha_api: '',
  captcha_verify_api: '',
  captcha_id: 'click-default-ch',
  recaptcha_site_key: '',
  recaptcha_secret_key: '',
  recaptcha_verify_api: '',
});
const captchaEnabledBool = ref(false);
const captchaOn = ref(false);
const rcSecretSet = ref(false);
/* 验证码类型（多选，随机呈现）：白名单与当前勾选值由后端下发（value 为 CSV 字符串） */
interface CaptchaTypesPayload {
  tianai?: { allowed?: string[]; value?: string };
  gocaptcha?: { allowed?: string[]; value?: string };
}
const captchaTypeOptions = reactive({ tianai: [] as string[], gocaptcha: [] as string[] });
const captchaTypeValue = reactive({ tianai: [] as string[], gocaptcha: [] as string[] });
const captchaTypeLabels: Record<string, string> = {
  SLIDER: '滑块',
  ROTATE: '旋转',
  CONCAT: '拼接',
  WORD_IMAGE_CLICK: '文字点选',
  CLICK: '点选',
};
function typeLabel(v: string): string {
  return captchaTypeLabels[v] ?? v;
}
/** 解析后端回传的勾选值（CSV 或数组），非法值过滤；空则回落白名单首项，保证至少一种 */
function parseCaptchaTypes(value: unknown, allowed: string[]): string[] {
  const raw = Array.isArray(value) ? value.map((v) => String(v)) : String(value ?? '').split(',');
  const picked = raw.map((v) => v.trim()).filter((v) => v && allowed.includes(v));
  return picked.length ? picked : allowed.slice(0, 1);
}
/** 取消最后一个勾选项时禁用该 checkbox，保证至少保留一种类型 */
function isLastType(list: string[], value: string): boolean {
  return list.length <= 1 && list.includes(value);
}
// 回调地址以站点配置 web_origin 为准（与后端 redirect_uri 同源：本地 http://localhost:5180，线上域名）；装载配置前先展示当前访问地址
const callbackBase = ref(window.location.origin);
/** 是否拿到了站点配置的 web_origin：没拿到时只显示相对路径回调地址 */
const callbackBaseKnown = ref(false);
const ghAppUrl = 'https://github.com/settings/developers';
const ggAppUrl = 'https://console.cloud.google.com/apis/credentials';

/** 后端返回的邮件模板元数据（每种邮件一份：标签 / 占位符 / 内置默认） */
interface TplMeta {
  kind: string;
  label: string;
  desc: string;
  placeholders: string[];
  subjectKey: string;
  bodyKey: string;
  defaultSubject: string;
  defaultBody: string;
}

const mailTemplates = ref<TplMeta[]>([]);
const mailForm = reactive<Record<string, string>>({});
const smtpSecureBool = ref(false);
const smtpEnabled = ref(false);
const smtpPassSet = ref(false);
const logoUrl = ref('');
const defaultAvatarUrl = ref('');
// Logo / 默认头像的上传（或恢复默认）请求进行中：期间跳过设置轮询，
// 避免轮询回填把刚上传/刚恢复的预览覆盖成旧图
const uploadBusy = ref(false);
// 站点/邮件设置是否已从后端加载成功；未加载前禁止保存，防止空表单覆盖线上配置。
const settingsReady = ref(false);

/* ---- 设置表单基线（未保存修改检测） ---- */
/**
 * 设置表单的「已保存基线」：轮询回填会覆盖表单，脏表单必须跳过轮询。
 * 快照按设置键摊平，覆盖站点 / 邮件 / 第三方登录 / 验证码四组表单——
 * 一次回填会重灌全部 tab 的表单，只看当前 tab 会漏掉别的 tab 的未保存内容。
 */
const settingsBaseline = ref<Record<string, string>>({});

/** 当前各设置表单的取值（摊平为 settingKey → 字符串，便于逐字段比对） */
function currentSettingValues(): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(siteForm)) out[k] = String(v ?? '');
  for (const [k, v] of Object.entries(mailForm)) out[k] = String(v ?? '');
  // smtp_secure 表单里存 '1'/''，勾选框另用布尔量，两处都要纳入比对
  out.smtp_secure = smtpSecureBool.value ? '1' : '0';
  for (const [k, v] of Object.entries(oauthForm)) out[k] = String(v ?? '');
  for (const [k, v] of Object.entries(passkeyForm)) out[k] = String(v ?? '');
  out.passkey_enabled = passkeyEnabledBool.value ? '1' : '0';
  for (const [k, v] of Object.entries(captchaForm)) out[k] = String(v ?? '');
  out.captcha_enabled = captchaEnabledBool.value ? '1' : '0';
  // 勾选值排序后比对：v-model 数组的顺序随用户点击而变，排序后才是「同一组选择」
  out.captcha_tianai_types = [...captchaTypeValue.tianai].sort().join(',');
  out.captcha_gocaptcha_types = [...captchaTypeValue.gocaptcha].sort().join(',');
  return out;
}

/** 任一设置表单存在未保存修改 → 轮询不得回填 */
const settingsDirty = computed(() => {
  const cur = currentSettingValues();
  const base = settingsBaseline.value;
  for (const k of Object.keys(cur)) {
    if ((cur[k] ?? '') !== (base[k] ?? '')) return true;
  }
  return false;
});

/** 保存成功后把已保存字段写回基线（视为已与服务端一致），使轮询可以继续刷新 */
function markSettingsSaved(keys: string[]) {
  const cur = currentSettingValues();
  const next = { ...settingsBaseline.value };
  for (const k of keys) if (k in cur) next[k] = cur[k];
  settingsBaseline.value = next;
}

/** 后台设置接口返回体（GET /admin/settings） */
interface AdminSettingsData {
  settings?: Record<string, string | undefined>;
  mailTemplates?: TplMeta[];
  smtpEnabled?: boolean;
  captchaEnabled?: boolean;
  captchaTypes?: CaptchaTypesPayload;
}

/**
 * 用后端设置回填站点 / 邮件 / 第三方登录 / 验证码表单。
 * 敏感字段（SMTP 密码、reCAPTCHA Secret）沿用后端的 '__KEEP__' 掩码，
 * 与首次加载完全一致，不会把明文写进表单。
 * 注：GitHub / Google 的 Client ID 与 Secret 已迁到 oauth_providers 表（后台「SSO 登录」页），
 * 这里只回填仍属于「站点设置」的第三方登录项（出站代理、头像下载限制）。
 */
function populateSettings(data: AdminSettingsData) {
  const s: Record<string, string | undefined> = data.settings ?? {};
  Object.assign(siteForm, {
    site_title: s.site_title ?? '',
    site_subtitle: s.site_subtitle ?? '',
    site_description: s.site_description ?? '',
    about_subtitle: s.about_subtitle ?? '',
    about_html: s.about_html ?? '',
    default_name_color: s.default_name_color ?? '',
    external_link_whitelist: s.external_link_whitelist ?? '',
  });
  mailTemplates.value = data.mailTemplates ?? [];
  for (const t of mailTemplates.value) {
    mailForm[t.subjectKey] = s[t.subjectKey] ?? '';
    mailForm[t.bodyKey] = s[t.bodyKey] ?? '';
  }
  Object.assign(mailForm, {
    smtp_host: s.smtp_host ?? '',
    smtp_port: s.smtp_port ?? '',
    smtp_from: s.smtp_from ?? '',
    smtp_user: s.smtp_user ?? '',
    smtp_pass: s.smtp_pass ?? '',
    smtp_secure: s.smtp_secure ?? '',
  });
  smtpSecureBool.value = mailForm.smtp_secure === '1';
  smtpEnabled.value = !!data.smtpEnabled;
  smtpPassSet.value = s.smtp_pass === '__KEEP__';
  Object.assign(oauthForm, {
    oauth_proxy_url: s.oauth_proxy_url ?? '',
    avatar_redirect_hops: s.avatar_redirect_hops ?? '12',
    avatar_timeout_seconds: s.avatar_timeout_seconds ?? '60',
  });
  // 通行密钥（WebAuthn）：总开关另用布尔量，其余三个键直接入表单
  Object.assign(passkeyForm, {
    passkey_rp_id: s.passkey_rp_id ?? '',
    passkey_max_per_user: s.passkey_max_per_user ?? '5',
    passkey_require_uv: s.passkey_require_uv === 'required' ? 'required' : 'preferred',
  });
  passkeyEnabledBool.value = s.passkey_enabled === '1';
  if (s.web_origin) {
    callbackBase.value = s.web_origin;
    callbackBaseKnown.value = true;
  }
  Object.assign(captchaForm, {
    captcha_provider: s.captcha_provider === 'recaptcha' ? 'recaptcha' : s.captcha_provider === 'tianai' ? 'tianai' : 'gocaptcha',
    captcha_api: s.captcha_api ?? '',
    captcha_verify_api: s.captcha_verify_api ?? '',
    captcha_id: s.captcha_id ?? 'click-default-ch',
    recaptcha_site_key: s.recaptcha_site_key ?? '',
    recaptcha_secret_key: '',
    recaptcha_verify_api: s.recaptcha_verify_api ?? '',
  });
  rcSecretSet.value = s.recaptcha_secret_key === '__KEEP__';
  captchaEnabledBool.value = s.captcha_enabled === '1';
  captchaOn.value = !!data.captchaEnabled;
  // 验证码类型白名单与当前勾选（后端回传 CSV 字符串）
  const ct: CaptchaTypesPayload = data.captchaTypes ?? {};
  const tianaiAllowedRaw = ct.tianai?.allowed;
  const goAllowedRaw = ct.gocaptcha?.allowed;
  const tianaiAllowed = Array.isArray(tianaiAllowedRaw) && tianaiAllowedRaw.length ? tianaiAllowedRaw : ['SLIDER'];
  const goAllowed = Array.isArray(goAllowedRaw) && goAllowedRaw.length ? goAllowedRaw : ['CLICK'];
  captchaTypeOptions.tianai = [...tianaiAllowed];
  captchaTypeOptions.gocaptcha = [...goAllowed];
  captchaTypeValue.tianai = parseCaptchaTypes(ct.tianai?.value, tianaiAllowed);
  captchaTypeValue.gocaptcha = parseCaptchaTypes(ct.gocaptcha?.value, goAllowed);
  logoUrl.value = s.site_logo_url ?? '';
  defaultAvatarUrl.value = s.default_avatar_url ?? '';
  // 回填即刷新基线：此刻表单内容与服务端一致
  settingsBaseline.value = currentSettingValues();
  // 回填成功即视为「设置已加载」：首屏 bootstrap 失败时，轮询自愈回填同样能解锁保存
  settingsReady.value = true;
}

/** 首次进入后台：拉取设置 + 回填表单（审核设置由 ReviewPane 自行加载与保存） */
async function bootstrap() {
  const { data } = await adminHttp.get('/admin/settings');
  populateSettings(data);
  settingsReady.value = true;
}

/** 轮询用：只回灌设置类表单，不动审核设置（审核设置有独立轮询与独立基线） */
async function reloadSettings() {
  const { data } = await adminHttp.get('/admin/settings');
  // 拉取期间用户可能已开始编辑：此时不回填，避免覆盖未保存内容
  // 未就绪（首屏 bootstrap 失败、基线为空）时允许回填自愈：
  // 否则永远判脏 → 轮询永远不跑 → 设置再也拉不回来
  if (settingsReady.value && settingsDirty.value) return;
  // 请求在途期间可能刚开始上传或保存：此时回填会把旧值盖回去，直接跳过
  if (uploadBusy.value || saving.value) return;
  populateSettings(data);
}

async function saveSettings(keys: string[]): Promise<boolean> {
  if (!settingsReady.value) {
    showFlash('配置尚未加载完成，请刷新页面后再保存');
    return false;
  }
  saving.value = true;
  try {
    const body: Record<string, unknown> = {};
    for (const k of keys) {
      body[k] =
        (siteForm as Record<string, unknown>)[k] ??
        (mailForm as Record<string, unknown>)[k] ??
        (oauthForm as Record<string, unknown>)[k] ??
        (passkeyForm as Record<string, unknown>)[k];
    }
    // 只有本次提交涉及 smtp_secure 时才带上，避免保存审核设置时误改邮件开关
    if (keys.includes('smtp_secure')) body.smtp_secure = smtpSecureBool.value;
    // 同理：通行密钥总开关也只在本次涉及 passkey_enabled 时才提交
    if (keys.includes('passkey_enabled')) body.passkey_enabled = passkeyEnabledBool.value;
    const { data } = await adminHttp.put('/admin/settings', body);
    smtpEnabled.value = !!data.smtpEnabled;
    // 外站跳转白名单：服务端保存时会归一化（去空行/去重/只取主机名），
    // 把归一化结果写回表单再更新基线，否则表单里的原始文本与基线不一致，
    // 下一轮轮询回填会把表单判成「脏」而永久停摆
    if (keys.includes('external_link_whitelist') && Array.isArray(data?.externalLinkWhitelist)) {
      siteForm.external_link_whitelist = (data.externalLinkWhitelist as string[]).join('\n');
    }
    // 已保存字段写回基线：轮询可以继续刷新（其它未保存字段仍保持脏）
    markSettingsSaved(keys);
    // 白名单影响前台「外站跳转确认气泡」：同步前台 store，保存后立即生效
    if (keys.includes('external_link_whitelist')) await site.fetch();
    if (logoUrl.value && keys.includes('site_title')) await refreshSite();
    showFlash('✓ 已保存');
    return true;
  } catch (e) {
    showFlash('保存失败：' + errMsg(e));
    return false;
  } finally {
    saving.value = false;
  }
}

async function saveMailSettings() {
  const keys = mailTemplates.value.flatMap((t) => [t.subjectKey, t.bodyKey]);
  await saveSettings([...keys, 'smtp_host', 'smtp_port', 'smtp_from', 'smtp_user', 'smtp_pass', 'smtp_secure']);
}

/** SSO 登录方式改走 oauth_providers 表（/admin/oauth-providers），这里只保存仍属于「站点设置」的键 */
async function saveOauthSettings() {
  await saveSettings(['oauth_proxy_url', 'avatar_redirect_hops', 'avatar_timeout_seconds']);
}

/* ---- 通行密钥（WebAuthn）设置 ---- */
const passkeyForm = reactive({
  passkey_rp_id: '',
  passkey_max_per_user: '5',
  passkey_require_uv: 'preferred' as 'preferred' | 'required',
});
const passkeyEnabledBool = ref(false);

/** 保存通行密钥设置：布尔总开关单独拼包（同验证码模式），保存后同步前台 store */
async function savePasskeySettings() {
  if (!settingsReady.value) {
    showFlash('配置尚未加载完成，请刷新页面后再保存');
    return;
  }
  saving.value = true;
  try {
    await adminHttp.put('/admin/settings', {
      passkey_enabled: passkeyEnabledBool.value ? '1' : '0',
      passkey_rp_id: passkeyForm.passkey_rp_id,
      passkey_max_per_user: passkeyForm.passkey_max_per_user,
      passkey_require_uv: passkeyForm.passkey_require_uv,
    });
    // passkeyEnabled 影响登录页按钮与控制台管理区块：同步前台站点 store 立即生效
    await site.fetch();
    markSettingsSaved(['passkey_enabled', 'passkey_rp_id', 'passkey_max_per_user', 'passkey_require_uv']);
    showFlash('✓ 已保存');
  } catch (e) {
    showFlash('保存失败：' + errMsg(e));
  } finally {
    saving.value = false;
  }
}

/* ---- SSO 登录方式（oauth_providers 表） ---- */
/** provider 类型：与后端 PROVIDER_TYPES 一致 */
type ProviderType = 'github' | 'google' | 'generic';

interface OauthProvider {
  id: number;
  slug: string;
  name: string;
  type: ProviderType;
  client_id: string;
  /** 后端只回 '__KEEP__'（有值）或 ''（空值），永不下发明文 */
  client_secret: string;
  /** 是否已设置密钥：用于占位提示与「登录页是否可用」判断 */
  secret_set: boolean;
  authorize_url: string;
  token_url: string;
  userinfo_url: string;
  scope: string;
  /** 内置图标 key（留空按 type / slug 回退） */
  icon: string;
  /** 自定义图片地址（优先于内置图标） */
  icon_url: string;
  enabled: boolean | number;
  sort_order: number;
}

/** 各类型的内置预设端点（行内留空即用预设，与后端 OAUTH_PRESETS 一致） */
const PROVIDER_PRESETS: Record<ProviderType, { authorize_url: string; token_url: string; userinfo_url: string; scope: string }> = {
  github: {
    authorize_url: 'https://github.com/login/oauth/authorize',
    token_url: 'https://github.com/login/oauth/access_token',
    userinfo_url: 'https://api.github.com/user',
    scope: 'read:user user:email',
  },
  google: {
    authorize_url: 'https://accounts.google.com/o/oauth2/v2/auth',
    token_url: 'https://oauth2.googleapis.com/token',
    userinfo_url: 'https://openidconnect.googleapis.com/v1/userinfo',
    scope: 'openid email profile',
  },
  generic: { authorize_url: '', token_url: '', userinfo_url: '', scope: '' },
};

/** 系统保留 slug（与后端 RESERVED_PROVIDER_SLUGS 一致）：动态路由 /:slug 不能遮蔽它们 */
const RESERVED_PROVIDER_SLUGS = new Set([
  'login', 'register', 'logout', 'send-code', 'code', 'reset-password', 'bind', 'me',
  'notify-prefs', 'profile', 'password', 'oauth', 'avatar', 'callback', 'api', 'admin',
  'site', 'articles', 'article', 'space', 'review', 'captcha', 'health', 'uploads',
  'settings', 'users', 'user', 'providers', 'public', 'search', 'home', 'index',
  'favicon.ico', 'static', 'assets',
]);
const PROVIDER_SLUG_RE = /^[a-z0-9][a-z0-9_-]{0,49}$/;

const providers = ref<OauthProvider[]>([]);
const providerBusy = ref(false);
const providerOpen = ref(false);
/** 正在编辑的 provider；null = 新建 */
const providerEditing = ref<OauthProvider | null>(null);
const providerForm = reactive({
  slug: '',
  name: '',
  type: 'generic' as ProviderType,
  client_id: '',
  client_secret: '',
  authorize_url: '',
  token_url: '',
  userinfo_url: '',
  scope: '',
  icon: '',
  icon_url: '',
  enabled: true,
  sort_order: 0,
});
/** 已设置密钥（编辑时提示「留空=不修改」） */
const providerSecretSet = ref(false);
/** 图标上传中（期间禁用上传按钮） */
const providerIconBusy = ref(false);
/** 密钥提交语义：keep = 不改、set = 写入新值、clear = 清空 */
const providerSecretMode = ref<'keep' | 'set' | 'clear'>('keep');
const providerMsg = ref('');
/** 类型下拉上一次的值：切换时用来判断端点是否还是上一类型的预设 */
let providerPrevType: ProviderType = 'generic';

function providerTypeLabel(t: string): string {
  return t === 'github' ? 'GitHub' : t === 'google' ? 'Google' : '通用';
}

/** 列表里的 Client ID 缩略显示 */
function shortenId(v: string): string {
  const s = String(v ?? '');
  if (!s) return '—';
  return s.length > 20 ? `${s.slice(0, 18)}…` : s;
}

/** 状态：启用 + Client ID/密钥齐全才算登录页可用 */
function providerState(p: OauthProvider): { text: string; cls: string } {
  if (!p.enabled) return { text: '已停用', cls: 'disabled' };
  if (!p.client_id || !p.secret_set) return { text: '启用但未配齐', cls: 'draft' };
  return { text: '已启用', cls: 'active' };
}

const providerSecretPlaceholder = computed(() => {
  if (providerSecretMode.value === 'clear') return '将清空此密钥';
  return providerSecretSet.value ? '已设置，留空=不修改' : '未配置';
});
const providerSecretClear = computed(() => providerSecretMode.value === 'clear');

/** 端点占位提示：github/google 提示内置预设，generic 提示必填 */
function providerEndpointPlaceholder(field: 'authorize_url' | 'token_url' | 'userinfo_url' | 'scope'): string {
  if (field === 'scope') {
    return providerForm.type === 'generic' ? '可选，如 read:user' : `使用内置预设：${PROVIDER_PRESETS[providerForm.type].scope}`;
  }
  if (providerForm.type === 'generic') return '必填，须以 https:// 开头';
  const preset = PROVIDER_PRESETS[providerForm.type][field];
  return preset ? `使用内置预设：${preset}` : '使用内置预设';
}

/** 回调地址：{站点地址}/api/auth/{slug}/callback（web_origin 缺失时只给相对路径） */
const providerCallbackUrl = computed(() => {
  const slug = providerForm.slug.trim() || 'slug';
  const path = `/api/auth/${slug}/callback`;
  if (!callbackBaseKnown.value) return path;
  return `${callbackBase.value.replace(/\/+$/, '')}${path}`;
});

const providerCallbackHint = computed(() =>
  callbackBaseKnown.value
    ? '把它填到第三方 OAuth 应用的回调地址（redirect URI / callback URL）。'
    : '前面拼上你的站点域名后，填到第三方 OAuth 应用的回调地址。',
);

/** 切换类型：端点还空着（或还是上一类型的预设）时自动填入新类型的预设，方便微调 */
function onProviderTypeChange() {
  const next = providerForm.type;
  const prevPreset = PROVIDER_PRESETS[providerPrevType];
  const nextPreset = PROVIDER_PRESETS[next];
  const urlFields = ['authorize_url', 'token_url', 'userinfo_url'] as const;
  const stillEmpty = urlFields.every((f) => !providerForm[f]);
  const stillPrev = urlFields.every((f) => providerForm[f] === prevPreset[f]);
  if (stillEmpty || stillPrev) {
    for (const f of urlFields) providerForm[f] = nextPreset[f];
    if (!providerForm.scope || providerForm.scope === prevPreset.scope) providerForm.scope = nextPreset.scope;
  }
  // 图标：没选过或还是上一类型的默认图标时，跟随新类型切换（自定义上传的图片不动）
  const prevIcon = OAUTH_TYPE_ICON[providerPrevType];
  const nextIcon = OAUTH_TYPE_ICON[next];
  if (!providerForm.icon || providerForm.icon === prevIcon) providerForm.icon = nextIcon;
  providerPrevType = next;
}

/** 选内置图标：同时清掉已上传的自定义图片（内置图标与自定义图片二选一） */
function pickProviderIcon(key: string) {
  providerForm.icon = key;
  providerForm.icon_url = '';
}

/** 移除已上传的自定义图片（回到内置图标） */
function clearProviderIconUrl() {
  providerForm.icon_url = '';
}

/** 对已上传的自定义图标重新裁掉透明边距（外链图片跨域读不到时会失败提示） */
async function trimProviderIcon() {
  const url = providerForm.icon_url.trim();
  if (!url) return;
  providerIconBusy.value = true;
  providerMsg.value = '';
  try {
    const resp = await fetch(url);
    if (!resp.ok) throw new Error('读取图片失败');
    const blob = await resp.blob();
    const file = new File([blob], 'icon.png', { type: blob.type || 'image/png' });
    const prepared = await prepareProviderIcon(file);
    if (prepared === file) {
      providerMsg.value = '这张图片没有透明边距，无需处理';
      return;
    }
    const fd = new FormData();
    fd.append('file', prepared);
    const { data } = await adminHttp.post('/admin/oauth-providers/icon', fd);
    providerForm.icon_url = String(data.url ?? '');
    showFlash('✓ 已裁掉透明边距，保存后生效');
  } catch (err) {
    providerMsg.value = '处理失败：' + errMsg(err);
  } finally {
    providerIconBusy.value = false;
  }
}

/**
 * 上传前处理自定义图标：
 * 1) 裁掉四周透明边距（不少 logo 自带留白，不裁会让图标主体偏小、与文字的视觉间距显得过大）；
 * 2) 最长边压到 512px（按钮里的图标只有十几像素，无需原图尺寸）。
 * 任何一步失败都退回原文件，不阻断上传。
 */
async function prepareProviderIcon(file: File): Promise<File> {
  try {
    const bitmap = await createImageBitmap(file);
    const maxSide = Math.max(bitmap.width, bitmap.height);
    const scale = maxSide > 512 ? 512 / maxSide : 1;
    const w = Math.max(1, Math.round(bitmap.width * scale));
    const h = Math.max(1, Math.round(bitmap.height * scale));
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      bitmap.close?.();
      return file;
    }
    ctx.drawImage(bitmap, 0, 0, w, h);
    bitmap.close?.();
    // 扫描 alpha 找内容边界（JPEG 无 alpha → alpha 恒为 255，边界即整张图）
    const data = ctx.getImageData(0, 0, w, h).data;
    let minX = w;
    let minY = h;
    let maxX = -1;
    let maxY = -1;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        if (data[(y * w + x) * 4 + 3] > 8) {
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
      }
    }
    if (maxX < 0) return file; // 全透明 → 原样上传
    const hasPad = minX > 0 || minY > 0 || maxX < w - 1 || maxY < h - 1;
    if (!hasPad && scale === 1) return file; // 无需处理
    const cw = maxX - minX + 1;
    const ch = maxY - minY + 1;
    const out = document.createElement('canvas');
    out.width = cw;
    out.height = ch;
    const octx = out.getContext('2d');
    if (!octx) return file;
    octx.drawImage(canvas, minX, minY, cw, ch, 0, 0, cw, ch);
    const blob = await new Promise<Blob | null>((resolve) => out.toBlob(resolve, 'image/png'));
    if (!blob) return file;
    return new File([blob], file.name.replace(/\.[^.]+$/, '') + '.png', { type: 'image/png' });
  } catch {
    return file;
  }
}

/** 上传自定义图标：走后台图片上传通道，返回的 /uploads/images/... 写进 icon_url */
async function uploadProviderIcon(e: Event) {
  const input = e.target as HTMLInputElement;
  const file = input.files?.[0];
  input.value = '';
  if (!file) return;
  if (file.size > 8 * 1024 * 1024) {
    providerMsg.value = '图片不能超过 8MB';
    return;
  }
  providerIconBusy.value = true;
  providerMsg.value = '';
  try {
    const prepared = await prepareProviderIcon(file);
    const fd = new FormData();
    fd.append('file', prepared);
    const { data } = await adminHttp.post('/admin/oauth-providers/icon', fd);
    providerForm.icon_url = String(data.url ?? '');
    showFlash('✓ 图标已上传，保存后生效');
  } catch (err) {
    providerMsg.value = '图标上传失败：' + errMsg(err);
  } finally {
    providerIconBusy.value = false;
  }
}

function openProviderCreate() {
  providerEditing.value = null;
  Object.assign(providerForm, {
    slug: '',
    name: '',
    type: 'generic' as ProviderType,
    client_id: '',
    client_secret: '',
    authorize_url: '',
    token_url: '',
    userinfo_url: '',
    scope: '',
    icon: '',
    icon_url: '',
    enabled: true,
    sort_order: providers.value.length,
  });
  providerSecretSet.value = false;
  providerSecretMode.value = 'keep';
  providerMsg.value = '';
  providerPrevType = 'generic';
  providerOpen.value = true;
}

function openProviderEdit(p: OauthProvider) {
  providerEditing.value = p;
  Object.assign(providerForm, {
    slug: p.slug,
    name: p.name,
    type: p.type,
    client_id: p.client_id,
    client_secret: '',
    authorize_url: p.authorize_url,
    token_url: p.token_url,
    userinfo_url: p.userinfo_url,
    scope: p.scope,
    icon: p.icon || '',
    icon_url: p.icon_url || '',
    enabled: !!p.enabled,
    sort_order: p.sort_order,
  });
  providerSecretSet.value = !!p.secret_set;
  providerSecretMode.value = 'keep';
  providerMsg.value = '';
  providerPrevType = p.type;
  providerOpen.value = true;
}

function closeProvider() {
  providerOpen.value = false;
  providerEditing.value = null;
}

function onProviderSecretInput() {
  providerSecretMode.value = 'set';
}

function clearProviderSecret() {
  providerForm.client_secret = '';
  providerSecretMode.value = 'clear';
}

/** 客户端校验：镜像后端 normalizeProviderInput 的规则（后端仍会再校一遍） */
function validateProvider(): string {
  const slug = providerForm.slug.trim().toLowerCase();
  if (!slug) return '标识（slug）不能为空';
  if (!PROVIDER_SLUG_RE.test(slug)) return '标识只能用小写字母、数字、下划线或短横线，长度 1–50';
  if (RESERVED_PROVIDER_SLUGS.has(slug)) return `标识「${slug}」是系统保留字，请换一个`;
  if (!providerForm.name.trim()) return '名称不能为空';
  if (providerForm.name.trim().length > 100) return '名称最长 100 字';
  if (!providerForm.client_id.trim()) return 'Client ID 不能为空';
  if (providerForm.client_id.trim().length > 255) return 'Client ID 最长 255 字';
  if (providerForm.scope.trim().length > 200) return 'scope 最长 200 字';
  const icon = providerForm.icon.trim().toLowerCase();
  if (icon && !/^[a-z0-9][a-z0-9_-]{0,49}$/.test(icon)) return '图标标识只能用小写字母、数字、下划线或短横线';
  const iconUrl = providerForm.icon_url.trim();
  if (iconUrl && !/^https?:\/\//i.test(iconUrl) && !iconUrl.startsWith('/uploads/')) {
    return '图标地址必须以 http(s):// 开头，或本站 /uploads/ 路径';
  }
  const urls: Array<['authorize_url' | 'token_url' | 'userinfo_url', string]> = [
    ['authorize_url', '授权地址'],
    ['token_url', '令牌地址'],
    ['userinfo_url', '用户信息地址'],
  ];
  for (const [f, label] of urls) {
    const v = providerForm[f].trim();
    if (v && !/^https:\/\//i.test(v)) return `${label} 必须以 https:// 开头`;
  }
  if (providerForm.type === 'generic') {
    for (const [f, label] of urls) if (!providerForm[f].trim()) return `通用类型必须填写${label}`;
  }
  return '';
}

async function saveProvider() {
  const err = validateProvider();
  if (err) {
    providerMsg.value = err;
      return;
  }
  providerBusy.value = true;
  providerMsg.value = '';
  try {
    const body: Record<string, unknown> = {
      slug: providerForm.slug.trim().toLowerCase(),
      name: providerForm.name.trim(),
      type: providerForm.type,
      client_id: providerForm.client_id.trim(),
      authorize_url: providerForm.authorize_url.trim(),
      token_url: providerForm.token_url.trim(),
      userinfo_url: providerForm.userinfo_url.trim(),
      scope: providerForm.scope.trim(),
      icon: providerForm.icon.trim().toLowerCase(),
      icon_url: providerForm.icon_url.trim(),
      enabled: providerForm.enabled ? 1 : 0,
      sort_order: Number(providerForm.sort_order) || 0,
    };
    if (providerSecretMode.value === 'clear') body.client_secret = '__CLEAR__';
    else if (providerSecretMode.value === 'set') body.client_secret = providerForm.client_secret;
    else body.client_secret = providerEditing.value ? '__KEEP__' : '';
    const wasEdit = !!providerEditing.value;
    if (wasEdit && providerEditing.value) await adminHttp.put(`/admin/oauth-providers/${providerEditing.value.id}`, body);
    else await adminHttp.post('/admin/oauth-providers', body);
    closeProvider();
    showFlash(wasEdit ? '✓ 已保存登录方式' : '✓ 已添加登录方式');
    await loadProviders(true);
  } catch (e) {
    providerMsg.value = '保存失败：' + errMsg(e);
    } finally {
    providerBusy.value = false;
  }
}

/** 加载登录方式列表（含停用的） */
async function loadProviders(silent = false) {
  try {
    const { data } = await adminHttp.get('/admin/oauth-providers');
    providers.value = (data.items || []) as OauthProvider[];
  } catch (e) {
    if (!silent) showFlash('加载登录方式失败：' + errMsg(e));
  }
}

/** 快捷启用 / 停用（停用只是隐藏入口，用户绑定保留） */
async function toggleProvider(p: OauthProvider) {
  providerBusy.value = true;
  try {
    await adminHttp.put(`/admin/oauth-providers/${p.id}`, { enabled: p.enabled ? 0 : 1 });
    showFlash(p.enabled ? `已停用「${p.name}」` : `已启用「${p.name}」`);
    await loadProviders(true);
  } catch (e) {
    showFlash('操作失败：' + errMsg(e));
  } finally {
    providerBusy.value = false;
  }
}

/** 删除：后端会级联解除该 provider 的所有用户绑定 */
async function removeProvider(p: OauthProvider) {
  if (!confirm(`确定删除登录方式「${p.name}（${p.slug}）」？\n删除后将解除所有用户与此方式的绑定，且不可恢复。\n仅以此方式登录、且未设置密码的用户将无法再登录。`)) return;
  providerBusy.value = true;
  try {
    await adminHttp.delete(`/admin/oauth-providers/${p.id}`);
    showFlash(`已删除「${p.name}」`);
    await loadProviders(true);
  } catch (e) {
    showFlash('删除失败：' + errMsg(e));
  } finally {
    providerBusy.value = false;
  }
}

/* ---- 外站跳转白名单 ---- */
/** 白名单预览（当前输入归一化后的条目）：提示管理员保存后实际生效的规则 */
const whitelistPreview = computed(() => normalizeWhitelistEntries(siteForm.external_link_whitelist));

async function saveWhitelistSettings() {
  if (!settingsReady.value) {
    showFlash('配置尚未加载完成，请刷新页面后再保存');
    return;
  }
  saving.value = true;
  try {
    const { data } = await adminHttp.put('/admin/settings', { external_link_whitelist: siteForm.external_link_whitelist });
    // 回填服务端归一化后的结果（去空行/去重/URL 只取主机名）
    const normalized: string[] = Array.isArray(data?.externalLinkWhitelist) ? data.externalLinkWhitelist : [];
    siteForm.external_link_whitelist = normalized.join('\n');
    markSettingsSaved(['external_link_whitelist']);
    await site.fetch(); // 同步前台 store，外链白名单立即生效
    showFlash(normalized.length ? `✓ 已保存（${normalized.length} 条白名单）` : '✓ 已保存（白名单为空）');
  } catch (e) {
    showFlash('保存失败：' + errMsg(e));
  } finally {
    saving.value = false;
  }
}

async function saveCaptchaSettings() {
  if (!settingsReady.value) {
    showFlash('配置尚未加载完成，请刷新页面后再保存');
    return;
  }
  saving.value = true;
  try {
    const { data } = await adminHttp.put('/admin/settings', {
      captcha_enabled: captchaEnabledBool.value ? '1' : '0',
      captcha_provider: captchaForm.captcha_provider,
      captcha_api: captchaForm.captcha_api,
      captcha_verify_api: captchaForm.captcha_verify_api,
      captcha_id: captchaForm.captcha_id,
      recaptcha_site_key: captchaForm.recaptcha_site_key,
      // 密码框留空 = 不修改（后端 __KEEP__ 语义），避免误清已配置的 Secret
      recaptcha_secret_key: captchaForm.recaptcha_secret_key || (rcSecretSet.value ? '__KEEP__' : ''),
      recaptcha_verify_api: captchaForm.recaptcha_verify_api,
      // 验证码类型（多选，CSV）：后端按白名单规范化，非法值会被过滤
      captcha_tianai_types: (captchaTypeValue.tianai.length ? captchaTypeValue.tianai : captchaTypeOptions.tianai.slice(0, 1)).join(','),
      captcha_gocaptcha_types: (captchaTypeValue.gocaptcha.length ? captchaTypeValue.gocaptcha : captchaTypeOptions.gocaptcha.slice(0, 1)).join(','),
    });
    captchaOn.value = !!data.captchaEnabled;
    await refreshSite();
    // 保存后刷新多选状态：以服务端规范化后的值为准（后端会过滤非法值并回落默认类型）
    await site.fetch();
    captchaTypeValue.tianai = parseCaptchaTypes(site.info.captchaTianaiTypes, captchaTypeOptions.tianai);
    captchaTypeValue.gocaptcha = parseCaptchaTypes(site.info.captchaGocaptchaTypes, captchaTypeOptions.gocaptcha);
    markSettingsSaved([
      'captcha_enabled',
      'captcha_provider',
      'captcha_api',
      'captcha_verify_api',
      'captcha_id',
      'recaptcha_site_key',
      'recaptcha_secret_key',
      'recaptcha_verify_api',
      'captcha_tianai_types',
      'captcha_gocaptcha_types',
    ]);
    showFlash('✓ 已保存');
  } catch (e) {
    showFlash('保存失败：' + errMsg(e));
  } finally {
    saving.value = false;
  }
}

/* ---- 邮件模板编辑：占位符插入 / 恢复默认 ---- */
const bodyRefs = new Map<string, HTMLTextAreaElement>();

function setBodyRef(kind: string, el: unknown) {
  if (el instanceof HTMLTextAreaElement) bodyRefs.set(kind, el);
  else bodyRefs.delete(kind);
}

function insertPh(t: TplMeta, ph: string) {
  const ta = bodyRefs.get(t.kind);
  const v = String(mailForm[t.bodyKey] ?? '');
  if (!ta) {
    mailForm[t.bodyKey] = v + ph;
    return;
  }
  const s = ta.selectionStart ?? v.length;
  const e = ta.selectionEnd ?? s;
  mailForm[t.bodyKey] = v.slice(0, s) + ph + v.slice(e);
  requestAnimationFrame(() => {
    ta.focus();
    ta.selectionStart = ta.selectionEnd = s + ph.length;
  });
}

function resetTpl(t: TplMeta) {
  mailForm[t.subjectKey] = '';
  mailForm[t.bodyKey] = '';
  showFlash(`「${t.label}」已还原为默认内容，保存后生效`);
}

async function refreshSite() {
  await fetch('/api/site', { cache: 'no-store' }).catch(() => undefined);
}

async function uploadLogo(e: Event) {
  const input = e.target as HTMLInputElement;
  const file = input.files?.[0];
  if (!file) return;
  const fd = new FormData();
  fd.append('file', file);
  uploadBusy.value = true;
  try {
    const { data } = await adminHttp.post('/admin/logo', fd);
    logoUrl.value = data.url;
    await refreshSite();
    showFlash('✓ Logo 已更新');
  } catch (err) {
    showFlash('上传失败：' + errMsg(err));
  } finally {
    uploadBusy.value = false;
  }
  input.value = '';
}

async function removeLogo() {
  uploadBusy.value = true;
  try {
    await adminHttp.delete('/admin/logo');
    logoUrl.value = '';
    await refreshSite();
    showFlash('✓ 已恢复默认 Logo');
  } catch (err) {
    showFlash('操作失败：' + errMsg(err));
  } finally {
    uploadBusy.value = false;
  }
}

async function uploadDefaultAvatar(e: Event) {
  const input = e.target as HTMLInputElement;
  const file = input.files?.[0];
  if (!file) return;
  const fd = new FormData();
  fd.append('file', file);
  uploadBusy.value = true;
  try {
    const { data } = await adminHttp.post('/admin/default-avatar', fd);
    defaultAvatarUrl.value = data.url;
    await refreshSite();
    showFlash('✓ 默认头像已更新');
  } catch (err) {
    showFlash('上传失败：' + errMsg(err));
  } finally {
    uploadBusy.value = false;
  }
  input.value = '';
}

async function removeDefaultAvatar() {
  uploadBusy.value = true;
  try {
    await adminHttp.delete('/admin/default-avatar');
    defaultAvatarUrl.value = '';
    await refreshSite();
    showFlash('✓ 已恢复内置头像');
  } catch (err) {
    showFlash('操作失败：' + errMsg(err));
  } finally {
    uploadBusy.value = false;
  }
}

const testTo = ref('');
const testing = ref(false);
const testResult = ref('');
const testOk = ref(false);

async function sendTest() {
  testing.value = true;
  testResult.value = '';
  try {
    await adminHttp.post('/admin/mail/test', { to: testTo.value });
    testOk.value = true;
    testResult.value = '✓ 测试邮件已发送，请查收';
  } catch (e) {
    testOk.value = false;
    testResult.value = errMsg(e);
  } finally {
    testing.value = false;
  }
}

watch(tab, () => {
  // 进入 SSO 页时拉一次登录方式列表（provider CRUD 不走 settings 轮询）
  if (tab.value === 'oauth') loadProviders();
});

/* ---- 详情抽屉与跨组件互联（provide 给各 pane / 抽屉） ---- */
const usersRefreshTick = ref(0);
const articlesRefreshTick = ref(0);
const userDrawerId = ref<number | null>(null);
const userDrawerZ = ref(100);
const articleDrawerId = ref<number | null>(null);
const articleDrawerZ = ref(100);
let drawerZSeq = 100;
let toastSeq = 0;
const toasts = ref<Array<{ id: number; msg: string }>>([]);

provide(ADMIN_CROSS, {
  openUser(id: number) {
    userDrawerId.value = id;
    userDrawerZ.value = ++drawerZSeq;
  },
  openArticle(id: number) {
    articleDrawerId.value = id;
    articleDrawerZ.value = ++drawerZSeq;
  },
  flash(msg: string) {
    const id = ++toastSeq;
    toasts.value.push({ id, msg });
    setTimeout(() => {
      toasts.value = toasts.value.filter((t) => t.id !== id);
    }, 2600);
  },
  usersRefreshTick,
  articlesRefreshTick,
  refreshUsers() {
    usersRefreshTick.value++;
  },
  refreshArticles() {
    articlesRefreshTick.value++;
  },
  defaultNameColor: computed({
    get: () => siteForm.default_name_color,
    set: (v: string) => {
      siteForm.default_name_color = v;
    },
  }),
  saveDefaultNameColor: () => saveSettings(['default_name_color']),
});

/* ---------------- 轮询（静默刷新，不重建表单状态） ---------------- */
/**
 * 轮询总开关：只有「已登录且会话已校验」才允许轮询。
 * 未登录时轮询会拿到 401，曾触发整页 reload（登录界面反复自动刷新），故未登录不创建定时器：
 * 登录成功后才启动，登出 / 401 失效后立即停止。
 */
const canPoll = computed(() => admin.authed && admin.checked);

// 设置类 tab（站点 / 邮件 / 第三方登录）：三个 tab 的表单数据都来自同一份 GET /admin/settings。
const settingsTabVisible = computed(() => tab.value === 'site' || tab.value === 'mail' || tab.value === 'oauth' || tab.value === 'passkey');
// 任意后台弹窗打开中：弹窗期间不回灌表单，避免打断用户正在进行的操作。
const anyModalOpen = computed(
  () =>
    pwdOpen.value ||
    providerOpen.value ||
    gateCaptchaOpen.value,
);
// 设置表单：30s。跳过：未登录 / 非设置类 tab / 有弹窗打开 / 图片上传中 / 页面隐藏。
// 只重灌设置表单（不回灌审核设置，审核设置有独立轮询）；脏表单时整轮跳过，绝不覆盖未保存内容。
// 未就绪（首屏 bootstrap 失败、基线为空）时允许回填自愈：否则永远判脏 → 轮询永远不跑。
const settingsPolling = useSilentPolling(
  () => reloadSettings(),
  30000,
  () =>
    canPoll.value &&
    settingsTabVisible.value &&
    !anyModalOpen.value &&
    !uploadBusy.value &&
    (!settingsReady.value || !settingsDirty.value),
  () => canPoll.value,
);

// 登录成功 → 开设置轮询（用户/文章/审核的轮询随各自 pane 的激活状态走）；登出 / 401 失效 → 立即停
watch(canPoll, (ok) => {
  if (ok) {
    settingsPolling.start();
  } else {
    settingsPolling.stop();
  }
});

onMounted(async () => {
  // 会话过期提示：组件自己监听（store 已清空登录态，文案留在视图层）
  window.addEventListener(ADMIN_UNAUTHORIZED_EVENT, onAdminUnauthorized);
  // 无论有无令牌都先校验一次会话：过期令牌不会闪现后台内容
  await admin.check();
  booting.value = false;
  if (!admin.authed) return;
  await bootstrap();
});

onUnmounted(() => {
  // 解绑，避免重复绑定与内存泄漏
  window.removeEventListener(ADMIN_UNAUTHORIZED_EVENT, onAdminUnauthorized);
});
</script>

<style scoped>
/* 面板 / 表格 / 弹窗 / 抽屉 / toast 等共享样式已迁至 src/styles/admin-shared.css
   （全局 .admin 前缀，供本视图与 components/admin/ 下的 pane / 抽屉组件共用）。
   本文件只保留后台外壳（登录门 / 侧栏 / 主列）与站点、邮件、SSO、通行密钥四页的专有样式。 */

/* 独立后台风格：白蓝配色 —— 冷白面板 + 湛蓝强调，与前台星空深蓝呼应但更轻盈 */
.admin {
--bg: #f4f7fc;
  --surface: #ffffff;
  --border: #e4eaf4;
  --border-strong: #d5deed;
  --text-1: #16233f;
  --text-2: #46566f;
  --text-3: #8593ab;
  /* 后台浅色主题：默认文字色为深色（覆盖全站暗色主题 body 的白色默认），
     未显式设色的元素全部继承深色，避免残留白字不可读 */
  color: var(--text-1);
  --blue: #2563eb;
  --blue-deep: #1d4ed8;
  --blue-soft: #eef4ff;
  --ring: rgba(37, 99, 235, 0.14);
  --green: #15803d;
  --green-soft: #edfaf2;
  --red: #d3384a;
  --red-soft: #fdf1f3;
  min-height: 100vh;
  background: var(--bg);
  color: var(--text-1);
  font-size: 14px;
}

.grad {
background: linear-gradient(115deg, #2563eb 10%, #38bdf8 90%);
  -webkit-background-clip: text;
  background-clip: text;
  color: transparent;
}

/* 校验登录状态中 */
.boot {
display: flex;
  align-items: center;
  justify-content: center;
  min-height: 100vh;
  font-size: 13.5px;
  color: var(--text-3);
}

.gate-col {
display: flex;
  flex-direction: column;
  min-height: 100vh;
}

/* 登录门 */
.gate {
flex: 1 0 auto;
  display: flex;
  align-items: center;
  justify-content: center;
  background:
    radial-gradient(900px 460px at 14% -10%, rgba(37, 99, 235, 0.13), transparent 62%),
    radial-gradient(760px 420px at 88% 110%, rgba(56, 189, 248, 0.12), transparent 60%),
    linear-gradient(180deg, #f7faff 0%, #edf3fc 100%);
}

.gate-card {
width: min(400px, calc(100vw - 40px));
  padding: 40px 36px;
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: 18px;
  box-shadow: 0 24px 60px -24px rgba(23, 43, 99, 0.28);
}

.gate-card h1 {
font-size: 21px;
  margin: 0 0 8px;
  color: var(--text-1);
  letter-spacing: 0.2px;
}

.gate-sub {
margin: 0 0 24px;
  color: var(--text-3);
}

.gate-card form {
display: flex;
  flex-direction: column;
  gap: 12px;
}

.gate-card input {
width: 100%;
  box-sizing: border-box;
  padding: 12px 14px;
  background: #fbfcfe;
  border: 1px solid var(--border-strong);
  border-radius: 10px;
  color: var(--text-1);
  font-size: 14px;
  outline: none;
  transition: border-color 0.15s, box-shadow 0.15s;
}

.gate-card input:focus {
border-color: var(--blue);
  box-shadow: 0 0 0 3px var(--ring);
  background: #fff;
}

.gate-card button {
padding: 12px 0;
  border: 0;
  border-radius: 10px;
  background: linear-gradient(180deg, #3574f2, var(--blue));
  color: #fff;
  font-weight: 600;
  font-size: 14px;
  letter-spacing: 2px;
  cursor: pointer;
  box-shadow: 0 8px 18px -8px rgba(37, 99, 235, 0.55);
  transition: background 0.15s, transform 0.1s;
}

.gate-card button:hover {
background: linear-gradient(180deg, #2c69e6, var(--blue-deep));
}

.gate-card button:active {
transform: translateY(1px);
}

.gate-err {
color: var(--red);
  font-size: 13px;
  margin: 14px 0 0;
}

/* 主体布局 */
.shell {
display: flex;
  min-height: 100vh;
}

/* 右侧内容列：内容撑开 + 页脚贴底 */
.main-col {
flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
}

.side {
width: 212px;
  flex: none;
  padding: 28px 16px 22px;
  background: var(--surface);
  border-right: 1px solid var(--border);
  display: flex;
  flex-direction: column;
  gap: 26px;
  position: sticky;
  top: 0;
  height: 100vh;
  box-sizing: border-box;
}

.side-brand {
font-size: 16px;
  font-weight: 700;
  color: var(--text-1);
  line-height: 1.5;
  padding: 0 8px;
}

.side-brand span {
font-size: 17px;
}

.side-brand::after {
content: '';
  display: block;
  width: 28px;
  height: 3px;
  margin-top: 10px;
  border-radius: 2px;
  background: linear-gradient(90deg, var(--blue), #38bdf8);
}

.side nav {
display: flex;
  flex-direction: column;
  gap: 4px;
}

.side nav button {
text-align: left;
  padding: 10px 14px;
  border: 0;
  border-radius: 9px;
  background: transparent;
  color: var(--text-2);
  font-size: 14px;
  cursor: pointer;
  transition: background 0.15s, color 0.15s;
}

.side nav button:hover {
background: #f2f6fd;
  color: var(--text-1);
}

.side nav button.on {
background: var(--blue-soft);
  color: var(--blue);
  font-weight: 600;
}

.side-foot {
margin-top: auto;
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.main {
flex: 1;
  padding: 36px 46px 64px;
  max-width: 1020px;
  box-sizing: border-box;
}

/* 邮件模板卡片 */
.tpl {
border: 1px solid var(--border);
  border-radius: 12px;
  padding: 16px 18px 14px;
  margin-bottom: 14px;
  background: #fcfdff;
}

.tpl:last-child {
margin-bottom: 0;
}

.tpl-head {
display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 12px;
}

.tpl-name {
font-size: 13.5px;
  font-weight: 600;
  color: var(--text-1);
}

.tpl-desc {
font-size: 12px;
  color: var(--text-3);
  margin-top: 2px;
}

.ph-row {
display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: 2px;
}

.ph-label {
font-size: 12px;
  color: var(--text-3);
}

.ph-chip {
padding: 2px 10px;
  border: 1px solid #c4d5f5;
  border-radius: 999px;
  background: var(--blue-soft);
  color: var(--blue);
  font-size: 12px;
  font-family: ui-monospace, Consolas, monospace;
  cursor: pointer;
  transition: background 0.15s, border-color 0.15s;
}

.ph-chip:hover {
background: #dfeaff;
  border-color: #9db9f7;
}

/* Logo */
.logo-box {
display: flex;
  align-items: center;
  gap: 18px;
  padding: 14px 16px;
  background: #f8fafd;
  border: 1px solid var(--border);
  border-radius: 12px;
}

.logo-preview {
width: 46px;
  height: 46px;
  object-fit: contain;
  border-radius: 9px;
  background: #fff;
  border: 1px solid var(--border);
  padding: 3px;
}

.logo-empty {
color: var(--text-3);
  font-size: 13px;
}

.logo-ops {
display: flex;
  gap: 10px;
  margin-left: auto;
}

.file-btn {
padding: 8px 14px;
  border: 1px dashed #b3c4e2;
  border-radius: 9px;
  color: var(--text-2);
  font-size: 13px;
  cursor: pointer;
  background: #fff;
  transition: color 0.15s, border-color 0.15s;
}

.file-btn:hover {
color: var(--blue);
  border-color: var(--blue);
}

.send-row {
max-width: 440px;
}

.send-row input {
background: #fff;
}

/* 验证码类型多选：标题 + 一行选项 + 小字说明 */
.type-picker {
margin: 4px 0 12px;
}

.type-picker-label {
display: block;
  font-size: 13px;
  color: var(--text-3);
  margin-bottom: 8px;
}

.type-picker-opts {
display: flex;
  align-items: center;
  gap: 16px;
  flex-wrap: wrap;
}

.type-picker-opts .perm {
color: var(--text-2);
}

.type-picker-opts label {
display: inline-flex;
  align-items: center;
  gap: 6px;
  cursor: pointer;
}

.type-picker-opts input[type='checkbox'] {
margin: 0;
}

/* SSO 登录方式：类型徽标（不可点击，区别于可点击的状态 pill） */
.pill.type-tag {
cursor: default;
  padding: 2px 10px;
  font-size: 12px;
}

.pill.type-tag.github {
color: var(--text-1);
  background: #f2f5fa;
}

.pill.type-tag.google {
color: var(--blue);
  background: var(--blue-soft);
}

.pill.type-tag.generic {
color: var(--text-2);
  background: #f6f8fc;
}

/* SSO 弹层：高级折叠区 */
.adv {
margin: 2px 0 14px;
  padding: 10px 12px;
  border: 1px solid var(--border);
  border-radius: 10px;
  background: #fbfcfe;
}

.adv summary {
cursor: pointer;
  color: var(--text-2);
  font-size: 13px;
}

.adv[open] summary {
margin-bottom: 10px;
  color: var(--text-1);
}

/* 回调地址：长 URL 需要换行 */
.hint.cb code {
word-break: break-all;
}

/* 登录方式图标选择器（内置图标网格 + 自定义图片） */
.icon-pick {
display: flex;
  gap: 12px;
  margin: 14px 0;
}

.icon-pick-label {
width: 84px;
  flex: none;
  padding-top: 6px;
  color: var(--text-2);
  font-size: 13px;
}

.icon-pick-body {
flex: 1;
  min-width: 0;
}

.icon-preview {
display: flex;
  align-items: center;
  gap: 10px;
  margin-bottom: 10px;
  font-size: 13px;
}

.icon-grid {
display: grid;
  grid-template-columns: repeat(auto-fill, minmax(38px, 1fr));
  gap: 8px;
  max-height: 148px;
  overflow-y: auto;
  padding: 4px 2px;
}

.icon-cell {
display: flex;
  align-items: center;
  justify-content: center;
  height: 38px;
  color: var(--text-1);
  background: #fff;
  border: 1px solid var(--glass-border);
  border-radius: 9px;
  cursor: pointer;
  transition: color 0.15s, border-color 0.15s, box-shadow 0.15s;
}

.icon-cell:hover {
color: var(--blue);
  border-color: var(--blue);
}

.icon-cell.on {
color: var(--blue);
  border-color: var(--blue);
  box-shadow: 0 0 0 2px rgb(37 99 235 / 20%);
}

@media (max-width: 720px) {
.side {
  width: 64px;
      padding: 18px 8px;
}

.side-brand {
  display: none;
}

.side nav button {
  padding: 10px 0;
      text-align: center;
      font-size: 12px;
}

.main {
  padding: 22px 16px 60px;
}
}

</style>

