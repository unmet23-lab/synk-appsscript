// 2화부터 8화까지 재생의 셈(장 261215-LIFE-seoul-drama-ep2-play, 261217-LIFE-seoul-drama-ep3-play, 261219-LIFE-seoul-drama-ep4-5-play, 261220-LIFE-seoul-drama-ep6-8-play).
// 화면 없이 시험할 수 있는 함수만 둔다. 화면은 screen.mjs와 views.mjs가 그린다. 강의 꼴은 lesson-shape.mjs의 머리글에 있다.
import { CELLS, fan, roomMessage } from './lesson-shape.mjs';

/* ── 글의 크기와 나누기 ── */
// 자막 한 줄은 한글 16자, 한 화면은 두 줄까지다(docs/디자인/드라마_장면/README.md). 한글은 1, 라틴 글자와 숫자, 빈칸, 부호는 0.5로 센다.
export const SCREEN_UNITS = 32;
const HANGUL = /[ᄀ-ᇿ㄰-㆏가-힣]/;
export function units(text) {
  let n = 0;
  for (const ch of String(text ?? '')) n += HANGUL.test(ch) ? 1 : 0.5;
  return n;
}

/** 문장으로 나눈다. 마침표, 느낌표, 물음표, 말줄임표 뒤의 빈칸에서만 나누므로 「…어, 이 사진」처럼 앞에 붙은 말줄임표는 그대로다.
 *  앞을 돌아보는 정규식은 쓰지 않는다: iOS 16.3까지의 사파리는 그 문법을 읽지 못해 파일 전체가 열리지 않는다. */
export const sentences = (text) => String(text ?? '').trim().replace(/([.!?…]["'”’」』)]?)\s+/gu, '$1\u0000').split('\u0000').filter(Boolean);

// 두 줄에 안 들어가는 한 문장은 쉼표에서, 그래도 길면 가운데에 가장 가까운 빈칸에서 나눈다. 빈칸이 없으면 더 나누지 않는다.
function pieces(sentence, limit) {
  if (units(sentence) <= limit) return [sentence];
  const cuts = [...sentence.matchAll(/\s+/gu)].map((m) => ({ at: m.index, end: m.index + m[0].length, comma: /[,，]$/u.test(sentence.slice(0, m.index)) }));
  if (!cuts.length) return [sentence];
  const half = units(sentence) / 2;
  const off = (c) => Math.abs(units(sentence.slice(0, c.at)) - half);
  const commas = cuts.filter((c) => c.comma);
  const cut = (commas.length ? commas : cuts).reduce((best, c) => (off(c) < off(best) ? c : best));
  return [...pieces(sentence.slice(0, cut.at), limit), ...pieces(sentence.slice(cut.end), limit)];
}

// 이어진 짧은 문장들을 화면으로 묶는다. 화면 수가 가장 적은 것 가운데 가장 긴 화면이 짧은 쪽(고르게 나뉘는 쪽)을 고른다.
function balance(list, limit) {
  const size = (a, b) => units(list.slice(a, b).join(' '));
  let best = null;
  const walk = (from, cuts, widest) => {
    if (best && (cuts.length > best.cuts.length || (cuts.length === best.cuts.length && widest >= best.widest))) return;
    if (from === list.length) { best = { cuts, widest }; return; }
    for (let to = from + 1; to <= list.length; to += 1) {
      const w = size(from, to);
      if (w > limit && to > from + 1) break;
      walk(to, [...cuts, to], Math.max(widest, w));
    }
  };
  walk(0, [], 0);
  let from = 0;
  return best.cuts.map((to) => { const part = [from, to]; from = to; return part; });
}

/**
 * 상대 대사를 자막 화면으로 나눈다. 돌려줌 [{ text, meaning, meaningMn }]. 두 줄 안이면 한 화면이다.
 * 뜻은 문장 수가 한국어와 같을 때만 짝을 지어 나누고, 다르면 화면마다 대사 전체의 뜻을 둔다 — 남의 문장 뜻이 붙지 않게.
 */
export function screensOf(line, limit = SCREEN_UNITS) {
  const whole = { text: line.text, meaning: line.meaning, meaningMn: line.meaningMn };
  if (units(line.text) <= limit) return [whole];
  const ko = sentences(line.text);
  const pair = (text) => { const list = sentences(text); return list.length === ko.length ? list : null; };
  const en = pair(line.meaning), mn = pair(line.meaningMn);
  const meant = (from, to) => ({ meaning: en ? en.slice(from, to).join(' ') : line.meaning, meaningMn: mn ? mn.slice(from, to).join(' ') : line.meaningMn });
  const out = [];
  for (let i = 0; i < ko.length;) {
    if (units(ko[i]) > limit) {
      for (const text of pieces(ko[i], limit)) out.push({ text, ...meant(i, i + 1) });
      i += 1;
      continue;
    }
    let end = i;
    while (end < ko.length && units(ko[end]) <= limit) end += 1;
    for (const [from, to] of balance(ko.slice(i, end), limit)) out.push({ text: ko.slice(i + from, i + to).join(' '), ...meant(i + from, i + to) });
    i = end;
  }
  return out;
}

/** 문장이 둘 이상인 두 줄 화면은 문장 사이에서 줄을 바꾼다(\n). 어느 쪽이든 한 줄을 넘으면 그대로 두고 화면이 고르게 나눈다.
 *  한 줄에 들어가도 말을 멈췄다 잇는 대사(「고향이… …그 역」)는 멈춘 자리에서 바꾼다. 한 줄에 두면 말줄임표가 잘못 겹친 글로 보인다. */
export function breakLines(text) {
  const list = sentences(text);
  let best = null;
  if (text.includes('\n')) return text;
  if (units(text) <= SCREEN_UNITS / 2) {
    const i = list.findIndex((x, n) => n > 0 && x.startsWith('…'));
    return i < 0 ? text : `${list.slice(0, i).join(' ')}\n${list.slice(i).join(' ')}`;
  }
  for (let i = 1; i < list.length; i += 1) {
    const rows = [list.slice(0, i).join(' '), list.slice(i).join(' ')], wide = Math.max(...rows.map(units));
    if (wide <= SCREEN_UNITS / 2 && (!best || wide < best.wide)) best = { wide, text: rows.join('\n') };
  }
  return best?.text ?? text;
}

/** 소리 길이(초)를 화면의 글 길이대로 나눠 시작 시각(at)을 단다. 길이를 아직 모르면 첫 화면만 0이고 나머지는 끝이 없다. */
export function timeScreens(screens, seconds) {
  const known = Number.isFinite(seconds) && seconds > 0;
  const total = screens.reduce((sum, x) => sum + units(x.text), 0) || 1;
  let before = 0;
  return screens.map((x, i) => {
    const at = i === 0 ? 0 : known ? Math.round((before / total) * seconds * 100) / 100 : Infinity;
    before += units(x.text);
    return { ...x, at };
  });
}

/** 지문을 읽는 시간(밀리초). 한글은 한 자 90ms, 그 밖의 글은 55ms이고 1.8초보다 짧지 않고 9초보다 길지 않다. */
export function readMs(text) {
  let n = 0;
  for (const ch of String(text ?? '')) n += HANGUL.test(ch) ? 90 : 55;
  return Math.min(9000, Math.max(1800, n));
}

/* ── 학생의 이름 ── */
// 강의 글에 남는 자리는 {이름}(뜻은 {name}) 하나뿐이다. 학생증에 이름이 없으면 자리를 어색하게 남기지 않고 부르지 않는 글로 바꾼다.
const clean = (v) => (typeof v === 'string' ? v.trim() : '');
export function fillText(text, name) {
  if (typeof text !== 'string' || !text.includes('{이름}')) return text;
  const who = clean(name);
  if (who) return text.split('{이름}').join(who);
  // 5화 방: 알림은 「나를 초대했습니다」, 첫머리에서 부르는 말은 빼고, 「{이름} 왔다!」는 「왔다!」로 둔다
  // 8화: 문장 첫머리에서 거듭 부르는 이름(「{이름}! {이름}! 사랑해!」, 「수고했어. {이름}, 밥은…」)과 문장 끝에서 소개하는 이름(「다섯 번째 멤버, {이름}!」)도 빼고, 순서지의 「출연자 {이름}」은 이름 칸을 비운다
  return text.replace(/\{이름\} 씨는/gu, '학생은').replace(/\{이름\} 씨/gu, '학생').replace(/\{이름\} 님을/gu, '나를')
    .replace(/(^|\n|[.!?…] )(?:\{이름\}[!,]\s*)+/gu, '$1').replace(/(^|\n)\{이름\} (?=왔)/gu, '$1')
    .replace(/,\s*\{이름\}(?=[!?.])/gu, '').replace(/^출연자 \{이름\}$/u, '출연자').split('{이름}').join('나');
}
export function fillMeaning(text, name, me) {
  if (typeof text !== 'string' || !text.includes('{name}')) return text;
  const who = clean(name);
  if (who) return text.split('{name}').join(who);
  return text.replace(/,\s*\{name\}(?=[?!.])/gu, '').replace(/(^|\n)\{name\}'s here/gu, "$1You're here").replace(/(^|\n)\{name\} ирлээ/gu, '$1Ирлээ')
    .replace(/(^|\n)(?:\{name\}!\s*)+(\S)/gu, (_, a, c) => a + c.toUpperCase()).replace(/^(Guest|Оролцогч): \{name\}$/u, '$1').replace(/\{name\},\s*(\S)/gu, (_, c) => c.toUpperCase()).split('{name}').join(me);
}
/** 대사 하나의 이름 자리를 채운 새 대사. 한국어에는 한글 이름, 뜻에는 라틴 이름을 쓴다. */
export function fillLine(line, student) {
  const latin = clean(student?.nameEn) || clean(student?.name);
  return { ...line, text: fillText(line.text, student?.name), meaning: fillMeaning(line.meaning, latin, 'me'), meaningMn: fillMeaning(line.meaningMn, latin, 'би') };
}

/* ── 학생의 칸(5화) ── */
// 지원서의 부르는 말(addr)을 칸 키의 로마자로. 막내에게는 부르는 말을 쓰지 않지만 칸은 같은 여덟이다.
const ADDR = Object.freeze({ 언니: 'eonni', 형: 'hyeong', 선배: 'seonbae' });
/**
 * 학생 칸 키 「<door>.<addr>.<team>」. door는 합격 뒤에는 문, 그 전에는 지금 꿈이다. 지원서에 addr가 없으면 팀의 손위 호칭(언니 리벳, 형 녹틴)으로 둔다.
 * 판정기의 여덟 칸(CELLS)에 없는 짝이면 첫 칸이다.
 */
export function cellKey({ dream, application }) {
  const team = application?.team === 'noctin' ? 'noctin' : 'rivet';
  const addr = ADDR[application?.addr] ?? (team === 'noctin' ? 'hyeong' : 'eonni');
  const key = `${dream === 'actor' ? 'actor' : 'idol'}.${addr}.${team}`;
  return CELLS.includes(key) ? key : CELLS[0];
}
/** 다리 줄의 갈래 이름: 통로가 준 방향 → 강의 칸. null이면 그 줄은 없다. */
export const BRIDGES = Object.freeze({ 아이돌로: 'toIdol', 배우로: 'toActor' });

/* ── 들린 말 ── */
/** 받아 적은 글에서 띄어쓰기와 부호를 뺀 것. 찾을 말도 같은 손으로 줄여 견준다. */
export const flat = (text) => String(text ?? '').normalize('NFC').replace(/[^0-9A-Za-z가-힣]/gu, '');
/** 들린 글에 찾는 말 가운데 하나가 있는가. 글이 없으면(녹음 없이 지나갔거나 못 들었으면) 거짓이다. */
export const heardAny = (text, words) => { const all = flat(text); return Boolean(all) && words.some((w) => all.includes(flat(w))); };
/** 들린 글에서 그 말이 든 마지막 문장 하나(6화의 한 번 더에서 화면에 띄울 내 말). 없으면 null. 받아쓰기가 부호 없이 왔으면 글 전체가 한 문장이다.
 *  「엄마한테는 공부하러 왔다고 했어. 사실 연기하고 싶어서 왔어.」처럼 앞 문장에도 같은 말이 있으면 진짜 이유는 뒤에 온다.
 *  남에게 한 말로 옮긴 데(「…왔다고 했어」, 「…왔다고 거짓말했어」)에만 그 말이 있는 문장은 까닭을 말한 문장이 아니라 고르지 않는다.
 *  제 생각을 말한 문장(「…싶다고 생각했어」)과 못 한 말(「…왔다고 말 못 했어」)은 옮긴 말이 아니다.
 *  그 말이 나온 자리마다 바로 뒤가 옮긴 말인지 본다: 까닭이 앞에 있고 옮긴 말이 뒤에 오는 문장(「사실 연기하고 싶어서 왔는데 엄마한테는 …왔다고 했어」)은 고른다. */
const TOLD = /^.{0,25}?[다라]고(?:그냥|거짓|말|얘기|이야기|대답|설명|계속|늘|항상|미리|또|다|만)*(?:했|하고(?!싶)|말씀드|그랬|둘러댔|전했|속였)/u;
/** 그 말의 끝 글자부터 절이 끝나는 데(는데, 지만, 거든, 「왔고」의 고)까지. 「…다고」와 「…고 싶다」의 고는 절 끝이 아니다. */
const clause = (tail) => { const end = tail.search(/는데|지만|근데|거든|[^다라]고(?!싶)/u); return end < 0 ? tail : tail.slice(0, end + 2); };
const saidOwn = (text, words) => { const all = flat(text); return words.some((w) => { const f = flat(w); for (let at = all.indexOf(f); at >= 0; at = all.indexOf(f, at + 1)) if (!TOLD.test(clause(all.slice(at + f.length - 1)))) return true; return false; }); };
export const sentenceWith = (text, words) => sentences(text).filter((x) => saidOwn(x, words)).at(-1) ?? null;
/** 5화에서 고르는 고친 대사 셋의 줄 id(진도기록.mjs의 고친대사들과 같은 차례). 뒤 화는 같은 차례의 후보를 다시 부른다. */
export const OWN_LINES = Object.freeze(['s1e05-a3', 's1e05-a3-c2', 's1e05-a3-c3']);

/* ── 줄 펴기 ── */
/** 안쪽에 겹친 갈래(byTeam → byDream → byPick → heard)를 지금 값으로 끝까지 편다. 아직 고르지 않았으면 첫 후보, 들린 말을 모르면 no 쪽이다. */
export function settle(item, where) {
  const { byTeam, byDream, byPick, heard, ...rest } = item;
  const part = byTeam ? byTeam[where.team] ?? byTeam.rivet : byDream ? byDream[where.dream] ?? byDream.idol
    : byPick ? byPick.lines[where.picked?.[byPick.of]?.id] ?? Object.values(byPick.lines)[0]
      : heard ? heard[heardAny(where.heard?.[heard.of], heard.any) ? 'yes' : 'no'] : null;
  return part ? settle({ ...rest, ...part }, where) : rest;
}
/**
 * 이 학생에게 보일 한 줄: 팀이나 꿈에 따라 갈린 글을 고르고 이름을 채운다. 고르기(choice)의 두 갈래도 같이 편다.
 * where = { team, student, dream, picked?, cell?, bridge?, heard?, chosen? }. dream은 합격 뒤에는 문이다. 줄을 보이기 바로 앞에 펴야 장면 가운데서 바뀐 값(합격, 고른 후보)이 든다.
 *   picked { 고르기 줄 id: 고른 후보 }   cell 학생 칸 키   bridge '아이돌로' | '배우로' | null | undefined(아직 모름)
 *   heard { 학생 줄 id: 이번에 받아 적은 글 }   chosen { 고르기(choice)나 갈림(branch)이 있는 학생 줄의 id: 고른 갈래 id }
 *   family 가족 이야기를 볼지(8화): true 본다, false 넘어간다, null 아직 묻지 않았다   passed 말하지 않고 넘긴 가족 줄의 id 모음(Set)
 * 펴서 보이지 않을 줄(갈 방향이 없는 다리 줄, 다른 문에서만 나오는 줄, 앞의 갈림에서 건너뛰기로 된 줄)은 skip:true를 단다.
 */
export function itemFor(item, where) {
  if (item.only && item.only !== where.dream) return { type: item.type, id: item.id, skip: true };
  if (item.unless && where.chosen?.[item.unless.of] === item.unless.is) return { type: item.type, id: item.id, skip: true };
  const out = open(item, where);
  return out.still && typeof out.still === 'object' ? { ...out, still: fan(out.still, where) } : out;
}
const roomNameOf = (names, { team, dream }) => (dream === 'actor' ? names.actor : names.idol?.[team]) ?? null;
function open(item, where) {
  const { team, student, dream } = where;
  if (item.type === 'actor') {
    const { bridge, ...rest } = item;
    if (bridge) {
      const way = Object.hasOwn(BRIDGES, where.bridge ?? '') ? BRIDGES[where.bridge] : null;
      return way ? fillLine({ ...rest, ...bridge[way], bridgeWay: where.bridge }, student) : { ...rest, skip: true };
    }
    return fillLine(settle(rest, where), student);
  }
  if (item.type === 'student') {
    // 고친 대사 고르기: 고르기 전에는 줄 자체(첫 후보)이고, 고른 뒤에는 그 후보가 줄이 된다(id까지).
    const chosen = item.candidates && where.picked?.[item.id];
    const one = typeof item.reaskBy === 'object' ? { ...item, reaskBy: fan(item.reaskBy, where) } : { ...item };
    if (item.mismatch) one.mismatch = settle(fan(item.mismatch, where), where);
    if (chosen) return fillLine({ ...one, ...chosen, pickOf: item.id }, student);
    // 부르는 말이 든 줄(방의 답, 6화의 첫 연습과 밥차): 학생 칸의 대사를 줄로 쓰고, 판정을 보낼 칸 id를 따로 단다(학습 기록에는 줄 id를 그대로 적는다).
    if (item.byCell) {
      const cell = item.byCell[where.cell] ?? item.byCell[CELLS[0]];
      return fillLine({ ...one, ...cell, id: item.id, judgeId: cell.id }, student);
    }
    return fillLine(settle(one, where), student);
  }
  if (item.type === 'self') {
    const { names, thread, status, ...mine } = item;
    if (!item.typed) return fillLine(settle(mine, where), student);
    return { ...fillLine(settle(mine, where), student), ...(names ? { roomName: roomNameOf(names, where) } : {}), ...(thread ? { thread: thread.map((m) => fillLine(item.typed === 'room' ? roomMessage(m, team, dream) : m, student)) } : {}), ...(status ? { status: fillLine(status, student) } : {}) };
  }
  if (item.type === 'stage') {
    const { byDream, ...rest } = item;
    const out = item.inner ? { ...rest, inner: fillLine(item.inner, student) } : rest;
    if (item.caption) out.caption = fan(item.caption, where);
    if (item.retake) out.retake = { ...item.retake, line: fillLine(fan(item.retake.line, where), student) };
    if (item.goal) return { ...out, goalText: byDream[dream] ?? byDream.idol };   // 시즌 목표(5화)는 문의 글 하나
    if (byDream) return { ...out, caption: byDream[dream] ?? byDream.idol };       // 꿈에 따라 갈린 지문(3화 빈 연습실)은 고른 쪽의 글 하나로 편다
    return out;
  }
  if (item.type === 'choice') return { ...item, options: item.options.map((o) => ({ ...o, items: o.items.map((x) => itemFor(x, where)) })) };
  if (item.type !== 'screen') return item;
  if (item.view === 'room') return { ...item, roomName: item.names ? roomNameOf(item.names, where) : null, message: fillLine(roomMessage(item.message, team, dream), student) };
  // 종이(7화): 제목과 줄이 팀이나 문마다 갈릴 수 있다(벽의 약속, 학보 기사의 사진 설명)
  if (item.view === 'paper') return { ...item, ...(item.title ? { title: fillLine(settle(item.title, where), student) } : {}), lines: item.lines.map((l) => fillLine(settle(l, where), student)) };
  if (item.view === 'script') {
    // 고친 줄(of)은 고른 후보의 대사로 바꿔 보인다. 아직 고르지 않았으면 강의에 적힌 글(첫 후보) 그대로다.
    const line = (l) => { const chosen = l.of && where.picked?.[l.of]; return fillLine(chosen ? { ...l, text: chosen.text, meaning: chosen.meaning, meaningMn: chosen.meaningMn } : l, student); };
    return { ...item, ...(item.lines ? { lines: item.lines.map(line) } : {}), ...(item.margin ? { margin: item.margin.map((l) => fillLine(l, student)) } : {}) };
  }
  if (item.view === 'call') return item;
  if (item.messages) return { ...item, messages: item.messages.map((m) => ({ ...fillLine(settle(m, where), student), ...(m.status ? { status: fillLine(m.status, student) } : {}) })) };
  // 되감기(8화): 장면마다의 사진과 그때의 한마디를 이 학생의 팀과 문으로
  if (item.view === 'recap') return { ...item, frames: item.frames.map((f) => ({ ...f, still: fan(f.still ?? null, where), ...(f.voice ? { voice: fillLine(settle(f.voice, where), student) } : {}) })) };
  if (item.view === 'seats') return { ...item, hall: item.halls[dream] ?? item.halls.idol };
  if (item.lines) return { ...item, lines: item.lines.map((l) => fillLine(l, student)) };
  if (item.view === 'fridge') return { ...item, ...(item.door ? { door: fillLine(item.door, student) } : {}), ...(item.notes ? { notes: item.notes.map((n) => fillLine(n, student)) } : {}) };
  return item;
}
/**
 * 그 장면에서 이 학생이 도는 줄(오디션은 고른 꿈의 판 하나). 다시 하기 장면은 줄이 없다.
 * 갈래 안에 내 줄이나 바뀌는 사진이 있는 고르기(6화)는 고른 갈래의 줄을 그 자리에 풀어 넣는다. 무엇을 골랐는지 모르면 두 갈래를 모두 넣는다.
 */
export function sceneLines(scene, where) {
  return rawLines(scene, where.dream).flatMap((item) => {
    if (item.type !== 'choice' || !item.options.some((o) => o.items.some((x) => x.type === 'student' || x.still))) return [itemFor(item, where)];
    const picked = item.options.filter((o) => o.id === where.chosen?.[item.id]);
    return [{ type: 'choice', id: item.id, question: item.question, options: [] }, ...(picked.length ? picked : item.options).flatMap((o) => o.items.map((x) => itemFor(x, where)))];
  });
}
/** 그 장면의 펴기 전 줄(오디션은 고른 꿈의 판). 재생기는 이것을 한 줄씩 보이기 바로 앞에 편다. */
export const rawLines = (scene, dream) => (scene.kind === 'audition' ? scene.byDream[dream] : scene.items) ?? [];
/** 장면의 길이 가운데 이 줄이 차지하는 몫(위 띠의 진행). 갈래 안에 내 줄까지 든 고르기(6화 말투)는 갈래의 줄 수만큼 길다. */
export const weightOf = (item) => (item.type === 'choice' && item.options.some((o) => o.items.some((x) => x.type === 'student')) ? 1 + Math.max(...item.options.map((o) => o.items.length)) : 1);
/** 이야기 장면에서 말이 오가는 줄(상대와 학생)만 대본 차례로. 노트 고르기와 녹음 보내기가 이 목록에서 줄을 찾는다. 이야기 속에서 내가 틀리게 하는 말(self)과 보이지 않을 다리 줄은 들어오지 않는다.
 *  말하지 않고 넘긴 가족 줄(8화)도 들어오지 않는다. 그래서 되묻기, 다시 하기, 앞 판에서 틀린 줄에서 함께 빠진다. */
export function spokenLines(lesson, where) {
  return lesson.scenes.flatMap((scene) => sceneLines(scene, where)).filter((x) => !x.skip && (x.type === 'actor' || x.type === 'student') && !familyOff(x, where));
}
/** 말하지 않고 넘기는 학생 줄인지: 줄에서 따로 넘겼거나, 가족 이야기를 넘어가기로 한 학생의 가족 줄이다. */
export const familyOff = (item, where) => item.type === 'student' && (!!where.passed?.has(item.id) || (where.family === false && item.familySeat === true));
/** 이번 판에서 할 수 있었던 내 줄(끝 화면의 셈과 내 객석). 앞에서 이미 말한 가족 줄은 뒤에서 넘어가기로 바꿔도 말한 줄로 남는다. said(id)는 그 줄을 말했는지. */
export function myLines(lesson, where, said) {
  return lesson.scenes.flatMap((scene) => sceneLines(scene, where)).filter((x) => !x.skip && x.type === 'student' && (!familyOff(x, where) || said(x.id)));
}
/** 들은 말로 갈리는 줄(8화 인터뷰의 branch)의 답. 'sure'는 분명한 답이고, 글이 없으면(녹음 없이 지나갔거나 넘어갔으면) 대본대로 답한 것으로 본다. 'unsure'면 한 번 되묻는다. */
export const branchOf = (item, heard) => (!String(heard ?? '').trim() || heardAny(heard, item.branch.any) ? 'sure' : 'unsure');
/** 방의 첫 대화를 마칠 때 통로에 넘기는 모범 대사(5화 roomDone의 model): 방의 학생 줄 id마다 학생 칸의 글. */
export function roomModel(lesson, where) {
  const out = {};
  for (const scene of lesson.scenes) for (const item of sceneLines(scene, where)) if (item.type === 'student' && item.room) out[item.id] = item.text;
  return out;
}
/** 그 학생 줄 바로 앞에서 말을 건 상대 대사(다시 하기의 들머리). 같은 장면 안에서만 찾고, 못 알아들은 말은 건너뛴다. */
export function promptOf(lesson, where, lineId) {
  for (const scene of lesson.scenes) {
    const items = sceneLines(scene, where), at = items.findIndex((x) => x.type === 'student' && x.id === lineId);
    if (at >= 0) return items.slice(0, at).reverse().find((x) => x.type === 'actor' && !x.garbled && !x.skip) ?? null;
  }
  return null;
}

/** 그 장면을 열 때 깔아 둘 사진: 장면의 사진, 없으면 앞 장면들에서 마지막으로 보였을 사진, 그것도 없으면 표지. 하나도 없으면 null. */
export function stillBefore(lesson, where, n) {
  for (let at = n; at >= 1; at -= 1) {
    const scene = lesson.scenes[at - 1];
    const last = at < n ? sceneLines(scene, where).reverse().find((x) => x.still)?.still : null;
    if (last ?? scene.still) return last ?? fan(scene.still, where);
  }
  return fan(lesson.assets?.poster ?? null, where);
}
/** 그 대사를 하던 자리의 사진(다시 하기 뒤에 깐다). 그 줄까지 마지막으로 바뀐 사진이고, 없으면 그 장면을 열 때의 사진이다. 없는 줄이면 null. */
export function stillAt(lesson, where, lineId) {
  for (const [i, scene] of lesson.scenes.entries()) {
    const items = sceneLines(scene, where), at = items.findIndex((x) => x.id === lineId);
    if (at >= 0) return items.slice(0, at + 1).reverse().find((x) => x.still)?.still ?? stillBefore(lesson, where, i + 1);
  }
  return null;
}

/** 속말(inner): 그 나라에서 「밥 먹었어요?」가 인사인지 확인된 학생에게만 글을 준다. 나라를 모르거나 확인되지 않았으면 null(줄을 건너뛴다). */
export function innerLine(item, from) {
  const at = clean(from);
  if (!at) return null;
  for (const side of ['yes', 'no']) if (item.countries?.[side]?.includes(at)) return item.byCountry[side];
  return null;
}

/** 모범에 「-습니다」로 끝나는 문장이 있는 줄인지. 그런 줄에는 「끝에 '요'를 붙여 말해요」라고 안내하지 않는다(요와 습니다 둘 다 맞다). */
export const endsFormal = (text) => sentences(text).some((x) => /[가-힣]니다[.!?…]*$/u.test(x));

/* ── 마지막 장면 ── */
/**
 * 갈래를 잊은 창(이어 하기)에서, 학습 기록의 그 줄이 이번에 하지 않은 갈래의 것인지. 두 갈래를 한 판에 다 하지는 않으니 더 나중에 말한 갈래가 이번 것이다.
 * 고르기는 갈래끼리, 건너뛸 수 있는 줄(unless)은 갈림이 있는 앞줄과 견준다. 대사를 골라 말한 줄은 고른 후보의 id로 적히므로 후보까지 함께 본다.
 * 이 창에서 고른 것이 있으면 줄 목록이 이미 그 갈래뿐이라 늘 false다.
 */
export function offBranch(lesson, where, history, lineId) {
  const last = (id) => Math.max(-1, ...(history?.[id] ?? []).map((r) => r.at).filter(Number.isFinite));
  for (const scene of lesson.scenes) for (const item of rawLines(scene, where.dream)) {
    if (item.id === lineId && item.unless && where.chosen?.[item.unless.of] === undefined && last(item.unless.of) > last(lineId)) return true;
    if (item.type !== 'choice' || where.chosen?.[item.id] !== undefined) continue;
    const spoken = item.options.map((o) => o.items.filter((x) => x.type === 'student').flatMap((x) => x.candidates?.map((c) => c.id) ?? [x.id])), mine = spoken.find((ids) => ids.includes(lineId));
    if (!mine) continue;
    const when = (ids) => Math.max(-1, ...ids.map(last));
    if (spoken.some((ids) => ids !== mine && when(ids) > when(mine))) return true;
  }
  return false;
}
/**
 * 다시 할 한 줄. 이번 판에서 막힌 줄 → 학습 기록에 남은 이 화의 틀린 줄(아직 고치지 않은 것 먼저) → 목표 줄.
 * stuck: pickNote()의 답 { item, note, takeId } | null. plan: planRevisit()의 답 | null(모름).
 */
export function lineToRetry({ stuck, plan, lineIds, goal }) {
  if (stuck) return { lineId: stuck.item.id, mode: 'note', note: stuck.note, noteTakeId: stuck.takeId ?? null, kind: stuck.note.kind, from: 'now' };
  const mistakes = (plan?.mistakes ?? []).filter((m) => lineIds.includes(m.lineId));
  const past = mistakes.find((m) => !m.fixed) ?? mistakes[0];
  if (past) return { lineId: past.lineId, mode: 'note', note: null, noteTakeId: null, kind: past.kind, from: 'record' };
  return { lineId: goal, mode: 'practice', note: null, noteTakeId: null, kind: null, from: 'goal' };
}

/**
 * 처음 보는 대사 둘. 안 본 줄(seen이 false)을 대본 차례로 먼저, 모자라면 본 줄로 채운다. 본 적이 있는지 모르는 줄은 본 줄로 친다.
 * fresh: 둘 다 안 본 것이 확실한지 — 그때만 「처음 보는 대사」라고 부른다.
 */
export function pickNewLines(candidates, seen, count = 2) {
  const asked = candidates.map((c) => ({ candidate: c, unseen: seen(c.id) === false }));
  const lines = [...asked.filter((x) => x.unseen), ...asked.filter((x) => !x.unseen)].slice(0, count);
  return { lines, fresh: lines.length === count && lines.every((x) => x.unseen) };
}
/** 1화의 새 상황 화면이 받는 문항 꼴. 본 적이 있거나 모르는 줄은 reviewed를 내려 새 말을 해낸 기록으로 남지 않게 하고, 모범의 검수 여부는 따로 넘긴다. */
export function newLineItem({ candidate: c, unseen }) {
  return { id: c.id, prompt: c.prompt.en, promptKo: c.prompt.ko, promptMn: c.prompt.mn, skill: c.skill, difficulty: c.difficulty, answerSec: c.answerSec,
    reviewed: unseen && c.reviewed === true, modelReviewed: c.reviewed === true };
}
