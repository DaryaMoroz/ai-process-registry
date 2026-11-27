import { fixtureEntry } from "@/v2/entry";
import type { Query } from "@/v2/routes";

export default async function Page({ params, searchParams }: { params: Promise<{ segments?: string[] }>; searchParams: Promise<Query> }) {
  const [{ segments }, query] = await Promise.all([params, searchParams]);
  return fixtureEntry(["processes", ...(segments ?? [])], query);
}
