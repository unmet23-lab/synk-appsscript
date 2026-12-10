// 채널 스냅샷(솔리오 통합 합류 설계 6-3절 G1): 본체의 synk:* 채널 이름과 주인이 src/channel-owners.json과 정확히 같아야 한다.
// 채널을 더하거나 빼거나 주인을 바꾸는 변경은 그 표를 같은 커밋에서 고친다. 표를 다시 뽑을 때: node tests/merge-channels.test.mjs --write
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createRequire} from 'node:module';
const require = createRequire(import.meta.url);
const SRC = new URL('../src/', import.meta.url), TABLE = new URL('channel-owners.json', SRC);

export function channelsIn(read = name => fs.readFileSync(new URL(name, SRC), 'utf8'), names = fs.readdirSync(SRC, {recursive: true}).map(n => String(n).replaceAll('\\', '/')).filter(n => n.endsWith('.cjs'))) {
  const found = new Set();
  for (const name of names) {
    const text = read(name).split(/\r?\n/).filter(line => !/^\s*(?:\/\/|\/?\*)/.test(line)).join('\n');
    for (const m of text.matchAll(/['"`](synk:[a-z0-9]+(?:[-:][a-z0-9]+)*)['"`]/g)) found.add(m[1]);
  }
  // Pick 채널은 main.cjs가 접두와 이름표로 짓는다
  const pick = /const SOLIO_PICK_CHANNELS\s*=\s*(?:Object\.freeze\()?(\{[^}]*\})/.exec(read('main.cjs'));
  if (pick) for (const m of pick[1].matchAll(/:\s*'([a-z-]+)'/g)) found.add(`synk:solio-pick-${m[1].replace(/^solio-pick-/, '')}`);
  return [...found].sort();
}
const table = () => JSON.parse(fs.readFileSync(TABLE, 'utf8'));
const STAGE0 = ['synk:auth-ack', 'synk:auth-key', 'synk:data-wipe-compartment', 'synk:data-wipe-member'];
const ownerOf = name => (STAGE0.slice(0, 2).includes(name) ? 'lifecycle' : name.startsWith('synk:companion-') ? 'companion' : 'hand');

if (process.argv.includes('--write')) {
  fs.writeFileSync(TABLE, JSON.stringify({about: '본체의 synk:* 채널과 그 주인. hand는 main.cjs 손 배선, lifecycle은 수명주기 버스, companion은 곁창 공장, 그 밖은 제품 명세의 key다. tests/merge-channels.test.mjs가 코드와 대조한다.', stage0: STAGE0,
    channels: Object.fromEntries(channelsIn().map(name => [name, ownerOf(name)]))}, null, 1) + '\n');
} else {
  test('본체의 채널 이름이 주인표와 정확히 같다', () => { assert.deepEqual(channelsIn(), Object.keys(table().channels).sort()); });
  test('0단계가 더한 채널은 넷이고 수명주기 둘의 주인은 버스다', () => {
    const {stage0, channels} = table();
    assert.deepEqual(stage0, STAGE0);
    for (const name of STAGE0) assert.equal(channels[name], ownerOf(name));
    const manifests = new Set(require('../src/products/index.cjs').map(m => m.key));
    for (const [name, owner] of Object.entries(channels)) assert.ok(['hand', 'lifecycle', 'companion'].includes(owner) || manifests.has(owner), `${name}: ${owner}`);
  });
  test('처리기마다 여는 제품과 칸이 표에 있거나, 회원 자료를 쓰지 않는다고 적혀 있다', () => {
    const {SCOPES, NONE} = require('../src/hand-wired-scopes.cjs');
    const main = fs.readFileSync(new URL('main.cjs', SRC), 'utf8'), at = main.indexOf('const handlers={'), body = main.slice(at, main.indexOf('for(const [channel,handler]of Object.entries(handlers))', at));
    const names = [...body.matchAll(/'(synk:[a-z0-9-]+)':/g)].map(m => m[1]);
    assert.ok(names.length > 150);
    for (const name of names) { const hits = SCOPES.filter(([p]) => p.test(name)).length + (NONE.test(name) ? 1 : 0); assert.ok(hits >= 1, `${name}은 hand-wired-scopes.cjs에 없다`); assert.equal(NONE.test(name) && hits > 1, false, name); }
  });
}
