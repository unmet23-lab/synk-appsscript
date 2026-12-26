import { DatabaseSync, StatementSync } from 'node:sqlite';

// Runs in a separate diagnostic worker. A db.exec SQL string can include several
// statements in one SQLite call, so its duration belongs to that whole string.
function memory() {
  const { rss, heapUsed } = process.memoryUsage();
  return { rss, heapUsed, peakRss: process.resourceUsage().maxRSS * 1024 };
}

export function traceSqlCalls({ schema = false } = {}) {
  const entries = new Map();
  const restore = [];
  for (const [proto, method] of [[DatabaseSync.prototype, 'exec'], [DatabaseSync.prototype, 'prepare'],
    ...['all', 'get', 'run', 'iterate'].map(name => [StatementSync.prototype, name])]) {
    const original = proto[method];
    proto[method] = function (...args) {
      const sql = proto === DatabaseSync.prototype ? args[0] : this.sourceSQL;
      const key = method + '\n' + sql;
      let record = entries.get(key);
      if (!record) {
        record = { method, sql, calls: 0, totalMs: 0 };
        entries.set(key, record);
      }
      record.calls++;
      const capture = schema && method === 'exec' && /\b(?:CREATE|ALTER|PRAGMA)\b/i.test(sql);
      const before = capture ? memory() : null;
      function time(action) {
        const start = performance.now();
        try { return action(); } finally { record.totalMs += performance.now() - start; }
      }
      const result = time(() => original.apply(this, args));
      if (capture) (record.memory ??= []).push({ before, after: memory() });
      if (method === 'iterate') {
        for (const member of ['next','return']) {
          const advance = result[member];
          result[member] = function (...input) { return time(() => advance.apply(this, input)); };
        }
      }
      return result;
    };
    restore.push(() => { proto[method] = original; });
  }
  return () => {
    for (const reset of restore) reset();
    return [...entries.values()].sort((a, b) => b.totalMs - a.totalMs);
  };
}
