import { bookFor } from './personal'
import { useId, useState } from 'react'
import { IconArrowUpRight, IconChevronRight, IconBell } from '@tabler/icons-react'
import type { Company } from './board'
import { CompanyIcon } from './CompanyIcon'
import { decline } from './cxmtImpact'
import { models, snapshotDate } from './companyModels'
import { latestWorkbook, priceLabel } from './importedModel'
import {
  closePrice,
  dayMove,
  delta,
  marketDoc,
  premium,
  quoteDate,
  signed,
  type ClosingQuote,
} from './market'
import { useDesk } from './useDesk'

const cxmt = models.cxmt
const changeColor = delta < 0 ? 'price-down' : delta > 0 ? 'price-up' : ''
const price = closePrice.toFixed(2)

function PriceHistory({ quote }: { quote: ClosingQuote }) {
  const { focus } = useDesk()
  const fill = useId()
  const [days, setDays] = useState(20)
  const [cursor, setCursor] = useState<number>()
  const data = quote.history.slice(-days)
  function chooseDay(i: number) {
    const [date, price] = data[i]
    const previous = quote.history[quote.history.length - days + i - 1]
    const change = previous ? '，较上一交易日 ' + signed(price - previous[1]) + ' ' + quote.currency : ''
    focus.setReading({
      location: date + ' 收盘价',
      text: price.toFixed(2) + ' ' + quote.currency + change + '。' + quote.source + ' · 不复权快照。',
    })
  }
  const prices = data.map((d) => d[1])
  const low = Math.floor(Math.min(...prices))
  const high = Math.max(low + 1, Math.ceil(Math.max(...prices)))
  const x = (i: number) => (100 * i) / (days - 1)
  const y = (v: number) => (100 * (high - v)) / (high - low)
  const line = prices.map((value, i) => (i ? 'L' : 'M') + x(i) + ' ' + y(value)).join(' ')
  const index = cursor ?? days - 1
  const [date, value] = data[index]
  const readout = date.slice(5) + ' · ' + value.toFixed(2) + ' ' + quote.currency
  return (
    <div className="price-history">
      <div className="price-tools">
        <span>{cursor == null ? '收盘走势 · 不复权' : readout}</span>
        <div aria-label="行情区间" role="group">
          {[5, 20, 60]
            .filter((n) => n <= quote.history.length)
            .map((n) => (
              <button
                key={n}
                aria-pressed={n === days}
                onClick={() => {
                  setDays(n)
                  setCursor(undefined)
                }}
              >
                {n}日
              </button>
            ))}
        </div>
      </div>
      <div className="price-plot">
        {[high, (high + low) / 2, low].map((v, i) => (
          <span key={i} style={{ top: i * 50 + '%' }}>
            {v.toFixed(2)}
          </span>
        ))}
        <svg viewBox="0 0 100 100" aria-hidden="true" preserveAspectRatio="none">
          <defs>
            <linearGradient id={fill} x1="0%" y1="0%" x2="0%" y2="100%">
              <stop stopColor="currentColor" stopOpacity=".18" />
              <stop offset="1" stopColor="currentColor" stopOpacity=".01" />
            </linearGradient>
          </defs>
          <path d={line + ' L100 100 L0 100 Z'} fill={'url(#' + fill + ')'} />
          <path
            d={line}
            stroke="currentColor"
            strokeWidth="1.8"
            vectorEffect="non-scaling-stroke"
            strokeLinejoin="round"
            strokeLinecap="round"
            fill="none"
          />
        </svg>
        {cursor != null && <i className="price-guide" style={{ left: x(index) + '%' }} />}
        <i className="price-dot" style={{ left: x(index) + '%', top: y(value) + '%' }} />
        <input
          type="range"
          aria-label="逐日查看收盘价"
          aria-valuetext={readout}
          min={0}
          max={days - 1}
          value={index}
          onChange={(e) => {
            setCursor(e.currentTarget.valueAsNumber)
            chooseDay(e.currentTarget.valueAsNumber)
          }}
          onClick={(e) => chooseDay(e.currentTarget.valueAsNumber)}
          onPointerMove={(e) => {
            if (e.pointerType !== 'mouse' || e.buttons) return
            const { left, width } = e.currentTarget.getBoundingClientRect()
            setCursor(Math.max(0, Math.min(days - 1, Math.round(((e.clientX - left) / width) * (days - 1)))))
          }}
          onPointerLeave={(e) => {
            if (e.pointerType === 'mouse') setCursor(undefined)
          }}
          onBlur={() => setCursor(undefined)}
        />
      </div>
      <div className="price-dates">
        <span>{data[0][0].slice(5)}</span>
        <span>{data[Math.floor(days / 2)][0].slice(5)}</span>
        <span>{quote.date.slice(5)}</span>
      </div>
    </div>
  )
}

export function MarketOverview({ c }: { c: Company }) {
  const { openCompany, seeSource, open, show, go } = useDesk()
  const model = latestWorkbook(c.primary)?.imported
  const { code, quote } = c
  if (!quote) return null
  const watches = c.owner.watches
  const facts = (
    <>
      <b>{quote.price.toFixed(2)}</b>
      <span className={quote.delta < 0 ? 'price-down' : quote.delta > 0 ? 'price-up' : ''}>
        {signed(quote.delta)}　{quote.dayMove}
      </span>
      <small>
        {quote.date} 收盘快照 · {quote.currency}/股
        {model ? ' · ' + quote.source : <IconArrowUpRight size={13} />}
      </small>
    </>
  )
  return (
    <article className="market-overview">
      <div className="market-main">
        <div className="stock-facts">
          <button className="stock-name" onClick={() => openCompany(c.name)}>
            <CompanyIcon name={c.name} />
            <b>{c.name}</b>
            <small>{code}</small>
            <IconChevronRight size={15} />
          </button>
          {model || c.owner.personal ? (
            <div className="stock-price">{facts}</div>
          ) : (
            <button
              className="stock-price"
              onClick={() => seeSource(marketDoc)}
              title="查看 WeStock 收盘行情"
            >
              {facts}
            </button>
          )}
          <button className="stock-model" onClick={() => openCompany(c.name, 'valuation')}>
            {bookFor(c.owner) ? (
              <span>
                每股估值 <b>{c.owner.id === 'tx' ? '484.23 港元' : '51.22 元'}</b>
              </span>
            ) : model ? (
              <span>
                封面目标价 <b>{priceLabel(model)}</b>
              </span>
            ) : (
              <span>
                每股估值 <b>{cxmt.after} 元</b> <em>−{decline}</em>
              </span>
            )}
            <IconChevronRight size={14} />
            <small>
              {bookFor(c.owner)
                ? '12 月 28 日 · 三表复核版'
                : model
                  ? model.method
                  : '按公告股本测算 · ' + snapshotDate + ' 模型'}
            </small>
          </button>
        </div>
        <PriceHistory quote={quote} />
      </div>
      <footer>
        <button onClick={() => openCompany(c.name, 'thesis')}>
          <span>{c.title}</span>
          <IconChevronRight size={14} />
        </button>
        <button
          onClick={() =>
            c.owner.personal
              ? go('today', 'rules')
              : watches.length
                ? open(c.owner, 'follow')
                : show('watch', { owner: c.owner.id })
          }
        >
          <IconBell size={15} />
          {c.owner.personal
            ? c.owner.personal.tracking
              ? '长期跟踪中'
              : '跟踪已暂停'
            : watches.length
              ? '跟踪规则 ' + watches.length
              : '添加跟踪'}
        </button>
      </footer>
    </article>
  )
}

export function QuoteSummary({ compare = false }: { compare?: boolean }) {
  const { seeSource } = useDesk()
  return (
    <button className="quote-summary" onClick={() => seeSource(marketDoc)}>
      <span>{quoteDate} 收盘快照</span>
      <strong>{price} 元</strong>
      <b className={changeColor}>{dayMove}</b>
      {compare && <span>调整后估值较收盘价 {premium(cxmt.after)} · 跨期对照</span>}
      <IconArrowUpRight size={16} />
    </button>
  )
}
