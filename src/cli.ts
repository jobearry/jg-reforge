import fs from 'node:fs';
import path from 'node:path';
import { Command } from 'commander';
import * as clack from '@clack/prompts';
import { parse, printParseErrorCode, type ParseError } from 'jsonc-parser';
import { applyPlan, buildPlan } from './engine.js';
import { formatPlan, formatSummary, planSummary } from './diff.js';
import { runDoctor } from './doctor.js';
import { mergeJsoncPreserving } from './merge.js';
import { listProfiles, resolveProfile } from './profiles.js';
import { HARNESSES, type Harness } from './types.js';

const STATE_FILE = '.jg-reforge.json';
const PKG_VERSION = (
  JSON.parse(fs.readFileSync(new URL('../package.json', import.meta.url), 'utf8')) as { version: string }
).version;

interface InitFlags {
  profile?: string;
  with?: string;
  target?: string;
  dryRun?: boolean;
  force?: boolean;
  yes?: boolean;
}

/** Commander parses shared flags on the root command, so read them with parent options merged. */
function globals(command: Command): Record<string, unknown> {
  return command.optsWithGlobals() as Record<string, unknown>;
}

const interactive = () => Boolean(process.stdin.isTTY && process.stdout.isTTY);

function parseHarnesses(value?: string): Harness[] | undefined {
  if (value === undefined) return undefined;
  const items = value
    .split(',')
    .map((item) => item.trim().toLowerCase())
    .filter(Boolean);
  for (const item of items) {
    if (!(HARNESSES as readonly string[]).includes(item)) {
      throw new Error(`Unknown harness "${item}". Available: ${HARNESSES.join(', ')}`);
    }
  }
  return [...new Set(items)] as Harness[];
}

async function resolveInitOptions(flags: InitFlags): Promise<{ profile: string; harnesses: Harness[] }> {
  let profile = flags.profile;
  let harnesses = parseHarnesses(flags.with);

  if (!profile) {
    if (!interactive()) {
      throw new Error('Missing --profile <name>. Available profiles: ' + listProfiles().join(', '));
    }
    const available = listProfiles();
    const chosen = await clack.select({
      message: 'Choose a project profile',
      options: available.map((name) => ({ value: name, label: name })),
    });
    if (clack.isCancel(chosen)) {
      clack.cancel('Cancelled.');
      process.exit(0);
    }
    profile = chosen as string;
  }

  if (!harnesses) {
    if (!interactive()) {
      harnesses = [...HARNESSES];
    } else {
      const chosen = await clack.multiselect({
        message: 'Which harnesses should be configured?',
        options: HARNESSES.map((name) => ({ value: name, label: name })),
        initialValues: [...HARNESSES],
        required: true,
      });
      if (clack.isCancel(chosen)) {
        clack.cancel('Cancelled.');
        process.exit(0);
      }
      harnesses = chosen as Harness[];
    }
  }

  return { profile, harnesses };
}

function writeState(cwd: string, profile: string, harnesses: Harness[]): void {
  const target = path.join(cwd, STATE_FILE);
  const state = JSON.stringify({ profile, harnesses, version: PKG_VERSION }, null, 2) + '\n';
  let content = state;
  if (fs.existsSync(target)) {
    const merged = mergeJsoncPreserving(fs.readFileSync(target, 'utf8'), state);
    if (merged.ok) content = merged.content;
  }
  fs.writeFileSync(target, content, 'utf8');
}

async function initCommand(flags: InitFlags): Promise<void> {
  const cwd = path.resolve(flags.target ?? process.cwd());
  const { profile, harnesses } = await resolveInitOptions(flags);

  if (interactive()) {
    clack.intro(`jg-reforge — ${profile}`);
  }

  let plan = buildPlan({ cwd, profile, harnesses, force: flags.force });
  let summary = planSummary(plan);
  console.log(formatPlan(plan));

  if (flags.dryRun) {
    console.log(`Dry run — no files written. (${formatSummary(summary)})`);
    return;
  }

  if (interactive() && !flags.yes) {
    if (summary.conflicts > 0 && !flags.force) {
      const overwrite = await clack.confirm({
        message: `${summary.conflicts} file(s) conflict. Overwrite them to apply a clean plan?`,
      });
      if (clack.isCancel(overwrite)) {
        clack.cancel('Cancelled.');
        process.exit(0);
      }
      if (overwrite) {
        plan = buildPlan({ cwd, profile, harnesses, force: true });
        summary = planSummary(plan);
        console.log(formatPlan(plan));
      }
    }

    const confirm = await clack.confirm({ message: `Apply these changes? (${formatSummary(summary)})` });
    if (clack.isCancel(confirm) || !confirm) {
      clack.cancel('Cancelled.');
      process.exit(0);
    }
  }

  const result = applyPlan(plan);
  if (result.rolledBack) {
    throw new Error(`${result.error} (all changes rolled back)`);
  }
  console.log(`Applied: ${formatSummary(result.summary)}`);

  if (result.summary.conflicts > 0) {
    console.log('Some files were left untouched due to conflicts. Re-run with --force to overwrite them.');
  } else {
    writeState(cwd, profile, harnesses);
    console.log('Done. Zed and OpenCode reload project config automatically (/reload in OpenCode for a full reload).');
  }
}

function addInitOptions(command: Command): Command {
  return command
    .option('-p, --profile <name>', `project profile (${listProfiles().join(', ')})`)
    .option('-w, --with <harnesses>', `harnesses to configure, comma-separated (${HARNESSES.join(', ')})`)
    .option('-t, --target <dir>', 'target project directory (defaults to current directory)')
    .option('-n, --dry-run', 'preview changes without writing files')
    .option('-f, --force', 'overwrite conflicting files instead of skipping')
    .option('-y, --yes', 'skip confirmation prompt');
}

export function createProgram(): Command {
  const program = new Command();
  program
    .name('jg-reforge')
    .description('AI harness bootstrapper for Zed + OpenCode')
    .version(PKG_VERSION);

  addInitOptions(program).action(async (_flags, command) => {
    await initCommand(globals(command) as InitFlags);
  });

  addInitOptions(program.command('init').description('Bootstrap the AI harness in the target or current directory'))
    .action(async (_flags, command) => {
      await initCommand(globals(command) as InitFlags);
    });

  const profileCmd = program.command('profile').description('Inspect available profiles');
  profileCmd
    .command('list')
    .description('List profiles')
    .action(() => {
      for (const name of listProfiles()) {
        const resolved = resolveProfile(name);
        const source = resolved.userDefined ? ' [user]' : '';
        console.log(`${name.padEnd(12)} ${resolved.description}${source}  [${resolved.chain.join(' -> ')}]`);
      }
    });
  profileCmd
    .command('show <name>')
    .description('Show a profile manifest and its files')
    .action((name: string) => {
      const resolved = resolveProfile(name);
      console.log(`Profile: ${resolved.name}`);
      console.log(`Layers:  ${resolved.chain.join(' -> ')}`);
      console.log(`Targets: ${resolved.harnesses.join(', ')}`);
      console.log(`\nFiles (${resolved.rules.length}):`);
      for (const rule of resolved.rules) {
        const scope = rule.harness ? ` [${rule.harness}]` : '';
        console.log(`  ${rule.target.padEnd(40)} ${rule.strategy}${scope}  (${rule.profile})`);
      }
    });

  program
    .command('doctor')
    .description('Check tools, profile state, and Zed/OpenCode configuration')
    .option('-t, --target <dir>', 'target project directory (defaults to current directory)')
    .option('--harnesses <list>', `limit checks to these harnesses, comma-separated (${HARNESSES.join(', ')})`)
    .action((_flags, command) => {
      const flags = globals(command);
      const cwd = path.resolve((flags.target as string | undefined) ?? process.cwd());
      const results = runDoctor(cwd, parseHarnesses(flags.harnesses as string | undefined));
      for (const r of results) {
        const tag = r.level === 'ok' ? 'OK  ' : r.level === 'warn' ? 'WARN' : 'FAIL';
        console.log(`  ${tag}  ${r.message}`);
      }
      if (results.some((r) => r.level === 'error')) process.exitCode = 1;
    });

  program
    .command('update')
    .description('Re-apply the profile recorded in .jg-reforge.json')
    .option('-t, --target <dir>', 'target project directory (defaults to current directory)')
    .option('-n, --dry-run', 'preview changes without writing files')
    .option('-f, --force', 'overwrite conflicting files instead of skipping')
    .action(async (_flags, command) => {
      const flags = globals(command);
      const cwd = path.resolve((flags.target as string | undefined) ?? process.cwd());
      const statePath = path.join(cwd, STATE_FILE);
      if (!fs.existsSync(statePath)) {
        throw new Error(`No ${STATE_FILE} found in ${cwd}. Run \`jg-reforge --profile <name>\` first.`);
      }
      const errors: ParseError[] = [];
      const state = parse(fs.readFileSync(statePath, 'utf8'), errors) as {
        profile?: string;
        harnesses?: Harness[];
      };
      if (errors.length > 0) {
        throw new Error(`Invalid JSONC in ${statePath}: ${printParseErrorCode(errors[0].error)}`);
      }
      if (!state?.profile) throw new Error(`${statePath} is missing a "profile" field`);
      await initCommand({
        profile: state.profile,
        with: state.harnesses?.join(','),
        target: cwd,
        dryRun: flags.dryRun as boolean | undefined,
        force: flags.force as boolean | undefined,
        yes: !interactive(),
      });
    });

  return program;
}
