/* 서울의 열흘 날씨. 노르웨이 기상청의 자료를 세 시간에 한 번만 받아 기기에 담아 두고 쓴다.
   서울에는 강수 확률이 오지 않으므로 지어내지 않고, 비가 오는 때와 양만 말한다 */
import { shelf, isObject } from './keep.mjs';

export const KEY = 'synk.seoul-day.weather.v1';
/* 좌표는 서울 한가운데로 못 박는다. 손님이 계신 자리는 보내지 않는다 */
const FORECAST = 'https://api.met.no/weatherapi/locationforecast/2.0/compact?lat=37.57&lon=126.98';
const HOUR = 3600e3, REST = 3 * HOUR, PAUSE = HOUR, STALE = 12 * HOUR, PATIENCE = 8000;
/* 나들이하는 때. 이 사이의 하늘로 그날의 날씨를 말한다 */
const MORNING = 540, EVENING = 1260;

const isWet = h => h.kind === 'rain' || h.kind === 'snow';
/* 흐린데도 비의 양이 조금 적혀 오는 때가 있어, 비인지는 하늘 표시로 가리고 표시가 빠졌을 때만 한 시간의 양(pour)으로 본다.
   진눈깨비는 우산이 필요하므로 비로 친다 */
function kindOf(symbol, cloud, pour, temp) {
  if (!symbol && pour >= .2) return temp > 0 ? 'rain' : 'snow';
  if (symbol.includes('snow')) return 'snow';
  if (/rain|sleet/.test(symbol)) return 'rain';
  return symbol === 'fog' || cloud >= .6 ? 'cloud' : 'clear';
}

/* 구름 칸이 비었을 때 하늘 표시로 어림한 구름. 여기에 없는 표시는 모두 흐린 하늘이다 */
const COVER = { '': .5, clearsky: 0, fair: .2, partlycloudy: .5 };

/* 앞의 이틀 남짓은 한 시간마다, 그 뒤로는 여섯 시간마다 온다. 성한 줄만 [시, 길이, 기온, 구름, 비, 하늘]로 줄여 담는다 */
function rowsOf(body) {
  return body.properties.timeseries.flatMap(row => {
    const { instant, next_1_hours: soon, next_6_hours: later } = row?.data ?? {}, ahead = soon ?? later, hour = Date.parse(row?.time) / HOUR;
    const { air_temperature: temp, cloud_area_fraction: cover } = instant?.details ?? {};
    if (!ahead || !Number.isFinite(hour) || !Number.isFinite(temp)) return [];
    const symbol = String(ahead.summary?.symbol_code ?? ''), mm = Number(ahead.details?.precipitation_amount) || 0;
    const cloud = Number.isFinite(cover) ? Math.round(cover) / 100 : COVER[symbol.split('_')[0]] ?? 1;
    return [[hour, soon ? 60 : 360, temp, cloud, mm, kindOf(symbol, cloud, soon ? mm : mm / 6, temp)]];
  });
}

const within = (hours, from, to) => hours.filter(h => h.minute < to && h.minute + h.span > from);
const round = n => Math.round(n * 100) / 100;
/* 서울에서 그날 0시부터 at까지 흐른 분. 앞날이면 음수다 */
const minuteOf = (date, at) => (at - Date.parse(`${date}T00:00+09:00`)) / 60e3;
/* 자정을 넘겨 걷는 하루도 있어 하루를 다음 날 새벽 여섯 시까지로 본다 */
const END = 1800;

function tell({ at, rows }, date, now) {
  if (!(now - at <= STALE)) return null;
  const here = minuteOf(date, now);
  const hours = rows.map(([hour, span, temp, cloud, mm, kind]) => ({ minute: minuteOf(date, hour * HOUR), span, temp, cloud, mm, kind }))
    .filter(h => h.minute >= 0 && h.minute < END);
  /* 그날이 되었으면 이미 지난 때는 빼고, 저녁에 여시면 앞으로 네 시간을 본다 */
  const from = Math.max(MORNING, here), to = here >= 0 ? Math.max(EVENING, here + 240) : EVENING;
  const main = within(hours, from, to), night = Math.max(1440, to);
  if (!main.length) return null;

  const share = h => Math.min(to, h.minute + h.span) - Math.max(from, h.minute);
  const sum = (list, f) => list.reduce((n, h) => n + f(h) * share(h), 0);
  const wet = main.filter(isWet), fall = kind => sum(wet.filter(h => h.kind === kind), h => h.mm / h.span);
  const cloud = sum(main, h => h.cloud) / sum(main, () => 1), temps = within(hours, 0, night).map(h => h.temp);
  /* 두 시간 넘게 오거나 1mm가 넘어야 비 오는 날이라고 한다 */
  const soaked = sum(wet, () => 1) >= 120 || fall('rain') + fall('snow') >= 1;
  const heavy = Math.max(0, ...wet.map(h => h.mm * 60 / h.span)), drops = within(hours, from, night).filter(isWet), last = drops.at(-1);
  return {
    date, kind: soaked ? (fall('snow') > fall('rain') ? 'snow' : 'rain') : cloud >= .6 ? 'cloud' : 'clear',
    /* 구름과 비의 세기는 0에서 1까지. 한 시간에 8mm 넘게 쏟아지면 1이다 */
    cloud: round(cloud), wet: soaked ? round(Math.min(1, Math.max(.2, Math.sqrt(heavy / 8)))) : 0,
    low: Math.min(...temps), high: Math.max(...temps), hours,
    /* 비나 눈이 처음 오는 때와 마지막으로 그치는 때. 없으면 null */
    rainFrom: last ? drops[0].minute : null, rainTo: last ? last.minute + last.span : null,
    /* sure가 거짓이면 여섯 시간 덩어리로 온 먼 날이라, 비가 와도 몇 시부터인지는 모른다 */
    at, sure: main.every(h => h.span === 60),
  };
}

const empty = () => ({ v: 1, tried: 0, next: 0, at: 0, rows: [] });
const isRow = r => Array.isArray(r) && r.length === 6 && r.slice(0, 5).every(Number.isFinite);
const tidy = raw => isObject(raw) && raw.v === 1 && Array.isArray(raw.rows) && raw.rows.every(isRow) ? { value: { ...empty(), ...raw } } : null;

export function open({ store, fetch = (...a) => globalThis.fetch(...a), now = Date.now } = {}) {
  const box = shelf({ store, key: KEY, empty, tidy });
  let going = null;

  async function call() {
    const tried = now();
    try {
      /* 머리글을 하나라도 더하면 브라우저가 먼저 물어보는 요청을 보내고, 이 서버는 그것을 받지 않는다 */
      const answer = await fetch(FORECAST, { signal: AbortSignal.timeout(PATIENCE) });
      const rows = answer.ok ? rowsOf(await answer.json()) : [];
      if (!rows.length) throw new Error('쓸 값이 없다');
      const at = now(), until = Date.parse(answer.headers.get('expires')) || 0;
      /* 만료가 멀어도 받은 값을 더 쓰지 않는 때(STALE)에는 다시 묻는다 */
      box.change(b => Object.assign(b, { tried, at, rows, next: Math.max(at + REST, Math.min(until, at + STALE)) }));
    } catch {
      box.change(b => Object.assign(b, { tried, next: now() + PAUSE }));
    }
  }

  return {
    /* 날씨를 보이는 자리에는 이 말을 함께 적는다. 자료를 쓰는 조건이다 */
    credit: '날씨 자료 MET Norway',
    /* 그날의 날씨. 열흘 너머이거나 부르지 못했으면 null이고 오류는 내지 않는다 */
    async on(date) {
      const { next, tried } = box.read(), at = now(), here = minuteOf(date, at);
      /* 오늘까지 열흘치만 온다. 그 밖의 날은 묻지 않는다 */
      if (!(here >= -9 * 1440 && here < END)) return null;
      /* 여러 곳에서 한꺼번에 물어도 부르는 것은 한 번이다. 기기의 시계가 뒤로 갔으면 적어 둔 때를 믿지 않는다 */
      if (!(at < next && at >= tried)) await (going ??= call().finally(() => { going = null; }));
      return tell(box.read(), date, now());
    },
    /* from부터 to까지의 하늘. 여섯 시간 덩어리에는 minute를 붙이지 않아 모르는 시각을 말하지 않게 한다 */
    during: (w, from, to) => within(w?.hours ?? [], from, to).map(({ minute, span, kind, mm, temp }) => ({ kind, mm, temp, ...(span === 60 && { minute }) })),
  };
}
