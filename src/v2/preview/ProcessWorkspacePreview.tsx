"use client";

import { PreviewLink as Link } from "./navigation";
import { useSearchParams } from "next/navigation";
import { ArrowRight, BarChart3, ChevronLeft, ChevronRight, FileSpreadsheet, Layers3, Search, Upload, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Alert, Button, Skeleton } from "@/shared/ui";
import { PreviewFrame } from "./PreviewFrame";
import { SourceDrawer } from "@/features/source/SourceDrawer";
import { RegistrySignals, request, useRead } from "./Preview";
import type { HypothesisWorkspace, Opportunity, Screening, Workspace } from "./contract";
import styles from "./workspace-preview.module.css";

type Row = Workspace["rows"][number];
type Detail = { data: HypothesisWorkspace; error?: never } | { error: string; data?: never };
const priorities: Record<string, string> = { "Priority A": "A", "Priority B": "B", "Insufficient Data": "Недостаточно данных", OTHER: "Без приоритета" };
const priorityOrder = (row: Row) => row.screening?.priority === "Priority A" ? 0 : row.screening?.priority === "Priority B" ? 1 : 2;
const unavailable = "Не предоставляется текущим API Preview";
const processHref = (id: string) => "/processes/" + encodeURIComponent(id);
const percent = (value: number) => new Intl.NumberFormat("ru", { style: "percent" }).format(value);
const queueViews = ["Требуют интервью", "Ждут ответа", "Требуют подтверждения", "Есть конфликт", "Есть blocker", "Готовы"];

function ScreeningMark({ screening }: { screening: Screening | null }) {
  if (!screening) return <span className={styles.muted}>Ожидает расчёта</span>;
  return <div className={styles.screening}>
    <span className={styles.priority} data-tone={screening.priority === "Priority A" ? "green" : screening.priority === "Priority B" ? "blue" : "neutral"}>{priorities[screening.priority] ?? screening.priority}</span>
    <span>V1: {screening.v1 ?? "—"} · V2: {screening.v2 ?? "—"}</span>
    {screening.criteria?.v1 && <small>V1: {screening.criteria.v1}</small>}
    {screening.criteria?.v2 && <small>V2: {screening.criteria.v2}</small>}
  </div>;
}
function ValueMark({ value }: { value: Opportunity["value"] }) {
  const aggregate = value?.compatibility === "COMPATIBLE" ? value.aggregate : null;
  return <><h3>VALUE (V1–V5)</h3>{aggregate && aggregate.knownCount > 0 ? <p className={styles.score}>{aggregate.fullScore ?? aggregate.range.join("–")} <small>/ 25</small></p> : <p className={styles.muted}>{value && value.compatibility !== "COMPATIBLE" ? "Несовместимый результат" : "Недостаточно данных"}</p>}
    {aggregate && <><p className={styles.muted}>Coverage: {percent(aggregate.coverage)}</p><progress aria-label="Покрытие VALUE" value={aggregate.coverage} max={1} /></>}</>;
}

// Read only the visible page. Per-process errors must not become zero counts.
async function readDetails(rows: Row[], registryVersionId: string): Promise<Record<string, Detail>> {
  return Object.fromEntries(await Promise.all(rows.map(async row => {
    try {
      const data = await request<HypothesisWorkspace>("ReadHypotheses", { processId: row.processId });
      if (data.opportunity.process.processId !== row.processId || data.opportunity.process.sourceRegistry.registryVersionId !== registryVersionId) throw new Error("Ответ относится к другому процессу или версии реестра.");
      return [row.processId, { data }] as const;
    } catch (error) {
      return [row.processId, { error: error instanceof Error ? error.message : "Не удалось загрузить подробности." }] as const;
    }
  })));
}

export function ProcessWorkspacePreview({ registry }: { registry: string | null }) {
  const read = useRead(() => request<Workspace>("ReadWorkspace", { registryVersionId: registry }), registry);
  const data = read.data?.registryVersionId === registry ? read.data : undefined;
  const [source, setSource] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [priority, setPriority] = useState("all");
  const [sort, setSort] = useState("priority");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const selected = useSearchParams().get("selected");
  function setSelected(id: string | null) {
    const url = new URL(window.location.href);
    if (id) url.searchParams.set("selected", id);
    else url.searchParams.delete("selected");
    window.history.replaceState(null, "", url);
  }
  const trigger = useRef<HTMLElement | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const query = search.toLocaleLowerCase("ru").trim();
  const rows = (data?.rows ?? []).filter(row => (row.processName + " " + (row.officialProcessCode ?? "") + " " + row.processId).toLocaleLowerCase("ru").includes(query) && (priority === "all" || (priority === "pending" ? !row.screening : row.screening?.priority === priority)));
  if (sort === "priority") rows.sort((a, b) => priorityOrder(a) - priorityOrder(b));
  if (sort === "name") rows.sort((a, b) => a.processName.localeCompare(b.processName, "ru"));
  const pageCount = Math.max(1, Math.ceil(rows.length / pageSize));
  const selectedIndex = rows.findIndex(item => item.processId === selected);
  const currentPage = selectedIndex === -1 ? Math.min(page, pageCount) : Math.floor(selectedIndex / pageSize) + 1;
  const visible = rows.slice((currentPage - 1) * pageSize, currentPage * pageSize);
  const detailKey = data && visible.length ? JSON.stringify([data.registryVersionId, visible.map(row => row.processId)]) : null;
  const details = useRead(() => readDetails(visible, data?.registryVersionId ?? ""), detailKey);
  const row = visible.find(item => item.processId === selected);
  const detail = row ? details.data?.[row.processId] : undefined;
  const close = () => { setSelected(null); trigger.current?.focus(); };
  const resetPage = () => { setPage(1); setSelected(null); };
  const open = (item: Row, element: HTMLElement) => { trigger.current = element; setSelected(item.processId); };
  useEffect(() => { if (selected) heading.current?.focus(); }, [selected]);
  const href = registry ? "/processes?registryVersion=" + encodeURIComponent(registry) : null;
  const ready = data && (data.state === "VALID" || data.state === "WARNING");
  return <PreviewFrame active="processes" processesHref={href} context={row ? { process: row.processId } : undefined}>
    <header className={styles.header}>
      <div><h1>Процессы — анализ и приоритизация</h1>
        {data && <div className={styles.registryContext}><FileSpreadsheet size={18} aria-hidden="true" /><strong>{data.fileName}</strong><span>Лист: {data.selectedSheet}</span><span title={data.registryVersionId}>Версия: {data.registryVersionId.slice(0, 8)}…</span><span>Процессов: {data.rows.length}</span><span className={styles.state} data-tone={data.state === "VALID" ? "green" : data.state === "WARNING" ? "warning" : "neutral"}>{data.state === "VALID" ? "Обработан" : data.state === "WARNING" ? "Есть замечания" : "Лист не готов"}</span></div>}
      </div><Link className={`button button-secondary ${styles.outline}`} href="/registry"><Upload size={16} aria-hidden="true" />Загрузить новый реестр</Link>
    </header>
    {!registry ? <div className={styles.message}>Выберите лист Excel на странице загрузки реестра.</div> : read.error ? <Alert retry={read.retry}>{read.error}</Alert> : read.data && !data ? <Alert retry={read.retry}>Ответ относится к другой версии реестра.</Alert> : !data ? <Skeleton /> : !ready ? <Alert tone="warning" retry={read.retry}>Реестр ещё не готов к анализу. <Link href="/registry">Вернуться к загрузке</Link></Alert> : <>
      <nav className={styles.queueViews} aria-label="Рабочие представления"><button type="button" className={styles.currentView} aria-pressed="true" onClick={() => { setSearch(""); setPriority("all"); resetPage(); }}>Все <span>{data.rows.length}</span></button>{queueViews.map(label => <button type="button" key={label} disabled title={unavailable}>{label} <span>—</span></button>)}</nav>
      <div className={styles.workspace} data-preview={Boolean(row)}>
        <div className={styles.queue}>
          <div className={styles.filters}>
            <label className={styles.search}><Search size={16} aria-hidden="true" /><input type="search" aria-label="Поиск по названию, коду или ID" placeholder="Поиск по названию процесса…" value={search} onChange={event => { setSearch(event.target.value); resetPage(); }} /></label>
            <select aria-label="Подразделение" disabled title={unavailable}><option>Подразделение: —</option></select>
            <select aria-label="Приоритет" value={priority} onChange={event => { setPriority(event.target.value); resetPage(); }}><option value="all">Приоритет: все</option>{Object.entries(priorities).map(([key, label]) => <option key={key} value={key}>{label}</option>)}<option value="pending">Ожидает расчёта</option></select>
            <select aria-label="Coverage" disabled title="Покрытие доступно для отдельного процесса, но не для всей очереди"><option>Coverage: —</option></select>
            <select aria-label="Сортировка" value={sort} onChange={event => { setSort(event.target.value); resetPage(); }}><option value="priority">Сортировка: приоритет</option><option value="name">По названию</option><option value="source">Порядок реестра</option></select>
            <Button variant="quiet" onClick={() => { setSearch(""); setPriority("all"); setSort("priority"); resetPage(); }}>Сбросить</Button>
          </div>
          <section className={styles.tablePanel} aria-label="Список процессов">
            <div className={styles.tableScroll}><table className={styles.table}><thead><tr><th scope="col"><span className="sr-only">Быстрый просмотр</span></th><th scope="col">Процесс</th><th scope="col">Screening<br />(V1/V2)</th><th scope="col">Signals<br />(возможности)</th><th scope="col">Гипотезы</th><th scope="col">Проблемы</th><th scope="col">Следующий шаг</th></tr></thead><tbody>
              {visible.map(item => { const info = details.data?.[item.processId]; const issueCount = info?.data?.opportunity.process.dataQualityIssues.length; return <tr key={item.processId} data-selected={selected === item.processId}>
                <td><input type="checkbox" aria-label={`Быстрый просмотр: ${item.processName}`} checked={selected === item.processId} onChange={event => event.target.checked ? open(item, event.currentTarget) : close()} /></td>
                <th scope="row"><Button variant="quiet" className={styles.processName} aria-expanded={selected === item.processId} onClick={event => open(item, event.currentTarget)}>{item.processName}</Button><small title={item.sourceRef ?? undefined}>{item.officialProcessCode ?? item.sourceRef ?? item.processId}</small></th>
                <td><ScreeningMark screening={item.screening} /></td><td><span className={styles.count} title={item.registrySignals.map(signal => signal.value + " · " + signal.source.cell).join("; ") || "Нет данных в реестре"}><BarChart3 size={14} aria-hidden="true" />{item.registrySignals.length || "—"}</span></td>
                <td><span className={styles.count} title={info?.error ?? (info?.data ? "Количество гипотез" : "Загрузка подробностей")}><Layers3 size={14} aria-hidden="true" />{info?.data?.hypotheses.length ?? "—"}</span></td>
                <td><span className={styles.count} title={info?.error ?? "Замечания к качеству данных (не blocker и не конфликт)"} data-tone={issueCount && issueCount > 0 ? "warning" : "neutral"}>{issueCount === undefined ? "—" : issueCount ? `${issueCount} DQ` : "0 DQ"}</span></td>
                <td><Link className={styles.rowAction} href={processHref(item.processId)}>Открыть процесс <ArrowRight size={13} aria-hidden="true" /></Link></td>
              </tr>; })}
              {!visible.length && <tr><td colSpan={7} className={styles.empty}>Подходящих процессов нет.</td></tr>}
            </tbody></table></div>
            <footer className={styles.pagination}><span>Показано {visible.length} из {rows.length} процессов{rows.length !== data.rows.length ? ` (в реестре ${data.rows.length})` : ""}</span><div><Button variant="secondary" aria-label="Предыдущая страница" disabled={currentPage <= 1} onClick={() => { setPage(currentPage - 1); setSelected(null); }}><ChevronLeft size={16} /></Button><span aria-current="page">{currentPage} / {pageCount}</span><Button variant="secondary" aria-label="Следующая страница" disabled={currentPage >= pageCount} onClick={() => { setPage(currentPage + 1); setSelected(null); }}><ChevronRight size={16} /></Button></div><label>На странице: <select aria-label="Количество процессов на странице" value={pageSize} onChange={event => { setPageSize(Number(event.target.value)); resetPage(); }}><option value={10}>10</option><option value={20}>20</option></select></label></footer>
          </section>
        </div>
        {row && <aside className={styles.preview} aria-labelledby="quick-preview-title" onKeyDown={event => { if (event.key === "Escape") close(); }}>
          <header className={styles.previewHead}><div><h2 ref={heading} tabIndex={-1} id="quick-preview-title">{row.processName}</h2><p>ID: {row.officialProcessCode ?? row.processId}</p><p>{row.sourceRef}</p></div><Button variant="quiet" aria-label="Закрыть просмотр" onClick={close}><X size={18} /></Button></header>
          <div className={styles.previewContent}><h3>Краткая оценка</h3><div className={styles.metrics}><section><h3>Screening (V1/V2)</h3><ScreeningMark screening={detail?.data?.opportunity.screening ?? row.screening} /></section><section>{detail?.data ? <ValueMark value={detail.data.opportunity.value} /> : <><h3>VALUE (V1–V5)</h3><p className={styles.muted}>—</p></>}</section></div>
            {detail?.error || details.error ? <Alert retry={details.retry}>{detail?.error ?? details.error}</Alert> : !detail?.data ? <Skeleton label="Загрузка подробностей…" /> : <>
              <section><h3>Возможности (Signals)</h3><RegistrySignals signals={row.registrySignals} onSource={setSource} /></section>
              <section><h3>Гипотезы улучшения ({detail.data.hypotheses.length})</h3>{detail.data.hypotheses.length ? <ul className={styles.hypotheses}>{detail.data.hypotheses.map(item => <li key={item.id}><Layers3 size={14} aria-hidden="true" /><Link href={processHref(row.processId) + "/hypotheses/" + encodeURIComponent(item.id)}>{item.title}</Link><span title="Версия гипотезы">{item.version}</span></li>)}</ul> : <p className={styles.muted}>Гипотезы пока не созданы.</p>}</section>
              <section><h3>Требует внимания</h3><div className={styles.attention}><div><strong>—</strong>Missing</div><div><strong>—</strong>Конфликт</div><div><strong>—</strong>Blocker</div></div><details><summary>Замечания к данным · {detail.data.opportunity.process.dataQualityIssues.length}</summary>{detail.data.opportunity.process.dataQualityIssues.map(issue => <p key={issue.id}>{issue.message}</p>)}</details></section>
            </>}
            <section><h3>Следующий шаг</h3><p className={styles.muted}>Рекомендация workflow пока недоступна.</p><Link className={styles.rowAction} href={processHref(row.processId) + "/hypotheses"}>Гипотезы процесса <ArrowRight size={14} /></Link></section>
            <div className={styles.previewActions}><Link className="button button-primary" href={processHref(row.processId)}>Открыть возможности процесса</Link><Link className="button button-secondary" href="/interviews">Перейти к интервью</Link></div>
          </div>
        </aside>}
      </div>
      <p className={styles.legend}>Screening — первичный приоритет, V1 и V2 показаны отдельно. VALUE — оценка процесса. DQ — замечания к качеству данных. «—» означает, что сведения недоступны, а не нулевое значение.</p>
    </>}
    {source && <SourceDrawer key={source} sourceReferenceId={source} onClose={() => setSource(null)} />}
  </PreviewFrame>;
}
