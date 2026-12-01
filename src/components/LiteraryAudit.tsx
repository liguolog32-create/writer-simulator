import { useMemo, useState } from 'react'
import { useApp } from '../store/AppContext'
import {
  measureStoryText, storyBaseline, bandOf, approxPercentile,
  analyzeHooks, emptyHook, HOOK_NAMES, HOOK_TYPES,
  R0_METRIC_KEYS, OPENING_METRIC_KEYS,
  type StoryMetrics, type Band, type HookRow, type HookType,
} from '../lib/storyMetrics'
import {
  measureAiFlavor, flavorBand, type AiFlavorResult,
} from '../lib/aiFlavorMetrics'
import aiFlavorBaseline from '../data/aiFlavorBaseline.json'

/* ============================================================
   文学审读 · 评判流程模板 v1.1
   源自《后台（全本）》575 页全书审读沉淀；v1.1 用 169 本拆书语料重校
   R2 / R3 检查项，并新增 RH/TR/EM 文学机制卡 + 可替换/不可照搬双栏。

   口径提醒：R0 的绝对阈值来自单本《后台》（对白 52.8%、短段 91%），
   在 169 本女频长篇里对白≥45% 命中 0/169、单句成段≥80% 命中 1/169。
   因此 R0 现只作参考，不得据此直接判负；文学判断以机制卡 + 证据为准。
   本组件自带样式，不依赖全局 CSS 改动。
   ============================================================ */

type StageKey = 'r0' | 'r1' | 'r2' | 'r3' | 'other'
type Level = '阻断' | '重大' | '一般'
type Verdict = '通过' | '有条件通过' | '不通过'

const FLOW_STEPS: Array<{ no: string; name: string; sub: string; desc: string; color: string }> = [
  {
    no: '01',
    name: '版本与阅读契约',
    sub: '先说清「评的是哪一版」',
    desc: '版本来源 · 字数范围 · 完结状态 · 体裁预期 · 判定口径',
    color: '#b3a8f5',
  },
  {
    no: '01B',
    name: '开篇体检（黄金三章）',
    sub: '读者会不会留下',
    desc: '首章字数 · 首段字数 · 首冲突字位 · 激标密度 · 四类开篇范式与风险',
    color: '#c6a6f0',
  },
  {
    no: '02',
    name: 'R0 叙事构成与节奏',
    sub: '文本长什么样',
    desc: '对白占比 · 段落结构 · 场景实感 · 动作密度 · 推进率 · 节奏变化',
    color: '#f0a3c8',
  },
  {
    no: '03',
    name: 'R1 因果与结构',
    sub: '故事能不能立住',
    desc: '目标 → 压力 → 选择 → 代价 → 后果；时间线 / 履历 / 账目 / 伏笔',
    color: '#f09595',
  },
  {
    no: '04',
    name: 'R2 读者体验与钩子密度',
    sub: '读者会不会往下读',
    desc: '七型钩子登记 · 密度与配比 · 十等分曲线 · 中段塌检测 · 情绪兑现',
    color: '#8ab4f8',
  },
  {
    no: '05',
    name: 'R3 表达诊断',
    sub: '文字会不会劝退',
    desc: '声纹塌缩 · 重复问答 · 格言化对白 · 解释旁白 · 意象系统',
    color: '#5dcaa5',
  },
  {
    no: '06',
    name: '综合判定与修订顺序',
    sub: '给结论，不给空话',
    desc: '分位依据 · 通过 / 有条件通过 / 不通过 · 文学长板 · 保护原稿双栏',
    color: '#e8c878',
  },
]

const CHECK_GROUPS: Array<{ key: StageKey; title: string; hint: string; items: string[] }> = [
  {
    key: 'r0',
    title: 'R0 · 叙事构成与节奏',
    hint: '先测「文本长什么样」——这是小说还是对话速记。第 1–2 项可脚本量化，其余回到原文读。',
    items: [
      '对白占比：对白字数 ÷ 总字数。<45% 偏叙述，45–60% 均衡，>60% 只剩对话在动',
      '短段占比：≤25 字段落 ÷ 总段落。>85% 意味着全书没有长段落，读感像聊天记录',
      '连续短段串：连续 5 段以上全是单行对白 / 单句，是流水账高发区，需用动作 / 场景 / 心理打断',
      '场景实感：每章至少一处「空间-时间-感官」落点（房间什么样、几点、什么味道）',
      '动作密度：人物不能只「说」，还要有「做」（起身、停顿、转头、摸东西）',
      '事件推进率：每章结尾人物处境 / 关系 / 目标有不可逆变化；没有的是「过场章」',
      '节奏变化：长段与短段交替出现；连续快节奏后有没有「慢下来」的章',
    ],
  },
  {
    key: 'r1',
    title: 'R1 · 因果与结构',
    hint: '逐章追问「谁要什么、谁在拦、选了什么、付了什么代价」，再做全书账目复核。',
    items: [
      '每章是否能回答：人物目标 / 外部压力 / 关键选择 / 代价 / 后果',
      '时间线：季节、时长、日期、事件先后是否自洽（含关键行动的时间锚点）',
      '人物履历：职业经历、婚姻状态、家庭关系在全书是否前后一致',
      '财务与经营账目：金额、比例、对赌条款、债务、销量是否唯一且可追溯',
      '伏笔兑现：关键道具是否埋得下、收得回，不在后文被悄悄重置',
      '场景因果：危机是否由前文行为引出，而非作者强行安排',
    ],
  },
  {
    key: 'r2',
    title: 'R2 · 读者体验与情绪机制',
    hint: '按 TR/RH 字段逐章追问，不替作者辩护。钩子看密度与类型配比，不要求「每章都有」。',
    items: [
      '续读点（RH）：铺垫层 → 释放层 → 反应层 → 衔接层/新钩子，四层是否闭环；强度有没有递进',
      '目标读者情绪（TR）：能否一句话说清这一章要给哪种情绪（心疼/优越感/暖/无力）；说不清就是过场章',
      '触发 → 爆发 → 余波：三段是否齐全；余波有没有被解释旁白吃掉',
      '最强情绪处的字数：是不是反而最少（一次动作、一句对白）；补写解释会削弱余味',
      '复现提示：这个情绪机制能否换物件/换场景复现，还是只能靠同一桥段反复',
      '同构危机检测：连续三章危机是否用同一方式解决；中段有没有纯积累期（章名连续同类）',
      '钩子密度：169 本有推进钩子中位 38.4%、最高 67.2%。用密度 + 七型配比判断，不用「每章必有」',
    ],
  },
  {
    key: 'r3',
    title: 'R3 · 表达与笔法',
    hint: '先给正面目标，再挑毛病。169 本中位：段长 32 字、单句成段 44.4%、激标 5.8‰、对白 21.2%。',
    items: [
      '正面目标：每章至少一处「空间—时间—感官」落点（房间什么样、几点、什么气味）',
      '段落节奏：段长中位 32 字＝两三短句成段；不必强行一句一空行（本批单句成段中位仅 44.4%）',
      '情绪由物件与动作承担：删掉叙述者的解释后，读者仍能看出人物在想什么',
      '声纹盲辨：抹掉人名后，主要人物对白仍能分清是谁说的；不存在互换也成立的「通用腔」',
      '意象收束：核心物件在结尾是否回收；中途有没有被悄悄替换',
      '激标克制：！+？中位 5.8/千字，情绪靠细节与留白而非标点堆砌',
      '对白占比：本批中位 21.2%（20–28% 安全区）。别拿《后台》单本的 45% 阈值套女频长篇',
      '重复句式：以「为什么 / 嗯 / 我知道 / 没有说话 / 看了很久」起句的模板频率',
    ],
  },
]

const LEVEL_ORDER: Level[] = ['阻断', '重大', '一般']

/** 文学机制卡：字段直接对齐拆书语料的 RH / TR / EM，编号为书内编号，不跨书唯一 */
type MechLayer = 'RH' | 'TR' | 'EM'
interface Mechanism {
  id: string
  layer: MechLayer
  name: string
  place: string
  chain: string
  replaceable: string
  locked: string
  evidence: string
}

const mechFieldLabel = (layer: MechLayer) =>
  layer === 'RH' ? '循环链（铺垫→释放→反应→新钩子）'
    : layer === 'TR' ? '情绪链（触发→爆发→余波）'
      : '情绪链（读者想看什么→戏剧单元）'

const OPENING_PATTERNS = [
  { key: '交易开局', desc: '反常生意开局，动机在讨价还价里显形', risk: '主角动机须功利明确' },
  { key: '悲恸开局', desc: '先给最重情绪，再给时间/身份反转', risk: '重生类适用，忌情绪无落点' },
  { key: '处境开局', desc: '日常场景里长出反常，慢开篇是投资', risk: '日常场景本身要有趣' },
  { key: '长章爆点', desc: '超长首章铺满，爆点压到最后一行', risk: '完读率风险极高，不宜当通用范式' },
  { key: '未分类', desc: '尚未判断', risk: '' },
] as const
type OpeningPattern = typeof OPENING_PATTERNS[number]['key']

const emptyMechanism = (): Mechanism => ({
  id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
  layer: 'EM',
  name: '',
  place: '',
  chain: '',
  replaceable: '',
  locked: '',
  evidence: '',
})

interface Issue {
  id: string
  stage: StageKey
  level: Level
  place: string
  problem: string
  evidence: string
  fix: string
}

const emptyIssue = (): Issue => ({
  id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
  stage: 'r1',
  level: '重大',
  place: '',
  problem: '',
  evidence: '',
  fix: '',
})

const SAMPLE: {
  work: string
  version: string
  contract: string
  r0: string
  openingPattern: OpeningPattern
  openingNote: string
  r1: string
  r2: string
  r3: string
  hookTotal: number
  hooks: HookRow[]
  issues: Issue[]
  mechanisms: Mechanism[]
  verdict: Verdict
  verdictRationale: string
  strength: string
  protectReplaceable: string
  protectLocked: string
  priority: string
} = {
  work: '后台（全本）',
  version: '全本四卷 100 章 · PDF 575 页 · 含后记（终审稿）',
  contract:
    '体裁：直播电商行业现实主义 + 婚姻伦理。判定口径：全书级连续性与账目硬伤为零方可通过；仅作文本编辑判断，不涉及出版/市场价值。',
  r0:
    '实测：对白占比 52.8%（卷一 49.7% → 卷四 61.1%，越往后越靠对话推进）；短段（≤25 字）占比 91.0%，全书平均段长 11.7 字，每章约 182 段。诊断：问题不在「对话太多」（52.8% 在网文里属正常区间），而在「段落碎」——几乎没有长段落承载场景与动作，读感像聊天记录。修法不是删对话，而是把连续短段串合并、在长段落里补回空间 / 时间 / 物件与身体动作。',
  openingPattern: '处境开局' as OpeningPattern,
  openingNote: '机房夜里的异常信号从日常工作里长出来，属处境开局；反常本身有趣，成立。风险不在开篇，在首章篇幅超过本批 p75。',
  r1:
    '主线「起号—登顶—退位—结账」完整，人物目标与代价链清楚。终审不通过的根因是全书级连续性：补量时间与总量冲突、江野履历重置、离婚状态冲突、对赌与和解金额（2000 万 / 2400 万）冲突、核心经营数字冲突、监控与电梯细节矛盾。',
  r2:
    '开篇机房与首次补量是强续读点；女儿的画、听证会「不后悔做，后悔留了记录」是情绪兑现点。中后段多次危机同构复现，读者会跳读；解释性旁白提前说破动机，削弱结尾余味。',
  hookTotal: 100,
  hooks: [
    { id: 'h0', chapter: 1, type: 'I', level: 3 },
    { id: 'h1', chapter: 6, type: 'C', level: 3 },
    { id: 'h2', chapter: 28, type: 'S', level: 2 },
    { id: 'h3', chapter: 52, type: 'E', level: 3 },
    { id: 'h4', chapter: 74, type: 'V', level: 2 },
    { id: 'h5', chapter: 92, type: 'E', level: 3 },
  ] as HookRow[],
  r3:
    '高度模板化：抽样统计「没有说话」约 234 处、「嗯。」约 466 处、「我知道。」约 201 处、「为什么」起句约 207 处、「看了很久」约 57 处。主要人物声纹互相置换仍成立，需做声纹精修。',
  issues: [
    {
      id: 's0',
      stage: 'r0',
      level: '重大',
      place: '全书，卷四最集中',
      problem: '段落碎、无长段落承载场景与动作，读感像对话速记',
      evidence: '短段（≤25 字）占比 91.0%，平均段长 11.7 字，每章约 182 段；卷四对白占比 61.1%',
      fix: '把连续 5 段以上的单行对白合并、穿插身体动作与环境落点；为每章补一处「空间-时间-感官」场景锚点',
    },
    {
      id: 's1',
      stage: 'r1',
      level: '阻断',
      place: '全书 · 补量相关章节',
      problem: '补量发生时间与累计总量互相冲突',
      evidence: '同一指标在不同卷出现两套时间锚点与总量口径',
      fix: '建立唯一时间线表与口径表，全文按表回改',
    },
    {
      id: 's2',
      stage: 'r1',
      level: '阻断',
      place: '江野出场章节',
      problem: '人物履历被重置',
      evidence: '前后卷对同一人物职业经历叙述不一致',
      fix: '建唯一人物年表，锁定后不再改动',
    },
    {
      id: 's3',
      stage: 'r1',
      level: '阻断',
      place: '婚姻线',
      problem: '离婚状态冲突',
      evidence: '同一时间段既写已离婚又写未离婚',
      fix: '建关系状态表，标出生效时间点',
    },
    {
      id: 's4',
      stage: 'r1',
      level: '重大',
      place: '对赌 / 和解段落',
      problem: '金额 2000 万与 2400 万冲突',
      evidence: '同一笔款项在不同章节用两个数字',
      fix: '建财务总账，金额、比例、条款唯一化',
    },
    {
      id: 's5',
      stage: 'r3',
      level: '重大',
      place: '全书对白',
      problem: '极简问答与解释旁白高频重复',
      evidence: '「嗯」「我知道」「没有说话」等句式数百处',
      fix: '按人物重写声纹卡，删解释旁白，保留必要停顿',
    },
  ],
  mechanisms: [
    {
      id: 'm0', layer: 'TR', name: '听证中的「不后悔做，后悔留了记录」',
      place: '听证会',
      chain: '对质加压 → 「不后悔做，后悔留了记录」 → 余波待回到原文补（不要把结论解释出来）',
      replaceable: '对质场合、追问者身份、被追问的具体事项',
      locked: '这句台词的措辞与它出现的位置（全书的情绪兑现点）',
      evidence: '📖 全书审读示例',
    },
    {
      id: 'm1', layer: 'EM', name: 'U 盘白痕 / 手部意象 → 结尾露脸',
      place: '开篇至结尾',
      chain: '物件反复出现 → 读者形成隐性预期 → 结尾「三十公分」露脸收束 → 前后台换位',
      replaceable: '道具载体（U盘→其他物证）、露脸的距离数值、出现频次',
      locked: '「三十公分」这个具体数字、白痕与手部的绑定关系、前后台换位结构',
      evidence: '📖 全书审读示例',
    },
  ],
  verdict: '不通过' as Verdict,
  verdictRationale: '分位依据：R0 对白 52.8% 远超本批 p90（31.0%），短段 91.0% 亦属罕见——属题材差异，作黄区提示而非判负。决定结论的是 R1 的 3 项阻断级全书连续性硬伤，按规则直接「不通过」。',
  strength: '把物件（U 盘白痕 / 手）与人物处境绑定，在结尾用一次露脸同时完成兑现与换位——这是全书最不可复制的一处。',
  protectReplaceable:
    '危机实现方式、场景细节、对话措辞、章节切分、道具载体与出现频次——这些可以改；改动前先确认不破坏上方机制卡的「情绪链」。',
  protectLocked:
    '开篇机房；首次补量；听证中「不后悔做，后悔留了记录」；女儿的画；结尾「三十公分」露脸与前后台换位；U 盘白痕与手部意象。以上场景只做连续性对齐，不重写。',
  priority:
    'P0 建唯一年表 / 时间线 / 关系状态表 / 财务总账 / 场景道具表 → P1 合并重复危机、清理解释旁白 → P2 声纹精修与结尾余味回收。',
}

function stageLabel(k: StageKey) {
  return k === 'r0'
    ? 'R0 叙事构成'
    : k === 'r1'
      ? 'R1 因果结构'
      : k === 'r2'
        ? 'R2 读者体验'
        : k === 'r3'
          ? 'R3 表达诊断'
          : '其他'
}

export function LiteraryAudit() {
  const { state } = useApp()
  /** 账号作品库：审读对象优先从这里选，避免手输书名和实际作品对不上 */
  const books = state.library ?? []
  const [work, setWork] = useState('')
  const [version, setVersion] = useState('')
  const [contract, setContract] = useState('')
  const [checks, setChecks] = useState<Record<string, boolean>>({})
  const [r0, setR0] = useState('')
  const [openingPattern, setOpeningPattern] = useState<OpeningPattern>('未分类')
  const [openingNote, setOpeningNote] = useState('')
  const [hookTotal, setHookTotal] = useState(0)
  const [hooks, setHooks] = useState<HookRow[]>([])
  const [sampleText, setSampleText] = useState('')
  const [measured, setMeasured] = useState<StoryMetrics | null>(null)
  const [measureNote, setMeasureNote] = useState('')
  const [aiMeasured, setAiMeasured] = useState<AiFlavorResult | null>(null)
  const [aiNote, setAiNote] = useState('')
  const [genrePick, setGenrePick] = useState('all')
  const [r1, setR1] = useState('')
  const [r2, setR2] = useState('')
  const [r3, setR3] = useState('')
  const [issues, setIssues] = useState<Issue[]>([])
  const [mechanisms, setMechanisms] = useState<Mechanism[]>([])
  const [verdict, setVerdict] = useState<Verdict>('不通过')
  const [verdictRationale, setVerdictRationale] = useState('')
  const [strength, setStrength] = useState('')
  const [protectReplaceable, setProtectReplaceable] = useState('')
  const [protectLocked, setProtectLocked] = useState('')
  const [priority, setPriority] = useState('')
  const [report, setReport] = useState('')
  const [copied, setCopied] = useState(false)

  const checkedCount = useMemo(
    () => Object.values(checks).filter(Boolean).length,
    [checks],
  )
  const totalChecks = CHECK_GROUPS.reduce((n, g) => n + g.items.length, 0)

  const toggle = (k: string) => setChecks(prev => ({ ...prev, [k]: !prev[k] }))

  /** 从作品库选一本：自动带出书名，并按书的实际章数/字数把「版本范围」填好 */
  const pickBook = (id: string) => {
    const b = books.find(x => x.id === id)
    if (!b) return
    setWork(b.title)
    const chapters = b.outline?.length || b.stats?.chapters || 0
    const words = b.stats?.totalWords || 0
    const written = Object.keys(b.chapterWritings ?? {}).length
    const seg: string[] = []
    if (chapters) seg.push(`共 ${chapters} 章`)
    if (words) seg.push(`约 ${(words / 10000).toFixed(1)} 万字`)
    if (written) seg.push(`已写正文 ${written} 章`)
    if (seg.length) setVersion(seg.join(' · '))
    setReport('')
  }

  const loadSample = () => {
    setWork(SAMPLE.work)
    setVersion(SAMPLE.version)
    setContract(SAMPLE.contract)
    setR0(SAMPLE.r0)
    setOpeningPattern(SAMPLE.openingPattern)
    setOpeningNote(SAMPLE.openingNote)
    setR1(SAMPLE.r1)
    setR2(SAMPLE.r2)
    setR3(SAMPLE.r3)
    setHookTotal(SAMPLE.hookTotal)
    setHooks(SAMPLE.hooks.map(h => ({ ...h })))
    setIssues(SAMPLE.issues.map(i => ({ ...i })))
    setMechanisms(SAMPLE.mechanisms.map(m => ({ ...m })))
    setVerdict(SAMPLE.verdict)
    setVerdictRationale(SAMPLE.verdictRationale)
    setStrength(SAMPLE.strength)
    setProtectReplaceable(SAMPLE.protectReplaceable)
    setProtectLocked(SAMPLE.protectLocked)
    setPriority(SAMPLE.priority)
    setChecks({})
    setReport('')
  }

  const clearAll = () => {
    setWork('')
    setVersion('')
    setContract('')
    setChecks({})
    setR0('')
    setOpeningPattern('未分类')
    setOpeningNote('')
    setR1('')
    setR2('')
    setR3('')
    setHookTotal(0)
    setHooks([])
    setIssues([])
    setMechanisms([])
    setVerdict('不通过')
    setVerdictRationale('')
    setStrength('')
    setProtectReplaceable('')
    setProtectLocked('')
    setPriority('')
    setReport('')
  }

  const updateIssue = (id: string, patch: Partial<Issue>) =>
    setIssues(prev => prev.map(i => (i.id === id ? { ...i, ...patch } : i)))

  const updateMechanism = (id: string, patch: Partial<Mechanism>) =>
    setMechanisms(prev => prev.map(m => (m.id === id ? { ...m, ...patch } : m)))

  const pickedBaseline = genrePick !== 'all' && storyBaseline.byGenre[genrePick]
    ? storyBaseline.byGenre[genrePick].metrics
    : storyBaseline.metrics

  const runMeasure = () => {
    if (!sampleText.trim()) {
      setMeasureNote('请先粘贴一段正文再实测。')
      return
    }
    const m = measureStoryText(sampleText)
    setMeasured(m)
    setMeasureNote(
      m.paragraphCount < 3
        ? `只识别到 ${m.paragraphCount} 段（共 ${m.chars} 字）。网文按单换行分段；若你粘贴的是硬换行排版，请改贴原文。`
        : `已实测 ${m.chars} 字 / ${m.paragraphCount} 段。单章对全书基线只作粗参考。`,
    )
  }

  /** AI 味初筛：只用同一段样本跑纯函数，命中证据留在本地，不判定作者身份 */
  const runAiFlavor = () => {
    if (!sampleText.trim()) {
      setAiNote('请先粘贴正文再初筛。')
      return
    }
    const r = measureAiFlavor(sampleText)
    setAiMeasured(r)
    setAiNote(
      r.chars < 500
        ? `只统计到 ${r.chars} 个汉字，样本太短，分位只作参考。`
        : `已扫描 ${r.chars} 字，强信号命中 ${r.hits} 项；弱信号（指纹类）不单独判读。`,
    )
  }

  const bandColor = (b: Band) =>
    b === '绿区' ? '#5dcaa5' : b === '黄区' ? '#e8c878' : '#f09595'

  const measureRows = (keys: readonly (keyof StoryMetrics)[]) => keys.map(key => {
    const meta = pickedBaseline[key as string]
    const value = measured ? measured[key] : 0
    return { key, meta, value, band: meta ? bandOf(value, meta) : '红区' as Band }
  }).filter(r => r.meta && measured)

  const hookStats = useMemo(() => analyzeHooks(hooks, hookTotal), [hooks, hookTotal])
  const updateHook = (id: string, patch: Partial<HookRow>) =>
    setHooks(prev => prev.map(h => (h.id === id ? { ...h, ...patch } : h)))

  /** 分位制判定建议：R1 阻断优先；其余按实测分位带与问题分级给建议，不替代人工结论 */
  const suggestVerdict = () => {
    const rows = measureRows([...R0_METRIC_KEYS, ...OPENING_METRIC_KEYS])
    const red = rows.filter(r => r.band === '红区')
    const yellow = rows.filter(r => r.band === '黄区')
    const blocks = issues.filter(i => i.level === '阻断').length
    const majors = issues.filter(i => i.level === '重大').length
    const hookRows = hooks.length && hookTotal > 0
      ? ([['hookAny', hookStats.anyRate], ['hookStrong', hookStats.strongRate]] as const)
        .map(([k, v]) => ({ k, v, meta: pickedBaseline[k] })).filter(r => r.meta)
      : []
    const hookRed = hookRows.filter(r => r.meta && bandOf(r.v, r.meta) === '红区')

    const next: Verdict = blocks > 0 ? '不通过'
      : (red.length > 0 || yellow.length >= 2 || majors >= 2) ? '有条件通过' : '通过'
    const bits: string[] = []
    bits.push(`对标 ${genrePick === 'all' ? `全批 ${storyBaseline.books} 本` : genrePick}：`)
    bits.push(`实测 ${rows.length} 项中红区 ${red.length} 项、黄区 ${yellow.length} 项`)
    if (red.length) bits.push(`红区为 ${red.map(r => r.meta.label).join('、')}（罕见值需人工判断，不直接判负）`)
    if (hookRows.length) bits.push(`钩子密度 有钩 ${hookStats.anyRate}% / 强钩 ${hookStats.strongRate}%${hookRed.length ? '（罕见，见 R2）' : ''}`)
    bits.push(`问题分级：阻断 ${blocks}、重大 ${majors}`)
    bits.push(blocks > 0 ? '→ 存在阻断级硬伤，按规则判定「不通过」'
      : next === '有条件通过' ? '→ 按规则建议「有条件通过」，先处理黄/红区项'
        : '→ 无明显硬伤，建议「通过」；仍须确认文学长板已写明')
    setVerdict(next)
    setVerdictRationale(bits.join('；') + '。')
  }

  const generate = () => {
    const lines: string[] = []
    lines.push(`# 文学审读报告 · ${work.trim() || '未命名作品'}`)
    lines.push('')
    lines.push('## 01 版本与阅读契约')
    lines.push(`- 版本范围：${version.trim() || '（未填写）'}`)
    lines.push(`- 阅读契约：${contract.trim() || '（未填写）'}`)
    lines.push(`- 检查项完成：${checkedCount} / ${totalChecks}`)
    lines.push('')
    lines.push('## 01B 开篇体检（黄金三章）')
    lines.push(`- 开篇范式：${openingPattern}${openingPattern === '长章爆点' ? '（⚠ 完读率风险极高，不宜当通用范式）' : ''}`)
    lines.push(`- 开篇结论：${openingNote.trim() || '（未填写）'}`)
    if (measured) {
      lines.push('')
      lines.push('| 开篇指标 | 实测 | 本批 p50 | 估算分位 | 分位带 |')
      lines.push('|---|---:|---:|---:|---|')
      for (const r of measureRows(OPENING_METRIC_KEYS)) {
        const u = r.meta.unit === '/千字' ? '' : r.meta.unit
        lines.push(`| ${r.meta.label} | ${r.value}${u} | ${r.meta.p50}${u} | 约 p${approxPercentile(r.value, r.meta)} | ${r.band} |`)
      }
      lines.push('')
      lines.push('> 首冲突字位越靠前越快；分位低不是缺点。激标密度超过 p90 多见于强冲突古言。')
    }
    lines.push('')
    lines.push('## 02 R0 · 叙事构成与节奏')
    lines.push(r0.trim() || '（未填写）')
    if (measured) {
      lines.push('')
      lines.push(`#### R0 自动实测（对标 ${genrePick === 'all' ? `全批 ${storyBaseline.books} 本` : genrePick}；单章对全书中位仅作粗参考）`)
      lines.push('| 指标 | 实测 | 本批 p50 | 估算分位 | 分位带 |')
      lines.push('|---|---:|---:|---:|---|')
      for (const r of measureRows(R0_METRIC_KEYS)) {
        lines.push(`| ${r.meta.label} | ${r.value}${r.meta.unit === '/千字' ? '' : r.meta.unit} | ${r.meta.p50}${r.meta.unit === '/千字' ? '' : r.meta.unit} | 约 p${approxPercentile(r.value, r.meta)} | ${r.band} |`)
      }
      lines.push('')
      lines.push('> 分位只表示在本批样本中的位置，不等于好坏；对白/段长等全书基线用单章对比只作粗参考。钩子在 04 节单独登记。')
    }
    lines.push('')
    lines.push('## 02B AI 味初筛（实验性）')
    if (aiMeasured) {
      lines.push(`- 样本：${aiMeasured.chars} 字；强信号命中 ${aiMeasured.hits} 项。`)
      lines.push('')
      lines.push('| 模式 | 实测 | 人类 p50 | 分位带 | 证据 |')
      lines.push('|---|---:|---:|---|---|')
      for (const m of aiMeasured.metrics) {
        const b = (aiFlavorBaseline.metrics as Record<string, { p10: number; p50: number; p90: number }>)[m.key]
        const band = b ? flavorBand(m.value, b.p10, b.p50, b.p90) : 'normal'
        lines.push(`| ${m.label}${m.weak ? '（弱）' : ''} | ${m.value}${m.unit} | ${b ? b.p50 : '—'}${m.unit} | ${band} | ${m.evidence.join(' ／ ') || '—'} |`)
      }
      lines.push('')
      lines.push('> 分位只表示在 169 本人类样本里的常见程度，不判定作者身份；弱信号在不同模型间方向相反，需回到原文语境判断。')
    } else {
      lines.push('（未做 AI 味初筛；在 02A 粘贴正文后点「初筛这段正文」。）')
    }
    lines.push('')
    lines.push('## 03 R1 · 因果与结构')
    lines.push(r1.trim() || '（未填写）')
    lines.push('')
    lines.push('## 04 R2 · 读者体验与情绪机制')
    lines.push(r2.trim() || '（未填写）')
    if (hookTotal > 0) {
      lines.push('')
      lines.push(`#### 七型钩子密度实测（全书 ${hookTotal} 章；登记 ${hooks.length} 处）`)
      lines.push(`- 有推进钩子（≥2 级）：${hookStats.anyRate}%（本批 p50 ${pickedBaseline.hookAny?.p50 ?? '—'}%）；强钩子（3 级）：${hookStats.strongRate}%（本批 p50 ${pickedBaseline.hookStrong?.p50 ?? '—'}%）`)
      lines.push(`- 类型配比：${HOOK_TYPES.map(t => `${t} ${HOOK_NAMES[t]} ${hookStats.counts[t]}`).join(' / ')}`)
      lines.push(`- 十等分钩子曲线：[${hookStats.curve.join(', ')}]${hookStats.enough ? (hookStats.sag ? ' ⚠ 两头高、中段塌（40–50% 为谷）' : '（未检出中段塌）') : '（样本不足 12 处，曲线只作展示）'}`)
    }
    lines.push('')
    lines.push('## 05 R3 · 表达与笔法')
    lines.push(r3.trim() || '（未填写）')
    lines.push('')
    lines.push('## 06 问题清单（按级别排序）')
    if (!issues.length) {
      lines.push('（暂无记录）')
    } else {
      const sorted = [...issues].sort(
        (a, b) => LEVEL_ORDER.indexOf(a.level) - LEVEL_ORDER.indexOf(b.level),
      )
      sorted.forEach((it, idx) => {
        lines.push('')
        lines.push(`### ${idx + 1}. [${it.level}] ${it.problem || '（未命名问题）'}`)
        lines.push(`- 环节：${stageLabel(it.stage)}`)
        lines.push(`- 位置：${it.place || '（未填写）'}`)
        lines.push(`- 证据：${it.evidence || '（未填写）'}`)
        lines.push(`- 建议：${it.fix || '（未填写）'}`)
      })
    }
    lines.push('')
    lines.push('## 07 文学机制卡（RH / TR / EM）')
    if (!mechanisms.length) {
      lines.push('（暂无记录。机制卡的「复现提示/可替换项」是迁移假设，不是原文事实。）')
    } else {
      mechanisms.forEach((m, idx) => {
        lines.push('')
        lines.push(`### ${idx + 1}. [${m.layer}] ${m.name || '（未命名机制）'}`)
        lines.push(`- 位置：${m.place || '（未填写）'}`)
        lines.push(`- ${mechFieldLabel(m.layer)}：${m.chain || '（未填写）'}`)
        lines.push(`- 可替换项：${m.replaceable || '（未填写）'}`)
        lines.push(`- 不可照搬：${m.locked || '（未填写）'}`)
        lines.push(`- 证据：${m.evidence || '（未填写）'}`)
      })
    }
    lines.push('')
    lines.push('## 综合判定')
    lines.push(`**${verdict}**`)
    lines.push('')
    lines.push(`- 分位依据：${verdictRationale.trim() || '（未生成；可点「按分位生成判定建议」）'}`)
    lines.push('')
    lines.push('## 本书文学长板（不可被修订抹掉）')
    lines.push(strength.trim() || '（未填写）')
    lines.push('')
    lines.push('## 保护原稿清单')
    lines.push(`- 可替换项：${protectReplaceable.trim() || '（未填写）'}`)
    lines.push(`- 不可照搬：${protectLocked.trim() || '（未填写）'}`)
    lines.push('')
    lines.push('## 修订顺序')
    lines.push(priority.trim() || '（未填写）')
    setReport(lines.join('\n'))
  }

  const copyReport = async () => {
    if (!report) return
    try {
      await navigator.clipboard.writeText(report)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 2000)
    } catch {
      const ta = document.getElementById('la-report-text') as HTMLTextAreaElement | null
      ta?.select()
    }
  }

  return (
    <div className="la-root">
      <style>{LA_CSS}</style>

      <header className="la-hero">
        <p className="la-eyebrow">观澜书房 · 文学审读</p>
        <h1 className="la-title">把「好小说」拆成可复核的六步</h1>
        <p className="la-sub">
          这不是打分表，是一条审读流水线：先锁定版本契约，再测文本长什么样（叙事构成与节奏），然后依次过因果、读者体验、表达三层，最后给判定和修订顺序。每一条结论都要能回到原文证据。
        </p>
        <div className="la-hero-actions">
          <button className="la-btn primary" onClick={loadSample}>
            载入《后台》审读示例
          </button>
          <button className="la-btn ghost" onClick={clearAll}>
            清空
          </button>
        </div>
      </header>

      <section className="la-section">
        <h2 className="la-h2"><span className="la-h2-no">流程</span>评判流程图</h2>
        <div className="la-flow">
          {FLOW_STEPS.map((s, i) => (
            <div className="la-flow-wrap" key={s.no}>
              <div className="la-flow-card" style={{ borderTopColor: s.color }}>
                <span className="la-flow-no" style={{ color: s.color }}>{s.no}</span>
                <h3>{s.name}</h3>
                <p className="la-flow-sub">{s.sub}</p>
                <p className="la-flow-desc">{s.desc}</p>
              </div>
              {i < FLOW_STEPS.length - 1 && (
                <span className="la-flow-arrow" aria-hidden="true">→</span>
              )}
            </div>
          ))}
        </div>
        <p className="la-note">
          判定规则：R1 不过（存在全书级连续性硬伤）→ 直接「不通过」，先修账目与时间线；R1 过而 R0/R2/R3 有局部问题 → 「有条件通过」；四层均无明显硬伤且文学长板明确 → 「通过」。
          R0 的对白 / 短段阈值源自单本《后台》，在 169 本女频长篇上对白 ≥45% 命中 0/169，现只作参考、**不得单独据此判负**；R2 看钩子密度与七型配比，不要求「每章都有」。
        </p>
      </section>

      <section className="la-section">
        <h2 className="la-h2">
          <span className="la-h2-no">01</span>版本与阅读契约
        </h2>
        <div className="la-grid3">
          <div className="la-field">
            <span>作品名</span>
            <input
              value={work}
              onChange={e => setWork(e.target.value)}
              placeholder="例：后台（全本）"
              aria-label="作品名"
            />
            {books.length > 0 ? (
              <select
                className="la-bookpick"
                value=""
                onChange={e => pickBook(e.target.value)}
                title="从账号作品库选择审读对象，会自动带出章数与字数"
                aria-label="从作品库选择作品"
              >
                <option value="">从作品库选择（{books.length} 本）</option>
                {books.map(b => (
                  <option key={b.id} value={b.id}>
                    {b.title}
                  </option>
                ))}
              </select>
            ) : (
              <span className="la-hint-sm">作品库暂无作品，可直接手输书名</span>
            )}
          </div>
          <label className="la-field">
            <span>版本范围</span>
            <input value={version} onChange={e => setVersion(e.target.value)} placeholder="例：四卷 100 章 / PDF 575 页" />
          </label>
          <label className="la-field">
            <span>判定结论</span>
            <select value={verdict} onChange={e => setVerdict(e.target.value as Verdict)}>
              <option>通过</option>
              <option>有条件通过</option>
              <option>不通过</option>
            </select>
          </label>
        </div>
        <label className="la-field">
          <span>阅读契约（体裁预期 + 判定口径）</span>
          <textarea rows={3} value={contract} onChange={e => setContract(e.target.value)} placeholder="这次评审按什么标准、什么版本、什么范围；哪些不在评价范围内" />
        </label>
        <div className="la-verdict-row">
          <button className="la-btn ghost" onClick={suggestVerdict}>按分位生成判定建议</button>
          <span className="la-hint-sm">规则：R1 有阻断级硬伤直接不通过；否则红区 ≥1 / 黄区 ≥2 / 重大 ≥2 建议有条件通过；其余建议通过。分位只描述常见程度，人工结论优先。</span>
        </div>
        <label className="la-field">
          <span>分位依据（写入报告，可手动改）</span>
          <textarea rows={3} value={verdictRationale} onChange={e => setVerdictRationale(e.target.value)} placeholder="点上方按钮自动生成；也可手写判定依据" />
        </label>
      </section>

      <section className="la-section">
        <h2 className="la-h2"><span className="la-h2-no">01B</span>开篇体检（黄金三章）</h2>
        <p className="la-section-note">
          先判断范式是否适配题材，再看数值。交易 / 悲恸 / 处境 / 长章爆点四种范式来自 169 本归纳；
          长章爆点（首章 5,000 字以上、爆点压到最后一行）完读率风险极高，不宜当通用范式推荐。
        </p>
        <div className="la-grid2">
          <label className="la-field">
            <span>开篇范式</span>
            <select value={openingPattern} onChange={e => setOpeningPattern(e.target.value as OpeningPattern)}>
              {OPENING_PATTERNS.map(p => <option key={p.key} value={p.key}>{p.key}</option>)}
            </select>
          </label>
          <div className="la-field">
            <span>&nbsp;</span>
            <span className="la-hint-sm">{OPENING_PATTERNS.find(p => p.key === openingPattern)?.desc}｜风险：{OPENING_PATTERNS.find(p => p.key === openingPattern)?.risk || '—'}</span>
          </div>
        </div>
        <label className="la-field">
          <span>开篇结论</span>
          <textarea rows={3} value={openingNote} onChange={e => setOpeningNote(e.target.value)} placeholder="反常从哪里长出来？首章末给读者的是什么承诺？" />
        </label>
        {measured && (
          <div className="la-metrics">
            <table className="la-metrics-table">
              <thead><tr><th>开篇指标</th><th>实测</th><th>本批 p50</th><th>估算分位</th><th>分位带</th><th>口径</th></tr></thead>
              <tbody>
                {measureRows(OPENING_METRIC_KEYS).map(r => (
                  <tr key={r.key}>
                    <td>{r.meta.label}</td>
                    <td>{r.value}<span className="la-unit">{r.meta.unit === '/千字' ? '' : r.meta.unit}</span></td>
                    <td>{r.meta.p50}<span className="la-unit">{r.meta.unit === '/千字' ? '' : r.meta.unit}</span></td>
                    <td>约 p{approxPercentile(r.value, r.meta)}</td>
                    <td style={{ color: bandColor(r.band), fontWeight: 700 }}>{r.band}</td>
                    <td className="la-metric-def">{r.meta.definition}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="la-note">首冲突字位越靠前越快，落在 p10 不是缺点；本批 98.8% 的书第 1 章内就给冲突。激标超过 p90 多见于强冲突古言。</p>
          </div>
        )}
        {!measured && <p className="la-hint-sm">在下方 02A 粘贴第 1 章正文并实测后，此处自动显示开篇数值对标。</p>}
      </section>

      <section className="la-section">
        <h2 className="la-h2"><span className="la-h2-no">02A</span>R0 自动实测与分位对标</h2>
        <p className="la-section-note">
          粘贴第 1 章正文，脚本按拆文库口径实测并与 {storyBaseline.books} 本基线对标。
          这套分位来自拆书训练样本，<strong>只用于校准判定尺度、不在网页展示样本原文</strong>。
          对白 / 段长 / 单句成段 / ≤50 字段的基线是「全书逐章中位」，单章对比只作粗参考；
          首章类指标可直接对标。分位表示常见程度，不是好坏；首冲突越靠前越快，钩子留到 R2 人工判定。
        </p>
        <div className="la-grid3 la-measure-controls">
          <label className="la-field">
            <span>对标基线</span>
            <select value={genrePick} onChange={e => setGenrePick(e.target.value)}>
              <option value="all">全批 {storyBaseline.books} 本</option>
              {Object.entries(storyBaseline.byGenre).map(([g, v]) => (
                <option key={g} value={g}>{g} {v.n} 本</option>
              ))}
            </select>
          </label>
          <div className="la-field">
            <span>&nbsp;</span>
            <button className="la-btn primary" onClick={runMeasure}>实测这段正文</button>
          </div>
          <div className="la-field">
            <span>&nbsp;</span>
            <span className="la-hint-sm">{measureNote || '未实测；填入正文后点上方按钮。'}</span>
          </div>
        </div>
        <label className="la-field">
          <span>正文样本（建议粘贴第 1 章全文；网文单换行分段，勿贴硬换行排版）</span>
          <textarea rows={7} value={sampleText} onChange={e => setSampleText(e.target.value)} placeholder="把第 1 章正文粘在这里……" />
        </label>
        {measured && (
          <div className="la-metrics">
            <table className="la-metrics-table">
              <thead>
                <tr><th>指标</th><th>实测</th><th>本批 p50</th><th>估算分位</th><th>分位带</th><th>口径</th></tr>
              </thead>
              <tbody>
                {measureRows(R0_METRIC_KEYS).map(r => (
                  <tr key={r.key}>
                    <td>{r.meta.label}</td>
                    <td>{r.value}<span className="la-unit">{r.meta.unit === '/千字' ? '' : r.meta.unit}</span></td>
                    <td>{r.meta.p50}<span className="la-unit">{r.meta.unit === '/千字' ? '' : r.meta.unit}</span></td>
                    <td>约 p{approxPercentile(r.value, r.meta)}</td>
                    <td style={{ color: bandColor(r.band), fontWeight: 700 }}>{r.band}</td>
                    <td className="la-metric-def">{r.meta.definition}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="la-note">
              绿区 = p25–p75（本批常见区），黄区 = p10–p25 / p75–p90，红区 = 罕见值需人工判断。<strong>罕见不等于坏</strong>。
              例如首冲突落在 p10 代表开局极快，不是问题；对白落在红区低侧只说明这批成功作品普遍不走重对白路线。
            </p>
          </div>
        )}
      </section>

      <section className="la-section">
        <h2 className="la-h2"><span className="la-h2-no">02B</span>AI 味初筛（实验性）</h2>
        <p className="la-section-note">
          用同一段样本扫「不是 A 而是 B」「核心是：」、三段式排比、顿号分号密度、套话词等模式，
          与 {aiFlavorBaseline.books} 本人类小说（{aiFlavorBaseline.windows} 个采样窗）的基线对照。
          <strong>分位只表示在人类样本里多常见，不判定是否 AI 写作</strong>；破折号、引号、句长 CV、字种比是弱信号，
          不同模型方向相反，不单独据此改动文本。
        </p>
        <div className="la-grid3 la-measure-controls">
          <div className="la-field">
            <span>&nbsp;</span>
            <button className="la-btn primary" onClick={runAiFlavor}>初筛这段正文</button>
          </div>
          <div className="la-field">
            <span>&nbsp;</span>
            <span className="la-hint-sm">{aiNote || '填入正文后点上方可扫描；沿用 02A 的样本。'}</span>
          </div>
        </div>
        {aiMeasured && (
          <div className="la-metrics">
            <table className="la-metrics-table">
              <thead>
                <tr><th>模式</th><th>实测</th><th>人类 p50</th><th>分位带</th><th>原文证据</th></tr>
              </thead>
              <tbody>
                {aiMeasured.metrics.map(m => {
                  const b = (aiFlavorBaseline.metrics as Record<string, { p10: number; p50: number; p90: number }>)[m.key]
                  const band = b ? flavorBand(m.value, b.p10, b.p50, b.p90) : 'normal'
                  const risky = m.key === 'sentenceCV' ? band === 'low' : m.key === 'mattr' ? band === 'high' : band === 'high' || band === 'veryHigh'
                  const color = risky ? '#f09595' : band === 'veryHigh' ? '#f09595' : band === 'high' ? '#e8c878' : '#5dcaa5'
                  return (
                    <tr key={m.key}>
                      <td>{m.label}{m.weak ? '（弱）' : ''}</td>
                      <td>{m.value}<span className="la-unit">{m.unit}</span></td>
                      <td>{b ? b.p50 : '—'}<span className="la-unit">{m.unit}</span></td>
                      <td style={{ color, fontWeight: 700 }}>{risky ? '需人工看' : band === 'veryHigh' ? '罕见' : band}</td>
                      <td className="la-metric-def">{m.evidence.length ? m.evidence.join(' ／ ') : '—'}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
            <p className="la-note">
              假对比、结论冒号、三段式在 169 本里几乎为零，命中时值得人工复核；但福克纳式排比、村上式「不是…而是…」是作者风格，不是 AI 证据。
              排序建议：<strong>先看强信号，再看弱信号</strong>，且必须回到原文语境判断。
            </p>
          </div>
        )}
      </section>

      <section className="la-section">
        <h2 className="la-h2">
          <span className="la-h2-no">02–05</span>四层检查清单
          <span className="la-progress">{checkedCount} / {totalChecks}</span>
        </h2>
        <div className="la-check-grid">
          {CHECK_GROUPS.map(g => (
            <div className="la-check-card" key={g.key}>
              <h3>{g.title}</h3>
              <p className="la-check-hint">{g.hint}</p>
              <ul>
                {g.items.map((item, i) => {
                  const k = `${g.key}-${i}`
                  return (
                    <li key={k}>
                      <label>
                        <input type="checkbox" checked={Boolean(checks[k])} onChange={() => toggle(k)} />
                        <span>{item}</span>
                      </label>
                    </li>
                  )
                })}
              </ul>
            </div>
          ))}
        </div>
        <div className="la-grid2 la-findings">
          <label className="la-field">
            <span>R0 结论</span>
            <textarea rows={5} value={r0} onChange={e => setR0(e.target.value)} placeholder="对白占比 / 段落结构 / 连续短段串 / 场景实感 / 动作密度 / 推进率 / 节奏变化" />
          </label>
          <label className="la-field">
            <span>R1 结论</span>
            <textarea rows={5} value={r1} onChange={e => setR1(e.target.value)} placeholder="因果链是否成立；时间线 / 履历 / 账目 / 伏笔的具体冲突" />
          </label>
          <label className="la-field">
            <span>R2 结论</span>
            <textarea rows={5} value={r2} onChange={e => setR2(e.target.value)} placeholder="RH 四层闭环 / 目标读者情绪 / 触发→爆发→余波 / 钩子密度与类型配比 / 同构危机" />
          </label>
          <label className="la-field">
            <span>R3 结论</span>
            <textarea rows={5} value={r3} onChange={e => setR3(e.target.value)} placeholder="场景锚点 / 段长与短句成段 / 物件与动作承载情绪 / 声纹盲辨 / 意象收束 / 激标克制" />
          </label>
        </div>
      </section>

      <section className="la-section">
        <h2 className="la-h2"><span className="la-h2-no">06</span>问题清单</h2>
        <p className="la-section-note">每条问题必须落到「位置 + 证据 + 建议」，否则不算审读结论。</p>
        <div className="la-issues">
          {issues.map((it, idx) => (
            <div className="la-issue" key={it.id}>
              <div className="la-issue-head">
                <span className="la-issue-no">{String(idx + 1).padStart(2, '0')}</span>
                <select value={it.level} onChange={e => updateIssue(it.id, { level: e.target.value as Level })}>
                  {LEVEL_ORDER.map(l => <option key={l}>{l}</option>)}
                </select>
                <select value={it.stage} onChange={e => updateIssue(it.id, { stage: e.target.value as StageKey })}>
                  <option value="r0">R0 叙事构成</option>
                  <option value="r1">R1 因果结构</option>
                  <option value="r2">R2 读者体验</option>
                  <option value="r3">R3 表达诊断</option>
                  <option value="other">其他</option>
                </select>
                <input
                  className="la-issue-title"
                  value={it.problem}
                  onChange={e => updateIssue(it.id, { problem: e.target.value })}
                  placeholder="一句话说清问题"
                />
                <button className="la-btn tiny" onClick={() => setIssues(prev => prev.filter(x => x.id !== it.id))}>删</button>
              </div>
              <div className="la-issue-body">
                <input value={it.place} onChange={e => updateIssue(it.id, { place: e.target.value })} placeholder="位置（章节 / 页码）" />
                <input value={it.evidence} onChange={e => updateIssue(it.id, { evidence: e.target.value })} placeholder="原文证据" />
                <input value={it.fix} onChange={e => updateIssue(it.id, { fix: e.target.value })} placeholder="修订建议" />
              </div>
            </div>
          ))}
          <button className="la-btn ghost la-add" onClick={() => setIssues(prev => [...prev, emptyIssue()])}>
            + 添加一条问题
          </button>
        </div>
      </section>

      <section className="la-section">
        <h2 className="la-h2"><span className="la-h2-no">04A</span>七型钩子登记与密度曲线</h2>
        <p className="la-section-note">
          169 本实测：有推进钩子中位 38.4%（最高 67.2%）、强钩子 7.6%——不要求每章都有钩。
          登记 ≥12 处且覆盖 ≥5 个区间后，才判定「两头高、中段塌」。曲线只作趋势参考（分类器严格准确率 50%、簇内 83%）。
        </p>
        <div className="la-grid3">
          <label className="la-field">
            <span>全书章数</span>
            <input type="number" min={0} value={hookTotal || ''} onChange={e => setHookTotal(Number(e.target.value) || 0)} placeholder="例：120" />
          </label>
          <div className="la-field">
            <span>密度实测</span>
            <span className="la-hint-sm">有钩（≥2 级）{hookStats.anyRate}% · 强钩（3 级）{hookStats.strongRate}%</span>
            <span className="la-hint-sm">本批 p50：{pickedBaseline.hookAny?.p50 ?? '—'}% / {pickedBaseline.hookStrong?.p50 ?? '—'}%</span>
          </div>
          <div className="la-field">
            <span>曲线结论</span>
            <span className="la-hint-sm">{!hookStats.enough ? '样本不足，曲线只作展示' : hookStats.sag ? '⚠ 两头高、中段塌（40–50% 为谷）' : '未检出中段塌'}</span>
          </div>
        </div>
        <div className="la-hooks">
          {hooks.map(h => (
            <div className="la-hook-row" key={h.id}>
              <input type="number" min={1} value={h.chapter} onChange={e => updateHook(h.id, { chapter: Number(e.target.value) || 1 })} aria-label="章号" />
              <select value={h.type} onChange={e => updateHook(h.id, { type: e.target.value as HookType })} aria-label="钩子类型">
                {HOOK_TYPES.map(t => <option key={t} value={t}>{t} {HOOK_NAMES[t]}</option>)}
              </select>
              <select value={h.level} onChange={e => updateHook(h.id, { level: Number(e.target.value) as 1 | 2 | 3 })} aria-label="钩子强度">
                <option value={1}>1 弱</option><option value={2}>2 中</option><option value={3}>3 强</option>
              </select>
              <button className="la-btn tiny" onClick={() => setHooks(prev => prev.filter(x => x.id !== h.id))}>删</button>
            </div>
          ))}
          <button className="la-btn ghost la-add" onClick={() => setHooks(prev => [...prev, { ...emptyHook(), chapter: hookTotal || 1 }])}>+ 登记一处钩子</button>
        </div>
        {hooks.length > 0 && (
          <div className="la-curve-wrap">
            <span className="la-hint-sm">十等分钩子强度（空区间记 0）</span>
            <div className="la-curve">
              {hookStats.curve.map((v, i) => (
                <div className="la-curve-col" key={i} title={`第 ${i + 1} 区：${v}`}>
                  <div className="la-curve-bar" style={{ height: `${Math.max(2, v / 3 * 64)}px` }} />
                  <span>{i + 1}</span>
                </div>
              ))}
            </div>
            <span className="la-hint-sm">类型配比：{HOOK_TYPES.map(t => `${t}${hookStats.counts[t]}`).join(' · ')}</span>
          </div>
        )}
      </section>

      <section className="la-section">
        <h2 className="la-h2"><span className="la-h2-no">07</span>文学机制卡（RH / TR / EM）</h2>
        <p className="la-section-note">
          认出好在哪里，才谈得上保护。字段直接对齐 169 本拆书语料：RH＝铺垫→释放→反应→新钩子；TR＝触发→爆发→余波；EM＝读者想看什么→戏剧单元。
          「可替换 / 不可照搬」决定编辑边界；复现提示是迁移假设，不是原文事实，证据等级请如实标注。
        </p>
        <div className="la-mechs">
          {mechanisms.map((m, idx) => (
            <div className="la-mech" key={m.id}>
              <div className="la-mech-head">
                <span className="la-issue-no">{String(idx + 1).padStart(2, '0')}</span>
                <select value={m.layer} onChange={e => updateMechanism(m.id, { layer: e.target.value as MechLayer })} aria-label="机制层级">
                  <option value="RH">RH 爽点循环</option>
                  <option value="TR">TR 情绪触动点</option>
                  <option value="EM">EM 可复现模块</option>
                </select>
                <input
                  className="la-issue-title"
                  value={m.name}
                  onChange={e => updateMechanism(m.id, { name: e.target.value })}
                  placeholder="机制名（例：用卑微对象的死解释主角的冷）"
                />
                <input
                  className="la-mech-place"
                  value={m.place}
                  onChange={e => updateMechanism(m.id, { place: e.target.value })}
                  placeholder="位置（章节）"
                />
                <button className="la-btn tiny" onClick={() => setMechanisms(prev => prev.filter(x => x.id !== m.id))}>删</button>
              </div>
              <div className="la-mech-body">
                <label className="la-field">
                  <span>{mechFieldLabel(m.layer)}</span>
                  <textarea rows={2} value={m.chain} onChange={e => updateMechanism(m.id, { chain: e.target.value })} placeholder="铺垫 → 释放 → 反应 → 新钩子" />
                </label>
                <label className="la-field">
                  <span>可替换项（可迁移的部分）</span>
                  <textarea rows={2} value={m.replaceable} onChange={e => updateMechanism(m.id, { replaceable: e.target.value })} placeholder="物件 / 场景 / 措辞可以换成什么" />
                </label>
                <label className="la-field">
                  <span>不可照搬（必须锁住的部分）</span>
                  <textarea rows={2} value={m.locked} onChange={e => updateMechanism(m.id, { locked: e.target.value })} placeholder="这组具体物件、这句标志性台词、这个结构" />
                </label>
                <label className="la-field">
                  <span>证据（📖 直读 / 🔍 推断）</span>
                  <input value={m.evidence} onChange={e => updateMechanism(m.id, { evidence: e.target.value })} placeholder="第N章 📖 / 据章名推断 🔍" />
                </label>
              </div>
            </div>
          ))}
          <button className="la-btn ghost la-add" onClick={() => setMechanisms(prev => [...prev, emptyMechanism()])}>
            + 添加一张机制卡
          </button>
        </div>
      </section>

      <section className="la-section">
        <h2 className="la-h2"><span className="la-h2-no">终</span>长板、保护边界与修订顺序</h2>
        <div className="la-grid2">
          <label className="la-field">
            <span>可替换项（可以动的）</span>
            <textarea rows={5} value={protectReplaceable} onChange={e => setProtectReplaceable(e.target.value)} placeholder="场景细节、对话措辞、道具载体……改动前先确认不破坏机制卡的情绪链" />
          </label>
          <label className="la-field">
            <span>不可照搬（只对齐连续性，不重写）</span>
            <textarea rows={5} value={protectLocked} onChange={e => setProtectLocked(e.target.value)} placeholder="开篇、关键场景、结尾意象与具体数字……" />
          </label>
        </div>
        <label className="la-field la-field-wide">
          <span>本书文学长板（不可被修订抹掉）</span>
          <textarea rows={2} value={strength} onChange={e => setStrength(e.target.value)} placeholder="这本书独有的是哪一处？机制名 + 位置 + 不可照搬项" />
        </label>
        <label className="la-field la-field-wide">
          <span>修订顺序（P0 / P1 / P2）</span>
          <textarea rows={3} value={priority} onChange={e => setPriority(e.target.value)} placeholder="先建唯一年表 / 账目表，再合并重复危机，最后做声纹精修" />
        </label>
      </section>

      <section className="la-section la-report-section">
        <div className="la-report-head">
          <h2 className="la-h2"><span className="la-h2-no">出</span>审读报告</h2>
          <div className="la-report-actions">
            <button className="la-btn primary" onClick={generate}>生成 Markdown 报告</button>
            <button className="la-btn ghost" onClick={copyReport} disabled={!report}>
              {copied ? '已复制' : '复制报告'}
            </button>
          </div>
        </div>
        <textarea id="la-report-text" className="la-report" rows={18} value={report} readOnly placeholder="填完上面的内容后点「生成 Markdown 报告」，结果会出现在这里，可直接复制。" />
      </section>
    </div>
  )
}

const LA_CSS = `
.la-root{--la-accent:#f09595;--la-accent-2:#afa9ec;--la-line:rgba(255,255,255,.10);--la-ink:#d3d1c7;--la-mute:#9a9892;
  background:#1a1a1a;color:var(--la-ink);padding:28px clamp(16px,4vw,56px) 80px;
  font-family:-apple-system,BlinkMacSystemFont,"Segoe UI","PingFang SC","Microsoft YaHei",sans-serif;line-height:1.7}
.la-root *{box-sizing:border-box}
.la-hero{border-bottom:1px solid var(--la-line);padding-bottom:26px;margin-bottom:30px}
.la-eyebrow{margin:0 0 10px;font-size:12px;letter-spacing:.22em;color:var(--la-accent);font-weight:700}
.la-title{margin:0 0 12px;font-family:Georgia,"Songti SC",serif;font-size:clamp(26px,3.4vw,40px);font-weight:600;letter-spacing:.01em;color:#e8e6dc}
.la-sub{margin:0;max-width:820px;color:var(--la-mute);font-size:15px}
.la-hero-actions{display:flex;gap:10px;margin-top:20px;flex-wrap:wrap}
.la-section{margin:0 0 38px}
.la-h2{display:flex;align-items:center;gap:12px;margin:0 0 16px;font-size:18px;font-weight:600;font-family:Georgia,"Songti SC",serif;color:#e8e6dc}
.la-h2-no{font-family:Georgia,serif;font-size:12px;letter-spacing:.12em;color:#1a1a1a;background:var(--la-accent);padding:3px 9px;border-radius:2px;font-weight:700}
.la-progress{margin-left:auto;font-family:Georgia,serif;font-size:13px;color:var(--la-mute);font-weight:400}
.la-section-note{margin:-8px 0 16px;color:var(--la-mute);font-size:13px}
.la-flow{display:flex;align-items:stretch;gap:0;overflow-x:auto;padding:4px 2px 12px}
.la-flow-wrap{display:flex;align-items:center;flex:1;min-width:190px}
.la-flow-card{background:#232220;border:1px solid var(--la-line);border-top:3px solid var(--la-accent);border-radius:6px;padding:14px 14px 16px;height:100%;flex:1}
.la-flow-no{font-family:Georgia,serif;font-size:13px;font-weight:700;letter-spacing:.1em}
.la-flow-card h3{margin:6px 0 4px;font-size:15px;font-weight:600;color:#e8e6dc}
.la-flow-sub{margin:0 0 10px;font-size:12px;color:var(--la-accent)}
.la-flow-desc{margin:0;font-size:12px;color:var(--la-mute);line-height:1.6}
.la-flow-arrow{flex:0 0 24px;text-align:center;color:#5f5e5a;font-size:18px}
.la-note{margin:12px 0 0;padding:12px 16px;background:#232220;border-left:3px solid var(--la-accent);font-size:13px;color:var(--la-ink)}
.la-grid3{display:grid;grid-template-columns:repeat(3,1fr);gap:14px;margin-bottom:14px;align-items:start}
.la-bookpick{margin-top:2px;cursor:pointer}
.la-hint-sm{font-size:11.5px;color:var(--la-mute);line-height:1.5}
.la-grid2{display:grid;grid-template-columns:repeat(2,1fr);gap:14px}
.la-field{display:flex;flex-direction:column;gap:6px;font-size:13px;color:var(--la-mute)}
.la-field>span{font-weight:600;color:var(--la-ink)}
.la-root input,.la-root textarea,.la-root select{width:100%;border:1px solid var(--border,rgba(255,255,255,.10));background:#232220;border-radius:6px;padding:9px 11px;color:var(--la-ink);font-family:inherit;font-size:13px;outline:none}
.la-root input:focus,.la-root textarea:focus,.la-root select:focus{border-color:var(--la-accent);box-shadow:0 0 0 2px rgba(240,149,149,.10)}
.la-root textarea{resize:vertical;line-height:1.65}
.la-check-grid{display:grid;grid-template-columns:repeat(2,1fr);gap:14px;margin-bottom:16px}
.la-check-card{background:#232220;border:1px solid var(--la-line);border-radius:6px;padding:16px}
.la-check-card h3{margin:0 0 6px;font-size:15px;color:#e8e6dc}
.la-check-hint{margin:0 0 12px;font-size:12px;color:var(--la-mute);line-height:1.6}
.la-check-card ul{margin:0;padding:0;list-style:none}
.la-check-card li{margin-bottom:8px}
.la-check-card label{display:flex;gap:8px;align-items:flex-start;font-size:12.5px;color:var(--la-ink);cursor:pointer}
.la-check-card input[type=checkbox]{width:15px;height:15px;flex:0 0 15px;margin:2px 0 0;accent-color:var(--la-accent)}
.la-issues{display:flex;flex-direction:column;gap:10px}
.la-issue{background:#232220;border:1px solid var(--la-line);border-radius:6px;padding:12px 14px}
.la-issue-head{display:flex;gap:8px;align-items:center;flex-wrap:wrap}
.la-issue-no{font-family:Georgia,serif;color:var(--la-accent);font-weight:700;font-size:13px}
.la-issue-head select{width:100px}
.la-issue-title{flex:1;min-width:180px}
.la-issue-body{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin-top:10px}
.la-btn{border-radius:6px;padding:8px 15px;font-size:13px;cursor:pointer;font-family:inherit;border:1px solid transparent;transition:.15s}
.la-btn.primary{background:var(--la-accent);color:#1a1a1a;font-weight:600}
.la-btn.primary:hover{background:#ffaaaa}
.la-btn.ghost{background:#232220;border-color:var(--border,rgba(255,255,255,.10));color:var(--la-ink)}
.la-btn.ghost:hover{border-color:var(--la-accent);color:var(--la-accent)}
.la-btn.tiny{padding:5px 10px;font-size:12px;background:#232220;border-color:var(--border,rgba(255,255,255,.10));color:var(--la-mute)}
.la-btn.tiny:hover{border-color:var(--la-accent);color:var(--la-accent)}
.la-btn:disabled{opacity:.45;cursor:not-allowed}
.la-add{align-self:flex-start}
.la-verdict-row{display:flex;gap:12px;align-items:center;margin-top:14px;flex-wrap:wrap}
.la-verdict-row .la-btn{white-space:nowrap}
.la-hooks{display:flex;flex-direction:column;gap:7px;margin-top:12px}
.la-hook-row{display:grid;grid-template-columns:90px 160px 100px 60px;gap:8px;align-items:center}
.la-curve-wrap{margin-top:14px}
.la-curve{display:flex;gap:6px;align-items:flex-end;height:88px;margin:8px 0}
.la-curve-col{flex:1;display:flex;flex-direction:column;align-items:center;justify-content:flex-end;gap:3px;font-size:11px;color:var(--la-mute)}
.la-curve-bar{width:100%;background:var(--la-accent-2);border-radius:3px 3px 0 0;min-height:2px}
.la-measure-controls{align-items:end}
.la-measure-controls .la-btn{width:100%}
.la-metrics{margin-top:14px;overflow-x:auto}
.la-metrics-table{width:100%;border-collapse:collapse;font-size:12.5px}
.la-metrics-table th,.la-metrics-table td{border:1px solid var(--la-line);padding:8px 10px;text-align:left}
.la-metrics-table th{background:#232220;color:var(--la-ink);font-weight:600}
.la-metrics-table td{color:var(--la-ink)}
.la-unit{margin-left:2px;color:var(--la-mute)}
.la-metric-def{color:var(--la-mute);font-size:11.5px;min-width:220px}
.la-mechs{display:flex;flex-direction:column;gap:10px}
.la-mech{background:#232220;border:1px solid var(--la-line);border-radius:6px;padding:12px 14px}
.la-mech-head{display:flex;gap:8px;align-items:center;flex-wrap:wrap}
.la-mech-head select{width:112px}
.la-mech-head .la-issue-title{flex:1;min-width:180px}
.la-mech-place{width:130px}
.la-mech-body{display:grid;grid-template-columns:repeat(2,1fr);gap:8px;margin-top:10px}
.la-field-wide{margin-top:14px}
.la-report-head{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap}
.la-report-actions{display:flex;gap:8px}
.la-report{font-family:"SFMono-Regular",Consolas,"Liberation Mono",monospace;font-size:12.5px;background:#232220}
@media(max-width:900px){.la-grid3,.la-check-grid,.la-grid2,.la-issue-body{grid-template-columns:1fr}}
`
