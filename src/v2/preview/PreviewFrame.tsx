import Link from "next/link";
import { BarChart3, ChevronRight, ClipboardList, Clock, FileText, Files, LayoutList, Upload, Workflow } from "lucide-react";
import type { ReactNode } from "react";
import styles from "./registry-preview.module.css";

// Shared V2 visual frame; intentionally adopted by S-01 only in this change.
export function PreviewFrame({ children, processesHref }: { children: ReactNode; processesHref: string | null }) {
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
