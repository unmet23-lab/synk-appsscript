/* 「브랜딩」(유료 5, 12-04) 작업 화면의 상태와 동작. DOM이 없다. 동작 이름과 값은 preload의 officeBrandingArgs와 같다.
   「홈페이지 제작에 넘기기」(br-homepage)는 방을 옮기는 일이라 office-room.mjs가 먼저 받는다 */
import { createRoomCore, oneLine, roomRefused } from './office-feature-room-core.mjs';
import { BRANDING_FEATURE, brandingCodeSay, brandingHeadline, brandingStage, brandOptions, typedHex } from './office-branding-model.mjs';

const ABOUT = [['name', 60], ['work', 400], ['target', 400], ['strength', 400], ['toneHint', 120]];

export function createBrandingRoom({ api = null, changed = () => {}, hidden = () => false, ...timers } = {}) {
  const core = createRoomCore({ feature: BRANDING_FEATURE, api, changed, hidden, say: brandingCodeSay, ...timers,
    extra: () => ({ tab: null, settings: false }),
    onSnap: (next, before) => { if (before && before.ok !== false && next.read?.id !== before.read?.id) {
      core.st.tab = null;
      // 사업 요약을 적는 중이면 쓰던 글을 지킨다. 설정을 닫거나 저장할 때 새 시안의 칸으로 바뀐다
      if (!core.st.settings) core.st.fieldSeq += 1;
    } } });
  const okNow = core.okNow;
  /* 지금 보는 시안: 손님이 누른 탭, 없으면 확정한 시안(같은 판일 때), 없으면 첫째 */
  const tabNow = () => core.st.tab || (core.st.snap?.selected?.readId === core.st.snap?.read?.id ? core.st.snap?.selected?.optionId : null) || 'a';
  const confirmedNow = () => { const s = core.st.snap?.selected; return !!s && s.readId === core.st.snap?.read?.id && s.optionId === tabNow(); };
  /* 화면의 다듬은 값. 틀린 색이 있으면 null */
  function customOf(f, shown) {
    const palette = shown.palette.map((p, i) => (f['br-hex-' + i] === undefined ? p.hex : typedHex(f['br-hex-' + i])));
    if (palette.some(h => !h)) return null;
    const out = { palette };
    if (typeof f['br-name'] === 'string') out.name = oneLine(f['br-name'], 60);
    if (typeof f['br-slogan'] === 'string') out.slogan = oneLine(f['br-slogan'], 120);
    return out;
  }
  const changedFrom = (c, shown) => c.palette.some((h, i) => h !== shown.palette[i].hex) || (c.name !== undefined && c.name !== shown.name) || (c.slogan !== undefined && c.slogan !== shown.slogan);
  /* 지금 보는 시안에, 확정한 것이면 다듬은 값을 입힌다 */
  function shownNow() {
    const s = core.st.snap, o = brandOptions(s).find(x => x.id === tabNow());
    if (!o) return null;
    if (!confirmedNow()) return { ...o, name: s.guide?.name || s.about?.name || '', slogan: o.slogans[0] || '' };
    const g = s.guide;
    return { ...o, name: g.name || '', slogan: g.slogan || '', palette: o.palette.map((p, i) => ({ ...p, hex: typedHex(g.palette?.[i]?.hex) || p.hex })) };
  }
  return {
    get departmentId() { return core.st.departmentId; },
    open: core.open, close: core.close, reset: core.reset, dispose: core.reset, reload: () => core.load(),
    tell: core.tell,
    async handle(p) {
      const a = String(p?.act || ''), arg = String(p?.arg ?? ''), f = p?.fields && typeof p.fields === 'object' ? p.fields : {};
      if (!core.st.departmentId) return false;
      const my = core.gen(), snap = core.st.snap;
      switch (a) {
        case 'br-retry': core.tell(''); void core.load(); return true;
        case 'br-tab': if (['a', 'b'].includes(arg) && arg !== tabNow()) { core.st.tab = arg; core.st.fieldSeq += 1; core.tell(''); } return true;
        case 'br-settings': core.st.settings = !core.st.settings; core.st.fieldSeq += 1; core.tell(''); return true;
        case 'br-about-save': {
          const args = {};
          for (const [k, n] of ABOUT) if (typeof f['br-about-' + k] === 'string') {
            const v = oneLine(f['br-about-' + k], n);
            // 사업계획서에서 온 글을 손대지 않았으면 손님 글로 굳히지 않는다
            args[k] = !snap?.about?.[k] && v === oneLine(snap?.effective?.[k], n) ? '' : v;
          }
          if (!Object.keys(args).length) return true;
          const res = await core.act('about-save', args, '사업 요약을 저장했습니다. 다음 시안부터 이 내용으로 만듭니다.');
          if (okNow(res, my)) { core.st.settings = false; core.st.fieldSeq += 1; changed(); }
          return true;
        }
        case 'br-draft': await core.act('generate', { mode: 'draft' }, '시안 두 가지를 만들었습니다.'); return true;
        case 'br-again': await core.act('generate', { mode: 'ai' }, r => (r.queued ? 'AI에게 새 시안을 맡겼습니다. 끝나면 여기에 섭니다.' : r.aiFailed ? '지금은 AI를 쓸 수 없어 사업 요약으로 시안을 만들었습니다.' : '새 시안을 만들었습니다.')); return true;
        // 확정: 고른 시안과 화면에서 바꾼 값을 한 번에 저장한다
        case 'br-select': {
          const shown = shownNow(), readId = snap?.read?.id;
          if (!shown || !readId) return true;
          const c = customOf(f, shown);
          if (!c) { core.tell(brandingCodeSay('HEX')); return true; }
          const edited = changedFrom(c, shown);
          const res = await core.act('select', { readId, optionId: shown.id, ...(edited ? c : {}) }, edited ? '이 시안을 다듬은 값과 함께 확정했습니다.' : '이 시안을 확정했습니다.');
          if (okNow(res, my)) { core.st.fieldSeq += 1; changed(); }
          return true;
        }
        case 'br-customize': {
          const shown = shownNow();
          if (!shown || !confirmedNow()) return true;
          const c = customOf(f, shown);
          if (!c) { core.tell(brandingCodeSay('HEX')); return true; }
          if (!changedFrom(c, shown)) { core.tell('바뀐 값이 없습니다.'); return true; }
          const res = await core.act('customize', c, '다듬은 값을 저장했습니다.');
          if (okNow(res, my)) { core.st.fieldSeq += 1; changed(); }
          return true;
        }
        case 'br-export': await core.act('export-guide', { format: arg === 'json' ? 'json' : 'md' }, r => `「${r.name}」 파일로 저장했습니다.`); return true;
        default: return false;
      }
    },
    scene(task, { deptName = '' } = {}) {
      const s = core.st.snap, stage = brandingStage(s, task), base = core.base(BRANDING_FEATURE, deptName);
      core.poll(stage === 'running');
      const confirmed = stage === 'list' && confirmedNow();
      const say = brandingHeadline(s, stage, { confirmed });
      if (stage === 'loading' || stage === 'error') return { ...base, stage, say, retry: stage === 'error' && !roomRefused(s?.code) };
      const settingsOpen = core.st.settings || stage === 'about' || stage === 'broken';
      const out = { ...base, stage, say, settingsOpen, running: stage === 'running', canAgain: stage === 'list', confirmed, hasGuide: !!s.guide };
      if (settingsOpen) {
        const e = s.effective || {}, mine = s.about || {};
        out.settings = { first: stage === 'about' || stage === 'broken', fromPlan: !!s.plan?.ready, about: Object.fromEntries(ABOUT.map(([k]) => [k, mine[k] || e[k] || ''])) };
      } else if (stage === 'list') {
        out.tab = tabNow();
        out.tabs = brandOptions(s).map(o => ({ id: o.id, label: `시안 ${o.id.toUpperCase()} ${o.label}` }));
        out.option = shownNow();
      }
      return out;
    },
    busy: () => core.st.busy,
  };
}
