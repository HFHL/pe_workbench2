import { StudyHistory, StudyOverview } from './PersonalViews'
import { frameworkFor } from './personal'
import { OriginalView } from './viewer/OriginalView'
import { CompanyWorkbook } from './viewer/CompanyWorkbook'
import { materialLabel } from './viewer/OriginalView'
import { latestWorkbook, priceLabel } from './importedModel'
import { MarketOverview } from './MarketOverview'
import { ActivityTime, CompanyOrder, DeleteCompany } from './CompanyControls'
import { useEffect, useState } from 'react'
import {
  IconArrowRight,
  IconArrowUpRight,
  IconBell,
  IconBulb,
  IconChartLine,
  IconChevronRight,
  IconFileDescription,
  IconMessage,
  IconPaperclip,
  IconSearch,
  IconSparkles,
  IconArrowBackUp,
  IconPencil,
  IconReportAnalytics,
} from '@tabler/icons-react'
import { sections, type Company } from './board'
import { activeWatch, endDate, dateLabel, quantity, currentRelease, watchName } from './core'
import { DocIcon } from './Navigation'
import { CompanyIcon } from './CompanyIcon'
import { QuotePreview, seriesFor, Sparkline } from './Dashboard'
import { useDesk } from './useDesk'
import { EvidenceTable } from './Panels'
import { questions } from './workspace'
import { originalIssuer } from './filing'

function MaterialList({ c, short = false }: { c: Company; short?: boolean }) {
  const { seeSource, pickFiles, selectRefs } = useDesk()
  return (
    <>
      {c.materials.slice(0, short ? 3 : undefined).map((d) => {
        const origin = originalIssuer(d, c.name)
        return (
          <button key={d.ref} className="list-row" onClick={() => seeSource(d)}>
            <DocIcon doc={d} />
            <div>
              <h3>{d.name}</h3>
              <p>
                {origin && '原始标的 ' + origin + ' · '}
                {d.location}
              </p>
            </div>
            <span className="detail">{materialLabel(d)}</span>
            <IconArrowUpRight />
          </button>
        )
      })}
      {!c.materials.length && (
        <button className="text-link" onClick={pickFiles}>
          <IconPaperclip size={16} />
          添加第一份资料
        </button>
      )}
      {!short && c.materials.length > 0 && (
        <button className="text-link mt" onClick={() => selectRefs(c.materials.map((d) => d.ref!))}>
          用这些资料提问 <IconArrowRight size={15} />
        </button>
      )}
    </>
  )
}

function History({ c, short = false }: { c: Company; short?: boolean }) {
  const { open, continueFrom } = useDesk()
  return (
    <>
      {c.studies.slice(0, short ? 3 : undefined).map((f) => (
        <button key={f.id} className="list-row" onClick={() => continueFrom(f)}>
          <IconMessage />
          <div>
            <h3>{f.question || f.title}</h3>
            <p>
              {f.subjects.join('、')} · {f.answer}
            </p>
          </div>
          <span className="detail">{dateLabel(f.at)}</span>
          <IconArrowBackUp />
        </button>
      ))}
      {c.related.map((p) => (
        <button key={p.id} className="list-row" onClick={() => open(p, 'draft')}>
          <IconFileDescription />
          <div>
            <h3>{p.draft.title}</h3>
            <p>
              {p.name} · {p.draft.kind} · {currentRelease(p) ? '已定稿' : '草稿'}
            </p>
          </div>
          <IconChevronRight />
        </button>
      ))}
      {!short &&
        c.related
          .filter((p) => p.releases.length)
          .map((p) => (
            <button className="list-row" key={p.id} onClick={() => open(p, 'versions')}>
              <IconReportAnalytics />
              <div>
                <h3>{p.name} · 定稿记录</h3>
                <p>共 {p.releases.length} 版</p>
              </div>
              <IconChevronRight />
            </button>
          ))}
    </>
  )
}
function Figures({ c }: { c: Company }) {
  const { seeSource, openCompany } = useDesk()
  const series = seriesFor(c)
  const details = c.studies.flatMap((s) => s.rows).filter((row) => row.name === c.name)
  const tables = c.docs.filter((d) => d.rows?.length)
  const report = c.docs.find((d) => d.ref === 'cxmt-snapshot-0')
  return (
    <>
      {series && (
        <section>
          <h2>
            {series.label}
            <small>{series.scope}</small>
          </h2>
          <div className={'financial-chart tone-' + (c.owner.snapshotId ?? c.owner.id)}>
            <Sparkline values={series.values} />
          </div>
          <div className="data-wrap">
            <table>
              <tbody>
                <tr>
                  {series.periods.map((n, i) => (
                    <th key={i}>{n}</th>
                  ))}
                </tr>
                <tr>
                  {series.values.map((v, i) => (
                    <td key={i}>{quantity(v, series.unit)}</td>
                  ))}
                </tr>
              </tbody>
            </table>
          </div>
        </section>
      )}
      {report && (
        <section>
          <button className="list-row" onClick={() => seeSource(report)}>
            <DocIcon doc={report} />
            <div>
              <h3>三季度每股收益　0.8376 元</h3>
              <p>基本与稀释每股收益均已采用公告值</p>
            </div>
            <IconArrowUpRight />
          </button>
        </section>
      )}
      {!!details.length && (
        <section>
          <h2>从材料提取的指标</h2>
          {details
            .filter((r, i) => details.findIndex((x) => x.ref === r.ref && x.excerpt === r.excerpt) === i)
            .map((row, i) => {
              const d = c.docs.find((d) => d.ref === row.ref)
              return d ? (
                <button className="list-row" key={i} onClick={() => seeSource(d, row.excerpt)}>
                  <DocIcon doc={d} />
                  <div>
                    <h3>{row.excerpt}</h3>
                    <p>
                      {d.name} · {d.location}
                    </p>
                  </div>
                  <IconArrowUpRight />
                </button>
              ) : null
            })}
        </section>
      )}
      {tables.map((d) => (
        <section key={d.ref}>
          <button className="text-link" onClick={() => seeSource(d)}>
            {d.name}
            <IconArrowUpRight size={15} />
          </button>
          <EvidenceTable doc={d} />
        </section>
      ))}
      {!series && !details.length && !tables.length && (
        <section>
          <h2>财务资料</h2>
          <p>还没有可以对照的财务数据。可以拖入财报，或从已有资料核对。</p>
          <MaterialList c={c} short />
        </section>
      )}
      <button className="text-link" onClick={() => openCompany(c.name, 'valuation')}>
        查看估值模型 <IconArrowRight size={15} />
      </button>
    </>
  )
}

function CompanyBody({ c }: { c: Company }) {
  const { route, open, openCompany, show, continueFrom } = useDesk()
  const p = c.owner
  const latest = c.studies[0]
  const focus = latest && (!latest.demo || !c.primary) ? latest : undefined
  const summary = c.summary
  const section = route.section
  const series = seriesFor(c)
  const checks = questions(p.draft).filter((_, i) => !p.draft.checked?.includes(i))
  const watches = c.related.flatMap((item) =>
    item.watches
      .filter((w) => !item.subjects || item.subjects.length === 1 || w.metric.startsWith(c.name + ' · '))
      .map((w) => ({ item, w })),
  )
  const tab = (section: string) => openCompany(c.name, section)
  const report = c.primary ?? c.owner
  if (section === 'sources')
    return (
      <section>
        <div className="block-title">
          <h2>
            相关资料 <small>{c.materials.length} 份</small>
          </h2>
          <button onClick={() => show('attach')}>
            <IconPaperclip />
            补充资料
          </button>
        </div>
        <MaterialList c={c} />
      </section>
    )
  if (p.personal && section === 'history') return <StudyHistory p={p} />
  if (p.personal && section === 'overview') return <StudyOverview p={p} />
  if (section === 'history')
    return (
      <section>
        <h2>研究历程</h2>
        <History c={c} />
      </section>
    )
  if (p.personal && section === 'thesis')
    return (
      <section>
        <h2>投资框架</h2>
        <p>
          {p.personal.jobs.some((j) => j.kind === 'framework')
            ? '正在独立整理财报、经营驱动和风险条件。完成后会在这里展示全文。'
            : '框架暂不可用，可告诉助理重新整理投资框架。'}
        </p>
      </section>
    )
  if (p.personal && section === 'financials')
    return (
      <section>
        <h2>财报与财务模型</h2>
        <p>实际业绩截至 2026 年三季度，第四季度起为预测。</p>
        <MaterialList
          c={{
            ...c,
            materials: c.materials.filter((d) =>
              ['-q1', '-h1', '-q3', '-book'].some((k) => d.ref?.endsWith(k)),
            ),
          }}
        />
      </section>
    )
  if (section === 'financials') return <Figures c={c} />
  const local = latestWorkbook(c.primary)
  if (section === 'thesis')
    return (
      <>
        <section>
          <h2>研究重点</h2>
          <p>{p.framework}</p>
        </section>
        <section>
          <h2>当前判断</h2>
          <p>{summary}</p>
        </section>
        <section>
          <h2>支持依据</h2>
          {p.draft.analysis && <p>{p.draft.analysis}</p>}
          <MaterialList c={c} short />
        </section>
        <section>
          <h2>反面证据与待验证问题</h2>
          <p>{p.draft.challenge || focus?.gap || p.gap}</p>
          {checks
            .filter((q) => q !== p.draft.challenge)
            .map((q, i) => (
              <p key={i}>{q}</p>
            ))}
          <button className="text-link mt" onClick={() => open(p, 'draft')}>
            <IconPencil size={16} />在{p.draft.kind}中编辑
          </button>
        </section>
      </>
    )
  return (
    <>
      <section className="company-brief">
        <div className="block-title">
          <h2>
            <IconSparkles />
            {focus ? '最近分析' : '当前判断'}
          </h2>
          <button onClick={() => tab('thesis')}>
            投资框架
            <IconChevronRight />
          </button>
        </div>
        <h3>{c.title}</h3>
        <p>{summary}</p>
        {focus && (
          <button className="text-link" onClick={() => continueFrom(focus)}>
            回看分析 <IconArrowUpRight size={14} />
          </button>
        )}
        {(focus?.gap || checks[0]) && (
          <div className="next-check">
            <IconBulb size={17} />
            <span>{focus?.gap || checks[0]}</span>
          </div>
        )}
      </section>
      <section>
        <div className="block-title">
          <h2>关键指标与跟踪</h2>
          <button onClick={() => show('watch', { owner: p.id })}>
            <IconBell />
            添加跟踪
          </button>
        </div>
        {local?.imported && (
          <button className="list-row" onClick={() => tab('valuation')}>
            <DocIcon doc={local} />
            <div>
              <h3>{local.imported.method}</h3>
              <p>封面目标价 {priceLabel(local.imported)} · 查看模型依据</p>
            </div>
            <IconChevronRight />
          </button>
        )}
        {series && (
          <button
            className={'company-metric tone-' + (p.snapshotId ?? p.id)}
            onClick={() => tab('financials')}
          >
            <span>
              {series.label}
              <small>{series.periods.at(-1)}</small>
            </span>
            <strong>{quantity(series.values.at(-1)!, series.unit)}</strong>
            <Sparkline values={series.values} />
            <IconChevronRight size={16} />
          </button>
        )}
        {watches.map(({ item, w }) => (
          <button key={w.id} className="list-row" onClick={() => open(item, 'follow', { watchId: w.id })}>
            <IconBell />
            <div>
              <h3>{watchName(w)}</h3>
              <p>
                {w.frequency}检查 ·{' '}
                {activeWatch(w) ? '模拟跟踪' : endDate(w) <= Date.now() ? '已到期' : '已暂停'}
              </p>
            </div>
            <IconChevronRight />
          </button>
        ))}
        {!series && !local && !watches.length && (
          <button className="text-link" onClick={() => tab('financials')}>
            从原始资料核对指标 <IconArrowRight size={15} />
          </button>
        )}
        {report.job && (
          <button className="list-row" onClick={() => open(report, 'job')}>
            <IconChartLine />
            <div>
              <h3>研究进度</h3>
              <p>{report.job.title}</p>
            </div>
            <IconChevronRight />
          </button>
        )}
      </section>
      <section>
        <div className="block-title">
          <h2>相关讨论与成果</h2>
          <button onClick={() => tab('history')}>
            研究历程
            <IconChevronRight />
          </button>
        </div>
        <History c={c} short />
      </section>
      <section>
        <div className="block-title">
          <h2>
            相关资料 <small>{c.materials.length}</small>
          </h2>
          <button onClick={() => tab('sources')}>
            查看全部
            <IconChevronRight />
          </button>
        </div>
        <MaterialList c={c} short />
      </section>
    </>
  )
}
export function CompanyPage() {
  const { company: c, openCompany, open, route, modelVisit } = useDesk()
  if (!c) return <Directory />
  const workbook = route.section === 'valuation'
  const report = route.section === 'thesis' && frameworkFor(c.owner)
  return (
    <main className={'wrap list-view company-view' + (workbook || report ? ' valuation-view' : '')}>
      <div className="company-header">
        <CompanyIcon name={c.name} />
        <div>
          <h1>{c.name}</h1>
          <p>
            {c.code && c.code + ' · '}
            {c.primary && !c.primary.automatic ? c.primary.sector + ' · ' : ''}
            {c.materials.length} 份资料 · {c.related.length} 份工作稿
          </p>
        </div>
        {c.owner.personal ? (
          <button className="outline" onClick={() => openCompany(c.name, 'history')}>
            <IconMessage size={16} />
            历史对话
          </button>
        ) : (
          <button className="outline" onClick={() => open(c.owner, 'draft')}>
            <IconFileDescription />
            打开工作稿
          </button>
        )}
      </div>
      <div className="profile-tabs" aria-label="公司研究视图">
        {Object.entries(sections).map(([key, label]) => (
          <button
            key={key}
            aria-current={key === route.section ? 'page' : undefined}
            onClick={() => openCompany(c.name, key)}
          >
            {label}
          </button>
        ))}
      </div>
      {report ? (
        <OriginalView key={report.ref} doc={report} modelTitle={<strong>{report.name}</strong>} />
      ) : workbook ? (
        <CompanyWorkbook key={c.name + modelVisit} company={c} />
      ) : (
        <div className="profile-body">
          {route.section === 'overview' && <MarketOverview key={c.name} c={c} />}
          <CompanyBody c={c} />
        </div>
      )}
    </main>
  )
}
export function Directory() {
  const { listedFirms, removedFirms, openCompany, changeMembership } = useDesk()
  const [filter, setFilter] = useState('')
  const [deleted, setDeleted] = useState(false)
  const viewingDeleted = deleted && removedFirms.length > 0
  useEffect(() => {
    if (deleted && !removedFirms.length) {
      setDeleted(false)
      setFilter('')
    }
  }, [deleted, removedFirms.length])
  const needle = filter.toLowerCase().trim()
  const results = (viewingDeleted ? removedFirms : listedFirms).filter((c) =>
    [c.name, c.code ?? '', c.owner.sector, c.title].some((n) => n.toLowerCase().includes(needle)),
  )
  return (
    <main className="wrap list-view directory">
      <div className="headline">
        <div className="company-tools">
          <h1>研究标的</h1>
          {removedFirms.length > 0 && (
            <button
              className="deleted-toggle"
              aria-pressed={viewingDeleted}
              onClick={() => {
                setDeleted(!viewingDeleted)
                setFilter('')
              }}
            >
              {viewingDeleted ? '返回标的列表' : '已删除 (' + removedFirms.length + ')'}
            </button>
          )}
        </div>
        <div className="company-tools directory-tools">
          <div className="field-search">
            <IconSearch size={16} />
            <input
              aria-label="筛选研究"
              value={filter}
              placeholder="搜索公司、代码或研究问题"
              onChange={(e) => setFilter(e.target.value)}
            />
          </div>
          <CompanyOrder />
        </div>
      </div>
      {results.map((c) => {
        const model = latestWorkbook(c.primary)?.imported
        return (
          <div className="directory-row" key={c.name}>
            <button className="list-row" onClick={() => openCompany(c.name)}>
              <CompanyIcon name={c.name} />
              <div>
                <h3>
                  {c.name}
                  {c.code && <small>　{c.code}</small>}
                </h3>
                <p>{c.title}</p>
                <span className="company-activity">
                  最近动态 <ActivityTime at={c.activityAt} />
                </span>
              </div>
              {c.quote ? (
                <QuotePreview quote={c.quote} />
              ) : (
                model && (
                  <span className="directory-quote">
                    <b>{priceLabel(model)}</b>
                    <small>封面目标价</small>
                  </span>
                )
              )}
              <span className="detail">{c.materials.length} 份资料</span>
              <IconChevronRight />
            </button>
            {viewingDeleted ? (
              <button
                className="text-link restore-company"
                aria-label={'恢复标的 ' + c.name}
                onClick={() => changeMembership(c.name, false)}
              >
                恢复
              </button>
            ) : (
              <DeleteCompany name={c.name} />
            )}
          </div>
        )
      })}
      {!results.length && (
        <p className="empty-text">
          {needle
            ? '没有匹配的记录。'
            : removedFirms.length
              ? '暂无研究标的，可在「已删除」中恢复。'
              : '暂无研究标的。'}
        </p>
      )}
    </main>
  )
}
