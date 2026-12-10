import type { ButtonHTMLAttributes } from "react"

type Variant = "primary" | "secondary" | "ghost" | "danger"
type Size = "md" | "lg"

const VARIANTS: Record<Variant, string> = {
  primary: "bg-teal-700 text-white shadow-sm hover:bg-teal-800",
  secondary: "border border-slate-300 bg-white text-slate-800 hover:border-teal-600 hover:text-teal-800",
  ghost: "bg-transparent text-slate-600 hover:bg-stone-100 hover:text-slate-900",
  danger: "bg-red-600 text-white hover:bg-red-700",
}

const SIZES: Record<Size, string> = {
  md: "px-4 py-2",
  lg: "px-6 py-3 text-lg",
}

interface Props extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant
  size?: Size
}

/** Кнопка с вариантом важности: главное действие на экране — primary, одно. */
export default function Button({ variant = "secondary", size = "md", className = "", type = "button", ...props }: Props) {
  return <button type={type} {...props}
    className={`inline-flex items-center justify-center gap-2 rounded-xl font-medium transition-colors ${VARIANTS[variant]} ${SIZES[size]} ${className}`}/>
}
