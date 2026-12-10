'use strict';
// 솔리오 통합 합류 설계 5-5절: 제품 명세와 조각으로 preload의 생성 구역, 곁창 preload, 커스텀 키 생성본을 만든다.
// 샌드박스 preload는 상대 경로 파일을 불러올 수 없어 여기서 이어 붙인다. 생성본이 부딪치면 손으로 풀지 않고 이 도구를 다시 돌린다.
// 쓰기: node desktop/tools/preload-build.cjs            생성본을 다시 쓴다
//       node desktop/tools/preload-build.cjs --check    커밋된 생성본이 지금 결과와 같은지만 본다(다르면 1로 끝난다)
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const {pathToFileURL} = require('node:url');

const DESKTOP = path.resolve(__dirname, '..');
const PRELOAD = 'src/preload.cjs';
const CUSTOM_KEYS_MAIN = 'src/solio-custom-menu-keys.generated.cjs';
const PRODUCT_MENU_RENDERER = 'renderer/products/menu.generated.mjs';
const CATALOG = 'renderer/solio-custom-menu.mjs';
const PRODUCTS = 'src/products/index.cjs';
const FRAGMENTS = 'src/preload';
const OPEN = '// <등록부 조각: 생성됨, 직접 고치지 않음. 고칠 때는 node desktop/tools/preload-build.cjs>';
const CLOSE = '// </등록부 조각>';
const KEYS_OPEN = '// <커스텀 키: 생성됨, 직접 고치지 않음. 고칠 때는 node desktop/tools/preload-build.cjs>';
const KEYS_CLOSE = '// </커스텀 키>';
const EXPOSE = "contextBridge.exposeInMainWorld('synkDesktop',Object.freeze({";
const SPREAD = '  ...SYNK_PRODUCT_BRIDGES,';

const KEY = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/;
const NAME = /^[a-z][A-Za-z0-9]*$/;
const plain = v => !!v && typeof v === 'object' && !Array.isArray(v);
const fail = message => { throw new Error('preload-build: ' + message); };
const names = v => (Array.isArray(v) ? [...v] : plain(v) ? Object.keys(v) : []);
const lf = text => String(text).replace(/\r\n/g, '\n');
const quote = v => JSON.stringify(v);
const pascal = key => key.split('-').map(p => p[0].toUpperCase() + p.slice(1)).join('');
const sorted = products => [...products].sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));

/* 조각과 생성본의 문법. 틀린 조각 하나가 preload 전체를 못 뜨게 하므로 만들 때 멈춘다 */
function syntax(code, label) {
  try { new vm.Script(code, {filename: label}); } catch (error) { fail(`${label} 문법이 틀렸다: ${error.message}`); }
  return code;
}

/* 명세에서 메인 preload 조각에 쓰는 칸만 꺼낸다 */
function fragmentSpec(product) {
  if (!plain(product) || !KEY.test(product.key || '')) fail('명세의 key가 케밥 꼴이 아니다');
  if (product.preload === undefined || product.preload === null) return null;
  const spec = typeof product.preload === 'string' ? {name: product.preload} : product.preload;
  if (!plain(spec) || !NAME.test(spec.name || '')) fail(`${product.key}: preload.name이 이름 꼴이 아니다`);
  const prefix = product.ipc?.prefix, verbs = names(product.ipc?.verbs), events = names(product.events);
  if (!KEY.test(prefix || '')) fail(`${product.key}: ipc.prefix가 케밥 꼴이 아니다`);
  for (const v of [...verbs, ...events]) if (!KEY.test(v)) fail(`${product.key}: 동작이나 알림 이름이 케밥 꼴이 아니다: ${v}`);
  return {key: product.key, name: spec.name, file: spec.file || `${product.key}.fragment.cjs`, prefix, verbs, events};
}

function readFragment(root, spec) {
  if (path.basename(spec.file) !== spec.file) fail(`${spec.key}: preload.file은 ${FRAGMENTS} 안의 파일 이름이다`);
  const file = path.join(root, FRAGMENTS, spec.file);
  if (!fs.existsSync(file)) fail(`${spec.key}: 조각 파일이 없다 (${FRAGMENTS}/${spec.file})`);
  const text = lf(fs.readFileSync(file, 'utf8')).trim().replace(/^'use strict';\n/, '');
  // 조각은 받은 invoke와 subscribe만 쓴다. 날 다리를 찾는 조각은 이어 붙이지 않는다
  const raw = text.match(/\b(?:ipcRenderer|contextBridge|webUtils|require)\b/);
  if (raw) fail(`${spec.key}: 조각이 ${raw[0]}을 쓴다`);
  syntax(`(function(module,exports){\n${text}\n})`, `${FRAGMENTS}/${spec.file}`);
  return text;
}

/* preload.cjs의 생성 구역. 제품이 없어도 같은 이름의 빈 묶음이 선다 */
function buildRegion(root, products) {
  const specs = sorted(products).map(fragmentSpec).filter(Boolean);
  const seen = new Set();
  for (const s of specs) { if (seen.has(s.name)) fail(`preload 이름공간이 겹친다: ${s.name}`); seen.add(s.name); }
  const lines = [OPEN, 'const SYNK_PRODUCT_BRIDGES=(()=>{', '  const bridges={};'];
  if (specs.length) {
    lines.push(
      "  const plainKey=key=>key&&typeof key==='object'&&typeof key.member==='string'&&key.member?Object.freeze({generation:key.generation??null,member:key.member}):null;",
      '  const add=(name,prefix,verbs,events,load)=>{',
      '    let make=null;',
      "    try{const module={exports:null};load(module,module.exports);make=module.exports;}catch{make=null;}",
      "    if(typeof make!=='function')return;",
      '    bridges[name]=Object.freeze({bind:authKey=>{',
      '      const key=plainKey(authKey);if(!key)return null;',
      "      const invoke=(verb,...args)=>verbs.includes(verb)?ipcRenderer.invoke('synk:'+prefix+'-'+verb,{authKey:key,args}):Promise.resolve({ok:false,code:'VALUE'});",
      "      const subscribe=(event,callback)=>{if(!events.includes(event))throw new TypeError('Unknown event');return listen('synk:'+prefix+'-'+event,callback);};",
      "      try{const api=make({invoke,subscribe});return api&&typeof api==='object'?Object.freeze(api):null;}catch{return null;}",
      '    }});',
      '  };',
      "  const listen=(channel,callback)=>{if(typeof callback!=='function')throw new TypeError('A callback is required');const listener=(_event,value)=>callback(value);ipcRenderer.on(channel,listener);return ()=>ipcRenderer.removeListener(channel,listener);};",
    );
    for (const s of specs) {
      lines.push(`  // ${s.key} (${FRAGMENTS}/${s.file})`,
        `  add(${quote(s.name)},${quote(s.prefix)},${quote(s.verbs)},${quote(s.events)},(module,exports,require,ipcRenderer,contextBridge,webUtils)=>{`,
        readFragment(root, s), '  });');
    }
  }
  lines.push('  return Object.freeze(bridges);', '})();', CLOSE);
  return lines.join('\n');
}

function buildKeysRegion(keys) {
  return [KEYS_OPEN, `const SOLIO_CUSTOM_MENU_KEYS=[${keys.map(k => `'${k}'`).join(',')}];`, KEYS_CLOSE].join('\n');
}

/* 표시 줄 사이를 바꾼다. 표시가 둘이거나 짝이 안 맞으면 손대지 않고 멈춘다 */
function replaceBetween(text, open, close, body) {
  const a = text.indexOf(open), b = text.indexOf(close);
  if (a < 0 || b < a || text.indexOf(open, a + 1) >= 0 || text.indexOf(close, b + 1) >= 0) fail(`표시 줄을 찾지 못했다: ${open}`);
  return text.slice(0, a) + body + text.slice(b + close.length);
}

function buildPreload(root, products, keys) {
  const text = lf(fs.readFileSync(path.join(root, PRELOAD), 'utf8'));
  let next = replaceBetween(text, OPEN, CLOSE, buildRegion(root, products));
  next = replaceBetween(next, KEYS_OPEN, KEYS_CLOSE, buildKeysRegion(keys));
  const at = next.indexOf(EXPOSE);
  if (at < 0 || next.indexOf(CLOSE) > at) fail('생성 구역이 synkDesktop을 내놓는 줄보다 앞에 서야 한다');
  if (!next.slice(at).startsWith(EXPOSE + '\n' + SPREAD)) fail('synkDesktop이 생성 묶음을 펼쳐 받지 않는다');
  // 손으로 적은 묶음과 이름이 겹치면 손으로 적은 쪽이 이겨 제품이 조용히 빠진다. 만들 때 멈춘다
  const hand = new Set([...next.slice(at).matchAll(/^ {2}([A-Za-z][A-Za-z0-9]*):/gm)].map(m => m[1]));
  for (const s of products.map(fragmentSpec).filter(Boolean)) if (hand.has(s.name)) fail(`손으로 적은 묶음과 이름이 겹친다: ${s.name}`);
  return syntax(next, PRELOAD);
}

/* 곁창 하나의 preload. 명세의 다리 허용표에 적힌 함수만 들어간다(3-5절) */
const RELAY = Object.freeze(['pending', 'take', 'offer', 'undo']);
function companionSpecs(product) {
  const list = Array.isArray(product.windows) ? product.windows : product.windows ? [product.windows] : [];
  return list.map(w => ({key: w.key || product.key, bridge: w.bridge})).filter(w => plain(w.bridge));
}
function buildCompanion({key, bridge}) {
  if (!KEY.test(key)) fail(`곁창 key가 케밥 꼴이 아니다: ${key}`);
  const relay = bridge.relay === true ? [...RELAY] : names(bridge.relay), call = names(bridge.call);
  for (const r of relay) if (!RELAY.includes(r)) fail(`${key}: 모르는 relay 함수 ${r}`);
  for (const v of call) if (!KEY.test(v)) fail(`${key}: call 동작 이름이 케밥 꼴이 아니다: ${v}`);
  const ai = bridge.ai === true || (Array.isArray(bridge.ai) && bridge.ai.length > 0);
  const relayLine = {
    pending: "pending:()=>ipcRenderer.invoke('synk:companion-relay-pending')",
    take: "take:relayId=>ipcRenderer.invoke('synk:companion-relay-take',{relayId})",
    offer: "offer:input=>ipcRenderer.invoke('synk:companion-relay-offer',input)",
    undo: "undo:handle=>ipcRenderer.invoke('synk:companion-relay-undo',{handle})",
  };
  const body = ["  work:Object.freeze({list:()=>ipcRenderer.invoke('synk:companion-work-list')}),"];
  if (relay.length) body.push(`  relay:Object.freeze({${[...RELAY.filter(r => relay.includes(r)).map(r => relayLine[r]), "onArrived:callback=>subscribe('synk:companion-relay-arrived',callback)"].join(',')}}),`);
  if (ai) body.push("  ai:Object.freeze({run:input=>ipcRenderer.invoke('synk:companion-ai-run',input)}),");
  if (call.length) body.push(`  call:input=>input&&typeof input==='object'&&${quote(call)}.includes(input.verb)?ipcRenderer.invoke('synk:companion-call',input):Promise.resolve({ok:false,code:'VALUE'}),`);
  if (bridge.webRead === true) body.push("  web:Object.freeze({read:input=>ipcRenderer.invoke('synk:companion-web-read',input)}),");
  if (bridge.linkOpen === true) body.push("  link:Object.freeze({open:input=>ipcRenderer.invoke('synk:companion-link-open',input)}),");
  body.push("  session:Object.freeze({onClosing:callback=>subscribe('synk:companion-closing',callback)}),");
  return syntax([
    "'use strict';",
    `// ${key} 곁창의 preload. 생성됨, 직접 고치지 않음. 고칠 때는 명세를 고치고 node desktop/tools/preload-build.cjs`,
    "const {contextBridge,ipcRenderer}=require('electron');",
    "function subscribe(channel,callback){if(typeof callback!=='function')throw new TypeError('A callback is required');const listener=(_event,value)=>callback(value);ipcRenderer.on(channel,listener);return ()=>ipcRenderer.removeListener(channel,listener);}",
    `contextBridge.exposeInMainWorld(${quote('synk' + pascal(key))},Object.freeze({`,
    ...body,
    '}));', '',
  ].join('\n'), `companion-${key}.generated.cjs`);
}

/* 명세의 메뉴 가운데 커스텀 목록에 서는 항목. 손으로 적은 카탈로그 뒤에 키 차례로 붙는다 */
function menuItems(products) {
  return sorted(products).flatMap(p => (Array.isArray(p.menu) ? p.menu : p.menu ? [p.menu] : []).filter(m => m.custom !== false).map(m => {
    const key = m.key || p.key;
    if (!KEY.test(key) || typeof m.group !== 'string' || typeof m.label !== 'string' || typeof m.desc !== 'string') fail(`${p.key}: 메뉴 항목에 key, group, label, desc가 있어야 한다`);
    return {group: m.group, key, label: m.label, desc: m.desc, product: p.key, keywords: Array.isArray(m.keywords) ? m.keywords.map(String) : []};
  }));
}
function buildProductMenu(products) {
  const items = menuItems(products);
  return ['// 제품 명세가 커스텀 목록과 Ctrl+K에 올리는 항목. 생성됨, 직접 고치지 않음. 고칠 때는 명세를 고치고 node desktop/tools/preload-build.cjs',
    items.length ? `export const PRODUCT_MENU_ITEMS = Object.freeze([\n${items.map(i => '  ' + quote(i) + ',').join('\n')}\n]);` : 'export const PRODUCT_MENU_ITEMS = Object.freeze([]);', ''].join('\n');
}
function buildKeysFile(keys) {
  if (!keys.length || new Set(keys).size !== keys.length || keys.some(k => !KEY.test(k))) fail('커스텀 키가 비었거나 겹치거나 꼴이 틀렸다');
  return ["'use strict';",
    '// 커스텀 목록에 저장할 수 있는 키. 원천은 renderer/solio-custom-menu.mjs의 카탈로그다. 생성됨, 직접 고치지 않음(node desktop/tools/preload-build.cjs)',
    'const CUSTOM_MENU_KEYS = Object.freeze([', ...keys.map(k => `  '${k}',`), ']);',
    'module.exports = {CUSTOM_MENU_KEYS, CUSTOM_MENU_MAX: CUSTOM_MENU_KEYS.length};', ''].join('\n');
}

function loadProducts(root) {
  const file = path.join(root, PRODUCTS);
  if (!fs.existsSync(file)) fail(`${PRODUCTS}가 없다. 제품이 없으면 빈 배열을 내보낸다`);
  const list = require(file);
  if (!Array.isArray(list)) fail(`${PRODUCTS}가 배열이 아니다`);
  return [...list];
}
async function loadKeys(root) {
  return [...(await import(pathToFileURL(path.join(root, CATALOG)).href)).CUSTOM_MENU_KEYS];
}

/* 만들 파일 전부. 경로(desktop 기준) → 글 */
function buildAll({root = DESKTOP, products, keys}) {
  const ids = new Set();
  for (const p of products) { if (ids.has(p?.key)) fail(`제품 키가 겹친다: ${p.key}`); ids.add(p?.key); }
  const files = new Map();
  files.set(PRODUCT_MENU_RENDERER, buildProductMenu(products));
  files.set(CUSTOM_KEYS_MAIN, buildKeysFile(keys));
  files.set(PRELOAD, buildPreload(root, products, keys));
  for (const c of sorted(products).flatMap(companionSpecs)) {
    const file = `${FRAGMENTS}/companion-${c.key}.generated.cjs`;
    if (files.has(file)) fail(`곁창 key가 겹친다: ${c.key}`);
    files.set(file, buildCompanion(c));
  }
  return files;
}
/* 명세에서 사라진 곁창의 남은 생성본 */
function strays(root, files) {
  const dir = path.join(root, FRAGMENTS);
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir).filter(n => /^companion-.+\.generated\.cjs$/.test(n)).map(n => `${FRAGMENTS}/${n}`).filter(n => !files.has(n));
}
function differences(root, files) {
  const out = [];
  for (const [name, text] of files) {
    const file = path.join(root, name);
    if (!fs.existsSync(file) || lf(fs.readFileSync(file, 'utf8')) !== text) out.push(name);
  }
  return [...out, ...strays(root, files)];
}
/* 이미 있는 파일은 그 파일의 줄 끝을 따른다 */
function writeFile(root, name, text) {
  const file = path.join(root, name), before = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : null;
  if (before !== null && lf(before) === text) return false;
  fs.mkdirSync(path.dirname(file), {recursive: true});
  fs.writeFileSync(file, before !== null && before.includes('\r\n') ? text.replace(/\n/g, '\r\n') : text);
  return true;
}

async function main(argv) {
  const check = argv.includes('--check');
  if (argv.some(a => a !== '--check')) { console.error('쓰기: node desktop/tools/preload-build.cjs [--check]'); return 2; }
  const products = loadProducts(DESKTOP);
  // 카탈로그가 이 생성본을 읽는다. 병합으로 깨졌어도 다시 만들 수 있게 먼저 쓴다
  const menuMoved = !check && writeFile(DESKTOP, PRODUCT_MENU_RENDERER, buildProductMenu(products));
  const files = buildAll({root: DESKTOP, products, keys: await loadKeys(DESKTOP)});
  if (check) {
    const bad = differences(DESKTOP, files);
    if (bad.length) { console.error('지금 명세와 다른 생성본:\n' + bad.map(f => '  desktop/' + f).join('\n') + '\n→ node desktop/tools/preload-build.cjs'); return 1; }
    console.log(`생성본 ${files.size}개가 지금 명세와 같다`);
    return 0;
  }
  const changed = [...files].filter(([name, text]) => writeFile(DESKTOP, name, text) || (menuMoved && name === PRODUCT_MENU_RENDERER)).map(([name]) => name);
  for (const name of strays(DESKTOP, files)) { fs.rmSync(path.join(DESKTOP, name)); changed.push(name + ' (지움)'); }
  console.log(changed.length ? changed.map(f => 'desktop/' + f).join('\n') : '바뀐 생성본이 없다');
  return 0;
}

if (require.main === module) main(process.argv.slice(2)).then(code => { process.exitCode = code; }, error => { console.error(error.message); process.exitCode = 1; });
module.exports = {buildAll, buildRegion, buildCompanion, buildKeysFile, buildProductMenu, differences, loadProducts, loadKeys, OPEN, CLOSE, KEYS_OPEN, KEYS_CLOSE, DESKTOP};
