"use client";

import { useSearchParams } from "next/navigation";
import { NavigationContext, PreviewLink as Link, previewContext, type PreviewContext } from "./navigation";
import { BarChart3, ChevronRight, ClipboardList, Clock, FileText, Files, LayoutList, Upload, Workflow, Download, Settings } from "lucide-react";
import type { ReactNode } from "react";
import styles from "./registry-preview.module.css";
import workspace from "./workspace-preview.module.css";

type Section = "registry" | "processes" | "interviews" | "prioritization";

export function PreviewFrame({ children, processesHref, context, active = "registry", hypothesesActive = false }: {
  children: ReactNode; processesHref: string | null; context?: PreviewContext; active?: Section; hypothesesActive?: boolean;
}) {
  const incoming = previewContext(useSearchParams());
  const registryVersion = context?.registryVersion ?? new URLSearchParams(processesHref?.split("?")[1]).get("registryVersion");
  const sameRegistry = !registryVersion || !incoming.registryVersion || registryVersion === incoming.registryVersion;
  const sameProcess = !context?.process || !incoming.process || context.process === incoming.process;
  const sameHypothesis = !context?.hypothesis || !incoming.hypothesis || context.hypothesis === incoming.hypothesis;
  const navigation = { ...(sameRegistry && sameProcess && sameHypothesis ? incoming : {}), ...(registryVersion ? { registryVersion } : {}), ...context };
  const page = (section: Section) => active === section && !(section === "processes" && hypothesesActive) ? "page" : undefined;
  const className = active === "registry" ? styles.activeTab : styles.activeItem;
  const menu = <nav className={active === "registry" ? styles.topnav : undefined} aria-label="Основные разделы">
    <Link href="/registry" aria-current={page("registry")} className={page("registry") ? className : undefined}><ClipboardList size={18} aria-hidden="true" />Реестр</Link>
    <Link href={processesHref ?? "/processes"} aria-current={page("processes")} className={page("processes") ? className : undefined}><Workflow size={18} aria-hidden="true" />Процессы</Link>
    {navigation.process ? <Link href={"/processes/" + encodeURIComponent(navigation.process) + "/hypotheses"} aria-current={hypothesesActive ? "location" : undefined} className={hypothesesActive ? className : undefined}><Files size={18} aria-hidden="true" />Гипотезы</Link> : active === "registry" && <span aria-disabled="true" title="Гипотезы доступны из карточки процесса"><Files size={18} aria-hidden="true" />Гипотезы</span>}
    <Link href="/interviews" aria-current={page("interviews")} className={page("interviews") ? className : undefined}><FileText size={18} aria-hidden="true" />Интервью</Link>
    <Link href="/prioritization" aria-current={page("prioritization")} className={page("prioritization") ? className : undefined}><BarChart3 size={18} aria-hidden="true" />Приоритизация</Link>
    {active !== "registry" && <span aria-disabled="true" title="Экспорт пока недоступен в Preview"><Download size={18} aria-hidden="true" />Экспорт</span>}
  </nav>;
  return <NavigationContext.Provider value={navigation}>{active !== "registry" ? <div className={`${styles.frame} ${workspace.frame}`}>
    <aside className={`${styles.sidebar} ${workspace.sidebar}`}>
      <Link href="/registry" className={styles.brand}><span className={styles.brandIcon}><LayoutList size={18} aria-hidden="true" /></span><span>Анализ процессов<small>Методика 2.0 · Preview</small></span></Link>
      {menu}
      <span className={workspace.settings} aria-disabled="true" title="Настройки пока недоступны"><Settings size={17} aria-hidden="true" />Настройки</span>
    </aside>
    <section className={workspace.main}>{children}</section>
  </div> : <div className={styles.frame}>
    <header className={styles.topbar}>
      <Link href="/registry" className={styles.brand}><span className={styles.brandIcon}><LayoutList size={18} aria-hidden="true" /></span>Анализ процессов</Link>
      {menu}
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
  </div>}</NavigationContext.Provider>;
}
