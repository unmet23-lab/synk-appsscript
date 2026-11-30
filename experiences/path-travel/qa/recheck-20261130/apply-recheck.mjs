// 2026-11-30 공식 안내 재확인 반영기. 11-07 판(공개본과 같은 바이트, 커밋 fb04d44f22)의
// real-places.mjs · real-course-data.mjs · places-v2.mjs를 읽어 바뀐 값만 고친다.
// 근거와 바뀐 점은 같은 폴더 README.md에 있다. 한 번만 돌리는 기록용 도구다.
// 쓰기: node apply-recheck.mjs --write / 미리 보기: node apply-recheck.mjs <출력 폴더>
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const repo = path.resolve(root, '../..');
const BASE = 'fb04d44f22';
const read = file => execFileSync('git', ['show', `${BASE}:experiences/path-travel/${file}`], { cwd: repo, encoding: 'utf8', maxBuffer: 64 << 20 });
const T = '2026-11-30', U = '2026-12-30', OLD_T = '2026-11-07', OLD_U = '2026-12-07';
const DAY = 86400000;
const days = (from, through) => {
  const out = [];
  for (let t = Date.parse(from + 'T00:00:00Z'); t <= Date.parse(through + 'T00:00:00Z'); t += DAY) out.push(new Date(t).toISOString().slice(0, 10));
  return out;
};
const weekday = date => new Date(date + 'T00:00:00Z').getUTCDay();
const slot = (open, close, lastEntry) => (lastEntry ? { open, close, lastEntry } : { open, close });

const URL_ = {
  orakaiOld: 'https://insa.orakaihotels.com/kr/about/guest_info.asp?mCode=1',
  orakaiNew: 'https://insa.orakaihotels.com/kr/page/view.asp?page_code=guest%5Finfo',
  craftVisit: 'https://craftmuseum.seoul.go.kr/preview/visit',
  craftNight: 'https://craftmuseum.seoul.go.kr/introduce/news_view/NTT_0000000444',
  craftLobby: 'https://craftmuseum.seoul.go.kr/introduce/news_view/NTT_0000000452',
  unhNight: 'https://www.unhyeongung.or.kr/sub/notice_guide/notice.php?group=basic&code=B10&abmode=view&no=1974',
  royalFree: 'https://royal.khs.go.kr/ROYAL/contents/R403000000.do?id=20260930093346212667&schM=view',
  royalCulture: 'https://royal.khs.go.kr/ROYAL/contents/R403000000.do?id=20260528151556017843&schM=view',
  gbgWoldae: 'https://royal.khs.go.kr/ROYAL/contents/R403000000.do?id=20260830151817711582&schM=view',
  cggWednesday: 'https://royal.khs.go.kr/ROYAL/contents/R403000000.do?id=20261007095901706396&schM=view',
  cggNightPause: 'https://royal.khs.go.kr/ROYAL/contents/R403000000.do?id=20260902131858531105&schM=view',
  mmcaSeoul: 'https://www.mmca.go.kr/visitingInfo/seoulInfo.do',
};

// 확인일 글자만 옮긴다(설명 속 「2026-11-07 재확인 때 …」 같은 경과 기록은 그대로 둔다).
const restamp = text => text
  .replace(/((?:verifiedAt|checkedAt)["']?\s*[:=]\s*["'])2026-11-07/gi, `$1${T}`)
  .replaceAll(URL_.orakaiOld, URL_.orakaiNew);
const once = (text, from, to) => {
  const n = text.split(from).length - 1;
  if (n !== 1) throw new Error(`바꿀 글이 ${n}번 나온다: ${from.slice(0, 60)}`);
  return text.replace(from, to);
};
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
real = editJson(real, 'export const REAL_CONDITION_CALENDAR = Object.freeze(', '\n}', calendar => ({
  from: T,
  through: '2026-12-31',
  holidays: ['2026-12-25'],
  sourceUrl: calendar.sourceUrl,
  verifiedAt: T,
  note: '우주항공청 2026년 월력요항(한국천문연구원 게시). 일요일은 주간시간표로 처리하며 이 배열에는 별도 공휴일만 수록. 확인일 뒤 12월에는 25일 기독탄신일만 있어요.',
}));
real = editJson(real, 'export const REAL_PLACES = Object.freeze(', '\n]', places => places.map(place => {
  place.checkedAt = T; place.verifiedAt = T;
  const hours = place.conditions.hours, price = place.conditions.price;
  hours.verifiedAt = T; price.verifiedAt = T;
  moveWindow(hours);
  switch (place.id) {
    case 'seoul-museum-craft-art': {
      place.visitSourceUrl = URL_.craftVisit;
      place.openingNote = '전시실 기본 10:00~18:00, 입장마감은 종료 30분 전. 월요일·1월 1일 휴관(공휴일인 월요일은 일반 전시 운영, 어린이박물관은 모든 월요일 휴관). 2026.9.15~11.30 전시1동 야간 연장은 끝났고, 박물관은 2027년 1월부터 야간개관을 확대한다고 안내해요.';
      delete hours.partialExtensions;
      break;
    }
    case 'unhyeongung': {
      place.openingNote = '동절기(11~3월) 09:00~18:00(입장마감 17:30). 월요일 휴관, 공휴일인 월요일은 개장해요. 2026.9.1~11.29 야간 개방은 끝났어요.';
      delete hours.exceptions;
      hours.note = '운현궁 공식 동절기(11~3월) 시간. 야간 개방(9.1~11.29)은 끝났어요. 유료 행사·체험 제외';
      break;
    }
    case 'gyeongbokgung': {
      place.visitSourceUrl = URL_.royalCulture; // 지난 10~11월 운영 공지 대신 지금 안내(마지막 수요일 무료)의 근거 — 카본 B1
      place.visitNote = '매월 마지막 수요일(2026.12.30)은 일반 관람 무료예요. 궁능유적본부는 경복궁의 매주 수요일 무료 확대를 아직 예정으로만 안내해요. 특별·야간 행사, 한복·연령별 무료 조건은 별도 확인해 주세요.';
      hours.note = '11~12월 일반 주간 관람 시간.';
      price.exceptions = {
        '2026-12-30': { kind: 'free', amount: 0, label: '매월 마지막 수요일 일반 관람', sourceUrl: URL_.royalCulture },
      };
      break;
    }
    case 'changgyeonggung': {
      place.visitNote = '11~1월은 17:30부터 야간개방구역(홍화문·명정전·통명전·춘당지·대온실 권역)으로 이동해요. 12~1월에는 18:00부터 대온실 내부를 열지 않아요. 별도 예약 행사와 일반 입장은 구분해 주세요.';
      place.costNote = '일반 개인 대인 1,000원 · 내국인 만25~64세·외국인 만19~64세 기준 · 매주 수요일 무료';
      delete hours.exceptions;
      hours.partialExtensions = [
        { from: T, through: U, weekdays: [0, 2, 3, 4, 5, 6], slots: [slot('17:30', '21:00', '20:00')], note: '야간개방구역만 관람 가능' },
      ];
      price.exceptions = Object.fromEntries(days(T, U).filter(date => weekday(date) === 3)
        .map(date => [date, { kind: 'free', amount: 0, label: '매주 수요일 일반 관람', sourceUrl: URL_.cggWednesday }]));
      break;
    }
    default: break;
  }
  return place;
}));

// ── real-course-data.mjs ──
let course = restamp(read('real-course-data.mjs'));
course = editJson(course, 'export const REAL_COURSE_META = Object.freeze(', '\n}', meta => { meta.verifiedAt = T; });
course = editJson(course, 'export const REAL_COURSE_OFFERINGS = Object.freeze(', '\n}', rows => { for (const row of Object.values(rows)) row.verifiedAt = T; });
const recheckNotes = {
  'seoul-museum-craft-art': '2027년 1월 야간개관 확대 시간표, 부분 휴관 공지와 대관전시·예약 프로그램의 별도 조건을 확인해요.',
  unhyeongung: '동절기 운영과 공휴일 적용 여부, 새 야간 개방 공지가 있는지 확인해요.',
  gyeongbokgung: '1월 운영시간, 매월 마지막 수요일 무료와 매주 수요일 무료 확대 여부, 휴궁일을 함께 확인해요.',
  changgyeonggung: '매주 수요일 무료 관람, 야간개방구역 이동시간과 대온실 개방, 휴궁일을 함께 확인해요.',
};
const dropUrls = {
  'seoul-museum-craft-art': [URL_.craftNight, URL_.craftLobby],
  unhyeongung: [URL_.unhNight],
  gyeongbokgung: [URL_.royalFree, URL_.gbgWoldae],
  changgyeonggung: [URL_.royalFree, URL_.cggNightPause],
};
course = editJson(course, 'export const REAL_COURSE_RECHECKS = Object.freeze(', '\n]', rows => rows.map(row => {
  row.verifiedAt = T; row.reviewBy = U;
  if (dropUrls[row.placeId]) row.sourceUrls = row.sourceUrls.filter(url => !dropUrls[row.placeId].includes(url));
  if (recheckNotes[row.placeId]) row.note = recheckNotes[row.placeId];
  return row;
}));
// 확인일까지 끝난 기간은 걷어 낸다. 공예박물관 야간 연장은 마지막 날 11.30이 월요일 휴관이라 함께 걷는다.
const ended = new Set(['craft-extended-evening', 'unhyeongung-evening', 'royal-autumn-free', 'changgyeonggung-night-pause']);
course = editJson(course, 'export const REAL_COURSE_PERIODS = Object.freeze(', '\n]', rows => rows
  .filter(row => !ended.has(row.id) && (!row.through || row.through >= T))
  .map(row => {
    row.verifiedAt = T;
    if (row.reviewOn && row.reviewOn < T) row.reviewOn = U;
    if (row.reviewOn === OLD_U) row.reviewOn = U;
    // 끝이 다음 만료 전인 기간은 그 끝날에 다시 본다(민속박물관 상설전시관1 12.21 예정 — 카본 A1).
    if (row.through && row.through < U) row.reviewOn = row.through;
    if (row.id === 'changgyeonggung-night-area') row.note = '11~1월은 17:30부터 야간 공개 구역으로 제한되고, 12~1월에는 18:00부터 대온실 내부를 열지 않아요.';
    return row;
  }));

// ── places-v2.mjs ──
let v2 = restamp(read('places-v2.mjs'));
// SOURCES는 좌표를 한 줄로 줄인 곳이 있어 JSON으로 다시 쓰지 않고 글만 바꾼다(checkedAt은 restamp가 옮김).
// 운현궁: 출처의 「<궁>」이 꺾쇠째 태그로 지워져 있었다. 화면에서 태그로 읽히지 않게 「궁」으로 적는다.
v2 = once(v2, '인기 드라마 의 촬영 장소', '인기 드라마 「궁」의 촬영 장소');
// 운현궁 출처 비고: 야간 개방(11.29)이 끝나 판정은 동절기 표만 쓴다 — 카본 D1.
v2 = once(v2, '입장마감 17:30) 표와 야간 개방 공지를 쓴다"', '입장마감 17:30) 표만 쓴다(야간 개방 9.1~11.29는 끝남)"');
// 국립현대미술관: 서울관광 안내에서 「발권시간: 관람종료 1시간 전까지」 문구가 빠졌다.
v2 = once(v2, '"월요일, 화요일, 목요일, 금요일, 일요일 : 10:00 ~ 18:00 수요일, 토요일 : 10:00 ~ 21:00 (18:00 ~ 21:00 야간개장) * 발권시간 : 관람종료 1시간 전까지 가능"',
  '"월, 화, 목, 금, 일요일 10:00-18:00 수, 토요일 10:00-21:00"');
v2 = editJson(v2, 'const EXTRA_PLACES = ', '\n]', rows => rows.map(place => {
  if (place.id === 'mmca-seoul') {
    for (const list of Object.values(place.weekly)) for (const s of list) delete s.lastEntry;
    place.openingNote = '월·화·목·금·일 10:00~18:00, 수·토 10:00~21:00. 1월 1일·설·추석 휴관, 2026.12.1(화) 임시 휴관.';
    place.hours = {
      sourceUrl: URL_.mmcaSeoul,
      exceptions: { '2026-12-01': { closed: true, scope: 'full', note: '국립현대미술관 서울 임시 휴관일', sourceUrl: URL_.mmcaSeoul } },
    };
  }
  if (place.id === 'seoul-history-museum') {
    place.weekly = { 1: [] };
    place.openingNote = '2026.9.15~11.30 야간 개방 확대 종료. 박물관 관람 안내에 12월 관람시간이 없어 화~일 시간은 방문 전 확인 필요. 월요일·1월 1일 휴관, 공휴일인 월요일은 개관.';
    place.hours = { sourceUrl: place.hours.sourceUrl };
    if (!place.unknowns.includes('12월 관람시간')) place.unknowns = ['12월 관람시간', ...place.unknowns];
  }
  return place;
}));
v2 = once(v2, "visitInfo:visitInfo('일반 전시는 10:00~18:00·입장 17:30 마감입니다. 가을 야간개관(2026.9.15~11.30 화·수·금·토·일 21:00까지)은 전시1동만 적용되고 전시2·3동과 어린이박물관은 18:00에 닫습니다.'",
  "visitInfo:visitInfo('일반 전시는 10:00~18:00·입장 17:30 마감입니다. 가을 야간개관(2026.9.15~11.30)은 끝났고, 박물관은 2027년 1월부터 야간개관을 확대한다고 안내합니다.'");
v2 = once(v2, "visitInfo:visitInfo('2026년9월15일~11월30일 화·수·금·토·일 09:00~21:00, 목요일 18:00까지입니다. 입장은 폐관30분 전 마감, 월요일·1월1일 휴관이며 공휴일 월요일은 개관합니다.'",
  "visitInfo:visitInfo('2026년9월15일~11월30일 야간 개방 확대는 끝났습니다. 박물관 관람 안내에 12월 관람시간이 아직 없어 방문 전 확인이 필요합니다. 입장은 폐관30분 전 마감, 월요일·1월1일 휴관이며 공휴일 월요일은 개관합니다.'");

const outputs = { 'real-places.mjs': real, 'real-course-data.mjs': course, 'places-v2.mjs': v2 };
const outDir = process.argv.includes('--write') ? root : process.argv[2];
if (!outDir) throw new Error('--write 또는 출력 폴더를 준다');
for (const [name, text] of Object.entries(outputs)) fs.writeFileSync(path.join(outDir, name), text);
console.log('written to', outDir);
