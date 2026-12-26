/* 后台管理共享类型：AdminView 与各 pane / 抽屉组件共用（均对应 server/src/routes/admin.js 出参） */

/** 用户（GET /admin/users 列表项与 GET /admin/users/:id 的 user） */
export interface AdminUser {
  id: number;
  email: string | null;
  name: string;
  name_color: string | null;
  bio?: string | null;
  avatar_url: string | null;
  permissions: string[] | null;
  status: 'active' | 'disabled';
  email_verified?: number;
  created_at: string;
  /** 该用户绑定的第三方登录方式 */
  oauth_providers?: Array<{ provider: string; provider_user_id: string }>;
}

/** GET /admin/users/:id 的写作 / 审核统计 */
export interface AdminUserStats {
  articles_total: number;
  published: number;
  drafts: number;
  review_pending: number;
  review_total: number;
  passkeys: number;
}

/** 用户的通行密钥行（GET /admin/users/:id/passkeys） */
export interface AdminPasskeyRow {
  id: number;
  name: string;
  transports: string[];
  deviceType: string;
  backedUp: boolean;
  counter: number;
  lastUsedAt: string | null;
  createdAt: string;
}

/** 文章列表项（GET /admin/articles；作者信息随行携带，供点击跳转用户详情） */
export interface AdminArticle {
  id: number;
  title: string;
  summary?: string | null;
  status: 'draft' | 'published';
  review_state?: string | null;
  pinned: number;
  published_at?: string | null;
  created_at?: string;
  updated_at: string;
  author_id: number;
  author_name: string;
  author_name_color: string | null;
  author_avatar_url?: string | null;
  author_remote_avatar_url?: string | null;
  author_status?: 'active' | 'disabled';
  author_email?: string | null;
}

/** GET /admin/articles/:id 的作者资料 */
export interface AdminArticleAuthor {
  id: number;
  name: string;
  name_color: string | null;
  avatar_url: string | null;
  remote_avatar_url: string | null;
  email: string | null;
  status: 'active' | 'disabled';
  email_verified: number;
  created_at: string;
}

/** GET /admin/articles/:id 出参 */
export interface AdminArticleDetail {
  article: AdminArticle & { content: string; author_id: number };
  author: AdminArticleAuthor | null;
  review: AdminReviewRecord[];
}

/** 审核员（GET /admin/reviewers） */
export interface Reviewer {
  id: number;
  username: string;
  display_name: string | null;
  email: string | null;
  status: 'active' | 'disabled';
  created_at: string;
  last_login_at: string | null;
}

/** 审核记录（GET /admin/review/records 行与文章详情的 review[] 共用结构） */
export interface AdminReviewRecord {
  id: number;
  article_id: number;
  author_id?: number;
  author_name?: string;
  author_name_color?: string | null;
  author_avatar_url?: string | null;
  author_remote_avatar_url?: string | null;
  title: string;
  summary?: string | null;
  content?: string | null;
  article_status?: string;
  status: 'pending' | 'approved' | 'rejected' | 'cancelled';
  stages: string[];
  stage_index?: number;
  stage: 'ai' | 'human' | 'done' | null;
  steps?: string;
  current_stage?: string;
  current_stage_label?: string;
  ai_verdict: string | null;
  ai_reason: string | null;
  ai_model?: string | null;
  ai_error: string | null;
  reviewer_id: number | null;
  reviewer_display_name?: string | null;
  reviewer_username?: string | null;
  reject_note: string | null;
  created_at: string;
  decided_at: string | null;
}

export type ReviewStage = 'ai' | 'human';

/** GET /admin/users/:id 出参（用户详情抽屉） */
export interface AdminUserDetail {
  user: AdminUser;
  stats: AdminUserStats;
  oauth_providers: Array<{ provider: string; provider_user_id: string }>;
}
export type ReviewApproveAction = 'final_approve' | 'next';
export type ReviewRejectAction = 'final_reject' | 'next';
export type ReviewThinking = 'off' | 'none' | 'low' | 'medium' | 'high';
export type ReviewStrictness = 'loose' | 'standard' | 'strict' | 'custom';
export type RecordStatusFilter = 'all' | 'pending' | 'approved' | 'rejected' | 'cancelled';
export type StageFilter = 'all' | 'ai' | 'human';

export interface ReviewFlowCfg {
  enabled: boolean;
  stages: ReviewStage[];
  ai: { on_approve: ReviewApproveAction; on_reject: ReviewRejectAction };
  human: { on_approve: ReviewApproveAction; on_reject: ReviewRejectAction };
}

export interface ReviewAiModel {
  id: string;
  name: string;
  /** guard = qwen3guard 类护栏小模型（只投反对票）；judge = OpenAI 兼容评审模型 */
  type: 'guard' | 'judge';
  base_url: string;
  /** '' / '__KEEP__' = 保留；'__CLEAR__' = 清空；其他 = 新值（后端语义） */
  api_key: string;
  model: string;
  thinking?: ReviewThinking;
  temperature?: number;
  timeout_seconds: number;
  strictness?: ReviewStrictness;
  custom_prompt?: string;
}

export type ReviewOrchMode = 'first' | 'all' | 'majority';
export type ReviewOrchOnError = 'abstain' | 'reject';

export interface ReviewAiCfg {
  models: ReviewAiModel[];
  orchestration: { mode: ReviewOrchMode; on_error: ReviewOrchOnError };
}

/** ai-test 出参里的单模型执行明细 */
export interface AiTestModelDetail {
  name: string | null;
  model: string | null;
  type: 'guard' | 'judge' | null;
  status: 'ok' | 'error' | 'skipped' | null;
  verdict: 'approve' | 'reject' | null;
  reason: string | null;
  safety: string | null;
  categories: string | null;
  error: string | null;
}

export interface AiTestResult {
  verdict: 'approve' | 'reject';
  reason: string;
  confidence: number;
  model: string;
  mode?: ReviewOrchMode;
  models?: AiTestModelDetail[];
}
