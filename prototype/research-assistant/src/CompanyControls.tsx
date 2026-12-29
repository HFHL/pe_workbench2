import { IconArrowsSort, IconChevronDown, IconTrash } from '@tabler/icons-react'
import { companySorts } from './board'
import type { CompanySort } from './types'
import { useDesk } from './useDesk'

export function CompanyOrder() {
  const { state, setCompanySort } = useDesk()
  return (
    <label className="company-order">
      <IconArrowsSort size={15} />
      <select
        aria-label="标的排序"
        value={state.companySort ?? 'activity'}
        onChange={(e) => setCompanySort(e.currentTarget.value as CompanySort)}
      >
        {Object.entries(companySorts).map(([value, label]) => (
          <option key={value} value={value}>
            {label}
          </option>
        ))}
      </select>
      <IconChevronDown size={13} />
    </label>
  )
}

export function DeleteCompany({ name }: { name: string }) {
  const { show } = useDesk()
  return (
    <button
      className="icon-btn company-delete"
      aria-label={'删除标的 ' + name}
      title={'删除标的 ' + name}
      onClick={() => show('deleteCompany', { text: name })}
    >
      <IconTrash size={16} />
    </button>
  )
}

export function ActivityTime({ at }: { at: number }) {
  const date = new Date(at)
  const label = date.toLocaleString('zh-CN', {
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  })
  return (
    <time dateTime={date.toISOString()} title={'最近动态 · ' + date.toLocaleString('zh-CN')}>
      {label}
    </time>
  )
}
