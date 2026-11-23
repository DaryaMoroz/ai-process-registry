/** SCORING_RUNTIME_DESIGN_V2 v0.1 §§5.1, 6.4. Technical, not domain limits. */
export const NUMERIC_PROFILE = Object.freeze({
  version: "numeric-profile-v1",
  tokenBytes: 256,
  mantissaDigits: 128,
  exponentMinimum: -1024,
  exponentMaximum: 1024,
  bigintBits: 16_384,
});

export const LOADER_PROFILE = Object.freeze({
  version: "loader-profile-v2",
  parser: "yaml@2.9.1",
  keyPolicy: "score-key-v1",
  yamlVersion: "1.2",
  schema: "core",
  canonicalization: "utf8-no-bom-crlf-to-lf-v1",
  yamlBytes: 1_048_576,
  depth: 64,
  nodes: 50_000,
  numeric: NUMERIC_PROFILE,
});

export const FROZEN_PACKAGE = Object.freeze({
  id: "methodology-2.0-config-2.0.0",
  configSha256: "70bf57faf5e3aec82a72406d757c91ae9201dacca20c5bdc7ed0bdbba899763e",
  sources: Object.freeze([
    Object.freeze({ name: "SCORING_ENGINE_SPEC_V2_DRAFT.md", version: "0.4", sha256: "0b8c52aca6ae3a8794c4d8cc394ead420beefe471140dc5687907c4359734787" }),
    Object.freeze({ name: "SCORING_CONFIG_V2_DESIGN.md", version: "0.1", sha256: "14681d82c9e321a68929ffbe32c48611ee6b426ab652066b1b830f4d966320c6" }),
  ]),
});
