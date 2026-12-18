#!/usr/bin/env node
'use strict';
/**
 * 남은 일 날짜 알림 — 트랙(docs/_ops/트랙.md)에서 아직 열린 「남은 일」 칸에 적힌 날짜가 오늘이 됐거나 지났으면,
 * 그 줄을 09시 아침 점검(tools/아침점검.js) 한 통에 한 줄씩 싣는다(2026-12-19, 유호님 12-18 「자동화로 해야해」).
 *
 * 왜: 트랙에는 「12-24에 다시 잰다」, 「1월 접수 공고를 본다」처럼 날을 기다리는 남은 일이 많은데, 그날이 와도 아무도 부르지 않아
 *   날짜가 지난 채 열려 있는 줄이 쌓이고 진짜 일감이 묻혔다. 줄을 쓴 세션이 날짜만 적어 두면 그날 아침에 저절로 다시 보이게 한다.
 *
 * 읽는 것: 「남은 …」 칸(tools/기록닫기.js가 칸으로 세는 낱말)이 열린 목록 줄만, 그 칸부터 줄 끝까지의 글.
 *   닫힌 줄(「남은 일: 없음」)과 칸이 없는 줄, 줄의 앞부분(무엇을 했는지)에 적힌 날짜는 보지 않는다.
 * 날짜 꼴(트랙 머리에도 한 줄로 적어 둔다):
 *   `12-24` · `2027-02-01` · `12월 24일` · `2027년 1월` · `1월`(그달 1일, 「1월 말」은 말일, 「중순」은 15일) · `12-21, 23, 24`(같은 달 여러 날).
 *   연도가 없으면 그 줄 제목에 적힌 쓴 날을 기준으로, 쓴 날보다 60일 넘게 앞이면 다음 해로 읽는다(12월에 쓴 「1월」은 다음 해 1월).
 *   근거로 단 날짜는 세지 않는다: `결정 11-17`, `유호님 12-17 「…」`처럼 말씀 앞뒤, 링크 주소와 `코드` 안, `10-20분` 같은 길이.
 * 한 번짜리 예약과 겹치지 않게: 남은 일 칸에 그 날짜를 이름에 단 예약(`synk-geo-remeasure-20261224`처럼 `-YYYYMMDD`)이 있으면
 *   그날은 예약이 하니 알리지 않고, 이튿날까지 줄이 열려 있을 때부터 알린다.
 *
 *   node tools/남은일날짜.js                 오늘(한국 날짜) 날이 된 열린 줄
 *   node tools/남은일날짜.js --오늘 2026-12-24 --json
 *   node tools/남은일날짜.js --모두           날짜가 적힌 열린 줄 전부(앞으로 올 날 포함)
 * 시험: node --test tests/남은일날짜.test.js
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { 트랙덩어리, 닫힘읽기, 인용덮기, 낱말식, 줄머리 } = require('./기록닫기.js');

const 하루 = 86400000;
const 기본트랙 = path.join(__dirname, '..', 'docs', '_ops', '트랙.md');
const 아침상한 = 6;

function kst오늘(now = new Date()) {
  return new Date(now.getTime() + 9 * 3600_000).toISOString().slice(0, 10);
}
const 날값 = (y, m, d) => {
  const t = Date.UTC(y, m - 1, d);
  const x = new Date(t);
  return x.getUTCFullYear() === y && x.getUTCMonth() === m - 1 && x.getUTCDate() === d ? t : null;
};
const 날글 = (t) => new Date(t).toISOString().slice(0, 10);
const 오늘값 = (글) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(글 || ''));
  const t = m && 날값(+m[1], +m[2], +m[3]);
  if (t === null || t === undefined || !m) throw new Error(`오늘은 YYYY-MM-DD로 준다: ${글}`);
  return t;
};
const 말일 = (y, m) => new Date(Date.UTC(y, m, 0)).getUTCDate();

/** 연도 없는 월 · 일 → 기준 날(쓴 날)보다 60일 넘게 앞이면 다음 해. 없는 날(2월 30일)은 null. */
function 해맞추기(m, d, 기준t) {
  const y0 = new Date(기준t).getUTCFullYear();
  for (const y of [y0 - 1, y0, y0 + 1]) {
    const dd = d === '말' ? 말일(y, m) : d;
    const t = 날값(y, m, dd);
    if (t !== null && t >= 기준t - 60 * 하루) return t;
  }
  return null;
}

/** 줄 제목의 쓴 날 — 오늘보다 늦지 않은 가장 가까운 해로 읽는다. 못 찾으면 오늘. */
function 쓴날(머리글, 오늘t) {
  const 앞 = String(머리글).slice(0, 400);
  let m = /(?<!\d)(20\d{2})-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])(?!\d)/.exec(앞);
  if (m) { const t = 날값(+m[1], +m[2], +m[3]); if (t !== null) return t; }
  m = /(?<!\d)(1[0-2]|0?[1-9])월\s*(3[01]|[12]\d|0?[1-9])일/.exec(앞) || /(?<![\w-])(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])(?![\d-])/.exec(앞);
  if (m) {
    const y0 = new Date(오늘t).getUTCFullYear();
    for (const y of [y0, y0 - 1]) { const t = 날값(y, +m[1], +m[2]); if (t !== null && t <= 오늘t + 하루) return t; }
  }
  return 오늘t;
}

/** 날짜로 세지 않을 자리를 같은 길이의 빈칸으로 덮는다(자리 번호를 지키려고). */
function 근거덮기(글) {
  const 덮 = (m) => ' '.repeat(m.length);
  return String(글)
    .replace(/`[^`\n]*`/g, 덮)
    .replace(/\]\([^)\n]*\)/g, (m) => ']' + ' '.repeat(m.length - 1))
    .replace(/https?:\/\/\S+/g, 덮)
    .replace(/결정\]?\s*(?:표\s*)?(?:20\d{2}-)?\d{2}-\d{2}(?:\s*[·,]\s*\d{2}-\d{2})*/g, 덮)
    .replace(/유호님\s*(?:20\d{2}-)?(?:\d{2}-\d{2}|\d{1,2}월\s*\d{1,2}일)/g, 덮);
}

const 단위뒤 = String.raw`(?!\s*(?:분|초|시간|개|명|편|건|자|줄|번|만|천|원|%|배|살|쪽|장|칸|회|판|위|점|MB|GB|KB|ms|px|fps))`;
const 일 = String.raw`(3[01]|[12]\d|0?[1-9])`;
/** 날만 쓴 「23일」 — 쓴 날 하루 전부터 앞으로 가장 가까운 그 날(이달이나 다음 달). */
function 날만맞추기(d, 기준t) {
  const x = new Date(기준t);
  for (let k = 0; k < 3; k++) {
    const y = x.getUTCFullYear() + Math.floor((x.getUTCMonth() + k) / 12), m = ((x.getUTCMonth() + k) % 12) + 1;
    const t = 날값(y, m, d);
    if (t !== null && t >= 기준t - 하루) return t;
  }
  return null;
}
const 수 = { 한: 1, 두: 2, 세: 3, 네: 4 };
const 꼴들 = [
  // 기간은 끝날로: 12월 15일부터 28일까지 · 12월 16~17일 · 12-21~12-24 · 12-21부터 24일까지
  { 식: new RegExp(String.raw`(?<!\d)(1[0-2]|0?[1-9])월\s*${일}일?\s*(?:부터|~|–)\s*(?:(1[0-2]|0?[1-9])월\s*)?${일}일(?:까지)?`, 'g'),
    읽기: (m, 기준) => [해맞추기(+(m[3] || m[1]), +m[4], 기준)] },
  { 식: new RegExp(String.raw`(?<![\w-])(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])\s*(?:부터|~|–)\s*(?:(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])|${일}일)(?![\d-])`, 'g'),
    읽기: (m, 기준) => [m[3] ? 해맞추기(+m[3], +m[4], 기준) : 해맞추기(+m[1], +m[5], 기준)] },
  // 2027-02-01
  { 식: new RegExp(String.raw`(?<![\d-])(20\d{2})-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])(?![\d])`, 'g'), 읽기: (m) => [날값(+m[1], +m[2], +m[3])] },
  // 2027년 1월(말) · 2027년 1월 5일
  { 식: /(20\d{2})년\s*(1[0-2]|0?[1-9])월(?:\s*(3[01]|[12]\d|0?[1-9])일|\s*(말|중순|초))?/g,
    읽기: (m) => { const y = +m[1], mo = +m[2]; const d = m[3] ? +m[3] : m[4] === '말' ? 말일(y, mo) : m[4] === '중순' ? 15 : 1; return [날값(y, mo, d)]; } },
  // 12월 21일 · 12월 21일, 23일
  { 식: /(?<!\d)(1[0-2]|0?[1-9])월\s*(3[01]|[12]\d|0?[1-9])일((?:\s*[,·와과]\s*(?:3[01]|[12]\d|0?[1-9])일)*)/g,
    읽기: (m, 기준) => [+m[2], ...[...(m[3] || '').matchAll(/(\d{1,2})일/g)].map((x) => +x[1])].map((d) => 해맞추기(+m[1], d, 기준)) },
  // 12-24 · 12-21, 23, 24
  { 식: new RegExp(String.raw`(?<![\w-])(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])(?![\d-])${단위뒤}((?:\s*,\s*(?:0[1-9]|[12]\d|3[01])(?![\d:-])${단위뒤})*)`, 'g'),
    읽기: (m, 기준) => [+m[2], ...[...(m[3] || '').matchAll(/(\d{2})/g)].map((x) => +x[1])].map((d) => 해맞추기(+m[1], d, 기준)) },
  // 1월 · 1월 말 · 1월 중순
  { 식: /(?<![\d년])(1[0-2]|[1-9])월(?!\s*\d)(?:\s*(말|중순|초))?/g,
    읽기: (m, 기준) => [해맞추기(+m[1], m[2] === '말' ? '말' : m[2] === '중순' ? 15 : 1, 기준)] },
  // 날만: 19일 아침 · 23일 첫 영문 회차(쓴 날의 이달이나 다음 달). 기간 · 횟수(14일 동안 · 30일 넘은)는 세지 않는다.
  { 식: /(?<![\d월~–-])(3[01]|[12]\d|[1-9])일(?![\dA-Za-z가-힣]|\s*(?:간|째|동안|치|마다|넘|지난|지나|이내|안에|안쪽|내|이상|이하|뒤|후|전|씩|짜리|간격|단위|연속|주기|분|의|만에|이|가|을|를|은|는))/g,
    읽기: (m, 기준) => [날만맞추기(+m[1], 기준)] },
  // 쓴 날에서 셈: 한 주 뒤 · 2주 뒤 · 10일 뒤
  { 식: /(?<![\d가-힣])(한|두|세|네|\d{1,2})\s*(주일?|일)\s*(?:뒤|후)(?![가-힣])/g,
    읽기: (m, 기준) => [기준 + (수[m[1]] || +m[1]) * (m[2].startsWith('주') ? 7 : 1) * 하루] },
];

/** 날짜를 막 넘긴 뒤 「전에」 · 「전까지」가 오면 그 날 두 주 앞에 알린다(2027-02-15 전에 → 2027-02-01). */
const 앞당김일 = 14;
/** 지난 일을 적은 마디 — 과거형으로 끝난다(「12-15에 올렸다」, 「12월 17일 PC 0.6.5에 실렸다」). 그 안의 날짜는 기다리는 날이 아니다. */
const 지난마디 = /(?:었|았|였|했|렸|졌|났|왔|갔|켰|봤|줬|쳤|됐|섰|냈|웠|겼|뒀|챘|셨|혔|썼|뤘|녔|쐈|뺐|쳤|폈|맸|뀠|댔|샜|팼)(?:다|음)[\s.。)\]」*'"]*$/;
/** 마디 경계: 문장 끝 · 쌍반점 · ①② · 「고,」 · 「 · 」 목록 */
const 마디경계 = /(?<=[다음함됨임])[.。](?=\s|$)|[;；\n]|(?=[①-⑳])|(?<=고),|\s·\s/g;
function 지난마디덮기(본) {
  let 앞 = 0;
  let 결과 = '';
  const 붙이기 = (끝, 경계) => {
    const 마디 = 본.slice(앞, 끝);
    결과 += (지난마디.test(마디.replace(/\s+$/, '')) ? ' '.repeat(마디.length) : 마디) + 경계;
  };
  for (const m of 본.matchAll(마디경계)) { 붙이기(m.index, m[0]); 앞 = m.index + m[0].length; }
  붙이기(본.length, '');
  return 결과;
}

/**
 * 남은 일 글에서 날짜를 읽는다 → [{ t, 날짜, 원문, 예약, 앞당김 }]. 기준t는 연도 없는 날짜를 읽는 쓴 날.
 * 말씀을 인용한 날짜(바로 뒤에 「)와 과거형으로 끝나는 마디의 날짜, 쓴 날보다 앞선 날짜(지난 일의 기록)는 세지 않는다.
 */
function 날짜읽기(글, 기준t) {
  let 본 = 지난마디덮기(근거덮기(글));
  const 나옴 = [];
  for (const { 식, 읽기 } of 꼴들) {
    본 = 본.replace(식, (...args) => {
      const 원문 = args[0];
      const 자리 = args[args.length - 2];
      const 뒤 = 본.slice(자리 + 원문.length, 자리 + 원문.length + 8);
      if (!/^\s*「/.test(뒤)) {
        const 앞당김 = /^\s*\**\s*(?:전에|전까지|이전에)/.test(뒤);
        for (const t of 읽기(args, 기준t)) {
          if (t === null || t === undefined || t < 기준t) continue;
          나옴.push({ t, 날짜: 날글(t), 원문: 원문.trim(), 앞당김 });
        }
      }
      return ' '.repeat(원문.length);
    });
  }
  const 예약날 = new Set([...String(글).matchAll(/-(20\d{2})(\d{2})(\d{2})(?!\d)/g)].map((m) => `${m[1]}-${m[2]}-${m[3]}`));
  return 나옴.map((x) => ({ ...x, 예약: 예약날.has(x.날짜) }));
}

const 맨줄 = (줄) => 줄.replace(/\r$/, '');
const 다듬기 = (글, 최대) => {
  const s = String(글).replace(/\]\([^)\n]*\)/g, ']').replace(/\*\*|`|\[|\]/g, '').replace(/\s+/g, ' ').trim();
  return s.length > 최대 ? s.slice(0, 최대 - 1) + '…' : s;
};

/**
 * 트랙 글 → 날짜가 적힌 열린 줄. 오늘(YYYY-MM-DD) 기준으로 날이 된 줄만(모두=true면 앞으로 올 줄까지) 돌려준다.
 * 돌려주는 것: { 오늘, 줄들: [{ 줄번호, 머리, 날짜, 지난일, 예약, 남은글, 날짜들 }], 셈: { 열린줄, 날짜있는줄, 날이된줄 } }
 */
function 날이된줄(문, { 오늘, 모두 = false } = {}) {
  const 오늘t = 오늘값(오늘);
  const 줄 = String(문).split('\n');
  const 맨 = 줄.map(맨줄);
  const 줄들 = [];
  let 열린줄 = 0, 날짜있는줄 = 0;
  for (const d of 트랙덩어리(줄)) {
    const 제글 = 맨.slice(d.시작, d.내끝).join('\n');
    if (!닫힘읽기(제글).열림) continue;
    열린줄++;
    const 덮은 = 인용덮기(제글);
    // 굵은 제목 안의 「남은 일 둘 (12월 18일 …」은 제목이다 — 제목 뒤에 칸이 있으면 그 칸부터, 없으면 제목 뒤 글 전체를 남은 일로 본다.
    const 제목끝 = (() => { const m = /^\s*(?:[-*+]|\d{1,2}[.)])\s*\*\*[\s\S]*?\*\*/.exec(덮은); return m ? m[0].length : 0; })();
    const 칸들 = [...덮은.matchAll(낱말식)];
    if (!칸들.length) continue;
    const 첫칸 = 칸들.find((m) => m.index >= 제목끝) || { index: 제목끝 };
    // 「남은 일: 없음(참고: …)」처럼 닫힘 꼴로 시작하는 칸은 덧붙인 글이 있어도 기다리는 날이 없다
    if (/^(?:남은\s*(?:일|것)|남음)\s*(?:[:：]|은|이|도)?\s*없(?:음|다|습니다)/.test(덮은.slice(첫칸.index))) continue;
    const 남은 = 제글.slice(첫칸.index);
    const 기준t = 쓴날(제글.slice(0, Math.max(첫칸.index, 제목끝)) || 제글, 오늘t);
    const 날들 = 날짜읽기(남은, 기준t).map((x) => ({ ...x, 알릴t: x.예약 ? x.t + 하루 : x.앞당김 ? x.t - 앞당김일 * 하루 : x.t }));
    if (!날들.length) continue;
    날짜있는줄++;
    const 된 = 날들.filter((x) => x.알릴t <= 오늘t).sort((a, b) => b.알릴t - a.알릴t);
    if (!모두 && !된.length) continue;
    const 고른 = 된[0] || [...날들].sort((a, b) => a.알릴t - b.알릴t)[0];
    줄들.push({
      줄번호: d.시작 + 1,
      머리: 줄머리(맨[d.시작]),
      날짜: 고른.날짜,
      알릴날: 날글(고른.알릴t),
      지난일: Math.round((오늘t - 고른.알릴t) / 하루),
      예약: 고른.예약,
      앞당김: 고른.앞당김,
      남은글: 다듬기(남은, 160),
      날짜들: [...new Set(날들.map((x) => x.날짜))].sort(),
    });
  }
  // 오늘 날이 된 줄을 먼저, 그다음 가장 최근에 날이 지난 줄부터(오래 묵은 줄은 뒤로)
  줄들.sort((a, b) => (a.지난일 < 0) - (b.지난일 < 0) || Math.abs(a.지난일) - Math.abs(b.지난일) || a.줄번호 - b.줄번호);
  return { 오늘, 줄들, 셈: { 열린줄, 날짜있는줄, 날이된줄: 줄들.filter((x) => x.지난일 >= 0).length } };
}

/** 알릴 날 기준 표시 — 예약 다음 날로 미룬 줄과 「전에」로 앞당긴 줄은 원래 날짜를 덧붙인다. */
const 날표시 = (x) => {
  const 날 = x.알릴날 || x.날짜;
  const 앞 = x.지난일 === 0 ? `오늘 ${날.slice(5)}` : x.지난일 > 0 ? `${날.slice(5)}, ${x.지난일}일 지남` : 날;
  return 앞 + (x.앞당김 ? ` (${x.날짜} 전까지)` : x.예약 ? ` (${x.날짜.slice(5)} 예약 다음 날)` : '');
};
const 줄id = (x) => `track-due-${crypto.createHash('sha1').update(x.머리).digest('hex').slice(0, 10)}`;

/** 한 줄씩 싣는 것은 날이 된 지 이만큼 안쪽의 줄 — 더 묵은 줄은 매일 같은 줄이 되풀이되지 않게 수 한 줄로만 싣는다. */
const 최근일 = 7;
/**
 * 아침 점검 이벤트 — 일주일 안에 날이 된 줄마다 하나(kind track_due), 더 묵은 줄은 수 하나(id track-due-older).
 * 본문의 「날이 된 남은 일」 칸에는 아침상한까지 싣고 나머지는 수만 적는다(tools/아침점검.js 본문만들기).
 */
function 아침이벤트(결과) {
  const 된 = (결과?.줄들 || []).filter((x) => x.지난일 >= 0);
  const 최근 = 된.filter((x) => x.지난일 <= 최근일);
  const 이벤트 = 최근.map((x) => ({
    id: 줄id(x),
    kind: 'track_due',
    needs_attention: true,
    notify: true,
    title: `${날표시(x)} · ${다듬기(x.머리, 44)}`,
    detail: 다듬기(x.남은글, 90),
  }));
  const 묵은 = 된.length - 최근.length;
  if (묵은 > 0) {
    이벤트.push({ id: 'track-due-older', kind: 'track_due', needs_attention: true, notify: true,
      title: `날짜가 일주일 넘게 지난 열린 줄 ${묵은}개`,
      detail: '트랙에서 닫거나 남은 조각만 남겨요. node tools/남은일날짜.js로 줄 번호를 봅니다.' });
  }
  return 이벤트;
}

/** 아침 점검이 부르는 길 — 트랙을 읽어 이벤트를 돌려준다. 트랙이 없으면 빈 목록. */
function 아침점검줄({ 트랙파일 = 기본트랙, 지금 = new Date() } = {}) {
  if (!fs.existsSync(트랙파일)) return { 이벤트들: [], 셈: null };
  const 결과 = 날이된줄(fs.readFileSync(트랙파일, 'utf8'), { 오늘: kst오늘(new Date(지금)) });
  return { 이벤트들: 아침이벤트(결과), 셈: 결과.셈 };
}

function 실행(argv) {
  const 값 = (이름) => { const i = argv.indexOf(이름); return i >= 0 ? argv[i + 1] : undefined; };
  const 오늘 = 값('--오늘') || kst오늘();
  const 파일 = 값('--파일') || 기본트랙;
  const 결과 = 날이된줄(fs.readFileSync(파일, 'utf8'), { 오늘, 모두: argv.includes('--모두') });
  if (argv.includes('--json')) return JSON.stringify(결과, null, 2);
  const 글 = [`${오늘} 기준 · 열린 줄 ${결과.셈.열린줄} · 남은 일에 날짜가 있는 줄 ${결과.셈.날짜있는줄} · 날이 된 줄 ${결과.셈.날이된줄}`];
  for (const x of 결과.줄들) 글.push(`- L${x.줄번호} ${날표시(x)} · ${다듬기(x.머리, 50)}\n    ${다듬기(x.남은글, 110)}`);
  return 글.join('\n');
}

if (require.main === module) {
  try { process.stdout.write(`${실행(process.argv.slice(2))}\n`); }
  catch (e) { process.stderr.write(`${e.message}\n`); process.exitCode = 1; }
}

module.exports = { 날이된줄, 날짜읽기, 해맞추기, 쓴날, 근거덮기, 지난마디덮기, 아침이벤트, 아침점검줄, kst오늘, 아침상한, 최근일, 앞당김일, 실행 };
