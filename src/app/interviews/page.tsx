import { notFound } from "next/navigation";
import { fixtureEntry } from "@/v2/entry";
import { parseRoute, type Query } from "@/v2/routes";
import { previewEnabled } from "@/v2/preview/contract";
import { InterviewPreview } from "@/v2/preview/InterviewPreview";

export default async function Page({ searchParams }: { searchParams: Promise<Query> }) {
  const query = await searchParams;
  if (!previewEnabled()) return fixtureEntry(["interviews"], query);
  const route = parseRoute(["interviews"], query);
  if (!route) notFound();
  const context = { registry: route.query.get("registryVersion") ?? undefined, process: route.query.get("process") ?? undefined,
    hypothesis: route.query.get("hypothesis") ?? undefined, version: route.query.get("version") ?? undefined, scope: route.query.get("scope") ?? undefined, snapshot: route.query.get("snapshot") ?? undefined };
  return <InterviewPreview key={route.query.toString()} context={context} />;
}
