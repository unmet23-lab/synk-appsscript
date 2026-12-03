'use strict';
// parity.cjs 전용 미리 읽기(node -r): Rust 판의 시험용 시계(SYNK_FIELD_CARDS_NOW_MS · SYNK_FIELD_CARDS_TODAY)를
// tools/현장주입.js 원본에도 똑같이 꽂는다. 원본 코드는 건드리지 않고 Date만 바꾼다.
//   Date.now()        → NOW_MS (훅처리의 「지금」)
//   new Date()(인자 없음) → TODAY의 KST 자정(없으면 NOW_MS) — 오늘문자열()의 기준일
const NOW = process.env.SYNK_FIELD_CARDS_NOW_MS;
if (NOW) {
  const Real = Date;
  const now = Number(NOW);
  const today = process.env.SYNK_FIELD_CARDS_TODAY;
  const noArg = today && /^\d{4}-\d{2}-\d{2}$/.test(today) ? Real.parse(`${today}T00:00:00Z`) - 9 * 3600 * 1000 + 1 : now;
  class FakeDate extends Real {
    constructor(...a) {
      if (a.length) super(...a);
      else super(noArg);
    }
    static now() { return now; }
  }
  globalThis.Date = FakeDate;
}
