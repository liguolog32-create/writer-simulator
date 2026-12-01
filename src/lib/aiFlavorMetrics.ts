/* ============================================================
   AI 味初筛：纯函数、零依赖、同步。
   只产出「可定位的证据 + 分位参考」，不判定作者身份，也不保证骗过检测器。
   基线来自拆文库 169 本长篇的采样文本（工具在拆文库 _pipeline 下）。
   ============================================================ */

export interface AiFlavorMetric {
  key: string
  label: string
  /** 每千字频次（句长 CV / MATTR 为原始值） */
  value: number
  unit: string
  evidence: string[]
  /** 弱信号：单独命中不算数，需与其它信号同现 */
  weak?: boolean
}

export interface AiFlavorResult {
  chars: number
  metrics: AiFlavorMetric[]
  /** 命中条目数（弱信号不计入） */
  hits: number
}

const SENT_END = /[。！？!?；;]+/
const HAN = /[\u4e00-\u9fa5]/g

function per1000(n: number, chars: number): number {
  return chars ? Math.round((n / chars) * 1000 * 100) / 100 : 0
}

function snippets(text: string, re: RegExp, limit = 3): string[] {
  const out: string[] = []
  const rx = new RegExp(re.source, re.flags.includes('g') ? re.flags : `${re.flags}g`)
  let m: RegExpExecArray | null
  while ((m = rx.exec(text)) !== null && out.length < limit) {
    const s = Math.max(0, m.index - 12)
    const e = Math.min(text.length, m.index + m[0].length + 12)
    out.push(text.slice(s, e).replace(/\s+/g, ' '))
    if (m[0].length === 0) rx.lastIndex++
  }
  return out
}

function count(text: string, re: RegExp): number {
  const rx = new RegExp(re.source, re.flags.includes('g') ? re.flags : `${re.flags}g`)
  return (text.match(rx) || []).length
}

/** 句长变异系数：越低节奏越均匀 */
function sentenceCV(text: string): number {
  const parts = text.split(SENT_END).map(s => s.trim()).filter(Boolean)
  if (parts.length < 2) return 0
  const lens = parts.map(s => (s.match(HAN) || []).length).filter(n => n > 0)
  if (lens.length < 2) return 0
  const mean = lens.reduce((a, b) => a + b, 0) / lens.length
  if (!mean) return 0
  const variance = lens.reduce((a, b) => a + (b - mean) ** 2, 0) / lens.length
  return Math.round(Math.sqrt(variance) / mean * 1000) / 1000
}

/** 移动平均字种比（窗口 1000 汉字）：比全篇 TTR 更不容易被篇幅骗到 */
function mattr(text: string, window = 1000): number {
  const han = text.match(HAN) || []
  if (han.length < window) {
    const set = new Set(han)
    return han.length ? Math.round(set.size / han.length * 1000) / 1000 : 0
  }
  const step = Math.max(100, Math.floor(window / 10))
  let total = 0
  let samples = 0
  for (let i = 0; i + window <= han.length; i += step) {
    total += new Set(han.slice(i, i + window)).size / window
    samples++
  }
  return samples ? Math.round(total / samples * 1000) / 1000 : 0
}

const RULES: Array<{
  key: string
  label: string
  unit: string
  weak?: boolean
  re: RegExp
  raw?: boolean
}> = [
  {
    key: 'fakeContrast', label: '假对比「不是 A，而是 B」', unit: '/千字',
    re: /不是[^。！？\n]{1,40}?而是|不只是[^。！？\n]{1,40}?而是|并非[^。！？\n]{1,40}?而是/g,
  },
  {
    key: 'conclusionColon', label: '结论提示冒号', unit: '/千字',
    re: /(?:核心是|本质是|关键在于|残酷的现实是|真正的问题是|重要的是|这意味着|归根结底)[：:]/g,
  },
  {
    key: 'triad', label: '强凑三段式 / 排比枚举', unit: '/千字',
    re: /[\u4e00-\u9fa5]{1,6}、[\u4e00-\u9fa5]{1,6}、[\u4e00-\u9fa5]{1,6}|首先[^。！？\n]{1,40}其次[^。！？\n]{1,40}(?:再次|最后|总之)/g,
  },
  {
    key: 'enumPunct', label: '顿号 / 分号密度', unit: '/千字',
    re: /[、；]/g,
  },
  {
    key: 'jargon', label: '套话与空泛词', unit: '/千字',
    re: /赋能|闭环|抓手|首先|其次|再次|总之|综上所述|值得注意的是|不难发现|在当今|至关重要|彰显|诠释|开创性地|标志着/g,
  },
  {
    key: 'intensifier', label: '高强度副词', unit: '/千字',
    re: /极其|极为|非常|十分|彻底|深刻|高度|全面|精准|真正地/g,
  },
  {
    key: 'smoothBridge', label: '过度顺滑的段间衔接', unit: '/千字',
    re: /这也解释了|从这个角度看|换句话说|事实上|显然|可以说|更进一步说/g,
  },
  {
    key: 'dash', label: '破折号（模型指纹·弱信号）', unit: '/千字', weak: true,
    re: /——|—/g,
  },
  {
    key: 'curlyQuote', label: '弯引号（模型指纹·弱信号）', unit: '/千字', weak: true,
    re: /[“”]/g,
  },
]

export function measureAiFlavor(text: string): AiFlavorResult {
  const body = (text || '').replace(/\r/g, '')
  const chars = (body.match(HAN) || []).length
  const metrics: AiFlavorMetric[] = RULES.map(r => {
    const n = count(body, r.re)
    return {
      key: r.key,
      label: r.label,
      value: per1000(n, chars),
      unit: r.unit,
      evidence: snippets(body, r.re),
      weak: r.weak,
    }
  })

  const cv = sentenceCV(body)
  const ttr = mattr(body)
  metrics.push({
    key: 'sentenceCV', label: '句长变异系数（过低＝节奏均匀）', unit: '',
    value: cv, evidence: [], weak: true,
  })
  metrics.push({
    key: 'mattr', label: '移动平均字种比（过高＝不敢重复词）', unit: '',
    value: ttr, evidence: [], weak: true,
  })

  const hits = metrics.filter(m => !m.weak && m.value > 0).length
  return { chars, metrics, hits }
}

/** 供 UI 直接渲染的等级：分位带来自人类基线，weak 信号单独标注 */
export function flavorBand(value: number, p10: number, p50: number, p90: number): 'low' | 'normal' | 'high' | 'veryHigh' {
  if (value <= p10) return 'low'
  if (value <= p50) return 'normal'
  if (value <= p90) return 'high'
  return 'veryHigh'
}
