'use strict';

// 한국 시각 월요일 0시 마감. --어제까지 는 마감일만 바꾸며 두 모드 모두 14일 자료가 필요하다.
const { 하루, 한국날, 줄들읽기, 방문줄들 } = require('./방문셈.js');
const { 문의묶음 } = require('./값.js');
const 종류 = new Map([
  ['/studio/', '작품'], ['/en/studio/', '작품'],
  ['/studio/fit/', '진단'], ['/en/studio/fit/', '진단'],
  ['/guides/ai-video-ad-cost/', '비용안내'],
]);

function 마감시각(now, 어제까지 = false) {
  const 오늘 = Date.parse(한국날(now) + 'T00:00:00+09:00');
  return 오늘 - (어제까지 ? 0 : (new Date(오늘 + 9 * 3600000).getUTCDay() + 6) % 7) * 하루;
}

function 경로(x) {
  if (x.꼬리표 === 'naver-pulse-n13') return '네이버 제작기간 글 링크';
  if (x.꼬리표 === 'go-pulse') return '공용 프로필 링크';
  if (x.꼬리표 === 'youtube-pulse') return '유튜브 게시글 링크';
  return x.들어온곳이름 ? x.들어온곳 + ' ' + x.들어온곳이름 : x.들어온곳;
}

function 방문집계(자료, 시작, 끝) {
  const { 줄들, 행동줄들, 한도초과 } = 자료;
  const 기간안 = x => x.시각 >= 시작 && x.시각 < 끝;
  const 집계 = { 비용안내: 0, 작품: 0, 진단: 0, 의뢰클릭: 0, 기타문의클릭: 0, 진단메모복사: null, 경로별: {} };
  for (const x of 줄들) {
    const 쪽 = 종류.get(x.쪽);
    if (!쪽 || !기간안(x)) continue;
    if (x.기록 === '들어옴' && !x.다시연쪽) {
      집계[쪽]++;
      const 길 = 경로(x);
      const 칸 = 집계.경로별[길] ??= { 비용안내: 0, 작품: 0, 진단: 0 };
      칸[쪽]++;
    } else if (x.기록 === '누름' && 문의묶음.includes(x.누른것)) {
      if (x.누른것 === '광고 의뢰') 집계.의뢰클릭++;
      else 집계.기타문의클릭++;
    }
  }
  const 복사 = 행동줄들.filter(x => 종류.get(x.쪽) === '진단' && 기간안(x));
  // 행동은 첫 수신 전에는 관측 여부를 알 수 없다. 방문이나 문의에 개인별로 연결하지 않는다.
  if (복사.length || 행동줄들.some(x => 종류.get(x.쪽) === '진단' && x.시각 < 시작))
    집계.진단메모복사 = 복사.length;
  for (const [key, n] of 한도초과) {
    const [날, 쪽] = key.split('|');
    if (종류.get(쪽) === '진단' && 날 >= 한국날(시작) && 날 < 한국날(끝))
      집계.복사한도초과 = (집계.복사한도초과 || 0) + n;
  }
  return 집계;
}

function 접수집계(rows, 시작, 끝) {
  let 접수 = 0, 확인필요 = 0;
  const 본것 = new Set();
  for (const r of rows) {
    if (r.상태 === 'draft' || r.상태 === 'writing') continue;
    const t = Date.parse(r.받은때);
    if (!Number.isFinite(t)) throw new Error('접수일 누락');
    if (t < 시작 || t >= 끝) continue;
    if (!r.번호) throw new Error('접수 번호 누락');
    if (본것.has(r.번호)) continue;
    본것.add(r.번호);
    // 보관해도 최초 접수는 유지한다. 시험 의심 건은 영업비서가 별도 대조한다.
    if (/테스트|내부 시험|운영 확인|가상 고객|\b(test|demo|qa)\b|(?:^|[^\p{L}])(?:시험|검증|시연|점검)(?:용|$|[^\p{L}])/iu.test([r.제목, r.고객].join(' '))) 확인필요++;
    else 접수++;
  }
  return { 접수, 확인필요 };
}

function 방문읽기(values, 끝, 지금 = Date.now()) {
  if (!values?.[0]?.includes('타임스탬프') || !values[0].includes('기록')) throw new Error('열 누락');
  const 자료 = 방문줄들(줄들읽기(values));
  let 최근 = 0, 최초 = Infinity;
  for (const x of 자료.줄들) {
    if (x.시각 <= 지금) 최근 = Math.max(최근, x.시각);
    최초 = Math.min(최초, x.시각);
  }
  if (최근 < 끝 - 2 * 하루) throw new Error('방문 수신 지연');
  if (최초 > 끝 - 14 * 하루) throw new Error('방문 수신 기간 부족');
  return 자료;
}

async function 방문(끝) {
  const g = require('./구글.js'), { 시트, 탭 } = require('./설정.json').방문기록;
  const 토큰 = await g.접근토큰(g.열쇠읽기());
  return 방문읽기(await g.시트읽기({ 시트, 탭, 토큰 }), 끝);
}

async function 의뢰() {
  const ws = await require('../작업실예약.js').connect();
  return require('../PULSE의뢰.js').목록(ws);
}

// 외부 오류에는 주소나 고객 정보가 섞일 수 있어 직접 정한 사유만 내보낸다.
function 사유(e, 기본) {
  return ['열 누락', '방문 수신 지연', '방문 수신 기간 부족', '접수일 누락', '접수 번호 누락'].includes(e?.message) ? e.message : 기본;
}

async function 보고(끝, getVisits = 방문, getOrders = 의뢰) {
  const [v, o] = await Promise.allSettled([getVisits(끝), getOrders()]);
  return [0, 7].map(i => {
    const a = 끝 - (i + 7) * 하루, b = 끝 - i * 하루;
    const row = { 부터: 한국날(a), 까지: 한국날(b - 1), 홈페이지: null, 작업실: null };
    if (v.status === 'fulfilled') row.홈페이지 = 방문집계(v.value, a, b);
    else row.방문미확인 = 사유(v.reason, '방문 시트 읽기 실패');
    if (o.status === 'fulfilled') {
      try { row.작업실 = 접수집계(o.value, a, b); } catch (e) { row.접수미확인 = 사유(e, '접수 집계 실패'); }
    } else row.접수미확인 = '작업실 읽기 실패';
    return row;
  });
}

if (require.main === module) {
  보고(마감시각(Date.now(), process.argv.includes('--어제까지'))).then(rows => {
    console.log(JSON.stringify(rows, null, 2));
    if (rows.some(r => !r.홈페이지 || !r.작업실)) process.exitCode = 1;
  }).catch(() => { console.error('펄스 주간 실적 미확인'); process.exitCode = 1; });
}

module.exports = { 마감시각, 방문읽기, 방문집계, 접수집계, 보고 };
