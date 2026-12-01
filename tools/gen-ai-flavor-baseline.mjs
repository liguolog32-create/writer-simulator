/**
 * 从拆文库 169 本长篇采样，生成「AI 味初筛」的人类基线。
 * 每本取 3 个 5000 字窗口（25% / 50% / 75%，跳过前 3000 字头部），
 * 逐窗口跑 aiFlavorMetrics，再取每本中位数，最后跨书求分位。
 *
 * 用法：node tools/gen-ai-flavor-baseline.mjs
 */
import { build } from 'esbuild'
import { readdirSync, readFileSync, existsSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'

const ROOT = '/Users/apple/Downloads/writer-simulator 2'
const CORPUS = '/Users/apple/Downloads/拆文库'
const OUT = join(ROOT, 'src/data/aiFlavorBaseline.json')

await build({
  entryPoints: [join(ROOT, 'src/lib/aiFlavorMetrics.ts')],
  bundle: true, format: 'esm', platform: 'node',
  outfile: '/tmp/ai-flavor-metrics.mjs', logLevel: 'silent',
})
const { measureAiFlavor } = await import(pathToFileURL('/tmp/ai-flavor-metrics.mjs').href)

const dirs = readdirSync(CORPUS, { withFileTypes: true })
  .filter(d => d.isDirectory() && !d.name.startsWith('_'))
  .map(d => d.name)
  .sort()

function median(xs) {
  if (!xs.length) return 0
  const a = [...xs].sort((x, y) => x - y)
  const m = Math.floor(a.length / 2)
  return a.length % 2 ? a[m] : Math.round((a[m - 1] + a[m]) / 2 * 1000) / 1000
}
function percentile(xs, q) {
  if (!xs.length) return 0
  const a = [...xs].sort((x, y) => x - y)
  const i = (a.length - 1) * q
  const lo = Math.floor(i), hi = Math.ceil(i)
  const v = lo === hi ? a[lo] : a[lo] + (a[hi] - a[lo]) * (i - lo)
  return Math.round(v * 1000) / 1000
}

const keys = [
  'fakeContrast', 'conclusionColon', 'triad', 'enumPunct', 'jargon',
  'intensifier', 'smoothBridge', 'dash', 'curlyQuote', 'sentenceCV', 'mattr',
]
const byKey = Object.fromEntries(keys.map(k => [k, []]))
let books = 0
let windows = 0

for (const name of dirs) {
  const p = join(CORPUS, name, '原文', '原文.txt')
  if (!existsSync(p)) continue
  const raw = readFileSync(p, 'utf-8')
  if (raw.length < 30000) continue
  const samples = [0.25, 0.5, 0.75].map(q => {
    const start = Math.max(3000, Math.floor((raw.length - 5000) * q))
    return raw.slice(start, start + 5000)
  })
  const results = samples.map(measureAiFlavor)
  if (results.some(r => r.chars < 2000)) continue
  books++
  windows += results.length
  for (const k of keys) {
    byKey[k].push(median(results.map(r => r.metrics.find(m => m.key === k).value)))
  }
}

const metrics = {}
for (const k of keys) {
  metrics[k] = {
    p10: percentile(byKey[k], 0.1),
    p25: percentile(byKey[k], 0.25),
    p50: percentile(byKey[k], 0.5),
    p75: percentile(byKey[k], 0.75),
    p90: percentile(byKey[k], 0.9),
  }
}

const out = {
  version: '1.0',
  source: '拆文库 169 本长篇 · 原文/原文.txt · 每本 3×5000 字窗口',
  note: '人类常见度基线，只表示「在 169 本里多常见」，不等于好坏，也不判定作者身份。弱信号（破折号/引号/句长CV/字种比）因模型指纹方向相反，仅作参考。',
  books, windows, metrics,
}
writeFileSync(OUT, JSON.stringify(out, null, 2) + '\n', 'utf-8')
console.log(JSON.stringify({ books, windows, out: OUT, sample: { fakeContrast: metrics.fakeContrast, sentenceCV: metrics.sentenceCV, mattr: metrics.mattr } }, null, 2))
