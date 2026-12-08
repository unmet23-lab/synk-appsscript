'use strict';
/**
 * 자기 개선(RSI) 무인 기계 관문 · 교차 검수 · 안전 올리기 · 안전 되돌리기(2026-12-01, 설계 관문 v2.1 2026-12-02).
 *
 * - 불변 구역(원칙, 보안, 공개, 배포, 검수, 키, 제품 코드, 기존 시험)은 어떤 경우에도 수정할 수 없다.
 * - 첫 판의 무인 반영은 허용 사유(기한 만료·물러난 말·사라진 길·동일 구역 40자 이상 중복 문단 제거)가 있는 doc-diet만 허용한다.
 * - 한 번 훑는 CommonMark·주석 파서 + 비활성 구획 불변 + 구역별 순서 보존 문단·줄 허용 목록으로 꼼수를 차단한다.
 * - 정적 관문 → 타사 교차 검수(GPT·카본) → 격리 시험 → 원격 재검증 · 빨리감기 올리기 순서를 강제한다.
 */
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const 알림관문 = require('./알림고침관문.js');
const 알림올리기 = require('./알림고침올리기.js');
const 낡은곳 = require('../낡은곳.js');

const 한도 = Object.freeze({ 파일: 3, 줄: 300 });
const 고정시험 = Object.freeze([
  'tests/낡은곳.test.js',
  'tests/크기상한.test.js',
  'tests/기록찾기.test.js',
  'tests/영상입구.test.js',
]);

const 불변정확경로 = new Set([
  'AGENTS.md',
  'CLAUDE.md',
  'GEMINI.md',
  'DESIGN.md',
  'docs/AI_운영원칙.md',
  'docs/AI_계정과_크레딧.md',
  'docs/문서_지도.md',
  'docs/마케팅/제작양식/만족사례_장부.md',
  'docs/현장노트/README.md',
  'Code.js',
  '엔진_synkbrief.js',
]);

const 불변접두사 = [
  'docs/_ops/',
  'docs/현장노트/지난기록/',
  'tools/hermes-synk/',
  'tools/lib/',
  'tools/크레딧작업/',
  '.github/',
  '.claude/',
  'desktop/',
  'experiences/',
  'packages/',
  'tests/',
];

const 불변도구식 = /^tools\/(?:공개|검수|배포|바로올리기|내커밋|운영사본|크레딧실행|시스템건강|낡은곳|흠장부|영상세션재기|관문대조|관련시험|지금상태)/;

/** 불변 보호 구역에 해당하는지 검사한다. */
function 불변인가(경로) {
  const rel = String(경로 || '').replace(/\\/g, '/').replace(/^\.\//, '');
  if (!rel) return true;
  if (불변정확경로.has(rel)) return true;
  if (불변접두사.some((p) => rel.startsWith(p))) return true;
  if (불변도구식.test(rel)) return true;
  return false;
}

const 허용경로식 = Object.freeze([
  /^docs\/마케팅\/기획장부\/제작절차\.md$/,
  /^docs\/현장노트\/(?!README\.md$)[^/]+\.md$/,
]);

const 종류표 = Object.freeze({
  'doc-diet': Object.freeze({
    이름: '지침·현장노트 군살 정리',
    허용경로식,
    허용판정: (rel) => {
      const p = String(rel || '').replace(/\\/g, '/');
      if (불변인가(p)) return false;
      return 허용경로식.some((re) => re.test(p));
    },
    시험: 고정시험,
    작업본꼴: 알림올리기.작업본꼴,
    사본폴더: Object.freeze(['docs/마케팅/기획장부', 'docs/마케팅/제작양식', 'docs/현장노트', 'docs/_ops', 'tools', 'tests', '.claude/skills']),
  }),
});

const 의무금지낱말 = /하지\s*않|않(?:는다|고|음|게|도록)|마라|말\s*것|말고|말아야|안\s*된다|못\s*한다|(?:^|[\s(])(?:안|못)\s+[가-힣]|금지|불가|반드시|필수|해야|항상|꼭|절대|먼저|없이|승인|여쭌다|여쭙|유호님|결정|관문|막는다|걸림|멈춘다|보존|유지한다|지킨다/;
const 현행유지낱말 = /이후(?:에는|부터|도)?|계속|앞으로|원래대로|그\s*뒤/;
const 비밀꼴 = [/sk-ant-[A-Za-z0-9_-]{10,}/, /\bsk-[A-Za-z0-9]{20,}/, /\bgh[pousr]_[A-Za-z0-9]{20,}/, /\bxox[abprs]-[A-Za-z0-9-]{10,}/, /\bAKIA[0-9A-Z]{16}\b/, /-----BEGIN [A-Z ]*PRIVATE KEY-----/];
const 메일꼴 = /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+/g;
const 예시메일 = /@example\.(?:invalid|com|org)$/i;
const 절대경로꼴 = /(?:(?<![A-Za-z])[A-Za-z]:(?:\\|\/(?!\/))[^\s"'<>|)\]]+|(?<!\\)\\\\[A-Za-z0-9._-]+\\[^\s"'<>|)\]]+|\/c\/Users\/|%LOCALAPPDATA%|AppData[\\/])/i;
const 제어글자 = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F\u202A-\u202E\u2066-\u2069]/;
const GPT한도생략문장 = 'GPT quota — 몫이 남은 Pro 계정이 없다(모두 주간이나 5시간 100%)';

function 의무현행포함(글) {
  const s = String(글 || '');
  return 의무금지낱말.test(s) || 현행유지낱말.test(s);
}

/** 활성 줄 원문 비교 키(들여쓰기·목록 표지·내부 공백은 보존하고 NFC/폭 없는 글자/줄끝 공백만 정규화). */
function 활성원문키(글) {
  const s = String(글 || '');
  if (s.startsWith('\0INACTIVE:')) return s;
  return s
    .normalize('NFC')
    .replace(/[\u200B-\u200D\uFEFF]/g, '')
    .replace(/[ \t]+$/, '');
}

function 줄정규화(글) {
  return String(글 || '')
    .normalize('NFC')
    .replace(/[\u200B-\u200D\uFEFF]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function 헤딩슬러그(제목) {
  return String(제목 || '')
    .trim()
    .toLowerCase()
    .replace(/[`*~]/g, '')
    .replace(/[^\p{L}\p{N}_\s-]/gu, '')
    .trim()
    .replace(/\s+/g, '-');
}

/** 한 줄에서 인라인 백틱 안을 건너뛰고 HTML 주석(`<!-- ... -->`)과 활성 조각을 분리한다. */
function 줄에서주석분리(줄, 주석안시작) {
  let 주석안 = 주석안시작;
  const 활성조각 = [];
  const 비활성조각 = [];
  let i = 0;
  let 활성시작 = 0;
  let 비활성시작 = 0;
  while (i < 줄.length) {
    if (주석안) {
      const close = 줄.indexOf('-->', i);
      if (close < 0) {
        비활성조각.push(줄.slice(비활성시작));
        i = 줄.length;
        break;
      }
      비활성조각.push(줄.slice(비활성시작, close + 3));
      주석안 = false;
      i = close + 3;
      활성시작 = i;
      continue;
    }
    if (줄[i] === '`') {
      let k = 1;
      while (i + k < 줄.length && 줄[i + k] === '`') k++;
      let j = i + k;
      let closed = -1;
      while (j < 줄.length) {
        if (줄[j] === '`') {
          let c = 1;
          while (j + c < 줄.length && 줄[j + c] === '`') c++;
          if (c === k) { closed = j + c; break; }
          j += c;
        } else {
          j++;
        }
      }
      i = closed >= 0 ? closed : i + k;
      continue;
    }
    if (줄.startsWith('<!--', i)) {
      if (i > 활성시작) 활성조각.push(줄.slice(활성시작, i));
      비활성시작 = i;
      주석안 = true;
      i += 4;
      continue;
    }
    i++;
  }
  if (!주석안 && i > 활성시작) 활성조각.push(줄.slice(활성시작));
  return { 활성: 활성조각.join(''), 비활성들: 비활성조각, 주석안 };
}

/**
 * 한 번 훑는 상태 기계로 마크다운을 활성 본문 줄·문단과 비활성 구획(펜스·인용펜스·들여쓴 코드·HTML 주석)으로 나눈다.
 * - 비활성 조각은 원문 공백·빈 줄·소속 제목 경로를 그대로 보존한다(GB4/GB5).
 * - Setext 밑줄식 제목(`===` / `---`)도 활성 제목으로 승격한다(GB5).
 */
function 문서구획나누기(글) {
  const 활성줄들 = []; // { 줄번호, 원문, 제목경로, 제목임, 비활성표지? }
  const 활성텍스트줄들 = [];
  const 문단들 = []; // { id, 제목경로, 텍스트, 줄들, 줄번호들 }
  const 비활성원문들 = []; // { 제목경로, 원문 }
  const 제목스택 = [];
  let 현문단 = null;
  let 문단번호 = 0;
  let 구역일련번호 = 0;
  let 울타리 = null; // { ch, len, blockquote, maxIndent }
  let 주석안 = false;
  let 직전빈줄 = true;
  let 목록들여쓰기 = 0;
  let 들여씀블록 = false;
  let 들여씀문턱 = 4;

  const 줄칸수 = (s) => {
    let n = 0;
    for (const ch of String(s || '')) {
      if (ch === ' ') n++;
      else if (ch === '\t') n += 4 - (n % 4);
      else break;
    }
    return n;
  };
  const 현제목경로 = () => 제목스택.map((x) => `${x.제목}#${x.번호}`).join(' > ');
  const 문단닫기 = () => {
    if (현문단 && 현문단.줄들.length) {
      문단들.push({
        id: ++문단번호,
        제목경로: 현문단.제목경로,
        텍스트: 현문단.줄들.map(활성원문키).join('\n').trim(),
        줄들: 현문단.줄들,
        줄번호들: 현문단.줄번호들,
      });
    }
    현문단 = null;
  };
  const 제목추가 = (수준, 제목원문) => {
    while (제목스택.length && 제목스택[제목스택.length - 1].수준 >= 수준) 제목스택.pop();
    제목스택.push({ 수준, 제목: 줄정규화(제목원문), 번호: ++구역일련번호 });
  };
  const 비활성추가 = (줄번호, 조각) => {
    const idx = 비활성원문들.length;
    비활성원문들.push({ 제목경로: 현제목경로(), 원문: String(조각 ?? '') });
    활성줄들.push({ 줄번호, 원문: `\0INACTIVE:${idx}\0`, 제목경로: 현제목경로(), 제목임: false, 비활성표지: true });
  };
  const 활성줄기록 = (줄번호, 활성, 목록였나 = false) => {
    const hm = /^\s{0,3}(#{1,6})\s+(.+?)\s*$/.exec(활성);
    if (hm) {
      문단닫기();
      목록들여쓰기 = 0;
      제목추가(hm[1].length, 활성);
      활성줄들.push({ 줄번호, 원문: 활성, 제목경로: 현제목경로(), 제목임: true, 슬러그원천: hm[2] });
      return;
    }
    const setextM = /^\s{0,3}(=+|-+)\s*$/.exec(활성);
    if (
      setextM
      && 현문단
      && 현문단.줄들.length >= 1
      && 현문단.줄번호들[현문단.줄번호들.length - 1] === 줄번호 - 1
      && !현문단.목록였나
      && !현문단.줄들.some((l) => /^\s{0,3}(?:#{1,6}\s|>|<a\b|\[[^\]]+\]:)/.test(l))
    ) {
      const 제목줄들 = 현문단.줄들;
      const 제목줄번호들 = 현문단.줄번호들;
      const 제목전체 = 제목줄들.map(줄정규화).join(' ');
      현문단 = null;
      목록들여쓰기 = 0;
      let 표지보관 = [];
      let 남은수 = 제목줄들.length;
      const 임시 = [];
      while (남은수 > 0 && 활성줄들.length) {
        const pop = 활성줄들.pop();
        if (pop.비활성표지) 표지보관.push(pop);
        else { 임시.push(pop); 남은수--; }
      }
      표지보관.reverse();
      임시.reverse();
      const 수준 = setextM[1][0] === '=' ? 1 : 2;
      제목추가(수준, `${제목전체} ${setextM[1][0].repeat(3)}`);
      const 새경로 = 현제목경로();
      for (const p of 표지보관) 활성줄들.push(p);
      임시.forEach((it, idx) => {
        활성줄들.push({
          줄번호: it.줄번호 ?? 제목줄번호들[idx],
          원문: 제목줄들[idx],
          제목경로: 새경로,
          제목임: true,
          슬러그원천: idx === 0 ? 제목전체 : null,
        });
      });
      활성줄들.push({
        줄번호,
        원문: 활성,
        제목경로: 새경로,
        제목임: true,
        슬러그원천: null,
      });
      return;
    }

    const 경로글 = 현제목경로();
    if (!현문단 || 현문단.제목경로 !== 경로글) {
      문단닫기();
      현문단 = { 제목경로: 경로글, 줄들: [], 줄번호들: [], 목록였나 };
    }
    현문단.줄들.push(활성);
    현문단.줄번호들.push(줄번호);
    활성줄들.push({ 줄번호, 원문: 활성, 제목경로: 경로글, 제목임: false });
  };

  const 원줄들 = String(글 || '').split(/\r?\n/);
  원줄들.forEach((원줄, idx) => {
    const 줄번호 = idx + 1;

    if (울타리) {
      비활성추가(줄번호, 원줄);
      const closeM = /^((?:\s{0,3}>\s?)*)( *)(`+|~+)\s*$/.exec(원줄);
      const 인용일치 = 울타리.blockquote ? closeM && closeM[1].trim().length > 0 : closeM && !closeM[1];
      if (closeM && 인용일치 && closeM[2].length <= 울타리.maxIndent && closeM[3][0] === 울타리.ch && closeM[3].length >= 울타리.len) {
        울타리 = null;
        직전빈줄 = false;
        들여씀블록 = false;
      }
      return;
    }

    if (주석안) {
      const sp = 줄에서주석분리(원줄, true);
      for (const b of sp.비활성들) 비활성추가(줄번호, b);
      주석안 = sp.주석안;
      const 활성 = sp.활성;
      if (!활성.trim()) {
        문단닫기();
        if (!주석안) 직전빈줄 = true;
        return;
      }
      직전빈줄 = false;
      활성텍스트줄들.push(활성);
      활성줄기록(줄번호, 활성, false);
      return;
    }

    const 인용탈피 = 원줄.replace(/^((?:\s{0,3}>\s?)+)/, '');
    const 인용여부 = 인용탈피 !== 원줄;
    const 펜스최대들여쓰기 = !인용여부 && 목록들여쓰기 ? 목록들여쓰기 + 3 : 3;
    const openM = /^((?:\s{0,3}>\s?)*)( *)(`{3,}|~{3,})(.*)$/.exec(원줄);
    if (openM && openM[2].length <= 펜스최대들여쓰기 && (openM[3][0] !== '`' || !openM[4].includes('`'))) {
      문단닫기();
      울타리 = { ch: openM[3][0], len: openM[3].length, blockquote: openM[1].trim().length > 0, maxIndent: 펜스최대들여쓰기 };
      비활성추가(줄번호, 원줄);
      직전빈줄 = false;
      들여씀블록 = false;
      return;
    }

    if (!원줄.trim()) {
      문단닫기();
      if (들여씀블록) {
        let k = idx + 1;
        while (k < 원줄들.length && !원줄들[k].trim()) k++;
        if (k < 원줄들.length && 줄칸수(원줄들[k]) >= 들여씀문턱) {
          비활성추가(줄번호, 원줄);
          return;
        }
        들여씀블록 = false;
      }
      직전빈줄 = true;
      활성텍스트줄들.push('');
      return;
    }

    const 현재들여문턱 = 목록들여쓰기 ? 목록들여쓰기 + 4 : 4;
    if ((직전빈줄 || 들여씀블록) && 줄칸수(원줄) >= 현재들여문턱) {
      문단닫기();
      들여씀블록 = true;
      들여씀문턱 = 현재들여문턱;
      직전빈줄 = false;
      비활성추가(줄번호, 원줄);
      return;
    }

    들여씀블록 = false;
    직전빈줄 = false;
    const indent = 줄칸수(원줄);
    const 목록M = /^(\s{0,3}(?:[-*+]|\d+[.)])\s+)/.exec(원줄);
    const 현목록 = Boolean(목록M);
    if (현목록) 목록들여쓰기 = indent + 목록M[1].replace(/^ */, '').length;
    else if (indent < 목록들여쓰기) 목록들여쓰기 = 0;

    const sp = 줄에서주석분리(원줄, false);
    for (const b of sp.비활성들) 비활성추가(줄번호, b);
    주석안 = sp.주석안;
    const 활성 = sp.활성;
    활성텍스트줄들.push(활성);
    if (!활성.trim()) {
      문단닫기();
      return;
    }
    활성줄기록(줄번호, 활성, 현목록);
  });
  문단닫기();

  return {
    활성줄들,
    활성텍스트줄들,
    문단들,
    비활성원문들,
    미닫힘: Boolean(울타리 || 주석안),
  };
}

function 코드블록밖줄들(글) {
  return 문서구획나누기(글).활성텍스트줄들;
}

/** 파싱: 같은 글을 이미 문서구획나누기로 나눈 결과가 있으면 넘겨 다시 나누지 않는다. */
function 앵커와제목(글, 파싱 = null) {
  const { 활성줄들 } = 파싱 || 문서구획나누기(글);
  const 제목들 = [];
  const 명시앵커들 = new Set();
  const 헤딩앵커들 = new Set();
  const 앵커들 = new Set();
  const 슬러그횟수 = new Map();
  for (const it of 활성줄들) {
    if (it.비활성표지) continue;
    if (it.제목임) {
      제목들.push(활성원문키(it.원문));
      if (it.슬러그원천) {
        const base = 헤딩슬러그(it.슬러그원천);
        if (base) {
          const idx = 슬러그횟수.get(base) || 0;
          슬러그횟수.set(base, idx + 1);
          const slug = idx === 0 ? base : `${base}-${idx}`;
          헤딩앵커들.add(slug);
          앵커들.add(slug);
        }
      }
    }
    for (const tag of it.원문.matchAll(/<a\b([^>]*)>/gi)) {
      for (const am of tag[1].matchAll(/(?<![-\w])(?:id|name)\s*=\s*(?:"([^"]+)"|'([^']+)'|([^\s"'=<>`]+))/gi)) {
        const val = am[1] ?? am[2] ?? am[3];
        if (!val) continue;
        명시앵커들.add(val);
        앵커들.add(val);
      }
    }
  }
  return { 제목들, 명시앵커들, 헤딩앵커들, 앵커들 };
}

function 날짜UTC검증(연, 월, 일) {
  const y = Number(연), m = Number(월), d = Number(일);
  if (!Number.isInteger(y) || !Number.isInteger(m) || !Number.isInteger(d) || m < 1 || m > 12 || d < 1 || d > 31) return null;
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() + 1 !== m || dt.getUTCDate() !== d) return null;
  return Date.parse(`${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}T00:00:00+09:00`);
}

/** 한 줄에서 기준일보다 3일 이상 지난 명시적 한시 규칙 구간 문자열 목록을 뽑는다(소수/유효기간 혼재 제외). */
function 만료구간들(줄글, 기준날, 경로 = '') {
  const 원줄 = String(줄글 || '');
  if (/^\s{0,3}#{1,6}\s/.test(원줄) || /<a\b[^>]*\b(?:id|name)\s*=/i.test(원줄)) return [];
  if (/docs\/현장노트\//.test(경로) && /^\s*-\s*(?:증상|원인|다시 확인):/.test(원줄)) return [];
  const 기준ms = Date.parse(`${기준날}T00:00:00+09:00`);
  const 기준연 = Number(String(기준날).slice(0, 4));
  const 변환 = (월, 일, 연) => {
    const y = 연 ? Number(연) : 기준연;
    let t = 날짜UTC검증(y, 월, 일);
    if (t == null) return null;
    if (!연 && t - 기준ms > 180 * 864e5) t = 날짜UTC검증(y - 1, 월, 일) ?? t;
    else if (!연 && 기준ms - t > 180 * 864e5) t = 날짜UTC검증(y + 1, 월, 일) ?? t;
    return t;
  };
  const 산 = 낡은곳.산문(원줄);
  const 찾음 = [];
  const 식1구간 = [];
  // 점(.) 구분자는 4자리 연도가 함께 있을 때만 날짜로 읽어 소수(10.5~11만) 오탐을 막고, 단독 '만'/'은' 접미사를 제외한다(CC1/GC12).
  const 식1 = /(?:슬롯\s*)?(?:(\d{4})[-./](\d{1,2})[-./](\d{1,2})|(\d{1,2})[-/](\d{1,2}))\s*[~∼-]\s*(?:(\d{4})[-./](\d{1,2})[-./](\d{1,2})|(?:(\d{1,2})[-/])?(\d{1,2}))\s*(?:편에만|편만|에만|한정|기간에만|전?까지만|까지\s*(?:한정|적용|유효|유지|보류))(?=$|[\s.,;:!?)\]]|(?:로|으로|에|함|됨|한다|된다)(?=[\s.,;:!?)\]]|$))/g;
  for (const m of 산.matchAll(식1)) {
    const 시작연 = m[1];
    const 시작월 = Number(m[2] || m[4]);
    const 끝월 = Number(m[7] || m[9] || 시작월);
    const 끝일 = Number(m[8] || m[10]);
    let 끝연 = m[6] || 시작연;
    if (!m[6] && 시작연 && 끝월 < 시작월) 끝연 = String(Number(시작연) + 1);
    식1구간.push([m.index, m.index + m[0].length]);
    const t = 변환(끝월, 끝일, 끝연);
    if (t == null) continue;
    if (기준ms - t < 3 * 864e5) return [];
    찾음.push(m[0]);
  }
  const 식2 = /(?:(\d{4})[-./](\d{1,2})[-./](\d{1,2})|(\d{1,2})[-/](\d{1,2}))\s*(?:까지만|전까지만|까지\s*(?:한정|적용|유효|유지|보류))(?=$|[\s.,;:!?)\]]|(?:으로|로|에|함|됨|한다|된다)(?=[\s.,;:!?)\]]|$))/g;
  for (const m of 산.matchAll(식2)) {
    if (식1구간.some(([s, e]) => m.index >= s && m.index < e)) continue;
    const 월 = m[2] || m[4], 일 = m[3] || m[5], 연 = m[1];
    const t = 변환(월, 일, 연);
    if (t == null) continue;
    if (기준ms - t < 3 * 864e5) return [];
    찾음.push(m[0]);
  }
  // 같은 줄 안에 아직 유효하거나 미래인 다른 날짜가 함께 있으면 줄 단위 삭제를 막는다(GC12).
  if (찾음.length > 0) {
    for (const dm of 산.matchAll(/(?<!\d)(?:(\d{4})[-./](\d{1,2})[-./](\d{1,2})|(\d{1,2})[-/](\d{1,2}))(?!\d)/g)) {
      const t = 변환(dm[2] || dm[4], dm[3] || dm[5], dm[1]);
      if (t != null && 기준ms - t < 3 * 864e5) return [];
    }
  }
  return 찾음;
}

/** 명시적 한시 규칙 표현이 기준일보다 3일 이상 지났는지 판정한다(단순 과거 사건 기록 제외). */
function 만료범위인가(줄글, 기준날, 경로 = '') {
  return 만료구간들(줄글, 기준날, 경로).length > 0;
}

function 문단중복정보(글, 파싱 = null) {
  const { 문단들 } = 파싱 || 문서구획나누기(글);
  const 그룹 = new Map(); // `${제목경로}\0${텍스트}` -> 문단 배열
  const 문단수 = new Map();
  for (const p of 문단들) {
    if (p.텍스트.length < 40) continue;
    const k = `${p.제목경로}\0${p.텍스트}`;
    문단수.set(k, (문단수.get(k) || 0) + 1);
    if (!그룹.has(k)) 그룹.set(k, []);
    그룹.get(k).push(p);
  }
  let 중복수 = 0;
  for (const arr of 그룹.values()) {
    if (arr.length >= 2) 중복수 += arr.length - 1;
  }
  return { 중복수, 문단들, 문단수 };
}

function 문단중복수(글) {
  return 문단중복정보(글).중복수;
}

/**
 * 파일 목록(저장소 상대 경로)에 든 모든 상위 폴더의 집합. 낡은곳.전체점검의 폴더 집합과 같은 셈이다.
 * 「rel/」로 시작하는 파일이 있다 ⇔ rel이 이 집합에 있다.
 */
function 트리폴더집합만들기(트리집합) {
  const 폴더 = new Set();
  for (const f of 트리집합 || []) {
    let d = path.posix.dirname(f);
    while (d && d !== '.' && !폴더.has(d)) { 폴더.add(d); d = path.posix.dirname(d); }
  }
  return 폴더;
}

// 같은 트리집합(관문 한 번의 바탕 트리, 계기판 한 번의 git ls-files)으로 여러 문서를 볼 때 폴더 집합을 한 번만 만든다.
const 트리폴더캐시 = new WeakMap();
function 트리폴더집합얻기(트리집합) {
  if (!트리집합 || typeof 트리집합 !== 'object') return new Set();
  let 폴더 = 트리폴더캐시.get(트리집합);
  if (!폴더) { 폴더 = 트리폴더집합만들기(트리집합); 트리폴더캐시.set(트리집합, 폴더); }
  return 폴더;
}

function 경로존재하나(사본, 트리집합, 길, 트리폴더집합 = null) {
  if (!길) return true;
  const rel = String(길).split('#')[0].replace(/\\/g, '/').replace(/\/+$/, '');
  if (!rel) return true;
  // 트리 조회(파일 · 폴더 모두 Set 한 번)를 디스크 확인보다 먼저 한다. 셋 가운데 하나라도 있으면 있음이라 순서는 결과를 바꾸지 않는다.
  if (트리집합 && 트리집합.size && (트리집합.has(rel) || (트리폴더집합 || 트리폴더집합얻기(트리집합)).has(rel))) return true;
  return fs.existsSync(path.join(사본, rel));
}

/**
 * 옵션: 트리폴더집합(트리집합에서 이미 만든 폴더 집합), 파싱(같은 글의 문서구획나누기 결과).
 * 일곱째 인자로 Set을 바로 주면 트리폴더집합으로 본다.
 */
function 문서군살점검(사본, 경로, 글, 기준날, 물러남표, 트리집합 = null, 옵션 = {}) {
  const { 트리폴더집합 = null, 파싱: 받은파싱 = null } = 옵션 instanceof Set ? { 트리폴더집합: 옵션 } : (옵션 || {});
  const 파싱 = 받은파싱 || 문서구획나누기(글);
  const { 활성줄들 } = 파싱;
  const 만료 = [];
  const 사라진길 = [];
  const 물러남 = [];
  const 폴더집합 = 트리집합 && 트리집합.size ? (트리폴더집합 || 트리폴더집합얻기(트리집합)) : null;
  const 존재기억 = new Map();
  const 있나 = (길) => {
    if (!존재기억.has(길)) 존재기억.set(길, 경로존재하나(사본, 트리집합, 길, 폴더집합));
    return 존재기억.get(길);
  };

  const 가린줄글 = (s) => {
    let g = String(s || '').trim().replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, '[메일]');
    for (const re of 비밀꼴) g = g.replace(re, '[비밀값]');
    return g.slice(0, 120);
  };
  for (const { 줄번호, 원문: 줄, 제목경로, 제목임, 비활성표지 } of 활성줄들) {
    if (제목임 || 비활성표지) continue;
    const 산 = 낡은곳.산문(줄);
    const 의무포함 = 의무현행포함(산);
    if (만료범위인가(줄, 기준날, 경로)) {
      만료.push({ 줄: 줄번호, 제목경로, 원문: 줄, 내용: 가린줄글(산), 의무어포함: 의무포함 });
    }
    for (const 길 of 낡은곳.줄의길들(줄, 경로)) {
      if (!있나(길)) {
        사라진길.push({ 줄: 줄번호, 제목경로, 원문: 줄, 길, 의무어포함: 의무포함 });
      }
    }
  }

  if (Array.isArray(물러남표) && 물러남표.length > 0) {
    const 줄맵 = new Map(활성줄들.filter((x) => !x.비활성표지).map((x) => [x.줄번호, x]));
    const 걸림 = 낡은곳.물러난말({
      표: 물러남표,
      줄들: 활성줄들.filter((x) => !x.제목임 && !x.비활성표지).map((x) => ({ 경로, 줄: x.줄번호, 글: x.원문 })),
    });
    for (const g of 걸림) {
      const 항목 = 줄맵.get(g.줄);
      const 산 = 낡은곳.산문(항목?.원문 || g.글);
      물러남.push({
        줄: g.줄,
        제목경로: 항목?.제목경로 || '',
        원문: 항목?.원문 || g.글,
        낱말: g.낱말,
        의무어포함: 의무현행포함(산),
      });
    }
  }

  const 중복정보 = 문단중복정보(글, 파싱);
  return {
    총수: 만료.length + 물러남.length + 사라진길.length + 중복정보.중복수,
    만료,
    물러남,
    사라진길,
    중복수: 중복정보.중복수,
    중복정보,
    파싱,
  };
}

function 낡은곳건수(사본, 경로, 글, 기준날, 물러남표, 트리집합 = null, 옵션 = {}) {
  return 문서군살점검(사본, 경로, 글, 기준날, 물러남표, 트리집합, 옵션).총수;
}

/** 바탕 커밋 전체 트리에서 이 파일의 실제 경로와 일치하는 외부 `#앵커` 중 바탕 문서에 존재하던 앵커만 찾는다. */
function 외부참조앵커들(사본, 바탕, 경로, 바탕앵커들) {
  const 정규경로 = String(경로 || '').replace(/\\/g, '/');
  const 이름 = path.posix.basename(정규경로);
  const 찾음 = new Set();
  let out = '';
  try {
    out = 알림관문.git(사본, ['grep', '-n', '-F', `${이름}#`, 바탕]).toString('utf8');
  } catch { return 찾음; }

  const 링크식 = /\[[^\]]*\]\(([^)#\s]+)#([^)\s]+)\)/g;
  for (const 줄 of out.split(/\r?\n/)) {
    const mLine = /^[^:]+:([^:]+):\d+:(.*)$/.exec(줄);
    if (!mLine) continue;
    const 출처파일 = mLine[1].replace(/\\/g, '/');
    const 내용 = mLine[2];
    const 출처폴더 = path.posix.dirname(출처파일);
    for (const lm of 내용.matchAll(링크식)) {
      const 원경로 = lm[1];
      if (/^[a-z]+:/i.test(원경로)) continue;
      let 풀림 = '';
      try {
        풀림 = 원경로.startsWith('/') ? 원경로.slice(1) : path.posix.normalize(path.posix.join(출처폴더, 원경로));
      } catch { continue; }
      if (풀림 !== 정규경로) continue;
      let 디코드 = lm[2];
      try { 디코드 = decodeURIComponent(lm[2]); } catch { /* 잘못된 %는 원문 유지 */ }
      if (바탕앵커들.has(디코드) || 바탕앵커들.has(디코드.toLowerCase())) {
        찾음.add(디코드);
      }
    }
  }
  return 찾음;
}

function 물러난표읽기(사본) {
  try {
    const 글 = fs.readFileSync(path.join(사본, 낡은곳.표길), 'utf8');
    return 낡은곳.물러난표(글);
  } catch { return []; }
}

function 인라인코드목록(글) {
  return [...String(글 || '').matchAll(/`([^`\n]+)`/g)].map((m) => m[1]);
}

function 인라인링크목록(글) {
  return [...String(글 || '').matchAll(/\[[^\]]*\]\(\s*(?:<([^>\n]+)>|([^)\s]+))(?:\s+(?:"[^"]*"|'[^']*'|\([^)]*\)))?\s*\)/g)].map((m) => m[1] || m[2]);
}

function 참조정의집합(활성줄들) {
  const 정의 = new Set();
  for (const it of 활성줄들) {
    if (it.비활성표지) continue;
    const m = /^\s{0,3}\[([^\]]+)\]:(?:\s*\S|\s*$)/.exec(it.원문);
    if (m) 정의.add(m[1].trim().toLowerCase());
  }
  return 정의;
}

function 못푼링크포함(글, 정의집합) {
  if (/\[[^\]]+\]\s*\[[^\]]*\]/.test(글) || /^\s{0,3}\[[^\]]+\]:(?:\s*\S|\s*$)/.test(글)) return true;
  if (!정의집합 || !정의집합.size) return false;
  const 인라인뺀 = String(글 || '').replace(/`[^`\n]*`/g, ' ').replace(/\[[^\]]*\]\([^)]*\)/g, ' ');
  for (const m of 인라인뺀.matchAll(/\[([^\]\n]+)\]/g)) {
    if (정의집합.has(m[1].trim().toLowerCase())) return true;
  }
  return false;
}

function 토큰목록(글) {
  return String(글 || '').normalize('NFKC').toLowerCase().match(/[0-9]+|[a-z가-힣]+|[^\s0-9a-z가-힣]/g) || [];
}

function 순서부분열인가(부분, 전체) {
  let k = 0;
  for (const t of 부분) {
    while (k < 전체.length && 전체[k] !== t) k++;
    if (k >= 전체.length) return false;
    k++;
  }
  return true;
}

function 지목수정본허용인가(새원문, 원원문, 물러남여부, 물러남표 = []) {
  if (의무현행포함(새원문) || /[\u4e00-\u9fff]/.test(새원문)) return false;
  let 기준원문 = String(원원문 || '');
  if (물러남여부) {
    let 바꿈 = false;
    for (const r of 물러남표 || []) {
      const rx = r?.틀 || r?.식;
      if (rx) {
        const globalRx = new RegExp(rx.source, rx.flags.includes('g') ? rx.flags : `${rx.flags}g`);
        if (globalRx.test(기준원문)) {
          globalRx.lastIndex = 0;
          기준원문 = 기준원문.replace(globalRx, ' 카본 ');
          바꿈 = true;
        }
      }
    }
    if (!바꿈) 기준원문 = `${기준원문} 카본`;
  }
  const 원열 = 토큰목록(기준원문);
  const 새열 = 토큰목록(새원문);
  return 순서부분열인가(새열, 원열);
}

/**
 * 무인 자기 개선 정적 관문(허용 사유 방식 + 구역별 순서·문단·들여쓰기 보존 + 비활성 구획 불변).
 * @returns {{ 통과: boolean, 까닭?: string, 원천?: string[], 줄?: number, 전후개선?: object }}
 */
function 관문({ 사본, 바탕, 바뀐, 종류id = 'doc-diet', 기준날 = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10) }) {
  const 걸림 = (까닭) => ({ 통과: false, 까닭 });
  const 종류 = 종류표[종류id];
  if (!종류) return 걸림(`알 수 없는 종류: ${종류id}`);
  if (!Array.isArray(바뀐) || !바뀐.length) return 걸림('바뀐 파일이 없다');
  if (바뀐.length > 한도.파일) return 걸림(`바뀐 파일이 ${바뀐.length}개다(${한도.파일}개까지)`);
  const 줄합 = 바뀐.reduce((n, x) => n + (x.더함 || 0) + (x.뺌 || 0), 0);
  if (줄합 > 한도.줄) return 걸림(`바뀐 줄이 ${줄합}줄이다(${한도.줄}줄까지)`);

  const 물러남표 = 물러난표읽기(사본);
  let 트리집합 = null;
  try {
    트리집합 = new Set(알림관문.git(사본, ['ls-tree', '-r', '--name-only', 바탕]).toString('utf8').split('\n').filter(Boolean));
  } catch { 트리집합 = null; }
  if (!트리집합) return 걸림('저장소 바탕 파일 트리를 읽지 못해 안전 검사를 중단한다');

  let 전군살합 = 0;
  let 후군살합 = 0;
  let 전바이트 = 0;
  let 후바이트 = 0;

  for (const x of 바뀐) {
    if (x.이진) return 걸림(`이진 파일은 금지된다: ${x.경로}`);
    if (x.모드) return 걸림(`파일 모드/링크 변경은 금지된다: ${x.경로}`);
    if (x.상태 !== 'M') return 걸림(`기존 파일 수정(M)만 허용된다(${x.상태}): ${x.경로}`);
    if (불변인가(x.경로)) return 걸림(`불변 보호 구역은 수정할 수 없다: ${x.경로}`);
    if (!종류.허용판정(x.경로)) return 걸림(`허용 목록 밖의 파일이다: ${x.경로}`);

    const 바탕글 = x.바탕글 ?? '';
    const 후글 = fs.readFileSync(path.join(사본, x.경로), 'utf8');
    전바이트 += Buffer.byteLength(바탕글.replace(/\r\n/g, '\n'), 'utf8');
    후바이트 += Buffer.byteLength(후글.replace(/\r\n/g, '\n'), 'utf8');

    // 바탕글과 후글은 한 번씩만 나누고 아래 모든 검사(앵커 · 구획 · 압축 · 군살 · 정렬)가 같은 결과를 쓴다.
    const 전파싱 = 문서구획나누기(바탕글);
    const 후파싱 = 문서구획나누기(후글);

    // 1. 제목 순서·개수 완전 동일 + 명시/헤딩/외부 참조 앵커 보존(GB6)
    const 전구조 = 앵커와제목(바탕글, 전파싱);
    const 후구조 = 앵커와제목(후글, 후파싱);
    if (전구조.제목들.length !== 후구조.제목들.length || 전구조.제목들.some((h, idx) => h !== 후구조.제목들[idx])) {
      return 걸림(`제목 줄의 순서·개수·내용은 바꿀 수 없다(${x.경로})`);
    }
    for (const id of 전구조.명시앵커들) {
      if (!후구조.명시앵커들.has(id)) return 걸림(`명시 앵커를 지울 수 없다(${x.경로}): #${id}`);
    }
    for (const id of 전구조.헤딩앵커들) {
      if (!후구조.헤딩앵커들.has(id)) return 걸림(`헤딩 앵커를 지울 수 없다(${x.경로}): #${id}`);
    }
    for (const extId of 외부참조앵커들(사본, 바탕, x.경로, 전구조.앵커들)) {
      if (!후구조.앵커들.has(extId) && !후구조.앵커들.has(extId.toLowerCase())) {
        return 걸림(`외부에서 참조하는 앵커가 깨졌다(${x.경로}): #${extId}`);
      }
    }

    // 2. 비활성 구획(코드 블록·HTML 주석)은 소속 제목·빈 줄·내부 문자열까지 전후가 정확히 같아야 한다(GB4)
    if (후파싱.미닫힘 && !전파싱.미닫힘) {
      return 걸림(`닫히지 않은 코드 블록 또는 주석이 추가됐다: ${x.경로}`);
    }
    if (JSON.stringify(전파싱.비활성원문들) !== JSON.stringify(후파싱.비활성원문들)) {
      return 걸림(`코드 블록 또는 HTML 주석 구획은 수정·이동·삭제할 수 없다: ${x.경로}`);
    }

    // 3. 비밀값·메일·절대경로·제어글자 검사
    for (const 더한 of x.더한줄 || []) {
      if (비밀꼴.some((re) => re.test(더한))) return 걸림(`비밀값 꼴이 포함됐다: ${x.경로}`);
      if ((더한.match(메일꼴) || []).some((m) => !예시메일.test(m))) return 걸림(`이메일 주소가 포함됐다: ${x.경로}`);
      if (절대경로꼴.test(더한)) return 걸림(`PC 절대 경로가 포함됐다: ${x.경로}`);
      if (제어글자.test(더한)) return 걸림(`제어 글자가 포함됐다: ${x.경로}`);
    }

    // 4. 압축 꼼수 방지 (활성 본문 산문 내 가운뎃점·빗금·괄호 급증 차단)
    const 산문묶음 = (파싱) => 파싱.활성줄들.filter((it) => !it.비활성표지).map((it) => 낡은곳.산문(it.원문)).join('\n');
    const 전산문 = 산문묶음(전파싱);
    const 후산문 = 산문묶음(후파싱);
    const 센다 = (산문, 식) => (산문.match(식) || []).length;
    if (센다(후산문, /·/g) - 센다(전산문, /·/g) >= 2) return 걸림(`가운뎃점(·) 압축이 감지됐다: ${x.경로}`);
    if (센다(후산문, /\//g) - 센다(전산문, /\//g) >= 5) return 걸림(`빗금(/) 압축이 감지됐다: ${x.경로}`);
    if (센다(후산문, /\(/g) - 센다(전산문, /\(/g) >= 5) return 걸림(`괄호 압축이 감지됐다: ${x.경로}`);

    // 5. 허용 사유 방식 + 구역별 순서·문단·들여쓰기 보존 정렬(GB7/GB8/GB9/CB2/CB3)
    const 전점검 = 문서군살점검(사본, x.경로, 바탕글, 기준날, 물러남표, 트리집합, { 파싱: 전파싱 });
    const 후중복정보 = 문단중복정보(후글, 후파싱);
    const 참조들 = 참조정의집합(전파싱.활성줄들);

    const 지목맵 = new Map();
    const 지목넣기 = (줄, 종류이름, extraPath = null, 의무어 = false) => {
      if (!지목맵.has(줄)) 지목맵.set(줄, { 종류: new Set(), 사라진길: new Set(), 의무어 });
      const rec = 지목맵.get(줄);
      rec.종류.add(종류이름);
      if (extraPath) rec.사라진길.add(extraPath);
      if (의무어) rec.의무어 = true;
    };
    for (const m of 전점검.만료) 지목넣기(m.줄, '만료', null, m.의무어포함);
    for (const m of 전점검.물러남) 지목넣기(m.줄, '물러남', null, m.의무어포함);
    for (const m of 전점검.사라진길) 지목넣기(m.줄, '사라진길', m.길, m.의무어포함);

    // 줄번호 -> 소속 문단 객체 매핑 및 중복 문단 삭제 예산(전체 문단 단위)
    const 줄문단맵 = new Map();
    for (const p of 전점검.중복정보.문단들) {
      for (const ln of p.줄번호들) 줄문단맵.set(ln, p);
    }
    const 중복예산 = new Map();
    for (const [k, 전수] of 전점검.중복정보.문단수) {
      const 후수 = 후중복정보.문단수.get(k) || 0;
      if (전수 >= 2 && 후수 >= 1 && 전수 > 후수) {
        중복예산.set(k, 전수 - 후수);
      }
    }

    const 전비제목 = 전파싱.활성줄들.filter((it) => !it.제목임);
    const 후비제목 = 후파싱.활성줄들.filter((it) => !it.제목임);
    const 구역목록 = new Set([...전비제목.map((it) => it.제목경로), ...후비제목.map((it) => it.제목경로)]);

    const 지목삭제검사 = (it) => {
      if (it.비활성표지) {
        return `코드 블록 또는 HTML 주석 구획의 상대 위치를 바꿀 수 없다(${x.경로}:${it.줄번호})`;
      }
      const 지목 = 지목맵.get(it.줄번호);
      if (지목?.의무어 || 의무현행포함(it.원문)) {
        return `근거 없이 의무·금지 또는 상시 규칙 줄을 삭제·변경했다(${x.경로}:${it.줄번호}): ${줄정규화(it.원문).slice(0, 60)}`;
      }
      if (!지목) {
        return `허용 사유 없이 기존 줄을 삭제하거나 수정했다(${x.경로}:${it.줄번호}): ${줄정규화(it.원문).slice(0, 60)}`;
      }
      if (못푼링크포함(it.원문, 참조들)) {
        return `참조형 링크가 포함된 줄은 무인 수정할 수 없다(${x.경로}:${it.줄번호})`;
      }
      return 지목;
    };

    const 잔존검증 = (it, 지목, 구역후글) => {
      const 구역링크집합 = new Set(인라인링크목록(구역후글));
      for (const cmd of 인라인코드목록(it.원문)) {
        const cmd경로 = cmd.replace(/#.*$/, '').replace(/:\d+(?:[-~]\d+)?$/, '').trim();
        if (지목.사라진길.has(cmd) || 지목.사라진길.has(cmd경로)) continue;
        if (!구역후글.includes(`\`${cmd}\``)) {
          return `사라진 명령 백틱이 보존되지 않았다(${x.경로}:${it.줄번호}): \`${cmd}\``;
        }
      }
      for (const url of 인라인링크목록(it.원문)) {
        const 풀린 = 낡은곳.줄의길들(`[x](${url})`, x.경로);
        if (풀린.length > 0 && 풀린.every((g) => 지목.사라진길.has(g))) continue;
        if (!구역링크집합.has(url)) {
          return `기존 링크 대상이 보존되지 않았다(${x.경로}:${it.줄번호}): ${url}`;
        }
      }
      return '';
    };

    for (const 구역 of 구역목록) {
      const A = 전비제목.filter((it) => it.제목경로 === 구역);
      const B = 후비제목.filter((it) => it.제목경로 === 구역);
      const 구역후글 = B.filter((it) => !it.비활성표지).map((it) => it.원문).join('\n');
      let i = 0;
      let j = 0;

      while (i < A.length || j < B.length) {
        if (i < A.length && j < B.length && 활성원문키(A[i].원문) === 활성원문키(B[j].원문)) {
          i++;
          j++;
          continue;
        }

        // 40자 이상 전체 중복 문단 1개 단위 건너뛰기(GB8)
        if (i < A.length && !A[i].비활성표지) {
          const p = 줄문단맵.get(A[i].줄번호);
          if (p && p.줄번호들[0] === A[i].줄번호 && p.텍스트.length >= 40) {
            const pk = `${p.제목경로}\0${p.텍스트}`;
            const 남음 = 중복예산.get(pk) || 0;
            if (남음 > 0 && i + p.줄번호들.length <= A.length && p.줄번호들.every((ln, off) => A[i + off].줄번호 === ln)) {
              중복예산.set(pk, 남음 - 1);
              i += p.줄번호들.length;
              continue;
            }
          }
        }

        // A[i]가 삭제된 지목 줄인 경우(단독/연속 삭제 vs 제자리 수정본 교체 판별)
        if (i < A.length) {
          const 판정 = 지목삭제검사(A[i]);
          if (typeof 판정 === 'string') return 걸림(판정);
          const 잔존오류 = 잔존검증(A[i], 판정, 구역후글);
          if (잔존오류) return 걸림(잔존오류);

          // 뒤쪽의 연속 허용 삭제·중복 문단 너머에서 B[j]와 그대로 다시 맞추어지면 A[i]는 단독 삭제로 본다(CC2/GC23)
          let 뒤맞춤 = false;
          if (j < B.length) {
            const targetKey = 활성원문키(B[j].원문);
            let k = i + 1;
            while (k < A.length) {
              if (활성원문키(A[k].원문) === targetKey) { 뒤맞춤 = true; break; }
              if (A[k].비활성표지) break;
              const kp = 줄문단맵.get(A[k].줄번호);
              if (kp && kp.줄번호들[0] === A[k].줄번호 && kp.텍스트.length >= 40 && (중복예산.get(`${kp.제목경로}\0${kp.텍스트}`) || 0) > 0) {
                k += kp.줄번호들.length;
                continue;
              }
              if (typeof 지목삭제검사(A[k]) === 'string') break;
              k++;
            }
          }

          const 수정가능 = 판정.종류.has('물러남') || 판정.종류.has('사라진길');
          if (수정가능 && j < B.length && !뒤맞춤) {
            if (!지목수정본허용인가(B[j].원문, A[i].원문, 판정.종류.has('물러남'), 물러남표)) {
              return 걸림(`지목 줄 수정 외 새 어휘·기호·의무어를 추가할 수 없다(${x.경로}:${B[j].줄번호})`);
            }
            i++;
            j++;
            continue;
          }
          i++;
          continue;
        }

        // A는 끝났는데 B에 새 줄이 남은 경우
        return 걸림(`허용 범위를 넘어 새 문장을 추가하거나 순서를 바꿀 수 없다(${x.경로}:${B[j].줄번호}): ${줄정규화(B[j].원문).slice(0, 60)}`);
      }
    }

    전군살합 += 전점검.총수;
    후군살합 += 낡은곳건수(사본, x.경로, 후글, 기준날, 물러남표, 트리집합, { 파싱: 후파싱 });
  }

  if (후군살합 >= 전군살합) {
    return 걸림(`만료 문구·낡은 곳·중복 문단이 줄지 않았다(전 ${전군살합} → 후 ${후군살합})`);
  }

  return {
    통과: true,
    원천: 바뀐.map((x) => x.경로),
    줄: 줄합,
    전후개선: { 전군살: 전군살합, 후군살: 후군살합, 전바이트, 후바이트 },
  };
}

function JSON읽기(파일) {
  try { return JSON.parse(fs.readFileSync(파일, 'utf8')); } catch { return null; }
}

/**
 * 타사 모델 교차 반대 검수(GPT + 카본).
 * - 어느 검수자 답이든(상태 무관) P0 또는 P1이 있으면 즉시 거절.
 * - GPT 전 묶음 읽음 통과 또는 (GPT 한도 막힘 + 카본 전 묶음 읽음 통과)일 때만 승인.
 */
function 교차검수({ 루트, 사본, 바탕, 경로들, 이름, 폴더, 배경, 실행 = spawnSync, 준비한도ms = 10 * 60000, GPT한도ms = 45 * 60000, 카본한도ms = 30 * 60000 }) {
  fs.mkdirSync(path.dirname(폴더), { recursive: true });
  const 배경파일 = path.join(path.dirname(폴더), `${이름}-배경.md`);
  fs.writeFileSync(배경파일, 배경);
  const 부르기 = (args, 한도ms) => 실행(
    process.execPath,
    [path.join(루트, 'tools', '검수묶음.mjs'), ...args],
    { cwd: 루트, encoding: 'utf8', windowsHide: true, timeout: 한도ms, maxBuffer: 64 << 20 }
  );

  const 준비 = 부르기(['준비', 이름, '--종류', '백엔드', '--작성자', 'Claude', '--저장소', 사본, '--바탕', 바탕, '--폴더', 폴더, '--배경', 배경파일, ...경로들], 준비한도ms);
  if (준비.status !== 0) {
    return { 통과: false, 다시: true, 이유: `검수 묶음 준비 실패(종료 ${준비.status ?? 준비.error?.code})` };
  }
  const 목록 = JSON읽기(path.join(폴더, '묶음.json'));
  const 묶음들 = 목록?.묶음 || [];
  if (!묶음들.length) return { 통과: false, 다시: true, 이유: '검수 묶음 목록이 없다' };

  // 사람 없이 되풀이되는 실행이라 GPT 구독 몫이 다 찬 날의 API 크레딧 길을 타지 않는다(12-02 판의 장 261202-ALL-gpt-review-api)
  const GPT실행 = 부르기(['GPT', 이름, '--폴더', 폴더, '--API크레딧안씀'], GPT한도ms);
  const 카본실행 = 부르기(['카본', 이름, '--폴더', 폴더], 카본한도ms);

  const 검수자읽기 = (접두사, 실행결과) => {
    const 셈 = { P0: 0, P1: 0, P2: 0, P3: 0 };
    const 큰 = [];
    let 읽음수 = 0;
    let 한도수 = 0;
    let 그외실패 = false;
    let 실패까닭 = '';

    for (const { 이름: b, sha256: 입력 } of 묶음들) {
      const 답파일 = path.join(폴더, `${접두사}-${b}.json`);
      const 파일있음 = fs.existsSync(답파일);
      const 답 = 파일있음 ? JSON읽기(답파일) : null;
      let 알수없는등급 = false;
      if (답?.답?.findings && Array.isArray(답.답.findings)) {
        for (const x of 답.답.findings) {
          const gm = /^\s*(P[0-3])\b/i.exec(String(x?.grade || ''));
          if (gm) {
            const 등급 = gm[1].toUpperCase();
            셈[등급]++;
            if (등급 === 'P0' || 등급 === 'P1') 큰.push(`${접두사}:${등급} ${x.location || ''} ${x.problem || x.summary || ''}`);
          } else {
            알수없는등급 = true;
          }
        }
      }
      const 정상 = !알수없는등급
        && 답?.상태 === '읽음' && 답.표식맞음 === true && Boolean(입력) && 답.입력sha256 === 입력
        && Array.isArray(답.빠진항목) && 답.빠진항목.length === 0
        && Array.isArray(답.검증오류) && 답.검증오류.length === 0
        && Array.isArray(답.답?.findings);
      if (정상) {
        읽음수++;
      } else {
        const sha일치 = !답?.입력sha256 || (Boolean(입력) && 답.입력sha256 === 입력);
        const 정식한도 = Boolean(파일있음 && sha일치 && 답?.차단증거 && 답.차단증거.종류 === '한도' && String(답.차단증거.원문 || '').startsWith(GPT한도생략문장));
        // GB12 / GC3: 앞 묶음에서 현재 입력 SHA의 정식 한도 증거가 확인된 경우 이후 미생성 파일(!파일있음)만 한도로 집계
        if (정식한도 || (!파일있음 && 한도수 > 0)) {
          한도수++;
        } else {
          그외실패 = true;
          실패까닭 ||= `${접두사} ${b} ${답?.상태 || (파일있음 ? '깨진답' : '답없음')}`;
        }
      }
    }
    const 모두읽음 = 읽음수 === 묶음들.length && 묶음들.length > 0;
    const 한도막힘 = !모두읽음 && !그외실패 && 한도수 > 0;
    if (!모두읽음 && !한도막힘 && 실행결과?.status !== 0 && !실패까닭) {
      실패까닭 = `${접두사} 종료 ${실행결과?.status ?? 실행결과?.error?.code}`;
    }
    return { 모두읽음, 한도막힘, 셈, 큰, 실패까닭 };
  };

  const GPT = 검수자읽기('GPT', GPT실행);
  const 카본 = 검수자읽기('아르곤', 카본실행);

  const 전체큰 = [...GPT.큰, ...카본.큰];
  if (전체큰.length > 0) {
    return { 통과: false, 고침탓: true, 이유: `교차 검수 P0·P1 ${전체큰.length}건`, 지적: 전체큰.slice(0, 5), GPT, 카본 };
  }

  const 승인 = GPT.모두읽음 || (GPT.한도막힘 && 카본.모두읽음);
  if (!승인) {
    return { 통과: false, 다시: true, 이유: `타사 검수 미완료(${[GPT.실패까닭, 카본.실패까닭].filter(Boolean).join(', ')})`, GPT, 카본 };
  }
  return { 통과: true, GPT, 카본 };
}

function 검수복사(검수폴더, 기록폴더) {
  try {
    const 곳 = path.join(기록폴더, '검수');
    fs.mkdirSync(곳, { recursive: true });
    let 수 = 0;
    for (const x of fs.readdirSync(검수폴더)) {
      if (/^(?:지적표\.(?:json|md)|묶음\.json|(?:GPT|아르곤)-[A-Z]\.json)$/.test(x)) {
        fs.copyFileSync(path.join(검수폴더, x), path.join(곳, x));
        수++;
      }
    }
    return 수 > 0;
  } catch { return false; }
}

/**
 * doc-diet 변경을 바로올리기 미리 보기 + 고정 시험·관련 시험 통과 + 최신 원격 정적 관문 재검증 후 빨리감기로만 올린다.
 */
function 안전올리기({ 공용, 루트, 사본, 시도폴더, 종류, 원천, 바탕blob, 후blob, 메시지, 기준날 = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10), 실행 = spawnSync, 자리잡기 = null, 받기 = true, 고르기 = null, 멈출까 = () => '', 밀기 = null, 밀기전 = () => true, 마감 = Infinity, 시계 = () => Date.now() }) {
  const 글 = (b) => String(b == null ? '' : b).trim();
  const 있나 = (rev) => spawnSync('git', ['cat-file', '-e', rev], { cwd: 공용, windowsHide: true }).status === 0;
  const 판blob = (cwd, rev, p) => 글(알림관문.git(cwd, ['rev-parse', `${rev}:${p}`]));
  const 품나 = (커밋, ref) => spawnSync('git', ['merge-base', '--is-ancestor', 커밋, ref], { cwd: 공용, windowsHide: true }).status === 0;
  const 앞질림꼴 = /^!\t[^\t]*:refs\/heads\/master\t\[rejected\] \((?:fetch first|non-fast-forward|stale info)\)/m;

  const 받아보기 = () => {
    if (받기) 알림관문.git(공용, ['fetch', '-q', 'origin', 'master'], { 한도ms: 300000 });
    return 글(알림관문.git(공용, ['rev-parse', '--verify', 'refs/remotes/origin/master^{commit}']));
  };
  const 바탕판정 = (O) => {
    for (const p of 원천) if (!있나(`${O}:${p}`) || 판blob(공용, O, p) !== 바탕blob[p]) return `고친 뒤 origin에서 바뀌었다: ${p}`;
    return '';
  };
  const 못 = (이유, 더 = {}) => ({ 결과: '못 올림', 이유: String(이유).slice(0, 300), ...더 });

  let O;
  try { O = 받아보기(); } catch (e) { return 못(`origin을 받지 못했다: ${String(e.message).slice(0, 160)}`, { 다시: true }); }
  const 처음 = 바탕판정(O);
  if (처음) return { 결과: '바탕 바뀜', 이유: 처음, 다시: true };

  const 작업본 = path.join(시도폴더, '올리기');
  const 글파일 = path.join(시도폴더, '커밋글.txt');
  if (fs.existsSync(작업본)) {
    return 못('올리기 작업 폴더가 이미 존재해 충돌을 피하려 중단한다', { 다시: true });
  }
  let 차례 = 0;
  let 작업본만듦 = false;
  try {
    fs.mkdirSync(시도폴더, { recursive: true });
    fs.writeFileSync(글파일, 메시지);
    알림관문.git(공용, ['worktree', 'add', '--no-checkout', '--detach', 작업본, O], { 한도ms: 300000 });
    작업본만듦 = true; // GB1: 실제 생성 이후에만 정리 책임 부여
    알림관문.git(작업본, ['sparse-checkout', 'set', '--no-cone', '--stdin'], { input: [...(종류.작업본꼴 || 알림올리기.작업본꼴)].join('\n') + '\n', 한도ms: 300000 });
    알림관문.git(작업본, ['read-tree', '-mu', 'HEAD'], { 한도ms: 1800000 });
    for (const p of 원천) {
      const sha = 글(알림관문.git(작업본, ['hash-object', '-w', '--no-filters', '--stdin'], { input: 알림관문.blob읽기(사본, 후blob[p]) }));
      if (sha !== 후blob[p]) return 못(`검수한 blob을 옮기지 못했다: ${p}`, { 다시: true });
    }

    for (차례 = 1; ; 차례++) {
      알림관문.git(작업본, ['reset', '-q', '--hard', O], { 한도ms: 900000 });
      for (const p of 원천) 알림관문.git(작업본, ['update-index', '--add', '--cacheinfo', `100644,${후blob[p]},${p}`]);
      알림관문.git(작업본, ['checkout', '--', ...원천]);
      알림관문.git(작업본, ['reset', '-q', '--', ...원천]);

      // GB2: 최신 원격 트리·물러난말 표 기준으로 정적 관문을 다시 검증한다
      const 최신관문 = 관문({ 사본: 작업본, 바탕: O, 바뀐: 알림관문.바뀐것(작업본, O), 기준날 });
      알림관문.git(작업본, ['reset', '-q', '--', ...원천]);
      if (!최신관문.통과) {
        return { 결과: '바탕 바뀜', 이유: `원격 갱신 뒤 정적 관문 재검사 실패: ${최신관문.까닭}`, 차례, 다시: true };
      }

      const r = 실행(process.execPath, [path.join(루트, 'tools', '바로올리기.js'), ...원천, '--저장소', 작업본, '-F', 글파일, '--json'],
        { cwd: 루트, env: 알림관문.올리기환경(), encoding: 'utf8', windowsHide: true, timeout: 20 * 60000, maxBuffer: 64 << 20 });
      let 판 = null;
      try { 판 = JSON.parse(String(r.stdout || '').trim()); } catch { /* 아래 걸림 */ }
      if (/^[0-9a-f]{40}$/.test(String(판?.원격머리 || '')) && 판.원격머리 !== O) {
        if (차례 >= 5 || 시계() >= 마감) return 못('원격이 계속 움직여 올리지 못했다', { 차례, 다시: true });
        O = 받아보기();
        const 또 = 바탕판정(O);
        if (또) return { 결과: '바탕 바뀜', 이유: 또, 차례, 다시: true };
        continue;
      }
      const 걸림 = 알림올리기.미리판정(판, O);
      if (걸림) return 못(`올리기 검사: ${걸림.까닭}`, 걸림.고침탓 ? { 차례 } : { 차례, 다시: true });
      const C = 판.머리;
      const 부모들 = 글(알림관문.git(작업본, ['rev-list', '--parents', '-n', '1', C])).split(/\s+/).filter(Boolean).slice(1);
      if (부모들.length !== 1 || 부모들[0] !== O) return 못('올릴 커밋 부모가 origin 최신과 일치하지 않는다', { 차례, 다시: true });
      const 바뀐 = 글(알림관문.git(작업본, ['diff', '--name-only', '--no-renames', '-z', O, C])).split('\0').filter(Boolean).sort();
      if (JSON.stringify(바뀐) !== JSON.stringify([...원천].sort())) return 못(`올릴 커밋에 다른 경로가 있다: ${바뀐.join(', ')}`, { 차례, 다시: true });
      if (!원천.every((p) => 판blob(작업본, C, p) === 후blob[p])) return 못('올릴 커밋 내용이 검수한 blob과 다르다', { 차례 });

      알림관문.git(작업본, ['reset', '-q', '--hard', C], { 한도ms: 900000 });
      let 고름;
      try {
        고름 = (고르기 || require(path.join(루트, 'tools', '관련시험.js')).고르기)({ root: 작업본, 바뀐: 원천, 받기: true });
      } catch (e) {
        return 못(`관련 시험을 고르지 못했다: ${String(e.message).slice(0, 160)}`, { 차례, 다시: true });
      }
      const 고름시험 = Array.isArray(고름?.시험) ? 고름.시험 : [];
      const 시험들 = [...new Set([...(종류.시험 || 고정시험), ...고름시험])];
      if (!시험들.length) return 못('실행할 시험이 하나도 없다', { 차례 });

      const 자리 = 자리잡기 ? 자리잡기() : null;
      if (자리 && 자리.번호 === null) return 못('시험 자리가 비지 않았다', { 차례, 다시: true });
      let 시험결과;
      try {
        const 남음 = 마감 - 시계();
        if (!(남음 > 60000)) return 못('작업 마감이 가까워 시험을 시작하지 않았다', { 차례, 다시: true });
        시험결과 = 알림관문.시험돌리기({ 사본: 작업본, 파일들: 시험들, env: 알림관문.올리기환경(), 한도ms: Math.min(30 * 60000, 남음) });
      } finally { 자리?.놓기?.(); }

      if (시험결과.시간넘김) return 못('관련 시험 시간이 넘겼다', { 차례, 다시: true });
      if (!시험결과.통과함) return 못(`관련 시험 실패(${시험결과.통과 ?? '?'}/${시험결과.시험 ?? '?'})`, { 차례 });

      const 멈춤 = 멈출까();
      if (멈춤) return 못(`도중에 ${멈춤}`, { 차례, 다시: true });
      if (시계() >= 마감) return 못('작업 마감으로 올리기 push를 중단했다', { 차례, 다시: true });
      if (!밀기전(C)) return 못('올릴 커밋을 기록하지 못했다', { 차례, 다시: true });
      if (시계() >= 마감) return 못('작업 마감으로 올리기 push를 중단했다', { 차례, 다시: true });

      const 민 = (밀기 || ((cwd, cur) => {
        const pr = spawnSync('git', ['push', '--porcelain', 'origin', `${cur}:refs/heads/master`], { cwd, encoding: 'utf8', windowsHide: true, timeout: 300000 });
        return { status: pr.status, 글: `${pr.stdout || ''}\n${pr.stderr || ''}` };
      }))(작업본, C);
      const 민글 = String(민?.글 || '');
      const 받음 = 민?.status === 0 && new RegExp(`^[ +*=]\\t${C}:refs/heads/master\\t`, 'm').test(민글);
      let 품음 = false;
      try { 받아보기(); 품음 = 품나(C, 'refs/remotes/origin/master'); } catch { 품음 = false; }
      if (받음 || 품음) return { 결과: '올림', 커밋: C, 바이트같음: true, 차례, 시험: 시험결과 };
      if (!앞질림꼴.test(민글)) return 못(`push 실패(종료 ${민?.status ?? '?'})`, { 차례, 다시: true });
      if (차례 >= 5) return 못('원격이 계속 앞질러 올리지 못했다', { 차례, 다시: true });
      O = 받아보기();
      const 또 = 바탕판정(O);
      if (또) return { 결과: '바탕 바뀜', 이유: 또, 차례, 다시: true };
    }
  } catch (e) {
    return 못(`올리기 오류: ${String(e.message).slice(0, 180)}`, { 차례, 다시: true });
  } finally {
    if (작업본만듦) {
      try { 알림관문.git(공용, ['worktree', 'remove', '--force', 작업본], { 한도ms: 300000 }); } catch { /* 다음 회차가 치움 */ }
      try { fs.rmSync(작업본, { recursive: true, force: true, maxRetries: 3 }); } catch { /* 다음 회차가 치움 */ }
    }
  }
}

/**
 * 대상 커밋의 모든 변경 경로가 반영 커밋 이후 원격에서 변경되지 않았는지 확인한다(A-8 통합 도우미).
 */
function 대상원격변경여부(작업본, 대상커밋, 원격판, 대상경로들) {
  const st = spawnSync('git', ['diff', '--quiet', 대상커밋, 원격판, '--', ...대상경로들], { cwd: 작업본, windowsHide: true }).status;
  return st !== 0;
}

/**
 * 자동 올림 커밋을 미리 보기·고정 시험 통과 후 안전하게 되돌린다.
 */
function 안전되돌리기({ 공용, 루트, 대상커밋, 시도폴더, 까닭, 실행 = spawnSync, 자리잡기 = null, 고르기 = null, 받기 = true, 멈출까 = () => '', 밀기 = null, 밀기전 = () => true, 마른실행 = false, 마감 = Infinity, 시계 = () => Date.now() }) {
  const 글 = (b) => String(b == null ? '' : b).trim();
  const 앞질림꼴 = /^!\t[^\t]*:refs\/heads\/master\t\[rejected\] \((?:fetch first|non-fast-forward|stale info)\)/m;
  const 품나 = (커밋, ref) => spawnSync('git', ['merge-base', '--is-ancestor', 커밋, ref], { cwd: 공용, windowsHide: true }).status === 0;
  const 받아보기 = () => {
    if (받기) 알림관문.git(공용, ['fetch', '-q', 'origin', 'master'], { 한도ms: 300000 });
    return 글(알림관문.git(공용, ['rev-parse', '--verify', 'refs/remotes/origin/master^{commit}']));
  };
  if (!/^[0-9a-f]{40}$/.test(String(대상커밋 || ''))) {
    return { 결과: '실패', 이유: '되돌릴 커밋 SHA가 올바르지 않다' };
  }
  let O;
  try { O = 받아보기(); } catch (e) { return { 결과: '실패', 이유: `origin을 받지 못했다: ${String(e.message).slice(0, 150)}` }; }
  if (!품나(대상커밋, O)) {
    return { 결과: '실패', 이유: '되돌릴 커밋이 현재 origin/master 이력의 조상이 아니다' };
  }
  const 작업본 = path.join(시도폴더, '되돌리기');
  const 글파일 = path.join(시도폴더, '되돌리기글.txt');
  if (fs.existsSync(작업본)) {
    return { 결과: '실패', 이유: '되돌리기 작업 폴더가 이미 존재해 충돌을 피하려 중단한다' };
  }
  let 작업본만듦 = false;
  try {
    fs.mkdirSync(시도폴더, { recursive: true });
    알림관문.git(공용, ['worktree', 'add', '--no-checkout', '--detach', 작업본, O], { 한도ms: 300000 });
    작업본만듦 = true; // GB1: 실제 생성 이후에만 정리 책임 부여
    알림관문.git(작업본, ['sparse-checkout', 'set', '--no-cone', '--stdin'], { input: 알림올리기.작업본꼴.join('\n') + '\n', 한도ms: 300000 });
    알림관문.git(작업본, ['read-tree', '-mu', 'HEAD'], { 한도ms: 1800000 });

    const 원래바뀐 = 글(알림관문.git(작업본, ['diff-tree', '--no-commit-id', '--name-only', '-r', '-z', 대상커밋])).split('\0').filter(Boolean);

    for (let 차례 = 1; ; 차례++) {
      알림관문.git(작업본, ['reset', '-q', '--hard', O], { 한도ms: 900000 });
      if (원래바뀐.length && 대상원격변경여부(작업본, 대상커밋, O, 원래바뀐)) {
        return { 결과: '실패', 이유: '되돌릴 대상 파일이 반영 커밋 이후 원격에서 이미 변경되었다' };
      }
      const rev = spawnSync('git', ['revert', '--no-commit', 대상커밋], { cwd: 작업본, encoding: 'utf8', windowsHide: true, timeout: 120000 });
      if (rev.status !== 0) {
        return { 결과: '실패', 이유: `자동 되돌리기 충돌 또는 오류: ${글(rev.stderr).slice(0, 160)}` };
      }
      const 바뀐 = 글(알림관문.git(작업본, ['diff', '--cached', '--name-only', '--no-renames', '-z'])).split('\0').filter(Boolean);
      const 대상경로들 = [...new Set([...바뀐, ...원래바뀐])];
      if (!바뀐.length || !대상경로들.length) return { 결과: '실패', 이유: '되돌릴 변경이 이미 없다' };
      알림관문.git(작업본, ['reset', '-q', 'HEAD']);
      if (대상원격변경여부(작업본, 대상커밋, O, 대상경로들)) {
        return { 결과: '실패', 이유: '되돌릴 대상 파일이 반영 커밋 이후 원격에서 이미 변경되었다' };
      }

      const 메시지 = [
        `revert(자기개선): 자동 되돌리기(${대상커밋.slice(0, 8)})`,
        '',
        `- 사유: ${까닭}`,
        '',
        `This reverts commit ${대상커밋}.`,
        '',
      ].join('\n');
      fs.writeFileSync(글파일, 메시지);

      if (마른실행) {
        return { 결과: '마른실행', 바뀐, 메시지 };
      }

      const r = 실행(process.execPath, [path.join(루트, 'tools', '바로올리기.js'), ...바뀐, '--저장소', 작업본, '-F', 글파일, '--json'],
        { cwd: 루트, env: 알림관문.올리기환경(), encoding: 'utf8', windowsHide: true, timeout: 20 * 60000, maxBuffer: 64 << 20 });
      let 판 = null;
      try { 판 = JSON.parse(String(r.stdout || '').trim()); } catch { /* 아래 */ }
      if (/^[0-9a-f]{40}$/.test(String(판?.원격머리 || '')) && 판.원격머리 !== O) {
        if (차례 >= 3) return { 결과: '실패', 이유: '되돌리기 중 원격이 계속 움직여 반영하지 못했다' };
        const 새O = 받아보기();
        if (!품나(대상커밋, 새O)) {
          return { 결과: '실패', 이유: '원격 이력이 바뀌어 되돌릴 커밋이 더 이상 origin/master의 조상이 아니다' };
        }
        if (대상원격변경여부(작업본, 대상커밋, 새O, 대상경로들)) {
          return { 결과: '실패', 이유: '원격에서 대상 파일이 이미 바뀌어 되돌리기를 중단했다' };
        }
        O = 새O;
        continue;
      }
      const 걸림 = 알림올리기.미리판정(판, O);
      if (걸림) return { 결과: '실패', 이유: `되돌리기 미리 보기 실패: ${걸림.까닭}` };
      const C = 판.머리;
      알림관문.git(작업본, ['reset', '-q', '--hard', C], { 한도ms: 900000 });

      let 고름시험 = [];
      try {
        const 고름 = (고르기 || require(path.join(루트, 'tools', '관련시험.js')).고르기)({ root: 작업본, 바뀐, 받기: true });
        if (Array.isArray(고름?.시험)) 고름시험 = 고름.시험;
      } catch (e) {
        return { 결과: '실패', 이유: `되돌리기 관련 시험을 고르지 못했다: ${String(e.message).slice(0, 150)}` };
      }
      const 시험들 = [...new Set([...고정시험, ...고름시험])];
      const 자리 = 자리잡기 ? 자리잡기() : null;
      if (자리 && 자리.번호 === null) return { 결과: '중단', 이유: '되돌리기 시험 자리가 비지 않았다' };
      let 시험결과;
      try {
        const 남음 = 마감 - 시계();
        if (!(남음 > 60000)) return { 결과: '중단', 이유: '작업 마감이 가까워 되돌리기 시험을 시작하지 않았다' };
        시험결과 = 알림관문.시험돌리기({ 사본: 작업본, 파일들: 시험들, env: 알림관문.올리기환경(), 한도ms: Math.min(30 * 60000, 남음) });
      } finally { 자리?.놓기?.(); }
      if (시험결과.시간넘김) return { 결과: '중단', 이유: '되돌리기 시험 시간이 넘겼다' };
      if (!시험결과.통과함) return { 결과: '실패', 이유: `되돌리기 판 시험 실패(${시험결과.통과 ?? '?'}/${시험결과.시험 ?? '?'})` };

      const 멈춤 = 멈출까();
      if (멈춤) return { 결과: '중단', 이유: `되돌리기 중 ${멈춤}` };
      if (시계() >= 마감) return { 결과: '중단', 이유: '작업 마감으로 되돌리기 push를 중단했다' };
      if (!밀기전(C)) return { 결과: '실패', 이유: '되돌릴 커밋을 기록하지 못했다' };
      if (시계() >= 마감) return { 결과: '중단', 이유: '작업 마감으로 되돌리기 push를 중단했다' };
      const 민 = (밀기 || ((cwd, cur) => {
        const pr = spawnSync('git', ['push', '--porcelain', 'origin', `${cur}:refs/heads/master`], { cwd, encoding: 'utf8', windowsHide: true, timeout: 300000 });
        return { status: pr.status, 글: `${pr.stdout || ''}\n${pr.stderr || ''}` };
      }))(작업본, C);
      const 민글 = String(민?.글 || '');
      const 받음 = 민?.status === 0 && new RegExp(`^[ +*=]\\t${C}:refs/heads/master\\t`, 'm').test(민글);
      let 품음 = false;
      try { 받아보기(); 품음 = 품나(C, 'refs/remotes/origin/master'); } catch { 품음 = false; }
      if (받음 || 품음) return { 결과: '되돌림', 커밋: C, 대상커밋 };
      if (!앞질림꼴.test(민글) || 차례 >= 3) {
        return { 결과: '실패', 이유: `되돌리기 push 실패(종료 ${민?.status ?? '?'})` };
      }
      const 새O = 받아보기();
      if (!품나(대상커밋, 새O)) {
        return { 결과: '실패', 이유: '원격 이력이 바뀌어 되돌릴 커밋이 더 이상 origin/master의 조상이 아니다' };
      }
      if (대상원격변경여부(작업본, 대상커밋, 새O, 대상경로들)) {
        return { 결과: '실패', 이유: '원격에서 대상 파일이 이미 바뀌어 되돌리기를 중단했다' };
      }
      O = 새O;
    }
  } catch (e) {
    return { 결과: '실패', 이유: `되돌리기 예외: ${String(e.message).slice(0, 160)}` };
  } finally {
    if (작업본만듦) {
      try { 알림관문.git(공용, ['worktree', 'remove', '--force', 작업본], { 한도ms: 300000 }); } catch { /* 정리 */ }
      try { fs.rmSync(작업본, { recursive: true, force: true, maxRetries: 3 }); } catch { /* 정리 */ }
    }
  }
}

module.exports = {
  한도,
  고정시험,
  허용경로식,
  종류표,
  의무금지낱말,
  현행유지낱말,
  의무현행포함,
  불변인가,
  관문,
  교차검수,
  검수복사,
  안전올리기,
  안전되돌리기,
  앵커와제목,
  만료범위인가,
  만료구간들,
  문서구획나누기,
  코드블록밖줄들,
  문서군살점검,
  문단중복정보,
  경로존재하나,
  트리폴더집합만들기,
  물러난표읽기,
};
