export function stripUtf8Bom(text) {
  return text.replace(/^\uFEFF/, '');
}

export function parseJsonlLines(text, { onCorrupt } = {}) {
  const items = [];
  const corrupt = [];
  const lines = stripUtf8Bom(text).split(/\r?\n/);
  for (const [index, raw] of lines.entries()) {
    if (!raw.trim()) continue;
    try {
      items.push(JSON.parse(raw));
    } catch (error) {
      const entry = { lineNumber: index + 1, raw, error };
      corrupt.push(entry);
      onCorrupt?.(entry);
    }
  }
  return { items, corrupt };
}
