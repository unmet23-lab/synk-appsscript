// 무대 그림(설계 8-5, 13-7). SVG로 그린 「자리 그림」이라 나중에 사진 한 장으로 갈아 끼울 수 있게 한 층으로 둔다.
// 비는 가는 사선, 미세먼지는 옅은 안개 면, 조명 빛은 부드러운 빛 웅덩이. 고리, 구멍, 빽빽한 점은 쓰지 않는다.
// 카운터 안에는 사람을 세우지 않는다(바리스타가 플레이어로 읽히지 않게).
// style 속성은 쓰지 않는다(CSP). 색은 SVG 속성으로만 준다.
import { figureSvg, crowdLook } from './cafe-figures.mjs';

const SKY = {
  clear: ['#4c6c93', '#9fb8d2', '#d4e0ea'],
  rain: ['#212a36', '#3f4b59', '#566472'],
  cloudy: ['#424852', '#6d7580', '#8a919a'],
  dust: ['#6a5e45', '#9c8c68', '#b6a582'],
  warm: ['#5b92c2', '#c7d8d6', '#f0d4a0'],
  evening: ['#141829', '#352c44', '#59414f'],
};
const RIM = { clear: '#e8eef6', rain: '#b9c7d8', cloudy: '#cdd2d9', dust: '#e0cfa4', warm: '#f6dfb2', evening: '#d2aebb' };
const KO = 'Cafe SUIT, sans-serif';

function defs(p, sky) {
  const [a, b, c] = sky;
  return `<defs>
<linearGradient id="${p}wall" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#15151c"/><stop offset="1" stop-color="#0b0b0f"/></linearGradient>
<linearGradient id="${p}floor" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#1a1411"/><stop offset="1" stop-color="#070606"/></linearGradient>
<linearGradient id="${p}sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${a}"/><stop offset=".62" stop-color="${b}"/><stop offset="1" stop-color="${c}"/></linearGradient>
<linearGradient id="${p}spill" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${c}" stop-opacity=".16"/><stop offset="1" stop-color="${c}" stop-opacity="0"/></linearGradient>
<radialGradient id="${p}glow"><stop offset="0" stop-color="#ffd9a0" stop-opacity=".34"/><stop offset=".45" stop-color="#ffcf8a" stop-opacity=".12"/><stop offset="1" stop-color="#ffcf8a" stop-opacity="0"/></radialGradient>
<radialGradient id="${p}pool"><stop offset="0" stop-color="#ffc98a" stop-opacity=".2"/><stop offset=".6" stop-color="#ffc98a" stop-opacity=".06"/><stop offset="1" stop-color="#ffc98a" stop-opacity="0"/></radialGradient>
<radialGradient id="${p}sun" cx=".8" cy=".2" r=".7"><stop offset="0" stop-color="#fff6e2" stop-opacity=".42"/><stop offset="1" stop-color="#fff6e2" stop-opacity="0"/></radialGradient>
<radialGradient id="${p}vig" cx=".5" cy=".46" r=".75"><stop offset=".55" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".62"/></radialGradient>
<radialGradient id="${p}back" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="${c}" stop-opacity=".32"/><stop offset="1" stop-color="${c}" stop-opacity="0"/></radialGradient>
<linearGradient id="${p}wood" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#6b4a2e"/><stop offset="1" stop-color="#4a3220"/></linearGradient>
<linearGradient id="${p}brass" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ecd29a"/><stop offset=".55" stop-color="#c09a5a"/><stop offset="1" stop-color="#8e6c36"/></linearGradient>
<linearGradient id="${p}metal" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#2a2b31"/><stop offset=".5" stop-color="#4a4c55"/><stop offset="1" stop-color="#26272c"/></linearGradient>
<linearGradient id="${p}front" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#1f1813"/><stop offset="1" stop-color="#0c0907"/></linearGradient>
<linearGradient id="${p}top" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#3a2d23"/><stop offset=".25" stop-color="#2a2019"/><stop offset="1" stop-color="#110d0a"/></linearGradient>
<linearGradient id="${p}paper" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f8eedb"/><stop offset="1" stop-color="#e3cfa9"/></linearGradient>
<filter id="${p}rim" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="2.4"/></filter>
</defs>`;
}

/* ------------------------------------------------------------ 창 밖 */

// night: 문 닫은 뒤의 밤 창. 하늘은 밤빛(defs)이고, 낮 햇살과 밝은 먼지, 구름 빛은 덧그리지 않는다. 빗줄기는 남긴다.
function outside(p, weather, x, y, w, hgt, decor, unlocked, night = false) {
  const out = [];
  out.push(`<rect x="${x}" y="${y}" width="${w}" height="${hgt}" fill="url(#${p}sky)"/>`);
  if (!night && (weather === 'clear' || weather === 'warm')) out.push(`<rect x="${x}" y="${y}" width="${w}" height="${hgt}" fill="url(#${p}sun)"/>`);
  // 먼 캠퍼스 건물과 나무 줄
  const gy = y + hgt * 0.82;
  out.push(`<g fill="#0a0c11" opacity=".38">`
    + `<rect x="${x + w * 0.05}" y="${y + hgt * 0.46}" width="${w * 0.2}" height="${hgt * 0.4}"/>`
    + `<rect x="${x + w * 0.3}" y="${y + hgt * 0.56}" width="${w * 0.28}" height="${hgt * 0.3}"/>`
    + `<rect x="${x + w * 0.64}" y="${y + hgt * 0.4}" width="${w * 0.17}" height="${hgt * 0.46}"/>`
    + `<rect x="${x + w * 0.86}" y="${y + hgt * 0.52}" width="${w * 0.1}" height="${hgt * 0.34}"/>`
    + '</g>');
  out.push(`<path d="M${x},${gy} C${x + w * 0.12},${gy - 34} ${x + w * 0.22},${gy - 10} ${x + w * 0.34},${gy - 30} C${x + w * 0.46},${gy - 50} ${x + w * 0.58},${gy - 8} ${x + w * 0.7},${gy - 28} C${x + w * 0.82},${gy - 46} ${x + w * 0.92},${gy - 14} ${x + w},${gy - 26} L${x + w},${y + hgt} L${x},${y + hgt} Z" fill="#0b0e10" opacity=".55"/>`);
  out.push(`<rect x="${x}" y="${gy + 6}" width="${w}" height="${y + hgt - gy - 6}" fill="#0b0c0f" opacity=".72"/>`);
  if (unlocked?.terrace) out.push(terrace(x, gy, w, y + hgt - gy, decor?.terrace));
  if (weather === 'rain') out.push(rain(x, y, w, hgt));
  if (weather === 'dust' && !night) out.push(`<rect x="${x}" y="${y}" width="${w}" height="${hgt}" fill="#c4b088" opacity=".42"/>`);
  if (weather === 'cloudy' && !night) out.push(`<rect x="${x}" y="${y}" width="${w}" height="${hgt}" fill="#a5acb4" opacity=".12"/>`);
  return out.join('');
}

function terrace(x, gy, w, hgt, item) {
  const deckY = gy + 4;
  const out = [`<g class="decor" data-slot="terrace">`,
    `<rect x="${x}" y="${deckY}" width="${w}" height="${hgt}" fill="#4a372a"/>`,
    `<rect x="${x}" y="${deckY}" width="${w}" height="3" fill="#7a5e47" opacity=".7"/>`];
  const cols = [0.2, 0.5, 0.8];
  for (const c of cols) {
    const cx = x + w * c;
    // 접이 탁자는 늘 있다
    out.push(`<rect x="${cx - 26}" y="${deckY + hgt * 0.32}" width="52" height="5" fill="#1b1714"/><rect x="${cx - 3}" y="${deckY + hgt * 0.32}" width="6" height="${hgt * 0.5}" fill="#1b1714"/>`);
    if (item === 'terrace-parasol') out.push(`<rect x="${cx - 2}" y="${deckY - hgt * 1.05}" width="4" height="${hgt * 1.4}" fill="#1b1714"/><path d="M${cx - 58},${deckY - hgt * 0.92} Q${cx},${deckY - hgt * 1.5} ${cx + 58},${deckY - hgt * 0.92} Z" fill="#e7dcc7"/>`);
  }
  if (item === 'terrace-planter') {
    for (const c of [0.06, 0.35, 0.65, 0.94]) {
      const cx = x + w * c;
      out.push(`<rect x="${cx - 22}" y="${deckY + hgt * 0.35}" width="44" height="${hgt * 0.5}" rx="3" fill="#2b231c"/><ellipse cx="${cx}" cy="${deckY + hgt * 0.32}" rx="30" ry="${hgt * 0.32}" fill="#3f5c42"/>`);
    }
  }
  out.push('</g>');
  return out.join('');
}

function rain(x, y, w, hgt) {
  const lines = [];
  for (let i = 0; i < 40; i++) {
    const lx = x + ((i * 53) % Math.max(1, w + 40)) - 10;
    const ly = y + ((i * 97) % Math.max(1, hgt));
    lines.push(`<path d="M${lx},${ly} l-14,46"/>`);
  }
  const set = lines.join('');
  return `<g class="rain" stroke="#d3e2f4" stroke-opacity=".3" stroke-width="1.6" stroke-linecap="round"><g>${set}</g><g transform="translate(0 ${-hgt})">${set}</g></g>`;
}

/* ------------------------------------------------------------ 조명 */

// lift만큼 등을 줄을 짧게 매단다(간판 앞을 가리지 않게).
function lamp(p, x, style, dim = 1, lift = 0) {
  const out = [];
  if (style === 'light-paper') {
    out.push(`<path d="M${x},0 L${x},${184 - lift}" stroke="#1d1c22" stroke-width="2"/>`);
    out.push(`<circle cx="${x}" cy="224" r="${150 * dim}" fill="url(#${p}glow)"/>`);
    out.push(`<ellipse cx="${x}" cy="224" rx="34" ry="42" fill="#f2e0bd" opacity="${0.55 + 0.4 * dim}"/>`);
    out.push(`<g stroke="#cdb48a" stroke-opacity=".55" stroke-width="1.5" fill="none"><path d="M${x - 33},212 Q${x},206 ${x + 33},212"/><path d="M${x - 33},236 Q${x},242 ${x + 33},236"/></g>`);
  } else if (style === 'light-pendant') {
    out.push(`<path d="M${x},0 L${x},${262 - lift}" stroke="#1d1c22" stroke-width="2"/>`);
    out.push(`<circle cx="${x}" cy="300" r="${160 * dim}" fill="url(#${p}glow)"/>`);
    out.push(`<path d="M${x - 40},302 L${x - 14},262 L${x + 14},262 L${x + 40},302 Z" fill="#1e1d23"/>`);
    out.push(`<ellipse cx="${x}" cy="302" rx="38" ry="6" fill="#ffe2ad" opacity="${0.4 + 0.55 * dim}"/>`);
  } else {
    out.push(`<path d="M${x},0 L${x},${208 - lift}" stroke="#1d1c22" stroke-width="2"/>`);
    out.push(`<circle cx="${x}" cy="224" r="${120 * dim}" fill="url(#${p}glow)"/>`);
    out.push(`<rect x="${x - 6}" y="204" width="12" height="10" rx="2" fill="#26252b"/>`);
    out.push(`<ellipse cx="${x}" cy="226" rx="9" ry="12" fill="#ffe9c2" opacity="${0.4 + 0.6 * dim}"/>`);
  }
  if (!lift) return out.join('');
  const [cord, ...rest] = out;
  return `${cord}<g transform="translate(0 ${-lift})">${rest.join('')}</g>`;
}

/* ------------------------------------------------------------ 꾸미기 칸 */

function sign(p, item, cx, y) {
  if (item === 'sign-wood') {
    return `<g class="decor" data-slot="sign"><rect x="${cx - 118}" y="${y - 32}" width="236" height="62" rx="10" fill="url(#${p}wood)"/><rect x="${cx - 110}" y="${y - 28}" width="220" height="3" rx="1.5" fill="#8a6644" opacity=".7"/><text x="${cx}" y="${y + 11}" text-anchor="middle" font-family="${KO}" font-size="30" font-weight="800" fill="#f6e7c9" letter-spacing="2">캠퍼스 카페</text></g>`;
  }
  if (item === 'sign-brass') {
    return `<g class="decor" data-slot="sign"><ellipse cx="${cx}" cy="${y}" rx="170" ry="60" fill="url(#${p}glow)"/><text x="${cx}" y="${y + 14}" text-anchor="middle" font-family="${KO}" font-size="42" font-weight="800" fill="url(#${p}brass)" letter-spacing="5">캠퍼스 카페</text></g>`;
  }
  return `<g class="decor" data-slot="sign"><rect x="${cx - 100}" y="${y - 27}" width="200" height="54" rx="6" fill="#141819" stroke="#2f2c27" stroke-width="3"/><text x="${cx}" y="${y + 9}" text-anchor="middle" font-family="${KO}" font-size="26" font-weight="600" fill="#e9e7e0" opacity=".82" letter-spacing="1">캠퍼스 카페</text></g>`;
}

function wallPiece(item, x, y, w) {
  if (item === 'wall-cork') {
    const notes = [[12, 16, -4], [70, 12, 3], [124, 20, -2], [30, 74, 2], [96, 70, -3]];
    return `<g class="decor" data-slot="wall"><rect x="${x}" y="${y}" width="${w}" height="${w * 0.78}" rx="6" fill="#5e4631"/><rect x="${x}" y="${y}" width="${w}" height="${w * 0.78}" rx="6" fill="none" stroke="#3a2b1e" stroke-width="5"/>`
      + notes.map(([nx, ny, r]) => `<rect x="${x + nx * (w / 180)}" y="${y + ny * (w / 180)}" width="${44 * (w / 180)}" height="${38 * (w / 180)}" fill="#ede6d6" opacity=".82" transform="rotate(${r} ${x + nx * (w / 180) + 22} ${y + ny * (w / 180) + 19})"/>`).join('')
      + '</g>';
  }
  if (item === 'wall-shelf') {
    const colors = ['#5b4a6a', '#3f5a63', '#7a5a3a', '#4a4a52', '#6a3f3f', '#556b4a', '#7d6a4a', '#3d4560'];
    const books = (sy) => {
      let bx = x + 6;
      const out = [];
      let i = sy;
      while (bx < x + w - 18) {
        const bw = 12 + ((i * 7) % 9);
        const bh = 46 + ((i * 13) % 20);
        out.push(`<rect x="${bx}" y="${sy - bh}" width="${bw}" height="${bh}" rx="1.5" fill="${colors[i % colors.length]}"/>`);
        bx += bw + 2;
        i += 1;
      }
      return out.join('');
    };
    const s1 = y + 70;
    const s2 = y + 150;
    return `<g class="decor" data-slot="wall">${books(s1)}${books(s2)}<rect x="${x - 6}" y="${s1}" width="${w + 12}" height="8" fill="#3a2a1e"/><rect x="${x - 6}" y="${s2}" width="${w + 12}" height="8" fill="#3a2a1e"/></g>`;
  }
  return `<g class="decor" data-slot="wall"><rect x="${x}" y="${y}" width="${w}" height="${w * 0.9}" fill="#ffffff" opacity=".018"/></g>`;
}

function plant(item, x, floorY, sillX, sillY) {
  if (item === 'plant-rubber') {
    const leaves = [[-26, -120, -30], [24, -150, 28], [-14, -200, -18], [20, -232, 22], [-4, -268, -6]];
    return `<g class="decor" data-slot="plant"><path d="M${x - 28},${floorY} L${x - 22},${floorY - 62} L${x + 22},${floorY - 62} L${x + 28},${floorY} Z" fill="#2b231d"/><path d="M${x},${floorY - 60} L${x},${floorY - 260}" stroke="#2f3a2a" stroke-width="5"/>`
      + leaves.map(([lx, ly, r]) => `<ellipse cx="${x + lx}" cy="${floorY + ly}" rx="34" ry="16" fill="#2f4a33" transform="rotate(${r} ${x + lx} ${floorY + ly})"/>`).join('')
      + '</g>';
  }
  if (item === 'plant-olive') {
    // 잎을 점점이 흩뿌리지 않고 겹친 잎 덩이로 그린다. 가운데가 빈 고리나 빽빽한 점으로 보이지 않는다(DESIGN.md).
    const cy = floorY - 300;
    const mass = [[0, 18, 36, 31, '#46553d'], [-21, 2, 26, 27, '#4e5d45'], [23, 0, 27, 28, '#4e5d45'], [-9, -30, 27, 25, '#59684e'], [14, -34, 23, 22, '#637258']];
    const tips = [[-46, 8, -22], [-39, -22, 32], [-21, -53, 58], [10, -58, -78], [35, -39, -42], [50, -4, 16], [-30, 37, -38], [36, 36, 34]];
    const leaves = mass.map(([dx, dy, rx, ry, fill]) => `<ellipse cx="${x + dx}" cy="${cy + dy}" rx="${rx}" ry="${ry}" fill="${fill}"/>`).join('')
      + tips.map(([dx, dy, r]) => `<ellipse cx="${x + dx}" cy="${cy + dy}" rx="12" ry="3.6" fill="#59684e" transform="rotate(${r} ${x + dx} ${cy + dy})"/>`).join('');
    return `<g class="decor" data-slot="plant"><path d="M${x - 30},${floorY} L${x - 24},${floorY - 66} L${x + 24},${floorY - 66} L${x + 30},${floorY} Z" fill="#3a2d22"/><path d="M${x},${floorY - 64} C${x - 6},${floorY - 160} ${x + 8},${floorY - 220} ${x},${floorY - 296}" stroke="#4a3b2c" stroke-width="6" fill="none"/>${leaves}</g>`;
  }
  return `<g class="decor" data-slot="plant"><path d="M${sillX - 16},${sillY} L${sillX - 12},${sillY - 26} L${sillX + 12},${sillY - 26} L${sillX + 16},${sillY} Z" fill="#7a5038"/><ellipse cx="${sillX - 8}" cy="${sillY - 36}" rx="12" ry="7" fill="#3d5c40" transform="rotate(-30 ${sillX - 8} ${sillY - 36})"/><ellipse cx="${sillX + 9}" cy="${sillY - 40}" rx="12" ry="7" fill="#46684a" transform="rotate(25 ${sillX + 9} ${sillY - 40})"/></g>`;
}

function chair(item, sx, floorY, s, side) {
  const seatY = floorY - 52 * s;
  if (item === 'chair-sofa') {
    return `<rect x="${sx - 44 * s}" y="${seatY - 62 * s}" width="${88 * s}" height="${104 * s}" rx="${18 * s}" fill="#2c2734"/><rect x="${sx - 48 * s}" y="${seatY - 4 * s}" width="${96 * s}" height="${30 * s}" rx="${10 * s}" fill="#25212c"/>`;
  }
  if (item === 'chair-wood') {
    return `<rect x="${sx - 24 * s}" y="${seatY - 76 * s}" width="${48 * s}" height="${64 * s}" rx="${6 * s}" fill="#3b2a1e"/><rect x="${sx - 28 * s}" y="${seatY - 6 * s}" width="${56 * s}" height="${9 * s}" rx="${3 * s}" fill="#46321f"/><rect x="${sx - 24 * s}" y="${seatY}" width="${6 * s}" height="${52 * s}" fill="#2f2117"/><rect x="${sx + 18 * s}" y="${seatY}" width="${6 * s}" height="${52 * s}" fill="#2f2117"/>`;
  }
  return `<g fill="#34343c"><rect x="${sx - 22 * s}" y="${seatY - 70 * s}" width="${4 * s}" height="${70 * s}"/><rect x="${sx + 18 * s}" y="${seatY - 70 * s}" width="${4 * s}" height="${70 * s}"/><rect x="${sx - 22 * s}" y="${seatY - 70 * s}" width="${44 * s}" height="${14 * s}" rx="${3 * s}"/><rect x="${sx - 24 * s}" y="${seatY - 4 * s}" width="${48 * s}" height="${6 * s}" rx="${2 * s}"/></g><path d="M${sx - 20 * s},${seatY} L${sx + 18 * s},${floorY} M${sx + 20 * s},${seatY} L${sx - 18 * s},${floorY}" stroke="#34343c" stroke-width="${3.4 * s}"/>`;
}

/* ------------------------------------------------------------ 홀 */

const TABLES = [
  { x: 215, top: 612, s: 0.74 }, { x: 410, top: 612, s: 0.74 }, { x: 600, top: 612, s: 0.74 },
  { x: 300, top: 772, s: 1 }, { x: 620, top: 772, s: 1 }, { x: 940, top: 772, s: 1 },
];
const LAMPS = [380, 760, 1230];
const ALIGNS = new Set(['xMidYMid', 'xMinYMid', 'xMaxYMid']);

/**
 * @param {object} o
 * @param {string} o.weather
 * @param {object} o.decor  칸마다 단 물건 id
 * @param {object} o.unlocked
 * @param {number[]} [o.silhouettes] 앉은 자리 번호(0~11)
 * @param {string[]} [o.menu] 칠판에 적을 오늘의 메뉴(한국어)
 * @param {object} [o.bonus] 문가에 선 덤 단골의 figure
 * @param {string} [o.id] 그림 안 id 앞붙임(한 쪽에 그림이 여럿일 때 겹치지 않게)
 * @param {'xMidYMid'|'xMinYMid'|'xMaxYMid'} [o.align] 무대가 그림보다 좁을 때 어느 쪽에 맞춰 자를지
 */
export function hallSvg({ weather = 'clear', decor = {}, unlocked = {}, silhouettes = [], menu = [], bonus = null, id = 'h', closed = false, align = 'xMidYMid' } = {}) {
  const p = `${id}-`;
  const sky = SKY[closed ? 'evening' : weather] || SKY.clear;
  const fit = ALIGNS.has(align) ? align : 'xMidYMid';
  const out = [`<svg class="scene-svg" viewBox="0 0 1600 900" preserveAspectRatio="${fit} slice" role="img" aria-hidden="true" focusable="false">`, defs(p, sky)];
  out.push(`<rect width="1600" height="900" fill="url(#${p}wall)"/>`);
  out.push(`<rect y="520" width="1600" height="120" fill="#0e0d11"/><rect y="518" width="1600" height="3" fill="#1e1d24"/>`);
  out.push(`<rect y="640" width="1600" height="260" fill="url(#${p}floor)"/><g stroke="#ffffff" stroke-opacity=".035"><path d="M0,700 H1600"/><path d="M0,776 H1600"/><path d="M0,858 H1600"/></g>`);
  // 창
  out.push(`<clipPath id="${p}win"><rect x="124" y="134" width="492" height="424"/></clipPath>`);
  out.push(`<rect x="108" y="118" width="524" height="456" rx="4" fill="#050507"/>`);
  out.push(`<g clip-path="url(#${p}win)">${outside(p, weather, 124, 134, 492, 424, decor, unlocked, closed)}</g>`);
  out.push(`<rect x="366" y="134" width="10" height="424" fill="#050507"/><rect x="124" y="328" width="492" height="10" fill="#050507"/>`);
  out.push(`<rect x="98" y="566" width="544" height="14" rx="2" fill="#1d1b20"/><rect x="98" y="566" width="544" height="2" fill="#2e2c33"/>`);
  out.push(`<path d="M124,640 L616,640 L780,900 L30,900 Z" fill="url(#${p}spill)"/>`);
  // 문
  out.push(`<rect x="676" y="246" width="158" height="394" fill="#050507"/><rect x="690" y="260" width="130" height="370" fill="url(#${p}sky)" opacity="${closed ? 0.35 : 0.5}"/>`);
  if (weather === 'rain' && !closed) out.push(`<rect x="690" y="260" width="130" height="370" fill="#000" opacity=".18"/>`);
  out.push(`<rect x="690" y="436" width="130" height="8" fill="#050507"/><rect x="800" y="422" width="8" height="44" rx="3" fill="#2c2b31"/>`);
  out.push(sign(p, decor.sign, 755, 200));
  // 벽 칸
  out.push(wallPiece(decor.wall, 880, 226, 180));
  // 카운터 쪽 벽: 선반, 칠판(세 번째 전등을 피해 오른쪽에 둔다)
  out.push(`<rect x="1110" y="322" width="470" height="10" fill="#2a211b"/>`);
  for (let i = 0; i < 8; i++) out.push(`<rect x="${1130 + i * 54}" y="${290 - (i % 3) * 6}" width="26" height="${32 + (i % 3) * 6}" rx="5" fill="#1e1b21"/><rect x="${1128 + i * 54}" y="${286 - (i % 3) * 6}" width="30" height="6" rx="2" fill="#3a3540"/>`);
  out.push(`<rect x="1318" y="106" width="224" height="178" rx="6" fill="#3a2a1e"/><rect x="1328" y="116" width="204" height="158" rx="3" fill="#15191b"/>`);
  out.push(`<text class="board-ink" x="1430" y="148" text-anchor="middle" font-family="${KO}" font-size="18" font-weight="600" fill="#e9e7e0" opacity=".55">오늘의 메뉴</text>`);
  menu.slice(0, 2).forEach((m, i) => out.push(`<text class="board-ink" x="1430" y="${196 + i * 44}" text-anchor="middle" font-family="${KO}" font-size="28" font-weight="700" fill="#efede6" opacity=".88">${esc(m)}</text>`));
  if (!menu.length) out.push(`<path class="board-ink" d="M1370,196 H1490 M1380,240 H1480" stroke="#efede6" stroke-opacity=".2" stroke-width="3" stroke-linecap="round"/>`);
  // 조명
  LAMPS.forEach((x) => out.push(`<g class="decor" data-slot="light">${lamp(p, x, decor.light, closed ? 0.35 : 1, x === 760 ? 140 : 0)}</g>`));
  // 화분
  out.push(plant(decor.plant, 58, 640, 580, 566));
  // 빛 웅덩이
  LAMPS.forEach((x) => out.push(`<ellipse cx="${x}" cy="${x > 1100 ? 500 : 770}" rx="${x > 1100 ? 300 : 280}" ry="${x > 1100 ? 70 : 84}" fill="url(#${p}pool)" opacity="${closed ? 0.4 : 1}"/>`));
  // 카운터
  out.push(`<rect x="1400" y="372" width="132" height="98" rx="8" fill="url(#${p}metal)"/><rect x="1410" y="360" width="112" height="14" rx="3" fill="#33343b"/><rect x="1428" y="440" width="22" height="18" rx="3" fill="#15161a"/><rect x="1482" y="440" width="22" height="18" rx="3" fill="#15161a"/>`);
  out.push(`<rect x="1080" y="484" width="520" height="236" fill="url(#${p}front)"/><rect x="1068" y="468" width="532" height="18" rx="3" fill="#2f251e"/><rect x="1068" y="468" width="532" height="2" fill="#5a4636" opacity=".7"/>`);
  for (const cx of [1180, 1236]) out.push(cupSvg(cx, 468, 0.9));
  // 탁자, 의자, 손님
  const seated = new Set(silhouettes);
  TABLES.forEach((t, ti) => {
    const floorY = t.top + 110 * t.s;
    for (const side of [-1, 1]) {
      const seat = ti * 2 + (side > 0 ? 1 : 0);
      const sx = t.x + side * 92 * t.s;
      out.push(`<g class="decor" data-slot="chair">${chair(decor.chair, sx, floorY, t.s, side)}</g>`);
      if (seated.has(seat)) {
        const look = crowdLook(seat);
        const rim = ti < 3 ? (RIM[weather] || RIM.clear) : '#f0d2a6';
        out.push(`<g class="guest-seat" transform="translate(${sx} ${floorY - 50 * t.s}) scale(${0.27 * t.s})">${figureSvg(look, { rim, filter: `${p}rim`, rimWidth: 12 })}</g>`);
      }
    }
    out.push(`<rect x="${t.x - 80 * t.s}" y="${t.top}" width="${160 * t.s}" height="${11 * t.s}" rx="${4 * t.s}" fill="#2d231c"/><rect x="${t.x - 80 * t.s}" y="${t.top}" width="${160 * t.s}" height="${2 * t.s}" fill="#5a4636" opacity=".6"/><rect x="${t.x - 6 * t.s}" y="${t.top + 11 * t.s}" width="${12 * t.s}" height="${96 * t.s}" fill="#141010"/><rect x="${t.x - 36 * t.s}" y="${floorY - 5 * t.s}" width="${72 * t.s}" height="${5 * t.s}" rx="${2 * t.s}" fill="#141010"/>`);
    if (seated.has(ti * 2) || seated.has(ti * 2 + 1)) out.push(cupSvg(t.x + (seated.has(ti * 2) ? -40 : 40) * t.s, t.top, 0.62 * t.s));
  });
  // 움직임(CSS transform)은 안쪽 묶음에만 건다. 바깥 묶음의 transform 속성을 CSS가 덮으면 그림이 원점으로 밀려난다.
  if (bonus) out.push(`<g transform="translate(756 640)"><g class="bonus"><g transform="translate(0 -${360 * 0.3}) scale(0.3)">${figureSvg(bonus, { rim: RIM[weather] || RIM.clear, filter: `${p}rim`, rimWidth: 12, legs: true })}${legsSvg(bonus)}</g></g></g>`);
  if (weather === 'dust' && !closed) out.push(`<rect width="1600" height="900" fill="#c4ad80" opacity=".07"/>`);
  out.push(`<rect width="1600" height="900" fill="url(#${p}vig)"/>`);
  out.push('</svg>');
  return out.join('');
}

function legsSvg(fig) {
  const B = Math.round(138 * (fig.build || 1));
  return `<g transform="scale(${fig.height || 1})"><path d="M${-B + 12},-2 L${-B + 24},360 L-14,360 L-8,44 L8,44 L14,360 L${B - 24},360 L${B - 12},-2 Z" fill="#09090c"/></g>`;
}

/* ------------------------------------------------------------ 카운터(1인칭) */

/**
 * @param {object} o
 * @param {object} o.figure 손님 figure
 * @param {'duty'|'after'} o.setting
 * @param {boolean} o.cup 주문을 건넸으면 컵이 놓인다
 */
export function counterSvg({ weather = 'clear', decor = {}, unlocked = {}, figure = null, setting = 'duty', cup = false, id = 'c' } = {}) {
  const p = `${id}-`;
  const after = setting === 'after';
  const skyKey = after ? 'evening' : weather;
  const sky = SKY[skyKey] || SKY.clear;
  const out = [`<svg class="scene-svg" viewBox="0 0 1600 900" preserveAspectRatio="xMidYMid slice" role="img" aria-hidden="true" focusable="false">`, defs(p, sky)];
  out.push(`<rect width="1600" height="900" fill="url(#${p}wall)"/>`);
  // 큰 창(손님 뒤)
  out.push(`<clipPath id="${p}win"><rect x="392" y="84" width="816" height="508"/></clipPath>`);
  out.push(`<rect x="376" y="68" width="848" height="540" rx="4" fill="#050507"/>`);
  out.push(`<g clip-path="url(#${p}win)">${outside(p, weather, 392, 84, 816, 508, decor, unlocked, after)}</g>`);
  out.push(`<rect x="660" y="84" width="10" height="508" fill="#050507"/><rect x="930" y="84" width="10" height="508" fill="#050507"/><rect x="392" y="236" width="816" height="10" fill="#050507"/>`);
  out.push(`<rect x="366" y="600" width="868" height="14" rx="2" fill="#1d1b20"/>`);
  // 뒤쪽 가게 안
  out.push(wallPiece(decor.wall, 1290, 180, 170));
  out.push(plant(decor.plant, 150, 700, 1180, 600));
  if (after) {
    // 문 닫은 뒤: 탁자 위에 의자를 올려 둔다
    for (const tx of [210, 1380]) out.push(`<rect x="${tx - 70}" y="560" width="140" height="10" rx="3" fill="#241c17"/><rect x="${tx - 6}" y="570" width="12" height="90" fill="#141010"/><rect x="${tx - 40}" y="500" width="80" height="8" fill="#2a2a31"/><rect x="${tx - 36}" y="452" width="6" height="50" fill="#2a2a31"/><rect x="${tx + 30}" y="452" width="6" height="50" fill="#2a2a31"/>`);
  } else {
    for (const tx of [210, 1380]) out.push(`<rect x="${tx - 70}" y="560" width="140" height="10" rx="3" fill="#241c17"/><rect x="${tx - 6}" y="570" width="12" height="90" fill="#141010"/>`);
  }
  out.push(lamp(p, 800, decor.light, after ? 0.4 : 1));
  // 손님 뒤 창빛
  out.push(`<ellipse cx="800" cy="470" rx="430" ry="330" fill="url(#${p}back)" opacity="${after ? 0.5 : 0.9}"/>`);
  if (figure) {
    out.push(`<g class="guest"><g transform="translate(800 792)">${figureSvg(figure, { rim: RIM[skyKey] || RIM.clear, rimOpacity: after ? 0.36 : 0.5, filter: `${p}rim`, rimWidth: 10 })}</g></g>`);
  }
  // 카운터 윗면(앞)
  out.push(`<path d="M0,700 L1600,700 L1600,900 L0,900 Z" fill="url(#${p}top)"/><rect y="698" width="1600" height="3" fill="#6a5442" opacity=".55"/>`);
  out.push(`<ellipse cx="800" cy="760" rx="460" ry="80" fill="url(#${p}pool)" opacity="${after ? 0.45 : 1}"/>`);
  // 메뉴 받침과 기계 가장자리
  out.push(`<path d="M216,700 L240,612 L330,612 L354,700 Z" fill="#17191b"/><rect x="250" y="626" width="70" height="4" rx="2" fill="#e9e7e0" opacity=".35"/><rect x="250" y="642" width="54" height="4" rx="2" fill="#e9e7e0" opacity=".25"/>`);
  out.push(`<rect x="1390" y="470" width="260" height="232" rx="12" fill="url(#${p}metal)"/><rect x="1430" y="600" width="40" height="34" rx="5" fill="#141519"/><rect x="1390" y="470" width="260" height="20" rx="8" fill="#383a42"/>`);
  if (cup) out.push(`<g class="cup">${cupSvg(800, 704, 1.6)}</g>`);
  if (after) out.push(`<rect width="1600" height="900" fill="#0a0812" opacity=".22"/>`);
  if (weather === 'dust' && !after) out.push(`<rect width="1600" height="900" fill="#c4ad80" opacity=".06"/>`);
  out.push(`<rect width="1600" height="900" fill="url(#${p}vig)"/>`);
  out.push('</svg>');
  return out.join('');
}

/** 종이컵(뚜껑과 띠). 손잡이 고리 꼴을 쓰지 않는다. */
function cupSvg(cx, baseY, k = 1) {
  const w = 26 * k;
  const hgt = 40 * k;
  return `<path d="M${cx - w / 2},${baseY - hgt} L${cx + w / 2},${baseY - hgt} L${cx + w / 2 - 4 * k},${baseY} L${cx - w / 2 + 4 * k},${baseY} Z" fill="#ece4d4"/>`
    + `<rect x="${cx - w / 2 - 2 * k}" y="${baseY - hgt - 7 * k}" width="${w + 4 * k}" height="${8 * k}" rx="${2.5 * k}" fill="#2b2b30"/>`
    + `<path d="M${cx - w / 2 + 1.4 * k},${baseY - hgt * 0.62} L${cx + w / 2 - 1.4 * k},${baseY - hgt * 0.62} L${cx + w / 2 - 2.6 * k},${baseY - hgt * 0.3} L${cx - w / 2 + 2.6 * k},${baseY - hgt * 0.3} Z" fill="#9b7a5a"/>`;
}

function esc(s) {
  return String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
}
