// Solio Pick 화면(WaveA_정밀계약_20261209.md 1.2절): 홈페이지 초안 srcdoc 보안(stripExternalResources + <head> 선두 CSP + iframe sandbox="" + no-referrer),
// 외부 주소 0건, textContent XSS 차단, 키보드 대결, 이유 칩, 확정은 completed && winnerId일 때만, no_winner와 부전승 안내, AUTH_CHANGED 닫힘, 방 진입 단추.
// 화면은 작은 DOM(fixtures/mini-dom.mjs)으로, 본체는 실제 엔진 호스트나 가짜로 돌린다. 자료는 모두 합성이다.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { createMiniWindow, MiniKeyboardEvent, MiniEvent } from './fixtures/mini-dom.mjs';
import { stripExternalResources, secureSrcdoc, createBlindFrame, openBlindPick, mountPickRoom, launchBlindPick, authEventCloses, authIdentityOf, PICK_CSP, PICK_ROOM_COPY } from '../renderer/solio-pick-arena.mjs';
import { PICK_COPY, candidatesFromHomepage, candidatesFromTexts } from '../renderer/solio-pick-model.mjs';
import { createBrandingRoom } from '../renderer/office-branding-room.mjs';
import { createBrandingView } from '../renderer/office-branding-view.mjs';
import { createHomepageRoom } from '../renderer/office-homepage-room.mjs';
import { createHomepageView } from '../renderer/office-homepage-view.mjs';

const require = createRequire(import.meta.url);
const E = require('../src/solio-pick-engine.cjs');
const SELF = { compartmentId: 'personal', scopeKind: 'self' };
const flush = async (n = 6) => { for (let i = 0; i < n; i++) await new Promise(r => setTimeout(r, 0)); };
/* 실제 엔진 호스트는 파일을 쓰므로 조건이 설 때까지 기다린다 */
async function until(fn, ms = 2000) { const end = Date.now() + ms; while (!fn()) { if (Date.now() > end) throw new Error('timeout'); await new Promise(r => setTimeout(r, 2)); } }
const EXTERNAL_ATTR = /\s(?:src|href|srcset|action|poster|data|background)\s*=\s*["']?[^"'>]*?(?:https?:)?\/\//i;
const EXTERNAL_URL = /url\(\s*["']?\s*(?:https?:)?\/\//i;
const TRACKING = `<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta http-equiv="refresh" content="0;url=https://evil.example/">
<link rel="stylesheet" href="https://cdn.example/a.css"><link rel="mask-icon" href="//cdn.example/m.svg"><script src="//cdn.example/t.js"></script>
<style>@import url("https://fonts.example/f.css"); .hero{background:url('https://img.example/bg.png')} .ok{background:url(data:image/png;base64,AAAA)}</style></head>
<body><img src="https://pixel.example/p.gif?u=1" alt="x"><img srcset="a.png 1x, https://img.example/b.png 2x"><a href='https://out.example'>나가기</a><a href="#top">위로</a>
<div style="background-image:url(//img.example/c.png)">본문</div><img src=https://bare.example/x.png><form action="https://post.example"><input></form><img src="data:image/png;base64,AAAA"></body></html>`;

/* 시험이 끝나면 임시 폴더 solio-pick-arena-*를 지운다 */
function realHost(t, seed = 1) {
  const ud = fs.mkdtempSync(path.join(os.tmpdir(), 'solio-pick-arena-'));
  t.after(() => fs.rmSync(ud, { recursive: true, force: true }));
  let s = seed;
  const st = { signedIn: true, account: { synk_user_id: '30000000-0000-4000-8000-0000000000c1' }, sessionGeneration: 1 };
  return E.createSolioPickHost({ userData: ud, getAuthState: () => st, randomInt: n => { s = (s * 1103515245 + 12345) % 2147483648; return s % n; } });
}
const key = (node, k) => node.dispatchEvent(new MiniKeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }));
const buttonByText = (root, text) => [...root.querySelectorAll('button')].find(b => b.textContent === text) || null;

test('stripExternalResources removes every outside src, href, srcset, action, url(), @import and meta refresh, and keeps data: and #anchors', () => {
  const out = stripExternalResources(TRACKING);
  assert.ok(!EXTERNAL_ATTR.test(out), out);
  assert.ok(!EXTERNAL_URL.test(out), out);
  assert.ok(!/@import/i.test(out));
  assert.ok(!/http-equiv\s*=\s*["']?refresh/i.test(out));
  // <style> 본문(CSS)은 남긴 채 그 밖의 글만 뺀 뒤, 속성과 CSS 어디에도 바깥 주소가 남지 않는지 본다
  const css = [...out.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/gi)].map(m => m[1]).join('\n');
  assert.ok(css.includes('.hero') && css.includes('.ok'), 'CSS 본문이 남아 검사 대상이 된다');
  const tagsOnly = out.replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, '<style></style>').replace(/>[^<]*</g, '><');
  for (const part of [css, tagsOnly]) assert.ok(!/https?:\/\/|\/\/(?:cdn|img|pixel|bare|out|post|fonts)\./.test(part), part);
  assert.ok(out.includes('src="data:image/png;base64,AAAA"'));
  assert.ok(out.includes('url(data:image/png;base64,AAAA)'));
  assert.ok(out.includes('href="#top"'));
  assert.ok(out.includes('rel="mask-icon"'), 'mask-icon 낱말은 그대로 둔다');
});

test('secureSrcdoc puts the CSP meta as the very first line of <head>, adds a head when missing, and createBlindFrame sandboxes with no referrer', () => {
  const meta = `<meta http-equiv="Content-Security-Policy" content="${PICK_CSP}">`;
  assert.equal(PICK_CSP, "default-src 'none'; style-src 'unsafe-inline'; img-src data:; font-src data:;");
  const a = secureSrcdoc(TRACKING);
  assert.equal(a.indexOf(meta), a.search(/<head\b[^>]*>/i) + '<head>'.length, 'head 맨 첫 줄');
  assert.ok(!EXTERNAL_ATTR.test(a) && !EXTERNAL_URL.test(a));
  assert.ok(secureSrcdoc('<p>본문</p>').startsWith(`<head>${meta}</head>`));
  assert.ok(secureSrcdoc('<html><body>x</body></html>').startsWith(`<html><head>${meta}</head>`));
  const { document } = createMiniWindow();
  const f = createBlindFrame(document, TRACKING, '왼쪽 후보');
  assert.equal(f.getAttribute('sandbox'), '');
  assert.equal(f.getAttribute('referrerpolicy'), 'no-referrer');
  assert.ok(f.getAttribute('srcdoc').includes(meta));
  assert.ok(!EXTERNAL_ATTR.test(f.getAttribute('srcdoc')));
});

test('blind duel on homepage drafts: two equal sandboxed stages, keyboard pick, reveal, and 이 안으로 확정 hands back the room key', async t => {
  const { window, document } = createMiniWindow();
  const host = realHost(t, 3);
  const confirmed = [];
  const cands = candidatesFromHomepage([{ id: 'A', name: '깔끔한 안', html: TRACKING, sections: [] }, { id: 'B', name: '잡지형 안', html: '<html><head></head><body><h1>B</h1></body></html>', sections: [] }]);
  const h = openBlindPick({ doc: document, api: host, scope: SELF, domain: 'design_visual', candidates: cands, onConfirm: out => confirmed.push(out) });
  await until(() => document.querySelectorAll('dialog.spk-arena iframe').length === 2);
  const dialog = document.querySelector('dialog.spk-arena');
  assert.ok(dialog, '대결 창이 선다');
  assert.equal(dialog.querySelector('.spk-lead').textContent, PICK_COPY.matchLead);
  assert.equal(dialog.querySelector('.spk-count').textContent, '비교 1회');
  assert.equal(dialog.querySelector('.spk-left').textContent, '남은 비교 약 1회');
  const frames = [...dialog.querySelectorAll('iframe')];
  assert.equal(frames.length, 2);
  for (const f of frames) {
    assert.equal(f.getAttribute('sandbox'), '');
    assert.equal(f.getAttribute('referrerpolicy'), 'no-referrer');
    assert.ok(f.getAttribute('srcdoc').includes('Content-Security-Policy'));
    assert.ok(!EXTERNAL_ATTR.test(f.getAttribute('srcdoc')) && !EXTERNAL_URL.test(f.getAttribute('srcdoc')), '외부 URL 0건');
  }
  assert.ok(!dialog.textContent.includes('깔끔한 안') && !dialog.textContent.includes('잡지형 안'), '블라인드 동안 이름이 없다');
  assert.deepEqual([...dialog.querySelectorAll('.spk-choose')].map(b => b.textContent), ['왼쪽이 더 좋음', '둘 다 아쉬움', '오른쪽이 더 좋음']);
  assert.deepEqual([...dialog.querySelectorAll('.spk-chip')].map(b => b.textContent), ['군더더기 없음', '눈에 확 들어옴', '신뢰감 있음', '내 말투와 닮음']);
  const leftWasA = frames[0].getAttribute('srcdoc').includes('Content-Security-Policy') && frames[0].getAttribute('srcdoc').includes('mask-icon');
  key(dialog, 'ArrowLeft');
  await until(() => dialog.querySelector('.spk-title'));
  assert.equal(dialog.querySelector('.spk-title').textContent, PICK_COPY.doneTitle);
  assert.equal(dialog.querySelector('.spk-sub').textContent, PICK_COPY.doneSub);
  assert.ok(dialog.querySelector('.spk-win').textContent.includes(leftWasA ? '깔끔한 안' : '잡지형 안'), '가렸던 이름을 공개한다');
  buttonByText(dialog, PICK_COPY.buttons.confirm).click();
  const out = await h.done;
  assert.deepEqual(confirmed, [out]);
  assert.deepEqual([out.status, out.sourceKey, out.confirmed], ['completed', leftWasA ? 'A' : 'B', true]);
  assert.equal(document.querySelector('dialog.spk-arena'), null, '닫힌다');
  assert.ok(window);
});

test('text candidates render through textContent only, and a reason chip travels with the vote', async t => {
  const { document } = createMiniWindow();
  const votes = [];
  const host = realHost(t, 9);
  const api = { ...host, startSession: host.startSession, recordVote: input => { votes.push(input); return host.recordVote(input); } };
  const h = openBlindPick({ doc: document, api, scope: SELF, domain: 'copy_tone', candidates: candidatesFromTexts(['<img src=x onerror=alert(1)><script>alert(2)</script>', '평범한 둘째 후보']) });
  await until(() => document.querySelector('dialog.spk-arena .spk-side'));
  const dialog = document.querySelector('dialog.spk-arena');
  assert.equal(dialog.querySelectorAll('img').length, 0);
  assert.equal(dialog.querySelectorAll('script').length, 0);
  assert.ok(dialog.textContent.includes('<img src=x onerror=alert(1)>'), '글 그대로 보인다');
  dialog.querySelector('[data-chip="voice"]').click();
  assert.equal(dialog.querySelector('[data-chip="voice"]').getAttribute('aria-pressed'), 'true');
  key(dialog, 'ArrowDown');
  await until(() => dialog.querySelector('.spk-title'));
  assert.equal(votes.length, 1);
  assert.deepEqual([votes[0].outcome, votes[0].reasonChip], ['both_bad', 'voice']);
  assert.equal(dialog.querySelector('.spk-title').textContent, PICK_COPY.noWinnerTitle);
  assert.equal(buttonByText(dialog, PICK_COPY.buttons.confirm), null, 'no_winner에는 확정 단추가 없다');
  key(dialog, 'Escape');
  assert.equal(await h.done, null);
});

function fakeApi(final) {
  const calls = [];
  return {
    calls,
    startSession: async input => { calls.push(['start', input]); return { ok: true, sessionId: 'a'.repeat(24), status: 'running', candidates: input.candidates.map(c => ({ id: c.id, kind: c.kind, blind: c.content })), match: { matchId: 'm1', leftId: input.candidates[0].id, rightId: input.candidates[1].id }, progress: { current: 1, remainingEstimate: 4, tiebreak: false } }; },
    recordVote: async input => { calls.push(['vote', input]); return final(input); },
    applyRubricRule: async input => { calls.push(['apply', input]); return { ok: true, rules: [], suggestions: {}, motifResult: input.motif ? 'SLOT_USER_CONTENT_FULL' : null }; },
  };
}

test('no_winner with an unplayed bye shows the fixed notice and a solo preview, never confirms, and tiebreak progress shows the final line', async () => {
  const { document } = createMiniWindow();
  let n = 0;
  const api = fakeApi(() => (++n === 1
    ? { ok: true, status: 'running', match: { matchId: 'm2', leftId: 't3', rightId: 't4' }, progress: { current: 2, remainingEstimate: 2, tiebreak: true } }
    : { ok: true, status: 'no_winner', winnerId: null, unplayedCandidateId: 't5', commonBothBad: false, reveal: [], suggestions: { adopt: [{ key: 'copy_tone|copyTone|warm|adopt', domain: 'copy_tone', attrKey: 'copyTone', attrValue: 'warm', polarity: 'adopt', label: '다정한 말투' }], avoid: [] } }));
  const confirmed = [];
  const h = openBlindPick({ doc: document, api, scope: SELF, domain: 'copy_tone', candidates: candidatesFromTexts(['하나', '둘', '셋', '넷', '다섯 부전승']), onConfirm: x => confirmed.push(x) });
  await flush();
  const dialog = document.querySelector('dialog.spk-arena');
  key(dialog, 'ArrowRight');
  await flush();
  assert.equal(dialog.querySelector('.spk-tie').textContent, '공동 1위 결승 비교');
  key(dialog, 'ArrowDown');
  await flush();
  assert.equal(dialog.querySelector('.spk-title').textContent, PICK_COPY.noWinnerTitle);
  assert.equal(dialog.querySelector('.spk-sub').textContent, PICK_COPY.noWinnerSubNone);
  assert.equal(dialog.querySelector('.spk-unplayed').textContent, PICK_COPY.unplayed);
  assert.ok(dialog.querySelector('.spk-solo').textContent.includes('다섯 부전승'));
  assert.equal(buttonByText(dialog, PICK_COPY.buttons.confirm), null);
  // 기준표 제안: 모티프에 함께 반영의 결과 안내
  buttonByText(dialog, PICK_COPY.buttons.linkMotif).click();
  await flush();
  assert.deepEqual(api.calls.at(-1), ['apply', { ...SELF, domain: 'copy_tone', attrKey: 'copyTone', attrValue: 'warm', polarity: 'adopt', motif: true }]);
  assert.equal(dialog.querySelector('.spk-note').textContent, PICK_COPY.errors.SLOT_USER_CONTENT_FULL);
  buttonByText(dialog.querySelector('.spk-result'), PICK_COPY.buttons.close).click();
  const out = await h.done;
  assert.deepEqual([out.status, out.confirmed, out.unplayedCandidateId], ['no_winner', false, 't5']);
  assert.deepEqual(confirmed, []);
});

test('AUTH_CHANGED (and the ACCOUNT_CHANGED alias) closes the duel at once; an auth event closes it too', async () => {
  for (const code of ['AUTH_CHANGED', 'ACCOUNT_CHANGED']) {
    const { document } = createMiniWindow();
    const closes = [];
    const h = openBlindPick({ doc: document, api: fakeApi(() => ({ ok: false, code })), scope: SELF, domain: 'copy_tone', candidates: candidatesFromTexts(['가', '나']), onClose: (o, s) => closes.push(s.errorCode) });
    await flush();
    key(document.querySelector('dialog.spk-arena'), 'ArrowLeft');
    assert.equal(await h.done, null);
    assert.equal(document.querySelector('dialog.spk-arena'), null);
    assert.deepEqual(closes, ['AUTH_CHANGED']);
  }
  const { document } = createMiniWindow();
  let fire = null;
  const h = openBlindPick({ doc: document, api: fakeApi(() => ({ ok: true })), scope: SELF, domain: 'copy_tone', candidates: candidatesFromTexts(['가', '나']), subscribeAuth: fn => { fire = fn; return () => { fire = null; }; } });
  await flush();
  fire();
  assert.equal(await h.done, null);
  assert.equal(fire, null, '구독을 푼다');
  // 잘못된 스코프나 도메인으로는 열지 않는다
  assert.equal(openBlindPick({ doc: document, api: fakeApi(() => ({})), scope: { compartmentId: 'personal', scopeKind: 'client', projectId: 'default' }, domain: 'copy_tone', candidates: [] }), null);
  assert.equal(openBlindPick({ doc: document, api: fakeApi(() => ({})), scope: SELF, domain: 'poster', candidates: [] }), null);
});

test('a refused start shows the fixed message and keeps the stage closed', async () => {
  const { document } = createMiniWindow();
  const api = { startSession: async () => ({ ok: false, code: 'SECRET_DETECTED' }), recordVote: async () => ({}) };
  openBlindPick({ doc: document, api, scope: SELF, domain: 'copy_tone', candidates: candidatesFromTexts(['가', '나']) });
  await flush();
  const dialog = document.querySelector('dialog.spk-arena');
  assert.equal(dialog.querySelector('.spk-live').textContent, PICK_COPY.errors.SECRET_DETECTED);
  assert.equal(dialog.querySelector('.spk-stage').hidden, true);
});

test('the free comparison room starts a duel from typed candidates and lists the rubric with separate unlink and delete buttons', async () => {
  const { document } = createMiniWindow();
  const rule = { key: 'copy_tone|copyTone|concise|adopt', domain: 'copy_tone', attrKey: 'copyTone', attrValue: 'concise', polarity: 'adopt', pinned: false, motifLinked: true, label: '간결한 말투' };
  const calls = [];
  const api = { snapshot: async i => { calls.push(['snap', i]); return { ok: true, motifAvailable: true, matchCount: 3, rules: [rule], suggestions: {} }; },
    startSession: async i => { calls.push(['start', i]); return { ok: true, sessionId: 'a'.repeat(24), status: 'running', candidates: i.candidates.map(c => ({ id: c.id, kind: c.kind, blind: c.content })), match: { matchId: 'm1', leftId: i.candidates[0].id, rightId: i.candidates[1].id }, progress: { current: 1, remainingEstimate: 1, tiebreak: false } }; },
    recordVote: async () => ({}),
    unlinkMotifRule: async i => { calls.push(['unlink', i]); return { ok: true, motifAvailable: true, matchCount: 3, rules: [{ ...rule, motifLinked: false }], suggestions: {}, motifResult: 'OK' }; } };
  let closed = 0;
  const room = mountPickRoom({ doc: document, api, onClose: () => { closed += 1; } });
  assert.equal(room.open(), true);
  await flush();
  const d = document.querySelector('dialog.spk-room');
  assert.ok(buttonByText(d, '모티프 연동만 해제') && buttonByText(d, '기준 삭제') && buttonByText(d, '기준 고정'));
  buttonByText(d, '모티프 연동만 해제').click();
  await flush();
  assert.deepEqual(calls.at(-1), ['unlink', { ...SELF, key: rule.key }]);
  assert.ok(buttonByText(document.querySelector('dialog.spk-room'), '모티프에 함께 반영'));
  // 후보가 하나뿐이면 시작하지 않고 고정 문구로 알린다
  buttonByText(document.querySelector('dialog.spk-room'), PICK_COPY.entry).click();
  await flush();
  assert.equal(document.querySelector('dialog.spk-room .spk-live').textContent, PICK_COPY.errors.TOO_FEW);
  assert.equal(calls.filter(c => c[0] === 'start').length, 0);
  // 정상 경로: 후보 둘을 적고 시작하면 startSession이 불리고 블라인드 대결이 열린다
  const tas = [...document.querySelectorAll('dialog.spk-room textarea')];
  tas[0].value = '짧고 분명한 첫 후보'; tas[0].dispatchEvent(new MiniEvent('input', { bubbles: true }));
  tas[1].value = '조금 더 다정한 둘째 후보'; tas[1].dispatchEvent(new MiniEvent('input', { bubbles: true }));
  buttonByText(document.querySelector('dialog.spk-room'), PICK_COPY.entry).click();
  await flush();
  const start = calls.find(c => c[0] === 'start');
  assert.ok(start, 'startSession이 불린다');
  assert.deepEqual([start[1].compartmentId, start[1].scopeKind, start[1].domain], ['personal', 'self', 'copy_tone']);
  assert.deepEqual(start[1].candidates.map(c => c.content), ['짧고 분명한 첫 후보', '조금 더 다정한 둘째 후보']);
  const arenaD = document.querySelector('dialog.spk-arena');
  assert.ok(arenaD, '블라인드 대결 창이 선다');
  assert.ok(arenaD.querySelector('.spk-stage').textContent.includes('짧고 분명한 첫 후보'));
  room.close();
  assert.equal(document.querySelector('dialog.spk-arena'), null, '방을 닫으면 대결도 닫힌다');
  assert.equal(closed, 1);
  assert.equal(document.querySelector('dialog.spk-room'), null);
});

/* ── 기존 방 진입 단추와 확정 연결 ── */
const backendBrand = require('../src/office-feature-branding.cjs');
const RUN_ID = '20261204T030001Z-11111111-1111-4111-8111-111111111111';
const OPT = c => ({ id: c.toLowerCase().repeat(12), code: c, name: `${c} 방향`, summary: '요약', tagline: `${c} 슬로건`, voice: '차분하게', keywords: ['온기'], palette: { ...backendBrand.FALLBACK[c] }, contrast: backendBrand.contrastFor(backendBrand.FALLBACK[c]),
  typography: { heading: 'SUIT', body: 'Pretendard', numeral: 'Inter Tight', note: '' }, doList: ['여백'], dontList: ['네온'], heroCopy: { headline: `${c} 제목`, subline: `${c} 설명`, cta: '보기' } });
const ABOUT = { brandName: '온결', work: '도자기', target: '30대', audienceMood: '', avoidColors: '' };
const BSNAP = { ok: true, broken: false, list: { about: ABOUT, effective: ABOUT, selected: null, custom: null }, plan: { ready: true }, read: { id: RUN_ID, at: 1, options: ['A', 'B', 'C'].map(OPT) }, reads: [RUN_ID], activeKit: null, canSave: true, lastError: null, running: false };

test('branding room: the blind button stands only with two or more drafts and a bridge, and confirm runs br-select only for completed && winnerId', async () => {
  const calls = [], launches = [];
  const api = { featureSnapshot: async () => BSNAP, featureAction: async (f, d, action, args) => { calls.push([action, args]); return { ok: true }; }, submitTask: async () => ({ ok: true }) };
  const room = createBrandingRoom({ api, departments: () => [{ id: 'plan01', name: '기획부' }], blindPick: args => { launches.push(args); return {}; } });
  const { document } = createMiniWindow(), host = document.createElement('div');
  document.body.append(host);
  const view = createBrandingView(host, p => room.handle(p), document);
  room.open('plan01');
  await flush();
  const sc = room.scene(null, { deptName: '기획부' });
  assert.equal(sc.blind, true);
  view.render(sc);
  const btn = [...host.querySelectorAll('button')].find(b => b.textContent === PICK_COPY.entry);
  assert.ok(btn, '블라인드 진입 단추');
  assert.ok([...host.querySelectorAll('button')].some(b => b.textContent === '이 시안으로 브랜드 확정하기'), '기존 확정 단추 보존');
  await room.handle({ act: 'br-pick', arg: '' });
  assert.equal(launches.length, 1);
  assert.equal(launches[0].domain, 'design_visual');
  assert.deepEqual(launches[0].candidates.map(c => c.sourceKey), ['a'.repeat(12), 'b'.repeat(12), 'c'.repeat(12)]);
  assert.ok(launches[0].candidates.every(c => c.kind === 'palette' && !c.content.includes('방향')), '블라인드 본문에 시안 이름이 없다');
  launches[0].onConfirm({ status: 'no_winner', winnerId: null, sourceKey: 'b'.repeat(12) });
  launches[0].onConfirm({ status: 'completed', winnerId: null, sourceKey: 'b'.repeat(12) });
  await flush();
  assert.deepEqual(calls.filter(c => c[0] === 'select'), [], 'no_winner나 winnerId 없음은 확정하지 않는다');
  launches[0].onConfirm({ status: 'completed', winnerId: 'b2', sourceKey: 'b'.repeat(12) });
  await flush();
  assert.deepEqual(calls.filter(c => c[0] === 'select'), [['select', { readId: RUN_ID, optionId: 'b'.repeat(12) }]]);
  // 다리가 없으면 단추가 서지 않는다
  const plain = createBrandingRoom({ api, departments: () => [{ id: 'plan01', name: '기획부' }] });
  plain.open('plan01');
  await flush();
  assert.equal(plain.scene(null, { deptName: '기획부' }).blind, false);
  // 시안이 하나뿐이면 단추가 숨는다(눌러도 반응 없는 단추를 세우지 않는다)
  const oneApi = { ...api, featureSnapshot: async () => ({ ...BSNAP, read: { ...BSNAP.read, options: [OPT('A')] } }) };
  const one = createBrandingRoom({ api: oneApi, departments: () => [{ id: 'plan01', name: '기획부' }], blindPick: args => { launches.push(args); return {}; } });
  one.open('plan01');
  await flush();
  assert.equal(one.scene(null, { deptName: '기획부' }).blind, false);
  await one.handle({ act: 'br-pick', arg: '' });
  assert.equal(launches.length, 1, '시안 하나로는 열지 않는다');
  // 시안을 만드는 중이면 단추는 잠기고 눌러도 열지 않는다(A1)
  const runApi = { ...api, featureSnapshot: async () => ({ ...BSNAP, running: true }) };
  const run = createBrandingRoom({ api: runApi, departments: () => [{ id: 'plan01', name: '기획부' }], blindPick: args => { launches.push(args); return {}; } });
  run.open('plan01');
  await flush();
  const rsc = run.scene(null, { deptName: '기획부' });
  assert.equal(rsc.running, true);
  const rhost = document.createElement('div');
  document.body.append(rhost);
  createBrandingView(rhost, () => {}, document).render(rsc);
  assert.equal([...rhost.querySelectorAll('button')].find(b => b.textContent === PICK_COPY.entry)?.disabled, true);
  await run.handle({ act: 'br-pick', arg: '' });
  assert.equal(launches.length, 1, '만드는 중에는 열지 않는다');
});

test('homepage room: two drafts show the blind button in the compare bar and confirm runs hp-select only for completed && winnerId', async () => {
  const D = id => ({ id, name: `${id}형`, concept: '설계', layoutStyle: '여백', inspiredBy: [], strengths: [], sections: ['첫 화면'], html: `<html><head></head><body><img src="https://t.example/${id}.gif"><h1>${id}</h1></body></html>` });
  const REC = '20261204T030001Z-11111111-1111-4111-8111-111111111111';
  const HSNAP = { ok: true, broken: false, siteTypes: [], catalogState: 'fallback', templates: [], builtins: [], serverCount: 0, pendingServerTemplateIds: [], fresh: false, plan: { ready: true }, brand: null,
    lastCrawl: null, draftRun: { id: REC, at: 1, crawled: [], drafts: [D('A'), D('B')] }, draftRuns: [], revision: null, revisions: [], stage: 'choose', canSave: true, lastError: null, pendingKind: null, running: false,
    list: { about: { siteType: 'brand', goal: '', pagesNote: '' }, referenceIds: [], templateIds: [], selected: [], sources: [], chosen: null, activeRevisionId: null } };
  const calls = [], launches = [];
  const api = { featureSnapshot: async () => HSNAP, featureAction: async (f, d, action, args) => { calls.push([action, args]); return { ok: true }; }, submitTask: async () => ({ ok: true }) };
  const room = createHomepageRoom({ api, departments: () => [{ id: 'dev001', name: '개발부' }], blindPick: args => { launches.push(args); return {}; }, setTimer: () => 0, clearTimer: () => {} });
  const { document } = createMiniWindow(), host = document.createElement('div');
  document.body.append(host);
  const view = createHomepageView(host, p => room.handle(p), document);
  room.open('dev001');
  await flush();
  const sc = room.scene(null, { deptName: '개발부' });
  assert.equal(sc.view, 'choose');
  assert.equal(sc.choose.blind, true);
  view.render(sc);
  assert.ok([...host.querySelectorAll('button')].some(b => b.textContent === PICK_COPY.entry));
  assert.ok([...host.querySelectorAll('button')].some(b => b.textContent === '초안 A로 계속 만들기'), '기존 고르기 단추 보존');
  await room.handle({ act: 'hp-pick', arg: '' });
  assert.equal(launches.length, 1);
  assert.deepEqual(launches[0].candidates.map(c => [c.sourceKey, c.kind]), [['A', 'html'], ['B', 'html']]);
  launches[0].onConfirm({ status: 'no_winner', winnerId: null, sourceKey: 'A' });
  await flush();
  assert.deepEqual(calls.filter(c => c[0] === 'select'), []);
  launches[0].onConfirm({ status: 'completed', winnerId: 'h2', sourceKey: 'B' });
  await flush();
  assert.deepEqual(calls.filter(c => c[0] === 'select'), [['select', { runId: REC, draftId: 'B' }]]);
});

/* ── 카본 r1 회귀 ── */
const META = `<meta http-equiv="Content-Security-Policy" content="${PICK_CSP}">`;
const leaks = out => /https?:|\/\/(?:[a-z]+\.)?(?:evil|cdn|img|x|y|z|q)\b|javascript:|vbscript:/i.test(out.replace(/>[^<]*</g, m => (/[{}]/.test(m) ? m : '><')));

test('B2: comments, reordered meta refresh, base, script, glued attributes, entity and CSS escape tricks all lose their outside address', () => {
  const cases = [
    '<meta content="0;url=https://evil.example/" http-equiv="Refresh"><p>a</p>',
    '<meta http-equiv=&#x72;efresh content="0;url=https://evil.example/">',
    '<base href="https://evil.example/"><a href="x.html">rel</a>',
    '<script src="//evil.example/t.js"></script><SCRIPT>fetch("https://evil.example")</SCRIPT >',
    '<img alt=""src="https://evil.example/p.gif">',
    "<img alt=''src='//evil.example/p.gif'>",
    '<a href="javascript&#58;alert(1)">a</a><a href="javascript&colon;alert(1)">b</a><a href="jav&#x09;ascript:alert(1)">c</a><a href="vbscript:msgbox">d</a>',
    '<img src="https&#x3a;//evil.example/a.png"><img src="&#47;&#47;evil.example/b.png"><img src="&sol;&sol;evil.example/c.png"><img src="\\\\evil.example\\d.png">',
    '<style>@IMPORT "https://evil.example/a.css"; @\\69mport url(//evil.example/b.css); a{background:u\\72l(https://evil.example/c.png)} b{background:URL( "//evil.example/d.png" )} c{background:\\75\\72\\6c("\\68ttps://evil.example/e.png")} d{background:image-set("https://evil.example/f.png" 1x)}</style>',
    '<link rel="stylesheet" href="https://cdn.example/a.css"><link rel=StyleSheet href=//cdn.example/b.css>',
    '<div style="background:url(&#104;ttps://evil.example/a.png)">x</div><div style="background:url(&quot;//evil.example/b.png&quot;)">y</div>',
    '<iframe srcdoc="<img src=&quot;https://evil.example/a&quot;>"></iframe>',
    '<img src=x onerror="fetch(\'https://evil.example\')">',
    '<title><b title=\'</title><img src=https://evil.example/a>\'>',
    '<svg><style><img src="https://evil.example/a"></style><use href="//evil.example/s.svg#a"/><animate attributeName="href" to="https://evil.example/t"/></svg>',
  ];
  for (const html of cases) {
    const out = stripExternalResources(html);
    assert.ok(!leaks(out), `${html}\n=> ${out}`);
    assert.ok(!/<script|<base\b|http-equiv\s*=\s*["']?refresh|@import|\sonerror/i.test(out), out);
  }
  // 바깥이 아닌 것은 남긴다
  const keep = stripExternalResources('<img src="data:image/png;base64,AAAA"><a href="#top" title="a &amp; b">위로</a><style>.k{background:url(data:image/png;base64,AA)}</style>');
  assert.ok(keep.includes('src="data:image/png;base64,AAAA"') && keep.includes('href="#top"') && keep.includes('title="a &amp; b"') && keep.includes('url(data:image/png;base64,AA)'), keep);
});

test('B2: secureSrcdoc puts <head>CSP right after doctype and <html>, never inside a commented or misplaced head', () => {
  const a = secureSrcdoc('<!doctype html><!-- <head> --><html lang="ko"><body><p>x</p></body></html>');
  assert.ok(a.startsWith(`<!doctype html><html lang="ko"><head>${META}</head><body>`), a);
  assert.ok(!a.includes('<!--'));
  const b = secureSrcdoc('<p>먼저</p><head><title>t</title></head>');
  assert.ok(b.startsWith(`<head>${META}</head><p>먼저</p>`), '본문 뒤의 head에는 끼우지 않는다');
  const c = secureSrcdoc('<!DOCTYPE html>\n<html>\n<head data-x="1"><meta charset="utf-8"></head><body></body></html>');
  assert.ok(c.startsWith(`<!DOCTYPE html>\n<html>\n<head data-x="1">${META}<meta charset="utf-8">`), c);
  const d = secureSrcdoc('<html title="<head>"><body>x</body></html>');
  assert.ok(d.startsWith(`<html title="&lt;head&gt;"><head>${META}</head>`), d);
});

test('B1: the room dialog closes cleanly when the browser fires cancel or close (Escape with focus on body)', async () => {
  for (const type of ['cancel', 'close']) {
    const { document } = createMiniWindow();
    let closed = 0;
    const room = mountPickRoom({ doc: document, api: { snapshot: async () => ({ ok: true, rules: [], suggestions: {} }) }, onClose: () => { closed += 1; } });
    room.open();
    await flush();
    const d = document.querySelector('dialog.spk-room');
    const ev = new MiniEvent(type, { cancelable: true });
    d.dispatchEvent(ev);
    assert.equal(room.isOpen(), false, type);
    assert.equal(closed, 1, type);
    assert.equal(document.querySelector('dialog.spk-room'), null);
    if (type === 'cancel') assert.equal(ev.defaultPrevented, true);
    assert.equal(room.open(), true, '다시 열 수 있다');
    room.close();
    assert.equal(closed, 2);
  }
});

test('B3: closing the room wipes typed candidates and the rubric, and an auth change during a free duel closes the whole room without reloading', async () => {
  const { document } = createMiniWindow();
  const rule = { key: 'copy_tone|copyTone|warm|adopt', domain: 'copy_tone', attrKey: 'copyTone', attrValue: 'warm', polarity: 'adopt', pinned: false, motifLinked: false, label: '앞 계정의 기준' };
  let snaps = 0, fires = [];
  const api = { ...fakeApi(() => ({ ok: true, status: 'running' })), snapshot: async () => { snaps += 1; return { ok: true, rules: [rule], suggestions: {}, matchCount: 1 }; } };
  let closed = 0;
  const room = mountPickRoom({ doc: document, api, onClose: () => { closed += 1; }, subscribeAuth: fn => { fires.push(fn); return () => { fires = fires.filter(f => f !== fn); }; } });
  room.open();
  await flush();
  const d = document.querySelector('dialog.spk-room');
  assert.ok(d.textContent.includes('앞 계정의 기준'));
  const tas = [...d.querySelectorAll('textarea')];
  tas[0].value = '앞 계정 원문 하나'; tas[0].dispatchEvent(new MiniEvent('input'));
  tas[1].value = '앞 계정 원문 둘'; tas[1].dispatchEvent(new MiniEvent('input'));
  room.close();
  // 다시 열면 첫 읽기 전까지 앞 원문과 기준표가 없다
  let release;
  api.snapshot = () => new Promise(r => { release = r; });
  room.open();
  const d2 = document.querySelector('dialog.spk-room');
  assert.deepEqual([...d2.querySelectorAll('textarea')].map(t => t.value), ['', '']);
  assert.ok(!d2.textContent.includes('앞 계정의 기준'));
  release({ ok: true, rules: [], suggestions: {} });
  await flush();
  // 자유 비교를 열면 방의 auth 구독이 대결에도 넘어간다
  const t2 = [...d2.querySelectorAll('textarea')];
  t2[0].value = '가'; t2[0].dispatchEvent(new MiniEvent('input'));
  t2[1].value = '나'; t2[1].dispatchEvent(new MiniEvent('input'));
  buttonByText(d2, PICK_COPY.entry).click();
  await flush();
  assert.ok(document.querySelector('dialog.spk-arena'));
  assert.equal(fires.length, 2, '방과 대결이 모두 구독한다');
  let reloads = 0;
  api.snapshot = async () => { reloads += 1; return { ok: true, rules: [rule], suggestions: {} }; };
  fires.at(-1)();
  await flush();
  assert.equal(document.querySelector('dialog.spk-arena'), null);
  assert.equal(room.isOpen(), false, '방 전체가 닫힌다');
  assert.equal(reloads, 0, '새 계정으로 다시 읽지 않는다');
  assert.equal(fires.length, 0, '구독을 모두 푼다');
  assert.equal(closed, 2);
  // AUTH_CHANGED 응답으로 대결이 닫혀도 같다
  api.startSession = async () => ({ ok: false, code: 'AUTH_CHANGED' });
  api.snapshot = async () => ({ ok: true, rules: [], suggestions: {} });
  room.open();
  await flush();
  const d3 = document.querySelector('dialog.spk-room');
  for (const [i, v] of ['가', '나'].entries()) { const ta = d3.querySelectorAll('textarea')[i]; ta.value = v; ta.dispatchEvent(new MiniEvent('input')); }
  api.snapshot = async () => { reloads += 1; return { ok: true }; };
  buttonByText(d3, PICK_COPY.entry).click();
  await flush();
  assert.equal(room.isOpen(), false);
  assert.equal(reloads, 0);
  assert.ok(snaps >= 1);
});

test('B4: a late act() answer from the previous scope cannot overwrite the rubric after switching to an unfinished client scope', async () => {
  const { document } = createMiniWindow();
  const rule = { key: 'copy_tone|copyTone|warm|adopt', domain: 'copy_tone', attrKey: 'copyTone', attrValue: 'warm', polarity: 'adopt', pinned: false, motifLinked: false, label: '내 작업 기준' };
  let release;
  const api = { snapshot: async () => ({ ok: true, rules: [rule], suggestions: {} }), toggleRubricPin: () => new Promise(r => { release = r; }) };
  const room = mountPickRoom({ doc: document, api });
  room.open();
  await flush();
  const d = document.querySelector('dialog.spk-room');
  buttonByText(d, '기준 고정').click();
  const kind = d.querySelector('select[aria-label="기준을 쌓을 곳"]');
  d.querySelector('select[aria-label="칸"]').value = 'personal';
  kind.value = 'client';
  kind.dispatchEvent(new MiniEvent('change'));
  assert.ok(!d.textContent.includes('내 작업 기준'), '덜 적은 고객사 스코프는 기준표가 비어 있다');
  release({ ok: true, rules: [{ ...rule, pinned: true, label: '늦게 온 앞 스코프 기준' }], suggestions: {} });
  await flush();
  assert.ok(!d.textContent.includes('늦게 온 앞 스코프 기준'), '늦은 답은 버린다');
  room.close();
});

test('B5: async reload repaints only the rubric and status line, so typing in a candidate box or the project box keeps focus and text', async () => {
  const { document } = createMiniWindow();
  let release;
  const api = { snapshot: () => new Promise(r => { release = r; }) };
  const room = mountPickRoom({ doc: document, api });
  room.open();
  const d = document.querySelector('dialog.spk-room');
  const ta = d.querySelector('textarea');
  ta.focus();
  ta.value = '한글 조합 중';
  ta.dispatchEvent(new MiniEvent('input'));
  const where = d.querySelector('.spk-where'), free = d.querySelector('.spk-free');
  release({ ok: true, rules: [{ key: 'k', domain: 'copy_tone', polarity: 'adopt', label: '새 기준' }], suggestions: {} });
  await flush();
  assert.ok(d.textContent.includes('새 기준'));
  assert.equal(d.querySelector('textarea'), ta, '같은 칸이 그대로 있다');
  assert.equal(document.activeElement, ta, '초점이 그대로다');
  assert.equal(ta.value, '한글 조합 중');
  assert.equal(d.querySelector('.spk-where'), where);
  assert.equal(d.querySelector('.spk-free'), free);
  // 고객사 프로젝트 칸: input으로 스코프를 따라가고, 칸을 떠날 때 다시 읽는다
  const calls = [];
  api.snapshot = async i => { calls.push(i); return { ok: true, rules: [], suggestions: {} }; };
  const kind = d.querySelector('select[aria-label="기준을 쌓을 곳"]'), proj = d.querySelector('input[aria-label="고객사 프로젝트 이름"]');
  d.querySelector('select[aria-label="칸"]').value = 'personal'; // 작은 DOM의 select는 고른 option을 value로 옮기지 않는다
  kind.value = 'client'; kind.dispatchEvent(new MiniEvent('change'));
  assert.equal(proj.hidden, false);
  proj.focus();
  proj.value = 'acme01'; proj.dispatchEvent(new MiniEvent('input'));
  await flush();
  assert.equal(d.querySelector('input[aria-label="고객사 프로젝트 이름"]'), proj);
  assert.equal(document.activeElement, proj);
  proj.dispatchEvent(new MiniEvent('change'));
  await flush();
  assert.deepEqual(calls.at(-1), { compartmentId: 'personal', scopeKind: 'client', projectId: 'acme01' });
  assert.equal(d.querySelector('input[aria-label="고객사 프로젝트 이름"]'), proj);
  room.close();
});

test('B6 and B7: suggestion buttons guard double clicks and failures, and the no_winner solo preview is labelled as a preview', async () => {
  const { document } = createMiniWindow();
  let applies = 0, answer = { ok: false, code: 'VALUE' }, gate;
  const api = fakeApi(() => ({ ok: true, status: 'no_winner', winnerId: null, unplayedCandidateId: 't3', commonBothBad: false, reveal: [],
    suggestions: { adopt: [{ key: 'copy_tone|copyTone|warm|adopt', domain: 'copy_tone', attrKey: 'copyTone', attrValue: 'warm', polarity: 'adopt', label: '다정한 말투' }], avoid: [] } }));
  api.applyRubricRule = async () => { applies += 1; await new Promise(r => { gate = r; }); if (answer instanceof Error) throw answer; return answer; };
  openBlindPick({ doc: document, api, scope: SELF, domain: 'copy_tone', candidates: candidatesFromTexts(['하나', '둘', '셋 부전승']) });
  await flush();
  const dialog = document.querySelector('dialog.spk-arena');
  key(dialog, 'ArrowDown');
  await flush();
  const solo = dialog.querySelector('.spk-solo .spk-side');
  assert.equal(solo.getAttribute('aria-label'), '후보 미리보기');
  assert.equal(solo.dataset.side, 'solo');
  const b = buttonByText(dialog, PICK_COPY.buttons.applyRubric);
  b.click(); b.click();
  assert.equal(b.disabled, true);
  gate();
  await flush();
  assert.equal(applies, 1, '두 번 눌러도 한 번만 보낸다');
  assert.equal(dialog.querySelector('.spk-note').textContent, PICK_COPY.errors.VALUE);
  assert.equal(b.disabled, false, '실패하면 다시 누를 수 있다');
  assert.ok(dialog.querySelector('.spk-sug'), '행이 남는다');
  answer = new Error('boom');
  b.click(); gate(); await flush();
  assert.equal(dialog.querySelector('.spk-note').textContent, PICK_COPY.errors.VALUE);
  assert.ok(dialog.querySelector('.spk-sug'));
  answer = { ok: true, rules: [], motifResult: null };
  b.click(); gate(); await flush();
  assert.equal(dialog.querySelector('.spk-sug'), null, '성공하면 행을 지운다');
  // HTML 후보의 단독 미리보기 iframe 제목
  const { document: doc2 } = createMiniWindow();
  const html = n => ({ id: n, name: n, html: `<html><body>${n}</body></html>`, sections: [] });
  const api2 = fakeApi(() => ({ ok: true, status: 'no_winner', winnerId: null, unplayedCandidateId: 'h3', reveal: [], suggestions: {} }));
  openBlindPick({ doc: doc2, api: api2, scope: SELF, domain: 'design_visual', candidates: candidatesFromHomepage([html('A'), html('B'), html('C')]) });
  await flush();
  key(doc2.querySelector('dialog.spk-arena'), 'ArrowDown');
  await flush();
  assert.equal(doc2.querySelector('.spk-solo iframe').getAttribute('title'), '후보 미리보기');
});

/* ── Fable 5.2 최종 검수 지적 F1~F6 회귀 ── */
const U1 = '30000000-0000-4000-8000-0000000000a1', U2 = '30000000-0000-4000-8000-0000000000b2';
const signedIn = (id, g, extra = {}) => ({ status: 'signed-in', signedIn: true, sessionGeneration: g, account: { synk_user_id: id, display_name: '' }, ...extra });
const restoring = (id, g) => ({ status: 'restoring', signedIn: false, sessionGeneration: g, account: id ? { synk_user_id: id } : null });

test('F1: authEventCloses ignores same-account refresh and library broadcasts, and closes on another account, a new generation, sign-out or an empty event', () => {
  const base = { id: U1, gen: 3 };
  assert.equal(authEventCloses(base, undefined), true, '값 없는 알림은 계정 전환으로 본다');
  assert.equal(authEventCloses(base, 'x'), true);
  assert.equal(authEventCloses(base, restoring(U1, 3)), false, '같은 계정 토큰 갱신 중');
  assert.equal(authEventCloses(base, restoring(null, 3)), false);
  assert.equal(authEventCloses(base, restoring(U2, 3)), true);
  assert.equal(authEventCloses(base, signedIn(U1, 3, { library: { items: 1 } })), false, '라이브러리 읽기와 프로필 저장 알림');
  assert.equal(authEventCloses(base, { synk_user_id: U1, sessionGeneration: 3 }), false);
  assert.equal(authEventCloses(base, { accountId: U1, sessionGeneration: 3 }), false);
  assert.equal(authEventCloses(base, signedIn(U2, 3)), true, '다른 계정');
  assert.equal(authEventCloses(base, signedIn(U1, 4)), true, '세션 세대가 바뀜');
  assert.equal(authEventCloses(base, { status: 'signed-out', signedIn: false, sessionGeneration: 3, account: null }), true, '로그아웃');
  assert.equal(authEventCloses(base, { ...signedIn(U1, 3), signedIn: false, status: 'error' }), true);
  assert.equal(authEventCloses(null, signedIn(U1, 3)), true, '기준값을 모르면 닫는다');
});

test('F1: the duel survives a same-account token refresh with its candidates, and closes with AUTH_CHANGED on another account or sign-out', async () => {
  for (const [label, switchEv] of [['다른 계정', signedIn(U2, 3)], ['로그아웃', { status: 'signed-out', signedIn: false, sessionGeneration: 3, account: null }], ['새 세대', signedIn(U1, 4)]]) {
    const { document } = createMiniWindow();
    let fire = null;
    const notes = [], closes = [];
    const h = openBlindPick({ doc: document, api: fakeApi(() => ({ ok: true, status: 'running' })), scope: SELF, domain: 'copy_tone', candidates: candidatesFromTexts(['보존할 첫 원문', '보존할 둘째 원문']),
      authIdentity: { synk_user_id: U1, sessionGeneration: 3 }, onAuthClosed: m => notes.push(m), onClose: (o, st) => closes.push(st.error),
      subscribeAuth: fn => { fire = fn; return () => { fire = null; }; } });
    await flush();
    const d = document.querySelector('dialog.spk-arena');
    fire(restoring(U1, 3));
    fire(signedIn(U1, 3));
    fire(signedIn(U1, 3, { library: { items: 2 } }));
    await flush();
    assert.ok(document.querySelector('dialog.spk-arena'), `${label}: 같은 계정 알림에는 열려 있다`);
    assert.ok(d.textContent.includes('보존할 첫 원문') && d.textContent.includes('보존할 둘째 원문'), '후보 원문이 그대로다');
    fire(switchEv);
    assert.equal(await h.done, null);
    assert.equal(document.querySelector('dialog.spk-arena'), null, `${label}: 닫힌다`);
    assert.deepEqual(notes, [PICK_COPY.errors.AUTH_CHANGED]);
    assert.deepEqual(closes, ['로그인 계정이 바뀌어 비교 화면을 닫았습니다.']);
    assert.equal(fire, null, '구독을 푼다');
  }
});

test('F1: launchBlindPick reads the signed-in account from the bridge, keeps the duel on same-account broadcasts, and tells the room on a switch', async () => {
  const { window, document } = createMiniWindow();
  const subs = new Set();
  let state = signedIn(U1, 7);
  window.synkDesktop = { solioPick: fakeApi(() => ({ ok: true, status: 'running' })), authStatus: async () => state, onAuthChanged: fn => { subs.add(fn); return () => subs.delete(fn); } };
  const emit = ev => { for (const f of [...subs]) f(ev); };
  const notes = [];
  const h = launchBlindPick({ win: window, domain: 'copy_tone', candidates: candidatesFromTexts(['가', '나']), onAuthClosed: m => notes.push(m) });
  await flush();
  emit(restoring(U1, 7)); emit(signedIn(U1, 7));
  await flush();
  assert.ok(document.querySelector('dialog.spk-arena'), '같은 계정 갱신에는 닫히지 않는다');
  state = signedIn(U2, 8);
  emit(state);
  assert.equal(await h.done, null);
  assert.deepEqual(notes, [PICK_COPY.errors.AUTH_CHANGED]);
  assert.equal(subs.size, 0);
});

test('F1: the free comparison room and its duel stay open with typed text through a same-account refresh, and a real switch closes both with AUTH_CHANGED', async () => {
  const { document } = createMiniWindow();
  let fires = [];
  const notes = [], closeInfo = [];
  const api = { ...fakeApi(() => ({ ok: true, status: 'running' })), snapshot: async () => ({ ok: true, rules: [], suggestions: {}, matchCount: 0 }) };
  const room = mountPickRoom({ doc: document, api, readAuth: async () => signedIn(U1, 2), onAuthClosed: m => notes.push(m), onClose: info => closeInfo.push(info),
    subscribeAuth: fn => { fires.push(fn); return () => { fires = fires.filter(f => f !== fn); }; } });
  room.open();
  await flush();
  const d = document.querySelector('dialog.spk-room');
  const tas = [...d.querySelectorAll('textarea')];
  tas[0].value = '적던 원문 하나'; tas[0].dispatchEvent(new MiniEvent('input'));
  tas[1].value = '적던 원문 둘'; tas[1].dispatchEvent(new MiniEvent('input'));
  for (const f of [...fires]) { f(restoring(U1, 2)); f(signedIn(U1, 2)); }
  await flush();
  assert.equal(room.isOpen(), true, '같은 계정 알림에는 방이 열려 있다');
  assert.deepEqual([...d.querySelectorAll('textarea')].map(t => t.value), ['적던 원문 하나', '적던 원문 둘']);
  buttonByText(d, PICK_COPY.entry).click();
  await flush();
  assert.ok(document.querySelector('dialog.spk-arena'));
  assert.equal(fires.length, 2);
  for (const f of [...fires]) f(signedIn(U1, 2, { library: { items: 3 } }));
  await flush();
  assert.ok(document.querySelector('dialog.spk-arena'), '대결도 같은 계정 알림에는 열려 있다');
  assert.equal(room.isOpen(), true);
  fires[0](signedIn(U2, 3));
  await flush();
  assert.equal(room.isOpen(), false);
  assert.equal(document.querySelector('dialog.spk-arena'), null);
  assert.ok(notes.length >= 1 && notes.every(n => n === PICK_COPY.errors.AUTH_CHANGED));
  assert.deepEqual(closeInfo.at(-1), { authChanged: true, message: PICK_COPY.errors.AUTH_CHANGED });
  assert.equal(fires.length, 0);
  // 인자 없는 알림(옛 호출)은 보수적으로 닫는다
  room.open();
  await flush();
  fires[0]();
  assert.equal(room.isOpen(), false);
});

test('F1: branding and homepage rooms pass an onAuthClosed that puts AUTH_CHANGED on their notice line', async () => {
  const bl = [];
  const bapi = { featureSnapshot: async () => BSNAP, featureAction: async () => ({ ok: true }), submitTask: async () => ({ ok: true }) };
  const br = createBrandingRoom({ api: bapi, departments: () => [{ id: 'plan01', name: '기획부' }], blindPick: args => { bl.push(args); return {}; } });
  br.open('plan01');
  await flush();
  await br.handle({ act: 'br-pick', arg: '' });
  assert.equal(typeof bl[0]?.onAuthClosed, 'function');
  bl[0].onAuthClosed(PICK_COPY.errors.AUTH_CHANGED);
  await flush();
  assert.ok(JSON.stringify(br.scene(null, { deptName: '기획부' })).includes(PICK_COPY.errors.AUTH_CHANGED));
});

test('F2: tag fragments inside <style> cannot rebuild url(https:) or @import, and <head-x> or <html-x> are never taken for <head> or <html>', () => {
  for (const html of ['<style>a{background:url(ht</>tps://evil.example/t.png)}</style>', '<style>@im</>port "https://evil.example/a.css"; b{color:red}</style>',
    '<style>a{background:url(ht<!---->tps://evil.example/t.png)} c{background:u</>rl(//evil.example/u.png)}</style>']) {
    const out = stripExternalResources(html);
    assert.ok(!leaks(out), `${html}\n=> ${out}`);
    assert.ok(!/@import|https?:|\/\/evil/i.test(out), out);
  }
  assert.ok(stripExternalResources('<style>.k{background:url(data:image/png;base64,AA)} .g{fill:url(#g)}</style>').includes('url(data:image/png;base64,AA)'), '바깥이 아닌 주소는 남긴다');
  const a = secureSrcdoc('<head-x></head-x><style>a{background:url(ht</>tps://evil.example/t.png)}</style>');
  assert.ok(a.startsWith(`<head>${META}</head><head-x>`), a);
  assert.ok(!leaks(a), a);
  const b = secureSrcdoc('<html-x><head><title>t</title></head>');
  assert.ok(b.startsWith(`<head>${META}</head><html-x>`), b);
  const c = secureSrcdoc('<html lang="ko"><head-x></head-x><body></body></html>');
  assert.ok(c.startsWith(`<html lang="ko"><head>${META}</head><head-x>`), c);
});

test('F3: narrow screens keep the two stages side by side and shrink the previews', () => {
  const css = fs.readFileSync(new URL('../renderer/solio-pick.css', import.meta.url), 'utf8');
  const narrow = css.slice(css.indexOf('@media (max-width:720px)'));
  assert.match(narrow, /\.spk-stage\{grid-template-columns:minmax\(0,1fr\) minmax\(0,1fr\)/);
  assert.ok(!/\.spk-stage\{grid-template-columns:1fr\}/.test(narrow), '한 칸 세로 쌓기가 없다');
  assert.match(narrow, /\.spk-frame\{flex:none;height:clamp\(160px,34dvh,260px\);min-height:160px;/);
});

test('F4: 비교 기록 지우기 asks inline first; only 기록 지우기 확인 clears, and 취소 clears nothing', async () => {
  const { document } = createMiniWindow();
  const cleared = [];
  const api = { snapshot: async () => ({ ok: true, rules: [], suggestions: {}, matchCount: 3 }), clearHistory: async input => { cleared.push(input); return { ok: true, rules: [], suggestions: {}, matchCount: 0 }; } };
  const room = mountPickRoom({ doc: document, api });
  room.open();
  await flush();
  const d = document.querySelector('dialog.spk-room');
  buttonByText(d, PICK_ROOM_COPY.clearHistory).click();
  await flush();
  assert.equal(cleared.length, 0, '첫 단추로는 지우지 않는다');
  assert.ok(d.textContent.includes('비교 기록을 지우면 고정하지 않은 기준도 다음 비교부터 사라집니다. 계속할까요?'));
  assert.ok(buttonByText(d, '기록 지우기 확인') && buttonByText(d, '취소'));
  buttonByText(d, '취소').click();
  await flush();
  assert.equal(cleared.length, 0, '취소는 아무것도 지우지 않는다');
  assert.ok(!d.textContent.includes('계속할까요?'), '확인 영역이 닫힌다');
  buttonByText(d, PICK_ROOM_COPY.clearHistory).click();
  buttonByText(d, '기록 지우기 확인').click();
  await flush();
  assert.equal(cleared.length, 1);
  assert.ok(!buttonByText(d, PICK_ROOM_COPY.clearHistory), '지운 뒤에는 단추가 없다');
  room.close();
});

test('F5: a lengthBias domain shows the fixed reference line above the suggestions in the result and the rubric', async () => {
  const BIAS = '최근 선택에서 긴 분량의 안을 자주 골랐습니다. 분량과 내용을 따로 살펴보세요.';
  assert.equal(PICK_ROOM_COPY.lengthBias, BIAS);
  const { document } = createMiniWindow();
  const sug = { domain: 'copy_tone', attrKey: 'charBucket', attrValue: 'long', polarity: 'adopt', label: '긴 글' };
  openBlindPick({ doc: document, api: fakeApi(() => ({ ok: true, status: 'completed', winnerId: 't1', reveal: [], suggestions: { adopt: [sug], avoid: [], lengthBias: true } })), scope: SELF, domain: 'copy_tone', candidates: candidatesFromTexts(['가', '나']) });
  await flush();
  key(document.querySelector('dialog.spk-arena'), 'ArrowLeft');
  await flush();
  const res = document.querySelector('dialog.spk-arena .spk-result');
  const bias = res.querySelector('.spk-bias');
  assert.equal(bias?.textContent, BIAS);
  assert.ok([...res.children].indexOf(bias) < [...res.children].indexOf(res.querySelector('.spk-sugs')), '제안 목록 위에 선다');
  const doc2 = createMiniWindow().document;
  const room = mountPickRoom({ doc: doc2, api: { snapshot: async () => ({ ok: true, rules: [{ key: 'k', domain: 'copy_tone', attrKey: 'charBucket', attrValue: 'long', polarity: 'adopt', label: '긴 글' }], suggestions: { copy_tone: { adopt: [], avoid: [], lengthBias: true } }, matchCount: 1 }) } });
  room.open();
  await flush();
  const rub = doc2.querySelector('dialog.spk-room .spk-rubric');
  const b2 = rub.querySelector('.spk-bias');
  assert.equal(b2?.textContent, BIAS);
  assert.ok([...rub.children].indexOf(b2) < [...rub.children].indexOf(rub.querySelector('.spk-rules')), '기준 목록 위에 선다');
  // 편향이 없으면 표식도 없다
  const doc3 = createMiniWindow().document;
  const room3 = mountPickRoom({ doc: doc3, api: { snapshot: async () => ({ ok: true, rules: [], suggestions: { copy_tone: { adopt: [], avoid: [], lengthBias: false } }, matchCount: 1 }) } });
  room3.open();
  await flush();
  assert.equal(doc3.querySelector('.spk-bias'), null);
  room.close(); room3.close();
});

test('F6: focus returns to the left choice on every new match, so keys sent to the focused element finish a three-candidate duel', async () => {
  const { document } = createMiniWindow();
  const ids = ['t1', 't2', 't3'];
  const matches = [{ matchId: 'm1', leftId: 't1', rightId: 't2' }, { matchId: 'm2', leftId: 't3', rightId: 't1' }, { matchId: 'm3', leftId: 't2', rightId: 't3' }];
  let n = 0;
  const votes = [];
  const api = {
    startSession: async input => ({ ok: true, sessionId: 'a'.repeat(24), status: 'running', candidates: input.candidates.map(c => ({ id: c.id, kind: c.kind, blind: c.content })), match: matches[0], progress: { current: 1, remainingEstimate: 2 } }),
    recordVote: async input => {
      votes.push(input.outcome);
      await new Promise(r => setTimeout(r, 0));
      n += 1;
      return n < matches.length ? { ok: true, status: 'running', match: matches[n], progress: { current: n + 1, remainingEstimate: matches.length - n - 1 } } : { ok: true, status: 'completed', winnerId: ids[0], reveal: [] };
    },
  };
  const h = openBlindPick({ doc: document, api, scope: SELF, domain: 'copy_tone', candidates: candidatesFromTexts(['하나', '둘', '셋']) });
  await flush();
  const dialog = document.querySelector('dialog.spk-arena');
  for (const k of ['ArrowLeft', 'ArrowRight', 'ArrowDown']) {
    const active = document.activeElement;
    assert.ok(dialog.contains(active) && active !== dialog, `${k} 앞에서 초점이 대결 안에 있다`);
    assert.equal(active.dataset.outcome, 'left');
    key(active, k);
    // 투표 중에는 단추가 잠겨 초점이 바깥으로 빠진다(크로미움과 같다)
    assert.equal(document.activeElement, document.body);
    await flush();
  }
  assert.deepEqual(votes, ['left', 'right', 'both_bad']);
  assert.equal(dialog.querySelector('.spk-title')?.textContent, PICK_COPY.doneTitle);
  h.close();
});

/* ── Fable r2 화면 지적(FA1~FA6) 회귀 ── */
test('FA1: a <style> whose data: url has // inside keeps every rule, while outside urls, @import, escapes and tag splits are still dropped', () => {
  const B64 = 'url("data:image/png;base64,iVBORw0KGgo//8AAQ==")';
  for (const css of [`.a{color:red;background:${B64}}`, `.a{color:red;background:url(data:image/png;base64,iVBORw0KGgo//8AAQ==)}`, `.a{color:red;background:url( 'data:image/svg+xml;utf8,%3Csvg//%3E' )}`, `.a{color:red;fill:url(#g-1)}/* 주석 // 안 */`]) {
    const out = stripExternalResources(`<style>${css}</style>`);
    assert.ok(out.includes('.a{color:red;'), css);
    assert.ok(out.includes(css.replace(/\/\*.*\*\//, '').trim().slice(0, 20)), css);
  }
  assert.equal(stripExternalResources(`<style>.a{color:red;background:${B64}}</style>`), `<style>.a{color:red;background:${B64}}</style>`);
  for (const bad of [
    `.a{background:${B64}} .b{background:url(https://img.example/x.png)}`,
    `.a{background:${B64}} .b{background:url(//img.example/x.png)}`,
    `@import "https://fonts.example/f.css"; .a{background:${B64}}`,
    `.a{background:${B64}} .b{background:\\75rl(https://img.example/x.png)}`,
    `.a{background:${B64}} @im</x>port url(x.css);`,
    `.a{background:${B64}} .b{background:url(ht</b>tps://img.example/x.png)}`,
    `.a{background:url("data:image/png;base64,AA//)") https://img.example/x.png}`,
  ]) {
    const out = stripExternalResources(`<style>${bad}</style>`);
    assert.equal(/https?:|\/\/img\.|@import/i.test(out.replace(/data:image\/png;base64,[A-Za-z0-9+/=]+/g, '')), false, bad);
  }
});

test('FA2: the old screen Pick room and the idea room show the closing line when an account switch closes the comparison', async t => {
  // 아이디어 방: 결과의 비교 단추로 연 대결이 계정 전환으로 닫히면 오류 줄에 닫힘 문구가 선다
  {
    const { window, document } = createMiniWindow();
    const { createIdeaView } = await import('../renderer/office-idea-view.mjs');
    const host = document.createElement('div'); document.body.append(host);
    const subs = new Set();
    let state = signedIn(U1, 1);
    const employee = { name: '기획 직원', model: 'm', role: 'employee' };
    const done = { ok: true, phase: 'completed', active: false, topic: '주제', team: [employee], total: 2, answered: 2, result: { firstChoice: { label: 'B', reason: '이유' }, consensus: [], conflicts: [], risks: [], rejected: [],
      candidates: [{ label: 'A', text: '주말 모임', count: 1, sources: [employee] }, { label: 'B', text: '점심 독서반', count: 1, sources: [employee] }] } };
    window.setTimeout = () => 0; window.clearTimeout = () => {};
    window.synkDesktop = { onAuthChanged: fn => { subs.add(fn); return () => subs.delete(fn); }, getAuthState: () => state, solioPick: fakeApi(() => ({ ok: true, status: 'running' })),
      office: { ideaSnapshot: () => done, ideaStart: () => done, ideaCancel: () => done, ideaResume: () => done } };
    const view = createIdeaView(host, window);
    t.after(() => view.dispose());
    view.render({ visible: true, tasking: {}, chat: { sel: 'all' } }, true);
    await flush();
    buttonByText(document.body, PICK_COPY.entry).click();
    await flush();
    assert.ok(document.querySelector('dialog.spk-arena'));
    state = signedIn(U2, 2);
    for (const f of [...subs]) f(state);
    await flush();
    assert.equal(document.querySelector('dialog.spk-arena'), null);
    const err = document.querySelector('[role="alert"]');
    assert.equal(err.textContent, PICK_COPY.errors.AUTH_CHANGED);
    assert.equal(err.hidden, false);
  }
  // 구 화면(orb-face) 자유 비교실: 솔리오 상태 줄과 보이는 알림 줄에 닫힘 문구를 넘긴다
  {
    const { window, document } = createMiniWindow();
    const prev = { window: globalThis.window, document: globalThis.document };
    globalThis.window = window; globalThis.document = document;
    t.after(() => { globalThis.window = prev.window; globalThis.document = prev.document; });
    const subs = new Set();
    window.synkDesktop = { onAuthChanged: fn => { subs.add(fn); return () => subs.delete(fn); }, getAuthState: () => signedIn(U1, 4) };
    const { createOrbFaceView } = await import('../renderer/orb-face-view.mjs');
    const root = document.createElement('div'); document.body.append(root);
    const api = { ...fakeApi(() => ({ ok: true })), snapshot: async () => ({ ok: true, rules: [], suggestions: {}, matchCount: 0 }) };
    const v = createOrbFaceView(root, { getReducedMotion: () => true, options: { solioPick: api }, onAction: () => false });
    t.after(() => v.dispose());
    assert.equal(v.openPick(), true);
    await flush();
    assert.ok(document.querySelector('dialog.spk-room'));
    for (const f of [...subs]) f(signedIn(U2, 5));
    await flush();
    assert.equal(document.querySelector('dialog.spk-room'), null);
    assert.equal(root.querySelector('[data-solio-status]').textContent, PICK_COPY.errors.AUTH_CHANGED);
    assert.equal(root.querySelector('[data-ask-note]').textContent, PICK_COPY.errors.AUTH_CHANGED);
  }
});

test('FA3: a normalised { id, gen } base is accepted as is, and while the base is still unknown the first signed-in event becomes the base', async () => {
  assert.equal(authEventCloses(authIdentityOf({ id: U1, gen: 3 }), signedIn(U1, 3)), false);
  assert.deepEqual(authIdentityOf({ id: U1, gen: 3 }), { id: U1, gen: 3 });
  assert.equal(authEventCloses(authIdentityOf({ id: U1, gen: 3 }), signedIn(U2, 3)), true);
  // 대결: authIdentity에 { id, gen }을 그대로 넘겨도 같은 계정 알림에 닫히지 않는다
  {
    const { document } = createMiniWindow();
    let fire = null;
    const h = openBlindPick({ doc: document, api: fakeApi(() => ({ ok: true, status: 'running' })), scope: SELF, domain: 'copy_tone', candidates: candidatesFromTexts(['가', '나']),
      authIdentity: { id: U1, gen: 3 }, subscribeAuth: fn => { fire = fn; return () => { fire = null; }; } });
    await flush();
    fire(signedIn(U1, 3));
    assert.ok(document.querySelector('dialog.spk-arena'));
    fire(signedIn(U2, 3));
    assert.equal(await h.done, null);
  }
  // 토큰 갱신 중에 열어 기준값을 못 읽었으면: 처음 온 로그인 알림을 기준으로 삼고, 그 뒤 다른 계정이면 닫는다
  {
    const { document } = createMiniWindow();
    let fire = null;
    const h = openBlindPick({ doc: document, api: fakeApi(() => ({ ok: true, status: 'running' })), scope: SELF, domain: 'copy_tone', candidates: candidatesFromTexts(['가', '나']),
      readAuth: () => restoring(U1, 3), subscribeAuth: fn => { fire = fn; return () => { fire = null; }; } });
    await flush();
    fire(signedIn(U1, 3));
    fire(signedIn(U1, 3, { library: { items: 1 } }));
    await flush();
    assert.ok(document.querySelector('dialog.spk-arena'), '첫 로그인 알림은 닫지 않고 기준으로 삼는다');
    fire(signedIn(U2, 4));
    assert.equal(await h.done, null);
  }
  // 기준값을 모를 때 로그아웃 알림은 바로 닫는다
  {
    const { document } = createMiniWindow();
    let fire = null;
    const h = openBlindPick({ doc: document, api: fakeApi(() => ({ ok: true, status: 'running' })), scope: SELF, domain: 'copy_tone', candidates: candidatesFromTexts(['가', '나']),
      readAuth: () => null, subscribeAuth: fn => { fire = fn; return () => { fire = null; }; } });
    await flush();
    fire({ status: 'signed-out', signedIn: false, sessionGeneration: 3, account: null });
    assert.equal(await h.done, null);
  }
  // 자유 비교실도 기준값을 못 읽었으면 첫 로그인 알림을 기준으로 삼는다
  {
    const { document } = createMiniWindow();
    let fires = [];
    const api = { ...fakeApi(() => ({ ok: true })), snapshot: async () => ({ ok: true, rules: [], suggestions: {}, matchCount: 0 }) };
    const room = mountPickRoom({ doc: document, api, readAuth: () => restoring(U1, 2), subscribeAuth: fn => { fires.push(fn); return () => { fires = fires.filter(f => f !== fn); }; } });
    room.open();
    await flush();
    fires[0](signedIn(U1, 2));
    await flush();
    assert.equal(room.isOpen(), true);
    fires[0](signedIn(U2, 3));
    await flush();
    assert.equal(room.isOpen(), false);
  }
});

test('FA4: an error event for the same account and session generation is a passing network failure and does not close', async () => {
  const base = { id: U1, gen: 3 };
  assert.equal(authEventCloses(base, { ...signedIn(U1, 3), status: 'error' }), false);
  assert.equal(authEventCloses(base, { status: 'error', sessionGeneration: 3, account: null }), false, '회원 ID가 빠진 같은 세대 오류');
  assert.equal(authEventCloses(base, { ...signedIn(U2, 3), status: 'error' }), true, '다른 계정');
  assert.equal(authEventCloses(base, { ...signedIn(U1, 4), status: 'error' }), true, '다른 세대');
  assert.equal(authEventCloses(base, { ...signedIn(U1, 3), signedIn: false, status: 'error' }), true, '로그인이 풀린 오류는 닫는다');
  assert.equal(authEventCloses(null, { ...signedIn(U1, 3), status: 'error' }), true, '기준값을 모르면 닫는다');
  const { document } = createMiniWindow();
  let fire = null;
  const h = openBlindPick({ doc: document, api: fakeApi(() => ({ ok: true, status: 'running' })), scope: SELF, domain: 'copy_tone', candidates: candidatesFromTexts(['가', '나']),
    authIdentity: { synk_user_id: U1, sessionGeneration: 3 }, subscribeAuth: fn => { fire = fn; return () => { fire = null; }; } });
  await flush();
  fire({ ...signedIn(U1, 3), status: 'error' });
  await flush();
  assert.ok(document.querySelector('dialog.spk-arena'));
  fire(signedIn(U2, 3));
  assert.equal(await h.done, null);
});

test('FA5: on narrow screens the preview frame does not shrink below 160px inside the flex column', () => {
  const css = fs.readFileSync(new URL('../renderer/solio-pick.css', import.meta.url), 'utf8');
  const narrow = css.slice(css.indexOf('@media (max-width:720px)'));
  const rule = /dialog\.spk \.spk-frame\{([^}]*)\}/.exec(narrow)?.[1] || '';
  assert.match(rule, /(?:^|;)flex:none(?:;|$)/);
  assert.match(rule, /(?:^|;)min-height:160px(?:;|$)/);
  assert.match(rule, /(?:^|;)height:clamp\(160px,34dvh,260px\)(?:;|$)/);
  assert.ok(!/min-height:0/.test(rule));
});

test('FA6: a real homepage room opened with hp-pick keeps AUTH_CHANGED on its notice line after an account switch closes the duel', async () => {
  const { window, document } = createMiniWindow();
  const subs = new Set();
  let state = signedIn(U1, 1);
  window.synkDesktop = { solioPick: fakeApi(() => ({ ok: true, status: 'running' })), getAuthState: () => state, onAuthChanged: fn => { subs.add(fn); return () => subs.delete(fn); } };
  const D = id => ({ id, name: `${id}형`, concept: '설계', layoutStyle: '여백', inspiredBy: [], strengths: [], sections: ['첫 화면'], html: `<html><head></head><body><h1>${id}</h1></body></html>` });
  const REC = '20261204T030001Z-11111111-1111-4111-8111-111111111111';
  const HSNAP = { ok: true, broken: false, siteTypes: [], catalogState: 'fallback', templates: [], builtins: [], serverCount: 0, pendingServerTemplateIds: [], fresh: false, plan: { ready: true }, brand: null,
    lastCrawl: null, draftRun: { id: REC, at: 1, crawled: [], drafts: [D('A'), D('B')] }, draftRuns: [], revision: null, revisions: [], stage: 'choose', canSave: true, lastError: null, pendingKind: null, running: false,
    list: { about: { siteType: 'brand', goal: '', pagesNote: '' }, referenceIds: [], templateIds: [], selected: [], sources: [], chosen: null, activeRevisionId: null } };
  const api = { featureSnapshot: async () => HSNAP, featureAction: async () => ({ ok: true }), submitTask: async () => ({ ok: true }) };
  const room = createHomepageRoom({ api, departments: () => [{ id: 'dev001', name: '개발부' }], blindPick: args => launchBlindPick({ win: window, ...args }), setTimer: () => 0, clearTimer: () => {} });
  room.open('dev001');
  await flush();
  await room.handle({ act: 'hp-pick', arg: '' });
  await flush();
  assert.ok(document.querySelector('dialog.spk-arena'), '실제 비교 화면이 열린다');
  state = signedIn(U2, 2);
  for (const f of [...subs]) f(state);
  await flush();
  assert.equal(document.querySelector('dialog.spk-arena'), null);
  assert.ok(JSON.stringify(room.scene(null, { deptName: '개발부' })).includes(PICK_COPY.errors.AUTH_CHANGED), '홈페이지 방 알림 줄에 닫힘 문구가 남는다');
});
