<template>
  <div>
    <div class="drawer-mask" :style="{ zIndex: z }" @click="emit('close')"></div>
    <aside class="drawer" :style="{ zIndex: z + 1 }" role="dialog" aria-label="文章详情">
      <template v-if="!data">
        <header class="drawer-head">
          <div class="dh-txt dim">{{ error || '加载中…' }}</div>
          <button class="ghost sm" @click="emit('close')">关闭 ✕</button>
        </header>
      </template>
      <template v-else-if="data.article">
        <header class="drawer-head">
          <div class="dh-txt">
            <h3 class="dh-title">{{ data.article.title }}</h3>
            <span class="dh-meta dim">
              <span class="pill sm" :class="data.article.status">{{ data.article.status === 'published' ? '已发布' : '草稿' }}</span>
              <span v-if="data.article.review_state === 'pending'" class="pill sm pending">待审</span>
              <span v-if="data.article.pinned" class="pill sm pinned">置顶</span>
              #{{ data.article.id }} · 更新于 {{ fmtDateTime(data.article.updated_at) }}
            </span>
          </div>
          <button class="ghost sm" @click="emit('close')">关闭 ✕</button>
        </header>

        <div class="drawer-body">
          <button v-if="data.author" class="author-card" :title="`查看作者「${data.author.name}」的详情`" @click="cross.openUser(data.author.id)">
            <img :src="data.author.avatar_url || bundledAvatar" alt="" class="mini-avatar" />
            <span class="cell-user-txt">
              <span class="u-name" :style="data.author.name_color ? { color: data.author.name_color } : undefined">{{ data.author.name }}</span>
              <span class="dim">{{ data.author.email }}</span>
            </span>
            <span class="ac-arrow dim">详情 ›</span>
          </button>
          <p v-else class="hint">作者已删除（文章保留）。</p>

          <p v-if="data.article.summary" class="lead">{{ data.article.summary }}</p>

          <h4 class="drawer-sec-title">正文</h4>
          <div class="md" v-html="renderedContent"></div>

          <template v-if="data.review.length">
            <h4 class="drawer-sec-title">审核流水</h4>
            <div class="rec-list">
              <div v-for="r in data.review" :key="r.id" class="rec">
                <div class="rec-head">
                  <span class="pill sm" :class="r.status">{{ recordStatusText(r.status) }}</span>
                  <span class="dim">#{{ r.id }} · {{ r.current_stage_label || stageText(r.current_stage) }} · {{ fmtDateTime(r.created_at) }}</span>
                </div>
                <ul class="rec-lines">
                  <li v-if="r.steps"><span class="dim">步骤：</span>{{ r.steps }}</li>
                  <li v-if="r.ai_verdict">
                    <span class="dim">AI 判定：</span>
                    <span class="pill sm" :class="r.ai_verdict === 'approved' ? 'approved' : r.ai_verdict === 'rejected' ? 'rejected' : 'pending'">
                      {{ r.ai_verdict === 'approved' ? '通过' : r.ai_verdict === 'rejected' ? '不通过' : r.ai_verdict }}
                    </span>
                    <span v-if="r.ai_model" class="dim">（{{ r.ai_model }}）</span>
                  </li>
                  <li v-if="r.ai_reason"><span class="dim">AI 理由：</span>{{ r.ai_reason }}</li>
                  <li v-if="r.ai_error" class="err">{{ r.ai_error }}</li>
                  <li v-if="r.reviewer_display_name || r.reviewer_username">
                    <span class="dim">人工审核：</span>{{ r.reviewer_display_name || r.reviewer_username }}
                    <span v-if="r.decided_at" class="dim">· {{ fmtDateTime(r.decided_at) }}</span>
                  </li>
                  <li v-if="r.reject_note" class="err"><span class="dim">拒绝理由：</span>{{ r.reject_note }}</li>
                </ul>
              </div>
            </div>
          </template>
        </div>

        <footer class="drawer-ops">
          <span class="dim" style="flex: 1">#{{ data.article.id }} · 创建于 {{ fmtDate(data.article.created_at) }}</span>
          <button class="ghost" :disabled="busy" @click="togglePin">{{ data.article.pinned ? '取消置顶' : '置顶' }}</button>
          <a v-if="data.article.status === 'published'" class="ghost" :href="`/article/${data.article.id}`" target="_blank">前台查看</a>
          <button class="ghost danger" :disabled="busy" @click="removeArticle">删除文章</button>
        </footer>
      </template>
    </aside>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { marked } from 'marked';
import DOMPurify from 'dompurify';
import adminHttp, { errMsg } from '../../api/adminHttp';
import { injectStrict } from './injectStrict';
import { ADMIN_CROSS } from './adminCross';
import { fmtDate, fmtDateTime, stageText, recordStatusText } from './util';
import type { AdminArticleDetail } from './types';
import bundledAvatar from '../../assets/default-avatar.svg';

const props = defineProps<{ articleId: number; z: number }>();
const emit = defineEmits<{ (e: 'close'): void }>();

const cross = injectStrict(ADMIN_CROSS, 'ArticleDetailDrawer');

const data = ref<AdminArticleDetail | null>(null);
const error = ref('');
const busy = ref(false);

/** Markdown 正文渲染（与前台 ArticleView 一致：marked + DOMPurify） */
const renderedContent = computed(() => {
  const content = data.value?.article?.content;
  if (!content) return '';
  const raw = marked.parse(content, { breaks: true, async: false }) as string;
  return DOMPurify.sanitize(raw, { ADD_ATTR: ['target'] });
});

async function load() {
  error.value = '';
  data.value = null;
  try {
    const { data: body } = await adminHttp.get<AdminArticleDetail>(`/admin/articles/${props.articleId}`);
    data.value = body;
  } catch (e) {
    error.value = '加载失败：' + errMsg(e);
  }
}

async function togglePin() {
  const a = data.value?.article;
  if (!a || busy.value) return;
  busy.value = true;
  try {
    const { data: body } = await adminHttp.patch<{ pinned: number }>(`/admin/articles/${a.id}`, { pinned: a.pinned ? 0 : 1 });
    a.pinned = body.pinned;
    cross.refreshArticles();
    cross.flash(body.pinned ? '✓ 已置顶' : '✓ 已取消置顶');
  } catch (e) {
    cross.flash(errMsg(e));
  } finally {
    busy.value = false;
  }
}

async function removeArticle() {
  const a = data.value?.article;
  if (!a || busy.value) return;
  if (!confirm(`确定删除「${a.title}」？此操作不可恢复。`)) return;
  busy.value = true;
  try {
    await adminHttp.delete(`/admin/articles/${a.id}`);
    cross.flash('✓ 已删除');
    cross.refreshArticles();
    emit('close');
  } catch (e) {
    cross.flash('删除失败：' + errMsg(e));
  } finally {
    busy.value = false;
  }
}

onMounted(load);
</script>
