// The hub suggests a game by the ability, difficulty and response format it names. Each of
// those cells must exist among that game's real items, or its "unseen" state could never
// change and the hub would keep suggesting the same game for a reason it cannot meet.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const here = new URL('./', import.meta.url), games = new URL('../', here);
const source = fs.readFileSync(new URL('app.js', here), 'utf8');
const block = source.match(/const catalog = (\[[\s\S]*?\n\]);/);
const catalog = vm.runInNewContext(block[1]);

async function cells() {
  const found = { racing: new Set(), rhythm: new Set(), order: new Set(), entry: new Set(), story: new Set(), slice: new Set(), rally: new Set() };
  const metas = { racing: [], rhythm: [], order: [], entry: [], story: [], slice: [], rally: [] };
  Object.defineProperty(found, 'metas', { value: metas });
  const add = (game, m) => { found[game].add(`${m.skillId}|${m.difficulty}|${m.responseFormat}`); metas[game].push(m); };
  const racing = await import(new URL('korean-racing/personalization.js', games));
  const { CAMPAIGN } = await import(new URL('korean-racing/campaign.js', games));
  for (const stage of CAMPAIGN) for (const item of stage.items) add('racing', racing.racingItem(item));
  add('racing', racing.racingItem({ answer: 'w0001', mode: 'listen' }));
  const rhythm = await import(new URL('korean-rhythm/personalization.mjs', games));
  const { TRACKS } = await import(new URL('korean-rhythm/core.mjs', games));
  for (const track of TRACKS) track.questions.forEach((q, i) => add('rhythm', rhythm.rhythmItem(track.id, { id: `q${i}`, sourceIndex: i, variant: 0 })));
  const order = await import(new URL('order-rush/learning.mjs', games)), orders = await import(new URL('order-rush/core.mjs', games));
  for (const o of [...orders.ORDERS, ...orders.REVIEW]) add('order', order.orderMetadata(o));
  const entry = await import(new URL('entry-check/learning.mjs', games)), venues = await import(new URL('entry-check/content.mjs', games));
  // The hub opens free practice, whose real ranking path excludes confirmation-only guests.
  // Those guests need an earlier wrong/helped answer or an explicit WORLD assignment;
  // they cannot keep this entry "unseen" after its ordinary first tries are spent.
  for (const venue of venues.VENUES) {
    let offered = null;
    entry.rankCases({ recommend(candidates) { offered = candidates; return { status: 'unavailable' }; } }, venue.cases);
    assert.ok(offered?.length, `${venue.id}: free-shift ranking offers no guests`);
    for (const candidate of offered) add('entry', { ...candidate, skillId: candidate.skillIds[0] });
  }
  const story = await import(new URL('story-classroom/learning.mjs', games)), episode = await import(new URL('story-classroom/story.mjs', games));
  const E = episode.EPISODE || episode.default?.EPISODE;
  for (const m of [...E.acts.flatMap(a => a.missions), ...E.review]) add('story', { responseFormat: 'action', ...story.missionMetadata(m) });
  const slice = await import(new URL('blank-slice/learning.mjs', games)), sentences = await import(new URL('blank-slice/content.mjs', games));
  for (const item of sentences.ITEMS) add('slice', slice.itemMetadata(item));
  const rally = await import(new URL('talk-rally/learning.mjs', games)), lines = await import(new URL('talk-rally/content.mjs', games));
  for (const item of lines.ITEMS) add('rally', rally.itemMetadata(item));
  return found;
}
const GAME = { 'racing-reading': 'racing', 'racing-listening': 'racing', order: 'order', rhythm: 'rhythm', 'reading-entry-check': 'entry', 'reading-story-classroom': 'story', 'reading-blank-slice': 'slice', 'talk-rally': 'rally' };

test('every ability the hub names exists in its game at that difficulty and response format', async () => {
  const found = await cells();
  for (const entry of catalog) {
    const game = GAME[entry.id];
    assert.ok(game, `unknown catalog entry ${entry.id}`);
    for (const skillId of entry.skillIds) {
      const cell = `${skillId}|${entry.difficulty}|${entry.responseFormat}`;
      assert.ok(found[game].has(cell), `${entry.id}: ${cell} is not among ${game}'s items`);
    }
  }
});

// Each entry also names the first-try item families its free practice has in those cells. Once all were presented the game
// can give no new first try there, so Core puts the entry behind those that still can (learning.js).
// Through JSON: values made in the vm context have that context's prototypes.
const families = JSON.parse(JSON.stringify(vm.runInNewContext(`(${source.match(/const families = (\{[\s\S]*?\n\});/)[1]})`)));
test('each entry names exactly the item families its game has in those cells', async () => {
  const found = await cells();
  assert.deepEqual(Object.keys(families).sort(), Array.from(catalog, e => e.id).sort());
  for (const entry of catalog) {
    const expected = [...new Set(found.metas[GAME[entry.id]].filter(m => entry.skillIds.includes(m.skillId) && m.difficulty === entry.difficulty
      && (m.responseFormat || 'unknown') === entry.responseFormat && m.modality === entry.modality).map(m => m.familyKey || m.itemKey))];
    assert.ok(expected.length, entry.id);
    assert.deepEqual(families[entry.id], expected, `${entry.id}: families differ from the game's items; rerun the generator or update the list`);
  }
});

test('a game spent in that cell goes behind one that can still give a first try', async () => {
  const { createRequire } = await import('node:module');
  const require = createRequire(import.meta.url);
  const { createGame } = require('../../atlas/game-learning.js'), { createMap } = require('../../strata/index.js');
  const map = createMap(require('../../strata/topik-i.js').topikMap());
  let t = Date.parse('2026-10-03T09:00:00Z'); const store = new Map();
  const coach = createGame({ gameId: 'learning-hub', map, storage: { getItem: k => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) }, clock: () => new Date(t += 60000).toISOString() });
  const entries = catalog.map(entry => ({ ...entry, familyKeys: families[entry.id] }));
  // Two misses on the story's reading cell: without families the hub would keep sending the person there.
  const story = await import(new URL('story-classroom/learning.mjs', games)), episode = await import(new URL('story-classroom/story.mjs', games));
  const missions = [...episode.EPISODE.acts.flatMap(a => a.missions), ...episode.EPISODE.review].map(m => story.missionMetadata(m))
    .filter(m => families['reading-story-classroom'].includes(m.familyKey || m.itemKey));
  for (const m of missions) coach.answer(coach.present(m), { correct: false, assessable: true });
  const spent = coach.recommend(entries, { audioAvailable: true });
  assert.notEqual(spent.selected.id, 'reading-story-classroom', 'every family of that cell was presented: another entry first');
  assert.ok(spent.alternatives.some(e => e.id === 'reading-story-classroom'), 'still available when chosen');
});

test('unseen confirmation-only guests do not keep a spent free entry shift ahead of fresh practice', async () => {
  const { createRequire } = await import('node:module');
  const require = createRequire(import.meta.url);
  const { createGame } = require('../../atlas/game-learning.js'), { createMap } = require('../../strata/index.js');
  const entry = await import(new URL('entry-check/learning.mjs', games)), { VENUES } = await import(new URL('entry-check/content.mjs', games));
  const map = createMap(require('../../strata/topik-i.js').topikMap());
  let t = Date.parse('2026-10-09T09:00:00Z'); const store = new Map();
  const coach = createGame({ gameId: 'learning-hub', map, storage: { getItem: k => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) }, clock: () => new Date(t += 60000).toISOString() });
  // Since 10-21 the entry check is a difficulty-2 cell (language difficulty), and Core puts a simpler cell first anyway
  // (readyForHarder). The fresh practice it is compared with is therefore the blank-slice sentences of the same difficulty.
  const slice = await import(new URL('blank-slice/learning.mjs', games)), { ITEMS: SENTENCES } = await import(new URL('blank-slice/content.mjs', games));
  const blank = catalog.find(e => e.id === 'reading-blank-slice'), hub = catalog.find(e => e.id === 'reading-entry-check');
  const hard = SENTENCES.map(slice.itemMetadata).filter(m => m.difficulty === hub.difficulty && blank.skillIds.includes(m.skillId));
  const entries = [{ ...hub, familyKeys: families[hub.id] },
    { ...blank, difficulty: hub.difficulty, skillIds: [...new Set(hard.map(m => m.skillId))], familyKeys: hard.map(m => m.familyKey) }];
  assert.ok(hard.length, 'blank slice has sentences in the entry check difficulty');
  const hubEntry = entries[0];
  // The cell is Core's (entry-check/learning.mjs caseMetadata): since 10-21 its difficulty is the language difficulty, not the authored game stage.
  const inCell = c => hubEntry.skillIds.includes(c.skill) && entry.caseMetadata(c).difficulty === hubEntry.difficulty;
  const ordinary = VENUES.flatMap(v => v.cases).filter(c => !c.followupOnly && inCell(c));
  const confirmations = VENUES.flatMap(v => v.cases).filter(c => c.followupOnly && inCell(c));
  assert.ok(confirmations.length, 'the fixture must retain confirmation-only guests in this cell');
  coach.answer(coach.present(entry.caseMetadata(ordinary[0])), { correct: false, assessable: true });
  assert.equal(coach.recommend(entries, { audioAvailable: true }).selected.id, 'reading-entry-check', 'an error can still lead to ordinary new guests');
  for (const c of ordinary.slice(1)) coach.answer(coach.present(entry.caseMetadata(c)), { correct: false, assessable: true });
  assert.ok(confirmations.every(c => coach.exposure(entry.caseMetadata(c)).seen === false), 'confirmation-only guests remain unseen');
  const spent = coach.recommend(entries, { audioAvailable: true });
  assert.equal(spent.selected.id, 'reading-blank-slice', 'all ordinary first tries were presented, so offer fresh practice');
  assert.ok(spent.alternatives.some(e => e.id === 'reading-entry-check'), 'the spent free shift remains selectable');
});

// 2026-11-04: Fix the Spaceship was taken down. The hub and its shop page no longer lead to it or borrow its pictures.
test('the hub does not lead to the taken-down spaceship game or use its pictures', () => {
  for (const name of ['index.html', 'collection.html', 'collection-page.js', 'beginner-cards.css']) {
    assert.doesNotMatch(fs.readFileSync(new URL(name, here), 'utf8'), /spaceship|우주선|별지도|art-ship/i, name);
  }
  assert.ok(fs.existsSync(new URL('assets/mongle-smile.webp', here)), 'the order card keeps its own picture');
});

// 2026-12-25: the first comments of old posts still lead here. Only a visit that clearly came from one of those apps goes on
// to the new start page. Our own pages, the account frame and the PC app must keep opening this page as it is.
test('only a visit that clearly came from an old post goes on to the new start page', () => {
  const arrival = fs.readFileSync(new URL('arrival.js', here), 'utf8'), next = 'https://synk.im/level/?from=learning-hub';
  const arrive = ({ host = 'synk.im', search = '', referrer = '', pages = 1, framed = false, app = {}, agent = 'Mozilla/5.0 Chrome/148.0.0.0 Mobile Safari/537.36' }) => {
    const line = { hidden: true }, moved = [], tags = [], window = { ...app };
    window.top = framed ? {} : window;
    vm.runInNewContext(arrival, { window, URLSearchParams, navigator: { userAgent: agent }, history: { length: pages },
      document: { referrer, getElementById: () => line, createElement: () => ({}), head: { append: tag => tags.push(`${tag.name}=${tag.content}`) } },
      location: { hostname: host, search, replace: url => moved.push(url) } });
    assert.deepEqual(tags, moved.length ? ['referrer=no-referrer'] : [], 'the new page counts a visit without a synk.im referrer as one person');
    return moved.length ? moved.join() : line.hidden ? 'as it was' : 'line';
  };
  const expect = (result, visits) => { for (const visit of visits) assert.equal(arrive(visit), result, JSON.stringify(visit)); };
  expect(next, ['https://l.facebook.com/', 'https://m.facebook.com/', 'https://l.instagram.com/', 'https://www.tiktok.com/', 'https://www.youtube.com/',
    'android-app://com.facebook.katana/', 'android-app://com.google.android.youtube/'].map(referrer => ({ referrer })));
  expect(next, ['?fbclid=x', '?a=1&fbclid=x', '?from=lab-facebook', '?from=lab-instagram', '?from=lab-tiktok', '?from=lab-youtube&x=1'].map(search => ({ search })));
  expect('line', [{}, { referrer: 'https://www.google.com/' }, { referrer: 'https://www.google.com/', pages: 3 }, { referrer: 'https://notfacebook.com/' }, { referrer: 'https://facebook.com.example/' }, { search: '?from=lab' }]);
  const post = { referrer: 'https://l.facebook.com/', search: '?fbclid=x' };
  // The account page sends no referrer and opens this page in the same tab, so only the page behind it tells.
  expect('as it was', [{ pages: 2 }, { referrer: 'https://synk.im/try/word-magic/' }, { ...post, referrer: 'https://synk.im/account/client.html' }, { referrer: 'https://workspace.synk.im/' },
    { ...post, framed: true }, { ...post, app: { synkProduct: {} } }, { ...post, app: { synkDesktop: {} } }, { ...post, agent: 'Mozilla/5.0 SYNKWorld/0.4.35 Electron/44.5.1' }, { ...post, host: '127.0.0.1' }]);
  const page = fs.readFileSync(new URL('index.html', here), 'utf8');
  assert.match(page, /<div id="new-start" hidden><a class="account-link"[^>]* referrerpolicy="no-referrer" href="https:\/\/synk\.im\/level\/\?from=learning-hub">/);
  assert.doesNotMatch(page, /<script(?![^>]*\bsrc=)/, 'the PC app blocks inline scripts on this page');
  assert.equal(page.match(/<script src="([^"?]*)/)[1], '/learning-hub/arrival.js', 'the move does not wait for the learning bundle');
});
