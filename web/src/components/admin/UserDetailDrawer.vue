<template>
  <div>
    <div class="drawer-mask" :style="{ zIndex: z }" @click="emit('close')"></div>
    <aside class="drawer" :style="{ zIndex: z + 1 }" role="dialog" aria-label="用户详情">
      <template v-if="!data">
        <header class="drawer-head">
          <div class="dh-txt dim">{{ error || '加载中…' }}</div>
          <button class="ghost sm" @click="emit('close')">关闭 ✕</button>
        </header>
      </template>
      <template v-else-if="data.user">
        <header class="drawer-head">
          <div class="uh">
            <img :src="avatarOf(data.user)" class="uh-avatar" alt="" />
            <div class="uh-txt">
              <strong class="u-name" :style="data.user.name_color ? { color: data.user.name_color } : undefined">{{ data.user.name }}</strong>
              <span class="dim">{{ data.user.email }}</span>
            </div>
          </div>
          <button class="ghost sm" @click="emit('close')">关闭 ✕</button>
        </header>

        <div class="drawer-body">
          <h4 class="drawer-sec-title">资料</h4>
          <table class="kv">
            <tbody>
              <tr><th>ID</th><td>{{ data.user.id }}</td></tr>
              <tr><th>昵称</th><td><span class="u-name" :style="data.user.name_color ? { color: data.user.name_color } : undefined">{{ data.user.name }}</span></td></tr>
              <tr><th>邮箱</th><td>{{ data.user.email || '-' }} <span v-if="data.user.email_verified" class="pill published">已验证</span><span v-else class="pill draft">未验证</span></td></tr>
              <tr><th>状态</th><td><span class="pill" :class="data.user.status">{{ data.user.status === 'active' ? '正常' : '已禁用' }}</span></td></tr>
              <tr><th>权限</th><td>{{ permText(data.user.permissions) }}</td></tr>
              <tr><th>名称颜色</th><td><code>{{ data.user.name_color || '跟随站点默认' }}</code></td></tr>
              <tr><th>个人简介</th><td>{{ data.user.bio || '-' }}</td></tr>
              <tr><th>注册时间</th><td>{{ fmtDateTime(data.user.created_at) }}</td></tr>
            </tbody>
          </table>

          <template v-if="(data.oauth_providers ?? []).length">
            <h4 class="drawer-sec-title">第三方登录绑定</h4>
            <div class="chips">
              <span v-for="o in data.oauth_providers" :key="o.provider + o.provider_user_id" class="chip">{{ o.provider }} · {{ o.provider_user_id }}</span>
            </div>
          </template>

          <h4 class="drawer-sec-title">统计</h4>
          <div class="stat-grid">
            <div class="stat"><b>{{ data.stats.articles_total }}</b><span>文章总数</span></div>
            <div class="stat"><b>{{ data.stats.published }}</b><span>已发布</span></div>
            <div class="stat"><b>{{ data.stats.drafts }}</b><span>草稿</span></div>
            <div class="stat"><b>{{ data.stats.review_pending }}</b><span>待审</span></div>
            <div class="stat"><b>{{ data.stats.review_total }}</b><span>审核记录</span></div>
            <div class="stat"><b>{{ data.stats.passkeys }}</b><span>通行密钥</span></div>
          </div>

          <h4 class="drawer-sec-title">TA 的文章</h4>
          <div v-if="articles.length" class="ua-list">
            <button v-for="a in articles" :key="a.id" class="ua-item" :title="`查看「${a.title}」的详情`" @click="cross.openArticle(a.id)">
              <span class="ua-title">{{ a.title }}</span>
              <span class="ua-meta dim">
                <span class="pill sm" :class="a.status">{{ a.status === 'published' ? '已发布' : '草稿' }}</span>
                <span v-if="a.review_state === 'pending'" class="pill sm pending">待审</span>
                {{ fmtDate(a.updated_at) }}
              </span>
            </button>
          </div>
          <p v-else class="hint">{{ articlesLoaded ? 'TA 还没有文章。' : '文章加载中…' }}</p>
        </div>

        <footer class="drawer-ops">
          <span class="dim" style="flex: 1"></span>
          <a class="ghost" :href="`/space/${data.user.id}`" target="_blank">访问空间</a>
          <button class="ghost" @click="editOpen = true">编辑资料</button>
          <button class="ghost" @click="passkeyOpen = true">通行密钥 {{ data.stats.passkeys ? `(${data.stats.passkeys})` : '' }}</button>
          <button class="ghost danger" @click="removeUser">删除用户</button>
        </footer>

        <!-- 编辑 / 通行密钥弹窗（共享组件；抽屉不受 KeepAlive 影响，弹窗直接挂在抽屉层之上） -->
        <AdminUserEditDialog v-if="editOpen" :user="data.user" @saved="onEdited" @close="editOpen = false" />
        <AdminUserPasskeyDialog v-if="passkeyOpen" :user="data.user" @close="passkeyOpen = false" />
      </template>
    </aside>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import adminHttp, { errMsg } from '../../api/adminHttp';
import { injectStrict } from './injectStrict';
import { ADMIN_CROSS } from './adminCross';
import { fmtDate, fmtDateTime } from './util';
import type { AdminArticle, AdminUserDetail } from './types';
import AdminUserEditDialog from './AdminUserEditDialog.vue';
import AdminUserPasskeyDialog from './AdminUserPasskeyDialog.vue';
import bundledAvatar from '../../assets/default-avatar.svg';

const props = defineProps<{ userId: number; z: number }>();
const emit = defineEmits<{ (e: 'close'): void }>();

const cross = injectStrict(ADMIN_CROSS, 'UserDetailDrawer');

const data = ref<AdminUserDetail | null>(null);
const error = ref('');
const articles = ref<AdminArticle[]>([]);
const articlesLoaded = ref(false);
const editOpen = ref(false);
const passkeyOpen = ref(false);

const articleParams = computed(() => ({ author: props.userId, pageSize: 10 }));

function avatarOf(u: AdminUserDetail['user']): string {
  return u.avatar_url || bundledAvatar;
}

function permText(perms: string[] | null | undefined): string {
  return !perms ? '全部（默认）' : perms.length ? perms.join('、') : '无';
}

async function load() {
  error.value = '';
  data.value = null;
  try {
    const { data: body } = await adminHttp.get<AdminUserDetail>(`/admin/users/${props.userId}`);
    data.value = body;
  } catch (e) {
    error.value = '加载失败：' + errMsg(e);
  }
}

async function loadArticles() {
  articlesLoaded.value = false;
  try {
    const { data } = await adminHttp.get('/admin/articles', { params: articleParams.value });
    articles.value = data.items;
  } catch {
    articles.value = [];
  } finally {
    articlesLoaded.value = true;
  }
}

/** 编辑弹窗保存成功：刷新详情与文章列表、通知用户列表 pane */
function onEdited() {
  editOpen.value = false;
  load();
  cross.refreshUsers();
}

async function removeUser() {
  const u = data.value?.user;
  if (!u) return;
  if (!confirm(`确定删除用户「${u.name}（${u.email ?? '无邮箱'}）」？\n删除后该用户的所有信息将被清除，其文章将一并删除，且不可恢复。`)) return;
  try {
    await adminHttp.delete(`/admin/users/${u.id}`);
    cross.flash(`已删除「${u.name}」`);
    cross.refreshUsers();
    emit('close');
  } catch (e) {
    cross.flash('删除失败：' + errMsg(e));
  }
}

onMounted(() => {
  load();
  loadArticles();
});

/* 通行密钥弹窗关闭后（可能撤销了密钥）刷新统计 */
watch(passkeyOpen, (open) => {
  if (!open) load();
});
</script>
