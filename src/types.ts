export const HARNESSES = ['zed', 'opencode'] as const;
export type Harness = (typeof HARNESSES)[number];

export const STRATEGIES = [
  'create-only',
  'merge-jsonc',
  'append-markers',
  'overwrite',
] as const;
export type Strategy = (typeof STRATEGIES)[number];

export interface FileRule {
  /** Template path relative to the profile directory that declared it. */
  source: string;
  /** Destination path relative to the target project root. */
  target: string;
  strategy: Strategy;
  /** Only apply when this harness is enabled. */
  harness?: Harness;
  /** Managed block ID for append-markers (defaults to the declaring profile name). */
  marker?: string;
}

export interface ProfileManifest {
  name: string;
  description: string;
  extends?: string[];
  harnesses?: Harness[];
  files: FileRule[];
}

export interface ResolvedRule extends FileRule {
  profile: string;
  /** Absolute path to the template file. */
  sourcePath: string;
}

export type ActionStatus =
  | 'create'
  | 'merge'
  | 'append'
  | 'overwrite'
  | 'unchanged'
  | 'skip-existing'
  | 'conflict';

export interface Action {
  rule: ResolvedRule;
  target: string;
  status: ActionStatus;
  before?: string;
  after?: string;
  reason?: string;
}

export interface Plan {
  cwd: string;
  profile: string;
  harnesses: Harness[];
  actions: Action[];
  variables: Record<string, string>;
}

export interface ApplySummary {
  created: number;
  merged: number;
  appended: number;
  overwritten: number;
  unchanged: number;
  skipped: number;
  conflicts: number;
}

export interface CheckResult {
  level: 'ok' | 'warn' | 'error';
  message: string;
}
