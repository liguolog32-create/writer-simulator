import { useEffect, useMemo, useState } from 'react'

/* ============================================================
   拆书库：把 169 本拆书成果（派生报告，不含小说原文）做成可检索入口。
   数据来源：public/chai-shu/manifest.json，由拆文库
   _pipeline/steps/export_web.py 生成。
   ============================================================ */

interface BookEntry {
  name: string
  genre: string
  chapters: number
  words: number
  counts: { RH: number; TR: number; EM: number }
  files: Record<string, string>
}
interface Manifest {
  version: string
  generatedAt: string
  source: string
  books: number
  reports: Array<{ label: string; path: string; size: number }>
  entries: BookEntry[]
}

/** 兼容 GitHub Pages 子路径（/writer-simulator/）与 Cloudflare 根路径（/） */
const pathname = typeof window === 'undefined' ? '/' : window.location.pathname
const base = pathname.endsWith('/') ? pathname : pathname.slice(0, pathname.lastIndexOf('/') + 1)
const urlOf = (p: string) => base + encodeURI(p)

const FILE_LABELS: Record<string, string> = {
  '拆文报告.md': '拆文报告',
  '剧情/节奏.md': '节奏',
  '剧情/情绪模块.md': '情绪模块',
  '章节索引_钩子序列.json': '钩子序列',
  '人物.json': '人物表',
}

export function ChaiShuLibrary() {
  const [manifest, setManifest] = useState<Manifest | null>(null)
  const [error, setError] = useState('')
  const [query, setQuery] = useState('')
  const [genre, setGenre] = useState('全部')
  const [open, setOpen] = useState<string | null>(null)

  useEffect(() => {
    let alive = true
    fetch(urlOf('chai-shu/manifest.json'))
      .then(r => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`)
        return r.json()
      })
      .then((d: Manifest) => { if (alive) setManifest(d) })
      .catch(e => { if (alive) setError(String(e)) })
    return () => { alive = false }
  }, [])

  const genres = useMemo(() => {
    if (!manifest) return ['全部']
    const s = new Set(manifest.entries.map(b => (b.genre || '未分类').split('·')[0].trim()))
    return ['全部', ...Array.from(s).sort()]
  }, [manifest])

  const list = useMemo(() => {
    if (!manifest) return []
    const q = query.trim().toLowerCase()
    return manifest.entries.filter(b => {
      if (genre !== '全部' && (b.genre || '未分类').split('·')[0].trim() !== genre) return false
      if (!q) return true
      return [b.name, b.genre, ...Object.keys(b.files)]
        .join('\n').toLowerCase().includes(q)
    })
  }, [manifest, query, genre])

  const totalChapters = manifest?.entries.reduce((n, b) => n + b.chapters, 0) ?? 0
  const totalWords = manifest?.entries.reduce((n, b) => n + b.words, 0) ?? 0

  return (
    <div className="cs-root">
      <style>{CS_CSS}</style>
      <header className="cs-hero">
        <p className="cs-eyebrow">观澜书房 · 拆书库</p>
        <h1 className="cs-title">169 本长篇，拆成可检索的证据</h1>
        <p className="cs-sub">
          方法论来自开源项目 zenstory-ai/oh-story-claudecode 的 story-long-analyze。
          这里只托管<strong>派生报告</strong>（拆文报告 / 节奏 / 情绪模块 / 钩子序列 / 人物表），
          <strong>不含小说原文</strong>。证据等级：📖 采样点原文直读｜🔍 据章名/章位推断｜📊 全量实测。
        </p>
        {manifest && (
          <div className="cs-stats">
            <span><b>{manifest.books}</b> 本唯一长篇</span>
            <span><b>{totalChapters.toLocaleString()}</b> 章（索引口径）</span>
            <span><b>{(totalWords / 10000).toFixed(0)}</b> 万字</span>
            <span>RH {manifest.entries.reduce((n, b) => n + b.counts.RH, 0)} / TR {manifest.entries.reduce((n, b) => n + b.counts.TR, 0)} / EM {manifest.entries.reduce((n, b) => n + b.counts.EM, 0)}</span>
          </div>
        )}
      </header>

      {error && <p className="cs-error">清单加载失败：{error}</p>}
      {!manifest && !error && <p className="cs-hint">正在载入 manifest.json…</p>}

      {manifest && (
        <>
          <section className="cs-section">
            <h2 className="cs-h2">全局成果</h2>
            <div className="cs-reports">
              {manifest.reports.map(r => (
                <a className="cs-report" key={r.path} href={urlOf(r.path)} target="_blank" rel="noreferrer">
                  <span className="cs-report-name">{r.label}</span>
                  <span className="cs-report-size">{(r.size / 1024).toFixed(0)} KB</span>
                  <span className="cs-report-open">打开 ↗</span>
                </a>
              ))}
            </div>
          </section>

          <section className="cs-section">
            <h2 className="cs-h2">逐书报告 <span className="cs-count">{list.length} / {manifest.books}</span></h2>
            <div className="cs-filters">
              <input
                value={query}
                onChange={e => setQuery(e.target.value)}
                placeholder="搜书名 / 题材，例：穿书、悬疑、七十年代"
                aria-label="搜索拆书报告"
              />
              <select value={genre} onChange={e => setGenre(e.target.value)} aria-label="按题材筛选">
                {genres.map(g => <option key={g} value={g}>{g}</option>)}
              </select>
            </div>
            <div className="cs-table-wrap">
              <table className="cs-table">
                <thead>
                  <tr><th>书名</th><th>题材</th><th>章数</th><th>万字</th><th>RH/TR/EM</th><th>报告</th></tr>
                </thead>
                <tbody>
                  {list.map(b => (
                    <tr key={b.name} className={open === b.name ? 'cs-row-open' : ''}>
                      <td className="cs-name">{b.name}</td>
                      <td className="cs-genre">{b.genre}</td>
                      <td>{b.chapters}</td>
                      <td>{(b.words / 10000).toFixed(1)}</td>
                      <td>{b.counts.RH}/{b.counts.TR}/{b.counts.EM}</td>
                      <td>
                        <button className="cs-btn" onClick={() => setOpen(open === b.name ? null : b.name)}>
                          {open === b.name ? '收起' : '展开'}
                        </button>
                      </td>
                    </tr>
                  ))}
                  {open && list.find(b => b.name === open) && (
                    <tr className="cs-detail-row">
                      <td colSpan={6}>
                        <div className="cs-detail">
                          {Object.entries(list.find(b => b.name === open)!.files).map(([key, path]) => (
                            <a key={key} href={urlOf(path)} target="_blank" rel="noreferrer" className="cs-file">
                              {FILE_LABELS[key] || key} ↗
                            </a>
                          ))}
                        </div>
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
            <p className="cs-note">
              报告以 Markdown / JSON 原文在新标签打开；章数与万字为「索引口径」，含空章与纯作者栏章。
              清单生成于 {new Date(manifest.generatedAt).toLocaleString('zh-CN')}。
            </p>
          </section>
        </>
      )}
    </div>
  )
}

const CS_CSS = `
.cs-root{--cs-a:#c6a6f0;--cs-line:rgba(255,255,255,.10);--cs-ink:#d3d1c7;--cs-mute:#9a9892;
 background:#1a1a1a;color:var(--cs-ink);padding:28px clamp(16px,4vw,56px) 80px;
 font-family:-apple-system,BlinkMacSystemFont,"Segoe UI","PingFang SC","Microsoft YaHei",sans-serif;line-height:1.7}
.cs-root *{box-sizing:border-box}
.cs-hero{border-bottom:1px solid var(--cs-line);padding-bottom:24px;margin-bottom:30px}
.cs-eyebrow{margin:0 0 10px;font-size:12px;letter-spacing:.22em;color:var(--cs-a);font-weight:700}
.cs-title{margin:0 0 12px;font-family:Georgia,"Songti SC",serif;font-size:clamp(26px,3.4vw,40px);color:#e8e6dc}
.cs-sub{margin:0;max-width:900px;color:var(--cs-mute);font-size:14px}
.cs-sub strong{color:var(--cs-ink)}
.cs-stats{display:flex;gap:18px;flex-wrap:wrap;margin-top:18px;font-size:13px;color:var(--cs-mute)}
.cs-stats b{color:var(--cs-a);font-size:16px}
.cs-section{margin-bottom:34px}
.cs-h2{font-family:Georgia,"Songti SC",serif;font-size:18px;color:#e8e6dc;margin:0 0 14px}
.cs-count{font-family:Georgia,serif;font-size:13px;color:var(--cs-mute);font-weight:400;margin-left:8px}
.cs-reports{display:grid;grid-template-columns:repeat(3,1fr);gap:12px}
.cs-report{background:#232220;border:1px solid var(--cs-line);border-radius:6px;padding:14px 16px;text-decoration:none;color:var(--cs-ink);display:flex;flex-direction:column;gap:4px}
.cs-report:hover{border-color:var(--cs-a)}
.cs-report-name{font-weight:600}
.cs-report-size,.cs-report-open{font-size:12px;color:var(--cs-mute)}
.cs-report-open{color:var(--cs-a)}
.cs-filters{display:flex;gap:10px;margin-bottom:12px}
.cs-filters input{flex:1}
.cs-root input,.cs-root select{background:#232220;border:1px solid var(--cs-line);border-radius:6px;color:var(--cs-ink);padding:9px 11px;font-family:inherit;font-size:13px}
.cs-table-wrap{overflow-x:auto;border:1px solid var(--cs-line);border-radius:6px}
.cs-table{width:100%;border-collapse:collapse;font-size:13px}
.cs-table th,.cs-table td{padding:9px 12px;border-bottom:1px solid var(--cs-line);text-align:left}
.cs-table th{background:#232220;color:var(--cs-mute);font-weight:600;font-size:12px}
.cs-name{color:#e8e6dc}
.cs-genre,.cs-note,.cs-hint{color:var(--cs-mute);font-size:12px}
.cs-btn{background:transparent;border:1px solid var(--cs-line);color:var(--cs-a);border-radius:5px;padding:4px 10px;font-size:12px;cursor:pointer;font-family:inherit}
.cs-row-open{background:#232220}
.cs-detail-row td{background:#232220}
.cs-detail{display:flex;gap:8px;flex-wrap:wrap}
.cs-file{color:var(--cs-a);font-size:12px;text-decoration:none;border:1px solid var(--cs-line);border-radius:5px;padding:4px 10px}
.cs-file:hover{border-color:var(--cs-a)}
.cs-error{color:#f09595}
.cs-note{margin-top:10px}
@media(max-width:900px){.cs-reports{grid-template-columns:1fr}.cs-filters{flex-direction:column}}
`
