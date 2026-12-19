<template>
  <section class="pane">
    <div class="card">
      <div class="list-head">
        <h2>文章管理 <small>{{ articleTotal }} 篇（含草稿）</small></h2>
        <input v-model.trim="articleQuery" class="search" placeholder="搜索标题 / 摘要 / 作者…" @input="searchArticles" />
      </div>
      <div class="tbl-wrap">
        <table class="tbl">
          <thead>
            <tr><th>ID</th><th>标题</th><th>作者</th><th>状态</th><th>置顶</th><th>更新时间</th><th></th></tr>
          </thead>
          <tbody>
            <tr v-for="a in articles" :key="a.id">
              <td class="dim">{{ a.id }}</td>
              <td class="title-cell">
                <a :title="`查看「${a.title}」的详情`" href="javascript:void 0" @click.prevent="cross.openArticle(a.id)">{{ a.title }}</a>
              </td>
              <td>
                <button
                  class="u-link"
                  :title="`查看作者「${a.author_name}」的详情`"
                  @click="cross.openUser(a.author_id)"
                >
                  <img :src="a.author_avatar_url || bundledAvatar" class="mini-avatar" alt="" />
                  <span class="u-name" :style="a.author_name_color ? { color: a.author_name_color } : undefined">{{ a.author_name }}</span>
                  <span v-if="a.author_status === 'disabled'" class="pill disabled">已禁用</span>
                </button>
              </td>
              <td>
                <span class="pill" :class="a.status">{{ a.status === 'published' ? '已发布' : '草稿' }}</span>
                <span v-if="a.review_state === 'pending'" class="pill pending">待审</span>
              </td>
              <td>
                <button class="pill" :class="{ pinned: !!a.pinned }" @click="togglePin(a)">
                  {{ a.pinned ? '已置顶' : '未置顶' }}
                </button>
              </td>
              <td class="dim">{{ fmtDate(a.updated_at) }}</td>
              <td class="row-ops">
                <a class="ghost sm" :href="`/article/${a.id}`" target="_blank" title="在前台打开（草稿前台不可见）">前台</a>
                <button class="ghost sm" @click="cross.openArticle(a.id)">详情</button>
                <button class="ghost sm danger" @click="deleteArticle(a)">删除</button>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <p v-if="!articles.length" class="hint">没有匹配的文章。</p>
    </div>
  </section>
</template>

<script setup lang="ts">
import { computed, onActivated, onDeactivated, ref, watch } from 'vue';
import adminHttp, { errMsg } from '../../api/adminHttp';
import { useAdminStore } from '../../stores/admin';
import { useSilentPolling } from '../../stores/polling';
import { injectStrict } from './injectStrict';
import { ADMIN_CROSS } from './adminCross';
import { fmtDate } from './util';
import type { AdminArticle } from './types';
import bundledAvatar from '../../assets/default-avatar.svg';

const cross = injectStrict(ADMIN_CROSS, 'ArticlesPane');
const admin = useAdminStore();

const articles = ref<AdminArticle[]>([]);
const articleTotal = ref(0);
const articleQuery = ref('');
let articleSearchTimer: ReturnType<typeof setTimeout> | undefined;

/** pane 处于激活 tab（KeepAlive 下 deactivated 时为 false，用于轮询跳过） */
const active = ref(false);
const canPoll = computed(() => admin.authed && admin.checked);

/** 加载文章列表；silent=true 用于轮询（失败不打扰页面） */
async function loadArticles(silent = false) {
  try {
    const { data } = await adminHttp.get('/admin/articles', { params: { q: articleQuery.value || undefined } });
    articles.value = data.items;
    articleTotal.value = data.total;
  } catch (e) {
    if (!silent) cross.flash(errMsg(e));
  }
}

function searchArticles() {
  clearTimeout(articleSearchTimer);
  articleSearchTimer = setTimeout(loadArticles, 300);
}

async function togglePin(a: AdminArticle) {
  try {
    const { data } = await adminHttp.patch<{ pinned: number }>(`/admin/articles/${a.id}`, { pinned: a.pinned ? 0 : 1 });
    a.pinned = data.pinned;
  } catch (e) {
    cross.flash(errMsg(e));
  }
}

async function deleteArticle(a: AdminArticle) {
  if (!confirm(`确定删除「${a.title}」？此操作不可恢复。`)) return;
  try {
    await adminHttp.delete(`/admin/articles/${a.id}`);
    await loadArticles();
    cross.flash('✓ 已删除');
  } catch (e) {
    cross.flash('删除失败：' + errMsg(e));
  }
}

/* 轮询：5s。跳过：未登录 / 非激活 tab / 搜索框有输入 / 页面隐藏。 */
const articlesPolling = useSilentPolling(
  () => loadArticles(true),
  5000,
  () => canPoll.value && active.value && !articleQuery.value.trim(),
  () => canPoll.value,
);

watch(canPoll, (ok) => (ok ? articlesPolling.start() : articlesPolling.stop()));

onActivated(() => {
  active.value = true;
  loadArticles();
  articlesPolling.start();
});

onDeactivated(() => {
  active.value = false;
  articlesPolling.stop();
});

/* 抽屉内改动 → 刷新列表 */
watch(() => cross.articlesRefreshTick.value, () => loadArticles());
</script>
