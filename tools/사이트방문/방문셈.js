'use strict';
/**
 * 방문 기록 시트의 줄을 센다(네트워크 없음). 숫자는 이 코드만 센다.
 *
 *  - 시트를 읽을 때 날짜는 일련번호(valueRenderOption=UNFORMATTED_VALUE · dateTimeRenderOption=SERIAL_NUMBER)로 받는다.
 *    일련번호는 시트 시간대(한국)의 벽시계라서 시간대분(기본 540분)을 빼야 실제 시각이 된다.
 *  - 「사람 방문」은 들어옴 줄 가운데 들어온 곳이 「SYNK 안」이 아니고 「다시 연 쪽」(새로 고침 · 뒤로·앞으로)이 아닌 줄이다(사이트에 들어온 횟수).
 *  - 설문지 주소와 칸 번호는 공개 코드에 있어 누구나 줄을 넣을 수 있다. 그래서 읽을 때 칸마다 허용 목록으로 다시 거르고,
 *    목록 밖 줄은 버린 수만 센다(11-17 Fable 설계 검토 P2-4). 하루 줄 수가 갑자기 뛰면 「급증」으로 알린다.
 *  - 「지난 7일」은 한국 날짜 7칸(오늘 포함)이다. 합과 날마다 막대가 같은 줄을 센다.
 *    같은 사람이 여러 번 오면 여러 번이다 — 사람을 잇는 번호를 보내지 않는다.
 *  - 「본 쪽」은 들어옴 줄 전부다.
 * 설계: docs/마케팅/사이트방문_분석/설계.md 5절.
 */
const 값 = require('./값.js');
const 핵심행동목록 = require('./핵심행동목록.json');
// 한 사람이 여러 단계를 함께 보내는 화면에서 핵심 행동으로 세는 이름. 나머지 행동은 행동별 수로만 남는다. 적지 않은 화면은 모든 행동을 더한다.
const 대표행동 = Object.freeze({
  '/study-abroad/topik-expiry/': 'topik_expiry_calendar',
  '/korean/name/': 'name_hangul_card_save',
  '/level/': 'level_seat',
  '/reserve/': 'reserve_name_card_open', // 이름 카드 칸의 판정(14일 전환율)은 이 누름으로 한다. 등록 마침(reserve_signup_done)은 옆에 따로 센다
});

const 하루 = 24 * 60 * 60 * 1000;
/** 급증을 평소 값과 견주는 데 필요한 다른 날의 수(보이는 날수와 따로다) */
const 최소비교일 = 7;
/** 켠 뒤 견줄 날이 모자라는 동안 급증으로 보는 하루 줄 수 */
const 초기급증문턱 = 500;

/** 시트 일련번호(또는 「2026. 11. 16 오후 10:40:40」 꼴 글)를 실제 시각(ms)으로. 못 읽으면 null. */
function 시각읽기(v, 시간대분 = 540) {
  if (typeof v === 'number' && Number.isFinite(v)) return Math.round((v - 25569) * 하루) - 시간대분 * 60000;
  const s = String(v || '').trim();
  const m = /^(\d{4})\.\s*(\d{1,2})\.\s*(\d{1,2})\.?\s+(오전|오후)\s+(\d{1,2}):(\d{2}):(\d{2})$/.exec(s);
  if (m) {
    let h = Number(m[5]) % 12;
    if (m[4] === '오후') h += 12;
    return Date.UTC(+m[1], +m[2] - 1, +m[3], h, +m[6], +m[7]) - 시간대분 * 60000;
  }
  const t = Date.parse(s);
  return Number.isFinite(t) ? t : null;
}

/** 실제 시각 → 한국 날짜 'YYYY-MM-DD' */
function 한국날(ms, 시간대분 = 540) {
  return new Date(ms + 시간대분 * 60000).toISOString().slice(0, 10);
}

/** 켠 날 글 → { 날, 시각 }(그 날 0시, ms). 달력에 없는 날이거나 오늘보다 늦으면 { 날: null, 시각: null }. */
function 켠날읽기(v, 오늘, 시간대분) {
  const m = typeof v === 'string' ? /^(\d{4})-(\d{2})-(\d{2})$/.exec(v) : null;
  const utc = m ? Date.UTC(+m[1], +m[2] - 1, +m[3]) : NaN;
  if (!Number.isFinite(utc) || new Date(utc).toISOString().slice(0, 10) !== v || v > 오늘) return { 날: null, 시각: null };
  return { 날: v, 시각: utc - 시간대분 * 60000 };
}

/** 시트 값(2차원 배열, 첫 줄이 머리) → 머리 이름을 열쇠로 한 줄들 */
function 줄들읽기(values) {
  const rows = Array.isArray(values) ? values : [];
  if (!rows.length) return [];
  // 설문지에 이은 시트의 첫 칸은 「타임스탬프」다. 머리 글이 비어 오면(gviz 따위) 그 이름으로 읽는다.
  const 머리 = rows[0].map((h, i) => String(h || '').trim() || (i === 0 ? '타임스탬프' : ''));
  return rows.slice(1).map((r) => Object.fromEntries(머리.map((h, i) => [h, r[i] == null ? '' : r[i]])));
}

const 글 = (v) => String(v == null ? '' : v).trim();

/** 방문 기록 칸(「기록」)에 든 JSON 한 줄의 열쇠 — 사이트 쪽 세기 코드(synk-policy의 assets/v10/visit-count.js)와 같다 */
const 열쇠들 = Object.freeze(['판', '기록', '쪽', '쪽 언어', '들어온 곳', '들어온 곳 이름', '처음 들어온 곳', '기기', '꼬리표', '머문 시간', '내려 본 곳', '다음', '누른 것', '다시 연 쪽']);
const 판들 = Object.freeze(['visit-v1']);
const 기록목록 = Object.values(값.기록);
const 다음목록 = Object.values(값.다음);

/**
 * 방문 기록 시트의 한 줄 → 정리한 줄. 셀 줄이 아니면 null, 허용 목록 밖이면 { 버림: 까닭 }.
 * 설문지에는 질문이 「기록」 하나뿐이고 값은 JSON 한 줄이다(칸을 더해도 설문지를 고치지 않게 — 보기 글이 다르면 설문지가 조용히 버리는 일을 피한다).
 * 시트 줄은 { 타임스탬프, 기록: '{"판":"visit-v1","기록":"들어옴",…}', 빼기? }.
 * @param 옵션.세는쪽 이 목록이 있으면 쪽이 그 안이어야 한다
 */
function 방문줄(r, 시간대분 = 540, 옵션 = {}) {
  if (글(r['빼기'])) return null;
  let j;
  try { j = JSON.parse(글(r['기록'])); } catch { return { 버림: 'JSON이 아님' }; }
  if (!j || typeof j !== 'object' || Array.isArray(j)) return { 버림: 'JSON이 아님' };
  const 값읽기 = (k) => (typeof j[k] === 'string' ? j[k] : '');
  const 판 = 값읽기('판');
  if (판 === 'sns-v1') return null;
  if (판 === 'action-v1') {
    if (Object.keys(j).some(k => !['판', '쪽', '행동'].includes(k))) return { 행동버림: '추가 필드' };
    const 쪽 = 값읽기('쪽'), 행동 = 값읽기('행동');
    if (!Object.hasOwn(핵심행동목록, 쪽) || (옵션.세는쪽 && !옵션.세는쪽.includes(쪽))) return { 행동버림: '화면 경로' };
    if (!핵심행동목록[쪽].includes(행동)) return { 행동버림: '행동 이름' };
    const 시각 = 시각읽기(r.타임스탬프, 시간대분);
    if (시각 == null || !Number.isFinite(+new Date(시각))) return { 행동버림: '시각' };
    if (시각 < (옵션.행동하한?.get(쪽) ?? -Infinity)) return { 행동버림: '화면 경로' };
    if (시각 >= (옵션.퇴역때?.get(쪽) ?? Infinity)) return { 행동버림: '퇴역한 쪽' };
    return { 시각, 판, 쪽, 행동 };
  }
  if (!판들.includes(판)) return { 버림: '판' };
  const 꼬리표 = 값읽기('꼬리표');
  if (꼬리표 && !값.꼬리표꼴.test(꼬리표)) return { 버림: '꼬리표' };
  if (값.뺄꼬리표.includes(꼬리표)) return null;
  const 시각 = 시각읽기(r['타임스탬프'], 시간대분);
  if (시각 == null) return { 버림: '시각' };
  const 줄 = {
    시각, 판, 꼬리표,
    기록: 값읽기('기록'),
    쪽: 값읽기('쪽'),
    쪽언어: 값읽기('쪽 언어'),
    들어온곳: 값읽기('들어온 곳'),
    들어온곳이름: 값읽기('들어온 곳 이름'),
    처음들어온곳: 값읽기('처음 들어온 곳') || 값읽기('들어온 곳'),
    기기: 값읽기('기기'),
    머문시간: 값읽기('머문 시간'),
    내려본곳: 값읽기('내려 본 곳'),
    다음: 값읽기('다음'),
    누른것: 값읽기('누른 것'),
    다시연쪽: 값읽기('다시 연 쪽'),
  };
  const 안 = (v, 목록, 빈칸 = false) => (빈칸 && v === '') || 목록.includes(v);
  if (!기록목록.includes(줄.기록)) return { 버림: '기록' };
  if (옵션.세는쪽 ? !옵션.세는쪽.includes(줄.쪽) : !/^\/[a-z0-9/_.-]{0,79}$/.test(줄.쪽)) return { 버림: '쪽' };
  if (시각 >= (옵션.퇴역때?.get(줄.쪽) ?? Infinity)) return { 버림: '퇴역한 쪽' };
  if (!안(줄.쪽언어, 값.쪽언어)) return { 버림: '쪽 언어' };
  if (!Object.hasOwn(값.갈래표, 줄.들어온곳)) return { 버림: '들어온 곳' };
  if (!안(줄.들어온곳이름, 값.들어온곳이름, true)) return { 버림: '들어온 곳 이름' };
  if (!Object.hasOwn(값.갈래표, 줄.처음들어온곳)) return { 버림: '처음 들어온 곳' };
  if (!안(줄.기기, 값.기기)) return { 버림: '기기' };
  if (!안(줄.다시연쪽, 값.다시연쪽, true)) return { 버림: '다시 연 쪽' };
  if (줄.기록 === 값.기록.떠남 && !(값.머문시간.includes(줄.머문시간) && 값.내려본곳.includes(줄.내려본곳) && 다음목록.includes(줄.다음))) return { 버림: '떠남 칸' };
  if (줄.기록 === 값.기록.누름 && !값.누른것.includes(줄.누른것)) return { 버림: '누른 것' };
  return 줄;
}

/** 기존 방문 줄과 핵심 행동을 분리해 방문 원자료 수와 급증 기준을 보존한다. */
function 방문줄들(rows, 시간대분 = 540, 옵션 = {}) {
  const 줄들 = [], 행동줄들 = [], 까닭 = new Map(), 분별수 = new Map();
  const 행동까닭 = new Map(), 한도초과 = new Map();
  const 더하기 = (표, 키) => 표.set(키, (표.get(키) || 0) + 1);
  for (const r of rows) {
    const x = 방문줄(r, 시간대분, 옵션);
    if (!x) continue;
    if (x.버림) { 더하기(까닭, x.버림); continue; }
    if (x.행동버림) { 더하기(행동까닭, x.행동버림); continue; }
    if (x.판 !== 'action-v1') { 줄들.push(x); continue; }
    if (x.시각 < 옵션.시작) continue;
    const 묶음 = `${Math.floor(x.시각 / 60000)}|${x.쪽}|${x.행동}`;
    const 수 = 분별수.get(묶음) || 0;
    if (수 >= 30) {
      더하기(행동까닭, '분당 한도');
      더하기(한도초과, `${한국날(x.시각)}|${x.쪽}`);
      continue;
    }
    분별수.set(묶음, 수 + 1);
    행동줄들.push(x);
  }
  return { 줄들, 행동줄들, 한도초과, 행동버림까닭: Object.fromEntries(행동까닭),
    버림: [...까닭.values()].reduce((a, b) => a + b, 0), 버림까닭: Object.fromEntries(까닭) };
}

/** 설문지가 받은 시각을 기준으로 마감한다. 마감 뒤 도착한 줄은 조회가 몇 초 늦어도 다음 회차에 센다. */
function 마감판독(값들, 설정, 세는쪽, 마감, 퇴역목록 = [], 행동하한 = new Map()) {
  if (!Array.isArray(값들?.[0]) || !값들[0].includes('타임스탬프') || !값들[0].includes('기록')) {
    throw new Error('방문 기록의 응답 열을 확인할 수 없습니다.');
  }
  const 분 = 설정.시간대분;
  // 같은 이름의 열이 두 개면 줄들읽기와 같이 마지막 열을 쓴다.
  const 머리 = 값들[0].map((h, i) => String(h || '').trim() || (i === 0 ? '타임스탬프' : ''));
  const 시각열 = 머리.lastIndexOf('타임스탬프'), 기록열 = 머리.lastIndexOf('기록'), 빼기열 = 머리.lastIndexOf('빼기');
  let 시각미상 = 0, 행동시각미상 = 0;
  function* 관측줄() {
    for (let i = 1; i < 값들.length; i++) {
      const 행 = 값들[i], 때 = 시각읽기(행[시각열], 분);
      if (때 == null) {
        let 판;
        try { 판 = JSON.parse(행[기록열])?.판; } catch { /* 구판의 시각 미상에 포함한다. */ }
        if (판 === 'sns-v1') continue;
        if (판 === 'action-v1') {
          if (!글(행[빼기열])) 행동시각미상++;
        } else 시각미상++;
      } else if (때 < 마감) {
        yield { 타임스탬프: 행[시각열], 기록: 행[기록열], 빼기: 행[빼기열] };
      }
    }
  }
  const 퇴역때 = new Map(퇴역목록.map(x => [x.path, Date.parse(x.until)]));
  const 시작 = Date.parse(설정.켠때 || `${설정.켠날}T00:00:00+09:00`);
  if (!Number.isFinite(시작)) throw new Error('방문 수집 시작 시각을 확인할 수 없습니다.');
  const 판독 = 방문줄들(관측줄(), 분, { 세는쪽: [...세는쪽, ...퇴역때.keys()], 퇴역때, 시작, 행동하한 });
  if (행동시각미상) 판독.행동버림까닭.시각 = (판독.행동버림까닭.시각 || 0) + 행동시각미상;
  const 정리 = 판독.줄들.filter(r => r.시각 >= 시작);
  return { ...판독, 시각미상, 켜기전: 판독.줄들.length - 정리.length, 줄들: 정리 };
}

function 세기(목록, 열쇠) {
  const m = new Map();
  for (const x of 목록) { const k = 열쇠(x); if (k == null || k === '') continue; m.set(k, (m.get(k) || 0) + 1); }
  return [...m.entries()].map(([이름, 수]) => ({ 이름, 수 })).sort((a, b) => b.수 - a.수 || String(a.이름).localeCompare(String(b.이름)));
}

/** 차례 있는 구간들의 가운데 구간(떠남 줄 수가 짝수면 아래쪽 가운데). 없으면 null. */
function 가운데구간(목록, 차례) {
  const 순 = 목록.map((v) => 차례.indexOf(v)).filter((i) => i >= 0).sort((a, b) => a - b);
  if (!순.length) return null;
  return 차례[순[Math.floor((순.length - 1) / 2)]];
}

const 비율 = (a, b) => (b > 0 ? Math.round((a / b) * 1000) / 1000 : null);

/** 한국 날짜별 화면 방문과 행동 수. 방문은 내부 이동과 새로 고침을 포함한 들어옴 횟수다. */
function 화면별행동({ 줄들, 행동줄들, 한도초과 }, 범위, 앞화면, 지금, 행동하한, 확인된첫수신) {
  const 날짜들 = Array.from({ length: 7 }, (_, i) => 한국날(+지금 - (6 - i) * 하루));
  const 첫자정 = Date.parse(날짜들[0] + 'T00:00:00+09:00');
  const 오늘 = 날짜들[6];
  const 화면들 = new Map();
  for (const [쪽, 이름들] of Object.entries(핵심행동목록)) {
    const 퇴역 = 범위.retiredMeasured.find(r => r.path === 쪽);
    if (!퇴역 && !범위.measured.includes(쪽)) continue;
    const 하한 = 행동하한.get(쪽) ?? -Infinity;
    const 퇴역때 = 퇴역 ? Date.parse(퇴역.until) : Infinity;
    const 날마다 = 날짜들.map((날, i) => {
      const 자정 = 첫자정 + i * 하루;
      if (자정 + 하루 <= 하한 || 자정 >= 퇴역때) return null;
      return { 날, 방문: 0, 핵심행동: 0, 행동별: Object.fromEntries(이름들.map(k => [k, 0])),
        한도초과: 한도초과.get(`${날}|${쪽}`) || 0, 전환율: null };
    });
    화면들.set(쪽, { 하한, 첫행동: Infinity, 날마다 });
  }
  if (!화면들.size) return [];

  for (const r of 줄들) {
    if (r.기록 !== 값.기록.들어옴 || r.시각 < 첫자정) continue;
    const 화면 = 화면들.get(r.쪽);
    if (!화면 || r.시각 < 화면.하한) continue;
    const 칸 = 화면.날마다[Math.floor((r.시각 - 첫자정) / 하루)];
    if (칸) 칸.방문++;
  }
  for (const r of 행동줄들) {
    const 화면 = 화면들.get(r.쪽);
    if (!화면) continue;
    화면.첫행동 = Math.min(화면.첫행동, r.시각);
    if (r.시각 < 첫자정) continue;
    const 칸 = 화면.날마다[Math.floor((r.시각 - 첫자정) / 하루)];
    if (!칸) continue;
    칸.행동별[r.행동]++;
    // 솔리오는 여러 단계를 한 브라우저가 함께 보낸다. 합산하지 않고 문의 경로를 고른 수만 대표 행동으로 쓴다.
    if (Object.hasOwn(대표행동, r.쪽) ? r.행동 === 대표행동[r.쪽] : !Object.hasOwn(칸.행동별, 'solio_view') || r.행동 === 'solio_contact') 칸.핵심행동++;
  }

  const 결과 = [];
  for (const [쪽, 화면] of 화면들) {
    const 앞날들 = 앞화면.find(r => r.쪽 === 쪽)?.날마다;
    const 증거 = Array.isArray(앞날들) ? 앞날들.filter(r => Number.isInteger(r?.핵심행동) && r.핵심행동 > 0).map(r => r.날) : [];
    증거.push(확인된첫수신[쪽]);
    const 이전 = 증거.filter(날 => typeof 날 === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(날) && 날 <= 오늘).sort()[0];
    const 하한날 = Number.isFinite(화면.하한) ? 한국날(화면.하한) : null;
    let 첫집계날 = 이전 && (!하한날 || 이전 >= 하한날) ? 이전 : null;
    if (Number.isFinite(화면.첫행동)) {
      const 날 = 한국날(화면.첫행동);
      if (!첫집계날 || 날 < 첫집계날) 첫집계날 = 날;
    }
    const 날마다 = [];
    for (const 칸 of 화면.날마다) {
      if (!칸) continue;
      if (!첫집계날 || 칸.날 < 첫집계날) {
        칸.핵심행동 = null;
        칸.행동별 = null;
      } else if (!칸.한도초과 && !Object.hasOwn(칸.행동별, 'solio_view')) {
        // 기존 '방문'은 횟수여서 일별 브라우저 수와 나누지 않는다.
        칸.전환율 = 비율(칸.핵심행동, 칸.방문);
      }
      if (칸.날 === 오늘 || 칸.방문 > 0 || 칸.핵심행동 !== null) 날마다.push(칸);
    }
    결과.push({ 쪽, 첫집계날, 날마다 });
  }
  return 결과;
}

/** 파는 쪽의 날마다 방문과 누름(최근 7일, 한국 날짜). 방문은 화면별행동과 같이 들어옴 횟수다. 세는 목록에 없는 쪽은 0으로 적지 않고 뺀다. */
function 파는쪽행동(줄들, 세는쪽, 지금) {
  return 값.파는쪽.filter(쪽 => 세는쪽.includes(쪽)).map(쪽 => {
    const 날마다 = Array.from({ length: 7 }, (_, i) => ({ 날: 한국날(+지금 - (6 - i) * 하루), 방문: 0, 행동별: {} }));
    const 칸들 = new Map(날마다.map(칸 => [칸.날, 칸]));
    for (const r of 줄들) {
      const 칸 = r.쪽 === 쪽 && 칸들.get(한국날(r.시각));
      if (!칸) continue;
      if (r.기록 === 값.기록.들어옴) 칸.방문++;
      else if (r.기록 === 값.기록.누름) 칸.행동별[r.누른것] = (칸.행동별[r.누른것] || 0) + 1;
    }
    return { 쪽, 날마다 };
  });
}

/** 사람 방문인가 — 들어옴 줄이고, 사이트 안에서 옮겨 온 것도 새로 고침 · 뒤로 가기로 다시 연 것도 아니다 */
const 사람방문인가 = (r) => r.기록 === 값.기록.들어옴 && r.들어온곳 && r.들어온곳 !== 'SYNK 안' && !r.다시연쪽;

/** 들어온 곳 줄 → 솔리오에 보일 들어온 곳 이름(검색 · AI는 서비스 이름, 나머지는 들어온 곳 그대로) */
function 들어온곳표시(r) {
  if ((r.들어온곳 === '검색' || r.들어온곳 === 'AI 답변') && r.들어온곳이름) return r.들어온곳이름;
  return r.들어온곳;
}

/**
 * 방문 기록 줄(방문줄로 정리한 것)들 → 요약의 방문 · 쪽 · 행동 칸.
 * @param 옵션.지금 Date · 옵션.날수(기본 7) · 옵션.시간대분(기본 540) · 옵션.켠날 · 옵션.버림(목록 밖이라 버린 줄 수)
 */
function 방문셈(줄들, 옵션 = {}) {
  const 지금 = +(옵션.지금 || new Date());
  const 날수 = 옵션.날수 || 7;
  const 시간대분 = 옵션.시간대분 ?? 540;
  // 한국 날짜로 자른다: 오늘 0시(한국)에서 날수-1일 앞이 시작이고 끝은 모은 시각이다. 앞 기간은 이번 기간을 날수만큼 통째로
  // 앞으로 옮긴 같은 길이다 — 이번이 엿새와 오늘 몇 시간이면 앞도 그렇다(설계 검토 2차 P3-6, 꽉 찬 7일과 견주면 이번이 늘 적어 보였다).
  const 오늘0시 = Date.parse(`${한국날(지금, 시간대분)}T00:00:00Z`) - 시간대분 * 60000;
  const 끝 = 지금, 시작 = 오늘0시 - (날수 - 1) * 하루, 앞시작 = 시작 - 날수 * 하루, 앞끝 = 끝 - 날수 * 하루;
  const 들어옴 = [], 떠남 = [];
  const 누름수 = new Map();
  const 첫갈래별 = new Map(값.갈래차례.map(갈래 => [갈래, { 갈래, 문의: 0, 앱받기: 0 }]));
  let 마지막 = 0, 앞사람 = 0, 유효줄 = 0, 다시연쪽 = 0;
  const 칸날 = Array.from({ length: Math.max(날수 * 2, 날수 + 최소비교일) }, (_, i) => 한국날(지금 - i * 하루, 시간대분));
  const 칸줄 = Array(칸날.length).fill(0);
  for (const r of 줄들) {
    마지막 = Math.max(마지막, r.시각);
    const 며칠전 = -Math.floor((r.시각 - 오늘0시) / 하루);
    if (며칠전 >= 0 && 며칠전 < 칸줄.length) 칸줄[며칠전]++;
    if (r.시각 >= 앞시작 && r.시각 < 앞끝 && 사람방문인가(r)) 앞사람++;
    if (!(r.시각 >= 시작 && r.시각 < 끝)) continue;
    유효줄++;
    if (r.기록 === 값.기록.들어옴) {
      들어옴.push(r);
      if (r.다시연쪽) 다시연쪽++;
    } else if (r.기록 === 값.기록.떠남) 떠남.push(r);
    else if (r.기록 === 값.기록.누름 && 값.누른것.includes(r.누른것)) {
      누름수.set(r.누른것, (누름수.get(r.누른것) || 0) + 1);
      const 첫갈래 = 첫갈래별.get(값.갈래표[r.처음들어온곳]);
      if (!첫갈래) continue;
      if (값.문의묶음.includes(r.누른것)) 첫갈래.문의++;
      if (값.앱받기묶음.includes(r.누른것)) 첫갈래.앱받기++;
    }
  }
  const 사람 = 들어옴.filter(사람방문인가);
  const 갈래수 = new Map(값.갈래차례.map((g) => [g, 0]));
  const 날마다 = Array.from({ length: 날수 }, (_, i) => ({ 날: 한국날(시작 + i * 하루, 시간대분), 수: 0 }));
  for (const r of 사람) {
    const g = 값.갈래표[r.들어온곳];
    if (g) 갈래수.set(g, 갈래수.get(g) + 1);
    날마다[Math.floor((r.시각 - 시작) / 하루)].수++;
  }

  // 급증 — 남이 공개 설문지에 줄을 넣었을 수 있다. 「지난 날수」 칸의 날마다, 그 날의 줄 수를 칸줄의 다른 날(날수 7이면 13일)의
  // 가운데값과 견준다. 가운데값의 5배와 20줄을 함께 넘는 날이 칸 안에 있는 동안 계속 알린다. 모으기가 도는 날만 보면
  // 전날 넣은 줄이 빠지고, 평균으로 견주면 그 줄이 다음 문턱을 올린다(설계 검토 2차 P2).
  // 2026-12-04 근본 수정: 켠 날 앞의 0줄은 「방문 없음」이 아니라 「안 잼」이라 비교에서 뺀다(11-18 오탐).
  // 켠 뒤 비교할 날이 최소비교일보다 적은 동안에는 평소를 모르므로 초기급증문턱으로만 본다(평소 0).
  let 급증 = null;
  const { 날: 켠날, 시각: 켠때 } = 켠날읽기(옵션.켠날, 칸날[0], 시간대분);
  for (let i = 0; i < 날수; i++) {
    if (켠날 && 칸날[i] < 켠날) continue;
    const 다른 = 칸줄.filter((_, j) => j !== i && (!켠날 || 칸날[j] >= 켠날)).sort((a, b) => a - b);
    const 초기 = 켠날 !== null && 다른.length < 최소비교일;
    const 평소 = 초기 ? 0 : 다른[Math.floor((다른.length - 1) / 2)];
    const 넘음 = 초기 ? 칸줄[i] >= 초기급증문턱 : 칸줄[i] > Math.max(20, 평소 * 5);
    if (넘음 && (!급증 || 칸줄[i] > 급증.줄)) 급증 = { 날: 칸날[i], 줄: 칸줄[i], 평소 };
  }

  // 켠 지 7일이 안 됐으면 그 앞은 센 적이 없다 — 앞 7일과 견주지 않고, 화면에 켠 날을 밝힌다
  const 덜참 = 켠때 != null && 켠때 > 시작;
  const 방문 = {
    상태: '됨', 까닭: 덜참 ? `방문 기록은 ${Number(켠날.slice(5, 7))}월 ${Number(켠날.slice(8, 10))}일에 켰습니다. 그 앞은 세지 않았습니다.` : null,
    켠날,
    마지막기록: 마지막 ? new Date(마지막).toISOString() : null,
    사람: 사람.length,
    앞사람: 켠때 != null && 켠때 > 앞시작 ? null : 앞사람,
    본쪽: 들어옴.length,
    유효줄,
    갈래: 값.갈래차례.map((이름) => ({ 이름, 수: 갈래수.get(이름) })),
    들어온곳: 세기(사람, 들어온곳표시).slice(0, 6),
    첫쪽: 세기(사람, (r) => r.쪽).slice(0, 3).map(({ 이름, 수 }) => ({ 쪽: 이름, 이름: 값.쪽이름(이름), 수 })),
    날마다,
    AI방문: 갈래수.get('AI 답변'),
    다시연쪽,
    버림: 옵션.버림 || 0,
    버림까닭: 옵션.버림까닭 || {},
    시각미상: 옵션.시각미상 || 0,
    급증,
  };

  // 쪽: 본 수 많은 차례로 다섯. 비율은 떠남 줄이 5개 이상인 쪽만.
  const 쪽들 = 세기(들어옴, (r) => r.쪽).slice(0, 5).map(({ 이름: 쪽, 수: 본수 }) => {
    const 이쪽떠남 = 떠남.filter((r) => r.쪽 === 쪽);
    const 충분 = 이쪽떠남.length >= 5;
    return {
      쪽, 이름: 값.쪽이름(쪽), 본수, 떠남수: 이쪽떠남.length,
      머문시간: 충분 ? 가운데구간(이쪽떠남.map((r) => r.머문시간), 값.머문시간) : null,
      끝까지: 충분 ? 비율(이쪽떠남.filter((r) => r.내려본곳 === '끝까지').length, 이쪽떠남.length) : null,
      떠남비율: 충분 ? 비율(이쪽떠남.filter((r) => r.다음 && r.다음 !== 값.다음.안).length, 이쪽떠남.length) : null,
    };
  });
  const 쪽 = { 상태: '됨', 까닭: null, 쪽들 };

  // 행동: 누름 줄을 뜻 묶음으로
  const 묶음 = (이름들) => {
    const 나눔 = 이름들.map(이름 => ({ 이름, 수: 누름수.get(이름) || 0 }));
    return { 합: 나눔.reduce((합, 칸) => 합 + 칸.수, 0), 나눔 };
  };
  const 문의 = 묶음(값.문의묶음), 앱받기 = 묶음(값.앱받기묶음);
  const 처음들어온곳별 = [...첫갈래별.values()].filter(x => x.문의 || x.앱받기);
  const 행동 = {
    상태: '됨', 까닭: null, 문의, 앱받기,
    // 비율은 사람 방문이 기준을 넘을 때만 — 분자는 누른 횟수라 방문이 적으면 한 사람의 손놀림이 큰 비율로 보인다
    문의비율: 사람.length >= 값.비율기준 ? 비율(문의.합, 사람.length) : null,
    앱받기비율: 사람.length >= 값.비율기준 ? 비율(앱받기.합, 사람.length) : null,
    처음들어온곳별,
  };
  return { 방문, 쪽, 행동 };
}

/**
 * 홈 「어떤 일로 오셨어요?」 시트(설문지 「synk.im 방문 목적(익명)」)의 줄 → 요약의 목적 칸.
 * 셈은 시트 「요약」 탭과 같다: 방문 = 칸을 고름 + 고르지 않고 내려감, 고른 방문 = 칸을 고름 + 내려갔다가 칸을 고름.
 * 꼬리표 qa · launch-check · self와 「빼기」 칸에 글이 있는 줄은 뺀다.
 */
function 목적셈(줄들, 옵션 = {}) {
  const 지금 = +(옵션.지금 || new Date());
  const 날수 = 옵션.날수 || 7;
  const 시간대분 = 옵션.시간대분 ?? 540;
  const 시작 = 지금 - 날수 * 하루;
  const 줄 = 줄들.map((r) => ({ 시각: 시각읽기(r['타임스탬프'], 시간대분), 결정: 글(r['결정']), 칸: 글(r['고른 칸']), 꼬리표: 글(r['링크 꼬리표']).toLowerCase(), 빼기: 글(r['빼기']) }))
    .filter((r) => r.시각 != null && r.시각 >= 시작 && r.시각 < 지금 && !r.빼기 && !값.뺄꼬리표.includes(r.꼬리표));
  const 방문 = 줄.filter((r) => r.결정 === '칸을 고름' || r.결정 === '고르지 않고 내려감').length;
  const 고른 = 줄.filter((r) => (r.결정 === '칸을 고름' || r.결정 === '내려갔다가 칸을 고름') && r.칸);
  return { 상태: '됨', 까닭: null, 방문, 고른방문: 고른.length, 고른칸: 세기(고른, (r) => r.칸) };
}

module.exports = { 하루, 열쇠들, 판들, 시각읽기, 한국날, 줄들읽기, 방문줄, 방문줄들, 마감판독, 방문셈, 화면별행동, 파는쪽행동, 대표행동, 목적셈, 가운데구간, 세기, 비율 };
