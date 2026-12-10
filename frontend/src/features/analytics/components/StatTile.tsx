interface Props {
  label: string
  value: string
  note?: string
}

export default function StatTile({ label, value, note }: Props) {
  return <div className="rounded-xl border bg-surface p-5">
    <p className="text-sm text-slate-600">{label}</p>
    <p className="mt-1 text-3xl font-semibold">{value}</p>
    {note && <p className="mt-1 text-sm text-slate-600">{note}</p>}
  </div>
}
