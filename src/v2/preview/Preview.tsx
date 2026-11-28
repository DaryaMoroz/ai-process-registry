"use client";

import Link from "next/link";
import { ArrowRight, Database, Layers3, Search, X } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { Alert, Badge, Button, Card, Drawer, Skeleton } from "@/shared/ui";
import { SourceDrawer, displayValue } from "@/features/source/SourceDrawer";
import { errorMessage } from "@/shared/api";
import { fields, type Criterion, type Opportunity, type Screening, type Workspace } from "./contract";
import layout from "../workspace/workspace.module.css";
import styles from "./preview.module.css";

function workspaceHref(registry?: string | null) {
  return "/processes" + (registry ? "?registryVersion=" + encodeURIComponent(registry) : "");
}
export async function request<T>(operation: string, arguments_: Record<string, unknown>): Promise<T> {
  const response = await fetch("/api/preview", { method: "POST", cache: "no-store",
    headers: { "Content-Type": "application/json" }, body: JSON.stringify({ operation, ...arguments_ }) });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error?.message ?? "Операция не завершена.");
  return result as T;
}
export function useRead<T>(read: () => Promise<T>, key: string | null) {
  const [result, set] = useState<{ key: string; data?: T; error?: string }>();
  const [attempt, setAttempt] = useState(0);
  const reader = useRef(read);
  useEffect(() => { reader.current = read; }, [read]);
  useEffect(() => {
    if (!key) return;
    let active = true;
    reader.current().then(data => { if (active) set({ key, data }); })
      .catch(error => { if (active) set({ key, error: errorMessage(error) }); });
    return () => { active = false; };
  }, [key, attempt]);
  return { data: result?.key === key ? result?.data : undefined, error: result?.key === key ? result?.error : undefined,
    retry: () => { set(undefined); setAttempt(value => value + 1); } };
}

export function PreviewShell({ active, registry, children }: { active: "registry" | "processes"; registry?: string | null; children: ReactNode }) {
  return <div className={layout.shell}>
    <nav aria-label="Разделы Preview" className={layout.navigation}>
      <Link className={layout.brand} href="/registry"><Layers3 size={22} aria-hidden="true" /><span>Реестр процессов<small>V2 Preview</small></span></Link>
      <Link aria-current={active === "registry" ? "page" : undefined} href="/registry">Загрузка реестра</Link>
      <Link aria-current={active === "processes" ? "page" : undefined} href={workspaceHref(registry)}>Процессы</Link>
    </nav>
    <section className={layout.workspace}>{children}</section>
  </div>;
}

const priorityLabels: Record<string, string> = {
  "Priority A": "Приоритет A", "Priority B": "Приоритет B", "Insufficient Data": "Недостаточно данных", OTHER: "Без приоритета",
};
function ScreeningBadge({ screening }: { screening: Screening | null }) {
  if (!screening) return <span className={layout.muted}>Ожидает расчёта</span>;
  return <div className={layout.screening}><Badge tone={screening.priority === "Insufficient Data" ? "warning" : "info"}>
    {priorityLabels[screening.priority] ?? screening.priority}</Badge>
    <small className={layout.muted}>V1 · {screening.v1 ?? "—"} / V2 · {screening.v2 ?? "—"}</small>
  </div>;
}

export function PreviewWorkspace({ registry }: { registry: string | null }) {
  const { data, error, retry } = useRead(() => request<Workspace>("ReadWorkspace", { registryVersionId: registry }), registry);
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState<string | null>(null);
  const trigger = useRef<HTMLButtonElement | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const row = data?.rows.find(item => item.processId === selected);
  const preview = useRead(() => request<Opportunity>("ReadOpportunity", { processId: selected }), row?.processId ?? null);
  const rows = data?.rows.filter(item => (item.processName + " " + (item.officialProcessCode ?? "")).toLocaleLowerCase("ru").includes(search.toLocaleLowerCase("ru").trim()));
  const close = () => { setSelected(null); trigger.current?.focus(); };
  useEffect(() => { if (selected) heading.current?.focus(); }, [selected]);
  return <PreviewShell active="processes" registry={registry}>
    <header className={layout.pageHeader}><h1>Процессы</h1><Link className="button button-secondary" href="/registry">Загрузить реестр</Link></header>
    {!registry ? <Card>Выберите лист Excel на странице загрузки реестра.</Card> :
      error ? <Alert retry={retry}>{error}</Alert> : !data ? <Skeleton /> : <>
        <Card className={layout.context}><span className={layout.contextIcon}><Database size={18} aria-hidden="true" /></span>
          <strong>{data.fileName}</strong><span>{data.selectedSheet}</span>
          <Badge tone={data.state === "WARNING" ? "warning" : "info"}>{data.state === "WARNING" ? "Есть замечания" : data.state === "VALID" ? "Лист обработан" : "Лист не готов"}</Badge>
        </Card>
        <Card className={layout.toolbar}><label>Поиск по названию или коду<span className={layout.searchField}><Search size={15} aria-hidden="true" />
          <input type="search" value={search} onChange={event => setSearch(event.target.value)} /></span></label></Card>
        <div className={layout.results} data-preview={Boolean(row)}>
          <div className={layout.queue}><div className={layout.queueHeader}><h2>Список процессов</h2><span>{rows?.length} из {data.rows.length}</span></div>
            <div className={layout.tableScroll}><table className={layout.table}><thead><tr><th scope="col">Процесс</th><th scope="col">Screening (V1/V2)</th>
              <th scope="col">Источник</th><th scope="col">Действие</th></tr></thead><tbody>
              {rows?.map(item => <tr key={item.processId} data-selected={selected === item.processId}>
                <th scope="row"><Button className={layout.processName} variant="quiet" aria-expanded={selected === item.processId}
                  onClick={event => { trigger.current = event.currentTarget; setSelected(item.processId); }}>{item.processName}</Button>
                  {item.officialProcessCode && <small>{item.officialProcessCode}</small>}</th>
                <td><ScreeningBadge screening={item.screening} /></td><td>{item.sourceRef}</td>
                <td><Link href={"/processes/" + item.processId}>Открыть процесс <ArrowRight size={13} aria-hidden="true" /></Link></td>
              </tr>)}
              {!rows?.length && <tr><td colSpan={4}>Подходящих процессов нет.</td></tr>}
            </tbody></table></div>
          </div>
          {row && <aside className={layout.preview} aria-labelledby="preview-heading" onKeyDown={event => { if (event.key === "Escape") close(); }}>
            <div className={layout.previewHeader}><div><p>Быстрый просмотр</p><h2 ref={heading} tabIndex={-1} id="preview-heading">{row.processName}</h2></div>
              <Button variant="quiet" aria-label="Закрыть просмотр" onClick={close}><X size={19} /></Button></div>
            <div className={styles.previewBody}><p>{row.sourceRef}</p><ScreeningBadge screening={row.screening} />
              {preview.error ? <Alert retry={preview.retry}>{preview.error}</Alert> : preview.data ? <>
                {preview.data.value && <ValuePrimary result={preview.data.value} />}
                <p>Замечания к данным · {preview.data.process.dataQualityIssues.length}</p>
              </> : <Skeleton />}
              <Link className="button button-primary" href={"/processes/" + row.processId}>Открыть возможности процесса</Link>
            </div>
          </aside>}
        </div>
      </>}
  </PreviewShell>;
}

const names: Record<string, string> = { V1: "Частота", V2: "Трудоёмкость", ...fields };
const stages: Record<string, string> = { PRE_SCORE: "Предварительная оценка", INTERVIEW_SCORE: "Оценка с дополненными данными", VERIFIED_SCORE: "Проверенная оценка движка" };
const reasons: Record<string, string> = {
  UNCONFIRMED_INPUT: "Требуется подтверждение", INVALID_INPUT: "Некорректное значение",
  CONTEXT_MISMATCH: "Значение относится к другому контексту", UNRESOLVED_SCORING_CONFLICT: "Конфликт подтверждённых значений",
  INELIGIBLE_EVIDENCE: "Источник не допущен правилами", INSUFFICIENT_EVIDENCE: "Недостаточно свидетельств",
  MISSING_REQUIRED_INPUT: "Не хватает обязательных данных", ZERO_OR_INACTIVE_PROCESS: "Нулевая частота или неактивный процесс",
};
export function ValuePrimary({ result }: { result: NonNullable<Opportunity["value"]> }) {
  const { aggregate } = result;
  return <div className={styles.metric}><h2>VALUE · V1–V5</h2>
    {result.compatibility !== "COMPATIBLE" ? <p>Агрегирование недоступно · {result.compatibility}</p> :
      !aggregate || aggregate.knownCount === 0 ? <p>Недостаточно данных</p> :
      <p className={styles.score}>{aggregate.fullScore ?? aggregate.range.join("–")} <small>/ 25</small></p>}
    {aggregate && <p>Покрытие {new Intl.NumberFormat("ru", { style: "percent" }).format(aggregate.coverage)} · Известные критерии {aggregate.knownCount} / 5
      {aggregate.knownCount > 0 && aggregate.fullScore === null ? " · Сумма известных " + aggregate.knownSum : ""}</p>}
    {result.stage && <Badge>{stages[result.stage] ?? result.stage}</Badge>}
  </div>;
}

function Authority({ owner }: { owner: string }) {
  return <fieldset className={styles.authority}>
    <legend>Подтверждение в локальном Preview</legend>
    <label>Имя владельца из реестра<input name="owner" placeholder={owner} maxLength={300} required /></label>
    <label>Основание полномочий<input name="authority" placeholder="Реквизиты документа о полномочиях" maxLength={500} required /></label>
    <label className={styles.check}><input name="accepted" type="checkbox" required />
      Подтверждаю полномочия владельца и применимость указанных данных к этому периоду и процессу.</label>
  </fieldset>;
}

function DataForms({ view, busy, submit }: { view: Opportunity; busy: boolean;
  submit: (operation: string, payload: Record<string, unknown>) => Promise<boolean> }) {
  const [confirmed, setConfirmed] = useState(false);
  const fromForm = (operation: "SetBaseline" | "AddFact") => async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    const values = Object.fromEntries(new FormData(form));
    const { owner, authority, accepted, ...input } = values;
    const declaration = accepted ? { owner, authority, accepted: true } : null;
    const success = await submit(operation, { [operation === "SetBaseline" ? "baseline" : "fact"]: { ...input, declaration } });
    if (success && operation === "AddFact") { form.reset(); setConfirmed(false); }
  };
  return <>
    <Card><h2>Контекст базового сценария</h2>
      {view.baseline ? <p>{view.baseline.from} — {view.baseline.through} · {view.baseline.population} · {view.baseline.caseUnit}</p> :
        !view.owner ? <p>В реестре отсутствует имя владельца процесса.</p> :
          <form className={styles.form} onSubmit={fromForm("SetBaseline")}>
            <p>Подтвердите период и применимость годовой частоты и человеко-часов из выбранной строки Excel.</p>
            <div className={styles.fields}><label>Начало периода<input type="date" name="from" required /></label>
              <label>Конец периода<input type="date" name="through" required /></label>
              <label>Совокупность<input name="population" maxLength={200} required /></label>
              <label>Единица случая<input name="caseUnit" maxLength={200} required /></label></div>
            <Authority owner={view.owner} /><Button type="submit" disabled={busy}>Подтвердить контекст и пересчитать</Button>
          </form>}
    </Card>
    <Card><h2>Ручное дополнение данных</h2><form className={styles.form} onSubmit={fromForm("AddFact")}>
      <div className={styles.fields}><label>Критерий<select name="field" aria-label="Критерий">{Object.entries(fields).map(([id, label]) => <option key={id} value={id}>{id} · {label}</option>)}</select></label>
        <label>Доля, %<input name="percent" inputMode="decimal" maxLength={32} required /></label></div>
      <label>Источник значения<textarea name="source" rows={2} maxLength={1500} placeholder="Реквизиты источника и фрагмент, подтверждающий значение" required /></label>
      {view.baseline && view.owner && <>
        <label className={styles.check}><input type="checkbox" checked={confirmed} onChange={event => setConfirmed(event.target.checked)} />Подтвердить значение как владелец процесса</label>
        {confirmed && <Authority owner={view.owner} />}
      </>}
      <p className={layout.muted}>Дополнения без подтверждения сохраняются как кандидаты и отображаются в данных процесса.</p>
      <Button type="submit" disabled={busy}>Сохранить и пересчитать</Button>
    </form>
    {view.manual.length > 0 && <ul className={styles.manual}>{view.manual.map(item => <li key={item.id}>
      <strong>{item.field} · {item.percent}%</strong>{" "}<Badge>{item.declaration ? "Подтверждено в Preview" : "Кандидат"}</Badge><p>{item.source}</p>
    </li>)}</ul>}</Card>
  </>;
}

export function PreviewOpportunity({ id, snapshot, initialTab }: { id: string; snapshot?: string; initialTab?: string }) {
  const read = useRead(() => request<Opportunity>("ReadOpportunity", { processId: id, snapshot }), id + (snapshot ?? ""));
  const [latest, setLatest] = useState<Opportunity>();
  const [tab, setTab] = useState(initialTab ?? "opportunity");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [source, setSource] = useState<string | null>(null);
  const [evidence, setEvidence] = useState<Criterion | null>(null);
  const view = latest ?? read.data;
  const current = view?.value;
  const registry = view?.process.sourceRegistry;
  async function submit(operation: string, payload: Record<string, unknown>) {
    if (busy || snapshot) return false;
    setBusy(true); setError(null);
    try {
      const next = await request<Opportunity>(operation, { processId: id, expectedSnapshot: current?.id ?? null, ...payload });
      setLatest(next); setTab("opportunity"); return true;
    } catch (failure) { setError(errorMessage(failure)); return false; }
    finally { setBusy(false); }
  }
  return <PreviewShell active="processes" registry={registry?.registryVersionId}>
    <Link href={workspaceHref(registry?.registryVersionId)}>← К списку процессов</Link>
    {read.error ? <Alert retry={read.retry}>{read.error}</Alert> : !view || !registry ? <Skeleton /> : <>
      <header className={layout.pageHeader}><div><p className={layout.muted}>{registry.officialProcessCode} · {registry.sheetName} · строка {registry.rowNumber}</p>
        <h1>{view.process.processName}</h1></div><Badge tone={snapshot ? "warning" : "info"}>{snapshot ? "Исторический снимок" : "V2 Preview"}</Badge></header>
      {!snapshot && <Link className="button button-secondary" href={"/processes/" + id + "/hypotheses"}>Гипотезы процесса</Link>}
      {snapshot && <Link href={"/processes/" + id}>Вернуться к текущему результату</Link>}
      <div className={styles.tabs} role="group" aria-label="Разделы карточки">
        {Object.entries({ opportunity: "Возможности", data: "Данные", history: "История" }).map(([key, label]) =>
          <Button key={key} variant={tab === key ? "primary" : "secondary"} aria-pressed={tab === key} onClick={() => setTab(key)}>{label}</Button>)}
      </div>
      {busy && <Alert tone="info">Идёт расчёт V2…</Alert>}
      {error && <Alert>{error} <Button variant="quiet" onClick={() => { setLatest(undefined); setError(null); read.retry(); }}>Обновить карточку</Button></Alert>}
      {tab === "opportunity" && <>
        <div className={styles.overview}><Card><h2>Screening · V1/V2</h2><ScreeningBadge screening={view.screening} />
          {view.screening?.warnings.length ? <p>Проверьте, что трудоёмкость отражает активные человеко-часы.</p> : null}</Card>
          <Card>{current ? <ValuePrimary result={current} /> : <><h2>VALUE · V1–V5</h2><p>Расчёт ещё не запрошен.</p>
            <Button disabled={busy} onClick={() => void submit("Calculate", {})}>Рассчитать VALUE</Button></>}</Card></div>
        {current && <Card><h2>Критерии VALUE</h2><div className={layout.tableScroll}><table className={styles.criteria}>
          <thead><tr><th scope="col">Критерий</th><th scope="col">Балл</th><th scope="col">Состояние</th><th scope="col">Обоснование</th></tr></thead>
          <tbody>{current.criteria.map(item => <tr key={item.id}><th scope="row">{item.id} · {names[item.id]}</th>
            <td>{item.score ?? "—"}</td><td>{item.conflict ? "Конфликт" : item.score === null ?
              item.reasons.map(reason => reasons[reason]).find(Boolean) ?? "Недостаточно данных" : "Рассчитан"}</td>
            <td><Button variant="quiet" onClick={() => setEvidence(item)}>Подробнее</Button></td></tr>)}</tbody>
        </table></div></Card>}
        {!snapshot && current && <div><Button onClick={() => setTab("data")}>Дополнить данные</Button></div>}
        <Card><h2>Качество исходных данных · {view.process.dataQualityIssues.length}</h2>
          {view.process.dataQualityIssues.length ? <ul>{view.process.dataQualityIssues.map(issue => <li key={issue.id}>{issue.message}{" "}
            {issue.sourceReferenceIds[0] && <Button variant="quiet" onClick={() => setSource(issue.sourceReferenceIds[0])}>Источник</Button>}</li>)}</ul> : <p>Замечаний нет.</p>}</Card>
      </>}
      {tab === "data" && <>
        {!snapshot && <DataForms view={view} submit={submit} busy={busy} />}
        <Card><h2>Данные реестра</h2><dl className={styles.sourceFacts}>
          {view.process.sourceFacts.map(fact => <div key={fact.label}><dt>{fact.label}</dt><dd>{displayValue(fact.value)}{" "}
            {fact.sourceReferenceIds[0] && <Button variant="quiet" onClick={() => setSource(fact.sourceReferenceIds[0])}>Ячейка</Button>}</dd></div>)}</dl></Card>
      </>}
      {tab === "history" && <Card><h2>История расчётов</h2>
        {current && <dl className={styles.sourceFacts}>{Object.entries({
          "Базовый сценарий": current.baselineId, "Единица анализа": view.unitId, "Движок": current.engineVersion,
          "SHA-256 конфигурации": current.configHash, "Хеш результата": current.resultHash,
        }).map(([label, value]) => <div key={label}><dt>{label}</dt><dd><code>{value}</code></dd></div>)}</dl>}
        {view.history.length ? <ul className={styles.history}>{[...view.history].reverse().map(item => <li key={item.id}>
          <Link href={"/processes/" + id + "?baseline=" + item.id}>{new Date(item.assessmentTime).toLocaleString("ru", { timeZone: "Europe/Moscow" })} · {item.id.slice(0, 8)}</Link>
        </li>)}</ul> : <p>Снимков расчёта пока нет.</p>}</Card>}
    </>}
    {evidence && !source && <Drawer title={evidence.id + " · " + names[evidence.id]} onClose={() => setEvidence(null)}>
      <p>Правило <code>{evidence.rule}</code></p>
      {evidence.reasons.length > 0 && <ul>{evidence.reasons.map(reason => <li key={reason}>{reasons[reason] ?? reason}</li>)}</ul>}
      {evidence.missing.length > 0 && <><h3>Входы, требующие проверки</h3><ul>{evidence.missing.map(item => <li key={item}><code>{item.split("/").at(-1)}</code></li>)}</ul></>}
      <div className={styles.history}>{evidence.cells.map((cell, index) => <Button key={cell} variant="secondary" onClick={() => { setEvidence(null); setSource(cell); }}>Ячейка Excel {index + 1}</Button>)}</div>
      {evidence.evidence.map(item => <p key={item}>{item}</p>)}
    </Drawer>}
    {source && <SourceDrawer key={source} sourceReferenceId={source} onClose={() => setSource(null)} />}
  </PreviewShell>;
}
