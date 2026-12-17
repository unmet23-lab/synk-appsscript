// 판본(나라별 글, 11-10 LAB 하루 두 편 · 설계 6 · 20) — src/film/판본/<KEY>.json 하나가 판본 하나다.
// 키는 계정 원장(docs/마케팅/sns-계정.json) LAB 계정의 rotationVersion, 없으면 countryCode. 같은 영어라도 나라마다 판본이 따로다.
// 그림 · 한국어(말풍선 한글 · 목소리) · 소리 · 박자는 정본 하나(data.ts · Film.tsx)이고, 판본은 글 자리와 글꼴만 바꾼다(원본 동결).
// 글이 다 찬 판본만 낸다 — 빈 칸이 있으면 Root가 컴포지션을 등록하지 않고, 편 폴더의 판본렌더.mjs가 그 키를 건너뛰며 빈 칸을 알린다.
// `_`로 시작하는 칸(_설명 · _한도)은 글 쓰는 사람을 위한 안내라 읽지 않는다.
export type LocPack = {
  lang: string; // 언어(계정 원장 language)
  font: string; // 그 나라 글 서체 줄(키릴 · 로마자는 Inter Tight · SUIT, 그 밖의 문자는 시스템 글꼴을 뒤에)
  lineH: number; // 줄 높이 — 원래 값(뜻 1.16 · 꼬리 1.15 · 상황 줄 · 끝 카드 1.2)보다 클 때만 쓴다(버마 · 타이 글자처럼 위아래가 긴 문자)
  boss: string; // 할머니 이름표(0~2.3초 「👆 …」 — 칸 이름은 원본 틀 그대로 boss)
  scene: string; // 첫 2초 카드 — 할머니 얼굴 오른쪽 상황 한 줄(0~4.4초)
  sceneSize: number;
  level: string; // 단계 알약 — {n} 자리에 단계 수(몽골판 「Түвшин {n}」)
  // 큰절 칸(4.6~7.4초) 알약의 {n} 자리 낱말(선택 — 12-01 원본 고칠 것 「MAX가 박힌 로마자」). 비우거나 없으면 원본 그대로 「MAX」.
  // 칸표 밖에서 따로 읽는다 — 이 칸이 없는 판본 글은 그대로 통과하고 글.json도 바뀌지 않는다(지도 「level.max」는 선택 칸).
  levelMax?: string;
  // 반말 두 칸(8.2~9.4초 · 10.6~13.9초) 빨간 「0 ✗」 알약 아래에 왜 틀렸는지 한 줄(선택 — 12-14 원본 고칠 것 「반말 칸에서 0 ✗인 까닭이 글로 안 보임」).
  // levelMax처럼 칸표 밖에서 따로 읽는다 — 비우거나 없으면 옛 화면과 같다(지도 「level.why1 · level.why2」는 선택 칸).
  zeroWhy?: string;
  // 끝 두 박을 순하게(선택 — 12-18 원본 고칠 것 「케이크 뛰어들기가 음식을 망가뜨리는 장면으로 읽힘」, MM · NP · UZ · JP 쉼).
  // true면 11.45초부터 케이크에 얼굴부터 뛰어드는 g10 · 크림 범벅 g11 대신, 볼에 크림을 살짝 묻힌 채 케이크에 기대 버티는 g9를 끝까지 둔다(케이크는 그대로).
  // levelMax처럼 칸표 밖에서 따로 읽는다 — 없거나 false면 옛 화면과 같다(지도 ko.8 · endCard 「장면갈래」 softEnd).
  softEnd?: boolean;
  reads: string[]; // 배울 세 낱말(생일 축하해 · 생일 축하해요 · 생신 축하드려요) 읽는 법 — 몽골판만 키릴, 다른 판은 로마자
  means: string[]; // 말풍선 뜻 줄 여덟(data.ts CELLS의 b 차례 — 큰절 세 칸 · 「후우~!」 두 칸은 한 줄)
  meanSizes: number[];
  tags: string[]; // 말풍선 아래 「→ …」 꼬리 줄 여덟(빈 글이면 그 말풍선엔 없음)
  endCard: string; // 끝 카드(선택) — 12.5초부터 상황 줄 자리(이 칸이나 ask가 차면 편이 0.8초 길다 — data.ts END_HOLD)
  endSize: number;
  ask: string; // 끝 질문(선택) — 끝 카드 아래 줄
  askSize: number;
  coverAt: number; // 표지(cover.png)로 뜰 초 — 새 판본은 첫 2초 카드 자리(인사가 있는 판본은 인사 길이만큼 뒤)
  // 나라 인사 카드(11-12, 선택 — Greeting.tsx). hello가 빈 글이면 인사 없이 원본 그대로다.
  hello: string; // 인사말(그 나라 말) — 인사 그림에 펠트 글자로 구워져 있다(화면 글꼴로 얹지 않는다)
  helloName: string; // 한글 나라 이름(느낌표까지) — 구운 글자
  helloRead: string; // 나라 이름 읽는 법(로마자) — 구운 글자
  helloVo: string; // 몽글 목소리(소진)가 읽는 글 — public/greet/<KEY>.wav
  helloSec: number; // 인사 길이(초) — 그만큼 원본이 뒤로 밀린다
};

// ── 아래는 다섯 편이 같은 꼴로 쓴다(편마다 칸 표만 다르다) ──
// 칸 꼴: 글(빈 글 안 됨) · 글?(선택 — 비우면 그 자리를 그리지 않음) · 수 · 참거짓 · 글들(개수 고정, 선택이면 빈 글 됨) · 수들
type 칸 = '글' | '글?' | '수' | '참거짓' | { 글들: number; 선택?: boolean } | { 수들: number };
const 칸표: Record<keyof LocPack, 칸> = {
  lang: '글', font: '글', lineH: '수', boss: '글', scene: '글', sceneSize: '수', level: '글', reads: { 글들: 3 }, means: { 글들: 8 }, meanSizes: { 수들: 8 },
  tags: { 글들: 8, 선택: true }, endCard: '글?', endSize: '수', ask: '글?', askSize: '수', coverAt: '수',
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
  .map(({ key, raw }) => ({
    key,
    pack: { ...(Object.fromEntries(Object.keys(칸표).map((k) => [k, raw[k]])) as LocPack), levelMax: typeof raw.levelMax === 'string' ? raw.levelMax : '', zeroWhy: typeof raw.zeroWhy === 'string' ? raw.zeroWhy : '', softEnd: raw.softEnd === true },
  }));
