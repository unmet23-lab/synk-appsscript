/* 「가게 업무」의 영업시간 칸(2026-12-24). 여닫는 시각, 쉬는 날, 준비에 걸리는 시간, 하루에 받을 수 있는 수량을 한 번만 적는다.
   자료 탭의 「영업시간」과 새 견적의 「되는 시간 보기」가 이 칸 하나를 함께 쓴다. 저장한 값은 본체(src/solio-shop-hours.cjs)가 한 벌로 지니고,
   되는 시간과 메일로 온 주문, 견적 비서의 시간표가 모두 그것을 본다 */
import { h, T, btn, field, tick, para, acts, headOf } from './solio-work-kit.mjs';
import { dayKo, num, numOf } from './solio-work-model.mjs';

const AT = 'd:hours', DAYS = Object.freeze([[1, '월'], [2, '화'], [3, '수'], [4, '목'], [5, '금'], [6, '토'], [0, '일']]);
const LEADS = Object.freeze([[0, '바로 됩니다'], [1, '1시간'], [2, '2시간'], [3, '3시간'], [4, '4시간'], [6, '6시간'], [12, '12시간'], [24, '하루'], [48, '이틀'], [72, '사흘'], [168, '일주일']]);

/* 칸에 채울 값과, 칸에서 읽은 값. 고르기만 하고 「더하기」를 누르지 않은 쉬는 날도 함께 읽어 빠뜨리지 않는다 */
const begin = x => ({ open: x.open, close: x.close, ...Object.fromEntries(DAYS.map(([i]) => [`w${i}`, x.closed.includes(i)])), off: x.holidays, day: '', lead: x.leadHours === null ? '' : String(x.leadHours), max: x.dayLimit ? String(x.dayLimit) : '', miss: '' });
const read = f => ({ open: f.open, close: f.close, closed: DAYS.filter(([i]) => f[`w${i}`]).map(([i]) => i).sort(), holidays: [...new Set([...f.off, f.day].filter(Boolean))].sort(), leadHours: f.lead === '' ? null : Number(f.lead), dayLimit: numOf(f.max) });
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b), dirty = f => !same(read(f), read(f.from));
/* 손대지 않은 칸은 늘 지금 저장된 값을 보인다. 적는 사이 견적 비서에서 고쳤으면 고치던 칸만 두고 나머지를 새 값으로 바꾼다 */
function formOf(c) {
  const key = JSON.stringify(c.w.hours), f = c.form(AT);
  if (f.base === key) return f;
  const now = begin(c.w.hours);
  for (const k of Object.keys(now)) if (!f.from || same(f[k], f.from[k])) f[k] = now[k];
  return Object.assign(f, { from: now, base: key });
}
const missing = v => (!v.open || !v.close ? { at: v.open ? 'close' : 'open', text: '여는 시각과 닫는 시각을 적어 주세요.' }
  : v.open >= v.close ? { at: 'close', text: '닫는 시각은 여는 시각보다 늦어야 합니다. 자정을 넘겨 여는 가게는 23:59로 적어 주세요.' }
    : v.closed.length > 6 ? { at: 'w1', text: '하루는 열어야 합니다. 쉬는 요일을 다시 골라 주세요.' }
      : v.leadHours === null ? { at: 'lead', text: '준비에 걸리는 시간을 골라 주세요.' }
        : !(v.dayLimit >= 1 && v.dayLimit <= 9999) ? { at: 'max', text: '하루에 받을 수 있는 수량을 적어 주세요.' }
          : v.holidays.length > 90 ? { at: 'day', text: '따로 쉬는 날은 90일까지 적을 수 있습니다.' } : null);

/* 적는 칸. save는 저장 단추가 할 일의 이름이고(새 견적에서는 저장한 뒤 되는 시간을 바로 찾는다), rest는 그 곁에 설 단추다 */
export function hoursFields(c, save = 'hoursSave', ...rest) {
  const x = c.w.hours, f = formOf(c), odd = f.lead !== '' && !LEADS.some(([v]) => String(v) === f.lead), changed = dirty(f);
  return [
    // 본체의 글은 어디서 저장하는지를 말한다. 그 칸이 바로 아래에 있으니 자리만 바꿔 말한다
    x.say ? para(x.say.replace('가게 업무의 자료 탭에서 「영업시간」을', '아래에서'), 'tip bad') : !x.saved && x.open ? para('내 가게 정보에 적어 두신 것을 옮겨 적었습니다. 맞는지 보고 저장해 주세요.', 'tip') : null,
    h('div', { key: 'hf', cls: 'fs' }, field(`${AT}|open`, '여는 시각', f.open, { type: 'time' }), field(`${AT}|close`, '닫는 시각', f.close, { type: 'time' }),
      h('div', { key: 'wds', cls: 'wds', role: 'group', 'aria-label': '쉬는 요일' }, h('span', { cls: 'f-l' }, '쉬는 요일'), DAYS.map(([i, name]) => tick(`${AT}|w${i}`, name, f[`w${i}`]))),
      field(`${AT}|lead`, '준비에 걸리는 시간', f.lead, { options: [['', '고르기'], ...LEADS.map(([v, name]) => [String(v), name]), ...(odd ? [[f.lead, `${num(f.lead)}시간`]] : [])] }),
      field(`${AT}|max`, '하루에 받을 수 있는 수량', f.max, { num: true, unit: '개', max: 4 }),
      h('div', { key: 'wdd', cls: 'wdd' }, field(`${AT}|day`, '따로 쉬는 날', f.day, { type: 'date', min: c.w.today }), btn('더하기', { do: 'hoursAdd' }, { off: !f.day, key: 'b:day' }))),
    f.off.length ? h('div', { key: 'hoff', cls: 'evs' }, f.off.map(d => { const name = dayKo(d, c.w.today); return h('div', { key: d, cls: 'ev' }, h('span', null, T(name)), btn('빼기', { do: 'hoursDrop', day: d }, { small: true, text: true, key: 'x', say: `${name} 빼기` })); })) : null,
    x.hourly ? para(`한 시간에 ${num(x.hourly)}개까지라고 적어 두신 것도 함께 봅니다.`, 'tip') : null,
    f.miss ? para(f.miss, 'tip bad') : null,
    acts(btn('영업시간 저장', { do: save }, { go: true, off: x.saved && !changed, key: 'go:hours' }), x.saved && changed ? btn('처음대로', { do: 'hoursBack' }, { text: true, key: 'b:back' }) : null, rest),
    x.saved && x.old ? para(`내 가게 정보의 「가격 구조」에 적어 두신 영업시간 줄은 이제 쓰지 않습니다. 소개서에 함께 나갈 수 있으니 지우셔도 됩니다.${x.hourly ? ' 「시간당 제작 한도」 줄은 계속 보고 있으니 남겨 주세요.' : ''}`, 'tip') : null,
  ];
}
export const hoursView = c => [headOf('자료', '영업시간', c.w.hours.saved ? '되는 시간을 찾을 때, 메일 문의에 답할 때, 문 여는 시간을 묻는 손님께 답할 때 모두 이 값을 씁니다.' : '한 번만 적어 주시면 손님이 받으실 수 있는 시간을 대신 찾아 드립니다. 쉬는 날이나 준비할 틈이 없는 때를 바라는 문의가 오면 미리 알려 드립니다.'), hoursFields(c)];
/* 목록에 설 한 줄. 09:00~18:00, 일요일 쉼. 저장했더라도 함께 볼 다른 줄이 걸려 있으면(say) 확인부터 청한다 */
export function hoursLine(x) {
  const off = DAYS.filter(([i]) => x.closed.includes(i)).map(([, name]) => `${name}요일`);
  return x.say ? '다시 확인해 주세요' : x.saved ? `${x.open}~${x.close}, ${off.length ? `${off.join(', ')} 쉼` : '쉬는 요일 없음'}` : x.open ? '맞는지 보고 저장해 주세요' : '아직 없음';
}
export async function saveHours(c) {
  const f = formOf(c), v = read(f), bad = missing(v);
  f.miss = bad?.text || '';
  if (bad) { c.draw(); c.focusField(`${AT}|${bad.at}`); return false; }
  if (!await c.run(() => c.studio('hours', { ...v, approved: true }, { look: w => w.hours }), '영업시간을 저장했습니다.')) return false;
  c.drop(AT);
  c.draw();
  return true;
}
export const hoursActs = {
  hoursAdd: c => { const f = formOf(c); Object.assign(f, { off: read(f).holidays, day: '' }); c.draw(); },
  hoursDrop: (c, a) => { const f = formOf(c); f.off = f.off.filter(d => d !== a.day); c.draw(); },
  hoursBack: c => { c.drop(AT); c.draw(); },
  hoursSave: async c => { await saveHours(c); },
};
