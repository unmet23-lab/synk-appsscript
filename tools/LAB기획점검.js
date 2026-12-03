#!/usr/bin/env node
'use strict';
/**
 * 기획 점검(굽기 전) — <편 폴더>/기획.md의 칸표 글만 보고 끝의 힘 · 볼 이유 · 개연성을 맥락 없는 검수자에게 묻고, 받은 답을 판정한다(2026-12-04).
 * 이 도구는 LLM을 부르지 않는다(별도 하네스 없음). 질문.md를 이 대화 맥락이 없는 새 검수자(Agent 하위 세션 · node tools/GPT시험관.mjs 등)에게 그대로 주고,
 * 답을 파일로 받아 --답으로 넘긴다. 판정 규칙은 tools/lib/LAB기획점검.js(검수자보다 엄격한 쪽을 따른다).
 *
 *   node tools/LAB기획점검.js <편 폴더> [--밖 <폴더>] [--저장안함] [--json]
 *     → <밖>/질문.md · <밖>/요약.json(기본 밖: .tmp/LAB기획점검/<편 이름>). --저장안함이면 아무것도 쓰지 않고 질문 글(--json이면 요약)만 찍는다.
 *   node tools/LAB기획점검.js <편 폴더> --답 <답파일.md> [--밖 <폴더>] [--저장안함] [--json]
 *     → <편>/게시/기획점검.json(--밖을 주면 <밖>/판정.json도). --저장안함이면 아무 파일 · 폴더도 만들지 않고 찍기만 한다.
 *     <밖>/요약.json이 반드시 있고 그 기획지문이 지금 기획.md와 같아야 한다 — 요약이 없거나 질문을 만든 뒤 기획.md가 바뀌었으면 끝 코드 2(우회 없음).
 *     끝 코드: 통과 0 · 끝다시쓰기 · 기획다시 1 · 사용법 · 답 꼴 오류 · 지문 어긋남 2.
 */
const fs = require('node:fs');
const path = require('node:path');
const 점검 = require('./lib/LAB기획점검.js');

const REPO = path.resolve(__dirname, '..');

function 인자(argv) {
  const o = { dir: null, 밖: null, 답: null, json: false, 저장안함: false };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === '--밖') o.밖 = argv[++i];
    else if (a === '--답') o.답 = argv[++i];
    else if (a === '--json') o.json = true;
    else if (a === '--저장안함') o.저장안함 = true;
    else if (a.startsWith('--')) throw new Error(`모르는 인자: ${a}`);
    else if (!o.dir) o.dir = a;
    else throw new Error(`편 폴더는 하나만: ${a}`);
  }
  if (!o.dir || (o.밖 !== null && !o.밖) || (o.답 !== null && !o.답)) throw new Error('사용: node tools/LAB기획점검.js <편 폴더> [--밖 <폴더>] [--답 <답파일.md>] [--저장안함] [--json]');
  return o;
}

function main(argv, { 찍기 = console.log, 오류 = console.error } = {}) {
  let o;
  try { o = 인자(argv); } catch (e) { 오류(e.message); return 2; }
  let 기획;
  try { 기획 = 점검.기획읽기(o.dir); } catch (e) { 오류(e.message); return 2; }
  const 밖 = path.resolve(o.밖 || path.join(REPO, '.tmp', 'LAB기획점검', 기획.이름));
  const 기획지문 = 기획.기획지문;   // 판정에 쓴 바로 그 바이트의 지문(다시 읽지 않는다)
  const 칸수 = 기획.칸표.줄들.length;
  if (!o.답) {
    const 질문 = 점검.질문만들기(기획);
    const 요약 = { 편: 기획.이름, 브랜드: 기획.브랜드, 제목: 기획.제목, 기획지문, 칸수, 칸표절: 기획.칸표.절, 핵심: 기획.핵심, 만든때: new Date().toISOString() };
    if (o.저장안함) {   // 폴더 · 파일을 하나도 만들지 않고 질문 글(또는 요약)만 찍는다
      찍기(o.json ? JSON.stringify({ 밖: null, 저장안함: true, ...요약 }, null, 2) : 질문);
      return 0;
    }
    fs.mkdirSync(밖, { recursive: true });
    fs.writeFileSync(path.join(밖, '질문.md'), 질문);
    fs.writeFileSync(path.join(밖, '요약.json'), `${JSON.stringify(요약, null, 2)}\n`);
    if (o.json) { 찍기(JSON.stringify({ 밖, ...요약 }, null, 2)); return 0; }
    찍기(`기획 점검 재료: ${밖} · ${기획.이름} · 칸 ${칸수}`);
    찍기('다음: 질문.md를 이 대화 맥락이 없는 새 검수자(Agent 하위 세션 · node tools/GPT시험관.mjs 등)에게 그대로 주고, 받은 답을 파일로 두어');
    찍기(`      node tools/LAB기획점검.js ${o.dir} --답 <답파일.md>${o.밖 ? ` --밖 "${o.밖}"` : ''}  로 판정을 남긴다(끝변화 반복 · 볼이유 2점 이하는 통과로 적어도 다시 쓴다).`);
    return 0;
  }
  // 질문을 만든 때의 기획과 지금 기획이 같은가 — 요약.json이 반드시 있고 지문이 같아야 한다(우회 없음)
  const 요약파일 = path.join(밖, '요약.json');
  if (!fs.existsSync(요약파일)) {
    오류(`요약.json이 없다(${요약파일}) — 질문을 먼저 만들어 요약.json을 둔 뒤 같은 --밖 경로로 --답을 넘긴다`);
    return 2;
  }
  let 요약;
  try { 요약 = JSON.parse(fs.readFileSync(요약파일, 'utf8').replace(/^﻿/, '')); } catch (e) { 오류(`요약.json을 못 읽었다(${요약파일}) — 질문을 다시 만들고 새 답을 받는다`); return 2; }
  if (!요약 || 요약.기획지문 !== 기획지문) {
    오류(`질문을 만든 뒤 기획.md가 바뀌었다(질문 ${요약 && 요약.기획지문} · 지금 ${기획지문}) — 질문을 다시 만들고 새 답을 받는다`);
    return 2;
  }
  const 요약대조 = true;
  let 답글;
  try { 답글 = fs.readFileSync(path.resolve(o.답), 'utf8'); } catch (e) { 오류(`답 파일을 못 읽었다: ${o.답}`); return 2; }
  const 답 = 점검.답읽기(답글, { 칸수 });
  const 판 = 점검.판정하기(답, { 칸수 });
  const 기록 = { 도구: 'tools/LAB기획점검.js', 때: new Date().toISOString(), 편: 기획.이름, 기획지문, 요약대조, 답파일: path.basename(o.답), ...판, 답 };
  if (판.오류.length) {
    if (o.json) 찍기(JSON.stringify(기록, null, 2));
    오류(`답 꼴이 모자란다 — ${판.오류.join(' · ')}. 질문.md의 양식대로 다시 받는다`);
    return 2;
  }
  if (!o.저장안함) {   // --저장안함이면 게시 · 밖 어디에도 쓰지 않는다
    const 게시 = path.join(기획.편, '게시');
    fs.mkdirSync(게시, { recursive: true });
    fs.writeFileSync(path.join(게시, '기획점검.json'), `${JSON.stringify(기록, null, 2)}\n`);
    if (o.밖) { fs.mkdirSync(밖, { recursive: true }); fs.writeFileSync(path.join(밖, '판정.json'), `${JSON.stringify(기록, null, 2)}\n`); }
  }
  if (o.json) 찍기(JSON.stringify(기록, null, 2));
  else {
    찍기(`기획 점검 · ${기획.이름} · ${판.판정}${판.판정 !== 판.검수자판정 ? `(검수자 「${판.검수자판정}」에서 올림)` : ''}${o.저장안함 ? '' : ' (게시/기획점검.json에 남김)'}`);
    찍기(`  끝변화 ${답.끝변화} · 볼이유 ${답.볼이유}점 · 개연성 끊김 ${답.개연성끊김}`);
    for (const x of 판.올림) 찍기(`  ↑ ${x}`);
    for (const x of 판.주의) 찍기(`  ! ${x}`);
    if (답.고칠곳) 찍기(`  고칠 곳: ${답.고칠곳}`);
  }
  return 판.판정 === '통과' ? 0 : 1;
}

if (require.main === module) {
  try { process.exitCode = main(process.argv.slice(2)); } catch (e) { console.error(e.stack || e.message); process.exitCode = 2; }
}

module.exports = { main, 인자 };
