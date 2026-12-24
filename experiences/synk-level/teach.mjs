// 짧은 글을 AI 선생님에게 보여 주는 화면. 공부 화면(study.mjs)의 「내 글 고치기」 걸음 앞에 끼어든다.
// 켜고 지은 묶음에만 실린다(tools/build-synk-level.mjs의 teacher). 꺼져 있으면 이 파일도 글도 싣지 않는다.
//   ask 보내기 전의 안내 → wait 기다림 → ok 고친 문장 → 모범 답과 견주기
//   막히면 again(다시 보내기)이나 own(까닭)을 보이고, 어디서든 스스로 확인하는 물음으로 이어져 공부가 끝난다
// 다 끝낸 공부를 다시 열면 선생님을 부르지 않는다. 보냈다는 것과 받은 답은 하던 공부의 기록(words.teach)에 두었다가 끝내면 함께 지운다. 닫았다가 이어 해도 같은 글을 두 번 보내지 않는다
import TEACH from './content/teacher-copy.json' with { type: 'json' };
import { addCopy, around, glue } from './copy.mjs';
import { button, h, icon, quiet } from './dom.mjs';
import { fixedIn, withCovers } from './lib/fixes.mjs';
import { createTeacher, sendable, TEXT_MAX } from './lib/teacher.mjs';
import { lengthOf } from './lib/write.mjs';
import { placeOf } from './lib/unit.mjs';
import { sentencesIn } from './lib/text.mjs';

addCopy(TEACH);
const KEPT = 2000; // 하던 공부의 기록 한 칸에 들어가는 길이(lib/store.mjs)
const LATE = 1500; // 열려 있다는 답이 이보다 늦으면 이미 고치기 시작한 화면을 바꾸지 않는다

/** k 문의 도구, s 공부의 상태, tools 공부 화면의 그리는 도구. plan은 { hash, tasks }, link는 { post, login } */
export function createTeach({ k, s, keep, tools, plan, link }) {
  const { ui, T, store, calm, wide } = k, { L, raw, terms, inSky, page, label, mine, line, todo, draft, gapsFixed, taskTool, unitOf } = tools;
  const teacher = createTeacher({ post: link?.post ?? null, hash: plan.hash, lang: () => ui.lang });
  const flying = new Set(); // 답을 기다리는 공부들. 기다리지 않고 넘어간 공부가 다음 공부의 보내기를 막지 않는다
  const textsOf = (task) => (task.kind === 'gap' ? task.gaps.map((_, i) => s.run.words[`g${i + 1}`] ?? '') : [s.run.words.w ?? '']);
  const taskOf = (id) => `${id.slice(0, 3)}-${placeOf(id).day}`;
  const go = () => k.swap(k.draw, 1);
  /** 어디까지 왔는지를 적는다. sent 보냈고 답을 모른다, over 스스로 고친다, 그 밖은 받은 답 */
  function put(value) { if (value) s.run.words.teach = value; else delete s.run.words.teach; keep(); }
  function alone() { put('over'); s.run.teach.stage = 'over'; go(); }

  /** 공부를 폈다. 맡길 수 있는 과제면 열려 있는지 먼저 물어 둔다. 답을 모르는 동안과 닫혀 있을 때는 아무것도 달라지지 않는다 */
  function look() {
    const { run } = s, { task } = run.steps.at(-1), t = run.teach = { stage: null };
    if (!link?.post || !task || !plan.tasks.includes(taskOf(run.id)) || store.get().done.includes(run.id)) return;
    t.fixer = teacher.fixer(taskOf(run.id));
    const was = run.words.teach;
    if (was) { recall(t, was); return; }
    teacher.open({ fresh: true }).then(({ fix }) => {
      if (!fix || s.run !== run || t.stage) return;
      if (run.steps[run.at].kind !== 'fix') { t.open = true; return; }
      if (ui.view !== 'study' || s.check || Date.now() - t.since > LATE || document.activeElement?.matches('textarea') || document.querySelector('dialog[open]')) return;
      t.open = true; go();
    });
  }
  function recall(t, was) {
    if (was === 'over') t.stage = 'over';
    else if (was === 'sent') Object.assign(t, flying.has(s.run.id) ? { stage: 'wait' } : { stage: 'own', why: 'lost' });
    else try { t.got = JSON.parse(was); t.stage = 'ok'; } catch { t.stage = 'over'; }
  }

  async function send(task) {
    const { run } = s, t = run.teach, texts = textsOf(task);
    if (flying.has(run.id) || !sendable(texts)) return;
    flying.add(run.id); t.stage = 'wait'; put('sent'); go();
    const got = await t.fixer(texts), here = s.run;
    flying.delete(run.id);
    if (here?.id !== run.id || here.words.teach !== 'sent') return; // 기다리지 않고 이어 갔거나 다른 공부를 폈다
    const now = here.teach;
    now.fixer = t.fixer; // 닫았다가 이어 해도 몇 번 막혔는지는 이어서 센다
    if (got.way === 'ok') {
      now.got = { texts, covers: got.covers, fixes: got.fixes }; now.stage = 'ok';
      const kept = JSON.stringify(now.got);
      put(kept.length <= KEPT ? kept : 'sent');
    } else {
      now.stage = got.way; now.why = got.why;
      put(got.way === 'again' || got.login ? null : 'over'); // 가지 않은 글은 다시 보낼 수 있다
    }
    if (ui.view === 'study') go();
  }

  /** 지금 「내 글 고치기」 걸음에 설 화면. 선생님이 설 자리가 아니면 null이고, 그때는 늘 하던 대로 스스로 고친다 */
  function view(task) {
    const t = s.run.teach;
    if (!t?.fixer || s.check) return null;
    t.since ??= Date.now();
    if (!t.stage && t.open) t.stage = sendable(textsOf(task)) ? 'ask' : 'over';
    return VIEWS[t.stage]?.(task, t) ?? null;
  }
  /** 물음과 까닭 한 줄, 내 글. 큰 화면에서는 내 글이 왼쪽 지면에 서고 물음은 판의 제목이 된다 */
  function stand(title, kids, text, dock, live = false) {
    const said = live ? h('div', { role: 'status', class: 'heed' }, kids) : h('div', { class: 'heed' }, kids);
    if (wide.matches) return { leaf: page([label(T('write_mine')), text]), body: [todo(title), said], dock };
    return { sky: inSky('title', null, title, { lang: ui.lang }), body: [said, text], dock };
  }
  const fine = (id) => mine(glue(ui.lang, T(id)), 'how');
  const ASKED = { 'data-asked': '' }; // 글을 내보내거나 밖으로 나가는 단추. 화면 어디서나 듣는 엔터로는 눌리지 않는다(study.mjs의 key)
  const self = () => quiet(T('teach_self'), alone);
  const VIEWS = {
    ask(task) {
      const long = mine('', 'fine'), go = button(T('teach_send'), () => send(task), ASKED);
      const tell = () => { const texts = textsOf(task), n = Math.max(...texts.map(lengthOf)); go.disabled = !sendable(texts); long.hidden = n <= TEXT_MAX; long.textContent = T('found_long', { n, least: 1, most: TEXT_MAX }); };
      // 지울 것이 있으면 보내기 전에 고친다. 단추는 고치는 동안 자리만 지킨다
      const edit = h('button', { type: 'button', class: 'link', lang: ui.lang, onclick: () => own.el.querySelector('.sheet')?.click() }, T('fix_edit'), icon('edit'));
      const own = task.kind === 'gap' ? null : draft({ ...task, see: null }, tell, (on) => { edit.disabled = on; }), text = h('div', { class: 'own', oninput: tell }, long, ...(own ? [own.el, edit] : [gapsFixed(task)]));
      own?.read(); tell();
      return stand(T('teach_ask_h'), h('ul', { class: 'facts terms', lang: ui.lang }, ['teach_ask_1', 'teach_ask_2', 'teach_ask_3'].map((id) => h('li', {}, T(id)))), text, [self(), go]);
    },
    wait(task) {
      const gap = task.kind === 'gap', texts = textsOf(task), lines = gap ? texts.filter((x) => x.trim()) : sentencesIn(texts[0].trim());
      const parts = lines.map((x) => h('span', {}, x));
      // 선생님이 읽는 차례대로 문장이 하나씩 또렷해진다
      if (!calm.matches) parts.forEach((el, i) => { const n = parts.length + 1, dim = 'rgb(117,117,117)', on = 'rgb(10,10,10)'; el.animate([{ color: dim, offset: 0 }, { color: dim, offset: i / n }, { color: on, offset: (i + 0.35) / n }, { color: on, offset: (i + 0.9) / n }, { color: dim, offset: Math.min(1, (i + 1.25) / n) }, { color: dim, offset: 1 }], { duration: n * 1500, iterations: Infinity }); });
      return stand(T('teach_wait_h'), [fine('teach_wait_p')], h('p', { class: `sheet${gap ? ' rows' : ''}` }, gap ? parts : parts.flatMap((el, i) => [i ? ' ' : '', el])), [self()], true);
    },
    again: (task) => stand(T('teach_again_h'), [fine('teach_again_p')], mineNow(task), [self(), button(T('teach_resend'), () => send(task), ASKED)]),
    own(task, { why }) {
      const out = why === 'login' && Boolean(link.login), over = button(T('teach_go'), alone);
      if (!out) return stand(T(why === 'limit' ? 'teach_limit_h' : 'teach_own_h'), [fine('teach_own_p')], mineNow(task), [over]);
      return stand(T('teach_login_h'), [fine('teach_login_p')], mineNow(task), [self(), button(T('teach_login'), () => { keep(); link.login(); }, ASKED)]);
    },
    ok(task, { got }) {
      const gap = task.kind === 'gap', n = got.fixes.length, missing = got.covers.filter((c) => !c.ok).map(({ id }) => sayOf(task, id)).filter(Boolean), told = new Set();
      const over = button(T('next'), () => { s.run.teach.stage = 'over'; s.check = task.check.length; s.model = 0; go(); });
      const rows = fixedIn(got.texts, got.fixes, gap).map((row) => h('div', { class: 'edit' }, edited(row, gap), row.rules.filter((id) => !told.has(id) && told.add(id)).map(card)));
      const sky = n ? { number: { label: T('teach_got'), ...around(ui.lang, 'teach_places', 'n', n) } } : { sky: inSky('title', null, T('teach_none_h'), { lang: ui.lang }) };
      return { ...sky, body: [n ? null : h('div', { class: 'heed' }, mine(glue(ui.lang, T('teach_none_p')), 'turned')), ...(n ? rows : [mineNow(task)]), missing.length ? h('div', { class: 'seen', lang: ui.lang }, missing.map((what) => line(false, T('found_no', { what })))) : null], dock: [taskTool(task), over] };
    },
  };
  /** 답을 못 받았을 때 곁에 그대로 서 있는 내 글 */
  function mineNow(task) {
    const texts = textsOf(task);
    return task.kind === 'gap' ? h('p', { class: 'sheet rows' }, texts.filter((x) => x.trim()).map((x) => h('span', {}, x))) : h('p', { class: 'sheet' }, texts[0]);
  }
  /** 고친 문장이 크게 서고, 내가 쓴 문장은 그 아래에 옅게 남는다. 달라진 말만 짚는다 */
  function edited({ at, old, now, rules: _ }, gap) {
    const inked = (parts) => parts.map(([part, on]) => (on ? h('b', {}, part) : part)), name = (id) => h('span', { class: 'vh', lang: ui.lang }, `${T(id)}: `);
    if (!now.length) return [h('p', { class: 'turned', lang: ui.lang }, T('teach_drop', { from: old.map(([part]) => part).join('') }))];
    return [gap && at ? h('p', { class: 'label' }, `( ${at} )`) : null, h('p', { class: 'turned' }, name('teach_new'), inked(now)), h('p', { class: 'was' }, name('teach_old'), inked(old))];
  }
  /** 고친 까닭은 이미 배운 문형 풀이 그대로다. 싣지 않은 단원의 것이면 고친 문장만 둔다 */
  function card(id) {
    const [unit, name] = id.split('/'), item = unitOf(unit)?.items.find((x) => x.id === name);
    return item?.how ? h('div', { class: 'how use', lang: ui.lang }, h('p', { class: 'name', lang: 'ko' }, item.show ?? item.ko), sentencesIn(raw(item.how)).map((x) => h('p', {}, terms(x, item.core ?? [(item.show ?? item.ko).replace(/^-/, '')])))) : null;
  }
  /** 「m3」이나 「b2.m1」이 가리키는 꼭 들어갈 말 */
  function sayOf(task, id) {
    const [, b, m] = /^(?:b(\d+)\.)?m(\d+)$/.exec(id) ?? [], say = (b ? task.gaps?.[b - 1]?.must : task.must)?.[m - 1]?.say;
    return say ? L(say) : null;
  }
  /** 기계가 찾은 것(found)에 선생님이 찾은 것을 더한다. at은 몇째 빈칸인지 */
  function must(found, task, at = 0) {
    const got = s.run?.teach?.got;
    if (!got) return found;
    return withCovers(found, found.map((_, i) => `${task.kind === 'gap' ? `b${at + 1}.` : ''}m${i + 1}`), got.covers, textsOf(task)[at] === got.texts[at]);
  }
  return { look, view, must };
}
