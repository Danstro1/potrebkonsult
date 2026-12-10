import { QUESTION_TEMPLATES } from "../templates"

interface Props {
  disabled: boolean
  onPick: (text: string) => void
}

export default function QuestionTemplates({ disabled, onPick }: Props) {
  return <div className="flex flex-wrap items-center gap-x-1 gap-y-2 text-[15px]">
    <span className="mr-1 text-slate-500">Например:</span>
    {QUESTION_TEMPLATES.map(template => <button key={template.title} type="button" disabled={disabled}
      onClick={() => onPick(template.text)}
      className="rounded-full px-3 py-1 text-teal-800 hover:bg-teal-50">{template.title}</button>)}
  </div>
}
