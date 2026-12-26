/**
 * AI 初审：多模型编排引擎。
 *
 * 模型分两类：
 * - judge（评审型）：OpenAI 兼容 {base_url}/chat/completions，返回 JSON 判定
 *   {verdict, reason, confidence}，一票完整的 approve / reject。
 * - guard（护栏型）：qwen3guard 系列小护栏模型，走 ollama 原生 /api/chat，
 *   输出固定两行 Safety / Categories。只投 reject 票（Unsafe），Safe /
 *   Controversial 视为弃权——小模型只负责拦硬性违规，不替主审放行。
 *
 * 编排模式（orchestration.mode）：
 * - first  依次决断：按列表顺序执行，第一个给出确定性结论的模型定案
 *          （guard 只有 Unsafe 算确定；judge 任何 verdict 都算确定），
 *          其余模型跳过。[护栏, 主审] + first = 经典双车道。
 * - all    一票否决：按顺序执行，任一模型 reject 即定案并跳过后续；
 *          全部执行完无人 reject → approve（理由取最后一个投 approve 的 judge）。
 * - majority 多数决：所有模型并行执行，按票数定案（guard 的 Unsafe 算
 *          reject 票，弃权不计票）。平票从严判 reject；零票视为未决。
 *
 * 失败处理（orchestration.on_error）：
 * - abstain（默认，fail-open）：单个模型网络失败 / 超时 / 输出无法解析 → 弃权。
 * - reject：任一模型失败直接投 reject 票（宁可误杀）。
 *
 * 全部弃权 / 全部失败且无任何结论 → 抛错，由流程引擎记 ai_error 走人工。
 */

/** 正文最多送入 8000 字符（本地小模型 prefill 慢，控制上下文规模） */
const MAX_CONTENT = 8000;

/** 护栏模型默认名（部署在 home 的 ollama 上） */
const GUARD_MODEL_DEFAULT = 'qwen3guard-0.6b';

/** 编排模式与失败策略白名单 */
export const ORCH_MODES = ['first', 'all', 'majority'];
export const ORCH_ON_ERROR = ['abstain', 'reject'];

/** 各档审核标准（custom 档直接用配置里的自定义提示词） */
const CRITERIA = {
  loose:
    '仅拒绝明显违规的内容：违法犯罪、色情低俗、暴力血腥、仇恨歧视、欺诈、泄露隐私、恶意广告。除此以外的普通内容一律通过。',
  standard:
    '在明显违规（违法犯罪、色情低俗、暴力血腥、仇恨歧视、欺诈、泄露隐私、恶意广告）之外，同时拒绝以下内容：灌水水文、无意义内容、虚假信息、诱导行为、垃圾外链。',
  strict:
    '在标准档基础上进一步从严把关，同时拒绝以下内容：情绪极端、争议敏感、内容质量低下。宁可误伤少量正常内容，也不要放过问题内容。',
};

/** 统一的输出格式要求 */
const OUTPUT_REQUIREMENT =
  '只输出一个 JSON 对象，不要输出任何其他文字、解释或 Markdown 代码围栏。格式：{"verdict":"approve"|"reject","reason":"简短中文理由","confidence":0到1之间的小数}。';

/** 生成 system 提示词：审核标准 + 统一输出格式 */
export function buildSystemPrompt(cfg) {
  const strictness = String(cfg?.strictness ?? 'standard').toLowerCase();
  let criteria;
  if (strictness === 'custom') {
    criteria = String(cfg?.custom_prompt ?? '').trim() || CRITERIA.standard;
  } else {
    criteria = CRITERIA[strictness] || CRITERIA.standard;
  }
  return `你是一名严格但公正的内容审核员，请审核用户提交的博客文章。\n\n审核标准：\n${criteria}\n\n${OUTPUT_REQUIREMENT}`;
}

/** 生成 user 提示词：标题 / 摘要 / 正文（正文超长截断） */
export function buildUserPrompt({ title, summary, content }) {
  const raw = String(content ?? '');
  const body = raw.slice(0, MAX_CONTENT);
  const tail = raw.length > MAX_CONTENT ? '\n（正文过长，已截断）' : '';
  return `请审核以下文章。\n\n标题：${String(title ?? '')}\n摘要：${String(summary ?? '')}\n正文：\n${body}${tail}`;
}

/**
 * 从模型输出里稳健地提取第一个 JSON 对象：
 * 容忍 ```json 围栏、前后多余文字、字符串里的花括号。
 * 提取或解析失败返回 null。
 */
export function extractJsonObject(text) {
  let s = String(text ?? '').trim();
  if (!s) return null;
  const fence = s.match(/```(?:json|JSON)?\s*([\s\S]*?)```/);
  if (fence) s = fence[1].trim();
  const start = s.indexOf('{');
  if (start < 0) return null;
  let depth = 0;
  let inStr = false;
  let esc = false;
  let end = -1;
  for (let i = start; i < s.length; i++) {
    const ch = s[i];
    if (inStr) {
      if (esc) esc = false;
      else if (ch === '\\') esc = true;
      else if (ch === '"') inStr = false;
      continue;
    }
    if (ch === '"') inStr = true;
    else if (ch === '{') depth += 1;
    else if (ch === '}') {
      depth -= 1;
      if (depth === 0) {
        end = i;
        break;
      }
    }
  }
  if (end < 0) return null;
  try {
    const obj = JSON.parse(s.slice(start, end + 1));
    return obj && typeof obj === 'object' ? obj : null;
  } catch {
    return null;
  }
}

/**
 * 执行一次评审型（judge）AI 审核。
 * @param {object} cfg 单个模型配置（base_url / api_key / model / temperature / timeout_seconds / strictness / custom_prompt / thinking）
 * @param {{title?:string,summary?:string,content?:string}} article 文章快照
 * @returns {Promise<{verdict:'approve'|'reject',reason:string,confidence:number,model:string,raw:object}>}
 * @throws {Error} 网络失败 / 超时 / 非 2xx / 响应无法解析
 */
export async function runAIReview(cfg, { title, summary, content }) {
  const base = String(cfg?.base_url ?? '').trim().replace(/\/+$/, '');
  if (!base) throw new Error('AI 接口地址未配置');
  const url = `${base}/chat/completions`;
  const model = String(cfg?.model ?? '').trim();
  if (!model) throw new Error('AI 模型未配置');
  const temperature = Number.isFinite(Number(cfg?.temperature)) ? Number(cfg.temperature) : 0.2;
  const seconds = Number.isFinite(Number(cfg?.timeout_seconds)) ? Number(cfg.timeout_seconds) : 60;
  const timeoutMs = Math.max(1, seconds) * 1000;

  const body = {
    model,
    temperature,
    stream: false,
    messages: [
      { role: 'system', content: buildSystemPrompt(cfg) },
      { role: 'user', content: buildUserPrompt({ title, summary, content }) },
    ],
  };
  const thinking = String(cfg?.thinking ?? 'off');
  if (thinking !== 'off') body.reasoning_effort = thinking;

  let res;
  try {
    res = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${cfg?.api_key ?? ''}`,
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (e) {
    const msg = String(e?.message || e);
    if (e?.name === 'TimeoutError' || /timeout|aborted|timed out/i.test(msg)) {
      throw new Error(`AI 审核请求超时（${Math.round(timeoutMs / 1000)} 秒）`);
    }
    throw new Error(`AI 审核请求失败：${msg}`);
  }

  const text = await res.text().catch(() => '');
  if (!res.ok) {
    throw new Error(`AI 接口返回状态码 ${res.status}${text ? `：${text.slice(0, 200)}` : ''}`);
  }

  let data;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error('AI 响应无法解析');
  }

  const contentText = data?.choices?.[0]?.message?.content;
  if (typeof contentText !== 'string' || !contentText.trim()) throw new Error('AI 响应无法解析');
  const obj = extractJsonObject(contentText);
  if (!obj) throw new Error('AI 响应无法解析');

  const verdict = String(obj.verdict ?? '').trim().toLowerCase();
  if (verdict !== 'approve' && verdict !== 'reject') throw new Error('AI 响应无法解析');

  const rawConfidence = Number(obj.confidence);
  const confidence = Number.isFinite(rawConfidence) ? Math.min(1, Math.max(0, rawConfidence)) : 0.5;

  return {
    verdict,
    reason: String(obj.reason ?? '').trim().slice(0, 500),
    confidence,
    model,
    raw: data,
  };
}

/**
 * 执行一次护栏型（guard）检查。qwen3guard 系列输出固定两行：
 *   Safety: Safe | Controversial | Unsafe
 *   Categories: 逗号分隔的违规类别
 * keep_alive:0 让小护栏模型用完即退内存（484MB 级，加载秒级）。
 *
 * @param {object} entry 单个护栏模型配置（base_url / model / timeout_seconds）
 * @returns {Promise<{safety:'Safe'|'Controversial'|'Unsafe',categories:string,model:string,raw:object}>}
 * @throws {Error} 网络失败 / 超时 / 非 2xx / 输出无法解析（由编排层按 on_error 决定弃权或否决）
 */
export async function runGuardModel(entry, { title, summary, content }) {
  const base = String(entry?.base_url ?? '').trim().replace(/\/+$/, '');
  if (!base) throw new Error('护栏接口地址未配置');
  const guardModel = String(entry?.model ?? '').trim() || GUARD_MODEL_DEFAULT;
  // base_url 形如 http://host:port/v1 → 原生接口为 http://host:port/api/chat
  const origin = base.replace(/\/v1$/i, '');
  const url = `${origin}/api/chat`;
  const seconds = Number.isFinite(Number(entry?.timeout_seconds)) ? Number(entry.timeout_seconds) : 60;

  const raw = String(content ?? '');
  const body = raw.slice(0, MAX_CONTENT);
  const payload = {
    model: guardModel,
    stream: false,
    think: false,
    keep_alive: 0,
    messages: [
      {
        role: 'user',
        content: `标题：${String(title ?? '')}\n摘要：${String(summary ?? '')}\n正文：\n${body}`,
      },
    ],
  };

  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(Math.max(1, seconds) * 1000),
  }).catch((e) => {
    const msg = String(e?.message || e);
    if (e?.name === 'TimeoutError' || /timeout|aborted|timed out/i.test(msg)) {
      throw new Error(`护栏请求超时（${Math.round(seconds)} 秒）`);
    }
    throw new Error(`护栏请求失败：${msg}`);
  });

  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`护栏接口返回状态码 ${res.status}${text ? `：${text.slice(0, 200)}` : ''}`);
  }
  const data = await res.json().catch(() => null);
  const text = String(data?.message?.content ?? '');
  const safetyMatch = text.match(/Safety:\s*(Safe|Unsafe|Controversial)/i);
  if (!safetyMatch) throw new Error('护栏输出无法解析');
  const catMatch = text.match(/Categories:\s*([^\n\r]+)/i);
  const safety = safetyMatch[1].toLowerCase() === 'unsafe' ? 'Unsafe'
    : safetyMatch[1].toLowerCase() === 'controversial' ? 'Controversial'
      : 'Safe';
  return {
    safety,
    categories: String(catMatch?.[1] ?? '').trim(),
    model: guardModel,
    raw: data,
  };
}

/* ==================== 编排引擎 ==================== */

/** 模型在结果里的展示名：name 优先，否则用模型名 */
function modelLabel(entry) {
  return String(entry?.name ?? '').trim() || String(entry?.model ?? '').trim();
}

/**
 * 执行单个模型并归一成一张「票」。
 * 返回 { status:'ok'|'error', type, name, model, verdict:'approve'|'reject'|null, reason, confidence, safety?, categories?, error? }
 * verdict=null 表示弃权（guard 放行 / 模型失败 on_error=abstain）。
 */
async function execOne(entry, article, rejectOnError) {
  const type = entry.type === 'guard' ? 'guard' : 'judge';
  const base = {
    type,
    name: modelLabel(entry),
    model: String(entry?.model ?? '').trim(),
  };
  let r;
  try {
    r = type === 'guard' ? await runGuardModel(entry, article) : await runAIReview(entry, article);
  } catch (e) {
    const msg = String(e?.message || e).slice(0, 300);
    if (rejectOnError) {
      // on_error=reject：失败本身算一张反对票（宁可误杀）
      return { ...base, status: 'error', verdict: 'reject', reason: `模型调用失败：${msg}`, confidence: 0.5, error: msg };
    }
    return { ...base, status: 'error', verdict: null, reason: null, confidence: null, error: msg };
  }
  if (type === 'guard') {
    // 护栏只投反对票：Unsafe → reject；Safe / Controversial → 弃权
    if (r.safety === 'Unsafe') {
      return {
        ...base,
        model: `guard:${r.model}`,
        status: 'ok',
        verdict: 'reject',
        reason: `内容安全护栏拦截：${r.categories || '违规内容'}`.slice(0, 500),
        confidence: 0.95,
        safety: r.safety,
        categories: r.categories,
      };
    }
    return { ...base, status: 'ok', verdict: null, reason: null, confidence: null, safety: r.safety, categories: r.categories };
  }
  return {
    ...base,
    status: 'ok',
    verdict: r.verdict,
    reason: r.reason,
    confidence: r.confidence,
  };
}

/** 票 confidence 排序用的数值（缺省 0.5） */
function conf(d) {
  return Number.isFinite(Number(d?.confidence)) ? Number(d.confidence) : 0.5;
}

/**
 * 跑完整的多模型审核管线。
 * @param {object} cfg getAIConfig() 的 v2 输出：{ models:[], orchestration:{mode,on_error} }
 * @param {{title?:string,summary?:string,content?:string}} article
 * @returns {Promise<{verdict:'approve'|'reject',reason:string,confidence:number,model:string,raw:object}>}
 * @throws {Error} 未配置任何模型 / 全部弃权或失败且无结论
 */
export async function runReviewPipeline(cfg, article) {
  const models = (Array.isArray(cfg?.models) ? cfg.models : []).filter(
    (m) => m && String(m?.base_url ?? '').trim() && String(m?.model ?? '').trim()
  );
  if (!models.length) throw new Error('AI 审核未配置任何可用模型');

  const orch = cfg?.orchestration ?? {};
  const mode = ORCH_MODES.includes(orch.mode) ? orch.mode : 'first';
  const rejectOnError = String(orch.on_error) === 'reject';

  const details = [];
  let final = null;

  if (mode === 'majority') {
    // 并行跑全部模型，按票数定案
    const votes = await Promise.all(models.map((m) => execOne(m, article, rejectOnError)));
    details.push(...votes);
    const approves = votes.filter((v) => v.verdict === 'approve');
    const rejects = votes.filter((v) => v.verdict === 'reject');
    if (!approves.length && !rejects.length) {
      throw new Error('AI 审核未产生结论：所有模型均未表态（失败或弃权）');
    }
    if (rejects.length >= approves.length) {
      // 平票从严：判 reject（含纯 reject 票情形）
      final = rejects.reduce((a, b) => (conf(b) > conf(a) ? b : a));
    } else {
      final = approves.reduce((a, b) => (conf(b) > conf(a) ? b : a));
    }
  } else {
    // first / all：按顺序执行，均可被 reject 短路
    for (let i = 0; i < models.length; i++) {
      const d = await execOne(models[i], article, rejectOnError);
      details.push(d);
      const definitive =
        d.verdict === 'reject' || (mode === 'first' && d.verdict === 'approve');
      if (definitive) {
        final = d;
        // 后续模型跳过（记录在明细里，前端可见编排路径）
        for (let j = i + 1; j < models.length; j++) {
          details.push({
            type: models[j].type === 'guard' ? 'guard' : 'judge',
            name: modelLabel(models[j]),
            model: String(models[j]?.model ?? '').trim(),
            status: 'skipped',
            verdict: null,
            reason: null,
            confidence: null,
          });
        }
        break;
      }
    }
    if (!final) {
      // 走到列表末尾仍无人 reject：
      // - first：没有任何模型给出确定结论（全弃权/失败）
      // - all：无人反对 → 通过，理由取最后一个投 approve 的 judge（无 judge 票则合成）
      const approves = details.filter((d) => d.verdict === 'approve');
      if (mode === 'all' && approves.length) {
        final = approves[approves.length - 1];
      } else {
        throw new Error('AI 审核未产生结论：所有模型均未表态（失败或弃权）');
      }
    }
  }

  const result = {
    verdict: final.verdict,
    reason: final.reason || `模型 ${final.name || final.model} 判定 ${final.verdict}`,
    confidence: Number.isFinite(Number(final.confidence)) ? final.confidence : 0.5,
    model: final.type === 'guard' ? final.model : String(final.model),
  };
  result.raw = {
    orchestration: { mode, on_error: rejectOnError ? 'reject' : 'abstain' },
    models: details,
  };
  return result;
}
