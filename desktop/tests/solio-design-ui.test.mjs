// 솔리오 「디자인실」(2026-12-08, docs/디자인/솔리오_디자인실_사업계획서정본_20261208/설계.md)의 화면 시험.
// 순수 모델(renderer/solio-design-model.mjs), 4축 이동(점검실 | 사무실 | 디자인실 | 커스텀)과 designLast 기억,
// 다섯 방 화면(renderer/solio-design-view.mjs)의 그리기와 본체 부르기, 확정 문구표 대조, 금지 글(가운뎃점, 줄표, 옛 도구 이름) 0건을 본다.
// 자료는 모두 합성이다. 본체(desktop/src)는 부르지 않는다
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  DESIGN_ROOMS, DESIGN_ROOM_LABEL, DESIGN_FAN_DESC, STUDIO_TEXT, STUDIO_FORMATS, IMAGE_FALLBACK, CANON_TEXT, CANON_STAGES, CANON_SECTIONS, BRAND_TEXT, REFS_TEXT, MCP_TEXT, MCP_HOSTS, BIZPLAN_LINK_TEXT, MICRO,
  cleanUi, runtimeNote, canonBand, slopBadge, imageNotice, studioDrafts, previousRevision, studioScene, generateRequest,
  emptyCanon, normalizeCanon, setCanonField, canonFieldValue, canonDirty, keywordList, missingKeys, readinessView, weakList, normalizeSuggestions, normalizeQuestions, applySuggestions, canonScene, historyRows,
  contrastRatio, contrastGrade, brandOption, brandScene, brandConfirmRequest, refsScene, toggleRef, refUrlOk, hostStatus, mcpScene, designRoomOf, bridgeState, failText, allDesignStrings,
} from '../renderer/solio-design-model.mjs';
import { AXIS, AXIS_TABS, DESIGN_AXIS_PROGS, SUBNAV_LABEL, ONECLICK_TOOLS } from '../renderer/solio-oneclick-hub.mjs';
import { CUSTOM_MENU_CATALOG, CUSTOM_MENU_GROUPS } from '../renderer/solio-custom-menu.mjs';
import { createOrbFaceController } from '../renderer/orb-face.mjs';

const BANNED = /[·—]|Claude Code/;
const tick = () => new Promise(resolve => setImmediate(resolve));
const pause = () => new Promise(resolve => setTimeout(resolve, 2));
async function settle(n = 12) { for (let i = 0; i < n; i++) { await tick(); if (i % 3 === 2) await pause(); } }
const read = rel => fs.readFileSync(new URL(rel, import.meta.url), 'utf8');

/* ── 합성 판 ── */
const page = (t, bg = '#fff') => `<!doctype html><html><head><style>body{background:${bg}}</style></head><body><h1>${t}</h1></body></html>`;
function designSnap(over = {}) {
  return {
    ok: true,
    runtime: { available: true, mode: 'cli', cliProviders: ['claude'], byokProviders: [], imageProviders: [], preferredProvider: 'auto', nodeFound: true },
    canonSummary: { ready: true, brandName: '달빛 공방', completeness: 62, version: 4 },
    brand: { kit: null, latestRun: { readId: 'b1', options: [
      { id: 'A', name: '흙빛', palette: [{ role: 'ink', hex: '#2B2118' }, { role: 'accent', hex: '#B5643C' }, { role: 'bg', hex: '#F6EFE6' }], fonts: { heading: 'Noto Serif KR', body: 'SUIT' }, slogan: '매일 쓰는 그릇을 천천히', tone: '다정하게' },
      { id: 'B', name: '새벽', palette: [{ role: 'ink', hex: '#777777' }, { role: 'bg', hex: '#888888' }], fonts: { heading: 'SUIT', body: 'SUIT' }, slogan: '조용한 아침', tone: '차분하게' },
      { id: 'C', name: '올리브', palette: ['#1F2A1E', '#EEF0E4'], fonts: {}, slogan: '', tone: '' }] }, hasOfficeBrand: true, running: false, lastError: null },
    refs: { presets: [{ id: 'p1', packId: 'pack-calm', label: '차분한 검정 제품형', tags: ['어두운 바탕'] }], own: [{ id: 'o1', url: 'https://example.com', label: '예시' }], trends: [],
      recommended: [{ id: 'r1', label: '따뜻한 생활 공방형', why: '생활 도자기와 맞습니다', tags: ['따뜻한 색'] }], selected: ['r1'], lastCrawl: null, maxSelected: 4, maxOwn: 10 },
    studio: { format: 'landing', runs: [], activeRun: null, activeRevision: null, revisions: [], running: false, progress: null, lastError: null },
    mcp: { socketActive: true, allowMcpImages: false, hosts: [{ id: 'claude_cli', label: 'Claude 터미널', fileLabel: '~/.claude.json', connected: true, status: 'connected', lastDeliveryAt: 1 }, { id: 'codex', status: 'disconnected' }],
      recentLogs: [{ at: Date.UTC(2026, 11, 8, 3, 4), hostId: 'claude_cli', tool: 'generate_design', format: 'landing', ok: true, ms: 41200 }, { at: 2, hostId: 'cursor', tool: 'revise_design', ok: false, ms: 900, errorCode: 'RATE' }] },
    ...over,
  };
}
const withRun = (snap, extra = {}) => ({ ...snap, studio: { ...snap.studio, activeRun: { id: 'run1', format: 'landing', drafts: [
  { id: 'a', revisionId: 'va1', html: page('A안'), slop: { score: 86.4, judge: { ok: true, crossVendor: true, provider: 'codex' }, badge: '교차 점검 완료' }, images: { requested: true, reason: 'partial' } },
  { id: 'b', revisionId: 'vb1', html: page('B안'), slop: { score: 71, judge: { ok: true, crossVendor: false, provider: 'claude' }, badge: '규칙과 단일 모델 점검' }, images: { requested: false } }], ...extra.run }, ...extra.studio } });
function canonSnap(over = {}) {
  const canon = { ...emptyCanon(), version: 3, identity: { brandName: '달빛 공방', oneLiner: '생활 도자기 구독', industry: '도자기', stage: 'early' } };
  return { ok: true, canon, readiness: { score: 46, axes: [], missingFields: ['essence.problem', { field: 'audience.customerPain' }, 'bogus.field'] }, history: [{ id: 'h2', version: 2, at: 1, sourceKind: 'manual' }],
    bizplanAvailable: true, weakCriteria: [{ label: '시장 근거', mark: '△', why: '숫자가 없습니다' }, { label: '', mark: '✕' }], running: false, lastError: null, ...over };
}

/* ── 1. 확정 문구표 대조 ── */
test('copy table: the design doc 3절 strings stand word for word in the renderer, and the fixed lines match exactly', () => {
  const doc = read('../../docs/디자인/솔리오_디자인실_사업계획서정본_20261208/설계.md');
  const sec = doc.slice(doc.indexOf('## 3. 확정 화면 문구표'), doc.indexOf('## 4. 변경 파일 계획'));
  assert.ok(sec.length > 1000, '3절을 읽었다');
  // 문구표의 `…` 가운데 화면 글(한글이 든 것)만. {n} 꼴은 아래에서 값을 넣어 본다
  const wanted = [...sec.matchAll(/`([^`]+)`/g)].map(m => m[1]).filter(s => /[가-힣]/.test(s) && !/[{}]/.test(s) && !/^need:/.test(s) && !s.startsWith('~'));
  assert.ok(wanted.length > 90, `문구 ${wanted.length}개`);
  const viewSrc = read('../renderer/solio-design-view.mjs') + read('../renderer/solio-bizplan-view.mjs') + read('../renderer/orb-face.mjs') + read('../renderer/orb-face-view.mjs');
  const corpus = new Set([...allDesignStrings(), ...AXIS.map(a => a.label), ...Object.values(SUBNAV_LABEL), ...ONECLICK_TOOLS.flatMap(t => [t.name, t.desc]),
    ...CUSTOM_MENU_CATALOG.flatMap(c => [c.label, c.desc]), ...CUSTOM_MENU_GROUPS.map(g => g.label)]);
  const missing = wanted.filter(s => !corpus.has(s) && !viewSrc.includes(`'${s}'`) && !viewSrc.includes(`>${s}<`));
  assert.deepEqual(missing, [], '문구표에 있는데 화면에 그대로 없는 글');
  // 값이 들어가는 줄
  assert.equal(STUDIO_TEXT.canonPct(62), '완성도 62%');
  assert.equal(STUDIO_TEXT.score(86), '품질 점수 86점');
  assert.equal(CANON_TEXT.pct(46), '정본 완성도 46%');
  assert.equal(CANON_TEXT.missing(6), '채우면 좋아지는 항목 6개');
  assert.equal(REFS_TEXT.count(2, 4), '2 / 4');
  // 핵심 줄은 글자 그대로
  assert.equal(STUDIO_TEXT.runByok, '로컬 구독 도구가 없어 등록된 본인 API 키로 실행합니다. 설정한 예산 한도 안에서 사용됩니다.');
  assert.equal(STUDIO_TEXT.runNone, '시안을 만들 AI 도구가 연결되어 있지 않습니다. 구독 방에서 도구를 로그인하거나 본인 API 키를 등록해 주세요.');
  assert.equal(CANON_TEXT.conflict, '다른 화면에서 정본이 먼저 수정되었습니다. 최신 내용을 불러온 뒤 다시 저장해 주세요.');
  assert.equal(MCP_TEXT.nodeNote, '이 PC에서 Node 실행 파일을 찾지 못했습니다. Node를 설치하거나 아래 디자인 스킬 파일을 저장해 활용해 주세요.');
  assert.deepEqual(STUDIO_FORMATS.map(x => [x.key, x.label]), [['landing', '랜딩 페이지'], ['webapp', '웹 앱과 대시보드'], ['mobile', '모바일 화면'], ['slides', '슬라이드']]);
  assert.deepEqual(CANON_STAGES.map(x => x.label), ['아이디어', '초기 준비', '운영 중', '확장 단계']);
  assert.deepEqual(CANON_SECTIONS.map(s => s.title), ['사업 정체성', '사업 본질과 경쟁력', '목표 고객과 전환', '디자인과 브랜드 취향']);
  assert.deepEqual(CANON_SECTIONS.map(s => s.fields.map(f => f.label)), [
    ['브랜드 이름', '한 줄 소개', '업종', '현재 단계'],
    ['해결하는 문제', '해법', '상품과 서비스', '가격 구조', '차별점', '확인된 근거와 성과'],
    ['핵심 고객', '고객의 고민', '원하는 행동과 전환 목표', '주요 유입 통로'],
    ['원하는 분위기', '말투', '핵심 시각 낱말', '피하고 싶은 느낌', '피할 색', '참고 메모']]);
  assert.deepEqual(MCP_HOSTS.map(x => [x.id, x.label]), [['claude_cli', 'Claude 터미널'], ['claude_desktop', 'Claude 데스크톱'], ['codex', 'Codex'], ['cursor', 'Cursor'], ['gemini_cli', 'Gemini 터미널']]);
  assert.deepEqual(Object.keys(IMAGE_FALLBACK), ['no_key', 'budget', 'timeout', 'error', 'partial']);
  assert.deepEqual([BIZPLAN_LINK_TEXT.canon, BIZPLAN_LINK_TEXT.review], ['사업계획서 정본 편집', '파일 심사']);
  assert.deepEqual(DESIGN_ROOMS.map(k => DESIGN_ROOM_LABEL[k]), DESIGN_AXIS_PROGS.map(k => SUBNAV_LABEL[k]), '모델과 허브가 같은 방 이름을 쓴다');
  assert.equal(DESIGN_FAN_DESC, '사업계획서 정본과 화면 시안');
});

test('banned marks: no middle dot, em dash or the old tool name in any design string, the hub and custom entries, or the new sources', () => {
  for (const s of allDesignStrings()) assert.ok(!BANNED.test(s), s);
  for (const k of DESIGN_AXIS_PROGS) assert.ok(!BANNED.test(SUBNAV_LABEL[k]), k);
  for (const t of ONECLICK_TOOLS.filter(t => t.key.startsWith('design-'))) assert.ok(!BANNED.test(t.name + t.desc), t.key);
  for (const c of CUSTOM_MENU_CATALOG.filter(c => c.group === 'design')) assert.ok(!BANNED.test(c.label + c.desc), c.key);
  // 새 파일은 주석까지 통째로 본다(화면에 새 나갈 글이 섞이지 않게)
  for (const f of ['../renderer/solio-design-model.mjs', '../renderer/solio-design-view.mjs', '../renderer/solio-design.css']) assert.ok(!BANNED.test(read(f)), f);
  // 본체나 AI가 보낸 글은 걸러 넣는다
  assert.equal(cleanUi('Claude Code · 시안 — 완성'), 'AI 시안 완성');
});

/* ── 2. 순수 모델 ── */
test('model: studio band, honest run routes, slop badges and the five image fallback notes', () => {
  assert.deepEqual(runtimeNote({ available: true, mode: 'cli' }), { mode: 'cli', text: '연결된 구독 도구로 실행합니다.', ready: true });
  assert.equal(runtimeNote({ available: true, mode: 'byok' }).text, STUDIO_TEXT.runByok);
  assert.deepEqual([runtimeNote({ mode: 'none' }).mode, runtimeNote(null).mode, runtimeNote({ available: false, mode: 'cli' }).mode], ['none', 'none', 'none'], '판이 없거나 못 쓰면 미연결로 정직하게 말한다');
  assert.deepEqual(canonBand({ ready: true, completeness: 62, brandName: '달빛 · 공방' }), { ready: true, label: '사업계획서 정본 적용 중', pct: 62, pctText: '완성도 62%', action: '정본 다듬기', brandName: '달빛 공방' });
  assert.deepEqual([canonBand(null).ready, canonBand(null).label, canonBand(null).action], [false, STUDIO_TEXT.canonEmpty, '정본 작성하기']);
  assert.equal(canonBand({ ready: true, completeness: 0.5 }).pct, 50, '0~1 비율도 받는다');
  assert.deepEqual(slopBadge({ slop: { score: 86.4, mode: 'cross' } }), { score: 86, text: '품질 점수 86점', cross: true, mode: '교차 점검 완료' });
  assert.equal(slopBadge({ slopScore: 70 }).mode, '규칙과 단일 모델 점검');
  assert.equal(slopBadge({}), null, '점검하지 않은 시안에는 배지가 없다');
  for (const [reason, text] of Object.entries(IMAGE_FALLBACK)) assert.equal(imageNotice({ requested: true, reason }), text, reason);
  assert.equal(imageNotice({ requested: true, reason: 'no_key' }), '이미지 생성 키가 연결되지 않아 맞춤 SVG로 채웠습니다.');
  assert.equal(imageNotice({ requested: true, reason: 'budget' }), '설정한 API 예산 한도에 닿아 맞춤 SVG로 채웠습니다.');
  assert.equal(imageNotice({ requested: true, reason: 'timeout' }), '일부 이미지 생성 시간이 초과되어 맞춤 SVG로 채웠습니다.');
  assert.equal(imageNotice({ requested: true, reason: 'error' }), '일부 이미지 생성에 실패해 맞춤 SVG로 채웠습니다.');
  assert.equal(imageNotice({ requested: true, reason: 'partial' }), '일부 슬롯만 이미지로 생성하고 나머지는 맞춤 SVG로 채웠습니다.');
  assert.deepEqual([imageNotice({ requested: true, reason: 'none' }), imageNotice({ requested: false, reason: 'no_key' }), imageNotice({ requested: true, reason: 'weird' }), imageNotice(null)], ['', '', '', '']);
});

test('model: two drafts side by side, the picked draft shows its latest revision, and undo finds the revision before', () => {
  const snap = withRun(designSnap());
  const drafts = studioDrafts(snap.studio);
  assert.deepEqual(drafts.map(d => [d.id, d.label, d.letter, d.revisionId, d.selected, d.badge.text, d.badge.mode, d.imageNote]), [
    ['a', '시안 A', 'a', 'va1', false, '품질 점수 86점', '교차 점검 완료', IMAGE_FALLBACK.partial],
    ['b', '시안 B', 'b', 'vb1', false, '품질 점수 71점', '규칙과 단일 모델 점검', '']]);
  const picked = withRun(designSnap(), { run: { selectedDraftId: 'a' }, studio: { activeRevision: { id: 'va3', draftId: 'a', at: 30, html: page('A안 셋째 판'), slop: { score: 91, mode: 'cross' } },
    revisions: [{ id: 'va1', draftId: 'a', at: 10 }, { id: 'va2', draftId: 'a', at: 20 }, { id: 'va3', draftId: 'a', at: 30 }] } });
  const pd = studioDrafts(picked.studio);
  assert.deepEqual([pd[0].selected, pd[0].revisionId, pd[0].html.includes('셋째 판'), pd[0].badge.score, pd[1].selected, pd[1].html.includes('B안')], [true, 'va3', true, 91, false, true]);
  assert.equal(previousRevision(picked.studio).id, 'va2');
  assert.equal(previousRevision({ ...picked.studio, activeRevision: { id: 'va1', draftId: 'a' } }), null, '첫 판에는 되돌릴 판이 없다');
  assert.equal(previousRevision({ ...picked.studio, revisions: [{ id: 'va1', draftId: 'a', at: 10, pruned: true }, { id: 'va3', draftId: 'a', at: 30 }] }), null, 'HTML을 정리한 판으로는 되돌리지 않는다');
  assert.equal(previousRevision(designSnap().studio), null);
});

test('model: the studio scene keeps four format jelly tabs, two toggles (check on, images off), one main button and honest locks', () => {
  const sc = studioScene(designSnap());
  assert.equal(sc.title, '사업계획서를 바탕으로 화면 시안을 만듭니다.');
  assert.deepEqual(sc.formats.map(f => [f.key, f.on]), [['landing', true], ['webapp', false], ['mobile', false], ['slides', false]]);
  assert.deepEqual(sc.toggles.map(t => [t.key, t.name, t.desc, t.on]), [['slopCheck', 'AI 티 자동 점검', STUDIO_TEXT.slopDesc, true], ['includeImages', '시안에 맞춤 이미지 함께 생성', STUDIO_TEXT.imageDesc, false]]);
  assert.deepEqual([sc.brief.label, sc.brief.hint], ['만들고 싶은 화면', STUDIO_TEXT.briefHint]);
  assert.deepEqual([sc.main.label, sc.main.disabled, sc.hasDrafts, sc.compare, sc.selected, sc.undo], ['시안 2개 만들기', false, false, [], null, null]);
  const none = studioScene(designSnap({ runtime: { available: false, mode: 'none' } }));
  assert.deepEqual([none.main.disabled, none.runtime.text], [true, STUDIO_TEXT.runNone], '도구가 없으면 누를 수 없고 까닭을 말한다');
  const busy = studioScene(designSnap({ studio: { ...designSnap().studio, running: true, progress: { kind: 'generate', label: '시안 A 짓는 중 · 1/2' } } }));
  assert.deepEqual([busy.main.label, busy.main.disabled, busy.progress], ['시안 2개 만드는 중', true, '시안 A 짓는 중 1/2']);
  const run = studioScene(withRun(designSnap()), { compare: 'b', device: 'mobile', format: 'slides' });
  assert.deepEqual(run.compare.map(c => [c.label, c.on]), [['나란히', false], ['시안 A 크게', false], ['시안 B 크게', true]]);
  assert.deepEqual(run.devices.map(d => [d.label, d.on]), [['데스크톱', false], ['모바일', true]]);
  assert.deepEqual([run.compareOn, run.device, run.formats.find(f => f.on).key], ['b', 'mobile', 'slides']);
  const picked = studioScene(withRun(designSnap(), { run: { selectedDraftId: 'b' }, studio: { activeRevision: { id: 'vb2', draftId: 'b', at: 2, html: page('B 둘째') }, revisions: [{ id: 'vb1', draftId: 'b', at: 1 }, { id: 'vb2', draftId: 'b', at: 2 }], running: true, progress: { kind: 'revise' } } }));
  assert.deepEqual([picked.selected.id, picked.revise.label, picked.revise.hint, picked.undo.label, picked.undo.revisionId, picked.main.label], ['b', '고치는 중', STUDIO_TEXT.reviseHint, '이전 판으로 되돌리기', 'vb1', '시안 2개 만들기']);
  assert.deepEqual(generateRequest(designSnap(), { format: 'mobile', brief: '  예약 화면  ', includeImages: true }), { format: 'mobile', brief: '예약 화면', useCanon: true, useBrand: true, useRefs: true, slopCheck: true, includeImages: true, provider: 'auto' });
  assert.equal(generateRequest(designSnap({ runtime: { preferredProvider: 'codex' } }), { format: 'nope' }).format, 'landing');
  assert.equal(generateRequest(designSnap({ runtime: { preferredProvider: 'codex' } })).provider, 'codex');
});

test('model: the canon draft is pure, bounded and keyword-aware, and dirty compares only the edited fields', () => {
  const base = normalizeCanon(canonSnap().canon);
  assert.equal(base.identity.stage, 'early');
  assert.equal(normalizeCanon({ identity: { stage: 'weird' } }).identity.stage, 'idea');
  assert.deepEqual(normalizeCanon({ extra: 1 }).extra, 1, '모르는 키는 저장 때 잃지 않게 둔다');
  const next = setCanonField(base, 'essence.problem', '그릇을 고르기 어렵습니다');
  assert.equal(next.essence.problem, '그릇을 고르기 어렵습니다');
  assert.equal(base.essence.problem, '', '원본은 그대로다');
  assert.equal(setCanonField(base, 'brandName', 'x'.repeat(200)).identity.brandName.length, 80, '브랜드 이름은 80자');
  assert.equal(setCanonField(base, 'problem', 'y'.repeat(1200)).essence.problem.length, 1000);
  assert.deepEqual(setCanonField(base, 'visualKeywords', '흙, 햇빛,흙 ; 저녁\n나무').taste.visualKeywords, ['흙', '햇빛', '저녁', '나무']);
  assert.equal(keywordList(Array.from({ length: 14 }, (_, i) => 'w' + i)).length, 10, '시각 낱말은 10개까지');
  assert.equal(setCanonField(base, 'stage', 'growth').identity.stage, 'growth');
  assert.equal(setCanonField(base, 'stage', 'nope').identity.stage, 'early');
  assert.deepEqual(setCanonField(base, 'unknownField', 'x'), base);
  assert.equal(canonFieldValue(setCanonField(base, 'visualKeywords', ['흙', '빛']), 'visualKeywords'), '흙, 빛');
  assert.equal(canonDirty(base, base), false);
  assert.equal(canonDirty(base, { ...next, version: 99 }), true);
  assert.equal(canonDirty(base, { ...base, version: 99, updatedAt: 5 }), false, '판 번호만 다르면 고친 것이 아니다');
  assert.deepEqual(missingKeys(canonSnap().readiness), ['problem', 'customerPain']);
  assert.deepEqual(readinessView(canonSnap().readiness), { score: 46, pctText: '정본 완성도 46%', missing: ['problem', 'customerPain'], missingCount: 3, missingText: '채우면 좋아지는 항목 3개' });
  assert.equal(readinessView({ score: 100, missingFields: [] }).missingText, '');
  assert.deepEqual(weakList(canonSnap().weakCriteria), [{ label: '시장 근거', mark: 't', why: '숫자가 없습니다' }]);
  assert.deepEqual(historyRows([{ id: 'h1', version: 1, at: 5, sourceKind: 'imported' }, { nope: 1 }]), [{ id: 'h1', version: 1, at: 5, kind: 'imported' }]);
});

test('model: AI draft and strengthen proposals come in either shape, never touch unknown fields, and apply only what was kept', () => {
  const rows = normalizeSuggestions([{ field: 'essence.problem', value: '고르기 어렵다 [확인 필요]', why: '근거 · 없음' }, { section: 'audience', field: 'customerPain', text: '좁은 집' }, { field: 'nope', value: 'x' }, { field: 'proof', value: '  ' }]);
  assert.deepEqual(rows.map(r => [r.key, r.path, r.label, r.value, r.why]), [['problem', 'essence.problem', '해결하는 문제', '고르기 어렵다 [확인 필요]', '근거 없음'], ['customerPain', 'audience.customerPain', '고객의 고민', '좁은 집', '']]);
  const obj = normalizeSuggestions({ essence: { pricing: '월 3만 원 [확인 필요]' }, 'taste.visualKeywords': ['흙', '흙', '빛'], brandName: { value: '달빛' } });
  assert.deepEqual(obj.map(r => [r.key, r.value]), [['pricing', '월 3만 원 [확인 필요]'], ['visualKeywords', '흙, 빛'], ['brandName', '달빛']]);
  assert.deepEqual(normalizeQuestions(['가격은?', { text: '고객은 누구인가요?' }, '', null]), ['가격은?', '고객은 누구인가요?']);
  const draft = normalizeCanon(canonSnap().canon);
  const applied = applySuggestions(draft, rows, new Set(['customerPain']));
  assert.deepEqual([applied.essence.problem, applied.audience.customerPain], ['', '좁은 집'], '끈 제안은 넣지 않는다');
  assert.deepEqual(applySuggestions(draft, rows).essence.problem, '고르기 어렵다 [확인 필요]');
});

test('model: the canon scene has the gauge, the weak list, seven fixed actions with one main save, merge choices, conflict and the no-invent note', () => {
  const snap = canonSnap();
  const clean = canonScene(snap, snap.canon);
  assert.deepEqual([clean.title, clean.sub], [CANON_TEXT.title, CANON_TEXT.sub]);
  assert.deepEqual([clean.readiness.pctText, clean.readiness.missingText], ['정본 완성도 46%', '채우면 좋아지는 항목 3개']);
  const a = clean.actions;
  assert.deepEqual([a.importPlan.label, a.guide.label, a.strengthen.label, a.rejudge.label, a.revert.label, a.markdown.label, a.save.label],
    ['심사한 계획서에서 가져오기', '빈 항목 초안 채우기', '부족한 항목 AI로 보강하기', '이 정본으로 다시 심사하기', '이전 판으로 되돌리기', '마크다운으로 저장', '정본 저장']);
  assert.deepEqual(a.modes.map(m => [m.key, m.label, m.on]), [['fill-empty', '기존 입력은 유지하고 빈 칸만 채우기', true], ['overwrite', '모든 칸 덮어쓰기', false]]);
  assert.deepEqual(a.strengthen.sections.map(s => s.key), ['all', 'identity', 'essence', 'audience', 'taste']);
  assert.equal(a.save.disabled, true, '고친 것이 없으면 저장할 것도 없다');
  assert.equal(a.save.main, true);
  assert.equal(clean.sections.flatMap(s => s.fields).find(f => f.key === 'problem').missing, true);
  assert.deepEqual(clean.sections[0].fields.find(f => f.key === 'stage').options.map(o => [o.label, o.on]), [['아이디어', false], ['초기 준비', true], ['운영 중', false], ['확장 단계', false]]);
  const edited = canonScene(snap, setCanonField(snap.canon, 'problem', '문제'));
  assert.deepEqual([edited.dirty, edited.actions.save.disabled], [true, false]);
  const conflict = canonScene(snap, snap.canon, { conflict: true });
  assert.deepEqual(conflict.conflict, { text: CANON_TEXT.conflict, action: MICRO.reloadLatest });
  const busy = canonScene({ ...snap, running: true }, snap.canon);
  assert.ok(Object.values(busy.actions).filter(x => x && typeof x === 'object' && 'disabled' in x).every(x => x.disabled), '도는 동안 동작 단추는 모두 잠긴다');
  assert.equal(canonScene({ ...snap, bizplanAvailable: false }, snap.canon).actions.importPlan.disabled, true, '심사한 계획서가 없으면 가져올 것이 없다');
  const fresh = canonScene({ ...snap, canon: emptyCanon(), history: [] }, emptyCanon());
  assert.deepEqual([fresh.actions.rejudge.disabled, fresh.actions.markdown.disabled, fresh.actions.revert.disabled], [true, true, true], '저장한 적 없는 정본은 다시 심사하거나 내보낼 수 없다');
  const prop = canonScene(snap, snap.canon, { proposal: { kind: 'guide', rows: normalizeSuggestions([{ field: 'problem', value: 'x' }]), questions: ['가격은?'], off: new Set(['problem']) } });
  assert.deepEqual([prop.proposal.note, prop.proposal.rows[0].on, prop.proposal.questions, prop.proposal.apply], [CANON_TEXT.noInvent, false, ['가격은?'], '고른 제안 반영']);
});

test('model: brand kit options with WCAG grades, live edits, confirm request; references count and toggles; MCP hosts and logs', () => {
  assert.equal(contrastRatio('#000000', '#FFFFFF'), 21);
  assert.equal(contrastRatio('#fff', '#ffffff'), 1);
  assert.equal(contrastRatio('nope', '#fff'), null);
  assert.deepEqual([7.1, 4.6, 3.2, 1.5].map(r => contrastGrade(r).key), ['AAA', 'AA', 'AA-large', 'fail']);
  assert.equal(contrastGrade(null), null);
  const sc = brandScene(designSnap(), { option: 'B' });
  assert.equal(sc.title, BRAND_TEXT.title);
  assert.deepEqual(sc.options.map(o => [o.letter, o.label, o.on, o.palette.length]), [['A', '시안 A', false, 3], ['B', '시안 B', true, 2], ['C', '시안 C', false, 2]]);
  assert.equal(sc.options[0].grade.key, 'AAA', '먹색 글자와 밝은 바탕');
  assert.equal(sc.options[1].grade.key, 'fail', '회색 두 가지는 대비 부족');
  assert.deepEqual([sc.generate.main, sc.confirm.main, sc.confirm.disabled, sc.importOffice.label], [false, true, false, '사무실 브랜드 가져오기'], '시안이 있으면 확정이 주 단추다');
  const edited = brandScene(designSnap(), { option: 'B', edits: { colors: { 0: '#000000', 1: '#ffffff' }, slogan: '새 슬로건' } });
  assert.deepEqual([edited.options[1].grade.key, edited.options[1].slogan], ['AAA', '새 슬로건'], '색을 고치면 대비를 다시 잰다');
  assert.deepEqual(brandConfirmRequest(edited, { option: 'B', edits: { slogan: '새 슬로건', colors: { 0: '#000000', 1: '#ffffff' } } }),
    { readId: 'b1', optionId: 'B', custom: { palette: { ink: '#000000', surface: '#FFFFFF' }, tagline: '새 슬로건' } });
  assert.deepEqual(brandConfirmRequest(brandScene(designSnap(), { option: 'B', edits: { slogan: '', tone: '' } }), { option: 'B', edits: { slogan: '', tone: '' } }),
    { readId: 'b1', optionId: 'B', custom: { tagline: '', voice: '' } }, '슬로건과 말투를 비워 확정해도 빈 문자열이 그대로 전달된다');
  assert.deepEqual(brandConfirmRequest(sc, { option: 'B' }).custom, null, '다듬지 않았으면 custom을 보내지 않는다');
  const empty = brandScene(designSnap({ brand: { kit: null, latestRun: null, hasOfficeBrand: false } }));
  assert.deepEqual([empty.options.length, empty.generate.main, empty.confirm, empty.importOffice], [0, true, null, null]);
  const kit = brandScene(designSnap({ brand: { kit: { name: '흙빛', palette: [{ role: 'ink', hex: '#111111' }, { role: 'bg', hex: '#fafafa' }] } } }));
  assert.equal(kit.kit.note, '확정한 브랜드 키트가 디자인 스튜디오와 외부 도구 연결에 자동으로 반영됩니다.');

  const refs = refsScene(designSnap());
  assert.deepEqual([refs.title, refs.count.text, refs.autoPick.label, refs.autoPick.main], [REFS_TEXT.title, '1 / 4', '정본 맞춤 참고 자동 고르기', true]);
  assert.deepEqual(refs.sections.map(s => [s.title, s.items.length]), [['정본 맞춤 추천', 1], ['기본 디자인 꾸러미', 1], ['수집한 최신 트렌드', 0]]);
  assert.equal(refs.sections[2].empty, REFS_TEXT.trendsEmpty);
  assert.deepEqual([refs.sections[0].items[0].on, refs.sections[0].items[0].note, refs.own.title, refs.own.add, refs.own.remove], [true, '생활 도자기와 맞습니다', '직접 넣은 참고 주소', '참고 주소 넣기', '빼기']);
  assert.deepEqual(toggleRef(['a', 'b'], 'a'), ['b']);
  assert.deepEqual(toggleRef(['a', 'b', 'c', 'd'], 'e', 4), ['a', 'b', 'c', 'd'], '넷을 넘기지 않는다');
  assert.deepEqual(toggleRef(['a'], 'e', 4), ['a', 'e']);
  assert.deepEqual(['https://ok.example/a', 'http://plain.example', 'https://u:p@x.example', 'javascript:alert(1)', '', 'https://' + 'a'.repeat(520)].map(refUrlOk), [true, false, false, false, false, false]);

  assert.deepEqual([hostStatus({ status: 'connected' }).text, hostStatus({ connected: false }).text, hostStatus({ status: 'node_missing' }).text, hostStatus(null).text], ['연결됨', '연결 안 됨', 'Node 설치 필요', '연결 안 됨']);
  const mcp = mcpScene(designSnap());
  assert.deepEqual([mcp.title, mcp.sub, mcp.nodeNote], [MCP_TEXT.title, MCP_TEXT.sub, '']);
  assert.deepEqual(mcp.hosts.map(h => [h.label, h.statusText, h.actions.map(a => a.label)]), [
    ['Claude 터미널', '연결됨', ['연결 해제', '토큰 재발급']], ['Claude 데스크톱', '연결 안 됨', ['연결하기']], ['Codex', '연결 안 됨', ['연결하기']], ['Cursor', '연결 안 됨', ['연결하기']], ['Gemini 터미널', '연결 안 됨', ['연결하기']]]);
  assert.deepEqual([mcp.allowImages.label, mcp.allowImages.desc, mcp.allowImages.on, mcp.skill.save, mcp.skill.copy], [MCP_TEXT.allowImages, MCP_TEXT.allowImagesDesc, false, '디자인 스킬 파일 저장', '스킬 안내 복사']);
  assert.deepEqual(mcp.logs.rows.map(l => [l.host, l.tool, l.format, l.result, l.ms]), [['Claude 터미널', '화면 시안 생성', '랜딩 페이지', '성공', 41200], ['Cursor', '시안 수정', '', '실패', 900]]);
  assert.deepEqual([mcp.logs.title, mcp.logs.empty], ['최근 외부 요청 기록', '아직 외부 도구에서 들어온 디자인 요청이 없습니다.']);
  const noNode = mcpScene(designSnap({ runtime: { nodeFound: false } }));
  assert.equal(noNode.nodeNote, MCP_TEXT.nodeNote);
  assert.deepEqual(noNode.hosts.map(h => h.status), ['connected', 'node_missing', 'node_missing', 'node_missing', 'node_missing'], 'Node가 없으면 새로 연결할 수 없다고 정직하게 말한다');
  assert.ok(noNode.hosts.slice(1).every(h => h.actions.length === 0));
  assert.deepEqual([designRoomOf('design-mcp'), designRoomOf('nope')], ['design-mcp', 'design-studio']);
  assert.deepEqual([failText({ ok: true }), failText({ ok: false, code: 'CANCELLED' }), failText({ ok: false, code: 'VERSION_CONFLICT' }), failText({ ok: false, code: 'X' })], ['', '', CANON_TEXT.conflict, MICRO.failed]);
});

/* ── 3. 4축 이동과 designLast ── */
const ACCOUNT = '20000000-0000-4000-8000-000000000002', OTHER = '30000000-0000-4000-8000-000000000003';
function fakeView() {
  const view = { root: { dataset: {} }, scenes: [], log: [], render(scene) { view.scenes.push(scene); },
    intro: () => Promise.resolve(), hurryIntro() {}, move: () => Promise.resolve(), dive: () => Promise.resolve(), arrive: () => Promise.resolve(),
    getInviteValue: () => '', setInviteValue() {}, isHidden: () => false, prefersReducedMotion: () => false, emitState() {}, dispose() {},
    openPalette() { view.log.push('palette'); return true; }, toggleTheme() { return true; }, openCommunity() { return true; }, closeCommunity() { return false; }, communityOpen: () => false,
    last: () => view.scenes.at(-1) };
  return view;
}
function memoryStorage() { const m = new Map(); return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k) }; }
async function enter(t, options = {}) {
  const view = fakeView();
  const opts = { initialState: { status: 'restoring' }, onSignIn() {}, onSignUp() {}, onCancelSignIn() {}, onRetry() {}, onSwitchAccount() {}, onEnterDefault() {}, onSelectWorkspace() {}, onRetryWorkspace() {},
    onEnter: () => ({ ok: true, action: 'purpose', purposeMode: 'existing' }), onContinuePersonal: () => ({ ok: true, action: 'purpose', purposeMode: 'existing' }),
    onInvite() {}, onCancelInvite() {}, onOpenSpace: dest => ({ ok: true, destination: dest }), onOpenLegacy() {}, onSignOut() {}, ...options };
  const env = { storage: memoryStorage(), setTimeout: fn => setTimeout(fn, 0), clearTimeout: id => clearTimeout(id), setInterval: () => 0, clearInterval: () => {} };
  const face = createOrbFaceController({ view, options: opts, env });
  t.after(() => face.dispose());
  await settle();
  face.setState({ status: 'signed-in', accountKey: ACCOUNT, generation: 1 });
  await settle(24);
  return { face, view, room: () => view.last().room };
}
const subKeys = r => r.subnav?.items.map(i => i.key) || [];

test('4축: every member gets 점검실 | 사무실 | 디자인실 | 커스텀, and 디자인실 opens 디자인 스튜디오 with its five sub tabs', async t => {
  const h = await enter(t);
  let r = h.room();
  assert.deepEqual([r.seg.tabs, r.seg.on, r.prog], [['oneclick', 'office', 'design', 'custom'], 'oneclick', 'oneclick']);
  assert.deepEqual(AXIS_TABS, ['oneclick', 'office', 'design', 'custom']);
  assert.deepEqual(r.design, { open: false, room: 'design-studio', account: ACCOUNT }, '디자인실 장면은 늘 있고 닫혀 있다');
  assert.equal(h.face.handle('seg', 'design'), true);
  await settle();
  r = h.room();
  assert.deepEqual([r.prog, r.seg.on, r.subnav.axis, r.subnav.on, subKeys(r)], ['design-studio', 'design', 'design', 'design-studio', DESIGN_AXIS_PROGS]);
  assert.deepEqual(r.subnav.items.map(i => i.label), ['디자인 스튜디오', '사업계획서 정본', '브랜드 키트', '참고 디자인', '외부 도구 연결']);
  assert.deepEqual(r.design, { open: true, room: 'design-studio', account: ACCOUNT });
  assert.deepEqual(r.designSubnav, r.subnav);
  // 다른 축의 하위 탭 줄은 이 축에서 서지 않는다
  assert.equal(r.officeSubnav.on, null);
  assert.equal(r.checkupSubnav.on, null);
  // 펼침에 디자인실이 서고 지금 자리를 표시한다
  h.face.handle('open-switch');
  await settle();
  const fan = h.view.last().fan.rooms;
  assert.deepEqual(fan.map(x => [x.key, x.label, x.desc, x.current]), [['oneclick', '점검실', '', false], ['office', '사무실', '', false], ['design', '디자인실', '사업계획서 정본과 화면 시안', true], ['custom', '커스텀', '', false]]);
  h.face.handle('close-switch');
});

test('4축: 디자인실 remembers the last room (designLast) across other axes, the fan and the palette, and every way in opens the right room', async t => {
  const h = await enter(t);
  assert.equal(h.face.handle('subnav', 'design-brand'), true, '하위 탭 줄은 디자인실 방도 연다');
  await settle();
  assert.deepEqual([h.room().prog, h.room().seg.on, h.room().subnav.on], ['design-brand', 'design', 'design-brand']);
  assert.equal(h.face.handle('seg', 'office'), true);
  await settle();
  assert.equal(h.room().seg.on, 'office');
  assert.equal(h.room().design.open, false);
  assert.equal(h.room().design.room, 'design-brand', '닫혀도 마지막 방을 기억한다');
  assert.equal(h.face.handle('seg', 'design'), true);
  await settle();
  assert.equal(h.room().prog, 'design-brand', '머리 탭은 마지막 방으로 돌아온다');
  // 펼침의 디자인실(room-go design)도 마지막 방으로 간다
  h.face.handle('seg', 'oneclick'); await settle();
  assert.equal(h.face.handle('room-go', 'design'), true);
  await settle();
  assert.equal(h.room().prog, 'design-brand');
  // 팔레트와 원클릭 허브의 실행: 축 이동, 방 바로 열기
  h.face.handle('seg', 'oneclick'); await settle();
  assert.equal(h.face.handle('oneclick-run', { kind: 'nav', target: 'design' }), true);
  await settle();
  assert.equal(h.room().prog, 'design-brand');
  assert.equal(h.face.handle('oneclick-run', { kind: 'room', key: 'design-canon' }), true);
  await settle();
  assert.deepEqual([h.room().prog, h.room().subnav.on], ['design-canon', 'design-canon']);
  for (const key of DESIGN_AXIS_PROGS) { assert.equal(h.face.handle('room-go', key), true, key); await settle(); assert.equal(h.room().prog, key); }
  // 원클릭 허브에 디자인실 둘이 선다(모든 회원)
  const tools = h.room().oneclick.groups.flatMap(g => g.items.map(i => i.key));
  assert.ok(tools.includes('design-studio') && tools.includes('design-canon'));
  // 사업계획서 방의 「사업계획서 정본 편집」은 room-go design-canon으로 온다
  assert.equal(h.face.handle('room-go', 'bizplan'), true); await settle();
  assert.equal(h.room().prog, 'bizplan');
  assert.equal(h.face.handle('room-go', 'design-canon'), true); await settle();
  assert.deepEqual([h.room().prog, h.room().seg.on], ['design-canon', 'design']);
  // 알 수 없는 방 이름은 열지 않는다
  assert.equal(h.face.handle('subnav', 'design-nope'), false);
});

test('4축: switching accounts or signing out resets designLast to 디자인 스튜디오, and the old account’s room never carries over', async t => {
  const h = await enter(t);
  h.face.handle('room-go', 'design-mcp'); await settle();
  assert.deepEqual([h.room().prog, h.room().design.account], ['design-mcp', ACCOUNT]);
  // 계정을 바꾼다
  h.face.setState({ status: 'signed-in', accountKey: OTHER, generation: 2 });
  await settle(24);
  let r = h.room();
  assert.equal(r.design.account, OTHER, '새 계정의 디자인실 장면이다');
  assert.equal(r.design.room, 'design-studio', '디자인실 안에서 계정이 바뀌면 디자인 스튜디오에서 시작한다');
  h.face.handle('seg', 'oneclick'); await settle();
  h.face.handle('seg', 'design'); await settle();
  assert.equal(h.room().prog, 'design-studio');
  // 다른 방을 보다가 로그아웃하고 다시 들어온다
  h.face.handle('subnav', 'design-refs'); await settle();
  h.face.handle('seg', 'office'); await settle();
  assert.equal(h.room().design.room, 'design-refs');
  h.face.setState({ status: 'signed-out' });
  await settle(24);
  h.face.setState({ status: 'signed-in', accountKey: ACCOUNT, generation: 3 });
  await settle(24);
  r = h.room();
  assert.notEqual(r.seg.on, 'design');
  assert.equal(r.design.room, 'design-studio', '로그아웃하면 마지막 방을 잊는다');
  h.face.handle('seg', 'design'); await settle();
  assert.equal(h.room().prog, 'design-studio');
});

test('4축: the 일감 확인 card covers the design room, and a design room picked in 커스텀 keeps the 커스텀 tab', async t => {
  const store = new Map();
  const prefs = { snapshot: async () => ({ ok: true, preferences: { customMenu: [...(store.get('m') || [])], updatedAt: 1 } }), update: async p => { store.set('m', p.customMenu); return { ok: true, preferences: { customMenu: p.customMenu, updatedAt: Date.now() } }; } };
  const h = await enter(t, { solioPrefs: prefs });
  h.face.handle('room-go', 'design-canon'); await settle();
  h.face.handle('todo-start'); await settle();
  let r = h.room();
  assert.equal(r.design.open, false, '카드가 서면 디자인실 방은 가려진다');
  assert.equal(r.seg.on, 'office');
  // 커스텀 목록에서 디자인실 방을 담아 연다
  h.face.handle('seg', 'custom'); await settle();
  assert.equal(h.face.handle('custom-menu', { act: 'toggle', key: 'design-mcp' }), true);
  await settle();
  assert.ok(h.room().custom.items.some(i => i.key === 'design-mcp' && i.label === '외부 도구 연결' && i.groupLabel === '디자인실'));
  h.face.handle('custom-menu', { act: 'done' }); await settle();
  assert.equal(h.face.handle('custom-menu', { act: 'open', key: 'design-mcp' }), true);
  await settle();
  r = h.room();
  assert.deepEqual([r.prog, r.seg.on, r.design.open, r.design.room, r.subnav.axis, r.subnav.on], ['design-mcp', 'custom', true, 'design-mcp', 'custom', 'design-mcp']);
  // 커스텀에서 본 방은 디자인실 탭의 마지막 방을 바꾸지 않는다
  h.face.handle('seg', 'design'); await settle();
  assert.equal(h.room().prog, 'design-canon', '디자인실 탭은 디자인실에서 마지막으로 연 정본 방으로 돌아간다');
});

/* ── 4. 다섯 방 화면(시험용 작은 DOM) ── */
function bridges({ canon = canonSnap(), design = designSnap() } = {}) {
  const calls = [];
  let cs = canon, ds = design;
  const canonApi = {
    snapshot: async () => { calls.push(['canon.snapshot']); return JSON.parse(JSON.stringify(cs)); },
    save: async input => { calls.push(['canon.save', input]); if (input.expectedVersion !== cs.canon.version) return { ok: false, code: 'VERSION_CONFLICT', canon: cs.canon }; cs = { ...cs, canon: { ...input.canon, version: cs.canon.version + 1 } }; return { ok: true, canon: cs.canon, readiness: cs.readiness, history: cs.history }; },
    importBizplan: async input => { calls.push(['canon.import', input]); return { ok: true, canon: cs.canon, readiness: cs.readiness, importedFields: [], history: cs.history }; },
    guideDraft: async input => { calls.push(['canon.guide', input]); return { ok: true, suggestions: [{ field: 'essence.problem', value: '고르기 어렵습니다 [확인 필요]' }, { field: 'essence.pricing', value: '<b>월</b> 구독' }], questions: ['가격은?'] }; },
    strengthen: async input => { calls.push(['canon.strengthen', input]); return { ok: true, suggestions: { 'audience.customerPain': '좁은 집' }, questions: [], summary: '고객 칸을 보강합니다' }; },
    revert: async input => { calls.push(['canon.revert', input]); return { ok: true, canon: cs.canon, readiness: cs.readiness, history: cs.history }; },
    exportMarkdown: async () => { calls.push(['canon.markdown']); return { ok: true, fileName: 'canon.md' }; },
    sendToBizplan: async input => { calls.push(['canon.bizplan', input]); return { ok: true }; },
    onChanged: () => () => {},
    set: next => { cs = next; },
  };
  const ok = name => async input => { calls.push(['design.' + name, input]); return { ok: true }; };
  const designApi = {
    snapshot: async () => { calls.push(['design.snapshot']); return JSON.parse(JSON.stringify(ds)); },
    generate: async input => { calls.push(['design.generate', input]); ds = withRun(ds); return { ok: true }; },
    selectDraft: ok('selectDraft'), revise: ok('revise'), revert: ok('revert'), exportHtml: ok('exportHtml'),
    exportReact: async input => { calls.push(['design.exportReact', input]); return { ok: true, code: 'export default function A(){}' }; },
    checkSlop: ok('checkSlop'), setPreference: ok('setPreference'), brandGenerate: ok('brandGenerate'), brandConfirm: ok('brandConfirm'), brandImportOffice: ok('brandImportOffice'),
    refsSelect: ok('refsSelect'), refsApplyPreset: ok('refsApplyPreset'), refsAutoPick: ok('refsAutoPick'), refsAdd: ok('refsAdd'), refsRemove: ok('refsRemove'),
    mcpConnect: ok('mcpConnect'), mcpDisconnect: ok('mcpDisconnect'), mcpRotateToken: ok('mcpRotateToken'),
    mcpSkillText: async () => { calls.push(['design.mcpSkillText']); return { ok: true, text: '# skill' }; }, mcpSaveSkill: ok('mcpSaveSkill'),
    onChanged: () => () => {},
    set: next => { ds = next; },
  };
  return { canonApi, designApi, calls };
}
async function mounted(t, opts = {}) {
  const { createMiniWindow } = await import('./fixtures/mini-dom.mjs');
  const { window, document } = createMiniWindow();
  const { mountSolioDesign } = await import('../renderer/solio-design-view.mjs');
  const host = document.createElement('section');
  document.body.append(host);
  const b = bridges(opts);
  const copied = [];
  const navs = [];
  const view = mountSolioDesign(host, { canonApi: b.canonApi, designApi: b.designApi, doc: document, clipboard: { writeText: async s => { copied.push(s); } },
    onNav: k => navs.push(k), onOpenBizplan: () => navs.push('bizplan') });
  t.after(() => view.dispose());
  const q = s => host.querySelector(s), qa = s => [...host.querySelectorAll(s)];
  const click = el => { assert.ok(el, 'button exists'); el.dispatchEvent(new window.MouseEvent('click', { bubbles: true })); };
  const type = (el, value) => { el.value = value; el.dispatchEvent(new window.Event('input', { bubbles: true })); };
  return { host, view, window, document, q, qa, click, type, copied, navs, ...b };
}
const text = el => (el ? el.textContent : '');

test('view 디자인 스튜디오: the band, four format tabs, two switches, one main button, sandboxed previews and every draft action', async t => {
  const m = await mounted(t);
  m.view.show('design-studio');
  await settle();
  assert.equal(text(m.q('.sdz-title')), '사업계획서를 바탕으로 화면 시안을 만듭니다.');
  assert.equal(m.view.title(), m.q('.sdz-title'));
  assert.ok(text(m.q('.sdz-band')).includes('사업계획서 정본 적용 중') && text(m.q('.sdz-band')).includes('완성도 62%'));
  m.click(m.q('[data-act="nav"][data-arg="design-canon"]'));
  assert.deepEqual(m.navs, ['design-canon'], '「정본 다듬기」는 정본 방으로 간다');
  assert.deepEqual(m.qa('[data-act="studio-format"]').map(b => [text(b), b.getAttribute('aria-checked')]), [['랜딩 페이지', 'true'], ['웹 앱과 대시보드', 'false'], ['모바일 화면', 'false'], ['슬라이드', 'false']]);
  assert.deepEqual(m.qa('.sdz-switch').map(b => [b.dataset.arg, b.getAttribute('aria-checked')]), [['slopCheck', 'true'], ['includeImages', 'false']]);
  assert.equal(m.qa('.sdz-main').length, 1, '채운 주 단추는 하나다');
  assert.equal(text(m.q('.sdz-main')), '시안 2개 만들기');
  assert.equal(text(m.q('.sdz-route')), '연결된 구독 도구로 실행합니다.');
  assert.equal(m.q('[data-field="studio-brief"]').getAttribute('placeholder'), STUDIO_TEXT.briefHint);
  // 고르고, 켜고, 적고, 만든다
  m.click(m.q('[data-act="studio-format"][data-arg="mobile"]'));
  m.click(m.q('[data-act="studio-toggle"][data-arg="includeImages"]'));
  m.type(m.q('[data-field="studio-brief"]'), '사전예약 첫 화면');
  m.click(m.q('[data-act="studio-generate"]'));
  await settle();
  assert.deepEqual(m.calls.find(c => c[0] === 'design.generate')[1], { format: 'mobile', brief: '사전예약 첫 화면', useCanon: true, useBrand: true, useRefs: true, slopCheck: true, includeImages: true, provider: 'auto' });
  // 시안 둘은 sandbox="" no-referrer srcdoc 틀에만 선다
  const frames = m.qa('iframe');
  assert.equal(frames.length, 2);
  for (const f of frames) {
    assert.equal(f.getAttribute('sandbox'), '');
    assert.equal(f.getAttribute('referrerpolicy'), 'no-referrer');
    assert.ok(f.getAttribute('srcdoc').startsWith('<!doctype html>'));
    assert.equal(f.getAttribute('src'), null, '주소로 싣지 않는다');
  }
  assert.ok(frames[0].getAttribute('srcdoc').includes('A안'));
  assert.equal(m.qa('.sdz-main').length, 1);
  assert.deepEqual(m.qa('.sdz-badge').map(text), ['품질 점수 86점교차 점검 완료', '품질 점수 71점규칙과 단일 모델 점검']);
  assert.ok(m.qa('.sdz-fine').map(text).includes(IMAGE_FALLBACK.partial));
  assert.deepEqual(m.qa('[data-act="studio-compare"]').map(text), ['나란히', '시안 A 크게', '시안 B 크게']);
  assert.deepEqual(m.qa('[data-act="studio-device"]').map(text), ['데스크톱', '모바일']);
  // 보기 바꾸기는 틀을 다시 세우지 않는다(문서를 다시 읽지 않는다)
  const first = frames[0];
  m.click(m.q('[data-act="studio-compare"][data-arg="b"]'));
  m.click(m.q('[data-act="studio-device"][data-arg="mobile"]'));
  assert.equal(m.q('iframe'), first);
  assert.deepEqual([m.q('.sdz-pv').dataset.compare, m.q('.sdz-pv').dataset.device], ['b', 'mobile']);
  // 시안 카드 단추
  m.click(m.q('[data-act="studio-copy-html"][data-arg="a"]'));
  await settle();
  assert.ok(m.copied[0].includes('A안'), 'HTML 복사는 그 시안의 HTML이다');
  assert.ok(m.qa('.sdz-note').map(text).includes(MICRO.copied));
  m.click(m.q('[data-act="studio-pick"][data-arg="b"]'));
  await settle();
  assert.deepEqual(m.calls.find(c => c[0] === 'design.selectDraft')[1], { runId: 'run1', draftId: 'b' });
  // 고른 시안: 이어 고치기, 되돌리기, 내보내기
  m.designApi.set(withRun(designSnap(), { run: { selectedDraftId: 'b' }, studio: { activeRevision: { id: 'vb2', draftId: 'b', at: 2, html: page('B 둘째') }, revisions: [{ id: 'vb1', draftId: 'b', at: 1 }, { id: 'vb2', draftId: 'b', at: 2 }] } }));
  m.view.refresh();
  await settle();
  assert.ok(m.q('[data-act="studio-save-html"][data-arg="vb2"]') && m.q('[data-act="studio-copy-react"][data-arg="vb2"]'));
  assert.equal(text(m.q('[data-act="studio-revise"]')), '이대로 고치기');
  assert.equal(m.q('[data-field="studio-revise"]').getAttribute('placeholder'), STUDIO_TEXT.reviseHint);
  m.click(m.q('[data-act="studio-revise"]'));
  await settle();
  assert.equal(m.calls.filter(c => c[0] === 'design.revise').length, 0, '빈 지시로는 고치지 않는다');
  m.type(m.q('[data-field="studio-revise"]'), '제목을 줄여 주세요');
  m.click(m.q('[data-act="studio-revise"]'));
  await settle();
  assert.deepEqual(m.calls.find(c => c[0] === 'design.revise')[1], { revisionId: 'vb2', instruction: '제목을 줄여 주세요', slopCheck: true, provider: 'auto' });
  m.click(m.q('[data-act="studio-undo"]'));
  await settle();
  assert.deepEqual(m.calls.find(c => c[0] === 'design.revert')[1], { revisionId: 'vb1' });
  m.click(m.q('[data-act="studio-copy-react"]'));
  await settle();
  assert.deepEqual(m.calls.find(c => c[0] === 'design.exportReact')[1], { revisionId: 'vb2', save: false });
  assert.equal(m.copied.at(-1), 'export default function A(){}');
  m.click(m.q('[data-act="studio-save-html"]'));
  await settle();
  assert.deepEqual(m.calls.find(c => c[0] === 'design.exportHtml')[1], { revisionId: 'vb2' });
});

test('view 디자인 스튜디오: no AI tool means a locked main button and the honest note; BYOK says the budget line', async t => {
  const none = await mounted(t, { design: designSnap({ runtime: { available: false, mode: 'none' }, canonSummary: { ready: false } }) });
  none.view.show('design-studio');
  await settle();
  assert.equal(none.q('.sdz-main').disabled, true);
  assert.equal(text(none.q('.sdz-route')), STUDIO_TEXT.runNone);
  assert.ok(text(none.q('.sdz-band')).includes(STUDIO_TEXT.canonEmpty) && text(none.q('.sdz-band')).includes('정본 작성하기'));
  const byok = await mounted(t, { design: designSnap({ runtime: { available: true, mode: 'byok' } }) });
  byok.view.show('design-studio');
  await settle();
  assert.equal(text(byok.q('.sdz-route')), STUDIO_TEXT.runByok);
});

test('view 사업계획서 정본: the form saves with expectedVersion, AI proposals are previewed then applied, conflicts show the recovery banner, and text stays text', async t => {
  const evil = '<img src=x onerror=alert(1)>';
  const snap = canonSnap({ weakCriteria: [{ label: evil, mark: '✕', why: '<script>x</script>' }] });
  snap.canon.identity.brandName = evil;
  const m = await mounted(t, { canon: snap });
  m.view.show('design-canon');
  await settle();
  assert.equal(text(m.q('.sdz-title')), CANON_TEXT.title);
  assert.ok(text(m.q('.sdz-gauge')).includes('정본 완성도 46%') && text(m.q('.sdz-gauge')).includes('채우면 좋아지는 항목 3개'));
  assert.deepEqual(m.qa('.sdz-tools button').map(text), ['심사한 계획서에서 가져오기', '기존 입력은 유지하고 빈 칸만 채우기', '모든 칸 덮어쓰기', '빈 항목 초안 채우기', '부족한 항목 AI로 보강하기',
    '이 정본으로 다시 심사하기', '이전 판으로 되돌리기', '마크다운으로 저장', '정본 저장']);
  assert.equal(m.qa('.sdz-main').length, 1);
  assert.equal(m.q('.sdz-main').disabled, true, '고친 것이 없으면 저장이 잠겨 있다');
  assert.deepEqual(m.qa('.sdz-sec .sdz-h2').map(text), ['사업 정체성', '사업 본질과 경쟁력', '목표 고객과 전환', '디자인과 브랜드 취향']);
  // 글은 글로만 들어간다(XSS 없음)
  assert.equal(m.host.querySelectorAll('img').length + m.host.querySelectorAll('script').length, 0);
  assert.equal(m.q('[data-k="canon:brandName"]').value, evil);
  assert.ok(text(m.q('.sdz-weak')).includes(evil));
  assert.ok(m.q('[data-k="canon:problem"]').parentNode.querySelector('.sdz-label.missing'), '채울 항목은 표시한다');
  // 적으면 저장이 풀리고, 저장은 읽은 판 번호를 함께 보낸다
  m.type(m.q('[data-k="canon:problem"]'), '그릇 고르기가 어렵습니다');
  assert.equal(m.q('.sdz-main').disabled, false);
  m.click(m.q('[data-act="canon-stage"][data-arg="growth"]'));
  m.click(m.q('[data-act="canon-save"]'));
  await settle();
  const save = m.calls.find(c => c[0] === 'canon.save')[1];
  assert.deepEqual([save.expectedVersion, save.canon.essence.problem, save.canon.identity.stage], [3, '그릇 고르기가 어렵습니다', 'growth']);
  assert.ok(m.qa('.sdz-note').map(text).includes(CANON_TEXT.saved));
  // 빈 항목 초안: 미리 보고 고른 것만 초안에 넣는다(정본 저장 전까지 저장하지 않는다)
  m.click(m.q('[data-act="canon-guide"]'));
  await settle();
  const guideCall = m.calls.find(c => c[0] === 'canon.guide')[1];
  assert.equal(guideCall.expectedVersion, 4);
  assert.equal(guideCall.draft.essence.problem, '그릇 고르기가 어렵습니다');
  assert.equal(text(m.q('.sdz-proposal .sdz-h2')), MICRO.proposal);
  assert.ok(text(m.q('.sdz-proposal')).includes(CANON_TEXT.noInvent));
  assert.ok(text(m.q('.sdz-proposal')).includes('<b>월</b> 구독'), 'AI 글도 글로만 보인다');
  assert.equal(m.host.querySelectorAll('.sdz-proposal b').length, 0);
  m.click(m.q('[data-act="canon-prop-toggle"][data-arg="pricing"]'));
  m.click(m.q('[data-act="canon-prop-apply"]'));
  await settle();
  assert.equal(m.q('[data-k="canon:problem"]').value, '고르기 어렵습니다 [확인 필요]');
  assert.equal(m.q('[data-k="canon:pricing"]').value, '', '끈 제안은 들어가지 않는다');
  assert.equal(m.calls.filter(c => c[0] === 'canon.save').length, 1, '제안을 넣어도 바로 저장하지 않는다');
  // 보강: 고른 섹션(미저장 초안이 있으면 먼저 저장하고 새 판 번호로 보강한다)
  const sel = m.q('[data-field="canon-section"]');
  sel.value = 'audience'; sel.dispatchEvent(new m.window.Event('change', { bubbles: true }));
  m.click(m.q('[data-act="canon-strengthen"]'));
  await settle();
  assert.equal(m.calls.filter(c => c[0] === 'canon.save').length, 2, '보강 전 미저장 초안을 자동 저장한다');
  assert.deepEqual(m.calls.find(c => c[0] === 'canon.strengthen')[1], { section: 'audience', expectedVersion: 5 });
  assert.ok(text(m.q('.sdz-proposal')).includes('고객 칸을 보강합니다'));
  m.click(m.q('[data-act="canon-prop-close"]'));
  await settle();
  assert.equal(m.q('.sdz-proposal'), null);
  // 다른 창이 먼저 고쳤다: 버전 충돌 배너와 최신 불러오기
  m.type(m.q('[data-k="canon:problem"]'), '충돌 직전 고침');
  m.canonApi.set({ ...canonSnap(), canon: { ...canonSnap().canon, version: 9 } });
  m.click(m.q('[data-act="canon-save"]'));
  await settle();
  assert.equal(text(m.q('.sdz-alert p')), CANON_TEXT.conflict);
  assert.equal(m.q('.sdz-alert').getAttribute('role'), 'alert');
  m.click(m.q('[data-act="canon-reload"]'));
  await settle();
  assert.equal(m.q('.sdz-alert'), null);
  assert.equal(m.q('[data-k="canon:problem"]').value, '', '최신 정본으로 바뀐다');
  // 가져오기: 고른 병합 방식과 판 번호
  m.click(m.q('[data-act="canon-mode"][data-arg="overwrite"]'));
  m.click(m.q('[data-act="canon-import"]'));
  await settle();
  assert.deepEqual(m.calls.find(c => c[0] === 'canon.import')[1], { mode: 'overwrite', expectedVersion: 9 });
  // 이전 판, 마크다운, 다시 심사
  m.click(m.q('[data-act="canon-history"]'));
  await settle();
  m.click(m.q('[data-act="canon-revert"][data-arg="h2"]'));
  await settle();
  assert.deepEqual(m.calls.find(c => c[0] === 'canon.revert')[1], { historyId: 'h2', expectedVersion: 9 });
  m.click(m.q('[data-act="canon-markdown"]'));
  await settle();
  assert.ok(m.calls.some(c => c[0] === 'canon.markdown'));
  m.click(m.q('[data-act="canon-rejudge"]'));
  await settle();
  assert.ok(m.calls.some(c => c[0] === 'canon.bizplan'));
  assert.equal(m.navs.at(-1), 'bizplan', '다시 심사는 사업계획서 방을 연다');
});

test('view 브랜드 키트, 참고 디자인, 외부 도구 연결: fixed titles, one main button, grades, counts, host states and the log table', async t => {
  const m = await mounted(t);
  m.view.show('design-brand');
  await settle();
  assert.equal(text(m.q('.sdz-title')), BRAND_TEXT.title);
  assert.equal(m.qa('.sdz-option').length, 3);
  assert.ok(m.qa('.sdz-main').length <= 1);
  m.click(m.q('[data-act="brand-pick"][data-arg="A"]'));
  assert.equal(m.q('[data-act="brand-pick"][data-arg="A"]').getAttribute('aria-checked'), 'true');
  assert.ok(text(m.q('.sdz-option.on .sdz-grade')).startsWith('대비 AAA'));
  assert.equal(m.qa('.sdz-main').length, 1);
  assert.equal(text(m.q('.sdz-main')), '이 브랜드로 확정하기');
  m.type(m.q('[data-field="brand-slogan"]'), '새 슬로건');
  m.click(m.q('[data-act="brand-confirm"]'));
  await settle();
  assert.deepEqual(m.calls.find(c => c[0] === 'design.brandConfirm')[1].custom.tagline, '새 슬로건');
  m.click(m.q('[data-act="brand-import"]'));
  await settle();
  m.click(m.q('[data-act="brand-generate"]'));
  await settle();
  assert.ok(m.calls.some(c => c[0] === 'design.brandImportOffice') && m.calls.some(c => c[0] === 'design.brandGenerate'));

  m.view.show('design-refs');
  await settle();
  assert.equal(text(m.q('.sdz-title')), REFS_TEXT.title);
  assert.equal(text(m.q('.sdz-count')), '1 / 4');
  assert.deepEqual(m.qa('.sdz-sec .sdz-h2').map(text), ['정본 맞춤 추천', '기본 디자인 꾸러미', '수집한 최신 트렌드', '직접 넣은 참고 주소']);
  assert.ok(text(m.host).includes(REFS_TEXT.trendsEmpty));
  assert.equal(m.qa('.sdz-main').length, 1);
  m.click(m.q('[data-act="refs-auto"]'));
  await settle();
  m.click(m.q('[data-act="refs-toggle"][data-arg="r1"]'));
  await settle();
  m.click(m.q('[data-act="refs-preset"][data-arg="pack-calm"]'));
  await settle();
  assert.deepEqual(m.calls.find(c => c[0] === 'design.refsSelect')[1], { ids: [] });
  assert.deepEqual(m.calls.find(c => c[0] === 'design.refsApplyPreset')[1], { packId: 'pack-calm' });
  assert.ok(m.calls.some(c => c[0] === 'design.refsAutoPick'));
  const add = m.q('[data-act="refs-add"]');
  assert.equal(add.disabled, true, '주소가 없으면 넣을 수 없다');
  m.type(m.q('[data-field="refs-url"]'), 'http://plain.example');
  assert.equal(m.q('[data-act="refs-add"]').disabled, true, 'HTTPS만 받는다');
  m.type(m.q('[data-field="refs-url"]'), 'https://good.example/a');
  m.type(m.q('[data-field="refs-label"]'), '좋은 예');
  m.click(m.q('[data-act="refs-add"]'));
  await settle();
  assert.deepEqual(m.calls.find(c => c[0] === 'design.refsAdd')[1], { url: 'https://good.example/a', label: '좋은 예' });
  m.click(m.q('[data-act="refs-remove"][data-arg="o1"]'));
  await settle();
  assert.deepEqual(m.calls.find(c => c[0] === 'design.refsRemove')[1], { id: 'o1' });

  m.view.show('design-mcp');
  await settle();
  assert.deepEqual([text(m.q('.sdz-title')), text(m.q('.sdz-sub'))], [MCP_TEXT.title, MCP_TEXT.sub]);
  assert.deepEqual(m.qa('.sdz-host-row').map(r => [text(r.querySelector('b')), text(r.querySelector('.sdz-state'))]), [['Claude 터미널', '연결됨'], ['Claude 데스크톱', '연결 안 됨'], ['Codex', '연결 안 됨'], ['Cursor', '연결 안 됨'], ['Gemini 터미널', '연결 안 됨']]);
  assert.equal(m.qa('.sdz-main').length, 0);
  m.click(m.q('[data-act="mcp-connect"][data-arg="codex"]'));
  await settle();
  m.click(m.q('[data-act="mcp-disconnect"][data-arg="claude_cli"]'));
  await settle();
  m.click(m.q('[data-act="mcp-rotate"][data-arg="claude_cli"]'));
  await settle();
  m.click(m.q('[data-act="mcp-images"]'));
  await settle();
  m.click(m.q('[data-act="mcp-skill-save"]'));
  await settle();
  m.click(m.q('[data-act="mcp-skill-copy"]'));
  await settle();
  for (const [name, arg] of [['mcpConnect', { hostId: 'codex' }], ['mcpDisconnect', { hostId: 'claude_cli' }], ['mcpRotateToken', { hostId: 'claude_cli' }], ['setPreference', { allowMcpImages: true }]]) assert.deepEqual(m.calls.find(c => c[0] === 'design.' + name)?.[1], arg, name);
  assert.ok(m.calls.some(c => c[0] === 'design.mcpSaveSkill'));
  assert.equal(m.copied.at(-1), '# skill');
  assert.deepEqual(m.qa('.sdz-table th').map(text), ['시각', '도구', '요청', '포맷', '결과', '걸린 시간']);
  assert.equal(m.qa('.sdz-table tbody tr').length, 2);
  assert.ok(text(m.host).includes('외부 요청에서도 맞춤 이미지 생성 허용') && text(m.host).includes(MCP_TEXT.allowImagesDesc));
  // 모든 방의 화면 글에 금지 글이 없다
  for (const room of DESIGN_ROOMS) { m.view.show(room); await settle(); const words = text(m.host) + m.qa('[aria-label],[placeholder]').map(n => (n.getAttribute('aria-label') || '') + (n.getAttribute('placeholder') || '')).join(''); assert.ok(!BANNED.test(words), room); }
});

test('view: no bridge means an honest notice, dispose stops late answers, and Node missing shows the save-the-skill note', async t => {
  const { createMiniWindow } = await import('./fixtures/mini-dom.mjs');
  const { document } = createMiniWindow();
  const { mountSolioDesign } = await import('../renderer/solio-design-view.mjs');
  const host = document.createElement('section');
  document.body.append(host);
  const v = mountSolioDesign(host, { canonApi: null, designApi: null, doc: document });
  v.show('design-canon');
  await settle();
  assert.ok(host.textContent.includes(MICRO.unavailable));
  v.dispose();
  assert.equal(host.childNodes.length, 0);
  const m = await mounted(t, { design: designSnap({ runtime: { nodeFound: false } }) });
  m.view.show('design-mcp');
  await settle();
  assert.ok(text(m.host).includes(MCP_TEXT.nodeNote));
  assert.equal(m.qa('[data-act="mcp-connect"]').length, 0);
  assert.ok(text(m.host).includes('Node 설치 필요'));
});

/* ── 5. 사업계획서 방의 연결 단추와 화면 배선 ── */
test('the 사업계획서 room shows 파일 심사 and 사업계획서 정본 편집, and the editor button calls onOpenCanon', async () => {
  const { createMiniWindow } = await import('./fixtures/mini-dom.mjs');
  const { window, document } = createMiniWindow();
  const { renderSolioBizplan, mountSolioBizplan } = await import('../renderer/solio-bizplan-view.mjs');
  const parts = renderSolioBizplan(document, { kind: 'loading' }, { canon: true });
  const top = parts[0];
  assert.deepEqual([...top.querySelectorAll('.sbz-way')].map(n => n.textContent), ['파일 심사', '사업계획서 정본 편집']);
  assert.equal(top.querySelector('.sbz-way.on').getAttribute('aria-current'), 'page');
  assert.equal(renderSolioBizplan(document, { kind: 'loading' }, {})[0].querySelector('.sbz-ways'), null, '정본 길이 없는 화면에는 서지 않는다');
  const host = document.createElement('div');
  document.body.append(host);
  let opened = 0;
  const api = { snapshot: async () => ({ ok: true, consent: null, free: { limit: 3, used: 0, left: 3 }, ready: true, busy: null, view: null }), act: async () => ({ ok: true }), onChanged: () => () => {} };
  const biz = mountSolioBizplan(host, { api, mentorApi: null, onOpenCanon: () => { opened += 1; }, doc: document });
  biz.open();
  await settle();
  host.querySelector('[data-act="open-canon"]').dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
  assert.equal(opened, 1);
  biz.dispose();
});

test('wiring: the head groove has 디자인실 third, the room mounts the design view, the sheet is linked, and the lobby covers the design rooms in light only', () => {
  const view = read('../renderer/orb-face-view.mjs');
  assert.match(view, /data-orb-arg="office">사무실<i class="seg-dot"[^]*?<\/button><button type="button" role="tab" aria-selected="false" tabindex="-1" data-orb-act="seg" data-orb-arg="design">디자인실<\/button><button[^>]*data-orb-arg="custom">커스텀<\/button>/);
  assert.match(view, /<section class="room room-design" data-room="solio-design" aria-label="디자인실" hidden><\/section>/);
  assert.match(view, /mountSolioDesign\(dsEl, \{ doc, canonApi: desktopBridge\('solioCanon'\), designApi: desktopBridge\('solioDesign'\)/);
  assert.match(view, /onOpenCanon: \(\) => onAction\('room-go', 'design-canon'\)/);
  assert.ok(view.includes("nav.axis === 'design' ? '디자인실의 방'"));
  const html = read('../renderer/index.html');
  assert.ok(html.indexOf('./solio-design.css') > html.indexOf('./solio-custom-menu.css'), '디자인실 시트는 커스텀 시트 뒤에 싣는다');
  const css = read('../renderer/solio-design.css');
  for (const rule of css.split('}').map(r => r.trim()).filter(r => r && !r.startsWith('@') && !r.startsWith('/*') && r.includes('{'))) {
    const sel = rule.slice(0, rule.indexOf('{')).replace(/\/\*[^]*?\*\//g, '').trim();
    if (!sel || /^(from|to|\d+%)/.test(sel)) continue;
    for (const one of sel.split(',')) assert.ok(/#portal-entry|#sbz-stage/.test(one), 'scoped: ' + one.trim());
  }
  assert.match(css, /\.orb-stage\[data-lobby="oneclick"\] \.room-design\{--sdz-ink:#111113/, '라이트 토큰');
  assert.match(css, /\.room-design\{--sdz-ink:#F3F1EC/, '다크(기본) 토큰');
  assert.doesNotMatch(css, /box-shadow:[^;]*0 0 \d{2,}px/, '번지는 글로우가 없다');
  assert.doesNotMatch(css, /text-decoration:\s*underline|<mark|background:\s*yellow/i, '밑줄과 형광펜 강조가 없다');
});

/* ── 6. 카본 1차 검수(B1~B7, C1~C7) 회귀 시험 ── */
test('model regressions (B1~B7): visualKeywords full list, nested suggestions, fallback brand IDs, null/empty numerics, single-draft compare, flat revision slopScore, Korean MCP tools', () => {
  // B1: visualKeywords는 30자에서 자르지 않고 10개 낱말 전체를 유지, 중첩 섹션 객체의 { value, why }도 추출
  const kws = ['따뜻한 도자기', '자연광 테이블', '미니멀 여백', '수공예 질감', '저채도 흙빛'];
  const b1a = normalizeSuggestions([{ field: 'taste.visualKeywords', value: kws }]);
  assert.equal(b1a.length, 1);
  assert.equal(b1a[0].value, kws.join(', '), '시각 낱말 전체 목록이 30자에서 잘리지 않는다');
  const b1b = normalizeSuggestions({ essence: { problem: { value: '취향 맞는 그릇이 없다', why: '근거 · 보강' } }, taste: { visualKeywords: { text: kws.join(', '), why: '색감' } } });
  assert.deepEqual(b1b.map(r => [r.key, r.value, r.why]), [
    ['problem', '취향 맞는 그릇이 없다', '근거 보강'],
    ['visualKeywords', kws.join(', '), '색감'],
  ]);

  // B2: id와 optionId 없는 브랜드 시안도 폴백 ID('A'~'C')로 선택 및 확정 가능
  const noIdSnap = designSnap({ brand: { kit: null, latestRun: { readId: 'b2', options: [
    { name: '첫째', palette: [{ role: 'ink', hex: '#111111' }, { role: 'bg', hex: '#FFFFFF' }], slogan: '첫 슬로건', tone: '차분' },
    { name: '둘째', palette: [{ role: 'ink', hex: '#222222' }, { role: 'bg', hex: '#F5F5F5' }], slogan: '둘 슬로건', tone: '단정' },
  ] }, hasOfficeBrand: false, running: false, lastError: null } });
  const b2 = brandScene(noIdSnap, { option: 'B' });
  assert.equal(b2.options[1].on, true);
  assert.equal(b2.confirm.disabled, false);

  // B3: 슬로건/말투 비움('')은 유지하고, 고치지 않은 필드는 custom에 넣지 않는다
  const b3Scene = brandScene(designSnap(), { option: 'A', edits: { slogan: '' } });
  assert.deepEqual(brandConfirmRequest(b3Scene, { option: 'A', edits: { slogan: '' } }), { readId: 'b1', optionId: 'A', custom: { tagline: '' } });

  // B4: null / '' / 0 같은 원시값이 Number()로 0이 되어 폴백을 깨뜨리지 않는다
  const b4Opt = brandOption({ palette: [{ role: 'ink', hex: '#000000' }, { role: 'bg', hex: '#FFFFFF' }], contrastRatio: null });
  assert.equal(b4Opt.ratio, 21);
  assert.equal(b4Opt.grade.key, 'AAA');
  const b4OptZero = brandOption({ palette: [{ role: 'ink', hex: '#000000' }, { role: 'bg', hex: '#FFFFFF' }], contrastRatio: '' });
  assert.equal(b4OptZero.ratio, 21);
  const b4Refs = refsScene(designSnap({ refs: { presets: [], own: [], trends: [], recommended: [
    { id: 'r-null', label: '점수 없음', score: null }, { id: 'r-empty', label: '빈 점수', score: '' }, { id: 'r-ok', label: '점수 있음', score: 82 },
  ], selected: [] } }));
  assert.deepEqual(b4Refs.sections[0].items.map(i => i.score), [null, null, 82]);
  const b4Mcp = mcpScene(designSnap({ mcp: { hosts: [], recentLogs: [
    { at: 1, hostId: 'codex', tool: 'get_design_context', ok: true, ms: null },
    { at: 2, hostId: 'codex', tool: 'check_design_slop', ok: true, ms: '' },
    { at: 3, hostId: 'codex', tool: 'list_recent_designs', ok: true, ms: 0 },
  ] } }));
  assert.deepEqual(b4Mcp.logs.rows.map(r => r.ms), [null, null, 0]);

  // B5: 시안이 1개뿐이고 compare === 'b'이면 compareOn과 단추 활성 상태 모두 'a'로 맞춘다
  const singleSnap = designSnap({ studio: { activeRun: { id: 'run-one', drafts: [{ id: 'a', html: page('하나') }] } } });
  const b5 = studioScene(singleSnap, { compare: 'b' });
  assert.equal(b5.compareOn, 'a');
  assert.deepEqual(b5.compare.map(c => [c.key, c.on]), [['side', false], ['a', true]]);

  // B6: activeRevision에 평면 slopScore만 있어도 수정판 점수를 우선 반영한다
  const flatRevSnap = withRun(designSnap(), { run: { selectedDraftId: 'a' }, studio: { activeRevision: { id: 'va2', draftId: 'a', html: page('A 고침'), slopScore: 93, judge: 'cross' } } });
  const b6 = studioDrafts(flatRevSnap.studio);
  assert.deepEqual([b6[0].badge.score, b6[0].badge.mode], [93, '교차 점검 완료']);

  // B7: 5개 MCP 도구 식별자가 모두 한국어 표시 이름으로 변환되고 금지 글자가 없다
  const b7 = mcpScene(designSnap({ mcp: { hosts: [], recentLogs: [
    { at: 1, hostId: 'codex', tool: 'get_design_context', ok: true, ms: 10 },
    { at: 2, hostId: 'codex', tool: 'generate_design', ok: true, ms: 10 },
    { at: 3, hostId: 'codex', tool: 'revise_design', ok: true, ms: 10 },
    { at: 4, hostId: 'codex', tool: 'check_design_slop', ok: true, ms: 10 },
    { at: 5, hostId: 'codex', tool: 'list_recent_designs', ok: true, ms: 10 },
    { at: 6, hostId: 'codex', tool: 'custom · tool', ok: true, ms: 10 },
  ] } }));
  assert.deepEqual(b7.logs.rows.map(r => r.tool), [
    '사업 정본과 브랜드 읽기', '화면 시안 생성', '시안 수정', 'AI 티 점검', '최근 시안 목록 조회', 'custom tool',
  ]);
  for (const row of b7.logs.rows) assert.ok(!BANNED.test(row.tool), row.tool);
});

test('view regressions (C1~C7): radiogroup keyboard nav, unsaved canon draft actions, auth/member reset, queued reload, canon blur paint, brandUi reset, accessible labels', async t => {
  // C1: radiogroup 방향키(ArrowRight/ArrowLeft/Home/End) 이동과 선택 및 dispose 해제
  const m1 = await mounted(t);
  m1.view.show('design-studio');
  await settle();
  const fmt0 = m1.q('[data-act="studio-format"][data-arg="landing"]');
  fmt0.focus();
  const evRight = new m1.window.KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true });
  fmt0.dispatchEvent(evRight);
  assert.equal(evRight.defaultPrevented, true);
  assert.equal(m1.q('[data-act="studio-format"][data-arg="webapp"]').getAttribute('aria-checked'), 'true');
  assert.equal(m1.document.activeElement, m1.q('[data-act="studio-format"][data-arg="webapp"]'));
  m1.document.activeElement.dispatchEvent(new m1.window.KeyboardEvent('keydown', { key: 'End', bubbles: true, cancelable: true }));
  assert.equal(m1.q('[data-act="studio-format"][data-arg="slides"]').getAttribute('aria-checked'), 'true');
  m1.document.activeElement.dispatchEvent(new m1.window.KeyboardEvent('keydown', { key: 'Home', bubbles: true, cancelable: true }));
  assert.equal(m1.q('[data-act="studio-format"][data-arg="landing"]').getAttribute('aria-checked'), 'true');
  m1.document.activeElement.dispatchEvent(new m1.window.KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true, cancelable: true }));
  assert.equal(m1.q('[data-act="studio-format"][data-arg="slides"]').getAttribute('aria-checked'), 'true');
  // 브랜드 시안 radiogroup도 방향키 지원
  m1.view.show('design-brand');
  await settle();
  const optA = m1.q('[data-act="brand-pick"][data-arg="A"]');
  optA.focus();
  optA.dispatchEvent(new m1.window.KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true }));
  assert.equal(m1.q('[data-act="brand-pick"][data-arg="B"]').getAttribute('aria-checked'), 'true');

  // C2 + C5: 미저장 초안으로 guideDraft는 저장 없이 draft 전달, strengthen/markdown은 먼저 자동 저장, onChange(blur) 시 완성도·누락 즉시 갱신
  const m2 = await mounted(t);
  m2.view.show('design-canon');
  await settle();
  const probInput = m2.q('[data-k="canon:problem"]');
  assert.ok(probInput.parentNode.querySelector('.sdz-label.missing'), '입력 전 누락 표시');
  m2.type(probInput, '생활 도자기 고르기가 너무 어렵습니다');
  probInput.dispatchEvent(new m2.window.Event('change', { bubbles: true }));
  assert.equal(m2.q('[data-k="canon:problem"]').parentNode.querySelector('.sdz-label.missing'), null, 'C5: 포커스 이동 시 누락 표시가 즉시 갱신된다');
  // guideDraft는 저장하지 않고 방금 적은 draft를 그대로 넘긴다
  m2.click(m2.q('[data-act="canon-guide"]'));
  await settle();
  assert.equal(m2.calls.filter(c => c[0] === 'canon.save').length, 0, 'C2: guideDraft는 저장하지 않는다');
  assert.equal(m2.calls.find(c => c[0] === 'canon.guide')[1].draft.essence.problem, '생활 도자기 고르기가 너무 어렵습니다');
  // exportMarkdown은 미저장 변경이 있으면 먼저 저장하고 실행한다
  m2.click(m2.q('[data-act="canon-markdown"]'));
  await settle();
  assert.equal(m2.calls.filter(c => c[0] === 'canon.save').length, 1, 'C2: 마크다운 저장 전 자동 저장');
  assert.equal(m2.calls.filter(c => c[0] === 'canon.markdown').length, 1);
  // 저장 실패(버전 충돌)면 strengthen을 중단한다
  m2.type(m2.q('[data-k="canon:solution"]'), '맞춤 큐레이션 구독');
  m2.canonApi.set({ ...canonSnap(), canon: { ...canonSnap().canon, version: 99 } });
  m2.click(m2.q('[data-act="canon-strengthen"]'));
  await settle();
  assert.equal(m2.calls.filter(c => c[0] === 'canon.strengthen').length, 0, '저장 실패 시 보강을 중단한다');
  assert.equal(text(m2.q('.sdz-alert p')), CANON_TEXT.conflict);

  // C3: 인증 실패 또는 회원 전환 시 이전 회원의 스냅샷과 미저장 초안을 즉시 초기화
  const m3 = await mounted(t, { canon: canonSnap({ accountKey: 'member-A' }), design: designSnap({ accountKey: 'member-A' }) });
  m3.view.show('design-canon');
  await settle();
  m3.type(m3.q('[data-k="canon:brandName"]'), '회원A 미저장 비밀');
  // 회원 B 스냅샷 도착 -> 회원 A의 미저장 draft가 덮어씌우지 않고 회원 B 정본으로 교체된다
  const memberBCanon = canonSnap({ accountKey: 'member-B' });
  memberBCanon.canon.identity.brandName = '회원B 정본';
  m3.canonApi.set(memberBCanon);
  m3.designApi.set(designSnap({ accountKey: 'member-B' }));
  m3.view.refresh();
  await settle();
  assert.equal(m3.q('[data-k="canon:brandName"]').value, '회원B 정본', 'C3: 회원 전환 시 이전 회원의 미저장 draft를 폐기한다');
  // 로그아웃/권한 오류 응답 -> 기존 스냅샷 즉시 비우고 빈 양식 대신 정직한 읽기 실패 안내를 보인다(F5)
  m3.canonApi.set({ ok: false, code: 'SIGN_IN_REQUIRED' });
  m3.designApi.set({ ok: false, code: 'UNAUTHENTICATED' });
  m3.view.refresh();
  await settle();
  assert.equal(m3.q('[data-k="canon:brandName"]'), null, 'C3 · F5: 인증 해제 시 이전 회원 양식이 남지 않고 읽기 실패 안내로 바뀐다');
  assert.ok(m3.q('[data-act="retry-canon"]'));

  // C4: loading 중 onChanged가 도착하면 끝난 직후 최신 스냅샷을 한 번 더 읽는다
  const { createMiniWindow } = await import('./fixtures/mini-dom.mjs');
  const { document: d4 } = createMiniWindow();
  const { mountSolioDesign } = await import('../renderer/solio-design-view.mjs');
  const host4 = d4.createElement('section');
  d4.body.append(host4);
  let resolveFirst, emitDesignChanged = null, snapCount = 0;
  const firstPromise = new Promise(r => { resolveFirst = r; });
  const c4DesignApi = {
    snapshot: async () => {
      snapCount += 1;
      if (snapCount === 1) return firstPromise;
      return designSnap({ canonSummary: { ready: true, brandName: '최신 판', completeness: 88, version: 5 } });
    },
    onChanged: cb => { emitDesignChanged = cb; return () => {}; },
  };
  const v4 = mountSolioDesign(host4, { canonApi: null, designApi: c4DesignApi, doc: d4 });
  t.after(() => v4.dispose());
  v4.show('design-studio');
  await tick();
  assert.equal(snapCount, 1);
  // 첫 요청이 끝내기 전에 변경 알림이 여러 번 도착해도 대기 표시 후 1회 재조회한다
  emitDesignChanged();
  emitDesignChanged();
  resolveFirst(designSnap({ canonSummary: { ready: true, brandName: '옛 판', completeness: 20, version: 1 } }));
  await settle(20);
  assert.equal(snapCount, 2, 'C4: loading 중 들어온 변경 알림을 버리지 않고 1회 재조회한다');
  assert.ok(host4.textContent.includes('완성도 88%'));

  // C6: brand-generate / brand-import 성공 시 이전 brandUi 편집 초기화
  const m6 = await mounted(t);
  m6.view.show('design-brand');
  await settle();
  m6.click(m6.q('[data-act="brand-pick"][data-arg="A"]'));
  m6.type(m6.q('[data-field="brand-slogan"]'), '버려질 임시 슬로건');
  m6.click(m6.q('[data-act="brand-generate"]'));
  await settle();
  assert.equal(m6.q('[data-field="brand-slogan"]'), null, 'C6: 브랜드 시안 재생성 후 이전 선택과 편집 상태가 초기화된다');
  m6.click(m6.q('[data-act="brand-pick"][data-arg="A"]'));
  assert.equal(m6.q('[data-field="brand-slogan"]').value, '매일 쓰는 그릇을 천천히');
  m6.type(m6.q('[data-field="brand-slogan"]'), '가져오기 전 임시 슬로건');
  m6.click(m6.q('[data-act="brand-import"]'));
  await settle();
  assert.equal(m6.q('[data-field="brand-slogan"]'), null, 'C6: 사무실 브랜드 가져오기 후 이전 선택과 편집 상태가 초기화된다');

  // C7: 호스트 단추와 참고 삭제 단추의 대상 구분 aria-label
  m6.view.show('design-refs');
  await settle();
  assert.equal(m6.q('[data-act="refs-remove"][data-arg="o1"]').getAttribute('aria-label'), '예시 빼기');
  m6.view.show('design-mcp');
  await settle();
  assert.equal(m6.q('[data-act="mcp-connect"][data-arg="codex"]').getAttribute('aria-label'), 'Codex 연결하기');
  assert.equal(m6.q('[data-act="mcp-disconnect"][data-arg="claude_cli"]').getAttribute('aria-label'), 'Claude 터미널 연결 해제');
  assert.equal(m6.q('[data-act="mcp-rotate"][data-arg="claude_cli"]').getAttribute('aria-label'), 'Claude 터미널 토큰 재발급');
});

test('Fable 5.2 UI regressions (CB3~CB8, CC2~CC9, CD1~CD4, GB11): bridgeState error, non-retryable failText, in-place blur without swallowing click, roomBusy double-click guard, Korean duration, hidden stale reload, guided sourceKind', async t => {
  // CB3: loading=false이고 snap 없으면 'error'
  assert.deepEqual([bridgeState({ api: null }), bridgeState({ api: {}, snap: null, loading: true }), bridgeState({ api: {}, snap: null, loading: false })], ['unavailable', 'loading', 'error']);
  // CB4: 재시도해도 안 풀리는 오류 코드 안내
  assert.ok(failText({ ok: false, code: 'SECRET_DETECTED' }).includes('민감한 정보'));
  assert.ok(failText({ ok: false, code: 'daily_budget' }).includes('예산'));
  // CB5: previousRevision은 최신순 배열과 다른 runId에도 정확히 직전 판을 찾는다
  const descPrev = previousRevision({
    activeRun: { id: 'run2' },
    activeRevision: { id: 'v2', runId: 'run2', draftId: 'a', at: 200 },
    revisions: [{ id: 'v2', runId: 'run2', draftId: 'a', at: 200 }, { id: 'v1', runId: 'run2', draftId: 'a', at: 100 }, { id: 'old', runId: 'run1', draftId: 'a', at: 150 }],
  });
  assert.equal(descPrev?.id, 'v1');
  // CB8: brandConfirmRequest가 text/fg/base/글자/바탕 역할 이름도 대응한다
  const roleSnap = designSnap({ brand: { kit: null, latestRun: { readId: 'b3', options: [
    { id: 'A', name: '역할', palette: [{ role: '글자', hex: '#111111' }, { role: '바탕', hex: '#FFFFFF' }] },
  ] }, hasOfficeBrand: false, running: false, lastError: null } });
  const roleReq = brandConfirmRequest(brandScene(roleSnap, { option: 'A', edits: { colors: { 0: '#222222' } } }), { option: 'A', edits: { colors: { 0: '#222222' } } });
  assert.deepEqual(roleReq.custom.palette, { ink: '#222222', surface: '#FFFFFF' });

  // CC2: 브랜드 색 칸 change가 방 전체를 replaceChildren하지 않아 확정 단추 DOM 노드가 그대로 유지되고 첫 클릭이 바로 먹는다
  const m = await mounted(t);
  m.view.show('design-brand');
  await settle();
  m.click(m.q('[data-act="brand-pick"][data-arg="B"]'));
  const confirmBtnBefore = m.q('[data-act="brand-confirm"]');
  const color0 = m.q('[data-k="brand-color:0"]');
  m.type(color0, '#000000');
  color0.dispatchEvent(new m.window.Event('change', { bubbles: true }));
  assert.equal(m.q('[data-act="brand-confirm"]'), confirmBtnBefore, 'CC2: brand-color change 뒤에도 확정 단추 노드가 교체되지 않는다');
  assert.ok(text(m.q('.sdz-option.on .sdz-grade')).includes('대비'), 'CC2: 제자리에서 대비 등급이 갱신된다');
  // 정본 칸 change 역시 저장 단추 DOM 노드를 유지한 채 누락 표시와 게이지만 제자리에서 갱신한다
  m.view.show('design-canon');
  await settle();
  const saveBtnBefore = m.q('[data-act="canon-save"]');
  const prob = m.q('[data-k="canon:problem"]');
  m.type(prob, '그릇을 고르기 어렵습니다');
  prob.dispatchEvent(new m.window.Event('change', { bubbles: true }));
  assert.equal(m.q('[data-act="canon-save"]'), saveBtnBefore, 'CC2: canon change 뒤에도 저장 단추 노드가 교체되지 않는다');
  assert.equal(prob.parentNode.querySelector('.sdz-label.missing'), null);
  // GB11: AI 제안 적용 뒤 저장하면 sourceKind: 'guided'가 전달된다
  m.click(m.q('[data-act="canon-guide"]'));
  await settle();
  m.click(m.q('[data-act="canon-prop-apply"]'));
  m.click(m.q('[data-act="canon-save"]'));
  await settle();
  assert.equal(m.calls.filter(c => c[0] === 'canon.save').at(-1)[1].sourceKind, 'guided');

  // CC6: MCP 요청 기록 걸린 시간이 영문 ms 없이 한국어 초 단위로 표시된다
  m.view.show('design-mcp');
  await settle();
  const durCells = m.qa('.sdz-table tbody tr').map(tr => text(tr.lastElementChild));
  assert.deepEqual(durCells, ['41초', '0.9초']);
  assert.ok(durCells.every(s => !/ms/i.test(s)));

  // CC4: designAct 실행 중 중복 클릭을 막는다
  let releaseGen, genCalls = 0;
  const { createMiniWindow } = await import('./fixtures/mini-dom.mjs');
  const { window: w4, document: d4 } = createMiniWindow();
  const { mountSolioDesign } = await import('../renderer/solio-design-view.mjs');
  const h4 = d4.createElement('section'); d4.body.append(h4);
  let emitDesign = null, snapReads = 0;
  const api4 = {
    snapshot: async () => { snapReads += 1; return designSnap(); },
    generate: async () => { genCalls += 1; await new Promise(r => { releaseGen = r; }); return { ok: true }; },
    onChanged: cb => { emitDesign = cb; return () => {}; },
  };
  const v4 = mountSolioDesign(h4, { canonApi: null, designApi: api4, doc: d4 });
  t.after(() => v4.dispose());
  v4.show('design-studio');
  await settle();
  const genBtn = h4.querySelector('[data-act="studio-generate"]');
  genBtn.dispatchEvent(new w4.MouseEvent('click', { bubbles: true }));
  assert.equal(h4.querySelector('[data-act="studio-generate"]').disabled, true, 'CC4: 실행 즉시 주 단추가 잠긴다');
  h4.querySelector('[data-act="studio-generate"]').dispatchEvent(new w4.MouseEvent('click', { bubbles: true }));
  assert.equal(genCalls, 1, 'CC4: 실행 중 중복 클릭은 한 번만 전달된다');
  releaseGen();
  await settle();

  // CC7: 숨겨진 동안 onChanged가 오면 다음 show에서 다시 읽는다
  const beforeReads = snapReads;
  v4.hide();
  emitDesign();
  assert.equal(snapReads, beforeReads, '숨겨진 동안은 즉시 읽지 않는다');
  v4.show('design-studio');
  await settle();
  assert.equal(snapReads, beforeReads + 1, 'CC7: 숨겨진 동안 변경 알림이 있었으면 다시 열 때 최신 판을 읽는다');
});

test('Fable final regressions (F1~F8): real backend slop judge shape, studio busyKind revise/other labels, ABOUT_EMPTY + brand canon band, sdz-room-refs non-collision, backend error codes & snapshot error UI, preset aria-pressed, 6-digit hex expansion & limits', async t => {
  // F1: 본체 실제 꼴({ score, judge: { ok, crossVendor } | null }) 정확 판정
  assert.deepEqual(slopBadge({ slop: { score: 88, judge: { ok: true, crossVendor: true, provider: 'codex' } } }), { score: 88, text: '품질 점수 88점', cross: true, mode: '교차 점검 완료' });
  assert.deepEqual(slopBadge({ slop: { score: 82, judge: { ok: true, crossVendor: false, provider: 'claude' } } }), { score: 82, text: '품질 점수 82점', cross: false, mode: '규칙과 단일 모델 점검' });
  assert.deepEqual(slopBadge({ slop: { score: 75, judge: null, badge: null } }), { score: 75, text: '품질 점수 75점', cross: false, mode: '' }, 'AI 티 점검 꺼짐/심판 없음이면 모델 점검 문구를 달지 않는다');
  assert.deepEqual(slopBadge({ slop: { score: 74, judge: { ok: false, crossVendor: false } } }), { score: 74, text: '품질 점수 74점', cross: false, mode: '' });

  // F2: studioBusyKind로 revise/other 실행 중 주 단추가 '시안 2개 만드는 중'으로 바뀌지 않고, revise는 '고치는 중'이 된다
  const revSc = studioScene(withRun(designSnap(), { run: { selectedDraftId: 'a' } }), { busy: true, busyKind: 'revise' });
  assert.deepEqual([revSc.main.label, revSc.main.disabled, revSc.revise.label, revSc.revise.disabled], ['시안 2개 만들기', true, '고치는 중', true]);
  const otherSc = studioScene(withRun(designSnap(), { run: { selectedDraftId: 'a' } }), { busy: true, busyKind: 'other' });
  assert.deepEqual([otherSc.main.label, otherSc.revise.label], ['시안 2개 만들기', '이대로 고치기']);

  // F3: ABOUT_EMPTY 안내 문구 + 정본이 비어 있으면 브랜드 키트 방에 정본 띠와 '정본 작성하기' 단추가 선다
  assert.ok(failText({ ok: false, code: 'ABOUT_EMPTY' }).includes('사업계획서 정본'));
  const mEmpty = await mounted(t, { design: designSnap({ canonSummary: { ready: false, completeness: 0 }, brand: { kit: null, latestRun: null, suggested: { work: '', target: '' }, hasOfficeBrand: false } }) });
  mEmpty.view.show('design-brand');
  await settle();
  assert.ok(text(mEmpty.q('.sdz-band')).includes(STUDIO_TEXT.canonEmpty));
  mEmpty.click(mEmpty.q('.sdz-band [data-act="nav"][data-arg="design-canon"]'));
  assert.deepEqual(mEmpty.navs, ['design-canon']);

  // F4 + F6: 참고 디자인 방 뿌리 클래스가 목록 클래스(sdz-refs)와 겹치지 않고, 기본 꾸러미도 aria-pressed를 가진다
  mEmpty.view.show('design-refs');
  await settle();
  assert.equal(mEmpty.host.firstChild.classList.contains('sdz-refs'), false, 'F4: 뿌리 요소에 목록 클래스 sdz-refs가 붙지 않는다');
  assert.ok(mEmpty.host.firstChild.classList.contains('sdz-room-refs'));
  assert.equal(mEmpty.q('[data-act="refs-preset"]').getAttribute('aria-pressed'), 'false', 'F6: 꾸러미 줄에도 aria-pressed가 달린다');

  // F5: 본체 실패 코드(DAY_LIMIT, WINDOW_LIMIT, BUSY, STORAGE_LIMIT, DUPLICATE, URL_HTTPS) + 스튜디오 VERSION_CONFLICT 분리
  assert.ok(failText({ ok: false, code: 'DAY_LIMIT' }).includes('40건'));
  assert.ok(failText({ ok: false, code: 'WINDOW_LIMIT' }).includes('10건'));
  assert.ok(failText({ ok: false, code: 'BUSY' }).includes('만들고 있습니다'));
  assert.ok(failText({ ok: false, code: 'STORAGE_LIMIT' }).includes('40MB'));
  assert.ok(failText({ ok: false, code: 'DUPLICATE' }).includes('이미 등록된'));
  assert.notEqual(failText({ ok: false, code: 'VERSION_CONFLICT' }, { context: 'design' }), CANON_TEXT.conflict);

  // F7: 3자리 HEX는 6자리 대문자로 확장, 말투는 한 줄 200자, 슬로건은 100자
  const hexSc = brandScene(designSnap(), { option: 'B', edits: { colors: { 0: '#abc', 1: '#fff' }, slogan: '가'.repeat(120), tone: '첫 줄\n둘째 줄' } });
  const hexReq = brandConfirmRequest(hexSc, { option: 'B', edits: { colors: { 0: '#abc', 1: '#fff' }, slogan: '가'.repeat(120), tone: '첫 줄\n둘째 줄' } });
  assert.deepEqual(hexReq.custom.palette, { ink: '#AABBCC', surface: '#FFFFFF' });
  assert.equal(hexReq.custom.tagline.length, 100);
  assert.equal(hexReq.custom.voice, '첫 줄 둘째 줄');

  // r5 GA1: 정본 편집을 시작한 로그인 세대 도장(editStamp)이 새 스냅샷 도착 뒤에도 유지되어 저장에 전달된다
  let stampCur = 'a'.repeat(32);
  const mStamp = await mounted(t, { canon: { ...canonSnap(), sessionStamp: stampCur } });
  mStamp.view.show('design-canon');
  await settle();
  mStamp.type(mStamp.q('[data-k="canon:brandName"]'), '수정된 달빛');
  stampCur = 'b'.repeat(32);
  mStamp.canonApi.snapshot = async () => ({ ...canonSnap(), sessionStamp: stampCur });
  mStamp.view.show('design-canon');
  await settle();
  mStamp.click(mStamp.q('[data-act="canon-save"]'));
  await settle();
  const savedCall = mStamp.calls.find(c => c[0] === 'canon.save');
  assert.equal(savedCall?.[1]?.sessionStamp, 'a'.repeat(32), 'r5 GA1: 편집 시작 세대 도장을 그대로 전달');
  // r6 GA2: 디자인실 변경 요청과 sendToBizplan도 스냅샷의 sessionStamp를 함께 전달한다
  const mDstamp = await mounted(t, { canon: { ...canonSnap(), sessionStamp: 'c'.repeat(32) }, design: { ...designSnap(), sessionStamp: 'd'.repeat(32) } });
  mDstamp.view.show('design-studio');
  await settle();
  mDstamp.click(mDstamp.q('[data-act="studio-generate"]'));
  await settle();
  assert.equal(mDstamp.calls.find(c => c[0] === 'design.generate')?.[1]?.sessionStamp, 'd'.repeat(32));
  mDstamp.view.show('design-canon');
  await settle();
  mDstamp.click(mDstamp.q('[data-act="canon-rejudge"]'));
  await settle();
  assert.equal(mDstamp.calls.find(c => c[0] === 'canon.bizplan')?.[1]?.sessionStamp, 'c'.repeat(32));
});
