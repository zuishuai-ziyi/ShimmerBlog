<template>
  <div class="modal-mask" @click.self="emit('close')">
    <div class="modal wide">
      <h3>通行密钥：{{ user.name }}</h3>
      <p class="hint">共 {{ passkeys.length }} 把。撤销后该用户需用其他方式登录（可随时重新绑定）。</p>
      <div v-if="passkeys.length" class="tbl-wrap">
        <table class="tbl">
          <thead>
            <tr><th>名称</th><th>类型</th><th>上次使用</th><th>添加时间</th><th></th></tr>
          </thead>
          <tbody>
            <tr v-for="k in passkeys" :key="k.id">
              <td>{{ k.name || '（未命名）' }}</td>
              <td><span class="dim">{{ passkeyDeviceLabel(k) }}</span></td>
              <td class="dim">{{ k.lastUsedAt ? fmtDateTime(k.lastUsedAt) : '从未使用' }}</td>
              <td class="dim">{{ fmtDateTime(k.createdAt) }}</td>
              <td class="row-ops">
                <button class="ghost sm danger" :disabled="busy" @click="revoke(k)">撤销</button>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <p v-else class="hint">{{ busy ? '读取中…' : '该用户未绑定通行密钥。' }}</p>
      <div class="modal-ops">
        <button class="ghost" @click="emit('close')">关闭</button>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { onMounted, ref } from 'vue';
import adminHttp, { errMsg } from '../../api/adminHttp';
import { injectStrict } from './injectStrict';
import { ADMIN_CROSS } from './adminCross';
import { fmtDateTime, passkeyDeviceLabel } from './util';
import type { AdminPasskeyRow, AdminUser } from './types';

const props = defineProps<{ user: AdminUser }>();
const emit = defineEmits<{ (e: 'close'): void }>();

const cross = injectStrict(ADMIN_CROSS, 'AdminUserPasskeyDialog');
const passkeys = ref<AdminPasskeyRow[]>([]);
const busy = ref(false);

onMounted(async () => {
  busy.value = true;
  try {
    const { data } = await adminHttp.get<{ passkeys: AdminPasskeyRow[] }>(`/admin/users/${props.user.id}/passkeys`);
    passkeys.value = data.passkeys ?? [];
  } catch (e) {
    cross.flash('读取通行密钥失败：' + errMsg(e));
    emit('close');
  } finally {
    busy.value = false;
  }
});

async function revoke(k: AdminPasskeyRow) {
  if (busy.value) return;
  if (!confirm(`确定撤销该用户的通行密钥「${k.name || '未命名'}」？\n撤销后该用户需用其他方式登录。`)) return;
  busy.value = true;
  try {
    await adminHttp.delete(`/admin/users/${props.user.id}/passkeys/${k.id}`);
    passkeys.value = passkeys.value.filter((x) => x.id !== k.id);
    cross.flash(`✓ 已撤销「${props.user.name}」的一把通行密钥`);
  } catch (e) {
    cross.flash('撤销失败：' + errMsg(e));
  } finally {
    busy.value = false;
  }
}
</script>
