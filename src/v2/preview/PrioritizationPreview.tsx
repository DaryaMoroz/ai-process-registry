"use client";

import { PreviewLink as Link } from "./navigation";
import { useSearchParams } from "next/navigation";
import { useState } from "react";
import { Alert, Button, Skeleton } from "@/shared/ui";
import { errorMessage } from "@/shared/api";
import type { Workspace, HypothesisWorkspace, HypothesisAssessment, HypothesisSummary, Opportunity } from "./contract";
import { request, useRead } from "./Preview";
import { PreviewFrame } from "./PreviewFrame";
import op from "./opportunity-preview.module.css";
import ui from "./prioritization-preview.module.css";

type Score = Opportunity["value"] | HypothesisSummary["result"];
type Row = { processId: string; processName: string; hypothesis: HypothesisSummary; value: Opportunity["value"]; current?: HypothesisAssessment; paired: boolean; issue?: string };
const unavailable = "Сохранение решений, политика приоритизации и план реализации не предоставляются текущим API.";
const percent = (n: number) => new Intl.NumberFormat("ru", { style: "percent" }).format(n);
const keyOf = (row: Row) => row.processId + "/" + row.hypothesis.id;
const processHref = (id: string) => "/processes/" + encodeURIComponent(id);
const assessmentHref = (row: Row) => processHref(row.processId) + "/hypotheses/" + encodeURIComponent(row.hypothesis.id) + "?" + new URLSearchParams({ version: row.hypothesis.version, scope: row.hypothesis.scope?.id ?? "" });
const aggregate = (score: Score) => score?.compatibility === "COMPATIBLE" ? score.aggregate : null;
function interval(score: Score): [number, number] | null {
  const a = aggregate(score);
  if (!a?.knownCount) return null;
  return a.fullScore !== null ? [a.fullScore, a.fullScore] : a.range;
}
function scoreText(score: Score) {
  const range = interval(score);
  return range ? (range[0] === range[1] ? String(range[0]) : range.join("–")) + " / 25" : "—";
}
function blockers(row: Row) { return row.hypothesis.result?.blockers ?? []; }
function risks(row: Row) { return row.hypothesis.result?.risks ?? []; }
function outdated(row: Row) { return !!row.current?.stale || (row.paired && row.current?.opportunity.value?.id !== row.value?.id); }
function availability(row: Row) {
  if (row.issue) return "unverified";
  if (!row.hypothesis.result) return "none";
  if (outdated(row)) return "stale";
  if (!row.paired) return "unverified";
  if (!interval(row.value) || !interval(row.hypothesis.result)) return "unverified";
  return aggregate(row.value)?.fullScore !== null && aggregate(row.hypothesis.result)?.fullScore !== null ? "full" : "partial";
}
type Bounds = { min: string; max: string };
const defaultBounds: Bounds = { min: "", max: "" };
function matchesBounds(score: Score, bounds: Bounds) {
  if (!bounds.min && !bounds.max) return true;
  const low = bounds.min === "" ? 0 : Number(bounds.min), high = bounds.max === "" ? 25 : Number(bounds.max);
  const range = interval(score);
  return !!range && low >= 0 && high <= 25 && low <= high && range[1] >= low && range[0] <= high;
}
function RangeFilter({ label, bounds, change, disabled }: { label: string; bounds: Bounds; change: (bounds: Bounds) => void; disabled: boolean }) {
  return <fieldset className={ui.range}><legend>{label}</legend><div><label>От<input type="number" min={0} max={25} value={bounds.min} placeholder="0" disabled={disabled} onChange={e => change({ ...bounds, min: e.target.value })}/></label><label>До<input type="number" min={0} max={25} value={bounds.max} placeholder="25" disabled={disabled} onChange={e => change({ ...bounds, max: e.target.value })}/></label></div></fieldset>;
}
const statusLabels: Record<string, string> = { full: "Полные оценки", partial: "Частичные оценки", none: "Без расчёта FEASIBILITY", stale: "Данные изменились", unverified: "Пара не проверена" };

async function load(registryId: string) {
  const registry = await request<Workspace>("ReadWorkspace", { registryVersionId: registryId });
  const rows: Row[] = [], errors: string[] = [];
  for (const process of registry.rows) {
    try {
      const list = await request<HypothesisWorkspace>("ReadHypotheses", { processId: process.processId });
      if (list.opportunity.process.sourceRegistry.registryVersionId !== registryId) throw new Error("Контекст реестра изменился.");
      for (const hypothesis of list.hypotheses) {
        const row: Row = { processId: process.processId, processName: process.processName, hypothesis, value: list.opportunity.value, paired: false };
        try {
          if (hypothesis.result) {
            const current = await request<HypothesisAssessment>("ReadHypothesis", { processId: process.processId, hypothesisId: hypothesis.id });
            if (current.hypothesis.version !== hypothesis.version || current.hypothesis.result?.id !== hypothesis.result.id || current.hypothesis.scope?.id !== hypothesis.scope?.id) throw new Error("Гипотеза изменилась при загрузке. Обновите данные.");
            row.current = current;
            const saved = await request<HypothesisAssessment>("ReadHypothesis", { processId: process.processId, hypothesisId: hypothesis.id, version: hypothesis.version, scope: hypothesis.scope?.id, snapshot: hypothesis.result.id });
            if (!saved.historical || saved.hypothesis.result?.id !== hypothesis.result.id || saved.hypothesis.scope?.id !== hypothesis.scope?.id) throw new Error("Снимок оценки не совпадает с контекстом.");
            row.value = saved.opportunity.value;
            row.paired = !!row.value;
          }
        } catch (failure) { row.issue = errorMessage(failure); }
        rows.push(row);
      }
    } catch (failure) { errors.push(process.processName + ": " + errorMessage(failure)); }
  }
  return { registry, rows, errors };
}

function Matrix({ rows, selected, select }: { rows: Row[]; selected: string; select: (id: string) => void }) {
  const points = rows.filter(row => ["full", "partial"].includes(availability(row)));
  const x = (n: number) => 46 + n * 12;
  const y = (n: number) => 222 - n * 7.4;
  return <section className={op.panel}><h2>Матрица VALUE / FEASIBILITY</h2>
    <svg className={ui.matrix} viewBox="0 0 390 264" role="img" aria-label="Матрица сохранённых пар оценок. Горизонтальная ось FEASIBILITY, вертикальная VALUE, от 0 до 25.">
      <rect x="46" y="37" width="300" height="185" rx="3" fill="#f8faff" stroke="#d7e0ee" />
      {[0, 5, 10, 15, 20, 25].map(n => <g key={n}><path d={`M${x(n)} 37V222 M46 ${y(n)}H346`} stroke="#dce4ef" strokeWidth=".7"/><text x={x(n)} y="237" textAnchor="middle">{n}</text><text x="37" y={y(n) + 3} textAnchor="end">{n}</text></g>)}
      <text x="196" y="254" textAnchor="middle">FEASIBILITY (реализуемость)</text><text transform="translate(13 130) rotate(-90)" textAnchor="middle">VALUE (ценность)</text>
      {points.map(row => { const v = interval(row.value)!, f = interval(row.hypothesis.result)!; const active = selected === keyOf(row); const warning = blockers(row).some(b => b.status === "CONFIRMED"); const color = warning ? "#b42318" : "#005bec"; const exact = f[0] === f[1] && v[0] === v[1]; return <g key={keyOf(row)}>
        <title>{row.hypothesis.title}: VALUE {scoreText(row.value)}, FEASIBILITY {scoreText(row.hypothesis.result)}{warning ? ", подтверждённый blocker" : ""}</title>
        {exact ? <circle cx={x(f[0])} cy={y(v[0])} r={active ? 6 : 4} fill={color} stroke="white" strokeWidth="1.5"/> : <rect x={x(f[0])} y={y(v[1])} width={Math.max(1, x(f[1]) - x(f[0]))} height={Math.max(1, y(v[0]) - y(v[1]))} stroke={color} strokeWidth={active ? 2.5 : 1.2} fill={color} fillOpacity=".09" strokeDasharray="3 2"/>}
      </g>; })}
      {!points.length && <text x="196" y="130" textAnchor="middle">Нет доступных пар для отображения</text>}
    </svg>
    <p className={ui.hint}>Точка — точная пара; контур — диапазон; красный — подтверждённый blocker. Порогов приоритета нет. Совместимость пары для принятия решения не установлена.</p>
    {!!points.length && <div className={ui.pointList} aria-label="Выбор гипотезы на матрице">{points.map(row => <button key={keyOf(row)} type="button" aria-pressed={selected === keyOf(row)} onClick={() => select(keyOf(row))}>{row.hypothesis.title}</button>)}</div>}
  </section>;
}
function CoverageSummary({ rows, axis }: { rows: Row[]; axis: "value" | "feasibility" }) {
  const values = rows.map(row => aggregate(axis === "value" ? row.value : row.hypothesis.result)?.coverage).filter((n): n is number => n !== undefined);
  const coverage = values.length ? values.reduce((sum, n) => sum + n, 0) / values.length : null;
  return <div className={ui.coverage}><div><strong>{axis === "value" ? "VALUE" : "FEASIBILITY"}</strong><span>{coverage === null ? "—" : percent(coverage)}</span></div>{coverage !== null && <div className={ui.track}><span style={{ width: `${Math.max(0, Math.min(1, coverage)) * 100}%` }}/></div>}<small className={ui.hint}>{values.length} из {rows.length} строк с покрытием</small></div>;
}
function ScoreCell({ score }: { score: Score }) { return <><strong className={ui.score}>{scoreText(score)}</strong><small className={ui.hint}>{aggregate(score) ? "Покрытие " + percent(aggregate(score)!.coverage) : score ? "Агрегирование недоступно" : "Нет расчёта"}</small></>; }

export function PrioritizationPreview({ registryId }: { registryId?: string }) {
  const read = useRead(() => load(registryId!), registryId ?? null);
  const [process, setProcess] = useState("");
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("");
  const [attention, setAttention] = useState("");
  const [valueBounds, setValueBounds] = useState<Bounds>(defaultBounds);
  const [feasibilityBounds, setFeasibilityBounds] = useState<Bounds>(defaultBounds);
  const context = useSearchParams();
  const [selected, setSelected] = useState([context.get("process"), context.get("hypothesis")].join("/"));
  const data = read.data;
  const all = data?.rows ?? [];
  const rows = all.filter(row => (!process || row.processId === process) && matchesBounds(row.value, valueBounds) && matchesBounds(row.hypothesis.result, feasibilityBounds) && (!status || availability(row) === status) && (!attention || (attention === "blockers" ? blockers(row).some(b => b.status === "CONFIRMED") : risks(row).length > 0)) && (row.hypothesis.title + " " + row.hypothesis.id).toLocaleLowerCase().includes(search.trim().toLocaleLowerCase()));
  const row = rows.find(item => keyOf(item) === selected) ?? rows[0];
  const contextualRow = row?.processId === context.get("process") && row?.hypothesis.id === context.get("hypothesis");
  const rowAssessmentHref = row && (contextualRow && context.get("snapshot")
    ? processHref(row.processId) + "/hypotheses/" + encodeURIComponent(row.hypothesis.id)
    : assessmentHref(row));
  const queueHref = "/processes" + (registryId ? "?registryVersion=" + encodeURIComponent(registryId) : "");
  const disabled = !data;
  return <PreviewFrame active="prioritization" processesHref={queueHref} context={row ? {
    process: row.processId, hypothesis: row.hypothesis.id, version: row.hypothesis.version,
    scope: contextualRow && context.get("snapshot") ? context.get("scope") : row.hypothesis.scope?.id ?? null,
  } : undefined}><div className={ui.page}>
    <div className={op.context}><nav aria-label="Путь"><Link href={queueHref}>Процессы</Link><span aria-current="page">› Приоритизация</span></nav></div>
    <header className={ui.header}><div><h1>Приоритизация гипотез</h1><p>Сравнение VALUE и FEASIBILITY для принятия решений</p>{data && <p className={ui.hint}>{data.registry.fileName} · Лист: {data.registry.selectedSheet ?? "—"} · Процессов: {data.registry.rows.length}</p>}</div><div className={ui.actions}><Button variant="secondary" disabled title={unavailable}>Экспорт отчёта</Button><Button disabled title={unavailable}>Сформировать план</Button></div></header>
    {!registryId && <Alert tone="info">Выберите обработанный реестр: откройте этот экран с параметром registryVersion. <Link href="/registry">К загрузке реестра</Link></Alert>}
    {read.error && <Alert retry={read.retry}>{read.error}</Alert>}
    {registryId && !data && !read.error && <Skeleton />}
    {data?.errors.length ? <Alert retry={read.retry}>Не все процессы загружены. Сводка неполная.<ul>{data.errors.map((error, i) => <li key={i}>{error}</li>)}</ul></Alert> : null}
    <div className={ui.grid}>
      <aside className={`${op.panel} ${ui.filters}`}><h2>Область анализа</h2><div className={ui.mode}><span>Гипотезы</span><button disabled title="Единица сравнения — оценка гипотезы">Процессы</button></div>
        <label>Процесс<select disabled={disabled} value={process} onChange={e => setProcess(e.target.value)}><option value="">Все процессы</option>{data?.registry.rows.map(p => <option key={p.processId} value={p.processId}>{p.processName}</option>)}</select></label>
        <label>Гипотеза<input type="search" disabled={disabled} value={search} onChange={e => setSearch(e.target.value)} placeholder="Название или ID"/></label>
        <RangeFilter label="VALUE (V1–V5)" bounds={valueBounds} change={setValueBounds} disabled={disabled}/><RangeFilter label="FEASIBILITY (F1–F5)" bounds={feasibilityBounds} change={setFeasibilityBounds} disabled={disabled}/><p className={ui.hint}>Диапазоны отбираются по пересечению с заданными границами.</p>
        <label>Статус оценки<select disabled={disabled} value={status} onChange={e => setStatus(e.target.value)}><option value="">Все статусы</option>{Object.entries(statusLabels).map(([k,v]) => <option key={k} value={k}>{v}</option>)}</select></label>
        <label>Риски и блокеры<select disabled={disabled} value={attention} onChange={e => setAttention(e.target.value)}><option value="">Все</option><option value="blockers">Подтверждённые блокеры</option><option value="risks">Есть риски</option></select></label>
        <Button variant="quiet" disabled={disabled} onClick={() => { setProcess(""); setSearch(""); setStatus(""); setAttention(""); setValueBounds(defaultBounds); setFeasibilityBounds(defaultBounds); }}>Сбросить фильтры</Button><p className={ui.hint}>Фильтры относятся к сохранённым оценкам.</p>
      </aside>
      <section className={ui.center} aria-label="Сравнение гипотез">
        <div className={ui.top}><Matrix rows={rows} selected={row ? keyOf(row) : ""} select={setSelected}/><section className={op.panel}><h2>Сводка по гипотезам</h2><p className={ui.total}>{data ? rows.length : "—"}</p><p className={ui.hint}>В текущей выборке</p><dl className={ui.stats}>{Object.entries(statusLabels).map(([k,v]) => <div key={k}><dt>{v}</dt><dd>{data ? rows.filter(item => availability(item) === k).length : "—"}</dd></div>)}</dl><h3>Покрытие оценок</h3><CoverageSummary rows={rows} axis="value"/><CoverageSummary rows={rows} axis="feasibility"/><p className={ui.hint}>Среднее по строкам с доступным покрытием, не итоговый балл.</p></section></div>
        <section className={`${op.panel} ${ui.list}`}><nav className={op.tabs} aria-label="Представления"><button aria-pressed="true">Список гипотез ({data ? rows.length : "—"})</button><button disabled title={unavailable}>План реализации</button><button disabled title={unavailable}>Отклонённые</button></nav><div className={op.tableScroll}><table className={ui.table}><thead><tr><th>Гипотеза</th><th>Процесс</th><th>VALUE</th><th>FEASIBILITY</th><th>Состояние пары</th><th>Риски / блокеры</th><th>Решение</th></tr></thead><tbody>
        {rows.map(item => <tr key={keyOf(item)} data-selected={row && keyOf(row) === keyOf(item)}><th scope="row"><button className={ui.rowButton} onClick={() => setSelected(keyOf(item))} aria-pressed={!!row && keyOf(row) === keyOf(item)}>{item.hypothesis.title}</button><small className={ui.hint}>Версия: {item.hypothesis.version.slice(0,8)}</small></th><td>{item.processName}</td><td><ScoreCell score={item.value}/><small className={ui.hint}>{item.paired ? "Связанный снимок" : "Контекст процесса"}</small></td><td><ScoreCell score={item.hypothesis.result}/></td><td><span className={ui.status} data-state={availability(item)}>{statusLabels[availability(item)]}</span></td><td>{item.hypothesis.result ? `${risks(item).length} / ${blockers(item).filter(b => b.status === "CONFIRMED").length}` : "—"}</td><td>Требуется решение человека</td></tr>)}
        {!rows.length && <tr><td colSpan={7} className={ui.hint}>{data ? "Нет гипотез по выбранным условиям." : "Данные ещё не загружены."}</td></tr>}</tbody></table></div></section>
      </section>
      <aside className={ui.right}><section className={op.panel}><h2>Принятие решения</h2><p className={ui.decision}>Требуется решение человека</p>{row ? <><strong>{row.hypothesis.title}</strong><p className={ui.hint}>{row.processName}</p></> : <p>Выберите гипотезу</p>}
      <fieldset disabled className={ui.choices}><legend>Решение (пока недоступно)</legend>{["Реализовать", "Провести дополнительный анализ", "Отложить", "Отклонить"].map(label => <label key={label}><input type="radio" name="decision"/>{label}</label>)}</fieldset><Button disabled title={unavailable}>Применить решение</Button><p className={ui.hint}>{unavailable}</p></section>
      <section className={op.panel}><h2>Риски и блокеры</h2>{row?.hypothesis.result ? <>{blockers(row).map((b,i) => <div className={ui.issue} data-warning={b.status === "CONFIRMED"} key={i}><strong>{b.type}</strong><p>{b.owner} · {b.status === "CONFIRMED" ? "Подтверждено" : b.status === "CONFIRMED_ABSENT" ? "Подтверждено отсутствие" : "Требует проверки"}</p></div>)}{risks(row).map((r,i) => <div className={ui.issue} key={i}><strong>{r.potential_constraint}</strong><p>{r.grounds}</p></div>)}{!blockers(row).length && !risks(row).length && <p className={ui.hint}>В сохранённом результате не указаны.</p>}</> : <p className={ui.hint}>Нет сохранённой оценки.</p>}</section>
      <section className={op.panel}><h2>Связанные данные</h2>{row ? <><dl className={ui.meta}><dt>Гипотеза</dt><dd>{row.hypothesis.id}</dd><dt>Версия</dt><dd>{row.hypothesis.version}</dd><dt>Scope</dt><dd>{row.hypothesis.scope?.id ?? "Не задан"}</dd><dt>VALUE snapshot</dt><dd>{row.paired ? row.value?.id : "Связь не установлена"}</dd><dt>FEASIBILITY snapshot</dt><dd>{row.hypothesis.result?.id ?? "—"}</dd><dt>Стадия FEASIBILITY</dt><dd>{row.hypothesis.result?.stage ?? "—"}</dd><dt>Совместимость пары</dt><dd>Не установлена политикой Backend</dd></dl>{row.issue && <p className={ui.hint}>{row.issue}</p>}<div className={ui.links}><Link href={processHref(row.processId)}>Карточка процесса</Link><Link href={rowAssessmentHref!}>Открыть оценку</Link></div></> : <p className={ui.hint}>Нет выбранной гипотезы.</p>}</section></aside>
    </div><footer className={ui.footer}>VALUE относится к процессу, FEASIBILITY — к конкретной гипотезе и scope. Баллы не складываются; блокеры не меняют оценку.</footer>
  </div></PreviewFrame>;
}
