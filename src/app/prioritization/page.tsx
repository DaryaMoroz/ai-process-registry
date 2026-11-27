import { fixtureEntry } from "@/v2/entry";
import type { Query } from "@/v2/routes";

export default async function Page({ searchParams }: { searchParams: Promise<Query> }) {
  return fixtureEntry(["prioritization"], await searchParams);
}
