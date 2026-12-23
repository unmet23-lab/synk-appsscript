#!/usr/bin/env node
'use strict';
/**
 * 카본 스튜디오 — Google AI Studio 놀이터의 카본으로 글 묶음을 보내 답 파일을 받는 실행기(12-17 유호님 「전부 1,2,3 제대로 업그레이드 부탁해」).
 *
 * 왜: Gemini 앱(tools/아르곤웹.js)은 100KB 넘는 검수 묶음을 12-16 ~ 12-17에 18번 보내 2번만 받았다. AI 스튜디오 놀이터는 같은 카본(gemini-4-carbon)을
 *   사고 High로 돌리고 출력 길이를 131,072로 올리면 같은 200KB 묶음을 6~9분에 검수 답꼴 그대로 낸다(docs/현장노트/AI_CLI.md#ai-studio-web-20261217).
 *   agy 카본도 high가 가장 높은 단계라 답의 깊이는 agy와 같고, agy 몫을 쓰지 않는다.
 * 무엇을 보내나: 무료 등급이라 프롬프트와 답이 검토 · 학습에 쓰일 수 있다(약관 화면 문구). 공개 저장소에 있는 코드 · 문서 같은 공개 자료만 보낸다 —
 *   학생 말(대표 노트 동의녹음), 고객 · 영업 메일처럼 개인정보가 든 일은 보내지 않는다. 그림 · 영상은 받지 않는다(Gemini 앱 길).
 * 어떻게: Gemini 앱과 같은 Ultra 여덟 계정 · 공용 차례 gemini 줄 · ego 자리(답을 기다리는 동안은 돌려준다)를 쓰고, 페이지는 tools/아르곤스튜디오.mjs다.
 *   줄마다 공간은 synk-argon-studio-<키>(Gemini 앱 공간과 따로), 차례를 내려놓기 전에 그 공간을 치운다(tools/아르곤웹정리.mjs).
 * Gemini 앱과 다른 점:
 *   - 임시 채팅이라 보낸 대화를 나중에 읽을 길이 없다 — 실패하면 그 줄의 스튜디오를 쉬게 하고 다른 줄로 다시 보낸다(한 작업 최대 세 줄).
 *   - 줄 쉼은 Gemini 앱 몫과 따로 둔다(공용차례 폴더의 <줄>.스튜디오쉼) — 놀이터 한도가 앱 한도와 다르다.
 *   - 지시문 4,300자 한도가 없다 — 글 파일은 지시 뒤에 이름 머리와 함께 붙여 넣는다(tools/아르곤웹.js 스튜디오글).
 *   - 이름 붙은 ego 줄(Default 프로필)은 쓰지 않는다 — 놀이터 첫 약관 동의는 Profile 7에서만 했다(12-17 여덟 계정).
 *   - 쓰던 계정에 사라졌다 다시 뜨는 「AI Studio에 오신 것을 환영합니다」 약관 창(12-18)은 Ultra 여덟 계정이면 허락 원문(기본약관허락)을 JOB에 실어
 *     페이지가 그 창의 「계속」만 누르고 잇게 한다(유호님 12-18 「여덟 계정 모두 자동으로」). 누른 횟수는 쓰임 기록의 「약관」 칸에 남는다.
 *
 * 쓰기:
 *   node tools/아르곤스튜디오.js 보내기 <작업.json…> [--역할 <카본검수|기본|…>] [--줄 <c,d…>] [--이름 <차례 이름>] [--모델 <모델 이름>] [--검색] [--덮어쓰기]
 *   작업.json = { files(글 파일), prompt | promptFile, out, head?, answerMin?, 스튜디오?: { 모델, 검색, 사고, 출력 } }
 *   --모델(기본 gemini-4-carbon) · --검색(Google 검색 근거 켬, 기본 끔)은 작업 파일의 스튜디오 칸보다 앞선다.
 * 부르는 곳: tools/lib/카본웹부르기.js 카본웹묻기({ 곳: '스튜디오' }) · 스튜디오검수부르기(검수묶음의 그림 없는 의뢰서 — 12-17 100KB 넘는 백엔드, 12-18 크기와 상관없이).
 */
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const 웹 = require('./아르곤웹.js');
const 제미나이역할 = require('./lib/제미나이역할.js');

const 기본모델 = 'gemini-4-carbon';
const 기본사고 = 'High';
const 기본출력 = 131072;
const 사고들 = ['Minimal', 'Low', 'Medium', 'High'];
const 모델꼴 = /^[a-z0-9][a-z0-9.-]{2,60}$/;
const 글상한 = 4 * 1024 * 1024; // 지시와 붙인 글을 합친 바이트 — 넘으면 나눠 보낸다(카본 문맥 안에서도 입력칸 · 토큰 셈이 느려진다)
const 글아닌붙임 = /\.(?:png|jpe?g|webp|gif|bmp|heic|heif|mp4|mov|webm|mkv|avi|m4v|mp3|m4a|wav|ogg|flac|aac|pdf|zip|docx?|xlsx?|pptx?|hwp)$/i;
// 쉼(분) — 한도는 놀이터 몫이 몇 시간 단위로 돌아와 3시간, 계정 일(온보딩 · 계정 다름 · 로그인 · 모델 없음)은 사람이 고칠 때까지 12시간,
// 화면이 바뀌어 누를 자리를 못 찾은 줄은 2시간, 그 밖(오류 · 빈 답 · 늦음 · 안 보내짐 · 권한 창)은 30분, 까닭을 모르는 실패는 15분
const 쉼분 = Object.freeze({ 한도: 180, 온보딩: 720, 계정다름: 720, 로그인: 720, 모델없음: 720, 화면다름: 120, 권한창: 30, 오류: 30, 빈답: 30, 늦음: 30, 안보내짐: 30, 실패: 15 });
// 약관 창 허락(12-18) — 「AI Studio에 오신 것을 환영합니다 … '계속'을 클릭하면 Gemini API 추가 서비스 약관 및 Google 개인정보처리방침에 동의」 창이
// 쓰던 계정에도 사라졌다 다시 떠(12-18 03:29 ~ 11:09 g · f · b · h 줄) 그 줄의 스튜디오를 2시간씩 놀렸다. 유호님이 Ultra 여덟 계정 모두 실행기가
// 「계속」을 누르게 고르셨다. 이 허락은 그 창 하나와 아래 여덟 계정에만 쓴다 — 처음 쓰는 계정의 /onboarding, 다른 창, 체크 칸은 그대로 누르지 않는다
const 기본약관허락 = '유호님 2026-12-18 「AI 스튜디오 약관 창을 실행기가 만나면 「계속」을 누르고 넘어가게 할까요?」에 「여덟 계정 모두 자동으로」';
const 약관허락계정 = Object.freeze(['77yuhbs', 'unmet25', '77unmet', 'synk.yuh', 'unmet22', 'yuhobuilds', 'unmet23', 'unmet29']);
const 약관허락 = (계정) => (약관허락계정.includes(String(계정 || '')) ? 기본약관허락 : '');
const 설정 = {
  최대시도: 3, // 한 작업이 설 줄 수(실패한 줄은 비켜 다른 계정 줄로)
  살핌: 150_000, // 차례 살아있음을 알리는 간격
};
const 시각 = () => new Date().toLocaleTimeString('sv-SE', { timeZone: 'Asia/Seoul' });
const 때 = (ms) => new Date(ms).toLocaleTimeString('sv-SE', { timeZone: 'Asia/Seoul' }).slice(0, 5);

const 스튜디오공간 = (줄) => `synk-argon-studio-${웹.줄키(줄) || 'a'}`;
const 보냄표시경로 = (out) => `${out}.스튜디오보냄.json`;
const 쉼파일 = (줄) => path.join(path.dirname(웹.차례경로()), `${줄}.스튜디오쉼`);

function 스튜디오쉼(줄, 지금 = Date.now()) {
  try { const j = JSON.parse(fs.readFileSync(쉼파일(줄), 'utf8')); return j && Number(j.까지) > 지금 ? j : null; } catch { return null; }
}
// 쉬게 한다 — 이미 더 오래 쉬고 있으면 줄이지 않는다. 못 적으면(폴더 없음) 이 실행 안에서도 쉬지 않는다
function 스튜디오쉬게(줄, 꼴, 까닭 = '', 누가 = '', 지금 = Date.now()) {
  const 까지 = 지금 + (쉼분[꼴] || 쉼분.실패) * 60_000;
  const 옛 = 스튜디오쉼(줄, 지금);
  if (옛 && Number(옛.까지) >= 까지) return 옛;
  const j = { 까지, 꼴, 까닭: String(까닭 || '').slice(0, 200), 누가, 때: new Date(지금).toISOString() };
  try { fs.writeFileSync(쉼파일(줄), JSON.stringify(j), 'utf8'); } catch { /* 못 적음 */ }
  return j;
}

// 실패 꼴 → 쉼 꼴(쉼분의 열쇠). 모르는 꼴은 「실패」(15분)
const 쉼꼴 = (꼴) => (Object.prototype.hasOwnProperty.call(쉼분, 꼴) ? 꼴 : '실패');

// 실행기 출력 → 결과. 페이지는 {"step":"done"} 또는 {"step":"fail","kind":…}를 남긴다. 받았는지는 이번 실행에 새로 써진 답 파일(받은답)로도 본다.
// 약관 창의 「계속」을 누른 횟수(12-18, {"step":"terms","눌림":true})는 결과의 「약관」으로 붙여 쓰임 기록에 남긴다(허락이 언제 쓰였나 보기)
function 결과가르기(출력, 받은답 = null) {
  const 줄들 = String(출력 || '').split(/\r?\n/);
  const steps = 줄들.map((l) => { const s = l.trim(); if (!s.startsWith('{')) return null; try { return JSON.parse(s); } catch { return null; } }).filter((x) => x && x.step);
  const 약관 = steps.filter((x) => x.step === 'terms' && x.눌림 === true).length;
  const 붙임 = 약관 ? { 약관 } : {};
  const done = steps.find((x) => x.step === 'done');
  if (done || 받은답) return { 결과: '받음', 글자: done ? done.chars : 받은답.글자, url: (done && done.url) || '', ...(done && done.초 ? { 초: done.초 } : {}), ...붙임 };
  const f = steps.find((x) => x.step === 'fail');
  if (f) return { 결과: '실패', 꼴: String(f.kind || '실패'), 까닭: String(f.why || ''), ...(f.kind === '권한창' ? { 권한창: f.권한 || '?' } : {}), ...붙임 };
  const 권한 = 웹.권한창꼴(출력);
  if (권한) return { 결과: '실패', 꼴: '권한창', 권한창: 권한, 까닭: `브라우저 권한 창(${권한})이 떠 ego가 작업 공간을 사람에게 넘겼다(창은 누르지 않음)` };
  const 꼬리 = 줄들.filter((l) => l.trim() && !l.trim().startsWith('{"step"')).slice(-2).join(' / ');
  return { 결과: '실패', 꼴: '실패', 까닭: 꼬리.slice(0, 300) || '출력 없이 끝남' };
}

// 작업 — 아르곤웹.js 작업만들기(지시 · 답 · 글 파일 · 답분)에 스튜디오 칸을 더한다. --모델 · --검색이 작업 파일보다 앞선다
function 스튜디오칸(j = {}, o = {}) {
  const s = (j && typeof j.스튜디오 === 'object' && j.스튜디오) || {};
  return {
    모델: String(o.모델 || s.모델 || 기본모델),
    사고: String(s.사고 || 기본사고),
    출력: Number(s.출력) || 기본출력,
    검색: o.검색 === true || s.검색 === true,
  };
}
function 작업만들기(j, dir, 이름, o = {}) {
  // 공간은 줄을 잡은 뒤 줄마다(스튜디오공간) 정한다 — 여기 기본값은 Gemini 앱 공간이 아닌 스튜디오 공간
  return { ...웹.작업만들기(j, dir, 이름, o), space: o.공간 || j.space || 'synk-argon-studio', 곳: '스튜디오', 스튜디오: 스튜디오칸(j, o) };
}
function 작업읽기(file, o = {}) {
  const full = path.resolve(file);
  let j;
  try { j = JSON.parse(fs.readFileSync(full, 'utf8')); } catch (e) { return { 이름: path.basename(full), files: [], prompt: '', out: '', 곳: '스튜디오', 스튜디오: 스튜디오칸({}, o), 읽기오류: `작업 파일을 못 읽음: ${full} — ${e.message}` }; }
  return 작업만들기(j, path.dirname(full), path.basename(full).replace(/\.json$/i, ''), o);
}

function 작업문제(job) {
  const 문제 = [];
  if (job.읽기오류) 문제.push(job.읽기오류);
  if (!job.out) 문제.push('「out」(답 파일)이 없다');
  else if (!fs.existsSync(path.dirname(job.out))) 문제.push(`답 폴더가 없다: ${path.dirname(job.out)}`);
  if (!job.prompt && !job.읽기오류) 문제.push('지시문이 비었다');
  let 바이트 = Buffer.byteLength(String(job.prompt || ''), 'utf8');
  for (const f of job.files || []) {
    if (!fs.existsSync(f)) { 문제.push(`파일이 없다: ${f}`); continue; }
    if (글아닌붙임.test(f)) { 문제.push(`글 파일만 붙인다 — ${path.basename(f)}(그림 · 영상 · 소리 · PDF는 Gemini 앱 길 tools/아르곤웹.js)`); continue; }
    바이트 += fs.statSync(f).size;
  }
  const 이름들 = (job.files || []).map(웹.칩이름);
  const 겹침 = 이름들.filter((n, i) => 이름들.indexOf(n) !== i);
  if (겹침.length) 문제.push(`글 파일 이름이 겹친다(이름 머리로 가른다): ${[...new Set(겹침)].join(', ')}`);
  if (바이트 > 글상한) 문제.push(`지시와 글이 ${Math.round(바이트 / 1024)}KB — ${Math.round(글상한 / 1024)}KB 안으로 나눠 보낸다`);
  const s = job.스튜디오 || {};
  if (!모델꼴.test(String(s.모델 || ''))) 문제.push(`모델 이름이 이상하다: ${s.모델}`);
  if (!사고들.includes(s.사고)) 문제.push(`사고 수준은 ${사고들.join(' · ')} 가운데 하나(지금 ${s.사고})`);
  if (!(Number.isInteger(s.출력) && s.출력 >= 1024 && s.출력 <= 1_048_576)) 문제.push(`출력 길이는 1,024 ~ 1,048,576 사이 정수(지금 ${s.출력})`);
  return 문제;
}

// 이번에 설 수 있는 줄 — 역할 차례로, 고른 줄 · 켜진 줄 · 메인 ego 줄 · 스튜디오가 쉬지 않는 줄 · 이 작업이 아직 안 서 본 줄.
// 해지한 Ultra 구독이 끝난 계정의 줄은 끝나는 날 0시(서울)부터 뺀다(12-19, tools/lib/제미나이역할.js 구독끝 — 앱 줄과 같은 날)
function 설줄(줄들, 역할, { 고른 = null, 해본 = [], 지금 = Date.now() } = {}) {
  return 웹.역할줄차례(줄들 || [], 역할)
    .filter((l) => (!고른 || 고른.includes(l.키)) && !l.꺼짐 && !웹.꺼진줄(l.줄) && !l.ego && !스튜디오쉼(l.줄, 지금) && !해본.includes(l.줄)
      && !웹.구독끝난줄(l));
}

function 줄이름(jobs, o = {}) {
  if (o.이름) return o.이름;
  return `argonstudio-${crypto.createHash('sha1').update(jobs.map((j) => j.out).join('|')).digest('hex').slice(0, 6)}`;
}

async function 돌리기(jobs, o = {}) {
  const 문제 = jobs.flatMap((j) => 작업문제(j).map((p) => `${j.이름}: ${p}`));
  if (문제.length) { for (const p of 문제) console.error(`  ✗ ${p}`); console.error('작업 파일을 고친 뒤 다시 부른다(아무것도 보내지 않았다).'); return 2; }
  if (o.줄 === true || (o.줄 !== undefined && !/^[a-z](,[a-z])*$/.test(String(o.줄)))) { console.error('--줄 뒤에는 줄 키(c · c,d처럼 — 차례.py gemini 줄들)를 쓴다'); return 2; }
  let 역할;
  try { 역할 = 제미나이역할.역할정하기(o.역할); } catch (e) { console.error(e.message); return 2; }
  const 이름 = 줄이름(jobs, o);
  if (/[_\s]/.test(이름)) { console.error('--이름에는 밑줄 · 띄어쓰기를 쓰지 않는다(예: review-studio)'); return 2; }
  const 고른 = 웹.고른줄키(o);
  const 결과 = [];
  let 멈춤 = '';
  for (const job of jobs) {
    if (멈춤) { 결과.push({ 작업: job, 결과: '안 함', 까닭: 멈춤 }); continue; }
    if (웹.답있음(job.out) && !o.덮어쓰기) { 결과.push({ 작업: job, 결과: '건너뜀', 까닭: '답 파일이 이미 있다(--덮어쓰기로 다시)' }); continue; }
    const 해본 = [];
    let 마지막 = null;
    let 시도 = 0;
    while (시도 < 설정.최대시도 && !멈춤) {
      const 후보 = 설줄(웹.줄들읽기(), 역할, { 고른, 해본 });
      if (!후보.length) {
        마지막 = 마지막 ? { ...마지막, 까닭: `${마지막.까닭} · 더 설 줄이 없다(스튜디오가 쉬거나 꺼진 줄뿐)` }
          : { 결과: '안 함', 까닭: `설 줄이 없다 — ${고른 ? `고른 줄(${고른.join(',')})` : '모든 줄'}이 꺼졌거나 스튜디오가 쉬고 있거나 계정 구독이 끝났다(공용차례 폴더 <줄>.스튜디오쉼 · tools/lib/제미나이역할.js 구독끝)` };
        break;
      }
      await 웹.차례기다리기(이름, `카본 스튜디오 — ${job.이름}`, `줄:${후보.map((l) => l.키).join(',')}`);
      const 줄글 = 웹.차례(['계정', 이름]).out;
      const u = 웹.계정번호(줄글);
      const 계정 = 웹.계정이름(줄글);
      const 줄 = 웹.줄표(줄글) || 'gemini-a';
      const 서버 = 웹.줄서버(줄글);
      if (u === null || !계정) { 웹.차례(['내려놓기', 이름]); throw new Error(`잡은 줄의 계정 주소 · 이름을 못 읽음: ${줄글}`); }
      // 앞선 요청이 실패하며 대기 중인 후보에 쉼을 걸 수 있다. 이때는 전송 횟수를 쓰지 않는다.
      if (!후보.some(l => l.줄 === 줄 && l.계정 === 계정)) {
        웹.차례(['내려놓기', 이름]);
        throw new Error('대기 중 스튜디오 계정이 바뀌어 전송 중지');
      }
      if (스튜디오쉼(줄) || 웹.꺼진줄(줄) || 웹.구독끝난줄({ 계정 })) {
        if (웹.차례(['내려놓기', 이름]).code !== 0) throw new Error('스튜디오 대기 중 배정된 차례를 돌려주지 못했다');
        해본.push(줄);
        console.log(`  ${시각()} ${줄} 대기 중 사용 중지 또는 휴식으로 변경돼 전송 없이 반환`);
        continue;
      }
      시도 += 1;
      const j = { ...job, 줄, 서버, space: 스튜디오공간(줄), profile: 서버 ? 웹.다른에고프로필 : (job.profile || 웹.기본프로필), 보냄표시: 보냄표시경로(job.out),
        약관허락: 약관허락(계정) }; // 허락받은 여덟 계정이면 페이지가 약관 창의 「계속」을 누른다(12-18)
      let 잃음 = false;
      const 살 = setInterval(() => { if (웹.차례(['살아있음', 이름]).code !== 0) 잃음 = true; }, 설정.살핌);
      if (typeof 살.unref === 'function') 살.unref();
      const 바이트 = Buffer.byteLength(String(job.prompt || ''), 'utf8') + (job.files || []).reduce((n, f) => n + (fs.existsSync(f) ? fs.statSync(f).size : 0), 0);
      const s = job.스튜디오 || {};
      console.log(`  ${시각()} 스튜디오 ${job.이름} — ${줄}(${계정} · /u/${u}) · 글 ${Math.round(바이트 / 1024)}KB · ${s.모델} 사고 ${s.사고} · 출력 ${s.출력}${s.검색 ? ' · 검색 근거' : ''} · ${시도}번째`);
      let r;
      const 시작 = Date.now();
      try {
        const run = await 웹.페이지돌리기(j, u, '보내기', 계정, { 이름, 그만: () => 잃음 });
        r = run.그만 ? { 결과: '실패', 꼴: '실패', 까닭: '차례를 잃었다(보내지 않음)' }
          : { ...결과가르기(run.출력, 웹.새답(job.out, 시작)), 실행기기록: run.기록, 종료코드: run.code };
      } finally {
        clearInterval(살);
        fs.rmSync(보냄표시경로(job.out), { force: true });
        await 웹.공간정리(j.space, 서버);
        console.log(`  차례 · ${String(웹.차례(['내려놓기', 이름]).out || '').split(/\r?\n/).pop()}`);
      }
      웹.쓰임기록(줄, 계정, 이름, { ...j, 할일: '보내기' }, r, o.역할 || '', '스튜디오');
      마지막 = r;
      if (r.결과 === '받음') { console.log(`  ${시각()} 받음 — ${job.out} (${r.글자}자${r.초 ? ` · ${r.초}초` : ''})`); break; }
      해본.push(줄);
      // 로봇 확인(sorry)은 같은 회선이라 다른 줄도 같다 — 멈춘다(줄은 끄지 않는다 · Gemini 앱 실행기가 같은 화면을 보면 끈다)
      if (r.꼴 === '멈춤') { 멈춤 = r.까닭; break; }
      const 쉼 = 스튜디오쉬게(줄, 쉼꼴(r.꼴), r.까닭, 이름);
      console.log(`  ${시각()} ${줄}(${계정}) 스튜디오 ${r.꼴} — ${String(r.까닭 || '').slice(0, 160)} · 이 줄의 스튜디오는 ${때(Number(쉼.까지))}까지 쉰다${시도 < 설정.최대시도 ? ' · 다른 줄로 다시 보낸다' : ''}`);
    }
    결과.push({ 작업: job, ...(마지막 || { 결과: '안 함', 까닭: 멈춤 || '' }) });
  }
  return 보고(결과, 멈춤);
}

function 보고(결과, 멈춤) {
  const 셈 = (k) => 결과.filter((x) => x.결과 === k).length;
  console.log(`\n카본 스튜디오 · ${결과.length}건 — 받음 ${셈('받음')} · 실패 ${셈('실패')} · 건너뜀 ${셈('건너뜀')} · 안 함 ${셈('안 함')}`);
  for (const x of 결과) {
    const j = x.작업;
    if (x.결과 === '받음') console.log(`  받음  ${j.이름} → ${j.out} (${x.글자}자)`);
    else console.log(`  ${x.결과}  ${j.이름} — ${x.꼴 ? `${x.꼴} · ` : ''}${x.까닭 || ''}`);
    if (x.실행기기록) console.log(`        실행기 원문 · ${x.실행기기록.폴더} (종료 ${x.종료코드})`);
  }
  if (멈춤) console.log(`멈춤: ${멈춤}`);
  return 결과.every((x) => x.결과 === '받음' || x.결과 === '건너뜀') ? 0 : 1;
}

async function main(argv) {
  let o;
  try { o = 웹.parseArgs(argv); } catch (e) { console.error(e.message); return 2; }
  const [cmd, ...rest] = o._;
  if (cmd === '보내기' && rest.length) return 돌리기(rest.map((f) => 작업읽기(f, o)), o);
  console.error('사용: node tools/' + path.basename(__filename) + ' 보내기 <작업.json…> [--역할 <카본검수|기본|…>] [--줄 <c,d…>] [--이름 <차례 이름>] [--모델 <모델 이름>] [--검색] [--덮어쓰기]\n'
    + '      작업.json = { files(글 파일), prompt | promptFile, out, head?, answerMin?, 스튜디오?: { 모델, 검색, 사고, 출력 } } — 공개 자료만 보낸다(무료 등급은 검토 · 학습에 쓰일 수 있다)');
  return 2;
}

module.exports = {
  기본모델, 기본사고, 기본출력, 글상한, 쉼분, 설정, 스튜디오공간, 보냄표시경로, 쉼파일, 스튜디오쉼, 스튜디오쉬게, 쉼꼴, 결과가르기,
  기본약관허락, 약관허락계정, 약관허락,
  스튜디오칸, 작업만들기, 작업읽기, 작업문제, 설줄, 줄이름, 돌리기, 보고, main,
};

if (require.main === module) {
  main(process.argv.slice(2)).then((c) => { process.exitCode = c; }, (e) => { console.error(e.stack || e.message); process.exitCode = 1; });
}
