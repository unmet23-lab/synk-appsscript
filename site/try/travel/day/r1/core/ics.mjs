/* 하루를 휴대폰 달력에 넣는 파일(RFC 5545). 곳마다 일정 하나이고, 해외에서 열어도 서울 시각으로 선다 */
import { PLACE } from './places.mjs';
import { plus } from './calendar.mjs';

const WAY = { walk: '걸어서', subway: '지하철로', bus: '버스로' };
/* 서울은 서머타임이 없어 표준시 한 줄이면 된다 */
const ZONE = [
  'BEGIN:VTIMEZONE', 'TZID:Asia/Seoul', 'BEGIN:STANDARD', 'DTSTART:19700101T000000',
  'TZOFFSETFROM:+0900', 'TZOFFSETTO:+0900', 'TZNAME:KST', 'END:STANDARD', 'END:VTIMEZONE',
];

/* 역빗금, 쌍반점, 쉼표, 줄바꿈은 달력에서 뜻이 있는 글자라 앞에 역빗금을 붙인다 */
const text = s => String(s).replace(/\\/g, '\\\\').replace(/[;,]/g, '\\$&').replace(/\r\n?|\n/g, '\\n').replace(/[\x00-\x1f\x7f]/g, '');
const two = n => String(n).padStart(2, '0');
/* 자정을 넘긴 시각은 다음 날로 넘어간다 */
const when = (date, minute) => `${plus(date, Math.floor(minute / 1440)).replaceAll('-', '')}T${two(Math.floor(minute % 1440 / 60))}${two(minute % 60)}00`;

/* 한 줄은 75옥텟까지다. 한글 한 글자가 3옥텟이라 글자 단위로 세어 접어야 가운데서 깨지지 않는다 */
const encoder = new TextEncoder();
function fold(line) {
  let out = '', room = 75;
  for (const letter of line) {
    const size = encoder.encode(letter).length;
    if (size > room) {
      out += '\r\n ';
      room = 74;
    }
    out += letter;
    room -= size;
  }
  return out;
}

/* id는 저장한 하루의 번호다. 없으면 날짜로 갈음한다 */
export function calendar({ id, t, stops, title, url, now = Date.now }) {
  const at = now(), stamp = new Date(at).toISOString().replace(/[-:]|\.\d+/g, '');
  const events = stops.flatMap((s, i) => {
    const p = PLACE[s.id], from = PLACE[stops[i - 1]?.id];
    if (!p) return [];
    const way = from && s.go ? `${from.name}에서 ${WAY[s.go.how]} ${s.go.min}분` : '';
    const note = [way, p.note, url && `하루 전체 보기: ${url}`].filter(Boolean).join('\n');
    return [
      'BEGIN:VEVENT',
      /* 번호가 같고 SEQUENCE가 앞의 것보다 크면, 날짜를 옮겨 다시 받아도 일정이 겹치지 않고 갈음된다 */
      `UID:${id || t.date.replaceAll('-', '')}-${s.id}@synk.im`, `DTSTAMP:${stamp}`, `SEQUENCE:${Math.floor(at / 60e3)}`,
      `DTSTART;TZID=Asia/Seoul:${when(t.date, s.arrive)}`, `DTEND;TZID=Asia/Seoul:${when(t.date, s.leave)}`,
      `SUMMARY:${text(p.name)}`, `LOCATION:${text([p.full || p.name, p.address].filter(Boolean).join(', '))}`, `GEO:${p.lat};${p.lon}`,
      note && `DESCRIPTION:${text(note)}`, url && `URL:${url}`,
      'END:VEVENT',
    ];
  });
  const lines = [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//SYNK//Seoul Day//KO', 'CALSCALE:GREGORIAN',
    title && `X-WR-CALNAME:${text(title)}`, 'X-WR-TIMEZONE:Asia/Seoul', ...ZONE, ...events, 'END:VCALENDAR',
  ];
  return `${lines.filter(Boolean).map(fold).join('\r\n')}\r\n`;
}
