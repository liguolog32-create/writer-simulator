/* ============================================================
   短故事自动匹配：1–2 万字（用户口径）
   识别到短故事篇幅时，把番茄 2026-11 改编风向的硬约束注入画布，
   覆盖生成整本 / 章节写作 / 精修 / 续写 / 体检等所有走 canvases 的调用。
   注入只在发送时发生，不改写用户画布，也不落库。
   ============================================================ */

import {
  SHORT_STORY_TRENDS, type TrendTrack,
} from '../data/shortStoryTrends'

const MARK = '【短故事改编硬约束'

export interface ShortStoryMatch {
  source: 'marker' | 'canvas' | 'totalWords'
  track?: TrendTrack
  hint: string
}

/** 篇幅画布里的显式短故事信号。只认「短故事」或 1–2 万数值，不把泛称「短篇」算进来。 */
const CANVAS_RE = /短故事|1\s*[-–~至到]\s*2\s*万字|一\s*万\s*字|1\s*万\s*字|2\s*万\s*字|10000\s*字|20000\s*字|1[.,]?\s*[-–~]\s*2\s*万/

const TRACK_SIGNALS: Array<{ key: string; re: RegExp }> = [
  { key: 'duanju-nv', re: /继子|后妈|庶女|家庭情感|母亲.*婚事|女儿.*重生|娘.*棺|善意.*边界/ },
  { key: 'duanju-nan', re: /隐忍|摊牌|逆袭|遗嘱|学区房|豪车|财产|签字|十四年/ },
  { key: 'manju-nv', re: /保姆|荠菜|饺子|家务|饭菜|治愈|味道|愧疚/ },
  { key: 'manju-nan', re: /男团|娱乐圈|爱豆|关麦|弹幕|校花|收租|囤.*房|创业|出生.*200\d/ },
]

function matchTrack(canvases: Record<string, string>): TrendTrack | undefined {
  const text = Object.values(canvases || {}).join('\n')
  let best: { key: string; score: number } | null = null
  for (const s of TRACK_SIGNALS) {
    const score = (text.match(new RegExp(s.re.source, 'g')) || []).length
    if (score > 0 && (!best || score > best.score)) best = { key: s.key, score }
  }
  return best ? SHORT_STORY_TRENDS.find(t => t.key === best!.key) : undefined
}

export function detectShortStory(
  canvases: Record<string, string>,
  totalWords?: number,
): ShortStoryMatch | null {
  const all = Object.values(canvases || {}).join('\n')
  if (all.includes(MARK)) {
    return { source: 'marker', track: matchTrack(canvases), hint: '本请求已注入短故事约束（幂等跳过）' }
  }
  if (typeof totalWords === 'number' && totalWords >= 10000 && totalWords <= 20000) {
    return { source: 'totalWords', track: matchTrack(canvases), hint: `全书目标 ${totalWords} 字，命中 1–2 万字短故事` }
  }
  const lengthCanvas = canvases?.['篇幅'] || ''
  if (CANVAS_RE.test(lengthCanvas)) {
    return { source: 'canvas', track: matchTrack(canvases), hint: '篇幅画布标注短故事 / 1–2 万字' }
  }
  return null
}

/** 幂等注入：同一请求重复调用不会叠加第二份约束 */
export function withShortStoryRules(
  canvases: Record<string, string>,
  totalWords?: number,
): Record<string, string> {
  const match = detectShortStory(canvases, totalWords)
  if (!match) return canvases
  if (match.source === 'marker') return canvases // 已注入过，幂等返回

  const meta = match.track
    ? `自动匹配赛道：${match.track.media}${match.track.audience}「${match.track.genre}」×「${match.track.persona}」`
    : '未匹配到具体赛道，按通用短故事约束执行'

  const block = [
    `${MARK} · 1–2 万字（系统自动匹配，勿删除）】`,
    `匹配依据：${match.hint}；${meta}。`,
    '篇幅：1–2 万字短故事。每节必须推进主线或释放新信息，压缩与主线无关的枝节。',
    '开篇：导语级给出反常情境或反常选择，第一句就有「不该发生的事」，不先介绍世界观。',
    '中段：每次交锋改变双方处境并释放信息；部分疑问得到回应，同时引出进一步追问。禁止反复强调秘密却无实质进展。',
    '反转：关键真相留到临近结尾，但前文必须有可回收的细节；不临时追加设定完成翻盘。',
    '情绪：靠物件与行动承载，结尾用具体意象呼应开篇；不靠一句说理或和解完成落点。',
    '人设：每个标签都要有行为证据（经历 / 专业积累 / 现实限制），隐忍与成长要有过程。',
    match.track ? match.track.promptText : '',
  ].filter(Boolean).join('\n')

  return {
    ...canvases,
    '篇幅': `${canvases?.['篇幅'] || ''}\n\n${block}`,
  }
}
