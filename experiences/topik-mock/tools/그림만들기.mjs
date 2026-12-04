// 그림 보기 만들기 — 그림 고르기 문항의 보기 넷을 코드로 그린 평면 벡터 SVG로 만들고, 묶음의 media.choicePictures[].file을 채운다.
//   node experiences/topik-mock/tools/그림만들기.mjs [--검사]
//     --검사: 파일을 쓰지 않고, 그림 파일과 묶음의 글 · file 칸이 서로 맞는지만 본다(빌드도 같은 검사를 한다).
// 원칙(작성덧장 3절): 사람을 그리지 않는다. 그림 속 글자가 없다. 넷은 한두 가지 속성(놓인 자리 · 수)만 다르다.
// 디자인 원칙: 고리 · 구멍 · 빽빽한 점 무늬를 쓰지 않는다(컵은 손잡이 없는 컵, 가방 끈은 낮은 아치 하나).
// 장면 명세(scene)와 대체 글(alt)은 묶음에 있고, 여기 그림 함수는 그 글을 그대로 옮긴다. 그림과 글이 맞는지 눈으로 본 때의 지문을 FIGURES의 seen에 적어 두므로,
// 어느 한쪽이 바뀌면 검사와 빌드가 멈춘다. 그림과 글을 다시 맞춰 보고(다르면 고치고) 검사가 알려 주는 지문으로 바꾼다.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { hashOf } from './지문.mjs';
import { jsonText, replaceFiles, withPartsLock } from './잠금.mjs';
import { PARTS_DIR, readParts } from './합치기.mjs';

const MOCK = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const W = 480, H = 320;

const C = {
  wall: '#EFE8DC', floor: '#DCCFBC', base: '#CDBFAA', line: '#7A746B',
  wood: '#B98A5E', woodDark: '#94693F', woodLight: '#C99A6B',
  cup: '#FFFFFF', bag: '#8B5A36', bagDark: '#6E4426',
  orange: '#E8862A', orangeDark: '#C86E1C', leaf: '#5E8C3A', banana: '#EAC54A', bananaDark: '#7A5A2A',
  frame: '#F7F3EC', glass: '#CFE3EA', vase: '#4F7CB8', vaseDark: '#3D6399', flower: '#F2C744', flowerDark: '#D9A92C',
  stem: '#5E8C3A', curtain: '#B9DC8C', curtainDark: '#9CC46C', knob: '#E3C9A6',
};

const svg = body => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">\n${body.join('\n')}\n</svg>\n`;
const rect = (x, y, w, h, fill, extra = '') => `  <rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${fill}"${extra}/>`;

// ── 방 한쪽: 책상 · 의자 · 컵 · 가방(TOPIK I 듣기 15) ──
function room() {
  return [rect(0, 0, W, 232, C.wall), rect(0, 232, W, H - 232, C.floor), rect(0, 228, W, 6, C.base)];
}
function desk() {
  return [
    rect(50, 132, 230, 14, C.wood, ' rx="3"'),
    rect(58, 146, 214, 14, C.woodDark),
    rect(62, 160, 14, 102, C.woodDark), rect(254, 160, 14, 102, C.woodDark),
  ];
}
function chair() {
  return [
    rect(309, 100, 82, 50, C.woodLight, ' rx="5"'),
    rect(309, 100, 12, 98, C.wood), rect(379, 100, 12, 98, C.wood),
    rect(301, 186, 98, 12, C.wood, ' rx="3"'),
    rect(309, 198, 12, 64, C.woodDark), rect(379, 198, 12, 64, C.woodDark),
  ];
}
// 손잡이 없는 흰 컵(아래가 조금 좁다).
const cup = (x, bottom) => `  <path d="M${x} ${bottom - 30} L${x + 26} ${bottom - 30} L${x + 23} ${bottom} L${x + 3} ${bottom} Z" fill="${C.cup}" stroke="${C.line}" stroke-width="2" stroke-linejoin="round"/>`;
// 갈색 가방: 몸통 · 덮개 · 낮은 아치 끈 하나.
function bag(x, bottom, w = 56, h = 44) {
  const top = bottom - h;
  return [
    `  <path d="M${x + 15} ${top + 2} Q${x + w / 2} ${top - 20} ${x + w - 15} ${top + 2}" fill="none" stroke="${C.bagDark}" stroke-width="5" stroke-linecap="round"/>`,
    rect(x, top, w, h, C.bag, ' rx="7"'),
    `  <path d="M${x} ${top + 7} Q${x} ${top} ${x + 7} ${top} L${x + w - 7} ${top} Q${x + w} ${top} ${x + w} ${top + 7} L${x + w} ${top + 18} L${x} ${top + 18} Z" fill="${C.bagDark}"/>`,
    rect(x + w / 2 - 5, top + 14, 10, 8, '#D9B48A', ' rx="2"'),
  ];
}
const BAG_AT = {
  underDesk: () => bag(137, 262),
  onChair: () => bag(322, 186),
  onDesk: () => bag(118, 132),
  underChair: () => bag(322, 262, 52, 42),
};
const roomScene = where => svg([...room(), ...desk(), ...chair(), cup(66, 132), ...BAG_AT[where]()]);

// ── 가게 탁자: 오렌지 · 바나나(TOPIK I 듣기 16) ──
function shopTable() {
  return [
    rect(0, 0, W, H, C.wall),
    rect(24, 190, 432, 16, C.wood, ' rx="3"'),
    rect(32, 206, 416, 12, C.woodDark),
    rect(44, 218, 16, 102, C.woodDark), rect(420, 218, 16, 102, C.woodDark),
  ];
}
function orange(cx) {
  const cy = 190 - 22;
  return [
    `  <circle cx="${cx}" cy="${cy}" r="22" fill="${C.orange}"/>`,
    `  <path d="M${cx - 14} ${cy + 10} Q${cx} ${cy + 20} ${cx + 14} ${cy + 10}" fill="none" stroke="${C.orangeDark}" stroke-width="2.5" stroke-linecap="round" opacity=".55"/>`,
    `  <path d="M${cx} ${cy - 21} q7 -9 15 -6 q-5 8 -15 6 Z" fill="${C.leaf}"/>`,
  ];
}
function banana(x) {
  return [
    `  <path d="M${x} 168 Q${x + 31} 207 ${x + 62} 166 Q${x + 31} 180 ${x} 168 Z" fill="${C.banana}" stroke="#C9A232" stroke-width="1.5" stroke-linejoin="round"/>`,
    `  <path d="M${x - 1} 168 l-7 -5" stroke="${C.bananaDark}" stroke-width="4" stroke-linecap="round"/>`,
    `  <path d="M${x + 62} 166 l3 2" stroke="${C.bananaDark}" stroke-width="4" stroke-linecap="round"/>`,
  ];
}
function fruitScene(oranges, bananas) {
  const body = shopTable();
  for (let i = 0; i < oranges; i += 1) body.push(...orange(78 + i * 52));
  for (let i = 0; i < bananas; i += 1) body.push(...banana(262 + i * 66));
  return svg(body);
}

// 네 칸 유리창(가로 · 세로 창살 하나씩).
function windowAt(x, y, w, h) {
  return [
    rect(x, y, w, h, C.frame, ` rx="3" stroke="${C.line}" stroke-width="2"`),
    rect(x + 9, y + 9, w - 18, h - 18, C.glass),
    rect(x + w / 2 - 3, y + 9, 6, h - 18, C.frame),
    rect(x + 9, y + h / 2 - 3, w - 18, 6, C.frame),
  ];
}

// ── 회의실 한쪽: 긴 탁자 · 창문 앞 낮은 선반 · 컵 · 꽃병(TOPIK II 듣기 1) ──
// 노란 꽃은 둥근 꽃잎 무늬 대신 튤립 머리로 그린다(가운데 점 · 고리를 피한다).
const tulip = (x, y) => `  <path d="M${x - 8} ${y - 15} L${x - 4} ${y - 9} L${x} ${y - 16} L${x + 4} ${y - 9} L${x + 8} ${y - 15} Q${x + 10} ${y - 2} ${x} ${y} Q${x - 10} ${y - 2} ${x - 8} ${y - 15} Z" fill="${C.flower}" stroke="${C.flowerDark}" stroke-width="1.5" stroke-linejoin="round"/>`;
function vase(cx, bottom) {
  const top = bottom - 46;
  const stems = [[-13, top - 20], [0, top - 32], [13, top - 20]];
  return [
    ...stems.map(([dx, y]) => `  <path d="M${cx} ${top + 6} Q${cx + dx * 0.3} ${(top + y) / 2} ${cx + dx} ${y}" fill="none" stroke="${C.stem}" stroke-width="3" stroke-linecap="round"/>`),
    ...stems.map(([dx, y]) => tulip(cx + dx, y)),
    `  <path d="M${cx - 8} ${top} L${cx + 8} ${top} L${cx + 9} ${top + 10} Q${cx + 20} ${top + 18} ${cx + 18} ${top + 32} Q${cx + 16} ${bottom} ${cx + 10} ${bottom} L${cx - 10} ${bottom} Q${cx - 16} ${bottom} ${cx - 18} ${top + 32} Q${cx - 20} ${top + 18} ${cx - 9} ${top + 10} Z" fill="${C.vase}" stroke="${C.vaseDark}" stroke-width="2" stroke-linejoin="round"/>`,
  ];
}
function meetingRoom() {
  return [
    rect(0, 0, W, 200, C.wall), rect(0, 200, W, H - 200, C.floor), rect(0, 197, W, 6, C.base),
    ...windowAt(318, 30, 128, 104),
    rect(316, 148, 132, 12, C.wood, ' rx="3"'), rect(322, 160, 120, 44, C.woodDark), rect(328, 178, 108, 4, C.wood),
  ];
}
function longTable() {
  return [
    rect(112, 248, 12, 44, C.wood), rect(356, 248, 12, 44, C.wood),
    `  <path d="M100 192 L380 192 L418 236 L62 236 Z" fill="${C.woodLight}" stroke="${C.woodDark}" stroke-width="2" stroke-linejoin="round"/>`,
    rect(62, 236, 356, 12, C.woodDark),
    rect(72, 248, 14, 66, C.woodDark), rect(394, 248, 14, 66, C.woodDark),
  ];
}
// 컵은 탁자 앞쪽 가장자리를 따라 같은 간격으로 한 줄.
const cupRow = n => Array.from({ length: n }, (_, i) => cup(240 + (i - (n - 1) / 2) * 80 - 13, 234));
const meetingScene = (cups, vaseAt) => svg([...meetingRoom(), ...longTable(), ...(vaseAt === 'table' ? vase(240, 204) : vase(382, 148)), ...cupRow(cups)]);

// ── 작은 방: 왼쪽 창문 · 오른쪽 닫힌 문 · 책상과 의자 · 커튼(TOPIK II 듣기 2) ──
function smallRoom(curtains) {
  const body = [rect(0, 0, W, 226, C.wall), rect(0, 226, W, H - 226, C.floor), rect(0, 223, W, 6, C.base), ...windowAt(52, 40, 124, 100)];
  if (curtains) body.push(
    rect(36, 30, 156, 6, C.woodDark, ' rx="3"'),
    rect(38, 34, 32, 118, C.curtain, ' rx="4"'), rect(158, 34, 32, 118, C.curtain, ' rx="4"'),
    rect(48, 42, 3, 104, C.curtainDark), rect(58, 42, 3, 104, C.curtainDark),
    rect(168, 42, 3, 104, C.curtainDark), rect(178, 42, 3, 104, C.curtainDark),
  );
  body.push(
    rect(356, 58, 92, 170, C.wood, ' rx="3"'),
    rect(368, 72, 68, 62, C.woodDark, ' rx="3"'), rect(368, 148, 68, 64, C.woodDark, ' rx="3"'),
    rect(364, 138, 20, 7, C.knob, ' rx="3"'),
  );
  return body;
}
// 책상 하나와 그 앞에 밀어 넣은 의자 하나(뒤에서 본 등받이).
function deskAndChair(gx) {
  return [
    rect(gx, 166, 132, 12, C.wood, ' rx="3"'), rect(gx + 6, 178, 120, 10, C.woodDark),
    rect(gx + 8, 188, 12, 76, C.woodDark), rect(gx + 112, 188, 12, 76, C.woodDark),
    rect(gx + 40, 172, 52, 40, C.woodLight, ' rx="5"'),
    rect(gx + 40, 172, 9, 74, C.wood), rect(gx + 83, 172, 9, 74, C.wood),
    rect(gx + 34, 236, 64, 10, C.wood, ' rx="3"'),
    rect(gx + 40, 246, 9, 30, C.woodDark), rect(gx + 83, 246, 9, 30, C.woodDark),
  ];
}
const studyScene = (deskAt, curtains) => svg([...smallRoom(curtains), ...deskAndChair(deskAt === 'window' ? 48 : 212)]);

// 문항 · 보기 넷의 그림. 순서는 choicePictures 순서와 같다. seen은 그림 넷과 그 장면 명세 · 대체 글(세 언어)이 맞는지 눈으로 본 때의 지문이다.
const FIGURES = [
  { id: 'ti-m01-l15', seen: '184a905960cc31f8', pictures: [roomScene('underDesk'), roomScene('onChair'), roomScene('onDesk'), roomScene('underChair')] },
  { id: 'ti-m01-l16', seen: '4d5b4acc4441b322', pictures: [fruitScene(2, 3), fruitScene(3, 2), fruitScene(3, 0), fruitScene(2, 2)] },
  { id: 'tii-m01-l01', seen: 'b55cdc44a1d550ca', pictures: [meetingScene(4, 'table'), meetingScene(3, 'table'), meetingScene(4, 'shelf'), meetingScene(3, 'shelf')] },
  { id: 'tii-m01-l02', seen: '07b77dfd0916d394', pictures: [studyScene('door', false), studyScene('window', false), studyScene('window', true), studyScene('door', true)] },
];
const fileOf = (id, k) => `img/${id}-${k + 1}.svg`;
const picturesOf = (items, { id, pictures }) => { const pics = items.find(item => item?.id === id)?.media?.choicePictures; return pics?.length === pictures.length ? pics : null; };

/** 그림 · 장면 명세 · 대체 글 · file 칸이 서로 맞는지 본다. */
export const pictureProblems = (items, { root = MOCK, figures = FIGURES } = {}) => figures.flatMap(figure => {
  const { id, seen, pictures } = figure, pics = picturesOf(items, figure), found = [];
  if (!pics) return [`${id}: choicePictures가 ${pictures.length}개가 아니다`];
  const now = hashOf([pictures, pics.map(({ scene, alt }) => [scene, alt])]);
  if (now !== seen) found.push(`${id}: 그림이나 글(장면 명세 · 대체 글)이 서로 맞춰 본 뒤에 바뀌었다. 다시 맞춰 보고 맞으면 tools/그림만들기.mjs의 seen을 ${now}로 바꾼다`);
  pictures.forEach((svg, k) => {
    const file = path.join(root, fileOf(id, k));
    if (pics[k].file !== fileOf(id, k) || !fs.existsSync(file)) found.push(`${id} ${k + 1}: file 칸이나 그림이 없다`);
    else if (fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n') !== svg) found.push(`${id} ${k + 1}: 그림 파일이 지금 그리는 그림과 다르다(다시 만든다)`);
  });
  return found;
});

/** 그림 파일을 쓴다. 문항 묶음은 잠금 안에서 최신 파일을 다시 읽어 file 칸만 채운다. */
export function draw({ dir = PARTS_DIR, root = MOCK, figures = FIGURES } = {}) {
  withPartsLock(dir, () => {
    const out = figures.flatMap(({ id, pictures }) => pictures.map((svg, k) => [path.join(root, fileOf(id, k)), svg]));
    for (const { name, data } of readParts(dir)) {
      const empty = figures.flatMap(figure => (picturesOf(data.items, figure) || []).map((pic, k) => [pic, fileOf(figure.id, k)])).filter(([pic, file]) => pic.file !== file);
      for (const [pic, file] of empty) pic.file = file;
      if (empty.length) out.push([path.join(dir, name), jsonText(data)]);
    }
    replaceFiles(out);
  });
}

function main(argv) {
  const drawn = !argv.includes('--검사');
  if (drawn) draw();
  const problems = pictureProblems(readParts().flatMap(({ data }) => data.items));
  for (const problem of problems) console.log(problem);
  console.log(`${drawn ? `그림 ${FIGURES.reduce((n, f) => n + f.pictures.length, 0)}장을 썼다 · ` : ''}그림 검사 문제 ${problems.length}`);
  return problems.length ? 1 : 0;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) process.exitCode = main(process.argv.slice(2));
