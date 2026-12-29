import { EvidenceTable } from './EvidenceTable'
import { IconArrowUpRight, IconFileSpreadsheet } from '@tabler/icons-react'
import { priceLabel } from './importedModel'
import type { Evidence } from './types'
import { useDesk } from './useDesk'

export function WorkbookView({ doc }: { doc: Evidence }) {
  const { seeSource } = useDesk()
  const m = doc.imported!
  return (
    <div className="snapshot-view imported-workbook">
      <div className="eyebrow">
        {m.code} · 本机导入 · {m.sheets.length} 张工作表
      </div>
      <h2>
        {m.name} · {m.method}
      </h2>
      <div className="model-summary">
        <div>
          <small>{m.period ? m.period + ' 个月' : ''}封面目标价</small>
          <b>{priceLabel(m)}</b>
        </div>
        {m.discount != null && (
          <div>
            <small>控股公司折价</small>
            <b>{m.discount}%</b>
          </div>
        )}
        {m.forecast && (
          <div>
            <small>预测起点</small>
            <b>{m.forecast}</b>
          </div>
        )}
      </div>
      <p>
        {m.actual && '实际期截至 ' + m.actual + ' 年。'}
        {doc.takeaway}
      </p>
      <button className="text-link" onClick={() => seeSource(doc)}>
        <IconFileSpreadsheet size={17} />
        {doc.name}
        <IconArrowUpRight size={15} />
      </button>
      <EvidenceTable doc={doc} />
      <p className="small">{m.sheets.join(' · ')}</p>
    </div>
  )
}
