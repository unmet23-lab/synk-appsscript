#!/usr/bin/env node
'use strict';
/**
 * 슬롭 점검표 색인 짓기(2026-12-07).
 *
 * 왜: 광고영상_슬롭점검표.md는 66줄 · 6만 자가 넘어 단계마다 통째로 읽히지 않는다. 원문은 그대로 두고(무압축 보존),
 *   번호마다 자리 · 단계 · 담당(기계 · 검수자 · 사람) · 핵심 한 줄만 뽑은 가벼운 색인을 만든다. AI 호출 없이 낱말로만 가른다.
 *   tools/영상기준.js --단계 편집|마감이 이 색인으로 「기계가 아직 못 잡는 줄」을 먼저 띄운다.
 *
 * 쓰는 법:
 *   node tools/슬롭색인짓기.js            색인을 지어 요약만 보인다(파일은 안 쓴다)
 *   node tools/슬롭색인짓기.js --쓰기     docs/마케팅/제작양식/슬롭점검_색인.json에 쓴다
 *   node tools/슬롭색인짓기.js --점검     원문 표와 색인 JSON의 번호 모음 · 원문 지문(sourceSha256) · 항목 내용이 같은지 본다(다르면 끝 코드 1)
 *
 * 담당(owner) — 「machine」의 정본 근거는 흠갈래.json 줄의 「올린검사」에 등록된 번호다(12-07 페이블 교차 검수 P1). 흠갈래를 함께 주면
 *   그 등록만으로 가르고 낱말로는 machine을 주지 않는다. 「범위: 일부」 검사는 그 줄의 한 갈래만 잡으므로 machine의
 *   근거가 아니고, 범위가 없거나 「전체」인 검사가 하나라도 있어야 machine이다(12-07 GPT 교차 검수 GE1 — 2번 「끝의 힘」이 편집 · 마감
 *   목록에서 빠졌다). 흠갈래.json이 있는데 JSON이 깨졌으면 낱말 가르기로 내려가지 않고 --쓰기 · --점검 모두 멈춘다(GE12). 흠갈래 없이 표만 가를 때만 실제 자동 검사기 이름(올리기전검사 · 컷연속성검사 ·
 *   최종본검사 · 규칙 번호 T31 따위)이 적힌 줄을 machine으로 본다. 「tools/시드림그림.py」 · 「드리미나내기」 · 「눈으로 검사」처럼
 *   만드는 도구 이름이나 사람 눈 검사는 machine이 아니다.
 * sourceSha256 — 점검표 원문과 흠갈래 원문(줄끝 · BOM 정규화)의 SHA-256. 번호가 같아도 내용 · 담당 근거가 바뀌면 --점검과
 *   tools/영상기준.js가 낡은 색인으로 알아챈다.
 *   node tools/슬롭색인짓기.js --json     지은 색인을 JSON으로 보인다
 */
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { parseArgs } = require('node:util');

const 원문자리 = 'docs/마케팅/제작양식/광고영상_슬롭점검표.md';
const 색인자리 = 'docs/마케팅/제작양식/슬롭점검_색인.json';
const 흠갈래자리 = 'docs/마케팅/제작양식/흠갈래.json';
const 단계목록 = ['기획', '콘티', '그림', '굽기', '편집', '마감'];
const 기본뿌리 = path.resolve(__dirname, '..');

// 단계 낱말 — 자리 칸은 그대로, 확인 칸은 첫 문장만 본다(긴 칸 전체를 보면 모든 줄이 모든 단계가 된다).
const 단계낱말 = {
  기획: /콘셉트|컨셉|기획|이야기|볼 이유|목적|원고|대본|개연성|타당성|강한 낱말|벤치마크|웃음|기승전결|구성/,
  콘티: /콘티|구도|앵글|컷 사이|컷마다|같은 구도|한 구도|도입|순서|이음|자리를 옮김|장면의|감정 순간|클로즈/,
  그림: /그림|얼굴|빛|색|정지컷|시작 그림|간판|라벨|사진|화소|차림|인쇄물|표지|모델|아이콘|글자 · CG 만듦새/,
  굽기: /영상|움직|굽|지시문|카메라|액체|물체|굳음|깜빡|유령|후진|사람이|입모양|떪/,
  편집: /편집|자막|전환|소리|곡|배경음|내레이션|목소리|효과음|길이|박|모션|글자 가림|마침표|끝 로고/,
  마감: /끝|마감|로고|브랜드|자막|글자|화면 글|최종|올리|SNS|제품/,
};
// 흠갈래 없이 표만 가를 때의 자동 검사기 이름. 「검사」 한 낱말이나 「tools/」 경로만으로는 machine이 아니다(시드림그림.py · 눈으로 검사 오분류).
const 기계낱말 = /(?<![A-Za-z0-9])T\d+(?![A-Za-z0-9])|올리기전검사|올리기 전 검사|컷연속성검사|최종본검사|화면글검사|음악층|입모양검사|자막검사|바탕잡음|오디오청취|모션색연속성|끝판검사|가림검사|받은뒤검사/;
const 사람낱말 = /유호님|고르심/;

const 정규화 = 글 => String(글).replace(/^\uFEFF/, '').replace(/\r\n/g, '\n');
const 링크빼기 = 글 => 글.replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/`/g, '').replace(/\*\*/g, '');
const 한칸 = 글 => 링크빼기(글).replace(/\s+/g, ' ').trim();
// 문장 끝(. ? !)까지. 「마다 」처럼 문장 안의 「다」에서 끊지 않는다.
const 첫문장 = 글 => (한칸(글).split(/(?<=[.?!])\s+(?=\S)/)[0] || '').trim();
const 자르기 = (글, n) => (글.length > n ? 글.slice(0, n - 1).trimEnd() + '…' : 글);
// 핵심 한 줄 — 고침 칸 첫 문장. 120자를 넘으면 첫 「 · 」 마디가 30자 넘을 때 그 마디로 줄이고, 아니면 잘라 「…」을 붙인다.
function 한줄요약(고침, 확인) {
  let 글 = 첫문장(고침) || 첫문장(확인);
  if (글.length > 120) { const 마디 = 글.split(' · ')[0]; if (마디.length >= 30) 글 = 마디; }
  return 자르기(글, 120);
}

// 점검표 원문의 「| 번호 | 자리 | 말씀 | 확인 | 고침 |」 줄을 읽는다. 다섯 칸이 아니면 멈춘다.
function 표읽기(글) {
  const 줄들 = [];
  for (const [i, 행] of 정규화(글).split('\n').entries()) {
    if (!/^\|\s*\d+\s*\|/.test(행)) continue;
    const 칸 = 행.trim().replace(/^\||\|$/g, '').split(/(?<!\\)\|/).map(x => x.trim());
    if (칸.length !== 5 || 칸.some(x => !x)) throw Error(`점검표 ${i + 1}행의 다섯 칸을 확인하세요.`);
    const [n, 자리, 말씀, 확인, 고침] = 칸;
    줄들.push({ 번호: Number(n), 자리, 말씀, 확인, 고침 });
  }
  if (!줄들.length) throw Error('슬롭 점검표에서 줄을 읽을 수 없습니다.');
  return 줄들;
}

function 단계가르기({ 자리, 확인 }) {
  const 볼글 = `${자리} ${첫문장(확인)}`;
  const 단계 = 단계목록.filter(s => 단계낱말[s].test(볼글));
  return 단계.length ? 단계 : ['편집', '마감'];
}

// 올린검사 — true(흠갈래에 등록) · false(흠갈래에 없음 — 낱말로 machine을 주지 않는다) · null(흠갈래 없이 표만 가름 — 검사기 이름으로 본다)
function 담당가르기({ 자리, 확인, 고침 }, 올린검사 = null) {
  const 글 = `${자리} ${확인} ${고침}`;
  if (올린검사 === true || (올린검사 === null && 기계낱말.test(글))) return 'machine';
  if (사람낱말.test(글)) return 'human';
  return 'reviewer';
}

// 온전한 검사 — 범위를 적지 않았거나 「전체」인 올린검사. 「일부」(그 밖의 부분 범위)는 줄 전체를 자동으로 막지 못한다(GE1).
const 온전한검사 = x => x != null && typeof x === 'object' && (x.범위 == null || ['', '전체'].includes(String(x.범위).trim()));

// 흠갈래.json에서 온전한 올린검사가 하나라도 있는 번호 모음(machine의 근거). 「범위: 일부」 검사만 있는 줄은 들지 않는다.
function 올린검사번호(흠갈래) {
  const 줄 = Array.isArray(흠갈래?.줄) ? 흠갈래.줄 : [];
  return new Set(줄.filter(x => Array.isArray(x?.올린검사) && x.올린검사.some(온전한검사)).map(x => x.번호));
}

// 흠갈래 원문 글 → 객체. 빈 글(파일 없음)은 null이고, 글이 있는데 JSON이 깨졌으면 멈춘다(조용히 낱말 가르기로 내려가지 않는다 — GE12).
function 흠갈래풀기(흠갈래글) {
  const 글 = 정규화(흠갈래글 ?? '');
  if (!글) return null;
  try { return JSON.parse(글); } catch (e) { throw Error(`흠갈래(${흠갈래자리})의 JSON이 깨졌습니다. 고친 뒤 다시 실행하세요. ${e.message}`); }
}

// 점검표 원문 + 흠갈래 원문 → SHA-256(줄끝 · BOM을 고른 뒤). 흠갈래가 없으면 빈 글로 잰다.
function 원문지문(점검표글, 흠갈래글 = '') {
  return crypto.createHash('sha256').update(정규화(점검표글 ?? '')).update('\n\u0000흠갈래\n').update(정규화(흠갈래글 ?? '')).digest('hex');
}

// 흠갈래는 객체로 주거나(흠갈래) 원문 글로 준다(흠갈래글). 글을 주면 지문에도 쓰고, 객체가 없을 때 그 글을 읽어 가른다.
function 색인짓기(글, { 흠갈래 = null, 흠갈래글 = '', 오늘 = new Date().toISOString().slice(0, 10) } = {}) {
  let 갈래 = 흠갈래;
  if (!갈래 && 흠갈래글) 갈래 = 흠갈래풀기(흠갈래글);
  const items = 줄색인(표읽기(글), 갈래);
  return { schema: 'synk-slop-index/v1', source: 원문자리, sourceSha256: 원문지문(글, 흠갈래글), generatedAt: 오늘, count: items.length, items };
}

// 읽은 줄({ 번호, 자리, 확인, 고침 }) → 색인 항목. tools/영상기준.js가 색인 파일이 없을 때 그 자리에서 쓴다.
// 흠갈래가 있으면(줄 배열) 올린검사 등록만이 machine의 근거이고, 없으면 검사기 이름 낱말로 가른다.
function 줄색인(줄들, 흠갈래 = null) {
  const 갈래있음 = Array.isArray(흠갈래?.줄);
  const 검사번호 = 올린검사번호(흠갈래);
  return 줄들.map(x => ({
    id: x.번호,
    place: 링크빼기(x.자리),
    stages: 단계가르기(x),
    owner: 담당가르기(x, 갈래있음 ? 검사번호.has(x.번호) : null),
    rule1line: 한줄요약(x.고침, x.확인),
    isScreenOnly: /^(화면|사진 속)/.test(x.자리) && !/영상/.test(x.자리),
  }));
}

function 흠갈래글읽기(뿌리) {
  try { return fs.readFileSync(path.join(뿌리, 흠갈래자리), 'utf8'); } catch { return ''; }
}

// 파일이 없으면 null, 있는데 깨졌으면 멈춘다(GE12).
function 흠갈래읽기(뿌리) {
  return 흠갈래풀기(흠갈래글읽기(뿌리));
}

// 원문 표와 색인을 견준다 → { 맞음, 원문만, 색인만, 지문맞음, 내용맞음 }
//   흠갈래글을 주면(undefined가 아니면) 원문 지문(sourceSha256)과, 지금 다시 지은 항목(담당 · 단계 · 한 줄)이 저장된 항목과 같은지도 본다.
function 점검(원문글, 색인, 흠갈래글) {
  const 원 = new Set(표읽기(원문글).map(x => x.번호));
  const 색 = new Set((Array.isArray(색인?.items) ? 색인.items : []).map(x => x.id));
  const 원문만 = [...원].filter(n => !색.has(n)).sort((a, b) => a - b);
  const 색인만 = [...색].filter(n => !원.has(n)).sort((a, b) => a - b);
  const 수맞음 = 색인?.count === 색.size && 색.size === (색인?.items || []).length;
  let 지문맞음 = true, 내용맞음 = true;
  if (흠갈래글 !== undefined) {
    지문맞음 = 색인?.sourceSha256 === 원문지문(원문글, 흠갈래글);
    내용맞음 = JSON.stringify(색인짓기(원문글, { 흠갈래글 }).items) === JSON.stringify(색인?.items);
  }
  return { 맞음: !원문만.length && !색인만.length && 수맞음 && 지문맞음 && 내용맞음, 원문만, 색인만, 지문맞음, 내용맞음 };
}

function main(argv, { 뿌리 = 기본뿌리 } = {}) {
  let 값;
  try {
    ({ values: 값 } = parseArgs({ args: argv, options: { 쓰기: { type: 'boolean' }, 점검: { type: 'boolean' }, json: { type: 'boolean' } } }));
  } catch {
    console.error('사용: node tools/슬롭색인짓기.js [--쓰기] [--점검] [--json]'); return 2;
  }
  let 원문글;
  try { 원문글 = fs.readFileSync(path.join(뿌리, 원문자리), 'utf8'); } catch (e) { console.error(`점검표를 읽지 못했습니다. ${e.message}`); return 1; }
  const 흠갈래글 = 흠갈래글읽기(뿌리);
  try { 흠갈래풀기(흠갈래글); } catch (e) { console.error(e.message); return 1; }
  if (값.점검) {
    let 색인;
    try { 색인 = JSON.parse(fs.readFileSync(path.join(뿌리, 색인자리), 'utf8')); } catch (e) {
      console.error(`색인을 읽지 못했습니다(${색인자리}). node tools/슬롭색인짓기.js --쓰기로 지으세요. ${e.message}`); return 1;
    }
    const r = 점검(원문글, 색인, 흠갈래글);
    if (값.json) console.log(JSON.stringify(r));
    else if (r.맞음) console.log(`슬롭 색인 일치 — ${색인.count}줄`);
    else console.error(`슬롭 색인이 원문과 다릅니다. 원문에만 ${r.원문만.join(',') || '없음'} · 색인에만 ${r.색인만.join(',') || '없음'}${r.지문맞음 ? '' : ' · 원문 지문(sourceSha256) 다름'}${r.내용맞음 ? '' : ' · 항목 내용(담당 · 단계 · 한 줄) 다름'} — --쓰기로 다시 지으세요.`);
    return r.맞음 ? 0 : 1;
  }
  const 색인 = 색인짓기(원문글, { 흠갈래글 });
  if (값.쓰기) fs.writeFileSync(path.join(뿌리, 색인자리), JSON.stringify(색인, null, 2) + '\n');
  if (값.json) { console.log(JSON.stringify(색인, null, 2)); return 0; }
  const 담당 = 색인.items.reduce((a, x) => (a[x.owner] = (a[x.owner] || 0) + 1, a), {});
  const 단계 = Object.fromEntries(단계목록.map(s => [s, 색인.items.filter(x => x.stages.includes(s)).length]));
  console.log(`슬롭 색인 ${색인.count}줄${값.쓰기 ? ` → ${색인자리}` : ''}`);
  console.log(`  담당  ${Object.entries(담당).map(([k, v]) => `${k} ${v}`).join(' · ')}`);
  console.log(`  단계  ${Object.entries(단계).map(([k, v]) => `${k} ${v}`).join(' · ')}`);
  return 0;
}

if (require.main === module) process.exitCode = main(process.argv.slice(2));
module.exports = { 표읽기, 색인짓기, 줄색인, 점검, 단계가르기, 담당가르기, 올린검사번호, 온전한검사, 흠갈래풀기, 흠갈래읽기, 흠갈래글읽기, 원문지문, 기계낱말, 단계목록, 원문자리, 색인자리, 흠갈래자리, main };
