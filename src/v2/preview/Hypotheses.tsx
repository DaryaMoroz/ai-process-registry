"use client";

import { PreviewLink as Link } from "./navigation";
import { ChevronRight, ExternalLink, Plus, Search, Workflow } from "lucide-react";
import { useState, type FormEvent } from "react";
import { SourceDrawer } from "@/features/source/SourceDrawer";
import { errorMessage } from "@/shared/api";
import { Alert, Badge, Button, Card, Drawer, Skeleton } from "@/shared/ui";
import { feasibilityNames, type FeasibilityFact, type FeasibilityInput, type FeasibilityResult, type HypothesisAssessment, type HypothesisGeneration, type HypothesisWorkspace, type Scope } from "./contract";
import { request, useRead, ValuePrimary } from "./Preview";
import styles from "./preview.module.css";
import { PreviewFrame } from "./PreviewFrame";
import op from "./opportunity-preview.module.css";
import hyp from "./hypotheses-preview.module.css";
import assess from "./assessment-preview.module.css";

const listHref = (id: string) => "/processes/" + id + "/hypotheses";
const scopeLabels = {
  includedActions: "Включённые действия", excludedActions: "Исключённые действия", includedStages: "Включённые этапы",
  excludedStages: "Исключённые этапы", includedCases: "Включённые случаи", excludedCases: "Исключённые случаи",
  systems: "Системы", organizations: "Организации",
} as const;
const reasonLabels: Record<string, string> = {
  UNCONFIRMED_INPUT: "Требуется подтверждение", INVALID_INPUT: "Некорректный вход",
  INELIGIBLE_EVIDENCE: "Свидетельство не допущено", INSUFFICIENT_EVIDENCE: "Недостаточно свидетельств",
  MISSING_REQUIRED_INPUT: "Не хватает обязательного входа", UNRESOLVED_SCORING_CONFLICT: "Конфликт значений",
  CONTEXT_MISMATCH: "Другое окружение оценки", CONTEXT_UNDEFINED: "Контекст не определён",
};
const blockerLabels: Record<string, string> = {
  EFFECT_NOT_MEASURABLE: "Эффект нельзя измерить", CRITICAL_DATA_UNAVAILABLE: "Критичные данные недоступны",
  CRITICAL_INTEGRATION_UNAVAILABLE: "Критичная интеграция недоступна", NO_TECHNICALLY_VIABLE_APPROACH: "Нет технически жизнеспособного подхода",
  MANDATORY_CONSTRAINT_PROHIBITS_CHANGE: "Обязательное ограничение запрещает изменение",
};
const evidenceStages: Record<string, string> = {
  PRE_SCORE: "Предварительная оценка", INTERVIEW_SCORE: "Оценка с дополненными данными", VERIFIED_SCORE: "Проверенная оценка движка",
};
const blockerStatus: Record<string, string> = { CONFIRMED: "Подтверждено", CONFIRMED_ABSENT: "Подтверждено отсутствие", UNKNOWN: "Требует проверки" };
const criterionLabel = (id: string) => feasibilityNames[id as keyof typeof feasibilityNames];
const inputLabel = (pointer: string) => pointer.split("/").at(-1);
const values = (form: HTMLFormElement) => Object.fromEntries(new FormData(form));

type HypothesisRow = HypothesisWorkspace["hypotheses"][number];

function assessmentAvailability(item: HypothesisRow) {
  if (!item.scope) return "no-scope";
  if (!item.result) return "no-result";
  return "saved";
}
const availabilityLabels: Record<string, string> = {
  "no-scope": "Границы не заданы", "no-result": "Нет расчёта", saved: "Расчёт сохранён",
};

function SavedScore({ result, scope }: { result: HypothesisRow["result"] | HypothesisWorkspace["opportunity"]["value"]; scope?: HypothesisRow["scope"] }) {
  const aggregate = result?.compatibility === "COMPATIBLE" ? result.aggregate : null;
  return <><strong className={hyp.score}>{aggregate?.knownCount ? aggregate.fullScore ?? aggregate.range.join("–") : "—"} <small>/ 25</small></strong>
    <small className={hyp.subtle}>{!result ? "Расчёт отсутствует" : result.compatibility !== "COMPATIBLE" ? "Агрегирование недоступно" : aggregate?.knownCount ? "Сохранённый результат" : "Недостаточно данных"}</small>
    {scope && <small className={hyp.identifier} title={scope.id}>Scope: {scope.id}</small>}</>;
}

function Coverage({ value }: { value: number | null | undefined }) {
  if (value == null) return <span className={hyp.subtle}>—</span>;
  const percent = new Intl.NumberFormat("ru", { style: "percent", maximumFractionDigits: 1 }).format(value);
  return <div className={hyp.coverage}><span>{percent}</span><div className={hyp.track} role="progressbar" aria-label="Покрытие оценки" aria-valuemin={0} aria-valuemax={100} aria-valuenow={value * 100}><span style={{ width: `${Math.max(0, Math.min(1, value)) * 100}%` }} /></div></div>;
}

export function PreviewHypotheses({ processId }: { processId: string }) {
  const read = useRead(() => request<HypothesisWorkspace>("ReadHypotheses", { processId }), processId);
  const [latest, setLatest] = useState<HypothesisWorkspace>();
  const [creating, setCreating] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const [generated, setGenerated] = useState<HypothesisGeneration>();
  const [source, setSource] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [availability, setAvailability] = useState("all");
  const [version, setVersion] = useState("all");
  const view = latest ?? read.data;
  const opportunity = view?.opportunity;
  const registry = opportunity?.process.sourceRegistry;
  const processHref = "/processes/" + encodeURIComponent(processId);
  const queueHref = registry ? "/processes?registryVersion=" + encodeURIComponent(registry.registryVersionId) : "/processes";
  const versions = [...new Set(view?.hypotheses.map(item => item.version) ?? [])];
  const query = search.trim().toLocaleLowerCase("ru");
  const rows = view?.hypotheses.filter(item => (availability === "all" || assessmentAvailability(item) === availability)
    && (version === "all" || item.version === version)
    && [item.title, item.description, item.id].join(" ").toLocaleLowerCase("ru").includes(query)) ?? [];
  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setBusy(true); setError(undefined);
    try {
      setLatest(await request("CreateHypothesis", { processId, ...values(event.currentTarget) }));
      setCreating(false); setSearch(""); setAvailability("all"); setVersion("all");
    } catch (failure) { setError(errorMessage(failure)); }
    finally { setBusy(false); }
  }
  async function generate() {
    if (busy) return;
    setBusy(true); setError(undefined); setGenerated(undefined);
    try { setGenerated(await request<HypothesisGeneration>("GenerateHypotheses", { processId })); }
    catch (failure) { setError(errorMessage(failure)); }
    finally { setBusy(false); }
  }
  return <PreviewFrame active="processes" processesHref={queueHref} context={{ process: processId }} hypothesesActive>
    <div className={hyp.page}>
      <div className={op.context}><nav aria-label="Путь"><Link href={queueHref}>Процессы</Link><ChevronRight size={13} aria-hidden="true" />
        <Link href={processHref}>{opportunity?.process.processName ?? "Процесс"}</Link><ChevronRight size={13} aria-hidden="true" /><span aria-current="page">Гипотезы</span></nav></div>
      <header className={hyp.heading}><h1>Гипотезы улучшения</h1><p className={hyp.subtle}>Рабочее пространство: варианты улучшения процесса и их оценка реализуемости (FEASIBILITY).</p></header>
      {read.error ? <Alert retry={read.retry}>{read.error}</Alert> : !view || !opportunity || !registry ? <Skeleton /> : <>
        <section className={hyp.contextCard} aria-label="Контекст процесса">
          <div className={hyp.process}><span className={hyp.processIcon}><Workflow size={26} aria-hidden="true" /></span><div><h2>{opportunity.process.processName}</h2>
            <p className={hyp.subtle}>ID: {registry.officialProcessCode ?? opportunity.process.processId}</p><p className={hyp.subtle}>Владелец: {opportunity.owner ?? "Не указан"}</p></div></div>
          <div className={hyp.contextValue}><h3>VALUE (процесс)</h3><SavedScore result={opportunity.value} />
            <Coverage value={opportunity.value?.compatibility === "COMPATIBLE" ? opportunity.value.aggregate?.coverage : null} /></div>
          <div className={hyp.contextStage}><h3>Стадия оценки</h3><span className={hyp.status} data-tone="blue">{opportunity.value?.stage ? evidenceStages[opportunity.value.stage] ?? opportunity.value.stage : "Не указана"}</span></div>
          <div className={hyp.signals}><h3>Сигналы возможностей</h3><p className={hyp.subtle}>Не предоставляются текущим API.</p></div>
          <div className={hyp.contextActions}><Link className={`button button-secondary ${op.outline}`} href={processHref}>Открыть карточку процесса <ExternalLink size={14} aria-hidden="true" /></Link>
            <Button variant="secondary" disabled title="Интервью пока недоступно в Preview">К интервью</Button></div>
        </section>
        <nav className={op.tabs} aria-label="Разделы гипотез"><button type="button" aria-pressed="true">Гипотезы ({view.hypotheses.length})</button>
          <span aria-disabled="true" title="Сравнение оценок пока недоступно в API">Оценка и сравнение</span><span aria-disabled="true" title="Общая история гипотез пока недоступна в API">История изменений</span></nav>
        <section className={hyp.list} aria-label="Список гипотез">
          <div className={hyp.toolbar}><Button aria-label="Создать гипотезу" onClick={() => { setError(undefined); setGenerated(undefined); setCreating(true); }}><Plus size={16} aria-hidden="true" />Добавить гипотезу</Button>
            <select aria-label="Состояние расчёта" value={availability} onChange={event => setAvailability(event.target.value)}><option value="all">Все состояния</option>{Object.entries(availabilityLabels).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select>
            <select aria-label="Паттерн" disabled title="Источник паттерна не предоставляется API"><option>Все паттерны</option></select>
            <select aria-label="Версия" value={version} onChange={event => setVersion(event.target.value)}><option value="all">Все версии</option>{versions.map(id => <option key={id} value={id}>{id.slice(0, 8)}</option>)}</select>
            <label className={hyp.search}><Search size={16} aria-hidden="true" /><input type="search" aria-label="Поиск гипотез" placeholder="Поиск по названию или ID…" value={search} onChange={event => setSearch(event.target.value)} /></label></div>
          <div className={op.tableScroll}><table className={hyp.table}><thead><tr><th scope="col">ID</th><th scope="col">Гипотеза улучшения</th><th scope="col">Pattern (источник)</th><th scope="col">Версия</th><th scope="col">Статус оценки</th><th scope="col">Coverage</th><th scope="col">FEASIBILITY (предпросмотр)</th><th scope="col">Действия</th></tr></thead>
            <tbody>{rows.map(item => { const state = assessmentAvailability(item); const result = item.scope ? item.result : null;
              const aggregate = result?.compatibility === "COMPATIBLE" ? result.aggregate : null;
              return <tr key={item.id}><td><span className={hyp.id} title={item.id}>{item.id.slice(0, 8)}</span></td>
                <th scope="row"><strong>{item.title}</strong><p className={hyp.subtle}>{item.description}</p></th><td className={hyp.subtle}>Не указан</td>
                <td><span className={hyp.id} title={item.version}>{item.version.slice(0, 8)}</span></td>
                <td><span className={hyp.status} data-tone={state === "saved" ? "blue" : "neutral"}>{availabilityLabels[state]}</span>
                  {result?.blockers.some(blocker => blocker.status === "CONFIRMED") && <small className={hyp.blocker}>Blocker в сохранённой оценке</small>}</td>
                <td><Coverage value={aggregate?.coverage} /></td><td><SavedScore result={result} scope={item.scope} /></td>
                <td><Link aria-label="Открыть оценку" className={`button ${state === "no-scope" ? "button-primary" : "button-secondary " + op.outline}`} href={listHref(processId) + "/" + encodeURIComponent(item.id)}>{state === "no-scope" ? "Оценить" : state === "no-result" ? "Продолжить" : "Открыть оценку"}</Link></td></tr>;
            })}{rows.length === 0 && <tr><td colSpan={8} className={hyp.empty}>{view.hypotheses.length ? "Нет гипотез по выбранным фильтрам." : "Гипотез пока нет. Добавьте вариант улучшения."}</td></tr>}</tbody>
          </table></div><footer className={hyp.footer}><span>Показано {rows.length} из {view.hypotheses.length}</span><span>Результаты сохранённых расчётов. Актуальность проверяется в карточке оценки.</span></footer>
        </section>
      </>}
    </div>
    {source && <SourceDrawer key={source} sourceReferenceId={source} onClose={() => setSource(null)} />}
    {creating && !source && <Drawer title="Создать гипотезу" onClose={() => { if (!busy) setCreating(false); }}>
      {error && <Alert>{error}</Alert>}
      <Button variant="secondary" onClick={generate} disabled={busy}>Сформировать варианты</Button>
      {busy && <p role="status">Выполняется запрос…</p>}
      {generated?.status === "NO_APPROVED_PATTERNS" && <p role="status">Для генерации пока нет допущенных паттернов.</p>}
      {generated?.status === "NO_MATCH" && <p role="status">Для данных этого процесса подходящих вариантов не найдено.</p>}
      {!!generated?.guidance?.length && <ul>{generated.guidance.map(tip => <li key={tip}>{tip}</li>)}</ul>}
      {generated?.status === "GENERATED" && <section aria-label="Предложенные гипотезы">
        <h3>Кандидаты для проверки (L0)</h3>
        {generated.selection === "LOCAL" && <p role="status">Подобран локально. {generated.providerMessage}</p>}
        {generated.hypotheses.map(item => <article key={item.knowledge.patternId}>
          <h4>{item.title}</h4>
          <dl>
            <dt>Возможная проблема</dt><dd>{item.problem}</dd>
            <dt>Предлагаемое улучшение</dt><dd>{item.improvement}</dd>
            <dt>Обоснование</dt><dd>Условие применимости: {item.rationale}</dd>
            <dt>Факт из реестра</dt><dd>{item.evidence.label}: «{item.evidence.value}» ({registry?.fileName}, {registry?.sheetName}, строка {registry?.rowNumber})
              {item.evidence.sourceReferenceIds.map((id, index) => <Button key={id} variant="quiet" onClick={() => setSource(id)}>
                Ячейка Excel{item.evidence.sourceReferenceIds.length > 1 ? " " + (index + 1) : ""}
              </Button>)}</dd>
            <dt>Потенциальный эффект</dt><dd>{item.potentialEffect} Эффект требует проверки на данных процесса.</dd>
            <dt>Источник знания</dt><dd>{item.knowledge.patternId} · {item.knowledge.catalog}</dd>
            <dt>Недостающие данные</dt><dd><ul>{item.missingData.map((data, index) => <li key={index}>{data}</li>)}</ul></dd>
          </dl>
        </article>)}
      </section>}
      <form className={styles.form} onSubmit={create}><label>Название<input name="title" maxLength={200} required /></label>
        <label>Описание<textarea name="description" maxLength={2500} required /></label>
        <Button type="submit" disabled={busy}>Сохранить гипотезу</Button></form>
    </Drawer>}
  </PreviewFrame>;
}

function ScopeForm({ scope, onSave, busy }: { scope: Scope | null; onSave: (data: Record<string, unknown>) => void; busy: boolean }) {
  return <form className={styles.form} onSubmit={event => { event.preventDefault(); onSave(values(event.currentTarget)); }}>
    <label>Целевое изменение<textarea name="target" defaultValue={scope?.target} maxLength={1000} required /></label>
    <div className={styles.fields}>
      <label>Начало периода<input type="date" name="from" defaultValue={scope?.from} required /></label>
      <label>Конец периода<input type="date" name="through" defaultValue={scope?.through} required /></label>
      <label>Совокупность<input name="population" defaultValue={scope?.population} maxLength={200} required /></label>
      <label>Единица случая<input name="caseUnit" defaultValue={scope?.caseUnit} maxLength={200} required /></label>
    </div>
    <p>Укажите по одному элементу на строку.</p>
    <div className={styles.fields}>{Object.entries(scopeLabels).map(([key, label]) => <label key={key}>{label}
      <textarea name={key} rows={2} defaultValue={scope?.[key as keyof typeof scopeLabels].join("\n")} maxLength={2500} required={key.startsWith("included")} /></label>)}</div>
    <Button type="submit" disabled={busy}>Сохранить границы</Button>
  </form>;
}

function FactForm({ inputs, busy, onSave }: { inputs: FeasibilityInput[]; busy: boolean; onSave: (data: Record<string, unknown>) => Promise<boolean> }) {
  const [criterion, setCriterion] = useState("F1");
  const available = inputs.filter(item => item.descriptor.startsWith("#/criteria/" + criterion + "/"));
  const [selection, setSelection] = useState("");
  const selected = available.find(item => item.descriptor === selection) ?? available[0];
  const [error, setError] = useState<string>();
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget, input = values(form);
    setError(undefined);
    const raw = String(input.value);
    let value: unknown = raw;
    try {
      if (selected.structured) value = JSON.parse(raw);
      else if (!selected.options) value = raw === "true";
    } catch { setError("Проверьте синтаксис JSON."); return; }
    if (await onSave({ descriptor: selected.descriptor, source: input.source, value })) form.reset();
  }
  if (!selected) return null;
  return <form className={styles.form} onSubmit={save}>
    {error && <Alert>{error}</Alert>}
    <div className={styles.fields}><label>Критерий FEASIBILITY<select value={criterion} onChange={event => { setCriterion(event.target.value); setSelection(""); }}>
      {Object.entries(feasibilityNames).map(([key, name]) => <option key={key} value={key}>{key} · {name}</option>)}</select></label>
      <label>Вход критерия<select value={selected.descriptor} onChange={event => setSelection(event.target.value)}>
        {available.map(item => <option key={item.descriptor} value={item.descriptor}>{item.label}</option>)}</select></label></div>
    {selected.structured ? <label>Структурированное значение (JSON)<textarea key={selected.descriptor} name="value" rows={6} maxLength={200000} required /></label> :
      <label>Значение<select aria-label="Значение" key={selected.descriptor} name="value" defaultValue="" required><option value="" disabled>Выберите значение</option>
        {selected.options ? selected.options.map(item => <option key={item}>{item}</option>) : <><option value="true">Да</option><option value="false">Нет</option></>}</select></label>}
    {selected.structured && <details><summary>Формат структурированных сведений</summary>
      <p>Введите объект по схеме критерия. Для вложенной записи с подтверждением используйте <code>$qualified</code> с полями <code>kind</code>, <code>id</code>, <code>domain</code> и <code>value</code>. Для каждой области добавьте своё подтверждение.</p>
      <p>Для ссылки на текущий контекст используйте <code>{'{"$context":"scope"}'}</code>. Доступны также hypothesis, assessment, evidence, period, population и case_unit.</p>
    </details>}
    <label>Источник и подтверждающий фрагмент<textarea name="source" rows={2} maxLength={2500} required /></label>
    <Button type="submit" disabled={busy}>Сохранить кандидата</Button>
  </form>;
}

export function ConfirmationForm({ fact, descriptor, busy, confirm }: { fact: FeasibilityFact; descriptor: FeasibilityInput; busy: boolean;
  confirm: (declaration: Record<string, unknown>) => void }) {
  const used = [fact.confirmation, ...(fact.additionalConfirmations ?? [])].map(item => item?.domain);
  const domains = Object.keys(descriptor.roles).filter(item => !used.includes(item));
  const [domain, setDomain] = useState(domains.length === 1 ? domains[0] : "");
  return <form className={styles.form} onSubmit={event => { event.preventDefault(); confirm({ ...values(event.currentTarget), accepted: true }); }}>
    <p><strong>{descriptor.label}</strong> · {fact.source}</p>
    <pre className={styles.json}>{JSON.stringify(fact.value, null, 2)}</pre>
    <div className={styles.fields}>
      <label>Подтверждающий<input name="actor" maxLength={300} required /></label>
      <label>Кто предоставил полномочия<input name="issuer" maxLength={300} required /></label>
      <label>Область полномочий<select name="domain" value={domain} onChange={event => setDomain(event.target.value)} required><option value="" disabled>Выберите область</option>
        {domains.map(item => <option key={item}>{item}</option>)}</select></label>
      <label>Роль<select aria-label="Роль" key={domain} name="role" defaultValue="" required><option value="" disabled>Выберите роль</option>
        {descriptor.roles[domain]?.map(item => <option key={item}>{item}</option>)}</select></label>
    </div>
    <label>Основание полномочий<textarea name="authority" maxLength={1500} required /></label>
    <label className={styles.check}><input type="checkbox" required />Подтверждаю значение, применимость к указанным границам и основание полномочий.</label>
    <Button type="submit" disabled={busy}>Подтвердить значение</Button>
  </form>;
}

function ScopeSummary({ scope, canEdit, busy, edit }: { scope: Scope | null; canEdit: boolean; busy: boolean; edit: () => void }) {
  const groups = scope ? [
    { title: "Включено в оценку", tone: "included", entries: [[scopeLabels.includedActions, scope.includedActions], [scopeLabels.includedStages, scope.includedStages], [scopeLabels.includedCases, scope.includedCases]] as const },
    { title: "Исключено из оценки", tone: "excluded", entries: [[scopeLabels.excludedActions, scope.excludedActions], [scopeLabels.excludedStages, scope.excludedStages], [scopeLabels.excludedCases, scope.excludedCases]] as const },
  ] : [];
  return <section className={op.panel} aria-label="Границы оценки">
    <h2>Assessment Scope (область оценки)</h2>
    {!scope ? <p className={op.empty}>Оценка реализуемости ещё не создана.</p> : <>
      <div className={assess.scopeGrid}>{groups.map(group => <section key={group.tone} className={assess.scopeGroup} data-tone={group.tone}>
        <h3>{group.title}</h3><div className={assess.scopeEntries}>{group.entries.map(([label, entries]) => <div key={label}>
          <strong>{label}</strong>{entries.length ? <ul>{entries.map((entry, index) => <li key={index}>{entry}</li>)}</ul> : <p>Нет указанных элементов</p>}
        </div>)}</div>
      </section>)}</div>
      <p className={assess.target}><strong>Целевое изменение:</strong> {scope.target}</p>
      <details className={assess.details}><summary>Показать детали scope</summary><dl className={assess.metadata}>
        <div><dt>Период</dt><dd>{scope.from} — {scope.through}</dd></div>
        <div><dt>Совокупность</dt><dd>{scope.population}</dd></div><div><dt>Единица случая</dt><dd>{scope.caseUnit}</dd></div>
        <div><dt>Системы</dt><dd>{scope.systems.join(", ") || "—"}</dd></div><div><dt>Организации</dt><dd>{scope.organizations.join(", ") || "—"}</dd></div>
        <div><dt>ID границ</dt><dd><code>{scope.id}</code></dd></div>
      </dl></details>
    </>}
    {canEdit && <div className={assess.inlineActions}><Button variant="secondary" disabled={busy} onClick={edit}>{scope ? "Изменить границы" : "Задать границы"}</Button></div>}
  </section>;
}

function FeasibilitySummary({ result, stale, historical }: { result: FeasibilityResult | null; stale: boolean; historical: boolean }) {
  const aggregate = result?.compatibility === "COMPATIBLE" ? result.aggregate : null;
  const score = aggregate?.knownCount ? aggregate.fullScore ?? aggregate.range.join("–") : "—";
  return <section className={`${op.panel} ${assess.summary}`}>
    <h2>FEASIBILITY · F1–F5</h2><p className={op.muted}>Реализуемость гипотезы</p>
    <p className={op.valueNumber}>{score} <small>/ 25</small></p>
    {result?.compatibility && result.compatibility !== "COMPATIBLE" ? <p>Агрегирование недоступно · {result.compatibility}</p> : !result ? <p>Расчёт ещё не выполнен.</p> : !aggregate?.knownCount ? <p>Недостаточно данных для оценки.</p> : null}
    {aggregate && <><div className={op.coverage}><span>Покрытие: <strong>{new Intl.NumberFormat("ru", { style: "percent" }).format(aggregate.coverage)}</strong></span><span>{aggregate.knownCount} / 5</span></div>
      <div className={assess.progress} role="progressbar" aria-label="Покрытие FEASIBILITY" aria-valuemin={0} aria-valuemax={100} aria-valuenow={aggregate.coverage * 100}><span style={{ width: `${Math.max(0, Math.min(1, aggregate.coverage)) * 100}%` }} /></div>
      <p className={op.muted}>Сумма известных: {aggregate.knownSum} · Неизвестных критериев: {5 - aggregate.knownCount}</p></>}
    <p className={assess.state} data-tone={stale ? "warning" : "neutral"}>{historical ? "Исторический результат" : stale ? "Требуется пересчёт" : result ? "Сохранённый расчёт" : "Не рассчитана"}</p>
    {result?.stage && <p className={op.muted}>{evidenceStages[result.stage] ?? result.stage}</p>}
  </section>;
}

function FeasibilityCriteria({ result }: { result: FeasibilityResult }) {
  return <section className={op.panel}><h2>Критерии FEASIBILITY</h2><div className={op.tableScroll}><table className={`${op.table} ${assess.criteria}`}>
    <thead><tr><th scope="col">Критерий</th><th scope="col">Результат</th><th scope="col">Состояние фактов и пояснение</th><th scope="col">Доказательства</th></tr></thead>
    <tbody>{result.criteria.map(item => {
      const state = item.conflict ? "conflict" : item.score === null ? "missing" : "calculated";
      const label = item.conflict ? "Конфликт" : item.score === null ? "Недостаточно данных" : item.confirmedAbsence ? "Подтверждено отсутствие требования" : "Рассчитан";
      return <tr key={item.id}><th scope="row"><span className={op.key}>{item.id}</span> · {criterionLabel(item.id)}</th>
        <td><span className={op.scoreCell} data-known={item.score !== null}>{item.score === null ? "—" : `${item.score} / 5`}</span></td>
        <td><span className={op.criterionState} data-state={state}>{label}</span>
          {item.reasons.map(reason => <p key={reason} className={op.muted}>{reasonLabels[reason] ?? reason}</p>)}
          {item.missing.length > 0 && <p className={op.muted}>Требуются данные: {item.missing.map(inputLabel).join(", ")}</p>}
        </td><td><details className={assess.details}><summary>Доказательства ({item.evidence.length})</summary>
          <p>Правило <code>{item.rule}</code></p>{item.evidence.length ? item.evidence.map((source, index) => <p key={index}>{source}</p>) : <p>Доказательства не предоставлены в результате.</p>}
          {!!item.cells?.length && <p>Ссылки на ячейки: {item.cells.join(", ")}</p>}
        </details></td></tr>;
    })}</tbody></table></div></section>;
}

function FeasibilityAttention({ result }: { result: FeasibilityResult | null }) {
  const blockers = result?.blockers ?? [];
  const risks = result?.risks ?? [];
  return <>
    <section className={`${op.panel} ${assess.blockers}`} data-confirmed={blockers.some(item => item.status === "CONFIRMED")}>
      <h2>Blocker <small>(независимо от оценки)</small></h2>
      {!result ? <p className={op.muted}>Расчёт ещё не выполнен.</p> : !blockers.length ? <p className={op.muted}>Движок не выявил препятствий на доступных данных.</p> : blockers.map((item, index) => <details key={index} className={assess.blockerItem} data-status={item.status}>
        <summary><strong>{blockerLabels[item.type] ?? item.type}</strong><span>{blockerStatus[item.status] ?? item.status}</span></summary><p>Владелец: {item.owner}</p><p>Тип: {item.type}</p>
      </details>)}
    </section>
    <section className={op.panel}><h2>Риски{result ? ` (${risks.length})` : ""}</h2>
      {!result ? <p className={op.muted}>Расчёт ещё не выполнен.</p> : !risks.length ? <p className={op.muted}>Риски не выявлены на доступных данных.</p> : risks.map((item, index) => <details key={index} className={assess.riskItem}>
        <summary>{item.potential_constraint}</summary><p>{item.grounds}</p><p className={op.muted}>{item.type}</p></details>)}
    </section>
  </>;
}

export function PreviewAssessment({ processId, hypothesisId, version, scope, snapshot, initialTab }: {
  processId: string; hypothesisId: string; version?: string; scope?: string; snapshot?: string; initialTab?: string;
}) {
  const href = listHref(processId) + "/" + hypothesisId;
  const read = useRead(() => request<HypothesisAssessment>("ReadHypothesis", { processId, hypothesisId, version, scope, snapshot }),
    [processId, hypothesisId, version, scope, snapshot].join("/"));
  const [latest, setLatest] = useState<HypothesisAssessment>();
  const [tab, setTab] = useState(initialTab ?? "assessment");
  const [panel, setPanel] = useState<"scope" | FeasibilityFact>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const view = latest ?? read.data;
  const hypothesis = view?.hypothesis;
  async function submit(operation: string, data: Record<string, unknown>) {
    if (!view || busy || view.historical) return false;
    setBusy(true); setError(undefined);
    try {
      const updated = await request<HypothesisAssessment>(operation, { processId, hypothesisId, version: hypothesis?.version, expectedRevision: view.revision, ...data });
      setLatest(updated);
      if (operation === "DefineScope" && updated.hypothesis.scope) {
        const url = new URL(window.location.href);
        url.searchParams.set("scope", updated.hypothesis.scope.id);
        window.history.replaceState(null, "", url);
      }
      setPanel(undefined);
      return true;
    } catch (failure) { setError(errorMessage(failure)); return false; }
    finally { setBusy(false); }
  }
  function open(next: "scope" | FeasibilityFact) { setError(undefined); setPanel(next); }
  const registryId = view?.opportunity.process.sourceRegistry.registryVersionId;
  const queueHref = "/processes" + (registryId ? "?registryVersion=" + encodeURIComponent(registryId) : "");
  const canEditScope = !!view && !view.historical && (!hypothesis?.scope || !!hypothesis.result);
  const result = hypothesis?.result ?? null;
  const unavailable = "Операция пока недоступна в текущем Preview.";
  return <PreviewFrame active="processes" processesHref={queueHref} hypothesesActive context={{ process: processId, hypothesis: hypothesisId,
    version: hypothesis?.version ?? version, scope: hypothesis ? hypothesis.scope?.id ?? null : scope, snapshot: snapshot ?? null }}>
    <div className={`${op.page} ${assess.page}`}>
      <div className={op.context}><nav aria-label="Иерархия оценки"><Link href={queueHref}>Процессы</Link><ChevronRight size={13} aria-hidden="true" />
        <Link href={"/processes/" + processId}>{view?.opportunity.process.processName ?? "Процесс"}</Link><ChevronRight size={13} aria-hidden="true" />
        <Link href={listHref(processId)}>Гипотезы</Link><ChevronRight size={13} aria-hidden="true" /><span aria-current="page">Оценка гипотезы</span></nav></div>
      {read.error ? <Alert retry={read.retry}>{read.error}</Alert> : !view || !hypothesis ? <Skeleton /> : <>
        <header className={assess.header}><div className={assess.identity}><h1>{hypothesis.title}</h1><p className={assess.description}>{hypothesis.description}</p>
          <div className={assess.identityMeta}><Badge tone={view.historical ? "warning" : "info"}>{view.historical ? "Исторический снимок" : "Оценка гипотезы"}</Badge>
            <span>ID: <code>{hypothesis.id}</code></span><span>Паттерн: не указан</span><span>Версия: <code>{hypothesis.version}</code></span>
            {result && <span>Расчёт: {new Date(result.assessmentTime).toLocaleString("ru", { timeZone: "Europe/Moscow" })}</span>}</div></div>
          <div className={assess.headerActions}><Button disabled title={unavailable}>Провести интервью</Button>
            <Button variant="secondary" disabled={busy || view.historical || !hypothesis.scope} onClick={() => setTab("data")}>Подтвердить факты</Button></div></header>
        {view.historical && <div className={op.historyNotice}><span>Просмотр сохранённого снимка. Изменение данных недоступно.</span><Link href={href + "?scope=&snapshot="}>К текущей оценке</Link></div>}
        {view.stale && <Alert tone="info">Данные изменились после расчёта. Пересчитайте FEASIBILITY.</Alert>}
        {busy && <Alert tone="info">Операция выполняется…</Alert>}
        {error && !panel && <Alert>{error} <Button variant="quiet" onClick={() => { setLatest(undefined); setError(undefined); read.retry(); }}>Обновить</Button></Alert>}
        <div className={assess.columns}><div className={assess.main}>
          <div className={assess.topGrid}><ScopeSummary scope={hypothesis.scope} canEdit={canEditScope} busy={busy} edit={() => open("scope")} />
            <FeasibilitySummary result={result} stale={view.stale} historical={view.historical} /></div>
          <div className={`${op.tabs} ${assess.tabs}`} role="group" aria-label="Разделы оценки">
            <button type="button" aria-label="Оценка" aria-pressed={tab === "assessment"} onClick={() => setTab("assessment")}>Критерии реализуемости (F1–F5)</button>
            <button type="button" aria-label="Данные F1–F5" aria-pressed={tab === "data"} onClick={() => setTab("data")}>Факты и источники ({view.facts.length})</button>
            <span aria-disabled="true" title={unavailable}>Вопросы</span>
            <button type="button" aria-label="История" aria-pressed={tab === "history"} onClick={() => setTab("history")}>История оценки</button>
          </div>
          {tab === "assessment" && <>
            {result ? <FeasibilityCriteria result={result} /> : <section className={op.panel}><h2>Критерии реализуемости</h2><p className={op.empty}>{hypothesis.scope ? "Рассчитайте FEASIBILITY, чтобы получить результаты F1–F5." : "Сначала задайте границы оценки."}</p></section>}
            {hypothesis.scope && !view.historical && <div className={assess.inlineActions}><Button variant="secondary" disabled={busy} onClick={() => setTab("data")}>Дополнить данные F1–F5</Button>
              <Button disabled={busy} onClick={() => void submit("CalculateFeasibility", {})}>{result ? "Пересчитать FEASIBILITY" : "Рассчитать FEASIBILITY"}</Button></div>}
            {result && <section className={op.panel}><h2>Краткое обоснование оценки</h2><p>Расчёт основан на данных выбранных границ и сохранённых правилах движка.</p>
              <details className={assess.details}><summary>Развернуть сведения о расчёте</summary><p>Состояние совместимости: {result.compatibility}</p><p>Движок: <code>{result.engineVersion}</code></p><p>Конфигурация: <code>{result.configHash}</code></p><p>Хеш результата: <code>{result.resultHash}</code></p><p>Обоснования отдельных критериев и отсутствующие входы доступны в таблице.</p></details></section>}
          </>}
      {tab === "data" && <Card><h2>Данные F1–F5</h2>{!hypothesis.scope ? <p>Сначала задайте границы оценки.</p> : <>
        {!view.historical && <FactForm key={hypothesis.scope.id} inputs={view.inputs} busy={busy} onSave={fact => submit("AddFeasibilityFact", { fact })} />}
        {view.facts.length ? <ul className={styles.manual}>{view.facts.map(item => <li key={item.id}>
          <strong>{inputLabel(item.descriptor)}</strong>{" "}<Badge>{item.confirmation ? "Подтверждено в Preview" : "Кандидат"}</Badge>
          <p>{item.source}</p>{[item.confirmation, ...(item.additionalConfirmations ?? [])].map(declaration => declaration &&
            <p key={declaration.domain}>{declaration.actor} · {declaration.role}</p>)}
          <details><summary>Значение</summary><pre className={styles.json}>{JSON.stringify(item.value, null, 2)}</pre></details>
          {!view.historical && (!item.confirmation || view.inputs.some(input => input.descriptor === item.descriptor && input.structured
            && Object.keys(input.roles).length > 1 + (item.additionalConfirmations?.length ?? 0))) &&
            <Button variant="secondary" onClick={() => open(item)}>{item.confirmation ? "Добавить подтверждение" : "Подтвердить"}</Button>}
        </li>)}</ul> : <p>Данных пока нет.</p>}</>}</Card>}
      {tab === "history" && <Card><h2>История FEASIBILITY</h2>{view.history.length ? <ul className={styles.history}>
        {[...view.history].reverse().map(item => <li key={item.id}><Link href={href + "?version=" + hypothesis.version + "&scope=" + item.scopeId + "&snapshot=" + item.id}>
          {new Date(item.assessmentTime).toLocaleString("ru", { timeZone: "Europe/Moscow" })} · {item.id.slice(0, 8)}</Link></li>)}</ul> : <p>Снимков пока нет.</p>}
        {hypothesis.result && <p>Движок <code>{hypothesis.result.engineVersion}</code> · Хеш результата <code>{hypothesis.result.resultHash}</code></p>}</Card>}
        </div><aside className={assess.rail} aria-label="Риски, действия и связанные данные">
          <FeasibilityAttention result={result} />
          <section className={op.panel}><h2>Действия</h2><div className={assess.actionStack}>
            <Button disabled title={unavailable}>Провести интервью</Button>
            <Button variant="secondary" disabled={busy || view.historical || !hypothesis.scope} onClick={() => setTab("data")}>Перейти к подтверждению фактов</Button>
            <Button variant="secondary" disabled={!canEditScope || busy} title={!canEditScope ? "Историческая оценка или текущие границы ещё не рассчитаны" : undefined} onClick={() => open("scope")}>Уточнить scope</Button>
            <Button variant="secondary" disabled title={unavailable}>Добавить комментарий</Button>
          </div></section>
          <section className={`${op.panel} ${assess.related}`}><h2>Связанные данные</h2><dl className={assess.metadata}>
            <div><dt>Процесс</dt><dd><Link href={"/processes/" + processId}>{view.opportunity.process.processName}</Link></dd></div>
            <div><dt>Гипотеза</dt><dd><code>{hypothesis.id}</code></dd></div><div><dt>Версия</dt><dd><code>{hypothesis.version}</code></dd></div>
            {hypothesis.scope && <div><dt>Scope</dt><dd><code>{hypothesis.scope.id}</code></dd></div>}
            <div><dt>Методика</dt><dd>V2 Preview</dd></div>{result && <div><dt>Последний расчёт</dt><dd>{new Date(result.assessmentTime).toLocaleString("ru", { timeZone: "Europe/Moscow" })}</dd></div>}
          </dl><div className={assess.relatedValue}>{view.opportunity.value ? <ValuePrimary result={view.opportunity.value} /> : <><h3>VALUE процесса</h3><p>Расчёт ещё не запрошен.</p></>}</div></section>
        </aside></div>
      {panel && <Drawer title={panel === "scope" ? "Границы оценки" : "Подтверждение данных"} onClose={() => { if (!busy) setPanel(undefined); }}>
        {error && <Alert>{error}</Alert>}
        {panel === "scope" ? <ScopeForm scope={hypothesis.scope} busy={busy} onSave={data => void submit("DefineScope", { scope: data })} /> :
          <ConfirmationForm fact={panel} descriptor={view.inputs.find(item => item.descriptor === panel.descriptor)!} busy={busy}
            confirm={declaration => void submit("ConfirmFeasibilityFact", { factId: panel.id, declaration })} />}
      </Drawer>}
    </>}
    </div>
  </PreviewFrame>;
}
