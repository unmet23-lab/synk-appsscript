// 우산을 또 주는 이유. 게시용 글과 검문 원고만 작성한다. 준비 상태와 등록은 바꾸지 않는다.
const fs = require('fs'); const path = require('path');
const [고른, 슬롯, 검문만] = process.argv.slice(2);
const E = 'docs/마케팅/LAB_우산을또주는이유_mn_20261224';
const g = JSON.parse(fs.readFileSync(고른, 'utf8'));
const 필 = ['첫줄', '낱말', '풀이', '물음', '댓글물음', '유튜브제목'];
for (const k of 필) if (!g[k]?.mn || !g[k]?.ko) throw new Error(`고른글에 ${k}가 없다`);
const mn = (k) => g[k].mn.trim();
const 우리 = 'Бид бол монгол сурагч, оюутнуудад солонгос хэл заадаг SYNK LAB баг юм.';
const 열림 = '📣 SYNK 2027 оны 2-р сард албан ёсоор нээгдэнэ.';
const 표시 = '#солонгосхэл #한국어 #learnkorean #mongolia';
const 몸 = `${mn('첫줄')}\n\n${mn('낱말')}\n\n${mn('풀이')}\n\n${mn('물음')}\n\n${우리}`;
const 예약 = (a) => `synk.im/reserve/?from=lab-${a}`;
const 시험 = (a) => `synk.im/korean/topik-mock/?from=lab-${a}`;
const 캡션 = {
  instagram: `${몸}\n${열림} Урьдчилан бүртгүүлэх: ${예약('instagram')}\n${표시}\nСэтгэгдлээр ТЕСТ гэж бичвэл TOPIK-ийн үнэгүй жишиг шалгалтын холбоосыг зурвасаар илгээнэ.\n`,
  // 페이스북은 예약 주소와 모의시험 주소를 본문에 둔다.
  facebook: `${몸}\n${열림} Урьдчилан бүртгүүлэх: ${예약('facebook')}\n${표시}\n📝 TOPIK үнэгүй жишиг шалгалт: ${시험('facebook')}\n`,
  tiktok: `${mn('첫줄')}\n\n${mn('낱말')}\n\n${mn('풀이')}\n\n${mn('물음')}\n📣 SYNK 2027 оны 2-р сард нээгдэнэ: ${예약('tiktok')}\n${표시}\n`,
};
const 첫댓글 = (a) => (a === 'facebook') ? `${mn('댓글물음')}\n` : `${mn('댓글물음')}\n📣 Урьдчилан бүртгүүлэх: ${예약(a)}\n📝 TOPIK үнэгүй жишиг шалгалт: ${시험(a)}\n`;
const 유튜브 = `${몸}\n${열림} Урьдчилан бүртгүүлэх: ${예약('youtube')}\n${표시}`;
const 고정 = `${mn('댓글물음')}\n📝 TOPIK үнэгүй жишиг шалгалт: ${시험('youtube')}`;
const 화면뜻 = [['이거 쓰세요.', 'Үүнийг бариарай.'], ['왜요?', 'Яагаад вэ?'], ['우산에 구멍이 났어요.', 'Шүхэр цоорчихсон байна.']];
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
fs.writeFileSync(`${YT}/원고.json`, `${JSON.stringify({ id: '02-youtube-mn', brand: 'LAB', platform: 'youtube', account: '@synkkorean', format: 'shorts', language: 'mn', audioLanguage: 'mn', title: mn('유튜브제목'), caption: 유튜브, pinnedComment: 고정, madeForKids: false, alteredContent: false, version: 'm137-mn-yt-v1' }, null, 2)}\n`);
