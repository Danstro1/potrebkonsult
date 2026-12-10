import { useState } from "react"
import { Link } from "react-router-dom"
import { ApiError } from "../../consultations/api/request"
import { FEEDBACK_LABELS } from "../../consultations/feedback"
import type { FeedbackReason } from "../../consultations/types"
import { useStats } from "../hooks/useStats"
import { REFUSAL_LABELS, countOf, formatCount, formatDay, formatMoment, formatRate, formatSeconds } from "../format"
import type { AdminStats } from "../types"
import BarList from "./BarList"
import ColumnChart from "./ColumnChart"
import AdminTabs from "./AdminTabs"
import StatTile from "./StatTile"

const PERIODS = [7, 30, 90]
const ANSWERS = "fill-[#2a78d6]"
const REFUSALS = "fill-[#eb6834]"
const CONSULTATIONS: [string, string, string] = ["консультация", "консультации", "консультаций"]
const REFUSAL_FORMS: [string, string, string] = ["отказ", "отказа", "отказов"]

function Charts({ stats }: { stats: AdminStats }) {
  const days = stats.daily.map(d => formatDay(d.day))
  const buckets = stats.score_histogram
  const thresholdIndex = buckets.findIndex(b => b.start >= stats.threshold - 1e-9)
  return <div className="grid gap-5 lg:grid-cols-2">
    <div className="lg:col-span-2">
      <ColumnChart title="Консультации по дням" categories={days}
        series={[
          { label: "Ответы", fill: ANSWERS, values: stats.daily.map(d => d.consultations - d.refusals) },
          { label: "Отказы", fill: REFUSALS, values: stats.daily.map(d => d.refusals) },
        ]}
        describe={i => `${days[i]}: ${countOf(stats.daily[i].consultations, CONSULTATIONS)}, ` +
          `из них ${countOf(stats.daily[i].refusals, REFUSAL_FORMS)}`}/>
    </div>
    <BarList title="Причины отказов" items={stats.refusal_reasons}
      label={raw => REFUSAL_LABELS[raw] ?? raw} empty="Отказов за период не было."/>
    <BarList title="Чаще всего цитируемые статьи" items={stats.top_articles}
      label={raw => `Статья ${raw}`} empty="Ответов со ссылками за период не было."/>
    {buckets.length > 0 && <ColumnChart title="Сходство лучшего фрагмента с вопросом"
      categories={buckets.map(b => b.start.toFixed(2))}
      series={[{ label: "Консультации", fill: ANSWERS, values: buckets.map(b => b.count) }]}
      describe={i => `Сходство ${buckets[i].start.toFixed(2)}–${buckets[i].end.toFixed(2)}: ` +
        countOf(buckets[i].count, CONSULTATIONS)} edgeLabels
      marker={thresholdIndex >= 0 ? { index: thresholdIndex, label: `порог ${stats.threshold}` } : undefined}/>}
    <BarList title="Модели" items={stats.models} empty="Нет данных о модели."/>
    <BarList title="Почему ответы не помогли" items={stats.feedback_reasons}
      label={raw => FEEDBACK_LABELS[raw as FeedbackReason] ?? raw} empty="Причин за период не указывали."/>
    <section className="rounded-xl border bg-surface p-5">
      <h2 className="font-semibold">Последние комментарии к отзывам</h2>
      {stats.recent_comments.length === 0 ? <p className="mt-3 text-sm text-slate-600">Комментариев за период нет.</p> :
        <ul className="mt-3 space-y-3">{stats.recent_comments.map(c => <li key={c.created_at} className="border-t pt-3 first:border-t-0 first:pt-0">
          <p className="whitespace-pre-wrap break-words">{c.comment}</p>
          <p className="mt-1 text-sm text-slate-600">{formatMoment(c.created_at)}
            {c.reason && ` · ${FEEDBACK_LABELS[c.reason as FeedbackReason] ?? c.reason}`}</p>
        </li>)}</ul>}
    </section>
  </div>
}

export default function AdminDashboard() {
  const [days, setDays] = useState(30)
  const stats = useStats(days)
  if (stats.error instanceof ApiError && stats.error.status === 401)
    return <p role="alert">Войдите в аккаунт администратора. <Link className="text-teal-800 underline" to="/">На главную</Link></p>
  if (stats.error instanceof ApiError && stats.error.status === 403)
    return <p role="alert">Недостаточно прав для просмотра аналитики. <Link className="text-teal-800 underline" to="/">На главную</Link></p>
  if (stats.error)
    return <p role="alert">{stats.error.message} <button onClick={() => stats.refetch()}>Повторить</button></p>
  const data = stats.data
  return <div className={`space-y-5 ${stats.isPlaceholderData ? "opacity-60" : ""}`}>
    <AdminTabs/>
    <h1 className="text-3xl font-semibold">Аналитика</h1>
    <div role="group" aria-label="Период" className="flex flex-wrap gap-2">
      {PERIODS.map(period => <button key={period} aria-pressed={days === period} onClick={() => setDays(period)}
        className={days === period ? "bg-teal-700 text-white" : "bg-stone-100"}>{period} дней</button>)}
    </div>
    {!data ? <p role="status">Загружаем статистику…</p> : <>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <StatTile label="Консультации" value={formatCount(data.consultations)}/>
        <StatTile label="Активные пользователи" value={formatCount(data.active_users)}
          note={`Всего ${formatCount(data.total_users)}, новых ${formatCount(data.new_users)}`}/>
        <StatTile label="Доля отказов" value={formatRate(data.refusal_rate)}
          note={countOf(data.refusals, REFUSAL_FORMS)}/>
        <StatTile label="Полезные ответы" value={formatRate(data.helpful_rate)}
          note={`Оценок: ${formatCount(data.rated)}`}/>
        <StatTile label="Время ответа, медиана" value={formatSeconds(data.latency_p50_ms)}
          note={`95% быстрее ${formatSeconds(data.latency_p95_ms)}`}/>
      </div>
      {data.with_metrics < data.consultations && <p className="text-sm text-slate-600">
        Время ответа, модели и сходство посчитаны по {formatCount(data.with_metrics)} из {countOf(data.consultations, ["консультации", "консультаций", "консультаций"])}:
        остальные созданы до обновления статистики.</p>}
      {data.consultations === 0 ? <p className="rounded-xl border bg-surface p-5">Нет данных за выбранный период.</p>
        : <Charts stats={data}/>}
      <p className="text-sm text-slate-600">Тексты вопросов на этой странице не показываются: только обезличенные счётчики.</p>
    </>}
  </div>
}
