/* 「가게 업무」의 휴대폰에서 다시 보기(2026-12-23). 같은 Wi-Fi에 있으면 QR로 바로 열고, 아니면 파일로 옮긴다(본체 solio-daily-pair.cjs, solio-daily-mobile.cjs).
   연결은 이 칸을 열어 둔 동안에만 산다. 칸을 닫거나 다른 곳으로 가면 끊는다. 휴대폰에서 온 것은 사장님이 보고 「이대로 넣기」를 눌러야 적힌다 */
import { h, btn, field, para, qrBox } from './solio-work-kit.mjs';
import { clockOf, numOf, orderName, qrPath, rowOf, won } from './solio-work-model.mjs';

const nameOf = r => `phone:${r.key}`;
const SAID = Object.freeze({ approve: '이대로 좋다고 적었습니다.', revise: '고쳐야 한다고 적었습니다.' });
const STAGES = Object.freeze(['scan', 'verify', 'paired', 'received', 'bad']);
const start = (way = '') => () => ({ way, path: '', got: null, amount: '', spots: null, spot: '', link: null, pin: '', wait: false });
const formOf = (c, r) => c.form(nameOf(r), start());
const row = (...kids) => h('div', { key: 'save', cls: 'do' }, kids);
const shut = () => btn('닫기', { do: 'closePanel' }, { text: true, key: 'b:close' });
const cut = (r, label) => btn(label, { do: 'phoneStop', key: r.key }, { text: true, key: 'b:stop' });

export function phonePanel(c, r) {
  // 파일로 옮겨 둔 견적이 있으면 돌려받은 파일을 넣으러 온 것이다
  const n = nameOf(r), sent = c.w.mobile.find(x => x.id === r.id), f = c.form(n, start(sent?.expires ? 'file' : '')), seen = sent?.review;
  if (f.got) return gotView(r, f, n);
  if (f.link) return linkView(r, f, n);
  const was = seen ? para(`지난번에 휴대폰에서 ${SAID[seen.decision] || ''}${seen.amount == null ? '' : ` 영수증 금액은 ${won(seen.amount)}입니다.`}`) : null;
  if (f.way === 'file') return [para('파일을 만들어 휴대폰으로 옮기고 브라우저로 열면 밖에서도 볼 수 있습니다. 거기서 적은 것은 파일로 돌려받아 여기에 넣습니다.'), was,
    f.path ? para(`${f.path} 폴더에 만들었습니다. 그 안의 solio.html을 휴대폰으로 옮겨 주세요.`) : null,
    row(btn(f.path ? '다시 만들기' : '휴대폰용 파일 만들기', { do: 'phoneOut', key: r.key }, { go: !f.path && !sent?.expires, key: 'b:out' }), btn('휴대폰에서 받은 파일 넣기', { do: 'pickFile', for: 'phone' }, { go: !!f.path || !!sent?.expires, key: 'b:in' }), btn('QR로 열기', { do: 'phoneWay', key: r.key, way: '' }, { text: true, key: 'b:qr' }), shut()),
    para('파일을 가진 사람은 견적 내용을 볼 수 있습니다. 새로 만들면 앞의 파일은 쓸 수 없습니다.', 'tip')];
  return [para('견적을 휴대폰으로 한 번 더 보거나 영수증을 찍어 넣을 때 씁니다. 휴대폰으로 QR을 찍으면 이 견적이 열리고, 거기서 적은 것이 이 칸으로 돌아옵니다.'), was,
    f.spots && !f.spots.length ? para('이 PC가 Wi-Fi나 공유기에 연결되어 있지 않습니다. 연결한 뒤 다시 누르거나 파일로 옮겨 주세요.', 'tip bad') : null,
    f.spots?.length > 1 ? h('div', { key: 'spots', cls: 'fs' }, field(`${n}|spot`, '이 PC의 연결이 여럿입니다', f.spot, { wide: true, options: f.spots.map(x => [x, x]), note: '휴대폰과 같은 Wi-Fi인 것을 골라 주세요. 보통 192.168로 시작합니다.' })) : null,
    row(btn('우리 가게 Wi-Fi에서 QR 열기', { do: 'phoneQr', key: r.key }, { go: true, key: 'go:qr' }), btn('파일로 옮기기', { do: 'phoneWay', key: r.key, way: 'file' }, { key: 'b:file' }), shut()),
    para('PC와 휴대폰이 같은 Wi-Fi에 있어야 합니다. 카페처럼 여럿이 쓰는 Wi-Fi에서는 다른 사람이 볼 수 있으니 파일로 옮겨 주세요.', 'tip')];
}
function linkView(r, f, n) {
  const l = f.link;
  if (l.stage === 'verify') return [para('휴대폰에 뜬 여섯 자리 번호를 적어 주세요. 번호가 맞는 휴대폰에만 견적을 엽니다.'), h('div', { key: 'pin', cls: 'fs' }, field(`${n}|pin`, '여섯 자리 번호', f.pin, { digits: true, max: 6 })),
    row(btn('이 휴대폰이 맞아요', { do: 'phonePin', key: r.key }, { go: true, off: f.wait || !/^\d{6}$/.test(f.pin.trim()), key: 'go:pin' }), cut(r, '연결 끊기'))];
  if (l.stage === 'paired') return [para('휴대폰에 견적이 열렸습니다. 휴대폰에서 「내 PC에 보내기」를 누르면 여기에 나타납니다.'), row(cut(r, '연결 끊기'))];
  if (l.stage === 'received') return [para('휴대폰에서 온 것을 열고 있습니다.'), row(cut(r, '연결 끊기'))];
  if (l.stage === 'bad') return [para('휴대폰에서 온 것을 열지 못했습니다. 연결을 끊고 QR을 다시 열어 주세요.', 'tip bad'), row(cut(r, '연결 끊기'))];
  return [para(`휴대폰 카메라로 비추면 여섯 자리 번호가 뜹니다. ${clockOf(l.expires)}까지 열려 있습니다.`), qrBox(qrPath(l.grid), l.grid.length + 8, '휴대폰으로 이 견적을 여는 QR'), row(cut(r, '연결 끊기'))];
}
function gotView(r, f, n) {
  const g = f.got;
  return [h('div', { key: 'got', cls: 'got' }, para(`${orderName(g.quote)}, ${won(g.quote.amount)}. ${SAID[g.decision] || ''}`), g.image ? h('img', { src: g.image, alt: '휴대폰에서 찍은 영수증' }) : null,
    h('div', { cls: 'fs' }, field(`${n}|amount`, '영수증 금액(있을 때만)', f.amount, { num: true, unit: '원', max: 15 })), g.image ? btn('영수증 글자 읽기', { do: 'readReceipt', key: r.key }, { text: true }) : null, g.text ? para(g.text, 'pre') : null),
  row(btn('이대로 넣기', { do: 'savePanel', key: r.key }, { go: true, key: 'go:save' }), cut(r, '넣지 않기'))];
}

/* ── 연결 ── */
function leave(c, f) {
  const ref = f?.link?.ref;
  if (!f) return;
  if (!ref || f.got?.ref === ref) f.got = null;
  f.link = null;
  f.pin = '';
  f.wait = false;
  if (ref) void c.pair({ op: 'stop', ref }).catch(() => {});
}
const here = (c, n) => c.shown && c.s.tab === 'orders' && c.panel === 'phone' && nameOf({ key: c.sel }) === n;
/* 휴대폰이 어디까지 왔는지 1.2초마다 묻는다. 본체는 30초 동안 묻지 않으면 연결을 닫는다 */
function watch(c, n, ref) {
  c.later('pair', 1200, async () => {
    const mine = () => c.forms[n]?.link?.ref === ref, l = c.forms[n]?.link;
    if (!mine()) return;
    if (!here(c, n)) { leave(c, c.forms[n]); return; }
    try {
      const { stage, reply } = await c.pair({ op: 'poll', ref, ack: STAGES.indexOf(l.stage) > 2 });
      if (!mine()) return;
      // 다른 것을 저장하는 중이면 받은 것을 열 수 없다. 받았다고 적지 않고 다음에 다시 묻는다
      if (stage === 'received' && l.stage !== stage && c.s.work) { watch(c, n, ref); return; }
      if (STAGES.indexOf(stage) > STAGES.indexOf(l.stage)) {
        l.stage = stage;
        c.draw();
        if (stage === 'verify') c.focusField(`${n}|pin`);
        if (stage === 'received') {
          const ok = await c.run(() => open(c, reply, ref), '');
          if (!mine()) { if (c.forms[n]?.got?.ref === ref) c.forms[n].got = null; c.draw(); return; }
          if (!ok) l.stage = 'bad';
          c.draw();
        }
      }
      watch(c, n, ref);
    } catch (e) {
      if (!mine()) return;
      leave(c, c.forms[n]);
      if (e.message) c.say(e.message, 'bad'); else c.draw();
    }
  });
}
/* 휴대폰에서 적은 것을 연다. 파일로 받았으면 그 견적의 주문으로 옮겨 간다 */
async function open(c, data, ref = '') {
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw Error('휴대폰에서 만든 파일이 아닙니다. 파일을 다시 확인해 주세요.');
  const { type, id, version, expires, nonce, decision, amount, image } = data;
  if (typeof image !== 'string' || image.length > 3000000 || (image && !/^data:image\/jpeg;base64,\/9j\/[a-zA-Z0-9+/]+={0,2}$/.test(image))) throw Error(ref ? '휴대폰에서 온 사진을 읽지 못했습니다. 사진을 다시 찍어 보내 주세요.' : '파일 안의 사진을 읽지 못했습니다. 휴대폰에서 다시 만들어 주세요.');
  const v = { type, id, version, expires, nonce, decision, amount, ...(ref ? { ref } : {}) }, { response } = await c.daily('mobile', { ...v, op: 'preview' }), r = rowOf(c.w, id);
  if (!r) throw Error('이 견적을 지금 목록에서 찾지 못했습니다. 「다시 불러오기」를 누른 뒤 한 번 더 넣어 주세요.');
  // 파일로 받았으면 그 주문에 열어 둔 QR은 끝난다
  if (!ref) { if (c.sel !== r.key) c.pick(r.key); c.open('phone'); leave(c, formOf(c, r)); }
  Object.assign(formOf(c, r), { got: { ...v, image, text: '', quote: response }, amount: amount == null ? '' : String(amount) });
}

/* ── 누른 일. 고른 주문(r)은 solio-work-orders.mjs가 넘겨 준다 ── */
export const phoneActs = {
  phoneWay: (c, r, a) => { formOf(c, r).way = a.way; c.draw(); },
  phoneQr: async (c, r) => {
    let choose = false;
    await c.run(async () => {
      const f = formOf(c, r), { response: { addresses } } = await c.studio('pair', { op: 'addresses' }), spots = [...new Set(addresses)].sort((a, b) => b.startsWith('192.168.') - a.startsWith('192.168.')), picked = f.spots?.length > 1 && spots.includes(f.spot);
      f.spots = spots;
      if (!picked) f.spot = spots[0] || '';
      choose = spots.length > 1 && !picked;
      if (!spots.length || choose) return;
      const { response } = await c.studio('pair', { op: 'start', address: f.spot, approved: true, id: r.id, version: r.version }, { again: false });
      // 연결은 한 번에 하나다. 앞서 연 다른 주문의 QR은 본체가 이미 닫았다
      for (const [k, x] of Object.entries(c.forms)) if (k.startsWith('phone:') && x.link) Object.assign(x, { link: null, got: null });
      Object.assign(f, { link: { ref: response.ref, grid: response.grid, expires: response.expires, stage: 'scan' }, pin: '', got: null });
      watch(c, nameOf(r), response.ref);
    }, '');
    // 연결을 먼저 골라야 하면 새로 선 칸으로 옮겨 준다
    if (choose && here(c, nameOf(r))) c.focusField(`${nameOf(r)}|spot`);
  },
  phonePin: async (c, r) => {
    const f = formOf(c, r), ref = f.link?.ref, mine = () => c.forms[nameOf(r)]?.link?.ref === ref;
    if (!ref || f.wait || !/^\d{6}$/.test(f.pin.trim())) return;
    // 답이 오기 전에 한 번 더 누르면 본체는 끝난 번호로 보고, 방금 맞은 연결까지 끊긴다. 한 번만 보낸다
    f.wait = true;
    c.draw();
    try {
      const { stage } = await c.pair({ op: 'approve', ref, pin: f.pin.trim() });
      if (!mine()) return;
      f.wait = false;
      if (STAGES.indexOf(stage) > STAGES.indexOf(f.link.stage)) f.link.stage = stage;
      c.draw();
    } catch {
      // 번호가 틀리면 본체가 연결을 닫는다. 남이 번호를 맞춰 볼 수 없게 한 것이다
      if (!mine()) return;
      leave(c, f);
      c.say('번호가 다르거나 연결이 끝났습니다. QR을 새로 열어 주세요.', 'bad');
    }
  },
  phoneStop: (c, r) => { leave(c, formOf(c, r)); c.draw(); },
  phoneOut: (c, r) => c.run(async () => { const { response } = await c.daily('mobile', { id: r.id, version: r.version, op: 'export', approved: true }, { look: w => w.rows.find(x => x.id === r.id && x.version === r.version), again: false }); formOf(c, r).path = response.exportPath; }, '휴대폰용 파일을 만들었습니다.'),
  readReceipt: (c, r) => {
    const f = formOf(c, r), got = f.got;
    if (!got?.image) return false;
    return c.run(async () => {
      const { response } = await c.studio('capture', { image: got.image.split(',')[1] });
      // 읽는 동안 「넣지 않기」를 눌렀으면 읽었다고 말하지 않는다
      if (c.forms[nameOf(r)]?.got !== got) return;
      f.got = { ...got, text: response.text };
      c.toast('영수증을 읽었습니다. 금액을 확인해 적어 주세요.');
    }, '');
  },
};
export function phoneSave(c, r) {
  const f = formOf(c, r), { quote, image, text, ...v } = f.got;
  return c.run(() => c.daily('mobile', { ...v, op: 'accept', approved: true, amount: f.amount.trim() ? numOf(f.amount) : null }), '휴대폰에서 적은 것을 넣었습니다.');
}
export const phoneFile = (c, file) => c.run(async () => {
  if (file.size > 3100000) throw Error('휴대폰에서 만든 3MB 이하의 파일을 골라 주세요.');
  await open(c, await file.text().then(JSON.parse).catch(() => null));
}, '');
