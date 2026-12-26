// 줄 하나(gpt · grok · docs · muse)를 한 번 깨워 때가 된 일 가운데 가장 이른 것 하나를 돈다(설계 6-3).
// systemd 타이머가 2분마다 깨우고, 같은 줄은 systemd가 한 번에 하나만 돌린다. 상태는 state/lane-<줄>.json 하나다.
//  - 때가 된 일: 지금 또는 그 앞의 가장 늦은 회차가 마지막으로 돈 회차보다 새것이다. 12시간 넘게 늦으면 「건너뜀」.
//  - 실패하면 같은 회차를 30분 뒤 한 번 더 부른다. 다른 모델이나 유료 API로 넘어가지 않는다.
//  - 로그인 풀림 · 결제 오류는 줄을 멈추고 사람이 --다시켜기로 켠다. 몫 바닥은 풀리는 시각에 저절로 다시 돈다.
//  - gpt 줄은 선별 판정 묶음을 먼저 돈다(짧다). 다만 때가 된 수집이 20분 넘게 기다렸으면 수집이 먼저다.
//    한 번 깬 동안의 GPT 시간은 계정을 바꿔도 하나로 센다(systemd 85분 − 뒷정리 5분). 남은 시간은 부르기 바로 앞 한 곳(남은시간)에서 재고,
//    한 번 몫의 절반보다 짧으면 부르지 않는다. 앞 계정을 불렀으면 그 결과로 회차를 적고, 한 번도 못 불렀으면 「이번에는 돌지 않음」(NO_TIME)으로
//    회차를 그대로 두어 다음 깸이 새 시간으로 다시 돈다. 몫 읽기도 같은 함수로 묶어, 끝까지 가도 상태를 쓸 30초가 systemd 한도 안에 남는다.
//  - docs 줄은 회차가 아니라 10분마다 문서를 읽고, 설정의 쉬는 때(기본 04:55~06:00)에는 읽지 않는다.
//    블록의 회차는 블록에 적힌 날짜 · 시각에서 가장 가까운 그 일의 회차다(읽은 때가 아니다).
//    문서 글이 25만 자를 넘으면 문서 맨 앞부터 빈틈없이 이어진 안전한 블록만 지워 크기를 묶는다(문서정리).
//  - muse 줄은 Meta muse CLI로 공식 게시판을 훑는 탐색 보조다(12-04 약속). 계정 고르기와 시간 예산(남은시간 · 마감 · 끝마감 · NO_TIME)은
//    gpt 줄과 같고, 설정의 muse 칸이 틀리면 CONFIG_INVALID, 설정의 모델을 쓸 계정이 없으면 MODEL_UNAVAILABLE로 멈춘다(둘 다 --다시켜기로 풀림).
//    다만 로그인 풀림 · 몫 · 모델 막힘으로 멈춘 뒤 어느 계정이든 로그인 파일이 바뀌면(같은 라벨로 다시 로그인, 12-04 「로그인 파일만 바꾸면 바로 돈다」)
//    사람이 다시 켜지 않아도 다시 돌고, 로그인을 바꾼 때가 부르기와 겹쳐 놓쳤어도 1시간마다 다시 본다(muse다시보기 · 계정고르기).
//  - docs 줄의 runner: "agy" 일(12-11 contest-gemini)은 문서를 읽지 않고 agy(Ultra 구독)로 직접 돈다. 멈춤은 줄 전체가 아니라 s.agy에만 적어
//    agy가 몫 · 로그인 · 설정으로 멈춰도 다른 문서 읽기(content-gemini-* · info-gemini-*)는 그대로 돈다. 몫 멈춤은 풀리는 시각에 저절로 다시 돈다.
//    거꾸로 문서 읽기의 쉬는 때(pauseWindows) · gws 멈춤(s.state stopped)은 문서 읽기에만 걸고 agy는 막지 않는다(agy는 구글 문서를 쓰지 않는다).
//    agy 한 번(35분)이 도는 동안에도 같은 프로세스 안에서 문서를 10분마다 읽어(곁읽기 — s.state · job · slot은 건드리지 않는다) 문서 주기를 놓치지 않는다.
//  - 목록.json의 list 칸이 있는 일(12-26 contest-read-gpt)은 코드가 밤마다 모음 사이트 목록에서 담아 둔 새 글(목록보기.mjs)을 요청문 끝에 붙여 읽는다.
//    main인 일은 읽을 글이 없으면 AI를 부르지 않고 빈 회차로 적는다. 읽은 글의 번호는 회차 기록(read)에 남겨 다음 목록 보기가 뺀다.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  코드자리, 기본뿌리, 설정읽기, 줄들, 원자쓰기, 읽기JSON, 너그럽게읽기, 표시하기, 무작위, sha256, 폴더, 살아있나,
  iso, 서울날, 서울때, 회차표, 서울에서, 분, 시간, 하루,
} from './바탕.mjs';
import { 목록읽기, 최근회차, 회차들, 뮤즈만료, 회차담당, 문서닫음, 쉬는회차 } from './목록.mjs';
import { 가리기, 모두가리기 } from './가리기.mjs';
import { 답검사 } from './카드검사.mjs';
import * as gpt from './부르기gpt.mjs';
import * as grok from './부르기grok.mjs';
import * as muse from './부르기muse.mjs';
import * as agy from './부르기agy.mjs';
import * as 문서 from './문서읽기.mjs';
import * as 판정 from './판정.mjs';
import * as 예비 from './예비판정.mjs';
import { 읽을글, 붙일글, 다룬글 } from './목록보기.mjs';

export const 원문꼴 = 'synk-collect-raw/v1';
const 늦음한도 = 12 * 시간;
const 다시때 = 30 * 분;
const 문서간격 = 10 * 분;
const 문서예산 = 7 * 분;
const 문서정리기준 = 250_000; // 문서 글자 수가 이것을 넘을 때만 오래된 블록을 지운다(documents.get 8MB 한도 전에 크기를 묶는다)
const 문서정리때 = 2 * 시간; // 쓸 수 있는 결과로 받아 둔 지 이만큼 지난 블록부터 지운다
const 판정먼저한도 = 20 * 분;
// gpt 줄 한 번 깸의 시간: 한도는 systemd/synk-collect-lane@.service의 TimeoutStartSec=85min(gpt drop-in은 바꾸지 않는다)과 같아야 한다.
// 뒷정리 몫(원문 · 상태 쓰기, 몫 읽기)을 남기고, 판정 한 번은 20분이다. 수집 한 번은 목록의 timeoutMin(75분)이다.
// 쓰기는 몫 읽기도 끝내야 하는 때부터 한도까지의 몫이다(원문 · 상태 파일 쓰기).
// muse 줄도 같은 틀(TimeoutStartSec=85min, muse drop-in도 바꾸지 않는다)이라 같은 값으로 센다. muse 수집 한 번은 목록의 timeoutMin(30분)이다.
export const gpt줄시간 = Object.freeze({ 한도: 85 * 분, 뒷정리: 5 * 분, 판정: 20 * 분, 쓰기: 분 / 2 });
// docs 줄 한 번 깸의 시간: 한도는 synk-collect-lane@docs.service.d/10-lane.conf의 TimeoutStartSec=45min과 같아야 한다. agy 수집 한 번은 목록의 timeoutMin(35분)이다.
export const docs줄시간 = Object.freeze({ 한도: 45 * 분, 뒷정리: 5 * 분, 쓰기: 분 / 2 });
const 몫읽기한도 = 20e3; // 부르기gpt.몫읽기의 기본 한도와 같다
const 기본쉬는때 = [['04:55', '06:00']];
// 줄을 멈추는 코드(QUOTA만 풀리는 시각에 저절로 다시 돌고, 나머지는 사람이 --다시켜기로 켠다). 이 코드로 실패한 회차는 다시 켠 뒤 다시 돈다.
const 멈춤코드 = new Set(['LOGIN_EXPIRED', 'BILLING', 'QUOTA', 'MODEL_UNAVAILABLE', 'CONFIG_INVALID']);
const 카드스키마파일 = path.join(코드자리, '카드스키마.json');

export const 줄상태파일 = (뿌리, 줄) => path.join(뿌리, 'state', `lane-${줄}.json`);

export function 새상태(줄) {
  return {
    lane: 줄, state: 'idle', job: null, since: null, stopReason: null, resumeAt: null, pid: null, slot: null, paused: null, startedAt: null,
    runs: {}, history: [], alerts: [],
    quota: { weeklyUsedPct: null, at: null, billedUsd: null, accounts: {} },
    judge: { answered: [], failedAt: null, history: [] },
    docs: { lastReadAt: null, received: {} },
    agy: 새agy상태(),
  };
}
const 새agy상태 = () => ({ state: 'idle', stopReason: null, resumeAt: null, since: null, accounts: {} });

export function 상태읽기(뿌리, 줄) {
  const 기본 = 새상태(줄);
  const s = 너그럽게읽기(줄상태파일(뿌리, 줄), null);
  if (!s || s.lane !== 줄) return 기본;
  const a = 객체인가(s.agy) ? s.agy : {};
  // 계정 칸이 객체가 아니면(손상된 파일의 null · 글 · 배열) 빈 칸으로 고친다 — 막힘 풀기 · 다시 켜기가 TypeError로 멈추지 않게
  const 계정칸들 = 객체인가(a.accounts) ? Object.fromEntries(Object.entries(a.accounts).map(([k, v]) => [k, 객체인가(v) ? v : {}])) : {};
  return { ...기본, ...s, quota: { ...기본.quota, ...s.quota }, judge: { ...기본.judge, ...s.judge }, docs: { ...기본.docs, ...s.docs },
    agy: { ...기본.agy, ...a, accounts: 계정칸들 } };
}
function 객체인가(v) { return Boolean(v) && typeof v === 'object' && !Array.isArray(v); }
const 상태쓰기 = (뿌리, 줄, s) => { 폴더(path.join(뿌리, 'state')); 원자쓰기(줄상태파일(뿌리, 줄), s, { 표: 줄 }); };

/** 회차 기록(줄마다 50개) — 상태 문서가 오늘 · 어제 회차를 여기서 읽는다. */
function 기록(s, e) {
  const 앞 = s.runs[e.job];
  const 기준 = 앞?.baselineSlot || (앞?.baseline ? 앞.lastSlot : null);
  const attempts = 앞 && 앞.lastSlot === e.slot && e.result !== 'skipped' ? (앞.attempts || 1) + 1 : 1;
  s.runs[e.job] = {
    lastSlot: e.slot, ...(기준 ? { baselineSlot: 기준 } : {}),
    startedAt: e.startedAt ?? null, finishedAt: e.finishedAt ?? null, result: e.result, code: e.code ?? null, attempts,
  };
  s.history.push(e);
  if (s.history.length > 50) s.history.splice(0, s.history.length - 50);
}

function 알림(s, code, detail, now) {
  const 같은 = s.alerts.findLast((a) => a.code === code && a.detail === detail);
  if (같은 && now - Date.parse(같은.at) < 6 * 시간) return;
  s.alerts.push({ code, at: iso(now), detail: String(detail).slice(0, 200) });
  if (s.alerts.length > 10) s.alerts.splice(0, s.alerts.length - 10);
}

function 멈추기(s, code, now, { resumeAt = null } = {}) {
  s.state = 'stopped'; s.stopReason = code; s.resumeAt = resumeAt ? iso(resumeAt) : null; s.since = iso(now);
  s.job = null; s.slot = null; s.pid = null; s.paused = null;
}
function 쉬기(s, now) { s.state = 'idle'; s.job = null; s.slot = null; s.pid = null; s.since = iso(now); }

const 이미수집최대 = 120;

const 한줄 = (v, n) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, n).trim() : '');
/** known-<칸>.json → 「- 제목 (주최: … · 회차: … · 공고번호: … · 마감: … · 주소)」 줄들. 새 판(items)을 먼저 읽고 옛 판(titles 문자열 배열)도 읽는다.
 *  강사 모집 칸은 주최 대신 「기관」이라고 적는다(요청문이 기관이라고 부른다). */
export function 이미수집줄들(known, { 주최말 = '주최' } = {}) {
  const 원 = Array.isArray(known?.items) ? known.items : Array.isArray(known?.titles) ? known.titles : [];
  const 줄들 = [];
  for (const x of 원) {
    const it = typeof x === 'string' ? { title: x } : x && typeof x === 'object' ? x : null;
    const title = 한줄(it?.title, 200);
    if (!title) continue;
    // 주소는 자르지 않는다(공고번호가 긴 주소 끝에 붙는 게시판이 있다).
    const org = 한줄(it.org, 120), round = 한줄(it.round, 80), notice = 한줄(it.notice, 80), deadline = 한줄(it.deadline, 20), url = 한줄(it.url, 2048);
    const 메타 = [org && `${주최말}: ${org}`, round && `회차: ${round}`, notice && `공고번호: ${notice}`, deadline && `마감: ${deadline}`, url].filter(Boolean);
    줄들.push(`- ${title}${메타.length ? ` (${메타.join(' · ')})` : ''}`);
    if (줄들.length >= 이미수집최대) break;
  }
  return 줄들;
}

/** 요청문: 요청문/<일>.md에 카드 규칙을 붙이고 자리 글을 채운다.
 *  뿌리를 주면 마감 칸(contest · lecturer) 일에는 선별이 적어 둔 state/known-<칸>.json의 이미 수집한 공고(제목 · 주최 · 회차 · 공고번호 · 마감 · 공식 주소)를 끝에 붙인다
 *  (구글 문서 태스크 제외 — 서버가 직접 부르는 docs 줄의 agy 일에는 붙인다). 새글(목록보기.읽을글)이 있으면 맨 끝에 붙인다. */
export function 요청문만들기(job, slot, { 뿌리 = null, 새글 = null } = {}) {
  let text = fs.readFileSync(path.join(코드자리, job.prompt), 'utf8');
  // 새 글 읽기는 카드 적는 법을 낮의 GPT 조사와 함께 쓴다(같은 규칙을 두 곳에 두지 않는다).
  text = text.replace('{{공모 카드}}', () => fs.readFileSync(path.join(코드자리, '요청문', 'contest-gpt.md'), 'utf8').split(/^(?=## 카드에 적는 것)/m)[1].trimEnd());
  const 서버가부름 = job.lane !== 'docs' || job.runner === 'agy';
  if (서버가부름) text += '\n\n' + fs.readFileSync(path.join(코드자리, '요청문', '_카드규칙.md'), 'utf8');
  text = text
    .replaceAll('{{칸}}', job.section)
    .replaceAll('{{오늘}}', 서울날(slot))
    .replaceAll('{{회차}}', `${서울날(slot)} ${서울때(slot)}`)
    .replaceAll('{{기간시작}}', `${서울날(slot - 3 * 하루)} ${서울때(slot)}`)
    .replaceAll('{{기간끝}}', `${서울날(slot)} ${서울때(slot)}`);
  if (job.section === 'lecturer' && 서버가부름 && 뿌리) {
    // 강사 모집(12-18 설계 검토): 카드 하나는 공식 글 하나다. 공고번호만 같은 다른 글(연장 · 취소 공지)은 이미 수집한 글이 아니다(요청문 본문과 같은 규칙).
    const 줄들 = 이미수집줄들(너그럽게읽기(path.join(뿌리, 'state', 'known-lecturer.json'), null), { 주최말: '기관' });
    if (줄들.length) {
      text = text.replace(/\s*$/, '') + '\n\n## 이미 수집한 공고 (같은 글만 뺀다)\n\n'
        + '아래 글은 다시 넣지 않는다. 같은 공식 글 주소면 이미 수집한 글이고, 주소가 다르면 기관 · 제목 · 마감이 모두 같을 때만 이미 수집한 글이다. '
        + '그 밖에는 공고번호가 같아도 넣는다(연장 공고, 추가 모집 공고, 취소 안내는 그 글의 제목으로 새 카드를 만들고 `바뀐 점`에 바뀐 내용과 처음 공고 제목을 적는다). '
        + '이미 수집한 글이라도 마감이 목록과 달라졌거나, 그 글이 스스로 연장 · 추가 모집 · 분야 추가 · 취소 · 조기 마감 · 정정을 밝혔으면(마감이 그대로여도) 다시 넣고, 같은 글이면 글이 제목을 고쳤어도 아래 목록의 제목을 그대로 쓴다. '
        + '`바뀐 점`은 그 글이 스스로 연장 · 추가 모집 · 분야 추가 · 취소 · 조기 마감 · 정정을 밝힐 때만 적고, 목록과 다르기만 하면 적지 않는다. '
        + '따로 올라온 취소 · 조기 마감 공지는 `deadline`을 `null`로 둔다.\n\n'
        + 줄들.join('\n') + '\n';
    }
  }
  if (job.section === 'contest' && 서버가부름 && 뿌리) {
    const known = 너그럽게읽기(path.join(뿌리, 'state', 'known-contest.json'), null);
    const 줄들 = 이미수집줄들(known);
    if (줄들.length) {
      text = text.replace(/\s*$/, '') + '\n\n## 이미 수집한 공고 (중복 제외 · 정정 공지는 예외)\n\n'
        + '제목 · 주최 · 회차 · 공고번호 · 공식 주소가 모두 같은 공고는 중복해서 넣지 말고 새 공고만 찾는다. 제목이 같더라도 주최 · 회차 · 공고번호 · 부문 · 공식 주소 가운데 하나라도 다른 별개 · 다음 회차 공고이거나, '
        + '이미 수집한 공고라도 공식 게시판에서 마감 연장 · 상금 변경 · 접수 재개 · 취소 같은 정정 공지가 새로 확인된 경우에는 카드로 포함해 바뀐 내용을 적는다.\n\n'
        + 줄들.join('\n') + '\n';
    }
  }
  if (새글?.글들.length || 새글?.못본곳.length) text = text.replace(/\s*$/, '') + '\n\n' + 붙일글(새글);
  return text;
}
/** 새 글이 붙은 회차의 기록에 더할 칸: 답이 다룬 번호(read)와 빠뜨린 번호(missed). 답을 쓰지 못한 회차는 아무 글도 읽지 않은 것이다. */
const 읽은칸 = (새글, 풀린) => (새글 && 풀린.status !== 'failed' ? 다룬글(새글.글들, 풀린) : {});
/** 이번에 붙일 새 글. 앞에서 답을 못 냈으면 셋 가운데 하나만 묻는다(읽은 표시가 없어 같은 묶음이 그대로 돌아온다). */
function 새글고르기(ctx, s, job, now) {
  const 앞 = s.runs[job.id], 못냄 = 앞?.result === 'failed' && !멈춤코드.has(앞.code);
  return job.list ? 읽을글(ctx.뿌리, 못냄 ? { ...job.list, max: Math.ceil(job.list.max / 3) } : job.list, now) : null;
}
/** 설정 gpt.protectedAccounts가 정의되어 있는데 형식이 어긋나면 true(오타를 말없이 버리지 않고 CONFIG_INVALID로 멈춘다). */
export const gpt보호설정오류 = (설정) => {
  const raw = 설정?.gpt?.protectedAccounts;
  if (raw === undefined) return false;
  if (!Array.isArray(raw)) return true;
  return raw.some((a) => typeof a !== 'string' || !/^[a-z0-9-]{2,24}$/.test(a));
};
export const gpt보호계정들 = (설정) => {
  const list = Array.isArray(설정?.gpt?.protectedAccounts) ? 설정.gpt.protectedAccounts.filter((a) => typeof a === 'string' && /^[a-z0-9-]{2,24}$/.test(a)) : [];
  return new Set(list);
};
/** 설정 gpt.accounts에서 보호 계정(gpt.protectedAccounts)을 뺀 수집용 GPT 계정 목록. 보호 설정이 깨졌거나 비었으면 빈 목록(bake1 묵시 폴백 금지). */
export const gpt계정들 = (설정) => {
  if (gpt보호설정오류(설정)) return [];
  const 보호 = gpt보호계정들(설정);
  const list = Array.isArray(설정?.gpt?.accounts) ? 설정.gpt.accounts.filter((a) => typeof a === 'string' && /^[a-z0-9-]{2,24}$/.test(a) && !보호.has(a)) : [];
  return [...new Set(list)];
};

/** 때가 된 일 하나(건너뛸 것은 적고 넘어간다). 처음 보는 일은 지난 회차를 소급하지 않고 다음 정규 회차부터 돈다. */
function 때된일(ctx, s, now) {
  const 후보 = [];
  for (const job of ctx.목록) {
    const latest = 최근회차(job, now);
    if (latest == null || latest < job.takeover) continue;
    const run = s.runs[job.id];
    // 전환한 그록 줄의 첫 회차는 이미 등록된 일이다. 과거 그록 실행 기록이 있어도 만료 전까지 소급하지 않는다.
    const first = job.takeover && (!run || Date.parse(run.lastSlot) < job.takeover);
    if (!run && !first) { s.runs[job.id] = { lastSlot: iso(latest), baselineSlot: iso(latest), startedAt: null, finishedAt: null, result: null, code: null, attempts: 0, baseline: true }; continue; }
    const last = first ? job.takeover - 1 : Date.parse(run.lastSlot);
    if (latest > last) {
      // 그 사이에 돌지 못한 회차는 건너뜀으로 적는다(이틀 안만).
      for (const t of 회차들(job, Math.max(last + 1, now - 2 * 하루), latest - 1)) 기록(s, { job: job.id, slot: iso(t), startedAt: null, finishedAt: null, result: 'skipped', code: 'SUPERSEDED' });
      후보.push({ job, slot: latest });
    } else if (latest === last && run.result === 'failed') {
      const 멈췄던 = 멈춤코드.has(run.code);
      const 다시됨 = (run.attempts || 1) < 2 && now >= Date.parse(run.finishedAt || run.lastSlot) + 다시때;
      if (멈췄던 || 다시됨) 후보.push({ job, slot: latest });
    }
  }
  후보.sort((a, b) => a.slot - b.slot);
  for (const c of 후보) {
    if (now - c.slot > 늦음한도) { 기록(s, { job: c.job.id, slot: iso(c.slot), startedAt: null, finishedAt: null, result: 'skipped', code: 'LATE_12H' }); continue; }
    return c;
  }
  return null;
}

/** 받은 편지함에 회차 답을 쓴다(가린 뒤). 임시 → 이름 바꾸기가 「완성」 표시다. */
function 원문쓰기(ctx, { job, slot, who, model, startedAt, finishedAt, prompt, status, code, text, cards, usage }) {
  const { 값, 수 } = 모두가리기({ text: text ?? null, cards: cards ?? [] });
  const body = {
    schema: 원문꼴, job: job.id, section: job.section, who, model, slot: iso(slot), startedAt, finishedAt,
    promptSha: prompt ? sha256(prompt) : null, status, code: code ?? null, text: 값.text, cards: 값.cards, redacted: 수, usage: usage ?? null,
  };
  const dir = 폴더(path.join(ctx.뿌리, 'inbox', ctx.줄));
  원자쓰기(path.join(dir, `${job.id}-${회차표(slot)}-${무작위(4)}.json`), body, { 표: ctx.줄 });
  return body;
}

/** 답(카드스키마 꼴)을 검사해 원문 글 · 카드 · 결과로 */
function 답풀기(답, job, 새글 = null) {
  const r = 답검사(답, job.section, { 라디오: job.export === 'radio-md' });
  // 카드가 왔는데 하나도 쓸 수 없으면(제목이 없거나 칸이 다르다) 빈 답이 아니라 틀린 답이다 — 다시 부르고, 문서 블록은 2시간 정리에서 남긴다.
  if (!r.됨 || (!r.cards.length && r.버린수)) return { status: 'failed', code: 'BAD_OUTPUT', text: null, cards: [] };
  // 읽으라고 붙인 글이 있는데 카드도 번호도 없으면 읽지 않은 답이다. 빈 답으로 적으면 두 번 만에 글이 버려진다.
  if (job.list?.main && 새글?.글들.length && !r.cards.length && !다룬글(새글.글들, { text: r.report, cards: [] }).read.length) return { status: 'failed', code: 'BAD_OUTPUT', text: r.report || null, cards: [] };
  const 열지못함 = r.unavailable.length ? '\n\n열지 못한 곳:\n' + r.unavailable.map((x) => '- ' + x).join('\n') : '';
  return { status: r.cards.length ? 'ok' : 'empty', code: null, text: (r.report || '') + 열지못함 || null, cards: r.cards };
}

function 몫적기(s, 고름, now) {
  const 반복실패계정 = [];
  for (const b of 고름.본 || []) {
    if (b.읽기실패) {
      const 앞 = s.quota.accounts[b.이름] || {};
      const 새실패 = (앞.readFails || 0) + 1;
      s.quota.accounts[b.이름] = { ...앞, readFails: 새실패, lastReadFailAt: iso(now), readFailReason: b.까닭 ? 한줄(가리기(b.까닭).글, 200) : null };
      if (새실패 === 3) 반복실패계정.push(b.이름);
      continue;
    }
    if (!b.몫) continue;
    const 앞 = s.quota.accounts[b.이름] || {};
    s.quota.accounts[b.이름] = { ...앞, weeklyUsedPct: b.몫.weeklyUsedPct, sessionUsedPct: b.몫.sessionUsedPct,
      weeklyResetsAt: b.몫.weeklyResetsAt ? iso(b.몫.weeklyResetsAt) : null, readFails: 0, readFailReason: null, at: iso(now) };
  }
  if (반복실패계정.length) {
    알림(s, 'QUOTA_UNREADABLE', `GPT 계정(${반복실패계정.join(', ')}) 몫 조회가 3회 이상 연속 실패했다 — 로그인 만료 또는 app-server 오류를 점검한다`, now);
  }
  const 고른 = 고름.몫 || (고름.본 || []).map((b) => b.몫).find(Boolean);
  if (고른) { s.quota.weeklyUsedPct = 고른.weeklyUsedPct; s.quota.at = iso(now); }
}

/* ── gpt 줄 ───────────────────────────────────────────────── */

/** 이번 깸에 남은 시간(한도ms 안에서). 남은 시간은 이 함수로만 잰다 — GPT 부르기와 몫 읽기 바로 앞에서. */
const 남은시간 = (ctx, 한도ms, 마감 = ctx.마감) => Math.max(0, Math.min(한도ms, 마감 - ctx.지금()));

/** 몫 읽기도 이번 깸 안에서만 한다: 상태를 쓸 몫(gpt줄시간.쓰기)을 남긴 때까지 1초도 남지 않았으면 읽지 않는다({ 시간부족: true } → 실행하지 않고 다음 깸으로). */
function 몫묻기(ctx, 인자들) {
  const ms = 남은시간(ctx, 몫읽기한도, ctx.끝마감);
  if (ms < 1000) return { 시간부족: true };
  return (ctx.옵션.몫읽기 || gpt.몫읽기)({ ...인자들, 시간ms: ms });
}

async function 계정찾기(ctx, s, 문턱값) {
  const 보호 = [...gpt보호계정들(ctx.설정)];
  const 고름 = await gpt.계정고르기({ 계정들: gpt계정들(ctx.설정), 제외계정: 보호, 문턱값, 홈: ctx.홈, bin: ctx.옵션.codexBin, 지금: ctx.지금(), 막힌계정: s.quota.accounts, 몫읽기함수: (a) => 몫묻기(ctx, a) });
  몫적기(s, 고름, ctx.지금());
  return 고름;
}

/**
 * GPT를 부르되 몫 바닥 · 로그인 풀림이면 그 계정을 막고 다음 계정으로 한 번씩 넘어간다.
 * 시간ms는 한 번 부를 때의 한도다. 계정마다 새로 주지 않고, 부를 때마다 바로 앞에서 이번 깸의 마감(ctx.마감)까지 남은 시간을 재어
 * 그 안에서만 준다(계정 조회에 든 시간도 빠진다). 그 시간이 한도의 절반보다 짧으면 부르지 않는다(결과.시간모자람) —
 * 앞 계정을 불렀으면 결과는 그 계정의 것이고, 한 번도 못 불렀으면 { 됨: false, code: 'NO_TIME' }이다.
 * 결과.한도ms는 마지막으로 부를 때 준 시간이고, 계정과 앞몫은 마지막으로 부른 계정과 그 계정을 부르기 전의 몫이다(못 불렀으면 null).
 * 프롬프트가 함수면 부르기 바로 앞에서 만든다(계정을 바꾸다 자정을 넘겨도 판정이 그때의 날짜를 본다).
 */
async function GPT돌리기(ctx, s, { 고름, 프롬프트, 스키마, 판정: 판정임 = false, 시간ms, 문턱값 }) {
  const 부르기 = ctx.옵션.GPT부르기 || gpt.GPT부르기;
  let 계정 = 고름.계정, 자리 = 고름.자리, 몫 = 고름.몫, 결과 = null, 앞몫 = null;
  const 쓴계정 = [];
  for (let i = 0; i < 8 && 계정; i += 1) {
    const 이번ms = 남은시간(ctx, 시간ms);
    if (이번ms < 시간ms / 2) { 결과 = { ...(결과 || { 됨: false, code: 'NO_TIME', 한도ms: null }), 시간모자람: true }; break; }
    쓴계정.push(계정); 앞몫 = 몫;
    결과 = await 부르기({ bin: ctx.옵션.codexBin, 홈: ctx.홈, codexHome: 자리, 프롬프트: typeof 프롬프트 === 'function' ? 프롬프트() : 프롬프트, 스키마, 판정: 판정임, 시간ms: 이번ms, 지금: ctx.지금 });
    결과.한도ms = 이번ms;
    const now = ctx.지금();
    if (결과.code === 'QUOTA') {
      s.quota.accounts[계정] = { ...s.quota.accounts[계정], until: 결과.풀림 && 결과.풀림 > now ? 결과.풀림 : now + 6 * 시간, at: iso(now) };
    } else if (결과.code === 'LOGIN_EXPIRED') {
      s.quota.accounts[계정] = { ...s.quota.accounts[계정], login: false, at: iso(now) };
      알림(s, 'LOGIN_EXPIRED', `GPT ${계정} 계정 로그인이 풀렸다`, now);
    } else break;
    상태쓰기(ctx.뿌리, ctx.줄, s); // 다음 계정을 부르다 systemd가 끊어도 막은 계정은 남는다
    const 다음 = await 계정찾기(ctx, s, 문턱값);
    if (!다음.계정 || 쓴계정.includes(다음.계정)) { 결과.남은계정 = 다음; break; }
    계정 = 다음.계정; 자리 = 다음.자리; 몫 = 다음.몫;
  }
  return { 결과, 계정: 쓴계정.at(-1) ?? null, 앞몫 };
}

/** 모든 계정이 막혔을 때 줄을 어떻게 둘지. */
function 계정없음(s, 고름, now) {
  if (!고름.로그인수) { 멈추기(s, 'LOGIN_EXPIRED', now); 알림(s, 'LOGIN_EXPIRED', '로그인된 GPT 계정이 없다', now); return 'LOGIN_EXPIRED'; }
  const 풀림 = 고름.풀림 && 고름.풀림 > now ? 고름.풀림 : now + 6 * 시간;
  멈추기(s, 'QUOTA', now, { resumeAt: 풀림 });
  알림(s, 'QUOTA', `GPT 계정 몫이 모두 문턱을 넘어 ${iso(풀림)}까지 수집을 쉰다`, now);
  return 'QUOTA';
}

async function gpt수집(ctx, s, { job, slot }) {
  const 목록계정 = gpt계정들(ctx.설정);
  if (!목록계정.length) {
    const now = ctx.지금();
    const 보호오류 = gpt보호설정오류(ctx.설정);
    멈추기(s, 'CONFIG_INVALID', now);
    알림(s, 'CONFIG_INVALID', 보호오류
      ? '설정 gpt.protectedAccounts 형식이 올바르지 않다(문자열 배열 · 영소문자/숫자/- 2~24자)'
      : '설정 gpt.accounts에 쓸 수 있는 수집 계정이 없다(보호 계정 제외)', now);
    상태쓰기(ctx.뿌리, ctx.줄, s);
    return { 한일: 'stopped', code: 'CONFIG_INVALID' };
  }
  const 새글 = 새글고르기(ctx, s, job, ctx.지금());
  if (job.list?.main && !새글.글들.length && !새글.못본곳.length) {
    const at = iso(ctx.지금());
    기록(s, { job: job.id, slot: iso(slot), startedAt: at, finishedAt: at, result: 'empty', code: null, cards: 0 });
    상태쓰기(ctx.뿌리, ctx.줄, s);
    return { 한일: 'ran', job: job.id, result: 'empty', code: null };
  }
  const 문턱값 = job.section === 'benchmark' ? gpt.문턱.benchmark : gpt.문턱.수집;
  const 고름 = await 계정찾기(ctx, s, 문턱값);
  let now = ctx.지금();
  if (!고름.계정) {
    if (고름.시간부족) {
      쉬기(s, now);
      상태쓰기(ctx.뿌리, ctx.줄, s);
      return { 한일: 'not-run', job: job.id, slot: iso(slot), code: 'NO_TIME' };
    }
    if (고름.읽기실패수 > 0) {
      쉬기(s, now);
      s.judge.checkFirst = true;
      const 반복실패 = (고름.본 || []).some((b) => b.읽기실패 && (s.quota.accounts[b.이름]?.readFails || 0) >= 3);
      if (!반복실패) 알림(s, 'QUOTA_READ_FAILED', 'GPT 계정 몫을 읽지 못해 안전을 위해 이번 회차는 실행하지 않았다', now);
      상태쓰기(ctx.뿌리, ctx.줄, s);
      return { 한일: 'not-run', job: job.id, slot: iso(slot), code: 'QUOTA_READ_FAILED' };
    }
    if (job.section === 'benchmark' && 고름.로그인수) {
      기록(s, { job: job.id, slot: iso(slot), startedAt: null, finishedAt: iso(now), result: 'skipped', code: 'QUOTA_LOW' });
      상태쓰기(ctx.뿌리, ctx.줄, s);
      return { 한일: 'skipped', job: job.id, code: 'QUOTA_LOW' };
    }
    const code = 계정없음(s, 고름, now);
    상태쓰기(ctx.뿌리, ctx.줄, s);
    return { 한일: 'stopped', code };
  }
  const 시작 = now;
  s.state = 'running'; s.job = job.id; s.slot = iso(slot); s.since = iso(시작); s.pid = process.pid;
  상태쓰기(ctx.뿌리, ctx.줄, s);
  const prompt = 요청문만들기(job, slot, { 뿌리: ctx.뿌리, 새글 });
  const { 결과, 계정, 앞몫 } = await GPT돌리기(ctx, s, { 고름, 프롬프트: prompt, 스키마: 카드스키마파일, 시간ms: ctx.옵션.시간ms ?? job.timeoutMin * 분, 문턱값 });
  now = ctx.지금();
  // 이번에는 돌지 않음: 한 번도 부르지 못했다. 회차 기록(runs · history)을 건드리지 않아 회차가 그대로 때가 된 채로 남고,
  // 다음 깸(2분 안)이 새 시간으로 다시 돈다. 실패로 적지 않으므로 다시 부르기 한 번도 쓰지 않는다.
  if (결과.code === 'NO_TIME') {
    쉬기(s, now);
    상태쓰기(ctx.뿌리, ctx.줄, s);
    return { 한일: 'not-run', job: job.id, slot: iso(slot), code: 'NO_TIME' };
  }
  const 뒤몫원 = 결과.됨 ? await 몫묻기(ctx, { bin: ctx.옵션.codexBin, 홈: ctx.홈, codexHome: gpt.계정자리(ctx.홈, 계정) }) : null;
  const 뒤몫 = 뒤몫원 && !뒤몫원.시간부족 ? 뒤몫원 : null;
  if (뒤몫) { s.quota.weeklyUsedPct = 뒤몫.weeklyUsedPct; s.quota.at = iso(now); s.quota.accounts[계정] = { ...s.quota.accounts[계정], weeklyUsedPct: 뒤몫.weeklyUsedPct, sessionUsedPct: 뒤몫.sessionUsedPct, at: iso(now) }; }
  const 풀린 = 결과.됨 ? 답풀기(결과.답, job, 새글) : { status: 'failed', code: 결과.code, text: null, cards: [] };
  const usage = { tokens: 결과.usage ?? null, account: 계정, quotaBefore: 앞몫?.weeklyUsedPct ?? null, quotaAfter: 뒤몫?.weeklyUsedPct ?? null, ms: 결과.걸린ms ?? null, limitMs: 결과.한도ms ?? null };
  원문쓰기(ctx, { job, slot, who: 'gpt', model: gpt.GPT모델, startedAt: iso(시작), finishedAt: iso(now), prompt, status: 풀린.status, code: 풀린.code, text: 풀린.text, cards: 풀린.cards, usage });
  기록(s, { job: job.id, slot: iso(slot), startedAt: iso(시작), finishedAt: iso(now), result: 풀린.status, code: 풀린.code, cards: 풀린.cards.length, account: 계정, quotaBefore: usage.quotaBefore, quotaAfter: usage.quotaAfter, ...읽은칸(새글, 풀린) });
  // 시간이 모자라 다음 계정을 부르지 않았으면 남은 계정이 있을 수 있으니 줄을 멈추지 않는다 — 멈춤 코드라 다음 깸이 새 시간으로 같은 회차를 다시 돈다.
  // 아래 계정 조회의 몫 읽기도 이번 깸 안에서만 한다(몫묻기). 시간이 없어 읽지 못한 계정이 남았으면 줄은 멈추지 않고 쉰다.
  if ((결과.code === 'QUOTA' || 결과.code === 'LOGIN_EXPIRED') && !결과.시간모자람) {
    // 벤치마킹 문턱(90%)으로 계정을 못 찾았어도 일반 수집 문턱(95%) 아래 계정이 있거나 시간 부족으로 덜 읽었으면 줄을 멈추지 않는다(다른 일은 그 계정으로 돈다).
    const 수집계정 = 문턱값 !== gpt.문턱.수집 ? await 계정찾기(ctx, s, gpt.문턱.수집) : null;
    const 끝고름 = 수집계정 || 결과.남은계정 || await 계정찾기(ctx, s, 문턱값);
    if (끝고름?.계정 || 끝고름?.시간부족 || 끝고름?.읽기실패수 > 0) 쉬기(s, now);
    else 계정없음(s, 끝고름, now);
  } else 쉬기(s, now);
  상태쓰기(ctx.뿌리, ctx.줄, s);
  표시하기(ctx.뿌리, now);
  return { 한일: 'ran', job: job.id, result: 풀린.status, code: 풀린.code };
}

/** 다음 판정 묶음(이미 답한 것과 실패 뒤 30분 안은 뺀다). */
function 다음묶음(ctx, s, now) {
  if (s.judge.failedAt && now - Date.parse(s.judge.failedAt) < 다시때) return null;
  const 기다림 = 판정.기다리는묶음(ctx.뿌리);
  s.judge.answered = s.judge.answered.filter((id) => 기다림.includes(id)).slice(-200);
  return 판정.우선묶음(ctx.뿌리, 기다림.filter(id => !s.judge.answered.includes(id)), now);
}

const 다른줄 = ctx => lane => 상태읽기(ctx.뿌리, lane);

function 예비요청(ctx, s, batch, now, code, 확정) {
  const 보냄 = 예비.맡기기(s, batch, now, 다른줄(ctx), [], 확정);
  if (!보냄) {
    s.judge.failedAt = iso(now);
    알림(s, 'JUDGE_UNAVAILABLE', '선별을 맡을 수 있는 구독이 없어 30분 뒤에 다시 시도합니다.', now);
  }
  상태쓰기(ctx.뿌리, ctx.줄, s);
  return { 한일: 'judge-wait', batchId: batch.batchId, code, ...(보냄 && { provider: s.judge.request.lane }) };
}

async function gpt판정(ctx, s, batchId) {
  let batch;
  try { batch = 판정.묶음읽기(ctx.뿌리, batchId); } catch {
    s.judge.answered.push(batchId);
    상태쓰기(ctx.뿌리, ctx.줄, s);
    return { 한일: 'judge-bad-batch', batchId };
  }
  const 선 = await 판정.운영선판정(batch, { 지금: ctx.지금(), decide: ctx.옵션.판단, env: ctx.옵션.판단env, skipL1: s.judge.l1Tried === batchId })
    .catch(() => ({ results: [], remaining: batch.cards, reason: 'decision_error' }));
  // 한 장짜리 묶음이 불확실하면 다음 깸부터는 GPT만 다시 시도한다.
  if (선.remaining.length && (선.provider || 선.reason)) s.judge.l1Tried = batchId;
  const 남은 = { ...batch, cards: 선.remaining };
  if (!남은.cards.length && 선.results.length) {
    const at = iso(ctx.지금());
    const body = { schema: 판정.답꼴, batchId, section: batch.section, status: 'ok', code: null,
      model: 선.provider || 'L0_CODE', account: null, finishedAt: at, results: 선.results };
    원자쓰기(path.join(폴더(path.join(ctx.뿌리, 'inbox', ctx.줄)), `judge-${batchId}-${무작위(4)}.json`), body, { 표: ctx.줄 });
    s.judge.answered.push(batchId);
    s.judge.failedAt = null;
    s.judge.history.push({ batchId, at, result: 'ok', code: null, account: null, cards: batch.cards.length, judged: 선.results.length, model: body.model });
    s.judge.history = s.judge.history.slice(-20);
    상태쓰기(ctx.뿌리, ctx.줄, s);
    표시하기(ctx.뿌리, ctx.지금());
    return { 한일: 'judged', batchId, result: 'ok', code: null, judged: 선.results.length };
  }
  if (!gpt계정들(ctx.설정).length) {
    const now = ctx.지금();
    const 보호오류 = gpt보호설정오류(ctx.설정);
    멈추기(s, 'CONFIG_INVALID', now);
    알림(s, 'CONFIG_INVALID', 보호오류
      ? '설정 gpt.protectedAccounts 형식이 올바르지 않다(문자열 배열 · 영소문자/숫자/- 2~24자)'
      : '설정 gpt.accounts에 쓸 수 있는 수집 계정이 없다(보호 계정 제외)', now);
    상태쓰기(ctx.뿌리, ctx.줄, s);
    return { 한일: 'stopped', code: 'CONFIG_INVALID' };
  }
  if (s.state === 'stopped' && s.stopReason === 'LOGIN_EXPIRED') return 예비요청(ctx, s, batch, ctx.지금(), s.stopReason, 선.results);
  const 고름 = await 계정찾기(ctx, s, gpt.문턱.판정);
  let now = ctx.지금();
  if (!고름.계정) {
    if (고름.시간부족) {
      상태쓰기(ctx.뿌리, ctx.줄, s);
      return { 한일: 'judge-not-run', batchId, code: 'NO_TIME' };
    }
    if (고름.읽기실패수 > 0) {
      const 반복실패 = (고름.본 || []).some((b) => b.읽기실패 && (s.quota.accounts[b.이름]?.readFails || 0) >= 3);
      if (!반복실패) 알림(s, 'QUOTA_READ_FAILED', 'GPT 계정 몫을 읽지 못해 안전을 위해 이번 판정은 실행하지 않았다', now);
      return 예비요청(ctx, s, batch, now, 'QUOTA_READ_FAILED', 선.results);
    }
    if (!고름.로그인수) 계정없음(s, 고름, now);
    return 예비요청(ctx, s, batch, now, 고름.로그인수 ? 'QUOTA' : 'LOGIN_EXPIRED', 선.results);
  }
  const 쉬던 = s.state === 'stopped' ? { stopReason: s.stopReason, resumeAt: s.resumeAt, since: s.since } : null;
  const 시작 = now;
  s.paused = 쉬던; s.state = 'running'; s.job = 'judge'; s.slot = null; s.since = iso(시작); s.pid = process.pid;
  상태쓰기(ctx.뿌리, ctx.줄, s);
  const { 결과, 계정 } = await GPT돌리기(ctx, s, { 고름, 프롬프트: () => 판정.판정프롬프트(남은, ctx.지금()), 스키마: 판정.판정스키마파일, 판정: true, 시간ms: ctx.옵션.판정시간ms ?? gpt줄시간.판정, 문턱값: gpt.문턱.판정 });
  now = ctx.지금();
  // 이번에는 돌지 않음: 답 편지를 쓰지 않고 실패 때(failedAt)도 적지 않는다 — 다음 깸이 새 시간으로 같은 묶음을 판정한다.
  if (결과.code === 'NO_TIME') {
    if (쉬던) { s.state = 'stopped'; s.stopReason = 쉬던.stopReason; s.resumeAt = 쉬던.resumeAt; s.since = 쉬던.since; s.job = null; s.pid = null; s.paused = null; }
    else 쉬기(s, now);
    상태쓰기(ctx.뿌리, ctx.줄, s);
    return { 한일: 'judge-not-run', batchId, code: 'NO_TIME' };
  }
  const 답들 = 결과.됨 ? 판정.판정답맞추기(결과.답, 남은) : [];
  // 답은 왔는데 묶음의 id가 하나도 없으면(모델이 id를 지어냈다) 판정하지 못한 답이다 — 실패로 적어 선별이 카드를 다시 묶게 한다.
  const 빈답 = 결과.됨 && 남은.cards.length > 0 && !답들.length;
  const status = 결과.됨 && !빈답 ? 'ok' : 'failed';
  const results = status === 'ok' ? [...선.results, ...답들] : [];
  const code = 빈답 ? 'BAD_OUTPUT' : 결과.됨 ? null : 결과.code;
  if (!결과.시간모자람 && ['QUOTA', 'LOGIN_EXPIRED', 'MODEL_UNAVAILABLE', 'CLI_FAILED', 'TIMEOUT'].includes(code)) {
    s.judge.history.push({ batchId, at: iso(now), result: 'failed', code, account: 계정, cards: batch.cards.length, judged: 0 });
    s.judge.history = s.judge.history.slice(-20);
    // 수집을 잠시 쉬는 중에도 마지막 로그인이 풀렸다면 시간이 지나도 회복되지 않는다.
    if (code === 'LOGIN_EXPIRED' && 결과.남은계정?.로그인수 === 0) 계정없음(s, 결과.남은계정, now);
    else if (쉬던) Object.assign(s, 쉬던, { state: 'stopped', job: null, pid: null, paused: null });
    else 쉬기(s, now);
    return 예비요청(ctx, s, batch, now, code, 선.results);
  }
  const body = { schema: 판정.답꼴, batchId, section: batch.section, status, code, model: gpt.GPT모델, account: 계정, finishedAt: iso(now), results };
  // 모델의 답과 구분한 실행기 측정치다. 규칙 처리나 일부 응답을 모두 처리한 시간으로 보지 않는다.
  if(batch.section==='content' && status==='ok' && !선.results.length && results.length===batch.cards.length){
    const {input_tokens:input,cached_input_tokens:cached}=결과.usage??{};
    if(Number.isSafeInteger(input)&&Number.isSafeInteger(cached)&&cached>=0&&input>cached&&
      Number.isSafeInteger(결과.걸린ms)&&결과.걸린ms>0){
      body.measure={ms:결과.걸린ms,input:input-cached};
      const billed=결과.usage.billed_usd;
      if(Number.isFinite(billed)&&billed>=0)body.measure.billedUsd=billed;
    }
  }
  원자쓰기(path.join(폴더(path.join(ctx.뿌리, 'inbox', ctx.줄)), `judge-${batchId}-${무작위(4)}.json`), body, { 표: ctx.줄 });
  if (status === 'ok') { s.judge.answered.push(batchId); s.judge.failedAt = null; } else s.judge.failedAt = iso(now);
  s.judge.history.push({ batchId, at: iso(now), result: status, code, account: 계정, cards: batch.cards.length, judged: results.length,
    ...(선.reason && { fallback: 선.reason }), ...(선.results.length && { prechecked: 선.results.length }) });
  if (s.judge.history.length > 20) s.judge.history.splice(0, s.judge.history.length - 20);
  if (쉬던) { s.state = 'stopped'; s.stopReason = 쉬던.stopReason; s.resumeAt = 쉬던.resumeAt; s.since = 쉬던.since; s.job = null; s.pid = null; s.paused = null; }
  else 쉬기(s, now);
  상태쓰기(ctx.뿌리, ctx.줄, s);
  표시하기(ctx.뿌리, now);
  return { 한일: 'judged', batchId, result: status, code, judged: results.length };
}

async function gpt줄(ctx, s) {
  const now = ctx.지금();
  if (s.judge.request && !gpt계정들(ctx.설정).length) {
    delete s.judge.request;
    멈추기(s, 'CONFIG_INVALID', now);
    알림(s, 'CONFIG_INVALID', '예비 판정 중 GPT 수집 계정 설정이 유효하지 않아 요청을 취소했습니다.', now);
  }
  if (s.judge.request) {
    const 수신 = 예비.수신(s, ctx.뿌리, now, 다른줄(ctx));
    if (수신.status === 'ok') {
      const { batch: { batchId, section }, rows: results, lane } = 수신;
      const model = lane === 'muse' ? 'Muse' : 'Grok';
      const body = { schema: 판정.답꼴, batchId, section, status: 'ok', code: null, model, account: null, finishedAt: iso(now), results };
      원자쓰기(path.join(폴더(path.join(ctx.뿌리, 'inbox', 'gpt')), `judge-${batchId}-${무작위(4)}.json`), body, { 표: 'gpt' });
      s.judge.answered.push(batchId);
      s.judge.failedAt = null;
      s.judge.history.push({ batchId, at: iso(now), result: 'ok', code: null, model, account: null, cards: results.length, judged: results.length });
      s.judge.history = s.judge.history.slice(-20);
      상태쓰기(ctx.뿌리, ctx.줄, s);
      표시하기(ctx.뿌리, now);
      return { 한일: 'judged', batchId, result: 'ok', model, judged: results.length };
    }
    if (수신.status === 'failed') 알림(s, 'JUDGE_UNAVAILABLE', '대체 선별도 완료하지 못해 30분 뒤에 다시 시도합니다.', now);
    상태쓰기(ctx.뿌리, ctx.줄, s);
    if (수신.status === 'waiting') return { 한일: 'judge-wait', provider: s.judge.request.lane };
  }
  const 일 = 때된일(ctx, s, now);
  const { batchId: 묶음, deadline } = 다음묶음(ctx, s, now) || {};
  if (s.state === 'stopped') {
    if (['QUOTA', 'LOGIN_EXPIRED'].includes(s.stopReason) && 묶음) return gpt판정(ctx, s, 묶음);
    상태쓰기(ctx.뿌리, ctx.줄, s);
    return { 한일: 'stopped', code: s.stopReason };
  }
  // 이미 밀린 정규 수집 앞에는 긴급 묶음 하나만 끼운다. 수집 자체가 막히면 다음 깸에 판정을 먼저 본다.
  const 밀림 = 일 && now - 일.slot > 판정먼저한도;
  const 먼저 = s.judge.checkFirst || (deadline && !s.judge.urgentFirst);
  delete s.judge.checkFirst;
  if (묶음 && (!밀림 || 먼저)) {
    s.judge.urgentFirst = Boolean(밀림);
    return gpt판정(ctx, s, 묶음);
  }
  delete s.judge.urgentFirst;
  if (일) return gpt수집(ctx, s, 일);
  상태쓰기(ctx.뿌리, ctx.줄, s);
  return { 한일: 'none' };
}

// 원래 수집이 없을 때만, 자신에게 온 한 건을 자기 구독으로 처리한다. 로그인과 원문은 줄 사이에 복사하지 않는다.
async function 예비응답(ctx, s, 설정) {
  const q = gpt계정들(ctx.설정).length ? 다른줄(ctx)('gpt').judge.request : null;
  const batch = 예비.의뢰확인(ctx, s, q);
  if (!batch) {
    상태쓰기(ctx.뿌리, ctx.줄, s);
    return { 한일: 'none' };
  }
  const { batchId, nonce } = q;
  const 시작 = ctx.지금();
  Object.assign(s, { state: 'running', job: 'judge', slot: null, since: iso(시작), pid: process.pid });
  상태쓰기(ctx.뿌리, ctx.줄, s);
  let r;
  try {
    const 공통 = { 홈: ctx.홈, 지금: ctx.지금, 프롬프트: 예비.요청문(batch, 시작), 시간ms: 예비.호출한도 };
    if (ctx.줄 === 'grok') {
      const 부르기 = ctx.옵션.그록부르기 || grok.그록부르기;
      r = await 부르기({ ...공통, bin: ctx.옵션.grokBin, 스키마: 읽기JSON(판정.판정스키마파일), 턴: 4, 판정용: true });
      if (Number.isFinite(r.비용USD)) {
        s.quota.billedUsd = Math.round(((s.quota.billedUsd || 0) + r.비용USD) * 1e4) / 1e4;
        s.quota.at = iso(ctx.지금());
      }
    } else {
      const a = await muse계정찾기(ctx, s, 설정);
      if (!a.계정 || !a.몫 || ctx.지금() >= 뮤즈만료) r = { 됨: false, code: 'QUOTA_UNAVAILABLE' };
      else {
        const 부르기 = ctx.옵션.무스부르기 || muse.무스부르기;
        r = await 부르기({ ...공통, bin: ctx.옵션.museBin, 계정자리: a.자리, 스키마파일: 판정.판정스키마파일,
          모델: 설정.model, 노력: 설정.effort, 걸음: Math.min(4, 설정.maxSteps), 판정용: true });
        muse호출적기(s, a.계정, r, 설정, ctx.지금());
      }
    }
  } catch { r = { 됨: false, code: 'CLI_FAILED' }; }
  const now = ctx.지금();
  const results = r.됨 && now <= q.until ? 예비.답검증(batch, r.답) : null;
  const code = results ? null : r.code || (now > q.until ? 'TIMEOUT' : 'BAD_OUTPUT');
  s.judge.reply = { nonce, batchId, at: iso(now), code, results };
  쉬기(s, now);
  if (!results) {
    s.judge.holdUntil = now + 다시때;
    // Muse의 한 계정 문제는 그 계정에만 남겨 다음 정규 수집이 다른 계정을 고르게 한다.
    if (code === 'BILLING' || (ctx.줄 === 'grok' && ['LOGIN_EXPIRED', 'QUOTA'].includes(code))) {
      멈추기(s, code, now, { resumeAt: code === 'QUOTA' ? now + 6 * 시간 : null });
      알림(s, code, '예비 선별 중 구독을 쓸 수 없어 이 줄을 멈췄습니다.', now);
    }
  }
  상태쓰기(ctx.뿌리, ctx.줄, s);
  return { 한일: 'judge-reply', batchId, code, judged: results?.length || 0 };
}

/* ── grok 줄 ──────────────────────────────────────────────── */

async function grok줄(ctx, s) {
  const 일 = 때된일(ctx, s, ctx.지금());
  if (s.state === 'stopped' || !일) {
    if (s.state !== 'stopped') return 예비응답(ctx, s);
    상태쓰기(ctx.뿌리, ctx.줄, s);
    return s.state === 'stopped' ? { 한일: 'stopped', code: s.stopReason } : { 한일: 'none' };
  }
  const { job, slot } = 일;
  const 시작 = ctx.지금();
  s.state = 'running'; s.job = job.id; s.slot = iso(slot); s.since = iso(시작); s.pid = process.pid;
  상태쓰기(ctx.뿌리, ctx.줄, s);
  const prompt = 요청문만들기(job, slot, { 뿌리: ctx.뿌리 });
  const 부르기 = ctx.옵션.그록부르기 || grok.그록부르기;
  const 결과 = await 부르기({ bin: ctx.옵션.grokBin, 홈: ctx.홈, 프롬프트: prompt, 스키마: JSON.parse(fs.readFileSync(카드스키마파일, 'utf8')),
    시간ms: ctx.옵션.시간ms ?? job.timeoutMin * 분, 턴: Number(ctx.설정?.grok?.maxTurns) || grok.그록턴, 지금: ctx.지금 });
  const now = ctx.지금();
  // total_cost_usd는 셈값이다 — 쌓아 적기만 하고 멈춤 근거로 쓰지 않는다.
  if (결과.비용USD != null) { s.quota.billedUsd = Math.round(((s.quota.billedUsd || 0) + 결과.비용USD) * 1e4) / 1e4; s.quota.at = iso(now); }
  const 풀린 = 결과.됨 ? 답풀기(결과.답, job) : { status: 'failed', code: 결과.code, text: null, cards: [] };
  const usage = { tokens: 결과.usage ?? null, costUsd: 결과.비용USD ?? null, turns: 결과.턴수 ?? null, ms: 결과.걸린ms ?? null };
  원문쓰기(ctx, { job, slot, who: 'grok', model: 'grok-cli', startedAt: iso(시작), finishedAt: iso(now), prompt, status: 풀린.status, code: 풀린.code, text: 풀린.text, cards: 풀린.cards, usage });
  기록(s, { job: job.id, slot: iso(slot), startedAt: iso(시작), finishedAt: iso(now), result: 풀린.status, code: 풀린.code, cards: 풀린.cards.length, costUsd: 결과.비용USD ?? null });
  if (결과.code === 'BILLING' || 결과.code === 'LOGIN_EXPIRED') { 멈추기(s, 결과.code, now); 알림(s, 결과.code, `그록 ${결과.code === 'BILLING' ? '결제 · 크레딧 오류' : '로그인 풀림'}로 줄을 멈췄다`, now); }
  else if (결과.code === 'QUOTA') { 멈추기(s, 'QUOTA', now, { resumeAt: now + 6 * 시간 }); 알림(s, 'QUOTA', '그록 사용량 한도로 6시간 쉰다', now); }
  else 쉬기(s, now);
  상태쓰기(ctx.뿌리, ctx.줄, s);
  표시하기(ctx.뿌리, now);
  return { 한일: 'ran', job: job.id, result: 풀린.status, code: 풀린.code };
}

/* ── muse 줄 ──────────────────────────────────────────────── */
// 회차 결과: 로그인 오류 → 그 계정 login:false · 다음 계정, 한도 → 그 계정 until(allowance의 풀림 시각, 모르면 1시간 뒤) · 다음 계정
// (둘 다 막은 때 blockedAt을 같이 적고, 그 뒤에 로그인 파일이 바뀌었거나 1시간이 지나면 몫을 다시 읽어 막힘을 새로 정한다),
// 모델 막힘 → 다음 계정이고 더 부를 계정이 없으면 MODEL_UNAVAILABLE로 멈춘다. 걸음 한도(STEP_LIMIT) · TIMEOUT · BAD_OUTPUT · CLI_FAILED ·
// NOT_INSTALLED는 다른 줄처럼 실패로 적고 멈추지 않는다(30분 뒤 한 번 더). 계정별 자세한 몫은 이 상태(quota.accounts)에만 두고,
// 상태 문서에는 짧은 창 · 주간 사용률만 나간다(lib/상태.mjs). 계정은 라벨로만 적는다.

const muse계정막힘 = new Set(['QUOTA', 'LOGIN_EXPIRED', 'MODEL_UNAVAILABLE']);
const iso또는 = (t) => (Number.isFinite(t) ? iso(t) : null);

/** muse 몫 하나(부르기muse.몫풀기 꼴)를 그 계정 칸과 줄 몫(짧은 창 · 주간)에 적는다. */
function muse몫적기(s, 계정, 몫, now) {
  s.quota.accounts[계정] = { ...s.quota.accounts[계정], windowUsedPct: 몫.windowUsedPct, weeklyUsedPct: 몫.weeklyUsedPct,
    windowResetsAt: iso또는(몫.windowResetsAt), weeklyResetsAt: iso또는(몫.weeklyResetsAt), at: iso(now) };
  s.quota.windowUsedPct = 몫.windowUsedPct; s.quota.weeklyUsedPct = 몫.weeklyUsedPct; s.quota.at = iso(now);
}

function muse호출적기(s, 계정, 결과, 값, now) {
  if (결과.몫) muse몫적기(s, 계정, 결과.몫, now);
  if (결과.code === 'QUOTA') {
    s.quota.accounts[계정] = { ...s.quota.accounts[계정], until: muse.막힘풀림(결과.몫, 값.stopPct, now) ?? now + muse.모름쉼, blockedAt: now, at: iso(now) };
  } else if (결과.code === 'LOGIN_EXPIRED') {
    s.quota.accounts[계정] = { ...s.quota.accounts[계정], login: false, blockedAt: now, at: iso(now) };
    알림(s, 'LOGIN_EXPIRED', `Muse ${계정} 계정 로그인이 풀렸다(같은 라벨로 다시 로그인하면 저절로 다시 쓴다)`, now);
  } else if (결과.code === 'MODEL_UNAVAILABLE') {
    알림(s, 'MODEL_UNAVAILABLE', `Muse ${계정} 계정으로 설정의 모델(${값.model})을 쓰지 못했다`, now);
  }
}

/** muse 몫 읽기도 이번 깸 안에서만 한다(gpt 몫묻기와 같다). 1초도 남지 않았으면 읽지 않는다(null = 모름 → 그 계정을 쓴다). */
function muse몫묻기(ctx, 인자들) {
  if (ctx.지금() >= 뮤즈만료) return null;
  const ms = 남은시간(ctx, 몫읽기한도, ctx.끝마감);
  if (ms < 1000) return null;
  return (ctx.옵션.몫읽기 || muse.몫읽기)({ ...인자들, 시간ms: ms });
}

/** 그 계정의 막힘 표시(login:false · until · 막은 때 blockedAt)를 지운다. 몫 숫자는 남긴다. */
function muse막힘지우기(s, 계정) {
  const a = s.quota.accounts[계정];
  if (a) { delete a.login; delete a.until; delete a.blockedAt; }
}

/**
 * 계정을 고르고, 몫 읽기가 알려 준 것(몫 · 문턱 넘음 · 로그인 없음)을 줄 상태에 적는다. 뺄계정은 이번 깸에 이미 부른 계정이다.
 * 계정을 새로 막을 때는 막은 때(blockedAt, ms)를 따로 적는다(at은 몫을 적을 때도 바뀐다). 계정고르기가 그때와 견주어 다시 볼지 정한다.
 */
async function muse계정찾기(ctx, s, 값, 뺄계정 = []) {
  const 고름 = await muse.계정고르기({ 계정들: 값.accounts, stopPct: 값.stopPct, 홈: ctx.홈, bin: ctx.옵션.museBin, 지금: ctx.지금(),
    막힌계정: s.quota.accounts, 뺄계정, 몫읽기함수: (a) => muse몫묻기(ctx, a) });
  const now = ctx.지금();
  // 다시 본 계정은 막힘 표시를 지운다(아래에서 다시 막히면 새로 적는다). 앞에도 로그인이 없던 계정은 다시 알리지 않는다.
  const 없던 = new Set(고름.다시볼.filter((이름) => s.quota.accounts[이름]?.login === false));
  for (const 이름 of 고름.다시볼) muse막힘지우기(s, 이름);
  for (const b of 고름.본) {
    if (b.몫) muse몫적기(s, b.이름, b.몫, now); // 고른 계정이 마지막이라 줄 몫은 고른 계정의 것이 된다
    // 이미 막혀 있던 계정(b.막힘)은 그대로 두고, 이번에 문턱을 넘은 계정만 새로 막는다
    if (b.until && !b.막힘) s.quota.accounts[b.이름] = { ...s.quota.accounts[b.이름], until: b.until, blockedAt: now, at: iso(now) };
    if (b.새로) {
      s.quota.accounts[b.이름] = { ...s.quota.accounts[b.이름], login: false, blockedAt: now, at: iso(now) };
      if (!없던.has(b.이름)) 알림(s, 'LOGIN_EXPIRED', `Muse ${b.이름} 계정 로그인이 없다(같은 라벨로 다시 로그인하면 저절로 다시 쓴다)`, now);
    }
  }
  return 고름;
}

// 저절로 다시 보는 멈춤. 설정 꼴 틀림은 로그인과 무관해 넣지 않는다(사람이 고치고 다시 켠다).
const muse다시볼멈춤 = new Set(['LOGIN_EXPIRED', 'QUOTA', 'MODEL_UNAVAILABLE']);

/**
 * muse 줄 들머리: 위 멈춤으로 멈춘 줄을 다시 돌게 할지 본다. 멈춘 뒤(since)에 설정의 어느 계정이든 로그인 파일이 바뀌었으면(같은 라벨로 다시 로그인,
 * 다른 결제 계정 포함) 바로 풀고 그 계정의 막힘 표시를 지운다. 아니어도 때가 된 일이 있으면 1시간마다 한 번 풀어 계정을 다시 본다 —
 * 다시 로그인한 때가 부르기나 몫 읽기와 겹쳐 옛 로그인의 오류로 멈췄어도 이 안에 풀린다(여전히 막혔으면 그 자리에서 다시 멈춘다).
 * 설정의 muse 칸을 읽지 못하면 보지 않는다(설정 검사는 뒤에서 한다).
 */
function muse다시보기(ctx, s, now, 일있음) {
  if (s.state !== 'stopped' || !muse다시볼멈춤.has(s.stopReason)) return;
  const 설정 = muse.설정풀기(ctx.설정);
  const 멈춘때 = Date.parse(s.since);
  if (!설정.됨 || !Number.isFinite(멈춘때)) return;
  const 바뀐 = 설정.값.accounts.filter((a) => (muse.로그인때(muse.계정자리(ctx.홈, a)) ?? -Infinity) > 멈춘때);
  if (!바뀐.length && !(일있음 && now - 멈춘때 >= muse.다시보기)) return;
  쉬기(s, now); s.stopReason = null; s.resumeAt = null;
  for (const a of 바뀐) muse막힘지우기(s, a);
  if (바뀐.length) 알림(s, 'RESUMED', `Muse 로그인 파일이 바뀌어 다시 돈다(${바뀐.join(', ')})`, now);
}

/** 쓸 계정이 없을 때 줄을 어떻게 둘지: 로그인된 계정이 없으면 LOGIN_EXPIRED, 아니면 가장 이른 풀림(모르면 1시간 뒤)까지 QUOTA. */
function muse계정없음(s, 고름, now) {
  if (!고름.로그인수) { 멈추기(s, 'LOGIN_EXPIRED', now); 알림(s, 'LOGIN_EXPIRED', '로그인된 Muse 계정이 없다', now); return 'LOGIN_EXPIRED'; }
  const 풀림 = 고름.풀림 && 고름.풀림 > now ? 고름.풀림 : now + muse.모름쉼;
  멈추기(s, 'QUOTA', now, { resumeAt: 풀림 });
  알림(s, 'QUOTA', `Muse 계정 몫이 모두 문턱을 넘어 ${iso(풀림)}까지 수집을 쉰다`, now);
  return 'QUOTA';
}

/**
 * muse를 부르되 한도 · 로그인 · 모델 막힘이면 다음 계정으로 한 번씩 넘어간다(GPT돌리기와 같은 시간 예산).
 * 부를 때마다 바로 앞에서 이번 깸의 마감까지 남은 시간을 재어 그 안에서만 주고, 일 한도의 절반보다 짧으면 부르지 않는다(결과.시간모자람).
 * 한 번도 못 불렀으면 { 됨: false, code: 'NO_TIME' }이다. 모델막힘은 이번 깸에 한 계정이라도 설정의 모델을 쓰지 못했는가다.
 */
async function muse돌리기(ctx, s, { 고름, 프롬프트, 값, 시간ms }) {
  const 부르기 = ctx.옵션.무스부르기 || muse.무스부르기;
  let 계정 = 고름.계정, 자리 = 고름.자리, 결과 = null, 모델막힘 = false;
  const 쓴계정 = [];
  // 계정은 10개까지이고 부른 계정은 다시 고르지 않으므로 이 고리는 계정 수만큼만 돈다(20은 안전 한도).
  for (let i = 0; i < 20 && 계정; i += 1) {
    const 이번ms = 남은시간(ctx, 시간ms);
    if (ctx.지금() >= 뮤즈만료) {
      결과 = { ...(결과 || { 됨: false, code: 'SUBSCRIPTION_ENDED', 한도ms: null }), 시간모자람: true };
      break;
    }
    if (이번ms < 시간ms / 2) { 결과 = { ...(결과 || { 됨: false, code: 'NO_TIME', 한도ms: null }), 시간모자람: true }; break; }
    쓴계정.push(계정);
    결과 = await 부르기({ bin: ctx.옵션.museBin, 홈: ctx.홈, 계정자리: 자리, 프롬프트, 스키마파일: 카드스키마파일,
      모델: 값.model, 노력: 값.effort, 걸음: 값.maxSteps, 시간ms: 이번ms, 지금: ctx.지금 });
    결과.한도ms = 이번ms;
    const now = ctx.지금();
    muse호출적기(s, 계정, 결과, 값, now);
    if (!muse계정막힘.has(결과.code)) break;
    if (결과.code === 'MODEL_UNAVAILABLE') 모델막힘 = true;
    상태쓰기(ctx.뿌리, ctx.줄, s); // 다음 계정을 부르다 systemd가 끊어도 막은 계정은 남는다
    const 다음 = await muse계정찾기(ctx, s, 값, 쓴계정);
    if (!다음.계정) { 결과.남은계정 = 다음; break; }
    계정 = 다음.계정; 자리 = 다음.자리;
  }
  return { 결과, 계정: 쓴계정.at(-1) ?? null, 모델막힘 };
}

async function muse수집(ctx, s, { job, slot }, 값) {
  const 고름 = await muse계정찾기(ctx, s, 값);
  let now = ctx.지금();
  if (!고름.계정) {
    const code = muse계정없음(s, 고름, now);
    상태쓰기(ctx.뿌리, ctx.줄, s);
    return { 한일: 'stopped', code };
  }
  const 시작 = now;
  s.state = 'running'; s.job = job.id; s.slot = iso(slot); s.since = iso(시작); s.pid = process.pid;
  상태쓰기(ctx.뿌리, ctx.줄, s);
  const prompt = 요청문만들기(job, slot, { 뿌리: ctx.뿌리 });
  const { 결과, 계정, 모델막힘 } = await muse돌리기(ctx, s, { 고름, 프롬프트: prompt, 값, 시간ms: ctx.옵션.시간ms ?? job.timeoutMin * 분 });
  now = ctx.지금();
  // 이번에는 돌지 않음(gpt 줄과 같다): 회차 기록을 건드리지 않아 다음 깸(2분 안)이 새 시간으로 같은 회차를 돈다.
  if (결과.code === 'NO_TIME') {
    쉬기(s, now);
    상태쓰기(ctx.뿌리, ctx.줄, s);
    return { 한일: 'not-run', job: job.id, slot: iso(slot), code: 'NO_TIME' };
  }
  const 풀린 = 결과.됨 ? 답풀기(결과.답, job) : { status: 'failed', code: 결과.code, text: null, cards: [] };
  const 몫 = 결과.몫 ?? null;
  const usage = {
    account: 계정, tokens: 결과.토큰 ?? null,
    allowance: 몫 ? { windowUsedPct: 몫.windowUsedPct, windowResetsAt: iso또는(몫.windowResetsAt), weeklyUsedPct: 몫.weeklyUsedPct, weeklyResetsAt: iso또는(몫.weeklyResetsAt) } : null,
    ms: 결과.걸린ms ?? null, limitMs: 결과.한도ms ?? null,
  };
  원문쓰기(ctx, { job, slot, who: 'muse', model: 값.model, startedAt: iso(시작), finishedAt: iso(now), prompt, status: 풀린.status, code: 풀린.code, text: 풀린.text, cards: 풀린.cards, usage });
  기록(s, { job: job.id, slot: iso(slot), startedAt: iso(시작), finishedAt: iso(now), result: 풀린.status, code: 풀린.code, cards: 풀린.cards.length,
    account: 계정, windowUsedPct: 몫?.windowUsedPct ?? null, weeklyUsedPct: 몫?.weeklyUsedPct ?? null });
  // 시간이 모자라 다음 계정을 부르지 않았으면 남은 계정이 있을 수 있으니 멈추지 않는다 — 멈춤 코드라 다음 깸이 새 시간으로 같은 회차를 다시 돈다.
  if (muse계정막힘.has(결과.code) && !결과.시간모자람) {
    const 남은 = 결과.남은계정 || await muse계정찾기(ctx, s, 값);
    // 모델을 못 쓴 계정 말고 몫이 풀리기를 기다리는 계정이 있으면 몫 멈춤이다(풀리는 시각에 저절로 다시 돈다). 남은 계정이 모두 모델을 못 쓸 때만 사람이 모델을 바꾼다.
    // 남은계정 없이 다시 찾았는데 쓸 계정이 나왔으면(막은 뒤 다시 로그인한 계정 포함) 멈추지 않는다(계정 수만큼 돌면 오지 않는 자리다).
    if (남은.계정) 쉬기(s, now);
    else if (모델막힘 && !(남은.풀림 > now)) {
      멈추기(s, 'MODEL_UNAVAILABLE', now);
      알림(s, 'MODEL_UNAVAILABLE', `설정의 muse.model(${값.model})을 쓸 수 있는 Muse 계정이 없어 줄을 멈췄다. muse.model을 바꾼 뒤 다시 켜거나, 그 모델을 쓸 수 있는 계정을 같은 라벨로 다시 로그인하면 저절로 다시 돈다`, now);
    } else muse계정없음(s, 남은, now);
  } else 쉬기(s, now);
  상태쓰기(ctx.뿌리, ctx.줄, s);
  표시하기(ctx.뿌리, now);
  return { 한일: 'ran', job: job.id, result: 풀린.status, code: 풀린.code };
}

async function muse줄(ctx, s) {
  const now = ctx.지금();
  const 일 = 때된일(ctx, s, now);
  muse다시보기(ctx, s, now, Boolean(일));
  if (s.state === 'stopped') {
    상태쓰기(ctx.뿌리, ctx.줄, s);
    return { 한일: 'stopped', code: s.stopReason };
  }
  // 시작 때 설정의 muse 칸을 서버준비.sh와 같은 꼴로 본다. 틀리면 부르지 않고 멈춘다(고친 뒤 --다시켜기).
  const 설정 = muse.설정풀기(ctx.설정);
  if (!설정.됨) {
    멈추기(s, 'CONFIG_INVALID', now);
    알림(s, 'CONFIG_INVALID', `설정의 ${설정.칸} 꼴이 틀려 muse 줄을 멈췄다(설정을 고친 뒤 다시 켜야 한다)`, now);
    상태쓰기(ctx.뿌리, ctx.줄, s);
    return { 한일: 'stopped', code: 'CONFIG_INVALID' };
  }
  if (!일) {
    return 예비응답(ctx, s, 설정.값);
  }
  return muse수집(ctx, s, 일, 설정.값);
}

/* ── docs 줄 ──────────────────────────────────────────────── */

/** 지금이 쉬는 때 안인가(한국 시각 [시작, 끝), 자정을 넘는 칸도 받는다). */
export function 쉬는때인가(now, windows = 기본쉬는때) {
  const 때 = 서울때(now);
  return (Array.isArray(windows) ? windows : []).some((w) => {
    if (!Array.isArray(w) || w.length !== 2 || !w.every((x) => /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(x))) return false;
    const [a, b] = w;
    return a <= b ? 때 >= a && 때 < b : 때 >= a || 때 < b;
  });
}

/**
 * 지금 든 쉬는 때가 끝날 때까지 남은 ms(쉬는 때가 아니면 0, 끝을 셀 수 없으면 null). 서울 시각(UTC+9, 서머타임 없음)의 분 단위 창 [a, b)를 보고,
 * 자정을 넘는 창(23:30~00:30)과 겹치거나 이어지는 창은 끝난 때에 다시 쉬는 때인지 보며 이어 센다. 쉬는 때면 적어도 1ms다(GPT r2 GA1).
 */
export function 휴지끝까지ms(now, windows = 기본쉬는때) {
  if (!쉬는때인가(now, windows)) return 0;
  const 창들 = (Array.isArray(windows) ? windows : [])
    .filter((w) => Array.isArray(w) && w.length === 2 && w.every((x) => /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(x)))
    .map(([a, b]) => [Number(a.slice(0, 2)) * 60 + Number(a.slice(3)), Number(b.slice(0, 2)) * 60 + Number(b.slice(3))]);
  let t = now;
  for (let i = 0; i < 48 && 쉬는때인가(t, windows); i += 1) {
    const 하루중 = (((t + 9 * 시간) % 하루) + 하루) % 하루;
    const 분값 = Math.floor(하루중 / 분);
    let 남분 = 0;
    for (const [a, b] of 창들) {
      const 안 = a <= b ? 분값 >= a && 분값 < b : 분값 >= a || 분값 < b;
      if (안) 남분 = Math.max(남분, (b - 분값 + 1440) % 1440 || 1440);
    }
    if (!남분) return null;
    t = t - (하루중 % 분) + 남분 * 분;
  }
  if (쉬는때인가(t, windows)) return null;
  return Math.max(1, t - now);
}

/** 설정의 docs({<일 id>: <문서 id>, pauseWindows})를 문서별로 묶는다. 일들은 문서를 읽는 일(runner가 agy가 아닌 일)만이다. */
function 문서목록(ctx, 일들 = ctx.목록) {
  const docs = ctx.설정?.docs && typeof ctx.설정.docs === 'object' ? ctx.설정.docs : {};
  const 묶음 = new Map();
  for (const job of 일들) {
    const id = docs[job.id];
    if (typeof id !== 'string' || !id) continue;
    if (!묶음.has(id)) 묶음.set(id, []);
    묶음.get(id).push(job);
  }
  return [...묶음].map(([문서id, jobs]) => ({ 문서id, jobs }));
}

/**
 * 블록의 회차 id(<일>@<날>T<때>)를 그 일의 회차 시각으로 — 서버가 읽은 때가 아니라 블록에 적힌 날짜 · 시각에서 가장 가까운 회차다
 * (태스크가 실제 시각을 몇 분 어긋나게 적어도 그 날의 회차, 같은 거리면 앞 회차). 아직 오지 않은 회차(지금 + 1시간 뒤)면 지금 앞의 가장 늦은 회차로 친다.
 * 쉬는 회차에 쓴 블록이면 null이다(쉬기 전 마지막 회차의 답으로 섞지 않게 쉼을 빼고 고른 뒤에 본다).
 */
function 블록회차(job, 풀림, now) {
  const t = 서울에서(풀림.날, 풀림.때), 쉼없이 = { ...job, pausedFrom: undefined };
  let 고른 = null;
  for (const c of 회차들(쉼없이, t - 4 * 하루, t + 4 * 하루)) if (고른 == null || Math.abs(c - t) < Math.abs(고른 - t)) 고른 = c;
  고른 ??= t;
  if (고른 > now + 시간) 고른 = 최근회차(쉼없이, now) ?? 고른;
  return 쉬는회차(job, 고른) ? null : 고른;
}

const 블록열쇠 = (블록) => `${블록.회차id}:${sha256(블록.몸).slice(0, 16)}`;

/** 받은 표의 칸 → { at, 쓸모 }. 쓸모는 쓸 수 있는 결과(ok · empty)로 받았는가다. 옛 꼴(받은 때 글만)은 쓸모를 모르니 거짓으로 친다. */
function 받은칸(v) {
  const at = Date.parse(typeof v === 'string' ? v : v?.at || '');
  if (!Number.isFinite(at)) return null;
  return { at, 쓸모: typeof v === 'object' && (v.status === 'ok' || v.status === 'empty') };
}

/** 맨 앞 칸이 막을 때 사람이 문서를 봐야 하는 까닭(시간이 지나면 풀리는 것은 null). */
function 막힌까닭(칸, 차례) {
  if (!칸) return null;
  if (칸.꼴 === '글') return '블록 밖의 글';
  if (칸.꼴 === '덜씀') return 칸 === 차례.at(-1) ? null : '끝나지 않은 블록'; // 문서 끝의 덜 쓴 블록은 태스크가 쓰는 중이다
  return 문서.회차id풀기(칸.회차id) ? null : '회차 표가 틀린 블록';
}

/**
 * 문서 크기 정리: 문서 글이 문서정리기준을 넘으면, 문서 맨 앞부터 빈틈없이 이어진 안전한 블록만 마지막 블록의 END 줄 끝까지 한 번에 지운다.
 * 안전한 블록은 끝난 블록 가운데 쓸 수 있는 결과(ok · empty)로 받아 둔 지 2시간이 넘었거나, 블록 날이 사흘이 넘어 어차피 받지 않는 것이다.
 * 덜 쓴 블록(END 없음) · 아직 받지 않은 블록 · 꼴이 틀려 BAD_OUTPUT으로 받은 블록 · 이 문서에 연결되지 않은 일의 블록(뒤의 셋은 사흘까지) ·
 * 블록 밖의 글이 나오면 거기서 멈추고, 그 뒤는 안전해도 지우지 않는다. 맨 앞 칸부터 막히면 지우지 않고, 시간이 지나도 풀리지 않는 까닭이면 알린다.
 * 지운 글은 따로 남기지 않는다. 실패하면 알림 코드만 남기고 줄은 멈추지 않는다(다음 바퀴에 다시 읽고 다시 잰다).
 */
async function 문서정리(ctx, s, { 문서id, jobs, doc, 차례, 오래전, gws, gwsConfigDir }) {
  const now = ctx.지금();
  const 이름 = jobs.map((j) => j.id).join(', ');
  const 안전한가 = (칸) => {
    const 풀림 = 칸.꼴 === '블록' ? 문서.회차id풀기(칸.회차id) : null;
    if (!풀림) return false;
    if (풀림.날 < 오래전) return true;
    const 받음 = 받은칸(s.docs.received[블록열쇠(칸)]);
    return Boolean(받음?.쓸모 && now - 받음.at > 문서정리때);
  };
  let 자를 = null, 막은 = null;
  for (const 칸 of 차례) {
    if (!안전한가(칸)) { 막은 = 칸; break; }
    자를 = 칸;
  }
  if (!자를) {
    const 까닭 = 막힌까닭(막은, 차례);
    if (까닭) 알림(s, 'DOC_TRIM_BLOCKED', `${이름} 문서 맨 앞의 ${까닭} 때문에 25만 자가 넘은 문서를 줄이지 못했다(사람이 문서를 봐야 한다)`, now);
    return;
  }
  const 범위 = 문서.지울범위(doc, 자를.끝자리);
  if (!범위 || typeof doc.revisionId !== 'string' || !doc.revisionId) { 알림(s, 'DOC_TRIM_SHAPE', `${이름} 문서에서 오래된 블록을 지울 자리를 찾지 못했다`, now); return; }
  const r = await 문서.문서앞지우기({ 문서id, revisionId: doc.revisionId, 범위, bin: gws, 홈: ctx.홈, configDir: gwsConfigDir, 시간ms: ctx.옵션.문서시간ms });
  if (!r.됨) 알림(s, r.code, `${이름} 문서의 오래된 블록을 지우지 못했다(다음 바퀴에 다시 한다)`, ctx.지금());
}

async function docs줄(ctx, s) {
  const now = ctx.지금();
  const windows = Array.isArray(ctx.설정?.docs?.pauseWindows) ? ctx.설정.docs.pauseWindows : 기본쉬는때;
  // 쉬는 때 · gws 멈춤은 문서 읽기에만 건다 — agy 일은 구글 문서를 쓰지 않아 그대로 돈다(B1)
  const 읽기막힘 = 쉬는때인가(now, windows) ? { 한일: 'paused' } : s.state === 'stopped' ? { 한일: 'stopped', code: s.stopReason } : null;
  const agy일들 = ctx.목록.filter((j) => j.runner === 'agy');
  const 문서일들 = ctx.목록.filter((j) => j.runner !== 'agy' && !문서닫음(j, now));
  if (!agy일들.length) return 읽기막힘 || 문서읽기차례(ctx, s, 문서일들);
  // 문서를 읽을 때가 되었으면 agy보다 먼저 읽는다 — agy가 35분 돌아도 문서 주기를 놓치지 않게(GB1)
  let 먼저 = null;
  if (!읽기막힘 && 문서읽기때(ctx, s, 문서일들, now)) 먼저 = await 문서읽기실행(ctx, s, 문서일들, { 병행: false });
  // agy가 도는 동안의 곁읽기. 시작 때 쉬는 때여도 켜 둔다 — 쉬는 때가 끝나면 곧바로 읽는다(GPT r2 GA1). gws가 멈춰 있으면 켜지 않는다.
  // 쉬는 때 · 남은 읽기 간격은 곁읽으며가 깰 때마다 본다.
  ctx.곁읽기 = s.state !== 'stopped' && 문서목록(ctx, 문서일들).length
    ? { 읽기: () => 문서읽기실행(ctx, s, 문서일들, { 병행: true }), windows }
    : null;
  const 돈 = await agy차례(ctx, s, agy일들);
  if (돈) return 돈;
  if (읽기막힘) return 읽기막힘;
  return 먼저 ?? 문서읽기차례(ctx, s, 문서일들);
}

/** 문서를 읽을 때인가(읽을 문서가 있고 마지막으로 읽은 지 10분이 지났다). */
function 문서읽기때(ctx, s, 문서일들, now) {
  if (!문서목록(ctx, 문서일들).length) return false;
  return !s.docs.lastReadAt || now - Date.parse(s.docs.lastReadAt) >= 문서간격;
}

/** docs 줄의 문서 읽기(10분마다). agy 일은 문서목록에 넣지 않는다 — 설정 docs에 contest-gemini 문서가 남아 있어도 두 번 받지 않는다. */
async function 문서읽기차례(ctx, s, 문서일들) {
  const now = ctx.지금();
  if (!문서목록(ctx, 문서일들).length) return { 한일: 'no-docs' };
  if (s.docs.lastReadAt && now - Date.parse(s.docs.lastReadAt) < 문서간격) return { 한일: 'wait' };
  return 문서읽기실행(ctx, s, 문서일들, { 병행: false });
}

/**
 * 문서를 한 바퀴 읽는다 → { 한일: 'read', 받음 }. 병행(agy가 도는 동안의 곁읽기)이면 줄 상태(s.state · job · slot · pid)는 agy 것이라
 * 건드리지 않고 받은 편지 · 받은 표 · lastReadAt · 상태 파일 · 표시만 고친다. 한 프로세스 안에서 차례로만 부른다(agy수집의 곁읽기가 겹치지 않게 묶는다).
 */
async function 문서읽기실행(ctx, s, 문서일들, { 병행 = false } = {}) {
  const now = ctx.지금();
  const 문서들 = 문서목록(ctx, 문서일들);
  if (!병행) {
    if (!s.startedAt) s.startedAt = iso(now);
    s.state = 'running'; s.job = null; s.slot = null; s.since = iso(now); s.pid = process.pid;
    상태쓰기(ctx.뿌리, ctx.줄, s);
  }
  const 받음 = [];
  const 오래전 = 서울날(now - 3 * 하루);
  const gws = ctx.설정?.gws?.bin || ctx.옵션.gwsBin;
  const gwsConfigDir = ctx.설정?.gws?.configDir;
  for (const { 문서id, jobs } of 문서들) {
    if (ctx.지금() - now > 문서예산) break;
    const r = await 문서.문서가져오기({ 문서id, bin: gws, 홈: ctx.홈, configDir: gwsConfigDir, 시간ms: ctx.옵션.문서시간ms });
    if (r.code === 'LOGIN_EXPIRED') { 알림(s, r.code, 'gws 로그인이 풀려 문서를 읽지 못했다(다시 로그인하면 저절로 다시 읽는다)', ctx.지금()); break; } // 문서들이 한 로그인을 함께 쓴다
    if (!r.됨) { 알림(s, r.code, `${jobs.map((j) => j.id).join(', ')} 문서를 읽지 못했다`, ctx.지금()); continue; }
    const 글 = 문서.문서글(r.문서);
    const 차례 = 문서.블록줄(글);
    for (const 블록 of 차례) {
      if (블록.꼴 !== '블록') continue;
      const 풀림 = 문서.회차id풀기(블록.회차id);
      const job = 풀림 && jobs.find((j) => j.id === 풀림.일);
      if (!job || 풀림.날 < 오래전) continue;
      const key = 블록열쇠(블록);
      if (s.docs.received[key]) continue;
      const slot = 블록회차(job, 풀림, ctx.지금());
      if (slot == null) continue;
      const 받은때 = ctx.지금();
      const 풀린 = 블록.JSON ? 답풀기(블록.JSON, job) : { status: 'failed', code: 'BAD_OUTPUT', text: null, cards: [] };
      원문쓰기(ctx, { job, slot, who: 'gemini', model: 'gemini-app-task', startedAt: null, finishedAt: iso(받은때), prompt: null,
        status: 풀린.status, code: 풀린.code, text: 풀린.text, cards: 풀린.cards, usage: { document: 문서id, block: 블록.회차id } });
      s.docs.received[key] = { at: iso(받은때), status: 풀린.status, code: 풀린.code }; // 문서정리가 쓸 수 있는 결과로 받았는지 본다
      기록(s, { job: job.id, slot: iso(slot), startedAt: null, finishedAt: iso(받은때), result: 풀린.status, code: 풀린.code, cards: 풀린.cards.length });
      받음.push(key);
    }
    if (글.length > 문서정리기준) await 문서정리(ctx, s, { 문서id, jobs, doc: r.문서, 차례, 오래전, gws, gwsConfigDir });
  }
  // 받은 표는 60일만 둔다(그보다 오래된 블록은 위의 사흘 규칙으로 다시 받지 않는다).
  for (const [k, v] of Object.entries(s.docs.received)) { const 칸 = 받은칸(v); if (!칸 || now - 칸.at > 60 * 하루) delete s.docs.received[k]; }
  const 끝 = ctx.지금();
  s.docs.lastReadAt = iso(끝);
  if (!병행) 쉬기(s, 끝);
  상태쓰기(ctx.뿌리, ctx.줄, s);
  if (받음.length) 표시하기(ctx.뿌리, 끝);
  return { 한일: 'read', 받음: 받음.length };
}

/* ── docs 줄의 agy 일 ─────────────────────────────────────── */
// 회차 결과: 한도 → 그 계정 until(몫을 다시 읽은 풀림, 모르면 1시간 뒤) · 다음 계정, 로그인 오류 → 그 계정 login:false · 다음 계정,
// 설정 불안전(useG1Credits · modelProvider) → 다음 계정, 모델 막힘 → 그 계정을 그 모델로만 1시간 막고(modelBlocked) 다음 계정이며 더 부를 계정이 없으면
// MODEL_UNAVAILABLE로 s.agy만 멈춘다. 앞 계정이 막혀 다음 계정을 부를 시간이 모자라면 「이번에는 돌지 않음」(NO_TIME)으로 회차를 두어 다음 깸이 다시 돈다.
// 쓸 계정이 하나도 없으면 s.agy를 QUOTA(가장 이른 풀림에 저절로 다시 돈다) · LOGIN_EXPIRED · CONFIG_INVALID로 멈추고, 문서 읽기는 그대로 한다.
// 유료 API나 다른 모델로 넘어가지 않는다. 계정은 이름으로만 적는다.

const agy계정막힘 = new Set(['QUOTA', 'LOGIN_EXPIRED', 'MODEL_UNAVAILABLE', 'CONFIG_INVALID']);
const agy다시볼멈춤 = new Set(['LOGIN_EXPIRED', 'QUOTA', 'MODEL_UNAVAILABLE']);

function agy멈추기(a, code, now, { resumeAt = null } = {}) { a.state = 'stopped'; a.stopReason = code; a.resumeAt = resumeAt ? iso(resumeAt) : null; a.since = iso(now); }
function agy풀기(a, now) { a.state = 'idle'; a.stopReason = null; a.resumeAt = null; a.since = iso(now); }
function agy막힘지우기(a, 이름) { const x = a.accounts[이름]; if (객체인가(x)) { delete x.login; delete x.until; delete x.blockedAt; delete x.modelUnavailable; delete x.modelBlocked; } }
function agy몫적기(a, 이름, 몫, now) {
  a.accounts[이름] = { ...a.accounts[이름], windowUsedPct: 몫.windowUsedPct, weeklyUsedPct: 몫.weeklyUsedPct,
    windowResetsAt: iso또는(몫.windowResetsAt), weeklyResetsAt: iso또는(몫.weeklyResetsAt), at: iso(now) };
}
/** 설정에 bin을 적었으면 그것, 아니면 환경 AGY_BIN · 기본 자리(부르기agy.agy경로). 시험은 옵션 agyBin으로 바꾼다. */
const agy실행파일 = (ctx, 값) => ctx.옵션.agyBin || (ctx.설정?.agy && Object.hasOwn(ctx.설정.agy, 'bin') ? 값.bin : undefined);
const agy홈뿌리 = (ctx) => ctx.옵션.agy홈뿌리 || agy.기본홈뿌리;
/** 실행 파일 검사(부르기agy.실행파일안전)를 건너뛰는 것은 시험이 옵션 agyBin으로 가짜 CLI를 줄 때뿐이다 — 설정 agy.bin · 환경 AGY_BIN으로는 끌 수 없다. */
const agy검사안함 = (ctx) => (ctx.옵션.agyBin ? { 실행파일검사안함: true } : {});

/** agy 몫 읽기도 이번 깸 안에서만 한다(muse몫묻기와 같다). 1초도 남지 않았으면 읽지 않는다(null = 모름). */
function agy몫묻기(ctx, 인자들) {
  const ms = 남은시간(ctx, 25e3, ctx.agy끝마감);
  if (ms < 1000) return null;
  return (ctx.옵션.agy몫읽기 || agy.몫읽기)({ ...인자들, ...agy검사안함(ctx), 시간ms: ms });
}

async function agy계정찾기(ctx, s, 값, 뺄계정 = []) {
  const a = s.agy;
  const 고름 = await agy.계정고르기({ 계정들: 값.accounts, stopPct: 값.stopPct, 홈뿌리: agy홈뿌리(ctx), bin: agy실행파일(ctx, 값), 지금: ctx.지금(),
    막힌계정: a.accounts, 뺄계정, 모델: 값.model, 몫읽기함수: (x) => agy몫묻기(ctx, x) });
  const now = ctx.지금();
  const 없던 = new Set(고름.다시볼.filter((이름) => a.accounts[이름]?.login === false));
  for (const 이름 of 고름.다시볼) agy막힘지우기(a, 이름);
  for (const b of 고름.본) {
    if (b.몫) agy몫적기(a, b.이름, b.몫, now);
    if (b.until && (!b.막힘 || b.새로한도)) a.accounts[b.이름] = { ...a.accounts[b.이름], until: b.until, blockedAt: now, at: iso(now) };
    if (b.새로) {
      a.accounts[b.이름] = { ...a.accounts[b.이름], login: false, blockedAt: now, at: iso(now) };
      if (!없던.has(b.이름)) 알림(s, 'LOGIN_EXPIRED', `agy ${b.이름} 계정 로그인이 없다(그 홈에 다시 로그인하면 저절로 다시 쓴다)`, now);
    }
  }
  return 고름;
}

/** 쓸 계정이 없을 때 s.agy를 어떻게 둘지 → 멈춤 코드. */
function agy계정없음(s, 고름, now) {
  const a = s.agy;
  if (!고름.로그인수) {
    const code = 고름.설정불안전수 ? 'CONFIG_INVALID' : 'LOGIN_EXPIRED';
    agy멈추기(a, code, now);
    알림(s, code, code === 'CONFIG_INVALID'
      ? (고름.본.some((b) => b.실행파일불안전)
        ? 'agy 실행 파일이 관리자 설치 자리(root 소유 /opt · /usr)가 아니어서 contest-gemini를 부르지 않았다(고친 뒤 다시 켠다)'
        : 'agy 계정 settings.json이 유료 크레딧(useG1Credits)이나 API 제공자(modelProvider)를 켜 두어 contest-gemini를 부르지 않았다(고친 뒤 다시 켠다)')
      : '로그인된 agy 계정이 없어 contest-gemini를 쉰다(문서 읽기는 그대로 한다)', now);
    return code;
  }
  // 막힌 계정이 모두 모델 막힘(modelBlocked)이면 몫이 아니라 모델 탓이다(1시간 뒤 agy다시보기가 다시 본다)
  const 막힌 = 고름.본.filter((b) => b.until);
  if (막힌.length && 막힌.every((b) => b.막힘 === 'MODEL_UNAVAILABLE')) {
    agy멈추기(a, 'MODEL_UNAVAILABLE', now);
    알림(s, 'MODEL_UNAVAILABLE', `설정의 agy.model을 쓸 수 있는 agy 계정이 없어 contest-gemini를 쉰다(문서 읽기는 그대로 한다)`, now);
    return 'MODEL_UNAVAILABLE';
  }
  const 풀림 = 고름.풀림 && 고름.풀림 > now ? 고름.풀림 : now + agy.모름쉼;
  agy멈추기(a, 'QUOTA', now, { resumeAt: 풀림 });
  알림(s, 'QUOTA', `agy 계정 몫이 모두 문턱을 넘어 ${iso(풀림)}까지 contest-gemini를 쉰다(문서 읽기는 그대로 한다)`, now);
  return 'QUOTA';
}

/** 로그인 · 몫 · 모델로 멈춘 s.agy를 다시 볼지(muse다시보기와 같다): 멈춘 뒤 어느 계정이든 로그인 파일이 바뀌었거나, 때가 된 일이 있고 1시간이 지났으면 푼다. */
function agy다시보기(ctx, s, now, 일있음) {
  const a = s.agy;
  if (a.state !== 'stopped' || !agy다시볼멈춤.has(a.stopReason)) return;
  const 설정 = agy.설정풀기(ctx.설정);
  const 멈춘때 = Date.parse(a.since);
  if (!설정.됨 || !Number.isFinite(멈춘때)) return;
  const 바뀐 = 설정.값.accounts.filter((x) => (agy.로그인때(agy.계정자리(agy홈뿌리(ctx), x)) ?? -Infinity) > 멈춘때);
  if (!바뀐.length && !(일있음 && now - 멈춘때 >= agy.다시보기)) return;
  agy풀기(a, now);
  for (const x of 바뀐) agy막힘지우기(a, x);
  if (바뀐.length) 알림(s, 'RESUMED', `agy 로그인 파일이 바뀌어 contest-gemini를 다시 돈다(${바뀐.join(', ')})`, now);
}

/** agy를 부르되 계정 탓인 막힘이면 다음 계정으로 한 번씩 넘어간다(muse돌리기와 같은 시간 예산 — 이번 깸의 agy마감 안에서만). */
async function agy돌리기(ctx, s, { 고름, 프롬프트, 값, 시간ms }) {
  const a = s.agy;
  const 부르기 = ctx.옵션.agy부르기 || agy.agy부르기;
  const bin = agy실행파일(ctx, 값);
  let 계정 = 고름.계정, 자리 = 고름.자리, 결과 = null, 모델막힘 = false;
  const 쓴계정 = [];
  for (let i = 0; i < 20 && 계정; i += 1) {
    const 이번ms = 남은시간(ctx, 시간ms, ctx.agy마감);
    // 시간이 모자라면 앞 계정의 실패로 회차를 적지 않는다 — 「이번에는 돌지 않음」으로 두어 다음 깸이 살아 있는 계정으로 온전한 시간에 다시 돈다(GB2)
    if (이번ms < 시간ms / 2) { 결과 = { 됨: false, code: 'NO_TIME', 한도ms: null, 시간모자람: true }; break; }
    쓴계정.push(계정);
    결과 = await 부르기({ bin, 계정자리: 자리, 프롬프트, 스키마파일: 카드스키마파일, 모델: 값.model, 시간ms: 이번ms, 지금: ctx.지금, ...agy검사안함(ctx) });
    결과.한도ms = 이번ms;
    let now = ctx.지금();
    if (결과.code === 'QUOTA') {
      // 몫을 다시 읽어 풀림 시각으로 막는다(못 읽으면 1시간 뒤 다시 본다)
      const 몫 = await agy몫묻기(ctx, { bin, 계정자리: 자리 });
      now = ctx.지금();
      const 몫됨 = Boolean(몫) && 몫.로그인 !== false;
      if (몫됨) agy몫적기(a, 계정, 몫, now);
      const until = (몫됨 ? agy.막힘풀림(몫, 값.stopPct, now) : null) ?? now + agy.모름쉼;
      a.accounts[계정] = { ...a.accounts[계정], until, blockedAt: now, at: iso(now) };
    } else if (결과.code === 'LOGIN_EXPIRED') {
      a.accounts[계정] = { ...a.accounts[계정], login: false, blockedAt: now, at: iso(now) };
      알림(s, 'LOGIN_EXPIRED', `agy ${계정} 계정 로그인이 풀렸다(그 홈에 다시 로그인하면 저절로 다시 쓴다)`, now);
    } else if (결과.code === 'CONFIG_INVALID') {
      알림(s, 'CONFIG_INVALID', `agy ${계정} 계정 settings.json이 유료 크레딧이나 API 제공자를 켜 두어 그 계정으로 부르지 않았다`, now);
    } else if (결과.code === 'MODEL_UNAVAILABLE') {
      모델막힘 = true;
      // 다음 깸이 같은 계정을 같은 모델로 되풀이해 부르지 않게 1시간 막는다. 몫 막힘(until)과 섞지 않고 모델 이름을 함께 둔다 —
      // 설정의 agy.model을 바꾸면 이 막힘은 지키지 않는다(GPT r2 GA4)
      // 옛 꼴(modelUnavailable: true)의 until · blockedAt은 모델 막힘이었으니 함께 걷는다
      const { modelUnavailable: 옛모델막힘, ...남김 } = 객체인가(a.accounts[계정]) ? a.accounts[계정] : {};
      if (옛모델막힘) { delete 남김.until; delete 남김.blockedAt; }
      a.accounts[계정] = { ...남김, modelBlocked: { model: 값.model, until: now + agy.모름쉼, blockedAt: now }, at: iso(now) };
      알림(s, 'MODEL_UNAVAILABLE', `agy ${계정} 계정으로 설정의 모델(${값.model})을 쓰지 못했다`, now);
    } else break;
    상태쓰기(ctx.뿌리, ctx.줄, s); // 다음 계정을 부르다 systemd가 끊어도 막은 계정은 남는다
    const 다음 = await agy계정찾기(ctx, s, 값, 쓴계정);
    if (!다음.계정) { 결과.남은계정 = 다음; break; }
    계정 = 다음.계정; 자리 = 다음.자리;
  }
  return { 결과, 계정: 쓴계정.at(-1) ?? null, 모델막힘 };
}

async function agy수집(ctx, s, { job, slot }, 값) {
  const a = s.agy;
  const 고름 = await agy계정찾기(ctx, s, 값);
  let now = ctx.지금();
  if (!고름.계정) {
    agy계정없음(s, 고름, now);
    상태쓰기(ctx.뿌리, ctx.줄, s);
    return null; // 문서 읽기로 넘어간다
  }
  const 시작 = now;
  // gws 멈춤(문서 읽기의 멈춤)은 agy가 덮지 않는다 — 돌기 앞의 멈춤을 paused에 두었다가 끝에 되돌린다(도중에 끊겨도 끊긴것마무리가 되돌린다)
  const 원래멈춤 = s.state === 'stopped' ? { stopReason: s.stopReason, resumeAt: s.resumeAt, since: s.since } : null;
  s.paused = 원래멈춤; s.state = 'running'; s.job = job.id; s.slot = iso(slot); s.since = iso(시작); s.pid = process.pid;
  a.state = 'running';
  상태쓰기(ctx.뿌리, ctx.줄, s);
  const 마무리 = (t) => {
    if (원래멈춤) { s.state = 'stopped'; s.stopReason = 원래멈춤.stopReason; s.resumeAt = 원래멈춤.resumeAt; s.since = 원래멈춤.since; s.job = null; s.slot = null; s.pid = null; s.paused = null; }
    else 쉬기(s, t);
  };
  const 새글 = 새글고르기(ctx, s, job, 시작);
  const prompt = 요청문만들기(job, slot, { 뿌리: ctx.뿌리, 새글 });
  const { 결과, 계정, 모델막힘 } = await 곁읽으며(ctx, s, () => agy돌리기(ctx, s, { 고름, 프롬프트: prompt, 값, 시간ms: ctx.옵션.시간ms ?? job.timeoutMin * 분 }));
  now = ctx.지금();
  if (a.state === 'running') a.state = 'idle';
  if (결과.code === 'NO_TIME') {
    마무리(now);
    상태쓰기(ctx.뿌리, ctx.줄, s);
    return { 한일: 'not-run', job: job.id, slot: iso(slot), code: 'NO_TIME' };
  }
  const 풀린 = 결과.됨 ? 답풀기(결과.답, job) : { status: 'failed', code: 결과.code, text: null, cards: [] };
  const 몫 = 계정 ? a.accounts[계정] : null;
  const usage = { runner: 'agy', account: 계정, tokens: 결과.토큰 ?? null, weeklyUsedPct: 몫?.weeklyUsedPct ?? null, ms: 결과.걸린ms ?? null, limitMs: 결과.한도ms ?? null };
  원문쓰기(ctx, { job, slot, who: 'gemini', model: 값.model, startedAt: iso(시작), finishedAt: iso(now), prompt, status: 풀린.status, code: 풀린.code, text: 풀린.text, cards: 풀린.cards, usage });
  기록(s, { job: job.id, slot: iso(slot), startedAt: iso(시작), finishedAt: iso(now), result: 풀린.status, code: 풀린.code, cards: 풀린.cards.length, account: 계정, ...읽은칸(새글, 풀린) });
  if (agy계정막힘.has(결과.code) && !결과.시간모자람) {
    const 남은 = 결과.남은계정 || await agy계정찾기(ctx, s, 값);
    // 남은 계정이 모두 모델 막힘(modelBlocked)뿐이면 몫이 아니라 모델 탓이다
    const 몫막힘있음 = 남은.본.some((b) => b.막힘 === 'QUOTA' || (b.until && !b.막힘));
    if (남은.계정) agy풀기(a, now);
    else if (모델막힘 && !몫막힘있음) {
      agy멈추기(a, 'MODEL_UNAVAILABLE', now);
      알림(s, 'MODEL_UNAVAILABLE', `설정의 agy.model(${값.model})을 쓸 수 있는 agy 계정이 없어 contest-gemini를 멈췄다(문서 읽기는 그대로 한다)`, now);
    } else agy계정없음(s, 남은, now);
  }
  마무리(now);
  상태쓰기(ctx.뿌리, ctx.줄, s);
  표시하기(ctx.뿌리, now);
  return { 한일: 'ran', job: job.id, result: 풀린.status, code: 풀린.code };
}

/**
 * agy를 기다리는 동안 문서를 곁읽기한다(GB1 · GPT r2 GA1 · GA8): 고정 주기 대신 깰 때마다 다음 깰 때를 센다.
 * 쉬는 때면 그 창이 끝나는 때에, 마지막 읽기에서 문서간격(시험은 옵션 문서간격ms)이 지났으면 곧바로 읽고 문서간격 뒤에,
 * 아직이면 남은 간격(08:56에 읽고 09:05에 시작했으면 1분 뒤 09:06)에 다시 깬다. 읽기는 한 번에 하나씩만 한다.
 * 끝나면 걸어 둔 타이머를 치우고 읽던 것을 기다린 뒤, 쉬는 때가 아니고 문서간격이 지났으며 이번 깸에 한 바퀴 읽을 시간이 남았으면 한 번 더 읽는다.
 * 곁읽기의 실패는 알림만 남기고 agy 결과에는 손대지 않는다. 타이머는 시험이 옵션 곁타이머({ 걸기, 끄기 })로 갈아 끼운다.
 */
async function 곁읽으며(ctx, s, 일) {
  const 곁읽기 = ctx.곁읽기;
  if (!곁읽기) return 일();
  const { 읽기, windows } = 곁읽기;
  const 간격 = ctx.옵션.문서간격ms ?? 문서간격;
  const 타이머 = ctx.옵션.곁타이머 || { 걸기: (fn, ms) => setTimeout(fn, ms), 끄기: (h) => clearTimeout(h) };
  let 읽는중 = null, 걸린 = null, 깨는중 = null, 끝남 = false;
  const 한번 = () => {
    if (!읽는중) {
      읽는중 = Promise.resolve().then(읽기)
        .catch(() => 알림(s, 'DOC_READ_FAILED', 'agy가 도는 동안 문서를 읽지 못했다(다음 바퀴에 다시 읽는다)', ctx.지금()))
        .finally(() => { 읽는중 = null; });
    }
    return 읽는중;
  };
  const 지난ms = (now) => { const 마지막 = Date.parse(s.docs.lastReadAt || ''); return Number.isFinite(마지막) ? now - 마지막 : Infinity; };
  const 걸기 = (ms) => { if (!끝남) 걸린 = 타이머.걸기(() => { 걸린 = null; 깨는중 = 깨기(); }, Math.max(1, ms)); };
  const 깨기 = async () => {
    if (끝남) return;
    const now = ctx.지금();
    if (쉬는때인가(now, windows)) { 걸기(휴지끝까지ms(now, windows) || Math.min(간격, 60_000)); return; }
    const 지난 = 지난ms(now);
    if (지난 >= 간격) { await 한번(); 걸기(간격); return; }
    걸기(간격 - 지난);
  };
  깨는중 = 깨기();
  try {
    return await 일();
  } finally {
    끝남 = true;
    if (걸린 != null) { 타이머.끄기(걸린); 걸린 = null; }
    await 깨는중;
    if (읽는중) await 읽는중;
    const now = ctx.지금();
    if (!쉬는때인가(now, windows) && 지난ms(now) >= 간격 && ctx.docs마감 - now >= 문서예산) await 한번();
  }
}

/**
 * docs 줄 들머리의 agy 차례 → 돌았으면 결과, 아니면 null(문서 읽기로 간다). 몫 멈춤은 풀릴 때가 지나면 저절로 풀고,
 * 로그인 파일이 바뀌었거나 1시간이 지났으면 다시 본다. 설정의 agy 칸이 틀리면 s.agy만 CONFIG_INVALID로 멈춘다(--다시켜기로 푼다).
 */
async function agy차례(ctx, s, agy일들) {
  const a = s.agy;
  const now = ctx.지금();
  // 이번 깸의 시간은 깬 때부터 센다 — 앞에서 문서를 읽은 시간도 systemd 한도(45분) 안이다
  const 깸 = ctx.깸 ?? now;
  ctx.agy마감 = 깸 + docs줄시간.한도 - docs줄시간.뒷정리;
  ctx.agy끝마감 = 깸 + docs줄시간.한도 - docs줄시간.쓰기;
  ctx.docs마감 = ctx.agy마감;
  const 앞 = JSON.stringify([s.agy, s.alerts, s.runs]);
  // 일이 없거나 멈춰 있어 돌지 않아도, 여기서 고친 것(running 되돌림 · 몫 멈춤 풀림 · 다시 보기 · 첫 회차 기준)은 디스크에 남긴다(B2)
  const 그대로 = () => { if (JSON.stringify([s.agy, s.alerts, s.runs]) !== 앞) 상태쓰기(ctx.뿌리, ctx.줄, s); return null; };
  if (a.state === 'running') a.state = 'idle'; // 앞 깸이 도중에 끊겼다(회차는 끊긴것마무리가 적었다)
  if (a.state === 'stopped' && a.stopReason === 'QUOTA' && a.resumeAt && Date.parse(a.resumeAt) <= now) agy풀기(a, now);
  const 일 = 때된일({ ...ctx, 목록: agy일들 }, s, now);
  agy다시보기(ctx, s, now, Boolean(일));
  if (a.state === 'stopped' || !일) return 그대로();
  const 설정 = agy.설정풀기(ctx.설정);
  if (!설정.됨) {
    agy멈추기(a, 'CONFIG_INVALID', now);
    알림(s, 'CONFIG_INVALID', `설정의 ${설정.칸} 꼴이 틀려 contest-gemini(agy)를 멈췄다(설정을 고친 뒤 다시 켜야 한다 · 문서 읽기는 그대로 한다)`, now);
    상태쓰기(ctx.뿌리, ctx.줄, s);
    return null;
  }
  // 띄울 실행 파일이 관리자 설치 자리가 아니면(불안전) 몫도 읽지 않고 멈춘다(미설치 '없음'은 부를 때 NOT_INSTALLED로 적는다)
  const 실행파일 = agy.agy경로(agy실행파일(ctx, 설정.값));
  if (!ctx.옵션.agyBin && agy.실행파일안전(실행파일).상태 === '불안전') {
    agy멈추기(a, 'CONFIG_INVALID', now);
    알림(s, 'CONFIG_INVALID', 'agy 실행 파일이 관리자 설치 자리(root 소유 /opt · /usr)가 아니어서 contest-gemini(agy)를 멈췄다(고친 뒤 다시 켜야 한다 · 문서 읽기는 그대로 한다)', now);
    상태쓰기(ctx.뿌리, ctx.줄, s);
    return null;
  }
  return agy수집(ctx, s, 일, 설정.값);
}

/* ── 입구 ─────────────────────────────────────────────────── */

/** 앞 회차가 도중에 끊겼으면(전원 · 시간 한도) 실패로 적고 상태를 되돌린다. */
function 끊긴것마무리(s, now) {
  if (s.job && s.job !== 'judge' && s.slot) 기록(s, { job: s.job, slot: s.slot, startedAt: s.since, finishedAt: iso(now), result: 'failed', code: 'INTERRUPTED' });
  if (s.paused) { const p = s.paused; s.state = 'stopped'; s.stopReason = p.stopReason; s.resumeAt = p.resumeAt; s.since = p.since; s.job = null; s.slot = null; s.pid = null; s.paused = null; }
  else 쉬기(s, now);
}

/**
 * 줄을 한 번 깨운다 → { 한일, … }. 옵션은 시험이 갈아 끼우는 자리다(뿌리 · 설정 · 목록 · 지금 · 홈 · codexBin · grokBin · gwsBin · museBin · 몫읽기 · 시간ms ·
 * 판정시간ms · GPT부르기 · 무스부르기 — GPT부르기 · 무스부르기는 계정마다 실제로 준 시간을 시험이 보려고 감싸는 자리다).
 * 운영에서는 환경(SYNK_COLLECT_ROOT · SYNK_COLLECT_CONFIG · CODEX_BIN · GROK_BIN · MUSE_BIN)과 설정 파일만 쓴다.
 */
export async function 줄돌리기(줄, 옵션 = {}) {
  if (!줄들.includes(줄)) throw Error('줄 이름은 gpt · grok · docs · muse 가운데 하나다');
  const 뿌리 = 옵션.뿌리 || 기본뿌리();
  const ctx = {
    줄, 뿌리, 옵션, 지금: 옵션.지금 || Date.now, 설정: 옵션.설정 ?? 설정읽기(), 홈: 옵션.홈 || os.homedir(),
    목록: 옵션.목록 || 목록읽기(),
  };
  const s = 상태읽기(뿌리, 줄);
  const now = ctx.지금();
  ctx.목록 = ctx.목록.map(j => 회차담당(j, now)).filter(j => j.lane === 줄);
  ctx.깸 = now;
  ctx.마감 = now + gpt줄시간.한도 - gpt줄시간.뒷정리; // gpt 줄이 이번 깸에 GPT를 부를 수 있는 마지막 때
  ctx.끝마감 = now + gpt줄시간.한도 - gpt줄시간.쓰기; // 몫 읽기까지 끝내야 하는 때(그 뒤는 원문 · 상태 쓰기 몫)
  let 바뀜 = false;
  if (s.state === 'running') {
    if (s.pid && s.pid !== process.pid && 살아있나(s.pid)) return { 한일: 'busy' };
    끊긴것마무리(s, now); 바뀜 = true;
  }
  if (!s.startedAt) { s.startedAt = iso(now); 바뀜 = true; }
  // 다시 켜기는 상태만 되돌리고 끝낸다 — 다음 타이머(2분 안)가 줄 사용자의 단위 안에서 돈다.
  if (옵션.다시켜기) {
    쉬기(s, now); s.stopReason = null; s.resumeAt = null; s.paused = null;
    for (const a of Object.values(s.quota.accounts || {})) if (객체인가(a)) { delete a.until; delete a.login; delete a.blockedAt; }
    if (줄 === 'docs') {
      s.agy.state = 'idle'; s.agy.stopReason = null; s.agy.resumeAt = null; s.agy.since = iso(now);
      for (const [이름, a] of Object.entries(s.agy.accounts)) {
        if (!객체인가(a)) { s.agy.accounts[이름] = {}; continue; }
        delete a.until; delete a.login; delete a.blockedAt; delete a.modelUnavailable; delete a.modelBlocked;
      }
    }
    s.judge.failedAt = null;
    delete s.judge.request;
    delete s.judge.holdUntil;
    알림(s, 'RESUMED', '사람이 줄을 다시 켰다', now);
    상태쓰기(뿌리, 줄, s);
    return { 한일: 'resumed' };
  }
  if (s.state === 'stopped' && s.stopReason === 'QUOTA' && s.resumeAt && Date.parse(s.resumeAt) <= now) { 쉬기(s, now); s.stopReason = null; s.resumeAt = null; 바뀜 = true; }
  if (s.state !== 'stopped' && (s.stopReason || s.resumeAt)) { s.stopReason = null; s.resumeAt = null; 바뀜 = true; }
  if (바뀜) 상태쓰기(뿌리, 줄, s);
  if (줄 === 'docs') return docs줄(ctx, s);
  if (줄 === 'gpt') return gpt줄(ctx, s);
  if (줄 === 'muse' && now >= 뮤즈만료) {
    if (s.state === 'stopped') {
      쉬기(s, now); s.stopReason = null; s.resumeAt = null;
      상태쓰기(뿌리, 줄, s);
    }
    return { 한일: 'none' };
  }
  if (줄 === 'muse') return muse줄(ctx, s);
  return grok줄(ctx, s);
}
