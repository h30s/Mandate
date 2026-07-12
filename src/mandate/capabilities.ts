/**
 * The three capabilities Mandate subcontracts out for release-readiness
 * review — each has a versioned JSON Schema in src/validation/schemas and is
 * subject to schema validation + the replacement engine on failure.
 */
export const SUBCONTRACTED_CAPABILITIES = [
  'security_assessment',
  'repo_quality_assessment',
  'release_readiness_review',
] as const;

/**
 * Downstream capabilities only purchased once the outcome gate passes.
 * These are delivered as free-form text (a deploy URL / launch copy), not
 * schema-validated the same way as the assessment capabilities.
 */
export const DOWNSTREAM_CAPABILITIES = ['preview_deployment', 'launch_content_package'] as const;

export type SubcontractedCapability = (typeof SUBCONTRACTED_CAPABILITIES)[number];
export type DownstreamCapability = (typeof DOWNSTREAM_CAPABILITIES)[number];
