import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { listProfiles, resolveProfile } from '../src/profiles.js';
import { applyPlan, buildPlan } from '../src/engine.js';

let tmp: string;
let customRoot: string;
let originalEnv: string | undefined;

beforeEach(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'jg-reforge-custom-'));
  customRoot = path.join(tmp, 'user-profiles');
  originalEnv = process.env.JG_REFORGE_PROFILES_DIR;
  process.env.JG_REFORGE_PROFILES_DIR = customRoot;
});

afterEach(() => {
  if (originalEnv === undefined) delete process.env.JG_REFORGE_PROFILES_DIR;
  else process.env.JG_REFORGE_PROFILES_DIR = originalEnv;
  fs.rmSync(tmp, { recursive: true, force: true });
});

function writeCustomProfile(name: string, manifest: string, files: Record<string, string>) {
  const dir = path.join(customRoot, name);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'profile.jsonc'), manifest, 'utf8');
  for (const [relative, content] of Object.entries(files)) {
    const target = path.join(dir, relative);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, content, 'utf8');
  }
}

describe('custom user profiles', () => {
  it('lists and resolves a user profile extending a built-in layer', () => {
    writeCustomProfile(
      'api',
      `{
        "name": "api",
        "description": "Custom API service conventions",
        "extends": ["base"],
        "files": [
          { "source": "files/AGENTS-api.md", "target": "AGENTS.md", "strategy": "append-markers" }
        ]
      }
`,
      { 'files/AGENTS-api.md': '## API conventions\n\n- Keep handlers small.\n' },
    );

    expect(listProfiles()).toContain('api');
    const resolved = resolveProfile('api');
    expect(resolved.chain).toEqual(['base', 'api']);
    expect(resolved.userDefined).toBe(true);
    expect(resolved.description).toBe('Custom API service conventions');

    const target = path.join(tmp, 'project');
    fs.mkdirSync(target);
    expect(applyPlan(buildPlan({ cwd: target, profile: 'api', harnesses: ['zed', 'opencode'] })).rolledBack).toBe(false);
    expect(fs.readFileSync(path.join(target, 'AGENTS.md'), 'utf8')).toContain('<!-- jg-reforge:begin:api -->');
    expect(fs.readFileSync(path.join(target, 'AGENTS.md'), 'utf8')).toContain('## API conventions');
  });

  it('prevents built-in profiles from being shadowed and detects cycles', () => {
    writeCustomProfile(
      'base',
      '{ "name": "base", "description": "shadow", "files": [] }',
      {},
    );
    expect(resolveProfile('base').userDefined).toBe(false);

    writeCustomProfile('loop-a', '{ "extends": ["loop-b"], "files": [] }', {});
    writeCustomProfile('loop-b', '{ "extends": ["loop-a"], "files": [] }', {});
    expect(() => resolveProfile('loop-a')).toThrow(/Cyclic profile inheritance/);
  });
});
