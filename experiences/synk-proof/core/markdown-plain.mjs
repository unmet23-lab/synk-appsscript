// SYNK Proof 복사 형식: 마크다운 그대로 또는 순수 텍스트
// - 마크다운 복사는 마감본을 한 글자도 바꾸지 않는다.
// - 순수 텍스트 복사는 마크다운 표시(제목 #, 인용 >, 강조 ** _, 코드 펜스, 링크 괄호, 표 구분 줄)만 걷고 글자와 숫자는 그대로 둔다.
//   링크는 「글 (주소)」로 남겨 주소를 잃지 않는다. 목록 머리(*, +)는 하이픈으로 맞춘다.
// - 줄 단위로 처리하고, 강조 짝 찾기는 길이 상한(500자)이 있는 선형 꼴만 쓴다.

export const COPY_FORMATS = Object.freeze(['text', 'markdown']);
export const DEFAULT_COPY_FORMAT = 'text';

// 백틱 펜스의 꼬리 글에는 백틱이 없다(```계약금 20%```는 한 줄 코드다)
const FENCE_RE = /^[ ]{0,3}(`{3,}(?=[^`]*$)|~{3,})/;
const RULE_RE = /^[ ]{0,3}([-*_])(?:[ \t]*\1){2,}[ \t]*$/;
const SETEXT_H1_RE = /^[ ]{0,3}=+[ \t]*$/;
const TABLE_SEP_RE = /^[ \t]*\|?[ \t]*:?-{3,}:?[ \t]*(?:\|[ \t]*:?-{3,}:?[ \t]*)*\|?[ \t]*$/;
const HEADING_RE = /^[ ]{0,3}#{1,6}(?:[ \t]+|$)/;
const QUOTE_RE = /^(?:[ ]{0,3}>[ ]?)+/;
const TASK_RE = /^([ \t]*)([-*+]|\d{1,9}[.)])[ \t]+\[[ xX]\][ \t]+/;
const BULLET_RE = /^([ \t]*)[*+][ \t]+/;

// 짧은 코드의 안쪽 글과 주소는 표시 걷기에서 빼 두었다가 마지막에 그대로 돌려놓는다
// (`__init__.py`나 주소 속 밑줄, 별표가 강조로 걷히지 않게). 자리 표시는 사용자 영역 문자 , 로 감싼 번호다
const SLOT_RE = /(\d+)/g;
const BARE_URL_RE = /\b(?:https?:\/\/|www\.)[^\s<>()[\]{}"'`]{1,2000}/g;

function inlinePlain(line) {
  const slots = [];
  const slot = (v) => `${slots.push(v) - 1}`;
  const restore = (t) => t.replace(SLOT_RE, (m, i) => {
    const v = slots[Number(i)];
    return typeof v === 'string' ? restore(v) : v.raw;
  });
  const s = line
    // 원래 글에 든 자리 표시 문자도 글자 그대로 지킨다
    .replace(/[]/g, (c) => slot({ raw: c }))
    // 짧은 코드: 같은 길이의 백틱 줄끼리 짝을 짓고(```계약금 20%```, ``a`b``) 안쪽 글자는 그대로 둔다
    .replace(/(`{1,10})(?!`)([^\n]{1,500}?)(?<!`)\1(?!`)/g, (m, f, c) => slot(/^ .*[^ ].* $/.test(c) ? c.slice(1, -1) : c))
    // 그림: 대체 글만
    .replace(/!\[([^\]\n]{0,500})\]\(([^)\s]{1,2000})(?:[ \t]+"[^"\n]{0,200}")?\)/g, '$1')
    // 링크: 글 (주소). 글이 주소와 같으면 주소만
    .replace(/\[([^\]\n]{1,500})\]\(([^)\s]{1,2000})(?:[ \t]+"[^"\n]{0,200}")?\)/g, (m, t, u) => (t === u ? slot(u) : `${t} (${slot(u)})`))
    // 꺾쇠 자동 링크
    .replace(/<((?:https?:\/\/|mailto:)[^>\s]{1,2000})>/g, (m, u) => slot(u))
    // 맨 주소
    .replace(BARE_URL_RE, (u) => slot(u))
    // 굵게, 지움줄: 숫자나 영문에 바로 붙은 기호(2**3 = 8, 2**4)는 강조로 보지 않는다. 한국어 조사 앞(**계약금**와)은 강조다
    .replace(/(^|[^0-9A-Za-z*\\])\*\*(?=\S)([^\n]{0,500}?\S)\*\*(?![0-9A-Za-z*])/g, '$1$2')
    .replace(/(^|[^\p{L}\p{N}_\\])__(?=\S)([^\n]{0,500}?\S)__(?![\p{L}\p{N}_])/gu, '$1$2')
    .replace(/(^|[^0-9A-Za-z~\\])~~(?=\S)([^\n]{0,500}?\S)~~(?![0-9A-Za-z~])/g, '$1$2')
    // 기울임: 글자, 숫자 바로 옆의 별표, 밑줄(5*3, file_name)은 그대로 둔다
    .replace(/(^|[^\p{L}\p{N}*\\])\*(?=\S)([^*\n]{0,500}?\S)\*(?![\p{L}\p{N}*])/gu, '$1$2')
    .replace(/(^|[^\p{L}\p{N}_\\])_(?=\S)([^_\n]{0,500}?\S)_(?![\p{L}\p{N}_])/gu, '$1$2')
    // 백슬래시 탈출 문자
    .replace(/\\([\\`*_{}[\]()#+\-.!|>~])/g, '$1');
  return slots.length ? restore(s) : s;
}

/**
 * 마크다운 글을 순수 텍스트로. 마크다운 표시가 없는 글은 그대로 나온다.
 * @param {string} md
 */
export function toPlainText(md) {
  const lines = String(md ?? '').replace(/\r\n?/g, '\n').split('\n');
  const out = [];
  let fence = null;
  for (const line of lines) {
    const f = FENCE_RE.exec(line);
    if (fence) {
      // 같은 문자로 같은 길이 이상인 줄만 펜스를 닫는다. 펜스 안 글은 손대지 않는다
      if (f && f[1][0] === fence[0] && f[1].length >= fence.length && line.trim() === f[1]) { fence = null; continue; }
      out.push(line);
      continue;
    }
    if (f) { fence = f[1]; continue; }
    if (RULE_RE.test(line)) continue;
    if (SETEXT_H1_RE.test(line) && out.length && out[out.length - 1].trim()) continue;
    if (line.includes('|') && line.includes('-') && TABLE_SEP_RE.test(line)) continue;
    let s = line;
    if (HEADING_RE.test(s)) s = s.replace(HEADING_RE, '').replace(/[ \t]+#+[ \t]*$/, '');
    s = s.replace(QUOTE_RE, '');
    s = s.replace(TASK_RE, '$1$2 ');
    s = s.replace(BULLET_RE, '$1- ');
    if (/^[ \t]*\|.*\|[ \t]*$/.test(s)) {
      s = s.trim().slice(1, -1).split('|').map((c) => c.trim()).join('  ');
    }
    out.push(inlinePlain(s));
  }
  // 가로줄과 표 구분 줄을 걷어 낸 자리에 빈 줄이 셋 이상 겹치면 하나로 줄인다
  return out.join('\n').replace(/\n{3,}/g, '\n\n');
}

/** 고른 형식에 맞춘 복사 글 */
export function formatForCopy(text, format = DEFAULT_COPY_FORMAT) {
  return format === 'markdown' ? String(text ?? '') : toPlainText(text);
}
