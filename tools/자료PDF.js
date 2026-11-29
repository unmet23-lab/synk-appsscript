#!/usr/bin/env node
/**
 * 자료PDF — synkbrief · yuhobuilds 편마다 초보가 따라 하는 자료 한 벌(PDF)을 굽는다.
 * 근거: 유호님 11-27 「초보자가 이용하기 쉽게 pdf파일이나 프롬프트 제공해줬으면 좋겠어」(시안 승인).
 *
 * 쓰는 법:
 *   node tools/자료PDF.js <편 폴더>/게시/자료.json [--out <pdf>] [--png] [--png-전부] [--force]
 *     --out       PDF 경로(기본: <편>/게시/자료_<편이름>.pdf)
 *     --png       첫 장을 1080×1920 PNG로도 찍는다(인스타 안내용, PDF 옆 *_첫장.png)
 *     --png-전부  모든 쪽을 PNG로 찍는다(확대해 보는 확인용, PDF 옆 *_쪽/ 폴더)
 *     --force     검사에 걸려도 굽는다(종료 코드는 1)
 *
 * 판: 540×960 CSS px(9:16) 세로 쪽. 자료를 여는 사람 대부분이 인스타 링크로 휴대폰에서 연다.
 *   A4는 폭에 맞추면 본문이 10px 안팎으로 작아져 손가락으로 키워 가며 읽어야 하고,
 *   9:16 쪽은 폭에 맞추면 쪽 하나가 화면 하나라 넘기며 읽는다. 첫 장 2배 PNG는 스토리 규격 그대로다.
 * 틀: docs/마케팅/제작양식/자료PDF/틀.html · 견본: 같은 폴더 견본_자료.json
 * 글자는 진짜 글자로 남는다(Page.printToPDF). 프롬프트는 줄바꿈을 지킨 채 선택 · 복사된다.
 */
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const { pathToFileURL } = require('url');

const 루트 = path.resolve(__dirname, '..');
const 틀경로 = path.join(루트, 'docs', '마케팅', '제작양식', '자료PDF', '틀.html');
const 채널들 = ['synkbrief', 'yuhobuilds'];
const 그림확장 = ['.png', '.jpg', '.jpeg', '.webp', '.svg', '.gif'];
const 설치갈래 = ['설치 파일', '웹 데모', '명령'];
const 방향들 = ['위', '아래', '왼쪽', '오른쪽'];

/* 쪽 치수(CSS px). 틀.html의 .pg와 맞춘다 */
const 쪽 = { 폭: 540, 높이: 960, 여백: 30 };
const 안폭 = 쪽.폭 - 쪽.여백 * 2; // 480
const 쪽크기 = { 폭: 쪽.폭, 높이: 쪽.높이 };

/* ── 그림 크기(브라우저 없이) ── */
function 그림크기(파일) {
  const b = fs.readFileSync(파일);
  const 확장 = path.extname(파일).toLowerCase();
  if (확장 === '.svg') {
    const s = b.toString('utf8');
    const 머리 = (s.match(/<svg\b[^>]*>/i) || [''])[0];
    const 값 = (n) => { const m = 머리.match(new RegExp(`\\s${n}\\s*=\\s*["']([\\d.]+)(px)?["']`)); return m ? parseFloat(m[1]) : null; };
    let w = 값('width'), h = 값('height');
    if (!(w && h)) { const v = 머리.match(/viewBox\s*=\s*["']\s*[-\d.]+[\s,]+[-\d.]+[\s,]+([\d.]+)[\s,]+([\d.]+)/i); if (v) { w = parseFloat(v[1]); h = parseFloat(v[2]); } }
    if (w && h) return { w, h };
    return null;
  }
  if (b.length > 24 && b.readUInt32BE(0) === 0x89504e47) return { w: b.readUInt32BE(16), h: b.readUInt32BE(20) };
  if (b.length > 10 && b.toString('ascii', 0, 3) === 'GIF') return { w: b.readUInt16LE(6), h: b.readUInt16LE(8) };
  if (b.length > 30 && b.toString('ascii', 0, 4) === 'RIFF' && b.toString('ascii', 8, 12) === 'WEBP') {
    const 갈래 = b.toString('ascii', 12, 16);
    if (갈래 === 'VP8X') return { w: 1 + b.readUIntLE(24, 3), h: 1 + b.readUIntLE(27, 3) };
    if (갈래 === 'VP8L') { const n = b.readUInt32LE(21); return { w: 1 + (n & 0x3fff), h: 1 + ((n >> 14) & 0x3fff) }; }
    if (갈래 === 'VP8 ') return { w: b.readUInt16LE(26) & 0x3fff, h: b.readUInt16LE(28) & 0x3fff };
  }
  if (b.length > 4 && b[0] === 0xff && b[1] === 0xd8) {
    let i = 2;
    while (i + 9 < b.length) {
      if (b[i] !== 0xff) { i++; continue; }
      const 표 = b[i + 1];
      if (표 >= 0xc0 && 표 <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(표)) return { w: b.readUInt16BE(i + 7), h: b.readUInt16BE(i + 5) };
      i += 2 + b.readUInt16BE(i + 2);
    }
  }
  return null;
}

/* ── 편 이름 · 기본 출력 ── */
function 편이름(자료json, 자료 = {}) {
  if (자료.편이름) return String(자료.편이름);
  const 폴더 = path.dirname(path.resolve(자료json));
  const 편폴더 = path.basename(폴더) === '게시' ? path.basename(path.dirname(폴더)) : path.basename(폴더);
  const m = 편폴더.match(/^(?:synkbrief|yuhobuilds)_(.+)_\d{8}$/);
  return m ? m[1] : 편폴더;
}
function 기본출력(자료json, 자료) {
  return path.join(path.dirname(path.resolve(자료json)), `자료_${편이름(자료json, 자료)}.pdf`);
}

/* ── 자료.json 검사 ── 오류는 굽지 않는다, 주의는 굽되 알린다 */
const 글자 = (v) => typeof v === 'string' && v.trim().length > 0;
const 길이 = (s) => [...String(s)].length;

function 검사하기(자료, 폴더) {
  const 오류 = []; const 주의 = [];
  if (!자료 || typeof 자료 !== 'object') return { 오류: ['자료.json이 객체가 아니다'], 주의 };
  const 칸 = (조건, 말) => { if (!조건) 오류.push(말); };
  const 그림칸 = (값, 어디) => {
    if (!글자(값)) { 오류.push(`${어디}: 그림 경로가 비었다`); return; }
    if (!그림확장.includes(path.extname(값).toLowerCase())) { 오류.push(`${어디}: 그림 형식이 아니다(${값})`); return; }
    const 절대 = path.resolve(폴더, 값);
    if (!fs.existsSync(절대)) { 오류.push(`${어디}: 그림이 없다(${값})`); return; }
    if (!그림크기(절대)) 오류.push(`${어디}: 그림 크기를 못 읽었다(${값})`);
  };

  칸(채널들.includes(자료.채널), `채널: ${채널들.join(' · ')} 중 하나여야 한다(지금 ${JSON.stringify(자료.채널)})`);
  if (!글자(자료.제목)) 오류.push('제목: 비었다');
  else if (길이(자료.제목) > 30) 오류.push(`제목: ${길이(자료.제목)}자(30자까지, 표지에 두 줄)`);
  if (자료.도구이름 != null && 길이(자료.도구이름) > 30) 오류.push('도구이름: 30자까지');
  if (자료.준비물 != null) {
    if (!Array.isArray(자료.준비물) || !자료.준비물.every(글자)) 오류.push('준비물: 글 목록이어야 한다');
    else if (자료.준비물.join(' · ').length > 40) 주의.push('준비물: 표지 한 줄(40자)을 넘으면 두 줄이 된다');
  }

  const 전후 = 자료.전후 || {};
  if (!자료.전후) 오류.push('전후: 비었다(전 · 후 그림과 숫자 하나)');
  else {
    for (const 쪽이름 of ['전', '후']) {
      const 칸값 = 전후[쪽이름] || {};
      그림칸(칸값.그림, `전후.${쪽이름}.그림`);
      if (!글자(칸값.설명)) 오류.push(`전후.${쪽이름}.설명: 비었다`);
      else if (길이(칸값.설명) > 24) 오류.push(`전후.${쪽이름}.설명: 24자까지`);
    }
    if (!글자(전후.입력)) 주의.push('전후.입력: 같은 입력이 무엇인지 적으면 비교가 분명해진다');
    const 숫자 = 전후.숫자 || {};
    if (숫자.값 == null || String(숫자.값).trim() === '') 오류.push('전후.숫자.값: 비었다(걸린 시간 · 글자 수 · 화질 같은 차이 하나)');
    else if (길이(숫자.값) > 7) 오류.push('전후.숫자.값: 7자까지(큰 숫자 한 줄)');
    if (!글자(숫자.설명)) 오류.push('전후.숫자.설명: 비었다(무엇의 숫자인지)');
    else if (길이(숫자.설명) > 30) 오류.push('전후.숫자.설명: 30자까지');
    if (숫자.단위 != null && 길이(숫자.단위) > 4) 오류.push('전후.숫자.단위: 4자까지');
  }

  if (!Array.isArray(자료.단계) || !자료.단계.length) 오류.push('단계: 하나 이상 있어야 한다');
  else {
    if (자료.단계.length > 8) 오류.push(`단계: ${자료.단계.length}개(8개까지, 초보가 따라가기 어렵다)`);
    자료.단계.forEach((s, i) => {
      const 어디 = `단계 ${i + 1}`;
      그림칸(s && s.그림, `${어디}.그림`);
      if (!글자(s && s.문장)) { 오류.push(`${어디}.문장: 비었다`); return; }
      if (길이(s.문장) > 60) 오류.push(`${어디}.문장: ${길이(s.문장)}자(60자까지, 한 문장)`);
      const 끝맺음 = (s.문장.match(/[.!?](\s|$)/g) || []).length;
      if (끝맺음 > 1) 주의.push(`${어디}.문장: 문장이 둘 이상이다(단계마다 한 문장)`);
      if (s.표시 != null) {
        if (!Array.isArray(s.표시)) { 오류.push(`${어디}.표시: 목록이어야 한다`); return; }
        s.표시.forEach((t, j) => {
          const 곳 = `${어디}.표시 ${j + 1}`;
          if (!t || !['상자', '화살표'].includes(t.모양)) { 오류.push(`${곳}: 모양은 상자나 화살표다(밑줄 · 형광펜은 쓰지 않는다)`); return; }
          const 수 = (v) => typeof v === 'number' && v >= 0 && v <= 100;
          if (!수(t.x) || !수(t.y)) 오류.push(`${곳}: x · y는 그림 폭 · 높이의 0~100(%)이다`);
          if (t.모양 === '상자') {
            if (!수(t.w) || !수(t.h) || t.w <= 0 || t.h <= 0) 오류.push(`${곳}: 상자의 w · h는 0보다 크고 100 이하(%)다`);
            else if (t.x + t.w > 100.01 || t.y + t.h > 100.01) 오류.push(`${곳}: 상자가 그림 밖으로 나간다`);
          } else if (!방향들.includes(t.방향 || '아래')) 오류.push(`${곳}: 화살표 방향은 ${방향들.join(' · ')} 중 하나다`);
        });
      }
    });
  }

  if (!Array.isArray(자료.프롬프트) || !자료.프롬프트.length) 오류.push('프롬프트: 하나 이상 있어야 한다(복사할 글)');
  else {
    if (자료.프롬프트.length > 3) 오류.push('프롬프트: 3개까지');
    let 합 = 0;
    자료.프롬프트.forEach((p, i) => {
      const 어디 = `프롬프트 ${i + 1}`;
      if (!p || !글자(p.본문)) { 오류.push(`${어디}.본문: 비었다`); return; }
      const n = 길이(p.본문); 합 += n;
      const 줄 = p.본문.split('\n').length;
      if (n > 700) 오류.push(`${어디}.본문: ${n}자(700자까지, 한 쪽 안)`);
      if (줄 > 20) 오류.push(`${어디}.본문: ${줄}줄(20줄까지, 접히는 줄은 굽기 때 쪽 검사가 잰다)`);
      if (/\t/.test(p.본문)) 주의.push(`${어디}.본문: 탭 문자가 있다(복사하면 칸이 달라진다, 빈칸으로)`);
      if (p.제목 != null && 길이(p.제목) > 24) 오류.push(`${어디}.제목: 24자까지`);
      if (p.바꿀곳 != null && 길이(p.바꿀곳) > 80) 오류.push(`${어디}.바꿀곳: 80자까지`);
    });
    if (합 > 700) 오류.push(`프롬프트: 모두 ${합}자(한 쪽에 700자까지)`);
  }

  const 시도 = 자료.시도;
  if (!시도) 오류.push('시도: 비었다(전후 결과가 몇 번 만에 나왔는지)');
  else {
    if (!Number.isInteger(시도.횟수) || 시도.횟수 < 1) 오류.push('시도.횟수: 1 이상의 정수');
    if (!Number.isInteger(시도.고른것) || 시도.고른것 < 1 || (Number.isInteger(시도.횟수) && 시도.고른것 > 시도.횟수)) 오류.push('시도.고른것: 1부터 횟수까지의 정수');
    if (시도.메모 != null && 길이(시도.메모) > 80) 오류.push('시도.메모: 80자까지');
  }
  if (자료.끝 != null && 자료.끝.주소 != null && !글자(자료.끝.주소)) 오류.push('끝.주소: 비었다');

  if (자료.도구 != null) {
    const d = 자료.도구;
    const 설치 = d.설치;
    if (설치 != null) {
      if (!설치갈래.includes(설치.갈래)) 오류.push(`도구.설치.갈래: ${설치갈래.join(' · ')} 중 하나`);
      if (설치.갈래 === '명령') {
        if (!Array.isArray(설치.명령) || !설치.명령.length || !설치.명령.every(글자)) 오류.push('도구.설치.명령: 한 줄 이상의 명령 목록');
        else if (설치.명령.length > 3) 오류.push(`도구.설치.명령: ${설치.명령.length}줄(세 줄까지)`);
        else if (설치.명령.some((c) => 길이(c) > 60)) 오류.push('도구.설치.명령: 한 줄 60자까지');
      }
      if (설치.주소 != null && !/^https?:\/\//.test(설치.주소)) 오류.push('도구.설치.주소: http(s)://로 시작');
      if (설치.설명 != null && 길이(설치.설명) > 60) 오류.push('도구.설치.설명: 60자까지');
    }
    if (d.공식주소 != null && !/^https?:\/\//.test(d.공식주소)) 오류.push('도구.공식주소: http(s)://로 시작');
    for (const k of ['라이선스', '무거움']) if (d[k] != null && (!글자(d[k]) || 길이(d[k]) > 60)) 오류.push(`도구.${k}: 60자까지의 글`);
    if (설치 == null && d.공식주소 == null && d.라이선스 == null && d.무거움 == null) 주의.push('도구: 칸이 모두 비었다');
  }
  if (자료.채널 === 'synkbrief' && 자료.도구 != null) 주의.push('도구 칸은 yuhobuilds 도구 소개 편용이다');
  return { 오류, 주의 };
}

/* ── HTML 채우기 ── */
const 막기 = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const 두자리 = (n) => String(n).padStart(2, '0');
const 한글수 = ['', '첫', '두', '세', '네', '다섯', '여섯', '일곱', '여덟', '아홉', '열'];
const 째 = (n) => (n <= 10 ? `${한글수[n]} 번째` : `${n}번째`);

function 화살표(t) {
  const 방향 = t.방향 || '아래';
  // 끝(촉)이 (x,y)에 닿게 놓는다. 그림은 아래를 가리키는 48px 화살표를 돌린다
  const 돌림 = { 아래: 0, 위: 180, 왼쪽: 90, 오른쪽: -90 }[방향];
  const 자리 = {
    아래: `left:calc(${t.x}% - 24px);top:calc(${t.y}% - 48px)`,
    위: `left:calc(${t.x}% - 24px);top:${t.y}%`,
    왼쪽: `left:${t.x}%;top:calc(${t.y}% - 24px)`,
    오른쪽: `left:calc(${t.x}% - 48px);top:calc(${t.y}% - 24px)`,
  }[방향];
  const 길 = 'M24 3 V40 M11 29 L24 44 L37 29';
  return `<svg class="mk-arrow" style="${자리}" viewBox="0 0 48 48" aria-hidden="true"><g transform="rotate(${돌림} 24 24)" fill="none" stroke-linecap="round" stroke-linejoin="round">`
    + `<path d="${길}" stroke="var(--mark-edge)" stroke-width="10"/><path d="${길}" stroke="var(--mark)" stroke-width="5.5"/></g></svg>`;
}
function 표시들(목록 = []) {
  return 목록.map((t) => (t.모양 === '상자'
    ? `<div class="mk-box" style="left:${t.x}%;top:${t.y}%;width:${t.w}%;height:${t.h}%"></div>`
    : 화살표(t))).join('');
}
function 그림주소(폴더, 값) { return pathToFileURL(path.resolve(폴더, 값)).href; }

/* 단계를 쪽에 나눈다. 세로 그림(휴대폰 캡처) 둘은 나란히, 가로 그림은 위아래로 둘까지 */
function 쪽나누기(단계, 크기들) {
  const 세로 = (i) => 크기들[i].h / 크기들[i].w >= 1.25;
  const 쪽들 = [];
  for (let i = 0; i < 단계.length;) {
    if (세로(i) && i + 1 < 단계.length && 세로(i + 1)) { 쪽들.push({ 꼴: '나란히', 번호: [i, i + 1] }); i += 2; }
    else if (세로(i)) { 쪽들.push({ 꼴: '옆글', 번호: [i] }); i += 1; }
    else if (i + 1 < 단계.length && !세로(i + 1)) { 쪽들.push({ 꼴: '위아래', 번호: [i, i + 1] }); i += 2; }
    else { 쪽들.push({ 꼴: '위아래', 번호: [i] }); i += 1; }
  }
  return 쪽들;
}
function 맞춘크기(크기, 최대폭, 최대높이) {
  const r = 크기.h / 크기.w;
  const w = Math.min(최대폭, 최대높이 / r);
  return { w: Math.round(w), h: Math.round(w * r) };
}

function 채우기(자료, 옵션 = {}) {
  const 폴더 = 옵션.폴더 || process.cwd();
  const 틀 = 옵션.틀 != null ? 옵션.틀 : fs.readFileSync(틀경로, 'utf8');
  const 크기 = (값) => 그림크기(path.resolve(폴더, 값));
  const 채널 = 자료.채널;
  const 머리 = (오른쪽) => `<div class="head"><span class="chan">${막기(채널)}</span><span class="count">${오른쪽}</span></div>`;
  const 견본표 = 자료.견본 ? '<div class="sample">견본 · 실제 편 자료가 아님</div>' : '';
  const 단계수 = 자료.단계.length;
  const 쪽들 = [];

  // 1. 표지: 전후
  const 전 = 자료.전후.전, 후 = 자료.전후.후, 숫자 = 자료.전후.숫자;
  const 전크기 = 크기(전.그림), 후크기 = 크기(후.그림);
  const 비율 = Math.max(전크기.h / 전크기.w, 후크기.h / 후크기.w);
  const 칸폭 = (안폭 - 16) / 2;
  const 칸높이 = Math.round(Math.min(칸폭 * 비율, 440));
  const 전후칸 = (칸값, 표, 뒤) => `<figure><span class="ba-tag${뒤 ? ' after' : ''}">${표}</span>`
    + `<div class="ba-frame" style="height:${칸높이}px"><img src="${그림주소(폴더, 칸값.그림)}" alt="${막기(칸값.설명)}"></div>`
    + `<figcaption>${막기(칸값.설명)}</figcaption></figure>`;
  쪽들.push(`<section class="pg cover">${견본표}${머리(`<span class="n">${단계수}</span>단계로 따라 하기`)}`
    + `<h1 class="title">${막기(자료.제목)}</h1>`
    + (자료.도구이름 ? `<p class="tool">${막기(자료.도구이름)}</p>` : '<p class="tool"></p>')
    + (자료.전후.입력 ? `<p class="same">입력은 같아요: ${막기(자료.전후.입력)}</p>` : '')
    + `<div class="pair">${전후칸(전, '전', false)}${전후칸(후, '후', true)}</div>`
    + `<div class="big"><span class="val">${막기(숫자.값)}${숫자.단위 ? `<span class="unit">${막기(숫자.단위)}</span>` : ''}</span><span class="what">${막기(숫자.설명)}</span></div>`
    + (자료.준비물 && 자료.준비물.length ? `<p class="need"><b>준비</b>${자료.준비물.map(막기).join(' · ')}</p>` : '')
    + '</section>');

  // 2. 도구 칸(선택)
  if (자료.도구) {
    const d = 자료.도구; const 줄 = [];
    if (d.설치) {
      const s = d.설치;
      let 몸 = `${막기(s.갈래)}${s.설명 ? ` — ${막기(s.설명)}` : ''}`;
      if (s.주소) 몸 += `<br><span class="url">${막기(s.주소)}</span>`;
      줄.push(`<div class="row"><dt>설치 길</dt><dd>${몸}</dd></div>`);
      if (s.갈래 === '명령' && s.명령) 줄.push(`<div class="win"><div class="win-bar">터미널에 붙여 넣는 명령</div><pre class="prompt">${s.명령.map(막기).join('\n')}</pre></div>`);
    }
    if (d.공식주소) 줄.push(`<div class="row"><dt>공식 주소</dt><dd><span class="url">${막기(d.공식주소)}</span></dd></div>`);
    if (d.라이선스) 줄.push(`<div class="row"><dt>라이선스</dt><dd>${막기(d.라이선스)}</dd></div>`);
    if (d.무거움) 줄.push(`<div class="row"><dt>필요한 컴퓨터</dt><dd>${막기(d.무거움)}</dd></div>`);
    쪽들.push(`<section class="pg paper tool-page">${견본표}${머리('준비')}<h2 class="h2">도구 받기</h2><dl class="rows">${줄.join('')}</dl></section>`);
  }

  // 3. 단계
  const 크기들 = 자료.단계.map((s) => 크기(s.그림));
  for (const p of 쪽나누기(자료.단계, 크기들)) {
    const 첫 = p.번호[0] + 1, 끝 = p.번호[p.번호.length - 1] + 1;
    const 범위 = `<span class="n">${첫 === 끝 ? 첫 : `${첫}–${끝}`}/${단계수}</span>`;
    const 칸들 = p.번호.map((i) => {
      const s = 자료.단계[i];
      let 틀크기;
      if (p.꼴 === '나란히') 틀크기 = 맞춘크기(크기들[i], (안폭 - 20) / 2, 560);
      else if (p.꼴 === '옆글') 틀크기 = 맞춘크기(크기들[i], 250, 640);
      else 틀크기 = 맞춘크기(크기들[i], 안폭, p.번호.length > 1 ? 250 : 520);
      const 그림 = `<div class="shot" style="width:${틀크기.w}px;height:${틀크기.h}px"><img src="${그림주소(폴더, s.그림)}" alt="">${표시들(s.표시)}</div>`;
      const 번호 = `<span class="no">${두자리(i + 1)}</span>`;
      const 말 = `<p class="say">${막기(s.문장)}</p>`;
      return p.꼴 === '옆글'
        ? `<div class="step side">${그림}<div>${번호}${말}</div></div>`
        : `<div class="step">${번호}${그림}${말}</div>`;
    }).join('');
    쪽들.push(`<section class="pg paper steps-page">${견본표}${머리(`따라 하기 ${범위}`)}<h2 class="h2">따라 하기</h2>`
      + `<div class="steps${p.꼴 === '위아래' ? ' col' : ''}">${칸들}</div></section>`);
  }

  // 4. 프롬프트 · 시도 · 끝
  const 창들 = 자료.프롬프트.map((p) => `<div class="win"><div class="win-bar">${막기(p.제목 || '붙여 넣는 글')}</div><pre class="prompt">${막기(p.본문)}</pre></div>`
    + (p.바꿀곳 ? `<p class="swap"><b>바꿀 곳</b>${막기(p.바꿀곳)}</p>` : '')).join('');
  const 시도 = 자료.시도;
  const 시도글 = 시도.횟수 === 1
    ? '이 결과는 한 번 만에 나왔어요.'
    : `이 결과는 <span class="n">${시도.횟수}</span>번 돌려서 고른 ${째(시도.고른것)} 답이에요.`;
  const 끝 = 자료.끝 || {};
  const 로고 = 채널 === 'yuhobuilds' ? 'logo-synk-paper.webp' : 'logo-synk.webp';
  const 로고주소 = pathToFileURL(path.join(루트, 'docs', '디자인', 'SNS키트', 'assets', 로고)).href;
  쪽들.push(`<section class="pg paper prompt-page">${견본표}${머리('복사할 글')}<h2 class="h2">복사해서 붙여 넣기</h2>`
    + '<p class="lead">글자를 길게 눌러 복사해요. 줄바꿈은 그대로 두세요.</p>'
    + 창들
    + `<div class="tries"><p>${시도글}</p>${시도.메모 ? `<p class="memo">${막기(시도.메모)}</p>` : ''}</div>`
    + `<div class="end"><p class="more">${막기(끝.문장 || '더 많은 자료는')} <span class="url">${막기(끝.주소 || 'synk.im/prompts')}</span></p>`
    + `<div class="sign"><img src="${로고주소}" alt="synk"><span class="chan">${막기(채널)}</span></div></div>`
    + '</section>');

  return 틀
    .replace('{{제목}}', () => 막기(자료.제목))
    .replace('{{채널}}', () => 막기(채널))
    .replace(/<!--글꼴-->[\s\S]*?<!--\/글꼴-->/, () => (옵션.글꼴 != null ? 옵션.글꼴 : ''))
    .replace('<!--쪽들-->', () => 쪽들.join('\n')); // 함수로 넘긴다: 프롬프트 속 $& · $' 같은 글이 바꿈 기호로 읽히지 않게
}

/* ── 글꼴: SUIT는 브랜드폰트 통로, DM Mono · Inter Tight는 저장소의 원본을 심는다 ── */
function 글꼴블록() {
  const 브랜드 = require('./lib/브랜드폰트.js');
  const 면 = (이름, 파일, 굵기, 범위) => `@font-face{font-family:'${이름}';font-weight:${굵기};font-style:normal;font-display:block;${범위 ? `unicode-range:${범위};` : ''}src:url(data:font/ttf;base64,${fs.readFileSync(path.join(루트, 'docs', '브랜드_폰트', 파일)).toString('base64')}) format('truetype');}`;
  // 프롬프트용: 숫자 · 라틴 · 코드 기호만 DM Mono. 빈칸과 . , ! ? : ; 는 SUIT가 맡아 한글 문장이 띄엄띄엄 보이지 않는다
  const 프롬프트범위 = 'U+0022-0027,U+0028-002B,U+002D,U+002F-0039,U+003C-003E,U+0040-007E';
  return 브랜드.블록() + '<style data-자료-글꼴>'
    + 면('DM Mono', 'DM_Mono/DMMono-Regular.ttf', 400) + 면('DM Mono', 'DM_Mono/DMMono-Medium.ttf', 500)
    + 면('Prompt Mono', 'DM_Mono/DMMono-Regular.ttf', 400, 프롬프트범위)
    + 면('Inter Tight', 'InterTight/InterTight-Medium.ttf', 500) + 면('Inter Tight', 'InterTight/InterTight-SemiBold.ttf', 600)
    + 면('Inter Tight', 'InterTight/InterTight-Bold.ttf', 700) + 면('Inter Tight', 'InterTight/InterTight-Bold.ttf', 800)
    + '</style>';
}

/* ── 크롬(CDP) — tools/SNS키트굽기.js와 같은 길 ── */
function 크롬경로() {
  const 후보 = [process.env.CHROME_PATH, 'C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe', '/usr/bin/google-chrome', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome']
    .filter((p) => p && fs.existsSync(p));
  if (!후보[0]) throw new Error('크롬을 못 찾았다. CHROME_PATH로 지정한다.');
  return 후보[0];
}
async function 크롬열기() {
  const 방 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-자료pdf-'));
  const 프로세스 = spawn(크롬경로(), ['--headless=new', '--disable-gpu', '--hide-scrollbars', '--force-device-scale-factor=1',
    '--remote-debugging-port=0', `--user-data-dir=${방}`, '--allow-file-access-from-files', 'about:blank'], { stdio: 'ignore' });
  const 포트파일 = path.join(방, 'DevToolsActivePort');
  for (let i = 0; i < 200 && !fs.existsSync(포트파일); i++) await new Promise((r) => setTimeout(r, 50));
  if (!fs.existsSync(포트파일)) throw new Error('크롬 디버깅 포트를 못 열었다.');
  const [포트, 경로] = fs.readFileSync(포트파일, 'utf8').trim().split('\n');
  const ws = new WebSocket(`ws://127.0.0.1:${포트}${경로}`);
  await new Promise((ok, no) => { ws.onopen = ok; ws.onerror = no; });
  let id = 0; const 대기 = new Map(); const 듣기 = [];
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data);
    if (m.id && 대기.has(m.id)) { const { ok, no } = 대기.get(m.id); 대기.delete(m.id); m.error ? no(new Error(m.error.message)) : ok(m.result); }
    else if (m.method) 듣기.forEach((f) => f(m));
  };
  const 보내기 = (method, params = {}, sessionId) => new Promise((ok, no) => {
    const n = ++id; 대기.set(n, { ok, no }); ws.send(JSON.stringify({ id: n, method, params, sessionId }));
  });
  const { targetId } = await 보내기('Target.createTarget', { url: 'about:blank' });
  const { sessionId } = await 보내기('Target.attachToTarget', { targetId, flatten: true });
  const 쪽부름 = (method, params) => 보내기(method, params, sessionId);
  const 기다리기 = (method) => new Promise((ok) => { const f = (m) => { if (m.method === method && m.sessionId === sessionId) { 듣기.splice(듣기.indexOf(f), 1); ok(m.params); } }; 듣기.push(f); });
  await 쪽부름('Page.enable'); await 쪽부름('Runtime.enable');
  const 닫기 = async () => { try { await 보내기('Browser.close'); } catch { /* 이미 닫혔다 */ } ws.close(); 프로세스.kill(); setTimeout(() => { try { fs.rmSync(방, { recursive: true, force: true }); } catch { /* 남아도 해가 없다 */ } }, 500); };
  return { 쪽: 쪽부름, 기다리기, 닫기 };
}
async function 평가(쪽부름, 식) {
  const r = await 쪽부름('Runtime.evaluate', { expression: 식, awaitPromise: true, returnByValue: true });
  if (r.exceptionDetails) throw new Error('페이지 오류: ' + (r.exceptionDetails.exception?.description || r.exceptionDetails.text));
  return r.result.value;
}

async function 굽기(자료json, 옵션 = {}) {
  const 자료경로 = path.resolve(자료json);
  const 자료 = JSON.parse(fs.readFileSync(자료경로, 'utf8'));
  const 폴더 = path.dirname(자료경로);
  const { 오류, 주의 } = 검사하기(자료, 폴더);
  주의.forEach((m) => console.log('  주의:', m));
  if (오류.length) { 오류.forEach((m) => console.log('  ✗', m)); throw new Error(`자료.json 검사 오류 ${오류.length}건`); }
  const 출력 = path.resolve(옵션.out || 기본출력(자료경로, 자료));
  fs.mkdirSync(path.dirname(출력), { recursive: true });
  const html = 채우기(자료, { 폴더, 글꼴: 글꼴블록() });
  const 임시 = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'synk-자료html-')), '자료.html');
  fs.writeFileSync(임시, html);
  const { 쪽, 기다리기, 닫기 } = await 크롬열기();
  let 결과;
  try {
    await 쪽('Emulation.setDeviceMetricsOverride', { width: 쪽크기.폭, height: 쪽크기.높이, deviceScaleFactor: 2, mobile: false });
    const 로드 = 기다리기('Page.loadEventFired');
    await 쪽('Page.navigate', { url: pathToFileURL(임시).href });
    await 로드;
    결과 = await 평가(쪽, 'window.자료맞추기()');
    if (결과.문제.length && !옵션.force) { 결과.문제.forEach((m) => console.log('  ✗', m)); throw new Error(`쪽 검사 문제 ${결과.문제.length}건(--force로 굽기만 할 수 있다)`); }
    const r = await 쪽('Page.printToPDF', { printBackground: true, preferCSSPageSize: true, marginTop: 0, marginBottom: 0, marginLeft: 0, marginRight: 0 });
    fs.writeFileSync(출력, Buffer.from(r.data, 'base64'));
    const 찍기 = async (위치, 파일) => {
      const s = await 쪽('Page.captureScreenshot', { format: 'png', clip: { x: 위치.x, y: 위치.y, width: 위치.w, height: 위치.h, scale: 1 }, captureBeyondViewport: true });
      fs.writeFileSync(파일, Buffer.from(s.data, 'base64'));
    };
    const 바탕 = 출력.replace(/\.pdf$/i, '');
    if (옵션.png) await 찍기(결과.위치[0], `${바탕}_첫장.png`);
    if (옵션.png전부) {
      const 폴더쪽 = `${바탕}_쪽`; fs.mkdirSync(폴더쪽, { recursive: true });
      for (let i = 0; i < 결과.위치.length; i++) await 찍기(결과.위치[i], path.join(폴더쪽, `${두자리(i + 1)}.png`));
    }
  } finally {
    await 닫기();
    try { fs.rmSync(path.dirname(임시), { recursive: true, force: true }); } catch { /* 남아도 해가 없다 */ }
  }
  return { 출력, ...결과, 주의 };
}

module.exports = { 그림크기, 편이름, 기본출력, 검사하기, 채우기, 쪽나누기, 맞춘크기, 글꼴블록, 굽기, 틀경로, 쪽 };

if (require.main === module) {
  const args = process.argv.slice(2);
  const opt = (n) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : null; };
  const 자료json = args.find((a, i) => !a.startsWith('--') && args[i - 1] !== '--out');
  if (!자료json) { console.error('쓰는 법: node tools/자료PDF.js <편>/게시/자료.json [--out <pdf>] [--png] [--png-전부] [--force]'); process.exit(2); }
  if (!fs.existsSync(자료json)) { console.error('자료.json이 없다:', 자료json); process.exit(2); }
  굽기(자료json, { out: opt('--out'), png: args.includes('--png'), png전부: args.includes('--png-전부'), force: args.includes('--force') })
    .then((r) => {
      console.log(`■ ${path.relative(process.cwd(), r.출력)} — ${r.쪽수}쪽(540×960, 9:16) · 서체 ${r.로드됨.join(', ')}`);
      if (r.문제.length) { r.문제.forEach((m) => console.log('  ✗', m)); process.exitCode = 1; }
    })
    .catch((e) => { console.error('✗', e.message); process.exit(1); });
}
