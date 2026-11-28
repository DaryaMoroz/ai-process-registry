import { connection } from "next/server";
import { RegistryPage } from "@/features/registry/RegistryPage";
import { FixtureRegistry } from "@/v2/FixtureRegistry";
import { allowsV2 } from "@/v2/contracts";
import { localCapability } from "@/v2/fixture-read";
import { previewEnabled } from "@/v2/preview/contract";

export default async function Page({ searchParams }: { searchParams: Promise<{ registryVersion?: string | string[] }> }) {
  await connection();
  if (previewEnabled()) {
    const { registryVersion } = await searchParams;
    const id = typeof registryVersion === "string" ? registryVersion : undefined;
    return <RegistryPage key={id} preview previewRegistryId={id} />;
  }
  const capability = localCapability(process.env.FRONTEND_V2_FIXTURES);
  return allowsV2(capability) ? <FixtureRegistry capability={capability} /> : <RegistryPage />;
}
