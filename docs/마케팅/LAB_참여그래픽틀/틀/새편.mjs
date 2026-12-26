#!/usr/bin/env node
// LAB 참여그래픽 · 댓글참여 한 편 세우기(2026-12-09) — 이미지 · 영상 생성 크레딧 없이 Remotion 타이포 모션 + 한글 획순 엔진으로 렌더하는 댓글 참여형 전용 편틀.
//
//   node docs/마케팅/LAB_참여그래픽틀/틀/새편.mjs <편 폴더> [--형식 참여그래픽|댓글참여] [--포맷 <5종>] [--언어 mn|vi|ja|uz|pt-BR|en] [--슬롯 YYYY-MM-DD]
//        [--한글 <한국어>] [--발음 <발음 표기>] [--원문 <댓글 현지어 원문>] [--풀이 <현지어 풀이 한 줄>] [--보기 a|b|c] [--정답 1|2|3]
//        [--마케팅폴더 <경로>] [--기준건너뜀] [--덮어쓰기] [--실행] [--json]
//
// 형식: --형식, 없으면 폴더 접두(LAB_참여그래픽_ · LAB_댓글참여_), 그것도 없으면 --포맷이 속한 형식. 셋이 서로 어긋나면 멈춘다.
//   참여그래픽(2026-12-25부터 몽골 금 13:00 KST 한 칸): 생일한국이름만(원장 dailyFormatKinds). 댓글한줄한글 · 3초발음퀴즈는 12-16부터 내지 않는다
//   댓글참여(칸 없음 — 12-16부터 내지 않는다): 댓글사연풀이 · 참여한글퀴즈
// 포맷: --포맷이 없으면 <마케팅폴더>/LAB_참여그래픽_* · LAB_댓글참여_* 가운데 같은 형식 · 같은 언어 편의 준비.json(참여포맷)을 날짜 차례로 읽어
//   직전 편(빈 날을 채울 때는 바로 다음 편도) 포맷을 뺀 것 중 가장 적게 쓴 것(같으면 목록 차례)을 고른다. 원장 dailyFormatKinds에 이 형식이 있으면 거기 적힌 포맷만 세운다.
// 칸 시각: docs/마케팅/sns-계정.json 그날(현지) 그 형식 칸 — --슬롯을 주면 그날 칸이 열려 있어야 하고, 안 주면 폴더 날짜 다음 날부터 열린 첫 날.
// 만드는 것(편 폴더 아래):
//   remotion/        — 틀 원천(이 폴더의 remotion/) 사본 + 한글 획순 엔진(docs/마케팅/LAB_손글씨이름틀/틀/remotion/src/film/ — 한 벌만 둔다),
//                      src/play/config.ts(이번 편), .gitignore(node_modules · out), public/fonts(docs/브랜드_폰트에서 — 틀에는 글꼴을 두지 않는다)
//   기획.md · 검문/대본_<언어>.txt(확정 문구표로만 짠 초안) · 게시/준비.json
//   생일한국이름은 config.ts에 2달 묶음 성 6칸(monthPairs) · 끝자리 이름 10칸(dayDigits, 읽기 + 현지어 뜻) · 예시(example)를 함께 찍는다(mn은 첫 편 카본 검수 정본).
//   영상 play-<언어> · v13 표지 cover-<언어>(src/play/Cover.tsx — npx remotion still src/index.ts cover-<언어> ../게시/<판 폴더>/cover.png)
// 안전: --실행은 마케팅 폴더 참여 순번과 편 폴더를 OS잠금으로 잡고, 모든 쓰기 자리를 먼저 검증한 뒤 임시 파일 → 바꿔 끼우기로 쓴다(손글씨이름 틀과 같은 원자쓰기).
//   이미 있는 게시/준비.json · 다른 파일은 --덮어쓰기 없이 덮지 않는다(미리 보기는 준비.json이 있으면 멈추고, 다른 파일은 덮어쓸것으로 알린다).
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import {
  이름카드안내줄,
  편틀오류, 쓰기대상검증, 원자쓰기, 실경로, 안쪽인가, 달력날짜인가, 획점검, 잠금경로, 계정표읽기, 슬롯칸고르기, 언어확인, 언어계정, 나라이름, 작업실등록끔, 지원언어, 게시상태막기,
} from '../../LAB_손글씨이름틀/틀/새편.mjs';

const require = createRequire(import.meta.url);
export const 틀폴더 = path.dirname(fileURLToPath(import.meta.url));
export const 뿌리 = path.resolve(틀폴더, '..', '..', '..', '..');
export const 기본마케팅폴더 = path.join(뿌리, 'docs', '마케팅');
export const 틀이름 = path.basename(path.dirname(틀폴더)); // LAB_참여그래픽틀
const 원천 = path.join(틀폴더, 'remotion');
const 엔진원천 = path.join(뿌리, 'docs', '마케팅', 'LAB_손글씨이름틀', '틀', 'remotion');
const { OS잠금 } = require(path.join(뿌리, 'tools', 'lib', 'OS잠금.js'));
const { 편형식판정 } = require(path.join(뿌리, 'tools', 'lib', 'LAB이야기관문.js'));
const 수집 = require(path.join(뿌리, 'tools', '손글씨이름수집.js'));
const 계정시간 = require(path.join(뿌리, 'tools', 'lib', '계정시간.js'));
const 편틀개인정보 = require(path.join(뿌리, 'tools', 'lib', '편틀개인정보.js'));
export { 편틀오류 };

export const 형식들 = Object.freeze(['참여그래픽', '댓글참여']);
export const 형식접두 = Object.freeze({ 참여그래픽: 'LAB_참여그래픽_', 댓글참여: 'LAB_댓글참여_' });
/** 세부 포맷 → 형식(목록 차례가 순번 동점의 차례다) */
export const 포맷표 = Object.freeze({ 생일한국이름: '참여그래픽', 댓글한줄한글: '참여그래픽', '3초발음퀴즈': '참여그래픽', 댓글사연풀이: '댓글참여', 참여한글퀴즈: '댓글참여' });
export const 포맷들 = Object.freeze(Object.keys(포맷표));
export const 이름찾기포맷들 = Object.freeze(['생일한국이름']);
export const 형식포맷 = (형식) => 포맷들.filter((f) => 포맷표[f] === 형식);
// 틀 원천에서 그대로 찍는 파일 · 손글씨이름 틀에서 가져오는 한글 획순 엔진(.gitignore · 글꼴 · config.ts는 따로 만든다)
export const 틀파일들 = Object.freeze([
  'package.json', 'remotion.config.ts', 'tsconfig.json', 'src/index.ts', 'src/Root.tsx', 'src/lib/fonts.ts',
  'src/play/copy.ts', 'src/play/plan.ts', 'src/play/timeline.ts', 'src/play/Film.tsx', 'src/play/Cover.tsx',
]);
export const 엔진파일들 = Object.freeze(['src/film/geo.ts', 'src/film/hangul.ts', 'src/film/timeline.ts']);
export const 글꼴표 = Object.freeze({
  'public/fonts/SUIT-Variable.woff2': 'SUIT/SUIT-Variable.woff2',
  'public/fonts/InterTight-Variable.woff2': 'InterTight/InterTight-Variable.woff2',
  'public/fonts/DMMono-Light.ttf': 'DM_Mono/DMMono-Light.ttf',
  'public/fonts/DMMono-Medium.ttf': 'DM_Mono/DMMono-Medium.ttf',
});
export const 기트무시 = 'node_modules\nout/\n';
// 생일한국이름 기본 표(초안 — 검수 뒤 고친다): 달 → 성 한 글자, 날 → 이름 두 글자.
// 공개 댓글에 적은 이름만으로 생일 월 · 일이 거꾸로 풀리지 않게 여러 날이 한 이름을 나눠 쓴다(2026-12-09 GPT r1 GB3) —
// 성 6개를 두 달씩(1 · 7월 김 … 6 · 12월 강), 이름 10개를 날의 끝자리((날 - 1) % 10)로 3~4일씩 나눠 이름 하나에 생일이 6~8개 겹친다.
export const 성표 = Object.freeze(['김', '이', '박', '최', '정', '강']);
export const 이름표 = Object.freeze(['서준', '서연', '민준', '지우', '도윤', '하윤', '시우', '지민', '유준', '수아']);
export const 달표 = Object.freeze(Array.from({ length: 12 }, (_, i) => 성표[i % 성표.length]));
export const 날표 = Object.freeze(Array.from({ length: 31 }, (_, i) => 이름표[i % 이름표.length]));
/** 생일(월 · 일) → 옛 화면 이름(months 12칸 · days 31칸, 하위 호환) — monthPairs · dayDigits가 없는 옛 config.ts가 이 값을 낸다 */
export const 생일이름 = (월, 일) => `${달표[월 - 1]}${날표[일 - 1]}`;

// 생일한국이름 2달 묶음 성 6칸(2 × 3) · 날짜 끝자리 이름 10칸(2 × 5) — 첫 편(LAB_참여그래픽_생일한국이름_mn_20261210) 카본 검수 정본(2026-12-10).
// 성은 두 달이(01 · 07월 한 … 06 · 12월 서), 이름은 날의 끝자리가(1 지우 … 9 민재 · 0 수아) 나눠 써서 이름 하나에 생일이 5~8일 겹친다(GB3 그대로).
// 화면 칸 차례는 끝자리 1 · 2 … 9 · 0이라 칸 번호 = (날 - 1) % 10 이다.
export const 짝성표 = Object.freeze(['한', '김', '이', '박', '최', '서']);
export const 짝라벨 = Object.freeze(짝성표.map((_, i) => `${String(i + 1).padStart(2, '0')} · ${String(i + 7).padStart(2, '0')}`));
export const 끝자리표 = Object.freeze(['1', '2', '3', '4', '5', '6', '7', '8', '9', '0']);
export const 끝자리이름표 = Object.freeze(['지우', '서윤', '지안', '도현', '시우', '유나', '지호', '유진', '민재', '수아']);
/**
 * 언어별 읽기(현지 글자 음차) · 현지어 뜻 — mn은 카본 검수를 마친 정본, 나머지 다섯 언어는 초안(원어민 대본 검문 때 함께 본다).
 * 성: 짝성표 차례 6개 · 이름: 끝자리이름표 차례 10개의 [읽기, 뜻]
 */
export const 생일읽기표 = Object.freeze({
  mn: { 검수: '카본 검수 정본(2026-12-10 첫 편)', 성: ['Хан', 'Ким', 'И', 'Пак', 'Чой', 'Сө'],
    이름: [['Жиү', 'Ухаантай'], ['Сөюн', 'Гэрэлт'], ['Жиан', 'Амар'], ['Дохён', 'Цэцэн'], ['Шиү', 'Ивээлт'], ['Юна', 'Энх'], ['Жихо', 'Уужим'], ['Южин', 'Үнэт'], ['Минжэ', 'Авьяаслаг'], ['Сүа', 'Үзэсгэлэнт']] },
  vi: { 검수: '원어민 독립 검수 정본(2026-12-11)', 성: ['Han', 'Kim', 'Lee', 'Park', 'Choi', 'Seo'],
    이름: [['Jiwoo', 'Trí tuệ'], ['Seoyun', 'Tỏa sáng'], ['Jian', 'Bình yên'], ['Dohyun', 'Thông tuệ'], ['Siwoo', 'Phúc lành'], ['Yuna', 'Dịu dàng'], ['Jiho', 'Bao dung'], ['Yujin', 'Quý giá'], ['Minjae', 'Tài năng'], ['Sua', 'Xinh đẹp']] },
  ja: { 검수: '원어민 독립 검수 정본(2026-12-11)', 성: ['ハン', 'キム', 'イ', 'パク', 'チェ', 'ソ'],
    이름: [['ジウ', '知恵'], ['ソユン', '光'], ['ジアン', '安らぎ'], ['ドヒョン', '聡明'], ['シウ', '祝福'], ['ユナ', '穏やかさ'], ['ジホ', '寛大'], ['ユジン', '宝物'], ['ミンジェ', '才能'], ['スア', '美しさ']] },
  uz: { 검수: '원어민 독립 검수 정본(2026-12-11)', 성: ['Han', 'Kim', 'Li', 'Pak', 'Chve', 'So'],
    이름: [['Jiu', 'Donolik'], ['Soyun', 'Nur'], ['Jian', 'Sokinlik'], ['Dohyon', 'Zakovat'], ['Shiu', 'Baraka'], ['Yuna', 'Nafosat'], ['Jiho', 'Bagʻrikenglik'], ['Yujin', 'Xazina'], ['Minje', 'Isteʼdod'], ['Sua', 'Goʻzallik']] },
  'pt-BR': { 검수: '원어민 독립 검수 정본(2026-12-11)', 성: ['Han', 'Kim', 'Lee', 'Park', 'Choi', 'Seo'],
    이름: [['Jiwoo', 'Sabedoria'], ['Seoyun', 'Luz'], ['Jian', 'Serenidade'], ['Dohyun', 'Inteligência'], ['Siwoo', 'Bênção'], ['Yuna', 'Paz'], ['Jiho', 'Generosidade'], ['Yujin', 'Tesouro'], ['Minjae', 'Talento'], ['Su-a', 'Beleza']] },
  en: { 검수: '원어민 독립 검수 정본(2026-12-11)', 성: ['Han', 'Kim', 'Lee', 'Park', 'Choi', 'Seo'],
    이름: [['Jiwoo', 'Wisdom'], ['Seoyun', 'Light'], ['Jian', 'Serenity'], ['Dohyun', 'Brilliance'], ['Siwoo', 'Blessing'], ['Yuna', 'Grace'], ['Jiho', 'Generosity'], ['Yujin', 'Treasure'], ['Minjae', 'Talent'], ['Sua', 'Beauty']] },
});
/** 생일(월 · 일) → 2달 묶음 · 끝자리 화면 이름(monthPairs · dayDigits) */
export const 생일짝이름 = (월, 일) => `${짝성표[(월 - 1) % 짝성표.length]}${끝자리이름표[(일 + 9) % 10]}`;
/** 언어별 생일 표 → { monthPairs(6), dayDigits(10) } — config.ts에 그대로 적는다 */
export function 생일표(언어) {
  const 읽 = 생일읽기표[언어];
  if (!읽) throw new 편틀오류(`생일한국이름 읽기 표에 없는 언어: ${언어}`);
  return {
    monthPairs: 짝성표.map((ko, i) => ({ label: 짝라벨[i], ko, reading: 읽.성[i] })),
    dayDigits: 끝자리이름표.map((ko, i) => ({ digit: 끝자리표[i], ko, reading: 읽.이름[i][0], meaning: 읽.이름[i][1] })),
  };
}
/** 예시 생일(슬롯 날짜의 월 · 일) → config.ts example — 읽기는 「성 이름」, 뜻은 이름 칸의 뜻 */
export function 생일예시(언어, 월, 일) {
  const 읽 = 생일읽기표[언어];
  if (!읽) throw new 편틀오류(`생일한국이름 읽기 표에 없는 언어: ${언어}`);
  const 성칸 = (월 - 1) % 짝성표.length;
  const 이름칸 = (일 + 9) % 10;
  return { month: 월, day: 일, surnameKo: 짝성표[성칸], givenKo: 끝자리이름표[이름칸], reading: `${읽.성[성칸]} ${읽.이름[이름칸][0]}`, meaning: 읽.이름[이름칸][1] };
}
// 3초발음퀴즈 기본 보기(예사소리 · 된소리 · 거센소리 세 짝 — 한글만). 슬롯 날짜로 고르고 정답 번호도 날짜로 돌린다(--보기 · --정답으로 바꾼다)
export const 발음은행 = Object.freeze([['달', '딸', '탈'], ['불', '뿔', '풀'], ['방', '빵', '팡'], ['굴', '꿀', '쿨'], ['자다', '짜다', '차다']].map((x) => Object.freeze(x)));
// 포맷마다 받는 내용 옵션 · 렌더 전에 채워야 하는 칸
const 받는내용 = Object.freeze({
  생일한국이름: [],
  댓글한줄한글: ['한글', '발음', '원문'],
  '3초발음퀴즈': ['보기', '정답'],
  댓글사연풀이: ['한글', '원문', '풀이'],
  참여한글퀴즈: ['한글', '보기', '정답'],
});
const 채울내용 = Object.freeze({ 생일한국이름: [], 댓글한줄한글: ['한글', '원문'], '3초발음퀴즈': [], 댓글사연풀이: ['한글', '원문', '풀이'], 참여한글퀴즈: ['한글', '보기', '정답'] });

const 코드포인트 = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
const 날짜더하기 = (d, n) => { const t = new Date(`${d}T00:00:00Z`); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); };
const 오늘KST = (기준시각) => new Date((기준시각 === undefined || 기준시각 === null ? Date.now() : new Date(기준시각).getTime()) + 9 * 3600e3).toISOString().slice(0, 10);
const 폴더날짜 = (이름) => { const m = /_(\d{4})(\d{2})(\d{2})$/.exec(이름); return m ? `${m[1]}-${m[2]}-${m[3]}` : null; };
const posix = (p) => p.split(path.sep).join('/');
const 경로열쇠 = (p) => (process.platform === 'win32' ? p.toLowerCase() : p);
/**
 * 대상 언어 대표 계정(언어계정[언어][0])의 IANA 시간대 기준 현지 오늘(YYYY-MM-DD) — 해외 계정은 한국 날짜와 하루 어긋날 수 있다(2026-12-09 GC7).
 * 기준시각(Date · ms)을 주면 그 때를 쓴다(시험). 시간대를 모르면 한국 날짜.
 */
export function 현지오늘(언어, { 기준시각 = undefined, 계정표 = null } = {}) {
  const 때 = 기준시각 === undefined || 기준시각 === null ? new Date() : new Date(기준시각);
  if (Number.isNaN(때.getTime())) throw new 편틀오류(`기준시각이 날짜가 아니다: ${기준시각}`);
  const 계정 = (언어계정[언어] || [])[0];
  const 표 = 계정표 || 계정표읽기();
  const tz = 계정 && 표[계정] ? 계정시간.tzOf(표[계정]) : 'Asia/Seoul';
  return new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(때);
}
const 날수 = (d) => Math.floor(Date.parse(`${d}T00:00:00Z`) / 86_400_000);

/** 편 안 파일을 준비.json에 적을 경로 — 저장소 안이면 저장소 기준, 밖(시험 · 임시)이면 docs/마케팅/<편>/… 꼴 */
function 적을경로(편폴더, 안) {
  const 상대 = path.relative(뿌리, 편폴더);
  return 상대 !== '' && 안쪽인가(뿌리, 편폴더) ? posix(path.join(상대, 안)) : `docs/마케팅/${path.basename(편폴더)}/${안}`;
}

/** remotion/src/play/copy.ts의 확정 문구표(INTERACTIVE_COPY) · plan.ts 장면표(SCENE_PLAN)를 그대로 읽는다 */
export function 원천표읽기() {
  const 떼기 = (파일, 이름) => {
    const 글 = fs.readFileSync(path.join(원천, 'src', 'play', 파일), 'utf8');
    const m = new RegExp(`export const ${이름}[^=]*= (\\{[\\s\\S]*?\\n\\});`).exec(글);
    if (!m) throw new 편틀오류(`remotion/src/play/${파일}에 ${이름} 표가 없다`);
    return new Function(`return ${m[1]};`)();
  };
  return { 문구: 떼기('copy.ts', 'INTERACTIVE_COPY'), 장면: 떼기('plan.ts', 'SCENE_PLAN') };
}

/** 형식 정하기 — --형식 · 폴더 접두 · --포맷 셋이 어긋나면 멈춘다 */
export function 형식정하기({ 형식 = null, 포맷 = null, 편이름 = '' } = {}) {
  if (형식 !== null && !형식들.includes(형식)) throw new 편틀오류(`--형식은 ${형식들.join('|')}: ${형식}`);
  if (포맷 !== null && !포맷들.includes(포맷)) throw new 편틀오류(`--포맷은 ${포맷들.join('|')}: ${포맷}`);
  const 폴더형식 = 형식들.find((f) => String(편이름).startsWith(형식접두[f])) || null;
  if (형식 && 폴더형식 && 형식 !== 폴더형식) throw new 편틀오류(`--형식 ${형식}인데 폴더 접두는 ${형식접두[폴더형식]}이다 — 폴더 이름을 ${형식접두[형식]}…로 맞춘다`);
  const 고른 = 형식 || 폴더형식 || (포맷 ? 포맷표[포맷] : null);
  if (!고른) throw new 편틀오류(`--형식 참여그래픽|댓글참여가 필요하다(또는 폴더 이름을 ${형식접두.참여그래픽}… · ${형식접두.댓글참여}…로)`);
  if (포맷 && 포맷표[포맷] !== 고른) throw new 편틀오류(`--포맷 ${포맷}은 ${포맷표[포맷]} 형식이다(이 편은 ${고른})`);
  return 고른;
}

/**
 * <마케팅폴더>의 참여 편 목록 — [{ 이름, 날짜, 형식, 포맷, 언어 }] 날짜 · 이름 차례. 형식은 게시 전 관문 편형식판정과 같은 기준.
 * 틀 폴더와 「제외」 이름은 뺀다. 깨진 준비.json은 멈춘다(GB5). 없는 폴더만 빈 목록, 그 밖의 읽기 오류는 멈춘다.
 */
export function 참여편목록(마케팅폴더 = 기본마케팅폴더, { 제외 = null, 제외경로 = null } = {}) {
  const 제외열쇠 = 제외경로 ? 경로열쇠(실경로(제외경로)) : null;
  let 이름들 = [];
  try { 이름들 = fs.readdirSync(마케팅폴더, { withFileTypes: true }).filter((d) => d.isDirectory() && /^LAB_(참여그래픽|댓글참여)_/.test(d.name)).map((d) => d.name); } catch (e) {
    if (e.code === 'ENOENT') return [];
    throw new 편틀오류(`마케팅 폴더를 읽지 못했다(순번을 못 정한다): ${path.basename(마케팅폴더)} (${e.code || e.message})`);
  }
  const 목록 = [];
  for (const 이름 of 이름들) {
    if (이름 === 틀이름 || 이름 === 제외) continue;
    if (제외열쇠 && 경로열쇠(실경로(path.join(마케팅폴더, 이름))) === 제외열쇠) continue;
    let prep = {};
    const 준비파일 = path.join(마케팅폴더, 이름, '게시', '준비.json');
    if (fs.existsSync(준비파일)) {
      try {
        const j = JSON.parse(fs.readFileSync(준비파일, 'utf8').replace(/^\uFEFF/, ''));
        if (j && typeof j === 'object' && !Array.isArray(j)) prep = j; else throw new Error('객체가 아니다');
      } catch (e) {
        // 깨진 준비.json은 슬롯 · 포맷을 가릴 수 없으니 경고로 넘기지 않고 멈춘다(2026-12-09 GPT r1 GB5)
        throw new 편틀오류(`깨진 준비.json — 슬롯 충돌 · 포맷 순번을 가릴 수 없어 멈춘다(고친 뒤 다시 실행): ${이름}/게시/준비.json (${e.message})`);
      }
    }
    const 형식 = 편형식판정(이름, prep);
    if (!형식들.includes(형식)) continue;
    // 슬롯 · 언어 칸이 있는데 값이 깨졌으면 조용히 폴더 날짜 · mn으로 갈음하지 않고 멈춘다(2026-12-09 GC4)
    if (prep.슬롯 !== undefined && prep.슬롯 !== null && !달력날짜인가(prep.슬롯)) throw new 편틀오류(`깨진 준비.json 슬롯(${String(prep.슬롯).slice(0, 20)}) — 슬롯 충돌 · 포맷 순번을 가릴 수 없어 멈춘다: ${이름}/게시/준비.json`);
    if (prep.언어 !== undefined && prep.언어 !== null && !지원언어.includes(prep.언어)) throw new 편틀오류(`깨진 준비.json 언어(${String(prep.언어).slice(0, 20)}) — 지원 언어(${지원언어.join(' · ')}) 밖이라 슬롯 충돌 · 포맷 순번을 가릴 수 없어 멈춘다: ${이름}/게시/준비.json`);
    const 폴날 = 폴더날짜(이름);
    const 날짜 = [prep.슬롯, prep.날짜].find((v) => 달력날짜인가(v)) || (달력날짜인가(폴날) ? 폴날 : null);
    if (!날짜) continue;
    const 포맷 = [prep.참여포맷, prep.포맷].find((v) => 포맷들.includes(v)) || 포맷들.find((f) => 이름.includes(f)) || null;
    let 언어 = 'mn';
    if (prep.언어) 언어 = prep.언어;
    else { try { 언어 = 언어확인(수집.폴더언어(이름) || 'mn'); } catch { /* 모르는 폴더 언어 조각은 mn으로 세지 않고 건너뛴다 */ continue; } }
    목록.push({ 이름, 날짜, 형식, 포맷, 언어, 경로: path.join(마케팅폴더, 이름) });
  }
  return 목록.sort((a, b) => 코드포인트(a.날짜, b.날짜) || 코드포인트(a.이름, b.이름));
}

/** 다음 포맷 — 그 형식의 포맷 가운데 직전 편(과 다음 편) 포맷을 뺀 것 중 가장 적게 쓴 것(같으면 목록 차례). 다 빠지면 직전만 뺀다 */
export function 다음포맷고르기(형식, 앞편들 = [], { 다음편 = null, 허용 = null } = {}) {
  const 후보전체 = 허용 || 형식포맷(형식);
  const 셈 = new Map(후보전체.map((f) => [f, 0]));
  for (const x of 앞편들) if (셈.has(x.포맷)) 셈.set(x.포맷, 셈.get(x.포맷) + 1);
  const 직전 = 앞편들.length ? 앞편들[앞편들.length - 1].포맷 : null;
  let 후보 = 후보전체.filter((f) => f !== 직전 && f !== (다음편 && 다음편.포맷));
  if (!후보.length) 후보 = 후보전체.filter((f) => f !== 직전);
  if (!후보.length) 후보 = 후보전체;
  return 후보.reduce((고른, f) => (셈.get(f) < 셈.get(고른) ? f : 고른), 후보[0]);
}

/** 원장이 이 형식 칸에 세우라고 정한 포맷(dailyFormatKinds)을 대상 계정 모두에서 겹치는 것만 → 목록, 정한 계정이 없으면 null(2026-12-22) */
export function 허용포맷(계정목록, 형식, 표) {
  const 정한것 = 계정목록.map((k) => 표[k]?.dailyFormatKinds?.[형식]).filter(Array.isArray);
  return 정한것.length ? 형식포맷(형식).filter((f) => 정한것.every((v) => v.includes(f))) : null;
}

// 영상 · 대본에 그대로 들어가는 칸(--원문 · --풀이 · --한글 · --발음 · --보기)의 개인정보 꼴 — 보이면 멈춘다(2026-12-09 GPT r1 GB2)
// 2026-12-09 C1 · GC1 · GC2: 괄호 · 따옴표 · 콜론 · 일본어 문장 안 · 전각 ＠ 핸들, 단축 링크 · SNS 도메인 · 맨 도메인, 괄호 · 국제번호 · 8자리 번호까지 막는다.
// 원문 인용에는 외부 도메인을 하나도 넣지 않는다(synk.im만 허용).
// 2026-12-09 r3 A5~A8 · GA11~GA14: TLD 목록 대신 구조로 본다(NFKC · 유니코드 숫자 펴기, 스킴 없는 도메인, 앞이 영숫자가 아닌 @핸들) — tools/lib/편틀개인정보.js
export const 개인정보꼴 = 편틀개인정보.개인정보꼴;
function 개인정보막기(칸, 글) {
  const 걸린 = 편틀개인정보.개인정보찾기(글);
  if (걸린) throw new 편틀오류(`--${칸}에 ${걸린} 꼴이 있다 — 댓글 작성자 정보 · 연락처 · 링크는 영상과 대본에 넣지 않는다(지우고 다시 준다)`);
}
// 줄바꿈 · 단독 CR · 제어문자 · 줄 구분자(U+2028 · U+2029)는 config.ts 글자에 들어가 구문을 깨므로 받지 않는다(GB9)
const 제어문자꼴 = /[\r\n\u0000-\u001F\u007F\u2028\u2029]/;
function 제어문자막기(칸, v) {
  if (제어문자꼴.test(String(v))) throw new 편틀오류(`--${칸}는 한 줄 — 줄바꿈 · CR · 제어문자를 넣지 않는다`);
}

/** 내용 옵션 다듬기 — 포맷이 받지 않는 칸을 주면 멈추고, 한글 · 보기 · 정답 꼴을 본다 */
/**
 * 3초발음퀴즈 기본 정답 번호 — 슬롯 날짜 글자(YYYY-MM-DD)의 코드포인트 가중합 % 3 + 1.
 * 날수 % 3은 보기 은행(5)과 맞물려 21일(7 × 3) 주기 같은 요일에 정답이 고정되므로 날짜 글자로 흩는다(2026-12-09 GC8).
 */
export const 기본정답 = (슬롯) => ([...String(슬롯 ?? '')].reduce((h, c, i) => h + c.codePointAt(0) * (i + 1), 0) % 3) + 1;

export function 내용정하기(포맷, 입력 = {}, 슬롯 = null) {
  const 받음 = 받는내용[포맷];
  const 준것 = Object.entries(입력).filter(([, v]) => v !== null && v !== undefined).map(([k]) => k);
  const 안받음 = 준것.filter((k) => !받음.includes(k));
  if (안받음.length) throw new 편틀오류(`${포맷} 포맷은 ${안받음.map((k) => `--${k}`).join(' · ')}을(를) 받지 않는다(받는 칸: ${받음.map((k) => `--${k}`).join(' · ') || '없음'})`);
  const 한줄 = (k, 최대) => {
    const v = 입력[k];
    if (v === null || v === undefined) return '';
    제어문자막기(k, v);
    const s = String(v).trim();
    if (!s || [...s].length > 최대) throw new 편틀오류(`--${k}는 한 줄 1~${최대}자`);
    개인정보막기(k, s);
    return s;
  };
  const 한글 = 한줄('한글', 24);
  if (한글) {
    if (!/^[가-힣\s?!.,~]+$/.test(한글)) throw new 편틀오류(`--한글은 완성형 한글(띄어쓰기 · ? ! . , ~ 허용)만: ${한글}`);
    // 문장부호만(「???」 · 「?!」)이면 획순으로 쓸 글자가 없다(2026-12-09 C2 · GC10)
    if (!/[가-힣]/.test(한글)) throw new 편틀오류(`--한글에는 완성형 한글이 1자 이상 있어야 한다: ${한글}`);
    const 낱말 = 한글.split(/\s+/).map((w) => w.replace(/[^가-힣]/g, '')).filter(Boolean);
    if (낱말.length > 3 || 낱말.join('').length > 12) throw new 편틀오류(`--한글은 3어절 · 12음절 이하(한 화면에 획순으로 쓴다): ${한글}`);
  }
  let 보기 = [];
  if (입력.보기 !== null && 입력.보기 !== undefined) {
    제어문자막기('보기', 입력.보기);
    보기 = String(입력.보기).split('|').map((x) => x.trim());
    if (보기.length !== 3 || 보기.some((x) => !x || [...x].length > 40)) throw new 편틀오류('--보기는 「a|b|c」 세 개(각 1~40자)');
    for (const x of 보기) 개인정보막기('보기', x);
    // 같은 보기가 둘 이상이면(달|달|탈 · 대소문자만 다름) 정답을 가릴 수 없다(2026-12-09 GC9)
    if (new Set(보기.map((x) => x.normalize('NFC').trim().toLowerCase())).size !== 보기.length) throw new 편틀오류(`--보기 세 개가 서로 달라야 한다: ${보기.join('|')}`);
    if (포맷 === '3초발음퀴즈' && 보기.some((x) => !/^[가-힣]{1,4}$/.test(x))) throw new 편틀오류('3초발음퀴즈 --보기는 한글 1~4음절 셋');
  }
  let 정답 = null;
  if (입력.정답 !== null && 입력.정답 !== undefined) {
    if (!/^[123]$/.test(String(입력.정답).trim())) throw new 편틀오류(`--정답은 1 · 2 · 3: ${입력.정답}`);
    정답 = Number(String(입력.정답).trim());
  }
  if (포맷 === '3초발음퀴즈') {
    const n = 슬롯 ? 날수(슬롯) : 0;
    if (!보기.length) 보기 = [...발음은행[((n % 발음은행.length) + 발음은행.length) % 발음은행.length]];
    if (정답 === null) 정답 = 기본정답(슬롯);
  }
  return { 한글, 발음: 한줄('발음', 40), 원문: 한줄('원문', 120), 풀이: 한줄('풀이', 120), 보기, 정답 };
}

// config.ts 타입 — 틀 원천 remotion/src/play/config.ts의 타입과 글자까지 같다(시험이 맞대 본다)
export const 설정형 = `export type PlayCue = { file: string; at: number; vol?: number };
export type MonthPair = { label: string; ko: string; reading: string };
export type DayDigit = { digit: string; ko: string; reading: string; meaning: string };
export type PlayExample = { month: number; day: number; surnameKo: string; givenKo: string; reading: string; meaning: string };
export type PlayConfig = {
  lang: string;
  kind: string;
  format: string;
  slotDate: string;
  korean: string;
  romaji: string;
  local: string;
  note: string;
  options: string[];
  answer: number | null;
  months: string[];
  days: string[];
  monthPairs?: MonthPair[];
  dayDigits?: DayDigit[];
  example?: PlayExample;
  vo: {
    hook: string;
    ko: string;
    cta: string;
    bgm: string;
    months?: string;
    days?: string;
    example?: string;
    koClips?: PlayCue[];
    sfx?: PlayCue[];
    duckWindows?: [number, number][];
  };
  theme?: number;
};
`;

export function 설정글({ 언어, 형식, 포맷, 슬롯, 내용 }) {
  // 제어문자 · 줄 구분자는 \uXXXX로 적는다 — 검증을 지난 값이어도 TS 글자가 깨지지 않는다(GB9)
  const q = (s) => `'${String(s).replace(/\\/g, '\\\\').replace(/'/g, "\\'").replace(/[\u0000-\u001F\u007F\u2028\u2029]/g, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`)}'`;
  const 줄 = (a) => `[${a.map(q).join(', ')}]`;
  const 객체 = (o) => `{ ${Object.entries(o).map(([k, v]) => `${k}: ${typeof v === 'number' ? v : q(v)}`).join(', ')} }`;
  let 생일 = '';
  let vo = "  vo: { hook: '', ko: '', cta: '', bgm: '' },";
  if (포맷 === '생일한국이름') {
    const 표 = 생일표(언어);
    const m = /^\d{4}-(\d{2})-(\d{2})$/.exec(String(슬롯 ?? ''));
    const 예 = 생일예시(언어, m ? Number(m[1]) : 1, m ? Number(m[2]) : 1);
    생일 = `  monthPairs: [\n${표.monthPairs.map((x) => `    ${객체(x)},`).join('\n')}\n  ],
  dayDigits: [\n${표.dayDigits.map((x) => `    ${객체(x)},`).join('\n')}\n  ],
  example: ${객체(예)},
`;
    vo = "  vo: { hook: '', ko: '', cta: '', bgm: '', months: '', days: '', example: '', koClips: [], sfx: [], duckWindows: [] },";
  }
  return `// 이 편의 내용 — docs/마케팅/LAB_참여그래픽틀/틀/새편.mjs가 찍었다(틀 원천: docs/마케팅/LAB_참여그래픽틀/틀/remotion/src/play/config.ts).
// korean · romaji · local · note · options는 렌더 전에 채우고(빈 칸은 화면에 내지 않는다), vo는 소리 파일을 public/에 놓은 뒤 그 경로를 적는다.
// 생일한국이름: monthPairs(성 6칸) · dayDigits(끝자리 이름 10칸) · example이 화면에 나온다(months · days는 옛 편 하위 호환용 표).
// vo 확장: months · days · example(장면별 해설) · koClips · sfx({ file, at(초), vol }) · duckWindows([시작, 끝] 말 없는 읽기 구간 — 배경음 0.48, 나머지 0.30).
${설정형}
export const CONFIG: PlayConfig = {
  lang: ${q(언어)},
  kind: ${q(형식)},
  format: ${q(포맷)},
  slotDate: ${q(슬롯)},
  korean: ${q(내용.한글)},
  romaji: ${q(내용.발음)},
  local: ${q(내용.원문)},
  note: ${q(내용.풀이)},
  options: ${줄(내용.보기)},
  answer: ${내용.정답 === null ? 'null' : 내용.정답},
  months: ${줄(달표)},
  days: ${줄(날표)},
${생일}${vo}
};
`;
}

function 기획글({ 편이름, 언어, 형식, 포맷, 슬롯, 칸, 장면, 문구, 내용, 직전, 다음, 획, 편폴더, 빈칸 }) {
  const 편길 = 적을경로(편폴더, '').replace(/\/$/, '');
  let t = 0;
  const 줄 = 장면.map((s, i) => { const r = `| ${i + 1} | ${t.toFixed(1)} | ${s.sec.toFixed(1)} | ${s.kind} |`; t += s.sec; return r; });
  return `# ${편이름} — ${형식} · ${포맷}(${나라이름[언어]})

| 꼴 | 값 |
|---|---|
| 형식 · 포맷 | ${형식} · \`${포맷}\` · 언어 ${언어} |
| 칸 | ${슬롯} 현지 ${칸.현지}(${칸.시간대}) |
| 길이 | ${t.toFixed(1)}초 · 장면 ${장면.length}개(흑 ↔ 종이 교차) |
| 순번 | 직전 ${직전 ? `${직전.이름}(${직전.포맷 || '-'})` : '없음'} → 이번 ${포맷}${다음 ? ` → 다음 ${다음.이름}(${다음.포맷 || '-'})` : ''} (같은 형식 · 언어에서 세부 포맷 연속 금지) |
| 틀 | docs/마케팅/LAB_참여그래픽틀/틀/새편.mjs · 문구 remotion/src/play/copy.ts(확정 문구표) · 장면 remotion/src/play/plan.ts |
| 비용 | 이미지 · 영상 생성 크레딧 0 — Remotion 타이포 모션 + 한글 획순 엔진 |

## 화면 문구(확정 문구표 — 바꾸지 않는다)

- 훅: ${문구.hook}
- 보조: ${문구.sub}
- 댓글 유도: ${문구.cta}

## 장면

| 장면 | 초 | 길이 | 종류 |
|---|---|---|---|
${줄.join('\n')}

## 이 편 내용(config.ts)

- 한글: ${내용.한글 || '(없음)'} · 발음: ${내용.발음 || '(없음)'} · 댓글 원문: ${내용.원문 || '(없음)'} · 풀이: ${내용.풀이 || '(없음)'}
- 보기: ${내용.보기.length ? 내용.보기.map((x, i) => `${i + 1}) ${x}`).join(' · ') : '(없음)'} · 정답: ${내용.정답 ?? '(없음)'} — 정답은 화면에 내지 않는다(고정 댓글 · 다음 편에서 밝힌다)
${빈칸.length ? `- 렌더 전에 채울 칸: ${빈칸.map((k) => `--${k}`).join(' · ')}(댓글에서 고른 내용 — 개인정보 · 작성자 정보는 적지 않는다)\n` : ''}${포맷 === '생일한국이름' ? 생일표글(언어, 슬롯) : ''}
## 체크리스트

- [ ] 원어민 대본 검문(검문/대본_${언어}.txt)
${포맷 === '3초발음퀴즈' ? '- [ ] [필수] 정답 발음 소리 remotion/public/vo/ko.wav + src/play/config.ts 「vo.ko」 — 비어 있으면 렌더가 멈춘다(소리 없이는 맞힐 수 없다)\n- [ ] 소리(선택): hook · cta · bgm' : '- [ ] 소리(선택): public/에 놓고 src/play/config.ts 「vo」(hook · ko · cta · bgm)에 경로 — 비워 두면 소리 없이 렌더된다'}
- [ ] 렌더(npx remotion render play-${언어} out/video.mp4) 뒤 -14.5 LUFS 음량 마감(소리를 넣었을 때)
- [ ] 표지(remotion/에서): npx remotion still src/index.ts cover-${언어} ../게시/${언어 === 'mn' ? '01-ig-fb-mn' : `01-${언어}`}/cover.png
- [ ] 정지 구간 0% 확인(node tools/정지구간.js — 글 층이 초당 10~14px로 흐른다)
- [ ] 게시 전 \`node tools/올리기전검사.js ${편길}\`
${획.모르는자모.length || 획.없는꼴.length ? `\n## 엔진 확장 필요\n\n- 획이 없는 자모: ${획.모르는자모.join(' · ') || '없음'} · 아래 모음 + 받침 꼴: ${획.없는꼴.join(' · ') || '없음'}\n` : ''}`;
}

/** 기획.md 생일 표 절 — 성 6칸 · 끝자리 이름 10칸 · 예시(원어민 검문에서 읽기 · 뜻을 본다) */
function 생일표글(언어, 슬롯) {
  const 표 = 생일표(언어);
  const m = /^\d{4}-(\d{2})-(\d{2})$/.exec(String(슬롯 ?? ''));
  const 예 = 생일예시(언어, m ? Number(m[1]) : 1, m ? Number(m[2]) : 1);
  return `
## 생일 표(config.ts monthPairs · dayDigits — ${생일읽기표[언어].검수})

| 태어난 달 | 성 | 읽기 |
|---|---|---|
${표.monthPairs.map((x) => `| ${x.label} | ${x.ko} | ${x.reading} |`).join('\n')}

| 날짜 끝자리 | 이름 | 읽기 | 뜻 |
|---|---|---|---|
${표.dayDigits.map((x) => `| ${x.digit} | ${x.ko} | ${x.reading} | ${x.meaning} |`).join('\n')}

- 예시(슬롯 날짜): ${String(예.month).padStart(2, '0')} · ${String(예.day).padStart(2, '0')} → ${예.surnameKo}${예.givenKo}(${예.reading} · ${예.meaning})
`;
}

function 대본글({ 언어, 형식, 포맷, 문구, 내용, 슬롯 = null }) {
  const 줄 = [`# ${형식} 대본 초안(${나라이름[언어]} · ${언어} · ${포맷}) — 원어민 검문 전 · 문구는 확정 문구표 그대로`, '', `[훅] ${문구.hook}`, `[보조] ${문구.sub}`];
  if (내용.원문) 줄.push(`[댓글] ${내용.원문}`);
  if (내용.한글) 줄.push(`[한국어] ${내용.한글}${내용.발음 ? ` (${내용.발음})` : ''}`);
  if (내용.풀이) 줄.push(`[풀이] ${내용.풀이}`);
  if (내용.보기.length) 줄.push(`[보기] ${내용.보기.map((x, i) => `${i + 1}) ${x}`).join(' / ')}`);
  if (포맷 === '생일한국이름') {
    const m = /^\d{4}-(\d{2})-(\d{2})$/.exec(String(슬롯 ?? ''));
    const 예 = 생일예시(언어, m ? Number(m[1]) : 1, m ? Number(m[2]) : 1);
    줄.push(`[예시] ${String(예.month).padStart(2, '0')} · ${String(예.day).padStart(2, '0')} → ${예.surnameKo}${예.givenKo} (${예.reading} · ${예.meaning})`);
  }
  줄.push(`[끝] ${문구.cta.replace(/\s*↓$/, '')}`);
  return `${줄.join('\n')}\n`;
}

function 준비글({ 편폴더, 언어, 형식, 포맷, 날짜, 슬롯, 칸, 문구 }) {
  const 경로 = (안) => 적을경로(편폴더, 안);
  const mn = 언어 === 'mn';
  const 판폴더 = mn ? '01-ig-fb-mn' : `01-${언어}`;
  const 영상 = 경로(`게시/${판폴더}/video.mp4`);
  const 표지 = 경로(`게시/${판폴더}/cover.png`);
  const 판 = 언어계정[언어].map((계정) => {
    const 시각 = 칸.판시각[계정];
    if (/youtube$/.test(계정)) return { 계정, 파일: 영상, 시각, 게시글: 경로(`게시/02-youtube-${언어}/게시문안.txt`), 표지, AI표시: false, 원고: 경로(`게시/02-youtube-${언어}/원고.json`), 언어 };
    const 플 = 계정.replace(mn ? /^lab-/ : /^lab-[a-z]+-/, '');
    return { 계정, 파일: 영상, 시각, 게시글: 경로(`게시/${판폴더}/캡션_${언어}_${플}.txt`), 첫댓글: 경로(`게시/${판폴더}/첫댓글_${언어}.txt`), 표지, AI표시: false, 언어 };
  });
  const 준비 = {
    브랜드: 'LAB', 날짜, 슬롯, 성격: '상시', 역할: '유입', 형식, 포맷, 참여포맷: 포맷, 시한: null, 상태: '제작 중',
    제목: `${나라이름[언어]} ${형식} · ${포맷}(${슬롯} 현지 ${칸.현지} 칸)`,
    기획: 경로('기획.md'), 최종본: [영상], 판, 미룰편: [], 끝줄: 문구.cta.replace(/\s*↓$/, ''),
    언어, nameRequestPost: false,
  };
  if (mn) 준비.빠진판 = { 'lab-telegram': '2026-12-03 발행 중단' };
  if (포맷 === '3초발음퀴즈') 준비.음성필수 = true; // 정답 발음 소리 없이는 맞힐 수 없다 — 소리 없는 렌더 · 게시 금지(GB7)
  if (작업실등록끔.includes(언어)) 준비.작업실등록 = false;
  return 준비;
}

function 잠그기(대상, 뜻, { 잠금폴더, 기다림ms }) {
  const 잠금 = OS잠금(잠금경로(대상, 잠금폴더 ? { 잠금폴더 } : {}), { 기다림ms });
  if (잠금.busy) throw new 편틀오류(`다른 실행이 ${뜻}을(를) 잠그고 있다 — 끝난 뒤 다시 실행한다`);
  return 잠금;
}
/** 3초발음퀴즈 남은일 첫 줄 — 정답 발음 소리 없이 렌더 · 게시하지 않는다(Film.tsx도 vo.ko가 비면 렌더를 멈춘다, GB7) */
export const 음성필수줄 = '[필수] 3초발음퀴즈 정답 발음 오디오(remotion/public/vo/ko.wav) 배치 및 config.ts vo.ko 설정 전 렌더·게시 금지';
const 순번열쇠 = (마케팅폴더) => path.join(마케팅폴더, '.참여순번'); // PULSE 실사 순번(마케팅 폴더 자체)과 다른 잠금
/** 순번 · 슬롯 충돌을 볼 폴더 — 마케팅 폴더와 편 폴더의 부모(실경로가 같으면 하나, 2026-12-09 GC3) */
export function 순번폴더들(마케팅폴더, 편폴더) {
  const 들 = [];
  const 본 = new Set();
  for (const d of [path.resolve(마케팅폴더), path.dirname(path.resolve(편폴더))]) {
    const k = 경로열쇠(실경로(d));
    if (본.has(k)) continue;
    본.add(k);
    들.push(d);
  }
  return 들;
}

/**
 * 편 세우기 → { 편폴더, 편이름, 형식, 포맷, 언어, 슬롯, 날짜, 칸시각, 직전, 다음, 실행, 쓸것, 덮어쓸것, 경고, 남은일, 내용, 준비 }
 * 실행이 거짓이면 아무것도 쓰지 않는다. 실행이면 마케팅 폴더 참여 순번 → 편 폴더 차례로 OS잠금을 쥔 채 순번을 읽고 쓴다.
 */
export function 편세우기(opts = {}) {
  const { 편폴더: 편, 실행 = false, 잠금폴더 = undefined, 잠금기다림ms = 10000, 마케팅폴더: 마케팅입력 = undefined } = opts;
  if (!편) throw new 편틀오류('<편 폴더>가 필요하다');
  // 모르는 언어 · 형식 · 포맷은 아무것도 잠그지 않고 멈춘다
  언어확인(opts.언어 ?? null);
  형식정하기({ 형식: opts.형식 ?? null, 포맷: opts.포맷 ?? null, 편이름: path.basename(path.resolve(편)) });
  const 잠금들 = [];
  try {
    if (실행) {
      const 마케팅폴더 = 마케팅입력 === undefined || 마케팅입력 === null ? 기본마케팅폴더 : path.resolve(마케팅입력);
      // 마케팅 폴더와 실제 편이 써지는 부모 폴더가 다르면 두 곳 모두 순번을 잠근다(잠금 자리 차례로 — 서로 기다리다 막히지 않는다, 2026-12-09 GC3)
      const 순번자리들 = 순번폴더들(마케팅폴더, path.resolve(편)).map((d) => ({ d, 자리: 순번열쇠(d) })).sort((x, y) => (잠금경로(x.자리) < 잠금경로(y.자리) ? -1 : 1));
      for (const { d, 자리 } of 순번자리들) 잠금들.push(잠그기(자리, `폴더 ${path.basename(d)} 참여 순번`, { 잠금폴더, 기다림ms: 잠금기다림ms }));
      잠금들.push(잠그기(path.resolve(편), `편 폴더 ${path.basename(path.resolve(편))}`, { 잠금폴더, 기다림ms: 잠금기다림ms }));
    }
    return 편세우기안(opts);
  } finally {
    for (const 잠금 of 잠금들.reverse()) 잠금.풀기();
  }
}

function 편세우기안(opts) {
  const { 편폴더: 편, 형식: 형식입력 = null, 포맷: 포맷입력 = null, 언어: 언어입력 = null, 슬롯: 슬롯입력 = null, 마케팅폴더: 마케팅입력 = undefined,
    실행 = false, 덮어쓰기 = false, 기준건너뜀 = false, 기준impl = null, 시험고리 = null, 글꼴뿌리 = path.join(뿌리, 'docs', '브랜드_폰트'), 계정표 = null, 기준시각 = undefined } = opts;
  const 편폴더 = path.resolve(편);
  const 편이름 = path.basename(편폴더);
  if (fs.existsSync(path.join(편폴더, '게시', '준비.json')) && !덮어쓰기) throw new 편틀오류(`이미 있는 게시/준비.json — 덮지 않는다(정말 다시 세우려면 --덮어쓰기): ${편이름}/게시/준비.json`);
  게시상태막기(편폴더); // 이미 예약 · 게시된 편은 --덮어쓰기로도, 일반 --실행으로도 다시 세우지 않는다(GB4 · 2026-12-10 GC1)
  if (슬롯입력 !== null && !달력날짜인가(String(슬롯입력))) throw new 편틀오류(`--슬롯은 실제 달력 날짜 YYYY-MM-DD: ${슬롯입력}`);
  const 폴더날 = 폴더날짜(편이름);
  if (폴더날 && !달력날짜인가(폴더날)) throw new 편틀오류(`편 폴더 이름의 날짜가 달력에 없다: ${편이름}`);
  const 언어 = 언어확인(언어입력);
  const 형식 = 형식정하기({ 형식: 형식입력, 포맷: 포맷입력, 편이름 });
  const 마케팅폴더 = 마케팅입력 === undefined || 마케팅입력 === null ? 기본마케팅폴더 : path.resolve(마케팅입력);
  if (마케팅입력 !== undefined && 마케팅입력 !== null && !(fs.existsSync(마케팅폴더) && fs.statSync(마케팅폴더).isDirectory())) throw new 편틀오류(`--마케팅폴더가 없다(순번을 못 읽는다): ${마케팅입력}`);
  const 경고 = [];
  // 표준 접두가 아닌 폴더는 참여 순번 · 슬롯 충돌 탐색에서 빠지므로 세우지 않는다(2026-12-09 GPT r1 GB6)
  if (!편이름.startsWith(형식접두[형식])) throw new 편틀오류(`편 폴더 이름은 ${형식접두[형식]}으로 시작해야 한다(${편이름}) — 참여 순번 · 같은 슬롯 검사가 이 편을 못 알아본다(${형식접두[형식]}<포맷>_<언어>_YYYYMMDD)`);
  const 폴더언어 = 수집.폴더언어(편이름);
  // 폴더 이름에 적힌 언어와 --언어가 다르면 경고가 아니라 멈춘다(_ja_ 폴더를 --언어 없이 mn으로 세우지 않는다, 2026-12-09 GC5)
  if (폴더언어 !== null && 폴더언어 !== 언어) throw new 편틀오류(`편 폴더 이름의 언어 조각(_${폴더언어}_)이 --언어 ${언어}와 다르다 — --언어 ${폴더언어}로 주거나 폴더 이름을 ${형식접두[형식]}<포맷>_${언어}_YYYYMMDD로 맞춘다`);
  if (폴더언어 === null && 언어 !== 'mn') 경고.push(`편 폴더 이름에 언어 조각이 없다(${형식접두[형식]}<포맷>_${언어}_YYYYMMDD)`);
  // 그 언어 계정에 이 형식 칸이 아예 없으면(예: 해외 5개국 댓글참여) 날짜를 찾기 전에 멈춘다
  const 표 = 계정표 || 계정표읽기();
  const 계정목록 = 언어계정[언어];
  const 없는계정 = 계정목록.filter((k) => !Object.values(표[k]?.dailyWeekdayFormats || {}).some((v) => Array.isArray(v) && v.includes(형식)));
  if (없는계정.length) throw new 편틀오류(`${나라이름[언어]}(${언어}) 계정 ${없는계정.join(' · ')}에는 「${형식}」 칸이 없다(sns-계정.json dailyWeekdayFormats)`);
  const 날짜 = 폴더날 || 오늘KST(기준시각);
  // 폴더 날짜도 --슬롯도 없으면 대상 계정 현지 오늘 다음 날부터 찾는다(해외 계정은 한국 날짜와 하루 어긋날 수 있다, GC7)
  const 시작 = 폴더날 ? 날짜더하기(폴더날, 1) : 날짜더하기(언어 === 'mn' ? 날짜 : 현지오늘(언어, { 기준시각, 계정표: 표 }), 1);
  // 순번 — 같은 형식 · 같은 언어 편만 본다. 마케팅 폴더와 편 부모가 다르면 두 곳을 모두 본다(GC3) — 자기 편 폴더(실경로)만 뺀다
  const 본편 = new Set();
  const 목록 = 순번폴더들(마케팅폴더, 편폴더).flatMap((d) => 참여편목록(d, { 제외경로: 편폴더 }))
    .filter((x) => { const k = 경로열쇠(실경로(x.경로)); if (본편.has(k)) return false; 본편.add(k); return true; })
    .filter((x) => x.형식 === 형식 && x.언어 === 언어)
    .sort((a, b) => 코드포인트(a.날짜, b.날짜) || 코드포인트(a.이름, b.이름));
  const 칸 = 슬롯칸고르기(계정목록, 형식, { 슬롯: 슬롯입력, 시작, 계정표: 표, 표기시간대: 언어 === 'mn' ? 'Asia/Seoul' : null });
  const 슬롯 = 칸.슬롯;

  // 다른 편 폴더(자기 자신은 「제외」로 뺐다)가 같은 (언어 · 형식 · 슬롯)을 쥐고 있으면 --덮어쓰기여도 멈춘다(GB6) — --덮어쓰기는 이 편 폴더만 다시 세운다
  const 같은날 = 목록.filter((x) => x.날짜 === 슬롯);
  if (같은날.length) throw new 편틀오류(`같은 슬롯(${슬롯})에 이미 ${형식} 편이 있다 — 한 칸에 두 편을 세우지 않는다(--덮어쓰기는 이 편 폴더만 다시 세운다, 다른 날을 --슬롯으로 준다): ${같은날.map((x) => x.이름).join(', ')}`);
  const 앞편들 = 목록.filter((x) => x.날짜 < 슬롯);
  const 직전 = 앞편들.length ? 앞편들[앞편들.length - 1] : null;
  const 다음 = 목록.find((x) => x.날짜 > 슬롯) || null;
  const 허용 = 허용포맷(계정목록, 형식, 표);
  if (허용 && !허용.length) throw new 편틀오류(`원장 dailyFormatKinds의 「${형식}」에 이 틀이 아는 포맷이 없다(${형식포맷(형식).join(' · ')})`);
  if (허용 && 포맷입력 && !허용.includes(포맷입력)) throw new 편틀오류(`「${형식}」 칸에는 ${허용.join(' · ')}만 세운다 — ${포맷입력}은 2026-12-16부터 내지 않는다(sns-계정.json dailyFormatKinds)`);
  const 포맷 = 포맷입력 || 다음포맷고르기(형식, 앞편들, { 다음편: 다음, 허용 });
  const 남은일 = [];
  if (허용 && 허용.length === 1 && 직전) 남은일.push(`앞 편(${직전.이름})의 표를 다시 내지 않는다 — 이름을 고르는 잣대(달, 요일, 계절, 띠, 뜻)와 표의 이름을 바꾼다`);
  else if (직전 && 직전.포맷 === 포맷) 남은일.push(`직전 편(${직전.이름})과 같은 포맷 ${포맷} — 연속이다(--포맷을 빼면 자동으로 다른 포맷을 고른다)`);
  if (!(허용 && 허용.length === 1) && 다음 && 다음.포맷 === 포맷) 남은일.push(`다음 편(${다음.이름})과 같은 포맷 ${포맷} — 연속이다`);

  const 내용 = 내용정하기(포맷, { 한글: opts.한글 ?? null, 발음: opts.발음 ?? null, 원문: opts.원문 ?? null, 풀이: opts.풀이 ?? null, 보기: opts.보기 ?? null, 정답: opts.정답 ?? null }, 슬롯);
  const 빈칸 = 채울내용[포맷].filter((k) => (k === '보기' ? !내용.보기.length : k === '정답' ? 내용.정답 === null : !내용[k]));
  const 표들 = 원천표읽기();
  const 문구 = 표들.문구[포맷]?.[언어];
  if (!문구) throw new 편틀오류(`copy.ts에 ${포맷} · ${언어} 문구가 없다`);
  const 장면 = 표들.장면[포맷];
  const 쓰는한글 = 포맷 === '생일한국이름' ? [...달표, ...날표, ...짝성표, ...끝자리이름표].join('') :  [내용.한글, ...(포맷 === '3초발음퀴즈' ? 내용.보기 : [])].join('');
  const 획 = 획점검([...쓰는한글].filter((c) => /[가-힣]/.test(c)), { 엔진글: fs.readFileSync(path.join(엔진원천, 'src', 'film', 'hangul.ts'), 'utf8') });
  const 준비 = 준비글({ 편폴더, 언어, 형식, 포맷, 날짜, 슬롯, 칸, 문구 });

  const 계획 = [];
  const 넣기 = (안, 글) => 계획.push([안, 글]);
  for (const 안 of 틀파일들) 넣기(`remotion/${안}`, fs.readFileSync(path.join(원천, ...안.split('/'))));
  for (const 안 of 엔진파일들) 넣기(`remotion/${안}`, fs.readFileSync(path.join(엔진원천, ...안.split('/'))));
  넣기('remotion/src/play/config.ts', 설정글({ 언어, 형식, 포맷, 슬롯, 내용 }));
  넣기('remotion/.gitignore', 기트무시);
  for (const [안, 원] of Object.entries(글꼴표)) {
    const 원파일 = path.join(글꼴뿌리, ...원.split('/'));
    if (!fs.existsSync(원파일)) { 남은일.push(`글꼴 원천이 없다: docs/브랜드_폰트/${원}`); continue; }
    넣기(`remotion/${안}`, fs.readFileSync(원파일));
  }
  넣기('기획.md', 기획글({ 편이름, 언어, 형식, 포맷, 슬롯, 칸, 장면, 문구, 내용, 직전, 다음, 획, 편폴더, 빈칸 }));
  넣기(`검문/대본_${언어}.txt`, 대본글({ 언어, 형식, 포맷, 문구, 내용, 슬롯 }));
  넣기('게시/준비.json', JSON.stringify(준비, null, 2) + '\n');

  const 덮어쓸것 = 계획.map(([안]) => 안).filter((안) => fs.existsSync(path.join(편폴더, ...안.split('/'))));
  if (실행 && 덮어쓸것.length && !덮어쓰기) throw new 편틀오류(`이미 있는 파일 ${덮어쓸것.length}개 — 덮지 않는다(정말 다시 세우려면 --덮어쓰기): ${덮어쓸것.slice(0, 5).join(', ')}${덮어쓸것.length > 5 ? ' …' : ''}`);
  const 쓸것 = 계획.map(([안]) => 안);
  if (실행) {
    쓰기대상검증(편폴더, 쓸것);
    원자쓰기(편폴더, 계획, { 덮어쓰기, 시험고리 });
  }
  if (덮어쓸것.length && !덮어쓰기) 남은일.push(`이미 있는 파일 ${덮어쓸것.length}개 — --실행은 --덮어쓰기 없이 멈춘다: ${덮어쓸것.join(', ')}`);
  for (const 줄 of 경고) 남은일.push(`경고: ${줄}`);
  // 채우는 길은 하나 — 같은 명령에 내용 옵션을 넣어 다시 세운다(config.ts를 손으로 고치면 개인정보 검사 · 대본이 비껴간다, 2026-12-09 GC6)
  if (빈칸.length) 남은일.push(`렌더 전에 채울 내용: ${빈칸.map((k) => `--${k}`).join(' · ')} — 같은 명령에 --한글/--원문/--풀이/--보기 옵션을 넣어 --덮어쓰기 --실행으로 다시 세워 개인정보 검사와 대본(검문/대본_${언어}.txt)을 함께 갱신한다`);
  if (획.모르는자모.length || 획.없는꼴.length) 남은일.push(`렌더 전 엔진 확장 — 획이 없는 자모 ${획.모르는자모.join(' · ') || '없음'} · 아래 모음 + 받침 꼴 ${획.없는꼴.join(' · ') || '없음'}`);
  if (언어 === 'ja') 남은일.push('일본어 문구 — 틀 글꼴(SUIT · Inter Tight)에 가나 · 한자 글리프가 없으면 렌더 PC의 시스템 글꼴로 대체된다 — 렌더 전 화면 확인');
  남은일.push(`node_modules: node tools/새편.js 부품 --실행 뒤 이 편 remotion/에 잇는다(npx remotion render play-${언어})`);
  if (포맷 === '생일한국이름' && 생일읽기표[언어].검수 === '초안') 남은일.push(`생일 표 읽기 · 뜻은 초안 — 원어민 대본 검문에서 기획.md 「생일 표」를 함께 보고 고친다`);
  남은일.push(`원어민 대본 검문 → (선택) 소리 파일 · config.ts 「vo」 → 렌더 → 표지(npx remotion still src/index.ts cover-${언어}) → 올리기전검사`);
  if (언어 === 'mn' && 이름찾기포맷들.includes(포맷)) 남은일.push(이름카드안내줄);
  if (실행 && !기준건너뜀) {
    const 기준 = 기준impl || ((dir) => require(path.join(뿌리, 'tools', '영상기준.js')).main([dir]));
    if (기준(편폴더) !== 0) 남은일.push('영상 기준 읽기가 실패했다 — node tools/영상기준.js <편 폴더> 로 다시 읽는다');
  }
  if (포맷 === '3초발음퀴즈') 남은일.unshift(음성필수줄); // 첫 줄(GB7)
  return { 편폴더, 편이름, 형식, 포맷, 언어, 슬롯, 날짜, 칸시각: `${칸.현지}(${칸.시간대})`, 직전, 다음, 실행, 쓸것, 덮어쓸것, 경고, 남은일, 내용, 빈칸, 획, 준비 };
}

const 값옵션 = new Set(['--형식', '--포맷', '--언어', '--슬롯', '--마케팅폴더', '--한글', '--발음', '--원문', '--풀이', '--보기', '--정답']);
const 깃발 = new Set(['--기준건너뜀', '--덮어쓰기', '--실행', '--json', '--도움말', '-h']);
export function 인자읽기(argv) {
  const o = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (값옵션.has(a)) { if (i + 1 >= argv.length || argv[i + 1].startsWith('--')) throw new 편틀오류(`${a} 뒤에 값이 필요하다`); o[a] = argv[++i]; } else if (깃발.has(a)) o[a] = true;
    else if (a.startsWith('--')) throw new 편틀오류(`모르는 옵션: ${a}`);
    else o._.push(a);
  }
  return o;
}

const 도움말 = `node docs/마케팅/LAB_참여그래픽틀/틀/새편.mjs <편 폴더> [--형식 ${형식들.join('|')}] [--포맷 ${포맷들.join('|')}] [--언어 ${지원언어.join('|')}] [--슬롯 YYYY-MM-DD]
  [--한글 <한국어>] [--발음 <발음>] [--원문 <댓글 원문>] [--풀이 <풀이 한 줄>] [--보기 a|b|c] [--정답 1|2|3] [--마케팅폴더 <경로>] [--기준건너뜀] [--덮어쓰기] [--실행] [--json]`;

export function main(argv = process.argv.slice(2)) {
  let o;
  try { o = 인자읽기(argv); } catch (e) { console.error(e.message); return 2; }
  if (o['--도움말'] || o['-h'] || !argv.length) { console.log(도움말); return 0; }
  try {
    if (o._.length !== 1) throw new 편틀오류('<편 폴더> 하나가 필요하다');
    const r = 편세우기({ 편폴더: o._[0], 형식: o['--형식'] ?? null, 포맷: o['--포맷'] ?? null, 언어: o['--언어'] ?? null, 슬롯: o['--슬롯'] ?? null, 마케팅폴더: o['--마케팅폴더'] ?? undefined,
      한글: o['--한글'] ?? null, 발음: o['--발음'] ?? null, 원문: o['--원문'] ?? null, 풀이: o['--풀이'] ?? null, 보기: o['--보기'] ?? null, 정답: o['--정답'] ?? null,
      기준건너뜀: !!o['--기준건너뜀'], 덮어쓰기: !!o['--덮어쓰기'], 실행: !!o['--실행'] });
    if (o['--json']) { const { 편폴더, ...나머지 } = r; console.log(JSON.stringify({ ok: true, ...나머지 }, null, 1)); return 0; }
    console.log(`${r.실행 ? '세움' : '미리 보기(--실행이면 쓴다)'}: ${r.편이름} · ${r.형식} · ${r.포맷} · ${r.언어} · 칸 ${r.슬롯} ${r.칸시각} · 직전 ${r.직전 ? `${r.직전.이름}(${r.직전.포맷 || '-'})` : '없음'}`);
    console.log(`  쓸 파일 ${r.쓸것.length}개${r.덮어쓸것.length ? ` · 이미 있는 파일 ${r.덮어쓸것.length}개(--덮어쓰기 없이는 --실행이 멈춘다)` : ''}`);
    for (const 줄 of r.남은일) console.log(`  - ${줄}`);
    return 0;
  } catch (e) {
    if (e instanceof 편틀오류) { if (o['--json']) console.log(JSON.stringify({ ok: false, 사유: e.message })); else console.error(`멈춤: ${e.message}`); return 1; }
    throw e;
  }
}

if (process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url) process.exitCode = main();
