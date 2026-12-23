// SYNK 모티프 3단계 구획 C1 동치 시험: 서버가 쓰는 MOTIF_CORE 사본이 정본 코어와 100% 같은지 확인한다.
// 1) 사본 구간이 생성기(tools/모티프3단계서버사본.mjs) 결과와 바이트 단위로 같다.
// 2) 정본 8모듈의 모든 export가 사본에 있고, 함수는 소스 글자, 상수는 값이 같다.
// 3) 같은 입력에 같은 출력(음성 그릇 · 촉매 · Strata 전 급수 · 모델 티어 · 원장 접기 · 촉매 전이 폐포).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { isBuiltin } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import * as constants from '../src/constants.mjs';
import * as gate from '../src/gate.mjs';
import * as persona from '../src/persona.mjs';
import * as explore from '../src/explore.mjs';
import * as catalyst from '../src/catalyst.mjs';
import * as edu from '../src/edu-adapter.mjs';
import * as ledger from '../src/ledger.mjs';
import * as voice from '../src/voice-vessel.mjs';
import {
  MOTIF_CORE_MIRROR_MODULES, MOTIF_CORE_MIRROR_TARGET, buildMotifPhase3CoreMirror, extractMotifPhase3CoreMirror,
} from '../../../tools/모티프3단계서버사본.mjs';
import * as phase3 from '../../../docs/마케팅/온라인마케팅지도/engagement/company/solio-motif-phase3.mjs';
import { MOTIF_CORE } from '../../../docs/마케팅/온라인마케팅지도/engagement/company/solio-motif-phase3-core-mirror.mjs';
import { collectMotifCatalystCascadeIds } from '../../../docs/마케팅/온라인마케팅지도/engagement/company/solio-motif-sync.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const repoRoot = join(here, '..', '..', '..');
const readJson = rel => JSON.parse(readFileSync(join(repoRoot, rel), 'utf8'));
const CORE = { constants, gate, persona, explore, catalyst, 'edu-adapter': edu, ledger, 'voice-vessel': voice };
const M = phase3.PHASE3_PARITY_EXPORTS;
// 정본 쪽도 사본처럼 8모듈을 한 이름 공간으로 합쳐 같은 시나리오를 돌린다
const C = Object.freeze(Object.assign({}, ...Object.values(CORE)));

const NOW = '2026-12-08T03:00:00.000Z';
const DAY = 24 * 60 * 60 * 1000;
const daysAgo = n => new Date(Date.parse(NOW) - n * DAY).toISOString();
const ids = prefix => { let n = 0; return () => `${prefix}-${++n}`; };
const ev = (impl, kind, payload, { id, ts = NOW, compartment_id = 'personal', sensitivity_tag = 'daily_taste' } = {}) =>
  impl.createEvent({ id, ts, kind, subject_id: 'u1', compartment_id, sensitivity_tag, payload });
const workEvents = impl => [
  ev(impl, 'core_declared', { slot_key: 'recurring_tasks', value: '매주 고객 견적 답장 작성' }, { id: 'src-recurring', ts: daysAgo(20) }),
  ev(impl, 'core_declared', { slot_key: 'answer_length', value: '짧고 간결하게' }, { id: 'src-length', ts: daysAgo(20) }),
  ev(impl, 'overlay_upserted', { guide_domain: 'study', slot_key: 'target_exam', value: 'TOPIK 3급 문법 복습' }, { id: 'src-exam', ts: daysAgo(20) }),
  ev(impl, 'core_declared', { slot_key: 'forbid_list', value: '정치 이야기는 먼저 꺼내지 마' }, { id: 'src-forbid', ts: daysAgo(5), sensitivity_tag: 'sensitive_raw' }),
];
const slowSignals = () => Array.from({ length: 12 }, (_, i) => {
  const day = `2026-11-${String(i + 1).padStart(2, '0')}`;
  return { id: `slow-${i + 1}`, ts: `${day}T03:00:00.000Z`, kind: 'persona_slow_signal', subject_id: 'u1', compartment_id: 'personal', sensitivity_tag: 'daily_taste', memory_version: 1, wipe_epoch: 0,
    payload: { domainId: 'work', axis: 'warmth', rawToneDelta: 1, dayKey: day, weekKey: `2026-W${44 + Math.floor((i + 1) / 7)}`, sessionId: `x${i + 1}` } };
});
const json = v => JSON.parse(JSON.stringify(v, (_k, x) => (x instanceof RegExp ? `re:${x.source}/${x.flags}` : x)));

test('사본 구간이 생성기 결과와 바이트 단위로 같다(정본이 바뀌면 --write로 다시 만든다)', () => {
  const text = readFileSync(MOTIF_CORE_MIRROR_TARGET, 'utf8');
  const block = extractMotifPhase3CoreMirror(text);
  assert.ok(block, '사본 표식이 있어야 한다');
  assert.equal(block, buildMotifPhase3CoreMirror({ root: repoRoot }));
  assert.equal(text.replace(/\r\n/g, '\n'), block + '\n', '사본 파일에는 생성된 구간만 둔다');
  assert.strictEqual(M, MOTIF_CORE, '진입점이 같은 사본을 노출한다');
  assert.deepEqual([...MOTIF_CORE_MIRROR_MODULES], Object.keys(CORE));
});

test('진입점의 공개 이름과 경로표, 제한값의 동결을 유지한다', () => {
  assert.deepEqual(Object.keys(phase3).sort(), [
    'WEB_PREFIX', 'NATIVE_PREFIX', 'SOLIO_MOTIF_PHASE3_PATHS', 'isSolioMotifPhase3Path',
    'SOLIO_MOTIF_PHASE3_LIMITS', 'PHASE3_PARITY_EXPORTS', 'postCheckLlmOutput',
    'serverLlmBlockReasons', 'createSolioMotifPhase3',
  ].sort());
  const paths = phase3.SOLIO_MOTIF_PHASE3_PATHS;
  for (const value of [paths, paths.web, paths.native, phase3.SOLIO_MOTIF_PHASE3_LIMITS]) {
    assert.ok(Object.isFrozen(value));
  }
});

test('서버 진입점과 분할 파일은 순환 없이 Node 내장과 배포되는 형제 모듈만 쓴다', () => {
  const dir = dirname(MOTIF_CORE_MIRROR_TARGET);
  const allowed = new Set(['./request-security.mjs', './entry-destinations.mjs', './solio-motif-sync.mjs']);
  const files = new Set(readdirSync(dir).filter(name => /^solio-motif-phase3(?:-[\w-]+)?\.mjs$/.test(name)));
  const checked = new Set();
  function check(name, chain = []) {
    assert.ok(!chain.includes(name), [...chain, name].join(' -> '));
    if (checked.has(name)) return;
    assert.ok(files.has(name), name);
    assert.doesNotMatch(name, /-(?:check|test-context)\.mjs$/, 'Docker 복사 대상에서 제외되는 이름');
    const source = readFileSync(join(dir, name), 'utf8');
    assert.doesNotMatch(source, /['"`][^'"`\n]*packages\/motif\/src\//, '정본 코어를 직접 import하지 않는다');
    // 이름을 지정한 정적 import와 재수출을 검사하고, 동적 로딩 등 해석하지 못한 구문은 거부한다.
    const imports = /^(?:import|export)\s*\{[\w$,\s]*\}\s*from\s*(['"])([^'"\n]+)\1\s*;/gm;
    const rest = source.replace(imports, '').replace(/^export\s*\{[\w$,\s]*\}\s*;/gm, '');
    assert.doesNotMatch(rest, /\b(?:import|require|createRequire)\b|\bexport\b(?!\s+(?:const|class|(?:async\s+)?function)\b)/, name);
    for (const [, , from] of source.matchAll(imports)) {
      assert.notEqual(join(dir, name), MOTIF_CORE_MIRROR_TARGET, '자동 생성 사본은 다른 파일을 가져오지 않는다');
      if ((from.startsWith('node:') && isBuiltin(from)) || allowed.has(from)) continue;
      assert.match(from, /^\.\/solio-motif-phase3-[\w-]+\.mjs$/, `${name} → ${from}`);
      check(from.slice(2), [...chain, name]);
    }
    checked.add(name);
  }
  check('solio-motif-phase3.mjs');
  for (const name of files) check(name);
});

test('정본 8모듈의 모든 export가 사본에 있고 함수 소스 · 상수 값이 같다', () => {
  let n = 0;
  for (const [name, mod] of Object.entries(CORE)) {
    for (const [key, value] of Object.entries(mod)) {
      n++;
      assert.ok(Object.hasOwn(M, key), `${name}.${key} 누락`);
      if (typeof value === 'function') assert.equal(M[key].toString().replace(/\r\n/g, '\n'), value.toString().replace(/\r\n/g, '\n'), `${name}.${key} 함수 소스`);
      else if (value instanceof RegExp) { assert.equal(M[key].source, value.source, key); assert.equal(M[key].flags, value.flags, key); }
      else assert.deepEqual(json(M[key]), json(value), `${name}.${key} 상수`);
    }
  }
  assert.equal(Object.keys(M).length, n, '사본에는 정본에 없는 이름이 없다');
  assert.equal(Object.isFrozen(M), true);
});

test('건강 원문 정규식과 촉매 전이 폐포(서버 sync 사본 포함)가 정본과 같다', () => {
  assert.equal(M.HEALTH_SENSITIVE_RAW_RE.source, gate.HEALTH_SENSITIVE_RAW_RE.source);
  for (const s of ['당뇨가 있어요', '허리 디스크 수술 이력', '오늘 회의 정리', '체중 70kg']) assert.equal(M.HEALTH_SENSITIVE_RAW_RE.test(s), gate.HEALTH_SENSITIVE_RAW_RE.test(s), s);
  const events = [
    { id: 'a', kind: 'core_declared', payload: {} },
    { id: 'p1', kind: 'catalyst_proposed', payload: { proposal_id: 'P1', source_event_ids: ['a'] } },
    { id: 'p2', kind: 'catalyst_proposed', payload: { proposal_id: 'P2', source_event_ids: ['zzz'] } },
    { id: 'acc', kind: 'catalyst_accepted', payload: { proposal_id: 'P1', branch_id: 'b1' } },
    { id: 'dr', kind: 'catalyst_draft_generated', payload: { proposal_id: 'P1', draft_id: 'D1' } },
    { id: 'ed', kind: 'catalyst_edited', payload: { proposal_id: 'P1', draft_id: 'D1' } },
  ];
  for (const deleted of [['a'], ['p1'], ['acc'], ['dr'], ['zzz'], []]) {
    const expected = ledger.collectCascadeCatalystEventIds(events, deleted);
    assert.deepEqual(M.collectCascadeCatalystEventIds(events, deleted), expected, deleted.join());
    assert.deepEqual(collectMotifCatalystCascadeIds(events, deleted), expected, `sync 사본 ${deleted.join()}`);
  }
  // D2: 이미 purged된 촉매 사건 6종은 out에서 제외하면서 파생 오프라인 사건 전파는 유지한다
  const purgedEvents = [
    { id: 'p-purged', kind: 'catalyst_proposed', purged: true, payload: null, ref_proposal_id: 'P9' },
    { id: 'd-purged', kind: 'catalyst_draft_generated', purged: true, payload: null, ref_proposal_id: 'P9', ref_draft_id: 'D9' },
    { id: 'e-purged', kind: 'catalyst_draft_edited', purged: true, payload: null, ref_proposal_id: 'P9', ref_draft_id: 'D9' },
    { id: 'e-late', kind: 'catalyst_draft_edited', payload: { proposal_id: 'P9', draft_id: 'D9', edited_text: '지연 편집' } },
  ];
  const purgedExpected = ledger.collectCascadeCatalystEventIds(purgedEvents, []);
  assert.deepEqual(purgedExpected, ['e-late']);
  assert.deepEqual(M.collectCascadeCatalystEventIds(purgedEvents, []), purgedExpected);
  assert.deepEqual(collectMotifCatalystCascadeIds(purgedEvents, []), purgedExpected);
  // D9 · CD4 · GD14: CRLF 체크아웃에서도 사본 추출이 LF와 같다
  const lfText = readFileSync(MOTIF_CORE_MIRROR_TARGET, 'utf8').replace(/\r\n/g, '\n');
  const crlfText = lfText.replace(/\n/g, '\r\n');
  assert.equal(extractMotifPhase3CoreMirror(crlfText), extractMotifPhase3CoreMirror(lfText));
});

test('원버튼 음성 그릇: 대표 발화 묶음에서 processOneTapVoiceTurn 출력이 정본과 같다', () => {
  const cases = [
    { text: '매주 고객 견적 답장을 작성해요. 앞으로 결론부터 짧게 답해 줘' },
    { text: '앞으로 결론부터 짧게 답해 줘', inputMode: 'voice', confidence: 0 },
    { text: '매일 보고서를 써요', inputMode: 'voice', confidence: 0.3 },
    { text: '기억 전부 지워 줘', inputMode: 'voice', confidence: 0.99 },
    { text: '앞으로 반말로 해', ephemeral: true },
    { text: '저 초등학생이에요' },
    { text: '당뇨가 있는데 오늘 일정 정리해 줘' },
    { text: '오늘 비트코인 가격 얼마야' },
    { text: '삼성전자 주식 지금 사도 돼?' },
    { text: '네', vessel: 'education', eduConfig: { tutorId: 'mongle', topikLevel: 2, nativeLang: 'vi', weakNodeIds: ['ko.reading.negation'] } },
    { text: '오늘 회의 내용을 정리해 줘', budgetState: { monthlySpentKrw: 4_500 } },
    { text: '오늘 회의 내용을 정리해 줘', budgetState: { monthlySpentKrw: 5_000 }, localHour: 2, consecutiveLateNightTurns: 5 },
  ];
  for (const c of cases) {
    const run = impl => impl.processOneTapVoiceTurn({ state: impl.foldLedger(workEvents(impl), { subjectId: 'u1', now: NOW }), now: NOW, idGen: ids('t'), ...c });
    assert.deepEqual(json(run(M)), json(run(C)), c.text);
  }
});

test('촉매: 제안 · 초안 · 수정 검증 · 원장 접기(주간 카드 포함)가 정본과 같다', () => {
  const runProposals = impl => impl.generateCatalystProposals({ state: impl.foldLedger(workEvents(impl), { subjectId: 'u1', now: NOW }), now: NOW, maxCount: 10, idGen: ids('p') });
  const a = runProposals(M), b = runProposals(C);
  assert.deepEqual(json(a), json(b));
  assert.ok(b.proposals.length > 0);
  for (const p of b.proposals) for (const br of p.branches) {
    const draft = impl => impl.buildPrebuiltDraft({ proposal: p, branchId: br.branch_id, state: impl.foldLedger(workEvents(impl), { subjectId: 'u1', now: NOW }), now: NOW, idGen: ids('d') });
    assert.deepEqual(json(draft(M)), json(draft(C)), `${p.template_id}/${br.branch_id}`);
  }
  for (const editedText of ['감사합니다', '당뇨 때문에', 'x'.repeat(4001), '']) {
    for (const trialTier of ['T1', 'T2']) assert.deepEqual(M.validateCatalystDraftEdit({ editedText, trialTier }), catalyst.validateCatalystDraftEdit({ editedText, trialTier }));
  }
  assert.deepEqual(M.computeDraftEditMetrics('가나다라', '가나다마바'), catalyst.computeDraftEditMetrics('가나다라', '가나다마바'));
  for (const events of [slowSignals(), workEvents(ledger), []]) {
    for (const opts of [{}, { compartmentId: 'company' }, { trialTier: 'T2' }, { initialAgeStatus: 'minor_under_14' }]) {
      const fold = impl => impl.foldLedger(events, { subjectId: 'u1', now: NOW, ...opts });
      assert.deepEqual(json(fold(M)), json(fold(ledger)), JSON.stringify(opts));
    }
  }
  const card = impl => impl.checkWeeklyDriftCard(impl.foldLedger(slowSignals(), { subjectId: 'u1', now: NOW }).persona);
  assert.deepEqual(json(card(M)), json(card(C)));
  assert.equal(card(C).needed, true, '주간 카드 시료가 실제로 카드를 만든다');
  assert.equal(card(C).card_checkpoint_id, 'ckpt-0-1');
});

test('Strata: 실제 지도 3종 · 기본 시드에서 0~6급 전 급수 추천이 정본과 같고, 시드가 실제 지도와 일치한다', () => {
  const maps = ['topik-i', 'topik-ii-units', 'topik-speaking'].map(n => readJson(`strata/maps/${n}.json`));
  assert.deepEqual(json(M.DEFAULT_STRATA_TOPIK_SEED), json(edu.DEFAULT_STRATA_TOPIK_SEED));
  for (const node of M.DEFAULT_STRATA_TOPIK_SEED.nodes) assert.ok(maps.some(m => m.nodes.some(x => x.id === node.id && x.label_ko === node.label_ko)), node.id);
  for (const strataMap of [undefined, ...maps]) {
    for (const node of (strataMap ?? edu.DEFAULT_STRATA_TOPIK_SEED).nodes.slice(0, 40)) assert.deepEqual(M.resolveStrataNodeBand(node), edu.resolveStrataNodeBand(node), node.id);
    for (let topikLevel = 0; topikLevel <= 6; topikLevel++) {
      for (const extra of [{}, { weakNodeIds: ['ko.reading.negation'] }, { masteredNodeIds: ['ko.reading.detail'], maxItems: 10 }]) {
        for (const vessel of ['education', 'voice']) {
          const input = { vessel, topikLevel, ...(strataMap ? { strataMap } : {}), ...extra };
          assert.deepEqual(M.selectStrataRecommendations(input), edu.selectStrataRecommendations(input), `${topikLevel} ${vessel}`);
        }
      }
    }
  }
  for (const tutorId of [...edu.EDU_SUPPORTED_TUTORS, 'nobody']) {
    const v = { warmth: 0.99, directness_push: 0.01, formality: 0.5 };
    assert.deepEqual(M.clampPersonaToTutorEnvelope(v, tutorId), edu.clampPersonaToTutorEnvelope(v, tutorId), tutorId);
  }
});

test('모델 티어: 예산 경계(0 · 3,999 · 4,000 · 4,999 · 5,000)와 고위험 관문에서 resolveModelTier가 정본과 같다', () => {
  for (const monthlySpentKrw of [0, 3_999, 4_000, 4_999, 5_000, 9_999, -1, 'x']) {
    for (const categoryId of ['neutral_default', 'work_chief', 'study_pacemaker']) {
      for (const highRiskGate of [null, { blocked_high_risk: true }, { caution_mode: true }]) {
        const input = { budgetState: { monthlySpentKrw }, categoryId, highRiskGate };
        assert.deepEqual(M.resolveModelTier(input), voice.resolveModelTier(input), JSON.stringify(input));
      }
    }
  }
});
