import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createProgram } from '../src/cli.js';

let tmp: string;

const run = (args: string[]) => createProgram().parseAsync(args, { from: 'user' });

beforeEach(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'jg-reforge-cli-'));
  vi.spyOn(console, 'log').mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
  fs.rmSync(tmp, { recursive: true, force: true });
});

describe('CLI --target', () => {
  it('bootstraps an external directory with root-level flags', async () => {
    await run(['--profile', 'web', '--target', tmp, '--yes']);
    expect(fs.existsSync(path.join(tmp, 'AGENTS.md'))).toBe(true);
    expect(fs.existsSync(path.join(tmp, '.jg-reforge.json'))).toBe(true);
    expect(fs.readFileSync(path.join(tmp, 'AGENTS.md'), 'utf8')).toContain('<!-- jg-reforge:begin:web -->');
    expect(fs.existsSync(path.join(process.cwd(), '.opencode', 'commands', 'web-check.md'))).toBe(false);
  });

  it('supports the init subcommand with --profile and --target', async () => {
    await run(['init', '--profile', 'base', '--target', tmp, '--yes']);
    expect(fs.existsSync(path.join(tmp, '.zed', 'settings.json'))).toBe(true);
    expect(JSON.parse(fs.readFileSync(path.join(tmp, '.jg-reforge.json'), 'utf8')).profile).toBe('base');
  });

  it('reads state from --target for update and doctor', async () => {
    await run(['init', '--profile', 'base', '--target', tmp, '--yes']);
    await run(['update', '--target', tmp, '--dry-run']);
    expect(fs.readFileSync(path.join(tmp, '.jg-reforge.json'), 'utf8')).toContain('"profile": "base"');
    await expect(run(['doctor', '--target', tmp])).resolves.toBeDefined();
  });
});
