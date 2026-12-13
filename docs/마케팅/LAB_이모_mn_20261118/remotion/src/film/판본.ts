// 판본(나라별 글, 11-10 LAB 하루 두 편 · 설계 6 · 20) — src/film/판본/<KEY>.json 하나가 판본 하나다.
// 키는 계정 원장(docs/마케팅/sns-계정.json) LAB 계정의 rotationVersion, 없으면 countryCode. 같은 영어라도 나라마다 판본이 따로다.
// 그림 · 한국어(자막 판의 한글 · 목소리) · 소리 · 박자는 정본 하나(data.ts · Film.tsx)이고, 판본은 글 자리와 글꼴만 바꾼다(원본 동결).
// 글이 다 찬 판본만 낸다 — 빈 칸이 있으면 Root가 컴포지션을 등록하지 않고, 편 폴더의 판본렌더.mjs가 그 키를 건너뛰며 빈 칸을 알린다.
// `_`로 시작하는 칸(_설명 · _한도)은 글 쓰는 사람을 위한 안내라 읽지 않는다.
export type LocPack = {
  lang: string; // 언어(계정 원장 language)
  font: string; // 그 나라 글 서체 줄
  lineH: number; // 줄 높이 — 원래 값(1.15)보다 클 때만 쓴다
  hook: string; // 0~1.6초 훅 띠(그 나라 말 — 한국어 「반찬이 다 떨어졌다!」 아래 줄)
  localCall: string; // 몽글이 그 나라 식으로 식당 직원을 부르는 말(날아가는 말 — 몽골판 «Эгч ээ!»)
  cardRead: string; // 카드 「이모」 읽는 법
  cardMean: string; // 카드 「이모」 뜻(엄마의 자매)
  cardUse?: string; // (선택, 12-12 원본 고침) 카드 뜻 줄 아래 「쓰임」 한 줄 — 식당에서 아주머니를 부르는 말. 없거나 빈 글이면 줄 없이 옛 카드 그대로
  cardLeft: string; // 카드 왼쪽 칸 머리 — 「그 나라에서」(아래에 localCall)
  cardRight: string; // 카드 오른쪽 칸 머리 — 「한국에서」(아래에 「이모~!」)
  means: string[]; // 말풍선 줄마다 뜻(data.ts LINES와 같은 번호 열, 9개)
  meanSize: number;
  reads: string[]; // 한국어 줄 읽는 법(같은 번호 열) — 몽골판만 키릴, 다른 판은 로마자
  readSize: number;
  coverAt: number; // 표지(cover.png)로 뜰 초
  // 나라 인사 카드(11-12, 선택 — Greeting.tsx). hello가 빈 글이면 인사 없이 원본 그대로다.
  hello: string;
  helloName: string;
  helloRead: string;
  helloVo: string;
  helloSec: number;
};

// ── 아래는 판본 틀 편들이 같은 꼴로 쓴다(편마다 칸 표만 다르다) ──
type 칸 = '글' | '글?' | '수' | '참거짓' | { 글들: number; 선택?: boolean } | { 수들: number };
const 칸표: Record<Exclude<keyof LocPack, 'cardUse'>, 칸> = {
  lang: '글', font: '글', lineH: '수', hook: '글', localCall: '글', cardRead: '글', cardMean: '글', cardLeft: '글', cardRight: '글',
  means: { 글들: 9 }, meanSize: '수', reads: { 글들: 9 }, readSize: '수',
  coverAt: '수',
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
  if (p.cardUse !== undefined && typeof p.cardUse !== 'string') out.push('cardUse: 글이 아님');
  if (typeof p.hello === 'string' && p.hello.trim()) {
    for (const k of ['helloName', 'helloRead', 'helloVo']) if (typeof p[k] !== 'string' || !(p[k] as string).trim()) out.push(`${k}: 빈 글(인사가 켜진 판본)`);
    if (!(typeof p.helloSec === 'number' && p.helloSec > 0 && p.helloSec <= 3)) out.push('helloSec: 0~3초의 수가 아님');
  }
  return out;
};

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
  .map(({ key, raw }) => ({ key, pack: Object.fromEntries([...Object.keys(칸표), 'cardUse'].filter((k) => raw[k] !== undefined).map((k) => [k, raw[k]])) as LocPack }));
