// 표.mjs를 사람이 읽는 글로 뽑는다: node 글로.mjs → 표_전체.md. 글은 손으로 고치지 않고 표를 고친 뒤 다시 뽑는다.
import { writeFileSync } from 'node:fs';
import { audit } from './엔진.mjs';
import { ACTS, COMMIT, FLOOR, GROUPS, KINDS, apps, axes, bridges, calls, dialects, needs, tables, values } from './표.mjs';
import { WAYS, stores } from './기록.mjs';

const a = audit(tables), name = Object.fromEntries(apps.map((x) => [x.id, x.name])), axis = Object.fromEntries(axes.map((x) => [x.id, x]));
const row = (...c) => `| ${c.map((x) => String(x).replaceAll('|', '/')).join(' | ')} |`, head = (...c) => [row(...c), row(...c.map(() => '---'))];
const HOW = { latest: '가장 뚜렷한 하나', share: '어느 쪽인가', pace: '그 앱의 보통과 견준 빠르기', middle: '가운데 값', liked: '자주 고른 차례', words: '말 번호마다 마지막', never: '빼는 목록' };
const CROSS = { free: '고른 순간 어디서나', open: '함께 쓰기를 켜신 뒤', stay: '건너가지 않음' };
const RISK = { soft: '말없이', seen: '보이게, 되돌림', skip: '말씀하신 것만', ask: '골라만 둠' };
// 코드 값은 사람 말로 바꿔 적는다
const PLAIN = { full: '보통', standard: '보통', choose: '고르기', basic: '한가한 시간', L1: '첫 단계', kr: '한국' };
const UNIT = { '길이': (v) => `${v}분`, '하루 분량': (v) => `${v}덩이`, '오늘 연습 길이': (v) => `${v}분`, '알림 시각': (v) => `저녁 ${v - 12}시` };
const show = (v, slot) => (Array.isArray(v) ? (v.length ? v.join(', ') : '없음') : v === true ? '켬' : v === false ? '끔' : v === null ? '없음' : typeof v === 'number' ? (UNIT[slot]?.(v) ?? '보통') : PLAIN[v] ?? v);
const from = (x) => [...new Set(x.from.flatMap((r) => (r.app ? [r.app].flat() : ['모든 앱'])))].map((id) => name[id] ?? id);
const said = (x) => (x.how === 'never' ? '말씀' : x.from.every((r) => r.of === 'pick') ? '말씀' : x.from.some((r) => r.of === 'pick') ? '말씀과 행동' : '행동');
const josa = (w) => { const c = w.at(-1); return (/\d/.test(c) ? '013678'.includes(c) : (c.charCodeAt(0) - 0xac00) % 28 > 0) ? '이' : '가'; }; // 끝소리에 받침이 있으면 「이」. 숫자는 읽는 소리로 가른다
const state = (n) => (n.now ? (n.shut ? '지금 됨(화면은 2월까지 닫힘)' : '지금 됨') : n.door ? '문만 있음' : n.at === '새 자리' ? '새 자리' : '이을 자리');

const out = [
  '# 회원 이해 표 전체', '',
  '이 글은 [표.mjs](표.mjs)에서 `node 글로.mjs`로 뽑았다. 손으로 고치지 않는다. 설계의 까닭은 [설계서](../../설계_회원이해_20261225.md)에 있다.', '',
  `앱 ${apps.length}개(새 게임이 대신할 옛 게임 ${apps.filter((x) => x.into).length}개 포함), 아는 것 ${axes.length}가지, 필요한 칸 ${needs.length}개. 다른 앱에서 온 값으로 달라지는 자리는 지금 ${a.today}곳(손님이 열어 볼 수 있는 화면은 ${a.shown}곳)이고, 설계대로면 옛 게임을 빼고 ${a.seats}곳이다. 코드 자리는 커밋 \`${COMMIT}\`에서 확인했고 앞의 \`experiences/\`는 줄였다.`, '',
  '## 1. 앱이 적을 일', '', ...head('적는 이름', '뜻'), ...Object.entries(ACTS).map(([k, v]) => row(`\`${k}\``, v)), '',
  '## 2. 아는 것', '',
  '반으로 옅어지는 날수가 비어 있으면 본인이 고른 값이라 스스로 옅어지지 않는다. 「받는 자리」는 지금과 설계 뒤다.', '',
  ...head('갈래', '아는 것', '어떻게 아나', '셈', '반으로 옅어지는 날', '건너감', '적는 앱', '받는 자리'),
  ...axes.map((x) => row(GROUPS[x.group], x.name, said(x), HOW[x.how], x.half || '', CROSS[x.cross] + (x.local ? ', 이 기기에만' : ''), from(x).length > 9 ? `${from(x).slice(0, 7).join(', ')} 밖에 ${from(x).length - 7}` : from(x).join(', '), x.cross === 'stay' ? '' : `${a.reachToday[x.id]} → ${a.reach[x.id]}`)), '',
  '## 3. 앱마다 받아 쓰는 칸', '',
  `넣는 법은 넷이다. 말없이(문턱 ${FLOOR.soft}), 보이게 바꾸고 한 번에 되돌림(${FLOOR.seen}), 묻지 않고 건너뜀(말씀하신 것만), 골라만 둠(누르셔야 바뀐다).`, '',
];
for (const [k, label] of Object.entries(KINDS)) {
  const list = apps.filter((x) => x.kind === k && needs.some((n) => n.app === x.id)); if (!list.length) continue;
  out.push(`### ${label}`, '');
  for (const x of list) {
    out.push(`**${x.name}** (${x.open}${x.into ? `, 새 ${name[x.into]}${josa(name[x.into])} 대신한다` : ''})`, '', ...head('칸', '무엇으로', '없으면', '있으면', '넣는 법', '하는 말', '자리', '상태'));
    for (const n of needs.filter((y) => y.app === x.id)) {
      let line = ''; try { line = n.line ? n.line({ value: { grade: 4, exam: '', again: '하던 코스' }[n.axis] ?? show(n.plain, n.slot) }) : n.quiet ? `말하지 않는다(${n.quiet})` : ''; } catch { line = ''; }
      out.push(row(n.slot, axis[n.axis].name, show(n.plain, n.slot), n.to, RISK[n.risk], line, n.at === '새 자리' ? '' : `\`${n.at}\``, state(n) + (n.note ? `. ${n.note}` : '')));
    }
    out.push('');
  }
}
out.push('## 4. 앱마다 적을 일', '', '새로 적을 것은 이만큼이다. 옛 게임은 새로 적지 않는다. 「고르신 것」은 설정이나 취향이나 일정을 고르실 때 그 값을 함께 적는다는 뜻이다.', '', ...head('앱', '고르신 것', '하신 일'));
for (const x of apps.filter((y) => !y.into)) {
  const mine = axes.filter((ax) => ax.cross !== 'stay').flatMap((ax) => ax.from.filter((r) => !r.app || [r.app].flat().includes(x.id)).map((r) => ({ ax, r })));
  if (!mine.length) continue;
  const picks = [...new Set(mine.filter(({ r }) => r.of === 'pick').map(({ ax }) => ax.name))], acts = [...new Set(mine.filter(({ r }) => r.of !== 'pick').map(({ r }) => r.act))];
  out.push(row(x.name, picks.join(', '), acts.map((k) => `\`${k}\``).join(' ')));
}
out.push('');
out.push('## 5. 이미 쌓인 기록이 갈 곳', '', `지금 기록이 쌓이는 자리는 ${stores.length}곳이다. ${Object.entries(WAYS).map(([k, v]) => `${v} ${stores.filter((s) => s.way === k).length}`).join(', ')}. 첫날 읽는 것은 상자가 처음 생길 때 한 번만 읽고, 옛 칸은 지우지 않는다. 옛 칸에는 언제 고르셨는지가 없어서, 칸끼리 같은 말을 할 때만 채운다.`, '');
for (const where of ['기기', '계정']) {
  out.push(`### ${where === '기기' ? '브라우저에 남아 있는 것' : 'SYNK ID 계정에 있는 것'}`, '', ...head(...(where === '기기' ? ['저장 칸', '앱', '들어 있는 것', '어떻게', '이어지는 곳', '자리'] : ['무엇', '앱', '들어 있는 것', '어떻게', '이어지는 곳'])));
  for (const s of stores.filter((y) => y.where === where)) out.push(row(where === '기기' ? `\`${s.key}\`` : s.key, name[s.app], s.holds, WAYS[s.way], s.to.map((k) => axis[k].name).join(', '), ...(where === '기기' ? [`\`${s.at.replace('../', '')}\``] : [])));
  out.push('');
}
const kept = new Set(stores.flatMap((s) => s.to)), fresh = axes.filter((x) => x.cross !== 'stay' && !kept.has(x.id));
out.push('### 지금은 어디에도 남지 않는 것', '', `아래 ${fresh.length}가지는 화면이 이미 아는데 적지 않고 버린다. 앱이 한 줄씩 적기 시작하는 날부터 쌓인다.`, '', ...head('아는 것', '적을 일', '적을 앱'));
for (const x of fresh) out.push(row(x.name, [...new Set(x.from.map((r) => (r.of === 'pick' ? '고르신 것' : ACTS[r.act].replace(/\(.*/, ''))))].join(', '), from(x).filter((id) => !apps.find((y) => y.name === id)?.into).join(', ')));
out.push('', '## 6. 값 한 벌', '', '같은 뜻을 앱마다 다른 값으로 적고 있어서, 건너가는 값은 한 벌로 맞추고 앱마다 번역표를 하나만 둔다([값.mjs](값.mjs)). 빈칸은 그 앱에 짝이 없는 값이라 적히지도 들어가지도 않는다. 괄호는 들어올 때만 같은 뜻으로 읽는 값이다.', '');
for (const [id, by] of Object.entries(dialects)) {
  const who = Object.keys(by), mine = values[id] ? Object.entries(values[id]) : [...new Set(who.flatMap((w) => by[w].map((p) => p[0])))].map((v) => [v, `${v}급`]);
  out.push(`**${axis[id].name}**`, '', ...head('뜻', '모두의 값', ...who.map((w) => { const [a1, s] = w.split('.'); return s ? `${name[a1]}의 ${s}` : name[a1]; })));
  for (const [v, plain] of mine) {
    const cells = who.map((w) => { const to = by[w].find((p) => p[0] === v && p[2] !== '<')?.[1], more = by[w].filter((p) => p[0] === v && p[2] === '<').map((p) => p[1]); return [to && `\`${to}\``, more.length && `(${more.map((x) => `\`${x}\``).join(' ')})`].filter(Boolean).join(' '); });
    if (cells.some(Boolean)) out.push(row(plain, `\`${v}\``, ...cells));
  }
  out.push('');
}
out.push('## 7. 다음에 열 하나', '', '까닭이 있을 때만 하나를 권한다. 「다른 것」을 누르시면 그 앱은 이레 동안 권하지 않는다.', '', ...head('권하는 앱', '언제', '무엇으로', '무게'), ...calls.map((c) => row(name[c.app], c.why, axis[c.axis].name, c.weight)), '');
out.push('## 8. 다리의 첫 믿음', '', '앱에서 앱으로 옮겨도 맞을 것이라는 처음 믿음이다. 사람이 정한 추정이고, 되돌리심과 그대로 쓰심이 고친다. 표에 없는 축은 반반에서 시작한다.', '', ...head('아는 것', '어디서 어디로', '첫 믿음'),
  ...Object.entries(bridges).map(([k, b]) => { const [ax, f, t] = k.split('|'); return row(axis[ax].name, f === '*' ? '어디서든' : `${KINDS[f]}에서 ${KINDS[t]}로`, `${Math.round((b.good / (b.good + b.bad)) * 100)}%`); }), '');

writeFileSync(new URL('표_전체.md', import.meta.url), `${out.join('\n').trimEnd()}\n`);
console.log('표_전체.md', out.length, '줄', a.today, a.shown, a.seats);
