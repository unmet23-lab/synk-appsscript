#!/usr/bin/env node
'use strict';
/**
 * 크레딧 작업 「자기개선」 — SYNK 무인 RSI(재귀적 자기 개선) 실행기(2026-12-01, 설계 관문 v2 2026-12-02).
 *
 * - 매일 03:40 KST 사전확인(AI 없음): 단일 origin/master SHA 기준 시스템 건강 스냅샷 저장, 수동 되돌림 감지,
 *   7~9일 지난 자동 고침의 실측 검증 및 악화 시 자동 되돌리기.
 * - 매주 수요일·일요일(또는 SYNK_RSI_FORCE_RUN=1): 만료 예정 무료 API 크레딧(`구독대체: false`)으로 격리 사본에서 근거 있는 문서 정리(doc-diet) 수행,
 *   정적 관문 → 타사 교차 검수(GPT·카본) → 고정 격리 시험 → 빨리감기 올리기 후 전후 결과와 큰 재설계 제안(최대 2건)을 아침 보고로 전달한다.
 *
 *   node tools/크레딧실행.js 작업 자기개선
 *   node tools/크레딧작업/자기개선.js 마른실행 [--오늘 YYYY-MM-DD]
 *   node tools/크레딧작업/자기개선.js 되돌리기 <커밋> [--실행]
 */
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');

const 알림고침 = require('./알림고침.js');
const 알림관문 = require('../lib/알림고침관문.js');
const 클로드키 = require('../lib/클로드키.js');
const 자기관문 = require('../lib/자기개선관문.js');
const 시스템건강 = require('../시스템건강.js');
const 헤르메스보내기 = require('../lib/헤르메스보내기.js');
const 자기개선동기 = require('./자기개선동기.js');

const 루트 = path.resolve(__dirname, '..', '..');
const 하루ms = 24 * 3600000;
const 잠금ms = 6 * 60 * 60 * 1000;
const 기록꼴 = /^\d{12}-[0-9a-f]{6}$/;
const 텔레그램대상 = 'telegram:6017495834';

function 기본RSI방() {
  return process.env.SYNK_RSI_DIR
    || path.join(process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local'), 'synk', 'rsi');
}

function 기본시도방() {
  return process.env.SYNK_RSI_WORK
    || path.join(process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local'), 'synk', '자기개선작업');
}

function 헤르메스실행파일() {
  return path.join(process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local'), 'hermes', 'bin', 'hermes.exe');
}

function JSON읽기(파일) {
  try { return JSON.parse(fs.readFileSync(파일, 'utf8')); } catch { return null; }
}

function JSON쓰기(파일, 값) {
  fs.mkdirSync(path.dirname(파일), { recursive: true });
  const 임시 = `${파일}.${process.pid}.tmp`;
  fs.writeFileSync(임시, JSON.stringify(값, null, 2) + '\n');
  fs.renameSync(임시, 파일);
}

function JSONL덧붙이기(파일, 값) {
  fs.mkdirSync(path.dirname(파일), { recursive: true });
  fs.appendFileSync(파일, `${JSON.stringify(값)}\n`, 'utf8');
}

function JSON뽑기(글) {
  const s = String(글 || ''), 처음 = s.indexOf('{'), 끝 = s.lastIndexOf('}');
  if (처음 < 0 || 끝 <= 처음) throw new Error('마지막 답에 JSON이 없다');
  return JSON.parse(s.slice(처음, 끝 + 1));
}

const KST시각 = (때) => new Date(new Date(때).getTime() + 9 * 3600000);
const KST날 = (때) => KST시각(때).toISOString().slice(0, 10);
const KST요일 = (때) => KST시각(때).getUTCDay(); // 0=일, 3=수
const 지금글 = (때) => KST시각(때).toISOString().slice(0, 16).replace(/[-:T]/g, '');

function 공용작업본() {
  if (process.env.SYNK_RSI_COMMON) return path.resolve(process.env.SYNK_RSI_COMMON);
  try { return require('../lib/공용작업본.js').공용작업본(루트); } catch { return 루트; }
}

function 기록들(실행방) {
  let 이름들 = [];
  try { 이름들 = fs.readdirSync(실행방).filter((x) => 기록꼴.test(x)); } catch { return []; }
  return 이름들.sort().reverse().slice(0, 80)
    .map((id) => ({ id, ...(JSON읽기(path.join(실행방, id, '기록.json')) || {}) }))
    .filter((x) => x.version === 1);
}

// 멈춤.json의 되돌리기 맞추기 목록. 대기(다른 회차가 도는 중이라 기록 맞추기를 미룬 것)와 진행(올리는 중인 수동 되돌리기)이다.
const 멈춤목록열쇠 = Object.freeze(['대기수동되돌림', '진행수동되돌림']);

/**
 * 멈춤.json을 읽고 고치는 일은 모두 이 잠금 안에서 한다. PC 앱(desktop/src/rsi-health.cjs)의 「다시 켜기」와 같은 잠금이다:
 * 멈춤.json.lock을 wx로 만들고 30ms씩 50번까지 기다리며, 끝나면 내 잠금만 지운다. 30초 넘은 잠금은 적힌 프로세스가 끝났을 때만
 * 회수 잠금(.reclaim) 안에서 치우고 곧바로 새로 쥔다(자기개선동기.파일잠금실행).
 */
function 멈춤잠금실행(RSI방, fn) {
  return 자기개선동기.파일잠금실행(path.join(RSI방, '멈춤.json.lock'), fn);
}

/** 멈춤.json이 올리는 중인 수동 되돌리기 때문에만 만든 파일인가(진짜 멈춤 까닭이 아직 없다) */
function 진행만의멈춤(RSI방) {
  return JSON읽기(path.join(RSI방, '멈춤.json'))?.진행으로만듦 === true;
}

/**
 * 멈춤.json에 까닭을 쓴다(잠금 안). 되돌리기 대기 · 진행 목록은 지우지 않고 옮겨 둔다.
 * 없을때만이면 진짜 멈춤이 이미 있을 때 덮지 않는다(올리는 중인 수동 되돌리기 때문에만 만든 파일은 없는 것으로 본다).
 */
function 멈춤기록(RSI방, 값, { 없을때만 = false } = {}) {
  return 멈춤잠금실행(RSI방, () => {
    const 파일 = path.join(RSI방, '멈춤.json');
    const 있음 = fs.existsSync(파일);
    const 기존 = 있음 ? JSON읽기(파일) : null;
    if (없을때만 && 있음 && 기존?.진행으로만듦 !== true) return false;
    const 남김 = {};
    for (const 열쇠 of 멈춤목록열쇠) if (Array.isArray(기존?.[열쇠]) && 기존[열쇠].length) 남김[열쇠] = 기존[열쇠];
    JSON쓰기(파일, { ...값, ...남김 });
    return true;
  });
}

function 멈출까(RSI방) {
  if (fs.existsSync(path.join(RSI방, '꺼둠'))) return '꺼둠';
  if (fs.existsSync(path.join(RSI방, '멈춤.json'))) {
    const v = JSON읽기(path.join(RSI방, '멈춤.json'));
    return `멈춤 — ${시스템건강.다듬기(v?.까닭 || '이전 자동 개선이 되돌려져 멈춤', 80)}`;
  }
  return '';
}

function 기본알림보내기(글) {
  const 정리 = 시스템건강.다듬기(글, 3800)
    .replace(/\[\[(?:as_document|audio_as_voice)\]\]/gi, ' ')
    .replace(/MEDIA:/gi, 'MEDIA :');
  return 헤르메스보내기.보내기(헤르메스실행파일(), 텔레그램대상, 정리);
}

function 하루한번알림(RSI방, 열쇠, 글, 지금, 보내기) {
  const 파일 = path.join(RSI방, '알림이력.json');
  const 이력 = JSON읽기(파일) || {};
  const 오늘 = KST날(지금);
  if (이력[열쇠] === 오늘) return false;
  try {
    const res = 보내기(글);
    if (res === false || (res && res.ok === false)) return false;
    이력[열쇠] = 오늘;
    JSON쓰기(파일, 이력);
    return true;
  } catch { return false; }
}

function 교훈기록(RSI방, 항목) {
  const 파일 = path.join(RSI방, 'lessons.jsonl');
  const 기존 = 최근교훈들(RSI방, 200);
  if (항목.커밋 && 기존.some((x) => x.커밋 === 항목.커밋)) return false;
  if (항목.원본커밋 && 기존.some((x) => x.원본커밋 === 항목.원본커밋)) return false;
  JSONL덧붙이기(파일, 항목);
  return true;
}

/**
 * lessons.jsonl 쓰기가 실패해도 되돌림 상태 저장과 알림을 막지 않는다(GD11) → 성공이면 { 성공: true, 신규 }, 실패면 { 성공: false }.
 * 교훈기록은 커밋 · 원본커밋으로 겹침을 거르므로 같은 항목을 다시 써도 한 줄만 남는다.
 */
function 교훈안전기록(RSI방, 항목, 쓰기 = 교훈기록) {
  try {
    const 신규 = 쓰기(RSI방, 항목);
    return { 성공: true, 신규: 신규 !== false };
  } catch {
    return { 성공: false };
  }
}

/** 기록.json에 남길 교훈 칸. 실패하면 다음 사전확인이 그대로 다시 쓰도록 항목을 함께 남기고, 성공하면 남은 항목을 지운다(undefined는 JSON에 쓰지 않는다). */
function 교훈칸(결과, 항목) {
  return 결과?.성공 ? { 교훈기록됨: true, 교훈항목: undefined } : { 교훈기록됨: false, 교훈항목: 항목 };
}

/** 교훈 기록 여부에 맞춘 알림 끝말. 교훈기록됨이 false일 때만 다음 회차 재시도로 정직하게 알린다. */
function 교훈알림말(기록됨, 남긴말 = '교훈 기록에 남겼습니다.') {
  return 기록됨 === false ? '교훈 기록 저장은 다음 회차에 다시 시도합니다.' : 남긴말;
}

/** 교훈기록됨: false로 남은 실행 기록에서 다시 쓸 교훈 항목. 남겨 둔 교훈항목이 없으면 기록 칸으로 다시 만든다. */
function 교훈항목복원(r) {
  if (r?.교훈항목 && typeof r.교훈항목 === 'object' && !Array.isArray(r.교훈항목)) return r.교훈항목;
  if (r?.상태 === '수동되돌림') {
    return {
      때: r.되돌림?.때 || r.판정때 || new Date().toISOString(),
      종류: r.종류 || 'doc-diet',
      경로들: r.경로들 || [],
      걸린기준: '수동 되돌림(사람 취소)',
      변화: {},
      커밋: r.되돌림?.커밋 || null,
      원본커밋: r.커밋 || null,
    };
  }
  return {
    때: r?.판정때 || new Date().toISOString(),
    종류: r?.종류 || 'doc-diet',
    경로들: r?.경로들 || [],
    걸린기준: r?.되돌림사유 || r?.판정까닭 || '7일 실측 악화로 자동 되돌리기',
    변화: r?.판정변화 || {},
    커밋: r?.자동되돌림커밋 || null,
    원본커밋: r?.커밋 || null,
  };
}

function 살아있나(pid) {
  if (!Number.isSafeInteger(pid) || pid <= 0) return false;
  try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; }
}

function 커밋조상판정(공용, 조상커밋, 대상참조) {
  if (!/^[0-9a-f]{40}$/i.test(조상커밋 || '') || !대상참조) return '모름';
  const 있음1 = spawnSync('git', ['cat-file', '-e', 조상커밋], { cwd: 공용, windowsHide: true }).status;
  if (있음1 === 1) return '안 품음';
  if (있음1 !== 0) return '모름';
  const 있음2 = spawnSync('git', ['cat-file', '-e', 대상참조], { cwd: 공용, windowsHide: true }).status;
  if (있음2 !== 0) return '모름';
  const 품 = spawnSync('git', ['merge-base', '--is-ancestor', 조상커밋, 대상참조], { cwd: 공용, windowsHide: true }).status;
  return 품 === 0 ? '품음' : 품 === 1 ? '안 품음' : '모름';
}

/**
 * 끊긴 앞 시도의 올릴커밋들 및 되돌릴커밋들을 origin/master와 대조해 상태를 닫는다.
 */
function 올림맞추기({ RSI방 = null, 실행방, 공용, 지금, 받기 = true, git = 알림관문.git, 알림 = null, 교훈쓰기 = 교훈기록 }) {
  const 때 = new Date(지금).toISOString();
  let 원격머리 = null;
  try {
    if (받기) git(공용, ['fetch', '-q', 'origin', 'master'], { 한도ms: 300000 });
    const rev = spawnSync('git', ['rev-parse', '--verify', 'refs/remotes/origin/master^{commit}'], { cwd: 공용, encoding: 'utf8', windowsHide: true });
    if (rev.status === 0) 원격머리 = rev.stdout.trim();
    else if (받기) return { 됨: false, 이유: 'origin/master 커밋을 확인하지 못했다' };
  } catch {
    return { 됨: false, 이유: 'origin/master를 받지 못해 이전 시도 상태를 확인하지 못했다' };
  }

  const 맞출 = 기록들(실행방).filter((r) => {
    const 미결올림 = ['도는 중', '끊김', '못 고침'].includes(r.상태) && !r.올림확인 && Array.isArray(r.올릴커밋들) && r.올릴커밋들.length;
    const 미결되돌림 = (r.상태 === '되돌리는중' || r.상태 === '되돌림중단' || (r.상태 === '되돌리기실패' && !r.자동되돌림커밋)) && Array.isArray(r.되돌릴커밋들) && r.되돌릴커밋들.length;
    return (미결올림 || 미결되돌림) && (r.상태 !== '도는 중' || !살아있나(r.pid));
  });
  if (!맞출.length) return { 됨: true, 맞춤: 0, 원격머리 };

  const 판정 = (C) => 커밋조상판정(공용, C, 'refs/remotes/origin/master');
  const 커밋시각조회 = (C) => {
    try {
      const r = spawnSync('git', ['log', '-1', '--format=%cI', C], { cwd: 공용, encoding: 'utf8', windowsHide: true });
      return r.status === 0 ? (r.stdout.trim() || null) : null;
    } catch { return null; }
  };

  let 맞춤 = 0;
  for (const r of 맞출) {
    const { id, ...값 } = r;
    if (r.상태 === '되돌리는중' || r.상태 === '되돌림중단' || r.상태 === '되돌리기실패') {
      const 판들 = r.되돌릴커밋들.map((x) => [x?.커밋, 판정(x?.커밋)]);
      const 품은 = 판들.find(([, p]) => p === '품음')?.[0];
      if (!품은 && 판들.some(([, p]) => p === '모름')) return { 됨: false, 이유: `되돌림 시도(${id}) git 오류`, 맞춤, 원격머리 };
      if (품은) {
        const 사유 = 값.되돌림사유 || '7일 실측 악화로 자동 되돌리기(복구 확인)';
        if (RSI방) {
          const 멈춤파일 = path.join(RSI방, '멈춤.json');
          // 이 시도 때문에 멈췄으면 푼다. 되돌리기 대기 · 진행이 남아 있으면 멈춤 까닭과 시도만 걷어 내고 그 목록은 맞출 때까지 남긴다.
          // 잠금을 쥐지 못하면 실행 기록을 닫지 않고 넘긴다. 다음 회차가 이 시도를 다시 맞추며 멈춤을 푼다
          try {
            멈춤잠금실행(RSI방, () => {
              const v = JSON읽기(멈춤파일);
              if (v?.시도 !== id) return;
              const 남은 = Object.fromEntries(멈춤목록열쇠.filter((열쇠) => Array.isArray(v[열쇠]) && v[열쇠].length).map((열쇠) => [열쇠, v[열쇠]]));
              if (Object.keys(남은).length) JSON쓰기(멈춤파일, { 까닭: '수동 되돌리기를 맞추는 중', 진행으로만듦: true, ...남은 });
              else fs.rmSync(멈춤파일, { force: true });
            });
          } catch { continue; }
        }
        // 교훈을 먼저 쓰고 그 결과를 기록에 함께 남긴다. 쓰기가 실패해도 되돌림 상태는 닫고, 다음 사전확인이 교훈을 다시 쓴다(GD11)
        const 교훈항목 = {
          때,
          종류: r.종류 || 'doc-diet',
          경로들: r.경로들 || [],
          걸린기준: 사유,
          변화: 값.판정변화 || {},
          커밋: 품은,
          원본커밋: r.커밋 || null,
        };
        const 교훈 = RSI방 ? 교훈안전기록(RSI방, 교훈항목, 교훈쓰기) : null;
        JSON쓰기(path.join(실행방, id, '기록.json'), {
          ...값, 상태: '되돌림', 자동되돌림커밋: 품은, 판정때: 때, 판정까닭: 값.판정까닭 || 사유,
          ...(교훈 ? 교훈칸(교훈, 교훈항목) : {}),
        });
        if (RSI방 && 알림 && r.커밋) {
          하루한번알림(RSI방, `자동되돌림-${id}`,
            `[SYNK 자기 개선 자동 되돌리기] 중단됐던 되돌리기(${r.커밋.slice(0, 8)})가 원격에 반영된 것을 확인해 ${교훈?.성공 === false ? `상태를 마무리했습니다. ${교훈알림말(false)}` : '상태를 마무리하고 교훈 기록에 남겼습니다.'}`,
            지금, 알림);
        }
        맞춤++;
      } else if (r.상태 === '되돌림중단') {
        JSON쓰기(path.join(실행방, id, '기록.json'), { ...값, 상태: '올림' });
        맞춤++;
      } else if (r.되돌림확인?.결과 === '안 올라감') {
        // GD6/CD1: 이미 원격 미반영으로 닫힌 실패 회차는 새 원격 증거가 생길 때만 재개하며 멈춤·알림을 반복하지 않는다
        continue;
      } else {
        JSON쓰기(path.join(실행방, id, '기록.json'), {
          ...값,
          상태: '되돌리기실패',
          판정때: 때,
          판정까닭: 값.판정까닭 || 'push 확인 전 중단됐고 origin에 반영되지 않았다',
          되돌림확인: { 결과: '안 올라감', 때 },
          중단필요: true,
          멈춤기록됨: false,
        });
        if (RSI방) {
          멈춤기록(RSI방, { 까닭: '중단된 자동 되돌리기가 origin에 반영되지 않았다', 시도: id, 커밋: r.커밋 || null, 때 }, { 없을때만: true });
        }
        if (RSI방 && fs.existsSync(path.join(RSI방, '멈춤.json'))) {
          JSON쓰기(path.join(실행방, id, '기록.json'), { ...JSON읽기(path.join(실행방, id, '기록.json')), 멈춤기록됨: true });
        }
        if (RSI방 && 알림) {
          하루한번알림(RSI방, `되돌리기실패-${id}`,
            `[SYNK 자기 개선 확인 필요] 중단됐던 되돌리기(${(r.커밋 || id).slice(0, 8)})가 원격에 반영되지 않아 무인 개선을 멈췄습니다. 확인 후 수동으로 점검해 주세요.`,
            지금, 알림);
        }
      }
      continue;
    }

    const 판들 = r.올릴커밋들.map((x) => [x?.커밋, 판정(x?.커밋)]);
    const 품은 = 판들.find(([, p]) => p === '품음')?.[0];
    if (!품은 && 판들.some(([, p]) => p === '모름')) return { 됨: false, 이유: `시도(${id}) origin 대조 실패`, 맞춤, 원격머리 };
    if (품은) {
      const { 다시: _다시, ...남김 } = 값;
      const 품은항목 = (r.올릴커밋들 || []).find((x) => x?.커밋 === 품은);
      const 반영시각 = r.반영시각 || 품은항목?.때 || 커밋시각조회(품은) || null;
      JSON쓰기(path.join(실행방, id, '기록.json'), {
        ...남김,
        상태: '올림',
        커밋: 품은,
        끝: 반영시각 || r.끝 || 때,
        ...(반영시각 ? { 반영시각 } : {}),
        바이트같음: true,
      });
      if (RSI방 && 알림) {
        하루한번알림(RSI방, `올림복구-${id}`,
          `[SYNK 자기 개선 복구 확인] 중단됐던 개선 커밋(${품은.slice(0, 8)})이 origin에 반영된 것을 확인해 관찰 상태로 복구했습니다. 정리 경로: ${(r.경로들 || []).join(', ') || '기록 확인'} / 되돌리기: node tools/크레딧작업/자기개선.js 되돌리기 ${품은.slice(0, 8)} --실행`,
          지금, 알림);
      }
      맞춤++;
    } else {
      JSON쓰기(path.join(실행방, id, '기록.json'), {
        ...값,
        ...(r.상태 === '도는 중' ? { 상태: '끊김', 끝: 때, 다시: true } : {}),
        올림확인: { 결과: '안 올라감', 때 },
      });
    }
  }
  return { 됨: true, 맞춤, 원격머리 };
}

/**
 * 유호님이 수동으로 되돌린 커밋을 감지해 멈춘다.
 * 자기 자동 되돌림 커밋(`자동되돌림커밋`, `되돌릴커밋들`)은 수동 되돌림으로 오인하지 않는다.
 */
function 되돌림보기({ RSI방, 실행방, 공용, git = 알림관문.git, 교훈쓰기 = 교훈기록 }) {
  const 감시상태 = new Set(['올림', '유지', '되돌리기실패', '되돌림중단', '미검증종료']);
  for (const r of 기록들(실행방)) {
    if (!감시상태.has(r.상태) || r.되돌림 || !/^[0-9a-f]{40}$/.test(r.커밋 || '')) continue;
    const 자기되돌림 = new Set([r.자동되돌림커밋, ...(r.되돌릴커밋들 || []).map((x) => x?.커밋)].filter(Boolean));
    let 찾음 = '';
    try {
      찾음 = git(공용, ['log', '--format=%H', '--fixed-strings', `--grep=This reverts commit ${r.커밋}`, 'refs/remotes/origin/master']).toString('utf8').trim();
    } catch { 찾음 = ''; }
    const 표준줄식 = new RegExp(`^This reverts commit ${r.커밋}\\.?$`, 'm');
    let 수동커밋 = '';
    for (const h of 찾음.split(/\s+/).filter((x) => x && !자기되돌림.has(x))) {
      try {
        const 본문 = git(공용, ['log', '-1', '--format=%B', h]).toString('utf8');
        if (!표준줄식.test(본문)) continue;
        if (Array.isArray(r.경로들) && r.경로들.length) {
          const 바뀜 = git(공용, ['diff-tree', '--no-commit-id', '--name-only', '-r', h]).toString('utf8').split(/\r?\n/).filter(Boolean);
          if (!바뀜.some((p) => r.경로들.includes(p))) continue;
        }
        수동커밋 = h;
        break;
      } catch { /* 다음 후보 */ }
    }
    if (!수동커밋 && r.바탕blob && r.후blob && Array.isArray(r.경로들) && r.경로들.length && 커밋조상판정(공용, r.커밋, 'refs/remotes/origin/master') === '품음') {
      try {
        const 고친경로들 = r.경로들.filter((p) => r.바탕blob[p] && r.후blob[p] && r.바탕blob[p] !== r.후blob[p]);
        const 전부원복 = 고친경로들.length > 0 && 고친경로들.every((p) => git(공용, ['rev-parse', `refs/remotes/origin/master:${p}`]).toString('utf8').trim() === r.바탕blob[p]);
        if (전부원복) {
          const 이력들 = git(공용, ['log', '--format=%H', `${r.커밋}..refs/remotes/origin/master`, '--', ...고친경로들]).toString('utf8').trim().split(/\s+/);
          수동커밋 = 이력들.find((h) => h && !자기되돌림.has(h)) || '';
        }
      } catch { /* 모의 git 등 무시 */ }
    }
    if (!수동커밋) continue;
    const 때 = new Date().toISOString();
    const { id, ...값 } = r;
    멈춤기록(RSI방, { 까닭: '자동 개선 커밋이 수동으로 되돌려졌다', 시도: id, 커밋: r.커밋, 되돌린커밋: 수동커밋, 때 });
    const 교훈항목 = {
      때,
      종류: r.종류 || 'doc-diet',
      경로들: r.경로들 || [],
      걸린기준: '수동 되돌림(사람 취소)',
      변화: {},
      커밋: 수동커밋,
      원본커밋: r.커밋,
    };
    const 교훈 = 교훈안전기록(RSI방, 교훈항목, 교훈쓰기);
    JSON쓰기(path.join(실행방, id, '기록.json'), { ...값, 상태: '수동되돌림', 되돌림: { 커밋: 수동커밋, 때 }, ...교훈칸(교훈, 교훈항목) });
    return true;
  }
  return false;
}

function 남은것치우기({ RSI방, 실행방, 시도방, 공용, 지금 }) {
  for (const r of 기록들(실행방)) {
    if (r.상태 === '도는 중' && +지금 - Date.parse(r.시작) > 7 * 3600000) {
      const { id, ...값 } = r;
      JSON쓰기(path.join(실행방, id, '기록.json'), { ...값, 상태: '끊김', 끝: new Date(지금).toISOString(), 다시: true });
    }
  }
  let 폴더들 = [];
  const rev폴더꼴 = /^(?:\d{12}(?:-[0-9a-f]{6})?-(?:rev|snap)|manual-rev-\d+)$/;
  try { 폴더들 = fs.readdirSync(시도방).filter((x) => 기록꼴.test(x) || rev폴더꼴.test(x)); } catch { 폴더들 = []; }
  const 내RSI = path.resolve(RSI방);
  for (const id of 폴더들) {
    const 경로 = path.join(시도방, id);
    const 소유 = JSON읽기(path.join(경로, '.rsi-owner.json'));
    if (!소유?.rsiDir || path.resolve(소유.rsiDir) !== 내RSI || 살아있나(소유.pid)) continue;
    if (기록꼴.test(id) && JSON읽기(path.join(실행방, id, '기록.json'))?.상태 === '도는 중') continue;
    try { 알림관문.git(공용, ['worktree', 'remove', '--force', path.join(경로, '올리기')]); } catch { /* 없음 */ }
    try { 알림관문.git(공용, ['worktree', 'remove', '--force', path.join(경로, '되돌리기')]); } catch { /* 없음 */ }
    try { 알림관문.git(공용, ['worktree', 'remove', '--force', path.join(경로, 'snap')]); } catch { /* 없음 */ }
    try { fs.rmSync(경로, { recursive: true, force: true, maxRetries: 3 }); } catch { /* 다음 회차 */ }
  }
  try { 알림관문.git(공용, ['worktree', 'prune']); } catch { /* 무시 */ }
  try {
    const 방 = path.join(RSI방, '.표'), 오늘 = KST날(지금);
    for (const x of fs.readdirSync(방)) {
      const m = /^날-(\d{4}-\d\d-\d\d)$/.exec(x);
      if (m && Date.parse(오늘) - Date.parse(m[1]) > 30 * 하루ms) fs.rmSync(path.join(방, x), { force: true });
    }
  } catch { /* 없음 */ }
}

function 사본만들기(공용, 사본, 바탕, 사본폴더) {
  fs.mkdirSync(path.dirname(사본), { recursive: true });
  알림관문.git(path.dirname(사본), ['clone', '-q', '--shared', '--no-checkout', 공용, 사본], { 한도ms: 600000 });
  알림관문.git(사본, ['remote', 'remove', 'origin']);
  알림관문.git(사본, ['sparse-checkout', 'init', '--no-cone']);
  const 패턴 = ['/AGENTS.md', '/CLAUDE.md', '/GEMINI.md', '/DESIGN.md', '/*.md',
    ...사본폴더.map((f) => `/${f.replace(/^\//, '')}/`)];
  알림관문.git(사본, ['sparse-checkout', 'set', '--no-cone', '--stdin'], { input: 패턴.join('\n') + '\n', 한도ms: 300000 });
  알림관문.git(사본, ['checkout', '-q', '--detach', 바탕], { 한도ms: 900000 });
}

/** 고정된 커밋 SHA에서 깨끗한 worktree를 열어 건강 스냅샷을 잰다(after-snap과 동일 범위). */
function 깨끗한스냅샷재기({ 공용, 커밋, 시도방, RSI방, 지금, 오늘, 건강재기 }) {
  const 작업래퍼 = path.join(시도방, `${지금글(지금)}-${crypto.randomBytes(3).toString('hex')}-snap`);
  const 측정방 = path.join(작업래퍼, 'snap');
  try {
    JSON쓰기(path.join(작업래퍼, '.rsi-owner.json'), { rsiDir: path.resolve(RSI방), pid: process.pid, 시작: 지금.toISOString() });
    알림관문.git(공용, ['worktree', 'add', '--no-checkout', '--detach', 측정방, 커밋], { 한도ms: 300000 });
    알림관문.git(측정방, ['sparse-checkout', 'set', '--no-cone', '--stdin'], { input: [...(자기관문.종류표['doc-diet'].작업본꼴)].join('\n') + '\n', 한도ms: 300000 });
    알림관문.git(측정방, ['read-tree', '-mu', 'HEAD'], { 한도ms: 1800000 });
    return 건강재기({ 저장소: 측정방, 공용, 기준시각: 지금, 기준날: 오늘 });
  } finally {
    try { 알림관문.git(공용, ['worktree', 'remove', '--force', 측정방], { 한도ms: 300000 }); } catch { /* 정리 */ }
    try { fs.rmSync(작업래퍼, { recursive: true, force: true, maxRetries: 3 }); } catch { /* 정리 */ }
  }
}

function 뒤스냅샷후보들(스냅샷방, 앞날, 지금) {
  const 앞ms = Date.parse(`${앞날}T00:00:00+09:00`);
  const 지금날 = KST날(지금);
  const 지금ms = Date.parse(`${지금날}T00:00:00+09:00`);
  if (지금ms - 앞ms < 7 * 하루ms) return [];
  const 후보 = [];
  for (let d = 7; d <= 9; d++) {
    const 날 = new Date(앞ms + d * 하루ms + 9 * 3600000).toISOString().slice(0, 10);
    const 파일 = path.join(스냅샷방, `${날}.json`);
    if (fs.existsSync(파일)) {
      const 스냅샷 = JSON읽기(파일);
      if (스냅샷 && !스냅샷.원격미확인) 후보.push({ 날, 스냅샷 });
    }
  }
  return 후보;
}

function 뒤스냅샷찾기(스냅샷방, 앞날, 지금) {
  return 뒤스냅샷후보들(스냅샷방, 앞날, 지금)[0] || null;
}

function 최근교훈들(RSI방, 개수 = 10) {
  const 파일 = path.join(RSI방, 'lessons.jsonl');
  if (!fs.existsSync(파일)) return [];
  try {
    return fs.readFileSync(파일, 'utf8').split(/\r?\n/).filter(Boolean)
      .map((l) => { try { return JSON.parse(l); } catch { return null; } })
      .filter(Boolean).slice(-개수);
  } catch { return []; }
}

// 워크스페이스 「시스템 건강」 동기화(자기개선동기.js)는 실운영에서만 저절로 돈다. 시험 실행(NODE_TEST_CONTEXT)이나
// 임시 폴더의 RSI 방, SYNK_RSI_SYNC=0이면 건너뛴다. 시험은 만들기({ 동기화고정 })로 함수를 주입해 부른 것을 확인한다.
// 임시 폴더는 실제로 쓰는 RSI 방(RSI방고정, SYNK_RSI_DIR, 기본값 가운데 고른 것)으로 가른다.
// Windows 경로는 대소문자를 가리지 않으므로(c:\users\…\temp\rsi와 C:\Users\…\Temp) 소문자로 맞춰 견준다.
function 자동동기화허용(RSI방, 플랫폼 = process.platform) {
  if (process.env.NODE_TEST_CONTEXT || process.env.SYNK_RSI_SYNC === '0') return false;
  if (RSI방) {
    const 맞춤 = (p) => (플랫폼 === 'win32' ? path.resolve(p).toLowerCase() : path.resolve(p));
    const 임시 = 맞춤(os.tmpdir()), 방 = 맞춤(RSI방);
    if (방 === 임시 || 방.startsWith(임시 + path.sep)) return false;
  }
  return true;
}
const 동기화한도ms = 3 * 60 * 1000;

function 만들기({
  RSI방고정,
  시도방고정,
  공용고정,
  지금고정,
  실행 = spawnSync,
  건강재기 = 시스템건강.재기,
  키고르기 = (옵션) => 클로드키.키고르기(옵션),
  알림고정 = 기본알림보내기,
  되돌림고정 = 자기관문.안전되돌리기,
  검수고정 = 자기관문.교차검수,
  올리기고정 = 자기관문.안전올리기,
  받기 = true,
  동기화고정,
  교훈쓰기고정 = 교훈기록,
} = {}) {
  const 시계 = (ctx) => (typeof 지금고정 === 'function' ? 지금고정() : 지금고정 ? new Date(지금고정) : ctx?.지금 ? new Date(ctx.지금) : new Date());
  // 선택적 비차단 동기화: 실패하거나 늦어도 로컬 RSI 판정과 반환값을 바꾸지 않는다.
  async function 동기화하기(RSI방, 지금) {
    const 부를것 = 동기화고정 !== undefined ? 동기화고정 : (자동동기화허용(RSI방) ? 자기개선동기.동기화 : null);
    if (typeof 부를것 !== 'function' || !RSI방) return null;
    let 타이머 = null;
    try {
      return await Promise.race([
        Promise.resolve().then(() => 부를것({ RSI방, 지금 })),
        new Promise((_, 거절) => { 타이머 = setTimeout(() => 거절(new Error('시스템 건강 동기화 시간 초과')), 동기화한도ms); 타이머.unref?.(); }),
      ]);
    } catch { return null; } finally { if (타이머) clearTimeout(타이머); }
  }

  const 작업 = {
    설명: '매일 건강 계기판 스냅샷과 7일 검증을 돌고, 수요일·일요일에 무료 크레딧으로 지침 군살 정리와 개선 제안을 수행한다',
    모델: 'claude-opus-5-5',
    노력: 'high',
    비용상한USD: 8,
    시간제한: 45 * 60 * 1000,
    잠금시간: 잠금ms,
    구독대체: false,

    async 사전확인(ctx) {
      const 시작ms = Date.now();
      const 지금 = 시계(ctx);
      const RSI방 = RSI방고정 || 기본RSI방();
      const 실행방 = path.join(RSI방, 'runs');
      const 스냅샷방 = path.join(RSI방, 'snapshots');
      const 시도방 = 시도방고정 || 기본시도방();
      const 공용 = 공용고정 || 공용작업본();
      const 오늘 = KST날(지금);
      let 스냅샷씀 = false;
      // 후보를 거르기 직전에 한 번 동기화했는지, 그 뒤로 판에 보일 상태(실행 시작 · 멈춤 · 사본 실패)가 바뀌었는지
      let 앞동기화 = false;
      let 동기화뒤바뀜 = false;

      try {
        남은것치우기({ RSI방, 실행방, 시도방, 공용, 지금 });
        const 오늘스냅샷파일 = path.join(스냅샷방, `${오늘}.json`);
        const 미확인스냅샷쓰기 = () => {
          const 기존 = JSON읽기(오늘스냅샷파일);
          if (기존 && !기존.원격미확인) return;
          try { JSON쓰기(오늘스냅샷파일, { ...건강재기({ 저장소: 루트, 공용, 기준시각: 지금, 기준날: 오늘 }), 원격미확인: true }); 스냅샷씀 = true; } catch { /* 무시 */ }
        };
        const 맞춤 = 올림맞추기({ RSI방, 실행방, 공용, 지금, 받기, 알림: 알림고정, 교훈쓰기: 교훈쓰기고정 });
        if (!맞춤.됨) {
          미확인스냅샷쓰기();
          return { 할일: false, 이유: 맞춤.이유 };
        }
        const 원격머리 = 맞춤.원격머리;
        // 시간 초과로 끊긴 수동 되돌리기(진행수동되돌림)는 origin과 맞춰 닫는다(GA2). 규칙은 수동되돌림확인맞추기 하나다:
        // 되돌리는 프로세스가 살아 있는지를 origin을 받기 전에 보고, 살아 있거나 push 유예 시간(10분) 안이면 진행을 그대로 둔다.
        // 잠금을 잡지 못하는 등으로 실패해도 오늘 계기판 판은 쓴다(진행은 멈춤.json에 남아 다음 회차가 다시 맞춘다).
        const 진행중되돌림 = JSON읽기(path.join(RSI방, '멈춤.json'))?.진행수동되돌림;
        if (Array.isArray(진행중되돌림)) {
          for (const 대상커밋 of new Set(진행중되돌림.filter((x) => x && typeof x.대상커밋 === 'string').map((x) => x.대상커밋))) {
            try { 수동되돌림확인맞추기({ RSI방, 실행방, 공용, 대상커밋, 지금, 받기, 교훈쓰기: 교훈쓰기고정 }); } catch { /* 다음 회차 */ }
          }
        }
        if (되돌림보기({ RSI방, 실행방, 공용, 교훈쓰기: 교훈쓰기고정 })) {
          미확인스냅샷쓰기();
          하루한번알림(RSI방, `수동되돌림-${오늘}`,
            `[SYNK 자기 개선 멈춤] 이전 자동 개선 커밋이 수동으로 되돌려진 것을 확인해 무인 개선을 일시 정지했습니다. 확인하신 뒤 솔리오 「시스템 건강」에서 「다시 켜기」를 눌러 주세요.`,
            지금, 알림고정);
          return { 할일: false, 이유: '수동 되돌림이 감지되어 멈춤 상태다' };
        }

        // 매일 1회 건강 스냅샷 저장 (실제 실행 시 단일 고정 origin SHA 기준 분리 worktree에서 측정 — C-1)
        let 오늘스냅샷 = null;
        if (원격머리 && 건강재기 === 시스템건강.재기) {
          try {
            오늘스냅샷 = 깨끗한스냅샷재기({ 공용, 커밋: 원격머리, 시도방, RSI방, 지금, 오늘, 건강재기 });
            JSON쓰기(오늘스냅샷파일, 오늘스냅샷);
            스냅샷씀 = true;
          } catch (e) {
            미확인스냅샷쓰기();
            return { 할일: false, 이유: `원격 기준 스냅샷 생성 실패: ${시스템건강.다듬기(e.message, 100)}` };
          }
        } else {
          오늘스냅샷 = 건강재기({ 저장소: 루트, 공용, 기준시각: 지금, 기준날: 오늘 });
          JSON쓰기(오늘스냅샷파일, 오늘스냅샷);
          스냅샷씀 = true;
        }

        // GD11: lessons.jsonl 쓰기가 실패해 교훈기록됨: false로 남은 되돌림 · 수동되돌림의 교훈은 기간과 상관없이 다시 쓴다(rsi-opt GA4).
        // 교훈기록됨 칸이 없는 예전 기록은 최근 14일 것만 lessons.jsonl에 같은 커밋 · 원본커밋이 없을 때 다시 쓰고(GA3),
        // 결과를 교훈기록됨 true/false로 남긴다. 아래 누락 알림은 갱신된 기록을 다시 읽으므로 실패하면 재시도를 정직하게 알린다.
        let 남은교훈들 = null;
        for (const x of 기록들(실행방)) {
          if (x.상태 !== '되돌림' && x.상태 !== '수동되돌림') continue;
          const 예전기록 = x.교훈기록됨 === undefined;
          if (x.교훈기록됨 !== false && !예전기록) continue;
          if (예전기록) {
            const 기준때 = Date.parse((x.상태 === '수동되돌림' ? x.되돌림?.때 : null) || x.판정때 || x.되돌림?.때 || x.끝 || x.시작 || '');
            if (!Number.isFinite(기준때) || 지금.getTime() - 기준때 > 14 * 하루ms) continue;
          }
          const 항목 = 교훈항목복원(x);
          const 기록파일 = path.join(실행방, x.id, '기록.json');
          const { id: _gid, ...g값 } = x;
          if (예전기록) {
            if (!남은교훈들) 남은교훈들 = 최근교훈들(RSI방, 200);
            const 이미있음 = 남은교훈들.some((l) => (항목.커밋 && l.커밋 === 항목.커밋) || (항목.원본커밋 && l.원본커밋 === 항목.원본커밋));
            if (이미있음) {
              JSON쓰기(기록파일, { ...(JSON읽기(기록파일) || g값), 교훈기록됨: true });
              continue;
            }
          }
          const 교훈 = 교훈안전기록(RSI방, 항목, 교훈쓰기고정);
          if (!교훈.성공 && !예전기록) continue;
          JSON쓰기(기록파일, { ...(JSON읽기(기록파일) || g값), ...교훈칸(교훈, 항목) });
          if (교훈.성공) 남은교훈들 = null;
        }

        // 이전에 전송이 누락된 종료 알림이 있으면 재전송을 시도한다(CC4)
        const 알림이력 = JSON읽기(path.join(RSI방, '알림이력.json')) || {};
        for (const x of 기록들(실행방)) {
          if (!x.판정때 || 지금.getTime() - Date.parse(x.판정때) > 14 * 하루ms) continue;
          if (x.상태 === '되돌림' && !알림이력[`자동되돌림-${x.id}`] && x.커밋) {
            하루한번알림(RSI방, `자동되돌림-${x.id}`,
              `[SYNK 자기 개선 자동 되돌리기] 지난 개선(${x.커밋.slice(0, 8)})을 7일 뒤 실측해 보니 지표가 나빠져 자동으로 되돌렸습니다. 까닭은 '${x.판정까닭 || '실측 악화'}'이며, ${교훈알림말(x.교훈기록됨)}`,
              지금, 알림고정);
          } else if (x.상태 === '되돌리기실패' && !알림이력[`되돌리기실패-${x.id}`]) {
            하루한번알림(RSI방, `되돌리기실패-${x.id}`,
              `[SYNK 자기 개선 확인 필요] 지난 개선(${(x.커밋 || x.id).slice(0, 8)}) 자동 되돌리기에 실패해 무인 개선이 멈췄습니다(${x.판정까닭 || '확인 필요'}). 수동으로 점검해 주세요.`,
              지금, 알림고정);
          } else if (x.상태 === '미검증종료' && !알림이력[`미검증-${x.id}`]) {
            하루한번알림(RSI방, `미검증-${x.id}`,
              `[SYNK 자기 개선 알림] 지난 개선(${(x.커밋 || x.id).slice(0, 8)})의 7~9일 검증 창이 닫혀 미검증으로 종료했습니다(${x.판정까닭 || '창 종료'}).`,
              지금, 알림고정);
          }
        }

        // 중단 기록 저장 직전 프로세스가 끊긴 중단 필요 상태·대기 수동되돌림을 복구한다(GD1/GD7)
        const 멈춤파일 = path.join(RSI방, '멈춤.json');
        // PC 앱의 「다시 켜기」가 대기를 보고 멈춤.json을 지울지 정하므로, 대기를 읽고 줄이는 일은 같은 잠금 안에서 한다.
        멈춤잠금실행(RSI방, () => {
          const 멈춤내용 = JSON읽기(멈춤파일);
          if (!Array.isArray(멈춤내용?.대기수동되돌림)) return;
          const 남은대기 = [];
          for (const d of 멈춤내용.대기수동되돌림) {
            const target = 기록들(실행방).find((x) => x.id === d.id);
            if (!target) continue;
            if (target.상태 === '도는 중' && 살아있나(target.pid)) { 남은대기.push(d); continue; }
            if (target.상태 !== '수동되돌림' && target.상태 !== '되돌림') {
              const { id: _tid, ...t값 } = target;
              JSON쓰기(path.join(실행방, d.id, '기록.json'), { ...t값, 상태: '수동되돌림', 되돌림: { 커밋: d.되돌린커밋, 때: d.때 } });
            }
          }
          if (남은대기.length !== 멈춤내용.대기수동되돌림.length) {
            JSON쓰기(멈춤파일, { ...멈춤내용, 대기수동되돌림: 남은대기 });
          }
        });
        // 진짜 멈춤 까닭이 아직 없을 때만 남은 중단 필요를 멈춤으로 옮긴다(올리는 중인 수동 되돌리기 때문에만 만든 파일은 없는 것으로 본다).
        if (!fs.existsSync(멈춤파일) || 진행만의멈춤(RSI방)) {
          const 미결실패 = 기록들(실행방).find((x) => x.중단필요 === true && !x.멈춤기록됨 && !x.자동되돌림커밋);
          if (미결실패) {
            멈춤기록(RSI방, { 까닭: 미결실패.판정까닭 || '이전 자동 개선 중단 필요', 시도: 미결실패.id, 커밋: 미결실패.커밋 || null, 때: 지금.toISOString() });
            const { id: _fid, ...f값 } = 미결실패;
            JSON쓰기(path.join(실행방, 미결실패.id, '기록.json'), { ...f값, 멈춤기록됨: true });
          } else {
            const 마감순 = 기록들(실행방)
              .filter((x) => ['유지', '되돌림', '미검증종료', '되돌리기실패'].includes(x.상태))
              .sort((a, b) => ((Date.parse(b.판정때 || b.끝 || b.시작 || '') || 0) - (Date.parse(a.판정때 || a.끝 || a.시작 || '') || 0)) || String(b.id || '').localeCompare(String(a.id || '')));
            if (마감순.length >= 2 && 마감순[0].상태 === '미검증종료' && 마감순[1].상태 === '미검증종료' && !마감순[0].멈춤기록됨) {
              멈춤기록(RSI방, { 까닭: '연속 2회 7일 검증이 미검증으로 종료되어 자동 개선을 멈췄다', 시도: 마감순[0].id, 커밋: 마감순[0].커밋 || null, 때: 지금.toISOString() });
              const { id: _mid, ...m값 } = 마감순[0];
              JSON쓰기(path.join(실행방, 마감순[0].id, '기록.json'), { ...m값, 중단필요: true, 멈춤기록됨: true });
            }
          }
        }

        const 멈춤 = 멈출까(RSI방);
        if (멈춤) return { 할일: false, 이유: 멈춤 };

        // 7~9일 창이 열린 미판정 '올림' 검증 및 자동 롤백
        const 미검증처리 = (id, 값, 사유) => {
          const 기존마감순 = 기록들(실행방)
            .filter((x) => x.id !== id && ['유지', '되돌림', '미검증종료', '되돌리기실패'].includes(x.상태))
            .sort((a, b) => ((Date.parse(b.판정때 || b.끝 || b.시작 || '') || 0) - (Date.parse(a.판정때 || a.끝 || a.시작 || '') || 0)) || String(b.id || '').localeCompare(String(a.id || '')));
          const 연속둘 = 기존마감순.length >= 1 && 기존마감순[0].상태 === '미검증종료';
          JSON쓰기(path.join(실행방, id, '기록.json'), {
            ...값,
            상태: '미검증종료',
            판정때: 지금.toISOString(),
            판정까닭: 사유,
            ...(연속둘 ? { 중단필요: true, 멈춤기록됨: false } : {}),
          });
          하루한번알림(RSI방, `미검증-${id}`,
            `[SYNK 자기 개선 알림] 지난 개선(${(값.커밋 || id).slice(0, 8)})의 7~9일 검증 창이 닫혀 미검증으로 종료했습니다(${사유}).`,
            지금, 알림고정);
          if (연속둘) {
            멈춤기록(RSI방, {
              까닭: '연속 2회 7일 검증이 미검증으로 종료되어 자동 개선을 멈췄다',
              시도: id,
              커밋: 값.커밋 || null,
              때: 지금.toISOString(),
            });
            const 현 = JSON읽기(path.join(실행방, id, '기록.json')) || 값;
            JSON쓰기(path.join(실행방, id, '기록.json'), { ...현, 멈춤기록됨: true });
          }
        };

        for (const r of [...기록들(실행방)].reverse()) {
          if (r.상태 !== '올림' || r.판정때) continue;
          const { id, ...값 } = r;
          const 기준시점 = r.반영시각 || r.끝 || r.시작;
          const 기준날 = KST날(기준시점);
          const 창닫힘 = Date.parse(`${오늘}T00:00:00+09:00`) - Date.parse(`${기준날}T00:00:00+09:00`) > 10 * 하루ms;
          if (창닫힘) {
            미검증처리(id, 값, '10일 검증 창이 닫힐 때까지 판정을 마치지 못했다');
            continue;
          }
          if (!r.반영시각 && r.경로들?.includes('docs/마케팅/기획장부/제작절차.md')) {
            continue;
          }
          const 반영후파일 = r.반영후스냅샷파일 || path.join(실행방, id, '반영후스냅샷.json');
          let 앞스냅샷 = JSON읽기(반영후파일);
          if (!앞스냅샷 && /^[0-9a-f]{40}$/i.test(r.커밋 || '') && 건강재기 === 시스템건강.재기) {
            const 있음 = spawnSync('git', ['cat-file', '-e', `${r.커밋}^{commit}`], { cwd: 공용, windowsHide: true }).status === 0;
            if (있음) {
              try {
                const 기준Date = new Date(기준시점);
                앞스냅샷 = 깨끗한스냅샷재기({ 공용, 커밋: r.커밋, 시도방, RSI방, 지금: 기준Date, 오늘: 기준날, 건강재기 });
                JSON쓰기(반영후파일, 앞스냅샷);
                JSON쓰기(path.join(실행방, id, '기록.json'), { ...값, 반영후스냅샷파일: 반영후파일 });
                값.반영후스냅샷파일 = 반영후파일;
              } catch { 앞스냅샷 = null; }
            }
          }
          const 뒤후보들 = 뒤스냅샷후보들(스냅샷방, 기준날, 지금);
          if (!앞스냅샷 || !뒤후보들.length) {
            continue;
          }

          let 비교 = null;
          let 마지막경고 = null;
          for (const 뒤찾음 of 뒤후보들) {
            const 머리커밋 = 뒤찾음.스냅샷.지침?.머리커밋;
            const 조상판정 = r.커밋 && 머리커밋 ? 커밋조상판정(공용, r.커밋, 머리커밋) : '모름';
            const c = 시스템건강.비교하기(앞스냅샷, 뒤찾음.스냅샷, {
              ...r,
              커밋이조상됨: 조상판정 === '품음',
              ...(조상판정 !== '품음' ? { 커밋이조상아님: true } : {}),
            });
            비교 = c;
            if (c.전역경고) 마지막경고 = c.경고이유 || [];
            if (c.판정 !== '관찰중') break;
          }
          if (마지막경고 && 비교?.판정 !== '되돌리기필요') {
            하루한번알림(RSI방, `전역경고-${오늘}`,
              `[SYNK 자기 개선 알림] 최근 7일 사이 전역 지표 이상이 보입니다(${마지막경고.join(', ')}). 원인이 다른 작업일 수 있어 자동 되돌리기는 하지 않았으니 건강 계기판을 한 번 확인해 주세요.`,
              지금, 알림고정);
          }
          if (!비교 || 비교.판정 === '관찰중') {
            continue;
          }

          if (비교.판정 === '유지') {
            JSON쓰기(path.join(실행방, id, '기록.json'), { ...값, 상태: '유지', 판정때: 지금.toISOString(), 판정까닭: 비교.까닭, 판정변화: 비교.변화 });
            continue;
          }

          if (비교.판정 === '되돌리기필요') {
            const 직전멈춤 = 멈출까(RSI방);
            if (직전멈춤) return { 할일: false, 이유: 직전멈춤 };
            const 되돌리기시도방 = path.join(시도방, `${지금글(지금)}-${crypto.randomBytes(3).toString('hex')}-rev`);
            JSON쓰기(path.join(되돌리기시도방, '.rsi-owner.json'), { rsiDir: path.resolve(RSI방), pid: process.pid, 시작: 지금.toISOString() });
            const 밀기전 = (C) => {
              if (멈출까(RSI방)) return false;
              const 현 = JSON읽기(path.join(실행방, id, '기록.json')) || 값;
              JSON쓰기(path.join(실행방, id, '기록.json'), {
                ...현,
                상태: '되돌리는중',
                되돌림사유: 비교.까닭,
                판정변화: 비교.변화 || {},
                되돌릴커밋들: [...(현.되돌릴커밋들 || []), { 커밋: C, 때: new Date().toISOString() }],
              });
              return true;
            };
            const rev = 되돌림고정({ 공용, 루트, 대상커밋: r.커밋, 시도폴더: 되돌리기시도방, 까닭: 비교.까닭, 실행, 받기, 멈출까: () => 멈출까(RSI방), 밀기전 });
            if (rev.결과 === '되돌림') {
              // 교훈을 먼저 쓰고 결과를 기록에 함께 남긴다. 쓰기가 실패해도 되돌림은 닫고 다음 사전확인이 다시 쓴다(GD11)
              const 교훈항목 = {
                때: 지금.toISOString(),
                종류: r.종류 || 'doc-diet',
                경로들: r.경로들 || [],
                걸린기준: 비교.까닭,
                변화: 비교.변화 || {},
                커밋: rev.커밋,
                원본커밋: r.커밋,
              };
              const 교훈 = 교훈안전기록(RSI방, 교훈항목, 교훈쓰기고정);
              const 현 = JSON읽기(path.join(실행방, id, '기록.json')) || 값;
              JSON쓰기(path.join(실행방, id, '기록.json'), {
                ...현,
                상태: '되돌림',
                자동되돌림커밋: rev.커밋,
                판정때: 지금.toISOString(),
                판정까닭: 비교.까닭,
                ...교훈칸(교훈, 교훈항목),
              });
              const 경고안내 = (비교.전역경고 || 마지막경고)
                ? ` (함께 감지된 전역 지표 경고: ${(비교.경고이유?.length ? 비교.경고이유 : 마지막경고).join(', ')})`
                : '';
              하루한번알림(RSI방, `자동되돌림-${id}`,
                `[SYNK 자기 개선 자동 되돌리기] 지난 개선(${r.커밋.slice(0, 8)})을 7일 뒤 실측해 보니 지표가 나빠져 자동으로 되돌렸습니다. 까닭은 '${비교.까닭}'이며${경고안내}, ${교훈알림말(교훈.성공 ? true : false, '다음 회차가 같은 실수를 반복하지 않도록 교훈 기록에 남겼습니다.')}`,
                지금, 알림고정);
              return { 할일: false, 이유: `7일 검증 자동 되돌리기 수행 완료(${r.커밋.slice(0, 8)})` };
            }
            const 도중멈춤 = 멈출까(RSI방);
            if (rev.결과 === '중단' || 도중멈춤) {
              const 현 = JSON읽기(path.join(실행방, id, '기록.json'));
              if (현?.상태 === '되돌리는중') {
                JSON쓰기(path.join(실행방, id, '기록.json'), { ...현, 상태: '되돌림중단' });
              }
              return { 할일: false, 이유: 도중멈춤 || rev.이유 };
            }
            const 현 = JSON읽기(path.join(실행방, id, '기록.json')) || 값;
            JSON쓰기(path.join(실행방, id, '기록.json'), {
              ...현,
              상태: '되돌리기실패',
              판정때: 지금.toISOString(),
              판정까닭: rev.이유 || 비교.까닭,
              중단필요: true,
              멈춤기록됨: false,
            });
            멈춤기록(RSI방, {
              까닭: `7일 검증 자동 되돌리기 실패(${rev.이유 || 비교.까닭})`,
              시도: id,
              커밋: r.커밋,
              때: 지금.toISOString(),
            });
            JSON쓰기(path.join(실행방, id, '기록.json'), {
              ...(JSON읽기(path.join(실행방, id, '기록.json')) || 현),
              멈춤기록됨: true,
            });
            하루한번알림(RSI방, `되돌리기실패-${id}`,
              `[SYNK 자기 개선 확인 필요] 지난 개선(${r.커밋.slice(0, 8)})이 7일 뒤 실측에서 나빠졌으나 자동 되돌리기에 실패했습니다(${rev.이유 || '충돌'}). 확인 후 수동으로 점검해 주세요.`,
              지금, 알림고정);
            return { 할일: false, 이유: `7일 검증 되돌리기 실패(${rev.이유 || '오류'})` };
          }
        }

        const 루프후멈춤 = 멈출까(RSI방);
        if (루프후멈춤) return { 할일: false, 이유: 루프후멈춤 };

        const 강제실행 = process.env.SYNK_RSI_FORCE_RUN === '1';
        const 요일 = KST요일(지금);
        if (!강제실행 && 요일 !== 3 && 요일 !== 0) {
          return { 할일: false, 이유: `정기 개선 요일(수·일)이 아니어서 일일 스냅샷과 7일 검증만 마쳤습니다(${오늘})` };
        }

        // 7일 관찰 중 · 되돌림중단 · 최근 7일 내 정적관문/검수실패/수정안함 경로 제외(B-4/C-4/GC9/CC2)
        const 최근기록 = 기록들(실행방);
        const 관찰중경로 = new Set(
          최근기록
            .filter((r) => (r.상태 === '올림' && !r.판정때) || r.상태 === '되돌리는중' || r.상태 === '되돌림중단')
            .flatMap((r) => r.경로들 || [])
        );
        const 일주일전ms = 지금.getTime() - 7 * 하루ms;
        const 최근시도제외경로 = new Set(
          최근기록
            .filter((r) => Date.parse(r.시작 || '') >= 일주일전ms && (
              r.상태 === '수정안함'
              || (r.상태 === '못 고침' && r.다시 !== true && (/^정적 관문 차단:/.test(r.까닭 || '') || Boolean(r.검수)))
            ))
            .flatMap((r) => (Array.isArray(r.시도경로들) && r.시도경로들.length ? r.시도경로들 : (r.경로들?.length ? r.경로들 : (r.후보경로 || []))))
        );
        const 자동후보 = (오늘스냅샷.후보?.자동고침 || []).filter((c) => !관찰중경로.has(c.경로) && !최근시도제외경로.has(c.경로));
        // 화요일 · 토요일 낮에 워크스페이스에서 남긴 「안 함」을 이번 회차가 바로 따르도록, 후보를 거르기 직전에 판을 올리고 판단을 받아 둔다.
        // 동기화가 실패하거나 늦어도 아래 거르기는 PC에 남은 판단 파일로 그대로 한다.
        await 동기화하기(RSI방, 지금);
        앞동기화 = true;
        // 유호님이 「안 함」으로 정한 재설계 제안은 모델에게 다시 주지 않는다(workspace-decisions.json). 계기판 id, 예전 실행 카드의 id
        // (영역 「제안」으로 만든 해시), 제목 가운데 하나라도 맞으면 거른다. 어느 카드에서 「안 함」을 골랐어도 같은 후보가 다시 나오지 않게.
        const 재설계후보 = 안함후보거르기(RSI방, 오늘스냅샷.후보?.재설계);
        if (!자동후보.length && !재설계후보.length) {
          return { 할일: false, 이유: '정리할 만료·낡은 문구나 큰 재설계 후보가 없습니다' };
        }

        // 날 표 잡기 전에 무료 크레딧 키 유무 확인 (불필요한 알림 및 잠금 표 소모 방지)
        const 고른키 = await 키고르기({ 용도: '자기개선', 지금 });
        if (!고른키?.이름) {
          return { 할일: false, 이유: '사용 가능한 무료 크레딧 키가 없어 조용히 다음 차례로 넘깁니다' };
        }
        const 키후멈춤 = 멈출까(RSI방);
        if (키후멈춤) { 동기화뒤바뀜 = true; return { 할일: false, 이유: 키후멈춤 }; }

        if (!알림고침.날표잡기(RSI방, 오늘)) {
          return { 할일: false, 이유: '오늘 자기 개선 회차가 이미 돌았습니다' };
        }

        // C-6: 날 표를 잡은 뒤 자료 반환 전 실패 시 반드시 날 표 해제
        let 넘김완료 = false;
        try {
          const 후보경로 = 자동후보.slice(0, 2).map((x) => x.경로);
          const id = `${지금글(지금)}-${crypto.randomBytes(3).toString('hex')}`;
          const 기록파일 = path.join(실행방, id, '기록.json');
          const 앞스냅샷파일 = path.join(실행방, id, '앞스냅샷.json');
          JSON쓰기(앞스냅샷파일, 오늘스냅샷);
          const 기록 = {
            version: 1,
            종류: 'doc-diet',
            시작: 지금.toISOString(),
            상태: '도는 중',
            pid: process.pid,
            앞스냅샷파일,
            후보경로,
          };
          JSON쓰기(기록파일, 기록);
          // 실행 기록이 생겼다(도는 중, 뒤이어 사본 실패나 멈춤이면 못 고침). 끝에서 판을 다시 올린다.
          동기화뒤바뀜 = true;

          const 시도폴더 = path.join(시도방, id);
          JSON쓰기(path.join(시도폴더, '.rsi-owner.json'), { rsiDir: path.resolve(RSI방), pid: process.pid, 시작: 지금.toISOString() });
          const 사본 = path.join(시도폴더, 'repo');
          const 바탕 = 원격머리 || 알림관문.git(공용, ['rev-parse', '--verify', 'refs/remotes/origin/master^{commit}']).toString('utf8').trim();
          try {
            사본만들기(공용, 사본, 바탕, 자기관문.종류표['doc-diet'].사본폴더);
          } catch (e) {
            JSON쓰기(기록파일, { ...기록, 상태: '못 고침', 다시: true, 까닭: `사본 생성 실패: ${시스템건강.다듬기(e.message, 150)}`, 끝: new Date().toISOString() });
            return { 할일: false, 이유: '사본을 만들지 못했다' };
          }
          const 사본후멈춤 = 멈출까(RSI방);
          if (사본후멈춤) {
            JSON쓰기(기록파일, { ...기록, 상태: '못 고침', 다시: true, 까닭: 사본후멈춤, 끝: new Date().toISOString() });
            return { 할일: false, 이유: 사본후멈춤 };
          }

          넘김완료 = true;
          return {
            id,
            RSI방,
            실행방,
            기록파일,
            기록,
            바탕,
            사본,
            시도폴더,
            공용,
            작업폴더: 사본,
            시작ms,
            기준날: 오늘,
            스냅샷: 오늘스냅샷,
            자동후보: 자동후보.slice(0, 2),
            재설계후보,
            안함제안: 안함제목들(RSI방),
            교훈들: 최근교훈들(RSI방, 10),
          };
        } finally {
          if (!넘김완료) {
            try { fs.rmSync(path.join(RSI방, '.표', `날-${오늘}`), { force: true }); } catch { /* 무시 */ }
          }
        }
      } catch (e) {
        하루한번알림(RSI방, `사전확인오류-${오늘}`,
          `[SYNK 자기 개선 오류] 사전 확인 중 문제가 생겼습니다: ${시스템건강.다듬기(e.message, 180)}`,
          지금, 알림고정);
        return { 할일: false, 이유: `사전확인 예외: ${시스템건강.다듬기(e.message, 120)}` };
      } finally {
        // 오늘 계기판 판을 쓴 회차는 사전확인이 끝나는 대로 워크스페이스에 올린다(멈춤과 되돌림 판정까지 담긴 상태로).
        // 후보를 거르기 직전에 이미 올렸고 그 뒤로 판에 보일 상태가 바뀌지 않았으면 같은 판을 두 번 올리지 않는다.
        if (스냅샷씀 && (!앞동기화 || 동기화뒤바뀜)) await 동기화하기(RSI방, 지금);
      }
    },

    인자({ 자료 } = {}) {
      const 후보 = 자료?.자동후보?.map((x) => x.경로) || [];
      const 규칙 = (p) => `//${path.join(자료?.사본 || '.', p).replace(/\\/g, '/').replace(/^\/+/, '').replace(/^([A-Za-z]):/, (m, d) => d.toLowerCase())}`;
      const 허용 = 후보.map((p) => `Edit(${규칙(p)})`);
      const 설정 = {
        permissions: {
          allow: 허용,
          deny: [
            'Bash', 'PowerShell', 'Write', 'WebFetch', 'WebSearch', 'Task', 'Agent', 'NotebookEdit',
            `Read(${규칙('.git')}/**)`, `Edit(${규칙('.git')}/**)`, `Edit(${규칙('.claude')}/**)`,
          ],
        },
      };
      return [
        '-p', '--model', this.모델, '--effort', this.노력,
        '--restricted', '--safe-mode',
        '--tools', 'Read,Glob,Grep,Edit',
        '--disallowedTools', 'mcp__*', '--strict-mcp-config', '--mcp-config', '{"mcpServers":{}}',
        '--setting-sources', '',
        '--permission-mode', 'dontAsk', '--settings', JSON.stringify(설정),
        '--disable-slash-commands',
        '--output-format', 'stream-json', '--verbose',
        '--max-budget-usd', String(this.비용상한USD),
        '--no-session-persistence',
      ];
    },

    지시문(자료) {
      const 후보설명 = (자료.자동후보 || []).map((c) => {
        const 줄정보 = [
          ...(c.만료줄 || []).slice(0, 6).map((m) => `  - 만료 한시 규칙(${m.줄}줄): ${m.내용}`),
          ...(c.깨진길 || []).slice(0, 6).map((k) => `  - 깨진 경로(${k.줄}줄): ${k.길}`),
          ...(c.낡은줄 || []).slice(0, 6).map((n) => `  - 낡은 표현(${n.줄}줄): ${n.낱말 || n.길}`),
        ];
        if (c.중복수 > 0) 줄정보.push(`  - 동일 문단 중복 ${c.중복수}건`);
        return `- 파일: ${c.경로}\n${줄정보.join('\n')}`;
      }).join('\n') || '(자동 고침 후보 없음 — 수정하지 말고 큰 재설계 제안만 정리한다)';

      const 재설계요약 = (자료.재설계후보 || []).map((x, i) => `${i + 1}. [${x.영역}] ${x.제목} (${x.근거})`).join('\n') || '(없음)';
      const 교훈요약 = (자료.교훈들 || []).map((l) => `- [${l.때.slice(0, 10)}] ${l.경로들.join(', ')}: ${l.걸린기준}`).join('\n') || '(없음)';
      const 안함요약 = (자료.안함제안 || []).length ? `\n- 유호님이 워크스페이스에서 「안 함」으로 정한 제안이라 다시 내지 않는다: ${자료.안함제안.join(', ')}` : '';
      // 1절 계기판 요약도 「안 함」을 거른 재설계 후보로 그린다(거절된 제안이 1절에서 다시 보이지 않게).
      const 요약판 = Array.isArray(자료.재설계후보)
        ? { ...자료.스냅샷, 후보: { ...(자료.스냅샷?.후보 || {}), 재설계: 자료.재설계후보 } }
        : 자료.스냅샷;

      return `SYNK 시스템 건강 계기판을 바탕으로 문서 군살 정리와 개선 제안을 수행하는 무인 실행입니다(기준일 ${자료.기준날}).
작업 폴더는 remote가 없는 격리 사본입니다. 허용된 파일의 Edit만 가능하며 Write와 셸 실행은 금지되어 있습니다.

## 1. 오늘 시스템 건강 요약
${시스템건강.마크다운(요약판)}

## 2. 자동 고침 후보(doc-diet 허용 파일)
${후보설명}

## 3. 재설계 제안 후보(직접 수정 금지 — 제안으로만 정리)
${재설계요약}${안함요약}

## 4. 과거 7일 실측에서 되돌려진 교훈(반복 금지)
${교훈요약}

## 지킬 것
- **마감·완성도·속도**를 함께 높이는 쪽으로만 일합니다. 불확실하거나 유호님 취향·안전 규칙을 건드릴 수 있으면 고치지 말고 "수정안함"으로 답하세요.
- 허용된 자동 고침 후보 파일 외에는 절대 건드리지 않습니다.
- 의무·금지·상시 유지 낱말(반드시, 금지, 않는다, 이후, 계속 등)이 조금이라도 들어 있거나 평서형 절차 규칙인 줄은 절대 지우거나 고치지 마세요. 계기판 2절에 지목된(의무어가 없는) 만료 한시 규칙·물러난 낱말·사라진 길·동일 구역 중복 문단만 정리하세요.
- 모든 제목 줄(#), 앵커(<a id="...">), 코드 블록, HTML 주석은 원문 그대로 유지하세요.
- 가운뎃점(·)이나 빗금(/)으로 문장을 압축하지 말고 자연스러운 한국어 흐름을 지킵니다.

## 마지막 답
다른 말 없이 JSON 하나만 냅니다. 모든 설명 문장에는 가운뎃점(·)과 줄표(—)를 쓰지 말고 사람에게 말하듯 자연스러운 한국어로 쓰세요.
{"결과":"고침 | 수정안함","전":"고치기 전에 어떤 문제가 있었는지 한 문장","후":"고친 뒤 무엇이 나아졌는지 한 문장","무엇":"어느 파일에서 무엇을 정리했는지 한 문장","제안":[{"제목":"큰 재설계 제안 제목","이득":"유호님이 얻는 이득 한 문장","근거":"계기판 수치 근거","질문":"O/X로 답하실 짧은 질문"}]}`;
    },

    async 사후(결과, 자료) {
      let 남길 = {};
      const 끝내기 = (상태, 까닭, 더 = {}) => {
        const 최신 = JSON읽기(자료.기록파일) || 자료.기록;
        const 값 = { ...최신, ...남길, ...더, 상태, ...(까닭 ? { 까닭: 시스템건강.다듬기(까닭, 240) } : {}), 끝: 더.끝 || new Date().toISOString(), 비용USD: 결과?.비용 ?? null };
        JSON쓰기(자료.기록파일, 값);
        if (더.다시 === true && 자료.RSI방 && 자료.기준날) {
          try { fs.rmSync(path.join(자료.RSI방, '.표', `날-${자료.기준날}`), { force: true }); } catch { /* 무시 */ }
        }
        return { 상태, 까닭: 값.까닭 || null };
      };

      try {
        let 답 = null;
        try { 답 = JSON뽑기(결과.글); } catch { /* 아래 */ }
        // 모델이 받은 재설계 후보를 제안으로 다시 냈으면 그 후보의 계기판 id와 영역을 이어 쓴다(GC7).
        // 그래야 워크스페이스에서 한 카드로 보이고, 어느 쪽에서 「안 함」을 골라도 다음 회차가 같은 후보를 거른다.
        const 받은후보 = Array.isArray(자료.재설계후보) ? 자료.재설계후보 : [];
        const 같은후보 = (제목) => {
          const 열쇠 = 자기개선동기.제목정규(제목);
          return 열쇠 ? 받은후보.find((x) => x && 자기개선동기.제목정규(x.제목) === 열쇠) : undefined;
        };
        const 제안들 = Array.isArray(답?.제안)
          ? 답.제안
              .filter((p) => p && typeof p === 'object' && !Array.isArray(p) && typeof p.제목 === 'string' && p.제목.trim())
              .slice(0, 2)
              .map((p) => {
                const 일치 = 같은후보(p.제목);
                return {
                  ...(일치 ? { id: 자기개선동기.제안아이디(일치), ...(typeof 일치.영역 === 'string' && 일치.영역 ? { 영역: 일치.영역 } : {}) } : {}),
                  제목: 시스템건강.다듬기(p.제목, 120),
                  이득: 시스템건강.다듬기(p.이득 || '', 160),
                  근거: 시스템건강.다듬기(p.근거 || '', 160),
                  질문: 시스템건강.다듬기(p.질문 || 'O/X로 알려주세요.', 120),
                };
              })
          : [];
        const 말 = {
          전: 시스템건강.다듬기(답?.전 || '', 160),
          후: 시스템건강.다듬기(답?.후 || '', 160),
          무엇: 시스템건강.다듬기(답?.무엇 || '', 160),
          제안들,
        };
        const 제안알리기 = (머릿말) => {
          if (!제안들.length) return;
          const 보고줄 = [
            머릿말,
            '',
            ...제안들.map((p, i) => `${i + 1}. ${p.제목}\n   이유와 이득: ${p.이득} (${p.근거})\n   결정: ${p.질문}`),
          ].join('\n');
          try { 알림고정(보고줄); } catch { /* 제안 알림 실패가 실행 판정을 덮지 않는다 */ }
        };

        const 바뀐 = 알림관문.바뀐것(자료.사본, 자료.바탕);
        if (!답 || !['고침', '수정안함'].includes(답.결과)) {
          제안알리기(`[SYNK 자기 개선 제안 (${자료.기준날})] 모델 응답 파싱에 실패해 자동 수정을 건너뛰었습니다.`);
          return 끝내기('못 고침', '모델 응답 JSON 파싱 실패 또는 잘못된 결과값', { ...말, 다시: true });
        }
        if (답.결과 !== '고침' || !바뀐.length) {
          제안알리기(`[SYNK 자기 개선 제안 (${자료.기준날})] 오늘은 자동 수정을 하지 않았지만, 계기판 수치에서 확인한 큰 개선 제안 ${제안들.length}건을 올립니다.`);
          const 시도경로들 = 바뀐.length ? 바뀐 : (자료.자동후보 || []).map((x) => x.경로);
          return 끝내기('수정안함', 답.결과 === '고침' ? '바뀐 파일이 없어 반영하지 않았다' : '모델이 수정 없이 제안만 남겼다', { ...말, 시도경로들 });
        }

        // 1. 정적 기계 관문
        const 판 = 자기관문.관문({ 사본: 자료.사본, 바탕: 자료.바탕, 바뀐, 종류id: 'doc-diet', 기준날: 자료.기준날 });
        if (!판.통과) {
          제안알리기(`[SYNK 자기 개선 제안 (${자료.기준날})] 자동 수정은 정적 관문(${판.까닭})으로 반영하지 못했지만, 계기판 근거 제안 ${제안들.length}건은 함께 전달합니다.`);
          return 끝내기('못 고침', `정적 관문 차단: ${판.까닭}`, { ...말, 시도경로들: 바뀐 });
        }

        const 경로들 = 판.원천;
        const 바탕blob = Object.fromEntries(경로들.map((p) => [p, 알림관문.git(자료.사본, ['rev-parse', `${자료.바탕}:${p}`]).toString('utf8').trim()]));
        const 후blob = 알림관문.blob들(자료.사본, 경로들);
        const 기록폴더 = path.dirname(자료.기록파일);
        fs.writeFileSync(path.join(기록폴더, 'patch.diff'), 알림관문.git(자료.사본, ['diff', '--binary', 자료.바탕]));
        남길 = { ...말, 경로들, 시도경로들: 경로들, 바탕: 자료.바탕, 후blob, 전후개선: 판.전후개선 };

        if (멈출까(자료.RSI방)) return 끝내기('못 고침', `도중 ${멈출까(자료.RSI방)}`, 남길);

        // 2. 타사 모델 교차 반대 검수 (GPT + 카본)
        const 배경 = [
          `# 배경 — 무인 자기 개선 doc-diet (${자료.id})`,
          '',
          `Claude Opus 5.5가 시스템 건강 계기판 근거로 아래 문서를 정리했다: ${경로들.join(', ')}`,
          `- 고치기 전: ${말.전}`,
          `- 고친 뒤: ${말.후}`,
          `- 정리 내용: ${말.무엇}`,
          '',
          '특히 지워진 규칙이나 줄마다 의미 손실 없이 어디에 남았는지(또는 실제 기한 만료·사라진 길·중복인지) 반드시 대조하고, 유호님 취향이나 안전 기준이 조금이라도 빠졌으면 P0 또는 P1을 내라.',
        ].join('\n');
        const 검수폴더 = path.join(자료.시도폴더, '검수', `rsi-${자료.id}`);
        const 검수 = 검수고정({ 루트, 사본: 자료.사본, 바탕: 자료.바탕, 경로들, 이름: `rsi-${자료.id}`, 폴더: 검수폴더, 배경, 실행 });
        자기관문.검수복사(검수폴더, 기록폴더);
        남길.검수 = { GPT: 검수.GPT?.셈, 카본: 검수.카본?.셈 };
        if (!검수.통과) {
          제안알리기(`[SYNK 자기 개선 제안 (${자료.기준날})] 자동 수정은 검수에서 멈췄지만(${검수.이유}), 계기판 근거 제안 ${제안들.length}건은 함께 전달합니다.`);
          return 끝내기('못 고침', 검수.이유, { ...남길, ...(검수.다시 ? { 다시: true } : {}) });
        }

        // 3. 안전 올리기 (미리 보기 + 고정 격리 시험 + 빨리감기)
        const 표식 = `자기개선-id: ${자료.id}`;
        const 커밋메시지 = [
          `docs(자기개선): ${말.무엇 || '지침 및 현장노트 군살 정리'}`,
          '',
          `- 고치기 전: ${말.전} -> 고친 뒤: ${말.후}`,
          `- 군살 지표: ${판.전후개선.전군살}건 -> ${판.전후개선.후군살}건`,
          `- 교차 검수: GPT(${검수.GPT?.한도막힘 ? '한도 생략' : 'P0·P1 0건'}) · 카본(P0·P1 0건)`,
          '',
          표식,
          '',
          'Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>',
          '',
        ].join('\n');

        const 밀기전 = (C) => {
          자료.기록.올릴커밋들 = [...(자료.기록.올릴커밋들 || []), { 커밋: C, 때: new Date().toISOString() }];
          JSON쓰기(자료.기록파일, { ...자료.기록, ...남길, 상태: '도는 중' });
          return true;
        };
        const 마감 = (자료.시작ms || Date.now()) + 잠금ms - 20 * 60000;
        const 올림 = 올리기고정({
          공용: 자료.공용,
          루트,
          사본: 자료.사본,
          시도폴더: 자료.시도폴더,
          종류: 자기관문.종류표['doc-diet'],
          원천: 경로들,
          바탕blob,
          후blob,
          메시지: 커밋메시지,
          실행,
          멈출까: () => 멈출까(자료.RSI방),
          밀기전,
          마감,
        });

        if (올림.결과 !== '올림') {
          제안알리기(`[SYNK 자기 개선 제안 (${자료.기준날})] 자동 수정 올리기에는 실패했지만(${올림.결과}), 계기판 근거 제안 ${제안들.length}건은 함께 전달합니다.`);
          return 끝내기('못 고침', `올리기 실패(${올림.결과}): ${올림.이유 || ''}`, { ...남길, ...(올림.다시 ? { 다시: true } : {}) });
        }

        const 반영시각 = new Date();
        const 반영후스냅샷파일 = path.join(기록폴더, '반영후스냅샷.json');
        const 커밋있음 = spawnSync('git', ['cat-file', '-e', `${올림.커밋}^{commit}`], { cwd: 자료.공용, windowsHide: true }).status === 0;
        if (커밋있음) {
          try {
            JSON쓰기(반영후스냅샷파일, 깨끗한스냅샷재기({
              공용: 자료.공용,
              커밋: 올림.커밋,
              시도방: 자료.시도폴더,
              RSI방: 자료.RSI방,
              지금: 반영시각,
              오늘: KST날(반영시각),
              건강재기,
            }));
          } catch { /* fallback은 앞스냅샷파일 */ }
        }
        const 끝결과 = 끝내기('올림', null, {
          ...남길,
          커밋: 올림.커밋,
          바탕blob,
          반영시각: 반영시각.toISOString(),
          끝: 반영시각.toISOString(),
          바이트같음: 올림.바이트같음,
          ...(fs.existsSync(반영후스냅샷파일) ? { 반영후스냅샷파일 } : {}),
        });
        const 보고문 = [
          `[SYNK 자기 개선 보고 (${자료.기준날})] 시스템 건강 계기판을 바탕으로 문서 정리를 마치고 교차 검수와 시험을 통과해 반영했습니다.`,
          '',
          `- 정리한 곳: ${경로들.join(', ')}`,
          `- 바뀐 점: ${말.전} 그래서 ${말.후} (군살 지표 ${판.전후개선.전군살}건에서 ${판.전후개선.후군살}건으로 감소)`,
          `- 되돌리기가 필요하면 이 명령을 실행하세요: node tools/크레딧작업/자기개선.js 되돌리기 ${올림.커밋.slice(0, 8)} --실행`,
          ...(제안들.length ? ['', '큰 재설계 제안:', ...제안들.map((p, i) => `${i + 1}. ${p.제목}: ${p.이득} (${p.근거}) / ${p.질문}`)] : []),
        ].join('\n');
        try { 알림고정(보고문); } catch { /* 이미 올린 커밋 상태는 유지한다 */ }
        return 끝결과;
      } catch (e) {
        return 끝내기('못 고침', `사후 예외: ${e.message}`, { ...남길, 다시: true });
      } finally {
        try { fs.rmSync(path.join(자료.시도폴더, 'repo'), { recursive: true, force: true, maxRetries: 3 }); } catch { /* 다음 회차 */ }
      }
    },
  };
  // 사후가 실행 기록을 마감한 직후 워크스페이스에 올린다. 동기화 실패는 사후 결과를 바꾸지 않는다.
  const 원래사후 = 작업.사후;
  작업.사후 = async function 사후(결과, 자료) {
    try { return await 원래사후.call(this, 결과, 자료); } finally { await 동기화하기(자료?.RSI방, new Date()); }
  };
  return 작업;
}

/** workspace-decisions.json에서 「안 함」으로 정한 제안 제목(지시문 안내용, 최대 10개) */
function 안함제목들(RSI방) {
  try {
    return (자기개선동기.판단읽기(RSI방)?.판단 || []).filter((d) => d.status === '안 함' && d.제목)
      .slice(-10).map((d) => 시스템건강.다듬기(d.제목, 80)).filter(Boolean);
  } catch { return []; }
}

/**
 * 수동 되돌리기 이후 일치하는 실행 기록을 동기화한다(C-5/GC5/GD7). 멈춤.json 잠금 안에서 멈춤을 먼저 쓰고 기록을 맞춘다.
 * 이 대상의 진행수동되돌림은 끝났으니 빼고, 진행 때문에만 만든 파일이라는 표시도 지운다(이제 진짜 멈춤 까닭이 있다).
 */
function 수동되돌림기록맞추기({ RSI방, 실행방 = path.join(RSI방, 'runs'), 대상커밋, 되돌린커밋, 때 = new Date().toISOString(), 교훈쓰기 = 교훈기록 }) {
  return 멈춤잠금실행(RSI방, () => {
    const 멈춤파일 = path.join(RSI방, '멈춤.json');
    const 기존멈춤 = JSON읽기(멈춤파일) || {};
    // 앞선 자동 되돌림 멈춤의 시도(실행 id)는 지운다. 남기면 다음 회차 올림맞추기가 그 시도를 맞추며(v.시도 === id)
    // 이제 수동 되돌림 까닭을 담은 멈춤.json을 지워 무인 개선이 저절로 다시 돈다(E2).
    const { 진행으로만듦: _진행표시, 진행수동되돌림: 옛진행, 시도: _옛시도, ...기존나머지 } = 기존멈춤;
    const 남은진행 = (Array.isArray(옛진행) ? 옛진행 : []).filter((x) => x?.대상커밋 !== 대상커밋);
    JSON쓰기(멈춤파일, { ...기존나머지, 까닭: '수동 되돌리기 명령 실행', 커밋: 대상커밋, 되돌린커밋, 때, ...(남은진행.length ? { 진행수동되돌림: 남은진행 } : {}) });
    const 대상들 = 기록들(실행방);
    const 대기 = [...(Array.isArray(기존멈춤.대기수동되돌림) ? 기존멈춤.대기수동되돌림 : [])];
    let 맞춤 = 0;
    let 건너뜀 = 0;
    for (const r of 대상들) {
      const 일치 = r.커밋 === 대상커밋 || (r.올릴커밋들 || []).some((x) => x?.커밋 === 대상커밋);
      if (!일치 || r.상태 === '수동되돌림' || r.상태 === '되돌림') continue;
      if (r.상태 === '도는 중' && 살아있나(r.pid)) {
        건너뜀++;
        대기.push({ id: r.id, 대상커밋, 되돌린커밋, 때 });
        continue;
      }
      const { id, ...값 } = r;
      const 교훈항목 = {
        때,
        종류: r.종류 || 'doc-diet',
        경로들: r.경로들 || [],
        걸린기준: '수동 되돌림 명령',
        변화: {},
        커밋: 되돌린커밋,
        원본커밋: 대상커밋,
      };
      const 교훈 = 교훈안전기록(RSI방, 교훈항목, 교훈쓰기);
      JSON쓰기(path.join(실행방, id, '기록.json'), { ...값, 상태: '수동되돌림', 되돌림: { 커밋: 되돌린커밋, 때 }, ...교훈칸(교훈, 교훈항목) });
      맞춤++;
    }
    if (대기.length) {
      JSON쓰기(멈춤파일, { ...JSON읽기(멈춤파일), 대기수동되돌림: 대기 });
    }
    return {
      동기화: 건너뜀 === 0,
      맞춤,
      건너뜀,
      ...(건너뜀 ? { 이유: '진행 중인 대상 기록이 있어 멈춤 파일에 대기를 기록하고 덮어쓰기를 보류했다' } : {}),
    };
  });
}

// 끊긴 수동 되돌리기의 push 유예 시간. PC 앱은 되돌리기를 10분 만에 끊는데, Windows에서는 Node 부모가 끊겨도 자식 git push(한도 5분)가
// 남아 늦게 원격에 닿을 수 있다. 진행 기록의 때(push 직전)에서 이만큼 지나기 전에는 origin에 없어도 진행을 닫지 않는다.
const 수동되돌림유예ms = 10 * 60 * 1000;

/**
 * 올리는 도중 끊긴 수동 되돌리기(멈춤.json 진행수동되돌림)를 origin과 맞춘다(GA2). PC 앱이 시간 초과로 되돌리기를 끊은 뒤 바로 부르고,
 * 새벽 사전확인도 남은 진행을 이것으로 닫는다.
 *  - 되돌린 커밋이 origin/master에 있으면 기록을 맞추고 { 결과: '되돌림', 커밋, 대상커밋 }
 *  - 되돌리는 프로세스가 살아 있거나, 진행의 때에서 유예 시간(유예ms)이 지나지 않았으면 아무것도 지우지 않고 { 결과: '진행중' }
 *  - 프로세스가 끝났고 유예 시간도 지났는데 origin에 없으면 진행을 치우고(그 진행 때문에만 만든 멈춤.json이면 지운다) { 결과: '미반영' }
 *  - 진행 기록이 없으면 { 결과: '없음' }, git으로 확인하지 못하면 아무것도 바꾸지 않고 { 결과: '모름' }
 * 프로세스 생존은 origin을 받기 전에 본다. 받은 뒤에 보면, 그사이 push를 마치고 끝난 프로세스를 「끝났는데 origin에 없다」로 잘못 닫는다.
 * 내밀기끝남: 이 프로세스가 남긴 진행(pid가 내pid)의 push가 이 프로세스 안에서 스스로 끝났거나 아예 시작하지 않았음이 확정됐다
 * (수동되돌리기가 동기 push 호출의 종료 코드를 보고 정한다). 그 진행만 유예 없이 닫을 수 있다. 유예ms를 0으로 주지 않는다.
 */
function 수동되돌림확인맞추기({ RSI방, 실행방 = path.join(RSI방, 'runs'), 공용, 대상커밋, 지금 = new Date(), 유예ms = 수동되돌림유예ms, 받기 = true, git = 알림관문.git, 생존 = 살아있나, 내pid = process.pid, 내밀기끝남 = false, 교훈쓰기 = 교훈기록 }) {
  const 멈춤파일 = path.join(RSI방, '멈춤.json');
  const 이대상 = (x) => !!x && typeof x === 'object' && x.대상커밋 === 대상커밋;
  const 처음 = (JSON읽기(멈춤파일)?.진행수동되돌림 || []).filter(이대상);
  if (!처음.length) return { 결과: '없음', 대상커밋 };
  // 1) 생존 확인은 origin을 받기 전에 한다
  const 살아있음 = 처음.some((x) => x.pid !== 내pid && 생존(x.pid));
  if (받기) {
    try { git(공용, ['fetch', '-q', 'origin', 'master'], { 한도ms: 300000 }); } catch (e) {
      if (살아있음) return { 결과: '진행중', 대상커밋 };
      return { 결과: '모름', 대상커밋, 이유: `origin을 받지 못했다: ${시스템건강.다듬기(e.message, 120)}` };
    }
  }
  // 2) 이미 원격에 닿았으면 프로세스가 살아 있어도 맞춰 닫는다
  const 판들 = 처음.map((x) => ({ x, 판: 커밋조상판정(공용, x.되돌린커밋, 'refs/remotes/origin/master') }));
  const 품은 = 판들.find((p) => p.판 === '품음')?.x;
  if (품은) {
    const 동기화 = 수동되돌림기록맞추기({ RSI방, 실행방, 대상커밋, 되돌린커밋: 품은.되돌린커밋, 때: typeof 품은.때 === 'string' ? 품은.때 : new Date().toISOString(), 교훈쓰기 });
    return { 결과: '되돌림', 커밋: 품은.되돌린커밋, 대상커밋, 동기화 };
  }
  // 3) 원격에 없어도 아직 push가 닿을 수 있으면 진행과 멈춤.json을 그대로 둔다
  if (살아있음) return { 결과: '진행중', 대상커밋 };
  if (판들.some((p) => p.판 !== '안 품음')) return { 결과: '모름', 대상커밋, 이유: '되돌린 커밋이 origin에 있는지 확인하지 못했다' };
  const 지금ms = new Date(지금).getTime();
  const 유예지남 = (x) => (내밀기끝남 && x.pid === 내pid) || 지금ms - Date.parse(x.때) >= 유예ms;
  if (!처음.every(유예지남)) return { 결과: '진행중', 대상커밋 };
  멈춤잠금실행(RSI방, () => {
    const v = JSON읽기(멈춤파일);
    if (!v || typeof v !== 'object') return;
    const 끝난것 = new Set(처음.map((x) => x.되돌린커밋));
    const 남은 = (Array.isArray(v.진행수동되돌림) ? v.진행수동되돌림 : []).filter((x) => !(이대상(x) && 끝난것.has(x.되돌린커밋)));
    const 대기남음 = Array.isArray(v.대기수동되돌림) && v.대기수동되돌림.length > 0;
    if (v.진행으로만듦 === true && !남은.length && !대기남음) { fs.rmSync(멈춤파일, { force: true }); return; }
    const { 진행수동되돌림: _옛, ...나머지 } = v;
    JSON쓰기(멈춤파일, { ...나머지, ...(남은.length ? { 진행수동되돌림: 남은 } : {}) });
  });
  return { 결과: '미반영', 대상커밋 };
}

/**
 * 유호님 수동 되돌리기(CLI 되돌리기 <커밋> [--실행]). 자기 개선이 올린 커밋만 되돌린다.
 * push 직전에 멈춤.json 진행수동되돌림에 { 대상커밋, 되돌린커밋, 때, pid }를 남겨, 도중에 끊겨도 되돌리기확인이나 다음 새벽 회차가
 * origin과 맞춰 기록을 닫는다. 실패나 중단으로 끝나면 그 자리에서 origin을 다시 보고 맞춘다.
 * push는 이 함수가 감싸 지켜본다(밀기: 실제 push, 기본은 안전되돌리기와 같은 git push). push가 종료 코드를 내고 스스로 끝났거나
 * 아예 시작하지 않았으면 이 프로세스의 진행은 바로 닫을 수 있다. 시간 초과로 끊겼거나 던졌으면 Windows에서 자식 git이 남아
 * 늦게 닿을 수 있어 유예 시간 동안 진행을 남긴다(되돌리기확인이나 다음 새벽 회차가 닫는다).
 */
function 기본되돌림밀기(cwd, cur) {
  const pr = spawnSync('git', ['push', '--porcelain', 'origin', `${cur}:refs/heads/master`], { cwd, encoding: 'utf8', windowsHide: true, timeout: 300000 });
  return { status: pr.status, 글: `${pr.stdout || ''}\n${pr.stderr || ''}` };
}
function 수동되돌리기({ 대상, 실행함 = false, 공용 = 공용작업본(), RSI방 = 기본RSI방(), 측정저장소 = 루트, 시도방 = 기본시도방(), 되돌림 = 자기관문.안전되돌리기, git = 알림관문.git, 받기 = true, 밀기 = 기본되돌림밀기, 교훈쓰기 = 교훈기록 }) {
  const 실행방 = path.join(RSI방, 'runs');
  const 커밋 = git(공용, ['rev-parse', '--verify', `${대상}^{commit}`]).toString('utf8').trim();
  const 자기관련커밋인가 = 기록들(실행방).some((r) => r.커밋 === 커밋 || (r.올릴커밋들 || []).some((x) => x?.커밋 === 커밋));
  if (!자기관련커밋인가) return { 결과: '실패', 이유: '자기 개선 작업이 올린 커밋만 되돌릴 수 있다' };
  const 시도폴더 = path.join(시도방, `manual-rev-${Date.now()}`);
  JSON쓰기(path.join(시도폴더, '.rsi-owner.json'), { rsiDir: path.resolve(RSI방), pid: process.pid, 시작: new Date().toISOString() });
  let 진행남김 = false;
  const 밀기전 = (되돌린커밋) => {
    try {
      멈춤잠금실행(RSI방, () => {
        const 파일 = path.join(RSI방, '멈춤.json');
        const 있음 = fs.existsSync(파일);
        const 기존 = 있음 ? (JSON읽기(파일) || {}) : null;
        const 때 = new Date().toISOString();
        const 진행 = [...(Array.isArray(기존?.진행수동되돌림) ? 기존.진행수동되돌림 : []), { 대상커밋: 커밋, 되돌린커밋, 때, pid: process.pid }];
        JSON쓰기(파일, 있음
          ? { ...기존, 진행수동되돌림: 진행 }
          : { 까닭: '수동 되돌리기를 올리는 중', 커밋, 때, 진행으로만듦: true, 진행수동되돌림: 진행 });
      });
      진행남김 = true;
      return true;
    } catch { return false; }
  };
  // push가 끝났음이 확정되지 않은 적이 한 번이라도 있으면(종료 코드 없이 끊김 · 던짐) 참이다
  let 밀기끊김 = false;
  const 지켜본밀기 = (cwd, cur) => {
    let 민;
    try { 민 = 밀기(cwd, cur); } catch (e) { 밀기끊김 = true; throw e; }
    if (!Number.isInteger(민?.status)) 밀기끊김 = true;
    return 민;
  };
  let r = 되돌림({ 공용, 루트: 측정저장소, 대상커밋: 커밋, 시도폴더, 까닭: '유호님 수동 되돌리기 요청', 마른실행: !실행함, 받기, 밀기전, 밀기: 지켜본밀기 });
  let 동기화 = null;
  let 확인 = null;
  if (실행함 && r.결과 === '되돌림') {
    동기화 = 수동되돌림기록맞추기({ RSI방, 실행방, 대상커밋: 커밋, 되돌린커밋: r.커밋, 교훈쓰기 });
  } else if (실행함 && 진행남김) {
    // 되돌림 호출이 돌아온 뒤다. 이 프로세스의 push가 스스로 끝났거나 시작하지 않았을 때만 그 진행을 유예 없이 닫는다
    확인 = 수동되돌림확인맞추기({ RSI방, 실행방, 공용, 대상커밋: 커밋, 받기, git, 내밀기끝남: !밀기끊김, 교훈쓰기 });
    if (확인.결과 === '되돌림') {
      r = { 결과: '되돌림', 커밋: 확인.커밋, 대상커밋: 커밋 };
      동기화 = 확인.동기화;
    }
  }
  return { ...r, ...(동기화 ? { 동기화 } : {}), ...(확인 ? { 확인: 확인.결과 } : {}) };
}

/** 워크스페이스나 솔리오에서 「안 함」으로 정한 재설계 후보를 뺀다(계기판 id, 예전 실행 카드 id, 제목 가운데 하나라도 맞으면). */
function 안함후보거르기(RSI방, 목록) {
  const 안함판단 = (자기개선동기.판단읽기(RSI방)?.판단 || []).filter((d) => d.status === '안 함');
  const 안함 = new Set(안함판단.map((d) => d.id));
  const 안함제목 = new Set(안함판단.map((d) => 자기개선동기.제목정규(d.제목)).filter(Boolean));
  return (Array.isArray(목록) ? 목록 : []).filter((x) => !(
    안함.has(자기개선동기.제안아이디(x))
    || 안함.has(자기개선동기.제안아이디({ 영역: '제안', 제목: x?.제목 }))
    || 안함제목.has(자기개선동기.제목정규(x?.제목))
  ));
}

const 작업 = 만들기();

if (require.main === module) {
  const argv = process.argv.slice(2);
  const cmd = argv[0];
  const 측정저장소 = process.env.SYNK_RSI_MEASURE ? path.resolve(process.env.SYNK_RSI_MEASURE) : 루트;
  if (cmd === '마른실행') {
    const idx = argv.indexOf('--오늘');
    const 오늘 = idx >= 0 && argv[idx + 1] ? argv[idx + 1] : KST날(new Date());
    const RSI방 = 기본RSI방();
    const 공용 = 공용작업본();
    const 스냅샷 = 시스템건강.재기({ 저장소: 측정저장소, 공용, 기준날: 오늘 });
    const 자동후보 = (스냅샷.후보?.자동고침 || []).slice(0, 2);
    const 자료 = {
      id: 'dryrun',
      RSI방,
      사본: 측정저장소,
      기준날: 오늘,
      스냅샷,
      자동후보,
      재설계후보: 안함후보거르기(RSI방, 스냅샷.후보?.재설계),
      안함제안: 안함제목들(RSI방),
      교훈들: 최근교훈들(RSI방, 10),
    };
    console.log(작업.지시문(자료));
  } else if (cmd === '되돌리기' && argv[1]) {
    const r = 수동되돌리기({ 대상: argv[1], 실행함: argv.includes('--실행'), 측정저장소 });
    if (r.동기화 && !r.동기화.동기화) console.error(`경고: ${r.동기화.이유 || '실행 기록 동기화 일부 건너뜀'}`);
    console.log(JSON.stringify(r, null, 2));
    if (r.결과 === '실패') process.exitCode = 1;
  } else if (cmd === '되돌리기확인' && argv[1]) {
    // PC 앱이 되돌리기를 시간 초과로 끊은 뒤 부른다. 결과: 되돌림 · 진행중 · 미반영 · 없음 · 모름
    const 공용 = 공용작업본();
    let 대상커밋 = argv[1];
    try { 대상커밋 = 알림관문.git(공용, ['rev-parse', '--verify', `${argv[1]}^{commit}`]).toString('utf8').trim(); } catch { /* 받지 않은 커밋이면 적힌 그대로 맞댄다 */ }
    const r = 수동되돌림확인맞추기({ RSI방: 기본RSI방(), 공용, 대상커밋 });
    console.log(JSON.stringify(r, null, 2));
    if (r.결과 === '모름') process.exitCode = 1;
  } else {
    console.error('사용: node tools/크레딧작업/자기개선.js 마른실행 [--오늘 YYYY-MM-DD] | 되돌리기 <커밋> [--실행] | 되돌리기확인 <커밋>');
    process.exitCode = 1;
  }
}

module.exports = {
  ...작업,
  만들기,
  기본RSI방,
  기록들,
  멈출까,
  하루한번알림,
  올림맞추기,
  되돌림보기,
  수동되돌림기록맞추기,
  수동되돌림확인맞추기,
  수동되돌림유예ms,
  수동되돌리기,
  멈춤잠금실행,
  멈춤기록,
  자동동기화허용,
  안함후보거르기,
  남은것치우기,
  뒤스냅샷찾기,
  뒤스냅샷후보들,
  최근교훈들,
  교훈기록,
  교훈안전기록,
};
