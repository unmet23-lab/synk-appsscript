// 유학 안내 홈 두 쪽(/study-abroad/, /en/study-abroad/)의 과정 표와 확인일 줄을 저장소 자료로 굽는다.
//   node experiences/synk-home-v2/study-home-bake.mjs                 오늘(한국 날짜) 기준으로 굽는다
//   node experiences/synk-home-v2/study-home-bake.mjs --날 2026-12-16
// 구운 글에는 해까지 적은 날짜만 넣고 남은 날 수는 넣지 않는다. 쪽이 열리면 public/assets/v13/study-home.js가
// /path/app/home-feed.json(앱 공개 묶음이 싣는 자료)으로 지금 값을 다시 그린다. 그래서 확인일만 바뀐 자료 회차 뒤에는
// 다시 굽지 않아도 된다. 등록금, 급수, 접수 날짜, 과정이 바뀌면 study-home.test.mjs가 알리고 이 도구로 다시 굽는다.
// 자료는 tools/prepare-path-app-public.mjs가 home-feed.json을 짓는 것과 같은 함수(homeFeed, programsFor)로 읽는다.
// 두 쪽이 부르는 study-home.css와 study-home.js의 ?v= 꼬리표도 지금 파일의 값으로 맞춘다(lando.css와 같은 꼴, 공개 때 공개 도구가 다시 센다).
import fs from 'node:fs';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../..');
export const PAGES = Object.freeze({ ko: path.join(HERE, 'public/study-abroad/index.html'), en: path.join(HERE, 'public/en/study-abroad/index.html') });
const MODULE = path.join(HERE, 'public/assets/v13/study-home.js');
export const ASSETS = Object.freeze({ css: path.join(HERE, 'public/assets/v13/study-home.css'), js: MODULE });
/** 줄 끝을 CRLF로 맞춘 sha256 앞 12자(handoff.test.mjs가 lando.css에 쓰는 꼴) */
export const tokenOf = (file) => createHash('sha256')
  .update(fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n').replace(/\n/g, '\r\n'), 'utf8').digest('hex').slice(0, 12);
export const TOKEN = /(\/assets\/v13\/study-home\.(css|js)\?v=)[0-9a-f]{12}/g;
/** 쪽이 부르는 study-home.css와 study-home.js의 꼬리표를 바꾼다 */
export const stamp = (html, tokens) => html.replace(TOKEN, (_, head, ext) => head + tokens[ext]);

/** 브라우저 모듈을 저장소 기본 모듈 형식과 상관없이 ES 모듈로 읽는다 */
export const loadStudyHome = () => import(`data:text/javascript;charset=utf-8,${encodeURIComponent(fs.readFileSync(MODULE, 'utf8'))}`);

/** 앱 공개 묶음과 같은 홈 자료 한 장 */
export async function repoFeed() {
  const [{ homeFeed }, { PROGRAMS, programsFor }] = await Promise.all([
    import(pathToFileURL(path.join(REPO, 'experiences/path-app/home-feed.mjs')).href),
    import(pathToFileURL(path.join(REPO, 'experiences/path-app/study-data.mjs')).href),
  ]);
  return homeFeed(programsFor(PROGRAMS, true));
}

export const TBODY = /<tbody id="sh-rows" data-asof="(\d{4}-\d{2}-\d{2})?">[\s\S]*?<\/tbody>/;
export const ASOF = /<p class="sh-tnote" id="sh-asof">[^<]*<\/p>/;
export const todayKst = () => new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10);
/** 그 한국 날짜의 한낮(날짜 셈이 자정 경계에 걸리지 않게) */
export const noonKst = (day) => new Date(day + 'T12:00:00+09:00');

/** 한 쪽의 글에 구운 표와 확인일 줄을 넣는다. 줄 끝은 그 파일의 꼴을 따른다 */
export function bake(html, H, feed, lang, day) {
  if (!TBODY.test(html) || !ASOF.test(html)) throw new Error('구울 자리(<tbody id="sh-rows" data-asof>, <p class="sh-tnote" id="sh-asof">)를 찾지 못했습니다');
  if (!H.isDay(day)) throw new Error('날짜는 2026-12-16 꼴의 실제 달력 날짜로 줍니다');
  const eol = html.includes('\r\n') ? '\r\n' : '\n';
  const pad = /^([ \t]*)<tbody id="sh-rows"/m.exec(html)?.[1] ?? '';
  const now = noonKst(day);
  const rows = H.sortRows(feed.programs.map((r) => H.resolve(r, lang)), now).map((p) => pad + '  ' + H.rowHtml(p, lang, now, false));
  const date = H.fill(H.TEXT[lang].date, { date: H.dayText(feed.oldest, lang, true) });
  return html
    .replace(TBODY, () => `<tbody id="sh-rows" data-asof="${day}">${eol}${rows.join(eol)}${eol}${pad}</tbody>`)
    .replace(ASOF, () => `<p class="sh-tnote" id="sh-asof">${H.esc(date)}</p>`);
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  const i = process.argv.indexOf('--날');
  const day = i > 0 ? process.argv[i + 1] : todayKst();
  const [H, feed] = await Promise.all([loadStudyHome(), repoFeed()]);
  if (!H.readFeed(feed)) throw new Error('저장소 자료가 홈 자료 꼴(study-home.js readFeed)에 맞지 않습니다');
  const tokens = { css: tokenOf(ASSETS.css), js: tokenOf(ASSETS.js) };
  for (const [lang, file] of Object.entries(PAGES)) {
    const before = fs.readFileSync(file, 'utf8');
    const after = stamp(bake(before, H, feed, lang, day), tokens);
    if (after !== before) fs.writeFileSync(file, after);
    console.log(`${path.relative(REPO, file)}: ${feed.programs.length}과정, ${day} 기준, 확인일 ${feed.oldest}, css ${tokens.css}, js ${tokens.js}${after === before ? ' (바뀐 것 없음)' : ''}`);
  }
}
