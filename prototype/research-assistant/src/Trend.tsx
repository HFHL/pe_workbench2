import { useEffect, useRef } from 'react'
import { init, use } from 'echarts/core'
import { LineChart } from 'echarts/charts'
import { GridComponent, TooltipComponent } from 'echarts/components'
import { CanvasRenderer } from 'echarts/renderers'
import { actuals, estimates, periods } from './examples'
import { IconArrowUpRight } from '@tabler/icons-react'
use([LineChart, GridComponent, TooltipComponent, CanvasRenderer])

export default function Trend({ open }: { open: (source: number, quarter?: number) => void }) {
  const target = useRef<HTMLDivElement>(null)
  const handler = useRef(open)
  handler.current = open
  useEffect(() => {
    const el = target.current!
    const chart = init(el, undefined, { renderer: 'canvas' })
    const peach = '#ffb574',
      dark = '#111110'
    const mk = (data: number[], label: string, color: string, expected = false) => ({
      name: label,
      type: 'line',
      data: data.map((value, i) =>
        i === 4
          ? {
              value,
              symbolSize: 10,
              label: {
                show: true,
                formatter: '{c}%',
                position: 'right',
                offset: [6, 0],
                fontSize: 15,
                color,
                fontWeight: 600,
              },
            }
          : value,
      ),
      smooth: 0.21,
      showSymbol: true,
      symbol: 'circle',
      symbolSize: expected ? 5 : 7,
      lineStyle: { width: expected ? 1.7 : 2.6, type: expected ? 'dashed' : 'solid', color },
      itemStyle: { color, borderColor: dark, borderWidth: 1.4 },
      emphasis: { scale: 1.5 },
      z: expected ? 1 : 3,
    })
    chart.setOption({
      animation: false,
      textStyle: { fontFamily: '-apple-system, PingFang SC, sans-serif' },
      grid: { top: 20, bottom: 36, left: 32, right: 59 },
      xAxis: {
        type: 'category',
        boundaryGap: false,
        data: periods,
        axisLine: { show: false },
        axisTick: { show: false },
        axisLabel: { color: '#a39f9b', fontSize: 12, margin: 16, interval: 0 },
      },
      yAxis: {
        type: 'value',
        min: 28,
        max: 33,
        interval: 1,
        axisLabel: { show: false },
        splitLine: { lineStyle: { type: 'dashed', color: '#343332' } },
      },
      tooltip: {
        trigger: 'axis',
        confine: true,
        backgroundColor: '#252422',
        borderColor: '#41403d',
        borderWidth: 1,
        padding: 12,
        textStyle: { color: '#faf5f0', fontSize: 13 },
        valueFormatter: (v: number) => v + '%',
        axisPointer: { lineStyle: { color: '#77736e', type: 'dashed' } },
      },
      series: [mk(actuals, '实际毛利率', peach), mk(estimates, '模型预期', '#aca8a3', true)],
    })
    chart.on('click', (e) => handler.current(e.seriesIndex === 1 ? 1 : 0, e.dataIndex))
    const observer = new ResizeObserver(() => chart.resize())
    observer.observe(el)
    return () => {
      observer.disconnect()
      chart.dispose()
    }
  }, [])
  return (
    <figure className="trend">
      <figcaption>
        <button onClick={() => open(0)}>
          季度毛利率 <IconArrowUpRight size={16} />
        </button>
        <div>
          <button onClick={() => open(0)}>实际</button>
          <button onClick={() => open(1)}>预期</button>
        </div>
      </figcaption>
      <div
        ref={target}
        className="plot"
        role="img"
        aria-label="本季毛利率 29%，模型预测 32%。上年同期为 31%。点击季度毛利率标题查看数据表。"
      />
    </figure>
  )
}
