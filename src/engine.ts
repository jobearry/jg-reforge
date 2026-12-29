import fs from 'node:fs';
import path from 'node:path';
import { appendWithMarkers, mergeJsoncPreserving, renderTemplate } from './merge.js';
import { resolveProfile } from './profiles.js';
import type { Action, ApplySummary, Harness, Plan } from './types.js';

export interface BuildOptions {
  cwd: string;
  profile: string;
  stack?: string;
  harnesses: Harness[];
  variables?: Record<string, string>;
  force?: boolean;
}

export interface ApplyResult {
  summary: ApplySummary;
  rolledBack: boolean;
  error?: string;
}

function readIfExists(filePath: string): string | undefined {
  try {
    return fs.readFileSync(filePath, 'utf8');
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') return undefined;
    throw err;
  }
}

/** Resolve templates and compute the exact set of file actions, without writing anything. */
export function buildPlan(options: BuildOptions): Plan {
  const { cwd, profile, harnesses, force = false } = options;
  const resolved = resolveProfile(profile, { stack: options.stack });
  const variables = {
    projectName: path.basename(path.resolve(cwd)),
    profile,
    ...(resolved.stack ? { stack: resolved.stack } : {}),
    ...options.variables,
  };
  const rules = resolved.rules.filter((rule) => !rule.harness || harnesses.includes(rule.harness));

  // Multiple layers can touch the same target in order (e.g. base creates AGENTS.md,
  // web appends its own managed section). Track the virtual file state between rules.
  const virtual = new Map<string, string | undefined>();
  const actions: Action[] = rules.map((rule) => {
    const absolute = path.resolve(cwd, rule.target);
    const before = virtual.has(absolute) ? virtual.get(absolute) : readIfExists(absolute);
    const rendered = renderTemplate(fs.readFileSync(rule.sourcePath, 'utf8'), variables);
    const base = { rule, target: rule.target, before };
    let action: Action;

    if (rule.strategy === 'create-only') {
      action = before !== undefined
        ? { ...base, status: 'unchanged', reason: 'already exists (create-only)' }
        : { ...base, status: 'create', after: rendered };
    } else if (rule.strategy === 'overwrite') {
      action = before !== undefined && !force
        ? { ...base, status: 'conflict', reason: 'file exists and strategy is overwrite (use --force)' }
        : { ...base, status: before !== undefined ? 'overwrite' : 'create', after: rendered };
    } else if (rule.strategy === 'merge-jsonc') {
      if (before === undefined) {
        action = { ...base, status: 'create', after: rendered };
      } else {
        const result = mergeJsoncPreserving(before, rendered);
        if (!result.ok) {
          action = force
            ? { ...base, status: 'overwrite', after: rendered, reason: result.error }
            : { ...base, status: 'conflict', reason: result.error };
        } else {
          action = result.changed
            ? { ...base, status: 'merge', after: result.content }
            : { ...base, status: 'unchanged', reason: 'all keys already present' };
        }
      }
    } else {
      // append-markers
      const style = path.basename(rule.target).endsWith('.gitignore') ? 'hash' : 'html';
      const id = rule.marker ?? rule.profile;
      const result = appendWithMarkers(before ?? '', rendered, id, style);
      if (!result.ok) {
        const clean = appendWithMarkers('', rendered, id, style);
        action = force
          ? { ...base, status: 'overwrite', after: clean.ok ? clean.content : rendered, reason: result.error }
          : { ...base, status: 'conflict', reason: result.error };
      } else {
        action = result.changed
          ? { ...base, status: before === undefined ? 'create' : 'append', after: result.content }
          : { ...base, status: 'unchanged', reason: 'managed block already up to date' };
      }
    }

    if (action.status === 'create' || action.status === 'merge' || action.status === 'append' || action.status === 'overwrite') {
      virtual.set(absolute, action.after);
    }
    return action;
  });

  return { cwd, profile, stack: resolved.stack, harnesses, actions, variables };
}

export function emptySummary(): ApplySummary {
  return { created: 0, merged: 0, appended: 0, overwritten: 0, unchanged: 0, skipped: 0, conflicts: 0 };
}

function writeAtomic(absolutePath: string, content: string): void {
  fs.mkdirSync(path.dirname(absolutePath), { recursive: true });
  const tmp = `${absolutePath}.jg-reforge-${process.pid}.tmp`;
  try {
    fs.writeFileSync(tmp, content, 'utf8');
    fs.renameSync(tmp, absolutePath);
  } catch (err) {
    try {
      fs.unlinkSync(tmp);
    } catch {
      // ignore cleanup failure
    }
    throw err;
  }
}

/** Apply a plan with rollback on write failure. */
export function applyPlan(plan: Plan): ApplyResult {
  const summary = emptySummary();
  const backups: Array<{ absolutePath: string; before?: string }> = [];

  const rollback = () => {
    for (const { absolutePath, before } of backups.reverse()) {
      if (before === undefined) {
        try {
          fs.unlinkSync(absolutePath);
        } catch {
          // ignore
        }
      } else {
        writeAtomic(absolutePath, before);
      }
    }
  };

  for (const action of plan.actions) {
    switch (action.status) {
      case 'unchanged':
        summary.unchanged++;
        continue;
      case 'skip-existing':
        summary.skipped++;
        continue;
      case 'conflict':
        summary.conflicts++;
        continue;
      case 'create':
      case 'merge':
      case 'append':
      case 'overwrite':
        break;
    }

    const absolutePath = path.resolve(plan.cwd, action.target);
    try {
      writeAtomic(absolutePath, action.after ?? '');
      backups.push({ absolutePath, before: action.before });
      if (action.status === 'create') summary.created++;
      else if (action.status === 'merge') summary.merged++;
      else if (action.status === 'append') summary.appended++;
      else summary.overwritten++;
    } catch (err) {
      rollback();
      return {
        summary,
        rolledBack: true,
        error: `Failed writing ${action.target}: ${(err as Error).message}`,
      };
    }
  }

  return { summary, rolledBack: false };
}
