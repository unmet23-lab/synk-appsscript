// 「됐어요」 게시 묶음 짓기 — 고른 글(고른글.json)에서 캡션 셋 · 첫댓글 셋 · 유튜브 글 · 원고 · 준비.json · 검문 글을 쓴다.
// 뒤에 붙는 줄(우리 소개 · 사전예약 · 표시말 · ТЕСТ)은 12-21 편(M119)이 쓴 그대로다. 쓰기(저장소 뿌리에서): node <이 파일> <고른글.json> <슬롯 YYYY-MM-DD> [검문만|글만]
const fs = require('fs'); const path = require('path');
const [고른, 슬롯, 검문만] = process.argv.slice(2);
const E = 'docs/마케팅/LAB_됐어요_mn_20261219';
const g = JSON.parse(fs.readFileSync(고른, 'utf8'));
const 필 = ['첫줄', '낱말', '풀이', '저장', '물음', '댓글물음', '유튜브제목'];
for (const k of 필) if (!g[k]?.mn || !g[k]?.ko) throw new Error(`고른글에 ${k}가 없다`);
const mn = (k) => g[k].mn.trim();
const 우리 = 'Бид бол монгол сурагч, оюутнуудад солонгос хэл заадаг SYNK LAB баг юм.';
const 열림 = '📣 SYNK 2027 оны 2-р сард албан ёсоор нээгдэнэ.';
const 표시 = '#солонгосхэл #한국어 #learnkorean #mongolia';
const 몸 = `${mn('첫줄')}\n\n${mn('낱말')}\n\n${mn('풀이')}\n\n${mn('저장')}\n${mn('물음')}\n\n${우리}`;
const 예약 = (a) => `synk.im/reserve/?from=lab-${a}`;
const 시험 = (a) => `synk.im/korean/topik-mock/?from=lab-${a}`;
const 캡션 = {
  instagram: `${몸}\n${열림} Урьдчилан бүртгүүлэх: ${예약('instagram')}\n${표시}\nСэтгэгдлээр ТЕСТ гэж бичвэл TOPIK-ийн үнэгүй жишиг шалгалтын холбоосыг зурвасаар илгээнэ.\n`,
  // 12-22 저녁 유호님 「본문에 넣기」 — 새로 만드는 페이스북 글은 사전예약과 모의시험 주소를 첫 댓글이 아니라 본문에 둔다
  facebook: `${몸}\n${열림} Урьдчилан бүртгүүлэх: ${예약('facebook')}\n${표시}\n📝 TOPIK үнэгүй жишиг шалгалт: ${시험('facebook')}\n`,
  tiktok: `${mn('첫줄')}\n\n${mn('낱말')}\n\n${mn('풀이')}\n\n${mn('물음')}\n📣 SYNK 2027 оны 2-р сард нээгдэнэ: ${예약('tiktok')}\n${표시}\n`,
};
const 첫댓글 = (a) => (a === 'facebook') ? `${mn('댓글물음')}\n` : `${mn('댓글물음')}\n📣 Урьдчилан бүртгүүлэх: ${예약(a)}\n📝 TOPIK үнэгүй жишиг шалгалт: ${시험(a)}\n`;
const 유튜브 = `${몸}\n${열림} Урьдчилан бүртгүүлэх: ${예약('youtube')}\n${표시}`;
const 고정 = `${mn('댓글물음')}\n📝 TOPIK үнэгүй жишиг шалгалт: ${시험('youtube')}`;
const 화면 = JSON.parse(fs.readFileSync(`${E}/remotion/src/m115/판본/MN.json`, 'utf8'));
// 검문 — 화면 글과 게시 글을 한 파일로. 앞은 한국어 뜻, 뒤는 몽골어
const 화면뜻 = [
  ['네?', 화면.head], ['1분 전', 화면.tops[0]], ['네', 화면.yes], ['필요 없어요', 화면.answer], ['공짜', 화면.sign], ['「네」라는 뜻이야?', 화면.cover],
  ['봉투 필요하세요?', 화면.means[0]], ['(네!)', 화면.means[4]], ['「됐어요」 말고, 「봉투 주세요」라고 해.', 화면.means[6].replace('\n', ' ')], ['봉투 주세요!', 화면.means[7]], ['영수증 드릴까요?', 화면.means[8]], ['필요 없어요!', 화면.means[9]], ['이것도 드릴까요?', 화면.means[10]], ['주세요~', 화면.means[12]],
];
const 글뜻 = 필.map((k) => [g[k].ko.trim(), mn(k)]);
const 줄 = [...화면뜻, ...글뜻];
fs.mkdirSync(`${E}/게시/검문`, { recursive: true });
fs.writeFileSync(`${E}/게시/검문/mn.txt`, `${줄.map((x) => x[0]).join('\n')}\n---\n${줄.map((x) => x[1]).join('\n')}\n`);
console.log('검문', 줄.length, '줄 · 유튜브 제목', [...mn('유튜브제목')].length, '자');
if (검문만 && 검문만 !== '글만') process.exit(0);
const IG = `${E}/게시/01-ig-fb-mn`, YT = `${E}/게시/02-youtube-mn`;
fs.mkdirSync(IG, { recursive: true }); fs.mkdirSync(YT, { recursive: true });
for (const [k, v] of Object.entries(캡션)) { fs.writeFileSync(`${IG}/캡션_mn_${k}.txt`, v); fs.writeFileSync(`${IG}/첫댓글_mn_${k}.txt`, 첫댓글(k)); }
fs.writeFileSync(`${YT}/게시문안.txt`, `[제목]\n${mn('유튜브제목')}\n\n[설명]\n${유튜브}\n\n[고정댓글]\n${고정}\n`);
fs.writeFileSync(`${YT}/원고.json`, `${JSON.stringify({ id: '02-youtube-mn', brand: 'LAB', platform: 'youtube', account: '@synkkorean', format: 'shorts', language: 'mn', audioLanguage: 'ko', title: mn('유튜브제목'), caption: 유튜브, pinnedComment: 고정, madeForKids: false, alteredContent: false, version: 'm115-mn-yt-v1' }, null, 2)}\n`);
if (검문만 === '글만') { console.log('캡션과 유튜브 글만 씀(준비.json은 영상이 끝난 뒤)'); process.exit(0); }
const 판 = (계정, 게시글, 더 = {}) => ({ 계정, 파일: `${IG}/video.mp4`, 시각: `${슬롯}T21:00:00+09:00`, 게시글, 표지: `${IG}/cover.png`, AI표시: false, 형식: '이야기', ...더 });
const 준비길 = `${E}/게시/준비.json`;
const 앞 = fs.existsSync(준비길) ? JSON.parse(fs.readFileSync(준비길, 'utf8')) : {};
fs.writeFileSync(준비길, `${JSON.stringify({
  ...앞, 브랜드: 'LAB', 날짜: '2026-12-22', 슬롯, 성격: '상시', 역할: '유입', 형식: '이야기', 시한: null, 상태: g.상태 || '완성', 작업실등록: true,
  목소리: `${E}/remotion/public/vo`, 제목: g.제목, 기획: `M115 · docs/마케팅/기획장부/LAB.md · 기획 ${E}/기획.md`, 최종본: [`${IG}/video.mp4`],
  판: [
    판('lab-instagram', `${IG}/캡션_mn_instagram.txt`, { 첫댓글: `${IG}/첫댓글_mn_instagram.txt`, 표지시각: 0.9 }),
    판('lab-facebook', `${IG}/캡션_mn_facebook.txt`, { 첫댓글: `${IG}/첫댓글_mn_facebook.txt` }),
    판('lab-tiktok', `${IG}/캡션_mn_tiktok.txt`, { 첫댓글: `${IG}/첫댓글_mn_tiktok.txt` }),
    판('lab-youtube', `${YT}/게시문안.txt`, { 원고: `${YT}/원고.json` }),
  ],
  미룰편: [], 남은위험: g.남은위험 || [], 화면글판단: g.화면글판단 || {},
  편집주전: ['opus'], // 이 편의 편집은 Claude Opus 5.6이 했다(미학 맹검이 만든 이를 빼고 눈을 고르는 데 쓴다)
  외부링크판단: '페이스북 본문의 주소는 우리 주소(synk.im)뿐이다. 2026-12-22 저녁 유호님 「본문에 넣기」로 사전예약과 모의시험 주소를 첫 댓글이 아니라 본문에 둔다',
  빠진판: { 'lab-telegram': '2026-12-03 발행 중단' },
}, null, 2)}\n`);
console.log('게시 묶음 씀 ·', path.resolve(준비길));
