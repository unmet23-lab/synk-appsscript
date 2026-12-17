/* 「브랜딩 시안」(유료 5, 12-04) 작업 화면의 줄 자료. DOM이 없다.
   본체(desktop/src/office-feature-branding.cjs snapshot)의 판을 화면이 쓸 꼴로 옮긴다: 시안 탭, 다섯 색, 대비비 표, 글꼴과 말투, 큰 결론 문장.
   대비비와 등급은 본체가 계산한 값만 쓴다. 화면 글에는 가운뎃점과 줄표, 개발자 말을 쓰지 않는다. 시험: desktop/tests/office-branding-room.test.mjs */
import { MAKER_SAY, arr, count, makerRefused, makerStage, sayOf, str, texts } from './office-maker-kit.mjs';

export const BRANDING_FEATURE = 'branding';
export const BRANDING_NAME = '브랜딩 시안';
export const BRAND_COLORS = Object.freeze([['primary', '주색', '버튼과 큰 강조'], ['secondary', '보조색', '선과 작은 장식'], ['accent', '강조색', '핵심 낱말'], ['surface', '바탕색', '화면 바탕'], ['ink', '글자색', '본문 글자']]);
export const BRAND_ABOUT = Object.freeze([['brandName', '브랜드 이름', 60, '예: 온결 공방'], ['work', '하는 일', 400, '예: 손으로 빚은 생활 도자기를 팝니다'], ['target', '주요 고객', 400, '예: 집밥을 즐기는 30대 부부'],
  ['audienceMood', '고객이 느꼈으면 하는 분위기', 400, '예: 차분하고 믿음이 간다'], ['avoidColors', '피하고 싶은 색', 400, '예: 형광색, 새빨간 색']]);
export const BRAND_LIMIT = Object.freeze({ brandName: 60, tagline: 100, voice: 200 });
export const HEX = /^#[0-9a-f]{6}$/i;
const FONT = /^[\p{L}\p{N}][\p{L}\p{N} .-]{0,39}$/u;
const CONTRAST = Object.freeze([['inkOnSurface', '바탕 위 글자', 'ink', 'surface'], ['primaryOnSurface', '바탕 위 주색', 'primary', 'surface'], ['accentOnSurface', '바탕 위 강조색', 'accent', 'surface'], ['buttonTextOnPrimary', '주색 위 버튼 글자', null, 'primary']]);

const SAY = Object.freeze({ ...MAKER_SAY, ABOUT_EMPTY: '하는 일이나 주요 고객을 먼저 적어 주세요. 사업계획서를 넣으면 저절로 채워집니다.', NO_KIT: '먼저 시안 하나를 골라 브랜드로 확정해 주세요.' });
export const brandCodeSay = code => sayOf(SAY, code);

/* 시안 하나(또는 확정한 브랜드)를 그릴 꼴로. 색이 온전하지 않으면 null */
export function brandOption(o, brandName = '') {
  const p = o?.palette;
  if (!p || !BRAND_COLORS.every(([k]) => HEX.test(str(p[k])))) return null;
  const c = o.contrast || {}, t = o.typography || {}, btn = HEX.test(str(c.buttonTextOnPrimary?.color)) ? c.buttonTextOnPrimary.color : p.surface;
  const font = v => (FONT.test(str(v)) ? v : '');
  return { id: str(o.id), code: str(o.code), name: str(o.name), summary: str(o.summary), tagline: str(o.tagline), voice: str(o.voice), keywords: texts(o.keywords), brandName: str(brandName),
    palette: Object.fromEntries(BRAND_COLORS.map(([k]) => [k, p[k].toUpperCase()])), buttonText: btn,
    contrast: CONTRAST.filter(([k]) => Number.isFinite(c[k]?.ratio)).map(([k, label, fg, bg]) => ({ key: k, label, value: c[k].ratio, ratio: c[k].ratio.toFixed(1) + ':1', grade: str(c[k].grade), tone: c[k].grade === 'AAA' ? 'gold' : c[k].grade === 'AA' ? '' : 'block', fg: fg ? p[fg] : btn, bg: p[bg] })),
    typography: { heading: font(t.heading), body: font(t.body), numeral: font(t.numeral), note: str(t.note) },
    doList: texts(o.doList), dontList: texts(o.dontList), hero: { headline: str(o.heroCopy?.headline), subline: str(o.heroCopy?.subline), cta: str(o.heroCopy?.cta) } };
}
/* 확인한 짝의 수와 가장 낮은 대비비로 말한다. 화면에 보이는 반올림 값이 아니라 본래 값으로 가른다 */
export function brandContrastSay(list) {
  const n = list.length;
  if (!n) return '아직 확인한 짝이 없습니다.';
  const min = Math.min(...list.map(c => c.value)), all = n === CONTRAST.length;
  if (min >= 4.5) return all ? '네 짝 모두 작은 글을 읽기 좋습니다.' : `확인한 ${n}짝은 작은 글을 읽기 좋습니다.`;
  const say = min >= 3 ? '큰 제목에는 괜찮지만 작은 글에는 조정이 필요합니다.' : '글자가 바탕에 묻힐 수 있어 색을 조정해 주세요.';
  return all ? say : `네 짝 가운데 ${n}짝을 확인했습니다. ${say}`;
}
/* 바탕색 위에서 더 잘 읽히는 버튼 글자색(상대 휘도) */
export function brandInk(hex) {
  if (!HEX.test(hex)) return '#111111';
  const lum = h => { const [r, g, b] = [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255).map(v => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
  const bg = lum(hex), ratio = ink => { const i = lum(ink); return (Math.max(bg, i) + 0.05) / (Math.min(bg, i) + 0.05); };
  return ratio('#111111') >= ratio('#FFFFFF') ? '#111111' : '#FFFFFF';
}
/* 시안 탭. 확정한 시안의 자리에는 다듬은 브랜드를 그린다. 확정 뒤 새 시안을 만들었으면 앞 브랜드가 따로 선다 */
export function brandTabs(snap) {
  const read = snap?.read, kit = snap?.activeKit || null, name = str(snap?.list?.effective?.brandName), out = [];
  for (const o of arr(read?.options)) {
    const on = !!kit && kit.readId === read.id && kit.id === o.id, v = brandOption(on ? kit : o, on ? kit.brandName || name : name);
    if (v) out.push({ ...v, key: v.id, label: '시안 ' + v.code, chosen: on });
  }
  if (kit && !out.some(t => t.chosen)) { const v = brandOption(kit, kit.brandName || name); if (v) out.push({ ...v, key: 'kit', label: '지금 쓰는 브랜드', chosen: true }); }
  return out;
}
export const brandRunning = (snap, task) => snap?.running === true || (!!task && ['queued', 'running'].includes(task.status));

export function brandHeadline(snap, running = false) {
  const stage = makerStage(snap), intro = '사업계획서를 바탕으로 브랜드 컬러와 시안 3개를 만들어 드립니다.';
  if (stage === 'loading') return ['브랜딩 시안을 여는 중입니다.', ''];
  if (stage === 'error') return ['브랜딩 시안을 읽지 못했습니다.', makerRefused(snap?.code) ? brandCodeSay(snap.code) : '잠시 뒤 다시 열어 주세요.'];
  if (running) return ['브랜드 시안 3개를 만들고 있습니다.', '다른 화면에 다녀와도 이어집니다.'];
  const kit = snap.activeKit;
  if (kit?.name) return [`지금 쓰는 브랜드는 「${kit.name}」입니다.`, '홈페이지 제작에서도 이 색을 바로 씁니다.'];
  if (arr(snap.read?.options).length) return ['우리 사업에 맞는 브랜드 시안 3개를 만들었습니다.', '화면과 명함에 입힌 모습을 보고 하나를 골라 주세요.'];
  return [intro, ''];
}
/* 사업계획서가 이어졌는지 알리는 배지 */
export const brandPlan = snap => (snap?.plan?.ready ? { on: true, text: '사업계획서와 이어졌습니다. 비워 둔 칸은 사업계획서로 채웁니다.' } : { on: false, text: '이어진 사업계획서가 없습니다. 브랜드 정보를 직접 적어 주세요.' });
export const tooLong = (v, n) => count(v) > n;

/* 본체 attach와 같은 부서에 선다 */
export const attachesBranding = d => ['디자인부', '기획부', '마케팅부'].includes(d?.name);
export function brandTaskLine(task) {
  return { line: task && ['queued', 'running'].includes(task.status) ? '브랜드 시안 3개를 만들고 있습니다' : '사업계획서로 브랜드 색과 시안 3개를 만듭니다', when: '' };
}
