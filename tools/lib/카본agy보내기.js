'use strict';
/**
 * 검수 보내기를 웹 대신 agy 터미널로 — tools/아르곤웹.js 보내기 · 읽기가 검수 작업을 받으면 먼저 여기에 묻는다(2026-12-24).
 *
 * 유호님 12-24 「지금 agy 검수 필요한것들은 전부 agy로 검수 진행해. 너무 속도가 느리다. 웹으로 하지말고 1월 3일까지는 agy검수 필요할때는
 * 전부 cli 나 터미널로 빠르게 진행해」. 검수묶음 · 영상 직시청 · 현지어 대조는 통로고르기(카본웹부르기.js)를 거쳐 agy로 가지만, 미학 맹검
 * (tools/미학맹검.js), 카본 판 심사(tools/카본판심사.js), 최상급 대조의 카본 눈은 아르곤웹.js 보내기를 바로 불러 웹 줄에 섰다.
 *
 * 무엇이 오나(agy로갈까): 역할이 맹검 · 카본검수 · 현지어대조이거나 --검수를 준 보내기. 2027-01-03까지만이고(통로고르기와 같은 시계),
 *   손으로 웹을 고른 것(--통로 웹 · --줄 · --두줄 · --b줄만 · --차례없이 · SYNK_CARBON_ROUTE=웹)은 그대로 웹이다. 이미지 만들기 · 조사 · 오리진 태스크는 오지 않는다.
 * 무엇이 웹에 남나(나누기): 이미 웹에 보내 답을 기다리는 작업(보냄 표시), 영상이나 글이 아닌 파일(PDF 등)이 붙은 작업.
 *   영상 검수는 tools/영상직시청관문.mjs가 agy로 본다.
 * 어떻게 묻나: 그림은 agy가 직접 열어 보고(제미나이구독호출.js 그림들), 글 파일은 의뢰 뒤에 전문을 붙인다. 답은 웹과 같은 꼴(답파일글)로
 *   같은 자리에 쓰므로 부르는 쪽은 바꿀 것이 없다. 계정은 역할 차례로 고르고 막히면 다음 계정으로 넘긴다(제미나이구독호출.js 넘기며부르기).
 *   agy도 못 받으면 까닭을 적고 실패로 끝낸다 — 웹으로 저절로 넘기지 않는다(웹이 꼭 필요하면 --통로 웹).
 * 두 번 묻지 않기(12-25): 답 파일마다 한 실행만 묻는다(자리쥐기). 다른 실행이 묻는 중이면 그 답을 기다려 쓴다. --덮어쓰기는 시작할 때 앞서 있던 답을
 *   옮겨 두는 것이고(아르곤웹.js 옛답치우기), 그 뒤 남이 받은 답은 덮지 않는다. 1월 4일 0시를 넘겨 웹으로 돌아간 보내기도 아직 도는 agy가 있으면 보내지 않는다(아르곤웹.js 돌리기가 웹보내기막을까를 본다).
 *   묻는 사이 손으로 웹에도 보냈으면(--통로 웹) 먼저 받은 답이 자리를 갖고, 늦게 온 답은 곁 파일(<답>.agy-… · <답>.웹-…)에 남는다(아르곤웹.js 답쓰기 — 두 통로가 함께 쓴다).
 */
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { OS잠금 } = require('./OS잠금.js');

const 기본동시 = 3; // agy 한 계정이 나란히 받는 수(agy계정.js)와 같다
const 기본제한ms = 20 * 60_000; // 그림 넷(장마다 1.0~1.7MB) 묶음이 10분쯤 걸렸다(12-24)
const 자리한도ms = 70 * 60_000; // 다른 실행이 계정 셋을 모두 거치는 가장 긴 때(3 × 20분)보다 조금 길게

/** 이 보내기 · 읽기를 agy가 받을까. 시험(NODE_TEST_CONTEXT)은 지금이나 SYNK_CARBON_NOW를 주지 않으면 기간이 끝난 때로 본다(카본웹부르기.js 검수시계). */
function agy로갈까(o = {}, { env = process.env, 플랫폼 = process.platform, 지금 } = {}) {
  const { 검수역할인가 } = require('./제미나이역할.js');
  if (플랫폼 !== 'win32' || !(o.검수 || 검수역할인가(o.역할))) return false;
  if (o.차례없이 || o.두줄 || o.b줄만 || o.줄 !== undefined) return false; // 웹 줄을 손으로 골랐다
  return require('./카본웹부르기.js').통로고르기({ 종류: '글', 강제: o.통로 || null, env, 검수: true, ...(지금 === undefined ? {} : { 지금 }) }) === 'agy';
}

/** 글 파일의 글. 문서 · 압축이거나 UTF-8 글이 아니면 null — 압축하지 않은 PDF는 글로도 풀리지만 안의 명령만 보여, 이름과 머리로도 가린다(12-25). */
function 글읽기(f) {
  const b = fs.readFileSync(f);
  if (/\.(?:pdf|docx?|xlsx?|pptx?|hwpx?|rtf|epub|zip|7z)$/i.test(f) || /^(?:%PDF-|\{\\rtf)/.test(b.toString('latin1', 0, 8)) || b.includes(0)) return null;
  try { return new TextDecoder('utf-8', { fatal: true }).decode(b).replace(/\r\n?/g, '\n'); } catch { return null; }
}

/** 작업 하나의 의뢰 — 그림 이름표 · 지시문 · 글 파일 전문. agy로 못 보내는 첨부가 있으면 { 못감 }. */
function 의뢰짓기(job) {
  const { 종류 } = require('../아르곤웹.js');
  const { 그림이름들, 그림꼴 } = require('./제미나이구독호출.js');
  const 그림들 = [], 글들 = [];
  for (const f of job.files) {
    if (종류(f) === '영상') return { 못감: `영상이 붙어 있다(${path.basename(f)}) — 영상 검수는 tools/영상직시청관문.mjs가 agy로 본다` };
    if (종류(f) === '사진') {
      if (!그림꼴.test(f)) return { 못감: `agy가 열지 못하는 그림 꼴이다(${path.basename(f)})` };
      그림들.push(f);
      continue;
    }
    const 글 = 글읽기(f);
    if (글 === null) return { 못감: `글이 아닌 파일이 붙어 있다(${path.basename(f)})` };
    글들.push({ 이름: path.basename(f), 글 });
  }
  const 이름표 = 그림이름들(그림들).map((n, i) => `- ${n}: ${path.basename(그림들[i])}`);
  const prompt = [
    ...(이름표.length ? [`아래 지시문의 첨부 그림은 이 이름으로 열린다. 답에는 오른쪽 이름을 쓴다.\n${이름표.join('\n')}`] : []),
    job.prompt,
    ...글들.map((g) => `[첨부한 글 파일 「${g.이름}」 — 아래가 그 전문]\n${g.글}\n[「${g.이름}」 끝]`),
  ].join('\n\n');
  return { prompt, 그림들 };
}

/** 작업들을 agy 몫 · 웹 몫 · 바로 끝난 결과로 나눈다. 몫에는 시작할 때 자리에 있던 옛 답의 표(옛표 — 아르곤웹.js 「답 자리」)를 함께 싣는다. */
function 나누기(jobs, 처음, o = {}) {
  const 웹 = require('../아르곤웹.js');
  const 몫 = { agy: [], 웹: [], 결과: [] };
  const 표들 = jobs.map((j) => 웹.옛답표(j.out, o.덮어쓰기)); // 첨부를 읽기 앞에 모두 적는다 — 그 뒤에 온 답은 새 답이다
  for (const [i, j] of jobs.entries()) {
    const 옛표 = 표들[i], 할일 = 웹.할일정하기(j, '보내기', o);
    if (할일 === '건너뜀') { 몫.결과.push({ 작업: j, 결과: '건너뜀', 까닭: '답 파일이 이미 있다(--덮어쓰기로 다시)' }); continue; }
    if (할일 === '읽기') { 몫.웹.push({ 작업: j, 옛표, 까닭: '이미 웹에 보내 답을 기다리는 작업이다' }); continue; }
    if (처음 === '읽기') { 몫.결과.push({ 작업: j, 결과: '없음', 까닭: '웹에 보낸 적이 없어 읽을 대화가 없다 — 보내기로 agy에 다시 묻는다' }); continue; }
    const 의뢰 = 의뢰짓기(j);
    if (의뢰.못감) 몫.웹.push({ 작업: j, 옛표, 까닭: 의뢰.못감 });
    else 몫.agy.push({ 작업: j, 옛표, 의뢰 });
  }
  return 몫;
}

const 한줄 = (e) => String(e?.message || e).replace(/\s+/g, ' ').trim();
const 서울때 = (ms) => new Date(ms).toLocaleString('sv-SE', { timeZone: 'Asia/Seoul' });

/* 답 파일마다 하나인 자리 — 편 폴더에 파일을 남기지 않게 임시 폴더에 둔다. 쥔 프로세스가 죽으면 OS가 바로 거둔다(OS잠금.js). 작업 사본끼리 이어 둔 폴더는 경로가 달라도 같은 자리다. */
function 자리파일(out) {
  let 폴더 = path.dirname(path.resolve(out));
  try { 폴더 = fs.realpathSync.native(폴더); } catch { /* 아직 없는 폴더 */ }
  return path.join(os.tmpdir(), 'synk-agy-asking', `${crypto.createHash('sha1').update(path.join(폴더, path.basename(out)).toLowerCase()).digest('hex')}.sqlite`);
}

/** 다른 실행이 지금 이 답을 agy에 묻고 있나. */
function 묻는중(out) {
  const f = 자리파일(out);
  if (!fs.existsSync(f)) return false;
  const 자리 = OS잠금(f);
  if (자리.busy) return true;
  자리.풀기();
  return false;
}

/** 웹 보내기를 세울까 — 다른 실행이 같은 답을 agy에 묻는 중일 때. 손으로 웹을 고른 것(--통로 웹 · SYNK_CARBON_ROUTE=웹)은 세우지 않는다. */
function 웹보내기막을까(out, 통로 = null, env = process.env) {
  return 묻는중(out) && require('./카본웹부르기.js').손통로(통로, env) !== '웹';
}

/** 답 자리를 쥔다 → { 풀기 }. 다른 실행이 쥐고 있으면 놓을 때까지 기다리고, 한도를 넘기면 null. */
async function 자리쥐기(out, { 알리기 = () => {}, 쉬는ms = 3_000, 한도ms = 자리한도ms } = {}) {
  const 끝 = Date.now() + 한도ms;
  for (let 처음 = true; ; 처음 = false) {
    const 자리 = OS잠금(자리파일(out), { 기다림ms: 500 }); // 묻는중이 잠깐 쥐어 본 것에 밀리지 않게
    if (!자리.busy) return 자리;
    if (Date.now() >= 끝) return null;
    if (처음) 알리기('다른 실행이 같은 것을 agy에 묻고 있어 그 답을 기다린다');
    await new Promise((r) => setTimeout(r, 쉬는ms));
  }
}

/** 한 작업의 자리를 쥐고 묻는다 — 아래 묻고쓰기의 결과 한 줄(아르곤웹.js 보고가 읽는다). */
async function 한건(몫, o) {
  const j = 몫.작업;
  const 자리 = await 자리쥐기(j.out, { ...o.자리, 알리기: (m) => o.알리기(`${j.이름}: ${m}`) });
  if (!자리) return { 작업: j, 결과: '실패', 까닭: '다른 실행이 한 시간 넘게 같은 것을 agy에 묻고 있다 — 그 실행을 본 뒤 다시 부른다' };
  try { return await 묻고쓰기(몫, o); } finally { 자리.풀기(); }
}

async function 묻고쓰기({ 작업: j, 의뢰 }, { 역할, 부르기, 지금, 알리기 }) {
  const 웹 = require('../아르곤웹.js');
  const 할일 = 웹.차례뒤할일({ ...j, 할일: '보내기' }); // 자리를 기다리는 사이 답이나 웹 보냄 표시가 생겼나
  if (할일 === '건너뜀') return { 작업: j, 결과: '건너뜀', 까닭: '기다리는 사이 다른 실행이 답을 받아 두었다' };
  if (할일 === '읽기') return { 작업: j, 결과: '보냄', 까닭: '기다리는 사이 다른 실행이 웹에 보냈다' };
  const 시작 = 지금();
  알리기(`${j.이름}: agy 터미널로 묻는다(그림 ${의뢰.그림들.length}장 · 글 ${의뢰.prompt.length}자)`);
  let 기록;
  try {
    기록 = await 부르기({ model: 'gemini-4-carbon', thinking: 'high', prompt: 의뢰.prompt, 그림들: 의뢰.그림들, 역할, 검수: true, timeoutMs: 기본제한ms });
  } catch (e) { return { 작업: j, 결과: '실패', 까닭: `agy가 답하지 못했다 — ${한줄(e).slice(0, 300)}` }; }
  const 몸 = String(기록?.text || '').trim();
  const 오류 = 웹.Gemini오류답(몸) || (몸 ? '' : '빈 답');
  if (오류) return { 작업: j, 결과: '실패', 까닭: `agy 답이 답이 아니다 — ${오류}` };
  const 이름들 = j.files.map((f) => path.basename(f)).join(', ');
  const 글 = 웹.답파일글(j.head, 서울때(지금()), `agy 터미널(${기록.modelVersion || 'gemini-4-carbon-high'}, 대화 주소 없음)`, 이름들, 몸);
  let 쓴곳;
  try { 쓴곳 = await 웹.답쓰기(fs.promises, j.out, 글, 'agy'); } catch (e) { return { 작업: j, 결과: '실패', 까닭: 한줄(e) }; }
  if (쓴곳 !== j.out) return { 작업: j, 결과: '건너뜀', 까닭: `묻는 사이 다른 실행이 먼저 답을 받아 두었다 — agy가 받은 답은 ${쓴곳}에 두었다` };
  알리기(`${j.이름}: 받음(${Math.round((지금() - 시작) / 1000)}초)`);
  return { 작업: j, 결과: '받음', 글자: 몸.length, url: 'agy 터미널' };
}

/** agy 몫을 셋씩 나란히 묻는다 → 결과 목록(받은 차례가 아니라 준 차례). */
async function 보내기(몫, { 역할 = '기본', 동시 = 기본동시, 부르기 = require('./제미나이구독호출.js').부르기, 지금 = () => Date.now(), 알리기 = (m) => console.log(`  ${m}`), 자리 = {} } = {}) {
  const 웹 = require('../아르곤웹.js');
  // 앞서 있던 답(--덮어쓰기의 옛 답 · 오류 문구뿐인 답)은 자리를 기다리기 전에 모두 옮겨 둔다. 나눌 때 본 그 파일만 옮기고, 못 옮긴 작업은 묻지 않는다
  const 결과 = await Promise.all(몫.map(async ({ 작업: j, 옛표 }) => {
    try {
      const 옛 = await 웹.옛답치우기(j.out, 옛표);
      if (옛) 알리기(`${j.이름}: 앞서 있던 답 파일은 ${옛}로 옮겨 두었다`);
    } catch (e) { return { 작업: j, 결과: '실패', 까닭: `${한줄(e)} · 묻지 않았다` }; }
    return undefined;
  }));
  let 다음 = 0;
  const 일꾼 = async () => {
    while (다음 < 몫.length) {
      const i = 다음++;
      결과[i] ||= await 한건(몫[i], { 역할, 부르기, 지금, 알리기, 자리 });
    }
  };
  await Promise.all(Array.from({ length: Math.min(동시, 몫.length) }, 일꾼));
  return 결과;
}

module.exports = { agy로갈까, 글읽기, 의뢰짓기, 나누기, 묻는중, 웹보내기막을까, 자리쥐기, 보내기, 기본동시, 기본제한ms };
