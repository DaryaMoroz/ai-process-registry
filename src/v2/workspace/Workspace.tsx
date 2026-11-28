"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { ArrowDownUp, ArrowRight, BarChart3, Bookmark, Check, ChevronLeft, ChevronRight, Database, FileText, Layers3, ListFilter, MessageSquareText, Search, Upload, X } from "lucide-react";
import { Alert, Badge, Button, Card, Skeleton } from "@/shared/ui";
import { validSnapshot, type Capability, type SafeError } from "../contracts";
import { latestRead } from "../fixture-read";
import { fixtureRegistryId } from "./fixtures";
import { matchesPreview, workspaceQuery, type DisplayAction, type PreviewQuery, type ProcessWorkspaceRow, type QuickPreview, type Read, type ShortlistState, type WorkspaceView } from "./model";
import { fixtureWorkspaceTransport, type WorkspaceTransport } from "./transport";
import styles from "./workspace.module.css";

const workspaceHref = (query: string) => "/processes" + (query ? "?" + query : "");
function Action({ action, prominent = false }: { action: DisplayAction | null; prominent?: boolean }) {
  if (!action) return <span className={styles.muted}>—</span>;
  if (!action.enabled) return <div className={styles.actionStack}><Button disabled variant="secondary">{action.label}</Button><small>{action.disabledReason}</small></div>;
  if (action.kind !== "NAVIGATE" || !action.target) return null;
  const query = new URLSearchParams(action.target.query).toString();
  return <Link className={prominent ? "button button-primary" : styles.rowAction} href={action.target.route + (query ? "?" + query : "")}>{action.label}<ArrowRight size={14} aria-hidden="true" /></Link>;
}
function Screening({ screening }: { screening: ProcessWorkspaceRow["screening"] }) {
  if (!screening) return <>—</>;
  return <div className={styles.screening}><Badge tone={screening.priority === "A" ? "info" : screening.priority === "INSUFFICIENT_DATA" ? "warning" : "neutral"}>{screening.label}</Badge>
    <span className={styles.muted}>{screening.reason}</span>
    {(screening.v1 != null || screening.v2 != null) && <div className={styles.metrics}>
      {screening.v1 != null && <span>V1: {screening.v1}</span>}
      {screening.v2 != null && <span>V2: {screening.v2}</span>}
    </div>}</div>;
}

function Preview({ request, row, source, returnTo, capability, transport, focusOnOpen, close }: {
  request: PreviewQuery; row: ProcessWorkspaceRow; source: string; returnTo: string; capability: Capability;
  transport: WorkspaceTransport; focusOnOpen: boolean; close: () => void;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  const [loaded, setResult] = useState<{ revision: string; result: Read<QuickPreview> } | null>(null);
  const [attempt, retry] = useState(0);
  const { registryVersionId, processId, requestContextRevision } = request;
  useEffect(() => { if (focusOnOpen) heading.current?.focus(); }, [focusOnOpen]);
  useEffect(() => {
    const read = latestRead<Read<QuickPreview>>();
    const context = { registryVersionId, processId, requestContextRevision };
    void read.run(async () => {
      try {
        const response = await transport.readPreview(capability, context, returnTo);
        if (response.readState === "READY" && !matchesPreview(response.value, context)) {
          return { readState: "STALE", error: { code: "STALE_CONTEXT", message: "Контекст просмотра изменился." } };
        }
        return response;
      } catch { return { readState: "ERROR", error: { code: "READ_ERROR", message: "Не удалось загрузить просмотр." } }; }
    }, result => setResult({ revision: requestContextRevision, result }));
    return read.invalidate;
  }, [attempt, capability, processId, registryVersionId, requestContextRevision, returnTo, transport]);

  const result = loaded?.revision === requestContextRevision ? loaded.result : null;
  const valueContext = result?.readState === "READY" ? result.value.valueContext : null;
  const candidate = valueContext?.value;
  const baseline = valueContext?.baseline;
  const value = candidate?.context.kind === "VALUE" && baseline && validSnapshot(candidate, {
    kind: "VALUE", processId, primaryAnalysisUnitId: candidate.context.primaryAnalysisUnitId, baselineRef: baseline,
  }) ? candidate : null;
  return <aside className={styles.preview} id="process-preview" role="region" aria-labelledby="preview-title"
    onKeyDown={event => { if (event.key === "Escape") { event.preventDefault(); close(); } }}>
    <div className={styles.previewHeader}>
      <div><p>Быстрый просмотр</p><h2 id="preview-title" ref={heading} tabIndex={-1}>{row.processName}</h2><span>{row.organizationLabel}</span></div>
      <Button variant="quiet" onClick={close} aria-label="Закрыть быстрый просмотр"><X size={18} aria-hidden="true" /></Button>
    </div>
    <div className={styles.previewBody}>
    {!result ? <Skeleton /> : result.readState !== "READY" ?
      <Alert retry={() => retry(value => value + 1)}>{result.error.message}</Alert> :
      <>
        <div className={styles.previewScores}>
          <div className={styles.scoreCard}><h3>Screening (V1/V2)</h3><Screening screening={result.value.screening} /></div>
          <div className={styles.scoreCard}><h3>VALUE (V1–V5)</h3>
            <p className={styles.valueScore}>{value?.resultState === "COMPLETE" && value.fullScore !== null
              ? <>{value.fullScore} <small>/ {value.maxScore}</small></>
              : value?.resultState === "PARTIAL" && value.intraAxisCompatibility.aggregationAllowed && value.range
                ? <>{value.range.join("–")} <small>/ {value.maxScore}</small></>
                : <span className={styles.muted}>—</span>}</p>
            {value?.coverage != null && value.resultState !== "UNAVAILABLE" && value.intraAxisCompatibility.aggregationAllowed &&
              <p className={styles.muted}>Покрытие {new Intl.NumberFormat("ru", { style: "percent" }).format(value.coverage)}</p>}
            <p className={styles.muted}>{result.value.valueContext.baseline ? "Базовый сценарий · версия " + result.value.valueContext.baseline.version : "Нет базового сценария"}</p>
          </div>
        </div>
        <div className={styles.previewSection}><h3>Сигналы возможностей</h3>
        {result.value.signals.length ? <ul>{result.value.signals.map(signal => <li key={signal.id}>{signal.label}</li>)}</ul> : <p className={styles.muted}>Нет сигналов</p>}</div>
        {result.value.hypotheses.length > 0 && <div className={styles.previewSection}><h3>Гипотезы</h3><ul>{result.value.hypotheses.map(item => <li key={item.hypothesisId}>{item.title}</li>)}</ul></div>}
        {result.value.attention.length > 0 && <div className={styles.previewSection}><h3>Требует внимания</h3><ul>{result.value.attention.map(item => <li key={item.id}>{item.label}</li>)}</ul></div>}
        <div className={styles.previewSource}><Database size={15} aria-hidden="true" /><div>{source}<br /><code>{result.value.registryVersionId}</code></div></div>
        <div className={styles.previewActions}>
          {result.value.nextAction && <Action action={result.value.nextAction} prominent />}
          {result.value.nextAction?.target?.route !== "/processes/" + row.processId &&
            <Link className={result.value.nextAction?.enabled ? "button button-secondary" : "button button-primary"} href={"/processes/" + encodeURIComponent(row.processId)}>Открыть возможности процесса</Link>}
        </div>
      </>}
    </div>
  </aside>;
}

export function ProcessWorkspace({ capability, transport = fixtureWorkspaceTransport }: { capability: Capability; transport?: WorkspaceTransport }) {
  const params = useSearchParams();
  const queryString = params.toString();
  const selected = params.get("selected");
  const queryForRead = new URLSearchParams(queryString);
  queryForRead.delete("selected");
  const readKey = queryForRead.toString();
  const [refresh, setRefresh] = useState(0);
  const [page, setPage] = useState<{ key: string; result: Read<WorkspaceView | null> } | null>(null);
  const [shortlist, setShortlist] = useState<Record<string, ShortlistState>>({});
  const [commandError, setCommandError] = useState<SafeError | null>(null);
  const [fieldError, setFieldError] = useState("");
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [opened, setOpened] = useState<string | null>(null);
  const trigger = useRef<HTMLButtonElement | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    const read = latestRead<{ result: Read<WorkspaceView | null>; states: Record<string, ShortlistState> }>();
    void read.run(async () => {
      try {
        const result = await transport.readWorkspace(capability, workspaceQuery(new URLSearchParams(readKey)), workspaceHref(readKey));
        if (result.readState !== "READY" || !result.value) return { result, states: {} };
        const { rows, registry } = result.value;
        const states = await Promise.all(rows.map(async row => {
          const state = await transport.readShortlistState(capability, registry.registryVersionId, row.processId);
          return state.readState === "READY" ? [[row.processId, state.value] as const] : [];
        }));
        return { result, states: Object.fromEntries(states.flat()) };
      } catch {
        return { result: { readState: "ERROR", error: { code: "READ_ERROR", message: "Не удалось загрузить очередь." } }, states: {} };
      }
    }, ({ result, states }) => { setPage({ key: readKey, result }); setShortlist(states); });
    return read.invalidate;
  }, [capability, readKey, refresh, transport]);

  const update = (changes: Record<string, string | null>, replace = false) => {
    const next = new URLSearchParams(queryString);
    for (const [key, value] of Object.entries(changes)) {
      if (value) next.set(key, value);
      else next.delete(key);
    }
    const href = workspaceHref(next.toString());
    if (href !== workspaceHref(queryString)) {
      if (replace) window.history.replaceState(null, "", href);
      else window.history.pushState(null, "", href);
    }
  };
  const apply = (changes: Record<string, string | null>) => {
    setOpened(null);
    update({ ...changes, page: null, selected: null });
  };
  const current = page?.key === readKey ? page.result : null;
  const view = current?.readState === "READY" ? current.value : null;
  const selectedRow = view?.rows.find(row => row.processId === selected);
  const registryId = view?.registry.registryVersionId;

  const close = () => {
    setOpened(null);
    if (window.history.state?.workspacePreview === selected) window.history.back();
    else update({ selected: null }, true);
    if (trigger.current?.isConnected) trigger.current.focus();
    else heading.current?.focus();
  };
  const open = (button: HTMLButtonElement, processId: string) => {
    setOpened(processId);
    trigger.current = button;
    const next = new URLSearchParams(queryString);
    next.set("selected", processId);
    const href = workspaceHref(next.toString());
    if (selected) window.history.replaceState({ workspacePreview: window.history.state?.workspacePreview ? processId : null }, "", href);
    else window.history.pushState({ workspacePreview: processId }, "", href);
  };
  const submit = async (operation: () => ReturnType<WorkspaceTransport["saveWorkingView"]>, onSaved?: () => void) => {
    setBusy(true);
    setCommandError(null);
    setFieldError("");
    try {
      const result = await operation();
      if (result.status !== "SUCCEEDED") {
        setCommandError(result.error);
        setFieldError(result.fieldErrors.find(item => item.field === "name")?.message ?? "");
        return;
      }
      if (result.refreshTargets.some(target => target.operation === "ReadProcessWorkspace" && target.contextRef === registryId)) {
        setRefresh(value => value + 1);
      }
      onSaved?.();
    } catch { setCommandError({ code: "COMMAND_FAILED", message: "Не удалось сохранить изменения." }); }
    finally { setBusy(false); }
  };
  const save = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!view || !registryId) return;
    const existing = view.availableViews.find(item => item.revision && item.label.toLocaleLowerCase("ru") === name.trim().toLocaleLowerCase("ru"));
    void submit(() => transport.saveWorkingView(capability, {
      commandId: crypto.randomUUID(), registryVersionId: registryId, expectedRevision: existing?.revision ?? null,
      name, filters: view.appliedFilters, sort: view.sort,
    }), () => setName(""));
  };

  return <div className={styles.shell}>
    <nav aria-label="Разделы" className={styles.navigation}>
      <Link className={styles.brand} href="/registry"><Layers3 size={23} aria-hidden="true" /><span>Анализ процессов<small>Методика 2.0</small></span></Link>
      <Link href="/registry"><FileText size={17} aria-hidden="true" />Реестр</Link>
      <Link href={workspaceHref("registryVersion=" + fixtureRegistryId)} aria-current="page"><ListFilter size={17} aria-hidden="true" />Процессы</Link>
      <Link href="/interviews"><MessageSquareText size={17} aria-hidden="true" />Интервью</Link>
      <Link href="/prioritization"><BarChart3 size={17} aria-hidden="true" />Приоритизация</Link>
    </nav>
    <section className={styles.workspace} aria-labelledby="workspace-title">
    <header className={styles.pageHeader}>
      <h1 id="workspace-title" ref={heading} tabIndex={-1}>Процессы — анализ и приоритизация</h1>
      <div className={styles.headerActions}><Badge>Демонстрационные данные</Badge><Link className="button button-secondary" href="/registry"><Upload size={15} aria-hidden="true" />Загрузить новый реестр</Link></div>
    </header>
    {!current ? <Skeleton /> : current.readState !== "READY" ?
      <Alert retry={() => setRefresh(value => value + 1)}>{current.error.message} <Link href={workspaceHref("registryVersion=" + fixtureRegistryId)}>Открыть реестр</Link></Alert> :
      !view || !registryId ? <p>Реестр не выбран. <Link href={workspaceHref("registryVersion=" + fixtureRegistryId)}>Выбрать демонстрационный реестр</Link></p> :
      <>
        <Card className={styles.context}>
          <span className={styles.contextIcon}><Database size={18} aria-hidden="true" /></span>
          <label>Версия реестра <select value={registryId} onChange={event => apply({ registryVersion: event.target.value, view: null })}>
            <option value="">Выберите реестр</option><option value={registryId}>{view.registry.label}</option>
          </select></label>
          <Badge tone="warning">{view.registry.status}</Badge>
          <span className={styles.source}>Источник <code>{view.registry.source}</code></span>
        <form className={styles.save} onSubmit={save}>
          <label>Название вида <input value={name} onChange={event => setName(event.target.value)} maxLength={80} aria-invalid={!!fieldError} aria-describedby={fieldError ? "working-view-error" : undefined} /></label>
          <Button type="submit" variant="secondary" disabled={busy}>Сохранить вид</Button>
          {fieldError && <span id="working-view-error">{fieldError}</span>}
        </form>
        </Card>
        <div className={styles.quickFilters} role="group" aria-label="Быстрые фильтры">
          <Button variant="quiet" aria-pressed={workspaceQuery(params).viewId === "all" && !view.appliedFilters.attention}
            onClick={() => apply({ view: "all", attention: null })}>Все</Button>
          <Button variant="quiet" aria-pressed={workspaceQuery(params).viewId === "shortlist" && !view.appliedFilters.attention}
            onClick={() => apply({ view: "shortlist", attention: null })}>Рабочий список</Button>
          {[["missing", "Не хватает данных"], ["conflicts", "Есть конфликт"], ["blockers", "Есть блокер"]].map(([value, label]) =>
            <Button key={value} variant="quiet" aria-pressed={view.appliedFilters.attention === value}
              onClick={() => apply({ view: "all", attention: view.appliedFilters.attention === value ? null : value })}>{label}</Button>)}
        </div>
        <Card className={styles.toolbar}>
        <div className={styles.filters}>
          <label>Рабочий вид <select value={workspaceQuery(params).viewId} onChange={event => apply({ view: event.target.value, search: null, priority: null, attention: null, sort: null })}>
            {view.availableViews.map(item => <option key={item.id} value={item.id}>{item.label}</option>)}
          </select></label>
          <form className={styles.search} key={readKey} onSubmit={event => {
            event.preventDefault();
            apply({ search: String(new FormData(event.currentTarget).get("search") ?? "").trim() || null });
          }}><label>Поиск <span className={styles.searchField}><Search size={16} aria-hidden="true" /><input placeholder="Процесс или подразделение" name="search" maxLength={120} defaultValue={view.appliedFilters.search ?? ""} /></span></label> <Button type="submit">Найти</Button></form>
          <label>Приоритет <select value={view.appliedFilters.priority ?? ""} onChange={event => apply({ priority: event.target.value || null })}>
            <option value="">Любой</option><option value="A">A</option><option value="B">B</option><option value="INSUFFICIENT_DATA">Недостаточно данных</option>
          </select></label>
          <label>Внимание <select value={view.appliedFilters.attention ?? ""} onChange={event => apply({ attention: event.target.value || null })}>
            <option value="">Все</option><option value="conflicts">Конфликты</option><option value="blockers">Блокеры</option><option value="missing">Не хватает данных</option><option value="risks">Риски</option>
          </select></label>
          <label>Сортировка <span className={styles.sortField}><ArrowDownUp size={14} aria-hidden="true" /><select value={view.sort} onChange={event => apply({ sort: event.target.value || null })}>
            <option value="">Порядок реестра</option><option value="name">По имени ↑</option><option value="name-desc">По имени ↓</option>
          </select></span></label>
          <Button className={styles.reset} variant="quiet" aria-label="Сбросить фильтры" onClick={() => apply({ view: "all", search: null, priority: null, attention: null, sort: null })}>Сбросить</Button>
        </div>
        </Card>
        {commandError && <Alert retry={commandError.code === "STALE_CONTEXT" ? () => {
          setCommandError(null); setRefresh(value => value + 1);
        } : undefined}>{commandError.message}</Alert>}
        <div className={styles.results} data-preview={!!selectedRow}>
          <div className={styles.queue}>
            <div className={styles.queueHeader}><h2>Очередь процессов</h2><span role="status">Найдено: {view.page.total}</span></div>
            {view.rows.length === 0 ? <p className={styles.empty}>Нет процессов для выбранных фильтров.</p> :
            <div className={styles.tableScroll} role="region" aria-label="Очередь процессов" tabIndex={0}>
              <table className={styles.table}>
                <thead><tr><th scope="col">Процесс</th><th scope="col">Screening (V1/V2)</th><th scope="col">Сигналы</th>
                  <th scope="col">Гипотезы</th><th scope="col">Внимание</th><th scope="col">Следующее действие</th><th scope="col">Рабочий список</th></tr></thead>
                <tbody>{view.rows.map(row => {
                  const membership = shortlist[row.processId];
                  return <tr key={row.processId} data-selected={selected === row.processId}>
                    <th scope="row"><Button className={styles.processName} variant="quiet" aria-expanded={selected === row.processId}
                      aria-controls={selected === row.processId ? "process-preview" : undefined}
                      onClick={event => open(event.currentTarget, row.processId)}>{row.processName}</Button><div className={styles.muted}>{row.organizationLabel}</div></th>
                    <td><Screening screening={row.screening} /></td>
                    <td><span className={styles.count}><BarChart3 size={13} aria-hidden="true" />{row.opportunitySignals.count}</span>{row.opportunitySignals.summary && <div className={styles.muted}>{row.opportunitySignals.summary}</div>}</td>
                    <td><span className={styles.count}><Layers3 size={13} aria-hidden="true" />{row.hypothesisCount}</span></td>
                    <td><div className={styles.workflow}>{row.workflow?.label ?? "—"}</div>
                      {row.attention.missing > 0 && <div className={styles.warning}>Не хватает данных: {row.attention.missing}</div>}
                      {row.attention.conflicts > 0 && <div className={styles.warning}>Конфликты: {row.attention.conflicts}</div>}
                      {row.attention.blockers > 0 && <div className={styles.error}>Блокеры: {row.attention.blockers}</div>}
                      {row.attention.risks > 0 && <div className={styles.warning}>Риски: {row.attention.risks}</div>}
                    </td>
                    <td><Action action={row.nextAction} /></td>
                    <td>{membership && <Button className={styles.membership} aria-label={membership.action.label} title={membership.action.label} aria-pressed={membership.included} variant="secondary" disabled={busy || !membership.action.enabled}
                      onClick={() => void submit(() => transport.setShortlistInclusion(capability, {
                        commandId: crypto.randomUUID(), registryVersionId: registryId, processId: row.processId,
                        expectedRevision: membership.revision, included: !membership.included,
                      }))}>{membership.included ? <Check size={16} aria-hidden="true" /> : <Bookmark size={16} aria-hidden="true" />}</Button>}</td>
                  </tr>;
                })}</tbody>
              </table>
            </div>}
            {view.page.total > view.page.size && <nav className={styles.pagination} aria-label="Страницы очереди">
              <Button variant="secondary" disabled={view.page.index <= 1} onClick={() => update({ page: String(view.page.index - 1), selected: null })}><ChevronLeft size={14} aria-hidden="true" />Назад</Button>
              <span>Страница {view.page.index} из {Math.ceil(view.page.total / view.page.size)}</span>
              <Button variant="secondary" disabled={view.page.index * view.page.size >= view.page.total} onClick={() => update({ page: String(view.page.index + 1), selected: null })}>Далее<ChevronRight size={14} aria-hidden="true" /></Button>
            </nav>}
          </div>
            {selectedRow && <Preview key={readKey + selectedRow.processId} row={selectedRow} source={view.registry.source}
              request={{ registryVersionId: registryId, processId: selectedRow.processId, requestContextRevision: view.requestContextRevision }}
              returnTo={workspaceHref(queryString)} capability={capability} transport={transport}
              focusOnOpen={opened === selectedRow.processId} close={close} />}
        </div>
      </>}
    </section>
  </div>;
}
