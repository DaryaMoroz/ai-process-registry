"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Alert, Badge, Card, Skeleton } from "@/shared/ui";
import type { Capability } from "./contracts";
import { latestRead, processPath, readFixture, registryVersion, type PageResult } from "./fixture-read";
import { ProcessWorkspace } from "./workspace/Workspace";
import { parseRoute, type Query, type Section } from "./routes";

const titles: Record<Section, string> = {
  workspace: "Процессы", opportunity: "Возможности процесса", hypotheses: "Гипотезы процесса",
  assessment: "Оценка гипотезы", interviews: "Интервью", prioritization: "Приоритизация",
};

export function Foundation({ path, query, capability }: { path: string[]; query: Query; capability: Capability }) {
  const route = parseRoute(path, query);
  const [result, setResult] = useState<PageResult | null>(null);
  useEffect(() => {
    const parsed = parseRoute(path, query);
    if (!parsed || parsed.section === "workspace") return;
    const read = latestRead<PageResult>();
    void read.run(() => readFixture(capability, parsed), setResult);
    return read.invalidate;
  }, [path, query, capability]);

  const registryLink = "/processes?registryVersion=" + registryVersion;
  if (!route) return <Alert>Некорректная ссылка. <Link href={registryLink}>Вернуться к списку процессов</Link></Alert>;
  if (route.section === "workspace") return <ProcessWorkspace capability={capability} />;
  const parent = route.section === "assessment" ? processPath + "/hypotheses" :
    route.section === "hypotheses" ? processPath : registryLink;
  return <>
    <nav aria-label="Разделы" className="page-heading">
      <Link href="/registry">Реестр</Link>{" · "}
      <Link href={registryLink}>Процессы</Link>{" · "}
      <Link href="/interviews">Интервью</Link>{" · "}
      <Link href="/prioritization">Приоритизация</Link>
    </nav>
    <Card>
      <Badge>Демонстрационные данные</Badge>
      <h1>{titles[route.section]}</h1>
      {!result ? <Skeleton /> : result.readState === "ERROR" ?
        <Alert>{result.error.message} <Link href={parent}>Вернуться</Link></Alert> :
        <>
          {route.section === "opportunity" && <Link href={processPath + "/hypotheses"}>Гипотезы процесса</Link>}
          {route.section === "hypotheses" && <Link href={processPath + "/hypotheses/v2-fixture-hypothesis?version=hypothesis-current&scope=scope-current"}>Открыть демонстрационную оценку</Link>}
          {route.section === "interviews" && route.query.has("returnTo") && <Link href={route.query.get("returnTo")!}>Вернуться к работе</Link>}
        </>}
    </Card>
  </>;
}
