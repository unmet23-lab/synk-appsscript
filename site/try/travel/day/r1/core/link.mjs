/* 하루를 주소 한 줄로 줄이고 되살린다. 지도 앱으로 넘기는 주소도 여기서 만든다 */
import { PLACE } from './places.mjs';
import { now as seoul, plus } from './calendar.mjs';

/* #day=1~261226~600~1260~gbg-0s90.mca-12s60x~ah~ok6d~m30~wb
   판, 날짜, 시작과 끝, 들르는 곳들, 고르신 답의 차례다. 한 곳은 번호, 앞 곳을 나선 뒤 흐른 분, 역할, 머무는 분이고
   x는 머무는 시간을 손으로 정했다는 뜻이다. 글자와 숫자, - . ~만 쓰고 끝은 늘 글자나 숫자라 메신저가 자르지 않는다.
   못 드시는 것, 다녀온 곳, 꼭 갈 곳, 뺀 곳은 보내시는 분의 사정이라 담지 않는다 */

/* 낱말은 이 차례의 글자 하나로 줄인다. 이미 나간 링크가 따르는 차례이므로 바꾸거나 빼지 말고 뒤에만 더한다 */
const LETTERS = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ';
const words = text => text.split(' ');
const CELLS = {
  a: ['area', words('jongno seochon euljiro seongsu hongdae hannam gangnam jamsil yeouido')],
  o: ['do', words('walk art market river shop view')],
  f: ['food', words('k j w c a cafe')],
  s: ['sub', words('k-table k-soup k-bbq k-noodle j-sushi j-ramen j-tonkatsu j-noodle j-table w-pasta w-pizza w-steak w-burger '
    + 'c-dimsum c-noodle c-meat a-noodle a-thai a-curry cf-coffee cf-bread cf-cake cf-tea')],
};
const WHO = words('one two friends kid');
const ROLE = { see: 's', lunch: 'l', dinner: 'd', meal: 'm', cafe: 'c' }, MEALS = { l: 'lunch', d: 'dinner', m: 'meal' };

export function pack({ t, stops }) {
  let at = t.from;
  const went = stops.filter(s => PLACE[s.id]).map(s => {
    const gap = Math.max(0, Math.round(s.arrive - at));
    at = s.leave;
    return `${s.id}-${gap}${ROLE[s.role] ?? 's'}${Math.round(s.leave - s.arrive)}${s.mine ? 'x' : ''}`;
  });
  const out = ['#day=1', t.date.slice(2).replaceAll('-', ''), t.from, t.to, went.join('.')];
  for (const [sign, [group, list]] of Object.entries(CELLS)) {
    /* 크기가 1이면 글자만, 그보다 작으면 뒤에 숫자를 붙인다. a6은 첫째 낱말의 0.6이다 */
    const picks = list.flatMap((word, i) => {
      const size = Math.round(Math.min(1, t[group]?.[word] || 0) * 10);
      return size > 0 ? [LETTERS[i] + (size < 10 ? size : '')] : [];
    });
    if (picks.length) out.push(sign + picks.join(''));
  }
  if (Number.isFinite(t.mood)) out.push(`m${Math.round(t.mood * 100)}`);
  if (WHO.includes(t.who)) out.push(`w${LETTERS[WHO.indexOf(t.who)]}`);
  if (t.rain) out.push('r');
  return out.join('~');
}

const within = (text, low, high) => /^\d{1,4}$/.test(text ?? '') && Number(text) >= low && Number(text) <= high ? Number(text) : null;
const roleOf = (p, letter) => p.kind === 'cafe' ? 'cafe' : p.kind === 'eat' ? MEALS[letter] ?? 'meal' : 'see';

/* 한 번에 읽는 글자와 곳의 수, 앞날의 한도 */
const LONGEST = 900, MOST = 20, AHEAD = 400;

/* 잘리거나 망가진 링크에서도 살릴 수 있는 만큼 살린다. 갈 곳이 하나도 남지 않으면 null이다 */
export function unpack(hash, now = Date.now) {
  /* ~를 %7E나 전각 물결로 바꾸어 보내는 메신저가 있다. 두 번 바뀐 것(%257E)도 되돌린다 */
  const text = String(hash ?? '').slice(0, LONGEST).replace(/%(25)+/g, '%').replace(/%EF%BD%9E|%E3%80%9C|[\uff5e\u301c]/gi, '~')
    .replace(/%E2%80%9[0-5]|%E2%88%92|[\u2010-\u2015\u2212]/gi, '-')
    .replace(/%([2-7][0-9a-f])/gi, (_, code) => String.fromCharCode(parseInt(code, 16)));
  const body = /(?:^|[#&?])day=1~(.*)$/s.exec(text)?.[1] ?? '';
  /* 칸을 나누는 글자가 바뀌어도 한 곳의 꼴은 남으므로 꼴로 찾는다. 링크 뒤에 붙은 글에도 같은 꼴(fbclid=a-1)이 있어, 아는 곳이 마지막으로 나온 데까지만 본다 */
  const all = [...body.matchAll(/([A-Za-z0-9]+)-(\d+)(?:([a-z])(\d+)(x?))?/g)];
  const went = all.slice(0, all.findLastIndex(([, id]) => Object.hasOwn(PLACE, id)) + 1), last = went.at(-1);
  if (!last) return null;
  const head = body.slice(0, went[0].index).match(/\d+/g) ?? [], [day = '', begin, end] = head.length === 3 ? head : [];

  /* 새벽 네 시보다 이른 시작은 숫자가 잘린 것이다 */
  const from = within(begin, 240, 1439) ?? 600, stops = [], had = new Set();
  let at = from;
  for (const [, id, gap, letter, stay, mine] of went) {
    const p = Object.hasOwn(PLACE, id) ? PLACE[id] : null;
    /* 없는 곳은 빼되 그 시간은 흘려보내야 뒤의 곳들이 제시각에 선다 */
    const arrive = at + (within(gap, 0, 600) ?? 0), leave = arrive + (within(stay, 10, 720) ?? p?.stay ?? 0);
    if (leave > 1800 || stops.length === MOST) break;
    at = leave;
    if (!p || had.has(id)) continue;
    had.add(id);
    stops.push({ id, role: roleOf(p, letter), arrive, leave, stay: leave - arrive, ...(mine && { mine: true }) });
  }
  if (!stops.length) return null;

  /* 없는 날이나 앱에서 고를 수 없을 만큼 먼 날은 글자가 바뀐 것이다. 그때는 오늘로 연다 */
  const today = seoul(now()).date, date = /^\d{6}$/.test(day) ? `20${day.slice(0, 2)}-${day.slice(2, 4)}-${day.slice(4)}` : '';
  const t = {
    date: date && plus(date, 0) === date && date <= plus(today, AHEAD) ? date : today,
    from, to: within(end, from + 60, 1560) ?? Math.max(from + 60, Math.min(1560, stops.at(-1).leave)),
    area: {}, do: {}, food: {}, sub: {}, mood: null, who: null, rain: false,
  };
  for (const [, sign, rest] of body.slice(last.index + last[0].length).matchAll(/~([a-z])([A-Za-z0-9]*)/g)) {
    const [group, list] = CELLS[sign] ?? [];
    if (group) {
      for (const [, letter, size] of rest.matchAll(/([a-zA-Z])([1-9]?)/g)) {
        const word = list[LETTERS.indexOf(letter)];
        if (word) t[group][word] = size ? size / 10 : 1;
      }
    }
    if (sign === 'm') t.mood = within(rest, 0, 100) === null ? null : rest / 100;
    if (sign === 'w') t.who = WHO[LETTERS.indexOf(rest)] ?? null;
    if (sign === 'r' && !rest) t.rain = true;
  }
  return { t, stops };
}

/* 받은 하루가 언제인지: 지났으면 past, 오늘이면 today, 앞날이면 ahead. 자정을 넘겨 아직 걷는 중인 하루는 지난 것이 아니다 */
export function days(t, at = seoul()) {
  if (t.date >= at.date) return t.date > at.date ? 'ahead' : 'today';
  return plus(t.date, 1) === at.date && at.minute < t.to - 1440 ? 'today' : 'past';
}

/* ---------- 지도 ---------- */
const KAKAO = 'https://map.kakao.com/link', NAVER = 'https://map.naver.com/p';
const placeOf = s => s.name ? s : PLACE[s.id];
/* 쉼표와 빗금은 지도 주소에서 칸을 나누는 글자라 이름에서 뺀다 */
const clean = name => encodeURIComponent(name.replace(/[,/\s]+/g, ' ').trim());
const nameOf = p => clean(p.full || p.name);
const spotOf = p => `${nameOf(p)},${p.lat},${p.lon}`;

/* 그 곳을 지도에서 연다. 하루의 한 곳도, 장소 한 줄도 받는다 */
export function kakao(stop) {
  const p = placeOf(stop);
  return `${KAKAO}/map/${p.kakao || spotOf(p)}`;
}
/* 네이버에서는 짧은 이름으로 찾는다. 정식 이름은 「명동거리(눈스퀘어 앞)」처럼 덧붙인 말이 있어 찾지 못하는 곳이 있다.
   아래는 짧은 이름으로도 다른 곳이나 먼 데가 먼저 나오는 곳들이다. 2026-12-25에 모두 열어 보고 골랐다.
   이런 곳은 그 자리에 핀을 꽂고, 나머지는 그 둘레에서 이름으로 찾아 사진과 후기가 있는 쪽을 연다 */
const VAGUE = new Set(words('bkc iks sca hbk yng hng dsp bsm ymj tdm cgc nsp mwh dms sgp '
  + 'pik ebs ogw evr hoh udk ssm bro c43 ttm brk dkw low tar yrm fto hbs shm txb'));
export function naver(stop) {
  const p = placeOf(stop), at = `?lat=${p.lat}&lng=${p.lon}`;
  return VAGUE.has(p.id) ? `${NAVER}${at}&title=${clean(p.name)}` : `${NAVER}/search/${clean(p.name)}${at}`;
}

/* 네이버 웹 지도는 좌표를 미터(EPSG:3857)로 받는다 */
const EARTH = 20037508.342789244;
const meters = p => `${(p.lon * EARTH / 180).toFixed(1)},${(Math.log(Math.tan((90 + p.lat) * Math.PI / 360)) / Math.PI * EARTH).toFixed(1)}`;

/* 두 곳 사이의 길. from이 없으면 지금 계신 자리에서 간다. how는 walk subway bus, app은 kakao naver */
export function route({ from, to, how, app, agent = globalThis.navigator?.userAgent ?? '', page = globalThis.location }) {
  const a = from && placeOf(from), b = placeOf(to), walk = how === 'walk';
  return app === 'naver' ? byNaver(a, b, walk, agent, page) : byKakao(a, b, walk, agent);
}

function byKakao(a, b, walk, agent) {
  if (a) return `${KAKAO}/by/${walk ? 'walk' : 'traffic'}/${spotOf(a)}/${spotOf(b)}`;
  /* 출발지를 비워 보낸다. 앱이 깔린 휴대폰은 지금 자리에서 찾고, 앱이 없거나 PC면 출발지를 적는 칸이 열린다 */
  if (!/Android|iPhone|iPad|iPod/.test(agent)) return `${KAKAO}/to/${spotOf(b)}`;
  return `https://m.map.kakao.com/scheme/route?ep=${b.lat},${b.lon}&en=${nameOf(b)}&by=${walk ? 'foot' : 'publictransit'}`;
}

function byNaver(a, b, walk, agent, page) {
  const spot = p => p ? `${meters(p)},${nameOf(p)},,` : '-', web = `${NAVER}/directions/${spot(a)}/${spot(b)}/-/${walk ? 'walk' : 'transit'}`;
  /* 앱을 바로 여는 주소는 안드로이드의 진짜 브라우저에만 준다. 아이폰과 메신저 안의 창은 앱이 없을 때 돌아올 길이 없어 웹 지도로 보낸다 */
  if (!/Android/.test(agent) || /; wv\)/.test(agent)) return web;
  const query = [
    a && `slat=${a.lat}&slng=${a.lon}&sname=${nameOf(a)}`, `dlat=${b.lat}&dlng=${b.lon}&dname=${nameOf(b)}`,
    `appname=${encodeURIComponent(page ? page.origin + page.pathname : 'web')}`,
  ].filter(Boolean).join('&');
  return `intent://route/${walk ? 'walk' : 'public'}?${query}#Intent;scheme=nmap;action=android.intent.action.VIEW;`
    + `category=android.intent.category.BROWSABLE;package=com.nhn.android.nmap;S.browser_fallback_url=${encodeURIComponent(web)};end`;
}
