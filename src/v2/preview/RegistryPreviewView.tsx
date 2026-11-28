"use client";

import { PreviewLink as Link } from "./navigation";
import { useRef, useState } from "react";
import { AlertCircle, CheckCircle2, ChevronDown, CloudUpload, FileSpreadsheet, Info, Loader2, Play, Trash2 } from "lucide-react";
import type { RegistryProcessingView } from "@/shared/contracts";
import { RegistryIssues } from "@/features/registry/components";
import { Button } from "@/shared/ui";
import { PreviewFrame } from "./PreviewFrame";
import styles from "./registry-preview.module.css";

type Props = {
  registry: RegistryProcessingView | null;
  busy: boolean;
  error: string | null;
  pendingSheet: string | null;
  onFile: (file: File) => void;
  onSheet: (name: string) => void;
  onStart: () => void;
  onClear: () => void;
  onSource: (id: string) => void;
};
const sizeLabel = (bytes: number) => bytes >= 1024 * 1024
  ? `${new Intl.NumberFormat("ru-RU", { maximumFractionDigits: 1 }).format(bytes / (1024 * 1024))} МБ`
  : `${new Intl.NumberFormat("ru-RU", { maximumFractionDigits: 1 }).format(bytes / 1024)} КБ`;

export function RegistryPreviewView({ registry, busy, error, pendingSheet, onFile, onSheet, onStart, onClear, onSource }: Props) {
  const input = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const chosen = pendingSheet ?? registry?.selectedSheet ?? "";
  const hasSheet = !!registry?.availableSheets.some(s => s.name === chosen);
  const pending = pendingSheet !== null;
  const processing = !!registry && registry.state === "READING" && !pending && !error;
  const complete = !!registry && !pending && !error && (registry.state === "VALID" || registry.state === "WARNING");
  const failed = !!error || (!!registry && !pending && registry.state === "ERROR");
  const warning = complete && registry?.state === "WARNING";
  const canStart = !!registry && hasSheet && !busy && !processing && (pending || failed);
  const canContinue = complete && !!registry?.canContinue;
  const href = registry && canContinue ? "/processes?registryVersion=" + encodeURIComponent(registry.registryVersionId) : null;
  const status = failed ? "error" : warning ? "warning" : complete ? "success" : "info";
  const StatusIcon = failed || warning ? AlertCircle : complete ? CheckCircle2 : busy || processing ? Loader2 : Info;
  const title = failed ? "Ошибка обработки" : busy ? "Загрузка файла…" : processing ? "Обработка реестра…" : complete ? warning ? "Обработка завершена с замечаниями" : "Обработка завершена" : "Проверка файла";
  const description = error ?? (failed ? registry?.error?.message ?? "Не удалось обработать лист." : busy ? "Чтение файла и получение списка листов." : processing ? "Чтение файла, проверка структуры, обработка данных." : complete ? canContinue ? "Реестр готов к анализу." : "Нет процессов, доступных для анализа." : registry ? "Файл прочитан. Выберите лист и запустите обработку." : "Загрузите файл Excel, чтобы начать проверку.");
  const count = complete && registry ? registry.selectableProcesses.length : null;
  return <PreviewFrame processesHref={href}>
    <header className={styles.heading}><h1>Загрузка реестра</h1><p>Загрузите файл реестра процессов (Excel) для анализа, выберите лист и запустите обработку.</p></header>
    <section className={`${styles.panel} ${styles.uploadPanel}`} aria-label="Файл и выбор листа">
      <div className={styles.dropzone} data-dragging={dragging} onDragOver={event => { event.preventDefault(); if (!busy) setDragging(true); }} onDragLeave={() => setDragging(false)} onDrop={event => { event.preventDefault(); setDragging(false); const file = event.dataTransfer.files[0]; if (file && !busy) onFile(file); }}>
        <CloudUpload size={49} strokeWidth={1.5} aria-hidden="true" />
        <div><strong>Перетащите файл сюда или</strong><br /><button type="button" className={styles.filePick} disabled={busy} onClick={() => input.current?.click()}>{busy ? "Чтение файла…" : "выберите файл на компьютере"}</button></div>
        <input ref={input} type="file" accept=".xlsx,.xlsm" aria-label="Файл реестра" className="sr-only" disabled={busy} onChange={event => { const file = event.target.files?.[0]; if (file) onFile(file); event.target.value = ""; }} />
        <p>Поддерживается: .xlsx, .xlsm<br />Технические ограничения проверяет сервер</p>
      </div>
      <div className={styles.filePanel}>
        {registry ? <div className={styles.fileRow}><span className={styles.fileIcon}><FileSpreadsheet size={28} aria-hidden="true" /></span><div className={styles.fileName}><strong>{registry.fileName}</strong><small>{sizeLabel(registry.fileSize)} · Read-only</small></div><Button variant="secondary" className={styles.iconButton} aria-label="Удалить файл из текущего выбора" onClick={onClear} disabled={busy}><Trash2 size={16} aria-hidden="true" /></Button></div> : <div className={styles.fileRow}><span className={styles.fileIconEmpty}><FileSpreadsheet size={28} aria-hidden="true" /></span><div className={styles.fileName}><strong>{busy ? "Файл загружается" : "Файл не выбран"}</strong><small>Информация появится после загрузки</small></div></div>}
        <label className={styles.sheetLabel} htmlFor="preview-sheet">Выбор листа <span>*</span></label>
        <select id="preview-sheet" value={chosen} disabled={!registry || busy || processing} onChange={event => onSheet(event.target.value)}>
          {!hasSheet && <option value={chosen}>{chosen ? `${chosen} — отсутствует` : "Выберите лист"}</option>}
          {registry?.availableSheets.map(sheet => <option key={sheet.name} value={sheet.name}>{sheet.name}</option>)}
        </select>
        <p className={styles.count}>Найдено процессов: <strong>{count ?? "—"}</strong></p>
      </div>
    </section>
    <section className={`${styles.panel} ${styles.validation}`} data-status={status} aria-label="Проверка файла">
      <div className={styles.validationHead} role={failed ? "alert" : "status"} aria-live="polite"><span className={styles.statusIcon}><StatusIcon size={23} className={busy || processing ? styles.spin : undefined} aria-hidden="true" /></span><div><h2>{title}</h2><p>{description}</p></div></div>
      {(busy || processing) && <div className={styles.progress} role="progressbar" aria-label="Обработка реестра"><span /></div>}
      <div className={styles.checks}>
        <Check label="Формат файла" value={registry ? `Поддерживается (.${registry.fileExtension})` : "Ожидает файл"} ok={!!registry} />
        <Check label="Структура листа" value={complete ? "Обработка завершена" : failed && registry ? "См. ошибку" : "Ожидает обработки"} ok={complete} />
        <Check label="Обязательные поля" value={complete ? "См. замечания проверки" : "Ожидает обработки"} ok={false} />
        <Check label="Данные процессов" value={count === null ? "Ожидает обработки" : `${count} · доступно для анализа`} ok={canContinue} />
      </div>
      {registry && <details className={styles.details}><summary>Подробнее <ChevronDown size={15} aria-hidden="true" /></summary><dl className={styles.audit}><dt>Версия загрузки</dt><dd>{registry.registryVersionId}</dd><dt>SHA-256</dt><dd>{registry.checksum}</dd><dt>Профиль / маппинг</dt><dd>{registry.profileId} · {registry.mappingVersion}</dd></dl>
        {pending || processing ? <p>Результаты проверки будут доступны после обработки выбранного листа.</p> : <RegistryIssues issues={registry.issues} onSource={onSource} />}
        {!pending && registry.error && <p className="mono small">{registry.error.code}</p>}
      </details>}
    </section>
    <div className={styles.actions}><div className={styles.versionNote}><Info size={21} aria-hidden="true" /><div><strong>{registry ? "Версия загрузки: " + registry.registryVersionId : "Версия реестра не выбрана"}</strong><p>Исходный файл сохраняется без изменений. Аналитика формируется отдельно.</p></div></div><div className={styles.buttons}>
      <Button variant="secondary" disabled={!registry && !busy && !error} onClick={onClear}>Отмена</Button>
      {href ? <Link className="button button-primary" href={href}>Открыть процессы</Link> : <Button disabled={!canStart} onClick={onStart}><Play size={15} aria-hidden="true" />{failed && registry && !pending ? "Повторить обработку" : "Запустить обработку"}</Button>}
    </div></div>
  </PreviewFrame>;
}
function Check({ label, value, ok }: { label: string; value: string; ok: boolean }) {
  const Icon = ok ? CheckCircle2 : Info;
  return <div className={styles.check}><Icon size={18} aria-hidden="true" data-ok={ok} /><div><strong>{label}</strong><p>{value}</p></div></div>;
}
