// Model facts and option labels: docs/마케팅/PULSE_AI모델_캐스팅_20260930/roster-v2.json.
// Models are shown with photos only (2026-10-22 founder decision): per-model reference films
// (the ad/runway slots) were withdrawn, and finished SYNK films live in films-view.mjs.
// The portrait (`image`) is the casting book build's site/img/<code>/hero-s.webp, and `photos` are byte copies of
// the same build's site/img/<code>/<shot>-s.webp (fullbody · look-1 · look-2 · context, 720px); labels follow
// roster-v2.json looks and catalog.json shotLabels.context. Everything is byte-identical to synk.im/pulse/casting,
// so a model a client picks in the casting book can be picked in the project too. Descriptions are
// roster-v2.json impressions (M03 follows the 2026-10-23 founder decision 「힙한 · 4차원」).
// `gender` is roster-v2.json `gender` (남 · 여); the clothing choices read it (casting-view MALE_MODELS).
// 2026-11-03: models carry no voices (founder decision 「둘 다 전부 빼기」). Voices are acted for each ad
// scene and played at the draft stage instead; the old A/B/C samples are kept outside the public
// folder in archive/casting-voice-20261103/ (company folder). Do not add a `voices` field back.
// 2026-12-09 (founder decision 「옛 스톡모델은 싹다 지워 기록에서도 지워. 나만 남겨줘」): the twelve earlier stock models
// were deleted with their photos. M03 유호, the model based on the founder himself, is the only one kept from that set.

// 2026-11-03: the two idol teams (OPALINE F08 · F09 · F10 · F11, SWELL M07 · M08 · M09 · M10 — replaced 2026-12-07, see below) were added in the book's
// order with the same rule — portrait = hero-s.webp, photos = <shot>-s.webp from the style-v4 casting book build.
// 2026-12-07: the boy group was replaced — M07 · M08 · M09 · M10 are now SWELL (노아 · 시우 · 재윤 · 유찬, 2K heroes and
// the 세트_swell set), copied from the casting book build by the same rule (portrait, photos and hair 2 · 3).
// 2026-12-08: the girl group OPALIN was redesigned — F08 · F09 · F10 · F11 are now 윤슬 · 세린 · 미아 · 소이 (2K heroes and
// the 세트_opalin set; old 로하 · 새봄 · 해인 deleted), copied from the casting book build by the same rule.
// 2026-12-08: the second girl group RIVET (F12 · F13 · F14 · F15 — 카린 · 레아 · 루이 · 보니, 세트_rivet) and the second boy group
// NOCTIN (M11 · M12 · M13 · M14 — 태혁 · 카일 · 제이든 · 도하, 세트_noctin) joined after M10 in roster-v2.json's order,
// copied from the casting book build by the same rule (portrait, photos and hair 2 · 3).

// 2026-11-09 (i18n pass 2): customer-facing words (description · hairLabels · photo labels) are marked with k() —
// the values stay Korean (the server and the casting code compare them), and screens translate them with t() when drawn.
// Names and codes stay as they are: a name is drawn as t(name, null, 'model'), and gender is read by code (i18n-skip lines).
import { k } from './i18n.mjs';

const photos =(file, [look1, look2], scene) => [
  { kind: 'fullbody', label: k('전신'), src: `./assets/casting/photos/${file}-fullbody.webp` },
  { kind: 'look', label: look1, src: `./assets/casting/photos/${file}-look-1.webp` },
  { kind: 'look', label: look2, src: `./assets/casting/photos/${file}-look-2.webp` },
  { kind: 'scene', label: scene, src: `./assets/casting/photos/${file}-context.webp` },
];

export const CASTING_MODELS = Object.freeze([
  {
    id: 'M03', name: '유호', gender: '남', description: k('힙한 · 4차원 · SYNK 창업자 본인 기반'), // i18n-skip
    image: './assets/casting/m03.webp',
    hairLabels: [k('기본 · 콘로우'), k('짧은 투블럭'), k('어깨 길이 생머리')],
    photos: photos('m03', [k('스트리트'), k('세미 포멀')], k('음악 작업실 · 믹싱 데스크')),
  },
  {
    id: 'F08', name: '윤슬', gender: '여', description: k('상큼한 · 세련된 · 믿음직한'), // i18n-skip
    image: './assets/casting/f08.webp',
    hairLabels: [k('기본 · 턱선 칼단발'), k('양쪽 귀 뒤로 넘긴 단발'), k('윗머리 작은 반묶음')],
    photos: photos('f08', [k('초크 화이트 박시 재킷 · 코발트 니트(시그니처)'), k('오팔 펄 유틸리티 · 화이트 와이드(스테이지)')], k('볕 좋은 야외 카페 · 머그잔')),
  },
  {
    id: 'F09', name: '세린', gender: '여', description: k('청순한 · 세련된 · 우아한'), // i18n-skip
    image: './assets/casting/f09.webp',
    hairLabels: [k('기본 · 실버 라벤더 롱'), k('낮은 트위스트 로우번'), k('한쪽 어깨 S웨이브')],
    photos: photos('f09', [k('펄 아이보리 니트 · 라벤더 플리츠(로맨틱)'), k('오팔 오간자 트렌치 · 실버 와이드(스테이지)')], k('유리 온실 · 플라워 화보')),
  },
  {
    id: 'F10', name: '미아', gender: '여', description: k('상큼한 · 발랄한 · 친근한'), // i18n-skip
    image: './assets/casting/f10.webp',
    hairLabels: [k('기본 · 허니 브라운 웨이브'), k('하이 포니테일'), k('내추럴 반묶음')],
    photos: photos('f10', [k('버터 크림 카디건 · 베이지 와이드(일상)'), k('스카이블루 크롭 재킷 · 아이보리 카고(스테이지)')], k('바닷가 산책로 · 스파클링 워터')),
  },
  {
    id: 'F11', name: '소이', gender: '여', description: k('발랄한 · 개성 있는 · 상큼한'), // i18n-skip
    image: './assets/casting/f11.webp',
    hairLabels: [k('기본 · 트윈 브레이드 롱'), k('하이 트윈 번(뿌까머리)'), k('귀 뒤로 넘긴 흑발 생머리')],
    photos: photos('f11', [k('네이비 집업 · 연청 와이드(일상)'), k('실버 화이트 윈드브레이커 · 카고(스테이지)')], k('연습실 · 댄스 후 휴식')),
  },
  {
    id: 'M07', name: '노아', gender: '남', description: k('상큼한 · 친근한 · 따뜻한'), // i18n-skip
    image: './assets/casting/m07.webp',
    hairLabels: [k('기본 · 애쉬 브라운 웨이브'), k('이마 드러낸 가른 머리'), k('부드러운 컬리 펌')],
    photos: photos('m07', [k('크림 후드 · 카키 유틸리티 재킷 · 연청 데님'), k('스웰 블루 트랙 재킷 · 화이트 티 · 인디고 데님')], k('루프탑 카페 · 아이스 라떼')),
  },
  {
    id: 'M08', name: '시우', gender: '남', description: k('세련된 · 청순한 · 차분한'), // i18n-skip
    image: './assets/casting/m08.webp',
    hairLabels: [k('기본 · 칠흑 허쉬 장발'), k('반묶음 장발'), k('귀 뒤로 넘긴 슬릭 장발')],
    photos: photos('m08', [k('아이보리 립 니트 폴로 · 차콜 와이드 팬츠'), k('글레이셔 블루 크롭 블루종 · 크림 셔츠 · 인디고 데님')], k('햇살 드는 갤러리 · 유리 향수병')),
  },
  {
    id: 'M09', name: '재윤', gender: '남', description: k('힙한 · 개성 있는 · 발랄한'), // i18n-skip
    image: './assets/casting/m09.webp',
    hairLabels: [k('기본 · 블루블랙 숏 샤기'), k('이마 반쯤 올린 리프 숏컷'), k('깔끔하게 내린 크롭컷')],
    photos: photos('m09', [k('차콜 스웨트셔츠 · 연청 카고 데님'), k('네이비 테크 베스트 · 화이트 롱슬리브 · 실버 체인')], k('서울 스케이트 광장 · 탄산 캔')),
  },
  {
    id: 'M10', name: '유찬', gender: '남', description: k('지적인 · 개성 있는 · 친근한'), // i18n-skip
    image: './assets/casting/m10.webp',
    hairLabels: [k('기본 · 애쉬 브라운 텍스처 컷'), k('이마 드러낸 쉼표 머리'), k('라운드 안경 컬리 펌')],
    photos: photos('m10', [k('버터 크림 카디건 · 코발트 티 · 생지 데님'), k('스트라이프 셔츠 · 블랙 스트리트 베스트 · 헤드폰')], k('햇살 드는 음악 작업실 · 건반과 헤드폰')),
  },
  {
    id: 'F12', name: '카린', gender: '여', description: k('세련된 · 강렬한 · 개성 있는'), // i18n-skip
    image: './assets/casting/f12.webp',
    hairLabels: [k('기본 · 5:5 백금발 슬릭 롱'), k('슬릭 하이 포니테일'), k('로우 시뇽 번')],
    photos: photos('f12', [k('리퀴드 실버 블루종 · 화이트 울 팬츠(시그니처)'), k('도브 그레이 오버사이즈 블레이저(하이패션)')], k('볕 드는 하얀 벽 앞 · 은빛 향수병')),
  },
  {
    id: 'F13', name: '레아', gender: '여', description: k('강렬한 · 세련된 · 개성 있는'), // i18n-skip
    image: './assets/casting/f13.webp',
    hairLabels: [k('기본 · 5:5 칠흑 롱 스트레이트'), k('하이 하프업 포니테일'), k('사이드 스윕 글로시 웨이브')],
    photos: photos('f13', [k('코발트 더블칼라 셔츠재킷 · 블랙 플리츠(시그니처)'), k('블랙 코발트 트랙 재킷 · 플리츠(스테이지)')], k('서울 옥상 · 스킨케어 병')),
  },
  {
    id: 'F14', name: '루이', gender: '여', description: k('힙한 · 개성 있는 · 강렬한'), // i18n-skip
    image: './assets/casting/f14.webp',
    hairLabels: [k('기본 · 칠흑 숏 울프컷'), k('웨트 올백 숏컷'), k('차콜 비니 숏컷')],
    photos: photos('f14', [k('화이트 본디드 재킷 · 생지 와이드 데님(시그니처)'), k('슬레이트 후드집업 · 로우 데님(일상)')], k('하얀 돌 테라스 · 은빛 캔')),
  },
  {
    id: 'F15', name: '보니', gender: '여', description: k('발랄한 · 개성 있는 · 친근한'), // i18n-skip
    image: './assets/casting/f15.webp',
    hairLabels: [k('기본 · 미드나잇 블루블랙 보브'), k('하프업 미니 번(보브 뿌까)'), k('실버 헤어핀 슬릭 보브')],
    photos: photos('f15', [k('화이트 유틸리티 베스트 · 코발트 티 · 버뮤다(시그니처)'), k('오트밀 청키 집업 카디건 · 캠코더(일상)')], k('은빛 조형물 광장 · 캠코더')),
  },
  {
    id: 'M11', name: '태혁', gender: '남', description: k('시크한 · 듬직한 · 고급스러운'), // i18n-skip
    image: './assets/casting/m11.webp',
    hairLabels: [k('기본 · 웨트 칠흑 레이어드 장발'), k('슬릭 브러시드 백 장발'), k('로우 하프업 번 장발')],
    photos: photos('m11', [k('옵시디언 이중 캐시미어 롱코트(시그니처)'), k('차콜 더블 브레스트 울 수트(하이패션)')], k('어두운 콘크리트 홀 · 손목시계')),
  },
  {
    id: 'M12', name: '카일', gender: '남', description: k('고급스러운 · 신비로운 · 세련된'), // i18n-skip
    image: './assets/casting/m12.webp',
    hairLabels: [k('기본 · 아이스 플래티넘 숏 크롭'), k('플래티넘 마이크로 텍스처 크롭'), k('슬릭 업 플래티넘 하이패션')],
    photos: photos('m12', [k('초크 아이보리 카프스킨 블루종(시그니처)'), k('미드나잇 울 롱코트 · 펄 터틀넥(하이패션)')], k('빛이 비껴드는 벽 앞 · 유리 향수병')),
  },
  {
    id: 'M13', name: '제이든', gender: '남', description: k('시크한 · 개성 있는 · 날카로운'), // i18n-skip
    image: './assets/casting/m13.webp',
    hairLabels: [k('기본 · 칠흑 텍스처 숏컷'), k('웨트 브러시드 백 하이패션'), k('내추럴 웨이브 가르마 컷')],
    photos: photos('m13', [k('슬레이트 스톰케이프 블레이저 코트(시그니처)'), k('블랙 유광 가죽 집업 재킷(스테이지)')], k('콘크리트 작업실의 턴테이블')),
  },
  {
    id: 'M14', name: '도하', gender: '남', description: k('지적인 · 차분한 · 세련된'), // i18n-skip
    image: './assets/casting/m14.webp',
    hairLabels: [k('기본 · 림리스 안경과 시스루 가르마'), k('림리스 안경과 7:3 슬릭 파트'), k('림리스 안경과 웨이브 텍스처 뱅')],
    photos: photos('m14', [k('비대칭 차콜 아이보리 드레이프 니트(시그니처)'), k('미드나잇 차콜 오버셔츠 · 화이트 티(스튜디오)')], k('콘크리트 스튜디오 · 작은 스피커')),
  },
]);

// 2026-11-10 outfit · hair picks (direction step): each model's three outfits (the base full-body outfit · look 1 · look 2)
// and three hair styles (the portrait's hair · hair 2 · hair 3) are photos already in this app — the same faces, nothing new
// is generated. Hair 2 · 3 are byte copies of the casting book build's hair-2-s · hair-3-s.webp, kept next to `photos`.
// The ids are what the server stores (castingSelection.outfit · .hair): an outfit id is its photo file key, and the hair ids
// keep the earlier stored values (original · look-2 · look-3 = hair 1 · 2 · 3). Labels stay Korean here; screens translate.
// Hair 1 is the portrait, as in the casting book (its hair-1 is hero).
export const OUTFIT_IDS = Object.freeze(['fullbody', 'look-1', 'look-2']);
export const HAIR_IDS = Object.freeze(['original', 'look-2', 'look-3']);
export const BASE_OUTFIT = k('기본 옷');
// M13's look 1 is a wide scene with a small figure, so a photo cell could not show the clothes. Look 1 borrows the base photo
// there (2026-12-19): the same clothes, head to shoes. The casting photo wall still shows the scene itself.
const LOOK_1_FROM_BASE = new Set(['M13']);
export function modelLooks(id) {
  const model = CASTING_MODELS.find(item => item.id === id);
  if (!model) return null; // IP01..IP06 (ORIGINAL_CHARACTERS) have no outfits or hair — callers get null.
  const file = model.id.toLowerCase(), [full, look1, look2] = model.photos;
  return {
    outfits: [
      { id: 'fullbody', label: BASE_OUTFIT, src: full.src },
      { id: 'look-1', label: look1.label, src: LOOK_1_FROM_BASE.has(model.id) ? full.src : look1.src },
      { id: 'look-2', label: look2.label, src: look2.src },
    ],
    hairs: HAIR_IDS.map((hair, index) => ({ id: hair, label: model.hairLabels[index], src: index ? `./assets/casting/photos/${file}-hair-${index + 1}.webp` : model.image })),
  };
}
// 2026-12-19: in the base full-body photo these models wear their look 1 clothes (same outfit, another backdrop), so a screen
// that offers outfits shows those clothes once: the one already picked, otherwise look 1 under its own name. modelLooks above
// keeps all three, so every stored pick still finds its name and photo. Add a model here only when both photos match.
export const BASE_IS_LOOK_1 = Object.freeze(['F08', 'F12', 'F13', 'F14', 'F15', 'M11', 'M12', 'M13', 'M14']);
export function outfitChoices(id, picked = '') {
  const outfits = modelLooks(id)?.outfits || [], twin = picked === 'fullbody' ? 'look-1' : 'fullbody';
  return BASE_IS_LOOK_1.includes(id) ? outfits.filter(item => item.id !== twin) : outfits;
}

// 2026-12-08 three-axis roster: the customer screens show only the virtual idols and the original characters (six since 2026-12-20, when MORU joined).
// M03 유호 (the founder-based model) stays in CASTING_MODELS for the casting book and rooms but is not in ACTIVE_ROSTER_MODELS.
// Keep prior model identifiers available for saved selections. New selections follow the current casting book.
// Original characters are studio key visuals (16:9) copied to assets/casting/ip/; they carry no outfits, hair or casting-book film.
const character = (id, name, nameEn, file, description) => ({
  id, name, nameEn, gender: '캐릭터', category: 'character', // i18n-skip
  image: `./assets/casting/ip/${file}-studio-169.webp`,
  description,
  photos: [{ kind: 'scene', label: k('스튜디오 정본'), src: `./assets/casting/ip/${file}-studio-169.webp` }],
});
export const ORIGINAL_CHARACTERS = Object.freeze([
  character('IP01', '몽글', 'MONGLE', 'mongle', k('따뜻한 코랄 펠트 정령, 친근하고 포근한 무드')), // i18n-skip
  character('IP02', '솔리오', 'SOLIO', 'solio', k('매트 블랙 오브제 정령, 깔끔한 AI와 비즈니스 무드')), // i18n-skip
  character('IP03', '노야', 'NOYA', 'noya', k('시크한 인디고 벨벳 고양이, 카페와 트렌디한 숏폼 무드')), // i18n-skip
  character('IP04', '유주', 'YUZU', 'yuzu', k('포근한 연한 레몬빛 니트 요정, 웰니스와 감성 리빙 무드')), // i18n-skip
  character('IP05', '비토', 'BITO', 'bito', k('하늘색 패딩 우주복 탐험가, IT와 가전 테크 무드')), // i18n-skip
  character('IP06', '모루', 'MORU', 'moru', k('순한 흰 털북숭이 정령, 든든한 배송과 포근한 겨울 무드')), // i18n-skip
]);
export const IDOL_TEAMS = Object.freeze([
  { id: 'RIVET', name: 'RIVET', gender: '여', featured: true, tagline: k('대표 걸그룹 4인'), teaserUrl: 'https://www.youtube.com/shorts/Slki-jECk4I', members: ['F12', 'F13', 'F14', 'F08'] }, // i18n-skip
  { id: 'NOCTIN', name: 'NOCTIN', gender: '남', featured: true, tagline: k('대표 보이그룹 4인'), teaserUrl: 'https://www.youtube.com/shorts/PoSKroHaNH0', members: ['M11', 'M12', 'M13', 'M14'] }, // i18n-skip
]);
export const SOLO_MODEL_IDS = Object.freeze(['M07', 'M08']);
export const ACTIVE_SOLO_MODELS = Object.freeze(SOLO_MODEL_IDS.map(id => CASTING_MODELS.find(model => model.id === id)));
export const isSoloModel = id => SOLO_MODEL_IDS.includes(id);
export const ACTIVE_IDOL_MODELS = Object.freeze(IDOL_TEAMS.flatMap(team => team.members.map(id => CASTING_MODELS.find(model => model.id === id))));
// CASTING_MODELS retains the archive. Only the two current teams and the solo list are offered alongside the original characters.
export const ACTIVE_ROSTER_MODELS = Object.freeze([...ACTIVE_IDOL_MODELS, ...ACTIVE_SOLO_MODELS, ...ORIGINAL_CHARACTERS]);
export const ALL_CASTING_MODELS = Object.freeze([...CASTING_MODELS, ...ORIGINAL_CHARACTERS]);
export const isOriginalCharacter = id => ORIGINAL_CHARACTERS.some(item => item.id === id);
// Staff pickers (desk-propose · desk-direction) list the active roster; a project that already holds a model outside it
// (M03 or a retired idol) keeps that one model as the last option so its saved choice still reads and can be sent again.
export const rosterWith = (...ids) => [...ACTIVE_ROSTER_MODELS, ...[...new Set(ids.filter(Boolean))].map(id => CASTING_MODELS.find(model => model.id === id)).filter(model => model && !ACTIVE_ROSTER_MODELS.includes(model))];
