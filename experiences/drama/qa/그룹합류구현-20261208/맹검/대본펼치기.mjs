// 이야기 맹검 재료: 2화~8화 대본을 한 학생 칸으로 펼쳐 사람이 읽는 글로 만든다(대본은 읽기만 한다).
//   node 대본펼치기.mjs <작업본> --문 idol|actor --팀 opalin|swell --부름 언니|형|선배 --이름 투야
//        [--선배 태오|유나] [--나라 있는나라|없는나라] [--고향 울란바토르] [--뜻] 2 3 4 5
// 모르는 줄 꼴은 [줄 꼴: 칸들]로 남겨 빠뜨린 것이 보이게 한다.
import { pathToFileURL } from 'node:url';
import path from 'node:path';

const argv = process.argv.slice(2);
const root = argv.shift();
const opt = { 문: 'idol', 팀: 'opalin', 부름: '언니', 이름: '투야', 선배: '태오', 나라: '없는나라', 고향: '울란바토르', 뜻: false };
const eps = [];
for (let i = 0; i < argv.length; i++) {
  const a = argv[i];
  if (a === '--뜻') opt.뜻 = true;
  else if (a.startsWith('--')) opt[a.slice(2)] = argv[++i];
  else eps.push(a);
}
const doorKey = opt.문 === 'idol' ? '아이돌' : '배우';
const imp = rel => import(pathToFileURL(path.join(root, rel)).href);
const 인물 = await imp('experiences/drama/s1/인물표.mjs');
const 자리키 = new Set(['리더', '비주얼', '막내', '상대역', '다른팀리더']);
const 이름표 = { 정실장: '정 실장', 학생: '나', 교수: '문 교수' };

const fill = (text, lang = 'ko') => {
  if (typeof text !== 'string') return text;
  let t = 인물.자리채우기(text, opt.팀, lang);
  t = t.replaceAll(lang === 'ko' ? '{이름}' : '{name}', opt.이름);
  t = t.replaceAll(lang === 'ko' ? '{고향}' : '{hometown}', opt.고향);
  return t;
};
const who = 누가 => {
  if (!누가) return '';
  if (자리키.has(누가)) return 인물.자리사람(opt.팀, 누가).이름;
  if (누가 === '선배') return opt.선배 === '유나' ? '유나 선배' : '태오 선배';
  return 이름표[누가] || 누가;
};
// 꿈판 · 선배판 · 나라갈래를 이 학생 칸으로 덮는다
const resolve = row => {
  let r = { ...row };
  if (r.꿈판?.[doorKey]) r = { ...r, ...r.꿈판[doorKey] };
  if (opt.선배 === '유나' && r.선배판?.유나) r = { ...r, ...r.선배판.유나 };
  if (r.나라갈래?.[opt.나라]) r = { ...r, ...r.나라갈래[opt.나라] };
  return r;
};
const callOf = r => {
  const table = r?.명세?.부르는말;
  if (!table) return null;
  const cell = table?.[doorKey]?.[opt.팀]?.[opt.부름];
  if (!cell) return `[칸 없음 ${doorKey}/${opt.팀}/${opt.부름}]`;
  return cell.calls?.[0] ?? '';
};
const expandCall = (text, r) => {
  if (typeof text !== 'string' || !text.includes('{호칭}')) return text;
  const c = callOf(r);
  if (c === null) return text.replace('{호칭}', '[호칭 자리지만 표 없음]');
  return c ? text.replace('{호칭}', c) : text.replace(/^\{호칭\},\s*/, '');
};
const gloss = r => (opt.뜻 && r.뜻 ? ` _(${fill(r.뜻, 'en')})_` : '');
const 조각글 = {
  지원서: '[화면: 오디션 지원서. 이름과 사진, 내 꿈, 팀 선배들을 부를 말(언니, 누나, 형, 오빠, 선배 가운데 하나)을 고르고, 들어가고 싶은 팀을 고른다. 두 팀 카드에 멤버 넷의 얼굴과 들어갈 방, 기념 영상 틀 미리보기가 있다]',
  멤버색: '[화면: 멤버 색 고르기. 내 응원봉과 이름표에 쓸 색을 코랄, 레몬, 라임 가운데 하나 고른다]',
  '8화뒤': '[화면: 8화 뒤]',
};

function line(raw) {
  const r = resolve(raw);
  if (r.조각) return `> ${조각글[r.조각] || `[화면: ${r.조각}]`}`;
  if (r.다리) return null; // ①과 지금 꿈이 같은 학생으로 본다(다리 줄 없음)
  const 지문 = r.지문 ? ` _(${fill(r.지문)})_` : '';
  if (r.글) {
    const by = r.쓴사람 ? `${who(r.쓴사람)}: ` : '';
    const head = r.제목 ? `「${fill(r.제목)}」 ` : '';
    const body = fill(expandCall(r.말 || '', r)).replaceAll('\n', ' / ');
    const kind = { 방: '단톡방', 방알림: '방 알림', 공지: '방 공지', 카드: '글자 카드' }[r.글] || r.글;
    const room = typeof r.방 === 'string' ? ` · ${fill(r.방)}` : '';
    return `> 〔${kind}${room}〕 ${by}${head}${body}${gloss(r)}${지문}`;
  }
  if (r.누가 === '학생') {
    const free = r.판정 === '새 상황' ? ' _(대본 없이 내 말로 답하는 자리. 이 줄은 모범 답)_' : '';
    return `**나:** ${fill(expandCall(r.말, r))}${gloss(r)}${지문}${free}`;
  }
  if (r.누가) return `**${who(r.누가)}:** ${fill(r.말 || '')}${gloss(r)}${지문}`;
  if (r.지문) return `_${fill(r.지문)}_`;
  return `[줄 꼴: ${Object.keys(r).join(',')}]`;
}

const out = [];
for (const n of eps) {
  const ep = (await imp(`experiences/drama/s1/ep0${n}.mjs`)).default;
  out.push(`\n# ${n}화. ${fill(resolve(ep).제목 || '')}\n`);
  for (const day of ep.촬영일) {
    const d = resolve(day);
    let rows = d.줄 || [];
    let head = `\n## ${fill(d.이름 || '')}`;
    if (d.꿈) {
      const 판 = d.꿈.판[doorKey] || d.꿈.판.공통 || null;
      if (!판) { out.push(`${head}\n[이 꿈 장면에 ${doorKey} 판도 공통 판도 없음]`); continue; }
      const p = resolve(판);
      head += ` (승급 오디션 무대${p.장소 ? `, ${fill(p.장소)}` : ''})`;
      rows = p.줄 || [];
      out.push(head);
      if (p.상황) out.push(`_${fill(p.상황)}_`);
    } else {
      if (!rows.length) continue;
      if (d.장소) head += ` (${fill(d.장소)})`;
      out.push(head);
    }
    if (d.방장면) {
      const nm = d.방장면.방이름?.[doorKey];
      out.push(`_(단톡방${nm ? ` 「${fill(nm)}」` : ''}, 인원 ${(d.방장면.인원 || []).join('→')})_`);
    }
    if (d.조각) out.push(`> [화면: ${d.조각} 장면. 아래 줄이 그 화면에 나온다]`);
    for (const r of rows) {
      const s = line(r);
      if (s) out.push(s);
    }
  }
}
console.log(out.join('\n'));
