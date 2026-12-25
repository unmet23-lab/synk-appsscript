'use strict';

// 자기 검수 차단. 편집, 대본, 카피에 참여한 모델은 그 영상을 판정하는 눈이 되지 못한다(2026-12-07부터 회사가 아니라 모델로 가른다).
// tools/미학맹검.js가 어느 눈에게 물을지 정할 때 쓰고, tools/최상급대조.py에 같은 규칙이 파이썬으로 있다. 둘은 tests/fixtures/영상모델판정.json으로 함께 시험한다.
const fs = require('node:fs');
const path = require('node:path');

const 타사교차부터 = '20261201';
const MODEL_CROSS_FROM = '20261207';
const 컨셉주전경로 = path.join(__dirname, '..', '..', 'docs', '마케팅', '제작양식', '영상양식', '컨셉주전.json');
const 기록이름 = '미학맹검.json';
const 대체이름 = '미학맹검_대체.json';
// 카본이 막혔을 때 대신 보는 눈, 차례대로
const 대체눈 = ['gpt', 'opus'];
const 뺀눈 = {
  fable: 'Fable은 언어 교정 몫이라 시각 대체에서 뺀다(11-10 설계 18 — 11-08 눈가림 기각 3/8)',
  그록: '그록은 디자인 눈이 무르다(11-08 눈가림 기각 0/8)',
  grok: '그록은 디자인 눈이 무르다(11-08 눈가림 기각 0/8)',
};

const 읽기 = (f) => { try { return JSON.parse(fs.readFileSync(f, 'utf8').replace(/^\uFEFF/, '')); } catch { return null; } };
const 배열 = (x) => (Array.isArray(x) ? x : []);
// 복합 문자열("네온 + 제미나이", "네온과 제미나이", "카본 + 오푸스 5.6")은 구분자로 쪼개 조각마다 분류해,
// 명시 모델이 함께 적힌 모델 미상 표기를 가리지 않게 한다.
// 주의: 코드 검수(검수묶음.mjs)의 --작성자 Gemini는 Antigravity 네온 메인을 뜻하지만, 영상 관문의 모델 미상 'gemini'는 안전하게 카본 간주(차단)한다.
const 영문토큰들 = (s) => {
  const out = new Set();
  for (const m of s.matchAll(/[a-z]+[0-9]*/g)) {
    const t = m[0];
    out.add(t);
    const base = t.replace(/[0-9]+$/, '');
    if (base && !['o', 'sol'].includes(base)) out.add(base);
  }
  return out;
};
const 복합구분식 = /[+,/·&;|\r\n]+|\s*(?:→|->|=>)\s*|\s+-\s+|\s+(?:및|와|과|그리고|and|이랑|하고)\s+|(?<=[가-힣a-zA-Z0-9)])(?:와|과|이랑|하고)\s+/i;
function 조각모델들(조각) {
  const s = String(조각 || '').trim().toLowerCase();
  const out = new Set();
  if (!s) return out;
  const toks = 영문토큰들(s);
  let gemini명시 = false;
  if (toks.has('carbon') || toks.has('argon') || /(?:카본|아르곤)/.test(s)) {
    out.add('gemini-carbon');
    gemini명시 = true;
  }
  if (toks.has('neon') || /네온/.test(s)) {
    out.add('gemini-neon');
    gemini명시 = true;
  }
  if (['gpt', 'codex', 'openai', 'chatgpt', 'sol', 'astra', 'o1', 'o3', 'o4'].some((k) => toks.has(k)) || /(?:오픈에이아이|코덱스|아스트라|챗?지피티)/.test(s)) {
    out.add('gpt');
  }
  if (['claude', 'opus', 'fable', 'sonnet', 'haiku', 'anthropic'].some((k) => toks.has(k)) || /(?:클로드|오푸스|오퍼스|페이블|소넷|하이쿠|앤트로픽)/.test(s)) {
    out.add('claude');
  }
  // 명시된 제미나이 모델이 없는 조각에서 제미나이·플래시 표기는 모델 미상(gemini-unknown)으로 보존한다.
  // 단, 실행 도구명(agy · antigravity)은 다른 명시 모델이 없는 단독 표기일 때만 모델 미상 제미나이로 본다(예: 'Opus (Antigravity CLI)' → claude, 'Opus + Antigravity' → claude + gemini-unknown).
  if (!gemini명시 && (['gemini', 'flash', 'google'].some((k) => toks.has(k)) || /(?:제미나이|플래시)/.test(s))) {
    out.add('gemini-unknown');
  } else if (!out.size && (toks.has('agy') || toks.has('antigravity'))) {
    out.add('gemini-unknown');
  }
  return out;
}
function 문자열모델들(글) {
  const 원문 = String(글 || '').trim();
  const out = new Set();
  if (!원문) return out;
  for (const 조각 of 원문.split(복합구분식)) {
    for (const m of 조각모델들(조각)) out.add(m);
  }
  return out;
}
function 모델들뽑기(값) {
  const 목록 = Array.isArray(값) ? 값 : (typeof 값 === 'string' && 값.trim() ? [값] : []);
  const out = new Set();
  for (const 항목 of 목록) for (const m of 문자열모델들(항목)) out.add(m);
  return out;
}
function 문자열회사들(글) {
  const out = new Set();
  for (const m of 문자열모델들(글)) out.add(m.startsWith('gemini') ? 'gemini' : m);
  return out;
}
function 회사들뽑기(값) {
  const 목록 = Array.isArray(값) ? 값 : (typeof 값 === 'string' && 값.trim() ? [값] : []);
  const out = new Set();
  for (const 항목 of 목록) for (const c of 문자열회사들(항목)) out.add(c);
  return out;
}
function 눈회사(누가) {
  const 뽑음 = [...문자열회사들(누가)];
  return 뽑음.length === 1 ? 뽑음[0] : null;
}
function 눈모델(누가) {
  const 뽑음 = [...문자열모델들(누가)];
  return 뽑음.length === 1 ? 뽑음[0] : null;
}
function 단일모델차단됨(m, 참여모델) {
  if (m === 'gemini-carbon') return 참여모델.has('gemini-carbon') || 참여모델.has('gemini-unknown') || 참여모델.has('gemini');
  if (m === 'gemini-neon') return 참여모델.has('gemini-neon') || 참여모델.has('gemini-unknown') || 참여모델.has('gemini');
  if (m === 'gemini-unknown') return 참여모델.has('gemini-carbon') || 참여모델.has('gemini-neon') || 참여모델.has('gemini-unknown') || 참여모델.has('gemini');
  return 참여모델.has(m);
}
function 눈차단됨(누가, 참여모델) {
  if (!참여모델 || !참여모델.size) return false;
  // 모델과 실행 도구명이 함께 적힌 경우(예: 'Opus (Antigravity CLI)')도 fail-closed로 하나라도 겹치면 차단한다.
  const 뽑음 = [...문자열모델들(누가)];
  if (!뽑음.length) return false;
  return 뽑음.some((m) => 단일모델차단됨(m, 참여모델));
}
function 편날짜(dir, 컷표) {
  const 폴더이름 = dir ? path.basename(path.resolve(dir)) : '';
  const m = /(20\d{6})$/.exec(폴더이름);
  if (m) return m[1];
  const 만든날 = String(컷표?.편?.만든날 || '').replace(/\D/g, '').slice(0, 8);
  return /^20\d{6}$/.test(만든날) ? 만든날 : '';
}
const 추론수준조각 = /^(?:minimal|low|medium|high|xhigh|ultra|max|높음|보통|낮음)$/i;
function 괄호밖나누기(s) {
  const 조각들 = [];
  let cur = '', depth = 0, i = 0;
  const 단어구분 = /^\s+(?:및|그리고|and)\s+/i;
  while (i < s.length) {
    const ch = s[i];
    if (ch === '(' || ch === '（') { depth++; cur += ch; i++; continue; }
    if (ch === ')' || ch === '）') { if (depth > 0) depth--; cur += ch; i++; continue; }
    if (depth === 0) {
      if (',+/·→'.includes(ch)) {
        if (cur.trim()) 조각들.push(cur.trim());
        cur = ''; i++; continue;
      }
      if (ch === '-' && s[i + 1] === '>') {
        if (cur.trim()) 조각들.push(cur.trim());
        cur = ''; i += 2; continue;
      }
      if (/\s/.test(ch)) {
        const wm = 단어구분.exec(s.slice(i));
        if (wm) {
          if (cur.trim()) 조각들.push(cur.trim());
          cur = ''; i += wm[0].length; continue;
        }
      }
    }
    cur += ch; i++;
  }
  if (cur.trim()) 조각들.push(cur.trim());
  return 조각들;
}
function 미확인항목있음(값) {
  if (값 == null) return false;
  if (Array.isArray(값)) {
    // 빈 배열([])은 미지정(하위 컷·컨셉 상속 허용)으로 보고, 비어 있지 않은 배열에 미식별 항목(['네온', '미정'] · [''])이 섞인 경우만 명시 미확인으로 본다.
    if (!값.length) return false;
    return 값.some((el) => {
      if (el == null) return true;
      if (typeof el === 'string') return !el.trim() || !문자열모델들(el).size || 미확인항목있음(el);
      return !모델들뽑기(el).size;
    });
  }
  if (typeof 값 === 'string') {
    const s = 값.trim();
    if (!s) return false;
    if (!문자열모델들(s).size) return true;
    const 조각들 = 괄호밖나누기(s);
    if (조각들.length > 1) return 조각들.some((p) => !추론수준조각.test(p) && !문자열모델들(p).size);
    return false;
  }
  return !모델들뽑기(값).size;
}
function 편집참여확인(bundle) {
  const dir = bundle?.dir ? path.resolve(bundle.dir) : null;
  const 디스크준비 = dir ? 읽기(path.join(dir, '게시', '준비.json')) : null;
  const 컷표 = dir ? 읽기(path.join(dir, '컷표.json')) : null;
  // 1) 편 단위 편집주전과 컷별 편집주전을 구분한다. 빈 컷(상속 가능)과 명시 미확인(['네온', '미정'] · 깨진 컷, 상속 불가)을 분리한다(Q6 · Q17).
  const 편원본들 = [bundle?.prep?.편집주전, 디스크준비?.편집주전, 컷표?.편?.편집주전];
  const 편미확인있음 = 편원본들.some((v) => v != null && (Array.isArray(v) ? v.length > 0 : (typeof v !== 'string' || v.trim() !== '')) && 미확인항목있음(v));
  const 편명시 = new Set([
    ...모델들뽑기(bundle?.prep?.편집주전),
    ...모델들뽑기(디스크준비?.편집주전),
    ...모델들뽑기(컷표?.편?.편집주전),
  ]);
  const 원본컷들 = 배열(컷표?.컷);
  const 컷편집들 = [];
  let 빈컷있음 = false;
  let 컷미확인있음 = false;
  for (const c of 원본컷들) {
    if (!c || typeof c !== 'object' || Array.isArray(c)) { 컷미확인있음 = true; continue; }
    const 원본 = c.편집주전;
    const 비어있음 = 원본 == null || (typeof 원본 === 'string' && !원본.trim()) || (Array.isArray(원본) && !원본.length);
    if (비어있음) { 빈컷있음 = true; continue; }
    const ms = [...모델들뽑기(원본)];
    if (ms.length) 컷편집들.push(...ms);
    if (!ms.length || 미확인항목있음(원본)) 컷미확인있음 = true;
  }
  const 합 = new Set([...편명시, ...컷편집들]);
  const 날짜 = 편날짜(dir, 컷표);
  const 엄격대상 = !날짜 || 날짜 >= 타사교차부터;
  // 2) 편 단위 편집주전이 없고(또는 일부 컷이 비어) 컨셉 기본값이 남아 있을 때만 컨셉주전.json을 합친다.
  const 컨셉폴백필요 = !편명시.size && (!컷편집들.length || 빈컷있음);
  const 컨셉추가 = new Set();
  if (컨셉폴백필요) {
    const 컨셉 = String(컷표?.컨셉 || '').trim();
    if (엄격대상 && 컨셉) {
      const 사전 = 읽기(컨셉주전경로);
      for (const m of 모델들뽑기(사전?.컨셉?.[컨셉]?.편집참여)) { 컨셉추가.add(m); 합.add(m); }
    }
  }
  // 3) 대본·카피·전반 콘티에 카본(또는 모델 미상 gemini)이 개입한 경우 카본 자기 검수를 막는다.
  const 전반원본들 = [
    bundle?.prep?.대본작성자, bundle?.prep?.카피작성자,
    디스크준비?.대본작성자, 디스크준비?.카피작성자,
    컷표?.편?.전반주전, 컷표?.편?.지시문작성자,
  ];
  const 전반값있음 = 전반원본들.some((v) => v != null && (Array.isArray(v) ? v.length > 0 : String(v).trim() !== ''));
  const 전반카본후보 = new Set(전반원본들.flatMap((v) => [...모델들뽑기(v)]));
  if (전반카본후보.has('gemini-carbon')) 합.add('gemini-carbon');
  if (전반카본후보.has('gemini-unknown')) 합.add('gemini-unknown');
  const 명시미확인있음 = 편미확인있음 || 컷미확인있음;
  const 신규편무기재 = Boolean(날짜 && 날짜 >= MODEL_CROSS_FROM);
  const 미확인컷 = 명시미확인있음 || (!편명시.size && !컨셉추가.size && (빈컷있음 || (!컷편집들.length && (Boolean(컷표) || 전반값있음 || 신규편무기재))));
  return { 참여: 합, 미확인컷, 엄격대상, 날짜 };
}
function 편집참여모델들(bundle) {
  const { 참여, 미확인컷, 엄격대상 } = 편집참여확인(bundle);
  if (미확인컷 && 엄격대상) return new Set();
  return 참여;
}
function 편집참여회사들(bundle) {
  const out = new Set();
  for (const m of 편집참여모델들(bundle)) out.add(m.startsWith('gemini') ? 'gemini' : m);
  return out;
}
const 미확인컷차단인가 = (정보) => Boolean(정보.미확인컷 && 정보.엄격대상);
/** 카본이 편집, 대본, 카피에 참여했거나 누가 편집했는지 모르는 컷이 남은 편이면 카본에게 묻지 않는다 */
function 카본편집인가(bundle) {
  const 정보 = 편집참여확인(bundle);
  return 눈차단됨('아르곤', 정보.참여) || 미확인컷차단인가(정보);
}

module.exports = { 카본편집인가, 미확인컷차단인가, 편집참여확인, 편집참여모델들, 편집참여회사들, 문자열모델들, 모델들뽑기, 눈모델, 눈차단됨, 눈회사, 회사들뽑기, MODEL_CROSS_FROM, 대체눈, 뺀눈, 기록이름, 대체이름 };
