// 얼굴 없는 역광 실루엣(설계 8-5). 머리 모양, 어깨, 소품만으로 사람을 알아본다.
// 좌표: (0, 0)이 몸통 아래 가운데, 위가 음수. 머리 꼭대기는 대략 -500.
// 같은 모양을 두 번 그린다: 먼저 빛 색으로 조금 굵게(가장자리 역광), 그 위에 어두운 몸.
// 고리나 구멍 꼴은 쓰지 않는다(헤드폰 띠도 아래가 열린 아치 한 덩어리).

const HAIR = {
  short: 'M-60,-418 C-64,-468 -34,-490 0,-490 C34,-490 64,-468 60,-418 C52,-446 30,-458 0,-458 C-30,-458 -52,-446 -60,-418 Z',
  neat: 'M-60,-412 C-66,-470 -30,-492 4,-490 C40,-488 66,-466 60,-414 C54,-440 40,-452 22,-456 C0,-460 -20,-452 -34,-444 C-46,-436 -54,-424 -60,-412 Z',
  messy: 'M-60,-420 L-72,-452 L-52,-452 L-58,-484 L-32,-470 L-24,-504 L0,-480 L16,-508 L30,-476 L56,-492 L50,-460 L72,-464 L60,-420 C50,-446 -50,-446 -60,-420 Z',
  bob: 'M-66,-360 C-76,-420 -60,-490 0,-492 C60,-490 76,-420 66,-360 C60,-352 52,-352 50,-362 C54,-410 40,-446 0,-450 C-40,-446 -54,-410 -50,-362 C-52,-352 -60,-352 -66,-360 Z',
  long: 'M-72,-296 C-80,-400 -64,-492 0,-494 C64,-492 80,-400 72,-296 C66,-288 58,-290 55,-302 C57,-400 42,-448 0,-452 C-42,-448 -57,-400 -55,-302 C-58,-290 -66,-288 -72,-296 Z',
  ponytail: 'M-58,-420 C-62,-470 -32,-490 0,-490 C34,-490 62,-470 58,-420 C50,-448 -50,-448 -58,-420 Z',
  bun: 'M-58,-420 C-62,-470 -32,-490 0,-490 C34,-490 62,-470 58,-420 C50,-448 -50,-448 -58,-420 Z',
  cap: 'M-60,-418 C-62,-476 -30,-498 0,-498 C30,-498 62,-476 60,-418 Z',
  beanie: 'M-62,-424 C-64,-488 -30,-508 0,-508 C30,-508 64,-488 62,-424 Z',
};

// 몸 뒤에 놓이는 실루엣 조각
const BEHIND = {
  ponytail: () => '<path d="M40,-470 C96,-472 106,-400 94,-334 C86,-348 76,-392 50,-432 Z"/>',
  long: () => '',
  backpack: () => '<path d="M-96,-284 C-92,-322 92,-322 96,-284 Z"/>',
  tube: () => '<rect x="-17" y="-600" width="34" height="440" rx="15" transform="rotate(30 0 -380)"/>',
};

// 몸 앞이지만 바깥 줄을 바꾸는 실루엣 조각
const FRONT = {
  bun: () => '<ellipse cx="0" cy="-502" rx="28" ry="24"/>',
  cap: () => '<path d="M-58,-426 L-116,-420 C-112,-408 -92,-404 -58,-410 Z"/>',
  beanie: () => '<path d="M-66,-430 L66,-430 L64,-404 L-64,-404 Z"/>',
  scarf: () => '<path d="M-50,-320 C-20,-300 20,-300 50,-320 L58,-286 C20,-268 -20,-268 -58,-286 Z"/><path d="M16,-292 L44,-294 L42,-176 L14,-180 Z"/>',
  coat: () => '<path d="M-60,-298 L-28,-330 L-6,-252 Z"/><path d="M60,-298 L28,-330 L6,-252 Z"/>',
  headphones: () => '<path d="M-68,-416 C-70,-510 70,-510 68,-416 L57,-416 C59,-496 -59,-496 -57,-416 Z"/><rect x="-80" y="-442" width="26" height="54" rx="11"/><rect x="54" y="-442" width="26" height="54" rx="11"/>',
  bag: (S, B) => `<rect x="${-B - 34}" y="-112" width="72" height="92" rx="14"/>`,
  tote: (S) => `<rect x="${S - 52}" y="-154" width="84" height="114" rx="10"/>`,
  // 옆구리에 낀 책 세 권. 틈 없이 엇갈려 쌓아 실루엣만으로 책 더미로 읽힌다.
  books: (S) => `<rect x="${S - 56}" y="-206" width="96" height="24" rx="4"/><rect x="${S - 50}" y="-182" width="100" height="26" rx="4"/><rect x="${S - 60}" y="-156" width="94" height="24" rx="4"/>`,
};

// 몸 안쪽의 옅은 선과 면(바깥 줄은 바꾸지 않는다)
const DETAIL_LINES = {
  backpack: (S) => `<path d="M${-S + 62},-288 L${-S + 70},-80"/><path d="M${S - 62},-288 L${S - 70},-80"/>`,
  cardigan: () => '<path d="M-40,-300 L0,-168 L40,-300"/><path d="M0,-168 L0,0"/>',
  lanyard: () => '<path d="M-30,-300 L-6,-210"/><path d="M30,-300 L6,-210"/>',
  bag: (S, B) => `<path d="M${S - 58},-292 L${-B + 6},-96"/>`,
  tote: (S) => `<path d="M${S - 70},-290 L${S - 44},-150"/><path d="M${S - 92},-286 L${S - 20},-150"/>`,
  coat: () => '<path d="M-6,-252 L-2,0"/>',
  apron: () => '<path d="M-36,-300 L-58,-196"/><path d="M36,-300 L58,-196"/>',
  books: (S) => `<path d="M${S - 44},-182 L${S + 40},-182"/><path d="M${S - 50},-156 L${S + 26},-156"/>`,
  tube: () => '',
};
const DETAIL_FILLS = {
  lanyard: () => '<rect x="-19" y="-212" width="38" height="48" rx="5"/>',
  clipboard: () => '<rect x="-74" y="-236" width="98" height="132" rx="8" transform="rotate(-8 -25 -170)"/>',
  apron: () => '<rect x="-60" y="-198" width="120" height="198" rx="8"/>',
};

function torso(b) {
  const S = Math.round(150 * b);
  const B = Math.round(138 * b);
  return {
    S, B,
    d: `M${-B},0 L${-S + 6},-228 C${-S + 2},-262 ${-S + 22},-284 ${-S + 62},-291 L-40,-302 C-33,-307 -31,-318 -31,-332 L31,-332 C31,-318 33,-307 40,-302 L${S - 62},-291 C${S - 22},-284 ${S - 2},-262 ${S - 6},-228 L${B},0 Z`,
  };
}

/**
 * @param {{hair:string, prop:string, build?:number, height?:number}} fig
 * @param {object} o
 * @param {string} [o.rim]   가장자리 빛 색
 * @param {number} [o.rimOpacity]
 * @param {string} [o.body]  몸 색
 * @param {string} [o.detail] 안쪽 선 색
 * @param {number} [o.rimWidth]
 * @param {string} [o.filter] 가장자리 빛에 걸 필터 id
 */
export function figureSvg(fig, o = {}) {
  const { rim = '#f0d2a6', rimOpacity = 0.42, body = '#09090c', detail = '#1a1a21', rimWidth = 9, filter = 'rimSoft' } = o;
  const b = fig.build || 1;
  const h = fig.height || 1;
  const { S, B, d } = torso(b);
  const hair = HAIR[fig.hair] || HAIR.short;
  const behind = (BEHIND[fig.hair]?.() || '') + (BEHIND[fig.prop]?.(S, B) || '');
  const front = (FRONT[fig.hair]?.(S, B) || '') + (FRONT[fig.prop]?.(S, B) || '');
  const shapes = `${behind}<path d="${d}"/><ellipse cx="0" cy="-410" rx="57" ry="69"/><path d="${hair}"/>${front}`;
  const lines = DETAIL_LINES[fig.prop]?.(S, B) || '';
  const fills = DETAIL_FILLS[fig.prop]?.(S, B) || '';
  return `<g transform="scale(${h})">`
    + `<g fill="${rim}" stroke="${rim}" stroke-width="${rimWidth}" stroke-linejoin="round" opacity="${rimOpacity}"${filter ? ` filter="url(#${filter})"` : ''}>${shapes}</g>`
    + `<g fill="${body}">${shapes}</g>`
    + (lines ? `<g fill="none" stroke="${detail}" stroke-width="7" stroke-linecap="round">${lines}</g>` : '')
    + (fills ? `<g fill="${detail}">${fills}</g>` : '')
    + '</g>';
}

// 홀의 이름 없는 손님: 자리 번호로 늘 같은 모습이 되게 고른다.
const CROWD_LOOKS = [
  { hair: 'long', prop: 'tote', build: 0.92 },
  { hair: 'short', prop: 'backpack', build: 1.02 },
  { hair: 'cap', prop: 'coat', build: 1.04 },
  { hair: 'bob', prop: 'scarf', build: 0.9 },
  { hair: 'neat', prop: 'cardigan', build: 1 },
  { hair: 'ponytail', prop: 'bag', build: 0.92 },
  { hair: 'messy', prop: 'backpack', build: 1.06 },
  { hair: 'bun', prop: 'scarf', build: 0.94 },
  { hair: 'beanie', prop: 'coat', build: 1 },
  { hair: 'short', prop: 'lanyard', build: 0.98 },
  { hair: 'long', prop: 'cardigan', build: 0.9 },
  { hair: 'neat', prop: 'bag', build: 1.02 },
];
export const crowdLook = (seat) => CROWD_LOOKS[seat % CROWD_LOOKS.length];
