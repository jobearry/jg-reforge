import { applyEdits, modify, parse, printParseErrorCode, type ParseError } from 'jsonc-parser';

export const managedMarkers = (id: string, style: 'html' | 'hash' = 'html') =>
  style === 'hash'
    ? { begin: `# jg-reforge:begin:${id}`, end: `# jg-reforge:end:${id}` }
    : { begin: `<!-- jg-reforge:begin:${id} -->`, end: `<!-- jg-reforge:end:${id} -->` };

export type MergeResult = { ok: true; content: string; changed: boolean } | { ok: false; error: string };

const formattingOptions = { insertSpaces: true, tabSize: 2, eol: '\n' };

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Substitute `{{name}}` placeholders in template text. */
export function renderTemplate(content: string, variables: Record<string, string>): string {
  return content.replace(/\{\{\s*([\w.-]+)\s*\}\}/g, (match, key: string) =>
    Object.prototype.hasOwnProperty.call(variables, key) ? variables[key] : match,
  );
}

/**
 * Deep-merge a template into existing JSONC while keeping the user's values,
 * comments, and formatting. New keys are inserted with `jsonc-parser.modify`.
 */
export function mergeJsoncPreserving(existing: string, templateText: string): MergeResult {
  const templateErrors: ParseError[] = [];
  const template = parse(templateText, templateErrors, { allowTrailingComma: true });
  if (templateErrors.length > 0) {
    return { ok: false, error: `Template is not valid JSONC: ${printParseErrorCode(templateErrors[0].error)}` };
  }

  const existingErrors: ParseError[] = [];
  const current = parse(existing, existingErrors, { allowTrailingComma: true });
  if (existingErrors.length > 0) {
    return { ok: false, error: `Existing file is not valid JSONC: ${printParseErrorCode(existingErrors[0].error)}` };
  }
  if (!isPlainObject(current) || !isPlainObject(template)) {
    return { ok: false, error: 'JSONC merge requires root-level objects on both sides' };
  }

  const insertions: Array<{ path: string[]; value: unknown }> = [];
  const collect = (source: Record<string, unknown>, target: Record<string, unknown>, prefix: string[]) => {
    for (const [key, value] of Object.entries(source)) {
      const path = [...prefix, key];
      if (!Object.prototype.hasOwnProperty.call(target, key)) {
        insertions.push({ path, value });
      } else if (isPlainObject(value) && isPlainObject(target[key])) {
        collect(value, target[key] as Record<string, unknown>, path);
      }
      // Keys present on both sides are left alone: user edits always win.
    }
  };
  collect(template, current, []);

  if (insertions.length === 0) return { ok: true, content: existing, changed: false };

  let content = existing;
  for (const { path, value } of insertions) {
    content = applyEdits(content, modify(content, path, value, { formattingOptions }));
  }
  return { ok: true, content, changed: content !== existing };
}

/** Replace the content between the layer's managed markers; create the block if the file is empty. */
export function appendWithMarkers(
  existing: string,
  body: string,
  id = 'managed',
  style: 'html' | 'hash' = 'html',
): MergeResult {
  const { begin: BEGIN_MARKER, end: END_MARKER } = managedMarkers(id, style);
  const begin = existing.indexOf(BEGIN_MARKER);
  const end = existing.indexOf(END_MARKER);

  if (begin !== -1 && end !== -1 && end > begin) {
    const before = existing.slice(0, begin + BEGIN_MARKER.length);
    const after = existing.slice(end);
    const managed = body.trim().length > 0 ? `\n${body.trimEnd()}\n` : '\n';
    const content = `${before}${managed}${after}`;
    return { ok: true, content, changed: content !== existing };
  }

  if (begin !== -1 || end !== -1) {
    return { ok: false, error: `Found only one of the two managed block markers for "${id}"` };
  }

  const block = `${BEGIN_MARKER}\n${body.trimEnd()}\n${END_MARKER}\n`;
  if (existing.trim().length === 0) {
    return { ok: true, content: block, changed: true };
  }

  // No managed block yet: append one without disturbing existing content.
  const separator = existing.endsWith('\n\n') ? '' : existing.endsWith('\n') ? '\n' : '\n\n';
  return { ok: true, content: `${existing}${separator}${block}`, changed: true };
}
