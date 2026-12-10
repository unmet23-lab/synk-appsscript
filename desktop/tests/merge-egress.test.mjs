// 출구 우회 0건(솔리오 통합 합류 설계 4-2절, 6-3절 G8): 본체에서 바깥으로 나가거나 다른 프로그램을 띄우는 자리는 예외표(egress-exceptions.json)에 적힌 것뿐이다.
// 새 출구는 게이트웨이(ai-egress.cjs, 4단계) 뒤에서 태어난다. 예외표의 AI 줄은 4~7단계에 하나씩 옮기며 지운다.
// 이미 적힌 파일에서 자리 수가 바뀌면 까닭을 확인한 뒤 수를 맞춘다: node tests/merge-egress.test.mjs --write (새 파일은 손으로 줄을 더해야 한다)
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const SRC = new URL('../src/', import.meta.url), TABLE = new URL('./egress-exceptions.json', import.meta.url);
const GATEWAY = new Set(['ai-egress.cjs']);
const PLACES = {
  fetch: /(?<![\w.$])(?:globalThis\.)?fetch(?:\?\.)?\s*\(|\b(?:fetcher|fetchImpl|doFetch)\s*\(|globalThis\.fetch\b/g,
  net: /\b(?:electron\.)?net\.(?:request|fetch)\s*\(/g,
  http: /\bhttps?\.(?:request|get)\s*\(|\bhttp2\.connect\s*\(/g,
  socket: /\b(?:tls|net)\.(?:connect|createConnection)\s*\(|new\s+WebSocket\s*\(/g,
  child: /(?<![\w$])(?:spawn|spawnSync|exec|execSync|execFile|execFileSync|fork)(?:Impl|Process)?\s*\((?!\s*\))/g,
  modules: /require\('(?:node:)?(?:https?|http2|tls|child_process|ws)'\)/g,
  sdk: /require\('(?:openai|@anthropic-ai\/[^']+|@google\/[^']+|groq-sdk)'\)/g,
};
const files = () => fs.readdirSync(SRC, {recursive: true}).map(n => String(n).replaceAll('\\', '/')).filter(n => n.endsWith('.cjs')).sort();
const code = name => fs.readFileSync(new URL(name, SRC), 'utf8').split(/\r?\n/).filter(line => !/^\s*(?:\/\/|\/?\*)/.test(line)).join('\n');
/* 정규식의 .exec( 은 프로그램 실행이 아니다 */
const count = (text, pattern) => [...text.matchAll(pattern)].filter(m => !(m[0].startsWith('exec') && text[m.index - 1] === '.' && !/(?:child_process|childProcess|cp|\bchild)\.$/.test(text.slice(Math.max(0, m.index - 16), m.index)))).length;
function scan() {
  const out = {};
  for (const name of files()) {
    if (GATEWAY.has(name)) continue;
    const text = code(name), places = {};
    for (const [kind, pattern] of Object.entries(PLACES)) { const n = count(text, pattern); if (n) places[kind] = n; }
    if (Object.keys(places).length) out[name] = places;
  }
  return out;
}
/* AI 어댑터와 기존 출구 입구를 부르는 자리. 어댑터 파일 자신은 빼고 센다 */
function callers(entries) {
  return Object.fromEntries(Object.entries(entries).map(([entry, row]) => [entry, Object.fromEntries(files().filter(name => name !== row.home).map(name => [name, count(code(name), new RegExp(row.pattern, 'g'))]).filter(([, n]) => n))]));
}
const table = () => JSON.parse(fs.readFileSync(TABLE, 'utf8'));

if (process.argv.includes('--write')) {
  const value = table(), found = scan();
  for (const name of Object.keys(value.files)) if (!found[name]) delete value.files[name];
  for (const [name, places] of Object.entries(found)) if (value.files[name]) value.files[name].places = places; else console.log('줄을 손으로 더하세요:', name, JSON.stringify(places));
  const used = callers(value.entries);
  for (const [entry, row] of Object.entries(value.entries)) row.callers = used[entry];
  fs.writeFileSync(TABLE, JSON.stringify(value, null, 1) + '\n');
} else {
  test('바깥으로 나가는 자리는 예외표에 적힌 파일과 수 그대로다', () => {
    assert.deepEqual(scan(), Object.fromEntries(Object.entries(table().files).sort(([a], [b]) => (a < b ? -1 : 1)).map(([name, row]) => [name, row.places])));
  });
  test('AI 출구 입구를 부르는 자리도 표와 같고, E3a 줄에 숏폼 AI 문구가 있다', () => {
    const value = table();
    assert.deepEqual(callers(value.entries), Object.fromEntries(Object.entries(value.entries).map(([entry, row]) => [entry, row.callers])));
    const e3a = Object.values(value.entries).filter(row => row.outlet === 'E3a');
    assert.ok(e3a.some(row => /숏폼 AI 문구/.test(row.what)));
    assert.match(code('main.cjs'), /async function solioShortformAiCopy[\s\S]{0,900}?solioChiefSchemaTurn\(/);
  });
  test('줄마다 무엇인지와, AI 줄이면 몇 번 출구이고 언제 옮기는지가 적혀 있다', () => {
    const value = table();
    for (const [name, row] of Object.entries(value.files)) {
      assert.ok(['ai', 'service', 'local'].includes(row.kind) && row.what, name);
      if (row.kind === 'ai') assert.ok(/^E\d[abc]?$/.test(row.outlet) && /단계/.test(row.until), name);
    }
    const outlets = new Set([...Object.values(value.files), ...Object.values(value.entries)].map(r => r.outlet).filter(Boolean));
    for (const id of ['E1', 'E2', 'E3a', 'E3b', 'E3c', 'E4', 'E5', 'E6', 'E7']) assert.ok(outlets.has(id), id);
  });
}
