import { errMsg } from '../../api/adminHttp';

/* 后台各 pane / 抽屉共用的小工具（自 AdminView.vue 迁出，逻辑不变） */

export function selValue(ev: Event): string {
  const t = ev.target as HTMLSelectElement | null;
  return t ? t.value : '';
}

export function toNum(v: unknown, fallback: number): number {
  const n = typeof v === 'number' ? v : Number(v);
  return Number.isFinite(n) ? n : fallback;
}

export function clampNum(v: number, min: number, max: number, fallback: number): number {
  if (!Number.isFinite(v)) return fallback;
  return Math.min(max, Math.max(min, v));
}

export function boolOf(v: unknown, fallback = false): boolean {
  if (typeof v === 'boolean') return v;
  if (typeof v === 'number') return v !== 0;
  if (typeof v === 'string') return v === '1' || v.toLowerCase() === 'true';
  return fallback;
}

export function parseJsonObj(raw: unknown): Record<string, unknown> | null {
  if (raw && typeof raw === 'object') return raw as Record<string, unknown>;
  if (typeof raw !== 'string' || !raw.trim()) return null;
  try {
    const v = JSON.parse(raw) as unknown;
    return v && typeof v === 'object' ? (v as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

/** 后端部分接口用 { message } 返回错误（如 ai-test 的 400） */
export function revErr(e: unknown): string {
  if (e && typeof e === 'object') {
    const data = (e as { response?: { data?: { message?: string; error?: string } } }).response?.data;
    if (data?.message) return data.message;
    if (data?.error) return data.error;
  }
  return errMsg(e);
}

export function fmtDate(s: string | null | undefined): string {
  return s ? new Date(s).toLocaleDateString('zh-CN') : '—';
}

export function fmtDateTime(s: string | null | undefined): string {
  if (!s) return '—';
  const d = new Date(s);
  if (Number.isNaN(d.getTime())) return '—';
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

export function stageText(s: string | null | undefined): string {
  if (s === 'ai') return 'AI 审核';
  if (s === 'human') return '人工审核';
  return '—';
}

export function recordStatusText(s: string | null | undefined): string {
  if (s === 'pending') return '待审核';
  if (s === 'approved') return '已通过';
  if (s === 'rejected') return '已拒绝';
  if (s === 'cancelled') return '已取消';
  return s || '—';
}

/** 颜色归一成 #rrggbb（type=color 输入框只接受这种格式） */
export function toHex6(c: string | null): string {
  if (!c) return '#ffffff';
  const v = c.startsWith('#') ? c.slice(1) : c;
  if (v.length === 3) return '#' + v.split('').map((ch) => ch + ch).join('');
  if (v.length === 6) return '#' + v;
  if (v.length === 8) return '#' + v.slice(0, 6);
  return '#ffffff';
}

/** 通行密钥设备类型展示 */
export function passkeyDeviceLabel(k: { deviceType: string; backedUp: boolean }): string {
  return k.deviceType === 'multiDevice' ? (k.backedUp ? '已同步' : '可同步') : '单设备';
}
