'use strict';
/* 시험이 정말 잘못을 잡아내는지 본다. 엔진의 지킴을 하나씩 없앤 채 그 지킴을 맡은 상황을 돌린다. 통과해 버리면 시험에 구멍이 있거나, 없어도 되는 지킴이다.
   node desktop/tests/standard/망가뜨리기.cjs [이름의 한 토막]
   새 지킴을 엔진에 더하면 여기에도 그 지킴을 없앤 줄을 하나 더한다 */
const path = require('node:path'), {spawn} = require('node:child_process');
const S = 'solio-standard.cjs', K = 'solio-keep.cjs', C = 'solio-card.cjs', T = 'solio-trail.cjs', W = 'solio-why.cjs', L = 'site-check.cjs', V = 'site-watch.cjs', B = 'bot-hours.cjs', H = 'host.cjs', M = 'std.manifest.cjs';
/* 망가뜨린 것 | 파일 | 본래 글 | 바꾼 글 | 이 지킴을 맡은 묶음과 상황 이름의 한 토막 */
const BREAKS = [
  /* 보내기와 누르기 */
  ['보내기 앞에 「하는 중」을 적지 않음', S, "if (sends) t.keep(await put(e, t.held, kept.data, {...kept.std, acts: [...acts.filter(a => a !== act), {key: item.key, mark, state: 'doing', at: now(), value: item.value}]}, true));", '', '보내기', '보낸 편지함을 볼 수 없는 곳'],
  ['바탕이 바뀌었는지 보지 않음', S, "if (!(watch && card.goes === 'open') && srcOf(card, item.key, kept, sees) !== item.src)", 'if (false)', '보내기', '가격을 고치자마자'],
  ['같은 손님인지를 글이 같은지로만 봄', S, "a.state !== 'skip' ? once(card) || a.mark === item.mark", "a.state !== 'skip' ? a.mark === item.mark", '보내기', '이미 답한 문의가'],
  ['다른 PC에서 이미 보낸 것을 보지 않음', S, '&& await wentOf(card, item.key, item.value, now()) === true)', '&& false)', '보내기', '가게 PC와 집 PC'],
  ['막 보낸 것을 「안 나감」으로 곧바로 믿음', S, 'SURE_MS = 2 * MIN', 'SURE_MS = 0', '보내기', '보낸 편지함을 볼 수 있는 곳'],
  ['두 번 누른 것을 따로 함', S, 'if (going.has(slot)) return {wait: going.get(slot).wait};', '', '보내기', '세 번 누름'],
  ['잇달아 두 번 누른 것을 두 번 엶', S, 'if (tapped?.slot === slot && now() >= tapped.at && now() - tapped.at < TWICE_MS) return {wait: Promise.resolve(tapped)};', '', '지킴', '여는 단추를 잇달아'],
  ['날짜가 지난 건도 함', S, ' || item.until <= now()', '', '이어짐', '날짜가 지난'],
  ['누르실 때 인터넷을 보지 않음', S, "if (outOf(card, 'press') && !(await online())) throw why('OFFLINE');", '', '보내기', '끊긴 채 보내기를'],
  ['누르신 일을 저절로 다시 한다고 말함', S, "tap = !['보기', '읽기'].includes(first)", 'tap = false', '보내기', '끊긴 채 보내기를'],
  ['받는 분이 바뀌어도 표가 그대로임', S, "card.goes === 'send' || more.warn ? src : 0", 'more.warn ? src : 0', '지킴', '받는 분이 바뀐 뒤'],
  ['보내던 것의 그때 내용을 적지 않음', S, "state: 'doing', at: now(), value: item.value}", "state: 'doing', at: now()}", '지킴', '받는 분이 바뀐 뒤'],
  ['나갔는지 모르는 것을 매분 물음', S, ' && ago(std.ran, t) >= Math.min(HOUR, ago(a.at, t) / 2)', '', '지킴', '나갔는지 모르는'],
  ['누르신 일에 멈춤 신호를 주지 않음', S, 'for (const g of [...going.values()]) g.stop(why(key));', '', '지킴', '누르신 일을 하는 사이'],
  ['저장한 것을 또 저장함', S, "act?.state === 'done' && (once(card) || records)", "act?.state === 'done' && once(card)", '지킴', '저장하는 단추를'],
  ['화면에서 내려간 건을 엶', S, "if (card.says && !sayItem(card, kept, item)) throw why('GONE');", '', '지킴', '화면에서 내려간'],
  ['끄시는데 보낸 편지함을 오래 봄', S, 'live(t.held) && !closing ? await wentOf(', 'live(t.held) ? await wentOf(', '지킴', '누르신 일이 끝나기 전에'],
  ['끄실 때 누르신 일을 기다리지 않음', S, ', ...[...going.values()].map(g => g.wait)', '', '지킴', '누르신 일이 끝나기 전에'],
  ['밖을 보는 사이 답하신 것을 덮음', S, 'if (was && !cur.std.acts.some(a => same(a) && a.state === was.state && a.at === was.at)) return;', '', '지킴', '나갔는지 확인하는 사이'],
  ['누를 때의 한도를 묻지 않음', S, "await allowed(card, t.held, 'press');", '', '지킴', '한도와 요금제는'],
  /* 준비하는 카드 */
  ['정한 꼴이 아닌 결과를 화면에 올림', S, "if (card.good(value) !== true) throw code('BAD_RESULT', '정한 꼴이 아님');", '', '보내기', '모두 엉뚱하게'],
  ['한 건이 잘못되면 모두 멈춤', S, 'if (w.key === null || !ALONE.includes(w.key) || error?.whole) throw error;', 'throw error;', '보내기', '한 건만 엉뚱하게'],
  ['손수 고치신 건에도 AI를 부름', S, "else if (was?.by === 'you') out[n]", 'else if (false) out[n]', '보내기', '손수 고친 초안'],
  ['다 지은 뒤 손수 고친 글을 덮어씀', S, "return y?.by === 'you' ? [y.src === i.src ? y : itemOf(card, y.key, y.value, i.src, {by: 'you', warn: true})] : i.lost ? [] : [i]; })", 'return i.lost ? [] : [i]; })', '보내기', '짓는 동안 다른'],
  ['치우신 건을 손님이 다시 물어도 모름', S, '!card.calls ? a.src === item.src :', '!card.calls ? true :', '이어짐', '치운 답장은'],
  ['치우신 잘못된 건을 목록에서 잃음', S, "else if (act?.state === 'skip' && !watch) out[n] = was?.src === src ? was : null;", "else if (act?.state === 'skip' && !watch) out[n] = null;", '보내기', '그 한 건을 치움'],
  ['쉬는 시간을 늘리지 않음', S, '5 * 2 ** (times - 1)', '5', '이어짐', '하루 종일 멈춤'],
  ['엉뚱하게 지어진 건의 손수 고친 글을 잃음', S, 'items.push({key: i.key, src: srcOf(card, i.key, kept, sees), lost: true});', ';', '보내기', '손수 고친 초안의 다음'],
  ['두 번 치운 것을 두 번 적음', S, "what === 'skip' && did !== 'skip'", "what === 'skip'", '보내기', '두 번 치우고'],
  ['그만둔 뒤에도 뒤에서 계속 지음', S, "if (run.halted) throw code('CANCELLED', '이미 그만둔 일');", '', '이어짐', '보다가 그만둠'],
  ['화면에 알리지 않음', S, 'const changed = id => { try { onChanged(id); }', 'const changed = () => { try { }', '이어짐', '알림이 올 때만'],
  ['바탕이 바뀐 건을 새로 준비하지 않음', S, 'if (stale) await renew(e, t); else if', 'if (stale) ; else if', '이어짐', '한 주에 한 번 도는'],
  ['하는 사이 적으신 것을 모름', S, 'if ((cur.std.n !== kept.std.n || rev !== sees.rev) && round < 2) return null;', '', '지킴', '점검하는 사이 적으신'],
  ['PC 시계가 앞서 있던 것을 모름', C, '=> (ran > now + 3e5 ? 0 : ran);', '=> ran;', '지킴', 'PC 시계가 앞서 있다가'],
  ['앞서 있던 시계로 잰 때를 그대로 믿음', S, 'ago(was.tried, now()) < restOf(was.times)', 'now() - was.tried < restOf(was.times)', '지킴', 'PC 시계가 앞서 있는 동안'],
  /* 장부 */
  ['옛 화면에서 적은 것도 그대로 적음', S, "    throw why('CHANGED');\n  }", '    return false;\n  }', '장부', '다른 창에서 적은 뒤'],
  ['같은 화면에서 두 번 적은 것을 모름', S, '    if (std.last && std.last.seen === seen && std.last.sum === sum) return true;', '', '장부', '같은 입금을 두 번'],
  ['장부를 고치자마자 옛 준비로 보냄', S, "if (card.goes !== 'open') await freshen(card, t.held);", '', '장부', '입금을 적자마자'],
  ['첫 자료를 적자마자 앞의 준비로 저장함', S, ': !std.n) continue;', ': true) continue;', '장부', '읽는 기능에 첫 자료'],
  ['표 없이 부른 되돌리기가 다른 것을 되돌림', S, "if (!text(seen)) throw why('CHANGED');", '', '장부', '표 없이 되돌리기'],
  ['장부에 넣은 건을 장부가 기억하지 않음', S, '(from ? {took: [...took,', '(from ? {lost: [...took,', '장부', '넣는 중에 앱이 꺼지고'],
  ['장부에서 되돌려도 넣은 것으로 남음', S, 'took: from ? took.filter(x => !(x.from === from.from && x.key === from.key)) : took', 'took', '장부', '되돌림(영수증에서'],
  ['넣는 사이 바뀐 계정의 장부에 적음', S, 'if (card.into) { t.guard(); const f', 'if (card.into) { const f', '장부', '넣는 사이 계정이'],
  ['누를 때만 바깥에 닿는데 준비도 멈춤', S, "const {card} = e, out = outOf(card, 'make'), watch", 'const {card} = e, out = card.outside, watch', '장부', '끊긴 채 장부를'],
  ['비밀값을 지우셔도 옛 모습에 남음', S, 'const past = clear ? [] :', 'const past = false ? [] :', '지킴', '비밀값이 든'],
  ['되돌리시면 본체가 적은 것도 사라짐', S, 'return data ? [{...p, data}] : [];', 'return [p];', '지킴', '본체만 적는'],
  ['화면이 본체만의 적기를 부름', S, ' && !(screen && card.inner?.includes(name))', '', '지킴', '본체만 적는'],
  ['목록으로 감싼 이름으로 본체만의 적기를 부름', S, 'fn = text(name) && ', 'fn = ', '지킴', '적기 이름을 목록으로'],
  ['화면이 점검 결과를 고쳐 씀', S, "(name !== 'item' || card.calls || !card.prepare)", "(name !== 'item' || !card.prepare)", '지킴', '점검한 결과를'],
  /* 줄과 부탁 */
  ['바깥을 부르는 일을 한꺼번에 함', S, 'if (busy < size) busy++;', 'if (true) busy++;', '장부', 'AI를 부르는 기능 열이'],
  ['긴 일이 이 PC 안의 셈을 막음', S, ': lanes.here);', ': lanes.out);', '장부', '긴 일이 도는 동안'],
  ['무거운 일을 한꺼번에 함', S, 'card.heavy && !isEvent(cause) ? lanes.heavy :', 'false ? lanes.heavy :', '지킴', '무거운 것은 하나씩'],
  ['가벼운 소식도 무거운 줄에 세움', S, 'card.heavy && !isEvent(cause) ? lanes.heavy :', 'card.heavy ? lanes.heavy :', '지킴', '가벼운 소식은 무거운 줄을'],
  ['가벼운 줄에서 무거운 일을 함', S, 'if (run.lane !== lane) return; run.go();', 'run.go();', '지킴', '가벼운 소식은 무거운 줄을'],
  ['무거워진 일의 줄을 옮기지 않음', S, 'queue(busy, to, front);', 'queue(busy, busy.lane, front);', '지킴', '가벼운 소식은 무거운 줄을'],
  ['소식으로 본 것이 정해 둔 때를 미룸', S, 'ran = part || light ? cur.std.ran : began', 'ran = part ? cur.std.ran : began', '지킴', '소식으로 가볍게 본 것은'],
  ['누르신 것도 줄 뒤에 섬', S, '(front ? first : rest).push(r)', 'rest.push(r)', '지킴', '「한 번에 점검」은'],
  ['이미 줄에 선 것은 누르셔도 앞으로 나오지 않음', S, 'else if (front || to !== busy.lane) queue(', 'else if (to !== busy.lane) queue(', '지킴', '「한 번에 점검」은'],
  ['같은 기능이 두 겹으로 돎', S, '    if (busy) {\n', '    if (false) {\n', '지킴', '도는 중에 또'],
  ['하나만 보는 회차가 모두를 답한 것으로 침', S, '&& (!now.only || (!!ask.only && ask.only.every(k => now.only.includes(k))))', '', '지킴', '도는 중에 또'],
  ['도는 사이 난 사건을 잃음', S, "=> !isEvent(ask.cause) && ask.cause !== 'back'", "=> ask.cause !== 'back'", '지킴', '도는 중에 또'],
  ['가볍게 본 것을 누르신 것의 답으로 줌', S, ' && !isEvent(now.cause) && (!now.only', ' && (!now.only', '지킴', '사건으로 가볍게'],
  ['줄에 서 있던 일을 다음 계정으로 함', S, "enter(id, '읽기', async (_, t) => ({kept: await prepare(e, t, run), lv: t.lv, own: t.own}), held)", "enter(id, '읽기', async (_, t) => ({kept: await prepare(e, t, run), lv: t.lv, own: t.own}))", '지킴', '줄에 서 있는 사이 계정이'],
  ['이어서 돌 것을 고르는 사이 바뀐 계정의 것을 돌림', S, ' && live(held) && !closing) await start(', ') await start(', '지킴', '이어서 돌 것을 고르는'],
  ['한꺼번에 보는 사이 바뀐 계정의 것을 섞음', S, 'faces: live(held) ? faces : []', 'faces', '지킴', '여럿을 한꺼번에 보는 사이'],
  ['자료를 지우는 중에도 하던 일을 마저 적음', S, "wiped: () => reset('CLOSING')", 'wiped() {}', '지킴', '자료를 지우는 사이'],
  /* 점검하는 카드 */
  ['괜찮은 점검도 사장님을 부름', S, 'Math.max(judge(card, item) ?? 0,', 'Math.max(1,', '점검', '모두 괜찮으면'],
  ['넘기신 문제가 나빠져도 모름', S, 'callOf(card, item) <= a.call', 'true', '점검', '더 나빠지면'],
  ['낮아졌다가 다시 급해진 것을 모름', S, '[call < a.call ? {...a, call} : a]', '[a]', '점검', '더 나빠지면'],
  ['풀린 문제의 넘김을 잊지 않음', S, 'if (!call || kindOf(card, item) !== a.kind) return [];', 'if (kindOf(card, item) !== a.kind) return [];', '지킴', '풀린 뒤 못 보게'],
  ['같은 급의 다른 문제를 넘긴 것으로 가림', S, 'if (!call || kindOf(card, item) !== a.kind) return [];', 'if (!call) return [];', '지킴', '넘기신 뒤 같은 급의'],
  ['오래 보지 못한 급한 것을 넘긴 채로 둠', S, 'if (call === 2 && began - Math.max(had.get(a.key)?.seen ?? began, a.at) > WEEK_MS) return [];', '', '지킴', '넘기신 뒤 같은 급의'],
  ['다시 넘기신 급한 것을 곧바로 또 부름', S, 'began - Math.max(had.get(a.key)?.seen ?? began, a.at) > WEEK_MS', 'began - (had.get(a.key)?.seen ?? began) > WEEK_MS', '지킴', '넘기신 급한 것을 이레'],
  ['못 본 까닭을 넘기신 것이 진짜 문제까지 가림', S, 'none(item.value) || (item.stop && !troubled(card, item)) ?', 'none(item.value) ?', '지킴', '괜찮던 것이 사장님이'],
  ['못 본 까닭이 바뀌어도 넘긴 채로 둠', S, '(item.stop && (!call || troubled(card, item)))', 'item.stop', '지킴', '괜찮던 것이 사장님이'],
  ['괜찮다던 옛 말에 단추를 닮', S, '(item.stop && !troubled(card, item)) || !(card.button', '(item.stop && none(item.value)) || !(card.button', '지킴', '괜찮던 것이 사장님이'],
  ['못 보게 된 건에 괜찮다던 옛 말을 보임', S, "state === 'stopped' && call ? {...i, value: null} : i", 'i', '지킴', '괜찮던 것이 사장님이'],
  ['넘길 것이 없는데 넘겼다고 답함', S, '!item || !callOf(card, item) || [', '!item || [', '지킴', '괜찮던 것이 사장님이'],
  ['옛 화면의 답을 했다고 함', S, "'not-went': !act}[what]) throw why('CHANGED');", "'not-went': !act}[what]) ;", '점검', '옛 화면에서 넘기거나'],
  ['볼 수 없게 되면 넘기신 것을 잊음', S, 'if (blind(card, item) || (item.stop &&', 'if ((item.stop &&', '지킴', '볼 수 없는 것은'],
  ['볼 수 없는 것을 괜찮다고 함', S, "blind(card, i) ? 'blind' :", '', '지킴', '볼 수 없는 것은'],
  ['이번에 보지 못한 것을 풀린 것으로 침', S, 'let value = old?.value ?? null;', 'let value = null;', '점검', '이번에 보지 못한'],
  ['보지 못한 건의 본 때를 잃음', S, '...(old?.seen && value ? {seen: old.seen} : {}),', '', '지킴', '꼴이 틀린 건은'],
  ['꼴이 틀린 점검을 말없이 뺌', S, "if (watch) miss(i, 'OURS', 'BAD_RESULT');\n", 'if (false) ;\n', '지킴', '꼴이 틀린 건은'],
  ['이름 없는 건을 말없이 뺌', S, "if (watch) throw code('BAD_RESULT', '이름 없는 건');", '', '지킴', '꼴이 틀린 건은'],
  ['정한 꼴이 아닌 부름을 그대로 믿음', S, "items.push(watch ? judged(card, item) : item);", 'items.push(item);', '지킴', '꼴이 틀린 건은'],
  ['옛 판이 남긴 값을 그대로 보임', S, 'try { if (!none(value)) judged(card, old); } catch { value = null; }', '', '지킴', '옛 판이 남긴'],
  ['바탕이 그대로면 점검을 새로 하지 않음', S, ': !watch)) out[n] = was;', ': true)) out[n] = was;', '점검', '하나씩 보는'],
  ['한 건만 보고 나머지를 풀린 것으로 침', S, 'if (part) list = [...was.items.flatMap(i => (part.has(i.key) ? list.filter(x => x.key === i.key) : [i])), ...list.filter(i => !had.has(i.key))];', '', '지킴', '한 건만 다시 본'],
  ['보는 김에 함께 본 건을 버림', S, 'new Set([...only, ...list.map(i => i.key)])', 'new Set(only)', '지킴', '하나만 다시 보다가'],
  ['처음 보는 건을 다음 회차까지 미룸', S, ', ...list.filter(i => !had.has(i.key))];', '];', '지킴', '하나만 다시 보다가'],
  ['달라고 하지 않은 못 본 건을 세움', S, 'if (!only || only.has(i.key)) items.push(unseen(', 'if (true) items.push(unseen(', '지킴', '하나만 다시 보다가'],
  ['하나만 보다 없어진 것을 알고도 앞의 것을 둠', S, 'const part = only && !need ?', 'const part = only ?', '지킴', '하나만 다시 보다가'],
  ['한 건만 보고 나머지의 넘김을 잊음', S, 'if (only && !only.has(a.key)) return [a];', '', '지킴', '한 건만 다시 본'],
  ['한 건만 보고 모두 본 것으로 적음', S, 'const next = part ? {...was, items: list} :', 'const next = false ? {...was, items: list} :', '지킴', '한 건만 다시 본'],
  ['앞서 본 것이 없는데 하나만 봄', S, 'run.ask.only && was && was.at !== null ?', 'run.ask.only ?', '지킴', '저장 파일이 깨짐'],
  ['열어 드린 뒤 돌아오셔도 다시 보지 않음', S, 'if (watch) opened.set(t.key, (opened.get(t.key) ?? new Map()).set(item.key, {at: now(), looked: 0}));', '', '점검', '설정을 고치고'],
  ['돌아오실 때마다 쉬지 않고 봄', S, 't - o.looked >= BACK_GAP', 'true', '지킴', '열어 드린 건은 한 시간'],
  ['열어 드린 것을 끝없이 지켜봄', S, 't - o.at < BACK_MS ?', 'true ?', '지킴', '열어 드린 건은 한 시간'],
  ['고쳤다고만 적고 다시 보지 않음', S, "else if (card.calls && card.goes === 'save' && keys.length) void start(id, {cause: 'hand', only: keys});", '', '점검', '점검이 PC에'],
  ['한 번 고친 문제는 또 생겨도 부르지 않음', S, "if (a.state !== 'skip') return a.at > began || (item?.stop && item.times < 3) ? [a] : [];", "if (a.state !== 'skip') return [a];", '점검', '점검이 PC에'],
  ['고친 뒤 끝내 못 봐도 했다고만 함', S, '(item?.stop && item.times < 3) ? [a]', 'item?.stop ? [a]', '점검', '고친 뒤 확인을'],
  ['누르실 때만 도는 기능에 「저절로 다시」라고 함', S, 'words: out.words, tap: !self, redo', 'words: out.words, tap: false, redo', '지킴', '저절로 돌지 않는 기능이'],
  ['쉬는 중의 못 본 건에 「저절로 다시」라고 함', S, "tap: !alone(card, lv), redo: !alone(card, lv), until: WHY[i.stop].turn === 'you' || !alone(card, lv) ? null", "tap: false, redo: !alone(card, lv), until: WHY[i.stop].turn === 'you' ? null", '지킴', '저절로 돌지 않는 기능이'],
  ['누르실 때만 도는 기능이 멈췄는데 누르실 단추를 주지 않음', S, 'redo: !self, times', 'redo: false, times', '지킴', '저절로 돌지 않는 기능이'],
  ['쉬는 중의 못 본 건에 누르실 단추를 주지 않음', S, 'redo: !alone(card, lv), until', 'redo: false, until', '지킴', '저절로 돌지 않는 기능이'],
  ['저절로 다시 할 건에도 「다시 하기」를 세움', S, 'redo: !alone(card, lv), until', 'redo: true, until', '지킴', '저절로 돌지 않는 기능이'],
  ['단추의 말에 건 이름을 주지 않음', S, 'card.button.say(i.value, env, about)', 'card.button.say(i.value, env)', '지킴', '단추는 건의 이름과'],
  ['누를 때는 건 이름을 주지 않음', S, 'card.button.when?.(item.value, env, {key: item.key, data: kept.data})', 'card.button.when?.(item.value, env, {})', '지킴', '단추는 건의 이름과'],
  ['적으실 자리를 까닭에 싣지 않음', W, 'door: words.door ?? null', 'door: null', '지킴', '적으실 자리가'],
  ['「적기 전」에 적으실 자리를 싣지 않음', S, 'door: r.door ?? null});', 'door: null});', '지킴', '적으실 자리가'],
  ['가게 정보의 빈 칸을 찬 것으로 앎', C, 'return filled(sees.canon?.[group]?.[name]);', 'return true;', '지킴', '가게 정보의 어느 칸이'],
  ['빈 글과 빈 목록을 찬 것으로 앎', C, "typeof v === 'string' ? v.trim().length > 0 :", "typeof v === 'string' ? true :", '지킴', '가게 정보의 어느 칸이'],
  ['점검할 것이 없는 것을 멈춤이라고 함', S, "if (short && !watch) throw why('NEED'", "if (short) throw why('NEED'", '지킴', '점검할 것이 아직'],
  ['「연결 전」이라는 답을 버림', S, 'if (watch && plain(value) && plain(value.need)) {', 'if (false) {', '지킴', '「연결 전」이라고'],
  ['와이파이 로그인 화면에서 사이트 탓을 함', S, "if (watch && out && items.some(i => i.stop || callOf(card, i)) && !(await online(true))) throw why('OFFLINE');", '', '지킴', '카페 와이파이'],
  ['이어진 듯만 해도 다시 두드림', S, "online(stops.get(t.key)?.key === 'OFFLINE')", 'online()', '지킴', '카페 와이파이'],
  ['다시 하기를 누르시면 앞의 것을 지움', S, "if (what === 'retry' && item && card.calls) only = [item.key];", 'if (false) ;', '지킴', '다시 하기를 눌러도'],
  /* 때 */
  ['사장님이 정하신 시각을 모름', C, '.test(own) ? own : OWN)', '.test(own) ? OWN : OWN)', '점검', '정한 시각'],
  ['급한 건을 자주 보지 않음', S, 'callOf(card, i) === 2 ? bad : Infinity', 'false ? bad : Infinity', '지킴', '켤 때와 급한'],
  ['켜실 때 부르던 것을 다시 보지 않음', S, "cause === 'open' ? OPEN_GAP : Infinity", 'Infinity', '지킴', '켤 때와 급한'],
  ['켤 때마다 모두 다시 봄', C, "cause === 'open' && (!g.hours || now - was >= g.hours * 36e5)", "cause === 'open'", '지킴', '켤 때와 급한'],
  ['쉬게 하셔도 못 본 건을 다시 봄', S, '    if (!lv) return null;\n', '', '지킴', '쉬게 하셨을 때'],
  ['쉬는 중에 저절로 멈춘 것을 보임', S, 'stop && (t.lv || stop.hand || stop.until === null) ? stop : null', 'stop', '지킴', '쉬게 하셨을 때'],
  ['쉬는 중에 손수 누르신 것도 이어 하지 않음', S, '((lv || stop.hand) && again)', '(lv && again)', '지킴', '쉬게 하셨을 때'],
  ['못 본 건을 매분 다시 봄', S, 'ago(i.tried, t) >= restOf(i.times)', 'true', '지킴', '못 본 건은 5분'],
  ['어제 못 본 것과 이어서 셈', S, 'i?.stop && t - i.tried < Math.max(TIMES_MS, restOf(i.times) + HOUR) ? i.times : 0', 'i?.stop ? i.times : 0', '지킴', '못 본 건은 5분'],
  ['오래 쉰 건을 처음부터 다시 셈', S, 'Math.max(TIMES_MS, restOf(i.times) + HOUR)', 'TIMES_MS', '지킴', '쉬는 시간이 여섯 시간'],
  /* 카드와 단계와 얼굴 */
  ['점검하는 카드가 밖으로 보내게 둠', C, "if (c.calls && (c.goes === 'send' || c.into)) return '7 누르면 일어나는 일';", '', '점검', '밖으로 보내지'],
  ['종류를 빠뜨린 점검 카드를 세움', C, '(!fn(c.calls) || !fn(c.kind))', '!fn(c.calls)', '점검', '밖으로 보내지'],
  ['읽는 것이 목록이 아니어도 받음', C, "if (c.uses !== undefined && !Array.isArray(c.uses)) return '3 읽는 것';", '', '지킴', '카드의 칸을 잘못'],
  ['잘못 적은 칸을 조용히 넘김', C, "if (Object.keys(c).some(k => !FIELDS.has(k))) return '1 모르는 칸이 있음';", '', '지킴', '카드의 칸을 잘못'],
  ['보이는 말이 틀리면 화면이 무너짐', S, 'return {title: i.name ?? card.name, line: null, rows: []}; }', 'throw error; }', '점검', '보이는 말이'],
  ['카드 한 장의 잘못으로 모두 보이지 않음', S, '    try { return paint(card, held, kept, more); }', '    if (1) return paint(card, held, kept, more); try { }', '지킴', '카드 한 장의 얼굴이'],
  ['닫힌 단계의 카드가 열림', S, "if (!(await openTo())(card)) return nowhere(id, 'GONE');", '', '지킴', '아직 열지 않은'],
  ['닫힌 단계의 카드가 저절로 돎', S, 'list = [...table].filter(([, e]) => open(e.card));', 'list = [...table];', '지킴', '아직 열지 않은'],
  ['닫힌 카드를 읽는 열린 카드를 세움', S, 'rank(fine.get(u)) <= rank(card) && ', '', '지킴', '아직 열지 않은'],
  ['숨은 카드를 화면에 줌', S, "table.get(id).card.place !== 'hidden' && open", 'open', '점검', '모든 기능을 한꺼번에'],
  ['여럿을 볼 때 사장님의 자료도 실음', S, 'mine: kept && mine ?', 'mine: kept ?', '점검', '모든 기능을 한꺼번에'],
  /* 남기는 자리 */
  ['짝 파일을 쓰지 않음', K, 'if (twice && seen !== null) await write(e.twin, held, packed.body, ok);', '', '저장', '저장:본래 파일이 깨짐'],
  ['처음 적으실 때도 짝부터 씀', K, 'if (twice && seen !== null) await write(', 'if (twice) await write(', '저장', '처음 적으실 때 본래'],
  ['짝만 못 쓴 것을 다 쓴 것으로 앎', K, 'landed && paired', 'landed', '저장', '처음 적으실 때 본래'],
  ['무엇이 들었는지 모르는 짝을 베끼지 않고 덮음', K, 'if (twice && odd) await aside(e, held, e.twin);', '', '저장', '짝만 더 새 판의'],
  ['보기만 하셔도 더 새 판의 짝을 덮음', K, "if (twin.bad === 'NEWER' || (main.setAside && !twin.none)) return true;", '', '저장', '짝만 더 새 판의'],
  ['점검이 돈 뒤 베껴 둘 것을 잊음', K, '...(was?.kept.odd ? {odd: true} : {}), ...kept', '...kept', '저장', '짝만 더 새 판의'],
  ['읽지 못한 줄이 있을 때 짝을 베끼지 않고 덮음', K, "twin.bad === 'NEWER' || (main.setAside && !twin.none)", "twin.bad === 'NEWER'", '저장', '읽지 못한 줄이 있는데'],
  ['읽지 못한 짝을 없는 것으로 침', K, 'catch { return true; }', 'catch { return false; }', '저장', '짝을 잡고 있어'],
  ['되살린 짝의 옛 점검을 지금 것으로 앎', K, '{...twin.std, ran: 0}', 'twin.std', '저장', '되살린 뒤에는'],
  ['남은 짝도 깨졌는데 처음으로 봄', K, "if (main.bad || twin.bad) throw why('BROKEN');", "if (main.bad) throw why('BROKEN');", '저장', '본래 파일이 사라지고'],
  ['판 번호가 이상한 것을 더 새 판으로 봄', K, "if (!Number.isInteger(v) || v < 1 || _std?.s < 1) return {bad: 'BROKEN'};", '', '저장', '판 번호가 이상한'],
  ['원본을 먼저 쓰고 짝을 나중에 씀', K, 'if (twice && seen !== null) await write(e.twin, held, packed.body, ok);\n      landed = await write(e.main, held, packed.body, ok);', 'landed = await write(e.main, held, packed.body, () => live(held));\n      if (twice && seen !== null) await write(e.twin, held, packed.body, () => live(held));', '저장', '짝을 쓰지 못하면'],
  ['짝을 고쳐 두지 않음', K, 'if (!main.setAside) await write(e.twin, held, pack(main.data, main.std).body, () => live(held)).catch(() => {});', '', '저장', '짝이 먼저 깨지고'],
  ['짝이 다른 것을 담고 있어도 그대로 둠', K, 'core(twin) === core(main)', 'true', '저장', '옛 판의 앱이'],
  ['더 새 판이 적은 자료를 건드림', K, 'if (v > card.keeps.v || _std?.s > STD)', 'if (_std?.s > STD)', '저장', '더 새 판의'],
  ['표준이 더 새 판인 것을 모름', K, 'if (v > card.keeps.v || _std?.s > STD)', 'if (v > card.keeps.v)', '저장', '더 새 판의'],
  ['글자가 바뀐 파일을 그대로 믿음', K, "if (_std && _std.sum !== sumOf(rest, _std)) return {bad: 'BROKEN'};", '', '저장', '글자 하나만'],
  ['저장이 막혔는데 저장한 줄로 앎', K, 'cache.delete(k); // 쓰다가', 'cache.set(k, {mark: seen, kept: freeze({data, std: packed.std})}); // 쓰다가', '저장', '다른 프로그램이'],
  ['되살리신 백업을 덮어씀', K, 'if ((st && markOf(st)) !== seen) throw moved();', '', '저장', '적는 바로 그 순간에'],
  ['켜 둔 채 바뀐 파일을 모름', K, 'if (was && was.mark === seen) return was.kept;', 'if (was) return was.kept;', '저장', '화면에 알림'],
  ['바깥에서 바뀐 것을 화면에 알리지 않음', K, ' if (was) tell(held, e.card.id);', '', '저장', '화면에 알림'],
  ['되살리는 중인 백업을 깨진 것으로 봄', K, 'await pause(settleMs); main = await readOne(card, e.main, held);', '', '저장', '백업이 반쯤'],
  ['오래전에 깨진 파일도 기다림', K, 'if (!st || Math.abs(Date.now() - Number(st.mtimeMs)) > FRESH_MS) break;', '', '저장', '방금 바뀐 것이 아닌'],
  ['읽지 못한 줄을 베껴 두지 않고 덮음', K, 'if (was?.kept.setAside) await aside(e, held, e.main);', '', '저장', '파일 속 한 줄만'],
  ['읽지 못한 카드를 다시 읽으라고 알리지 않음', S, 'unread.delete(keyOf(held, id)); changed(id); }', 'unread.delete(keyOf(held, id)); }', '저장', '적기만 하는 카드를 읽지'],
  ['잠긴 파일을 솔리오 탓으로 말함', K, 'throw peel(error); }', 'throw error; }', '저장', '잡고 있어 읽지 못함'],
  ['깨진 파일을 베껴 두지 않음', K, '    if (main.bad) await aside(e, held, e.main);\n', '', '저장', '본래 파일이 깨짐'],
  ['볼 때마다 디스크에 씀', S, 'if (same) return keep.hush(', 'if (false) return keep.hush(', '저장', '디스크에 쓰지 않음'],
  ['본 때를 디스크에 오래 적지 않음', S, "at: part ? cur.std.at : began, acts: keepActs", 'acts: keepActs', '저장', '디스크에 쓰지 않음'],
  ['담을 수 있는 크기를 보지 않음', K, 'if (Buffer.byteLength(body) <= MAX) return', 'return', '장부', '담을 수 있는 만큼'],
  ['모양이 다른 옛것으로 되돌림', K, '...(v < card.keeps.v ? {past: []} : {})', '', '장부', '새 판으로 바꾼 뒤'],
  ['같은 폴더를 두 카드가 물려받게 둠', S, "(taken && [...fine.values()].some(c => c.keeps.legacy?.root === taken) ? '8 남기는 자리가 겹침' : null)", 'null', '저장', '물려받을 폴더를'],
  /* 내 사이트 */
  ['지우신 주소의 건이 화면에 남음', S, 'if (s === null) return null;', "if (s === null) return {title: '내 사이트', line: null, rows: []};", '사이트', '고장 난 주소를 지우면'],
  ['멈춘 답에 다시 할 때를 싣지 않음', S, ' Object.assign(out, {why: sayOf(stop), next: stop.until});', '', '사이트', '인터넷이 끊김'],
  ['답이 한 번 늦은 것을 멈춘 것으로 침', V, "again('SLOW') >= 2", 'true', '사이트', '답이 늦으면'],
  ['답이 없다고 말한 것을 도로 못 본 것으로 함', V, "last?.reason === 'NO_ANSWER' || ", '', '사이트', '답이 늦으면'],
  ['막아 둔 곳을 고장이라 함', V, '(v.turned ? 1 : null)', '2', '사이트', '처음부터 막아 둔'],
  ['한 번 막은 것으로 부름', V, "last.turned || again('REFUSED')", 'true', '사이트', '이어서 두 번 막으면'],
  ['막는 것으로 바뀐 것을 말하지 않음', V, '{...v, turned: true}', 'v', '사이트', '막는 것으로 바뀌어도'],
  ['열어 본 적 없는 곳이 갑자기 막는다고 함', V, "...(opened ? {opened} : {})", 'opened: true', '사이트', '처음부터 막아 둔 곳이 고장'],
  ['상태와 까닭이 어긋난 답을 믿음', V, 'REASONS[v.status].includes(v.reason)', 'true', '사이트', '점검 부품이 어긋난'],
  ['지난 날짜를 오늘 끝난다고 함', V, 'if (n < 0) return tell(', 'if (false) return tell(', '사이트', '쉬게 하신 사이 인증서'],
  ['보안 연결의 쿠키를 다른 곳에도 보냄', L, ".filter(([, c]) => !c.safe || url.protocol === 'https:')", '', '점검 부품', '보안 연결에서만'],
  ['갈 곳 없는 옮김을 잘 열린 것으로 봄', L, '!(res.http >= 200 && res.http < 300)', '(res.http >= 400 || res.http < 200)', '점검 부품', '어디로 가라는지'],
  ['앞 자리의 인증서 날짜를 막힌 곳의 것으로 말함', L, 'seen = null; first = null;', 'seen = null;', '점검 부품', '옮겨 간 곳에서'],
  ['사흘 앞에서 다시 말하지 않음', L, "left < (lim.lastDays + 1) * DAY ? 'SSL_ENDING' : 'SSL_EXPIRING'", "'SSL_EXPIRING'", '사이트', '보안 인증서가'],
  ['잠깐의 고장도 고장이라 함', L, 'await pause(lim.againMs, null, { signal }).catch(() => {});\n    return look(address, signal);', 'return v;', '사이트', '잠깐의 고장'],
  ['옮겨 간 주소를 검사하지 않음', L, 'url = checkUrl(new URL(res.to, url).href, { forStorage: false });', 'url = new URL(res.to, url);', '사이트', '공개 주소가 아닌 곳으로'],
  ['한글 주소를 xn으로 보임', L, 'domainToUnicode(url.hostname) || url.hostname', 'url.hostname', '사이트', '한글 도메인은'],
  ['열쇠가 든 주소로 접속함', V, 'if (secret(it)) return {key: it.id, value', 'if (false) return {key: it.id, value', '사이트', '비밀값 든 주소'],
  ['열쇠가 든 옛 주소를 되돌리기에 남김', V, 'forget(); // 비밀값이', '; // 비밀값이', '사이트', '비밀값 든 주소'],
  ['이름에 든 열쇠를 화면에 보임', V, ' || labelHasSecret(it.label) ? host(it.url) : it.label', ' ? host(it.url) : it.label', '사이트', '비밀값 든 주소'],
  ['이상한 한 줄 때문에 모두 잃음', V, 'else aside.push(raw);', 'else return null;', '사이트', '이상한 한 줄'],
  ['이미 있는 주소를 또 적음', V, 'if (d.items.some(it => it.url === url.href)) return d;', '', '사이트', '더하기를 거절'],
  ['바깥의 답에 섞인 모르는 칸을 그대로 담음', V, 'v = {status, reason, http, certUntil, ...(opened ? {opened} : {})};', 'v = await io.probe(it.url, signal);', '카드마다', '열쇠와 메일과 자리가'],
  ['목록으로 감싼 시각을 받음', B, "typeof r.time === 'string' && ", '', '카드마다', '잘못 적으신 것은'],
  /* 앱에 꽂는 자리 */
  ['바뀐 계정에 앞 회원의 뒤를 이음', H, 'wiped() { drop(); std.wiped(); }', 'wiped() { std.wiped(); }', '앱', '적으신 뒤 잠깐 사이에'],
  ['글로 옮길 수 없는 것을 받다가 던짐', M, 'try { input = JSON.stringify(i.input ?? null); } catch { return null; }', 'input = JSON.stringify(i.input ?? null);', '앱', '꼴이 틀린 부름은'],
  /* 까닭과 기록 */
  ['기록에 아무 글이나 적음', T, "SHAPE[k].test(v) && !hasSecret(v) ? v : null", 'v ? v : null', '기록', '손님의 것과'],
  ['버릴 이름이 다르면 다른 줄로 셈', T, 'const l = clean(line);', 'const l = line;', '기록', '버릴 이름이'],
  ['같은 줄을 날 때마다 적음', T, '{ was.more++; was.at = l.at; return; }', '{ }', '기록', '하루에 한 번만'],
  ['잘된 준비도 모두 적음', T, 'if (back && !down.get(l.id)) return;', '', '기록', '잘된 준비는'],
  ['몇 건만의 일을 멈춤으로 침', T, 'if (whole && (back || !l.ok))', 'if (back || !l.ok)', '기록', '몇 건만의'],
  ['묵은 기록을 지우지 않음', T, 'files.slice(0, -keepMonths)', '[]', '기록', '석 달 치만'],
  ['카드에 없던 까닭을 알리지 않음', S, '...(w?.key && !EVERY.includes(w.key) && !card.stops.includes(w.key) ? {odd: true} : {}),', '', '기록', '적어 두지 않은'],
  ['잠긴 파일을 서버가 늦은 것으로 말함', W, '  LOCKED: /^(?:EPERM', '  SLOW: null, LOCKED: /^(?:EPERM', '지킴', '파일이 잠긴 것과'],
  ['터진 자리를 적지 않음', W, "at: /^(?:BAD_|NO_)/.test(raw) ? null : mainFrame(e)", 'at: null', '기록', '적어 두지 않은'],
];

/* 묶음이 여기 있는 이름이면 상황이 아니라 그 시험 파일에서 이름이 맞는 시험을 돌린다. 「카드마다」는 모든 카드의 공통 시험이고, 카드 한 장만 본다 */
const TESTS = {카드마다: 'solio-cards.test.cjs', '점검 부품': 'site-check.test.cjs', 앱: 'solio-standard-host.test.cjs'};
const run = (group, name, change) => new Promise(done => {
  const all = Object.hasOwn(TESTS, group), what = all ? ['--test-name-pattern=' + name, path.resolve(__dirname, '..', TESTS[group])] : [path.join(__dirname, '돌리기.cjs'), group, name.replace(/^저장:/, '=')];
  const p = spawn(process.execPath, ['--no-warnings', '-r', path.join(__dirname, '고리.cjs'), ...what], {env: {...process.env, SOLIO_BREAK: JSON.stringify(change), ...(all ? {SOLIO_CARD: change.file === B ? 'bot-hours' : 'site-watch'} : {})}, windowsHide: true}); let out = '', late = false;
  p.stdout.on('data', d => { out += d; }); p.stderr.on('data', d => { out += d; }); const t = setTimeout(() => { late = true; p.kill(); }, 30000);
  p.on('close', code => { clearTimeout(t); done({code, late, out, first: out.split('\n').find(l => (all ? /^\s*(?:✖|not ok)/ : /^실패/).test(l)) ?? null}); });
});
async function breakAll(part = '') {
  const list = BREAKS.filter(b => b[0].includes(part)), out = new Array(list.length); let next = 0;
  await Promise.all(Array.from({length: 7}, async () => {
    while (next < list.length) {
      const i = next++, t1 = Date.now(), [name, file, from, to, group, guard] = list[i], r = await run(group, guard, {file, from, to});
      // 망가뜨린 글이 아예 읽히지 않는 것은 시험이 잡은 것이 아니다
      const bad = r.code === 3 ? '망가뜨릴 자리를 찾지 못함: ' + r.out.trim().split('\n').at(-1) : /SyntaxError|ReferenceError/.test(r.out) ? '망가뜨린 글이 돌지 않음: ' + (/\w+Error: [^\n]*/.exec(r.out)?.[0] ?? '') : r.late ? '30초를 넘김' : r.code === 0 ? `「${guard}」 상황이 그대로 통과함` : !r.first ? '까닭을 읽지 못함: ' + r.out.slice(0, 200) : /그런 상황이 없음/.test(r.first) ? r.first : null;
      out[i] = {name, ok: !bad, say: bad ?? r.first.slice(0, 140), ms: Date.now() - t1};
    }
  }));
  return out;
}
module.exports = {breakAll, BREAKS};

if (require.main === module) {
  let finished = false; process.on('exit', () => { if (!finished) { console.log('실패 시험이 끝나지 않은 채 꺼짐'); process.exitCode = 1; } });
  (async () => {
    const t0 = Date.now(), out = await breakAll(process.argv[2]), missed = out.filter(o => !o.ok);
    if (process.argv[2]) out.forEach(o => console.log(`${o.ok ? '잡음' : '놓침'} ${o.name}: ${o.say}`)); else missed.forEach(o => console.log(`놓침 ${o.name}: ${o.say}`));
    console.log('오래 걸린 것 ' + out.toSorted((a, b) => b.ms - a.ms).slice(0, 6).map(o => `${o.name} ${(o.ms / 1000).toFixed(1)}초`).join(', '));
    console.log(`${out.length}가지 가운데 놓친 것 ${missed.length}, ${((Date.now() - t0) / 1000).toFixed(1)}초`); finished = true; process.exit(missed.length || !out.length ? 1 : 0);
  })();
}
