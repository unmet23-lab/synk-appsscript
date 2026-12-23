// 솔리오 치프 방 화면 시험: 모델(solio-chief-model.mjs) · 뷰(solio-chief-view.mjs) · CSS(solio-chief.css).
// - 화면에 나갈 수 있는 모든 글(정적 문구 · 본체 오류 안내 · 단계 오류 · 본체가 만든 요약과 안내)에서 확정 금지어와 구두점이 0건인지 본다.
// - 10개 화면 상태를 장면과 실제 DOM(tests/fixtures/mini-dom.mjs)으로 그려 보고, 확인 카드의 기본 초점과 누름 즉시 잠금을 본다.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from './fixtures/orb-face-source.mjs';
import { createRequire } from 'node:module';
import {
  CHIEF_BANNED, CHIEF_TEXT, CHIEF_COMPARTMENTS, CHIEF_QUICK_STARTS, CHIEF_SENSITIVITY_LABEL, CHIEF_POSITIVE, CHIEF_STEP_STATUS, CHIEF_FEATURE_LABEL,
  CHIEF_CODE_TEXT, CHIEF_STEP_ERROR, chiefCodeSay, stepErrorSay, safeText, sensitivityLabel, positiveLabel, editMinutes, buildChiefScene, sceneTexts,
} from '../renderer/solio-chief-model.mjs';
import { mountSolioChief, shouldPoll } from '../renderer/solio-chief-view.mjs';
import { createMiniWindow, MiniKeyboardEvent, MiniEvent } from './fixtures/mini-dom.mjs';
import { stepStatusSay, unknownSay } from '../renderer/solio-chief-model.mjs';

const require = createRequire(import.meta.url);
const P = require('../src/solio-chief-planner.cjs');
const R = require('../src/solio-chief-runtime.cjs');
const { ERROR_CODES } = require('../src/solio-chief-host.cjs');

const SPEC_BANNED = /[·—–]|Claude\s*Code|지휘|관문|불가역|오케스트레이터|플래너|벤치마크|토큰|모티프|칸/u;
const clean = (text, where) => assert.doesNotMatch(String(text), SPEC_BANNED, `${where}: ${JSON.stringify(String(text)).slice(0, 120)}`);
const values = v => (typeof v === 'string' ? [v] : Array.isArray(v) ? v.flatMap(values) : v && typeof v === 'object' ? Object.values(v).flatMap(values) : []);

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
          while (k < src.length && depth) { if (src[k] === '{') depth++; else if (src[k] === '}') depth--; k++; }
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
/* 본체의 민감도 값(화면에 내지 않고 고정 표식으로 바꾸는 열쇠) */
const BACKEND_KEYS = new Set(['일상·취향', '업무·강점']);

/* ── 장면 자료 ── */
const RUN_ID = '0f8fad5b-d9cb-469f-a165-70867728950e';
const step = o => ({ stepId: 's1', title: '경쟁사 기록 확인', capability: 'competitors', departmentId: 'dmkt01', method: 'snapshot', action: null, actionKind: 'read', requiresApproval: false,
  sensitivity: '업무·강점', thirdParty: false, status: 'planning', error: null, dependsOn: [], estimatedMinutes: 1, estimatedCost: 'none', summary: null,
  nav: { capability: 'competitors', departmentId: 'dmkt01' }, approval: null, approvalNeedsRefresh: false, ...o });
const run = (status, steps, o = {}) => ({ runId: RUN_ID, status, planVersion: 1, template: null, goalPreview: null, steps, brief: null, completedArtifacts: [], sensitivity: '업무·강점',
  thirdParty: false, caution: false, canAcknowledge: false, canExport: false, submittedCount: 0, dispatchedCount: 0, metrics: { opened: false, adopted: false, zeroEdit: false }, note: null, ...o });
const LONG_TO = 'very.long.customer.name.' + 'a'.repeat(160) + '@example-company-with-a-long-domain.co.kr';
const LONG_SUBJECT = 'Re: ' + '견적과 납기 일정에 관한 문의 '.repeat(20);
const LONG_BODY = ('안녕하세요. 문의 주신 견적과 납기 일정을 정리해 드립니다. ' + 'x'.repeat(120) + '\n').repeat(30);
const mailCard = (over = {}) => step({ stepId: 's2', title: '확인한 답장 메일 보내기', capability: 'auto-reply', departmentId: 'dmkt01', method: 'act', action: 'draft-send', actionKind: 'irreversible',
  requiresApproval: true, sensitivity: '민감', thirdParty: true, status: 'awaiting_approval',
  approval: { token: 'tok-mail-1', expiresAt: 1, planVersion: 1, positive: 'mail', targetSummary: { kind: 'mail', to: LONG_TO, from: 'owner@shop.example', subject: LONG_SUBJECT, body: LONG_BODY } }, ...over });
const filesCard = () => step({ stepId: 's1', title: '선택한 파일 정리', capability: 'harness-clean', departmentId: 'ddev01', method: 'act', action: 'save-patch', actionKind: 'irreversible', requiresApproval: true,
  status: 'awaiting_approval', approval: { token: 'tok-files-1', expiresAt: 1, planVersion: 1, positive: 'files',
    targetSummary: { kind: 'files', folder: 'shop-app', files: Array.from({ length: 80 }, (_, i) => `src/legacy/very/deep/folder/structure/${'segment'.repeat(6)}/file-${i}.js`) } } });
const draftCard = () => step({ stepId: 's2', title: '문의 답장 초안 쓰기', capability: 'auto-reply', method: 'act', action: 'draft-create', actionKind: 'draft', requiresApproval: true, sensitivity: '민감',
  thirdParty: true, status: 'awaiting_approval', approval: { token: 'tok-draft-1', expiresAt: 1, planVersion: 1, positive: 'draft', targetSummary: { kind: 'draft', title: '문의 답장 초안 쓰기', place: '자동 답장 비서' } } });
const BRIEF = { conclusion: '3단계를 모두 마쳤습니다. 확인을 기다리는 답장 초안 1건, 공모전 후보 2건.', artifacts: [{ capability: 'auto-reply', departmentId: 'dmkt01', label: '자동 답장 비서' }, { capability: 'contests', departmentId: 'dplan01', label: '공모전 조사관' }],
  checklist: ['자동 답장 비서 방에서 답장 초안을 확인합니다', '공모전 조사관 방에서 마감이 가까운 공고를 고릅니다'] };
const SNAP = (active = null, o = {}) => ({ ok: true, compartment: 'company', busy: false, active, recent: active ? [active] : [], aggregates: { visits14: 4, completed14: 2, from: '2026-11-25', to: '2026-12-08' },
  wipe: { compartmentToken: 'ct', memberToken: 'mt', pending: false }, templates: P.TEMPLATE_IDS.map(id => ({ id, label: P.TEMPLATES[id].label })), ...o });

const STATES = {
  empty: { snapshot: SNAP() },
  plan: { snapshot: SNAP(), run: run('planning', [step(), step({ stepId: 's2', capability: 'contests', title: '공모전 후보 확인', departmentId: 'dplan01' }), mailCard({ status: 'planning', approval: null })]) },
  progress: { snapshot: SNAP(), run: run('running', [step({ status: 'completed', summary: '경쟁사 확인을 마쳤습니다' }), step({ stepId: 's2', status: 'running', capability: 'contests', title: '공모전 후보 확인' })]) },
  waiting: { snapshot: SNAP(), run: run('awaiting_feature_result', [step({ status: 'submitted', capability: 'competitors', method: 'act', action: 'read', title: '경쟁사 새로 읽기' })], { submittedCount: 1 }) },
  interrupted: { snapshot: SNAP(), run: run('interrupted', [step({ status: 'completed' }), step({ stepId: 's2', status: 'interrupted', error: 'INTERRUPTED' })], { completedArtifacts: [{ capability: 'competitors', departmentId: 'dmkt01', label: '경쟁사' }] }) },
  approval: { snapshot: SNAP(), run: run('awaiting_approval', [step({ status: 'completed' }), mailCard()], { sensitivity: '민감', thirdParty: true }) },
  outcome_unknown: { snapshot: SNAP(), run: run('outcome_unknown', [mailCard({ status: 'outcome_unknown', error: 'OUTCOME_UNKNOWN', approval: null })], { canAcknowledge: true, sensitivity: '민감', thirdParty: true }) },
  completed: { snapshot: SNAP(), run: run('completed', [step({ status: 'completed', summary: '공모전 후보 2건' })], { brief: BRIEF, template: 'ch-morning-triage', canExport: true, completedArtifacts: BRIEF.artifacts }) },
  failed: { snapshot: SNAP(), run: run('failed', [step({ status: 'completed' }), mailCard({ status: 'failed', error: 'CHIEF_RECIPIENT_MISMATCH', approval: null })], { completedArtifacts: [{ capability: 'competitors', departmentId: 'dmkt01', label: '경쟁사' }] }) },
  auth: { snapshot: SNAP(), auth: true },
};

/* ════════════ 1. 금지 문구 · 구두점 ════════════ */

test('금지 규칙: 모델의 CHIEF_BANNED는 판 문서의 확정 금지 정규식과 같다', () => {
  assert.equal(CHIEF_BANNED.source, SPEC_BANNED.source);
  assert.equal(CHIEF_BANNED.flags, SPEC_BANNED.flags);
  for (const bad of ['·', '—', '–', 'Claude Code', 'ClaudeCode', '지휘', '관문', '불가역', '오케스트레이터', '플래너', '벤치마크', '토큰', '모티프', '칸']) assert.match(bad, CHIEF_BANNED, bad);
});

test('금지 규칙: 모델 · 뷰 원본의 모든 글자(주석 제외)에 금지어와 가운뎃점 · 줄표가 0건이다(본체 민감도 열쇠는 화면에 내지 않는다)', () => {
  for (const file of ['../renderer/solio-chief-model.mjs', '../renderer/solio-chief-view.mjs']) {
    const strings = stringsOf(fs.readFileSync(new URL(file, import.meta.url), 'utf8'));
    assert.ok(strings.length > 50, file);
    for (const s of strings) if (!BACKEND_KEYS.has(s)) clean(s, file);
  }
  for (const key of BACKEND_KEYS) assert.notEqual(sensitivityLabel(key), key);
  assert.deepEqual(Object.keys(CHIEF_SENSITIVITY_LABEL), ['일상·취향', '업무·강점', '민감']);
});

test('금지 규칙: 정적 문구표 전체와 동적 오류 · 복구 안내(모든 본체 오류 코드, 단계 오류, 모르는 코드)가 0건이다', () => {
  for (const [where, v] of Object.entries({ CHIEF_TEXT, CHIEF_COMPARTMENTS, CHIEF_QUICK_STARTS, CHIEF_SENSITIVITY_LABEL, CHIEF_POSITIVE, CHIEF_STEP_STATUS, CHIEF_FEATURE_LABEL, CHIEF_CODE_TEXT, CHIEF_STEP_ERROR }))
    for (const s of values(v)) clean(s, where);
  for (const code of [...ERROR_CODES, 'VALUE', 'NOT_AVAILABLE', 'STORAGE', 'SIGN_IN_REQUIRED', 'LAUNCHER_ONLY', 'WHATEVER_NEW']) {
    const say = chiefCodeSay({ ok: false, code });
    assert.ok(say.length > 0, code);
    clean(say, code);
  }
  for (const code of ERROR_CODES) assert.ok(CHIEF_CODE_TEXT[code], `${code}의 고정 안내 문장`);
  clean(chiefCodeSay({ ok: false, code: 'CHIEF_BUSY', reason: 'RATE_LIMIT' }), 'RATE_LIMIT');
  clean(chiefCodeSay({ ok: false, code: 'CHIEF_PLAN_INVALID', reason: 'NO_DEPARTMENT' }), 'NO_DEPARTMENT');
  for (const code of [...Object.keys(CHIEF_STEP_ERROR), 'DEPENDENCY', 'NO_APPROVED_DRAFT', 'PROVIDER', 'NOT_FOUND', 'INVALID_OUTPUT', 'FAILED', 'MAIL_SEND_FAILED']) clean(stepErrorSay(code), code);
  assert.equal(chiefCodeSay({ ok: true }), '');
  assert.doesNotMatch(chiefCodeSay({ ok: false, code: 'CHIEF_WIPED' }), /CHIEF|_/, '코드 글자는 화면에 내지 않는다');
});

test('금지 규칙: 본체가 만들어 화면에 건네는 글(단계 이름 · 결과 요약 · 다음 할 일 · 결론 · 취소 · 지우기 · 수동 안내)도 0건이다', () => {
  for (const s of values(P.LABELS)) clean(s, 'LABELS');
  for (const t of P.TEMPLATE_IDS) clean(P.TEMPLATES[t].label, 'template');
  clean(P.MANUAL_GUIDE, 'MANUAL_GUIDE');
  for (const [cap, byMethod] of Object.entries(P.CHIEF_ACTION_TABLE)) for (const byAction of Object.values(byMethod)) for (const [action, rule] of Object.entries(byAction)) {
    clean(rule.title, `${cap}/${action}`);
    clean(P.LABELS[cap] + ' 방에서 ' + rule.title, 'targetSummary');
    const s = { capability: cap, action: action === 'null' ? null : action };
    for (const res of [{}, { pendingCount: 3, found: 2, drafted: 1, read: { items: [1, 2] }, scan: { orphans: [1] }, orphans: [1, 2] }]) clean(R.summarize(s, res), 'summarize');
  }
  const steps = P.CAPABILITIES.map((capability, i) => ({ stepId: 's' + i, capability, departmentId: 'd' + i, status: 'completed', result: { summary: R.summarize({ capability, action: null }, {}) } }));
  for (const s of values(R.briefOf({ steps }))) clean(s, 'briefOf');
  clean('이미 넘긴 작업 3건은 계속될 수 있습니다.', 'cancel note');
  clean('원본 업무 파일과 각 부서 기능의 결과물은 지우지 않았습니다. 필요하면 해당 기능 방에서 직접 지워 주세요.', 'wipe kept');
  const rt = fs.readFileSync(new URL('../src/solio-chief-runtime.cjs', import.meta.url), 'utf8');
  assert.ok(rt.includes('이미 넘긴 작업 ${handed}건은 계속될 수 있습니다.') && rt.includes('원본 업무 파일과 각 부서 기능의 결과물은 지우지 않았습니다.'), '위 문장이 실제 본체 문장과 같다');
});

test('금지 규칙: 제품 오류·안내는 금지어를 평범한 말로 걸러 내고, 고객 업무 결과 단어(토큰당 가격·칸 국제광고제)는 변조하지 않는다(UI CA1)', () => {
  const sc = buildChiefScene({ snapshot: SNAP(), run: run('failed', [step({ status: 'failed', title: 'API 토큰당 가격 조사', summary: '플래너 신제품 · 가격 비교', error: 'WEIRD' })], { note: 'Claude Code 지휘 중' }), error: '관문 오류', notice: '모티프 · 완료' });
  // 제품 크롬(오류·알림·시스템 노트)은 금지어 0건
  assert.deepEqual([sc.note, sc.error, sc.notice], ['AI 도구 실행 중', '확인 오류', '개인화, 완료']);
  for (const t of [sc.note, sc.error, sc.notice]) clean(t, 'chrome');
  // 고객 업무 결과 내용은 구두점만 순화하고 업무 단어를 변조하지 않는다
  assert.deepEqual([sc.steps[0].title, sc.steps[0].summary], ['API 토큰당 가격 조사', '플래너 신제품, 가격 비교']);
  assert.equal(safeText('아메리칸 빈칸은 그대로, 칸은 바꿉니다'), '아메리칸 빈칸은 그대로, 영역은 바꿉니다');
  assert.equal(buildChiefScene({ snapshot: SNAP(), run: run('completed', [step({ status: 'completed' })], { brief: { ...BRIEF, conclusion: 'API 토큰당 가격과 칸 국제광고제 일정 — 확인 완료' } }) }).brief.conclusion, 'API 토큰당 가격과 칸 국제광고제 일정, 확인 완료', '고객 업무 단어를 훼손하지 않는다');
  assert.equal(safeText('줄\u0007바꿈'), '줄바꿈');
});

/* ════════════ 2. 10개 화면 상태(장면) ════════════ */

test('장면: 빈 상태 · 계획 · 진행 · 기능에 맡김(예전 저장본의 결과 기다림) · 중단됨 · 긴 대상 확인 카드 · 결과 미확정 · 완료 · 실패 · 로그인 바뀜이 각자 맞는 장면과 문구를 낸다', () => {
  const expect = { empty: 'empty', plan: 'plan', progress: 'progress', waiting: 'waiting', interrupted: 'interrupted', approval: 'approval', outcome_unknown: 'outcome_unknown', completed: 'completed', failed: 'failed', auth: 'auth' };
  for (const [name, st] of Object.entries(STATES)) {
    const sc = buildChiefScene(st);
    assert.equal(sc.state, expect[name], name);
    assert.equal(sc.title, '솔리오 치프');
    for (const t of sceneTexts(sc)) clean(t, name);
  }
  assert.equal(buildChiefScene(STATES.waiting).steps[0].statusLabel, '기능에 맡김');
  assert.equal(buildChiefScene(STATES.interrupted).steps[1].statusLabel, '중단됨');
  assert.deepEqual(buildChiefScene(STATES.interrupted).partial.map(a => a.label), ['경쟁사 방 열기']);
  const plan = buildChiefScene(STATES.plan);
  assert.deepEqual(plan.steps.map(s => s.no), ['01', '02', '03']);
  assert.deepEqual(plan.steps.map(s => s.approval), [false, false, true]);
  assert.equal(plan.canCancel, true);
  assert.equal(buildChiefScene({ ...STATES.plan, approved: true }).state, 'progress', '이대로 실행을 누른 뒤에는 진행 장면');
  const unknown = buildChiefScene(STATES.outcome_unknown);
  assert.equal(unknown.canAcknowledge, true);
  assert.deepEqual([unknown.unknownLead, unknown.steps[0].error], ['보낸편지함에서 직접 확인해 주세요.', ''], '보낸편지함 안내는 한 번만');
  const done = buildChiefScene(STATES.completed);
  assert.equal(done.canExport, true);
  assert.deepEqual(done.brief.artifacts.map(a => a.label), ['자동 답장 비서 방 열기', '공모전 조사관 방 열기']);
  const failed = buildChiefScene(STATES.failed);
  assert.equal(failed.steps[1].error, CHIEF_CODE_TEXT.CHIEF_RECIPIENT_MISMATCH);
  assert.deepEqual(failed.partial.map(a => a.label), ['경쟁사 방 열기']);
  assert.equal(buildChiefScene({ ...STATES.approval, auth: true }).state, 'auth', '로그인이 바뀌면 다른 계정 실행을 보이지 않는다');
  assert.equal(buildChiefScene({ ...STATES.approval, auth: true }).card, null);
  assert.equal(buildChiefScene({ loading: true }).state, 'loading');
  assert.equal(buildChiefScene({ snapshot: SNAP(), run: run('outcome_acknowledged', [step({ status: 'outcome_acknowledged' })]) }).state, 'acknowledged');
  assert.equal(buildChiefScene({ snapshot: SNAP(), run: run('cancelled', [step({ status: 'skipped' })], { note: '이미 넘긴 작업 1건은 계속될 수 있습니다.' }) }).note, '이미 넘긴 작업 1건은 계속될 수 있습니다.');
});

test('장면: 확인 카드는 행동별 긍정 단추(지금 메일 보내기 · 선택한 파일 정리하기 · 초안 만들기)와 부정 단추 「이번엔 건너뛰기」를 쓰고 긴 대상을 자르지 않는다', () => {
  const mail = buildChiefScene(STATES.approval).card;
  assert.deepEqual([mail.kind, mail.positive, mail.negative], ['mail', '지금 메일 보내기', '이번엔 건너뛰기']);
  assert.deepEqual(mail.rows.map(r => r.key), ['받는 사람', '보내는 주소', '제목']);
  assert.equal(mail.rows[0].value, LONG_TO, '긴 수신인을 그대로');
  assert.equal(mail.rows[2].value, LONG_SUBJECT);
  assert.equal(mail.body, LONG_BODY, '긴 본문을 그대로');
  assert.deepEqual([mail.sensitivity, mail.thirdParty], ['민감 자료', true]);
  const files = buildChiefScene({ snapshot: SNAP(), run: run('awaiting_approval', [filesCard()]) }).card;
  assert.deepEqual([files.kind, files.positive, files.files.length], ['files', '선택한 파일 정리하기', 80]);
  const draft = buildChiefScene({ snapshot: SNAP(), run: run('awaiting_approval', [draftCard()], { caution: true }) });
  assert.deepEqual([draft.card.positive, draft.card.note, draft.caution], ['초안 만들기', CHIEF_TEXT.draftNote, true]);
  assert.match(draft.card.note, /초안만 만들고 보내거나 정리하지 않습니다/);
  assert.deepEqual(Object.fromEntries(['mail', 'files', 'draft', 'other'].map(k => [k, positiveLabel(k)])), { mail: '지금 메일 보내기', files: '선택한 파일 정리하기', draft: '초안 만들기', other: '초안 만들기' });
  // 확인이 아직 새로 발급되지 않은 단계는 카드가 서지 않는다(낡은 확인으로 누를 수 없다)
  assert.equal(buildChiefScene({ snapshot: SNAP(), run: run('awaiting_approval', [mailCard({ approval: null, approvalNeedsRefresh: true })]) }).card, null);
});

test('장면: 작업 영역 개인 공간 · 회사 공간, 빠른 시작 3종(가운뎃점 없는 별도 단추), 민감도 표식 3종', () => {
  const sc = buildChiefScene({ compartment: 'personal', snapshot: SNAP() });
  assert.deepEqual(sc.compartments.map(c => [c.id, c.label, c.on]), [['personal', '개인 공간', true], ['company', '회사 공간', false]]);
  assert.equal(buildChiefScene({ compartment: 'shared', snapshot: SNAP() }).compartment, 'company');
  assert.deepEqual(sc.quick.map(q => [q.id, q.label]), [['ch-morning-triage', '아침 점검'], ['ch-inquiry-draft', '문의 답장 초안'], ['ch-research-brief', '경쟁사와 공모전 조사'],
    ['ch-brand-homepage', '브랜딩과 홈페이지 초안']]);
  const company = buildChiefScene({ compartment: 'company', snapshot: SNAP() });
  assert.deepEqual(company.quick, [...sc.quick, {id:'ch-mail-brief',label:'메일 비서'}], '메일 비서는 회사에만 보인다');
  assert.deepEqual(P.TEMPLATE_IDS.map(id => P.TEMPLATES[id].label), company.quick.map(q => q.label), '본체 빠른 시작 이름과 같다');
  assert.deepEqual(['일상·취향', '업무·강점', '민감', undefined, '다른 값'].map(sensitivityLabel), ['일상과 취향', '업무와 강점', '민감 자료', '민감 자료', '민감 자료']);
  assert.equal(sc.aggregates, '최근 14일 방문 4회, 완료 2건');
  assert.deepEqual([CHIEF_TEXT.acknowledge, CHIEF_TEXT.exportLabel, CHIEF_TEXT.waiting, CHIEF_TEXT.interrupted], ['결과 확인 완료', '성능 측정 초안 저장', '기능에 맡겼습니다', '중단됨']);
});

test('편집 분: 이웃한 활동 사이가 60초 이하인 구간만 더하고 소수 둘째 자리로 낸다', () => {
  assert.equal(editMinutes([]), 0);
  assert.equal(editMinutes([0]), 0);
  assert.equal(editMinutes([0, 30000, 60000]), 1);
  assert.equal(editMinutes([0, 61000, 70000]), 0.15, '60초 넘는 무입력은 뺀다');
  assert.equal(editMinutes([10000, 0, 20000]), 0.33, '차례가 섞여도 정렬한다');
});

/* ════════════ 3. 실제 DOM(작은 DOM) ════════════ */

const flush = async (n = 6) => { for (let i = 0; i < n; i++) await new Promise(r => setTimeout(r, 2)); };
function fakeApi(active, extra = {}) {
  const calls = [];
  const api = {
    calls, active,
    snapshot: async input => { calls.push(['snapshot', input]); return SNAP(api.active); },
    // 실제 본체처럼 세운 계획은 다음 snapshot의 active로 돌아온다
    plan: async input => { calls.push(['plan', input]); api.active = STATES.plan.run; return { ok: true, run: STATES.plan.run }; },
    approvePlan: async input => { calls.push(['approvePlan', input]); return { ok: true, run: STATES.progress.run }; },
    decideGate: async input => { calls.push(['decideGate', input]); return api.gateReply ? api.gateReply(input) : { ok: true, run: STATES.progress.run }; },
    acknowledgeOutcome: async input => { calls.push(['acknowledgeOutcome', input]); return { ok: true, run: run('outcome_acknowledged', [step({ status: 'outcome_acknowledged' })]) }; },
    cancel: async input => { calls.push(['cancel', input]); return { ok: true, run: run('cancelled', [step({ status: 'cancelled' })]), handedOff: 1, message: '이미 넘긴 작업 1건은 계속될 수 있습니다.' }; },
    recordReviewMetrics: async input => { calls.push(['recordReviewMetrics', input]); return { ok: true, counted: true }; },
    exportBenchmarkDraft: async input => { calls.push(['exportBenchmarkDraft', input]); return { ok: true, draft: { 과업ID: 'ch-morning-triage' } }; },
    wipe: async input => { calls.push(['wipe', input]); return { ok: true }; },
    onProgress: () => () => {},
    ...extra,
  };
  api.count = name => calls.filter(c => c[0] === name).length;
  return api;
}
/* navResult: 본체 화면이 방을 실제로 열었는지(orb-face의 chief-navigate 답). 기본은 열었다(true) */
async function mount(t, api, { navResult = true } = {}) {
  const { window, document } = createMiniWindow();
  const opener = document.createElement('button');
  opener.textContent = '솔리오 치프 열기';
  const host = document.createElement('div');
  document.body.append(opener, host);
  opener.focus();
  const navs = [];
  let closed = 0;
  const room = mountSolioChief({ doc: document, api, host, onClose: () => { closed++; }, onNavigateFeature: x => { navs.push(x); return navResult; } });
  assert.equal(room.open(), true);
  await flush();
  t.after(() => room.dispose());
  const buttons = () => [...host.querySelectorAll('button')];
  const byText = text => buttons().find(b => b.textContent === text) || null;
  return { window, document, host, opener, room, navs, closed: () => closed, buttons, byText, text: () => host.textContent };
}

test('치프의 메일 할 일은 회사에서만 보여 주고 업무 수행 기록을 남기지 않고 이동한다',async t=>{
  const snapshot=async({compartment})=>({...SNAP(null),compartment,mailFollowups:[{departmentId:'ops001',departmentName:'영업부',open:3,due:1,overdue:2},{departmentId:'ops002',departmentName:'운영부',open:3,due:1,overdue:2}]});
  const api=fakeApi(null,{snapshot});
  const m=await mount(t,api);
  const label='영업부 메일 할 일 3건, 마감 임박 1건, 기한 지남 2건 (치프 할 일 필터에서 확인)';
  assert.ok(m.byText(label.replace('영업부','운영부')));
  assert.ok(m.byText(label));
  m.byText('개인 공간').click();await flush();
  assert.equal(m.byText(label),null);
  m.byText('회사 공간').click();await flush();
  m.byText(label).click();await flush();
  assert.deepEqual(m.navs,[{capability:'auto-reply',departmentId:'ops001'}]);
  assert.equal(api.count('recordReviewMetrics'),0);
});

test('DOM: 열 때 방 진입(enter_room)으로 부르고, 빈 상태에 목표 칸 · 작업 영역 · 빠른 시작 3종을 그린다', async t => {
  const api = fakeApi(null);
  const m = await mount(t, api);
  const first = api.calls.find(c => c[0] === 'snapshot')[1];
  assert.deepEqual([first.compartment, first.reason, /^[A-Za-z0-9_-]{8,80}$/.test(first.roomSessionId)], ['company', 'enter_room', true]);
  assert.ok(m.host.querySelector('.sc.sc-room'));
  assert.ok(m.host.querySelector('textarea.sc-goal'));
  for (const label of ['솔리오 치프', '개인 공간', '회사 공간', '아침 점검', '문의 답장 초안', '경쟁사와 공모전 조사', '계획 만들기', '최근 14일 방문 4회, 완료 2건', '기록 지우기']) assert.ok(m.text().includes(label), label);
  assert.deepEqual([...m.host.querySelectorAll('.sc-quick .sc-jelly')].map(b => b.textContent), ['아침 점검', '문의 답장 초안', '경쟁사와 공모전 조사', '브랜딩과 홈페이지 초안', '메일 비서']);
  clean(m.text(), 'empty DOM');
  // 빠른 시작은 그 빠른 시작 하나로 계획한다
  m.byText('아침 점검').click();
  await flush();
  assert.deepEqual(api.calls.find(c => c[0] === 'plan')[1].template, 'ch-morning-triage');
  assert.ok(m.text().includes('실행 계획') && m.text().includes('이대로 실행'));
  clean(m.text(), 'plan DOM');
});

test('DOM: 10개 상태 모두 금지어 0건으로 그리고 상태별 핵심 문구 · 단추가 있다', async t => {
  const expectText = {
    plan: ['실행 계획', '이대로 실행', '취소', '실행 전 확인', '업무와 강점'], progress: ['진행 중', '완료', '진행 중'], waiting: ['기능에 맡겼습니다', '그 방에서 확인'],
    interrupted: ['중단됨', '마친 단계의 결과물', '경쟁사 방 열기', '새 목표'], approval: ['실행 전 확인', '받는 사람', '본문', '지금 메일 보내기', '이번엔 건너뛰기', '민감 자료', '다른 사람의 글 포함'],
    outcome_unknown: ['보냈는지 확인하지 못했습니다', '결과 확인 완료'], completed: ['결과 한 장', '핵심 결론', '결과물 열기', '다음 할 일', '그대로 쓰기', '성능 측정 초안 저장'],
    failed: ['일부 단계를 마치지 못했습니다', CHIEF_CODE_TEXT.CHIEF_RECIPIENT_MISMATCH, '경쟁사 방 열기'],
  };
  for (const [name, words] of Object.entries(expectText)) {
    const m = await mount(t, fakeApi(STATES[name].run));
    for (const w of words) assert.ok(m.text().includes(w), `${name}: ${w}`);
    clean(m.text(), name);
    for (const b of m.buttons()) clean(b.getAttribute('aria-label') || '', name + ' aria');
  }
  // 로그인 바뀜: 본체가 AUTH_CHANGED로 답하면 다른 계정 기록 없이 안내만
  const m = await mount(t, fakeApi(null, { snapshot: async () => ({ ok: false, code: 'AUTH_CHANGED' }) }));
  assert.ok(m.text().includes('로그인이 바뀌었습니다'));
  assert.equal(m.host.querySelector('.sc-card'), null);
  clean(m.text(), 'auth');
});

test('DOM: 확인 카드가 서면 기본 초점은 「이번엔 건너뛰기」이고, 누르는 즉시 두 단추가 잠겨 두 번 눌러도 한 번만 처리한다', async t => {
  const api = fakeApi(STATES.approval.run);
  let release;
  api.gateReply = () => new Promise(r => { release = () => r({ ok: true, run: run('cancelled', [step({ status: 'completed' }), mailCard({ status: 'skipped', approval: null })]) }); });
  const m = await mount(t, api);
  const skip = m.host.querySelector('[data-sc-skip]');
  assert.equal(skip.textContent, '이번엔 건너뛰기');
  assert.equal(m.document.activeElement, skip, '기본 초점');
  const acts = [...m.host.querySelectorAll('.sc-card-acts button')].map(b => b.textContent);
  assert.deepEqual(acts, ['이번엔 건너뛰기', '지금 메일 보내기'], '부정 단추가 먼저');
  skip.click();
  skip.click();
  m.host.querySelector('[data-sc-skip]').click();
  m.byText('지금 메일 보내기').click();
  const locked = [...m.host.querySelectorAll('[data-fx-act="gate"]')];
  assert.ok(locked.length === 2 && locked.every(b => b.disabled && b.getAttribute('aria-disabled') === 'true'), '누른 즉시 잠금');
  assert.equal(api.count('decideGate'), 1);
  const sent = api.calls.find(c => c[0] === 'decideGate')[1];
  assert.deepEqual([sent.decision, sent.approvalToken, sent.stepId, sent.runId, sent.planVersion, sent.compartment], ['skip', 'tok-mail-1', 's2', RUN_ID, 1, 'company']);
  // 처리 중에는 Escape로 닫지 않는다
  m.host.querySelector('.sc').dispatchEvent(new MiniKeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
  assert.equal(m.room.isOpen(), true);
  release();
  await flush();
  assert.equal(api.count('decideGate'), 1);
});

test('DOM: 행동별 긍정 단추(파일 정리 · 주의 모드 초안)와 긴 대상 카드를 자르지 않고 그린다', async t => {
  const files = await mount(t, fakeApi(run('awaiting_approval', [filesCard()])));
  assert.ok(files.byText('선택한 파일 정리하기'));
  assert.equal(files.host.querySelectorAll('.sc-files li').length, 80);
  assert.ok(files.text().includes('정리할 파일 80개'));
  assert.equal(files.document.activeElement, files.host.querySelector('[data-sc-skip]'));
  const draft = await mount(t, fakeApi(run('awaiting_approval', [draftCard()], { caution: true })));
  assert.ok(draft.byText('초안 만들기'));
  assert.ok(draft.text().includes('주의 모드로 진행합니다'));
  assert.ok(draft.text().includes('초안만 만들고 보내거나 정리하지 않습니다.'));
  const api = fakeApi(STATES.approval.run);
  const mail = await mount(t, api);
  assert.equal(mail.host.querySelector('.sc-pre').textContent, LONG_BODY);
  assert.ok([...mail.host.querySelectorAll('.sc-val')].some(n => n.textContent === LONG_TO));
  mail.byText('지금 메일 보내기').click();
  await flush();
  assert.equal(api.calls.find(c => c[0] === 'decideGate')[1].decision, 'approve');
});

test('DOM: 결과 확인 완료 · 성능 측정 초안 저장 · 결과물 열기 · 취소가 맞는 본체 진입점을 부른다', async t => {
  const a = fakeApi(STATES.outcome_unknown.run);
  const m1 = await mount(t, a);
  m1.byText('결과 확인 완료').click();
  await flush();
  assert.deepEqual(a.calls.find(c => c[0] === 'acknowledgeOutcome')[1].runId, RUN_ID);
  const b = fakeApi(STATES.completed.run);
  const saved = [];
  const blobKeep = globalThis.Blob, urlKeep = globalThis.URL.createObjectURL;
  globalThis.Blob = class { constructor(parts) { saved.push(parts.join('')); } };
  globalThis.URL.createObjectURL = () => 'blob:x';
  t.after(() => { globalThis.Blob = blobKeep; globalThis.URL.createObjectURL = urlKeep; });
  const m2 = await mount(t, b);
  m2.byText('성능 측정 초안 저장').click();
  await flush();
  assert.equal(b.count('exportBenchmarkDraft'), 1);
  assert.equal(JSON.parse(saved[0]).과업ID, 'ch-morning-triage');
  assert.ok(m2.text().includes('성능 측정 초안을 저장했습니다.'));
  m2.byText('그대로 쓰기').click();
  await flush();
  const adopt = b.calls.find(c => c[0] === 'recordReviewMetrics' && c[1].event === 'adopted_without_edit')[1];
  assert.equal(typeof adopt.humanEditMinutes, 'number');
  m2.byText('공모전 조사관 방 열기').click();
  await flush();
  assert.deepEqual(m2.navs, [{ capability: 'contests', departmentId: 'dplan01' }]);
  assert.ok(b.calls.some(c => c[0] === 'recordReviewMetrics' && c[1].event === 'opened_artifact'));
  assert.equal(m2.room.isOpen(), false, '방을 옮기면 닫는다');
  const c = fakeApi(STATES.plan.run);
  const m3 = await mount(t, c);
  m3.byText('취소').click();
  await flush();
  assert.equal(c.count('cancel'), 1);
  assert.ok(m3.text().includes('이미 넘긴 작업 1건은 계속될 수 있습니다.'));
});

test('DOM: 승인이 실패하면 진행 화면에 머물지 않고 바로 계획 화면으로 돌아온다(UI A1)', async t => {
  let release;
  const api = fakeApi(STATES.plan.run, { approvePlan: async () => ({ ok: false, code: 'STALE_PLAN' }) });
  const m = await mount(t, api);
  // 승인 뒤 다시 읽기를 붙잡아 두어도 계획 화면이 먼저 보인다
  api.snapshot = () => new Promise(r => { release = () => r(SNAP(api.active)); });
  m.byText('이대로 실행').click();
  await flush();
  assert.ok(m.byText('이대로 실행'), '계획 화면');
  release?.();
  await flush();
});

test('DOM: 본체 오류는 코드 대신 고정 안내 문장으로 보이고, Escape로 닫으면 초점이 연 단추로 돌아간다', async t => {
  const api = fakeApi(null, { plan: async () => ({ ok: false, code: 'CAPABILITY_OUT_OF_SCOPE_PHASE1', manual: P.MANUAL_GUIDE }) });
  const m = await mount(t, api);
  m.host.querySelector('textarea.sc-goal').value = '인스타그램에 게시해 줘';
  m.byText('계획 만들기').click();
  await flush();
  const alert = m.host.querySelector('.sc-alert');
  assert.equal(alert.textContent, P.MANUAL_GUIDE);
  assert.equal(alert.getAttribute('role'), 'alert');
  assert.doesNotMatch(m.text(), /CAPABILITY|PHASE1|_/);
  m.host.querySelector('textarea.sc-goal').value = '';
  m.byText('계획 만들기').click();
  await flush();
  assert.equal(m.host.querySelector('.sc-alert').textContent, CHIEF_CODE_TEXT.CHIEF_GOAL_INVALID);
  m.host.querySelector('.sc').dispatchEvent(new MiniKeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
  assert.equal(m.room.isOpen(), false);
  assert.equal(m.closed(), 1);
  assert.equal(m.document.activeElement, m.opener, '초점 복귀');
});

test('DOM: 작업 영역을 바꾸면 그 공간 기준으로 다시 방 진입을 부르고, 기록 지우기는 지금 공간 확인 열쇠만 넘긴다', async t => {
  const api = fakeApi(null);
  const m = await mount(t, api);
  m.byText('개인 공간').click();
  await flush();
  const last = api.calls.filter(c => c[0] === 'snapshot').at(-1)[1];
  assert.deepEqual([last.compartment, last.reason], ['personal', 'enter_room']);
  m.byText('기록 지우기').click();
  await flush();
  assert.ok(m.text().includes('원본 업무 파일과 각 부서 기능의 결과물은 지우지 않으니'));
  m.byText('이 공간의 기록 지우기').click();
  await flush();
  assert.deepEqual(api.calls.find(c => c[0] === 'wipe')[1].scope, 'compartment');
  assert.equal(api.calls.find(c => c[0] === 'wipe')[1].confirmToken, 'ct');
  assert.equal(api.calls.find(c => c[0] === 'wipe')[1].compartment, 'personal');
  clean(m.text(), 'wipe');
});

test('DOM: 지우기는 앞서 나간 읽기를 먼저 버려, 늦게 온 지우기 전 답이 지운 화면을 되살리지 않는다(통합 합류 설계 5-6절)', async t => {
  let push, late, wiped, hold = false;
  const api = fakeApi(null, {
    snapshot: async input => { api.calls.push(['snapshot', input]); return hold ? new Promise(r => { late = r; }) : SNAP(null); },
    wipe: async input => { api.calls.push(['wipe', input]); return new Promise(r => { wiped = r; }); },
    onProgress: cb => { push = cb; return () => {}; },
  });
  const m = await mount(t, api), title = STATES.progress.run.steps[0].title;
  m.byText('기록 지우기').click();
  await flush();
  hold = true;
  push({ compartment: api.calls.at(-1)[1].compartment }); // 본체의 진행 알림이 부른 읽기가 아직 돌아오지 않았다
  await flush();
  assert.equal(typeof late, 'function');
  m.byText('이 공간의 기록 지우기').click();
  await flush();
  assert.equal(api.count('wipe'), 1);
  late(SNAP(STATES.progress.run));
  await flush();
  assert.ok(!m.text().includes(title), '지우기 전의 실행이 다시 서지 않는다');
  hold = false;
  wiped({ ok: true });
  await flush();
  assert.ok(m.text().includes(CHIEF_TEXT.wiped) && !m.text().includes(title));
});

test('DOM: 지우기가 거절되면 쓰던 목표가 남고, 지우면 비워진다', async t => {
  let answer = { ok: false, code: 'DATA_DELETING' };
  const api = fakeApi(null, { wipe: async input => { api.calls.push(['wipe', input]); return answer; } });
  const m = await mount(t, api), goal = () => m.host.querySelector('textarea.sc-goal');
  goal().value = '새 메뉴 소개 글 쓰기';
  const press = async () => { m.byText('기록 지우기').click(); await flush(); m.byText('이 공간의 기록 지우기').click(); await flush(); };
  await press();
  assert.equal(goal().value, '새 메뉴 소개 글 쓰기'); assert.ok(!m.text().includes(CHIEF_TEXT.wiped));
  answer = { ok: true };
  await press();
  assert.equal(goal().value, ''); assert.ok(m.text().includes(CHIEF_TEXT.wiped));
});

/* ════════════ 3-2. 1차 교차 검수 지적 회귀 ════════════ */

test('문구: 수정 후 사용 단추 · 파일 정리 진행과 미확정 안내가 확정 문구로 갈리고 금지어가 0건이다', () => {
  assert.equal(CHIEF_TEXT.edited, '수정 후 사용');
  assert.equal(stepStatusSay('dispatching', 'auto-reply'), '보내는 중');
  assert.equal(stepStatusSay('dispatching', 'harness-clean'), '정리하는 중');
  const mailOnly = [mailCard({ status: 'outcome_unknown', error: 'OUTCOME_UNKNOWN', approval: null })];
  const filesOnly = [{ ...filesCard(), status: 'outcome_unknown', error: 'OUTCOME_UNKNOWN', approval: null }];
  assert.deepEqual(unknownSay(mailOnly), { title: '보냈는지 확인하지 못했습니다', lead: '보낸편지함에서 직접 확인해 주세요.' });
  assert.deepEqual(unknownSay(filesOnly), { title: '정리했는지 확인하지 못했습니다', lead: '대상 폴더에서 직접 확인해 주세요.' });
  assert.deepEqual(unknownSay([...mailOnly, ...filesOnly]), { title: '실행 결과를 확인하지 못했습니다', lead: '해당 서비스에서 직접 확인해 주세요.' });
  assert.deepEqual(unknownSay([step({ status: 'outcome_unknown' })]).title, '실행 결과를 확인하지 못했습니다');
  assert.equal(stepErrorSay('OUTCOME_UNKNOWN', 'harness-clean'), '정리했는지 확인하지 못했습니다. 대상 폴더에서 직접 확인해 주세요.');
  assert.equal(stepErrorSay('OUTCOME_UNKNOWN', 'auto-reply'), CHIEF_STEP_ERROR.OUTCOME_UNKNOWN_MAIL);
  const sc = buildChiefScene({ snapshot: SNAP(), run: run('outcome_unknown', filesOnly, { canAcknowledge: true }) });
  assert.deepEqual([sc.unknownTitle, sc.unknownLead, sc.steps[0].error], ['정리했는지 확인하지 못했습니다', '대상 폴더에서 직접 확인해 주세요.', '']);
  const going = buildChiefScene({ snapshot: SNAP(), run: run('running', [{ ...filesCard(), status: 'dispatching', approval: null }]) });
  assert.equal(going.steps[0].statusLabel, '정리하는 중');
  for (const t of [...sceneTexts(sc), ...sceneTexts(going), CHIEF_TEXT.edited, CHIEF_TEXT.unknownFilesLead, CHIEF_TEXT.unknownAnyLead]) clean(t, 'new texts');
  // 대외 금지 낱말(「로그」는 기록이라는 뜻만 본다. 로그인 · 로그아웃은 금지 낱말이 아니다)
  const OUTSIDE_BANNED = /Claude\s*Code|Codex|프롬프트|API|로그(?!인|아웃)|모티프|에이전트|토큰|캐시|오리진|SYNK\s*엔터/u;
  for (const [where, v] of Object.entries({ CHIEF_TEXT, CHIEF_STEP_STATUS, CHIEF_CODE_TEXT, CHIEF_STEP_ERROR }))
    for (const t of values(v)) assert.doesNotMatch(t, OUTSIDE_BANNED, `${where}: ${t}`);
});

test('DOM: 기능에 맡긴 실행(예전 저장본의 결과 기다림)에도 새 목표 단추가 있어 목표 입력으로 돌아갈 수 있다', async t => {
  const m = await mount(t, fakeApi(STATES.waiting.run));
  assert.ok(m.text().includes('기능에 맡겼습니다'));
  assert.ok(!m.text().includes('24시간'), '기다림 한도를 말하지 않는다');
  const b = m.byText('새 목표');
  assert.ok(b);
  b.click();
  await flush();
  assert.ok(m.host.querySelector('textarea.sc-goal'), '목표 입력으로 돌아간다');
});

test('DOM: 그대로 쓰기는 사람 수정 시간 0분을 보내고, 수정 후 사용은 0이 아닌 시간을 보낸다', async t => {
  const a = fakeApi(STATES.completed.run);
  const m = await mount(t, a);
  assert.ok(m.byText('수정 후 사용'));
  m.host.querySelector('.sc').dispatchEvent(new MiniKeyboardEvent('keydown', { key: 'a', bubbles: true }));
  m.byText('그대로 쓰기').click();
  await flush();
  const adopt = a.calls.find(c => c[0] === 'recordReviewMetrics' && c[1].event === 'adopted_without_edit')[1];
  assert.equal(adopt.humanEditMinutes, 0);
  const b = fakeApi(STATES.completed.run);
  const m2 = await mount(t, b);
  m2.byText('수정 후 사용').click();
  await flush();
  const edited = b.calls.find(c => c[0] === 'recordReviewMetrics' && c[1].event === 'edited')[1];
  assert.ok(edited.humanEditMinutes >= 0.01, String(edited.humanEditMinutes));
  clean(m2.text(), 'completed');
});

test('DOM: 작업 영역을 바꾸면 알림 · 지우기 패널을 초기화하고, 진행 중 실행이면 상태 갱신을 다시 시작한다', async t => {
  const keep = globalThis.setTimeout;
  // 3초 갱신 주기를 시험에서는 바로 돌린다
  globalThis.setTimeout = (fn, ms, ...rest) => keep(fn, ms >= 3000 ? 5 : ms, ...rest);
  t.after(() => { globalThis.setTimeout = keep; });
  const api = fakeApi(null, {
    snapshot: async input => { api.calls.push(['snapshot', input]); return SNAP(input.compartment === 'personal' ? STATES.progress.run : null); },
  });
  const m = await mount(t, api);
  m.byText('기록 지우기').click();
  await flush();
  m.byText('이 공간의 기록 지우기').click();
  await flush();
  assert.ok(m.text().includes('기록을 지웠습니다.'));
  m.byText('기록 지우기').click();
  await flush();
  assert.ok(m.byText('이 공간의 기록 지우기'));
  m.byText('개인 공간').click();
  await flush(10);
  assert.ok(!m.text().includes('기록을 지웠습니다.'), '알림 초기화');
  assert.equal(m.byText('이 공간의 기록 지우기'), null, '지우기 패널 초기화');
  await flush(20);
  const polls = api.calls.filter(c => c[0] === 'snapshot' && c[1].compartment === 'personal' && c[1].reason === 'poll');
  assert.ok(polls.length >= 1, '진행 중 실행의 상태 갱신을 다시 시작한다');
  m.room.close();
  assert.equal(shouldPoll(STATES.progress.run), true);
  assert.equal(shouldPoll(STATES.completed.run), false);
  // 맡긴 단계는 끝난 단계라 결과 미확정과 함께여도 상태 갱신을 이어 받지 않는다(5회차 기획 판단)
  assert.equal(shouldPoll(run('outcome_unknown', [step({ status: 'submitted' }), mailCard({ status: 'outcome_unknown', approval: null })])), false, '맡김이 남은 결과 미확정');
  assert.equal(shouldPoll(STATES.outcome_unknown.run), false);
  assert.equal(shouldPoll(null), false);
});

test('DOM: 대화 창이 cancel 없이 브라우저에서 바로 닫혀도(close 이벤트) 한 번만 정리하고 onClose를 부른다', async t => {
  const { document } = createMiniWindow();
  let closed = 0;
  const room = mountSolioChief({ doc: document, api: fakeApi(STATES.progress.run), onClose: () => { closed++; } });
  t.after(() => room.dispose());
  assert.equal(room.open(), true);
  await flush();
  assert.equal(room.isOpen(), true);
  room.element.dispatchEvent(new MiniEvent('close'));
  assert.equal(room.isOpen(), false);
  room.element.dispatchEvent(new MiniEvent('close'));
  assert.equal(closed, 1, '두 번 닫혀도 한 번만');
  assert.equal(room.open(), true, '다시 열 수 있다');
  await flush();
  room.close();
  assert.equal(closed, 2);
});

test('DOM: 방을 다시 열 때 진행 중 실행이 없으면 아직 채택하지 않은 최근 완료 결과를 이어 보여 주고, 새 목표로 넘긴 결과는 다시 띄우지 않는다', async t => {
  const done = run('completed', [step({ status: 'completed', summary: '공모전 후보 2건' })], { brief: BRIEF, template: 'ch-morning-triage', canExport: false, completedArtifacts: BRIEF.artifacts });
  const api = fakeApi(null, { snapshot: async input => { api.calls.push(['snapshot', input]); return SNAP(null, { recent: [done] }); } });
  const m = await mount(t, api);
  assert.ok(m.text().includes('결과 한 장'));
  assert.equal(m.byText('성능 측정 초안 저장'), null, '사람 수정 시간을 재기 전에는 내보내기 단추가 없다');
  m.byText('새 목표').click();
  await flush();
  m.room.close();
  m.room.open();
  await flush();
  assert.ok(m.host.querySelector('textarea.sc-goal'), '새 목표로 넘긴 결과는 다시 띄우지 않는다');
});

/* ════════════ 4. CSS 정본 ════════════ */

test('CSS: 순흑 지면 · 1px 헤어라인 · 젤리 알약 줄바꿈 · 768px 이하 세로 타임라인 · 움직임 줄이기 · 밑줄 · 형광펜 · 장식 무늬 0건', () => {
  const css = fs.readFileSync(new URL('../renderer/solio-chief.css', import.meta.url), 'utf8');
  const agendaCss = fs.readFileSync(new URL('../renderer/solio-agenda.css', import.meta.url), 'utf8');
  const entry = fs.readFileSync(new URL('../renderer/index.html', import.meta.url), 'utf8');
  assert.match(entry, /href="\.\/solio-agenda\.css">\s*<link rel="stylesheet" href="\.\/solio-chief\.css">/);
  assert.doesNotMatch(css, /@import/);
  const body = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const extra = agendaCss.replace(/\/\*[\s\S]*?\*\//g, '');
  assert.doesNotMatch(extra, /underline|text-decoration-line|wavy|<mark|(?<![-\w])mark\b|highlight|gradient|background-image|url\(|text-shadow|drop-shadow|filter:|blur\(|@keyframes|animation:(?!none)/i);
  const cancelled = /\.sc \.ag-item-btn\[data-cancelled="true"\] \.ag-item-title\{[^}]*text-decoration:line-through\s*\}/;
  assert.match(extra, cancelled);
  assert.doesNotMatch(extra.replace(cancelled,''), /text-decoration:(?!none)/);
  assert.match(body, /\.sc\{[^}]*background:#000;/, '순흑 지면');
  assert.match(body, /dialog\.sc::backdrop\{background:#000\}/);
  assert.match(body, /border-top:1px solid var\(--hair\)/, '1px 헤어라인');
  assert.match(body, /\.sc \.oss-track,\.sc \.sc-quick\{display:flex;flex-wrap:wrap;/, '젤리 알약 줄바꿈');
  assert.match(body, /\.sc \.sc-row\{display:flex;flex-wrap:wrap;/);
  assert.match(body, /\.sc \.sc-card-acts\{display:flex;flex-wrap:wrap;/);
  const narrow = /@media \(max-width:768px\)\{([\s\S]*?)\n\}/.exec(body);
  assert.ok(narrow, '768px 이하 규칙');
  assert.match(narrow[1], /\.sc \.sc-steps\{display:flex;flex-direction:column;/, '세로 타임라인');
  const reduced = /@media \(prefers-reduced-motion:reduce\)\{([\s\S]*?)\n\}/.exec(body);
  assert.ok(reduced);
  assert.match(reduced[1], /transition:none !important;animation:none !important/);
  assert.match(body, /\.sc \.sc-shell\{[^}]*overflow-x:hidden/, '가로 넘침 막기');
  assert.match(body, /\.sc \.sc-val\{[^}]*overflow-wrap:anywhere/, '긴 대상 줄바꿈');
  assert.match(body, /\.sc \.sc-pre\{[^}]*white-space:pre-wrap;overflow-wrap:anywhere;max-height:240px;overflow:auto/);
  assert.doesNotMatch(body, /underline|text-decoration-line|wavy|<mark|\bmark\b|highlight/i, '밑줄 · 형광펜');
  assert.doesNotMatch(body, /gradient|background-image|url\(|text-shadow|drop-shadow|filter:|blur\(|@keyframes|animation:(?!none)/i, '장식 무늬 · 글로우 · 움직임 장식');
  assert.doesNotMatch(body, /text-decoration:(?!none)/);
  for (const sel of ['.sc', '.sc-room', '.sc-steps', '.sc-card', '.sc-quick', '.sc-pill', '.sc-ghost']) assert.ok(body.includes(sel), sel);
});

/* ════════════ 3-3. 2차 교차 검수 지적 회귀 ════════════ */

test('문구: 넘기는 중과 결과 미확정은 초안 · 파일 정리 · 메일 발송을 갈라 말하고, 일반 미확정 안내는 메일 전용 문구가 아니다(A4 · CA2 · CB3)', () => {
  assert.equal(stepStatusSay('dispatching', 'auto-reply', 'draft'), '초안 만드는 중');
  assert.equal(stepStatusSay('dispatching', 'harness-clean', 'irreversible'), '정리하는 중');
  assert.equal(stepStatusSay('dispatching', 'auto-reply', 'irreversible'), '보내는 중');
  assert.equal(CHIEF_CODE_TEXT.OUTCOME_UNKNOWN, '작업이 완료되었는지 확인하지 못했습니다. 해당 서비스에서 직접 확인해 주세요.');
  assert.equal(stepErrorSay('OUTCOME_UNKNOWN', 'auto-reply', 'draft'), CHIEF_CODE_TEXT.OUTCOME_UNKNOWN, '초안은 일반 안내');
  assert.equal(stepErrorSay('OUTCOME_UNKNOWN', 'competitors', 'read'), CHIEF_CODE_TEXT.OUTCOME_UNKNOWN);
  const draftUnknown = [{ ...draftCard(), status: 'outcome_unknown', error: 'OUTCOME_UNKNOWN', approval: null }];
  assert.deepEqual(unknownSay(draftUnknown), { title: '실행 결과를 확인하지 못했습니다', lead: '해당 서비스에서 직접 확인해 주세요.' }, '자동 답장 초안도 메일 발송 문구를 쓰지 않는다');
  const going = buildChiefScene({ snapshot: SNAP(), run: run('running', [{ ...draftCard(), status: 'dispatching', approval: null }]) });
  assert.equal(going.steps[0].statusLabel, '초안 만드는 중');
  for (const t of [CHIEF_TEXT.dispatchingDraft, CHIEF_STEP_ERROR.OUTCOME_UNKNOWN_MAIL, ...sceneTexts(going)]) clean(t, 'dispatch texts');
});

test('문구: 결론 · 다음 할 일에 가운뎃점이나 줄표만 있으면 글을 지우지 않고 순화한다(CA3)', () => {
  assert.equal(safeText('가격·조건이 바뀌었습니다'), '가격, 조건이 바뀌었습니다');
  assert.equal(safeText('마감은 12–15일'), '마감은 12~15일');
  assert.equal(safeText('경쟁사 — 가격 확인'), '경쟁사, 가격 확인');
  assert.equal(safeText('토큰·요약', '대체'), '확인 값, 요약', '금지 낱말은 평범한 말로 바꾼다(UI CA1)');
  const sc = buildChiefScene({ snapshot: SNAP(), run: run('completed', [step({ status: 'completed' })], { brief: { ...BRIEF, conclusion: '가격·조건 변화 2건', checklist: ['12–15일 사이 마감 확인'] } }) });
  assert.deepEqual([sc.brief.conclusion, sc.brief.checklist], ['가격, 조건 변화 2건', ['12~15일 사이 마감 확인']]);
});

test('장면 · DOM: 로그인이 바뀌면 이전 계정의 14일 집계와 기록 지우기를 숨기고 잠시 뒤 새 계정 기준으로 다시 연다(A1 · CA4)', async t => {
  const sc = buildChiefScene({ snapshot: SNAP(), auth: true, run: STATES.completed.run });
  assert.equal(sc.foot, null);
  assert.equal(sc.aggregates, '');
  const keep = globalThis.setTimeout;
  globalThis.setTimeout = (fn, ms, ...rest) => keep(fn, ms === 1200 ? 5 : ms, ...rest);
  t.after(() => { globalThis.setTimeout = keep; });
  let authed = true;
  const api = fakeApi(STATES.completed.run, { snapshot: async input => { api.calls.push(['snapshot', input]); return SNAP(api.active); } });
  const m = await mount(t, api);
  assert.ok(m.text().includes('최근 14일'));
  m.byText('기록 지우기').click();
  await flush();
  // 결과 기록 요청에 로그인 바뀜이 돌아온다
  api.recordReviewMetrics = async input => { api.calls.push(['recordReviewMetrics', input]); return { ok: false, code: 'AUTH_CHANGED' }; };
  api.snapshot = async input => { api.calls.push(['snapshot', input]); return authed ? { ok: false, code: 'AUTH_CHANGED' } : SNAP(null); };
  m.byText('그대로 쓰기').click();
  await flush(3);
  assert.ok(m.text().includes('로그인이 바뀌었습니다'));
  for (const gone of ['최근 14일', '기록 지우기', '이 공간의 기록 지우기', '결과 한 장']) assert.ok(!m.text().includes(gone), gone);
  assert.equal(m.host.querySelector('.sc-foot'), null);
  const before = api.calls.filter(c => c[0] === 'snapshot' && c[1].reason === 'enter_room').length;
  authed = false;
  await flush(10);
  assert.ok(api.calls.filter(c => c[0] === 'snapshot' && c[1].reason === 'enter_room').length > before, '1.2초 뒤 방 진입을 다시 부른다');
  assert.ok(!m.text().includes('로그인이 바뀌었습니다') && m.host.querySelector('textarea.sc-goal'), '새 계정 기준 빈 상태');
});

test('DOM: 결과 기다리는 중에 새 목표로 가린 실행도 완료되면 결과 한 장이 다시 보인다(CA1)', async t => {
  const waiting = STATES.waiting.run;
  const done = run('completed', [step({ status: 'completed' })], { brief: BRIEF });
  let cur = waiting;
  const api = fakeApi(null, { snapshot: async input => { api.calls.push(['snapshot', input]); return SNAP(cur.status === 'completed' ? null : cur, { recent: [cur] }); } });
  const m = await mount(t, api);
  m.byText('새 목표').click();
  await flush();
  await m.room.refresh();
  assert.ok(m.host.querySelector('textarea.sc-goal'), '같은 상태면 가린 채로 둔다');
  cur = done;
  await m.room.refresh();
  assert.ok(m.text().includes('결과 한 장'), '상태가 바뀌면 다시 보인다');
});

test('DOM: 「이대로 실행」 전 계획 화면은 3초마다 다시 그리지 않는다(A2)', async t => {
  assert.equal(shouldPoll(STATES.plan.run), false);
  assert.equal(shouldPoll(STATES.plan.run, true), true);
  const keep = globalThis.setTimeout;
  globalThis.setTimeout = (fn, ms, ...rest) => keep(fn, ms >= 3000 ? 2 : ms, ...rest);
  t.after(() => { globalThis.setTimeout = keep; });
  const api = fakeApi(STATES.plan.run);
  const m = await mount(t, api);
  await flush(20);
  assert.equal(api.calls.filter(c => c[0] === 'snapshot' && c[1].reason === 'poll').length, 0);
  assert.ok(m.text().includes('이대로 실행'));
});

test('DOM: 계획을 만드는 중(busy)에는 확인 카드 단추가 잠기고, 확인 처리 중에는 닫기 · 취소 · 기록 지우기도 잠긴다(A3)', async t => {
  const api = fakeApi(STATES.approval.run);
  let release;
  api.gateReply = () => new Promise(r => { release = () => r({ ok: true, run: STATES.progress.run }); });
  const m = await mount(t, api);
  m.host.querySelector('[data-sc-skip]').click();
  for (const text of ['닫기', '취소', '기록 지우기']) { const b = m.byText(text); assert.ok(b && b.disabled, text); b.click(); }
  await flush();
  assert.equal(m.room.isOpen(), true, '처리 중에는 닫히지 않는다');
  assert.deepEqual([api.count('cancel'), api.count('decideGate')], [0, 1]);
  release();
  await flush();
  const sc = buildChiefScene({ ...STATES.approval, busy: true });
  assert.equal(sc.busy, true);
  const b = fakeApi(STATES.approval.run);
  let hold;
  b.cancel = () => new Promise(r => { hold = r; });
  const m2 = await mount(t, b);
  m2.byText('취소').click();
  await flush(2);
  assert.ok([...m2.host.querySelectorAll('[data-fx-act="gate"]')].every(x => x.disabled), 'busy 동안 확인 카드 잠금');
  m2.host.querySelector('[data-sc-skip]').click();
  assert.equal(b.count('decideGate'), 0);
  hold({ ok: true });
  await flush();
});

test('DOM: 목표 글상자는 라벨과 for · id로 이어진다(A6)', async t => {
  const m = await mount(t, fakeApi(null));
  const input = m.host.querySelector('textarea.sc-goal');
  assert.equal(input.id, 'sc-goal-input');
  assert.equal(m.host.querySelector('label.sc-h2').getAttribute('for'), 'sc-goal-input');
});

test('DOM: 수정 후 사용 시간은 자리를 오래 비워도 부풀지 않고, 자리 옮기기 키는 편집으로 세지 않는다(A5 · CA5)', async t => {
  const realNow = Date.now;
  t.after(() => { Date.now = realNow; });
  let clock = realNow();
  Date.now = () => clock;
  const a = fakeApi(STATES.completed.run);
  const m = await mount(t, a);
  m.byText('자동 답장 비서 방 열기').click();
  clock += 60 * 60 * 1000; // 한 시간 비움
  m.room.open();
  await flush();
  const shell = m.host.querySelector('.sc');
  for (const key of ['Tab', 'ArrowDown', 'Shift', 'Tab']) { clock += 5000; shell.dispatchEvent(new MiniKeyboardEvent('keydown', { key, bubbles: true })); }
  m.byText('수정 후 사용').click();
  await flush();
  const edited = a.calls.find(c => c[0] === 'recordReviewMetrics' && c[1].event === 'edited')[1];
  assert.equal(edited.humanEditMinutes, 1, '한 시간 비운 것이 60분이 되지 않는다(다녀온 몫은 최대 1분)');
  // 자리 옮기기 키만 눌렀으면 편집 시간이 없다(최소값만)
  const b = fakeApi(STATES.completed.run);
  const m2 = await mount(t, b);
  const shell2 = m2.host.querySelector('.sc');
  for (const key of ['Tab', 'ArrowDown', 'Tab', 'PageDown']) { clock += 30000; shell2.dispatchEvent(new MiniKeyboardEvent('keydown', { key, bubbles: true })); }
  m2.byText('수정 후 사용').click();
  await flush();
  assert.equal(b.calls.find(c => c[0] === 'recordReviewMetrics' && c[1].event === 'edited')[1].humanEditMinutes, 0.01);
});

test('DOM: 확인 카드의 대상 원문은 고치지 않고 그대로 보이며, 화면 틀 문구는 금지어 0건이다(CB1)', async t => {
  const subject = '견적·납기 안내 토큰 발급 건';
  const r = run('awaiting_approval', [mailCard({ approval: { token: 'tok-raw', expiresAt: 1, planVersion: 1, positive: 'mail', targetSummary: { kind: 'mail', to: 'a@example.com', from: 'b@example.com', subject, body: '본문·원문' } } })]);
  const m = await mount(t, fakeApi(r));
  const vals = [...m.host.querySelectorAll('.sc-val')].map(n => n.textContent);
  assert.ok(vals.includes(subject), '제목 원문 그대로');
  assert.equal(m.host.querySelector('.sc-pre').textContent, '본문·원문');
  for (const b of m.buttons()) clean(b.textContent, 'button');
  for (const h of m.host.querySelectorAll('h3, .sc-k, .sc-note, dt')) clean(h.textContent, 'chrome');
});

test('DOM: 개인 공간으로 바꾸면 그 공간의 확인 열쇠로 기록을 지운다(CB4)', async t => {
  const api = fakeApi(null, { snapshot: async input => { api.calls.push(['snapshot', input]); return SNAP(null, { wipe: { compartmentToken: 'ct-' + input.compartment, memberToken: 'mt', pending: false } }); } });
  const m = await mount(t, api);
  m.byText('개인 공간').click();
  await flush();
  m.byText('기록 지우기').click();
  await flush();
  m.byText('이 공간의 기록 지우기').click();
  await flush();
  const w = api.calls.find(c => c[0] === 'wipe')[1];
  assert.deepEqual([w.compartment, w.confirmToken], ['personal', 'ct-personal']);
});

/* ════════════ 2단계(2A): 빠른 시작 · 방 이동 · 새 오류 문구 ════════════ */

test('2단계 문구: 빠른 시작 5종(앞 3종은 그대로), 새 단계 오류 문구가 확정 문구이고 금지어가 0건이다', () => {
  assert.deepEqual(CHIEF_QUICK_STARTS.map(q => q.id), [...P.TEMPLATE_IDS], '본체 빠른 시작과 같은 차례');
  assert.deepEqual(CHIEF_QUICK_STARTS.map(q => [q.id, q.label]), [['ch-morning-triage', '아침 점검'], ['ch-inquiry-draft', '문의 답장 초안'], ['ch-research-brief', '경쟁사와 공모전 조사'],
    ['ch-brand-homepage', '브랜딩과 홈페이지 초안'], ['ch-mail-brief', '메일 비서']]);
  for (const q of CHIEF_QUICK_STARTS) assert.equal(q.label, P.TEMPLATES[q.id].label, q.id);
  assert.deepEqual(Object.keys(CHIEF_FEATURE_LABEL).sort(), [...P.CAPABILITIES].sort(), '아이디어 정리 · 오늘 일감은 2B로 미뤘다');
  for (const cap of P.CAPABILITIES) assert.equal(CHIEF_FEATURE_LABEL[cap], P.LABELS[cap], cap);
  const NEW = {
    ABOUT_EMPTY: '소개 내용이 비어 있습니다. 해당 방에서 기본 소개를 먼저 적어 주세요.',
    NO_REFERENCES: '고른 참고 자료가 없습니다. 홈페이지 제작 방에서 참고 자료를 먼저 골라 주세요.',
    NO_DRAFT: '다듬을 초안이 없습니다. 홈페이지 초안을 먼저 만들어 주세요.',
    CATALOG_OFFLINE: '참고 템플릿 목록을 아직 불러오지 못했습니다. 잠시 뒤 다시 시도해 주세요.',
    NOT_ALLOWED: '권한이 없거나 맡을 부서가 없어 진행하지 않았습니다.',
  };
  for (const [code, text] of Object.entries(NEW)) { assert.equal(CHIEF_STEP_ERROR[code], text, code); assert.equal(stepErrorSay(code, 'homepage', 'draft'), text); clean(text, code); }
  for (const code of ['SESSION_BUSY', 'SESSION_REPLACED']) assert.ok(!Object.hasOwn(CHIEF_STEP_ERROR, code), code);
  for (const text of CHIEF_QUICK_STARTS.map(q => q.label)) { clean(text, 'label'); assert.doesNotMatch(text, CHIEF_BANNED); }
  // 본체가 2단계 단계에서 만드는 글(단계 이름 · 요약 · 다음 할 일)도 0건이다
  for (const [cap, byMethod] of Object.entries(P.CHIEF_ACTION_TABLE)) for (const [method, byAction] of Object.entries(byMethod)) for (const [action, r] of Object.entries(byAction)) {
    clean(r.title, cap + ':' + action);
    clean(R.summarize({capability: cap, action: method === 'snapshot' ? null : action}, {read: {options: [1, 2]}}), cap + ':' + action + ' 요약');
  }
  clean(R.briefOf({steps: [{capability: 'branding', departmentId: 'dmkt01', status: 'completed', result: {summary: '브랜딩 시안 2건을 만들었습니다'}},
    {capability: 'homepage', departmentId: 'dplan01', status: 'completed', result: {summary: '홈페이지 초안을 만들었습니다'}}]}).checklist.join(' '), '다음 할 일');
});

test('2단계 장면 · DOM: 브랜딩 · 홈페이지 결과물은 부서와 함께 방 이동을 부른다', async t => {
  const brief = { conclusion: '2단계를 모두 마쳤습니다.', artifacts: [{ capability: 'branding', departmentId: 'dmkt01', label: '브랜딩 시안' }, { capability: 'homepage', departmentId: 'dplan01', label: '홈페이지 제작' }], checklist: [] };
  const done = run('completed', [step({ capability: 'branding', departmentId: 'dmkt01', title: '브랜딩 시안 확인', status: 'completed', summary: '브랜딩 시안 2건을 만들었습니다' })],
    { brief, template: 'ch-brand-homepage', canExport: false, completedArtifacts: brief.artifacts });
  const sc = buildChiefScene({ snapshot: SNAP(), run: done });
  assert.deepEqual(sc.brief.artifacts.map(a => [a.capability, a.departmentId, a.label]), [['branding', 'dmkt01', '브랜딩 시안 방 열기'], ['homepage', 'dplan01', '홈페이지 제작 방 열기']]);
  assert.equal(sc.canExport, false, '2단계 빠른 시작은 성능 측정 초안 대상이 아니다');
  for (const text of sceneTexts(sc)) clean(text, 'scene');
  const m = await mount(t, fakeApi(done));
  assert.equal(m.byText('성능 측정 초안 저장'), null);
  m.byText('브랜딩 시안 방 열기').click();
  await flush();
  assert.deepEqual(m.navs, [{ capability: 'branding', departmentId: 'dmkt01' }]);
  const m2 = await mount(t, fakeApi(done));
  m2.byText('홈페이지 제작 방 열기').click();
  await flush();
  assert.deepEqual(m2.navs, [{ capability: 'homepage', departmentId: 'dplan01' }]);
});

test('2단계 방 이동 실패: 본체 화면이 방을 열지 못했다고 답하면 열람으로 세지 않고 창도 닫지 않는다(참일 때만 센다)', async t => {
  const brief = { conclusion: '1단계를 모두 마쳤습니다.', artifacts: [{ capability: 'homepage', departmentId: 'dplan01', label: '홈페이지 제작' }], checklist: [] };
  const done = run('completed', [step({ capability: 'homepage', departmentId: 'dplan01', title: '홈페이지 초안 확인', status: 'completed', summary: '홈페이지 초안을 만들었습니다' })],
    { brief, template: null, canExport: false, completedArtifacts: brief.artifacts });
  for (const navResult of [false, null, 1, 'yes']) {
    const a = fakeApi(done);
    const m = await mount(t, a, { navResult });
    m.byText('홈페이지 제작 방 열기').click();
    await flush();
    assert.equal(m.navs.length, 1, String(navResult));
    assert.equal(a.calls.some(c => c[0] === 'recordReviewMetrics' && c[1].event === 'opened_artifact'), false, '열지 못한 방은 열람으로 세지 않는다: ' + navResult);
    assert.equal(m.room.isOpen(), true, '창을 닫지 않는다: ' + navResult);
  }
  const ok = fakeApi(done);
  const m = await mount(t, ok, { navResult: true });
  m.byText('홈페이지 제작 방 열기').click();
  await flush();
  assert.equal(ok.calls.filter(c => c[0] === 'recordReviewMetrics' && c[1].event === 'opened_artifact').length, 1, '실제로 열었을 때만 센다');
  assert.equal(m.room.isOpen(), false);
});

test('2단계 방 이동: orb-face의 chief-navigate는 전용 도우미(openChiefFeature)로 가고, 공용 허브 office-feature 분기는 원래 코드 그대로다', () => {
  const src = fs.readFileSync(new URL('../renderer/orb-face.mjs', import.meta.url), 'utf8');
  const at = src.indexOf("case 'chief-navigate'");
  assert.ok(at > 0);
  const body = src.slice(at, src.indexOf("case 'firstrun'", at));
  assert.match(body, /if \(!\/\^\[a-z\]\[a-z0-9-\]\{1,31\}\$\/\.test\(cap\) \|\| !dept\) return false;/);
  assert.doesNotMatch(body, /idea-thinking|'todo'|openIdea|compartment/, '회원 단위 기능 분기는 2B로 미뤘다');
  assert.match(body, /return openChiefFeature\(cap, dept\);/);
  assert.doesNotMatch(body, /oneclickRun|talkShut|closeChief/, '공용 허브 경로를 타지 않고 창 닫기는 도우미가 방을 연 뒤에만 한다');
  // 도우미: 사전 확인 → 사무실 방(strict) → 그 부서 그대로(strictDept) 연 뒤에만 창 닫기
  const fn = src.slice(src.indexOf('function openChiefFeature(cap, dept) {'), src.indexOf('async function communityOpenOffice'));
  const order = ['if (!office.canOpenFeature(cap, dept)) return false;', "if (!roomGo('office', { keepFocus: true, strict: true })) return false;",
    'if (office.openFeature(cap, dept, { strictDept: true }) !== true) { render(); return false; }', 'talkShut();', 'view.closeChief?.();', 'return true;'].map(x => fn.indexOf(x));
  assert.ok(order.every((x, i) => x > 0 && (i === 0 || x > order[i - 1])), '순서: ' + order.join(','));
  assert.doesNotMatch(fn, /openAdd|oneclickRun/);
  // 공용 허브 분기는 strict를 모르고 원래대로 참을 돌려준다(기존 허브 호출 무회귀)
  const oc = src.slice(src.indexOf("case 'office-feature': case 'office-idea': {"), src.indexOf('default: return false;', src.indexOf("case 'office-feature': case 'office-idea': {")));
  assert.doesNotMatch(oc, /strict/);
  assert.match(oc, /if \(!roomGo\('office', \{ keepFocus: true \}\)\) return false;/);
  assert.match(oc, /if \(!ok\) render\(\);\s*return true;\s*\}/);
});

/* ── 치프 창 + 실제 본체 화면 컨트롤러(orb-face) 통합: chief-navigate의 성공 · 실패 경로 ── */
const CHIEF_ACCOUNT = '30000000-0000-4000-8000-000000000009';
const settleFace = async (n = 24) => { for (let i = 0; i < n; i++) { await new Promise(r => setImmediate(r)); if (i % 3 === 2) await new Promise(r => setTimeout(r, 2)); } };
function faceView() {
  const view = {
    root: { dataset: {} }, scenes: [], log: [], chief: null,
    render(scene) { view.scenes.push(scene); },
    intro: () => Promise.resolve(), hurryIntro() {}, move: () => Promise.resolve(), dive: () => Promise.resolve(), arrive: () => Promise.resolve(),
    getInviteValue: () => '', setInviteValue() {}, isHidden: () => false, prefersReducedMotion: () => false, emitState() {}, dispose() {},
    openPalette: () => true, toggleTheme: () => true, openCommunity: () => true, closeCommunity: () => false, communityOpen: () => false,
    openMotif: () => true, closeMotif() {}, openBooks: () => true, closeBooks() {}, openExport: () => true, closeExport() {}, closeFeedback() {},
    openChief() { view.log.push('chief'); return true; },
    closeChief() { view.log.push('chief-close'); view.chief?.close(); },
    last: () => view.scenes.at(-1),
  };
  return view;
}
async function chiefFace(t, departments) {
  const { officeState } = await import('../renderer/office-model.mjs');
  const { createOrbFaceController } = await import('../renderer/orb-face.mjs');
  const board = () => ({ ok: true, available: true, state: officeState(), departments, assignments: {}, settings: { view: 'tilted', manualCap: null },
    roots: { claude: [], codex: [], added: [] }, pc: { cores: 8, totalMemGb: 16, freeMemGb: 8, cpuPercent: 10 }, hooks: { on: false, available: false }, readAt: Date.now(), tasking: { tasks: [] } });
  const prefs = { reportStyle: 'brief', permissionMode: 'confirm', tutorialCompletedAt: 1, featureTutorialsSeen: ['office', 'contests', 'workflows', 'export', 'chief'], customMenu: null, updatedAt: 5 };
  const view = faceView();
  const storage = (() => { const m = new Map(); return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k) }; })();
  const options = {
    initialState: { status: 'restoring' },
    onSignIn() {}, onSignUp() {}, onCancelSignIn() {}, onRetry() {}, onSwitchAccount() {}, onEnterDefault() {}, onSelectWorkspace() {}, onRetryWorkspace() {},
    onEnter: () => ({ ok: true, action: 'purpose', purposeMode: 'existing' }), onContinuePersonal: () => ({ ok: true, action: 'purpose', purposeMode: 'existing' }),
    onInvite() {}, onCancelInvite() {}, onOpenSpace: dest => ({ ok: true, destination: dest }), onOpenLegacy() {}, onSignOut() {},
    office: { snapshot: async () => board(), watch: async () => ({ ok: true }), seen: async () => ({ ok: true }), onChanged: () => () => {},
      ideaSnapshot: async () => ({ ok: true, phase: 'idle', active: false }), ideaStart: async () => ({ ok: true }), ideaCancel: async () => ({ ok: true }), ideaResume: async () => ({ ok: true }) },
    solioPrefs: { snapshot: async () => ({ ok: true, preferences: structuredClone(prefs) }), update: async () => ({ ok: true, preferences: structuredClone(prefs) }),
      completeTutorial: async () => ({ ok: true, preferences: structuredClone(prefs) }), markFeatureSeen: async () => ({ ok: true, preferences: structuredClone(prefs) }),
      resetTutorials: async () => ({ ok: true, preferences: structuredClone(prefs) }), onChanged: () => () => {} },
    solioChief: { snapshot: async () => ({ ok: true }) },
  };
  const env = { storage, setTimeout: fn => setTimeout(fn, 0), clearTimeout: id => clearTimeout(id), setInterval: () => 0, clearInterval: () => {} };
  const face = createOrbFaceController({ view, options, env });
  t.after(() => face.dispose());
  await settleFace();
  face.setState({ status: 'signed-in', accountKey: CHIEF_ACCOUNT, generation: 1 });
  await settleFace();
  const room = () => view.last().room;
  // 치프 창은 허브(점검실)에서 연다. 뒤 화면은 점검실이다
  assert.equal(room().prog, 'oneclick');
  assert.equal(face.handle('room-go', 'chief'), true);
  await settleFace();
  return { face, view, room };
}
/* 완료된 결과 한 장(부서 · 기능 방 열기 단추)을 치프 창에 띄우고, 단추를 실제 컨트롤러의 chief-navigate에 잇는다 */
async function chiefWithFace(t, departments, artifact) {
  const f = await chiefFace(t, departments);
  const brief = { conclusion: '1단계를 모두 마쳤습니다.', artifacts: [artifact], checklist: [] };
  const done = run('completed', [step({ capability: artifact.capability, departmentId: artifact.departmentId, title: '결과 확인', status: 'completed', summary: '결과를 만들었습니다' })],
    { brief, template: null, canExport: false, completedArtifacts: brief.artifacts });
  const api = fakeApi(done);
  const { document } = createMiniWindow();
  const host = document.createElement('div');
  document.body.append(host);
  const navs = [];
  let closed = 0;
  const chief = mountSolioChief({ doc: document, api, host, onClose: () => { closed++; }, onNavigateFeature: x => { const r = f.face.handle('chief-navigate', x); navs.push([x, r]); return r; } });
  f.view.chief = chief;
  assert.equal(chief.open(), true);
  await flush();
  t.after(() => chief.dispose());
  const opened = () => api.calls.filter(c => c[0] === 'recordReviewMetrics' && c[1].event === 'opened_artifact').length;
  const click = async label => { [...host.querySelectorAll('button')].find(b => b.textContent === label).click(); await flush(); await settleFace(6); };
  return { ...f, chief, api, navs, opened, click, closed: () => closed, text: () => host.textContent };
}
const TWO_DEPTS = [{ id: 'ddev', name: '개발부', folder: 'C:\\qa\\dev' }, { id: 'dplan', name: '기획부', folder: 'C:\\qa\\plan' }];

test('방 이동 회귀 1: 없는 부서 id면 거짓이고, 뒤 화면 · 방 전환 없이 치프 창을 그대로 두며 열람 0건 · 실패 안내를 보인다(다른 부서로 돌려 열지 않는다)', async t => {
  const m = await chiefWithFace(t, TWO_DEPTS, { capability: 'contests', departmentId: 'dgone', label: '공모전 조사관' });
  const before = m.room();
  await m.click('공모전 조사관 방 열기');
  assert.deepEqual(m.navs.map(([x, r]) => [x.departmentId, r]), [['dgone', false]]);
  const after = m.room();
  assert.deepEqual([after.prog, after.office?.feature ?? null], [before.prog, before.office?.feature ?? null], '뒤 화면은 점검실 그대로이고 기능 방도 열리지 않는다');
  assert.equal(after.prog, 'oneclick');
  assert.equal(m.view.log.includes('chief-close'), false, '치프 창을 닫으라고 하지 않는다');
  assert.equal(m.chief.isOpen(), true, '치프 창이 그대로다');
  assert.equal(m.closed(), 0);
  assert.equal(m.opened(), 0, '열지 못한 방은 열람으로 세지 않는다');
  assert.ok(m.text().includes('방을 열지 못했습니다.'), '단추가 반응 없이 끝나지 않고 실패 안내 한 줄을 보인다');
  assert.ok(m.text().includes('공모전 조사관 방 열기'), '결과 한 장은 그대로라 다시 누를 수 있다');
});

test('방 이동 회귀 2: 부서가 하나도 없으면 부서 더하기 칸을 열지 않고 방 전환 없이 거짓이다', async t => {
  const m = await chiefWithFace(t, [], { capability: 'contests', departmentId: 'dplan', label: '공모전 조사관' });
  await m.click('공모전 조사관 방 열기');
  assert.deepEqual(m.navs.map(([, r]) => r), [false]);
  assert.equal(m.room().prog, 'oneclick', '사무실로 옮기지 않는다');
  // 사무실로 직접 가 보아도 부서 더하기 칸은 열려 있지 않다(openAdd를 부르지 않았다)
  assert.equal(m.face.handle('room-go', 'office'), true);
  await settleFace();
  assert.equal(m.room().prog, 'office');
  assert.equal(m.room().office?.chat?.addOpen, false, '부서 더하기 칸이 열리지 않았다');
  assert.equal(m.view.log.includes('chief-close'), false);
  assert.equal(m.opened(), 0);
  assert.ok(m.text().includes('방을 열지 못했습니다.'));
});

test('방 이동 회귀 3: 있는 부서 · 기능이면 그 부서의 기능 방을 열고 치프 창을 한 번 닫으며 열람을 1건 센다', async t => {
  const m = await chiefWithFace(t, TWO_DEPTS, { capability: 'contests', departmentId: 'dplan', label: '공모전 조사관' });
  await m.click('공모전 조사관 방 열기');
  assert.deepEqual(m.navs.map(([x, r]) => [x.capability, x.departmentId, r]), [['contests', 'dplan', true]]);
  const r = m.room();
  assert.deepEqual([r.prog, r.office?.feature?.kind], ['office', 'contests']);
  assert.equal(r.office?.feature?.departmentId, 'dplan', '요청한 부서 그대로 연다');
  assert.equal(m.view.log.filter(x => x === 'chief-close').length, 1, '치프 창 닫기는 한 번');
  assert.equal(m.chief.isOpen(), false);
  assert.equal(m.closed(), 1, '창 닫힘(onClose)도 한 번이다(뷰의 안전망 close는 무해하게 통과)');
  assert.equal(m.opened(), 1);
});

test('방 이동 회귀 4: strict 없는 공용 허브 office-feature는 원래대로 없는 부서면 첫 부서로, 부서가 없으면 부서 더하기 칸을 열고 참이다', async t => {
  const a = await chiefFace(t, TWO_DEPTS);
  assert.equal(a.face.handle('oneclick-run', { kind: 'office-feature', feature: 'contests', deptId: 'dgone' }), true);
  await settleFace();
  assert.deepEqual([a.room().prog, a.room().office?.feature?.kind, a.room().office?.feature?.departmentId], ['office', 'contests', 'ddev'], '없는 부서면 첫 부서로 연다(기존 동작)');
  const b = await chiefFace(t, []);
  assert.equal(b.face.handle('oneclick-run', { kind: 'office-feature', feature: 'contests', deptId: 'dplan' }), true, '부서가 없어도 참(기존 동작)');
  await settleFace();
  assert.equal(b.room().prog, 'office');
  assert.equal(b.room().office?.chat?.addOpen, true, '부서 더하기 칸을 연다(기존 동작)');
});

/* ════════════ 261208-SHIFT-solio-chief-core 카본 화면 검수(A1 · A2 · A3) 회귀 ════════════ */
test('카본 A1: 화면 읽기 실패 뒤 동작이 실패하면, 이어진 다시 읽기가 성공해도 동작 실패 알림을 걷지 않는다', async t => {
  let failRead = true;
  const api = fakeApi(null, {
    snapshot: async input => { api.calls.push(['snapshot', input]); return failRead ? { ok: false, code: 'STORAGE' } : SNAP(api.active); },
    plan: async input => { api.calls.push(['plan', input]); return { ok: false, code: 'CHIEF_RECIPIENT_MISMATCH' }; },
  });
  const m = await mount(t, api);
  assert.ok(m.text().includes(chiefCodeSay({ ok: false, code: 'STORAGE' })), '읽기 실패 알림');
  failRead = false;
  m.byText('아침 점검').click();
  await flush();
  const say = chiefCodeSay({ ok: false, code: 'CHIEF_RECIPIENT_MISMATCH' });
  assert.ok(api.count('snapshot') >= 2, '동작 뒤 다시 읽었다');
  assert.ok(m.text().includes(say), '동작 실패 알림이 남는다');
  assert.notEqual(say, chiefCodeSay({ ok: false, code: 'STORAGE' }));
  assert.ok(!m.text().includes(chiefCodeSay({ ok: false, code: 'STORAGE' })), '읽기 실패 알림은 걷혔다');
});

test('카본 A2: 로그인이 바뀐 뒤 다시 열기가 다른 까닭으로 실패하면 「잠시 뒤 다시 엽니다」를 걷고 그 까닭만 보인다', async t => {
  let n = 0;
  const api = fakeApi(null, { snapshot: async input => { api.calls.push(['snapshot', input]); return ++n === 1 ? { ok: false, code: 'AUTH_CHANGED' } : { ok: false, code: 'SIGN_IN_REQUIRED' }; } });
  const m = await mount(t, api);
  assert.ok(m.text().includes(CHIEF_TEXT.authLead));
  await new Promise(r => setTimeout(r, 1300));
  await flush();
  assert.equal(api.count('snapshot'), 2, '한 번 다시 열었다');
  assert.ok(m.text().includes(chiefCodeSay({ ok: false, code: 'SIGN_IN_REQUIRED' })), '실패 까닭');
  assert.ok(!m.text().includes(CHIEF_TEXT.authLead), '더 다시 열지 않으니 다시 연다는 약속을 걷는다');
});

test('카본 A3: 제품 안내의 「칸」은 뒤에 어떤 조사 · 접미사가 붙어도 걸러지고, 낱말 속 칸(빈칸 · 아메리칸)은 그대로다', () => {
  for (const [input, want] of [['회사 칸에는 기록이 없습니다', '회사 영역에는 기록이 없습니다'], ['개인 칸까지 지웠습니다', '개인 영역까지 지웠습니다'],
    ['칸마다 따로 저장합니다', '영역마다 따로 저장합니다'], ['칸별 기록', '영역별 기록'], ['칸', '영역'], ['아메리칸 빈칸', '아메리칸 빈칸']]) {
    const got = safeText(input, '대체');
    assert.equal(got, want, input);
    assert.ok(!/(?<![가-힣])칸/u.test(got), input);
  }
});

/* ════════════ 261208-SHIFT-solio-chief-core 화면 검수(F1 · F2 · F3 · F4) 회귀 ════════════ */
/* 본체처럼 「수정 후 사용」은 채택으로 돌려주지 않는다(adopted는 거짓 그대로) */
const recordedCalls = (api, event) => api.calls.filter(c => c[0] === 'recordReviewMetrics' && c[1].event === event);

test('화면 F1: 「수정 후 사용」은 한 번만 적고, 쉬운 알림과 「새 목표」로 바뀌며, 거듭 눌러도 · 닫았다 다시 열어도 이어진다', async t => {
  let release;
  const api = fakeApi(STATES.completed.run, { recordReviewMetrics: input => { api.calls.push(['recordReviewMetrics', input]); return new Promise(r => { release = () => r({ ok: true, counted: false, run: STATES.completed.run }); }); } });
  const m = await mount(t, api);
  const button = m.byText('수정 후 사용');
  button.click(); button.click(); m.byText('수정 후 사용')?.click(); m.byText('그대로 쓰기')?.click();
  await flush();
  assert.equal(api.count('recordReviewMetrics'), 1, '답을 기다리는 동안 거듭 눌러도 한 번');
  release();
  await flush();
  const said = () => m.host.querySelector('[data-sc-recorded]');
  assert.equal(said()?.textContent, '고쳐서 쓰는 것으로 기록했습니다.');
  assert.equal(m.document.activeElement, said(), '초점이 알림으로 간다');
  assert.deepEqual([m.byText('수정 후 사용'), m.byText('그대로 쓰기')], [null, null], '다시 누를 단추가 없다');
  assert.ok(m.byText('새 목표'));
  await m.room.refresh();
  assert.ok(said(), '다시 읽어도 그대로');
  m.room.close(); m.room.open();
  await flush();
  assert.ok(said() && !m.byText('수정 후 사용'), '닫았다 다시 열어도 그대로');
  assert.equal(recordedCalls(api, 'edited').length, 1, '수정 시간을 덮어쓰지 않는다');
  clean(m.text(), 'edited');
});

test('화면 F1: 답을 기다리는 사이 방을 닫았어도 적힌 실행은 다시 적지 않고, 본체가 거절하면 단추가 남는다', async t => {
  let release;
  const api = fakeApi(STATES.completed.run, { recordReviewMetrics: input => { api.calls.push(['recordReviewMetrics', input]); return new Promise(r => { release = r; }); } });
  const m = await mount(t, api);
  m.byText('수정 후 사용').click();
  await flush(2);
  m.room.close();
  release({ ok: true });
  await flush(2);
  m.room.open();
  await flush();
  assert.ok(m.host.querySelector('[data-sc-recorded]') && !m.byText('수정 후 사용'));
  const bad = fakeApi(STATES.completed.run, { recordReviewMetrics: async input => { bad.calls.push(['recordReviewMetrics', input]); return { ok: false, code: 'STORAGE' }; } });
  const m2 = await mount(t, bad);
  m2.byText('수정 후 사용').click();
  await flush();
  assert.equal(m2.host.querySelector('[data-sc-recorded]'), null, '적지 못했으면 적었다고 하지 않는다');
  assert.ok(m2.byText('수정 후 사용') && m2.host.querySelector('.sc-alert'));
});

test('화면 F1: 본체 snapshot의 기록(채택 · 고쳐 씀)을 쉬운 말로 보이고, 다른 실행에는 번지지 않는다', () => {
  const say = (metrics, over = {}) => buildChiefScene({ snapshot: SNAP(), run: { ...STATES.completed.run, metrics }, ...over }).recorded;
  assert.equal(say({ adopted: false }), '');
  assert.equal(say({ adopted: true }), '그대로 쓰는 것으로 기록했습니다.');
  assert.equal(say({ adopted: true, edited: true }), '고쳐서 쓰는 것으로 기록했습니다.', '한 번이라도 고쳤으면 고쳐 쓴 것이다');
  assert.equal(say({ adopted: false }, { editedRuns: new Set([RUN_ID]) }), CHIEF_TEXT.editedDone);
  assert.equal(say({ adopted: false }, { editedRuns: new Set(['다른 실행']) }), '');
});

test('화면 F2: 「실행 전 확인」 꼬리표는 아직 확인이 남은 단계(대기 · 확인 필요)에만 붙는다', async t => {
  for (const status of Object.keys(CHIEF_STEP_STATUS)) {
    const sc = buildChiefScene({ snapshot: SNAP(), run: run('running', [mailCard({ status, approval: null })]) });
    assert.equal(sc.steps[0].approval, ['planning', 'awaiting_approval'].includes(status), status);
  }
  const m = await mount(t, fakeApi(STATES.outcome_unknown.run));
  assert.equal(m.host.querySelector('.sc-tag-strong'), null, '이미 넘긴 단계');
  const plan = await mount(t, fakeApi(STATES.plan.run));
  assert.equal(plan.host.querySelectorAll('.sc-tag-strong').length, 1);
});

test('화면 F3: 결과 미확정 화면은 같은 문장을 되풀이하지 않고, 종류가 섞이면 단계마다 확인할 곳만 적는다', async t => {
  const lost = o => ({ status: 'outcome_unknown', error: 'OUTCOME_UNKNOWN', approval: null, ...o });
  const files = { ...filesCard(), ...lost({ stepId: 's9' }) };
  const sentences = m => [...m.host.querySelectorAll('.sc-sec h3, .sc-sec .sc-note, .sc-err')].flatMap(n => n.textContent.split(/(?<=\.)\s+/)).filter(Boolean);
  for (const steps of [[mailCard(lost())], [files], [step(lost())], [mailCard(lost()), files]]) {
    const m = await mount(t, fakeApi(run('outcome_unknown', steps, { canAcknowledge: true })));
    const said = sentences(m);
    assert.equal(new Set(said).size, said.length, said.join(' / '));
    assert.equal(said.filter(x => /못했습니다/.test(x)).length, 1, said.join(' / '));
  }
  const mixed = buildChiefScene({ snapshot: SNAP(), run: run('outcome_unknown', [mailCard(lost()), files, step({ stepId: 's3', status: 'failed', error: 'CHIEF_RECIPIENT_MISMATCH' })]) });
  assert.deepEqual(mixed.steps.map(s => s.error), ['보낸편지함에서 직접 확인해 주세요.', '대상 폴더에서 직접 확인해 주세요.', CHIEF_CODE_TEXT.CHIEF_RECIPIENT_MISMATCH]);
  // 다른 화면(확인 카드가 먼저 선 실행)에서는 제목이 없으니 무엇을 모르는지까지 온전히 적는다
  const active = buildChiefScene({ snapshot: SNAP(), run: run('awaiting_approval', [mailCard(lost({ stepId: 's1' })), mailCard()]) });
  assert.equal(active.steps[0].error, CHIEF_STEP_ERROR.OUTCOME_UNKNOWN_MAIL);
});

test('화면 F4: 모든 상태에서 주 단추는 하나 이하이고, 본문은 같은 구분선(sc-sec · sc-brief) 안에서 시작한다', async t => {
  const extra = { cancelled: { run: run('cancelled', [step({ status: 'cancelled' })]) }, acknowledged: { run: run('outcome_acknowledged', [step({ status: 'outcome_acknowledged' })]) },
    recorded: { run: { ...STATES.completed.run, metrics: { adopted: true } } } };
  for (const [name, st] of Object.entries({ ...STATES, ...extra })) {
    if (name === 'auth') continue;
    const m = await mount(t, fakeApi(st.run || null));
    const pills = [...m.host.querySelectorAll('.sc-pill')].map(b => b.textContent);
    assert.ok(pills.length <= 1, name + ': ' + pills.join(', '));
    if (name === 'completed') assert.deepEqual(pills, ['그대로 쓰기']);
    if (name === 'recorded') assert.deepEqual(pills, ['새 목표']);
    assert.match(m.host.querySelector('.sc-area').nextSibling.className, /^sc-(?:sec|brief)$/, name);
    m.room.close();
  }
  const auth = await mount(t, fakeApi(null, { snapshot: async () => ({ ok: false, code: 'AUTH_CHANGED' }) }));
  assert.equal(auth.host.querySelector('.sc-area').nextSibling.className, 'sc-sec');
});

test('화면 F4: 「닫기」는 줄을 바꾸지 않고, 스크롤 막대 자리를 늘 비워 둔다', () => {
  const css = fs.readFileSync(new URL('../renderer/solio-chief.css', import.meta.url), 'utf8');
  const rule = sel => css.slice(css.indexOf('\n' + sel + '{'), css.indexOf('}', css.indexOf('\n' + sel + '{')));
  assert.doesNotMatch(rule('.sc .sc-head'), /wrap/);
  assert.match(rule('.sc .sc-head>.sc-ghost'), /flex:none/);
  assert.match(rule('.sc .sc-shell'), /scrollbar-gutter:stable/);
});

/* ── 6회차(검수 f) GA2 · GA5 ── */
test('6회차 GA2 · GA5: 단계 줄에 맡은 부서 이름이 보이고, 끝난 단계 없이 맡기기만 한 실행에는 쓰기 단추가 없다', async t => {
  assert.equal(buildChiefScene({ snapshot: SNAP(), run: run('planning', [step({ departmentName: '영업부' })]) }).steps[0].place, '영업부 ' + CHIEF_FEATURE_LABEL.competitors);
  assert.equal(buildChiefScene({ snapshot: SNAP(), run: run('planning', [step()]) }).steps[0].place, CHIEF_FEATURE_LABEL.competitors);
  const handed = run('completed', [step({ status: 'submitted', summary: '경쟁사 조사에 맡겼습니다.' })], { brief: { ...BRIEF, artifacts: [] } });
  assert.equal(buildChiefScene({ snapshot: SNAP(handed), run: handed }).hasResult, false);
  assert.equal(buildChiefScene({ snapshot: SNAP(), run: run('completed', [step({ status: 'completed' })], { brief: BRIEF }) }).hasResult, true);
  const api = fakeApi(handed);
  const m = await mount(t, api);
  assert.equal(m.text().includes(CHIEF_TEXT.adopt), false, '그대로 쓰기 없음');
  assert.equal(m.text().includes(CHIEF_TEXT.edited), false, '수정 후 사용 없음');
  assert.equal(api.count('recordReviewMetrics'), 0);
});

test('7회차 A4 · GA9: 맡을 부서가 여럿이면 빠른 시작 아래에 고르는 줄이 서고, 줄마다 고르면 그 부서로 계획하며 Escape는 그 줄만 접는다', async t => {
  const CHOICES = [
    { capability: 'branding', name: '브랜딩 시안', departments: [{ id: 'dmkt01', name: '마케팅부' }, { id: 'dplan01', name: '기획·운영부' }] },
    { capability: 'homepage', name: '홈페이지 제작', departments: [{ id: 'dplan01', name: '기획·운영부' }, { id: 'ddev01', name: '개발부' }] },
  ];
  const api = fakeApi(null, {
    plan: async input => {
      api.calls.push(['plan', input]);
      if (!input.departmentPick) return { ok: false, code: 'CHIEF_DEPARTMENT_CHOICE', choices: CHOICES };
      api.active = STATES.plan.run;
      return { ok: true, run: STATES.plan.run };
    },
  });
  const m = await mount(t, api);
  m.byText('브랜딩과 홈페이지 초안').click();
  await flush();
  const box = m.host.querySelector('[data-sc-choice]');
  assert.ok(box, '고르는 줄');
  assert.equal(box.getAttribute('role'), 'group');
  assert.equal(m.host.querySelector('.sc-alert'), null, '고르기는 오류 알림이 아니다');
  assert.ok(m.text().includes('맡을 부서 고르기') && m.text().includes('브랜딩 시안') && m.text().includes('홈페이지 제작'));
  clean(m.text(), '고르는 줄');
  const picks = () => [...m.host.querySelectorAll('[data-fx-act="choice-pick"]')];
  assert.deepEqual(picks().map(b => [b.textContent, b.dataset.fxArg]), [['마케팅부', 'branding|dmkt01'], ['기획, 운영부', 'branding|dplan01'], ['기획, 운영부', 'homepage|dplan01'], ['개발부', 'homepage|ddev01']]);
  assert.equal(m.document.activeElement, picks()[0], '새로 서면 첫 부서로 초점');
  // Escape는 고르는 줄만 접고 방은 닫지 않는다
  m.host.querySelector('.sc').dispatchEvent(new MiniKeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
  await flush();
  assert.deepEqual([m.host.querySelector('[data-sc-choice]'), m.room.isOpen()], [null, true]);
  assert.equal(m.document.activeElement?.dataset?.fxArg, 'ch-brand-homepage', '접으면 그 줄을 연 빠른 시작으로 초점이 돌아간다');
  m.byText('브랜딩과 홈페이지 초안').click();
  await flush();
  // 한 줄만 고르면 아직 부르지 않고 고른 표시만 바뀐다
  picks()[1].click();
  await flush();
  assert.equal(api.count('plan'), 2);
  assert.equal(picks()[1].getAttribute('aria-pressed'), 'true');
  assert.equal(picks()[0].getAttribute('aria-pressed'), 'false');
  picks()[3].click();
  await flush();
  assert.deepEqual(api.calls.filter(c => c[0] === 'plan').at(-1)[1].departmentPick, { branding: 'dplan01', homepage: 'ddev01' });
  assert.equal(api.calls.filter(c => c[0] === 'plan').at(-1)[1].template, 'ch-brand-homepage');
  assert.equal(m.host.querySelector('[data-sc-choice]'), null, '계획이 서면 고르는 줄을 걷는다');
  assert.ok(m.text().includes('실행 계획'));
});

test('7회차 A4 · GA9: 고른 부서가 그사이 맡을 수 없게 되면 그 기능만 다시 묻고, 다른 기능에서 고른 부서는 남긴다', async t => {
  const api = fakeApi(null, {
    plan: async input => {
      api.calls.push(['plan', input]);
      const p = input.departmentPick || {};
      // 디자인부를 고르면 그사이 디자인부가 홈페이지를 맡을 수 없게 된 것처럼 홈페이지만 다시 묻는다
      const rows = p.homepage === 'ddes01' ? [{ capability: 'homepage', name: '홈페이지 제작', departments: [{ id: 'dplan01', name: '기획부' }, { id: 'ddev01', name: '개발부' }] }] : [
        { capability: 'branding', name: '브랜딩 시안', departments: [{ id: 'dmkt01', name: '마케팅부' }, { id: 'dplan01', name: '기획부' }] },
        { capability: 'homepage', name: '홈페이지 제작', departments: [{ id: 'dplan01', name: '기획부' }, { id: 'ddes01', name: '디자인부' }] },
      ].filter(r => !p[r.capability]);
      if (rows.length) return { ok: false, code: 'CHIEF_DEPARTMENT_CHOICE', choices: rows };
      api.active = STATES.plan.run;
      return { ok: true, run: STATES.plan.run };
    },
  });
  const m = await mount(t, api);
  m.byText('브랜딩과 홈페이지 초안').click();
  await flush();
  // 고르는 줄을 그리는 사이 본체에서 개발부가 빠진 것처럼, 화면이 모르는 부서를 누르면 아무것도 보내지 않는다
  const before = api.count('plan');
  const first = m.host.querySelector('[data-fx-act="choice-pick"]'), real = first.dataset.fxArg;
  first.dataset.fxArg = 'homepage|ddev01';
  first.click();
  await flush();
  assert.equal(api.count('plan'), before);
  first.dataset.fxArg = real;
  const picks = () => [...m.host.querySelectorAll('[data-fx-act="choice-pick"]')];
  picks().find(b => b.dataset.fxArg === 'branding|dmkt01').click();
  picks().find(b => b.dataset.fxArg === 'homepage|ddes01').click();
  await flush();
  assert.deepEqual(api.calls.filter(c => c[0] === 'plan').at(-1)[1].departmentPick, { branding: 'dmkt01', homepage: 'ddes01' });
  assert.deepEqual(picks().map(b => b.dataset.fxArg), ['homepage|dplan01', 'homepage|ddev01'], '다시 물은 기능만 남는다');
  assert.ok(picks().every(b => b.getAttribute('aria-pressed') === 'false'));
  picks()[1].click();
  await flush();
  assert.deepEqual(api.calls.filter(c => c[0] === 'plan').at(-1)[1].departmentPick, { branding: 'dmkt01', homepage: 'ddev01' }, '브랜딩에서 고른 부서는 남는다');
  assert.equal(m.host.querySelector('[data-sc-choice]'), null);
  // 공간을 바꾸면 고르던 줄을 버린다
  const api2 = fakeApi(null, { plan: async input => { api2.calls.push(['plan', input]); return { ok: false, code: 'CHIEF_DEPARTMENT_CHOICE', choices: [{ capability: 'branding', name: '브랜딩 시안', departments: [{ id: 'a1', name: '가부' }, { id: 'b1', name: '나부' }] }] }; } });
  const m2 = await mount(t, api2);
  m2.byText('브랜딩과 홈페이지 초안').click();
  await flush();
  assert.ok(m2.host.querySelector('[data-sc-choice]'));
  m2.byText('개인 공간').click();
  await flush();
  assert.equal(m2.host.querySelector('[data-sc-choice]'), null);
});
