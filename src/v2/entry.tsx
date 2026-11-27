import { notFound } from "next/navigation";
import { allowsV2 } from "./contracts";
import { localCapability } from "./fixture-read";
import { Foundation } from "./Foundation";
import type { Query } from "./routes";

export function fixtureEntry(path: string[], query: Query) {
  const capability = localCapability(process.env.FRONTEND_V2_FIXTURES);
  if (!allowsV2(capability)) notFound();
  return <Foundation key={JSON.stringify([path, query])} path={path} query={query} capability={capability} />;
}
