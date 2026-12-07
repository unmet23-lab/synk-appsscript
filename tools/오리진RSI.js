#!/usr/bin/env node
'use strict';
/**
 * 오리진 RSI v2 명령(docs/오리진/설계_RSI_v2.md 3 · 4단계). 규칙은 tools/lib/오리진RSI.js에 있고 AI를 부르지 않는다.
 *
 *   node tools/오리진RSI.js 사전채점 [--부서 <부서>] [--상위 10] [--판 <폴더>] [--수집함 <폴더>] [--원천 <폴더>] [--자산 <폴더>] [--json]
 *     모인 근거를 점수로 줄 세운다. 읽기만 한다.
 *   node tools/오리진RSI.js 요청발행 <id> [--판 <폴더>] [--요청 <파일>] [--큐 <파일>] [--실행] [--json]
 *     장이 「기획됨」에 설 때 걸릴 근거를 수집 요청으로 낸다. --실행이 없으면 미리 보기다. --요청과 --큐는 늘 짝으로 주고(같은 파일이면 거절), 판을 다른 폴더로 주면 꼭 함께 줘야 쓴다.
 *   node tools/오리진RSI.js 쿼터 [--판 <폴더>] [--일수 14] [--개편일 YYYY-MM-DD] [--json]
 *     개편일(기본 2026-12-07) 뒤 최근 작업과 살아 있는 공유 선점에서 ALL(옛 「전체」)과 부서가 차지한 수, ALL 25% 상한에 걸려 다음에 부서 장을 앞세울지를 보인다.
 * 부서는 tools/lib/부서정의.cjs의 6영문 키(ARTIST · CONTENTS · ACADEMY · LIFE · MARKETING · SHIFT)다. 옛 키 LAB · PATH도 --부서로 받아 새 키로 읽는다.
 * 끝 코드: 0 됨 · 1 다른 쪽이 잠갔다 · 2 쓰임 틀림이나 오류.
 * 시험: node --test tests/오리진RSI.test.js
 */
const path = require('node:path');
const RSI = require('./lib/오리진RSI.js');
const 판 = require('./오리진판.js');
const 부서정의 = require('./lib/부서정의.cjs');
const 선점 = require('./lib/오리진선점.cjs');

const 쓰임 = `쓰임:
  node tools/오리진RSI.js 사전채점 [--부서 <${부서정의.부서들.join('|')}>] [--상위 10] [--판 <폴더>] [--수집함 <폴더>] [--원천 <폴더>] [--자산 <폴더>] [--json]
  node tools/오리진RSI.js 요청발행 <id> [--판 <폴더>] [--요청 <파일>] [--큐 <파일>] [--실행] [--json]
  node tools/오리진RSI.js 쿼터 [--판 <폴더>] [--일수 14] [--개편일 YYYY-MM-DD] [--json]`;
const 허용 = {
  사전채점: ['부서', '상위', '판', '수집함', '원천', '자산', 'json'],
  요청발행: ['판', '요청', '큐', '실행', 'json'],
  쿼터: ['판', '일수', '개편일', 'json'],
};

function 인자읽기(argv) {
  const [명령, ...나머지] = argv;
  if (!Object.hasOwn(허용, 명령 ?? '')) throw new RSI.RSI오류(쓰임);
  const o = {}, 위치 = [];
  for (let i = 0; i < 나머지.length; i += 1) {
    if (!나머지[i].startsWith('--')) { 위치.push(나머지[i]); continue; }
    const 이름 = 나머지[i].slice(2);
    if (!허용[명령].includes(이름) || Object.hasOwn(o, 이름)) throw new RSI.RSI오류(`모르는 인자: ${나머지[i]}\n${쓰임}`);
    if (이름 === 'json' || 이름 === '실행') { o[이름] = true; continue; }
    const 값 = 나머지[i += 1];
    if (!값 || 값.startsWith('--')) throw new RSI.RSI오류(`--${이름}의 값이 없다\n${쓰임}`);
    o[이름] = 값;
  }
  for (const 이름 of ['상위', '일수']) {
    if (o[이름] === undefined) continue;
    if (!/^[1-9]\d{0,3}$/.test(o[이름])) throw new RSI.RSI오류(`--${이름}은 1 이상 정수다`);
    o[이름] = Number(o[이름]);
  }
  if (o.개편일 !== undefined && RSI.날ms(o.개편일) === null) throw new RSI.RSI오류(`--개편일은 YYYY-MM-DD다: ${o.개편일}`);
  if (o.부서 !== undefined) o.부서 = 부서정의.옛부서정규화(o.부서) ?? o.부서;
  if (o.부서 !== undefined && !RSI.부서들.includes(o.부서)) throw new RSI.RSI오류(`모르는 부서: ${o.부서}`);
  if (위치.length !== (명령 === '요청발행' ? 1 : 0)) throw new RSI.RSI오류(쓰임);
  return { 명령, id: 위치[0], 옵션: o };
}

const 저장소 = () => path.resolve(__dirname, '..');
const 기본수집함 = () => path.join(판.저장소뿌리(), 'docs', '오리진', '수집함');

function 요청발행(id, o) {
  RSI.요청경로검사({ 요청: o.요청, 큐: o.큐 });
  const 폴더 = 판.판폴더({ 폴더: o.판 });
  const 장 = 판.판읽기({ 폴더 }).find((x) => x.id === id);
  if (!장) throw new RSI.RSI오류(`그런 장이 없다: ${id}`);
  const 막음 = RSI.공용요청막음({ 판폴더: 폴더, 기본판폴더: path.join(저장소(), 'docs', '오리진', '판'), 요청: o.요청, 큐: o.큐 });
  if (막음 && o.실행) throw new RSI.RSI오류(막음);
  const 걸림들 = 판.RSI판정(장, { 대상상태: '기획됨' });
  const r = RSI.요청발행({
    장, 걸림들, 요청파일: path.resolve(o.요청 || path.join(기본수집함(), '요청.md')), 큐파일: path.resolve(o.큐 || path.join(기본수집함(), '맞춤요청.json')),
    지금ms: 판.지금ms(), 실행: o.실행 === true, 판폴더: 폴더, 수집함폴더: 기본수집함(), 장풀기: 판.장풀기,
  });
  return { ...r, 걸림: 걸림들 };
}

function 쿼터(o) {
  const 폴더 = 판.판폴더({ 폴더: o.판 });
  const 장들 = 판.판읽기({ 폴더 });
  const 새 = 장들.filter((x) => x.머리.상태 === '기획됨').map((장) => ({ 장 }));
  const 지금 = 판.지금ms();
  const 선점들 = 선점.선점목록({ dbPath: 판.선점원장({ 폴더 }), nowMs: 지금 });
  const { 배분 } = RSI.슬롯배분정렬(새, 장들, { 지금ms: 지금, 기간일수: o.일수 || 14, 개편일: o.개편일, 선점들 });
  // 앞세울지는 기획됨 장의 섞임과 상관없이 숫자로도 보인다(ALL을 하나 더 집으면 25%를 넘는가).
  return { 일수: o.일수 || 14, ...배분, 부서먼저: 배분.allQuotaExceeded };
}

const 후보글 = (x, i) => `  ${i + 1}. [${x.부서}] ${x.제목}: ${x.점수}점, ${x.근거상태}${x.유호님결정 ? `, ${x.유호님결정}` : ''}\n     ${x.출처}`;
function 글로(명령, r) {
  if (명령 === '사전채점') {
    return [`최신 스냅샷 순번 ${r.최신순번 ?? '없음'}${r.불량스냅샷 ? `, 쓰지 않은 스냅샷 ${r.불량스냅샷}개` : ''}`, `뺀 것: ${Object.entries(r.제외).map(([k, n]) => `${k} ${n}`).join(', ')}`,
      '', `구현가능 ${r.전체.구현가능}`, ...(r.구현가능.length ? r.구현가능.map(후보글) : ['  없음']),
      '', `조사필요 ${r.전체.조사필요}`, ...(r.조사필요.length ? r.조사필요.map(후보글) : ['  없음'])].join('\n');
  }
  if (명령 === '요청발행') {
    if (r.건너뜀) return `내지 않았다: ${r.까닭}`;
    return [r.실행 ? '요청을 냈다' : '미리 보기(쓰지 않았다. 쓰려면 --실행)', ...r.발행.map((x) => `  + ${x.질문}`), ...r.대기.map((x) => `  기다림(부서마다 둘까지): ${x.질문}`),
      ...r.이미열림.map((x) => `  이미 열림: ${x.질문}`), ...r.수동마감.map((x) => `  사람이 닫음: ${x.질문}`), ...(r.풀린것.length ? [`  이미 풀려 내지 않음: ${r.풀린것.join(', ')}`] : []), ...r.장끝남.map((x) => `  장이 집혔거나 끝나 닫음: ${x.질문}`), ...(r.고칠것.length ? [`  장을 고쳐 풀 것: ${r.고칠것.join(', ')}`] : [])].join('\n');
  }
  return [`최근 ${r.일수}일 작업 ${r.최근총수}장: ${Object.entries(r.부서별최근수).map(([k, n]) => `${k} ${n}`).join(', ')}`,
    r.부서먼저 ? 'ALL 25% 상한에 걸렸다. 다음 자리는 부서 장이 먼저다(차례 1인 ALL 장은 맨 앞의 하나만 제 자리를 지킨다)' : '다음 자리는 차례대로다', `지금 판: ${r.사유}`].join('\n');
}

function main(argv = process.argv.slice(2)) {
  try {
    const { 명령, id, 옵션 } = 인자읽기(argv);
    const r = 명령 === '사전채점' ? RSI.후보사전채점({ ...옵션, 판: 판.판폴더({ 폴더: 옵션.판 }) }) : 명령 === '요청발행' ? 요청발행(id, 옵션) : 쿼터(옵션);
    console.log(옵션.json ? JSON.stringify(r, null, 2) : 글로(명령, r));
    return 0;
  } catch (e) {
    console.error(e.코드 ? e.message : `오리진 RSI 실패: ${e.message}`);
    return e.코드 || 2;
  }
}

module.exports = { 인자읽기, 요청발행, 쿼터, main };
if (require.main === module) process.exitCode = main();
