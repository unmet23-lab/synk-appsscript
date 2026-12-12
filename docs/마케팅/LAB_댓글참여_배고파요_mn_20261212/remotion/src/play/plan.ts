// 참여그래픽 · 댓글참여 포맷별 장면 차례와 길이(초) — 16~22초. 생일한국이름은 첫 편(LAB_참여그래픽_생일한국이름_mn_20261210, 22.0초)에서 검증한 길이다. 화면(timeline.ts)과 새편.mjs 기획표가 이 한 표를 같이 읽는다.
// 장면 바탕은 순수 흑 #0A0A0A ↔ 에디토리얼 종이 #FAF8F4를 번갈아 쓴다(첫 장면 바탕은 슬롯 날짜로 번갈아 고른다).
export type SceneKind = 'hook' | 'months' | 'days' | 'example' | 'quote' | 'write' | 'options' | 'countdown' | 'note' | 'cta';
export type ScenePlan = { kind: SceneKind; sec: number };

export const SCENE_PLAN: Record<string, ScenePlan[]> = {
  생일한국이름: [
    { kind: 'hook', sec: 2.6 },
    { kind: 'months', sec: 3.8 },
    { kind: 'days', sec: 4.7 },
    { kind: 'example', sec: 5.1 },
    { kind: 'cta', sec: 5.8 },
  ],
  댓글한줄한글: [
    { kind: 'hook', sec: 3.0 },
    { kind: 'quote', sec: 2.8 },
    { kind: 'write', sec: 7.2 },
    { kind: 'cta', sec: 3.5 },
  ],
  '3초발음퀴즈': [
    { kind: 'hook', sec: 3.2 },
    { kind: 'options', sec: 5.0 },
    { kind: 'countdown', sec: 3.0 },
    { kind: 'cta', sec: 4.8 },
  ],
  // 12-13 이 편: 훅 3.0 · 물음 3.0 · 획순 5.5 · 풀이 4.5(12.8초 핵심 답) · 끝 4.5 = 20.5초
  댓글사연풀이: [
    { kind: 'hook', sec: 3.0 },
    { kind: 'quote', sec: 3.0 },
    { kind: 'write', sec: 5.5 },
    { kind: 'note', sec: 4.5 },
    { kind: 'cta', sec: 4.5 },
  ],
  참여한글퀴즈: [
    { kind: 'hook', sec: 3.0 },
    { kind: 'write', sec: 5.0 },
    { kind: 'options', sec: 1.5 },
    { kind: 'countdown', sec: 3.0 },
    { kind: 'cta', sec: 4.0 },
  ],
};
