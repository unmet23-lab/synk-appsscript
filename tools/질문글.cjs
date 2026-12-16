#!/usr/bin/env node
'use strict';
/* 질문글 — 네이버 질문형 글 주간 회차(synk-geo-qa-weekly)가 쓰는 작은 도구(2026-12-16).
 * 차례와 절차의 정본은 docs/마케팅/GEO_질문답변_20261214/주간회차.md다. 이 도구는 지시문을 짜고 원고 틀을 검사할 뿐, 글을 쓰거나 게시하지 않는다.
 *
 *   node tools/질문글.cjs 지시 카본 <id>             작성 지시 + 대상 질문 + synk.im에서 새로 받은 근거를 표준 출력으로
 *   node tools/질문글.cjs 지시 고침 <id> <지적 파일>   위 글에 지금 원고와 고칠 점을 더한다
 *   node tools/질문글.cjs 지시 네온 <id>             검수 지시 + 근거 + 작성 지시 + 지금 원고
 *     지시에 --나눔 <폴더>를 붙이면 지시문.txt와 근거.txt로 나눠 둔다(agy가 막혀 웹 카본으로 보낼 때. 웹은 지시문 글자 수가 짧아야 한다)
 *   node tools/질문글.cjs 받기 <id> <모델 출력 파일>   모델 답(JSON의 text, 아르곤웹 답.md, 글)을 원고.md로 두고 틀을 검사한다
 *   node tools/질문글.cjs 검사 <id>                 원고 틀만 검사한다(문제가 있으면 종료 1)
 *
 * 지시 원문은 작성지시.md의 ```text 두 덩어리다. 12-16 첫 시험에서 줄끝(CRLF) 때문에 지시가 빠진 채 모델에 넘어가 틀을 벗어난 글이 왔다.
 * 그래서 줄끝을 먼저 맞추고, 지시가 비었으면 멈춘다.
 */
const fs = require('node:fs');
const path = require('node:path');

const 뿌리 = path.join(__dirname, '..');
const 자리 = path.join(뿌리, 'docs', '마케팅', 'GEO_질문답변_20261214');
const 읽기 = (f) => fs.readFileSync(f, 'utf8').replace(/^\uFEFF/, '').replace(/\r\n/g, '\n');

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
const 원고자리 = (줄, 바탕 = 자리) => path.join(바탕, 줄.폴더, '게시', 'blog', '원고.md');

function 원고풀기(글) {
  const t = 글.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n');
  const m = t.match(/^\s*\*\*제목\*\*\n([^\n]*\S[^\n]*)\n---\n\*\*본문\*\*\n([\s\S]+?)\n\*\*태그\*\*\n([^\n]+)\s*$/);
  return m ? { 제목: m[1].trim(), 본문: m[2].trim(), 태그: m[3].split(',').map((x) => x.trim()).filter(Boolean) } : null;
}

/** 원고가 작성 지시의 틀을 지키는지 기계로 볼 수 있는 것만 본다. 문제 글의 배열(비면 통과). */
function 틀검사(글, 줄) {
  const w = 원고풀기(글);
  if (!w) return ['틀이 다르다(**제목** / --- / **본문** / **태그** 차례)'];
  const 문제 = [];
  const 전체 = `${w.제목}\n${w.본문}\n${w.태그.join(',')}`;
  if (/[·—–]/.test(전체)) 문제.push('가운뎃점이나 줄표가 있다');
  if (/[!！]/.test(전체)) 문제.push('느낌표가 있다');
  if (/혁신|압도적|완벽|단 하나의|게임 체인저/.test(전체)) 문제.push('과장어가 있다');
  if (/\]\(https?:/.test(w.본문)) 문제.push('마크다운 링크가 있다(맨 주소로 쓴다)');
  if (/〔그림|\[그림|^>/m.test(w.본문)) 문제.push('그림 자리나 인용이 있다');
  const 소제목 = [...w.본문.matchAll(/^(#+) (.+)$/gm)];
  if (소제목.some((m) => m[1] !== '##')) 문제.push('「## 」이 아닌 소제목이 있다');
  if (소제목.length < 3 || 소제목.length > 4) 문제.push(`소제목이 ${소제목.length}개다(3~4개)`);
  if (소제목.some((m) => !/\?$/.test(m[2].trim()))) 문제.push('질문형이 아닌 소제목이 있다');
  const 덩어리 = w.본문.split(/\n{2,}/);
  const 표 = 덩어리.filter((b) => b.split('\n').every((l) => /^\|.*\|$/.test(l.trim())));
  if (표.length !== 1) 문제.push(`표가 ${표.length}개다(하나)`);
  else {
    const 줄들 = 표[0].split('\n');
    if (!/^\|[\s:|-]+\|$/.test((줄들[1] || '').trim())) 문제.push('표 둘째 줄에 칸 나눔이 없다');
    else if (줄들.length - 2 < 3 || 줄들.length - 2 > 5) 문제.push(`표가 ${줄들.length - 2}행이다(3~5행)`);
  }
  if (/^#/.test(덩어리[0])) 문제.push('첫 덩어리가 직답 문단이 아니다');
  const 글자 = w.본문.length;
  if (글자 < 1400 || 글자 > 2400) 문제.push(`본문이 ${글자}자다(1,500~2,200자)`);
  if (w.태그.length < 5 || w.태그.length > 8) 문제.push(`태그가 ${w.태그.length}개다(5~8개)`);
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
function 웹답풀기(글) {
  let t = 글.replace(/\r\n/g, '\n')
    .replace(/^# 아르곤 답[^\n]*\n/, '').replace(/^대화: [^\n]*\n/m, '').replace(/^올린 것: [^\n]*\n/m, '');
  t = t.split('\n').map((줄) => 줄.replace(/[  ]+$/, ''))
    .filter((줄) => !/^\s*근거\.txt\s*$/.test(줄) && 줄 !== 'Gemini의 응답').join('\n');
  t = t.replace(/\n\.(\n|$)/g, '.$1').replace(/\n\. (?=\S)/g, '. ').replace(/\n (?=\S)/g, ' ')
    .replace(/\n\n\t\n\n/g, '\t')
    .replace(/^(제목|본문|태그)\n(?=\S)/gm, '$1\n\n');
  const 덩 = t.split(/\n{2,}/).map((x) => x.trim()).filter(Boolean);
  const 이름글 = (x) => /^[^:\n]{2,24}: \S/.test(x) && !x.includes('\n');
  const 개수 = { 두: 2, 세: 3, 네: 4, 다섯: 5 };
  const 칸 = { 제목: [], 본문: [], 태그: [] };
  let 자리 = '';
  for (let i = 0; i < 덩.length; i++) {
    const d = 덩[i];
    if (d in 칸) { 자리 = d; continue; }
    if (자리 !== '본문') { if (자리) 칸[자리].push(d); continue; }
    const 본문 = 칸.본문;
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
    if (본문.length && !d.includes('\n') && /[?？]$/.test(d) && d.length <= 70) { 본문.push(`## ${d}`); continue; }
    본문.push(d);
    // 「아래 네 가지 기준」처럼 개수를 밝힌 문단 뒤의 그만큼의 한 줄 문단은 글머리 표시가 빠진 목록이다.
    const m = d.match(/(?:아래|다음) (두|세|네|다섯) 가지/);
    if (m) {
      const 뒤 = 덩.slice(i + 1, i + 1 + 개수[m[1]]);
      if (뒤.length === 개수[m[1]] && 뒤.every((x) => !/[\n\t]/.test(x) && /다\.$/.test(x) && !이름글(x) && !/^(- |\d+\. )/.test(x))) {
        본문.push(뒤.map((x) => `- ${x}`).join('\n'));
        i += 뒤.length;
      }
    }
  }
  if (!칸.제목.length || !칸.본문.length || !칸.태그.length) return 글;
  return `**제목**\n${칸.제목.join(' ')}\n---\n**본문**\n${칸.본문.join('\n\n')}\n\n**태그**\n${칸.태그.join(' ')}\n`;
}

/** 모델 출력 파일(JSON의 text 칸, 아르곤웹 답.md, 글 그대로)에서 원고 글만 꺼낸다. */
function 답꺼내기(글) {
  let t = 글.replace(/^\uFEFF/, '');
  try { const j = JSON.parse(t); if (j && typeof j.text === 'string') t = j.text; } catch { /* 글 그대로 */ }
  if (/^# 아르곤 답/.test(t)) t = 웹답풀기(t);
  return `${t.replace(/\r\n/g, '\n').replace(/^\s*```[a-z]*\n|\n```\s*$/g, '').trim()}\n`;
}

/**
 * 받은 글을 원고 자리에 둔다. 이미 나갔거나 예약된 글은 건드리지 않고, 있던 원고는 새 글이 틀을 모두 지킬 때만 바꾼다.
 * 첫 원고는 제목 · 본문 · 태그로 풀리기만 하면 둔다(고침 지시가 그 글을 읽는다). 돌려주는 값: { 둠, 문제 }
 */
function 원고두기(글, 줄, f) {
  if (['공개', '예약됨'].includes(줄.상태)) throw new Error(`${줄.id}는 이미 「${줄.상태}」다 — 원고를 바꾸지 않는다`);
  const 문제 = 틀검사(글, 줄);
  const 둠 = !문제.length || (!!원고풀기(글) && !fs.existsSync(f));
  if (둠) {
    fs.mkdirSync(path.dirname(f), { recursive: true });
    fs.writeFileSync(f, 글, 'utf8');
  }
  return { 둠, 문제 };
}

async function main(argv) {
  const [일, ...나머지] = argv;
  const 차례 = JSON.parse(읽기(path.join(자리, '차례.json')));
  if (일 === '지시') {
    const 나눔칸 = 나머지.indexOf('--나눔');
    const 나눔폴더 = 나눔칸 >= 0 ? 나머지.splice(나눔칸, 2)[1] : null;
    if (나눔칸 >= 0 && !나눔폴더) throw new Error('--나눔 뒤에 둘 폴더를 준다');
    const 나눔 = 나눔폴더 ? path.resolve(나눔폴더) : '';
    const [역할, id, 지적파일] = 나머지;
    const 줄 = 줄찾기(차례, id);
    const 앞글 = 차례.items.filter((x) => x.id !== id && ['공개', '예약됨'].includes(x.상태) && fs.existsSync(원고자리(x)))
      .map((x) => 원고풀기(읽기(원고자리(x)))?.본문.split('\n\n')[0]).filter(Boolean);
    const 원고 = 역할 === '카본' ? '' : 읽기(원고자리(줄)).trim();
    if (역할 === '고침' && !지적파일) throw new Error('고칠 점을 적은 파일을 준다');
    const 글 = 지시짜기({ 역할, 줄, 지시: 지시읽기(읽기(path.join(자리, '작성지시.md'))), 근거: await 근거받기(줄), 앞글, 원고,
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
    const f = 원고자리(줄);
    let 문제;
    if (일 === '받기') {
      const r = 원고두기(답꺼내기(fs.readFileSync(나머지[1], 'utf8')), 줄, f);
      문제 = r.문제;
      console.log(r.둠 ? `원고를 두었다: ${path.relative(뿌리, f)}` : '원고를 두지 않았다 — 있던 원고는 그대로다');
    } else 문제 = 틀검사(읽기(f), 줄);
    console.log(문제.length ? `틀 검사 ${문제.length}건\n- ${문제.join('\n- ')}` : '틀 검사 통과');
    return 문제.length ? 1 : 0;
  }
  console.error('쓰기: node tools/질문글.cjs 지시 카본|고침|네온 <id> [지적 파일] · 받기 <id> <모델 출력> · 검사 <id>');
  return 2;
}

if (require.main === module) main(process.argv.slice(2)).then((c) => { process.exitCode = c; }, (e) => { console.error(e.message); process.exitCode = 2; });

module.exports = { 지시읽기, 본문글, 원고풀기, 틀검사, 근거받기, 지시짜기, 웹답풀기, 답꺼내기, 원고두기 };
