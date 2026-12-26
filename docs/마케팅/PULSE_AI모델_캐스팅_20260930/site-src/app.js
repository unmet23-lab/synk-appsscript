/* SYNK PULSE 캐스팅북 리디자인 — 2026-12-08 (승인 시안 docs/디자인/PULSE_캐스팅북_리디자인_20261208/app.js 이식)
   뷰: #roster(기본) · #all · #lineup · #m-<code>[-<탭>] · #pkg · #pkg-inq · #p-<share>[-inq]
   구판 주소도 연다: #board · #swipe → 로스터, #row[-<code>] → 전체(또는 모델 북), #g-<팀> → 로스터의 그 팀,
   #m-<code>-book|dig|hair|prof … → 새 탭(없는 탭 · 옛 motion은 화보), #F12 → 모델 북.
   자료는 build-site.cjs가 심은 <script id="data">를 바로 읽는다. 판단(추천 · 문의 글 · 공유 코드 · 조사)은 casting-logic.js(전역 CastingLogic)만 쓴다. */
(() => {
  'use strict';
  const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const smooth = still ? 'auto' : 'smooth';
  const KEY = 'pulse-casting-v3'; // 구판(10-18~)과 같은 자리 — 담은 모델 · 헤어 · 메모 · 광고 내용(옛 ask)을 이어받는다
  const L = window.CastingLogic;
  const E = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  // 12-08 영문판(/en/pulse/casting/): <html lang="en" data-asset-base="/pulse/casting/">이면 영문 문구표(D.i18n)를 쓰고,
  // 그림 · 영상 · 소리 · 글꼴은 한국어판 폴더(/pulse/casting/)의 같은 파일을 함께 쓴다(영문판 폴더에는 index.html만 있다).
  const IS_EN = document.documentElement.lang === 'en';
  const ASSET_BASE = document.documentElement.dataset.assetBase || '';
  // 사진 주소: 심은 그림(data:) · 바깥 주소 · 절대 경로는 그대로, 나머지는 이 문서 기준 상대 경로(img/… — artifact.html 파일 목록과 같은 꼴)
  // ASSET_BASE가 있으면(영문판) img/ · media/ · video/ · assets/ 상대 경로 앞에 붙인다.
  const P = (p) => {
    if (!p) return '';
    const s = String(p);
    if (/^(?:data:|https?:\/\/|\/)/.test(s)) return s;
    const r = s.replace(/^\.\//, '');
    return ASSET_BASE && /^(?:img|media|video|assets)\//.test(r) ? ASSET_BASE + r : r;
  };
  const pad2 = (n) => String(n).padStart(2, '0');
  const noDot = (s) => String(s ?? '').replace(/\s*·\s*/g, ', ');
  const hasKo = (s) => /[가-힣ㄱ-ㅎ]/.test(String(s));
  const mono = (s) => (hasKo(s) ? E(s) : `<span class="num">${E(s)}</span>`);
  // 자료(build-site.cjs가 심은 <script id="data">). 영문판은 i18n(i18n-en.json 고정 문구표)이 함께 온다.
  const D = JSON.parse(document.getElementById('data').textContent);
  const I18N = IS_EN && D.i18n && typeof D.i18n === 'object' ? D.i18n : null;
  const EN = !!I18N;
  const UI = (I18N && I18N.ui) || {};
  const fmt = (t, vars) => String(t).replace(/\{(\w+)\}/g, (_, k) => (vars && vars[k] != null ? String(vars[k]) : ''));
  // tx(키, 한국어): 영문판이면 고정 문구표(I18N.ui)의 그 키, 아니면 한국어 그대로
  const tx = (key, ko, vars) => (EN && UI[key] != null ? fmt(UI[key], vars) : ko);

  const PHOTO_KEYS = ['hero', 'look-1', 'exp-smile', 'look-2', 'fullbody', 'context', 'hands', 'skin'];
  const DIGI_KEYS = ['angle-front', 'angle-left', 'angle-right', 'angle-back', 'exp-smile', 'exp-angry', 'exp-surprised', 'hair-2', 'hair-3'];
  const CMP_KEYS = ['hero', 'exp-smile', 'fullbody', 'look-1', 'look-2', 'angle-front'];
  const CMP_KO = EN && I18N.shotLabels ? { ...I18N.shotLabels } : { hero: '기본', 'exp-smile': '웃음', fullbody: '전신', 'look-1': '룩 1', 'look-2': '룩 2', 'angle-front': '정면' };
  const TICKS = [150, 160, 170, 180, 190];
  const BES_KEYS = ['brand', 'mascot', 'founder'];
  const BES_TYPES_KO = ['브랜드 전속 모델과 풀 캠페인', '3D 오리지널 IP와 마스코트', '대표님과 글로벌 다국어 트윈'];
  const BES_TYPES = EN && Array.isArray(I18N.besTypes) && I18N.besTypes.length === 3 ? I18N.besTypes.slice() : BES_TYPES_KO;
  // 옛 형태 이름(브랜드 전용 AI 모델 등)으로 저장된 조합도 새 구성으로 잇는다(영문판은 한국어판에서 고른 구성도 같은 순서로 잇는다)
  const BES_OLD = { '브랜드 전용 AI 모델': BES_TYPES[0], '가게 전용 마스코트': BES_TYPES[1], '대표 또는 직원 전용 모델': BES_TYPES[2], '대표 직원 디지털 모델': BES_TYPES[2] };
  if (EN) BES_TYPES_KO.forEach((t, i) => { BES_OLD[t] = BES_TYPES[i]; });
  const keyOfType = (t) => BES_KEYS[Math.max(0, BES_TYPES.indexOf(t))];
  const typeOfKey = (k) => BES_TYPES[Math.max(0, BES_KEYS.indexOf(k))];
  // 3초 맞춤 프로덕션 찾기: 업종 넷, 업종을 고르면 먼저 켜는 구성, 구성과 업종 조합마다 한 줄 추천
  const BES_INDS_KO = ['뷰티, 패션, 라이프스타일', '카페, 음식점, 로컬 가게', '병원, 교육, 전문직, 기업', '앱, IT, 온라인 스토어'];
  const BES_INDS = EN && Array.isArray(I18N.besInds) && I18N.besInds.length === 4 ? I18N.besInds.slice() : BES_INDS_KO;
  const BES_IND_OLD = {};
  if (EN) BES_INDS_KO.forEach((t, i) => { BES_IND_OLD[t] = BES_INDS[i]; });
  const BES_REC = { [BES_INDS[0]]: BES_TYPES[0], [BES_INDS[1]]: BES_TYPES[1], [BES_INDS[2]]: BES_TYPES[2], [BES_INDS[3]]: BES_TYPES[0] };
  const BES_NOTE = EN && I18N.besNotes ? Object.fromEntries(BES_KEYS.map((k, ti) => [BES_TYPES[ti], Object.fromEntries(BES_INDS.map((ind, ii) => [ind, ((I18N.besNotes[k] || {})[ii]) || '']))])) : {
    [BES_TYPES[0]]: {
      [BES_INDS[0]]: '뷰티와 패션 브랜드에 가장 추천합니다. 제품 용기와 라벨을 100% 보존한 상세페이지 화보부터 15초 3D 제품 CG 브랜드 필름까지 한 번에 세워 드립니다.',
      [BES_INDS[1]]: '우리 매장과 음료, 디저트 실물을 그대로 살린 전속 모델 화보와 계절 신메뉴 실사 광고 영상을 촬영 없이 이어 갑니다.',
      [BES_INDS[2]]: '신뢰감 있는 전속 브랜드 모델과 전용 목소리로 홈페이지, 서비스 소개 영상, 메타 광고 소재를 한 톤으로 정리합니다.',
      [BES_INDS[3]]: '앱과 커머스 브랜드에 가장 추천합니다. 실제 제품과 앱 화면을 자연스럽게 결합한 전속 모델 화보와 15초 성과형 광고 필름을 제작합니다.',
    },
    [BES_TYPES[1]]: {
      [BES_INDS[0]]: '패키지와 팝업스토어에서 눈에 띄는 3D 마스코트를 4면 턴어라운드, 표정 9종, 실물 굿즈와 움직이는 숏폼 영상까지 한 세트로 구축합니다.',
      [BES_INDS[1]]: '카페와 로컬 브랜드에 가장 추천합니다. 4면 3D 턴어라운드와 표정 9종 시트, 굿즈 패키지, 실제 움직이는 3D 숏폼 영상까지 하나의 브랜드 IP로 구축해 드립니다.',
      [BES_INDS[2]]: '딱딱해 보이기 쉬운 의료, 교육, 기업 서비스를 친근하게 풀어 주는 3D 마스코트 IP와 이모티콘, 안내 숏폼을 제작합니다.',
      [BES_INDS[3]]: '앱 온보딩과 알림톡, 상세페이지, 릴스 광고까지 하나로 묶는 3D 브랜드 마스코트 턴어라운드와 표정 9종, 무빙 영상을 세워 드립니다.',
    },
    [BES_TYPES[2]]: {
      [BES_INDS[0]]: '브랜드 창립자가 직접 제품 철학을 전하는 한국어, 영어, 일본어 글로벌 런칭 영상과 숏폼을 촬영 없이 매주 발행합니다.',
      [BES_INDS[1]]: '사장님이 직접 신메뉴와 매장 이야기를 전하는 숏폼과 외국인 관광객용 영어, 일본어 안내 영상을 촬영 부담 없이 제작합니다.',
      [BES_INDS[2]]: '병원장, 강사, B2B 대표님께 가장 추천합니다. 단 한 번의 기준 촬영으로 매주 촬영 없이 한국어, 영어, 일본어 설명과 강의 영상을 꾸준히 발행할 수 있습니다.',
      [BES_INDS[3]]: '제품 데모와 업데이트 브리핑, 해외 투자자와 고객 대상 다국어 소개 영상을 대표님 디지털 트윈으로 빠르게 발행합니다.',
    },
  };
  // 02 오리지널 캐릭터 6종(12-08 정본 화보, 유주 · 비토 새 모습과 모루는 12-20). 차례는 원고(template.html)의 data-i와 같고, 화보 라이트박스와 캐릭터 협업 문의 글이 함께 쓴다.
  // video는 5초 스튜디오 모션 루프다. 유주, 비토, 모루는 12-27에 새 모습의 3D로 만든 것(-3d)이고, 이름에 -3d가 없는 유주와 비토 영상은 옛 모습이라 쓰지 않는다. 공개 후보 모음이 index.html에서 큰따옴표 경로를 잡으므로 큰따옴표로 적는다.
  const ORIG_CHARS = EN && Array.isArray(I18N.chars) && I18N.chars.length ? I18N.chars.map((c) => ({ ...c })) : [
    { id: 'mongle', name: '몽글', en: 'MONGLE', src: 'img/mongle-studio-169.webp', video: "video/char-mongle.mp4", label: '자연광 스튜디오 받침 위에 놓인 산호색 양모 펠트 캐릭터 몽글' },
    { id: 'solio', name: '솔리오', en: 'SOLIO', src: 'img/solio-studio-169.webp', video: "video/char-solio.mp4", label: '자연광 스튜디오 받침 위로 떠 있는 새틴 매트 블랙 구체 솔리오' },
    { id: 'noya', name: '노야', en: 'NOYA', src: 'img/noya-studio-169.webp', video: "video/char-noya.mp4", label: '자연광 스튜디오 받침 위의 미드나이트 인디고 벨벳 고양이 정령 노야' },
    { id: 'yuzu', name: '유주', en: 'YUZU', src: 'img/yuzu-studio-169.webp', video: "video/char-yuzu-3d.mp4", label: '자연광 스튜디오 받침 위의 초록 잎 달린 연한 레몬빛 골지 니트 후드 요정 유주' },
    { id: 'bito', name: '비토', en: 'BITO', src: 'img/bito-studio-169.webp', video: "video/char-bito-3d.mp4", label: '자연광 스튜디오 받침 위의 흰 헬멧과 하늘색 패딩 우주복 꼬마 우주비행사 캐릭터 비토' },
    { id: 'moru', name: '모루', en: 'MORU', src: 'img/moru-studio-169.webp', video: "video/char-moru-3d.mp4", label: '자연광 스튜디오 받침 위의 물결 앞머리 흰 털북숭이 캐릭터 모루' },
  ];
  const charOf = (id) => ORIG_CHARS.find((c) => c.id === id);
  // 11-03 견본 목소리를 뺐다 — 모델 북의 목소리 자리는 안내 한 줄만
  const VOICE_LINE = '목소리는 캠페인 장면과 언어에 맞춰 연기로 제작하며 시안 단계에서 직접 확인하실 수 있습니다.';

  // 문의 보낼 곳 — 기존 캐스팅북(site-src/app.js)과 같은 양식 · 칸 번호
  const CONTACT = { email: 'hello@synk.im', form: 'https://docs.google.com/forms/d/e/1FAIpQLSc4Z1BdhPxMi0bWP7enSganI4xCIsTcCxRJ8EpxiWRxyVfsIg/viewform',
    type: ['entry.1425474537', 'PULSE · 제작 협업·작품 이용·광고'], text: 'entry.1372278933' };
  const FORM_MAX = 6000, MAIL_MAX = 1800;
  const fitUrl = (base, key, text, max) => { const full = `${base}&${key}=${encodeURIComponent(text)}`; return full.length <= max ? full : base; };
  const formUrl = (text) => fitUrl(`${CONTACT.form}?usp=pp_url&${CONTACT.type[0]}=${encodeURIComponent(CONTACT.type[1])}`, CONTACT.text, text, FORM_MAX);
  const mailUrl = (subject, text) => fitUrl(`mailto:${CONTACT.email}?subject=${encodeURIComponent(subject)}`, 'body', text, MAIL_MAX);

  /* ───── 자료 ───── */
  // 빌드가 정제 칸(nameEn · positionClean · fitsClean · kind …)을 붙여 보낸다. 칸이 빠진 자료(시험 자료 · 옛 빌드)도 깨지지 않게 여기서 채운다.
  const shotNone = { s: '', l: '', label: '' };
  D.groups = (Array.isArray(D.groups) ? D.groups : []).map((g) => ({ kind: '', kindEn: '', stagePos: '50% 22%', teaserUrl: '', logo: '', line: '', why: '', look: '', ...g, nameKo: g.nameKo || g.name || g.id,
    cuts: Array.isArray(g.cuts) ? g.cuts : [], members: (g.members || []).map((x) => ({ ...x, positionClean: x.positionClean || noDot(x.position) })) }));
  const groupByMember = new Map();
  D.groups.forEach((g) => g.members.forEach((x) => { if (x && x.code) groupByMember.set(x.code, g.id); }));
  const soloSet = new Set((Array.isArray(D.solos) ? D.solos : []).map((s) => s && s.code).filter(Boolean));
  D.models = (Array.isArray(D.models) ? D.models : []).map((m) => (m && !m.group && groupByMember.has(m.code) ? { ...m, group: groupByMember.get(m.code) } : m && !m.solo && soloSet.has(m.code) ? { ...m, solo: true } : m))
    .filter((m) => m && (m.solo || D.groups.some((g) => g.id === m.group))).map((m) => {
    const shots = m.shots && typeof m.shots === 'object' ? m.shots : {};
    return { ...m, nameEn: m.nameEn || String(m.code), positionClean: m.positionClean || noDot(m.position), fitsClean: Array.isArray(m.fitsClean) ? m.fitsClean : (m.fits || []).map(noDot),
      rolesClean: Array.isArray(m.rolesClean) ? m.rolesClean : (m.roles || []).map(noDot), tagline: m.tagline || '', build: m.build || '', sizes: m.sizes || {}, body: m.body || {}, colors: m.colors || [],
      hair: Array.isArray(m.hair) && m.hair.length ? m.hair : [{ label: '기본' }], shots, hero: m.hero || shots.hero || shotNone };
  });
  // 영문판: 고정 문구표(I18N)의 그룹 · 멤버 문구로 화면 칸을 바꾼다. 추천 판단(fits · industries · moods)은 한국어 원본 그대로 둔다.
  if (EN) {
    const G = I18N.groups || {}, M = I18N.models || {}, SL = I18N.shotLabels || {};
    D.groups = D.groups.map((g) => {
      const t = G[g.id] || {};
      const cuts = g.cuts.map((c, i) => { const tc = (t.cuts || [])[i] || {}; return { ...c, place: tc.place || '', label: tc.label || '' }; });
      const members = g.members.map((x) => ({ ...x, positionClean: (M[x.code] && M[x.code].position) || x.positionClean }));
      return { ...g, name: t.name || g.name, nameKo: t.name || g.name, kind: t.kind || g.kindEn || '', line: t.line || '', why: t.why || '', look: t.look || '', cuts, members };
    });
    D.models = D.models.map((m) => {
      const t = M[m.code] || {};
      const hairEn = Array.isArray(t.hair) ? t.hair : [];
      const shots = Object.fromEntries(Object.entries(m.shots).map(([k, v]) => [k, v && typeof v === 'object' ? { ...v, label: SL[k] || v.en || k } : v]));
      return { ...m, name: t.name || m.nameEn, nameEn: t.name || m.nameEn, positionClean: t.position || m.positionClean, tagline: t.tagline || '', build: t.build || '',
        fitsClean: Array.isArray(t.fits) ? t.fits.slice() : [], direction: null,
        hair: m.hair.map((h, i) => ({ ...h, label: hairEn[i] || `${SL['hair-' + (i + 1)] || ''}` })), shots,
        hero: m.hero && typeof m.hero === 'object' ? { ...m.hero, label: SL.hero || m.hero.label } : m.hero };
    });
  }
  const TAX = { industries: D.industries || [], moods: D.moods || [], genderWords: D.genderWords || {} };

  /* ───── 상태 ───── */
  const state = (() => {
    let v = null, migrated = false;
    try { v = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch { v = null; }
    if (!v) {
      let v2 = null;
      try { v2 = JSON.parse(localStorage.getItem('pulse-casting-v2') || 'null'); } catch { v2 = null; }
      if (v2 && typeof v2 === 'object') {
        migrated = true;
        const pkg2 = Array.isArray(v2.pkg) ? v2.pkg.map((x) => (typeof x === 'string' ? x : x && x.code)).filter(Boolean) : [];
        v = { pkg: pkg2, sel: v2.sel && typeof v2.sel === 'object' ? v2.sel : {}, q: typeof v2.ask === 'string' ? v2.ask : '' };
      }
    }
    const o = Object.assign({ pkg: [], droppedPkg: [], sel: {}, q: '', lead: '', team: '', inqMode: 'artist', besType: BES_TYPES[0], besInd: BES_INDS[0], allF: 'all', pkgMode: 'cards', cmpShot: 'hero', luF: 'all' }, v && typeof v === 'object' ? v : {});
    if (typeof o.ask === 'string' && !o.q) o.q = o.ask; // 구판의 광고 내용 칸(ask)은 찾기 바(q)로 이어받는다
    delete o.ask; delete o.format;
    if (typeof o.q !== 'string') o.q = '';
    o._migrated = migrated;
    return o;
  })();
  const save = () => { try { const out = { ...state }; delete out._migrated; localStorage.setItem(KEY, JSON.stringify(out)); } catch { /* 저장 안 됨 */ } };
  const byCode = (c) => D.models.find((m) => m.code === c);
  const groupOf = (id) => D.groups.find((g) => g.id === id);
  const teamMembers = (g) => (g ? g.members.map((x) => byCode(x.code)).filter(Boolean) : []);
  const soloModels = () => D.models.filter((m) => m.solo);
  const groupTagOf = (m) => { const g = groupOf(m.group); return g ? g.name : ''; };
  const RETIRED_NAMES = EN
    ? { F09: 'Serin', F10: 'Mia', F11: 'Soi', F15: 'Bonnie', M09: 'Jaeyoon', M10: 'Yuchan' }
    : { F09: '세린', F10: '미아', F11: '소이', F15: '보니', M09: '재윤', M10: '유찬' };
  const formatMissing = (codes) => codes.map((c) => (RETIRED_NAMES[c] ? `${c} ${RETIRED_NAMES[c]}` : c)).join(', ');
  let shownDroppedPkg = [];
  function cleanState() {
    // 화면 명단(2팀 8명 + 솔로 2명) 밖의 옛 코드는 담은 모델에서 거른다. 빠진 코드는 #pkg 안내 전까지 저장값에 유지한다.
    const rawPkg = (Array.isArray(state.pkg) ? state.pkg : []).filter((c, i, a) => a.indexOf(c) === i);
    const prevDropped = (Array.isArray(state.droppedPkg) ? state.droppedPkg : []).filter((c) => typeof c === 'string' && !byCode(c));
    const removed = rawPkg.filter((c) => !byCode(c));
    state.droppedPkg = [...new Set([...prevDropped, ...removed])];
    state.pkg = rawPkg.filter(byCode);
    if (!state.sel || typeof state.sel !== 'object') state.sel = {};
    for (const [c, x] of Object.entries(state.sel)) state.sel[c] = { hair: Number((x && x.hair) || 0), memo: String((x && x.memo) || '') };
    if (!groupOf(state.team)) state.team = '';
    if (BES_OLD[state.besType]) state.besType = BES_OLD[state.besType];
    if (!BES_TYPES.includes(state.besType)) state.besType = BES_TYPES[0];
    if (BES_IND_OLD[state.besInd]) state.besInd = BES_IND_OLD[state.besInd];
    if (!BES_INDS.includes(state.besInd)) state.besInd = BES_INDS[0];
    if (typeof state.q !== 'string') state.q = '';
  }
  cleanState();
  if (state._migrated) { delete state._migrated; save(); }
  const inPkg = (c) => state.pkg.includes(c);
  const selOf = (c) => (state.sel[c] = Object.assign({ hair: 0, memo: '' }, state.sel[c] || {}));
  const myItems = () => state.pkg.map((c) => { const s = selOf(c); return { code: c, hair: Number(s.hair) || 0, memo: s.memo || '' }; });
  const pick = (name, a, b) => name + L.josa(name, a, b);

  /* ───── 토스트 · 복사 ───── */
  let toastT = 0;
  function toast(msg) {
    const t = $('#toast'); t.textContent = msg; t.classList.add('on');
    clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('on'), 2600);
  }
  function copy(text, done, targetEl) {
    const fail = () => {
      if (targetEl && typeof targetEl.select === 'function') { try { targetEl.focus(); targetEl.select(); } catch { /* 무시 */ } }
      toast(tx('toastCopyFail', '자동 복사에 실패했습니다. 글자를 직접 선택해 복사해 주세요.'));
    };
    const fallback = () => {
      const ta = document.createElement('textarea'); ta.value = text; ta.setAttribute('readonly', ''); ta.style.position = 'fixed'; ta.style.opacity = '0';
      document.body.append(ta); ta.select();
      let ok = false;
      try { ok = Boolean(document.execCommand('copy')); } catch { ok = false; }
      ta.remove();
      if (ok) toast(done); else fail();
    };
    try { if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(() => toast(done), fallback); else fallback(); } catch { fallback(); }
  }

  /* ───── 각진 에디토리얼 세그먼트 탭 ───── */
  function jelly(bar, onPick) {
    const btns = $$('button', bar), tab = bar.getAttribute('role') === 'tablist';
    const A = tab ? 'aria-selected' : 'aria-pressed';
    const ind = $('.seg-ind', bar);
    const cur = () => btns.find((b) => b.getAttribute(A) === 'true') || btns[0];
    const place = (b) => {
      if (!b || !b.offsetWidth || !ind) return;
      ind.style.transform = `translateX(${b.offsetLeft}px)`;
      ind.style.width = b.offsetWidth + 'px';
    };
    const edge = () => { const m = bar.scrollWidth - bar.clientWidth; bar.classList.toggle('more-l', m > 2 && bar.scrollLeft > 2); bar.classList.toggle('more-r', m > 2 && bar.scrollLeft < m - 2); };
    const fit = () => { place(cur()); edge(); };
    const go = (b) => {
      place(b);
      const m = bar.scrollWidth - bar.clientWidth;
      if (m > 2) {
        const l = b.offsetLeft - 36, r = b.offsetLeft + b.offsetWidth + 36 - bar.clientWidth;
        if (bar.scrollLeft > l) bar.scrollTo({ left: Math.max(0, l), behavior: smooth });
        else if (bar.scrollLeft < r) bar.scrollTo({ left: Math.min(m, r), behavior: smooth });
      }
    };
    const set = (b, opt = {}) => {
      if (!b || b.disabled) return;
      btns.forEach((x) => { const on = x === b; x.setAttribute(A, String(on)); if (tab) x.tabIndex = on ? 0 : -1; });
      go(b);
      if (opt.focus) b.focus({ preventScroll: true });
      if (!opt.silent && onPick) onPick(b.dataset.v, b);
    };
    btns.forEach((b, i) => {
      b.addEventListener('click', () => set(b));
      if (tab) b.addEventListener('keydown', (e) => {
        if (e.key === 'Home' || e.key === 'End') { e.preventDefault(); set(btns[e.key === 'Home' ? 0 : btns.length - 1], { focus: true }); return; }
        const k = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
        if (k) { e.preventDefault(); set(btns[(i + k + btns.length) % btns.length], { focus: true }); }
      });
    });
    bar.classList.add('on'); bar._fit = fit;
    bar.addEventListener('scroll', edge, { passive: true });
    requestAnimationFrame(fit);
    return { set, by: (v) => btns.find((b) => b.dataset.v === v), btns, fit };
  }
  const fitAll = () => requestAnimationFrame(() => $$('.seg-bar.on').forEach((b) => b._fit && b._fit()));
  addEventListener('resize', fitAll);
  if (document.fonts) document.fonts.ready.then(fitAll);
  const bar = (v, items, opt = {}) => `<div class="seg-bar${opt.cls ? ' ' + opt.cls : ''}" role="${opt.ariaRole || 'group'}"${opt.role ? ` data-role="${opt.role}"` : ''}${opt.label ? ` aria-label="${E(opt.label)}"` : ''}><span class="seg-ind" aria-hidden="true"></span>${items.map(([val, html, dis]) => `<button type="button" data-v="${E(val)}" aria-pressed="${val === v}"${dis ? ' disabled' : ''}>${html}</button>`).join('')}</div>`;

  /* ───── 키 눈금(실측 stand.webp 같은 눈금) ───── */
  function lineupHTML(list, opts = {}) {
    const lu = `<div class="lu${opts.cols ? ' cols' : ''}" data-lu data-max="${opts.maxH || 360}"${opts.minK ? ` data-mink="${opts.minK}"` : ''} style="--n:${list.length}">
      <div class="lu-ticks" aria-hidden="true">${TICKS.map((cm) => `<span class="lu-tick" style="--cm:${cm}"><i class="num">${cm}</i></span>`).join('')}</div>
      <div class="lu-row">${list.map((m) => {
        const cls = opts.current ? (m.code === opts.current ? ' on' : ' dim') : '';
        return `<a class="lu-fig${cls}" href="#m-${E(m.code)}" style="--cm:${Number(m.height) || 160};--r:${m.stand ? m.stand.ratio : 0.36}" aria-label="${E(m.name)} ${E(m.height)}cm">${m.stand ? `<img src="${E(P(m.stand.src))}" alt="" loading="lazy">` : ''}<span class="lu-cap"><b>${E(m.name)}</b><span class="num">${E(m.height)}</span></span></a>`;
      }).join('')}</div>
    </div>`;
    return opts.minK ? `<div class="lu-scroll">${lu}</div>` : lu;
  }
  function fitLineup(lu) {
    const row = lu && $('.lu-row', lu), figs = row ? $$('.lu-fig', row) : [];
    if (!figs.length) return;
    const minK = Number(lu.dataset.mink || 0);
    if (minK) lu.style.width = '';
    if (!row.clientWidth) return;
    const gap = parseFloat(getComputedStyle(row).columnGap) || 12;
    const w = (f) => Number(f.style.getPropertyValue('--cm')) * Number(f.style.getPropertyValue('--r'));
    const room = row.clientWidth - gap * (figs.length - 1);
    const byWidth = lu.classList.contains('cols') ? (room / figs.length) * 0.9 / Math.max(...figs.map(w)) : room / figs.reduce((t, f) => t + w(f), 0);
    let k = Math.min(Number(lu.dataset.max) / 196, byWidth);
    if (minK && k < minK) {
      k = minK;
      const padL = parseFloat(getComputedStyle(lu).paddingLeft) || 0;
      lu.style.width = Math.ceil(figs.reduce((t, f) => t + w(f), 0) * k + gap * (figs.length - 1) + padL + 24) + 'px';
    }
    lu.style.setProperty('--k', Math.max(0.3, k).toFixed(4));
    lu.classList.toggle('dense', k * 10 < 16);
    const on = minK && $('.lu-fig.on', lu), sc = lu.parentElement;
    if (on && sc.classList.contains('lu-scroll')) sc.scrollLeft = on.offsetLeft + on.offsetWidth / 2 - sc.clientWidth / 2;
  }
  const luRO = typeof ResizeObserver === 'function' ? new ResizeObserver((es) => es.forEach((e) => fitLineup(e.target.closest('[data-lu]')))) : null;
  function watchLineups(scope) {
    $$('[data-lu]', scope).forEach(fitLineup);
    if (luRO) $$('[data-lu] .lu-row', scope).forEach((r) => luRO.observe(r));
  }

  /* ───── 초상 한 칸 ───── */
  function pfHTML(m, opt = {}) {
    const on = inPkg(m.code);
    return `<li class="pf${opt.dim ? ' dim' : ''}" data-code="${E(m.code)}">
      <a class="pf-a" href="#m-${E(m.code)}">
        <div class="pf-ph"><img src="${E(P(m.hero.s))}" alt="" loading="lazy">${m.alt && m.alt.s ? `<img class="alt" src="${E(P(m.alt.s))}" alt="" loading="lazy">` : ''}</div>
        <div class="pf-cap"><b>${E(m.name)}</b><span class="num">${E(m.height)}cm</span><span class="pf-pos">${opt.group && groupTagOf(m) ? `<span class="lat">${E(groupTagOf(m))}</span>` : ''}${E(m.positionClean)}</span>${opt.why ? `<span class="pf-why">${E(opt.why)}</span>` : ''}</div>
      </a>
      <button type="button" class="pf-tag${on ? ' in' : ''}" data-act="toggle" data-code="${E(m.code)}" aria-pressed="${on}" aria-label="${E(m.name)} ${on ? ADDED() : ADD()}">${on ? ADDED() : ADD()}</button>
    </li>`;
  }

  const ADD = () => tx('add', '+ 담기'), ADDED = () => tx('added', '담김');
  /* ───── 쇼트리스트 담기 · 빼기 ───── */
  function toggle(code, quiet) {
    const m = byCode(code); if (!m) return;
    if (inPkg(code)) { state.pkg = state.pkg.filter((c) => c !== code); if (!quiet) toast(EN ? tx('toastRemoved', '', { name: m.name }) : `${pick(m.name, '을', '를')} 담은 모델에서 뺐습니다.`); }
    else { state.pkg.push(code); selOf(code); if (!quiet) toast(EN ? tx('toastAdded', '', { name: m.name }) : `${pick(m.name, '을', '를')} 담은 모델에 넣었습니다.`); }
    state.inqMode = 'artist';
    save(); syncPkg();
  }
  function addTeam(g) {
    const fresh = teamMembers(g).map((m) => m.code).filter((c) => !inPkg(c));
    fresh.forEach((c) => { state.pkg.push(c); selOf(c); });
    state.inqMode = 'artist';
    save(); syncPkg();
    if (fresh.length) toast(tx('toastTeamAdded', `${g.nameKo} 4명을 담은 모델에 넣었습니다.`, { name: g.name }));
    return fresh.length;
  }
  function syncPkg() {
    const n = state.pkg.length, badge = $('#sl-count');
    badge.textContent = n; badge.classList.toggle('has', n > 0);
    $$('.pf-tag[data-code]').forEach((b) => {
      const on = inPkg(b.dataset.code), m = byCode(b.dataset.code);
      b.classList.toggle('in', on); b.setAttribute('aria-pressed', String(on));
      b.textContent = on ? ADDED() : ADD(); b.setAttribute('aria-label', `${m ? m.name : ''} ${on ? ADDED() : ADD()}`);
    });
    $$('.mb-toggle[data-code]').forEach((b) => {
      const on = inPkg(b.dataset.code);
      b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on));
      b.textContent = on ? ADDED() : tx('addModel', '모델 담기');
    });
    const g = groupOf(state.team), ta = $('[data-act="team-add"]');
    if (g && ta) ta.textContent = teamMembers(g).every((m) => inPkg(m.code)) ? tx('teamCompare', '담은 모델에서 비교') : tx('teamAdd', '팀 4명 한 번에 담기');
  }

  /* ═════════ 뷰 A: 로스터 ═════════ */
  let cutBar = null, cutNow = 0, filterBar = null;
  function buildRoster() {
    $('#teams').innerHTML = D.groups.map((g) => `<button type="button" class="team" data-team="${E(g.id)}" aria-pressed="false">${E(g.name)}</button>`).join('');
    const pics = $('#stage-pics');
    D.groups.forEach((g) => g.cuts.forEach((c, i) => {
      const img = new Image();
      img.className = 'stage-ph'; img.dataset.g = g.id; img.dataset.i = i;
      img.alt = `${g.nameKo} ${noDot(c.label)}`; img.decoding = 'async';
      img.style.objectPosition = g.stagePos || '50% 22%';
      img.src = P(c.l);
      pics.insertBefore(img, $('.stage-scrim', pics));
    }));
    cutBar = jelly($('#cut-pick'), (v) => stageCut(Number(v)));
    filterBar = jelly($('.m-filter'), (v) => {
      if (v === 'all') { filterBar.set(filterBar.by($('#view-roster').dataset.filter), { silent: true, move: false }); location.hash = '#all'; return; }
      $('#view-roster').dataset.filter = v; fitAll();
      const top = $('.r-main').getBoundingClientRect().top + scrollY - 70;
      if (scrollY > top) scrollTo({ top, behavior: 'auto' });
    });
    $('#teams').addEventListener('click', (e) => { const b = e.target.closest('.team'); if (b) showTeam(b.dataset.team); });
    besBar = jelly($('#bes-tabs'), (v) => { state.besType = v; save(); syncBes(); });
    $$('[data-sim-type]').forEach((c) => c.addEventListener('click', () => { state.besType = typeOfKey(c.dataset.simType); save(); syncBes(); }));
    initProduction();
    $$('[data-sim-ind]').forEach((c) => c.addEventListener('click', () => {
      state.besInd = c.dataset.simInd;
      state.besType = BES_REC[state.besInd] || state.besType;
      save(); syncBes();
    }));
    syncBes();
    const sg = $('#solo-grid'), solos = soloModels();
    if (sg) {
      sg.innerHTML = solos.map((m) => pfHTML(m)).join('');
      const ssec = $('#solo');
      if (ssec) ssec.hidden = !solos.length;
    }
    showTeam(groupOf(state.team) ? state.team : D.groups[0].id, true);
    // 레일: 화면에 지금 보이는 구역 표시
    let railLock = 0;
    const spy = [['idol', 'idol'], ['character', 'character'], ['bespoke', 'bespoke'], ['guide', 'guide']];
    let ticking = false;
    const onScroll = () => {
      if (ticking) return; ticking = true;
      requestAnimationFrame(() => {
        ticking = false;
        if (document.body.dataset.view !== 'roster' || Date.now() < railLock) return;
        let now = 'idol';
        for (const [id, k] of spy) { const el = document.getElementById(id); if (el && el.offsetParent && el.getBoundingClientRect().top <= 160) now = k; }
        if (innerHeight + scrollY >= document.documentElement.scrollHeight - 4) now = 'guide';
        markRail(now);
      });
    };
    addEventListener('scroll', onScroll, { passive: true });
    $$('.rail [data-rail]').forEach((b) => b.addEventListener('click', () => {
      if (b.dataset.team) showTeam(b.dataset.team);
      railLock = Date.now() + 1000; markRail(b.dataset.rail);
      const el = document.getElementById(b.dataset.target || 'idol');
      if (el) el.scrollIntoView({ behavior: smooth, block: 'start' });
    }));
    markRail('idol');
  }
  // 맞춤 제작 조합(업종, 형태)을 칩, 탭, 패널, 추천 한 줄에 함께 맞춘다
  let besBar = null;
  function syncBes() {
    $$('[data-sim-ind]').forEach((c) => c.setAttribute('aria-pressed', String(c.dataset.simInd === state.besInd)));
    const key = keyOfType(state.besType);
    $$('[data-sim-type]').forEach((c) => c.setAttribute('aria-pressed', String(c.dataset.simType === key)));
    const b = besBar && besBar.by(state.besType);
    if (b && b.getAttribute('aria-selected') !== 'true') besBar.set(b, { silent: true });
    let moved = false;
    $$('.bes-panel').forEach((p) => { const off = p.id !== 'bp-' + key; if (p.hidden !== off) moved = true; p.hidden = off; });
    const msg = $('#bes-sim-msg');
    if (msg) msg.textContent = (BES_NOTE[state.besType] || {})[state.besInd] || '';
    if (moved) { twinStop(); mediaRefresh(); }
  }
  let railNow = 'idol';
  function markRail(k) {
    railNow = k || railNow;
    $$('.rail [data-rail]').forEach((b) => {
      const on = b.dataset.rail === railNow && (!b.dataset.team || b.dataset.team === state.team);
      if (on) b.setAttribute('aria-current', 'true'); else b.removeAttribute('aria-current');
    });
  }
  function stageCut(i) {
    cutNow = i;
    $$('.stage-ph').forEach((p) => p.classList.toggle('on', p.dataset.g === state.team && Number(p.dataset.i) === i));
  }
  function showTeam(id, first) {
    const g = groupOf(id); if (!g) return;
    state.team = id; if (!first) save();
    $$('#teams .team').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.team === id)));
    cutBar.set(cutBar.by('0'), { silent: true, move: !first });
    stageCut(0);
    const noct = id === 'NOCTIN' ? ' noctin' : '';
    const safeTeaser = /^https:\/\//.test(String(g.teaserUrl || '')) ? g.teaserUrl : '';
    const teaserAria = EN ? `Watch latest film (EP.05): ${g.name} (opens in a new tab)` : `최신 필름 보기 (EP.05): ${g.nameKo} (새 탭)`;
    $('#stage-cap').innerHTML = `<div class="cap-id">
        ${g.logo ? `<img class="cap-logo${noct}" src="${E(P(g.logo))}" alt="${E(g.name)}">` : ''}
        <p class="cap-word${g.logo ? '' : ' solo'}">${E(g.name)}</p>
        <p class="cap-kind">${EN ? E(g.kind) : `${E(g.nameKo)} / ${E(g.kind)}`}</p>
        <p class="cap-line">${E(noDot(g.line))}</p>
      </div>
      <div class="cap-acts">
        <button type="button" class="cap-btn" data-act="team-add">팀 4명 한 번에 담기</button>
        <button type="button" class="cap-btn" data-act="team-inq">이 팀으로 문의 <span aria-hidden="true">→</span></button>
        ${safeTeaser ? `<a class="cap-btn cap-teaser" href="${E(safeTeaser)}" target="_blank" rel="noopener noreferrer" aria-label="${E(teaserAria)}">${E(tx('teamTeaser', '최신 필름 보기 (EP.05)'))} <span aria-hidden="true">↗</span></a>` : ''}
      </div>`;
    // 영문판: 팀 단추 두 개는 고정 문구표로(화살표는 그대로)
    if (EN) { const ta = $('#stage-cap [data-act="team-add"]'), ti = $('#stage-cap [data-act="team-inq"]'); if (ta) ta.textContent = tx('teamAdd', ''); if (ti) ti.firstChild.textContent = tx('teamInq', '') + ' '; }
    $('#team-grid').innerHTML = teamMembers(g).map((m) => pfHTML(m)).join('');
    $('#team-concept').innerHTML = `<div><p class="k">CONCEPT<span>${E(tx('conceptSub', '콘셉트 방향'))}</span></p><p>${E(noDot(g.why))}</p></div><div><p class="k">STYLING<span>${E(tx('stylingSub', '무대 스타일'))}</span></p><p>${E(noDot(g.look))}</p></div>`;
    syncPkg(); markRail();
  }

  /* ═════════ 브리프 찾기 ═════════ */
  function briefRun() {
    const q = String(state.q || '').trim();
    if (!q) return { q, recs: [], words: '' };
    const brief = { product: EN ? enBrief(q) : q, industry: '', moods: [] };
    const recs = L.recommend(D.models, brief, TAX, D.models.length);
    const rb = L.readBrief(brief, TAX);
    const ws = [...rb.inds.values(), ...rb.moods.values()].flatMap((v) => v.words);
    rb.subWords.forEach((list) => list.forEach((w) => ws.push(w.word)));
    const words = EN ? q : [...new Set(ws)].join(', ') || q;
    return { q, recs, words };
  }
  // 영문판 찾기: 영어 검색어를 고정 별칭표(I18N.briefAliases)로 한국어 낱말에 이어 붙여 같은 추천 판단(L.recommend)을 쓴다. 긴 별칭부터 한 번씩만.
  function enBrief(q) {
    const A = (I18N && I18N.briefAliases) || {};
    let rest = ' ' + String(q).toLowerCase().replace(/\s+/g, ' ') + ' ';
    const out = [];
    for (const k of Object.keys(A).sort((a, b) => b.length - a.length)) {
      const key = String(k).toLowerCase();
      if (key && rest.includes(key)) { out.push(A[k]); rest = rest.split(key).join(' '); }
    }
    return out.length ? `${out.join(' ')} ${q}` : q;
  }
  const briefMsgFor = (b, count, filtered) => (!b.q ? '' : EN ? (count > 0 ? tx('briefFound', '', { count, words: b.words }) : filtered && b.recs.length > 0 ? tx('briefFoundOther', '', { words: b.words, total: b.recs.length }) : tx('briefNone', '')) : count > 0 ? `「${b.words}」 분위기에 어울리는 ${count}명을 먼저 정렬했습니다.` : filtered && b.recs.length > 0 ? `현재 선택한 분류에는 「${b.words}」 분위기와 겹치는 아티스트가 없습니다. 전체 탭에서 추천 아티스트 ${b.recs.length}명을 확인해 보세요.` : '입력하신 내용과 정확히 겹치는 아티스트가 없습니다. 브랜드 맞춤 제작으로 새 얼굴을 설계할 수 있습니다.');
  const briefMsg = (b) => briefMsgFor(b, b.recs.length, false);
  // 영문판 추천 사유: 맞은 업종 문구(한국어 fits)의 같은 자리 영문 fits를 보인다(한글이 섞이지 않게)
  function whyEn(m, r) {
    const src = (D.models.find((x) => x.code === m.code) || m), ko = (src.fits || []).map(String), en = src.fitsClean || [];
    const picked = [];
    for (const x of r.reasons || []) {
      if (x.kind !== 'industry') continue;
      for (const f of ((m.fitsBy || {})[x.id] || [])) { const i = ko.indexOf(String(f)); if (i >= 0 && en[i] && !picked.includes(en[i])) picked.push(en[i]); }
    }
    if (!picked.length && en[0]) picked.push(en[0]);
    return picked.slice(0, 2).join(' / ');
  }
  const reasonText = (r) => noDot(String(r.text).replace(/ 광고에 어울려요$/, ' 광고').replace(/ 인상이에요$/, ' 인상').replace(/ 콘셉트예요$/, ' 콘셉트'));
  function briefSync() {
    const b = briefRun();
    $('#brief-res').textContent = briefMsg(b);
    $$('.chip').forEach((c) => c.setAttribute('aria-pressed', String(c.dataset.chip === b.q)));
    return b;
  }
  let briefT = 0;
  function briefGo(now) {
    clearTimeout(briefT);
    briefT = setTimeout(() => {
      save(); briefSync();
      if (state.q.trim()) {
        if (document.body.dataset.view !== 'all') location.hash = '#all'; else renderAll();
      } else if (document.body.dataset.view === 'all') renderAll();
    }, now ? 0 : 180);
  }
  function openBrief(open) {
    const el = $('#brief'), t = $('#find-toggle');
    el.classList.toggle('open', open);
    if (open) el.removeAttribute('inert'); else el.setAttribute('inert', '');
    t.setAttribute('aria-expanded', String(open));
    if (open) setTimeout(() => $('#brief-q').focus({ preventScroll: true }), still ? 0 : 120);
    else if (el.contains(document.activeElement)) t.focus({ preventScroll: true });
  }

  /* ═════════ 뷰 B: 전체 아티스트 ═════════ */
  let allBar = null;
  function renderAllBody() {
    const v = $('#view-all'), body = $('#all-body', v);
    if (!body) return;
    const f = state.allF || 'all';
    const list = D.models.filter((m) => f === 'all' || (f === 'girl' ? m.gender === '여' : f === 'boy' ? m.gender === '남' : f === 'solo' ? !!m.solo : m.group === f));
    const b = briefRun();
    const recOf = new Map(b.recs.map((r) => [r.model.code, r]));
    const matched = list.filter((m) => recOf.has(m.code));
    const order = b.q ? [...matched.sort((x, y) => b.recs.indexOf(recOf.get(x.code)) - b.recs.indexOf(recOf.get(y.code))), ...list.filter((m) => !recOf.has(m.code))] : list;
    body.innerHTML = `${b.q ? `<p class="v-note" aria-live="polite">${E(briefMsgFor(b, matched.length, f !== 'all'))}</p>` : ''}
      <ul class="grid g4">${order.map((m) => { const r = recOf.get(m.code); return pfHTML(m, { group: true, dim: b.q && !r, why: r ? (EN ? whyEn(m, r) : r.reasons.map(reasonText).join(' / ')) : '' }); }).join('')}</ul>`;
  }
  function renderAll() {
    const v = $('#view-all');
    const girls = D.models.filter((m) => m.gender === '여').length, boys = D.models.filter((m) => m.gender === '남').length, solos = soloModels().length;
    const F = [['all', `${E(tx('allLabel', '전체'))} <span class="num">${D.models.length}</span>`], ['girl', `${E(tx('girlLabel', '여성'))} <span class="num">${girls}</span>`], ['boy', `${E(tx('boyLabel', '남성'))} <span class="num">${boys}</span>`], ...D.groups.map((g) => [g.id, `<span class="lat">${E(g.name)}</span>`]), ...(solos ? [['solo', `${E(tx('soloLabel', '솔로'))} <span class="num">${solos}</span>`]] : [])];
    const f = F.some(([k]) => k === state.allF) ? state.allF : 'all';
    state.allF = f;
    if (!$('#all-body', v)) {
      v.innerHTML = `<div class="v-head"><div class="sec-head"><p class="sec-k">ALL ARTISTS</p><h1 class="sec-h">${E(tx('allTitle', '전체 아티스트'))}</h1><p class="v-sub"><a class="txt-go" href="#lineup">${E(tx('allSub', '실측 키 비교 보기'))} <span aria-hidden="true">→</span></a></p></div>${bar(f, F, { role: 'all-f', label: tx('allTitle', '전체 아티스트') })}</div><div id="all-body"></div>`;
      allBar = jelly($('[data-role="all-f"]', v), (val) => { state.allF = val; save(); renderAllBody(); });
    } else if (allBar) {
      allBar.set(allBar.by(f), { silent: true, move: false });
    }
    renderAllBody();
  }

  /* ═════════ 뷰 C: 아티스트 상세 북 ═════════ */
  const vw = { code: '', tab: 'photo', i: 0, mode: 'one', lu: 'team' };
  const shotsOf = (m, tab) => (tab === 'digital' ? DIGI_KEYS : PHOTO_KEYS).filter((k) => m.shots[k]).map((k) => Object.assign({ key: k }, m.shots[k]));
  function specHTML(m, g) {
    const col = (label) => (m.colors || []).find((c) => c.label === label);
    const sw = (label) => { const c = col(label); return c ? `<span class="sw"><i style="background:${E(c.hex)}"></i><span class="num">${E(String(c.hex).toUpperCase())}</span></span>` : ''; };
    const topShort = String(m.sizes.top || '').split(' ')[0];
    const groupHtml = g
      ? (EN ? `<span class="lat">${E(g.name)}</span>` : `<span class="lat">${E(g.name)}</span> ${E(g.nameKo)}`)
      : E(tx('soloGroupName', 'SYNK PULSE 전속 솔로'));
    const rows = [
      [E(tx('specGroup', '소속')), groupHtml],
      [E(tx('specPos', '포지션')), E(m.positionClean)],
      [E(tx('specBuild', '체형')), E(noDot(m.build))],
      [E(tx('specBottomShoe', '하의 / 신발')), `${E(m.sizes.bottom)} / ${E(m.sizes.shoe)}mm`],
    ];
    return `<dl class="spec-hero">
        <div><dt>${E(tx('specHeight', '키'))}</dt><dd>${E(m.height)}<small>cm</small></dd></div>
        <div><dt>${E(tx('specRatio', '등신'))}</dt><dd>${E(m.body && m.body.heads)}</dd></div>
        <div><dt>${E(tx('specTop', '상의'))}</dt><dd>${E(topShort)}</dd></div>
      </dl>
      <dl class="spec">${rows.map(([k, val]) => `<div><dt>${k}</dt><dd>${val}</dd></div>`).join('')}</dl>
      <dl class="spec-tones">
        <div><dt>${E(tx('specSkin', '피부 톤'))}</dt><dd>${sw('피부')}</dd></div>
        <div><dt>${E(tx('specHair', '헤어'))}</dt><dd>${sw('머리')}</dd></div>
        <div><dt>${E(tx('specLip', '입술'))}</dt><dd>${sw('입술')}</dd></div>
      </dl>
      <div class="spec-blk"><h3>${E(tx('specFits', '어울리는 협업'))}</h3><ul>${(m.fitsClean || []).map((x) => `<li>${E(noDot(x))}</li>`).join('')}</ul></div>
      ${m.direction && m.direction.fit ? `<div class="spec-blk"><h3>${E(tx('specDir', '연출 포인트'))}</h3><ul>${m.direction.fit.map((x) => `<li>${E(noDot(x))}</li>`).join('')}</ul></div>` : ''}
      <p class="spec-code">${E(tx('specCode', '모델 번호'))} <span class="num">${E(m.code)}</span></p>`;
  }
  // 구판 모델 북 탭 주소(#m-<code>-<탭>)를 새 탭으로. 10-22에 뺀 motion이나 모르는 탭은 화보로 연다.
  const OLD_TABS = { book: 'photo', photo: 'photo', dig: 'digital', digital: 'digital', hair: 'hair', prof: 'height', height: 'height', lineup: 'height' };
  const tabOf = (t) => OLD_TABS[t] || 'photo';
  function renderModel(code, tab) {
    const m = byCode(code), g = groupOf(m.group), v = $('#view-model');
    if (vw.code !== code || tab) Object.assign(vw, { code, tab: tab ? tabOf(tab) : 'photo', i: 0, mode: 'one', lu: 'team' });
    const on = inPkg(code);
    const nP = shotsOf(m, 'photo').length, nD = shotsOf(m, 'digital').length;
    const tabs = [['photo', `${E(tx('tabPhoto', '화보'))}<span class="num">${nP}</span>`], ['digital', `${E(tx('tabDigital', '표정과 각도'))}<span class="num">${nD}</span>`], ['hair', `${E(tx('tabHair', '헤어 시안'))}<span class="num">${m.hair.length}</span>`], ['height', E(tx('tabHeight', '키 비교'))]];
    const backLink = g
      ? `<a class="mb-back" href="#roster" data-team="${E(g.id)}">← ${EN ? `${E(tx('backTo', ''))} ${E(g.name)}` : `${E(g.name)} 전체 보기`}</a>`
      : `<a class="mb-back" href="#solo">← ${E(tx('backToSolo', '솔로 모델 전체 보기'))}</a>`;
    v.innerHTML = `<div class="mb-bar">${backLink}
        <div class="mb-acts"><button type="button" class="btn line mb-toggle${on ? ' on' : ''}" data-act="toggle" data-code="${E(code)}" aria-pressed="${on}">${on ? ADDED() : E(tx('addModel', '모델 담기'))}</button><button type="button" class="btn ink" data-act="artist-inq" data-code="${E(code)}">${E(tx('inquireModel', '이 모델로 문의'))} <span aria-hidden="true">→</span></button></div></div>
      <header class="mb-head"><div class="mb-id"><div class="mb-title-row"><h1 class="mb-name">${E(m.name)}</h1><span class="mb-en">${E(m.nameEn)}</span></div><p class="mb-tag">${E(noDot(m.tagline))}</p></div>
        <div class="mb-tabs seg-bar" role="tablist" aria-label="${E(m.name)}"><span class="seg-ind" aria-hidden="true"></span>${tabs.map(([k, html]) => `<button type="button" role="tab" id="mbt-${k}" data-v="${k}" aria-controls="mb-panel" aria-selected="${vw.tab === k}" tabindex="${vw.tab === k ? 0 : -1}">${html}</button>`).join('')}</div></header>
      <div id="mb-panel" role="tabpanel" aria-labelledby="mbt-${vw.tab}"></div>`;
    jelly($('.mb-tabs', v), (k) => { vw.tab = k; vw.i = 0; renderPanel(); });
    renderPanel();
  }
  function renderPanel() {
    const m = byCode(vw.code), g = groupOf(m.group), el = $('#mb-panel');
    el.setAttribute('aria-labelledby', 'mbt-' + vw.tab);
    if (vw.tab === 'photo' || vw.tab === 'digital') {
      el.innerHTML = `<div class="mb-split"><aside>${specHTML(m, g)}</aside><div class="vw" id="vw"></div></div>`;
      renderViewer();
    } else if (vw.tab === 'hair') {
      const s = selOf(m.code);
      el.innerHTML = `<h2 class="hair-h">${E(tx('hairTitle', '헤어 시안 선택'))}</h2><p class="hair-p">${E(tx('hairSub', '원하는 헤어를 선택해 두면 컴프 카드와 문의 글에 함께 반영됩니다.'))}</p>
        <div class="hair-grid">${m.hair.map((h, i) => { const sh = m.shots['hair-' + (i + 1)] || m.hero; return `<button type="button" class="hair-opt" data-act="hair" data-i="${i}" aria-pressed="${Number(s.hair) === i}"><span class="ph"><img src="${E(P(sh.s))}" alt="" loading="lazy"></span><span><span class="num">${pad2(i + 1)}</span>${E(noDot(h.label))}</span></button>`; }).join('')}</div>
        <div class="hair-more"><div><label class="field-lab" for="memo">${E(tx('memoLabel', '연출 메모 (선택)'))}</label><textarea id="memo" rows="4" placeholder="${E(tx('memoPh', '예: 2번 헤어에서 앞머리를 조금 더 가볍게'))}">${E(s.memo)}</textarea></div>
        <div class="voice"><p class="field-lab">목소리 연출</p><p>${E(VOICE_LINE)}</p></div></div>`;
      // 영문판: 목소리 안내 한 줄은 고정 문구표로
      if (EN) { const vb = $('.voice', el); if (vb) { vb.children[0].textContent = tx('voiceLabel', ''); vb.children[1].textContent = tx('voiceLine', VOICE_LINE); } }
      $('#memo', el).addEventListener('input', (e) => { selOf(m.code).memo = e.target.value; save(); });
    } else {
      const peers = g ? teamMembers(g) : soloModels();
      const peerLabel = g ? E(tx('luTeam', '같은 팀 4명')) : E(tx('luSolo', '솔로 모델 2명'));
      const drawMbLu = () => {
        const list = vw.lu === 'all' ? D.models : peers;
        const box = $('#mb-lu', el);
        if (!box) return;
        box.innerHTML = lineupHTML(list, { current: m.code, maxH: 350, minK: vw.lu === 'all' ? 1 : 0 });
        watchLineups(box);
      };
      el.innerHTML = `<div class="lu-head"><div><h2 class="lu-h">${E(tx('luTitle', '실측 키 비교'))}</h2><p class="lu-p">${E(tx('luSub', '정수리부터 신발 바닥까지 같은 눈금으로 정렬한 실측 비율입니다. 아티스트를 누르면 상세 북으로 이동합니다.'))}</p></div>
        ${bar(vw.lu, [['team', peerLabel], ['all', E(tx('luAll', `전체 아티스트 ${D.models.length}명`))]], { role: 'mb-lu', label: tx('luTitle', '실측 키 비교') })}</div>
        <div id="mb-lu"></div>`;
      jelly($('[data-role="mb-lu"]', el), (k) => { vw.lu = k; drawMbLu(); });
      drawMbLu();
    }
  }
  const BIG = () => tx('viewFull', '크게 보기');
  function renderViewer() {
    const m = byCode(vw.code), list = shotsOf(m, vw.tab), el = $('#vw');
    if (!el || !list.length) return;
    vw.i = Math.max(0, Math.min(vw.i, list.length - 1));
    const s = list[vw.i];
    const nextIdx = list.length > 1 ? (vw.i + 1) % list.length : -1;
    const s2 = nextIdx >= 0 ? list[nextIdx] : null;
    if (vw.mode === 'grid') {
      el.innerHTML = `<div class="vw-ctl" style="margin:0 0 18px;border:0;padding:0"><p class="vw-label"><span class="num">${pad2(list.length)}</span>${EN ? ' ' + E(tx('shotsUnit', '')) : '장'}</p><button type="button" class="btn line sm" data-act="vw-mode">${E(tx('viewSpread', '화보 펼침 보기'))}</button></div>
        <div class="vw-grid">${list.map((x, i) => `<button type="button" data-act="vw-pick" data-i="${i}"><span class="ph"><img src="${E(P(x.s))}" alt="${E(m.name)} ${E(noDot(x.label))}" loading="lazy"></span><span><span class="lat">${E(x.en)}</span>${E(noDot(x.label))}</span></button>`).join('')}</div>`;
      return;
    }
    el.innerHTML = `<div class="vw-spread${s2 ? '' : ' single'}">
        <button type="button" class="vw-frame" data-act="vw-open" data-i="${vw.i}" aria-label="${E(m.name)} ${E(noDot(s.label))} ${E(BIG())}">
          <img id="vw-img" src="${E(P(s.l))}" alt="${E(m.name)} ${E(noDot(s.label))}">
        </button>
        ${s2 ? `<button type="button" class="vw-frame" data-act="vw-open" data-i="${nextIdx}" aria-label="${E(m.name)} ${E(noDot(s2.label))} ${E(BIG())}">
          <img id="vw-img-2" src="${E(P(s2.l))}" alt="${E(m.name)} ${E(noDot(s2.label))}">
        </button>` : ''}
      </div>
      <div class="vw-ctl"><p class="vw-label" id="vw-label"><span class="sp1">${E(noDot(s.label))}</span>${s2 ? `<span class="sp2"> / ${E(noDot(s2.label))}</span>` : ''}</p>
        <div class="vw-nav"><button type="button" class="vw-arrow" data-act="vw-prev" aria-label="${E(tx('prev', '이전'))}">←</button><span class="vw-count num" id="vw-count" aria-live="polite">${pad2(vw.i + 1)} / ${pad2(list.length)}</span><button type="button" class="vw-arrow" data-act="vw-next" aria-label="${E(tx('next', '다음'))}">→</button></div>
        <button type="button" class="btn line sm" data-act="vw-open">${E(tx('viewFull', '원본 보기'))}</button><button type="button" class="btn line sm" data-act="vw-mode">${E(tx('viewGrid', '한눈에 보기'))}</button></div>
      <div class="vw-strip" id="vw-strip">${list.map((x, i) => `<button type="button" data-act="vw-go" data-i="${i}" aria-label="${E(noDot(x.label))}" aria-current="${i === vw.i}"><img src="${E(P(x.s))}" alt="" loading="lazy"></button>`).join('')}</div>`;
    list.forEach((x) => { const i = new Image(); i.src = P(x.l); });
  }
  function vwGo(i) {
    const m = byCode(vw.code), list = shotsOf(m, vw.tab), img = $('#vw-img');
    if (!list.length) return;
    vw.i = (i + list.length) % list.length;
    if (!img) { renderViewer(); return; }
    const s = list[vw.i], nextIdx = list.length > 1 ? (vw.i + 1) % list.length : -1, s2 = nextIdx >= 0 ? list[nextIdx] : null;
    const img2 = $('#vw-img-2');
    $('#vw-label').innerHTML = `<span class="sp1">${E(noDot(s.label))}</span>${s2 ? `<span class="sp2"> / ${E(noDot(s2.label))}</span>` : ''}`;
    $('#vw-count').textContent = `${pad2(vw.i + 1)} / ${pad2(list.length)}`;
    const f1 = img.closest('.vw-frame'), f2 = img2 && img2.closest('.vw-frame');
    if (f1) { f1.dataset.i = String(vw.i); f1.setAttribute('aria-label', `${m.name} ${noDot(s.label)} ${BIG()}`); }
    if (f2 && s2) { f2.dataset.i = String(nextIdx); f2.setAttribute('aria-label', `${m.name} ${noDot(s2.label)} ${BIG()}`); }
    $$('#vw-strip button').forEach((b, j) => { b.setAttribute('aria-current', String(j === vw.i)); if (j === vw.i) b.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: smooth }); });
    const swap = () => {
      img.src = P(s.l); img.alt = `${m.name} ${noDot(s.label)}`;
      if (img2 && s2) { img2.src = P(s2.l); img2.alt = `${m.name} ${noDot(s2.label)}`; }
      requestAnimationFrame(() => { img.classList.remove('fade'); if (img2) img2.classList.remove('fade'); });
    };
    if (still) { swap(); return; }
    img.classList.add('fade'); if (img2) img2.classList.add('fade');
    setTimeout(swap, 100);
  }

  /* ═════════ 뷰 D: 전체 실측 키 비교 ═════════ */
  let luBar = null;
  function renderLineupBody() {
    const v = $('#view-lineup'), box = $('#lu-body', v);
    if (!box) return;
    const f = state.luF || 'all';
    const list = f === 'all' ? D.models : f === 'solo' ? soloModels() : D.models.filter((m) => m.group === f);
    box.innerHTML = lineupHTML(list, { maxH: 440, minK: f === 'all' ? 1 : 0 });
    watchLineups(box);
  }
  function renderLineup() {
    const v = $('#view-lineup');
    const solos = soloModels().length;
    const F = [['all', `${E(tx('allLabel', '전체'))} <span class="num">${D.models.length}</span>`], ...D.groups.map((g) => [g.id, `<span class="lat">${E(g.name)}</span>`]), ...(solos ? [['solo', `${E(tx('soloLabel', '솔로'))} <span class="num">${solos}</span>`]] : [])];
    const f = F.some(([k]) => k === state.luF) ? state.luF : 'all';
    state.luF = f;
    if (!$('#lu-body', v)) {
      v.innerHTML = `<div class="lu-head"><div class="sec-head" style="margin:0"><p class="sec-k">ARCHIVE</p><h1 class="sec-h">${E(tx('luTitle', '실측 키 비교'))}</h1><p class="lu-p">${E(tx('luSub', '정수리부터 신발 바닥까지 같은 눈금으로 정렬한 실측 비율입니다. 아티스트를 누르면 상세 북으로 이동합니다.'))}</p></div>
        ${bar(f, F, { role: 'lu-f', label: tx('luTitle', '실측 키 비교') })}</div><div id="lu-body"></div>`;
      luBar = jelly($('[data-role="lu-f"]', v), (k) => { state.luF = k; save(); renderLineupBody(); });
    } else if (luBar) {
      luBar.set(luBar.by(f), { silent: true, move: false });
    }
    renderLineupBody();
  }

  /* ═════════ 뷰 E: 쇼트리스트 ═════════ */
  let shared = null, sharedCode = '', sharedRaw = '', sharedMissing = [], sharedLead = '';
  function readShareDetail(s) {
    const items = [], missing = [], seen = new Set();
    for (const t of String(s || '').split('~')) {
      const [code, h] = t.split('.');
      if (!code || seen.has(code)) continue;
      seen.add(code);
      const m = byCode(code);
      if (m) items.push({ code, hair: Math.max(0, Math.min(Number(h) || 0, m.hair.length - 1)), memo: '' });
      else missing.push(code);
    }
    return { items, missing };
  }
  const itemsNow = () => (shared !== null ? shared : myItems());
  const leadNow = () => {
    const items = itemsNow(), l = shared !== null ? sharedLead : state.lead;
    if (l === 'none') return '';
    if (items.some((x) => x.code === l)) return l;
    return items.length === 1 ? items[0].code : '';
  };
  // 영문판 칸 이름: 하의 · 신발은 고정 문구표의 「Bottom / Shoe」를 나눠 쓴다
  const BOTTOM = () => (EN ? String(tx('specBottomShoe', '하의')).split('/')[0].trim() : '하의');
  const SHOE = () => (EN ? String(tx('specBottomShoe', '신발')).split('/').slice(-1)[0].trim() : '신발');
  const hairLabel = (m, x) => `${pad2(x.hair + 1)} ${noDot((m.hair[x.hair] || m.hair[0]).label)}`;
  function ccHTML(x) {
    const m = byCode(x.code), g = groupOf(m.group);
    const main = m.shots['hair-' + (x.hair + 1)] || m.hero;
    const side = [m.shots['exp-smile'] || m.shots['look-1'], m.shots.fullbody || m.shots['look-2']].filter(Boolean);
    const col = (label) => (m.colors || []).find((c) => c.label === label);
    const sw = (label) => { const c = col(label); return c ? `<span class="sw"><i style="background:${E(c.hex)}"></i><span class="num">${E(String(c.hex).toUpperCase())}</span></span>` : ''; };
    const gName = g ? `<span class="lat">${E(g.name)}</span>` : E(tx('soloGroupName', 'SYNK PULSE 전속 솔로'));
    const cells = [[tx('specGroup', '소속'), gName], [tx('specPos', '포지션'), E(m.positionClean)], [tx('specHeight', '키'), `<span class="num">${E(m.height)}cm</span>`], [tx('specRatio', '등신'), `<span class="num">${E(m.body.heads)}</span>`],
      [tx('specTop', '상의'), mono(m.sizes.top)], [BOTTOM(), mono(m.sizes.bottom)], [SHOE(), mono(m.sizes.shoe)], [tx('specSkin', '피부'), sw('피부')], [tx('specHair', '헤어'), sw('머리')], [tx('specLip', '입술'), sw('입술')], [tx('specBuild', '체형'), E(noDot(m.build))]].map(([k, v]) => [E(k), v]);
    return `<article class="cc" data-code="${E(m.code)}">
      <div class="cc-photos"><img src="${E(P(main.l))}" alt="${E(m.name)} ${E(noDot(main.label))}" loading="lazy">${side.map((s) => `<img src="${E(P(s.s))}" alt="" loading="lazy">`).join('')}</div>
      <div class="cc-body">
        <div class="cc-top"><h2 class="cc-name">${E(m.name)}</h2><span class="cc-en">${E(m.nameEn)}</span><span class="num">${E(m.code)}</span></div>
        <p class="cc-line">${E(noDot(m.tagline))}</p>
        <dl class="cc-spec">${cells.map(([k, val]) => `<div><dt>${k}</dt><dd>${val}</dd></div>`).join('')}</dl>
        <dl class="cc-pick"><div><dt>${E(tx('tabHair', '헤어 시안'))}</dt><dd>${E(hairLabel(m, x))}</dd></div><div><dt>${E(tx('specFits', '어울리는 협업'))}</dt><dd>${E((m.fitsClean || []).slice(0, 3).join(', '))}</dd></div>${x.memo ? `<div><dt>${E(tx('specDir', '연출 메모'))}</dt><dd>${E(x.memo)}</dd></div>` : ''}</dl>
        <div class="cc-acts"><a class="btn line sm" href="#m-${E(m.code)}">${E(tx('detailBook', '상세 북'))}</a><button type="button" class="btn line sm" data-act="save-card" data-code="${E(m.code)}">${E(tx('savePng', 'PNG 저장'))}</button>${shared ? '' : `<button type="button" class="btn line sm" data-act="remove" data-code="${E(m.code)}">${E(tx('remove', '빼기'))}</button>`}</div>
      </div>
    </article>`;
  }
  function compareHTML(items) {
    const ms = items.map((x) => byCode(x.code)), n = ms.length;
    const cuts = CMP_KEYS.filter((k) => ms.some((m) => m.shots[k])).map((k) => [k, E(CMP_KO[k] || k)]);
    const key = cuts.some(([k]) => k === state.cmpShot) ? state.cmpShot : (cuts[0] ? cuts[0][0] : 'hero');
    const rows = [[tx('specHeight', '키'), (m) => `<span class="num">${E(m.height)}cm</span>`], [tx('specRatio', '등신'), (m) => `<span class="num">${E(m.body.heads)}</span>`], [tx('specBuild', '체형'), (m) => E(noDot(m.build))], [tx('specTop', '상의'), (m) => mono(m.sizes.top)], [BOTTOM(), (m) => mono(m.sizes.bottom)], [SHOE(), (m) => mono(m.sizes.shoe)], [tx('specPos', '포지션'), (m) => E(m.positionClean)]].map(([k, f]) => [E(k), f]);
    return `<div class="cmp-pick"><span class="lab">${E(tx('cmpShot', '같은 컷으로 비교'))}</span>${bar(key, cuts, { role: 'cmp-shot', label: tx('cmpShot', '같은 컷으로 비교') })}</div>
      <div class="cmp-scroll"><div class="cmp-in" style="--n:${n}">
        <div class="cmp-row">${ms.map((m) => { const s = m.shots[key] || m.hero; return `<div><a class="cmp-ph" href="#m-${E(m.code)}" style="display:block"><img src="${E(P(s.s))}" alt="${E(m.name)} ${E(noDot(s.label))}" loading="lazy"></a><p class="cmp-name"><b>${E(m.name)}</b><span class="num">${E(m.code)}</span></p></div>`; }).join('')}</div>
        <div class="cmp-lu">${lineupHTML(ms, { cols: true, maxH: 360 })}</div>
        <div class="cmp-spec">${rows.map(([k, f]) => `<div class="row" style="--n:${n}"><span>${k}</span>${ms.map((m) => `<span>${f(m)}</span>`).join('')}</div>`).join('')}</div>
      </div></div>`;
  }
  function pkgKeyOf(opt = {}) {
    const s = opt.share ? String(opt.share) : '';
    return `${s}|${state.inqMode}|${state.pkgMode}|${state.lead}|${sharedLead}|${state.pkg.join(',')}|${JSON.stringify(state.sel)}`;
  }
  function renderPkg(opt = {}) {
    const v = $('#view-pkg');
    if (opt.share) {
      const detail = readShareDetail(opt.share);
      shared = detail.items;
      sharedMissing = detail.missing;
      sharedRaw = String(opt.share);
      // 받은 조합의 주소는 셋째 자리(옛 목소리 번호)를 0으로 맞춘 공유 코드로 — 재공유 · 문의 글 주소가 같은 꼴이 된다
      const cc = shared.length ? L.castingCode(shared) : sharedRaw;
      if (sharedCode !== cc) { sharedCode = cc; sharedLead = ''; }
    } else {
      shared = null; sharedCode = ''; sharedRaw = ''; sharedMissing = []; sharedLead = '';
    }
    const isShared = shared !== null;
    if (!isShared && state.droppedPkg.length) {
      shownDroppedPkg = [...new Set([...shownDroppedPkg, ...state.droppedPkg])];
      state.droppedPkg = [];
      save();
    }
    const items = itemsNow(), n = items.length;
    const shareInqToken = sharedMissing.length ? sharedRaw : sharedCode;
    const inqHref = isShared ? `#p-${shareInqToken}-inq` : '#pkg-inq';
    let body = '';
    if (EN && !n && isShared) {
      body = `<section class="pk-head"><div><h1 class="pk-h">${E(UI.sharedTitle || '')}<span class="num">0</span></h1><p class="pk-sub"><span class="num">${E(formatMissing(sharedMissing) || sharedRaw)}</span></p></div></section>
        <section class="empty"><h2>${E(UI.sharedEmptyTitle || '')}</h2><p>${E(UI.sharedEmptyDesc || '')}</p>
          <div class="pk-acts"><a class="btn line" href="#roster">${E(UI.browseRoster || '')} <span aria-hidden="true">→</span></a><a class="btn line" href="#pkg">${E(UI.viewMyShortlist || '')} <span aria-hidden="true">→</span></a></div></section>`;
    } else if (EN && !n) {
      const ownMiss = shownDroppedPkg.length ? ` ${E(tx('ownMissingNote', 'Removed unavailable codes no longer on the active roster from your shortlist: {codes}.', { codes: formatMissing(shownDroppedPkg) }))}` : '';
      body = `<section class="pk-head"><div><h1 class="pk-h">${E(UI.shortlistTitle || '')}<span class="num">0</span></h1><p class="pk-sub">${E(UI.shortlistSub || '')}${ownMiss}</p></div></section>
        <section class="empty"><h2>${E(UI.emptyTitle || '')}</h2><p>${E(UI.emptyDesc || '')}</p>
          <div class="pk-acts"><a class="btn line" href="#roster">${E(UI.browseRoster || '')} <span aria-hidden="true">→</span></a><a class="btn line" href="#bespoke">${E(UI.browseBespoke || '')} <span aria-hidden="true">→</span></a></div></section>`;
    } else if (!n && isShared) {
      body = `<section class="pk-head"><div><h1 class="pk-h">공유받은 모델<span class="num">0</span></h1><p class="pk-sub">공유 링크에 포함된 모델(${E(formatMissing(sharedMissing) || sharedRaw)})은 현재 캐스팅북 로스터에 없어 불러올 수 없습니다. 아래에서 현재 아티스트를 둘러보거나 내 담은 모델로 이동해 주세요.</p></div></section>
        <section class="empty"><h2>조회할 수 없는 공유 조합입니다</h2><p>현재 로스터에 없는 모델만 포함된 링크입니다. 내 담은 모델과 섞이지 않도록 비워 두었습니다.</p>
          <div class="pk-acts"><a class="btn line" href="#roster">아티스트 둘러보기 <span aria-hidden="true">→</span></a><a class="btn line" href="#pkg">내 담은 모델 보기 <span aria-hidden="true">→</span></a></div></section>`;
    } else if (!n) {
      const ownMiss = shownDroppedPkg.length ? ` 현재 로스터에서 종료된 코드(${E(formatMissing(shownDroppedPkg))})는 담은 목록에서 제외했습니다.` : '';
      body = `<section class="pk-head"><div><h1 class="pk-h">담은 모델<span class="num">0</span></h1><p class="pk-sub">선택한 아티스트를 한 장짜리 컴프 카드로 저장하거나 나란히 비교하고, 정리된 문의 글로 바로 전달할 수 있습니다.${ownMiss}</p></div></section>
        <section class="empty"><h2>아직 담은 모델이 없습니다</h2><p>아티스트 목록이나 상세 북에서 담기를 누르면 이곳에서 컴프 카드 저장, 나란히 비교, 문의 글 작성을 한 번에 진행할 수 있습니다.</p>
          <div class="pk-acts"><a class="btn line" href="#roster">아티스트 둘러보기 <span aria-hidden="true">→</span></a><a class="btn line" href="#bespoke">브랜드 맞춤 제작 보기 <span aria-hidden="true">→</span></a></div></section>`;
    } else {
      const mode = state.pkgMode === 'compare' && n > 1 ? 'compare' : 'cards';
      const missNote = !sharedMissing.length ? '' : EN ? ` ${E(tx('sharedMissingNote', 'Excluded unavailable codes no longer on the active roster: {codes}.', { codes: formatMissing(sharedMissing) }))}` : ` 현재 로스터에 없는 코드(${E(formatMissing(sharedMissing))})는 제외하고 표시합니다.`;
      const ownMiss = !isShared && shownDroppedPkg.length ? (EN ? ` ${E(tx('ownMissingNote', 'Removed unavailable codes no longer on the active roster from your shortlist: {codes}.', { codes: formatMissing(shownDroppedPkg) }))}` : ` 현재 로스터에서 종료된 코드(${E(formatMissing(shownDroppedPkg))})는 담은 목록에서 제외했습니다.`) : '';
      const pkTitle = EN ? E(isShared ? UI.sharedTitle || '' : UI.shortlistTitle || '') : '담은 모델';
      const pkSub = EN ? E(isShared ? UI.sharedSub || '' : UI.shortlistSub || '') : isShared ? '공유받은 아티스트 조합입니다. 내 목록으로 가져와 수정하거나 이대로 문의할 수 있습니다.' : '선택한 아티스트를 한 장짜리 컴프 카드로 저장하거나 나란히 비교하고, 정리된 문의 글로 바로 전달할 수 있습니다.';
      body = `<section class="pk-head"><div><h1 class="pk-h">${pkTitle}<span class="num">${n}</span></h1>
          <p class="pk-sub">${isShared ? `${pkSub}${missNote}` : `${pkSub}${ownMiss}`}</p></div>
        <div class="pk-acts">${isShared ? `<button type="button" class="btn line" data-act="take-share">${E(tx('takeShare', '내 목록으로 가져오기'))}</button>` : ''}<button type="button" class="btn line" data-act="save-sheet">${E(tx('saveSheet', '한 장으로 저장'))}</button><button type="button" class="btn line" data-act="share-link">${E(tx('copyShare', '공유 링크 복사'))}</button><a class="btn line" href="${E(inqHref)}" data-inq="artist">${E(tx('goInq', '문의 글로 이동'))} <span aria-hidden="true">→</span></a></div></section>
        <div class="pk-mode">${bar(mode, [['cards', E(tx('modeCards', '컴프 카드'))], ['compare', E(tx('modeCompare', '나란히 비교')), n < 2]], { role: 'pk-mode', label: tx('shortlistTitle', '담은 모델') })}</div>
        <div id="pk-body">${mode === 'compare' ? compareHTML(items) : items.map(ccHTML).join('')}</div>`;
    }
    v.innerHTML = body + inqHTML(items);
    const pm = $('[data-role="pk-mode"]', v);
    if (pm) jelly(pm, (k) => { state.pkgMode = k; save(); renderPkg(opt); });
    wireCompare(items);
    watchLineups(v);
    wireInq();
    lastPkgKey = pkgKeyOf(opt);
  }
  function wireCompare(items) {
    const cs = $('[data-role="cmp-shot"]');
    if (cs) jelly(cs, (k) => { state.cmpShot = k; save(); const pb = $('#pk-body'); pb.innerHTML = compareHTML(items); wireCompare(items); watchLineups(pb); });
  }
  function inqHTML(items) {
    const mode = state.inqMode, lead = leadNow(), c = charOf(mode);
    const leadBlock = mode === 'artist' && items.length ? `<div class="lead"><p class="lead-k" id="lead-k">${E(tx('leadTitle', '우선 진행할 아티스트'))}</p><div class="lead-list" role="group" aria-labelledby="lead-k">
        ${items.map((x) => { const m = byCode(x.code); return `<button type="button" class="lead-opt" data-act="lead" data-code="${E(m.code)}" aria-pressed="${lead === m.code}"><span class="ph"><img src="${E(P(m.hero.s))}" alt="" loading="lazy"></span><span>${E(m.name)}</span></button>`; }).join('')}
        <button type="button" class="lead-opt none" data-act="lead" data-code="none" aria-pressed="${!lead}"><span class="ph"></span><span>${E(tx('leadUndecided', '상담에서 결정'))}</span></button></div></div>` : '';
    const desc = EN ? (c ? tx('inqDescChar', '', { name: c.name }) : mode === 'bespoke' ? tx('inqDescBespoke', '') : items.length ? tx('inqDescPicks', '') : tx('inqDescEmpty', '')) : c
      ? `${c.name} 캐릭터 협업 문의를 자동으로 정리했습니다. 아래 양식이나 이메일로 보내 주시면 담당자가 회신합니다.`
      : mode === 'bespoke'
        ? '선택하신 브랜드 맞춤 전속 제작 유형으로 문의 글을 정리했습니다. 아래 양식이나 이메일로 보내 주시면 방향과 일정을 안내합니다.'
        : items.length
          ? '담은 모델과 선택한 헤어, 메모를 바탕으로 문의 글을 자동으로 정리했습니다. 아래 양식이나 이메일로 보내 주시면 같은 조합으로 제작을 준비합니다.'
          : '아직 담은 모델이 없어 기본 캐스팅 문의 글을 준비했습니다. 원하시는 모델을 담거나 바로 아래 양식과 이메일로 문의하실 수 있습니다.';
    return `<section class="inq" id="inq" aria-labelledby="inq-h"><div><h2 class="inq-h" id="inq-h">${E(tx('inqTitle', '캐스팅 문의'))}</h2>
        <p class="inq-p">${E(desc)}</p>${leadBlock}</div>
      <div><textarea id="inq-text" rows="12" readonly aria-labelledby="inq-h"></textarea>
        <div class="inq-acts"><a class="btn ink" id="inq-form" href="${E(CONTACT.form)}" target="_blank" rel="noopener" data-act="send-form">${E(tx('inqForm', '문의 양식으로 보내기'))} <span aria-hidden="true">↗</span></a><a class="btn line" id="inq-mail" href="mailto:${CONTACT.email}" data-act="send-mail">${E(tx('inqMail', '이메일로 보내기'))}</a><button type="button" class="btn line" data-act="copy-inq">${E(tx('inqCopy', '문의 글 복사'))}</button></div>
        <p class="inq-note" id="inq-note"></p></div></section>`;
  }
  const HELLO = '안녕하세요. SYNK PULSE 캐스팅북을 보고 문의합니다.';
  // 영문판 문의 글: 인사 줄은 고정 문구표(I18N.ui.hello), 모델은 코드 · 영문 이름 · 헤어 · 메모 그대로
  function inquiryTextEn() {
    const H = UI.hello || 'SYNK PULSE Casting Book';
    const items = itemsNow(), c = charOf(state.inqMode);
    if (c) return [H, `[${c.name} Collaboration Inquiry]\nCharacter: ${c.name}`, 'To discuss: collaboration scope, media channels, duration, and production quantity'].join('\n\n');
    if (state.inqMode === 'bespoke') return [H, [
      `[${UI.besLightbox || 'Bespoke Exclusive Production'} Inquiry]`,
      `- Industry: ${BES_INDS.includes(state.besInd) ? state.besInd : BES_INDS[0]}`,
      `- Package: ${BES_TYPES.includes(state.besType) ? state.besType : BES_TYPES[0]}`,
      '- Deliverables of interest: trained LoRA file and usage guidebook, character sheet, product-label preservation, brand film, 3D IP master, multilingual voice (please note what you need)',
      '- Timeline and reference links:',
    ].join('\n')].join('\n\n');
    const q = String(state.q || '').trim();
    const briefBlock = q ? [`[Campaign Brief]\nProduct or service: ${q}`] : [];
    if (!items.length) return [H, ...briefBlock, 'To discuss: media channels and duration, category exclusivity, photo and video quantity'].join('\n\n');
    const found = items.map((x) => ({ x, m: byCode(x.code) })).filter((y) => y.m);
    const lead = leadNow(), first = found.find((y) => y.m.code === lead);
    const chosen = first ? [first, ...found.filter((y) => y !== first)] : found;
    const lineOf = (y, i) => {
      const g = groupOf(y.m.group);
      const b = [`${i}. ${y.m.code} ${y.m.name} (${[(g ? g.name : (y.m.solo ? tx('soloGroupName', 'SYNK PULSE Solo') : '')), y.m.height && y.m.height + 'cm'].filter(Boolean).join(', ')})`, `   Hair: ${hairLabel(y.m, y.x)}`];
      if (y.x.memo) b.push(`   Notes: ${String(y.x.memo).replace(/\s+/g, ' ').trim()}`);
      return b.join('\n');
    };
    const blocks = [H];
    if (first) {
      blocks.push(`[${UI.leadTitle || 'Priority Artist'}]\n${lineOf(first, 1)}`);
      if (chosen.length > 1) blocks.push(`[Also Considering]\n${chosen.slice(1).map((y, i) => lineOf(y, i + 2)).join('\n')}`);
    } else blocks.push(`[Selected Artists]\n${chosen.map((y, i) => lineOf(y, i + 1)).join('\n')}`);
    blocks.push(...briefBlock);
    blocks.push(`To discuss: ${!first && chosen.length > 1 ? 'which artist to proceed with, ' : ''}media channels and duration, category exclusivity, photo and video quantity`);
    return blocks.join('\n\n');
  }
  function subjectOfEn() {
    const c = charOf(state.inqMode);
    if (c) return `[SYNK PULSE] ${c.name} Collaboration Inquiry`;
    if (state.inqMode === 'bespoke') return `[SYNK PULSE] ${UI.besLightbox || 'Bespoke Exclusive Production'} Inquiry`;
    const items = itemsNow(), first = byCode(leadNow() || (items[0] && items[0].code));
    return first ? `[SYNK PULSE] Casting Inquiry ${first.name}${items.length > 1 ? ` +${items.length - 1}` : ''}` : '[SYNK PULSE] Casting Inquiry';
  }
  function inquiryText() {
    if (EN) return inquiryTextEn();
    const items = itemsNow(), c = charOf(state.inqMode);
    if (c) return [HELLO, `[${c.name} 협업 문의]\n캐릭터: ${c.name} ${c.en}`, '상담에서 함께 정하고 싶은 것: 협업 분야와 사용 매체, 기간, 제작 수량'].join('\n\n');
    if (state.inqMode === 'bespoke') return [HELLO, [
      '[브랜드 맞춤 전속 프로덕션 문의]',
      `- 업종: ${BES_INDS.includes(state.besInd) ? state.besInd : BES_INDS[0]}`,
      `- 희망 구성: ${BES_TYPES.includes(state.besType) ? state.besType : BES_TYPES[0]}`,
      '- 관심 요소: 학습된 LoRA 파일과 활용 가이드북, 캐릭터 시트, 실제 제품 원본 보존 합성, 브랜드 필름 영상, 3D IP 마스터, 다국어 보이스 중 필요한 항목을 적어 주세요.',
      '- 예상 일정 및 참고 링크:',
    ].join('\n')].join('\n\n');
    const q = String(state.q || '').trim();
    const brief = { product: q, industry: '', moods: [], touched: !!q };
    if (!items.length) return [HELLO, ...(q ? [`[광고 내용]\n제품, 서비스: ${q}`] : []), '상담에서 함께 정하고 싶은 것: 사용 매체와 기간, 업종 전속 여부, 사진, 영상 수량'].join('\n\n');
    // 담당자 칸이 읽는 편지 꼴(kmong) 그대로 — 첫 인사 줄만 새 캐스팅북 이름으로
    return L.inquiryText({ picks: items, models: D.models, brief, compare: [], taxonomy: TAX, format: 'kmong', lead: leadNow() })
      .replace(/^안녕하세요\. PULSE 모델 캐스팅북을 보고 문의드려요\./, HELLO);
  }
  function subjectOf() {
    if (EN) return subjectOfEn();
    const c = charOf(state.inqMode);
    if (c) return `[SYNK PULSE] ${c.name} 협업 문의`;
    if (state.inqMode === 'bespoke') return '[SYNK PULSE] 브랜드 맞춤 전속 프로덕션 문의';
    const items = itemsNow(), first = byCode(leadNow() || (items[0] && items[0].code));
    return first ? `[SYNK PULSE] 캐스팅 문의 ${first.name}${items.length > 1 ? ` 외 ${items.length - 1}명` : ''}` : '[SYNK PULSE] 캐스팅 문의';
  }
  function wireInq() {
    const ta = $('#inq-text'); if (!ta) return;
    const text = inquiryText();
    ta.value = text;
    const fa = $('#inq-form'), ma = $('#inq-mail'), note = $('#inq-note');
    const f = formUrl(text), mu = mailUrl(subjectOf(), text);
    fa.href = f; fa.dataset.full = f.includes(`&${CONTACT.text}=`) ? '1' : '';
    ma.href = mu; ma.dataset.full = mu.includes('&body=') ? '1' : '';
    if (note) {
      note.textContent = EN ? tx(fa.dataset.full ? 'inqNoteFull' : 'inqNoteLong', '') : fa.dataset.full
        ? '문의 양식은 위 문의 글이 채워진 채 새 창으로 열립니다. 답장 받을 이메일을 적고 개인정보 동의에 표시한 뒤 보내 주세요. 이메일은 hello@synk.im으로 연결됩니다.'
        : '문의 글이 길어 양식에 자동 입력되지 않습니다. 양식 버튼을 누르면 문의 글이 자동 복사되니 열린 양식에 붙여 넣어 보내 주세요. 이메일은 hello@synk.im으로 연결됩니다.';
    }
  }

  /* ═════════ 그림판: 컴프 카드 · 한 장 시트 PNG ═════════ */
  const F_SANS = "'SUIT Variable','SYNK Sans','SUIT',system-ui,sans-serif", F_SERIF = "'SYNK Serif','Noto Serif KR',serif", F_LAT = "'SYNK Latin','SUIT Variable',sans-serif", F_MONO = "'DM Mono',ui-monospace,monospace";
  function loadImg(src) { return new Promise((ok) => { const i = new Image(); i.decoding = 'async'; i.onload = () => ok(i); i.onerror = () => ok(null); i.src = src; }); }
  const fontsReady = () => (document.fonts ? Promise.all([`300 40px ${F_SERIF}`, `500 20px ${F_SANS}`, `600 20px ${F_SANS}`, `600 20px ${F_LAT}`, `400 20px ${F_MONO}`].map((f) => document.fonts.load(f, '가A1').catch(() => {}))) : Promise.resolve());
  function cover(ctx, img, x, y, w, h, fy = 0.2) {
    ctx.fillStyle = '#F4F4F1'; ctx.fillRect(x, y, w, h);
    if (!img) return;
    const r = Math.max(w / img.width, h / img.height), sw = w / r, sh = h / r;
    ctx.drawImage(img, (img.width - sw) / 2, Math.max(0, (img.height - sh) * fy), sw, sh, x, y, w, h);
  }
  function txt(ctx, s, x, y, font, color = '#0F0F0F', maxW = 0, align = 'left') {
    ctx.font = font; ctx.fillStyle = color; ctx.textAlign = align; ctx.textBaseline = 'alphabetic';
    let t = String(s);
    if (maxW) while (t.length > 1 && ctx.measureText(t).width > maxW) t = t.slice(0, -2) + '…';
    ctx.fillText(t, x, y); ctx.textAlign = 'left';
    return ctx.measureText(t).width;
  }
  function wrap(ctx, s, x, y, font, maxW, lh, color = '#454540', maxLines = 2) {
    ctx.font = font;
    const words = String(s).split(' '); let line = '', n = 0;
    for (const w of words) {
      const t = line ? line + ' ' + w : w;
      if (ctx.measureText(t).width > maxW && line) { txt(ctx, line, x, y + n * lh, font, color); line = w; n++; if (n >= maxLines) return n; } else line = t;
    }
    if (line) { txt(ctx, line, x, y + n * lh, font, color, maxW); n++; }
    return n;
  }
  const line = (ctx, x, y, w, h = 1, c = '#E4E4DF') => { ctx.fillStyle = c; ctx.fillRect(x, y, w, h); };
  async function drawCard(x) {
    const m = byCode(x.code), g = groupOf(m.group), W = 1800, H = 1200, PD = 64;
    const c = document.createElement('canvas'); c.width = W; c.height = H;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#FFFFFF'; ctx.fillRect(0, 0, W, H);
    const main = m.shots['hair-' + (x.hair + 1)] || m.hero;
    const sides = [m.shots['exp-smile'] || m.shots['look-1'], m.shots.fullbody || m.shots['look-2']].filter(Boolean);
    const [big, ...rest] = await Promise.all([loadImg(P(main.l)), ...sides.map((s) => loadImg(P(s.l)))]);
    await fontsReady();
    const bigW = 760, smW = 360, ph = H - PD * 2;
    cover(ctx, big, PD, PD, bigW, ph);
    rest.forEach((img, i) => cover(ctx, img, PD + bigW + 12, PD + i * ((ph - 12) / 2 + 12), smW, (ph - 12) / 2, i === 1 ? 0.1 : 0.2));
    const X = PD + bigW + 12 + smW + 56, R = W - PD, TW = R - X;
    txt(ctx, 'SYNK PULSE', X, PD + 18, `600 17px ${F_LAT}`, '#76766E');
    txt(ctx, m.code, R, PD + 18, `400 17px ${F_MONO}`, '#76766E', 0, 'right');
    txt(ctx, m.name, X - 2, PD + 128, `300 92px ${F_SERIF}`, '#0F0F0F', TW);
    txt(ctx, m.nameEn, X, PD + 172, `600 19px ${F_LAT}`, '#454540');
    let y = PD + 214;
    y += 30 * wrap(ctx, noDot(m.tagline), X, y, `500 21px ${F_SANS}`, TW, 30, '#454540', 2);
    y += 10; line(ctx, X, y, TW, 1, '#1C1C1A');
    const col = (label) => ((m.colors || []).find((cc) => cc.label === label) || {}).hex;
    const cells = [[tx('specGroup', '소속'), g ? g.name : tx('soloGroupName', 'SYNK PULSE 전속 솔로')], [tx('specHeight', '키'), `${m.height}cm`], [tx('specRatio', '등신'), String(m.body.heads)], [tx('specTop', '상의'), m.sizes.top], [BOTTOM(), m.sizes.bottom], [SHOE(), m.sizes.shoe], [tx('specSkin', '피부'), col('피부'), 1], [tx('specHair', '헤어'), col('머리'), 1], [tx('specLip', '입술'), col('입술'), 1]];
    const cw = TW / 3;
    cells.forEach(([k, val, tone], i) => {
      const cx = X + (i % 3) * cw, cy = y + Math.floor(i / 3) * 84;
      txt(ctx, k, cx, cy + 34, `500 16px ${F_SANS}`, '#76766E');
      let vx = cx;
      if (tone && val) { ctx.fillStyle = val; ctx.beginPath(); ctx.arc(vx + 9, cy + 62, 9, 0, Math.PI * 2); ctx.fill(); vx += 26; }
      txt(ctx, val || '', vx, cy + 70, hasKo(val) ? `600 21px ${F_SANS}` : `400 21px ${F_MONO}`, '#0F0F0F', cw - 30);
      if (i % 3 === 2) line(ctx, X, cy + 84, TW);
    });
    y += 3 * 84 + 44;
    const rows = [[tx('specPos', '포지션'), m.positionClean], [tx('specBuild', '체형'), noDot(m.build)], [tx('tabHair', '헤어 시안'), hairLabel(m, x)], [tx('specFits', '어울리는 협업'), (m.fitsClean || []).slice(0, 3).join(', ')], x.memo && [tx('specDir', '연출 메모'), x.memo]].filter(Boolean);
    for (const [k, val] of rows) {
      if (y > H - PD - 110) break;
      txt(ctx, k, X, y, `500 16px ${F_SANS}`, '#76766E');
      const nl = wrap(ctx, val, X + 132, y, `600 19px ${F_SANS}`, TW - 132, 28, '#0F0F0F', 2);
      y += 28 * nl + 14; line(ctx, X, y - 18, TW);
      y += 12;
    }
    wrap(ctx, tx('aiFootnote', '이 페이지의 아티스트와 캐릭터는 모두 AI로 제작한 가상인물입니다.'), X, H - PD - 10, `500 15px ${F_SANS}`, TW, 22, '#76766E', 2);
    return c;
  }
  async function drawSheet(items) {
    const n = items.length, gap = 24, PD = 64;
    const colW = Math.min(480, Math.floor((8000 - PD * 2 - (n - 1) * gap) / n));
    const W = PD * 2 + n * colW + (n - 1) * gap;
    const imgH = colW * 4 / 3, H = PD + 70 + imgH + 64 + 34 + 24 + 3 * 42 + 70 + PD;
    const c = document.createElement('canvas'); c.width = W; c.height = H;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#FFFFFF'; ctx.fillRect(0, 0, W, H);
    const imgs = await Promise.all(items.map((x) => { const m = byCode(x.code); return loadImg(P((m.shots['hair-' + (x.hair + 1)] || m.hero).l)); }));
    await fontsReady();
    txt(ctx, 'SYNK PULSE  CASTING BOOK', PD, PD + 24, `600 22px ${F_LAT}`, '#0F0F0F');
    txt(ctx, pad2(n), W - PD, PD + 24, `400 22px ${F_MONO}`, '#76766E', 0, 'right');
    items.forEach((x, i) => {
      const m = byCode(x.code), gn = (groupOf(m.group) || {}).name || (m.solo ? tx('soloLabel', '솔로') : m.group || ''), X = PD + i * (colW + gap), Y = PD + 70;
      cover(ctx, imgs[i], X, Y, colW, imgH);
      let y = Y + imgH + 64;
      txt(ctx, m.name, X, y, `300 52px ${F_SERIF}`, '#0F0F0F', colW - 90);
      txt(ctx, m.code, X + colW, y, `400 18px ${F_MONO}`, '#76766E', 0, 'right');
      y += 34; txt(ctx, `${m.nameEn}  ${gn}`, X, y, `600 16px ${F_LAT}`, '#454540', colW);
      y += 24; line(ctx, X, y, colW, 1, '#1C1C1A');
      const rows = [[tx('specHeight', '키'), `${m.height}cm`], [tx('tabHair', '헤어 시안'), hairLabel(m, x)], [tx('specFits', '어울리는 협업'), (m.fitsClean || []).slice(0, 2).join(', ')]];
      rows.forEach(([k, val], j) => {
        const ry = y + 32 + j * 42;
        txt(ctx, k, X, ry, `500 15px ${F_SANS}`, '#76766E');
        txt(ctx, val, X + 120, ry, hasKo(val) ? `600 18px ${F_SANS}` : `400 18px ${F_MONO}`, '#0F0F0F', colW - 120);
        line(ctx, X, ry + 14, colW);
      });
    });
    txt(ctx, tx('aiFootnote', '이 페이지의 아티스트와 캐릭터는 모두 AI로 제작한 가상인물입니다.'), PD, H - PD + 10, `500 15px ${F_SANS}`, '#76766E', W - PD * 2);
    return c;
  }
  // 한 파일 판(artifact.html)에서는 내려받기 기능을 먼저 쓴다 — 홈페이지판 빌드는 아래 한 줄을 통째로 뺀다(downloads는 null로 남는다)
  let downloads = null; try { if (window.claude && typeof window.claude.use === 'function') window.claude.use('downloads').then((x) => { downloads = x; }, () => {}); } catch { /* 일반 브라우저 */ }
  function saveLink(blob, file) {
    const url = URL.createObjectURL(blob), a = document.createElement('a');
    a.href = url; a.download = file; document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  }
  async function exportPng(make, name, label = tx('cardLabel', '컴프 카드')) {
    toast(tx('toastPngReady', `${label} 이미지를 준비하고 있습니다.`, { label }));
    try {
      const c = await make();
      const blob = await new Promise((ok) => c.toBlob(ok, 'image/png'));
      if (!blob) return;
      const file = `${name}.png`;
      if (downloads && typeof downloads.save === 'function') {
        Promise.resolve().then(() => downloads.save({ filename: file, data: blob })).catch((err) => { if (!err || err.code !== 'declined') saveLink(blob, file); });
        return;
      }
      saveLink(blob, file);
    } catch { /* 그림판을 만들 수 없는 환경 */ }
  }

  /* ═════════ 라이트박스 ═════════ */
  const lb = { list: [], i: 0, title: '' };
  const reducedMotion = () => !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  function openLb(list, i, title) {
    stopCharMotion();
    hushAll('film');
    Object.assign(lb, { list, i, title });
    drawLb();
    const d = $('#lightbox');
    if (!d.open) { if (d.showModal) d.showModal(); else d.setAttribute('open', ''); }
  }
  function drawLb() {
    const s = lb.list[lb.i], d = $('#lightbox');
    const title = `${lb.title} ${noDot(s.label)}`, count = `${pad2(lb.i + 1)} / ${pad2(lb.list.length)}`;
    if (!$('.lb-top', d)) {
      d.innerHTML = `<div class="lb-top"><span class="t"></span><button type="button" class="vw-arrow" data-act="lb-prev" aria-label="${E(tx('prev', '이전'))}">←</button><span class="vw-count num"></span><button type="button" class="vw-arrow" data-act="lb-next" aria-label="${E(tx('next', '다음'))}">→</button><button type="button" class="btn line sm" data-act="lb-close">${E(tx('close', '닫기'))}</button></div>
        <div class="lb-body"><img><video class="lb-vid" controls muted loop playsinline preload="metadata" hidden></video></div>`;
    }
    $('.lb-top .t', d).textContent = title;
    $('.lb-top .vw-count', d).textContent = count;
    const img = $('.lb-body img', d), vid = $('.lb-body video', d);
    const showImg = () => { vid.hidden = true; img.hidden = false; img.src = P(s.l); img.alt = title; };
    if (s.video) {
      const want = P(s.video);
      // 영상을 못 받으면 같은 항목의 화보로 돌아간다(다른 항목으로 넘어간 뒤 늦게 온 오류는 무시).
      vid.onerror = () => { if (lb.list[lb.i] === s) showImg(); };
      img.hidden = true;
      vid.hidden = false; vid.poster = P(s.l);
      vid.setAttribute('aria-label', title);
      if (vid.getAttribute('src') !== want) vid.src = want;
      try { vid.currentTime = 0; } catch { /* 아직 메타데이터 전 */ }
      if (!reducedMotion()) vid.play().catch(() => {});
    } else {
      vid.onerror = null;
      resetLbVid(vid);
      showImg();
    }
  }
  function resetLbVid(vid) {
    if (!vid) return;
    vid.pause(); vid.removeAttribute('src'); vid.load(); vid.hidden = true;
  }
  const lbStep = (k) => { lb.i = (lb.i + k + lb.list.length) % lb.list.length; drawLb(); };
  const closeLb = () => { const d = $('#lightbox'); resetLbVid($('.lb-body video', d)); if (d.open) { if (d.close) d.close(); else d.removeAttribute('open'); } };

  /* ═════════ 오리지널 캐릭터 카드 모션 ═════════ */
  // 영상은 처음 올려 두거나 초점이 닿을 때에야 만든다(첫 화면에서 받는 영상 0바이트).
  function charMotionOn(btn) {
    if (reducedMotion() || !btn.dataset.video || $('#lightbox').open) return;
    btn._motionWant = true;
    let vid = $('.char-vid', btn);
    if (!vid) {
      vid = document.createElement('video');
      vid.className = 'char-vid';
      vid.muted = true; vid.loop = true; vid.playsInline = true;
      vid.setAttribute('muted', ''); vid.setAttribute('playsinline', ''); vid.setAttribute('aria-hidden', 'true');
      vid.preload = 'none';
      vid.onplaying = () => { if (btn._motionWant) btn.classList.add('playing'); else vid.pause(); };
      vid.onerror = () => {
        btn._motionWant = false;
        btn.classList.remove('playing');
        delete btn.dataset.video;
        const tag = $('.char-motion-tag', btn);
        if (tag) tag.hidden = true;
        const lbl = btn.getAttribute('aria-label');
        if (lbl) btn.setAttribute('aria-label', EN ? lbl.replace(' motion and editorial', ' editorial') : lbl.replace(' 모션과 화보', ' 화보'));
        vid.remove();
      };
      const img = $('img', btn);
      if (img) img.after(vid); else btn.appendChild(vid);
      vid.src = P(btn.dataset.video);
    }
    vid.play().catch(() => {});
  }
  function charMotionOff(btn) {
    btn._motionWant = false;
    btn.classList.remove('playing');
    const vid = $('.char-vid', btn);
    if (vid && !vid.paused) vid.pause();
  }
  const isCharFocusVisible = (btn) => { try { return btn.matches(':focus-visible'); } catch { return document.activeElement === btn; } };
  function stopCharMotion() { document.querySelectorAll('#character .char-shot[data-video]').forEach(charMotionOff); }
  function bindCharMotion() {
    document.querySelectorAll('#character .char-shot[data-video]').forEach((btn) => {
      if (btn.dataset.motionBound) return;
      btn.dataset.motionBound = '1';
      btn.addEventListener('pointerenter', (e) => { if (e.pointerType !== 'touch') charMotionOn(btn); });
      btn.addEventListener('focusin', () => { if (isCharFocusVisible(btn)) charMotionOn(btn); });
      btn.addEventListener('pointerleave', (e) => { if (e.pointerType !== 'touch' && !isCharFocusVisible(btn)) charMotionOff(btn); });
      btn.addEventListener('focusout', () => { if (!btn.matches(':hover')) charMotionOff(btn); });
    });
  }

  /* ═════════ 맞춤 제작 v2: 전후 비교 슬라이더, 영상 재생, 다국어 트윈, 영상 크게 보기 ═════════ */
  const TWIN = {
    founder: {
      video: "media/founder-twin.mp4", poster: "img/bespoke/founder-2.webp",
      lines: {
        kr: { src: "media/voice-founder-kr.mp3", orig: '스튜디오에 매번 가지 않으셔도 됩니다. 대본 한 줄만 넣으면 한국어부터 해외 바이어용 영어, 일본어 영상까지 제 목소리 그대로 완성됩니다.', tr: '같은 대표님 목소리로 국내 릴스와 글로벌 바이어 브리핑을 한 번에 제작합니다.' },
        en: { src: "media/voice-founder-en.mp3", orig: 'You do not need to book a studio every week. From a single script, your digital twin delivers natural briefings in Korean, English, and Japanese in one consistent voice.', tr: '매주 스튜디오를 예약할 필요 없이 대본 하나로 한국어, 영어, 일본어 브리핑을 같은 목소리로 완성합니다.' },
        jp: { src: "media/voice-founder-jp.mp3", orig: '毎回スタジオで撮影する必要はありません。台本を一つ入れるだけで、韓国語から英語、日本語まで同じ声と雰囲気で届けられます。', tr: '매번 스튜디오에서 촬영할 필요 없이 대본 하나로 한국어부터 영어, 일본어까지 같은 목소리와 분위기로 전합니다.' },
      },
    },
    model: {
      video: "media/model-twin.mp4", poster: "img/bespoke/brand-1.webp",
      lines: {
        kr: { src: "media/voice-model-kr.mp3", orig: '단 한 번의 전속 모델 설계로 국내 상세페이지부터 미국, 일본 글로벌 런칭 캠페인까지 변하지 않는 얼굴과 목소리로 이어집니다.', tr: '전속 모델 한 명으로 국내외 전 채널의 얼굴과 목소리 톤을 하나로 묶습니다.' },
        en: { src: "media/voice-model-en.mp3", orig: 'One bespoke brand model powers every market, from flagship campaigns in Seoul to global launches in New York and Tokyo, with one unmistakable voice.', tr: '한 번의 전속 모델 설계로 서울 플래그십 캠페인부터 뉴욕, 도쿄 글로벌 런칭까지 변하지 않는 목소리로 이어 갑니다.' },
        jp: { src: "media/voice-model-jp.mp3", orig: '一度の専属モデル設計で、韓国のキャンペーンから日本、グローバルローンチまで、変わらない顔と声でブランドの世界観を届けます。', tr: '한 번의 전속 모델 설계로 한국 캠페인부터 일본, 글로벌 런칭까지 변하지 않는 얼굴과 목소리로 브랜드 세계관을 전합니다.' },
      },
    },
  };
  // 영문판: 보조 설명(tr)은 고정 문구표(I18N.twin)로
  if (EN && I18N.twin) for (const sp of Object.keys(TWIN)) for (const lg of Object.keys(TWIN[sp].lines)) {
    const t = (I18N.twin[sp] || {})[lg];
    if (t) TWIN[sp].lines[lg] = { ...TWIN[sp].lines[lg], tr: t };
  }
  const TWIN_LANG0 = EN ? 'en' : 'kr';
  const LANG_ATTR = { kr: 'ko', en: 'en', jp: 'ja' };
  const twin = { sp: '', lang: TWIN_LANG0 };
  const autoVids = () => $$('video[data-auto]');
  const vidOf = (b) => { const c = b.closest('.film, .ip-cell, .reel'); return c ? $('video', c) : null; };
  const vmOpenNow = () => { const d = $('#video-modal'); return !!(d && d.open); };
  // 자동 재생 영상: 화면에 보이고, 숨은 탭 밖이고, 직접 멈추지 않았고, 크게 보기 창이 닫혀 있을 때만 돈다
  function vidWant(v) {
    return !v.dataset.userPaused && v.dataset.seen === '1' && !v.closest('[hidden]') && document.body.dataset.view === 'roster' && !vmOpenNow();
  }
  function vidSync(v) {
    if (vidWant(v)) { if (v.paused) { const p = v.play(); if (p && p.catch) p.catch(() => {}); } }
    else if (!v.paused) v.pause();
    const c = v.closest('.film, .ip-cell, .reel');
    const pb = c && $('[data-act="v-play"]', c);
    if (pb) pb.textContent = v.dataset.userPaused ? tx('vidPlay', '재생') : tx('vidPause', '일시정지');
  }
  function mediaRefresh() { autoVids().forEach(vidSync); }
  function syncSound() { $$('[data-act="v-sound"]').forEach((b) => { const v = vidOf(b); b.setAttribute('aria-pressed', String(!!v && !v.muted)); }); }
  function muteFilms(except) { autoVids().forEach((v) => { if (v !== except) v.muted = true; }); syncSound(); }

  function initProduction() {
    if (still) autoVids().forEach((v) => { v.dataset.userPaused = '1'; });
    if ('IntersectionObserver' in window) {
      const io = new IntersectionObserver((ents) => ents.forEach((en) => { en.target.dataset.seen = en.isIntersecting ? '1' : ''; vidSync(en.target); }), { threshold: 0.15 });
      autoVids().forEach((v) => io.observe(v));
    } else autoVids().forEach((v) => { v.dataset.seen = '1'; });
    autoVids().forEach((v) => vidSync(v));
    initProofTabs();
    initCmp();
    initTwin();
    initExtras();
    const d = $('#video-modal');
    d.addEventListener('close', vmClosed);
    d.addEventListener('click', (e) => { if (e.target === d || e.target.classList.contains('vm-body')) vmClose(); });
  }

  // 4대 장벽 탭: 클릭, 좌우 화살표, Home, End
  function initProofTabs() {
    const tabs = $$('.pf-tabs [role="tab"]');
    const set = (b, focus) => {
      tabs.forEach((x) => {
        const on = x === b;
        x.setAttribute('aria-selected', String(on)); x.tabIndex = on ? 0 : -1;
        const p = document.getElementById(x.getAttribute('aria-controls')); if (p) p.hidden = !on;
      });
      if (focus) b.focus({ preventScroll: true });
      mediaRefresh();
    };
    tabs.forEach((b, i) => {
      b.addEventListener('click', () => set(b));
      b.addEventListener('keydown', (e) => {
        if (e.key === 'Home' || e.key === 'End') { e.preventDefault(); set(tabs[e.key === 'Home' ? 0 : tabs.length - 1], true); return; }
        const k = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
        if (k) { e.preventDefault(); set(tabs[(i + k + tabs.length) % tabs.length], true); }
      });
    });
  }

  // 전후 드래그 비교: 마우스, 터치 드래그, 키보드(좌우 5%씩), 범위 입력 모두 같은 --pos 하나를 움직인다
  function initCmp() {
    $$('[data-cmp]').forEach((box) => {
      const st = $('.cmp-stage', box), rg = $('.cmp-range', st);
      const imA = $('.cmp-a', st), imB = $('.cmp-b img', st), labA = $('.cmp-lab.l', st), labB = $('.cmp-lab.r', st);
      let pos = 50, drag = false;
      const setPos = (p) => {
        pos = Math.max(0, Math.min(100, Number(p) || 0));
        st.style.setProperty('--pos', pos + '%');
        rg.value = String(Math.round(pos));
        rg.setAttribute('aria-valuetext', `${Math.round(pos)}%`);
      };
      const fromX = (x) => { const r = st.getBoundingClientRect(); return r.width ? ((x - r.left) / r.width) * 100 : 50; };
      st.addEventListener('pointerdown', (e) => {
        if (e.button !== 0) return;
        drag = true; st.classList.add('drag');
        try { st.setPointerCapture(e.pointerId); } catch { /* 무시 */ }
        setPos(fromX(e.clientX));
      });
      // 끌기를 마친 뒤 범위 입력에 초점을 둬 바로 키보드 화살표로 이어 움직일 수 있게 한다
      st.addEventListener('mousedown', (e) => e.preventDefault());
      st.addEventListener('pointermove', (e) => { if (drag) setPos(fromX(e.clientX)); });
      const end = () => { if (drag) rg.focus({ preventScroll: true }); drag = false; st.classList.remove('drag'); };
      ['pointerup', 'pointercancel', 'lostpointercapture'].forEach((t) => st.addEventListener(t, end));
      st.addEventListener('dragstart', (e) => e.preventDefault());
      rg.addEventListener('input', () => setPos(rg.value));
      rg.addEventListener('keydown', (e) => {
        const k = e.key === 'ArrowRight' || e.key === 'ArrowUp' ? 5 : e.key === 'ArrowLeft' || e.key === 'ArrowDown' ? -5 : 0;
        if (k) { e.preventDefault(); setPos(pos + k); }
      });
      $$('.cmp-case', box).forEach((c) => c.addEventListener('click', () => {
        $$('.cmp-case', box).forEach((x) => x.setAttribute('aria-pressed', String(x === c)));
        st.dataset.shape = c.dataset.shape || 'tall';
        st.style.aspectRatio = c.dataset.ratio || '';
        imA.src = P(c.dataset.a); imA.alt = '';
        imB.src = P(c.dataset.b); imB.alt = '';
        labA.textContent = c.dataset.la; labB.textContent = c.dataset.lb;
        setPos(50);
      }));
      setPos(50);
    });
    $$('[data-pair]').forEach((box) => {
      const cardA = $('.pair-card.raw', box), cardB = $('.pair-card.out', box);
      const imA = $('.pair-a', box), imB = $('.pair-b', box);
      const labA = $('.pair-lab', cardA), labB = $('.pair-lab', cardB);
      $$('.cmp-case', box).forEach((c) => c.addEventListener('click', () => {
        $$('.cmp-case', box).forEach((x) => x.setAttribute('aria-pressed', String(x === c)));
        imA.src = P(c.dataset.a); imA.alt = c.dataset.la;
        imB.src = P(c.dataset.b); imB.alt = c.dataset.lb;
        labA.textContent = c.dataset.la; labB.textContent = c.dataset.lb;
        cardA.dataset.src = P(c.dataset.a); cardA.dataset.cap = c.dataset.la;
        cardB.dataset.src = P(c.dataset.b); cardB.dataset.cap = c.dataset.lb;
      }));
    });
  }

  // 다국어 보이스 체험: 화자를 바꾸면 영상과 대본이, 언어를 누르면 그 음성이 바로 재생된다
  const fmtT = (s) => { const n = Math.max(0, Math.floor(Number.isFinite(s) ? s : 0)); return `${Math.floor(n / 60)}:${String(n % 60).padStart(2, '0')}`; };
  function initTwin() {
    const au = $('#twin-audio'), v = $('#twin-video'), prog = $('#twin-prog');
    if (!au || !v || !prog) return;
    $$('[data-twin-speaker]').forEach((b) => b.addEventListener('click', () => twinSet(b.dataset.twinSpeaker, twin.lang, false)));
    $$('[data-twin-lang]').forEach((b) => b.addEventListener('click', () => twinSet(twin.sp, b.dataset.twinLang, true)));
    $('#twin-play').addEventListener('click', () => { if (au.paused) twinPlay(); else au.pause(); });
    ['play', 'playing', 'pause'].forEach((t) => au.addEventListener(t, twinUi));
    au.addEventListener('ended', () => { twinUi(); twinTime(); });
    ['loadedmetadata', 'durationchange', 'timeupdate', 'seeked', 'emptied'].forEach((t) => au.addEventListener(t, twinTime));
    const unswap = () => v.classList.remove('swap');
    v.addEventListener('loadeddata', unswap); v.addEventListener('error', unswap);
    let seeking = false;
    const seekX = (x) => { const r = prog.getBoundingClientRect(); if (au.duration && r.width) au.currentTime = Math.max(0, Math.min(1, (x - r.left) / r.width)) * au.duration; twinTime(); };
    prog.addEventListener('pointerdown', (e) => { seeking = true; try { prog.setPointerCapture(e.pointerId); } catch { /* 무시 */ } seekX(e.clientX); });
    prog.addEventListener('pointermove', (e) => { if (seeking) seekX(e.clientX); });
    ['pointerup', 'pointercancel', 'lostpointercapture'].forEach((t) => prog.addEventListener(t, () => { seeking = false; }));
    prog.addEventListener('keydown', (e) => {
      if (!au.duration) return;
      const k = e.key === 'ArrowRight' || e.key === 'ArrowUp' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowDown' ? -1 : 0;
      if (k) { e.preventDefault(); au.currentTime = Math.max(0, Math.min(au.duration, au.currentTime + k)); twinTime(); }
      else if (e.key === 'Home') { e.preventDefault(); au.currentTime = 0; twinTime(); }
      else if (e.key === 'End') { e.preventDefault(); au.currentTime = au.duration; twinTime(); }
    });
    twinSet('founder', TWIN_LANG0, false);
  }
  function twinSet(sp, lang, play) {
    const S = TWIN[sp] ? sp : 'founder', T = TWIN[S], Lg = T.lines[lang] ? lang : TWIN_LANG0, line = T.lines[Lg];
    const au = $('#twin-audio'), v = $('#twin-video');
    const spChanged = S !== twin.sp;
    twin.sp = S; twin.lang = Lg;
    $$('[data-twin-speaker]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.twinSpeaker === S)));
    $$('[data-twin-lang]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.twinLang === Lg)));
    if (spChanged && v.getAttribute('src') !== P(T.video)) {
      v.classList.add('swap');
      setTimeout(() => v.classList.remove('swap'), 1400);
      v.poster = P(T.poster); v.src = P(T.video);
      vidSync(v);
    }
    if (au.getAttribute('src') !== P(line.src)) { au.pause(); au.src = P(line.src); }
    else if (play) au.currentTime = 0;
    const orig = $('#twin-orig'), sub = $('#twin-sub');
    orig.textContent = line.orig; orig.lang = LANG_ATTR[Lg];
    sub.textContent = line.orig; sub.lang = LANG_ATTR[Lg];
    $('#twin-tr').textContent = line.tr;
    if (play) twinPlay(); else { twinUi(); twinTime(); }
  }
  function twinPlay() {
    const au = $('#twin-audio'); if (!au) return;
    hushAll('twin');
    if (au.ended) au.currentTime = 0;
    const p = au.play(); if (p && p.catch) p.catch(() => twinUi());
  }
  function twinStop() { const au = $('#twin-audio'); if (au && !au.paused) au.pause(); }
  function twinUi() {
    const au = $('#twin-audio'); if (!au) return;
    const on = !au.paused && !au.ended;
    $('#twin').classList.toggle('is-playing', on);
    $('#twin-state-t').textContent = on ? tx('twinPlaying', '음성 재생 중') : tx('twinIdle', '언어 버튼을 눌러 들어 보세요');
    $('#twin-play').setAttribute('aria-pressed', String(on));
  }
  function twinTime() {
    const au = $('#twin-audio'); if (!au) return;
    const d = Number.isFinite(au.duration) ? au.duration : 0, c = au.currentTime || 0, pct = d ? Math.min(100, (c / d) * 100) : 0;
    $('#twin-time').textContent = `${fmtT(c)} / ${fmtT(d)}`;
    $('#twin-prog-fill').style.width = pct + '%';
    const prog = $('#twin-prog');
    prog.setAttribute('aria-valuenow', String(Math.round(pct)));
    prog.setAttribute('aria-valuetext', `${fmtT(c)} / ${fmtT(d)}`);
  }

  /* ═════════ 맞춤 제작: 10대 특전 체험 (특전 탭, 촬영 프리셋, 사운드 키트, QR 앰배서더) ═════════ */
  // 소리는 한 번에 하나만 난다(다국어 트윈 음성, 사운드 키트, 앰배서더 응답, 브랜드 필름 소리). keep에 적은 쪽만 그대로 둔다
  function hushAll(keep) {
    if (keep !== 'twin') twinStop();
    if (keep !== 'sfx') sfxStop();
    if (keep !== 'amb') ambStop();
    if (keep !== 'film') muteFilms();
    if (keep !== 'glb') glbStop();
  }
  function initExtras() {
    const box = $('#bespoke-extras'); if (!box) return;
    // 특전 탭: 클릭, 좌우 화살표, Home, End. 탭을 옮기면 그 안에서 나던 소리를 멈춘다
    const tabs = $$('.bx-tabs [role="tab"]', box);
    const setTab = (b, focus) => {
      if (b.getAttribute('aria-selected') !== 'true') {
        tabs.forEach((x) => {
          const on = x === b;
          x.setAttribute('aria-selected', String(on)); x.tabIndex = on ? 0 : -1;
          const p = document.getElementById(x.getAttribute('aria-controls')); if (p) p.hidden = !on;
        });
        sfxStop(); ambStop(); glbStop();
        mediaRefresh();
      }
      if (focus) b.focus({ preventScroll: true });
    };
    tabs.forEach((b, i) => {
      b.addEventListener('click', () => setTab(b));
      b.addEventListener('keydown', (e) => {
        if (e.key === 'Home' || e.key === 'End') { e.preventDefault(); setTab(tabs[e.key === 'Home' ? 0 : tabs.length - 1], true); return; }
        const k = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
        if (k) { e.preventDefault(); setTab(tabs[(i + k + tabs.length) % tabs.length], true); }
      });
    });

    // 01 촬영 프리셋: 누르면 결과 컷, 출력 규격, 자동 반영 요소가 함께 바뀐다
    const img = $('#bx-pre-img'), presets = $$('[data-preset]', box);
    let want = img ? P(img.getAttribute('src')) : '';
    if (img) {
      const unswap = () => img.classList.remove('swap');
      img.addEventListener('load', unswap); img.addEventListener('error', unswap);
      presets.forEach((b) => b.addEventListener('click', () => {
        presets.forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
        $('#bx-pre-ratio').textContent = `OUTPUT ${b.dataset.ratio}`;
        $('#bx-pre-spec').textContent = b.dataset.spec;
        $('#bx-pre-auto').textContent = b.dataset.auto;
        const src = P(b.dataset.src), alt = b.textContent.trim();
        if (want === src) return;
        want = src;
        img.classList.add('swap');
        setTimeout(() => {
          if (want !== src) return;
          img.alt = alt;
          if (img.getAttribute('src') === src) unswap(); else img.src = src;
          setTimeout(unswap, 1200);
        }, still ? 0 : 160);
      }));
    }

    // 04 사운드 키트: 실제 파형을 그리고, 하나를 틀면 다른 소리는 모두 멈춘다
    $$('.bx-track', box).forEach((row) => {
      const au = $('audio', row), btn = $('.bx-play', row), wave = $('.bx-wave', row);
      if (!au || !btn) return;
      if (wave) {
        // 거의 무음인 칸(8% 이하)은 막대 대신 가운데 가는 선만 보여 점선처럼 끊겨 보이지 않게 한다
        const bars = (wave.dataset.wave || '').split(',').map(Number).filter((n) => n > 0).map((h) => (h <= 8 ? '<i class="z"></i>' : `<i style="height:${Math.min(100, h)}%"></i>`)).join('');
        wave.innerHTML = `<span class="bx-wave-base">${bars}</span><span class="bx-wave-fill">${bars}</span>`;
      }
      btn.addEventListener('click', () => { if (au.paused || au.ended) sfxPlay(row); else sfxStop(); });
      ['play', 'playing', 'pause', 'ended'].forEach((t) => au.addEventListener(t, () => sfxUi(row)));
    });

    // 05 QR 앰배서더: 질문을 누르면 그 응답 음성, 화자 영상, 말풍선이 함께 바뀐다
    const ambAu = $('#amb-audio'), ambV = $('#amb-video');
    if (ambAu && ambV) {
      $$('[data-amb]', box).forEach((c) => c.addEventListener('click', () => ambSet(c, true)));
      $('#amb-replay').addEventListener('click', () => ambPlay(true));
      $('#amb-stop').addEventListener('click', ambStop);
      ['play', 'playing', 'pause', 'ended'].forEach((t) => ambAu.addEventListener(t, ambUi));
      ['loadedmetadata', 'durationchange', 'timeupdate', 'seeked', 'emptied'].forEach((t) => ambAu.addEventListener(t, ambTime));
      const unswapV = () => ambV.classList.remove('swap');
      ambV.addEventListener('loadeddata', unswapV); ambV.addEventListener('error', unswapV);
      ambSet(EN ? $('[data-amb="q3"]', box) || $('[data-amb]', box) : $('[data-amb="q1"]', box), false);
    }

    // 06 굿즈 키트: 스탬프와 칼선 시트를 바꾸면 인쇄 규격 표도 함께 바뀐다
    const GOODS = EN && I18N.goods ? I18N.goods : {
      stamp: [['인쇄 방식', '1도 흑백 스탬프'], ['후가공', '박 인쇄'], ['접수처', '컵홀더 즉시 접수']],
      cut: [['해상도와 색상', '300DPI CMYK'], ['도련', '도련 3mm'], ['칼선', '칼선 별색 레이어']],
    };
    const goodsBtns = $$('[data-goods]', box);
    goodsBtns.forEach((b) => b.addEventListener('click', () => {
      const k = b.dataset.goods, v = GOODS[k]; if (!v) return;
      goodsBtns.forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
      $('#bx-gd-stamp').hidden = k !== 'stamp'; $('#bx-gd-cut').hidden = k !== 'cut';
      ['#bx-gd-a', '#bx-gd-b', '#bx-gd-c'].forEach((id, i) => {
        const dd = $(id); dd.textContent = v[i][1]; dd.previousElementSibling.textContent = v[i][0];
      });
    }));

    // 복사 버튼은 잠깐 '복사 완료'로 바뀌었다가 원래 이름으로 돌아온다
    const copyBtn = (btn, getText, done) => {
      if (!btn) return () => {};
      let t = 0;
      const back = () => { clearTimeout(t); btn.textContent = btn.dataset.label; btn.classList.remove('is-done'); };
      btn.addEventListener('click', () => {
        copy(getText(), done);
        btn.textContent = tx('copiedBtn', '복사 완료'); btn.classList.add('is-done');
        clearTimeout(t); t = setTimeout(back, 1800);
      });
      return back;
    };

    // 07 스티커 12종: 누르면 상담 창 말풍선이 그 상황의 추천 응대 문구로 바뀐다
    const stk = $$('.bx-stk-b', box);
    stk.forEach((b) => b.addEventListener('click', () => {
      stk.forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
      $('#bx-chat-face').dataset.face = b.dataset.face;
      $('#bx-chat-who').textContent = $('span', b).textContent.replace(/\s+/g, ' ').trim();
      $('#bx-chat-say').textContent = b.dataset.say;
    }));
    copyBtn($('#bx-chat-copy'), () => $('#bx-chat-say').textContent, tx('toastStickerCopied', '응대 문구를 복사했습니다.'));

    // 08 가상인물 표시: 매체를 고르면 견본의 표시 자리, 점검표, 넣을 문구와 그 자리가 함께 바뀐다
    const MEDIA = EN && I18N.media ? I18N.media : {
      meta: { name: '메타 인스타그램', pos: 'tr', ratio: 'REELS 9:16', list: ['프로필과 단추, 캡션을 피해 인물이 나오는 동안 가까운 자리에 배경과 구분되는 색으로 「AI\u00a0가상인물」 표시하기', '일반 게시물과 릴스는 인스타그램 앱에서 「AI\u00a0레이블\u00a0추가」\u2060를 켜고, 광고는 광고 관리자에 AI 사용 항목이 나오면 체크하기', '가상인물이 직접 써 본 듯한 대사와 자막 대신 확인된 제품 사실로 소개하기'], where: '캡션 첫 줄에 넣는 문구', notice: 'AI를 기반으로 생성된 가상인물이 포함된 게시물입니다. 이 콘텐츠는 광고입니다.' },
      naver: { name: '네이버 쇼핑', pos: 'br', ratio: 'DETAIL PAGE 1:1', list: ['AI로 만든 대표 이미지 안에 AI 활용 문구나 아이콘은 넣고, 가격, 배송, 홍보 문구는 빼기', '상세페이지 맨 아래가 아니라 모델 이미지나 영상 안, 또는 바로 옆에 「AI\u00a0가상인물」 표시 넣기', '의료기기, 건강기능식품, 유아식품, 신선식품, 의약외품은 AI 이미지를 쓸 수 있는지 먼저 확인하기'], where: '상세페이지 모델 이미지 바로 옆에 넣는 문구', notice: '이 이미지는 AI로 제작했으며 모델은 가상인물입니다. 제품 사용 모습은 연출된 장면입니다.' },
      youtube: { name: '유튜브 쇼츠', pos: 'tl', ratio: 'SHORTS 9:16', list: ['아래쪽 제목과 오른쪽 단추를 피해 인물이 나오는 동안 가까운 자리에 배경과 구분되는 색으로 「AI\u00a0가상인물」 표시하기', '유튜브 스튜디오에서 영상을 올릴 때 「속성」\u2060의 「AI\u00a0사용」\u2060에서 「예」 고르기', '식품과 화장품 광고에서 의사, 약사, 교수 같은 전문가가 추천하는 것으로 오인하게 하는 차림이나 대사 빼기'], where: '설명란 첫 줄에 넣는 문구', notice: 'AI를 기반으로 생성된 가상인물이 포함된 광고 영상입니다.' },
      coupang: { name: '쿠팡 로켓', pos: 'br', ratio: 'DETAIL PAGE 1:1', list: ['대표 이미지는 글자와 로고를 얹지 않은 흰 배경 상품 사진으로 두고, 의류처럼 모델 착용이 되는 카테고리는 따로 확인하기', '추가 이미지와 상세페이지의 모델 컷 안이나 바로 옆에 「AI\u00a0가상인물」 표시 넣기', '질병 치료처럼 의약품으로 오인될 효능 표현과 가상인물이 직접 써 본 것처럼 쓴 문장은 상세 문구에서 빼기'], where: '상세페이지 모델 이미지 바로 옆에 넣는 문구', notice: '이 이미지 속 모델은 AI로 만든 가상인물입니다. 제품 사용 모습은 연출된 장면입니다.' },
    };
    const mediaBtns = $$('[data-media]', box);
    const setMedia = (b) => {
      const m = MEDIA[b.dataset.media]; if (!m) return;
      mediaBtns.forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
      $('#bx-end').dataset.pos = m.pos;
      $('#bx-end-ratio').textContent = m.ratio;
      $('#bx-cp-name').textContent = EN ? `${m.name}${tx('checkSuffix', '')}` : `${m.name} 등록 전 3단계 점검`;
      const list = $('#bx-cp-list'); list.textContent = '';
      m.list.forEach((s) => { const li = document.createElement('li'); li.textContent = s; list.append(li); });
      $('#bx-cp-where').textContent = m.where;
      $('#bx-cp-notice').textContent = m.notice;
    };
    if (mediaBtns[0]) setMedia(mediaBtns[0]);
    const copyBack = copyBtn($('#bx-cp-copy'), () => $('#bx-cp-notice').textContent, tx('toastNoticeCopied', '고지 문구를 복사했습니다.'));
    // 매체를 바꾸면 앞 매체의 「복사 완료」를 지운다
    mediaBtns.forEach((b) => b.addEventListener('click', () => { setMedia(b); copyBack(); }));

    // 09 다국어 해외몰: 언어를 고르면 카드가 바뀌고, 영어와 일본어는 실제 음성 샘플을 들려준다
    const GLB = EN && I18N.glb ? I18N.glb : {
      en: { mk: 'AMAZON / US', lang: 'en', hook: 'Your skin, calm in 3 seconds.', title: 'Botanical Calming Serum, Fragrance Free, 24H Hydration for Sensitive Skin, 1.01 fl oz', usp: ['Fragrance free and alcohol free for daily sensitive skin care', 'Lightweight texture that absorbs in seconds, no sticky finish', 'Made in Korea with a plant based soothing complex'], memo: '아마존 검색 노출에 맞춰 핵심 키워드를 타이틀 앞쪽에 두고, 미국 광고 기준에 맞게 치료 효능 표현을 뺐습니다.', audio: "media/voice-model-en.mp3", sub: '전속 모델 영어 원어민 억양 샘플' },
      jp: { mk: 'QOO10 / JAPAN', lang: 'ja', hook: '3秒で、肌がほっとする。', title: '【韓国コスメ】低刺激 鎮静セラム 無香料 敏感肌 毎日ケア 30ml', usp: ['無香料、アルコールフリーで敏感肌にもやさしい', 'べたつかず、すっとなじむ軽いテクスチャー', '植物由来の鎮静成分で毎日のゆらぎ肌ケア'], memo: '큐텐 재팬 검색 관습대로 【韓国コスメ】 태그를 앞에 두고, 일본 약기법에 걸리는 효능 단정 표현을 부드럽게 바꿨습니다.', audio: "media/voice-model-jp.mp3", sub: '전속 모델 일본어 원어민 억양 샘플' },
      zh: { mk: 'XIAOHONGSHU', lang: 'zh', hook: '3秒，让肌肤安静下来。', title: '韩国小众宝藏精华，敏感肌闭眼入，无香精温和舒缓', usp: ['无香精、无酒精，敏感肌日常也安心', '轻薄水润，一抹就吸收不黏腻', '植物舒缓配方，换季泛红稳稳的'], memo: '샤오홍슈 노트 문화에 맞춰 후기형 말투의 타이틀로 바꾸고, 중국 광고법의 최상급 금지어를 걸러 냈습니다. 중국어 음성은 실제 제작 때 함께 납품합니다.', audio: '', sub: '' },
    };
    const glbBtns = $$('[data-glb]', box), glbAu = $('#glb-audio');
    const setGlb = (b) => {
      const g = GLB[b.dataset.glb]; if (!g) return;
      glbBtns.forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
      glbStop();
      $('#bx-glb-mk').textContent = g.mk;
      const hook = $('#bx-glb-hook'); hook.textContent = g.hook; hook.lang = g.lang;
      const title = $('#bx-glb-title'); title.textContent = g.title; title.lang = g.lang;
      const usp = $('#bx-glb-usp'); usp.lang = g.lang; usp.textContent = '';
      g.usp.forEach((s) => { const li = document.createElement('li'); li.textContent = s; usp.append(li); });
      $('#bx-glb-memo').textContent = g.memo;
      $('.bx-glb-ctl', box).hidden = !g.audio;
      $('#bx-glb-ctl-s').textContent = g.sub;
      if (g.audio && glbAu.getAttribute('src') !== P(g.audio)) glbAu.src = P(g.audio);
    };
    if (glbAu) {
      glbBtns.forEach((b) => b.addEventListener('click', () => setGlb(b)));
      $('#bx-glb-play').addEventListener('click', () => { if (glbAu.paused || glbAu.ended) glbPlay(); else glbStop(); });
      ['play', 'playing', 'pause', 'ended'].forEach((t) => glbAu.addEventListener(t, glbUi));
      if (glbBtns[0]) setGlb(glbBtns[0]);
    }
  }
  function glbPlay() {
    const au = $('#glb-audio'); if (!au) return;
    hushAll('glb');
    if (au.currentTime) au.currentTime = 0;
    const p = au.play(); if (p && p.catch) p.catch(() => glbUi());
  }
  function glbStop() {
    const au = $('#glb-audio'); if (!au) return;
    if (!au.paused) au.pause();
    if (au.currentTime) au.currentTime = 0;
    glbUi();
  }
  function glbUi() {
    const au = $('#glb-audio'), btn = $('#bx-glb-play'), w = $('#bx-glb'); if (!au || !btn || !w) return;
    const on = !au.paused && !au.ended;
    w.classList.toggle('is-on', on);
    btn.setAttribute('aria-pressed', String(on));
    btn.setAttribute('aria-label', on ? tx('glbStop', '음성 샘플 정지') : tx('glbPlay', '음성 샘플 듣기'));
    $('#bx-glb-ctl-b').textContent = on ? tx('glbPlaying', '음성 샘플 재생 중') : tx('glbPlay', '음성 샘플 듣기');
  }
  const sfxRows = () => $$('#bespoke-extras .bx-track');
  let sfxRaf = 0;
  function sfxTick() {
    sfxRaf = 0;
    let live = false;
    sfxRows().forEach((row) => {
      const au = $('audio', row), d = Number.isFinite(au.duration) ? au.duration : 0;
      if (au.paused || au.ended) return; // 멈춘 행은 sfxUi가 0%로 되돌린다
      row.style.setProperty('--p', (d ? Math.min(100, (au.currentTime / d) * 100) : 0).toFixed(2) + '%');
      live = true;
    });
    if (live) sfxRaf = requestAnimationFrame(sfxTick);
  }
  function sfxPlay(row) {
    hushAll('sfx');
    sfxRows().forEach((r) => { if (r !== row) { const a = $('audio', r); if (!a.paused) a.pause(); if (a.currentTime) a.currentTime = 0; } });
    const au = $('audio', row);
    if (au.currentTime) au.currentTime = 0;
    const p = au.play(); if (p && p.catch) p.catch(() => sfxUi(row));
  }
  function sfxStop() {
    sfxRows().forEach((r) => { const a = $('audio', r); if (!a) return; if (!a.paused) a.pause(); if (a.currentTime) a.currentTime = 0; sfxUi(r); });
  }
  function sfxUi(row) {
    const au = $('audio', row), btn = $('.bx-play', row); if (!au || !btn) return;
    const on = !au.paused && !au.ended;
    row.classList.toggle('is-on', on);
    btn.setAttribute('aria-pressed', String(on));
    btn.setAttribute('aria-label', `${btn.dataset.name} ${on ? tx('vidPause', '정지') : tx('vidPlay', '재생')}`);
    if (on) { if (!sfxRaf) sfxRaf = requestAnimationFrame(sfxTick); }
    else row.style.setProperty('--p', '0%');
  }
  function ambSet(c, play) {
    const au = $('#amb-audio'), v = $('#amb-video'); if (!c || !au || !v) return;
    $$('#bespoke-extras [data-amb]').forEach((x) => x.setAttribute('aria-pressed', String(x === c)));
    $('#amb-who').textContent = c.dataset.who;
    const say = $('#amb-say'); say.textContent = c.dataset.say; say.lang = c.dataset.lang || 'ko';
    if (v.getAttribute('src') !== P(c.dataset.video)) {
      v.classList.add('swap');
      setTimeout(() => v.classList.remove('swap'), 1400);
      v.poster = P(c.dataset.poster); v.src = P(c.dataset.video);
      vidSync(v);
    }
    if (au.getAttribute('src') !== P(c.dataset.audio)) { au.pause(); au.src = P(c.dataset.audio); }
    if (play) ambPlay(true); else { ambUi(); ambTime(); }
  }
  function ambPlay(restart) {
    const au = $('#amb-audio'); if (!au) return;
    hushAll('amb');
    if (restart || au.ended) au.currentTime = 0;
    const p = au.play(); if (p && p.catch) p.catch(() => ambUi());
  }
  function ambStop() {
    const au = $('#amb-audio'); if (!au) return;
    if (!au.paused) au.pause();
    if (au.currentTime) au.currentTime = 0;
    ambUi(); ambTime();
  }
  function ambUi() {
    const au = $('#amb-audio'), w = $('#bx-amb'); if (!au || !w) return;
    const on = !au.paused && !au.ended;
    w.classList.toggle('is-on', on);
    $('#amb-state').textContent = on ? tx('ambPlaying', '음성 응답 중') : tx('ambIdle', '질문을 눌러 보세요');
  }
  function ambTime() {
    const au = $('#amb-audio'), f = $('#amb-prog-fill'); if (!au || !f) return;
    const d = Number.isFinite(au.duration) ? au.duration : 0;
    f.style.width = (d ? Math.min(100, ((au.currentTime || 0) / d) * 100) : 0) + '%';
  }

  // 영상 크게 보기: 다크 창에서 소리 켜고 재생, ESC나 닫기로 닫으면 멈춘다
  function vmOpen(src, poster, title) {
    if (!src) return;
    hushAll('film');
    const d = $('#video-modal'), v = $('video', d);
    $('.vm-t', d).textContent = title || '';
    v.poster = poster || ''; v.src = src; v.muted = false; v.volume = 1;
    if (!d.open) { if (d.showModal) d.showModal(); else d.setAttribute('open', ''); }
    mediaRefresh();
    const p = v.play(); if (p && p.catch) p.catch(() => {});
  }
  function vmClose() {
    const d = $('#video-modal'); if (!d || !d.open) return;
    if (d.close) d.close(); else { d.removeAttribute('open'); vmClosed(); }
  }
  function vmClosed() {
    const v = $('#video-modal video'); if (!v) return;
    v.pause(); v.removeAttribute('src'); v.removeAttribute('poster'); v.load();
    mediaRefresh();
  }

  /* ═════════ 라우팅 ═════════ */
  const VIEWS = ['roster', 'all', 'model', 'lineup', 'pkg'];
  const ROSTER_ANCHORS = { idol: 'idol', solo: 'idol', character: 'character', 'next-ip': 'character', bespoke: 'bespoke', 'bespoke-proof': 'bespoke', 'bespoke-lineup': 'bespoke', 'bespoke-extras': 'bespoke', guide: '' };
  let lastPkgKey = '';
  const savedScroll = {};
  function show(view, opt = {}) {
    const prev = document.body.dataset.view;
    if (prev && prev !== view && view === 'model' && (prev === 'roster' || prev === 'all' || prev === 'lineup')) savedScroll[prev] = scrollY;
    if (view !== 'pkg') { shared = null; sharedCode = ''; sharedRaw = ''; sharedMissing = []; sharedLead = ''; shownDroppedPkg = []; lastPkgKey = ''; } // 받은 조합은 그 화면에서만
    if (view !== 'roster') { stopCharMotion(); hushAll('film'); }
    VIEWS.forEach((k) => { $('#view-' + k).hidden = k !== view; });
    document.body.dataset.view = view;
    const navKey = view === 'roster' && opt.anchor === 'guide' ? 'guide' : view === 'roster' && /^bespoke/.test(opt.anchor || '') ? 'bespoke' : view;
    $$('.hd-nav a').forEach((a) => { if (a.dataset.nav === navKey) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
    const sl = $('#sl-link'); if (view === 'pkg') sl.setAttribute('aria-current', 'page'); else sl.removeAttribute('aria-current');
    if (view === 'roster') {
      const f = opt.anchor ? ROSTER_ANCHORS[opt.anchor] : 'idol';
      if (f && filterBar) { $('#view-roster').dataset.filter = f; filterBar.set(filterBar.by(f), { silent: true, move: false }); }
      if (opt.team && groupOf(opt.team)) showTeam(opt.team);
      syncPkg();
    }
    if (view === 'all') renderAll();
    if (view === 'model') renderModel(opt.code, opt.tab);
    if (view === 'lineup') renderLineup();
    if (view === 'pkg') {
      const pkgKey = pkgKeyOf(opt);
      if (prev === 'pkg' && lastPkgKey === pkgKey && $('#inq')) wireInq();
      else renderPkg(opt);
    }
    // 상단 「섭외 문의」: 받은 조합 화면에서는 그 조합의 문의 글(Ctrl · ⌘ 클릭 새 탭도 같은 조합), 다른 화면에서는 내 문의 글
    const hdInqToken = sharedMissing.length ? sharedRaw : sharedCode;
    $('.hd-cta').setAttribute('href', shared !== null ? `#p-${hdInqToken}-inq` : '#pkg-inq');
    mediaRefresh();
    fitAll();
    requestAnimationFrame(() => {
      // 옛 「다음 캐릭터 준비 중」 칸 주소(#next-ip)는 그 칸이 빠졌으므로 오리지널 캐릭터 구역으로 연다
      const el = opt.anchor && document.getElementById(opt.anchor === 'next-ip' ? 'character' : opt.anchor);
      if (el) {
        if (view === 'roster' && ROSTER_ANCHORS[opt.anchor] !== undefined) {
          const railKey = opt.anchor === 'next-ip' ? 'character' : opt.anchor === 'solo' ? 'idol' : /^bespoke/.test(opt.anchor) ? 'bespoke' : opt.anchor;
          markRail(railKey);
        }
        el.scrollIntoView({ behavior: prev === view ? smooth : 'auto', block: 'start' });
      }
      else if (prev === 'model' && savedScroll[view] !== undefined) { const y = savedScroll[view]; delete savedScroll[view]; scrollTo({ top: y, behavior: 'auto' }); }
      else if (!opt.keep) scrollTo({ top: 0, behavior: 'auto' });
      if (prev !== view && !$('#brief').contains(document.activeElement)) $('#main').focus({ preventScroll: true });
    });
  }
  let nextTeam = '';
  function route() {
    let h = '';
    try { h = decodeURIComponent(location.hash.slice(1)); } catch { h = location.hash.slice(1); }
    const team = nextTeam; nextTeam = '';
    if ($('#lightbox').open) closeLb();
    if (!h || h === 'roster' || h === 'board' || h === 'swipe') return show('roster', { team });
    if (Object.prototype.hasOwnProperty.call(ROSTER_ANCHORS, h)) return show('roster', { anchor: h });
    if (h === 'all' || h === 'lineup' || h === 'pkg') return show(h);
    if (h === 'pkg-inq' || h === 'inq') return show('pkg', { anchor: 'inq' });
    // 구판 「영상으로 보기」(#row · #row-<code>)
    let m = h.match(/^row(?:-([A-Z]\d\d))?$/);
    if (m) return m[1] && byCode(m[1]) ? show('model', { code: m[1] }) : show('all');
    // 구판 그룹 페이지(#g-<팀>) — 영문 표기 변경 전 옛 주소도 OPALIN으로 잇는다. 해체된 팀(OPALIN · SWELL)은 솔로 모델 구역(#solo)으로 안내한다.
    m = h.match(/^g-(.+)$/);
    if (m) {
      const id = m[1].replace(/^O[PF]ALINE?$/, 'OPALIN');
      if (groupOf(id)) return show('roster', { team: id });
      if (id === 'OPALIN' || id === 'SWELL') {
        show('roster', { anchor: 'solo' });
        toast(tx('toastDisbandedSolo', 'OPALIN과 SWELL은 재편되어 윤슬은 RIVET에 합류했고, 노아와 시우가 전속 솔로 모델로 활동합니다.'));
        return;
      }
      return show('roster');
    }
    m = h.match(/^m-([A-Z]\d\d)(?:-([a-z]+))?$/) || h.match(/^([A-Z]\d\d)$/);
    if (m && byCode(m[1])) return show('model', { code: m[1], tab: m[2] || '' });
    m = h.match(/^p-(.+?)(-inq)?$/);
    if (m) return show('pkg', { share: m[1], anchor: m[2] ? 'inq' : '' });
    return show('roster');
  }
  const goInq = () => { const tok = sharedMissing.length ? sharedRaw : sharedCode; const h = shared !== null && document.body.dataset.view === 'pkg' ? `#p-${tok}-inq` : '#pkg-inq'; if (location.hash === h) route(); else location.hash = h; };
  // 받은 조합 화면 안에서 그 조합의 문의 글로: 주소는 그대로 두고 문의 글까지 부드럽게 내려간다
  function toSharedInq(modeBefore) {
    if (modeBefore !== state.inqMode) renderPkg({ share: sharedRaw || sharedCode }); else wireInq();
    requestAnimationFrame(() => { const el = $('#inq'); if (el) el.scrollIntoView({ behavior: smooth, block: 'start' }); });
  }

  /* ═════════ 이벤트 ═════════ */
  function bind() {
    $('#find-toggle').addEventListener('click', () => openBrief(!$('#brief').classList.contains('open')));
    $('#intro-find')?.addEventListener('click', () => openBrief(true));
    $('#brief-close').addEventListener('click', () => openBrief(false));
    $('#brief-clear').addEventListener('click', () => { $('#brief-q').value = ''; state.q = ''; briefGo(true); $('#brief-q').focus(); });
    $('#brief-q').value = state.q || '';
    $('#brief-q').addEventListener('input', (e) => { state.q = e.target.value; state.allF = 'all'; briefGo(false); });
    $$('.chip').forEach((c) => c.addEventListener('click', () => { $('#brief-q').value = c.dataset.chip; state.q = c.dataset.chip; state.allF = 'all'; briefGo(true); }));
    briefSync();

    document.addEventListener('click', (e) => {
      const skip = e.target.closest('a.skip');
      if (skip) {
        e.preventDefault();
        const m = $('#main');
        if (m) { m.focus(); m.scrollIntoView({ behavior: 'auto', block: 'start' }); }
        return;
      }
      const besJump = e.target.closest('[data-bes-type]');
      if (besJump && BES_TYPES.includes(besJump.dataset.besType)) {
        if (besJump.dataset.besInd && BES_INDS.includes(besJump.dataset.besInd)) state.besInd = besJump.dataset.besInd;
        state.besType = besJump.dataset.besType; save(); syncBes();
      }
      const inq = e.target.closest('[data-inq]');
      if (inq) {
        const before = state.inqMode;
        state.inqMode = inq.dataset.inq; save();
        if (inq.tagName !== 'A') { goInq(); return; }
        const curInqHref = `#p-${sharedMissing.length ? sharedRaw : sharedCode}-inq`;
        if (shared !== null && document.body.dataset.view === 'pkg' && inq.getAttribute('href') === curInqHref && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey && e.button === 0) { e.preventDefault(); toSharedInq(before); return; }
      }
      const back = e.target.closest('.mb-back[data-team]');
      if (back) nextTeam = back.dataset.team;
      const a = e.target.closest('a[href^="#"]');
      if (a && a.getAttribute('href') === location.hash && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey && e.button === 0) { e.preventDefault(); route(); return; }
      const t = e.target.closest('[data-act]');
      if (!t) return;
      const act = t.dataset.act, code = t.dataset.code;
      switch (act) {
        case 'toggle': toggle(code); break;
        case 'team-add': {
          const g = groupOf(state.team);
          if (teamMembers(g).every((m) => inPkg(m.code))) { state.pkgMode = 'compare'; save(); location.hash = '#pkg'; } else addTeam(g);
          break;
        }
        case 'team-inq': addTeam(groupOf(state.team)); state.lead = ''; state.inqMode = 'artist'; save(); location.hash = '#pkg-inq'; break;
        case 'artist-inq': if (!inPkg(code)) toggle(code); state.lead = code; state.inqMode = 'artist'; save(); location.hash = '#pkg-inq'; break;
        case 'vw-prev': vwGo(vw.i - 1); break;
        case 'vw-next': vwGo(vw.i + 1); break;
        case 'vw-go': vwGo(Number(t.dataset.i)); break;
        case 'vw-pick': vw.i = Number(t.dataset.i); vw.mode = 'one'; renderViewer(); break;
        case 'vw-mode': vw.mode = vw.mode === 'one' ? 'grid' : 'one'; renderViewer(); break;
        case 'vw-open': { const m = byCode(vw.code); const idx = t.dataset.i !== undefined ? Number(t.dataset.i) : vw.i; openLb(shotsOf(m, vw.tab), idx, m.name); break; }
        case 'bes-open': {
          const panel = t.closest('.bes-panel'), shots = panel ? $$('.bes-shot', panel) : [t];
          const tab = panel && $(`[aria-controls="${panel.id}"]`);
          openLb(shots.map((s) => ({ l: P($('img', s).getAttribute('src')), label: s.dataset.label || '' })), Math.max(0, shots.indexOf(t)), tab ? tab.dataset.v : tx('besLightbox', '브랜드 맞춤 전속 제작'));
          break;
        }
        case 'bes-zoom': {
          const stage = t.closest('.pair-stage'), cards = stage ? $$('[data-act="bes-zoom"]', stage) : [t];
          openLb(cards.map((c) => ({ l: P(c.dataset.src || $('img', c).getAttribute('src')), label: c.dataset.cap || '' })), Math.max(0, cards.indexOf(t)), tx('pairLightbox', '제품 로고와 글씨 보존 비교'));
          break;
        }
        case 'char-open': { const idx = Math.max(0, Math.min(Number(t.dataset.i) || 0, ORIG_CHARS.length - 1)); openLb(ORIG_CHARS.map((c) => ({ l: P(c.src), video: c.video ? P(c.video) : '', label: c.en })), idx, tx('charLightbox', '오리지널 캐릭터')); break; }
        case 'hair': {
          selOf(vw.code).hair = Number(t.dataset.i); save();
          $$('.hair-opt').forEach((b) => b.setAttribute('aria-pressed', String(b === t)));
          break;
        }
        case 'lead': {
          if (shared !== null) sharedLead = code; else { state.lead = code; save(); }
          $$('.lead-opt').forEach((b) => b.setAttribute('aria-pressed', String(b === t)));
          wireInq(); break;
        }
        case 'remove': toggle(code); renderPkg(shared !== null ? { share: sharedRaw || sharedCode } : {}); break;
        case 'save-card': { const x = itemsNow().find((y) => y.code === code); const m = byCode(code); if (x) exportPng(() => drawCard(x), `SYNK-PULSE-${m.code}-${m.nameEn}`, tx('cardLabel', '컴프 카드')); break; }
        case 'save-sheet': { const items = itemsNow(); if (items.length) exportPng(() => drawSheet(items), `SYNK-PULSE-SHORTLIST-${pad2(items.length)}`, tx('sheetLabel', '한 장 시트')); break; }
        case 'share-link': {
          const items = itemsNow(), cc = L.castingCode(items);
          const base = /^https?:$/.test(location.protocol) ? location.href.split('#')[0] : (D.shareBase || location.href.split('#')[0]);
          if (cc) copy(`${base}#p-${cc}`, tx('toastShareCopied', '공유 링크를 복사했습니다.'));
          break;
        }
        case 'take-share': {
          (shared || []).forEach((x) => { if (!inPkg(x.code)) state.pkg.push(x.code); selOf(x.code).hair = x.hair; });
          state.inqMode = 'artist'; save(); syncPkg(); location.hash = '#pkg'; break;
        }
        case 'copy-inq': copy($('#inq-text').value, tx('toastInqCopied', '문의 글을 복사했습니다.'), $('#inq-text')); break;
        case 'send-form': if (!t.dataset.full) copy($('#inq-text').value, tx('toastFormCopied', '문의 글을 복사했습니다. 열린 양식의 문의 내용 칸에 붙여 넣어 주세요.'), $('#inq-text')); break;
        case 'send-mail': if (!t.dataset.full) copy($('#inq-text').value, tx('toastMailCopied', '문의 글을 복사했습니다. 열린 이메일 본문에 붙여 넣어 주세요.'), $('#inq-text')); break;
        case 'lb-prev': lbStep(-1); break;
        case 'lb-next': lbStep(1); break;
        case 'lb-close': closeLb(); break;
        case 'bes-show': {
          state.besType = typeOfKey(t.dataset.besKey); save(); syncBes();
          const el = $('#bespoke-lineup'); if (el) el.scrollIntoView({ behavior: smooth, block: 'start' });
          break;
        }
        case 'vm-open': vmOpen(P(t.dataset.src), P(t.dataset.poster), t.dataset.title); break;
        case 'vm-close': vmClose(); break;
        case 'v-play': {
          const v = vidOf(t); if (!v) break;
          if (v.dataset.userPaused) delete v.dataset.userPaused; else v.dataset.userPaused = '1';
          vidSync(v); break;
        }
        case 'v-sound': {
          const v = vidOf(t); if (!v) break;
          if (v.muted) { hushAll('film'); muteFilms(v); v.muted = false; delete v.dataset.userPaused; vidSync(v); }
          else v.muted = true;
          syncSound(); break;
        }
        default: break;
      }
    });

    document.addEventListener('keydown', (e) => {
      if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return;
      const d = $('#lightbox');
      if (d.open) {
        if (e.key === 'ArrowLeft') { e.preventDefault(); lbStep(-1); }
        else if (e.key === 'ArrowRight') { e.preventDefault(); lbStep(1); }
        return;
      }
      if (e.key === 'Escape' && $('#brief').classList.contains('open')) { openBrief(false); return; }
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
      if (document.body.dataset.view !== 'model' || vw.mode !== 'one' || (vw.tab !== 'photo' && vw.tab !== 'digital')) return;
      const tg = e.target;
      if (tg.closest && (tg.closest('input,textarea,select,[role="tablist"],.seg-bar') || tg.isContentEditable)) return;
      e.preventDefault(); vwGo(vw.i + (e.key === 'ArrowRight' ? 1 : -1));
    });
    $('#lightbox').addEventListener('click', (e) => { if (e.target === e.currentTarget) closeLb(); });
    $('#lightbox').addEventListener('close', () => resetLbVid($('#lightbox .lb-body video')));
    bindCharMotion();
    document.addEventListener('visibilitychange', () => { if (document.hidden) { stopCharMotion(); hushAll(); const lv = $('#lightbox .lb-body video'); if (lv && !lv.paused) lv.pause(); } });
    addEventListener('hashchange', route);
    addEventListener('storage', (e) => {
      if (e.key !== KEY || !e.newValue) return;
      try { Object.assign(state, JSON.parse(e.newValue)); cleanState(); syncPkg(); syncBes(); } catch { /* 무시 */ }
    });
    matchMedia('(max-width: 900px)').addEventListener?.('change', fitAll);
  }

  /* ═════════ 시작 ═════════ */
  cleanState();
  document.body.dataset.view = 'roster';
  buildRoster();
  bind();
  syncPkg();
  route();
})();
