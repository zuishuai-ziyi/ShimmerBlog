<template>
  <section class="pane">
    <!-- 审核流程 -->
    <div class="card">
      <h2>审核流程</h2>
      <p class="hint">
        启用后新发布的文章按阶段顺序送审。当前顺序：<b>{{ reviewStageLabel }}</b>；至少启用一个阶段才能保存。
        只启用一个阶段时该阶段直接终审（通过即发布、拒绝即驳回），动作下拉不可修改。
      </p>
      <label class="row check"><input type="checkbox" v-model="reviewFlowEnabled" /><span>启用审核流程</span></label>

      <div class="rv-stage">
        <div class="rv-stage-head">
          <label class="row check"><input type="checkbox" v-model="aiEnabled" /><span>AI 审核</span></label>
          <div class="rv-order">
            <span class="dim">顺序</span>
            <label class="rv-opt"><input type="radio" name="rv-ai-order" :checked="aiOrder === 1" :disabled="!aiEnabled" @change="setAiOrder(1)" />第 1 步</label>
            <label class="rv-opt"><input type="radio" name="rv-ai-order" :checked="aiOrder === 2" :disabled="!aiEnabled" @change="setAiOrder(2)" />第 2 步</label>
          </div>
        </div>
        <label class="row"><span>通过后</span>
          <select :value="aiOnApprove" :disabled="!aiEnabled || onlyOneStage" @change="setAiApprove">
            <option value="final_approve">直接通过（终审）</option>
            <option value="next" :disabled="aiIsLast">交给下一阶段</option>
          </select>
        </label>
        <label class="row"><span>拒绝后</span>
          <select :value="aiOnReject" :disabled="!aiEnabled || onlyOneStage" @change="setAiReject">
            <option value="final_reject">直接拒绝（终审）</option>
            <option value="next" :disabled="aiIsLast">交给下一阶段</option>
          </select>
        </label>
      </div>

      <div class="rv-stage">
        <div class="rv-stage-head">
          <label class="row check"><input type="checkbox" v-model="humanEnabled" /><span>人工审核</span></label>
          <div class="rv-order">
            <span class="dim">顺序</span>
            <label class="rv-opt"><input type="radio" name="rv-human-order" :checked="humanOrder === 1" :disabled="!humanEnabled" @change="setHumanOrder(1)" />第 1 步</label>
            <label class="rv-opt"><input type="radio" name="rv-human-order" :checked="humanOrder === 2" :disabled="!humanEnabled" @change="setHumanOrder(2)" />第 2 步</label>
          </div>
        </div>
        <label class="row"><span>通过后</span>
          <select :value="humanOnApprove" :disabled="!humanEnabled || onlyOneStage" @change="setHumanApprove">
            <option value="final_approve">直接通过（终审）</option>
            <option value="next" :disabled="humanIsLast">交给下一阶段</option>
          </select>
        </label>
        <label class="row"><span>拒绝后</span>
          <select :value="humanOnReject" :disabled="!humanEnabled || onlyOneStage" @change="setHumanReject">
            <option value="final_reject">直接拒绝（终审）</option>
            <option value="next" :disabled="humanIsLast">交给下一阶段</option>
          </select>
        </label>
      </div>

      <div class="ops inline">
        <button class="primary" :disabled="saving || !reviewStages.length" @click="saveReviewFlow">{{ saving ? '保存中…' : '保存审核流程' }}</button>
        <span v-if="flash && flashScope === 'flow'" class="flash">{{ flash }}</span>
      </div>
    </div>

    <!-- AI 审核配置（多模型 + 编排） -->
    <div class="card">
      <h2>AI 审核配置 <small>{{ aiModels.length }} 个模型</small></h2>
      <p class="hint">可配置多个模型协同审核：护栏型（qwen3guard 等小模型，只拦硬性违规）与评审型（OpenAI 兼容接口，给出完整判定）。评审型 API Key 留空表示保持原值。</p>

      <div class="grid rv-orch">
        <label class="row"><span>编排方式</span>
          <select :value="aiOrchMode" @change="setOrchMode">
            <option value="first">依次决断（前一个定案则后续跳过）</option>
            <option value="all">一票否决（任一模型拒绝即拒绝）</option>
            <option value="majority">多数决（并行投票，平票从严）</option>
          </select>
        </label>
        <label class="row"><span>模型失败时</span>
          <select :value="aiOnError" @change="setOrchOnError">
            <option value="abstain">弃权（fail-open，不影响其他模型）</option>
            <option value="reject">拒绝（宁可误杀）</option>
          </select>
        </label>
      </div>

      <div v-for="(m, i) in aiModels" :key="m.id" class="rv-model" :class="m.type">
        <div class="rv-model-head">
          <span class="pill" :class="m.type === 'guard' ? 'draft' : 'active'">{{ m.type === 'guard' ? '护栏' : '评审' }}</span>
          <span class="dim">#{{ i + 1 }}</span>
          <label class="rv-inline"><span>名称</span><input v-model.trim="m.name" :placeholder="m.type === 'guard' ? '内容安全护栏' : m.model || '主审模型'" maxlength="50" /></label>
          <span class="rv-move">
            <button class="ghost sm" :disabled="i === 0" @click="moveModel(i, -1)" title="上移">↑</button>
            <button class="ghost sm" :disabled="i === aiModels.length - 1" @click="moveModel(i, 1)" title="下移">↓</button>
            <button class="ghost sm" @click="removeModel(i)" title="删除">✕</button>
          </span>
        </div>
        <div class="grid">
          <label class="row"><span>接口地址</span><input v-model.trim="m.base_url" placeholder="http://127.0.0.1:11434/v1" autocomplete="off" /></label>
          <label class="row"><span>模型</span><input v-model.trim="m.model" :placeholder="m.type === 'guard' ? 'qwen3guard-0.6b' : 'qwen3.5:4b'" autocomplete="off" /></label>
          <label class="row"><span>超时（秒）</span><input :value="m.timeout_seconds" type="number" min="5" max="300" step="1" @input="onModelTimeout(i, $event)" /></label>
          <template v-if="m.type === 'judge'">
            <label class="row"><span>API Key</span><input v-model="m.api_key" type="password" :placeholder="aiKeySetMap[m.id] ? '已配置，留空保持不变' : '未配置（本地 ollama 可留空）'" autocomplete="new-password" /></label>
            <label class="row"><span>思考强度</span>
              <select :value="m.thinking" @change="onModelThinking(i, $event)">
                <option value="off">不使用</option>
                <option value="none">关闭（本地模型推荐）</option>
                <option value="low">低</option>
                <option value="medium">中</option>
                <option value="high">高</option>
              </select>
            </label>
            <label class="row"><span>温度</span><input :value="m.temperature" type="number" min="0" max="2" step="0.1" @input="onModelTemperature(i, $event)" /></label>
          </template>
        </div>
        <template v-if="m.type === 'judge'">
          <div class="rv-strict">
            <span class="dim">审核严格度</span>
            <label class="rv-opt"><input type="radio" :name="`rv-strict-${m.id}`" :checked="m.strictness === 'loose'" @change="setModelStrictness(i, 'loose')" />宽松</label>
            <label class="rv-opt"><input type="radio" :name="`rv-strict-${m.id}`" :checked="m.strictness === 'standard'" @change="setModelStrictness(i, 'standard')" />标准</label>
            <label class="rv-opt"><input type="radio" :name="`rv-strict-${m.id}`" :checked="m.strictness === 'strict'" @change="setModelStrictness(i, 'strict')" />严格</label>
            <label class="rv-opt"><input type="radio" :name="`rv-strict-${m.id}`" :checked="m.strictness === 'custom'" @change="setModelStrictness(i, 'custom')" />自定义</label>
          </div>
          <div v-if="m.strictness === 'custom'" class="rv-custom">
            <p class="hint">自定义审核标准：以下内容将作为审核标准的全文发送给该模型。</p>
            <textarea v-model="m.custom_prompt" class="ta mono" rows="4" spellcheck="false" placeholder="例如：拒绝人身攻击、泄露他人隐私、虚假广告等内容……" />
          </div>
          <label v-if="aiKeySetMap[m.id]" class="row check"><input type="checkbox" v-model="aiClearKeyMap[m.id]" /><span>清除该模型已配置的 API Key（保存后生效）</span></label>
        </template>
        <p v-else class="hint">护栏模型走 ollama 原生接口（/api/chat），只投反对票：Unsafe 拒绝，Safe/Controversial 弃权，不替评审模型放行。</p>
      </div>

      <div class="rv-add">
        <button class="ghost" @click="addModel('judge')">+ 添加评审模型</button>
        <button class="ghost" @click="addModel('guard')">+ 添加护栏模型</button>
      </div>

      <div class="ops inline">
        <button class="primary" :disabled="saving || !aiModels.length" @click="saveReviewAi">{{ saving ? '保存中…' : '保存 AI 配置' }}</button>
        <button class="ghost" :disabled="aiTestBusy" @click="openAiTest">{{ aiTestBusy ? '测试中…' : '测试 AI 审核' }}</button>
        <span v-if="flash && flashScope === 'ai'" class="flash">{{ flash }}</span>
      </div>
    </div>

    <!-- 审核员管理 -->
    <div class="card">
      <h2>审核员管理 <small>{{ reviewers.length }} 人</small></h2>
      <div class="rv-new">
        <input v-model.trim="reviewerForm.username" placeholder="用户名" autocomplete="off" />
        <input v-model.trim="reviewerForm.display_name" placeholder="显示名（可选）" autocomplete="off" />
        <input v-model.trim="reviewerForm.email" type="email" placeholder="邮箱（可选，用于接收审核通知）" autocomplete="off" />
        <input v-model="reviewerForm.password" type="password" placeholder="初始密码（8-72 位）" autocomplete="new-password" />
        <button class="primary" :disabled="reviewerBusy" @click="createReviewer">{{ reviewerBusy ? '创建中…' : '新增审核员' }}</button>
      </div>
      <div class="tbl-wrap">
        <table class="tbl">
          <thead>
            <tr><th>ID</th><th>用户名</th><th>显示名</th><th>邮箱</th><th>状态</th><th>创建时间</th><th>最后登录</th><th>操作</th></tr>
          </thead>
          <tbody>
            <tr v-for="r in reviewers" :key="r.id">
              <td class="dim">{{ r.id }}</td>
              <td>{{ r.username }}</td>
              <td>{{ r.display_name || '—' }}</td>
              <td>
                <span v-if="r.email">{{ r.email }}</span>
                <span v-else class="dim">未设置</span>
              </td>
              <td>
                <button class="pill" :class="r.status" @click="toggleReviewer(r)">
                  {{ r.status === 'active' ? '正常' : '已禁用' }}
                </button>
              </td>
              <td class="dim">{{ fmtDate(r.created_at) }}</td>
              <td class="dim">{{ r.last_login_at ? fmtDateTime(r.last_login_at) : '从未登录' }}</td>
              <td class="row-ops">
                <button class="ghost sm" @click="openSetEmail(r)">设置邮箱</button>
                <button class="ghost sm" @click="openResetPwd(r)">重置密码</button>
                <button class="ghost sm danger" @click="removeReviewer(r)">删除</button>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <p v-if="!reviewers.length" class="hint">还没有审核员。</p>
      <div class="ops inline">
        <button class="ghost sm" @click="loadReviewers()">刷新列表</button>
        <span v-if="flash && flashScope === 'reviewer'" class="flash">{{ flash }}</span>
      </div>
    </div>

    <!-- 审核记录 -->
    <div class="card">
      <div class="list-head">
        <h2>审核记录 <small>{{ recordTotal }} 条</small></h2>
        <button class="ghost sm" :disabled="recordsBusy" @click="loadRecords()">{{ recordsBusy ? '加载中…' : '刷新' }}</button>
      </div>
      <div class="rv-filters">
        <label class="rv-filter">
          <span class="dim">状态</span>
          <select :value="recordStatus" @change="setRecordStatus">
            <option value="all">全部</option>
            <option value="pending">待审核</option>
            <option value="approved">已通过</option>
            <option value="rejected">已拒绝</option>
            <option value="cancelled">已取消</option>
          </select>
        </label>
        <label class="rv-filter">
          <span class="dim">阶段</span>
          <select :value="recordStage" @change="setRecordStage">
            <option value="all">全部</option>
            <option value="ai">AI 审核</option>
            <option value="human">人工审核</option>
          </select>
        </label>
      </div>
      <div class="tbl-wrap">
        <table class="tbl">
          <thead>
            <tr><th>ID</th><th>标题</th><th>作者</th><th>文章状态</th><th>记录状态</th><th>阶段</th><th>AI 结果</th><th>审核员</th><th>创建时间</th><th>决定时间</th><th>操作</th></tr>
          </thead>
          <tbody>
            <tr v-for="r in records" :key="r.id">
              <td class="dim">{{ r.id }}</td>
              <td class="title-cell">
                <button class="tbl-link" :title="`查看「${r.title}」的详情`" @click="cross.openArticle(r.article_id)">{{ r.title }}</button>
              </td>
              <td>
                <button v-if="r.author_id" class="u-link" :title="`查看作者「${r.author_name}」的详情`" @click="cross.openUser(r.author_id)">
                  <img :src="r.author_avatar_url || bundledAvatar" class="mini-avatar" alt="" />
                  <span class="u-name" :style="r.author_name_color ? { color: r.author_name_color } : undefined">{{ r.author_name }}</span>
                </button>
                <span v-else class="dim">—</span>
              </td>
              <td>
                <span class="pill" :class="r.article_status">{{ r.article_status === 'published' ? '已发布' : '草稿' }}</span>
              </td>
              <td><span class="pill" :class="r.status">{{ recordStatusText(r.status) }}</span></td>
              <td>{{ r.stage ? stageText(r.stage) : '—' }}</td>
              <td class="rv-ai">
                <template v-if="r.ai_error">
                  <span class="rv-err">出错：{{ r.ai_error }}</span>
                </template>
                <template v-else-if="r.ai_verdict">
                  <div>
                    <span class="pill sm" :class="aiVerdictClass(r.ai_verdict)">{{ aiVerdictText(r.ai_verdict) }}</span>
                    <span v-if="r.ai_model" class="dim">（{{ r.ai_model }}）</span>
                  </div>
                  <div v-if="r.ai_reason" class="dim">{{ r.ai_reason }}</div>
                </template>
                <span v-else class="dim">—</span>
              </td>
              <td class="dim">
                <template v-if="r.reviewer_display_name || r.reviewer_username">{{ r.reviewer_display_name || r.reviewer_username }}</template>
                <template v-else-if="r.reviewer_id">#{{ r.reviewer_id }}（已删除）</template>
                <template v-else>—</template>
              </td>
              <td class="dim">{{ fmtDateTime(r.created_at) }}</td>
              <td class="dim">{{ r.decided_at ? fmtDateTime(r.decided_at) : '—' }}</td>
              <td class="row-ops">
                <button v-if="r.status === 'pending' && r.stage === 'ai' && r.ai_error" class="ghost sm" @click="retryAi(r)">重试 AI</button>
                <button v-if="r.status === 'pending'" class="ghost sm" @click="forceApprove(r)">强制通过</button>
                <button v-if="r.status === 'pending'" class="ghost sm danger" @click="openForceReject(r)">强制拒绝</button>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <p v-if="!records.length" class="hint">没有匹配的审核记录。</p>
      <div class="rv-pager">
        <button class="ghost sm" :disabled="recordPage <= 1" @click="gotoRecordPage(recordPage - 1)">上一页</button>
        <span class="dim">第 {{ recordPage }} / {{ recordTotalPages }} 页</span>
        <button class="ghost sm" :disabled="recordPage >= recordTotalPages" @click="gotoRecordPage(recordPage + 1)">下一页</button>
        <span v-if="flash && flashScope === 'record'" class="flash">{{ flash }}</span>
      </div>
    </div>

    <!-- 测试 AI 审核弹层 -->
    <div v-if="aiTestOpen" class="modal-mask" @click.self="aiTestOpen = false">
      <div class="modal wide">
        <h3>测试 AI 审核</h3>
        <input v-model.trim="aiTestTitle" placeholder="标题（可选）" />
        <textarea v-model="aiTestContent" class="ta mono" rows="6" placeholder="粘贴要送审的正文内容…" />
        <div class="modal-ops">
          <button class="ghost" @click="aiTestOpen = false">关闭</button>
          <button class="primary" :disabled="aiTestBusy" @click="runAiTest">{{ aiTestBusy ? '测试中…' : '开始测试' }}</button>
        </div>
        <p v-if="aiTestResult" class="hint rv-pre" :class="{ ok: aiTestOk }">{{ aiTestResult }}</p>
        <div v-if="aiTestModels.length" class="rv-test-detail">
          <div v-for="(d, idx) in aiTestModels" :key="idx" class="rv-test-row" :class="d.status">
            <span class="pill" :class="d.type === 'guard' ? 'draft' : 'active'">{{ d.type === 'guard' ? '护栏' : d.type === 'judge' ? '评审' : '—' }}</span>
            <strong>{{ d.name || d.model || `模型${idx + 1}` }}</strong>
            <span class="dim">{{ d.model }}</span>
            <span v-if="d.status === 'skipped'" class="dim">跳过（前置模型已定案）</span>
            <span v-else-if="d.status === 'error'" class="err">失败：{{ d.error }}</span>
            <template v-else>
              <span v-if="d.type === 'guard'" class="dim">{{ d.safety }}{{ d.categories ? `（${d.categories}）` : '' }} → {{ d.verdict === 'reject' ? '拒绝' : '弃权' }}</span>
              <span v-else :class="d.verdict === 'approve' ? 'ok-text' : 'err'">{{ d.verdict === 'approve' ? '通过' : '拒绝' }}</span>
              <span v-if="d.reason" class="dim">{{ d.reason }}</span>
            </template>
          </div>
        </div>
      </div>
    </div>

    <!-- 重置审核员密码弹层 -->
    <div v-if="rwdOpen" class="modal-mask" @click.self="rwdOpen = false">
      <div class="modal">
        <h3>重置审核员密码</h3>
        <p class="hint">{{ rwdTarget?.username }}</p>
        <input v-model="rwdValue" type="password" placeholder="新密码（8-72 位）" autocomplete="new-password" />
        <div class="modal-ops">
          <button class="ghost" @click="rwdOpen = false">取消</button>
          <button class="primary" @click="submitResetPwd">保存</button>
        </div>
        <p v-if="rwdMsg" class="hint">{{ rwdMsg }}</p>
      </div>
    </div>

    <!-- 设置审核员邮箱弹层 -->
    <div v-if="emOpen" class="modal-mask" @click.self="emOpen = false">
      <div class="modal">
        <h3>设置审核员邮箱</h3>
        <p class="hint">{{ emTarget?.username }}</p>
        <input v-model.trim="emValue" type="email" placeholder="邮箱（留空表示不接收通知邮件）" autocomplete="off" />
        <div class="modal-ops">
          <button class="ghost" @click="emOpen = false">取消</button>
          <button class="primary" @click="submitSetEmail">保存</button>
        </div>
        <p v-if="emMsg" class="hint">{{ emMsg }}</p>
      </div>
    </div>

    <!-- 强制拒绝弹层 -->
    <div v-if="rejectOpen" class="modal-mask" @click.self="rejectOpen = false">
      <div class="modal">
        <h3>强制拒绝</h3>
        <p class="hint">{{ rejectTarget?.title }}</p>
        <textarea v-model="rejectNote" class="ta mono" rows="4" placeholder="拒绝理由（可选）" />
        <div class="modal-ops">
          <button class="ghost" @click="rejectOpen = false">取消</button>
          <button class="primary" @click="submitForceReject">确认拒绝</button>
        </div>
        <p v-if="rejectMsg" class="hint">{{ rejectMsg }}</p>
      </div>
    </div>
  </section>
</template>

<script setup lang="ts">
import { computed, onActivated, onDeactivated, reactive, ref, watch } from 'vue';
import adminHttp from '../../api/adminHttp';
import { useAdminStore } from '../../stores/admin';
import { useSilentPolling } from '../../stores/polling';
import { injectStrict } from './injectStrict';
import { ADMIN_CROSS } from './adminCross';
import { selValue, toNum, clampNum, boolOf, parseJsonObj, revErr, fmtDate, fmtDateTime, stageText, recordStatusText } from './util';
import type { AdminReviewRecord, ReviewApproveAction, ReviewRejectAction, Reviewer, ReviewFlowCfg, ReviewAiCfg, ReviewAiModel, ReviewOrchMode, ReviewOrchOnError, AiTestModelDetail, AiTestResult, RecordStatusFilter, StageFilter, ReviewStage } from './types';
import bundledAvatar from '../../assets/default-avatar.svg';

const cross = injectStrict(ADMIN_CROSS, 'ReviewPane');
const admin = useAdminStore();

/** pane 处于激活 tab（KeepAlive 下 deactivated 时为 false，用于轮询跳过） */
const active = ref(false);
const canPoll = computed(() => admin.authed && admin.checked);

/* 卡片内轻提示（沿原 AdminView 的 flash/flashScope 模式，只显示在对应卡片内） */
const flash = ref('');
const flashScope = ref('');
let flashTimer: ReturnType<typeof setTimeout> | undefined;
function showFlash(msg: string, scope = 'record') {
  flash.value = msg;
  flashScope.value = scope;
  clearTimeout(flashTimer);
  flashTimer = setTimeout(() => (flash.value = ''), 3000);
}
const saving = ref(false);

/* ==================== 审核流程 ==================== */
const reviewFlowEnabled = ref(false);
const aiEnabled = ref(false);
const humanEnabled = ref(false);
const aiOrder = ref(1);
const humanOrder = ref(2);
const aiOnApprove = ref<ReviewApproveAction>('final_approve');
const aiOnReject = ref<ReviewRejectAction>('final_reject');
const humanOnApprove = ref<ReviewApproveAction>('final_approve');
const humanOnReject = ref<ReviewRejectAction>('final_reject');

const reviewStages = computed<ReviewStage[]>(() => {
  const list: ReviewStage[] = [];
  if (aiEnabled.value) list.push('ai');
  if (humanEnabled.value) list.push('human');
  const pos = (s: ReviewStage) => (s === 'ai' ? aiOrder.value : humanOrder.value);
  list.sort((a, b) => pos(a) - pos(b));
  return list;
});
const onlyOneStage = computed(() => reviewStages.value.length <= 1);
const aiIsLast = computed(() => {
  const s = reviewStages.value;
  return s.length > 0 && s[s.length - 1] === 'ai';
});
const humanIsLast = computed(() => {
  const s = reviewStages.value;
  return s.length > 0 && s[s.length - 1] === 'human';
});
const reviewStageLabel = computed(() => {
  const s = reviewStages.value;
  return s.length ? s.map(stageText).join(' → ') : '未启用任何阶段';
});

/** 只有一个阶段时固定终审；最后阶段的 next 归一化为终审（后端亦会归一化） */
function normalizeStageActions() {
  if (onlyOneStage.value) {
    if (aiEnabled.value) {
      aiOnApprove.value = 'final_approve';
      aiOnReject.value = 'final_reject';
    }
    if (humanEnabled.value) {
      humanOnApprove.value = 'final_approve';
      humanOnReject.value = 'final_reject';
    }
    return;
  }
  if (aiIsLast.value) {
    if (aiOnApprove.value === 'next') aiOnApprove.value = 'final_approve';
    if (aiOnReject.value === 'next') aiOnReject.value = 'final_reject';
  }
  if (humanIsLast.value) {
    if (humanOnApprove.value === 'next') humanOnApprove.value = 'final_approve';
    if (humanOnReject.value === 'next') humanOnReject.value = 'final_reject';
  }
}

function setAiOrder(n: number) {
  aiOrder.value = n;
  if (humanEnabled.value && humanOrder.value === n) humanOrder.value = n === 1 ? 2 : 1;
  normalizeStageActions();
}
function setHumanOrder(n: number) {
  humanOrder.value = n;
  if (aiEnabled.value && aiOrder.value === n) aiOrder.value = n === 1 ? 2 : 1;
  normalizeStageActions();
}
function setAiApprove(ev: Event) {
  aiOnApprove.value = selValue(ev) === 'next' ? 'next' : 'final_approve';
}
function setAiReject(ev: Event) {
  aiOnReject.value = selValue(ev) === 'next' ? 'next' : 'final_reject';
}
function setHumanApprove(ev: Event) {
  humanOnApprove.value = selValue(ev) === 'next' ? 'next' : 'final_approve';
}
function setHumanReject(ev: Event) {
  humanOnReject.value = selValue(ev) === 'next' ? 'next' : 'final_reject';
}

function buildReviewFlow(): ReviewFlowCfg {
  normalizeStageActions();
  return {
    enabled: reviewFlowEnabled.value,
    stages: reviewStages.value,
    ai: { on_approve: aiOnApprove.value, on_reject: aiOnReject.value },
    human: { on_approve: humanOnApprove.value, on_reject: humanOnReject.value },
  };
}

/** 直接保存审核设置键（PUT /admin/settings），不再依赖父组件的表单桥接 */
async function saveReviewSetting(key: 'review_flow' | 'review_ai', value: string): Promise<boolean> {
  saving.value = true;
  try {
    await adminHttp.put('/admin/settings', { [key]: value });
    return true;
  } catch (e) {
    showFlash('保存失败：' + revErr(e), key === 'review_flow' ? 'flow' : 'ai');
    return false;
  } finally {
    saving.value = false;
  }
}

async function saveReviewFlow() {
  if (!reviewStages.value.length) {
    showFlash('至少启用一个审核阶段', 'flow');
    return;
  }
  const ok = await saveReviewSetting('review_flow', JSON.stringify(buildReviewFlow()));
  if (!ok) return;
  await loadReviewSettings();
  showFlash('✓ 审核流程已保存', 'flow');
}

/* ==================== AI 审核配置（多模型 + 编排） ==================== */
const aiModels = ref<ReviewAiModel[]>([]);
const aiOrchMode = ref<ReviewOrchMode>('first');
const aiOnError = ref<ReviewOrchOnError>('abstain');
/** 每个模型是否有已保存的 API Key（GET 回传 '__KEEP__' 时为 true） */
const aiKeySetMap = reactive<Record<string, boolean>>({});
/** 每个模型勾选「清除已配置 Key」 */
const aiClearKeyMap = reactive<Record<string, boolean>>({});
let aiIdSeq = 0;

function newModelId(): string {
  aiIdSeq += 1;
  return `m${Date.now().toString(36)}${aiIdSeq}`;
}

function addModel(type: 'guard' | 'judge') {
  aiModels.value.push({
    id: newModelId(),
    name: '',
    type,
    base_url: '',
    api_key: '',
    model: type === 'guard' ? 'qwen3guard-0.6b' : '',
    thinking: 'none',
    temperature: 0.2,
    timeout_seconds: type === 'guard' ? 60 : 300,
    strictness: 'standard',
    custom_prompt: '',
  });
  aiClearKeyMap[aiModels.value[aiModels.value.length - 1].id] = false;
}

function removeModel(i: number) {
  const [m] = aiModels.value.splice(i, 1);
  if (m) {
    delete aiKeySetMap[m.id];
    delete aiClearKeyMap[m.id];
  }
}

function moveModel(i: number, dir: -1 | 1) {
  const j = i + dir;
  if (j < 0 || j >= aiModels.value.length) return;
  const arr = aiModels.value;
  [arr[i], arr[j]] = [arr[j], arr[i]];
}

function setOrchMode(ev: Event) {
  const v = selValue(ev);
  aiOrchMode.value = v === 'all' || v === 'majority' ? v : 'first';
}
function setOrchOnError(ev: Event) {
  const v = selValue(ev);
  aiOnError.value = v === 'reject' ? 'reject' : 'abstain';
}
function onModelTimeout(i: number, ev: Event) {
  const m = aiModels.value[i];
  if (m) m.timeout_seconds = Math.round(clampNum(toNum((ev.target as HTMLInputElement).value, m.timeout_seconds), 5, 300, m.timeout_seconds));
}
function onModelThinking(i: number, ev: Event) {
  const v = selValue(ev);
  const m = aiModels.value[i];
  if (m) m.thinking = v === 'none' || v === 'low' || v === 'medium' || v === 'high' ? v : 'off';
}
function onModelTemperature(i: number, ev: Event) {
  const m = aiModels.value[i];
  if (m) m.temperature = clampNum(toNum((ev.target as HTMLInputElement).value, m.temperature ?? 0.2), 0, 2, m.temperature ?? 0.2);
}
function setModelStrictness(i: number, v: string) {
  const m = aiModels.value[i];
  if (m) m.strictness = v === 'loose' || v === 'strict' || v === 'custom' ? v : 'standard';
}

function buildReviewAi(): ReviewAiCfg {
  return {
    models: aiModels.value.map((m) => {
      const typed = (m.api_key ?? '').trim();
      return {
        id: m.id,
        name: m.name,
        type: m.type,
        base_url: m.base_url.trim(),
        // '' = 保持原值；__CLEAR__ = 清空；其他 = 新值
        api_key: aiClearKeyMap[m.id] ? '__CLEAR__' : typed,
        model: m.model.trim(),
        thinking: m.type === 'judge' ? m.thinking : undefined,
        temperature: m.type === 'judge' ? m.temperature : undefined,
        timeout_seconds: Math.round(clampNum(toNum(m.timeout_seconds, 60), 5, 300, 60)),
        strictness: m.type === 'judge' ? m.strictness : undefined,
        custom_prompt: m.type === 'judge' ? m.custom_prompt : undefined,
      } as ReviewAiModel;
    }),
    orchestration: { mode: aiOrchMode.value, on_error: aiOnError.value },
  };
}

async function saveReviewAi() {
  if (!aiModels.value.some((m) => m.type === 'judge')) {
    showFlash('至少需要一个评审模型（护栏模型无法放行文章）', 'ai');
    return;
  }
  const ok = await saveReviewSetting('review_ai', JSON.stringify(buildReviewAi()));
  if (!ok) return;
  await loadReviewSettings();
  showFlash('✓ AI 审核配置已保存', 'ai');
}

/* ==================== AI 审核测试 ==================== */
const aiTestOpen = ref(false);
const aiTestTitle = ref('');
const aiTestContent = ref('');
const aiTestBusy = ref(false);
const aiTestResult = ref('');
const aiTestOk = ref(false);
const aiTestModels = ref<AiTestModelDetail[]>([]);

function openAiTest() {
  aiTestTitle.value = '';
  aiTestContent.value = '';
  aiTestResult.value = '';
  aiTestModels.value = [];
  aiTestOk.value = false;
  aiTestOpen.value = true;
}

const ORCH_MODE_LABEL: Record<string, string> = {
  first: '依次决断',
  all: '一票否决',
  majority: '多数决',
};

async function runAiTest() {
  if (!aiTestContent.value.trim()) {
    aiTestOk.value = false;
    aiTestResult.value = '请先输入要测试的正文内容。';
    return;
  }
  aiTestBusy.value = true;
  aiTestResult.value = '';
  aiTestModels.value = [];
  try {
    // 本地模型冷启动可能 30s+，超时取全部模型的最大 timeout + 10s 余量
    const maxTimeout = aiModels.value.reduce((t, m) => Math.max(t, toNum(m.timeout_seconds, 60)), 20);
    const { data } = await adminHttp.post<AiTestResult>('/admin/review/ai-test', {
      title: aiTestTitle.value || undefined,
      content: aiTestContent.value,
    }, {
      timeout: Math.max(20000, maxTimeout * 1000 + 10000),
    });
    aiTestOk.value = data.verdict === 'approve';
    aiTestResult.value = [
      `结论：${data.verdict === 'approve' ? '通过' : '拒绝'}`,
      `理由：${data.reason ?? '—'}`,
      `置信度：${data.confidence ?? '—'}`,
      `定案模型：${data.model ?? '—'}`,
      data.mode ? `编排：${ORCH_MODE_LABEL[data.mode] ?? data.mode}` : null,
    ].filter(Boolean).join('\n');
    aiTestModels.value = Array.isArray(data.models) ? data.models : [];
  } catch (e) {
    aiTestOk.value = false;
    aiTestResult.value = '测试失败：' + revErr(e);
  } finally {
    aiTestBusy.value = false;
  }
}

/* ==================== 审核员管理 ==================== */
const reviewers = ref<Reviewer[]>([]);
const reviewerForm = reactive({ username: '', password: '', display_name: '', email: '' });
const reviewerBusy = ref(false);

/** 审核员列表：silent=true 时失败不打扰页面（轮询用） */
async function loadReviewers(silent = false) {
  try {
    const { data } = await adminHttp.get('/admin/reviewers');
    reviewers.value = Array.isArray(data.reviewers) ? (data.reviewers as Reviewer[]) : [];
  } catch (e) {
    if (silent) return;
    showFlash('审核员列表加载失败：' + revErr(e), 'reviewer');
  }
}

async function createReviewer() {
  const username = reviewerForm.username.trim();
  if (!username || !reviewerForm.password) {
    showFlash('用户名与初始密码不能为空', 'reviewer');
    return;
  }
  if (username.length < 3 || username.length > 50) {
    showFlash('用户名长度需在 3-50 字之间', 'reviewer');
    return;
  }
  if (reviewerForm.password.length < 8 || reviewerForm.password.length > 72) {
    showFlash('初始密码长度需在 8-72 位之间', 'reviewer');
    return;
  }
  // 邮箱（可选）：宽松校验，与后端 EMAIL_RE 规则一致
  const email = reviewerForm.email.trim();
  if (email && (!email.includes('@') || !email.includes('.'))) {
    showFlash('邮箱格式不正确', 'reviewer');
    return;
  }
  if (email.length > 255) {
    showFlash('邮箱最长 255 字', 'reviewer');
    return;
  }
  reviewerBusy.value = true;
  try {
    await adminHttp.post('/admin/reviewers', {
      username,
      password: reviewerForm.password,
      display_name: reviewerForm.display_name.trim() || undefined,
      email: email || undefined,
    });
    reviewerForm.username = '';
    reviewerForm.password = '';
    reviewerForm.display_name = '';
    reviewerForm.email = '';
    showFlash('✓ 已新增审核员', 'reviewer');
    await loadReviewers();
  } catch (e) {
    showFlash('新增失败：' + revErr(e), 'reviewer');
  } finally {
    reviewerBusy.value = false;
  }
}

async function toggleReviewer(r: Reviewer) {
  const next = r.status === 'active' ? 'disabled' : 'active';
  try {
    await adminHttp.put(`/admin/reviewers/${r.id}`, { status: next });
    r.status = next;
    showFlash(next === 'active' ? '✓ 已启用该审核员' : '已禁用该审核员', 'reviewer');
  } catch (e) {
    showFlash('操作失败：' + revErr(e), 'reviewer');
  }
}

const rwdOpen = ref(false);
const rwdTarget = ref<Reviewer | null>(null);
const rwdValue = ref('');
const rwdMsg = ref('');

function openResetPwd(r: Reviewer) {
  rwdTarget.value = r;
  rwdValue.value = '';
  rwdMsg.value = '';
  rwdOpen.value = true;
}

async function submitResetPwd() {
  if (!rwdTarget.value) return;
  if (rwdValue.value.length < 8 || rwdValue.value.length > 72) {
    rwdMsg.value = '新密码长度需在 8-72 位之间';
    return;
  }
  try {
    await adminHttp.put(`/admin/reviewers/${rwdTarget.value.id}`, { password: rwdValue.value });
    rwdMsg.value = '已重置密码';
    showFlash('✓ 已重置密码', 'reviewer');
    setTimeout(() => (rwdOpen.value = false), 700);
  } catch (e) {
    rwdMsg.value = '重置失败：' + revErr(e);
  }
}

const emOpen = ref(false);
const emTarget = ref<Reviewer | null>(null);
const emValue = ref('');
const emMsg = ref('');

/** 打开「设置邮箱」弹层，预填当前邮箱 */
function openSetEmail(r: Reviewer) {
  emTarget.value = r;
  emValue.value = r.email || '';
  emMsg.value = '';
  emOpen.value = true;
}

/** 保存审核员邮箱：留空即清空（后端置 NULL，该审核员不再接收通知邮件） */
async function submitSetEmail() {
  if (!emTarget.value) return;
  const em = emValue.value.trim();
  if (em && (!em.includes('@') || !em.includes('.'))) {
    emMsg.value = '邮箱格式不正确';
    return;
  }
  if (em.length > 255) {
    emMsg.value = '邮箱最长 255 字';
    return;
  }
  try {
    const { data } = await adminHttp.put(`/admin/reviewers/${emTarget.value.id}`, { email: em });
    const updated = data?.reviewer as Reviewer | undefined;
    if (updated) emTarget.value.email = updated.email ?? null;
    emMsg.value = '已保存';
    showFlash('✓ 已保存邮箱', 'reviewer');
    setTimeout(() => (emOpen.value = false), 700);
  } catch (e) {
    emMsg.value = '保存失败：' + revErr(e);
  }
}

async function removeReviewer(r: Reviewer) {
  if (!confirm(`确定删除审核员「${r.username}」？该操作不可恢复。`)) return;
  try {
    await adminHttp.delete(`/admin/reviewers/${r.id}`);
    reviewers.value = reviewers.value.filter((x) => x.id !== r.id);
    showFlash('✓ 已删除审核员', 'reviewer');
  } catch (e) {
    showFlash('删除失败：' + revErr(e), 'reviewer');
  }
}

/* ==================== 审核记录 ==================== */
const records = ref<AdminReviewRecord[]>([]);
const recordTotal = ref(0);
const recordPage = ref(1);
const recordPageSize = ref(20);
const recordStatus = ref<RecordStatusFilter>('all');
const recordStage = ref<StageFilter>('all');
const recordsBusy = ref(false);
const recordTotalPages = computed(() => Math.max(1, Math.ceil(recordTotal.value / recordPageSize.value)));

async function loadRecords(silent = false) {
  if (!silent) recordsBusy.value = true;
  try {
    const { data } = await adminHttp.get('/admin/review/records', {
      params: { status: recordStatus.value, stage: recordStage.value, page: recordPage.value },
    });
    records.value = Array.isArray(data.items) ? (data.items as AdminReviewRecord[]) : [];
    recordTotal.value = Number(data.total ?? 0);
    if (data.pageSize) recordPageSize.value = Number(data.pageSize);
    if (data.page) recordPage.value = Number(data.page);
  } catch (e) {
    if (!silent) showFlash('审核记录加载失败：' + revErr(e), 'record');
  } finally {
    if (!silent) recordsBusy.value = false;
  }
}

function setRecordStatus(ev: Event) {
  const v = selValue(ev);
  recordStatus.value =
    v === 'pending' || v === 'approved' || v === 'rejected' || v === 'cancelled' ? v : 'all';
  recordPage.value = 1;
  loadRecords();
}
function setRecordStage(ev: Event) {
  const v = selValue(ev);
  recordStage.value = v === 'ai' || v === 'human' ? v : 'all';
  recordPage.value = 1;
  loadRecords();
}
function gotoRecordPage(p: number) {
  const max = recordTotalPages.value;
  recordPage.value = clampNum(Math.round(p), 1, max, 1);
  loadRecords();
}

async function retryAi(r: AdminReviewRecord) {
  try {
    await adminHttp.post(`/admin/review/records/${r.id}/retry-ai`, {});
    showFlash('✓ 已重新触发 AI 审核', 'record');
    await loadRecords();
  } catch (e) {
    showFlash('重试失败：' + revErr(e), 'record');
  }
}

async function forceApprove(r: AdminReviewRecord) {
  if (!confirm(`确定强制通过「${r.title}」？`)) return;
  try {
    await adminHttp.post(`/admin/review/records/${r.id}/final`, { action: 'approve' });
    showFlash('✓ 已强制通过', 'record');
    await loadRecords();
  } catch (e) {
    showFlash('操作失败：' + revErr(e), 'record');
  }
}

const rejectOpen = ref(false);
const rejectTarget = ref<AdminReviewRecord | null>(null);
const rejectNote = ref('');
const rejectMsg = ref('');

function openForceReject(r: AdminReviewRecord) {
  rejectTarget.value = r;
  rejectNote.value = '';
  rejectMsg.value = '';
  rejectOpen.value = true;
}

async function submitForceReject() {
  if (!rejectTarget.value) return;
  try {
    await adminHttp.post(`/admin/review/records/${rejectTarget.value.id}/final`, {
      action: 'reject',
      note: rejectNote.value.trim() || undefined,
    });
    rejectOpen.value = false;
    showFlash('✓ 已强制拒绝', 'record');
    await loadRecords();
  } catch (e) {
    rejectMsg.value = '操作失败：' + revErr(e);
  }
}

function aiVerdictText(v: string): string {
  if (v === 'approved') return 'AI 通过';
  if (v === 'rejected') return 'AI 不通过';
  return v;
}
function aiVerdictClass(v: string): string {
  if (v === 'approved') return 'approved';
  if (v === 'rejected') return 'rejected';
  return 'pending';
}

/* ==================== 审核设置载入（含脏表单保护） ==================== */
function applyReviewFlow(raw: Record<string, unknown>) {
  const rawStages = Array.isArray(raw.stages) ? raw.stages : [];
  const stages = rawStages.filter((s): s is ReviewStage => s === 'ai' || s === 'human');
  aiEnabled.value = stages.includes('ai');
  humanEnabled.value = stages.includes('human');
  const aiIdx = stages.indexOf('ai');
  const humanIdx = stages.indexOf('human');
  aiOrder.value = aiEnabled.value ? (aiIdx >= 0 ? aiIdx + 1 : 1) : 1;
  humanOrder.value = humanEnabled.value ? (humanIdx >= 0 ? humanIdx + 1 : 2) : 2;
  if (aiEnabled.value && humanEnabled.value && aiOrder.value === humanOrder.value) {
    humanOrder.value = aiOrder.value === 1 ? 2 : 1;
  }
  reviewFlowEnabled.value = boolOf(raw.enabled);
  const aiRaw = (raw.ai ?? {}) as Record<string, unknown>;
  const humanRaw = (raw.human ?? {}) as Record<string, unknown>;
  if (aiRaw.on_approve === 'final_approve' || aiRaw.on_approve === 'next') aiOnApprove.value = aiRaw.on_approve;
  if (aiRaw.on_reject === 'final_reject' || aiRaw.on_reject === 'next') aiOnReject.value = aiRaw.on_reject;
  if (humanRaw.on_approve === 'final_approve' || humanRaw.on_approve === 'next') humanOnApprove.value = humanRaw.on_approve;
  if (humanRaw.on_reject === 'final_reject' || humanRaw.on_reject === 'next') humanOnReject.value = humanRaw.on_reject;
  normalizeStageActions();
}

function applyReviewAi(raw: Record<string, unknown>) {
  // 与服务端 getAIConfig 的 v1→v2 迁移规则保持一致：首次保存前 GET 到的还是 v1 形状
  const models: ReviewAiModel[] = [];
  const guardType = (t: unknown) => (t === 'guard' ? 'guard' : 'judge');
  const normJudge = (entry: ReviewAiModel, src: Record<string, unknown>): ReviewAiModel => {
    const thinking = src.thinking;
    const strictness = src.strictness;
    return {
      ...entry,
      thinking: thinking === 'none' || thinking === 'low' || thinking === 'medium' || thinking === 'high' ? thinking : 'off',
      temperature: clampNum(toNum(src.temperature, 0.2), 0, 2, 0.2),
      timeout_seconds: Math.round(clampNum(toNum(src.timeout_seconds, 300), 5, 300, 300)),
      strictness: strictness === 'loose' || strictness === 'strict' || strictness === 'custom' ? strictness : 'standard',
      custom_prompt: typeof src.custom_prompt === 'string' ? src.custom_prompt : '',
    };
  };
  if (Array.isArray(raw.models)) {
    // v2：逐项回填（api_key 已被后端脱敏为 '__KEEP__' = 已配置）
    raw.models.forEach((item, i) => {
      if (!item || typeof item !== 'object') return;
      const src = item as Record<string, unknown>;
      const type = guardType(src.type);
      const id = typeof src.id === 'string' && src.id ? src.id : newModelId();
      const maskedKey = typeof src.api_key === 'string' ? src.api_key : '';
      if (maskedKey === '__KEEP__') aiKeySetMap[id] = true;
      const entry: ReviewAiModel = {
        id,
        name: typeof src.name === 'string' ? src.name : '',
        type,
        base_url: typeof src.base_url === 'string' ? src.base_url : '',
        api_key: '',
        model: typeof src.model === 'string' ? src.model : '',
        timeout_seconds: type === 'guard'
          ? Math.round(clampNum(toNum(src.timeout_seconds, 60), 5, 300, 60))
          : Math.round(clampNum(toNum(src.timeout_seconds, 300), 5, 300, 300)),
      };
      models.push(type === 'guard' ? entry : normJudge(entry, src));
    });
    const orch = (raw.orchestration && typeof raw.orchestration === 'object' ? raw.orchestration : {}) as Record<string, unknown>;
    aiOrchMode.value = orch.mode === 'all' || orch.mode === 'majority' ? orch.mode : 'first';
    aiOnError.value = orch.on_error === 'reject' ? 'reject' : 'abstain';
  } else {
    // v1：guard_enabled/guard_model + 主模型字段 → 与服务端迁移同构
    const baseUrl = typeof raw.base_url === 'string' ? raw.base_url : '';
    if (raw.guard_enabled) {
      models.push({
        id: 'guard',
        name: '内容安全护栏',
        type: 'guard',
        base_url: baseUrl,
        api_key: '',
        model: typeof raw.guard_model === 'string' && raw.guard_model ? raw.guard_model : 'qwen3guard-0.6b',
        timeout_seconds: 60,
      });
    }
    const main = typeof raw.model === 'string' ? raw.model.trim() : '';
    if (main) {
      const maskedKey = typeof raw.api_key === 'string' ? raw.api_key : '';
      if (maskedKey === '__KEEP__') aiKeySetMap.main = true;
      models.push(normJudge({
        id: 'main',
        name: '',
        type: 'judge',
        base_url: baseUrl,
        api_key: '',
        model: main,
        timeout_seconds: 300,
      }, raw));
    }
    aiOrchMode.value = 'first';
    aiOnError.value = 'abstain';
  }
  aiModels.value = models;
  for (const m of models) aiClearKeyMap[m.id] = false;
}

/** 审核设置表单的「已保存基线」：轮询回填后记录快照，表单改脏后跳过回填避免覆盖未保存内容 */
const reviewBaseline = ref('');

function reviewSignature(): string {
  return JSON.stringify({
    flow: {
      enabled: reviewFlowEnabled.value,
      aiEnabled: aiEnabled.value,
      humanEnabled: humanEnabled.value,
      aiOrder: aiOrder.value,
      humanOrder: humanOrder.value,
      aiOnApprove: aiOnApprove.value,
      aiOnReject: aiOnReject.value,
      humanOnApprove: humanOnApprove.value,
      humanOnReject: humanOnReject.value,
    },
    // ai 段直接取保存载荷：签名基线 = 服务端已保存状态，任何表单改动都会偏离
    ai: buildReviewAi(),
  });
}

const reviewDirty = computed(() => reviewBaseline.value !== '' && reviewSignature() !== reviewBaseline.value);

function applyReviewSettings(settings: Record<string, unknown>) {
  const flow = parseJsonObj(settings.review_flow);
  if (flow) applyReviewFlow(flow);
  const ai = parseJsonObj(settings.review_ai);
  if (ai) applyReviewAi(ai);
  // 回填即刷新基线：此刻表单内容与服务端一致
  reviewBaseline.value = reviewSignature();
}

/** 审核设置：silent=true 时失败不打扰页面（轮询用），且脏表单不回填 */
async function loadReviewSettings(silent = false) {
  try {
    const { data } = await adminHttp.get('/admin/settings');
    if (silent && reviewDirty.value) return;
    applyReviewSettings((data.settings ?? {}) as Record<string, unknown>);
  } catch (e) {
    if (silent) return;
    showFlash('审核配置重新加载失败：' + revErr(e), 'flow');
  }
}

watch([aiEnabled, humanEnabled], () => normalizeStageActions());

/* ==================== 轮询 ==================== */
// 审核记录：5s。跳过：未登录 / 非激活 / 页面隐藏。
const recordsPolling = useSilentPolling(
  () => loadRecords(true),
  5000,
  () => canPoll.value && active.value,
  () => canPoll.value,
);
// 审核员：5s。跳过：未登录 / 非激活 / 重置密码或邮箱弹窗打开中 / 页面隐藏。
const reviewersPolling = useSilentPolling(
  () => loadReviewers(true),
  5000,
  () => canPoll.value && active.value && !rwdOpen.value && !emOpen.value,
  () => canPoll.value,
);
// 审核设置（流程 + AI 配置）：30s。脏表单不回填（loadReviewSettings 内部判断）。
const reviewSettingsPolling = useSilentPolling(
  () => loadReviewSettings(true),
  30000,
  () => canPoll.value && active.value,
  () => canPoll.value,
);

watch(canPoll, (ok) => {
  for (const p of [recordsPolling, reviewersPolling, reviewSettingsPolling]) {
    if (ok) p.start();
    else p.stop();
  }
});

onActivated(() => {
  active.value = true;
  loadReviewers();
  loadRecords();
  loadReviewSettings();
  recordsPolling.start();
  reviewersPolling.start();
  reviewSettingsPolling.start();
});

onDeactivated(() => {
  active.value = false;
  recordsPolling.stop();
  reviewersPolling.stop();
  reviewSettingsPolling.stop();
});
</script>
