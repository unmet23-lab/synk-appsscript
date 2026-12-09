// SYNK Proof 저장 계약
// - localStorage에는 오직 「최근 선택한 독자 페르소나 1개」만 저장한다(키 하나, 값은 PERSONA_IDS 중 하나).
// - 초안 본문, 점검 결과, 가림 미리 보기 상태는 어디에도 저장하지 않는다(메모리 전용, 「초안 비우기」로 즉시 초기화).
// - 개인정보 가림은 외부 전송과 검색어에 상시 적용되며, 영구 해제 설정은 존재하지 않는다(저장할 값 자체가 없다).

import { PERSONA_IDS, DEFAULT_PERSONA } from './reader-lens.mjs';

export const STORAGE_KEY = 'synk-proof:persona:v1';

function defaultStorage() {
  try {
    // eslint-disable-next-line no-undef
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    return null;
  }
}

/**
 * @param {Storage|null} [storage]
 */
export function createProofStorage(storage = defaultStorage()) {
  return Object.freeze({
    loadPersona() {
      try {
        const v = storage ? storage.getItem(STORAGE_KEY) : null;
        return PERSONA_IDS.includes(v) ? v : DEFAULT_PERSONA;
      } catch {
        return DEFAULT_PERSONA;
      }
    },
    /** 허용된 페르소나 id만 저장한다. 그 밖의 값(본문, 객체, 설정)은 거부한다. */
    savePersona(id) {
      if (typeof id !== 'string' || !PERSONA_IDS.includes(id)) return false;
      try {
        if (!storage) return false;
        storage.setItem(STORAGE_KEY, id);
        return true;
      } catch {
        return false;
      }
    },
    clearPersona() {
      try { if (storage) storage.removeItem(STORAGE_KEY); } catch { /* 무시 */ }
    },
  });
}

/**
 * 초안 본문 메모리 보관함. 어떤 저장소에도 쓰지 않는다.
 */
export function createDraftMemory() {
  let text = '';
  return {
    get() { return text; },
    set(value) { text = String(value ?? ''); return text; },
    clear() { text = ''; },
    get length() { return text.length; },
  };
}
