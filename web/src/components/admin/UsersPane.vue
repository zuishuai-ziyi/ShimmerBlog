<template>
  <section class="pane">
    <div class="card">
      <div class="list-head">
        <h2>用户管理 <small>{{ userTotal }} 人</small></h2>
        <input v-model.trim="userQuery" class="search" placeholder="搜索邮箱 / 昵称…" @input="searchUsers" />
      </div>
      <div class="default-color">
        <span class="dim">默认用户名颜色（未自定义时显示）</span>
        <input type="color" v-model="defaultColor" />
        <code class="dim">{{ defaultColor }}</code>
        <button class="ghost sm" :disabled="savingColor" @click="saveDefaultColor">{{ savingColor ? '保存中…' : '保存' }}</button>
      </div>
      <div class="tbl-wrap">
        <table class="tbl">
          <thead>
            <tr><th>ID</th><th>用户</th><th>名称颜色</th><th>权限</th><th>状态</th><th>注册时间</th><th></th></tr>
          </thead>
          <tbody>
            <tr v-for="u in users" :key="u.id">
              <td class="dim">{{ u.id }}</td>
              <td>
                <button class="u-link" :title="`查看「${u.name}」的详情`" @click="cross.openUser(u.id)">
                  <img :src="u.avatar_url || bundledAvatar" class="mini-avatar" alt="" />
                  <span class="cell-user-txt">
                    <span class="u-name" :style="u.name_color ? { color: u.name_color } : undefined">{{ u.name }}</span>
                    <span class="dim">{{ u.email }}</span>
                    <span class="dim">第三方：{{ (u.oauth_providers ?? []).length ? (u.oauth_providers ?? []).map((x) => x.provider).join('、') : '-' }}</span>
                  </span>
                </button>
              </td>
              <td>
                <div class="color-cell">
                  <input type="color" :value="toHex6(u.name_color || defaultColor)" @input="setColor(u, $event)" />
                  <code class="dim">{{ u.name_color || ('默认 ' + defaultColor) }}</code>
                </div>
              </td>
              <td>
                <label class="perm"><input type="checkbox" :checked="hasPerm(u, 'post')" @change="setPerm(u, 'post', $event)" />发布文章</label>
              </td>
              <td>
                <button class="pill" :class="u.status" @click="toggleStatus(u)">
                  {{ u.status === 'active' ? '正常' : '已禁用' }}
                </button>
              </td>
              <td class="dim">{{ fmtDate(u.created_at) }}</td>
              <td class="row-ops">
                <a class="ghost sm" :href="`/space/${u.id}`" target="_blank">空间</a>
                <button class="ghost sm" @click="openEdit(u)">编辑</button>
                <button class="ghost sm" @click="openUserPasskeys(u)">通行密钥</button>
                <button class="ghost sm danger" @click="removeUser(u)">删除</button>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <p v-if="!users.length" class="hint">没有匹配的用户。</p>
    </div>

    <!-- 编辑用户弹窗 / 通行密钥弹窗（共享组件，根级渲染以避免 KeepAlive 缓存态下不可见） -->
    <AdminUserEditDialog v-if="editTarget" :user="editTarget" @saved="onEdited" @close="editTarget = null" />
    <AdminUserPasskeyDialog v-if="passkeyTarget" :user="passkeyTarget" @close="passkeyTarget = null" />
  </section>
</template>

<script setup lang="ts">
import { computed, onActivated, onDeactivated, ref, watch } from 'vue';
import adminHttp, { errMsg } from '../../api/adminHttp';
import { useAdminStore } from '../../stores/admin';
import { useSilentPolling } from '../../stores/polling';
import { injectStrict } from './injectStrict';
import { ADMIN_CROSS } from './adminCross';
import { toHex6, fmtDate } from './util';
import type { AdminUser } from './types';
import AdminUserEditDialog from './AdminUserEditDialog.vue';
import AdminUserPasskeyDialog from './AdminUserPasskeyDialog.vue';
import bundledAvatar from '../../assets/default-avatar.svg';

const cross = injectStrict(ADMIN_CROSS, 'UsersPane');
const admin = useAdminStore();

const users = ref<AdminUser[]>([]);
const userTotal = ref(0);
const userQuery = ref('');
let userSearchTimer: ReturnType<typeof setTimeout> | undefined;

/** 服务端最近一次返回的用户名称颜色（用于轮询时识别行内未保存的改色） */
const userColorSnapshot = new Map<number, string | null>();

/** pane 处于激活 tab（KeepAlive 下 deactivated 时为 false，用于轮询跳过） */
const active = ref(false);

const canPoll = computed(() => admin.authed && admin.checked);
const editTarget = ref<AdminUser | null>(null);
const passkeyTarget = ref<AdminUser | null>(null);

/** 站点默认用户名颜色（来自站点设置表单，双向绑定） */
const defaultColor = cross.defaultNameColor;
const savingColor = ref(false);

/**
 * 加载用户列表。
 * silent=true 用于轮询：失败不打扰页面，且保留用户行内尚未保存的改色（不重建编辑状态）。
 */
async function loadUsers(silent = false) {
  try {
    const { data } = await adminHttp.get('/admin/users', { params: { q: userQuery.value || undefined } });
    const items = (data.items || []) as AdminUser[];
    if (silent) {
      // 本地值与服务端快照不一致 → 视为用户尚未保存的行内改色，保留本地值
      const prev = new Map(users.value.map((u) => [u.id, u]));
      users.value = items.map((u) => {
        const old = prev.get(u.id);
        const localChanged = !!old && old.name_color !== userColorSnapshot.get(u.id);
        return localChanged ? { ...u, name_color: old.name_color } : u;
      });
    } else {
      users.value = items;
    }
    for (const u of items) userColorSnapshot.set(u.id, u.name_color);
    userTotal.value = data.total;
  } catch (e) {
    if (!silent) cross.flash(errMsg(e));
  }
}

function searchUsers() {
  clearTimeout(userSearchTimer);
  userSearchTimer = setTimeout(loadUsers, 300);
}

async function patchUser(u: AdminUser, body: Record<string, unknown>) {
  try {
    const { data } = await adminHttp.patch<{ user: AdminUser }>(`/admin/users/${u.id}`, body);
    Object.assign(u, data.user);
    cross.flash(`✓ 已更新「${u.name}」`);
  } catch (e) {
    cross.flash('更新失败：' + errMsg(e));
  }
}

function setColor(u: AdminUser, e: Event) {
  const v = (e.target as HTMLInputElement).value;
  // 选中的颜色与站点默认色相同 → 视为「跟随默认」存 null
  patchUser(u, { name_color: toHex6(v) === toHex6(defaultColor.value) ? null : v });
}

function hasPerm(u: AdminUser, key: string): boolean {
  return u.permissions ? u.permissions.includes(key) : true; // null = 默认全开
}

function setPerm(u: AdminUser, key: string, e: Event) {
  const on = (e.target as HTMLInputElement).checked;
  const current = u.permissions ? [...u.permissions] : ['post'];
  const next = on ? Array.from(new Set([...current, key])) : current.filter((p) => p !== key);
  patchUser(u, { permissions: next });
}

function toggleStatus(u: AdminUser) {
  patchUser(u, { status: u.status === 'active' ? 'disabled' : 'active' });
}

function openEdit(u: AdminUser) {
  editTarget.value = u;
}

/** 编辑弹窗保存成功：同步列表行并通知抽屉刷新 */
function onEdited(updated: AdminUser) {
  const row = users.value.find((u) => u.id === updated.id);
  if (row) Object.assign(row, updated);
  cross.flash(`✓ 已更新「${updated.name}」`);
}

function openUserPasskeys(u: AdminUser) {
  passkeyTarget.value = u;
}

async function removeUser(u: AdminUser) {
  const what = `${u.name}（${u.email ?? '无邮箱'}）`;
  if (!confirm(`确定删除用户「${what}」？\n删除后该用户的所有信息将被清除，其文章将一并删除，且不可恢复。`)) return;
  try {
    await adminHttp.delete(`/admin/users/${u.id}`);
    users.value = users.value.filter((x) => x.id !== u.id);
    userTotal.value = Math.max(0, userTotal.value - 1);
    cross.flash(`已删除「${what}」`);
  } catch (e) {
    cross.flash('删除失败：' + errMsg(e));
  }
}

async function saveDefaultColor() {
  savingColor.value = true;
  try {
    await cross.saveDefaultNameColor();
  } finally {
    savingColor.value = false;
  }
}

/* 轮询：5s。跳过：未登录 / 非激活 tab / 搜索框有输入（避免打断筛选）/ 编辑弹窗打开中 / 页面隐藏。 */
const usersPolling = useSilentPolling(
  () => loadUsers(true),
  5000,
  () => canPoll.value && active.value && !userQuery.value.trim() && !editTarget.value && !passkeyTarget.value,
  () => canPoll.value,
);

watch(canPoll, (ok) => (ok ? usersPolling.start() : usersPolling.stop()));

onActivated(() => {
  active.value = true;
  loadUsers();
  usersPolling.start();
});

onDeactivated(() => {
  active.value = false;
  usersPolling.stop();
});

/* 抽屉内改动 → 刷新列表 */
watch(() => cross.usersRefreshTick.value, () => loadUsers());
</script>

<style scoped>
/* 用户列：头像 + 三行文本（昵称 / 邮箱 / 第三方绑定） */
.cell-user-txt {
  display: flex;
  flex-direction: column;
  gap: 1px;
  min-width: 0;
  text-align: left;
}
</style>
