/* 고르신 것에서 알게 된 취향. 한 줄은 회원 이해 설계의 꼴 { at, app, act, what, pick, by } 그대로다.
   by가 said면 직접 하신 말씀이고, day가 붙은 줄은 그날 하루를 짜며 한 번 본 것이다. pick에는 이 앱의 낱말을 둔다.
   모두의 낱말로 적으면 칼국수만 고르신 분께 다음에는 소바와 짜장면까지 켜 드리게 된다 */
import { shelf, isObject, DATE } from './keep.mjs';
import { now as seoul } from './calendar.mjs';

export const KEY = 'synk.seoul-day.taste.v1';
const BROKEN = 'synk.seoul-day.taste.broken', SKETCH = 'synk-taste-seoul-day';
const APP = 'travel', DAYS = 20, ONCE = .6;

/* 「모두의 낱말=이 앱의 낱말」. <는 뜻이 꼭 같지는 않은 짝이다. 회원 이해 설계의 coming 표와 같아야 한다 */
const pairs = text => text.split(' ').map(p => {
  const [, all, sign, own] = /^([^=<]+)([=<])(.+)$/.exec(p);
  return { all, own, exact: sign === '=' };
});
const PAIRS = {
  food: pairs('korean=k japanese=j western=w chinese=c asian=a cafe=cafe homemeal=k-table homemeal<j-table soup=k-soup grill=k-bbq grill<c-meat '
    + 'noodles=k-noodle noodles<j-noodle noodles<c-noodle sushi=j-sushi ramen=j-ramen cutlet=j-tonkatsu pasta=w-pasta pizza=w-pizza steak=w-steak '
    + 'burger=w-burger dumplings=c-dimsum pho=a-noodle thai=a-thai curry=a-curry coffee=cf-coffee bakery=cf-bread cake=cf-cake tea=cf-tea'),
  taste: pairs('walk=walk art=art market=market river=river shopping=shop view=view quiet=quiet lively=lively'),
  topics: pairs('nature=walk nature<river'),
};
/* 이 낱말이 드는 칸. 걷기는 분위기이면서 관심이기도 해서 둘에 든다 */
export const partsOf = word => word === 'veg' ? ['taste'] : Object.keys(PAIRS).filter(what => PAIRS[what].some(p => p.own === word));
/* 모두의 낱말을 이 앱의 낱말로. 뜻이 꼭 같은 것이 앞에 온다: back('food', 'noodles') → k-noodle, j-noodle, c-noodle */
export const back = (what, word) => PAIRS[what].filter(p => p.all === word).map(p => p.own);

/* 말씀만 있고 자를 밀어 정하신 적이 없을 때 손잡이가 설 자리 */
export const LEAN = { quiet: .24, lively: .76 };
const OPPOSITE = { quiet: 'lively', lively: 'quiet' };
/* 못 드시는 것. veg는 고기와 해산물을 모두 안 드신다는 뜻이다 */
const STUFF = ['pork', 'beef', 'seafood', 'spicy', 'nuts', 'milk', 'egg', 'alcohol', 'veg'];
const WHAT = { do: 'taste', mood: 'taste', food: 'food', sub: 'food' };
const ORDER = ['do', 'food', 'sub', 'mood', 'avoid'];
const GROUP = new Map([
  ...PAIRS.taste.map(p => [p.own, p.own in LEAN ? 'mood' : 'do']),
  ...PAIRS.food.map(p => [p.own, p.own.includes('-') ? 'sub' : 'food']),
  ...STUFF.map(k => [k, 'avoid']),
]);
const WORDS = [...GROUP.keys()];

/* 재료는 여러 앱이 함께 쓰는 이름(food.pork)으로 적는다 */
const idOf = word => GROUP.get(word) === 'avoid' ? `food.${word}` : word;
const wordOf = id => id.replace(/^food\./, '');
const same = (a, b) => a.act === b.act && a.pick === b.pick && a.by === b.by && a.day === b.day;

/* 오늘의 답에서 취향이 될 것만 고른다. 동네, 누구와, 시각, 꼭 갈 곳은 그날의 일이라 적지 않는다 */
function picks(t) {
  const out = [];
  for (const group of ['do', 'food', 'sub']) {
    for (const [word, size] of Object.entries(t?.[group] ?? {})) if (size > 0 && GROUP.get(word) === group) out.push({ word });
  }
  const mood = Number.isFinite(t?.mood) ? t.mood : .5, much = Number(mood.toFixed(2));
  if (mood < .4) out.push({ word: 'quiet', much });
  if (mood > .6) out.push({ word: 'lively', much });
  return out;
}
const wordsOf = t => picks(t).map(p => p.word);

/* gone은 지우신 낱말과 지우신 때다 */
const empty = () => ({ v: 1, lines: [], gone: {} });
/* 8.64e15보다 먼 때는 날짜로 바꿀 수 없다 */
const isLine = l => isObject(l) && Number.isFinite(l.at) && Math.abs(l.at) < 8.64e15 && ['pick', 'hide'].includes(l.act)
  && GROUP.has(wordOf(String(l.pick))) && (l.day === undefined || DATE.test(l.day)) && (l.much === undefined || Number.isFinite(l.much));
function tidy(raw) {
  if (!isObject(raw) || raw.v !== 1 || !Array.isArray(raw.lines)) return null;
  return { value: { v: 1, lines: raw.lines.filter(isLine), gone: isObject(raw.gone) ? raw.gone : {} }, hurt: !raw.lines.every(isObject) };
}

/* 시안에서 「다음에도」로 남기신 줄 */
function sketched(store, at) {
  try {
    return JSON.parse(store.getItem(SKETCH))
      .filter(x => x.keep === 'always' && x.how === 'picked' && x.group in WHAT && GROUP.get(x.what) === x.group)
      .map(x => ({ at: Date.parse(x.at) || at, app: APP, act: 'pick', what: WHAT[x.group], pick: x.what, by: 'said' }));
  } catch { return []; }
}

export function open({ store, now = Date.now } = {}) {
  const box = shelf({ store, key: KEY, spare: BROKEN, empty, tidy });
  const lines = () => box.read().lines;
  const pick = (word, more) => ({ at: now(), app: APP, act: 'pick', what: WHAT[GROUP.get(word)], pick: word, ...more });
  const hides = match => Object.fromEntries(lines().filter(l => l.act === 'hide' && match(l.pick)).map(l => [wordOf(l.pick), 1]));
  /* 이 답지(t)를 만든 뒤에 지우신 낱말인지. 답지에 남아 있어도 되살리지 않는다. 앞선 시계로 적힌 때는 믿지 않는다 */
  const erased = (b, t, word) => b.gone[word] >= (t?.since ?? 0) && b.gone[word] <= now();

  /* match에 드는 줄을 next로 갈음하고, 지우신 낱말(words)에는 지운 때를 적는다. 되돌리는 함수를 돌려준다 */
  const swap = (match, next, words = []) => {
    const at = now(), was = lines().filter(match);
    box.change(b => {
      b.lines = [...b.lines.filter(l => !match(l)), ...next];
      for (const word of words) b.gone[word] = at;
    });
    return () => box.change(b => {
      b.lines = [...b.lines.filter(l => ![...was, ...next].some(x => same(x, l))), ...was];
      for (const word of words) delete b.gone[word];
    });
  };

  /* 시안과 옛 앱의 기록은 처음 한 번만 옮긴다. 옮길 것이 없어도 적어 두어야 다음에 처음이 아니다 */
  const { fresh } = box;
  if (fresh) box.change(b => { b.lines = sketched(store, now()); });

  return {
    /* 이 기기에서 처음 연 것인지 */
    fresh,
    /* 거짓이면 이 창을 닫을 때 사라진다 */
    get held() { return box.held; },

    /* 하루를 다 짠 순간에 한 번 부르고, 오늘 처음 고르신 낱말을 돌려준다. date는 고르신 날(오늘)이고, 같은 날 다시 짜면 그날 것을 갈음한다.
       앞선 시계로 적힌 뒷날의 줄도 갈음한다. 그대로 두면 늘 가장 최근이 된다 */
    day(t, date = seoul(now()).date) {
      const at = now(), words = wordsOf(t), had = lines().filter(l => l.day === date).map(l => l.pick);
      box.change(b => {
        /* 지우신 것을 답에서 뺐거나, 새 답지에서 다시 고르셨으면 지운 일은 잊는다 */
        for (const word in b.gone) if (erased(b, t, word) !== words.includes(word)) delete b.gone[word];
        const seen = picks(t).filter(p => !b.gone[p.word]).map(({ word, much }) => pick(word, { at, day: date, much }));
        const next = [...b.lines.filter(l => !(l.day >= date)), ...seen], days = [...new Set(next.map(l => l.day ?? ''))].sort().slice(-DAYS);
        b.lines = next.filter(l => !l.day || days.includes(l.day));
      });
      return words.filter(word => !had.includes(word) && !box.read().gone[word]);
    },
    /* 늘 그렇다는 말씀. 거두시면 말씀만 지우고 그날그날 고르신 줄은 둔다. 여기부터 넷은 되돌리는 함수를 돌려준다 */
    always(group, word, on = true) {
      if (!(group in WHAT) || GROUP.get(word) !== group) return null;
      const { much } = lines().findLast(l => l.pick === word && l.much !== undefined) ?? {};
      return swap(l => !l.day && (l.pick === word || (on && l.by && l.pick === OPPOSITE[word])), on ? [pick(word, { by: 'said', much })] : []);
    },
    /* 늘 피하신다는 말씀. 재료(pork)도, 고르는 낱말(market)도 받는다 */
    never(word, on = true) {
      if (!GROUP.has(word)) return null;
      const id = idOf(word);
      return swap(l => !l.day && l.pick === id, on ? [{ at: now(), app: APP, act: 'hide', pick: id }] : []);
    },
    /* t는 목록에 준 답지다. 거기에 든 낱말이면 지운 때도 적어 둔다 */
    forget({ what }, t) { return swap(l => l.pick === idOf(what), [], wordsOf(t).filter(word => word === what)); },
    clear(t) { return swap(() => true, [], wordsOf(t)); },

    /* 다음에 미리 켜 둘 답. 말씀은 1, 한 번 본 것은 가장 최근 하루의 것만 0.6이다. 분위기는 0에서 1 사이의 수 하나거나 null */
    known(group) {
      const all = lines(), last = all.map(l => l.day ?? '').sort().at(-1), off = new Set(all.filter(l => l.act === 'hide').map(l => l.pick));
      const list = all.filter(l => l.act === 'pick' && GROUP.get(l.pick) === group && !off.has(l.pick) && (l.by === 'said' || l.day === last));
      if (group === 'mood') {
        const line = list.find(l => l.by === 'said') ?? list[0];
        return line ? line.much ?? LEAN[line.pick] : null;
      }
      const sizes = {};
      for (const l of list) sizes[l.pick] = l.by === 'said' ? 1 : sizes[l.pick] ?? ONCE;
      return sizes;
    },
    /* 짤 때 뺄 재료와 뺄 갈래. 답지의 avoid와 hide에 그대로 넣는다 */
    avoid: () => hides(id => id !== wordOf(id)),
    hidden: () => hides(id => id === wordOf(id)),

    /* 「내 취향」에 보일 줄. 누르는 동안 자리가 바뀌지 않게, 오늘의 답에 든 것부터 묶음과 낱말의 차례로 세운다 */
    list(t) {
      const all = lines(), mine = new Set(wordsOf(t).filter(word => !erased(box.read(), t, word)));
      const rows = [...new Set([...mine, ...all.map(l => wordOf(l.pick))])].map(word => {
        const own = all.filter(l => l.pick === idOf(word)), said = own.find(l => !l.day);
        const keep = said ? { pick: 'always', hide: 'never' }[said.act] : mine.has(word) ? 'today' : 'before';
        return { group: GROUP.get(word), what: word, keep, at: own.map(l => l.day ?? seoul(l.at).date).sort().at(-1) ?? null };
      });
      const rank = r => (mine.has(r.what) ? 0 : 1e4) + ORDER.indexOf(r.group) * 100 + WORDS.indexOf(r.what);
      return rows.sort((a, b) => rank(a) - rank(b));
    },

    /* 말씀만 모은 것. 함께 쓰는 상자에 적을 꼴이라 칸마다 이 앱의 낱말을 둔다. never는 lines()가 옮기는 이름 그대로다 */
    said() {
      const own = new Set(lines().filter(l => l.act === 'pick' && l.by === 'said').map(l => l.pick)), out = this.lines();
      const parts = Object.entries(PAIRS).map(([what, list]) => [what, [...new Set(list.map(p => p.own))].filter(word => own.has(word))]);
      const said = { ...Object.fromEntries(parts), never: out.filter(l => l.act === 'hide').map(l => l.pick) };
      if (out.some(l => l.pick === 'vegetarian')) said.taste.push('vegetarian');
      return said;
    },

    /* 계정에 옮길 줄. 모두의 낱말로 이미 바꾼 것이라 받는 쪽에서 한 번 더 번역하지 않는다 */
    lines() {
      const out = lines().flatMap(({ at, act, pick: id, by }) => {
        const word = wordOf(id), line = { at, app: APP, act };
        if (word === 'veg') return [{ ...line, act: 'pick', what: 'taste', pick: 'vegetarian', by: 'said' }];
        const kinds = Object.entries(PAIRS).flatMap(([what, list]) => list.filter(p => p.own === word).map(p => ({ what, ...p })));
        /* 피하시는 것은 넓게 옮기면 안 된다. 뜻이 꼭 같지 않으면 이 앱의 낱말로 남긴다 */
        if (act === 'hide') return [{ ...line, pick: word !== id ? id : kinds[0].exact ? `${kinds[0].what}.${kinds[0].all}` : `${APP}.${word}` }];
        return kinds.map(k => ({ ...line, what: k.what, pick: k.all, ...(by && { by }) }));
      });
      /* 칼국수와 소바를 함께 고르셔도 국수는 한 번 고르신 것이다 */
      const seen = new Set();
      return out.filter(l => {
        const key = [l.at, l.act, l.what, l.pick, l.by].join();
        return !seen.has(key) && seen.add(key);
      });
    },
  };
}

/* 계정의 옛 여행 칸이 아는 취향 아홉. 그 칸은 본인이 확인한 것만 받으므로 말씀만 보낸다 */
const OLD = 'noodles dumplings soup coffee bakery tea art walk quiet'.split(' ');
export function toTravel(lines) {
  const keys = lines.filter(l => l.act === 'pick' && l.by === 'said' && l.what !== 'topics' && OLD.includes(l.pick)).map(l => l.pick);
  return [...new Set(keys)].map(key => ({ key: key === 'tea' ? 'traditionalTea' : key, value: true }));
}
