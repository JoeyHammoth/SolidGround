import { createRequire } from "node:module";
import { readdir, readFile, stat } from "node:fs/promises";
import path from "node:path";
import Ajv2020, { type ErrorObject } from "ajv/dist/2020.js";
import addFormats from "ajv-formats";
import { parse as parseYaml } from "yaml";
import { registryAttestationProblems } from "./attestations.js";

const require = createRequire(import.meta.url);

function createValidator() {
  const ajv = new Ajv2020({ allErrors: true, strict: true });
  addFormats(ajv);
  const recordSchema = require("../schemas/package-record.schema.json");
  const registrySchema = require("../schemas/registry-entry.schema.json");
  const eventSchema = require("../schemas/change-event.schema.json");
  const smokeSchema = require("../schemas/smoke-result.schema.json");
  const indexSchema = require("../schemas/index-row.schema.json");
  const metaSchema = require("../schemas/meta.schema.json");
  const solidSchema = require("../schemas/solid.schema.json");
  const controlSummarySchema = require("../schemas/control-summary.schema.json");
  const gateSchema = require("../schemas/gate.schema.json");
  const validationSchema = require("../schemas/validation.schema.json");
  const controlsSchema = require("../schemas/controls.schema.json");
  const apiCheckSchema = require("../schemas/api-check.schema.json");
  const canarySchema = require("../schemas/canary.schema.json");
  return {
    record: ajv.compile(recordSchema),
    indexRow: ajv.compile(indexSchema),
    meta: ajv.compile(metaSchema),
    solid: ajv.compile(solidSchema),
    controlSummary: ajv.compile(controlSummarySchema),
    gate: ajv.compile(gateSchema),
    validation: ajv.compile(validationSchema),
    controls: ajv.compile(controlsSchema),
    apiCheck: ajv.compile(apiCheckSchema),
    canary: ajv.compile(canarySchema),
    registry: ajv.compile(registrySchema),
    event: ajv.compile(eventSchema),
    smoke: ajv.compile(smokeSchema),
  };
}

const validators = createValidator();

export function formatValidationErrors(errors: ErrorObject[] | null | undefined): string {
  if (!errors?.length) return "unknown validation error";
  return errors
    .map((error) => `${error.instancePath || "/"} ${error.message ?? "is invalid"}`)
    .join("; ");
}

export function validateRegistryEntry(value: unknown): string[] {
  if (!validators.registry(value)) return [formatValidationErrors(validators.registry.errors)];
  // The schema proves the shape; these rules prove the evidence is somewhere a
  // reviewer can read it, with a handle and an expiry that mean what they say.
  return registryAttestationProblems(value);
}

export function validateDataset(value: unknown): string[] {
  if (validators.record(value)) return [];
  return [formatValidationErrors(validators.record.errors)];
}

export function validateIndexRow(value: unknown): string[] {
  if (validators.indexRow(value)) return [];
  return [formatValidationErrors(validators.indexRow.errors)];
}

/** Validate a whole `index.json`; a row without its position has no identity. */
export function validateIndexRows(value: unknown, label = "index.json"): string[] {
  if (!Array.isArray(value)) return [`${label}: must be an array of index rows`];
  const failures: string[] = [];
  value.forEach((row, index) => {
    for (const message of validateIndexRow(row)) {
      failures.push(`${label}[${index}]: ${message}`);
    }
  });
  return failures;
}

export function validateMeta(value: unknown): string[] {
  if (validators.meta(value)) return [];
  return [formatValidationErrors(validators.meta.errors)];
}

export function validateSolidFile(value: unknown): string[] {
  if (validators.solid(value)) return [];
  return [formatValidationErrors(validators.solid.errors)];
}

export function validateControlSummary(value: unknown): string[] {
  if (validators.controlSummary(value)) return [];
  return [formatValidationErrors(validators.controlSummary.errors)];
}

export function validateGateState(value: unknown): string[] {
  if (validators.gate(value)) return [];
  return [formatValidationErrors(validators.gate.errors)];
}

export function validateValidationSummary(value: unknown): string[] {
  if (validators.validation(value)) return [];
  return [formatValidationErrors(validators.validation.errors)];
}

export function validateControls(value: unknown): string[] {
  if (validators.controls(value)) return [];
  return [formatValidationErrors(validators.controls.errors)];
}

/** The record the Verify job writes to the data branch for `/health/`. */
export function validateApiCheck(value: unknown): string[] {
  if (validators.apiCheck(value)) return [];
  return [formatValidationErrors(validators.apiCheck.errors)];
}

/**
 * Validate the append-only control log: each line is a smoke result or one
 * archived month. A line without a position has no identity, so failures carry
 * the 1-based number.
 */
export function validateControlLog(text: string): string[] {
  const failures: string[] = [];
  text.split("\n").forEach((line, index) => {
    const trimmed = line.trim();
    if (!trimmed) return;
    let parsed: unknown;
    try {
      parsed = JSON.parse(trimmed);
    } catch (error) {
      failures.push(`line ${index + 1}: invalid JSON (${(error as Error).message})`);
      return;
    }
    const isSummary =
      typeof parsed === "object" &&
      parsed !== null &&
      (parsed as Record<string, unknown>)["kind"] === "control-summary";
    const messages = isSummary ? validateControlSummary(parsed) : validateSmokeResult(parsed);
    for (const message of messages) failures.push(`line ${index + 1}: ${message}`);
  });
  return failures;
}

export function validateChangeEvent(value: unknown): string[] {
  if (validators.event(value)) return [];
  return [formatValidationErrors(validators.event.errors)];
}

export function validateSmokeResult(value: unknown): string[] {
  if (validators.smoke(value)) return [];
  return [formatValidationErrors(validators.smoke.errors)];
}

/**
 * Validate the canary file and every cell in it. The schema cannot say a result
 * belongs to this channel, so the channel is checked here: a stable result in
 * the canary file would make the advisory channel disagree with the dataset.
 */
export function validateCanary(value: unknown): string[] {
  if (!validators.canary(value)) return [formatValidationErrors(validators.canary.errors)];
  const results = (value as { results: unknown[] }).results;
  const failures: string[] = [];
  results.forEach((result, index) => {
    for (const message of validateSmokeResult(result)) {
      failures.push(`results[${index}]: ${message}`);
    }
    if ((result as { channel?: unknown }).channel !== "next") {
      failures.push(`results[${index}]: channel must be "next"`);
    }
  });
  return failures;
}

/**
 * Validate an NDJSON document: every non-empty line must be one change event.
 * Failures carry the 1-based line number, because a line has no other identity.
 */
export function validateEvents(text: string): string[] {
  const failures: string[] = [];
  text.split("\n").forEach((line, index) => {
    const trimmed = line.trim();
    if (!trimmed) return;
    let parsed: unknown;
    try {
      parsed = JSON.parse(trimmed);
    } catch (error) {
      failures.push(`line ${index + 1}: invalid JSON (${(error as Error).message})`);
      return;
    }
    for (const message of validateChangeEvent(parsed)) {
      failures.push(`line ${index + 1}: ${message}`);
    }
  });
  return failures;
}

async function collectDataFiles(dir: string): Promise<string[]> {
  let entries: string[];
  try {
    entries = await readdir(dir);
  } catch {
    return [];
  }
  const files: string[] = [];
  for (const entry of entries.sort()) {
    const full = path.join(dir, entry);
    const info = await stat(full);
    if (info.isDirectory()) {
      files.push(...(await collectDataFiles(full)));
    } else if (entry.endsWith(".json") || entry.endsWith(".ndjson") || entry.endsWith(".jsonl")) {
      files.push(full);
    }
  }
  return files;
}

/**
 * Validate a directory tree. YAML files under `registry/` are registry entries;
 * `.ndjson` files are change events; every other JSON file is validated as a
 * record when it looks like one and merely parsed otherwise.
 */
export async function validatePaths(paths: string[]): Promise<string[]> {
  const failures: string[] = [];
  for (const target of paths) {
    let info;
    try {
      info = await stat(target);
    } catch {
      failures.push(`${target}: does not exist`);
      continue;
    }

    if (info.isFile()) {
      if (target.endsWith(".yml") || target.endsWith(".yaml")) {
        const parsed = parseYaml(await readFile(target, "utf8"));
        const errors = validateRegistryEntry(parsed);
        for (const error of errors) failures.push(`${target}: ${error}`);
      } else if (target.endsWith(".ndjson")) {
        for (const message of validateEvents(await readFile(target, "utf8"))) {
          failures.push(`${target}: ${message}`);
        }
      } else if (target.endsWith(".jsonl")) {
        for (const message of validateControlLog(await readFile(target, "utf8"))) {
          failures.push(`${target}: ${message}`);
        }
      } else if (path.basename(target) === "index.json") {
        try {
          failures.push(
            ...validateIndexRows(JSON.parse(await readFile(target, "utf8")), target),
          );
        } catch (error) {
          failures.push(`${target}: invalid JSON (${(error as Error).message})`);
        }
      } else if (path.basename(target) === "meta.json" || path.basename(target) === "solid.json") {
        try {
          const parsed: unknown = JSON.parse(await readFile(target, "utf8"));
          const messages =
            path.basename(target) === "meta.json"
              ? validateMeta(parsed)
              : validateSolidFile(parsed);
          for (const message of messages) failures.push(`${target}: ${message}`);
        } catch (error) {
          failures.push(`${target}: invalid JSON (${(error as Error).message})`);
        }
      } else if (path.basename(target) === "canary.json") {
        try {
          const parsed: unknown = JSON.parse(await readFile(target, "utf8"));
          for (const message of validateCanary(parsed)) failures.push(`${target}: ${message}`);
        } catch (error) {
          failures.push(`${target}: invalid JSON (${(error as Error).message})`);
        }
      } else if (path.basename(target) === "api-check.json") {
        try {
          const parsed: unknown = JSON.parse(await readFile(target, "utf8"));
          for (const message of validateApiCheck(parsed)) failures.push(`${target}: ${message}`);
        } catch (error) {
          failures.push(`${target}: invalid JSON (${(error as Error).message})`);
        }
      }
      continue;
    }

    // `registry/` also carries configuration YAML (`categories.yml`), so only
    // package entries are validated as entries. Passing the registry directory
    // itself must work as well as passing the repository root.
    const registryRoot =
      path.basename(target) === "registry" ? target : path.join(target, "registry");
    const packageDir = path.join(registryRoot, "packages");
    const packageFiles = (await readdir(packageDir).catch(() => [] as string[]))
      .filter((name) => name.endsWith(".yml") || name.endsWith(".yaml"))
      .sort()
      .map((name) => path.join(packageDir, name));
    for (const file of packageFiles) {
      const parsed = parseYaml(await readFile(file, "utf8"));
      for (const error of validateRegistryEntry(parsed)) failures.push(`${file}: ${error}`);
    }

    for (const file of await collectDataFiles(target)) {
      if (file.includes(`${path.sep}registry${path.sep}`)) continue;
      if (file.endsWith(".ndjson")) {
        for (const message of validateEvents(await readFile(file, "utf8"))) {
          failures.push(`${file}: ${message}`);
        }
        continue;
      }
      if (file.endsWith(".jsonl")) {
        for (const message of validateControlLog(await readFile(file, "utf8"))) {
          failures.push(`${file}: ${message}`);
        }
        continue;
      }
      let parsed: unknown;
      try {
        parsed = JSON.parse(await readFile(file, "utf8"));
      } catch (error) {
        failures.push(`${file}: invalid JSON (${(error as Error).message})`);
        continue;
      }
      if (path.basename(file) === "index.json") {
        for (const message of validateIndexRows(parsed, file)) failures.push(message);
        continue;
      }
      if (path.basename(file) === "meta.json") {
        for (const message of validateMeta(parsed)) failures.push(`${file}: ${message}`);
        continue;
      }
      if (path.basename(file) === "solid.json") {
        for (const message of validateSolidFile(parsed)) failures.push(`${file}: ${message}`);
        continue;
      }
      if (path.basename(file) === "api-check.json") {
        for (const message of validateApiCheck(parsed)) failures.push(`${file}: ${message}`);
        continue;
      }
      if (path.basename(file) === "canary.json") {
        for (const message of validateCanary(parsed)) failures.push(`${file}: ${message}`);
        continue;
      }
      const isRecord =
        typeof parsed === "object" &&
        parsed !== null &&
        "schemaVersion" in parsed &&
        "status" in parsed &&
        "checkedAt" in parsed;
      if (isRecord) {
        for (const message of validateDataset(parsed)) failures.push(`${file}: ${message}`);
      }
    }
  }
  return failures;
}
