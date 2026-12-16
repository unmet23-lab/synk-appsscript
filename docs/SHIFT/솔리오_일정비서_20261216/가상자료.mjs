// 일정 비서 실험에만 사용하는 합성 입력. 실제 로그인 정보와 파일은 읽지 않는다.
import ledger from '../../../desktop/src/estimate-shop-ledger.cjs';
import math from '../../../desktop/src/estimate-shop-math.cjs';
import shop from '../../../desktop/src/estimate-shop-work.cjs';
import chief from '../../../desktop/src/solio-chief-mail.cjs';

export const meeting = Object.freeze({
  said: '다음 주 금요일 오후 세 시에 다온상점 미팅 잡아 줘',
  confidence: 0.97, backgroundNoise: false, spokenAt: '2027-01-13T09:00:00+09:00', zone: 'Asia/Seoul',
  minutes: 60, before: 30, after: 30, preferred: 'morning', morning: '10:00', afternoon: '16:30',
  open: '09:00', close: '18:00', pause: ['12:00', '13:00'],
  busy: [{start: '14:00', end: '16:00', title: '개인용 시료 781', place: '비공개 장소 329'}]
});

export const project = Object.freeze({
  client: '다온상점', product: '신제품 소개 영상', format: '15초 세로 영상',
  count: 2, unit: 180000, revisions: 1, photoApproved: false
});

export function shopCase(received = null) {
  const spec = {day: '2027-01-22', time: '15:30', count: 1, minutes: 90,
    flavor: '딸기', size: '1호', lettering: false};
  const catalog = [{flavor: spec.flavor, size: spec.size, base: 42000, free: 0, per: 0,
    extras: [], recipe: [{name: '딸기', unit: 'g', amount: 100}]}];
  const estimate = math.quote(catalog, {flavor: spec.flavor, size: spec.size,
    count: 1, letters: 0, extras: []});
  const at = spec.day + ' 08:00';
  const data = {
    orders: [{...spec, number: 1, done: false}], changes: [], cancelled: [], costs: [],
    quotes: [{number: 1, seq: 1, at, voidAt: null, spec, estimate}],
    cash: received === null ? [] : [{number: 1, received, at}]
  };
  return shop.report({...data, ...ledger.report(data), catalog, today: spec.day, now: '08:00'});
}

// 치프가 정한 ‘오늘’ 우선순위와 완료, 중복 제거 동작을 그대로 사용한다.
export function mailCase() {
  const at = new Date(2027, 0, 22, 8);
  const followups = [
    {id: 'later', remaining: 2}, {id: 'closed', done: true, remaining: 0},
    {id: 'today', remaining: 0}, {id: 'today', remaining: 0},
    {id: 'snoozed', remaining: 3, planning: {wake: '2027-01-24'}}
  ];
  return chief.agenda(followups, at);
}
