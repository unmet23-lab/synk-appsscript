'use strict';
// 브랜딩 · 홈페이지 제작 · 자동 답장 시험이 함께 쓰는 자리: 임시 폴더, 가짜 로그인, 사업계획서 한 벌. 실제 사용자 폴더와 네트워크는 쓰지 않는다.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {createOfficeFeatures, createFeatureStore} = require('../../src/office-features.cjs');

const YUHO = {synk_user_id: 'owner-1234567890', sessionGeneration: 1};
const OTHER = {synk_user_id: 'tester-1234567890', sessionGeneration: 1};
const PLAN = ['업종: 교육 서비스', '대상 고객: 직장인', '차별점: 1:1 맞춤 코칭', '상품: 온라인 강의'];
const DEPTS = [{id: 'mkt001', name: '마케팅부'}, {id: 'plan01', name: '기획부'}, {id: 'dev001', name: '개발부'}, {id: 'acc001', name: '회계부'}];

function fixture(t, {saveFile, turn, io, submit, now} = {}) {
  const userData = fs.mkdtempSync(path.join(fs.realpathSync.native(os.tmpdir()), 'solio-next3-'));
  t.after(() => fs.rmSync(userData, {recursive: true, force: true, maxRetries: 5}));
  let live = YUHO, tick = Date.UTC(2026, 11, 4);
  const f = createOfficeFeatures({userData, ...(io ? {io} : {}), departments: async () => DEPTS.map(d => ({...d, folder: path.join(userData, d.id)})), now: now || (() => (tick += 1000)),
    tasks: {featureRows: async () => ({ok: true, tasks: []}), submitFeature: async (_a, spec) => (submit ? submit(spec) : {ok: false, code: 'NOT_AVAILABLE'})},
    isCurrent: a => a.synk_user_id === live?.synk_user_id && a.sessionGeneration === live.sessionGeneration, saveFile, brandingTurn: turn});
  const store = createFeatureStore(userData);
  return {userData, f, store, as: a => { live = a; },
    act: (feature, action, args, dept = 'mkt001', a = YUHO) => f.act(a, {feature, departmentId: dept, action, args}),
    snap: (feature, dept = 'mkt001', a = YUHO) => f.snapshot(a, {feature, departmentId: dept}),
    dir: (feature, dept = 'mkt001', a = YUHO) => store.dir(a.synk_user_id, feature, dept),
    /* 사업계획서 읽기 하나 */
    plan(lines = PLAN, deptId = 'plan01') {
      const dir = store.dir(YUHO.synk_user_id, 'bizplan', deptId), file = path.join(userData, 'plan.md');
      fs.mkdirSync(path.join(dir, 'reads'), {recursive: true});
      fs.writeFileSync(file, lines.join('\n'));
      const st = fs.statSync(file), id = '20261203T000000Z-00000000-0000-4000-8000-000000000001';
      fs.writeFileSync(path.join(dir, 'list.json'), JSON.stringify({plan: {path: file, outline: []}, data: [], criteria: {mode: 'default', text: ''}}));
      fs.writeFileSync(path.join(dir, 'reads', id + '.json'), JSON.stringify({id, at: 1, status: 'ok', provider: 'claude', plan: {name: 'plan.md', kind: 'md', path: file, stat: {size: st.size, mtimeMs: Math.round(st.mtimeMs)}},
        data: [], paragraphs: lines.map(text => ({text, level: null, toc: false, inTable: false})), sections: [], items: [], notes: []}));
    },
    files(dir) { const out = []; const walk = d => { for (const e of fs.existsSync(d) ? fs.readdirSync(d, {withFileTypes: true}) : []) e.isDirectory() ? walk(path.join(d, e.name)) : out.push(e.name); }; walk(dir || userData); return out; }};
}
module.exports = {fixture, YUHO, OTHER, PLAN};
