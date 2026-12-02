import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync, StatementSync } from 'node:sqlite';
import { startTrace } from './sql-trace.mjs';

test('lazy and partially consumed iterators account for visited rows and SQLite steps', () => {
  const db = new DatabaseSync(':memory:');
  try {
    db.exec('CREATE TABLE items(v); INSERT INTO items VALUES(1),(2),(3),(4),(5)');
    const sql = 'SELECT v FROM items WHERE v>=?';
    const finish = startTrace(db);
    const stmt = db.prepare(sql);
    assert.equal([...stmt.iterate(1)].length, 5);
    for (const row of stmt.iterate(3)) { assert.equal(row.v, 3); break; }
    assert.equal([...stmt.iterate(10)].length, 0);
    const result = finish();
    assert.equal(result.statements, 3);
    assert.equal(result.queries[0].rows, 6);
    if (typeof stmt.stat === 'function') {
      assert.equal(result.queries[0].fullScanSteps, stmt.stat('fullscanStep'));
      assert.ok(result.queries[0].fullScanSteps >= 10);
    } else {
      assert.equal(result.queries[0].fullScanSteps, null);
    }
    assert.match(result.queries[0].plan.join(' '), /SCAN items/);
  } finally { db.close(); }
});

test('pre-stat Node keeps the statement counts, row counts and bound plans', () => {
  const db = new DatabaseSync(':memory:');
  const stat = Object.getOwnPropertyDescriptor(StatementSync.prototype, 'stat');
  try {
    Reflect.deleteProperty(StatementSync.prototype, 'stat');
    db.exec('CREATE TABLE entries(v); INSERT INTO entries VALUES(2),(3)');
    const finish = startTrace(db);
    assert.equal(db.prepare('SELECT v FROM entries WHERE v>?').all(1).length, 2);
    const { statements, queries } = finish();
    assert.equal(statements, 1);
    assert.equal(queries[0].rows, 2);
    assert.equal(queries[0].fullScanSteps, null);
    assert.equal(queries[0].sorts, null);
    assert.match(queries[0].plan.join(' '), /SCAN entries/);
  } finally {
    if (stat) Object.defineProperty(StatementSync.prototype, 'stat', stat);
    db.close();
  }
});
