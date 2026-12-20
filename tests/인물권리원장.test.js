'use strict';
// 아티스트 IP 권리 원장 — 검증 규칙 단위 시험 + 실제 catalog.json·roster-v2.json 동기화 회귀 + CLI.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { pathToFileURL } = require('node:url');

const ROOT = path.resolve(__dirname, '..');
const CAST = path.join(ROOT, 'docs', '마케팅', 'PULSE_AI모델_캐스팅_20260930');
const LIB = pathToFileURL(path.join(ROOT, 'tools', 'lib', '인물권리원장규칙.mjs')).href;
const CLI = path.join(ROOT, 'tools', '인물권리원장.mjs');
// GA15: UTF-8 BOM이 붙은 JSON도 모듈 로드 단계에서 읽는다.
const readJson = (p) => JSON.parse(fs.readFileSync(p, 'utf8').replace(/^\uFEFF/, ''));
const LEDGER = readJson(path.join(CAST, 'ip-rights-ledger.json'));
const CATALOG = readJson(path.join(CAST, 'catalog.json'));
const ROSTER = readJson(path.join(CAST, 'roster-v2.json'));
// 고정 가상 원장(FIXTURE)의 기준 시각. 실원장 시험은 이 값이 아니라 그때그때의 new Date()로 본다.
const NOW = new Date('2026-12-09T00:00:00+09:00');
const PENDING_AUDIT = (note) => ({ status: 'pending', maxRealPersonScore: null, threshold: 0.35, checkedAt: null, method: null, note });
const NA_AUDIT = () => ({ status: 'not_applicable', maxRealPersonScore: null, threshold: null, checkedAt: null, method: null, note: '본인 동의' });
// cleared 감사 견본. 장면별 연기 보이스(per_scene_acting)의 목소리 감사는 측정한 컷(assetRef)이 있어야 하므로 늘 함께 적는다.
const CLEARED = (over = {}) => ({ status: 'cleared', maxRealPersonScore: 0.1, threshold: 0.35, checkedAt: '2026-12-08', method: '시험용', assetRef: 'test://scene/001.wav', ...over });
// 실존 인물 항목을 바꿔 넣는 가상 값(실존 대표 이름 · 원본 경로가 임시 폴더에 한 바이트도 쓰이지 않게).
const FAKE_REAL = Object.freeze({ nameKo: '가상대표', nameEn: 'DEMO', sourceRef: 'test://fixture#M03', subject: '가상대표 본인 (시험)', proof: '시험용 동의 근거', source: '시험용 출처', licenseRef: 'test://fixture/voice-consent#M03' });

/**
 * 고정 가상 원장. 이름·그룹·분류는 로스터 동기화를 위해 실원장에서 옮기되, 실존 인물 동의 내용은 가상 값으로 바꾸고
 * 감사·라이선스 상태는 실원장과 상관없이 고정한다(실원장이 바뀌어도 이 시험의 기대값은 그대로다).
 *   활동 19개(12-20 모루가 와서 20개): 실존이 아닌 항목은 얼굴·목소리 pending, M03은 본인 동의로 not_applicable. 활동 LoRA는 상용 라이선스 + 근거 문서.
 */
function makeFixture() {
  const led = structuredClone(LEDGER);
  led.title = '시험용 가상 원장';
  led.note = '시험용 가상 원장';
  for (const e of led.entries) {
    if (e.originType === 'real_person_with_consent') {
      e.nameKo = FAKE_REAL.nameKo;
      e.nameEn = FAKE_REAL.nameEn;
      e.sourceRefs = [FAKE_REAL.sourceRef];
      e.realPersonConsent = { subjectId: e.id, subject: FAKE_REAL.subject, verified: true, proof: FAKE_REAL.proof, source: FAKE_REAL.source, scope: ['face', 'voice'] };
      e.consentProof = FAKE_REAL.proof;
      e.voiceRights.licenseStatus = 'self_consented';
      e.voiceRights.licenseRef = FAKE_REAL.licenseRef;
      e.faceSimilarityAudit = NA_AUDIT();
      e.voiceSimilarityAudit = NA_AUDIT();
    } else {
      e.faceSimilarityAudit = PENDING_AUDIT('시험');
      e.voiceSimilarityAudit = PENDING_AUDIT('시험');
    }
    if (e.status === 'active') {
      e.loraRights.required = true;
      e.loraRights.baseModelLicense = 'commercial_verified';
      e.loraRights.licenseRef = '시험용 라이선스 문서';
      e.voiceRights.expiresAt = null;
      if (e.originType !== 'real_person_with_consent') {
        e.voiceRights.licenseStatus = 'verified';
        e.voiceRights.licenseRef = '시험용 목소리 라이선스 문서';
      }
    }
  }
  return led;
}
const FIXTURE = makeFixture();
/** 가상 원장과 맞춘 카탈로그 · 로스터(M03 행은 가상 값만 남긴다). */
function makeFixtureSources() {
  const catalog = structuredClone(CATALOG);
  catalog.models.M03 = {};
  // 로스터는 동기화에 쓰는 칸만 남긴다(다른 행의 제작 메모에도 실존 대표 이름이 들어 있다).
  const roster = {
    models: ROSTER.models.map((m) => {
      const row = { key: m.code, code: m.code, name: m.name, concept: m.concept };
      if (Object.hasOwn(m, 'realPerson')) row.realPerson = m.realPerson;
      if (Object.hasOwn(m, 'retired')) row.retired = m.retired;
      return m.code === 'M03' ? { ...row, name: FAKE_REAL.nameKo, realPerson: true } : row;
    }),
  };
  return { catalog, roster };
}
const { catalog: FIX_CATALOG, roster: FIX_ROSTER } = makeFixtureSources();
const FIXTURE_ACTIVE = FIXTURE.entries.filter((e) => e.status === 'active').length;
/** 모델마다 자기 측정 컷을 적은 cleared 감사(A3 · GA12: 여러 모델이 같은 컷을 쓰면 DUPLICATE_VOICE_AUDIT_ASSET_REF). */
const CLEARED_FOR = (id, over = {}) => CLEARED({ assetRef: `test://scene/${id}.wav`, ...over });
/** 원장의 장면별 연기 보이스 cleared 목소리 감사 측정 컷을 그대로 옮긴 출시 음성 자산 표(엄격 검증용). */
const releaseOf = (led) => Object.fromEntries(led.entries
  .filter((e) => e.status === 'active' && e.voiceRights?.mode === 'per_scene_acting' && e.voiceSimilarityAudit?.status === 'cleared')
  .map((e) => [e.id, e.voiceSimilarityAudit.assetRef]));

/**
 * GA6 · GA13: 임시 파일에 쓰는 CLI 시험용 가상 환경. 실원장 · 실카탈로그 · 실로스터를 복제하지 않고 처음부터 쓴다.
 *   T01 그룹 아이돌 · T02 솔로 · T03 실존 가상대표(본인 동의, subjectId T03) · T04 퇴역 광고 모델.
 */
function makeSyntheticEnv() {
  const pending = () => ({ status: 'pending', maxRealPersonScore: null, threshold: 0.35, checkedAt: null, method: null, note: '시험' });
  const na = () => ({ status: 'not_applicable', maxRealPersonScore: null, threshold: null, checkedAt: null, method: null, note: '본인 동의' });
  const lora = (over = {}) => ({ required: true, commercialAllowed: true, baseModelLicense: 'commercial_verified', licenseRef: 'test://license/lora', trainingSource: 'synthetic_inhouse_only', ...over });
  const voice = (over = {}) => ({ mode: 'per_scene_acting', commercialAllowed: true, consentType: 'licensed_provider_or_original', licenseStatus: 'verified', licenseRef: 'test://license/voice', expiresAt: null, ...over });
  const base = (id, nameKo, category, group, over = {}) => ({
    id, nameKo, nameEn: nameKo, category, group, status: 'active', assetOwnership: 'SYNK_IP', originType: 'synthetic_virtual', realPersonConsent: null,
    faceSimilarityAudit: pending(), voiceSimilarityAudit: pending(), loraRights: lora(), voiceRights: voice(), sourceRefs: [`test://synthetic#${id}`], ...over,
  });
  const ledger = {
    title: '시험용 가상 원장', note: '시험용 가상 원장',
    entries: [
      base('T01', '시험아이돌', 'virtual_idol', 'TESTGRP'),
      base('T02', '시험솔로', 'solo_model', null),
      base('T03', '가상대표', 'ad_model', null, {
        nameEn: 'DEMO', originType: 'real_person_with_consent',
        realPersonConsent: { subjectId: 'T03', subject: '가상대표 본인 (시험)', verified: true, proof: '시험용 동의 근거', source: '시험용 출처', scope: ['face', 'voice'] },
        faceSimilarityAudit: na(), voiceSimilarityAudit: na(),
        loraRights: lora({ trainingSource: 'real_person_consented_photos' }),
        voiceRights: voice({ mode: 'own_voice', consentType: 'real_person_self_consent', licenseStatus: 'self_consented', licenseRef: 'test://consent/T03' }),
      }),
      base('T04', '시험퇴역', 'ad_model', null, {
        status: 'retired', retiredReason: '시험 퇴역',
        loraRights: lora({ commercialAllowed: false, baseModelLicense: 'pending_verification', licenseRef: null }),
        voiceRights: voice({ commercialAllowed: false, licenseStatus: 'pending_verification', licenseRef: null }),
      }),
    ],
  };
  const catalog = { groups: [{ id: 'TESTGRP', members: [{ code: 'T01' }] }], solos: [{ code: 'T02' }], models: { T01: {}, T02: {}, T03: {}, T04: { retired: true } } };
  const roster = {
    models: [
      { code: 'T01', name: '시험아이돌', concept: '아이돌' },
      { code: 'T02', name: '시험솔로', concept: '아이돌' },
      { code: 'T03', name: '가상대표', concept: '개성', realPerson: true },
      { code: 'T04', name: '시험퇴역', concept: '리얼', retired: true },
    ],
  };
  return { ledger, catalog, roster };
}
/** 가상 환경을 임시 폴더에 쓰고 { ledger, args, texts }를 돌려준다(원장은 mutate로 바꿀 수 있다). */
function writeSyntheticEnv(d, mutate = () => {}) {
  const env = makeSyntheticEnv();
  mutate(env);
  const files = { ledger: path.join(d, 'ledger.json'), catalog: path.join(d, 'catalog.json'), roster: path.join(d, 'roster.json') };
  const texts = { ledger: JSON.stringify(env.ledger), catalog: JSON.stringify(env.catalog), roster: JSON.stringify(env.roster) };
  for (const k of Object.keys(files)) fs.writeFileSync(files[k], texts[k]);
  return { env, files, texts, args: ['--원장', files.ledger, '--카탈로그', files.catalog, '--로스터', files.roster] };
}

let L;
test.before(async () => { L = await import(LIB); });
const clone = () => structuredClone(FIXTURE);
/** 시험마다 임시 폴더를 만들고 시험이 끝나면 지운다. */
const tmpDir = (t) => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), '인물권리-'));
  t.after(() => fs.rmSync(d, { recursive: true, force: true }));
  return d;
};
/** 가상 환경의 카탈로그 · 로스터만 임시 폴더에 쓰고 CLI에 넘길 인자를 돌려준다. */
const fixtureSourceArgs = (d) => writeSyntheticEnv(d).args.slice(2);
/** 실원장 상태에서 기대 대기 수를 규칙 모듈과 따로 계산한다. */
function expectedPending(ledger) {
  const out = { face: 0, voice: 0, license: 0, voiceLicense: 0, entries: new Set() };
  for (const e of ledger.entries) {
    if (e.status !== 'active') continue;
    const real = e.originType === 'real_person_with_consent';
    const scope = real && Array.isArray(e.realPersonConsent?.scope) ? e.realPersonConsent.scope : [];
    const faceEx = e.faceSimilarityAudit?.status === 'not_applicable' && scope.includes('face');
    const voiceEx = e.voiceSimilarityAudit?.status === 'not_applicable' && scope.includes('voice') && e.voiceRights?.mode === 'own_voice';
    const measured = (st) => st === 'cleared' || st === 'blocked';
    const faceP = !measured(e.faceSimilarityAudit?.status) && !faceEx;
    const voiceP = !measured(e.voiceSimilarityAudit?.status) && !voiceEx;
    const licP = e.loraRights?.required === true && e.loraRights?.baseModelLicense === 'pending_verification';
    const vlicP = e.voiceRights?.licenseStatus === 'pending_verification';
    if (faceP) out.face++;
    if (voiceP) out.voice++;
    if (licP) out.license++;
    if (vlicP) out.voiceLicense++;
    if (faceP || voiceP || licP || vlicP) out.entries.add(e.id);
  }
  return out;
}
/**
 * GA7: 실원장을 출시 음성 자산 표 없이 엄격 검증할 때의 기대 오류 수를 규칙 모듈과 따로 계산한다.
 * 유사도 대기는 항목당 1건, 라이선스 · 목소리 이용권 대기는 각 1건, 장면별 연기 보이스의 cleared 목소리 감사는 출시 자산 누락 1건.
 */
function expectedStrictErrors(ledger) {
  const out = { similarity: 0, license: 0, voiceLicense: 0, releaseAsset: 0, total: 0 };
  for (const e of ledger.entries) {
    if (e.status !== 'active') continue;
    const one = expectedPending({ entries: [e] });
    if (one.face || one.voice) out.similarity++;
    out.license += one.license;
    out.voiceLicense += one.voiceLicense;
    if (e.voiceRights?.mode === 'per_scene_acting' && e.voiceSimilarityAudit?.status === 'cleared') out.releaseAsset++;
  }
  out.total = out.similarity + out.license + out.voiceLicense + out.releaseAsset;
  return out;
}
const get = (led, id) => led.entries.find((e) => e.id === id);
const codes = (r) => r.errors.map((e) => e.code);

test('실원장: 일반 모드 통과, 미실측 유사도와 미대조 라이선스는 경고로 정직하게 집계', () => {
  const r = L.validateLedger(LEDGER, { now: new Date() });
  assert.equal(r.ok, true, JSON.stringify(r.errors));
  const exp = expectedPending(LEDGER);
  assert.equal(r.pending.face, exp.face);
  assert.equal(r.pending.voice, exp.voice);
  assert.equal(r.pending.license, exp.license);
  assert.equal(r.pending.voiceLicense, exp.voiceLicense);
  assert.deepEqual(new Set(r.pending.entries), exp.entries);
  assert.equal(r.pending.entries.length, new Set(r.pending.entries).size);
  assert.ok(r.warnings.every((w) => ['PENDING_SIMILARITY_AUDIT', 'PENDING_BASE_MODEL_LICENSE', 'PENDING_VOICE_LICENSE'].includes(w.code)));
  // A3 · GA6: 경고 종류별 건수를 따로 단언한다(유사도 경고는 항목당 1건이라 얼굴 · 목소리 중 하나라도 대기인 항목 수).
  const activeIds = LEDGER.entries.filter((e) => e.status === 'active');
  const simPending = activeIds.filter((e) => {
    const one = L.validateLedger({ entries: [e] }, { now: new Date() });
    return one.pending.face + one.pending.voice > 0;
  }).length;
  assert.equal(r.warnings.filter((w) => w.code === 'PENDING_SIMILARITY_AUDIT').length, simPending);
  assert.equal(r.warnings.filter((w) => w.code === 'PENDING_BASE_MODEL_LICENSE').length, exp.license);
  assert.equal(r.warnings.filter((w) => w.code === 'PENDING_VOICE_LICENSE').length, exp.voiceLicense);
  assert.equal(r.warnings.length > 0, exp.entries.size > 0);
});

test('실원장: 실제 catalog.json·roster-v2.json과 동기화 통과', () => {
  const r = L.checkRosterSync(LEDGER, CATALOG, ROSTER);
  assert.equal(r.ok, true, JSON.stringify(r.errors));
});

test('실원장: 등재 구성(아이돌 8·솔로 2·광고 1·퇴역 6·캐릭터 6·마스코트 2)', () => {
  const by = (pred) => LEDGER.entries.filter(pred).map((e) => e.id).sort();
  assert.deepEqual(by((e) => e.group === 'RIVET' && e.status === 'active'), ['F08', 'F12', 'F13', 'F14']);
  assert.deepEqual(by((e) => e.group === 'NOCTIN' && e.status === 'active'), ['M11', 'M12', 'M13', 'M14']);
  assert.deepEqual(by((e) => e.category === 'solo_model'), ['M07', 'M08']);
  assert.deepEqual(by((e) => e.category === 'ad_model' && e.status === 'active'), ['M03']);
  assert.deepEqual(by((e) => e.status === 'retired'), ['F09', 'F10', 'F11', 'F15', 'M09', 'M10']);
  assert.ok(LEDGER.entries.filter((e) => e.status === 'retired' && e.id !== 'F15').every((e) => e.retiredReason === '2026-12-09 OPALIN·SWELL 해체 퇴역'));
  const retired = get(LEDGER, 'F15');
  assert.match(retired.retiredReason, /2026-12-15 RIVET/);
  assert.equal(retired.voiceRights.commercialAllowed, false);
  assert.equal(retired.loraRights.commercialAllowed, false);
  assert.deepEqual(by((e) => e.category === 'original_character'), ['CHAR-BITO', 'CHAR-MONGLE', 'CHAR-MORU', 'CHAR-NOYA', 'CHAR-SOLIO', 'CHAR-YUZU']);
  assert.deepEqual(by((e) => e.category === 'learning_mascot'), ['MASCOT-KKAMONG', 'MASCOT-MARINE']);
  // GA7: 까몽 · 마린 원장은 각자 자기 정본 파일을 가리킨다.
  assert.ok(get(LEDGER, 'MASCOT-KKAMONG').sourceRefs.includes('docs/캐릭터/정본_4K/까몽_본체.png'));
  assert.ok(get(LEDGER, 'MASCOT-MARINE').sourceRefs.includes('docs/캐릭터/정본_4K/마린_본체.png'));
  assert.ok(!get(LEDGER, 'MASCOT-KKAMONG').sourceRefs.some((r) => r.includes('마린')));
  assert.ok(!get(LEDGER, 'MASCOT-MARINE').sourceRefs.some((r) => r.includes('까몽')));
  for (const id of ['MASCOT-KKAMONG', 'MASCOT-MARINE']) {
    const refs = get(LEDGER, id).sourceRefs;
    assert.ok(refs.includes('tools/lib/마스코트자산.js'));
    for (const r of refs) assert.ok(fs.existsSync(path.join(ROOT, r.split('#')[0])), r);
  }
  assert.equal(LEDGER.entries.length, 25);
});

test('실원장: 이름은 roster-v2와 100% 같고, 실존 인물은 M03 하나뿐이다', () => {
  for (const m of ROSTER.models) assert.equal(get(LEDGER, m.code).nameKo, m.name, m.code);
  const real = LEDGER.entries.filter((e) => e.originType === 'real_person_with_consent');
  assert.deepEqual(real.map((e) => e.id), ['M03']);
  assert.equal(real[0].consentProof, 'SYNK 대표 양유호 본인 동의 (캐스팅북 정본 기재)');
  assert.equal(real[0].realPersonConsent.verified, true);
  const models = LEDGER.entries.filter((e) => /^[FM]\d\d$/.test(e.id) && e.id !== 'M03');
  assert.equal(models.length, 16);
  assert.ok(models.every((e) => e.originType === 'synthetic_virtual'));
});

test('실원장: 감사 기록은 상태와 맞게 적혀 있다(pending은 비움, cleared는 모두 채움)', () => {
  // GA17: 실제 감사 완료(cleared) 기록이 들어와도 깨지지 않게, 상태별로 기록이 맞는지만 본다.
  const DAY = /^\d{4}-\d{2}-\d{2}/;
  for (const e of LEDGER.entries) {
    for (const k of ['faceSimilarityAudit', 'voiceSimilarityAudit']) {
      const a = e[k];
      const where = `${e.id} ${k}`;
      // GA5: 퇴역 항목은 과거 차단(blocked) 이력을 남길 수 있다.
      assert.ok(['pending', 'cleared', 'not_applicable', ...(e.status === 'retired' ? ['blocked'] : [])].includes(a.status), where);
      if (a.status === 'pending' || a.status === 'not_applicable') {
        assert.equal(a.maxRealPersonScore, null, where); // 실측 전 점수를 꾸며 쓰지 않음
        assert.equal(a.checkedAt, null, where);
      }
      if (a.status === 'cleared') {
        assert.ok(typeof a.threshold === 'number' && a.threshold >= 0 && a.threshold <= 1, where);
        assert.ok(typeof a.maxRealPersonScore === 'number' && a.maxRealPersonScore >= 0 && a.maxRealPersonScore <= a.threshold, where);
        assert.ok(typeof a.checkedAt === 'string' && DAY.test(a.checkedAt), where);
        assert.ok(typeof a.method === 'string' && a.method.trim(), where);
      }
    }
    assert.equal(e.assetOwnership, 'SYNK_IP');
  }
});

test('GA17: 가상 원장에서 얼굴 감사 하나를 cleared로 바꾸면 대기가 정확히 하나 준다', () => {
  // GA13 · GA14: 실원장 상태와 상관없는 고정 가상 원장에서 감소를 본다.
  const before = L.validateLedger(FIXTURE, { now: NOW });
  assert.equal(before.ok, true, JSON.stringify(before.errors));
  assert.equal(before.pending.face, FIXTURE_ACTIVE - 1);
  const led = clone();
  const target = get(led, 'F12');
  Object.assign(target.faceSimilarityAudit, { status: 'cleared', maxRealPersonScore: 0.21, checkedAt: '2026-12-08', method: '얼굴 임베딩 대조' });
  const r = L.validateLedger(led, { now: NOW });
  assert.equal(r.ok, true, JSON.stringify(r.errors));
  assert.equal(r.pending.face, before.pending.face - 1);
  assert.equal(r.pending.voice, before.pending.voice);
});

test('소유권 경계: 고객사 마스코트나 미지정 소유권이 섞이면 차단', () => {
  const led = clone();
  led.entries.push({ ...structuredClone(get(led, 'MASCOT-MARINE')), id: 'CLIENT-BAKERY', nameKo: '빵집 곰', assetOwnership: 'CLIENT_ASSET' });
  assert.ok(codes(L.validateLedger(led, { now: NOW })).includes('OWNERSHIP_BOUNDARY_VIOLATION'));
  const led2 = clone();
  delete get(led2, 'F12').assetOwnership;
  assert.ok(codes(L.validateLedger(led2, { now: NOW })).includes('OWNERSHIP_BOUNDARY_VIOLATION'));
});

test('스키마: 중복 ID·허용 외 값·권리 블록 누락·원장 꼴 이상', () => {
  const led = clone();
  led.entries.push(structuredClone(get(led, 'F12')));
  assert.ok(codes(L.validateLedger(led, { now: NOW })).includes('DUPLICATE_ID'));
  for (const [k, val] of [['category', 'idol'], ['status', 'paused'], ['originType', 'unknown']]) {
    const l2 = clone();
    get(l2, 'F13')[k] = val;
    assert.ok(codes(L.validateLedger(l2, { now: NOW })).includes('INVALID_FIELD'), k);
  }
  for (const k of ['loraRights', 'voiceRights', 'faceSimilarityAudit', 'voiceSimilarityAudit']) {
    const l2 = clone();
    delete get(l2, 'F14')[k];
    assert.ok(codes(L.validateLedger(l2, { now: NOW })).includes('MISSING_RIGHTS_BLOCK'), k);
  }
  assert.equal(L.validateLedger({}, { now: NOW }).ok, false);
  assert.equal(L.validateLedger({ entries: [] }, { now: NOW }).ok, false);
  const l3 = clone();
  delete get(l3, 'F09').retiredReason;
  assert.ok(codes(L.validateLedger(l3, { now: NOW })).includes('MISSING_FIELD'));
});

test('실존 인물 동의: subject·verified 누락이면 차단', () => {
  for (const mut of [(c) => { c.verified = false; }, (c) => { delete c.subject; }, (c) => { c.verified = 'true'; }]) {
    const led = clone();
    mut(get(led, 'M03').realPersonConsent);
    assert.ok(codes(L.validateLedger(led, { now: NOW })).includes('MISSING_REAL_PERSON_CONSENT'));
  }
  const led = clone();
  get(led, 'M03').realPersonConsent = null;
  assert.ok(codes(L.validateLedger(led, { now: NOW })).includes('MISSING_REAL_PERSON_CONSENT'));
});

test('상용 불가·목소리 이용권 만료 차단', () => {
  const led = clone();
  get(led, 'F14').loraRights.commercialAllowed = false;
  get(led, 'M11').voiceRights.commercialAllowed = 'yes';
  assert.equal(codes(L.validateLedger(led, { now: NOW })).filter((c) => c === 'COMMERCIAL_NOT_ALLOWED').length, 2);
  const led2 = clone();
  get(led2, 'M12').voiceRights.expiresAt = '2026-12-01';
  assert.ok(codes(L.validateLedger(led2, { now: NOW })).includes('VOICE_LICENSE_EXPIRED'));
  get(led2, 'M12').voiceRights.expiresAt = '2027-12-01';
  assert.equal(L.validateLedger(led2, { now: NOW }).ok, true);
  get(led2, 'M12').voiceRights.expiresAt = '언젠가';
  assert.ok(codes(L.validateLedger(led2, { now: NOW })).includes('INVALID_FIELD'));
  // 퇴역 모델은 상용 false여도 통과
  assert.equal(get(LEDGER, 'F09').loraRights.commercialAllowed, false);
});

test('유사도 감사: blocked는 일반 모드에서도 차단, 꾸민 cleared도 차단', () => {
  const led = clone();
  get(led, 'F08').faceSimilarityAudit.status = 'blocked';
  assert.ok(codes(L.validateLedger(led, { now: NOW })).includes('SIMILARITY_BLOCKED'));
  const bad = [
    { status: 'cleared', maxRealPersonScore: null, threshold: 0.35, checkedAt: '2026-12-01', method: 'x' },
    CLEARED({ maxRealPersonScore: 0.5, threshold: 0.35, checkedAt: '2026-12-01', method: 'x' }),
    { status: 'cleared', maxRealPersonScore: 0.2, threshold: 0.35, checkedAt: null, method: 'x' },
    CLEARED({ maxRealPersonScore: 0.2, threshold: 0.35, checkedAt: '2026-12-01', method: null }),
  ];
  for (const a of bad) {
    const l2 = clone();
    get(l2, 'M07').voiceSimilarityAudit = a;
    assert.ok(codes(L.validateLedger(l2, { now: NOW })).includes('INVALID_CLEARED_AUDIT'), JSON.stringify(a));
  }
  const l3 = clone();
  Object.assign(get(l3, 'M08').faceSimilarityAudit, { maxRealPersonScore: 0.1 });
  assert.ok(codes(L.validateLedger(l3, { now: NOW })).includes('INVALID_PENDING_AUDIT'));
});

test('엄격 모드: pending이 하나라도 있으면 차단, 모두 cleared면 통과', () => {
  const real = L.validateLedger(LEDGER, { strict: true, now: new Date() });
  assert.equal(real.ok, expectedPending(LEDGER).entries.size === 0);
  assert.ok(codes(real).every((c) => ['PENDING_SIMILARITY_AUDIT', 'PENDING_BASE_MODEL_LICENSE', 'PENDING_VOICE_LICENSE'].includes(c)), JSON.stringify(real.errors.slice(0, 3)));
  const r = L.validateLedger(FIXTURE, { strict: true, now: NOW });
  assert.equal(r.ok, false);
  assert.ok(codes(r).every((c) => c === 'PENDING_SIMILARITY_AUDIT'));
  const led = clone();
  for (const e of led.entries) {
    if (e.status !== 'active' || e.originType === 'real_person_with_consent') continue;
    for (const k of ['faceSimilarityAudit', 'voiceSimilarityAudit']) e[k] = CLEARED_FOR(e.id, { maxRealPersonScore: 0.1, threshold: 0.35, checkedAt: '2026-12-08', method: '시험용' });
  }
  const ok = L.validateLedger(led, { strict: true, now: NOW, releaseVoiceAssets: releaseOf(led) });
  assert.equal(ok.ok, true, JSON.stringify(ok.errors.slice(0, 3)));
  // A3 · GA12: 출시 음성 자산 표 없이 엄격 검증하면 장면별 연기 보이스마다 MISSING_RELEASE_VOICE_ASSET
  const noRel = L.validateLedger(led, { strict: true, now: NOW });
  assert.equal(codes(noRel).filter((c) => c === 'MISSING_RELEASE_VOICE_ASSET').length, Object.keys(releaseOf(led)).length);
});

test('동기화: 누락·이름 불일치·그룹/솔로 불일치·실존 여부 불일치를 잡는다', () => {
  const led = clone();
  led.entries = led.entries.filter((e) => e.id !== 'M14');
  assert.ok(codes(L.checkRosterSync(led, FIX_CATALOG, FIX_ROSTER)).includes('ROSTER_MISSING'));
  const cases = [
    (l) => { get(l, 'F12').nameKo = '카리나'; },
    (l) => { get(l, 'F13').group = 'NOCTIN'; },
    (l) => { get(l, 'F14').status = 'retired'; },
    (l) => { get(l, 'M07').category = 'ad_model'; },
    (l) => { get(l, 'M11').originType = 'real_person_with_consent'; },
  ];
  for (const mut of cases) {
    const l2 = clone();
    mut(l2);
    assert.ok(codes(L.checkRosterSync(l2, FIX_CATALOG, FIX_ROSTER)).includes('ROSTER_MISMATCH'), mut.toString());
  }
  assert.equal(L.checkRosterSync(LEDGER, {}, ROSTER).ok, false);
});

test('요약·조회', () => {
  const s = L.summarize(LEDGER);
  assert.equal(s.total, LEDGER.entries.length);
  const byStatus = {};
  for (const e of LEDGER.entries) byStatus[e.status] = (byStatus[e.status] || 0) + 1;
  assert.deepEqual({ ...s.byStatus }, byStatus);
  assert.deepEqual(s.realPersonConsent, ['M03']);
  assert.equal(L.findEntry(LEDGER, 'f12').nameKo, '카린');
  assert.equal(L.findEntry(LEDGER, 'ZZZ'), null);
});

// ── CLI ──
const cli = (args) => spawnSync(process.execPath, [CLI, ...args], { encoding: 'utf8' });

test('CLI: 검증·동기화확인 실원장 exit 0, 엄격은 대기가 있으면 exit 2', () => {
  const v = cli(['검증', '--json']); // 오늘 기준
  assert.equal(v.status, 0, v.stdout + v.stderr);
  const j = JSON.parse(v.stdout);
  assert.equal(j.ok, true);
  assert.equal(j.pending.license, expectedPending(LEDGER).license);
  // GA9: 어떤 카탈로그 · 로스터와 대조했는지 결과에 남는다.
  assert.equal(j.catalog, path.join(CAST, 'catalog.json'));
  assert.equal(j.roster, path.join(CAST, 'roster-v2.json'));
  assert.equal(j.releaseVoiceAssets, null);
  const s = cli(['동기화확인', '--json']);
  assert.equal(s.status, 0, s.stdout + s.stderr);
  assert.equal(cli(['검증', '--엄격']).status, expectedStrictErrors(LEDGER).total ? 2 : 0);
});

test('CLI: 고정 가상 원장은 고정 --기준일로 일반 0 · 엄격 2', (t) => {
  const { args } = writeSyntheticEnv(tmpDir(t));
  const v = cli(['검증', ...args, '--기준일', '2026-12-09', '--json']);
  assert.equal(v.status, 0, v.stdout + v.stderr);
  assert.deepEqual(JSON.parse(v.stdout).pending.entries, ['T01', 'T02']);
  assert.equal(cli(['검증', ...args, '--기준일', '2026-12-09', '--엄격']).status, 2);
  assert.equal(cli(['동기화확인', ...args]).status, 0);
});

test('CLI: 요약·모델조회', () => {
  const s = cli(['요약', '--json']);
  assert.equal(s.status, 0);
  assert.equal(JSON.parse(s.stdout).total, 25);
  const m = cli(['모델조회', 'M03', '--json']);
  assert.equal(m.status, 0);
  assert.equal(JSON.parse(m.stdout).originType, 'real_person_with_consent');
  assert.equal(cli(['모델조회', 'X99']).status, 2);
});

test('CLI: 고객사 마스코트가 섞인 원장은 exit 2, 인자 오류는 exit 1', (t) => {
  const d = tmpDir(t);
  const { env, files, args } = writeSyntheticEnv(d, (x) => {
    x.ledger.entries.push({ ...structuredClone(x.ledger.entries[1]), id: 'CLIENT-CAFE', category: 'original_character', assetOwnership: 'CLIENT_ASSET' });
  });
  const p = files.ledger;
  const src = args.slice(2);
  const r = cli(['검증', ...args, '--json']);
  assert.equal(r.status, 2);
  assert.ok(JSON.parse(r.stdout).errors.some((e) => e.code === 'OWNERSHIP_BOUNDARY_VIOLATION'));
  const exp = structuredClone(env.ledger);
  exp.entries = exp.entries.filter((e) => e.id !== 'CLIENT-CAFE');
  get(exp, 'T01').voiceRights.expiresAt = '2027-01-01';
  fs.writeFileSync(p, JSON.stringify(exp));
  assert.equal(cli(['검증', '--원장', p, ...src, '--기준일', '2026-12-09']).status, 0);
  assert.equal(cli(['검증', '--원장', p, ...src, '--기준일', '2027-02-01']).status, 2);
  assert.equal(cli([]).status, 1); // r2 GB3: 하위 명령 누락은 usage 오류
  assert.equal(cli(['-h']).status, 0);
  assert.equal(cli(['--help']).status, 0);
  assert.equal(cli(['모름']).status, 1);
  assert.equal(cli(['모델조회']).status, 1);
  assert.equal(cli(['검증', '--원장', path.join(d, 'none.json')]).status, 1);
  fs.writeFileSync(p, '{broken');
  assert.equal(cli(['검증', '--원장', p]).status, 1);
  assert.equal(cli(['검증', '--기준일', '12/09']).status, 1);
  assert.equal(cli(['요약', '--엄격']).status, 1);
});


// ── GA9~GA16 회귀 ──
test('GA9: 달력에 없는 감사일·만료일은 통과시키지 않고, CLI --기준일도 막는다', () => {
  const led = clone();
  get(led, 'M07').voiceSimilarityAudit = CLEARED({ maxRealPersonScore: 0.1, threshold: 0.35, checkedAt: '2026-11-31', method: 'x' });
  assert.ok(codes(L.validateLedger(led, { now: NOW })).includes('INVALID_CLEARED_AUDIT'));
  for (const bad of ['2027-02-30', '2026-11-31', '2027-13-01']) {
    const l2 = clone();
    get(l2, 'M12').voiceRights.expiresAt = bad;
    assert.ok(codes(L.validateLedger(l2, { now: NOW })).includes('INVALID_FIELD'), bad);
  }
  assert.equal(cli(['검증', '--기준일', '2026-11-31']).status, 1);
  assert.equal(cli(['검증', '--기준일', '2026-02-29']).status, 1);
});

test('GA10: 만료일은 한국 날짜 끝까지 유효, 감사일은 한국 날짜 시작으로 읽는다', (t) => {
  const led = clone();
  get(led, 'M12').voiceRights.expiresAt = '2026-12-09';
  assert.equal(L.validateLedger(led, { now: new Date('2026-12-09T20:00:00+09:00') }).ok, true);
  assert.ok(codes(L.validateLedger(led, { now: new Date('2026-12-10T00:00:00+09:00') })).includes('VOICE_LICENSE_EXPIRED'));
  const l2 = clone();
  get(l2, 'M07').voiceSimilarityAudit = CLEARED({ maxRealPersonScore: 0.1, threshold: 0.35, checkedAt: '2026-12-09', method: 'x' });
  assert.equal(L.validateLedger(l2, { now: new Date('2026-12-09T08:00:00+09:00') }).ok, true);
  // CLI --기준일은 그날 한국 시각 끝: 그날 만료인 이용권은 아직 유효
  const { args } = writeSyntheticEnv(tmpDir(t), (x) => { get(x.ledger, 'T01').voiceRights.expiresAt = '2026-12-09'; });
  const r = cli(['검증', ...args, '--기준일', '2026-12-09', '--json']);
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.equal(JSON.parse(r.stdout).now, '2026-12-09T14:59:59.999Z');
  assert.equal(cli(['검증', ...args, '--기준일', '2026-12-10']).status, 2);
});

test('GA11: 본인 동의 범위로 얼굴·목소리 감사 면제를 따로 가른다', () => {
  assert.deepEqual(L.auditExemption(get(LEDGER, 'M03')), { face: true, voice: true });
  // 얼굴만 동의했는데 목소리 감사를 건너뛰면 차단
  const led = clone();
  get(led, 'M03').realPersonConsent.scope = ['face'];
  assert.ok(codes(L.validateLedger(led, { now: NOW })).includes('AUDIT_EXEMPTION_NOT_ALLOWED'));
  // 목소리를 장면 연기 보이스로 쓰면 voice 동의가 있어도 목소리 감사를 건너뛸 수 없다
  const l2 = clone();
  // 장면 연기 보이스로 바꾸면 본인 동의 목소리(self_consented)가 아니므로 이용권은 대조 문서(verified)로 적는다.
  Object.assign(get(l2, 'M03').voiceRights, { mode: 'per_scene_acting', licenseStatus: 'verified', licenseRef: '시험용 목소리 라이선스 문서' });
  const r2 = L.validateLedger(l2, { now: NOW });
  assert.ok(r2.errors.some((x) => x.code === 'AUDIT_EXEMPTION_NOT_ALLOWED' && x.field === 'voiceSimilarityAudit.status'));
  // 목소리 감사를 pending으로 돌리면 통과하되 미실측 목소리로 집계된다
  get(l2, 'M03').voiceSimilarityAudit.status = 'pending';
  const r3 = L.validateLedger(l2, { now: NOW });
  assert.equal(r3.ok, true, JSON.stringify(r3.errors));
  assert.ok(r3.pending.entries.includes('M03'));
  assert.equal(r3.pending.voice, FIXTURE_ACTIVE);
  assert.equal(r3.pending.face, FIXTURE_ACTIVE - 1);
  // 목소리만 동의했는데 얼굴 감사를 건너뛰면 차단
  const l4 = clone();
  get(l4, 'M03').realPersonConsent.scope = ['voice'];
  assert.ok(L.validateLedger(l4, { now: NOW }).errors.some((x) => x.code === 'AUDIT_EXEMPTION_NOT_ALLOWED' && x.field === 'faceSimilarityAudit.status'));
});

test('GA12: cleared인데 측정일이 기준 시각보다 미래면 차단', () => {
  const led = clone();
  get(led, 'M07').faceSimilarityAudit = CLEARED({ maxRealPersonScore: 0.1, threshold: 0.35, checkedAt: '2026-12-20', method: 'x' });
  assert.ok(codes(L.validateLedger(led, { now: NOW })).includes('FUTURE_AUDIT_DATE'));
  get(led, 'M07').faceSimilarityAudit.checkedAt = '2026-12-10T00:00:00+09:00';
  assert.ok(codes(L.validateLedger(led, { now: NOW })).includes('FUTURE_AUDIT_DATE'));
  get(led, 'M07').faceSimilarityAudit.checkedAt = '2026-12-08';
  assert.equal(L.validateLedger(led, { now: NOW }).ok, true);
});

test('GA13: 실존 인물 동의는 subject·verified·proof 또는 source·scope가 모두 있어야 한다', () => {
  const muts = [
    (c) => { delete c.proof; delete c.source; },
    (c) => { c.proof = ' '; c.source = ''; },
    (c) => { delete c.scope; },
    (c) => { c.scope = []; },
    (c) => { c.scope = ['body']; },
    (c) => { c.scope = 'face'; },
    (c) => { c.scope = ['face', 'face']; },
    (c) => { c.subject = ''; },
  ];
  for (const mut of muts) {
    const led = clone();
    mut(get(led, 'M03').realPersonConsent);
    assert.ok(codes(L.validateLedger(led, { now: NOW })).includes('MISSING_REAL_PERSON_CONSENT'), mut.toString());
  }
  const ok = clone();
  delete get(ok, 'M03').realPersonConsent.proof; // source만 있어도 근거로 인정
  assert.equal(L.validateLedger(ok, { now: NOW }).ok, true);
  const c = get(LEDGER, 'M03').realPersonConsent;
  assert.ok(c.proof && c.source);
  assert.deepEqual(c.scope, ['face', 'voice']);
});

test('GA14: voiceRights.expiresAt 칸이 빠지면 차단, null 또는 YYYY-MM-DD만 허용', () => {
  const led = clone();
  delete get(led, 'F13').voiceRights.expiresAt;
  assert.ok(codes(L.validateLedger(led, { now: NOW })).includes('MISSING_VOICE_EXPIRES_AT'));
  for (const bad of ['2027-01-01T00:00:00Z', '2027/01/01', 20270101, '']) {
    const l2 = clone();
    get(l2, 'F13').voiceRights.expiresAt = bad;
    assert.ok(codes(L.validateLedger(l2, { now: NOW })).includes('INVALID_FIELD'), String(bad));
  }
  const l3 = clone();
  get(l3, 'F13').voiceRights.expiresAt = undefined;
  assert.ok(codes(L.validateLedger(l3, { now: NOW })).includes('INVALID_FIELD'));
  assert.ok(LEDGER.entries.every((e) => Object.prototype.hasOwnProperty.call(e.voiceRights, 'expiresAt')));
});

test('GA15: 그룹·솔로·광고 모델 분류와 group 칸을 catalog와 전수 대조', () => {
  const cases = [
    (l) => { get(l, 'M03').category = 'virtual_idol'; },
    (l) => { get(l, 'M03').group = 'RIVET'; },
    (l) => { get(l, 'M07').group = 'NOCTIN'; },
    (l) => { get(l, 'M03').category = 'solo_model'; },
  ];
  for (const mut of cases) {
    const l2 = clone();
    mut(l2);
    assert.ok(codes(L.checkRosterSync(l2, FIX_CATALOG, FIX_ROSTER)).includes('ROSTER_MISMATCH'), mut.toString());
  }
  // 퇴역 모델은 그룹 칸을 지녀도 광고 모델 검사 대상이 아니다
  assert.equal(L.checkRosterSync(LEDGER, CATALOG, ROSTER).ok, true);
});

test('GA16: 대소문자만 다른 ID 중복과 원문 코드 불일치를 막는다', () => {
  const led = clone();
  led.entries.push({ ...structuredClone(get(led, 'F12')), id: 'f12' });
  assert.ok(codes(L.validateLedger(led, { now: NOW })).includes('DUPLICATE_ID'));
  assert.ok(codes(L.checkRosterSync(led, FIX_CATALOG, FIX_ROSTER)).includes('DUPLICATE_ID'));
  const l2 = clone();
  get(l2, 'F12').id = 'f12';
  const r = L.checkRosterSync(l2, FIX_CATALOG, FIX_ROSTER);
  assert.ok(r.errors.some((x) => x.code === 'ROSTER_MISSING' && x.id === 'F12'), JSON.stringify(r.errors));
});


// ── r2 회귀(GA2 · GA3 · GA4 · GA13 · GB3 · GB4 · GB5) ──
test('r2 GA2: 실존 인물이 본인 목소리를 쓰면 동의 범위에 voice가 있어야 한다', () => {
  const led = clone();
  const m = get(led, 'M03');
  m.realPersonConsent.scope = ['face'];
  m.voiceSimilarityAudit = CLEARED({ maxRealPersonScore: 0.1, threshold: 0.35, checkedAt: '2026-12-01', method: '목소리 임베딩 대조' });
  const r = L.validateLedger(led, { now: NOW });
  assert.ok(codes(r).includes('MISSING_VOICE_CONSENT_SCOPE'), JSON.stringify(r.errors)); // cleared로 우회 불가
  assert.equal(r.ok, false);
  m.voiceRights.mode = 'per_scene_acting';
  m.voiceRights.consentType = 'licensed_provider_or_original'; // 본인 목소리 동의 표시도 거둬야 voice 범위 요구가 풀린다
  assert.ok(!codes(L.validateLedger(led, { now: NOW })).includes('MISSING_VOICE_CONSENT_SCOPE'));
  assert.ok(!codes(L.validateLedger(LEDGER, { now: new Date() })).includes('MISSING_VOICE_CONSENT_SCOPE'));
});

test('r2 GA3: LoRA를 쓰는 활동 항목은 허용된 상용 기반 모델 라이선스여야 한다', () => {
  for (const bad of [undefined, '', '  ', 'cc_by_nc_4_0', 'openrail_noncommercial', 'COMMERCIAL_VERIFIED']) {
    const led = clone();
    if (bad === undefined) delete get(led, 'F12').loraRights.baseModelLicense;
    else get(led, 'F12').loraRights.baseModelLicense = bad;
    assert.ok(codes(L.validateLedger(led, { now: NOW })).includes('INVALID_BASE_MODEL_LICENSE'), String(bad));
  }
  for (const okLic of L.ALLOWED_BASE_MODEL_LICENSES) {
    const led = clone();
    get(led, 'F12').loraRights.baseModelLicense = okLic;
    assert.ok(!codes(L.validateLedger(led, { now: NOW })).includes('INVALID_BASE_MODEL_LICENSE'), okLic);
  }
  // 퇴역 항목은 검사하지 않는다
  const ret = clone();
  get(ret, 'F09').loraRights.baseModelLicense = 'cc_by_nc_4_0';
  assert.ok(!codes(L.validateLedger(ret, { now: NOW })).includes('INVALID_BASE_MODEL_LICENSE'));
  // 실원장: 대조 전이면 pending_verification + licenseRef null, 대조했으면 상용 값 + 근거 문서.
  for (const e of LEDGER.entries.filter((x) => x.status === 'active' && x.loraRights?.required === true)) {
    const lic = e.loraRights.baseModelLicense;
    if (lic === 'pending_verification') assert.equal(e.loraRights.licenseRef, null, e.id);
    else {
      assert.ok(L.ALLOWED_BASE_MODEL_LICENSES.includes(lic), e.id);
      assert.ok(typeof e.loraRights.licenseRef === 'string' && e.loraRights.licenseRef.trim(), e.id);
    }
  }
});

test('r2 GA4: 카탈로그·로스터에서 빠진 활동 광고 모델은 ORPHAN_ACTIVE_MODEL로 막는다', () => {
  const led = clone();
  led.entries.push({ ...structuredClone(get(led, 'F08')), id: 'F99', nameKo: '고아 광고 모델', category: 'ad_model', group: null });
  const r = L.checkRosterSync(led, FIX_CATALOG, FIX_ROSTER);
  assert.ok(r.errors.some((x) => x.code === 'ORPHAN_ACTIVE_MODEL' && x.id === 'F99'), JSON.stringify(r.errors));
  // 카탈로그에만 있고 로스터에서 빠진 경우
  const roster = structuredClone(ROSTER);
  roster.models = roster.models.filter((m) => m.code !== 'M03');
  assert.ok(L.checkRosterSync(LEDGER, CATALOG, roster).errors.some((x) => x.code === 'ORPHAN_ACTIVE_MODEL' && x.id === 'M03'));
  // 퇴역 광고 모델은 막지 않는다
  const l2 = clone();
  l2.entries.push({ ...structuredClone(get(l2, 'F08')), id: 'F98', nameKo: '퇴역 광고', category: 'ad_model', group: null, status: 'retired', retiredReason: '시험' });
  assert.ok(!L.checkRosterSync(l2, FIX_CATALOG, FIX_ROSTER).errors.some((x) => x.code === 'ORPHAN_ACTIVE_MODEL'));
  assert.equal(L.checkRosterSync(LEDGER, CATALOG, ROSTER).ok, true);
});

test('r2 GB4: 프로토타입 키는 명령·옵션으로 오인하지 않는다', () => {
  for (const args of [['constructor'], ['toString'], ['__proto__'], ['검증', 'constructor'], ['검증', '__proto__', 'x'], ['요약', 'toString'], ['검증', '--원장', '  ']]) {
    const r = cli(args);
    assert.equal(r.status, 1, args.join(' ') + r.stdout + r.stderr);
  }
});

test('r2 GB5: 비 UTF-8 원장은 대체 문자로 깨지지 않고 1로 멈추며, UTF-8 BOM은 받는다', (t) => {
  // GA9: 실명·동의가 든 실원장 대신 가상 원장을 임시 파일에 쓰고, 끝나면 폴더째 지운다.
  const d = tmpDir(t);
  const bad = path.join(d, 'cp949.json');
  const body = Buffer.from(JSON.stringify(makeSyntheticEnv().ledger));
  fs.writeFileSync(bad, Buffer.concat([Buffer.from('{"note":"'), Buffer.from([0xbf, 0xc0, 0xc2, 0xa1]), Buffer.from('",'), body.subarray(1)]));
  const r = cli(['요약', '--원장', bad]);
  assert.equal(r.status, 1, r.stdout + r.stderr);
  assert.match(r.stderr, /UTF-8/);
  const bom = path.join(d, 'bom.json');
  fs.writeFileSync(bom, Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), body]));
  assert.equal(cli(['요약', '--원장', bom]).status, 0);
});


// ── wave4c-rights-tools-20261209-core-r1 회귀(GA1~GA16 · A1~A7 · B12) ──
const has = (r, code, id) => r.errors.some((x) => x.code === code && (id === undefined || x.id === id));

test('GA1: pending_verification 라이선스는 일반 모드 경고 · 엄격 모드 차단, 감사 면제 항목도 엄격 통과 불가', () => {
  const led = clone();
  for (const e of led.entries) {
    if (e.status !== 'active' || e.originType === 'real_person_with_consent') continue;
    for (const k of ['faceSimilarityAudit', 'voiceSimilarityAudit']) e[k] = CLEARED_FOR(e.id, { maxRealPersonScore: 0.1, threshold: 0.35, checkedAt: '2026-12-08', method: '시험용' });
  }
  const rel = releaseOf(led);
  assert.equal(L.validateLedger(led, { strict: true, now: NOW, releaseVoiceAssets: rel }).ok, true);
  const m = get(led, 'M03');
  m.loraRights.baseModelLicense = 'pending_verification';
  m.loraRights.licenseRef = null;
  const normal = L.validateLedger(led, { now: NOW });
  assert.equal(normal.ok, true, JSON.stringify(normal.errors));
  assert.ok(normal.warnings.some((w) => w.code === 'PENDING_BASE_MODEL_LICENSE' && w.id === 'M03'));
  assert.equal(normal.pending.license, 1);
  assert.deepEqual(normal.pending.entries, ['M03']);
  const strict = L.validateLedger(led, { strict: true, now: NOW, releaseVoiceAssets: rel });
  assert.equal(strict.ok, false);
  assert.ok(has(strict, 'PENDING_BASE_MODEL_LICENSE', 'M03')); // 유사도 면제(M03)라도 라이선스 대조 전엔 엄격 차단
});

test('GA1: 상용 라이선스에는 licenseRef가 필요하고, 허용 밖 값은 일반·엄격 모두 차단', () => {
  for (const ref of [undefined, null, '', '   ']) {
    const led = clone();
    if (ref === undefined) delete get(led, 'F12').loraRights.licenseRef;
    else get(led, 'F12').loraRights.licenseRef = ref;
    assert.ok(has(L.validateLedger(led, { now: NOW }), 'MISSING_LICENSE_REF', 'F12'), String(ref));
  }
  for (const bad of ['cc_by_nc_4_0', '', undefined]) {
    for (const strict of [false, true]) {
      const led = clone();
      if (bad === undefined) delete get(led, 'F12').loraRights.baseModelLicense;
      else get(led, 'F12').loraRights.baseModelLicense = bad;
      assert.ok(has(L.validateLedger(led, { strict, now: NOW }), 'INVALID_BASE_MODEL_LICENSE', 'F12'), `${bad} ${strict}`);
    }
  }
});

test('A1 · GA2: 본인 사진 학습은 비실존 originType이나 cleared 얼굴 감사로 우회할 수 없다', () => {
  const cleared = CLEARED({ maxRealPersonScore: 0.1, threshold: 0.35, checkedAt: '2026-12-01', method: '얼굴 임베딩 대조' });
  const l1 = clone();
  Object.assign(get(l1, 'F12'), { faceSimilarityAudit: { ...cleared } });
  get(l1, 'F12').loraRights.trainingSource = 'real_person_consented_photos';
  const r1 = L.validateLedger(l1, { now: NOW });
  assert.ok(has(r1, 'REAL_PERSON_ORIGIN_MISMATCH', 'F12') && has(r1, 'MISSING_FACE_CONSENT_SCOPE', 'F12'), JSON.stringify(r1.errors));
  const l2 = clone();
  const m = get(l2, 'M03');
  m.realPersonConsent.scope = ['voice'];
  m.faceSimilarityAudit = { ...cleared };
  assert.ok(has(L.validateLedger(l2, { now: NOW }), 'MISSING_FACE_CONSENT_SCOPE', 'M03'));
  const l3 = clone();
  get(l3, 'M03').realPersonConsent.verified = false;
  assert.ok(has(L.validateLedger(l3, { now: NOW }), 'MISSING_FACE_CONSENT_SCOPE', 'M03'));
});

test('A1 · GA2: 본인 목소리(own_voice · real_person_self_consent)도 실존 originType과 voice 동의가 필요하다', () => {
  const cleared = CLEARED({ maxRealPersonScore: 0.1, threshold: 0.35, checkedAt: '2026-12-01', method: '목소리 임베딩 대조' });
  for (const mut of [(v) => { v.mode = 'own_voice'; }, (v) => { v.consentType = 'real_person_self_consent'; }]) {
    const led = clone();
    const e = get(led, 'F13');
    mut(e.voiceRights);
    e.voiceSimilarityAudit = { ...cleared };
    const r = L.validateLedger(led, { now: NOW });
    assert.ok(has(r, 'REAL_PERSON_ORIGIN_MISMATCH', 'F13') && has(r, 'MISSING_VOICE_CONSENT_SCOPE', 'F13'), JSON.stringify(r.errors));
  }
  const led = clone();
  get(led, 'M03').realPersonConsent.scope = ['face'];
  get(led, 'M03').voiceSimilarityAudit = { ...cleared };
  assert.ok(has(L.validateLedger(led, { now: NOW }), 'MISSING_VOICE_CONSENT_SCOPE', 'M03'));
});

test('GA3: 목소리 방식 · 동의 종류는 허용 목록만 받는다', () => {
  const used = (k) => [...new Set(LEDGER.entries.map((e) => e.voiceRights[k]))].sort();
  assert.deepEqual(used('mode'), [...L.ALLOWED_VOICE_MODES].sort());
  assert.deepEqual(used('consentType'), [...L.ALLOWED_VOICE_CONSENT_TYPES].sort());
  for (const [k, bad, code] of [['mode', 'own_vocie', 'INVALID_VOICE_MODE'], ['mode', undefined, 'INVALID_VOICE_MODE'], ['consentType', 'free', 'INVALID_VOICE_CONSENT_TYPE'], ['consentType', undefined, 'INVALID_VOICE_CONSENT_TYPE']]) {
    const led = clone();
    if (bad === undefined) delete get(led, 'F13').voiceRights[k];
    else get(led, 'F13').voiceRights[k] = bad;
    assert.ok(has(L.validateLedger(led, { now: NOW }), code, 'F13'), `${k}=${bad}`);
  }
});

test('A2 · GA4: loraRights.required는 boolean, required false여도 비상용 라이선스 차단, 학습 출처 허용 목록', () => {
  for (const bad of ['true', undefined, 1, null]) {
    const led = clone();
    if (bad === undefined) delete get(led, 'F14').loraRights.required;
    else get(led, 'F14').loraRights.required = bad;
    assert.ok(has(L.validateLedger(led, { now: NOW }), 'INVALID_LORA_REQUIRED', 'F14'), String(bad));
  }
  const nc = clone();
  Object.assign(get(nc, 'F14').loraRights, { required: false, baseModelLicense: 'cc_by_nc_4_0' });
  assert.ok(has(L.validateLedger(nc, { now: NOW }), 'INVALID_BASE_MODEL_LICENSE', 'F14'));
  for (const okLic of [null, 'not_applicable']) {
    const led = clone();
    Object.assign(get(led, 'F14').loraRights, { required: false, baseModelLicense: okLic, licenseRef: null });
    assert.equal(L.validateLedger(led, { now: NOW }).ok, true, String(okLic));
  }
  const used = [...new Set(LEDGER.entries.map((e) => e.loraRights.trainingSource))].sort();
  assert.deepEqual(used, [...L.ALLOWED_TRAINING_SOURCES].sort());
  for (const bad of ['scraped_web', undefined]) {
    const led = clone();
    if (bad === undefined) delete get(led, 'F14').loraRights.trainingSource;
    else get(led, 'F14').loraRights.trainingSource = bad;
    assert.ok(has(L.validateLedger(led, { now: NOW }), 'INVALID_TRAINING_SOURCE', 'F14'), String(bad));
  }
});

test('GA5: 잘못된 기준 시각(now)은 INVALID_NOW로 막는다', () => {
  for (const now of [new Date(NaN), '2026-12-09', 0, null]) {
    const r = L.validateLedger(FIXTURE, { now });
    assert.equal(r.ok, false);
    assert.ok(has(r, 'INVALID_NOW'), String(now));
  }
});

test('GA6: 면제 대상이라도 pending으로 적힌 감사는 대기로 세고 엄격 차단, 면제 자격 없는 not_applicable은 오류', () => {
  const led = clone();
  get(led, 'M03').faceSimilarityAudit = PENDING_AUDIT('재측정 대기');
  const r = L.validateLedger(led, { now: NOW });
  assert.equal(r.ok, true, JSON.stringify(r.errors));
  assert.ok(r.pending.entries.includes('M03'));
  assert.equal(r.pending.face, FIXTURE_ACTIVE);
  assert.ok(has(L.validateLedger(led, { strict: true, now: NOW }), 'PENDING_SIMILARITY_AUDIT', 'M03'));
  const l2 = clone();
  get(l2, 'F14').faceSimilarityAudit = NA_AUDIT();
  assert.equal(L.validateLedger(l2, { now: NOW }).ok, false);
});

test('GA7: 로스터 인물 모델의 originType이 original_character_design으로 바뀌면 동기화 차단', () => {
  const led = clone();
  get(led, 'M13').originType = 'original_character_design';
  const r = L.checkRosterSync(led, FIX_CATALOG, FIX_ROSTER);
  assert.ok(r.errors.some((x) => x.code === 'ROSTER_MISMATCH' && x.id === 'M13' && x.field === 'originType'), JSON.stringify(r.errors));
});

test('A4 · GA8: 퇴역 항목의 지난 만료일 · 과거 차단 이력은 출시 검증을 막지 않되 형식은 본다', () => {
  const led = clone();
  get(led, 'F09').voiceRights.expiresAt = '2025-01-01';
  get(led, 'F10').faceSimilarityAudit = { status: 'blocked', maxRealPersonScore: 0.9, threshold: 0.35, checkedAt: '2026-11-01', method: '얼굴 임베딩 대조' };
  const r = L.validateLedger(led, { now: NOW });
  assert.equal(r.ok, true, JSON.stringify(r.errors));
  const l2 = clone();
  get(l2, 'F09').voiceRights.expiresAt = '2025-02-30';
  assert.ok(has(L.validateLedger(l2, { now: NOW }), 'INVALID_FIELD', 'F09'));
  const l3 = clone();
  get(l3, 'F12').voiceRights.expiresAt = '2025-01-01';
  assert.ok(has(L.validateLedger(l3, { now: NOW }), 'VOICE_LICENSE_EXPIRED', 'F12'));
});

test('A3 · GA10: group 검증과 summarize 프로토타입 오염 방지', () => {
  for (const bad of ['', ' RIVET', 'RIVET ', 'constructor', '__proto__', 'prototype', 'toString', 3, undefined]) {
    const led = clone();
    if (bad === undefined) delete get(led, 'M03').group;
    else get(led, 'M03').group = bad;
    assert.ok(has(L.validateLedger(led, { now: NOW }), 'INVALID_GROUP', 'M03'), String(bad));
  }
  const led = clone();
  get(led, 'M03').group = 'constructor';
  get(led, 'F08').category = '__proto__';
  get(led, 'M07').status = 'toString';
  const s = L.summarize(led);
  assert.deepEqual(s.groups.constructor, ['M03 ' + get(led, 'M03').nameKo]);
  assert.equal(s.byCategory.__proto__, 1);
  assert.equal(s.byStatus.toString, 1);
  for (const k of ['groups', 'byCategory', 'byStatus', 'byOrigin', 'faceAudit', 'voiceAudit']) assert.equal(Object.getPrototypeOf(s[k]), null, k);
});

test('A5 · GA11: 앞뒤 공백 ID는 INVALID_ID_WHITESPACE', () => {
  for (const id of [' F12', 'F12 ', '\tF12']) {
    const led = clone();
    get(led, 'F12').id = id;
    const r = L.validateLedger(led, { now: NOW });
    assert.ok(r.errors.some((x) => x.code === 'INVALID_ID_WHITESPACE' && x.id === id), JSON.stringify(id));
  }
});

test('GA12: 손상된 로스터 · 카탈로그 행은 예외 없이 위치를 적은 INVALID_SOURCE', () => {
  const cases = [
    [(c, r) => { r.models.push(null); }, 'roster.models['],
    [(c, r) => { r.models.push('F12'); }, 'roster.models['],
    [(c) => { c.groups.push(null); }, 'catalog.groups['],
    [(c) => { c.groups[0].members.push(7); }, 'catalog.groups[0].members['],
    [(c) => { c.solos.push(null); }, 'catalog.solos['],
    [(c) => { c.models.M03 = null; }, 'catalog.models.M03'],
  ];
  for (const [mut, where] of cases) {
    const c = structuredClone(CATALOG);
    const r = structuredClone(ROSTER);
    mut(c, r);
    let out;
    assert.doesNotThrow(() => { out = L.checkRosterSync(FIXTURE, c, r); }, where);
    assert.equal(out.ok, false);
    assert.ok(out.errors.some((x) => x.code === 'INVALID_SOURCE' && x.field.startsWith(where)), `${where} ${JSON.stringify(out.errors)}`);
  }
});

test('B12: 모델조회 -h · --help는 0, 알 수 없는 짧은 옵션과 빈 ID는 1, 없는 ID는 2', () => {
  assert.equal(cli(['모델조회', '-h']).status, 0);
  assert.equal(cli(['모델조회', '--help']).status, 0);
  for (const a of ['-x', '-', '', '   ']) assert.equal(cli(['모델조회', a]).status, 1, JSON.stringify(a));
  assert.equal(cli(['모델조회', 'X99']).status, 2);
});

test('GA9 · A2 · GA3: 임시 폴더는 하위 시험이 끝나면 지워지고 가상 자료에는 실존 대표 이름 · 동의 · 원본 경로가 없다', async (t) => {
  const realE = get(LEDGER, 'M03');
  const real = realE.realPersonConsent;
  const fixE = get(FIXTURE, 'M03');
  assert.equal(fixE.nameKo, '가상대표');
  assert.equal(fixE.nameEn, 'DEMO');
  assert.deepEqual(fixE.sourceRefs, ['test://fixture#M03']);
  const texts = [JSON.stringify(FIXTURE), JSON.stringify(FIX_CATALOG), JSON.stringify(FIX_ROSTER)];
  const forbidden = [real.subject, real.proof, real.source, realE.consentProof, realE.voiceRights.licenseRef, realE.nameKo, realE.nameEn, ...realE.sourceRefs, 'README.md#M03', 'yuho'];
  for (const text of texts) for (const v of forbidden) assert.ok(!text.toLowerCase().includes(String(v).toLowerCase()), v);
  let dir;
  await t.test('임시 폴더 사용', (t2) => {
    dir = tmpDir(t2);
    // GA6 · GA13: 임시 폴더에는 처음부터 쓴 가상 환경만 쓴다.
    writeSyntheticEnv(dir);
    assert.ok(fs.existsSync(dir));
  });
  assert.ok(typeof dir === 'string' && dir.length > 0);
  assert.equal(fs.existsSync(dir), false);
});

test('GA15: BOM이 붙은 JSON도 시험 도우미가 읽는다', (t) => {
  const d = tmpDir(t);
  const p = path.join(d, 'bom.json');
  fs.writeFileSync(p, '\uFEFF' + JSON.stringify({ a: 1 }));
  assert.deepEqual(readJson(p), { a: 1 });
});

// ── Fable 5.2 설계 검토 구조 결함(P1-3 · P2 5~7) 회귀 ──
test('구조 P1-3: 활동 항목 감사의 threshold로 코드 상한(0.35)을 완화하지 못한다', () => {
  assert.equal(L.MAX_SIMILARITY_THRESHOLD, 0.35);
  const clearAll = (led, audit) => {
    for (const e of led.entries) {
      if (e.status !== 'active' || e.originType === 'real_person_with_consent') continue;
      for (const k of ['faceSimilarityAudit', 'voiceSimilarityAudit']) e[k] = { ...audit, assetRef: `test://scene/${e.id}.wav` };
    }
    return led;
  };
  // 자료가 threshold: 1로 스스로 완화하고 0.99를 cleared로 적으면 엄격 모드도 막는다.
  const loose = clearAll(clone(), CLEARED({ maxRealPersonScore: 0.99, threshold: 1, checkedAt: '2026-12-08', method: '시험용' }));
  const r = L.validateLedger(loose, { strict: true, now: NOW });
  assert.equal(r.ok, false);
  assert.ok(has(r, 'INVALID_SIMILARITY_THRESHOLD', 'M07'), JSON.stringify(r.errors.slice(0, 3)));
  assert.ok(has(r, 'SIMILARITY_SCORE_EXCEEDED', 'M07'));
  // threshold 0 · 음수 · 문자열 · 빠짐도 막는다.
  for (const threshold of [0, -0.1, '0.3', null, undefined, NaN, 0.36]) {
    const led = clone();
    get(led, 'M07').faceSimilarityAudit = { status: 'cleared', maxRealPersonScore: 0.1, threshold, checkedAt: '2026-12-08', method: 'x' };
    assert.ok(has(L.validateLedger(led, { now: NOW }), 'INVALID_SIMILARITY_THRESHOLD', 'M07'), String(threshold));
  }
  // 상한 안(0.35 이하 · 점수 이하)은 통과, 더 엄격한 상한(0.2)에 점수 0.3이면 막는다.
  const ok = clearAll(clone(), CLEARED({ maxRealPersonScore: 0.35, threshold: 0.35, checkedAt: '2026-12-08', method: '시험용' }));
  assert.equal(L.validateLedger(ok, { strict: true, now: NOW, releaseVoiceAssets: releaseOf(ok) }).ok, true);
  const strictT = clone();
  get(strictT, 'M07').faceSimilarityAudit = CLEARED({ maxRealPersonScore: 0.3, threshold: 0.2, checkedAt: '2026-12-08', method: 'x' });
  assert.equal(L.validateLedger(strictT, { now: NOW }).ok, false);
  // pending 감사에 적힌 threshold도 0.35를 넘으면 막는다.
  const pend = clone();
  get(pend, 'M07').voiceSimilarityAudit = { ...PENDING_AUDIT(''), threshold: 0.9 };
  assert.ok(has(L.validateLedger(pend, { now: NOW }), 'INVALID_SIMILARITY_THRESHOLD', 'M07'));
});

test('구조 P2-5: 활동 항목의 cleared 감사는 365일이 지나면 AUDIT_EXPIRED', () => {
  assert.equal(L.MAX_AUDIT_AGE_DAYS, 365);
  const old = clone();
  get(old, 'M07').faceSimilarityAudit = CLEARED({ maxRealPersonScore: 0.1, threshold: 0.35, checkedAt: '2020-03-01', method: 'x' });
  assert.ok(has(L.validateLedger(old, { now: NOW }), 'AUDIT_EXPIRED', 'M07'));
  // GA8: 기준 2026-12-09 00:00 KST에서 정확히 365일 전(2025-12-09)은 통과, 366일 전(2025-12-08)은 만료.
  const at = (checkedAt) => { const led = clone(); get(led, 'M07').faceSimilarityAudit = CLEARED({ checkedAt }); return L.validateLedger(led, { now: NOW }); };
  assert.equal(at('2025-12-09').ok, true, JSON.stringify(at('2025-12-09').errors));
  assert.ok(has(at('2025-12-08'), 'AUDIT_EXPIRED', 'M07'));
  for (const checkedAt of ['2026-10-01', '2026-11-15', '2026-12-08', '2025-12-10']) {
    const led = clone();
    get(led, 'M07').faceSimilarityAudit = { status: 'cleared', maxRealPersonScore: 0.1, threshold: 0.35, checkedAt, method: 'x' };
    assert.ok(!has(L.validateLedger(led, { now: NOW }), 'AUDIT_EXPIRED'), checkedAt);
  }
});

test('구조 P2-6: 카탈로그·로스터 현역 모델을 원장에서만 retired로 바꾸면 ROSTER_STATUS_MISMATCH', () => {
  // 광고 모델 M03, 아이돌 F14, 솔로 모델(catalog.solos 첫 명)
  const soloCode = CATALOG.solos[0].code;
  for (const id of ['M03', 'F14', soloCode]) {
    const led = clone();
    Object.assign(get(led, id), { status: 'retired', retiredReason: '위장 퇴역 시험' });
    const r = L.checkRosterSync(led, FIX_CATALOG, FIX_ROSTER);
    assert.ok(has(r, 'ROSTER_STATUS_MISMATCH', id), id + JSON.stringify(r.errors));
  }
  // 카탈로그·로스터 양쪽에 retired: true로 함께 내렸으면 광고 모델 퇴역을 받는다.
  const led = clone();
  Object.assign(get(led, 'M03'), { status: 'retired', retiredReason: '정식 퇴역 시험' });
  const cat = structuredClone(FIX_CATALOG);
  cat.models.M03.retired = true;
  const ros = structuredClone(FIX_ROSTER);
  ros.models.find((m) => m.code === 'M03').retired = true;
  // GA9: 세 자료 모두에서 정식 퇴역하면 동기화가 오류 없이 통과한다.
  const formal = L.checkRosterSync(led, cat, ros);
  assert.equal(formal.ok, true, JSON.stringify(formal.errors));
  assert.equal(formal.errors.length, 0);
  // 실원장의 퇴역 5명(F09~F11, M09~M10)은 그룹 명단에서 빠졌으므로 정상 통과.
  assert.equal(L.checkRosterSync(LEDGER, CATALOG, ROSTER).ok, true);
});

test('구조 P2-7: catalog · roster가 null이거나 객체가 아니면 예외 없이 INVALID_SOURCE', () => {
  for (const [c, r] of [[null, ROSTER], [CATALOG, null], [null, null], ['x', ROSTER], [CATALOG, 3], [[], ROSTER], [undefined, undefined]]) {
    let res;
    assert.doesNotThrow(() => { res = L.checkRosterSync(LEDGER, c, r); });
    assert.equal(res.ok, false);
    assert.ok(res.errors.length > 0); // GA10
    assert.ok(res.errors.every((x) => x.code === 'INVALID_SOURCE'), JSON.stringify(res.errors));
  }
});


// ── wave4c-rights-tools-20261209-core-r2 회귀(Part A) ──
const ZW = String.fromCodePoint(0x200b);
const HF = String.fromCodePoint(0x3164);
const BOM = String.fromCodePoint(0xfeff);
const clearAllAudits = (led) => {
  for (const e of led.entries) {
    if (e.status !== 'active' || e.originType === 'real_person_with_consent') continue;
    for (const k of ['faceSimilarityAudit', 'voiceSimilarityAudit']) e[k] = CLEARED_FOR(e.id);
  }
  return led;
};

test('r2 GA1: 장면별 연기 보이스의 cleared 목소리 감사는 측정 컷(assetRef)이 있어야 한다', () => {
  for (const bad of [undefined, null, '', '   ', ZW, `${ZW}${BOM}`, 3]) {
    const led = clone();
    const a = CLEARED();
    if (bad === undefined) delete a.assetRef;
    else a.assetRef = bad;
    get(led, 'F12').voiceSimilarityAudit = a;
    assert.ok(has(L.validateLedger(led, { now: NOW }), 'MISSING_VOICE_AUDIT_ASSET_REF', 'F12'), JSON.stringify(bad));
  }
  const ok = clone();
  get(ok, 'F12').voiceSimilarityAudit = CLEARED({ assetRef: 'scene:F12-07 sha256:abc' });
  assert.equal(L.validateLedger(ok, { now: NOW }).ok, true);
  // 얼굴 감사 · 캐릭터 보이스에는 요구하지 않는다.
  const face = clone();
  get(face, 'F12').faceSimilarityAudit = CLEARED({ assetRef: undefined });
  assert.equal(L.validateLedger(face, { now: NOW }).ok, true);
  const charV = clone();
  get(charV, 'CHAR-MONGLE').voiceSimilarityAudit = CLEARED({ assetRef: undefined });
  assert.equal(L.validateLedger(charV, { now: NOW }).ok, true);
});

test('r2 GA2 · GA11: voiceRights.licenseStatus는 verified · self_consented · pending_verification만, 대기는 일반 경고 · 엄격 차단', () => {
  // verified는 licenseRef 필수
  for (const ref of [null, '', ' ', ZW]) {
    const led = clone();
    get(led, 'F12').voiceRights.licenseRef = ref;
    assert.ok(has(L.validateLedger(led, { now: NOW }), 'MISSING_VOICE_LICENSE_REF', 'F12'), JSON.stringify(ref));
  }
  // 누락 · 허용 밖 값은 일반 · 엄격 모두 차단
  for (const bad of [undefined, null, '', 'VERIFIED', 'commercial_verified', 'cleared']) {
    for (const strict of [false, true]) {
      const led = clone();
      if (bad === undefined) delete get(led, 'F12').voiceRights.licenseStatus;
      else get(led, 'F12').voiceRights.licenseStatus = bad;
      assert.ok(has(L.validateLedger(led, { strict, now: NOW }), 'INVALID_VOICE_LICENSE_STATUS', 'F12'), `${bad} ${strict}`);
    }
  }
  // 퇴역 항목도 값은 본다(대기 경고는 걸지 않는다).
  const ret = clone();
  get(ret, 'F09').voiceRights.licenseStatus = 'ok';
  assert.ok(has(L.validateLedger(ret, { now: NOW }), 'INVALID_VOICE_LICENSE_STATUS', 'F09'));
  // pending_verification: 일반 경고 + pending.voiceLicense, 엄격 차단
  const led = clearAllAudits(clone());
  Object.assign(get(led, 'F12').voiceRights, { licenseStatus: 'pending_verification', licenseRef: null });
  const normal = L.validateLedger(led, { now: NOW });
  assert.equal(normal.ok, true, JSON.stringify(normal.errors));
  assert.equal(normal.pending.voiceLicense, 1);
  assert.deepEqual(normal.pending.entries, ['F12']);
  assert.ok(normal.warnings.some((w) => w.code === 'PENDING_VOICE_LICENSE' && w.id === 'F12'));
  const strict = L.validateLedger(led, { strict: true, now: NOW, releaseVoiceAssets: releaseOf(led) });
  assert.equal(strict.ok, false);
  assert.ok(has(strict, 'PENDING_VOICE_LICENSE', 'F12'));
  assert.deepEqual(codes(strict), ['PENDING_VOICE_LICENSE']);
  // self_consented는 실존 본인 목소리 + 유효한 voice 동의 + licenseRef가 모두 있어야 한다.
  const notReal = clone();
  Object.assign(get(notReal, 'F12').voiceRights, { licenseStatus: 'self_consented', licenseRef: 'x' });
  assert.ok(has(L.validateLedger(notReal, { now: NOW }), 'INVALID_VOICE_LICENSE_STATUS', 'F12'));
  const noScope = clone();
  get(noScope, 'M03').realPersonConsent.scope = ['face'];
  assert.ok(has(L.validateLedger(noScope, { now: NOW }), 'INVALID_VOICE_LICENSE_STATUS', 'M03'));
  const noRef = clone();
  get(noRef, 'M03').voiceRights.licenseRef = ZW;
  assert.ok(has(L.validateLedger(noRef, { now: NOW }), 'MISSING_VOICE_LICENSE_REF', 'M03'));
  // GA7: 실원장은 허용 상태 집합만 본다(나중에 실제 대조 기록이 들어와도 깨지지 않는다).
  //   M03은 self_consented + 근거 문서, 대조 전 항목은 pending_verification + null, 대조한 항목은 verified + 근거 문서.
  for (const e of LEDGER.entries) {
    const st = e.voiceRights.licenseStatus;
    assert.ok(['pending_verification', 'verified', 'self_consented'].includes(st), e.id);
    if (st === 'pending_verification') assert.equal(e.voiceRights.licenseRef, null, e.id);
    else assert.ok(typeof e.voiceRights.licenseRef === 'string' && e.voiceRights.licenseRef.trim(), e.id);
    if (st === 'self_consented') assert.equal(e.originType, 'real_person_with_consent', e.id);
  }
  const m03 = get(LEDGER, 'M03');
  assert.equal(m03.voiceRights.licenseStatus, 'self_consented');
  assert.equal(m03.voiceRights.licenseRef, 'docs/마케팅/PULSE_AI모델_캐스팅_20260930/README.md#M03');
  assert.match(m03.realPersonConsent.proof, /상용 광고/);
  assert.match(m03.realPersonConsent.proof, /목소리/);
  assert.match(LEDGER.note, /voiceRights\.licenseStatus/);
  assert.match(LEDGER.note, /loraRights\.baseModelLicense/);
  assert.match(LEDGER.note, /엄격/);
});

test('r2 A1 · GA4 · r3 GA7: 기반 모델 라이선스는 허용 상태 집합만, 대조 전이면 licenseRef null', () => {
  const retired = LEDGER.entries.filter((e) => e.status === 'retired');
  assert.deepEqual(retired.map((e) => e.id).sort(), ['F09', 'F10', 'F11', 'F15', 'M09', 'M10']);
  // GA7: 영구히 pending_verification으로 고정하지 않고, 허용 집합 + 상태별 근거 문서 규칙만 본다.
  const allowed = ['pending_verification', ...L.ALLOWED_BASE_MODEL_LICENSES];
  for (const e of LEDGER.entries) {
    const lic = e.loraRights.baseModelLicense;
    assert.ok(allowed.includes(lic) || (e.loraRights.required === false && [null, 'not_applicable'].includes(lic)), e.id);
    assert.ok(Object.hasOwn(e.loraRights, 'licenseRef'), e.id);
    if (lic === 'pending_verification') assert.equal(e.loraRights.licenseRef, null, e.id);
    else if (L.ALLOWED_BASE_MODEL_LICENSES.includes(lic)) assert.ok(typeof e.loraRights.licenseRef === 'string' && e.loraRights.licenseRef.trim(), e.id);
  }
});

test('r2 GB1: 다른 사람의 동의서를 붙이면 CONSENT_SUBJECT_MISMATCH', () => {
  const led = clone();
  get(led, 'M03').realPersonConsent.subject = '다른모델 (시험)';
  const r = L.validateLedger(led, { now: NOW });
  assert.ok(has(r, 'CONSENT_SUBJECT_MISMATCH', 'M03'), JSON.stringify(r.errors));
  assert.ok(!has(r, 'MISSING_REAL_PERSON_CONSENT'));
  // 동의가 본인 것이 아니면 감사 면제와 본인 목소리 이용도 무너진다.
  assert.deepEqual(L.auditExemption(get(led, 'M03')), { face: false, voice: false });
  // subjectId가 맞고 영문 이름(대소문자 무시)이 낱말로 있으면 통과, subjectId 소문자 · 앞뒤 공백은 같은 ID
  for (const mut of [(c) => { c.subject = 'demo 본인'; }, (c) => { c.subjectId = ' m03 '; }]) {
    const l2 = clone();
    mut(get(l2, 'M03').realPersonConsent);
    assert.equal(L.validateLedger(l2, { now: NOW }).ok, true, mut.toString());
  }
  // A4 · GA14: subjectId가 맞아도 이름이 없으면, 이름이 맞아도 subjectId가 다르거나 없으면 차단
  for (const over of [{ subject: '계약서 7번', subjectId: 'M03' }, { subject: '계약서 7번', subjectId: 'M07' }, { subjectId: 'M07' }, { subjectId: undefined }, { subjectId: '' }, { subjectId: ZW }, { subjectId: 3 }]) {
    const l3 = clone();
    Object.assign(get(l3, 'M03').realPersonConsent, over);
    if (over.subjectId === undefined) delete get(l3, 'M03').realPersonConsent.subjectId;
    assert.ok(has(L.validateLedger(l3, { now: NOW }), 'CONSENT_SUBJECT_MISMATCH', 'M03'), JSON.stringify(over));
    assert.equal(L.consentValid(get(l3, 'M03')), false, JSON.stringify(over));
  }
  const l4 = clone();
  get(l4, 'M03').realPersonConsent.subject = ZW;
  assert.ok(has(L.validateLedger(l4, { now: NOW }), 'MISSING_REAL_PERSON_CONSENT', 'M03'));
  // 이름이 비면 빈 문자열 포함으로 통과하지 않는다
  const l5 = clone();
  Object.assign(get(l5, 'M03'), { nameKo: ZW, nameEn: '' });
  assert.ok(has(L.validateLedger(l5, { now: NOW }), 'CONSENT_SUBJECT_MISMATCH', 'M03'));
  // 실원장 M03은 subjectId가 M03이고 subject에 본인 이름이 낱말로 있어 통과
  assert.equal(get(LEDGER, 'M03').realPersonConsent.subjectId, 'M03');
  assert.ok(get(LEDGER, 'M03').realPersonConsent.subject.includes(get(LEDGER, 'M03').nameKo));
  assert.equal(L.consentValid(get(LEDGER, 'M03')), true);
});

test('r2 B4: auditExemption은 완전한 본인 동의일 때만 면제한다', () => {
  assert.deepEqual(L.auditExemption(get(FIXTURE, 'M03')), { face: true, voice: true });
  const muts = [
    (c) => { c.verified = false; }, (c) => { c.verified = 'true'; }, (c) => { delete c.proof; delete c.source; },
    (c) => { c.proof = ZW; c.source = ''; }, (c) => { c.subject = '남의 이름'; }, (c) => { c.subject = HF; },
  ];
  for (const mut of muts) {
    const e = structuredClone(get(FIXTURE, 'M03'));
    mut(e.realPersonConsent);
    assert.deepEqual(L.auditExemption(e), { face: false, voice: false }, mut.toString());
  }
});

test('r2 GB5: 보이지 않는 문자만 있는 증빙 · 근거 · 측정 방법은 빈 값으로 본다', () => {
  for (const inv of [ZW, HF, BOM, String.fromCodePoint(0x2060), String.fromCodePoint(0x00ad), String.fromCodePoint(0x115f)]) {
    const l1 = clone();
    Object.assign(get(l1, 'M03').realPersonConsent, { proof: inv, source: inv });
    assert.ok(has(L.validateLedger(l1, { now: NOW }), 'MISSING_REAL_PERSON_CONSENT', 'M03'), inv.codePointAt(0).toString(16));
    const l2 = clone();
    get(l2, 'F12').loraRights.licenseRef = inv;
    assert.ok(has(L.validateLedger(l2, { now: NOW }), 'MISSING_LICENSE_REF', 'F12'));
    const l3 = clone();
    get(l3, 'M07').faceSimilarityAudit = CLEARED({ method: inv });
    assert.ok(has(L.validateLedger(l3, { now: NOW }), 'INVALID_CLEARED_AUDIT', 'M07'));
  }
});

test('r2 GB13: blocked 감사는 차단 오류만 남기고 미실측 대기로 세지 않는다', () => {
  const base = L.validateLedger(FIXTURE, { now: NOW });
  const led = clone();
  get(led, 'F12').faceSimilarityAudit = { status: 'blocked', maxRealPersonScore: 0.8, threshold: 0.35, checkedAt: '2026-12-01', method: '얼굴 임베딩 대조' };
  get(led, 'F12').voiceSimilarityAudit = { status: 'blocked', maxRealPersonScore: 0.8, threshold: 0.35, checkedAt: '2026-12-01', method: '목소리 임베딩 대조' };
  const r = L.validateLedger(led, { now: NOW });
  assert.equal(r.errors.filter((x) => x.code === 'SIMILARITY_BLOCKED' && x.id === 'F12').length, 2);
  assert.equal(r.pending.face, base.pending.face - 1);
  assert.equal(r.pending.voice, base.pending.voice - 1);
  assert.ok(!r.pending.entries.includes('F12'));
  assert.ok(!r.warnings.some((w) => w.id === 'F12'));
  // 얼굴만 blocked면 목소리 pending은 그대로 센다
  const l2 = clone();
  get(l2, 'F12').faceSimilarityAudit.status = 'blocked';
  Object.assign(get(l2, 'F12').faceSimilarityAudit, { maxRealPersonScore: 0.8, checkedAt: '2026-12-01', method: 'x' });
  const r2 = L.validateLedger(l2, { now: NOW });
  assert.equal(r2.pending.face, base.pending.face - 1);
  assert.equal(r2.pending.voice, base.pending.voice);
  assert.ok(r2.warnings.some((w) => w.id === 'F12' && w.field === 'voiceSimilarityAudit'));
});

test('r2 GB2 · B3: 현역 광고 모델을 원장에서만 retired + solo_model로 위장해도 원본 기준으로 막는다', () => {
  for (const [id, category] of [['M03', 'solo_model'], ['M03', 'virtual_idol'], ['F08', 'virtual_idol'], ['M07', 'ad_model']]) {
    const led = clone();
    Object.assign(get(led, id), { status: 'retired', retiredReason: '위장', category, group: null });
    const r = L.checkRosterSync(led, FIX_CATALOG, FIX_ROSTER);
    assert.ok(has(r, 'ROSTER_STATUS_MISMATCH', id), `${id} ${category} ${JSON.stringify(r.errors)}`);
  }
  // 그룹 아이돌을 ad_model로 바꿔 퇴역 위장해도 그룹 명단(원본)이 현역이라 막는다.
  const l2 = clone();
  Object.assign(get(l2, 'F12'), { status: 'retired', retiredReason: '위장', category: 'ad_model', group: null });
  assert.ok(has(L.checkRosterSync(l2, FIX_CATALOG, FIX_ROSTER), 'ROSTER_STATUS_MISMATCH', 'F12'));
});

test('r2 GB3 · B3: 원본에서 퇴역한 모델이 원장에서 active로 남으면 ROSTER_STATUS_MISMATCH', () => {
  for (const where of ['catalog', 'roster', 'both']) {
    const cat = structuredClone(FIX_CATALOG);
    const ros = structuredClone(FIX_ROSTER);
    if (where !== 'roster') cat.models.M03.retired = true;
    if (where !== 'catalog') ros.models.find((m) => m.code === 'M03').retired = true;
    const r = L.checkRosterSync(FIXTURE, cat, ros);
    assert.ok(has(r, 'ROSTER_STATUS_MISMATCH', 'M03'), `${where} ${JSON.stringify(r.errors)}`);
  }
  // 해체된 그룹의 퇴역 아이돌(F09)을 원장에서 active 광고 모델로 되살려도 막는다.
  const led = clone();
  Object.assign(get(led, 'F09'), { status: 'active', category: 'ad_model', group: null });
  delete get(led, 'F09').retiredReason;
  assert.ok(has(L.checkRosterSync(led, FIX_CATALOG, FIX_ROSTER), 'ROSTER_STATUS_MISMATCH', 'F09'));
  // 그룹 명단에서 retired: true로 내린 멤버가 원장 active면 막는다.
  const cat = structuredClone(FIX_CATALOG);
  cat.groups[0].members[0].retired = true;
  assert.ok(has(L.checkRosterSync(FIXTURE, cat, FIX_ROSTER), 'ROSTER_STATUS_MISMATCH', cat.groups[0].members[0].code));
  assert.equal(L.checkRosterSync(LEDGER, CATALOG, ROSTER).ok, true);
});

test('r2 GB4: roster realPerson이 boolean이 아니면 INVALID_SOURCE', () => {
  for (const bad of ['true', 'false', 1, 0, null, {}]) {
    const ros = structuredClone(FIX_ROSTER);
    ros.models.find((m) => m.code === 'M03').realPerson = bad;
    const r = L.checkRosterSync(FIXTURE, FIX_CATALOG, ros);
    assert.ok(r.errors.some((x) => x.code === 'INVALID_SOURCE' && x.id === 'M03' && x.field === 'roster.models.realPerson'), JSON.stringify(bad));
  }
  const ros = structuredClone(FIX_ROSTER);
  ros.models.find((m) => m.code === 'M07').realPerson = 'true';
  assert.ok(has(L.checkRosterSync(FIXTURE, FIX_CATALOG, ros), 'INVALID_SOURCE', 'M07'));
  const okR = structuredClone(FIX_ROSTER);
  okR.models.find((m) => m.code === 'M07').realPerson = false;
  assert.equal(L.checkRosterSync(FIXTURE, FIX_CATALOG, okR).ok, true);
});

test('r2 B5 · GB14: 요약은 entries 없는 원장을 막고, findEntry는 id 없는 항목을 UNDEFINED로 찾지 않는다', (t) => {
  const d = tmpDir(t);
  for (const [name, body] of [['obj.json', '{}'], ['arr.json', '[]'], ['num.json', '3'], ['null.json', 'null'], ['ent.json', '{"entries":{}}']]) {
    const p = path.join(d, name);
    fs.writeFileSync(p, body);
    const r = cli(['요약', '--원장', p]);
    assert.notEqual(r.status, 0, name + r.stdout);
    assert.equal(r.status, 1, name);
    assert.ok(!r.stdout.includes('총 0개'), name);
  }
  const led = { entries: [{ nameKo: 'id 없음' }, { id: '', nameKo: '빈 id' }, { id: '  ', nameKo: '공백 id' }, { id: 'T01', nameKo: '시험모델' }] };
  for (const q of ['undefined', 'UNDEFINED', '', '  ', undefined, null]) assert.equal(L.findEntry(led, q), null, String(q));
  assert.equal(L.findEntry(led, 't01').nameKo, '시험모델');
  const p = path.join(d, 'noid.json');
  fs.writeFileSync(p, JSON.stringify(led));
  assert.equal(cli(['모델조회', 'undefined', '--원장', p]).status, 2);
});

test('r2: CLI는 목소리 이용권 대기 건수를 보고하고 --카탈로그 · --로스터는 검증 · 동기화확인에서만 받는다', (t) => {
  const v = cli(['검증', '--json']);
  assert.equal(v.status, 0, v.stderr);
  const j = JSON.parse(v.stdout);
  assert.equal(j.pending.voiceLicense, expectedPending(LEDGER).voiceLicense);
  assert.equal(j.warnings.filter((w) => w.code === 'PENDING_VOICE_LICENSE').length, expectedPending(LEDGER).voiceLicense);
  assert.match(cli(['검증']).stdout, /목소리 이용권 미대조/);
  // GA7: 엄격 결과는 실원장의 현재 대기 수에서 계산한다(실제 대조 기록이 늘어도 깨지지 않는다).
  const strict = cli(['검증', '--엄격', '--json']);
  const expStrict = expectedStrictErrors(LEDGER);
  assert.equal(strict.status, expStrict.total ? 2 : 0);
  const sj = JSON.parse(strict.stdout);
  assert.equal(sj.errors.length, expStrict.total, JSON.stringify(sj.errors.slice(0, 3)));
  assert.equal(sj.errors.filter((x) => x.code === 'PENDING_VOICE_LICENSE').length, expStrict.voiceLicense);
  const d = tmpDir(t);
  const src = fixtureSourceArgs(d);
  assert.equal(cli(['요약', ...src]).status, 1);
  assert.equal(cli(['모델조회', 'M03', ...src]).status, 1);
  assert.equal(cli(['동기화확인', '--카탈로그', path.join(d, 'none.json')]).status, 1);
});


// ── wave4c-rights-tools-20261209-core-r3 회귀(A2 · A3 · A4 · GA1 · GA6 · GA7 · GA9 ~ GA16) ──
test('r3 A2 · GA1 · GA15: 퇴역은 명시 목록(LEGACY_RETIRED_IDS)과 retired 칸만으로 정하고 로스터 콘셉트로 추정하지 않는다', () => {
  assert.deepEqual([...L.LEGACY_RETIRED_ID_LIST], ['F09', 'F10', 'F11', 'M09', 'M10']);
  assert.deepEqual(LEDGER.entries.filter((e) => e.status === 'retired').map((e) => e.id).sort(), [...L.LEGACY_RETIRED_ID_LIST, 'F15'].sort());
  // 로스터 콘셉트가 「아이돌」인 새 광고 모델(그룹 · 솔로 명단 밖)도 retired 칸이 없으면 현역이다.
  const env = makeSyntheticEnv();
  env.ledger.entries.push({ ...structuredClone(get(env.ledger, 'T02')), id: 'T05', nameKo: '시험광고', nameEn: '시험광고', category: 'ad_model', group: null });
  env.catalog.models.T05 = {};
  env.roster.models.push({ code: 'T05', name: '시험광고', concept: '아이돌' });
  const r = L.checkRosterSync(env.ledger, env.catalog, env.roster);
  assert.equal(r.ok, true, JSON.stringify(r.errors));
  // 원장만 퇴역으로 바꾸면 원본은 현역이라 막는다.
  Object.assign(get(env.ledger, 'T05'), { status: 'retired', retiredReason: '위장' });
  assert.ok(has(L.checkRosterSync(env.ledger, env.catalog, env.roster), 'ROSTER_STATUS_MISMATCH', 'T05'));
});

test('r3 GA11: 원본 행의 retired: false는 해체 명단(LEGACY) 모델이라도 현역이다', () => {
  const led = clone();
  Object.assign(get(led, 'F09'), { status: 'active', category: 'ad_model', group: null });
  delete get(led, 'F09').retiredReason;
  const cat = structuredClone(FIX_CATALOG);
  const ros = structuredClone(FIX_ROSTER);
  cat.models.F09.retired = false;
  ros.models.find((m) => m.code === 'F09').retired = false;
  const ok = L.checkRosterSync(led, cat, ros);
  assert.ok(!ok.errors.some((x) => x.id === 'F09'), JSON.stringify(ok.errors.filter((x) => x.id === 'F09')));
  // 원장이 퇴역으로 남아 있으면 원본 현역과 어긋난다.
  assert.ok(has(L.checkRosterSync(FIXTURE, cat, ros), 'ROSTER_STATUS_MISMATCH', 'F09'));
  // 한 원본만 retired: false면 다른 원본(칸 없음 → 해체 명단 퇴역)과 어긋나 원장이 어느 쪽이든 막힌다.
  const half = structuredClone(FIX_CATALOG);
  half.models.F09.retired = false;
  assert.ok(has(L.checkRosterSync(FIXTURE, half, FIX_ROSTER), 'ROSTER_STATUS_MISMATCH', 'F09'));
  assert.ok(has(L.checkRosterSync(led, half, FIX_ROSTER), 'ROSTER_STATUS_MISMATCH', 'F09'));
  // retired 칸이 boolean이 아니면 원본 손상
  for (const bad of ['true', 1, null]) {
    const c = structuredClone(FIX_CATALOG);
    c.models.M03.retired = bad;
    assert.ok(L.checkRosterSync(FIXTURE, c, FIX_ROSTER).errors.some((x) => x.code === 'INVALID_SOURCE' && x.field === 'catalog.models.M03.retired'), JSON.stringify(bad));
  }
});

test('r3 A2 · GA11: 그룹 멤버 · 솔로도 정식 퇴역(명단 행 retired: true 또는 모델 행 양쪽 retired: true)이면 통과', () => {
  const soloCode = FIX_CATALOG.solos[0].code;
  const retireLedger = (id) => { const led = clone(); Object.assign(get(led, id), { status: 'retired', retiredReason: '정식 퇴역 시험' }); return led; };
  // (1) 명단 행 자체에 retired: true
  for (const id of ['F12', soloCode]) {
    const cat = structuredClone(FIX_CATALOG);
    const row = cat.groups.flatMap((g) => g.members).find((m) => m.code === id) ?? cat.solos.find((s) => s.code === id);
    row.retired = true;
    const r = L.checkRosterSync(retireLedger(id), cat, FIX_ROSTER);
    assert.equal(r.ok, true, `${id} ${JSON.stringify(r.errors)}`);
    // 원본은 퇴역인데 원장만 active면 막는다.
    assert.ok(has(L.checkRosterSync(FIXTURE, cat, FIX_ROSTER), 'ROSTER_STATUS_MISMATCH', id), id);
  }
  // (2) 명단 행에는 칸이 없고 catalog.models · roster-v2.models 양쪽이 retired: true
  for (const id of ['F13', soloCode]) {
    const cat = structuredClone(FIX_CATALOG);
    const ros = structuredClone(FIX_ROSTER);
    cat.models[id].retired = true;
    ros.models.find((m) => m.code === id).retired = true;
    const r = L.checkRosterSync(retireLedger(id), cat, ros);
    assert.equal(r.ok, true, `${id} ${JSON.stringify(r.errors)}`);
    assert.ok(has(L.checkRosterSync(FIXTURE, cat, ros), 'ROSTER_STATUS_MISMATCH', id), id);
  }
  // (3) 한쪽 모델 행만 retired: true면 명단은 현역이라 원장 퇴역을 막는다.
  const cat = structuredClone(FIX_CATALOG);
  cat.models.F14.retired = true;
  assert.ok(has(L.checkRosterSync(retireLedger('F14'), cat, FIX_ROSTER), 'ROSTER_STATUS_MISMATCH', 'F14'));
  assert.ok(has(L.checkRosterSync(FIXTURE, cat, FIX_ROSTER), 'ROSTER_STATUS_MISMATCH', 'F14'));
  // (4) 명단 행 retired: false인데 모델 행 양쪽이 retired: true면 원본끼리 어긋나 막는다.
  const c4 = structuredClone(FIX_CATALOG);
  const r4 = structuredClone(FIX_ROSTER);
  c4.groups[0].members.find((m) => m.code === 'F08').retired = false;
  c4.models.F08.retired = true;
  r4.models.find((m) => m.code === 'F08').retired = true;
  assert.ok(has(L.checkRosterSync(retireLedger('F08'), c4, r4), 'ROSTER_STATUS_MISMATCH', 'F08'));
});

test('r3 A3 · GA12: 장면별 연기 보이스의 목소리 감사 측정 컷은 모델마다 달라야 한다', () => {
  const led = clone();
  get(led, 'F12').voiceSimilarityAudit = CLEARED({ assetRef: 'test://scene/001.wav' });
  get(led, 'F13').voiceSimilarityAudit = CLEARED({ assetRef: 'test://scene/001.wav' });
  const r = L.validateLedger(led, { now: NOW });
  assert.ok(has(r, 'DUPLICATE_VOICE_AUDIT_ASSET_REF', 'F12') && has(r, 'DUPLICATE_VOICE_AUDIT_ASSET_REF', 'F13'), JSON.stringify(r.errors));
  // 앞뒤 공백 · 대소문자만 바꿔도 같은 컷이다.
  get(led, 'F13').voiceSimilarityAudit.assetRef = ' TEST://scene/001.WAV ';
  assert.ok(has(L.validateLedger(led, { now: NOW }), 'DUPLICATE_VOICE_AUDIT_ASSET_REF', 'F13'));
  get(led, 'F13').voiceSimilarityAudit.assetRef = 'test://scene/002.wav';
  assert.equal(L.validateLedger(led, { now: NOW }).ok, true);
  // 얼굴 감사 컷이나 퇴역 모델의 컷은 중복 검사 대상이 아니다.
  const face = clone();
  get(face, 'F12').faceSimilarityAudit = CLEARED({ assetRef: 'test://scene/001.wav' });
  get(face, 'F13').voiceSimilarityAudit = CLEARED({ assetRef: 'test://scene/001.wav' });
  assert.ok(!has(L.validateLedger(face, { now: NOW }), 'DUPLICATE_VOICE_AUDIT_ASSET_REF'));
});

test('r3 A3 · GA12: 엄격 검증은 출시 음성 자산 표와 측정 컷이 정확히 같아야 통과한다', () => {
  const led = clearAllAudits(clone());
  const rel = releaseOf(led);
  assert.ok(Object.keys(rel).length > 1);
  assert.equal(L.validateLedger(led, { strict: true, now: NOW, releaseVoiceAssets: rel }).ok, true);
  // 표 없음 · 모델 누락 · 빈 값 · 보이지 않는 값은 MISSING_RELEASE_VOICE_ASSET
  for (const table of [null, undefined, {}, { ...rel, F12: undefined }, { ...rel, F12: '' }, { ...rel, F12: ZW }, { ...rel, F12: String.fromCodePoint(0x7) }, { ...rel, F12: 3 }]) {
    const r = L.validateLedger(led, { strict: true, now: NOW, releaseVoiceAssets: table });
    assert.ok(has(r, 'MISSING_RELEASE_VOICE_ASSET', 'F12'), JSON.stringify(table && table.F12));
  }
  // 원장 001 vs 출시 002는 VOICE_AUDIT_ASSET_MISMATCH(앞뒤 공백도 다른 값)
  for (const other of ['test://scene/002.wav', ` ${rel.F12}`]) {
    const r = L.validateLedger(led, { strict: true, now: NOW, releaseVoiceAssets: { ...rel, F12: other } });
    assert.ok(has(r, 'VOICE_AUDIT_ASSET_MISMATCH', 'F12'), other);
    assert.equal(r.ok, false);
  }
  // 일반 검증도 표를 넘겼으면 어긋남을 막고, 표가 없으면 묻지 않는다.
  assert.ok(has(L.validateLedger(led, { now: NOW, releaseVoiceAssets: { F12: 'x.wav' } }), 'VOICE_AUDIT_ASSET_MISMATCH', 'F12'));
  assert.equal(L.validateLedger(led, { now: NOW }).ok, true);
  // 표가 객체가 아니면 형식 오류, 프로토타입 키로 값을 꾸미지 못한다.
  assert.ok(has(L.validateLedger(led, { now: NOW, releaseVoiceAssets: ['x'] }), 'INVALID_RELEASE_VOICE_ASSETS'));
  const proto = Object.create({ F12: rel.F12 });
  assert.ok(has(L.validateLedger(led, { strict: true, now: NOW, releaseVoiceAssets: proto }), 'MISSING_RELEASE_VOICE_ASSET', 'F12'));
});

test('r3 A3 · GA12 · GA9: CLI 검증 --음성자산은 엄격 대조에 쓰이고 결과 JSON에 경로가 남는다', (t) => {
  const d = tmpDir(t);
  const cleared = (id) => ({ status: 'cleared', maxRealPersonScore: 0.1, threshold: 0.35, checkedAt: '2026-12-08', method: '시험용', assetRef: `test://scene/${id}.wav` });
  const { args, files } = writeSyntheticEnv(d, (x) => {
    for (const id of ['T01', 'T02']) Object.assign(get(x.ledger, id), { faceSimilarityAudit: cleared(id), voiceSimilarityAudit: cleared(id) });
  });
  const assets = path.join(d, 'voice.json');
  fs.writeFileSync(assets, JSON.stringify({ T01: 'test://scene/T01.wav', T02: 'test://scene/T02.wav' }));
  const base = ['검증', ...args, '--기준일', '2026-12-09', '--엄격', '--json'];
  const miss = cli(base);
  assert.equal(miss.status, 2, miss.stdout + miss.stderr);
  assert.deepEqual(JSON.parse(miss.stdout).errors.map((x) => x.code).sort(), ['MISSING_RELEASE_VOICE_ASSET', 'MISSING_RELEASE_VOICE_ASSET']);
  const ok = cli([...base, '--음성자산', assets]);
  assert.equal(ok.status, 0, ok.stdout + ok.stderr);
  const j = JSON.parse(ok.stdout);
  assert.equal(j.releaseVoiceAssets, assets);
  assert.equal(j.catalog, files.catalog);
  assert.equal(j.roster, files.roster);
  fs.writeFileSync(assets, JSON.stringify({ T01: 'test://scene/T01.wav', T02: 'test://scene/001.wav' }));
  const bad = cli([...base, '--음성자산', assets]);
  assert.equal(bad.status, 2);
  assert.ok(JSON.parse(bad.stdout).errors.some((x) => x.code === 'VOICE_AUDIT_ASSET_MISMATCH' && x.id === 'T02'));
  // 형식 오류 · 다른 명령 · 두 번 주기는 인자 오류(1)
  fs.writeFileSync(assets, '["T01"]');
  assert.equal(cli([...base, '--음성자산', assets]).status, 1);
  assert.equal(cli([...base, '--음성자산', path.join(d, 'none.json')]).status, 1);
  assert.equal(cli(['동기화확인', ...args, '--음성자산', assets]).status, 1);
  assert.equal(cli([...base, '--음성자산', assets, '--음성자산', assets]).status, 1);
});

test('r3 A4 · GA14: 동의서 subject 이름은 낱말 경계로만 맞춘다', () => {
  for (const [subject, ok] of [['가상대표 본인 (시험)', true], ['(가상대표)', true], ['계약자: 가상대표, 2026', true], ['DEMO 본인', true],
    ['가상대표2 본인', false], ['새가상대표 본인', false], ['가상대표님', false], ['DEMO2', false], ['xdemo', false]]) {
    const led = clone();
    get(led, 'M03').realPersonConsent.subject = subject;
    const r = L.validateLedger(led, { now: NOW });
    assert.equal(r.ok, ok, `${subject} ${JSON.stringify(r.errors)}`);
    if (!ok) assert.ok(r.errors.some((x) => x.code === 'CONSENT_SUBJECT_MISMATCH' && x.field === 'realPersonConsent.subject'), subject);
  }
  // subjectId가 빠지면 이름이 맞아도 subjectId 칸 오류로 막고 면제도 무너진다.
  const led = clone();
  delete get(led, 'M03').realPersonConsent.subjectId;
  assert.ok(L.validateLedger(led, { now: NOW }).errors.some((x) => x.code === 'CONSENT_SUBJECT_MISMATCH' && x.field === 'realPersonConsent.subjectId'));
  assert.deepEqual(L.auditExemption(get(led, 'M03')), { face: false, voice: false });
  // 실원장 M03 동의서에는 subjectId M03이 있다.
  assert.equal(get(LEDGER, 'M03').realPersonConsent.subjectId, 'M03');
});

test('r3 GA10: 원장 note는 실제 검증기 동작(활동 항목만 일반 경고 · 엄격 차단)과 같다', () => {
  assert.match(LEDGER.note, /활동·퇴역 모두/);
  assert.match(LEDGER.note, /정직하게 기록/);
  assert.match(LEDGER.note, /활동\(active\) 항목의 미대조 항목을 일반 모드 경고·엄격\(--엄격\) 모드 오류로 차단/);
  // 그 말대로: 퇴역 항목의 대조 전 기록은 일반 · 엄격 모두 경고 · 오류가 없다.
  const retiredOnly = { entries: LEDGER.entries.filter((e) => e.status === 'retired') };
  for (const strict of [false, true]) {
    const r = L.validateLedger(retiredOnly, { strict, now: new Date() });
    assert.equal(r.ok, true, JSON.stringify(r.errors));
    assert.equal(r.warnings.length, 0);
  }
});

test('r3 GA16: 제어문자(\\p{Cc}) 한 글자로 증빙 · 근거 · 측정 칸을 채우지 못한다', () => {
  for (const c of [0x7, 0x0, 0x1b, 0x7f, 0x85, 0x9f]) {
    const ch = String.fromCodePoint(c);
    const l1 = clone();
    Object.assign(get(l1, 'M03').realPersonConsent, { proof: ch, source: ch });
    assert.ok(has(L.validateLedger(l1, { now: NOW }), 'MISSING_REAL_PERSON_CONSENT', 'M03'), c.toString(16));
    const l2 = clone();
    get(l2, 'F12').loraRights.licenseRef = ch;
    assert.ok(has(L.validateLedger(l2, { now: NOW }), 'MISSING_LICENSE_REF', 'F12'), c.toString(16));
    const l3 = clone();
    get(l3, 'M07').faceSimilarityAudit = CLEARED({ method: ch });
    assert.ok(has(L.validateLedger(l3, { now: NOW }), 'INVALID_CLEARED_AUDIT', 'M07'), c.toString(16));
    const l4 = clone();
    get(l4, 'F12').voiceSimilarityAudit = CLEARED({ assetRef: `${ch}${ZW}` });
    assert.ok(has(L.validateLedger(l4, { now: NOW }), 'MISSING_VOICE_AUDIT_ASSET_REF', 'F12'), c.toString(16));
    const l5 = clone();
    get(l5, 'M03').realPersonConsent.subjectId = ch;
    assert.ok(has(L.validateLedger(l5, { now: NOW }), 'CONSENT_SUBJECT_MISMATCH', 'M03'), c.toString(16));
  }
});

test('r3 GA6 · GA13: CLI 가상 환경은 실원장을 복제하지 않아 실모델 코드 · 이름 · 저장소 경로가 0바이트다', (t) => {
  const { texts } = writeSyntheticEnv(tmpDir(t));
  const all = Object.values(texts).join('\n');
  const realCodes = new Set([...ROSTER.models.map((m) => m.code), ...LEDGER.entries.map((e) => e.id), ...Object.keys(CATALOG.models)]);
  const realNames = new Set([...ROSTER.models.map((m) => m.name), ...LEDGER.entries.flatMap((e) => [e.nameKo, e.nameEn]).filter(Boolean)]);
  for (const code of realCodes) assert.ok(!all.includes(code), code);
  for (const name of realNames) assert.ok(!all.includes(name), name);
  for (const v of ['docs/마케팅/', 'docs/캐릭터/', 'PULSE_AI모델', 'README.md', '양유호', 'yuho', 'YUHO', 'RIVET', 'NOCTIN']) assert.ok(!all.includes(v), v);
  // 가상 환경은 그 자체로 일반 검증 · 동기화를 통과한다.
  const env = makeSyntheticEnv();
  assert.equal(L.validateLedger(env.ledger, { now: NOW }).ok, true);
  assert.equal(L.checkRosterSync(env.ledger, env.catalog, env.roster).ok, true);
});
