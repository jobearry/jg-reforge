import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { applyPlan, buildPlan } from '../src/engine.js';
import { runDoctor } from '../src/doctor.js';
import { PKG_VERSION } from '../src/version.js';

let tmp: string;
let home: string;
let bin: string;
let originalPath: string | undefined;

const writeState = (content: string) => fs.writeFileSync(path.join(tmp, '.jg-reforge.json'), content, 'utf8');

beforeEach(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'jg-reforge-doctor-'));
  home = fs.mkdtempSync(path.join(os.tmpdir(), 'jg-reforge-home-'));
  bin = fs.mkdtempSync(path.join(os.tmpdir(), 'jg-reforge-bin-'));
  const fakeOpencode = path.join(bin, 'opencode');
  fs.writeFileSync(fakeOpencode, '#!/bin/sh\nexit 0\n', 'utf8');
  fs.chmodSync(fakeOpencode, 0o755);
  originalPath = process.env.PATH;
  process.env.PATH = `${bin}:${originalPath ?? ''}`;
});

afterEach(() => {
  if (originalPath === undefined) delete process.env.PATH;
  else process.env.PATH = originalPath;
  fs.rmSync(tmp, { recursive: true, force: true });
  fs.rmSync(home, { recursive: true, force: true });
  fs.rmSync(bin, { recursive: true, force: true });
});

describe('doctor', () => {
  it('warns about missing state and reports a healthy bootstrapped project', () => {
    const empty = runDoctor(tmp, ['zed', 'opencode'], home);
    expect(empty.some((r) => r.level === 'warn' && r.message.includes('no .jg-reforge.json'))).toBe(true);

    applyPlan(buildPlan({ cwd: tmp, profile: 'base', harnesses: ['zed', 'opencode'] }));
    writeState('{ "profile": "base", "harnesses": ["zed", "opencode"], "version": "0.1.0" }\n');
    fs.writeFileSync(
      path.join(tmp, 'package.json'),
      JSON.stringify({ scripts: { typecheck: 'tsc --noEmit', test: 'vitest run', build: 'tsc' } }),
    );

    const results = runDoctor(tmp, ['zed', 'opencode'], home);
    expect(results.some((r) => r.level === 'error')).toBe(false);
    expect(results.some((r) => r.level === 'ok' && r.message.includes('state: profile base'))).toBe(true);
    expect(results.some((r) => r.level === 'ok' && r.message.includes('profile files: 5/5 present'))).toBe(true);
    expect(results.some((r) => r.level === 'ok' && r.message.includes('typecheck, test, build scripts present'))).toBe(true);
  });

  it('flags invalid or unknown profile state as errors', () => {
    writeState('{ bad');
    expect(runDoctor(tmp, ['zed'], home).some((r) => r.level === 'error' && r.message.includes('invalid JSONC'))).toBe(true);

    writeState('{}');
    expect(runDoctor(tmp, ['zed'], home).some((r) => r.level === 'error' && r.message.includes('missing a "profile"'))).toBe(true);

    writeState('{ "profile": "nope" }');
    expect(runDoctor(tmp, ['zed'], home).some((r) => r.level === 'error' && r.message.includes('unknown profile'))).toBe(true);

    writeState('{ "profile": "base", "harnesses": ["unknown"] }');
    expect(runDoctor(tmp, ['zed'], home).some((r) => r.level === 'error' && r.message.includes('invalid "harnesses"'))).toBe(true);
  });

  it('warns about missing generated files and managed blocks', () => {
    applyPlan(buildPlan({ cwd: tmp, profile: 'base', harnesses: ['zed', 'opencode'] }));
    writeState('{ "profile": "base" }');
    fs.unlinkSync(path.join(tmp, '.opencode', 'commands', 'verify.md'));
    fs.writeFileSync(path.join(tmp, '.gitignore'), '# jg-reforge:begin:base\norphan\n');

    const results = runDoctor(tmp, ['zed', 'opencode'], home);
    expect(results.some((r) => r.level === 'warn' && r.message.includes('.opencode/commands/verify.md is missing'))).toBe(true);
    expect(results.some((r) => r.level === 'warn' && r.message.includes('missing the "base" managed block'))).toBe(true);
  });

  it('warns about missing recommended package scripts', () => {
    fs.writeFileSync(path.join(tmp, 'package.json'), JSON.stringify({ scripts: { test: 'vitest run' } }));
    const results = runDoctor(tmp, ['zed'], home);
    expect(results.some((r) => r.level === 'warn' && r.message.includes('missing scripts (typecheck, build)'))).toBe(true);
  });

  it('warns on version drift and harness/state inconsistencies', () => {
    applyPlan(buildPlan({ cwd: tmp, profile: 'base', harnesses: ['zed', 'opencode'] }));
    writeState(`{ "profile": "base", "harnesses": ["opencode"], "version": "0.0.1" }\n`);

    const results = runDoctor(tmp, ['opencode'], home);
    expect(results.some((r) => r.level === 'warn' && r.message.includes(`version 0.0.1 differs from installed ${PKG_VERSION}`))).toBe(true);
    expect(results.some((r) => r.level === 'warn' && r.message.includes('state excludes "zed" but .zed/settings.json exist'))).toBe(true);
    expect(results.some((r) => r.level === 'error')).toBe(false);
  });

  it('respects harness filtering and detects Zed/OpenCode ACP integration', () => {
    const zedConfig = path.join(home, '.config', 'zed', 'settings.json');
    fs.mkdirSync(path.dirname(zedConfig), { recursive: true });
    fs.writeFileSync(
      zedConfig,
      '{\n  // keep me\n  "agent": { "default_model": { "provider": "opencode" } },\n  "agent_servers": { "opencode": { "command": "opencode" } }\n}\n',
    );

    const zedOnly = runDoctor(tmp, ['zed'], home);
    expect(zedOnly.some((r) => r.message.startsWith('opencode:'))).toBe(false);
    expect(zedOnly.some((r) => r.level === 'ok' && r.message.includes('API provider + ACP external agent'))).toBe(true);
  });
});
