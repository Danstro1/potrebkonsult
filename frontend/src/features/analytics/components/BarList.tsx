import { useWidth } from "../hooks/useWidth"
import { formatCount } from "../format"
import type { LabelCount } from "../types"

interface Props {
  title: string
  items: LabelCount[]
  label?: (raw: string) => string
  empty: string
}

const BAR = 12
const VALUE_SPACE = 56
const RADIUS = 4

/** Полоса со скруглённым концом данных и прямым основанием слева. */
function barPath(width: number): string {
  const r = Math.min(RADIUS, width / 2, BAR / 2)
  return `M0,0H${width - r}Q${width},0 ${width},${r}V${BAR - r}Q${width},${BAR} ${width - r},${BAR}H0Z`
}

/** Одна серия, все значения подписаны у конца полосы, поэтому легенда и подсказки не нужны. */
export default function BarList({ title, items, label = raw => raw, empty }: Props) {
  const [ref, width] = useWidth<HTMLElement>()
  const max = Math.max(...items.map(item => item.count), 1)
  const track = Math.max(width - VALUE_SPACE, 0)
  return <figure ref={ref} className="rounded-xl border bg-surface p-5">
    <figcaption className="font-semibold">{title}</figcaption>
    {items.length === 0 ? <p className="mt-3 text-sm text-slate-600">{empty}</p> :
      <ul className="mt-3 space-y-3">{items.map(item => {
        const barWidth = Math.max((item.count / max) * track, 2)
        return <li key={item.label}>
          <p className="text-sm text-slate-700">{label(item.label)}</p>
          {width > 0 && <svg width={width} height={BAR + 4} aria-label={`${label(item.label)}: ${formatCount(item.count)}`}>
            <path d={barPath(barWidth)} transform="translate(0,2)" className="fill-[#2a78d6]"/>
            <text x={barWidth + 8} y={BAR / 2 + 2} dy="0.35em" className="fill-slate-900 text-sm font-medium tabular-nums">
              {formatCount(item.count)}</text>
          </svg>}
        </li>
      })}</ul>}
  </figure>
}
