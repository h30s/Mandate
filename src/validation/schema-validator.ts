import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import Ajv, { type ValidateFunction } from 'ajv';
import addFormats from 'ajv-formats';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SCHEMA_DIR = path.join(__dirname, 'schemas');

/**
 * Capability -> schema file mapping. Adding a new subcontracted capability
 * means adding one line here and one versioned JSON Schema file — never a
 * change to the validation logic itself.
 */
const SCHEMA_FILES: Record<string, string> = {
  security_assessment: 'security-assessment.v1.json',
  repo_quality_assessment: 'repo-quality-assessment.v1.json',
  release_readiness_review: 'release-readiness-review.v1.json',
};

const ajv = new Ajv({ allErrors: true, strict: true });
addFormats(ajv);

const compiledCache = new Map<string, ValidateFunction>();

function getValidator(capability: string): ValidateFunction {
  const cached = compiledCache.get(capability);
  if (cached) return cached;

  const fileName = SCHEMA_FILES[capability];
  if (!fileName) {
    throw new Error(`no schema registered for capability "${capability}"`);
  }
  const schema = JSON.parse(readFileSync(path.join(SCHEMA_DIR, fileName), 'utf-8'));
  const validateFn = ajv.compile(schema);
  compiledCache.set(capability, validateFn);
  return validateFn;
}

export interface SchemaValidationResult {
  valid: boolean;
  capability: string;
  errors: { path: string; message: string }[];
}

/**
 * Validates a subcontractor's delivered content against the versioned schema
 * for the capability it was hired for. This is the gate a delivery must pass
 * before it counts as PASS in the receipt graph — never trust the CAP
 * `status: completed` marker alone, since that only means "a delivery
 * happened," not "the delivery is well-formed or usable."
 */
export function validateDelivery(capability: string, content: unknown): SchemaValidationResult {
  const validate = getValidator(capability);
  const valid = validate(content) as boolean;

  return {
    valid,
    capability,
    errors: valid
      ? []
      : (validate.errors ?? []).map((e) => ({
          path: e.instancePath || '(root)',
          message: e.message ?? 'schema validation failed',
        })),
  };
}

export function isKnownCapability(capability: string): boolean {
  return capability in SCHEMA_FILES;
}

export function listKnownCapabilities(): string[] {
  return Object.keys(SCHEMA_FILES);
}
