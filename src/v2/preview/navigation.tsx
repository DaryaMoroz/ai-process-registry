"use client";

import Link from "next/link";
import { createContext, useContext, type ComponentProps } from "react";

const keys = ["registryVersion", "process", "hypothesis", "version", "scope", "snapshot", "baseline"] as const;
export type PreviewContext = Partial<Record<typeof keys[number], string | null>>;
export const NavigationContext = createContext<PreviewContext>({});

export function previewContext(query: Pick<URLSearchParams, "get">): PreviewContext {
  return Object.fromEntries(keys.map(key => [key, query.get(key)]));
}

export function previewHref(href: string, context: PreviewContext) {
  const [path, query] = href.split("?");
  const params = new URLSearchParams(query);
  const [, section, process, child, hypothesis] = path.split("/");
  const sameRegistry = !params.has("registryVersion") || params.get("registryVersion") === context.registryVersion;
  const sameProcess = sameRegistry && (!process || decodeURIComponent(process) === context.process);
  const sameHypothesis = sameProcess && (!hypothesis || decodeURIComponent(hypothesis) === context.hypothesis);
  const carried: PreviewContext = {
    registryVersion: context.registryVersion,
    process: section === "processes" && process ? decodeURIComponent(process) : sameRegistry ? context.process : null,
    hypothesis: child === "hypotheses" && hypothesis ? decodeURIComponent(hypothesis) : sameProcess ? context.hypothesis : null,
    version: sameHypothesis ? context.version : null,
    scope: sameHypothesis ? context.scope : null,
    snapshot: sameHypothesis ? context.snapshot : null,
    baseline: sameProcess ? context.baseline : null,
  };
  for (const key of keys) {
    const value = carried[key];
    if (value && !params.has(key)) params.set(key, value);
  }
  if (section === "processes" && !process && !params.has("selected") && carried.process) params.set("selected", carried.process);
  // Explicit empty values clear inherited context without leaving empty query parameters.
  for (const key of keys) if (params.get(key) === "") params.delete(key);
  const suffix = params.toString();
  return path + (suffix ? "?" + suffix : "");
}

export function PreviewLink({ href, ...props }: Omit<ComponentProps<typeof Link>, "href"> & { href: string }) {
  const context = useContext(NavigationContext);
  return <Link {...props} href={previewHref(href, context)} />;
}
