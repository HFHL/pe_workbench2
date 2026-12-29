import { useState } from 'react'
import { IconArrowRight, IconBrain, IconChevronRight, IconCheck, IconNotes } from '@tabler/icons-react'
import { useDesk } from './useDesk'
import { defaults } from './examples'
export function Memory() {
  const { state, settings, notify, open } = useDesk()
  const [v, set] = useState(state.settings)
  const dirty = JSON.stringify(v) !== JSON.stringify(state.settings)
  const [q, filter] = useState('')
  return (
    <main className="wrap list-view memory">
      <div className="headline">
        <div>
          <div className="eyebrow">
            <IconBrain />
            你的投研助理
          </div>
          <h1>偏好与记忆</h1>
        </div>
      </div>
      <p className="lede">助理会沿用你关心的指标和写作习惯。偏好和研究记录仅保存在当前浏览器。</p>
      <div className="memory-layout">
        <form
          className="memory-form"
          onSubmit={(e) => {
            e.preventDefault()
            settings(v)
            notify('偏好已保存，后续研究会沿用')
          }}
        >
          <label>
            如何称呼你
            <input
              placeholder="选填"
              value={v.name}
              maxLength={10}
              onChange={(e) => set({ ...v, name: e.target.value })}
            />
          </label>
          <label>
            研究框架
            <textarea
              rows={3}
              value={v.focus}
              maxLength={240}
              onChange={(e) => set({ ...v, focus: e.target.value })}
            />
          </label>
          <label>
            写作偏好
            <textarea
              rows={2}
              value={v.preference}
              maxLength={180}
              onChange={(e) => set({ ...v, preference: e.target.value })}
            />
          </label>
          <label>
            默认交付形式
            <select value={v.format} onChange={(e) => set({ ...v, format: e.target.value as typeof v.format })}>
              <option>晨会稿</option>
              <option>研究报告</option>
            </select>
          </label>
          <label className="check-label">
            <input type="checkbox" checked={v.quiet} onChange={(e) => set({ ...v, quiet: e.target.checked })} />
            仅在达到跟踪条件时提醒
          </label>
          <div className="form-actions">
            <button type="button" className="plain" onClick={() => set(defaults)}>
              恢复默认设置
            </button>
            <button className="primary" disabled={!dirty || !v.focus.trim() || !v.preference.trim()}>
              <IconCheck />
              保存偏好
            </button>
          </div>
        </form>
        <section>
          <h2>之前的判断</h2>
          <input
            className="memory-search"
            placeholder="查找判断或个人备注"
            value={q}
            onChange={(e) => filter(e.target.value)}
            aria-label="查找判断或个人备注"
          />
          {state.projects
            .filter((p) =>
              [p.name, p.previous, ...p.notes, ...p.releases.map((r) => r.draft.body)].some((s) =>
                s.includes(q.trim()),
              ),
            )
            .map((p) => (
              <div className="memory-project" key={p.id}>
                <button onClick={() => open(p, p.releases.length ? 'versions' : 'analysis')}>
                  {p.name}
                  <IconChevronRight size={16} />
                </button>
                <p>{p.releases.at(-1)?.draft.body || p.previous || p.goal}</p>
                <div className="inline-links">
                  <button onClick={() => open(p, 'notes')}>
                    <IconNotes />
                    个人备注 {p.notes.length}
                  </button>
                  <button onClick={() => open(p, 'versions')}>
                    定稿 {p.releases.length}
                    <IconArrowRight />
                  </button>
                </div>
              </div>
            ))}
        </section>
      </div>
    </main>
  )
}
