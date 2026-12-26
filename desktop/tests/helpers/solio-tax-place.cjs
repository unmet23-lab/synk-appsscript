'use strict';
// 솔리오 장부의 본체를 임시 폴더에 띄우는 자리. 장부의 시험과 장부에 붙는 갈래(src/solio-tax-part.cjs)의 시험이 함께 쓴다. 자료는 모두 지어낸 값이다
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {createSolioTax} = require('../../src/solio-tax-desktop.cjs');
const F = require('./solio-tax-files.cjs');

/* parts: 붙일 갈래. 적지 않으면 앱에 붙어 있는 것 그대로다. picture: 복사해 둔 그림을 주는 함수 */
function place(t, {at = new Date(2026, 11, 19, 15, 0, 0), parts, picture} = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'solio-tax-')), inbox = path.join(dir, 'in'), down = path.join(dir, 'down');
  fs.mkdirSync(inbox); fs.mkdirSync(down);
  const more = [];
  t.after(() => { for (const tax of [x.tax, ...more]) tax.close(); fs.rmSync(dir, {recursive: true, force: true}); });
  const x = {dir, inbox, down, at, user: 'member-a', generation: 1, opened: [], urls: [], shown: [], copied: [], changed: 0, picked: [], asked: []};
  // 파일이 만들어진 때(saved)는 앱의 시계를 따른다. 이 PC의 오늘이 시험의 답을 바꾸지 않게 한다
  x.put = (name, data, saved = x.at) => { const f = path.join(inbox, name); fs.writeFileSync(f, data); fs.utimesSync(f, saved, saved); return f; };
  x.make = () => createSolioTax({userData: path.join(dir, 'ud'), getAuthState: () => (x.user ? {signedIn: true, account: {synk_user_id: x.user}, sessionGeneration: x.generation} : {signedIn: false}), clock: () => x.at,
    chooseFiles: async want => { x.asked.push(want); return x.picked; }, openPath: async d => { x.opened.push(d); return ''; }, showFile: async f => { x.shown.push(f); }, openExternal: async u => { x.urls.push(u); }, copy: s => x.copied.push(s), downloads: () => x.down, readProducts: async () => ['가족사진', '프로필'], onChanged: () => { x.changed++; x.seen?.(); },
    ...(parts ? {parts} : {}), ...(picture ? {readPicture: picture} : {})});
  x.tax = x.make();
  /* 화면은 보신 물음의 표(mark)와 받으실 분을 함께 보낸다. 시험이 적지 않은 칸은 화면처럼 지금 보이는 것으로 채운다 */
  x.act = async (what, v = {}) => x.tax.act({do: what, ...(what === 'pick' && !('mark' in v) ? {mark: await F.markOf(x.tax, v)} : what === 'vatMail' ? {mark: (await x.tax.snapshot()).filing?.mark || '없음', to: (await x.tax.snapshot()).mail?.to || ''} : {}), ...v});
  /* 같은 폴더로 앱을 다시 켠다. 켠 것은 시험이 어디서 끝나도 함께 닫는다 */
  x.keep = tax => { more.push(tax); return tax; };
  x.again = () => { x.tax.close(); return x.tax = x.keep(x.make()); };
  return x;
}
/* 화면과 본체 사이의 다리(src/preload.cjs). calls에 본체로 건너간 부탁이 쌓인다 */
function bridgeOf() {
  const vm = require('node:vm'), {EventEmitter} = require('node:events'), calls = [];
  let bridge; const electron = {webUtils: {getPathForFile: () => '가'}, contextBridge: {exposeInMainWorld(name, v) { if (name === 'synkDesktop') bridge = v.solioTax; }}, ipcRenderer: Object.assign(new EventEmitter(), {async invoke(name, v) { if (name.startsWith('synk:solio-tax')) calls.push(structuredClone(v)); return {ok: true}; }})};
  vm.runInNewContext(fs.readFileSync(require.resolve('../../src/preload.cjs'), 'utf8'), {require: () => electron});
  return {bridge, calls};
}
/* 매출 관리에 적은 뒤에 그 파일을 준다. 장부는 파일의 시각과 크기로 바뀐 것을 안다. 서버는 시각의 눈금이 굵어(4ms) 잇달아 적은 둘이 같은 때로 보이니, 적을 때마다 1초씩 뒤로 민다 */
let step = 0;
function later(file) { const at = new Date(Date.now() + ++step * 1000); fs.utimesSync(file, at, at); }
module.exports = {place, bridgeOf, later};
