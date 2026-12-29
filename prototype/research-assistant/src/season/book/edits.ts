import type { Notice, Change } from '../api.ts'
import type { Cell } from './xlsx.ts'

export function period(header: string) {
  const text = header.trim().replace(/[\s()（）._-]/g, '')
  if (/实际|历史|已披露|^actuals?$|^historical$/i.test(text)) return 'actual'
  if (/预测|假设|预估|^estimates?$|^assumptions?$|^forecast$/i.test(text)) return 'estimate'
  if (
    /^(?:19|20)\d\d(?:年末|年报|年终|半年报|[一二三四]季报|年\d{1,2}月(?:\d{1,2}日)?|\d{4}|\/\d{1,2}\/\d{1,2})$/.test(
      text,
    )
  )
    return 'actual'
  const m =
    /^(?:FY|[1-4]Q|[12]H)?(?:19|20)?\d{2}年?(?:Q[1-4]|H[12]|[一二三四]季度)?(A|E|F|ACTUAL|ESTIMATE)?$/i.exec(
      text,
    )
  if (m && (m[1] || /^(?:FY|[1-4]Q|[12]H|19\d{2}|20\d{2})/i.test(text)))
    return /^E|^F/i.test(m[1] ?? '') ? 'estimate' : 'actual'
}

export function editValue(command: string, labels: string[]) {
  const text = command.trim().replace(/\s/g, '').replace(/％/g, '%')
  const match =
    /^(?:(?:请)?(?:把|将)?(.*?)(?:改成|改为|调为|设为|上调至|下调至|提高到|调整至|调整为|修改为|调至))?([+-]?(?:\d+(?:\.\d+)?|\.\d+))(%?)(?:[，,]?重算(?:估值)?)?[。！!]?$/u.exec(
      text,
    )
  const scope = match?.[1]
  if (
    !match ||
    (scope &&
      !/^(?:选中(?:的)?(?:内容|单元格|区域)?|选区)$/.test(scope) &&
      !labels.every((label) => label.replace(/\s/g, '') === scope))
  )
    throw new Error('请选中对应输入，直接填数值或说“改为 91%”。')
  const n = Number(match[2]) / (match[3] ? 100 : 1)
  if (!Number.isFinite(n)) throw new Error('请输入有限数值')
  return n
}

function metric(cell: Cell) {
  const m = /^(.+?)[(（](亿元|万元|元|万股|亿股|吨|万片)[）)]$/.exec(cell.label)
  if (cell.percent) return { name: cell.label.replace(/[(（][%％][)）]$/, ''), unit: '%' }
  if (m) return { name: m[1].trim(), unit: m[2] }
}

// Use literal reporting periods and explicit units. Annual guidance never absorbs a quarterly fact.
export function matchingFacts(
  cells: Map<string, Cell>,
  notice: Notice,
  current?: Record<string, number>,
): Change[] {
  const key = (label: string, unit: string) => JSON.stringify([label, unit])
  const candidates = new Map<string, string[]>()
  const report = notice.period.toUpperCase()
  if (!/^20\d\d(?:Q[1-4]|H[12])?$/.test(report)) return []
  for (const [ref, cell] of cells) {
    if (cell.lock || cell.formula !== undefined || typeof cell.value !== 'number') continue
    const header = cell.period
      ?.toUpperCase()
      .replace(/^(?:FY)/, '')
      .replace(/[年\s]/g, '')
      .replace(/(?:E|F|预测)$/, '')
    if (header !== report || period(cell.period ?? '') !== 'estimate') continue
    const m = metric(cell)
    if (!m) continue
    const id = key(m.name, m.unit)
    if (!candidates.has(id)) candidates.set(id, [])
    candidates.get(id)!.push(ref)
  }
  return notice.facts.flatMap((f) => {
    const matches = candidates.get(key(f.label, f.unit))
    if (
      matches?.length !== 1 ||
      !Number.isFinite(f.value) ||
      notice.facts.filter((x) => x.label === f.label).length !== 1
    )
      return []
    const ref = matches[0]
    const cell = cells.get(ref)!
    const before = current?.[ref] ?? Number(cell.value)
    return before === f.value
      ? []
      : [
          {
            ref,
            label: f.label + ' · ' + cell.period,
            before,
            after: f.value,
            unit: f.unit,
            sources: [f.source],
          },
        ]
  })
}
