import { IconCpu, IconCar, IconBrandWechat, IconBuilding } from '@tabler/icons-react'

const identities = [
  ['长鑫科技', IconCpu, 'jade'],
  ['腾讯控股', IconBrandWechat, 'azure'],
  ['地平线', IconCar, 'azure'],
] as const
export function CompanyIcon({ name, small = false }: { name: string; small?: boolean }) {
  const hit = identities.find(([firm]) => firm === name)
  const Sign = hit?.[1] ?? IconBuilding
  return (
    <i aria-hidden="true" className={'company-icon ' + (hit?.[2] ?? 'jade') + (small ? ' small-mark' : '')}>
      {hit || !name ? <Sign size={small ? 14 : 22} /> : name[0]}
    </i>
  )
}
