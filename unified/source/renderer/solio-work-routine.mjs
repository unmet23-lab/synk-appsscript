/* 「가게 업무」 자주 하는 일 탭(2026-12-22). 되풀이하는 할 일, 매주 만드는 보고서, 한 번에 저장하는 버튼을 한 목록에 세운다.
   셋 다 「한 번 정해 두면 다음부터 저절로 챙기는 것」이라 한 자리에 두고, 새로 만들 때만 무엇을 만들지 고른다 */
import { h, T, btn, field, tick, para, sub, headOf, acts, listRow, listGroup, draftBox } from './solio-work-kit.mjs';
import { checkCards, dayKo, dayOfWeek, everyKo, KIND_LABELS, KIND_ORDER, lessonName, lessonSay, routineGroups } from './solio-work-model.mjs';
import { cardBody } from './solio-work-data.mjs';

const EVERY = [['1', '매일'], ['7', '매주'], ['14', '2주마다'], ['28', '4주마다']], WEEKDAYS = [1, 2, 3, 4, 5, 6, 0].map(n => [String(n), dayOfWeek(n)]);
const jobOf = (c, key = c.sel) => c.w.routine.jobs.find(j => `job:${j.id}` === key), lessonOf = (c, key = c.sel) => c.w.training?.list?.find(l => `lesson:${l.id}` === key), recipeOf = (c, key = c.sel) => (c.data?.recipes || []).find(r => `recipe:${r.id}` === key);
const NEW = ['new', 'new-job', 'new-lesson', 'new-recipe'];

export function routineList(c) {
  const groups = routineGroups(c.w, c.data?.recipes);
  return [groups.map(g => listGroup(g.key, g.title, g.rows.map(r => listRow(r, c.sel === r.id)))),
    !groups.length ? h('p', { key: 'none', cls: 'none' }, '아직 정해 둔 일이 없습니다.') : null,
    h('div', { key: 'add', cls: 'none' }, btn('새로 만들기', { do: 'pickRow', id: 'new' }, { icon: 'plus', pressed: NEW.includes(c.sel) }))];
}
export const routineFirst = c => routineGroups(c.w, c.data?.recipes)[0]?.rows[0]?.id || 'new';
export const routineHas = (c, key) => NEW.includes(key) || !!(jobOf(c, key) || lessonOf(c, key) || recipeOf(c, key));

const sure = (c, label, act) => (c.s.sure === c.sel ? h('span', { key: 'q', cls: 'qs' }, btn('정말 지우기', act, { cls: 'bad', key: 'y' }), btn('그대로 두기', { do: 'sure', id: '' }, { text: true, key: 'n' })) : btn(label, { do: 'sure', id: c.sel }, { text: true, key: 'a' }));
export function routineDetail(c) {
  const j = jobOf(c);
  if (j) return jobView(c, j);
  const l = lessonOf(c);
  if (l) return lessonView(c, l);
  const r = recipeOf(c);
  if (r) return recipeView(c, r);
  return NEW_VIEWS[c.sel]?.(c) || null;
}
function jobView(c, j) {
  const t = c.w.today, due = !j.paused && j.next <= t, wait = c.forms[`tick:${j.id}`] || {}, on = i => (i in wait ? wait[i] : j.checked.includes(i)), all = j.steps.every((_, i) => on(i));
  return [headOf(j.paused ? '쉬는 일' : due ? '오늘 할 일' : '다음 차례', j.title, j.paused ? '쉬는 동안에는 알려 드리지 않습니다.' : due ? `${everyKo(j.every)} 하는 일입니다. ${j.next < t ? `${dayKo(j.next, t)}부터 기다리고 있습니다.` : '끝낸 단계를 눌러 주세요.'}` : `${dayKo(j.next, t)}에 다시 알려 드립니다. ${everyKo(j.every)} 하는 일입니다.`),
    h('div', { key: 'steps', cls: 'steps' }, j.steps.map((text, i) => tick(`tick:${j.id}|${i}`, text, on(i), { off: !due }))),
    acts(due ? btn('이번 차례 끝내기', { do: 'jobDone', id: j.id }, { go: true, off: !all || !!Object.keys(wait).length, key: 'go:done' }) : null, btn(j.paused ? '다시 하기' : '쉬기', { do: 'jobPause', id: j.id }, { go: j.paused, key: 'b:pause' }), sure(c, '지우기', { do: 'jobDrop', id: j.id })),
    due && !all ? para('단계를 모두 누르면 이번 차례를 끝낼 수 있습니다.', 'tip') : null, j.last ? para(`지난번에는 ${dayKo(j.last, t)} 끝내셨습니다.`, 'tip') : null];
}
function lessonView(c, l) {
  const card = (c.data?.cards || []).find(x => x.id === `lesson-${l.id}`), off = c.w.training.detached;
  return [headOf('매주 만드는 보고서', lessonName(l.title), off ? '이 보고서를 만들던 업무 폴더와 연결이 끊겨 있습니다. 그 폴더를 다시 연결하면 이어서 만듭니다.' : l.enabled ? `${dayOfWeek(l.day)}마다 업무 폴더의 최신 표로 만듭니다. ${lessonSay(l)}` : '쉬는 동안에는 만들지 않습니다.'),
    card && !off ? cardBody(c, card, { bare: true }) : null,
    acts(off ? btn('업무 폴더 보기', { do: 'to', tab: 'data', id: 'folder' }, { key: 'b:folder' }) : btn(l.enabled ? '쉬기' : '다시 하기', { do: 'lessonPause', id: l.id }, { go: !l.enabled, key: 'b:pause' }), sure(c, '지우기', { do: 'lessonDrop', id: l.id }))];
}
function recipeView(c, r) {
  const ready = r.kinds.filter(k => checkCards(c.data).some(x => x.kind === k && x.canExport));
  return [headOf('한 번에 저장하는 버튼', r.name, ready.length ? `${c.data.source ? '업무 폴더 안의 새 폴더에' : '고르신 곳에'} 차례대로 저장합니다.` : '지금은 저장할 것이 없습니다. 자료가 준비되면 누를 수 있습니다.'),
    h('ol', { key: 'ks', cls: 'kinds' }, r.kinds.map(k => h('li', { key: k, cls: ready.includes(k) ? '' : 'off' }, h('span', null, KIND_LABELS[k] || k), h('span', null, ready.includes(k) ? '준비됨' : '없음')))),
    acts(btn('모두 저장하기', { do: 'recipeRun', id: r.id }, { go: true, off: !ready.length, key: 'go:run' }), sure(c, '지우기', { do: 'recipeDrop', id: r.id }))];
}
const choice = (id, title, text) => h('button', { type: 'button', key: id, cls: 'big', act: { do: 'pickRow', id } }, h('b', null, title), h('span', null, text));
const NEW_VIEWS = {
  new: () => [headOf('자주 하는 일', '무엇을 정해 둘까요?', '한 번 정해 두면 다음부터 제때 챙겨 드립니다.'), h('div', { key: 'bigs', cls: 'bigs' }, choice('new-job', '되풀이하는 할 일', '발주나 정산처럼 매주 하는 일을 순서대로 적어 두고, 그날이 되면 오늘 목록에서 알려 드립니다.'),
    choice('new-lesson', '매주 만드는 보고서', '업무 폴더의 표에서 볼 것을 한 번 골라 두면, 정한 요일마다 같은 보고서를 만들어 둡니다.'), choice('new-recipe', '한 번에 저장하는 버튼', '정산 자료나 안내 글처럼 함께 쓰는 것을 묶어 버튼 하나로 저장합니다.'))],
  'new-job': c => {
    const all = c.w.routine.templates, mine = c.w.setup.saved.industry, first = all[mine] ? mine : Object.keys(all)[0] || '기타', of = k => ({ industry: k, title: all[k]?.[0] || '', steps: (all[k] || []).slice(1).join('\n') }), f = c.form('r:job', () => ({ ...of(first), every: '7', date: c.w.today })), steps = f.steps.split('\n').map(s => s.trim()).filter(Boolean);
    return [headOf('새로 만들기', '되풀이하는 할 일', '업종에 맞춰 적어 두었습니다. 가게에 맞게 고쳐 쓰세요.'), h('div', { key: 'fs', cls: 'fs' }, field('r:job|industry', '업종', f.industry, { options: Object.keys(all).map(k => [k, k]) }), field('r:job|every', '얼마마다 하나요', f.every, { options: EVERY }), field('r:job|title', '무슨 일인가요', f.title, { max: 80, wide: true }), field('r:job|steps', '한 줄에 한 단계씩', f.steps, { rows: 5, wide: true, max: 1000 }), field('r:job|date', '언제부터 하나요', f.date, { type: 'date', min: c.w.today })),
      steps.length > 12 ? para('단계는 열두 개까지 적을 수 있습니다.', 'tip bad') : f.date && f.date < c.w.today ? para('시작하는 날은 오늘이나 그 뒤로 골라 주세요.', 'tip bad') : null, acts(btn('이 일 만들기', { do: 'jobAdd' }, { go: true, off: !f.title.trim() || !steps.length || steps.length > 12 || !(f.date >= c.w.today), key: 'go:job' }))];
  },
  'new-lesson': c => {
    const t = c.w.training, src = t?.sources || {}, names = Object.keys(src);
    if (!t || t.detached || !names.length) return [headOf('새로 만들기', '매주 만드는 보고서', '보고서는 업무 폴더에 있는 사업자료 파일의 표로 만듭니다. 먼저 업무 폴더를 연결해 주세요.'), acts(btn('업무 폴더 보기', { do: 'to', tab: 'data', id: 'folder' }, { go: true, key: 'go:folder' }))];
    const f = c.form('r:lesson', () => ({ sheet: names[0], filter: '', period: '전체', group: '', value: '건수', sort: '높은 순', day: '1', got: null })), v = spec(c, f), s = src[v.sheet], got = tried(c, f), one = list => list.map(x => [x, x]);
    return [headOf('새로 만들기', '매주 만드는 보고서', '볼 것을 골라 지금 표로 먼저 확인해 보세요. 마음에 들면 매주 같은 것을 만들어 둡니다.'),
      h('div', { key: 'fs', cls: 'fs' }, field('r:lesson|sheet', '어느 표', v.sheet, { options: one(names) }), field('r:lesson|group', '무엇별로', v.group, { options: one(s.groups) }), field('r:lesson|value', '무엇을 더하나요', v.value, { options: one(['건수', ...s.values]) }), field('r:lesson|sort', '차례', v.sort, { options: one(['높은 순', '낮은 순']) }), (s.allowed || []).length ? field('r:lesson|filter', '어떤 것만', v.filter, { options: [['', '모두'], ...one(s.allowed)] }) : null, s.date ? field('r:lesson|period', '기간', v.period, { options: one(['전체', '지난 7일']) }) : null, field('r:lesson|day', '무슨 요일마다', f.day, { options: WEEKDAYS })),
      got ? draftBox({ label: '지금 표로 만든 보고서', text: got.preview }) : null,
      acts(btn(got ? '매주 이대로 만들기' : '지금 표로 보기', { do: got ? 'lessonSave' : 'lessonTry' }, { go: true, key: `go:${got ? 'save' : 'try'}` }))];
  },
  'new-recipe': c => {
    const f = c.form('r:recipe', () => ({ name: '', kinds: [] })), have = haveKinds(c), kinds = pickedKinds(c, f), hint = (c.data?.suggestion || []).filter(k => have.includes(k));
    return [headOf('새로 만들기', '한 번에 저장하는 버튼', have.length ? '저장할 차례대로 눌러 주세요.' : '확인할 것이 생기면 묶을 수 있습니다. 업무 폴더를 연결하면 정산이나 안내 글을 만들어 드립니다.'),
      have.length ? [h('div', { key: 'ks', cls: 'picks' }, have.map(k => { const n = kinds.indexOf(k); return h('button', { type: 'button', key: k, cls: `pk${n < 0 ? '' : ' on'}`, act: { do: 'recipeKind', kind: k }, 'aria-pressed': String(n >= 0) }, h('i', { cls: 'nm', 'aria-hidden': 'true' }, n < 0 ? '' : String(n + 1)), KIND_LABELS[k]); })),
        hint.length > 1 && !kinds.length ? btn('자주 쓰신 차례로 고르기', { do: 'recipeHint', kinds: hint }, { text: true, key: 'b:hint' }) : null, h('div', { key: 'fs', cls: 'fs' }, field('r:recipe|name', '버튼 이름', f.name, { max: 32, wide: true, hint: '월말에 보낼 것' })),
        acts(btn('이 버튼 만들기', { do: 'recipeAdd' }, { go: true, off: !f.name.trim() || !kinds.length, key: 'go:recipe' }))] : acts(btn('업무 폴더 보기', { do: 'to', tab: 'data', id: 'folder' }, { go: true, key: 'go:folder' }))];
  },
};
/* 버튼 하나로 묶을 것. 고른 뒤에 자료가 바뀌어 사라진 것은 빼고 본다. 화면의 번호와 저장하는 차례가 이 목록을 함께 쓴다 */
const haveKinds = c => KIND_ORDER.filter(k => checkCards(c.data).some(x => x.kind === k)), pickedKinds = (c, f) => { const have = haveKinds(c); return f.kinds.filter(k => have.includes(k)); };
/* 고른 값. 업무 폴더의 표가 바뀌어 없어진 것을 골라 두었으면 지금 있는 것으로 본다. 화면과 요청이 이 값을 함께 쓴다 */
const spec = (c, f) => { const src = c.w.training.sources, sheet = Object.hasOwn(src, f.sheet) ? f.sheet : Object.keys(src)[0], s = src[sheet]; return { sheet, filter: (s.allowed || []).includes(f.filter) ? f.filter : '', period: s.date ? f.period : '전체', group: s.groups.includes(f.group) ? f.group : s.groups[0], value: ['건수', ...s.values].includes(f.value) ? f.value : '건수', sort: f.sort, day: Number(f.day) }; };
/* 지금 표로 본 것. 그사이 표가 바뀌었으면 다시 보게 한다 */
const tried = (c, f) => (f.got && JSON.stringify(f.got.spec) === JSON.stringify(spec(c, f)) ? f.got : null);
const routine = (c, j, value, ok) => c.run(() => c.daily('routine', { id: j.id, next: j.next, ...value }, { look: w => w.routine.jobs.find(x => x.id === j.id)?.next }), ok);
const jobBy = (c, a) => c.w.routine.jobs.find(j => j.id === a.id);
const fresh = (list, before) => list.find(x => !before.has(x.id));
export const routineActs = {
  jobAdd: c => {
    const f = c.forms['r:job'], before = new Set(c.w.routine.jobs.map(j => j.id));
    return c.run(async () => { await c.daily('routine', { op: 'add', industry: f.industry, title: f.title.trim(), steps: f.steps.split('\n').map(s => s.trim()).filter(Boolean), every: Number(f.every), date: f.date }); c.drop('r:job'); const j = fresh(c.w.routine.jobs, before); if (j) c.pick(`job:${j.id}`); }, '할 일을 만들었습니다. 그날이 되면 오늘 목록에서 알려 드립니다.');
  },
  jobDone: (c, a) => { const j = jobBy(c, a); return j && routine(c, j, { op: 'complete' }, '이번 차례를 끝냈습니다.'); },
  jobPause: (c, a) => { const j = jobBy(c, a); return j && routine(c, j, { op: 'pause' }, j.paused ? '다시 챙겨 드립니다.' : '쉬는 일로 옮겼습니다.'); },
  jobDrop: (c, a) => { const j = jobBy(c, a); return j && routine(c, j, { op: 'remove', approved: true }, '할 일을 지웠습니다.'); },
  lessonTry: c => { const f = c.forms['r:lesson'], s = spec(c, f); return c.run(async () => { const { response } = await c.studio('train', { op: 'preview', spec: s }); f.got = { preview: response.training.preview, stamp: response.training.stamp, spec: s }; }, ''); },
  lessonSave: c => {
    const f = c.forms['r:lesson'], before = new Set((c.w.training.list || []).map(l => l.id));
    return c.run(async () => { await c.studio('train', { op: 'save', spec: f.got.spec, stamp: f.got.stamp }); c.drop('r:lesson'); const l = fresh(c.w.training?.list || [], before); if (l) c.pick(`lesson:${l.id}`); }, `${dayOfWeek(Number(f.day))}마다 같은 보고서를 만들어 둡니다.`);
  },
  lessonPause: (c, a) => c.run(() => c.studio('train', { op: 'toggle', id: a.id }), '저장했습니다.'),
  lessonDrop: (c, a) => c.run(() => c.studio('train', { op: 'delete', id: a.id }), '보고서를 지웠습니다.'),
  recipeKind: (c, a) => { const f = c.forms['r:recipe'], kinds = pickedKinds(c, f); f.kinds = kinds.includes(a.kind) ? kinds.filter(k => k !== a.kind) : [...kinds, a.kind]; c.draw(); },
  recipeHint: (c, a) => { c.forms['r:recipe'].kinds = [...a.kinds]; c.draw(); },
  recipeAdd: c => { const f = c.forms['r:recipe'], before = new Set((c.data?.recipes || []).map(r => r.id)); return c.run(async () => { await c.ops('saveRecipe', { name: f.name.trim(), kinds: pickedKinds(c, f) }); c.drop('r:recipe'); const r = fresh(c.data?.recipes || [], before); if (r) c.pick(`recipe:${r.id}`); }, '버튼을 만들었습니다.'); },
  recipeRun: (c, a) => c.run(async () => { const { data } = await c.ops('runRecipe', { id: a.id }, { look: d => checkCards(d).filter(x => x.canExport).map(x => [x.id, x.title]) }); c.toast(data?.message || '차례대로 저장했습니다.'); }, ''),
  recipeDrop: (c, a) => c.run(() => c.ops('removeRecipe', { id: a.id }), '버튼을 지웠습니다.'),
};
/* 단계는 누르는 대로 켜지고, 저장이 안 되면 제자리로 돌아온다 */
export function routineField(c, form, name, value) {
  if (form === 'r:job' && name === 'industry') { const [title = '', ...steps] = c.w.routine.templates[value] || []; Object.assign(c.forms[form], { title, steps: steps.join('\n') }); }
  if (form === 'r:lesson') c.forms[form].got = null;
  if (!form.startsWith('tick:')) return;
  const j = c.w.routine.jobs.find(x => x.id === form.slice(5)), index = Number(name);
  if (!j) return;
  const done = () => { const f = c.forms[form]; if (f && f[name] === value) { delete f[name]; if (!Object.keys(f).length) c.drop(form); } };
  void c.quiet(() => c.daily('routine', { id: j.id, next: j.next, op: 'check', index, checked: value }, { look: w => w.routine.jobs.find(x => x.id === j.id)?.next }), done);
}
