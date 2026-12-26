// PULSE AI 모델 고르기(캐스팅북)를 만든다. 사용: node build-site.cjs
// 결과: site/index.html(홈페이지용 전체 문서), site/en/index.html(영문판, 미디어는 /pulse/casting/ 공유), site/artifact.html(claude.ai 보기용), site/img, site/video
// 원본: roster-v2.json(모델) · catalog.json(고르기 설정·모델별 추가 자료) · 명세서/<코드>_<이름>.json(완성 명세서)
// 원본 사진(raw/)이 없는 PC에서는 이미 만든 site/img 파일을 그대로 쓴다. 둘 다 없으면 그 컷만 빠진다.
// 견본 목소리는 11-03부터 사이트에 싣지 않는다(유호님 「둘 다 전부 빼기」 — 실제 광고 목소리는 장면마다 연기로 따로 만들어
// 견본이 지킬 수 없는 약속이었다). voices.json · voice/*.wav · 지난 빌드의 site/voice는 보관만 하고 이 빌드는 읽지도 옮기지도 않는다.
// 「우리 광고 문장으로 듣기」(say-server.cjs)도 화면이 부르지 않으며 catalog.json의 say 칸은 읽지 않는다.
const fs = require('node:fs'), path = require('node:path'), { execFileSync } = require('node:child_process');
const here = __dirname, root = path.resolve(here, '../../..'), out = path.join(here, 'site');
const uri = (p, m) => `data:${m};base64,${fs.readFileSync(p).toString('base64')}`;
const { models } = require('./roster-v2.json');
const catalog = require('./catalog.json');
const logic = require('./site-src/casting-logic.js');

const SHOTS = [
  ['hero', '기본', 'NEUTRAL'], ['angle-front', '정면', 'FRONT'], ['angle-left', '왼쪽', 'LEFT'], ['angle-right', '오른쪽', 'RIGHT'], ['angle-back', '뒤', 'BACK'],
  ['exp-smile', '웃음', 'SMILE'], ['exp-angry', '화남', 'ANGRY'], ['exp-surprised', '놀람', 'SURPRISED'],
  ['hair-2', '헤어 2', 'HAIR 2'], ['hair-3', '헤어 3', 'HAIR 3'],
  ['fullbody', '전신', 'FULL BODY'], ['look-1', '룩 1', 'LOOK 1'], ['look-2', '룩 2', 'LOOK 2'],
  ['skin', '피부 근접', 'SKIN'], ['hands', '손', 'HANDS'], ['context', '광고 장면', 'SCENE'],
];

// 완성 명세서: 명세서/*.json 중 「코드」가 같은 것
const specs = {};
const specDir = path.join(here, '명세서');
if (fs.existsSync(specDir)) for (const f of fs.readdirSync(specDir).filter((f) => f.endsWith('.json'))) {
  try { const s = JSON.parse(fs.readFileSync(path.join(specDir, f), 'utf8')); if (s['코드']) specs[s['코드']] = { ...s, file: f }; } catch (e) { console.warn('명세서를 읽지 못함', f, e.message); }
}

const imgJobs = [], missing = [];
const outRel = (rel) => path.join(out, rel);
// 원본이 있으면 굽기 목록에 넣고, 없으면 이미 만든 파일이 있을 때만 쓴다.
function image(src, rel, side, q, crop) {
  if (src && fs.existsSync(src)) { imgJobs.push(crop ? [src, outRel(rel), side, q, crop] : [src, outRel(rel), side, q]); return true; }
  return fs.existsSync(outRel(rel));
}
function pair(src, base) {
  const s = `${base}-s.webp`, l = `${base}.webp`;
  const ok = image(src, s, 720, 80) & image(src, l, 1600, 84);
  return ok ? { s, l } : null;
}

// 12-15 메인 2팀(RIVET F12 · F13 · F14 · F08, NOCTIN M11~M14 8명) + 전속 솔로 모델 2인(M07 노아 · M08 시우) = 10명 확정(F08 윤슬 RIVET 편입, F15 보니 퇴역. 12-09 OPALIN · SWELL 해체, F09 · F10 · F11 · M09 · M10 퇴역):
// 사진 굽기와 모델 벽 검사는 명단(roster-v2.json) 17명 전원(대표 기반 M03 유호 · 2팀 8명 · 솔로 2명 · 퇴역 6명)으로 하고(PULSE 고객 앱이 같은 site/img · site/video를 받는다), 화면 자료(data.models)만 마지막에 2팀 8명 + 솔로 2명 = 10명으로 줄인다.
// 공통 명조 서체(NotoSerifKR-300.woff2) 원본은 docs/디자인/synk.im_PULSE로스터개편_시안_20261208에 있다.
const assetsDir = path.join(root, 'docs/디자인/synk.im_PULSE로스터개편_시안_20261208');
const serifFile = path.join(assetsDir, 'fonts/NotoSerifKR-300.woff2');
// 02 오리지널 캐릭터 6종 정본 화보(12-08 확정, 12-20 유주와 비토 새 모습, 모루 합류, 1400×788): 원고(template.html)가 img/<id>-studio-169.webp로 부른다
const charDir = path.join(root, 'docs/캐릭터/오리지널5종_화보_20261208');
const CHAR_FILES = ['mongle', 'solio', 'noya', 'yuzu', 'bito', 'moru'].map((id) => `${id}-studio-169.webp`);
// 오리지널 캐릭터 스튜디오 모션 루프(카드에 올리면 돌고 라이트박스에서도 돈다).
// 모델 벽 영상(wall/*.mp4)과 같은 자리(wall/char-*.mp4)를 먼저 보고, 없으면 로컬 보관함(모션/웹)에서 옮긴다.
// 셋(wall · 보관함 · 기존 site/video) 중 어디에도 없으면 빈 MOTION 배지가 나가지 않게 빌드를 멈춘다.
// 유주, 비토, 모루는 12-27에 새 모습의 3D로 만든 5초 영상(-3d)이다. 같은 자리에 남은 char-yuzu.mp4와 char-bito.mp4는 12-08의 옛 모습이라 싣지 않는다. 영상을 바꾸면 원고(data-video)와 app.js, i18n-en.json, 이 목록을 함께 고친다.
const CHAR_VIDEOS = ['mongle', 'solio', 'noya', 'yuzu-3d', 'bito-3d', 'moru-3d'].map((id) => `char-${id}.mp4`);
const charVideoArchiveDir = path.join(require('node:os').homedir(), 'Documents', 'SYNK-보관함', '캐릭터', '오리지널5종_정본_20261208', '모션', '웹');
const EN_NAME = {
  F12: 'KARIN', F13: 'REA', F14: 'RUI', F15: 'BONNIE',
  M11: 'TAEHYUK', M12: 'KYLE', M13: 'JAYDEN', M14: 'DOHA',
  F08: 'YUNSEUL', M07: 'NOAH', M08: 'SIWOO',
};
const CLEAN_GROUPS = {
  RIVET: { kind: '걸그룹', kindEn: 'GIRL GROUP', stagePos: '50% 24%',
    teaserUrl: 'https://www.youtube.com/shorts/1rNS1YeGMmg',
    line: '한낮 서울의 크롬과 코발트 빛으로 달리는 130 BPM 데이 레이브 4인조',
    why: '아이스 백금발 냉미녀 리더 카린, 칠흑 생머리 캣아이 센터 레아, 칠흑 숏 울프컷 아키텍처 래퍼 루이, 칠흑 칼단발과 초크 화이트 테일러링의 비주얼 윤슬로 완성한 걸그룹입니다. 절제된 런웨이 실루엣과 크롬 실버, 코발트 블루, 선명한 서울 한낮 햇살 아래 네 멤버의 개성을 또렷하게 대비시킵니다.',
    look: '리퀴드 실버 새틴 블루종, 딥 코발트 실크 포플린, 본디드 화이트 개버딘, 초크 화이트 울실크 테일러링' },
  NOCTIN: { kind: '보이그룹', kindEn: 'BOY GROUP', stagePos: '50% 20%',
    teaserUrl: 'https://www.youtube.com/shorts/QU87uNftasY',
    line: '새벽 빗속 모노리스와 134 BPM 테크노를 입은 4인조 하이패션 보이그룹',
    why: '칠흑 장발과 이중 캐시미어 롱코트의 리더 태혁, 아이스 플래티넘 숏 크롭과 초크 아이보리 카프스킨 블루종의 센터 카일, 칠흑 텍스처 컷과 슬레이트 스톰케이프 블레이저의 퍼포머 제이든, 림리스 티타늄 안경과 비대칭 드레이프 캐시미어 니트의 프로듀서 도하까지 절제된 하이엔드 테일러링으로 네 멤버의 인상을 선명하게 완성했습니다.',
    look: '옵시디언 이중 캐시미어 롱코트, 초크 아이보리 카프스킨 블루종, 슬레이트 스톰케이프 블레이저, 비대칭 캐시미어 니트' },
};
const CLEAN_SOLOS = {
  M07: { role: '전속 솔로 모델', tagline: '햇살처럼 밝은 혼혈 솔로 모델' },
  M08: { role: '전속 솔로 모델', tagline: '눈 밑 매력점이 돋보이는 감성 장발 솔로 모델' },
};
const noDot = (s) => String(s ?? '').replace(/\s*·\s*/g, ', ');

// 화면의 브리프 추천이 제품 설명 속 낱말을 찾으므로 words는 같이 보낸다(fits·match는 빌드에서 모델에 붙인다)
const data = { updated: catalog.updated, industries: catalog.industries.map(({ id, label, hint, words, sub }) => ({ id, label, hint, words, sub })), moods: catalog.moods.map(({ id, label, words }) => ({ id, label, words })), genderWords: catalog.genderWords || {}, compareShots: catalog.compareShots, shareBase: catalog.artifactUrl || '', groups: [], solos: [], models: [] };

// 그룹(11-02 아이돌 두 팀): 주소가 #g-<id>라 id는 영문 대문자·숫자만(「-」 없이), 모델 코드 꼴([A-Z]\d\d)과 겹치지 않게.
// 단체 컷은 원본(src)을 img/groups/<id>/<n>(-s).webp로 굽는다. 단체 컷이 아직 없는 팀은 화면이 멤버 대표 사진을 이어 붙여 대신한다.
const memberOf = {}, groupLogos = {};
for (const g of catalog.groups || []) {
  if (!/^[A-Z][A-Z0-9]{2,}$/.test(g.id) || /^[A-Z]\d\d$/.test(g.id)) throw Error('그룹 id는 영문 대문자·숫자 셋 이상(모델 코드 꼴 말고): ' + g.id);
  const cuts = [];
  (g.cuts || []).forEach((c, i) => {
    const p = pair(c.src, `img/groups/${g.id}/${i + 1}`);
    if (p) cuts.push({ ...p, place: c.place || '', label: c.label || '' }); else missing.push(`${g.id} 단체 컷 ${i + 1}`);
  });
  if (!(g.cuts || []).length) missing.push(`${g.id} 단체 컷(아직 없음 — 멤버 대표로 대신)`);
  const members = g.members.map(({ code, position, color, hex }) => {
    if (!/^#[0-9A-F]{6}$/.test(hex)) throw Error(`${g.id} ${code} 멤버 색은 대문자 HEX: ${hex}`);
    if (memberOf[code]) throw Error(`${code}가 두 그룹에 있다`);
    memberOf[code] = { group: g.id, position, memberColor: { label: color, hex } };
    return { code, position, color, hex, positionClean: noDot(position) };
  });
  // 팀 로고(11-06 유호님 「추천판으로」): 그룹로고/<id>.webp가 있으면 팀 카드 · 그룹 머리의 영문 이름 자리에 쓴다(홈페이지판은 assets/ 파일, claude.ai 판은 심음)
  // 12-09 아티스트 로고 정본(NOCTIN N7 · RIVET R5): 아이돌로고_정본_20261209/webp 정본을 최우선 사용하고, 없으면 그룹로고/<id>.webp → assetsDir 순으로 보완한다.
  const idolCanonLogo = path.join(root, 'docs/디자인/아이돌로고_정본_20261209/webp', `${g.id.toLowerCase()}-lockup-h-white.webp`);
  const logoFile = [idolCanonLogo, path.join(here, '그룹로고', `${g.id}.webp`), path.join(assetsDir, 'img', `logo-${g.id}.webp`)].find((f) => fs.existsSync(f));
  const logo = logoFile ? `assets/logo-${g.id}.webp` : '';
  if (logo) groupLogos[logo] = logoFile;
  const clean = CLEAN_GROUPS[g.id];
  if (!clean) throw Error(`${g.id} 팀의 정제 문구(CLEAN_GROUPS)가 없다`);
  data.groups.push({ id: g.id, name: g.name, nameKo: g.nameKo || '', hanja: g.hanja || '', kind: clean.kind, kindEn: clean.kindEn, stagePos: clean.stagePos,
    teaserUrl: clean.teaserUrl || '', line: clean.line, why: clean.why, look: clean.look, logo, members, cuts });
}
for (const code of Object.keys(memberOf)) if (!models.some((m) => m.code === code)) throw Error(`그룹 멤버 ${code}가 명단(roster-v2.json)에 없다`);
for (const code of Object.keys(memberOf)) if (!EN_NAME[code]) throw Error(`그룹 멤버 ${code}의 영문 이름(EN_NAME)이 없다`);
const soloOf = {};
for (const s of catalog.solos || []) {
  if (!/^#[0-9A-F]{6}$/.test(s.hex)) throw Error(`솔로 ${s.code} 색은 대문자 HEX: ${s.hex}`);
  if (memberOf[s.code]) throw Error(`솔로 ${s.code}가 그룹 멤버와 겹친다`);
  if (soloOf[s.code]) throw Error(`솔로 ${s.code}가 중복이다`);
  if (!models.some((m) => m.code === s.code)) throw Error(`솔로 ${s.code}가 명단(roster-v2.json)에 없다`);
  if (!EN_NAME[s.code]) throw Error(`솔로 ${s.code}의 영문 이름(EN_NAME)이 없다`);
  const clean = CLEAN_SOLOS[s.code];
  if (!clean) throw Error(`솔로 ${s.code}의 정제 문구(CLEAN_SOLOS)가 없다`);
  soloOf[s.code] = { solo: true, position: clean.role || s.role, memberColor: { label: s.color, hex: s.hex }, soloTagline: clean.tagline };
  data.solos.push({ code: s.code, role: clean.role || s.role, color: s.color, hex: s.hex });
}

for (const m of models) {
  const code = m.code, extra = (catalog.models || {})[code] || {}, spec = specs[code], soloMeta = soloOf[code] || null;
  const cleanSoloLook = (s) => (soloMeta ? String(s || '').replace(/스웰 블루/g, '코발트 블루') : String(s || ''));
  const shots = {};
  for (const [key, label, en] of SHOTS) {
    // 1차 확장(10-21)부터는 캐스팅 세트를 raw/로 옮기지 않고 catalog의 set.dir(<코드>_<컷>.jpg)에서 바로 읽는다. 대표 사진은 절대 경로도 받는다
    const rawPng = path.join(here, 'raw', `${m.key}-${key}.png`);
    const src = key === 'hero' ? path.resolve(here, m.hero) : (extra.set && !fs.existsSync(rawPng) ? path.join(extra.set.dir, `${code}_${key}.jpg`) : rawPng);
    const p = pair(src, `img/${code}/${key}`);
    if (!p) { missing.push(`${code} ${key}`); continue; }
    let lab = label;
    if (key === 'hair-2' || key === 'hair-3') lab = `헤어 ${key.slice(-1)} · ${m.hair[Number(key.slice(-1)) - 1].label}`;
    if (key === 'look-1' || key === 'look-2') lab = cleanSoloLook(m.looks[Number(key.slice(-1)) - 1].label);
    if ((extra.shotLabels || {})[key]) lab = extra.shotLabels[key];
    shots[key] = { ...p, label: lab, en };
  }
  if (shots.hero) shots['hair-1'] = { ...shots.hero, label: `헤어 1 · ${m.hair[0].label}`, en: 'HAIR 1' };
  for (const it of (extra.fullAngles || {}).items || []) {
    const p = pair(path.join(extra.fullAngles.dir, it.file), `img/${code}/${it.key}`);
    if (p) shots[it.key] = { ...p, label: it.label, en: it.en }; else missing.push(`${code} ${it.key}`);
  }
  // 카드에 마우스를 올리면 보이는 웃음: 대표 사진과 눈 위치·얼굴 크기를 맞춘 사진(make-hover.py)만 쓴다
  const alt = pair(path.join(here, 'raw', `${m.key}-hover.png`), `img/${code}/hover`);

  const scenes = [];
  for (const it of (extra.scenes || {}).items || []) {
    const p = pair(path.join(it.dir || extra.scenes.dir, it.file), `img/${code}/scene-${it.id}`); // it.dir: 제품 시안처럼 다른 폴더의 장면
    // concept: 그룹 콘셉트 룩(무대·화보 의상) 장면 — 그룹 페이지가 멤버별로 모아 보인다
    if (p) scenes.push({ id: it.id, ...p, place: it.place, label: it.label, tags: it.tags || [], ...(it.concept ? { concept: true } : {}) }); else missing.push(`${code} scene ${it.id}`);
  }

  // 키 비교 띠: 정수리~발바닥을 자른 세로 띠. 띠 높이가 곧 키라서 화면에서 cm에 맞춰 세운다.
  let stand = null;
  if (extra.stand) {
    const span = extra.stand.feet - extra.stand.top, half = Math.round(span * 0.18); // 팔까지 들어가는 폭(키의 0.36)
    const ok = image(path.resolve(root, extra.stand.src), `img/${code}/stand.webp`, 1100, 82, { top: extra.stand.top, bottom: extra.stand.feet, half });
    if (ok) stand = { src: `img/${code}/stand.webp`, ratio: +(2 * half / span).toFixed(4) };
  }

  // 보드에서 마우스를 올리면 도는 짧은 영상(loop/<코드>.mp4, 처음·끝 프레임이 대표 사진과 같다)
  let loop = null;
  if (extra.loop) {
    const src = path.join(here, extra.loop.src), rel = `video/${code}-loop.mp4`;
    fs.mkdirSync(path.join(out, 'video'), { recursive: true });
    if (fs.existsSync(src) && (!fs.existsSync(outRel(rel)) || fs.statSync(outRel(rel)).size !== fs.statSync(src).size)) fs.copyFileSync(src, outRel(rel));
    if (fs.existsSync(outRel(rel))) loop = { src: rel }; else missing.push(`${code} loop`);
  }

  // 몸 비율: 명세서가 있으면 명세서 값, 없으면 catalog의 측정값
  const measured = spec && spec['몸'] && spec['몸']['측정_전신기준'];
  const body = measured
    ? { heads: measured['등신_머리카락포함'], shoulderFace: measured['어깨_얼굴폭_비'], leg: measured['다리비율_골반관절에서바닥'], torso: measured['몸통비율_어깨에서골반'] }
    : extra.body ? { heads: extra.body.heads, shoulderFace: extra.body.shoulderFace, leg: extra.body.leg, torso: extra.body.torso } : null;
  const colors = spec && spec['색'] ? ['머리', '피부', '입술'].filter((k) => spec['색'][k]).map((k) => ({
    label: k, hex: spec['색'][k], range: ((spec['색']['측정범위_대표사진외3장'] || {})[k]) || null,
  })) : null;

  // 업종이 붙은 사진: 장면 사진이 먼저, 그다음 광고 장면·손·룩
  const tagged = [
    ...scenes.map((s) => ({ ref: `scene:${s.id}`, s: s.s, l: s.l, label: `${s.place} · ${s.label}`, tags: s.tags })),
    ...Object.entries(extra.shotTags || {}).filter(([k]) => shots[k]).map(([k, tags]) => ({ ref: `shot:${k}`, s: shots[k].s, l: shots[k].l, label: shots[k].label, tags })),
  ];

  const pub = {
    code, name: m.name, gender: m.gender, ageBand: m.ageBand || '', age: m.age || '', concept: soloMeta ? '전속 솔로 모델' : m.concept, impression: m.impression, fits: m.fits,
    tagline: (soloMeta && soloMeta.soloTagline) || m.tagline || '', roles: m.roles || [], // 한 줄 캐릭터·맡는 역할(로드맵 2절 4). avoid는 제작용이라 화면에 내지 않고 연출 「피하는」 문장으로 보인다
    height: m.height || null, weightKg: m.weightKg || null, build: m.build || '', sizes: m.sizes || {}, skin: m.skin || '', eyes: m.eyes || '', hairBase: m.hairBase || '',
    realPerson: !!m.realPerson, hair: m.hair.map((h) => ({ label: h.label })), looks: m.looks.map((l) => ({ label: cleanSoloLook(l.label) })),
    hero: shots.hero || null, alt, shots, scenes, stand, body, colors, loop, tagged, // 11-03 견본 목소리(voices · script)는 뺐다. 10-22 모델별 참고 영상(움직임 탭·하린 5초 샘플)은 거뒀다 — 루프는 보드의 움직이는 사진
    face: extra.face || null, bodyNote: extra.bodyNote || '', direction: extra.direction || null, spec: !!spec && scenes.length > 0, // 「상세 프로필」 꼬리표: 명세서에 장면 사진까지 갖춘 모델
    ...(memberOf[code] || (soloMeta ? { solo: true, position: soloMeta.position, memberColor: soloMeta.memberColor } : {})), // 그룹 멤버면 group(id) · position · memberColor, 솔로면 solo:true
    // 12-08 리디자인 화면 칸: 영문 이름과 「·」를 쉼표로 바꾼 포지션 · 협업 · 역할
    nameEn: EN_NAME[code] || code, positionClean: noDot((memberOf[code] || soloMeta || {}).position), fitsClean: (m.fits || []).map(noDot), rolesClean: (m.roles || []).map(noDot),
  };
  Object.assign(pub, logic.tagModel(pub, catalog));
  pub.shotCount = Object.keys(shots).filter((k) => k !== 'hair-1').length;
  data.models.push(pub);
}

fs.mkdirSync(out, { recursive: true });
const listFile = path.join(here, 'jobs', '_img-list.json');
fs.writeFileSync(listFile, JSON.stringify(imgJobs));
execFileSync('python', [path.join(here, 'make-images.py'), listFile], { stdio: 'inherit' });

// 영상으로 보기(모델 벽, 11-05): wall.json의 차례 · 컷 표대로 사람별 한 컷과 첫 장면 포스터를 싣는다(모델벽_영상만들기.py가 만든 git 밖 wall/<코드>.mp4 · .webp, loop/와 같음).
// 컷이 없는 사람은 사진으로 선다. 빠뜨린 채 공개되지 않게 표에 있는데 파일이 없으면 멈춘다.
const wallBook = JSON.parse(fs.readFileSync(path.join(here, 'wall.json'), 'utf8'));
for (const code of wallBook.order) if (!data.models.some((m) => m.code === code)) throw Error(`모델 벽 차례의 ${code}가 명단에 없다`);
for (const m of data.models) {
  if (!wallBook.order.includes(m.code)) throw Error(`${m.code}가 모델 벽 차례(wall.json)에 없다`);
  const pictured = wallBook.photo[m.code];
  const line = wallBook.lines[m.code];
  if (!line) throw Error(`${m.code} 장점 한 줄이 없다(wall.json lines)`);
  if (pictured !== undefined) { m.wall = { src: null, poster: (m.shots[pictured] || m.hero).l, line }; continue; }
  const src = path.join(here, 'wall', `${m.code}.mp4`), rel = `video/${m.code}-wall.mp4`, poster = `img/${m.code}/wall.webp`;
  if (!fs.existsSync(src) || !fs.existsSync(path.join(here, 'wall', `${m.code}.webp`))) {
    if (m.group || m.solo) throw Error(`${m.code} 모델 벽 영상 · 포스터가 없다(wall/${m.code}.mp4 · .webp)`);
    // 퇴역 모델은 아래에서 화면 자료에서 빠지므로 멈추지 않고, site/에 남은 파일만 그대로 둔다
    m.wall = { src: fs.existsSync(outRel(rel)) ? rel : null, poster: fs.existsSync(outRel(poster)) ? poster : ((m.hero && m.hero.l) || null), line };
    continue;
  }
  fs.mkdirSync(path.join(out, 'video'), { recursive: true });
  const stale = !fs.existsSync(outRel(rel)) || fs.statSync(outRel(rel)).size !== fs.statSync(src).size;
  if (stale) fs.copyFileSync(src, outRel(rel));
  fs.copyFileSync(path.join(here, 'wall', `${m.code}.webp`), outRel(poster));
  m.wall = { src: rel, poster, line };
}
data.wallOrder = wallBook.order;
data.wallFirst = wallBook.first;
// 12-15 메인 2팀 8명 + 전속 솔로 모델 2명 = 10명 확정(OPALIN · SWELL 해체, F15 보니 포함 퇴역 6명 화면 제외):
// (그룹 · 솔로 밖 모델의 사진 · 영상은 site/에 그대로 남아 PULSE 고객 앱 옛 방 호환을 지킨다 — 화면 자료와 공유 그림만 10명)
data.models = data.models.filter((m) => m.group || m.solo);
const rosterOrder = [...data.groups.flatMap((g) => g.members.map((x) => x.code)), ...data.solos.map((s) => s.code)];
const rosterRank = new Map(rosterOrder.map((code, i) => [code, i]));
data.models.sort((a, b) => rosterRank.get(a.code) - rosterRank.get(b.code));
data.wallOrder = data.wallOrder.filter((c) => data.models.some((m) => m.code === c));
if (data.models.length !== Object.keys(memberOf).length + Object.keys(soloOf).length) throw Error('화면 명단이 그룹 · 솔로 인원 수와 다르다');
// 오리지널 캐릭터 6종: 한 장이라도 없으면 빈 칸으로 공개되지 않게 다 확인한 뒤에 옮긴다
const charMissing = CHAR_FILES.filter((f) => !fs.existsSync(path.join(charDir, f)));
if (charMissing.length) throw Error('오리지널 캐릭터 화보가 없다: ' + charMissing.join(', '));
fs.mkdirSync(path.join(out, 'img'), { recursive: true });
for (const f of CHAR_FILES) fs.copyFileSync(path.join(charDir, f), outRel('img/' + f));
fs.mkdirSync(path.join(out, 'video'), { recursive: true });
const charVideoMissing = [];
for (const f of CHAR_VIDEOS) {
  const wallSrc = path.join(here, 'wall', f), archSrc = path.join(charVideoArchiveDir, f);
  const src = fs.existsSync(wallSrc) ? wallSrc : (fs.existsSync(archSrc) ? archSrc : null);
  const rel = 'video/' + f;
  if (src && (!fs.existsSync(outRel(rel)) || fs.statSync(outRel(rel)).size !== fs.statSync(src).size)) fs.copyFileSync(src, outRel(rel));
  if (!fs.existsSync(outRel(rel))) charVideoMissing.push(f);
}
if (charVideoMissing.length) throw Error('오리지널 캐릭터 모션 영상이 없다(wall/char-*.mp4 또는 site/video): ' + charVideoMissing.join(', '));
// 03 브랜드 맞춤 전속 프로덕션 & 10대 특전 미디어(bespoke-media/ → site/media/, bespoke-media/bespoke/ → site/img/bespoke/)
const bespokeDir = path.join(here, 'bespoke-media');
if (fs.existsSync(bespokeDir)) {
  fs.mkdirSync(path.join(out, 'media'), { recursive: true });
  for (const ent of fs.readdirSync(bespokeDir, { withFileTypes: true })) {
    if (ent.isFile()) {
      const src = path.join(bespokeDir, ent.name), dst = outRel('media/' + ent.name);
      if (!fs.existsSync(dst) || fs.statSync(dst).size !== fs.statSync(src).size) fs.copyFileSync(src, dst);
    }
  }
  const bespokeImgDir = path.join(bespokeDir, 'bespoke');
  if (fs.existsSync(bespokeImgDir)) {
    fs.mkdirSync(path.join(out, 'img/bespoke'), { recursive: true });
    for (const f of fs.readdirSync(bespokeImgDir)) {
      const src = path.join(bespokeImgDir, f), dst = outRel('img/bespoke/' + f);
      if (fs.statSync(src).isFile() && (!fs.existsSync(dst) || fs.statSync(dst).size !== fs.statSync(src).size)) fs.copyFileSync(src, dst);
    }
  }
}

// 글꼴: SUIT(한글) + SYNK Latin(Inter Tight, 영문·숫자) + DM Mono(영문 라벨). PULSE 고객 앱과 같은 파일을 쓴다.
// claude.ai 판은 한 파일이라 심고(data:), 홈페이지판은 같은 폴더 assets/의 파일로 싣는다 — 심으면 index.html이 1.4MB가 돼
// 느린 망에서 첫 화면이 늦다(현장노트 배포_공개 「공개 웹 페이지에 SUIT를 --심기(base64)로 넣으면」).
const pulseAssets = path.join(root, 'docs/마케팅/온라인마케팅지도/engagement/company/public/pulse-app/assets');
const 브랜드폰트 = require(path.join(root, 'tools/lib/브랜드폰트.js'));
const LATIN = 'U+0020-007E,U+00A0-00B6,U+00B8-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+2010-2024,U+2026-2027,U+2030-203A,U+20A9,U+20AC,U+2122,U+2212';
const fontCss = (suit, src) => {
  let css = suit;
  for (const [file, range] of [['SYNKLatin-Regular.woff2', '100 549'], ['SYNKLatin-SemiBold.woff2', '550 649'], ['SYNKLatin-Bold.woff2', '650 1000']]) {
    css += `@font-face{font-family:'SYNK Latin';font-style:normal;font-weight:${range};font-display:swap;unicode-range:${LATIN};src:url(${src(file, 'font/woff2')}) format('woff2');}`;
  }
  css += `@font-face{font-family:'DM Mono';font-style:normal;font-weight:400 600;font-display:swap;unicode-range:U+0021-007E,U+00A0-00FF,U+2010-2027;src:url(${src('DMMono.ttf', 'font/ttf')}) format('truetype');}`;
  // 12-08 리디자인 제목 서체(Noto Serif KR 300 — 시안 fonts/): 이름 · 구역 제목 · 컴프 카드 이름
  return css + `@font-face{font-family:'SYNK Serif';font-style:normal;font-weight:300;font-display:swap;src:url(${src('NotoSerifKR-300.woff2', 'font/woff2')}) format('woff2');}`;
};
// 글꼴 파일 자리: 명조만 시안 폴더, 나머지는 PULSE 고객 앱 assets/
const fontFile = (file) => (file === 'NotoSerifKR-300.woff2' ? serifFile : path.join(pulseAssets, file));
const fonts = fontCss(브랜드폰트.면(), (file, mime) => uri(fontFile(file), mime));
const homeFonts = fontCss("@font-face{font-family:'SUIT Variable';font-weight:100 900;font-display:swap;src:url(assets/fonts/SUIT-Variable.woff2) format('woff2');}",
  (file) => `assets/fonts/${file}`);

// 2026-12-09 확정 통합 브랜드 로고 정본(블레이드 패싯 심볼 + 퓨어 컷 워드마크)
const faviconFile = path.join(root, 'docs/디자인/브랜드로고_정본_20261209/png/favicon-32.png'), logoFile = path.join(pulseAssets, 'brand-pulse.webp');
const rep = {
  FAVICON: uri(faviconFile, 'image/png'),
  LOGO: uri(logoFile, 'image/webp'),
  UPDATED: String(catalog.updated || ''), // 바닥글 날짜(12-17): 틀에 날짜를 적어 두면 공개 때마다 낡는다
  FONTS: fonts,
  STYLE: fs.readFileSync(path.join(here, 'site-src/style.css'), 'utf8'),
  DATA: '@@DATA@@',
  LOGIC: fs.readFileSync(path.join(here, 'site-src/casting-logic.js'), 'utf8'),
  APP: fs.readFileSync(path.join(here, 'site-src/app.js'), 'utf8'),
};
const template = fs.readFileSync(path.join(here, 'site-src/template.html'), 'utf8');
const fill = (r) => {
  let p = template;
  for (const [k, v] of Object.entries(r)) if (k !== 'DATA') p = p.replace(`@@${k}@@`, () => v);
  if (/@@(?!DATA@@)\w+@@/.test(p)) throw Error('채우지 못한 자리표시가 있다');
  return p;
};
const page = fill(rep);
// 홈페이지판: 글꼴·로고·파비콘은 파일로 싣고, claude.ai에서만 쓰는 머리 표시와 내려받기 기능 요청 줄은 뺀다.
const appHome = rep.APP.replace(/^.*window\.claude\b.*\r?\n/m, '');
if (appHome === rep.APP || /claude/i.test(appHome)) throw Error('홈페이지판에서 claude.ai 전용 줄을 빼지 못했다');
// SVG 파비콘은 정본(/assets/v13/img/favicon.svg) 한 줄만, PNG 파비콘 뒤에 둔다. 원고에 옛 SVG 줄(/assets/brand/favicon.svg)이 있으면 그 줄을 바꾸고, 없으면 PNG 줄 뒤에 덧붙인다.
const SVG_FAVICON = '<link rel="icon" type="image/svg+xml" href="/assets/v13/img/favicon.svg">';
const svgFavicon = (html, label) => {
  const out = html.includes('<link rel="icon" type="image/svg+xml" href="/assets/brand/favicon.svg">')
    ? html.replace('<link rel="icon" type="image/svg+xml" href="/assets/brand/favicon.svg">', SVG_FAVICON)
    : html.replace(/<link rel="icon"[^>]*href="[^"]*favicon-32\.png">/, (m) => `${m}\n${SVG_FAVICON}`);
  const icons = out.match(/<link rel="icon"[^>]*>/g) || [];
  const svgs = icons.filter((t) => /image\/svg\+xml/.test(t));
  if (svgs.length !== 1 || icons.length < 2 || !/favicon-32\.png"/.test(icons[0]) || icons[icons.length - 1] !== SVG_FAVICON)
    throw Error(`${label} 파비콘 순서·중복 이상: ${icons.join(' ')}`);
  return out;
};
const homePage = svgFavicon(fill({ ...rep, FAVICON: 'assets/favicon-32.png', LOGO: 'assets/brand-pulse.webp', FONTS: homeFonts, APP: appHome })
  .replace(/<meta name="claude:[^>]*>\r?\n?/, ''), '홈페이지판');
if (!homePage.includes('/assets/v13/img/favicon.svg')) throw Error('홈페이지판 SVG 파비콘 치환 실패');
// 11-03부터 「우리 광고 문장으로 듣기」 서버 주소(say)를 어느 판에도 넣지 않는다 — 화면에 듣기 칸이 없다.
const dataJson = (d) => JSON.stringify(d).replace(/</g, '\\u003c');
const withData = (html, d = data) => html.replace('@@DATA@@', () => dataJson(d));
// claude.ai 판(artifact.html)은 한 판에 함께 올릴 수 있는 파일이 511개까지다(10-21 열두 명이 766개). 그 판에서만 대표 사진 말고는
// 작은 판(s, 720px)을 큰 판(l, 1600px)으로 합치고, 움직이는 사진이 있어 쓰이지 않는 웃음 사진(alt)을 뺀다. 홈페이지판은 둘 다 쓴다.
const big = (p) => (p && p.l ? { ...p, s: p.l } : p);
const slim = {
  ...data,
  groups: data.groups.map((g) => ({ ...g, logo: g.logo ? uri(groupLogos[g.logo], 'image/webp') : '', cuts: g.cuts.map(big) })),
  models: data.models.map((m) => ({
    ...m,
    wall: { src: null, poster: m.hero.l, line: m.wall.line }, // 파일 한도 때문에 이 판의 모델 벽은 대표 사진으로 선다
    shots: Object.fromEntries(Object.entries(m.shots).map(([k, v]) => [k, k === 'hero' || k === 'hair-1' ? v : big(v)])),
    alt: m.loop ? null : m.alt,
    scenes: m.scenes.map(big),
    tagged: m.tagged.map(big),
  })),
};
// 11-02 아이돌 두 팀 여덟 명이 들어오며 위처럼 합쳐도 약 720개라 한 판에 다 담기지 않는다. 기존 열세 명(456개)은 그대로 두고,
// 그룹 멤버는 이 판에서만 대표·움직임·키 띠·단체 컷을 먼저 담고 나머지 사진을 아래 차례로 한도(511) 안에서만 남긴다.
// 콘셉트 룩 장면이 먼저(그룹 페이지), 그다음 전신·룩·웃음…, 일상 장면 사진과 전신 각도는 맨 뒤라 대개 이 판에서 빠진다(홈페이지판은 전부).
const CLAUDE_MAX = 511;
const SLIM_ORDER = ['scene:concept', 'fullbody', 'look-1', 'exp-smile', 'look-2', 'context', 'angle-front', 'angle-left', 'hair-2', 'hair-3', 'hands', 'skin', 'angle-right', 'angle-back', 'exp-angry', 'exp-surprised', 'full-left', 'full-back', 'full-45', 'scene'];
{
  const refsOf = (d) => new Set((JSON.stringify(d).match(/"(?:img|voice|video)\/[^"]+"/g) || []).map((x) => x.slice(1, -1)));
  const kept = new Map(); // 코드 → 남길 사진 key(shots의 key 또는 scene:<id>)
  const optional = (m) => [...Object.keys(m.shots).filter((k) => k !== 'hero' && k !== 'hair-1'), ...m.scenes.map((s) => 'scene:' + s.id)];
  const view = (m) => {
    const keep = kept.get(m.code);
    if (!keep) return m;
    const shots = Object.fromEntries(Object.entries(m.shots).filter(([k]) => k === 'hero' || k === 'hair-1' || keep.has(k)));
    const scenes = m.scenes.filter((s) => keep.has('scene:' + s.id));
    const live = refsOf({ shots, scenes });
    return { ...m, shots, scenes, tagged: m.tagged.filter((t) => live.has(t.l)) };
  };
  const members = slim.models.filter((m) => m.group || m.solo);
  for (const m of members) kept.set(m.code, new Set());
  const total = () => refsOf({ ...slim, models: slim.models.map(view) }).size;
  let n = total();
  for (const step of SLIM_ORDER) {
    for (const m of members) {
      const keys = optional(m).filter((k) => !kept.get(m.code).has(k) && (step === 'scene:concept' ? k.startsWith('scene:') && m.scenes.find((s) => 'scene:' + s.id === k).concept : step === 'scene' ? k.startsWith('scene:') : k === step));
      for (const k of keys) {
        if (n >= CLAUDE_MAX) break;
        kept.get(m.code).add(k);
        const next = total();
        if (next > CLAUDE_MAX) { kept.get(m.code).delete(k); continue; }
        n = next;
      }
    }
  }
  slim.models = slim.models.map(view);
  const cut = members.reduce((t, m) => t + optional(m).length - kept.get(m.code).size, 0);
  if (cut) console.log(`claude.ai 판: 그룹 멤버 사진 ${cut}장을 이 판에서만 뺐다(한도 ${CLAUDE_MAX}, 홈페이지판은 전부)`);
}
// 화면에 나가는 글에 만든 도구 이름이 섞이지 않았는지 본다
const banned = /Gemini|Nano ?Banana|Higgsfield|Soul 2|Vertex|LoRA|pls_f0|MediaPipe|Leda|Aoede|Laomedeia|SYNK-LoRA|Typecast|타입캐스트|tc_[0-9a-f]{8}/i;
const leak = JSON.stringify(data).match(banned);
if (leak) throw Error('공개 자료에 도구 이름이 들어 있다: ' + leak[0]);
const licenses = ['SUIT/LICENSE_OFL.txt', 'InterTight/OFL.txt', 'DM_Mono/OFL.txt']
  .map((p) => fs.readFileSync(path.join(root, 'docs/브랜드_폰트', p), 'utf8')).join('\n\n');
const split = (p) => { const cut = p.indexOf('</style>') + '</style>'.length; return [p.slice(0, cut), p.slice(cut)]; };
const [head, body] = split(page), [homeHead, homeBody] = split(homePage);
const lic = `\n<!-- Embedded font licenses\n${licenses}\n-->`;
fs.writeFileSync(path.join(out, 'artifact.html'), withData(head + lic + body, slim));
// claude.ai에 함께 올릴 파일 목록(artifact.html이 가리키는 그림·영상 — voice/는 11-03부터 없어야 하고, 남으면 아래에서 멈춘다)
const refs = [...new Set((fs.readFileSync(path.join(out, 'artifact.html'), 'utf8').match(/"(?:img|voice|video)\/[^"]+"/g) || []).map((x) => x.slice(1, -1)))].sort();
fs.writeFileSync(path.join(here, 'jobs', '_publish-files.json'), JSON.stringify(refs.map((p) => ({ path: p }))));

// 홈페이지판(index.html) — 공개 주소는 synk.im/pulse/casting/(10-22 유호님 「지금 공개해둬야지」). 글꼴·로고·파비콘·공유 그림을 site/assets/에 둔다.
const HOME_URL = 'https://synk.im/pulse/casting/';
const homeFiles = {
  'assets/fonts/SUIT-Variable.woff2': 브랜드폰트.woff2(), // 지문이 다르면 여기서 멈춘다
  ...Object.fromEntries(['SYNKLatin-Regular.woff2', 'SYNKLatin-SemiBold.woff2', 'SYNKLatin-Bold.woff2', 'DMMono.ttf', 'NotoSerifKR-300.woff2'].map((f) => [`assets/fonts/${f}`, fs.readFileSync(fontFile(f))])),
  'assets/brand-pulse.webp': fs.readFileSync(logoFile),
  'assets/favicon-32.png': fs.readFileSync(faviconFile),
  ...Object.fromEntries(Object.entries(groupLogos).map(([rel, file]) => [rel, fs.readFileSync(file)])),
};
for (const [rel, buf] of Object.entries(homeFiles)) { fs.mkdirSync(path.dirname(path.join(out, rel)), { recursive: true }); fs.writeFileSync(path.join(out, rel), buf); }
// 공유 미리보기 그림(1200×630): 대표 사진을 명단 순서로 두 줄 칸에(12-15부터 화면 명단 10명이라 5 + 5)
execFileSync('python', [path.join(here, 'make-og.py'), path.join(out, 'assets/og.jpg'), ...data.models.map((m) => path.join(out, m.hero.l || m.hero.s))], { stdio: 'inherit' });
const ogToken = require('node:crypto').createHash('sha256').update(fs.readFileSync(path.join(out, 'assets/og.jpg'))).digest('hex').slice(0, 12);
const desc = (template.match(/<meta name="description" content="([^"]*)">/) || [])[1] || '';
const EN_URL = 'https://synk.im/en/pulse/casting/';
const hreflang = `<link rel="alternate" hreflang="ko" href="${HOME_URL}"><link rel="alternate" hreflang="en" href="${EN_URL}"><link rel="alternate" hreflang="x-default" href="${HOME_URL}">`;
const homeMeta = `<link rel="canonical" href="${HOME_URL}">${hreflang}`
  + `<meta property="og:type" content="website"><meta property="og:url" content="${HOME_URL}"><meta property="og:title" content="SYNK PULSE 캐스팅북">`
  + `<meta property="og:description" content="${desc}"><meta property="og:image" content="${HOME_URL}assets/og.jpg?v=${ogToken}">`
  + '<meta property="og:image:width" content="1200"><meta property="og:image:height" content="630"><meta name="twitter:card" content="summary_large_image">'
  + '<link rel="preload" href="assets/fonts/SUIT-Variable.woff2" as="font" type="font/woff2" crossorigin>'
  + '<link rel="preload" href="assets/fonts/NotoSerifKR-300.woff2" as="font" type="font/woff2" crossorigin>\n';
const homeLic = `\n<!-- Font licenses (assets/fonts)\n${licenses}\n-->`;
const homeHtml = withData(`<!doctype html>\n<html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">${homeMeta}${homeHead}${homeLic}</head>\n<body>${homeBody}</body></html>\n`);
// 공개 페이지라 글 전체에서 만든 도구 이름·작업 자리 경로를 한 번 더 본다(공개 도구·배포 점검도 보지만 빌드에서 먼저 멈춘다)
// 12-08 유호님 승인: 브랜드 맞춤 전속 제작의 고객사 납품 자산 표기 「LoRA」는 허용하되, 내부 식별자 SYNK-LoRA와 모든 외부 제작 도구명은 차단 유지
const leakOf = (h) => h.match(/claude|chat ?gpt|\bgpt|codex|openai|gemini|typecast|타입캐스트|higgsfield|힉스필드|fable|페이블|아르곤|\bargon|comfy|minimax|seedance|\bkling|nano ?banana|지피티|클로드|제미나이|synk-vendor|\.tmp\/|SYNK-LoRA|[A-Z]:[\\/]Users/i);
const homeLeak = leakOf(homeHtml);
if (homeLeak) throw Error('홈페이지판에 만든 도구 이름·작업 경로가 있다: ' + homeLeak[0]);
// 11-03 모델별 견본 목소리(voice/ · say)는 뺐다 — 모델별 견본 목소리 경로와 단추가 다시 들어가지 않게 멈춘다(맞춤 제작 데모 media/*.mp3 제외)
const voiceHits = (h) => h.match(/"voice\/[^"]+"|data-act="(?:voice|vsel|say)"|\/api\/say/g) || [];
const voiceLeft = [...voiceHits(homeHtml), ...voiceHits(fs.readFileSync(path.join(out, 'artifact.html'), 'utf8'))];
if (voiceLeft.length) throw Error('견본 목소리는 11-03에 뺐는데 페이지에 남아 있다: ' + [...new Set(voiceLeft)].slice(0, 5).join(', '));
// 줄끝은 LF로 — 공개본(synk-policy)이 LF라, Windows 작업본의 CRLF 원고를 그대로 쓰면 다시 올릴 때마다 파일 전체가 바뀐 것으로 잡힌다(10-23 Fable P3)
fs.writeFileSync(path.join(out, 'index.html'), homeHtml.replace(/\r\n/g, '\n'));

// 영문판(site/en/index.html) — 공개 주소 synk.im/en/pulse/casting/. 영문 카피와 원고는 네온이 쓴 i18n-en.json · template-en.html 그대로(12-07 확정)
// 화면 자료는 한국어판과 같은 data에 고정 문구표(i18n)만 더 싣고, 그림 · 영상 · 소리 · 글꼴은 /pulse/casting/의 파일을 함께 쓴다.
// (tests/pulse-casting-browser.test.cjs가 이 묶음을 그대로 읽어 영문판 시험 문서를 만든다 — 끝 표시 줄까지)
const EN_ASSET = '/pulse/casting/';
const enAssetPaths = (html) => html.replace(/(?<![\w-])(src|poster|data-src|data-poster|data-video|data-audio|data-a|data-b)="(img|media|video)\//g, `$1="${EN_ASSET}$2/`);
const enStylePaths = (css) => css.replace(/url\((['"]?)(img|media|video|assets)\//g, `url($1${EN_ASSET}$2/`);
const enHtmlOpen = `<html lang="en" data-asset-base="${EN_ASSET}">`;
// 영문판 경로 끝
const i18nEn = JSON.parse(fs.readFileSync(path.join(here, 'site-src/i18n-en.json'), 'utf8'));
const templateEn = enAssetPaths(fs.readFileSync(path.join(here, 'site-src/template-en.html'), 'utf8'));
const enFonts = fontCss(`@font-face{font-family:'SUIT Variable';font-weight:100 900;font-display:swap;src:url(${EN_ASSET}assets/fonts/SUIT-Variable.woff2) format('woff2');}`,
  (file) => `${EN_ASSET}assets/fonts/${file}`);
let enPage = templateEn;
for (const [k, v] of Object.entries({ ...rep, FAVICON: `${EN_ASSET}assets/favicon-32.png`, LOGO: `${EN_ASSET}assets/brand-pulse.webp`, FONTS: enFonts, STYLE: enStylePaths(rep.STYLE), APP: appHome })) if (k !== 'DATA') enPage = enPage.replace(`@@${k}@@`, () => v);
if (/@@(?!DATA@@)\w+@@/.test(enPage)) throw Error('영문판 원고에 채우지 못한 자리표시가 있다');
enPage = svgFavicon(enPage.replace(/<meta name="claude:[^>]*>\r?\n?/, ''), '영문판');
if (!enPage.includes('/assets/v13/img/favicon.svg')) throw Error('영문판 SVG 파비콘 치환 실패');
const descEn = (templateEn.match(/<meta name="description" content="([^"]*)">/) || [])[1] || i18nEn.description || '';
const enMeta = `<link rel="canonical" href="${EN_URL}">${hreflang}`
  + `<meta property="og:type" content="website"><meta property="og:url" content="${EN_URL}"><meta property="og:title" content="SYNK PULSE Casting Book">`
  + `<meta property="og:description" content="${descEn}"><meta property="og:image" content="${HOME_URL}assets/og.jpg?v=${ogToken}">`
  + '<meta property="og:image:width" content="1200"><meta property="og:image:height" content="630"><meta name="twitter:card" content="summary_large_image">'
  + `<link rel="preload" href="${EN_ASSET}assets/fonts/SYNKLatin-Regular.woff2" as="font" type="font/woff2" crossorigin>`
  + `<link rel="preload" href="${EN_ASSET}assets/fonts/NotoSerifKR-300.woff2" as="font" type="font/woff2" crossorigin>\n`;
const [enHead, enBody] = split(enPage);
const enData = { ...data, shareBase: EN_URL, i18n: i18nEn };
const enHomeHtml = withData(`<!doctype html>\n${enHtmlOpen}<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">${enMeta}${enHead}${homeLic}</head>\n<body>${enBody}</body></html>\n`, enData);
const enLeak = leakOf(enHomeHtml);
if (enLeak) throw Error('영문판에 만든 도구 이름·작업 경로가 있다: ' + enLeak[0]);
const enVoice = voiceHits(enHomeHtml);
if (enVoice.length) throw Error('영문판에 견본 목소리가 남아 있다: ' + [...new Set(enVoice)].slice(0, 5).join(', '));
// site/en/에는 index.html만 둔다(미디어는 /pulse/casting/을 함께 쓴다) — 지난 빌드가 남긴 다른 파일이 있으면 멈춘다
const enDir = path.join(out, 'en');
fs.mkdirSync(enDir, { recursive: true });
const enExtra = fs.readdirSync(enDir).filter((f) => f !== 'index.html');
if (enExtra.length) throw Error('site/en/에는 index.html만 둔다(미디어 복사 금지): ' + enExtra.join(', '));
fs.writeFileSync(path.join(enDir, 'index.html'), enHomeHtml.replace(/\r\n/g, '\n'));
const size = (p) => (fs.statSync(path.join(out, p)).size / 1024 / 1024).toFixed(2) + 'MB';
console.log('모델', data.models.map((m) => `${m.code} ${m.name} 컷${m.shotCount} 장면${m.scenes.length}${m.loop ? ' 움직임' : ''}${m.spec ? ' 명세서' : ''}`).join(' / '), `· 견본 목소리 ${voiceLeft.length}(11-03 뺌)`);
if (missing.length) console.log('빠진 것', missing.join(', '));
console.log('index.html', size('index.html'), '· en/index.html', size('en/index.html'), '· artifact.html', size('artifact.html'), `· claude.ai 판 파일 ${refs.length}개`);
if (refs.length > 511) console.log('경고: claude.ai 판 파일이 한 판 한도 511개를 넘는다');
