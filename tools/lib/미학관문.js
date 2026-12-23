'use strict';

// 11-12 막음 → 권고(유호님이 효율 고침은 묻지 않고 진행하라고 하심): 9일 맹검 1,133컷 가운데 통과 17컷(1.5%), 기각이 있어도 22편이 「맹검판단」 글로 나갔고, 편마다 평균 다섯 번
// 다시 돌려 점수는 1~2점 올랐다 — 막는 힘 없이 다시 돌리는 시간만 들었다. 이제 기본은 권고: aestheticBlock은 늘 null, aestheticFindings는 확인할 것만
// (기록 없음 한 줄 · 기각 · 고쳐서 냄 목록) 내고 고친 뒤 다시 맹검하지 않는다. 아래 옛 막음은 SYNK_미학관문=막음일 때만 돈다(되돌리기 · 옛 시험용, 불릴 때 읽는다).
//
// ⑱ 미학 맹검 관문(11-08 유호님 「내 피드백도 … 검수, 검토작업에 적용해줬으면 해」) — 올리기 전 검사(tools/올리기전검사.js)와
// 예약 큐(tools/예약큐.js — 14시 「오늘 편 게시」가 이것으로 걸 편을 고른다)가 같이 쓴다. 매시 도는 예약 큐 알림이 무거운 검사 도구를
// 불러오지 않게 판정만 여기에 둔다(fs · path · 게시글규칙만 부른다). th-post.mjs(스레드 21시)의 `맹검막음`은 이 판정의 짧은 판이다.
//
// 보여 드리기 · 게시 전에 대표 프레임 · 카드(또는 핵심 순간 띠)를 tools/미학맹검.js(카본 그림 맹검)로 보고 그 결과를 편 폴더
// 게시/미학맹검.json에 둔다(--편 <편 폴더>). 11-08부터 모든 편에 묻는다 — 만든 날 상관없이. 맹검 뒤 영상이 바뀌었거나 「기각」이면
// 고칠 것 — 고쳐 다시 맹검하거나, 그래도 낼 까닭(빈 날 없음 등)을 준비.json 「맹검판단」에 적으면 확인할 것으로 내린다.
//
// 11-10 「LAB 하루 두 편」 설계 18(docs/마케팅/LAB_하루두편_설계_20261110/README.md): 카본이 막혀 답을 못 받은 화면은
// 「맹검못함」 · 「맹검판단」 글만으로 넘기지 않는다(11-09 15:34~20:00 카본 줄이 막힌 동안 LAB 세 편이 판정 없이 지났다).
//   ① 막힌 증거 — 미학맹검.js가 남기는 「막힘」(묶음마다 꼴 · 보낸 시각 · 거절 첫 줄 · 줄 끈 때)이 게시/미학맹검.json에 있어야 하고
//   ② 대체 눈의 결과 파일 — 게시/미학맹검_대체.json(`node tools/미학맹검.js … --편 <편> --눈 gpt|opus`)이 카본이 못 본 화면을 덮어야
//      확인할 것으로 내린다. 대체 순서는 카본 → GPT(11-08 눈가림 기각 사례로 적중을 먼저 쟀다) → Claude Opus(세션 하위 에이전트).
//      Fable은 언어 교정 몫이라 시각 대체에서 뺀다. 셋 다 막히면 예비편으로 바꾼다 — 「맹검못함」으로 통과하지 않는다.
// 11-11(Fable 5.2 P1-4): 다시 맹검할 때 이번 목록에 없는 지난 화면은 미학맹검.js가 「이번에 안 봄」으로 옛 판정 그대로 남긴다 — 낱장이라 여기서
// 그대로 기각 · 답 빠짐으로 본다. 정말 뺀 컷(「뺌」)과 같은 그림을 다시 물어 기각이 바뀐 컷(낱장 「앞판정」)은 확인할 것(aesthetic-history)으로 보인다.
// 맹검한 영상을 기록에 적은 판(「영상」 칸 — --영상으로 띠를 만든 판)은 그 영상만 바뀜을 본다: 언어판은 동결한 원본의 맹검을 따르고
// (설계 17 · 20), 언어판 조판은 글자 검사가 본다. 「영상」 칸이 없는 옛 판은 예전처럼 편의 모든 영상을 본다.
const fs = require('node:fs');
const path = require('node:path');
const { FIX, LOOK } = require('./게시글규칙.js');

const AESTHETIC_FROM = '20261108'; // 관문을 건 날(기록용 — 날짜로 거르지 않는다)
const 타사교차부터 = '20261201';
const 컨셉주전경로 = path.join(__dirname, '..', '..', 'docs', '마케팅', '제작양식', '영상양식', '컨셉주전.json');
const 기록이름 = '미학맹검.json';
const 대체이름 = '미학맹검_대체.json';
// 시각 대체 눈 — 순서대로. 이 밖의 눈(Fable · 그록 …)이 쓴 대체 결과는 받지 않는다.
const 대체눈 = ['gpt', 'opus'];
const 눈이름 = { 아르곤: '카본', gpt: 'GPT', opus: 'Claude Opus' };
const 뺀눈 = {
  fable: 'Fable은 언어 교정 몫이라 시각 대체에서 뺀다(11-10 설계 18 — 11-08 눈가림 기각 3/8)',
  그록: '그록은 디자인 눈이 무르다(11-08 눈가림 기각 0/8)',
  grok: '그록은 디자인 눈이 무르다(11-08 눈가림 기각 0/8)',
};
// 막힌 증거의 꼴 — 미학맹검.js 막힘읽기()가 쓴다
const 막힘꼴 = ['거절', '답 없음', '안 보내짐', '보내기 실패', '줄 꺼짐', '계정 없음', '한도', '부르기 실패'];

const 읽기 = (f) => { try { return JSON.parse(fs.readFileSync(f, 'utf8').replace(/^\uFEFF/, '')); } catch { return null; } };
const 바뀐때 = (f) => { try { return fs.statSync(f).mtimeMs; } catch { return 0; } };
const 만든때of = (기록, 파일) => Date.parse(기록?.만든때 || '') || 바뀐때(파일);
const 배열 = (x) => (Array.isArray(x) ? x : []);
// 2026-12-07 개편: 같은 회사 금지가 아니라 같은 모델 자기 검수 금지다.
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
const MODEL_CROSS_FROM = '20261207';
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
const 카본편집확인 = (정보) => 눈차단됨('아르곤', 정보.참여);
const 미확인컷차단인가 = (정보) => Boolean(정보.미확인컷 && 정보.엄격대상);
// 개편 전(2026-12-07 이전) 네온 편집 편은 당시 같은 회사 규칙으로 전체 타사 최종 맹검(S, !S.앞눈)을 받았으므로
// 유효한 최신 타사 최종 기록(S)이 있을 때만 콘티 단계의 옛 카본 기록(P)을 되살리거나 aesthetic-order로 막지 않는다(GB1 · Q6).
const 유효판정들 = new Set(['그대로 냄', '고쳐서 냄', '기각']);
function 구판네온대체인가(정보, P, P파일, S, S파일) {
  if (카본편집확인(정보) || 미확인컷차단인가(정보)) return false;
  if (!정보.참여.has('gemini-neon') || !(정보.날짜 && 정보.날짜 < MODEL_CROSS_FROM)) return false;
  if (!S || S.앞눈) return false;
  const S눈 = String(S.눈 || '').toLowerCase();
  if (!대체눈.includes(S눈) || 눈차단됨(S눈, 정보.참여)) return false;
  const S낱장 = 배열(S.낱장);
  if (!S낱장.length) return false;
  if (!P) return true;
  if (S눈 === 'gpt' && !(S.적중 && typeof S.적중 === 'object')) return false;
  if (배열(S.빠짐).length) return false;
  // D1: 막힘 항목이나 유효 판정이 없는 미완성 대체 기록은 기존 카본 기록을 덮지 않는다.
  if (S낱장.some((x) => !x || 막힘됨(x) || !유효판정들.has(x.판정))) return false;
  const P영상있음 = 배열(P.영상).length > 0;
  const S영상있음 = 배열(S.영상).length > 0;
  if (P영상있음 && !S영상있음) return false;
  // GD3 · Q7: 둘 다 최종 영상을 본 기록이면 동일 영상 여부와 카본 기각 컷의 실제 재검수 매핑을 확인한다(미매핑 기각은 보존).
  if (P영상있음 && S영상있음) {
    const P기각 = 배열(P.낱장).filter((x) => x && x.판정 === '기각');
    if (P기각.length) {
      const 원본P영상 = 배열(P.영상), 원본S영상 = 배열(S.영상);
      const 영상객체인가 = (v) => Boolean(v && typeof v === 'object' && !Array.isArray(v) && (v.해시 || v.파일 || v.이름));
      const P영상 = 원본P영상.filter(영상객체인가), S영상 = 원본S영상.filter(영상객체인가);
      if (!P영상.length || !S영상.length) return false;
      const 경로정규화 = (s) => String(s || '').trim().replace(/\\/g, '/');
      const 유일찾기 = (목록, fn) => { const ms = 목록.filter(fn); return ms.length === 1 ? ms[0] : null; };
      const 같은영상 = (a, b) => {
        if (a.해시 || b.해시) return Boolean(a.해시 && b.해시 && a.해시 === b.해시);
        return 경로정규화(a.파일 || a.이름) === 경로정규화(b.파일 || b.이름)
          && Number.isFinite(a.크기) && Number.isFinite(b.크기) && a.크기 === b.크기;
      };
      const 화면영상찾기 = (기록, 번호, 원본영상들, 영상들) => {
        const h = 배열(기록?.화면).find((x) => x && String(x.번호) === String(번호));
        const 참조 = h?.영상;
        if (참조 != null) {
          if (typeof 참조 === 'object' && !Array.isArray(참조)) {
            if (참조.해시) return 유일찾기(영상들, (v) => v.해시 === 참조.해시);
            const fp = 경로정규화(참조.파일);
            if (fp) return 유일찾기(영상들, (v) => 경로정규화(v.파일) === fp);
            const nm = String(참조.이름 || '').trim();
            if (nm) return 유일찾기(영상들, (v) => String(v.이름 || '').trim() === nm);
            return null;
          }
          if (typeof 참조 === 'string' && 참조.trim()) {
            const raw = 참조.trim(), norm = 경로정규화(raw);
            const byHash = 영상들.filter((v) => v.해시 && v.해시 === raw);
            if (byHash.length === 1) return byHash[0];
            if (byHash.length > 1) return null;
            const byPath = 영상들.filter((v) => v.파일 && 경로정규화(v.파일) === norm);
            if (byPath.length === 1) return byPath[0];
            if (byPath.length > 1) return null;
            return 유일찾기(영상들, (v) => String(v.이름 || '').trim() === norm);
          }
          return null;
        }
        return 원본영상들.length === 1 && 영상들.length === 1 ? 영상들[0] : null;
      };
      const P컷 = 컷맵(P), S컷 = 컷맵(S);
      const S판정목록 = S낱장
        .map((x) => ({ 컷: S컷.get(String(x.번호)) || null, 영상: 화면영상찾기(S, x.번호, 원본S영상, S영상) }))
        .filter((x) => x.컷 && x.영상);
      if (!S판정목록.length) return false;
      for (const g of P기각) {
        const 컷 = P컷.get(String(g.번호));
        const 영상 = 화면영상찾기(P, g.번호, 원본P영상, P영상);
        if (!컷 || !영상) return false;
        if (!S판정목록.some((s) => s.컷 === 컷 && 같은영상(s.영상, 영상))) return false;
      }
    }
  }
  if (!P영상있음 && S영상있음) return true;
  // GD4 · Fable 설계 검토 ②-4: 시각 파싱 실패(NaN/0 이하)를 포함한 모든 불확정 입력을 긍정형으로 차단하고, 동시각 기각은 보존한다.
  const S때 = 만든때of(S, S파일), P때 = 만든때of(P, P파일);
  if (!Number.isFinite(S때) || !Number.isFinite(P때) || S때 <= 0 || P때 <= 0) return false;
  if (S때 > P때) return true;
  return S때 === P때 && !배열(P.낱장).some((x) => x && x.판정 === '기각');
}
// 2026-12-07 개편: 네온(gemini-4-neon) 단독 편집 편은 카본 웹 맹검을 허용하고,
// 카본이 직접 편집·대본·카피에 참여했거나 모델 미상 gemini·엄격 대상 미기재 컷이 남은 편은 카본 자기 검수를 건너뛴다.
function 카본편집인가(bundle) {
  const 정보 = 편집참여확인(bundle);
  return 카본편집확인(정보) || 미확인컷차단인가(정보);
}
// 글자 단위(코드 포인트)로 자른다(11-16) — UTF-16 단위로 자르면 이모지 가운데가 잘려 짝 잃은 대리 문자가 준비.json 「검사」에 남고,
// 그 파일을 읽어 다시 쓰는 Python 도구가 「surrogates not allowed」로 멈추며 파일을 반쯤 쓴 채 남겼다(LAB M51).
const 짧게글 = (s, n = 70) => { const t = [...String(s || '').replace(/\s+/g, ' ').trim()]; return t.length > n ? `${t.slice(0, n - 1).join('')}…` : t.join(''); };

/** 막힌 증거 한 줄이 쓸 만한가 — 꼴이 알려진 것이고, 보낸 시각 · 거절 첫 줄 · 줄 끈 때 가운데 하나가 있다. */
function 막힘됨(m) {
  if (!m || typeof m !== 'object' || !막힘꼴.includes(m.꼴)) return false;
  const 글 = (k) => typeof m[k] === 'string' && m[k].trim().length > 0;
  return 글('보낸때') || 글('첫줄') || 글('끈때');
}
const 막힘한줄 = (m) => `${m.꼴}${m.보낸때 ? ` ${String(m.보낸때).slice(5, 16)}` : m.끈때 ? ` ${String(m.끈때).slice(5, 16)}` : ''}${m.첫줄 ? ` 「${짧게글(m.첫줄, 40)}」` : ''}`;

/** 기록의 막힌 증거 — 답을 못 받은 화면마다 그 화면이 든 묶음의 증거가 있어야 ok. */
function 막힘증거(기록, 못본번호) {
  const 막힘 = 배열(기록?.막힘).filter(막힘됨);
  if (!막힘.length) return { ok: false, 글: '' };
  // 묶음마다 화면 번호를 적은 판이면 못 본 화면이 모두 덮이는지 본다(번호를 안 적은 줄은 기록 전체를 덮는 것으로 본다)
  const 전체 = 막힘.some((m) => !Array.isArray(m.화면));
  const 덮은 = new Set(막힘.flatMap((m) => 배열(m.화면).map(String)));
  const 빈 = 전체 ? [] : 못본번호.filter((n) => !덮은.has(String(n)));
  return { ok: !빈.length, 빈, 글: [...new Set(막힘.map(막힘한줄))].slice(0, 2).join(' · ') };
}

// 기록이 본 영상 가운데 기록 뒤에 바뀐 것. 「영상」 칸(맹검한 영상)이 있으면 그 영상만 — 언어판은 원본 맹검을 따른다.
// 그 영상이 편의 판 영상 가운데 하나도 없으면 다른 영상을 맹검한 것이라 바뀜으로 친다(판 영상이 없는 편은 넘긴다).
// 판본영상(11-10): 돌림 원본의 나라 판본 영상(「돌림」.판본 — 그림 · 박자는 원본과 같고 글만 다르다)도 맹검한 영상으로 받는다. 씨앗이 나간 뒤
// 원본 그림을 고쳐 판본을 다시 렌더한 편(11-10 지마 저녁 장면)은 씨앗 판 영상이 옛 그림이라, 맹검은 고친 그림의 판본 영상으로 다시 받는다.
// 「영상」 칸이 없는 옛 기록에는 판본영상을 쓰지 않는다(판본은 원본 맹검 뒤에 굽는 것이라 늘 기록보다 늦다).
function 바뀐영상(기록, 기록파일, videoFiles, 판본영상 = []) {
  const 만든 = 만든때of(기록, 기록파일);
  const 늦음 = (v) => 바뀐때(v) > 만든 + 1000;
  const 맹검영상 = 배열(기록?.영상).filter((v) => v && (v.이름 || v.파일));
  if (!맹검영상.length) return { 바뀜: videoFiles.filter(늦음), 다른영상: false };
  const 이름 = (v) => String(v.이름 || path.basename(String(v.파일 || '')));
  const 끝같음 = (full, rel) => !rel || full.split(path.sep).join('/').endsWith(String(rel).replace(/\\/g, '/'));
  const 그영상 = (f) => 맹검영상.find((v) => path.basename(f) === 이름(v) && 끝같음(path.resolve(f), v.파일));
  const 후보 = [...videoFiles, ...배열(판본영상)];
  const 짝 = 후보.filter((f) => 그영상(f));
  if (후보.length && !짝.length) return { 바뀜: [], 다른영상: true, 맹검영상: 맹검영상.map(이름) };
  const 크기다름 = (f) => { const v = 그영상(f); if (!Number.isFinite(v?.크기)) return false; try { return fs.statSync(f).size !== v.크기; } catch { return true; } };
  return { 바뀜: 짝.filter((f) => 늦음(f) || 크기다름(f)), 다른영상: false };
}

// 화면 번호 → 컷 이름(다시 렌더해도 같은 컷이면 같은 이름 — 미학맹검.js가 적는다). 옛 판은 컷 이름이 없다
const 컷맵 = (기록) => new Map(배열(기록?.화면).map((h) => [String(h.번호), h.컷 ? String(h.컷) : null]));

/** 대체 결과 판정 — 카본 기록(P)이 못 본 화면을 대체 눈(S)이 덮었나. */
function 대체판정(S, S파일, P, P파일, 못본번호, videoFiles, 판본영상 = []) {
  if (!S) return { 상태: '없음' };
  const 눈 = String(S.눈 || '').toLowerCase();
  if (!대체눈.includes(눈)) return { 상태: '눈아님', 눈: S.눈 || '(적지 않음)', 까닭: 뺀눈[눈] || `시각 대체는 ${대체눈.map((x) => 눈이름[x]).join(' → ')}만 받는다` };
  if (눈 === 'gpt' && !(S.적중 && typeof S.적중 === 'object')) return { 상태: '눈아님', 눈: 'GPT', 까닭: 'GPT 적중(11-08 눈가림 기각 사례)을 잰 기록이 대체 결과에 없다 — tools/미학맹검.js --적중시험으로 먼저 잰다' };
  const 바 = 바뀐영상(S, S파일, videoFiles, 판본영상);
  if (바.다른영상 || 바.바뀜.length) return { 상태: '낡음', 글: 바.다른영상 ? `대체 맹검한 영상(${바.맹검영상.join(', ')})이 이 편의 판 영상이 아니다` : `대체 맹검 뒤 영상이 바뀌었다(${바.바뀜.map((v) => path.basename(v)).join(', ')})` };
  if (만든때of(S, S파일) + 1000 < 만든때of(P, P파일)) return { 상태: '낡음', 글: '대체 맹검이 지금 카본 기록보다 먼저 만들어졌다 — 카본이 다시 막힌 판을 대체 눈으로 다시 본다' };
  // 대체 눈이 본 것 = 카본이 못 본 바로 그것(11-11 밤 Fable 5.2 다시 검수 P1-미2) — 컷 이름만 같으면 받던 것을, 두 기록이 본 영상의 해시와
  // (그림 방식이면) 그 컷 그림 파일의 해시로도 견준다. 한 편에 video.mp4가 판마다 있어, --영상을 다른 판 영상으로 주면 컷 이름(순간@초)은 같고 그림은 다르다.
  // 도구(tools/미학맹검.js 재료엇갈림)가 그런 대체 기록을 쓰지 않지만, 관문도 기록만 보고 스스로 닫는다.
  // 같은 영상인가 — 두 쪽에 해시가 있으면 해시로, 한쪽이라도 없는 옛 기록(11-11 전 — 「영상」에 크기만)은 저장소 경로 · 크기로 견준다
  const 영상들of = (기록) => 배열(기록?.영상).filter((v) => v && (v.해시 || v.파일 || v.이름));
  const 같은영상 = (a, b) => (a.해시 && b.해시 ? a.해시 === b.해시
    : String(a.파일 || a.이름 || '').replace(/\\/g, '/') === String(b.파일 || b.이름 || '').replace(/\\/g, '/') && (!Number.isFinite(a.크기) || !Number.isFinite(b.크기) || a.크기 === b.크기));
  const P영상 = 영상들of(P), S영상 = 영상들of(S);
  const 다른 = P영상.length && S영상.length ? S영상.filter((s) => !P영상.some((p) => 같은영상(s, p))) : [];
  if (다른.length) {
    return { 상태: '낡음', 글: `대체 맹검이 카본 기록과 다른 영상을 봤다(${다른.map((v) => v.파일 || v.이름 || '?').join(', ')}): 카본이 본 영상으로 대체 눈을 다시 부른다` };
  }
  const 시도 = 배열(S.시도);
  const 막힌눈 = new Set(시도.filter((t) => t && t.결과 === '막힘' && 막힘됨(t)).map((t) => String(t.눈).toLowerCase()));
  const 낱장 = 배열(S.낱장);
  if (!낱장.length) {
    if (대체눈.every((x) => 막힌눈.has(x))) return { 상태: '셋다막힘', 시도: 시도.filter((t) => t?.결과 === '막힘') };
    const 남은눈 = 대체눈.find((x) => !막힌눈.has(x));
    return { 상태: '다음눈', 다음: 남은눈, 시도: 시도.filter((t) => t?.결과 === '막힘') };
  }
  // 덮음 — 못 본 화면의 컷 이름이 대체 눈이 판정한 컷에 다 들어야 한다(컷 이름이 없는 옛 기록은 수로 견준다)
  const P컷 = 컷맵(P), S컷 = 컷맵(S);
  const 판정컷 = new Set(낱장.map((x) => S컷.get(String(x.번호))).filter(Boolean));
  const 못본컷 = 못본번호.map((n) => P컷.get(String(n)));
  const 빈 = 못본컷.every(Boolean) && 판정컷.size
    ? 못본번호.filter((n) => !판정컷.has(P컷.get(String(n))))
    : (낱장.length >= 못본번호.length ? [] : 못본번호.slice(낱장.length));
  if (빈.length || 배열(S.빠짐).length) return { 상태: '모자람', 빈: 빈.length ? 빈 : 배열(S.빠짐).map((n) => S컷.get(String(n)) || String(n)) };
  // 그림 방식(띠 · 마스코트 대조가 아닌 화면 — 준 그림 파일을 그대로 본다)의 덮은 컷은 그 파일 해시가 카본 기록의 그 컷과 같아야 한다(P1-미2).
  // 띠 · 마스코트 대조는 위 영상 해시가 지킨다(띠 그림 파일은 뽑을 때마다 바이트가 같다는 보장이 없어 파일 해시로 견주지 않는다).
  const 그림지문 = (기록) => new Map(배열(기록?.화면).filter((h) => h && h.컷 && h.지문 && !h.종류).map((h) => [String(h.컷), String(h.지문)]));
  const P지문 = 그림지문(P), S지문 = 그림지문(S);
  const 엇 = 못본컷.filter((c) => c && P지문.has(c) && S지문.has(c) && P지문.get(c) !== S지문.get(c));
  if (엇.length) return { 상태: '낡음', 글: `대체 맹검이 카본 기록과 다른 그림을 봤다(${엇.join(', ')} — 컷 이름은 같고 파일이 다르다): 카본에게 보인 그 그림으로 대체 눈을 다시 부른다` };
  return { 상태: '받음', 눈 };
}

const 적중글 = (S) => {
  const j = S?.적중;
  if (!j || typeof j !== 'object') return S?.눈 === 'opus' ? '적중 모름(Opus는 아직 안 잼)' : '';
  const 카본 = j.아르곤;
  return `11-08 눈가림 기각 ${j.기각 ?? '?'}${카본 ? `(카본 ${카본})` : ''}`;
};

// 옛 막음(SYNK_미학관문=막음일 때만 — 11-12 전 동작 그대로).
// bundle = { dir: 편 폴더, prep: 준비.json }, videoFiles = 그 편의 영상 판(맹검 뒤에 바뀌었는지 본다),
// 판본영상 = 돌림 원본의 나라 판본 영상(맹검한 영상으로 받는다 — 위 바뀐영상)
function 막음판정(bundle, videoFiles = [], { 판본영상 = [] } = {}) {
  const findings = [];
  const add = (level, code, message) => findings.push({ level, code, where: '미학 맹검', message });
  const 글칸 = (k) => (typeof bundle.prep?.[k] === 'string' ? bundle.prep[k].trim() : '');
  const 판단 = 글칸('맹검판단'), 못함 = 글칸('맹검못함');
  const P파일 = path.join(bundle.dir, '게시', 기록이름), S파일 = path.join(bundle.dir, '게시', 대체이름);
  const P = 읽기(P파일), S = 읽기(S파일);
  const 영상들 = 배열(videoFiles);
  const 대신길 = 'node tools/미학맹검.js <같은 그림 · 같은 --영상 --순간> --편 <편 폴더> --눈 gpt(GPT도 막히면 --눈 opus로 재료를 만들어 하위 에이전트 Opus가 본다)';
  const 참여정보 = 편집참여확인(bundle);
  const 참여모델 = 참여정보.참여;
  if (미확인컷차단인가(참여정보)) {
    add(FIX, 'aesthetic-cross-missing', '일부 컷의 편집 주전이 비어 있어 제작 참여 모델을 확정할 수 없다 — 컷표에 전 컷 편집 주전 또는 컨셉을 먼저 적는다');
    return findings;
  }
  if (카본편집확인(참여정보) || 구판네온대체인가(참여정보, P, P파일, S, S파일)) {
    const 가능한눈 = 대체눈.filter((x) => !눈차단됨(x, 참여모델));
    const 추천눈 = 가능한눈[0];
    const 타사길 = 추천눈
      ? `node tools/미학맹검.js <대표 프레임 · 카드 또는 --영상 <최종.mp4> --순간 <초>…> --편 <편 폴더> --눈 ${추천눈}`
      : '3사가 모두 편집에 참여한 편은 독립 타사 눈이 없으므로 준비.json 「맹검판단」과 사람 눈으로 확인한다';
    if (!추천눈 && 판단) {
      add(LOOK, 'aesthetic-cross-missing', `3사가 모두 후반 편집에 참여해 독립 타사 눈이 없다 — 「맹검판단」: ${판단}`);
      return findings;
    }
    if (!S) {
      add(FIX, 'aesthetic-cross-missing', `카본 편집(또는 모델 미상 제미나이) 주전 편은 같은 모델 카본 맹검 대신 참여하지 않은 타사 눈(GPT · Opus)으로 본다 — ${타사길}`);
      return findings;
    }
    if (S.앞눈) {
      add(FIX, 'aesthetic-incomplete', `타사 맹검 기록이 카본 부분 맹검 뒤에 만든 일부 화면 기록이다 — 전체 화면을 타사 눈으로 다시 본다: ${타사길}`);
      return findings;
    }
    const 눈 = String(S.눈 || '').toLowerCase();
    if (!대체눈.includes(눈)) { add(FIX, 'aesthetic-eye', `타사 맹검 눈이 ${S.눈 || '(적지 않음)'}이다: ${뺀눈[눈] || `시각 대체는 ${대체눈.map((x) => 눈이름[x]).join(' → ')}만 받는다`}`); return findings; }
    if (눈차단됨(눈, 참여모델)) {
      add(FIX, 'aesthetic-eye', `타사 맹검 눈이 ${눈이름[눈] || 눈}이다: 후반 편집에 참여한 모델(${눈회사(눈) || 눈})은 자기 결과물을 독립 맹검할 수 없다 — ${추천눈 ? `참여하지 않은 타사 눈(--눈 ${추천눈})으로 본다` : 타사길}`);
      return findings;
    }
    if (눈 === 'gpt' && !(S.적중 && typeof S.적중 === 'object')) { add(FIX, 'aesthetic-eye', '타사 맹검 눈이 GPT이다: GPT 적중(11-08 눈가림 기각 사례)을 잰 기록이 대체 결과에 없다 — tools/미학맹검.js --적중시험으로 먼저 잰다'); return findings; }
    if (영상들.length && !배열(S.영상).length) {
      add(FIX, 'aesthetic-stale', `타사 맹검 기록에 최종 영상이 없다(정지 그림만 본 기록) — 최종 영상(--영상 <최종.mp4> --순간 …)으로 다시 본다: ${타사길}`);
      return findings;
    }
    const 바S = 바뀐영상(S, S파일, 영상들, 판본영상);
    if (바S.다른영상) add(FIX, 'aesthetic-stale', `타사 맹검한 영상(${바S.맹검영상.join(', ')})이 이 편의 판 영상이 아니다 — 판 영상으로 다시 본다`);
    else if (바S.바뀜.length) add(FIX, 'aesthetic-stale', `타사 맹검 뒤 영상이 바뀌었다(${바S.바뀜.map((v) => path.basename(v)).join(', ')}) — 바뀐 판으로 다시 본다`);
    const S낱장 = 배열(S.낱장), S빠짐 = 배열(S.빠짐).map(String);
    if (!S낱장.length || S빠짐.length) { add(FIX, 'aesthetic-incomplete', `타사 맹검 답이 빠졌다${S빠짐.length ? `(화면 ${S빠짐.join(', ')})` : ''} — ${타사길}`); return findings; }
    const 짧게S = (x) => `${x.번호}(${x.점수 ?? '—'}점${x.이어받음 ? ' · 지난 판정' : ''}${x.안봄 ? ' · 이번에 안 봄' : ''}) ${짧게글((x.약점 || [])[0], 70)}`;
    const 기각S = S낱장.filter((x) => x.판정 === '기각');
    if (기각S.length) add(판단 ? LOOK : FIX, 'aesthetic-reject', `${눈이름[눈]} 타사 맹검 「기각」 ${기각S.length}장 — ${기각S.slice(0, 3).map(짧게S).join(' · ')}${판단 ? ` · 「맹검판단」: ${판단}` : ' — 지적대로 고치거나 낼 까닭을 준비.json 「맹검판단」에 적는다'}`);
    const 고쳐S = S낱장.filter((x) => x.판정 === '고쳐서 냄');
    if (고쳐S.length) add(LOOK, 'aesthetic-fix', `${눈이름[눈]} 타사 맹검 「고쳐서 냄」 ${고쳐S.length}장 — ${고쳐S.slice(0, 3).map(짧게S).join(' · ')}`);
    내력보기(S, `${눈이름[눈]} 타사`, add);
    return findings;
  }
  if (!P) {
    if (S) add(FIX, 'aesthetic-order', `대체 맹검(${눈이름[String(S.눈).toLowerCase()] || S.눈 || '?'})만 있고 카본 맹검 기록이 없다 — 대체 순서는 카본 → GPT → Opus. 카본으로 먼저 돌리면 막혀도 막힌 증거가 남는다: node tools/미학맹검.js … --편 <편 폴더>`);
    else if (못함) add(FIX, 'aesthetic-unverified', `「맹검못함」 글만으로는 못 넘는다(11-10 설계 18) — node tools/미학맹검.js <대표 프레임 · 카드 또는 --영상 --순간> --편 <편 폴더>로 카본을 부르면 막혀도 막힌 증거(보낸 시각 · 거절 첫 줄)가 남는다. 그다음 --눈 gpt → --눈 opus로 대신 보고, 셋 다 막히면 예비편으로 바꾼다`);
    else add(FIX, 'aesthetic-missing', '보여 드리기 · 게시 전 미학 맹검이 없다(11-08부터 모든 편, 제작 절차 3 관문) — node tools/미학맹검.js <대표 프레임 · 카드 또는 --영상 <최종.mp4> --순간 <초>…> --편 <편 폴더>');
    return findings;
  }
  const 바 = 바뀐영상(P, P파일, 영상들, 판본영상);
  if (바.다른영상) add(FIX, 'aesthetic-stale', `맹검한 영상(${바.맹검영상.join(', ')})이 이 편의 판 영상이 아니다 — 판 영상으로 다시 맹검한다`);
  else if (바.바뀜.length) add(FIX, 'aesthetic-stale', `맹검 뒤 영상이 바뀌었다(${바.바뀜.map((v) => path.basename(v)).join(', ')}) — 바뀐 판으로 다시 맹검한다(안 바뀐 컷은 지난 판정을 이어받는다). 그때도 카본이 막히면 도구가 막힌 증거를 남기고, 대체 눈으로 본다`);
  const 낱장 = 배열(P.낱장);
  const 빠짐 = 배열(P.빠짐).map(String);
  const 못본 = 빠짐.length ? 빠짐 : (낱장.length ? [] : (배열(P.화면).map((h) => String(h.번호)).filter(Boolean).length ? 배열(P.화면).map((h) => String(h.번호)) : ['?']));
  let 대 = null;
  if (못본.length && !(바.다른영상 || 바.바뀜.length)) {
    const 증거 = 막힘증거(P, 못본);
    const 덧글 = [판단 && `「맹검판단」: ${짧게글(판단, 60)}`, 못함 && `「맹검못함」: ${짧게글(못함, 60)}`].filter(Boolean).join(' · ');
    if (!증거.ok) {
      add(FIX, 'aesthetic-incomplete', `맹검 답을 못 받은 화면 ${못본.join(', ')} — 통과로 치지 않는다. 막힌 증거(보낸 시각 · 거절 첫 줄)가 기록에 없다${증거.빈?.length ? `(화면 ${증거.빈.join(', ')})` : ''}: 다시 맹검한다(11-10부터 도구가 막힘을 적는다 — 그때도 막히면 대체 눈)${덧글 ? ` · ${덧글} — 글만으로는 못 넘는다` : ''}`);
    } else {
      대 = 대체판정(S, S파일, P, P파일, 못본, 영상들, 판본영상);
      if (대.상태 === '받음' && 눈차단됨(대.눈, 참여모델)) {
        const 다른타사 = 대체눈.find((x) => !눈차단됨(x, 참여모델));
        대 = { 상태: '눈아님', 눈: 눈이름[대.눈] || 대.눈, 까닭: `후반 편집에 참여한 모델(${눈회사(대.눈) || 대.눈})은 자기 결과물을 대체 맹검할 수 없다${다른타사 ? ` — 참여하지 않은 타사 눈(--눈 ${다른타사})으로 본다` : ''}` };
      }
      const 앞 = `카본이 화면 ${못본.join(', ')}을 못 봤다(${증거.글})`;
      if (대.상태 === '받음') add(LOOK, 'aesthetic-substitute', `${앞} — 대체 눈 ${눈이름[대.눈]}의 판정을 쓴다${적중글(S) ? `(${적중글(S)})` : ''}. 대체 눈은 약한 눈이라 지적을 프레임과 대조한다${덧글 ? ` · ${덧글}` : ''}`);
      else if (대.상태 === '셋다막힘') add(FIX, 'aesthetic-swap', `${앞} · ${대.시도.map((t) => `${눈이름[String(t.눈).toLowerCase()] || t.눈} ${막힘한줄(t)}`).join(' · ')} — 셋 다 막혔다: 예비편으로 바꿔 건다(「맹검못함」으로 통과하지 않는다, 11-10 설계 18 · 21)`);
      else if (대.상태 === '눈아님') add(FIX, 'aesthetic-eye', `${앞} — 대체 맹검 눈이 ${대.눈}이다: ${대.까닭}`);
      else if (대.상태 === '낡음') add(FIX, 'aesthetic-stale', `${앞} — ${대.글}`);
      else if (대.상태 === '모자람') add(FIX, 'aesthetic-incomplete', `${앞} — 대체 맹검이 화면 ${대.빈.join(', ')}을 못 덮었다: ${대신길}`);
      else if (대.상태 === '다음눈') add(FIX, 'aesthetic-unverified', `${앞} · ${대.시도.map((t) => `${눈이름[String(t.눈).toLowerCase()] || t.눈} ${막힘한줄(t)}`).join(' · ')} — 다음 눈 ${눈이름[대.다음]}으로 본다: node tools/미학맹검.js … --편 <편 폴더> --눈 ${대.다음}`);
      else add(FIX, 'aesthetic-unverified', `${앞} — 대체 눈으로 본 결과(게시/${대체이름})가 없다: ${대신길}. 셋 다 막히면 예비편으로 바꾼다${덧글 ? ` · ${덧글} — 글만으로는 못 넘는다` : ''}`);
    }
  }
  // 판정 — 카본 낱장, 그리고 대체 눈이 덮은 낱장(받음일 때만)
  const 짧게 = (x) => `${x.번호}(${x.점수 ?? '—'}점${x.이어받음 ? ' · 지난 판정' : ''}${x.안봄 ? ' · 이번에 안 봄' : ''}) ${짧게글((x.약점 || [])[0], 70)}`;
  const 판정보기 = (목록, 누구) => {
    const 기각 = 목록.filter((x) => x.판정 === '기각');
    if (기각.length) add(판단 ? LOOK : FIX, 'aesthetic-reject', `${누구} 맹검 「기각」 ${기각.length}장 — ${기각.slice(0, 3).map(짧게).join(' · ')}${판단 ? ` · 「맹검판단」: ${판단}` : ' — 지적대로 고쳐 다시 맹검하거나(고친 컷만 다시 본다), 그래도 기각이면 낼 까닭을 준비.json 「맹검판단」에 적는다'}`);
    const 고쳐 = 목록.filter((x) => x.판정 === '고쳐서 냄');
    if (고쳐.length) add(LOOK, 'aesthetic-fix', `${누구} 맹검 「고쳐서 냄」 ${고쳐.length}장 — ${고쳐.slice(0, 3).map(짧게).join(' · ')}`);
  };
  판정보기(낱장, '카본');
  내력보기(P, '카본', add);
  if (대?.상태 === '받음') { 판정보기(배열(S.낱장), `${눈이름[대.눈]} 대체`); 내력보기(S, `${눈이름[대.눈]} 대체`, add); }
  return findings;
}

// 맹검 내력(11-11 Fable 5.2 P1-4 ⓐ) — 기록에서 뺀 컷(tools/미학맹검.js --뺌 — 그대로 냄이 아니던 것)과, 같은 그림을 다시 물어(--다시모두 · 쌍 · 다른 눈)
// 「기각」이 바뀐 컷은 확인할 것으로 보인다 — 고쳐서 바뀐 것인지 다시 굴려 씻은 것인지 프레임과 대조한다. 옛 기록에는 이 칸이 없다(조용).
function 내력보기(기록, 누구, add) {
  const 컷 = 컷맵(기록);
  const 뺌 = 배열(기록?.뺌).filter((x) => x && x.판정 !== '그대로 냄');
  const 바뀜 = 배열(기록?.낱장).filter((x) => x?.앞판정?.판정 === '기각' && x.앞판정.같은그림 === true && x.판정 !== '기각');
  if (!뺌.length && !바뀜.length) return;
  const 글 = [
    뺌.length && `뺀 컷 ${뺌.length} — ${뺌.slice(0, 3).map((x) => `${x.컷 || x.번호}(옛 ${x.판정 || '답 없음'}) 「${짧게글(x.까닭, 50)}」`).join(' · ')}`,
    바뀜.length && `같은 그림을 다시 물어 「기각」이 바뀐 컷 ${바뀜.length} — ${바뀜.slice(0, 3).map((x) => `${컷.get(String(x.번호)) || x.번호}(${눈이름[x.앞판정.눈] || x.앞판정.눈 || '?'} 기각 → ${x.판정})`).join(' · ')}`,
  ].filter(Boolean).join(' · ');
  add(LOOK, 'aesthetic-history', `${누구} 맹검 내력: ${글} — 고쳐서 바뀐 것인지 다시 굴려 씻은 것인지 프레임과 대조한다`);
}

// 예약 큐 · 게시 작업이 한 줄로 보이는 까닭 — 고칠 것만, 없으면 null
const 짧은까닭 = {
  'aesthetic-missing': '미학 맹검 없음', 'aesthetic-cross-missing': '타사 미학 맹검 없음', 'aesthetic-stale': '맹검 뒤 영상 바뀜', 'aesthetic-incomplete': '맹검 답 빠짐', 'aesthetic-reject': '맹검 기각',
  'aesthetic-unverified': '맹검 막힘 · 대체 맹검 없음', 'aesthetic-swap': '맹검 눈 셋 다 막힘 — 예비편', 'aesthetic-eye': '시각 대체 눈 아님', 'aesthetic-order': '카본 맹검 기록 없음',
  'aesthetic-lab-reject': '맹검 기각 컷 조치 없음',
};
function 막음까닭(bundle, videoFiles, opts = {}) {
  const fix = 막음판정(bundle, videoFiles, opts).filter((f) => f.level === FIX);
  return fix.length ? [...new Set(fix.map((f) => 짧은까닭[f.code] || f.code))].join(' · ') : null;
}

// ── 11-12 권고(기본) ── 막지 않고, 한 번 돌린 맹검의 고칠 목록만 확인할 것으로 보인다. 다시 맹검 · 대체 눈 · 「맹검판단」 · 「맹검못함」 글을
// 요구하는 지적(영상 바뀜 · 답 빠짐 · 막힘 → 대체 눈 · 카본부터 · 내력)은 내지 않는다 — 고친 뒤 다시 맹검하지 않는 것이 새 규칙이다.
const 막음모드 = () => process.env.SYNK_미학관문 === '막음';

const 낱장한줄 = (x) => `${x.번호}(${x.점수 ?? '—'}점${x.이어받음 ? ' · 지난 판정' : ''}${x.안봄 ? ' · 이번에 안 봄' : ''}) ${짧게글((x.약점 || [])[0], 70)}`;

function 권고판정(bundle) {
  const findings = [];
  const add = (code, message) => findings.push({ level: LOOK, code, where: '미학 맹검', message });
  const P파일 = path.join(bundle.dir, '게시', 기록이름), S파일 = path.join(bundle.dir, '게시', 대체이름);
  const P = 읽기(P파일), S = 읽기(S파일);
  // 카본 직접 편집(또는 모델 미상 제미나이) 편은 콘티 때의 옛 카본 기록(P)이 남아 있어도 최종본 카본 중복 맹검을 묻지 않고 타사 눈(S)만 본다.
  const 참여정보 = 편집참여확인(bundle);
  const 참여모델 = 참여정보.참여;
  if (미확인컷차단인가(참여정보)) {
    add('aesthetic-cross-missing', '일부 컷의 편집 주전이 비어 있어 제작 참여 모델을 확정할 수 없다 — 컷표에 전 컷 편집 주전 또는 컨셉을 적는다');
  }
  if (카본편집확인(참여정보) || 구판네온대체인가(참여정보, P, P파일, S, S파일)) {
    if (!S) return findings;
    const 눈 = String(S.눈 || '').toLowerCase();
    if (!대체눈.includes(눈)) return findings;
    if (눈차단됨(눈, 참여모델)) return findings;
    const 낱장 = 배열(S.낱장);
    const 더 = (n) => (n > 3 ? ` · 전체는 게시/${대체이름}` : '');
    const 누구 = `${눈이름[눈] || S.눈 || '타사 눈'} 타사`;
    const 기각 = 낱장.filter((x) => x && x.판정 === '기각');
    if (기각.length) add('aesthetic-reject', `${누구} 맹검 「기각」 ${기각.length}장 — ${기각.slice(0, 3).map(낱장한줄).join(' · ')}${더(기각.length)} — 지적대로 고친다(고친 뒤 다시 맹검하지 않는다 · 막지 않음)`);
    const 고쳐 = 낱장.filter((x) => x && x.판정 === '고쳐서 냄');
    if (고쳐.length) add('aesthetic-fix', `${누구} 맹검 「고쳐서 냄」 ${고쳐.length}장 — ${고쳐.slice(0, 3).map(낱장한줄).join(' · ')}${더(고쳐.length)}`);
    return findings;
  }
  if (!P && !S) {
    add('aesthetic-missing', '미학 맹검 기록 없음 — 한 번 돌리면 고칠 목록이 나온다(막지 않음): node tools/미학맹검.js <대표 프레임 · 카드 또는 --영상 <최종.mp4> --순간 <초>…> --편 <편 폴더>');
    return findings;
  }
  // 카본 기록, 그리고 대체 눈 기록(카본 기록과 같은 때나 그 뒤에 만든 것만, 편집 참여 모델 눈 제외)
  const 목록 = [];
  if (P) 목록.push([배열(P.낱장), '카본', 기록이름]);
  if (S && (!P || 만든때of(S, S파일) + 1000 >= 만든때of(P, P파일))) {
    const S눈 = String(S.눈 || '').toLowerCase();
    if (대체눈.includes(S눈) && !눈차단됨(S눈, 참여모델)) {
      목록.push([배열(S.낱장), `${눈이름[S눈] || S.눈 || '대체 눈'} 대체`, 대체이름]);
    }
  }
  for (const [낱장, 누구, 파일] of 목록) {
    const 더 = (n) => (n > 3 ? ` · 전체는 게시/${파일}` : '');
    const 기각 = 낱장.filter((x) => x && x.판정 === '기각');
    if (기각.length) add('aesthetic-reject', `${누구} 맹검 「기각」 ${기각.length}장 — ${기각.slice(0, 3).map(낱장한줄).join(' · ')}${더(기각.length)} — 지적대로 고친다(고친 뒤 다시 맹검하지 않는다 · 막지 않음)`);
    const 고쳐 = 낱장.filter((x) => x && x.판정 === '고쳐서 냄');
    if (고쳐.length) add('aesthetic-fix', `${누구} 맹검 「고쳐서 냄」 ${고쳐.length}장 — ${고쳐.slice(0, 3).map(낱장한줄).join(' · ')}${더(고쳐.length)}`);
  }
  return findings;
}

// ── 12-04 LAB 새 편: 기각 컷 1회 조치(12-03 유호님 「전부 진행해줘 … 끝의 힘이나 사건 없고 내용이 재미가 점점 없어지고 있거든」) ──
// 11-12 권고로 바꾼 뒤 기각 목록이 확인할 것 한 줄로만 남아, 지적을 읽고 고쳤는지 · 왜 그대로 냈는지가 어디에도 없이 지나갔다
// (12-02 「사진 좀 찍어 주세요」 기각 4장도 확인할 것 그대로 나갔다). 그래서 편 폴더 날짜가 LAB_REJECT_FIX_FROM 이후인 LAB 편은
// 기각 컷마다 한 번 조치를 적어야 한다 — 준비.json 「맹검조치」 {"<컷 번호>": "<고친 내용 또는 그대로 둔 까닭(5자 이상)>"}.
// 컷 번호는 낱장 번호(「01」 · 「1」 모두 받는다), 컷 이름(「순간@24.80」), 출처 키(「카본:01」)다. 키가 정확히 같을 때만 받는다.
// 12-04 r3: 자유서술 「맹검판단」에서 컷 번호를 짐작하던 길은 없앴다 — 서수 · 횟수 · 접두사 · 목록 줄이 번호로 잘못 읽혀 조치 없는 컷이 넘어갔다.
// 모두 적혔으면 확인할 것으로 내린다 — 다시 맹검하지 않는다(무한 재맹검 금지, 고친 판은 최종 확인 컷 전수에서 눈으로 본다).
// 하나라도 빠지면 고칠 것(aesthetic-lab-reject). 그 앞 LAB 편과 synkbrief · yuhobuilds는 11-12 권고 그대로다. 제미나이 편집 편(타사 대체 기록)도 같은 규칙이다.
const LAB_REJECT_FIX_FROM = '20261204';
const 조치글자 = 5;
const 숫자만 = (s) => (/^\d+$/.test(String(s).trim()) ? String(Number(String(s).trim())) : null);
const 조치글 = (v) => (typeof v === 'string' ? v.trim() : '');
function 기각조치대상(bundle) {
  return bundle?.prep?.브랜드 === 'LAB' && 편날짜(bundle?.dir) >= LAB_REJECT_FIX_FROM;
}
// 이 컷의 표지(번호 · 컷 이름 · 출처 키) 가운데 하나와 정확히 같은 「맹검조치」 키가 5자 이상 글을 가졌나 → 그 글(없으면 '')
// 번호는 앞 0만 무시한다(「1」 = 「01」). 12-03 교차 검수 GA3: 다른 컷과 겹친 번호는 표지에 넣지 않으므로 그 번호 키로는 넘지 못한다
function 컷조치(prep, 표지들) {
  const 표 = prep?.맹검조치 && typeof prep.맹검조치 === 'object' && !Array.isArray(prep.맹검조치) ? prep.맹검조치 : {};
  for (const [k, v] of Object.entries(표)) {
    const 키 = String(k).trim();
    const 같음 = 표지들.some((s) => s === 키 || (숫자만(s) && 숫자만(s) === 숫자만(키)));
    if (같음 && [...조치글(v)].length >= 조치글자) return 조치글(v);
  }
  return '';
}
// 권고 줄 가운데 기각 줄을 LAB 새 편 규칙으로 고친다 — 조치가 빠진 컷이 있으면 고칠 것, 모두 적혔으면 확인할 것(조치 글을 붙인다)
function 기각조치올림(bundle, findings, 목록들) {
  if (!기각조치대상(bundle)) return findings;
  const 기각 = 목록들.flatMap(({ 낱장, 기록, 출처 }) => {
    const 컷 = 컷맵(기록);
    return 배열(낱장).filter((x) => x && x.판정 === '기각').map((x) => ({ x, 컷: 컷.get(String(x.번호)) || null, 출처: 출처 || '카본' }));
  });
  if (!기각.length) return findings;
  const 번호키 = (번호) => 숫자만(번호) ?? String(번호 ?? '');
  // 물리적 컷 하나로 합친다 — 비어 있지 않은 컷 이름이 같으면 번호가 달라도(카본 01 · 대체 02가 모두 「순간@10.00」) 같은 컷이다(12-04 r3 GPT P1 #7).
  // 컷 이름이 없는 낱장은 따로 둔다(번호만으로는 같은 컷인지 모른다)
  const 합침 = [];
  for (const k of 기각) {
    const 쌍 = { 출처: k.출처, 번호: String(k.x.번호 ?? '') };
    const 같은 = k.컷 && 합침.find((o) => o.컷 === k.컷);
    if (같은) {
      if (!같은.출처들.includes(k.출처)) 같은.출처들.push(k.출처);
      같은.출처 = 같은.출처들.join(' · ');
      if (쌍.번호 && !같은.번호들.includes(쌍.번호)) 같은.번호들.push(쌍.번호);
      같은.쌍들.push(쌍);
      continue;
    }
    합침.push({ ...k, id: 합침.length, 출처들: [k.출처], 번호들: 쌍.번호 ? [쌍.번호] : [], 쌍들: [쌍] });
  }
  // 번호마다 그 번호를 가진 물리적 컷 — 둘 이상이면 그 번호로는 어느 컷인지 모른다(GA3)
  const 무리 = new Map();
  for (const k of 합침) for (const n of new Set(k.번호들.map(번호키))) { if (!무리.has(n)) 무리.set(n, []); 무리.get(n).push(k.id); }
  const 겹친번호 = (n) => (무리.get(번호키(n)) || []).length > 1;
  const 무리컷 = (n) => (무리.get(번호키(n)) || []).map((id) => 합침[id]);
  const 겹침 = (k) => k.번호들.some(겹친번호);
  // 겹치지 않은 번호 · 컷 이름 · 출처 키(겹치지 않은 번호는 늘, 겹친 번호는 무리 안에서 유일할 때). 그것도 없으면 「카본:01#2」 순번 키(표지가 비지 않게)
  const 표지of = (k) => {
    const 표 = [...k.번호들.filter((n) => !겹친번호(n)), ...(k.컷 ? [k.컷] : [])];
    for (const { 출처, 번호 } of k.쌍들) {
      if (!번호) continue;
      if (!겹친번호(번호)) { 표.push(`${출처}:${번호}`); continue; } // 겹침이 없어도 출처 키(「카본:01」)를 받는다(r4 GPT P1)
      const 같은무리 = 무리컷(번호);
      if (같은무리.filter((o) => o.쌍들.some((q) => q.출처 === 출처 && 번호키(q.번호) === 번호키(번호))).length === 1) 표.push(`${출처}:${번호}`);
    }
    if (!표.length) {
      const 같은무리 = 무리컷(k.x.번호);
      표.push(`${k.출처들[0]}:${k.x.번호}#${같은무리.filter((o) => o.출처들[0] === k.출처들[0]).findIndex((o) => o.id === k.id) + 1}`);
    }
    return [...new Set(표)];
  };
  const 결과 = 합침.map((k) => ({ ...k, 조치: 컷조치(bundle.prep, 표지of(k)) }));
  const 빠짐 = 결과.filter((k) => !k.조치);
  const 이름 = (k) => `${겹침(k) ? `${k.출처} ` : ''}${k.번호들.join('/') || k.x.번호}${k.컷 ? `(${k.컷})` : ''}`;
  const out = findings.filter((f) => f.code !== 'aesthetic-reject');
  const 원줄 = findings.filter((f) => f.code === 'aesthetic-reject').map((f) => f.message).join(' · ');
  if (빠짐.length) {
    const 열쇠 = 빠짐.map((k) => `"${겹침(k) ? 표지of(k)[0] : k.번호들[0] ?? k.x.번호}": "고친 내용 또는 그대로 둔 까닭"`).join(', ');
    const 구분글 = 빠짐.some(겹침)
      ? ` 카본 · 대체 기록이 같은 번호로 다른 컷을 기각했으면 번호(「01」) 하나로 둘 다 넘기지 않는다 — 컷마다 구분 키(컷 이름 「순간@10.00」 또는 「카본:01」 · 「대체:01」)로 따로 적는다.`
      : '';
    const 판단만 = 조치글(bundle.prep?.맹검판단) ? ' 「맹검판단」 글은 컷 조치로 세지 않는다 — 「맹검조치」 객체에 컷 키마다 적는다.' : '';
    out.unshift({ level: FIX, code: 'aesthetic-lab-reject', where: '미학 맹검', message: `LAB 새 편(${LAB_REJECT_FIX_FROM.slice(4, 6)}-${LAB_REJECT_FIX_FROM.slice(6)}부터)의 맹검 「기각」 컷 ${빠짐.map(이름).join(' · ')}에 조치가 없다 — 지적대로 고쳐 다시 렌더했거나 그대로 둘 까닭을 준비.json 「맹검조치」 {${열쇠}}에 컷마다 적는다(5자 이상 · 다시 맹검하지 않는다 · 고친 판은 최종 확인 컷 전수에서 본다).${구분글}${판단만} ${원줄}` });
  } else {
    out.unshift({ level: LOOK, code: 'aesthetic-reject', where: '미학 맹검', message: `${원줄} · 「맹검조치」: ${결과.map((k) => `${이름(k)} ${짧게글(k.조치, 40)}`).join(' · ')}` });
  }
  return out;
}

// 권고 판정에 LAB 새 편 기각 조치를 얹는다 — 권고판정이 본 낱장 목록(카본 · 받은 대체 눈)을 그대로 쓴다
function 권고판정과조치(bundle) {
  const findings = 권고판정(bundle);
  if (!기각조치대상(bundle) || !findings.some((f) => f.code === 'aesthetic-reject')) return findings;
  return 기각조치올림(bundle, findings, 권고목록(bundle));
}
// 권고판정이 기각을 센 기록들 — 권고판정과 같은 거름(제미나이 편집 편은 타사 대체 기록만, 아니면 카본 + 같은 때나 뒤에 만든 받은 대체 눈)
function 권고목록(bundle) {
  const P파일 = path.join(bundle.dir, '게시', 기록이름), S파일 = path.join(bundle.dir, '게시', 대체이름);
  const P = 읽기(P파일), S = 읽기(S파일);
  const 참여정보 = 편집참여확인(bundle);
  const 참여모델 = 참여정보.참여;
  if (카본편집확인(참여정보) || 구판네온대체인가(참여정보, P, P파일, S, S파일)) {
    if (!S) return [];
    const 눈 = String(S.눈 || '').toLowerCase();
    if (!대체눈.includes(눈)) return [];
    if (눈차단됨(눈, 참여모델)) return [];
    return [{ 낱장: S.낱장, 기록: S, 출처: '대체' }];
  }
  const 목록 = [];
  if (P) 목록.push({ 낱장: P.낱장, 기록: P, 출처: '카본' });
  if (S && (!P || 만든때of(S, S파일) + 1000 >= 만든때of(P, P파일))) {
    const S눈 = String(S.눈 || '').toLowerCase();
    if (대체눈.includes(S눈) && !눈차단됨(S눈, 참여모델)) 목록.push({ 낱장: S.낱장, 기록: S, 출처: '대체' });
  }
  return 목록;
}

// 밖에서 부르는 판정 — 스위치는 부를 때마다 읽는다(시험에서 켰다 껐다 할 수 있게)
function aestheticFindings(bundle, videoFiles = [], opts = {}) {
  return 막음모드() ? 막음판정(bundle, videoFiles, opts) : 권고판정과조치(bundle);
}
// 예약 큐 · 14시 게시가 한 줄로 보이는 까닭 — 막음이면 옛 고칠 것 까닭. 권고에서는 막지 않지만, 12-04 이후 LAB 편의 조치 없는 기각 컷
// (aesthetic-lab-reject)은 올리기 전 검사와 같이 예약 큐 · 14시 게시도 막는다(12-03 교차 검수 GA1). 그 밖에는 null.
function aestheticBlock(bundle, videoFiles, opts = {}) {
  if (막음모드()) return 막음까닭(bundle, videoFiles, opts);
  if (!기각조치대상(bundle)) return null;
  const fix = 권고판정과조치(bundle).filter((f) => f.level === FIX);
  return fix.length ? [...new Set(fix.map((f) => 짧은까닭[f.code] || f.code))].join(' · ') : null;
}

/* ── 시안 전달 전 맹검 기록 확인(12-06) ─────────────────────────────
 * 회고 장부 「기획이 장으로 올릴 것」 19행 — 화면 시안을 맹검 없이 보이는 것 · 기각 점수를 받은 판을 그대로 보이는 것 · 맹검 뒤 바꾼 시안을
 * 맹검 없이 넘기는 것을 막는다. node tools/미학맹검.js --시안확인 과 시안을 보내는 도구(tools/시안승인.js 등)가 같이 부른다.
 *   대상: 시안 폴더(게시/미학맹검.json → 미학맹검.json → 결과.json 차례) 또는 기록 JSON 파일.
 *   그림들: 지금 보일 시안 그림 — SHA-256(기록 「해시」), 「해시」가 없는 옛 기록은 SHA-1 지문으로 기록의 새 판 그림과 댄다.
 *   예외승인: 기각이 남았는데도 보일 까닭(경고로 통과). 해시불일치 · 기록없음은 예외승인으로 넘지 않는다.
 * → { 통과, 코드(0 · 1), 기록파일, 새판, 막힘: [{ 까닭, 글 }], 경고: [{ 까닭, 글 }], 반복약점, 기각: [번호…], 예외승인 }
 */
const 시안기록이름들 = [path.join('게시', 기록이름), 기록이름, '결과.json'];
function 시안맹검확인({ 대상, 그림들 = [], 예외승인 = null } = {}) {
  const crypto = require('node:crypto');
  const 막힘 = [], 경고 = [];
  const 끝 = (덧) => ({ 통과: !막힘.length, 코드: 막힘.length ? 1 : 0, 막힘, 경고, 반복약점: [], 기각: [], 예외승인: 예외승인 || null, 기록파일: null, 새판: null, ...덧 });
  const 자리 = 대상 ? path.resolve(String(대상)) : null;
  let 기록파일 = null;
  if (자리 && fs.existsSync(자리)) {
    if (fs.statSync(자리).isDirectory()) 기록파일 = 시안기록이름들.map((n) => path.join(자리, n)).find((f) => fs.existsSync(f)) || null;
    else 기록파일 = 자리;
  }
  const 기록 = 기록파일 ? 읽기(기록파일) : null;
  if (!기록 || typeof 기록 !== 'object') {
    막힘.push({ 까닭: '기록없음', 글: 기록파일 ? `맹검 기록을 읽을 수 없다: ${기록파일}` : `맹검 기록이 없다(${자리 || '대상 없음'}에서 ${시안기록이름들.join(' · ')}을 못 찾음) — 보이기 전에 node tools/미학맹검.js <그림> --매체 화면 --참고 "…" --편 <시안 폴더>로 맹검한다` });
    return 끝({ 기록파일 });
  }
  const 옛판번호 = new Set(배열(기록.옛판목록).map((x) => String(x.번호)));
  const 새화면 = 배열(기록.화면).filter((h) => h && !h.옛판 && !옛판번호.has(String(h.번호)));
  const 새낱장 = 배열(기록.낱장).filter((x) => x && !옛판번호.has(String(x.번호)));
  if (!새화면.length && !새낱장.length) {
    막힘.push({ 까닭: '기록없음', 글: `맹검 기록에 판정한 화면이 없다: ${기록파일}` });
    return 끝({ 기록파일, 새판: 0 });
  }
  const 컷 = new Map(새화면.map((h) => [String(h.번호), h.컷 || String(h.번호)]));
  const 기각 = 새낱장.filter((x) => x.판정 === '기각');
  if (기각.length) {
    const 전장 = 기각.length === 새낱장.length;
    const 글 = `${전장 ? `새 판 ${새낱장.length}장 모두 기각` : `새 판 ${새낱장.length}장 가운데 ${기각.length}장 기각`} — ${기각.map((x) => `${컷.get(String(x.번호)) || x.번호}(${x.점수 ?? '—'}점) ${짧게글((x.약점 || [])[0], 50)}`).join(' · ')}`;
    if (예외승인) 경고.push({ 까닭: '기각남음', 글: `${글} — 예외승인으로 보인다: ${예외승인}` });
    else 막힘.push({ 까닭: '기각남음', 글: `${글}. 고쳐 다시 맹검하거나(고친 화면은 --옛판), 그래도 보일 까닭이 있으면 --예외승인 "<까닭>"` });
  }
  const 빠짐 = 배열(기록.빠짐).map(String).filter((n) => !옛판번호.has(n));
  if (빠짐.length) 경고.push({ 까닭: '답없음', 글: `답을 못 받은 화면 ${빠짐.map((n) => 컷.get(n) || n).join(', ')} — 대체 눈(게시/${대체이름})이 덮었는지 본다` });
  for (const 그림 of 그림들) {
    const f = path.resolve(String(그림));
    let 바이트 = null;
    try { 바이트 = fs.readFileSync(f); } catch { 막힘.push({ 까닭: '해시불일치', 글: `그림을 읽을 수 없다: ${그림}` }); continue; }
    const s256 = crypto.createHash('sha256').update(바이트).digest('hex'), s1 = crypto.createHash('sha1').update(바이트).digest('hex');
    const 맞음 = 새화면.find((h) => (h.해시 && h.해시 === s256) || (!h.해시 && h.지문 && h.지문 === s1));
    if (!맞음) 막힘.push({ 까닭: '해시불일치', 글: `${path.basename(f)}(SHA-256 ${s256.slice(0, 12)}…)이 맹검 기록의 어느 새 판 그림과도 다르다 — 맹검 뒤 바뀐 시안이다. 이 그림으로 다시 맹검한다` });
  }
  const 반복약점 = 배열(기록.반복약점);
  if (반복약점.length) 경고.push({ 까닭: '반복약점', 글: `같은 약점이 판을 넘어 이어 나왔다 ${반복약점.length}건 — 고친 판이나 짜임이 다른 판을 견준 뒤에 보인다` });
  return 끝({ 기록파일, 새판: 새낱장.length, 반복약점, 기각: 기각.map((x) => String(x.번호)) });
}

module.exports = { 시안맹검확인, aestheticFindings, aestheticBlock, 막음모드, 카본편집인가, 미확인컷차단인가, 편집참여확인, 편집참여모델들, 편집참여회사들, 문자열모델들, 모델들뽑기, 눈모델, 눈차단됨, 눈회사, 회사들뽑기, AESTHETIC_FROM, LAB_REJECT_FIX_FROM, MODEL_CROSS_FROM, 막힘됨, 막힘증거, 바뀐영상, 대체판정, 대체눈, 뺀눈, 막힘꼴, 기록이름, 대체이름, 눈이름 };
