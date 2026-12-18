'use strict';
/* 훅 지켜봄 — 관련시험 몰이가 찾는 판(빼고 돌기)에만 --require로 싣는 preload (12-17, 4회차 교차 검수).
 *
 * 왜: 찾는 판은 서버 TAP에 찍힌 이름을 모두 빼고 돌아 서버에 흔적이 없는 시험만 찾는다. 그 판에서도 node:test 훅은 돌지만 앞 시험이 남길 상태 없이
 *   돌아, 그 상태에서만 깨지는 윈도우 훅을 통과로 지나간다(3회차 GPT GA1 · GA2). 훅을 거는 파일을 글로만 가리면(서버못본시험.cjs 훅있나) 모듈 이름을
 *   상수에 담아 부르는 꼴처럼 늘 한 꼴이 더 남는다(4회차 GPT GA1~GA3). 훅은 어떤 길로 얻었든 node:test가 내보내는 before · after · beforeEach ·
 *   afterEach(test와 it은 모듈 그 자체라 test.before도 같은 함수다)나 getTestContext()가 돌려주는 맥락의 메서드로 건다. 그래서 그 넷을 감싸 불리면 적고,
 *   getTestContext()가 맥락을 돌려주면 그것도 적는다. 찾는 판에서는 시험 몸이 돌지 않으니 맥락을 얻는 곳은 맨 위나 묶음 몸이고, 묶음 몸에서 얻은 맥락의
 *   before도 그 판에서 돈다. describe · suite의 콜백이 받는 인자와 this에는 훅 메서드가 없다(Node 26.13에서 확인).
 * 기록: 감싸기를 마치면 「실림」, 훅이 걸릴 때마다 「훅 <이름>」, 그 프로세스가 끝날 때(exit) 「끝 <걸린 수>」를 한 줄씩 적는다. 기록 파일은 시험이
 *   돌기 전에 열어 두고 그때 받아 둔 fs.writeSync로만 쓴다 — 시험이 fs의 메서드를 가짜로 바꾸거나 작업 폴더를 옮겨도 같은 파일에 같은 수가 남는다
 *   (1회차 GPT GA1 · 카본 A4). 몰이는 「실림」마다 「끝 0」이 있고 다른 줄이 없을 때만 찾는 판을 믿는다. 끝 줄을 못 남겼으면(처리기를 지웠거나 강제로
 *   죽었다) 파일 전체다.
 * 어디에: 실행기(`node --test`)도 같은 --require를 싣고 그 argv[1]도 시험 파일이라, execArgv에 --test가 있는 실행기는 건너뛰고 그 시험 파일을 도는
 *   자식만 본다. 시험이 띄운 다른 스크립트는 argv[1]이 달라 보지 않는다.
 * 못 적으면: 적기가 던져 그 파일의 판이 깨지고(종료 0 아님) 몰이가 파일 전체를 돈다. 감쌀 것이 함수가 아니거나(Node가 바뀜) 바꿀 수 없으면 「실림」을
 *   적지 않거나 던진다 — 어느 쪽이든 파일 전체다.
 * 못 보는 것: 찾는 판이 끝난 뒤에야 거는 훅(unref한 타이머 따위), 이보다 먼저 실린 다른 preload가 미리 받아 둔 훅 함수, 훅이 아닌 처리기와 타이머가
 *   앞 시험 상태에 기대는 것.
 */
const path = require('node:path');

const 기록 = process.env.SYNK_HOOK_WATCH, 대상 = process.env.SYNK_HOOK_WATCH_FILE;
const 실행기 = process.execArgv.some((a) => a === '--test' || a.startsWith('--test='));
const 같은곳 = (가, 나) => {
  const [ㄱ, ㄴ] = [path.resolve(가), path.resolve(나)];
  return process.platform === 'win32' ? ㄱ.toLowerCase() === ㄴ.toLowerCase() : ㄱ === ㄴ;
};

if (기록 && 대상 && !실행기 && process.argv[1] && 같은곳(process.argv[1], 대상)) {
  // 시험이 돌기 전에 받아 둔다 — 시험이 fs.writeSync를 바꿔도 이 함수는 그대로다(writeSync는 내보낸 다른 fs 메서드를 부르지 않는다)
  const { openSync, writeSync } = require('node:fs');
  const 시험 = require('node:test');
  const 훅 = ['before', 'after', 'beforeEach', 'afterEach'];
  if ([...훅, 'getTestContext'].every((이름) => typeof 시험[이름] === 'function')) {
    const 자리 = openSync(path.resolve(기록), 'a');
    const 적기 = (줄) => { writeSync(자리, `${줄}\n`); };
    let 걸림 = 0;
    for (const 이름 of 훅) {
      const 원래 = 시험[이름];
      시험[이름] = function (...인자) { 걸림++; 적기(`훅 ${이름}`); return Reflect.apply(원래, this, 인자); };
    }
    const 맥락 = 시험.getTestContext;
    시험.getTestContext = function (...인자) {
      const 얻음 = Reflect.apply(맥락, this, 인자);
      if (얻음) { 걸림++; 적기('훅 getTestContext'); }
      return 얻음;
    };
    // ESM의 import { before } from 'node:test'도 감싼 함수를 받게 한다
    require('node:module').syncBuiltinESMExports();
    process.on('exit', () => 적기(`끝 ${걸림}`));
    적기('실림');
  }
}
