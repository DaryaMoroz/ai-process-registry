import Link from "next/link";
import { BarChart3, ChevronRight, ClipboardList, Clock, FileText, Files, LayoutList, Upload, Workflow, Download, Settings } from "lucide-react";
import type { ReactNode } from "react";
import styles from "./registry-preview.module.css";
import workspace from "./workspace-preview.module.css";

// Shared V2 Preview frame; S-01 retains its original navigation and layout.
export function PreviewFrame({ children, processesHref, hypothesesHref, active = "registry" }: { children: ReactNode; processesHref: string | null; hypothesesHref?: string; active?: "registry" | "processes" | "interviews" | "prioritization" }) {
  if (active === "processes" || active === "interviews" || active === "prioritization") return <div className={`${styles.frame} ${workspace.frame}`}>
    <aside className={`${styles.sidebar} ${workspace.sidebar}`}>
      <Link href="/registry" className={styles.brand}><span className={styles.brandIcon}><LayoutList size={18} aria-hidden="true" /></span><span>Анализ процессов<small>Методика 2.0 · Preview</small></span></Link>
      <nav aria-label="Основные разделы">
        <Link href="/registry"><ClipboardList size={18} aria-hidden="true" />Реестр</Link>
        <Link href={processesHref ?? "/processes"} aria-current={hypothesesHref || active !== "processes" ? undefined : "page"} className={hypothesesHref || active !== "processes" ? undefined : styles.activeItem}><Workflow size={18} aria-hidden="true" />Процессы</Link>
        {hypothesesHref && <Link href={hypothesesHref} aria-current="location" className={styles.activeItem}><Files size={18} aria-hidden="true" />Гипотезы</Link>}
        {active === "interviews" ? <span aria-current="page" className={styles.activeItem}><FileText size={18} aria-hidden="true" />Интервью</span> : <span aria-disabled="true" title="Раздел пока недоступен в Preview"><FileText size={18} aria-hidden="true" />Интервью</span>}
        {active === "prioritization" ? <span aria-current="page" className={styles.activeItem}><BarChart3 size={18} aria-hidden="true" />Приоритизация</span> : <span aria-disabled="true" title="Раздел пока недоступен в Preview"><BarChart3 size={18} aria-hidden="true" />Результаты</span>}
        <span aria-disabled="true" title="Экспорт пока недоступен в Preview"><Download size={18} aria-hidden="true" />Экспорт</span>
      </nav>
      <span className={workspace.settings} aria-disabled="true" title="Настройки пока недоступны"><Settings size={17} aria-hidden="true" />Настройки</span>
    </aside>
    <section className={workspace.main}>{children}</section>
  </div>;
  return <div className={styles.frame}>
    <header className={styles.topbar}>
      <Link href="/registry" className={styles.brand}><span className={styles.brandIcon}><LayoutList size={18} aria-hidden="true" /></span>Анализ процессов</Link>
      <nav className={styles.topnav} aria-label="Основные разделы">
        <Link className={styles.activeTab} aria-current="page" href="/registry"><ClipboardList size={18} aria-hidden="true" />Реестр</Link>
        {processesHref ? <Link href={processesHref}><Workflow size={18} aria-hidden="true" />Процессы</Link> : <span aria-disabled="true" title="Сначала обработайте реестр"><Workflow size={18} aria-hidden="true" />Процессы</span>}
        <span aria-disabled="true" title="Гипотезы доступны из карточки процесса"><Files size={18} aria-hidden="true" />Гипотезы</span>
        <span aria-disabled="true" title="Раздел пока недоступен в Preview"><FileText size={18} aria-hidden="true" />Интервью</span>
        <span aria-disabled="true" title="Раздел пока недоступен в Preview"><BarChart3 size={18} aria-hidden="true" />Аналитика</span>
      </nav>
      <span className={styles.previewLabel}>V2 Preview</span>
    </header>
    <div className={styles.body}>
      <aside className={styles.sidebar}><h2>Реестр</h2><nav aria-label="Разделы реестра">
        <Link href="/registry" aria-current="page" className={styles.activeItem}><Upload size={17} aria-hidden="true" />Загрузка реестра</Link>
        <span aria-disabled="true" title="История загрузок не предоставляется текущим API"><Clock size={17} aria-hidden="true" />История загрузок</span>
        <span aria-disabled="true" title="Список версий не предоставляется текущим API"><FileText size={17} aria-hidden="true" />Версии реестра</span>
      </nav></aside>
      <section className={styles.content}>
        <nav className={styles.breadcrumb} aria-label="Путь"><Link href="/registry">Реестр</Link><ChevronRight size={12} aria-hidden="true" /><span aria-current="page">Загрузка реестра</span></nav>
        {children}
      </section>
    </div>
  </div>;
}
