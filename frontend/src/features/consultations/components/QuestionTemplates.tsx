import { QUESTION_TEMPLATES } from "../templates"

interface Props {
  disabled: boolean
  onPick: (text: string) => void
}

export default function QuestionTemplates({ disabled, onPick }: Props) {
  return <div>
    <p className="font-medium">Типовые ситуации</p>
    <ul className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
      {QUESTION_TEMPLATES.map(template => <li key={template.title}>
        <button type="button" disabled={disabled} onClick={() => onPick(template.text)}
          className="h-full w-full border border-teal-200 bg-teal-50 text-left text-teal-950 hover:bg-teal-100">
          {template.title}</button>
      </li>)}
    </ul>
  </div>
}
