/* 「홈페이지 제작」(유료 4, 12-04) 작업 화면의 상태와 동작. DOM이 없다. 동작 이름과 값은 preload의 officeHomepageArgs와 같다 */
import { createRoomCore, oneLine, roomRefused } from './office-feature-room-core.mjs';
import { HOMEPAGE_FEATURE, HOMEPAGE_WIDTHS, contactLinkOf, homepageBrand, homepageCodeSay, homepageHeadline, homepageMissing, homepageStage, previewHtml } from './office-homepage-model.mjs';

const FACTS = [['brandName', 60], ['tagline', 120], ['summary', 600], ['hours', 200], ['address', 200], ['contactLabel', 40]];
const COPY = [['headline', 120], ['intro', 600], ['action', 40]];

export function createHomepageRoom({ api = null, changed = () => {}, hidden = () => false, ...timers } = {}) {
  const core = createRoomCore({ feature: HOMEPAGE_FEATURE, api, changed, hidden, say: homepageCodeSay, ...timers, extra: () => ({ tabWant: null, width: 'pc', settings: false }) });
  const okNow = core.okNow;
  const tabNow = () => core.st.tabWant || core.st.snap?.selected || 'a';
  const optionNow = () => (Array.isArray(core.st.snap?.read?.options) ? core.st.snap.read.options.find(o => o?.id === tabNow()) : null) || null;
  /* 화면에 보인 문구: 다듬은 문구가 없으면 사실에서 온 글 */
  function copyOf(o) {
    const e = core.st.snap?.effective || {};
    return { headline: o.copy?.headline || e.tagline || '', intro: o.copy?.intro || e.summary || '', action: o.copy?.action || e.contactLabel || '' };
  }
  return {
    get departmentId() { return core.st.departmentId; },
    open: core.open, close: core.close, reset: core.reset, dispose: core.reset, reload: () => core.load(),
    async handle(p) {
      const a = String(p?.act || ''), arg = String(p?.arg ?? ''), f = p?.fields && typeof p.fields === 'object' ? p.fields : {};
      if (!core.st.departmentId) return false;
      const my = core.gen(), snap = core.st.snap, readId = snap?.read?.id;
      switch (a) {
        case 'hp-retry': core.tell(''); void core.load(); return true;
        // 초안은 누르면 먼저 보이고, 저장에 실패하면 앞 초안으로 돌아간다
        case 'hp-tab': {
          if (!['a', 'b'].includes(arg) || arg === tabNow() || !readId || core.st.busy) return true;
          core.st.tabWant = arg; core.st.fieldSeq += 1; changed();
          const res = await core.act('select', { readId, optionId: arg });
          if (my === core.gen()) { core.st.tabWant = null; if (!okNow(res, my)) core.st.fieldSeq += 1; changed(); }
          return true;
        }
        case 'hp-width': if (HOMEPAGE_WIDTHS.some(([k]) => k === arg)) { core.st.width = arg; changed(); } return true;
        case 'hp-settings': core.st.settings = !core.st.settings; core.st.fieldSeq += 1; core.tell(''); return true;
        case 'hp-generate': {
          const res = await core.act('generate', {}, snap?.read ? '짜임을 바꿔 초안을 다시 만들었습니다. 다듬은 문구는 그대로 두었습니다.' : '초안 두 가지를 만들었습니다.');
          if (okNow(res, my)) { core.st.fieldSeq += 1; changed(); }
          return true;
        }
        case 'hp-facts-save': {
          const args = {};
          for (const [k, n] of FACTS) if (typeof f['hp-' + k] === 'string') {
            const v = oneLine(f['hp-' + k], n);
            // 브랜드와 사업계획서에서 온 글을 손대지 않았으면 손님 글로 굳히지 않는다
            args[k] = !snap?.facts?.[k] && v === oneLine(snap?.effective?.[k], n) ? '' : v;
          }
          if (typeof f['hp-contactLink'] === 'string') args.contactLink = contactLinkOf(oneLine(f['hp-contactLink'], 400));
          if (typeof f['hp-offerItems'] === 'string') {
            const items = f['hp-offerItems'].split(/\r?\n/).map(x => oneLine(x, 120)).filter(Boolean);
            if (items.length > 6) { core.tell('메뉴와 상품은 여섯 줄까지 적을 수 있습니다.'); return true; }
            const same = !snap?.facts?.offerItems?.length && JSON.stringify(items) === JSON.stringify(snap?.effective?.offerItems || []);
            args.offerItems = same ? [] : items;
          }
          if (typeof f['hp-useBrand'] === 'string') args.useBrandGuide = f['hp-useBrand'] === 'on';
          if (!Object.keys(args).length) return true;
          const res = await core.act('facts-save', args, '가게와 사업 정보를 저장했습니다. 초안에 바로 들어갔습니다.');
          if (okNow(res, my)) { core.st.settings = false; core.st.fieldSeq += 1; changed(); }
          return true;
        }
        case 'hp-refine': {
          const o = optionNow();
          if (!o || !readId) return true;
          const shown = copyOf(o), args = { readId, optionId: o.id };
          for (const [k, n] of COPY) if (typeof f['hp-copy-' + k] === 'string') {
            const v = oneLine(f['hp-copy-' + k], n);
            if (v !== shown[k]) args[k] = v;
          }
          if (Object.keys(args).length === 2) { core.tell('바뀐 문구가 없습니다.'); return true; }
          const res = await core.act('refine', args, '미리보기에 적용했습니다.');
          if (okNow(res, my)) { core.st.fieldSeq += 1; changed(); }
          return true;
        }
        case 'hp-export':
          await core.act('export-html', {}, r => (r.missingFields?.length ? `「${r.name}」 파일로 저장했습니다. 빈자리 ${r.missingFields.length}곳을 채운 뒤 올려 주세요.` : `「${r.name}」 파일로 저장했습니다.`));
          return true;
        default: return false;
      }
    },
    scene(task, { deptName = '' } = {}) {
      const s = core.st.snap, stage = homepageStage(s), base = core.base(HOMEPAGE_FEATURE, deptName), say = homepageHeadline(s, stage, stage === 'list' ? optionNow() : null);
      if (stage === 'loading' || stage === 'error') return { ...base, stage, say, retry: stage === 'error' && !roomRefused(s?.code) };
      const settingsOpen = core.st.settings || stage === 'broken';
      const out = { ...base, stage, say, settingsOpen, brand: homepageBrand(s), canAgain: stage === 'list' };
      if (settingsOpen) {
        const e = s.effective || {};
        out.settings = { first: stage === 'broken', useBrandGuide: s.useBrandGuide !== false, facts: { ...Object.fromEntries(FACTS.map(([k]) => [k, e[k] || ''])), contactLink: e.contactLink || '', offerItems: (e.offerItems || []).join('\n') } };
        return out;
      }
      if (stage !== 'list') return out;
      const o = optionNow();
      out.tab = tabNow();
      out.tabs = s.read.options.map(x => ({ id: x.id, label: `초안 ${String(x.id).toUpperCase()} ${x.label}` }));
      out.width = core.st.width;
      out.copy = copyOf(o);
      out.missing = homepageMissing(s, o).map(m => String(m.label || ''));
      out.preview = { html: previewHtml(o.html), title: `${o.label} 미리보기` };
      return out;
    },
    busy: () => core.st.busy,
  };
}
