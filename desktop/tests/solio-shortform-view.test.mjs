// 가게 숏폼 제작 방 화면 시험: 모델(solio-shortform-model.mjs) · 뷰(solio-shortform-view.mjs) · CSS(solio-shortform.css).
// - 화면에 나갈 수 있는 모든 글(정적 문구 · 본체 오류 안내 · 동적 안내)에서 확정 금지어와 구두점이 0건인지 본다.
// - 8개 화면 상태를 장면과 실제 DOM(tests/fixtures/mini-dom.mjs)으로 그려 보고, 영상 자동 재생 금지와 5칸 미리보기를 본다.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { SF_BANNED, SF_STATES, SF_TEXT, SF_CODE_TEXT, PRESETS, sfCodeSay, disclosureView, keptView, noticeFileName, createEditClock, buildShortformScene, sceneTexts } from '../renderer/solio-shortform-model.mjs';
import { mountSolioShortform } from '../renderer/solio-shortform-view.mjs';
import { createMiniWindow, MiniKeyboardEvent } from './fixtures/mini-dom.mjs';

const require = createRequire(import.meta.url);
const { ERROR_CODES } = require('../src/solio-shortform-host.cjs');
/* 장의 확정 금지 목록(정규식 그대로) */
const SPEC_BANNED = /[·—–]|Claude\s*Code|C2PA|BT\.709|LUFS|매니페스트|Brand\s*Kit|벤치마크|렌더|프리셋/u;
const clean = (text, where) => assert.doesNotMatch(String(text), SPEC_BANNED, `${where}: ${JSON.stringify(String(text)).slice(0, 120)}`);
const values = v => (typeof v === 'string' ? [v] : Array.isArray(v) ? v.flatMap(values) : v && typeof v === 'object' ? Object.values(v).flatMap(values) : []);
const tick = () => new Promise(r => setTimeout(r, 0));
async function settle(n = 10) { for (let i = 0; i < n; i++) await tick(); }

/* 주석을 걷고 글자(문자열 · 템플릿 글 조각)를 모은다. 정규식 글자는 코드로 남긴다 */
function stringsOf(src) {
  const out = [];
  let i = 0, last = '', code = '';
  const regexOk = () => /^$|[(,=:[!&|?{};+\-*%<>~^]$/.test(last) || /(?:^|[^\w$])(?:return|typeof|case|in|of|new|else)$/.test(code.trimEnd());
  while (i < src.length) {
    const c = src[i], n = src[i + 1];
    if (c === '/' && n === '/') { while (i < src.length && src[i] !== '\n') i++; continue; }
    if (c === '/' && n === '*') { const e = src.indexOf('*/', i + 2); i = e < 0 ? src.length : e + 2; continue; }
    if (c === "'" || c === '"') { let j = i + 1, s = ''; while (j < src.length && src[j] !== c) { if (src[j] === '\\') { s += src[j + 1]; j += 2; continue; } s += src[j++]; } out.push(s); code += src.slice(i, j + 1); i = j + 1; last = c; continue; }
    if (c === '`') {
      let j = i + 1, part = '';
      while (j < src.length && src[j] !== '`') {
        if (src[j] === '\\') { part += src[j + 1]; j += 2; continue; }
        if (src[j] === '$' && src[j + 1] === '{') {
          out.push(part); part = '';
          let depth = 1, k = j + 2; const start = k;
          while (k < src.length && depth) {
            const ch = src[k], nx = src[k + 1];
            if (ch === '/' && nx === '/') { while (k < src.length && src[k] !== '\n') k++; continue; }
            if (ch === '/' && nx === '*') { const e = src.indexOf('*/', k + 2); k = e < 0 ? src.length : e + 2; continue; }
            if (ch === "'" || ch === '"' || ch === '`') { k++; while (k < src.length && src[k] !== ch) { if (src[k] === '\\') k += 2; else k++; } k++; continue; }
            if (ch === '{') depth++; else if (ch === '}') depth--;
            k++;
          }
          out.push(...stringsOf(src.slice(start, k - 1)));
          j = k; continue;
        }
        part += src[j++];
      }
      out.push(part); code += src.slice(i, j + 1); i = j + 1; last = '`'; continue;
    }
    if (c === '/' && regexOk()) {
      let j = i + 1, cls = false;
      while (j < src.length) { const d = src[j]; if (d === '\\') { j += 2; continue; } if (d === '[') cls = true; else if (d === ']') cls = false; else if (d === '/' && !cls) break; j++; }
      j++; while (/[a-z]/i.test(src[j] || '')) j++;
      code += src.slice(i, j); i = j; last = 'x'; continue;
    }
    code += c; if (!/\s/.test(c)) last = c; i++;
  }
  return out;
}

/* ── 장면 자료 ── */
const SID = 'a0ffb858f153ec75';
const asset = (id, kind, extra = {}) => ({ assetId: id, kind, mascotName: kind === 'mascot' ? '아주 긴 이름의 동네 마스코트 콩이' : null, width: 512, height: 512, durationSec: kind === 'bgm' ? 20 : null, aiGenerated: 'no', deleteToken: 'tok-' + id, ...extra });
const LONG = '아주 긴 가게 이름이 들어가는 동네 카페 마스코트 하우스 본점';
const captions = [
  { index: 0, kind: 'content', text: '겨울 한정 딸기 라떼가 새로 나왔어요', lines: ['겨울 한정 딸기 라떼가', '새로 나왔어요'], frames: 60 },
  { index: 1, kind: 'content', text: '딸기 라떼', lines: ['딸기 라떼'], frames: 90 },
  { index: 2, kind: 'content', text: '5,500원', lines: ['5,500원'], frames: 60 },
  { index: 3, kind: 'endcard', text: '지금 매장에서 만나요', lines: ['지금 매장에서 만나요'], frames: 90 },
];
const run = (status, disclosure = null, extra = {}) => ({ runId: 'run0000001', status, version: 2, preset: 'sf-cafe-15s', createdAt: 1, error: null, mp4Sha256: 'a'.repeat(64), exported: false,
  editCount: 0, aiCopyAdopted: false, captions, accent: '#FF6600', accentChoices: ['#FF6600', '#222222', '#FFFFFF'], lastPhrase: '지금 매장에서 만나요', brandName: LONG, disclosure, ...extra });
const NO_AI = { anyAiGenerated: false, realisticSynthetic: false, c2paAiLabelCompliant: true, c2paPresent: false, validAiClaim: false, manualToggleState: 'not_needed' };
const AI_REQ = { anyAiGenerated: true, realisticSynthetic: true, c2paAiLabelCompliant: false, c2paPresent: false, validAiClaim: false, manualToggleState: 'required' };
const snap = (assets, runs, extra = {}) => ({ ok: true, stores: [{ storeId: SID, name: LONG }, { storeId: 'b'.repeat(16), name: '분식집' }], storeId: SID, canExport: true,
  presets: PRESETS, rev: 3, assets, runs, aggregates: { visits14: 4, exported14: 1 }, notices: [], wipeTokens: { store: 'w1', member: 'w2' }, brand: null, ...extra });
const FULL = [asset('mascot0001', 'mascot'), asset('photo00001', 'store_photo'), asset('music00001', 'bgm')];
const KEPT = [{ path: 'C:\\Users\\사장님\\Videos\\우리 가게 영상.mp4', classification: 'confirmed_incomplete_artifact', suggestedName: '우리 가게 영상-다시저장.mp4' },
  { path: 'C:\\Users\\사장님\\Videos\\우리 가게 영상.shortform-manifest.json', classification: 'ownership_unconfirmed', suggestedName: 'x-다시저장.json' }];
const STATES = {
  loading: { snapshot: null },
  first_setup: { snapshot: snap([], []) },
  insufficient: { snapshot: snap([asset('mascot0001', 'mascot')], []) },
  ready: { snapshot: snap(FULL, []) },
  progress: { snapshot: snap(FULL, [run('rendering')]) },
  editing: { snapshot: snap(FULL, [run('completed', NO_AI)]) },
  disclosure_pending: { snapshot: snap(FULL, [run('completed', AI_REQ)], { notices: KEPT }) },
  export_failed: { snapshot: snap(FULL, [run('completed', NO_AI)]), local: { exportError: 'EXPORT_INCOMPLETE', kept: KEPT } },
};

test('확정 문구: 구역 · 버튼 · AI 표시 안내가 장의 고정 글 그대로 있고, 모든 정적 · 오류 · 안내 글에 금지어와 구두점이 0건이다', () => {
  for (const [k, v] of Object.entries(SF_TEXT)) clean(v, 'SF_TEXT.' + k);
  for (const [k, v] of Object.entries(SF_CODE_TEXT)) clean(v, 'SF_CODE_TEXT.' + k);
  assert.equal(SF_BANNED.source, SPEC_BANNED.source, '모델의 금지 목록이 장과 같다');
  assert.equal(SF_TEXT.assetsTitle, '마스코트와 가게 자료');
  assert.deepEqual(PRESETS.map(p => [p.id, p.label]), [['sf-cafe-15s', '신메뉴 홍보'], ['sf-lunch-15s', '점심과 특가 안내'], ['sf-event-15s', '시즌 이벤트']]);
  assert.equal(SF_TEXT.editTitle, '글자 고치기');
  assert.equal(SF_TEXT.saveVideo, '영상 저장');
  assert.equal(SF_TEXT.saveDraft, '성능 측정 초안 저장');
  assert.equal(SF_TEXT.disclosureTitle, '올릴 때 꼭 켜세요');
  assert.equal(SF_TEXT.noAi, 'AI 생성 자료 없음 (별도 AI 표시 불필요)');
  // 본체의 모든 오류 낱말은 쉬운 고정 문장으로 바뀐다(모르는 낱말도 금지어 없는 일반 안내)
  for (const code of ERROR_CODES) { assert.ok(SF_CODE_TEXT[code], '안내 문장 ' + code); clean(sfCodeSay(code), code); }
  clean(sfCodeSay('SOMETHING_NEW_FROM_HOST'), '모르는 낱말');
  assert.equal(sfCodeSay('SOMETHING_NEW_FROM_HOST'), SF_CODE_TEXT.NOT_AVAILABLE);
  // 화면 원천 글자(주석 제외)에도 금지어 0건
  for (const f of ['../renderer/solio-shortform-model.mjs', '../renderer/solio-shortform-view.mjs']) {
    const src = fs.readFileSync(new URL(f, import.meta.url), 'utf8');
    for (const s of stringsOf(src)) clean(s, f);
  }
});

test('AI 표시 안내: anyAiGenerated가 참이면 올릴 때 꼭 켜세요 아래 YouTube · TikTok · Instagram 각 행에 파일 확인 사실과 켤 표시를 한 줄씩, 거짓이면 AI 생성 자료 없음 한 줄', () => {
  const ai = disclosureView(AI_REQ);
  assert.equal(ai.title, '올릴 때 꼭 켜세요');
  assert.deepEqual(ai.rows.map(r => r.platform), ['YouTube', 'TikTok', 'Instagram']);
  for (const r of ai.rows) { assert.match(r.fact, /^파일 확인: /); assert.match(r.action, /^올릴 때: /); clean(r.fact + r.action, r.platform); assert.ok(!/\n/.test(r.fact + r.action)); }
  assert.equal(ai.state, 'required');
  const signed = disclosureView({ ...AI_REQ, validAiClaim: true, realisticSynthetic: false, manualToggleState: 'not_needed', c2paAiLabelCompliant: true });
  assert.notEqual(signed.rows[1].fact, ai.rows[1].fact, '파일에서 확인한 사실이 바뀌면 글도 바뀐다');
  assert.notEqual(signed.rows[2].fact, ai.rows[2].fact);
  assert.deepEqual(disclosureView(NO_AI), { mode: 'none', title: 'AI 생성 자료 없음 (별도 AI 표시 불필요)', rows: [] });
  assert.equal(disclosureView(null).mode, 'none');
  assert.deepEqual(keptView(KEPT).map(k => k.kind), [SF_TEXT.keptConfirmed, SF_TEXT.keptUnknown]);
});

test('활성 편집 시간: 60초가 넘는 쉼은 빼고 센다', () => {
  let t = 0;
  const c = createEditClock(() => t);
  c.touch(); t += 10000; c.touch(); t += 30000; c.touch(); t += 120000; c.touch(); t += 5000; c.touch();
  assert.equal(c.seconds(), 45);
  c.reset(); assert.equal(c.seconds(), 0);
});

test('8개 화면 상태: 장면이 상태를 정확히 고르고 장면 글에 금지어가 없다', () => {
  assert.equal(SF_STATES.length, 8);
  const seen = new Set();
  for (const [want, { snapshot, local }] of Object.entries(STATES)) {
    const sc = buildShortformScene({ snapshot, local });
    assert.equal(sc.state, want);
    seen.add(sc.state);
    for (const s of sceneTexts(sc)) clean(s, want);
  }
  assert.deepEqual([...seen].sort(), [...SF_STATES].sort());
  assert.equal(buildShortformScene({ snapshot: STATES.ready.snapshot, local: { planError: 'INSUFFICIENT_STORE_ASSETS' } }).state, 'insufficient', '사실이 모자라면 자료 부족');
  assert.equal(buildShortformScene({ snapshot: STATES.editing.snapshot, local: { newDraft: true } }).state, 'ready', '새 영상 만들기');
  assert.equal(buildShortformScene({ snapshot: { ok: false, code: 'AUTH_CHANGED' } }).message, SF_CODE_TEXT.AUTH_CHANGED);
});

function fakeApi(snapshot) {
  const calls = [];
  const api = { calls,
    snapshot: async input => { calls.push(['snapshot', input]); return snapshot === null ? new Promise(() => {}) : snapshot; },
    media: async input => { calls.push(['media', input]); return { ok: true, mime: input.kind === 'video' ? 'video/mp4' : 'image/jpeg', bytes: new Uint8Array([1, 2, 3]) }; },
    onProgress: () => () => {} };
  for (const k of ['saveAsset', 'deleteAsset', 'plan', 'render', 'reviseText', 'confirmPlatformAiDisclosure', 'exportVideo', 'exportBenchmarkDraft', 'cancel', 'wipe']) api[k] = async input => { calls.push([k, input]); return { ok: true }; };
  return api;
}
const textOf = node => {
  const parts = [node.textContent || ''];
  for (const el of node.querySelectorAll ? node.querySelectorAll('input,textarea,[aria-label],[title],[alt]') : []) {
    if (typeof el.value === 'string' && el.value) parts.push(el.value);
    for (const attr of ['placeholder', 'aria-label', 'title', 'alt']) { const v = el.getAttribute?.(attr); if (v) parts.push(v); }
  }
  return parts.join('\n');
};
test('DOM: 8개 상태를 실제로 그려도 금지어 0건, 영상은 자동 재생하지 않고(controls · preload=metadata), 미리보기는 5칸이며 화면이 파일 경로를 본체로 보내지 않는다', async () => {
  for (const [want, { snapshot, local }] of Object.entries(STATES)) {
    const { document } = createMiniWindow({ width: 390, height: 844 });
    const host = document.createElement('div');
    document.body.append(host);
    const api = fakeApi(snapshot);
    const room = mountSolioShortform({ doc: document, api, host });
    assert.equal(room.open(), true);
    await settle();
    if (local) room.setLocal(local);
    await settle();
    assert.equal(room.frame.dataset.state, want, want);
    clean(textOf(room.frame), want + ' DOM');
    const video = room.frame.querySelector('video');
    if (['editing', 'disclosure_pending'].includes(want)) {
      assert.ok(video, want + ' 재생기');
      assert.equal(video.hasAttribute('autoplay'), false, '자동 재생 금지');
      assert.equal(video.hasAttribute('controls'), true);
      assert.equal(video.getAttribute('preload'), 'metadata');
      assert.equal(room.frame.querySelectorAll('.ssf-strip .ssf-cell').length, 5, '5칸 미리보기');
      assert.ok(textOf(room.frame).includes('글자 고치기') && textOf(room.frame).includes('영상 저장') && textOf(room.frame).includes('성능 측정 초안 저장'));
    } else assert.equal(video, null);
    if (want === 'disclosure_pending') {
      const t = textOf(room.frame);
      assert.ok(t.includes('올릴 때 꼭 켜세요') && t.includes('YouTube') && t.includes('TikTok') && t.includes('Instagram'));
      assert.ok(t.includes(SF_TEXT.unconfirmed), '미확인 경고');
      assert.ok(t.includes('우리 가게 영상.mp4'), '끝까지 저장되지 못한 파일 배너');
    }
    if (want === 'editing') assert.ok(textOf(room.frame).includes('AI 생성 자료 없음 (별도 AI 표시 불필요)'));
    if (want === 'first_setup' || want === 'ready') assert.ok(textOf(room.frame).includes('마스코트와 가게 자료'));
    if (want === 'ready') for (const p of PRESETS) assert.ok(textOf(room.frame).includes(p.label));
    if (want === 'export_failed') { assert.ok(textOf(room.frame).includes(SF_TEXT.kept)); assert.ok(textOf(room.frame).includes('다시저장')); }
    if (want === 'progress') assert.ok(room.frame.querySelector('button[data-act="stop"]'), '그만두기');
    for (const [, input] of api.calls) for (const v of values(input)) assert.doesNotMatch(String(v), /^[A-Za-z]:\\|^\//, '경로 글자를 보내지 않는다');
    room.close();
    assert.equal(room.isOpen(), false);
  }
});

test('DOM: 방 진입은 enter_room과 roomSessionId로 한 번, 실제 단추 클릭·입력으로 전 흐름과 오류 복구가 동작하며 어떤 호출도 파일 경로를 보내지 않는다', async () => {
  const { document } = createMiniWindow();
  const host = document.createElement('div'); document.body.append(host);
  const api = fakeApi(STATES.ready.snapshot);
  api.plan = async input => {
    api.calls.push(['plan', input]);
    if (Object.keys(input.facts || {}).length < 2) return { ok: false, code: 'INSUFFICIENT_STORE_ASSETS' };
    return { ok: true, runId: 'run9999999' };
  };
  api.render = async input => { api.calls.push(['render', input]); return new Promise(() => {}); };
  const room = mountSolioShortform({ doc: document, api, host });
  room.open(); await settle();
  const first = api.calls.find(c => c[0] === 'snapshot');
  assert.equal(first[1].reason, 'enter_room');
  assert.match(first[1].roomSessionId, /^[A-Za-z0-9_-]{8,80}$/);
  // B4 · CB1: 실제 DOM 단추 클릭 위임 검증
  const click = sel => {
    const b = room.frame.querySelector(sel);
    assert.ok(b, sel);
    assert.equal(b.disabled, false, sel + ' enabled');
    b.click();
  };
  click('button[data-act="declare"][data-arg="mascot"]'); await settle();
  assert.equal(room.frame.querySelector('button[data-act="pick"]').disabled, true, '권리 확인 전');
  click('button[data-act="decl-rights"]'); await settle();
  click('button[data-act="pick"]'); await settle();
  const save = api.calls.find(c => c[0] === 'saveAsset')[1];
  assert.deepEqual(Object.keys(save).sort(), ['declaration', 'kind', 'requestId', 'storeId']);
  assert.equal(save.declaration.rightsConfirmed, true);
  // A1 · CA1: 사실 부족 실패 후 입력 수정 시 영상 만들기 단추가 다시 켜진다
  click('button[data-act="make"]'); await settle();
  assert.equal(room.frame.dataset.state, 'insufficient');
  assert.equal(room.frame.querySelector('button[data-act="make"]').disabled, true);
  const f1 = room.frame.querySelector('[data-field="fact:menuName"]');
  f1.value = '딸기 라떼';
  f1.dispatchEvent(new (document.defaultView?.Event || class { constructor(t) { this.type = t; this.bubbles = true; } })('input', { bubbles: true }));
  await settle();
  assert.equal(room.frame.dataset.state, 'ready', '입력 수정으로 insufficient 잠금 해제');
  assert.equal(room.frame.querySelector('button[data-act="make"]').disabled, false);
  const f2 = room.frame.querySelector('[data-field="fact:price"]');
  f2.value = '5,500원';
  f2.dispatchEvent(new (document.defaultView?.Event || class { constructor(t) { this.type = t; this.bubbles = true; } })('input', { bubbles: true }));
  // A5 · CA3: plan 직후 그만두기가 방금 만든 run9999999를 정확히 취소한다
  click('button[data-act="make"]'); await settle();
  assert.equal(room.frame.dataset.state, 'progress');
  const stopBtn = room.frame.querySelector('button[data-act="stop"]');
  assert.equal(stopBtn.dataset.arg, 'run9999999');
  click('button[data-act="stop"]'); await settle();
  assert.equal(api.calls.find(c => c[0] === 'cancel')?.[1]?.runId, 'run9999999');
  // A4 · CA4: 초안 저장 실패 시 다시 저장하기는 초안 저장(exportBenchmarkDraft)을 다시 부른다
  const api2 = fakeApi(STATES.editing.snapshot);
  api2.exportBenchmarkDraft = async input => { api2.calls.push(['exportBenchmarkDraft', input]); return { ok: false, code: 'EXPORT_TARGET_EXISTS', preserved: KEPT }; };
  api2.wipe = async input => { api2.calls.push(['wipe', input]); return { ok: true, preserved: KEPT }; };
  const room2 = mountSolioShortform({ doc: document, api: api2, host });
  room2.open(); await settle();
  room2.frame.querySelector('button[data-act="save-draft"]').click(); await settle();
  assert.equal(room2.frame.dataset.state, 'export_failed');
  room2.frame.querySelector('button[data-act="retry-save"]').click(); await settle();
  assert.equal(api2.calls.filter(c => c[0] === 'exportBenchmarkDraft').length, 2, '초안 재시도는 exportBenchmarkDraft를 부른다');
  assert.equal(api2.calls.filter(c => c[0] === 'exportVideo').length, 0);
  // A3 · CA5: wipe 성공 뒤 보존 파일 안내가 화면에 표시된다
  room2.frame.querySelector('button[data-act="wipe"]').click(); await settle();
  room2.frame.querySelector('button[data-act="wipe-yes"]').click(); await settle();
  assert.ok(textOf(room2.frame).includes('우리 가게 영상.mp4'), 'wipe 뒤 보존 안내 표시');
  // CB2: 모든 호출 입력에 파일 경로가 없다
  for (const [, input] of [...api.calls, ...api2.calls]) for (const v of values(input)) assert.doesNotMatch(String(v), /^[A-Za-z]:\\|^\//, '경로 글자를 보내지 않는다');
  room.close(); room2.close();
});

test('DOM: 지우기는 쓰던 글을 먼저 버린 뒤 부르고, 앞서 나간 읽기의 늦은 답을 쓰지 않는다(통합 합류 설계 5-6절)', async () => {
  const { document } = createMiniWindow();
  const host = document.createElement('div'); document.body.append(host);
  let push, late, wiped, hold = false, draftAtWipe = null;
  const api = fakeApi(STATES.ready.snapshot);
  api.snapshot = async input => { api.calls.push(['snapshot', input]); return hold ? new Promise(r => { late = r; }) : STATES.ready.snapshot; };
  api.onProgress = cb => { push = cb; return () => {}; };
  const room = mountSolioShortform({ doc: document, api, host }), field = () => room.frame.querySelector('[data-field="fact:menuName"]');
  api.wipe = async input => { api.calls.push(['wipe', input]); draftAtWipe = field()?.value || ''; return new Promise(r => { wiped = r; }); };
  room.open(); await settle();
  field().value = '딸기 라떼';
  field().dispatchEvent(new (document.defaultView?.Event || class { constructor(t) { this.type = t; this.bubbles = true; } })('input', { bubbles: true }));
  await settle();
  room.frame.querySelector('button[data-act="wipe"]').click(); await settle();
  hold = true; push(); await settle();
  assert.equal(typeof late, 'function');
  room.frame.querySelector('button[data-act="wipe-yes"]').click(); await settle();
  assert.equal(api.calls.filter(c => c[0] === 'wipe').length, 1);
  assert.equal(draftAtWipe, '', '부르기 전에 쓰던 글이 비었다');
  late(STATES.editing.snapshot); await settle();
  assert.notEqual(room.frame.dataset.state, 'editing', '지우기 전의 실행이 다시 서지 않는다');
  hold = false; wiped({ ok: true, preserved: [] }); await settle();
  assert.equal(room.frame.dataset.state, 'ready');
  assert.ok(textOf(room.frame).includes(SF_TEXT.wiped));
  room.close();
});

for (const [how, refuse] of [['거절되면', () => ({ ok: false, code: 'SHORTFORM_CONFIRM_TOKEN_INVALID' })], ['답 대신 오류를 던져도', () => { throw Error('다리가 끊김'); }]]) test(`DOM: 지우기가 ${how} 버렸던 글을 되돌려 놓고 까닭을 보인다`, async () => {
  const { document } = createMiniWindow();
  const host = document.createElement('div'); document.body.append(host);
  const api = fakeApi(STATES.ready.snapshot);
  api.wipe = async input => { api.calls.push(['wipe', input]); return refuse(); };
  const room = mountSolioShortform({ doc: document, api, host }), field = () => room.frame.querySelector('[data-field="fact:menuName"]');
  room.open(); await settle();
  field().value = '딸기 라떼';
  field().dispatchEvent(new (document.defaultView?.Event || class { constructor(t) { this.type = t; this.bubbles = true; } })('input', { bubbles: true }));
  room.frame.querySelector('button[data-act="wipe"]').click(); await settle();
  room.frame.querySelector('button[data-act="wipe-yes"]').click(); await settle();
  assert.equal(api.calls.filter(c => c[0] === 'wipe').length, 1);
  assert.equal(field().value, '딸기 라떼');
  assert.equal(room.frame.querySelector('button[data-act="wipe-yes"]'), null, '확인 묶음은 닫힌다');
  assert.ok(!textOf(room.frame).includes(SF_TEXT.wiped));
  room.close();
});

test('DOM: 모달 dialog의 cancel 이벤트(Escape)가 openFlag와 정리 콜백을 정확히 닫는다(A2 · CA2)', async () => {
  const { document } = createMiniWindow();
  let closed = 0;
  const api = fakeApi(STATES.ready.snapshot);
  const room = mountSolioShortform({ doc: document, api, onClose: () => { closed++; } });
  room.open(); await settle();
  room.frame.dispatchEvent(new (document.defaultView?.Event || class { constructor(t) { this.type = t; } })('cancel'));
  assert.equal(room.isOpen(), false);
  assert.equal(closed, 1);
});

test('CSS: 순흑 옵시디언 · 1px 헤어라인 · 젤리 알약, 밑줄 · 형광펜 금지, prefers-reduced-motion, 9:16 재생기와 5칸 균등 그리드', () => {
  const css = fs.readFileSync(new URL('../renderer/solio-shortform.css', import.meta.url), 'utf8');
  const body = css.replace(/\/\*[\s\S]*?\*\//g, '');
  assert.match(body, /background:#000/);
  assert.match(body, /1px solid var\(--hair/);
  assert.match(body, /border-radius:999px/);
  assert.doesNotMatch(body, /text-decoration\s*:\s*underline|<mark|mark\{|text-shadow|box-shadow:\s*(?!inset\s+0\s+0\s+0\s+1px|0\s+0\s+0\s+2px)/i);
  assert.match(body, /@media \(prefers-reduced-motion:reduce\)/);
  assert.match(body, /\.ssf-player\{[^}]*aspect-ratio:9\/16/);
  assert.match(body, /\.ssf-strip\{[^}]*grid-template-columns:repeat\(5,minmax\(0,1fr\)\)/);
  assert.match(body, /\.ssf-shell\{[^}]*overflow-x:hidden/);
  const view = fs.readFileSync(new URL('../renderer/solio-shortform-view.mjs', import.meta.url), 'utf8');
  assert.doesNotMatch(view.replace(/\/\*[\s\S]*?\*\//g, ''), /autoplay|\.play\(\)|innerHTML|file:\/\//, '자동 재생 · innerHTML · file 주소 금지');
});

/* ── Mac 파일 잠금 안내 ── */
const LOCK_INCOMPLETE = { path: '/Users/boss/Movies/우리 가게 영상.mp4', classification: 'confirmed_incomplete_artifact', lockMayRemain: true, unlockPendingReason: 'LOCK_CTIME_MISSING', suggestedName: '우리 가게 영상-다시저장.mp4' };
const LOCK_COMPLETED = { path: '/Users/boss/Movies/완성 영상.mp4', classification: 'exported_completed_lock_pending', lockMayRemain: true, unlockPendingReason: 'VOLUME_MISSING', suggestedName: '완성 영상-다시저장.mp4' };
const INTERNAL = ['LOCK_CTIME_MISSING', 'VOLUME_MISSING'];

test('저장 안전 장치 오류: 환경 미지원과 고른 드라이브 미지원을 서로 다른 문구로 안내하고 예전 Windows 전용 문구가 없다', () => {
  const env = SF_CODE_TEXT.EXPORT_LOCK_UNSUPPORTED, vol = SF_CODE_TEXT.EXPORT_VOLUME_UNSUPPORTED;
  assert.equal(env, '안전 저장 기능을 켜지 못해 저장하지 않았습니다. 다시 눌러 보고, 계속 안 되면 앱을 다시 설치해 주세요.');
  assert.equal(vol, '고른 드라이브나 폴더에서는 안전 저장을 쓸 수 없어 저장하지 않았습니다. USB나 네트워크 폴더 대신 내 문서나 바탕 화면처럼 이 컴퓨터 안의 폴더를 골라 다시 저장해 주세요.');
  assert.notEqual(env, vol);
  assert.ok(!env.includes('폴더를 골라'), '환경 미지원은 폴더를 바꾸라고 하지 않는다');
  assert.ok(vol.includes('내 문서나 바탕 화면처럼 이 컴퓨터 안의 폴더'), '드라이브 미지원은 저장 위치 변경 안내');
  assert.ok(env.includes('앱을 다시 설치해 주세요'), '환경 미지원은 다시 누르고 안 되면 앱을 다시 설치하라고 안내');
  assert.ok(!env.includes('이 PC'), '컴퓨터 지칭 통일');
  for (const v of Object.values(SF_CODE_TEXT)) assert.ok(!v.includes('지금은 Windows PC에서만'));
  for (const [k, v] of [['EXPORT_LOCK_UNSUPPORTED', env], ['EXPORT_VOLUME_UNSUPPORTED', vol]]) {
    clean(v, k); assert.doesNotMatch(v, SF_BANNED, k); assert.ok(!v.includes('이 PC'), k);
    assert.equal(sfCodeSay(k), v); assert.ok(ERROR_CODES.includes(k), '본체 오류 목록에 있다: ' + k);
  }
  assert.equal(SF_TEXT.dismissNotice, '안내 닫기'); clean(SF_TEXT.dismissNotice, 'SF_TEXT.dismissNotice');
  assert.equal(SF_TEXT.dismissNoticeDone, '안내를 닫았습니다.'); clean(SF_TEXT.dismissNoticeDone, 'SF_TEXT.dismissNoticeDone');
  for (const k of ['lockNoticeTitle', 'keptLockOnly', 'keptCompletedLock', 'keptLockHint']) { assert.equal(typeof SF_TEXT[k], 'string'); clean(SF_TEXT[k], 'SF_TEXT.' + k); }
});

test('컴퓨터 지칭 통일: SF_TEXT와 SF_CODE_TEXT 어디에도 \'이 PC\'가 남지 않는다', () => {
  for (const v of values(SF_TEXT)) assert.ok(!v.includes('이 PC'), `SF_TEXT: ${v}`);
  for (const v of values(SF_CODE_TEXT)) assert.ok(!v.includes('이 PC'), `SF_CODE_TEXT: ${v}`);
  assert.equal(SF_TEXT.progressLead, '보통 1분 안에 끝납니다. 이 컴퓨터 안에서만 만듭니다.');
  assert.equal(SF_CODE_TEXT.STORAGE, '이 컴퓨터에 저장하지 못했습니다. 남은 공간을 확인해 주세요.');
  assert.equal(SF_CODE_TEXT.ADAPTER_DISABLED, '지금은 이 컴퓨터 안에서 만드는 방식만 쓸 수 있습니다.');
});

test('keptView: 잠금이 남을 수 있는 항목은 잠금 해제 안내를 붙이고, 완성 파일에는 새 이름 예시를 붙이지 않으며 내부 코드를 내보내지 않는다', () => {
  const [inc, done, plain] = keptView([LOCK_INCOMPLETE, LOCK_COMPLETED, KEPT[1]]);
  assert.deepEqual(inc, { path: LOCK_INCOMPLETE.path, kind: SF_TEXT.keptConfirmed, newName: '우리 가게 영상-다시저장.mp4', completed: false, lockMayRemain: true, lockHint: SF_TEXT.keptLockHint, noticeId: '' });
  assert.deepEqual(done, { path: LOCK_COMPLETED.path, kind: SF_TEXT.keptCompletedLock, newName: '', completed: true, lockMayRemain: true, lockHint: SF_TEXT.keptLockHint, noticeId: '' });
  assert.equal(plain.lockHint, ''); assert.equal(plain.lockMayRemain, false); assert.equal(plain.completed, false);
  const all = values(keptView([LOCK_INCOMPLETE, LOCK_COMPLETED, KEPT[1]])).join('\n');
  for (const code of INTERNAL) assert.ok(!all.includes(code), code + ' 미노출');
  // 완성 분류가 아니어도 lockMayRemain이 참이면 안내를 붙인다
  assert.equal(keptView([{ path: '/x.mp4', classification: 'ownership_unconfirmed', lockMayRemain: true }])[0].lockHint, SF_TEXT.keptLockHint);
});

test('sceneTexts: 보존 안내의 잠금 해제 안내까지 모으고 금지어가 0건이다', () => {
  const sc = buildShortformScene({ snapshot: snap(FULL, [run('completed', NO_AI)], { notices: [LOCK_COMPLETED] }), local: { kept: [LOCK_INCOMPLETE] } });
  const texts = sceneTexts(sc);
  assert.ok(texts.filter(t => t === SF_TEXT.keptLockHint).length >= 2, '알림과 보존 양쪽의 잠금 안내를 모은다');
  assert.ok(texts.includes(SF_TEXT.keptCompletedLock));
  for (const t of texts) { clean(t, 'scene'); for (const code of INTERNAL) assert.ok(!t.includes(code)); }
});

async function mountWith(snapshot, api = fakeApi(snapshot)) {
  const { document } = createMiniWindow({ width: 390, height: 844 });
  const host = document.createElement('div'); document.body.append(host);
  const room = mountSolioShortform({ doc: document, api, host });
  room.open(); await settle();
  return { room, api };
}

test('DOM: 완성 파일의 잠금 알림만 있으면 잠금 제목과 다시 저장이 필요 없다는 안내를 보인다', async () => {
  const { room } = await mountWith(snap(FULL, [run('completed', NO_AI)], { notices: [LOCK_COMPLETED] }));
  const t = textOf(room.frame);
  for (const want of [SF_TEXT.lockNoticeTitle, SF_TEXT.keptLockOnly, SF_TEXT.keptCompletedLock, SF_TEXT.keptLockHint]) assert.ok(t.includes(want), want);
  for (const not of [SF_TEXT.noticeTitle, SF_TEXT.kept, SF_TEXT.newName, ...INTERNAL]) assert.ok(!t.includes(not), not);
  clean(t, '잠금 알림 DOM');
  room.close();
});

test('DOM: 미완성 파일과 완성 파일 알림이 섞이면 두 블록으로 나눠 각자 맞는 제목과 안내를 두고 행마다 잠금 안내를 보인다', async () => {
  const { room } = await mountWith(snap(FULL, [run('completed', NO_AI)], { notices: [LOCK_INCOMPLETE, LOCK_COMPLETED] }));
  const blocks = [...room.frame.querySelectorAll('.ssf-kept')];
  assert.equal(blocks.length, 2, '미완성 블록과 완성 잠금 블록으로 나뉜다');
  const [inc, done] = blocks.map(textOf);
  for (const want of [SF_TEXT.noticeTitle, SF_TEXT.kept, SF_TEXT.keptConfirmed, SF_TEXT.keptLockHint]) assert.ok(inc.includes(want), '미완성 블록: ' + want);
  for (const not of [SF_TEXT.lockNoticeTitle, SF_TEXT.keptLockOnly, SF_TEXT.keptCompletedLock]) assert.ok(!inc.includes(not), '미완성 블록에 없음: ' + not);
  for (const want of [SF_TEXT.lockNoticeTitle, SF_TEXT.keptLockOnly, SF_TEXT.keptCompletedLock, SF_TEXT.keptLockHint]) assert.ok(done.includes(want), '완성 블록: ' + want);
  for (const not of [SF_TEXT.noticeTitle, SF_TEXT.kept, SF_TEXT.newName]) assert.ok(!done.includes(not), '완성 블록에 없음: ' + not);
  const t = textOf(room.frame);
  assert.equal(room.frame.querySelectorAll('.ssf-lock-hint').length, 2, '행마다 잠금 안내');
  assert.equal(t.split(SF_TEXT.keptLockHint).length - 1, 2);
  for (const code of INTERNAL) assert.ok(!t.includes(code));
  clean(t, '섞인 알림 DOM');
  room.close();
});

test('DOM: 지우기 뒤 보존 파일에 미완성과 완성이 섞이면 보존 안내 블록과 완성 잠금 블록으로 나뉜다', async () => {
  const snapshot = snap(FULL, [run('completed', NO_AI)]);
  const api = fakeApi(snapshot);
  api.wipe = async input => { api.calls.push(['wipe', input]); return { ok: true, preserved: [LOCK_INCOMPLETE, LOCK_COMPLETED] }; };
  const { room } = await mountWith(snapshot, api);
  room.frame.querySelector('button[data-act="wipe"]').click(); await settle();
  room.frame.querySelector('button[data-act="wipe-yes"]').click(); await settle();
  const blocks = [...room.frame.querySelectorAll('.ssf-kept')];
  assert.equal(blocks.length, 2, '보존 블록과 완성 잠금 블록으로 나뉜다');
  const [inc, done] = blocks.map(textOf);
  for (const want of [SF_TEXT.keptTitle, SF_TEXT.kept, SF_TEXT.keptConfirmed, SF_TEXT.keptLockHint]) assert.ok(inc.includes(want), '보존 블록: ' + want);
  for (const not of [SF_TEXT.lockNoticeTitle, SF_TEXT.keptLockOnly, SF_TEXT.keptCompletedLock]) assert.ok(!inc.includes(not), '보존 블록에 없음: ' + not);
  for (const want of [SF_TEXT.lockNoticeTitle, SF_TEXT.keptLockOnly, SF_TEXT.keptCompletedLock, SF_TEXT.keptLockHint]) assert.ok(done.includes(want), '완성 블록: ' + want);
  for (const not of [SF_TEXT.keptTitle, SF_TEXT.kept, SF_TEXT.newName]) assert.ok(!done.includes(not), '완성 블록에 없음: ' + not);
  const t = textOf(room.frame);
  assert.equal(t.split(SF_TEXT.keptLockHint).length - 1, 2);
  for (const code of INTERNAL) assert.ok(!t.includes(code));
  clean(t, '섞인 보존 DOM');
  room.close();
});

test('DOM: 지우기 뒤 보존된 완성 파일은 잠금 해제 안내와 함께 보인다', async () => {
  const snapshot = snap(FULL, [run('completed', NO_AI)]);
  const api = fakeApi(snapshot);
  api.wipe = async input => { api.calls.push(['wipe', input]); return { ok: true, preserved: [LOCK_COMPLETED] }; };
  const { room } = await mountWith(snapshot, api);
  room.frame.querySelector('button[data-act="wipe"]').click(); await settle();
  room.frame.querySelector('button[data-act="wipe-yes"]').click(); await settle();
  const t = textOf(room.frame);
  for (const want of [SF_TEXT.keptTitle, SF_TEXT.keptLockOnly, SF_TEXT.keptCompletedLock, SF_TEXT.keptLockHint]) assert.ok(t.includes(want), want);
  assert.ok(!t.includes(SF_TEXT.kept));
  for (const code of INTERNAL) assert.ok(!t.includes(code));
  clean(t, '지우기 뒤 DOM');
  room.close();
});

/* ── 볼륨 미지원 · 안내 닫기 ── */
test('볼륨 미지원 문구표(네온 확정): 파일을 만든 뒤 중단한 경우의 경고와 보존 안내는 확정 원문 그대로다', () => {
  assert.equal(SF_TEXT.keptVolumeUnsupported, '이미 만든 파일은 지우지 않고 그대로 두었습니다. 이 컴퓨터 안의 다른 폴더를 골라 다시 저장해 주세요.');
  assert.equal(SF_CODE_TEXT.EXPORT_VOLUME_UNSUPPORTED_INCOMPLETE, '고른 드라이브나 폴더에서는 안전 저장을 끝까지 마칠 수 없어 중단했습니다. USB나 네트워크 폴더 대신 내 문서나 바탕 화면처럼 이 컴퓨터 안의 폴더를 골라 다시 저장해 주세요.');
  assert.equal(SF_CODE_TEXT.EXPORT_VOLUME_UNSUPPORTED, '고른 드라이브나 폴더에서는 안전 저장을 쓸 수 없어 저장하지 않았습니다. USB나 네트워크 폴더 대신 내 문서나 바탕 화면처럼 이 컴퓨터 안의 폴더를 골라 다시 저장해 주세요.');
  for (const v of [SF_TEXT.keptVolumeUnsupported, SF_CODE_TEXT.EXPORT_VOLUME_UNSUPPORTED_INCOMPLETE]) { clean(v, 'volume'); assert.doesNotMatch(v, SF_BANNED); assert.ok(!v.includes('저장하지 않았습니다') && !v.includes('새 이름으로') && !v.includes('이 PC'), v); }
  // 장면: 파일을 만든 뒤 중단이면 보존 안내도 다른 폴더를 고르라고 하고, 금지어 검사에 그 안내가 들어간다
  const sc = buildShortformScene({ snapshot: snap(FULL, [run('completed', NO_AI)]), local: { exportError: 'EXPORT_VOLUME_UNSUPPORTED_INCOMPLETE', exportKind: 'video', kept: [LOCK_INCOMPLETE] } });
  assert.equal(sc.state, 'export_failed');
  assert.equal(sc.exportError, SF_CODE_TEXT.EXPORT_VOLUME_UNSUPPORTED_INCOMPLETE);
  assert.equal(sc.keptNote, SF_TEXT.keptVolumeUnsupported);
  assert.ok(sceneTexts(sc).includes(SF_TEXT.keptVolumeUnsupported), '금지어 검사 대상');
  for (const t of sceneTexts(sc)) clean(t, 'scene');
  const plain = buildShortformScene({ snapshot: snap(FULL, [run('completed', NO_AI)]), local: { exportError: 'EXPORT_INCOMPLETE', kept: [LOCK_INCOMPLETE] } });
  assert.equal(plain.keptNote, SF_TEXT.kept, '다른 실패는 기존 보존 안내');
});

test('DOM: 파일을 만든 뒤 드라이브가 안전 저장을 못 한다고 확인되면(EXPORT_INCOMPLETE + reason) 「중단했습니다」 경고와 다른 폴더를 고르라는 보존 안내를 함께 보인다', async () => {
  for (const kind of ['video', 'draft']) {
    const snapshot = snap(FULL, [run('completed', NO_AI)]);
    const api = fakeApi(snapshot);
    const fail = { ok: false, code: 'EXPORT_INCOMPLETE', reason: 'EXPORT_VOLUME_UNSUPPORTED', preserved: [{ ...LOCK_INCOMPLETE, noticeId: 'a1b2c3d4e5f60718' }] };
    api.dismissNotice = async input => { api.calls.push(['dismissNotice', input]); return { ok: true, dismissed: true }; };
    api.exportVideo = async input => { api.calls.push(['exportVideo', input]); return fail; };
    api.exportBenchmarkDraft = async input => { api.calls.push(['exportBenchmarkDraft', input]); return fail; };
    const { room } = await mountWith(snapshot, api);
    room.frame.querySelector(`button[data-act="${kind === 'video' ? 'save-video' : 'save-draft'}"]`).click(); await settle();
    const t = textOf(room.frame);
    assert.ok(t.includes(SF_CODE_TEXT.EXPORT_VOLUME_UNSUPPORTED_INCOMPLETE), kind + ': 중단 경고');
    assert.ok(!t.includes(SF_CODE_TEXT.EXPORT_VOLUME_UNSUPPORTED), kind + ': 사전 차단 문구(저장하지 않았습니다)와 구분');
    const block = textOf(room.frame.querySelector('.ssf-kept'));
    assert.ok(block.includes(SF_TEXT.keptVolumeUnsupported), kind + ': 보존 블록은 다른 폴더를 고르라고 안내');
    assert.ok(!block.includes(SF_TEXT.newName) && !t.includes(SF_TEXT.newName), kind + ': 다른 폴더를 고르라는 안내에는 새 이름 예시를 붙이지 않는다');
    assert.ok(!block.includes(LOCK_INCOMPLETE.suggestedName), kind + ': 새 이름 예시 값도 보이지 않는다');
    assert.ok(!t.includes('저장하지 않았습니다') && !t.includes('새 이름으로'), kind + ': 이미 만든 파일이 있는데 저장하지 않았다거나 새 이름을 권하지 않는다');
    assert.doesNotMatch(t, SF_BANNED, kind);
    assert.ok(!t.includes(SF_CODE_TEXT.EXPORT_INCOMPLETE), kind + ': 일반 미완성 안내로 덮지 않는다');
    assert.ok(!t.includes(SF_CODE_TEXT.EXPORT_LOCK_UNSUPPORTED), kind + ': 환경 안내와 섞지 않는다');
    assert.ok(t.includes(LOCK_INCOMPLETE.path) && t.includes(SF_TEXT.keptConfirmed), kind + ': 남은 파일 목록');
    assert.equal(room.frame.querySelectorAll('button[data-act="dismiss-notice"]').length, 0, kind + ': 번호가 온전하고 닫기 통로가 있어도 저장 실패 보존 목록(dismissible: false)은 닫는 버튼이 없다');
    assert.ok(!t.includes('이 PC')); clean(t, kind + ' 드라이브 미지원 DOM');
    room.close();
  }
  // 보존 목록이 비었으면 파일을 만들기 전과 같게 「저장하지 않았습니다」 문구다
  {
    const snapshot = snap(FULL, [run('completed', NO_AI)]);
    const api = fakeApi(snapshot);
    api.exportVideo = async input => { api.calls.push(['exportVideo', input]); return { ok: false, code: 'EXPORT_INCOMPLETE', reason: 'EXPORT_VOLUME_UNSUPPORTED', preserved: [] }; };
    const { room } = await mountWith(snapshot, api);
    room.frame.querySelector('button[data-act="save-video"]').click(); await settle();
    const t = textOf(room.frame);
    assert.ok(t.includes(SF_CODE_TEXT.EXPORT_VOLUME_UNSUPPORTED) && !t.includes(SF_CODE_TEXT.EXPORT_VOLUME_UNSUPPORTED_INCOMPLETE), '빈 보존 목록');
    room.close();
  }
  // 일반 미완성(EXPORT_INCOMPLETE, 볼륨 사유 없음)은 새 이름으로 다시 저장하라는 안내와 새 이름 예시를 그대로 보인다
  {
    const snapshot = snap(FULL, [run('completed', NO_AI)]);
    const api = fakeApi(snapshot);
    api.exportVideo = async input => { api.calls.push(['exportVideo', input]); return { ok: false, code: 'EXPORT_INCOMPLETE', preserved: [LOCK_INCOMPLETE] }; };
    const { room } = await mountWith(snapshot, api);
    room.frame.querySelector('button[data-act="save-video"]').click(); await settle();
    const block = textOf(room.frame.querySelector('.ssf-kept'));
    assert.ok(block.includes(SF_TEXT.kept), '일반 보존 안내');
    assert.ok(block.includes(`${SF_TEXT.newName} ${LOCK_INCOMPLETE.suggestedName}`), '일반 미완성에는 새 이름 예시가 보인다');
    room.close();
  }
  // 파일을 만들기 전에 멈춘 경우와 환경 미지원은 각자 코드대로 보인다
  for (const code of ['EXPORT_VOLUME_UNSUPPORTED', 'EXPORT_LOCK_UNSUPPORTED']) {
    const snapshot = snap(FULL, [run('completed', NO_AI)]);
    const api = fakeApi(snapshot);
    api.exportVideo = async input => { api.calls.push(['exportVideo', input]); return { ok: false, code }; };
    const { room } = await mountWith(snapshot, api);
    room.frame.querySelector('button[data-act="save-video"]').click(); await settle();
    const t = textOf(room.frame);
    assert.ok(t.includes(SF_CODE_TEXT[code]), code);
    assert.ok(!t.includes(SF_CODE_TEXT.EXPORT_VOLUME_UNSUPPORTED_INCOMPLETE), code + ': 중단 경고와 섞지 않는다');
    assert.ok(!t.includes(SF_CODE_TEXT[code === 'EXPORT_LOCK_UNSUPPORTED' ? 'EXPORT_VOLUME_UNSUPPORTED' : 'EXPORT_LOCK_UNSUPPORTED']), code + ': 다른 안내와 섞지 않는다');
    room.close();
  }
});

test('keptView: 안내 번호는 16자 소문자 16진수일 때만 싣고, 그 밖의 값(경로 · 대문자 · 길이 틀림)은 빈 글자다', () => {
  const ok = 'a1b2c3d4e5f60718';
  assert.equal(keptView([{ ...LOCK_COMPLETED, noticeId: ok }])[0].noticeId, ok);
  for (const bad of ['/Users/boss/a.mp4', 'A1B2C3D4E5F60718', 'a1b2c3d4e5f6071', 'a1b2c3d4e5f607189', 'g1b2c3d4e5f60718', 12, null]) assert.equal(keptView([{ ...LOCK_COMPLETED, noticeId: bad }])[0].noticeId, '', String(bad));
});

test('DOM: 방에 남은 안내 행마다 안내 닫기 버튼이 있고, 누르면 경로 없이 가게 번호와 안내 번호만 보내 닫은 뒤 다시 읽는다', async () => {
  const idA = '0123456789abcdef', idB = 'fedcba9876543210';
  const snapshot = snap(FULL, [run('completed', NO_AI)], { notices: [{ ...LOCK_INCOMPLETE, noticeId: idA }, { ...LOCK_COMPLETED, noticeId: idB }, { ...KEPT[1], noticeId: 'NOT-AN-ID' }] });
  const api = fakeApi(snapshot);
  api.dismissNotice = async input => { api.calls.push(['dismissNotice', input]); return { ok: true, dismissed: true }; };
  const { room } = await mountWith(snapshot, api);
  const buttons = [...room.frame.querySelectorAll('button[data-act="dismiss-notice"]')];
  assert.deepEqual(buttons.map(b => b.dataset.arg).sort(), [idA, idB].sort(), '번호가 온전한 행만 닫을 수 있다');
  for (const b of buttons) { assert.equal(b.textContent, SF_TEXT.dismissNotice); assert.ok(b.className.includes('ssf-kept-dismiss')); assert.ok(b.className.includes('ssf-ghost')); }
  const before = api.calls.filter(c => c[0] === 'snapshot').length;
  buttons.find(b => b.dataset.arg === idB).click(); await settle();
  const sent = api.calls.filter(c => c[0] === 'dismissNotice');
  assert.equal(sent.length, 1);
  assert.deepEqual(Object.keys(sent[0][1]).sort(), ['noticeId', 'requestId', 'storeId']);
  assert.equal(sent[0][1].noticeId, idB);
  assert.equal(sent[0][1].storeId, snapshot.storeId);
  for (const v of Object.values(sent[0][1])) assert.ok(!String(v).includes('/') && !String(v).includes('\\'), '경로 글자를 보내지 않는다');
  assert.ok(api.calls.filter(c => c[0] === 'snapshot').length > before, '닫은 뒤 다시 읽는다');
  room.close();
});

test('DOM: 안내 닫기가 실패하면 오류 안내를 보이고, 닫기 통로가 없으면 아무것도 보내지 않는다', async () => {
  const id = '0123456789abcdef';
  const snapshot = snap(FULL, [run('completed', NO_AI)], { notices: [{ ...LOCK_COMPLETED, noticeId: id }] });
  const api = fakeApi(snapshot);
  api.dismissNotice = async input => { api.calls.push(['dismissNotice', input]); return { ok: false, code: 'STORAGE' }; };
  const { room } = await mountWith(snapshot, api);
  room.frame.querySelector('button[data-act="dismiss-notice"]').click(); await settle();
  assert.ok(textOf(room.frame).includes(SF_CODE_TEXT.STORAGE));
  room.close();
  // 닫기 통로(api.dismissNotice)가 없으면 누를 수 없는 버튼을 그리지 않고, 직접 불러도 아무것도 보내지 않는다
  const api2 = fakeApi(snapshot);
  delete api2.dismissNotice;
  const { room: room2 } = await mountWith(snapshot, api2);
  assert.equal(room2.frame.querySelectorAll('button[data-act="dismiss-notice"]').length, 0, '버튼 없음');
  assert.ok(textOf(room2.frame).includes(LOCK_COMPLETED.path), '안내 자체는 보인다');
  const before = api2.calls.length;
  await room2.act('dismiss-notice', id); await settle();
  assert.equal(api2.calls.filter(c => c[0] === 'dismissNotice').length, 0);
  assert.equal(api2.calls.filter(c => c[0] !== 'snapshot').length, api2.calls.slice(0, before).filter(c => c[0] !== 'snapshot').length, '다른 호출도 보내지 않는다');
  room2.close();
});

test('noticeFileName: POSIX와 Windows 경로에서 마지막 파일 이름만 꺼내고 끝 구분자는 버린다', () => {
  assert.equal(noticeFileName('/Users/boss/Movies/완성 영상.mp4'), '완성 영상.mp4');
  assert.equal(noticeFileName('C:\\Users\\사장님\\Videos\\우리 가게 영상.mp4'), '우리 가게 영상.mp4');
  assert.equal(noticeFileName('D:\\영상\\모음/섞인 경로.mp4'), '섞인 경로.mp4');
  assert.equal(noticeFileName('/Users/boss/Movies/'), 'Movies');
  assert.equal(noticeFileName('C:\\Users\\사장님\\'), '사장님');
  for (const empty of ['', '/', '\\', '//', null, undefined, 12]) assert.equal(noticeFileName(empty), '', String(empty));
});

/* 닫기 응답을 시험이 직접 풀어 주는 지연 약속 */
const deferred = () => { let resolve; const promise = new Promise(r => { resolve = r; }); return { promise, resolve }; };
/* 닫으면 실제로 안내 목록에서 빠지는 가짜 본체 */
function dismissingApi(snapshot) {
  const api = fakeApi(snapshot);
  api.pending = [];
  api.dismissNotice = input => {
    api.calls.push(['dismissNotice', input]);
    const d = deferred();
    api.pending.push(d);
    return d.promise.then(r => { if (r?.ok) snapshot.notices = snapshot.notices.filter(n => n.noticeId !== input.noticeId); return r; });
  };
  return api;
}

test('DOM: 안내 닫기는 파일 이름만 읽어 주고, 기다리는 동안 버튼을 끄며, 닫은 뒤 안내가 사라지고 상태 알림과 함께 다음 닫기 버튼, 마지막에는 제목으로 초점을 옮긴다', async () => {
  const idA = '0123456789abcdef', idB = 'fedcba9876543210', idC = 'abcdefabcdef0123';
  const WIN = { path: 'C:\\Users\\사장님\\Videos\\가게 소개.mp4', classification: 'exported_completed_lock_pending', lockMayRemain: true };
  const snapshot = snap(FULL, [run('completed', NO_AI)], { notices: [{ ...LOCK_INCOMPLETE, noticeId: idA }, { ...LOCK_COMPLETED, noticeId: idB }, { ...WIN, noticeId: idC }] });
  const api = dismissingApi(snapshot);
  const { room } = await mountWith(snapshot, api);
  const doc = room.frame.ownerDocument;
  const byArg = id => room.frame.querySelector(`button[data-act="dismiss-notice"][data-arg="${id}"]`);
  const labels = { [idA]: '우리 가게 영상.mp4 안내 닫기', [idB]: '완성 영상.mp4 안내 닫기', [idC]: '가게 소개.mp4 안내 닫기' };
  for (const [id, want] of Object.entries(labels)) {
    const b = byArg(id);
    assert.ok(b, id);
    assert.equal(b.getAttribute('aria-label'), want, 'POSIX와 Windows 경로 모두 파일 이름만');
    assert.equal(b.textContent, SF_TEXT.dismissNotice, '보이는 글자는 그대로');
    for (const dir of ['/Users', 'Movies', 'C:', '\\', '/', 'Videos', '사장님']) assert.ok(!b.getAttribute('aria-label').includes(dir), '폴더 경로를 싣지 않는다: ' + dir);
  }
  // 제목은 탭 순서에 들지 않고 프로그램으로만 초점을 받는다
  assert.equal(room.frame.querySelector('.ssf-head h2').getAttribute('tabindex'), '-1');
  for (const h of room.frame.querySelectorAll('.ssf-kept h3')) assert.equal(h.getAttribute('tabindex'), '-1');

  // 가운데(완성 영상, 두 번째 버튼)를 닫는다
  const order = [...room.frame.querySelectorAll('button[data-act="dismiss-notice"]')].map(b => b.dataset.arg);
  const mid = order[1];
  byArg(mid).focus();
  byArg(mid).click(); await settle();
  assert.equal(api.pending.length, 1);
  for (const b of room.frame.querySelectorAll('button[data-act="dismiss-notice"]')) assert.equal(b.disabled, true, '응답을 기다리는 동안 닫기 버튼을 끈다');
  api.pending[0].resolve({ ok: true, dismissed: true }); await settle();
  assert.equal(byArg(mid), null, '닫은 안내의 버튼이 사라진다');
  const gonePath = [LOCK_INCOMPLETE, LOCK_COMPLETED, WIN][[idA, idB, idC].indexOf(mid)].path;
  assert.ok(!textOf(room.frame).includes(gonePath), '닫은 안내의 경로가 사라진다');
  const status = room.frame.querySelector('[role="status"]');
  assert.ok(status && status.textContent.includes(SF_TEXT.dismissNoticeDone), '상태 알림');
  const left = [...room.frame.querySelectorAll('button[data-act="dismiss-notice"]')];
  assert.equal(left.length, 2);
  for (const b of left) assert.equal(b.disabled, false);
  assert.equal(doc.activeElement, left[Math.min(1, left.length - 1)], '같은 자리의 다음 닫기 버튼으로 초점이 간다');

  // 남은 둘을 차례로 닫는다
  for (let i = 0; i < 2; i++) {
    const b = room.frame.querySelector('button[data-act="dismiss-notice"]');
    b.click(); await settle();
    api.pending[api.pending.length - 1].resolve({ ok: true, dismissed: true }); await settle();
  }
  assert.equal(room.frame.querySelectorAll('button[data-act="dismiss-notice"]').length, 0, '안내가 모두 사라진다');
  const t = textOf(room.frame);
  for (const k of [LOCK_INCOMPLETE, LOCK_COMPLETED, WIN]) assert.ok(!t.includes(k.path), '경로가 남지 않는다');
  assert.ok(!t.includes(SF_TEXT.noticeTitle) && !t.includes(SF_TEXT.lockNoticeTitle), '안내 제목도 사라진다');
  assert.ok(room.frame.querySelector('[role="status"]')?.textContent.includes(SF_TEXT.dismissNoticeDone));
  assert.notEqual(doc.activeElement, doc.body, '초점이 몸통으로 떨어지지 않는다');
  assert.ok(['H2', 'H3'].includes(String(doc.activeElement.tagName || doc.activeElement.localName).toUpperCase()), '초점이 제목으로 간다');
  assert.equal(api.calls.filter(c => c[0] === 'dismissNotice').length, 3);
  room.close();
});

test('DOM: 저장 실패(export_failed) 화면에서도 위쪽 남은 안내는 닫히고, 실패 상태와 아래 보존 목록(닫기 버튼 없음)은 그대로다', async () => {
  const id = '0123456789abcdef';
  const snapshot = snap(FULL, [run('completed', NO_AI)], { notices: [{ ...LOCK_COMPLETED, noticeId: id }] });
  const api = dismissingApi(snapshot);
  api.exportVideo = async input => { api.calls.push(['exportVideo', input]); return { ok: false, code: 'EXPORT_INCOMPLETE', preserved: [{ ...LOCK_INCOMPLETE, noticeId: 'a1b2c3d4e5f60718' }] }; };
  const { room } = await mountWith(snapshot, api);
  room.frame.querySelector('button[data-act="save-video"]').click(); await settle();
  assert.equal(room.sceneNow().state, 'export_failed');
  const buttons = [...room.frame.querySelectorAll('button[data-act="dismiss-notice"]')];
  assert.equal(buttons.length, 1, '위쪽 안내만 닫기 버튼이 있다');
  assert.equal(buttons[0].dataset.arg, id);
  buttons[0].click(); await settle();
  assert.equal(room.frame.querySelector('button[data-act="dismiss-notice"]').disabled, true, '응답을 기다리는 동안 닫기 버튼을 끈다');
  api.pending[0].resolve({ ok: true, dismissed: true }); await settle();
  assert.equal(room.sceneNow().state, 'export_failed', '실패 상태를 유지한다');
  const t = textOf(room.frame);
  assert.ok(!t.includes(LOCK_COMPLETED.path), '위쪽 안내가 사라진다');
  assert.ok(t.includes(SF_CODE_TEXT.EXPORT_INCOMPLETE), '실패 안내 유지');
  assert.ok(t.includes(LOCK_INCOMPLETE.path) && t.includes(SF_TEXT.keptTitle), '아래 보존 목록 유지');
  assert.equal(room.frame.querySelectorAll('button[data-act="dismiss-notice"]').length, 0, '보존 목록에는 닫기 버튼이 없다');
  assert.ok(room.frame.querySelector('[role="status"]')?.textContent.includes(SF_TEXT.dismissNoticeDone));
  assert.notEqual(room.frame.ownerDocument.activeElement, room.frame.ownerDocument.body);
  room.close();
});

/* 화면 검수 R1(F1~F5 · A1): 안내 닫기 뒤 초점과 반복 키 */
const THREE = () => [{ ...LOCK_INCOMPLETE, noticeId: '0123456789abcdef' }, { ...LOCK_COMPLETED, noticeId: 'fedcba9876543210' }, { ...LOCK_COMPLETED, path: '/Users/me/Movies/셋째.mp4', noticeId: 'abcdefabcdef0123' }];
const dismissButtons = room => [...room.frame.querySelectorAll('button[data-act="dismiss-notice"]')];
const enter = (target, repeat) => target.dispatchEvent(new MiniKeyboardEvent('keydown', { key: 'Enter', repeat, bubbles: true, cancelable: true }));

test('DOM(F1): 닫기 버튼에서 꾹 눌러 생긴 반복 Enter는 다음 안내를 닫지 않고, 새로 누른 Enter는 닫는다', async () => {
  const snapshot = snap(FULL, [run('completed', NO_AI)], { notices: THREE() });
  const api = dismissingApi(snapshot);
  const { room } = await mountWith(snapshot, api);
  const doc = room.frame.ownerDocument;
  const first = dismissButtons(room)[0];
  first.focus();
  enter(first, false); await settle();
  assert.equal(api.pending.length, 1, '새 Enter는 닫기를 부른다');
  api.pending[0].resolve({ ok: true, dismissed: true }); await settle();
  const left = dismissButtons(room);
  assert.equal(left.length, 2);
  assert.equal(doc.activeElement, left[0], '초점이 다음 닫기 버튼으로 옮겨 간다');
  const calls = () => api.calls.filter(c => c[0] === 'dismissNotice').length;
  for (let i = 0; i < 3; i++) { const ev = enter(doc.activeElement, true); assert.equal(ev, false, '반복 keydown의 기본 동작을 막는다'); await settle(); }
  assert.equal(calls(), 1, '반복 Enter로 닫기를 더 부르지 않는다');
  assert.equal(dismissButtons(room).length, 2, '두 번째 안내가 그대로 남는다');
  enter(doc.activeElement, false); await settle();
  assert.equal(calls(), 2, '새로 누른 Enter는 정상 동작한다');
  api.pending[1].resolve({ ok: true, dismissed: true }); await settle();
  assert.equal(dismissButtons(room).length, 1);
  room.close();
});

test('DOM(F2): 닫기 응답을 기다리는 동안 사용자가 옮긴 초점(방 안 입력 칸 · 방 밖 단추)을 빼앗지 않는다', async () => {
  for (const where of ['inside', 'outside']) {
    const snapshot = snap(FULL, [run('completed', NO_AI)], { notices: THREE() });
    const api = dismissingApi(snapshot);
    const { room } = await mountWith(snapshot, api);
    const doc = room.frame.ownerDocument;
    const b = dismissButtons(room)[0];
    b.focus(); b.click(); await settle();
    assert.equal(api.pending.length, 1);
    let moveTo;
    if (where === 'inside') {
      moveTo = room.frame.querySelector('input[data-field],textarea[data-field]');
      assert.ok(moveTo, '방 안 입력 칸');
    } else {
      moveTo = doc.createElement('button'); moveTo.textContent = '바깥'; doc.body.append(moveTo);
    }
    moveTo.focus();
    assert.equal(doc.activeElement, moveTo);
    api.pending[0].resolve({ ok: true, dismissed: true }); await settle();
    assert.equal(dismissButtons(room).length, 2, where + ': 안내는 닫힌다');
    const now = where === 'inside' ? room.frame.querySelector(`[data-field="${moveTo.dataset.field}"]`) : moveTo;
    assert.equal(doc.activeElement, now, where + ': 사용자가 옮긴 자리에 초점이 머문다');
    assert.notEqual(doc.activeElement.dataset?.act, 'dismiss-notice', where + ': 닫기 버튼으로 빼앗기지 않는다');
    room.close();
  }
});

test('DOM(F3 · A1): 닫기가 실패하면 오류 안내를 보이고 방금 누른 그 닫기 버튼으로 초점이 돌아온다', async () => {
  const snapshot = snap(FULL, [run('completed', NO_AI)], { notices: THREE() });
  const api = dismissingApi(snapshot);
  const { room } = await mountWith(snapshot, api);
  const doc = room.frame.ownerDocument;
  const mid = dismissButtons(room)[1];
  const arg = mid.dataset.arg;
  mid.focus(); mid.click(); await settle();
  assert.equal(doc.activeElement, doc.body, '기다리는 동안 버튼이 꺼져 초점이 잠시 빠진다');
  api.pending[0].resolve({ ok: false, code: 'STORAGE' }); await settle();
  assert.ok(textOf(room.frame).includes(SF_CODE_TEXT.STORAGE), '오류 안내');
  assert.equal(dismissButtons(room).length, 3, '안내는 그대로');
  assert.equal(doc.activeElement?.dataset?.act, 'dismiss-notice');
  assert.equal(doc.activeElement.dataset.arg, arg, '방금 누른 그 버튼으로 돌아온다');
  room.close();
});

test('DOM(F4): 닫기 응답 전에 먼저 도착한 다시 읽기(poll)가 초점 이동을 미리 쓰지 않고, 닫기 뒤 다시 읽기에서 다음 버튼으로 옮긴다', async () => {
  const snapshot = snap(FULL, [run('completed', NO_AI)], { notices: THREE() });
  const api = dismissingApi(snapshot);
  const { room } = await mountWith(snapshot, api);
  const doc = room.frame.ownerDocument;
  const first = dismissButtons(room)[0];
  first.focus(); first.click(); await settle();
  await room.refresh('poll'); await settle();
  assert.equal(doc.activeElement, doc.body, 'poll은 초점을 옮기지 않는다');
  for (const b of dismissButtons(room)) assert.equal(b.disabled, true, '응답 전에는 여전히 꺼져 있다');
  api.pending[0].resolve({ ok: true, dismissed: true });
  void room.refresh('poll');
  await settle();
  const left = dismissButtons(room);
  assert.equal(left.length, 2);
  assert.equal(doc.activeElement, left[0], '닫기 뒤 다시 읽기에서 같은 자리의 다음 버튼으로 옮긴다');
  // 이후의 poll은 초점을 다시 옮기지 않는다
  const outside = doc.createElement('button'); doc.body.append(outside); outside.focus();
  await room.refresh('poll'); await settle();
  assert.equal(doc.activeElement, outside, '남은 초점 지시가 없다');
  room.close();
});

test('CSS(F5): 제목의 초점 테두리를 단추와 같게 두고 큰 안내 글의 색을 밝힌다', () => {
  const css = fs.readFileSync(new URL('../renderer/solio-shortform.css', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  const focus = /([^{}]*\.ssf button:focus-visible[^{}]*)\{([^}]*)\}/.exec(css);
  assert.ok(focus, '초점 규칙');
  assert.ok(focus[1].includes('.ssf h2[tabindex="-1"]:focus-visible'), 'h2 제목');
  assert.ok(focus[1].includes('.ssf h3[tabindex="-1"]:focus-visible'), 'h3 제목');
  assert.match(focus[2], /outline:1px solid/);
  const say = /\.ssf \.ssf-say\{([^}]*)\}/.exec(css);
  assert.ok(say);
  assert.match(say[1], /color:var\(--paper\)/);
});

test('CSS: 안내 닫기 버튼은 1px 헤어라인 고스트 알약이고 행 안에서 넘치지 않는다', () => {
  const css = fs.readFileSync(new URL('../renderer/solio-shortform.css', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  const rule = /\.ssf \.ssf-kept-row \.ssf-kept-dismiss\{([^}]*)\}/.exec(css);
  assert.ok(rule, '안내 닫기 규칙');
  assert.match(rule[1], /border:1px solid var\(--hair-strong\)/);
  assert.match(rule[1], /background:none/);
  assert.match(rule[1], /align-self:flex-start/);
  assert.doesNotMatch(rule[1], /width:\d|min-width:\d|white-space:nowrap/, '가로로 넘치게 하지 않는다');
});
