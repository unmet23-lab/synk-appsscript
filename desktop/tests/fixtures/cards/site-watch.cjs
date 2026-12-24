'use strict';
/* 견본: 내 사이트 열어 보기 */
const day = '2027-04-01', it = (n, url, label) => ({id: 'u' + String(n).repeat(16), url, label}), id = n => 'u' + String(n).repeat(16);
const HOOK = 'https://old.example.com/?token=' + 'q'.repeat(12); // 옛 판이 저장한, 열쇠가 든 주소
const ok = {status: 'ok', reason: null, http: 200, certUntil: day}, bad = (reason, http = null, certUntil = null) => ({status: 'error', reason, http, certUntil}), warn = (reason, certUntil) => ({status: 'warn', reason, http: 200, certUntil}), shut = {status: 'guarded', reason: 'SHUT', http: 403, certUntil: day}, lost = {status: 'unknown', reason: 'NETWORK', http: null, certUntil: null};
const OPEN = '사이트 열기', FIX = '주소 고치기', all = v => ({one: v, two: v, blog: v});
module.exports = {
  saved: {version: 1, seedRemoved: false, items: [it(1, 'https://one.example.com/', '내 가게'), it(2, 'https://two.example.com/menu', '차림표'), it(3, 'https://blog.example.com/', '가게 이야기를 적는 아주 긴 이름의 블로그 첫 화면'), it(4, HOOK, '옛 주소')]},
  io: w => ({probe: async url => w.see[new URL(url).hostname.split('.')[0]] ?? ok, open: async url => { w.did.push(['open', url]); }}),
  base: '하나가 멈춤',
  worlds: {
    '하나가 멈춤': {see: {one: ok, two: bad('HTTP_STATUS', 503, day), blog: shut}, want: {[id(1)]: [0, 'ok', null], [id(2)]: [2, 'down', OPEN], [id(3)]: [null, 'shut', null], [id(4)]: [1, 'SECRET_IN_URL', FIX]}},
    '모두 잘 열림': {see: all(ok), want: {[id(1)]: [0, 'ok', null], [id(2)]: [0, 'ok', null], [id(3)]: [0, 'ok', null], [id(4)]: [1, 'SECRET_IN_URL', FIX]}},
    '주소와 접속': {see: {one: bad('DNS'), two: bad('REFUSED'), blog: bad('TOO_MANY_REDIRECTS', 302)}, want: {[id(1)]: [2, 'down', OPEN], [id(2)]: [2, 'down', OPEN], [id(3)]: [2, 'down', OPEN], [id(4)]: [1, 'SECRET_IN_URL', FIX]}},
    '없는 페이지와 인증서': {see: {one: bad('HTTP_STATUS', 404, day), two: bad('SSL_EXPIRED'), blog: bad('SSL_MISMATCH')}, want: {[id(1)]: [2, 'down', OPEN], [id(2)]: [2, 'tls', OPEN], [id(3)]: [2, 'tls', OPEN], [id(4)]: [1, 'SECRET_IN_URL', FIX]}},
    '인증서가 곧 끝남': {see: {one: warn('SSL_EXPIRING', '2027-01-04'), two: warn('SSL_ENDING', '2026-12-25'), blog: bad('SSL_UNTRUSTED')}, want: {[id(1)]: [1, 'SSL_EXPIRING', OPEN], [id(2)]: [1, 'SSL_ENDING', OPEN], [id(3)]: [2, 'tls', OPEN], [id(4)]: [1, 'SECRET_IN_URL', FIX]}},
    '한 곳만 답이 늦음': {see: {one: ok, two: {...lost, reason: 'TIMEOUT'}, blog: {status: 'guarded', reason: 'BLOCKED', http: 302, certUntil: day}}, want: {[id(1)]: [0, 'ok', null], [id(2)]: 'SLOW', [id(3)]: [null, 'shut', null], [id(4)]: [1, 'SECRET_IN_URL', FIX]}},
  },
  lost: all(lost),
  presses: {[id(2)]: [['open', 'https://two.example.com/menu']], [id(4)]: {to: 'visits', at: id(4)}},
  edits: [
    ['add', {url: 'https://new.example.com/shop?item=3', label: '새 가게'}, m => m.items.at(-1).url === 'https://new.example.com/shop?item=3' && m.items.at(-1).label === '새 가게' && m.items.length === 5],
    ['remove', {id: id(1)}, m => m.items.length === 3 && !m.items.some(i => i.id === id(1))],
  ],
  badEdits: [['add', {url: '주소 아님'}], ['add', {url: 'http://192.168.0.1/'}], ['add', {url: HOOK}], ['add', {url: 'https://new.example.com/', label: 'a'.repeat(200)}], ['add', undefined]],
};
