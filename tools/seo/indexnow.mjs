#!/usr/bin/env node
/**
 * synk.im에서 바뀐 쪽을 네이버와 빙 등에 바로 알린다(IndexNow 공개 규약).
 *
 *   node tools/seo/indexnow.mjs /studio/ /ai/ …            미리 보기(보내지 않는다)
 *   node tools/seo/indexnow.mjs --바뀐 3                    사이트맵 lastmod가 최근 3일인 쪽
 *   node tools/seo/indexnow.mjs --바뀐 3 --실행             보낸다
 *   옵션: --site <주소> · --json. Git Bash에서는 /로 시작하는 경로가 윈도우 경로로 바뀌니 MSYS_NO_PATHCONV=1을 앞에 붙인다.
 *
 * 네이버 서치어드바이저의 RSS 제출은 매번 보안 문자를 묻는다. IndexNow는 사이트 뿌리의 열쇠 파일로 주인을 확인하므로 사람 손이 들지 않는다.
 * 열쇠는 비밀값이 아니다. 규약이 https://synk.im/<열쇠>.txt로 누구나 읽게 두라고 정한 글이고, 그 파일을 둘 수 있다는 것이 곧 주인 증명이다.
 * 보내기 전에 열쇠 파일과 알릴 쪽이 모두 공개돼 있는지(200, noindex 아님) 보고, 하나라도 어긋나면 보내지 않는다.
 * 사이트맵에서 고른 쪽이 noindex면 빼고 나머지만 보내며, 뺀 쪽을 적는다(사이트맵에 noindex 쪽이 든 것이니 사이트맵을 고친다).
 * 쪽을 공개한 뒤에 돌린다. 응답 200과 202는 받았다는 뜻이고 색인을 약속하지 않는다.
 * 2026-12-16부터 tools/공개.js가 올리기 --실행의 바이트 대조가 통과한 뒤 바뀐 HTML 쪽을 notify({ auto: true })로 저절로 알린다.
 * 그 판은 200이 아니거나 noindex이거나 정규 주소가 다른 쪽을 조용히 빼고, 실패해도 공개를 되돌리거나 막지 않는다.
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readPage, readSitemap } from './rss.mjs';

export const KEY = 'e520c24a083c2f03db9dd826f2f59de1';
export const ENDPOINTS = Object.freeze([
  { name: '네이버', url: 'https://searchadvisor.naver.com/indexnow' },
  { name: '빙과 그 밖', url: 'https://api.indexnow.org/indexnow' },
]);

/** 경로나 주소를 이 사이트의 온전한 주소로 바꾼다. 다른 사이트 주소는 거절한다. */
export function toUrl(site, value) {
  const u = new URL(value, `${site}/`);
  if (u.origin !== new URL(site).origin) throw new Error(`이 사이트 주소가 아니다: ${value}`);
  u.hash = '';
  return u.href;
}

/** 사이트맵 항목 가운데 lastmod가 최근 days일 안인 주소 */
export function changedSince(entries, days, now = new Date()) {
  const from = new Date(now.getTime() - days * 86400000).toISOString().slice(0, 10);
  return entries.filter((e) => e.lastmod && e.lastmod.slice(0, 10) >= from).map((e) => e.loc);
}

export function payload(site, urls, key = KEY) {
  return { host: new URL(site).host, key, keyLocation: `${site}/${key}.txt`, urlList: [...new Set(urls)] };
}

export function parseArgs(argv) {
  const o = { site: 'https://synk.im', run: false, json: false, days: null, paths: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--실행') o.run = true;
    else if (a === '--json') o.json = true;
    else if (a === '--site') o.site = String(argv[++i] || '').replace(/\/$/, '');
    else if (a === '--바뀐') {
      o.days = Number(argv[++i]);
      if (!Number.isInteger(o.days) || o.days < 0) throw new Error('--바뀐 뒤에는 0 이상의 날수를 준다');
    } else if (a.startsWith('--')) throw new Error(`모르는 옵션: ${a}`);
    else o.paths.push(a);
  }
  if (!o.paths.length && o.days === null) throw new Error('알릴 경로나 --바뀐 <날수>를 준다');
  return o;
}

/**
 * 공개 저장소(synk-policy)의 파일 경로 가운데 검색에 알릴 쪽의 주소 경로만 고른다.
 * index.html은 폴더 주소로, 다른 .html은 그대로 둔다. 점 · 밑줄로 시작하는 칸(.github, _site 등)과 404.html, 구글 확인 파일은 뺀다.
 */
export function publishedPages(files) {
  const out = new Set();
  for (const f of files || []) {
    const p = String(f || '').replace(/\\/g, '/').replace(/^\/+/, '');
    if (!/\.html?$/i.test(p)) continue;
    const parts = p.split('/');
    if (parts.some((s) => !s || s.startsWith('.') || s.startsWith('_'))) continue;
    const name = parts[parts.length - 1].toLowerCase();
    if (name === '404.html' || /^google[0-9a-f]+\.html$/.test(name)) continue;
    out.add(name === 'index.html' ? `/${parts.slice(0, -1).map((s) => `${s}/`).join('')}` : `/${p}`);
  }
  return [...out];
}

const 기본get = async (u, signal) => {
  const r = await fetch(u, { redirect: 'manual', cache: 'no-store', signal });
  return { status: r.status, text: await r.text(), robots: r.headers.get('x-robots-tag') || '' };
};
const 기본post = (url, body, signal) => fetch(url, { method: 'POST', headers: { 'content-type': 'application/json; charset=utf-8' }, body: JSON.stringify(body), signal })
  .then(async (x) => ({ status: x.status, text: (await x.text()).slice(0, 200) }), (x) => ({ status: 0, text: x.message }));

/**
 * 고른 주소를 살펴보고(--실행이면) 보낸다.
 * 사람이 부른 판(자동 false)은 이름을 댄 쪽이 200이 아니거나 noindex면 문제로 보고 아무것도 보내지 않는다.
 * 자동 판(공개.js가 올린 뒤에 부름)은 그런 쪽과 정규 주소가 자기 자신이 아닌 쪽을 조용히 빼고 나머지만 보낸다. 열쇠 파일이 어긋나면 어느 판이든 보내지 않는다.
 * signal이 끊기면 열려 있던 요청을 그만두고 그 뒤로는 아무것도 보내지 않는다(아직 보내기 전이면 끊긴 까닭을 던진다).
 */
const 색인막음 = (s) => /noindex|(^|,)\s*none\s*(,|$)/i.test(s || '');
export async function notify({ site = 'https://synk.im', urls = [], named = new Set(urls), run = false, auto = false, get = 기본get, post = 기본post, endpoints = ENDPOINTS, signal } = {}) {
  const body = payload(site, urls);
  const problems = [];
  const skipped = [];
  const keyFile = await get(body.keyLocation, signal).catch((e) => ({ status: 0, text: e.message }));
  if (keyFile.status !== 200 || keyFile.text.trim() !== KEY) problems.push(`열쇠 파일이 공개돼 있지 않다: ${body.keyLocation} (${keyFile.status})`);
  const ok = [];
  for (let i = 0; i < body.urlList.length; i += 8) {
    await Promise.all(body.urlList.slice(i, i + 8).map(async (u) => {
      if (signal?.aborted) return;
      const r = await get(u, signal).catch((e) => ({ status: 0, text: e.message }));
      const page = r.status === 200 ? readPage(r.text) : null;
      let canonical = null;
      if (page && page.canonical) { try { canonical = toUrl(site, page.canonical); } catch (_) { canonical = page.canonical; } }
      const why = r.status !== 200 ? String(r.status)
        : 색인막음(page.robots) || 색인막음(r.robots) ? 'noindex'
          : auto && canonical && canonical !== u ? `정규 주소가 ${canonical}` : null;
      if (!why) ok.push(u);
      else if (auto || (why === 'noindex' && !named.has(u))) skipped.push(`${u} — ${why}`);
      else problems.push(`${u} — ${why}`);
    }));
  }
  if (signal?.aborted) throw signal.reason; // 끊긴 조회를 「없는 쪽」으로 적거나 뒤늦게 보내지 않는다
  body.urlList = body.urlList.filter((u) => ok.includes(u));
  const results = [];
  if (run && !problems.length && ok.length) {
    for (const e of endpoints) results.push({ name: e.name, ...(signal?.aborted ? { status: 0, text: '시간이 다 돼 보내지 않음' } : await post(e.url, body, signal)) });
  }
  const failed = problems.length > 0 || results.some((r) => r.status !== 200 && r.status !== 202);
  return { 알릴쪽: body.urlList, 뺀쪽: skipped, 문제: problems, 결과: results, 실패: failed };
}

async function main() {
  const o = parseArgs(process.argv.slice(2));
  const urls = o.paths.map((p) => toUrl(o.site, p));
  const named = new Set(urls);
  if (o.days !== null) {
    const map = await 기본get(`${o.site}/sitemap.xml`);
    if (map.status !== 200) throw new Error(`사이트맵을 못 읽었다(${map.status})`);
    urls.push(...changedSince(readSitemap(map.text), o.days));
  }
  const r = await notify({ site: o.site, urls, named, run: o.run });
  if (o.json) console.log(JSON.stringify({ 알릴쪽: r.알릴쪽, 뺀쪽: r.뺀쪽, 문제: r.문제, 결과: r.결과 }, null, 2));
  else {
    console.log(`알릴 쪽 ${r.알릴쪽.length}개`);
    for (const u of r.알릴쪽) console.log(`  ${u}`);
    for (const s of r.뺀쪽) console.log(`  뺌 ${s}`);
    for (const p of r.문제) console.log(`  ✗ ${p}`);
    for (const x of r.결과) console.log(`${x.name}: ${x.status}${x.text ? ` ${x.text}` : ''}`);
    if (!o.run) console.log(r.문제.length ? '문제를 고친 뒤 --실행한다' : '--실행을 붙이면 보낸다');
  }
  process.exitCode = r.실패 ? 1 : 0;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((e) => { console.error(`[멈춤] ${e.message}`); process.exitCode = 1; });
}
