// 장부에 붙는 갈래의 본보기, 화면 쪽(접점: renderer/solio-tax-part.mjs). 지어낸 「비품 기록」이고 시험에서만 붙인다. 본체 쪽의 짝은 solio-tax-demo.cjs다
const PIC = 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="600" height="900"><rect width="600" height="900" fill="#f2f0ea"/><g fill="#222" font-family="sans-serif"><text x="60" y="120" font-size="44">만든문구</text><text x="60" y="230" font-size="30">2026-12-01 14:20</text><text x="60" y="420" font-size="34">조명 스탠드 252,000</text><text x="60" y="760" font-size="40">합계 252,000원</text></g></svg>');
const KINDS = [['buy', '새로 산 것'], ['slip', '영수증만 있는 것']];
export const demoPart = () => ({
  key: 'demo', name: '비품 기록', boom: new Set(),
  rows(s, ui, x) {
    if (this.boom.has('rows')) throw Error('ROWS');
    const d = s.parts?.demo, l = d?.buy || [];
    if (!l.length && !d?.slip.length && !ui.given && !ui.failed) return [];
    const say = ui.failed || (ui.given ? `사진 ${ui.given}장을 읽고 있습니다.` : '');
    return [x.item('list', { rank: 187, title: `비품 ${l.length}건 확인하기`, line: say || `모두 ${x.won(d.sum)}입니다.`, meta: `${l.length}건`, fp: [l.length, d?.sum || 0], lead: '적으신 비품을 모아 두었습니다.',
      blocks: [say ? { t: 'say', strong: true, text: say } : null, l.length ? { t: 'list', title: '적으신 비품', side: `${l.length}건`, rows: l.map((i, n) => ({ k: x.dayKo(i.date), name: i.name, line: n ? '' : '맨 처음 적으신 것입니다.', text: x.won(i.g), act: 'cut' + n, alert: i.g >= 1e6 })) } : null],
      acts: [x.open('page', '모두 보기', { page: true }, { go: true }), x.open('new', '하나 더 적기', { form: 'add' }), x.act('copy', '이름 복사', 'copy', { ui: 'copy' }), x.later(), ...l.map((i, n) => x.inner('cut' + n, '지우기', 'do', { do: 'cut', way: 'buy', id: i.id, tell: i.name }))] })];
  },
  say: { add: (p, r, x) => ({ say: `「${p.name}」${x.tail(p.name, '을', '를')} 적었습니다.`, row: x.row('list') }), cut: p => `「${p.tell}」 기록을 지웠습니다.`, rate: p => `${p.n}(으)로 바꿨습니다.`, paste: (p, r) => ({ note: `그림 ${r.size}바이트를 받았습니다.` }) },
  pass: ['cut'],
  ui: {
    copy: async (s, p, live, k) => { k.copy(s.snap.parts.demo.buy.map(i => i.name).join(', ')); return { ok: true, copied: true }; },
    pick: async (s, p) => { s.ui.mem.sel = p.id; },
    oops: async () => { throw Error('OOPS'); },
    all: async (s, p, live, k) => { const r = await k.ask({ do: 'many', items: [{ name: '가', g: 1000 }, { name: '나', g: 2000 }] }); return r && (r.ok === true ? { ok: true, say: '둘을 적었습니다.', undo: k.undo(r), row: k.x.row('list') } : k.fail(r)); },
  },
  fields: { rate: (v, s, rest) => (/^\d+$/.test(v) && !rest ? { do: 'rate', n: Number(v) } : null) },
  forms: {
    add: { label: '비품 적기',
      form: (s, v, id) => ({ title: id ? '비품 고치기' : '비품 적기', lead: '새로 사신 것을 적어 주세요.', go: '적기', tell: x => (Number(x.g) ? `한 달에 ${Math.round(Number(x.g) / 12)}원씩입니다.` : ''),
        fields: [{ key: 'way', label: '어떤 것인가요', options: KINDS, value: 'buy' }, { key: 'name', label: '이름', max: 20, hint: '조명 스탠드' }, { key: 'g', label: '금액', max: 14, num: true, unit: '원' }, v.way === 'slip' ? null : { key: 'got', label: '통장에서 나간 금액', max: 14, num: true, unit: '원' }] }),
      take: (v, s, id) => (!v.name.trim() ? { fail: '이름을 적어 주세요.' } : { do: 'add', way: v.way, name: v.name.trim(), g: Number(v.g) || 0, date: s.today, ...(id ? { id } : {}), ...(Number(v.got) ? { got: Number(v.got) } : {}) }) },
    paste: { label: '비품 사진 붙이기', run: { do: 'paste' } }, cut: { form: () => ({ title: '숨은 칸', go: '하기', fields: [] }), take: () => null },
  },
  page(s, ui, x) {
    if (this.boom.has('page')) throw Error('PAGE');
    const d = s.parts?.demo; if (!d || !d.buy.length && !d.slip.length) return null;
    const sel = d.buy.find(i => i.id === ui.mem.sel);
    return { label: '비품', head: `올해 산 비품 ${x.won(d.sum)}`, lead: '한 해 동안 사신 비품을 모두 모았습니다.', note: '간편장부에도 함께 들어갑니다.', blocks: [
      { t: 'list', title: '사신 것', side: `${d.buy.length}건`, rows: d.buy.map((i, n) => ({ k: x.dayKo(i.date), name: i.name, text: x.won(i.g), acts: ['see' + n, 'cut' + n], done: i.id === ui.mem.sel })) },
      sel ? { t: 'photo', id: 'pic-' + sel.id, src: PIC, alt: `${sel.name} 사진`, act: 'big', fields: [{ key: x.field('memo', sel.id), label: '메모', max: 40, value: ui.fields[x.field('memo', sel.id)] ?? '' }] } : null,
      { t: 'fields', id: 'rate', one: true, fields: [{ key: x.field('rate'), label: '몇 해에 나눌까요', max: 3, num: true, value: ui.fields[x.field('rate')] ?? String(d.rate) }] }],
    acts: [x.act('copy', '이름 복사', 'copy', { ui: 'copy' }), x.act('oops', '안 되는 일', 'do', { ui: 'oops' }), x.open('fix', '맨 앞의 것 고치기', { form: 'add', id: d.buy[0]?.id || '', v: { name: d.buy[0]?.name || '' } }), sel ? x.inner('big', '사진 크게 보기', 'open', { ui: 'copy' }) : null,
      ...d.buy.flatMap((i, n) => [x.inner('see' + n, '사진 보기', 'open', { ui: 'pick', id: i.id }), x.inner('cut' + n, '지우기', 'do', { do: 'cut', way: 'buy', id: i.id, tell: i.name })])] };
  },
  told(r, s, x) { return { text: `비품 기록의 ${r.refs.join(', ')}번입니다.`, acts: [x.act('cut', '비품 기록에서 지우기', 'do', { do: 'cut', way: r.part ? 'buy' : 'slip', id: r.refs[0], tell: r.name })] }; },
  shop(s, x) {
    if (this.boom.has('shop')) throw Error('SHOP');
    const d = s.parts?.demo; if (!d?.buy.length) return [];
    return [{ k: 'demo', label: '올해 산 비품', text: x.won(d.sum) }, { k: 'cash', text: '1월 5일 무렵 30만 원쯤 모자람', short: true }, null];
  },
  drops: { ext: ['jpg', 'png'], row: 'list' },
});
