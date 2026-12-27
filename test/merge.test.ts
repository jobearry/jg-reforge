import { describe, expect, it } from 'vitest';
import { appendWithMarkers, managedMarkers, mergeJsoncPreserving, renderTemplate } from '../src/merge.js';

describe('renderTemplate', () => {
  it('substitutes known variables and leaves unknown ones intact', () => {
    expect(renderTemplate('Hello {{ projectName }} / {{unknown}}', { projectName: 'demo' })).toBe(
      'Hello demo / {{unknown}}',
    );
  });
});

describe('mergeJsoncPreserving', () => {
  it('inserts missing keys while preserving comments and user values', () => {
    const existing = `{
  // keep this comment
  "model": "anthropic/claude-sonnet-5-5",
  "watcher": {
    "ignore": ["dist/**"]
  }
}
`;
    const template = `{
  "$schema": "https://opencode.ai/config.json",
  "formatter": true,
  "watcher": {
    "ignore": ["node_modules/**"],
    "max_bytes": 1024
  }
}
`;
    const result = mergeJsoncPreserving(existing, template);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.changed).toBe(true);
    expect(result.content).toContain('// keep this comment');
    expect(result.content).toContain('"model": "anthropic/claude-sonnet-5-5"');
    expect(result.content).toContain('"$schema"');
    expect(result.content).toContain('"formatter": true');
    expect(result.content).toContain('"max_bytes": 1024');
    expect(result.content).toContain('"dist/**"');
  });

  it('is a no-op when all template keys already exist', () => {
    const text = '{ "a": 1, "b": { "c": 2 } }\n';
    const result = mergeJsoncPreserving(text, '{ "a": 99, "b": { "c": 99 } }');
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.changed).toBe(false);
    expect(result.content).toBe(text);
  });

  it('reports invalid JSONC instead of clobbering', () => {
    expect(mergeJsoncPreserving('{ broken', '{}').ok).toBe(false);
    expect(mergeJsoncPreserving('{}', '{ broken').ok).toBe(false);
  });
});

describe('appendWithMarkers', () => {
  it('creates a managed block in an empty file', () => {
    const result = appendWithMarkers('', 'hello', 'web');
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const markers = managedMarkers('web');
    expect(result.content).toContain(markers.begin);
    expect(result.content).toContain('hello');
    expect(result.content).toContain(markers.end);
  });

  it('replaces only the managed section and keeps surrounding text', () => {
    const markers = managedMarkers('base', 'hash');
    const existing = `# preamble\n${markers.begin}\nold line\n${markers.end}\n\n## Project notes\nHand written\n`;
    const result = appendWithMarkers(existing, 'new line', 'base', 'hash');
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.content).toContain('# preamble');
    expect(result.content).toContain('new line');
    expect(result.content).not.toContain('old line');
    expect(result.content).toContain('## Project notes\nHand written');
  });

  it('appends a new managed block to a file without markers', () => {
    const result = appendWithMarkers('hand-written content\n', 'add me', 'web');
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.content).toContain('hand-written content');
    expect(result.content).toContain('<!-- jg-reforge:begin:web -->');
    expect(result.content).toContain('add me');
  });

  it('refuses to edit when only one marker is present', () => {
    expect(appendWithMarkers('<!-- jg-reforge:begin:web -->\nbroken\n', 'add me', 'web').ok).toBe(false);
  });
});
