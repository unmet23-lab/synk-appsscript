// 쓰기: 25칸 원고지 배치와 칸 세기, 기존 쓰기 점검 모듈 잇기. 화면 · 문항 검사 · 시험이 같은 함수를 쓴다(DOM을 만지지 않는다).
// 분량은 원고지 칸 하나로 센다(설계 4절): 글이 끝나는 칸 번호 = (끝 줄 번호 × 25) + 끝 칸 + 1.
// 원고지 규칙은 국립국제교육원 「원고지 사용법」(2024)과 그 예시를 따른다 — 문단 첫 칸 비움, 띄어쓰기 한 칸, 숫자는 두 자 한 칸,
// 마침표 · 쉼표 · 쌍점 뒤는 비우지 않고 이어 씀, 줄 첫머리에 올 빈칸은 쓰지 않음, 줄 첫머리에 올 부호(쌍점 포함)는 윗줄 끝 칸에 함께 씀, 줄표는 두 칸.
// 영문 소문자 두 자 한 칸은 안내에 없어 널리 가르치는 규칙을 쓴다.
// 점검(종결형 · 제목 · 개조식 · 베끼기 · 구어 · 맞춤법)은 기존 모듈 그대로이고 「확인해 보세요」로만 돌려준다.
// 빌드는 아래 import를 dist 안의 사본 경로(./vendor/world-writing-check.mjs)로 바꿔 싣는다(build.mjs).
import { checkWriting, writingLength } from '../../synk-world-app/world-writing-check.mjs';

export const COLS = 25;
export const MARK_EVERY = 50;
const CLOSING = /^[.,:?!…'"”’」』〉》)\]}]$/u;
// 곧은 따옴표(' ")는 여는 것과 닫는 것이 같은 글자다. 글 처음이나 빈칸 · 여는 괄호 뒤에 오면 여는 부호로 본다.
const OPENS_AFTER = /[\s(\[{「『〈《“‘]/u;

function unitsOf(text) {
  const out = [], chars = [...text];
  for (let i = 0; i < chars.length; i++) {
    const ch = chars[i];
    if (/\s/u.test(ch)) {
      while (i + 1 < chars.length && /\s/u.test(chars[i + 1])) i++;
      out.push({ kind: 'space', text: '' });
      continue;
    }
    const run = /[0-9]/.test(ch) ? /[0-9]/ : /[a-z]/.test(ch) ? /[a-z]/ : null;
    if (run) {
      let j = i;
      while (j < chars.length && run.test(chars[j])) j++;
      const piece = chars.slice(i, j).join('');
      for (let k = 0; k < piece.length; k += 2) out.push({ kind: 'char', text: piece.slice(k, k + 2) });
      i = j - 1;
      continue;
    }
    // 줄표는 두 칸에 걸쳐 긋는다.
    if (ch === '―' || ch === '—') { out.push({ kind: 'dash', text: ch }); continue; }
    const opening = (ch === '"' || ch === "'") && (i === 0 || OPENS_AFTER.test(chars[i - 1]));
    out.push({ kind: !opening && CLOSING.test(ch) ? 'closing' : 'char', text: ch });
  }
  return out;
}

// 글 → 원고지 칸. cells는 [{ row, col, text, kind: 'indent'|'char'|'space'|'closing'|'dash'|'dash-end', hang? }].
// 줄표 하나는 줄표 글자를 둔 dash 칸과 빈 dash-end 칸, 두 칸을 차지한다(화면은 두 칸에 걸쳐 한 줄로 긋는다).
export function manuscript(text, { cols = COLS } = {}) {
  const value = String(text ?? '').replace(/\r\n?/g, '\n').normalize('NFC');
  const cells = [];
  let row = -1, col = cols;
  const put = (piece, kind) => {
    if (col >= cols) { row += 1; col = 0; }
    cells.push({ row, col, text: piece, kind });
    col += 1;
  };
  for (const paragraph of value.split('\n')) {
    const body = paragraph.trim();
    if (!body) continue;
    row += 1; col = 0;
    put('', 'indent');
    for (const unit of unitsOf(body)) {
      if (unit.kind === 'space') { if (col < cols && !/[.,:]$/u.test(cells.at(-1).text)) put('', 'space'); continue; }
      if (unit.kind === 'dash') {
        if (col === cols - 1) { row += 1; col = 0; } // 두 칸을 한 줄에 둔다. 한 칸만 남았으면 다음 줄에서 긋는다
        put(unit.text, 'dash'); put('', 'dash-end');
        continue;
      }
      if (unit.kind === 'closing' && col >= cols && cells.length) {
        const last = cells[cells.length - 1];
        last.text += unit.text; last.hang = true;
        continue;
      }
      put(unit.text, unit.kind);
    }
  }
  const last = cells.at(-1);
  return { cols, rows: row + 1, cells, used: last ? last.row * cols + last.col + 1 : 0 };
}

export const cellsOf = text => manuscript(text).used;
export { writingLength };

// 원고지에 보일 줄 수: 과제 분량(max)을 다 담는 줄 수와 지금 글이 쓴 줄 수 가운데 큰 것.
export const sheetRows = (used, max, cols = COLS) => Math.max(Math.ceil(max / cols), Math.ceil(used / cols));
// 50칸마다 오른쪽 눈금: 그 칸이 끝나는 줄(0부터)과 칸 수.
export const marks = (rows, cols = COLS, every = MARK_EVERY) => {
  const out = [];
  for (let n = every; n <= rows * cols; n += every) out.push({ row: Math.ceil(n / cols) - 1, value: n });
  return out;
};

// 기존 점검 모듈의 결과에서 분량(글자 수 기준)만 원고지 칸 기준으로 바꾼다. 나머지는 그대로 「확인해 보세요」.
export function checkMockWriting(item, answer) {
  const result = checkWriting(item, answer);
  if (item.type <= 52) return result;
  const used = cellsOf(answer), items = result.items.filter(entry => entry.id !== 'short' && entry.id !== 'long');
  if (String(answer ?? '').trim()) {
    if (used < item.min) items.unshift({ id: 'short', level: used < item.min / 2 ? 'check' : 'note', length: used, min: item.min, far: used < item.min / 2 });
    if (used > item.max) items.unshift({ id: 'long', level: 'check', length: used, max: item.max });
  }
  return { ...result, cells: used, items };
}
