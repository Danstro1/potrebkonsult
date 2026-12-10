import { createRoot } from "react-dom/client"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { BrowserRouter, Link, Route, Routes } from "react-router-dom"
import Workspace from "./features/consultations/components/Workspace"
import Demo from "./features/consultations/components/Demo"
import UserMenu from "./features/consultations/components/UserMenu"
import ThemeToggle from "./components/ui/ThemeToggle"
import DemoLink from "./features/consultations/components/DemoLink"
import AdminDashboard from "./features/analytics/components/AdminDashboard"
import AdminLink from "./features/analytics/components/AdminLink"
import KnowledgeBase from "./features/knowledge/components/KnowledgeBase"
import Icon from "./components/ui/Icon"
import "./index.css"

const client = new QueryClient({defaultOptions: {queries: {retry: false}}})
createRoot(document.getElementById("root")!).render(
  <QueryClientProvider client={client}><BrowserRouter>
    <header className="sticky top-0 z-10 border-b border-stone-200/70 bg-paper/90 backdrop-blur">
      <nav className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3">
        <Link to="/" className="flex items-center gap-3">
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-teal-700 text-white"><Icon name="scale" className="h-6 w-6"/></span>
          <span><span className="block font-display text-xl font-semibold leading-tight text-slate-900">ПотребКонсульт</span>
            <span className="block text-xs leading-tight text-slate-500">Справочный помощник · не заменяет консультацию юриста</span></span>
        </Link>
        <div className="flex flex-wrap items-center gap-1 text-[15px]">
          <AdminLink/>
          <DemoLink/>
          <ThemeToggle/>
          <UserMenu/>
        </div>
      </nav>
    </header>
    <main className="mx-auto max-w-7xl px-4 py-6 md:py-10"><Routes><Route path="/" element={<Workspace/>}/>
      <Route path="/demo" element={<Demo/>}/>
      <Route path="/admin" element={<AdminDashboard/>}/>
      <Route path="/admin/knowledge" element={<KnowledgeBase/>}/></Routes></main>
    <footer className="border-t border-stone-200">
      <div className="mx-auto flex max-w-7xl flex-wrap justify-between gap-2 px-4 py-6 text-sm text-slate-500">
        <span>ПотребКонсульт — учебный проект. Ответы формирует языковая модель по тексту закона.</span>
        <a className="underline hover:text-teal-800" href="https://www.rospotrebnadzor.ru/" target="_blank" rel="noopener noreferrer">Роспотребнадзор</a>
      </div>
    </footer>
  </BrowserRouter></QueryClientProvider>
)
