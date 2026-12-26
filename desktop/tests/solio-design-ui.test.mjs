// 솔리오 「디자인실」(2026-12-08, docs/디자인/솔리오_디자인실_사업계획서정본_20261208/설계.md)의 화면 시험.
// 순수 모델(renderer/solio-design-model.mjs), 4축 이동(점검실 | 사무실 | 디자인실 | 커스텀)과 designLast 기억,
// 다섯 방 화면(renderer/solio-design-view.mjs)의 그리기와 본체 부르기, 확정 문구표 대조, 금지 글(가운뎃점, 줄표, 옛 도구 이름) 0건을 본다.
// 자료는 모두 합성이다. 본체(desktop/src)는 부르지 않는다
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from './fixtures/orb-face-source.mjs';
import {
  DESIGN_ROOMS, DESIGN_ROOM_LABEL, DESIGN_FAN_DESC, STUDIO_TEXT, STUDIO_FORMATS, IMAGE_FALLBACK, CANON_TEXT, CANON_STAGES, CANON_SECTIONS, BRAND_TEXT, REFS_TEXT, MCP_TEXT, MCP_HOSTS, BIZPLAN_LINK_TEXT, MICRO,
  cleanUi, runtimeNote, canonBand, slopBadge, imageNotice, studioDrafts, previousRevision, studioScene, generateRequest,
  emptyCanon, normalizeCanon, setCanonField, canonFieldValue, canonDirty, keywordList, missingKeys, readinessView, weakList, normalizeSuggestions, normalizeQuestions, applySuggestions, canonScene, historyRows,
  contrastRatio, contrastGrade, brandOption, brandScene, brandConfirmRequest, refsScene, toggleRef, refUrlOk, hostStatus, mcpScene, designRoomOf, bridgeState, failText, allDesignStrings,
  PACK_TEXT, PACK_UI, PACK_FIELDS, packScene, packUpdateRequest, packUrlOk, FAIL_TEXT, PACK_MICRO,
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
  assert.equal(CANON_TEXT.pct(46), '정보 완성도 46%');
  assert.equal(CANON_TEXT.missing(6), '채우면 좋아지는 항목 6개');
  assert.equal(REFS_TEXT.count(2, 4), '2 / 4');
  // 핵심 줄은 글자 그대로
  assert.equal(STUDIO_TEXT.runByok, '로컬 구독 도구가 없어 등록된 본인 API 키로 실행합니다. 설정한 예산 한도 안에서 사용됩니다.');
  assert.equal(STUDIO_TEXT.runNone, '시안을 만들 AI 도구가 연결되어 있지 않습니다. 구독 방에서 도구를 로그인하거나 본인 API 키를 등록해 주세요.');
  assert.equal(CANON_TEXT.conflict, '다른 화면에서 내 가게 정보를 먼저 고쳤습니다. 최신 내용을 불러온 뒤 다시 저장해 주세요.');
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
  assert.deepEqual([BIZPLAN_LINK_TEXT.canon, BIZPLAN_LINK_TEXT.review], ['내 가게 정보 고치기', '파일 심사']);
  assert.deepEqual(DESIGN_ROOMS.map(k => DESIGN_ROOM_LABEL[k]), DESIGN_AXIS_PROGS.map(k => SUBNAV_LABEL[k]), '모델과 허브가 같은 방 이름을 쓴다');
  assert.equal(DESIGN_FAN_DESC, '내 가게 정보와 브랜드');
  // 열리는 방의 글에는 옛 이름이 남지 않는다(2026-12-15 한 목록 설계 4-2절). 디자인 스튜디오와 브랜드 팩은 화면에서 열리지 않아 그대로 둔다
  const shown = [];
  const walk = v => { if (typeof v === 'string') shown.push(v); else if (typeof v === 'function') shown.push(v(1, 1)); else if (v && typeof v === 'object') Object.values(v).forEach(walk); };
  [CANON_TEXT, CANON_SECTIONS, BRAND_TEXT, REFS_TEXT, MCP_TEXT, BIZPLAN_LINK_TEXT, MICRO, FAIL_TEXT, STUDIO_TEXT.canonOn, STUDIO_TEXT.canonTune, STUDIO_TEXT.canonEmpty, STUDIO_TEXT.canonWrite].forEach(walk);
  assert.ok(shown.length > 60, `글 ${shown.length}개`);
  assert.deepEqual(shown.filter(s => /정본|내 AI 세팅|디자인실|사업계획서 방/.test(s)), [], '열리는 방에 옛 이름이 남아 있다');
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
  assert.deepEqual(canonBand({ ready: true, completeness: 62, brandName: '달빛 · 공방' }), { ready: true, label: '내 가게 정보 적용 중', pct: 62, pctText: '완성도 62%', action: '내 가게 정보 고치기', brandName: '달빛 공방' });
  assert.deepEqual([canonBand(null).ready, canonBand(null).label, canonBand(null).action], [false, STUDIO_TEXT.canonEmpty, '내 가게 정보 채우기']);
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
  assert.deepEqual(readinessView(canonSnap().readiness), { score: 46, pctText: '정보 완성도 46%', missing: ['problem', 'customerPain'], missingCount: 3, missingText: '채우면 좋아지는 항목 3개' });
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
  assert.deepEqual([clean.readiness.pctText, clean.readiness.missingText], ['정보 완성도 46%', '채우면 좋아지는 항목 3개']);
  const a = clean.actions;
  assert.deepEqual([a.importPlan.label, a.guide.label, a.strengthen.label, a.rejudge.label, a.revert.label, a.markdown.label, a.save.label],
    ['심사한 계획서에서 가져오기', '빈 항목 초안 채우기', '부족한 항목 AI로 보강하기', '이 내용으로 AI 심사 다시 받기', '이전 판으로 되돌리기', '마크다운으로 저장', '저장하기']);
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
  assert.deepEqual([sc.generate.main, sc.confirm.main, sc.confirm.disabled, sc.importOffice.label], [false, true, false, 'AI 직원의 브랜드 가져오기'], '시안이 있으면 확정이 주 단추다');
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
  assert.equal(kit.kit.note, '확정한 브랜드 키트가 외부 도구 연결에 자동으로 반영됩니다.');

  const refs = refsScene(designSnap());
  assert.deepEqual([refs.title, refs.count.text, refs.autoPick.label, refs.autoPick.main], [REFS_TEXT.title, '1 / 4', '내 가게에 맞는 참고 자동으로 고르기', true]);
  assert.deepEqual(refs.sections.map(s => [s.title, s.items.length]), [['내 가게에 맞는 추천', 1], ['기본 디자인 꾸러미', 1], ['수집한 최신 트렌드', 0]]);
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

test('내 가게(한 목록 설계 4-2절 판 2): the head tab, the fan and the old 디자인실 tab open the 내 가게 page, and a room opened there stands under 「‹ 내 가게」', async t => {
  const h = await enter(t);
  let r = h.room();
  assert.deepEqual([r.seg, r.prog, r.place, r.subnav, r.shop], [null, 'oneclick', { place: 'oneclick', room: null }, null, null], '오늘에는 머리 아래 줄도 내 가게 판도 없다');
  assert.deepEqual(r.places.map(p => [p.key, p.label, p.current]), [['oneclick', '오늘', true], ['more', '사무실', false], ['setup', '내 가게', false]], '머리의 탭은 셋이다');
  assert.deepEqual(r.design, { open: false, room: 'design-canon', account: ACCOUNT }, '내 가게 방의 장면은 늘 있고 닫혀 있다');
  // 옛 머리 탭(seg design)으로 와도 내 가게의 첫 화면(요약 한 장)이다
  assert.equal(h.face.handle('seg', 'design'), true);
  await settle();
  r = h.room();
  assert.deepEqual([r.prog, r.place, r.subnav, r.design.open], ['shop', { place: 'setup', room: null }, null, false]);
  assert.ok(r.shop && typeof r.shop === 'object', '내 가게 판의 장면');
  assert.deepEqual(r.places.filter(p => p.current).map(p => p.key), ['setup']);
  // 머리의 탭은 초점을 판의 머리로 옮긴다
  h.face.handle('place', 'oneclick'); await settle();
  assert.equal(h.face.handle('place', 'setup'), true); await settle();
  assert.deepEqual([h.room().prog, h.view.last().focus], ['shop', 'shop']);
  // 판에서 방을 열면 머리 아래 한 줄이 「‹ 내 가게 | 브랜드 키트」다
  assert.equal(h.face.handle('shop', 'room:design-brand'), true);
  await settle();
  r = h.room();
  assert.deepEqual([r.prog, r.place, r.subnav, r.design, r.shop], ['design-brand', { place: 'setup', room: 'design-brand' }, { back: { key: 'setup', label: '내 가게' }, here: '브랜드 키트' }, { open: true, room: 'design-brand', account: ACCOUNT }, null]);
  // 「‹ 내 가게」로 돌아오면 초점이 눌렀던 단추로 간다
  assert.equal(h.face.handle('subnav', 'setup'), true);
  await settle();
  assert.deepEqual([h.room().prog, h.room().design.open, h.view.last().focus], ['shop', false, 'shop-arg:room:design-brand']);
  // 다른 길로 연 내 가게 안의 방에서 돌아오면 옛 단추가 아니라 판의 머리로 초점이 간다(카본 판 2 B2)
  assert.equal(h.face.handle('place', 'oneclick'), true); await settle();
  assert.equal(h.face.handle('room-go', 'bizplan'), true); await settle();
  assert.equal(h.face.handle('subnav', 'setup'), true); await settle();
  assert.deepEqual([h.room().prog, h.view.last().focus], ['shop', 'shop']);
  // 판에서 연 방이라도 한 번 돌아온 뒤 다른 자리를 거쳐 같은 방을 다시 열고 돌아오면 판의 머리다(GPT 판 2 GB1)
  assert.equal(h.face.handle('shop', 'room:design-brand'), true); await settle();
  assert.equal(h.face.handle('subnav', 'setup'), true); await settle();
  assert.equal(h.view.last().focus, 'shop-arg:room:design-brand');
  assert.equal(h.face.handle('place', 'oneclick'), true); await settle();
  assert.equal(h.face.handle('room-go', 'design-brand'), true); await settle();
  assert.equal(h.face.handle('subnav', 'setup'), true); await settle();
  assert.deepEqual([h.room().prog, h.view.last().focus], ['shop', 'shop']);
  // 펼침에도 같은 세 자리가 서고 지금 자리를 표시한다
  h.face.handle('open-switch');
  await settle();
  assert.deepEqual(h.view.last().fan.rooms.map(x => [x.key, x.go, x.label, x.current]), [['oneclick', 'oneclick', '오늘', false], ['more', 'more', '사무실', false], ['setup', 'setup', '내 가게', true]]);
  h.face.handle('close-switch');
  await settle();
  // 머리의 「오늘」은 오늘로 돌아간다
  assert.equal(h.face.handle('place', 'oneclick'), true);
  await settle();
  r = h.room();
  assert.deepEqual([r.prog, r.design.open, r.subnav, r.place.place, r.shop], ['oneclick', false, null, 'oneclick', null]);
});

test('내 가게(판 2): room keys, the old 디자인실 keys and Ctrl K open that room under 「‹ 내 가게」, the dropped rooms land on 내 가게 정보, and the head tab always opens the page', async t => {
  const h = await enter(t);
  for (const key of ['design-canon', 'design-brand', 'design-refs', 'design-mcp']) {
    assert.equal(h.face.handle('room-go', key), true, key); await settle();
    assert.deepEqual([h.room().prog, h.room().place, h.room().subnav?.back], [key, { place: 'setup', room: key }, { key: 'setup', label: '내 가게' }], key);
  }
  // 메뉴에서 뺀 디자인 스튜디오와 브랜드 팩의 열쇠로 오면 내 가게 정보다
  for (const key of ['design-studio', 'design-pack']) {
    assert.equal(h.face.handle('room-go', key), true, key); await settle();
    assert.deepEqual([h.room().prog, h.room().design.room], ['design-canon', 'design-canon'], key);
  }
  // 머리의 탭, 옛 열쇠(setup, design), 찾기의 자리 이동은 마지막으로 본 방이 아니라 내 가게 판을 연다
  for (const go of [['room-go', 'design'], ['room-go', 'setup'], ['place', 'setup'], ['oneclick-run', { kind: 'nav', target: 'design' }]]) {
    h.face.handle('room-go', 'design-brand'); await settle();
    h.face.handle('place', 'oneclick'); await settle();
    assert.equal(h.face.handle(...go), true, JSON.stringify(go));
    await settle();
    assert.deepEqual([h.room().prog, h.room().place], ['shop', { place: 'setup', room: null }], JSON.stringify(go));
  }
  // 찾기의 방 바로 열기
  assert.equal(h.face.handle('oneclick-run', { kind: 'room', key: 'design-refs' }), true); await settle();
  assert.equal(h.room().prog, 'design-refs');
  // AI 심사는 내 가게의 방이다
  assert.equal(h.face.handle('room-go', 'bizplan'), true); await settle();
  assert.deepEqual([h.room().prog, h.room().place, h.room().subnav?.back, h.room().subnav?.here], ['bizplan', { place: 'setup', room: 'bizplan' }, { key: 'setup', label: '내 가게' }, 'AI 심사']);
  // 판의 줄: 심사 열기, 모은 자료, 정본의 한 칸. 돌아오면 누른 줄에 초점이 간다
  h.face.handle('place', 'setup'); await settle();
  assert.equal(h.face.handle('shop', 'review'), true); await settle();
  assert.equal(h.room().prog, 'bizplan');
  assert.equal(h.face.handle('subnav', 'setup'), true); await settle();
  assert.deepEqual([h.room().prog, h.view.last().focus], ['shop', 'shop-arg:review']);
  assert.equal(h.face.handle('shop', 'collect'), true); await settle();
  assert.deepEqual([h.room().prog, h.room().design.room], ['design-canon', 'design-canon']);
  h.face.handle('subnav', 'setup'); await settle();
  assert.equal(h.face.handle('shop', 'field:identity.oneLiner'), true); await settle();
  assert.equal(h.room().prog, 'design-canon');
  h.face.handle('subnav', 'setup'); await settle();
  assert.equal(h.view.last().focus, 'shop-arg:field:identity.oneLiner');
  // 판이 서 있지 않으면 듣지 않고, 모르는 방과 모르는 글도 듣지 않는다
  h.face.handle('place', 'oneclick'); await settle();
  assert.equal(h.face.handle('shop', 'room:design-brand'), false, '판이 서 있지 않다');
  h.face.handle('place', 'setup'); await settle();
  for (const bad of ['room:design-nope', 'room:pc', 'room:', 'nope', '', 7, null]) assert.equal(h.face.handle('shop', bad), false, String(bad));
  assert.equal(h.room().prog, 'shop');
  assert.equal(h.face.handle('subnav', 'design-nope'), false);
});

test('내 가게(판 2): switching accounts or signing out forgets the pressed row and the room, and the old account’s room never carries over', async t => {
  const h = await enter(t);
  h.face.handle('place', 'setup'); await settle();
  h.face.handle('shop', 'room:design-mcp'); await settle();
  assert.deepEqual([h.room().prog, h.room().design.account], ['design-mcp', ACCOUNT]);
  // 계정을 바꾼다
  h.face.setState({ status: 'signed-in', accountKey: OTHER, generation: 2 });
  await settle(24);
  let r = h.room();
  assert.equal(r.design.account, OTHER, '새 계정의 내 가게 장면이다');
  assert.equal(r.design.room, 'design-canon', '계정이 바뀌면 내 가게 정보에서 시작한다');
  h.face.handle('place', 'oneclick'); await settle();
  h.face.handle('place', 'setup'); await settle();
  assert.deepEqual([h.room().prog, h.view.last().focus], ['shop', 'shop'], '앞 계정이 누른 단추로 초점을 옮기지 않는다');
  // 다른 방을 보다가 로그아웃하고 다시 들어온다
  h.face.handle('shop', 'room:design-refs'); await settle();
  h.face.setState({ status: 'signed-out' });
  await settle(24);
  h.face.setState({ status: 'signed-in', accountKey: ACCOUNT, generation: 3 });
  await settle(24);
  r = h.room();
  assert.notEqual(r.place.place, 'setup');
  assert.equal(r.design.room, 'design-canon', '로그아웃하면 마지막 방을 잊는다');
  h.face.handle('room-go', 'design'); await settle();
  assert.deepEqual([h.room().prog, h.view.last().focus], ['shop', 'shop']);
});

test('내 가게(판 2): the first-time guide opens over 오늘, not over the setup room, and 「‹ 오늘」 folds it', async t => {
  const h = await enter(t);
  h.face.handle('room-go', 'design-brand'); await settle();
  h.face.handle('todo-start'); await settle();
  let r = h.room();
  assert.equal(r.design.open, false, '안내가 서면 내 가게 방은 닫힌다');
  assert.deepEqual([r.prog, r.place], ['oneclick', { place: 'oneclick', room: 'todo' }], '안내 뒤에는 오늘이 있다');
  assert.deepEqual(r.subnav, { back: { key: 'oneclick', label: '오늘' }, here: '처음 안내' });
  assert.equal(h.face.handle('subnav', 'oneclick'), true);
  await settle();
  r = h.room();
  assert.deepEqual([r.prog, r.place, r.subnav], ['oneclick', { place: 'oneclick', room: null }, null], '「‹ 오늘」이 안내를 접는다');
  h.face.handle('room-go', 'design'); await settle();
  assert.deepEqual([h.room().prog, !!h.room().shop], ['shop', true], '내 가게는 늘 판에서 시작한다');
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
    packGenerate: ok('packGenerate'), packUpdate: ok('packUpdate'), packExport: ok('packExport'),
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
  assert.ok(text(m.q('.sdz-band')).includes('내 가게 정보 적용 중') && text(m.q('.sdz-band')).includes('완성도 62%'));
  m.click(m.q('[data-act="nav"][data-arg="design-canon"]'));
  assert.deepEqual(m.navs, ['design-canon'], '「내 가게 정보 고치기」는 그 방으로 간다');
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
  assert.ok(text(none.q('.sdz-band')).includes(STUDIO_TEXT.canonEmpty) && text(none.q('.sdz-band')).includes('내 가게 정보 채우기'));
  const byok = await mounted(t, { design: designSnap({ runtime: { available: true, mode: 'byok' } }) });
  byok.view.show('design-studio');
  await settle();
  assert.equal(text(byok.q('.sdz-route')), STUDIO_TEXT.runByok);
});

test('view 내 가게 정보: the form saves with expectedVersion, AI proposals are previewed then applied, conflicts show the recovery banner, and text stays text', async t => {
  const evil = '<img src=x onerror=alert(1)>';
  const snap = canonSnap({ weakCriteria: [{ label: evil, mark: '✕', why: '<script>x</script>' }] });
  snap.canon.identity.brandName = evil;
  const m = await mounted(t, { canon: snap });
  m.view.show('design-canon');
  await settle();
  assert.equal(text(m.q('.sdz-title')), CANON_TEXT.title);
  assert.ok(text(m.q('.sdz-gauge')).includes('정보 완성도 46%') && text(m.q('.sdz-gauge')).includes('채우면 좋아지는 항목 3개'));
  assert.deepEqual(m.qa('.sdz-tools button').map(text), ['심사한 계획서에서 가져오기', '기존 입력은 유지하고 빈 칸만 채우기', '모든 칸 덮어쓰기', '빈 항목 초안 채우기', '부족한 항목 AI로 보강하기',
    '이 내용으로 AI 심사 다시 받기', '이전 판으로 되돌리기', '마크다운으로 저장', '저장하기']);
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
  // 빈 항목 초안: 미리 보고 고른 것만 초안에 넣는다(저장하기 전까지 저장하지 않는다)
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
  assert.deepEqual(m.qa('.sdz-sec .sdz-h2').map(text), ['내 가게에 맞는 추천', '기본 디자인 꾸러미', '수집한 최신 트렌드', '직접 넣은 참고 주소']);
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

/* ── 5. AI 심사 방의 연결 단추와 화면 배선 ── */
test('the AI 심사 room shows 파일 심사 and 내 가게 정보 고치기, and the editor button calls onOpenCanon', async () => {
  const { createMiniWindow } = await import('./fixtures/mini-dom.mjs');
  const { window, document } = createMiniWindow();
  const { renderSolioBizplan, mountSolioBizplan } = await import('../renderer/solio-bizplan-view.mjs');
  const parts = renderSolioBizplan(document, { kind: 'loading' }, { canon: true });
  const top = parts[0];
  assert.deepEqual([...top.querySelectorAll('.sbz-way')].map(n => n.textContent), ['파일 심사', '내 가게 정보 고치기']);
  assert.equal(top.querySelector('.sbz-brand-t').textContent, 'AI 심사');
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

test('wiring: the head shows the three places, the room mounts the design view as 내 가게, the sheets are linked in order, and the lobby covers the setup rooms in light only', () => {
  const view = read('../renderer/orb-face-view.mjs');
  assert.match(view, /<nav class="places" aria-label="솔리오의 자리" data-places-nav hidden><\/nav>/);
  assert.doesNotMatch(view, /data-more-btn|class="more-btn"|id="orb-more"/, '옛 더 보기 단추와 시트는 없다. 더 보기는 머리의 탭이 여는 자리다');
  assert.match(view, /<section class="room room-more" data-room="solio-more"/);
  assert.match(view, /<section class="room room-design" data-room="solio-design" aria-label="내 가게" hidden><\/section>/);
  assert.match(view, /mountSolioDesign\(dsEl, \{ doc, canonApi: desktopBridge\('solioCanon'\), designApi: desktopBridge\('solioDesign'\)/);
  assert.match(view, /onOpenCanon: \(\) => onAction\('room-go', 'design-canon'\)/);
  assert.ok(view.includes("button('subnav-back', '', { 'data-orb-act': 'subnav', 'data-orb-arg': nav.back.key })"), '안쪽 방의 줄은 연 곳(오늘이나 더 보기)으로 돌아가는 단추부터 선다');
  const places = read('../renderer/solio-places.css');
  assert.match(places, /\.orb-stage\[data-places\] \.palette-btn,[^{]*\.orb-stage\[data-places\] \.here \.seg\{display:none!important\}/, '옛 찾기와 축 넷은 자리 셋에서 서지 않는다');
  assert.ok(!places.includes('todo-bar'), '「다음 일」 줄은 한 목록 판 2에서 걷었다');
  const html = read('../renderer/index.html');
  assert.ok(html.indexOf('./solio-design.css') > html.indexOf('./solio-custom-menu.css'), '디자인 시트는 커스텀 시트 뒤에 싣는다');
  assert.ok(!html.includes('./solio-today-oneclick.css'), '옛 오늘 시트는 걷었다(한 목록 판 2)');
  assert.ok(html.indexOf('./solio-today-list.css') > html.indexOf('./solio-oneclick-hub.css') && html.indexOf('./solio-places.css') > html.indexOf('./solio-today-list.css'), '한 목록과 자리 셋의 시트는 원클릭 시트 뒤에 차례로 싣는다');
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
    '내 가게 정보와 브랜드 읽기', '화면 시안 생성', '시안 수정', 'AI 티 점검', '최근 시안 목록 조회', 'custom tool',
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

  // F3: ABOUT_EMPTY 안내 문구 + 정보가 비어 있으면 브랜드 키트 방에 그 띠와 '내 가게 정보 채우기' 단추가 선다
  assert.ok(failText({ ok: false, code: 'ABOUT_EMPTY' }).includes('내 가게 정보'));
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

/* ── 브랜드 팩(6번째 방, 2026-12-08) ── */
const STAMP = 'c'.repeat(32);
function packFixture(over = {}) {
  const cats = ['detail', 'season', 'sns'];
  const catLabel = { detail: '상세페이지', season: '시즌 화보', sns: 'SNS 썸네일' };
  const items = Array.from({ length: 30 }, (_, i) => {
    const no = String(i + 1).padStart(2, '0'), cat = cats[Math.floor(i / 10)];
    return { no, cat, catLabel: catLabel[cat], title: `프리셋 ${no}`, ratio: '4:5', light: '창가 자연광', framing: '85mm 정면', scene: '장면', prompt: `PROMPT ${no} · 달빛`, negative: '흐린 초점' };
  });
  const hook = (key, type) => ({ key, type, beats: [{ t: '0~1초', label: '시선 멈춤', text: `${key} 첫 장면` }, { t: '1~3초', label: '전개', text: `${key} 전개` }],
    caption: `${key} 자막`, narration: `${key} 내레이션`, camera: `${key} 카메라`, script: `SCRIPT ${key}` });
  const track = (key, title, seconds, kind) => ({ key, title, seconds, usage: `${key} 활용`, design: `${key} 설계`, instruments: '마림바', prompt: `PROMPT ${key}`, preview: { kind, notes: [261.63, 329.63, 392], beatMs: 556 } });
  return {
    saved: true, brandName: '달빛 공방', polished: { hooks: false, sound: false, ambassador: false },
    inputs: {
      presets: { subjectName: '달이', loraTrigger: 'DALI_V1', loraWeight: '0.80', studioUrl: '' },
      hooks: { productFocus: '손잡이 머그', campaignGoal: '첫 달 구독', aspect: '9:16' },
      certificate: { brandName: '달빛 공방', modelName: '달이', exclusiveId: 'SYNK-IP-2026-ABCD1234', loraHash: '', assetScope: '전용 LoRA 학습 파일', mediaScope: '자사몰 상세페이지', similarityChecked: false, exclusiveLocked: false },
      sound: { soundMood: '맑고 포근한', tempoBpm: 108, keySignature: 'C Major', instruments: '마림바' },
      ambassador: { personaName: '달이', roleLine: '안내 담당', greeting: '안녕하세요', targetUrl: 'https://synk.im', voiceTone: '다정한 존댓말',
        faqs: [{ q: '배송은요?', a: '매달 보냅니다.' }, { q: '해지는요?', a: '바로 됩니다.' }, { q: '선물은요?', a: '됩니다.' }] },
    },
    presets: { items, guidebook: { steps: ['하나', '둘', '셋', '넷'] } },
    hooks: { aspect: '9:16', aspectGuides: { '9:16': { label: '9:16 릴스 쇼츠', safe: '세로 세이프존', caption: '세로 자막 자리' }, '1:1': { label: '1:1 피드', safe: '정사각 세이프존', caption: '정사각 자막 자리' }, '16:9': { label: '16:9 유튜브 웹', safe: '가로 세이프존', caption: '가로 자막 자리' } },
      items: [hook('A', '제품 접사 충격형'), hook('B', '공감 질문형'), hook('C', '모델 시선 고정형')] },
    certificate: { html: page('전속 IP 안전 보증서'), summary: 'SUMMARY 보증서' },
    sound: { tracks: [track('jingle', '3초 브랜드 시그니처 징글', 3, 'arp'), track('mascot', '마스코트 전용 등장음', 1.8, 'pop'), track('foley', '제품 질감 폴리 효과음', 2.8, 'foley')] },
    ambassador: { html: page('QR 앰배서더'), qrSvg: '<svg></svg>', guide: 'GUIDE 앰배서더' },
    ...over,
  };
}

test('copy table: 브랜드 팩 strings stand exactly as the fixed table, and every one is in allDesignStrings', () => {
  assert.equal(PACK_TEXT.title, '전속 모델과 브랜드 운영 자산을 한곳에서 준비합니다.');
  assert.equal(PACK_TEXT.sub, '사업계획서 정본과 브랜드 키트를 바탕으로 촬영 프리셋, 광고 훅, 안전 보증서, 시그니처 사운드와 QR 앰배서더를 바로 만듭니다.');
  assert.deepEqual(PACK_TEXT.tabs.map(t => [t.key, t.label]), [['presets', '원클릭 프리셋'], ['hooks', '첫 3초 훅 팩'], ['certificate', '전속 IP 보증서'], ['sound', '시그니처 사운드'], ['ambassador', 'QR 앰배서더'],
    ['goods', '실물 굿즈 키트'], ['stickers', 'CS 스티커 12종'], ['compliance', '광고 표시 키트'], ['localization', '다국어 해외몰'], ['rulebook', '운영 룰북']]);
  assert.deepEqual(PACK_TEXT.presets.cats.map(c => c.label), ['전체 30종', '상세페이지 10', '시즌 화보 10', 'SNS 썸네일 10']);
  assert.deepEqual(PACK_TEXT.hooks.aspects.map(a => [a.key, a.label]), [['9:16', '9:16 릴스 쇼츠'], ['1:1', '1:1 피드'], ['16:9', '16:9 유튜브 웹']]);
  assert.equal(PACK_TEXT.ambassador.urlBad, 'https:// 로 시작하는 공개 주소를 입력해 주세요.');
  assert.equal(PACK_TEXT.sound.previewDone, '브라우저 합성음으로 소리 결을 미리 들려드렸습니다.');
  assert.equal(PACK_TEXT.builtAll, '정본과 브랜드 키트로 브랜드 팩 10종을 채웠습니다.');
  assert.equal(DESIGN_ROOM_LABEL['design-pack'], '브랜드 팩');
  assert.equal(SUBNAV_LABEL['design-pack'], '브랜드 팩');
  assert.deepEqual(DESIGN_ROOMS, ['design-studio', 'design-canon', 'design-brand', 'design-refs', 'design-pack', 'design-mcp']);
  const all = new Set(allDesignStrings());
  const walk = v => (typeof v === 'string' ? [v] : Array.isArray(v) ? v.flatMap(walk) : v && typeof v === 'object' ? Object.values(v).flatMap(walk) : []);
  for (const str of walk(PACK_TEXT)) { assert.ok(all.has(str), str); assert.ok(!BANNED.test(str), str); }
  assert.deepEqual(PACK_FIELDS.presets.map(f => f.label), ['전속 모델 또는 마스코트 이름', '전용 LoRA 트리거 낱말', '추천 가중치', '전용 스튜디오 주소 (선택)']);
  assert.deepEqual(PACK_FIELDS.ambassador.map(f => f.label), ['응대 모델 또는 마스코트 이름', '한 줄 역할 소개', '첫 인사말', 'QR 연결 주소 (HTTPS)', '응대 말투']);
});

test('model 브랜드 팩: packScene keeps one main button, ten module tabs, honest locks, edits become strict patches, and URLs stay public HTTPS', () => {
  // 팩 판이 없으면 주 단추는 정본으로 전체 채우기다
  const empty = packScene(designSnap());
  assert.deepEqual([empty.ready, empty.main.act, empty.main.label, empty.main.disabled, empty.buildAll, empty.polish], [false, 'pack-build-all', '정본으로 전체 채우기', false, null, null]);
  assert.deepEqual(empty.tabs.map(t => [t.key, t.on]), [['presets', true], ['hooks', false], ['certificate', false], ['sound', false], ['ambassador', false],
    ['goods', false], ['stickers', false], ['compliance', false], ['localization', false], ['rulebook', false]]);
  assert.equal(empty.band.label, '내 가게 정보 적용 중');
  assert.equal(packScene(designSnap(), { busy: true, busyKind: 'build' }).main.label, '브랜드 팩 채우는 중');
  // 저장된 판: 주 단추는 변경 내용 저장(바뀐 것이 없으면 잠김), 전체 채우기와 다시 채우기는 보조
  const snap = designSnap({ pack: packFixture() });
  const sc = packScene(snap);
  assert.deepEqual([sc.main.act, sc.main.label, sc.main.disabled, sc.buildAll.label, sc.rebuild.label, sc.polish], ['pack-save', '변경 내용 저장', true, '정본으로 전체 채우기', '정본 기준으로 다시 채우기', null]);
  assert.equal(sc.part.items.length, 30);
  assert.equal(packScene(snap, { presetCat: 'sns' }).part.items.length, 10);
  assert.ok(packScene(snap, { presetCat: 'sns' }).part.items.every(x => x.cat === 'sns'));
  assert.equal(sc.part.items[0].prompt, 'PROMPT 01 달빛', '본체 글의 가운뎃점도 걸러 보인다');
  // 고치기: 바뀐 칸만, 숫자는 숫자로
  const ed = { edits: { presets: { subjectName: '새 모델', loraWeight: '0.80' } } };
  assert.deepEqual(packUpdateRequest(snap, { ...PACK_UI, ...ed }), { module: 'presets', patch: { subjectName: '새 모델' } });
  assert.deepEqual([packScene(snap, ed).main.disabled, packScene(snap, ed).dirty], [false, true]);
  assert.equal(packUpdateRequest(snap, { tab: 'presets', edits: { presets: { loraWeight: '1.5' } } }), null, '범위 밖 가중치');
  assert.equal(packUpdateRequest(snap, { tab: 'presets', edits: { presets: { loraTrigger: '한글 트리거' } } }), null);
  assert.deepEqual(packUpdateRequest(snap, { tab: 'sound', edits: { sound: { tempoBpm: '120' } } }), { module: 'sound', patch: { tempoBpm: 120 } });
  assert.equal(packUpdateRequest(snap, { tab: 'sound', edits: { sound: { tempoBpm: '200' } } }), null);
  // 훅 비율을 고르면 안내가 바로 바뀌고 저장 요청이 된다
  const hk = packScene(snap, { tab: 'hooks', edits: { hooks: { aspect: '1:1' } } });
  assert.deepEqual([hk.part.aspect, hk.part.guide.safe, hk.part.aspects.find(a => a.on).key, hk.polish.label, hk.polish.disabled], ['1:1', '정사각 세이프존', '1:1', 'AI로 문구 다듬기', true]);
  assert.deepEqual(packUpdateRequest(snap, { tab: 'hooks', edits: { hooks: { aspect: '1:1' } } }), { module: 'hooks', patch: { aspect: '1:1' } });
  assert.equal(packScene(snap, { tab: 'hooks', busy: true, busyKind: 'polish' }).polish.label, 'AI로 다듬는 중');
  // 보증서 스위치
  const ct = packScene(snap, { tab: 'certificate', edits: { certificate: { similarityChecked: true } } });
  assert.deepEqual(ct.switches.map(x => [x.label, x.on]), [['실존 인물 유사도 사전 점검 통과', true], ['타사 미사용 독점 보관 등록', false]]);
  assert.deepEqual(packUpdateRequest(snap, { tab: 'certificate', edits: { certificate: { similarityChecked: true } } }), { module: 'certificate', patch: { similarityChecked: true } });
  assert.equal(packUpdateRequest(snap, { tab: 'certificate', edits: { certificate: { loraHash: 'zz' } } }), null);
  // 앰배서더: 주소는 공개 HTTPS만, FAQ는 빈 칸 없이
  const bad = packScene(snap, { tab: 'ambassador', edits: { ambassador: { targetUrl: 'http://shop.example.com' } } });
  assert.deepEqual([bad.urlBad, bad.main.disabled, bad.dirty], [PACK_TEXT.ambassador.urlBad, true, true]);
  for (const u of ['javascript:alert(1)', 'https://localhost/x', 'https://user@shop.example.com', 'https://nodot']) assert.equal(packUrlOk(u), false, u);
  assert.equal(packUrlOk('https://shop.example.com/a'), true);
  const faqs = [{ q: '배송은요?', a: '매주 보냅니다.' }, { q: '해지는요?', a: '바로 됩니다.' }, { q: '선물은요?', a: '됩니다.' }];
  assert.deepEqual(packUpdateRequest(snap, { tab: 'ambassador', edits: { ambassador: { faqs } } }), { module: 'ambassador', patch: { faqs } });
  assert.equal(packUpdateRequest(snap, { tab: 'ambassador', edits: { ambassador: { faqs: [{ q: '', a: '답' }] } } }), null);
  // 팩 판이 손상되면 정직하게 알리고 잠근다
  const broken = packScene(designSnap({ pack: { ok: false, code: 'CORRUPT' } }));
  assert.deepEqual([broken.error, broken.main.disabled, broken.ready], [FAIL_TEXT.CORRUPT, true, false]);
});

test('view 브랜드 팩: ten jelly tabs, one main button, sandboxed previews, edits saved with the session stamp, exports, copies, AI polish and the sound preview', async t => {
  const m = await mounted(t, { design: designSnap({ pack: packFixture(), sessionStamp: STAMP }) });
  m.view.show('design-pack');
  await settle();
  assert.deepEqual([text(m.q('.sdz-title')), text(m.q('.sdz-sub'))], [PACK_TEXT.title, PACK_TEXT.sub]);
  assert.ok(text(m.q('.sdz-band')).includes('내 가게 정보 적용 중'));
  assert.deepEqual(m.qa('[data-act="pack-tab"]').map(b => [text(b), b.getAttribute('aria-checked')]), [['원클릭 프리셋', 'true'], ['첫 3초 훅 팩', 'false'], ['전속 IP 보증서', 'false'], ['시그니처 사운드', 'false'], ['QR 앰배서더', 'false'],
    ['실물 굿즈 키트', 'false'], ['CS 스티커 12종', 'false'], ['광고 표시 키트', 'false'], ['다국어 해외몰', 'false'], ['운영 룰북', 'false']]);
  assert.equal(m.q('[data-act="pack-tab"]').closest('.sdz-seg').getAttribute('aria-label'), PACK_TEXT.ariaModule);
  assert.equal(m.qa('.sdz-main').length, 1);
  assert.deepEqual([text(m.q('.sdz-main')), m.q('.sdz-main').disabled], ['변경 내용 저장', true]);
  assert.equal(text(m.q('.sdz-pack-mod .sdz-h2')), PACK_TEXT.presets.heading);
  // 프리셋 30종, 분류 탭, 복사와 내보내기
  assert.equal(m.qa('.sdz-pack-card').length, 30);
  m.click(m.q('[data-act="pack-cat"][data-arg="season"]'));
  await settle();
  assert.equal(m.qa('.sdz-pack-card').length, 10);
  assert.equal(m.q('[data-act="pack-cat"]').closest('.sdz-seg').getAttribute('aria-label'), PACK_TEXT.ariaPresetCat);
  m.click(m.q('[data-act="pack-copy"][data-arg="preset:11"]'));
  await settle();
  assert.equal(m.copied.at(-1), 'PROMPT 11 · 달빛', '복사는 본체 원문 그대로다');
  assert.ok(m.qa('.sdz-note').map(text).includes(PACK_TEXT.copied));
  assert.deepEqual(m.qa('.sdz-pack-steps li').map(text), ['하나', '둘', '셋', '넷']);
  assert.equal(text(m.q('.sdz-pack-guide .sdz-h2')), PACK_TEXT.presets.guideTitle);
  assert.deepEqual(m.qa('[data-act="pack-export"]').map(b => [text(b), b.dataset.arg]), [['프리셋 JSON 저장', 'presets-json'], ['가이드북 저장', 'presets-md']]);
  m.click(m.q('[data-act="pack-export"][data-arg="presets-json"]'));
  await settle();
  assert.deepEqual(m.calls.find(c => c[0] === 'design.packExport')[1], { format: 'presets-json' }, '내보내기에는 경로도 도장도 싣지 않는다');
  assert.ok(m.qa('.sdz-note').map(text).includes(PACK_TEXT.savedFile));
  // 칸을 고치면 주 단추가 풀리고, 저장은 바뀐 칸만 도장과 함께 보낸다
  const subject = m.q('[data-field="pack"][data-key="subjectName"]');
  assert.equal(subject.value, '달이');
  assert.equal(m.q(`label[for="${subject.id}"]`).textContent, PACK_TEXT.presets.subjectLabel);
  m.type(subject, '달이 둘째');
  assert.equal(m.q('.sdz-main').disabled, false);
  m.click(m.q('[data-act="pack-save"]'));
  await settle();
  assert.deepEqual(m.calls.find(c => c[0] === 'design.packUpdate')[1], { module: 'presets', patch: { subjectName: '달이 둘째' }, sessionStamp: STAMP });
  assert.ok(m.qa('.sdz-note').map(text).includes(PACK_TEXT.updated));
  // 훅: 비율 탭, 대본 복사, AI 다듬기
  m.click(m.q('[data-act="pack-tab"][data-arg="hooks"]'));
  await settle();
  assert.equal(m.qa('.sdz-pack-hook').length, 3);
  assert.ok(text(m.q('.sdz-pack-guide-line')).includes('세로 세이프존'));
  m.click(m.q('[data-act="pack-aspect"][data-arg="16:9"]'));
  await settle();
  assert.ok(text(m.q('.sdz-pack-guide-line')).includes('가로 세이프존'));
  assert.equal(m.q('[data-act="pack-aspect"][data-arg="16:9"]').getAttribute('aria-checked'), 'true');
  assert.equal(m.q('[data-act="pack-polish"]').disabled, true, '고친 것을 저장하기 전에는 AI로 다듬지 않는다');
  m.click(m.q('[data-act="pack-save"]'));
  await settle();
  assert.deepEqual(m.calls.filter(c => c[0] === 'design.packUpdate').at(-1)[1], { module: 'hooks', patch: { aspect: '16:9' }, sessionStamp: STAMP });
  m.click(m.q('[data-act="pack-copy"][data-arg="hook:B"]'));
  await settle();
  assert.equal(m.copied.at(-1), 'SCRIPT B');
  m.click(m.q('[data-act="pack-polish"]'));
  await settle();
  assert.deepEqual(m.calls.find(c => c[0] === 'design.packGenerate')[1], { module: 'hooks', useAi: true, sessionStamp: STAMP });
  assert.ok(m.qa('.sdz-note').map(text).includes(PACK_TEXT.polished));
  // 보증서: sandbox 틀, 스위치는 틀을 다시 세우지 않는다
  m.click(m.q('[data-act="pack-tab"][data-arg="certificate"]'));
  await settle();
  const fr = m.q('iframe');
  assert.ok(fr);
  assert.deepEqual([fr.getAttribute('sandbox'), fr.getAttribute('referrerpolicy'), fr.getAttribute('src')], ['', 'no-referrer', null]);
  assert.ok(fr.getAttribute('srcdoc').startsWith('<!doctype html>') && fr.getAttribute('srcdoc').includes('전속 IP 안전 보증서'));
  assert.equal(text(m.q('.sdz-pack-pv .sdz-h2')), PACK_TEXT.certificate.previewTitle);
  assert.deepEqual(m.qa('.sdz-switch').map(b => [b.dataset.arg, b.getAttribute('aria-checked')]), [['similarityChecked', 'false'], ['exclusiveLocked', 'false']]);
  assert.ok(text(m.host).includes(PACK_TEXT.certificate.similarityDesc));
  m.click(m.q('[data-act="pack-switch"][data-arg="similarityChecked"]'));
  await settle();
  assert.equal(m.q('[data-act="pack-switch"][data-arg="similarityChecked"]').getAttribute('aria-checked'), 'true');
  assert.equal(m.q('iframe'), fr, '같은 문서면 틀을 다시 세우지 않는다');
  m.click(m.q('[data-act="pack-save"]'));
  await settle();
  assert.deepEqual(m.calls.filter(c => c[0] === 'design.packUpdate').at(-1)[1], { module: 'certificate', patch: { similarityChecked: true }, sessionStamp: STAMP });
  m.click(m.q('[data-act="pack-copy"][data-arg="certificate"]'));
  await settle();
  assert.equal(m.copied.at(-1), 'SUMMARY 보증서');
  assert.deepEqual(m.qa('[data-act="pack-export"]').map(text), ['보증서 HTML 저장']);
  // 사운드: 세 트랙, 미리듣기(소리 장치가 없으면 정직한 안내, 있으면 합성음)
  m.click(m.q('[data-act="pack-tab"][data-arg="sound"]'));
  await settle();
  assert.equal(m.q('iframe'), null);
  assert.equal(m.qa('.sdz-pack-track').length, 3);
  m.click(m.q('[data-act="pack-play"][data-arg="jingle"]'));
  await settle();
  assert.ok(m.qa('.sdz-note').map(text).includes(PACK_TEXT.sound.previewUnavailable));
  const started = [];
  const param = () => ({ value: 0, setValueAtTime() {}, exponentialRampToValueAtTime() {} });
  const node = () => ({ connect() {}, gain: param(), frequency: param(), Q: param(), type: '', start: at => started.push(at), stop() {} });
  m.window.AudioContext = class { constructor() { this.currentTime = 0; this.sampleRate = 8000; this.destination = {}; } createGain() { return node(); } createOscillator() { return node(); }
    createBiquadFilter() { return node(); } createBuffer(_c, len) { const d = new Float32Array(len); return { getChannelData: () => d }; } createBufferSource() { return node(); } resume() { return Promise.resolve(); } close() { return Promise.resolve(); } };
  for (const k of ['jingle', 'mascot', 'foley']) { m.click(m.q(`[data-act="pack-play"][data-arg="${k}"]`)); await settle(); }
  assert.ok(started.length >= 7, '세 트랙이 모두 소리를 낸다');
  assert.ok(m.qa('.sdz-note').map(text).includes(PACK_TEXT.sound.previewDone));
  m.click(m.q('[data-act="pack-copy"][data-arg="track:mascot"]'));
  await settle();
  assert.equal(m.copied.at(-1), 'PROMPT mascot');
  // 앰배서더: 틀, 틀린 주소 안내, FAQ 고치기
  m.click(m.q('[data-act="pack-tab"][data-arg="ambassador"]'));
  await settle();
  assert.ok(m.q('iframe').getAttribute('srcdoc').includes('QR 앰배서더'));
  assert.equal(m.q('iframe').getAttribute('sandbox'), '');
  assert.equal(m.q('.sdz-pack-urlbad').hidden, true);
  m.type(m.q('[data-field="pack"][data-key="targetUrl"]'), 'http://shop.example.com');
  assert.equal(m.q('.sdz-pack-urlbad').hidden, false);
  assert.equal(text(m.q('.sdz-pack-urlbad')), PACK_TEXT.ambassador.urlBad);
  assert.equal(m.q('.sdz-main').disabled, true);
  m.type(m.q('[data-field="pack"][data-key="targetUrl"]'), 'https://shop.example.com/a');
  assert.equal(m.q('.sdz-pack-urlbad').hidden, true);
  assert.equal(m.qa('[data-field="pack-faq"]').length, 6);
  m.type(m.q('[data-field="pack-faq"][data-i="1"][data-part="a"]'), '마이페이지에서 바로 됩니다.');
  m.click(m.q('[data-act="pack-save"]'));
  await settle();
  assert.deepEqual(m.calls.filter(c => c[0] === 'design.packUpdate').at(-1)[1], { module: 'ambassador', sessionStamp: STAMP, patch: { targetUrl: 'https://shop.example.com/a',
    faqs: [{ q: '배송은요?', a: '매달 보냅니다.' }, { q: '해지는요?', a: '마이페이지에서 바로 됩니다.' }, { q: '선물은요?', a: '됩니다.' }] } });
  m.click(m.q('[data-act="pack-copy"][data-arg="ambassador"]'));
  await settle();
  assert.equal(m.copied.at(-1), 'GUIDE 앰배서더');
  assert.deepEqual(m.qa('[data-act="pack-export"]').map(text), ['위젯 HTML 저장', 'QR SVG 저장']);
  // 다시 채우기와 전체 채우기
  m.click(m.q('[data-act="pack-rebuild"]'));
  await settle();
  assert.deepEqual(m.calls.filter(c => c[0] === 'design.packGenerate').at(-1)[1], { module: 'ambassador', useAi: false, sessionStamp: STAMP });
  m.click(m.q('[data-act="pack-build-all"]'));
  await settle();
  assert.deepEqual(m.calls.filter(c => c[0] === 'design.packGenerate').at(-1)[1], { module: 'all', useAi: false, sessionStamp: STAMP });
  assert.ok(m.qa('.sdz-note').map(text).includes(PACK_TEXT.builtAll));
  // 모든 모듈에서 채운 주 단추는 하나이고 화면 글에 금지 글자가 없다
  for (const tab of ['presets', 'hooks', 'certificate', 'sound', 'ambassador']) {
    m.click(m.q(`[data-act="pack-tab"][data-arg="${tab}"]`));
    await settle();
    assert.equal(m.qa('.sdz-main').length, 1, tab);
    const words = text(m.host) + m.qa('[aria-label],[placeholder]').map(n => (n.getAttribute('aria-label') || '') + (n.getAttribute('placeholder') || '')).join('');
    assert.ok(!BANNED.test(words.replace(/PROMPT \d+ · 달빛/g, '')), tab);
  }
});

test('view 브랜드 팩: an empty pack offers 정본으로 전체 채우기 as the only main button, and the source never uses innerHTML', async t => {
  const m = await mounted(t, { design: designSnap({ sessionStamp: STAMP }) });
  m.view.show('design-pack');
  await settle();
  assert.equal(m.qa('.sdz-main').length, 1);
  assert.equal(text(m.q('.sdz-main')), '정본으로 전체 채우기');
  assert.equal(m.qa('.sdz-pack-card').length, 0);
  assert.equal(m.q('iframe'), null);
  m.click(m.q('.sdz-main'));
  await settle();
  assert.deepEqual(m.calls.find(c => c[0] === 'design.packGenerate')[1], { module: 'all', useAi: false, sessionStamp: STAMP });
  const src = read('../renderer/solio-design-view.mjs');
  assert.ok(!/innerHTML/.test(src));
  assert.ok(src.indexOf("fr.setAttribute('sandbox', '')") < src.indexOf("fr.setAttribute('srcdoc', d.html)"), '막는 속성을 먼저 건다');
  assert.ok(read('../renderer/solio-design.css').includes('.sdz-pack-grid'));
});

/* ── 브랜드 팩 10종 확장(12-08): 실물 굿즈, CS 스티커 12종, 광고 표시, 다국어 해외몰, 운영 룰북 ── */
function packFixtureFull(over = {}) {
  const base = packFixture();
  const stickerItems = Array.from({ length: 12 }, (_, i) => {
    const no = String(i + 1).padStart(2, '0');
    return { no, situation: `상황 ${no}`, badgeText: `배지 ${no}`, replyText: `응대 ${no} · 문구`, expression: '웃음', motionCue: '인사', prompt: `P${no}`, iconSvg: '<svg></svg>' };
  });
  const lang = (code, label, market) => ({ code, label, market, hookSubtitle: `${code} hook`, voiceScript: `${code} voice`, storeTitle: `${code} title`,
    bullets: [`${code} b1`, `${code} b2`, `${code} b3`], cta: `${code} cta`, culturalNote: `${code} 현지 메모`, script: `SCRIPT ${code}` });
  return {
    ...base,
    polished: { ...base.polished, localization: false },
    inputs: {
      ...base.inputs,
      goods: { itemName: '달이', productTypes: '컵홀더, 택배 박스', stickerShape: 'diecut', bleedMm: 3, stampInk: '#2B2118' },
      stickers: { characterName: '달이', speechStyle: 'friendly', channels: '카카오톡 채널' },
      compliance: { brandName: '달빛 공방', adChannels: '쿠팡', aiUsageScope: '모델 이미지', disclosureStyle: 'minimal', hasHealthClaim: false },
      localization: { brandName: '달빛 공방', heroProduct: '손잡이 머그', keyBenefit: '손에 맞는 곡선', pricePoint: '19달러', activeLang: 'en' },
      rulebook: { brandName: '달빛 공방', modelName: '달이', allowedAngles: '정면', forbiddenLook: '네온', captionRule: '짧게', tuningIncluded: true },
    },
    goods: { html: page('굿즈 사양서'), summary: 'SUMMARY 굿즈', stampSvg: '<svg></svg>', diecutSvg: '<svg></svg>' },
    stickers: { items: stickerItems, html: page('스티커 시트'), copyAll: 'ALL 응대' },
    compliance: { screenBadge: 'AI 가상인물', screenPlace: '나오는 동안 계속 띄웁니다', captionNotice: '첫 줄 문구', detailNotice: '모델 옆 문구', html: page('광고 표시'), summary: 'SUMMARY 표시' },
    localization: { langs: [lang('en', '영어 Amazon', 'Amazon US'), lang('ja', '일본어 Qoo10', 'Qoo10 Japan'), lang('zh', '중국어 Xiaohongshu', 'Xiaohongshu')], activeLang: 'en' },
    rulebook: { html: page('운영 룰북'), summary: 'SUMMARY 룰북', voucherCode: 'SYNK-TUNE-2026-ABC123' },
    ...over,
  };
}

test('copy table 10종: the five new 브랜드 팩 modules stand exactly as the fixed table (네온), every string is in allDesignStrings, and none carries a banned mark', () => {
  assert.deepEqual([PACK_TEXT.ariaGoodsShape, PACK_TEXT.ariaStickerSpeech, PACK_TEXT.ariaComplianceStyle, PACK_TEXT.ariaLocalLang], ['스티커 칼선 모양 선택', '스티커 말투 선택', 'AI 표시 형식 선택', '현지화 언어 선택']);
  assert.deepEqual(PACK_TEXT.goods, {
    heading: '인쇄소 바로 납품용 실물 굿즈와 패키지 마스터 키트',
    desc: '컵홀더, 택배 박스, 스티커와 아크릴 키링을 추가 외주 없이 바로 접수할 수 있게 1도 단색 스탬프와 칼선 SVG, 300DPI 사양서를 함께 준비합니다.',
    itemLabel: '인쇄할 캐릭터 또는 마스코트 이름', typesLabel: '제작할 실물 품목', bleedLabel: '도련 여백 mm', inkLabel: '1도 단색 스탬프 색',
    shapes: [{ key: 'diecut', label: '캐릭터 윤곽 칼선' }, { key: 'round', label: '원형 스티커' }, { key: 'rounded', label: '둥근 사각' }, { key: 'arch', label: '아치형 라벨' }],
    previewTitle: '인쇄용 굿즈 키트 미리보기', exportHtml: '굿즈 사양서 HTML 저장', exportDiecut: '칼선 SVG 저장', exportStamp: '1도 스탬프 SVG 저장', copySummary: '인쇄 사양 복사',
  });
  assert.deepEqual(PACK_TEXT.stickers, {
    heading: '매일 고객 접점에 쓰는 CS와 SNS 전용 브랜드 스티커 12종 팩',
    desc: '카카오톡 채널, 네이버 톡톡, 채널톡 CS 답변과 인스타 스토리에 바로 쓰는 12가지 상황 스티커와 응대 문구를 한 번에 정리합니다.',
    characterLabel: '모델 또는 마스코트 이름', channelsLabel: '활용할 고객 접점 채널',
    speeches: [{ key: 'friendly', label: '친근한 해요체' }, { key: 'polite', label: '정중한 합니다체' }],
    previewTitle: '스티커 12종 시트 미리보기', exportHtml: '스티커 시트 HTML 저장', exportJson: '스티커 제작팩 JSON 저장', copyReply: '응대 문구 복사', copyAll: '전체 응대 복사',
  });
  assert.deepEqual(PACK_TEXT.compliance, {
    heading: '가상인물 광고 표시와 매체별 점검표',
    desc: '가상인물 광고에 바로 쓸 수 있게 화면에 띄우는 표시와 붙여 넣는 문구, 메타, 유튜브, 네이버, 쿠팡 네 매체 점검표를 한 번에 만듭니다.',
    brandLabel: '고객사 브랜드 이름', channelsLabel: '광고 집행 매체', scopeLabel: 'AI 활용 범위',
    styles: [{ key: 'minimal', label: '작은 글자' }, { key: 'standard', label: '기본 이름표' }, { key: 'detailed', label: '큰 이름표' }],
    healthLabel: '식품, 화장품, 건강기능식품 점검 항목 추가', healthDesc: '효능을 부풀린 표현을 빼고 근거를 확인하며, AI로 만든 의사나 약사가 추천하는 장면을 제외하는 항목을 매체별 점검표에 더합니다.',
    previewTitle: '광고 표시 키트 미리보기', exportHtml: '인쇄용 문서 저장', exportMd: '문구와 점검표 글 파일 저장', copySummary: '문구와 점검표 모두 복사',
  });
  assert.deepEqual(PACK_TEXT.localization, {
    heading: '해외몰과 수출을 바로 여는 영, 일, 중 다국어 현지화 팩',
    desc: '승인된 전속 모델과 대표 얼굴 그대로 미국 아마존, 일본 큐텐, 중국 샤오홍슈용 원어민 대본과 자막, 해외몰 상세 카피를 함께 구성합니다.',
    brandLabel: '고객사 브랜드 이름', productLabel: '해외 주력 상품', benefitLabel: '핵심 장점과 근거', priceLabel: '현지 가격과 프로모션',
    langs: [{ key: 'en', label: '영어 Amazon' }, { key: 'ja', label: '일본어 Qoo10' }, { key: 'zh', label: '중국어 Xiaohongshu' }],
    exportMd: '다국어 캠페인 저장', exportJson: '다국어 JSON 저장', copyLang: '이 언어 대본 복사',
  });
  assert.deepEqual(PACK_TEXT.rulebook, {
    heading: '외주와 신입 마케터 10초 공유용 브랜드 모델 운영 룰북',
    desc: '허용 각도와 금지 연출, 자막 말투 기준을 한 장으로 정리하고 첫 집행 후 30일 데이터 피드백 무료 튜닝 보장권까지 함께 담습니다.',
    brandLabel: '고객사 브랜드 이름', modelLabel: '전속 모델 또는 마스코트 이름', allowedLabel: '허용 각도와 표정 기준', forbiddenLabel: '금지 연출과 피할 느낌', captionLabel: '자막과 말투 기준',
    tuningLabel: '첫 집행 후 30일 데이터 피드백 1회 무료 튜닝 포함', tuningDesc: '초기 광고 반응 데이터를 보고 프리셋과 첫 3초 훅 1세트를 무료로 보정해 드리는 보장권을 함께 발행합니다.',
    previewTitle: '브랜드 운영 룰북 미리보기', exportHtml: '운영 룰북 HTML 저장', exportMd: '룰북 마크다운 저장', copySummary: '룰북 요약 복사',
  });
  for (const k of ['goods', 'stickers', 'compliance', 'localization', 'rulebook']) assert.ok(Object.isFrozen(PACK_TEXT[k]), k);
  const all = new Set(allDesignStrings());
  const walk = v => (typeof v === 'string' ? [v] : Array.isArray(v) ? v.flatMap(walk) : v && typeof v === 'object' ? Object.values(v).flatMap(walk) : []);
  for (const str of walk([PACK_TEXT.goods, PACK_TEXT.stickers, PACK_TEXT.compliance, PACK_TEXT.localization, PACK_TEXT.rulebook, PACK_MICRO])) { assert.ok(all.has(str), str); assert.ok(!BANNED.test(str), str); }
  // 칸 이름은 문구표의 글 그대로다
  assert.deepEqual(PACK_FIELDS.goods.map(f => [f.key, f.label]), [['itemName', '인쇄할 캐릭터 또는 마스코트 이름'], ['productTypes', '제작할 실물 품목'], ['bleedMm', '도련 여백 mm'], ['stampInk', '1도 단색 스탬프 색']]);
  assert.deepEqual(PACK_FIELDS.stickers.map(f => f.label), ['모델 또는 마스코트 이름', '활용할 고객 접점 채널']);
  assert.deepEqual(PACK_FIELDS.compliance.map(f => f.label), ['고객사 브랜드 이름', '광고 집행 매체', 'AI 활용 범위']);
  assert.deepEqual(PACK_FIELDS.localization.map(f => f.label), ['고객사 브랜드 이름', '해외 주력 상품', '현지 가격과 프로모션', '핵심 장점과 근거']);
  assert.deepEqual(PACK_FIELDS.rulebook.map(f => f.label), ['고객사 브랜드 이름', '전속 모델 또는 마스코트 이름', '허용 각도와 표정 기준', '금지 연출과 피할 느낌', '자막과 말투 기준']);
});

test('source 10종: the three design renderer files carry no 가운뎃점, 줄표 or the old tool name, even in comments, and Brand Pack labels stay clean in hub and custom menu', () => {
  for (const f of ['../renderer/solio-design-model.mjs', '../renderer/solio-design-view.mjs', '../renderer/solio-design.css']) {
    const src = read(f);
    assert.ok(!src.includes('·'), `${f} 가운뎃점`);
    assert.ok(!src.includes('—'), `${f} 줄표`);
    assert.ok(!src.includes('Claude Code'), `${f} 옛 도구 이름`);
  }
  // 브랜드 팩은 허브와 커스텀 메뉴에서 같은 설명으로 남고 금지 기호가 없다
  assert.equal(SUBNAV_LABEL['design-pack'], '브랜드 팩');
  const item = CUSTOM_MENU_CATALOG.find(c => c.key === 'design-pack');
  assert.deepEqual([item.label, item.desc], ['브랜드 팩', '원클릭 촬영 프리셋, 첫 3초 훅, 전속 보증서, 시그니처 사운드와 QR 앰배서더를 한곳에서 만듭니다.']);
  assert.ok(!BANNED.test(SUBNAV_LABEL['design-pack'] + item.label + item.desc));
});

test('model 브랜드 팩 10종: choice tabs, switches, hex ink and bleed range become strict patches, previews open only where a document exists, and localization rows follow the chosen language', () => {
  const snap = designSnap({ pack: packFixtureFull() });
  // 굿즈: 젤리 탭, 도련 2~5, 스탬프 색 #RRGGBB(대문자로 맞춤), 미리보기
  const g = packScene(snap, { tab: 'goods' });
  assert.deepEqual([g.tab, g.preview, g.polish, g.main.act, g.main.disabled], ['goods', true, null, 'pack-save', true]);
  assert.deepEqual(g.fields.map(f => [f.key, f.kind, f.value]), [['itemName', 'line', '달이'], ['productTypes', 'line', '컵홀더, 택배 박스'], ['bleedMm', 'number', '3'], ['stampInk', 'hex', '#2B2118']]);
  assert.deepEqual([g.part.choice.aria, g.part.choice.items.map(i => [i.key, i.on])], [PACK_TEXT.ariaGoodsShape, [['diecut', true], ['round', false], ['rounded', false], ['arch', false]]]);
  assert.deepEqual(g.part.exports.map(x => x.format), ['goods-html', 'goods-diecut-svg', 'goods-stamp-svg']);
  const up = (tab, edits) => packUpdateRequest(snap, { tab, edits: { [tab]: edits } });
  assert.deepEqual(up('goods', { stickerShape: 'round', bleedMm: '5', stampInk: '#0a3d62' }), { module: 'goods', patch: { stickerShape: 'round', bleedMm: 5, stampInk: '#0A3D62' } });
  for (const bad of [{ bleedMm: '9' }, { bleedMm: '1' }, { bleedMm: '3.5' }, { stampInk: 'red' }, { stampInk: '#12345' }]) assert.equal(up('goods', bad), null, JSON.stringify(bad));
  assert.equal(up('goods', { stickerShape: 'star' }), null, '모르는 모양은 보내지 않는다');
  const badInk = packScene(snap, { tab: 'goods', edits: { goods: { stampInk: 'red' } } });
  assert.deepEqual([badInk.fields.find(f => f.key === 'stampInk').invalid, badInk.main.disabled, badInk.dirty], [true, true, true]);
  // 스티커: 말투 탭
  assert.deepEqual(up('stickers', { speechStyle: 'polite' }), { module: 'stickers', patch: { speechStyle: 'polite' } });
  const st = packScene(snap, { tab: 'stickers' });
  assert.deepEqual([st.part.items.length, st.part.items[0].replyText, st.part.copyAllLabel, st.preview], [12, '응대 01 문구', '전체 응대 복사', true]);
  // 광고 표시: 표시 형식 탭과 식품, 화장품 점검 스위치
  const c = packScene(snap, { tab: 'compliance', edits: { compliance: { hasHealthClaim: true, disclosureStyle: 'detailed' } } });
  assert.deepEqual(c.switches.map(x => [x.key, x.label, x.on]), [['hasHealthClaim', '식품, 화장품, 건강기능식품 점검 항목 추가', true]]);
  assert.equal(c.part.choice.items.find(i => i.on).key, 'detailed');
  assert.deepEqual(packUpdateRequest(snap, { tab: 'compliance', edits: { compliance: { hasHealthClaim: true, disclosureStyle: 'detailed' } } }), { module: 'compliance', patch: { disclosureStyle: 'detailed', hasHealthClaim: true } });
  assert.deepEqual(c.part.lines.map(x => [x.label, x.text, x.note]), [['화면에 띄우는 표시', 'AI 가상인물', '나오는 동안 계속 띄웁니다'], ['캡션과 설명란 첫 줄', '첫 줄 문구', ''], ['상세페이지 모델 옆 문구', '모델 옆 문구', '']]);
  // 다국어: 미리보기 틀 없이 고른 언어의 여섯 줄, AI 다듬기 단추
  const l = packScene(snap, { tab: 'localization' });
  assert.deepEqual([l.preview, l.polish.label, l.polish.disabled, l.part.lang.code, l.part.lang.market], [false, 'AI로 문구 다듬기', false, 'en', 'Amazon US']);
  assert.deepEqual(l.part.lang.rows.map(r => r.label), ['훅 자막', '15초 대본', '해외몰 상품 제목', '핵심 장점 3가지', '행동 유도 문구', '현지화 포인트']);
  assert.deepEqual(l.part.lang.rows[3].items, ['en b1', 'en b2', 'en b3']);
  const ja = packScene(snap, { tab: 'localization', edits: { localization: { activeLang: 'ja' } } });
  assert.deepEqual([ja.part.lang.code, ja.part.lang.rows[0].text, ja.dirty, ja.polish.disabled, ja.main.disabled], ['ja', 'ja hook', true, true, false]);
  assert.deepEqual(up('localization', { activeLang: 'ja' }), { module: 'localization', patch: { activeLang: 'ja' } });
  assert.equal(up('localization', { activeLang: 'fr' }), null);
  // 룰북: 보장권 스위치는 켜진 채로 시작한다
  const r = packScene(snap, { tab: 'rulebook' });
  assert.deepEqual([r.switches.map(x => [x.key, x.on]), r.preview, r.part.exports.map(x => x.format)], [[['tuningIncluded', true]], true, ['rulebook-html', 'rulebook-md']]);
  assert.deepEqual(up('rulebook', { tuningIncluded: false, captionRule: '두 줄 금지' }), { module: 'rulebook', patch: { captionRule: '두 줄 금지', tuningIncluded: false } });
  // 열 탭 어디서나 채운 주 단추는 하나의 행동이다
  for (const t of PACK_TEXT.tabs) { const sc = packScene(snap, { tab: t.key }); assert.equal(sc.tab, t.key); assert.ok(['pack-save', 'pack-build-all'].includes(sc.main.act)); }
});

test('view 브랜드 팩 10종: goods, stickers, compliance, localization and rulebook render with one main button, sandboxed previews, choice tabs, switches, copies and exports', async t => {
  const m = await mounted(t, { design: designSnap({ pack: packFixtureFull(), sessionStamp: STAMP }) });
  m.view.show('design-pack');
  await settle();
  const tabs = m.q('.sdz-pack-tabs');
  assert.ok(tabs && tabs.classList.contains('sdz-seg'), '열 탭은 한 젤리 트랙이다');
  assert.equal(tabs.querySelectorAll('[data-act="pack-tab"]').length, 10);
  const lastCall = name => m.calls.filter(c => c[0] === name).at(-1)?.[1];
  const exportsOf = () => m.qa('[data-act="pack-export"]').map(b => [text(b), b.dataset.arg]);
  const assertFrame = needle => {
    const fr = m.q('iframe');
    assert.ok(fr, needle);
    assert.deepEqual([fr.getAttribute('sandbox'), fr.getAttribute('referrerpolicy'), fr.getAttribute('src'), fr.getAttribute('loading')], ['', 'no-referrer', null, null]);
    assert.ok(fr.getAttribute('srcdoc').includes(needle));
    assert.equal(m.q('.sdz-pack-pv').hidden, false);
  };

  // 실물 굿즈
  m.click(m.q('[data-act="pack-tab"][data-arg="goods"]'));
  await settle();
  assert.equal(text(m.q('.sdz-pack-mod .sdz-h2')), PACK_TEXT.goods.heading);
  assert.equal(text(m.q('.sdz-pack-desc')), PACK_TEXT.goods.desc);
  assert.equal(m.q('[data-act="pack-choice"]').closest('.sdz-seg').getAttribute('aria-label'), PACK_TEXT.ariaGoodsShape);
  assert.deepEqual(m.qa('[data-act="pack-choice"]').map(b => [text(b), b.getAttribute('aria-checked')]), [['캐릭터 윤곽 칼선', 'true'], ['원형 스티커', 'false'], ['둥근 사각', 'false'], ['아치형 라벨', 'false']]);
  assert.deepEqual(m.qa('.sdz-pack-form .sdz-label').map(text), ['인쇄할 캐릭터 또는 마스코트 이름', '제작할 실물 품목', '도련 여백 mm', '1도 단색 스탬프 색']);
  const ink = m.q('[data-field="pack"][data-key="stampInk"]');
  assert.ok(ink.className.includes('sdz-hex'));
  assert.equal(m.q('.sdz-pack-ink').getAttribute('style'), 'background:#2B2118');
  assert.equal(m.q('[data-act="pack-polish"]'), null, '굿즈는 AI로 다듬지 않는다');
  assertFrame('굿즈 사양서');
  assert.equal(text(m.q('.sdz-pack-pv .sdz-h2')), PACK_TEXT.goods.previewTitle);
  assert.deepEqual(exportsOf(), [['굿즈 사양서 HTML 저장', 'goods-html'], ['칼선 SVG 저장', 'goods-diecut-svg'], ['1도 스탬프 SVG 저장', 'goods-stamp-svg']]);
  m.click(m.q('[data-act="pack-choice"][data-arg="round"]'));
  await settle();
  assert.equal(m.q('[data-act="pack-choice"][data-arg="round"]').getAttribute('aria-checked'), 'true');
  assert.deepEqual([text(m.q('.sdz-main')), m.q('.sdz-main').disabled], ['변경 내용 저장', false]);
  m.type(m.q('[data-field="pack"][data-key="bleedMm"]'), '9');
  assert.deepEqual([m.q('[data-key="bleedMm"]').getAttribute('aria-invalid'), m.q('.sdz-main').disabled], ['true', true]);
  m.type(m.q('[data-field="pack"][data-key="bleedMm"]'), '5');
  const inkNow = () => m.q('[data-field="pack"][data-key="stampInk"]');
  m.type(inkNow(), 'red');
  assert.deepEqual([inkNow().getAttribute('aria-invalid'), m.q('.sdz-pack-ink').getAttribute('style'), m.q('.sdz-main').disabled], ['true', 'background:transparent', true]);
  m.type(inkNow(), '#0a3d62');
  assert.deepEqual([inkNow().getAttribute('aria-invalid'), m.q('.sdz-pack-ink').getAttribute('style'), m.q('.sdz-main').disabled], [null, 'background:#0a3d62', false]);
  m.click(m.q('[data-act="pack-save"]'));
  await settle();
  assert.deepEqual(lastCall('design.packUpdate'), { module: 'goods', patch: { stickerShape: 'round', bleedMm: 5, stampInk: '#0A3D62' }, sessionStamp: STAMP });
  m.click(m.q('[data-act="pack-copy"][data-arg="goods"]'));
  await settle();
  assert.equal(m.copied.at(-1), 'SUMMARY 굿즈');
  m.click(m.q('[data-act="pack-export"][data-arg="goods-diecut-svg"]'));
  await settle();
  assert.deepEqual(lastCall('design.packExport'), { format: 'goods-diecut-svg' }, '내보내기에는 경로도 도장도 싣지 않는다');

  // CS 스티커 12종
  m.click(m.q('[data-act="pack-tab"][data-arg="stickers"]'));
  await settle();
  assert.equal(m.qa('.sdz-pack-sticker').length, 12);
  assert.deepEqual([text(m.q('.sdz-pack-sticker .sdz-pack-card-t')), text(m.q('.sdz-pack-sticker .sdz-pack-caption')), text(m.q('.sdz-pack-sticker .sdz-pack-design'))], ['상황 01', '배지 01', '응대 01 문구']);
  assert.equal(m.q('[data-act="pack-choice"]').closest('.sdz-seg').getAttribute('aria-label'), PACK_TEXT.ariaStickerSpeech);
  assertFrame('스티커 시트');
  m.click(m.q('[data-act="pack-copy"][data-arg="sticker:03"]'));
  await settle();
  assert.equal(m.copied.at(-1), '응대 03 · 문구', '복사는 본체 원문 그대로다');
  m.click(m.q('[data-act="pack-copy"][data-arg="stickers-all"]'));
  await settle();
  assert.equal(m.copied.at(-1), 'ALL 응대');
  assert.equal(text(m.q('[data-act="pack-copy"][data-arg="stickers-all"]')), '전체 응대 복사');
  assert.deepEqual(exportsOf(), [['스티커 시트 HTML 저장', 'stickers-html'], ['스티커 제작팩 JSON 저장', 'stickers-json']]);
  m.click(m.q('[data-act="pack-choice"][data-arg="polite"]'));
  await settle();
  m.click(m.q('[data-act="pack-save"]'));
  await settle();
  assert.deepEqual(lastCall('design.packUpdate'), { module: 'stickers', patch: { speechStyle: 'polite' }, sessionStamp: STAMP });

  // 광고 표시 키트
  m.click(m.q('[data-act="pack-tab"][data-arg="compliance"]'));
  await settle();
  assert.deepEqual(m.qa('[data-act="pack-choice"]').map(text), ['작은 글자', '기본 이름표', '큰 이름표']);
  assert.deepEqual(m.qa('.sdz-switch').map(b => [b.dataset.arg, b.getAttribute('aria-checked')]), [['hasHealthClaim', 'false']]);
  assert.ok(text(m.host).includes(PACK_TEXT.compliance.healthLabel) && text(m.host).includes(PACK_TEXT.compliance.healthDesc));
  assert.deepEqual(m.qa('.sdz-pack-lines dt').map(text), ['화면에 띄우는 표시', '캡션과 설명란 첫 줄', '상세페이지 모델 옆 문구']);
  assert.equal(m.qa('.sdz-pack-lines dd').length, 3);
  assert.ok(text(m.q('.sdz-pack-lines dd')).includes('AI 가상인물') && text(m.q('.sdz-pack-lines dd .sdz-fine')) === '나오는 동안 계속 띄웁니다', '무엇을 띄우는지 바로 아래에 언제 띄우는지가 붙는다');
  assertFrame('광고 표시');
  const frame1 = m.q('iframe');
  m.click(m.q('[data-act="pack-switch"][data-arg="hasHealthClaim"]'));
  await settle();
  assert.equal(m.q('[data-act="pack-switch"][data-arg="hasHealthClaim"]').getAttribute('aria-checked'), 'true');
  assert.equal(m.q('iframe'), frame1, '같은 문서면 틀을 다시 세우지 않는다');
  m.click(m.q('[data-act="pack-choice"][data-arg="detailed"]'));
  await settle();
  m.click(m.q('[data-act="pack-save"]'));
  await settle();
  assert.deepEqual(lastCall('design.packUpdate'), { module: 'compliance', patch: { hasHealthClaim: true, disclosureStyle: 'detailed' }, sessionStamp: STAMP });
  m.click(m.q('[data-act="pack-copy"][data-arg="compliance"]'));
  await settle();
  assert.equal(m.copied.at(-1), 'SUMMARY 표시');
  assert.deepEqual(exportsOf(), [['인쇄용 문서 저장', 'compliance-html'], ['문구와 점검표 글 파일 저장', 'compliance-md']]);

  // 다국어 해외몰: 틀 없이 고른 언어의 여섯 줄, 언어 탭은 바로 바뀌고 저장하면 주력 시장이 된다
  m.click(m.q('[data-act="pack-tab"][data-arg="localization"]'));
  await settle();
  assert.equal(m.q('iframe'), null);
  assert.equal(m.q('.sdz-pack-pv').hidden, true);
  assert.equal(m.q('[data-act="pack-choice"]').closest('.sdz-seg').getAttribute('aria-label'), PACK_TEXT.ariaLocalLang);
  assert.deepEqual(m.qa('[data-act="pack-choice"]').map(b => [text(b), b.getAttribute('aria-checked')]), [['영어 Amazon', 'true'], ['일본어 Qoo10', 'false'], ['중국어 Xiaohongshu', 'false']]);
  assert.equal(m.q('.sdz-pack-lang').dataset.lang, 'en');
  assert.deepEqual(m.qa('.sdz-pack-lang dt').map(text), ['훅 자막', '15초 대본', '해외몰 상품 제목', '핵심 장점 3가지', '행동 유도 문구', '현지화 포인트']);
  assert.deepEqual(m.qa('.sdz-pack-lang dd li').map(text), ['en b1', 'en b2', 'en b3']);
  assert.equal(m.q('.sdz-pack-lang dd').getAttribute('lang'), 'en');
  assert.deepEqual(m.qa('.sdz-pack-form .sdz-label').map(text), ['고객사 브랜드 이름', '해외 주력 상품', '현지 가격과 프로모션', '핵심 장점과 근거']);
  assert.equal(m.q('[data-act="pack-polish"]').disabled, false);
  m.click(m.q('[data-act="pack-choice"][data-arg="ja"]'));
  await settle();
  assert.equal(m.q('.sdz-pack-lang').dataset.lang, 'ja');
  assert.ok(text(m.q('.sdz-pack-lang')).includes('ja hook') && text(m.q('.sdz-pack-lang')).includes('Qoo10 Japan'));
  assert.deepEqual([m.q('.sdz-main').disabled, m.q('[data-act="pack-polish"]').disabled], [false, true]);
  m.click(m.q('[data-act="pack-copy"][data-arg="loc:ja"]'));
  await settle();
  assert.equal(m.copied.at(-1), 'SCRIPT ja');
  assert.equal(text(m.q('[data-act="pack-copy"][data-arg="loc:ja"]')), '이 언어 대본 복사');
  m.click(m.q('[data-act="pack-save"]'));
  await settle();
  assert.deepEqual(lastCall('design.packUpdate'), { module: 'localization', patch: { activeLang: 'ja' }, sessionStamp: STAMP });
  m.click(m.q('[data-act="pack-polish"]'));
  await settle();
  assert.deepEqual(lastCall('design.packGenerate'), { module: 'localization', useAi: true, sessionStamp: STAMP });
  assert.deepEqual(exportsOf(), [['다국어 캠페인 저장', 'localization-md'], ['다국어 JSON 저장', 'localization-json']]);

  // 운영 룰북
  m.click(m.q('[data-act="pack-tab"][data-arg="rulebook"]'));
  await settle();
  assert.equal(text(m.q('.sdz-pack-mod .sdz-h2')), PACK_TEXT.rulebook.heading);
  assert.deepEqual(m.qa('.sdz-switch').map(b => [b.dataset.arg, b.getAttribute('aria-checked')]), [['tuningIncluded', 'true']]);
  assert.ok(text(m.host).includes(PACK_TEXT.rulebook.tuningLabel) && text(m.host).includes(PACK_TEXT.rulebook.tuningDesc));
  assert.equal(m.qa('.sdz-pack-form .sdz-label').length, 5);
  assertFrame('운영 룰북');
  m.click(m.q('[data-act="pack-switch"][data-arg="tuningIncluded"]'));
  await settle();
  m.click(m.q('[data-act="pack-save"]'));
  await settle();
  assert.deepEqual(lastCall('design.packUpdate'), { module: 'rulebook', patch: { tuningIncluded: false }, sessionStamp: STAMP });
  m.click(m.q('[data-act="pack-copy"][data-arg="rulebook"]'));
  await settle();
  assert.equal(m.copied.at(-1), 'SUMMARY 룰북');
  assert.deepEqual(exportsOf(), [['운영 룰북 HTML 저장', 'rulebook-html'], ['룰북 마크다운 저장', 'rulebook-md']]);

  // 열 모듈 모두: 채운 주 단추는 하나, 화면 글과 이름표에 금지 글자가 없다
  for (const tab of PACK_TEXT.tabs.map(x => x.key)) {
    m.click(m.q(`[data-act="pack-tab"][data-arg="${tab}"]`));
    await settle();
    assert.equal(m.qa('.sdz-main').length, 1, tab);
    assert.equal(m.q(`[data-act="pack-tab"][data-arg="${tab}"]`).getAttribute('aria-checked'), 'true');
    const words = text(m.host) + m.qa('[aria-label],[placeholder]').map(n => (n.getAttribute('aria-label') || '') + (n.getAttribute('placeholder') || '')).join('');
    assert.ok(!BANNED.test(words.replace(/PROMPT \d+ · 달빛/g, '')), tab);
  }
});

test('계정 열쇠가 늦게 와 솔리오를 다시 시작할 때 내 가게 읽기는 앞 계정의 읽기 상태를 지운 뒤에 한다(카본 판 2 B1)', () => {
  // 계정을 바꾸면 앱은 오늘로 돌아가지만, 내 가게를 연 뒤 계정 열쇠가 늦게 오면 내 가게가 선 채로 stopSolio가 돈다. 그때 먼저 읽으면 답이 지우기에 버려진다
  const src = fs.readFileSync(new URL('../renderer/orb-face.mjs', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
  const at = src.indexOf('function stopSolio() {'), body = src.slice(at, src.indexOf('\n  }\n', at));
  const read = body.indexOf('if (prog === SHOP) shopRead();');
  assert.ok(read > body.indexOf('extraReset();') && read > body.indexOf('deskReset();') && body.indexOf('extraReset();') > 0, '지우기 뒤에 읽는다');
  assert.equal(body.split('shopRead()').length, 2, '한 번만 읽는다');
});

test('내 가게(판 2): 판의 단추로 연 방을 처음 안내 같은 다른 길로 다시 열고 돌아오면 옛 단추가 아니라 판의 머리로 초점이 간다(카본 판 2 후속 B1)', async t => {
  const h = await enter(t);
  h.face.handle('place', 'setup'); await settle();
  assert.equal(h.face.handle('shop', 'review'), true); await settle();
  assert.equal(h.room().prog, 'bizplan');
  // 처음 안내를 다시 열면 방은 오늘로 물러나고, 안내 안의 「계획서 열기」가 같은 방을 바로 연다
  assert.equal(h.face.handle('todo-start'), true); await settle();
  assert.equal(h.face.handle('firstrun', 'plan-open'), true); await settle();
  assert.equal(h.room().prog, 'bizplan');
  assert.equal(h.face.handle('subnav', 'setup'), true); await settle();
  assert.deepEqual([h.room().prog, h.view.last().focus], ['shop', 'shop']);
  // 판의 단추로 곧장 가고 오는 길은 그대로 그 단추로 돌아온다
  assert.equal(h.face.handle('shop', 'review'), true); await settle();
  assert.equal(h.face.handle('subnav', 'setup'), true); await settle();
  assert.deepEqual([h.room().prog, h.view.last().focus], ['shop', 'shop-arg:review']);
});
