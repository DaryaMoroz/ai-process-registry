"use client";

import { PreviewLink as Link } from "./navigation";
import { ArrowLeft, ArrowRight, ChevronRight, Database, FileSpreadsheet, Layers3, Plus, Search, X } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { Alert, Badge, Button, Card, Drawer, Skeleton } from "@/shared/ui";
import { SourceDrawer, displayValue } from "@/features/source/SourceDrawer";
import { errorMessage } from "@/shared/api";
import { fields, screeningFields, type Criterion, type HypothesisWorkspace, type Opportunity, type RegistrySignal, type Screening, type Workspace } from "./contract";
import layout from "../workspace/workspace.module.css";
import styles from "./preview.module.css";
import { PreviewFrame } from "./PreviewFrame";
import opportunity from "./opportunity-preview.module.css";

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

export function RegistrySignals({ signals, onSource }: { signals: RegistrySignal[]; onSource: (id: string) => void }) {
  return <dl className={styles.sourceFacts}>{Object.entries(fields).map(([criterion, label]) => {
    const entries = signals.filter(item => item.criterion === criterion);
    return <div key={criterion}><dt>{criterion} · {label}</dt><dd>
      {!entries.some(item => item.kind === "direct") && <p>Нет данных в реестре</p>}
      {entries.map(item => <p key={item.source.sourceReferenceId}>{item.kind === "observation" ? "Наблюдение: " : ""}{item.value}{" "}
        <Button variant="quiet" onClick={() => onSource(item.source.sourceReferenceId)}>Из реестра · {item.source.cell}</Button></p>)}
    </dd></div>;
  })}</dl>;
}

function Authority({ owner, purpose }: { owner: string; purpose?: "screening" }) {
  return <fieldset className={styles.authority}>
    <legend>Подтверждение в локальном Preview</legend>
    <label>{purpose === "screening" ? "Владелец, подтверждающий исправление" : "Имя владельца из реестра"}<input name="owner" placeholder={owner} maxLength={300} required /></label>
    <label>{purpose === "screening" ? "Основание полномочий для исправления" : "Основание полномочий"}<input name="authority" placeholder="Реквизиты документа о полномочиях" maxLength={500} required /></label>
    <label className={styles.check}><input name="accepted" type="checkbox" required />
      {purpose === "screening" ? "Подтверждаю исправление от имени владельца процесса." : "Подтверждаю полномочия владельца и применимость указанных данных к этому периоду и процессу."}</label>
  </fieldset>;
}

function DataForms({ view, busy, submit }: { view: Opportunity; busy: boolean;
  submit: (operation: string, payload: Record<string, unknown>) => Promise<boolean> }) {
  const [confirmed, setConfirmed] = useState(false);
  const fromForm = (operation: "SetBaseline" | "AddFact" | "CorrectScreening") => async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    const values = Object.fromEntries(new FormData(form));
    const { owner, authority, accepted, ...input } = values;
    const declaration = accepted ? { owner, authority, accepted: true } : null;
    const key = operation === "SetBaseline" ? "baseline" : operation === "CorrectScreening" ? "correction" : "fact";
    const success = await submit(operation, { [key]: { ...input, declaration } });
    if (success && operation === "AddFact") { form.reset(); setConfirmed(false); }
  };
  return <>
    <Card><h2>Контекст базового сценария</h2>
      {view.baseline ? <p>{view.baseline.from} — {view.baseline.through} · {view.baseline.population} · {view.baseline.caseUnit}</p> :
        !view.owner ? <p>В реестре отсутствует имя владельца процесса.</p> :
          <form className={styles.form} onSubmit={fromForm("SetBaseline")}>
            <p>Подтвердите контекст для расчёта VALUE. Частоту и человеко-часы приложение возьмёт из Excel, если эти значения заполнены и допустимы.</p>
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
    {view.owner && view.screening?.id && <Card><h2>Исправить данные скрининга</h2>
      <form className={styles.form} onSubmit={fromForm("CorrectScreening")}>
        <label>Показатель скрининга<select name="field">{Object.entries(screeningFields).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></label>
        <label>Новое значение<input name="value" inputMode="decimal" maxLength={32} required /></label>
        <label>Источник исправления<textarea name="evidence" maxLength={1500} required /></label>
        <Authority owner={view.owner} purpose="screening" />
        <Button type="submit" disabled={busy}>Подтвердить и пересчитать скрининг</Button>
      </form>
    </Card>}
  </>;
}

export function PreviewOpportunity({ id, snapshot, initialTab }: { id: string; snapshot?: string; initialTab?: string }) {
  const read = useRead(() => request<Opportunity>("ReadOpportunity", { processId: id, snapshot }), id + (snapshot ?? ""));
  const hypotheses = useRead(() => request<HypothesisWorkspace>("ReadHypotheses", { processId: id }), snapshot ? null : id);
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
      const next = await request<Opportunity>(operation, { processId: id, expectedSnapshot: current?.id ?? null, expectedScreening: view?.screening?.id ?? null, ...payload });
      setLatest(next); setTab("opportunity"); return true;
    } catch (failure) { setError(errorMessage(failure)); return false; }
    finally { setBusy(false); }
  }
  return <PreviewFrame active="processes" processesHref={workspaceHref(registry?.registryVersionId)} context={{ process: id, baseline: snapshot ?? null }}>
    <div className={opportunity.page}>
    <div className={opportunity.context}><nav aria-label="Путь"><Link href={workspaceHref(registry?.registryVersionId)}>Процессы</Link><ChevronRight size={13} aria-hidden="true" /><span aria-current="page">{view?.process.processName ?? "Карточка процесса"}</span></nav>
      {registry && <span className={opportunity.registry}><FileSpreadsheet size={16} aria-hidden="true" />{registry.fileName}</span>}<span className={opportunity.muted}>V2 Preview</span></div>
    {read.error ? <Alert retry={read.retry}>{read.error}</Alert> : !view || !registry ? <Skeleton /> : <>
      <header className={opportunity.header}>
        <div className={opportunity.identity}><div className={opportunity.title}><h1>{view.process.processName}</h1><Badge>Процесс</Badge>{snapshot && <Badge tone="warning">Исторический снимок</Badge>}</div>
          <p className={opportunity.muted}>Владелец процесса: <strong>{view.owner ?? "Не указан"}</strong></p></div>
        <dl className={opportunity.metadata}><div><dt>ID:</dt><dd>{view.process.processId}</dd></div>
          {registry.officialProcessCode && <div><dt>Код:</dt><dd>{registry.officialProcessCode}</dd></div>}
          <div><dt>Лист:</dt><dd>{registry.sheetName}</dd></div><div><dt>Строка:</dt><dd>{registry.rowNumber}</dd></div>
          <div><dt>Методика:</dt><dd>V2 Preview</dd></div>{current && <div><dt>Расчёт:</dt><dd>{new Date(current.assessmentTime).toLocaleString("ru", { timeZone: "Europe/Moscow" })}</dd></div>}
          <div><dt>Версия реестра:</dt><dd>{registry.registryVersionId}</dd></div></dl>
        <Link className={`button button-secondary ${opportunity.outline}`} href={workspaceHref(registry.registryVersionId)}><ArrowLeft size={15} aria-hidden="true" />К списку процессов</Link>
      </header>
      {snapshot && <div className={opportunity.historyNotice}><Badge tone="warning">Исторический результат</Badge><Link href={"/processes/" + id + "?baseline="}>Вернуться к текущему результату</Link></div>}
      <nav className={opportunity.tabs} aria-label="Разделы карточки">
        <button type="button" aria-pressed={tab === "opportunity"} onClick={() => setTab("opportunity")}>Возможность процесса</button>
        {!snapshot ? <Link aria-label="Гипотезы процесса" href={"/processes/" + id + "/hypotheses"}>Гипотезы улучшения{hypotheses.data ? ` (${hypotheses.data.hypotheses.length})` : ""}</Link> : <span aria-disabled="true" title="Для исторического снимка список гипотез не предоставляется">Гипотезы улучшения</span>}
        <button type="button" aria-pressed={tab === "data"} onClick={() => setTab("data")}>Данные и источники</button>
        <button type="button" aria-label="История" aria-pressed={tab === "history"} onClick={() => setTab("history")}>История анализа</button>
      </nav>
      {busy && <Alert tone="info">Идёт расчёт V2…</Alert>}
      {error && <Alert>{error} <Button variant="quiet" onClick={() => { setLatest(undefined); setError(null); read.retry(); }}>Обновить карточку</Button></Alert>}
      {tab === "opportunity" && <>
        <div className={opportunity.topGrid}>
          <section className={opportunity.panel}><h2>Скрининг (V1 / V2)</h2><div className={opportunity.screeningGrid}>
            <div>{(["V1", "V2"] as const).map(key => <div className={opportunity.screeningRow} key={key}><span className={opportunity.key}>{key}</span><span>{names[key]}</span><span className={opportunity.scoreCell} data-known={view.screening?.[key === "V1" ? "v1" : "v2"] != null}>{view.screening?.[key === "V1" ? "v1" : "v2"] ?? "—"}{view.screening?.[key === "V1" ? "v1" : "v2"] != null ? " / 5" : ""}</span></div>)}</div>
            <div className={opportunity.priority}><h3>Итог скрининга</h3><span className={opportunity.priorityBadge} data-priority={view.screening?.priority ?? "none"}>{view.screening ? priorityLabels[view.screening.priority] ?? view.screening.priority : "Ожидает расчёта"}</span><p className={opportunity.muted}>Первичный отбор, не VALUE</p></div>
          </div>{view.screening?.criteria && <ul>{(["v1", "v2"] as const).map(key => view.screening?.criteria[key] &&
              <li key={key}>{key.toUpperCase()}: {view.screening.criteria[key]}</li>)}</ul>}
            {view.screening?.inputs && <dl>{Object.entries(view.screening.inputs).map(([key, input]) => <div key={key}>
              <dt>{screeningFields[key as keyof typeof screeningFields]}</dt><dd>{input.value ?? "—"}{" "}
              {input.source ? <Button variant="quiet" onClick={() => setSource(input.source!.sourceReferenceId)}>Из реестра · {input.source.cell}</Button> : "Уточнение владельца"}</dd>
            </div>)}</dl>}
            {view.screening?.annualLabor !== null && view.screening?.annualLabor !== undefined && <p>Годовая трудоёмкость: {view.screening.annualLabor} чел.-ч</p>}
            {view.screening?.warnings.length ? <p className={opportunity.notice}>Проверьте, что трудоёмкость отражает активные человеко-часы.</p> : null}</section>
          <section className={opportunity.panel}><h2>Сигналы возможности (Opportunity Signals)</h2>
            <RegistrySignals signals={view.registrySignals} onSource={setSource} />
          </section>
        </div>
        <div className={opportunity.valueGrid}>
          <section className={opportunity.panel}><div className={opportunity.sectionHead}><h2>Ценность процесса (Process Value Baseline)</h2><span className={opportunity.techLabel}>Методика V2 · детерминированный расчёт</span></div>
            {current ? <div className={opportunity.tableScroll}><table className={opportunity.table}>
              <thead><tr><th scope="col">Критерий</th><th scope="col">Результат</th><th scope="col">Состояние данных</th><th scope="col">Основание (кратко)</th></tr></thead>
              <tbody>{current.criteria.map(item => <tr key={item.id}><th scope="row"><span className={opportunity.key}>{item.id}</span><strong>{item.id} · {names[item.id] ?? item.id}</strong></th>
                <td><span className={opportunity.scoreCell} data-known={item.score !== null}>{item.score === null ? "—" : `${item.score} / 5`}</span></td>
                <td><span className={opportunity.criterionState} data-state={item.conflict ? "conflict" : item.score === null ? "missing" : "calculated"}>{item.conflict ? "Конфликт" : item.score === null ? item.reasons.map(reason => reasons[reason]).find(Boolean) ?? "Недостаточно данных" : "Рассчитан"}</span></td>
                <td><div className={opportunity.basis}><span>{item.reasons.length ? item.reasons.map(reason => reasons[reason] ?? reason).join("; ") : item.rule}</span><Button variant="quiet" onClick={() => setEvidence(item)}>Подробнее</Button></div></td></tr>)}</tbody>
            </table></div> : <p className={opportunity.empty}>Расчёт ещё не запрошен. Результаты критериев появятся после расчёта на сервере.</p>}
            {!snapshot && current && <div className={opportunity.panelActions}><Button onClick={() => setTab("data")}>Дополнить данные</Button></div>}
          </section>
          <section className={`${opportunity.panel} ${opportunity.valueSummary}`}><h2>VALUE (Process Value)</h2>
            {current ? <>
              {current.compatibility !== "COMPATIBLE" ? <p className={opportunity.notice}>Агрегирование недоступно · {current.compatibility}</p> : !current.aggregate || current.aggregate.knownCount === 0 ? <p className={opportunity.empty}>Недостаточно данных</p> : <p className={opportunity.valueNumber}>{current.aggregate.fullScore ?? current.aggregate.range.join("–")} <small>/ 25</small></p>}
              {current.compatibility === "COMPATIBLE" && current.aggregate && <><div className={opportunity.progress} role="progressbar" aria-label="Покрытие VALUE" aria-valuemin={0} aria-valuemax={100} aria-valuenow={current.aggregate.coverage * 100}><span style={{ width: `${current.aggregate.coverage * 100}%` }} /></div>
                <div className={opportunity.coverage}><span>Сумма известных: <strong>{current.aggregate.knownCount > 0 ? current.aggregate.knownSum : "—"}</strong></span><span>Покрытие: <strong>{new Intl.NumberFormat("ru", { style: "percent" }).format(current.aggregate.coverage)}</strong></span></div>
                <div className={opportunity.summaryRows}><span>Известные критерии <strong>{current.aggregate.knownCount} / 5</strong></span></div></>}
              {current.stage && <Badge>{stages[current.stage] ?? current.stage}</Badge>}
            </> : <><p className={opportunity.empty}>Расчёт ещё не запрошен.</p>{!snapshot && <Button disabled={busy} onClick={() => void submit("Calculate", {})}>Рассчитать VALUE</Button>}</>}
          </section>
        </div>
        {!snapshot && <section className={opportunity.panel}><div className={opportunity.sectionHead}><h2>Гипотезы улучшения{hypotheses.data ? ` (${hypotheses.data.hypotheses.length})` : ""}</h2><Link className="button button-primary" href={"/processes/" + id + "/hypotheses"}><Plus size={16} aria-hidden="true" />Открыть / добавить гипотезу</Link></div>
          {hypotheses.error ? <Alert retry={hypotheses.retry}>{hypotheses.error}</Alert> : !hypotheses.data ? <p role="status" className={opportunity.empty}>Загрузка гипотез…</p> : <div className={opportunity.tableScroll}><table className={opportunity.table}>
            <thead><tr><th scope="col">ID</th><th scope="col">Гипотеза улучшения</th><th scope="col">Паттерн</th><th scope="col">Версия</th><th scope="col">Область оценки / результат</th><th scope="col">FEASIBILITY</th><th scope="col">Действие</th></tr></thead>
            <tbody>{hypotheses.data.hypotheses.map(item => { const result = item.scope && item.result?.compatibility === "COMPATIBLE" ? item.result.aggregate : null; return <tr key={item.id}><td className={opportunity.identifier}>{item.id}</td><th scope="row"><strong>{item.title}</strong><p className={opportunity.muted}>{item.description}</p></th><td title="Паттерн не предоставляется текущим API">—</td><td>{item.version}</td>
              <td>{item.scope ? <><span>{item.result ? "Результат получен" : "Расчёт не запрошен"}</span><small className={opportunity.identifier}>Scope: {item.scope.id}</small></> : "Область не задана"}</td>
              <td>{result && result.knownCount > 0 ? `${result.fullScore ?? result.range.join("–")} / 25` : "—"}</td><td><Link className={`button button-secondary ${opportunity.outline}`} href={"/processes/" + id + "/hypotheses/" + item.id}>Открыть оценку</Link></td></tr>; })}
              {!hypotheses.data.hypotheses.length && <tr><td colSpan={7}>Гипотез пока нет. Добавьте вариант улучшения в рабочем пространстве гипотез.</td></tr>}</tbody>
          </table></div>}
        </section>}
        <section className={opportunity.panel}><h2>Качество исходных данных · {view.process.dataQualityIssues.length}</h2>
          {view.process.dataQualityIssues.length ? <ul className={opportunity.issues}>{view.process.dataQualityIssues.map(issue => <li key={issue.id}>{issue.message}{" "}
            {issue.sourceReferenceIds[0] && <Button variant="quiet" onClick={() => setSource(issue.sourceReferenceIds[0])}>Источник</Button>}</li>)}</ul> : <p>Замечаний нет.</p>}</section>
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
        <h3>История скрининга</h3>
        <ul>{view.screeningHistory.map((item, index) => <li key={item.id}>
          {index === 0 ? "Из реестра" : "Уточнение владельца"} · V1: {item.v1 ?? "—"} · V2: {item.v2 ?? "—"}
          {index === 0 && item.inputs && <p>{screeningFields.annual_instances}: {item.inputs.annual_instances.value ?? "—"}
            {" · "}{screeningFields.hours_per_instance}: {item.inputs.hours_per_instance.value ?? "—"}</p>}
          {item.correction && <p>{screeningFields[item.correction.field]}: {item.correction.value} · {item.correction.evidence}
            {" · "}{item.correction.declaration.owner} · {item.correction.declaration.authority}
            {" · "}{new Date(item.correction.timestamp).toLocaleString("ru", { timeZone: "Europe/Moscow" })}</p>}
        </li>)}</ul>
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
    </div>
  </PreviewFrame>;
}
