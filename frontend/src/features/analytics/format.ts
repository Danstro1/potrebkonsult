const integer = new Intl.NumberFormat("ru-RU")
const percent = new Intl.NumberFormat("ru-RU", { style: "percent", maximumFractionDigits: 0 })
const seconds = new Intl.NumberFormat("ru-RU", { maximumFractionDigits: 1 })
const shortDate = new Intl.DateTimeFormat("ru-RU", { day: "numeric", month: "short", timeZone: "UTC" })

export const formatCount = (value: number) => integer.format(value)

const plurals = new Intl.PluralRules("ru-RU")

/** «1 отказ», «3 отказа», «5 отказов»: forms — [one, few, many]. */
export function countOf(value: number, forms: [string, string, string]): string {
  const rule = plurals.select(value)
  const form = rule === "one" ? forms[0] : rule === "few" ? forms[1] : forms[2]
  return `${formatCount(value)} ${form}`
}
export const formatRate = (value: number | null) => (value === null ? "—" : percent.format(value))
export const formatSeconds = (ms: number | null) => (ms === null ? "—" : `${seconds.format(ms / 1000)} с`)
export const formatDay = (isoDate: string) => shortDate.format(new Date(isoDate + "T00:00:00Z"))

// Совпадает с часовым поясом суток на графиках (STATS_TIMEZONE на backend).
const moment = new Intl.DateTimeFormat("ru-RU", {
  day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Europe/Moscow",
})
export const formatMoment = (isoDateTime: string) => moment.format(new Date(isoDateTime))

/** Шаг шкалы из ряда 1, 2, 5 × 10ⁿ, чтобы деления были круглыми. */
export function niceStep(max: number, ticks = 3): number {
  if (max <= 0) return 1
  const raw = max / ticks
  const power = 10 ** Math.floor(Math.log10(raw))
  const step = [1, 2, 5, 10].find(m => m * power >= raw) ?? 10
  return Math.max(1, step * power)
}

export const REFUSAL_LABELS: Record<string, string> = {
  no_context: "В базе нет подходящих статей",
  model_refused: "Модель отказалась отвечать",
  no_citations: "В ответе не было ссылок",
  bad_citation: "Ссылка на несуществующий источник",
  wrong_language: "Ответ не на русском языке",
  unknown: "Причина не записана (до обновления)",
}
