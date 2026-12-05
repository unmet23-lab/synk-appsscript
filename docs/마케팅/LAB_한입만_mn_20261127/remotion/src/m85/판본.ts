// 판본(나라별 글, 11-10 LAB 하루 두 편 · 설계 6 · 20) — src/m85/판본/<KEY>.json 하나가 판본 하나다(12-05 밤 판본 회차가 옮김 — 종점 판본.ts를 이 편 칸으로).
// LAB 몽골 M85 「한 입만」(11-27). 몽골어는 세 겹 검수(../../../게시/검문/)를 거친 글만 판본/MN.json에(옮기기 전 data.ts의 글 그대로).
// 키는 계정 원장(docs/마케팅/sns-계정.json) LAB 계정의 rotationVersion, 없으면 countryCode. 같은 영어라도 나라마다 판본이 따로다.
// 샷 영상 · 한국어(머리 글 첫 줄 · 말풍선 한글 · 목소리) · 게이지 값 · 소리 · 박자는 정본 하나(data.ts · Film.tsx)이고, 판본은 글 자리와 글꼴만 바꾼다(원본 동결).
// 글이 다 찬 판본만 낸다 — 빈 칸이 있으면 Root가 컴포지션을 등록하지 않고, 편 폴더의 판본렌더.mjs가 그 키를 건너뛰며 빈 칸을 알린다.
// `_`로 시작하는 칸(_설명 · _한도 · _원문)은 글 쓰는 사람을 위한 안내라 읽지 않는다.
export type LocPack = {
  lang: string; // 언어(계정 원장 language)
  font: string; // 그 나라 글 서체 줄 — 머리 글 둘째 줄 · 게이지 이름 · 말풍선 읽기 · 뜻 · 끝 둘째 줄이 함께 쓴다
  lineH: number; // 줄 높이 하한 — 원래 값(머리 글 둘째 줄 1.18 · 읽기 1.2 · 뜻 1.18 · 끝 줄 1.16 · 1.2)보다 클 때만 쓴다
  head: string; // 처음 2초 머리 글 둘째 줄 물음(첫 줄 「“한 입만” —」 아래 · 줄 바꿈 문자로 두 줄까지)
  headSize: number; // 몽골판 58
  gauges: string[]; // 게이지 이름 둘 — 라면 · 치킨
  gaugeSizes: number[]; // 몽골판 44 · 44
  reads: string[]; // 말풍선 한국어 여섯의 읽는 법(몽골판만 키릴, 다른 판은 로마자)
  readSizes: number[]; // 몽골판 모두 54
  means: string[]; // 말풍선 뜻 여섯(data.ts SAYS 차례)
  meanSizes: number[]; // 몽골판 62 · 62 · 54 · 62 · 62 · 56
  endLine: string; // 끝 줄 첫 줄(「“한 입만” = …」 — 한국어가 섞인다)
  endFont: string; // 끝 첫 줄 글꼴 줄 — 몽골판은 한국어 글꼴(SUIT)이 먼저인 줄 그대로, 다른 판은 font와 같다
  endSize: number; // 몽골판 56
  endSub: string; // (선택) 끝 줄 둘째 줄 — 0.8초 뒤에 뜬다. 비우면 안 그린다
  endSubSize: number; // 몽골판 41
  coverAt: number; // 표지(cover.png)로 뜰 초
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
  lang: '글', font: '글', lineH: '수', head: '글', headSize: '수',
  gauges: { 글들: 2 }, gaugeSizes: { 수들: 2 },
  reads: { 글들: 6 }, readSizes: { 수들: 6 }, means: { 글들: 6 }, meanSizes: { 수들: 6 },
  endLine: '글', endFont: '글', endSize: '수', endSub: '글?', endSubSize: '수', coverAt: '수',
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
