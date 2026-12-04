/* 「홈페이지 제작」(유료 4, 12-04) 작업 화면의 줄 자료. DOM이 없다.
   본체(desktop/src/office-feature-homepage.cjs snapshot)의 판을 화면이 쓸 꼴로 옮긴다. 시험: desktop/tests/office-next3-rooms.test.mjs */
import { roomCodeSay, roomRefused, roomUnsynced } from './office-feature-room-core.mjs';

export const HOMEPAGE_FEATURE = 'homepage';
export const HOMEPAGE_NAME = '홈페이지 제작';
export const attachesHomepage = d => /개발|웹|홈페이지|디자인|마케팅/i.test(d?.name || '');
export const HOMEPAGE_WIDTHS = Object.freeze([['pc', 'PC', 1280], ['mobile', '휴대폰', 390]]);

export const homepageCodeSay = roomCodeSay({
  CONTACT: '연락 링크는 https://, mailto:, tel: 가운데 하나로 시작하게 적어 주세요. 예: tel:02-000-0000',
  NOT_SELECTED: '초안을 먼저 만들어 주세요.',
  HTML: '만든 파일에 문제가 있어 저장하지 않았습니다. 초안을 다시 만들어 주세요.',
  NOT_FOUND: '그 초안을 찾지 못했습니다. 화면을 다시 읽었습니다.',
});

/* 「전화 010…」처럼 앞말 없이 적은 연락처를 링크 꼴로 옮긴다. 옮길 수 없으면 적은 그대로 둔다(본체가 거른다) */
export function contactLinkOf(text) {
  const s = String(text || '').trim();
  if (!s || /^(?:https:|mailto:|tel:)/i.test(s)) return s;
  if (/^\+?[0-9][0-9 ()-]{2,24}$/.test(s)) return 'tel:' + s.replace(/[ ()]/g, '');
  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s)) return 'mailto:' + s;
  return s;
}
/* 미리보기 글: 누를 수 있는 주소를 뺀다. 파일로 저장하는 글은 본체가 따로 짓는다 */
export const previewHtml = html => (typeof html === 'string' ? html.replace(/(<a\b[^>]*?)\shref="[^"]*"/gi, '$1') : '');

/* loading · error · broken · ready(초안 없음) · list */
export function homepageStage(snap) {
  if (!snap) return 'loading';
  if (snap.ok === false) return 'error';
  if (snap.broken) return 'broken';
  return Array.isArray(snap.read?.options) && snap.read.options.length === 2 ? 'list' : 'ready';
}
/* 지금 보는 초안에서 실제로 빈자리인 정보. 문구를 다듬어 채운 제목과 소개는 뺀다 */
export function homepageMissing(snap, shown = null) {
  const all = Array.isArray(snap?.missing) ? snap.missing : [];
  return Array.isArray(shown?.missingFields) ? all.filter(m => shown.missingFields.includes(m?.key)) : all;
}
export function homepageHeadline(snap, stage, shown = null) {
  const missing = homepageMissing(snap, shown).length;
  switch (stage) {
    case 'loading': return ['홈페이지 제작을 여는 중입니다.', ''];
    case 'error': return roomUnsynced(snap) ? ['최신 화면을 다시 읽지 못했습니다.', '저장한 내용은 반영됐습니다. 다시 불러와 이어서 진행해 주세요.'] : ['홈페이지 제작을 읽지 못했습니다.', roomRefused(snap?.code) ? homepageCodeSay(snap.code) : '잠시 뒤 다시 불러와 주세요.'];
    case 'broken': return ['저장해 둔 사업 정보를 읽지 못했습니다.', '가게와 사업 정보를 다시 저장하면 새로 시작합니다.'];
    case 'ready': return ['인터넷 없이도 열리는 홈페이지 한 장을 만들어 드립니다.', snap?.brand ? '확정한 브랜드의 색과 글꼴을 그대로 이어받습니다.' : '브랜딩에서 시안을 확정하면 그 색과 글꼴을 이어받습니다.'];
    default: return missing ? [`홈페이지 초안이 나왔습니다. 알려 주실 정보가 ${missing}가지 남았습니다.`, '모르는 정보는 지어내지 않고 빈자리로 두었습니다.'] : ['홈페이지 초안이 나왔습니다. 바로 저장해 쓸 수 있습니다.', '두 초안을 견주어 보고 마음에 드는 쪽을 저장해 주세요.'];
  }
}
/* 지금 쓰는 브랜드 한 줄 */
export function homepageBrand(snap) {
  if (!snap || snap.ok === false) return null;
  if (!snap.useBrandGuide) return { text: '기본 색과 글꼴로 만들고 있습니다.', colors: [] };
  if (!snap.brand) return { text: '확정한 브랜드가 아직 없어 기본 색과 글꼴로 만듭니다.', colors: [] };
  const fonts = [snap.brand.fonts?.display, snap.brand.fonts?.body].filter(Boolean).join(', ');
  return { text: `${snap.brand.name || '이름 없는 브랜드'}의 브랜드를 쓰고 있습니다.${fonts ? ` 글꼴은 ${fonts}입니다.` : ''}`, colors: (Array.isArray(snap.brand.palette) ? snap.brand.palette : []).map(p => String(p?.hex || '')).filter(h => /^#[0-9A-Fa-f]{6}$/.test(h)) };
}
export function homepageTaskLine() { return { line: '브랜드를 이어받아 홈페이지 한 장을 만듭니다', when: '' }; }
