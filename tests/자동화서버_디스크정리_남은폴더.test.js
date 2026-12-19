'use strict';
// 서버준비 스크립트(tools/자동화서버/서버준비.sh)가 까는 디스크 자동 정리가 도중에 멈췄을 때와, 지난 실행이 옮겨 두고 못 지운 폴더를 원장에 적힌 것만 다루는지 본다.
// 12-19 한 파일에 있던 시험을 글자 그대로 옮겼다. 나눈 까닭과 자리는 tests/lib/자동화서버판.cjs 머리에 있다.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { write, 읽, 길, gitBash, 고리셸환경, 정리판, 릴리스, 작업방, 원장자리, 원장줄 } = require('./lib/자동화서버정리판.cjs');

// ---------- 디스크 자동 정리(12-10) ----------

test('12-10 r2 GA1 · Fable P1-1: 다시 확인하는 사이에 TERM으로 멈추면 되돌리고, 원장이 deleting이 된 뒤면 되살리지 않고 다음 실행이 원장을 보고 마저 지운다', { skip: !gitBash() && 'bash 없음' }, (t) => {
  const 판 = (찾기) => {
    const w = 정리판(t);
    for (let i = 0; i < 9; i += 1) w.폴더(`${릴리스}/r${i}`, i + 1);
    const 글 = w.글((s) => { assert.equal(s.split(찾기).length, 2, 찾기); return s.split(찾기).join(`kill -TERM $$\n${찾기}`); });
    const r = spawnSync(gitBash(), [길(write(path.join(w.d, 'gc-term.sh'), 글))], { encoding: 'utf8', env: 고리셸환경() });
    assert.equal(r.status, 1, `TERM으로 멈춘다: ${r.stderr}`);
    return w;
  };
  const 확인중 = 판('  if grep -qxF -e "${d##*/}" -e "${staged##*/}" <<< "$names"; then return 1; fi');
  assert.deepEqual(확인중.남은(릴리스), ['r0', 'r1', 'r2', 'r3', 'r4', 'r5', 'r6', 'r7', 'r8']);
  assert.equal(읽(path.join(확인중.d, 릴리스, 'r5/sub/f.txt')), 'x');
  assert.deepEqual(원장줄(확인중), []);
  const 지우는중 = 판('  chmod -R u+w -- "$1" 2>/dev/null || true');
  const 남은 = 지우는중.남은(릴리스);
  assert.ok(!남은.includes('r5') && 남은.some((x) => /^\.gc-removing-r5-\d+$/.test(x)), String(남은));
  assert.deepEqual(원장줄(지우는중).map((x) => [x[0], x[2]]), [['deleting', 'r5']]);
  지우는중.돌림();
  assert.deepEqual(지우는중.남은(릴리스), ['r0', 'r1', 'r2', 'r3', 'r4'], '다음 실행이 마저 치운다');
  assert.deepEqual(원장줄(지우는중), []);
});

/** 지난 실행이 남긴 원장 줄과 옮긴 폴더를 만든다. 자리 = 바탕 상대 경로, 이름 = 원래 이름, pid = 꼬리 수 */
const 남긴것 = (w, 자리, 상태, 이름, pid, { 폴더 = true } = {}) => {
  const 옮긴 = `.gc-removing-${이름}-${pid}`;
  if (폴더) w.폴더(`${자리}/${옮긴}`, 9);
  fs.mkdirSync(path.dirname(원장자리(w)), { recursive: true });
  fs.appendFileSync(원장자리(w), `${상태}\t${w.R}/${자리}\t${이름}\t${w.R}/${자리}/${옮긴}\n`);
  return 옮긴;
};

test('12-10 r2 GA12 · GA13: 지난 실행의 남은 폴더는 원장에 적힌 것만 다루고, 옮긴 자리를 쓰면 그대로 두며, 운영자가 만든 .gc-* 폴더는 건드리지 않는다', { skip: !gitBash() && 'bash 없음' }, (t) => {
  // deleting 기록
  const 남김 = (준비 = () => {}) => {
    const w = 정리판(t);
    for (let i = 0; i < 3; i += 1) w.폴더(`${릴리스}/r${i}`, i + 1);
    남긴것(w, 릴리스, 'deleting', 'r7', 11);
    남긴것(w, 릴리스, 'deleting', 'r8', 12);
    남긴것(w, 작업방, 'deleting', 'j1', 13);
    준비(w);
    w.돌림();
    assert.deepEqual(w.남은(릴리스).filter((x) => !x.startsWith('.')), ['r0', 'r1', 'r2']);
    const 남은 = [...w.남은(릴리스), ...w.남은(작업방)].filter((x) => x.startsWith('.gc-removing-')).map((x) => x.slice('.gc-removing-'.length));
    return [남은, 원장줄(w).map((x) => x[3].replace(/^.*\/\.gc-removing-/, ''))];
  };
  const 물린 = (이름) => (w) => w.컨테이너('app', { image: 'app:1', running: true, mounts: [['/app', `/${릴리스}/${이름}`]] });
  assert.deepEqual(남김(), [[], []]);
  assert.deepEqual(남김((w) => w.둠('proc/self/mountinfo', `22 1 8:1 / / rw - ext4 /dev/sda1 rw\n30 22 8:1 /src ${w.R}/${릴리스}/.gc-removing-r7-11 rw - ext4 /dev/sda1 rw\n`)), [['r7-11'], ['r7-11']], '마운트된 것은 남기고 원장에도 남긴다(GA10)');
  assert.deepEqual(남김(물린('.gc-removing-r8-12')), [['r8-12'], ['r8-12']], '컨테이너가 옮긴 이름을 물렸다');
  assert.deepEqual(남김(물린('r8')), [['r8-12'], ['r8-12']], '원래 이름만 물렸으면 원장에 남겨 다음에 다시 본다');
  assert.deepEqual(남김((w) => fs.symlinkSync(path.join(w.d, 릴리스, '.gc-removing-r7-11'), path.join(w.d, 'opt/synk/current'), 'junction')), [['r7-11'], ['r7-11']], 'current가 가리킨다');
  for (const 막음 of [(w) => w.둠('units', 'synk-light-swap-a.service loaded active running x\n'), (w) => w.둠('install-locked'), (w) => w.둠('docker-fail')]) {
    assert.deepEqual(남김(막음), [['r7-11', 'r8-12', 'j1-13'], ['r7-11', 'r8-12', 'j1-13']], '배포 · 설치가 돌거나 확인하지 못하면 남긴다');
  }
  // checking 기록
  const 판 = (준비 = () => {}) => {
    const w = 정리판(t);
    for (let i = 0; i < 3; i += 1) w.폴더(`${릴리스}/r${i}`, i + 1);
    남긴것(w, 릴리스, 'checking', 'r-7', 11);
    준비(w);
    w.돌림();
    return w;
  };
  const 고리 = (w, 이름) => fs.symlinkSync(path.join(w.d, 릴리스, 이름), path.join(w.d, 'opt/synk/current'), 'junction');
  const 기본 = ['r0', 'r1', 'r2'];
  const 쓰는곳없음 = 판();
  assert.deepEqual([쓰는곳없음.남은(릴리스), 원장줄(쓰는곳없음)], [기본, []], '쓰는 곳이 없으면 마저 지운다');
  assert.doesNotMatch(쓰는곳없음.부른(), /^mv -T/m, '지울 때 두 번째 이름 바꾸기를 하지 않는다');
  const 복원 = 판((w) => 고리(w, 'r-7'));
  assert.deepEqual(복원.남은(릴리스), ['r-7', ...기본]);
  assert.equal(읽(path.join(복원.d, 'opt/synk/current/sub/f.txt')), 'x');
  const 물림 = (원본) => (w) => w.컨테이너('app', { image: 'app:1', running: true, mounts: [['/app', 원본]] });
  assert.deepEqual(판(물림(`/${릴리스}/r-7`)).남은(릴리스), ['r-7', ...기본], '컨테이너가 원래 이름을 물렸다');
  assert.deepEqual(판((w) => { 고리(w, 'r-7'); 물림('/opt/synk/current')(w); }).남은(릴리스), ['r-7', ...기본], '쓰는 폴더를 알 수 없어도 되돌리기는 한다');
  const 임시고리 = 판((w) => 고리(w, '.gc-removing-r-7-11'));
  assert.deepEqual([임시고리.남은(릴리스), 원장줄(임시고리).map((x) => [x[0], x[2]])], [['.gc-removing-r-7-11', ...기본], [['checking', 'r-7']]], 'current가 임시 이름을 가리키면 그대로 두고 원장에 남긴다(GA10)');
  fs.rmSync(path.join(임시고리.d, 'opt/synk/current'));
  임시고리.돌림();
  assert.deepEqual([임시고리.남은(릴리스), 원장줄(임시고리)], [기본, []], 'GA10: 쓰는 곳이 없어진 다음 회차에 회수한다');
  const 겹침 = 판((w) => { w.폴더(`${릴리스}/r-7`, 1); 고리(w, 'r-7'); });
  assert.deepEqual([겹침.남은(릴리스), 원장줄(겹침).map((x) => [x[0], x[2]])], [['.gc-removing-r-7-11', 'r-7', ...기본], [['checking', 'r-7']]], '원래 이름이 다시 생겼으면 덮지 않고 원장에 남긴다(GA10)');
  // GA13: 원장에 없는 .gc-* 폴더와, 꼴이 틀린 원장 줄이 가리키는 폴더는 건드리지 않는다
  const 운영자 = ['.gc-removing-investigation', '.gc-checking-notes', '.gc-deleting-r9-1', '.gc-deleting-r1-12', '.gc-checking-r-7-11', '.gc-removing-r3-5', '.gc-removing-rx3-5', '.gc-removing-r3-5x'];
  const 밖 = 판((w) => {
    for (const x of 운영자) w.폴더(`${릴리스}/${x}`, 30);
    w.폴더('outside/.gc-removing-r1-5', 1);
    fs.appendFileSync(원장자리(w), [
      `deleting\t${w.R}/${릴리스}\tinvestigation\t${w.R}/${릴리스}/.gc-removing-investigation`,
      `deleting\t${w.R}/${릴리스}\tr1\t${w.R}/outside/.gc-removing-r1-5`,
      `deleting\t${w.R}/${릴리스}\tr9\t${w.R}/${릴리스}/.gc-removing-r3-5`,
      `wiping\t${w.R}/${릴리스}\tr3\t${w.R}/${릴리스}/.gc-removing-r3-5`,
      // GA9: 이름의 「.」이 정규식으로 아무 글자에나 맞으면 안 된다(r.3 줄이 .gc-removing-r3-5와 다른 폴더를 지우지 않는다)
      `deleting\t${w.R}/${릴리스}\tr.3\t${w.R}/${릴리스}/.gc-removing-rx3-5`,
      `deleting\t${w.R}/${릴리스}\tr3\t${w.R}/${릴리스}/.gc-removing-r3-5x`,
    ].join('\n') + '\n');
  });
  assert.deepEqual(밖.남은(릴리스), [...운영자, ...기본].sort());
  assert.ok(fs.existsSync(path.join(밖.d, 'outside/.gc-removing-r1-5/sub/f.txt')));
  assert.deepEqual(원장줄(밖), [], '꼴이 틀린 줄은 디스크를 건드리지 않고 원장에서만 뺀다');
});
