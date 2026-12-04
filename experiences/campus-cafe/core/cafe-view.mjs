// 지금 화면에 필요한 글과 보기를 흔적대로 골라 낸다. 순수 함수라 화면, 시험, 바깥 앱이 같이 쓴다.
// 한국어 줄은 { ko, en }(ko가 배울 말, en이 뜻), 화면 글은 { en, ko }(화면 언어대로 하나)를 그대로 넘긴다.
// 언어 고르기는 화면(ui/cafe-i18n.mjs)이 한다.
import { CONTENT } from './cafe-content.mjs';
import {
  LAST_DAY, dayOf, matches, pickVariant, stepById, noteById, nextVisit, todaysReviews, blankOptions, choicesReady,
} from './cafe-engine.mjs';

const line = (x) => (x ? { ko: x.ko, en: x.en, narration: !!x.narration } : null);
const person = (content, who) => (who && content.people[who] ? { id: who, ...content.people[who] } : null);

export function view(s, content = CONTENT) {
  const day = dayOf(s, content);
  const v = {
    day: s.day, lastDay: LAST_DAY, phase: s.phase,
    weather: { id: day.weather.id, ko: day.weather.ko, en: day.weather.en },
    funds: s.funds,
    chip: s.chipShown ? content.chip : null,
    decor: { ...s.decor },
    unlocked: { ...s.unlocked },
    menuToday: s.phase === 'open' ? [] : s.choices.menu.map((id) => ({ id, ko: content.menu[id].ko, en: content.menu[id].en })),
    promoToday: s.phase === 'open' || !s.choices.promo ? null : line(content.promos[s.choices.promo]),
    crowd: s.phase === 'open' ? 0 : s.today.crowd,
    silhouettes: s.phase === 'open' ? [] : [...s.today.silhouettes],
    seenCoach: !!s.seen.coach,
  };
  switch (s.phase) {
    case 'open': v.open = openView(s, day, content); break;
    case 'hall': v.hall = hallView(s, day, content); break;
    case 'arrival': v.hall = hallView(s, day, content); v.arrival = arrivalView(s, content); break;
    case 'counter':
    case 'afterhours': v.counter = counterView(s, content); break;
    case 'reviews': v.reviews = { items: todaysReviews(s, content).map((r) => ({ who: person(content, r.who), line: line(r) })) }; break;
    case 'writing': v.writing = writingView(s, content); break;
    case 'grant': v.grant = { from: person(content, 'seoha'), line: line(content.grantResult) }; break;
    case 'ledger': v.ledger = { from: person(content, 'seoha'), income: s.today.income, funds: s.funds, before: s.funds - (s.today.paid ? s.today.income : 0), line: line(day.ledger) }; break;
    case 'shop': v.shop = shopView(s, day, content); break;
    case 'week': v.week = weekView(s, content); break;
    default: break;
  }
  return v;
}

function openView(s, day, content) {
  const c = s.choices;
  const menuItem = (id) => ({ id, ko: content.menu[id].ko, en: content.menu[id].en });
  return {
    info: day.info.map((card) => ({
      kind: card.kind,
      line: line(card),
      from: card.from ? person(content, card.from) : null,
      fromLabel: card.fromLabel || null,
    })),
    menu: day.offer.menu.map((id) => ({ ...menuItem(id), picked: c.menu.includes(id) })),
    menuSlots: [0, 1].map((k) => (c.menu[k] ? menuItem(c.menu[k]) : null)),
    promos: day.offer.promos.map((id) => ({ id, ko: content.promos[id].ko, en: content.promos[id].en, picked: c.promo === id })),
    seats: Object.entries(content.seats).map(([id, x]) => ({ id, ko: x.ko, en: x.en, picked: c.seat === id })),
    modes: Object.entries(content.modes).map(([id, x]) => ({ id, en: x.en, ko: x.ko, picked: c.mode === id })),
    ready: choicesReady(c),
  };
}

/** 홀 한 박자에 지나갈 자막: 조건이 맞는 들린 말(앞에서 셋까지)을 차례로 돌리고, 첫 박자에는 덤 단골의 한 줄을 붙인다. */
function hallView(s, day, content) {
  const t = s.today;
  const pool = (day.overheard || []).filter((o) => matches(o.if, s, content)).slice(0, 3);
  const k = t.done.length;
  const lines = [];
  if (pool.length) lines.push({ who: null, line: line(pool[k % pool.length]) });
  if (t.bonus && day.bonus && k === 0) lines.push({ who: person(content, day.bonus.who), line: line(day.bonus) });
  return {
    crowdLabel: content.crowd[t.crowd],
    bonus: t.bonus && day.bonus ? person(content, day.bonus.who) : null,
    lines,
    beat: k,
    closing: !nextVisit(s),
  };
}

function arrivalView(s, content) {
  const a = s.arrival;
  return {
    pair: !!a.pair,
    guests: a.convs.map((id) => {
      const conv = content.convs[id];
      const p = person(content, conv.who);
      return { conv: id, who: p, arrive: p.arrive, hint: a.pair ? conv.pairHint || null : null };
    }),
  };
}

function counterView(s, content) {
  const cur = s.current;
  const conv = content.convs[cur.conv];
  const out = {
    conv: cur.conv,
    who: person(content, conv.who),
    setting: cur.setting,
    finished: cur.finished,
    chrome: cur.finished && cur.chrome,
    lead: line(pickVariant(cur.lead, s, content)),
    turn: cur.i,
  };
  if (cur.finished) return out;
  const step = stepById(cur.steps[cur.i], content);
  out.line = line(pickVariant(step.line, s, content));
  out.react = line(cur.react);
  out.coach = cur.coach || null;
  out.coachIntro = cur.coach && !s.seen.coach ? content.coachIntro : null;
  out.meaning = cur.meaning;
  out.hint = cur.hint && step.hint ? step.hint : null;
  out.idle = cur.idle;
  out.say = cur.say ? { line: line(cur.sayLine) } : null;
  let model = null;
  if (cur.model) {
    if (step.type === 'build') model = { line: line(step.model), chunks: [...step.answers[0]] };
    else if (step.type === 'pick') {
      const index = step.options.findIndex((o) => o.ok);
      model = { index, line: line(step.options[index]) };
    }
  }
  out.step = {
    id: step.id,
    type: step.type,
    attempt: cur.attempt,
    task: step.task,
    family: step.family ? { id: step.family, ...content.families[step.family] } : null,
    options: step.options ? step.options.map((o, i) => ({ i, ko: o.ko, en: o.en })) : null,
    chunks: step.chunks ? [...step.chunks] : null,
    model,
  };
  return out;
}

function writingView(s, content) {
  const w = s.today.writing;
  const task = content.writing[w.task];
  const fill = (key) => {
    const st = w.blanks[key];
    const def = task.blanks[key];
    if (!st.done) return null;
    if (def.taste) {
      const o = def.options[st.choice];
      return { ko: o.ko, en: o.en };
    }
    return { ko: `${(st.chunks || def.answers[0]).join(' ')}.`, en: def.model.en };
  };
  const blanks = Object.entries(task.blanks).map(([key, def]) => {
    const st = w.blanks[key];
    return {
      key,
      taste: !!def.taste,
      task: def.task,
      done: st.done,
      outcome: st.outcome,
      attempt: st.attempt,
      options: def.taste ? blankOptions(def, s, content).map(({ o, i }) => ({ i, ko: o.ko, en: o.en })) : null,
      chunks: def.taste ? null : [...def.chunks],
      model: !def.taste && st.model && !st.done ? { line: line(def.model), chunks: [...def.answers[0]] } : null,
      coach: st.done ? null : st.coach,
    };
  });
  const active = blanks.find((b) => !b.done)?.key ?? null;
  const filled = Object.fromEntries(Object.keys(task.blanks).map((k) => [k, fill(k)]));
  return {
    task: w.task,
    title: line(task.title),
    frame: task.frame,
    intro: task.intro,
    grant: !!task.grant,
    lines: task.lines.map((ln) => {
      let en = ln.en;
      for (const seg of ln.ko) if (typeof seg === 'object' && filled[seg.blank]) en = en.replace('___', filled[seg.blank].en.replace(/\.$/, ''));
      return {
        en,
        segs: ln.ko.map((seg) => (typeof seg === 'string'
          ? { text: seg }
          : { blank: seg.blank, fill: filled[seg.blank]?.ko ?? null, active: seg.blank === active })),
      };
    }),
    blanks,
    active,
    allDone: !active,
    skipped: w.skipped,
    skipLine: line(content.writingSkip),
  };
}

function shopView(s, day, content) {
  return {
    funds: s.funds,
    slots: Object.entries(content.shop.slots).map(([id, def]) => {
      const locked = !!def.needs && !s.unlocked[def.needs];
      return {
        id, ko: def.ko, en: def.en, locked,
        lockedNote: locked ? content.shop.lockedTerrace : null,
        options: def.options.map((o) => ({
          id: o.id, ko: o.ko, en: o.en, price: o.price, start: !!o.start,
          owned: (s.owned[id] || []).includes(o.id),
          equipped: s.decor[id] === o.id,
          affordable: s.funds >= o.price,
        })),
      };
    }),
    upstairs: content.shop.upstairs,
    teaser: line(day.teaser),
    last: s.day >= LAST_DAY,
  };
}

function weekView(s, content) {
  const firstDecor = {};
  for (const [id, def] of Object.entries(content.shop.slots)) firstDecor[id] = def.options.find((o) => o.start)?.id ?? null;
  // 단골 수첩에서 사람마다 가장 나중 쪽지 하나씩, 여섯까지
  const notes = [];
  for (const id of Object.keys(content.people)) {
    const m = s.memory[id];
    const last = m?.notes?.length ? noteById(m.notes[m.notes.length - 1], content) : null;
    if (last) notes.push({ who: person(content, id), line: line(last) });
  }
  return {
    title: line(content.week.title),
    seoha: line(content.week.seoha),
    next: line(content.week.next),
    ladder: content.week.ladder,
    from: person(content, 'seoha'),
    firstDecor,
    nowDecor: { ...s.decor },
    terrace: !!s.unlocked.terrace,
    // 첫날과 달라진 물건(그림을 못 보는 사람도 무엇이 바뀌었는지 알게 글로도 쓴다)
    changed: Object.entries(content.shop.slots).flatMap(([slot, def]) => {
      const now = s.decor[slot];
      if (!now || now === firstDecor[slot]) return [];
      const o = def.options.find((x) => x.id === now);
      return o ? [{ slot, ko: o.ko, en: o.en }] : [];
    }),
    notes: notes.slice(0, 6),
    families: Object.keys(content.families).filter((f) => s.practice[f]).map((f) => ({ id: f, ...content.families[f] })),
    again: againList(s, content),
  };
}

/** 넘어가고 이번 주 안에 다시 만나지 못한 표현의 모범 꼴(7일째, 마감 뒤처럼 받을 손님이 없던 것). 처음부터 다시 하면 다시 만난다. */
function againList(s, content) {
  const out = [];
  const seen = new Set();
  for (const r of s.returnQueue) {
    if (!r.step || seen.has(r.step)) continue;
    seen.add(r.step);
    const st = stepById(r.step, content);
    const model = st?.type === 'pick' ? st.options.find((o) => o.ok) : st?.model;
    if (model) out.push({ step: r.step, line: line(model) });
  }
  return out.slice(0, 6);
}

/**
 * 단골 수첩: 한 번이라도 다녀간 사람마다 방문 수와 쪽지. 지우기는 엔진의 eraseMemory가 한다.
 * 처음 온 손님과 아직 대화하는 중이면(방문 0, 쪽지 없음) 대화를 마친 뒤에 올린다.
 */
export function notebook(s, content = CONTENT) {
  const met = (id) => !!s.memory[id] && (s.memory[id].visits > 0 || s.memory[id].notes.length > 0);
  return Object.keys(content.people).filter(met).map((id) => ({
    who: person(content, id),
    visits: s.memory[id].visits,
    notes: s.memory[id].notes.map((n) => noteById(n, content)).filter(Boolean).map(line),
  }));
}
