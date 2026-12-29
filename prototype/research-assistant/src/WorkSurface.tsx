import { OriginalView, materialLabel } from './viewer/OriginalView'
import { ComparisonView } from './ComparisonView'
import { useRef, useState, useLayoutEffect, type ReactNode, type CSSProperties } from 'react'
import { SourceViewer } from './Assistant'
import { AgentButton } from './Navigation'
import { IconArrowLeft } from '@tabler/icons-react'
import { AgentDesk, SourceDialog } from './AgentDesk'
import { useDesk } from './useDesk'

// Keep the assistant across routes and the current page under a source or comparison.
export function WorkSurface({ children }: { children: ReactNode }) {
  const {
    panelOpen,
    compact,
    hideAgent,
    inspector,
    route,
    focus,
    reference,
    closeSource,
    comparison,
    setComparison,
  } = useDesk()
  const area = useRef<HTMLDivElement>(null)
  const side = useRef<HTMLElement>(null)
  const [width, changeWidth] = useState<number>()
  const [dragging, drag] = useState(false)
  const overlay = compact && panelOpen
  const source = focus.source
  const inspecting = !!source || !!comparison
  useLayoutEffect(() => {
    if (overlay && !side.current?.contains(document.activeElement))
      side.current?.focus({ preventScroll: true })
  }, [overlay, source, route.view, route.id])
  function resize(size: number) {
    const w = area.current!.clientWidth
    changeWidth(Math.max(340, Math.min(size, w - 510, Math.round(w * 0.49))))
  }
  return (
    <div
      ref={area}
      className={'work-surface' + (dragging ? ' dragging' : '') + (overlay ? ' sheet-open' : '')}
      style={{ '--agent-width': width ? width + 'px' : undefined } as CSSProperties}
    >
      <div className="work-page" inert={overlay} onPointerDownCapture={() => focus.setReading(undefined)}>
        <div className="work-content" inert={inspecting} aria-hidden={inspecting}>
          {children}
        </div>
        {inspecting && (
          <section
            className="work-source"
            aria-label={source ? '资料原文' : '对比结果'}
            key={source?.ref ?? source?.original?.id ?? source?.name ?? comparison?.title}
          >
            <header className="subhead">
              <button
                onClick={source ? closeSource : () => setComparison(undefined)}
                className="back-project"
                aria-label={source ? '关闭原文' : '关闭对比'}
              >
                <IconArrowLeft size={16} /> 返回
              </button>
              <span>{source ? materialLabel(source) : '对比结果'}</span>
              <div className="spacer" />
              <AgentButton />
            </header>
            {!source && comparison ? (
              <ComparisonView data={comparison} />
            ) : (
              source && (
                <OriginalView doc={source} initialAt={reference?.at} key={reference?.request}>
                  {inspector != null ? <SourceViewer index={inspector} /> : <SourceDialog />}
                </OriginalView>
              )
            )}
          </section>
        )}
      </div>
      {panelOpen && (
        <>
          {overlay ? (
            <button className="agent-backdrop" tabIndex={-1} onClick={hideAgent} aria-label="返回工作区" />
          ) : (
            <div
              role="separator"
              aria-orientation="vertical"
              tabIndex={0}
              aria-label="调整侧栏宽度"
              title="拖动调整宽度，双击还原"
              className="resize-grip"
              onDoubleClick={() => changeWidth(undefined)}
              onKeyDown={(e) => {
                if (e.key === 'Home') changeWidth(undefined)
                if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
                  e.preventDefault()
                  resize((side.current?.clientWidth || 370) + (e.key === 'ArrowLeft' ? 16 : -16))
                }
              }}
              onPointerDown={(e) => {
                if (e.isPrimary && e.button === 0) {
                  e.currentTarget.setPointerCapture(e.pointerId)
                  drag(true)
                }
              }}
              onPointerMove={(e) => {
                if (e.currentTarget.hasPointerCapture(e.pointerId))
                  resize(area.current!.getBoundingClientRect().right - e.clientX)
              }}
              onLostPointerCapture={() => drag(false)}
            />
          )}
          <aside
            ref={side}
            className="work-side"
            tabIndex={-1}
            role={overlay ? 'dialog' : 'complementary'}
            aria-modal={overlay || undefined}
            aria-label="投研助理"
          >
            <AgentDesk />
          </aside>
        </>
      )}
    </div>
  )
}
