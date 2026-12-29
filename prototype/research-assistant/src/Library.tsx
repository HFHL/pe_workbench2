import { materialLabel } from './viewer/OriginalView'
import { useState, type DragEvent } from 'react'
import {
  IconArrowBackUp,
  IconArrowRight,
  IconChevronDown,
  IconChevronRight,
  IconFolderQuestion,
  IconFolderSymlink,
  IconGripVertical,
  IconPaperclip,
  IconSearch,
  IconX,
} from '@tabler/icons-react'
import { CompanyIcon } from './CompanyIcon'
import { DocIcon } from './Navigation'
import { fileGroups, filedUnder, moveFile, originalIssuer } from './filing'
import type { Evidence, Filing } from './types'
import { useDesk } from './useDesk'
import './files.css'

const transferType = 'application/x-workbench-document'
type Move = { ref: string; from: string }
type LastMove = { ref: string; before?: Filing; after: Filing; to: string }

export default function Library() {
  const {
    state,
    firms,
    seeSource,
    pickFiles,
    selectRefs,
    show,
    fileUnder,
    chosen: selected,
    choose,
    filters,
  } = useDesk()
  const { filter, select, query, setQuery, collapsed, fold } = filters
  const [drag, setDrag] = useState<Move>()
  const [over, hover] = useState<string>()
  const [last, setLast] = useState<LastMove>()
  const groups = fileGroups(state, filter, query)
  const filtering = filter !== '全部' || !!query.trim()
  const count = new Set(groups.flatMap((g) => g.docs.map((d) => d.ref))).size
  const visible = groups.filter((g) => !filtering || g.docs.length)
  // Leave filtered results in place and reveal missing drop targets below them.
  if (drag && filtering) visible.push(...groups.filter((g) => !g.docs.length))

  function endDrag() {
    setDrag(undefined)
    hover(undefined)
  }
  function move({ ref, from }: Move, to: string) {
    endDrag()
    const next = moveFile(state, ref, from, to)
    if (next === state) return
    setLast({ ref, before: state.fileGroups?.[ref], after: next.fileGroups![ref], to })
    fileUnder(ref, next.fileGroups![ref])
    fold((old) => old.filter((name) => name !== to))
  }
  function accept(e: DragEvent, name: string) {
    if (!drag || !e.dataTransfer.types.includes(transferType)) return false
    e.preventDefault()
    e.stopPropagation()
    e.dataTransfer.dropEffect = name === drag.from ? 'none' : 'move'
    hover(name === drag.from ? undefined : name)
    return true
  }
  function row(doc: Evidence, from: string) {
    const ref = doc.ref!
    const included = selected.includes(ref)
    const shared = filedUnder(state, doc).filter((n) => n !== from)
    const origin = originalIssuer(doc, from)
    return (
      <div
        key={ref}
        className={'source-row' + (drag?.ref === ref && drag.from === from ? ' moving' : '')}
        draggable
        onDragStart={(e) => {
          e.dataTransfer.effectAllowed = 'move'
          e.dataTransfer.setData(transferType, ref)
          setDrag({ ref, from })
        }}
        onDragEnd={endDrag}
      >
        <IconGripVertical className="file-grip" size={16} aria-hidden="true" />
        <input
          type="checkbox"
          aria-label={'选中 ' + doc.name}
          checked={included}
          onChange={() => choose(included ? selected.filter((x) => x !== ref) : [...selected, ref])}
        />
        <button className="list-row" onClick={() => seeSource(doc)} title={doc.name}>
          <DocIcon doc={doc} />
          <div>
            <h3>{doc.name}</h3>
            <p>
              {origin && '原始标的 ' + origin + ' · '}
              {shared.length > 0 && '同时归入 ' + shared.join('、') + ' · '}
              {doc.location}
            </p>
          </div>
          <span className="detail">{materialLabel(doc)}</span>
          <IconChevronRight size={15} />
        </button>
        <label className="move-file" title="移动到其他分组">
          <IconFolderSymlink size={16} />
          <span>移动</span>
          <select
            aria-label={'移动 ' + doc.name + ' 到其他分组'}
            value={from}
            onChange={(e) => move({ ref, from }, e.target.value)}
          >
            {groups.map((g) => (
              <option key={g.name} value={g.name} disabled={g.name === from}>
                {g.name || (shared.length ? '未知（清除全部公司分组）' : '未知')}
              </option>
            ))}
          </select>
        </label>
      </div>
    )
  }
  return (
    <main className="wrap list-view collection">
      <div className="headline">
        <h1>资料库</h1>
        <div className="action-group">
          <button className="plain" onClick={() => show('attach')}>
            粘贴原文
          </button>
          <button className="primary" onClick={pickFiles}>
            <IconPaperclip />
            上传资料
          </button>
        </div>
      </div>
      <div className="filter-bar">
        <div className="segmented">
          {['全部', '我上传的', '仅存档'].map((x) => (
            <button
              aria-pressed={x === filter}
              key={x}
              onClick={() => {
                select(x)
                fold([])
              }}
            >
              {x}
            </button>
          ))}
        </div>
        <div className="field-search">
          <IconSearch size={16} />
          <input
            placeholder="搜索公司、文件或原文"
            aria-label="搜索资料库"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value)
              fold([])
            }}
          />
        </div>
      </div>
      <div className="filing-help">
        <span>共 {count} 份资料</span>
        <span>拖动资料或点击「移动」更改分组</span>
      </div>
      {visible.map(({ name, docs }) => {
        const closed = collapsed.includes(name)
        const code = firms.find((c) => c.name === name)?.code
        const target = !!drag && over === name
        return (
          <div
            key={name}
            className={'file-group' + (target ? ' receiving' : '')}
            role="group"
            aria-label={name || '未知'}
            onDragEnter={(e) => accept(e, name)}
            onDragOver={(e) => accept(e, name)}
            onDragLeave={(e) => {
              if (!(e.relatedTarget instanceof Node && e.currentTarget.contains(e.relatedTarget)))
                hover((current) => (current === name ? undefined : current))
            }}
            onDrop={(e) => {
              if (accept(e, name) && drag) move(drag, name)
            }}
          >
            <button
              className="file-group-heading"
              aria-expanded={!closed}
              onClick={() => fold(closed ? collapsed.filter((n) => n !== name) : [...collapsed, name])}
            >
              {closed ? <IconChevronRight size={15} /> : <IconChevronDown size={15} />}
              {name ? <CompanyIcon name={name} small /> : <IconFolderQuestion size={19} />}
              <b>{name || '未知'}</b>
              {code && <small>{code}</small>}
              <span>{docs.length} 份</span>
              {target && <em>{name ? '松开移入' : '松开清除公司分组'}</em>}
            </button>
            {!closed && docs.map((d) => row(d, name))}
            {!closed && !docs.length && !filtering && (
              <p className="empty-folder">{name ? '可将资料拖到这里' : '未识别公司的资料会归入这里'}</p>
            )}
          </div>
        )
      })}
      {!count && filtering && (
        <p className="empty-text">
          {query
            ? '没有找到匹配的资料。'
            : filter === '仅存档'
              ? '这里会收好你暂时不想分析的资料。'
              : '可以拖入文件，或粘贴原文。'}
        </p>
      )}
      {(last || selected.length > 0) && (
        <div className="bottom-dock">
          {last && state.fileGroups?.[last.ref] === last.after && (
            <div className="filing-feedback" role="status">
              <span>已移至「{last.to || '未知'}」</span>
              <button
                className="text-link"
                onClick={() => {
                  fileUnder(last.ref, last.before)
                  setLast(undefined)
                }}
              >
                <IconArrowBackUp size={15} />
                撤销
              </button>
              <button className="icon-btn" aria-label="关闭移动提示" onClick={() => setLast(undefined)}>
                <IconX size={15} />
              </button>
            </div>
          )}
          {!!selected.length && (
            <div className="collection-action">
              <button className="plain" onClick={() => choose([])}>
                <IconX />
                已选 {selected.length} 份
              </button>
              <button className="primary" onClick={() => selectRefs(selected)}>
                一起提问
                <IconArrowRight />
              </button>
            </div>
          )}
        </div>
      )}
    </main>
  )
}
