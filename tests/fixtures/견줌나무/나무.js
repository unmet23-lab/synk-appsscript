'use strict';
// 견줌 본보기 나무(2026-12-05) — 지어낸 자료만 쓴다. 실제 편 · 장면 · 창고는 쓰지 않는다.
// tests/관문본보기.test.js · tests/컷연속성검사.test.js · tests/영상관문대조.test.js가 같이 쓴다. 한 벌의 편 폴더 나무를
// tools/관문본보기.js의 열린줄(Node)과 tools/컷연속성검사.py의 관문결과검사(파이썬)가 같은 답으로 읽는지를 이 나무로 본다.
//
//   const 나무 = require('./fixtures/견줌나무/나무.js');
//   const 편 = 나무.편짓기(뿌리, { 컷: ['C1', 'C2'] });          <뿌리>/편/ — 컷표.json(분야 광고) · 정지/<컷>.png(가짜 png)
//   나무.그림바꾸기(편, 'C2');                                    정지/C2.png를 다른 바이트로(검수 뒤 바뀐 그림)
//   const 폴더 = 나무.회차(편, { 이름: '굽기전_20261205-1000', 컷별: ['C1', 'C2'], 견줌칸: [...] })   결과.json · 그림지문.json · 보고.md
//   const { 열쇠 } = 나무.싣기(폴더, 창고, [{ 칸: '감정 자리', 잴장: [{ 컷: 'C1', 묶음: 1 }], 이어감: [...] }])   견줌실림.json · 창고의 열쇠
//   나무.답쓰기(폴더, 열쇠, { '감정 자리': { C1: ['나쁨', '나쁨'] } }, { '감정 자리|2|1': '숨은틀림' })   메모/견줌_*.txt
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const PNG머리 = Buffer.from('89504e470d0a1a0a', 'hex');
const 해시 = (b, 갈래 = 'sha256') => crypto.createHash(갈래).update(b).digest('hex');
const 붙임 = (s) => String(s ?? '').normalize('NFC').replace(/\s+/g, '');

function 편짓기(뿌리, { 컷 = [], 분야 = '광고', 만든날 = '2026-12-05', 폴더이름 = '편' } = {}) {
  const 편 = path.join(뿌리, 폴더이름);
  fs.mkdirSync(path.join(편, '정지'), { recursive: true });
  for (const c of 컷) fs.writeFileSync(path.join(편, '정지', `${c}.png`), Buffer.concat([PNG머리, Buffer.from(`그림 ${c} 첫판`)]));
  fs.writeFileSync(path.join(편, '컷표.json'), `${JSON.stringify({ 틀: 2, 편: { 이름: '지어낸 시험 편', 만든날, 분야 }, detail: 컷.map((c) => ({ cut: c })) }, null, 1)}\n`);
  return 편;
}

let 바꾼수 = 0;
function 그림바꾸기(편, 컷) {
  바꾼수 += 1;
  fs.writeFileSync(path.join(편, '정지', `${컷}.png`), Buffer.concat([PNG머리, Buffer.from(`그림 ${컷} 고친판 ${바꾼수}`)]));
}

const 그림 = (편, 컷) => fs.readFileSync(path.join(편, '정지', `${컷}.png`));
/** 굽기 전 견줌의 잴 장 지문 — 시작 그림 파일의 sha256 */
const 그림지문 = (편, 컷) => 해시(그림(편, 컷));

/** 검수 폴더 하나 — 결과.json(워크플로가 쓰는 꼴의 최소), 굽기 전이면 그림지문.json(판 도구가 쓰는 sha1 앞 16자), 보고.md */
function 회차(편, { 이름, 다시 = false, 컷별 = [], 판정 = {}, 견줌칸 = null, 앞결과 = null, 보고 = true, 지적 = [], 다시결과 = [] } = {}) {
  const 관문 = 이름.startsWith('마감_') ? '마감' : '굽기전';
  const 폴더 = path.join(편, '검수', 이름);
  fs.mkdirSync(폴더, { recursive: true });
  const 결과 = {
    관문, 다시, 편, 출력: 폴더, ...(앞결과 ? { 앞결과 } : {}),
    컷별: 컷별.map((c) => ({ cut: c, 판정: 판정[c] || '그대로', 유지: [], 확인: [], 가벼움: [] })),
    지적, 다시결과,
    ...(견줌칸 ? { 견줌: 견줌칸 } : {}),
  };
  fs.writeFileSync(path.join(폴더, '결과.json'), `${JSON.stringify(결과, null, 1)}\n`);
  if (관문 === '굽기전') {
    const 지문 = {};
    for (const c of 컷별) if (fs.existsSync(path.join(편, '정지', `${c}.png`))) 지문[c] = { [c]: 해시(그림(편, c), 'sha1').slice(0, 16) };
    fs.writeFileSync(path.join(폴더, '그림지문.json'), `${JSON.stringify({ 컷: 지문 })}\n`);
  }
  if (보고) fs.writeFileSync(path.join(폴더, '보고.md'), `# ${관문 === '마감' ? '마감' : '굽기 전'} 검수\n\n워크플로가 쓴 본문.\n`);
  return 폴더;
}

/** 결과.json의 「견줌」 칸(검수자마다 수만) */
const 견줌칸 = (칸, 묶음수 = 1) => [1, 2].flatMap((차림) => Array.from({ length: 묶음수 }, (_, i) => ({ 칸, 차림: String(차림), 묶음: i + 1, 모델: 'claude-fable-5-2', 답한장수: 3, 못연그림수: 0 })));

/**
 * 견줌실림.json과 창고의 열쇠를 판 도구 · 뽑기가 쓰는 꼴로 지어 쓴다(그림은 뜨지 않는다).
 * 칸들: [{ 칸, 단계?, 잴장: [{ 컷, 지문?, 묶음? }], 이어감?: [{ 컷, 지문 }] }] — 지문을 주지 않으면 지금 시작 그림의 sha256, 묶음을 주지 않으면 1.
 * 차림 1은 ㄱ이 좋은 쪽, 차림 2는 ㄴ이 좋은 쪽. 숨은 장은 묶음마다 좋음 하나 · 나쁨 하나. → { 실림지문, 열쇠, 실림 }
 */
function 싣기(폴더, 창고, 칸들, { 줄끝 = 'LF', 편 = path.dirname(path.dirname(폴더)) } = {}) {
  const 실림칸 = [], 열쇠칸 = [];
  let 번호 = 0;
  for (const k of 칸들) {
    const 잴장 = (k.잴장 || []).map((j) => ({ 컷: j.컷, 지문: j.지문 || 그림지문(편, j.컷), 묶음: j.묶음 || 1 }));
    const 묶음들 = [...new Set(잴장.map((j) => j.묶음))].sort((a, b) => a - b);
    const 본보기 = { 좋음: ++번호, 나쁨: ++번호 }, 숨은장 = { 좋음: ++번호, 나쁨: ++번호 };
    const 답파일 = (차림, 묶음) => `메모/견줌_${붙임(k.칸)}_${차림}_${묶음}.txt`;
    const 차림 = 잴장.length ? ['1', '2'].map((c) => ({
      차림: c,
      좋은쪽: c === '1' ? 'ㄱ' : 'ㄴ',
      묶음: 묶음들.map((b) => {
        const 장들 = [...잴장.filter((j) => j.묶음 === b).map((j) => ({ 컷: j.컷 })), { 숨은장: '좋음', 번호: 숨은장.좋음 }, { 숨은장: '나쁨', 번호: 숨은장.나쁨 }];
        const 차례 = c === '1' ? 장들 : [...장들].reverse();
        return { 묶음: b, 답파일: 답파일(c, b), 장: 차례.map((s, i) => ({ 이름: `장${String(i + 1).padStart(2, '0')}.png`, ...s })) };
      }),
    })) : [];
    실림칸.push({
      칸: k.칸, 단계: k.단계 || '시작 그림', 차림수: 차림.length, 묶음수: 묶음들.length,
      잴장, 쓴번호: 잴장.length ? [본보기.좋음, 본보기.나쁨, 숨은장.좋음, 숨은장.나쁨] : [],
      답파일: 차림.flatMap((c) => c.묶음.map((b) => ({ 차림: c.차림, 묶음: b.묶음, 파일: b.답파일 }))),
      ...(k.이어감 && k.이어감.length ? { 이어감: k.이어감 } : {}),
    });
    열쇠칸.push({ 칸: k.칸, 단계: k.단계 || '시작 그림', 본보기: 잴장.length ? 본보기 : null, 숨은장: 잴장.length ? 숨은장 : null, 차림 });
  }
  let 글 = `${JSON.stringify({ 판: 1, 회차: 해시(`${폴더}${Math.random()}`).slice(0, 12), 칸: 실림칸 }, null, 2)}\n`;
  if (줄끝 === 'CRLF') 글 = 글.replace(/\n/g, '\r\n');
  fs.writeFileSync(path.join(폴더, '견줌실림.json'), 글);
  const 실림지문 = 해시(글.replace(/^﻿/, '').replace(/\r\n/g, '\n'));
  const 열쇠 = { 판: 1, 실림지문, 편표식: '000000000000', 소금: '시험', 만든때: '2026-12-05T00:00:00.000Z', 판폴더: path.join(폴더, '판', '견줌'), 쓴번호: [], 칸: 열쇠칸 };
  if (창고) {
    fs.mkdirSync(path.join(창고, '열쇠'), { recursive: true });
    fs.writeFileSync(path.join(창고, '열쇠', `${실림지문}.json`), `${JSON.stringify(열쇠, null, 2)}\n`);
  }
  return { 실림지문, 열쇠, 실림: 실림칸 };
}

/**
 * 검수자의 답 파일을 지어 쓴다. 답: { <칸>: { <컷>: [차림1의 쪽, 차림2의 쪽] } } — 쪽은 좋음 · 나쁨 · 모름(가를 수 없음). 적지 않은 컷은 좋음.
 * 버림: { '<칸>|<차림>|<묶음>': '없음' | '꼴깨짐' | '숨은틀림' } — 그 차림 · 묶음의 파일을 쓰지 않거나, 장 줄 하나를 빼거나, 숨은 장을 뒤집는다.
 */
function 답쓰기(폴더, 열쇠, 답 = {}, 버림 = {}) {
  fs.mkdirSync(path.join(폴더, '메모'), { recursive: true });
  for (const k of 열쇠.칸) {
    for (const c of k.차림) {
      for (const b of c.묶음) {
        const 버릴 = 버림[`${k.칸}|${c.차림}|${b.묶음}`];
        if (버릴 === '없음') continue;
        const 나쁜 = c.좋은쪽 === 'ㄱ' ? 'ㄴ' : 'ㄱ';
        const 줄 = ['ㄱ은 얼굴이 화면을 채우고 ㄴ은 인물이 멀다'];
        b.장.forEach((s, i) => {
          if (버릴 === '꼴깨짐' && i === 0) return;
          let 쪽;
          if (s.숨은장) 쪽 = ((s.숨은장 === '좋음') !== (버릴 === '숨은틀림')) ? c.좋은쪽 : 나쁜;
          else {
            const v = ((답[k.칸] || {})[s.컷] || [])[Number(c.차림) - 1] || '좋음';
            쪽 = v === '좋음' ? c.좋은쪽 : v === '나쁨' ? 나쁜 : '가를 수 없음';
          }
          줄.push(`${s.이름.replace(/\.png$/, '')}: ${쪽} | 지어낸 까닭 한 줄`);
        });
        fs.writeFileSync(path.join(폴더, ...b.답파일.split('/')), `${줄.join('\n')}\n`);
      }
    }
  }
}

/**
 * 견줌이 없는 내기 관문 나무 — 결과에 「견줌」 칸도 견줌 파일도 없는 편의 관문결과검사 출력이 고치기 전과 글자까지 같은지 보는 시험이 쓴다.
 * C1 그대로 · C2 검수가 안 봄 · C3 그림 다시 · C4 검수 뒤 그림 바뀜 · C5 그림지문에 없음 · C6 꾸러미 시작 그림이 옛것 · C7 꾸러미에 시작 그림 없음.
 * → { 편, 표경로, 경우: [{ 이름, seq, 컷들, 판수, 구운판 }] } (구운판은 [판 id, 판 폴더, 컷들])
 */
function 견줌없는내기나무(뿌리) {
  const 컷 = ['C1', 'C2', 'C3', 'C4', 'C5', 'C6', 'C7'];
  const 편 = 편짓기(뿌리, { 컷 });
  fs.rmSync(path.join(편, '정지', 'C5.png'));
  회차(편, { 이름: '굽기전_20261205-0900', 컷별: ['C1', 'C3', 'C4', 'C5', 'C6', 'C7'], 판정: { C3: '그림 다시' } });
  fs.writeFileSync(path.join(편, '정지', 'C5.png'), Buffer.concat([PNG머리, Buffer.from('그림 C5 늦게 든 판')]));
  그림바꾸기(편, 'C4');
  const 판6 = path.join(편, '꾸러미', 'C6'), 판7 = path.join(편, '꾸러미', 'C7');
  fs.mkdirSync(판6, { recursive: true }); fs.mkdirSync(판7, { recursive: true });
  fs.writeFileSync(path.join(판6, '1_시작.png'), Buffer.concat([PNG머리, Buffer.from('꾸러미의 옛 그림')]));
  const 표경로 = path.join(편, '컷표.json');
  const seq = JSON.parse(fs.readFileSync(표경로, 'utf8'));
  const 구운판 = [['C6', 판6, ['C6']], ['C7', 판7, ['C7']]];
  const 경우 = [
    { 이름: '모든 갈래 · 판 셋', seq, 컷들: 컷, 판수: 3, 구운판 },
    { 이름: '그대로만', seq, 컷들: ['C1'], 판수: 3, 구운판: null },
    { 이름: '판 하나 첫 시험', seq, 컷들: ['C2', 'C3'], 판수: 1, 구운판: null },
    { 이름: '꾸러미만 옛것', seq, 컷들: ['C1', 'C6'], 판수: 3, 구운판 },
    { 이름: 'SNS 편', seq: { ...seq, 편: { ...seq.편, 분야: 'SNS' } }, 컷들: 컷, 판수: 3, 구운판 },
    { 이름: '분야 없음', seq: { ...seq, 편: { 이름: seq.편.이름, 만든날: seq.편.만든날 } }, 컷들: 컷, 판수: 3, 구운판: null },
  ];
  return { 편, 표경로, 경우 };
}

/**
 * 견줌 · 귀 파일이 없는 대조 나무 — 대조 도구의 출력과 끝 코드가 고치기 전과 같은지 보는 시험이 쓴다. 편 둘(마감 · 굽기 전)에 첫 관문과 다시 회차.
 * → { 첫, 다시, 깨끗, 굽첫, 굽다시 } (결과.json 경로)
 */
function 견줌없는대조나무(뿌리) {
  const 지적 = [
    { id: 'F1', 등급: 'P1', 상태: '유지', 컷: 'C1', 고칠곳: '그림 다시', 무엇: '얼굴이 작다' },
    { id: 'F2', 등급: 'P2', 상태: '유지', 컷: 'C2', 고칠곳: '편집', 무엇: '컷이 길다' },
  ];
  const 편 = 편짓기(뿌리, { 컷: ['C1', 'C2'], 폴더이름: '마감편' });
  const 첫폴더 = 회차(편, { 이름: '마감_20261205-1000', 컷별: ['C1', 'C2'], 판정: { C1: '그림 다시' }, 지적 });
  const 첫 = path.join(첫폴더, '결과.json');
  const 다시 = path.join(회차(편, {
    이름: '마감_20261205-1200', 다시: true, 앞결과: 첫, 컷별: ['C1', 'C2'],
    다시결과: [
      { 번호: '지난 F1', 지난: 'F1', 컷: 'C1', 등급: 'P2', 상태: '그대로', 고칠곳: '그림 다시', 관점: '다시 1' },
      { 번호: '지난 F2', 지난: 'F2', 컷: 'C2', 등급: 'P1', 상태: '그대로', 고칠곳: '편집', 컷판정에: '들어감', 관점: '다시 1' },
    ],
  }), '결과.json');
  const 깨끗 = path.join(회차(편, {
    이름: '마감_20261205-1300', 다시: true, 앞결과: 첫, 컷별: ['C1'],
    다시결과: [{ 번호: '지난 F1', 지난: 'F1', 컷: 'C1', 등급: 'P1', 상태: '고쳐짐', 고칠곳: '그림 다시', 관점: '다시 1' }],
  }), '결과.json');
  const 굽편 = 편짓기(뿌리, { 컷: ['C1', 'C2'], 폴더이름: '굽편' });
  const 굽첫 = path.join(회차(굽편, { 이름: '굽기전_20261205-1000', 컷별: ['C1', 'C2'], 지적 }), '결과.json');
  const 굽다시 = path.join(회차(굽편, {
    이름: '굽기전_20261205-1100', 다시: true, 앞결과: 굽첫, 컷별: ['C1'],
    다시결과: [{ 번호: '지난 F1', 지난: 'F1', 컷: 'C1', 등급: 'P1', 상태: '그대로', 고칠곳: '그림 다시', 컷판정에: '들어감', 관점: '다시 1' }],
  }), '결과.json');
  return { 첫, 다시, 깨끗, 굽첫, 굽다시 };
}

module.exports = { 편짓기, 그림바꾸기, 그림지문, 회차, 견줌칸, 싣기, 답쓰기, 붙임, 견줌없는내기나무, 견줌없는대조나무 };
