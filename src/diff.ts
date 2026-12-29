import { createTwoFilesPatch } from 'diff';
import type { Action, ApplySummary, Plan } from './types.js';

const useColor = () => Boolean(process.stdout.isTTY) && !process.env.NO_COLOR;
const paint = (code: number, text: string) => (useColor() ? `\x1b[${code}m${text}\x1b[0m` : text);

const STATUS_LABEL: Record<Action['status'], string> = {
  create: 'create',
  merge: 'merge ',
  append: 'append',
  overwrite: 'overwrite',
  unchanged: 'same  ',
  'skip-existing': 'skip  ',
  conflict: 'CONFLICT',
};

function colorForStatus(status: Action['status']): number {
  switch (status) {
    case 'create':
    case 'merge':
    case 'append':
      return 32; // green
    case 'overwrite':
      return 33; // yellow
    case 'conflict':
      return 31; // red
    default:
      return 90; // grey
  }
}

export function formatAction(action: Action): string {
  const label = paint(colorForStatus(action.status), STATUS_LABEL[action.status]);
  const reason = action.reason ? paint(90, ` (${action.reason})`) : '';
  let output = `  ${label}  ${action.target}${reason}`;

  const changed =
    action.status === 'create' ||
    action.status === 'merge' ||
    action.status === 'append' ||
    action.status === 'overwrite';

  if (changed && action.before !== undefined && action.after !== undefined) {
    output += `\n${createTwoFilesPatch(`a/${action.target}`, `b/${action.target}`, action.before, action.after, '', '', { context: 3 })}`;
  } else if (action.status === 'create' && action.after !== undefined) {
    const lines = action.after.split('\n').slice(0, 12);
    const preview = lines.map((line) => `    ${paint(32, '+')} ${line}`).join('\n');
    const more = action.after.split('\n').length > 12 ? `\n    ${paint(90, '...')}` : '';
    output += `\n${preview}${more}`;
  }

  return output;
}

export function formatPlan(plan: Plan): string {
  const stackPart = plan.stack ? ` [stack: ${plan.stack}]` : '';
  const header = paint(1, `Plan: profile ${plan.profile}${stackPart} → ${plan.harnesses.join(' + ')} in ${plan.cwd}`);
  const body = plan.actions.map(formatAction).join('\n');
  return `${header}\n\n${body || '  (no files)'}\n`;
}

export function planSummary(plan: Plan): ApplySummary {
  const summary: ApplySummary = {
    created: 0,
    merged: 0,
    appended: 0,
    overwritten: 0,
    unchanged: 0,
    skipped: 0,
    conflicts: 0,
  };
  for (const action of plan.actions) {
    if (action.status === 'create') summary.created++;
    else if (action.status === 'merge') summary.merged++;
    else if (action.status === 'append') summary.appended++;
    else if (action.status === 'overwrite') summary.overwritten++;
    else if (action.status === 'unchanged') summary.unchanged++;
    else if (action.status === 'skip-existing') summary.skipped++;
    else if (action.status === 'conflict') summary.conflicts++;
  }
  return summary;
}

export function formatSummary(summary: ApplySummary): string {
  const parts = [
    `${summary.created} created`,
    `${summary.merged} merged`,
    `${summary.appended} appended`,
    `${summary.overwritten} overwritten`,
    `${summary.unchanged} unchanged`,
  ];
  if (summary.skipped > 0) parts.push(`${summary.skipped} skipped`);
  if (summary.conflicts > 0) parts.push(`${summary.conflicts} conflicts`);
  return parts.join(', ');
}
