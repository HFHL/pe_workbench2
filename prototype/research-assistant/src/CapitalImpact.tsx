import { EvidenceTable } from './EvidenceTable'
import { IconArrowUpRight, IconChevronRight } from '@tabler/icons-react'
import {
  adjustment,
  allotment,
  before,
  after,
  decline,
  issuedShares,
  originalShares,
  historicalEPS,
  epsExplanation,
} from './cxmtImpact'
import { snapshotDate } from './companyModels'
import type { Project } from './types'
import { useDesk } from './useDesk'

export function CapitalImpact({ project }: { project: Project }) {
  const { seeSource } = useDesk()
  const workbook = project.docs.find((d) => d.ref === 'cxmt-snapshot-1')
  const report = project.docs.find((d) => d.ref === 'cxmt-snapshot-0')
  return (
    <div className="snapshot-view capital-impact">
      <div className="eyebrow">{snapshotDate} 原模型 · 按公告股本测算</div>
      <h2>{project.name} · 折现市盈率</h2>
      <div className="model-summary">
        <div>
          <small>调整后（元/股）</small>
          <b>{after}</b>
        </div>
        <div>
          <small>原模型（元/股）</small>
          <b>{before}</b>
        </div>
        <div>
          <small>每股估值变化</small>
          <b>−{decline}</b>
        </div>
      </div>
      <p>
        超额配售后，总股本从 <strong>{originalShares.toFixed(2)}</strong> 亿股增至{' '}
        <strong>{issuedShares.toFixed(2)}</strong>{' '}
        亿股。盈利预测不变，分摊到每股的利润减少。市盈率、折现率和折现期均未调整。
      </p>
      <div className="impact-sources">
        <button className="text-link" onClick={() => seeSource(allotment)}>
          超额配售公告 <IconArrowUpRight size={14} />
        </button>
        {workbook && (
          <button className="text-link" onClick={() => seeSource(workbook)}>
            原模型 H29 <IconArrowUpRight size={14} />
          </button>
        )}
      </div>
      <details>
        <summary>
          <IconChevronRight size={16} />
          查看计算过程
        </summary>
        <EvidenceTable doc={adjustment} />
        <p>
          {adjustment.takeaway} 降幅按取整后的 {before} 元和 {after} 元计算。原工作簿保持不变。
        </p>
      </details>
      <details>
        <summary>
          <IconChevronRight size={16} />
          三季度每股收益 <b>0.8376 元</b>
          <span>已采用公告值</span>
        </summary>
        <p>
          {historicalEPS}
          {epsExplanation}
        </p>
        {report && (
          <button className="text-link" onClick={() => seeSource(report)}>
            三季度报告 <IconArrowUpRight size={14} />
          </button>
        )}
      </details>
    </div>
  )
}
