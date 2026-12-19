<template>
  <div class="modal-mask" @click.self="emit('close')">
    <div class="modal">
      <h3>编辑用户</h3>
      <input v-model.trim="form.name" placeholder="昵称" />
      <input v-model.trim="form.email" placeholder="绑定邮箱" />
      <input v-model="form.password" type="password" placeholder="新密码（留空不改）" />
      <p class="hint">改邮箱后用户需重新验证（验证码登录即可完成）。</p>
      <div class="modal-ops">
        <button class="ghost" @click="emit('close')">取消</button>
        <button class="primary" @click="save">保存</button>
      </div>
      <p v-if="msg" class="hint">{{ msg }}</p>
    </div>
  </div>
</template>

<script setup lang="ts">
import { reactive, ref } from 'vue';
import adminHttp, { errMsg } from '../../api/adminHttp';
import type { AdminUser } from './types';

const props = defineProps<{ user: AdminUser }>();
const emit = defineEmits<{
  /** 保存成功（回传服务端返回的最新用户资料） */
  (e: 'saved', user: AdminUser): void;
  (e: 'close'): void;
}>();

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const form = reactive({ name: '', email: '', password: '' });
const msg = ref('');

form.name = props.user.name;
form.email = props.user.email ?? '';

async function save() {
  const u = props.user;
  if (!form.name.trim()) {
    msg.value = '昵称不能为空';
    return;
  }
  if (form.email && !EMAIL_RE.test(form.email)) {
    msg.value = '邮箱格式不正确';
    return;
  }
  if (form.password && form.password.length < 6) {
    msg.value = '新密码至少 6 位';
    return;
  }
  const body: Record<string, unknown> = {};
  if (form.name.trim() !== u.name) body.name = form.name.trim();
  if (form.email !== (u.email ?? '')) body.email = form.email;
  if (form.password) body.password = form.password;
  if (!Object.keys(body).length) {
    emit('close');
    return;
  }
  try {
    const { data } = await adminHttp.patch<{ user: AdminUser }>(`/admin/users/${u.id}`, body);
    emit('saved', data.user);
    emit('close');
  } catch (e) {
    msg.value = errMsg(e);
  }
}
</script>
