import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { parse, printParseErrorCode, type ParseError } from 'jsonc-parser';
import { managedMarkers } from './merge.js';
import { listProfiles, resolveProfile, type ResolvedProfile } from './profiles.js';
import { HARNESSES, type CheckResult, type Harness } from './types.js';
import { PKG_VERSION } from './version.js';

const STATE_FILE = '.jg-reforge.json';
const RECOMMENDED_SCRIPTS = ['typecheck', 'test', 'build'] as const;

function parseJsonc(text: string): { value?: unknown; error?: string } {
  const errors: ParseError[] = [];
  const value = parse(text, errors, { allowTrailingComma: true });
  if (errors.length > 0) return { error: printParseErrorCode(errors[0].error) };
  return { value };
}

function checkJsonc(filePath: string, label: string): CheckResult {
  if (!fs.existsSync(filePath)) return { level: 'warn', message: `${label}: not present (${filePath})` };
  const { error } = parseJsonc(fs.readFileSync(filePath, 'utf8'));
  if (error) return { level: 'error', message: `${label}: invalid JSONC (${error})` };
  return { level: 'ok', message: `${label}: valid JSONC` };
}

function isOnPath(binary: string): boolean {
  const lookup = spawnSync(process.platform === 'win32' ? 'where' : 'which', [binary], {
    stdio: 'ignore',
  });
  return lookup.status === 0;
}

interface StateInfo {
  results: CheckResult[];
  profile?: ResolvedProfile;
  harnesses?: Harness[];
  stack?: string;
  version?: unknown;
}

function checkState(cwd: string): StateInfo {
  const results: CheckResult[] = [];
  const statePath = path.join(cwd, STATE_FILE);
  if (!fs.existsSync(statePath)) {
    results.push({ level: 'warn', message: `state: no ${STATE_FILE} (run \`jg-reforge --profile <name>\`)` });
    return { results };
  }

  const { value, error } = parseJsonc(fs.readFileSync(statePath, 'utf8'));
  if (error) {
    results.push({ level: 'error', message: `state: invalid JSONC in ${STATE_FILE} (${error})` });
    return { results };
  }
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    results.push({ level: 'error', message: `state: ${STATE_FILE} must contain a JSONC object` });
    return { results };
  }

  const state = value as { profile?: unknown; stack?: unknown; harnesses?: unknown; version?: unknown };
  if (typeof state.profile !== 'string' || !state.profile) {
    results.push({ level: 'error', message: `state: ${STATE_FILE} is missing a "profile" field` });
    return { results };
  }

  let stack: string | undefined;
  if (state.stack !== undefined) {
    if (typeof state.stack !== 'string' || !state.stack) {
      results.push({ level: 'error', message: `state: invalid "stack" in ${STATE_FILE}` });
      return { results };
    }
    stack = state.stack;
  }

  let harnesses: Harness[] | undefined;
  if (state.harnesses !== undefined) {
    if (
      !Array.isArray(state.harnesses) ||
      state.harnesses.some((h) => !(HARNESSES as readonly string[]).includes(h))
    ) {
      results.push({
        level: 'error',
        message: `state: invalid "harnesses" in ${STATE_FILE} (available: ${HARNESSES.join(', ')})`,
      });
    } else {
      harnesses = state.harnesses as Harness[];
    }
  }

  const available = listProfiles();
  if (!available.includes(state.profile)) {
    results.push({
      level: 'error',
      message: `state: unknown profile "${state.profile}". Available: ${available.join(', ') || '(none)'}`,
    });
    return { results, harnesses };
  }

  let resolved: ResolvedProfile;
  try {
    resolved = resolveProfile(state.profile, { stack });
  } catch (err) {
    results.push({ level: 'error', message: `profile "${state.profile}": ${(err as Error).message}` });
    return { results, harnesses };
  }

  results.push({
    level: 'ok',
    message: `state: profile ${state.profile}${resolved.stack ? ` (stack ${resolved.stack})` : ''}, harnesses ${(harnesses ?? [...HARNESSES]).join(', ')}`,
  });
  return { results, profile: resolved, harnesses, stack: resolved.stack, version: state.version };
}

function checkProfileFiles(cwd: string, profile: ResolvedProfile, harnesses: Harness[]): CheckResult[] {
  const results: CheckResult[] = [];
  const rules = profile.rules.filter((rule) => !rule.harness || harnesses.includes(rule.harness));
  const targets = [...new Set(rules.map((rule) => rule.target))];

  for (const target of targets) {
    const absolute = path.resolve(cwd, target);
    if (!fs.existsSync(absolute)) {
      results.push({ level: 'warn', message: `profile file: ${target} is missing (run \`jg-reforge update\`)` });
      continue;
    }

    const existing = fs.readFileSync(absolute, 'utf8');
    for (const rule of rules.filter((r) => r.target === target && r.strategy === 'append-markers')) {
      const style = path.basename(target).endsWith('.gitignore') ? 'hash' : 'html';
      const id = rule.marker ?? rule.profile;
      const markers = managedMarkers(id, style);
      if (!existing.includes(markers.begin) || !existing.includes(markers.end)) {
        results.push({
          level: 'warn',
          message: `profile file: ${target} is missing the "${id}" managed block (run \`jg-reforge update\`)`,
        });
      }
    }
  }

  if (results.length === 0) {
    results.push({ level: 'ok', message: `profile files: ${targets.length}/${targets.length} present` });
  }
  return results;
}

function checkConsistency(cwd: string, state: StateInfo): CheckResult[] {
  const results: CheckResult[] = [];

  if (state.version !== undefined && state.version !== PKG_VERSION) {
    results.push({
      level: 'warn',
      message: `consistency: .jg-reforge.json version ${String(state.version)} differs from installed ${PKG_VERSION} (run \`jg-reforge update\`)`,
    });
  }

  if (state.profile) {
    const declared = state.harnesses ?? [...HARNESSES];
    const scopedRules = state.profile.rules.filter((rule) => rule.harness);
    for (const harness of HARNESSES) {
      if (declared.includes(harness)) continue;
      const existing = [...new Set(scopedRules.filter((rule) => rule.harness === harness).map((rule) => rule.target))]
        .filter((target) => fs.existsSync(path.resolve(cwd, target)));
      if (existing.length > 0) {
        results.push({
          level: 'warn',
          message: `consistency: state excludes "${harness}" but ${existing.join(', ')} exist (re-run with --with ${[...declared, harness].join(',')} or remove them)`,
        });
      }
    }
  }

  return results;
}

function checkPackageScripts(cwd: string): CheckResult[] {
  const pkgPath = path.join(cwd, 'package.json');
  if (!fs.existsSync(pkgPath)) return [];

  const { value, error } = parseJsonc(fs.readFileSync(pkgPath, 'utf8'));
  if (error || !value || typeof value !== 'object' || Array.isArray(value)) {
    return [{ level: 'warn', message: 'package.json: invalid JSON; cannot check scripts' }];
  }
  const scripts = (value as { scripts?: unknown }).scripts;
  if (!scripts || typeof scripts !== 'object' || Array.isArray(scripts)) {
    return [{ level: 'warn', message: 'package.json: no scripts section' }];
  }

  const missing = RECOMMENDED_SCRIPTS.filter((name) => !(name in (scripts as Record<string, unknown>)));
  return missing.length > 0
    ? [{ level: 'warn', message: `package.json: missing scripts (${missing.join(', ')}) used by /verify and /web-check` }]
    : [{ level: 'ok', message: `package.json: ${RECOMMENDED_SCRIPTS.join(', ')} scripts present` }];
}

function checkStackDependencies(cwd: string, stack?: string): CheckResult[] {
  if (stack !== 'angular' && stack !== 'vanilla') return [];
  const expected = stack === 'angular' ? ['@angular/core', 'tailwindcss'] : ['typescript'];
  const label = `stack (${stack})`;
  const pkgPath = path.join(cwd, 'package.json');
  if (!fs.existsSync(pkgPath)) {
    return [{ level: 'warn', message: `${label}: package.json not found yet (expected ${expected.join(', ')})` }];
  }

  const { value, error } = parseJsonc(fs.readFileSync(pkgPath, 'utf8'));
  if (error || !value || typeof value !== 'object' || Array.isArray(value)) return [];

  const pkg = value as Record<string, unknown>;
  const deps = new Set<string>();
  for (const key of ['dependencies', 'devDependencies']) {
    const section = pkg[key];
    if (section && typeof section === 'object' && !Array.isArray(section)) {
      for (const name of Object.keys(section)) deps.add(name);
    }
  }

  const missing = expected.filter((name) => !deps.has(name));
  return missing.length > 0
    ? [{ level: 'warn', message: `${label}: missing package dependencies (${missing.join(', ')})` }]
    : [{ level: 'ok', message: `${label}: ${expected.join(', ')} in package.json` }];
}

export function runDoctor(cwd: string, harnesses?: Harness[], homeDir = os.homedir()): CheckResult[] {
  const stateInfo = checkState(cwd);
  const results = [...stateInfo.results];
  const activeHarnesses = harnesses ?? stateInfo.harnesses ?? [...HARNESSES];

  const major = Number(process.versions.node.split('.')[0]);
  results.push({
    level: major >= 20 ? 'ok' : 'error',
    message: `node ${process.versions.node} (requires >= 20)`,
  });

  if (activeHarnesses.includes('opencode')) {
    results.push({
      level: isOnPath('opencode') ? 'ok' : 'error',
      message: isOnPath('opencode') ? 'opencode: found on PATH' : 'opencode: not found on PATH',
    });
    results.push(checkJsonc(path.join(cwd, 'opencode.jsonc'), 'project opencode.jsonc'));
    results.push(checkJsonc(path.join(homeDir, '.config', 'opencode', 'opencode.json'), 'global opencode.json'));
  }

  if (activeHarnesses.includes('zed')) {
    results.push(checkJsonc(path.join(cwd, '.zed', 'settings.json'), 'project .zed/settings.json'));
    const globalZed = path.join(homeDir, '.config', 'zed', 'settings.json');
    results.push(checkJsonc(globalZed, 'global zed settings.json'));

    if (fs.existsSync(globalZed)) {
      const { value: settings, error } = parseJsonc(fs.readFileSync(globalZed, 'utf8'));
      if (!error && settings && typeof settings === 'object' && !Array.isArray(settings)) {
        const s = settings as Record<string, unknown>;
        const agent = (s.agent ?? {}) as Record<string, unknown>;
        const defaultModel = (agent.default_model ?? {}) as Record<string, unknown>;
        const servers = (s.agent_servers ?? {}) as Record<string, unknown>;
        const provider = defaultModel.provider;
        const acp = Object.keys(servers).some((key) => key.toLowerCase().includes('opencode'));

        if (provider === 'opencode' && acp) {
          results.push({
            level: 'ok',
            message: 'Zed ↔ OpenCode: API provider + ACP external agent both configured',
          });
        } else if (provider === 'opencode') {
          results.push({
            level: 'warn',
            message: 'Zed ↔ OpenCode: using OpenCode API provider (Zen/Go models); add OpenCode via `zed: acp registry` to run full OpenCode including custom providers',
          });
        } else if (acp) {
          results.push({ level: 'ok', message: 'Zed ↔ OpenCode: ACP external agent configured' });
        } else {
          results.push({
            level: 'warn',
            message: 'Zed ↔ OpenCode: no integration detected; run `zed: acp registry` or configure the OpenCode provider',
          });
        }
      }
    }
  }

  if (stateInfo.profile) {
    results.push(...checkProfileFiles(cwd, stateInfo.profile, activeHarnesses));
  }
  results.push(...checkConsistency(cwd, stateInfo));
  results.push(...checkPackageScripts(cwd));
  results.push(...checkStackDependencies(cwd, stateInfo.stack));

  return results;
}
