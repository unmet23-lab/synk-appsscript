// 2026-11-30 재확인 대장(sources.json)을 지금 자료에서 만든다.
// records·photos는 places-v2.mjs의 SOURCES·PHOTO_CREDITS와 같아야 하고
// (tests/path-travel-live-catalog.test.mjs가 대조), fetches·changes는 이번에 연 출처와 바꾼 값이다.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const { SOURCES, PHOTO_CREDITS, TRAVEL_META, TRAVEL_PLACES } = await import(pathToFileURL(path.resolve(here, '../../places-v2.mjs')).href);
const { REAL_CONDITION_CALENDAR } = await import(pathToFileURL(path.resolve(here, '../../real-places.mjs')).href);

const reopened = 'reopened: 같은 주소를 다시 열어 운영·휴무·요금·접근 항목을 대조함';
const ledger = {
  version: 1,
  checkedAt: TRAVEL_META.checkedAt,
  scope: '공개 서울 하루 앱(synk.im/try/travel/)의 장소 25곳과 공휴일 달력을 공식 안내로 다시 확인. 실시간 영업·예약 가능 여부·보행 시간은 확인하지 않음.',
  method: '자료에 적힌 출처 61개를 curl로 받아 본문 글을 대조하고, 출처 기록의 세부 값과 장소별 시간·요금 숫자가 새 본문에 있는지 기계로 먼저 견준 뒤 다른 곳만 사람이 읽음. 자바스크립트로만 그리는 나인트리 쪽은 브라우저로 열어 읽음. 그림으로만 올린 궁능유적본부 「문화가 있는 날」 공지는 그림을 직접 읽음. 운현궁 · 서울공예박물관 · 궁능유적본부 공지 목록에서 11-07 뒤 새 공지를 훑음.',
  calendar: REAL_CONDITION_CALENDAR,
  records: SOURCES,
  photos: PHOTO_CREDITS,
  places: TRAVEL_PLACES.map(place => ({ id: place.id, name: place.name, verifiedAt: place.verifiedAt, hoursVerifiedAt: place.conditions.hours.verifiedAt, priceVerifiedAt: place.conditions.price.verifiedAt })),
  fetches: [
    { result: reopened, note: '61개 출처 주소 가운데 59개가 200으로 열려 본문을 대조함. 좌표 출처 24곳의 지도 좌표가 자료와 같음(나인트리는 지도 표식을 읽지 못해 주소·출구만 대조)' },
    { url: 'https://insa.orakaihotels.com/kr/about/guest_info.asp?mCode=1', result: '404', note: '누리집 개편으로 옛 이용 안내 주소가 사라짐. 새 이용 안내(page/view.asp?page_code=guest_info)에서 체크인 16:00 · 체크아웃 11:00이 같아 새 주소로 옮김' },
    { url: 'https://app.catchtable.co.kr/ct/shop/osullocteahouse_bukchon', result: 'not-read', note: '예약 연결 단추 주소일 뿐 조건 근거가 아니라 본문을 대조하지 않음(자바스크립트로만 그림)' },
    { url: 'https://korean.visitseoul.net/restaurants/%EB%B0%9C%EC%9A%B0-%EA%B3%B5%EC%96%91/KOP030871', result: '200', note: '11-14 그록봇 시험 실행이 「찾을 수 없음」으로 본 쪽이 다시 열렸고 시간·휴무가 자료와 같음' },
    { url: 'https://www.mmca.go.kr/visitingInfo/seoulInfo.do', result: '200', note: '새로 연 공식 관람 안내. 「임시 휴관일: 9.8(화), 12.1(화)」. 발권 마감 안내는 없음' },
    { url: 'https://museum.seoul.go.kr/www/guide/vis/infomation.jsp?sso=ok', result: '200', note: '9.15~11.30 야간 개방 확대 시간표만 있고 12월 시간은 없음. 공지 목록은 curl로 읽히지 않아 보지 못함' },
  ],
  changes: [
    { placeId: 'calendar', before: '2026-11-07~2026-12-31, 공휴일 2026-12-25', after: '2026-11-30~2026-12-31, 공휴일 2026-12-25', sourceUrl: REAL_CONDITION_CALENDAR.sourceUrl },
    { placeId: 'unhyeongung', before: '11.29까지 화·수·금·토·일 야간 개방 09:00~21:00(날짜별 예외 17일). 설명의 드라마 제목이 빠짐', after: '야간 개방 종료. 동절기 09:00~18:00 입장 17:30, 월 휴관만 남김. 설명을 「인기 드라마 「궁」의 촬영 장소」로 되살림', sourceUrl: 'https://www.unhyeongung.or.kr/sub/introduce/preview.php' },
    { placeId: 'seoul-museum-craft-art', before: '11.30까지 화·수·금·토·일 전시1동 21:00까지 연장', after: '연장 종료(11.30은 월요일 휴관). 10:00~18:00 입장 17:30, 월 휴관. 박물관은 2027년 1월부터 야간개관 확대 예정이라고 안내', sourceUrl: 'https://craftmuseum.seoul.go.kr/preview/visit' },
    { placeId: 'seoul-history-museum', before: '9.15~11.30 화·수·금·토·일 09:00~21:00, 목 09:00~18:00', after: '월요일 휴관만 확정. 12월 화~일 시간은 박물관 안내에 없어 「확인 필요」', sourceUrl: 'https://museum.seoul.go.kr/www/guide/vis/infomation.jsp?sso=ok' },
    { placeId: 'mmca-seoul', before: '발권은 종료 1시간 전까지(입장 마감 17:00 · 20:00)', after: '발권 마감 문구가 출처에서 빠져 입장 마감 값을 걷음. 2026.12.1(화) 임시 휴관 예외를 더함', sourceUrl: 'https://www.mmca.go.kr/visitingInfo/seoulInfo.do' },
    { placeId: 'gyeongbokgung', before: '11.7~11.15 코리아 그랜드 페스티벌 무료, 11.25 무료', after: '지난 무료일을 걷고 12.30(매월 마지막 수요일) 무료만 남김. 11~12월 09:00~17:00 입장 16:00, 화 휴궁 그대로', sourceUrl: 'https://royal.khs.go.kr/ROYAL/contents/R403000000.do?id=20260528151556017843&schM=view' },
    { placeId: 'changgyeonggung', before: '11.10~11.15 야간 일반관람 중단, 11.15까지 무료 개방', after: '지난 중단·무료 기간을 걷음. 17:30~21:00 야간개방구역(입장 20:00)을 12.30까지 잇고, 매주 수요일 무료(12.2 · 12.9 · 12.16 · 12.23 · 12.30). 12~1월 대온실 내부 18:00부터 비개방', sourceUrl: 'https://royal.khs.go.kr/ROYAL/contents/R702000000.do?schGroupCode=cgg' },
    { placeId: 'orakai-insadong-suites', before: '이용 안내 guest_info.asp(지금 404)', after: '새 이용 안내 page/view.asp?page_code=guest_info. 체크인 16:00 · 체크아웃 11:00 그대로', sourceUrl: 'https://insa.orakaihotels.com/kr/page/view.asp?page_code=guest%5Finfo' },
  ],
  unchanged: '개성만두 궁(매장·관광 안내 마감 충돌 그대로), 발우공양, 경인미술관 전통다원(시간 충돌 그대로), 오설록 북촌, 나인트리 인사동(체크인 15:00·체크아웃 12:00, 안국역 6번 출구), 국립민속박물관(동절기 09:00~17:00, 상설전시관1 휴관 12.21 예정 그대로), 황생가칼국수, 토속촌삼계탕, 통인시장(요일 표기 충돌 그대로), 프릳츠 원서, 경희궁, 조계사, 북촌 한옥마을, 이문설농탕, 광화문 미진, 어니언 안국, 아름다운 차박물관, 대한민국역사박물관',
  limits: [
    '자료의 판정은 확인일부터 30일(2026-12-30)까지만 「확인됨」이 될 수 있다. 그 뒤는 다시 확인해야 한다.',
    '실시간 영업·임시 휴무·예약 가능 여부·혼잡·보행 시간은 확인하지 않았다.',
    '사진 13장의 사용 조건은 이번에 다시 보지 않았다(PHOTO_CREDITS checkedAt 2026-10-09 그대로).',
    '서울역사박물관 공지 목록과 서울공예박물관 공지 목록 화면은 curl로 읽히지 않았다. 공예박물관은 소식 글 번호를 차례로 열어 11-07 뒤 글을 훑었다.',
  ],
};
fs.writeFileSync(path.join(here, 'sources.json'), JSON.stringify(ledger, null, 2) + '\n');
console.log('sources.json', SOURCES.length, 'records', PHOTO_CREDITS.length, 'photos');
