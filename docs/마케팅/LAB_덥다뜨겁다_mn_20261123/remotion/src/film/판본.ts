// 판본(나라별 글, 11-10 LAB 하루 두 편 · 설계 6 · 20) — src/film/판본/<KEY>.json 하나가 판본 하나다(12-11 밤 판본 회차가 판본 틀로 옮김 — 놀랐을때 · 더먹어를 본뜸).
// LAB 몽골 M48 「더워 · 뜨거워」(11-23). 몽골어는 세 겹 검수(../../../게시/검문/mn_화면.txt)를 거친 글만 판본/MN.json에.
// 키는 계정 원장(docs/마케팅/sns-계정.json) LAB 계정의 rotationVersion, 없으면 countryCode. 같은 영어라도 나라마다 판본이 따로다.
// 그림 · 한국어(말풍선 한글 · 낱말 상자 · 목소리) · 소리 · 박자 · 카메라는 정본 하나(Film.tsx)이고, 판본은 글 자리와 글꼴 · 글자 크기만 바꾼다(원본 동결).
// 글이 다 찬 판본만 낸다 — 빈 칸이 있으면 Root가 컴포지션을 등록하지 않고, 편 폴더의 판본렌더.mjs가 그 키를 건너뛰며 빈 칸을 알린다.
// `_`로 시작하는 칸(_설명 · _한도 · _원문)은 글 쓰는 사람을 위한 안내라 읽지 않는다. 키릴 읽는 법은 우리 몽골 편 규칙(ㅓ=ө · ㅜ=у · ㅡ=ы).
// 글자 크기 칸의 몽골판 값은 옮기기 전 Film.tsx에 박혀 있던 값 그대로다(옮기기 전 · 뒤 렌더가 같다 — 영상같은가).
export type LocPack = {
  lang: string; // 언어(계정 원장 language)
  font: string; // 그 나라 글 서체 줄(키릴 · 로마자는 Inter Tight · SUIT, 그 밖의 문자는 시스템 글꼴을 뒤에)
  lineH: number; // 그 나라 글의 줄 높이 하한 — 생각 구름 max(1.16, lineH) · 말풍선 뜻 · 위 띠 · 상자 뜻 max(1.15, lineH)
  head: string; // 0~3.55초 생각 구름 속 머리 글(물음)
  headSize: number; // 몽골판 52
  hook: string; // 0~1.7초 몽글 말풍선(그 나라 말만 — 한글 줄 없음)
  hookSize: number; // 몽골판 66
  means: string[]; // 말풍선 뜻 줄 일곱
  meanSizes: number[]; // 몽골판 50 · 40 · 50 · 50 · 50 · 50 · 50
  boxSubs: string[]; // 낱말 상자 아래 뜻 둘(더워 · 뜨거워)
  subSize: number; // 몽골판 54
  reads: string[]; // 낱말 상자 🔊 읽는 법 둘(몽골판만 키릴, 다른 판은 로마자)
  readSize: number; // 몽골판 60
  wrong: string; // 상상 칸 위 띠(틀린 말 「계란이 더워!」의 반박)
  wrongSize: number; // 몽골판 64
  endA: string; // 끝 낱말 상자 왼쪽(더워) 아래 뜻
  endB: string; // 끝 낱말 상자 오른쪽(뜨거워) 아래 뜻
  endSize: number; // 몽골판 50
  coverAt: number;
  // 나라 인사 카드(11-12, 선택 — Greeting.tsx). hello가 빈 글이면 인사 없이 원본 그대로다.
  hello: string;
  helloName: string;
  helloRead: string;
  helloVo: string;
  helloSec: number;
};

// ── 아래는 여러 편이 같은 꼴로 쓴다(편마다 칸 표만 다르다) ──
// 칸 꼴: 글(빈 글 안 됨) · 글?(선택 — 비우면 그 자리를 그리지 않음) · 수 · 참거짓 · 글들(개수 고정, 선택이면 빈 글 됨) · 수들
type 칸 = '글' | '글?' | '수' | '참거짓' | { 글들: number; 선택?: boolean } | { 수들: number };
const 칸표: Record<keyof LocPack, 칸> = {
  lang: '글', font: '글', lineH: '수', head: '글', headSize: '수', hook: '글', hookSize: '수',
  means: { 글들: 7 }, meanSizes: { 수들: 7 }, boxSubs: { 글들: 2 }, subSize: '수', reads: { 글들: 2 }, readSize: '수',
  wrong: '글', wrongSize: '수', endA: '글', endB: '글', endSize: '수', coverAt: '수',
  hello: '글?', helloName: '글?', helloRead: '글?', helloVo: '글?', helloSec: '수',
};

// 판본 글에서 빈 칸 · 틀린 꼴을 찾는다(없으면 빈 배열)
export const 빈칸 = (p: Record<string, unknown>): string[] => {
  const out: string[] = [];
  for (const [k, kind] of Object.entries(칸표) as [string, 칸][]) {
    const v = p[k];
    if (kind === '글' || kind === '글?') {
      if (typeof v !== 'string') out.push(`${k}: 글이 아님`);
      else if (kind === '글' && !v.trim()) out.push(`${k}: 빈 글`);
    } else if (kind === '수') {
      if (typeof v !== 'number' || !Number.isFinite(v)) out.push(`${k}: 수가 아님`);
    } else if (kind === '참거짓') {
      if (typeof v !== 'boolean') out.push(`${k}: true/false가 아님`);
    } else if ('수들' in kind) {
      if (!Array.isArray(v) || v.length !== kind.수들 || v.some((x) => typeof x !== 'number' || !Number.isFinite(x))) out.push(`${k}: 수 ${kind.수들}개가 아님`);
    } else if (!Array.isArray(v) || v.length !== kind.글들) out.push(`${k}: 글 ${kind.글들}개가 아님`);
    else
      v.forEach((x, i) => {
        if (typeof x !== 'string') out.push(`${k}[${i}]: 글이 아님`);
        else if (!kind.선택 && !x.trim()) out.push(`${k}[${i}]: 빈 글`);
      });
  }
  // 나라 인사 — 인사말이 있으면 나라 이름 · 읽는 법 · 목소리 글도 있어야 하고 길이는 0~3초
  if (typeof p.hello === 'string' && p.hello.trim()) {
    for (const k of ['helloName', 'helloRead', 'helloVo']) if (typeof p[k] !== 'string' || !(p[k] as string).trim()) out.push(`${k}: 빈 글(인사가 켜진 판본)`);
    if (!(typeof p.helloSec === 'number' && p.helloSec > 0 && p.helloSec <= 3)) out.push('helloSec: 0~3초의 수가 아님');
  }
  return out;
};

// 판본 폴더의 JSON을 번들 때 모두 묶는다(rspack · webpack의 require.context — 파일을 더하면 다음 번들에 저절로 든다)
type 묶음 = { keys(): string[]; (id: string): unknown };
declare global {
  namespace NodeJS {
    interface Require {
      context(dir: string, deep: boolean, re: RegExp): 묶음;
    }
  }
}
const ctx: 묶음 = require.context('./판본', false, /^\.\/[A-Z]{2}\.json$/);
const 키들: string[] = [...new Set(ctx.keys().map((k: string) => k.replace(/^.*\/([A-Z]{2})\.json$/, '$1')))].sort();
export const 판본들: { key: string; pack: LocPack }[] = 키들
  .map((key) => ({ key, raw: ctx(`./${key}.json`) as Record<string, unknown> }))
  .filter(({ raw }) => 빈칸(raw).length === 0)
  .map(({ key, raw }) => ({ key, pack: Object.fromEntries(Object.keys(칸표).map((k) => [k, raw[k]])) as LocPack }));
