// 투그릭 표시(대조표 다.5, 12-05): 몽골은행 공식 환율로 셈한 대략의 금액을 원화 옆에 두고, 환율이 오래되면 감춘다.
// 과정의 금액은 자료 회차가 바꿀 수 있어서, 기대값은 자료에서 셈해 견준다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { PROGRAMS, RULES, MNT_RATE, MNT_STALE_DAYS, MNT_PER_WON_RANGE, mntRateAt, wonToMnt, programsFor, programById, rulesAt } from './study-data.mjs';
import { matchProgram, programCost } from './match.mjs';
import { createProfile, setField } from './study-profile.mjs';
import { renderUnivDetail, renderUnivCompare } from './study-ui.mjs';

const textOf = (html) => html.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ');
const REAL = programsFor(PROGRAMS, true);
const RATE = { ...MNT_RATE, perWon: 2.73, rateDate: '2026-12-05' };
const at = (d) => new Date(`${d}T12:00:00+09:00`);
const NOW = at('2026-12-05');
const profile = { ...setField(createProfile(), 'topik', 0), compare: ['wku-lang', 'jbnu-lang'] };
const view = (extra = {}) => ({ lang: 'ko', profile, programs: REAL, now: NOW, mntRate: RATE, programId: 'wku-lang', ...extra });
// 화면과 같은 반올림: 투그릭은 만 단위
const man = (won) => Math.round(Math.round(won * RATE.perWon) / 10000);
const ko = (won) => `약 ${man(won).toLocaleString('ko-KR')}만 투그릭`;
const en = (won) => `≈ ₮${(man(won) * 10000).toLocaleString('en-US')}`;
// 화면의 원화 글과 같은 꼴: 733만 원, 637만 9,000원
const won = (n) => (n < 10000 ? `${n.toLocaleString('ko-KR')}원` : n % 10000 === 0 ? `${(n / 10000).toLocaleString('ko-KR')}만 원` : `${Math.floor(n / 10000).toLocaleString('ko-KR')}만 ${(n % 10000).toLocaleString('ko-KR')}원`);
const costOf = (id) => programCost(profile, programById(REAL, id)).total;
const needOf = (id) => matchProgram(profile, programById(REAL, id), rulesAt(RULES, NOW)).items.find((i) => i.key === 'finance').need;

test('환율 자료: 몽골은행 공식 환율 쪽이 출처이고, 값은 받아들이는 범위 안이며 그날 쓸 수 있다', () => {
  assert.equal(MNT_RATE.source.url, 'https://www.mongolbank.mn/en/currency-rates');
  assert.deepEqual([...MNT_PER_WON_RANGE], [1, 6]);
  assert.ok(MNT_RATE.perWon >= MNT_PER_WON_RANGE[0] && MNT_RATE.perWon <= MNT_PER_WON_RANGE[1]);
  assert.ok(mntRateAt(MNT_RATE, at(MNT_RATE.rateDate)));
});

test('환율 신선도: 한국 날짜로 14일까지만 쓰고, 꼴이 틀리거나 이틀 넘게 앞선 날이면 쓰지 않는다', () => {
  assert.equal(MNT_STALE_DAYS, 14);
  assert.ok(mntRateAt(RATE, at('2026-12-19')));
  assert.equal(mntRateAt(RATE, at('2026-12-20')), null);
  assert.ok(mntRateAt(RATE, at('2026-12-04')), '하루 앞선 날(다음 날 환율)은 쓴다');
  assert.equal(mntRateAt(RATE, at('2026-12-03')), null);
  // 몽골(UTC+8) 기기의 밤 11시 반도 한국 날짜로는 다음 날이다
  assert.equal(mntRateAt(RATE, new Date('2026-12-19T23:30:00+08:00')), null);
  for (const bad of [{ ...RATE, perWon: 0.5 }, { ...RATE, perWon: 7 }, { ...RATE, perWon: '2.73' }, { ...RATE, rateDate: '2026-13-01' }, { ...RATE, source: null }, null]) {
    assert.equal(mntRateAt(bad, NOW), null, JSON.stringify(bad));
  }
  assert.equal(wonToMnt(4400000, RATE), 12012000);
  assert.equal(wonToMnt(4400000, null), null);
});

test('상세: 한 해 비용과 잔고 증명 옆에 대략의 투그릭, 아래에 환율의 날 · 값 · 출처 한 줄', () => {
  const total = costOf('wku-lang'), need = needOf('wku-lang');
  assert.ok(total > 0 && need > 0);
  const k = textOf(renderUnivDetail(view()));
  assert.ok(k.includes(`${won(total)} ${ko(total)}`), '합계 바로 밑');
  assert.ok(k.includes(`은행 잔고 ${won(need)} ${ko(need)}`), '재정 칸의 필요한 것(원화 아래 작은 줄)');
  assert.match(k, /투그릭은 몽골은행 공식 환율\(12월 5일, 1원에 2\.73투그릭\)로 셈한 대략의 금액이에요\. 환율은 날마다 바뀌니, 잔고를 준비할 때는 은행에 그날 금액을 물어보세요\./);
  const e = textOf(renderUnivDetail(view({ lang: 'en' })));
  assert.ok(e.includes(`₩${total.toLocaleString('en-US')} ${en(total)}`));
  assert.ok(e.includes(`Bank balance of ₩${need.toLocaleString('en-US')} ${en(need)}`));
  assert.match(e, /Bank of Mongolia official rate \(Dec 5, ₮2\.73 per won\)/);
  assert.match(renderUnivDetail(view()), /<a href="https:\/\/www\.mongolbank\.mn\/en\/currency-rates" target="_blank" rel="noopener noreferrer">몽골은행 공식 환율<span class="sr-only"> \(새 탭에서 열림\)<\/span><\/a>/);
  // 두 자리로 적는다(몽골은행 표와 같은 꼴)
  assert.match(textOf(renderUnivDetail(view({ mntRate: { ...RATE, perWon: 2.7 } }))), /1원에 2\.70투그릭/);
});

test('나란히 보기: 합계 줄과 잔고 증명 줄의 칸마다 투그릭, 표 아래에 같은 한 줄', () => {
  const c = textOf(renderUnivCompare(view()));
  for (const id of profile.compare) {
    assert.ok(c.includes(`${won(costOf(id))} ${ko(costOf(id))}`), `${id} 합계`);
    assert.ok(c.includes(`${won(needOf(id))} ${ko(needOf(id))}`), `${id} 잔고 증명`);
  }
  assert.match(c, /투그릭은 몽골은행 공식 환율\(12월 5일, 1원에 2\.73투그릭\)/);
});

test('환율이 오래됐거나 없으면 투그릭과 그 한 줄을 모두 감춘다', () => {
  for (const v of [view({ now: at('2026-12-20') }), view({ mntRate: null }), view({ lang: 'en', now: at('2026-12-20') })]) {
    for (const html of [renderUnivDetail(v), renderUnivCompare(v)]) {
      assert.doesNotMatch(html, /투그릭|₮|Tugrik|mongolbank/);
    }
  }
});
