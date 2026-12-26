'use strict';
// 장부에 붙는 갈래의 본보기, 본체 쪽(접점: src/solio-tax-part.cjs). 지어낸 「비품 기록」이고 시험에서만 붙인다. 화면 쪽의 짝은 solio-tax-demo.mjs다
const path = require('node:path');
const T = require('../../src/solio-tax-takes.cjs');
const {fs} = require('../../src/write-guard.cjs');

/* boom에 자리의 이름을 넣으면 그 자리가 던진다. wait에 약속을 넣으면 사진 읽기가 그것을 기다린다. halves에 함수를 넣으면 나눠 받은 돈을, same에 넣으면 이미 말씀하신 같은 매출을 그 답으로 말한다 */
function demoPart() {
  const part = {
    key: 'demo', boom: new Set(), wait: null, halves: null, same: null, stopped: 0, made: 0,
    takes: {
      add: {id: T.may(T.KEY), way: T.one('buy', 'slip'), name: T.text(20, 1), g: T.WON, date: T.DAY, got: T.may(T.WON), tags: T.may(T.list(T.text(8), 4))},
      cut: {way: T.one('buy', 'slip'), id: T.KEY}, rate: {n: T.INT}, many: {items: T.rows({name: T.text(20), g: T.WON})}, photo: {paths: T.PATHS}, paste: {}, out: {}, tell: {id: T.KEY, ans: T.KEY, fail: T.may(T.BOOL)},
    },
    acts: kit => ({
      add(a, {id, way, ...v}) { if (!v.g) throw kit.bad('금액을 적어 주세요.'); const key = id || `n${(kit.book(a).things[way] || []).length + 1}`; return {id: key, undo: kit.put(a, way, key, v)}; },
      cut(a, {way, id}) { if (!kit.book(a).things[way]?.some(x => x.id === id)) throw kit.bad('이미 지운 것입니다.'); return {undo: kit.put(a, way, id, undefined)}; },
      rate(a, {n}) { return {undo: kit.set(a, 'rate', n)}; },
      many(a, {items}) { return {undo: kit.many(a, w => { items.forEach((x, i) => { if (!x.name) throw kit.bad('이름이 없는 것이 있습니다.'); w.put('buy', 'm' + i, {...x, date: kit.today()}); }); w.set('rate', items.length); })}; },
      async photo(a, {paths}) {
        const hold = kit.hold(a); hold.reading = paths.length; kit.changed(a);
        try { await part.wait; } finally { hold.reading = 0; }
        if (!kit.same(a)) return null;
        if (paths.some(p => p.includes('흐림'))) throw kit.bad('사진이 흐려 읽지 못했습니다.');
        for (const p of paths) fs.copyFileSync(p, path.join(kit.folder(a, '비품 사진'), path.basename(p)));
        return {n: paths.length, undo: kit.many(a, w => paths.forEach((p, i) => w.put('slip', 'p' + i, {name: '만든문구', g: 33000, date: '2026-12-01', photo: path.basename(p)})))};
      },
      /* 장부가 여쭌 것에 함께 답한다 */
      tell(a, {id, ans, fail}) { let told = null; const undo = kit.many(a, w => { w.put('slip', id, {name: '맞춘 입금', g: 1000, date: kit.today()}); told = w.answer(id, ans); if (fail) throw kit.bad('적다가 그만두었습니다.'); }); return {told, undo}; },
      paste() { const p = kit.picture(); if (!p) throw kit.bad('복사해 두신 그림이 없습니다.'); return {size: p.length}; },
      async out(a) { const file = kit.save(a, '비품.txt', Buffer.from((kit.done(a).things.buy || []).map(x => x.name).join('\n'))); return {file: path.basename(file), opened: await kit.show(file)}; },
    }),
    drops: {ext: ['jpg', 'png'], act: 'photo'},
    spends: things => { if (part.boom.has('spends')) throw Error('SPENDS'); return (things.buy || []).map(x => ({id: x.id, date: x.date, name: x.name, g: x.g, ...(x.got ? {got: x.got} : {}), cat: '장비와 소품', why: '비품', say: '비품 기록에 적으신 것입니다.'})); },
    lines: things => { if (part.boom.has('lines')) throw Error('LINES'); return (things.slip || []).map(x => ({id: x.id, kind: 'biz', date: x.date, name: x.name, g: x.g, card: '', ap: '', type: '일반', src: 'demo'})); },
    splits: b => { if (part.boom.has('splits')) throw Error('SPLITS'); return part.halves?.(b) || []; },
    sames: b => { if (part.boom.has('sames')) throw Error('SAMES'); return part.same?.(b) || []; },
    snap(b, kit, a) {
      if (part.boom.has('snap')) throw Error('SNAP');
      const list = way => (b.things[way] || []).map(x => ({id: x.id, name: x.name, g: x.g, date: x.date}));
      part.seen = b; part.made++;
      return {buy: list('buy'), slip: list('slip'), sum: (b.things.buy || []).reduce((n, x) => n + x.g, 0), rate: b.set.rate || 0, reading: kit.hold(a).reading || 0};
    },
    stop() { part.stopped++; },
  };
  return part;
}
module.exports = {demoPart};
