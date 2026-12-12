'use strict';
/**
 * 나라별 영상 뜻검사의 gpt 시험관 한 번(2026-12-03) — tools/뜻검사.js gpt · tools/나라판본뜻복구.js가 같이 쓴다.
 *
 * 1단계: 기존 GPT 구독 3계정(tools/codex계정.js exec)으로 빈 임시 폴더에서 읽기 전용으로 부른다. 모델 · 추론은 GPT 검수와 같다(lib/GPT검수모델.js).
 * 2단계: 1단계가 종료 3으로 끝났고 codex계정이 「모두 한도」라고 밝혔을 때만, 허용된 무료 OpenAI API 크레딧(tools/lib/오픈AI키.mjs 용도 「검수」)으로
 *        같은 질문을 Responses API에 한 번 보낸다. 허용 목록 · 조직 상한 · 장부 예약 · 단가 · 시험 자리 불변식(GA1~GA8)은 그 문이 강제한다.
 * 구독이 한도 밖의 까닭(종료 1 등)으로 실패하거나, 종료 3이어도 로그인 필요 · 한도 밖 실패가 섞였으면 API 크레딧을 쓰지 않는다 —
 * 돈 드는 길로 새지 않게 모든 계정이 한도일 때만 잇는다(12-03 GA1).
 *
 * 던지는 오류의 칸: 코드(1 실패 · 2 쓰는 법 · 3 쓸 곳 없음), 보내기전(API에 아무 요청도 보내지 않았다), API호출(2단계에서 났다),
 * 상태(API의 HTTP 상태, 있을 때), 종료코드(1단계 codex계정의 종료 코드), code: 'ETIMEDOUT'(1단계 시간 초과).
 * 시험용 이음매: SYNK_CODEX_ROTATE(codex계정.js 대신 부를 파일). API 쪽 시험 자리는 오픈AI키.mjs의 것을 그대로 쓴다.
 */
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { GPT검수, GPT아스트라검수, 아스트라모델인가, 아스트라계열인가 } = require('./GPT검수모델.js');
const { 구독키지우기 } = require('../codex계정.js');

const 구독경로 = '기존 GPT 구독';
const API경로 = 'OpenAI API 크레딧';
const 끝글 = (s, n = 600) => String(s || '').trim().slice(-n);

/** Responses 답에서 글을 꺼낸다(tools/검수묶음.mjs의 같은 이름 함수와 같은 규격). 모델이 거절했으면 던진다. */
function API응답글(답) {
  if (typeof 답?.output_text === 'string' && 답.output_text.trim()) return 답.output_text;
  const 글들 = [];
  for (const item of 답?.output || []) {
    if (item?.type !== 'message') continue;
    for (const c of item.content || []) {
      if (c?.type === 'refusal') throw new Error(`API 크레딧 길: 모델이 답을 거절했다 — ${String(c.refusal || '').slice(0, 200)}`);
      if (c?.type === 'output_text' && typeof c.text === 'string') 글들.push(c.text);
    }
  }
  return 글들.join('');
}

/** 나무째 끈다 — Windows에서는 node 아래의 codex까지 함께 끝내야 한다 */
function 끄기(child) {
  if (!child || child.exitCode !== null) return;
  if (process.platform === 'win32') spawn('taskkill', ['/pid', String(child.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' });
  else child.kill();
}

/** 1단계 — 구독 계정 돌림으로 한 번 부른다. 답 파일이 생기면 { 종료코드: 0, 답글 }, 아니면 { 종료코드, 오류끝 } */
function 구독부르기({ 질문, tree, 제한ms, 알림, 검수설정 }) {
  const rotateScript = process.env.SYNK_CODEX_ROTATE || path.join(tree || path.resolve(__dirname, '../..'), 'tools', 'codex계정.js');
  const 임시 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-meaning-gpt-'));
  /* Codex에 정션 경로를 넘기면 Defender 잠금으로 PC가 멈출 수 있다(현장 노트 OPS-CLI-03) — 실제 자리로 푼다 */
  let blind = 임시;
  try { blind = fs.realpathSync.native(임시); } catch { /* 받은 자리 그대로 */ }
  const tmpAnswer = path.join(blind, '답.md');
  return new Promise((resolve, reject) => {
    let 끝남 = false, 줄버퍼 = '', 시계 = null;
    const 끝 = { 출력: '', 오류: '' };
    const 담기 = (곳, d) => { 끝[곳] = (끝[곳] + d).slice(-16384); };
    const 마침 = (f) => { if (끝남) return; 끝남 = true; clearTimeout(시계); f(); };
    const child = spawn(process.execPath, [rotateScript, 'exec', '--skip-git-repo-check', '-C', blind, '-s', 'read-only', '-m', 검수설정.모델,
      '-c', 'model_reasoning_effort=' + 검수설정.추론, '-o', tmpAnswer, '-'], {
      cwd: blind, env: 구독키지우기({ ...process.env }), windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'],
    });
    시계 = setTimeout(() => 마침(() => {
      끄기(child);
      reject(Object.assign(new Error(`GPT 구독 시험관이 ${Math.round(제한ms / 60000)}분 안에 끝나지 않았다`), { code: 'ETIMEDOUT', 코드: 1 }));
    }), 제한ms);
    child.stdout.on('data', (d) => 담기('출력', d));
    child.stderr.on('data', (d) => {
      담기('오류', d);
      /* 계정 돌림의 안내 줄(예비로 굽는다 · 묵은 막힘 해제 · 한도)만 알림으로 옮긴다 — 메일은 codex계정이 이미 가린다 */
      줄버퍼 += d;
      let 자리;
      while ((자리 = 줄버퍼.indexOf('\n')) >= 0) {
        const 줄 = 줄버퍼.slice(0, 자리).trim();
        줄버퍼 = 줄버퍼.slice(자리 + 1);
        if (줄.startsWith('[codex계정]')) 알림(줄);
      }
      if (줄버퍼.length > 4096) 줄버퍼 = 줄버퍼.slice(-4096);
    });
    child.stdin.on('error', () => { /* 자식이 먼저 끝나면 EPIPE — 종료 코드로 가른다 */ });
    child.on('error', (e) => 마침(() => reject(Object.assign(new Error(`GPT 구독 시험관을 띄우지 못했다: ${e.message}`), { 코드: 1 }))));
    child.on('close', (code) => 마침(() => {
      let 답글 = null;
      if (code === 0) { try { 답글 = fs.readFileSync(tmpAnswer, 'utf8'); } catch { /* 답 파일 없음 */ } }
      /* codex계정이 마지막에 내는 「쓸 계정 없음」 안내(머리 줄 + 계정 줄들)만 따로 — 오류끝(600자)이 계정이 많아 머리 줄을 자르지 않게 */
      const 없음자리 = 끝.오류.lastIndexOf('[codex계정] 쓸 수 있는 굽기 계정이 없다');
      resolve({ 종료코드: code, 답글, 오류끝: 끝글(끝.오류) || 끝글(끝.출력), 계정없음글: 없음자리 >= 0 ? 끝.오류.slice(없음자리) : '' });
    }));
    child.stdin.end(질문);
  }).finally(() => {
    /* 방금 끈 codex가 아직 폴더를 쥐고 있으면 못 지울 수 있다 — 정리 실패가 시험관 결과(또는 원래 오류)를 덮지 않게 한다 */
    try { fs.rmSync(임시, { recursive: true, force: true, maxRetries: 3 }); } catch { /* 임시 폴더라 남아도 된다 */ }
  });
}

/**
 * gpt 시험관을 한 번 부른다 → { 답글, 경로, 메타 }. 경로는 「기존 GPT 구독」 또는 「OpenAI API 크레딧」.
 * 보내기전(단계): 구독을 부르기 직전('구독')과 API로 보내기 직전('API')에 부른다 — 여기서 던지면 그 단계로 가지 않는다.
 */
async function gpt시험관부르기({ 질문, tree, 제한ms = 30 * 60 * 1000, API제한ms, API크레딧허용 = true, 메모 = '나라 판본 뜻검사', 알림 = () => {}, 보내기전, 물음간격ms, 검수설정 = GPT검수 } = {}) {
  if (typeof 질문 !== 'string' || !질문.trim()) throw Object.assign(new Error('gpt 시험관에게 줄 질문이 비었다'), { 코드: 2, 보내기전: true });
  /* 받은 검수설정을 불변 사본으로 고정한다 — 비동기 실행 중 호출자가 원본을 바꿔도 모든 단계가 같은 값을 쓴다(GA2) */
  const 고정설정 = Object.freeze({ 모델: String(검수설정?.모델 ?? GPT검수.모델), 추론: String(검수설정?.추론 ?? GPT검수.추론) });
  /* 옛 · 비정본 아스트라는 구독도 부르지 않고 실행 전에 거절한다(GA1) */
  if (아스트라계열인가(고정설정.모델) && !아스트라모델인가(고정설정.모델)) {
    throw Object.assign(new Error(`옛·비정본 아스트라 모델(${고정설정.모델})은 쓸 수 없다 — 정본 아스트라 모델은 ${GPT아스트라검수.모델}이다`), { 코드: 2, 보내기전: true });
  }

  /* 1단계 — 기존 GPT 구독 3계정 */
  await 보내기전?.('구독');
  const 구독 = await 구독부르기({ 질문, tree, 제한ms, 알림, 검수설정: 고정설정 });
  if (구독.종료코드 === 0) {
    if (!구독.답글 || !구독.답글.trim()) throw Object.assign(new Error('GPT 구독 시험관이 끝났지만 답 파일이 없거나 비었다'), { 코드: 1, 종료코드: 0 });
    return { 답글: 구독.답글, 경로: 구독경로, 메타: { 모델: 고정설정.모델, 추론: 고정설정.추론, 경로: 구독경로 } };
  }
  if (구독.종료코드 !== 3) {
    throw Object.assign(new Error(`GPT 구독 시험관이 실패했다(종료 ${구독.종료코드}) — 한도 소진이 아니라 API 크레딧으로 잇지 않는다${구독.오류끝 ? `: ${구독.오류끝}` : ''}`), { 코드: 1, 종료코드: 구독.종료코드 });
  }

  /* 2단계 — 구독 계정이 모두 한도일 때만 허용된 무료 API 크레딧. 종료 3이어도 codex계정이 「모두 한도」라고 밝히지 않았거나
   * 로그인 필요 · 이번에 실패한 계정이 섞였으면 잇지 않는다 — 로그인이 풀린 것을 한도로 보고 돈 드는 길로 새지 않게(12-03 GA1) */
  const 판정글 = 구독.계정없음글 || 구독.오류끝 || '';
  const 모두한도 = /\(모두 한도\)/.test(판정글) && !/로그인\s*필요|이번에 실패/.test(판정글);
  if (!모두한도) {
    throw Object.assign(new Error('GPT 구독 계정이 한도 소진이 아닌 까닭(로그인 필요 등)으로 막혀 API 크레딧으로 잇지 않는다 — node tools/codex계정.js로 로그인 상태를 확인한다'), { 코드: 3, 보내기전: true, 종료코드: 3 });
  }
  if (!API크레딧허용) throw Object.assign(new Error('GPT 구독 계정이 모두 한도(종료 3)이고 API 크레딧 연결이 꺼져 있다(--API크레딧안씀)'), { 코드: 3, 보내기전: true });
  // 아스트라 모델은 Pro 구독 전용 — 무료 OpenAI API 크레딧으로 잇지 않는다(GA1, 그림눈.js와 같은 기준)
  if (아스트라모델인가(고정설정.모델) || 아스트라계열인가(고정설정.모델)) {
    throw Object.assign(new Error(`GPT 구독 계정이 모두 한도(종료 3)이며 아스트라 모델(${고정설정.모델})은 Pro 구독 전용이라 무료 OpenAI API 크레딧으로 잇지 않는다`), { 코드: 3, 보내기전: true, 종료코드: 3, 한도소진: true });
  }
  알림('GPT 구독 계정이 모두 한도(종료 3) — 허용된 무료 OpenAI API 크레딧(용도 「검수」)으로 이어간다');
  try { await 보내기전?.('API'); } catch (e) { throw Object.assign(e instanceof Error ? e : new Error(String(e)), { API호출: true, 보내기전: true }); }
  const { 차례로부르기, 바탕주소, 가리기, 검수용도 } = await import('./오픈AI키.mjs');
  const 몸 = JSON.stringify({
    model: 고정설정.모델,
    reasoning: { effort: 고정설정.추론 },
    input: [{ role: 'user', content: [{ type: 'input_text', text: 질문 }] }],
    text: { format: { type: 'text' } },
  });
  let r;
  try {
    r = await 차례로부르기(() => ({ 주소: `${바탕주소()}/responses`, 몸, json: true }), {
      용도: 검수용도, ...(API제한ms != null ? { 제한ms: API제한ms } : {}), 알림: (m) => 알림(가리기(m)), 메모, ...(물음간격ms != null ? { 물음간격ms } : {}),
    });
  } catch (e) {
    throw Object.assign(new Error(`${API경로}: ${가리기(e?.message ?? e)}`), { 코드: e?.코드 ?? 1, 상태: e?.상태, 보내기전: Boolean(e?.보내기전), API호출: true });
  }
  let text;
  try { text = API응답글(r.답); } catch (e) { throw Object.assign(new Error(가리기(e.message)), { 코드: 1, API호출: true }); }
  if (!text.trim()) throw Object.assign(new Error(`${API경로}: 글 답이 비었다(${r.쓴키})`), { 코드: 1, API호출: true });
  return {
    답글: text,
    경로: API경로,
    메타: {
      모델: 고정설정.모델,
      추론: 고정설정.추론,
      경로: API경로,
      조직: r.쓴키,
      어림USD: r.USD ?? r.어림USD,
      예약USD: r.어림USD,
      정산: r.USD != null,
      초: r.초,
      ...(r.답?.usage ? { 사용: r.답.usage } : {}),
    },
  };
}

module.exports = { gpt시험관부르기, API응답글 };
