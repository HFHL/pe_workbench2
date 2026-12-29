import { importedTicker } from './importedModel'
import { snapshotFor } from './companyModels'
import { presetFor, watchFromText } from './routing'
import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import {
  IconArrowRight,
  IconCheck,
  IconChevronRight,
  IconMessages,
  IconFileText,
  IconSearch,
  IconX,
  IconRefresh,
} from '@tabler/icons-react'
import { legacyWork, useDesk } from './useDesk'
import { Intake } from './Intake'
import { ContextRail } from './AgentDesk'
import { catalog } from './organize'
import {
  addNote,
  addWatch,
  cancelJob,
  changeWatch,
  finalize,
  makeModel,
  memoText,
  modelBasis,
  record,
  validateModel,
  watchName,
} from './domain'
import type { Model, WatchRule, Project } from './types'
const Export = lazy(() => import('./Export'))
function Finder() {
  const [query, type] = useState('')
  const { state, open, openCompany, continueFrom, seeSource, recallMessage, close } = useDesk()
  const needle = query.toLowerCase().trim()
  const discussions = needle
    ? (state.dialogue ?? [])
        .filter(
          (m) =>
            m.owner &&
            [m.question, m.answer, m.title, m.scope].some((t) => t?.toLowerCase().includes(needle)),
        )
        .reverse()
    : []
  function recall(id: string) {
    close()
    recallMessage(id)
  }
  const hits = needle
    ? (state.entries ?? [])
        .slice()
        .reverse()
        .filter((e) =>
          [e.question, e.answer, e.title, ...e.subjects].some((v) => v.toLowerCase().includes(needle)),
        )
    : []
  const materials = needle
    ? catalog(state).filter((d) => [d.name, d.text].some((v) => v.toLowerCase().includes(needle)))
    : []
  const projects = state.projects.filter((p) =>
    [
      p.name,
      importedTicker(p) ?? snapshotFor(p)?.code,
      p.sector,
      p.goal,
      p.previous,
      ...Object.values(p.draft).filter((v) => typeof v === 'string'),
      ...p.docs.flatMap((d) => [d.name, d.text]),
      ...p.notes,
      ...p.watches.map((w) => w.metric),
    ]
      .join(' ')
      .toLowerCase()
      .includes(needle),
  )
  function select(p: Project) {
    if (p.personal) return openCompany(p.name)
    const match = p.docs.findIndex((d) => (d.name + ' ' + d.text).toLowerCase().includes(needle))
    if (needle && (importedTicker(p) ?? snapshotFor(p)?.code)?.toLowerCase().includes(needle))
      openCompany(p.name)
    else if (!needle || p.name.toLowerCase().includes(needle)) open(p)
    else if (p.notes.some((n) => n.toLowerCase().includes(needle))) open(p, 'notes')
    else if (match >= 0) open(p, 'sources', { source: match })
    else if (p.watches.some((w) => w.metric.toLowerCase().includes(needle))) open(p, 'follow')
    else open(p, 'draft')
  }
  return (
    <>
      <div className="search-box">
        <IconSearch />
        <input
          autoFocus
          value={query}
          aria-label="搜索研究记录和资料"
          placeholder="公司、股票代码、问题或资料"
          onChange={(e) => type(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
              if (discussions.length) recall(discussions[0].id)
              else if (hits.length) continueFrom(hits[0])
              else if (materials.length) seeSource(materials[0])
              else if (projects.length) select(projects[0])
            }
          }}
        />
      </div>
      {!discussions.length && !projects.length && !hits.length && !materials.length && (
        <p className="empty-text">没有匹配的内容。</p>
      )}
      {discussions.map((m) => (
        <button className="list-row" key={m.id} onClick={() => recall(m.id)}>
          <IconMessages />
          <div>
            <h3>
              {m.scope} · {m.question || m.title}
            </h3>
            <p>{m.answer}</p>
          </div>
          <IconChevronRight />
        </button>
      ))}
      {hits.map((h) => (
        <button className="list-row" key={h.id} onClick={() => continueFrom(h)}>
          <IconMessages />
          <div>
            <h3>{h.question || h.title}</h3>
            <p>{h.answer}</p>
          </div>
          <IconChevronRight />
        </button>
      ))}
      {materials.map((d) => (
        <button className="list-row" key={d.ref} onClick={() => seeSource(d)}>
          <IconFileText />
          <div>
            <h3>{d.name}</h3>
            <p>{d.location}</p>
          </div>
          <IconChevronRight />
        </button>
      ))}
      {projects.map((p) => (
        <button className="list-row" key={p.id} onClick={() => select(p)}>
          <IconFileText />
          <div>
            <h3>
              {p.name} {importedTicker(p) ?? snapshotFor(p)?.code}
            </h3>
            <p>{p.draft.title}</p>
          </div>
          <IconChevronRight />
        </button>
      ))}
    </>
  )
}
function Footer({ label = '保存', disabled = false }: { label?: string; disabled?: boolean }) {
  const { close } = useDesk()
  return (
    <div className="form-actions">
      <button className="plain" type="button" onClick={close}>
        取消
      </button>
      <button className="primary" disabled={disabled}>
        {label}
        <IconCheck />
      </button>
    </div>
  )
}

function Private() {
  const { p: current, state, overlay, panel, inputText, setInputText, notify } = useDesk()
  const [owner, setOwner] = useState(overlay?.owner ?? current.id)
  const p = state.projects.find((item) => item.id === owner) ?? current
  const [note, set] = useState(overlay?.text || '')
  const i = overlay?.index
  const [deleting, ask] = useState(false)
  return (
    <form
      className="standard-form"
      onSubmit={(e) => {
        e.preventDefault()
        const notes =
          i == null
            ? addNote(p, note).notes
            : deleting
              ? p.notes.filter((_, j) => j !== i)
              : p.notes.map((s, j) => (j === i ? note.trim() : s))
        panel('notes', undefined, { ...p, notes })
        notify(deleting ? '已删除备注' : '已保存个人备注')
        if (i == null && overlay?.text === inputText) setInputText('')
      }}
    >
      <p>仅供自己查看，导出时自动排除。不会写进对话和工作稿。</p>
      {i == null && state.projects.length > 1 ? (
        <label>
          记录到
          <select value={p.id} onChange={(event) => setOwner(event.target.value)}>
            {state.projects.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
              </option>
            ))}
          </select>
        </label>
      ) : (
        <p>{p.name} · 个人备注</p>
      )}
      <label>
        备注
        <textarea
          disabled={deleting}
          autoFocus
          maxLength={1800}
          rows={5}
          value={note}
          onChange={(e) => set(e.target.value)}
        />
      </label>
      {i != null && (
        <button type="button" className="text-link" onClick={() => ask(!deleting)}>
          {deleting ? '保留备注' : '删除这条备注'}
        </button>
      )}
      <Footer label={deleting ? '确认删除' : '保存'} disabled={!note.trim()} />
    </form>
  )
}

const labels: Record<keyof Model, string> = {
  revenue: '收入（亿元）',
  base: '毛利率（%）',
  costs: '费用率（%）',
  tax: '税率（%）',
  pe: '市盈率（倍）',
  shares: '股本（亿股）',
}
function ModelForm() {
  const { p, panel, notify } = useDesk()
  const [m, set] = useState<Model>(p.model || makeModel())
  return (
    <form
      className="standard-form"
      onSubmit={(e) => {
        e.preventDefault()
        const assumption = p.model && p.assumption > m.costs ? p.assumption : m.base
        const next = { ...p, model: m, assumption }
        panel(
          'model',
          undefined,
          record(next, '', '已更新测算副本。' + modelBasis(m) + '已写入稿件的历史情景保持不变。', 'model'),
        )
        notify('已更新测算副本')
      }}
    >
      <p className="small">输入次年全年假设。仅更新当前测算副本，保留原始证据与已写入的稿件。</p>
      <div className="field-grid">
        {(Object.keys(labels) as (keyof Model)[]).map((k) => (
          <label key={k}>
            {labels[k]}
            <input
              value={Number.isFinite(m[k]) ? m[k] : ''}
              required
              min={0}
              max={['tax', 'costs', 'base'].includes(k) ? 100 : 1000000}
              step="any"
              type="number"
              onChange={(e) => set({ ...m, [k]: e.target.valueAsNumber })}
            />
          </label>
        ))}
      </div>
      {!validateModel(m) && (
        <p className="small">收入、股本、市盈率需要大于零，毛利率高于费用率，税率低于 100%。</p>
      )}
      <Footer label="更新测算" disabled={!validateModel(m)} />
    </form>
  )
}
function WatchForm() {
  const { p, state, overlay, open, notify, route } = useDesk()
  const [projectId, select] = useState(overlay?.owner ?? p.id)
  const project = state.projects.find((item) => item.id === projectId) ?? p
  const origin = project.watches.find((w) => w.id === overlay?.watchId)
  const firms = project.subjects && project.subjects.length > 1 ? project.subjects : []
  const currentName = origin && firms.find((n) => origin.metric.startsWith(n + ' · '))
  const [firm, chooseFirm] = useState(
    currentName ?? (route.company && firms.includes(route.company) ? route.company : firms[0]),
  )
  const [rule, edit] = useState<WatchRule>(() => {
    if (!origin) return watchFromText(project, overlay?.text || '')
    const { metric, direction, threshold, weeks, frequency, unit } = origin
    return {
      metric: currentName ? metric.slice(currentName.length + 3) : metric,
      direction,
      threshold,
      weeks,
      frequency,
      unit,
    }
  })
  const valid =
    rule.metric.trim() &&
    Number.isFinite(rule.threshold) &&
    rule.weeks > 0 &&
    Number.isInteger(rule.weeks) &&
    rule.weeks <= 104
  return (
    <form
      className="standard-form"
      onSubmit={(e) => {
        e.preventDefault()
        const clean = { ...rule, metric: (firms.length ? firm + ' · ' : '') + rule.metric.trim() }
        const next = origin
          ? changeWatch(project, origin.id, { ...clean, created: Date.now(), enabled: true })
          : addWatch(project, clean)
        const id = origin?.id ?? next.watches.at(-1)?.id
        open(
          record(
            next,
            '',
            '已保存模拟跟踪规则。' +
              clean.frequency +
              '检查一次，' +
              watchName(clean) +
              ' 时提醒，持续 ' +
              clean.weeks +
              ' 周。',
            'follow',
          ),
          'follow',
          { watchId: id },
        )
        notify('规则已保存，可以预演下一次检查')
      }}
    >
      {!origin && route.view !== 'project' && !overlay?.owner && (
        <label>
          跟踪对象
          <select
            value={project.id}
            onChange={(e) => {
              const chosen = state.projects.find((x) => x.id === e.target.value)!
              select(chosen.id)
              chooseFirm(chosen.subjects?.[0] ?? '')
              edit(presetFor(chosen))
            }}
          >
            {state.projects.map((x) => (
              <option value={x.id} key={x.id}>
                {x.name}
              </option>
            ))}
          </select>
        </label>
      )}
      {firms.length > 0 && (
        <label>
          关注公司
          <select value={firm} onChange={(e) => chooseFirm(e.target.value)}>
            {firms.map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </select>
        </label>
      )}
      <label>
        关注指标
        <input
          value={rule.metric}
          maxLength={42}
          required
          onChange={(e) => edit({ ...rule, metric: e.target.value })}
        />
      </label>
      <div className="field-grid three">
        <label>
          提醒条件
          <select
            value={rule.direction}
            onChange={(e) => edit({ ...rule, direction: e.target.value as 'lt' | 'gt' })}
          >
            <option value="lt">低于</option>
            <option value="gt">高于</option>
          </select>
        </label>
        <label>
          阈值
          <input
            type="number"
            min={-1000000}
            max={1000000}
            step="any"
            required
            value={Number.isFinite(rule.threshold) ? rule.threshold : ''}
            onChange={(e) => edit({ ...rule, threshold: e.target.valueAsNumber })}
          />
        </label>
        <label>
          单位
          <input value={rule.unit} maxLength={8} onChange={(e) => edit({ ...rule, unit: e.target.value })} />
        </label>
      </div>
      <div className="field-grid">
        <label>
          频率
          <select
            value={rule.frequency}
            onChange={(e) => edit({ ...rule, frequency: e.target.value as WatchRule['frequency'] })}
          >
            <option>每天</option>
            <option>每周</option>
            <option>每月</option>
          </select>
        </label>
        <label>
          持续周数
          <input
            type="number"
            required
            min={1}
            max={104}
            value={rule.weeks || ''}
            onChange={(e) => edit({ ...rule, weeks: e.target.valueAsNumber })}
          />
        </label>
      </div>
      <p className="small">
        {origin ? '保存后重新计算跟踪周期并启用规则。' : ''}
        演示只在本机模拟提醒，不连接真实信源，也不改动模型。
      </p>
      <Footer label="保存跟踪" disabled={!valid} />
    </form>
  )
}

function DeleteCompanyForm() {
  const { overlay, changeMembership } = useDesk()
  const name = overlay!.text!
  return (
    <form
      className="standard-form"
      onSubmit={(e) => {
        e.preventDefault()
        changeMembership(name, true)
      }}
    >
      <p>从综合看板、标的列表和最近研究中删除「{name}」？</p>
      <p className="small">资料、对话、工作稿和跟踪规则都会保留。可在「研究标的」的「已删除」中恢复。</p>
      <Footer label="确认删除" />
    </form>
  )
}

function Confirm() {
  const { p, overlay, panel, notify, reset, state } = useDesk()
  const mode = overlay?.text
  const title =
    mode === 'release'
      ? '确认定稿'
      : mode === 'remove'
        ? '删除规则'
        : mode === 'cancel'
          ? '确认取消'
          : '重置演示'
  return (
    <form
      className="standard-form"
      onSubmit={(e) => {
        e.preventDefault()
        if (mode === 'release') {
          panel(
            'draft',
            undefined,
            record(
              finalize(p),
              '',
              '已保存第 ' +
                (p.releases.length + 1) +
                ' 版' +
                p.draft.kind +
                '。下一步可以导出，或设定后续跟踪。',
              'follow',
            ),
          )
          notify('定稿已保留 · V' + (p.releases.length + 1))
        } else if (mode === 'cancel') panel('job', undefined, cancelJob(p))
        else if (mode === 'remove')
          panel('follow', undefined, { ...p, watches: p.watches.filter((w) => w.id !== overlay?.watchId) })
        else reset()
      }}
    >
      {mode === 'release' ? (
        <>
          <h3>{p.draft.title}</h3>
          <p>
            把当前{p.draft.kind}保存为 V{p.releases.length + 1}
            。之后的改动将保留为新草稿，你可以随时恢复这一版。
          </p>
          <p className="small">个人备注不会写入稿件。不会修改估值模型或向任何人发送。</p>
        </>
      ) : (
        <p>
          {mode === 'cancel'
            ? '取消本次研究任务？稿件和现有材料会保留。'
            : mode === 'remove'
              ? '删除这条跟踪规则和检查记录？删除后无法恢复。'
              : state.personal
                ? '恢复至长鑫科技的历史对话和原件，清除本轮演示的上传、对话、任务及提醒。常规工作区和磁盘文件会保留。'
                : '将停止目录监测，清除本版原型的对话、上传原件、公告核对记录及提醒、偏好和草稿。磁盘文件、审批历史和旧版只读记录保留。此操作无法撤销。'}
        </p>
      )}
      <Footer label={title} />
    </form>
  )
}
function Help() {
  const { show, state } = useDesk()
  const [history] = useState(legacyWork)
  if (state.personal)
    return (
      <div className="help-text">
        <p>
          这是独立的本地演示。长鑫的历史对话是演示记录，模型、框架与财报来自本机原件。研究基准日为 2026 年 12
          月 28 日。
        </p>
        <p>
          把腾讯的原模型拖到助理，直接回复你想看的问题。投资框架单独整理。说「更新腾讯的估值模型」后，可在通知中心的「进行中」查看委托。约
          90 秒后，助理会发来本机已复核的新版和验收报告，原表保留。
        </p>
        <p>
          对话使用本地规则。跟踪使用已保存的披露，不联网抓取公告。演示页面保持打开时可收到提醒，重开后继续未完成任务。
        </p>
        <div className="form-actions">
          <button className="outline" onClick={() => show('confirm', { text: 'reset' })}>
            重置演示
          </button>
        </div>
      </div>
    )
  return (
    <div className="help-text">
      <p>
        这是一个本地交互原型。助理通过公司名称、文件内容和前文线索来整理资料。当前聚焦 A
        股。长鑫科技的历史每股收益采用三季报披露值。估值基于 2026-11-23
        原模型，按公告股本在本地重新测算。未改动 Excel。行情为 2026-12-21 不复权收盘快照，长鑫科技来自
        WeStock，腾讯控股来自腾讯证券。跟踪为模拟操作。
      </p>
      <h3>可以这样试</h3>
      <ol>
        <li>直接说「关注长鑫科技」或把文件拖进工作区。切换页面时，助理会保留未发送的内容。</li>
        <li>问「长鑫科技的估值为什么下调」，点开引用查看公告和计算依据。</li>
        <li>说「打开工作稿」，选中一段后说「预览精简这段」。回复「采用这版」后仍可说「撤销刚才的修改」。</li>
        <li>说「后台核对最新财报」，继续编辑或切换公司。收到提示后说「查看任务结果」，再决定是否追加。</li>
        <li>
          说「整理成研究报告」「定稿」「确认定稿」「导出 Word」。也可以说「每天收盘价低于 39
          元提醒我」来模拟跟踪。
        </li>
        <li>仅需存档时，在输入框的加号菜单中选择「只保存资料」。文件保存在资料库，稍后可以一起提问。</li>
      </ol>
      <p>按 / 展开助理，Esc 收起，⌘ K 或 Ctrl K 搜索。按住麦克风使用浏览器本机听写。</p>
      <p>
        助理只使用本地规则，例如精简重复句和替换指定文字。资料、选区和稿件不发往外部模型。上传的原件、文字索引和操作记录保存在当前浏览器。
      </p>
      {!!history.length && (
        <details className="legacy-work">
          <summary>旧版示例中的个人记录 · 只读</summary>
          {history.map((p) => (
            <details key={p.id}>
              <summary>{p.name} · 旧版模拟数据</summary>
              {!!p.notes.length && (
                <details>
                  <summary>个人备注</summary>
                  <p>{p.notes.join('\n')}</p>
                </details>
              )}
              <details>
                <summary>工作稿</summary>
                <p>{memoText(p)}</p>
              </details>
              {p.releases.map((v, i) => (
                <details key={i}>
                  <summary>定稿 V{i + 1}</summary>
                  <p>{memoText({ ...p, draft: v.draft })}</p>
                </details>
              ))}
              {[...p.past, ...p.future].map((draft, i) => (
                <details key={'edit' + i}>
                  <summary>编辑记录 {i + 1}</summary>
                  <p>{memoText({ ...p, draft })}</p>
                </details>
              ))}
              {p.turns
                .filter((t) => t.question)
                .map((t, i) => (
                  <details key={'ask' + i}>
                    <summary>{t.question}</summary>
                    <p>{t.answer}</p>
                  </details>
                ))}
            </details>
          ))}
        </details>
      )}
      <div className="form-actions">
        <button className="plain" onClick={() => show('confirm', { text: 'reset' })}>
          <IconRefresh />
          重置演示
        </button>
        <button className="primary" onClick={() => show('attach')}>
          添加资料
          <IconArrowRight />
        </button>
      </div>
    </div>
  )
}
export function Modals() {
  const { overlay, close, active } = useDesk()
  const type = overlay!.type
  const titles = {
    deleteCompany: '删除研究标的',
    connections: '本次整理',
    attach: overlay?.replay ? '回放导入' : '添加资料',
    search: '搜索研究',
    help: '关于投研助理',
    export: '导出成果',
    model: '估值假设',
    watch: overlay?.watchId ? '编辑跟踪' : '添加跟踪',
    private: '个人备注',
    confirm: overlay?.text === 'release' ? '定稿前确认' : '请确认',
    reset: '重置演示',
  }
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const el = ref.current!
    el.showModal()
    const first = el.querySelector<HTMLElement>(
      'input:not([type=hidden]):not([type=file]):not([readonly]),textarea:not([readonly])',
    )
    first?.focus({ preventScroll: true })
    return () => el.close()
  }, [])
  return (
    <dialog
      className={'modal modal-' + type}
      aria-labelledby="modal-title"
      ref={ref}
      onCancel={(e) => {
        e.preventDefault()
        close()
      }}
      onClick={(e) => {
        if (e.target === ref.current && ['search', 'help', 'export', 'connections'].includes(type)) close()
      }}
    >
      <div className="modal-content">
        <div className="modal-title">
          <h2 id="modal-title">{titles[type]}</h2>
          <button aria-label="关闭" className="icon-btn" onClick={close}>
            <IconX />
          </button>
        </div>
        <div className="modal-body">
          {type === 'deleteCompany' ? (
            <DeleteCompanyForm />
          ) : type === 'connections' && active ? (
            <ContextRail entry={active} />
          ) : type === 'attach' ? (
            <Intake />
          ) : type === 'search' ? (
            <Finder />
          ) : type === 'private' ? (
            <Private />
          ) : type === 'watch' ? (
            <WatchForm />
          ) : type === 'export' ? (
            <Suspense fallback={<p>正在准备成果…</p>}>
              <Export />
            </Suspense>
          ) : type === 'model' ? (
            <ModelForm />
          ) : type === 'help' ? (
            <Help />
          ) : (
            <Confirm />
          )}
        </div>
      </div>
    </dialog>
  )
}
