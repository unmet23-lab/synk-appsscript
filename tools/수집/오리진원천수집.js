#!/usr/bin/env node
'use strict';
/**
 * 오리진 원천 수집(2026-12-02). 유호님이 오리진을 총괄 · 수집 · 기획 · 구현으로 나누신 날의 수집 역할이다(docs/오리진/역할/수집.md,
 * 「수집은 수집을 잘하는 AI가, 고르는 것은 Claude가」). 부서 하나의 「모을 인정 지표」를 GPT SOL MAX와 카본에 같은 요청문으로 동시에 묻고,
 * 받은 줄을 저장소 밖에 쌓는다. 고르고 저장소(docs/오리진/수집함/)에 넣는 일은 기획 회차가 한다.
 * Windows 「SYNK 수집」(tools/수집/돌리기.js)이 목록.json의 「오리진원천-<부서>」 줄로 부른다. AI 세션 없이 돈다.
 *
 *   node tools/수집/오리진원천수집.js <LAB|SHIFT|PULSE|PATH> [--마른] [--다시] [--시간분 40]
 *     --마른    요청문과 부를 명령만 보이고 부르지 않는다(아무것도 쓰지 않는다).
 *     --다시    같은 날 이미 받았어도 다시 받는다. 앞 회차 파일은 <날짜>/이전-<시각>/으로 옮겨 둔다.
 *     --시간분  부서 하나의 전체 한도(기본 40). 부름마다 남은 시간을 한도로 준다. 넘긴 담당은 「시간 넘김」으로 적고 남은 답으로 끝낸다.
 *
 * 요청문 = docs/오리진/수집_지시문.md의 틀 + docs/오리진/본질.md의 그 부서 절(「모을 인정 지표」) + 오늘의 초점 + 다시 내지 말 출처.
 *   오늘의 초점: docs/오리진/수집함/요청.md 「## <부서>」 절에서 위에서부터 안 한 줄(- [ ]) 둘까지. 없으면 지표 갈래를 날짜로 돌려 하나.
 *   다시 내지 말 출처: docs/오리진/수집함/<부서>.jsonl과 지난 날짜의 <부서>_줄.jsonl에서 최근 200개(거르기는 전부로 한다).
 * 담당: SOL은 tools/codex계정.js exec(웹 검색 live), 카본은 tools/lib/제미나이구독호출.js. 모델 값은 tools/수집/모델.js에서 읽는다.
 *   카본이 빈 답이면 한 번만 다시 부른다(12-02 바퀴의 첫 부름이 비었다). 한쪽이 막혀도 남은 쪽 답으로 끝낸다.
 * 결과: <공용 작업본>/.tmp/수집/오리진/<날짜>/(SYNK_COLLECT_DIR가 있으면 그 아래 오리진/)
 *   <부서>_요청문.txt · <부서>_sol.txt · <부서>_sol.log · <부서>_carbon.json · <부서>_carbon.log · <부서>_줄.jsonl
 *   줄은 수집함과 같은 칸(날짜 · 부서 · 수집 · 제목 · 출처 · 대상 · 칭찬 · 불만 · 지표 · 시험)이다. 출처가 http(s) 주소가 아닌 줄,
 *   이미 모은 출처, 이번 회차 안에서 주소가 겹친 줄은 뺀다. 저장소에 커밋되는 자리에는 아무것도 쓰지 않는다.
 * 끝줄 JSON과 종료 코드는 돌리기.js 계약이다: 0 받음 · 1 실패 또는 꼴 아님(결과 「꼴 아님」) · 3 못 부름(막힘 한도 · 로그인 · 설치) · 2 오류.
 * 시험: node --test tests/오리진원천수집.test.js
 */
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn, spawnSync } = require('node:child_process');
const { 뿌리, 서울날짜, 공용임시 } = require('./원천공통.js');
const 수집모델 = require('./모델.js');

const 부서들 = Object.freeze(['LAB', 'SHIFT', 'PULSE', 'PATH']);
const 칸 = Object.freeze(['제목', '출처', '대상', '칭찬', '불만', '지표', '시험']);
const 별칭 = Object.freeze({
  제목: ['제목', 'title', 'name', '이름'],
  출처: ['출처', 'source', 'url', 'link', '링크', '주소'],
  대상: ['대상', 'target', 'audience', '고객'],
  칭찬: ['칭찬', 'praise', 'pros', 'positive'],
  불만: ['불만', 'complaint', 'complaints', 'cons', 'negative'],
  지표: ['지표', 'metric', 'metrics', 'evidence', '숫자'],
  시험: ['시험', 'test', 'experiment'],
});
const 다시내지말최대 = 200;
const 막힘상태 = ['한도', '로그인', '설치'];
const 한도말 = /usage limit|usage_limit|rate limit|quota|resource_exhausted|\b429\b|한도|credit balance/i;
const 로그인말 = /not logged in|login required|please (re-?)?log ?in|unauthori[sz]ed|\b401\b|auth(entication)? (timed out|failed|required)|refresh token|token (has )?expired|로그인/i;
const 문서 = Object.freeze({
  틀: ['docs', '오리진', '수집_지시문.md'],
  본질: ['docs', '오리진', '본질.md'],
  요청: ['docs', '오리진', '수집함', '요청.md'],
  수집함: ['docs', '오리진', '수집함'],
});

/* ── 작은 도구 ─────────────────────────────────────────────── */

const 읽기 = (파일) => { try { return fs.readFileSync(파일, 'utf8'); } catch { return ''; } };
const 줄로 = (글) => String(글 || '').replace(/^﻿/, '').replace(/\r\n?/g, '\n');
function 글로(v, n = 500) {
  if (v == null) return '';
  if (Array.isArray(v)) v = v.map((x) => (x && typeof x === 'object' ? JSON.stringify(x) : String(x))).join(', ');
  else if (typeof v === 'object') v = JSON.stringify(v);
  return String(v).replace(/\s+/g, ' ').trim().slice(0, n);
}
function 줄수(파일) { return 줄로(읽기(파일)).split('\n').filter((l) => l.trim()).length; }
const 기본저장뿌리 = () => path.join(process.env.SYNK_COLLECT_DIR || 공용임시('수집'), '오리진');

/** 카본 모델 값(모델.js의 'gemini-4-carbon-high')을 제미나이구독호출.js의 --model · --thinking으로 가른다. */
function 카본모델() {
  const m = String(수집모델.카본.모델).match(/^(.+)-(low|medium|high|xhigh)$/);
  return m ? { 모델: m[1], 수준: m[2] } : { 모델: String(수집모델.카본.모델), 수준: 'high' };
}
/** 줄의 「수집」 칸 — 수집함/LAB.jsonl과 같은 꼴(「gpt-6.2-sol max」 · 「gemini-4-carbon high」). */
function 수집이름(담당) {
  if (담당 === 'SOL') return `${수집모델.SOL.모델} ${수집모델.SOL.추론}`;
  const c = 카본모델();
  return `${c.모델} ${c.수준}`;
}

/* ── 주소 ──────────────────────────────────────────────────── */

/** 값에서 첫 http(s) 주소를 꺼낸다. 마크다운 링크 · 꺾쇠 · 끝 문장부호를 떼고, 짝 없는 닫는 괄호를 뗀다. 없으면 ''. */
function 주소꺼내기(v) {
  if (Array.isArray(v)) { for (const x of v) { const u = 주소꺼내기(x); if (u) return u; } return ''; }
  if (v && typeof v === 'object') return 주소꺼내기(v.url || v.주소 || v.href || '');
  const m = String(v ?? '').match(/https?:\/\/[^\s"'<>\]」』）]+/i);
  if (!m) return '';
  let u = m[0].replace(/[.,;:!?。、]+$/, '');
  while (u.endsWith(')') && (u.match(/\)/g) || []).length > (u.match(/\(/g) || []).length) u = u.slice(0, -1);
  try { new URL(u); } catch { return ''; }
  return u;
}

/** www · m 은 어디서나, old · new 는 레딧에서만 뗀다(old.example.com은 다른 호스트다). */
const 호스트정리 = (h) => String(h || '').toLowerCase().replace(/^(www|m|mobile)\./, '').replace(/^(old|new)\.(reddit\.com)$/, '$2');

/** 같은 글을 가리키는 주소를 한 열쇠로 — 호스트 소문자 · www/m 떼기 · 끝 / 떼기 · 추적 매개변수 떼기 · 레딧 글은 글 번호까지. */
function 주소열쇠(u) {
  let x;
  try { x = new URL(String(u || '').trim()); } catch { return ''; }
  if (!/^https?:$/.test(x.protocol)) return '';
  let 호스트 = 호스트정리(x.hostname);
  let 길 = x.pathname.replace(/\/+$/, '');
  const 묻기 = [...x.searchParams].filter(([k]) => !/^(utm_.*|fbclid|gclid|igsh|igshid|si|ref|ref_src|feature|source)$/i.test(k));
  if (호스트 === 'youtu.be' && 길) { 묻기.push(['v', 길.slice(1)]); 호스트 = 'youtube.com'; 길 = '/watch'; }
  const 레딧 = 호스트.endsWith('reddit.com') && 길.match(/^(\/r\/[^/]+\/comments\/[^/]+)/i);
  if (레딧) 길 = 레딧[1].toLowerCase();
  묻기.sort(([a], [b]) => a.localeCompare(b));
  return 호스트 + 길 + (묻기.length ? `?${new URLSearchParams(묻기).toString()}` : '');
}

/** 출처가 글 · 게시물 하나를 가리키는가(장터 첫 쪽 · 회사 리뷰 모음 · 채널 · 태그 · 첫 쪽이 아닌가). 총괄이 보는 「게시물 단위 비율」의 잣대. */
function 게시물단위(u) {
  let x;
  try { x = new URL(u); } catch { return false; }
  const 호스트 = 호스트정리(x.hostname);
  const 조각 = x.pathname.split('/').filter(Boolean);
  const 끝 = (s) => 호스트 === s || 호스트.endsWith(`.${s}`);
  if (!조각.length) return false;
  if (끝('play.google.com') || 끝('apps.apple.com') || (끝('microsoft.com') && 조각.includes('store'))) return false;
  if (끝('trustpilot.com')) return 조각[0] === 'reviews';
  if (끝('reddit.com')) return 조각.includes('comments');
  if (호스트 === 'youtu.be') return true;
  if (끝('youtube.com')) return (조각[0] === 'watch' && x.searchParams.has('v')) || (['shorts', 'live'].includes(조각[0]) && !!조각[1]);
  if (끝('tiktok.com')) return 조각.includes('video') || 조각.includes('photo');
  if (끝('instagram.com')) return ['p', 'reel', 'reels', 'tv'].includes(조각[0]);
  if (호스트 === 'x.com' || 끝('twitter.com')) return 조각.includes('status');
  if (끝('facebook.com')) return /\/(posts|videos|permalink|story|reel)/.test(x.pathname);
  if (끝('linkedin.com')) return /\/(posts|pulse|feed\/update)\//.test(`${x.pathname}/`);
  if (끝('g2.com') || 끝('capterra.com') || 끝('clutch.co') || 끝('sitejabber.com')) return false;
  if (/^(tag|tags|hashtag|search|explore|category|categories|topic|topics)$/i.test(조각[0])) return false;
  return true;
}

/* ── 요청문 ────────────────────────────────────────────────── */

/** 수집 지시문 문서에서 첫 코드 울타리 안의 틀을 꺼낸다. */
function 틀읽기(문서글) {
  const m = 줄로(문서글).match(/```[^\n]*\n([\s\S]*?)\n```/);
  if (!m) throw new Error('수집 지시문에 틀(코드 울타리)이 없다');
  return m[1];
}

const 절머리 = (부서) => new RegExp(`^##\\s+${부서}(?![A-Za-z])`);

/** 본질 문서에서 「## <부서>」 절의 본문. */
function 부서절(본질글, 부서) {
  const 줄들 = 줄로(본질글).split('\n');
  const i = 줄들.findIndex((l) => 절머리(부서).test(l));
  if (i < 0) throw new Error(`본질에 「## ${부서}」 절이 없다`);
  let j = i + 1;
  while (j < 줄들.length && !/^##\s/.test(줄들[j])) j += 1;
  return 줄들.slice(i + 1, j).join('\n').trim();
}

/** 「모을 인정 지표」를 쉼표로 가른다. 괄호 · 낫표 안의 쉼표는 가르지 않는다. */
function 갈래나누기(지표) {
  const 결과 = [];
  let 깊이 = 0, 조각 = '';
  for (const ch of String(지표 || '').replace(/[.。]\s*$/, '')) {
    if ('(「『[（'.includes(ch)) 깊이 += 1;
    else if (')」』]）'.includes(ch)) 깊이 = Math.max(0, 깊이 - 1);
    if (ch === ',' && 깊이 === 0) { 결과.push(조각.trim()); 조각 = ''; continue; }
    조각 += ch;
  }
  결과.push(조각.trim());
  return 결과.filter(Boolean);
}

/** 부서 절 → { 한줄(굵은 본질 문장), 배경(지표 밖의 점들), 지표, 갈래 } */
function 절풀기(절) {
  const 한줄 = (절.match(/\*\*([\s\S]+?)\*\*/) || [])[1]?.replace(/\s+/g, ' ').trim() || '';
  const 점들 = 절.split('\n').filter((l) => /^-\s+/.test(l)).map((l) => l.replace(/^-\s+/, '').trim());
  const 지표점 = 점들.find((l) => /^모을 인정 지표\s*[:：]/.test(l));
  if (!지표점) throw new Error('본질의 그 부서 절에 「모을 인정 지표」 줄이 없다');
  const 지표 = 지표점.replace(/^모을 인정 지표\s*[:：]\s*/, '').trim();
  return { 한줄, 배경: 점들.filter((l) => l !== 지표점).join(' '), 지표, 갈래: 갈래나누기(지표) };
}

/** 요청.md 「## <부서>」 절에서 위에서부터 안 한 줄(- [ ]) 둘까지. 파일 · 절 · 줄이 없으면 []. */
function 요청초점(요청글, 부서) {
  const 줄들 = 줄로(요청글).split('\n');
  const i = 줄들.findIndex((l) => 절머리(부서).test(l));
  if (i < 0) return [];
  const 결과 = [];
  for (let j = i + 1; j < 줄들.length && !/^##\s/.test(줄들[j]) && 결과.length < 2; j += 1) {
    const m = 줄들[j].match(/^\s*[-*]\s+\[ \]\s+(.+?)\s*$/);
    if (m) 결과.push(m[1]);
  }
  return 결과;
}

/** 오늘의 초점 — 요청이 있으면 그 줄들, 없으면 지표 갈래를 날짜로 돌려 하나. */
function 오늘초점({ 요청글, 부서, 갈래, 날짜 }) {
  const 요청 = 요청초점(요청글, 부서);
  if (요청.length) return { 초점: 요청, 어디서: '요청' };
  const n = Math.floor(Date.parse(`${날짜}T00:00:00Z`) / 864e5);
  return { 초점: [갈래[((n % 갈래.length) + 갈래.length) % 갈래.length]], 어디서: '지표 돌림' };
}

/** 틀의 꺾쇠 자리를 그 부서로 채우고, 출력 형식 앞에 초점과 다시 내지 말 출처를 넣는다. */
function 요청문짓기({ 틀, 풀린, 초점, 다시내지말 = [] }) {
  const 줄들 = 줄로(틀).split('\n').map((l) => {
    if (/^주제\s*:/.test(l)) return `주제: ${풀린.한줄}`;
    if (/^배경\s*:/.test(l)) return `배경: ${풀린.배경} 우리가 일주일 안에 만들 수 있는 것은 숏폼 · 웹 화면 · 퀴즈 같은 작은 시험이다.`;
    if (/^1\.\s*</.test(l)) return `1. 이 부서의 「모을 인정 지표」 갈래마다 실제 사례와 칭찬 · 불만(서비스 · 작품 · 계정 이름을 열 개쯤 구체적으로): ${풀린.갈래.join(' / ')}`;
    const m = l.match(/^(\d+\.\s*)<(.+)>\s*$/);
    return m ? `${m[1]}${m[2]}` : l;
  });
  const 덧 = ['오늘의 초점(줄의 절반 이상을 여기서 모은다):', ...초점.map((x) => `- ${x}`), ''];
  if (다시내지말.length) 덧.push(`이 출처는 다시 내지 말 것(이미 모은 주소 ${다시내지말.length}개. 같은 주소는 받아도 버린다):`, ...다시내지말.map((u) => `- ${u}`), '');
  const k = 줄들.findIndex((l) => /^출력 형식/.test(l));
  const 합 = k < 0 ? [...줄들, '', ...덧] : [...줄들.slice(0, k), ...덧, ...줄들.slice(k)];
  return `${합.join('\n').trim()}\n`;
}

/** 이미 모은 출처 — 수집함/<부서>.jsonl과 오늘 전 날짜의 <부서>_줄.jsonl. → { 열쇠들(전부), 최근(주소 200개, 새것부터) } */
function 모은출처({ 문서뿌리, 저장뿌리, 부서, 날짜 }) {
  const 항목 = [];
  const 읽어넣기 = (파일, 기본날짜) => {
    for (const l of 줄로(읽기(파일)).split('\n')) {
      if (!l.trim()) continue;
      let o;
      try { o = JSON.parse(l); } catch { continue; }
      const u = 주소꺼내기(o?.출처);
      if (u) 항목.push({ u, 날짜: /^\d{4}-\d{2}-\d{2}$/.test(o.날짜 || '') ? o.날짜 : 기본날짜, 순: 항목.length });
    }
  };
  읽어넣기(path.join(문서뿌리, ...문서.수집함, `${부서}.jsonl`), '0000-00-00');
  let 날들 = [];
  try { 날들 = fs.readdirSync(저장뿌리).filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d) && d < 날짜).sort(); } catch { /* 첫 회차 */ }
  for (const d of 날들) 읽어넣기(path.join(저장뿌리, d, `${부서}_줄.jsonl`), d);
  항목.sort((a, b) => b.날짜.localeCompare(a.날짜) || b.순 - a.순);
  const 열쇠들 = new Set();
  const 최근 = [];
  for (const x of 항목) {
    const k = 주소열쇠(x.u);
    if (!k || 열쇠들.has(k)) continue;
    열쇠들.add(k);
    if (최근.length < 다시내지말최대) 최근.push(x.u);
  }
  return { 열쇠들, 최근 };
}

/* ── 답에서 줄 건지기 ──────────────────────────────────────── */

/** 카본(제미나이구독호출.js)의 답은 JSON 한 덩어리의 text 칸 안에 있다. 그 꼴이면 text를, 아니면 받은 글 그대로. */
function 본문꺼내기(답) {
  const 원 = String(답 ?? '');
  const t = 원.trim();
  if (!t.startsWith('{')) return 원;
  try {
    const j = JSON.parse(t);
    if (j && typeof j === 'object' && !Array.isArray(j) && !('출처' in j)) {
      if (typeof j.text === 'string') return j.text;
      if (typeof j.response === 'string') return j.response;
    }
  } catch { /* 줄 단위로 읽는다 */ }
  return 원;
}

function 풀기(s) {
  for (const 후보 of [s, `[${s}]`]) {
    try {
      const j = JSON.parse(후보);
      const 객 = (Array.isArray(j) ? j : [j]).filter((x) => x && typeof x === 'object' && !Array.isArray(x));
      if (객.length) return 객;
    } catch { /* 다음 후보 */ }
  }
  return null;
}

/** 따옴표 밖 중괄호가 닫혔는가. */
function 균형(s) {
  let 깊이 = 0, 열림 = false, 안 = false, 탈출 = false;
  for (const ch of s) {
    if (안) { if (탈출) 탈출 = false; else if (ch === '\\') 탈출 = true; else if (ch === '"') 안 = false; continue; }
    if (ch === '"') 안 = true;
    else if (ch === '{') { 깊이 += 1; 열림 = true; } else if (ch === '}') 깊이 -= 1;
  }
  return 열림 && 깊이 <= 0;
}

/** 글 · 코드 울타리 · 배열 · 여러 줄 객체가 섞인 답에서 JSON 객체를 줄 단위로 최대한 건진다. 깨진 줄은 그 줄만 버린다. */
function 객체들(글) {
  const t = 줄로(글);
  const 통글 = t.trim().replace(/^```[^\n]*\n?/, '').replace(/\n?```\s*$/, '').trim();
  if (통글.startsWith('[') || 통글.startsWith('{')) {
    try {
      const j = JSON.parse(통글);
      if (Array.isArray(j)) return j.filter((x) => x && typeof x === 'object' && !Array.isArray(x));
      const 배열칸 = j && typeof j === 'object' ? Object.values(j).find((v) => Array.isArray(v) && v.some((x) => x && typeof x === 'object')) : null;
      if (배열칸 && !('출처' in j)) return 배열칸.filter((x) => x && typeof x === 'object' && !Array.isArray(x));
    } catch { /* 줄 단위로 */ }
  }
  const 줄들 = t.split('\n');
  const 결과 = [];
  for (let i = 0; i < 줄들.length; i += 1) {
    const l = 줄들[i];
    const s = l.indexOf('{');
    if (s < 0) continue;
    const e = l.lastIndexOf('}');
    if (e > s) {
      const o = 풀기(l.slice(s, e + 1));
      if (o) { 결과.push(...o); continue; }
      if (균형(l.slice(s))) continue; // 한 줄 안에서 닫혔는데 깨진 줄 — 그 줄만 버린다
    }
    let 묶음 = l.slice(s);
    for (let j = i + 1; j < Math.min(줄들.length, i + 80); j += 1) {
      묶음 += `\n${줄들[j]}`;
      if (균형(묶음)) {
        const o = 풀기(묶음.slice(0, 묶음.lastIndexOf('}') + 1));
        if (o) { 결과.push(...o); i = j; }
        break;
      }
    }
  }
  return 결과;
}

function 값찾기(o, 이름들) {
  for (const k of Object.keys(o)) if (이름들.includes(k) || 이름들.includes(k.toLowerCase())) return o[k];
  return undefined;
}

/** 객체 하나를 수집함과 같은 칸으로. */
function 줄맞추기(o, { 날짜, 부서, 수집 }) {
  const 줄 = { 날짜, 부서, 수집 };
  for (const k of 칸) 줄[k] = k === '출처' ? 주소꺼내기(값찾기(o, 별칭[k])) : 글로(값찾기(o, 별칭[k]));
  return 줄;
}

/** 출처가 주소가 아닌 줄 · 이미 모은 출처 · 이번 회차 안에서 겹친 주소를 뺀다. 앞에 온 줄(SOL)을 남긴다. */
function 거르기(후보들, 모은열쇠 = new Set()) {
  const 본 = new Set();
  const 남은 = [];
  const 뺌 = { 출처없음: 0, 이미모음: 0, 겹침: 0 };
  for (const 줄 of 후보들) {
    const k = 줄.출처 ? 주소열쇠(줄.출처) : '';
    if (!k) { 뺌.출처없음 += 1; continue; }
    if (모은열쇠.has(k)) { 뺌.이미모음 += 1; continue; }
    if (본.has(k)) { 뺌.겹침 += 1; continue; }
    본.add(k);
    남은.push(줄);
  }
  return { 남은, 뺌 };
}

/* ── 담당 부르기 ───────────────────────────────────────────── */

/** 자식 프로세스 하나 — 시간을 넘기면 묶음째 끈다. → { code, out, err, 초, 넘김 } */
function 돌리기(파일, 인자들, { 입력 = '', cwd, env, 시간ms }) {
  const 시작 = Date.now();
  return new Promise((resolve) => {
    let c;
    try { c = spawn(파일, 인자들, { cwd, env, windowsHide: true }); } catch (e) { resolve({ code: 127, out: '', err: e.message, 초: 0, 넘김: false }); return; }
    let out = '', err = '', 끝남 = false, 넘김 = false;
    c.stdout.on('data', (d) => { out = (out + d).slice(-400_000); });
    c.stderr.on('data', (d) => { err = (err + d).slice(-64_000); });
    const 타이머 = setTimeout(() => {
      넘김 = true;
      if (process.platform === 'win32') spawnSync('taskkill', ['/pid', String(c.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' });
      else c.kill('SIGKILL');
    }, Math.max(1_000, 시간ms));
    const 끝 = (code) => { if (끝남) return; 끝남 = true; clearTimeout(타이머); resolve({ code, out, err, 초: Math.round((Date.now() - 시작) / 1000), 넘김 }); };
    c.on('error', (e) => { err += `\n${e.message}`; 끝(127); });
    c.on('close', (code) => 끝(code ?? 1));
    c.stdin.on('error', () => { /* 읽기 전에 끝난 자식 — 끝 코드로 알린다 */ });
    c.stdin.end(입력, 'utf8');
  });
}

function 깨끗한환경() {
  const env = { ...process.env };
  for (const k of ['OPENAI_API_KEY', 'ANTHROPIC_API_KEY', 'GEMINI_API_KEY', 'GOOGLE_API_KEY', 'GOOGLE_APPLICATION_CREDENTIALS', 'CLAUDECODE', 'CLAUDE_CODE_ENTRYPOINT']) delete env[k];
  return env;
}

/** SOL 부르는 인자 — 오픈소스조사 · 공모 찾기와 같은 통로(Codex 구독, 읽기 전용, 웹 검색 live). */
function SOL인자(방, 답파일) {
  return [path.join(뿌리, 'tools', 'codex계정.js'), 'exec', '--skip-git-repo-check', '-C', 방, '-s', 'read-only',
    '-m', 수집모델.SOL.모델, '-c', `model_reasoning_effort="${수집모델.SOL.추론}"`, '-c', 'web_search="live"', '-o', 답파일, '-'];
}
/** 카본 부르는 인자 — 12-02 바퀴가 쓴 통로(agy 구독). 제한ms는 agy의 print 한도다. */
function 카본인자(출력, 제한ms) {
  const c = 카본모델();
  return [path.join(뿌리, 'tools', 'lib', '제미나이구독호출.js'), '--model', c.모델, '--thinking', c.수준, '-o', 출력, '--timeout', String(Math.round(제한ms))];
}

/** 빈 답 · 실패한 부름의 까닭을 가른다. */
function 판정(r, 답, 담당) {
  if (String(답 || '').trim()) return { 상태: '받음' };
  if (r.넘김) return { 상태: '시간 넘김', 까닭: '시간 넘김' };
  const 말 = `${r.err || ''}\n${String(r.out || '').slice(-2000)}`;
  const 까닭 = 글로(말.split('\n').map((l) => l.trim()).filter(Boolean).pop() || `종료 ${r.code}`, 200);
  if (r.code === 127 || /ENOENT|is not recognized/.test(말)) return { 상태: '설치', 까닭 };
  if (담당 === 'SOL' && r.code === 3) {
    // codex계정.js 종료 3 — 계정 줄마다 메일(가린 것)이 붙어 있어 까닭에는 가장 빠른 풀림 시각만 옮긴다
    const 풀림 = [...말.matchAll(/(\d{2}-\d{2} \d{2}:\d{2})에 풀림/g)].map((m) => m[1]).sort()[0];
    if (풀림 || !/로그인 필요/.test(말)) return { 상태: '한도', 까닭: `Codex 굽기 계정이 모두 한도${풀림 ? `(가장 빠른 풀림 ${풀림})` : ''}` };
    return { 상태: '로그인', 까닭: 'Codex 굽기 계정이 모두 로그인 필요' };
  }
  if (로그인말.test(말)) return { 상태: '로그인', 까닭 };
  if (한도말.test(말)) return { 상태: '한도', 까닭 };
  if (/빈 답/.test(말)) return { 상태: '빈 답', 까닭 };
  if (/시간 제한|timed? ?out/i.test(말)) return { 상태: '시간 넘김', 까닭 };
  return { 상태: '실패', 까닭 };
}

const 로그글 = (r) => `종료 ${r.code}${r.넘김 ? ' · 시간 넘김' : ''} · ${r.초}초\n--- stderr ---\n${String(r.err || '').slice(-32_000)}\n--- stdout ---\n${String(r.out || '').slice(-64_000)}\n`;
function 방지우기(방) { try { fs.rmSync(방, { recursive: true, force: true, maxRetries: 4, retryDelay: 250 }); } catch { /* 임시 폴더는 남겨도 된다 */ } }

/** 기본 SOL — Codex에는 정션을 거치지 않은 실제 경로를 준다(현장 노트 AI_CLI 「먼저 볼 것」). */
async function SOL기본(요청문, { 시간ms }) {
  const 방 = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'synk-origin-sol-')));
  const 답파일 = path.join(방, '답.txt');
  try {
    const r = await 돌리기(process.execPath, SOL인자(방, 답파일), { 입력: 요청문, cwd: 방, env: 깨끗한환경(), 시간ms });
    const 답 = 읽기(답파일);
    return { ...판정(r, 답, 'SOL'), 답, 로그: 로그글(r), 초: r.초 };
  } finally { 방지우기(방); }
}

/** 기본 카본 — 제미나이구독호출.js가 쓴 JSON(text 칸)을 그대로 돌려준다. agy 한도는 남은 시간보다 1분 짧게. */
async function 카본기본(요청문, { 시간ms }) {
  const 방 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-origin-carbon-'));
  const 출력 = path.join(방, '답.json');
  try {
    const r = await 돌리기(process.execPath, 카본인자(출력, Math.max(60_000, 시간ms - 60_000)), { 입력: 요청문, cwd: 방, env: process.env, 시간ms });
    const 답 = 읽기(출력);
    return { ...판정(r, 본문꺼내기(답), '카본'), 답, 로그: 로그글(r), 초: r.초 };
  } finally { 방지우기(방); }
}

/** 한 담당을 부른다. 빈 답이면 다시횟수만큼 더 부른다(남은 시간이 3분 넘을 때만). → 시도 목록 */
async function 담당돌리기(부르기, 요청문, { 마감, 다시횟수 = 0 }) {
  const 시도 = [];
  for (let n = 0; n <= 다시횟수; n += 1) {
    const 남은 = 마감 - Date.now();
    if (n > 0 && 남은 < 3 * 60e3) break;
    const 시작 = Date.now();
    let r;
    try { r = await 부르기(요청문, { 시간ms: Math.max(30_000, 남은) }); } catch (e) { r = { 상태: '실패', 까닭: 글로(e?.message || e, 200) }; }
    r = r || { 상태: '실패', 까닭: '답 없음' };
    const 본문 = r.상태 === '받음' ? 본문꺼내기(r.답) : '';
    const 상태 = r.상태 === '받음' && !본문.trim() ? '빈 답' : (r.상태 || '실패');
    시도.push({ ...r, 상태, 본문, 초: r.초 ?? Math.round((Date.now() - 시작) / 1000) });
    if (상태 !== '빈 답') break;
  }
  return 시도;
}

/* ── 실행 ──────────────────────────────────────────────────── */

function 인자(argv) {
  const o = { 부서: '', 마른: false, 다시: false, 시간분: 40 };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === '--마른') o.마른 = true;
    else if (a === '--다시') o.다시 = true;
    else if (a === '--시간분') o.시간분 = Number(argv[++i]);
    else if (!a.startsWith('--') && !o.부서) o.부서 = a.toUpperCase();
    else throw new Error(`모르는 인자: ${a}`);
  }
  if (!부서들.includes(o.부서)) throw new Error(`부서는 ${부서들.join(' · ')} 가운데 하나다`);
  if (!(o.시간분 >= 5 && o.시간분 <= 180)) throw new Error('--시간분은 5에서 180 사이다');
  return o;
}

/** 요청문 짓기에 필요한 것을 문서에서 읽는다. */
function 요청준비({ 부서, 날짜, 문서뿌리, 저장뿌리 }) {
  const 틀 = 틀읽기(fs.readFileSync(path.join(문서뿌리, ...문서.틀), 'utf8'));
  const 풀린 = 절풀기(부서절(fs.readFileSync(path.join(문서뿌리, ...문서.본질), 'utf8'), 부서));
  const { 초점, 어디서 } = 오늘초점({ 요청글: 읽기(path.join(문서뿌리, ...문서.요청)), 부서, 갈래: 풀린.갈래, 날짜 });
  const 모은 = 모은출처({ 문서뿌리, 저장뿌리, 부서, 날짜 });
  return { 요청문: 요청문짓기({ 틀, 풀린, 초점, 다시내지말: 모은.최근 }), 초점, 어디서, 모은 };
}

/** --다시: 앞 회차의 그 부서 파일을 <날짜>/이전-<시각>/으로 옮긴다(지우지 않는다). */
function 앞회차옮기기(날폴더, 부서, 지금 = Date.now()) {
  let 이름들 = [];
  try { 이름들 = fs.readdirSync(날폴더).filter((f) => f.startsWith(`${부서}_`) && fs.statSync(path.join(날폴더, f)).isFile()); } catch { return null; }
  if (!이름들.length) return null;
  const 이전 = path.join(날폴더, `이전-${new Date(지금 + 9 * 3600e3).toISOString().slice(11, 19).replace(/:/g, '')}`);
  fs.mkdirSync(이전, { recursive: true });
  for (const f of 이름들) fs.renameSync(path.join(날폴더, f), path.join(이전, f));
  return 이전;
}

const 시도로그 = (담당, 시도) => 시도.map((s, i) => `=== ${담당} 부름 ${i + 1}: ${s.상태}${s.까닭 ? ` — ${s.까닭}` : ''} · ${s.초 ?? '?'}초\n${s.로그 || ''}`).join('\n') || `=== ${담당}: 부르지 않음\n`;

async function main(argv, 옵션 = {}) {
  const 시작 = Date.now();
  const 찍기 = 옵션.찍기 || ((s) => console.log(s));
  const o = 인자(argv);
  const 지금 = 옵션.지금 ?? Date.now();
  const 날짜 = 서울날짜(지금);
  const 문서뿌리 = 옵션.문서뿌리 || 뿌리;
  const 저장뿌리 = 옵션.저장뿌리 || 기본저장뿌리();
  const 날폴더 = path.join(저장뿌리, 날짜);
  const 파일 = (끝) => path.join(날폴더, `${o.부서}_${끝}`);
  const 있는줄 = 줄수(파일('줄.jsonl'));
  const 머리 = { 때: new Date().toISOString(), 종류: '오리진원천', 부서: o.부서, 날짜 };

  if (!o.다시 && 있는줄 > 0 && !o.마른) {
    찍기(JSON.stringify({ ...머리, 결과: '받음', 건너뜀: true, 줄: 있는줄, 폴더: 날폴더, 한줄: `${o.부서} 오늘 이미 받음(줄 ${있는줄}) — 건너뜀`, 초: 0 }));
    return 0;
  }

  const 준비 = 요청준비({ 부서: o.부서, 날짜, 문서뿌리, 저장뿌리 });

  if (o.마른) {
    const 상대 = (args) => args.map((a) => (path.isAbsolute(a) && a.startsWith(뿌리) ? path.relative(뿌리, a).replace(/\\/g, '/') : a)).join(' ');
    찍기(준비.요청문);
    찍기('---');
    찍기(`SOL: node ${상대(SOL인자('<임시 폴더>', '<임시 폴더>/답.txt'))}   (요청문은 표준입력)`);
    찍기(`카본: node ${상대(카본인자('<임시 폴더>/답.json', o.시간분 * 60e3 - 120_000))}   (요청문은 표준입력, 빈 답이면 한 번 더)`);
    찍기(`저장: ${날폴더}${!o.다시 && 있는줄 > 0 ? `   (오늘 이미 받음 — 줄 ${있는줄}, --다시 없이 돌리면 건너뛴다)` : ''}`);
    찍기(JSON.stringify({
      ...머리, 결과: '받음', 마른: true, 건너뛸것: !o.다시 && 있는줄 > 0, 초점: 준비.초점, 초점출처: 준비.어디서,
      다시내지말: 준비.모은.최근.length, 이미모은: 준비.모은.열쇠들.size, 요청문글자: 준비.요청문.length, 폴더: 날폴더,
      한줄: `${o.부서} 마른 — 초점 ${준비.초점.length}(${준비.어디서}) · 다시 내지 말 출처 ${준비.모은.최근.length}`, 초: 0,
    }));
    return 0;
  }

  fs.mkdirSync(날폴더, { recursive: true });
  const 옮긴곳 = o.다시 ? 앞회차옮기기(날폴더, o.부서, 지금) : null;
  fs.writeFileSync(파일('요청문.txt'), 준비.요청문, 'utf8');

  const 마감 = 시작 + o.시간분 * 60e3 - 60e3;
  const 부르기 = { SOL: 옵션.부르기?.SOL || SOL기본, 카본: 옵션.부르기?.카본 || 카본기본 };
  const [솔시도, 카본시도] = await Promise.all([
    담당돌리기(부르기.SOL, 준비.요청문, { 마감, 다시횟수: 0 }),
    담당돌리기(부르기.카본, 준비.요청문, { 마감, 다시횟수: 1 }),
  ]);

  const 끝답 = (시도) => [...시도].reverse().find((s) => String(s.답 || '').trim())?.답 || '';
  if (끝답(솔시도)) fs.writeFileSync(파일('sol.txt'), 끝답(솔시도), 'utf8');
  fs.writeFileSync(파일('sol.log'), 시도로그('SOL', 솔시도), 'utf8');
  if (끝답(카본시도)) fs.writeFileSync(파일('carbon.json'), 끝답(카본시도), 'utf8');
  fs.writeFileSync(파일('carbon.log'), 시도로그('카본', 카본시도), 'utf8');

  const 담당 = {};
  const 후보 = [];
  for (const [이름, 시도] of [['SOL', 솔시도], ['카본', 카본시도]]) {
    const 끝 = 시도[시도.length - 1] || { 상태: '실패', 까닭: '부르지 않음' };
    const 객 = 끝.상태 === '받음' ? 객체들(끝.본문) : [];
    후보.push(...객.map((x) => 줄맞추기(x, { 날짜, 부서: o.부서, 수집: 수집이름(이름) })));
    const 상태 = 끝.상태 === '받음' && !객.length ? '꼴 아님' : 끝.상태;
    담당[이름] = { 상태, 건진: 객.length, 부름: 시도.length, 초: 시도.reduce((a, s) => a + (Number(s.초) || 0), 0), ...(상태 !== '받음' && 끝.까닭 ? { 까닭: 글로(끝.까닭, 160) } : {}) };
  }
  const { 남은, 뺌 } = 거르기(후보, 준비.모은.열쇠들);
  const 셈 = { SOL: 남은.filter((x) => x.수집 === 수집이름('SOL')).length, 카본: 남은.filter((x) => x.수집 === 수집이름('카본')).length };
  const 뺀수 = 뺌.출처없음 + 뺌.이미모음 + 뺌.겹침;
  const 게시물 = 남은.filter((x) => 게시물단위(x.출처)).length;
  const 막힌담당 = Object.entries(담당).filter(([, v]) => v.상태 !== '받음').map(([k, v]) => ({ 담당: k, 상태: v.상태, ...(v.까닭 ? { 까닭: v.까닭 } : {}) }));
  const 상태들 = Object.values(담당).map((v) => v.상태);

  let 결과 = '받음', 종료코드 = 0, 막힘, 까닭;
  if (Object.values(담당).some((v) => v.건진 > 0)) { /* 받음 */ }
  else if (상태들.includes('꼴 아님')) { 결과 = '꼴 아님'; 종료코드 = 1; }
  else if (상태들.every((s) => 막힘상태.includes(s))) {
    결과 = '못 부름'; 종료코드 = 3;
    막힘 = 상태들.includes('로그인') ? '로그인' : 상태들.includes('설치') ? '설치' : '한도';
  } else { 결과 = '실패'; 종료코드 = 1; }
  if (결과 !== '받음') 까닭 = 막힌담당.map((x) => `${x.담당} ${x.상태}${x.까닭 ? `(${x.까닭})` : ''}`).join('; ').slice(0, 200);
  if (['받음', '꼴 아님'].includes(결과)) fs.writeFileSync(파일('줄.jsonl'), 남은.map((x) => JSON.stringify(x)).join('\n') + (남은.length ? '\n' : ''), 'utf8');

  const 초 = Math.round((Date.now() - 시작) / 1000);
  const 비율 = 남은.length ? Math.round((게시물 / 남은.length) * 100) : 0;
  찍기(JSON.stringify({
    ...머리, 결과, 줄: 남은.length, SOL: 셈.SOL, 카본: 셈.카본, 뺌: 뺀수, 뺀까닭: 뺌,
    게시물단위: 게시물, 게시물비율: 비율, 막힌담당, 담당, 초점: 준비.초점, 초점출처: 준비.어디서, 다시내지말: 준비.모은.최근.length,
    폴더: 날폴더, ...(옮긴곳 ? { 앞회차: 옮긴곳 } : {}), 초,
    한줄: `${o.부서} 줄 ${남은.length}(SOL ${셈.SOL} · 카본 ${셈.카본}) · 뺌 ${뺀수} · 게시물 주소 ${비율}% · 막힘 ${막힌담당.length ? 막힌담당.map((x) => `${x.담당} ${x.상태}`).join(', ') : '없음'} · ${초}초`,
    ...(막힘 ? { 막힘 } : {}), ...(까닭 ? { 까닭 } : {}),
  }));
  return 종료코드;
}

if (require.main === module) {
  main(process.argv.slice(2)).then(
    (c) => { process.exitCode = c; },
    (e) => { console.error(e.stack || e.message); console.log(JSON.stringify({ 결과: '오류', 까닭: 글로(e.message, 200) })); process.exitCode = 2; },
  );
}

module.exports = {
  부서들, 인자, main, 요청준비, 요청문짓기, 틀읽기, 부서절, 절풀기, 갈래나누기, 요청초점, 오늘초점, 모은출처,
  본문꺼내기, 객체들, 줄맞추기, 거르기, 주소꺼내기, 주소열쇠, 게시물단위, 판정, 담당돌리기, 앞회차옮기기,
  SOL인자, 카본인자, 카본모델, 수집이름, 기본저장뿌리,
};
