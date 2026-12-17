'use strict';
/*
 * 솔리오 디자인실 브랜드 키트(설계 2.2 (2), 2026-12-08). 설치판 회원 누구나 쓴다.
 * - 사무실 「브랜딩 시안」의 3시안 꼴(A · B · C)과 WCAG 2.1 대비 계산(contrastRaw · contrastFor · takePalette)을 그대로 쓴다.
 * - 저장: SolioDesign/<subjectHash>/brand/ (list.json, kits/<id>.json 최근 10묶음). 사무실 부서 저장소와 따로다.
 * - 입력 초깃값은 사업계획서 정본에서 채우고, 사무실 부서에 확정한 키트는 읽기 전용으로 한 번 가져온다(importOfficeBrand).
 */
const fs = require('./write-guard.cjs').fsp;
const path = require('node:path');
const {randomUUID} = require('node:crypto');
const C = require('./solio-design-common.cjs');
const B = require('./office-feature-branding.cjs');

const MAX_KITS = 10;
const HEX = /^#[0-9a-f]{6}$/i;
const ID = /^[a-z0-9][a-z0-9-]{7,63}$/;
const fail = code => Object.assign(new Error(code), {code});
const emptyAbout = () => Object.fromEntries(B.ABOUT_KEYS.map(k => [k, '']));
const aboutMax = k => (k === 'brandName' ? B.LIMIT.brandName : B.LIMIT.about);

/* GD6: 원문에서 개인정보를 먼저 가린 뒤 길이 상한을 적용한다 */
const scrubField = (val, max) => (typeof val === 'string' ? C.clean(C.scrub(val), max) : '');
const scrubStr = v => (typeof v === 'string' ? C.scrub(v) : v);
const joinText = list => (Array.isArray(list) ? list : [list]).filter(x => typeof x === 'string' && x.trim()).join(', ');
const rawFromCanon = (a, b = {}) => ({
  brandName: a.brandName || b.brandName || b.title?.[0] || '',
  work: a.work || joinText([...(b.industry || []), ...(b.products || [])]),
  target: a.target || joinText(b.targetCustomers || []),
  audienceMood: a.audienceMood || b.brandMood || '',
  avoidColors: a.avoidColors || b.avoidColors || '',
});
/* 정본 브리프로 빈 칸을 채운 브랜드 자료 */
function aboutFromCanon(about, brief) {
  const a = Object.fromEntries(B.ABOUT_KEYS.map(k => [k, scrubField(C.plainObject(about) ? about[k] : '', aboutMax(k))]));
  return scrubAbout(rawFromCanon(a, brief || {}));
}
/* 확정 키트를 다시 검증하고 대비를 새로 계산한다(파일에 적힌 대비는 믿지 않는다) */
function reviveKit(raw) {
  if (!C.plainObject(raw) || raw.v !== 1 || !B.validOption(raw)) return null;
  return {...raw, contrast: B.contrastFor(raw.palette)};
}
function applyCustom(option, custom) {
  const out = structuredClone(option);
  if (!C.plainObject(custom)) return out;
  for (const k of ['tagline', 'voice']) if (typeof custom[k] === 'string' && custom[k].trim()) {
    const cleaned = scrubField(custom[k], B.LIMIT[k]);
    out[k] = B.validOption({...out, [k]: cleaned}) ? cleaned : out[k];
  }
  if (C.plainObject(custom.palette)) {
    const next = {...out.palette};
    for (const c of B.COLORS) if (HEX.test(custom.palette[c] ?? '')) next[c] = custom.palette[c].toUpperCase();
    // GE4: 본문 대비가 AA에 못 미치면 글자색을 안전한 색으로 고치고 보정 목록(corrected)도 함께 갱신한다
    const {palette, corrected} = B.takePalette(next, option.code);
    out.palette = palette;
    out.corrected = corrected;
  }
  out.contrast = B.contrastFor(out.palette);
  return out;
}
const MISSING = Symbol('missing');
/* GC1 · GD6: 전화번호 · 사설 경로 · 이메일 같은 개인 식별자를 원문에서 먼저 가린 뒤 상한으로 자른다 */
const scrubAbout = about => Object.fromEntries(B.ABOUT_KEYS.map(k => [k, scrubField(about?.[k], aboutMax(k))]));
/* GC2 · GE1 · GD6: 회원이 직접 지정한 칸은 덮고, 생략한 칸은 기존 저장된 override를 보존한다 */
const overridesOf = (about, saved = null) => Object.fromEntries(B.ABOUT_KEYS.map(k => [
  k, scrubField(Object.hasOwn(about || {}, k) ? about[k] : saved?.[k], aboutMax(k)),
]));
/* GD4: 모델 응답 시안의 모든 중첩 문구에 개인정보 가림 적용(자르기 전 원문 가림) */
const scrubRawOption = o => (C.plainObject(o) ? {
  ...o,
  name: scrubStr(o.name), summary: scrubStr(o.summary), tagline: scrubStr(o.tagline), voice: scrubStr(o.voice),
  keywords: Array.isArray(o.keywords) ? o.keywords.map(scrubStr) : o.keywords,
  typography: C.plainObject(o.typography) ? {
    heading: scrubStr(o.typography.heading), body: scrubStr(o.typography.body), numeral: scrubStr(o.typography.numeral), note: scrubStr(o.typography.note),
  } : o.typography,
  doList: Array.isArray(o.doList) ? o.doList.map(scrubStr) : o.doList,
  dontList: Array.isArray(o.dontList) ? o.dontList.map(scrubStr) : o.dontList,
  heroCopy: C.plainObject(o.heroCopy) ? {
    headline: scrubStr(o.heroCopy.headline), subline: scrubStr(o.heroCopy.subline), cta: scrubStr(o.heroCopy.cta),
  } : o.heroCopy,
} : o);
/* GD5: 가져올 키트 필드를 명시하고 중첩 객체 · 배열 문구까지 모두 개인정보 가림 */
function scrubOption(o) {
  if (!C.plainObject(o)) return null;
  const palette = C.plainObject(o.palette)
    ? Object.fromEntries(B.COLORS.map(k => [k, typeof o.palette[k] === 'string' && HEX.test(o.palette[k]) ? o.palette[k].toUpperCase() : '']))
    : null;
  const validPal = !!palette && B.COLORS.every(k => HEX.test(palette[k]));
  return {
    id: typeof o.id === 'string' ? o.id : '',
    code: o.code,
    name: scrubField(o.name, 60),
    summary: scrubField(o.summary, 300),
    tagline: scrubField(o.tagline, B.LIMIT.tagline),
    voice: scrubField(o.voice, B.LIMIT.voice),
    keywords: (Array.isArray(o.keywords) ? o.keywords : []).map(x => scrubField(x, 30)).filter(Boolean),
    palette,
    ...(Array.isArray(o.corrected) ? {corrected: o.corrected.filter(k => B.COLORS.includes(k))} : {}),
    ...(validPal ? {contrast: B.contrastFor(palette)} : {}),
    typography: C.plainObject(o.typography) ? {
      heading: scrubField(o.typography.heading, 40),
      body: scrubField(o.typography.body, 40),
      numeral: scrubField(o.typography.numeral, 40),
      note: scrubField(o.typography.note, 200),
    } : null,
    doList: (Array.isArray(o.doList) ? o.doList : []).map(x => scrubField(x, 160)).filter(Boolean),
    dontList: (Array.isArray(o.dontList) ? o.dontList : []).map(x => scrubField(x, 160)).filter(Boolean),
    heroCopy: C.plainObject(o.heroCopy) ? {
      headline: scrubField(o.heroCopy.headline, 160),
      subline: scrubField(o.heroCopy.subline, 160),
      cta: scrubField(o.heroCopy.cta, 160),
    } : null,
  };
}

function createDesignBrand({root, llm, userData, now = Date.now} = {}) {
  if (!root) throw new TypeError('root required');
  const dirOf = who => path.join(C.memberRoot(root, who.subjectHash), 'brand');
  const lockOf = who => path.join(dirOf(who), '.brand.lock');
  /* GC3 · GE3 · GE4: ENOENT일 때만 빈 목록(단 kits/*.json이 이미 남아 있으면 CORRUPT). activeKit이 손상/상위 버전이어도 CORRUPT */
  async function readList(who) {
    const file = path.join(dirOf(who), 'list.json');
    let v;
    try { v = await C.readJsonSafe(file, MISSING, {strict: true, checkParentsUpTo: root}); }
    catch (err) {
      if (err?.code === 'SYMLINK_FORBIDDEN') throw err;
      throw fail('CORRUPT');
    }
    if (v === MISSING) {
      let existingKits = [];
      try {
        await C.assertNotSymlink(kitsDir(who), {checkParentsUpTo: root});
        existingKits = await fs.readdir(kitsDir(who));
      } catch (err) {
        if (err?.code === 'SYMLINK_FORBIDDEN') throw err;
        if (err?.code !== 'ENOENT') throw fail('CORRUPT');
      }
      if (existingKits.some(n => n.endsWith('.json'))) throw fail('CORRUPT');
      return {v: 1, about: emptyAbout(), runs: [], activeKit: null};
    }
    if (!C.plainObject(v) || v.v !== 1 || !Array.isArray(v.runs) || !v.runs.every(x => typeof x === 'string' && ID.test(x))) throw fail('CORRUPT');
    if (v.about !== undefined && !C.plainObject(v.about)) throw fail('CORRUPT');
    let activeKit = null;
    if (v.activeKit !== undefined && v.activeKit !== null) {
      if (!C.plainObject(v.activeKit)) throw fail('CORRUPT');
      activeKit = reviveKit(v.activeKit);
      if (!activeKit) throw fail('CORRUPT');
    }
    return {v: 1, about: C.plainObject(v.about) ? {...emptyAbout(), ...Object.fromEntries(B.ABOUT_KEYS.map(k => [k, C.clean(v.about[k], aboutMax(k))]))} : emptyAbout(),
      runs: v.runs.slice(0, MAX_KITS), activeKit};
  }
  const readRun = async (who, id) => (ID.test(id) ? C.readJsonSafe(path.join(dirOf(who), 'kits', id + '.json'), null, {strict: false, checkParentsUpTo: root}) : null);
  async function write(who, list, checkpoint) {
    if (!checkpoint()) throw fail('AUTH_CHANGED');
    C.assertNoSecret(list);
    await C.writeJson(path.join(dirOf(who), 'list.json'), list, root, {checkpoint});
  }
  const viewOption = o => o ? {...o, slogan: o.tagline, fonts: o.typography, contrast: B.contrastFor(o.palette)} : null;
  // GC4: 회원마다 브랜드 생성 진행 중 표시(AI 부르기 전에 차지하고 끝나면 푼다)
  const runningMembers = new Set();
  const kitsDir = who => path.join(dirOf(who), 'kits');
  /* GC20: 안전 경계를 확인한 뒤 kits/<id>.json 하나를 지운다 */
  async function removeKitFile(who, id) {
    if (!ID.test(id)) return;
    const file = path.join(kitsDir(who), id + '.json');
    try {
      await C.assertNotSymlink(file, {checkParentsUpTo: root});
      const st = await fs.lstat(file);
      if (!st.isFile()) return;
      await fs.unlink(file);
    } catch { /* 없거나 경계 밖이면 건드리지 않는다 */ }
  }
  /* GC20 · GE5: 목록에 없는 kits/ 고아 파일 정리(매 삭제 직전 isCurrent 확인) */
  async function sweepOrphans(who, keep, isCurrent = () => true) {
    if (!isCurrent()) return false;
    let names = [];
    try {
      await C.assertNotSymlink(kitsDir(who), {checkParentsUpTo: root});
      names = await fs.readdir(kitsDir(who));
    } catch { return isCurrent(); }
    const keepSet = new Set(keep);
    for (const n of names) {
      if (!isCurrent()) return false;
      if (!n.endsWith('.json')) continue;
      const id = n.slice(0, -5);
      if (ID.test(id) && !keepSet.has(id)) {
        if (!isCurrent()) return false;
        await removeKitFile(who, id);
      }
    }
    return isCurrent();
  }
  /* GC3: 사무실 부서에 실제로 확정한 키트(importOffice와 같은 조회). 없으면 null */
  async function findOfficeKit(who, isCurrent = () => true) {
    if (!userData) return null;
    const {createFeatureStore} = require('./office-features.cjs');
    const store = createFeatureStore(userData);
    let depts = [];
    try { depts = (await fs.readdir(path.join(userData, 'Office', who.id, 'features', 'branding'))).filter(d => /^[A-Za-z0-9_-]{4,32}$/.test(d)).slice(0, 40).map(id => ({id})); }
    catch { depts = []; }
    if (!depts.length) return null;
    try { return await B.latestBrandKit({store, member: who.id, dept: depts[0], departments: async () => depts, current: isCurrent}) || null; } catch { return null; }
  }
  async function hasOfficeBrandKit(who) { return !!(await findOfficeKit(who)); }
  async function snapshot(who, {canonBrief = null} = {}) {
    const list = await readList(who);
    const latest = list.runs[0] ? await readRun(who, list.runs[0]) : null;
    const run = latest && Array.isArray(latest.options) ? {id: latest.id, readId: latest.id, at: latest.at, about: latest.about, options: latest.options.map(viewOption)} : null;
    const kit = viewOption(list.activeKit);
    return {about: list.about, suggested: aboutFromCanon(list.about, canonBrief), run, latestRun: run, activeKit: kit, kit, hasOfficeBrand: await hasOfficeBrandKit(who), running: runningMembers.has(who.subjectHash), lastError: null};
  }
  async function generate(who, {about = {}, canonBrief = null, isCurrent = () => true, preferred = 'auto'} = {}) {
    if (!C.plainObject(about)) return {ok: false, code: 'VALUE'};
    for (const k of Object.keys(about)) if (!B.ABOUT_KEYS.includes(k) || typeof about[k] !== 'string' || about[k].length > aboutMax(k) * 2) return {ok: false, code: 'VALUE'};
    if (Object.values(about).some(C.hasSecret)) return {ok: false, code: 'SECRET_DETECTED'};
    // GC4: 같은 회원의 동시 생성은 거절한다
    const key = who.subjectHash;
    if (runningMembers.has(key)) return {ok: false, code: 'BUSY'};
    runningMembers.add(key);
    try {
      // GC3 · GE1 · GD6: 목록 손상을 먼저 확인하고, 저장 override와 정본 원문을 비밀검사 뒤 가림 → 길이제한 순으로 정리
      const savedList = await readList(who);
      const mergedInput = overridesOf(about, savedList.about);
      const raw = rawFromCanon(mergedInput, canonBrief || {});
      if (Object.values(savedList.about).some(C.hasSecret) || Object.values(raw).some(C.hasSecret)
        || (Array.isArray(canonBrief?.differentiators) && canonBrief.differentiators.some(d => C.hasSecret(String(d ?? ''))))) return {ok: false, code: 'SECRET_DETECTED'};
      const full = scrubAbout(raw);
      if (!full.work && !full.target) return {ok: false, code: 'ABOUT_EMPTY'};
      const plan = {differentiators: Array.isArray(canonBrief?.differentiators) ? canonBrief.differentiators.map(d => C.scrub(String(d ?? ''))).filter(Boolean) : []};
      const res = await llm.runJson({prompt: B.brandingPrompt(full, plan), schema: B.SCHEMA, isCurrent, preferred, maxTokens: 8192});
      if (!res?.ok) return {ok: false, code: res?.code || 'AI'};
      let options;
      try {
        C.assertNoSecret(res.value);
        const scrubbedVal = C.plainObject(res.value) && Array.isArray(res.value.options)
          ? {options: res.value.options.map(scrubRawOption)} : res.value;
        options = B.takeOptions(scrubbedVal);
        if (!options.every(B.validOption)) throw fail('AI');
      } catch { return {ok: false, code: 'AI'}; }
      if (!isCurrent()) return {ok: false, code: 'AUTH_CHANGED'};
      return await C.withFileLock(lockOf(who), async () => {
        const list = await readList(who);
        const listFile = path.join(dirOf(who), 'list.json');
        let hasAnchor = true;
        try { await fs.lstat(listFile); } catch (e) { if (e?.code === 'ENOENT') hasAnchor = false; else throw e; }
        // Fable r4 설계검토 P1 · GD2: 첫 저장에서 list.json 기준점을 커밋하되 renameSync 직전까지 세션을 확인한다
        if (!hasAnchor) {
          try { await write(who, list, isCurrent); }
          catch (e) { if (e?.code === 'AUTH_CHANGED') return {ok: false, code: 'AUTH_CHANGED'}; throw e; }
        }
        const id = `kit-${Date.now().toString(36)}-${randomUUID().slice(0, 8)}`;
        // 생성 이력에는 그때 쓴 full을 남긴다
        const run = {v: 1, id, at: now(), about: full, options, provider: res.provider || null};
        if (!isCurrent()) return {ok: false, code: 'AUTH_CHANGED'};
        C.assertNoSecret(run);
        try { await C.writeJson(path.join(kitsDir(who), id + '.json'), run, root, {checkpoint: isCurrent}); }
        catch (e) { if (e?.code === 'AUTH_CHANGED') return {ok: false, code: 'AUTH_CHANGED'}; throw e; }
        const dropped = [id, ...list.runs].slice(MAX_KITS);
        list.runs = [id, ...list.runs].slice(0, MAX_KITS);
        // GC2 · GE1: 명시적으로 넘긴 칸만 갱신하고 생략된 기존 override는 유지한다
        list.about = overridesOf(about, list.about);
        try {
          await write(who, list, isCurrent);
        } catch (e) {
          // GC20: 목록 저장이 실패하거나 세션이 바뀌면 이번에 만든 키트 파일을 거둔다
          await removeKitFile(who, id);
          if (e?.code === 'AUTH_CHANGED') return {ok: false, code: 'AUTH_CHANGED'};
          throw e;
        }
        // GE5: 삭제 · 고아 정리 전과 매 삭제 직전 세션 유지 여부를 다시 확인한다
        if (!isCurrent()) return {ok: false, code: 'AUTH_CHANGED'};
        for (const old of dropped) {
          if (!isCurrent()) return {ok: false, code: 'AUTH_CHANGED'};
          await removeKitFile(who, old);
        }
        if (!isCurrent()) return {ok: false, code: 'AUTH_CHANGED'};
        if (!(await sweepOrphans(who, list.runs, isCurrent))) return {ok: false, code: 'AUTH_CHANGED'};
        return {ok: true, run: {id, readId: id, at: run.at, about: full, options: options.map(viewOption)}};
      }, {rootBoundary: root});
    } finally {
      runningMembers.delete(key);
    }
  }
  async function confirm(who, {readId, optionId, custom = null, isCurrent = () => true} = {}) {
    if (!ID.test(readId) || !/^[a-f0-9]{12}$/.test(optionId ?? '')) return {ok: false, code: 'VALUE'};
    if (custom !== null && !C.plainObject(custom)) return {ok: false, code: 'VALUE'};
    if (custom?.brandName !== undefined && typeof custom.brandName !== 'string') return {ok: false, code: 'VALUE'};
    // E1: JSON.stringify 이스케이프로 줄바꿈 뒤 비밀키 경계가 깨지지 않게 원문 재귀 검사(assertNoSecret)를 쓴다
    if (custom) {
      try { C.assertNoSecret(custom); }
      catch (e) { if (e?.code === 'SECRET_DETECTED') return {ok: false, code: 'SECRET_DETECTED'}; throw e; }
    }
    return C.withFileLock(lockOf(who), async () => {
      // r6 GE3 · r7 GE2 · GE3: 목록에 있는 시안뿐 아니라 현재 활성 키트(사무실 가져오기 · 이력 밖 활성 키트)도 수정할 수 있게 하고, 같은 활성 키트를 다시 다듬을 때는 이전 수정본을 이어받는다
      const list = await readList(who);
      const isActiveSame = list.activeKit && list.activeKit.readId === readId && list.activeKit.id === optionId;
      let option = null, fallbackBrandName = '';
      if (list.runs.includes(readId)) {
        const run = await readRun(who, readId);
        option = isActiveSame ? list.activeKit : run?.options?.find(o => o?.id === optionId) || null;
        fallbackBrandName = isActiveSame ? (list.activeKit.brandName ?? run?.about?.brandName ?? '') : (run?.about?.brandName ?? '');
      } else if (isActiveSame) {
        option = list.activeKit;
        fallbackBrandName = list.activeKit.brandName ?? '';
      }
      if (!option) return {ok: false, code: 'NOT_FOUND'};
      const shaped = applyCustom(option, custom);
      // GC4 · Carbon-D3: custom.brandName이 공백이면 기존 브랜드명으로 폴백하고 개인 식별자를 가린다
      const rawBrandName = typeof custom?.brandName === 'string' && custom.brandName.trim() ? custom.brandName : fallbackBrandName;
      const brandName = scrubField(rawBrandName, B.LIMIT.brandName);
      const kit = {...shaped, v: 1, readId, brandName, confirmedAt: now(), updatedAt: now(), source: isActiveSame && list.activeKit.source === 'office' ? 'office' : 'design'};
      if (!B.validOption(kit)) return {ok: false, code: 'VALUE'};
      list.activeKit = kit;
      await write(who, list, isCurrent);
      return {ok: true, kit: viewOption(reviveKit(kit)), notice: '확정한 브랜드 키트가 디자인 스튜디오와 외부 도구 연결에 자동으로 반영됩니다.'};
    }, {rootBoundary: root});
  }
  /* 사무실 부서에 확정한 키트를 한 번 읽어 온다(사무실 쪽 파일은 건드리지 않는다) */
  async function importOffice(who, {isCurrent = () => true} = {}) {
    if (!userData) return {ok: false, code: 'NOT_AVAILABLE'};
    const kit = await findOfficeKit(who, isCurrent);
    if (!kit) return {ok: false, code: 'NO_OFFICE_KIT'};
    return C.withFileLock(lockOf(who), async () => {
      const list = await readList(who);
      // GE2 · GD5: 비밀값을 먼저 검사하고 가져올 필드를 명시해 중첩 객체 · 배열 문구까지 모두 개인 식별자 가림을 적용한다
      C.assertNoSecret(kit);
      const base = scrubOption(kit);
      if (!base) return {ok: false, code: 'VALUE'};
      // r7 GE6 · r8 GA8: 사무실 키트도 WCAG 대비 자동 보정을 거치고 보정 후 contrast와 기존 corrected 목록을 함께 저장한다
      const taken = B.takePalette(base.palette, base.code);
      const copy = {
        ...base,
        palette: taken.palette,
        corrected: [...new Set([...(Array.isArray(base.corrected) ? base.corrected : []), ...taken.corrected])],
        contrast: B.contrastFor(taken.palette),
        v: 1,
        readId: `kit-office-${String(kit.readId).slice(0, 15).toLowerCase().replace(/[^a-z0-9]/g, '')}`.slice(0, 40),
        brandName: scrubField(kit.brandName, B.LIMIT.brandName),
        confirmedAt: now(),
        updatedAt: now(),
        source: 'office',
      };
      if (!B.validOption(copy)) return {ok: false, code: 'VALUE'};
      list.activeKit = copy;
      await write(who, list, isCurrent);
      return {ok: true, kit: viewOption(reviveKit(copy))};
    }, {rootBoundary: root});
  }
  /* 디자인 시안 · MCP가 글꼴을 바로 쓰도록 fonts를 늘 싣는다(GC15 협조) */
  async function activeKit(who) {
    const kit = (await readList(who)).activeKit;
    return kit ? {...kit, fonts: kit.typography || kit.fonts || null} : null;
  }
  return {snapshot, generate, confirm, importOffice, activeKit};
}

module.exports = {createDesignBrand, aboutFromCanon, applyCustom, reviveKit, scrubAbout, overridesOf, MAX_KITS};
