#!/usr/bin/env node
'use strict';
/* 영상 관문 대조 — 다시 검수 결과.json을 그 앞의 결과 파일들과 맞대어, 검수자가 옮겨 적은 지난 등급 · 번호가 맞는지와
 * 열려 있던 P0 · P1이 확인 없이 사라지지 않았는지 본다(2026-11-17).
 *
 * 왜: 영상 관문 워크플로(.claude/workflows/video-gate.js)는 파일을 읽지 못한다. 그래서 다시 검수에서 지난 지적의 번호 · 등급은
 *   다시 본 검수 에이전트가 지난 결과.json을 읽고 답에 옮겨 적는다. 컷 판정은 그 등급으로 갈린다(P0 · P1 「그대로」만 컷 판정에 든다).
 *   11-17 두 편의 다시 검수 세 번을 대조하니 100줄 가운데 4줄이 지난 결과와 달랐다. P2를 P1로 올려 적은 줄은 반박 없이 컷 판정에 들어갔고,
 *   P1을 P2로 낮춰 적은 줄은 「P2 · P3」 칸으로 빠진다. 이 도구는 그 줄을 찾아 알린다. 검수자를 부르지 않고 파일만 읽는다.
 *
 *   node tools/영상관문대조.js <다시 검수 결과.json> [--앞결과 <지난 결과.json>] [--순환] [--json]
 *   판폴더가 기록된 다시 회차는 컷별 회차 수와 같은 화면의 승급을 함께 낸다. 옛 결과도 --순환으로 같은 표를 본다.
 *   node tools/영상관문대조.js <다시 검수 결과.json> --적기 "<이름>=고쳐짐:<본 것>" [--적기 "<이름>=그대로:<본 것>" …]
 *
 *   node tools/영상관문대조.js <마감 결과.json> [--직시청차단] [--직시청확인 "W1@<지문앞8자리>=확정|기각:<까닭>" …]
 *   마감 회차는 판/모션색/결과.json(0토큰 모션색연속성)과 직시청_결과.json(네이티브 MP4 직시청)이 있으면, 그 증거가 지금 납품 후보 MP4
 *   (결과.json 「최종」 파일의 SHA-256, 파일이 없으면 판/판목록.json 「최종지문」)를 잰 것인지 해시로 대조한다. 어긋나거나 깨졌거나
 *   직시청이 실제 시청이 아니면(드라이런 · watched 아님 · 무효 답) 끝 코드 2다. 직시청 P0 · P1은 「W1@a1b2c3d4」 꼴(번호@지적지문 앞 8자리)로 찍고,
 *   검수 세션이 --직시청확인으로 확정 · 기각을 적는다(첫 관문 결과에도 적는다). 지문 태그가 없는 맨 「W1=」은 받지 않는다(GA6 — 재시청으로
 *   번호가 뒤바뀌어도 엉뚱한 지적에 적지 않는다). 「고쳐짐」은 없다(GA9 — 결함 수정은 재렌더 · 재시청으로만 풀린다). 확정은 끝 코드 2, 기각은 닫힘.
 *   판정은 그 직시청의 영상 해시와 지적 지문(범주 · 등급 · 구간 · 컷 · 근거)에 묶인다 — 다시 시청해 W1이 다른 지적이 되면 옛 기각은 쓰지 않는다(GC1).
 *   확정은 fail-closed로 이어진다(GA1) — 같은 MP4에서 관찰 문구만 달라져 다시 나온 같은 결함(범주 · 등급 · 컷이 같고 구간이 ±0.5초 안에서 겹침)도 확정으로 막는다.
 *   모션색 증거는 판/모션색/결과.json · 모션색/결과.json이 없으면 판/판목록.json 「모션색」 칸으로 대조한다(GA2).
 *   재렌더 · 재시청한 MP4에서 결함이 사라지면 새 직시청 결과만으로 풀린다(GC7). 기준 해시가 없는데 증거가 있으면 끝 코드 2(GC2).
 *   --적기 · --직시청확인은 결과.json.lock.sqlite OS 잠금 안에서 함께 검증한 뒤 한 번에 원자적으로 쓴다(GC6 · GC8).
 *   판정이 없는 P0 · P1은 기본(관찰 모드)에서 [직시청 관찰 경고]로 크게 찍기만 하고, --직시청차단(또는 SYNK_직시청차단=1)이면 끝 코드 2다.
 *   두 파일 모두 없고 결과.json에 「직시청확인」도 없으면 출력과 끝 코드는 예전 그대로다.
 *   마감_20261217-0000부터 같은 납품본의 천장 비교(견줌 또는 최상급. 2026-12-24까지 만든 맞대결 기록도 받는다)와 AE 마감 매니페스트를 대조한다.
 *   구판도 --천장차단(SYNK_천장차단=1), --vfx차단(SYNK_VFX차단=1)으로 각 검사를 강제한다.
 *   --고단가관문건너뜀 또는 SYNK_고단가마감관문=끔은 새 두 검사만 끈다.
 *
 *   대조는 읽기만 한다. --적기만 그 결과.json의 「다시결과」에 줄을 더한다(--직시청확인은 「직시청확인」에 줄을 더한다). 검수 세션이 「넣을 것」 · 「다시 보지 않은 것」을 직접 보고 정한 것을 남기는 길이다.
 *   이름은 이 도구가 찍은 그대로 적는다(「지난 F12」 꼴). 「그대로」로 적은 줄은 컷 판정에 들어간 줄이 되어 다음 다시 검수자가 넘겨받고,
 *   「고쳐짐」으로 적은 줄은 그 지적을 닫는다(같은 회차에 검수자의 「그대로」 줄이 있으면 닫히지 않는다). 열린 P0 · P1에만 적을 수 있다.
 *
 * 보는 법: 결과.json의 「앞결과」 칸을 따라 첫 관문까지 거슬러 올라가 결과 파일의 사슬을 읽는다(바로 앞 결과가 다른 자리에 있으면 --앞결과).
 *   사슬이 곧 장부다. 어느 관문에서 P0 · P1로 유지 · 확인된 지적은, 뒤 관문의 「다시결과」에 「고쳐짐」 줄이 생길 때까지 열린 지적이다.
 *   「그대로」 줄이 있거나 아무 줄이 없으면 계속 열려 있다. 그래서 한 회차에서 등급이 낮춰 적혔거나 검수자가 답하지 않았어도 지적을 잃지 않는다.
 *   지적의 이름은 표와 같은 꼴이다. 바로 앞 관문의 지적은 「지난 F12」, 한 번 더 앞 관문의 지적은 「지난 지난 F12」다.
 *
 * 알리는 것
 *   - 넣을 것: 열린 P0 · P1인데 이번에 낮춰 적혀 컷 판정에서 빠진 「그대로」 줄. 그 컷의 할 일에 넣는다.
 *   - 따져 볼 것: 처음 나온 관문에서 P2 · P3(또는 기각)인데 올려 적혀 컷 판정에 들어간 「그대로」 줄. 반박을 거치지 않은 P1이다.
 *     검수 세션이 근거 그림을 열어 P1이 맞는지 정하고, 아니면 그 컷의 할 일에서 뺀다.
 *   - 번호를 확인할 것: 「지난」 칸의 번호가 지난 결과에 없는 줄, 번호 꼴이 다른 줄(지난 결과의 「다시결과」에서 온 지적은 「지난 F12」로 적혀야 한다).
 *   - 다시 보지 않은 것: 열린 P0 · P1이 이번 판의 컷에 걸려 있는데 이번 「다시결과」에 그 지적의 줄이 없다. 검수 세션이 그 컷을 직접 본다.
 *     「고쳐짐」 줄이 생기기 전에는 다음 회차에도 다시 알린다.
 *   - 이번 판에 없는 열린 지적: 열린 P0 · P1인데 그 컷이 이번 판에 없었다. 틀린 것은 아니고, 아직 남은 일이다(끝 코드를 바꾸지 않는다).
 *   - 참고: 컷 판정은 그대로인데 등급 · 고칠곳이 처음 나온 관문과 다른 「그대로」 줄.
 * 못 가리는 것: 11-17 전에 나온 결과는 지난 결과의 「다시결과」에서 넘어온 지적도 「지난 」 없이 적었다. 그 번호가 지난 결과의 새 지적 번호와 겹치면
 *   새 지적으로 읽는다(가릴 길이 없다). 그런 줄은 「다시 보지 않은 것」으로 한 번 더 나오니 검수 세션이 「무엇」을 읽어 정한다.
 * 끝 코드: 0 넣을 것 · 따져 볼 것 · 번호를 확인할 것 · 다시 보지 않은 것이 없고 사슬을 첫 관문까지 읽음 · 2 볼 것이 있거나 사슬이 끊김 · 1 입력 오류. 시험: node --test tests/영상관문대조.test.js
 *
 * 견줌과 귀(12-05 오리진 장 261205-ALL-video-gate-hear-and-compare 3부 「마감에는 내기 관문 같은 기계 문이 없다」): 결과.json이 편의 검수/<굽기전|마감>_* 아래이면
 *   끝에 tools/관문본보기.js 열린줄의 서 있는 컷과 까닭을, 마감이면 가장 최근 귀결과.json의 걸림 · 먼저 들어 보실 자리 · 다시 듣지 못한 줄 수를 찍는다(첫 관문 결과도).
 *   채점 전 · 견줌 파일 없음 · 정하지 않은 확인이 있거나, 이번 다시 회차에 고친 컷으로 넘겨받은 컷에 유지 줄이 걸렸으면(기록 「구현이 볼 것 2 (가)」) 끝 코드는 2다.
 *   판/귀.json은 있는데 귀결과.json이 없는 회차(가장 최근 귀결과보다 뒤)는 「싣기 전」으로 알린다. 견줌 파일도 귀 파일도 없으면 출력과 끝 코드는 예전 그대로다.
 */
const fs = require('node:fs');
const path = require('node:path');
const 관문본보기 = require('./관문본보기.js');
const { createHash } = require('node:crypto');
const { OS잠금 } = require('./lib/OS잠금.js');
const { maskString, maskPrivate } = require('./모션색연속성.js');

const 무거운등급 = g => g === 'P0' || g === 'P1';
const 등급순 = ['P0', 'P1', 'P2', 'P3'];

function 읽기(파일) {
  let 글;
  try { 글 = fs.readFileSync(파일, 'utf8'); } catch (e) { throw new Error(`결과 파일을 읽지 못했다: ${파일} (${e.code || e.message})`); }
  let j;
  try { j = JSON.parse(글); } catch (e) { throw new Error(`결과 파일이 JSON이 아니다: ${파일}`); }
  if (!j || !Array.isArray(j.지적)) throw new Error(`관문 결과 파일이 아니다(「지적」이 없다): ${파일}`);
  return j;
}

// 「다시결과」 줄에 붙은 이름. 11-17 전에 나온 결과에는 「번호」 칸이 없어 「지난」 칸으로 만든다.
const 줄이름 = f => String(f.번호 || `지난 ${String(f.지난 || '').trim()}`).trim();
const 적힌번호 = f => String(f.지난 || '').trim();
// 그 줄이 그 회차의 컷 판정에 들어갔나. 「컷판정에」 칸이 없는 옛 결과는 등급으로 가린다(그때 워크플로는 등급을 보지 않고 다 넣었지만, 고친 계산에 맞춘다).
const 들어갔나 = f => (f.컷판정에 ? f.컷판정에 === '들어감' : !(f.등급 === 'P2' || f.등급 === 'P3'));
const 컷나눔 = 컷글 => String(컷글).split(/[,\s]+/).filter(Boolean);

/* 결과 파일의 사슬을 첫 관문 쪽부터 차례로 돌려준다. 마지막이 대조할 결과다. 회차 수에 한도를 두지 않는다(한도에서 자르면 그 앞의 열린 지적이 말없이 사라진다).
 * 거슬러 올라가다 파일을 못 읽거나 같은 파일로 되돌아오면 거기서 멈춘다(끊긴 사슬). 읽은 데까지를 장부로 쓰되, 끊긴 사슬은 통과로 치지 않는다. */
function 사슬읽기(결과파일, 앞결과파일) {
  const 끝 = 읽기(결과파일);
  const 회차 = [{ 파일: 결과파일, r: 끝 }];
  if (끝.다시 !== true) return { 회차, 끊김: '' };
  const 바로앞 = 앞결과파일 || 끝.앞결과;
  if (!바로앞) throw new Error('지난 결과 자리를 모른다 — 결과.json에 「앞결과」가 없다. --앞결과 <지난 결과.json>을 준다');
  회차.unshift({ 파일: 바로앞, r: 읽기(바로앞) }); // 바로 앞 결과를 못 읽으면 여기서 멈춘다
  let 끊김 = '';
  const 본파일 = new Set([path.resolve(결과파일), path.resolve(바로앞)]);
  while (회차[0].r.다시 === true) {
    const 앞 = 회차[0].r.앞결과;
    if (!앞) { 끊김 = `${회차[0].파일}에 「앞결과」가 없다`; break; }
    if (본파일.has(path.resolve(앞))) { 끊김 = `「앞결과」가 이미 읽은 파일로 되돌아온다: ${앞}`; break; }
    let r;
    try { r = 읽기(앞); } catch (e) { 끊김 = e.message; break; }
    본파일.add(path.resolve(앞));
    회차.unshift({ 파일: 앞, r });
  }
  return { 회차, 끊김 };
}

/* 회차 i의 결과에 적힌 이름(새 지적의 id, 또는 다시결과 줄의 번호)이 가리키는 지적의 열쇠를 찾는다.
 * 열쇠: 「<처음 나온 회차>#<id>」. 사슬이 끊겨 처음 나온 관문을 못 읽으면 「<회차>~<줄 이름>」(그 줄을 뿌리로 삼는다).
 * 돌려주는 값: { 열쇠, 꼴다름 } 또는 null(그 이름의 지적이 없다). */
function 풀기(회차, i, 이름) {
  if (i < 0 || !이름) return null;
  const r = 회차[i].r;
  if (r.지적.some(f => f.id === 이름)) return { 열쇠: `${i}#${이름}`, 꼴다름: false };
  let 줄들 = (r.다시결과 || []).filter(f => 줄이름(f) === 이름);
  let 꼴다름 = false;
  if (!줄들.length && !이름.startsWith('지난 ')) {
    // 옛 꼴: 지난 결과의 「다시결과」에서 넘어온 지적을 「지난 」 없이 적었다. 그 결과의 새 지적에 같은 번호가 없을 때만(위에서 못 찾았을 때만) 그 줄로 본다
    줄들 = (r.다시결과 || []).filter(f => 줄이름(f) === `지난 ${이름}`);
    꼴다름 = 줄들.length > 0;
  }
  if (!줄들.length) {
    // 이 회차에 그 이름의 줄이 없어도 이름만으로 거슬러 올라간다. 「지난 X」는 바로 앞 회차의 X다.
    // 검수자가 한 회차 답하지 않은 지적은 그 회차 결과에 줄이 없다. 뒤 회차에서 그 지적을 다시 가리킬 수 있어야 「고쳐짐」으로 닫을 수 있다
    return 이름.startsWith('지난 ') && i >= 1 ? 풀기(회차, i - 1, 이름.slice('지난 '.length)) : null;
  }
  // 같은 지난 지적을 여러 관점이 봤어도 가리키는 지적은 하나다 — 첫 줄의 「지난」으로 거슬러 올라간다
  const 위 = 풀기(회차, i - 1, 적힌번호(줄들[0]));
  return { 열쇠: 위 ? 위.열쇠 : `${i}~${줄이름(줄들[0])}`, 꼴다름: 꼴다름 || !!(위 && 위.꼴다름) };
}

/* 사슬을 첫 관문부터 훑어 장부를 만든다. 대조할 회차(마지막) 바로 앞까지의 상태가 「전」이다.
 * 장부 줄: { 열쇠, 난회차, 이름(난 회차에서의 이름), 등급 · 상태(처음 나온 관문), 컷, 고칠곳, 열림 } */
function 장부짓기(회차, 끝회차) {
  const 장부 = new Map();
  for (let i = 0; i < 끝회차; i += 1) {
    const r = 회차[i].r;
    // 이 회차의 다시결과 — 지적마다 한 관점이라도 「그대로」면 열림, 모두 「고쳐짐」이면 닫힘
    const 묶음 = new Map();
    for (const f of r.다시결과 || []) {
      const 풀 = 풀기(회차, i - 1, 적힌번호(f));
      const 열쇠 = 풀 ? 풀.열쇠 : `${i}~${줄이름(f)}`; // 앞 회차를 못 읽었거나 없는 번호 — 이 줄을 뿌리로 삼는다
      if (!묶음.has(열쇠)) 묶음.set(열쇠, []);
      묶음.get(열쇠).push(f);
    }
    for (const [열쇠, 줄들] of 묶음) {
      const 남은 = 줄들.filter(f => f.상태 === '그대로');
      let 줄 = 장부.get(열쇠);
      if (!줄) {
        // 장부에 없는 지적: 처음 나온 관문에서 가벼웠거나(올려 적힌 것) 사슬이 끊겨 뿌리를 못 읽은 것. 끊긴 사슬의 줄만 뿌리로 받는다
        if (!열쇠.includes('~') || !남은.some(들어갔나)) continue;
        const 센 = 남은.filter(들어갔나).slice().sort((a, b) => 등급순.indexOf(a.등급) - 등급순.indexOf(b.등급))[0];
        줄 = { 열쇠, 난회차: i, 이름: 줄이름(센), 등급: 무거운등급(센.등급) ? 센.등급 : 'P1', 상태: '다시 검수 그대로', 컷: 센.컷, 고칠곳: 센.고칠곳 || '', 열림: true };
        장부.set(열쇠, 줄);
        continue;
      }
      줄.열림 = 남은.length > 0;
      if (남은.length) { 줄.컷 = 남은[0].컷 || 줄.컷; 줄.고칠곳 = 남은[0].고칠곳 || 줄.고칠곳; }
    }
    // 이 회차의 새 지적 — 반박을 거쳐 남은 P0 · P1(유지 · 확인)이 열린 지적이 된다
    for (const f of r.지적) {
      if ((f.상태 === '유지' || f.상태 === '확인') && 무거운등급(f.등급)) {
        장부.set(`${i}#${f.id}`, { 열쇠: `${i}#${f.id}`, 난회차: i, 이름: f.id, 등급: f.등급, 상태: f.상태, 컷: f.컷, 고칠곳: f.고칠곳 || '', 열림: true });
      }
    }
  }
  return 장부;
}

// 열쇠가 가리키는 지적이 처음 나온 관문에서 받은 등급 · 상태 · 고칠곳(장부에 없는 가벼운 지적 · 기각한 지적도 읽는다)
function 뿌리정보(회차, 열쇠) {
  const 자리 = 열쇠.indexOf('#');
  if (자리 < 0) return null;
  const f = 회차[Number(열쇠.slice(0, 자리))].r.지적.find(x => x.id === 열쇠.slice(자리 + 1));
  return f ? { 등급: f.등급 || '', 상태: f.상태 || '', 고칠곳: f.고칠곳 || '' } : null;
}

// 같은 컷의 모든 판을 비교한다. 파일 이름이나 검수자의 「그대로」는 화면 증거가 아니다.
function 화면목록({ 파일, r }) {
  const 폴더 = path.dirname(파일);
  const 로컬판 = path.join(폴더, '판');
  // 회차 폴더 밖에서 덮어쓴 최신 판을 지난 판의 증거로 읽지 않는다.
  const 보관판 = typeof r.판폴더 === 'string' && path.resolve(path.dirname(r.판폴더)) === path.resolve(폴더);
  const 판폴더 = 보관판 && !fs.existsSync(path.join(로컬판, '판목록.json')) ? r.판폴더 : 로컬판;
  const 표 = JSON읽기(path.join(판폴더, '판목록.json'))?.컷;
  if (!Array.isArray(표) && r.관문 === '굽기전') {
    const 표 = JSON읽기(path.join(폴더, '그림지문.json'))?.컷 || {};
    return 컷 => {
      const 판 = Object.entries(표[컷] || {}).sort(([a], [b]) => a.localeCompare(b));
      return 판.length && 판.every(([, h]) => /^[0-9a-f]{16}$/i.test(h)) ? '시작 그림 지문 ' + JSON.stringify(판) : null;
    };
  }
  if (!Array.isArray(표)) return () => null;
  const 기억 = new Map();
  return 컷 => {
    if (기억.has(컷)) return 기억.get(컷);
    const 행 = 표.find(x => x.cut === 컷);
    if (!Array.isArray(행?.그림) || !행.그림.length) return null;
    const 파일들 = 행.움직임 ? [...행.그림, 행.움직임] : 행.그림;
    let 지문 = null;
    try {
      // 사본 이동 뒤에도 각 회차 자기 판만 본다.
      const 해시들 = 파일들.map(f => {
        const bytes = fs.readFileSync(path.join(판폴더, path.win32.basename(f)));
        return bytes.length ? createHash('sha256').update(bytes).digest('hex') : null;
      });
      if (해시들.every(Boolean)) 지문 = '컷 그림 ' + JSON.stringify(해시들);
    } catch { /* 증거가 없는 회차 */ }
    기억.set(컷, 지문);
    return 지문;
  };
}

// 결과의 「컷」 — 그 회차가 다시 검수로 받은 컷 목록. 컷별 · 다시결과가 비어 있어도 그 회차가 본 범위다(GPT 마감 검수 GD7)
const 받은컷 = r => (Array.isArray(r.컷) ? r.컷 : []).map(c => String(c ?? '').normalize('NFC').trim()).filter(Boolean);

function 회차별컷수(회차) {
  const 수 = new Map();
  for (const { r } of 회차) {
    const 컷들 = [...(Array.isArray(r.컷별) ? r.컷별.map(x => x.cut)
      : [...r.지적, ...(r.다시결과 || [])].flatMap(x => 컷나눔(x.컷 || ''))), ...받은컷(r)];
    for (const 컷 of new Set(컷들.filter(x => x && x !== '전체'))) 수.set(컷, (수.get(컷) || 0) + 1);
  }
  return Object.fromEntries(수);
}

function 대조(결과파일, 앞결과파일, 순환 = true) {
  const { 회차, 끊김 } = 사슬읽기(결과파일, 앞결과파일);
  const 끝 = 회차.length - 1;
  const r = 회차[끝].r;
  const 빈 = { 넣을것: [], 따져볼것: [], 번호확인: [], 안본것: [], 판밖열림: [], 참고: [] };
  if (r.다시 !== true) return { 다시: false, 줄수: 0, 사슬: 1, 끊김: '', ...빈 };
  const 장부 = 장부짓기(회차, 끝);
  const 지금이름 = 줄 => `${'지난 '.repeat(끝 - 줄.난회차)}${줄.이름}`;
  const { 넣을것, 따져볼것, 번호확인, 안본것, 판밖열림, 참고 } = 빈;
  const 본열쇠 = new Set();
  const 본줄 = new Set();
  const 들어간열쇠 = new Set();
  const 지난 = 회차[끝 - 1].r;
  const 같은화면승급 = [];
  let 앞그림, 이그림;
  const 지난줄 = 이름 => {
    const 새줄 = 지난.지적.find(x => x.id === 이름);
    return 새줄 ? [새줄] : (지난.다시결과 || []).filter(x => 줄이름(x) === 이름 && x.상태 === '그대로');
  };
  for (const f of r.다시결과 || []) {
    const 풀 = f.상태 === '그대로' && 들어갔나(f) ? 풀기(회차, 끝 - 1, 적힌번호(f)) : null;
    if (풀) 들어간열쇠.add(풀.열쇠);
  }
  for (const f of r.다시결과 || []) {
    const 이름 = f.번호 || `지난 ${적힌번호(f) || '(번호 없음)'}`;
    const 적힌등급 = '옮겨적은등급' in f ? f.옮겨적은등급 : f.등급; // 워크플로가 센 등급으로 바꿔 적은 줄은 검수자가 적은 값과 견준다
    const 줄 = { 번호: 이름, 컷: f.컷, 상태: f.상태, 적힌등급: 적힌등급 || '', 고칠곳: f.고칠곳, 관점: f.관점 || '' };
    const 풀 = 풀기(회차, 끝 - 1, 적힌번호(f));
    if (풀) 본열쇠.add(풀.열쇠);
    const 같은줄 = JSON.stringify([이름, f.컷, f.상태, 적힌등급, f.고칠곳]);
    if (본줄.has(같은줄)) continue;
    본줄.add(같은줄);
    if (!풀) {
      번호확인.push({ ...줄, 까닭: '지난 결과에 이 번호의 지적이 없다' });
      continue;
    }
    if (풀.꼴다름) 번호확인.push({ ...줄, 까닭: `지난 결과의 「다시결과」에서 온 지적이다. 「지난」 칸에 「지난 ${적힌번호(f)}」로 적혀야 한다(그러면 이번 표의 이름은 「지난 지난 ${적힌번호(f)}」)` });
    const 장부줄 = 장부.get(풀.열쇠);
    const 뿌리 = 장부줄 || 뿌리정보(회차, 풀.열쇠);
    if (!뿌리) continue; // 끊긴 사슬에서 가볍게 넘어온 줄 — 견줄 값이 없다
    줄.지난등급 = 뿌리.등급 || '';
    줄.지난상태 = 뿌리.상태 || '';
    if (f.상태 !== '그대로') continue; // 「고쳐짐」 줄은 컷 판정에 쓰이지 않는다
    if (적힌등급 === 'P1' && f.등급 === 'P1' && !풀.꼴다름 && f.컷 && 지난.관문 === r.관문) {
      const 전 = 지난줄(적힌번호(f));
      const 컷들 = 컷나눔(f.컷);
      if (전.length && 전.every(x => x.등급 === 'P2' && x.상태 !== '기각' && x.컷 === f.컷 && x.고칠곳 === f.고칠곳)) {
        앞그림 ??= 화면목록(회차[끝 - 1]);
        이그림 ??= 화면목록(회차[끝]);
        const 증거 = 컷들.map(c => 이그림(c));
        if (증거.length && 증거.every((v, i) => v && v === 앞그림(컷들[i]))) {
          const 비교근거 = 증거[0].startsWith('시작 그림 지문 ') ? '시작 그림 지문' : '검수 판의 컷별 그림';
          같은화면승급.push({ ...줄, 지난등급: 'P2', 비교근거 });
        }
      }
    }
    const 들어감 = 들어갔나(f);
    const 들어가야 = !!장부줄; // 장부에 있는 지적 = 처음 나온 관문에서 P0 · P1 유지 · 확인
    if (들어가야 && !들어감) {
      // 같은 지적의 다른 줄(다른 관점 · 검수 세션이 적은 줄)이 이미 컷 판정에 들어가 있으면 넣을 것이 아니다
      if (!들어간열쇠.has(풀.열쇠)) 넣을것.push(줄);
      continue;
    }
    if (!들어가야 && 들어감) { 따져볼것.push({ ...줄, 까닭: 뿌리.상태 === '기각' ? '지난 결과에서 기각한 지적이다' : '처음 나온 관문에서는 반박을 거치지 않은 등급이다' }); continue; }
    if (줄.적힌등급 !== 줄.지난등급 || (뿌리.고칠곳 && f.고칠곳 !== 뿌리.고칠곳)) 참고.push({ ...줄, 지난고칠곳: 뿌리.고칠곳 || '' });
  }
  // 열려 있던 P0 · P1 가운데 이번에 아무 줄도 없는 것 — 이번 판의 컷에 걸렸으면 다시 보지 않은 것, 아니면 아직 남은 일
  const 이번컷 = new Set([...(Array.isArray(r.컷별) ? r.컷별 : []).map(c => c && c.cut), ...받은컷(r)].filter(Boolean));
  const 걸림 = 컷글 => 컷글 === '전체' || 컷나눔(컷글).some(c => 이번컷.has(c));
  for (const 줄 of 장부.values()) {
    if (!줄.열림 || 본열쇠.has(줄.열쇠)) continue;
    const 낱 = { 번호: 지금이름(줄), 컷: 줄.컷, 등급: 줄.등급, 상태: 줄.상태, 고칠곳: 줄.고칠곳 };
    (걸림(줄.컷) ? 안본것 : 판밖열림).push(낱);
  }
  return { 다시: true, 앞결과: 회차[끝 - 1].파일, 줄수: (r.다시결과 || []).length, 사슬: 회차.length, 끊김, 넣을것, 따져볼것, 번호확인, 안본것, 판밖열림, 참고,
    ...(순환 || r.판폴더 || 같은화면승급.length ? { 같은화면승급, 컷별회차수: 회차별컷수(회차) } : {}) };
}

const 세션관점 = '검수 세션(대조)';

/* 검수 세션이 직접 본 결과를 이번 결과.json의 「다시결과」에 적는다. 이 도구가 파일을 고쳐 쓰는 길은 이것뿐이다.
 * 항목: "<이름>=고쳐짐:<본 것>" 또는 "<이름>=그대로:<본 것>". 이름은 대조가 찍은 그대로(이번 표의 이름).
 * 열린 P0 · P1(장부에 있는 지적)에만 적는다. 등급 · 컷 · 고칠곳은 장부의 값을 쓴다. 같은 지적에 앞서 적은 세션 줄은 새 줄로 바꾼다. */
function 적기계산(결과파일, 항목들) {
  // 결과.json에 적힌 「앞결과」 사슬로만 적는다. 다른 사슬(--앞결과)을 기준으로 적으면 뒤 회차의 대조가 그 줄을 저장된 사슬의 다른 지적으로 읽는다
  const { 회차, 끊김 } = 사슬읽기(결과파일, '');
  if (끊김) throw new Error(`앞 결과를 첫 관문까지 읽지 못해 적지 않았다 — ${끊김}`);
  const 끝 = 회차.length - 1;
  const r = 회차[끝].r;
  if (r.다시 !== true) throw new Error('첫 관문 결과에는 적을 지난 지적이 없다');
  const 장부 = 장부짓기(회차, 끝);
  const 더할 = [];
  for (const 글 of 항목들) {
    const m = /^(지난 [^=]+)=(고쳐짐|그대로):([\s\S]+)$/.exec(String(글).trim());
    if (!m || !m[3].trim()) throw new Error(`--적기 꼴이 아니다: 「${글}」 — "<이름>=고쳐짐:<본 것>" 또는 "<이름>=그대로:<본 것>"으로 적는다`);
    const 이름 = m[1].trim();
    const 지난값 = 이름.slice('지난 '.length);
    const 풀 = 풀기(회차, 끝 - 1, 지난값);
    const 장부줄 = 풀 && 장부.get(풀.열쇠);
    if (!장부줄) throw new Error(`「${이름}」은 앞 결과들에서 열린 P0 · P1로 찾지 못했다 — 대조가 찍은 이름을 그대로 적는다`);
    더할.push({
      번호: 이름, 지난: 지난값, 컷: 장부줄.컷, 등급: 장부줄.등급, 상태: m[2], 무엇: m[3].trim(), 근거: [], 고칠곳: 장부줄.고칠곳, 관점: 세션관점,
      ...(m[2] === '그대로' ? { 컷판정에: '들어감' } : {}),
    });
  }
  const 이름들 = new Set(더할.map(x => x.번호));
  r.다시결과 = (r.다시결과 || []).filter(f => !(f.관점 === 세션관점 && 이름들.has(f.번호))).concat(더할);
  return { r, 더할 };
}

/** --적기만 적는다 — 잠금 안에서 한 번에 쓰는 저장하기를 거친다(GC6) */
function 적기(결과파일, 항목들) { return 저장하기(결과파일, { 적을것: 항목들 }).적은; }

function 보고글(d) {
  if (!d.다시) return ['첫 관문 결과라 대조할 지난 지적이 없다.'];
  const 줄 = [`다시결과 ${d.줄수}줄을 앞 결과 ${d.사슬 - 1}개와 대조했다. 바로 앞 결과: ${d.앞결과}`];
  const 회수 = Object.entries(d.컷별회차수 || {}).map(([컷, 수]) => `${컷} ${수}회`);
  if (회수.length) 줄.push(`컷별 관문 회차 수(읽은 회차 기준): ${회수.join(', ')}`);
  for (const x of d.같은화면승급 || []) 줄.push(`같은 화면에서 P2 → P1: ${x.컷} ${x.번호} (${x.비교근거} 일치)`);
  if (d.끊김) 줄.push('', `앞 결과를 첫 관문까지 읽지 못했다 — ${d.끊김}`, '읽은 데까지만 장부로 썼다. 그 앞에서 열린 P0 · P1이 빠졌을 수 있으니 통과로 치지 않는다. 앞 결과 파일을 제자리에 두고 다시 돌린다.');
  const 한줄 = x => `  ${x.번호} · ${x.컷} · ${x.상태} · 적힌 등급 ${x.적힌등급 || '(없음)'}${'지난등급' in x ? ` · 처음 나온 관문 ${x.지난등급 || '(없음)'}(${x.지난상태 || '상태 없음'})` : ''} · 고칠곳 ${x.고칠곳 || '(없음)'}`;
  const 열린줄 = x => `  ${x.번호} · ${x.컷} · 처음 나온 관문 ${x.등급 || '(없음)'}(${x.상태}) · 고칠곳 ${x.고칠곳 || '(없음)'}`;
  if (d.넣을것.length) {
    줄.push('', `넣을 것 ${d.넣을것.length}줄 — 열린 P0 · P1인데 낮춰 적혀 컷 판정에서 빠졌다. 그 컷의 할 일에 넣는다:`);
    for (const x of d.넣을것) 줄.push(한줄(x));
  }
  if (d.따져볼것.length) {
    줄.push('', `따져 볼 것 ${d.따져볼것.length}줄 — 컷 판정에 들어갔는데 처음 나온 관문에서는 P0 · P1 유지가 아니다. 근거 그림을 열어 P1이 맞는지 정하고, 아니면 그 컷의 할 일에서 뺀다:`);
    for (const x of d.따져볼것) 줄.push(`${한줄(x)} — ${x.까닭}`);
  }
  if (d.번호확인.length) {
    줄.push('', `번호를 확인할 것 ${d.번호확인.length}줄:`);
    for (const x of d.번호확인) 줄.push(`${한줄(x)} — ${x.까닭}`);
  }
  if (d.안본것.length) {
    줄.push('', `다시 보지 않은 것 ${d.안본것.length}줄 — 열린 P0 · P1이 이번 판의 컷에 걸려 있는데 이번 다시결과에 줄이 없다. 고쳐졌는지 그 컷을 직접 본다:`);
    for (const x of d.안본것) 줄.push(열린줄(x));
  }
  if (d.판밖열림.length) {
    줄.push('', `이번 판에 없는 열린 지적 ${d.판밖열림.length}줄 — 아직 고쳐졌다는 확인이 없고, 그 컷이 이번 판에 없었다. 남은 일이다:`);
    for (const x of d.판밖열림) 줄.push(열린줄(x));
  }
  if (d.참고.length) {
    줄.push('', `참고 ${d.참고.length}줄 — 「그대로」 줄 가운데 컷 판정은 바뀌지 않고 등급이나 고칠곳만 처음 나온 관문과 다르다:`);
    for (const x of d.참고) 줄.push(`${한줄(x)}${x.지난고칠곳 && x.지난고칠곳 !== x.고칠곳 ? ` · 처음 고칠곳 ${x.지난고칠곳}` : ''}`);
  }
  if (!d.넣을것.length && !d.따져볼것.length && !d.번호확인.length && !d.안본것.length && !d.끊김) 줄.push('', '컷 판정을 바꿀 차이는 없다.');
  return 줄;
}

/* ── 모션색 · 직시청 증거(마감) ── */
const 모션색스키마 = 'synk-motion-color-gate/v1';
const 직시청스키마 = 'synk-native-watch/v1';
const 해시꼴 = /^[0-9a-f]{64}$/i;
// GA9 — 「고쳐짐」은 받지도 읽지도 않는다(같은 MP4의 결함을 손으로 닫는 구멍). 옛 「고쳐짐」 기록은 판정이 없는 것으로 본다(fail-closed)
const 직시청판정들 = ['확정', '기각'];
const 직시청등급들 = ['P0', 'P1', 'P2'];
const 소문자해시 = h => (typeof h === 'string' && 해시꼴.test(h) ? h.toLowerCase() : '');

/** 파일의 소문자 64자리 SHA-256 — 1MB 청크로 스트리밍(큰 MP4도 통째로 들지 않는다) */
function 파일해시(파일) {
  return 파일지문(파일).해시;
}

// 최상급대조.py의 원본 지문은 SHA-1이다. 같은 파일을 한 번 읽어 두 지문을 함께 잰다.
function 파일지문(파일, 최상급 = false) {
  const h = createHash('sha256');
  const 옛 = 최상급 ? createHash('sha1') : null;
  const 칸 = Buffer.allocUnsafe(1 << 20);
  const fd = fs.openSync(파일, 'r');
  try {
    for (;;) {
      const n = fs.readSync(fd, 칸, 0, 칸.length, null);
      if (!n) break;
      const 조각 = n === 칸.length ? 칸 : 칸.subarray(0, n);
      h.update(조각);
      옛?.update(조각);
    }
  } finally { fs.closeSync(fd); }
  return { 해시: h.digest('hex'), ...(옛 ? { sha1: 옛.digest('hex') } : {}) };
}

function 첫있는(후보) { return 후보.find(f => { try { return fs.statSync(f).isFile(); } catch { return false; } }) || null; }
const 모션색파일 = 자리 => 첫있는([path.join(자리.폴더, '판', '모션색', '결과.json'), path.join(자리.폴더, '모션색', '결과.json')]);
const 직시청파일 = 자리 => 첫있는([path.join(자리.폴더, '직시청', '직시청_결과.json'), path.join(자리.폴더, '직시청_결과.json'), path.join(자리.폴더, '판', '직시청', '직시청_결과.json')]);

/**
 * 지금 납품 후보 MP4의 기준 해시 — ① 결과.json 「최종」 파일이 디스크에 있으면 그 파일을 새로 잰다(재인코딩으로 바뀐 파일을 바로 잡는다 — 판목록 최종지문보다 먼저)
 * ② 없으면 판/판목록.json 「최종지문」 ③ 둘 다 없으면 null(GC2 — 증거가 있으면 「기준해시없음」으로 막는다). → { 해시, 출처 }
 */
function 대상해시(자리, r, 최상급 = false) {
  const 최종 = r && typeof r.최종 === 'string' ? r.최종.trim() : '';
  if (최종) {
    const 파일 = path.isAbsolute(최종) || /^[A-Za-z]:[\\/]/.test(최종) ? 최종 : path.resolve(자리.폴더, 최종);
    let 있음 = false;
    try { 있음 = fs.statSync(파일).isFile(); } catch { 있음 = false; }
    if (있음) return { ...파일지문(파일, 최상급), 출처: '최종 파일' };
  }
  const 판목록 = JSON읽기(path.join(자리.폴더, '판', '판목록.json'));
  const 지문 = 판목록 && typeof 판목록.최종지문 === 'string' ? 소문자해시(판목록.최종지문.trim()) : '';
  if (지문) return { 해시: 지문, 출처: '판목록 최종지문' };
  return { 해시: null, 출처: '' };
}

function 증거읽기(파일) {
  try { return { j: JSON.parse(fs.readFileSync(파일, 'utf8').replace(/^﻿/, '')) }; } catch (e) { return { 탈: e instanceof SyntaxError ? 'JSON이 아니다' : (e.code || e.message) }; }
}

const 객체인가 = x => !!x && typeof x === 'object' && !Array.isArray(x);
const 유한수 = x => typeof x === 'number' && Number.isFinite(x);
const 빈글아님 = x => typeof x === 'string' && x.trim() !== '';

/** GA7 — focusWindows 원소마다 plain 객체 · 유한 startSec ≤ endSec · 문자열 reason. 어긋나면 까닭 글 */
function 구간들깨짐(ws, 이름) {
  for (let i = 0; i < ws.length; i += 1) {
    const w = ws[i];
    if (!객체인가(w)) return `${이름}[${i}]가 객체가 아니다`;
    if (!유한수(w.startSec) || !유한수(w.endSec)) return `${이름}[${i}]의 startSec · endSec가 유한한 수가 아니다`;
    if (w.endSec < w.startSec) return `${이름}[${i}]의 endSec가 startSec보다 앞이다`;
    if (typeof w.reason !== 'string') return `${이름}[${i}]의 reason이 문자열이 아니다`;
  }
  return '';
}

/** GC3 — 모션색 결과 모양을 엄격히 본다. 어긋나면 까닭 글, 맞으면 '' */
function 모션색깨짐(m) {
  if (!객체인가(m)) return '객체가 아니다';
  if (m.schema !== 모션색스키마) return `schema가 ${모션색스키마}가 아니다`;
  if (!객체인가(m.summary)) return 'summary가 객체가 아니다';
  if (!Array.isArray(m.summary.focusWindows)) return 'summary.focusWindows가 배열이 아니다';
  const 구간 = 구간들깨짐(m.summary.focusWindows, 'summary.focusWindows');
  if (구간) return 구간;
  if (typeof m.summary.pass !== 'boolean') return 'summary.pass가 참 · 거짓이 아니다';
  if (!소문자해시(m.videoSha256)) return 'videoSha256이 64자리 hex가 아니다';
  return '';
}

/** GA2 — 판/판목록.json 「모션색」 칸(영상관문판이 판목록에 적은 계측) 모양. 어긋나면 까닭 글 */
function 판목록모션색깨짐(m) {
  if (!객체인가(m)) return '판목록 「모션색」이 객체가 아니다';
  if (!소문자해시(m.videoSha256)) return '판목록 「모션색」 videoSha256이 64자리 hex가 아니다';
  if (typeof m.pass !== 'boolean') return '판목록 「모션색」 pass가 참 · 거짓이 아니다';
  if (!Array.isArray(m.focusWindows)) return '판목록 「모션색」 focusWindows가 배열이 아니다';
  return 구간들깨짐(m.focusWindows, '판목록 「모션색」 focusWindows');
}

/** GC3 — 직시청 결과 모양(드라이런 · 미시청 · 무효 답은 미시청무효로 따로 가른 뒤 본다). 어긋나면 까닭 글 */
function 직시청깨짐(w) {
  if (!Array.isArray(w.findings)) return 'findings가 배열이 아니다';
  for (let i = 0; i < w.findings.length; i += 1) {
    // GA7 — 항목마다 엄격히 본다. 등급이 빠진 P1이 「가벼운 항목」으로 새어 나가지 않게 한다
    const f = w.findings[i];
    if (!객체인가(f)) return `findings[${i}]에 객체가 아닌 항목이 있다`;
    if (!직시청등급들.includes(f.severity)) return `findings[${i}]의 severity가 P0 · P1 · P2가 아니다`;
    if (!빈글아님(f.category)) return `findings[${i}]의 category가 비어 있지 않은 문자열이 아니다`;
    if (!유한수(f.startSec) || !유한수(f.endSec)) return `findings[${i}]의 startSec · endSec가 유한한 수가 아니다`;
    if (f.endSec < f.startSec) return `findings[${i}]의 endSec가 startSec보다 앞이다`;
    if (!빈글아님(f.observedEvidence)) return `findings[${i}]의 observedEvidence가 비어 있지 않은 문자열이 아니다`;
  }
  if (typeof w.watched !== 'boolean') return 'watched가 참 · 거짓이 아니다';
  if (!소문자해시(w.videoSha256)) return 'videoSha256이 64자리 hex가 아니다';
  return '';
}

function 직시청무효(w) {
  return w.dryRun === true ? '드라이런 요청이지 시청 결과가 아니다'
    : w.watched !== true ? `실제로 시청하지 않았다(watched ${JSON.stringify(w.watched ?? null)}${w.skippedReason ? ` · ${w.skippedReason}` : ''})`
      : w.invalidResponse === true ? `시청자 답이 무효다${w.error ? ` — ${w.error}` : ''}` : '';
}

const 무거운직시청 = w => (Array.isArray(w.findings) ? w.findings : []).filter(f => f && (f.severity === 'P0' || f.severity === 'P1'));

/** GC1 — 직시청 P0 · P1 한 줄의 안정적 지문(범주 · 등급 · 구간 · 컷 · 관찰 근거). 같은 MP4를 다시 봐 W1이 다른 지적이 되면 지문이 바뀐다 */
function 직시청지문(f) {
  return createHash('sha256').update(JSON.stringify([f.category, f.severity, f.startSec, f.endSec, f.cutId || '', f.observedEvidence])).digest('hex').slice(0, 16);
}

const 표시번호 = (번호, 지문) => `${번호}@${String(지문).slice(0, 8)}`;
const 컷글 = v => (v == null ? '' : String(v).trim());

/** GA1 — 확정 기록의 항목메타(범주 · 등급 · 컷 · 구간)가 지금 지적과 같은 결함인가(구간은 ±0.5초 안에서 겹치면 같다) */
function 같은결함(메타, f) {
  if (!객체인가(메타)) return false;
  const a = Number(메타.시작초);
  const b = Number(메타.끝초);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return false;
  return 메타.범주 === f.category && 메타.심각도 === f.severity && 컷글(메타.컷) === 컷글(f.cutId)
    && a - 0.5 <= f.endSec && f.startSec <= b + 0.5;
}

/**
 * 결과.json 「직시청확인」에서 이 지적(번호 · 지문)의 판정을 찾는다. 영상해시가 같은 기록만 본다.
 *  - 기각: 영상해시 · 지적지문이 정확히 같을 때만 닫는다(지적지문이 없는 옛 기록은 맞지 않는다 — GC1).
 *  - 확정: fail-closed(GA1) — 지적지문이 같거나, 지적지문 없는 옛 확정 기록(같은 번호)이거나, 항목메타가 같은 결함(범주 · 등급 · 컷 · 구간 겹침)이면
 *    관찰 문구만 달라져 다시 나온 같은 결함으로 보고 확정을 잇는다. 이어진 확정은 정확히 맞은 기각보다 앞선다(같은 MP4의 확정 결함은 재렌더로만 풀린다).
 */
function 직시청판정찾기(r, 번호, 해시, 지문, f = {}) {
  if (!해시) return null;
  let 정확 = null;
  let 이어진확정 = null;
  for (const x of Array.isArray(r && r.직시청확인) ? r.직시청확인 : []) {
    if (!객체인가(x)) continue;
    const 판정 = x.상태 ?? x.판정;
    if (!직시청판정들.includes(판정) || 소문자해시(x.영상해시) !== 해시) continue;
    const 지문있음 = typeof x.지적지문 === 'string' && x.지적지문 !== '';
    if (지문있음 && x.지적지문 === 지문) { 정확 = { ...x, 판정 }; continue; }
    if (판정 === '확정' && ((!지문있음 && String(x.번호) === 번호) || 같은결함(x.항목메타, f))) 이어진확정 = { ...x, 판정, 이어받음: true };
  }
  if (정확 && 정확.판정 === '확정') return 정확;
  return 이어진확정 || 정확;
}

const 기준해시없음까닭 = '납품 후보 MP4의 기준 해시가 없다(결과.json 「최종」 파일도 판/판목록.json 「최종지문」도 없음) — 증거가 어느 MP4를 잰 것인지 대조할 수 없어 통과로 치지 않는다';

/**
 * GA2 — 모션색 증거 고르기. 별도 결과 파일(판/모션색/결과.json · 모션색/결과.json)이 없으면 판/판목록.json 「모션색」 칸을 증거로 쓴다.
 * 판목록 「모션색」이 있는데 그 「결과」가 비어 있으면(이번 회차는 결과 파일 없이 판목록에만 적었다) 디스크에 남은 옛 결과 파일보다 판목록을 앞세운다.
 * → { 파일, 판목록: bool, m?, 탈? } | null
 */
function 모션색증거(자리) {
  const 따로 = 모션색파일(자리);
  const 판목록파일 = path.join(자리.폴더, '판', '판목록.json');
  const 판목록 = JSON읽기(판목록파일);
  const 칸있음 = 객체인가(판목록) && 판목록.모션색 !== undefined && 판목록.모션색 !== null;
  if (칸있음 && (!따로 || !(객체인가(판목록.모션색) && 빈글아님(판목록.모션색.결과)))) return { 파일: 판목록파일, 판목록: true, m: 판목록.모션색 };
  if (!따로) return null;
  const { j, 탈 } = 증거읽기(따로);
  return { 파일: 따로, 판목록: false, m: j, 탈 };
}

function 모션색덧(자리, 기준) {
  const 증거 = 모션색증거(자리);
  if (!증거) return null;
  const { 파일, m, 탈 } = 증거;
  const 출처칸 = 증거.판목록 ? { 출처칸: '판목록.모션색' } : {};
  const 깨짐 = 탈 || (증거.판목록 ? 판목록모션색깨짐(m) : 모션색깨짐(m));
  if (깨짐) return { 덧: { 상태: '깨짐', 파일, ...출처칸, 까닭: 깨짐 }, 볼것: 1 };
  if (!기준.해시) return { 덧: { 상태: '기준해시없음', 파일, ...출처칸, videoSha256: 소문자해시(m.videoSha256), 까닭: 기준해시없음까닭 }, 볼것: 1 };
  if (소문자해시(m.videoSha256) !== 기준.해시) {
    return { 덧: { 상태: '해시불일치', 파일, ...출처칸, videoSha256: m.videoSha256 || '', 대상해시: 기준.해시, 출처: 기준.출처, 까닭: '최종 MP4가 바뀌어 모션색 계측 해시가 어긋난다 — 다시 계측 필요' }, 볼것: 1 };
  }
  const s = 증거.판목록 ? m : m.summary;
  return {
    덧: {
      상태: '확인', 파일, ...출처칸, videoSha256: 소문자해시(m.videoSha256), pass: s.pass === true,
      focusWindows: s.focusWindows,
      motionCount: s.motionCount || 0, flickerCount: s.flickerCount || 0, colorJumpCount: s.colorJumpCount || 0,
    },
    볼것: 0,
  };
}

function 직시청덧(자리, r, 기준, 차단) {
  const 파일 = 직시청파일(자리);
  if (!파일) {
    if (!(Array.isArray(r && r.직시청확인) && r.직시청확인.length)) return null;
    return { 덧: { 상태: '파일없음', 파일: '', 모드: 차단 ? '차단' : '관찰', 까닭: '결과.json에 직시청확인이 있는데 직시청_결과.json이 없다 — 직시청 증거를 되살리거나 다시 시청한다' }, 볼것: 1 };
  }
  const 모드 = 차단 ? '차단' : '관찰';
  const { j: w, 탈 } = 증거읽기(파일);
  if (탈 || !객체인가(w) || w.schema !== 직시청스키마) {
    return { 덧: { 상태: '깨짐', 파일, 모드, 까닭: 탈 || `schema가 ${직시청스키마}가 아니다` }, 볼것: 1 };
  }
  const 무효 = 직시청무효(w);
  if (무효) return { 덧: { 상태: '미시청무효', 파일, 모드, 까닭: `${무효} — 네이티브 MP4를 다시 직시청한다` }, 볼것: 1 };
  const 깨짐 = 직시청깨짐(w);
  if (깨짐) return { 덧: { 상태: '깨짐', 파일, 모드, 까닭: 깨짐 }, 볼것: 1 };
  if (!기준.해시) return { 덧: { 상태: '기준해시없음', 파일, 모드, videoSha256: 소문자해시(w.videoSha256), 까닭: 기준해시없음까닭 }, 볼것: 1 };
  if (소문자해시(w.videoSha256) !== 기준.해시) {
    return { 덧: { 상태: '해시불일치', 파일, 모드, videoSha256: w.videoSha256 || '', 대상해시: 기준.해시, 출처: 기준.출처, 까닭: '최종 MP4가 교체되어 직시청 해시가 불일치한다 — 재시청 필요' }, 볼것: 1 };
  }
  const 해시 = 소문자해시(w.videoSha256);
  const 열린지적 = (Array.isArray(r && r.지적) ? r.지적 : []).filter(f => f && 무거운등급(f.등급) && (f.상태 === '유지' || f.상태 === '확인'));
  const 항목 = 무거운직시청(w).map((f, i) => {
    const 번호 = `W${i + 1}`;
    const 지문 = 직시청지문(f);
    const 판 = 직시청판정찾기(r, 번호, 해시, 지문, f);
    const 컷 = 컷글(f.cutId);
    return {
      번호, 지적지문: 지문, 표시번호: 표시번호(번호, 지문), ...(판 && 판.이어받음 ? { 이어받은확정: true } : {}), startSec: f.startSec, endSec: f.endSec, cutId: 컷, category: f.category, severity: f.severity, observedEvidence: f.observedEvidence,
      판정: 판 ? 판.판정 : '', 까닭: 판 ? 판.까닭 || '' : '',
      기존검수일치: !!컷 && 열린지적.some(z => 컷나눔(z.컷).includes(컷)),
    };
  });
  const 차단항목 = 항목.filter(x => x.판정 === '확정' || (차단 && !x.판정));
  const 미처리 = 항목.filter(x => !x.판정);
  return {
    덧: { 상태: '확인', 파일, 모드, videoSha256: 해시, model: w.model || '', 항목, 차단: 차단항목.map(x => x.번호), 미처리: 미처리.map(x => x.번호) },
    볼것: 차단항목.length,
  };
}

/**
 * --직시청확인 "W1@<지문앞8자리>=확정|기각:<까닭>" — 메모리의 결과(r)에 판정을 더한다(쓰기는 저장하기가 잠금 안에서 한 번에 한다).
 * GC5 — 적기 전에 직시청 결과의 모양 · 실제 시청 · 대상 해시 일치를 먼저 본다. 어긋나면 던진다(한 바이트도 쓰지 않는다).
 * GA6 — 지문 태그(W1@a1b2c3d4)가 지금 W1의 지적지문과 맞아야 적는다(맨 「W1=」 · 맞지 않는 태그는 거부 — 재시청으로 번호가 뒤바뀐 TOCTOU).
 * GA9 — 「고쳐짐」은 받지 않는다. GA1 — 항목메타(범주 · 심각도 · 컷 · 시작초 · 끝초)를 함께 남겨 문구만 달라진 재시청에서도 확정을 잇는다.
 * 같은 (영상해시, 지적지문) 기록만 새 줄로 바꾸고, 다른 MP4 · 다른 지적의 기록은 그대로 둔다.
 */
function 직시청판정더하기(결과파일, r, 항목들) {
  const 자리 = 회차자리(결과파일);
  if (!자리 || 자리.관문 !== '마감') throw new Error('--직시청확인은 편의 검수/마감_* 폴더의 결과.json에만 적는다');
  const 파일 = 직시청파일(자리);
  if (!파일) throw new Error('직시청_결과.json이 없어 --직시청확인을 적지 않았다 — 먼저 node tools/영상직시청관문.mjs로 네이티브 MP4를 직시청한다');
  const { j: w, 탈 } = 증거읽기(파일);
  if (탈 || !객체인가(w) || w.schema !== 직시청스키마) throw new Error(`직시청_결과.json을 읽지 못해 적지 않았다: ${탈 || `schema가 ${직시청스키마}가 아니다`}`);
  const 무효 = 직시청무효(w);
  if (무효) throw new Error(`직시청_결과.json이 시청 증거가 아니라 적지 않았다 — ${무효}`);
  const 깨짐 = 직시청깨짐(w);
  if (깨짐) throw new Error(`직시청_결과.json 모양이 깨져 적지 않았다 — ${깨짐}`);
  const 기준 = 대상해시(자리, r);
  if (!기준.해시) throw new Error(`적지 않았다 — ${기준해시없음까닭}`);
  const 해시 = 소문자해시(w.videoSha256);
  if (해시 !== 기준.해시) throw new Error('직시청_결과.json의 영상 해시가 지금 납품 후보 MP4와 달라 적지 않았다 — 지금 MP4를 다시 직시청한 뒤 그 결과의 W 번호에 적는다');
  const 무거운 = 무거운직시청(w);
  const 시각 = new Date().toISOString();
  const 더할 = [];
  const 꼴안내 = '"W1@<지문앞8자리>=확정|기각:<까닭>"으로 적는다(대조가 찍은 W 번호@지문 그대로)';
  for (const 글 of 항목들) {
    const 줄 = String(글);
    if (/^\s*[Ww]?\d+(?:@[^=]*)?\s*=\s*고쳐짐/.test(줄)) {
      throw new Error(`「고쳐짐」은 적지 않는다: 「${글}」 — 같은 MP4의 결함은 손으로 닫지 않는다. 고친 뒤 재렌더한 새 MP4를 다시 직시청하면(findings: [] · 새 videoSha256) 저절로 풀린다`);
    }
    const m = /^\s*[Ww](\d+)@([0-9a-fA-F]{8,})\s*=\s*(확정|기각)\s*:([\s\S]+)$/.exec(줄);
    if (!m || !m[4].trim()) {
      if (/^\s*[Ww]?\d+\s*=/.test(줄)) throw new Error(`지문 태그가 없다: 「${글}」 — 재시청으로 W 번호가 다른 지적으로 바뀌었을 수 있어 맨 번호는 받지 않는다. ${꼴안내}`);
      throw new Error(`--직시청확인 꼴이 아니다: 「${글}」 — ${꼴안내}`);
    }
    const n = Number(m[1]);
    if (!(n >= 1 && n <= 무거운.length)) throw new Error(`「W${m[1]}」은 직시청 P0 · P1(${무거운.length}건) 번호가 아니다 — 대조가 찍은 W 번호를 그대로 적는다`);
    const f = 무거운[n - 1];
    const 지문 = 직시청지문(f);
    if (!지문.startsWith(m[2].toLowerCase())) {
      throw new Error(`「W${n}@${m[2]}」의 지문 태그가 지금 W${n}(${표시번호(`W${n}`, 지문)})과 맞지 않는다 — 그 사이 다시 시청해 W${n}이 다른 지적이 됐다. 대조를 다시 돌려 찍힌 태그로 적는다`);
    }
    더할.push({
      번호: `W${n}`, 상태: m[3], 까닭: m[4].trim(), 영상해시: 해시, 지적지문: 지문, 시각,
      항목메타: { 범주: f.category, 심각도: f.severity, 컷: 컷글(f.cutId), 시작초: f.startSec, 끝초: f.endSec },
    });
  }
  const 열쇠 = x => JSON.stringify([소문자해시(x.영상해시), String(x.지적지문 ?? '')]);
  const 바꿀 = new Set(더할.map(열쇠));
  r.직시청확인 = (Array.isArray(r.직시청확인) ? r.직시청확인 : []).filter(x => !(객체인가(x) && 바꿀.has(열쇠(x)))).concat(더할);
  return 더할;
}

/**
 * GC6 · GC8 — 결과.json을 고치는 단 하나의 길. OS 잠금(결과.json.lock.sqlite) 안에서 결과를 새로 읽고, --적기 · --직시청확인을
 * 둘 다 메모리에서 검증 · 계산한 뒤, 둘 다 통과했을 때만 고유 임시 파일에 써서 한 번에 바꿔 넣는다. 하나라도 실패하면 결과.json은 그대로다.
 */
/** 임시 파일로 결과.json을 바꿔 넣는다. Windows는 잠금 없이 결과.json을 읽는 중인 다른 프로세스(대조 읽기)가 있으면 rename이
 *  EPERM · EACCES · EBUSY로 잠깐 실패한다 — 잠금을 쥔 채 짧게 몇 번 다시 해 본다(최대 약 3초). */
function 바꿔넣기(임시, 결과파일) {
  const 쉬기 = new Int32Array(new SharedArrayBuffer(4));
  for (let 번 = 0; ; 번 += 1) {
    try { fs.renameSync(임시, 결과파일); return; } catch (e) {
      if (번 >= 30 || !['EPERM', 'EACCES', 'EBUSY'].includes(e.code)) throw e;
      Atomics.wait(쉬기, 0, 0, 20 + 번 * 5);
    }
  }
}

function 저장하기(결과파일, { 적을것 = [], 직시청확인 = [] } = {}) {
  const 잠금 = OS잠금(`${결과파일}.lock.sqlite`, { 기다림ms: 10000 });
  if (잠금.busy) throw new Error('다른 대조가 이 결과.json을 고치는 중이라 10초 기다려도 잠금을 얻지 못했다 — 잠시 뒤 다시 돌린다');
  let 임시 = '';
  try {
    let r;
    let 적은 = [];
    if (적을것.length) ({ r, 더할: 적은 } = 적기계산(결과파일, 적을것));
    else r = 읽기(결과파일);
    const 직시청적은 = 직시청확인.length ? 직시청판정더하기(결과파일, r, 직시청확인) : [];
    잠금.지키기();
    임시 = `${결과파일}.대조-임시-${process.pid}-${Date.now()}-${Math.random().toString(16).slice(2, 8)}`;
    try {
      fs.writeFileSync(임시, JSON.stringify(r), { encoding: 'utf8', flag: 'wx' });
      바꿔넣기(임시, 결과파일);
      임시 = '';
    } catch (e) { throw new Error(`결과 파일에 쓰지 못했다: ${결과파일} (${e.code || e.message})`); }
    return { 적은, 직시청적은 };
  } finally {
    if (임시) fs.rmSync(임시, { force: true });
    잠금.풀기();
  }
}

/** --직시청확인만 적는다(저장하기의 짧은 이름) */
function 직시청적기(결과파일, 항목들) { return 저장하기(결과파일, { 직시청확인: 항목들 }).직시청적은; }

/* ── 견줌 · 귀 덧붙임 ── */

/** 결과.json 경로 → { 편, 관문, 폴더, 이름 } | null(편의 검수/<굽기전|마감>_* 아래가 아니다) */
function 회차자리(결과파일) {
  const 폴더 = path.dirname(path.resolve(결과파일));
  const 위 = path.dirname(폴더);
  if (path.basename(위).normalize('NFC') !== '검수') return null;
  const 이름 = path.basename(폴더);
  const 관문 = ['굽기전', '마감'].find(g => 이름.normalize('NFC').startsWith(`${g}_`));
  return 관문 ? { 편: path.dirname(위), 관문, 폴더, 이름 } : null;
}

function JSON읽기(파일) {
  try { return JSON.parse(fs.readFileSync(파일, 'utf8').replace(/^﻿/, '')); } catch { return null; }
}

/** 편의 같은 관문 검수 폴더에 견줌 파일이나 결과의 「견줌」 칸이 있나(열린줄을 못 읽었을 때 막을지 가른다) */
function 견줌흔적(편, 관문) {
  try {
    return fs.readdirSync(path.join(편, '검수')).some(n => n.normalize('NFC').startsWith(`${관문}_`)
      && (['견줌실림.json', '견줌결과.json'].some(f => fs.existsSync(path.join(편, '검수', n, f)))
        || Array.isArray((JSON읽기(path.join(편, '검수', n, '결과.json')) || {}).견줌)));
  } catch { return false; }
}

/**
 * 이번 다시 회차에 고친 컷으로 넘겨받은 컷 — 이 회차 실림의 감정 자리 컷(잴 장 · 이어감)과 결과의 컷별(이 회차가 다시 본 컷) · 「컷」을 합친다.
 * 잴 장 상한 때문에 실림에서 빠진 고친 컷도 넘겨받은 컷이다 — 그 컷의 유지 줄이 닫히지 않았으면 끝 코드 2로 남긴다(GPT 검수 GE4).
 */
function 넘겨받은컷(자리, r) {
  const 실림 = JSON읽기(path.join(자리.폴더, '견줌실림.json'));
  const 붙임 = s => String(s ?? '').normalize('NFC').replace(/\s+/g, '');
  const 감정 = 실림 && Array.isArray(실림.칸) ? 실림.칸.filter(k => k && typeof k === 'object' && 붙임(k.칸) === '감정자리') : [];
  const 컷 = v => String(v ?? '').normalize('NFC').trim();
  return new Set([
    ...감정.flatMap(k => [...(Array.isArray(k.잴장) ? k.잴장 : []), ...(Array.isArray(k.이어감) ? k.이어감 : [])]).filter(j => j && typeof j === 'object').map(j => 컷(j.컷)),
    ...(Array.isArray(r.컷별) ? r.컷별 : []).filter(c => c && typeof c === 'object' && c.cut).map(c => 컷(c.cut)),
    ...(Array.isArray(r.컷) ? r.컷 : []).map(컷),
  ].filter(Boolean));
}

/**
 * 결과.json에 적힌 컷표 — 그 회차가 실제로 읽은 표로 열린 줄을 거른다(GPT 검수 GE3). 적히지 않았으면 undefined(편의 컷표.json).
 * 상대 경로는 결과.json 폴더에서 풀고, 없으면 그 경로를 그대로 넘겨 열린줄이 「컷표를 읽지 못했다」로 멈추게 한다 — 상대 경로는 사본이 달라도 같은 자리라
 * 없으면 정말 없는 것이다(편의 같은 이름 표나 기본 컷표.json으로 조용히 바꾸지 않는다 · GPT 6.2 재검수 GC5).
 * 절대 경로는 이 편 폴더 안이면 그대로 쓰고, 바깥(다른 사본 · 다른 PC)이면 적힌 경로에 이 편 폴더 이름 마디가 있을 때(…/<편 폴더 이름>/<나머지>)
 * 이 편 폴더의 같은 자리(<편>/<나머지>)만 찾는다. 그 자리가 없으면 바깥 사본의 표나 편의 같은 이름 표로 바꾸지 않고 null(못 찾음)이다(GA1 · GA16).
 */
function 결과컷표(자리, r) {
  const 표 = r && typeof r.컷표 === 'string' ? r.컷표.trim() : '';
  if (!표) return undefined;
  const 절대 = path.isAbsolute(표) || /^[A-Za-z]:[\\/]/.test(표);
  if (!절대) return path.resolve(자리.폴더, 표);
  const 편폴더 = path.resolve(자리.편);
  const 안 = path.relative(편폴더, path.resolve(표));
  if (안 && !안.startsWith('..') && !path.isAbsolute(안)) return path.resolve(표);
  const 마디 = 표.split(/[\\/]+/).map(m => m.normalize('NFC'));
  const k = 마디.lastIndexOf(path.basename(편폴더).normalize('NFC'));
  const 옮긴 = k >= 0 && k < 마디.length - 1 ? path.join(편폴더, ...마디.slice(k + 1)) : null;
  return 옮긴 && fs.existsSync(옮긴) ? 옮긴 : null;
}

/** 마감 귀 — 가장 최근 귀결과.json(읽히는 것)과 그보다 뒤에 판/귀.json만 있는 회차(싣기 전) */
function 귀읽기(편) {
  let 이름들;
  try { 이름들 = fs.readdirSync(path.join(편, '검수')).filter(n => /^마감_/.test(n.normalize('NFC'))).sort(); } catch { return null; }
  let 최근 = null;
  const 싣기전 = [];
  for (const n of 이름들.reverse()) {
    const 폴더 = path.join(편, '검수', n);
    const 귀결과 = fs.existsSync(path.join(폴더, '귀결과.json')) ? JSON읽기(path.join(폴더, '귀결과.json')) : null;
    if (귀결과 && typeof 귀결과 === 'object') { 최근 = { 폴더: n, 결과: 귀결과 }; break; }
    if (fs.existsSync(path.join(폴더, '판', '귀.json')) && !fs.existsSync(path.join(폴더, '귀결과.json'))) 싣기전.push(n);
  }
  if (!최근 && !싣기전.length) return null;
  const 수 = 최근 && 최근.결과.수 && typeof 최근.결과.수 === 'object' ? 최근.결과.수 : {};
  const n = v => (Number.isFinite(v) ? v : 0);
  return {
    최근: 최근 ? { 폴더: 최근.폴더, 상태: 최근.결과.상태 || '', 걸림: n(수.걸림) + n(수.다시재지못함), 먼저들어보실자리: n(수.먼저들어보실자리), 다시듣지못함: n(수.다시듣지못함) } : null,
    싣기전: 싣기전.reverse(),
  };
}

// 고단가 마감은 증거가 없을 때만 컷표의 예외를 쓴다. 손상된 증거를 예외로 덮지 않는다.
function 마감판정(상태, 정보 = {}) {
  return { 상태, 볼것: ['확인', '예외'].includes(상태) ? 0 : 1, ...정보 };
}

function 마감누락(사유, 안내) {
  if (typeof 사유 === 'string' && [...사유.replace(/\s/gu, '')].length >= 5) {
    return 마감판정('예외', { 사유: maskString(사유.trim()) });
  }
  return 마감판정('누락', { 안내 });
}

/** 견줌(tools/미학맹검.js --견줌만 --편)의 기록. 어느 자리에 섰는지는 알리기만 하고, 지금 납품본을 실제로 견줬는지로 판정한다 */
function 견줌판정(폴더, 기준) {
  const 시안들 = JSON읽기(path.join(폴더, '견줌.json'))?.시안;
  if (!Array.isArray(시안들) || !시안들.length || 시안들.some(s => !소문자해시(s?.해시) || !['위', '사이', '아래'].includes(s.자리))) return 마감판정('깨짐');
  const 이번 = 기준.해시 && 시안들.find(s => 소문자해시(s.해시) === 기준.해시);
  return 이번 ? 마감판정('확인', { 자리: 이번.자리 }) : 마감판정('해시불일치');
}

function 맞대결판정(폴더, 기준) {
  const 집계 = JSON읽기(path.join(폴더, '집계.json'));
  const 열쇠 = JSON읽기(path.join(폴더, '정답열쇠.json'));
  const 종류 = 'synk-pairwise-tournament/v1';
  if (집계?.schema !== 종류 + '#ranking' || !Array.isArray(집계.ranking)
    || !Number.isSafeInteger(집계.votes) || 집계.votes < 0 || !Array.isArray(집계.judges) || !집계.judges.every(빈글아님)
    || !Array.isArray(열쇠?.candidates) || (열쇠.schema !== undefined && 열쇠.schema !== 종류 + '#key')
    || (집계.bracketId ?? null) !== (열쇠.bracketId ?? null)) return 마감판정('깨짐');
  const 후보들 = 열쇠.candidates;
  for (const 목록 of [후보들, 집계.ranking]) {
    if (목록.some(c => !객체인가(c) || !빈글아님(c.id) || (c.isReference !== undefined && typeof c.isReference !== 'boolean')
      || (c.sha256 != null && !소문자해시(c.sha256))) || new Set(목록.map(c => c.id)).size !== 목록.length) return 마감판정('깨짐');
  }
  if (집계.ranking.some(c => !Number.isSafeInteger(c.games) || c.games < 0)) return 마감판정('깨짐');
  if (!기준.해시) return 마감판정('해시불일치');
  let 일치 = false;
  for (const c of 후보들) {
    if (c.isReference) continue;
    // 같은 경로에 다시 렌더한 파일은 심사 당시의 증거가 될 수 없다.
    const 해시 = 소문자해시(c.sha256);
    if (해시 !== 기준.해시) continue;
    if (!집계.votes || !집계.judges.length) return 마감판정('미통과');
    const 순위 = 집계.ranking.find(x => x.id === c.id);
    if (순위?.isReference) return 마감판정('깨짐');
    if (순위?.sha256 != null && 소문자해시(순위.sha256) !== 해시) return 마감판정('해시불일치');
    일치 = true;
    if (순위?.games > 0) return 마감판정('확인', { 투표: 집계.votes, 경기: 순위.games });
  }
  return 마감판정(일치 ? '미통과' : '해시불일치');
}

// 최상급대조.py의 눈신원과 같이 도구 별칭과 모델 버전을 다른 심사자로 세지 않는다.
function 눈신원(누가) {
  const 이름 = 누가.normalize('NFC').trim().toLowerCase().replace(/\s+/g, ' ');
  const 모델 = [
    ['gpt', /gpt|codex|openai|astra|\b(?:sol|o[134])\b|코덱스|지피티|아스트라|오픈에이아이/],
    ['gemini-carbon', /carbon|argon|카본|아르곤/], ['gemini-neon', /neon|네온/],
    ['claude-opus', /opus|오푸스|오퍼스/], ['claude-fable', /fable|페이블/],
    ['claude-sonnet', /sonnet|소넷/], ['claude-haiku', /haiku|하이쿠/],
  ].filter(([, 식]) => 식.test(이름)).map(([id]) => id);
  if (!모델.some(id => id.startsWith('claude-')) && /claude|anthropic|클로드|앤트로픽/.test(이름)) 모델.push('claude');
  if (!모델.some(id => id.startsWith('gemini-')) && /gemini|flash|google|제미나이|플래시/.test(이름)) 모델.push('gemini');
  if (!모델.length && /agy|antigravity/.test(이름)) return 'gemini';
  return 모델.length > 1 ? '' : 모델[0] || 이름;
}

function 회차통과(기록, 우리, 폴더) {
  if (기록.통과 !== true) return false;
  const 신원들 = new Set(), 답들 = new Set();
  for (const 눈 of 기록.눈) {
    if (눈.통과 !== true || (눈.우리 !== undefined && 눈.우리 !== 우리)) return false;
    const 신원 = 눈신원(눈.누가);
    if (!신원 || 신원들.has(신원)) continue;
    if (빈글아님(눈.답)) {
      const 답 = path.resolve(폴더, 눈.답).normalize('NFC').toLowerCase();
      if (답들.has(답)) continue;
      답들.add(답);
    }
    신원들.add(신원);
  }
  for (const 회사 of ['claude', 'gemini']) {
    if ([...신원들].some(s => s.startsWith(회사 + '-'))) 신원들.delete(회사);
  }
  return 신원들.size >= 2;
}

function 최상급판정(폴더, 기준) {
  const 정답 = JSON읽기(path.join(폴더, '정답.json'));
  const 기록 = JSON읽기(path.join(폴더, '기록.json'));
  if (!객체인가(정답?.판) || !Array.isArray(기록?.눈) || typeof 기록.통과 !== 'boolean'
    || 기록.눈.some(x => !빈글아님(x?.누가) || typeof x.통과 !== 'boolean')
    || 정답.판지문 !== 기록.판지문 || (정답.판지문 !== undefined && !빈글아님(정답.판지문))) return 마감판정('깨짐');
  const 후보 = Object.entries(정답.판).filter(([, v]) => v?.누구 === '우리');
  if (후보.length !== 1) return 마감판정('깨짐');
  const [이름, 우리] = 후보[0];
  if (우리.종류 !== '영상') return 마감판정('미통과');
  if (!Array.isArray(우리.해시) || 우리.해시.length !== 1 || !빈글아님(우리.해시[0])
    || !/^(?:[a-f\d]{40}|[a-f\d]{64})$/i.test(우리.해시[0])) return 마감판정('깨짐');
  const 해시 = 우리.해시[0].toLowerCase();
  if (!기준.해시) return 마감판정('해시불일치');
  let 대상 = 기준;
  // 최종 파일이 옮겨져 판목록의 SHA-256만 남은 경우, 출처 파일에서 두 지문이 모두 맞아야 한다.
  if (해시.length === 40 && !기준.sha1 && Array.isArray(우리.출처) && 우리.출처.length === 1 && 빈글아님(우리.출처[0])) {
    const 원본 = 첫있는([path.resolve(폴더, 우리.출처[0])]);
    if (원본) 대상 = 파일지문(원본, true);
  }
  if (대상.해시 !== 기준.해시 || (해시 !== 대상.해시 && 해시 !== 대상.sha1)) return 마감판정('해시불일치');
  return 마감판정(회차통과(기록, 이름, 폴더) ? '확인' : '미통과');
}

const 천장방식 = { 견줌_: 견줌판정, 맞대결: 맞대결판정, 최상급_: 최상급판정 };

function 천장비교덧(검수, 기준, 누락) {
  const 날짜 = n => n.match(/\d{8}-\d{4}/)?.[0] || '';
  const 방식of = n => Object.keys(천장방식).find(k => n.normalize('NFC').startsWith(k));
  // 눈이 막힌 견줌은 견줌.json을 남기지 않는다. 그 회차는 없던 것으로 본다
  const 회차들 = fs.readdirSync(검수, { withFileTypes: true }).filter(d => d.isDirectory()).map(d => d.name)
    .filter(n => 방식of(n) && (방식of(n) !== '견줌_' || fs.existsSync(path.join(검수, n, '견줌.json'))))
    .sort((a, b) => 날짜(b).localeCompare(날짜(a)) || b.localeCompare(a));
  let 최근;
  for (const 회차 of 회차들) {
    const 폴더 = path.join(검수, 회차);
    const 방식 = 방식of(회차);
    const 결과 = { ...천장방식[방식](폴더, 기준()), 방식: 방식.replace('_', ''), 회차 };
    if (결과.상태 !== '해시불일치') return 결과;
    최근 ??= 결과;
  }
  return 최근 || 누락();
}

function vfx마감덧(편, 설정, 기준, 누락) {
  if (설정 !== undefined && !빈글아님(설정)) return 마감판정('깨짐');
  const 폴더들 = 설정 ? [path.resolve(편, 설정.trim())] : fs.readdirSync(편, { withFileTypes: true })
    .filter(d => d.isDirectory() && /^vfx_마감(?:_|$)/.test(d.name.normalize('NFC'))).map(d => path.join(편, d.name));
  const 목록 = [];
  for (const 폴더 of 폴더들) {
    const 파일 = path.join(폴더, '납품_매니페스트.json');
    if (!fs.lstatSync(파일, { throwIfNoEntry: false })) continue;
    const m = JSON읽기(파일);
    const 해시 = 기준().해시;
    const 일치 = !!해시 && [m?.files?.publishedVideo, m?.files?.deliveryMp4].some(f => 소문자해시(f?.sha256) === 해시);
    목록.push({ m, 일치, 이름: path.basename(폴더), 시각: Date.parse(m?.generatedAt) || 0 });
  }
  if (!목록.length) return 누락();
  목록.sort((a, b) => Number(b.일치) - Number(a.일치) || b.시각 - a.시각 || b.이름.localeCompare(a.이름));
  const { m, 일치, 이름 } = 목록[0];
  const 판정 = 상태 => 마감판정(상태, { 폴더: 이름 });
  if (m?.schema !== 'synk-pulse-finish-manifest/v1' || !객체인가(m.ae) || typeof m.ae.skipped !== 'boolean') return 판정('깨짐');
  if (m.ae.skipped) return 판정('AE건너뜀');
  if (m.colorVerified !== true) return 판정('색규격미검증');
  if (!일치) return 판정('해시불일치');
  // depth/mask 경고만으로도 readyForReview가 false가 될 수 있다.
  return { ...판정('확인'), mode: 빈글아님(m.mode) ? m.mode : null, profile: 빈글아님(m.profile) ? m.profile : null };
}

function 신규마감(자리) {
  const 날짜 = 자리?.이름?.normalize('NFC').match(/^마감_(\d{8})(?!\d)/)?.[1];
  return !!날짜 && 날짜 >= '20261217';
}

function 고단가마감(자리, r, 표, 천장차단, vfx차단, 기준) {
  const 편 = (표 === null ? null : JSON읽기(표 || path.join(자리.편, '컷표.json')))?.편;
  const 상대 = p => {
    const 값 = path.relative(process.cwd(), p);
    return path.isAbsolute(값) ? path.basename(p) : 값 || '.';
  };
  const 경로 = 상대(자리.편);
  const 영상 = 빈글아님(r.최종) ? 상대(path.resolve(자리.폴더, r.최종.trim())) : path.join(경로, '최종.mp4');
  const 천장비교 = 천장차단 && 천장비교덧(path.dirname(자리.폴더), 기준, () =>
    마감누락(편?.천장비교제외,
      `node tools/미학맹검.js --견줌만 "${영상}" --편 "${경로}"`));
  const vfx마감 = vfx차단 && vfx마감덧(자리.편, 편?.vfx마감폴더, 기준, () =>
    마감누락(편?.vfx제외,
      `node tools/vfx/마감레일.mjs --계획초안 "${경로}" --밖 "${path.join(경로, 'vfx_계획.json')}"`));
  return { 천장비교, vfx마감 };
}

/** 추가 증거나 차단 대상인 검사가 없으면 null로 두어 기존 출력을 유지한다. */
function 덧붙임(결과파일, r, opts = {}) {
  const 자리 = 회차자리(결과파일);
  if (!자리) return null;
  const 덧 = { 볼것: 0 };
  const 표 = 결과컷표(자리, r);
  const 열린 = 표 === null ? { ok: false, 까닭: `컷표를 읽지 못했다: ${r.컷표} — 이 편 폴더 안에 같은 자리 표가 없다` }
    : 관문본보기.열린줄({ 편: 자리.편, 관문: 자리.관문, 컷표: 표 });
  if (!열린.ok) {
    if (견줌흔적(자리.편, 자리.관문)) { 덧.견줌 = { 못읽음: 열린.까닭 }; 덧.볼것 += 1; }
  } else if (열린.견줌있음) {
    const 까닭별 = 까닭 => 열린.열린컷.filter(x => x.까닭 === 까닭).map(x => x.컷);
    const 넘겨받음 = r.다시 === true ? 넘겨받은컷(자리, r) : new Set();
    const 유지넘겨받음 = 열린.줄.filter(z => z.상태 === '유지' && 넘겨받음.has(z.컷));
    덧.견줌 = {
      관문: 열린.관문, 회차수: 열린.회차.length, 서있는컷: 열린.열린컷.map(x => ({ 컷: x.컷, 까닭: x.까닭 })), 줄: 열린.줄,
      채점전: 까닭별('채점 전'), 파일없음: 까닭별('견줌 파일 없음'), 확인: 까닭별('확인'), 유지넘겨받음: 유지넘겨받음.map(z => z.컷),
    };
    덧.볼것 += 덧.견줌.채점전.length + 덧.견줌.파일없음.length + 덧.견줌.확인.length + 덧.견줌.유지넘겨받음.length;
  }
  if (자리.관문 === '마감') { const 귀 = 귀읽기(자리.편); if (귀) 덧.귀 = 귀; }
  if (자리.관문 === '마감') {
    // 구판에는 정지 그림 심사도 있으므로 요청받은 검사만 실행한다.
    const 대상 = path.basename(결과파일).normalize('NFC').toLowerCase() === '결과.json';
    const 신규 = 신규마감(자리);
    if (대상 && opts.고단가관문건너뜀 && (신규 || opts.천장차단 || opts.vfx차단)) 덧.고단가관문건너뜀 = true;
    const 검사 = 대상 && !opts.고단가관문건너뜀;
    const 천장차단 = 검사 && (신규 || opts.천장차단);
    const vfx차단 = 검사 && (신규 || opts.vfx차단);
    let 지문;
    const 기준읽기 = () => 지문 ??= 대상해시(자리, r, !!천장차단);
    const 증거있음 = 모션색증거(자리) || 직시청파일(자리) || (Array.isArray(r && r.직시청확인) && r.직시청확인.length);
    if (증거있음) {
      const 기준 = 기준읽기();
      const 모 = 모션색덧(자리, 기준);
      if (모) { 덧.모션색 = 모.덧; 덧.볼것 += 모.볼것; }
      const 직 = 직시청덧(자리, r, 기준, !!opts.직시청차단);
      if (직) { 덧.직시청 = 직.덧; 덧.볼것 += 직.볼것; }
    }
    if (천장차단 || vfx차단) {
      const 추가 = 고단가마감(자리, r, 표, 천장차단, vfx차단, 기준읽기);
      for (const [항목, 판정] of Object.entries(추가)) {
        if (판정) { 덧[항목] = 판정; 덧.볼것 += 판정.볼것; }
      }
    }
  }
  return 덧.견줌 || 덧.귀 || 덧.모션색 || 덧.직시청 || 덧.천장비교 || 덧.vfx마감 || 덧.고단가관문건너뜀
    ? { ...덧, 자리, 결과파일: path.resolve(결과파일) } : null;
}

// GC7 — 판정이 아니라 재렌더 · 재시청으로 닫는 길을 먼저 알린다. 판정은 지금 시청본(그 해시 · 그 지적 지문)의 W 번호에만 붙는다
const 직시청해소안내 = '고친 뒤 재렌더 · 재시청한 MP4에서 결함이 사라지면 새 직시청 결과(findings: [], 새 videoSha256)만으로 자동 해소되며, 현재 시청본의 판정만 바꿀 때 --직시청확인 "W1@<지문앞8자리>=확정|기각:<까닭>"을 쓴다(「고쳐짐」은 없다)';

function 안내결과경로(덧) {
  if (!신규마감(덧.자리) && !덧.천장비교 && !덧.vfx마감 && !덧.고단가관문건너뜀) return 덧.결과파일;
  const 상대 = path.relative(process.cwd(), 덧.결과파일).split(path.sep).join('/');
  return path.isAbsolute(상대) || /(?:^|\/)(?:\.\.|Users|home)\//i.test(상대) ? maskString(덧.결과파일) : 상대;
}

function 덧붙임글(덧) {
  const 줄 = [];
  const 자리 = 덧.자리;
  const 폴더 = 이름 => path.join(자리.편, '검수', 이름);
  if (덧.견줌 && 덧.견줌.못읽음) {
    줄.push('', `견줌 줄을 읽지 못했다 — ${덧.견줌.못읽음}. 서 있는 컷을 놓치지 않게 통과로 치지 않는다. 컷표와 검수 폴더를 바로잡고 다시 돌린다.`);
  } else if (덧.견줌) {
    const j = 덧.견줌;
    const 줄들 = new Map(j.줄.map(z => [z.컷, z]));
    줄.push('', `견줌(${j.관문}, 결과가 있는 회차 ${j.회차수}개): ${j.서있는컷.length ? `서 있는 컷 ${j.서있는컷.length} — ${j.서있는컷.map(x => `${x.컷}(${x.까닭})`).join(' · ')}` : '서 있는 컷 없음'}`);
    if (j.확인.length) {
      줄.push(`  정하지 않은 확인 ${j.확인.length}줄 — 검수 세션이 그 장과 견준 두 장, 메모의 까닭을 열어 보고 정하기로 유지나 기각을 적는다:`);
      for (const c of j.확인) 줄.push(`    node tools/관문본보기.js 정하기 "${폴더(줄들.get(c).폴더)}" ${줄들.get(c).이름} 유지|기각`);
    }
    if (j.채점전.length) 줄.push(`  채점 전 ${j.채점전.length}컷: ${j.채점전.join(' · ')} — 검수 세션(메모와 열쇠가 있는 사본)이 node tools/관문본보기.js 채점 "${폴더(줄들.get(j.채점전[0]).폴더)}"를 돌리거나, 그 장을 열어 정하기로 정한다`);
    if (j.파일없음.length) 줄.push(`  견줌 파일 없음 ${j.파일없음.length}컷: ${j.파일없음.join(' · ')} — 그 회차(${줄들.get(j.파일없음[0]).폴더})의 견줌실림.json을 되살리거나 다시 검수한다. 그 장을 열어 정하기로 정할 수도 있다`);
    if (j.유지넘겨받음.length) {
      줄.push(`  이번 다시 회차에 고친 컷으로 넘겨받은 유지 줄 ${j.유지넘겨받음.length}: ${j.유지넘겨받음.map(c => `${c}${줄들.get(c).붙임 ? `(${줄들.get(c).붙임})` : ''}`).join(' · ')} — 검수 세션이 새 장을 열어 고쳐졌으면 이 회차에 정하기로 고쳐짐을 적는다:`);
      for (const c of j.유지넘겨받음) 줄.push(`    node tools/관문본보기.js 정하기 "${자리.폴더}" ${줄들.get(c).이름} 고쳐짐`);
    }
  }
  if (덧.귀) {
    const g = 덧.귀;
    if (g.최근) 줄.push('', `귀(가장 최근 귀결과: ${g.최근.폴더}${g.최근.상태 ? `, 상태 ${g.최근.상태}` : ''}): 걸림 ${g.최근.걸림} · 먼저 들어 보실 자리 ${g.최근.먼저들어보실자리} · 다시 듣지 못한 줄 ${g.최근.다시듣지못함}`);
    else 줄.push('', '귀: 귀결과.json이 아직 없다.');
    if (g.싣기전.length) 줄.push(`  싣기 전: ${g.싣기전.join(' · ')} — 판/귀.json은 있는데 귀결과.json이 없다. 검수 세션이 node tools/마감귀.js 싣기 <검수 폴더>를 돌린다`);
  }
  const 초 = x => (Number.isFinite(Number(x)) ? Number(x).toFixed(2) : '?');
  const 짧은 = h => (h ? String(h).slice(0, 12) : '없음');
  if (덧.모션색) {
    const m = 덧.모션색;
    if (m.상태 === '깨짐') 줄.push('', `모션색 결과를 읽지 못했다 — ${m.파일}: ${m.까닭}. 통과로 치지 않는다. node tools/모션색연속성.js로 다시 계측한다.`);
    else if (m.상태 === '기준해시없음') 줄.push('', `모션색: ${m.까닭} — ${m.파일}`);
    else if (m.상태 === '해시불일치') 줄.push('', `모션색: ${m.까닭} (계측 ${짧은(m.videoSha256)} · 지금 ${짧은(m.대상해시)}, ${m.출처}) — ${m.파일}`);
    else {
      줄.push('', `모션색(해시 일치): 움직임 ${m.motionCount} · 플리커 ${m.flickerCount} · 색 튐 ${m.colorJumpCount} · 의심 구간 ${m.focusWindows.length}`);
      for (const w of m.focusWindows) 줄.push(`  ${초(w.startSec)}–${초(w.endSec)}초 ${w.reason || ''}`.trimEnd());
    }
  }
  if (덧.직시청) {
    const v = 덧.직시청;
    if (v.상태 === '깨짐') 줄.push('', `직시청 결과를 읽지 못했다 — ${v.파일}: ${v.까닭}. 통과로 치지 않는다.`);
    else if (v.상태 === '미시청무효') 줄.push('', `직시청 결과가 시청 증거가 아니다 — ${v.까닭} (${v.파일})`);
    else if (v.상태 === '해시불일치') 줄.push('', `직시청: ${v.까닭} (시청 ${짧은(v.videoSha256)} · 지금 ${짧은(v.대상해시)}, ${v.출처}) — ${v.파일}`);
    else if (v.상태 === '파일없음') 줄.push('', `직시청: ${v.까닭}`);
    else if (v.상태 === '기준해시없음') 줄.push('', `직시청: ${v.까닭} — ${v.파일}`);
    else {
      const 한줄 = x => `${x.표시번호} ${초(x.startSec)}–${초(x.endSec)}초 · ${x.category} · ${x.severity}${x.cutId ? ` · ${x.cutId}` : ''} · ${x.observedEvidence || ''}${x.기존검수일치 ? ' (기존 검수 열린 P0 · P1과 같은 컷)' : ''}`;
      const 센 = p => v.항목.filter(x => x.판정 === p).length;
      줄.push('', `직시청(해시 일치, ${v.모드} 모드): P0 · P1 ${v.항목.length}건 — 확정 ${센('확정')} · 기각 ${센('기각')} · 미처리 ${v.미처리.length}`);
      for (const x of v.항목.filter(y => y.판정)) 줄.push(`  ${한줄(x)} → ${x.판정}${x.까닭 ? `: ${x.까닭}` : ''}${x.이어받은확정 ? ' (같은 MP4의 같은 결함에 적힌 확정을 잇는다)' : ''}`);
      const 차단표시 = v.항목.filter(x => v.차단.includes(x.번호)).map(x => x.표시번호);
      if (v.차단.length) 줄.push(`  [직시청 차단] ${차단표시.join(' · ')} — 확정${v.모드 === '차단' ? ' · 미처리' : ''} P0 · P1은 끝 코드 2다. ${직시청해소안내}`);
      const 미처리 = v.항목.filter(x => !x.판정);
      if (미처리.length) {
        if (v.모드 === '관찰') {
          줄.push('', '!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!', `[직시청 관찰 경고] 판정하지 않은 직시청 P0 · P1 ${미처리.length}건 — 관찰 모드라 끝 코드에 넣지 않았다. 검수 세션이 MP4를 직접 보고 판정을 적는다:`);
        } else {
          줄.push('', `[직시청 차단] 판정하지 않은 직시청 P0 · P1 ${미처리.length}건 — 검수 세션이 MP4를 직접 보고 판정을 적는다:`);
        }
        for (const x of 미처리) 줄.push(`  ${한줄(x)}`);
        줄.push(`  node tools/영상관문대조.js "${안내결과경로(덧)}" --직시청확인 "${미처리[0].표시번호}=확정|기각:<까닭>"`, `  ${직시청해소안내}`);
        if (v.모드 === '관찰') 줄.push('!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!');
      }
    }
  }
  if (덧.고단가관문건너뜀) 줄.push('[주의] 고단가 마감 관문(천장 비교 · AE 마감)을 건너뛰었다(--고단가관문건너뜀 / SYNK_고단가마감관문=끔)');
  for (const [이름, 결과] of [['천장 비교', 덧.천장비교], ['VFX AE 마감', 덧.vfx마감]]) {
    if (!결과) continue;
    const 내용 = [결과.회차, 결과.자리 && `고르신 판과 견준 자리: ${결과.자리}`, 결과.폴더, 결과.mode, 결과.profile, 결과.사유].filter(Boolean);
    줄.push('', [이름, 결과.상태, ...내용].join(' '));
    if (결과.안내) 줄.push('  ' + 결과.안내);
  }
  return 줄;
}

const 도움말 = [
  '쓰는 법: node tools/영상관문대조.js <결과.json> [--앞결과 <지난 결과.json>] [--json] [--순환] [--적기 "<이름>=고쳐짐:<본 것>" …] [--직시청차단] [--직시청확인 "W1@<지문앞8자리>=확정|기각:<까닭>" …]',
  '20261217 이후 마감은 천장 비교와 AE 마감 증거를 요구합니다. 구판은 --천장차단 또는 --vfx차단으로 강제합니다.',
  'SYNK_천장차단=1, SYNK_VFX차단=1도 같습니다. --고단가관문건너뜀 또는 SYNK_고단가마감관문=끔은 두 검사만 끕니다.',
];

function 실행(argv) {
  const 인자 = argv.slice();
  if (인자.length === 1 && ['--도움말', '--help', '-h'].includes(인자[0])) return { 코드: 0, 줄: 도움말 };
  const json = 인자.includes('--json');
  const 순환 = 인자.includes('--순환');
  const 앞자리 = 인자.indexOf('--앞결과');
  const 앞결과 = 앞자리 >= 0 ? 인자[앞자리 + 1] : '';
  const 적을것 = [];
  const 뺄자리 = new Set();
  if (앞자리 >= 0) { 뺄자리.add(앞자리); 뺄자리.add(앞자리 + 1); }
  인자.forEach((x, i) => { if (x === '--적기') { 뺄자리.add(i); 뺄자리.add(i + 1); 적을것.push(인자[i + 1]); } });
  const 직시청확인 = [];
  인자.forEach((x, i) => { if (x === '--직시청확인') { 뺄자리.add(i); 뺄자리.add(i + 1); 직시청확인.push(인자[i + 1]); } });
  const 직시청차단 = 인자.includes('--직시청차단') || process.env.SYNK_직시청차단 === '1';
  const 플래그 = 인자.filter((x, i) => !뺄자리.has(i));
  const 천장차단 = 플래그.includes('--천장차단') || process.env.SYNK_천장차단 === '1';
  const vfx차단 = 플래그.includes('--vfx차단') || process.env.SYNK_VFX차단 === '1';
  const 고단가관문건너뜀 = 플래그.includes('--고단가관문건너뜀') || process.env.SYNK_고단가마감관문 === '끔';
  const 나머지 = 플래그.filter(x => !['--json', '--순환', '--직시청차단', '--천장차단', '--vfx차단', '--고단가관문건너뜀'].includes(x));
  if (나머지.length !== 1 || (앞자리 >= 0 && !앞결과) || 적을것.some(x => !x) || 직시청확인.some(x => !x)) {
    return { 코드: 1, 줄: 도움말 };
  }
  const 결과파일 = path.resolve(나머지[0]);
  const 앞 = 앞결과 ? path.resolve(앞결과) : '';
  if (적을것.length && 앞) return { 코드: 1, 줄: ['--적기는 --앞결과와 함께 쓰지 않는다 — 결과.json에 적힌 「앞결과」 사슬로만 적는다. 앞 결과 파일의 자리가 바뀌었으면 결과.json의 「앞결과」를 먼저 바로잡는다'] };
  let d;
  let 적은 = [];
  let 직시청적은 = [];
  try {
    // GC8 — --적기와 --직시청확인을 함께 주면 둘 다 검증한 뒤 한 번에 쓴다(어느 쪽이든 실패하면 결과.json은 그대로 · 끝 코드 1)
    if (적을것.length || 직시청확인.length) ({ 적은, 직시청적은 } = 저장하기(결과파일, { 적을것, 직시청확인 }));
    d = 대조(결과파일, 앞, 순환);
  } catch (e) {
    // 구판의 일반 경로 오류는 원문 그대로 두고 개인 경로만 가린다.
    return { 코드: 1, 줄: [/[a-z]:[\\/]+users[\\/]|\/(?:home|Users)\//i.test(e.message) ? maskString(e.message) : e.message] };
  }
  // 끊긴 사슬은 열린 지적을 다 읽지 못한 것이라 통과(0)로 치지 않는다
  const 걸림 = d.넣을것.length + d.따져볼것.length + d.번호확인.length + d.안본것.length + (d.끊김 ? 1 : 0);
  const 머리 = 적은.length ? [`결과.json에 검수 세션이 본 것 ${적은.length}줄을 적었다: ${적은.map(x => `${x.번호} ${x.상태}`).join(' · ')}`, ''] : [];
  if (직시청적은.length) 머리.push(`결과.json에 직시청 판정 ${직시청적은.length}줄을 적었다: ${직시청적은.map(x => `${표시번호(x.번호, x.지적지문)} ${x.상태}`).join(' · ')}`, '');
  // 견줌 · 귀 — 파일이 없으면 null이라 출력과 끝 코드가 예전 그대로다
  let 덧 = null;
  try { 덧 = 덧붙임(결과파일, 읽기(결과파일), { 직시청차단, 천장차단, vfx차단, 고단가관문건너뜀 }); }
  catch (e) { 덧 = { 볼것: 1, 견줌: { 못읽음: maskString(e.message) }, 자리: 회차자리(결과파일) || { 편: '', 폴더: '' } }; }
  const 끝코드 = 걸림 || (덧 && 덧.볼것) ? 2 : 0;
  const 보호 = 신규마감(덧?.자리 ?? 회차자리(결과파일)) || 덧?.천장비교 || 덧?.vfx마감 || 덧?.고단가관문건너뜀;
  const 보고 = 값 => 보호 ? maskPrivate(값) : 값;
  if (json) {
    const 덧값 = 덧 ? {
      ...(덧.견줌 ? { 견줌: 덧.견줌 } : {}), ...(덧.귀 ? { 귀: 덧.귀 } : {}),
      ...(덧.모션색 ? { 모션색: 덧.모션색 } : {}), ...(덧.직시청 ? { 직시청: 덧.직시청 } : {}),
      ...(덧.천장비교 ? { 천장비교: 덧.천장비교 } : {}), ...(덧.vfx마감 ? { vfx마감: 덧.vfx마감 } : {}),
      ...(덧.고단가관문건너뜀 ? { 고단가관문건너뜀: true } : {}),
    } : {};
    return { 코드: 끝코드, 줄: [JSON.stringify(보고({ ...d, 적은, ...덧값 }), null, 1)], 대조: d, 적은 };
  }
  return { 코드: 끝코드, 줄: 보고(머리.concat(보고글(d), 덧 ? 덧붙임글(덧) : [])), 대조: d, 적은 };
}

if (require.main === module) {
  const { 코드, 줄 } = 실행(process.argv.slice(2));
  console.log(줄.join('\n'));
  process.exitCode = 코드;
}

module.exports = { 대조, 실행, 적기, 직시청적기, 저장하기, 직시청지문, 사슬읽기, 풀기, 장부짓기, 파일해시 };
