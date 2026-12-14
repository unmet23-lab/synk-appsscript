#!/usr/bin/env node
/**
 * synk.im 한국어 쪽 RSS — 네이버 서치어드바이저에 내는 피드를 사이트맵에서 만든다.
 *
 *   node tools/seo/rss.mjs [--out <파일>] [--site <주소>] [--json]
 *
 * 사이트맵(<site>/sitemap.xml)의 주소 가운데 한국어 쪽만 골라, 각 쪽이 이미 공개한 제목과 설명을 그대로 항목으로 쓴다.
 * 새 문구를 쓰지 않는다. 채널 제목은 회사 이름 SYNK, 채널 설명은 홈의 meta description을 그대로 쓴다.
 * 고르는 법: 200으로 열리고, <html lang>이 ko로 시작하고, robots noindex가 아니고, canonical이 그 주소와 같고,
 * 약관과 개인정보 쪽(/privacy/, /terms/, /data-deletion/)과 맞춤 도구 쪽(/brief/ 아래)이 아닌 쪽. 맞춤 도구 쪽은 배포 점검의
 * skipPage처럼 AI 도구 이름이 내용이라 공개 검사에 걸리므로 뺀다. 날짜는 사이트맵 lastmod, 순서는 최근 것부터.
 * 기본 출력은 experiences/synk-home-v2/public/rss.xml이다. 쪽을 더하거나 사이트맵 날짜를 바꾼 뒤 다시 돌려 함께 공개한다.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
export const DEFAULT_OUT = path.join(ROOT, 'experiences/synk-home-v2/public/rss.xml');
export const EXCLUDE = Object.freeze(['/privacy/', '/terms/', '/data-deletion/']);
export const EXCLUDE_UNDER = Object.freeze(['/brief/']);

const decode = (s) => String(s)
  .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
  .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
  .replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
export const xml = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function attr(tag, name) {
  const m = new RegExp(`\\s${name}\\s*=\\s*("([^"]*)"|'([^']*)')`, 'i').exec(tag);
  return m ? decode(m[2] ?? m[3]) : null;
}
function metaTags(html) { return html.match(/<meta\b[^>]*>/gi) || []; }
function linkTags(html) { return html.match(/<link\b[^>]*>/gi) || []; }

/** 쪽 HTML에서 RSS에 쓸 것을 읽는다. */
export function readPage(html) {
  const title = (/<title[^>]*>([\s\S]*?)<\/title>/i.exec(html) || [])[1];
  const metas = metaTags(html);
  const byName = (n) => { const t = metas.find((m) => (attr(m, 'name') || '').toLowerCase() === n); return t ? attr(t, 'content') : null; };
  const canon = linkTags(html).find((l) => (attr(l, 'rel') || '').toLowerCase() === 'canonical');
  const htmlTag = (/<html\b[^>]*>/i.exec(html) || [''])[0];
  return {
    title: title ? decode(title).replace(/\s+/g, ' ').trim() : null,
    description: (byName('description') || '').replace(/\s+/g, ' ').trim() || null,
    robots: (byName('robots') || '').toLowerCase(),
    canonical: canon ? attr(canon, 'href') : null,
    lang: (attr(htmlTag, 'lang') || '').toLowerCase(),
  };
}

/** sitemap.xml 글에서 [{loc, lastmod}] */
export function readSitemap(text) {
  return [...String(text).matchAll(/<url>([\s\S]*?)<\/url>/g)].map((m) => ({
    loc: decode((/<loc>\s*([^<]+?)\s*<\/loc>/.exec(m[1]) || [])[1] || ''),
    lastmod: ((/<lastmod>\s*([^<]+?)\s*<\/lastmod>/.exec(m[1]) || [])[1]) || null,
  })).filter((u) => u.loc);
}

/** 한국어 쪽으로 볼 수 있는 주소인지(주소만으로 거른다). */
export function koreanPath(loc, site) {
  if (!loc.startsWith(site + '/')) return false;
  const p = loc.slice(site.length);
  if (EXCLUDE.includes(p) || EXCLUDE_UNDER.some((x) => p.startsWith(x))) return false;
  return !/(^|\/)(en|mn|uz|ja|zh|vi)(\/|$)/.test(p);
}

/** 항목으로 넣을지 쪽 내용으로 거른다. 넣지 않으면 까닭 글을 돌려준다. */
export function skipReason(page, loc) {
  if (!page.lang.startsWith('ko')) return `lang ${page.lang || '없음'}`;
  if (/noindex/.test(page.robots)) return 'noindex';
  if (page.canonical && page.canonical !== loc) return `canonical ${page.canonical}`;
  if (!page.title) return '제목 없음';
  return null;
}

const rfc822 = (iso) => new Date(iso).toUTCString().replace('GMT', '+0000');

/** 최근 것부터, 같은 날이면 주소 순 */
export const newestFirst = (items) => [...items].sort((a, b) => (b.date || '').localeCompare(a.date || '') || a.link.localeCompare(b.link));

export function buildRss({ site, channel, items, now = new Date() }) {
  const sorted = newestFirst(items);
  const latest = sorted.find((i) => i.date)?.date;
  const lines = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">',
    '<channel>',
    `<title>${xml(channel.title)}</title>`,
    `<link>${xml(site + '/')}</link>`,
    `<description>${xml(channel.description)}</description>`,
    '<language>ko</language>',
    `<lastBuildDate>${rfc822(latest || now.toISOString())}</lastBuildDate>`,
    `<atom:link href="${xml(site + '/rss.xml')}" rel="self" type="application/rss+xml"/>`,
  ];
  for (const i of sorted) {
    lines.push('<item>', `<title>${xml(i.title)}</title>`, `<link>${xml(i.link)}</link>`, `<guid isPermaLink="true">${xml(i.link)}</guid>`);
    if (i.description) lines.push(`<description>${xml(i.description)}</description>`);
    if (i.date) lines.push(`<pubDate>${rfc822(i.date)}</pubDate>`);
    lines.push('</item>');
  }
  lines.push('</channel>', '</rss>', '');
  return lines.join('\n');
}

/** 사이트맵과 쪽을 읽어 RSS 글과 고른 결과를 돌려준다. fetchText(url) → {status, text} */
export async function makeRss({ site = 'https://synk.im', fetchText, now } = {}) {
  const sm = await fetchText(`${site}/sitemap.xml`);
  if (sm.status !== 200) throw new Error(`사이트맵을 읽지 못했다: ${sm.status}`);
  const urls = readSitemap(sm.text).filter((u) => koreanPath(u.loc, site));
  const home = await fetchText(`${site}/`);
  const homePage = home.status === 200 ? readPage(home.text) : {};
  if (!homePage.title || !homePage.description) throw new Error('홈의 제목이나 설명을 읽지 못했다');
  const items = [];
  const skipped = [];
  for (const u of urls) {
    const r = await fetchText(u.loc);
    if (r.status !== 200) { skipped.push({ loc: u.loc, why: `HTTP ${r.status}` }); continue; }
    const page = readPage(r.text);
    const why = skipReason(page, u.loc);
    if (why) { skipped.push({ loc: u.loc, why }); continue; }
    items.push({ title: page.title, link: u.loc, description: page.description, date: u.lastmod });
  }
  return { text: buildRss({ site, channel: { title: 'SYNK', description: homePage.description }, items, now }), items: newestFirst(items), skipped };
}

async function liveFetch(url) {
  const r = await fetch(url, { redirect: 'manual', signal: AbortSignal.timeout(30000), headers: { 'user-agent': 'SYNK-rss-build/1.0' } });
  return { status: r.status, text: r.status === 200 ? await r.text() : '' };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const opt = (k) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : null; };
  const out = path.resolve(opt('--out') || DEFAULT_OUT);
  const site = (opt('--site') || 'https://synk.im').replace(/\/+$/, '');
  try {
    const r = await makeRss({ site, fetchText: liveFetch });
    fs.mkdirSync(path.dirname(out), { recursive: true });
    fs.writeFileSync(out, r.text);
    if (args.includes('--json')) console.log(JSON.stringify({ out, items: r.items.length, skipped: r.skipped }, null, 1));
    else {
      console.log(`RSS ${r.items.length}항목 → ${out}`);
      for (const s of r.skipped) console.log(`  뺌 ${s.loc.slice(site.length)} (${s.why})`);
    }
  } catch (e) { console.error(`멈춤: ${e.message}`); process.exit(1); }
}
