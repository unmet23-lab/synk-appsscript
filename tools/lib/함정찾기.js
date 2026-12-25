'use strict';
/**
 * 오류 글로 현장 카드와 현장 노트에서 맞는 함정을 찾는다. `기록찾기.js --함정`과 현장 카드 훅이 함께 쓴다(2026-12-24).
 *
 * 왜: 노트에 고침이 이미 적혀 있어도 도구가 실패한 그 순간에는 찾지 않고 같은 명령을 다시 던졌다.
 *
 * 노트는 항목의 제목과 증상 줄에 백틱이나 「」로 인용한 오류 글을 실제 오류 글에서 찾는다. 맞은 글자 수(조각 하나에 40까지)에
 *   제목에 있으면 10을 더한 것이 점수고, 33부터 확신으로 본다(최근 7일의 실패 2,164건에 돌려 보니 그 아래는 딴 항목이 많았다).
 *   훅은 확신만 넣고, 찾기는 모자란 자리를 드문 낱말로 채운다.
 * 카드는 단계가 「실패」인 것만 본다. 오류가 나야 쓸모가 있는 카드라 제목에 오류 글을 인용해 둔다.
 *
 * Rust 판은 tools/field-cards-hook/src/pitfalls.rs이고(확신 찾기만 있다) parity.cjs가 둘의 답을 대조한다. 한쪽만 고치지 않는다.
 */
const fs = require('node:fs');
const path = require('node:path');

const 확신점 = 33;
const 오류줄수 = 30;   // 실패한 까닭은 출력 끝에 있다
const 따옴표 = ['``', '「」', '“”', '""'];

// 인용한 말 가운데 오류 글인 것. 견줄 글은 고르게를 지나 소문자다.
const 오류낱말 = /err|fail|cannot|can't|unable|denied|refused|timed out|timeout|not |n't|invalid|unexpected|unrecognized|unknown|illegal|exceed|too |already|missing|abort|closed|killed|limit|fatal|reject|forbidden|conflict|must |없|못|멈|실패|오류|겹|막|넘|거절|끊|깨|틀|잘못|초과|한도|거부|어긋|모자/;
const 명령꼴 = /^(?:node |git |python |py |npx |npm |bash |gh |cargo |ffmpeg |cd |cat |rg |grep |tools\/|docs\/|\.tmp|--|\$|[a-z]:\\|\/|~|https?:|[^ ]+\.[a-z]+$)/;
// 언어, 셸, 권한 거절이 늘 내는 말은 어느 함정인지 가리키지 못한다.
const 흔한말 = /^(?:error: )?(?:permission for this action was denied|[a-z]*error:|cannot find module|cannot read propert|illegal return|syntax error|unexpected eof|unexpected token|invalid regular expression|string to replace|the operation was aborted|(?:fatal: )?not a git repo)/;

/** 대소문자, 빈칸, 숫자, 백틱의 차이를 지운 글. 노트의 「N곳이 겹친다」와 도구가 낸 「3곳이 겹친다」가 같아진다. */
const 고르게 = (글) => String(글 || '').toLowerCase().replace(/`/g, '').replace(/\s+/g, ' ').replace(/\d+/g, 'n').trim();

/** 백틱, 「」, “”, "" 안의 말을 말줄임표와 <자리 표시>에서 나눈 조각들. */
function 인용조각(글) {
  const 조각 = new Set();
  for (const 줄 of 글.split('\n')) {
    for (const [앞, 뒤] of 따옴표) {
      for (let i = 줄.indexOf(앞), j; i >= 0 && (j = 줄.indexOf(뒤, i + 1)) >= 0; i = 줄.indexOf(앞, j + 1)) {
        for (const 토막 of 줄.slice(i + 1, j).split(/…|\.\.\.|<[^>]*>/)) 조각.add(고르게(토막));
      }
    }
  }
  return 조각;
}

/** 노트 한 장의 항목들. id는 「파일#제목」이라 위에 줄이 늘어도 같다. 고침 줄이 없는 항목은 알려 줄 것이 없어 뺀다. */
function 노트항목(이름, 글) {
  const 항목들 = [];
  let 항목 = null;
  글.split(/\r?\n/).forEach((줄, i) => {
    if (/^#{1,3} /.test(줄)) {
      const 자리 = `docs/현장노트/${이름}:${i + 1}`;
      항목 = 줄.startsWith('### ') ? { id: `docs/현장노트/${이름}#${줄.slice(4)}`, 제목: 줄.slice(4), 자리, 증상: '', 고침: '' } : null;
      if (항목) 항목들.push(항목);
      return;
    }
    const 칸 = 항목 && /^- ([^:]{1,40}):\s*(.*)$/.exec(줄);
    if (!칸) return;
    if (/증상|겪음|또/.test(칸[1])) 항목.증상 += `${칸[2]}\n`;
    else if (!항목.고침 && 칸[1].includes('고침')) 항목.고침 = 칸[2].replace(/^\*\*\s*/, '');
  });
  return 항목들.filter((h) => h.고침);
}

function 노트들(뿌리) {
  const 항목들 = [];
  for (const 갈래 of ['', '지난기록']) {
    let 이름들 = [];
    try { 이름들 = fs.readdirSync(path.join(뿌리, 'docs', '현장노트', 갈래)).filter((f) => f.endsWith('.md') && f !== 'README.md').sort(); } catch { /* 노트를 꺼내지 않은 사본 */ }
    for (const 이름 of 이름들.map((f) => (갈래 ? `${갈래}/${f}` : f))) {
      항목들.push(...노트항목(이름, fs.readFileSync(path.join(뿌리, 'docs', '현장노트', 이름), 'utf8')));
    }
  }
  return 항목들;
}

/** 제목의 앵커. GitHub가 붙이는 것과 같다. */
const 앵커 = (제목) => 제목.trim().toLowerCase().replace(/[^\p{Alpha}\p{N}_\- ]/gu, '').replace(/ /g, '-');

/** 카드의 원문(파일#앵커)이 가리키는 항목의 「파일:줄」. 그 항목이 없으면 파일까지만. */
function 원문자리(원문, 항목들) {
  const [파일, 표] = 원문.split('#');
  return 항목들.find((h) => h.자리.startsWith(`${파일}:`) && 앵커(h.제목) === 표)?.자리 || 파일;
}

const 오류글인가 = (q) => 오류낱말.test(q) && !명령꼴.test(q) && !흔한말.test(q);

/** 인용한 오류 글이 맞은 카드와 노트 항목을 점수가 높은 차례로. 카드들은 살아 있는 카드다. */
function 인용찾기({ 항목들, 카드들, 오류 }) {
  const 글 = 고르게(오류.split('\n').slice(-오류줄수).join('\n'));
  const 맞은 = (인용한글) => [...인용조각(인용한글)].filter((q) => q.length >= 10 && 글.includes(q));   // 짧은 말은 딴 오류에도 맞는다
  const 맞음 = [];
  for (const c of 카드들.filter((c) => (c.단계 || []).includes('실패'))) {
    const 조각 = 맞은(c.제목);
    if (조각.length) 맞음.push({ id: c.id, 제목: c.제목, 고침: c.행동, 자리: 원문자리(c.원문, 항목들), 점수: 100 + Math.max(...조각.map((q) => q.length)) });
  }
  const 항목조각 = 항목들.map((h) => 맞은(`${h.제목}\n${h.증상}`).filter(오류글인가));
  const 곳수 = new Map();
  for (const q of 항목조각.flat()) 곳수.set(q, (곳수.get(q) || 0) + 1);
  항목들.forEach((h, i) => {
    let 점수 = 0;
    for (const q of 항목조각[i]) {
      if (곳수.get(q) > 2) continue;   // 여러 항목이 인용한 말은 어느 함정인지 가리키지 못한다
      점수 += Math.min(q.length, 40) + (고르게(h.제목).includes(q) ? 10 : 0);
    }
    if (점수 && !맞음.some((c) => c.자리 === h.자리)) 맞음.push({ ...h, 점수 });   // 카드가 이미 이 항목을 가리키면 한 번만
  });
  return 맞음.sort((a, b) => b.점수 - a.점수);
}

/** 훅이 넣을 하나. 확신할 것이 없으면 null. */
function 함정하나({ 뿌리, 카드들, 오류 }) {
  const 첫 = 인용찾기({ 항목들: 노트들(뿌리), 카드들, 오류 })[0];
  return 첫 && 첫.점수 >= 확신점 ? 첫 : null;
}

const 낱말들 = (글) => new Set(고르게(글).match(/[a-z_]{3,}|[가-힣]{2,}/g) || []);

/** 사람이 찾는 자리. 인용이 맞은 항목을 앞에 두고, 모자라면 드문 낱말이 많이 겹치는 항목으로 채운다. */
function 함정찾기({ 뿌리, 카드들, 오류, 최대 = 3 }) {
  const 항목들 = 노트들(뿌리);
  const 앞 = 인용찾기({ 항목들, 카드들, 오류 }).slice(0, 최대);
  if (앞.length === 최대) return 앞;
  const 물음 = 낱말들(오류);
  const 있음 = 항목들.map((h) => {
    const 제목 = 낱말들(h.제목);
    const 모두 = 낱말들(h.증상);
    return [...물음].filter((w) => 제목.has(w) || 모두.has(w)).map((w) => [w, 제목.has(w) ? 2 : 1]);
  });
  const 수 = new Map();
  for (const 줄 of 있음) for (const [w] of 줄) 수.set(w, (수.get(w) || 0) + 1);
  const 드묾 = (w) => Math.log2(항목들.length / 수.get(w));
  const 전체 = [...물음].reduce((합, w) => 합 + (수.has(w) ? 드묾(w) : 0), 0);
  const 본 = new Set(앞.map((h) => h.자리));
  const 뒤 = 항목들
    .map((h, i) => ({ ...h, 점수: 있음[i].reduce((합, [w, 배]) => 합 + 드묾(w) * 배, 0) }))
    .filter((h) => !본.has(h.자리) && h.점수 >= 6 && h.점수 >= 전체 / 4)
    .sort((a, b) => b.점수 - a.점수);
  return [...앞, ...뒤].slice(0, 최대);
}

/** 한도 안에서 되도록 문장 끝을 골라 자른 글. */
function 자르기(글, 한도) {
  const t = 글.replace(/\s+/g, ' ').trim();
  const 글자들 = [...t];
  if (글자들.length <= 한도) return t;
  const 앞 = 글자들.slice(0, 한도 - 1).join('');
  const 끝 = 앞.lastIndexOf('. ');
  return 끝 >= 30 ? 앞.slice(0, 끝 + 1) : `${앞}…`;
}

/** 실패한 직후에 보여 줄 글. */
function 함정글(h, 한도) {
  const 앞 = `〔현장 노트〕 ${자르기(h.제목, 120)} (${h.자리})\n고침: `;
  return 앞 + 자르기(h.고침, 한도 - 앞.length);
}

module.exports = { 함정하나, 함정찾기, 함정글, 자르기 };
