// SYNK Proof 문장 세그먼트 분할
// - 원문을 [{ sid, text, sep }] 배열로 나눈다. text는 문장, sep는 그 뒤 빈칸과 줄바꿈이다.
// - joinSegments(splitSegments(x)) === x (정규화한 줄바꿈 기준). 모든 대조(slop, fact-lock, 2차 어댑터)는 이 sid로 1:1 묶인다.
// - 소수점(3.5), 날짜(2026.12.09)는 문장 끝이 아니다: 마침표 뒤에 빈칸이나 글 끝이 와야 끊는다.
// - 빈칸을 둔 날짜(2026. 1. 15.), 줄 머리 번호(1. 개요), 영문 약어(e.g., i.e., etc., vs., Mr., Dr.) 뒤 빈칸에서도 끊지 않는다.
// - 문장 끝 찾기는 글자를 한 번만 훑는 선형 스캔이다(연속 구두점에도 되짚기 없음). 앞뒤 확인은 길이를 자른 조각에만 한다.

export const MAX_DRAFT_CHARS = 20000;

/** 줄바꿈을 \n 하나로 맞추고 제어 문자(탭, 줄바꿈 제외)를 걷는다. */
export function normalizeDraft(text) {
  return String(text ?? '')
    .replace(/\r\n?/g, '\n')
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '')
    .slice(0, MAX_DRAFT_CHARS);
}

const TERMINATORS = '.!?。…';
const CLOSERS = '"\'”’」』)]';
const ABBR_BEFORE = /(?:^|[\s(])(?:e\.g|i\.e|etc|vs|mr|mrs|ms|dr|prof|jr|sr|cf|fig|no)$/i;
const DATE_BEFORE = /(?:^|[^\d])\d{4}\.(?:[ \t]?\d{1,2}\.){0,2}$/;
const DATE_AFTER = /^[ \t]?\d{1,2}\./;
const LINE_NUMBER = /^[ \t]*\d{1,3}\.$/;

/** 마침표 하나로 끝난 자리가 문장 끝이 아닌 예외(날짜, 줄 머리 번호, 약어)인지 본다 */
function isFalseStop(line, dotIndex) {
  const before = line.slice(Math.max(0, dotIndex - 24), dotIndex + 1);
  const head = line.slice(0, dotIndex + 1);
  if (head.length <= 6 && LINE_NUMBER.test(head)) return true;
  if (DATE_BEFORE.test(before)) {
    // 2026. 처럼 연도만 있으면 뒤에 월. 이 이어질 때만 날짜다. 월, 일까지 온 날짜는 그 뒤에서도 끊지 않는다
    if (/\d{4}\.$/.test(before)) return DATE_AFTER.test(line.slice(dotIndex + 1, dotIndex + 6));
    return true;
  }
  return ABBR_BEFORE.test(line.slice(Math.max(0, dotIndex - 8), dotIndex));
}

/** 한 줄 안의 문장 끝 위치(끝 글자 다음 위치) 목록. 선형 스캔 */
function sentenceEnds(line) {
  const ends = [];
  let i = 0;
  while (i < line.length) {
    if (!TERMINATORS.includes(line[i])) { i++; continue; }
    const runStart = i;
    while (i < line.length && TERMINATORS.includes(line[i])) i++;
    const runEnd = i;
    while (i < line.length && CLOSERS.includes(line[i])) i++;
    const next = line[i];
    if (next !== undefined && !/\s/.test(next)) continue;
    if (runEnd - runStart === 1 && line[runStart] === '.' && isFalseStop(line, runStart)) continue;
    ends.push(i);
  }
  return ends;
}

/**
 * @param {string} text
 * @returns {{ sid: string, text: string, sep: string }[]}
 */
export function splitSegments(text) {
  const src = normalizeDraft(text);
  const out = [];
  let lead = '';
  // 맨 앞 빈칸은 첫 세그먼트의 lead로 따로 둔다(복원 시 그대로 붙인다)
  const m = /^\s+/.exec(src);
  let pos = 0;
  if (m) { lead = m[0]; pos = m[0].length; }
  const pieces = [];
  // 줄 단위로 먼저 끊고, 줄 안에서 문장 끝으로 끊는다
  while (pos < src.length) {
    const nl = src.indexOf('\n', pos);
    const lineEnd = nl === -1 ? src.length : nl;
    const line = src.slice(pos, lineEnd);
    let cur = 0;
    for (const end of sentenceEnds(line)) {
      pieces.push(line.slice(cur, end));
      cur = end;
    }
    if (cur < line.length) pieces.push(line.slice(cur));
    if (nl !== -1) pieces.push('\n');
    pos = nl === -1 ? src.length : nl + 1;
  }
  // 조각을 문장(text)과 뒤 빈칸(sep)으로 묶는다
  for (const piece of pieces) {
    const body = piece.replace(/^\s+/, '');
    const front = piece.slice(0, piece.length - body.length);
    if (front) {
      if (out.length) out[out.length - 1].sep += front;
      else lead += front;
    }
    if (!body) continue;
    const trimmed = body.replace(/\s+$/, '');
    const back = body.slice(trimmed.length);
    out.push({ sid: `s${out.length + 1}`, text: trimmed, sep: back });
  }
  if (out.length) out[0].lead = lead;
  return out;
}

/** 세그먼트 배열을 다시 하나의 글로 잇는다. replacements는 { [sid]: text } */
export function joinSegments(segments, replacements = {}) {
  let s = '';
  for (const seg of segments || []) {
    if (seg.lead) s += seg.lead;
    const has = Object.prototype.hasOwnProperty.call(replacements, seg.sid);
    const rep = has ? replacements[seg.sid] : seg.text;
    // 문장을 통째로 지운 제안이면 뒤 빈칸도 함께 걷는다
    if (has && rep === '') continue;
    s += rep + (seg.sep || '');
  }
  return s;
}

/** 외부 어댑터로 보내는 꼴: { sid, text }만 남긴다 */
export function wireSegments(segments) {
  return (segments || []).map((s) => ({ sid: s.sid, text: s.text }));
}
