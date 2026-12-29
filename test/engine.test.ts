import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { applyPlan, buildPlan } from '../src/engine.js';
import { formatSummary, planSummary } from '../src/diff.js';
import { listProfiles, resolveProfile } from '../src/profiles.js';

let tmp: string;

beforeEach(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'jg-reforge-test-'));
});

afterEach(() => {
  fs.rmSync(tmp, { recursive: true, force: true });
});

describe('profiles', () => {
  it('lists built-in profiles and resolves inheritance', () => {
    expect(listProfiles()).toEqual(['base', 'desktop', 'mobile', 'web']);
    const web = resolveProfile('web');
    expect(web.chain).toEqual(['base', 'web']);
    expect(web.rules.some((r) => r.target === 'AGENTS.md')).toBe(true);
    expect(web.rules.some((r) => r.target === '.opencode/skills/web-conventions/SKILL.md')).toBe(true);
    expect(resolveProfile('desktop').chain).toEqual(['base', 'web', 'desktop']);
    expect(resolveProfile('mobile').chain).toEqual(['base', 'web', 'mobile']);
  });
});

describe('plan/apply engine', () => {
  it('creates the base harness and is idempotent', () => {
    const first = buildPlan({ cwd: tmp, profile: 'base', harnesses: ['zed', 'opencode'] });
    expect(first.actions.every((a) => a.status === 'create')).toBe(true);
    const applied = applyPlan(first);
    expect(applied.rolledBack).toBe(false);
    expect(applied.summary.conflicts).toBe(0);

    for (const file of ['AGENTS.md', '.gitignore', 'opencode.jsonc', '.zed/settings.json', '.opencode/commands/verify.md']) {
      expect(fs.existsSync(path.join(tmp, file))).toBe(true);
    }

    const second = buildPlan({ cwd: tmp, profile: 'base', harnesses: ['zed', 'opencode'] });
    expect(second.actions.every((a) => a.status === 'unchanged')).toBe(true);
    expect(applyPlan(second).summary.created).toBe(0);
  });

  it('preserves user edits in JSONC files on re-apply', () => {
    applyPlan(buildPlan({ cwd: tmp, profile: 'base', harnesses: ['zed', 'opencode'] }));

    const configPath = path.join(tmp, 'opencode.jsonc');
    fs.writeFileSync(configPath, `{\n  // my comment\n  "$schema": "https://opencode.ai/config.json",\n  "model": "my/custom-model"\n}\n`);
    const zedPath = path.join(tmp, '.zed', 'settings.json');
    fs.writeFileSync(zedPath, `{\n  // personal\n  "tab_size": 4,\n  "theme": "Ayu Dark"\n}\n`);

    const plan = buildPlan({ cwd: tmp, profile: 'base', harnesses: ['zed', 'opencode'] });
    expect(applyPlan(plan).rolledBack).toBe(false);
    expect(fs.readFileSync(configPath, 'utf8')).toContain('// my comment');
    expect(fs.readFileSync(configPath, 'utf8')).toContain('"model": "my/custom-model"');
    const zed = fs.readFileSync(zedPath, 'utf8');
    expect(zed).toContain('// personal');
    expect(zed).toContain('"tab_size": 4');
    expect(zed).toContain('"theme": "Ayu Dark"');
    expect(zed).toContain('"format_on_save": "on"');
  });

  it('composes web on top of base via managed blocks', () => {
    applyPlan(buildPlan({ cwd: tmp, profile: 'base', harnesses: ['zed', 'opencode'] }));
    const webPlan = buildPlan({ cwd: tmp, profile: 'web', harnesses: ['zed', 'opencode'] });
    expect(webPlan.stack).toBe('angular');
    expect(applyPlan(webPlan).rolledBack).toBe(false);

    const agents = fs.readFileSync(path.join(tmp, 'AGENTS.md'), 'utf8');
    expect(agents).toContain('<!-- jg-reforge:begin:base -->');
    expect(agents).toContain('<!-- jg-reforge:begin:web -->');
    expect(agents).toContain('Web profile conventions');
    expect(agents).toContain('## Project notes');

    const gitignore = fs.readFileSync(path.join(tmp, '.gitignore'), 'utf8');
    expect(gitignore).toContain('# jg-reforge:begin:base');
    expect(gitignore).toContain('# jg-reforge:begin:web');
    expect(gitignore).toContain('node_modules/');
    expect(gitignore).toContain('.vite/');

    // Re-running web is a no-op.
    expect(buildPlan({ cwd: tmp, profile: 'web', harnesses: ['zed', 'opencode'] }).actions.every((a) => a.status === 'unchanged')).toBe(true);
  });

  it('layers desktop and mobile on top of web with their own managed blocks', () => {
    for (const profile of ['desktop', 'mobile'] as const) {
      const plan = buildPlan({ cwd: tmp, profile, harnesses: ['zed', 'opencode'] });
      expect(applyPlan(plan).rolledBack).toBe(false);
      const agents = fs.readFileSync(path.join(tmp, 'AGENTS.md'), 'utf8');
      const gitignore = fs.readFileSync(path.join(tmp, '.gitignore'), 'utf8');
      expect(agents).toContain(`<!-- jg-reforge:begin:${profile} -->`);
      expect(gitignore).toContain(`# jg-reforge:begin:${profile}`);
      expect(buildPlan({ cwd: tmp, profile, harnesses: ['zed', 'opencode'] }).actions.every((a) => a.status === 'unchanged')).toBe(true);
    }
  });

  it('filters files by harness selection', () => {
    const plan = buildPlan({ cwd: tmp, profile: 'web', harnesses: ['zed'] });
    expect(plan.actions.some((a) => a.target === '.zed/settings.json')).toBe(true);
    expect(plan.actions.some((a) => a.target === 'opencode.jsonc')).toBe(false);
    expect(plan.actions.some((a) => a.target === '.opencode/commands/verify.md')).toBe(false);
  });

  it('reports conflicts on orphan markers and overwrites them with force', () => {
    fs.writeFileSync(path.join(tmp, '.gitignore'), '# jg-reforge:begin:base\norphan\n');

    const conflicted = buildPlan({ cwd: tmp, profile: 'base', harnesses: ['opencode'] });
    expect(planSummary(conflicted).conflicts).toBe(1);
    expect(formatSummary(planSummary(conflicted))).toContain('1 conflicts');
    expect(applyPlan(conflicted).summary.conflicts).toBe(1);
    expect(fs.readFileSync(path.join(tmp, '.gitignore'), 'utf8')).toContain('orphan');

    const forced = buildPlan({ cwd: tmp, profile: 'base', harnesses: ['opencode'], force: true });
    expect(planSummary(forced).overwritten).toBe(1);
    expect(applyPlan(forced).rolledBack).toBe(false);
    const gitignore = fs.readFileSync(path.join(tmp, '.gitignore'), 'utf8');
    expect(gitignore).not.toContain('orphan');
    expect(gitignore).toContain('# jg-reforge:begin:base');
    expect(gitignore).toContain('# jg-reforge:end:base');
    expect(gitignore).toContain('node_modules/');
  });
});

describe('frontend stacks', () => {
  it('declares angular (default) and vanilla stacks on web', () => {
    const web = resolveProfile('web');
    expect(web.stacks.map((s) => s.name)).toEqual(['angular', 'vanilla']);
    expect(web.defaultStack).toBe('angular');
    expect(web.stack).toBe('angular');
    expect(resolveProfile('web', { stack: 'vanilla' }).stack).toBe('vanilla');
    expect(resolveProfile('base').stack).toBeUndefined();
  });

  it('applies the Angular + Tailwind CSS stack by default and is idempotent', () => {
    const plan = buildPlan({ cwd: tmp, profile: 'web', harnesses: ['zed', 'opencode'] });
    expect(plan.stack).toBe('angular');
    expect(applyPlan(plan).rolledBack).toBe(false);

    const agents = fs.readFileSync(path.join(tmp, 'AGENTS.md'), 'utf8');
    expect(agents).toContain('<!-- jg-reforge:begin:web-stack -->');
    expect(agents).toContain('## Frontend stack: Angular + Tailwind CSS');
    expect(agents).not.toContain('Frontend stack: Vanilla TypeScript');

    const gitignore = fs.readFileSync(path.join(tmp, '.gitignore'), 'utf8');
    expect(gitignore).toContain('# jg-reforge:begin:web-stack');
    expect(gitignore).toContain('.angular/');

    expect(fs.existsSync(path.join(tmp, '.opencode', 'commands', 'angular-feature.md'))).toBe(true);
    expect(fs.existsSync(path.join(tmp, '.opencode', 'skills', 'angular-tailwind', 'SKILL.md'))).toBe(true);
    expect(fs.existsSync(path.join(tmp, '.opencode', 'commands', 'vanilla-module.md'))).toBe(false);

    const second = buildPlan({ cwd: tmp, profile: 'web', harnesses: ['zed', 'opencode'] });
    expect(second.actions.every((a) => a.status === 'unchanged')).toBe(true);
  });

  it('applies the Vanilla TypeScript stack when requested', () => {
    const plan = buildPlan({ cwd: tmp, profile: 'web', stack: 'vanilla', harnesses: ['zed', 'opencode'] });
    expect(plan.stack).toBe('vanilla');
    expect(plan.variables.stack).toBe('vanilla');
    expect(applyPlan(plan).rolledBack).toBe(false);

    const agents = fs.readFileSync(path.join(tmp, 'AGENTS.md'), 'utf8');
    expect(agents).toContain('## Frontend stack: Vanilla TypeScript');
    expect(agents).toContain('Always write TypeScript');
    expect(agents).not.toContain('Frontend stack: Angular');

    const gitignore = fs.readFileSync(path.join(tmp, '.gitignore'), 'utf8');
    expect(gitignore).toContain('*.tsbuildinfo');
    expect(gitignore).not.toContain('.angular/');

    expect(fs.existsSync(path.join(tmp, '.opencode', 'commands', 'vanilla-module.md'))).toBe(true);
    expect(fs.existsSync(path.join(tmp, '.opencode', 'skills', 'vanilla-typescript', 'SKILL.md'))).toBe(true);
    expect(fs.existsSync(path.join(tmp, '.opencode', 'commands', 'angular-feature.md'))).toBe(false);

    const second = buildPlan({ cwd: tmp, profile: 'web', stack: 'vanilla', harnesses: ['zed', 'opencode'] });
    expect(second.actions.every((a) => a.status === 'unchanged')).toBe(true);
  });

  it('replaces the stack managed block when switching stacks', () => {
    applyPlan(buildPlan({ cwd: tmp, profile: 'web', stack: 'angular', harnesses: ['zed', 'opencode'] }));
    applyPlan(buildPlan({ cwd: tmp, profile: 'web', stack: 'vanilla', harnesses: ['zed', 'opencode'] }));

    const agents = fs.readFileSync(path.join(tmp, 'AGENTS.md'), 'utf8');
    expect(agents.split('<!-- jg-reforge:begin:web-stack -->').length - 1).toBe(1);
    expect(agents).toContain('Frontend stack: Vanilla TypeScript');
    expect(agents).not.toContain('Frontend stack: Angular');
    expect(agents).toContain('Web profile conventions');

    const gitignore = fs.readFileSync(path.join(tmp, '.gitignore'), 'utf8');
    expect(gitignore).toContain('*.tsbuildinfo');
    expect(gitignore).not.toContain('.angular/');
  });

  it('inherits stacks on desktop/mobile and filters stack files by harness', () => {
    const desktop = buildPlan({ cwd: tmp, profile: 'desktop', stack: 'vanilla', harnesses: ['zed'] });
    expect(desktop.stack).toBe('vanilla');
    expect(desktop.actions.some((a) => a.target === '.opencode/commands/vanilla-module.md')).toBe(false);
    expect(desktop.actions.some((a) => a.target === '.opencode/commands/angular-feature.md')).toBe(false);
    expect(desktop.actions.some((a) => a.target === '.zed/settings.json')).toBe(true);
    expect(applyPlan(desktop).rolledBack).toBe(false);
    const agents = fs.readFileSync(path.join(tmp, 'AGENTS.md'), 'utf8');
    expect(agents).toContain('Frontend stack: Vanilla TypeScript');
    expect(agents).toContain('<!-- jg-reforge:begin:desktop -->');
  });

  it('rejects unknown stacks and stacks on profiles without stacks', () => {
    expect(() => buildPlan({ cwd: tmp, profile: 'web', stack: 'react', harnesses: ['zed'] })).toThrow(
      /Unknown stack "react" for profile "web".*angular, vanilla/,
    );
    expect(() => buildPlan({ cwd: tmp, profile: 'base', stack: 'angular', harnesses: ['zed'] })).toThrow(
      /Profile "base" does not support --stack/,
    );
  });
});
