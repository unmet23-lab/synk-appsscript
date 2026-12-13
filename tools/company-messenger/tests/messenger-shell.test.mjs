// 메신저 틀(2026-11-06 새 판): 목록 하나(대화방 · 사람) + 대화 머리 한 줄 + 오른쪽 칸 하나. 위 막대 · 칸 탭 · 대화/파일/고정 탭은 없다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { NAV_GROUPS, shellHtml, THEME_KEY, installThemeSync, readStoredTheme } from '../public/messenger-shell.js';

const helpers = {
  icon: name => `<svg data-icon="${name}"></svg>`,
  esc: value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])),
  avatar: user => `<span class="avatar">${user.name.slice(0, 1)}</span>`,
  initials: name => [...(name || '?')].slice(0, 2).join(''),
};
const view = overrides => ({ embedded: false, workspaceName: 'SYNK <검수>', user: { name: '유호 & 팀', role: 'owner' }, platformEntry: '<a class="platform-entry" href="https://synk.im/">SYNK 플랫폼</a>', uploadDestination: '새 파일은 이 PC에 저장', fileLimit: '100.0 MB', ...overrides });
const between = (html, start, end) => { const from = html.indexOf(start); assert.ok(from >= 0, start); return html.slice(from, html.indexOf(end, from)); };
// Elements app.js wires or fills after the shell is drawn.
const WIRED = ['sidebar', 'room-filter', 'clear-room-filter', 'mobile-menu', 'create-channel', 'new-dm', 'new-conversation', 'new-menu', 'deleted-projects', 'personal-bell', 'personal-unread', 'room-info', 'global-search', 'workspace-settings', 'employee-search', 'directory-team', 'employee-directory', 'directory-back', 'directory-count', 'directory-list', 'composer-form', 'composer-input', 'mention-picker', 'compose-extras', 'attach-file', 'file-input', 'composer-emoji', 'composer-mention', 'reply-context', 'upload-queue', 'message-list', 'message-scroll', 'pins-view', 'files-view', 'jump-latest', 'chat-area', 'drop-overlay', 'send-message', 'composer-status', 'channel-title', 'channel-sub', 'connection', 'dm-nav', 'channel-nav', 'unread-empty', 'room-filter-empty', 'nav-unread-count', 'channel-write-notice', 'drawer', 'conversation-panel', 'message-menu', 'message-sheet'];
const RETIRED = ['chat-category-tabs', 'mobile-scrim', 'channel-members', 'channel-notifications', 'tab-chat', 'tab-files', 'tab-pins', 'composer-storage', 'channel-about', 'breadcrumb-type', 'member-number', 'self-nav', 'team-nav', 'project-participation', 'channel-search'];

for (const embedded of [false, true]) {
  test(`${embedded ? 'the workspace-embedded' : 'the standalone'} shell has each wired element exactly once and no retired control`, () => {
    const html = shellHtml(view({ embedded }), helpers);
    for (const id of WIRED) assert.equal(html.split(`id="${id}"`).length - 1, 1, id);
    for (const id of RETIRED) assert.ok(!html.includes(`id="${id}"`), id);
    const ids = [...html.matchAll(/\bid="([^"]+)"/g)].map(match => match[1]);
    assert.equal(new Set(ids).size, ids.length, 'ids are unique');
    for (const [, target] of html.matchAll(/aria-controls="([^"]+)"/g)) assert.ok(ids.includes(target), `aria-controls ${target} points at a real element`);
    assert.ok(!html.includes('messenger-topbar') && !html.includes('data-chat-category'), 'no top bar and no category tabs');
  });
}

test('one list: the rooms group comes before people, and deleted rooms are the last row of the rooms group', () => {
  const html = shellHtml(view(), helpers), list = between(html, '<aside class="sidebar"', '</aside>');
  assert.deepEqual(NAV_GROUPS.map(([key]) => key), ['rooms', 'people']);
  assert.ok(list.indexOf('data-nav-group="rooms"') < list.indexOf('data-nav-group="people"'));
  const rooms = between(list, 'data-nav-group="rooms"', 'data-nav-group="people"');
  assert.ok(rooms.indexOf('id="channel-nav"') < rooms.indexOf('id="deleted-projects"'));
  assert.match(rooms, /id="create-channel"/);assert.match(between(list, 'data-nav-group="people"', '</section>'), /id="new-dm"/);
  assert.ok(list.indexOf('id="room-filter"') < list.indexOf('data-nav-filter="all"'), 'finder above the 전체 · 안 읽음 filter');
});

test('the standalone page keeps its platform link in the list head; inside the company workspace the rail already has it', () => {
  const standalone = shellHtml(view(), helpers), embedded = shellHtml(view({ embedded: true }), helpers);
  const tools = between(standalone, 'class="list-tools"', '</div>');
  assert.ok(tools.includes('class="platform-entry"') && tools.includes('id="global-search"'), 'both live in the list head tools');
  assert.ok(tools.indexOf('class="platform-entry"') < tools.indexOf('id="global-search"'));
  assert.ok(!embedded.includes('platform-entry'));
});

test('the conversation head is one line: title, scope, then the bell and room info', () => {
  const html = shellHtml(view({ embedded: true }), helpers), head = between(html, '<header class="main-header"', '</header>');
  assert.ok(head.indexOf('id="channel-title"') < head.indexOf('id="channel-sub"'));
  const actions = between(head, 'class="header-actions"', '</div>');
  assert.ok(actions.indexOf('id="personal-bell"') < actions.indexOf('id="room-info"'));
  assert.match(actions, /id="personal-bell"[^>]*aria-label="알림 · 나중에 보기 · 결정"/);
  assert.ok(!head.includes('header-breadcrumb') && !head.includes('channel-bar'));
});

test('the composer starts as one accessible, locked line with no Enter or storage hint lines', () => {
  const html = shellHtml(view({ user: { name: '<b>크루</b>', role: 'member' } }), helpers);
  assert.match(html, /<textarea id="composer-input"[^>]* rows="1"[^>]* aria-controls="mention-picker" aria-autocomplete="list" aria-expanded="false" aria-describedby="composer-status">/);
  assert.match(html, /<button class="send-button" type="submit" id="send-message" aria-label="보내기" disabled>/);
  const box = between(html, 'class="composer-box"', '</div>');
  assert.ok(box.indexOf('id="attach-file"') < box.indexOf('id="composer-input"') && box.indexOf('id="composer-emoji"') < box.indexOf('id="send-message"'));
  assert.ok(!html.includes('Enter로 전송') && !html.includes('composer-footnote'));
  assert.match(html, /<p class="composer-status" id="composer-status" aria-live="polite">/);
  assert.ok(html.includes('파일당 최대 100.0 MB · 새 파일은 이 PC에 저장'), 'the storage note only appears while dragging files');
});

// 바탕 색(12-06 유호님 「메신저도 검정」): 워크스페이스가 이 기기에 남긴 값을 먼저 읽고, 같은 출처의 알림과 다른 탭의 저장소 변화만 따라간다
function themeWindow(stored, { origin = 'https://synk.test', storageThrows = false } = {}) {
  const listeners = {}, dataset = {};
  const win = {
    location: { origin },
    document: { documentElement: { dataset } },
    addEventListener: (type, fn) => { (listeners[type] ||= []).push(fn); },
    emit: (type, event) => { for (const fn of listeners[type] || []) fn(event); },
  };
  Object.defineProperty(win, 'localStorage', { get() { if (storageThrows) throw new Error('blocked'); return { getItem: key => (key === THEME_KEY ? stored : null) }; } });
  return { win, dataset };
}

test('the messenger starts in the theme the workspace stored on this device, and falls back to night', () => {
  assert.equal(THEME_KEY, 'synk.workspace.lobby-theme', 'the same key workspace-theme.js writes');
  // 12-13부터 기본은 검정 판이다. 흰 판을 고른 사람(paper, 옛 기기의 yellow)만 흰 판으로 연다(workspace-theme.js pick과 같은 규칙)
  for (const [stored, expected] of [['night', 'night'], ['paper', 'paper'], ['yellow', 'paper'], [null, 'night'], ['', 'night'], ['sepia', 'night']]) {
    const { win, dataset } = themeWindow(stored);
    installThemeSync(win);
    assert.equal(dataset.lobbyTheme, expected, String(stored));
  }
  const blocked = themeWindow('night', { storageThrows: true });
  installThemeSync(blocked.win);
  assert.equal(blocked.dataset.lobbyTheme, 'night', 'a blocked storage quietly opens on night');
  const blockedPaper = themeWindow('paper', { storageThrows: true });
  installThemeSync(blockedPaper.win);
  assert.equal(blockedPaper.dataset.lobbyTheme, 'night', 'a stored paper that cannot be read is not guessed');
  assert.equal(readStoredTheme({ getItem() { throw new Error('nope'); } }), 'night');
  assert.equal(readStoredTheme(null), 'night');
});

test('a same-origin workspace message switches the theme at once; other origins and other messages are ignored', () => {
  const { win, dataset } = themeWindow('paper');
  installThemeSync(win);
  win.emit('message', { origin: 'https://synk.test', data: { type: 'workspace:theme', theme: 'night' } });
  assert.equal(dataset.lobbyTheme, 'night');
  win.emit('message', { origin: 'https://evil.example', data: { type: 'workspace:theme', theme: 'paper' } });
  assert.equal(dataset.lobbyTheme, 'night', 'a cross-origin frame cannot repaint the messenger');
  win.emit('message', { origin: 'https://synk.test', data: { type: 'workspace:visible', theme: 'paper' } });
  assert.equal(dataset.lobbyTheme, 'night', 'only the theme message counts');
  win.emit('message', { origin: 'https://synk.test', data: { type: 'workspace:theme', theme: '<script>' } });
  assert.equal(dataset.lobbyTheme, 'night', 'an unknown value falls back to night');
  win.emit('message', { origin: 'https://synk.test', data: { type: 'workspace:theme', theme: 'paper' } });
  assert.equal(dataset.lobbyTheme, 'paper');
  win.emit('message', { origin: 'https://synk.test', data: null });
  assert.equal(dataset.lobbyTheme, 'paper', 'a message without data changes nothing');
});

test('a theme change in another tab follows through the storage event for the workspace key only', () => {
  const { win, dataset } = themeWindow('paper');
  installThemeSync(win);
  win.emit('storage', { key: THEME_KEY, newValue: 'night' });
  assert.equal(dataset.lobbyTheme, 'night');
  win.emit('storage', { key: 'something.else', newValue: 'paper' });
  assert.equal(dataset.lobbyTheme, 'night');
  win.emit('storage', { key: THEME_KEY, newValue: null });
  assert.equal(dataset.lobbyTheme, 'night', 'a cleared value goes back to night');
  win.emit('storage', { key: THEME_KEY, newValue: 'yellow' });
  assert.equal(dataset.lobbyTheme, 'paper', 'an old yellow choice keeps the light side');
});
