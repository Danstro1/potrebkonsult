const PATHS = {
  scale: "M12 3v18M7 21h10M4 7h16M7 7l-3 7a3 3 0 0 0 6 0zM17 7l-3 7a3 3 0 0 0 6 0z",
  document: "M7 3h7l5 5v13H7zM14 3v5h5M10 13h6M10 17h6",
  download: "M12 4v11M7 10l5 5 5-5M5 20h14",
  copy: "M9 9h11v11H9zM5 15V5a1 1 0 0 1 1-1h9",
  thumbUp: "M7 11v9H4v-9zM7 11l4-7c1.5 0 2.5 1 2 3l-1 3h5.5a2 2 0 0 1 2 2.4l-1.4 6A2 2 0 0 1 16.2 20H7",
  thumbDown: "M7 13V4H4v9zM7 13l4 7c1.5 0 2.5-1 2-3l-1-3h5.5a2 2 0 0 0 2-2.4l-1.4-6A2 2 0 0 0 16.2 4H7",
  trash: "M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3",
  alert: "M12 3l9.5 17h-19zM12 10v4M12 17.5v.01",
  check: "M5 12.5l4.5 4.5L19 7",
  arrow: "M5 12h14M13 6l6 6-6 6",
  stop: "M7 7h10v10H7z",
  info: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 11v5M12 7.5v.01",
  book: "M4 5.5A2.5 2.5 0 0 1 6.5 3H20v15H6.5A2.5 2.5 0 0 0 4 20.5zM4 20.5V5.5",
  lock: "M6 11h12v9H6zM8.5 11V8a3.5 3.5 0 0 1 7 0v3",
  edit: "M4 20h4L19 9l-4-4L4 16zM13 7l4 4",
  collapse: "M6 15l6-6 6 6",
  sun: "M12 17a5 5 0 1 0 0-10 5 5 0 0 0 0 10zM12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4",
  moon: "M20 14.5A8.5 8.5 0 0 1 9.5 4 8.5 8.5 0 1 0 20 14.5z",
}

export type IconName = keyof typeof PATHS

/** Контурная иконка 24×24; цвет и размер задаются классами Tailwind. */
export default function Icon({ name, className = "h-5 w-5" }: { name: IconName; className?: string }) {
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"
    strokeLinejoin="round" aria-hidden="true" className={`shrink-0 ${className}`}><path d={PATHS[name]}/></svg>
}
