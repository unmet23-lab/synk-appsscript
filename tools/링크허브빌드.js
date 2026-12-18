#!/usr/bin/env node
'use strict';
/**
 * SYNK SNS 고정 링크 허브(synk.im/go/) 정적 페이지 생성기.
 *
 *   node tools/링크허브빌드.js          experiences/synk-go-hub/links.json → dist/ 빌드
 *   node tools/링크허브빌드.js --check  dist/ 동기화 · 잔여 파일 · 보안 검사
 */
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const ROOT = path.resolve(__dirname, '..');
const DEFAULT_SRC = path.join(ROOT, 'experiences', 'synk-go-hub', 'links.json');
const DEFAULT_DIST = path.join(ROOT, 'experiences', 'synk-go-hub', 'dist');
const BRAND_DIR = path.join(ROOT, 'experiences', 'synk-go-hub', 'assets', 'brand');
const RAW_LOGO_SVG = fs.readFileSync(path.join(BRAND_DIR, 'synk-master-white.svg'), 'utf8').replace(/\r\n/g, '\n').trim();
const MASTER_LOGO_SVG = RAW_LOGO_SVG
  .replace('<svg ', '<svg class="brand-svg" aria-hidden="true" ')
  .replace(/fill="#FFFFFF"/gi, 'fill="currentColor"');
if (!MASTER_LOGO_SVG.includes('fill="currentColor"')) {
  throw new Error('synk-master-white.svg fill="#FFFFFF" → fill="currentColor" 치환 실패');
}

const SLUG_RE = /^[a-z0-9][a-z0-9-]{0,31}$/;
const THEME_SET = new Set(['light', 'dark']);
const ACCENT_SET = new Set(['lapis', 'coral', 'black']);
const LANG_RE = /^[a-z]{2}(?:-[A-Za-z]{2,4})?$/;
const CLARITY_RE = /^[a-z0-9]{6,20}$/i;

// 공개 페이지 출력물에서 AI 제작 도구 이름과 로컬 경로 누출을 막는다.
const FORBIDDEN_OUTPUT_RE = /(?:c2pa\.|\b(?:claude|openai|chatgpt|gpt|gpt-?\d+|fable|argon|opus-?\d+|sonnet-?\d+|haiku-?\d+|seedance|dreamina|kling[\s-]?ai|midjourney|comfyui|anthropic|hyperframes)\b|made with suno|아르곤|페이블|[A-Za-z]:\\Users\\|\/Users\/|synk-vendor)/i;

function escHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function isSafeUrl(url) {
  if (typeof url !== 'string') return false;
  const trimmed = url.trim();
  if (!trimmed || /[\u0000-\u001f\u007f\s\\]/.test(trimmed)) return false;
  if (trimmed.startsWith('/')) {
    if (trimmed.startsWith('//') || trimmed.includes('..')) return false;
    try {
      return new URL(trimmed, 'https://synk.im').origin === 'https://synk.im';
    } catch {
      return false;
    }
  }
  if (!trimmed.startsWith('https://')) return false;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' && Boolean(parsed.hostname);
  } catch {
    return false;
  }
}

function requireNonEmptyString(val, label) {
  if (typeof val !== 'string' || !val.trim()) {
    throw new Error(`${label} 값이 비어 있거나 문자열이 아닙니다.`);
  }
  return val.trim();
}

function validateLinkItem(item, label) {
  if (!item || typeof item !== 'object') throw new Error(`${label} 항목이 객체가 아닙니다.`);
  const title = requireNonEmptyString(item.title, `${label}.title`);
  const desc = requireNonEmptyString(item.desc, `${label}.desc`);
  const url = requireNonEmptyString(item.url, `${label}.url`);
  if (!isSafeUrl(url)) throw new Error(`${label}.url이 안전하지 않습니다(https:// 또는 / 시작만 허용): ${url}`);
  const external = Boolean(item.external);
  let lang = '';
  if (item.lang !== undefined && item.lang !== null && item.lang !== '') {
    lang = requireNonEmptyString(item.lang, `${label}.lang`);
    if (!LANG_RE.test(lang)) throw new Error(`${label}.lang 형식이 올바르지 않습니다: ${lang}`);
  }
  return { title, desc, url, external, lang };
}

function validateConfig(raw) {
  if (!raw || typeof raw !== 'object') throw new Error('설정이 JSON 객체가 아닙니다.');
  if (raw.schema !== 'synk-go-hub/v1') throw new Error(`지원하지 않는 schema입니다: ${raw.schema}`);
  const baseUrl = requireNonEmptyString(raw.baseUrl, 'baseUrl').replace(/\/+$/, '');
  if (!isSafeUrl(baseUrl) || !baseUrl.startsWith('https://')) {
    throw new Error(`baseUrl은 https:// 주소여야 합니다: ${baseUrl}`);
  }
  const ogImage = requireNonEmptyString(raw.ogImage, 'ogImage');
  if (!isSafeUrl(ogImage) || !ogImage.startsWith('https://')) {
    throw new Error(`ogImage는 https:// 주소여야 합니다: ${ogImage}`);
  }
  const clarityId = raw.clarityId ? requireNonEmptyString(raw.clarityId, 'clarityId') : '';
  if (clarityId && !CLARITY_RE.test(clarityId)) {
    throw new Error(`clarityId 형식이 올바르지 않습니다: ${clarityId}`);
  }

  if (!raw.index || typeof raw.index !== 'object') throw new Error('index 정의가 필요합니다.');
  const idx = raw.index;
  const idxLang = requireNonEmptyString(idx.lang, 'index.lang');
  if (!LANG_RE.test(idxLang)) throw new Error(`index.lang 형식이 올바르지 않습니다: ${idxLang}`);
  const idxTheme = requireNonEmptyString(idx.theme, 'index.theme');
  if (!THEME_SET.has(idxTheme)) throw new Error(`index.theme은 light 또는 dark여야 합니다: ${idxTheme}`);
  if (!Array.isArray(idx.links) || idx.links.length === 0) throw new Error('index.links는 1개 이상 필요합니다.');
  const idxOgImage = idx.ogImage ? requireNonEmptyString(idx.ogImage, 'index.ogImage') : ogImage;
  if (!isSafeUrl(idxOgImage) || !idxOgImage.startsWith('https://')) {
    throw new Error(`index.ogImage는 https:// 주소여야 합니다: ${idxOgImage}`);
  }
  const indexClean = {
    lang: idxLang,
    theme: idxTheme,
    ogImage: idxOgImage,
    pageTitle: requireNonEmptyString(idx.pageTitle, 'index.pageTitle'),
    metaDescription: requireNonEmptyString(idx.metaDescription, 'index.metaDescription'),
    brandMark: requireNonEmptyString(idx.brandMark, 'index.brandMark'),
    brandSub: idx.brandSub ? requireNonEmptyString(idx.brandSub, 'index.brandSub') : '',
    handle: requireNonEmptyString(idx.handle, 'index.handle'),
    headline: requireNonEmptyString(idx.headline, 'index.headline'),
    subtitle: requireNonEmptyString(idx.subtitle, 'index.subtitle'),
    navLabel: requireNonEmptyString(idx.navLabel, 'index.navLabel'),
    links: idx.links.map((it, i) => validateLinkItem(it, `index.links[${i}]`)),
    footerNote: requireNonEmptyString(idx.footerNote, 'index.footerNote'),
    footerLinkLabel: requireNonEmptyString(idx.footerLinkLabel, 'index.footerLinkLabel'),
    footerLinkUrl: requireNonEmptyString(idx.footerLinkUrl, 'index.footerLinkUrl'),
  };
  if (!isSafeUrl(indexClean.footerLinkUrl)) throw new Error(`index.footerLinkUrl이 안전하지 않습니다: ${indexClean.footerLinkUrl}`);

  if (!Array.isArray(raw.hubs) || raw.hubs.length === 0) throw new Error('hubs 배열이 비어 있습니다.');
  const seenSlugs = new Set();
  const hubsClean = raw.hubs.map((h, hi) => {
    const prefix = `hubs[${hi}]`;
    if (!h || typeof h !== 'object') throw new Error(`${prefix}가 객체가 아닙니다.`);
    const slug = requireNonEmptyString(h.slug, `${prefix}.slug`);
    if (!SLUG_RE.test(slug)) throw new Error(`${prefix}.slug 형식이 올바르지 않습니다: ${slug}`);
    if (seenSlugs.has(slug)) throw new Error(`중복된 hub slug입니다: ${slug}`);
    seenSlugs.add(slug);

    const lang = requireNonEmptyString(h.lang, `${prefix}.lang`);
    if (!LANG_RE.test(lang)) throw new Error(`${prefix}.lang 형식이 올바르지 않습니다: ${lang}`);
    const theme = requireNonEmptyString(h.theme, `${prefix}.theme`);
    if (!THEME_SET.has(theme)) throw new Error(`${prefix}.theme이 올바르지 않습니다: ${theme}`);
    const accent = requireNonEmptyString(h.accent, `${prefix}.accent`);
    if (!ACCENT_SET.has(accent)) throw new Error(`${prefix}.accent가 올바르지 않습니다: ${accent}`);

    let featured = null;
    if (h.featured) {
      const fBase = validateLinkItem(h.featured, `${prefix}.featured`);
      featured = {
        ...fBase,
        eyebrow: requireNonEmptyString(h.featured.eyebrow, `${prefix}.featured.eyebrow`),
        cta: requireNonEmptyString(h.featured.cta, `${prefix}.featured.cta`),
      };
    }
    if (!Array.isArray(h.links) || h.links.length === 0) throw new Error(`${prefix}.links가 비어 있습니다.`);
    const footerLinkUrl = requireNonEmptyString(h.footerLinkUrl, `${prefix}.footerLinkUrl`);
    if (!isSafeUrl(footerLinkUrl)) throw new Error(`${prefix}.footerLinkUrl이 안전하지 않습니다: ${footerLinkUrl}`);
    const hubOgImage = h.ogImage ? requireNonEmptyString(h.ogImage, `${prefix}.ogImage`) : ogImage;
    if (!isSafeUrl(hubOgImage) || !hubOgImage.startsWith('https://')) {
      throw new Error(`${prefix}.ogImage는 https:// 주소여야 합니다: ${hubOgImage}`);
    }

    return {
      slug,
      lang,
      theme,
      accent,
      ogImage: hubOgImage,
      pageTitle: requireNonEmptyString(h.pageTitle, `${prefix}.pageTitle`),
      metaDescription: requireNonEmptyString(h.metaDescription, `${prefix}.metaDescription`),
      brandMark: requireNonEmptyString(h.brandMark, `${prefix}.brandMark`),
      brandSub: h.brandSub ? requireNonEmptyString(h.brandSub, `${prefix}.brandSub`) : '',
      handle: requireNonEmptyString(h.handle, `${prefix}.handle`),
      headline: requireNonEmptyString(h.headline, `${prefix}.headline`),
      subtitle: requireNonEmptyString(h.subtitle, `${prefix}.subtitle`),
      navLabel: requireNonEmptyString(h.navLabel, `${prefix}.navLabel`),
      featured,
      links: h.links.map((it, i) => validateLinkItem(it, `${prefix}.links[${i}]`)),
      footerNote: requireNonEmptyString(h.footerNote, `${prefix}.footerNote`),
      footerLinkLabel: requireNonEmptyString(h.footerLinkLabel, `${prefix}.footerLinkLabel`),
      footerLinkUrl,
    };
  });

  return {
    schema: raw.schema,
    updatedAt: String(raw.updatedAt || ''),
    baseUrl,
    ogImage,
    clarityId,
    index: indexClean,
    hubs: hubsClean,
  };
}

function buildCss() {
  return `@font-face {
  font-family: 'SYNK Sans';
  src: url('/assets/v13/fonts/SUIT.woff2') format('woff2');
  font-weight: 100 900;
  font-style: normal;
  font-display: swap;
}

@font-face {
  font-family: 'Inter Tight';
  src: url('/assets/v13/fonts/InterTight-Variable.woff2') format('woff2');
  font-weight: 100 900;
  font-style: normal;
  font-display: swap;
}

:root {
  --font-kr: 'SYNK Sans', -apple-system, BlinkMacSystemFont, 'Apple SD Gothic Neo', 'Noto Sans KR', 'Segoe UI', sans-serif;
  --font-mix: 'Inter Tight', 'SYNK Sans', -apple-system, BlinkMacSystemFont, 'Apple SD Gothic Neo', 'Noto Sans KR', 'Segoe UI', sans-serif;
  --bg: #FFFFFF;
  --surface: #FFFFFF;
  --surface-hover: #F5F5F5;
  --ink: #0B0B0B;
  --muted: #525252;
  --border: #E5E5E5;
  --border-hover: #0B0B0B;
  --brand-sub: #525252;
  --pill-bg: #F5F5F5;
  --pill-ink: #0B0B0B;
  --focus: #0B0B0B;
  --accent: #FED027;
  --feat-bg: #0B0B0B;
  --feat-bg-hover: #171717;
  --feat-ink: #FFFFFF;
  --feat-muted: rgba(255, 255, 255, 0.72);
  --feat-eyebrow-bg: rgba(255, 255, 255, 0.14);
  --feat-eyebrow-ink: #FFFFFF;
  --feat-border: transparent;
  --feat-cta-hover: #FED027;
}

html.theme-dark,
body.theme-dark {
  --bg: #0A0A0A;
  --surface: #111111;
  --surface-hover: #1A1A1A;
  --ink: #FFFFFF;
  --muted: #A3A3A3;
  --border: rgba(255, 255, 255, 0.14);
  --border-hover: rgba(255, 255, 255, 0.45);
  --brand-sub: #A3A3A3;
  --pill-bg: #171717;
  --pill-ink: #E5E5E5;
  --focus: #FED027;
}

body.accent-lapis {
  --feat-bg: #0B0B0B;
  --feat-bg-hover: #171717;
  --feat-ink: #FFFFFF;
  --feat-muted: rgba(255, 255, 255, 0.74);
  --feat-eyebrow-bg: rgba(255, 255, 255, 0.14);
  --feat-eyebrow-ink: #FFFFFF;
  --feat-cta-hover: #FED027;
  --focus: #0B0B0B;
}

body.theme-dark.accent-lapis {
  --feat-bg: #141414;
  --feat-bg-hover: #1E1E1E;
  --feat-border: rgba(255, 255, 255, 0.22);
  --focus: #FED027;
}

body.accent-coral {
  --feat-bg: #FFFFFF;
  --feat-bg-hover: #F5F5F5;
  --feat-ink: #0B0B0B;
  --feat-muted: #525252;
  --feat-eyebrow-bg: #0B0B0B;
  --feat-eyebrow-ink: #FFFFFF;
  --feat-border: rgba(255, 255, 255, 0.18);
  --feat-cta-hover: #0B0B0B;
}

body.theme-light.accent-coral {
  --feat-border: #E5E5E5;
  --focus: #0B0B0B;
}

body.accent-black {
  --feat-bg: #0B0B0B;
  --feat-bg-hover: #171717;
  --feat-ink: #FFFFFF;
  --feat-muted: rgba(255, 255, 255, 0.74);
  --feat-eyebrow-bg: rgba(255, 255, 255, 0.14);
  --feat-eyebrow-ink: #FFFFFF;
  --feat-cta-hover: #FED027;
  --focus: #0B0B0B;
}

body.theme-dark.accent-black {
  --feat-bg: #141414;
  --feat-bg-hover: #1E1E1E;
  --feat-border: rgba(255, 255, 255, 0.22);
  --feat-cta-hover: #FED027;
  --focus: #FFFFFF;
}

.sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  padding: 0;
  margin: -1px;
  overflow: hidden;
  clip: rect(0, 0, 0, 0);
  white-space: nowrap;
  border: 0;
}

*,
*::before,
*::after {
  box-sizing: border-box;
}

html {
  -webkit-text-size-adjust: 100%;
  background: var(--bg);
}

body {
  margin: 0;
  min-height: 100dvh;
  background: var(--bg);
  color: var(--ink);
  font-family: var(--font-kr);
  line-height: 1.5;
  -webkit-font-smoothing: antialiased;
  text-rendering: optimizeLegibility;
}

html[lang^="en"] body {
  font-family: var(--font-mix);
}

.shell {
  width: 100%;
  max-width: 520px;
  margin: 0 auto;
  padding: max(28px, env(safe-area-inset-top)) max(20px, env(safe-area-inset-right)) max(40px, env(safe-area-inset-bottom)) max(20px, env(safe-area-inset-left));
  display: flex;
  flex-direction: column;
  min-height: 100dvh;
}

.top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding-bottom: 22px;
  border-bottom: 1px solid var(--border);
}

.brand {
  display: inline-flex;
  align-items: center;
  gap: 10px;
  text-decoration: none;
  color: var(--ink);
}

.brand-svg {
  display: block;
  height: 20px;
  width: auto;
  flex: none;
}

.brand-sub {
  font-family: var(--font-mix);
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 0.1em;
  color: var(--brand-sub);
  line-height: 1;
  padding-left: 10px;
  border-left: 1px solid var(--border);
}

.handle {
  display: inline-flex;
  align-items: center;
  padding: 5px 10px;
  border-radius: 6px;
  border: 1px solid var(--border);
  background: var(--pill-bg);
  color: var(--pill-ink);
  font-family: var(--font-mix);
  font-size: 12.5px;
  font-weight: 600;
  letter-spacing: -0.01em;
  white-space: nowrap;
}

.hero {
  padding: 28px 0 24px;
}

.hero h1 {
  margin: 0 0 10px;
  font-size: clamp(24px, 6.2vw, 30px);
  font-weight: 800;
  letter-spacing: -0.03em;
  line-height: 1.24;
  word-break: keep-all;
}

.hero p {
  margin: 0;
  font-size: 15px;
  font-weight: 500;
  line-height: 1.6;
  color: var(--muted);
  word-break: keep-all;
}

main {
  flex: 1 0 auto;
}

.stack {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.card-featured {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 22px 22px 20px;
  border-radius: 10px;
  background: var(--feat-bg);
  color: var(--feat-ink);
  border: 1px solid var(--feat-border);
  text-decoration: none;
  transition: background-color 0.16s ease, transform 0.16s ease;
}

@media (hover: hover) {
  .card-featured:hover {
    background: var(--feat-bg-hover);
    transform: translateY(-1px);
  }

  .card-featured:hover .feat-cta {
    color: var(--feat-cta-hover);
  }
}

.card-featured:active {
  transform: translateY(0);
}

.feat-eyebrow {
  align-self: flex-start;
  display: inline-flex;
  align-items: center;
  padding: 4px 8px;
  border-radius: 4px;
  background: var(--feat-eyebrow-bg);
  color: var(--feat-eyebrow-ink);
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 0.06em;
  line-height: 1.2;
}

.feat-title {
  font-size: 19px;
  font-weight: 800;
  letter-spacing: -0.025em;
  line-height: 1.32;
  word-break: keep-all;
}

.feat-desc {
  font-size: 14px;
  font-weight: 500;
  line-height: 1.55;
  color: var(--feat-muted);
  word-break: keep-all;
}

.feat-cta {
  margin-top: 6px;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 14px;
  font-weight: 700;
  letter-spacing: -0.01em;
}

.card-link {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  align-items: center;
  gap: 14px;
  min-height: 68px;
  padding: 16px 18px;
  border-radius: 10px;
  background: var(--surface);
  border: 1px solid var(--border);
  color: var(--ink);
  text-decoration: none;
  transition: background-color 0.16s ease, border-color 0.16s ease, transform 0.16s ease;
}

@media (hover: hover) {
  .card-link:hover {
    background: var(--surface-hover);
    border-color: var(--border-hover);
    transform: translateY(-1px);
  }
}

.card-link:active {
  transform: translateY(0);
}

.card-text {
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
}

.card-title {
  font-size: 16px;
  font-weight: 700;
  letter-spacing: -0.02em;
  line-height: 1.35;
  word-break: keep-all;
}

.card-desc {
  font-size: 13.5px;
  font-weight: 500;
  line-height: 1.5;
  color: var(--muted);
  word-break: keep-all;
}

.arrow {
  width: 20px;
  height: 20px;
  flex: none;
  opacity: 0.78;
  transition: transform 0.16s ease, opacity 0.16s ease;
}

@media (hover: hover) {
  .card-link:hover .arrow,
  .card-featured:hover .arrow {
    opacity: 1;
    transform: translateX(2px);
  }
}

.card-featured:focus-visible,
.card-link:focus-visible,
.foot-link:focus-visible {
  outline: 2px solid var(--focus);
  outline-offset: 3px;
}

.foot {
  margin-top: 32px;
  padding-top: 18px;
  border-top: 1px solid var(--border);
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  font-size: 13px;
  color: var(--muted);
}

.foot-link {
  color: var(--ink);
  font-weight: 600;
  text-decoration: none;
  padding: 6px 0;
}

@media (hover: hover) {
  .foot-link:hover {
    text-decoration: underline;
    text-underline-offset: 3px;
  }
}

@media (prefers-reduced-motion: reduce) {
  .card-featured,
  .card-link,
  .arrow {
    transition: none;
  }
  .card-featured:hover,
  .card-link:hover,
  .card-link:hover .arrow,
  .card-featured:hover .arrow {
    transform: none;
  }
}
`;
}

function arrowSvg(external) {
  if (external) {
    return '<svg class="arrow" viewBox="0 0 20 20" fill="none" aria-hidden="true"><path d="M6 14L14 6M14 6H7.5M14 6V12.5" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  }
  return '<svg class="arrow" viewBox="0 0 20 20" fill="none" aria-hidden="true"><path d="M4.5 10H15.5M15.5 10L10.75 5.25M15.5 10L10.75 14.75" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>';
}

function linkAttrs(item) {
  let out = '';
  if (item.lang) out += ` lang="${escHtml(item.lang)}"`;
  if (item.external) out += ' target="_blank" rel="noopener noreferrer"';
  return out;
}

function renderClarity(clarityId) {
  if (!clarityId) return '';
  return `<script>(function(c,l,a,r,i,t,y){if(c.location.hostname!=="synk.im"||c.navigator.webdriver)return;c[a]=c[a]||function(){(c[a].q=c[a].q||[]).push(arguments)};t=l.createElement(r);t.async=1;t.src="https://www.clarity.ms/tag/"+i;y=l.getElementsByTagName(r)[0];y.parentNode.insertBefore(t,y)})(window,document,"clarity","script","${escHtml(clarityId)}");</script>`;
}

function renderPage(page, { baseUrl, ogImage, clarityId, cssHash, canonicalPath }) {
  const canonical = `${baseUrl}${canonicalPath}`;
  const pageOgImage = page.ogImage || ogImage;
  const themeClass = `theme-${page.theme}`;
  const themeColor = page.theme === 'dark' ? '#000000' : '#FFFFFF';
  const bodyClasses = [themeClass];
  if (page.accent) bodyClasses.push(`accent-${page.accent}`);
  const isEn = page.lang.toLowerCase().startsWith('en');
  const srNewTabText = isEn ? ' (opens in a new tab)' : ' (새 창에서 열림)';
  const srNewTabHtml = (external) => (external ? `<span class="sr-only">${srNewTabText}</span>` : '');

  const brandSubHtml = page.brandSub ? `<span class="brand-sub">${escHtml(page.brandSub)}</span>` : '';

  const featuredHtml = page.featured
    ? `        <a class="card-featured" href="${escHtml(page.featured.url)}"${linkAttrs(page.featured)}>
          <span class="feat-eyebrow">${escHtml(page.featured.eyebrow)}</span>
          <span class="feat-title">${escHtml(page.featured.title)}</span>
          <span class="feat-desc">${escHtml(page.featured.desc)}</span>
          <span class="feat-cta">${escHtml(page.featured.cta)}${srNewTabHtml(page.featured.external)}${arrowSvg(page.featured.external)}</span>
        </a>\n`
    : '';

  const linksHtml = page.links
    .map(
      (item) => `        <a class="card-link" href="${escHtml(item.url)}"${linkAttrs(item)}>
          <span class="card-text">
            <span class="card-title">${escHtml(item.title)}${srNewTabHtml(item.external)}</span>
            <span class="card-desc">${escHtml(item.desc)}</span>
          </span>
          ${arrowSvg(item.external)}
        </a>`
    )
    .join('\n');

  const bodyCopySample = [
    page.headline,
    page.subtitle,
    page.footerNote,
    page.footerLinkLabel,
    page.featured ? `${page.featured.eyebrow} ${page.featured.title} ${page.featured.desc} ${page.featured.cta}` : '',
    ...page.links.map((it) => `${it.title} ${it.desc}`),
  ].join(' ');
  const needsSuit = !isEn || /[\uac00-\ud7a3\u3131-\u318e]/.test(bodyCopySample);
  const needsInterTight = isEn || Boolean(page.brandSub || page.handle);
  const preloadTags = [
    needsSuit ? '  <link rel="preload" href="/assets/v13/fonts/SUIT.woff2" as="font" type="font/woff2" crossorigin>' : '',
    needsInterTight ? '  <link rel="preload" href="/assets/v13/fonts/InterTight-Variable.woff2" as="font" type="font/woff2" crossorigin>' : '',
  ]
    .filter(Boolean)
    .join('\n');

  return `<!doctype html>
<html lang="${escHtml(page.lang)}" class="${escHtml(themeClass)}">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
  <meta name="theme-color" content="${themeColor}">
  <title>${escHtml(page.pageTitle)}</title>
  <meta name="description" content="${escHtml(page.metaDescription)}">
  <meta name="robots" content="noindex">
  ${canonicalPath === '/go/' ? '<meta name="synk-visit-scope" content="excluded">' : '<script type="module" src="/assets/v10/visit-count.js?v=37cff7e301e4"></script>'}
  <link rel="canonical" href="${escHtml(canonical)}">
  <meta property="og:type" content="website">
  <meta property="og:url" content="${escHtml(canonical)}">
  <meta property="og:title" content="${escHtml(page.pageTitle)}">
  <meta property="og:description" content="${escHtml(page.metaDescription)}">
  <meta property="og:image" content="${escHtml(pageOgImage)}">
  <meta name="twitter:card" content="summary_large_image">
  <link rel="icon" type="image/svg+xml" href="/assets/v13/img/favicon.svg">
${preloadTags}
  <link rel="stylesheet" href="/go/style.css?v=${escHtml(cssHash)}">
  ${renderClarity(clarityId)}
</head>
<body class="${escHtml(bodyClasses.join(' '))}">
  <div class="shell">
    <header class="top">
      <div class="brand">
        ${MASTER_LOGO_SVG}<span class="sr-only">${escHtml(page.brandMark)}</span>${brandSubHtml}
      </div>
      <span class="handle">${escHtml(page.handle)}</span>
    </header>
    <main>
      <section class="hero">
        <h1>${escHtml(page.headline)}</h1>
        <p>${escHtml(page.subtitle)}</p>
      </section>
      <nav class="stack" aria-label="${escHtml(page.navLabel)}">
${featuredHtml}${linksHtml}
      </nav>
    </main>
    <footer class="foot">
      <span>${escHtml(page.footerNote)}</span>
      <a class="foot-link" href="${escHtml(page.footerLinkUrl)}">${escHtml(page.footerLinkLabel)}</a>
    </footer>
  </div>
</body>
</html>
`;
}

function generateArtifacts(rawConfig) {
  const cfg = validateConfig(rawConfig);
  const css = buildCss();
  const cssHash = crypto.createHash('sha256').update(css, 'utf8').digest('hex').slice(0, 12);

  const files = new Map();
  files.set('style.css', css);
  files.set(
    'index.html',
    renderPage(cfg.index, {
      baseUrl: cfg.baseUrl,
      ogImage: cfg.ogImage,
      clarityId: cfg.clarityId,
      cssHash,
      canonicalPath: '/go/',
    })
  );

  for (const hub of cfg.hubs) {
    files.set(
      `${hub.slug}/index.html`,
      renderPage(hub, {
        baseUrl: cfg.baseUrl,
        ogImage: cfg.ogImage,
        clarityId: cfg.clarityId,
        cssHash,
        canonicalPath: `/go/${hub.slug}/`,
      })
    );
  }

  for (const [relPath, content] of files.entries()) {
    const bad = content.match(FORBIDDEN_OUTPUT_RE);
    if (bad) {
      throw new Error(`출력 파일(${relPath})에 공개 금지어가 포함되었습니다: ${bad[0]}`);
    }
    if (relPath.endsWith('.html') && (content.match(/visit-count\.js/gi) || []).length !== (relPath === 'index.html' ? 0 : 1)) {
      throw new Error(`출력 파일(${relPath})의 방문 측정 스크립트 수가 올바르지 않습니다.`);
    }
  }

  return { cfg, cssHash, files };
}

function walkFiles(dir, prefix = '') {
  if (!fs.existsSync(dir)) return [];
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
    const full = path.join(dir, entry.name);
    if (entry.isSymbolicLink()) out.push(rel);
    else if (entry.isDirectory()) out.push(...walkFiles(full, rel));
    else if (entry.isFile()) out.push(rel);
  }
  return out.sort();
}

function pruneEmptyDirs(dir, isRoot = true) {
  if (!fs.existsSync(dir)) return;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      pruneEmptyDirs(path.join(dir, entry.name), false);
    }
  }
  if (!isRoot && fs.readdirSync(dir).length === 0) {
    fs.rmdirSync(dir);
  }
}

function writeDist(files, distDir = DEFAULT_DIST) {
  fs.mkdirSync(distDir, { recursive: true });
  for (const [relPath, content] of files.entries()) {
    const target = path.join(distDir, ...relPath.split('/'));
    fs.mkdirSync(path.dirname(target), { recursive: true });
    const part = `${target}.tmp-${process.pid}-${Date.now()}`;
    try {
      fs.writeFileSync(part, content, 'utf8');
      fs.renameSync(part, target);
    } catch (err) {
      try { fs.unlinkSync(part); } catch {}
      throw err;
    }
  }
  const existing = walkFiles(distDir);
  for (const rel of existing) {
    if (!files.has(rel)) {
      fs.rmSync(path.join(distDir, ...rel.split('/')), { force: true });
    }
  }
  pruneEmptyDirs(distDir, true);
}

function checkDist(files, distDir = DEFAULT_DIST) {
  const issues = [];
  if (!fs.existsSync(distDir)) {
    return [`dist 폴더가 없습니다: ${distDir}`];
  }
  const existing = walkFiles(distDir);
  const expected = [...files.keys()].sort();
  for (const rel of expected) {
    const full = path.join(distDir, ...rel.split('/'));
    let st;
    try {
      st = fs.lstatSync(full);
    } catch {
      issues.push(`누락된 파일: ${rel}`);
      continue;
    }
    if (st.isSymbolicLink()) {
      issues.push(`심볼릭 링크는 허용되지 않습니다: ${rel}`);
      continue;
    }
    const actual = fs.readFileSync(full, 'utf8');
    if (actual !== files.get(rel)) {
      issues.push(`내용 불일치: ${rel}`);
    }
  }
  for (const rel of existing) {
    if (!files.has(rel)) issues.push(`정의되지 않은 잔여 파일: ${rel}`);
  }
  return issues;
}

function runCli(argv = process.argv.slice(2)) {
  const check = argv.includes('--check');
  const raw = JSON.parse(fs.readFileSync(DEFAULT_SRC, 'utf8'));
  const { cssHash, files } = generateArtifacts(raw);

  if (check) {
    const issues = checkDist(files, DEFAULT_DIST);
    if (issues.length) {
      console.error('[링크허브빌드 --check 실패]');
      for (const issue of issues) console.error(' - ' + issue);
      process.exit(1);
    }
    console.log(`[링크허브빌드 --check 통과] 파일 ${files.size}개 일치 (style.css?v=${cssHash})`);
    return;
  }

  writeDist(files, DEFAULT_DIST);
  console.log(`[링크허브빌드 완료] 파일 ${files.size}개 생성 (style.css?v=${cssHash})`);
  for (const rel of [...files.keys()].sort()) {
    console.log(' - ' + rel);
  }
}

if (require.main === module) {
  try {
    runCli();
  } catch (err) {
    console.error('[링크허브빌드 오류]', err.message);
    process.exit(1);
  }
}

module.exports = {
  DEFAULT_SRC,
  DEFAULT_DIST,
  escHtml,
  isSafeUrl,
  validateConfig,
  buildCss,
  renderPage,
  generateArtifacts,
  writeDist,
  checkDist,
};
