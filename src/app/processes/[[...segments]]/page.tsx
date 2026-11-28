import { fixtureEntry } from "@/v2/entry";
import type { Query } from "@/v2/routes";
import { notFound } from "next/navigation";
import { previewEnabled } from "@/v2/preview/contract";
import { PreviewOpportunity } from "@/v2/preview/Preview";
import { ProcessWorkspacePreview } from "@/v2/preview/ProcessWorkspacePreview";
import { PreviewAssessment, PreviewHypotheses } from "@/v2/preview/Hypotheses";

export default async function Page({ params, searchParams }: { params: Promise<{ segments?: string[] }>; searchParams: Promise<Query> }) {
  const [{ segments }, query] = await Promise.all([params, searchParams]);
  if (previewEnabled()) {
    if (!segments?.length) return <ProcessWorkspacePreview key={typeof query.registryVersion === "string" ? query.registryVersion : "none"} registry={typeof query.registryVersion === "string" ? query.registryVersion : null} />;
    if (segments[1] === "hypotheses") {
      const [processId, , hypothesisId] = segments;
      if (segments.length === 2) return <PreviewHypotheses key={processId} processId={processId} />;
      if (segments.length !== 3) notFound();
      const { version, scope, snapshot, tab } = query;
      if ([version, scope, snapshot, tab].some(Array.isArray)) notFound();
      return <PreviewAssessment key={[processId, hypothesisId, version, scope, snapshot].join("/")} processId={processId} hypothesisId={hypothesisId}
        version={version as string | undefined} scope={scope as string | undefined} snapshot={snapshot as string | undefined}
        initialTab={typeof tab === "string" && ["history", "data"].includes(tab) ? tab : undefined} />;
    }
    if (segments.length !== 1) notFound();
    const snapshot = typeof query.baseline === "string" ? query.baseline : undefined;
    const tab = typeof query.tab === "string" && ["data", "history"].includes(query.tab) ? query.tab : "opportunity";
    return <PreviewOpportunity key={segments[0] + (snapshot ?? "") + tab} id={segments[0]} snapshot={snapshot} initialTab={tab} />;
  }
  return fixtureEntry(["processes", ...(segments ?? [])], query);
}
