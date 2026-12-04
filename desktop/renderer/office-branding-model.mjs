/* 「브랜딩」(유료 5, 12-04) 작업 화면의 줄 자료. DOM이 없다.
   본체(desktop/src/office-feature-branding.cjs snapshot)의 판을 화면이 쓸 꼴로 옮긴다. 시험: desktop/tests/office-next3-rooms.test.mjs */
import { roomCodeSay, roomRefused, roomUnsynced } from './office-feature-room-core.mjs';

export const BRANDING_FEATURE = 'branding';
export const BRANDING_NAME = '브랜딩';
export const attachesBranding = d => /디자인|브랜드|브랜딩|마케팅|기획/i.test(d?.name || '');
export const BRAND_ROLES = Object.freeze({ background: '바탕색', text: '글자색', accent: '강조색', support: '보조색' });
export const brandHex = v => (/^#[0-9A-Fa-f]{6}$/.test(String(v || '').trim()) ? String(v).trim().toUpperCase() : null);
/* 손님이 샵 없이 적은 색 값도 받는다 */
export const typedHex = v => { const s = String(v || '').trim(); return brandHex(s.startsWith('#') ? s : '#' + s); };

export const brandingCodeSay = roomCodeSay({
  ABOUT_EMPTY: '우리 사업 요약을 먼저 적어 주세요. 사업계획서를 넣으면 저절로 채워집니다.',
  BUSY: '이미 시안을 만들고 있습니다. 끝나면 여기에 섭니다.',
  HEX: '색 값은 #과 여섯 글자로 적어 주세요. 예: #1A2B3C',
  NOT_SELECTED: '시안을 먼저 확정해 주세요.',
  NOT_FOUND: '그 시안을 찾지 못했습니다. 화면을 다시 읽었습니다.',
});

const str = v => (typeof v === 'string' ? v : '');
const list = v => (Array.isArray(v) ? v.map(str).filter(Boolean) : []);
export function brandOption(o) {
  return { id: o.id === 'b' ? 'b' : 'a', label: str(o.label), concept: str(o.concept), toneWords: list(o.toneWords), slogans: list(o.slogans), doList: list(o.doList), dontList: list(o.dontList),
    fonts: { display: str(o.fonts?.display), body: str(o.fonts?.body) }, ai: o.source === 'ai',
    palette: (Array.isArray(o.palette) ? o.palette : []).map(p => ({ role: BRAND_ROLES[p?.role] || '색', name: str(p?.name), hex: brandHex(p?.hex) || '#000000' })) };
}
export function brandOptions(snap) { return (Array.isArray(snap?.read?.options) ? snap.read.options : []).filter(o => o && typeof o === 'object').map(brandOption); }

/* loading · error · broken · about(사업 요약 없음) · running · ready(시안 없음) · list */
export function brandingStage(snap, task = null) {
  if (!snap) return 'loading';
  if (snap.ok === false) return 'error';
  if (snap.broken) return 'broken';
  if (snap.running || (task && ['queued', 'running'].includes(task.status))) return 'running';
  if (brandOptions(snap).length === 2) return 'list';
  return snap.briefReady ? 'ready' : 'about';
}
/* 큰 결론 문장. confirmed: 지금 보는 시안이 확정한 시안인가 */
export function brandingHeadline(snap, stage, { confirmed = false } = {}) {
  switch (stage) {
    case 'loading': return ['브랜딩을 여는 중입니다.', ''];
    case 'error': return roomUnsynced(snap) ? ['최신 화면을 다시 읽지 못했습니다.', '저장한 내용은 반영됐습니다. 다시 불러와 이어서 진행해 주세요.'] : ['브랜딩을 읽지 못했습니다.', roomRefused(snap?.code) ? brandingCodeSay(snap.code) : '잠시 뒤 다시 불러와 주세요.'];
    case 'broken': return ['저장해 둔 브랜딩 설정을 읽지 못했습니다.', '사업 요약을 다시 저장하면 새로 시작합니다.'];
    case 'about': return ['우리 사업을 알려 주시면 브랜드 시안 두 가지를 보여 드립니다.', '사업계획서가 있으면 이 칸은 저절로 채워집니다.'];
    case 'running': return ['브랜드 시안 두 가지를 그리고 있습니다.', '끝나면 여기에 나란히 섭니다.'];
    case 'ready': return ['사업 요약을 읽었습니다. 시안 두 가지를 만들 수 있습니다.', '차분한 시안과 선명한 시안을 견주어 고르시면 됩니다.'];
    default: {
      if (confirmed) return ['이 시안을 우리 브랜드로 확정했습니다.', '색과 문구는 언제든 다듬을 수 있고, 홈페이지가 이 값을 이어받습니다.'];
      return ['브랜드 시안 두 가지를 준비했습니다.', snap?.guide ? '지금은 앞서 확정한 시안을 쓰고 있습니다.' : '마음에 드는 쪽을 골라 확정해 주세요.'];
    }
  }
}
export function brandingTaskLine(task) {
  if (task && ['queued', 'running'].includes(task.status)) return { line: '브랜드 시안을 그리고 있습니다', when: '' };
  if (task?.status === 'done' && task.summary) return { line: String(task.summary).slice(0, 60), when: '' };
  return { line: '색과 글꼴, 슬로건 시안을 골라 정합니다', when: '' };
}
