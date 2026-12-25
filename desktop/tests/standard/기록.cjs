'use strict';
/* 솔리오 표준의 기록 시험. 무엇이 왜 어디서 멈췄는지는 남고, 손님의 것과 열쇠는 한 글자도 남지 않아야 한다 */
const fs = require('node:fs'), path = require('node:path');
const {need, MIN, DAY, at, home, oops, world} = require('./세상.cjs');
const {watchCard, plainCard, CK} = require('./본보기카드.cjs');
const {createTrail, trailTable, clean} = need('standard/solio-trail.cjs');
const lines = dir => (fs.existsSync(dir) ? fs.readdirSync(dir).sort().flatMap(f => fs.readFileSync(path.join(dir, f), 'utf8').split('\n').filter(Boolean)) : []);
const T = at('2026-12-24T15:00:00'), bad = (more = {}) => ({at: T, app: '0.6.37', id: 'pc-check', step: '준비', ok: false, why: 'SLOW', raw: 'ETIMEDOUT', ms: 12, ...more});

const TRAIL = {
  async '손님의 것과 열쇠가 섞여 들어옴'() {
    // 열쇠처럼 생긴 글은 여기서 이어 붙여 만든다. 시험 파일에 열쇠 꼴의 글이 남지 않게 한다
    const secret = ['AKIA', 'IOSFODNN7', 'EXAMPLE'].join(''), google = ['AIza', 'SyA1234567', '890abcdefghijklmnopqrstuvw'].join(''), dirty = ['010-1234-5678', '김손님이 보낸 글', 'kim@example.com', secret, google, 'A'.repeat(24), 'C:\\Users\\kim\\비밀.txt', 'ERR 01012345678', 'E01012345678', '{"a":1}', ''];
    const out = dirty.map(raw => clean(bad({raw}))), more = clean(bad({id: '김손님', file: 'C:\\Users\\kim\\a.cjs:3', why: '왜', app: 'v1; rm', step: '아무 걸음', note: '손님 글', words: {name: '김손님'}})), keys = Object.keys(more).sort().join();
    return [`${dirty.length}가지 모두 버림`, out.every(l => l.raw === undefined) && more.id === null && more.file === undefined && more.why === null && more.app === null && more.step === null && keys === 'app,at,id,ms,ok,raw,step,why' && clean(bad()).raw === 'ETIMEDOUT' && clean(bad({raw: 'TypeError'})).raw === 'TypeError' && clean(bad({raw: '503'})).raw === '503' && clean(bad({step: '카드', raw: '4 준비해 두는 것'})).raw === '4 준비해 두는 것'];
  },
  async '같은 줄은 하루에 한 번만 적고 나머지는 셈'() {
    const dir = path.join(home('g1'), 'trail'), t = createTrail({dir}); for (let i = 0; i < 100; i++) t.log(bad({at: T + i * MIN})); await t.flush(); const first = lines(dir).map(JSON.parse); await t.flush(); const again = lines(dir).length; t.log(bad({at: T + 2 * DAY})); await t.flush(); const next = lines(dir).length;
    return [`백 번 멈춘 것이 ${first.length}줄, 횟수 ${first.map(l => l.times ?? 1).join('+')}`, first.length === 2 && first[1].times === 99 && first[1].at === T + 99 * MIN && again === 2 && next === 3];
  },
  async '버릴 이름이 매번 달라도 한 줄'() {
    const dir = path.join(home('g1b'), 'trail'), t = createTrail({dir}); for (let i = 0; i < 50; i++) t.log(bad({at: T + i * MIN, raw: `손님 번호 010-0000-${1000 + i}`})); await t.flush(); const got = lines(dir).map(JSON.parse);
    return [`${got.length}줄, 횟수 ${got.map(l => l.times ?? 1).join('+')}`, got.length === 2 && got[1].times === 49 && got.every(l => l.raw === undefined)];
  },
  async '잘된 준비는 적지 않고, 풀린 때만 한 줄'() {
    const dir = path.join(home('g2'), 'trail'), t = createTrail({dir}), ok = more => ({at: T, id: 'pc-check', step: '남기기', ok: true, why: null, ...more}); t.log(ok()); await t.flush(); const none = lines(dir).length; t.log(bad()); t.log(bad({at: T + MIN})); t.log(ok({at: T + 2 * MIN})); t.log(ok({at: T + 3 * MIN})); await t.flush(); const got = lines(dir).map(JSON.parse);
    t.log({at: T, id: 'pc-check', step: '적기', ok: true, why: null}); await t.flush(); // 사장님이 하신 일은 잘된 것도 적는다
    return [got.map(l => `${l.step} ${l.ok ? '됨' : l.why}${l.times ? ' ' + l.times : ''}`).join(', '), none === 0 && got.length === 3 && got[0].why === 'SLOW' && got[1].times === undefined && got[2].ok && got[2].step === '남기기' && lines(dir).length === 4];
  },
  async '몇 건만의 일은 기능 전체의 멈춤으로 치지 않음'() {
    const dir = path.join(home('g3'), 'trail'), t = createTrail({dir}); t.log(bad({part: 1})); t.log({at: T + MIN, id: 'pc-check', step: '남기기', ok: true, why: null}); await t.flush(); const got = lines(dir).map(JSON.parse);
    return ['한 줄만 남고 「다시 잘됨」은 적지 않음', got.length === 1 && got[0].part === 1];
  },
  async '석 달 치만 남고, 반쯤 적힌 줄이 있어도 읽음'() {
    const dir = path.join(home('g4'), 'trail'); fs.mkdirSync(dir); for (const m of ['2026-08', '2026-09', '2026-10', '2026-11']) fs.writeFileSync(path.join(dir, m + '.jsonl'), JSON.stringify(clean(bad({at: at(m + '-10T09:00:00')}))) + '\n'); fs.appendFileSync(path.join(dir, '2026-11.jsonl'), '{"at":1,"id":"pc-'); fs.writeFileSync(path.join(dir, '메모.txt'), '그대로');
    const t = createTrail({dir}); t.log(bad()); const all = await t.read();
    return [fs.readdirSync(dir).sort().join(', '), all.length === 3 && fs.readdirSync(dir).sort().join() === '2026-10.jsonl,2026-11.jsonl,2026-12.jsonl,메모.txt'];
  },
  async '아무도 읽지 않아도 묵은 파일은 지움'() {
    const dir = path.join(home('g4b'), 'trail'); fs.mkdirSync(dir); for (const m of ['2026-08', '2026-09', '2026-10', '2026-11']) fs.writeFileSync(path.join(dir, m + '.jsonl'), ''); const t = createTrail({dir}); await t.flush(); const before = fs.readdirSync(dir).length; t.log(bad()); await t.flush(); const after = fs.readdirSync(dir).sort().join(); fs.writeFileSync(path.join(dir, '2026-01.jsonl'), ''); t.log(bad({id: 'links'})); await t.flush();
    return [`앱을 켜고 처음 적을 때 한 번: ${after}`, before === 4 && after === '2026-10.jsonl,2026-11.jsonl,2026-12.jsonl' && fs.readdirSync(dir).length === 4];
  },
  async '어느 기능이 왜 어디서 멈췄는지 많이 난 차례로'() {
    const ok = {at: T, id: 'pc-check', step: '적기', ok: true, why: null}, table = trailTable([bad({times: 5}), bad(), bad({id: 'links', why: 'OURS', raw: 'TypeError', file: 'links.cjs:12', at: T + 1}), ok, {...ok, step: '읽기', raw: 'RESTORED'}, {...ok, step: '남기기', why: 'DISK', raw: 'NO_TWIN', at: T - 1}]);
    return [table.map(r => `${r.id} ${r.step} ${r.why} ${r.times}번 ${r.file ?? ''}`.trim()).join(' / '), table.length === 4 && table[0].times === 6 && table[1].file === 'links.cjs:12' && table[2].why === '되살림' && table[3].raw === 'NO_TWIN' && table[3].why === 'DISK'];
  },
  async '보지 못한 한 건의 까닭을 카드가 적어 줌'() {
    const w = world(), s = w.wire(home('g7'), [watchCard(w, {prepare: async () => [{key: 'a', missed: 'SLOW', raw: 'ESOCKETTIMEDOUT'}, {key: 'b', missed: 'SLOW'}, {key: 'c', missed: 'SLOW', raw: 7}]})]); await s.turn(CK); const got = w.log.filter(l => l.part).map(l => l.raw).join();
    return [`기록에 ${got}`, got === 'ESOCKETTIMEDOUT,MISSED,MISSED'];
  },
  async '기록할 자리가 막힘'() {
    const w = world(), t = createTrail({dir: path.join(home('g5'), 'trail'), io: {mkdir: async () => { throw oops('ENOSPC'); }, readdir: async () => { throw oops('ENOSPC'); }}}), s = w.wire(home('g5b'), [watchCard(w)], {log: l => { t.log(l); throw oops('ENOSPC'); }}); w.finds = {a: 1}; const f = await s.turn(CK); w.fall = 'ETIMEDOUT'; const g = await s.turn(CK); await t.flush();
    return ['기록이 막혀도 일은 그대로 됨', f.left === 1 && g.why?.key === 'SLOW' && (await t.read()).length === 0];
  },
  async '카드에 적어 두지 않은 까닭으로 멈춤'() {
    const w = world(), s = w.wire(home('g6'), [watchCard(w, {stops: ['SLOW']}), plainCard('x', {when: ['every 5m'], prepare: async () => { throw new TypeError('손님 글'); }})]); w.fall = 'ETIMEDOUT'; await s.turn(CK); w.fall = 'INVALID_GRANT'; await s.turn(CK); await s.turn('x'); const [a, b, c] = w.log.filter(l => !l.ok);
    return [`${c.id} ${c.why} ${c.raw} ${c.file}`, !a.odd && b.why === 'RECONNECT' && b.odd === true && c.why === 'OURS' && c.raw === 'TypeError' && /기록\.cjs:\d+/.test(c.file) && !JSON.stringify(w.log).includes('손님 글')];
  },
};
module.exports = {TRAIL};
