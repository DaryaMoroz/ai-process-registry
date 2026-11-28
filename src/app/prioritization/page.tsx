import { notFound } from "next/navigation";
import { fixtureEntry } from "@/v2/entry";
import { parseRoute, type Query } from "@/v2/routes";
import { previewEnabled } from "@/v2/preview/contract";
import { PrioritizationPreview } from "@/v2/preview/PrioritizationPreview";

export default async function Page({ searchParams }: { searchParams: Promise<Query> }) {
  const query = await searchParams;
  if (!previewEnabled()) return fixtureEntry(["prioritization"], query);
  const route = parseRoute(["prioritization"], query);
  if (!route) notFound();
  return <PrioritizationPreview key={route.query.toString()} registryId={route.query.get("registryVersion") ?? undefined} />;
}
