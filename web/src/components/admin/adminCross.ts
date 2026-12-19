import type { InjectionKey, Ref } from 'vue';

/**
 * 后台跨组件互联上下文。
 *
 * AdminView 根级 provide；用户 / 文章 / 审核三个 pane 与详情抽屉 inject 使用，
 * 实现「各处数据相互关联」：
 * - openUser / openArticle：详情抽屉的打开入口（文章列表点作者 → 用户详情、
 *   用户详情点文章 → 文章详情、审核记录点作者 / 标题等）
 * - flash：全局轻提示（右下角 toast）。原实现里 showFlash 只在站点 / 邮件等
 *   设置卡片内有显示点，用户 / 文章 / 审核操作的成功失败提示会丢失，统一走 toast。
 * - refreshUsers / refreshArticles：抽屉内增删改后通知列表 pane 重新拉取
 *   （tick 计数自增，pane 侧 watch）
 * - defaultNameColor / saveDefaultNameColor：站点「默认用户名颜色」存放在站点
 *   设置表单里，但展示在用户管理 pane，经此桥接读写。
 */
export interface AdminCross {
  /** 打开用户详情抽屉 */
  openUser(id: number): void;
  /** 打开文章详情抽屉 */
  openArticle(id: number): void;
  /** 全局轻提示（toast） */
  flash(msg: string): void;
  /** 用户列表刷新信号（自增触发 UsersPane 重拉） */
  readonly usersRefreshTick: Ref<number>;
  /** 文章列表刷新信号（自增触发 ArticlesPane 重拉） */
  readonly articlesRefreshTick: Ref<number>;
  /** 通知用户列表刷新（等价于 usersRefreshTick 自增） */
  refreshUsers(): void;
  /** 通知文章列表刷新（等价于 articlesRefreshTick 自增） */
  refreshArticles(): void;
  /** 站点默认用户名颜色（可读写，双向绑定用） */
  defaultNameColor: Ref<string>;
  /** 保存站点默认用户名颜色 */
  saveDefaultNameColor(): Promise<boolean>;
}

export const ADMIN_CROSS: InjectionKey<AdminCross> = Symbol('admin-cross');
