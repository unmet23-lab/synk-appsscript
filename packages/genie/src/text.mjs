// 글 다루기 도구. 모두 순수 함수이며 시계나 난수를 쓰지 않는다.

const CONTROL_CHARS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F​-‍⁠﻿]/g;

/** 제어 문자와 폭 없는 문자를 지우고 공백을 정리한다. 문자열이 아니면 빈 글. */
export function cleanText(value) {
  if (typeof value !== 'string') return '';
  return value
    .replace(CONTROL_CHARS, '')
    .replace(/\r\n?/g, '\n')
    .replace(/[ \t]+/g, ' ')
    .replace(/ *\n */g, '\n')
    .trim();
}

/** 한 줄로 편다. */
export function oneLine(value) {
  return cleanText(value).replace(/\s*\n\s*/g, ' ');
}

/** 코드 포인트 기준 글자 수(붙여 넣을 칸의 글자 수 표시와 같은 기준). */
export function charCount(text) {
  return [...String(text)].length;
}

const SENTENCE_END = /[.!?…。]["'」』)\]]?$/u;

/** 문장 끝 부호가 없으면 마침표를 붙여 완결된 문장으로 만든다. */
export function ensureSentence(value) {
  const text = oneLine(value);
  if (!text) return '';
  return SENTENCE_END.test(text) ? text : `${text}.`;
}

export function endsAsSentence(text) {
  return SENTENCE_END.test(String(text));
}

/**
 * max 글자 이하로 발췌한다. 가능하면 문장 끝에서 자르고,
 * 문장 끝이 없으면 낱말 경계에서 자른 뒤 「…」을 붙인다(전체 길이는 max 이하).
 */
export function clipExcerpt(value, max = 160) {
  const text = oneLine(value);
  const chars = [...text];
  if (chars.length <= max) return text;
  const head = chars.slice(0, max);
  const minSentence = Math.floor(max * 0.4);
  for (let i = head.length - 1; i >= minSentence; i -= 1) {
    if ('.!?…。'.includes(head[i]) && (i + 1 >= chars.length || /\s/.test(chars[i + 1]))) {
      return head.slice(0, i + 1).join('');
    }
  }
  const room = head.slice(0, max - 1);
  const minWord = Math.floor(max * 0.5);
  for (let i = room.length - 1; i >= minWord; i -= 1) {
    if (/\s/.test(room[i])) return `${room.slice(0, i).join('').trimEnd()}…`;
  }
  return `${room.join('').trimEnd()}…`;
}

/** 정규화 키: 소문자, 공백 하나, 80자 이하(옛 8자리 과제 키 호환용). */
export function normalizeKey(value) {
  return normalizeFull(value).slice(0, 80);
}

/** 정규화한 전체 글: 소문자, 공백 하나. 길이를 자르지 않는다. */
export function normalizeFull(value) {
  return oneLine(value).toLowerCase().replace(/\s+/g, ' ');
}

/** XML 특수문자 이스케이프(& 먼저). */
export function escapeXml(value) {
  return String(value).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

/** 키 순서를 고정한 JSON 직렬화. */
export function stableStringify(value) {
  if (value === null || typeof value !== 'object') return JSON.stringify(value) ?? 'null';
  if (Array.isArray(value)) return `[${value.map((v) => stableStringify(v)).join(',')}]`;
  const keys = Object.keys(value).filter((k) => value[k] !== undefined).sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${stableStringify(value[k])}`).join(',')}}`;
}

/** FNV-1a 32비트 해시(16진수 8자리). */
export function fnv1a(text) {
  let hash = 0x811c9dc5;
  const str = String(text);
  for (let i = 0; i < str.length; i += 1) {
    hash ^= str.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(16).padStart(8, '0');
}

function fnvWith(text, offset, prime) {
  let hash = offset >>> 0;
  const str = String(text);
  for (let i = 0; i < str.length; i += 1) {
    hash ^= str.charCodeAt(i);
    hash = Math.imul(hash, prime) >>> 0;
  }
  return hash.toString(16).padStart(8, '0');
}

/**
 * 64비트 해시(16진수 16자리). 초기값과 소수가 다른 FNV-1a 32비트 두 개를 잇는다.
 * 두 번째는 글을 거꾸로 읽어 앞부분이 같은 긴 글끼리도 갈라지게 한다.
 */
export function hash64(text) {
  const str = String(text);
  const reversed = [...str].reverse().join('');
  return `${fnvWith(str, 0x811c9dc5, 0x01000193)}${fnvWith(`${str.length}:${reversed}`, 0x84222325, 0x01000197)}`;
}

/** 진짜 달력 날짜인 YYYY-MM-DD인지(2월 30일 같은 날짜는 거부). */
export function isValidDateString(value) {
  if (typeof value !== 'string') return false;
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!m) return false;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  if (mo < 1 || mo > 12 || d < 1) return false;
  const leap = (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
  const days = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][mo - 1];
  return d <= days;
}

/** 부동소수 잡음을 없애는 반올림. */
export function round(value, digits = 6) {
  const f = 10 ** digits;
  const r = Math.round(value * f) / f;
  return Object.is(r, -0) ? 0 : r;
}

export function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

/** 문자열 비교(지역 설정에 기대지 않는 결정적 비교). */
export function cmp(a, b) {
  if (a < b) return -1;
  if (a > b) return 1;
  return 0;
}

/** 낱말 끝 받침에 맞는 조사. pair는 '이/가', '은/는', '을/를', '과/와'처럼 받침 있는 꼴을 앞에 둔다. */
export function josa(word, pair) {
  const [withB, withoutB] = String(pair).split('/');
  const ch = String(word).trim().replace(/[\s.,!?」』)"'\]]+$/u, '').slice(-1);
  const code = ch.charCodeAt(0);
  if (code >= 0xac00 && code <= 0xd7a3) return (code - 0xac00) % 28 !== 0 ? withB : withoutB;
  if (/[0-9]/.test(ch)) return '013678'.includes(ch) ? withB : withoutB;
  return withoutB;
}
