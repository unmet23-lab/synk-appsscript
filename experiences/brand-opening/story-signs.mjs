// 마스코트 이야기 사진 속 빈 이름표·안내판에 이야기 글의 한국어를 얹던 자리표(10-14 시안 ①).
// 12-17 마린 · 까몽 퇴역과 함께 마스코트 이야기 사진을 걷었다. 생활 이야기 여섯 팩은 모두 사람 이야기 사진
// (synk-world-app/life-content.mjs PEOPLE_STORY)을 쓰고, 그 사진에는 얹을 글자 자리가 없다.
// 다시 마스코트 이야기 사진을 구우면 이 표에 팩마다 {text, kind:'tag'|'board'|'led', voice, box:[왼쪽,위,오른쪽,아래](%)}를 다시 잰다.
// voice: 누르면 나는 소리 assets/story-voice/<voice>.mp3.
export const STORY_SIGNS=Object.freeze({});
export const storySigns=pack=>STORY_SIGNS[pack]||[];
