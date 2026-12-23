#!/usr/bin/env node
// 단원 파일이 content/단원_작성기준.md를 지키는지 본다: node experiences/synk-level/tools/check-unit.mjs u13 [u14 …]
// 기계가 확실히 알 수 있는 것만 본다. 답이 정말 하나뿐인지, 말이 자연스러운지는 두 검수자가 본다.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ROOMS } from '../lib/stage.mjs';
import { citesOf, sentencesIn } from '../lib/text.mjs';
import { plain } from '../lib/unit.mjs';
import { look, spotsOf } from '../lib/write.mjs';

const HERE = import.meta.dirname, CONTENT = path.join(HERE, '../content');
const LANGS = ['ko', 'en', 'mn'], GAP = /\[\[\s*\]\]/g, HOLD = /\[\[([^\]]+)\]\]/g;
const isText = (v) => typeof v === 'string' && v.trim() === v && v.length > 0;
const count = (text) => text.split(/\s+/).filter(Boolean).length;
const syllables = (text) => (text.match(/[가-힣0-9A-Za-z]/g) ?? []).length;

/** 뼈대(strata)와 앞뒤 단원, 문항 창고를 받아 어긋난 곳을 모두 적어 준다. 빈 배열이면 통과다 */
export function checkUnit(u, { bone, later = [], bank = null, used = [], first = false } = {}) {
  const bad = [], say = (where, what) => bad.push(`${where}: ${what}`), ids = new Set(), lines = new Map();
  const id = (v, where) => { if (!isText(v)) say(where, 'id가 없다'); else if (ids.has(v)) say(where, `id가 겹친다 ${v}`); ids.add(v); };
  const clean = (t, where) => {
    if (!isText(t)) return say(where, '글이 비었거나 앞뒤에 빈칸이 있다');
    if (/[·—–…]|\p{Extended_Pictographic}/u.test(t)) say(where, `쓰지 않는 부호: ${t.slice(0, 50)}`);
    return null;
  };
  /** 몽골어 칸에 영어가 그대로 남은 것. 숫자와 「 」 안의 한국어뿐인 줄은 그대로 둔다 */
  const mongol = (t, where) => { const bare = isText(t) ? t.replace(/「[^」]*」/g, '') : ''; if (/[A-Za-z]/.test(bare) && !/[Ѐ-ӿ]/.test(bare)) say(where, `몽골어가 아니다: ${t.slice(0, 40)}`); };
  const three = (v, where, langs = LANGS) => {
    for (const l of langs) {
      clean(v?.[l], `${where}.${l}`);
      if (l !== 'ko' && isText(v?.[l]) && /[가-힣]/.test(v[l].replace(/「[^」]*」/g, ''))) say(`${where}.${l}`, `한국어가 「」 없이 섞였다: ${v[l].slice(0, 60)}`);
      if (l === 'mn') mongol(v?.[l], `${where}.${l}`);
    }
  };
  const once = (t, where) => { const k = plain(t.replace(/[[\]]/g, '')); if (lines.has(k)) say(where, `같은 문장이 ${lines.get(k)}에도 있다: ${t.slice(0, 40)}`); else lines.set(k, where); };
  const four = (list, where) => { if (!Array.isArray(list) || list.length !== 4 || !list.every(isText)) say(where, '보기가 넷이 아니다'); else if (new Set(list.map(plain)).size !== 4) say(where, '보기가 겹친다'); };

  /** 틀린 보기마다의 까닭. 고르기 물음(borrow)에서는 'why'로 적어 풀이의 둘째 문장을 그 까닭으로 쓸 수 있다 */
  const reasons = (q, where, borrow = false) => {
    if (q.no?.length !== 4 || q.no.some((x, i) => (x === null) !== (i === q.answer))) say(where, '틀린 보기마다의 까닭이 없거나 답의 자리가 비어 있지 않다');
    (q.no ?? []).forEach((x, i) => {
      if (borrow && x === 'why') { for (const l of LANGS) if (sentencesIn(q.why?.[l] ?? '').length < 2) say(`${where}.${i + 1}`, `풀이(${l})에 둘째 문장이 없다`); } else if (x) three(x, `${where}.${i + 1}`);
    });
  };

  if (u.schema !== 'synk-level-unit-1') say('schema', '꼴의 이름이 다르다');
  three(u.title, 'title');
  for (const [who, c] of Object.entries(u.cast ?? {})) { three(c.name, `cast.${who}`); if (!['남', '여'].includes(c.voice)) say(`cast.${who}`, 'voice는 남이나 여'); }
  const who = (w, where) => { if (w !== 'me' && !u.cast?.[w]) say(where, `cast에 없는 사람 ${w}`); };

  // 배우는 것
  const items = new Map();
  for (const x of u.items ?? []) {
    const at = `items.${x.id}`;
    if (items.has(x.id)) say(at, 'id가 겹친다');
    items.set(x.id, x);
    if (!['word', 'form'].includes(x.kind)) say(at, 'kind가 다르다');
    if (![1, 2, 3, 4].includes(x.day)) say(at, 'day는 1부터 4');
    three(x.mean, `${at}.mean`); three(x.line, `${at}.line`);
    if (x.kind === 'form') { three(x.how, `${at}.how`); if (!x.mark) say(at, '문형에는 mark가 있어야 한다'); }
    if (isText(x.line?.ko)) { if ((x.line.ko.match(HOLD) ?? []).length !== 1) say(`${at}.line`, '눈여겨볼 말 [[ ]]이 하나여야 한다'); once(x.line.ko, `${at}.line`); }
  }
  if (bone) {
    const want = [...bone.words.map((w) => w.word), ...bone.grammar.map((g) => g.form)], have = [...items.values()].map((x) => x.ko);
    for (const w of want) if (!have.includes(w)) say('items', `뼈대의 「${w}」가 없다`);
    for (const h of have) if (!want.includes(h)) say('items', `뼈대에 없는 「${h}」`);
    for (const b of [...bone.words, ...bone.grammar]) { const x = [...items.values()].find((i) => i.ko === (b.word ?? b.form)); if (x && Boolean(x.review) !== Boolean(b.review)) say(`items.${x.id}`, `review가 뼈대와 다르다`); }
  }
  for (const d of [1, 2, 3, 4]) {
    const of = [...items.values()].filter((x) => x.day === d), forms = of.filter((x) => x.kind === 'form').length, words = of.length - forms;
    if (forms !== 1 || words < 3 || words > 4) say(`${d}일`, `문형 ${forms}, 낱말 ${words}개(문형 하나와 낱말 셋이나 넷)`);
  }

  // 아직 안 배운 것이 먼저 나오는지
  const markOf = (x) => new RegExp(x.mark ?? `(?<![가-힣])${x.ko}`, 'u');
  const ahead = (day) => [...[...items.values()].filter((x) => x.day > day && !x.review), ...later.filter((x) => !x.review)].map((x) => ({ x, re: markOf(x) }));
  const early = new Map([1, 2, 3, 4, 5, 6].map((d) => [d, ahead(d)]));
  const fresh = (text, day, where, words = []) => {
    const bare = String(text ?? '').replace(/\[\[|\]\]/g, '');
    for (const { x, re } of early.get(day)) if (re.test(bare) && !(x.kind === 'word' && words.some((w) => w.ko.includes(x.ko)))) say(where, `${day}일에 아직 안 배운 「${x.ko}」: ${bare.match(re)[0]} (${bare.slice(0, 44)})`);
  };

  // 물음
  const spots = [0, 0, 0, 0];
  const quiz = (q, where, day) => {
    id(q.id, where); three(q.why, `${where}.why`);
    if (!isText(q.ko)) return say(where, '문장이 없다');
    clean(q.ko, where); once(q.ko, where); fresh(q.ko, day, where);
    const gaps = (q.ko.match(GAP) ?? []).length, holds = (q.ko.match(HOLD) ?? []).filter((h) => h.replace(/[[\]\s]/g, '')).length;
    if (q.kind === 'mean') { if (gaps) say(where, 'mean에는 빈칸이 없다'); if (holds > 1) say(where, '눈여겨볼 말은 하나까지'); for (const l of LANGS) four(q.options?.[l], `${where}.options.${l}`); (q.options?.mn ?? []).forEach((t) => mongol(t, `${where}.options.mn`)); }
    else if (gaps !== 1) say(where, `빈칸 [[ ]]이 ${gaps}개다`);
    if (q.kind === 'pick') { four(q.options, `${where}.options`); reasons(q, `${where}.no`, true); for (const o of q.options ?? []) fresh(o, day, `${where}.options`); }
    if (q.kind === 'type') {
      three(q.hint, `${where}.hint`);
      if (!Array.isArray(q.accept) || !q.accept.length || q.accept.length > 6 || !q.accept.every(isText)) say(where, 'accept가 하나에서 여섯이 아니다');
      else { if (new Set(q.accept.map(plain)).size !== q.accept.length) say(where, 'accept가 겹친다(띄어쓰기는 알아서 봐준다)'); if (isText(q.hint?.ko) && plain(q.hint.ko).includes(plain(q.accept[0]))) say(where, `hint에 답이 그대로 있다: ${q.accept[0]}`); if (plain(q.ko).includes(plain(q.accept[0])) && plain(q.accept[0]).length > 1) say(where, `문장에 답이 이미 있다: ${q.accept[0]}`); }
    } else if (![0, 1, 2, 3].includes(q.answer)) say(where, 'answer가 0부터 3이 아니다'); else spots[q.answer] += 1;
    if (!['mean', 'pick', 'type'].includes(q.kind)) say(where, 'kind가 다르다');
    return null;
  };
  for (const [xid, x] of items) {
    const three3 = (u.recall ?? []).filter((q) => q.item === xid);
    if (three3.map((q) => `${q.step}${q.kind}`).sort().join() !== '1mean,2pick,3type') say(`recall.${xid}`, '되살리기 물음이 mean, pick, type 하나씩이 아니다');
    three3.forEach((q) => { quiz(q, `recall.${q.id}`, Math.max(x.day, 1)); if (!String(q.id).startsWith(`${u.unit}-`)) say(`recall.${q.id}`, 'id는 단원 이름으로 시작한다'); });
  }
  if ((u.recall ?? []).some((q) => !items.has(q.item))) say('recall', 'items에 없는 것을 묻는다');
  if (first) { if (u.fill?.length !== 42) say('fill', `채움 물음이 ${u.fill?.length ?? 0}개다(42개)`); (u.fill ?? []).forEach((q) => { quiz(q, `fill.${q.id}`, 1); if (![1, 2, 3].includes(q.step)) say(`fill.${q.id}`, 'step은 1부터 3'); }); } else if (u.fill) say('fill', '첫 단원에만 둔다');

  // 날
  const room = (x, where) => { if (!ROOMS.includes(x.place)) say(where, `장소 사진의 이름(place)이 없거나 모르는 것이다: ${x.place}`); };
  const asks = (list, where, day, words) => {
    if (list?.length !== 5) say(where, `물음이 ${list?.length ?? 0}개다(다섯)`);
    (list ?? []).forEach((q) => { const at = `${where}.${q.id}`; id(q.id, at); clean(q.ask, at); four(q.options, at); three(q.why, `${at}.why`); reasons(q, `${at}.no`); [q.ask, ...(q.options ?? [])].forEach((t) => fresh(t, day, at, words)); if (![0, 1, 2, 3].includes(q.answer)) say(at, 'answer가 0부터 3이 아니다'); else spots[q.answer] += 1; });
  };
  const take = (t, where, day) => {
    if (!t) return say(where, '읽기나 듣기가 없다');
    const words = t.words ?? []; words.forEach((w, i) => { if (!isText(w.ko)) say(`${where}.words.${i}`, '낱말이 없다'); three(w.mean, `${where}.words.${w.ko}`); });
    clean(t.title, `${where}.title`);
    room(t, where);
    if (t.kind === 'read') {
      (t.paras ?? []).forEach((p, i) => { clean(p, `${where}.${i}`); fresh(p, day, `${where}.${i}`, words); });
      const n = count((t.paras ?? []).join(' ')), least = /회의록|게시물|안내|공지|메일/.test(t.shape ?? '') ? 200 : 350;
      if (n < least || n > 500) say(where, `${n}어절이다(${least}~500)`);
    } else if (t.kind === 'listen') {
      (t.lines ?? []).forEach((l, i) => { who(l.who, `${where}.${i}`); clean(l.ko, `${where}.${i}`); fresh(l.ko, day, `${where}.${i}`, words); });
      const n = syllables((t.lines ?? []).map((l) => l.ko).join(''));
      if (n < 430 || n > 750) say(where, `말한 글자가 ${n}자다(430~750)`);
      if (t.echo?.length !== 4 || t.echo.some((i) => !t.lines?.[i])) say(where, '따라 말할 줄 넷이 아니다');
    } else say(where, 'kind는 read나 listen');
    asks(t.questions, where, day, words);
    const whole = (t.paras ?? []).join('\n').replace(/\[\[|\]\]/g, '');
    (t.questions ?? []).forEach((q) => {
      const at = `${where}.${q.id}.proof`, real = (p) => (t.kind === 'read' ? isText(p) && whole.split(p).length === 2 : Boolean(t.lines?.[p]));
      // 답한 뒤 큰 화면에서는 근거가 든 문장만 사진 위에 크게 선다. 너무 길면 크게 설 수 없다
      const cited = t.kind === 'read' ? t.paras.flatMap((p) => citesOf(p.replace(/\[\[|\]\]/g, ''), q.proof ?? [])).flat() : [], long = cited.reduce((n, [part]) => n + [...part].length, 0);
      if (long > 140) say(at, `근거가 든 문장이 ${long}자다(140자까지)`);
      // 답을 정하는 말만 짚는다. 문장을 통째로 짚으면 사진 위의 글이 모두 굵어져 어디를 볼지 알 수 없다
      const held = cited.filter(([, on]) => on).reduce((n, [part]) => n + [...part].length, 0);
      if (long && held > long * 0.7) say(at, `근거가 든 문장 ${long}자 가운데 ${held}자를 짚었다. 답을 정하는 말만 짚는다`);
      // same은 풀이의 첫 문장이 근거가 든 문장과 같은 말이라는 뜻이다. 다른 말이 섞였으면 달지 않는다
      if (q.same) { const heads = (t2) => (String(t2).match(/[가-힣0-9]+/g) ?? []).filter((w) => w.length > 1).map((w) => w.slice(0, 2)), known = new Set(heads(cited.map(([part]) => part).join(''))), said = heads(sentencesIn(q.why?.ko ?? '')[0]); if (t.kind !== 'read' || said.filter((w) => known.has(w)).length < said.length / 2) say(at, '풀이의 첫 문장이 근거 문장과 다른 말인데 same이 달려 있다'); }
      if (!(q.proof?.length >= 1 && q.proof.length <= 3)) say(at, '근거가 하나에서 셋이 아니다');
      else for (const p of q.proof) {
        if (!real(p)) { say(at, `글에 꼭 한 번 나오는 토막이나 있는 줄의 번호가 아니다: ${String(p).slice(0, 40)}`); continue; }
        if (t.kind !== 'read') continue;
        // 짚은 말은 사진 위에서 굵게 서고 줄 끝에서 갈라지지 않는다. 그래서 짧아야 하고, 어절째 짚어야 한다
        const i = whole.indexOf(p), n = [...p].length;
        if (n > 16) say(at, `짚은 말이 ${n}자다(16자까지): ${p}`);
        if (!/[\s“‘(]/.test(whole[i - 1] ?? ' ') || !/[\s.,?!’”)]/.test(whole[i + p.length] ?? ' ')) say(at, `짚은 말이 어절 가운데서 끊긴다: ${p}`);
      }
    });
    return null;
  };
  const model = (m, task, where, day) => {
    clean(m, where); fresh(m, day, where);
    const r = look(m, task);
    if (!r.length.ok) say(where, `모범 답이 ${r.length.n}자다(${task.least}~${task.most})`);
    r.must.forEach((ok, i) => { if (!ok) say(where, `모범 답에 꼭 들어갈 말이 없다: ${task.must[i].any?.[0]}`); });
    if (!r.ending.ok) say(where, `모범 답의 말투가 다르다: ${r.ending.odd[0].slice(-24)}`);
  };
  const pair = (list, where) => { if (list?.length !== 2 || plain(list[0]) === plain(list[1])) say(where, '모범 답이 서로 다른 둘이 아니다'); return list ?? []; };
  /** 모범 답에서 굵게 설 말 하나. 줄 끝에서 갈라지지 않으니 짧고, 어절째 짚는다 */
  const held = (m, k, where) => {
    if (!isText(k) || m.split(k).length !== 2) return say(where, `모범 답에 꼭 한 번 나오는 말이 아니다: ${k}`);
    const i = m.indexOf(k), n = [...k].length;
    if (n > 16 || n > [...m].length * 0.6) say(where, `굵게 설 말이 ${n}자다(16자까지, 답의 열에 여섯까지): ${k}`);
    if (!/\s/.test(m[i - 1] ?? ' ') || !/[\s.,?!]/.test(m[i + k.length] ?? ' ')) say(where, `굵게 설 말이 어절 가운데서 끊긴다: ${k}`);
    return null;
  };
  const make = (t, where, day) => {
    if (!t) return say(where, '과제가 없다');
    three(t.ask, `${where}.ask`);
    room(t, where);
    if (!(t.check?.length >= 3 && t.check.length <= 4)) say(where, '스스로 볼 점이 셋이나 넷이 아니다');
    (t.check ?? []).forEach((c, i) => three(c, `${where}.check.${i}`));
    // 물음마다 글에서 볼 곳(lib/write.mjs의 spotsOf). 모범 답 가운데 하나에서라도 찾아져야 한다. 한 물음의 말 가운데는 「%」와 「퍼센트」처럼 서로 바꿔 쓰는 것도 있어 하나씩 따지지는 않는다
    if (['note', 'chart', 'essay'].includes(t.kind)) {
      if (t.see?.length !== t.check?.length) say(where, '물음마다 볼 곳(see)이 있어야 한다');
      (t.see ?? []).forEach((x, i) => { if (!t.models?.some((m) => spotsOf(m, x, t).length)) say(`${where}.see.${i}`, '모범 답에서 볼 곳을 찾지 못한다'); });
    }
    (t.facts ?? []).forEach((f, i) => { clean(f, `${where}.facts.${i}`); fresh(f, day, `${where}.facts.${i}`); });
    if (t.table && (!isText(t.table.title) || !t.table.rows?.every((r) => r.length === t.table.columns?.length))) say(`${where}.table`, '표의 칸 수가 맞지 않는다');
    if (t.kind === 'gap') {
      clean(t.text, `${where}.text`); fresh(t.text, day, `${where}.text`);
      if ((t.text?.match(/\[\[\d\]\]/g) ?? []).join() !== '[[1]],[[2]]' || t.gaps?.length !== 2) say(where, '빈칸이 둘이 아니다');
      (t.gaps ?? []).forEach((g, i) => { three(g.hint, `${where}.gaps.${i}.hint`); if (!g.must?.length || !g.must.every((m) => m.any?.length && m.any.every(isText))) say(`${where}.gaps.${i}`, '꼭 들어갈 말이 없는 빈칸이다'); (g.must ?? []).forEach((m, k) => three(m.say, `${where}.gaps.${i}.must.${k}`)); pair(g.models, `${where}.gaps.${i}`).forEach((m, k) => model(m, { must: g.must ?? [] }, `${where}.gaps.${i}.${k}`, day)); });
    } else if (t.kind === 'speak') {
      three(t.scene, `${where}.scene`);
      for (const l of LANGS) if (!t.scene?.[l]?.includes('{who}')) say(`${where}.scene.${l}`, '누가 묻는지({who})가 없다');
      if (t.turns?.length !== 5) say(where, `물음이 ${t.turns?.length ?? 0}개다(다섯)`);
      (t.turns ?? []).forEach((x, i) => { who(x.who, `${where}.${i}`); three(x, `${where}.${i}`); fresh(x.ko, day, `${where}.${i}`); pair(x.models, `${where}.${i}`).forEach((m, k) => { model(m, {}, `${where}.${i}.${k}`, day); held(m, x.keep?.[k], `${where}.${i}.keep.${k}`); }); });
    } else if (['note', 'chart', 'essay'].includes(t.kind)) {
      if (t.ending !== (t.kind === 'note' ? 'yo' : 'da')) say(where, 'ending이 다르다');
      if (!(t.least > 0 && t.most > t.least)) say(where, '글자 수의 범위가 없다');
      if (t.kind === 'essay' && (t.least !== 200 || t.most !== 300)) say(where, '53번은 200~300자다');
      if (t.kind !== 'note' && !t.table) say(where, '표가 없다');
      if (!(t.must?.length >= 2)) say(where, 'must가 둘보다 적다');
      (t.must ?? []).forEach((m, i) => { three(m.say, `${where}.must.${i}`); if (!m.any?.length || !m.any.every(isText)) say(`${where}.must.${i}`, 'any가 없다'); });
      pair(t.models, where).forEach((m, k) => model(m, t, `${where}.models.${k}`, day));
    } else say(where, 'kind가 다르다');
    return null;
  };
  if (u.days?.length !== 6) say('days', '여섯 날이 아니다');
  (u.days ?? []).forEach((d, i) => {
    const n = i + 1, at = `${n}일`, form = [...items.values()].find((x) => x.kind === 'form' && x.day === n);
    if (d.day !== n) say(at, 'day가 차례와 다르다');
    if (n <= 4) {
      if (d.scenes?.length !== 3) say(at, '장면이 셋이 아니다');
      (d.scenes ?? []).forEach((s) => {
        const w = `${at}.${s.id}`; id(s.id, w); three(s.where, `${w}.where`); room(s, w);
        if (!(s.lines?.length >= 4 && s.lines.length <= 6)) say(w, '줄이 넷에서 여섯이 아니다');
        (s.lines ?? []).forEach((l, k) => { who(l.who, `${w}.${k}`); three(l, `${w}.${k}`); fresh(l.ko, n, `${w}.${k}`); });
        if (form && !(s.lines ?? []).some((l) => markOf(form).test(l.ko ?? ''))) say(w, `그날의 문형 「${form.ko}」이 없다`);
      });
    }
    if (n <= 5) {
      const want = n === 5 ? 20 : 10;
      if (d.drill?.length !== want) say(at, `연습이 ${d.drill?.length ?? 0}개다(${want}개)`);
      (d.drill ?? []).forEach((q) => { quiz(q, `${at}.${q.id}`, n); if (!items.has(q.item)) say(`${at}.${q.id}`, 'items에 없는 것을 묻는다'); });
      if (n <= 4 && form && (d.drill ?? []).filter((q) => q.item === form.id).length < 6) say(at, '그날의 문형을 묻는 연습이 여섯보다 적다');
      take(d.take, `${at}.take`, n);
      if (d.take && d.take.kind !== (n === 1 || n === 3 || n === 5 ? 'read' : 'listen')) say(at, '1, 3, 5일은 읽기, 2, 4일은 듣기다');
    } else for (const key of ['listen', 'read']) {
      const list = d[key] ?? [];
      if (list.length !== 10 || new Set(list).size !== 10) say(`${at}.${key}`, '문항이 서로 다른 열 개가 아니다');
      for (const q of list) {
        const x = bank?.get(q);
        if (bank && !x) say(`${at}.${key}`, `문항 창고에 없거나 검수를 통과하지 못했다 ${q}`);
        else if (x && (key === 'listen') !== Boolean(x.audio)) say(`${at}.${key}`, `듣기와 읽기가 뒤바뀌었다 ${q}`);
        else if (x && ![3, 4].includes(x.targetGrade)) say(`${at}.${key}`, `3급이나 4급 문항이 아니다 ${q}`);
        if (used.includes(q)) say(`${at}.${key}`, `이미 다른 데서 쓰는 문항 ${q}`);
      }
    }
    make(d.make, `${at}.make`, n);
  });
  const all = spots.reduce((a, b) => a + b, 0);
  if (all >= 20 && Math.max(...spots) > all * 0.36) say('answer', `답의 자리가 치우쳤다 ${spots.join(', ')}`);
  return bad;
}

const PIECES = ['head', 'items', 'recall', 'fill', 'day1', 'day2', 'day3', 'day4', 'day5', 'day6'];
/** content/u13/ 폴더의 조각(head, items, recall, fill, day1 … day6)을 한 단원으로 잇는다. 아직 없는 조각은 비워 두고 검사가 알려 준다 */
export function loadUnit(name, dir = CONTENT) {
  const read = (piece) => { try { return JSON.parse(fs.readFileSync(path.join(dir, name, `${piece}.json`), 'utf8')); } catch (e) { if (e.code === 'ENOENT') return undefined; throw new Error(`${name}/${piece}.json: ${e.message}`); } };
  const got = Object.fromEntries(PIECES.map((p) => [p, read(p)]));
  return { ...got.head, items: got.items ?? [], recall: got.recall ?? [], ...(got.fill ? { fill: got.fill } : {}), days: [1, 2, 3, 4, 5, 6].map((n) => got[`day${n}`] ?? {}) };
}

export async function loadAll(names) {
  const strata = JSON.parse(fs.readFileSync(path.join(HERE, '../../../strata/topik-ii.units.json'), 'utf8')).units;
  const { PUBLISHED } = await import('../../topik-items/bank.mjs');
  const { PICKED } = await import('./make-check.mjs');
  const bank = new Map(PUBLISHED.map((x) => [x.id, x])), units = names.map((n) => loadUnit(n));
  return units.map((u) => {
    const name = u.unit.toUpperCase(), i = strata.findIndex((s) => s.id === name), next = strata[i + 1];
    const after = next && path.join(CONTENT, next.id.toLowerCase(), 'items.json'), later = after && fs.existsSync(after) ? JSON.parse(fs.readFileSync(after, 'utf8')) : [];
    const used = [...PICKED, ...units.filter((x) => x !== u).flatMap((x) => [...(x.days?.[5]?.listen ?? []), ...(x.days?.[5]?.read ?? [])])];
    return { unit: u, bad: checkUnit(u, { bone: strata[i], later, bank, used, first: u.unit === 'u13' }) };
  });
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  // 조각 하나만 보기: check-unit.mjs u13 --만 day1 (그 조각의 걸림만 적는다)
  const args = process.argv.slice(2), at = args.indexOf('--만'), only = at < 0 ? null : args.splice(at, 2)[1];
  const mine = (b) => !only || (/^day\d$/.test(only) ? b.startsWith(`${only.slice(3)}일`) : b.startsWith(only));
  let left = 0;
  for (const { unit, bad } of await loadAll(args)) { const list = bad.filter(mine); left += list.length; console.log(`${unit.unit}${only ? ` ${only}` : ''}: ${list.length ? `걸림 ${list.length}` : '걸림 없음'}`); list.slice(0, 80).forEach((b) => console.log(`  ${b}`)); }
  process.exitCode = left ? 1 : 0;
}
