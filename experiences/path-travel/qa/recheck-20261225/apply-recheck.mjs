// 2026-12-25 공식 안내 재확인 반영기. 11-30 판(공개본과 같은 바이트, 커밋 5a612a3f53)의
// real-places.mjs · real-course-data.mjs · places-v2.mjs를 읽어 바뀐 값만 고친다.
// 근거와 바뀐 점은 같은 폴더 README.md에 있다. 한 번만 돌리는 기록용 도구다.
// 쓰기: node apply-recheck.mjs --write / 미리 보기: node apply-recheck.mjs <출력 폴더>
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const repo = path.resolve(root, '../..');
const BASE = '5a612a3f53';
const read = file => execFileSync('git', ['show', `${BASE}:experiences/path-travel/${file}`], { cwd: repo, encoding: 'utf8', maxBuffer: 64 << 20 });
const T = '2026-12-25', U = '2027-01-24', OLD_T = '2026-11-30', OLD_U = '2026-12-30';
const NEW_YEAR = '2027-01-01';
const DAY = 86400000;
const days = (from, through) => {
  const out = [];
  for (let t = Date.parse(from + 'T00:00:00Z'); t <= Date.parse(through + 'T00:00:00Z'); t += DAY) out.push(new Date(t).toISOString().slice(0, 10));
  return out;
};
const weekday = date => new Date(date + 'T00:00:00Z').getUTCDay();
const slot = (open, close, lastEntry) => (lastEntry ? { open, close, lastEntry } : { open, close });

const URL_ = {
  craftVisit: 'https://craftmuseum.seoul.go.kr/preview/visit',
  craftTourOld: 'https://korean.visitseoul.net/palace/%EC%84%9C%EC%9A%B8%EA%B3%B5%EC%98%88%EB%B0%95%EB%AC%BC%EA%B4%80/KOP038092',
  craftTourNew: 'https://korean.visitseoul.net/attractions/%EC%84%9C%EC%9A%B8%EA%B3%B5%EC%98%88%EB%B0%95%EB%AC%BC%EA%B4%80/KOP038092',
  jogyesaOld: 'https://korean.visitseoul.net/attractions1/%EC%A1%B0%EA%B3%84%EC%82%AC/KOP002586',
  jogyesaNew: 'https://korean.visitseoul.net/attractions/%EC%A1%B0%EA%B3%84%EC%82%AC/KOP002586',
  royalHours: 'https://royal.khs.go.kr/ROYAL/contents/R702000000.do?schGroupCode=gbg',
  gbgNovember: 'https://royal.khs.go.kr/ROYAL/contents/R403000000.do?id=20260930144202825885&schM=view',
  cggWednesday: 'https://royal.khs.go.kr/ROYAL/contents/R403000000.do?id=20261007095901706396&schM=view',
  cggGreenhouse: 'https://royal.khs.go.kr/ROYAL/contents/R403000000.do?id=20261130132808983310&schM=view',
  folkVisit: 'https://nfm.go.kr/home/subIndex/1239.do',
  mmcaSeoul: 'https://www.mmca.go.kr/visitingInfo/seoulInfo.do',
  historyVisit: 'https://museum.seoul.go.kr/www/guide/vis/infomation.jsp?sso=ok',
  gyeonghuigung: 'https://museum.seoul.go.kr/www/intro/annexIntro/annex_20/annex_20_01.jsp?sso=ok',
  modernHistory: 'https://www.much.go.kr/MUCH/contents/M01020100000.do',
  koongVisit: 'https://www.koong.co.kr/2020/storeinfo/headoffice.php',
  calendar2027: 'https://www.korea.kr/briefing/pressReleaseView.do?newsId=156768474',
  balwooFall: 'http://balwoo.or.kr/responsible_foodmenu_fall.php',
  balwooWinter: 'http://balwoo.or.kr/responsible_foodmenu_winter.php',
};
// 1월 1일에 쉰다고 공식 안내에 적힌 곳. 공휴일을 평소처럼 여는 곳으로 세지 않게 날짜로 닫는다.
const closedNewYear = (sourceUrl, note = '1월 1일 휴관') => ({ [NEW_YEAR]: { closed: true, scope: 'full', note, sourceUrl } });

// 확인일 글자만 옮긴다(설명 속 「2026-11-07 재확인 때 …」 같은 경과 기록은 그대로 둔다).
const restamp = text => text.replace(/((?:verifiedAt|checkedAt)["']?\s*[:=]\s*["'])2026-11-30/gi, `$1${T}`);
const times = (text, from, to, want) => {
  const n = text.split(from).length - 1;
  if (n !== want) throw new Error(`바꿀 글이 ${n}번 나온다(기대 ${want}): ${from.slice(0, 60)}`);
  return text.replaceAll(from, to);
};
const once = (text, from, to) => times(text, from, to, 1);
// 파일 안의 JSON 덩어리 하나를 꺼내 고치고 같은 꼴(2칸 들여쓰기)로 되돌린다.
const editJson = (text, start, end, edit) => {
  const a = text.indexOf(start); if (a < 0) throw new Error('시작 없음 ' + start);
  const from = a + start.length, to = text.indexOf(end, from); if (to < 0) throw new Error('끝 없음 ' + end);
  const stop = to + end.length, body = text.slice(from, stop);
  const value = JSON.parse(body);
  if (JSON.stringify(value, null, 2) !== body) throw new Error('JSON 왕복이 같지 않다 ' + start);
  return text.slice(0, from) + JSON.stringify(edit(value) ?? value, null, 2) + text.slice(stop);
};
const moveWindow = hours => {
  if (hours.validFrom === OLD_T) hours.validFrom = T;
  if (hours.validThrough === OLD_U) hours.validThrough = U;
};

// ── real-places.mjs ──
let real = restamp(read('real-places.mjs'));
real = editJson(real, 'export const REAL_META = Object.freeze(', '\n}', meta => { meta.checkedAt = T; });
real = editJson(real, 'export const REAL_CONDITION_CALENDAR = Object.freeze(', '\n}', () => ({
  from: T,
  through: '2027-01-31',
  holidays: ['2026-12-25', NEW_YEAR],
  sourceUrl: URL_.calendar2027,
  verifiedAt: T,
  note: '우주항공청 2027년 월력요항(2026.6.29 발표)과 2026년 월력요항. 일요일은 주간시간표로 처리하며 이 배열에는 별도 공휴일만 수록. 이 기간에는 2026년 12월 25일 기독탄신일과 2027년 1월 1일만 있어요.',
}));
real = editJson(real, 'export const REAL_PLACES = Object.freeze(', '\n]', places => places.map(place => {
  const hours = place.conditions.hours, price = place.conditions.price;
  moveWindow(hours);
  switch (place.id) {
    case 'gaeseong-mandu-koong': hours.exceptions = closedNewYear(URL_.koongVisit, '신정 당일 휴무'); break;
    case 'balwoo-gongyang': hours.exceptions = closedNewYear(hours.sourceUrl, '1월 1일 휴무'); break;
    case 'kyungin-traditional-teahouse': hours.exceptions = closedNewYear(hours.sourceUrl, '신정 휴무'); break;
    case 'seoul-museum-craft-art': {
      place.openingNote = '전시실 기본 10:00~18:00, 입장마감은 종료 30분 전. 2027년 1월부터 전시1동은 화·수·금·토·일 21:00까지 열고 전시2·3동과 교육동은 18:00에 닫아요. 월요일·1월 1일 휴관(공휴일인 월요일은 일반 전시 운영, 어린이박물관은 모든 월요일 휴관).';
      hours.exceptions = closedNewYear(URL_.craftVisit);
      hours.partialExtensions = [{
        from: '2027-01-02', through: U, weekdays: [0, 2, 3, 5, 6], slots: [slot('17:30', '21:00', '20:30')],
        note: '17:30 이후 전시2·3동 입장은 마감되지만 전시1동은 21:00까지 연장 운영해요. 대상 공간과 입장 조건을 확인해 주세요.',
        sourceUrl: URL_.craftVisit,
      }];
      break;
    }
    case 'gyeongbokgung': {
      place.visitNote = '매월 마지막 수요일(2026.12.30, 2027.1.27)은 일반 관람 무료예요. 궁능유적본부의 매주 수요일 무료 관람에 경복궁은 아직 들어 있지 않아요. 특별·야간 행사, 한복·연령별 무료 조건은 별도 확인해 주세요.';
      hours.note = '11~2월 일반 주간 관람 시간.';
      break;
    }
    case 'changgyeonggung': {
      place.visitNote = '11~2월은 17:30부터 야간개방구역(홍화문·명정전·통명전·춘당지 권역)으로 이동해요. 2026.12.1~2027.2.28에는 야간에 대온실 내부를 열지 않고 낮(09:00~17:30)에만 볼 수 있어요. 별도 예약 행사와 일반 입장은 구분해 주세요.';
      hours.note = '주간표는 일반 주간 관람 기준 09:00~17:30. 11~2월은 17:30부터 야간개방구역만 관람할 수 있고 입장은 20:00까지';
      hours.partialExtensions = [
        { from: T, through: U, weekdays: [0, 2, 3, 4, 5, 6], slots: [slot('17:30', '21:00', '20:00')], note: '야간개방구역만 관람 가능' },
      ];
      price.exceptions = Object.fromEntries(days(T, U).filter(date => weekday(date) === 3)
        .map(date => [date, { kind: 'free', amount: 0, label: '매주 수요일 일반 관람', sourceUrl: URL_.cggWednesday }]));
      break;
    }
    case 'national-folk-museum': {
      place.visitNote = '상설전시관1은 2026.12.22 「세계의 민속」으로 새로 열었어요. 주말·공휴일은 옥외전시장 내부 관람 제한.';
      hours.scope = 'full';
      hours.note = '11~2월 동절기 시간(야간연장 없음). 본관 전시 관람 기준이며 주말·공휴일은 옥외전시장 내부를 볼 수 없음';
      hours.exceptions = closedNewYear(URL_.folkVisit);
      break;
    }
    default: break;
  }
  return place;
}));

// ── real-course-data.mjs ──
let course = restamp(read('real-course-data.mjs'));
const recheckNotes = {
  'seoul-museum-craft-art': '2027년 1월에 넓어진 전시1동 야간개관이 안내대로 도는지, 부분 휴관 공지와 대관전시·예약 프로그램의 별도 조건을 확인해요.',
  gyeongbokgung: '3월에 바뀌는 운영시간과 설 연휴 개방, 매월 마지막 수요일 무료와 매주 수요일 무료 확대 여부, 휴궁일을 함께 확인해요.',
  changgyeonggung: '매주 수요일 무료 관람, 3월에 바뀌는 야간개방구역 이동시간, 2.28까지인 대온실 야간 통제와 휴궁일을 함께 확인해요.',
  'national-folk-museum': '동절기 시간과 설 당일(2.7) 휴관, 새 부분 휴관 공지와 옥외전시장 내부 제한을 확인해요.',
};
course = editJson(course, 'export const REAL_COURSE_RECHECKS = Object.freeze(', '\n]', rows => rows.map(row => {
  row.reviewBy = U;
  if (row.placeId === 'gyeongbokgung') row.sourceUrls = row.sourceUrls.map(url => (url === URL_.gbgNovember ? URL_.royalHours : url)); // 10~11월 공지 대신 지금 관람시간 표
  if (row.placeId === 'changgyeonggung') row.sourceUrls.push(URL_.cggGreenhouse);
  if (recheckNotes[row.placeId]) row.note = recheckNotes[row.placeId];
  return row;
}));
// 민속박물관 상설전시관1 휴관은 12-22 재개관으로 끝나 걷고, 새로 시작하는 기간을 넣는다.
course = editJson(course, 'export const REAL_COURSE_PERIODS = Object.freeze(', '\n]', rows => [
  ...rows.filter(row => row.id !== 'folk-hall1-closure').map(row => {
    row.reviewOn = U;
    if (row.id === 'gyeongbokgung-winter-hours') {
      row.sourceUrl = URL_.royalHours;
      row.note = '11~2월 일반 관람은 09:00~17:00, 입장마감 16:00이에요.';
    }
    if (row.id === 'changgyeonggung-night-area') row.note = '11~2월은 17:30부터 야간 공개 구역으로 제한돼요.';
    return row;
  }),
  {
    id: 'craft-extended-evening', placeIds: ['seoul-museum-craft-art'], kind: 'partial-extension', startsOn: '2027-01-02', reviewOn: U,
    sourceUrl: URL_.craftVisit, verifiedAt: T,
    note: '2027년 1월부터 화·수·금·토·일 전시1동을 21:00까지 열어요. 전체 전시실 연장이 아니에요.',
  },
  {
    id: 'changgyeonggung-greenhouse-night', placeIds: ['changgyeonggung'], kind: 'partial-closure', from: '2026-12-01', through: '2027-02-28', reviewOn: U,
    sourceUrl: URL_.cggGreenhouse, verifiedAt: T,
    note: '야간에는 대온실 내부를 열지 않아요. 내부 주간 관람(09:00~17:30)은 그대로예요.',
  },
]);

// ── places-v2.mjs ──
let v2 = restamp(read('places-v2.mjs'));
// SOURCES는 좌표를 한 줄로 줄인 곳이 있어 JSON으로 다시 쓰지 않고 글만 바꾼다(checkedAt은 restamp가 옮김).
v2 = once(v2, URL_.craftTourOld, URL_.craftTourNew);
v2 = once(v2, URL_.jogyesaOld, URL_.jogyesaNew);
v2 = once(v2, '"월~일 09:00–19:30"', '"월~일 09:00–19:00"');
v2 = once(v2, `        "2026.9.15~11.30 화·수·금·토·일09:00~21:00, 입장20:30",
        "목요일09:00~18:00, 입장17:30",
`, `        "2026년 12월부터 화~일09:00~18:00, 입장17:30",
`);
v2 = editJson(v2, 'const EXTRA_PLACES = ', '\n]', rows => rows.map(place => {
  switch (place.id) {
    case 'fritz-wonseo':
      for (const list of Object.values(place.weekly)) for (const s of list) { if (s.close !== '19:30') throw new Error('프릳츠 시간이 다르다'); s.close = '19:00'; }
      place.openingNote = '월~일 09:00~19:00';
      break;
    case 'mmca-seoul':
      place.openingNote = '월·화·목·금·일 10:00~18:00, 수·토 10:00~21:00. 1월 1일·설·추석 휴관.';
      place.hours = { sourceUrl: URL_.mmcaSeoul, exceptions: closedNewYear(URL_.mmcaSeoul) };
      break;
    case 'seoul-history-museum':
      place.weekly = Object.fromEntries([0, 1, 2, 3, 4, 5, 6].map(day => [day, day === 1 ? [] : [slot('09:00', '18:00', '17:30')]]));
      place.openingNote = '화~일 09:00~18:00 · 입장마감 17:30(2026년 12월부터). 월요일·1월 1일 휴관, 공휴일인 월요일은 개관.';
      place.unknowns = place.unknowns.filter(text => text !== '12월 관람시간');
      place.hours = { sourceUrl: URL_.historyVisit, exceptions: closedNewYear(URL_.historyVisit) };
      break;
    case 'gyeonghuigung': place.hours = { ...place.hours, exceptions: closedNewYear(URL_.gyeonghuigung) }; break;
    case 'national-museum-contemporary-history': place.hours = { ...place.hours, exceptions: closedNewYear(URL_.modernHistory) }; break;
    default: break;
  }
  return place;
}));
v2 = once(v2, URL_.balwooFall, URL_.balwooWinter);
v2 = times(v2, "'가을 메뉴 · ", "'겨울 메뉴 · ", 4);
v2 = once(v2, '희식은 공식 가을 메뉴에 사전예약 조건이 있습니다.', '희식은 공식 겨울 메뉴에 사전예약 조건이 있습니다.');
v2 = once(v2, '공식 가을 메뉴는 선식 36,000원', '공식 겨울 메뉴는 선식 36,000원');
v2 = once(v2, '브랜드 공식 원서점 페이지는 월~일 09:00~19:30으로 안내합니다.', '브랜드 공식 원서점 페이지는 월~일 09:00~19:00으로 안내합니다.');
v2 = once(v2, '일반 전시는 10:00~18:00·입장 17:30 마감입니다. 가을 야간개관(2026.9.15~11.30)은 끝났고, 박물관은 2027년 1월부터 야간개관을 확대한다고 안내합니다.',
  '일반 전시는 10:00~18:00·입장 17:30 마감입니다. 2027년 1월부터 전시1동은 화·수·금·토·일 21:00까지(입장 20:30 마감) 열고, 전시2·3동과 교육동은 18:00에 닫습니다. 월요일과 1월 1일은 휴관이며 공휴일인 월요일은 일반 전시를 엽니다(어린이박물관은 모든 월요일 휴관).');
v2 = once(v2, '2026년9월15일~11월30일 야간 개방 확대는 끝났습니다. 박물관 관람 안내에 12월 관람시간이 아직 없어 방문 전 확인이 필요합니다. 입장은 폐관30분 전 마감, 월요일·1월1일 휴관이며 공휴일 월요일은 개관합니다.',
  '2026년 12월부터 화~일 09:00~18:00이며 입장은 17:30에 마감합니다. 월요일·1월1일 휴관이며 공휴일 월요일은 개관합니다.');

const outputs = { 'real-places.mjs': real, 'real-course-data.mjs': course, 'places-v2.mjs': v2 };
for (const [name, text] of Object.entries(outputs)) if (/verifiedAt["']?\s*[:=]\s*["']2026-11-30/i.test(text)) throw new Error('옛 확인일이 남았다 ' + name);
const outDir = process.argv.includes('--write') ? root : process.argv[2];
if (!outDir) throw new Error('--write 또는 출력 폴더를 준다');
for (const [name, text] of Object.entries(outputs)) fs.writeFileSync(path.join(outDir, name), text);
console.log('written to', outDir);
