import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse, printParseErrorCode, type ParseError } from 'jsonc-parser';
import {
  HARNESSES,
  type FileRule,
  type Harness,
  type ProfileManifest,
  type ResolvedRule,
  type StackSpec,
} from './types.js';

const here = path.dirname(fileURLToPath(import.meta.url));

/** Built-in profiles live at the package root, next to src/ and dist/. */
export function profilesDir(): string {
  return path.resolve(here, '..', 'profiles');
}

/** User-defined profiles override nothing built-in but can extend any profile. */
export function userProfilesDir(): string {
  return process.env.JG_REFORGE_PROFILES_DIR || path.join(os.homedir(), '.config', 'jg-reforge', 'profiles');
}

function profileRoots(): string[] {
  return [...new Set([profilesDir(), userProfilesDir()])].filter((dir) => fs.existsSync(dir));
}

export function listProfiles(): string[] {
  const names = new Set<string>();
  for (const root of profileRoots()) {
    for (const entry of fs.readdirSync(root, { withFileTypes: true })) {
      if (entry.isDirectory() && fs.existsSync(path.join(root, entry.name, 'profile.jsonc'))) {
        names.add(entry.name);
      }
    }
  }
  return [...names].sort();
}

function parseJsonc<T>(text: string, label: string): T {
  const errors: ParseError[] = [];
  const value = parse(text, errors, { allowTrailingComma: true });
  if (errors.length > 0) {
    const first = errors[0];
    throw new Error(`Invalid JSONC in ${label}: ${printParseErrorCode(first.error)} at offset ${first.offset}`);
  }
  return value as T;
}

function loadManifest(name: string): { manifest: ProfileManifest; dir: string; userDefined: boolean } {
  const userRoot = path.resolve(userProfilesDir());
  for (const root of profileRoots()) {
    const dir = path.join(root, name);
    const manifestPath = path.join(dir, 'profile.jsonc');
    if (!fs.existsSync(manifestPath)) continue;
    const manifest = parseJsonc<ProfileManifest>(fs.readFileSync(manifestPath, 'utf8'), manifestPath);
    if (!manifest || typeof manifest !== 'object') {
      throw new Error(`Profile "${name}" must contain a JSONC object`);
    }
    if (!Array.isArray(manifest.files)) {
      throw new Error(`Profile "${name}" is missing a "files" array`);
    }
    if (manifest.harnesses) {
      for (const h of manifest.harnesses) assertHarness(h, name);
    }
    if (manifest.stacks !== undefined) {
      if (
        !Array.isArray(manifest.stacks) ||
        manifest.stacks.some(
          (s) =>
            !s ||
            typeof s.name !== 'string' ||
            !s.name ||
            (s.default !== undefined && typeof s.default !== 'boolean'),
        )
      ) {
        throw new Error(`Profile "${name}" has invalid "stacks" entries`);
      }
    }
    return { manifest: { ...manifest, name: manifest.name ?? name }, dir, userDefined: root === userRoot };
  }
  throw new Error(`Unknown profile "${name}". Available: ${listProfiles().join(', ') || '(none)'}`);
}

function assertHarness(value: string, profile: string): asserts value is Harness {
  if (!(HARNESSES as readonly string[]).includes(value)) {
    throw new Error(`Unknown harness "${value}" in profile "${profile}". Available: ${HARNESSES.join(', ')}`);
  }
}

export interface ResolvedProfile {
  name: string;
  description: string;
  harnesses: Harness[];
  rules: ResolvedRule[];
  chain: string[];
  /** True when the leaf profile was loaded from the user profiles directory. */
  userDefined: boolean;
  /** Stack options declared by this profile (or inherited from an extended layer). */
  stacks: StackSpec[];
  /** Selected stack slug (undefined when the profile has no stacks). */
  stack?: string;
  /** Default stack slug when --stack is omitted. */
  defaultStack?: string;
}

export interface ResolveProfileOptions {
  stack?: string;
}

interface StackOverlay {
  files: FileRule[];
}

function loadStackOverlay(profileDir: string, stack: string, layerName: string): StackOverlay | undefined {
  const overlayPath = path.join(profileDir, 'stacks', stack, 'profile.jsonc');
  if (!fs.existsSync(overlayPath)) return undefined;
  const overlay = parseJsonc<StackOverlay>(fs.readFileSync(overlayPath, 'utf8'), overlayPath);
  if (!overlay || typeof overlay !== 'object' || !Array.isArray(overlay.files)) {
    throw new Error(`Stack overlay "${stack}" in profile "${layerName}" is missing a "files" array`);
  }
  return overlay;
}

/** Resolve a profile and its `extends` chain, base layer first, child overrides last. */
export function resolveProfile(name: string, options: ResolveProfileOptions = {}): ResolvedProfile {
  const layers: Array<{ manifest: ProfileManifest; dir: string; userDefined: boolean }> = [];

  const visit = (current: string, stack: string[]) => {
    if (stack.includes(current)) {
      throw new Error(`Cyclic profile inheritance: ${[...stack, current].join(' -> ')}`);
    }
    const layer = loadManifest(current);
    for (const ext of layer.manifest.extends ?? []) visit(ext, [...stack, current]);
    layers.push(layer);
  };

  visit(name, []);

  // The leaf-most layer declaring `stacks` supplies the available options for the chain ([] opts out).
  let stackSpecs: StackSpec[] = [];
  for (const { manifest } of layers) {
    if (manifest.stacks) stackSpecs = manifest.stacks;
  }

  let selectedStack: string | undefined;
  if (options.stack !== undefined && stackSpecs.length === 0) {
    throw new Error(`Profile "${name}" does not support --stack.`);
  }
  if (stackSpecs.length > 0) {
    const defaultSpec = stackSpecs.find((s) => s.default) ?? stackSpecs[0];
    selectedStack = options.stack ?? defaultSpec.name;
    if (!stackSpecs.some((s) => s.name === selectedStack)) {
      throw new Error(
        `Unknown stack "${selectedStack}" for profile "${name}". Available: ${stackSpecs.map((s) => s.name).join(', ')}`,
      );
    }
  }

  const rules: ResolvedRule[] = [];
  const seen = new Set<string>();
  let description = '';
  let harnesses: Harness[] = [...HARNESSES];

  const pushRules = (profileName: string, dir: string, layerRules: FileRule[]) => {
    for (const rule of layerRules) {
      if (rule.harness) assertHarness(rule.harness, profileName);
      const sourcePath = path.join(dir, rule.source);
      if (!fs.existsSync(sourcePath)) {
        throw new Error(`Missing template "${rule.source}" for profile "${profileName}"`);
      }
      const resolved = { ...rule, profile: profileName, sourcePath };
      const key = `${rule.target}|${rule.strategy}|${rule.marker ?? profileName}|${sourcePath}`;
      if (!seen.has(key)) {
        seen.add(key);
        rules.push(resolved);
      }
    }
  };

  for (const { manifest, dir } of layers) {
    if (manifest.description) description = manifest.description;
    if (manifest.harnesses) harnesses = manifest.harnesses;
    pushRules(manifest.name, dir, manifest.files);
    if (selectedStack) {
      const overlay = loadStackOverlay(dir, selectedStack, manifest.name);
      if (overlay) pushRules(manifest.name, path.join(dir, 'stacks', selectedStack), overlay.files);
    }
  }

  const leaf = layers[layers.length - 1];
  return {
    name,
    description,
    harnesses,
    rules,
    chain: layers.map((layer) => layer.manifest.name),
    userDefined: leaf.userDefined,
    stacks: stackSpecs,
    stack: selectedStack,
    defaultStack: stackSpecs.length > 0 ? (stackSpecs.find((s) => s.default) ?? stackSpecs[0]).name : undefined,
  };
}
