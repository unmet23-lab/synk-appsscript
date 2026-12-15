'use strict';

const {createHash} = require('node:crypto');
const {problem} = require('./estimate-chat-rules.cjs');

const starters = new Map([
  ['cake',   ['딸기', '1호', '토퍼', 8]],
  ['flower', ['장미다발', '중형', '포장', 0]],
  ['nail',   ['단색젤', '기본', '아트', 0]],
  ['photo',  ['증명사진', '기본', '인화1장추가', 0]],
  ['cup',    ['각인컵', '기본', '선물포장', 5]]
]);
const menus = new Set(), addons = new Set();
for (const [flavor, , option] of starters.values()) {
  menus.add(flavor);
  addons.add(option);
}

// 업종별 이름은 완성된 단어로만 허용한다. 기존 조합용 낱말에 섞지 않는다.
function starterLabel(kind, name) {
  return (kind === 'menu' ? menus : addons).has(name);
}

function starterRate({industry, base, price}) {
  const preset = starters.get(industry);
  if (!preset) throw problem('RATE');
  const [flavor, size, name, free] = preset;
  return {flavor, size, base, free, per: 0, extras: [{name, price}], recipe: []};
}

const preferences = ['간단한 안내', '자세한 안내', '포장 최소화', '선물용 포장'];
const cautions = ['문구 재확인', '시간 재확인', '옵션 재확인', '수량 재확인'];
const digest = code => createHash('sha256').update(code).digest('hex');

function selections(values, allowed, error) {
  if (!Array.isArray(values) || values.length > allowed.length ||
      Reflect.ownKeys(values).length !== values.length + 1) throw problem(error);
  const result = [];
  for (let i = 0; i < values.length; i++) {
    const value = values[i];
    if (!Object.hasOwn(values, i) || !allowed.includes(value) || result.includes(value)) throw problem(error);
    result.push(value);
  }
  return result;
}

// 원장의 트랜잭션을 공유하되 원장 문서와 백업에는 포함하지 않는다.
function hasNotes(db) {
  return db.prepare("SELECT 1 FROM sqlite_schema WHERE type='table' AND name='service_notes'").get();
}

function recall(db, code) {
  const row = hasNotes(db) && db.prepare('SELECT preferences, cautions FROM service_notes WHERE hash=?').get(digest(code));
  if (!row) return {preferences: [], cautions: []};
  try {
    return {
      preferences: selections(JSON.parse(row.preferences), preferences, 'STORE'),
      cautions: selections(JSON.parse(row.cautions), cautions, 'STORE')
    };
  } catch {
    throw problem('STORE');
  }
}

function remember(db, x) {
  const selected = selections(x.preferences, preferences, 'VALUE');
  const checks = selections(x.cautions, cautions, 'VALUE');
  const hash = digest(x.code);
  if (!selected.length && !checks.length) {
    if (hasNotes(db)) db.prepare('DELETE FROM service_notes WHERE hash=?').run(hash);
    return;
  }
  db.exec(`CREATE TABLE IF NOT EXISTS service_notes(
    hash TEXT PRIMARY KEY, preferences TEXT NOT NULL, cautions TEXT NOT NULL
  ) STRICT`);
  db.prepare(`INSERT INTO service_notes(hash, preferences, cautions) VALUES(?,?,?)
    ON CONFLICT(hash) DO UPDATE SET preferences=excluded.preferences, cautions=excluded.cautions`)
    .run(hash, JSON.stringify(selected), JSON.stringify(checks));
}

// 같은 코드의 다른 완료 건이 남은 경우만 보존한다. 복원한 주문에는 연결이 없다.
function pruneNotes(db, orders) {
  if (!hasNotes(db)) return;
  const rows = db.prepare('SELECT hash FROM service_notes').all();
  if (!rows.length) return;
  const active = new Set();
  for (const order of orders) {
    if (order.done && order.code) active.add(digest(order.code));
  }
  const remove = db.prepare('DELETE FROM service_notes WHERE hash=?');
  for (const {hash} of rows) if (!active.has(hash)) remove.run(hash);
}

module.exports = {starterLabel, starterRate, digest, recall, remember, pruneNotes};
