// 판본(나라별 글, 11-10 LAB 하루 두 편 · 설계 6 · 20) — src/m110/판본/<KEY>.json 하나가 판본 하나다(12-16 택시 m73 판본.ts를 이 편 칸으로).
// LAB 몽골 M112 「물은 셀프」(12-19) — M110 판본.ts를 이 편 칸으로. 몽골판 글은 판본/MN.json.
// 키는 계정 원장(docs/마케팅/sns-계정.json) LAB 계정의 rotationVersion, 없으면 countryCode.
// 샷 영상 · 한국어(말풍선 한글 · 머리 한글 · 목소리) · 소리 · 박자 · 카메라는 정본 하나(data.ts · Film.tsx)이고, 판본은 글 자리와 글꼴 · 글자 크기만 바꾼다(원본 동결).
// 글이 다 찬 판본만 낸다 — 빈 칸이 있으면 Root가 컴포지션을 등록하지 않고, 편 폴더의 판본렌더.mjs가 그 키를 건너뛰며 빈 칸을 알린다.
// `_`로 시작하는 칸(_설명 · _한도 · _원문)은 글 쓰는 사람을 위한 안내라 읽지 않는다.
export type LocPack = {
  lang: string; // 언어(계정 원장 language)
  font: string; // 그 나라 글 서체 줄 — 머리 번역 · 위 띠 · 알약 · 말풍선 읽기 · 뜻이 함께 쓴다. 말풍선 폭은 첫 글꼴 이름으로 잰다
  lineH: number; // 줄 높이 하한 — 원래 값(머리 1.2 · 말풍선 읽기 · 뜻 1.18)보다 클 때만 쓴다. 몽골판 1.12
  head: string; // 처음 2.0초 붉은 식당 메뉴판 아래 줄 — 한국 식당에서 물은 누가 가져다줘?
  headSize: number; // 몽골판 46
  tops: string[]; // 위 전환 띠 하나(6.0~7.6초 — 10분 뒤…)
  topSizes: number[]; // 몽골판 56
  pills: string[]; // 알약 둘(④ 빨강 ✗ · ⑤ 초록 ✓ — 표시 글자까지 판본 글에 적는다)
  reads: string[]; // 배우는 말 하나(⑥ 「물은 셀프!」)의 읽는 법(몽골판만 키릴, 다른 판은 로마자)
  sign: string; // 벽 팻말 「물은 셀프」 아래 작은 줄
  cover: string; // 표지 메뉴판 둘째 줄
  readSizes: number[]; // 몽골판 52
  means: string[]; // 말풍선 뜻 열(data.ts SAYS 차례)
  meanSizes: number[]; // 몽골판 48 · 48 · 48 · 46 · 46 · 48 · 48 · 50 · 46 · 48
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
  lang: '글', font: '글', lineH: '수',
  head: '글', headSize: '수', tops: { 글들: 1 }, topSizes: { 수들: 1 },
  pills: { 글들: 2 }, reads: { 글들: 1 }, readSizes: { 수들: 1 }, sign: '글', cover: '글', means: { 글들: 10 }, meanSizes: { 수들: 10 }, coverAt: '수',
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
