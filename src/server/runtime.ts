import path from "node:path";
import { previewEnabled } from "@/v2/preview/contract";
import { RegistryService } from "./service";
import { LocalStore } from "./store";

// Survives development hot reload; production runs as one local Node server.
const runtime = globalThis as typeof globalThis & { registrySliceService?: RegistryService };
export function service(): RegistryService {
  const directory = previewEnabled() ? path.join(process.cwd(), ".preview-data") : process.env.REGISTRY_DATA_DIR;
  return runtime.registrySliceService ??= new RegistryService(new LocalStore(directory));
}
