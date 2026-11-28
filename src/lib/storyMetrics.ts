/* ============================================================
   故事文本实测 · 口径对齐拆文库 169 本（详见拆文库/_pipeline/README.md）
   - 段落：网文 TXT 为单换行分段；带空行的稿件按空行分段。
     （此前 writingTraining.ts 用 /\n{2,}/ 切段，会把单换行正文整章当成一段）
   - 对白占比 = 引号内字数 ÷ 正文字符数 × 100
   - 单句成段 = 段内除末尾外无句末标点的段落占比
   - 首冲突字位 = 累计字符数到首个冲突触发词位置，-1 表示未检出
   - 激标密度 =（！+？）÷ 正文字符数 × 1000
   分位只表示「在本批样本中的位置」，不等于好坏；首冲突越靠前越快。
   ============================================================ */

import baselineJson from '../data/storyBaseline.json'

export interface BaselineMetric {
  label: string
  unit: string
  definition: string
  n: number
  min: number
  max: number
  p10: number
  p25: number
  p50: number
  p75: number
  p90: number
}

export interface StoryBaseline {
  version: string
  source: string
  note: string
  bands: Record<string, string>
  books: number
  metrics: Record<string, BaselineMetric>
  byGenre: Record<string, { n: number; metrics: Record<string, BaselineMetric> }>
}

export const storyBaseline = baselineJson as StoryBaseline

const SENT_END = /[。！？…]/
const DLG_Q = /[“"「]([^”"」]{2,400})[”"」]/g
const CONFLICT = /开除|退婚|离婚|分手|死|杀|滚|打|骂|抢|撞|逼|威胁|辞职|破产|出轨|误会|羞辱|嘲|讥|讽刺|绝交|断绝|恨|报应|凭什么|不可能|拒绝|不同意|骗|背叛|扶弟|偏心|赶出|休|贬/

/** 兼容单换行分段（网文 TXT）与空行分段（编辑器导出） */
export function splitParagraphs(text: string): string[] {
  const clean = text || ''
  const blankBreaks = (clean.match(/\n[ \t]*\n/g) || []).length
  const sep = blankBreaks >= 2 ? /\n[ \t]*\n+/ : /\n+/
  return clean
    .split(sep)
    .map(p => p.replace(/\u3000/g, ' ').trim())
    .filter(Boolean)
}

const median = (nums: number[]): number => {
  if (!nums.length) return 0
  const v = [...nums].sort((a, b) => a - b)
  const mid = Math.floor(v.length / 2)
  return v.length % 2 ? v[mid] : Math.round((v[mid - 1] + v[mid]) / 2)
}

const round1 = (n: number) => Math.round(n * 10) / 10

export interface StoryMetrics {
  chars: number
  paragraphCount: number
  dlg: number
  single: number
  le50: number
  paraLen: number
  chapLen: number
  c1Len: number
  c1FirstPara: number
  c1Conflict: number
  c1Punct: number
}

export function measureStoryText(text: string): StoryMetrics {
  const paras = splitParagraphs(text)
  const lens = paras.map(p => p.length)
  const total = lens.reduce((a, b) => a + b, 0)
  if (!total) {
    return { chars: 0, paragraphCount: 0, dlg: 0, single: 0, le50: 0, paraLen: 0,
      chapLen: 0, c1Len: 0, c1FirstPara: 0, c1Conflict: -1, c1Punct: 0 }
  }

  let dlgChars = 0
  for (const m of text.matchAll(DLG_Q)) dlgChars += m[1].length

  let single = 0
  for (const p of paras) {
    const inner = p.replace(/[。！？…]+$/, '')
    if (!SENT_END.test(inner)) single += 1
  }

  // 首段/首冲突按拆书管线口径剔除章头行；其余指标仍含章头行
  const bodyParas = paras.length && /^第\d+章/.test(paras[0]) ? paras.slice(1) : paras
  let acc = 0
  let conflict = -1
  for (const p of bodyParas) {
    const idx = p.search(CONFLICT)
    if (idx >= 0) { conflict = acc + idx; break }
    acc += p.length
  }

  const punct = (text.match(/[！？]/g) || []).length

  return {
    chars: total,
    paragraphCount: paras.length,
    dlg: round1(dlgChars / total * 100),
    single: round1(single / paras.length * 100),
    le50: round1(lens.filter(l => l <= 50).length / paras.length * 100),
    paraLen: median(lens),
    chapLen: total,
    c1Len: total,
    c1FirstPara: bodyParas[0]?.length || 0,
    c1Conflict: conflict,
    c1Punct: round1(punct / total * 1000),
  }
}

export type Band = '绿区' | '黄区' | '红区'

/** 分位带只描述「常见程度」，不是好坏判定 */
export function bandOf(value: number, m: BaselineMetric): Band {
  if (value < m.p10 || value > m.p90) return '红区'
  if (value < m.p25 || value > m.p75) return '黄区'
  return '绿区'
}

/** 在 p10/p25/p50/p75/p90 锚点上线性插值，给出粗略百分位 */
export function approxPercentile(value: number, m: BaselineMetric): number {
  const anchors: Array<[number, number]> = [
    [m.min, 0], [m.p10, 10], [m.p25, 25], [m.p50, 50],
    [m.p75, 75], [m.p90, 90], [m.max, 100],
  ]
  if (value <= anchors[0][0]) return 0
  for (let i = 1; i < anchors.length; i++) {
    const [hiVal, hiPct] = anchors[i]
    const [loVal, loPct] = anchors[i - 1]
    if (value <= hiVal) {
      if (hiVal === loVal) return hiPct
      return Math.round(loPct + (value - loVal) / (hiVal - loVal) * (hiPct - loPct))
    }
  }
  return 100
}

/* 七型章末钩子：S 悬念 / C 危机 / V 反转揭示 / I 新信息 / D 宣言 / E 情绪落点 / T 转场 */
export type HookType = 'S' | 'C' | 'V' | 'I' | 'D' | 'E' | 'T'
export const HOOK_NAMES: Record<HookType, string> = {
  S: '悬念', C: '危机', V: '反转揭示', I: '新信息', D: '宣言', E: '情绪落点', T: '转场',
}
export const HOOK_TYPES = Object.keys(HOOK_NAMES) as HookType[]
export interface HookRow { id: string; chapter: number; type: HookType; level: 1 | 2 | 3 }
export interface HookStats {
  anyRate: number
  strongRate: number
  counts: Record<HookType, number>
  curve: number[]
  sag: boolean
  enough: boolean
}
export const emptyHook = (): HookRow => ({
  id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
  chapter: 1, type: 'S', level: 2,
})

/** 七型钩子密度 + 十等分曲线；样本 <12 处或覆盖 <5 区间时不做中段塌判定 */
export function analyzeHooks(rows: HookRow[], totalChapters: number): HookStats {
  const counts = Object.fromEntries(HOOK_TYPES.map(t => [t, 0])) as Record<HookType, number>
  for (const h of rows) counts[h.type] += 1
  const buckets: number[][] = Array.from({ length: 10 }, () => [])
  for (const h of rows) {
    const i = totalChapters > 0
      ? Math.min(9, Math.max(0, Math.floor((h.chapter - 1) / totalChapters * 10)))
      : 0
    buckets[i].push(h.level)
  }
  const curve = buckets.map(b => b.length ? Math.round(b.reduce((a, c) => a + c, 0) / b.length * 100) / 100 : 0)
  const filled = curve.filter(v => v > 0).length
  const enough = rows.length >= 12 && filled >= 5
  const head = (curve[0] + curve[1] + curve[2]) / 3
  const mid = (curve[4] + curve[5]) / 2
  const tail = (curve[7] + curve[8] + curve[9]) / 3
  const sag = enough && Math.min(head, tail) - mid >= 0.4
  const denom = Math.max(1, totalChapters)
  return {
    anyRate: Math.round(rows.filter(h => h.level >= 2).length / denom * 1000) / 10,
    strongRate: Math.round(rows.filter(h => h.level === 3).length / denom * 1000) / 10,
    counts, curve, sag, enough,
  }
}

export const R0_METRIC_KEYS = ['chapLen', 'paraLen', 'le50', 'single', 'dlg', 'c1Punct'] as const
export const OPENING_METRIC_KEYS = ['c1Len', 'c1FirstPara', 'c1Conflict'] as const
