#!/usr/bin/env node
'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {randomUUID} = require('node:crypto');
const {pathToFileURL} = require('node:url');
const {renderCaseBook} = require('./lib/pulse-case-sheet.cjs');

const marketing = path.resolve(__dirname, '../docs/마케팅');
const gallery = path.join(marketing, 'PULSE_포트폴리오_제작준비_20261012/진열/작품.json');
const filmsModule = path.join(marketing, '온라인마케팅지도/engagement/company/public/pulse-app/films-view.mjs');
const requestModule = path.join(path.dirname(filmsModule), 'request-data.mjs');
const archive = path.join(os.homedir(), 'Documents/SYNK-보관함');
const output = path.join(archive, '홍보/PULSE 영업 사례집.html');
const publicApp = 'https://workspace.synk.im/pulse-app/';
const word = value => typeof value === 'string' && value.trim().length > 0;
const hasWords = value => Array.isArray(value) && value.length > 0 && value.every(word);

// 작품 소개나 검색어가 증빙 확인을 거치지 않은 수상 이력을 대신 싣지 않게 한다.
const awardWords = /당선|선정작|선정되|최종\s*선정|입상|수상(?:작|자|했|한|하|을|\s|$)|상을\s*받|본선\s*진출|최우수상|우수상|장려상/;

function verifiedAward(work, film, ledger, applications) {
  const award = work.sales.award;
  if (!award) return null;
  const {claim, basis, ledgerHeading, contest, sourceUrl} = award;
  if (![claim, basis, ledgerHeading, contest, film.title].every(word) || !Array.isArray(applications)) return null;
  const matches = applications.filter(item => typeof item?.name === 'string' && item.name.includes(contest));
  if (matches.length !== 1 || matches[0].stage !== '선정') return null;
  if (!ledgerHeading.includes(film.title)) return null;

  const sections = ledger.split(/^#{1,6}\s+/m).filter(section => section.split(/\r?\n/, 1)[0].trim() === ledgerHeading);
  if (sections.length !== 1) return null;
  const lines = sections[0].split(/\r?\n/);
  const field = name => lines.find(line => line.startsWith('| ' + name + ' |'))?.split('|')[2]?.trim() || '';
  const publicClaim = field('공개 이력에 쓰는 말');
  if (!field('공모').includes(contest) || !publicClaim.includes(claim) || !publicClaim.includes(film.title) || !field('결과').includes(basis)) return null;
  // 사무국 자료는 장부에 두고, 공개 작품 페이지나 대표의 공개 이력만 연결한다.
  const isPublicSource = sourceUrl === 'https://synk.im/founder/#career' || /^https:\/\/synk\.im\/pulse\/(?:#[-\w]+)?$/.test(sourceUrl || '');
  return {claim, basis, sourceUrl: isPublicSource ? sourceUrl : undefined};
}

async function loadPublicMedia(film) {
  const mediaUrl = (src, extension) => {
    if (!new RegExp('^\\./assets/films/[a-zA-Z0-9_-]+\\.' + extension + '$').test(src)) {
      throw new Error('고객 앱 공개 미디어 주소를 확인해야 합니다.');
    }
    return new URL(src, publicApp).href;
  };
  const workUrl = mediaUrl(film.full?.src, 'mp4');
  const stillUrl = mediaUrl(film.poster, 'webp');
  const get = (url, headers) => fetch(url, {headers, redirect: 'error', signal: AbortSignal.timeout(15000)});
  const video = await get(workUrl, {Range: 'bytes=0-31'});
  try {
    if (!video.ok || !/^video\/mp4\b/i.test(video.headers.get('content-type') || '')) throw new Error('공개 본편을 열 수 없습니다.');
    const reader = video.body.getReader();
    try {
      let prefix = Buffer.alloc(0);
      while (prefix.length < 12) {
        const {value, done} = await reader.read();
        if (done) break;
        prefix = Buffer.concat([prefix, value.subarray(0, 12 - prefix.length)]);
      }
      if (prefix.toString('ascii', 4, 8) !== 'ftyp') throw new Error('본편 응답이 MP4가 아닙니다.');
    } finally {
      reader.releaseLock();
    }
  } finally {
    await video.body?.cancel();
  }
  const poster = await get(stillUrl);
  const maxBytes = 4 * 1024 * 1024;
  try {
    if (poster.status !== 200 || !/^image\/webp\b/i.test(poster.headers.get('content-type') || '')) throw new Error('공개 대표 컷을 열 수 없습니다.');
    const chunks = [];
    let size = 0;
    for await (const chunk of poster.body) {
      size += chunk.length;
      if (size > maxBytes) throw new Error('대표 컷이 4MB를 넘습니다.');
      chunks.push(chunk);
    }
    const bytes = Buffer.concat(chunks);
    if (bytes.toString('ascii', 0, 4) !== 'RIFF' || bytes.toString('ascii', 8, 12) !== 'WEBP' ||
        bytes.length < 20 || bytes.readUInt32LE(4) + 8 !== bytes.length) throw new Error('대표 컷 응답이 완전한 WebP가 아닙니다.');
    return {workUrl, posterUrl: 'data:image/webp;base64,' + bytes.toString('base64')};
  } finally {
    if (!poster.bodyUsed) await poster.body?.cancel();
  }
}

// 의뢰인이 선택한 이름과 직원이 보는 요약 문구는 같은 선택 ID에 연결돼 있다.
function requestAliases(work, requestData, issues) {
  const aliases = new Set();
  const {requestKind, requestWin} = work.sales;
  if (requestKind) {
    const kind = requestData?.KINDS?.find(option => option.id === requestKind);
    if (kind) {
      aliases.add(kind.label);
      for (const group of requestData.GROUPS || []) {
        if (group.kinds?.includes(requestKind)) aliases.add(group.label);
      }
    } else issues.push(work.key + ' — 의뢰서의 업종 항목을 확인하세요.');
  }
  if (requestWin) {
    const win = requestData?.WIN?.find(option => option.id === requestWin);
    const feel = requestData?.FEEL_LABELS?.[requestWin];
    if (win && feel) {
      aliases.add(win.label);
      aliases.add(feel);
    } else issues.push(work.key + ' — 의뢰서의 느낌 항목을 확인하세요.');
  }
  return [...aliases];
}

async function buildCards({catalog, films, ledger, applications, requestData, loadMedia = loadPublicMedia}) {
  const cards = [];
  const issues = [];
  if (!Array.isArray(catalog?.works) || !Array.isArray(catalog.down) || !Array.isArray(films)) {
    return {cards, issues: ['진열 목록을 읽을 수 없습니다. 공개 범위를 확인하세요.']};
  }
  const withdrawn = new Set(catalog.down.flatMap(work => [work?.key, work?.appId]).filter(word));
  for (const work of catalog.works) {
    try {
      const {key, appId, title, alt, sales} = work;
      if (![key, appId].every(id => /^[a-z0-9][a-z0-9_-]*$/i.test(id || '')) || ![title, alt, work.final].every(word)) {
        throw new Error('작품 식별자·제목·대표 컷 설명·완성본을 확인하세요.');
      }
      if (withdrawn.has(key) || withdrawn.has(appId) || catalog.works.some(other => other !== work && (key === other?.key || appId === other?.appId))) {
        throw new Error('공개 목록과 내림 또는 중복 기록이 겹칩니다.');
      }
      const matches = films.filter(film => film.id === appId);
      if (matches.length !== 1 || !matches[0].full?.src || !matches[0].poster) throw new Error('고객 앱의 완성작과 본편·대표 컷을 확인하세요.');
      const film = matches[0];
      if (!word(film.title) || !title.includes(film.title)) throw new Error('진열 작품과 고객 앱 본편의 제목이 다릅니다.');
      if (!hasWords(sales?.industries) || !hasWords(sales.moods) || !hasWords(sales.sentences) ||
          sales.sentences.length !== 2 || !sales.sentences.every(s => !/[.!?。！？](?:\s|$)/u.test(s.trim().slice(0, -1)) && /[.!?。！？]$/u.test(s.trim()))) {
        throw new Error('업종·분위기·실제 작업 두 문장이 필요합니다.');
      }
      const {industries, moods, sentences} = sales;
      if ([title, alt, ...industries, ...moods, ...sentences].some(value => awardWords.test(value))) {
        throw new Error('수상 이력은 증빙을 확인하는 수상 칸으로 옮기세요.');
      }
      const media = await loadMedia(film);
      const award = verifiedAward(work, film, ledger || '', applications || []);
      if (sales.award && !award) issues.push(key + ' — 수상 근거가 일치하지 않아 당선·수상 표기를 뺐습니다.');
      const aliases = requestAliases(work, requestData, issues);
      cards.push({key, title, alt, industries, moods, sentences, aliases, ...media, ...(award && {award})});
    } catch (error) {
      issues.push((work?.key || '작품') + ' — ' + error.message);
    }
  }
  return {cards, issues};
}

// 공개 장부의 작품 목록과 별개로, 비공개 증빙이 없으면 수상 표기만 빼고 나머지 카드는 만든다.
function readText(file, source = false) {
  try { return fs.readFileSync(file, 'utf8'); } catch (err) {
    if (err.code === 'ENOENT' || (source && ['EACCES', 'EPERM'].includes(err.code))) return '';
    throw err;
  }
}

function parseJson(text) {
  try { return JSON.parse(text); } catch { return null; }
}

function snapshot() {
  return [gallery, filmsModule, path.join(archive, '지원사업/수상_당선_장부.md'),
    path.join(archive, '지원사업/신청현황.json'), requestModule].map(file => readText(file, true));
}

function saveBook(html) {
  if (readText(output) === html) return false;
  fs.mkdirSync(path.dirname(output), {recursive: true});
  const temp = output + '.' + randomUUID() + '.tmp';
  try {
    fs.writeFileSync(temp, html, {flag: 'wx'});
    fs.renameSync(temp, output);
  } finally {
    fs.rmSync(temp, {force: true});
  }
  return true;
}

async function main() {
  const sources = snapshot();
  const [catalog, filmSource, ledger, applications] = sources;
  let films;
  if (filmSource) {
    try { films = (await import(pathToFileURL(filmsModule))).FINISHED_FILMS; }
    catch { /* 완성작 모듈을 읽지 못하면 아래에서 공개 범위 미확인으로 처리한다. */ }
  }
  // 의뢰서가 바뀌어 용어를 읽을 수 없어도 확인된 작품과 증빙은 계속 쓸 수 있다.
  const requestData = await import(pathToFileURL(requestModule)).catch(() => undefined);
  const {cards, issues} = await buildCards({catalog: parseJson(catalog), films, ledger, applications: parseJson(applications)?.items, requestData});
  const html = renderCaseBook(cards);
  if (snapshot().some((value, index) => value !== sources[index])) throw new Error('갱신 중 원문이 바뀌었습니다. 다시 실행하세요.');
  const changed = saveBook(html);
  console.log((changed ? '갱신' : '같은 판') + ' · ' + cards.length + '편 · 수상 근거 ' + cards.filter(c => c.award).length + '편\n' + output);
  for (const issue of issues) console.error(issue);
  if (issues.length) process.exitCode = 1;
}

if (require.main === module) main().catch(error => { console.error(error.message); process.exitCode = 1; });
module.exports = {buildCards, loadPublicMedia};
