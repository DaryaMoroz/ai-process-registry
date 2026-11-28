"use client";

import { PreviewLink as Link } from "./navigation";
import { ChevronLeft, ChevronRight, MessageSquare, Plus, Search, Users } from "lucide-react";
import { useState } from "react";
import { Alert, Button, Drawer, Skeleton } from "@/shared/ui";
import { errorMessage } from "@/shared/api";
import { feasibilityNames, type FeasibilityFact, type HypothesisAssessment, type HypothesisWorkspace, type Workspace } from "./contract";
import { request, useRead } from "./Preview";
import { ConfirmationForm } from "./Hypotheses";
import { PreviewFrame } from "./PreviewFrame";
import op from "./opportunity-preview.module.css";
import ui from "./interview-preview.module.css";

type Context = { registry?: string; process?: string; hypothesis?: string; version?: string; scope?: string; snapshot?: string };
const unavailable = "Интервью-сессии и вопросы не предоставляются текущим API Preview.";
const percent = (value: number) => new Intl.NumberFormat("ru", { style: "percent" }).format(value);
const label = (descriptor: string) => descriptor.split("/").at(-1) || descriptor;
const criterion = (descriptor: string) => descriptor.match(/^#\/criteria\/(F[1-5])\//)?.[1] ?? "";
const processUrl = (id: string) => "/processes/" + encodeURIComponent(id);
const assessmentUrl = (process: string, hypothesis: string, version: string, scope?: string) =>
  processUrl(process) + "/hypotheses/" + encodeURIComponent(hypothesis) + "?" + new URLSearchParams({ version, ...(scope ? { scope } : {}) }).toString();

export function InterviewPreview({ context }: { context: Context }) {
  const [process, setProcess] = useState(context.process ?? "");
  const [hypothesis, setHypothesis] = useState(context.hypothesis ?? "");
  const [initial, setInitial] = useState(true);
  const registry = useRead(() => request<Workspace>("ReadWorkspace", { registryVersionId: context.registry }), context.registry ?? null);
  const processAllowed = !context.registry || !!registry.data?.rows.some(row => row.processId === process);
  const processKey = process && processAllowed ? process : null;
  const list = useRead(() => request<HypothesisWorkspace>("ReadHypotheses", { processId: process }), processKey);
  const selected = list.data?.hypotheses.find(item => item.id === hypothesis);
  function select(nextProcess: string, nextHypothesis: string) {
    setProcess(nextProcess);
    setHypothesis(nextHypothesis);
    setInitial(false);
    const url = new URL(window.location.href);
    for (const key of ["version", "scope", "snapshot", "baseline", "returnTo"]) url.searchParams.delete(key);
    for (const [key, value] of [["process", nextProcess], ["hypothesis", nextHypothesis]]) {
      if (value) url.searchParams.set(key, value);
      else url.searchParams.delete(key);
    }
    window.history.replaceState(null, "", url);
  }
  const queueHref = context.registry ? "/processes?registryVersion=" + encodeURIComponent(context.registry) : "/processes";
  return <PreviewFrame active="interviews" processesHref={queueHref} context={processKey ? { registryVersion: context.registry ?? list.data?.opportunity.process.sourceRegistry.registryVersionId, process, hypothesis: hypothesis || null,
    version: initial ? context.version : null, scope: initial ? context.scope : null, snapshot: initial ? context.snapshot : null } : undefined}>
    <div className={ui.page}>
      <div className={op.context}><nav aria-label="Путь"><Link href={queueHref}>Процессы</Link><ChevronRight size={13} aria-hidden="true" /><span aria-current="page">Интервью</span></nav></div>
      <header className={ui.heading}><div><h1>Интервью</h1><p>Сбор недостающих данных по процессам и гипотезам</p></div><Button variant="secondary" disabled title={unavailable}><Plus size={16} aria-hidden="true" />Новая сессия интервью</Button></header>
      <nav className={ui.modes} aria-label="Режим работы"><button type="button" aria-pressed="true">По процессам</button><button type="button" disabled title={unavailable}><Users size={15} aria-hidden="true" />По экспертам</button><button type="button" disabled title={unavailable}>Все вопросы</button></nav>
      <div className={ui.contextFilters}>
        <label>Процесс<select value={process} disabled={!registry.data} onChange={event => select(event.target.value, "")}><option value="">Выберите процесс</option>{!registry.data && process && <option value={process}>{list.data?.opportunity.process.processName ?? process}</option>}{registry.data?.rows.map(row => <option key={row.processId} value={row.processId}>{row.processName}</option>)}</select></label>
        <label>Гипотеза<select value={hypothesis} disabled={!list.data} onChange={event => select(process, event.target.value)}><option value="">Выберите гипотезу</option>{!list.data && hypothesis && <option value={hypothesis}>{hypothesis}</option>}{list.data?.hypotheses.map(item => <option key={item.id} value={item.id}>{item.title}</option>)}</select></label>
        {processKey && <Link className={`button button-secondary ${op.outline}`} href={processUrl(process)}>Карточка процесса</Link>}
      </div>
      <div className={ui.notice} role="status"><strong>Preview: доступно подтверждение сохранённых фактов.</strong> {unavailable} Сведения ниже относятся к выбранной гипотезе, а не к ответам интервью.</div>
      {registry.error && <Alert retry={registry.retry}>{registry.error}</Alert>}
      {context.registry && !registry.data && !registry.error && <Skeleton />}
      {registry.data && process && !processAllowed && <Alert>Процесс не принадлежит выбранной версии реестра.</Alert>}
      {list.error && <Alert retry={list.retry}>{list.error}</Alert>}
      {processKey && !list.data && !list.error && <Skeleton />}
      {list.data && hypothesis && !selected && <Alert>Гипотеза не найдена в выбранном процессе.</Alert>}
      {processKey && selected ? <AssessmentFacts key={[process, hypothesis, initial ? context.version : "", initial ? context.scope : "", initial ? context.snapshot : ""].join("/")} process={process} hypothesis={hypothesis} version={initial ? context.version : undefined} scope={initial ? context.scope : undefined} snapshot={initial ? context.snapshot : undefined} /> : <EmptyWorkspace message={!context.registry && !process ? "Откройте раздел с идентификатором реестра или процесса. Без контекста невозможно получить факты." : "Выберите процесс и гипотезу с заданной областью оценки."} />}
    </div>
  </PreviewFrame>;
}

function EmptyWorkspace({ message }: { message: string }) {
  return <div className={ui.columns}>
    <section className={ui.panel}><h2>Рабочая очередь</h2><p className={ui.muted}>Вопросы интервью — недоступны</p><hr /><h2>Фильтры фактов</h2><p className={ui.muted}>Нет выбранного контекста.</p></section>
    <section className={ui.panel}><h2>Сессия интервью</h2><p className={ui.muted}>{unavailable}</p><hr /><h2>Сохранённые факты</h2><p className={ui.empty}>{message}</p></section>
    <section className={ui.panel}><h2>Контекст и подтверждение</h2><p className={ui.muted}>Выберите сохранённый факт.</p><hr /><h2>Ответ эксперта</h2><textarea disabled placeholder="Недоступно в Preview" /><Button disabled>Подтвердить факт</Button></section>
  </div>;
}

function AssessmentFacts({ process, hypothesis, version, scope, snapshot }: { process: string; hypothesis: string; version?: string; scope?: string; snapshot?: string }) {
  const read = useRead(() => request<HypothesisAssessment>("ReadHypothesis", { processId: process, hypothesisId: hypothesis, version, scope, snapshot }), [process, hypothesis, version, scope, snapshot].join("/"));
  const [latest, setLatest] = useState<HypothesisAssessment>();
  const [status, setStatus] = useState("all");
  const [filter, setFilter] = useState("");
  const [search, setSearch] = useState("");
  const [selection, setSelection] = useState("");
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const view = latest ?? read.data;
  if (read.error) return <Alert retry={read.retry}>{read.error}</Alert>;
  if (!view) return <Skeleton />;
  const currentScope = view.hypothesis.scope;
  const facts = view.facts;
  const inputFor = (fact: FeasibilityFact) => view.inputs.find(input => input.descriptor === fact.descriptor);
  const usedDomains = (fact: FeasibilityFact) => [fact.confirmation, ...(fact.additionalConfirmations ?? [])].map(item => item?.domain);
  const canConfirm = (fact: FeasibilityFact) => {
    const input = inputFor(fact);
    return !view.historical && !!currentScope && !!input && (!fact.confirmation || !!input.structured) && Object.keys(input.roles).some(domain => !usedDomains(fact).includes(domain));
  };
  const rows = facts.filter(fact => (status === "all" || (status === "candidate" ? !fact.confirmation : !!fact.confirmation)) && (!filter || criterion(fact.descriptor) === filter) && (!search.trim() || ((inputFor(fact)?.label ?? label(fact.descriptor)) + " " + fact.source).toLocaleLowerCase("ru").includes(search.trim().toLocaleLowerCase("ru"))));
  const selected = rows.find(fact => fact.id === selection) ?? rows[0];
  const index = selected ? rows.indexOf(selected) : -1;
  const descriptor = selected && inputFor(selected);
  const assessmentHref = assessmentUrl(process, hypothesis, view.hypothesis.version, currentScope?.id) + (snapshot ? "&snapshot=" + encodeURIComponent(snapshot) : "");
  const pending = facts.filter(fact => !fact.confirmation).length;
  async function confirm(fact: FeasibilityFact, declaration: Record<string, unknown>) {
    if (!view || !canConfirm(fact) || busy) return;
    setBusy(true); setError(undefined);
    try {
      setLatest(await request<HypothesisAssessment>("ConfirmFeasibilityFact", { processId: process, hypothesisId: hypothesis, version: view.hypothesis.version, expectedRevision: view.revision, factId: fact.id, declaration }));
      setConfirming(false);
    } catch (failure) { setError(errorMessage(failure)); }
    finally { setBusy(false); }
  }
  return <>
    {view.historical && <Alert tone="info">Историческая область оценки: изменения запрещены.</Alert>}
    {view.stale && <Alert tone="info">Сохранённая оценка устарела. После подтверждения пересчитайте её в карточке гипотезы.</Alert>}
    {error && !confirming && <Alert>{error}</Alert>}
    <div className={ui.columns}>
      <aside className={ui.panel}><h2>Рабочая очередь</h2>
        <p className={ui.muted}>Сохранённые факты</p>
        <div className={ui.queue}>{[["all", "Все факты", facts.length], ["candidate", "Без подтверждения", pending], ["confirmed", "Есть подтверждение", facts.length - pending]].map(([key, name, count]) => <button type="button" key={key} aria-pressed={status === key} disabled={busy || confirming} onClick={() => { setStatus(String(key)); setSelection(""); }}><span>{name}</span><b>{count}</b></button>)}</div>
        <hr /><h2>Фильтры</h2><label>Критерий<select value={filter} disabled={busy || confirming} onChange={event => { setFilter(event.target.value); setSelection(""); }}><option value="">Все критерии</option>{Object.entries(feasibilityNames).map(([id, name]) => <option key={id} value={id}>{id} · {name}</option>)}</select></label>
        <label>Поиск факта<div className={ui.search}><Search size={15} aria-hidden="true" /><input value={search} disabled={busy || confirming} onChange={event => { setSearch(event.target.value); setSelection(""); }} placeholder="Название или источник" /></div></label>
        <label>Эксперт<select disabled title={unavailable}><option>Недоступно</option></select></label><Button variant="quiet" disabled={busy || confirming} onClick={() => { setStatus("all"); setFilter(""); setSearch(""); setSelection(""); }}>Сбросить фильтры</Button>
      </aside>
      <section className={ui.center}>
        <div className={ui.panel}><div className={ui.session}><MessageSquare size={19} aria-hidden="true" /><div><h2>Сессия интервью</h2><p className={ui.muted}>{unavailable}</p></div></div><div className={ui.sessionContext}><strong>{view.opportunity.process.processName}</strong><span>{view.hypothesis.title}</span><Link href={assessmentHref}>Открыть оценку</Link></div></div>
        <div className={ui.panel}><nav className={ui.listTabs} aria-label="Данные сессии"><button disabled title={unavailable}>Вопросы сессии</button><button aria-pressed="true" type="button">Сохранённые факты ({facts.length})</button></nav>
          {!currentScope && <p className={ui.empty}>Сначала задайте границы оценки в карточке гипотезы.</p>}
          {currentScope && <div className={ui.tableScroll}><table className={ui.table}><thead><tr><th>№</th><th>Факт и источник</th><th>Критерий</th><th>Статус</th></tr></thead><tbody>{rows.map((fact, n) => <tr key={fact.id} data-selected={selected?.id === fact.id}><td>{n + 1}</td><th scope="row"><button type="button" className={ui.factSelect} disabled={busy || confirming} aria-pressed={selected?.id === fact.id} onClick={() => setSelection(fact.id)}>{inputFor(fact)?.label ?? label(fact.descriptor)}<small>{fact.source}</small></button></th><td>{criterion(fact.descriptor) || "—"}</td><td><span className={ui.status} data-tone={fact.confirmation ? "green" : "warning"}>{fact.confirmation ? "Есть подтверждение" : "Кандидат"}</span></td></tr>)}{!rows.length && <tr><td colSpan={4} className={ui.empty}>{facts.length ? "Нет фактов по выбранным фильтрам." : "В этой области оценки нет сохранённых фактов."}</td></tr>}</tbody></table></div>}
        </div>
      </section>
      <aside className={ui.detail}>
        <section className={ui.panel}><div className={ui.detailHead}><span>{selected ? `Факт ${index + 1} из ${rows.length}` : "Факт не выбран"}</span><div><button aria-label="Предыдущий факт" disabled={index <= 0 || busy || confirming} onClick={() => setSelection(rows[index - 1].id)}><ChevronLeft size={16} /></button><button aria-label="Следующий факт" disabled={index < 0 || index >= rows.length - 1 || busy || confirming} onClick={() => setSelection(rows[index + 1].id)}><ChevronRight size={16} /></button></div></div>
          <h2>{selected ? descriptor?.label ?? label(selected.descriptor) : "Контекст"}</h2><dl className={ui.metadata}><dt>Процесс</dt><dd><Link href={processUrl(process)}>{view.opportunity.process.processName}</Link></dd><dt>Гипотеза</dt><dd><Link href={assessmentHref}>{view.hypothesis.title}</Link></dd><dt>Версия</dt><dd>{view.hypothesis.version}</dd><dt>Assessment Scope</dt><dd>{currentScope ? <><strong>{currentScope.target}</strong><br />{currentScope.id}</> : "Не задан"}</dd><dt>Критерий</dt><dd>{selected ? criterion(selected.descriptor) || "—" : "—"}</dd><dt>Покрытие оценки</dt><dd>{view.hypothesis.result?.compatibility === "COMPATIBLE" && view.hypothesis.result.aggregate ? percent(view.hypothesis.result.aggregate.coverage) : "—"}</dd></dl>
        </section>
        <section className={ui.panel}><h2>Ответ эксперта</h2><textarea disabled placeholder="Ответы интервью пока недоступны" /><Button variant="secondary" disabled title={unavailable}>Прикрепить файл</Button></section>
        <section className={ui.panel}><h2>Сохранённый факт</h2>{selected ? <><dl className={ui.metadata}><dt>Факт</dt><dd>{selected.descriptor}</dd><dt>Значение</dt><dd><pre>{JSON.stringify(selected.value, null, 2)}</pre></dd><dt>Источник</dt><dd>{selected.source}</dd><dt>Подтверждения</dt><dd>{[selected.confirmation, ...(selected.additionalConfirmations ?? [])].filter(item => item !== null).map(item => item && <p key={item.domain}>{item.actor} · {item.domain} · {item.role}</p>)}{!selected.confirmation && "Нет"}</dd></dl><p className={ui.muted}>Наличие подтверждения не означает, что критерий уже рассчитан.</p></> : <p className={ui.muted}>Выберите факт в таблице.</p>}
          <div className={ui.actions}><Button disabled={!selected || !canConfirm(selected) || busy} onClick={() => { setError(undefined); setConfirming(true); }}>{selected?.confirmation ? "Добавить подтверждение" : "Подтвердить факт"}</Button><Button variant="secondary" disabled title="API уточнения ответов отсутствует">Уточнить</Button><Button variant="secondary" disabled title="API отклонения предложений отсутствует">Отклонить</Button></div>
        </section>
      </aside>
    </div>
    {confirming && selected && descriptor && currentScope && <Drawer title="Подтверждение данных" onClose={() => { if (!busy) setConfirming(false); }}><p><strong>{view.hypothesis.title}</strong> · {currentScope.target}</p><p className={ui.muted}>Версия: {view.hypothesis.version} · Scope: {currentScope.id}</p>{error && <Alert>{error}</Alert>}<ConfirmationForm key={selected.id + view.revision} fact={selected} descriptor={descriptor} busy={busy} confirm={declaration => void confirm(selected, declaration)} /></Drawer>}
  </>;
}
