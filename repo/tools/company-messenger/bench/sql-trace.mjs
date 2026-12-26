import { DatabaseSync, StatementSync } from 'node:sqlite';

export function startTrace(db) {
  const hasStats = typeof StatementSync.prototype.stat === 'function';
  const plans = new Map();
  const restorers = [];
  let statements = 0;
  let prepares = 0;
  function record(sql, args) {
    let record = plans.get(sql);
    if (!record) {
      record = { sql, args, calls: 0, rows: 0, fullScanSteps: hasStats ? 0 : null, sorts: hasStats ? 0 : null };
      plans.set(sql, record);
    }
    record.calls++;
    statements++;
    return record;
  }
  function replace(proto, key, wrap) {
    const original = proto[key];
    proto[key] = wrap(original);
    restorers.push(() => { proto[key] = original; });
  }
  replace(DatabaseSync.prototype, 'prepare', original => function (...args) {
    prepares++;
    return original.apply(this, args);
  });
  replace(DatabaseSync.prototype, 'exec', original => function (sql) {
    record(sql, []);
    return original.call(this, sql);
  });
  for (const method of ['all', 'get', 'run', 'iterate']) {
    replace(StatementSync.prototype, method, original => function (...args) {
      const entry = record(this.sourceSQL, args);
      const statement = this;
      function measured(action) {
        if (!hasStats) return action();
        const steps = statement.stat('fullscanStep');
        const sorts = statement.stat('sort');
        try { return action(); } finally {
          entry.fullScanSteps += statement.stat('fullscanStep') - steps;
          entry.sorts += statement.stat('sort') - sorts;
        }
      }
      const result = measured(() => original.apply(this, args));
      if (method === 'iterate') {
        // SQLite executes lazy iterators during next(), even on the last step
        // producing no row. Preserve early return() and iterator disposal.
        for (const member of ['next', 'return']) {
          const advance = result[member];
          result[member] = function (...input) {
            const step = measured(() => advance.apply(this, input));
            if (member === 'next' && !step.done) entry.rows++;
            return step;
          };
        }
      } else {
        entry.rows += method === 'all' ? result.length : Number(method === 'get' && result !== undefined);
      }
      return result;
    });
  }
  return () => {
    for (const restore of restorers.reverse()) restore();
    const queries = [];
    for (const { args, ...entry } of plans.values()) {
      // Run plans only after restoring prototypes. Bind the first real request's
      // parameters, including its IN lists and LIKE expressions.
      const plan = /^(?:SELECT|WITH|INSERT|UPDATE|DELETE|REPLACE)\b/i.test(entry.sql.trim())
        ? db.prepare('EXPLAIN QUERY PLAN ' + entry.sql).all(...args).map(row => row.detail) : [];
      queries.push({ ...entry, plan });
    }
    return { statements, prepares, queries };
  };
}
