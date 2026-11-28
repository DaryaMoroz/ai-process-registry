import { connection } from "next/server";
import { RegistryPage } from "@/features/registry/RegistryPage";
import { FixtureRegistry } from "@/v2/FixtureRegistry";
import { allowsV2 } from "@/v2/contracts";
import { localCapability } from "@/v2/fixture-read";
import { previewEnabled } from "@/v2/preview/contract";
import { PreviewShell } from "@/v2/preview/Preview";

export default async function Page() {
  await connection();
  if (previewEnabled()) return <PreviewShell active="registry"><RegistryPage preview /></PreviewShell>;
  const capability = localCapability(process.env.FRONTEND_V2_FIXTURES);
  return allowsV2(capability) ? <FixtureRegistry capability={capability} /> : <RegistryPage />;
}
