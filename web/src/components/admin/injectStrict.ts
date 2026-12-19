import { inject } from 'vue';
import type { InjectionKey } from 'vue';

/** inject 且不允许缺失（后台组件全部要求在 AdminCross 上下文内渲染，缺失即编程错误） */
export function injectStrict<T>(key: InjectionKey<T>, where: string): T {
  const v = inject(key);
  if (v === undefined) {
    throw new Error(`${where}: 缺少依赖上下文（应在 AdminView 树内使用）`);
  }
  return v;
}
