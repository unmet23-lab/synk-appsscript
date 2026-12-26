'use strict';
/* 견줌 — 새 시안을 유호님이 고르신 판 둘과 돌려보내신 판 하나 사이에 세워 둘씩 견준다(2026-12-24).
 *
 * 점수와 기각을 내지 않는다. 장마다 점수를 매기던 눈은 화면 874장 가운데 11장만 「그대로 냄」이라 했고 유호님이 고르신 여덟 묶음을
 * 모두 기각했다. 점수는 물을 때마다 흔들렸지만 둘씩 견준 답은 다시 물어도 같았다.
 *
 * 같은 그림을 차례를 뒤집어 두 번 묻고, 두 번 모두 이긴 것만 이긴 것으로 친다. 어느 장이 본보기인지는 알리지 않는다.
 * 본보기는 저장소 밖 고르심그림/<갈래>/<묶음>/에 고름_<이름>.jpg와 보냄_<이름>.jpg로 둔다. 파일 이름이 곧 기록이라 색인을 따로 두지 않고,
 * 유호님이 고르실 때마다 tools/고르심장부.js가 담는다. */
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { 공용작업본 } = require('./공용작업본.js');
const { 마지막JSON } = require('./그록호출.js');
const 그림눈 = require('./그림눈.js');

const 갈래들 = {
  화면: '앱이나 웹의 화면',
  발표물: '소개서나 발표물의 쪽',
  표지: '채널 배너나 영상 표지',
  컷: '영상 속 한 장면',
  편: '영상 한 편에서 고르게 뽑은 장면을 차례대로 붙인 띠',
};
const 적중파일 = path.join(__dirname, '견줌적중.json');
// 두 번 모두 고르신 쪽을 짚은 비율이다. 찍으면 넷에 하나가 맞는다
const 믿을쌍 = 8;
const 믿을비율 = 0.65;
const 한대화 = 6;

const 본보기뿌리 = () => process.env.SYNK_고르심그림
  || path.join(path.dirname(공용작업본(path.resolve(__dirname, '..', '..'))), 'SYNK-보관함', '고르심그림');
const 갈래확인 = (갈래) => { if (!Object.hasOwn(갈래들, 갈래)) throw new Error(`갈래는 ${Object.keys(갈래들).join(', ')} 가운데 하나다: ${갈래}`); return 갈래; };
const 이름만 = (파일) => path.parse(파일).name.normalize('NFC').replace(/^(고름|보냄)_/, '');

/** 한 갈래의 묶음들. 고르신 판과 돌려보내신 판이 다 있는 묶음만, 새로 고르신 차례로 */
function 묶음읽기(갈래, 뿌리 = 본보기뿌리()) {
  const 자리 = path.join(뿌리, 갈래확인(갈래));
  if (!fs.existsSync(자리)) return [];
  return fs.readdirSync(자리, { withFileTypes: true }).filter((d) => d.isDirectory()).map(({ name: 묶음 }) => {
    const 파일들 = fs.readdirSync(path.join(자리, 묶음)).filter((f) => /\.jpg$/i.test(f)).sort();
    const 모으기 = (머리) => 파일들.filter((f) => f.normalize('NFC').startsWith(머리)).map((f) => path.join(자리, 묶음, f));
    const 고름 = 모으기('고름_'), 보냄 = 모으기('보냄_');
    return { 묶음, 고름, 보냄, 제품: 제품of(묶음, 갈래), 때: 고름.length ? fs.statSync(고름[0]).mtimeMs : 0 };
  }).filter((m) => m.고름.length && m.보냄.length).sort((a, b) => b.때 - a.때);
}

/** 그림 한 장을 같은 꼴의 jpg로 다시 뜬다. 크기나 이름으로 어느 판인지 드러나지 않게 하고, 영상이면 여덟 장면을 띠로 붙인다 */
function 그림뜨기(파일, 밖) {
  fs.mkdirSync(path.dirname(밖), { recursive: true });
  let 그림 = 파일;
  if (/\.(mp4|webm|mov)$/i.test(파일)) {
    const { fps, 길이 } = 그림눈.영상정보(파일);
    const 장면들 = Array.from({ length: 8 }, (_, i) => Math.round(((i + 0.5) / 8) * 길이 * fps));
    그림 = 그림눈.띠만들기([...그림눈.프레임뽑기(파일, 장면들, `${밖}.칸`, { 폭: 480 }).values()], `${밖}.띠.jpg`);
  }
  그림눈.ffmpeg돌리기(['-i', 그림, '-vf', "scale='min(2000,iw)':'min(2000,ih)':force_original_aspect_ratio=decrease", '-frames:v', '1', '-q:v', '3', 밖]);
  for (const 임시 of [`${밖}.칸`, `${밖}.띠.jpg`]) fs.rmSync(임시, { recursive: true, force: true });
  return 밖;
}

/** 유호님이 고르신 판과 돌려보내신 판의 그림을 본보기로 담는다. 그림들: { 후보 이름: 경로 } */
function 담기({ 갈래, 묶음, 고름, 그림들, 때 = Date.now(), 뿌리 = 본보기뿌리() }) {
  const 자리 = path.join(뿌리, 갈래확인(갈래), 묶음.replace(/[\\/:*?"<>|]/g, '_'));
  return Object.entries(그림들).map(([이름, 파일]) => {
    const 밖 = path.join(자리, `${고름.includes(이름) ? '고름' : '보냄'}_${이름.replace(/[\\/:*?"<>|]/g, '_')}.jpg`);
    그림뜨기(파일, 밖);
    fs.utimesSync(밖, new Date(때), new Date(때));
    return 밖;
  });
}

const 차례말 = ['첫째', '둘째', '셋째', '넷째'];
/** 파일마다 부를 이름. 나란히 놓은 그림의 이름표와 글이 같은 판을 같은 이름으로 부른다. 모두 ㄴ 받침으로 끝나 뒤에 붙는 조사가 한 꼴이다 */
const 이름짓기 = (본, 새것) => new Map([
  ...본.고름.map((f, i) => [f, 본.고름.length > 1 ? `고르신 ${차례말[i]} 판` : '고르신 판']),
  ...본.보냄.map((f) => [f, '돌려보내신 판']),
  ...새것.map((f, i) => [f, 새것.length > 1 ? `${차례말[i]} 시안` : '시안']),
]);
const 받침뒤 = { 는: '은', 가: '이', 를: '을', 와: '과', 로: '으로' };
/** 눈은 판을 번호로 부르는데 앞뒤 회차의 번호가 서로 다르다. 번호를 이름으로 바꿔 적는다. 0:06 같은 시각이나 2026의 02는 번호가 아니다 */
const 이름으로 = (글, 이름of) => String(글 || '').trim().replace(/(?:화면 ?)?(?<![\d:.])(0[1-6])(?!\d|[:.]\d)([는가를와로]?)/g,
  (통째, 번호, 조사) => (이름of(번호) ? 이름of(번호) + (받침뒤[조사] || 조사) : 통째));

/** 본보기 셋과 시안을 한 줄로 세운 그림. 눈을 믿기 어려운 동안에는 만드는 쪽이 이 한 장을 직접 본다 */
function 나란히(이름들, 밖) {
  const 폴더 = `${밖}.칸`;
  const 그림들 = [...이름들.keys()].map((f, i) => {
    const 칸 = 그림뜨기(f, path.join(폴더, `${i}.jpg`));
    그림눈.ffmpeg돌리기(['-i', 칸, '-vf', 'scale=-2:900,pad=iw:ih+72:0:72:color=black', '-frames:v', '1', '-q:v', '2', path.join(폴더, `${i}_.jpg`)]);
    return path.join(폴더, `${i}_.jpg`);
  });
  그림눈.띠만들기(그림들, 밖, { 열: 그림들.length, 이름들: [...이름들.values()], 실행: 그림눈.ffmpeg돌리기 });
  fs.rmSync(폴더, { recursive: true, force: true });
  return 밖;
}

const 세로인가 = (파일) => { const { 너비, 높이 } = 그림눈.영상정보(파일); return 높이 > 너비; };

/** 본보기 셋. 고르신 판은 서로 다른 묶음에서 하나씩 둘, 돌려보내신 판은 첫 묶음에서 하나. 같은 제품의 묶음을, 그다음 가로와 세로가 같은 묶음을 먼저 쓴다 */
function 본보기고르기(묶음들, 세로, 이름들 = [], 제품 = null) {
  const 모름 = 이름들.find((n) => !묶음들.some((m) => m.묶음 === n));
  if (모름) throw new Error(`본보기 묶음이 없다: ${모름}. 있는 묶음은 ${묶음들.map((m) => m.묶음).join(', ') || '없음'}`);
  const 모양 = 묶음들.filter((m) => 세로인가(m.고름[0]) === 세로);
  const 차례 = [...모양, ...묶음들.filter((m) => !모양.includes(m))], 같은제품 = (m) => Boolean(제품) && m.제품 === 제품;
  const 쓸 = 이름들.length ? 이름들.map((n) => 묶음들.find((m) => m.묶음 === n)) : [...차례.filter(같은제품), ...차례.filter((m) => !같은제품(m))];
  if (!쓸.length) return null;
  const 고름 = [쓸[0].고름[0], 쓸[1]?.고름[0] || 쓸[0].고름[1]].filter(Boolean);
  return { 고름, 보냄: [쓸[0].보냄[0]] };
}

// 파일 내용으로 섞어 어느 장이 새 시안인지 차례로 드러나지 않게 한다
const 섞기 = (장들) => {
  const 지문 = new Map(장들.map((f) => [f, crypto.createHash('sha1').update(fs.readFileSync(f)).digest('hex')]));
  return [...장들].sort((a, b) => 지문.get(a).localeCompare(지문.get(b)));
};
const 짝들 = (장들) => 장들.flatMap((a, i) => 장들.slice(i + 1).map((b) => [a, b]));

const 화면취향 = [
  '- 첫눈에 큰 장면 하나가 붙드는 쪽을 고른다. 사진과 작품이 주인공이고 글자는 크기와 굵기의 차이로만 말한다.',
  '- 이름난 디자인상을 받은 작업처럼 보이는 쪽을 고른다. 어디서 본 틀, AI가 만든 티, 작은 칸과 글이 빽빽한 쪽, 네온과 금테, 알약 단추를 늘어놓은 쪽은 돌려보낸다.',
];
// 제품마다 고르신 까닭이 다르다. 두 줄씩은 docs/디자인/제품별_원문.md의 「좋아하신 것」과 「돌려보내신 것」에서 원칙만 옮긴 것이다.
// 고르신 판에 무엇이 놓였는지(물건, 색, 구도)는 적지 않는다. 적으면 눈이 답을 알아채 맞힌 비율이 거짓으로 오른다
const 제품취향 = {
  home: ['- 첫눈에 무엇을 만드는 회사인지 장면으로 와닿는 쪽을 고른다. 설명하는 글이 많거나 작은 조각이 여럿 흩어진 쪽은 돌려보낸다.',
    '- 작품이 크게 살아 있되 하나가 시선을 혼자 다 가져가지 않는 쪽을 고른다.'],
  pulse: ['- 광고를 맡길 사람이 무엇을 고르면 되는지 한눈에 알고, 일이 빨라질 것 같은 쪽을 고른다.',
    '- 사진과 영상이 너무 커서 눈이 아프거나 어디서 본 틀로 보이는 쪽은 돌려보낸다.'],
  solio: ['- 할 일이 한눈에 압축돼 깔끔한 쪽을 고른다. 단추와 칸이 쌓여 어지러운 쪽은 돌려보낸다.',
    '- 물건은 부드러운 쪽이 맞다. 번쩍이는 금속처럼 대놓고 3D인 쪽은 촌스럽다.'],
  workspace: ['- 매일 일하는 사람이 쓰는, 묵직하고 제대로 된 프로그램처럼 보이는 쪽을 고른다.',
    '- 종이처럼 가볍거나 색이 다 빠져 무엇이 급한지 안 보이는 쪽은 돌려보낸다.'],
  world: ['- 장면이 살아 있어 당장 해 보고 싶고 글자가 깔끔한 쪽을 고른다.',
    '- 상자를 겹치고 모든 글자가 두꺼운 양산형 게임 같은 쪽, 글이 사람을 가리는 쪽, 대충 만든 웹처럼 납작한 쪽은 돌려보낸다.'],
  path: ['- 그곳에 가 있는 나를 떠올리며 설레게 하고, 무엇을 할 수 있는지 친절한 쪽을 고른다.',
    '- 납작하거나 기능이 모자라 보이는 쪽, 지어낸 티가 나는 사진은 돌려보낸다.'],
  calm: ['- 만지고 싶은 재질 하나가 차분하고 고급스러운 쪽을 고른다. 촉감과 소리가 느껴져야 한다.',
    '- 장난감처럼 보이는 쪽, 생각 없이 기능만 구현한 듯한 쪽, AI가 만든 흔한 그림 같은 쪽은 돌려보낸다.'],
  print: ['- 쪽마다 한눈에 팍 들어오는 것이 하나 있고 이름난 회사의 소개서처럼 전문적인 쪽을 고른다.',
    '- 여백만 넓어 자리를 낭비하거나 촌스러운 쪽, AI가 만든 티가 군데군데 보이는 쪽은 돌려보낸다.'],
};
// 담아 둔 묶음이 어느 제품의 것인지. 새 묶음을 담으면 여기에 한 줄을 더한다. 없는 묶음은 공통 기준으로 견준다. 발표물은 늘 소개서 기준으로 묻고 재니 적지 않는다
const 묶음제품 = {
  PATH내길세겉_20261214: 'path', 'drama-entrance-1119': 'world', 'drama-today-v2-1118': 'world', 'synk-calm-말랑한숨-20261223': 'calm',
  'synkim-두줄기홈-첫화면-20261208': 'home', 홈임팩트_20261222: 'home',
};
const 제품of = (묶음, 갈래) => (갈래 === '발표물' ? 'print' : 묶음제품[묶음.normalize('NFC')] || null);
const 제품확인 = (제품) => { if (!Object.hasOwn(제품취향, 제품)) throw new Error(`모르는 제품이다: ${제품}. 있는 제품은 ${Object.keys(제품취향).join(', ')}`); return 제품; };
const 영상취향 = [
  '- 실제로 찍은 영화나 광고처럼 보이는 쪽을 고른다. 빛이 자연스럽고 결이 맑아야 한다. 뿌옇거나 CG 티가 나거나 억지로 꾸민 쪽은 돌려보낸다.',
  '- 사람은 눈빛과 표정에서 마음이 읽히는 쪽을, 글자와 로고는 절제되고 또렷한 쪽을 고른다.',
];

/** 묻는 글. 어느 장이 새 시안이고 본보기인지는 알리지 않는다 */
function 물음글({ 갈래, 제품 = null, 무엇 = '', 번호들, 쌍들, 읽힘 = false }) {
  return [
    `작은 회사의 대표가 ${갈래들[갈래확인(갈래)]} 둘을 나란히 놓고 하나를 고른다. 대표가 어느 쪽을 고를지 맞힌다.`,
    ...(무엇 ? [`무엇을 만든 것인가: ${무엇}`] : []),
    '대표는 이렇게 본다.',
    ...(갈래 === '컷' || 갈래 === '편' ? 영상취향 : 제품 ? 제품취향[제품확인(제품)] : 화면취향),
    `그림 ${번호들.length}장을 화면${번호들[0]}부터 차례로 붙였다. 아래 쌍마다 하나만 고른다. 비김은 없고 점수도 매기지 않는다.`,
    `쌍: ${쌍들.map((쌍) => 쌍.join('-')).join(', ')}`,
    '「모자람」에는 진 쪽이 이긴 쪽보다 무엇이 모자란지, 그림에 보이는 것으로 한국어 한 문장만 적는다.',
    ...(읽힘 ? ['「읽힘」에는 장마다, 처음 보는 사람이 이것을 무엇이고 무엇을 하라는 것으로 알아들을지 한국어 한 문장으로 적는다.'] : []),
    `JSON 하나로만 답한다: {"쌍":[{"쌍":"${쌍들[0].join('-')}","고름":"이긴 번호","모자람":"…"}]${읽힘 ? ',"읽힘":{"01":"…"}' : ''}}`,
  ].join('\n');
}

const 두자리 = (v) => (/\d+/.exec(String(v ?? ''))?.[0] || '').padStart(2, '0');

/**
 * 같은 그림을 차례를 뒤집어 두 번 묻는다. 두 번 모두 같은 쪽이 이겼을 때만 이긴 쪽이 있다.
 * 장들: 파일 배열, 쌍들: [파일, 파일] 배열, 이름들: Map(파일 → 답 속의 번호 자리에 적을 이름), 묻기: ({ 그림들, 글, 답파일 }) → { 결과, 답 }
 * → { 쌍: [{ a, b, 이긴, 모자람: [글] }], 읽힘: Map(파일 → 글), 막힘 }
 */
async function 두번묻기({ 장들, 쌍들, 이름들 = new Map(), 갈래, 제품 = null, 무엇, 읽힘 = false, 폴더, 묻기 }) {
  const 회차 = async (차례, 이름) => {
    const 번호 = new Map(차례.map((f, i) => [f, String(i + 1).padStart(2, '0')]));
    const 파일 = new Map(차례.map((f) => [번호.get(f), f]));
    const 그림들 = 차례.map((f) => 그림뜨기(f, path.join(폴더, 이름, `화면${번호.get(f)}.jpg`)));
    const 물을쌍 = 쌍들.map((쌍) => 쌍.map((f) => 번호.get(f)).sort()).sort((a, b) => a.join('-').localeCompare(b.join('-')));
    const 글 = 물음글({ 갈래, 제품, 무엇, 번호들: [...파일.keys()], 쌍들: 물을쌍, 읽힘 });
    const r = await 묻기({ 그림들, 글, 답파일: path.join(폴더, `답_${이름}.txt`) });
    if (r.결과 !== '받음') return { 막힘: r.첫줄 || r.꼴 || '답을 받지 못했다' };
    const 답 = 마지막JSON(r.답) || {};
    const 풀기 = (글) => 이름으로(글, (n) => 이름들.get(파일.get(n)));
    const 고름 = new Map((Array.isArray(답.쌍) ? 답.쌍 : []).map((x) => {
      const [a, b] = String(x?.쌍 || '').split('-').map((n) => 파일.get(두자리(n)));
      const 이긴 = 파일.get(두자리(x?.고름));
      return a && b && (이긴 === a || 이긴 === b) ? [[a, b].sort().join('\n'), { 이긴, 모자람: 풀기(x.모자람) }] : null;
    }).filter(Boolean));
    // 빠진 쌍을 「갈림」으로 세면 눈이 맞힌 비율과 순위가 거짓이 된다
    const 빠짐 = 쌍들.filter((쌍) => !고름.has([...쌍].sort().join('\n'))).length;
    if (빠짐) return { 막힘: 빠짐 === 쌍들.length ? '답에서 쌍을 읽지 못했다' : `쌍 ${쌍들.length}개 가운데 ${빠짐}개의 답이 빠졌다` };
    return { 고름, 읽힘: new Map(Object.entries(답.읽힘 || {}).map(([n, t]) => [파일.get(두자리(n)), 풀기(t)])) };
  };
  const [앞, 뒤] = await Promise.all([회차(장들, '앞'), 회차([...장들].reverse(), '뒤')]);
  if (앞.막힘 || 뒤.막힘) return { 쌍: [], 읽힘: new Map(), 막힘: 앞.막힘 || 뒤.막힘 };
  return {
    쌍: 쌍들.map(([a, b]) => {
      const 답들 = [앞, 뒤].map((r) => r.고름.get([a, b].sort().join('\n')));
      const 이긴 = 답들[0] && 답들[0].이긴 === 답들[1]?.이긴 ? 답들[0].이긴 : null;
      return { a, b, 이긴, 모자람: 답들.filter((x) => x && (!이긴 || x.이긴 === 이긴)).map((x) => ({ 진: x.이긴 === a ? b : a, 글: x.모자람 })).filter((x) => x.글) };
    }),
    읽힘: 앞.읽힘,
    막힘: null,
  };
}

/** 새 시안들을 본보기 셋과 한 대화에서 견준다. 시안이 여럿이면 시안끼리도 견줘 가장 위에 선 것부터 준다 */
async function 견주기({ 새것, 갈래, 제품 = null, 무엇 = '', 본보기 = [], 폴더, 묻기, 뿌리 }) {
  const 본 = 본보기고르기(묶음읽기(갈래, 뿌리), 세로인가(새것[0]), 본보기, 제품);
  if (!본) return { 갈래, 본보기: null, 시안: [], 막힘: `「${갈래}」 갈래에 담아 둔 본보기가 없다` };
  const 장들 = 섞기([...새것, ...본.고름, ...본.보냄]);
  if (장들.length > 한대화) throw new Error(`한 번에 시안 ${한대화 - 3}장까지 견준다`);
  const 이름들 = 이름짓기(본, 새것);
  const r = await 두번묻기({ 장들, 쌍들: 짝들(장들), 이름들, 갈래, 제품, 무엇, 읽힘: 갈래 === '화면' || 갈래 === '발표물', 폴더, 묻기 });
  const 이김 = (a, b) => r.쌍.some((x) => (x.a === a || x.b === a) && (x.a === b || x.b === b) && x.이긴 === a);
  const 시안 = r.막힘 ? [] : 새것.map((파일) => {
    const 글들 = 본.고름.map((g) => r.쌍.find((x) => [x.a, x.b].includes(파일) && [x.a, x.b].includes(g)))
      .sort((a, b) => Boolean(b.이긴) - Boolean(a.이긴)).map((x) => x.모자람.filter((m) => m.진 === 파일).map((m) => m.글));
    return {
      파일,
      이름: 이름들.get(파일),
      자리: 본.고름.every((g) => 이김(파일, g)) ? '위' : 본.보냄.some((b) => 이김(b, 파일)) ? '아래' : '사이',
      이긴수: 장들.filter((f) => f !== 파일 && 이김(파일, f)).length,
      // 고르신 판마다 한 줄씩 먼저 적어, 세 줄이 한 판 이야기로 차지 않게 한다
      모자람: [...new Set([0, 1].flatMap((회차) => 글들.map((g) => g[회차])).filter(Boolean))].slice(0, 3),
      읽힘: r.읽힘.get(파일) || '',
    };
  }).sort((a, b) => b.이긴수 - a.이긴수);
  const 본보기들 = [...본.고름, ...본.보냄].map((f) => ({ 이름: 이름들.get(f), 묶음: path.basename(path.dirname(f)), 판: 이름만(f) }));
  return { 갈래, 본보기: 본보기들, 이름들, 시안, 뒤집힘: 본.고름.some((g) => 본.보냄.some((b) => 이김(b, g))), 막힘: r.막힘 };
}

/** 이미 고르신 묶음에서 고르신 판과 돌려보내신 판을 같은 물음으로 견줘 맞힌 수를 잰다. 묶음을 쪼개지 않고 한 대화에 여섯 장까지 묻는다 */
async function 되돌려재기({ 갈래, 폴더, 묻기, 뿌리, 알림 = () => {} }) {
  const 대화들 = [];
  for (const m of 묶음읽기(갈래, 뿌리)) {
    const 장들 = [...m.고름, ...m.보냄].slice(0, 한대화);
    const { 제품 } = m;   // 한 대화에는 한 제품만 둔다. 기준이 제품마다 다르다
    const 자리 = 대화들.find((d) => d.제품 === 제품 && d.장들.length + 장들.length <= 한대화);
    const 쌍들 = 짝들(장들);
    if (자리) { 자리.장들.push(...장들); 자리.쌍들.push(...쌍들); } else 대화들.push({ 제품, 장들, 쌍들 });
  }
  const 줄 = [];
  let 막힌 = 0;
  for (const [i, d] of 대화들.entries()) {
    const r = await 두번묻기({ 장들: 섞기(d.장들), 쌍들: d.쌍들, 갈래, 제품: d.제품, 폴더: path.join(폴더, `${갈래}_${i + 1}`), 묻기 });
    if (r.막힘) { 막힌 += 1; 알림(`대화 ${i + 1} 막힘: ${r.막힘}`); continue; }
    for (const x of r.쌍) {
      const 고른 = [x.a, x.b].filter((f) => path.basename(f).normalize('NFC').startsWith('고름_'));
      if (고른.length !== 1) continue;   // 고르신 것끼리, 돌려보내신 것끼리는 답을 모른다
      줄.push({ 묶음: path.basename(path.dirname(고른[0])), 고름: 이름만(고른[0]), 보냄: 이름만(x.a === 고른[0] ? x.b : x.a), 결과: x.이긴 ? (x.이긴 === 고른[0] ? '맞힘' : '틀림') : '갈림' });
    }
    알림(`대화 ${i + 1}/${대화들.length}`);
  }
  const 세기 = (k) => 줄.filter((x) => x.결과 === k).length;
  return { 갈래, 부름: 대화들.length * 2, 막힌, 쌍: 줄.length, 맞힘: 세기('맞힘'), 갈림: 세기('갈림'), 틀림: 세기('틀림'), 줄 };
}

const 적중읽기 = (파일 = 적중파일) => { try { return JSON.parse(fs.readFileSync(파일, 'utf8')); } catch { return {}; } };

/** 그 갈래에서 더 잘 맞힌 눈. 아직 재지 않았거나 같으면 gpt */
function 나은눈(갈래, 적중 = 적중읽기()) {
  const 비율 = (눈) => { const r = 적중[눈]?.[갈래]; return r?.쌍 ? r.맞힘 / r.쌍 : 0; };
  return 비율('opus') > 비율('gpt') ? 'opus' : 'gpt';
}

/** 이 눈을 이 갈래에서 믿어도 되는지 한 문장. 믿어도 되면 맞힌 수만 말한다 */
function 믿음글(눈, 갈래, 적중 = 적중읽기()) {
  const r = 적중[눈]?.[갈래];
  const 잰값 = r ? `유호님이 고르신 ${r.쌍}쌍 가운데 ${r.맞힘}쌍을 두 번 다 맞혔다` : '아직 재지 않았다';
  if (r && r.쌍 >= 믿을쌍 && r.맞힘 / r.쌍 >= 믿을비율) return `「${갈래}」에서 이 눈은 ${잰값}.`;
  return `이 눈은 아직 믿을 만하지 않다. 「${갈래}」에서 ${잰값}. 아래 글은 참고만 하고 나란히 놓은 그림을 직접 본다.`;
}

const 자리글 = { 위: '고르신 판보다 위에 선다', 사이: '고르신 판과 돌려보내신 판 사이에 선다', 아래: '돌려보내신 판보다 아래에 선다' };

/** 견준 결과를 사람이 읽는 글로 */
function 안내글(r, 눈, 적중) {
  if (r.막힘) return `견주지 못했다. ${r.막힘}`;
  return [
    믿음글(눈, r.갈래, 적중),
    ...(r.뒤집힘 ? ['이번에는 이미 고르신 판까지 돌려보내신 판보다 낮게 보았다. 이 답은 버리고 직접 본다.'] : []),
    `본보기: ${r.본보기.map((b) => `${b.이름}은 ${b.묶음}의 ${b.판}`).join(', ')}`,
    ...r.시안.flatMap((s) => [
      `${s.이름}(${path.basename(s.파일)}): ${자리글[s.자리]}`,
      ...s.모자람.map((글, i) => `  ${i + 1}. ${글}`),
      ...(s.읽힘 ? [`  처음 보는 사람은 이렇게 읽었다: ${s.읽힘}`] : []),
    ]),
  ].join('\n');
}

/** 구독 Claude에게 그림을 읽혀 묻는다. 계정 돌려쓰기와 한도는 tools/오푸스워커.js가 맡는다 */
function 오푸스묻기({ 그림들, 글, 답파일 }) {
  const 폴더 = path.dirname(그림들[0]);
  const 지시문 = path.join(폴더, '물음.txt');
  fs.writeFileSync(지시문, `먼저 이 그림들을 Read로 차례대로 모두 연다. 다른 파일은 열지 않고 아무것도 고치지 않는다.\n${그림들.join('\n')}\n\n${글}\n`);
  return new Promise((resolve) => {
    let 답 = '', 오류 = '';
    const c = spawn(process.execPath, [path.join(__dirname, '..', '오푸스워커.js'), '--구독만', '--로컬', '--기억안함', '--작업폴더', 폴더, '--지시문', 지시문], { windowsHide: true, timeout: 15 * 60_000 });
    c.stdout.setEncoding('utf8').on('data', (d) => { 답 += d; });
    c.stderr.setEncoding('utf8').on('data', (d) => { 오류 = (오류 + d).slice(-2000); });
    c.on('error', (e) => resolve({ 결과: '막힘', 첫줄: e.message }));
    c.on('close', (코드) => {
      fs.writeFileSync(답파일, 답);
      resolve(코드 === 0 && 답.trim() ? { 결과: '받음', 답 } : { 결과: '막힘', 첫줄: 오류.trim().split(/\r?\n/).pop() || `종료 ${코드}` });
    });
  });
}

const 눈들 = {
  opus: 오푸스묻기,
  gpt: ({ 그림들, 글, 답파일 }) => 그림눈.GPT묻기({ 그림들, 글, 답파일, API크레딧허용: false }),
};

/**
 * node tools/미학맹검.js --견줌만 <시안 그림 또는 영상>… [--갈래 화면] [--제품 home|pulse|solio|workspace|world|path|calm|print] [--무엇 "<무엇을 만든 것인가>"] [--본보기 <묶음>[,<묶음>]] [--이름 <작업 이름>] [--눈 gpt|opus]
 *   --제품을 주면 그 제품에서 고르신 까닭 두 줄로 묻고 같은 제품의 본보기를 먼저 세운다. 발표물은 주지 않아도 print이고, 영상(컷, 편)은 늘 영상 기준으로 묻는다
 *   --편 <편 폴더>를 주면 기록이 그 편의 검수/견줌_<때>/에 남고, 마감 관문(tools/영상관문대조.js)이 천장 비교의 증거로 읽는다
 * node tools/미학맹검.js --견줌되돌려 [--갈래 화면] [--눈 gpt|opus]   이미 고르신 묶음으로 맞힌 비율을 재서 tools/lib/견줌적중.json에 적는다
 * 눈을 주지 않으면 견줄 때는 그 갈래에서 더 잘 맞힌 눈을 쓰고, 되돌려 잴 때는 둘 다 잰다.
 */
async function 명령(argv, 손 = {}) {
  const o = { 시안: [], 갈래: null, 제품: null, 무엇: '', 본보기: [], 이름: null, 편: null, 눈: null, 되돌려: false };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i], 값 = () => { if (argv[i + 1] == null || argv[i + 1].startsWith('--')) throw new Error(`${a} 뒤에 값이 없다`); i += 1; return argv[i]; };
    if (a === '--견줌만') continue;
    else if (a === '--견줌되돌려') o.되돌려 = true;
    else if (a === '--갈래') o.갈래 = 갈래확인(값());
    else if (a === '--제품') o.제품 = 제품확인(값());
    else if (a === '--무엇') o.무엇 = 값();
    else if (a === '--본보기') o.본보기 = 값().split(',').map((s) => s.trim()).filter(Boolean);
    else if (a === '--이름') o.이름 = 값().replace(/[\\/:*?"<>|]/g, '_');
    else if (a === '--편') o.편 = path.resolve(값());
    else if (a === '--눈') o.눈 = 값();
    else if (a.startsWith('--')) throw new Error(`모르는 인자: ${a}`);
    else o.시안.push(path.resolve(a));
  }
  if (o.눈 && !눈들[o.눈]) throw new Error(`--눈은 ${Object.keys(눈들).join(', ')} 가운데 하나다`);
  const 도장 = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 16).replace(/\D/g, '').replace(/^(\d{8})/, '$1-');
  const 작업 = o.편 ? path.join(o.편, '검수', `견줌_${도장}`)
    : path.join(손.작업뿌리 || path.join(공용작업본(path.resolve(__dirname, '..', '..')), '.tmp', '미학맹검'), o.이름 || `견줌-${도장}-${process.pid}`);
  const 말하기 = 손.말하기 || console.log;
  if (o.되돌려) {
    let 끝 = 0;
    for (const 눈 of o.눈 ? [o.눈] : Object.keys(눈들)) for (const 갈래 of o.갈래 ? [o.갈래] : Object.keys(갈래들)) {
      const 폴더 = path.join(작업, 눈);
      const { 줄, 막힌, ...셈 } = await 되돌려재기({ 갈래, 폴더, 묻기: 손.묻기 || 눈들[눈], 뿌리: 손.뿌리, 알림: (글) => 말하기(`  ${눈} ${갈래} ${글}`) });
      // 막힌 대화의 쌍을 빼고 적으면 어려운 묶음이 빠진 비율이 남는다
      if (막힌) { 말하기(`${눈} ${갈래}: 대화 ${막힌}개가 막혀 맞힌 수를 적지 않았다. 앞에 잰 값은 그대로다`); 끝 = 2; continue; }
      if (!셈.쌍) continue;
      const 적중 = 적중읽기(손.적중파일);
      적중[눈] = { ...적중[눈], [갈래]: { 쌍: 셈.쌍, 맞힘: 셈.맞힘, 갈림: 셈.갈림, 틀림: 셈.틀림, 부름: 셈.부름, 잰날: new Date().toISOString().slice(0, 10) } };
      fs.writeFileSync(손.적중파일 || 적중파일, `${JSON.stringify(적중, null, 2)}\n`);
      fs.writeFileSync(path.join(폴더, `되돌려_${갈래}.json`), `${JSON.stringify(줄, null, 2)}\n`);
      말하기(`${눈} ${갈래}: ${셈.쌍}쌍 가운데 맞힘 ${셈.맞힘}, 갈림 ${셈.갈림}, 틀림 ${셈.틀림}\n${믿음글(눈, 갈래, 적중)}`);
    }
    return 끝;
  }
  if (!o.시안.length) throw new Error('견줄 시안이 없다. node tools/미학맹검.js --견줌만 <시안.png> --갈래 화면');
  for (const f of o.시안) if (!fs.existsSync(f)) throw new Error(`시안 파일이 없다: ${f}`);
  const 갈래 = o.갈래 || (/\.(mp4|webm|mov)$/i.test(o.시안[0]) ? '편' : '화면');
  if (!o.제품 && 갈래 === '발표물') o.제품 = 'print';
  const 적중 = 적중읽기(손.적중파일), 눈 = o.눈 || 나은눈(갈래, 적중);
  // 답을 기다리는 사이 다시 렌더되면 지문이 달라져 마감 관문이 옛 기록을 받지 않는다
  const 해시 = new Map(o.시안.map((f) => [f, crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex')]));
  const r = await 견주기({ 새것: o.시안, 갈래, 제품: o.제품, 무엇: o.무엇, 본보기: o.본보기, 폴더: 작업, 묻기: 손.묻기 || 눈들[눈], 뿌리: 손.뿌리 });
  fs.mkdirSync(작업, { recursive: true });
  말하기(안내글(r, 눈, 적중));
  if (!r.막힘 && !o.제품 && 갈래 === '화면') 말하기(`제품을 주지 않아 공통 기준으로 견주었다. 제품이 있으면 --제품 ${Object.keys(제품취향).join('|')} 가운데 하나를 준다`);
  if (r.본보기) 말하기(`나란히 놓은 그림: ${나란히(r.이름들, path.join(작업, '나란히.jpg'))}`);
  if (r.막힘) return 2;
  // 고르심장부가 후보 차례로 읽으므로 시안은 준 차례대로 적는다
  const 시안 = o.시안.flatMap((f) => r.시안.filter((s) => s.파일 === f)).map((s) => ({ ...s, 파일: path.basename(s.파일), 해시: 해시.get(s.파일) }));
  fs.writeFileSync(path.join(작업, '견줌.json'), `${JSON.stringify({ 때: new Date().toISOString(), 눈, 갈래, 제품: o.제품, 본보기: r.본보기, 뒤집힘: r.뒤집힘, 시안 }, null, 2)}\n`);
  말하기(`자세한 기록: ${path.join(작업, '견줌.json')}`);
  return 0;
}

module.exports = { 명령, 갈래들, 제품취향, 묶음제품, 한대화, 적중파일, 본보기뿌리, 묶음읽기, 그림뜨기, 담기, 본보기고르기, 나란히, 물음글, 두번묻기, 견주기, 되돌려재기, 적중읽기, 나은눈, 믿음글, 안내글 };
