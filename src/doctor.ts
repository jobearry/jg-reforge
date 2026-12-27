import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { parse, printParseErrorCode, type ParseError } from 'jsonc-parser';
import type { CheckResult, Harness } from './types.js';

function checkJsonc(filePath: string, label: string): CheckResult {
  if (!fs.existsSync(filePath)) return { level: 'warn', message: `${label}: not present (${filePath})` };
  const errors: ParseError[] = [];
  parse(fs.readFileSync(filePath, 'utf8'), errors, { allowTrailingComma: true });
  if (errors.length > 0) {
    return { level: 'error', message: `${label}: invalid JSONC (${printParseErrorCode(errors[0].error)})` };
  }
  return { level: 'ok', message: `${label}: valid JSONC` };
}

function isOnPath(binary: string): boolean {
  const lookup = spawnSync(process.platform === 'win32' ? 'where' : 'which', [binary], {
    stdio: 'ignore',
  });
  return lookup.status === 0;
}

export function runDoctor(cwd: string, harnesses: Harness[] = ['zed', 'opencode']): CheckResult[] {
  const results: CheckResult[] = [];
  const major = Number(process.versions.node.split('.')[0]);
  results.push({
    level: major >= 20 ? 'ok' : 'error',
    message: `node ${process.versions.node} (requires >= 20)`,
  });

  if (harnesses.includes('opencode')) {
    results.push({
      level: isOnPath('opencode') ? 'ok' : 'error',
      message: isOnPath('opencode') ? 'opencode: found on PATH' : 'opencode: not found on PATH',
    });
    results.push(checkJsonc(path.join(cwd, 'opencode.jsonc'), 'project opencode.jsonc'));
    results.push(checkJsonc(path.join(os.homedir(), '.config', 'opencode', 'opencode.json'), 'global opencode.json'));
  }

  if (harnesses.includes('zed')) {
    results.push(checkJsonc(path.join(cwd, '.zed', 'settings.json'), 'project .zed/settings.json'));
    const globalZed = path.join(os.homedir(), '.config', 'zed', 'settings.json');
    results.push(checkJsonc(globalZed, 'global zed settings.json'));

    if (fs.existsSync(globalZed)) {
      const errors: ParseError[] = [];
      const settings = parse(fs.readFileSync(globalZed, 'utf8'), errors, { allowTrailingComma: true });
      if (!errors.length && settings && typeof settings === 'object') {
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

  return results;
}
