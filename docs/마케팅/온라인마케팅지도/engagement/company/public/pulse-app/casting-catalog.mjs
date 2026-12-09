// Model facts and option labels: docs/마케팅/PULSE_AI모델_캐스팅_20260930/roster-v2.json.
// Six portraits are unchanged copies of desktop/assets/pulse/models/*.webp;
// their public-source provenance and hashes are in desktop/assets/pulse/sources.json.
// F04 was restored from PC_백업_20261003/복원목록.json on 2026-10-12 (SHA-256 checked).
// F04's hero is built from the approved raw/F20-fresh-v3-2-hairA.png.
// Models are shown with photos only (2026-10-22 founder decision): per-model reference films
// (the ad/runway slots) were withdrawn, and finished SYNK films live in films-view.mjs.
// `photos` are byte copies of the casting book build, site/img/<code>/<shot>-s.webp
// (fullbody · look-1 · look-2 · context, 720px); labels follow roster-v2.json looks and
// catalog.json shotLabels.context. The six portraits above are that build's hero-s.webp too.
// 2026-11-02: the casting book's later six (F05 · M04 · F06 · F07 · M05 · M06) were added in
// the book's order with the same rule — portrait = hero-s.webp, photos = <shot>-s.webp,
// all byte-identical to synk.im/pulse/casting — so a model a
// client picks in the casting book can be picked in the project too. Descriptions are
// roster-v2.json impressions (M03 follows the 2026-10-23 founder decision 「힙한 · 4차원」).
// `gender` is roster-v2.json `gender` (남 · 여); the clothing choices read it (casting-view MALE_MODELS).
// 2026-11-03: models carry no voices (founder decision 「둘 다 전부 빼기」). Voices are acted for each ad
// scene and played at the draft stage instead; the old A/B/C samples are kept outside the public
// folder in archive/casting-voice-20261103/ (company folder). Do not add a `voices` field back.

// 2026-11-03: the two idol teams (OPALINE F08 · F09 · F10 · F11, SWELL M07 · M08 · M09 · M10 — replaced 2026-12-07, see below) were added in the book's
// order with the same rule — portrait = hero-s.webp, photos = <shot>-s.webp from the style-v4 casting book build.
// 2026-12-07: the boy group was replaced — M07 · M08 · M09 · M10 are now SWELL (노아 · 시우 · 재윤 · 유찬, 2K heroes and
// the 세트_swell set), copied from the casting book build by the same rule (portrait, photos and hair 2 · 3).
// 2026-12-08: the girl group OPALIN was redesigned — F08 · F09 · F10 · F11 are now 윤슬 · 세린 · 미아 · 소이 (2K heroes and
// the 세트_opalin set; old 로하 · 새봄 · 해인 deleted), copied from the casting book build by the same rule.
// 2026-12-08: the second girl group RIVET (F12 · F13 · F14 · F15 — 카린 · 레아 · 루이 · 보니, 세트_rivet) and the second boy group
// NOCTIN (M11 · M12 · M13 · M14 — 태혁 · 카일 · 제이든 · 도하, 세트_noctin) joined after M10 in roster-v2.json's order (21 → 29),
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
    id: 'M01', name: '이안', gender: '남', description: k('부드러운 · 지적인 · 배우 같은'), // i18n-skip
    image: './assets/casting/m01.webp',
    hairLabels: [k('기본 · 가운데 가르마 웨이브'), k('넘긴 올백'), k('내린 댄디컷')],
    photos: photos('m01', [k('셔츠 오피스'), k('레더 스트리트')], k('창가 카페 · 커피잔')),
  },
  {
    id: 'F01', name: '유나', gender: '여', description: k('세련된 · 섹시한 · 도회적인'), // i18n-skip
    image: './assets/casting/f01.webp',
    hairLabels: [k('기본 · 긴 웨이브'), k('슬릭 하이 포니테일'), k('턱선 단발')],
    photos: photos('f01', [k('슬립 드레스'), k('트렌치 캐주얼')], k('화장대 · 립스틱 바르기')),
  },
  {
    id: 'F02', name: '하린', gender: '여', description: k('상큼한 · 발랄한 · 친근한'), // i18n-skip
    image: './assets/casting/f02.webp',
    hairLabels: [k('기본 · 어깨 길이 레이어드'), k('하이 포니테일'), k('긴 웨이브')],
    photos: photos('f02', [k('파스텔 캐주얼'), k('스트라이프 원피스')], k('카페 카운터 · 딸기 라떼')),
  },
  {
    id: 'F03', name: '서진', gender: '여', description: k('지적인 · 단정한 · 차분한'), // i18n-skip
    image: './assets/casting/f03.webp',
    hairLabels: [k('기본 · 낮게 묶은 포니테일'), k('긴 생머리'), k('옆가르마 단발')],
    photos: photos('f03', [k('네이비 수트'), k('코트 포멀')], k('회의실 · 발표')),
  },
  {
    id: 'M02', name: '태준', gender: '남', description: k('강렬한 · 성숙한 · 남성적인'), // i18n-skip
    image: './assets/casting/m02.webp',
    hairLabels: [k('기본 · 흘러내리게 넘긴 머리'), k('깔끔한 슬릭백'), k('짧은 크롭컷')],
    photos: photos('m02', [k('차콜 수트'), k('스웨이드 캐주얼')], k('바 라운지 · 위스키')),
  },
  {
    id: 'F04', name: '지유', gender: '여', description: k('청순한 · 상큼한 · 싱그러운'), // i18n-skip
    image: './assets/casting/f04.webp',
    hairLabels: [k('기본 · 긴 흑발 생머리'), k('앞머리 단발'), k('로우 번')],
    photos: photos('f04', [k('린넨 내추럴'), k('니트 스커트')], k('바닷가 산책로 · 탄산수')),
  },
  {
    id: 'M03', name: '유호', gender: '남', description: k('힙한 · 4차원 · SYNK 창업자 본인 기반'), // i18n-skip
    image: './assets/casting/m03.webp',
    hairLabels: [k('기본 · 콘로우'), k('짧은 투블럭'), k('어깨 길이 생머리')],
    photos: photos('m03', [k('스트리트'), k('세미 포멀')], k('음악 작업실 · 믹싱 데스크')),
  },
  {
    id: 'F05', name: '소연', gender: '여', description: k('따뜻한 · 단정한 · 친근한'), // i18n-skip
    image: './assets/casting/f05.webp',
    hairLabels: [k('기본 · 쇄골 C컬'), k('낮게 묶은 머리'), k('턱선 단발')],
    photos: photos('f05', [k('카디건 · 줄무늬 티'), k('샴브레이 셔츠 · 앞치마')], k('아침 주방 · 요리')),
  },
  {
    id: 'M04', name: '민재', gender: '남', description: k('친근한 · 솔직한 · 호감 가는'), // i18n-skip
    image: './assets/casting/m04.webp',
    hairLabels: [k('기본 · 일자 앞머리'), k('올린 투블럭'), k('자연스러운 펌')],
    photos: photos('m04', [k('후드 집업 · 조거 팬츠'), k('옥스퍼드 셔츠 · 치노(첫 출근)')], k('원룸 · 택배 상자 열기')),
  },
  {
    id: 'F06', name: '은정', gender: '여', description: k('우아한 · 세련된 · 다정한'), // i18n-skip
    image: './assets/casting/f06.webp',
    hairLabels: [k('기본 · 중단발 웨이브'), k('낮은 시뇽'), k('턱선 단발')],
    photos: photos('f06', [k('캐멀 코트 · 터틀넥'), k('실크 블라우스 · 진주 목걸이')], k('창가 카페 · 책과 차')),
  },
  {
    id: 'F07', name: '채원', gender: '여', description: k('건강한 · 발랄한 · 친근한'), // i18n-skip
    image: './assets/casting/f07.webp',
    hairLabels: [k('기본 · 픽시컷'), k('넘긴 픽시컷'), k('운동 헤어밴드')],
    photos: photos('f07', [k('크롭 스웻셔츠 · 레깅스'), k('윈드브레이커 · 러닝 쇼츠')], k('강변 러닝 뒤 · 스트레칭')),
  },
  {
    id: 'M05', name: '준호', gender: '남', description: k('믿음직한 · 다정한 · 단정한'), // i18n-skip
    image: './assets/casting/m05.webp',
    hairLabels: [k('기본 · 옆 가르마'), k('짧은 크루컷'), k('넘긴 머리')],
    photos: photos('m05', [k('옥스퍼드 셔츠 · 치노(평일)'), k('퀼팅 조끼 · 헨리넥(캠핑)')], k('캠핑장 아침 · 커피 물 붓기')),
  },
  {
    id: 'M06', name: '한결', gender: '남', description: k('청량한 · 상큼한 · 친근한'), // i18n-skip
    image: './assets/casting/m06.webp',
    hairLabels: [k('기본 · 짧은 크롭'), k('투블럭 · 시스루 앞머리'), k('쉼표 머리 · 소프트 펌')],
    photos: photos('m06', [k('러닝 윈드브레이커 · 쇼츠(운동)'), k('오버핏 후드 · 카고 팬츠(캠퍼스)')], k('농구장 벤치 · 경기 뒤 물 한 병')),
  },
  {
    id: 'F08', name: '윤슬', gender: '여', description: k('상큼한 · 세련된 · 믿음직한'), // i18n-skip
    image: './assets/casting/f08.webp',
    hairLabels: [k('기본 · 턱선 칼단발'), k('양쪽 귀 뒤로 넘긴 단발'), k('윗머리 작은 반묶음')],
    photos: photos('f08', [k('스카이 카디건 · 셔츠 · 생지 데님(일상)'), k('오팔 펄 유틸리티 · 화이트 와이드(스테이지)')], k('햇살 카페 창가 · 라떼')),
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
    photos: photos('f12', [k('오버사이즈 차콜 블레이저(하이패션)'), k('스터드 레더 바이커 · 생지 데님(스테이지)')], k('콘크리트 갤러리 · 하이패션')),
  },
  {
    id: 'F13', name: '레아', gender: '여', description: k('강렬한 · 세련된 · 개성 있는'), // i18n-skip
    image: './assets/casting/f13.webp',
    hairLabels: [k('기본 · 와일드 흑발 웨이브'), k('하이 하프업 포니테일'), k('사이드 스윕 록 웨이브')],
    photos: photos('f13', [k('차콜 오버사이즈 니트 · 생지 데님(일상)'), k('워시드 블랙 리벳 데님 트러커(스테이지)')], k('서울 옥상 · 어쿠스틱 록 무드')),
  },
  {
    id: 'F14', name: '루이', gender: '여', description: k('힙한 · 개성 있는 · 강렬한'), // i18n-skip
    image: './assets/casting/f14.webp',
    hairLabels: [k('기본 · 칠흑 숏 울프컷'), k('웨트 올백 숏컷'), k('블랙 비니 숏컷')],
    photos: photos('f14', [k('슬레이트 후드집업 · 생지 데님(일상)'), k('리벳 생지 데님 베스트 · 블랙 카고(스테이지)')], k('서울 스케이트 플라자 · 스트리트')),
  },
  {
    id: 'F15', name: '보니', gender: '여', description: k('발랄한 · 개성 있는 · 친근한'), // i18n-skip
    image: './assets/casting/f15.webp',
    hairLabels: [k('기본 · 히피 컬리펌'), k('하이 스페이스 번(컬리 뿌까)'), k('집게핀 반묶음 컬리')],
    photos: photos('f15', [k('오트밀 청키 니트 · 빈티지 데님(일상)'), k('크롭 리벳 데님 · 코발트 스트라이프(스테이지)')], k('인디 레코드 숍 · 바이닐')),
  },
  {
    id: 'M11', name: '태혁', gender: '남', description: k('시크한 · 듬직한 · 고급스러운'), // i18n-skip
    image: './assets/casting/m11.webp',
    hairLabels: [k('기본 · 올백 웨이브 블랙'), k('슬릭 쉼표 앞머리'), k('내린 텍스처 숏컷')],
    photos: photos('m11', [k('차콜 더블 수트'), k('미드나잇 롱 코트')], k('서울 호텔 라운지 테라스 · 크리스탈 글라스')),
  },
  {
    id: 'M12', name: '카일', gender: '남', description: k('고급스러운 · 신비로운 · 세련된'), // i18n-skip
    image: './assets/casting/m12.webp',
    hairLabels: [k('기본 · 다크 에스프레소 가르마 웨이브'), k('브러시드 백 하이패션'), k('내추럴 에어리 웨이브 펌')],
    photos: photos('m12', [k('네이비 울 코트 · 아이보리 터틀넥'), k('블랙 이브닝 재킷 · 실버 실크 셔츠')], k('블루아워 석조 미술관 · 유리 향수병')),
  },
  {
    id: 'M13', name: '제이든', gender: '남', description: k('시크한 · 개성 있는 · 날카로운'), // i18n-skip
    image: './assets/casting/m13.webp',
    hairLabels: [k('기본 · 아이스 플래티넘 버즈 크롭'), k('플래티넘 마이크로 뱅 크롭'), k('매트 블랙 버즈 크롭')],
    photos: photos('m13', [k('차콜 테크니컬 트렌치'), k('글로시 블랙 플라이트 블루종')], k('블루아워 서울 건축 벽면 · 무선 오디오')),
  },
  {
    id: 'M14', name: '도하', gender: '남', description: k('지적인 · 차분한 · 세련된'), // i18n-skip
    image: './assets/casting/m14.webp',
    hairLabels: [k('기본 · 은테 안경과 가벼운 앞머리'), k('안경 벗은 7:3 슬릭 파트'), k('은테 안경과 웨이브 텍스처 뱅')],
    photos: photos('m14', [k('슬레이트 메리노 니트 레이어드'), k('미드나잇 사파이어 셔츠 재킷')], k('블루아워 디자인 스튜디오 · 실버 노트북')),
  },
]);

// 2026-11-10 outfit · hair picks (direction step): each model's three outfits (the base full-body outfit · look 1 · look 2)
// and three hair styles (the portrait's hair · hair 2 · hair 3) are photos already in this app — the same faces, nothing new
// is generated. Hair 2 · 3 are byte copies of the casting book build's hair-2-s · hair-3-s.webp, kept next to `photos`.
// The ids are what the server stores (castingSelection.outfit · .hair): an outfit id is its photo file key, and the hair ids
// keep the earlier stored values (original · look-2 · look-3 = hair 1 · 2 · 3). Labels stay Korean here; screens translate.
// Hair 1 is the portrait, as in the casting book (its hair-1 is hero). F04's portrait above is a closer crop of the same
// face, so its hair 1 is the book's hero-s.webp copied next to hair 2 · 3 — all three hair photos share one framing.
export const OUTFIT_IDS = Object.freeze(['fullbody', 'look-1', 'look-2']);
export const HAIR_IDS = Object.freeze(['original', 'look-2', 'look-3']);
export const BASE_OUTFIT = k('기본 옷');
const HAIR_ONE = Object.freeze({ F04: './assets/casting/photos/f04-hair-1.webp' });
export function modelLooks(id) {
  const model = CASTING_MODELS.find(item => item.id === id);
  if (!model) return null; // IP01..IP05 (ORIGINAL_CHARACTERS) have no outfits or hair — callers get null.
  const file = model.id.toLowerCase(), [full, look1, look2] = model.photos;
  return {
    outfits: [
      { id: 'fullbody', label: BASE_OUTFIT, src: full.src },
      { id: 'look-1', label: look1.label, src: look1.src },
      { id: 'look-2', label: look2.label, src: look2.src },
    ],
    hairs: HAIR_IDS.map((hair, index) => ({ id: hair, label: model.hairLabels[index], src: index ? `./assets/casting/photos/${file}-hair-${index + 1}.webp` : HAIR_ONE[model.id] || model.image })),
  };
}

// 2026-12-08 three-axis roster: the customer screens show only the virtual idols and the five original characters.
// The 13 earlier stock models (M01~M06 · F01~F07) stay in CASTING_MODELS above so rooms, the server and
// the human casting book keep reading old projects — they are just not offered anywhere new (ACTIVE_ROSTER_MODELS).
// 2026-12-09 (founder decision): OPALIN and SWELL were disbanded. The idols are two teams of eight (RIVET F12~F15 · NOCTIN M11~M14),
// F08 윤슬 · M07 노아 · M08 시우 stay on as exclusive solo models (SOLO_MODEL_IDS), and F09 · F10 · F11 · M09 · M10 retired —
// they stay in CASTING_MODELS like the stock models (old rooms, rosterWith) but are not offered anywhere new.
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
  character('IP04', '유주', 'YUZU', 'yuzu', k('포근한 유자빛 니트 요정, 웰니스와 감성 리빙 무드')), // i18n-skip
  character('IP05', '비토', 'BITO', 'bito', k('스틸 블루 우주복 탐험가, IT와 가전 테크 무드')), // i18n-skip
]);
export const IDOL_TEAMS = Object.freeze([
  { id: 'RIVET', name: 'RIVET', gender: '여', featured: true, tagline: k('대표 걸그룹 4인'), teaserUrl: 'https://www.youtube.com/shorts/EOUr1dv8cgg', members: ['F12', 'F13', 'F14', 'F15'] }, // i18n-skip
  { id: 'NOCTIN', name: 'NOCTIN', gender: '남', featured: true, tagline: k('대표 보이그룹 4인'), teaserUrl: 'https://www.youtube.com/shorts/ateIWyyKIic', members: ['M11', 'M12', 'M13', 'M14'] }, // i18n-skip
]);
export const SOLO_MODEL_IDS = Object.freeze(['F08', 'M07', 'M08']);
export const ACTIVE_SOLO_MODELS = Object.freeze(SOLO_MODEL_IDS.map(id => CASTING_MODELS.find(model => model.id === id)));
export const isSoloModel = id => SOLO_MODEL_IDS.includes(id);
export const ACTIVE_IDOL_MODELS = Object.freeze(IDOL_TEAMS.flatMap(team => team.members.map(id => CASTING_MODELS.find(model => model.id === id))));
// Idols 8 · solo models 3 · original characters 5 (16).
export const ACTIVE_ROSTER_MODELS = Object.freeze([...ACTIVE_IDOL_MODELS, ...ACTIVE_SOLO_MODELS, ...ORIGINAL_CHARACTERS]);
export const ALL_CASTING_MODELS = Object.freeze([...CASTING_MODELS, ...ORIGINAL_CHARACTERS]);
export const isOriginalCharacter = id => ORIGINAL_CHARACTERS.some(item => item.id === id);
// Staff pickers (desk-propose · desk-direction) list the active roster; a project that already holds an earlier stock model
// keeps that one model as the last option so its saved choice still reads and can be sent again.
export const rosterWith = (...ids) => [...ACTIVE_ROSTER_MODELS, ...[...new Set(ids.filter(Boolean))].map(id => CASTING_MODELS.find(model => model.id === id)).filter(model => model && !ACTIVE_ROSTER_MODELS.includes(model))];
