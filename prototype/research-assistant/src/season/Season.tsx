import { workspaceKey } from '../viewer/originals'
import { filingEvidence } from './pool/extract'
import { useLayoutEffect, useSyncExternalStore, useRef, useState } from 'react'
import { IconMenu2, IconChevronLeft } from '@tabler/icons-react'
import { useDesk } from '../useDesk'
import { DeskActions } from '../Dashboard'
import type { BookProps, Case, Inputs, Notice, Source } from './api'
import { Workbook } from './book/Workbook'
import { Intake } from './pool/Intake'
import { snapshot, subscribe, stillBound } from './pool/monitor'
import { ModelReview } from './review/ModelReview'
import { answer, latest, openReview, head, version as labelVersion } from './review/history'
import { Forecast } from './Forecast'
import { apply, buildCase, changesFrom, pct, requestEdit, runDCF, sample } from './dcf'
import './season.css'

const titles = {
  model: '三表与估值',
  excel: 'Excel 底稿',
  review: '审批与版本',
}
const selectedKey = workspaceKey('workbench.season.open.v1')
function restoreDemo() {
  let id: string | null = null
  try {
    id = localStorage.getItem(selectedKey)
  } catch {}
  return snapshot().demo.rows.find((r) => r.id === id)?.notice ?? sample
}
function openDemo(notice: Notice) {
  const model = buildCase(notice)
  const { inputs: base, version } = latest(model)
  const draft = version === 'v1.0' ? apply(base, model.changes) : base
  return { model, base, version, draft, notice }
}

export default function AnalysisTools() {
  const {
    tool: section,
    go,
    toggleNav,
    recentFirms,
    seeSource,
    archiveSources,
    setToolLabel,
    toolAction,
    workbookFile,
    setWorkbookFile,
    reply,
    modelLink,
    setModelLink,
  } = useDesk()
  const active = !!section
  const bookReview = section === 'book-review'
  const tab = bookReview ? 'review' : section
  const [forecast, setForecast] = useState(() => openDemo(restoreDemo()))
  const { model, base, version, draft, notice } = forecast
  const [focus, locate] = useState('')
  const [pending, stage] = useState<Case>()
  const [bound, bind] = useState<{ file: File; notice?: Notice }>()
  const attached = bound?.file === workbookFile ? bound?.notice : undefined
  const localRows = useSyncExternalStore(subscribe, () => snapshot().local.rows)
  // Only newly accepted originals enter the archive. Never re-import old
  // filing history after a reset, or duplicate a document when editing a model.
  const previousRows = useRef(localRows)
  useLayoutEffect(() => {
    if (previousRows.current === localRows) return
    const before = new Set(
      previousRows.current.flatMap((row) => row.packets.map((p) => row.name + '|' + p.sample.original?.id)),
    )
    const added = localRows.flatMap((row) =>
      row.packets
        .filter((p) => p.sample.original && !before.has(row.name + '|' + p.sample.original.id))
        .map((p) => filingEvidence(p, row.name)),
    )
    previousRows.current = localRows
    if (added.length) archiveSources(added)
  }, [localRows])
  const stale = !!attached && !attached.demo && !localRows.some((row) => row.id === attached.id)
  const [book, register] = useState<Case>()
  const [confirmed, setConfirmed] = useState<BookProps['confirmed']>()
  const [selection, select] = useState('')
  const [command, submit] = useState<BookProps['command']>()
  const [inspect, inspectBook] = useState<BookProps['inspect']>()
  const seq = useRef(0)
  const [linkVersion, setLinkVersion] = useState<string>()
  const [missing, setMissing] = useState(false)
  const scroller = useRef<HTMLDivElement>(null)
  const onBook = tab === 'excel' || bookReview
  const current = onBook ? book : model
  const title = onBook
    ? [book?.title || 'Excel 底稿', confirmed?.version, tab === 'excel' ? selection : '审批']
        .filter(Boolean)
        .join(' · ')
    : [notice.name + '（演示）', version, tab === 'review' ? '审批' : focus || '三表与估值'].join(' · ')
  useLayoutEffect(() => {
    if (active) setToolLabel(title)
  }, [active, title, setToolLabel])
  useLayoutEffect(() => {
    if (active && scroller.current) scroller.current.scrollTop = 0
  }, [active, section])
  useLayoutEffect(() => {
    register(undefined)
    setConfirmed(undefined)
    select('')
    inspectBook(undefined)
    submit(undefined)
    stage(undefined)
  }, [workbookFile])
  useLayoutEffect(() => {
    if (!active || tab !== 'review') {
      setLinkVersion(undefined)
      setMissing(false)
      return
    }
    if (!modelLink) return
    setModelLink(undefined)
    let target = current
    if (modelLink.id !== target?.id && !modelLink.book) {
      const match = [
        sample,
        ...(modelLink.demoNotice?.demo ? [modelLink.demoNotice] : []),
        ...snapshot().demo.rows.map((r) => r.notice),
      ].find((n) => buildCase(n).id === modelLink.id)
      if (match) {
        const restored = openDemo(match)
        setForecast(restored)
        target = restored.model
        try {
          localStorage.setItem(selectedKey, match.id)
        } catch {}
      }
    }
    stage(undefined)
    setMissing(
      target?.id !== modelLink.id ||
        !openReview(target).versions.some((_, i) => labelVersion(i) === modelLink.version),
    )
    setLinkVersion(modelLink.version)
  }, [modelLink, tab, active, setModelLink])
  async function openExample() {
    const { forecastFile } = await import('./forecastFile')
    const file = new File(
      [new Uint8Array(forecastFile(notice, base, version))],
      notice.name + '-演示估值-' + version + '.xlsx',
    )
    openBook(file, notice)
  }
  function openBook(file: File, n?: Notice) {
    bind({ file, notice: n })
    setWorkbookFile(file)
    go('files', 'excel')
  }
  function change(inputs: Inputs) {
    stage(undefined)
    setForecast({ ...forecast, draft: inputs })
  }
  function review(next?: Case) {
    if (onBook) {
      stage(
        next
          ? { ...next, stillValid: () => !attached || attached.demo || stillBound(attached.id) }
          : pending?.id === book?.id
            ? pending
            : book,
      )
      go('files', 'book-review')
    } else {
      const changes = changesFrom(base, draft, notice)
      // Keep the video's alternative growth assumption outside the default trial.
      if (
        version === 'v1.0' &&
        changes.length === 2 &&
        changes.every((c) => c.ref.endsWith('12')) &&
        draft['DCF!C5'] > 0.03
      ) {
        const [alternative] = changesFrom(base, { ...base, 'DCF!C6': 0.03 }, notice)
        if (alternative) changes.push({ ...alternative, optional: true })
      }
      stage({ ...model, baseVersion: version, changes })
      go('dashboard', 'review')
    }
  }
  const reviewing =
    !(bookReview && stale) && pending && pending.id === current?.id
      ? pending
      : current && { ...current, changes: [] }
  function confirmedInputs(inputs: Inputs, v: string) {
    stage(undefined)
    if (bookReview && book) setConfirmed({ id: book.id, inputs, version: v })
    else setForecast({ ...forecast, base: inputs, version: v, draft: inputs })
  }
  function source(s: Source) {
    seeSource({
      original: s.original,
      name: s.label,
      type: 'local',
      text: s.excerpt,
      location: s.location,
      takeaway: s.kind === 'fact' ? '披露或访谈摘录' : '模型假设，需独立验证',
      sample: current?.demo,
    })
  }
  function returnToModel(ref?: string) {
    if (ref) {
      if (bookReview) inspectBook({ id: ++seq.current, ref })
      else locate(ref)
    }
    go(bookReview ? 'files' : 'dashboard', bookReview ? 'excel' : 'model')
  }
  useLayoutEffect(() => {
    if (!active) return
    toolAction.current = (text) => {
      if (!current) {
        reply(text, '先选择本机 Excel 底稿，才能核对选区和确认版本。')
        return true
      }
      if (tab === 'excel' && !/依据|版本|昨天|昨日|已确认|风险|上次|回滚/.test(text)) {
        submit({ text, id: ++seq.current })
        return true
      }
      if (tab === 'model') {
        let issue = ''
        const next = requestEdit(text, draft, (reason) => {
          issue = reason
        })
        if (issue) {
          reply(text, issue + '。没有修改模型或草案。')
          return true
        }
        if (next && model.calculate(next).valid) {
          change(next)
          const trial = runDCF(next)
          reply(
            text,
            '已试算，尚未确认。2026E 毛利率 ' +
              pct(trial.margin) +
              '，自由现金流 ' +
              trial.fcff.toFixed(1) +
              ' 亿元，目标价 ' +
              runDCF(base).target.toFixed(1) +
              ' → ' +
              trial.target.toFixed(1) +
              ' 元。请在模型中复核改动。',
          )
          return true
        }
      }
      if (/^(?:请|帮我)?(?:确认|同意|拒绝|回滚|替换|提交)/.test(text)) {
        reply(text, '请在「审批与版本」核对并手动确认。未改动任何版本。')
        return true
      }
      if (
        /依据|版本|昨天|昨日|风险|上次|假设|出处|为什么|判断|目标价|毛利率|估值|现金流|利用率|折现率|增长率|变更|已确认|!\w+\d+/i.test(
          text,
        )
      ) {
        let result = answer(current, text)
        if (tab === 'model' && changesFrom(base, draft, notice).length) {
          const trial = runDCF(draft)
          result +=
            '\n未确认草案　2026E 毛利率 ' +
            pct(trial.margin) +
            '，自由现金流 ' +
            trial.fcff.toFixed(1) +
            ' 亿元，目标价 ' +
            trial.target.toFixed(1) +
            ' 元。'
        }
        const log = openReview(current)
        const records = [...log.versions[head(log)].values()]
        const facts = records
          .flatMap((c) => c.sources)
          .filter((s) => s.kind === 'fact' && result.includes(s.excerpt))
        const evidence = facts
          .filter(
            (s, i) =>
              facts.findIndex(
                (t) => s.location === t.location && s.label === t.label && s.excerpt === t.excerpt,
              ) === i,
          )
          .slice(0, 6)
          .map((s) => ({
            type: 'local' as const,
            original: s.original,
            name: s.label,
            location: s.location,
            text: s.excerpt,
            sample: current.demo,
            takeaway: '已确认模型引用的摘录',
          }))
        reply(text, result, title, undefined, {
          id: current.id,
          demoNotice: onBook ? undefined : notice,
          version: labelVersion(head(log)),
          book: onBook,
          evidence,
        })
        return true
      }
      return false
    }
    return () => {
      toolAction.current = null
    }
  })
  return (
    <main className="season-page">
      <header className="home-bar">
        <button className="icon-btn on-small" aria-label="展开导航" onClick={toggleNav}>
          <IconMenu2 />
        </button>
        <button className="icon-btn" aria-label="返回综合看板" onClick={() => go('dashboard')}>
          <IconChevronLeft />
        </button>
        <h1>{tab && titles[tab]}</h1>
        <DeskActions />
      </header>
      <div className="season-scroll" ref={scroller}>
        {tab === 'excel' && book && (
          <div className="analysis-actions">
            <button className="text-link" onClick={() => review()}>
              审批与版本
            </button>
          </div>
        )}
        {tab === 'model' && (
          <Forecast
            key={model.id}
            notice={notice}
            base={base}
            draft={draft}
            version={version}
            change={change}
            review={() => review()}
            inspect={locate}
            focus={focus}
            source={source}
          />
        )}
        {stale && onBook && (
          <p className="bk-alert" role="alert">
            绑定的公告来源已变化，原建议已暂停。请在 Excel 底稿中重新核对公告并绑定原文件。
          </p>
        )}
        <div hidden={tab !== 'excel'}>
          {!workbookFile && (
            <div className="example-book">
              <span>
                本机示例 · {notice.name} · {version}
              </span>
              <button className="text-link" onClick={() => go('dashboard', 'model')}>
                查看三表与估值草案
              </button>
              <button className="text-link" onClick={openExample}>
                打开四表 Excel 示例
              </button>
            </div>
          )}
          <Intake
            companies={recentFirms.map(({ name, code }) => ({ name, code: code ?? '' }))}
            onWorkbook={openBook}
          />
          <Workbook
            file={workbookFile}
            onFile={openBook}
            notice={attached}
            stale={stale}
            confirmed={confirmed}
            inspect={inspect}
            command={command}
            onSelection={select}
            onReply={(message) => {
              if (command) reply(command.text, message)
              submit(undefined)
            }}
            onModel={(m) => {
              register(m)
              setConfirmed({ id: m.id, ...latest(m) })
            }}
            onDirty={() => stage(undefined)}
            onReview={review}
          />
        </div>
        {tab === 'review' &&
          (missing ? (
            <p>当前未加载这次回答对应的底稿。请重新打开原底稿，回答里保留了当时引用的摘录。</p>
          ) : reviewing ? (
            <ModelReview
              initialVersion={linkVersion}
              model={reviewing}
              onInputs={confirmedInputs}
              onSource={source}
              onInspect={returnToModel}
              onDone={() => returnToModel()}
            />
          ) : (
            <p>
              请在{' '}
              <button className="text-link" onClick={() => go('files', 'excel')}>
                Excel 底稿
              </button>{' '}
              中重新选择原文件，读取本机审批历史。
            </p>
          ))}
      </div>
    </main>
  )
}
