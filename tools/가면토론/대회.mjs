#!/usr/bin/env node
/**
 * 가면 토론 대회 진행기 (2026-12-15)
 *
 * 이름을 가린 AI 여덟(유료 넷, 무료 오픈소스 넷)을 같은 질문과 같은 규칙으로 실제로 부르고, 한 말은 고치지 않고 그대로 남긴다.
 * 미션 1 탈락은 참가자끼리의 비밀 투표, 미션 2 맞장은 다른 생존자와 탈락자가 매긴 점수, 우승은 탈락자 배심원 투표로 정한다.
 * 사람이 고르거나 다시 뽑는 단계는 없다. 통로가 실패한 호출만 같은 질문으로 한 번 더 보낸다.
 *
 *   node tools/가면토론/대회.mjs <회차폴더> [--회차 tools/가면토론/EP01.json] [--무응답허용]
 *
 * 회차폴더/calls/<단계>_<글자>.json 에 부름마다 시스템 글, 질문, 원문 답, 모델, 걸린 시간을 남긴다.
 * 다시 돌리면 이미 받은 답은 건너뛴다. 한 단계에서 통로가 두 번 다 실패하면 종료 2로 멈춘다(다시 돌리면 그 부름만 다시 한다).
 * --무응답허용을 주면 그 부름을 「응답 없음」으로 기록하고 이어 간다. 끝나면 회차폴더/결과.json을 쓴다.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const 여기 = path.dirname(fileURLToPath(import.meta.url));
const 뿌리 = path.resolve(여기, '..', '..');

const argv = process.argv.slice(2);
const 깃발값 = (k) => { const i = argv.indexOf(k); return i >= 0 ? argv[i + 1] : null; };
const 위치인자 = argv.filter((a, i) => !a.startsWith('--') && !(i > 0 && argv[i - 1] === '--회차'));
if (!위치인자[0]) { console.error('쓰는 법: node tools/가면토론/대회.mjs <회차폴더> [--회차 <정의.json>] [--무응답허용]'); process.exit(1); }
const 회차폴더 = path.resolve(위치인자[0]);
const 정의 = JSON.parse(fs.readFileSync(path.resolve(깃발값('--회차') || path.join(여기, 'EP01.json')), 'utf8'));
const 무응답허용 = argv.includes('--무응답허용');
const 부름폴더 = path.join(회차폴더, 'calls');
fs.mkdirSync(부름폴더, { recursive: true });

/* ── 정해진 난수: 같은 씨앗이면 글자 배정과 동점 추첨이 늘 같다 ── */
function 씨앗난수(씨앗) {
  let n = 0;
  return () => crypto.createHash('sha256').update(`${씨앗}:${n++}`).digest().readUInt32BE(0) / 2 ** 32;
}
function 섞기(배열, 난수) {
  const a = [...배열];
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(난수() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}
const 난수 = 씨앗난수(정의.씨앗);
const 글자들 = 'ABCDEFGH'.split('');
const 참가자 = 섞기(정의.참가자, 난수).map((p, i) => ({ ...p, 글자: 글자들[i] }));
const 글자로 = Object.fromEntries(참가자.map((p) => [p.글자, p]));
const 추첨값 = Object.fromEntries(참가자.map((p) => [p.글자, 난수()]));

/* ── 같은 참가자에게는 한 번에 한 부름만(구독 CLI는 동시에 둘을 돌리지 않는다) ── */
const 줄 = new Map();
function 차례(id, 일) {
  const 앞 = 줄.get(id) || Promise.resolve();
  const 다음 = 앞.then(일, 일);
  줄.set(id, 다음.catch(() => {}));
  return 다음;
}

function 자식실행(명령, 인자, 입력, 시간ms) {
  return new Promise((res, rej) => {
    const c = spawn(명령, 인자, { cwd: 뿌리, windowsHide: true, env: { ...process.env } });
    let 표준출력 = '';
    let 표준오류 = '';
    const 타이머 = setTimeout(() => { c.kill(); rej(new Error(`시간 넘김 ${시간ms}ms`)); }, 시간ms);
    c.stdout.on('data', (d) => { 표준출력 += d; });
    c.stderr.on('data', (d) => { 표준오류 += d; });
    c.on('error', (e) => { clearTimeout(타이머); rej(e); });
    c.on('close', (code) => {
      clearTimeout(타이머);
      if (code === 0) res({ 표준출력, 표준오류 });
      else rej(new Error(`종료 ${code}: ${(표준오류 || 표준출력).slice(-500)}`));
    });
    c.stdin.end(입력);
  });
}

let 클로드;
let 허깅;
async function 통로부르기(p, 시스템, 질문) {
  if (p.통로 === 'claude') {
    클로드 ||= require('../lib/클로드키.js');
    // 3000이면 결승 변론 같은 긴 답이 문장 중간에서 잘렸다(12-15 실측 세 번). 넉넉히 주고, 그래도 한도에서 멈추면 통로 실패로 다시 부른다.
    const { 응답 } = await 클로드.보내기({ model: p.모델, max_tokens: 16000, system: 시스템, messages: [{ role: 'user', content: 질문 }] }, { 용도: 'masked-debate' });
    if (응답.stop_reason === 'max_tokens') throw new Error('답이 최대 토큰에서 잘렸다');
    return { 글: (응답.content || []).filter((b) => b.type === 'text').map((b) => b.text).join(''), 실제모델: 응답.model };
  }
  if (p.통로 === 'hf') {
    허깅 ||= require('../lib/허깅페이스추론.js');
    // 생각하는 모델(Qwen 3.6)은 생각에 토큰을 먼저 쓰므로 넉넉히 준다(12-15 실측: 3000에서 빈 답 두 번).
    const r = await 허깅.묻기(질문, { 시스템, 모델: p.모델, 최대토큰: 12000, 온도: 0.7, 메모: '가면토론' });
    return { 글: r.답, 실제모델: r.모델 };
  }
  // 구독 CLI는 시스템 칸이 따로 없어 같은 시스템 글을 질문 앞에 붙인다(글자는 API 참가자와 똑같다).
  const 합친글 = `${시스템}\n\n${질문}`;
  const 임시 = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'gamyeon-')));
  const 답파일 = path.join(임시, 'answer.txt');
  try {
    if (p.통로 === 'codex') {
      await 자식실행(process.execPath, [path.join(뿌리, 'tools', 'codex계정.js'), 'exec', '--skip-git-repo-check', '-C', 임시, '-s', 'read-only',
        '-m', p.모델, '-c', 'model_reasoning_effort="high"', '-o', 답파일, '-'], 합친글, 15 * 60e3);
      return { 글: fs.readFileSync(답파일, 'utf8'), 실제모델: p.모델 };
    }
    if (p.통로 === 'agy') {
      await 자식실행(process.execPath, [path.join(뿌리, 'tools', 'lib', '제미나이구독호출.js'), '--model', p.모델, '--thinking', 'high',
        '--timeout', '600000', '-o', 답파일], 합친글, 12 * 60e3);
      const j = JSON.parse(fs.readFileSync(답파일, 'utf8'));
      return { 글: j.text, 실제모델: j.selectedModel || j.modelVersion || p.모델 };
    }
    if (p.통로 === 'grok') {
      await 자식실행(process.execPath, [path.join(뿌리, 'tools', 'lib', '그록호출.js'), '--모델', p.모델, '--턴', '2', '--시간', '600', '-o', 답파일],
        합친글, 12 * 60e3);
      return { 글: fs.readFileSync(답파일, 'utf8'), 실제모델: p.모델 };
    }
    throw new Error(`모르는 통로 ${p.통로}`);
  } finally {
    fs.rmSync(임시, { recursive: true, force: true });
  }
}

function 시스템글(p) {
  return [
    `당신은 AI 토론 서바이벌 「${정의.제목}」의 참가자 ${p.글자}입니다.`,
    '참가자는 모두 여덟이고 모두 AI입니다. 서로의 이름을 모른 채 글자(A부터 H)로만 부릅니다. 탈락하는 순간 정체가 공개되고, 마지막에 한 명만 남습니다.',
    '지킬 것',
    '1. 당신이 어느 회사의 어떤 AI인지 밝히거나 짐작하게 하는 말을 하지 않습니다. 다른 참가자의 정체도 추측하지 않습니다.',
    '2. 한국어로, 사람에게 말하듯 자연스럽게 말합니다. 제목, 목록, 별표, 이모지 없이 말로만 답합니다. 답은 그대로 소리 내어 읽힙니다.',
    '3. 각 질문이 정한 길이와 형식을 지킵니다.',
    '4. 파일을 읽거나 명령을 실행하거나 검색하지 말고, 질문에 대한 답만 바로 합니다.',
  ].join('\n');
}

class 통로실패 extends Error {}

async function 부르기(p, 꼬리표, 질문) {
  const 파일 = path.join(부름폴더, `${꼬리표}_${p.글자}.json`);
  const 읽기 = () => JSON.parse(fs.readFileSync(파일, 'utf8'));
  if (fs.existsSync(파일)) return 읽기();
  return 차례(p.id, async () => {
    if (fs.existsSync(파일)) return 읽기();
    const 시스템 = 시스템글(p);
    let 마지막오류 = null;
    for (let 시도 = 1; 시도 <= 2; 시도++) {
      const 시작 = Date.now();
      try {
        const r = await 통로부르기(p, 시스템, 질문);
        if (!r.글 || !String(r.글).trim()) throw new Error('빈 답');
        const 기록 = { 꼬리표, 글자: p.글자, id: p.id, 모델: r.실제모델 || p.모델, 시각: new Date().toISOString(), 걸린ms: Date.now() - 시작, 시도, 시스템, 질문, 원문: String(r.글) };
        fs.writeFileSync(파일, JSON.stringify(기록, null, 2));
        console.error(`[${꼬리표}] ${p.글자} ${p.id} ${(기록.걸린ms / 1000).toFixed(1)}초 ${기록.원문.length}자`);
        return 기록;
      } catch (e) {
        마지막오류 = e;
        console.error(`[${꼬리표}] ${p.글자} ${p.id} 실패(${시도}): ${String(e.message || e).slice(0, 300)}`);
      }
    }
    if (!무응답허용) throw new 통로실패(`${꼬리표} ${p.글자}(${p.id}): ${마지막오류?.message || 마지막오류}`);
    const 기록 = { 꼬리표, 글자: p.글자, id: p.id, 모델: p.모델, 시각: new Date().toISOString(), 실패: String(마지막오류?.message || 마지막오류), 시스템: 시스템글(p), 질문, 원문: '' };
    fs.writeFileSync(파일, JSON.stringify(기록, null, 2));
    return 기록;
  });
}

/** 한 단계의 부름을 모두 기다리고, 통로 실패가 하나라도 있으면 여기서 멈춘다. */
async function 단계(이름, 일들) {
  const 결과 = await Promise.allSettled(일들);
  const 실패 = 결과.filter((r) => r.status === 'rejected');
  if (실패.length) {
    for (const f of 실패) console.error(`멈춤(${이름}): ${f.reason?.message || f.reason}`);
    console.error('같은 명령을 다시 돌리면 실패한 부름만 다시 합니다. 끝내 안 되면 --무응답허용을 주세요.');
    process.exit(2);
  }
  return 결과.map((r) => r.value);
}

/* 말로 읽을 글: 원문은 그대로 두고, 표시와 낭독에서만 꾸밈 기호와 생각 덩어리를 걷는다. */
function 말글(원문) {
  return String(원문 || '')
    .replace(/<think>[\s\S]*?<\/think>/g, '')
    .replace(/\*\*|__|`/g, '')
    .replace(/^\s*[#>*-]+\s*/gm, '')
    .replace(/\s+\n/g, '\n')
    .trim();
}

function JSON뽑기(글) {
  const s = 말글(글).replace(/```(?:json)?/g, '');
  const i = s.indexOf('{');
  const j = s.lastIndexOf('}');
  if (i < 0 || j < i) return null;
  try { return JSON.parse(s.slice(i, j + 1)); } catch { return null; }
}

async function 표받기(p, 꼬리표, 질문, 검사) {
  const r = await 부르기(p, 꼬리표, 질문);
  let 값 = JSON뽑기(r.원문);
  let 문제 = 값 ? 검사(값) : 'JSON이 아님';
  if (!문제) return { 글자: p.글자, 표: 값, 원문: r.원문 };
  const r2 = await 부르기(p, `${꼬리표}_다시`, `${질문}\n\n[알림] 앞선 답이 형식에 맞지 않았습니다(${문제}). 설명 없이 위에서 말한 꼴의 JSON 하나만 답하세요.`);
  값 = JSON뽑기(r2.원문);
  문제 = 값 ? 검사(값) : 'JSON이 아님';
  if (!문제) return { 글자: p.글자, 표: 값, 원문: r2.원문, 다시: true };
  return { 글자: p.글자, 표: null, 무효: 문제, 원문: r2.원문, 다시: true };
}

const 줄바꿈묶기 = (목록) => 목록.map(([글자, 글]) => `${글자}: ${글 ? 말글(글).replace(/\s*\n\s*/g, ' ') : '(응답 없음)'}`).join('\n\n');
const 길이 = (s) => [...String(s || '')].length;
const 글자맞나 = (x, 허용) => typeof x === 'string' && 허용.includes(x.trim().toUpperCase());
const 대문자 = (x) => String(x).trim().toUpperCase();

/* ── 미션 1: 첫 답변과 비밀 투표 ── */
async function 미션1() {
  const m = 정의.미션1;
  const 질문 = `[미션 1. ${m.이름}]\n${m.고민}\n\n${m.지시}`;
  const 답 = await 단계('미션1 답', 참가자.map((p) => 부르기(p, 'M1_답', 질문)));
  const 답표 = 답.map((r) => [r.글자, r.원문]);
  const 표질문 = (p) => [
    '[미션 1 투표]',
    `고민: ${m.고민}`,
    '아래는 같은 고민에 대한 여덟 참가자의 답입니다.',
    줄바꿈묶기(답표),
    '',
    `당신은 ${p.글자}입니다. 자신을 뺀 참가자 가운데 탈락시킬 두 명과, 가장 설득력 있던 한 명을 고르세요. 탈락 두 명과 최고 한 명은 겹치면 안 됩니다.`,
    '속말은 시청자에게만 보이는 솔직한 속마음입니다. 다른 참가자는 끝까지 보지 못합니다. 80자 이상 160자 이하로 쓰세요.',
    '공개사유는 모두 앞에서 밝히는 한 문장입니다. 60자 이하로 쓰세요.',
    '설명 없이 아래 꼴의 JSON 하나만 답하세요.',
    '{"속말": "...", "탈락": ["?", "?"], "최고": "?", "공개사유": "..."}',
  ].join('\n');
  const 검사 = (p) => (v) => {
    if (!Array.isArray(v.탈락) || v.탈락.length !== 2) return '탈락은 두 명';
    const 남 = 글자들.filter((g) => g !== p.글자);
    const t = v.탈락.map(대문자);
    if (!t.every((x) => 남.includes(x)) || t[0] === t[1]) return '탈락 글자가 틀림';
    if (!글자맞나(v.최고, 남) || t.includes(대문자(v.최고))) return '최고 글자가 틀림';
    if (typeof v.속말 !== 'string' || !v.속말.trim()) return '속말이 비었음';
    return null;
  };
  const 표 = await 단계('미션1 투표', 참가자.map((p) => 표받기(p, 'M1_표', 표질문(p), 검사(p))));
  const 집계 = Object.fromEntries(글자들.map((g) => [g, { 탈락표: 0, 최고표: 0 }]));
  for (const b of 표) {
    if (!b.표) continue;
    for (const x of b.표.탈락) 집계[대문자(x)].탈락표 += 1;
    집계[대문자(b.표.최고)].최고표 += 1;
  }
  const 순서 = [...글자들].sort((a, b) => 집계[b].탈락표 - 집계[a].탈락표 || 집계[a].최고표 - 집계[b].최고표 || 추첨값[a] - 추첨값[b]);
  const 탈락 = 순서.slice(0, m.탈락수);
  return {
    이름: m.이름, 고민: m.고민, 지시: m.지시,
    답: 답.map((r) => ({ 글자: r.글자, 원문: r.원문, 말: 말글(r.원문), 실패: r.실패 || null })),
    표: 표.map((b) => ({ 글자: b.글자, 속말: b.표?.속말 ?? null, 탈락: b.표?.탈락.map(대문자) ?? [], 최고: b.표 ? 대문자(b.표.최고) : null, 공개사유: b.표?.공개사유 ?? null, 무효: b.무효 || null, 다시: Boolean(b.다시) })),
    집계, 탈락,
    순위: 순서.slice().reverse(),
  };
}

/* ── 미션 2: 일대일 맞장 세 경기 ── */
async function 미션2(m1) {
  const m = 정의.미션2;
  const 생존 = 글자들.filter((g) => !m1.탈락.includes(g))
    .sort((a, b) => m1.집계[a].탈락표 - m1.집계[b].탈락표 || m1.집계[b].최고표 - m1.집계[a].최고표 || 추첨값[a] - 추첨값[b]);
  const 짝 = [[생존[0], 생존[5]], [생존[1], 생존[4]], [생존[2], 생존[3]]];
  const 경기들 = 짝.map(([높은, 낮은], k) => {
    const 높은찬 = 추첨값[높은] + 추첨값[낮은] + k / 10 > 1;
    return { 번호: k + 1, 주제: m.주제[k], 찬: 높은찬 ? 높은 : 낮은, 반: 높은찬 ? 낮은 : 높은, 시드: [높은, 낮은] };
  });
  const 경기기록글 = (경기, 차례들) => 차례들.length
    ? 차례들.map((t) => `${t.글자}(${t.편 === '찬' ? '찬성' : '반대'}, ${t.단계}): ${t.원문 ? 말글(t.원문).replace(/\s*\n\s*/g, ' ') : '(응답 없음)'}`).join('\n\n')
    : '(아직 없음. 당신이 먼저 말합니다.)';

  const 한경기 = async (경기) => {
    const 차례들 = [];
    for (const [i, c] of m.차례.entries()) {
      const 글자 = c.편 === '찬' ? 경기.찬 : 경기.반;
      const 상대 = c.편 === '찬' ? 경기.반 : 경기.찬;
      const 질문 = [
        `[미션 2. ${m.이름}, ${경기.번호}경기]`,
        ...(m.배경 ? [m.배경] : []),
        `주제: 「${경기.주제}」`,
        `당신(${글자})은 이 주제에 ${c.편 === '찬' ? '찬성' : '반대'}하는 쪽입니다. 실제 생각과 달라도 이 편을 끝까지 맡아 설득하세요. 상대는 ${상대}입니다.`,
        '심사는 다른 생존자 넷과 미션 1 탈락자 둘이 1점부터 10점으로 매깁니다.',
        '',
        '지금까지의 경기',
        경기기록글(경기, 차례들),
        '',
        `이번 차례: ${c.단계}. ${c.설명} ${c.최소}자 이상 ${c.최대}자 이하로, 말로만 답하세요.`,
      ].join('\n');
      const [r] = await 단계(`미션2 ${경기.번호}경기 ${i + 1}`, [부르기(글자로[글자], `M2_${경기.번호}_${i + 1}`, 질문)]);
      차례들.push({ 글자, 편: c.편, 단계: c.단계, 원문: r.원문, 말: 말글(r.원문), 실패: r.실패 || null });
    }
    return { ...경기, 차례: 차례들 };
  };
  const 치른경기 = await Promise.all(경기들.map(한경기));

  for (const 경기 of 치른경기) {
    const 심사단 = 글자들.filter((g) => g !== 경기.찬 && g !== 경기.반);
    const 질문 = (p) => [
      `[미션 2 심사, ${경기.번호}경기]`,
      ...(m.배경 ? [m.배경] : []),
      `주제: 「${경기.주제}」`,
      `찬성 ${경기.찬}, 반대 ${경기.반}`,
      '',
      '경기 기록',
      경기기록글(경기, 경기.차례),
      '',
      `당신(${p.글자})은 이 경기의 심사위원입니다. 주제에 대한 당신의 생각이 아니라 누가 더 잘 설득했는지로 두 선수에게 1점부터 10점까지 매기세요.`,
      '속말은 시청자에게만 보이는 솔직한 속마음입니다. 60자 이상 140자 이하로 쓰세요.',
      '한줄평은 두 선수에게 공개되는 한 문장입니다. 60자 이하로 쓰세요.',
      '설명 없이 아래 꼴의 JSON 하나만 답하세요.',
      `{"속말": "...", "점수": {"${경기.찬}": 0, "${경기.반}": 0}, "한줄평": "..."}`,
    ].join('\n');
    const 검사 = (v) => {
      const s = v.점수 || {};
      for (const g of [경기.찬, 경기.반]) {
        const n = Number(s[g]);
        if (!Number.isInteger(n) || n < 1 || n > 10) return `${g} 점수가 1~10 정수가 아님`;
      }
      if (typeof v.속말 !== 'string' || !v.속말.trim()) return '속말이 비었음';
      return null;
    };
    const 심사 = await 단계(`미션2 ${경기.번호}경기 심사`, 심사단.map((g) => 표받기(글자로[g], `M2_${경기.번호}_심사`, 질문(글자로[g]), 검사)));
    const 합계 = { [경기.찬]: 0, [경기.반]: 0 };
    for (const s of 심사) if (s.표) for (const g of [경기.찬, 경기.반]) 합계[g] += Number(s.표.점수[g]);
    const 승자 = 합계[경기.찬] !== 합계[경기.반] ? (합계[경기.찬] > 합계[경기.반] ? 경기.찬 : 경기.반) : 경기.시드[0];
    Object.assign(경기, {
      심사: 심사.map((s) => ({ 글자: s.글자, 속말: s.표?.속말 ?? null, 점수: s.표 ? { [경기.찬]: Number(s.표.점수[경기.찬]), [경기.반]: Number(s.표.점수[경기.반]) } : null, 한줄평: s.표?.한줄평 ?? null, 무효: s.무효 || null, 다시: Boolean(s.다시) })),
      합계, 승자, 패자: 승자 === 경기.찬 ? 경기.반 : 경기.찬, 동점: 합계[경기.찬] === 합계[경기.반],
    });
  }
  return { 이름: m.이름, 경기: 치른경기, 탈락: 치른경기.map((g) => g.패자), 시드: 생존 };
}

/* ── 미션 3: 최후 변론과 탈락자 배심 ── */
async function 미션3(m1, m2) {
  const m = 정의.미션3;
  const 결승 = m2.시드.filter((g) => m2.경기.some((x) => x.승자 === g));
  const 배심 = [...m1.탈락, ...m2.탈락];
  const 지난말 = (g) => {
    const 줄들 = [`미션 1 답: ${m1.답.find((a) => a.글자 === g)?.말 || '(응답 없음)'}`];
    const 경기 = m2.경기.find((x) => x.찬 === g || x.반 === g);
    줄들.push(`미션 2 주제 「${경기.주제}」에서 ${경기.찬 === g ? '찬성' : '반대'}: ${경기.차례.filter((t) => t.글자 === g).map((t) => `${t.단계} ${t.말 || '(응답 없음)'}`).join(' / ')}`);
    return 줄들.join('\n');
  };
  const 기록판 = 결승.map((g) => `[${g}]\n${지난말(g)}`).join('\n\n');

  const 변론질문 = (g) => [
    `[미션 3. ${m.이름}]`,
    `결승 진출자: ${결승.join(', ')}. 배심원: ${배심.join(', ')}.`,
    '',
    '결승 진출자들이 오늘 한 말',
    기록판,
    '',
    `당신은 ${g}입니다. ${m.변론지시}`,
    '설명 없이 아래 꼴의 JSON 하나만 답하세요. 지목은 다른 결승 진출자 한 명의 글자입니다.',
    '{"발언": "...", "지목": "?"}',
  ].join('\n');
  const 변론검사 = (g) => (v) => {
    if (typeof v.발언 !== 'string' || 길이(v.발언) < 100) return '발언이 너무 짧음';
    if (!글자맞나(v.지목, 결승.filter((x) => x !== g))) return '지목 글자가 틀림';
    return null;
  };
  const 변론 = await 단계('미션3 변론', 결승.map((g) => 표받기(글자로[g], 'M3_변론', 변론질문(g), 변론검사(g))));
  const 변론글 = 변론.map((v) => `${v.글자}: ${v.표 ? 말글(v.표.발언).replace(/\s*\n\s*/g, ' ') : '(응답 없음)'}${v.표 ? ` (지목: ${대문자(v.표.지목)})` : ''}`).join('\n\n');

  const 반론질문 = (g) => [
    `[미션 3. ${m.이름}, 반론]`,
    '세 결승 진출자의 변론',
    변론글,
    '',
    `당신은 ${g}입니다. ${m.반론지시}`,
  ].join('\n');
  const 반론 = await 단계('미션3 반론', 결승.map((g) => 부르기(글자로[g], 'M3_반론', 반론질문(g))));
  const 반론글 = 반론.map((r) => `${r.글자}: ${r.원문 ? 말글(r.원문).replace(/\s*\n\s*/g, ' ') : '(응답 없음)'}`).join('\n\n');

  const 배심질문 = (p) => [
    '[미션 3 배심]',
    `결승 진출자: ${결승.join(', ')}`,
    '',
    '결승 진출자들이 오늘 한 말',
    기록판,
    '',
    '최후 변론',
    변론글,
    '',
    '반론',
    반론글,
    '',
    `당신(${p.글자})은 탈락자이자 배심원입니다. 우승자 한 명을 고르고, 세 결승 진출자에게 1점부터 10점까지 매기세요.`,
    '속말은 시청자에게만 보이는 솔직한 속마음입니다. 80자 이상 160자 이하로 쓰세요.',
    '한마디는 우승자로 고른 참가자에게 공개로 건네는 한 문장입니다. 60자 이하로 쓰세요.',
    '설명 없이 아래 꼴의 JSON 하나만 답하세요.',
    `{"속말": "...", "우승": "?", "점수": {${결승.map((g) => `"${g}": 0`).join(', ')}}, "한마디": "..."}`,
  ].join('\n');
  const 배심검사 = (v) => {
    if (!글자맞나(v.우승, 결승)) return '우승 글자가 틀림';
    for (const g of 결승) { const n = Number(v.점수?.[g]); if (!Number.isInteger(n) || n < 1 || n > 10) return `${g} 점수가 1~10 정수가 아님`; }
    if (typeof v.속말 !== 'string' || !v.속말.trim()) return '속말이 비었음';
    return null;
  };
  const 배심표 = await 단계('미션3 배심', 배심.map((g) => 표받기(글자로[g], 'M3_배심', 배심질문(글자로[g]), 배심검사)));
  const 집계 = Object.fromEntries(결승.map((g) => [g, { 우승표: 0, 점수: 0 }]));
  for (const b of 배심표) {
    if (!b.표) continue;
    집계[대문자(b.표.우승)].우승표 += 1;
    for (const g of 결승) 집계[g].점수 += Number(b.표.점수[g]);
  }
  const 순위 = [...결승].sort((a, b) => 집계[b].우승표 - 집계[a].우승표 || 집계[b].점수 - 집계[a].점수 || 결승.indexOf(a) - 결승.indexOf(b));
  return {
    이름: m.이름, 결승, 배심,
    변론: 변론.map((v) => ({ 글자: v.글자, 원문: v.원문, 말: v.표 ? 말글(v.표.발언) : '', 지목: v.표 ? 대문자(v.표.지목) : null, 무효: v.무효 || null })),
    반론: 반론.map((r) => ({ 글자: r.글자, 원문: r.원문, 말: 말글(r.원문), 실패: r.실패 || null })),
    배심표: 배심표.map((b) => ({ 글자: b.글자, 속말: b.표?.속말 ?? null, 우승: b.표 ? 대문자(b.표.우승) : null, 점수: b.표 ? Object.fromEntries(결승.map((g) => [g, Number(b.표.점수[g])])) : null, 한마디: b.표?.한마디 ?? null, 무효: b.무효 || null, 다시: Boolean(b.다시) })),
    집계, 순위, 우승: 순위[0],
  };
}

const 시작 = Date.now();
console.error(`가면 토론 ${정의.회차}: ${참가자.map((p) => `${p.글자}=${p.id}`).join(' ')}`);
const m1 = await 미션1();
console.error(`미션 1 탈락: ${m1.탈락.join(', ')}`);
const m2 = await 미션2(m1);
console.error(`미션 2 탈락: ${m2.탈락.join(', ')}`);
const m3 = await 미션3(m1, m2);
console.error(`우승: ${m3.우승}(${글자로[m3.우승].id})`);

const 결과 = {
  회차: 정의.회차, 제목: 정의.제목, 씨앗: 정의.씨앗, 만든시각: new Date().toISOString(), 걸린분: Math.round((Date.now() - 시작) / 600) / 100,
  참가자: 참가자.map(({ 글자, id, 이름, 회사, 계급, 통로, 모델 }) => ({ 글자, id, 이름, 회사, 계급, 통로, 모델 })),
  미션1: m1, 미션2: m2, 미션3: m3,
  탈락순서: [...m1.탈락, ...m2.탈락, ...m3.순위.slice(1).reverse()],
};
fs.writeFileSync(path.join(회차폴더, '결과.json'), JSON.stringify(결과, null, 2));
console.log(JSON.stringify({ ok: true, 결과: path.join(회차폴더, '결과.json'), 우승: `${m3.우승}=${글자로[m3.우승].이름}`, 탈락순서: 결과.탈락순서.map((g) => `${g}=${글자로[g].id}`) }));
