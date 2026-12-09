// 아티스트 IP 권리 원장 검증·로스터 동기화·집계 (순수 함수, 파일 IO 없음).
// 원칙: 소유권·스키마·동기화·차단·만료·상용 불가는 늘 막고, 미실측(pending)은 일반 모드에서 경고,
// 엄격 모드(출시 전 관문)에서는 막는다.
import { parseRightsDate } from './권리날짜.mjs';

export const CATEGORIES = Object.freeze(['virtual_idol', 'solo_model', 'ad_model', 'original_character', 'learning_mascot']);
export const STATUSES = Object.freeze(['active', 'retired']);
export const ORIGIN_TYPES = Object.freeze(['synthetic_virtual', 'real_person_with_consent', 'original_character_design']);
export const AUDIT_STATUSES = Object.freeze(['pending', 'cleared', 'blocked', 'not_applicable']);
export const OWNERSHIP = 'SYNK_IP';
export const CONSENT_SCOPES = Object.freeze(['face', 'voice']);
// LoRA를 쓰는 활동 항목의 기반 모델 라이선스는 상용 이용이 확인된 값만 받는다.
export const ALLOWED_BASE_MODEL_LICENSES = Object.freeze(['commercial_verified', 'apache_2_0', 'mit', 'bsd_3_clause', 'proprietary_licensed']);
// 기반 모델 라이선스 문서를 아직 대조하지 않은 상태. 일반 검증은 경고, 엄격(출시) 검증은 차단.
export const PENDING_BASE_MODEL_LICENSE = 'pending_verification';
// 목소리 이용권 확인 상태. verified는 대조한 라이선스 문서(licenseRef)가, self_consented는 실존 인물 본인 목소리(own_voice) ·
// 유효한 본인 동의(voice 범위) · 동의 근거 문서(licenseRef)가 모두 있어야 한다. pending_verification은 일반 경고, 엄격 차단.
export const ALLOWED_VOICE_LICENSE_STATUSES = Object.freeze(['verified', 'self_consented', 'pending_verification']);
export const PENDING_VOICE_LICENSE = 'pending_verification';
// LoRA를 쓰지 않는 활동 항목이 적을 수 있는 기반 모델 라이선스 값(상용 값 외).
const NO_LORA_LICENSES = Object.freeze([null, 'not_applicable']);
// 원장에서 실제로 쓰는 목소리 방식·동의 종류·LoRA 학습 출처만 받는다(오타 차단).
export const ALLOWED_VOICE_MODES = Object.freeze(['per_scene_acting', 'own_voice', 'character_voice']);
export const ALLOWED_VOICE_CONSENT_TYPES = Object.freeze(['licensed_provider_or_original', 'real_person_self_consent']);
export const ALLOWED_TRAINING_SOURCES = Object.freeze(['synthetic_inhouse_only', 'real_person_consented_photos']);
// 실존 인물 본인 얼굴·목소리를 쓴다는 표시.
const REAL_FACE_TRAINING_SOURCE = 'real_person_consented_photos';
const REAL_VOICE_MODE = 'own_voice';
const REAL_VOICE_CONSENT_TYPE = 'real_person_self_consent';
// 실존 인물 유사도 상한은 코드가 정한다. 원장 자료의 threshold로 이 값보다 느슨하게 올릴 수 없다.
export const MAX_SIMILARITY_THRESHOLD = 0.35;
// 활동 항목의 cleared 감사는 측정일로부터 이 일수까지만 유효하다.
export const MAX_AUDIT_AGE_DAYS = 365;
// 그룹 이름으로 쓸 수 없는 프로토타입 키.
const RESERVED_GROUP_NAMES = Object.freeze(['constructor', '__proto__', 'prototype', 'toString']);
// 카탈로그·로스터에 반드시 있어야 하는 활동 분류.
const ROSTER_CATEGORIES = Object.freeze(['virtual_idol', 'solo_model', 'ad_model']);
// 해체 그룹(OPALIN · SWELL, 2026-12-09)의 퇴역 5인. 원본 행에 retired 칸이 없을 때만 쓰는 명시 목록이다
// (로스터 콘셉트 「아이돌」 같은 추정으로 퇴역을 정하지 않는다). 새 퇴역은 원본 행에 retired: true를 적는다.
export const LEGACY_RETIRED_ID_LIST = Object.freeze(['F09', 'F10', 'F11', 'M09', 'M10']);
const LEGACY_RETIRED_IDS = new Set(LEGACY_RETIRED_ID_LIST);

const isObj = (o) => o !== null && typeof o === 'object' && !Array.isArray(o);
// 보이지 않는 문자(기본 무시 코드 포인트 · Format 범주)와 제어문자(\p{Cc}: C0 · C1, BEL 등)만 있는 글은 빈 글로 본다
// (「\u{200B}」 · 「\u{0007}」 한 글자로 증빙을 채우지 못한다).
const INVISIBLE = /[\p{Default_Ignorable_Code_Point}\p{Cf}\p{Cc}]/gu;
const nonEmpty = (s) => typeof s === 'string' && s.replace(INVISIBLE, '').trim().length > 0;
const visibleLower = (s) => (typeof s === 'string' ? s.normalize('NFC').replace(INVISIBLE, '').trim().toLowerCase() : '');
const issue = (code, id, field, message) => ({ code, id: id ?? null, field, message });
const isValidNow = (now) => now instanceof Date && Number.isFinite(now.getTime());
/** realPersonConsent가 subject · verified: true · proof 또는 source · scope를 모두 갖췄는지 본다(본인 일치는 따로 본다). */
function consentComplete(c) {
  const scopeOk = isObj(c) && Array.isArray(c.scope) && c.scope.length > 0
    && c.scope.every((x) => CONSENT_SCOPES.includes(x)) && new Set(c.scope).size === c.scope.length;
  return isObj(c) && nonEmpty(c.subject) && c.verified === true && (nonEmpty(c.proof) || nonEmpty(c.source)) && scopeOk;
}
// 이름 경계: 이름 앞뒤에 글자 · 숫자가 붙어 다른 낱말로 이어지면 본인 이름으로 보지 않는다(「가상대표」는 「가상대표2 본인」이 아니다).
const NAME_CHAR = /[\p{L}\p{N}]/u;
/** hay 안에 name이 앞뒤 경계를 지킨 낱말로 들어 있는지 본다(둘 다 visibleLower로 맞춘 글). */
function containsNameToken(hay, name) {
  if (!hay || !name) return false;
  for (let from = 0, at = hay.indexOf(name); at !== -1; from = at + 1, at = hay.indexOf(name, from)) {
    const before = Array.from(hay.slice(0, at)).at(-1);
    const after = Array.from(hay.slice(at + name.length))[0];
    if (!(before && NAME_CHAR.test(before)) && !(after && NAME_CHAR.test(after))) return true;
  }
  return false;
}
/**
 * 동의서 주체가 이 항목 본인인지 본다. 어긋나면 { field, message }, 맞으면 null.
 *   1) subjectId는 반드시 비어 있지 않은 문자열이고, 앞뒤 공백을 걷고 대문자로 맞춰 항목 id와 정확히 같아야 한다(이름으로 대신하지 못한다).
 *   2) subject에 본인 이름(nameKo 또는 nameEn, 대소문자 무시)이 앞뒤 경계를 지킨 낱말로 들어 있어야 한다.
 */
function consentSubjectIssue(e, c) {
  if (!isObj(e) || !isObj(c)) return { field: 'realPersonConsent', message: '동의 기록이 없습니다' };
  if (typeof c.subjectId !== 'string' || !nonEmpty(c.subjectId)) {
    return { field: 'realPersonConsent.subjectId', message: '동의서에 본인 항목 ID(subjectId)가 없습니다(항목 id와 같은 값을 적습니다)' };
  }
  if (typeof e.id !== 'string' || c.subjectId.trim().toUpperCase() !== e.id.trim().toUpperCase()) {
    return { field: 'realPersonConsent.subjectId', message: `동의서 subjectId(${c.subjectId})가 이 항목 id(${e.id})와 다릅니다` };
  }
  const subject = visibleLower(c.subject);
  const named = [e.nameKo, e.nameEn].some((n) => containsNameToken(subject, visibleLower(n)));
  if (!named) {
    return { field: 'realPersonConsent.subject', message: `동의서 주체(${c.subject})에 이 항목 본인 이름(${e.nameKo ?? ''}${e.nameEn ? ` · ${e.nameEn}` : ''})이 낱말로 들어 있지 않습니다` };
  }
  return null;
}
/** 항목 e의 실존 인물 동의가 완전하고 본인 것인지 본다(subjectId 정확 일치 + 이름 경계 일치). */
export function consentValid(e) {
  const c = isObj(e) ? e.realPersonConsent : null;
  return consentComplete(c) && consentSubjectIssue(e, c) === null;
}
const consentHas = (e, scope) => consentValid(e) && e.realPersonConsent.scope.includes(scope);

// 감사일(사건이 일어난 날)은 한국 날짜의 시작, 만료일은 한국 날짜의 끝으로 읽는다. 달력에 없는 날은 null.
const parseCheckedAt = (s) => parseRightsDate(s, { dateOnly: 'start' });
const parseExpiresAt = (s) => parseRightsDate(s, { dateOnly: 'end', allowTime: false });

/** 본인 동의로 타인 유사도 감사를 면제받는지 얼굴·목소리별로 가른다. */
export function auditExemption(e) {
  const out = { face: false, voice: false };
  // 동의가 완전하고 본인 것일 때만 면제한다(verified · subject 일치 · proof 또는 source).
  if (!isObj(e) || e.originType !== 'real_person_with_consent' || !consentValid(e)) return out;
  const scope = e.realPersonConsent.scope;
  out.face = scope.includes('face');
  // 목소리는 동의 범위에 voice가 있고 본인 목소리(own_voice)를 쓸 때만 면제한다.
  // 장면별 연기 보이스(per_scene_acting)처럼 다른 목소리를 쓰면 타인 유사도 감사를 건너뛰지 않는다.
  out.voice = scope.includes('voice') && e.voiceRights?.mode === 'own_voice';
  return out;
}

export function entriesOf(ledger) {
  if (!isObj(ledger) || !Array.isArray(ledger.entries)) return null;
  return ledger.entries;
}

const AUDIT_KIND = { faceSimilarityAudit: 'face', voiceSimilarityAudit: 'voice' };

function checkAudit(e, key, errors, { now = new Date() } = {}) {
  const a = e[key];
  if (!isObj(a)) { errors.push(issue('MISSING_RIGHTS_BLOCK', e.id, key, `${key} 블록이 없습니다`)); return; }
  if (!AUDIT_STATUSES.includes(a.status)) { errors.push(issue('INVALID_FIELD', e.id, `${key}.status`, `허용되지 않은 감사 상태: ${a.status}`)); return; }
  if (a.status === 'not_applicable') {
    if (e.originType !== 'real_person_with_consent') {
      errors.push(issue('INVALID_FIELD', e.id, `${key}.status`, 'not_applicable은 본인 동의 실존 모델에만 씁니다'));
    } else if (!auditExemption(e)[AUDIT_KIND[key]]) {
      errors.push(issue('AUDIT_EXEMPTION_NOT_ALLOWED', e.id, `${key}.status`,
        AUDIT_KIND[key] === 'voice'
          ? '본인 동의 범위에 voice가 없거나 본인 목소리(own_voice)가 아니어서 목소리 유사도 감사를 건너뛸 수 없습니다'
          : '본인 동의 범위에 face가 없어 얼굴 유사도 감사를 건너뛸 수 없습니다'));
    }
  }
  // 퇴역 항목의 과거 차단 기록은 이력으로 남기고 원장 출시 검증을 막지 않는다(상용 사용 대상만 차단).
  if (a.status === 'blocked' && e.status !== 'retired') errors.push(issue('SIMILARITY_BLOCKED', e.id, key, '실존 인물 유사도 감사가 차단(blocked) 상태입니다'));
  if (a.status === 'cleared') {
    const s = a.maxRealPersonScore;
    const t = a.threshold;
    const tOk = typeof t === 'number' && Number.isFinite(t) && t >= 0 && t <= 1;
    const sOk = typeof s === 'number' && Number.isFinite(s) && s >= 0 && s <= 1;
    const checked = parseCheckedAt(a.checkedAt);
    if (key === 'voiceSimilarityAudit' && e.status === 'active' && e.voiceRights?.mode === 'per_scene_acting' && !nonEmpty(a.assetRef)) {
      errors.push(issue('MISSING_VOICE_AUDIT_ASSET_REF', e.id, `${key}.assetRef`, '장면별 연기 보이스의 목소리 감사를 cleared로 적으려면 측정한 장면 · 음성 컷(assetRef: 장면 ID · 음원 해시 · 파일 경로)을 적어야 합니다'));
    }
    if (!tOk || !sOk || s > t || !checked || !nonEmpty(a.method)) {
      errors.push(issue('INVALID_CLEARED_AUDIT', e.id, key, 'cleared인데 점수·상한·측정일·측정 방법이 없거나 점수가 상한을 넘습니다'));
    } else if (checked.getTime() > now.getTime()) {
      errors.push(issue('FUTURE_AUDIT_DATE', e.id, `${key}.checkedAt`, `측정일 ${a.checkedAt}이 기준 시각보다 미래입니다`));
    } else if (e.status === 'active' && now.getTime() - checked.getTime() > MAX_AUDIT_AGE_DAYS * 86400000) {
      errors.push(issue('AUDIT_EXPIRED', e.id, `${key}.checkedAt`, `측정일 ${a.checkedAt}로부터 ${MAX_AUDIT_AGE_DAYS}일이 지나 감사가 만료되었습니다(다시 측정해야 합니다)`));
    }
  }
  // 활동 항목은 자료의 threshold로 정책 상한을 완화하지 못한다(상한은 코드 상수 MAX_SIMILARITY_THRESHOLD).
  // cleared는 threshold가 반드시 있어야 하고, 다른 상태도 threshold를 적었다면 같은 범위여야 한다.
  if (e.status === 'active' && (a.status === 'cleared' || a.threshold != null)) {
    const t = a.threshold;
    const tValid = typeof t === 'number' && Number.isFinite(t) && t > 0 && t <= MAX_SIMILARITY_THRESHOLD;
    if (!tValid) {
      errors.push(issue('INVALID_SIMILARITY_THRESHOLD', e.id, `${key}.threshold`, `유사도 상한은 0보다 크고 ${MAX_SIMILARITY_THRESHOLD} 이하인 숫자여야 합니다: ${JSON.stringify(t) ?? '미지정'}`));
    }
    const s = a.maxRealPersonScore;
    const limit = Math.min(typeof t === 'number' && Number.isFinite(t) ? t : MAX_SIMILARITY_THRESHOLD, MAX_SIMILARITY_THRESHOLD);
    if (a.status === 'cleared' && typeof s === 'number' && Number.isFinite(s) && s > limit) {
      errors.push(issue('SIMILARITY_SCORE_EXCEEDED', e.id, `${key}.maxRealPersonScore`, `cleared인데 실존 인물 유사도 ${s}가 상한 ${limit}를 넘습니다`));
    }
  }
  if (a.status === 'pending' && (a.maxRealPersonScore != null || a.checkedAt != null)) {
    errors.push(issue('INVALID_PENDING_AUDIT', e.id, key, 'pending인데 점수나 측정일이 적혀 있습니다(실측 기록이면 cleared/blocked로 바꿔야 합니다)'));
  }
}

/**
 * @returns {{ ok:boolean, errors:object[], warnings:object[], pending:{ face:number, voice:number, license:number, voiceLicense:number, entries:string[] } }}
 */
export function validateLedger(ledger, { strict = false, now = new Date(), releaseVoiceAssets = null } = {}) {
  const errors = [];
  const warnings = [];
  const pending = { face: 0, voice: 0, license: 0, voiceLicense: 0, entries: [] };
  if (!isValidNow(now)) {
    return { ok: false, errors: [issue('INVALID_NOW', null, 'now', '기준 시각이 올바른 Date가 아닙니다')], warnings, pending };
  }
  // 출시 음성 자산 표({ 모델ID: 출시 음성 자산 }). 넘겼다면 평범한 객체여야 한다.
  const releaseOk = isObj(releaseVoiceAssets);
  if (releaseVoiceAssets != null && !releaseOk) {
    errors.push(issue('INVALID_RELEASE_VOICE_ASSETS', null, 'releaseVoiceAssets', '출시 음성 자산 표는 { 모델ID: 음성 자산 } 객체여야 합니다'));
  }
  const releaseAssetOf = (id) => (releaseOk && Object.hasOwn(releaseVoiceAssets, id) ? releaseVoiceAssets[id] : undefined);
  // 장면별 연기 보이스의 cleared 목소리 감사 측정 컷(assetRef) → 그 컷을 적은 모델 ID들(복사 · 붙여넣기 중복 차단).
  const voiceAssetUse = new Map();
  const pendingIds = new Set();
  const markPending = (id) => { if (!pendingIds.has(id)) { pendingIds.add(id); pending.entries.push(id); } };
  const entries = entriesOf(ledger);
  if (!entries) return { ok: false, errors: [issue('INVALID_LEDGER', null, 'entries', '원장에 entries 배열이 없습니다')], warnings, pending };
  if (!entries.length) errors.push(issue('INVALID_LEDGER', null, 'entries', '원장이 비었습니다'));
  const seen = new Set();
  for (const [i, e] of entries.entries()) {
    if (!isObj(e)) { errors.push(issue('INVALID_ENTRY', null, `entries[${i}]`, '항목이 객체가 아닙니다')); continue; }
    const id = e.id;
    if (!nonEmpty(id)) { errors.push(issue('MISSING_FIELD', null, `entries[${i}].id`, 'id가 없습니다')); continue; }
    if (id !== id.trim()) errors.push(issue('INVALID_ID_WHITESPACE', id, 'id', `id 앞뒤에 공백이 있습니다: "${id}"`));
    const idKey = id.trim().toUpperCase();
    if (seen.has(idKey)) errors.push(issue('DUPLICATE_ID', id, 'id', `중복 ID(대소문자 무관): ${id}`));
    seen.add(idKey);
    if (e.assetOwnership !== OWNERSHIP) {
      errors.push(issue('OWNERSHIP_BOUNDARY_VIOLATION', id, 'assetOwnership', `SYNK_IP가 아닌 소유권(${e.assetOwnership ?? '미지정'})은 이 원장에 섞일 수 없습니다(고객사 마스코트는 고객 자산으로 따로 둡니다)`));
    }
    if (!nonEmpty(e.nameKo)) errors.push(issue('MISSING_FIELD', id, 'nameKo', 'nameKo가 없습니다'));
    if (!CATEGORIES.includes(e.category)) errors.push(issue('INVALID_FIELD', id, 'category', `허용되지 않은 category: ${e.category}`));
    if (!STATUSES.includes(e.status)) errors.push(issue('INVALID_FIELD', id, 'status', `허용되지 않은 status: ${e.status}`));
    if (!ORIGIN_TYPES.includes(e.originType)) errors.push(issue('INVALID_FIELD', id, 'originType', `허용되지 않은 originType: ${e.originType}`));
    if (!Object.hasOwn(e, 'group')) {
      errors.push(issue('INVALID_GROUP', id, 'group', 'group 칸이 없습니다(그룹이 없으면 null을 명시합니다)'));
    } else if (e.group !== null && (!nonEmpty(e.group) || e.group !== e.group.trim() || RESERVED_GROUP_NAMES.includes(e.group))) {
      errors.push(issue('INVALID_GROUP', id, 'group', `group은 null이거나 앞뒤 공백 없는 그룹 이름이어야 합니다: ${JSON.stringify(e.group)}`));
    }
    if (e.status === 'retired' && !nonEmpty(e.retiredReason)) errors.push(issue('MISSING_FIELD', id, 'retiredReason', '퇴역 항목에 퇴역 사유가 없습니다'));
    const isReal = e.originType === 'real_person_with_consent';
    if (isReal) {
      if (!consentComplete(e.realPersonConsent)) {
        errors.push(issue('MISSING_REAL_PERSON_CONSENT', id, 'realPersonConsent',
          '실존 인물 모델은 realPersonConsent.subject, verified: true, proof 또는 source, scope(face·voice 중 1개 이상)가 모두 필요합니다'));
      } else {
        const mis = consentSubjectIssue(e, e.realPersonConsent);
        if (mis) errors.push(issue('CONSENT_SUBJECT_MISMATCH', id, mis.field, mis.message));
      }
    } else if (e.realPersonConsent != null) {
      errors.push(issue('INVALID_FIELD', id, 'realPersonConsent', '실존 인물이 아닌 항목에 동의 기록이 붙었습니다'));
    }
    // 실존 인물 본인 사진으로 학습하거나 본인 목소리를 쓰면, originType · 유효한 동의 · 동의 범위를 모두 갖춰야 한다.
    // 유사도 감사 cleared나 비실존 originType으로 대신할 수 없다.
    const usesRealFace = isObj(e.loraRights) && e.loraRights.trainingSource === REAL_FACE_TRAINING_SOURCE;
    const usesRealVoice = isObj(e.voiceRights) && (e.voiceRights.mode === REAL_VOICE_MODE || e.voiceRights.consentType === REAL_VOICE_CONSENT_TYPE);
    if ((usesRealFace || usesRealVoice) && !isReal) {
      errors.push(issue('REAL_PERSON_ORIGIN_MISMATCH', id, 'originType',
        `실존 인물 본인의 ${[usesRealFace && '얼굴', usesRealVoice && '목소리'].filter(Boolean).join('·')}을 쓰는데 originType이 real_person_with_consent가 아닙니다(${e.originType ?? '미지정'})`));
    }
    if (usesRealFace && !(isReal && consentHas(e, 'face'))) {
      errors.push(issue('MISSING_FACE_CONSENT_SCOPE', id, 'realPersonConsent.scope', '본인 동의 사진(real_person_consented_photos)으로 학습하는데 유효한 동의 범위에 face가 없습니다'));
    }
    if (usesRealVoice && !(isReal && consentHas(e, 'voice'))) {
      errors.push(issue('MISSING_VOICE_CONSENT_SCOPE', id, 'realPersonConsent.scope', '본인 목소리(own_voice · real_person_self_consent)를 쓰는데 유효한 동의 범위에 voice가 없습니다'));
    }
    checkAudit(e, 'faceSimilarityAudit', errors, { now });
    checkAudit(e, 'voiceSimilarityAudit', errors, { now });
    // 장면별 연기 보이스의 cleared 목소리 감사는 실제 출시 음성 자산을 잰 것이어야 한다.
    //   · 두 모델이 같은 측정 컷(assetRef)을 쓰면 DUPLICATE_VOICE_AUDIT_ASSET_REF(아래에서 모아 본다).
    //   · 엄격(출시) 검증은 호출자가 넘긴 출시 음성 자산 표에서 이 모델의 자산을 찾아 assetRef와 정확히 같아야 통과한다.
    //   · 일반 검증도 표를 넘겼고 이 모델 값이 있으면 다를 때 막는다.
    const va = e.voiceSimilarityAudit;
    if (e.status === 'active' && e.voiceRights?.mode === 'per_scene_acting' && isObj(va) && va.status === 'cleared') {
      const ref = va.assetRef;
      if (nonEmpty(ref)) {
        const key = ref.normalize('NFC').trim().toLowerCase();
        if (!voiceAssetUse.has(key)) voiceAssetUse.set(key, []);
        voiceAssetUse.get(key).push(id);
      }
      const rel = releaseAssetOf(id);
      const relOk = typeof rel === 'string' && nonEmpty(rel);
      if (strict && !relOk) {
        errors.push(issue('MISSING_RELEASE_VOICE_ASSET', id, 'voiceSimilarityAudit.assetRef', '출시 음성 자산 표(--음성자산)에 이 모델의 출시 음성 자산이 없어 목소리 감사가 출시 음성을 잰 것인지 확인할 수 없습니다'));
      } else if (relOk && nonEmpty(ref) && ref !== rel) {
        errors.push(issue('VOICE_AUDIT_ASSET_MISMATCH', id, 'voiceSimilarityAudit.assetRef', `목소리 감사 측정 컷(${ref})이 출시 음성 자산(${rel})과 다릅니다`));
      }
    }
    const lora = e.loraRights;
    const voice = e.voiceRights;
    if (!isObj(lora)) errors.push(issue('MISSING_RIGHTS_BLOCK', id, 'loraRights', 'loraRights 블록이 없습니다'));
    if (!isObj(voice)) errors.push(issue('MISSING_RIGHTS_BLOCK', id, 'voiceRights', 'voiceRights 블록이 없습니다'));
    if (e.status === 'active') {
      if (isObj(lora)) {
        if (lora.commercialAllowed !== true) errors.push(issue('COMMERCIAL_NOT_ALLOWED', id, 'loraRights.commercialAllowed', '활동 중인데 LoRA 상용 이용이 허용되지 않았습니다'));
        if (typeof lora.required !== 'boolean') {
          errors.push(issue('INVALID_LORA_REQUIRED', id, 'loraRights.required', `loraRights.required는 true 또는 false여야 합니다: ${JSON.stringify(lora.required) ?? '미지정'}`));
        }
        if (!ALLOWED_TRAINING_SOURCES.includes(lora.trainingSource)) {
          errors.push(issue('INVALID_TRAINING_SOURCE', id, 'loraRights.trainingSource', `허용되지 않은 LoRA 학습 출처입니다: ${lora.trainingSource ?? '미지정'}`));
        }
        const lic = lora.baseModelLicense;
        const licField = 'loraRights.baseModelLicense';
        if (ALLOWED_BASE_MODEL_LICENSES.includes(lic)) {
          if (!nonEmpty(lora.licenseRef)) {
            errors.push(issue('MISSING_LICENSE_REF', id, 'loraRights.licenseRef', `상용 기반 모델 라이선스(${lic})를 적었는데 대조한 라이선스 문서(licenseRef)가 없습니다`));
          }
        } else if (lora.required === true && lic === PENDING_BASE_MODEL_LICENSE) {
          pending.license++;
          markPending(id);
          (strict ? errors : warnings).push(issue('PENDING_BASE_MODEL_LICENSE', id, licField, '기반 모델 라이선스 문서를 아직 대조하지 않았습니다(pending_verification)'));
        } else if (!(lora.required === false && NO_LORA_LICENSES.includes(lic))) {
          errors.push(issue('INVALID_BASE_MODEL_LICENSE', id, licField, `허용된 상용 기반 모델 라이선스가 아닙니다: ${lic === undefined ? '미지정' : JSON.stringify(lic)}`));
        }
      }
      if (isObj(voice)) {
        if (voice.commercialAllowed !== true) errors.push(issue('COMMERCIAL_NOT_ALLOWED', id, 'voiceRights.commercialAllowed', '활동 중인데 목소리 상용 이용이 허용되지 않았습니다'));
        if (!ALLOWED_VOICE_MODES.includes(voice.mode)) {
          errors.push(issue('INVALID_VOICE_MODE', id, 'voiceRights.mode', `허용되지 않은 목소리 방식입니다: ${voice.mode ?? '미지정'}`));
        }
        if (!ALLOWED_VOICE_CONSENT_TYPES.includes(voice.consentType)) {
          errors.push(issue('INVALID_VOICE_CONSENT_TYPE', id, 'voiceRights.consentType', `허용되지 않은 목소리 동의 종류입니다: ${voice.consentType ?? '미지정'}`));
        }
      }
    }
    if (isObj(voice)) {
      // 목소리 이용권 확인 상태는 활동 · 퇴역 모두 허용 값만 받고, 대기 경고 · 엄격 차단은 활동 항목에만 건다.
      const vls = voice.licenseStatus;
      const vlsField = 'voiceRights.licenseStatus';
      if (!ALLOWED_VOICE_LICENSE_STATUSES.includes(vls)) {
        errors.push(issue('INVALID_VOICE_LICENSE_STATUS', id, vlsField, `허용되지 않은 목소리 이용권 확인 상태입니다(허용: ${ALLOWED_VOICE_LICENSE_STATUSES.join(', ')}): ${vls === undefined ? '미지정' : JSON.stringify(vls)}`));
      } else if (vls === 'verified') {
        if (!nonEmpty(voice.licenseRef)) errors.push(issue('MISSING_VOICE_LICENSE_REF', id, 'voiceRights.licenseRef', '목소리 이용권을 verified로 적었는데 대조한 라이선스 문서(licenseRef)가 없습니다'));
      } else if (vls === 'self_consented') {
        const okSelf = isReal && voice.mode === REAL_VOICE_MODE && consentHas(e, 'voice');
        if (!okSelf) {
          errors.push(issue('INVALID_VOICE_LICENSE_STATUS', id, vlsField, 'self_consented는 실존 인물 본인 목소리(own_voice)와 유효한 본인 동의(voice 범위)가 있을 때만 씁니다'));
        }
        if (!nonEmpty(voice.licenseRef)) errors.push(issue('MISSING_VOICE_LICENSE_REF', id, 'voiceRights.licenseRef', '본인 동의 목소리(self_consented)인데 동의 근거 문서(licenseRef)가 없습니다'));
      } else if (e.status === 'active') {
        pending.voiceLicense++;
        markPending(id);
        (strict ? errors : warnings).push(issue('PENDING_VOICE_LICENSE', id, vlsField, '목소리 이용권 문서를 아직 대조하지 않았습니다(pending_verification)'));
      }
      // 무기한이면 명시적 null, 기한이 있으면 달력에 있는 YYYY-MM-DD만. 칸이 빠지면 막는다.
      if (!Object.prototype.hasOwnProperty.call(voice, 'expiresAt')) {
        errors.push(issue('MISSING_VOICE_EXPIRES_AT', id, 'voiceRights.expiresAt', '만료일 칸이 없습니다(무기한이면 null을 명시합니다)'));
      } else if (voice.expiresAt !== null) {
        const d = parseExpiresAt(voice.expiresAt);
        if (!d) errors.push(issue('INVALID_FIELD', id, 'voiceRights.expiresAt', `만료일 형식이 틀립니다(YYYY-MM-DD 또는 null): ${voice.expiresAt}`));
        // 퇴역 항목의 지난 만료일은 이력이다. 상용 사용 대상(퇴역이 아닌 항목)만 만료로 막는다.
        else if (e.status !== 'retired' && d.getTime() < now.getTime()) errors.push(issue('VOICE_LICENSE_EXPIRED', id, 'voiceRights.expiresAt', `목소리 이용권이 ${voice.expiresAt}에 만료되었습니다`));
      }
    }
    if (e.status === 'active') {
      // 면제는 감사 상태가 not_applicable이고 본인 동의 범위가 있을 때만. 면제 대상이라도 pending으로 적혀 있으면 미실측으로 센다.
      // blocked는 이미 SIMILARITY_BLOCKED 오류이고 실측한 기록이므로 미실측 대기로 세지 않는다.
      const ex = auditExemption(e);
      const faceS = e.faceSimilarityAudit?.status;
      const voiceS = e.voiceSimilarityAudit?.status;
      const unmeasured = (st, exempt) => !(st === 'cleared' || st === 'blocked' || (st === 'not_applicable' && exempt));
      const faceP = unmeasured(faceS, ex.face);
      const voiceP = unmeasured(voiceS, ex.voice);
      if (faceP) pending.face++;
      if (voiceP) pending.voice++;
      if (faceP || voiceP) {
        markPending(id);
        const target = strict ? errors : warnings;
        target.push(issue('PENDING_SIMILARITY_AUDIT', id, faceP && voiceP ? 'face+voice' : faceP ? 'faceSimilarityAudit' : 'voiceSimilarityAudit', '실존 인물 유사도 감사가 아직 cleared가 아닙니다'));
      }
    }
  }
  for (const ids of voiceAssetUse.values()) {
    const distinct = [...new Set(ids)];
    if (distinct.length < 2) continue;
    for (const id of distinct) {
      errors.push(issue('DUPLICATE_VOICE_AUDIT_ASSET_REF', id, 'voiceSimilarityAudit.assetRef', `여러 모델(${distinct.join(' · ')})이 같은 목소리 감사 측정 컷을 적었습니다(모델마다 자기 출시 음성을 따로 잽니다)`));
    }
  }
  return { ok: errors.length === 0, errors, warnings, pending };
}

/** catalog.json · roster-v2.json과 원장이 맞는지 본다. */
export function checkRosterSync(ledger, catalog, rosterV2) {
  const errors = [];
  const entries = entriesOf(ledger);
  if (!entries) return { ok: false, errors: [issue('INVALID_LEDGER', null, 'entries', '원장에 entries 배열이 없습니다')] };
  // catalog · roster가 null이거나 객체가 아니면 예외 없이 INVALID_SOURCE로 돌려준다.
  if (!isObj(catalog)) errors.push(issue('INVALID_SOURCE', null, 'catalog', 'catalog.json이 객체가 아닙니다'));
  else if (!isObj(catalog.models)) errors.push(issue('INVALID_SOURCE', null, 'catalog.models', 'catalog.json에 models가 없습니다'));
  if (!isObj(rosterV2)) errors.push(issue('INVALID_SOURCE', null, 'roster', 'roster-v2.json이 객체가 아닙니다'));
  else if (!Array.isArray(rosterV2.models)) errors.push(issue('INVALID_SOURCE', null, 'roster.models', 'roster-v2.json에 models 배열이 없습니다'));
  if (isObj(catalog) && catalog.groups != null && !Array.isArray(catalog.groups)) errors.push(issue('INVALID_SOURCE', null, 'catalog.groups', 'catalog.json의 groups가 배열이 아닙니다'));
  if (isObj(catalog) && catalog.solos != null && !Array.isArray(catalog.solos)) errors.push(issue('INVALID_SOURCE', null, 'catalog.solos', 'catalog.json의 solos가 배열이 아닙니다'));
  if (errors.length) return { ok: false, errors };
  // 손상된 행(null · 비객체 · code 없음)은 예외 없이 위치를 적어 INVALID_SOURCE로 돌려주고 건너뛴다.
  const badRow = (where, why) => errors.push(issue('INVALID_SOURCE', null, where, `${where} 행이 ${why}`));
  const rowOk = (row, where, needCode = true) => {
    if (!isObj(row)) { badRow(where, '객체가 아닙니다'); return false; }
    if (needCode && !nonEmpty(row.code)) { badRow(where, 'code가 없습니다'); return false; }
    return true;
  };
  // retired 칸은 없거나 true · false만 받는다(「"true"」 · 1 · null로 현역 · 퇴역 판정을 흐리지 못한다).
  const retiredOk = (row, where) => {
    if (!Object.hasOwn(row, 'retired') || typeof row.retired === 'boolean') return true;
    badRow(`${where}.retired`, `retired가 true · false가 아닙니다: ${JSON.stringify(row.retired)}`);
    return false;
  };
  for (const [code, row] of Object.entries(catalog.models)) if (rowOk(row, `catalog.models.${code}`, false)) retiredOk(row, `catalog.models.${code}`);
  const groups = [];
  for (const [gi, g] of (catalog.groups ?? []).entries()) {
    if (!rowOk(g, `catalog.groups[${gi}]`, false)) continue;
    if (g.members != null && !Array.isArray(g.members)) { badRow(`catalog.groups[${gi}].members`, '배열이 아닙니다'); continue; }
    const members = (g.members ?? []).filter((m, mi) => rowOk(m, `catalog.groups[${gi}].members[${mi}]`) && retiredOk(m, `catalog.groups[${gi}].members[${mi}]`));
    groups.push({ id: g.id, members });
  }
  const solos = (catalog.solos ?? []).filter((s, si) => rowOk(s, `catalog.solos[${si}]`) && retiredOk(s, `catalog.solos[${si}]`));
  const rosterModels = rosterV2.models.filter((m, ri) => rowOk(m, `roster.models[${ri}]`) && retiredOk(m, `roster.models[${ri}]`));
  const rosterByCode = new Map();
  for (const m of rosterModels) if (!rosterByCode.has(m.code)) rosterByCode.set(m.code, m);
  const catalogRow = (code) => (Object.hasOwn(catalog.models, code) && isObj(catalog.models[code]) ? catalog.models[code] : null);
  // ── 현역 · 퇴역 판정(원장의 category · status가 아니라 원본만으로 정한다) ──
  // 그룹 멤버 · 솔로 명단 행: retired: true → 퇴역, retired: false → 현역,
  //   칸 없음 → catalog.models와 roster-v2.models 양쪽이 retired: true로 일치하면 정식 퇴역, 아니면 현역.
  const bothModelRowsRetired = (code) => catalogRow(code)?.retired === true && rosterByCode.get(code)?.retired === true;
  const listedRetired = (row) => row.retired === true || (row.retired !== false && bothModelRowsRetired(row.code));
  const activeListed = new Set();
  const retiredListed = new Set();
  for (const g of groups) for (const m of g.members) (listedRetired(m) ? retiredListed : activeListed).add(m.code);
  for (const so of solos) (listedRetired(so) ? retiredListed : activeListed).add(so.code);
  // catalog.models · roster-v2.models 행: retired: true → 그 원본에서 퇴역, retired: false → 그 원본에서 현역(로스터 콘셉트 · 해체 명단과 무관),
  //   칸 없음 → 활성 그룹 · 솔로 명단에 없으면서 해체 그룹 퇴역 명단(LEGACY_RETIRED_IDS)이거나 명단에 퇴역으로만 올라 있을 때만 퇴역, 나머지는 현역.
  const modelRowRetired = (code, row) => (row.retired === true ? true : row.retired === false ? false
    : !activeListed.has(code) && (LEGACY_RETIRED_IDS.has(code) || retiredListed.has(code)));
  const byId = new Map();
  const seenUpper = new Map();
  for (const e of entries) {
    if (!isObj(e) || !nonEmpty(e.id)) continue;
    const key = e.id.toUpperCase();
    if (seenUpper.has(key)) errors.push(issue('DUPLICATE_ID', e.id, 'id', `원장에 대소문자만 다른 중복 ID가 있습니다(${seenUpper.get(key)} · ${e.id})`));
    else seenUpper.set(key, e.id);
    if (!byId.has(e.id)) byId.set(e.id, e);
  }
  // 원문 코드와 정확히 같은 ID만 인정한다(f12는 F12가 아니다).
  const lookup = (code, where) => {
    const e = byId.get(code);
    if (e) return e;
    const near = seenUpper.get(String(code).toUpperCase());
    errors.push(issue('ROSTER_MISSING', code, 'id', near
      ? `${where}의 ${code}가 원장에 원문 코드 그대로 없습니다(원장 표기: ${near})`
      : `${where}의 ${code}가 원장에 없습니다`));
    return null;
  };
  const grouped = new Set();
  for (const code of Object.keys(catalog.models)) lookup(code, 'catalog.json');
  for (const g of groups) {
    for (const m of g.members) {
      grouped.add(m.code);
      const e = byId.get(m.code);
      if (!e) { lookup(m.code, `그룹 ${g.id} 멤버`); continue; }
      // 명단에서 정식 퇴역한 멤버는 status 대조를 아래 현역 · 퇴역 판정에 맡긴다.
      if (!listedRetired(m) && e.status !== 'active') errors.push(issue('ROSTER_MISMATCH', m.code, 'status', `그룹 ${g.id} 멤버인데 active가 아닙니다`));
      if (e.group !== g.id) errors.push(issue('ROSTER_MISMATCH', m.code, 'group', `group이 ${g.id}가 아닙니다(${e.group})`));
      if (e.category !== 'virtual_idol') errors.push(issue('ROSTER_MISMATCH', m.code, 'category', `그룹 멤버인데 category가 ${e.category}입니다`));
    }
  }
  for (const s of solos) {
    grouped.add(s.code);
    const e = byId.get(s.code);
    if (!e) { lookup(s.code, '솔로'); continue; }
    if (!listedRetired(s) && e.status !== 'active') errors.push(issue('ROSTER_MISMATCH', s.code, 'status', '솔로 모델인데 active가 아닙니다'));
    if (e.category !== 'solo_model') errors.push(issue('ROSTER_MISMATCH', s.code, 'category', `솔로 모델인데 category가 ${e.category}입니다`));
    if (e.group !== null) errors.push(issue('ROSTER_MISMATCH', s.code, 'group', `솔로 모델인데 group이 null이 아닙니다(${e.group})`));
  }
  // 그룹·솔로가 아닌 나머지 활동 모델은 모두 광고 모델(ad_model, group null)이어야 한다.
  for (const code of Object.keys(catalog.models)) {
    if (grouped.has(code)) continue;
    const e = byId.get(code);
    if (!e || e.status !== 'active') continue;
    if (e.category !== 'ad_model') errors.push(issue('ROSTER_MISMATCH', code, 'category', `그룹·솔로가 아닌 활동 모델인데 category가 ${e.category}입니다(ad_model이어야 합니다)`));
    if (e.group !== null) errors.push(issue('ROSTER_MISMATCH', code, 'group', `광고 모델인데 group이 null이 아닙니다(${e.group})`));
  }
  // 원장에서 그룹·솔로로 적힌 활동 항목이 catalog의 그룹·솔로 현역 명단에 실제로 있는지도 본다.
  for (const e of byId.values()) {
    if (e.status !== 'active' || activeListed.has(e.id)) continue;
    if (e.category === 'virtual_idol' || e.category === 'solo_model') {
      errors.push(issue('ROSTER_MISMATCH', e.id, 'category', `원장은 ${e.category}인데 catalog.json의 그룹·솔로 현역 명단에 없습니다`));
    }
  }
  // 원본마다 한 표씩: 명단 행 · catalog.models 행 · roster-v2.models 행이 각자 현역인지 퇴역인지 위 규칙으로 정한다.
  // 원장이 retired인데 현역 표가 하나라도 있으면, 원장이 active인데 퇴역 표가 하나라도 있거나 현역 표가 없으면 ROSTER_STATUS_MISMATCH.
  // (원본끼리 어긋나면 원장이 어느 쪽이든 막힌다. 정식 퇴역은 모든 원본이 퇴역으로 맞아야 통과한다.)
  const votes = new Map();
  const vote = (code, retired, where) => {
    if (!votes.has(code)) votes.set(code, { active: [], retired: [] });
    votes.get(code)[retired ? 'retired' : 'active'].push(where);
  };
  const how = (row, implied) => (row.retired === true ? 'retired: true' : row.retired === false ? 'retired: false' : implied);
  for (const g of groups) {
    for (const m of g.members) vote(m.code, listedRetired(m), `catalog.json 그룹 ${g.id}(${how(m, listedRetired(m) ? '모델 행 양쪽 retired: true' : '명단 현역')})`);
  }
  for (const so of solos) vote(so.code, listedRetired(so), `catalog.json 솔로(${how(so, listedRetired(so) ? '모델 행 양쪽 retired: true' : '명단 현역')})`);
  for (const [code, row] of Object.entries(catalog.models)) {
    if (!isObj(row)) continue;
    const r = modelRowRetired(code, row);
    vote(code, r, `catalog.json models(${how(row, r ? '현역 명단에 없는 퇴역 모델' : '현역')})`);
  }
  for (const m of rosterModels) {
    const r = modelRowRetired(m.code, m);
    vote(m.code, r, `roster-v2.json(${how(m, r ? '현역 명단에 없는 퇴역 모델' : '현역')})`);
  }
  for (const [code, vt] of votes) {
    const e = byId.get(code);
    if (!e) continue;
    if (e.status === 'retired' && vt.active.length) {
      errors.push(issue('ROSTER_STATUS_MISMATCH', code, 'status', `${vt.active.join(' · ')}에는 현역인데 원장은 retired입니다`));
    } else if (e.status === 'active' && (vt.retired.length || !vt.active.length)) {
      errors.push(issue('ROSTER_STATUS_MISMATCH', code, 'status', `${vt.retired.join(' · ') || '원본'}에서는 퇴역인데 원장은 active입니다`));
    }
  }
  // 활동 중인 아이돌·솔로·광고 모델은 catalog.models와 roster-v2.json 양쪽에 있어야 한다(고아 항목 차단).
  const rosterCodes = new Set(rosterModels.map((m) => m.code));
  for (const e of byId.values()) {
    if (e.status !== 'active' || !ROSTER_CATEGORIES.includes(e.category)) continue;
    const inCatalog = Object.prototype.hasOwnProperty.call(catalog.models, e.id);
    const inRoster = rosterCodes.has(e.id);
    if (!inCatalog || !inRoster) {
      errors.push(issue('ORPHAN_ACTIVE_MODEL', e.id, 'id', `활동 중인 ${e.category}인데 ${[!inCatalog && 'catalog.json', !inRoster && 'roster-v2.json'].filter(Boolean).join('·')}에 없습니다`));
    }
  }
  for (const m of rosterModels) {
    const e = byId.get(m.code);
    if (!e) { lookup(m.code, 'roster-v2.json'); continue; }
    if (e.nameKo !== m.name) errors.push(issue('ROSTER_MISMATCH', m.code, 'nameKo', `이름이 roster-v2(${m.name})와 다릅니다(${e.nameKo})`));
    // 로스터의 인물 모델은 실존이면 real_person_with_consent, 아니면 synthetic_virtual이어야 한다(캐릭터 디자인 출처로 바꿀 수 없다).
    // realPerson은 칸이 없으면 비실존(false)으로 보지만, 칸이 있는데 boolean이 아니면(「"true"」 · null 등) 원본 손상으로 막는다.
    if (Object.hasOwn(m, 'realPerson') && typeof m.realPerson !== 'boolean') {
      errors.push(issue('INVALID_SOURCE', m.code, 'roster.models.realPerson', `roster-v2.json ${m.code}의 realPerson이 true · false가 아닙니다: ${JSON.stringify(m.realPerson)}`));
      continue;
    }
    const real = m.realPerson === true;
    const expectedOrigin = real ? 'real_person_with_consent' : 'synthetic_virtual';
    if (e.originType !== expectedOrigin) {
      errors.push(issue('ROSTER_MISMATCH', m.code, 'originType', `roster-v2의 실존 여부(${real})로는 originType이 ${expectedOrigin}여야 합니다(${e.originType})`));
    }
  }
  return { ok: errors.length === 0, errors };
}

export function summarize(ledger) {
  const entries = entriesOf(ledger) ?? [];
  // 모든 집계표는 null 프로토타입: 'constructor' · '__proto__' 같은 값도 평범한 키로만 센다.
  const tally = (pick) => entries.reduce((acc, e) => { const k = String(pick(e) ?? '(없음)'); acc[k] = (acc[k] || 0) + 1; return acc; }, Object.create(null));
  const count = (key) => tally((e) => e?.[key]);
  const auditCount = (key) => tally((e) => e?.[key]?.status);
  const groups = Object.create(null);
  for (const e of entries) if (typeof e?.group === 'string' && e.group) (groups[e.group] ||= []).push(`${e.id} ${e.nameKo}${e.status === 'retired' ? ' (퇴역)' : ''}`);
  return {
    total: entries.length,
    byStatus: count('status'),
    byCategory: count('category'),
    byOrigin: count('originType'),
    faceAudit: auditCount('faceSimilarityAudit'),
    voiceAudit: auditCount('voiceSimilarityAudit'),
    groups,
    realPersonConsent: entries.filter((e) => e?.originType === 'real_person_with_consent').map((e) => e.id),
  };
}

export function findEntry(ledger, id) {
  const q = String(id ?? '').trim().toUpperCase();
  if (!q) return null;
  // id가 비어 있지 않은 문자열인 항목만 비교한다(id 없는 항목이 「UNDEFINED」로 조회되지 않게).
  return (entriesOf(ledger) ?? []).find((e) => typeof e?.id === 'string' && e.id.trim().length > 0 && e.id.toUpperCase() === q) ?? null;
}
