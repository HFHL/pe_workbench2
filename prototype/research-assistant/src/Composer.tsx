import { marketDoc } from './market'
import { useEffect, useState, useLayoutEffect } from 'react'
import {
  IconArrowUp,
  IconMicrophone,
  IconPlus,
  IconX,
  IconPaperclip,
  IconClipboardText,
  IconFiles,
  IconNotes,
} from '@tabler/icons-react'
import { useDictation } from './useDictation'
import { useDesk } from './useDesk'
import { DocIcon } from './Navigation'
import { marginContext } from './workspace'
import { subjectsIn } from './workspaceIntents'
import { Popover } from './Popover'

export function Composer() {
  const {
    inputText: text,
    setInputText: setText,
    input,
    show,
    tool,
    setWorkbookFile,
    go,
    command,
    overlay,
    p,
    linkedSource,
    linkedQuarter,
    linkSource,
    focus,
    route,
    receive,
    pickFiles,
    chosen,
    choose,
    selected,
    storeOnly,
    store,
    active,
    anchor,
    anchored,

    firms,
    excluded,
    exclude,
    company,
  } = useDesk()
  const { matches, unknown } = subjectsIn(text, firms)
  const detected = [...matches.map((c) => c.name), ...unknown]
  const removed = excluded.filter((n) => detected.includes(n))
  const names = detected.filter((n) => !excluded.includes(n))
  const [dragging, setDragging] = useState(false)
  const [hint, setHint] = useState('')
  const mic = useDictation((transcript, message) => {
    if (transcript) setText((text + transcript).slice(0, 800))
    setHint(transcript ? '核对听写内容后再发送。' : message)
    input.current?.focus()
  })
  useEffect(() => {
    if (overlay) mic.cancel()
  }, [overlay])
  useLayoutEffect(() => {
    if (input.current) {
      input.current.style.height = 'auto'
      input.current.style.height = Math.min(input.current.scrollHeight, 110) + 'px'
    }
  }, [text, input])
  function submit() {
    if (!text.trim() && !chosen.length) return
    mic.cancel()
    setHint('')
    command(text.trim())
    setText('')
  }
  function start() {
    setHint('')
    mic.start()
  }
  return (
    <div
      className="composer-wrap global"
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes('Files')) {
          e.preventDefault()
          setDragging(true)
        }
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node)) setDragging(false)
      }}
      onDrop={(e) => {
        if (!e.dataTransfer.files.length) return
        e.preventDefault()
        setDragging(false)
        mic.cancel()
        const files = e.dataTransfer.files
        if (tool && !storeOnly && files.length === 1 && /[.]xlsx$/i.test(files[0].name)) {
          setWorkbookFile(files[0])
          go('files', 'excel')
          return
        }
        show('attach', { text, files: Array.from(e.dataTransfer.files), auto: true })
      }}
    >
      {hint && (
        <p role="status" className="mic-hint">
          {hint}
        </p>
      )}
      <form
        className={'composer' + (dragging || mic.held ? ' on' : '')}
        onSubmit={(e) => {
          e.preventDefault()
          submit()
        }}
      >
        {(anchored || selected.length > 0) && (
          <div className="input-refs">
            {anchored && active && (
              <div className="linked-doc">
                <span>接着问 · {active.title}</span>
                <button type="button" aria-label="取消接着问" onClick={() => anchor(undefined)}>
                  <IconX size={14} />
                </button>
              </div>
            )}
            {selected.map((d) => (
              <div className="linked-doc" key={d.ref}>
                <DocIcon doc={d} size={15} />
                <span>{d.name}</span>
                <button
                  type="button"
                  aria-label={'移除 ' + d.name}
                  onClick={() => choose(chosen.filter((id) => id !== d.ref))}
                >
                  <IconX size={14} />
                </button>
              </div>
            ))}
          </div>
        )}
        {linkedSource != null && p.docs[linkedSource] && (
          <div className="linked-doc">
            <DocIcon doc={p.docs[linkedSource]} size={14} />
            <span>
              {p.docs[linkedSource].name} ·{' '}
              {marginContext(p, linkedSource, linkedQuarter)?.period ?? p.docs[linkedSource].location}
            </span>
            <button type="button" title="移除提问资料" aria-label="移除提问资料" onClick={() => linkSource()}>
              <IconX size={14} />
            </button>
          </div>
        )}
        {!storeOnly && detected.length > 0 && (
          <div className="detected-firms">
            {names.map((name) => (
              <span key={name}>
                {name}
                <button
                  type="button"
                  aria-label={'不关联' + name}
                  onClick={() => exclude([...excluded, name])}
                >
                  <IconX size={13} />
                </button>
              </span>
            ))}
            {removed.length > 0 && (
              <button type="button" onClick={() => exclude([])}>
                恢复关联
              </button>
            )}
          </div>
        )}
        <textarea
          aria-label="交代工作或提问"
          placeholder={
            dragging
              ? '松开添加资料'
              : mic.held
                ? '正在听，松开后核对文字'
                : storeOnly
                  ? '拖入或上传文件，只存资料…'
                  : chosen.length
                    ? '可以让我对比、归档或解读所选资料…'
                    : focus.source || linkedSource != null
                      ? '询问原文，或把选中内容补到稿件…'
                      : focus.draft
                        ? '告诉我怎么改，或直接问这段话…'
                        : company
                          ? '继续研究' + company.name + '…'
                          : active
                            ? '继续追问，或补充新的资料…'
                            : '交代工作，或拖入资料…'
          }
          ref={input}
          rows={1}
          maxLength={800}
          value={text}
          onChange={(e) => {
            mic.cancel()
            if (excluded.length) exclude(excluded.filter((n) => e.target.value.includes(n)))
            setText(e.target.value)
            setHint('')
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault()
              submit()
            }
          }}
        />
        <div className="composer-tools">
          <button
            className="upload-direct"
            type="button"
            title="上传资料"
            aria-label="上传资料"
            onClick={pickFiles}
          >
            <IconPaperclip size={18} />
            <span>上传资料</span>
          </button>
          <Popover className="extras input-more" label="更多输入方式" trigger={<IconPlus size={18} />}>
            <button type="button" onClick={() => show('attach', { text })}>
              <IconClipboardText />
              粘贴原文
            </button>
            <button type="button" aria-pressed={storeOnly} onClick={() => store(!storeOnly)}>
              <IconFiles />
              只保存资料
            </button>
            {route.view === 'project' && (
              <button type="button" onClick={() => show('private', { text })}>
                <IconNotes />
                记个人备注
              </button>
            )}
            {firms
              .filter((c) => c.docs.some((d) => d.snapshot && d.ref !== marketDoc.ref))
              .map((c) => (
                <button
                  type="button"
                  key={c.name}
                  onClick={() =>
                    receive(
                      text,
                      c.docs.filter((d) => d.snapshot && d.ref !== marketDoc.ref),
                    )
                  }
                >
                  <IconFiles />
                  {c.name} · 业绩与估值
                </button>
              ))}
          </Popover>
          <div className="spacer" />
          {storeOnly && (
            <button
              type="button"
              className="save-only"
              aria-pressed="true"
              aria-label="取消只保存"
              onClick={() => store(false)}
            >
              只保存
              <IconX size={13} />
            </button>
          )}
          <button
            className="mic"
            aria-label="按住说话"
            type="button"
            title="按住说话 · 松开后核对"
            onPointerDown={(e) => {
              if (e.button !== 0 || !e.isPrimary) return
              e.currentTarget.setPointerCapture(e.pointerId)
              start()
            }}
            onPointerUp={mic.stop}
            onPointerCancel={mic.cancel}
            onContextMenu={(e) => e.preventDefault()}
            onKeyDown={(e) => {
              if (['Enter', ' '].includes(e.key) && !e.repeat) start()
            }}
            onKeyUp={(e) => {
              if (['Enter', ' '].includes(e.key)) mic.stop()
            }}
          >
            <IconMicrophone size={18} />
          </button>
          <button
            className="submit"
            title="发送"
            type="submit"
            aria-label="发送"
            disabled={!text.trim() && !selected.length}
          >
            <IconArrowUp size={17} />
          </button>
        </div>
      </form>
    </div>
  )
}
