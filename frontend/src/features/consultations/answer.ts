export interface AnswerParts {
  /** Вывод одной-двумя фразами; null — выделить нечего. */
  summary: string | null
  /** Пояснение, абзацы разделены пустой строкой. */
  details: string
  /** Шаги «Что делать» без нумерации. */
  steps: string[]
}

type Section = "summary" | "details" | "steps"

const HEADING = /^(коротко|подробнее|что делать(?: дальше)?)\s*:\s*/i
const STEP_MARK = /^(?:\d+[.)]|[-•*])\s*/

function section(heading: string): Section {
  const name = heading.toLowerCase()
  return name === "коротко" ? "summary" : name === "подробнее" ? "details" : "steps"
}

/**
 * Делит ответ модели на разделы «Коротко / Подробнее / Что делать».
 *
 * Модель не всегда соблюдает формат, а ответы из истории написаны до него. Без заголовков
 * первый абзац показывается как вывод (модели начинают с главного), остальное — пояснением.
 */
export function parseAnswer(text: string): AnswerParts {
  const parts: Record<Section, string[]> = { summary: [], details: [], steps: [] }
  let current: Section | null = null
  const before: string[] = []
  for (const line of text.split("\n")) {
    const heading = HEADING.exec(line.trim())
    if (heading) {
      current = section(heading[1])
      const rest = line.trim().slice(heading[0].length)
      if (rest) parts[current].push(rest)
    } else (current ? parts[current] : before).push(line)
  }
  if (current === null) {
    const paragraphs = text.trim().split(/\n\s*\n/)
    return paragraphs.length > 1
      ? { summary: paragraphs[0].trim(), details: paragraphs.slice(1).join("\n\n").trim(), steps: [] }
      : { summary: null, details: text.trim(), steps: [] }
  }
  return {
    summary: parts.summary.join(" ").trim() || null,
    details: [...before, ...parts.details].join("\n").trim(),
    steps: parts.steps.map(line => line.trim().replace(STEP_MARK, "")).filter(Boolean),
  }
}
