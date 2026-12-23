#!/usr/bin/env node
'use strict';
/* 질문글 — 네이버 질문형 글 주간 회차(synk-geo-qa-weekly)가 쓰는 작은 도구(2026-12-16).
 * 차례와 절차의 정본은 docs/마케팅/GEO_질문답변_20261214/주간회차.md다. 이 도구는 지시문을 짜고 원고 틀을 검사할 뿐, 글을 쓰거나 게시하지 않는다.
 *
 *   node tools/질문글.cjs 지시 카본 <id>             작성 지시 + 대상 질문 + synk.im에서 새로 받은 근거를 표준 출력으로
 *   node tools/질문글.cjs 지시 고침 <id> <지적 파일>   위 글에 지금 원고와 고칠 점을 더한다
 *   node tools/질문글.cjs 지시 네온 <id>             검수 지시 + 근거 + 작성 지시 + 지금 원고
 *     지시에 --나눔 <폴더>를 붙이면 지시문.txt와 근거.txt로 나눠 둔다(12-18부터 카본은 AI 스튜디오 먼저 · agy 다음이고, 둘 다 막혀
 *     Gemini 앱 웹 카본으로 보낼 때 쓴다. 웹은 지시문 글자 수가 짧아야 한다)
 *   node tools/질문글.cjs 받기 <id> <모델 출력 파일>   모델 답(JSON의 text, 아르곤웹 답.md, 글)을 원고.md로 두고 틀을 검사한다
 *   node tools/질문글.cjs 검사 <id>                 원고 틀만 검사한다(문제가 있으면 종료 1)
 *   어디서든 --판 영문을 붙이면 영어 Substack 회차(synk-geo-qa-en-weekly, docs/마케팅/GEO_영문질문답변_20261217)의 차례와 틀을 쓴다(12-17).
 *   node tools/질문글.cjs 서브스택 <id> <ego 스크립트 경로> [--올림] --판 영문
 *                                                  원고를 Substack 글 짜임으로 바꿔 ego가 돌릴 스크립트를 쓴다. --올림이 없으면 초안만 만든다
 *
 * 지시 원문은 작성지시.md의 ```text 두 덩어리다. 12-16 첫 시험에서 줄끝(CRLF) 때문에 지시가 빠진 채 모델에 넘어가 틀을 벗어난 글이 왔다.
 * 그래서 줄끝을 먼저 맞추고, 지시가 비었으면 멈춘다.
 */
const fs = require('node:fs');
const path = require('node:path');

const 뿌리 = path.join(__dirname, '..');
const 읽기 = (f) => fs.readFileSync(f, 'utf8').replace(/^\uFEFF/, '').replace(/\r\n/g, '\n');

/**
 * 판마다 다른 것: 차례가 있는 폴더, 원고 자리, 틀의 이름표, 분량, 표를 쓰는지, 태그 수, 과장어.
 * 영문은 Substack이라 표를 그리지 못해 표 대신 목록 하나를 둔다. 태그 대신 부제 한 줄이 글 설명이 된다.
 */
const 판들 = {
  네이버: {
    이름: '네이버', 폴더: 'GEO_질문답변_20261214', 원고: ['게시', 'blog', '원고.md'],
    머리: ['제목'], 본문표: '본문', 꼬리: '태그', 글자: [1400, 2400], 글자말: '1,500~2,200자', 표: true, 태그수: [5, 8],
    과장: /혁신|압도적|완벽|단 하나의|게임 체인저/,
  },
  영문: {
    이름: '영문', 폴더: 'GEO_영문질문답변_20261217', 원고: ['게시', 'substack', 'post.md'],
    머리: ['Title', 'Subtitle'], 본문표: 'Body', 꼬리: '', 글자: [3800, 7000], 글자말: '4,000~6,500자', 표: false, 태그수: null,
    과장: /\b(revolutionar\w*|game[- ]?chang\w*|best[- ]in[- ]class|unparalleled|cutting[- ]edge|world[- ]class|seamless\w*|unlock\w*|elevat\w*|supercharg\w*|delv\w*)\b/i,
  },
};
const 판고르기 = (이름 = '네이버') => {
  const 판 = 판들[이름];
  if (!판) throw new Error(`--판은 ${Object.keys(판들).join(', ')} 가운데 하나다: ${이름}`);
  return 판;
};
const 판자리 = (판) => path.join(뿌리, 'docs', '마케팅', 판.폴더);
const 자리 = 판자리(판들.네이버);

/** 작성지시.md → { 카본, 네온 }. 둘 가운데 하나라도 없거나 너무 짧으면 멈춘다. */
function 지시읽기(글) {
  const 덩어리 = [...글.replace(/\r\n/g, '\n').matchAll(/```text\n([\s\S]*?)\n```/g)].map((m) => m[1].trim());
  if (덩어리.length < 2 || 덩어리.some((x) => x.length < 200)) throw new Error('작성지시.md에서 작성 지시와 검수 지시를 찾지 못했다');
  return { 카본: 덩어리[0], 네온: 덩어리[1] };
}

/** HTML에서 읽는 사람이 보는 본문 글만 남긴다. */
function 본문글(html) {
  const b = html.includes('<body') ? html.slice(html.indexOf('<body')) : html;
  return b.replace(/<(script|style|svg|nav|footer|noscript|template)\b[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<\/(p|li|h\d|tr|div|section|dt|dd)>|<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;|&#160;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&amp;/g, '&')
    .replace(/[ \t]+/g, ' ').replace(/\s*\n\s*/g, '\n').trim();
}

function 줄찾기(차례, id) {
  const 줄 = 차례.items.find((x) => x.id === id);
  if (!줄) throw new Error(`차례.json에 ${id}가 없다`);
  return 줄;
}
const 원고자리 = (줄, 바탕 = 자리, 판 = 판들.네이버) => path.join(바탕, 줄.폴더, ...판.원고);

const 틀말 = (판) => [...판.머리, '---', 판.본문표, ...(판.꼬리 ? [판.꼬리] : [])].map((x) => (x === '---' ? x : `**${x}**`)).join(' / ');

/** 원고 글 → { 제목, 부제, 본문, 태그 }. 판의 틀(머리 한 줄씩, ---, 본문, 꼬리)과 다르면 null. */
function 원고풀기(글, 판 = 판들.네이버) {
  const t = 글.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n');
  const 머리 = 판.머리.map((x) => `\\*\\*${x}\\*\\*\\n([^\\n]*\\S[^\\n]*)\\n`).join('');
  const 꼬리 = 판.꼬리 ? `\\n\\*\\*${판.꼬리}\\*\\*\\n([^\\n]+)\\s*$` : '\\s*$';
  const m = t.match(new RegExp(`^\\s*${머리}---\\n\\*\\*${판.본문표}\\*\\*\\n([\\s\\S]+?)${꼬리}`));
  if (!m) return null;
  const n = 판.머리.length;
  return {
    제목: m[1].trim(), 부제: n > 1 ? m[2].trim() : '', 본문: m[n + 1].trim(),
    태그: 판.꼬리 ? m[n + 2].split(',').map((x) => x.trim()).filter(Boolean) : [],
  };
}

/** 원고가 작성 지시의 틀을 지키는지 기계로 볼 수 있는 것만 본다. 문제 글의 배열(비면 통과). */
function 틀검사(글, 줄, 판 = 판들.네이버) {
  const w = 원고풀기(글, 판);
  if (!w) return [`틀이 다르다(${틀말(판)} 차례)`];
  const 문제 = [];
  const 전체 = `${w.제목}\n${w.부제}\n${w.본문}\n${w.태그.join(',')}`;
  if (/[·—–]/.test(전체)) 문제.push('가운뎃점이나 줄표가 있다');
  // 따옴표 안의 작품과 대회 이름(「Youth UP! SDGs Contest」, "Bora! Deborah")은 이름 그대로 둔다. 글이 외치는 느낌표만 막는다(12-17)
  if (/[!！]/.test(전체.replace(/"[^"\n]*"|“[^”\n]*”|「[^」\n]*」|『[^』\n]*』/g, ''))) 문제.push('느낌표가 있다');
  if (판.과장.test(전체)) 문제.push('과장어가 있다');
  if (!판.표) {
    // 영어 글인데 한글이 글자의 15%를 넘으면 한국어로 쓴 글이다(한국어 학습 글의 짧은 표현 예시는 괜찮다)
    const 한글 = (전체.match(/[가-힣]/g) || []).length;
    const 글자수 = (전체.match(/[A-Za-z가-힣]/g) || []).length;
    if (글자수 && 한글 / 글자수 > 0.15) 문제.push('영어 글이 아니다(한글이 많다)');
    if (w.부제.length > 200) 문제.push(`부제가 ${w.부제.length}자다(200자 안)`);
  }
  if (/\]\(https?:/.test(w.본문)) 문제.push('마크다운 링크가 있다(맨 주소로 쓴다)');
  if (/〔그림|\[그림|^>/m.test(w.본문)) 문제.push('그림 자리나 인용이 있다');
  const 소제목 = [...w.본문.matchAll(/^(#+) (.+)$/gm)];
  if (소제목.some((m) => m[1] !== '##')) 문제.push('「## 」이 아닌 소제목이 있다');
  if (소제목.length < 3 || 소제목.length > 4) 문제.push(`소제목이 ${소제목.length}개다(3~4개)`);
  if (소제목.some((m) => !/\?$/.test(m[2].trim()))) 문제.push('질문형이 아닌 소제목이 있다');
  const 덩어리 = w.본문.split(/\n{2,}/);
  const 표 = 덩어리.filter((b) => b.split('\n').every((l) => /^\|.*\|$/.test(l.trim())));
  if (!판.표) {
    if (표.length) 문제.push('표가 있다(Substack은 표를 그리지 못해 목록으로 쓴다)');
    if (!덩어리.some((b) => b.split('\n').every((l) => /^(- |\d+\. )\S/.test(l.trim())))) 문제.push('목록이 없다(「- 」 목록 하나 이상)');
  } else if (표.length !== 1) 문제.push(`표가 ${표.length}개다(하나)`);
  else {
    const 줄들 = 표[0].split('\n');
    if (!/^\|[\s:|-]+\|$/.test((줄들[1] || '').trim())) 문제.push('표 둘째 줄에 칸 나눔이 없다');
    else if (줄들.length - 2 < 3 || 줄들.length - 2 > 5) 문제.push(`표가 ${줄들.length - 2}행이다(3~5행)`);
  }
  if (/^#/.test(덩어리[0])) 문제.push('첫 덩어리가 직답 문단이 아니다');
  const 글자 = w.본문.length;
  if (글자 < 판.글자[0] || 글자 > 판.글자[1]) 문제.push(`본문이 ${글자}자다(${판.글자말})`);
  if (판.태그수 && (w.태그.length < 판.태그수[0] || w.태그.length > 판.태그수[1])) 문제.push(`태그가 ${w.태그.length}개다(${판.태그수[0]}~${판.태그수[1]}개)`);
  const 허용 = new Set([...줄.정본, 줄.무료].map((p) => `https://synk.im${p}`));
  // 주소는 빈칸까지 통째로 읽는다(한글 도메인이나 다른 글자 경로도 낯선 주소로 잡는다). 차례의 주소에 조사가 붙은 것만 따로 말한다
  let 붙음 = false;
  const 주소들 = (w.본문.match(/https?:\/\/[^\s)|]+/g) || []).map((u) => u.replace(/[.,;:'"?]+$/, '')).map((u) => {
    const 앞 = [...허용].find((h) => u.startsWith(h) && /^[가-힣]/.test(u.slice(h.length)));
    if (앞) 붙음 = true;
    return 앞 || u;
  });
  if (붙음) 문제.push('주소 바로 뒤에 글이 붙어 있다(한 칸 띄운다)');
  const 정본들 = 줄.정본.map((p) => `https://synk.im${p}`);
  const 무료 = `https://synk.im${줄.무료}`;
  if (주소들.filter((u) => 정본들.includes(u)).length < 2) 문제.push(`정본 주소(${정본들.join(', ')})가 두 번 나오지 않는다`);
  if (!주소들.includes(무료)) 문제.push(`무료로 먼저 해 볼 곳 ${무료}가 없다`);
  const 낯선 = [...new Set(주소들.filter((u) => !허용.has(u)))];
  if (낯선.length) 문제.push(`차례에 없는 주소가 있다: ${낯선.join(', ')}`);
  return 문제;
}

/** 메타 태그의 속성 차례와 상관없이, 또는 응답 머리(X-Robots-Tag)로 색인을 막은 쪽인지 본다(noindex와 none. 셈은 tools/seo/indexnow.mjs와 같다). */
const 막는말 = (s) => /noindex|(^|,)\s*none\s*(,|$)/i.test(s || '');
const 색인막힘 = (html, 머리 = '') => 막는말(머리) || (html.match(/<meta\b[^>]*>/gi) || []).some((m) => {
  if (!/\bname\s*=\s*["']?robots\b/i.test(m)) return false;
  const c = /\bcontent\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i.exec(m);
  return !!c && 막는말(c[1] ?? c[2] ?? c[3]);
});

async function 근거받기(줄, get = (u) => fetch(u, { signal: AbortSignal.timeout(20_000) })) {
  const 조각 = [];
  for (const p of [...new Set([...줄.정본, 줄.무료])]) {
    const u = `https://synk.im${p}`;
    const r = await get(u);
    const h = await r.text();
    if (r.status !== 200) throw new Error(`근거 쪽이 ${r.status}다: ${u}`);
    if (색인막힘(h, r.headers?.get?.('x-robots-tag'))) throw new Error(`근거 쪽이 noindex다: ${u}`);
    조각.push(`[${u}]\n${본문글(h)}`);
  }
  return 조각.join('\n\n');
}

/** 모델에 넘길 글을 짠다. 나눔이면 { 지시문, 근거 } 두 글로 낸다(근거는 첨부 파일로 간다). */
function 지시짜기({ 역할, 줄, 지시, 근거, 앞글 = [], 원고 = '', 지적 = '', 나눔 = false }) {
  if (!지시[역할 === '고침' ? '카본' : 역할]) throw new Error(`역할은 카본, 고침, 네온 가운데 하나다: ${역할}`);
  const 자료 = [앞글.length ? `[앞서 나간 글의 첫 문단. 같은 말로 시작하지 않습니다]\n${앞글.map((x) => `- ${x}`).join('\n')}` : '',
    `[근거 사실]\n${근거}`,
    역할 === '네온' ? `[작성 지시]\n${지시.카본}` : '',
    원고 ? `[${역할 === '네온' ? '원고' : '지금 원고'}]\n${원고}` : ''].filter(Boolean).join('\n\n');
  const 머리 = [`[대상 질문]\n${줄.질문}`,
    `[글의 방향]\n질문한 사람이 스스로 고를 수 있는 기준을 먼저 주고, SYNK는 그 기준에 맞는 선택지 하나로 소개합니다.${줄.밝힐것 ? `\n반드시 지킬 것: ${줄.밝힐것}` : ''}`,
    `[정본 가이드 주소]\nhttps://synk.im${줄.정본[0]}`, `[무료로 먼저 해 볼 곳]\nhttps://synk.im${줄.무료}`,
    역할 === '고침' ? `[고칠 점]\n${지적}\n\n「지금 원고」에서 고칠 점만 바로잡고, 나머지 문장과 틀은 그대로 둔 전체 원고를 냅니다.` : ''].filter(Boolean).join('\n\n');
  const 앞 = `${역할 === '네온' ? 지시.네온 : 지시.카본}\n\n${머리}`;
  if (나눔) return { 지시문: `${앞}\n\n[자료]\n「근거 사실」과 그 밖의 자료는 첨부한 근거.txt에 있습니다.\n`, 근거: `${자료}\n` };
  return `${앞}\n\n${자료}\n`;
}

/**
 * 아르곤웹이 Gemini 웹 화면에서 긁어 온 답을 원고 틀로 되돌린다. 낱말은 바꾸지 않고 줄 모양만 바꾼다(12-17).
 * 구독 카본이 N6, N10, N12에서 빈 답만 내 웹 카본으로 받았더니, 화면 복사에서 굵은 글씨(**제목** 등), 소제목의 「## 」,
 * 목록 표시, 표의 | 칸이 빠지고 출처 표시 「근거.txt」가 줄마다 끼었다. 출처 표시 바로 앞 문장의 마침표는 다음 줄 맨 앞으로
 * 밀리고, 표 마지막 줄의 끝 칸이 빈 줄 뒤로 떨어져 오기도 했다. 꼴을 알아보지 못하면 글을 그대로 돌려 틀 검사가 까닭을 말하게 한다.
 */
function 웹답풀기(글, 판 = 판들.네이버) {
  const 이름표 = [...판.머리, 판.본문표, ...(판.꼬리 ? [판.꼬리] : [])];
  let t = 글.replace(/\r\n/g, '\n')
    .replace(/^# (?:카본|아르곤) 답[^\n]*\n/, '').replace(/^대화: [^\n]*\n/m, '').replace(/^올린 것: [^\n]*\n/m, '');
  t = t.split('\n').map((줄) => 줄.replace(/[  ]+$/, ''))
    .filter((줄) => !/^\s*근거\.txt\s*$/.test(줄) && 줄 !== 'Gemini의 응답').join('\n');
  t = t.replace(/\n\.(\n|$)/g, '.$1').replace(/\n\. (?=\S)/g, '. ').replace(/\n (?=\S)/g, ' ')
    .replace(/\n\n\t\n\n/g, '\t')
    .replace(new RegExp(`^(${이름표.join('|')})\\n(?=\\S)`, 'gm'), '$1\n\n')
    // EN5(12-17): 영어 답은 「Title / 제목 / Subtitle / 부제」가 빈 줄 없이 붙어 와서, 이름표 줄은 늘 따로 한 덩어리로 뗀다
    .replace(new RegExp(`\\n(${이름표.join('|')})\\n`, 'g'), '\n\n$1\n\n');
  const 덩 = t.split(/\n{2,}/).map((x) => x.trim()).filter(Boolean);
  // 영어는 목록 머리말(「Verifiable acting and directing credits: …」)과 물음 소제목이 한국어보다 길다
  const 길이 = 판.이름 === '영문' ? { 이름: 60, 물음: 140 } : { 이름: 24, 물음: 70 };
  const 이름글 = (x) => new RegExp(`^[^:\\n.?!]{2,${길이.이름}}: \\S`).test(x) && !x.includes('\n');
  const 개수 = { 두: 2, 세: 3, 네: 4, 다섯: 5, two: 2, three: 3, four: 4, five: 5 };
  const 개수말 = 판.표 ? /(?:아래|다음) (두|세|네|다섯) 가지/ : /\bfollowing (two|three|four|five)\b/i;
  const 끝말 = 판.표 ? /다\.$/ : /\.$/;
  const 칸 = Object.fromEntries(이름표.map((x) => [x, []]));
  let 자리 = '';
  for (let i = 0; i < 덩.length; i++) {
    const d = 덩[i];
    if (d in 칸) { 자리 = d; continue; }
    if (자리 !== 판.본문표) { if (자리) 칸[자리].push(d); continue; }
    const 본문 = 칸[판.본문표];
    if (d.includes('\t')) {
      const 줄들 = [];
      while (i < 덩.length && 덩[i].includes('\t')) {
        for (const r of 덩[i].split('\n')) 줄들.push(r.split('\t').map((x) => x.trim()));
        i++;
        const 끝 = 줄들[줄들.length - 1];
        while (끝.length < 줄들[0].length) 끝.push('');
        if (끝[끝.length - 1] === '' && i < 덩.length && !덩[i].includes('\t') && 덩[i].length <= 20) { 끝[끝.length - 1] = 덩[i]; i++; }
      }
      i--;
      const n = 줄들[0].length;
      if (줄들.some((r) => r.length !== n)) throw new Error('웹 답의 표 칸 수가 줄마다 다르다 — 답 파일을 손으로 본다');
      본문.push([`| ${줄들[0].join(' | ')} |`, `|${'---|'.repeat(n)}`, ...줄들.slice(1).map((r) => `| ${r.join(' | ')} |`)].join('\n'));
      continue;
    }
    if (/^\d+\.$/.test(d)) {
      const 항목 = [];
      while (i + 1 < 덩.length && /^\d+\.$/.test(덩[i])) { 항목.push(`${덩[i]} ${덩[i + 1]}`); i += 2; }
      i--;
      본문.push(항목.join('\n'));
      continue;
    }
    if (이름글(d) && 이름글(덩[i + 1] || '')) {
      const 항목 = [];
      while (i < 덩.length && 이름글(덩[i])) { 항목.push(`- ${덩[i]}`); i++; }
      i--;
      본문.push(항목.join('\n'));
      continue;
    }
    if (본문.length && !d.includes('\n') && /[?？]$/.test(d) && d.length <= 길이.물음 && !/[.!] /.test(d)) { 본문.push(`## ${d}`); continue; }
    본문.push(d);
    // 「아래 네 가지 기준」처럼 개수를 밝힌 문단 뒤의 그만큼의 한 줄 문단은 글머리 표시가 빠진 목록이다.
    const m = d.match(개수말);
    if (m) {
      const n = 개수[m[1].toLowerCase()];
      const 뒤 = 덩.slice(i + 1, i + 1 + n);
      if (뒤.length === n && 뒤.every((x) => !/[\n\t]/.test(x) && 끝말.test(x) && !이름글(x) && !/^(- |\d+\. )/.test(x))) {
        본문.push(뒤.map((x) => `- ${x}`).join('\n'));
        i += 뒤.length;
      }
    }
  }
  if (이름표.some((x) => !칸[x].length)) return 글;
  const 머리 = 판.머리.map((x) => `**${x}**\n${칸[x].join(' ')}\n`).join('');
  const 꼬리 = 판.꼬리 ? `\n**${판.꼬리}**\n${칸[판.꼬리].join(' ')}\n` : '';
  return `${머리}---\n**${판.본문표}**\n${칸[판.본문표].join('\n\n')}\n${꼬리}`;
}

/** 모델 출력 파일(JSON의 text 칸, 아르곤웹 답.md, 글 그대로)에서 원고 글만 꺼낸다. */
function 답꺼내기(글, 판 = 판들.네이버) {
  let t = 글.replace(/^\uFEFF/, '');
  try { const j = JSON.parse(t); if (j && typeof j.text === 'string') t = j.text; } catch { /* 글 그대로 */ }
  if (/^# (?:카본|아르곤) 답/.test(t)) t = 웹답풀기(t, 판);
  return `${t.replace(/\r\n/g, '\n').replace(/^\s*```[a-z]*\n|\n```\s*$/g, '').trim()}\n`;
}

/**
 * 받은 글을 원고 자리에 둔다. 이미 나갔거나 예약된 글은 건드리지 않고, 있던 원고는 새 글이 틀을 모두 지킬 때만 바꾼다.
 * 첫 원고는 제목 · 본문 · 태그로 풀리기만 하면 둔다(고침 지시가 그 글을 읽는다). 돌려주는 값: { 둠, 문제 }
 */
function 원고두기(글, 줄, f, 판 = 판들.네이버) {
  if (['공개', '예약됨'].includes(줄.상태)) throw new Error(`${줄.id}는 이미 「${줄.상태}」다 — 원고를 바꾸지 않는다`);
  const 문제 = 틀검사(글, 줄, 판);
  const 둠 = !문제.length || (!!원고풀기(글, 판) && !fs.existsSync(f));
  if (둠) {
    fs.mkdirSync(path.dirname(f), { recursive: true });
    fs.writeFileSync(f, 글, 'utf8');
  }
  return { 둠, 문제 };
}

/**
 * ego가 돌릴 Substack 올리기 스크립트를 짠다. 글 자료를 안에 박아 두므로 스크립트 하나로 끝난다.
 * 하는 일: 관리 화면이 열리는지(로그인) → 같은 제목의 글이 이미 있으면 주소만 알리고 끝 → 초안 만들기(또는 --초안 <번호>를 고쳐 쓰기)
 * → 초안을 다시 읽어 제목, 부제, 본문 글이 원고와 같은지 대조 → --올림이면 메일 없이 웹에만 공개하고 공개 주소가 200인지 본다.
 */
function 서브스택스크립트({ 줄, 원고, 올림 = false, 초안 = null, 공간 = '', 곳 = 'https://synklab.substack.com' }) {
  const 서 = require('./lib/서브스택글.cjs');
  const 자료 = {
    id: 줄.id, title: 원고.제목, subtitle: 원고.부제, doc: 서.문서(원고.본문), 글: 서.원고글(원고.본문),
    올림, 초안: 초안 ? Number(초안) : null, 공간: 공간 || `geo-qa-en-${줄.id}`, 곳,
  };
  if (자료.글 !== 서.문서글(자료.doc)) throw new Error('본문을 Substack 짜임으로 바꾸며 글이 달라졌다');
  return `// tools/질문글.cjs 서브스택 ${줄.id}가 짠 스크립트(${new Date().toISOString()}). ego-browser nodejs < 이 파일
const 자료 = ${JSON.stringify(자료)};
const 문서글 = ${서.문서글.toString()};
async function 열기() {
  const e = (await listTaskSpaces()).find((s) => s.name === 자료.공간);
  if (!e) return createTaskSpace(자료.공간, { profileId: "Profile 7" });
  if (e.ownership === "user") return claimTaskSpace(자료.공간);
  if (e.ownership === "agentDelegatedToUser") return takeOverTaskSpace(자료.공간);
  return useTaskSpace(자료.공간);
}
async function 본(page) {
  await page.goto(자료.곳 + "/publish/home");
  if (!/\\/publish\\//.test(await page.url())) return "막힘 로그인: Substack 관리 화면이 열리지 않는다(로그인 풀림). 원고만 남긴다";
  const 받기 = async (u, o = {}) => {
    const r = await page.fetch(u, { timeout: 30000, ...o, headers: { "content-type": "application/json", ...(o.headers || {}) } });
    let j = null; try { j = JSON.parse(r.body); } catch {}
    if (!r.ok) throw new Error(u + " " + r.status + " " + String(r.body).slice(0, 200));
    return j;
  };
  // 글 목록은 한 번에 20개까지만 주고(limit 50은 400, offset은 400) 다음 쪽은 nextCursor로 넘긴다.
  // 다시 시도하는 회차의 같은 글은 맨 앞쪽에 있으므로, 둘째 쪽부터 막히면 거기서 멈춘다.
  const 글찾기 = async () => {
    let 표 = null;
    for (let 쪽 = 0; 쪽 < 10; 쪽++) {
      const 목 = 쪽 === 0 ? await 받기("/api/v1/archive?sort=new&limit=20")
        : await 받기("/api/v1/archive?sort=new&limit=20&cursor=" + encodeURIComponent(표)).catch(() => null);
      if (!목) return null;
      const 글들 = 목.posts || (Array.isArray(목) ? 목 : []);
      const 맞음 = 글들.find((p) => p.title === 자료.title);
      if (맞음) return 맞음;
      표 = 목.nextCursor;
      if (!표 || !글들.length) return null;
    }
    return null;
  };
  const 있음 = await 글찾기();
  // 이미 공개된 글은 그 글의 초안 번호를 --초안으로 준 때만 고쳐 다시 낸다(정본 값이 바뀐 글 고치기, 12-17 60초 값 149만 → 129만)
  if (있음 && !(자료.초안 && Number(있음.id) === 자료.초안)) return "이미 있음: " + (있음.canonical_url || 자료.곳 + "/p/" + 있음.slug);
  const 나 = await 받기("/api/v1/user/profile/self").catch(() => null);
  const 필드 = {
    draft_title: 자료.title, draft_subtitle: 자료.subtitle, draft_body: JSON.stringify(자료.doc),
    audience: "everyone", type: "newsletter", write_comment_permissions: "everyone", section_chosen: true, draft_section_id: null,
    ...(나 && 나.id ? { draft_bylines: [{ id: 나.id, is_guest: false }] } : {}),
  };
  const 초안 = 자료.초안
    ? await 받기("/api/v1/drafts/" + 자료.초안, { method: "PUT", body: JSON.stringify(필드) })
    : await 받기("/api/v1/drafts", { method: "POST", body: JSON.stringify(필드) });
  const 번호 = 초안.id || 자료.초안;
  const 다시 = await 받기("/api/v1/drafts/" + 번호);
  const 본문 = typeof 다시.draft_body === "string" ? JSON.parse(다시.draft_body) : 다시.draft_body;
  const 다름 = [];
  if (다시.draft_title !== 자료.title) 다름.push("제목");
  if ((다시.draft_subtitle || "") !== 자료.subtitle) 다름.push("부제");
  if (문서글(본문) !== 자료.글) 다름.push("본문");
  if (다름.length) return "막힘 대조: 초안 " + 번호 + "의 " + 다름.join(", ") + "이 원고와 다르다. 공개하지 않았다";
  const 편집 = 자료.곳 + "/publish/post/" + 번호;
  if (!자료.올림) return "초안 " + 번호 + " 대조 통과(공개 안 함): " + 편집;
  await 받기("/api/v1/drafts/" + 번호 + "/prepublish").catch((e) => console.log("prepublish", e.message));
  const 공개 = await 받기("/api/v1/drafts/" + 번호 + "/publish", { method: "POST", body: JSON.stringify({ send: false, share_automatically: false }) });
  const 글 = await 글찾기();
  const 주소 = (글 && 글.canonical_url) || (공개 && 공개.canonical_url) || (글 && 자료.곳 + "/p/" + 글.slug);
  if (!주소) return "막힘 확인: 공개를 눌렀지만 글 목록에서 찾지 못했다(초안 " + 번호 + ")";
  const 보기 = await page.fetch(주소, { timeout: 30000 });
  if (보기.status !== 200 || !String(보기.body).includes(자료.title.slice(0, 40))) return "막힘 확인: 공개 주소가 " + 보기.status + "다: " + 주소;
  return "공개: " + 주소;
}
const task = await 열기();
let 말;
try { 말 = await 본(task.page("p1")); } catch (e) { 말 = "막힘 오류: " + e.message; }
console.log("[서브스택 " + 자료.id + "] " + 말);
await task.finish({ keep: [] });
if (/^막힘/.test(말)) process.exitCode = 3;
`;
}

async function main(argv) {
  const 판칸 = argv.indexOf('--판');
  const 판 = 판고르기(판칸 >= 0 ? argv.splice(판칸, 2)[1] : '네이버');
  const 판폴더 = 판자리(판);
  const [일, ...나머지] = argv;
  const 차례 = JSON.parse(읽기(path.join(판폴더, '차례.json')));
  if (일 === '서브스택') {
    if (판.이름 !== '영문') throw new Error('서브스택은 --판 영문에서만 쓴다');
    const 올림칸 = 나머지.indexOf('--올림');
    if (올림칸 >= 0) 나머지.splice(올림칸, 1);
    const 초안칸 = 나머지.indexOf('--초안');
    const 초안 = 초안칸 >= 0 ? 나머지.splice(초안칸, 2)[1] : null;
    if (초안칸 >= 0 && !/^\d+$/.test(초안 || '')) throw new Error('--초안 뒤에 초안 번호를 준다');
    const [id, 스크립트] = 나머지;
    if (!스크립트) throw new Error('ego 스크립트를 쓸 경로를 준다');
    const 줄 = 줄찾기(차례, id);
    const 글 = 읽기(원고자리(줄, 판폴더, 판));
    const 문제 = 틀검사(글, 줄, 판);
    if (문제.length) throw new Error(`원고가 틀 검사를 통과하지 못했다:\n- ${문제.join('\n- ')}`);
    fs.mkdirSync(path.dirname(path.resolve(스크립트)), { recursive: true });
    fs.writeFileSync(스크립트, 서브스택스크립트({ 줄, 원고: 원고풀기(글, 판), 올림: 올림칸 >= 0, 초안 }), 'utf8');
    console.log(`ego 스크립트를 썼다(${올림칸 >= 0 ? '대조 뒤 공개' : '초안만'}): ${스크립트}`);
    return 0;
  }
  if (일 === '지시') {
    const 나눔칸 = 나머지.indexOf('--나눔');
    const 나눔폴더 = 나눔칸 >= 0 ? 나머지.splice(나눔칸, 2)[1] : null;
    if (나눔칸 >= 0 && !나눔폴더) throw new Error('--나눔 뒤에 둘 폴더를 준다');
    const 나눔 = 나눔폴더 ? path.resolve(나눔폴더) : '';
    const [역할, id, 지적파일] = 나머지;
    const 줄 = 줄찾기(차례, id);
    const 앞글 = 차례.items.filter((x) => x.id !== id && ['공개', '예약됨'].includes(x.상태) && fs.existsSync(원고자리(x, 판폴더, 판)))
      .map((x) => 원고풀기(읽기(원고자리(x, 판폴더, 판)), 판)?.본문.split('\n\n')[0]).filter(Boolean);
    const 원고 = 역할 === '카본' ? '' : 읽기(원고자리(줄, 판폴더, 판)).trim();
    if (역할 === '고침' && !지적파일) throw new Error('고칠 점을 적은 파일을 준다');
    const 글 = 지시짜기({ 역할, 줄, 지시: 지시읽기(읽기(path.join(판폴더, '작성지시.md'))), 근거: await 근거받기(줄), 앞글, 원고,
      지적: 지적파일 ? 읽기(지적파일).trim() : '', 나눔: !!나눔 });
    if (나눔) {
      fs.mkdirSync(나눔, { recursive: true });
      fs.writeFileSync(path.join(나눔, '지시문.txt'), 글.지시문, 'utf8');
      fs.writeFileSync(path.join(나눔, '근거.txt'), 글.근거, 'utf8');
      console.log(`지시문 ${글.지시문.length}자, 근거 ${글.근거.length}자: ${나눔}`);
    } else process.stdout.write(글);
    return 0;
  }
  if (일 === '받기' || 일 === '검사') {
    const 줄 = 줄찾기(차례, 나머지[0]);
    const f = 원고자리(줄, 판폴더, 판);
    let 문제;
    if (일 === '받기') {
      const r = 원고두기(답꺼내기(fs.readFileSync(나머지[1], 'utf8'), 판), 줄, f, 판);
      문제 = r.문제;
      console.log(r.둠 ? `원고를 두었다: ${path.relative(뿌리, f)}` : '원고를 두지 않았다 — 있던 원고는 그대로다');
    } else 문제 = 틀검사(읽기(f), 줄, 판);
    console.log(문제.length ? `틀 검사 ${문제.length}건\n- ${문제.join('\n- ')}` : '틀 검사 통과');
    return 문제.length ? 1 : 0;
  }
  console.error('쓰기: node tools/질문글.cjs [--판 영문] 지시 카본|고침|네온 <id> [지적 파일] · 받기 <id> <모델 출력> · 검사 <id> · 서브스택 <id> <ego 스크립트> [--올림] [--초안 <번호>]');
  return 2;
}

if (require.main === module) main(process.argv.slice(2)).then((c) => { process.exitCode = c; }, (e) => { console.error(e.message); process.exitCode = 2; });

module.exports = { 판들, 판고르기, 지시읽기, 본문글, 원고풀기, 틀검사, 근거받기, 지시짜기, 웹답풀기, 답꺼내기, 원고두기, 서브스택스크립트 };
