// 휴대폰 달력에 넣을 파일 한 장. 기기 안에서만 만들고 어디로도 보내지 않는다.
// 꼴은 PATH 정착 화면의 settleIcs(experiences/path-app/settle-shape.mjs)를 따른다: 종일 일정, 알림을 버리는 달력을 생각한 앞선 날의 일정, VALARM은 덤.
import { addDays, TOPIK_HOME } from './engine.mjs';
import { t, dayLabel } from './i18n.mjs';

const escape = text => String(text).replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
const compact = day => day.replace(/-/g, '');
/** RFC 5545의 줄 접기: 한 줄 75바이트 안. 글자 가운데를 자르지 않는다. */
export function fold(line) {
  const enc = new TextEncoder(), out = [];
  let cur = '', bytes = 0;
  for (const ch of line) {
    const size = enc.encode(ch).length;
    if (bytes + size > (out.length ? 74 : 75)) { out.push(cur); cur = ''; bytes = 0; }
    cur += ch; bytes += size;
  }
  return [...out, cur].join('\r\n ');
}

/** days: core.mjs의 calendarDays 결과. 넣을 날이 없으면 null(빈 파일을 만들지 않는다). */
export function icsFile(days, lang, stamp = new Date()) {
  if (!days?.length) return null;
  const dt = stamp.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  const desc = `${t(lang, 'icsNote')} ${TOPIK_HOME}`;
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', `PRODID:-//SYNK//TOPIK expiry//${lang.toUpperCase()}`, 'CALSCALE:GREGORIAN',
    ...days.flatMap(x => {
      const title = escape(dayLabel(lang, x));
      return ['BEGIN:VEVENT', `UID:topik-expiry-${x.kind}-${compact(x.day)}@synk.im`, `DTSTAMP:${dt}`,
        `DTSTART;VALUE=DATE:${compact(x.day)}`, `DTEND;VALUE=DATE:${compact(addDays(x.day, 1))}`,
        `SUMMARY:${title}`, `DESCRIPTION:${escape(desc)}`, 'TRANSP:TRANSPARENT',
        // 종일 일정의 시작(0시)에서 15시간 앞 = 전날 09시.
        'BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${title}`, 'TRIGGER:-PT15H', 'END:VALARM', 'END:VEVENT'];
    }),
    'END:VCALENDAR'].map(fold).join('\r\n') + '\r\n';
}
