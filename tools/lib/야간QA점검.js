'use strict';
/* 야간QA점검: 아침 점검이 부르는 순수 판정. 자동화 서버가 새벽에 돌린 손님걷기(tools/손님걷기.mjs --전부)의 영수증
 * %LOCALAPPDATA%\synk\nightly-qa\latest.json(받기.cjs가 가져온다)을 읽어, 걷기가 제대로 돌지 못했을 때만 한 줄씩 돌려준다.
 *
 *   야간QA점검({ 경로, 지금, 최대경과시간 = 36 }) → { 상태: '미실행' | '정상' | '문제' | '깨짐', 문제: [글…], ranAt, summary }
 *
 *   걷기가 찾은 흠은 여기서 말하지 않는다. 고침 회차(tools/ci고침감시.js)가 맡아 고치고, 그 결과를 아침 점검이 따로 싣는다.
 *   캡처는 서버에 남으니, 이 PC에서 보려면 그 주소를 손님걷기 --바뀐쪽으로 다시 걷는다.
 */
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { 영수증흠들 } = require('./걷기흠.cjs');

const 기본경로 = () => path.join(process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local'), 'synk', 'nightly-qa', 'latest.json');
const 느림경보수 = 3;
const 몇줄 = (들, n) => `${들.slice(0, n).map((x) => String(x).slice(0, 160)).join(' / ')}${들.length > n ? ` 외 ${들.length - n}` : ''}`;

function 야간QA점검({ 경로 = 기본경로(), 지금 = Date.now(), 최대경과시간 = 36 } = {}) {
  let 글;
  try { 글 = fs.readFileSync(경로, 'utf8'); } catch (e) {
    if (e.code === 'ENOENT') return { 상태: '미실행', 문제: [] };
    return { 상태: '깨짐', 문제: [`새벽 손님 걷기의 결과를 읽지 못했습니다(${e.code || '오류'})`] };
  }
  let v;
  try { v = JSON.parse(글); } catch { v = null; }
  if (v?.schema !== 'synk-nightly-qa/v1' || !v.summary) return { 상태: '깨짐', 문제: ['새벽 손님 걷기의 결과 파일이 깨져 있습니다'] };
  const { slowCount = 0, late = 0 } = v.summary, 문제 = [];
  if (!영수증흠들(v)) 문제.push('새벽 손님 걷기가 찾은 흠 목록이 깨져 있어 고치는 회차가 맡지 못했습니다');
  const 지난시간 = (new Date(지금) - Date.parse(v.ranAt)) / 3_600_000;
  if (!(지난시간 <= 최대경과시간)) 문제.push(`새벽 손님 걷기가 ${Number.isFinite(지난시간) ? `${Math.floor(지난시간)}시간째` : '언제부터인지 모르게'} 새 결과를 내지 않았습니다`);
  if (v.server?.length) 문제.push(`세 번 다시 열어도 답이 없는 주소 ${v.server.length}곳: ${몇줄(v.server, 2)}`);
  if (late > 0) 문제.push(`날마다 걸어야 할 파는 길 ${late}칸을 이틀 넘게 걷지 못했습니다. 서버의 nightly-qa 시간과 메모리가 모자랍니다`);
  if (slowCount >= 느림경보수) 문제.push(`여는 데 오래 걸린 손님 화면 ${slowCount}곳`);
  return { 상태: 문제.length ? '문제' : '정상', 문제, ranAt: v.ranAt, summary: v.summary };
}

module.exports = { 야간QA점검, 기본경로, 느림경보수 };
