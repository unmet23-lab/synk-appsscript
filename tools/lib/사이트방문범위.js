'use strict';

const manifestPath = 'site-visit-scope.json';
const sitemapPath = 'sitemap.xml';
const counterPath = 'assets/v10/visit-count.js';
const sitemapNamespace = 'http://www.sitemaps.org/schemas/sitemap/0.9';
const htmlNamespace = 'http://www.w3.org/1999/xhtml';
const folderPath = /^\/(?:[a-z0-9_-]+\/)*$/;
const htmlPath = /^\/(?:[a-z0-9_-]+\/)*[a-z0-9_-]+\.html?$/;
function validRoute(route) {
  return typeof route === 'string' && route.length <= 80 &&
    (folderPath.test(route) || (htmlPath.test(route) && !route.endsWith('/index.html')));
}

function parseScope(bytes) {
  let scope;
  try { scope = JSON.parse(String(bytes)); } catch { throw new Error('방문 측정 범위 JSON을 읽을 수 없습니다.'); }
  if (scope?.version !== 1 || !Array.isArray(scope.measured) || !scope.measured.length || !Array.isArray(scope.excluded)) {
    throw new Error('방문 측정 범위에 version 1과 measured, excluded 경로 목록이 필요합니다.');
  }
  if (scope.retiredMeasured === undefined) scope.retiredMeasured = [];
  if (!Array.isArray(scope.retiredMeasured)) throw new Error('과거 측정 경로는 배열이어야 합니다.');
  const active = new Set();
  for (const route of [...scope.measured, ...scope.excluded]) {
    if (!validRoute(route) || active.has(route)) {
      throw new Error('방문 측정 범위에 중복되거나 올바르지 않은 경로가 있습니다.');
    }
    active.add(route);
  }
  const retired = new Set();
  for (const row of scope.retiredMeasured) {
    const route = row?.path;
    const stop = row?.until;
    if (!validRoute(route) || retired.has(route) || scope.measured.includes(route) ||
        typeof stop !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/.test(stop) || !Number.isFinite(Date.parse(stop)) ||
        new Date(stop).toISOString() !== (stop.includes('.') ? stop : stop.replace('Z', '.000Z'))) {
      throw new Error('과거 측정 경로에 중복 없는 path와 종료 시각 until(UTC)이 필요합니다.');
    }
    retired.add(route);
  }
  return scope;
}

function sitemapRoutes(bytes) {
  const { SaxesParser } = require('saxes');
  const xml = new SaxesParser({ xmlns: true });
  const routes = [];
  const stack = [];
  let location = null, foundUrl = false, startedUrls = false;
  xml.on('doctype', () => { throw new Error('사이트맵에는 DTD를 사용할 수 없습니다.'); });
  xml.on('opentag', tag => {
    if (location !== null) throw new Error('사이트맵 loc에는 주소 텍스트만 들어갑니다.');
    stack.push(tag);
    if (stack.length === 1 && (tag.local !== 'urlset' || tag.uri !== sitemapNamespace)) throw new Error('사이트맵에 표준 urlset이 없습니다.');
    if (stack.length === 2) {
      if (tag.uri && tag.uri !== sitemapNamespace && !startedUrls) return;
      if (tag.local !== 'url' || tag.uri !== sitemapNamespace) throw new Error('사이트맵 urlset에는 url 항목이 필요합니다.');
      startedUrls = true;
      foundUrl = false;
    }
    if (stack.length > 2 && tag.uri === sitemapNamespace && ['url','urlset'].includes(tag.local)) throw new Error('잘못 중첩된 사이트맵 항목입니다.');
    if (tag.local === 'loc' && tag.uri === sitemapNamespace) {
      if (stack.length !== 3 || stack[1].uri !== sitemapNamespace || stack[1].local !== 'url') throw new Error('사이트맵 loc 위치가 올바르지 않습니다.');
      if (foundUrl) throw new Error('사이트맵의 한 항목에 loc가 여러 개입니다.');
      location = '';
    }
  });
  const append = value => { if (location !== null) location += value; };
  xml.on('text', append);
  xml.on('cdata', append);
  xml.on('closetag', tag => {
    if (stack.length === 3 && location !== null && tag.local === 'loc') {
      const url = new URL(location.trim());
      if (url.origin !== 'https://synk.im' || !validRoute(url.pathname) || url.search || url.hash || url.username || url.password) {
        throw new Error('소개 사이트맵에는 synk.im의 표준 페이지 경로가 필요합니다.');
      }
      routes.push(url.pathname); foundUrl = true; location = null;
    }
    if (stack.length === 2 && tag.uri === sitemapNamespace && tag.local === 'url' && !foundUrl) throw new Error('사이트맵 항목에 loc가 없습니다.');
    stack.pop();
  });
  xml.write(String(bytes || '')).close();
  if (!routes.length) throw new Error('방문 측정 범위와 비교할 사이트맵 주소가 없습니다.');
  return routes;
}

// Validate the installation our publisher supports. Static pages do not have to emulate the browser's
// parser timing. An ambiguous reference fails closed. Code inside a separate imported JS file is outside this check.
const standardCounter = /^(?:https:\/\/synk\.im)?\/assets\/v10\/visit-count\.js(?:\?v=[a-zA-Z0-9._-]+)?$/;
function mentionsCounter(value) {
  const normalized = value.replace(/[\t\r\n]/g, '').replace(/%([a-f0-9]{2})/gi, (_, byte) => String.fromCharCode(parseInt(byte, 16)));
  return /visit-count/i.test(normalized);
}
function scriptMentionsCounter(text, scriptType) {
  if (mentionsCounter(text)) return true;
  if (!text.includes('\\')) return false;
  if (['importmap', 'speculationrules', 'application/json', 'application/ld+json'].includes(scriptType)) {
    try { return mentionsCounter(JSON.stringify(JSON.parse(text))); } catch { return true; }
  }
  let found = false;
  try {
    require('acorn').parse(text, {
      ecmaVersion: 'latest', sourceType: scriptType === 'module' ? 'module' : 'script',
      onToken(token) {
        if ((token.type.label === 'string' || token.type.label === 'template') && mentionsCounter(token.value)) found = true;
      },
    });
  } catch { return true; } // Unsupported inline JavaScript with escapes needs an explicit inspection before publication.
  return found;
}
function counterInstallation(html, inspectedTree) {
  const parse = require('parse5').parse;
  const pending = [[inspectedTree || parse(String(html)), false]];
  let hasBase = false, installations = 0, usesRelative = false;
  while (pending.length) {
    const [node, inFrame] = pending.pop();
    const attrs = node.attrs || [];
    if (!inFrame && node.namespaceURI === htmlNamespace && node.tagName === 'base' && attrs.some(a => a.name === 'href')) hasBase = true;
    const srcdoc = node.tagName === 'iframe' && attrs.find(a => a.name === 'srcdoc');
    if (srcdoc) pending.push([parse(srcdoc.value), true]);
    const src = attrs.find(a => a.name === 'src')?.value || '';
    if (node.tagName === 'script' && mentionsCounter(src)) {
      const type = attrs.find(a => a.name === 'type')?.value;
      if (inFrame || node.namespaceURI !== htmlNamespace || type?.toLowerCase() !== 'module' || !standardCounter.test(src) ||
          attrs.some(a => a.name !== 'src' && a.name !== 'type')) return 'ambiguous';
      usesRelative ||= src.startsWith('/');
      installations++;
    } else if (attrs.some(a => {
      // SVG animation can assign a URL later. Examine its values conservatively as well as HTML request attributes.
      const svgValue = node.namespaceURI !== htmlNamespace && ['from', 'to', 'by', 'values'].includes(a.name);
      const urlAttribute = /^(?:src|href|data|action|formaction|on[a-z]+)$/.test(a.name);
      const literalInput = node.namespaceURI === htmlNamespace && node.tagName === 'input' && a.name === 'value';
      if (a.name === 'srcdoc' || literalInput || (a.name === 'href' && a.value.trim().startsWith('#'))) return false;
      return (urlAttribute || svgValue || /^\s*javascript:/i.test(a.value)) && mentionsCounter(a.value);
    })) return 'ambiguous';
    for (const child of node.childNodes || []) {
      if (node.tagName === 'script' && child.nodeName === '#text' && scriptMentionsCounter(child.value, attrs.find(a => a.name === 'type')?.value.toLowerCase())) return 'ambiguous';
      pending.push([child, inFrame]);
    }
  }
  if (installations > 1 || (hasBase && usesRelative)) return 'ambiguous';
  return installations === 1 ? 'installed' : 'absent';
}

// A listed page follows the manifest. A changed unlisted page needs its own explicit decision.
function unclassifiedPage(file, bytes, folderIndex) {
  const html = String(bytes);
  const verification = /^(google|naver)([a-f0-9]+)\.html$/i.exec(file);
  if (verification && html.trim() === verification[1].toLowerCase() + '-site-verification: ' + file) return null;
  const tree = require('parse5').parse(html);
  if (counterInstallation(html, tree) !== 'absent') return '방문 태그를 쓰는 공개 주소에 측정 또는 제외를 정해 주세요. 측정할 때는 measured에 등록해 주세요.';
  const head = tree.childNodes.find(n => n.tagName === 'html')?.childNodes.find(n => n.tagName === 'head');
  for (const node of head?.childNodes || []) {
    if (node.tagName !== 'meta' || node.namespaceURI !== htmlNamespace) continue;
    const attrs = Object.fromEntries(node.attrs.map(a => [a.name, a.value]));
    if (attrs.name === 'synk-visit-scope' && attrs.content === 'excluded') return null;
  }
  if (folderIndex) return '소개 페이지의 공개 주소에 측정 또는 제외를 정해 주세요. 별도 도구는 head의 synk-visit-scope=excluded로 제외할 수 있습니다.';
  return '독립 HTML의 공개 주소를 measured 또는 excluded에 등록하거나, 따로 제외할 때 head에 <meta name="synk-visit-scope" content="excluded">를 써 주세요.';
}
function pageFile(route) {
  return route.endsWith('/') ? route.slice(1) + 'index.html' : route.slice(1);
}
function checkCandidate({ changed, read, previous }) {
  const error = message => ({ 경로: manifestPath, 검사: '방문 측정 범위', 이유: message });
  if (!changed.size || ![...changed.keys()].some(p => p === manifestPath || p === sitemapPath || p === counterPath || /\.html?$/i.test(p))) return [];
  const old = previous(manifestPath);
  const bytes = read(manifestPath);
  // Old deployments and fixture projects had no scope file. Once installed it cannot silently disappear.
  if (!bytes) return old ? [error('공개 방문 측정 범위 파일이 삭제됐습니다.')] : [];
  try {
    const scope = parseScope(bytes);
    const measured = new Set(scope.measured);
    const classified = new Set([...measured, ...scope.excluded]);
    const errors = [];
    if (old && changed.has(manifestPath)) {
      const prev = parseScope(old);
      const retained = new Map(scope.retiredMeasured.map(row => [row.path, row.until]));
      for (const route of [...prev.measured, ...prev.retiredMeasured.map(row => row.path)]) {
        if (!measured.has(route) && !retained.has(route)) errors.push(error(`${route}의 이전 방문 기록을 위해 retiredMeasured에 남겨 주세요.`));
      }
      for (const {path, until} of prev.retiredMeasured) {
        if (retained.has(path) && Date.parse(retained.get(path)) !== Date.parse(until)) {
          errors.push(error(`${path}의 기존 방문 측정 종료 시각을 유지해 주세요.`));
        }
      }
      for (const route of [...prev.measured, ...prev.excluded]) {
        if (!classified.has(route) && read(pageFile(route))) {
          errors.push(error(`${route} 공개 파일이 남아 있습니다. 측정 또는 제외 분류를 유지해 주세요.`));
        }
      }
    }
    const listed = sitemapRoutes(read(sitemapPath));
    for (const route of new Set(listed)) if (!classified.has(route)) errors.push(error(`사이트맵의 ${route}에 측정 또는 제외를 정해 주세요.`));
    const fullCheck = changed.has(manifestPath) || changed.has(sitemapPath) || changed.has(counterPath);
    const routes = fullCheck ? new Set(classified) : new Set();
    for (const [file, diff] of changed) {
      if (!/\.html?$/i.test(file) || file.split('/').some(part => part.startsWith('.'))) continue;
      const folderIndex = /(?:^|\/)index\.html$/.test(file);
      const route = '/' + (folderIndex ? file.slice(0, -'index.html'.length) : file);
      if (classified.has(route)) {
        routes.add(route);
        continue;
      }
      if (!diff.후) continue;
      const html = read(file);
      const reason = unclassifiedPage(file, html, folderIndex);
      if (reason && !validRoute(route)) {
        errors.push(error(`${file} — 측정 또는 제외 분류에 등록하려면 80자 이내의 영문 소문자·숫자·밑줄·붙임표로 공개 주소를 정해 주세요. 도구의 제외는 head에 명시할 수 있습니다.`));
      } else if (reason) errors.push(error(`${file} — ${reason}`));
    }
    if (fullCheck && !read(counterPath)) errors.push(error('방문 수집 스크립트가 없습니다.'));
    for (const route of routes) {
      const file = pageFile(route);
      const html = read(file);
      if (!html) errors.push(error(`방문 측정 범위의 ${route} 공개 파일이 없습니다.`));
      else {
        const shape = counterInstallation(html);
        if (shape === 'ambiguous') errors.push(error(`${route}의 방문 측정 태그가 모호합니다. 표준 module 태그 하나를 사용하거나 제외 페이지에서 참조를 지워 주세요. base가 있으면 https://synk.im 절대주소가 필요합니다.`));
        else if ((shape === 'installed') !== measured.has(route)) errors.push(error(`${route}의 방문 측정 태그와 measured/excluded 분류가 다릅니다.`));
      }
    }
    return errors;
  } catch (e) { return [error(e.message)]; }
}

module.exports = { checkCandidate };
