// 2026-12-25 재확인 대장(sources.json)을 지금 자료에서 만든다.
// records·photos는 places-v2.mjs의 SOURCES·PHOTO_CREDITS와 같아야 하고
// (tests/path-travel-live-catalog.test.mjs가 대조), fetches·changes는 이번에 연 출처와 바꾼 값이다.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const { SOURCES, PHOTO_CREDITS, TRAVEL_META, TRAVEL_PLACES } = await import(pathToFileURL(path.resolve(here, '../../places-v2.mjs')).href);
const { REAL_CONDITION_CALENDAR } = await import(pathToFileURL(path.resolve(here, '../../real-places.mjs')).href);

const royal = id => `https://royal.khs.go.kr/ROYAL/contents/R403000000.do?id=${id}&schM=view`;
const ledger = {
  version: 1,
  checkedAt: TRAVEL_META.checkedAt,
  scope: '공개 서울 하루 앱(synk.im/try/travel/)의 장소 25곳과 공휴일 달력을 공식 안내로 다시 확인. 실시간 영업·예약 가능 여부·보행 시간은 확인하지 않음.',
  method: '자료에 적힌 출처 56개(사진 사용 조건 제외)를 curl로 받아, 출처 기록의 세부 값과 장소별 시간·요금 숫자가 새 본문에 있는지 기계로 먼저 견준 뒤 다른 곳만 읽음. 자바스크립트로만 그리는 나인트리·오설록·국립현대미술관 새소식·대한민국역사박물관 공지·국립민속박물관 보도자료는 브라우저로 열어 읽음. 그림으로만 올린 궁능유적본부 「문화가 있는 날」 공지는 그림을 직접 읽음. 11-30 뒤 새 공지를 궁능유적본부·운현궁·박물관 다섯 곳에서 훑음.',
  calendar: REAL_CONDITION_CALENDAR,
  records: SOURCES,
  photos: PHOTO_CREDITS,
  places: TRAVEL_PLACES.map(place => ({ id: place.id, name: place.name, verifiedAt: place.verifiedAt, hoursVerifiedAt: place.conditions.hours.verifiedAt, priceVerifiedAt: place.conditions.price.verifiedAt })),
  fetches: [
    { result: 'reopened: 같은 주소를 다시 열어 운영·휴무·요금·접근 항목을 대조함', note: '56개가 모두 200으로 열림. 이 가운데 서울관광 안내 두 쪽(서울공예박물관·조계사)은 첫 화면으로 넘어가 새 주소를 찾아 대조함' },
    { url: 'https://korean.visitseoul.net/attractions/%EC%84%9C%EC%9A%B8%EA%B3%B5%EC%98%88%EB%B0%95%EB%AC%BC%EA%B4%80/KOP038092', result: '200', note: '/palace/ 주소가 첫 화면으로 넘어가 옮긴 새 주소(수정일 2026.10.01). 좌표·주소·휴무·요금이 자료와 같음' },
    { url: 'https://korean.visitseoul.net/attractions/%EC%A1%B0%EA%B3%84%EC%82%AC/KOP002586', result: '200', note: '/attractions1/ 주소가 첫 화면으로 넘어가 옮긴 새 주소(수정일 2026.09.16). 좌표·주소·이용시간이 자료와 같음' },
    { url: 'https://www.korea.kr/briefing/pressReleaseView.do?newsId=156768474', result: '200', note: '우주항공청 「2027년 월력요항」 발표(2026-06-29) 첨부 문서를 보기 화면으로 읽음. 2027년 1월의 공휴일은 1월 1일뿐이고 설 연휴는 2.6~2.9' },
    { url: 'https://craftmuseum.seoul.go.kr/preview/visit', result: '200', note: '「2027년 1월부터 야간개관을 확대」. 요일표는 전시1동 화·수·금·토·일 21시, 목 18시, 전시2·3동·교육동 18시. 12월은 10:00~18:00' },
    { url: 'https://nfm.go.kr/user/museumbbs/home/2/1408/selectMuseumBbsView.do?museumBbsIdx=14532', result: '200', note: '국립민속박물관 보도자료(2026-12-22). 상설전시관 1을 「세계의 민속」으로 개편해 12월 22일 공개. 관람안내에서도 휴관 문구가 빠짐' },
    { url: royal('20261130132808983310'), result: '200', note: '창경궁 「동절기 대온실 야간 내부 관람 출입통제」 2026.12.1~2027.2.28. 내부 주간관람 09:00~17:30은 정상 운영' },
    { url: royal('20260227165959365512'), result: '200', note: '창경궁 관람 제한과 공개 권역(2026.12.1 기준). 야간 공개 권역에 대온실이 없음. 궐내각사는 24시간 제한' },
    { url: royal('20260528151556017843'), result: '200', note: '그림 공지. 매주 수요일 무료는 조선왕릉·덕수궁·창덕궁·창경궁·종묘까지이고 경복궁은 「확대 예정」. 관람요금 안내도 경복궁을 제외함' },
    { url: 'https://www.mmca.go.kr/pr/newsList.do', result: '200', note: '11-30 뒤 서울관 휴관 공지 없음(덕수궁관 휴관과 과천관 작품 점검뿐)' },
    { url: 'https://app.catchtable.co.kr/ct/shop/osullocteahouse_bukchon', result: 'not-read', note: '예약 연결 단추 주소일 뿐 조건 근거가 아니라 본문을 대조하지 않음(자바스크립트로만 그림)' },
  ],
  changes: [
    { placeId: 'calendar', before: '2026-11-30~2026-12-31, 공휴일 2026-12-25', after: '2026-12-25~2027-01-31, 공휴일 2026-12-25 · 2027-01-01', sourceUrl: REAL_CONDITION_CALENDAR.sourceUrl },
    { placeId: 'seoul-history-museum', before: '월요일 휴관만 확정, 화~일 시간은 「확인 필요」', after: '화~일 09:00~18:00, 입장 17:30(2026년 12월부터). 월요일·1월 1일 휴관', sourceUrl: 'https://museum.seoul.go.kr/www/guide/vis/infomation.jsp?sso=ok' },
    { placeId: 'seoul-museum-craft-art', before: '10:00~18:00, 2027년 1월 야간개관 확대 예정', after: '2027.1.2부터 화·수·금·토·일 전시1동 21:00까지(입장 20:30) 연장. 그 밖의 시간은 그대로. 서울관광 안내 주소 옮김', sourceUrl: 'https://craftmuseum.seoul.go.kr/preview/visit' },
    { placeId: 'fritz-wonseo', before: '09:00~19:30', after: '09:00~19:00', sourceUrl: 'https://www.fritz.co.kr/store/detail.html?cate_no=125&display_group=1&product_no=2242' },
    { placeId: 'national-folk-museum', before: '상설전시관1 휴관(12.21 예정)이라 부분 판정', after: '12.22 「세계의 민속」으로 재개관해 부분 판정을 걷음. 09:00~17:00 입장 16:00 그대로', sourceUrl: 'https://nfm.go.kr/home/subIndex/1239.do' },
    { placeId: 'mmca-seoul', before: '2026.12.1(화) 임시 휴관 예외', after: '지난 예외를 걷음. 시간과 휴관일은 그대로', sourceUrl: 'https://www.mmca.go.kr/visitingInfo/seoulInfo.do' },
    { placeId: 'gyeongbokgung', before: '11~12월 09:00~17:00 입장 16:00, 무료 12.30', after: '11~2월 같은 시간, 무료 12.30(다음은 1.27로 확인일 30일 밖)', sourceUrl: 'https://royal.khs.go.kr/ROYAL/contents/R702000000.do?schGroupCode=gbg' },
    { placeId: 'changgyeonggung', before: '야간개방구역 12.30까지, 수요일 무료 12.2~12.30, 대온실 내부 18:00부터 비개방', after: '야간개방구역을 2027.1.24까지 잇고 수요일 무료 12.30 · 1.6 · 1.13 · 1.20. 대온실 내부는 2.28까지 낮(09:00~17:30)에만', sourceUrl: royal('20261130132808983310') },
    { placeId: 'balwoo-gongyang', before: '가을 메뉴', after: '겨울 메뉴 쪽으로 옮김. 선식 36,000원 · 원식 50,000원 · 마음식 70,000원 · 희식 120,000원 그대로', sourceUrl: 'http://balwoo.or.kr/responsible_foodmenu_winter.php' },
    { placeId: 'jogyesa', before: '서울관광 안내 /attractions1/ 주소', after: '/attractions/ 주소. 내용 그대로', sourceUrl: 'https://korean.visitseoul.net/attractions/%EC%A1%B0%EA%B3%84%EC%82%AC/KOP002586' },
    { placeId: 'new-year-day', before: '1월 1일은 확인일 30일 밖이라 판정하지 않음', after: '2027-01-01에 쉰다고 안내한 아홉 곳을 날짜 예외로 닫음(서울공예박물관·국립민속박물관·국립현대미술관 서울·서울역사박물관·경희궁·대한민국역사박물관·발우공양·개성만두 궁·경인미술관 전통다원)', sourceUrl: REAL_CONDITION_CALENDAR.sourceUrl },
  ],
  unchanged: '개성만두 궁(매장·관광 안내 마감 충돌 그대로), 경인미술관 전통다원(시간 충돌 그대로), 오설록 북촌, 나인트리 인사동(체크인 15:00·체크아웃 12:00), 오라카이 인사동(체크인 16:00·체크아웃 11:00), 운현궁(동절기 09:00~18:00 입장 17:30, 월 휴관), 황생가칼국수, 토속촌삼계탕, 통인시장(요일 표기 충돌 그대로), 경희궁, 북촌 한옥마을, 이문설농탕, 광화문 미진, 어니언 안국, 아름다운 차박물관, 대한민국역사박물관은 평소 시간과 요금이 11-30과 같다',
  limits: [
    '자료의 판정은 확인일부터 30일(2027-01-24)까지만 「확인됨」이 될 수 있다. 그 뒤는 다시 확인해야 한다.',
    '실시간 영업·임시 휴무·예약 가능 여부·혼잡·보행 시간은 확인하지 않았다.',
    '사진 13장의 사용 조건은 이번에 다시 보지 않았다(PHOTO_CREDITS checkedAt 2026-10-09 그대로).',
    '서울공예박물관 소식 목록 화면은 curl로 읽히지 않아 첫 화면에 걸린 최근 공지만 봤다. 야간개관 확대의 첫날은 「2027년 1월부터」로만 적혀 있어 1월 1일 휴관 다음 날로 둔다.',
    '나인트리의 지도 표식은 이번에도 읽지 못해 주소만 대조했다.',
  ],
};
fs.writeFileSync(path.join(here, 'sources.json'), JSON.stringify(ledger, null, 2) + '\n');
console.log('sources.json', SOURCES.length, 'records', PHOTO_CREDITS.length, 'photos');
