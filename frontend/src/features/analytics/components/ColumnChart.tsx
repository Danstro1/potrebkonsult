import { useState } from "react"
import { useWidth } from "../hooks/useWidth"
import { formatCount, niceStep } from "../format"

export interface ColumnSeries {
  label: string
  /** Класс Tailwind с заливкой, например fill-[#2a78d6]. */
  fill: string
  values: number[]
}

interface Props {
  title: string
  categories: string[]
  series: ColumnSeries[]
  /** Текст подсказки для столбца при наведении и фокусе. */
  describe: (index: number) => string
  /** Вертикальная отметка перед столбцом с этим индексом. */
  marker?: { index: number; label: string }
  /** Подписи на левых границах столбцов: у гистограммы категория — начало интервала. */
  edgeLabels?: boolean
}

const HEIGHT = 200
const TOP = 20
const BOTTOM = 24
const LEFT = 36
const GAP = 2
const RADIUS = 4

/** Столбец со скруглённым верхом и прямым основанием. */
function columnPath(x: number, y: number, width: number, height: number, rounded: boolean): string {
  const r = rounded ? Math.min(RADIUS, height, width / 2) : 0
  return `M${x},${y + height}V${y + r}Q${x},${y} ${x + r},${y}H${x + width - r}` +
    `Q${x + width},${y} ${x + width},${y + r}V${y + height}Z`
}

export default function ColumnChart({ title, categories, series, describe, marker, edgeLabels }: Props) {
  const [ref, width] = useWidth<HTMLDivElement>()
  const [active, setActive] = useState<number | null>(null)
  const totals = categories.map((_, i) => series.reduce((sum, s) => sum + s.values[i], 0))
  const step = niceStep(Math.max(...totals, 1))
  const top = Math.ceil(Math.max(...totals, 1) / step) * step
  const ticks = Array.from({ length: top / step + 1 }, (_, i) => i * step)
  const plotWidth = Math.max(width - LEFT, 0)
  const plotHeight = HEIGHT - TOP - BOTTOM
  const band = categories.length ? plotWidth / categories.length : 0
  const barWidth = Math.max(Math.min(24, band * 0.7), 1)
  const y = (value: number) => TOP + plotHeight - (value / top) * plotHeight
  const labelEvery = Math.max(1, Math.ceil(categories.length / Math.max(1, Math.floor(plotWidth / 56))))

  return <figure className="rounded-xl border bg-surface p-5">
    <figcaption className="font-semibold">{title}</figcaption>
    {series.length > 1 && <ul className="mt-2 flex flex-wrap gap-4 text-sm text-slate-600">
      {series.map(s => <li key={s.label} className="flex items-center gap-2">
        <svg width="12" height="12" aria-hidden="true"><rect width="12" height="12" rx="2" className={s.fill}/></svg>
        {s.label}</li>)}
    </ul>}
    <p className="mt-2 min-h-6 text-sm text-slate-700" aria-live="polite">
      {active === null ? "Наведите или нажмите на столбец, чтобы увидеть значения" : describe(active)}</p>
    <div ref={ref} className="mt-1">
      {width > 0 && <svg width={width} height={HEIGHT} role="group" aria-label={title}>
        {ticks.map(tick => <g key={tick}>
          <line x1={LEFT} x2={width} y1={y(tick)} y2={y(tick)}
            className={tick === 0 ? "stroke-stone-300" : "stroke-stone-200"} strokeWidth="1"/>
          <text x={LEFT - 6} y={y(tick)} dy="0.32em" textAnchor="end"
            className="fill-slate-500 text-xs tabular-nums">{formatCount(tick)}</text>
        </g>)}
        {categories.map((category, i) => {
          const x = LEFT + i * band + (band - barWidth) / 2
          const filled = series.map((s, k) => ({ s, k })).filter(({ s }) => s.values[i] > 0)
          let base = TOP + plotHeight
          return <g key={category} tabIndex={0} aria-label={describe(i)}
            className={`outline-none ${active !== null && active !== i ? "opacity-60" : ""}`}
            onMouseEnter={() => setActive(i)} onMouseLeave={() => setActive(null)}
            onFocus={() => setActive(i)} onBlur={() => setActive(null)}>
            <rect x={LEFT + i * band} y={TOP} width={band} height={plotHeight} className="fill-transparent"/>
            {filled.map(({ s, k }, position) => {
              const height = (s.values[i] / top) * plotHeight
              const isTop = position === filled.length - 1
              // Зазор 2px между сегментами стопки вместо обводки.
              const drawn = Math.max(height - (position > 0 ? GAP : 0), 0.5)
              base -= height
              return <path key={k} className={s.fill} d={columnPath(x, base, barWidth, drawn, isTop)}/>
            })}
            {i % labelEvery === 0 && <text x={LEFT + i * band + (edgeLabels ? 0 : band / 2)} y={HEIGHT - 6}
              textAnchor="middle"
              className="fill-slate-500 text-xs">{category}</text>}
          </g>
        })}
        {marker && <g>
          <line x1={LEFT + marker.index * band} x2={LEFT + marker.index * band} y1={TOP - 6} y2={TOP + plotHeight}
            className="stroke-slate-700" strokeWidth="1"/>
          <text x={LEFT + marker.index * band + 4} y={TOP - 8} className="fill-slate-700 text-xs">{marker.label}</text>
        </g>}
      </svg>}
    </div>
    <details className="mt-3 text-sm">
      <summary className="cursor-pointer text-teal-800">Таблица</summary>
      <table className="mt-2 w-full text-left tabular-nums">
        <thead><tr><th className="py-1 pr-4 font-medium">—</th>
          {series.map(s => <th key={s.label} className="py-1 pr-4 font-medium">{s.label}</th>)}</tr></thead>
        <tbody>{categories.map((category, i) => <tr key={category} className="border-t">
          <td className="py-1 pr-4">{category}</td>
          {series.map(s => <td key={s.label} className="py-1 pr-4">{formatCount(s.values[i])}</td>)}
        </tr>)}</tbody>
      </table>
    </details>
  </figure>
}
