import path from 'node:path';
import fs from 'node:fs';
import { shareSegmentsAt } from '../../lib/원장스풀공유.mjs';
import { 가리기, 원자JSON } from '../lib/공통.mjs';
import { 민감가리기, 링크가리기, 알린묶음읽기, 대기읽기, 대기쓰기, 대기최대, 초안알린묶음읽기, 초안대기읽기, 초안대기쓰기, 초안건열쇠, 초안부모열쇠, 초안대기최대, 초안알린묶음최대 } from '../bin/메일훑기.mjs';
import { 알리기 } from './shared.mjs';

// ---------- 메일 · 건강 ----------

export const 알린묶음최대 = 200;

export const 알림줄상한 = 20, 알림글상한 = 3000, 낮출횟수 = 3, 뺄횟수 = 5;

/**
 * 중요 메일 무음 알림 글(순수). 줄마다 다시 가리고 링크를 지우고 길이를 자른다.
 * 제목 1줄을 더해 줄수 · 글자수 상한을 넘지 않는다(기본 20줄 · 3000자, 「…(잘림)」 꼬리까지 안에 든다).
 */
export function 중요메일글(important, now, { 줄상한 = 알림줄상한, 글상한 = 알림글상한 } = {}) {
  const 시각 = new Date(now + 9 * 3600_000).toISOString().slice(0, 16).replace('T', ' ');
  const 줄 = important.filter((l) => typeof l === 'string' && l.trim()).slice(0, Math.max(0, 줄상한 - 1))
    .map((l) => `- ${가리기(링크가리기(민감가리기(l.replace(/\s+/g, ' ').trim())), 300)}`);
  const 글 = 가리기([`[중요 메일] ${시각}`, ...줄].join('\n'), Infinity);
  return 글.length > 글상한 ? `${글.slice(0, 글상한 - 1)}…` : 글;
}

const 남은꼬리 = (남김) => `\n(남은 중요 알림 ${new Set(남김.flatMap((b) => b.lines)).size}건은 다음 회차에 이어서 보내요.)`;
const 줄수 = (글) => 글.split('\n').length;

/**
 * 대기 묶음들을 오래된 순으로 한 통에 담는다(순수) → { 이번, 남김, 글 }.
 * 제목 1줄 + 알림 줄 + (뒤에 남는 묶음이 있으면) 꼬리 1줄을 합친 실제 글이 20줄 · 3000자 안일 때만 묶음을 싣고, 넘치는 묶음부터는 남김으로 미룬다(GPT GA7).
 * 첫 묶음 하나는 예산보다 커도 늘 싣되 꼬리 자리를 비우고 잘라 싣는다(영구 정체 방지). 시스템 안내는 맨 앞에 둔다(Fable #1).
 */
export function 중요묶음고르기(보낼, now) {
  const 앞 = (x) => (x.system || x.batchKey == null ? -Infinity : x.at);
  const 차례 = 보낼.map((b, i) => [b, i]).sort(([x, i], [y, j]) => 앞(x) - 앞(y) || i - j).map(([b]) => b);
  const 이번 = [], 남김 = [];
  let 줄 = [];
  차례.forEach((b, i) => {
    if (남김.length) { 남김.push(b); return; }
    // 시스템 안내 · 자동 복구 줄은 다른 묶음과 문구가 같아도 합치지 않는다. 묶음마다 한 줄씩 남아야 몇 묶음을 놓쳤는지 보인다(GPT GA2).
    const 새줄 = [...new Set(b.lines)];
    const 합 = b.system || b.downgraded ? [...줄, ...새줄] : [...줄, ...새줄.filter((l) => !줄.includes(l))];
    const 뒤 = 차례.slice(i + 1);
    const 후보 = 중요메일글(합, now, { 줄상한: Infinity, 글상한: Infinity }) + (뒤.length ? 남은꼬리(뒤) : '');
    if (!이번.length || (줄수(후보) <= 알림줄상한 && 후보.length <= 알림글상한)) { 이번.push(b); 줄 = 합; } else 남김.push(b);
  });
  const 꼬리 = 남김.length ? 남은꼬리(남김) : '';
  const 글 = 중요메일글(줄, now, { 줄상한: 알림줄상한 - (꼬리 ? 1 : 0), 글상한: 알림글상한 - 꼬리.length }) + 꼬리;
  return { 이번, 남김, 글 };
}

/**
 * 같은 묶음이 3번 실패하면 안전 평문 1줄로 낮춘다(독성 묶음 격리).
 * 묶음 열쇠 전체를 붙여, 앞 여섯 자가 같은 서로 다른 묶음도 낮춘 줄이 한 통에서 합쳐지지 않게 한다(GPT GA5 · GA8).
 */
const 낮추기 = (b) => {
  const origCount = b.origCount ?? b.lines.length;
  const 표식 = typeof b.batchKey === 'string' && b.batchKey ? ` #${b.batchKey}` : '';
  return { ...b, downgraded: true, origCount, lines: [`[자동 복구${표식}] 중요 알림 ${origCount}건 전송이 반복 실패했어요 — 요약 파일에서 확인해 주세요`] };
};

// ---------- 답장 초안 무음 알림 ----------

const 세겹 = (l, n) => 가리기(링크가리기(민감가리기(String(l ?? ''))), n);

/**
 * 답장 초안 무음 알림 글(순수). 항목은 초안 { 계정, 대상, 제목, 본문, 확인필요 } 또는 평문 안내 { system: true, 줄 }(문자열도 평문)이다.
 * 보내기 직전에 모든 칸을 다시 가리고 링크를 지운다. 글상한을 넘으면 「…」로 자른다.
 */
export function 초안메일글(drafts, now, { 글상한 = 알림글상한 } = {}) {
  const 시각 = new Date(now + 9 * 3600_000).toISOString().slice(0, 16).replace('T', ' ');
  const 덩이 = [];
  let 번 = 0;
  for (const d of Array.isArray(drafts) ? drafts : []) {
    if (typeof d === 'string' || d?.system || d?.downgraded) {
      const 줄 = typeof d === 'string' ? d : d.줄;
      if (typeof 줄 === 'string' && 줄.trim()) 덩이.push(`- ${세겹(줄.replace(/\s+/g, ' ').trim(), 300)}`);
      continue;
    }
    if (!d || typeof d.본문 !== 'string' || !d.본문.trim()) continue;
    번 += 1;
    const 한줄 = (v, n) => 세겹(String(v ?? '').replace(/\s+/g, ' ').trim(), n);
    const 본문 = String(d.본문).replace(/\r\n?/g, '\n').replace(/[\u0000-\u0009\u000b-\u001f\u007f]+/g, ' ').split('\n').slice(0, 12).map((l) => 세겹(l.trim(), 600)).join('\n').trim();
    const 확인 = Array.isArray(d.확인필요) ? d.확인필요.filter((x) => typeof x === 'string' && x.trim()).slice(0, 5).map((x) => 한줄(x, 60)) : [];
    덩이.push([`[${번}] ${한줄(d.계정, 120)} → ${한줄(d.대상, 200)}`, `제목: ${한줄(d.제목, 150)}`, ...(확인.length ? [`확인 필요: ${확인.join(', ')}`] : []), 본문].join('\n'));
  }
  const 글 = 가리기([`[답장 초안] ${시각}`, ...덩이].join('\n\n'), Infinity);
  return 글.length > 글상한 ? `${글.slice(0, 글상한 - 1)}…` : 글;
}

/** 대기 묶음 하나의 알림 항목들: 안내 · 낮춘 묶음은 평문 줄, 보통 묶음은 초안들. */
const 초안항목 = (b) => (b.system || b.downgraded ? (b.lines || []).map((줄) => ({ system: true, 줄 })) : (b.drafts || []));
const 초안건수 = (b) => (b.system ? 0 : b.downgraded ? (b.origCount || 1) : (b.drafts || []).length);
const 초안꼬리 = (남김, 이어서 = false) => `\n(남은 답장 초안 ${남김.reduce((s, b) => s + 초안건수(b), 0)}건은 ${이어서 ? '바로 이어서' : '다음 회차에 이어서'} 보내요.)`;
/** 한 회차에 [답장 초안]을 많아야 몇 통 보내나. 긴 초안 3건도 잘리지 않고 2통에 다 간다(GA6). */
export const 최대초안전송 = 2;

/**
 * 답장 초안 대기 묶음들을 오래된 순으로 한 통(3000자)에 담는다(순수) → { 이번, 남김, 글 }.
 * 꼬리까지 합친 실제 글이 3000자 안일 때만 싣고, 넘치는 묶음부터는 남긴다.
 * 첫 묶음이 커도 싣는다(영구 정체 방지). 다만 초안이 여럿 든 옛 묶음이면 들어가는 앞 초안만 싣고 나머지는 <열쇠>:r<k> 묶음으로 남겨 잘려 사라지지 않게 한다(GA6).
 * 이어서가 참이면 같은 회차에 한 통 더 보낸다는 꼬리를 단다.
 */
export function 초안묶음고르기(보낼, now, { 이어서 = false } = {}) {
  const 앞 = (x) => (x.system || x.batchKey == null ? -Infinity : x.at);
  const 차례 = 보낼.map((b, i) => [b, i]).sort(([x, i], [y, j]) => 앞(x) - 앞(y) || i - j).map(([b]) => b);
  const 이번 = [], 남김 = [];
  let 항목 = [];
  const 들어감 = (합, 뒤) => 초안메일글(합, now, { 글상한: Infinity }).length + (뒤.length ? 초안꼬리(뒤, 이어서).length : 0) <= 알림글상한;
  // 옛 다건 묶음을 앞 n건과 나머지로 나눈다. 나머지는 새 열쇠 · 시도 횟수 0으로 남는다.
  const 나눔 = (b, 초안들, n) => {
    const { tries: _t, ...r } = b;
    return { 앞b: { ...b, drafts: 초안들.slice(0, n) }, 뒤b: { ...r, batchKey: b.batchKey ? `${b.batchKey}:r${n}` : b.batchKey, drafts: 초안들.slice(n) } };
  };
  차례.forEach((b, i) => {
    if (남김.length) { 남김.push(b); return; }
    const 합 = [...항목, ...초안항목(b)];
    const 뒤 = 차례.slice(i + 1);
    if (들어감(합, 뒤)) { 이번.push(b); 항목 = 합; return; }
    if (이번.length) { 남김.push(b); return; }
    const 초안들 = !b.system && !b.downgraded && Array.isArray(b.drafts) ? b.drafts : [];
    if (초안들.length > 1) {
      let k = 1;
      while (k + 1 < 초안들.length && 들어감(초안들.slice(0, k + 1), [나눔(b, 초안들, k + 1).뒤b, ...뒤])) k += 1;
      const { 앞b, 뒤b } = 나눔(b, 초안들, k);
      이번.push(앞b); 항목 = 초안항목(앞b); 남김.push(뒤b);
      return;
    }
    이번.push(b); 항목 = 합;
  });
  const 꼬리 = 남김.length ? 초안꼬리(남김, 이어서) : '';
  const 글 = 초안메일글(항목, now, { 글상한: 알림글상한 - 꼬리.length }) + 꼬리;
  return { 이번, 남김, 글 };
}

/** 같은 초안 묶음이 3번 실패하면 안전 평문 한 줄로 낮춘다(본문은 요약 파일에 남아 있다). */
const 초안낮추기 = (b) => {
  const origCount = b.origCount ?? (b.drafts || []).length;
  const 표식 = typeof b.batchKey === 'string' && b.batchKey ? ` #${b.batchKey}` : '';
  const { drafts: _d, ...나머지 } = b;
  return { ...나머지, downgraded: true, origCount, lines: [`[자동 복구${표식}] 답장 초안 ${origCount}건 전송이 반복 실패했어요 — 요약 파일에서 확인해 주세요`] };
};

/** [답장 초안] 대기열을 보낸다. [중요 메일]과 같은 규칙(중복 막기 · 손상 · 만료 안내 · 3번 낮춤 · 5번 뺌 · 동시 추가 보존)을 따른다. */
async function 초안보내기(c, r, dir, now, 더적기) {
  const 초안 = Array.isArray(r?.drafts) ? r.drafts.filter((d) => d && typeof d === 'object') : [];
  const 키 = typeof r?.batchKey === 'string' && r.batchKey ? r.batchKey : null;
  let 보낸묶음 = [], 대기 = { 묶음: [], 정리할것: false, 만료수: 0, 손상: false };
  try { 보낸묶음 = 초안알린묶음읽기(dir); 대기 = 초안대기읽기(dir, now, 보낸묶음); } catch (e) { c.log(`답장 초안 대기열을 읽지 못함(${가리기(e?.code || e?.message || '', 80)})`); }
  // 대기 묶음은 늘 1건이다(초안대기읽기가 옛 다건 묶음을 <열쇠>:d<i>로 펼친다). 그래도 여러 건이 오면 여기서 다시 건별로 펼쳐, 부모 열쇠를 보낸 기록에 적지 않는다(GA1 · GA8).
  const 보낼 = 대기.묶음.flatMap((b) => (!b.system && !b.downgraded && Array.isArray(b.drafts) && b.drafts.length > 1 && b.batchKey
    ? b.drafts.map((d, i) => ({ ...b, batchKey: 초안건열쇠(b.batchKey, i), drafts: [d] })).filter((x) => !보낸묶음.includes(x.batchKey))
    : [b]));
  let 중복 = false;
  if (초안.length) {
    // 초안은 건마다 따로 큐잉한다(<batchKey>:d<i>, GA6). 예전처럼 묶음 열쇠 하나로 이미 보냈으면 모두 중복이다.
    if (키 && 보낸묶음.includes(키)) 중복 = true;
    else {
      초안.forEach((d, i) => {
        const 건키 = 키 ? 초안건열쇠(키, i) : null;
        if (건키 && 보낸묶음.includes(건키)) { 중복 = true; return; }
        // 옛 1건 묶음(<열쇠>)으로 대기 중이면 같은 초안이다(GA4).
        if (건키 && 보낼.some((b) => b.batchKey === 초안부모열쇠(건키))) return;
        if (!건키 || !보낼.some((b) => b.batchKey === 건키)) 보낼.push({ batchKey: 건키, at: now, drafts: [d] });
      });
    }
  }
  const 손상 = !!(대기.손상 || r?.detail?.pendingDraftsCorrupt);
  const 만료수 = (대기.만료수 || 0) + (Number(r?.detail?.pendingDraftsExpired) || 0);
  if (손상 || 만료수 > 0) 보낼.unshift({ batchKey: `sys-draft-loss-${now}`, system: true, at: now, lines: [`답장 초안 일부(만료 ${만료수}묶음${손상 ? ' · 대기열 파일 손상' : ''})를 보내지 못했어요 — 요약 파일을 확인해 주세요`] });
  if (!보낼.length) {
    if (중복) 더적기({ draftsNotified: 'duplicate' });
    if (대기.정리할것) try { 초안대기쓰기(dir, []); } catch { /* 다음 회차가 다시 정리한다 */ }
    return;
  }
  // 3000자를 넘으면 같은 회차에 최대초안전송(2)통까지 이어 보내고, 그래도 남으면 다음 회차로 넘긴다(GA6).
  // 한 통이라도 실패하면 거기서 멈추고, 실패한 통의 묶음만 시도 횟수를 올린다.
  let 보낼남은 = 보낼, 남은대기 = [], 뺀수 = 0, ok = true;
  const 보낸키 = [];
  for (let 통 = 0; 보낼남은.length && 통 < 최대초안전송; 통 += 1) {
    const { 이번, 남김, 글 } = 초안묶음고르기(보낼남은, now, { 이어서: 통 + 1 < 최대초안전송 });
    if (await 알리기(c, 글)) { 보낸키.push(...이번.map((b) => b.batchKey).filter(Boolean)); 보낼남은 = 남김; continue; }
    ok = false;
    for (const b of 이번) {
      if (!b.batchKey) continue;
      const tries = (b.tries || 0) + 1;
      if (tries >= 뺄횟수) { 뺀수 += 1; continue; }
      남은대기.push(tries >= 낮출횟수 && !b.downgraded ? 초안낮추기({ ...b, tries }) : { ...b, tries });
    }
    남은대기.push(...남김.filter((b) => b.batchKey));
    보낼남은 = [];
  }
  남은대기.push(...보낼남은.filter((b) => b.batchKey));
  let 떨군 = 0;
  try {
    let 새보낸묶음 = 보낸묶음;
    if (보낸키.length) {
      새보낸묶음 = [...보낸묶음, ...보낸키.filter((k) => !보낸묶음.includes(k))].slice(-초안알린묶음최대);
      원자JSON(path.join(dir, 'notified-draft-batches.json'), { schema: 'synk-auto-mail-notified-drafts/v1', batches: 새보낸묶음 }, 0o600);
    }
    // 보내는 동안 다른 실행이 넣은 묶음은 덮어쓰지 않고 함께 남긴다.
    const 다룬 = new Set([...보낼, ...남은대기].map((b) => b.batchKey).filter(Boolean));
    for (const b of 초안대기읽기(dir, now, 새보낸묶음).묶음) if (!다룬.has(b.batchKey)) { 다룬.add(b.batchKey); 남은대기.push(b); }
    const { 밀린수 } = 초안대기쓰기(dir, 남은대기);
    if (밀린수) { c.log(`답장 초안 대기열이 넘쳐 옛 묶음 ${밀린수}개를 뺐음`); 떨군 += 밀린수; }
  } catch (e) { c.log(`답장 초안 알림 기록을 쓰지 못함(${가리기(e?.code || e?.message || '', 80)})`); }
  더적기({ draftsNotified: ok });
  if (뺀수) { c.log(`답장 초안 ${뺀수}묶음이 다섯 번 실패해 대기열에서 뺐음`); 떨군 += 뺀수; }
  if (떨군) 더적기({ droppedDrafts: (r.detail?.droppedDrafts || 0) + 떨군 });
  const 남은 = 남은대기.slice(-초안대기최대);
  if (남은.length) 더적기({ pendingDrafts: 남은.length, oldestPendingDraftAgeHours: Math.max(0, Math.floor((now - Math.min(...남은.map((b) => b.at))) / 3_600_000)) });
}

// 이 계정이 쓰는 mail-sweep 폴더 안에서만 교체한다. 지문과 임의 필드는 전송하지 않는다.
export async function exportMailAdvisory(c) {
  if (!c?.p?.state || !c.p.exports) return null;
  const { default: 진단 } = await import('../../lib/메일고유진단.js');
  const { default: { assertNoSymlinkChain, writeJsonAtomicSync } } = await import('../../lib/cortex-common.cjs');
  const env = c.env ?? process.env;
  const statsFile = env.SYNK_MAIL_ADVISORY_STATS || path.join(c.p.state, 'mail', 진단.filename);
  const summary = 진단.요약메일자문통계(진단.읽기메일자문통계({ statsFile }));
  if (!summary) return null;
  const dir = path.resolve(c.p.exports, 'mail-sweep'), file = path.join(dir, 진단.filename);
  const rootDir = path.parse(file).root;
  assertNoSymlinkChain(rootDir, file);
  fs.mkdirSync(dir, { recursive: true, mode: 0o750 });
  const st = fs.lstatSync(file, { throwIfNoEntry: false });
  if (st && !st.isFile()) throw Error('INVALID_ADVISORY_TARGET');
  writeJsonAtomicSync(file, summary, { mode: 0o640, rootDir });
  return 'ok';
}

async function mailSweep(c) {
  const 자문들 = [];
  try { return await 메일처리(c, 자문들); }
  finally {
    try {
      await Promise.allSettled(자문들);
      await exportMailAdvisory(c);
    } catch { /* 통계 파일 오류는 메일 상태와 알림에 영향을 주지 않는다. */ }
  }
}

async function 메일처리(c, 자문들) {
  const boxDir = c.env?.SYNK_TIER4_SPOOL_DIR || process.env.SYNK_TIER4_SPOOL_DIR;
  let r;
  try {
    r = await c.메일({ p: c.p, now: c.now(), 판단env: c.env ?? process.env, 자문들 });
  } finally {
    if (boxDir) {
      try {
        const { default: 포집 } = await import('../../lib/고유학습포집.js');
        await 포집.flushLearningCaptures();
        shareSegmentsAt(boxDir);
      } catch { /* 공유 실패가 메일 처리 결과를 바꾸지 않는다. */ }
    }
  }
  // 중요 문구 · 답장 초안 원문은 실행 기록으로 넘기지 않는다(CA4). 건수(detail.important · drafts)와 notified만 남긴다.
  const 반환 = ({ important: _imp, drafts: _drafts, ...나머지 }) => 나머지;
  if (r?.status === 'skipped' && r.code === 'NO_ACCOUNTS') return 반환(r);
  const dir = path.join(c.p.state, 'mail');
  const now = c.now();
  const 중요 = Array.isArray(r?.important) ? r.important.filter((l) => typeof l === 'string' && l.trim()) : [];
  const 키 = typeof r?.batchKey === 'string' && r.batchKey ? r.batchKey : null;
  const 더적기 = (o) => { r.detail = { ...(r.detail || {}), ...o }; };
  // 지난 회차에 못 보낸 묶음(pending-alerts.json)과 이번 묶음을 합쳐 보낸다. 같은 batchKey는 한 번만(GA1 · CA1).
  let 보낸묶음 = [], 대기 = { 묶음: [], 정리할것: false, 만료수: 0, 손상: false };
  try { 보낸묶음 = 알린묶음읽기(dir); 대기 = 대기읽기(dir, now, 보낸묶음); } catch (e) { c.log(`중요 메일 대기열을 읽지 못함(${가리기(e?.code || e?.message || '', 80)})`); }
  const 보낼 = [...대기.묶음];
  let 중복 = false;
  if (중요.length) {
    if (키 && 보낸묶음.includes(키)) 중복 = true;
    else if (!키 || !보낼.some((b) => b.batchKey === 키)) 보낼.push({ batchKey: 키, at: now, lines: 중요 });
  }
  // 대기열이 깨졌거나 7일이 지나 빠진 알림이 있으면 침묵하지 않고 안내 한 줄을 싣는다(Fable #1).
  const 손상 = !!(대기.손상 || r?.detail?.pendingCorrupt);
  const 만료수 = (대기.만료수 || 0) + (Number(r?.detail?.pendingExpired) || 0);
  // 안내에도 고유 열쇠를 붙여, 전송이 실패하면 대기열에 남아 다음 회차에 다시 보낸다(GPT GA6).
  if (손상 || 만료수 > 0) 보낼.unshift({ batchKey: `sys-loss-${now}`, system: true, at: now, lines: [`중요 알림 일부(만료 ${만료수}묶음${손상 ? ' · 대기열 파일 손상' : ''})를 보내지 못했어요 — 요약 파일을 확인해 주세요`] });
  if (보낼.length) {
    const { 이번, 남김, 글 } = 중요묶음고르기(보낼, now);
    const ok = await 알리기(c, 글);
    let 남은대기 = [], 뺀수 = 0;
    if (ok) 남은대기 = 남김.filter((b) => b.batchKey);
    else {
      // 실패하면 이번에 실었던 묶음만 시도 횟수를 올린다. 3번이면 안전 평문으로 낮추고, 5번이면 대기열에서 뺀다.
      for (const b of [...이번, ...남김]) {
        if (!b.batchKey) continue;
        if (!이번.includes(b)) { 남은대기.push(b); continue; }
        const tries = (b.tries || 0) + 1;
        if (tries >= 뺄횟수) { 뺀수 += 1; continue; }
        남은대기.push(tries >= 낮출횟수 && !b.downgraded ? 낮추기({ ...b, tries }) : { ...b, tries });
      }
    }
    try {
      let 새보낸묶음 = 보낸묶음;
      if (ok) {
        const 키들 = 이번.map((b) => b.batchKey).filter(Boolean);
        if (키들.length) {
          새보낸묶음 = [...보낸묶음, ...키들.filter((k) => !보낸묶음.includes(k))].slice(-알린묶음최대);
          원자JSON(path.join(dir, 'notified-batches.json'), { schema: 'synk-auto-mail-notified/v1', batches: 새보낸묶음 }, 0o600);
        }
      }
      // 보내는 동안 다른 실행이 대기열에 새 묶음을 넣었을 수 있다. 다시 읽어 이번에 다루지 않은 묶음은 덮어쓰지 않고 함께 남긴다(GPT GA1).
      const 다룬 = new Set(보낼.map((b) => b.batchKey).filter(Boolean));
      for (const b of 대기읽기(dir, now, 새보낸묶음).묶음) if (!다룬.has(b.batchKey)) { 다룬.add(b.batchKey); 남은대기.push(b); }
      // 알림이 실패해도 요약과 커서는 되돌리지 않고, 다음 회차가 다시 보낸다. 못 실은 묶음(남김)도 그대로 남겨 이어 보낸다.
      const { 밀린수 } = 대기쓰기(dir, 남은대기);
      if (밀린수) { c.log(`중요 메일 대기열이 넘쳐 옛 묶음 ${밀린수}개를 뺐음`); 더적기({ droppedAlerts: (r.detail?.droppedAlerts || 0) + 밀린수 }); }
    } catch (e) { c.log(`중요 메일 알림 기록을 쓰지 못함(${가리기(e?.code || e?.message || '', 80)})`); }
    더적기({ notified: ok });
    if (뺀수) { c.log(`중요 메일 알림 ${뺀수}묶음이 다섯 번 실패해 대기열에서 뺐음`); 더적기({ droppedAlerts: (r.detail?.droppedAlerts || 0) + 뺀수 }); }
    // 건강 신호: 아직 못 보낸 묶음 수와 가장 오래 기다린 시간.
    const 남은 = 남은대기.slice(-대기최대);
    if (남은.length) 더적기({ pendingAlerts: 남은.length, oldestPendingAgeHours: Math.max(0, Math.floor((now - Math.min(...남은.map((b) => b.at))) / 3_600_000)) });
  } else {
    if (중복) 더적기({ notified: 'duplicate' });
    if (대기.정리할것) try { 대기쓰기(dir, []); } catch { /* 다음 회차가 다시 정리한다 */ }
  }
  // [중요 메일] 다음에 [답장 초안]을 보낸다. 여기서 무엇이 실패해도 메일 결과는 바꾸지 않는다.
  try { await 초안보내기(c, r, dir, now, 더적기); } catch (e) { c.log(`답장 초안을 보내지 못함(${가리기(e?.code || e?.message || '', 80)})`); }
  if (r.status === 'failed') await 알리기(c, `[메일 훑기] 다 읽지 못했어요(${r.code}). 다음 회차에 이어서 읽어요.`);
  return 반환(r);
}

export { mailSweep };
