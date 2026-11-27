import { f5Schemas } from "./f5-inputs";
import { f4Schemas } from "./f4-inputs";
import { f3Schemas } from "./f3-inputs";
import { f2Schemas } from "./f2-inputs";
import { F1_DESCRIPTORS, f1Schemas } from "./f1-inputs";

export const structuredSchemas = Object.freeze({
  [F1_DESCRIPTORS.groups]: f1Schemas[F1_DESCRIPTORS.groups],
  [F1_DESCRIPTORS.plans]: f1Schemas[F1_DESCRIPTORS.plans],
  [F1_DESCRIPTORS.critical]: f1Schemas[F1_DESCRIPTORS.critical],
  ...f2Schemas,
  ...f3Schemas,
  ...f4Schemas,
  ...f5Schemas,
});
export type StructuredDescriptor = keyof typeof structuredSchemas;

export function validateStructuredValue(descriptor: string, value: unknown): boolean {
  if (!Object.hasOwn(structuredSchemas, descriptor)) return false;
  return structuredSchemas[descriptor as StructuredDescriptor](value);
}
