'use strict';
/* 화면 시험과 미리 보기가 함께 쓰는 솔리오 표준의 본체(2026-12-24). 제품은 이 파일을 싣지 않는다.
   한 길, 카드, 저장은 앱의 진짜 것이고 임시 폴더에 선다. 지어낸 것은 사이트의 답과 시각뿐이며 바깥으로 나가는 연결은 없다.
   화면 다리는 orb-face-fixture.cjs의 solioStd다. 진짜 다리처럼 계정 열쇠와 문의 이름과 받은 것을 보낸다 */
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const guard = require('../src/write-guard.cjs'), manifest = require('../src/products/std.manifest.cjs'), { create } = require('../src/standard/host.cjs'), { memberFile } = require('../src/solio-member-file.cjs');

const ITEMS = [{ id: 'u-shop0001', url: 'https://shop.example.com/', label: '쇼핑몰' }, { id: 'u-old00002', url: 'https://old.example.com/', label: '예전 소개 페이지' }];
const OK = { status: 'ok', reason: null, http: 200, certUntil: '2027-06-30' }, ENDED = { status: 'error', reason: 'SSL_EXPIRED', http: null, certUntil: null };
/* 날마다의 사이트. busy는 하나를 열면 위험 경고가 뜨는 날, ok는 모두 잘 열리는 날, none은 아직 주소를 적지 않은 날 */
const DAYS = { busy: { items: ITEMS, sees: { 'old.example.com': ENDED } }, ok: { items: ITEMS, sees: {} }, none: { items: [], sees: {} } };

function createStdDesk({ now = Date.now, changed = () => {} } = {}) {
  const opened = [];
  let day = 'busy', seen = false, sees = {}, world = null;

  /* 앱 하나. 회원이 처음 올 때 옛 판이 저장해 둔 주소를 두어, 새 판으로 올린 앱처럼 연다 */
  function stand() {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'solio-std-desk-')), met = new Set();
    let key = null, turn = Promise.resolve();
    const run = work => guard.run(guard.capture({ key, product: 'std' }), work);
    const std = create({
      userData: dir, fs, fsp: fs.promises, liveKey: () => key ?? { generation: 0, member: null }, notify: (_name, value) => changed(value),
      needs: { 'std-host': { env: () => ({ version: '0.6.37', platform: 'win32', packaged: true }), online: () => true, open: async url => { opened.push(url); }, owner: () => false, round: cause => run(() => std.tick(cause)).catch(() => {}) } },
    }, { now, gatherMs: 20, afterMs: 60, probe: async url => sees[new URL(url).hostname] ?? OK });
    const sign = async next => {
      if (key && key.generation === next.generation && key.member === next.member) return;
      const was = key;
      key = { generation: next.generation, member: next.member };
      if (was) std.accountChanged();
      if (met.has(key.member)) return;
      met.add(key.member);
      if (!DAYS[day].items.length) return;
      const file = memberFile(path.join(dir, 'SolioSiteProbe'), key.member);
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, JSON.stringify({ version: 1, seedRemoved: false, items: DAYS[day].items.map(i => ({ ...i, addedAt: now() - 30 * 864e5 })) }));
      if (seen) await run(() => std.turn('site-watch'));
    };
    return {
      std, run, dir,
      /* 계정이 바뀌는 일은 한 줄로 선다. 그 사이의 부름은 새 열쇠를 기다린다 */
      enter: next => (turn = turn.catch(() => {}).then(() => sign(next))),
      async close() { std.quit(); await std.idle().catch(() => {}); fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 }); },
    };
  }
  /* 처음 판으로 되돌린다. seen이면 앱이 이미 한 번 본 뒤다 */
  function reset(to = {}) {
    void world?.close(); world = null;
    day = Object.hasOwn(DAYS, to.day) ? to.day : 'busy'; seen = to.seen === true; sees = { ...DAYS[day].sees };
  }
  reset();
  return {
    opened, reset,
    /* 사이트의 답을 바꾼다. 「고치셨다」를 흉내 낼 때 쓴다 */
    see: more => { sees = { ...sees, ...more }; },
    /* 기능 하나의 저장 파일을 두 벌 모두 깨뜨린다. PC가 갑자기 꺼진 뒤를 흉내 낼 때 쓴다 */
    spoil: (member, id) => { for (const tail of ['.json', '.copy.json']) fs.writeFileSync(memberFile(path.join(world.dir, 'SolioBots'), member, `.${id}${tail}`), '{'); },
    round: async cause => { await world?.run(() => world.std.tick(cause)); await world?.std.idle(); },
    async call(key, door, input) {
      if (!key?.member) return { ok: false, code: 'SIGN_IN_REQUIRED' };
      const value = manifest.ipc.validate[door]?.(input);
      if (!value) return { ok: false, code: 'VALUE' };
      const w = (world ??= stand());
      await w.enter(key);
      return w.run(() => manifest.ipc.verbs[door](w.std, value));
    },
    close: async () => { await world?.close(); world = null; },
  };
}

module.exports = { createStdDesk, OK, ENDED };
