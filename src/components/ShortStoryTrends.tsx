import { useState } from 'react'
import {
  SHORT_STORY_DEFINITION, SHORT_STORY_SOURCE, SHORT_STORY_TRENDS,
  SHORT_STORY_GLOBAL_RULES,
} from '../data/shortStoryTrends'

/* ============================================================
   短故事改编风向：2026-11 番茄官方 four-track 指南的本地知识页。
   短故事定义（用户口径）：1–2 万字。
   ============================================================ */

export function ShortStoryTrends() {
  const [active, setActive] = useState(SHORT_STORY_TRENDS[0].key)
  const [copied, setCopied] = useState(false)
  const track = SHORT_STORY_TRENDS.find(t => t.key === active) ?? SHORT_STORY_TRENDS[0]

  const copyPrompt = async () => {
    const text = `${track.promptText}\n\n全局约束：\n${SHORT_STORY_GLOBAL_RULES.map((r, i) => `${i + 1}. ${r}`).join('\n')}`
    try {
      await navigator.clipboard.writeText(text)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 2000)
    } catch {
      setCopied(false)
    }
  }

  return (
    <div className="st-root">
      <style>{ST_CSS}</style>
      <header className="st-hero">
        <p className="st-eyebrow">观澜书房 · 短故事风向</p>
        <h1 className="st-title">1–2 万字，写给改编的故事</h1>
        <p className="st-sub">
          短故事定义：<strong>{SHORT_STORY_DEFINITION}</strong>。
          本页收录 {SHORT_STORY_SOURCE.publisher}《{SHORT_STORY_SOURCE.title}》
          （{SHORT_STORY_SOURCE.date}，阅读量 {SHORT_STORY_SOURCE.reads}）的四个赛道判定与创作建议。
          导语仅摘开篇数句作风格样本，完整案例请回原文阅读。
        </p>
        <p className="st-auto">
          自动匹配：在【篇幅】画布写「短故事 / 1–2 万字」，或在脑洞页选「短故事」体量，
          后续整本生成、章节写作、精修、续写与体检都会自动带上本页硬约束（不改写你的画布内容）。
        </p>
        <a className="st-source" href={SHORT_STORY_SOURCE.url} target="_blank" rel="noreferrer">查看原文 ↗</a>
      </header>

      <section className="st-section">
        <h2 className="st-h2">四条赛道</h2>
        <div className="st-tabs">
          {SHORT_STORY_TRENDS.map(t => (
            <button
              key={t.key}
              className={`st-tab ${active === t.key ? 'on' : ''}`}
              onClick={() => setActive(t.key)}
            >
              <span className="st-tab-media">{t.media} · {t.audience}</span>
              <b>{t.genre}</b>
              <span className="st-tab-persona">人设：{t.persona}</span>
            </button>
          ))}
        </div>

        <div className="st-track">
          <div className="st-track-head">
            <div>
              <h3>{track.media}{track.audience}：「{track.genre}」×「{track.persona}」</h3>
              <p>近期高分改编作品的题材与人设偏好，来自原文对爆款 case 的归纳。</p>
            </div>
            <button className="st-copy" onClick={copyPrompt}>{copied ? '已复制' : '复制写作约束'}</button>
          </div>

          <h4 className="st-sub-h">优秀改编案例</h4>
          {track.cases.map(c => (
            <article className="st-case" key={c.title}>
              <h5>{c.title} <span>{c.original}</span></h5>
              <blockquote>{c.leadExcerpt}</blockquote>
              <ul>
                {c.highlights.map((h, i) => <li key={i}>{h}</li>)}
              </ul>
            </article>
          ))}

          <h4 className="st-sub-h">创作建议（改编风向 tips）</h4>
          <ol className="st-tips">
            {track.tips.map((t, i) => <li key={i}>{t}</li>)}
          </ol>
        </div>
      </section>

      <section className="st-section">
        <h2 className="st-h2">全赛道通用约束</h2>
        <ol className="st-tips st-global">
          {SHORT_STORY_GLOBAL_RULES.map((r, i) => <li key={i}>{r}</li>)}
        </ol>
        <p className="st-note">以上「通用约束」是在四条赛道 tips 之上按 1–2 万字体量补的收口规则，不是原文逐字摘录。</p>
      </section>
    </div>
  )
}

const ST_CSS = `
.st-root{--st-a:#e8c878;--st-line:rgba(255,255,255,.10);--st-ink:#d3d1c7;--st-mute:#9a9892;
 background:#1a1a1a;color:var(--st-ink);padding:28px clamp(16px,4vw,56px) 80px;
 font-family:-apple-system,BlinkMacSystemFont,"Segoe UI","PingFang SC","Microsoft YaHei",sans-serif;line-height:1.7}
.st-root *{box-sizing:border-box}
.st-hero{border-bottom:1px solid var(--st-line);padding-bottom:24px;margin-bottom:30px}
.st-eyebrow{margin:0 0 10px;font-size:12px;letter-spacing:.22em;color:var(--st-a);font-weight:700}
.st-title{margin:0 0 12px;font-family:Georgia,"Songti SC",serif;font-size:clamp(26px,3.4vw,40px);color:#e8e6dc}
.st-sub{margin:0;max-width:900px;color:var(--st-mute);font-size:14px}
.st-sub strong{color:var(--st-a)}
.st-auto{margin:10px 0 0;font-size:12px;color:var(--st-a);background:#26241f;border-left:3px solid var(--st-a);padding:8px 12px;max-width:900px}
.st-source{display:inline-block;margin-top:14px;color:var(--st-a);font-size:13px;text-decoration:none}
.st-section{margin-bottom:34px}
.st-h2{font-family:Georgia,"Songti SC",serif;font-size:18px;color:#e8e6dc;margin:0 0 14px}
.st-tabs{display:grid;grid-template-columns:repeat(4,1fr);gap:10px;margin-bottom:18px}
.st-tab{background:#232220;border:1px solid var(--st-line);border-radius:6px;padding:12px;color:var(--st-ink);text-align:left;cursor:pointer;font-family:inherit;display:flex;flex-direction:column;gap:4px}
.st-tab:hover{border-color:var(--st-a)}
.st-tab.on{border-color:var(--st-a);background:#2a2823}
.st-tab-media{font-size:11px;color:var(--st-a)}
.st-tab b{font-size:14px;color:#e8e6dc}
.st-tab-persona{font-size:11px;color:var(--st-mute)}
.st-track{background:#232220;border:1px solid var(--st-line);border-radius:6px;padding:18px 20px}
.st-track-head{display:flex;justify-content:space-between;gap:14px;align-items:flex-start;flex-wrap:wrap;margin-bottom:16px}
.st-track-head h3{margin:0 0 4px;font-size:16px;color:#e8e6dc}
.st-track-head p{margin:0;font-size:12px;color:var(--st-mute)}
.st-copy{background:var(--st-a);color:#1a1a1a;border:0;border-radius:5px;padding:7px 14px;font-size:12px;font-weight:700;cursor:pointer;font-family:inherit}
.st-sub-h{font-size:14px;color:var(--st-a);margin:20px 0 10px;border-bottom:1px solid var(--st-line);padding-bottom:6px}
.st-case{background:#1e1d1b;border:1px solid var(--st-line);border-radius:6px;padding:14px 16px;margin-bottom:12px}
.st-case h5{margin:0 0 8px;font-size:14px;color:#e8e6dc}
.st-case h5 span{font-size:11px;color:var(--st-mute);font-weight:400;margin-left:6px}
.st-case blockquote{margin:0 0 10px;padding:10px 14px;border-left:3px solid var(--st-a);background:#26241f;color:var(--st-ink);font-size:13px}
.st-case ul,.st-tips{margin:0;padding-left:20px;font-size:12.5px;color:var(--st-ink)}
.st-case li,.st-tips li{margin-bottom:6px}
.st-global{background:#232220;border:1px solid var(--st-line);border-radius:6px;padding:16px 16px 16px 36px}
.st-note{font-size:12px;color:var(--st-mute);margin-top:10px}
@media(max-width:900px){.st-tabs{grid-template-columns:repeat(2,1fr)}}
`
