"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { api as defaultApi, errorMessage, type Api } from "@/shared/api";
import type { RegistryProcessingView } from "@/shared/contracts";
import { Alert, Card } from "@/shared/ui";
import { RegistryPreviewView } from "@/v2/preview/RegistryPreviewView";
import { SourceDrawer } from "@/features/source/SourceDrawer";
import { ProcessSelection, RegistryFileSummary, RegistryIssues, RegistryUpload, RegistryValidationSummary, SheetSelection } from "./components";

export function RegistryPage({ api = defaultApi, fixture, preview = false, previewRegistryId }: {
  api?: Api;
  fixture?: { sessionKey: string; entry: (registry: RegistryProcessingView) => string | null };
  preview?: boolean;
  previewRegistryId?: string;
}) {
  const sessionKey = fixture?.sessionKey ?? (preview ? "registry-v2-preview-upload" : "registry-slice-current-upload");
  const [registry, setRegistry] = useState<RegistryProcessingView | null>(null);
  const [pendingSheet, setPendingSheet] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState("");
  const [source, setSource] = useState<string | null>(null);
  const epoch = useRef(0);
  const queue = useRef<Promise<void>>(Promise.resolve());
  const mounted = useRef(true);
  const current = (ticket: number) => mounted.current && epoch.current === ticket;
  useEffect(() => {
    const requestEpoch = epoch;
    mounted.current = true;
    const ticket = ++requestEpoch.current;
    const id = previewRegistryId ?? sessionStorage.getItem(sessionKey);
    if (id) api.readRegistry(id).then(result => {
      if (!current(ticket)) return;
      setRegistry(result);
      if (preview && result.state === "READING" && !result.processingRunId) {
        setPendingSheet(result.availableSheets.some(s => s.name === result.selectedSheet)
          ? result.selectedSheet : result.availableSheets[0]?.name ?? "");
      }
    }).catch(failure => {
      if (!current(ticket)) return;
      if (previewRegistryId) setError(errorMessage(failure));
      else sessionStorage.removeItem(sessionKey);
    });
    return () => { mounted.current = false; requestEpoch.current++; };
  }, [api, sessionKey, preview, previewRegistryId]);
  useEffect(() => {
    if (!registry || registry.state !== "READING" || !registry.processingRunId) return;
    const ticket = epoch.current;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout>;
    const poll = async () => {
      try {
        const result = await api.readRegistry(registry.registryVersionId);
        if (cancelled || !current(ticket)) return;
        const sameRun = result.registryVersionId === registry.registryVersionId && result.processingRunId === registry.processingRunId && result.selectedSheet === registry.selectedSheet;
        if (sameRun) setRegistry(result);
        if (!sameRun || result.state === "READING") timer = setTimeout(poll, 400);
      } catch (e) { if (!cancelled && current(ticket)) setError(errorMessage(e)); }
    };
    timer = setTimeout(poll, 400);
    return () => { cancelled = true; clearTimeout(timer); };
  }, [api, registry]);

  const select = (base: RegistryProcessingView, sheet: string, ticket = ++epoch.current) => {
    setError(null); setSelected(""); setSource(null);
    if (preview) setPendingSheet(null);
    setRegistry({ ...base, processingRunId: null, selectedSheet: sheet, state: "READING", canContinue: false, selectableProcesses: [], issues: [], error: null });
    // Serialize mutations so rapid sheet choices also reach the backend in user order.
    queue.current = queue.current.catch(() => {}).then(async () => {
      if (!current(ticket)) return;
      try {
        const result = await api.selectSheet(base.registryVersionId, sheet);
        if (current(ticket)) setRegistry(result);
      } catch (e) { if (current(ticket)) setError(errorMessage(e)); }
    });
  };
  const upload = async (file: File) => {
    const ticket = ++epoch.current;
    setBusy(true); setError(null); setRegistry(null); setSelected(""); setSource(null); setPendingSheet(null); sessionStorage.removeItem(sessionKey);
    try {
      const metadata = await api.upload(file);
      if (!current(ticket)) return;
      sessionStorage.setItem(sessionKey, metadata.registryVersionId);
      const base = { ...metadata, processingRunId: null, canContinue: false, issues: [], selectableProcesses: [], error: null };
      if (preview) {
        window.history.replaceState(null, "", "/registry?registryVersion=" + encodeURIComponent(metadata.registryVersionId));
        setRegistry(base);
        setPendingSheet(base.availableSheets.some(s => s.name === base.defaultSheet)
          ? base.defaultSheet : base.availableSheets[0]?.name ?? "");
      } else select(base, metadata.defaultSheet, ticket);
    } catch (e) { if (current(ticket)) setError(errorMessage(e)); }
    finally { if (current(ticket)) setBusy(false); }
  };
  const clearPreview = () => {
    ++epoch.current;
    window.history.replaceState(null, "", "/registry");
    sessionStorage.removeItem(sessionKey);
    setRegistry(null); setPendingSheet(null); setBusy(false); setError(null); setSelected(""); setSource(null);
  };
  if (preview) return <>
    <RegistryPreviewView registry={registry} busy={busy} error={error} pendingSheet={pendingSheet}
      onFile={upload} onSheet={sheet => { setPendingSheet(sheet); setError(null); setSource(null); }}
      onStart={() => {
        const sheet = pendingSheet ?? registry?.selectedSheet;
        if (registry && sheet && registry.availableSheets.some(s => s.name === sheet)) select(registry, sheet);
      }} onClear={clearPreview} onSource={setSource} />
    {source && <SourceDrawer key={source} sourceReferenceId={source} onClose={() => setSource(null)} api={api} />}
  </>;
  const entry = registry && fixture?.entry(registry);
  return <div className="registry-page"><header className="page-heading"><p className="eyebrow">Анализ реестра процессов</p><h1>Загрузка реестра</h1><p>{fixture ? "Выберите файл Excel, чтобы открыть демонстрационные данные." : "Загрузите Excel, выберите лист и откройте процесс для первичной оценки."}</p></header>
    <RegistryUpload busy={busy} onFile={upload} />
    {error && <Alert retry={registry ? () => select(registry, registry.selectedSheet) : undefined}>{error}</Alert>}
    {registry && <><Card><RegistryFileSummary registry={registry} /><SheetSelection registry={registry} onSelect={sheet => select(registry, sheet)} /><RegistryValidationSummary registry={registry} retry={() => select(registry, registry.selectedSheet)} />
      {registry.state !== "READING" && <details className="registry-issues" open={registry.state === "ERROR"}><summary>Качество данных · {registry.issues.length}</summary><RegistryIssues issues={registry.issues} onSource={setSource} /></details>}
    </Card>{fixture ? (entry && <Link className="button button-primary" href={entry}>Открыть процессы</Link>) : <ProcessSelection registry={registry} selected={selected} onSelect={setSelected} />}</>}
    {source && <SourceDrawer key={source} sourceReferenceId={source} onClose={() => setSource(null)} api={api} />}
  </div>;
}
