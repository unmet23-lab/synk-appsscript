// 드라마 말하기 시즌 1 「새솔대 첫 학기」 2~8화 대본 시험(2026-12-04, Claude). 실행: node --test tests/drama-s1-ep02-08.test.mjs
// ① 일곱 편의 꼴이 1화(experiences/drama/s1/ep01.mjs)와 맞는지
// ② 능력 · 문법 · 어휘가 말하기 지도(strata/maps/ko-speaking.json)에 있는지
// ③ 실제 판정기(tools/lib/드라마판정.mjs)로 모범 대사 · 허용 변형 · 학생이 할 법한 말을 돌려 오판이 없는지
// ④ 이야기 지도(docs/시즌1_이야기지도_20261104.md)의 규칙 가운데 기계로 셀 수 있는 것
// ⑤ 꿈 무대 소장 물건 원고(experiences/drama/s1/dream-stage-items.mjs)와 6화 「촬영하는 날」이 회차 대본, 기획안(docs/꿈무대_기획안_20261117.md)과 맞는지
// ⑥ 1화 대사 은행 빌더(dramaLines)가 2~8화를 고치지 않고 그대로 읽고, 판정 줄을 하나도 빠뜨리지 않는지
// 판정 기대값: 확실 = 통과하고 확신 / 보류 = 통과지만 확신 없음(실력으로 세지 않음) / 끝맺음 = 높임이 어긋나 끝맺음 노트 /
// 빠짐 = 핵심 말이 없거나 반대말이라 노트(「빠짐:낱말」은 노트가 짚는 말까지) / 짧음 = 길이 노트.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const load = rel => import(pathToFileURL(path.join(root, rel)).href);
const judge = await load('tools/lib/드라마판정.mjs');
const ep01 = (await load('experiences/drama/s1/ep01.mjs')).default;
const map = JSON.parse(readFileSync(path.join(root, 'strata/maps/ko-speaking.json'), 'utf8'));

const EPS = ['ep02', 'ep03', 'ep04', 'ep05', 'ep06', 'ep07', 'ep08'];
const mods = {};
for (const ep of EPS) {
  const rel = `experiences/drama/s1/${ep}.mjs`;
  if (existsSync(path.join(root, rel))) mods[ep] = await load(rel);
}
const present = EPS.filter(ep => mods[ep]);
const ITEMS_REL = 'experiences/drama/s1/dream-stage-items.mjs';
const items = existsSync(path.join(root, ITEMS_REL)) ? await load(ITEMS_REL) : null;

const SKILLS = new Set(map.nodes.filter(n => n.kind === 'skill' && n.id.startsWith('ko.speaking.')).map(n => n.id));
const mapNodes = new Map(map.nodes.map(node => [node.id, node]));
const labelsOf = kind => new Set(map.nodes.filter(node => node.kind === kind).map(node => node.label_ko));
const grammarLabels = labelsOf('grammar_point'), wordLabels = labelsOf('word');
const DECLARED = present.flatMap(ep => [...(mods[ep].지도추가?.grammar || []).map(r => ({ ep, kind: 'grammar', id: r[0], label: r[1], row: r })),
  ...(mods[ep].지도추가?.words || []).map(r => ({ ep, kind: 'word', id: r[0], label: r[1], row: r }))]);

// 3.5는 6화 「촬영하는 날」(3급 승급 오디션)이고 지도의 일곱에 들지 않는다.
// 지도 3-4 · 3-2: 꿈 장면 일곱의 능력과 새 상황 난도, 회마다 처음 보는 대사 난도, 같은 능력 · 난도로 심어 둘 풀.
const DREAM = { 1: ['ko.speaking.greet', 2], 2: ['ko.speaking.promise', 2], 3: ['ko.speaking.explain', 2], 3.5: ['ko.speaking.explain', 2], 4: ['ko.speaking.greet', 3], 5: ['ko.speaking.status', 3], 6: ['ko.speaking.explain', 3], 7: ['ko.speaking.thank', 3] };
const DREAM_EP = { 1: 'ep02', 2: 'ep04', 3: 'ep05', 3.5: 'ep06', 4: 'ep07', 5: 'ep07', 6: 'ep08', 7: 'ep08' };
// WORLD 그룹 합류 설계 3-4(12-07): ①과 ⑦만 아이돌 · 배우 두 판이고, ②~⑥과 촬영하는 날은 두 문이 같은 한 판(공통)이다.
const DREAM_PANS = { 1: ['배우', '아이돌'], 7: ['배우', '아이돌'] };
const pansOf = no => DREAM_PANS[no] || ['공통'];
const UNSEEN_LEVEL = { ep02: 2, ep03: 2, ep04: 2, ep05: 2, ep06: 2, ep07: 3, ep08: 3 };
const POOL = { ep02: [['ko.speaking.greet', 2]], ep04: [['ko.speaking.promise', 2]], ep05: [['ko.speaking.explain', 2]], ep06: [['ko.speaking.explain', 2]], ep07: [['ko.speaking.greet', 3], ['ko.speaking.status', 3]], ep08: [['ko.speaking.explain', 3], ['ko.speaking.thank', 3]] };
// 지도 4절 「엄마의 쪽지」: 회마다 쪽지의 틀린 곳 수(8화는 앞 둘 · 뒤 하나 · 쿠키).
const NOTE_MISTAKES = { ep02: [1], ep03: [1], ep04: [1], ep05: [0], ep06: [0], ep07: [0], ep08: [0, 0, 1, 0] };
// 엄마의 한국어 목소리는 시즌에 다섯 줄뿐이다(지도 4절). 나머지는 글이나 우리말 글로만.
const MOM_VOICE = ['ep04|선생님, 밥 먹었어?', 'ep08|…밥 먹었어?', 'ep08|…아니.', 'ep08|아니요.', 'ep08|방학에 갈게요.'];

function walk(e) {
  const out = [];
  for (const day of e.촬영일 || []) {
    // 꿈 장면 날의 「줄」은 빌더가 읽게 꿈.판을 편 것이라, 여기서는 꿈.판에서 읽는다.
    if (!day.꿈) (day.줄 || []).forEach((row, i, list) => out.push({ row, day, list, i, kind: 'scene' }));
    for (const [판, v] of Object.entries(day.꿈?.판 || {})) (v.줄 || []).forEach((row, i, list) => out.push({ row, day, list, i, kind: 'dream', 판 }));
  }
  return out;
}
const isJudged = row => row.누가 === '학생' && row.판정 !== false;
// 부르는 말 표(설계 3-5)가 있는 명세는 판정기에 바로 넣지 않고 학생 칸 여덟으로 펼친다. 이름 자리는 칸의 팀에서 그 자리 사람 이름이다.
const 인물표 = await load('experiences/drama/s1/인물표.mjs');
const reviewUnit = await load('tools/lib/drama-spec-review-unit.mjs');
const cellSpecs = spec => spec.부르는말 == null ? [spec] : judge.CALL_CELLS.map(cell => ({ ...judge.expandCallCell(spec, { ...cell, name: 인물표.자리사람(cell.team, spec.상대)?.이름 }), id: judge.callCellId(spec.id, cell) }));
// 재오디션 물음(꿈 장면 안의 짧은 물음, 설계 3-4)의 학생 줄. walk는 장면 줄만 읽으니 문형 쓰임은 여기서 더한다.
const reauditionRows = e => (e.촬영일 || []).flatMap(day => Object.values(day.꿈?.판 || {}).flatMap(v => (v.재오디션물음 || []).map(q => q.줄).filter(Boolean)));
// 명세는 은행 빌더와 검수 도구가 쓰는 dramaSpecOf로 만든다. 리더에게 하는 부르는 말 줄은 대본의 자리에서 낸 때(첫 답 또는 뒤)가 있어야 표를 검사할 수 있다.
const specOf = (row, unseen, callTime = null) => reviewUnit.dramaSpecOf({ row, kind: unseen ? 'unseen' : 'scene', callTime });
function linesOf(e) {
  const out = [], times = new Map(reviewUnit.dramaReviewRows(e).map(x => [x.row.id, x.callTime ?? null]));
  for (const w of walk(e)) {
    if (!isJudged(w.row)) continue;
    out.push({ ...w, spec: specOf(w.row, false, times.get(w.row.id)) });
    (w.row.후보 || []).forEach((c, k) => {
      const id = `${w.row.id}#${k + 1}`;
      out.push({ ...w, cand: true, row: { ...c, id, 누가: '학생' }, spec: { id, line: c.말, ...c.명세 } });
    });
  }
  for (const row of e.처음보는대사 || []) out.push({ row: { ...row, 누가: '학생' }, kind: 'unseen', spec: specOf(row, true) });
  return out;
}
function addresseeOf(list, i) {
  if (list[i].듣는이) return list[i].듣는이;
  for (let k = i - 1; k >= 0; k--) if (list[k].누가 && !['학생', '나'].includes(list[k].누가)) return list[k].누가;
  return null;
}
const allText = v => typeof v === 'string' ? [v] : Array.isArray(v) ? v.flatMap(allText) : v && typeof v === 'object' ? Object.values(v).flatMap(allText) : [];
const typeOf = v => Array.isArray(v) ? 'array' : v === null ? 'null' : typeof v;
const NUMBERISH = /\d|(^|[\s,])(한|두|세|네|다섯|여섯|일곱|여덟|아홉|열|스무|서른)\s?(시|분|잔|그릇|장|명|번|개|살|곡|시간|주|달)(?![가-힣])/;

test('일곱 편이 모두 있다', () => {
  for (const ep of EPS) assert.ok(mods[ep], `experiences/drama/s1/${ep}.mjs가 없다`);
});

for (const ep of present) {
  const e = mods[ep].default, n = Number(ep.slice(2));

  test(`${ep} 꼴이 1화와 맞는다`, () => {
    // 1화의 칸과 그 아래 칸의 자료형까지 맞춘다(화면이 읽는 카드.제목 같은 하위 칸이 빠지면 잡는다).
    for (const [key, v1] of Object.entries(ep01)) {
      assert.ok(key in e, `1화에 있는 칸 「${key}」가 없다`);
      assert.equal(typeOf(e[key]), typeOf(v1), `칸 「${key}」의 자료형`);
      if (typeOf(v1) === 'object') {
        if (key === '인물' || key === '되묻기') {
          const want = typeOf(Object.values(v1)[0]);
          for (const [who, v] of Object.entries(e[key])) assert.equal(typeOf(v), want, `「${key}.${who}」의 자료형`);
          if (key === '인물') {
            // 1화 인물은 모두 말하는 사람이다. 이 회에서 실제로 말하는 사람만 1화 인물과 같은 칸(목소리 같은 것)을 갖춘다.
            const common = Object.keys(Object.values(v1)[0]).filter(k => Object.values(v1).every(x => k in x));
            const speakers = new Set(walk(e).filter(w => w.row.누가 && w.row.말 && !w.row.우리말).map(w => w.row.누가));
            for (const [who, v] of Object.entries(e.인물)) if (speakers.has(who)) for (const k of common) assert.ok(k in v, `「인물.${who}.${k}」가 없다`);
          }
        } else for (const [k2, v2] of Object.entries(v1)) assert.equal(typeOf(e[key][k2]), typeOf(v2), `「${key}.${k2}」가 없거나 자료형이 다르다`);
      }
      if (typeOf(v1) === 'array' && v1.length && v1.every(x => typeOf(x) === 'object')) {
        // 「검수 · 검수지문」은 줄마다의 검수 상태라 꼴로 세지 않는다(12-05: 1화 18줄이 모두 검수를 통과해 1화의 모든 줄에 생겼다).
        const common = Object.keys(v1[0]).filter(k => v1.every(x => k in x) && !['검수', '검수지문'].includes(k));
        e[key].forEach((x, i) => { for (const k of common) assert.ok(k in x, `「${key}[${i}].${k}」가 없다`); });
      }
    }
    assert.equal(e.id, `s1e0${n}`);
    for (const key of ['지난회', '목표']) assert.ok(typeof e[key] === 'string' && e[key].length > 10, `${key} 한 줄`);
    if (e.부분) for (const [k, v] of Object.entries(e.부분)) if (k !== '앞') for (const key of ['지난회', '목표']) assert.ok(v[key], `부분.${k}.${key}`);
    // 화면 글에는 기록 말투의 줄표를 쓰지 않는다(AGENTS.md 글쓰기 4).
    for (const t of [e.지난회, e.목표, e.카드?.제목, ...(e.카드?.줄 || []), e.예고?.한줄, ...allText(e.시즌목표 || {}), ...allText(e.부분 || {})]) if (t) assert.ok(!t.includes('—'), `화면 글에 줄표: ${t}`);
    assert.ok(e.칸.length >= 12 && e.칸.length <= 16, `칸은 12~16장(${e.칸.length})`);
    e.칸.forEach((c, k) => { assert.equal(c.n, k + 1); assert.ok(c.그림); });
    e.촬영일.forEach((d, k) => assert.equal(d.n, k + 1, '촬영일 번호'));
    assert.match(e.촬영일[0].이름, /대본 리딩/);
    assert.match(e.촬영일.at(-1).이름, /처음 보는 대사/);
    const used = new Set(e.촬영일.flatMap(d => d.칸 || []));
    for (const c of e.칸) assert.ok(used.has(c.n), `칸 ${c.n}을 쓰는 촬영일이 없다`);
    for (const k of used) assert.ok(e.칸.some(c => c.n === k), `없는 칸 ${k}`);
    assert.ok(e.처음보는대사.length >= 4 && e.처음보는대사.length <= 6, '처음 보는 대사 4~6줄');
    const ids = new Set();
    for (const { row } of walk(e)) {
      if (row.글) { for (const b of row.나라갈래 ? [row.나라갈래.있는나라, row.나라갈래.없는나라] : row.꿈판 && !row.말 ? Object.values(row.꿈판) : [row]) assert.ok(b?.말 && (b.뜻 || row.뜻), `글 줄에 말 · 뜻: ${JSON.stringify(row).slice(0, 80)}`); if (row.쓴사람) assert.ok(row.쓴사람 === '학생' || row.쓴사람 in e.인물, `쓴사람 ${row.쓴사람}`); continue; }
      if (!row.누가) { assert.ok(row.지문, `지문 줄에 지문: ${JSON.stringify(row).slice(0, 80)}`); continue; }
      assert.ok(['학생', '나'].includes(row.누가) || row.누가 in e.인물, `인물에 없는 「${row.누가}」`);
      // 다리 줄(5화 합격 전화 바로 뒤, 설계 3-8)은 방향마다 말 · 뜻을 둔다.
      if (row.다리) { for (const [k, b] of Object.entries(row.다리)) assert.ok(b?.말 && b.뜻, `다리 ${k}의 말 · 뜻: ${row.id}`); continue; }
      assert.ok(row.뜻, `뜻이 없는 줄: ${row.누가} ${row.말}`);
      if (!row.우리말) assert.ok(typeof row.말 === 'string' && row.말, `말이 없는 줄: ${row.누가}`);
      if (row.누가 === '선배') assert.ok(row.선배판?.유나, `한유나 판이 없는 선배 줄: ${row.말}`);
      if (row.누가 === '나') {
        // 판정하지 않는 내 말. 빌더가 판정 줄로 읽지 않게 「누가」가 학생이 아니다.
        assert.ok(row.지문, `연기 지문이 없는 내 말: ${row.말}`);
        assert.equal(row.판정, false, `판정하지 않는 내 말은 판정:false다: ${row.말}`);
        assert.ok(!row.명세 && !row.능력 && !row.id, `판정하지 않는 내 말에 판정 칸이 있다: ${row.말}`);
        if (row.가족) assert.ok(row.건너뛰기 && row.글로, `가족 줄 표시: ${row.말}`);
        else assert.ok(row.까닭, `판정하지 않는 내 말에 까닭: ${row.말}`);
        continue;
      }
      if (row.누가 !== '학생') continue;
      assert.ok(row.지문, `연기 지문이 없는 학생 줄: ${row.말}`);
      assert.notEqual(row.판정, false, `판정하지 않는 말은 「누가」를 나로 적는다: ${row.말}`);
      assert.match(row.id, new RegExp(`^s1e0${n}-([0-9]+(-bap)?|[ia][0-9]+(-yo)?)$`));
      assert.ok(!ids.has(row.id), `겹친 id ${row.id}`); ids.add(row.id);
      assert.ok(Array.isArray(row.문법) && row.문법.length, `문법 목록: ${row.id}`);
      assert.ok(row.명세 && Array.isArray(row.명세.keys) && row.명세.keys.length, `명세 keys: ${row.id}`);
      // 나라마다 말이 다른 판정 줄은 나라 묶음마다 한 줄씩 있다(없는나라는 id 그대로, 있는나라는 -bap).
      if (row.나라) {
        assert.equal(row.나라, row.id.endsWith('-bap') ? '있는나라' : '없는나라', `${row.id}의 나라`);
        const pair = walk(e).map(w => w.row).find(r => r.id === (row.id.endsWith('-bap') ? row.id.slice(0, -4) : `${row.id}-bap`));
        assert.ok(pair, `${row.id}의 짝이 없다`);
        for (const key of ['능력', '듣는이', '가족자리']) assert.equal(pair[key], row[key], `${row.id}와 짝의 ${key}`);
      }
    }
    for (const row of e.처음보는대사) {
      assert.match(row.id, new RegExp(`^s1e0${n}-t[0-9]+$`));
      assert.ok(!ids.has(row.id)); ids.add(row.id);
      for (const key of ['능력', '난도', '상황', '말', '뜻', '명세']) assert.ok(row[key], `${row.id} ${key}`);
    }
  });

  test(`${ep} 상대 인물마다 되묻기 셋이 있다`, () => {
    for (const w of walk(e)) {
      if (!isJudged(w.row)) continue;
      const who = addresseeOf(w.list, w.i);
      assert.ok(who, `${w.row.id}의 상대가 없다`);
      assert.equal(e.되묻기[who]?.length, 3, `${w.row.id}의 상대 「${who}」의 되묻기 셋`);
      if (who === '선배') assert.equal(e.되묻기판?.유나?.선배?.length, 3, '한유나 판 되묻기 셋');
    }
  });

  test(`${ep} 능력 · 문법 · 어휘가 말하기 지도에 있다`, () => {
    for (const { row, spec, cand } of linesOf(e)) {
      assert.deepEqual(judge.checkSpec(spec), [], `${spec.id} 명세`);
      // 판정 줄은 능력 ID가 반드시 있어야 기록된다. 후보는 고른 줄(부모 줄)의 능력을 쓴다.
      if (!cand) assert.ok(SKILLS.has(row.능력), `${spec.id} 능력 ${row.능력}`);
      for (const label of row.문법 || []) assert.ok(grammarLabels.has(label), spec.id + ' 문법 ' + label);
      for (const label of [...(row.어휘 || []), ...Object.values(row.꿈판 || {}).flatMap(v => v.어휘 || [])]) assert.ok(wordLabels.has(label), spec.id + ' 어휘 ' + label);
    }
    // 재오디션 물음의 줄도 판정 기록이 남는 줄이라 능력, 문법, 어휘가 지도에 있어야 한다.
    for (const row of reauditionRows(e)) {
      assert.deepEqual(judge.checkSpec(specOf(row)), [], `${row.id} 명세`);
      assert.ok(SKILLS.has(row.능력), `${row.id} 능력 ${row.능력}`);
      for (const label of row.문법 || []) assert.ok(grammarLabels.has(label), row.id + ' 문법 ' + label);
      for (const label of row.어휘 || []) assert.ok(wordLabels.has(label), row.id + ' 어휘 ' + label);
    }
  });

  test(`${ep} 처음 보는 대사는 이 회에 나온 능력으로, 정한 난도로 쓴다`, () => {
    const skills = new Set(walk(e).filter(w => isJudged(w.row) && !w.row.테이크).map(w => w.row.능력));
    for (const row of e.처음보는대사) {
      assert.ok(skills.has(row.능력), `${row.id}의 능력 ${row.능력}이 이 회 장면에 없다`);
      assert.equal(row.난도, UNSEEN_LEVEL[ep], `${row.id} 난도`);
      assert.ok(!NUMBERISH.test(row.말), `${row.id}: 혼자 말하는 줄에 숫자를 두지 않는다(판정기가 다른 수를 보류한다)`);
    }
    for (const [skill, level] of POOL[ep] || []) assert.ok(e.처음보는대사.some(r => r.능력 === skill && r.난도 === level), `${ep} 풀에 ${skill} 난도 ${level}이 있어야 꿈 장면과 같은 칸으로 잰다`);
  });

  test(`${ep} 모범 대사는 확실히, 허용 변형은 통과한다`, () => {
    for (const spec of linesOf(e).flatMap(l => cellSpecs(l.spec))) {
      const own = judge.judgeLine(spec, { transcript: spec.line });
      assert.equal(own.verdict, 'pass', `${spec.id} 모범 대사`); assert.equal(own.sure, true, `${spec.id} 모범 대사 확신`);
      for (const v of spec.variants || []) assert.equal(judge.judgeLine(spec, { transcript: v }).verdict, 'pass', `${spec.id} 허용 변형 「${v}」`);
    }
  });
}

test('꿈 장면 일곱과 촬영하는 날이 정한 회에 한 번씩, 두 판이 같은 짐으로 짜였다', () => {
  const seen = {};
  for (const ep of present) for (const day of mods[ep].default.촬영일) {
    const d = day.꿈; if (!d) continue;
    assert.equal(DREAM_EP[d.번호], ep, `꿈 ${d.번호}는 ${DREAM_EP[d.번호]}에 있다`);
    assert.deepEqual(Object.keys(d.판).sort(), pansOf(d.번호), `꿈 ${d.번호}의 판`);
    const s = seen[d.번호] ??= Object.fromEntries(pansOf(d.번호).map(판 => [판, []]));
    for (const 판 of pansOf(d.번호)) s[판].push(...d.판[판].줄.filter(isJudged));
    if (!d.부분) { assert.equal(d.능력, DREAM[d.번호][0]); assert.equal(d.난도, DREAM[d.번호][1]); }
  }
  for (const ep of present) for (const [no, at] of Object.entries(DREAM_EP)) if (at === ep) assert.ok(seen[no], `${ep}에 꿈 장면 ${no}가 없다`);
  for (const [no, s] of Object.entries(seen)) {
    const [skill, level] = DREAM[no];
    const free = 판 => s[판].filter(r => !r.테이크), take = 판 => s[판].filter(r => r.테이크);
    const pans = Object.keys(s);
    if (pans.length === 2) {
      assert.equal(free('아이돌').length, free('배우').length, `꿈 ${no}: 두 판의 새 상황 줄 수`);
      assert.equal(take('아이돌').length, take('배우').length, `꿈 ${no}: 두 판의 테이크 줄 수`);
    }
    assert.ok(free(pans[0]).length >= 1, `꿈 ${no}: 새 상황 줄`);
    for (const 판 of pans) {
      for (const r of free(판)) {
        assert.equal(r.능력, skill, `${r.id} 능력`); assert.equal(r.난도, level, `${r.id} 새 상황 난도`);
        assert.equal(r.판정, '새 상황'); assert.equal(r.명세.free, true, `${r.id}는 대사 카드 없이 말하는 줄이라 free`);
        assert.ok(!NUMBERISH.test(r.말), `${r.id}: 새 상황 줄에 숫자를 두지 않는다`);
      }
      for (const r of take(판)) assert.equal(r.난도, 1, `${r.id} 테이크는 난도 1`);
    }
  }
});

test('대본에 적은 글이 하나도 사라지지 않는다', () => {
  // 한 줄에 같은 칸을 두 번 적으면 앞의 글이 조용히 지워진다(2차 검수 A2). 원문에 적힌 글이 읽은 대본에 모두 있는지 본다.
  const files = [...present.map(ep => [`experiences/drama/s1/${ep}.mjs`, mods[ep]]), ['experiences/drama/s1/dream-stage-items.mjs', items]];
  for (const [rel, mod] of files) {
    const src = readFileSync(path.join(root, rel), 'utf8').split('\n').filter(l => !l.trim().startsWith('//')).join('\n');
    const all = new Set(allText({ ...mod }));
    for (const m of src.matchAll(/(?:말|글|뜻|지문|그림|물음|상황|꾸밈|덧붙임):(?:'((?:[^'\\]|\\.)*)'|"((?:[^"\\]|\\.)*)")/g)) {
      const t = (m[1] ?? m[2]).replace(/\\(.)/g, '$1');
      assert.ok(all.has(t), `${rel}에서 사라진 글: ${t.slice(0, 60)}`);
    }
  }
});

test('고르는 순간에 하는 내 말은 판정하지 않는다', () => {
  for (const ep of present) for (const c of mods[ep].default.고르기?.갈래 || []) {
    if (!c.줄) continue;
    assert.equal(c.줄.누가, '나', `${ep} ${c.고름}`);
    assert.equal(c.줄.판정, false, `${ep} ${c.고름}`);
    assert.ok(c.줄.까닭 && c.줄.말 && c.줄.뜻 && !c.줄.명세 && !c.줄.id, `${ep} ${c.고름}`);
  }
});

test('촬영하는 날: 어느 말투를 골라도 끝까지 이어지고, 갈리는 말은 고른 말과 짝이 맞는다', () => {
  for (const ep of present) for (const day of mods[ep].default.촬영일) for (const [판, v] of Object.entries(day.꿈?.판 || {})) {
    const rows = v.줄, at = rows.findIndex(r => r.말투고르기);
    const tones = new Set(rows.map(r => r.말투).filter(Boolean));
    if (at < 0) { assert.equal(tones.size, 0, `${ep} ${판}: 말투를 고르지 않는 장면에 말투 줄이 있다`); continue; }
    const name = `${ep} ${판}`;
    assert.deepEqual(rows[at].말투고르기.map(c => c.말투), ['반말', '존댓말'], name);
    assert.deepEqual([...tones].sort(), ['반말', '존댓말'], name);
    for (const tone of tones) assert.ok(v.말투어긋남?.[tone]?.말 && v.말투어긋남[tone].뜻 && v.말투어긋남[tone].누가 in mods[ep].default.인물, `${name} ${tone} 말투어긋남`);
    rows.slice(0, at).forEach(r => assert.ok(!r.말투, `${name}: 고르기 전에 말투 줄 ${r.말}`));
    // 두 길은 같은 차례로 같은 사람이 말한다.
    const path = tone => rows.filter(r => r.말투 === tone);
    assert.deepEqual(path('반말').map(r => r.누가), path('존댓말').map(r => r.누가), `${name}: 두 길의 차례`);
    path('반말').forEach((r, k) => {
      const yo = path('존댓말')[k];
      if (r.누가 === '학생') {
        assert.equal(yo.id, `${r.id}-yo`, `${r.id}의 존댓말 짝`);
        for (const key of ['능력', '난도', '테이크', '판정']) assert.equal(yo[key], r[key], `${r.id}와 짝의 ${key}`);
        assert.deepEqual((yo.후보 || []).map(c => c.고름), (r.후보 || []).map(c => c.고름), `${r.id}와 짝의 후보`);
        assert.equal(r.명세.to, 'friend', r.id); assert.equal(yo.명세.to, 'friend-polite', yo.id);
      }
      assert.equal((yo.후보별 || []).length, (r.후보별 || []).length, `${name}: 후보별 ${r.말}`);
      if (r.다시) assert.equal(yo.다시, `${r.다시}-yo`);
    });
    const ids = new Set(rows.map(r => r.id).filter(Boolean));
    for (const r of rows) if (r.다시) assert.ok(ids.has(r.다시), `${name}: 다시 ${r.다시}`);
    for (const r of rows) if (r.들리면) assert.ok(r.들리면.length && r.그밖?.말 && r.그밖.뜻, `${name}: 그밖 ${r.말}`);
  }
});

test('고르는 줄은 첫 후보와 같고, 후보별 반응은 고른 차례와 짝이 맞는다', () => {
  const byId = new Map(present.flatMap(ep => walk(mods[ep].default).filter(w => w.row.id).map(w => [w.row.id, w.row])));
  let picks = 0, replies = 0;
  for (const ep of present) for (const w of walk(mods[ep].default)) {
    if (w.row.후보) {
      picks++;
      for (const key of ['말', '뜻']) assert.equal(w.row[key], w.row.후보[0][key], `${w.row.id}의 ${key}`);
      assert.deepEqual(w.row.명세, w.row.후보[0].명세, `${w.row.id}의 명세`);
    }
    if (w.row.후보별) {
      replies++;
      // 같은 말투 길에서 바로 앞에 고른 줄(또는 5화에 고른 줄을 다시 말하는 슬롯 줄)의 후보 수만큼 있다.
      const before = w.list.slice(0, w.i).filter(r => r.누가 === '학생' && (!r.말투 || !w.row.말투 || r.말투 === w.row.말투)).at(-1);
      const 후보 = before?.후보 || byId.get(before?.슬롯?.고른곳)?.후보;
      assert.equal(w.row.후보별.length, 후보?.length, `${ep} 「${w.row.말}」의 후보별 수`);
      assert.deepEqual([w.row.후보별[0].말, w.row.후보별[0].뜻], [w.row.말, w.row.뜻], `${ep} 「${w.row.말}」의 첫 반응`);
    }
  }
  // 하한은 지금 대본의 실제 수다. 그룹 합류 설계 3-4로 5화 ③과 촬영하는 날의 아이돌 판이 내려가 고르는 줄은 여섯
  // (5화 a3, 촬영하는 날 a3과 두 말투의 a5 · a6), 후보별 되받기는 셋(a3 뒤 하나, a5 뒤 말투마다 하나)만 남았다.
  assert.ok(picks >= 6 && replies >= 3, `고르는 줄 ${picks} · 후보별 ${replies}`);
});

test('촬영하는 날의 판(공통)은 유호님이 고르신 옥상 장면 대본 2판의 글자를 지킨다', () => {
  const day = mods.ep06?.default.촬영일.find(d => d.꿈);
  if (!day) return;
  const doc = readFileSync(path.join(root, 'docs/꿈무대_기획안_20261117.md'), 'utf8');
  const from = doc.indexOf('**옥상 장면 대본 2판'), plan = doc.slice(from, doc.indexOf('상대역 컷 견적', from));
  assert.ok(from > 0 && plan.length > 1000, '기획안의 옥상 장면 대본 2판');
  // 감독이 처음에 건네는 안내 두 줄만 새로 쓴 것이고, 8번 줄의 「좋아.」는 기획안에서 따로 떼어 적었다.
  const added = ['대본에 빈 줄이 둘 있어요. 이 유학생이라면 뭐라고 할지, 직접 채워 주세요.', '통역은 세 번까지 부를 수 있어요.'];
  let n = 0;
  for (const r of day.꿈.판.공통.줄) {
    if (!['상대역', '영화감독'].includes(r.누가) || r.말투 === '존댓말' || added.includes(r.말)) continue;
    for (const line of [r.말, ...(r.후보별 || []).map(c => c.말), r.그밖?.말].filter(Boolean)) { n++; assert.ok(plan.includes(line.replace(/^좋아\. (?=…)/, '')), `기획안 2판에 없는 줄: ${line}`); }
  }
  assert.ok(n >= 16, `대조한 줄 ${n}`);
  // 감독의 다른 주문은 첫 주문의 끝말만 바꾼 것이다.
  const cut = day.꿈.판.공통.줄.find(r => r.다른주문);
  assert.ok(plan.includes('조금 더 천천히') && cut.다른주문.말.endsWith('조금 더 천천히요.'));
  assert.equal(cut.다른주문.말.replace('조금 더 천천히요.', ''), cut.말.replace('더 설레는 목소리로요.', ''));
});

test('지도가 정한 4화 ②의 첫마디와 시한을 지킨다', () => {
  // 지도 3-4: 4화 ②는 정 실장의 「커피 학생」 첫마디로 시작하고, 3시 15분은 학생이 먼저 못 박는다. 12-07 그룹 합류 설계로 ②는 두 문이 같은 한 판이다.
  const one = mods.ep04?.default.촬영일.find(d => d.꿈?.번호 === 2 && !d.꿈.부분)?.꿈.판;
  if (!one) return;
  assert.deepEqual(Object.keys(one), ['공통']);
  assert.match(one.공통.줄[0].말, /커피 학생이네요\. 통역 불러 드릴까요\?/);
  const rows = one.공통.줄, mine = rows.findIndex(r => r.누가 === '나' && /3시 15분/.test(r.말)), harin = rows.findIndex(r => r.누가 === '하린' && /3시 15분/.test(r.말));
  assert.ok(mine >= 0 && mine < harin, '3시 15분은 학생이 먼저 말한다');
});

test('회차마다 선언한 문형과 어휘가 중복 없이 지도에 실리고, 대본에서 실제로 쓰인다', () => {
  const used = new Set(present.flatMap(ep => [...linesOf(mods[ep].default).map(l => l.row), ...reauditionRows(mods[ep].default)].flatMap(row => [...(row.문법 || []), ...(row.어휘 || [])])));
  const ids = new Set(), labels = new Set();
  for (const d of DECLARED) {
    assert.match(d.id, d.kind === 'grammar' ? /^ko\.speaking\.grammar\.[a-z0-9-]+$/ : /^ko\.speaking\.word\.[a-z0-9-]+$/);
    const node = mapNodes.get(d.id);
    assert.equal(node?.label_ko, d.label, d.id);
    if (d.kind === 'grammar') {
      assert.equal(node.kind, 'grammar_point');
      assert.deepEqual(node.forms, d.row[2], d.id);
      const targets = map.edges.filter(edge => edge.from === d.id).map(edge => edge.to);
      assert.deepEqual(targets.sort(), [...d.row[3], 'ko2.reading.grammar'].sort(), d.id);
    } else {
      assert.equal(node.kind, 'word');
      assert.equal(node.pos, d.row[2], d.id);
    }
    assert.ok(!ids.has(d.id) && !labels.has(d.label), `${d.ep} ${d.id} · ${d.label}가 앞 회와 겹친다`);
    ids.add(d.id); labels.add(d.label);
    assert.ok(used.has(d.label), `${d.ep}의 「${d.label}」을 쓰는 줄이 없다`);
    if (d.kind === 'grammar') { assert.ok(Array.isArray(d.row[2]) && d.row[2].length); for (const s of d.row[3]) assert.ok(SKILLS.has(s), `${d.id}의 능력 ${s}`); }
    else assert.ok(['명', '동', '형', '부', '의', '대', '구', '수'].includes(d.row[2]), `${d.id} 품사`);
  }
});

test('엄마 쪽지의 틀린 곳이 지도의 곡선을 따른다', () => {
  for (const ep of present) {
    const notes = mods[ep].default.쪽지 || [];
    assert.deepEqual(notes.map(x => x.틀린곳.length), NOTE_MISTAKES[ep], `${ep} 쪽지의 틀린 곳 수`);
    const days = new Set((mods[ep].default.촬영일 || []).map(d => d.n));
    for (const x of notes) {
      // 때는 「끝」, 「앞 끝」, 「쿠키…」, 「촬영일 N, …」 가운데 하나다. 촬영일을 적었으면 그 회에 있는 날이다.
      assert.match(x.때, /^(끝|앞 끝|뒤 끝|쿠키.*|촬영일 \d+, .+)$/, `${ep} 쪽지의 때 「${x.때}」`);
      const day = x.때.match(/^촬영일 (\d+)/)?.[1];
      if (day) assert.ok(days.has(Number(day)), `${ep} 쪽지의 때가 없는 촬영일 ${day}을 가리킨다`);
      // 덧붙임이 특정한 때(통화 뒤 같은 것)를 말하면 때가 회 끝일 수 없다(Fable 검수 A4).
      if (/통화.{0,4}(뒤|직후)|끊자마자/.test(x.덧붙임 || '')) assert.notEqual(x.때, '끝', `${ep} 쪽지의 때와 덧붙임이 어긋난다`);
      assert.equal(x.답하기?.정답표시, false, `${ep} 쪽지에 정답 표시를 달지 않는다`);
      for (const t of x.틀린곳) { assert.ok(x.글.includes(t.낱말), `${ep} 틀린 낱말 「${t.낱말}」`); assert.ok(['받침', '띄어쓰기'].includes(t.종류)); }
    }
  }
});

test('이야기 규칙 가운데 셀 수 있는 것', () => {
  const rows = present.flatMap(ep => walk(mods[ep].default).map(w => ({ ep, ...w })));
  // 엄마 목소리 다섯 줄.
  const momVoice = rows.filter(w => w.row.누가 === '엄마' && w.row.말 && !w.row.우리말).map(w => `${w.ep}|${w.row.말}`);
  // 남은 줄이 목록에 있는지만이 아니라, 다섯 줄이 빠짐도 겹침도 없이 이 차례로 있는지 본다.
  assert.deepEqual(momVoice, MOM_VOICE.filter(l => present.includes(l.split('|')[0])), '엄마 한국어 목소리는 이 다섯 줄, 이 차례뿐이다');
  for (const w of rows.filter(w => w.row.누가 === '엄마')) assert.ok(w.row.가족, `엄마 줄은 가족 줄: ${w.row.말 || w.row.뜻}`);
  // 학생이 「밥 먹었어?」라고 묻는 자리는 2화의 잘못 보낸 톡과 7화 · 8화의 엄마에게 하는 말뿐이다.
  for (const w of rows) {
    const mine = ['학생', '나'].includes(w.row.누가) || w.row.쓴사람 === '학생';
    if (mine && /밥 먹었어\?/.test(w.row.말 || '')) assert.ok(w.ep === 'ep02' || ((w.ep === 'ep07' || w.ep === 'ep08') && w.row.가족), `새 「밥 먹었어?」 자리: ${w.ep} ${w.row.말}`);
  }
  // 학생은 3화의 「우리 엄마」 농담 전에는 「우리 엄마」라고 말하지 않는다.
  for (const w of rows) if (w.ep === 'ep02' && ['학생', '나'].includes(w.row.누가)) assert.ok(!/우리 엄마/.test(w.row.말 || ''), w.row.말);
  // 지호의 「규정상」은 세 번(6화 설거지 · 6화 철거 · 8화 좌석).
  const rule = rows.filter(w => w.row.누가 === '지호' && /규정상/.test(w.row.말 || '')).map(w => w.ep);
  if (present.includes('ep08')) assert.deepEqual(rule, ['ep06', 'ep06', 'ep08'], '「규정상」 세 번');
  // 「더」: 3화 「한 잔 더.」 → 5화 「한 그릇 더.」 → 7화 내 「한 번만 더요!」 → 8화 「한 잔 더.」
  // 7화의 「한 장 더요.」는 카페 일 장면과 함께 내려갔고(설계 3-9), 나에게 옮아온 「더」는 그날 저녁 연습의 셈 줄이 맡는다. 그 줄은 사과 뒤에 붙어 끝만 본다.
  const more = [['ep03', '회장', '한 잔 더.'], ['ep05', '회장', '한 그릇 더.'], ['ep07', '나', '한 번만 더요!'], ['ep08', '회장', '한 잔 더.']];
  for (const [ep, who, line] of more) if (present.includes(ep)) assert.ok(rows.some(w => w.ep === ep && w.row.누가 === who && (who === '나' ? w.row.말?.endsWith(line) : w.row.말 === line)), `${ep} ${who} 「${line}」`);
  // 술은 쓰지 않는다.
  for (const ep of present) for (const t of allText(mods[ep].default)) assert.ok(!/맥주|소주|막걸리|와인|술집|술자리|건배/.test(t), `${ep} 술: ${t.slice(0, 40)}`);
  // 2화에 나라 갈래 한 줄이 있다(밥 인사가 있는 나라와 없는 나라).
  if (present.includes('ep02')) assert.ok(rows.some(w => w.ep === 'ep02' && w.row.나라갈래?.있는나라 && w.row.나라갈래?.없는나라), '2화 나라 갈래');
});

test('가족 이야기는 판정하지 않고 넘길 수 있다(지도 2절 규칙 7)', () => {
  // 가족 줄은 어느 회에서든 판정하지 않고, 건너뛰거나 글로 해도 된다.
  for (const ep of present) for (const w of walk(mods[ep].default)) if (w.row.가족 && ['학생', '나'].includes(w.row.누가))
    assert.ok(w.row.누가 === '나' && w.row.판정 === false && w.row.건너뛰기 && w.row.글로 && !w.row.명세 && !w.row.id, `${ep} 가족 줄: ${w.row.말}`);
  const e8 = mods.ep08?.default;
  if (!e8) return;
  // 8화는 회 처음에 넘길 수 있는 안내와 단추 둘을 띄운다.
  assert.ok(e8.가족안내?.말 && e8.가족안내.뜻, '8화 가족안내 한 줄');
  assert.deepEqual(e8.가족안내.단추, ['볼게요', '넘어갈게요']);
  assert.match(e8.가족안내.넘기면 || '', /가족:true/);
  assert.match(e8.가족안내.넘기면, /가족자리:true/);
  // 엄마나 어머니가 나오는 판정 줄(나라 갈래 판 포함)은 모두 가족자리라, 넘긴 학생에게는 건너뛴다.
  const lines8 = linesOf(e8);
  const fam = lines8.filter(l => l.kind !== 'unseen' && (/엄마|어머니/.test(l.row.말 || '') || l.row.듣는이 === '엄마'));
  assert.ok(fam.some(l => l.spec.id === 's1e08-9'), '식당의 「밥 먹었냐고」(엄마에게 옮겨 주는 말)');
  for (const l of fam) assert.equal(l.row.가족자리, true, `${l.spec.id}는 가족자리여야 넘긴 학생이 말하지 않는다`);
});

// ③ 학생이 할 법한 말. 모범 대사 · 허용 변형(위 시험)에 더해, 쉬운 대안은 통과하고 높임이 어긋나거나 뜻이 뒤집힌 말은 잡히는지 본다.
test('7화 · 8화 슬롯 줄은 5화에서 고른 줄(첫 후보)과 같은 말과 명세다', () => {
  const byId = new Map();
  for (const ep of present) for (const w of walk(mods[ep].default)) if (w.row.id) byId.set(w.row.id, w.row);
  let n = 0;
  for (const ep of present) for (const w of walk(mods[ep].default)) {
    const slot = w.row.슬롯;
    if (!slot?.고른곳) continue;
    n++;
    const src = byId.get(slot.고른곳);
    assert.ok(src?.후보?.length, `${w.row.id}의 고른곳 ${slot.고른곳}에 후보가 없다`);
    assert.equal(src.말, src.후보[0].말, `${slot.고른곳}의 말은 첫 후보의 말이다`);
    assert.deepEqual(src.명세, src.후보[0].명세, `${slot.고른곳}의 명세는 첫 후보의 명세다`);
    assert.equal(w.row.말, src.말, `${w.row.id}의 말이 ${slot.고른곳}와 다르다`);
    assert.deepEqual(w.row.명세, src.명세, `${w.row.id}의 명세가 ${slot.고른곳}와 다르다`);
    assert.equal(w.row.능력, src.능력, `${w.row.id}의 능력이 ${slot.고른곳}와 다르다`);
  }
  // 기획안 「학습 고리」: 5화에 고친 대사를 촬영하는 날(a2), 7화 그날 저녁 연습(a5), 8화 무대 인사 끝(두 판 i5 · a7)에서 다시 만난다. 자리 넷이 빠지지 않는지 본다.
  // 옛 하한 다섯은 내린 아이돌 판의 첫인사 슬롯까지 센 수였다.
  const slots = present.flatMap(ep => walk(mods[ep].default)).filter(w => w.row.슬롯?.고른곳 === 's1e05-a3').map(w => w.row.id);
  if (present.length === EPS.length) assert.deepEqual(slots.sort(), ['s1e06-a2', 's1e07-a5', 's1e08-a7', 's1e08-i5']);
  assert.equal(n, slots.length, '슬롯 줄은 모두 고친 대사다');
});

test('2화와 8화의 나라 갈래는 같은 나라 나눔을 쓴다(지도 2절 나라 갈래 한 줄)', () => {
  const drafts = ep => allText(mods[ep].default).map(s => s.match(/있는나라 초안: ([a-z ·]+), 없는나라 초안: ([a-z ·]+)/)).filter(Boolean).map(m => [m[1].trim(), m[2].trim()]);
  const d2 = drafts('ep02'), d8 = drafts('ep08');
  assert.ok(d2.length && d8.length, '2화와 8화 모두 나라 나눔 초안을 적는다');
  for (const d of [...d2, ...d8]) assert.deepEqual(d, d2[0], '나라 나눔이 회마다 다르다');
  assert.ok(d2[0][0].split(' · ').includes('cn'), '지도는 중국을 밥 인사가 있는 나라의 예로 든다');
});

const CASES = {
  ep02: [
    ['s1e02-9', '네, 이제 확인했습니다.', '보류'],
    ['s1e02-8', '교수님, 어제는 죄송했습니다. 점심 식사하셨어요?', '보류'],
    ['s1e02-6', '응 좋아요 말 놓자!', '끝맺음'],
    ['s1e02-t2', '응, 좋아. 말 놓자.', '확실'],
    ['s1e02-1', '네, 좋아요. 언제까지 먹어요?', '보류'], ['s1e02-1', '언제까지요?', '보류'], ['s1e02-1', '네, 좋아요. 언제부터 먹어요?', '보류'], ['s1e02-1', '네, 좋아요. 어디서 먹어요?', '보류'],
    ['s1e02-1', '언제 만날까요?', '확실'], ['s1e02-1', '네, 좋아요. 며칠에 먹어요?', '확실'], ['s1e02-1', '무슨 요일이요?', '확실'], ['s1e02-1', '네, 언제 괜찮으세요?', '확실'],
    ['s1e02-1', '좋아요. 언제 먹어요?', '확실'], ['s1e02-1', '언제가 좋으세요?', '확실'], ['s1e02-1', '응, 좋아! 언제?', '끝맺음'], ['s1e02-1', '좋아. 언제 먹어?', '끝맺음'],
    ['s1e02-2', '그럼요, 제가 사 드릴게요. 뭐 드시고 싶으세요?', '확실'], ['s1e02-2', '내가 살게. 뭐 마실래?', '끝맺음'], ['s1e02-2', '제가 사 드릴게요. 뭐 마실래?', '끝맺음'],
    ['s1e02-3', '엄마가 보낸 쪽지예요. 한국어 공부하고 있어요.', '보류'], ['s1e02-3', '엄마가 쓴 거야. 요즘 한국어 배우고 있어.', '끝맺음'], ['s1e02-3', '엄마가 쓴 쪽지예요. 요즘 한국어를 안 배워요.', '보류'], ['s1e02-3', '친구가 쓴 쪽지예요. 요즘 한국어를 배우고 있어요.', '빠짐:엄마도'],
    ['s1e02-4', '동아리에 가입하러 왔습니다.', '확실'], ['s1e02-4', '응, 가입하러 왔어.', '끝맺음'], ['s1e02-4', '아니요, 구경하러 왔어요.', '보류'],
    ['s1e02-5', '게시판 앞에서 뛰어간 분이시죠?', '확실'], ['s1e02-5', '아, 게시판 앞에서 뛰어간 사람 맞지?', '끝맺음'], ['s1e02-5', '아, 버스에서 뛰어간 분 맞죠?', '빠짐:게시판'],
    ['s1e02-6', '응, 좋아. 말 놓자.', '확실'], ['s1e02-6', '그래, 좋아!', '보류'], ['s1e02-6', '네, 좋아요. 말 놓아요.', '끝맺음'], ['s1e02-6', '네, 좋아요!', '끝맺음'],
    ['s1e02-7', '나도 낼 거야. 같이 내자!', '확실'], ['s1e02-7', '네, 저도 낼 거예요. 같이 내요!', '끝맺음'], ['s1e02-7', '아니, 나는 안 낼 거야.', '보류'],
    ['s1e02-8', '교수님, 어제는 죄송합니다. 점심 드셨어요?', '보류'], ['s1e02-8', '교수님, 어제는 죄송했어요. 식사하셨어요?', '확실'], ['s1e02-8', '교수님, 어제는 미안해. 밥 먹었어?', '끝맺음'],
    ['s1e02-8', '교수님, 어제는 죄송했습니다. 밥 먹었어요?', '보류'], ['s1e02-8', '교수님, 밥 먹었어요?', '짧음'],
    ['s1e02-9', '네, 조심하겠습니다.', '확실'], ['s1e02-9', '응, 확인할게.', '끝맺음'], ['s1e02-9', '네, 앞으로 확인 안 하겠습니다.', '보류'],
    ['s1e02-i1', '안녕하세요. 저는 몽골에서 왔어요.', '확실'], ['s1e02-i1', '안녕. 나는 유학생이야.', '끝맺음'],
    ['s1e02-i2', '저는 춤을 맡고 싶어요. 춤추는 걸 좋아해요.', '확실'], ['s1e02-i2', '나는 랩 하고 싶어.', '끝맺음'],
    ['s1e02-i3', '하나 둘 셋 안녕', '끝맺음'],
    ['s1e02-a1', '안녕하십니까. 저는 베트남에서 온 유학생입니다.', '확실'], ['s1e02-a1', '안녕. 나는 서울에 온 유학생이야.', '끝맺음'],
    ['s1e02-a2', '이 역이 저랑 비슷해요.', '보류'], ['s1e02-a2', '이 역은 내 이야기 같아.', '끝맺음'],
    ['s1e02-a3', '아직은 모든 게 낯설지만 곧 익숙해지겠지', '끝맺음'],
    ['s1e02-t1', '안녕하세요. 커피를 좋아하는 유학생이에요. 잘 부탁드려요.', '확실'], ['s1e02-t1', '안녕. 나는 유학생이야. 반가워.', '끝맺음'],
    ['s1e02-t2', '응, 좋아. 이제 편하게 말하자.', '확실'], ['s1e02-t2', '네, 좋아요. 편하게 말해요.', '끝맺음'],
    ['s1e02-t3', '내일 같이 도서관 가자.', '보류'], ['s1e02-t3', '내일 도서관에서 같이 공부해요.', '끝맺음'],
    ['s1e02-t4', '선배님, 어제는 반말을 해서 죄송했습니다.', '확실'], ['s1e02-t4', '선배, 어제 반말해서 미안해.', '끝맺음'],
    ['s1e02-t5', '이 동아리는 뭐 해요?', '확실'], ['s1e02-t5', '여기 뭐 하는 동아리야?', '끝맺음'],
    // 교차 검수 반영(ep0203 도우미, 12-04)
    ['s1e02-2', '그럼요. 제가 파 드릴게요. 선배는 뭐 드실래요?', '보류'], ['s1e02-2', '그럼요, 제가 낼게요. 뭐 드실래요?', '확실'], ['s1e02-2', '그럼요, 제가 계산할게요. 뭐 드실래요?', '확실'],
    ['s1e02-3', '엄마가 쓴 쪽지예요. 요즘 일본어를 배우고 있어요.', '빠짐:한국어'], ['s1e02-3', '엄마가 쓴 쪽지예요. 저는 요즘 한국어를 배우고 있어요.', '보류'], ['s1e02-3', '엄마가 보낸 쪽지예요. 엄마도 한국어 공부하고 있어요.', '확실'], ['s1e02-3', '엄마가 쓴 쪽지예요. 엄마도 한국어 배워요.', '확실'],
    ['s1e02-3', '어머니가 쓴 쪽지예요. 어머니도 요즘 한국어를 배우세요.', '확실'],
    ['s1e02-4', '아니요, 다른 동아리에 가입하러 왔어요.', '보류'], ['s1e02-4', '가입할게요.', '확실'], ['s1e02-4', '아니요, 이 동아리에 가입하러 왔어요.', '확실'], ['s1e02-4', '아니요, 카페 동아리에 가입하러 왔어요.', '확실'], ['s1e02-4', '아니요, 축구 동아리에 가입하러 왔어요.', '보류'],
    ['s1e02-5', '아, 게시판 앞에서 넘어진 분 맞죠?', '빠짐'], ['s1e02-5', '아, 게시판 앞에서 본 분 맞죠?', '빠짐'], ['s1e02-5', '아, 게시판 앞에서 뛰어가던 분 맞죠?', '확실'],
    ['s1e02-7', '응, 나만 낼 거야. 같이 내자!', '보류'], ['s1e02-7', '응! 같이 내자!', '확실'], ['s1e02-7', '응, 나도 지원할 거야. 같이 내자!', '확실'],
    ['s1e02-i1', '안녕하세요. 저는 유학생을 가르쳐요. 만나서 반가워요.', '보류'], ['s1e02-i1', '안녕하세요. 저는 교환학생이에요. 만나서 반가워요.', '확실'],
    ['s1e02-a1', '안녕하세요. 저는 유학생을 가르쳐요. 만나서 반가워요.', '보류'], ['s1e02-a1', '안녕하십니까. 저는 베트남에서 왔습니다.', '확실'],
    ['s1e02-t1', '안녕하세요. 저는 유학생을 가르쳐요. 만나서 반가워요.', '보류'], ['s1e02-t1', '안녕하세요. 저는 유학생이에요. 잘 부탁드려요.', '보류'],
    ['s1e02-i2', '랩이요.', '확실'], ['s1e02-i2', '저는 노래요.', '확실'], ['s1e02-i2', '저는 아무것도 하기 싫어요.', '보류'],
    ['s1e02-a2', '이 역도 서울에 막 온 유학생이라서, 제 이야기랑 달라요.', '보류'], ['s1e02-a2', '이 역은 제 얘기 같아요.', '보류'], ['s1e02-a2', '이 역도 막 온 유학생이라서 제 얘기 같아요.', '확실'],
    ['s1e02-a3', '지금 좀 어색해요. 금방 적응하겠죠.', '확실'], ['s1e02-a3', '아직은 모든 게 낯설어요. 익숙해지지 않을 거예요.', '보류'],
    ['s1e02-a3', '아직은 모든 게 어색하지만, 곧 익숙해지겠죠.', '확실'], ['s1e02-a3', '아직은 모든 게 익숙하지만, 곧 익숙해지겠죠.', '보류'],
    ['s1e02-8', '교수님, 오늘은 죄송했습니다. 식사하셨어요?', '보류'], ['s1e02-8', '교수님, 죄송합니다. 식사하셨어요?', '확실'], ['s1e02-8', '교수님, 어제 반말한 거 사과드려요. 아침 드셨어요?', '확실'], ['s1e02-8', '교수님, 어제는 사과드립니다. 식사하셨어요?', '확실'],
    ['s1e02-8', '교수님, 어제 반말한 거 사과 안 할게요. 아침 드셨어요?', '빠짐:죄송했습니다'], ['s1e02-8', '교수님, 어제는 죄송했습니다. 저녁 드셨어요?', '빠짐:아침'], ['s1e02-8', '교수님, 어제는 죄송했습니다. 아침 드셨어요?', '확실'], ['s1e02-8', '교수님, 어제는 죄송합니다. 진지 드셨어요?', '확실'],
    ['s1e02-t4', '선배님, 오늘은 반말해서 죄송했어요.', '보류'], ['s1e02-t4', '선배님, 반말해서 죄송해요.', '확실'],
    ['s1e02-9', '네, 어제 꼭 확인했습니다.', '보류'], ['s1e02-9', '네, 다음부터는 꼭 확인하겠습니다.', '확실'], ['s1e02-9', '네, 잘 확인하겠습니다.', '보류'], ['s1e02-9', '네, 앞으로 꼭 확인할게요.', '확실'],
    ['s1e02-t2', '응, 좋아. 이제 존댓말로 말하자.', '보류'], ['s1e02-t2', '응, 좋아. 이제 높임말로 말하자.', '보류'], ['s1e02-t2', '응, 좋아. 우리 편하게 말하자.', '확실'], ['s1e02-t2', '그래, 이제 편하게 말하자.', '확실'],
    ['s1e02-t3', '오늘 도서관에서 같이 공부하자.', '보류'], ['s1e02-t3', '내일 도서관 가서 같이 공부하자.', '확실'],
    ['s1e02-t5', '이 동아리 선배님은 어떤 분이에요?', '보류'], ['s1e02-t5', '이 동아리는 무슨 활동을 해요?', '확실'], ['s1e02-t5', '여기는 어떤 동아리예요?', '확실'],
    ['s1e02-6', '좋아! 우리 말 놓자.', '확실'], ['s1e02-6', '응, 좋아!', '보류'],
    ['s1e02-1', '몇 시까지 먹어요?', '보류'], ['s1e02-1', '언제 먹었어요?', '보류'], ['s1e02-1', '네, 좋아요. 몇 시에 만나요?', '확실'], ['s1e02-1', '언제 먹을까요?', '확실'], ['s1e02-1', '몇 시에 먹어요?', '확실'],
    ['s1e02-2', '선배가 계산할 거예요. 뭐 드실래요?', '보류'],
    ['s1e02-3', '엄마가 쓴 책이에요. 엄마도 요즘 한국어를 배우고 있어요.', '보류'], ['s1e02-3', '엄마가 쓴 거예요. 엄마도 요즘 한국어를 배우고 있어요.', '확실'],
    ['s1e02-4', '카페 동아리 회원이 되고 싶어요.', '확실'],
    ['s1e02-5', '아, 게시판 앞에서 기다리던 분 맞죠?', '보류'], ['s1e02-5', '아, 게시판 앞에서 달리던 분 맞죠?', '확실'],
    ['s1e02-i1', '안녕하세요. 제 친구가 유학생이에요.', '보류'], ['s1e02-i1', '안녕하세요. 유학생이에요.', '확실'], ['s1e02-i1', '안녕하세요. 몽골에서 왔어요.', '확실'],
    ['s1e02-a1', '안녕하세요. 제 친구가 유학생이에요.', '보류'], ['s1e02-a1', '안녕하세요. 유학생입니다.', '확실'],
    ['s1e02-t1', '안녕하세요. 제 친구가 유학생이에요. 만나서 반가워요.', '보류'], ['s1e02-t1', '안녕하세요. 유학생이에요. 만나서 반가워요.', '보류'],
    ['s1e02-i2', '저는 랩을 보고 싶어요.', '보류'], ['s1e02-i2', '저는 랩을 보고 싶습니다.', '보류'], ['s1e02-i2', '저는 랩을 해 보고 싶어요.', '확실'], ['s1e02-i2', '저는 보컬을 하고 싶습니다.', '확실'],
    ['s1e02-i3', '하나, 둘, 넷, 안녕하세요!', '보류'], ['s1e02-i3', '안녕하세요!', '보류'], ['s1e02-i3', '하나 둘 셋 안녕하세요', '확실'],
    ['s1e02-a2', '이 역도 부산에 막 온 유학생이라서, 제 이야기 같아요.', '보류'], ['s1e02-a2', '유학생 역이라서 제 이야기 같아요.', '확실'], ['s1e02-a2', '이 역도 유학생이라서 제 이야기 같아요.', '확실'],
    ['s1e02-a3', '아직은 모든 게 낯설지만, 몇 년 뒤에 익숙해지겠죠.', '보류'], ['s1e02-a3', '아직은 낯설지만 금방 익숙해지겠죠.', '확실'],
    ['s1e02-8', '교수님, 어제는 죄송했습니다. 식사했습니까?', '보류'], ['s1e02-8', '교수님, 어제는 죄송했습니다. 식사했어요?', '보류'], ['s1e02-8', '교수님, 어제는 죄송했습니다. 식사하셨습니까?', '확실'],
    ['s1e02-9', '네, 앞으로 그냥 보내겠습니다.', '보류'], ['s1e02-9', '네, 앞으로 확인하고 보내겠습니다.', '확실'],
    ['s1e02-t3', '내일 도서관 말고 카페에서 같이 공부하자.', '보류'],
    ['s1e02-t4', '선배님, 어제 반말하셔서 죄송해요.', '보류'], ['s1e02-t4', '선배님, 죄송해요. 어제 반말해서요.', '확실'],
    ['s1e02-t5', '여기 어떤 동아리에 들어가요?', '보류'], ['s1e02-t5', '여기 무슨 동아리예요?', '확실'],
    ['s1e02-1', '몇 시까지요?', '보류'], ['s1e02-1', '어제요?', '보류'],
    ['s1e02-4', '이 동아리에 들어오려고요.', '확실'],
    // 12-05 명세 검수 1회차(카본): 묻는 말을 뺀 답, 다음 대사가 받는 말을 바꾼 답, 뜻 카드의 반쪽, 뜻을 뒤집은 자기소개를 거른다.
    //   「본 분 · 넘어진 분」은 하린의 「저 맨날 뛰어요」가 받는 「뛰어간」을 바꾼 말이라 빠짐 노트이고, 커피 이야기를 뺀 자기소개는 뜻 카드의 반쪽이라 보류다.
    ['s1e02-1', '네, 좋아요!', '빠짐'], ['s1e02-5', '아, 게시판 앞에서 그 분 맞죠?', '빠짐'],
    ['s1e02-t1', '안녕하세요. 저는 커피를 싫어하는 교환학생이에요. 만나서 반가워요.', '보류'], ['s1e02-t1', '안녕하세요. 저는 커피를 좋아하는 교환학생이에요. 만나서 반가워요.', '보류'],
    ['s1e02-t5', '선배님, 여기는 무슨 동아리예요?', '확실'],
    // 2회차 검수 뒤(12-05): 반말 제안 「공부할래? · 공부할까?」를 확실로 받으려고 해요체 꼴을 허용 표현에 더했다(해요체로 말하면 끝맺음 노트).
    ['s1e02-t3', '내일 도서관에서 같이 공부할래?', '확실'], ['s1e02-t3', '내일 도서관에서 같이 공부할까?', '확실'], ['s1e02-t3', '내일 도서관에서 같이 공부할래요?', '끝맺음'],
    // 12-08 그룹 합류(설계 3-3): 하린이 묻고 학생이 공고를 읽어 알려 주는 줄. 다른 수는 판정기가 보류한다.
    ['s1e02-10', '세 번까지래. 여기 맨 아래에 있어.', '확실'], ['s1e02-10', '세 번까지야.', '확실'], ['s1e02-10', '세 번까지래요. 여기 맨 아래에 있어요.', '끝맺음'], ['s1e02-10', '두 번까지래.', '보류'],
    // 재오디션 물음 벌 2~4(12-10): 벌마다 물음이 달라 학생이 그 물음에 할 법한 말로 적었다.
    ['s1e02-i1-b2', '주말에는 친구하고 영화를 봐요.', '확실'], ['s1e02-i1-b2', '쉬는 날에는 보통 집에서 쉬어요.', '확실'], ['s1e02-i1-b2', '쉬는 날에는 노래방에 가.', '끝맺음'], ['s1e02-i1-b2', '안녕하세요. 저는 유학생이에요.', '보류'],
    ['s1e02-i2-b2', '네, 학교 축제에서 해 봤어요.', '확실'], ['s1e02-i2-b2', '아니요, 처음이에요.', '확실'], ['s1e02-i2-b2', '아니, 오늘이 처음이야.', '끝맺음'], ['s1e02-i2-b2', '저는 노래를 좋아해요.', '보류'],
    ['s1e02-i1-b3', '김밥을 제일 좋아합니다.', '확실'], ['s1e02-i1-b3', '떡볶이를 좋아해.', '끝맺음'], ['s1e02-i1-b3', '저는 한국 음식을 못 먹어요.', '보류'],
    ['s1e02-i2-b3', '학교에서 한국어를 배워요.', '확실'], ['s1e02-i2-b3', '드라마로 공부해.', '끝맺음'], ['s1e02-i2-b3', '한국어가 어려워요.', '보류'],
    ['s1e02-i1-b4', '긴장돼요. 그래도 재밌어요.', '확실'], ['s1e02-i1-b4', '조금 떨리지만 즐거워.', '끝맺음'], ['s1e02-i1-b4', '저는 몽골에서 왔어요.', '보류'],
    ['s1e02-i2-b4', '저는 멋진 가수가 되고 싶습니다.', '확실'], ['s1e02-i2-b4', '무대에서 노래하고 싶어.', '끝맺음'], ['s1e02-i2-b4', '지금 한국에서 공부해요.', '보류'],
    ['s1e02-a1-b2', '친구가 알려 줬어요.', '확실'], ['s1e02-a1-b2', '게시판에서 공고를 봤어.', '끝맺음'], ['s1e02-a1-b2', '연기를 하고 싶어요.', '보류'],
    ['s1e02-a2-b2', '제 고향은 겨울이 추운 도시예요.', '확실'], ['s1e02-a2-b2', '고향은 바다가 가깝고 조용해.', '끝맺음'], ['s1e02-a2-b2', '저는 혼자 살아요.', '보류'],
    ['s1e02-a1-b3', '한국 드라마를 좋아해서 왔어요.', '확실'], ['s1e02-a1-b3', '한국어를 배우고 싶어서 왔어.', '끝맺음'], ['s1e02-a1-b3', '비행기로 왔어요.', '보류'],
    ['s1e02-a2-b3', '저는 춤을 잘 춰요.', '확실'], ['s1e02-a2-b3', '요리를 잘해.', '끝맺음'], ['s1e02-a2-b3', '요리를 못해요.', '보류'],
    ['s1e02-a1-b4', '저는 남산이 제일 좋아요.', '확실'], ['s1e02-a1-b4', '한강이 제일 좋았어.', '끝맺음'], ['s1e02-a1-b4', '서울은 사람이 많아요.', '보류'],
    ['s1e02-a2-b4', '아니요, 아직 없어요.', '확실'], ['s1e02-a2-b4', '응, 친구 있어.', '끝맺음'], ['s1e02-a2-b4', '저는 친구를 좋아해요.', '보류'],
  ],
  ep03: [
    ['s1e03-7', '우리? 하린이 엄마는 아니잖아.', '보류'],
    ['s1e03-7', '우리? 네 엄마는 아니잖아.', '보류'],
    ['s1e03-4', '죄송하지만 잠시만. 기다려 주시겠어요?', '확실'],
    ['s1e03-1', '처음이라 떨려요. 좀 도와주세요.', '확실'], ['s1e03-1', '서하 선배, 처음이라서 그런데 좀 도와주실 수 있어요?', '확실'], ['s1e03-1', '처음이라서 떨려. 옆에서 좀 봐 줘.', '끝맺음'], ['s1e03-1', '처음이라서 떨려요. 옆에서 봐.', '빠짐:봐 주시겠어요'],
    ['s1e03-2', '아아가 메뉴에 없어요.', '확실'], ['s1e03-2', '아아가 뭐예요?', '빠짐:메뉴에 없는데요'], ['s1e03-2', '아아는 메뉴에 있는데요.', '보류'], ['s1e03-2', '아아는 메뉴에 없어.', '끝맺음'],
    ['s1e03-3', '아아 두 잔, 뜨아 한 잔 맞죠?', '확실'], ['s1e03-3', '아이스 아메리카노 두 잔이랑 뜨거운 거 한 잔 맞나요?', '확실'], ['s1e03-3', '아이스 아메리카노 세 잔, 뜨거운 아메리카노 한 잔 맞죠?', '보류'], ['s1e03-3', '아이스 아메리카노 두 잔, 뜨거운 아메리카노 한 잔 맞지?', '끝맺음'],
    ['s1e03-4', '죄송합니다. 조금만 기다려 주세요.', '확실'], ['s1e03-4', '잠시만 기다려요.', '확실'], ['s1e03-4', '잠깐만 기다려.', '끝맺음'], ['s1e03-4', '미안, 잠깐만 기다려 줘.', '끝맺음'], ['s1e03-4', '잠깐만 기다려 줘.', '끝맺음'],
    ['s1e03-5', '네, 바로 한 잔 더 드리겠습니다.', '확실'], ['s1e03-5', '네! 금방 한 잔 더 줄게요.', '확실'], ['s1e03-5', '응, 금방 한 잔 더 줄게.', '끝맺음'], ['s1e03-5', '네! 금방 한 잔 더 드릴게.', '끝맺음'], ['s1e03-5', '네! 금방 두 잔 더 드릴게요.', '보류'],
    ['s1e03-6', '커피 나왔어요. 맛있게 드세요.', '확실'], ['s1e03-6', '주문하신 커피 나오셨습니다. 맛있게 드세요.', '보류'], ['s1e03-6', '커피 나오셨습니다.', '빠짐:드세요'], ['s1e03-6', '커피 나왔어. 맛있게 먹어.', '끝맺음'],
    ['s1e03-7', '우리 엄마? 내 엄마는 아닌데.', '보류'], ['s1e03-7', '우리? 제 엄마는 아니잖아요.', '끝맺음'], ['s1e03-7', '우리? 내 엄마 맞아.', '보류'],
    ['s1e03-8', '고마워! 맛있게 먹을게.', '확실'], ['s1e03-8', '고마워요. 잘 먹을게요.', '끝맺음'], ['s1e03-8', '감사합니다. 잘 먹겠습니다.', '끝맺음'],
    ['s1e03-t1', '아이스 라테 하나 주세요. 얼음은 빼 주세요.', '보류'], ['s1e03-t1', '아이스 라테 줘. 얼음 조금만 넣어 줘.', '끝맺음'], ['s1e03-t1', '라테 줘.', '끝맺음'],
    ['s1e03-t2', '죄송하지만 제 가방 좀 봐 주실 수 있어요?', '보류'], ['s1e03-t2', '미안한데 내 자리 좀 봐 줘.', '끝맺음'], ['s1e03-t2', '잠깐 내 자리 좀 봐 줘.', '끝맺음'],
    ['s1e03-t3', '뜨거운 거 하실래요, 아이스 하실래요?', '확실'], ['s1e03-t3', '따뜻한 거 줄까, 차가운 거 줄까?', '보류'], ['s1e03-t3', '따뜻한 걸로 드릴까, 차가운 걸로 드릴까?', '끝맺음'],
    ['s1e03-t4', '교수님, 차 여기 있어요. 맛있게 드세요.', '확실'], ['s1e03-t4', '교수님, 차 나오셨습니다. 천천히 드세요.', '보류'], ['s1e03-t4', '교수님, 차 나왔어. 천천히 먹어.', '끝맺음'],
    ['s1e03-t5', '네, 내일은 제가 하겠습니다.', '확실'], ['s1e03-t5', '응, 내일은 내가 할게.', '끝맺음'], ['s1e03-t5', '아니요, 내일은 제가 못 해요.', '보류'],
    // 교차 검수 반영(ep0203 도우미, 12-04)
    ['s1e03-3', '뜨아 두 잔, 아아 한 잔 맞죠?', '보류'], ['s1e03-3', '아이스 라테 두 잔, 뜨거운 라테 한 잔 맞죠?', '보류'], ['s1e03-3', '아아 한 잔, 뜨아 두 잔 맞죠?', '보류'], ['s1e03-3', '아아 둘, 뜨아 하나 맞죠?', '확실'], ['s1e03-3', '아아 둘, 뜨아 하나요?', '보류'],
    ['s1e03-3', '아이스 두 잔, 따뜻한 거 한 잔 맞죠?', '확실'],
    ['s1e03-6', '주문하신 커피 준비되셨어요. 맛있게 드세요.', '보류'], ['s1e03-6', '커피 준비됐어요. 맛있게 드세요.', '확실'],
    ['s1e03-t4', '교수님, 차 준비되셨습니다. 천천히 드세요.', '보류'], ['s1e03-t4', '교수님, 차 준비됐습니다. 천천히 드세요.', '확실'],
    ['s1e03-1', '처음이 아니지만, 옆에서 좀 봐 주시겠어요?', '보류'], ['s1e03-1', '처음이라서 떨려요. 옆에서 좀 봐 주시겠어요?', '확실'],
    ['s1e03-2', '아아는 메뉴에 안 적혀 있어요.', '확실'], ['s1e03-2', '아아는 메뉴판에 안 적혀 있어요.', '확실'], ['s1e03-2', '아아는 메뉴판에 적혀 있어요.', '보류'],
    ['s1e03-4', '죄송하지만 제가 잠시만 기다려도 되겠어요?', '보류'], ['s1e03-4', '잠시만요!', '확실'], ['s1e03-4', '죄송합니다, 잠시만요.', '확실'],
    ['s1e03-5', '네, 금방 한 잔을 빼 드릴게요.', '보류'], ['s1e03-5', '네! 내일 한 잔 더 드릴게요.', '보류'], ['s1e03-5', '네, 바로 하나 더 드릴게요.', '확실'], ['s1e03-5', '네, 한 잔 더 드릴게요.', '확실'],
    ['s1e03-7', '우리? 너희 엄마는 아니잖아.', '보류'], ['s1e03-7', '우리? 내 엄마 아니잖아.', '확실'], ['s1e03-7', '우리 엄마? 내 엄마는 아니잖아.', '확실'],
    ['s1e03-t1', '아이스 라테 주세요. 얼음은 많이 넣어 주시겠어요?', '빠짐:적게'], ['s1e03-t1', '아이스 아메리카노 주세요. 얼음 조금만 넣어 주세요.', '보류'], ['s1e03-t1', '아이스 라테 하나 주세요. 얼음은 많이 넣어 주세요.', '빠짐:적게'], ['s1e03-t1', '아이스 라테 주세요. 얼음은 조금만 넣어 주세요.', '확실'],
    ['s1e03-t1', '아이스 라떼 하나 주세요. 얼음 적게 넣어 주세요.', '확실'],
    ['s1e03-t2', '죄송한데, 잠깐 제 자리에서 나가 주시겠어요?', '보류'], ['s1e03-t2', '죄송한데, 잠깐 그 사람 자리 좀 봐 주시겠어요?', '보류'], ['s1e03-t2', '죄송하지만 제 자리 좀 봐 주실 수 있어요?', '확실'], ['s1e03-t2', '저기요, 잠깐 제 자리 좀 맡아 주세요.', '확실'],
    ['s1e03-t3', '따뜻한 걸로 드릴게요. 차가운 건 저쪽이에요.', '보류'], ['s1e03-t3', '따뜻한 거 드릴까요, 차가운 거 드릴까요?', '확실'],
    ['s1e03-t5', '네, 모레는 제가 대신 할게요.', '보류'], ['s1e03-t5', '네, 내일은 다른 사람이 대신 하겠습니다.', '보류'], ['s1e03-t5', '네, 제가 대신 할게요.', '확실'],
    ['s1e03-2', '아아밖에 없어요.', '보류'], ['s1e03-2', '아아요? 메뉴에 없는데요.', '확실'], ['s1e03-2', '아아 없어요.', '확실'],
    ['s1e03-3', '아아 두 잔, 뜨아 한 잔 빼면 맞죠?', '보류'], ['s1e03-3', '아아 두 잔, 뜨아 한 잔 맞으시죠?', '확실'],
    ['s1e03-6', '주문하신 차 나왔습니다. 맛있게 드세요.', '보류'], ['s1e03-6', '주문하신 커피 나왔습니다.', '확실'], ['s1e03-6', '주문하신 아메리카노 나왔습니다. 맛있게 드세요.', '확실'],
    ['s1e03-t4', '교수님, 물 나왔습니다. 천천히 드세요.', '보류'], ['s1e03-t4', '차 드세요.', '확실'],
    ['s1e03-t1', '아이스 라테 주세요. 시럽은 조금만 넣어 주세요.', '보류'],
    ['s1e03-t3', '따뜻한 거하고 차가운 거 둘 다 드릴까요?', '보류'], ['s1e03-t3', '따뜻한 거랑 차가운 거 중에 뭐로 드릴까요?', '확실'],
    ['s1e03-t5', '네, 내일은 제가 취소할게요.', '보류'], ['s1e03-t5', '네, 내일은 제가 바꿔 드릴게요.', '확실'],
    ['s1e03-6', '주문하신 커피 여기 있습니다.', '확실'], ['s1e03-6', '커피 여기 있어.', '끝맺음'],
    // 3화 카본 1회차 뒤(12-05): 차를 빠뜨린 허용 변형을 빼고, 흔한 주문 · 부탁 표현을 더했다. 「줘요 · 봐 줘요」는 반말 「줘 · 봐 줘」에 끝맺음 노트를 주는 장치라 남긴다(채점 기준).
    ['s1e03-t4', '교수님, 여기 있습니다. 천천히 드세요.', '보류'], ['s1e03-t1', '아이스 카페라테 주세요. 얼음은 조금만 넣어 주시겠어요?', '확실'], ['s1e03-t1', '라테 아이스로 부탁드립니다. 얼음은 조금만 넣어 주세요.', '확실'],
    ['s1e03-t2', '죄송한데 잠깐 제 자리 좀 지켜 주실 수 있을까요?', '확실'],
    // 2회차 검수 뒤(12-05): 「제」 없이 「잠깐 자리 좀 봐 주세요」라고 해도 확실로 받는다. 남의 자리(「그 사람 · 친구 자리」)는 그대로 거른다.
    ['s1e03-t2', '잠깐 자리 좀 봐 주세요.', '확실'], ['s1e03-t2', '잠깐 친구 자리 좀 봐 주시겠어요?', '보류'],
    // 2회차 카본 뒤(12-05): 「준비됐습니다」는 표가 보류로 두는 사물 높임 「준비되셨습니다 · 나오셨습니다」와 0.8로 닮아 핵심 말에 넣지 않고 통째 허용 변형으로만 받는다.
    ['s1e03-t4', '교수님, 차 준비됐습니다. 맛있게 드세요.', '보류'],
  ],
  ep04: [
    ['s1e04-a2', '내가 늦으면 나 혼자 먼저 연습 시작할게.', '보류'],
    ['s1e04-a2', '제가 늦으면 나 혼자 먼저 연습 시작할게.', '보류'],
    ['s1e04-a2', '네가 조금 늦어도 나 혼자 먼저 연습 시작할게.', '확실'],
    ['s1e04-a2', '내가 늦게 오면 나 혼자 먼저 연습 시작할게.', '보류'],
    ['s1e04-a2', '내가 3시 15분까지 안 오면 나 혼자 먼저 연습 시작할게.', '보류'],
    ['s1e04-a2', '네가 늦으면 내가 혼자 먼저 연습 시작할게.', '확실'],
    ['s1e04-6', '만두 말고요. 밥 먹을 거예요. 그날도 진짜 먹고 싶었어요.', '보류'],
    ['s1e04-6', '만두말고요. 밥 먹을 거예요. 그날도 진짜 먹고 싶었어요.', '보류'],
    ['s1e04-a2', '네가 늦으면 나 혼자 먼저 연습 시작할게.', '확실'],
    ['s1e04-6', '만두 말고 밥 먹을 거예요. 그날도 진짜 먹고 싶었어요.', '보류'],
    ['s1e04-3', '선배, 그건 어떻게 하셨어요?', '보류'],
    ['s1e04-t3', '저는 금요일 오후가 괜찮아요. 그때 자료를 가져올게요?', '보류'],
    ['s1e04-1', '어젯밤부터 열이 있고 목이 따가워요.', '확실'], ['s1e04-1', '열이 많이 나요. 목이 아파요.', '확실'], ['s1e04-1', '어젯밤부터 열이 나고 목이 아파.', '끝맺음'], ['s1e04-1', '어젯밤부터 배가 아파요.', '보류'],
    ['s1e04-2', '기침은 없어요. 물 마실 때 목이 아파요.', '확실'], ['s1e04-2', '기침은 안 하는데 물 삼킬 때 목이 아파.', '끝맺음'], ['s1e04-2', '기침을 하고 물을 삼킬 때 목이 아파요.', '보류'],
    ['s1e04-3', '형, 그건 어떻게 아셨어요?', '확실'], ['s1e04-3', '선배, 그건 어떻게 알았어?', '끝맺음'], ['s1e04-3', '누나, 어떻게 알았어?', '끝맺음'],
    ['s1e04-4', '밥 못 먹으면 어떡해요?', '확실'], ['s1e04-4', '밥을 못 먹으면 어떻게 해?', '끝맺음'], ['s1e04-4', '밥 먹기 힘들면 어떻게 해요?', '보류'], ['s1e04-4', '밥을 먹으면 어떻게 해요?', '보류'],
    ['s1e04-5', '고마워, 하린아.', '확실'], ['s1e04-5', '하린아, 고마워.', '확실'], ['s1e04-5', '진짜 고마워요, 하린 씨.', '끝맺음'], ['s1e04-5', '진짜 감사합니다.', '끝맺음'],
    ['s1e04-6', '먹을래요! 그날도 먹고 싶었어요.', '확실'], ['s1e04-6', '네, 먹을 거예요!', '확실'], ['s1e04-6', '먹을 거야! 그날도 진짜 먹고 싶었어.', '끝맺음'], ['s1e04-6', '안 먹을 거예요.', '보류'],
    ['s1e04-a1', '월요일엔 병원 가야 돼. 목요일엔 시험 있어. 그러니까 내일 하자.', '확실'], ['s1e04-a1', '월요일엔 병원에 가야 하고 목요일엔 시험이 있어요. 그러니까 내일 해요.', '끝맺음'],
    ['s1e04-a2', '늦으면 나 혼자 먼저 시작할게.', '확실'], ['s1e04-a2', '늦으면 저 혼자 먼저 연습 시작할게요.', '끝맺음'],
    ['s1e04-a3', '아직은 모든 게 낯설지만 곧 익숙해지겠지', '끝맺음'],
    ['s1e04-t1', '아침부터 머리가 아파요. 그리고 좀 어지러워요.', '확실'], ['s1e04-t1', '아침부터 머리가 아프고 좀 어지러워.', '끝맺음'], ['s1e04-t1', '저녁부터 머리가 아프고 좀 어지러워요.', '빠짐:아침부터'],
    ['s1e04-t2', '목이 아파. 감기 걸려서 그래.', '확실'], ['s1e04-t2', '목이 좀 아파요. 감기에 걸려서 그래요.', '끝맺음'],
    ['s1e04-t3', '저는 금요일 오후가 좋아요. 그때 자료를 가져올게요.', '확실'], ['s1e04-t3', '나는 금요일 오후가 괜찮아. 그때 자료 가져올게.', '끝맺음'],
    ['s1e04-t4', '어제 빠졌으니까 오늘 정리는 제가 할게요.', '확실'], ['s1e04-t4', '어제 빠진 만큼 오늘 정리는 내가 다 할게.', '끝맺음'],
    ['s1e04-t5', '이 약, 식후에 먹어요?', '확실'], ['s1e04-t5', '이 약은 밥 먹고 먹어야 해?', '끝맺음'],
    // 교차 검수 반영(ep0405 도우미, 12-04)
    ['s1e04-1', '오늘 아침부터 열이 나고 목이 아파요.', '보류'], ['s1e04-1', '어젯밤까지 열이 나고 목이 아파요.', '보류'], ['s1e04-1', '어젯밤부터 콧물이 나고 목이 아파요.', '보류'], ['s1e04-1', '열나고 목 아파요.', '확실'], ['s1e04-1', '네, 어제부터 열이 좀 나고 목이 아파요.', '확실'],
    ['s1e04-2', '기침은 안 하는데 물을 삼킬 때 목이 안 아파요.', '보류'], ['s1e04-2', '기침은 하는데, 물을 삼킬 때 목이 안 아파요.', '보류'], ['s1e04-2', '재채기는 안 하는데, 물을 삼킬 때 목이 아파요.', '보류'], ['s1e04-2', '기침은 안 하는데 삼킬 때 아파요.', '확실'],
    ['s1e04-2', '아니요, 기침은 안 해요. 물을 마실 때 목이 아파요.', '확실'], ['s1e04-2', '아니요, 목만 아파요.', '보류'],
    ['s1e04-3', '선배, 뭘 보고 알았어?', '끝맺음'], ['s1e04-3', '선배, 저는 몰랐어요.', '보류'], ['s1e04-3', '선배, 뭘 보고 아셨어요?', '확실'], ['s1e04-3', '선배님, 그걸 어떻게 아세요?', '확실'],
    ['s1e04-4', '약을 못 먹으면 어떻게 해요?', '보류'], ['s1e04-4', '밥을 못 먹으면 약은?', '끝맺음'], ['s1e04-4', '밥을 못 먹으면 약은요?', '확실'], ['s1e04-4', '식사를 못 하면 어떻게 해요?', '확실'], ['s1e04-4', '밥을 못 먹으면 어떡하죠?', '확실'],
    ['s1e04-a1', '월요일엔 병원에 가야 하고 목요일엔 시험이 있어. 그러니까 금요일에 하자.', '보류'], ['s1e04-a1', '월요일엔 병원에 가야 하고 목요일엔 시험이 있어. 그러니까 내일모레 하자.', '보류'], ['s1e04-a1', '월요일엔 병원에 가야 해. 그러니까 내일 하자.', '보류'],
    ['s1e04-a1', '월요일은 병원, 목요일은 시험이야. 내일 하자.', '확실'], ['s1e04-a1', '월요일엔 병원에 가야 하고 목요일엔 시험이 있어. 그러니까 내일 할래?', '확실'],
    ['s1e04-a2', '늦으면 다른 친구랑 먼저 연습 시작할게.', '보류'], ['s1e04-a2', '일찍 오면 나 혼자 먼저 연습 시작할게.', '보류'], ['s1e04-a2', '늦으면 나 혼자 먼저 연습 그만할게.', '보류'], ['s1e04-a2', '네가 늦게 오면 나 혼자 시작할게.', '확실'],
    ['s1e04-a2', '늦으면 내가 먼저 연습할게.', '확실'],
    ['s1e04-5', '진짜 고마워요 하린아', '끝맺음'], ['s1e04-5', '진짜 고마워요, 하린아. 내일 봐.', '끝맺음'], ['s1e04-5', '진짜 고마워, 하린아. 모레 봐.', '보류'], ['s1e04-5', '진짜 고마워 하린아', '확실'], ['s1e04-5', '고마워!', '확실'],
    ['s1e04-5', '하린아, 정말 고마워. 내일 봐.', '확실'],
    ['s1e04-a3', '아직은 모든 게 익숙하지만, 곧 익숙해지겠죠.', '보류'], ['s1e04-a3', '아직은 모든 게 낯설지만, 곧 어색해지겠죠.', '보류'], ['s1e04-a3', '아직은 낯설지만, 곧 적응할 거예요.', '확실'], ['s1e04-a3', '아직은 모든 게 어색하지만, 곧 익숙해지겠죠.', '확실'],
    ['s1e04-6', '괜찮아요! 그날은 진짜 먹고 싶었어요.', '보류'], ['s1e04-6', '먹을 거예요! 그날은 진짜 먹기 싫었어요.', '보류'], ['s1e04-6', '말 거예요!', '보류'], ['s1e04-6', '먹을 거예요!', '확실'], ['s1e04-6', '네, 좋아요!', '확실'], ['s1e04-6', '네, 먹을게요!', '확실'],
    ['s1e04-6', '저도 먹을래요!', '보류'],
    ['s1e04-t1', '아침부터 허리가 아프고 좀 어지러워요.', '보류'], ['s1e04-t1', '어제부터 머리가 아프고 좀 어지러워요.', '보류'], ['s1e04-t1', '아침부터 두통이 있어요. 좀 어지러워요.', '확실'],
    ['s1e04-t2', '턱이 좀 아파. 감기에 걸려서 그래.', '보류'], ['s1e04-t2', '목이 좀 아파. 독감에 걸려서 그래.', '보류'], ['s1e04-t2', '감기 걸렸어. 그래서 목이 아파.', '확실'],
    ['s1e04-t3', '저는 금요일 오전이 괜찮아요. 그때 자료를 가져올게요.', '보류'], ['s1e04-t3', '저는 금요일 오후가 괜찮아요. 그때 간식을 가져올게요.', '보류'], ['s1e04-t3', '저는 금요일 오후가 괜찮아요. 그때 자료를 가져가세요.', '보류'], ['s1e04-t3', '금요일 오후 괜찮아요. 자료는 제가 가져갈게요.', '확실'],
    ['s1e04-t4', '어제 빠진 만큼 오늘 정리는 다른 조원이 할 거예요.', '보류'], ['s1e04-t4', '어제 빠진 만큼 내일 정리는 제가 다 할게요.', '보류'], ['s1e04-t4', '어제 빠졌으니까 오늘 정리는 저 혼자 할게요.', '확실'],
    ['s1e04-t5', '이 약은 밥 먹기 전에 먹어야 해요?', '보류'], ['s1e04-t5', '이 약은 식전에 먹어요?', '보류'], ['s1e04-t5', '이 약은 밥 먹고 나서 먹어야 돼요?', '확실'], ['s1e04-t5', '이 약 밥 먹은 다음에 먹어요?', '확실'],
    ['s1e04-1', '그제 밤부터 열이 나고 목이 아파요.', '보류'], ['s1e04-1', '어제부터 열이 나고 목이 아파요.', '확실'],
    ['s1e04-2', '기침은 없고 목이 아파요. 물을 삼킬 때는 안 아파요.', '보류'], ['s1e04-2', '기침은 안 해요. 물을 마시면 목이 아파요.', '보류'],
    ['s1e04-a1', '목요일엔 병원에 가야 하고 월요일엔 시험이 있어. 그러니까 내일 하자.', '보류'],
    ['s1e04-a2', '3시 15분까지 안 오면 나 혼자 먼저 연습 시작할게.', '확실'],
    ['s1e04-a3', '아직은 모든 게 낯설지만, 몇 년은 지나야 익숙해지겠죠.', '보류'],
    ['s1e04-t1', '어제부터 머리가 아프고 어지러워요. 아침은 먹었어요.', '보류'], ['s1e04-t1', '오늘 아침부터 머리가 아프고 어지러워요.', '확실'],
    ['s1e04-t2', '목이 좀 아파. 친구가 감기에 걸려서 그래.', '보류'], ['s1e04-t2', '감기에 걸려서 목이 좀 아파.', '확실'],
    ['s1e04-t3', '금요일에 자료를 가져올게요. 모임은 목요일 오후가 괜찮아요.', '보류'],
    ['s1e04-t4', '사흘 전에 빠진 만큼 오늘 정리는 제가 다 할게요.', '보류'], ['s1e04-t4', '오늘 정리는 제가 다 할게요.', '보류'],
    ['s1e04-t5', '밥 먹고요?', '확실'], ['s1e04-t5', '식후예요?', '확실'], ['s1e04-t5', '이 약은 식전에 먹어요? 밥 먹은 뒤에 먹는 건 아니죠?', '보류'],
    // 4화 1회차 카본 검수 뒤(12-05): 처음 보는 대사는 금요일 오후가 괜찮다는 말과 어제 빠진 까닭이 있어야 확실하다. 「게요 · 먹고 먹어야 · 아파 감」 조각은 그대로 거른다.
    ['s1e04-2', '기침은 안 합니다. 물을 삼킬 때 목이 아픕니다.', '확실'], ['s1e04-a3', '아직은 모든 게 낯설지만, 머지않아 익숙해지겠죠.', '확실'],
    ['s1e04-t3', '저는 금요일 오후는 바빠서 토요일이 괜찮아요. 그때 자료를 가져올게요.', '보류'], ['s1e04-t3', '금요일 오후에 시간 괜찮아요. 자료는 제가 가져갈게요.', '확실'], ['s1e04-t3', '저는 금요일 오후 좋습니다. 그때 자료 가지고 오겠습니다.', '확실'],
    ['s1e04-t4', '오늘 정리는 제가 할게요.', '보류'], ['s1e04-t4', '어제 빠진 만큼 제가 오늘 정리 다 할게요.', '확실'],
    ['s1e04-t5', '식후인가요?', '확실'], ['s1e04-t5', '이 약은 식사 후에 복용해야 하나요?', '확실'], ['s1e04-t5', '이 약은 식전에 복용해야 하나요?', '보류'], ['s1e04-t5', '이 약 먹고 밥 먹어야 해요?', '보류'],
    // 2회차 검수 뒤(12-05): 「가져올 거예요 · 오후에 시간 있어요」를 받고, 약속 꼴 핵심 말의 「거예요」를 「가져올 거예요」처럼 길게 바꿔 「좋을 거예요 … 가져가세요」를 거른다. 「밥 먹은 후에」도 받는다.
    ['s1e04-t3', '저는 금요일 오후가 괜찮아요. 그때 자료를 가져올 거예요.', '확실'], ['s1e04-t3', '저는 금요일 오후에 시간 있어요. 자료는 제가 가져올게요.', '확실'], ['s1e04-t3', '금요일 오후가 좋을 거예요. 그때 자료를 가져가세요.', '보류'],
    ['s1e04-t5', '밥 먹은 후에 먹어요?', '확실'], ['s1e04-t5', '이 약은 밥 먹기 전에 먹어야 해요?', '보류'],
    // 2회차 카본 뒤(12-05): 정리를 남에게 미루는 「선배가 할 거예요」와 어제도 했다는 말을 거르려고 「할 거예요」를 빼고 「빠진」을 핵심 말로 더했다. 감기 줄은 해요체 장치로 「감기에 걸렸어」 같은 반말 끝을 확실로 받고, 「너 감기 걸렸어?」는 그대로 거른다.
    ['s1e04-t4', '어제 제가 빠져서 오늘 정리는 선배가 할 거예요.', '보류'], ['s1e04-t4', '어제도 제가 다 했고 오늘 정리도 제가 다 할게요.', '보류'], ['s1e04-t4', '어제 못 나와서 죄송해요. 오늘 정리는 제가 맡을게요.', '확실'],
    ['s1e04-t2', '목이 좀 아파. 감기에 걸렸어.', '확실'], ['s1e04-t2', '감기 때문에 목이 좀 아파.', '확실'], ['s1e04-t2', '목이 좀 아파. 너 감기 걸렸어?', '보류'],
    // 재오디션 물음 벌 2~4(12-10).
    ['s1e04-a1-b2', '그럼 내일 할래? 나도 목이 아파서 쉬어야 해.', '확실'], ['s1e04-a1-b2', '그럼 내일 해요. 저도 목소리를 아껴야 해요.', '끝맺음'], ['s1e04-a1-b2', '그럼 오늘 하자. 나는 목소리가 괜찮아.', '보류'],
    ['s1e04-a2-b2', '그럼 제가 먼저 가서 연습실 잡아 둘게요.', '끝맺음'], ['s1e04-a2-b2', '그럼 네가 먼저 가서 연습실 잡아 줘.', '보류'],
    ['s1e04-a1-b3', '그럼 내일 오후에 만나자. 나도 오후가 편해.', '확실'], ['s1e04-a1-b3', '내일 오후 어때요? 저도 오후가 편해요.', '끝맺음'], ['s1e04-a1-b3', '그럼 내일 아침 어때? 나는 아침이 편해.', '보류'],
    ['s1e04-a2-b3', '바로 시작해요. 대사는 미리 외울게요.', '끝맺음'], ['s1e04-a2-b3', '그럼 천천히 시작하자. 대사는 나중에 외울게.', '보류'],
    ['s1e04-a1-b4', '내일 수업 끝나고 만나자. 주말 전에 끝내자.', '확실'], ['s1e04-a1-b4', '내일 수업 끝나고 어때요? 주말 전에 끝내요.', '끝맺음'], ['s1e04-a1-b4', '그럼 주말에 만나자.', '보류'],
    ['s1e04-a2-b4', '그럼 내일 오래 하자. 밥은 꼭 먹자.', '확실'], ['s1e04-a2-b4', '그럼 내일 길게 해요. 밥은 꼭 먹어요.', '끝맺음'], ['s1e04-a2-b4', '그럼 내일 짧게 하자. 밥은 안 먹자.', '보류'],
  ],
  ep05: [
    ['s1e05-5', '오후 다섯 시 공연 표 맞죠? 이쪽은 출구예요. 저쪽 문으로 들어가세요.', '보류'],
    ['s1e05-t3', '저는 이 포스터가 덜 좋아요. 글씨가 커서 멀리서도 잘 보여요.', '보류'],
    ['s1e05-a2', '글로는 자연스러워요 근데 진짜 유학생은 짧게 말해 내가 해 봐서 알아', '끝맺음'],
    ['s1e05-t3', '저는 이 포스터가 더 좋아요. 글씨가 커서 멀리서도 잘 보이니까.', '끝맺음'],
    ['s1e05-1', '처음이에요. 고향에서는 친구들이랑 자주 갔어요.', '확실'], ['s1e05-1', '한국 노래방은 처음입니다. 고향에서는 가 본 적이 있어요.', '확실'], ['s1e05-1', '한국 노래방은 처음이야. 고향에서는 친구들이랑 가 봤어.', '끝맺음'], ['s1e05-1', '한국 노래방은 처음이에요. 고향에서는 한 번도 안 가 봤어요.', '보류'],
    ['s1e05-2', '비가 와도 연기를 한다고 생각했어요.', '확실'], ['s1e05-2', '아, 나는 비가 와도 연기를 하는 줄 알았어.', '끝맺음'], ['s1e05-2', '아, 비가 와서 연기를 안 하는 줄 알았어요.', '보류'],
    ['s1e05-3', '고향에서 명절 때 먹는 음식이에요. 맛보세요.', '확실'], ['s1e05-3', '제 고향에서 명절에 먹는 음식이에요. 한번 먹어 봐요.', '확실'], ['s1e05-3', '우리 고향에서 명절에 먹는 음식이야. 한번 먹어 봐.', '끝맺음'], ['s1e05-3', '제 고향에서 명절에 다 같이 만들어 먹는 음식이에요.', '보류'],
    ['s1e05-4', '서하 선배, 도와주셔서 감사해요.', '확실'], ['s1e05-4', '선배 덕분에 장부도 딱 맞았어. 고마워!', '끝맺음'],
    ['s1e05-5', '다섯 시 공연 맞으시죠? 이쪽으로 들어가세요.', '확실'], ['s1e05-5', '다섯 시 표 맞지? 이쪽 문으로 들어가면 돼.', '끝맺음'], ['s1e05-5', '여덟 시 공연 표 맞죠? 이쪽 문으로 들어가시면 돼요.', '보류'],
    ['s1e05-6', '저쪽에 있어요. 제가 안내해 드리겠습니다.', '확실'], ['s1e05-6', '엘리베이터는 저쪽 끝에 있어. 내가 데려다줄게.', '끝맺음'], ['s1e05-6', '엘리베이터는 저쪽 끝에 있어요. 제가 데려다줄게요.', '보류'],
    ['s1e05-6', '엘리베이터는 저쪽 끝에 있어요. 제가 데려다 드릴게요.', '보류'], ['s1e05-6', '엘리베이터는 저쪽 끝에 있어요. 제가 데려다드릴게요.', '보류'], // 어르신께는 「모셔다」가 이 줄의 목표다
    // 5화 후보 셋(7화 · 8화 슬롯 줄이 그대로 다시 쓴다). 도시, 수단, 대상, 이어 주는 말을 바꾼 답은 확실이 아니다.
    ['s1e05-a3', '아직 잘 몰라요. 그래서 매일 재밌어요.', '확실'], ['s1e05-a3', '아직 잘 몰라요. 그래도 매일 재밌어요.', '보류'],
    ['s1e05-a3#1', '아직 잘 몰라서 매일 재밌어요.', '확실'], ['s1e05-a3#1', '아직 잘 몰라요. 그래서 날마다 재미있어요.', '확실'],
    ['s1e05-a3#1', '아직 잘 몰라요. 그래도 매일 재밌어요.', '보류'], ['s1e05-a3#1', '아직 잘 몰라요. 그래서 가끔만 재밌어요.', '보류'],
    ['s1e05-a3#1', '아직 잘 알아요. 그래서 매일 재밌어요.', '보류'], ['s1e05-a3#1', '아직 잘 몰라요. 그래서 매일 재미없어요.', '보류'],
    ['s1e05-a3#2', '아직 서툴러요. 그래도 어제보다 오늘이 나아요.', '확실'], ['s1e05-a3#2', '아직 서툴지만 어제보다 오늘이 나아요.', '확실'], ['s1e05-a3#2', '아직 서툴러요. 그런데 어제보다 오늘이 더 좋아요.', '확실'],
    ['s1e05-a3#2', '아직 서툴러요. 그래서 어제보다 오늘이 나아요.', '보류'], ['s1e05-a3#2', '아직 서툴러요. 그래도 오늘보다 어제가 나아요.', '보류'], ['s1e05-a3#2', '아직 서툴러요. 그래도 어제보다 오늘이 안 나아요.', '보류'],
    ['s1e05-a3#3', '길을 자주 잃어요. 그래서 매일 새 길을 알게 돼요.', '확실'], ['s1e05-a3#3', '길을 자주 잃어서 매일 새 길을 알게 돼요.', '확실'], ['s1e05-a3#3', '길을 자주 잃어요. 그래서 매일 새로운 길을 알게 돼요.', '확실'],
    ['s1e05-a3#3', '길을 자주 잃어요. 그래도 매일 새 길을 알게 돼요.', '보류'], ['s1e05-a3#3', '길을 자주 잃어요. 그래서 매일 새 친구를 알게 돼요.', '보류'], ['s1e05-a3#3', '길을 자주 잃어요. 그래서 매일 새 길을 몰라요.', '보류'],
    ['s1e05-a3#1', '아직 잘 몰라요. 하지만 오늘만 재밌어요.', '빠짐:그래서'], ['s1e05-a3#2', '아직 익숙하지 않아요. 그래도 어제보다 오늘이 나아요.', '확실'], ['s1e05-a3#3', '길을 자주 잃어요. 그래서 매일 새 사람을 알게 돼요.', '보류'],
    ['s1e05-a1', '이 대사가 좀 이상해요. 제가 쓰는 말로 고치고 싶어요.', '확실'], ['s1e05-a1', '유학생 대사가 좀 어색해. 내가 실제로 쓰는 말로 바꾸고 싶어.', '끝맺음'],
    ['s1e05-a2', '글로는 자연스러워. 그런데 진짜 유학생은 짧게 말해. 내가 해 봤거든.', '보류'], ['s1e05-a2', '글로는 자연스러워요. 근데 진짜 유학생은 짧게 말해요. 제가 해 봐서 알아요.', '끝맺음'],
    ['s1e05-a3', '아직 잘 몰라. 그래서 매일 재밌어.', '끝맺음'],
    ['s1e05-t1', '지난 주말에 고궁에 다녀왔어요. 생각보다 넓었어요.', '확실'], ['s1e05-t1', '지난 주말에 처음으로 고궁에 가 봤어. 생각보다 훨씬 넓었어.', '끝맺음'],
    ['s1e05-t2', '쭉 가시면 오른쪽에 지하철역이 있어요.', '확실'], ['s1e05-t2', '이 길로 쭉 가면 오른쪽에 지하철역이 보여.', '끝맺음'],
    ['s1e05-t3', '이 포스터가 마음에 들어요. 글씨가 커서 잘 보여요.', '확실'], ['s1e05-t3', '나는 이 포스터가 더 좋아. 글씨가 커서 멀리서도 잘 보여.', '끝맺음'], ['s1e05-t3', '저는 이 포스터가 더 좋아요. 글씨가 작아서 멀리서는 잘 안 보여요.', '빠짐:커서'],
    ['s1e05-t4', '고향에서는 버스를 타고 다녔어요. 서울에서는 지하철을 타요.', '확실'], ['s1e05-t4', '고향에서는 매일 버스를 탔어. 서울에서는 지하철을 더 자주 타.', '끝맺음'],
    ['s1e05-t5', '도와주셔서 고맙습니다. 덕분에 잘 끝났어요.', '확실'], ['s1e05-t5', '오늘 도와줘서 고마워. 덕분에 잘 끝났어.', '끝맺음'],
    // 교차 검수 반영(ep0405 도우미, 12-04)
    ['s1e05-1', '고향 노래방은 처음이에요. 한국에서는 친구들이랑 가 봤어요.', '보류'], ['s1e05-1', '한국 노래방은 처음이에요. 서울에서는 친구들이랑 가 봤어요.', '보류'], ['s1e05-1', '한국 찜질방은 처음이에요. 고향에서는 친구들이랑 가 봤어요.', '보류'],
    ['s1e05-1', '한국에서는 처음이에요. 베트남에서는 자주 갔어요.', '확실'], ['s1e05-1', '고향에서는 가 봤어요. 한국 노래방은 처음이에요.', '확실'],
    ['s1e05-a1', '한국인 대사가 조금 어색해요. 제가 실제로 쓰는 말로 바꾸고 싶어요.', '보류'], ['s1e05-a1', '유학생 대사가 조금 어색해요. 하린이 실제로 쓰는 말로 바꾸고 싶어요.', '보류'], ['s1e05-a1', '유학생 대사가 조금 어색해요. 제가 실제로 쓰는 말은 바꾸고 싶어요.', '보류'],
    ['s1e05-a1', '유학생 대사가 좀 딱딱해요. 제 말로 바꾸고 싶어요.', '확실'],
    ['s1e05-a2', '글로는 자연스러워. 근데 진짜 유학생은 짧게 말해. 하린이가 해 봐서 알아.', '보류'], ['s1e05-a2', '글로는 어색해. 근데 진짜 유학생은 짧게 말해. 내가 해 봐서 알아.', '보류'], ['s1e05-a2', '자연스러워. 근데 유학생은 짧게 말해. 나도 해 봐서 알아.', '확실'],
    ['s1e05-2', '비가 오면 행사를 연기하는 줄 알았어요.', '보류'], ['s1e05-2', '아, 저는 눈이 와도 연기를 하는 줄 알았어요.', '보류'], ['s1e05-2', '비가 오는데도 연기를 하는 줄 알았어요.', '확실'], ['s1e05-2', '비가 와도 연기 특강을 하는 줄 알았어요.', '확실'],
    ['s1e05-3', '한국에서 명절에 다 같이 만들어 먹는 음식이에요. 한번 드셔 보세요.', '보류'], ['s1e05-3', '제 고향에서 명절에 혼자 만들어 먹는 음식이에요. 한번 드셔 보세요.', '보류'], ['s1e05-3', '몽골에서 명절에 같이 만들어 먹는 음식이에요. 한번 드셔 보세요.', '확실'],
    ['s1e05-3', '제 고향에서 명절에 만들어 먹는 음식이에요. 한번 드셔 보세요.', '확실'],
    ['s1e05-4', '제 덕분에 장부도 딱 맞았어요. 감사합니다!', '보류'], ['s1e05-4', '선배 덕분에 장부도 다 틀렸어요. 감사합니다!', '보류'], ['s1e05-4', '도움 많이 받았어요. 정말 감사드립니다.', '확실'], ['s1e05-4', '선배 덕분에 딱 맞았어요. 감사합니다.', '확실'],
    ['s1e05-5', '오전 다섯 시 공연 표 맞죠? 이쪽 문으로 들어가시면 돼요.', '보류'], ['s1e05-5', '다섯 시 공연 표 맞죠? 저쪽 문으로 들어가시면 돼요.', '보류'], ['s1e05-5', '오후 다섯 시 공연 표 맞죠? 저쪽 문으로 들어가시면 돼요.', '보류'],
    ['s1e05-5', '오후 다섯 시 공연 표 맞죠? 이쪽 문으로 나가시면 돼요.', '보류'], ['s1e05-5', '오후 5시 공연 표 맞죠? 이 문으로 들어가시면 됩니다.', '확실'], ['s1e05-5', '오후 다섯 시 표 맞으시죠? 이쪽으로 들어가세요.', '확실'],
    ['s1e05-6', '엘리베이터는 이쪽 끝에 있어요. 제가 모셔다 드릴게요.', '보류'], ['s1e05-6', '계단은 저쪽 끝에 있어요. 제가 모셔다 드릴게요.', '보류'], ['s1e05-6', '엘리베이터는 저쪽에 있어요. 제가 같이 가 드릴게요.', '확실'], ['s1e05-6', '엘리베이터는 저기 있어요. 제가 모셔다 드릴게요.', '확실'],
    ['s1e05-6', '엘리베이터는 저쪽 끝에 있어요. 같이 가실까요?', '확실'],
    ['s1e05-t1', '지난달에 처음으로 고궁에 가 봤어요. 생각보다 훨씬 넓었어요.', '보류'], ['s1e05-t1', '다음 주말에 처음으로 고궁에 가 봤어요. 생각보다 훨씬 넓었어요.', '보류'], ['s1e05-t1', '저번 주말에 처음으로 고궁에 가 봤어요. 생각보다 넓었어요.', '확실'],
    ['s1e05-t2', '이 길로 쭉 가시면 왼쪽에 지하철역이 보여요.', '보류'], ['s1e05-t2', '이 길로 쭉 가시면 오른쪽에 편의점이 보여요.', '보류'], ['s1e05-t2', '이 길로 쭉 가시면 오른편에 전철역이 있어요.', '확실'],
    ['s1e05-t3', '저는 이 포스터가 더 좋아요. 글씨가 커도 가까이서만 잘 보여요.', '보류'], ['s1e05-t3', '저는 이 포스터가 더 좋아요. 그림이 커서 멀리서도 잘 보여요.', '보류'], ['s1e05-t3', '저는 이 포스터가 더 마음에 들어요. 글씨가 커서 멀리서도 보여요.', '확실'],
    ['s1e05-t4', '서울에서는 매일 버스를 탔어요. 고향에서는 지하철을 더 자주 타요.', '보류'], ['s1e05-t4', '고향에서는 매일 버스를 탔어요. 서울에서는 지하철을 가끔만 타요.', '보류'], ['s1e05-t4', '고향에서는 버스를 타고 다녔어요. 서울에서는 지하철을 더 많이 타요.', '확실'],
    ['s1e05-t5', '오늘 도와주셔서 감사합니다. 덕분에 일이 엉망이 됐어요.', '보류'], ['s1e05-t5', '오늘 도와주셔서 감사합니다. 덕분에 늦게 끝났어요.', '보류'], ['s1e05-t5', '선배님, 오늘 도와주셔서 고맙습니다. 덕분에 잘 마쳤어요.', '확실'],
    ['s1e05-1', '여긴 처음이에요. 고향 말고 서울에서 가 봤어요.', '보류'],
    ['s1e05-a1', '유학생 대사가 조금 어색해요. 제가 하린이 자주 쓰는 말로 바꾸고 싶어요.', '보류'],
    ['s1e05-a2', '글로는 부자연스러워. 근데 진짜 유학생은 짧게 말해. 내가 해 봐서 알아.', '보류'],
    ['s1e05-a3#2', '아직 서툴러요. 그래도 어제보다 내일이 나아요.', '보류'], ['s1e05-a3#2', '아직 서툴러요. 그래도 어제보다 오늘이 덜 좋아요.', '보류'], ['s1e05-a3#2', '아직 서툴러요. 그래도 어제보다 오늘이 더 좋아요.', '확실'],
    ['s1e05-a3#3', '길을 자주 잃어요. 그래서 가끔 새 길을 알게 돼요.', '보류'], ['s1e05-a3#3', '길을 자주 잃어서 날마다 새 길을 알게 돼요.', '확실'],
    ['s1e05-2', '비가 와도 연기를 미루는 줄 알았어요.', '보류'],
    ['s1e05-3', '고향 설 음식이에요. 드세요.', '확실'],
    ['s1e05-4', '선배 덕분에 장부가 틀렸어요. 도와주셔서 감사합니다!', '보류'], ['s1e05-4', '도와주셔서 감사합니다.', '확실'],
    ['s1e05-5', '다섯 시 표죠? 이쪽이에요.', '확실'],
    ['s1e05-6', '화장실은 저쪽 끝에 있어요. 엘리베이터는 이쪽이에요. 제가 모셔다 드릴게요.', '보류'],
    ['s1e05-t1', '지난 화요일에 처음으로 고궁에 가 봤어요. 이번 주말에 다시 가요. 생각보다 넓었어요.', '보류'],
    ['s1e05-t2', '이 길로 쭉 가시면 오른쪽에 편의점이 보여요. 지하철역은 왼쪽에 있어요.', '보류'], ['s1e05-t2', '쭉 가면 오른쪽이에요.', '확실'],
    ['s1e05-t3', '저는 이 포스터가 더 좋아요. 글씨가 커도 멀리서는 흐려요. 가까이서만 잘 보여요.', '보류'],
    ['s1e05-t4', '서울에서는 버스를 탔어요. 요즘 서울에서는 지하철을 더 자주 타요.', '보류'],
    // 12-05 명세 검수: 처음 보는 대사의 뜻 카드는 고마움과 「덕분에 잘 끝났다」 둘이라, 고마움만 짧게 말하면 길이 노트 없이 보류다.
    ['s1e05-t5', '도와줘서 고마워요.', '보류'], ['s1e05-t5', '선배님, 고마워요', '보류'],
    // 2회차 검수 뒤(12-05): 「딱딱해요 · 부자연스러워요」를 빼서 받아 적기가 「딱딱해서.」로 끊어도 끝맺음 노트를 주지 않는다. 아홉 음절의 맞는 대답에 길이 노트를 주지 않고, 「버스로 학교에 다녔어요 · 지금은 지하철」을 받는다.
    ['s1e05-a1', '유학생 대사가 좀 딱딱해서. 제가 실제로 쓰는 말로 바꾸고 싶어요.', '확실'], ['s1e05-t1', '고궁에 처음 가 봤어요.', '보류'], ['s1e05-t1', '고궁에 갔어요.', '짧음'],
    ['s1e05-t4', '고향에서는 버스로 학교에 다녔어요. 서울에서는 지하철을 자주 타요.', '확실'], ['s1e05-t4', '고향에서는 버스를 탔어요. 지금은 지하철을 자주 타요.', '확실'],
    // 3회차 검수 뒤(12-05): 일곱 음절의 맞는 대답 「제 말로 바꿀래요」에 길이 노트를 주지 않는다. 주말을 수식하는 말이 없는 과거 경험과 「다음 주말」을 구분한다.
    ['s1e05-a1', '제 말로 바꿀래요.', '보류'], ['s1e05-a1', '바꾸고 싶어요.', '짧음'], ['s1e05-t1', '주말에 경복궁에 갔어요. 생각보다 넓었어요.', '확실'],
    // 5화 2회차 카본 뒤(12-05): 길을 일러 주는 줄의 「오른쪽에 지하철역」을 「오른쪽에 지하」로 줄여, 오른쪽을 가는 길에만 쓰고 역은 왼쪽이라 한 말을 거른다.
    ['s1e05-t2', '오른쪽으로 쭉 가시면 왼쪽에 지하철역이 보여요.', '보류'], ['s1e05-t2', '이 길로 쭉 가면 오른쪽에 지하철이 있어요.', '확실'],
    // 2회차 판정 뒤(12-05): 축제 뒤 선배에게 하는 감사에 과거형 감사와 「선배님 덕분에」를 핵심 말로 받는다.
    ['s1e05-t5', '감사합니다. 선배님 덕분에 축제가 잘 끝났어요.', '확실'], ['s1e05-t5', '선배님 덕분에 망쳤어요. 감사합니다.', '보류'],
    // 12-08 그룹 합류(설계 6절 · 3-5): 국제처의 출석 약속과 방 첫 대화. 방 줄은 칸 항목 id로 걸고, 호칭은 부르는 말 검사가 따로 본다.
    ['s1e05-7', '네, 수업은 절대 빠지지 않겠습니다.', '확실'], ['s1e05-7', '네, 수업은 꼭 지키겠습니다.', '보류'], ['s1e05-7', '네, 수업은 절대 안 빠질게.', '끝맺음'], ['s1e05-7', '네.', '짧음'],
    ['s1e05-8:idol.eonni.rivet', '언니, 잘 부탁드려요! 내일 3시에 갈게요.', '확실'], ['s1e05-8:idol.eonni.rivet', '언니, 내일 세 시에 갈게.', '끝맺음'],
    ['s1e05-8:idol.eonni.rivet', '형, 잘 부탁드려요! 내일 3시에 갈게요.', '틀린호칭:형'], ['s1e05-8:idol.eonni.rivet', '잘 부탁드려요! 내일 3시에 갈게요.', '호칭없음'],
    ['s1e05-9:idol.eonni.rivet', '좋아, 우리 말 놓자!', '확실'], ['s1e05-9:idol.eonni.rivet', '좋아요, 우리 말 놓아요.', '끝맺음'], ['s1e05-9:idol.eonni.rivet', '언니, 우리 말 놓자!', '틀린호칭:언니'], ['s1e05-9:idol.eonni.rivet', '좋아!', '짧음'],
    ['s1e05-10:idol.eonni.rivet', '언니, 내일 대본 제대로 읽어 올게요.', '확실'], ['s1e05-10:idol.eonni.rivet', '언니, 내일 대본 제대로 읽어 올게.', '끝맺음'], ['s1e05-10:idol.hyeong.noctin', '언니, 내일 대본 제대로 읽어 올게요.', '틀린호칭:언니'],
    ['s1e05-11:idol.eonni.rivet', '언니, 좋아요. 내일 연습 끝나고 같이 맞춰 볼까요?', '확실'], ['s1e05-11:idol.eonni.rivet', '언니, 좋아. 내일 연습 끝나고 같이 맞춰 볼까?', '끝맺음'], ['s1e05-11:idol.hyeong.noctin', '좋아요. 내일 연습 끝나고 같이 맞춰 볼까요?', '호칭없음'],
  ],
  ep06: [
    ['s1e06-t4', '같이 영화 볼래? 과자는 내가 사 올게.', '확실'],
    ['s1e06-t4', '같이 영화 보자. 과자는 내가 살게.', '확실'],
    ['s1e06-t4', '내일 같이 영화 보자. 과자는 내가 살게.', '보류'],
    ['s1e06-t4', '주말에 같이 영화 볼래? 과자는 내가 사 올게.', '보류'],
    ['s1e06-t4', '같이 영화 볼래? 과자는 네가 사 올래?', '보류'],
    ['s1e06-t4', '오늘 밤에 같이 영화 볼래? 과자는 내가 다 살게.', '확실'],
    ['s1e06-t4', '오늘 밤에 같이 영화 볼래? 과자는 내가살게.', '확실'],
    ['s1e06-t4', '내일 같이 영화 볼래? 과자는 내가 사 올게.', '보류'],
    ['s1e06-7', '그럼 화난 거 아니지?', '확실'],
    ['s1e06-t4', '오늘 밤에 같이 영화 볼래? 과자는 네가 살래?', '보류'],
    ['s1e06-5', '다 같이 해요. 금방 끝나요.', '확실'], ['s1e06-5', '그럼 같이 하는 게 어때요? 빨리 끝날 거예요.', '보류'], ['s1e06-5', '그럼 다 같이 할까? 같이 하면 금방 끝나.', '끝맺음'], ['s1e06-5', '다 같이 하자. 금방 끝나.', '끝맺음'], ['s1e06-5', '그럼 지호 선배 혼자 해요.', '보류'],
    ['s1e06-6', '응인지 화난 건지 몰라서 그랬어.', '확실'], ['s1e06-6', '답이 짧아서 화난 건지 몰랐어.', '보류'], ['s1e06-6', '지난번에 답이 너무 짧았잖아요. 응인지 화난 건지 몰라서 그랬어요.', '끝맺음'], ['s1e06-6', '그냥 바빴어.', '짧음'],
    ['s1e06-7', '그럼 화 안 났어?', '보류'], ['s1e06-7', '그럼 화난 거 아니에요?', '끝맺음'], ['s1e06-7', '그럼 화났어?', '보류'],
    ['s1e06-t1', '시험 끝나면 같이 바다에 갈래요?', '확실'], ['s1e06-t1', '시험 끝나면 같이 바다 보러 갈까? 기차 타면 금방이야.', '끝맺음'],
    ['s1e06-t2', '죄송한데 주말에는 일이 있어서요. 다음에 꼭 가요.', '보류'], ['s1e06-t2', '고맙지만 주말에 약속 있어. 다음에 같이 가자.', '끝맺음'],
    ['s1e06-t3', '바다는 사진으로만 봤어요. 이번에 처음 볼 거예요.', '확실'], ['s1e06-t3', '바다는 사진으로만 본 적 있어. 이번 여름에 처음 볼 거야.', '끝맺음'],
    ['s1e06-t4', '오늘 밤에 영화 같이 보자. 과자는 내가 살게.', '확실'], ['s1e06-t4', '오늘 밤에 같이 영화 볼래요? 과자는 제가 살게요.', '끝맺음'],
    ['s1e06-t5', '불러 줘서 고마워. 근데 오늘은 과제 때문에 못 갈 것 같아. 다음에 같이 놀자.', '확실'], ['s1e06-t5', '고맙지만 오늘은 과제가 있어서 힘들 것 같아. 다음에 놀자.', '확실'], ['s1e06-t5', '고마워요. 근데 오늘은 과제 때문에 힘들 것 같아요. 다음에 같이 놀아요.', '끝맺음'],
    ['s1e06-t5', '미안, 오늘은 과제 때문에 못 갈 것 같아. 다음에 같이 놀자.', '보류'], // 고마움을 말하지 않으면 thank 칸의 증거로 세지 않는다
    // 교차 검수 반영(ep0607 도우미, 12-04)
    ['s1e06-5', '그럼 우리 둘만 같이 할까요? 같이 하면 금방 끝나요.', '보류'], ['s1e06-5', '그럼 모두 같이 할까요? 같이 하면 빨리 끝나요.', '확실'], ['s1e06-5', '다들 같이 해요. 금방 끝나요.', '확실'], ['s1e06-5', '그럼 다 같이 하지 말까요? 같이 하면 금방 끝나요.', '보류'],
    ['s1e06-5', '그럼 다 같이 하죠. 같이 하면 금방 끝나요.', '확실'],
    ['s1e06-6', '지난번에 답이 너무 길었잖아. 응인지 화난 건지 몰라서 그랬어.', '보류'], ['s1e06-6', '답이 너무 짧았잖아. 화난 건지 몰라서 그랬어.', '확실'],
    ['s1e06-7', '그럼 화난 거 맞지?', '보류'], ['s1e06-7', '화난 거 맞아?', '보류'], ['s1e06-7', '화 안 났어?', '보류'], ['s1e06-7', '화난 거 아니야?', '확실'],
    ['s1e06-t1', '시험 전에 같이 바다 보러 갈까요? 기차 타면 금방이에요.', '보류'], ['s1e06-t1', '시험 후 바다 갈까요?', '확실'], ['s1e06-t1', '시험 끝나고 같이 바다 보러 가요.', '확실'],
    ['s1e06-t2', '고맙지만 주말에 약속이 있어요. 그 약속은 다음에 하고 주말에 같이 가요.', '보류'], ['s1e06-t2', '말씀은 감사하지만 주말에 선약이 있어요. 다음에 같이 가요.', '확실'],
    ['s1e06-t3', '바다는 직접 본 적이 있어요. 이번 여름에 처음 볼 거예요.', '보류'], ['s1e06-t3', '바다는 사진으로 본 적 있어요. 이번 여름에 처음 봐요.', '확실'],
    ['s1e06-t4', '내일 밤에 같이 영화 볼래? 과자는 내가 살게.', '보류'], ['s1e06-t4', '오늘 저녁에 같이 영화 볼래? 과자는 내가 살게.', '확실'], ['s1e06-t4', '오늘 같이 영화 볼래? 과자는 내가 살게.', '확실'],
    ['s1e06-t5', '고마워. 근데 오늘은 과제 때문에 힘들 것 같아. 다음에 과제 하고 지금 같이 놀자.', '보류'], ['s1e06-t5', '고마워. 오늘은 과제가 있어서 어려울 것 같아. 다음엔 같이 놀자.', '확실'],
    ['s1e06-t1', '시험 끝나면 혼자 바다 보러 갈까요? 기차 타면 금방이에요.', '보류'],
    ['s1e06-t2', '말씀은 고맙지만 평일에 약속이 있어요. 다음에 꼭 같이 가요.', '보류'],
    ['s1e06-t3', '산은 사진으로만 본 적이 있어요. 이번 여름에 처음 볼 거예요.', '보류'],
    ['s1e06-t4', '오늘 낮에 같이 영화 볼래? 과자는 내가 살게.', '보류'],
    ['s1e06-t5', '고마워. 오늘은 약속 때문에 힘들 것 같아. 다음에 같이 놀자.', '보류'],
    // 촬영하는 날(12-05). 존댓말 길의 줄은 id 끝이 -yo다. 같은 명세를 쓰는 줄에는 사례를 둘까지만 둔다.
    ['s1e06-a1', '와, 서울이 다 보여!', '끝맺음'], ['s1e06-a1', '와, 서울이 안 보이네요!', '보류'], ['s1e06-a1', '와, 서울이 다 보여요!', '확실'], ['s1e06-a1', '와! 여기서 서울이 다 보이네요!', '확실'], ['s1e06-a1', '서울이 예뻐요!', '빠짐:보이네요'], ['s1e06-a1', '와, 부산이 다 보이네요!', '보류'],
    ['s1e06-a2', '아직 잘 몰라요. 그래서 매일 재밌어요.', '확실'], ['s1e06-a2', '아직 잘 몰라. 그래서 매일 재밌어.', '끝맺음'], ['s1e06-a2', '아직 잘 몰라요. 그래도 매일 재밌어요.', '보류'],
    ['s1e06-a3', '지하철이 제일 어려웠어요.', '확실'], ['s1e06-a3', '지하철이 어려웠어요. 자꾸 길을 잃어요.', '확실'], ['s1e06-a3', '지하철이요. 길을 못 찾거든요.', '확실'], ['s1e06-a3', '지하철이요.', '보류'], ['s1e06-a3', '지하철은 안 어려웠어요.', '보류'], ['s1e06-a3', '지하철이 쉬웠어요.', '보류'], ['s1e06-a3', '지하철이야. 맨날 길을 잃거든.', '끝맺음'], ['s1e06-a3', '길을 자주 잃었어요.', '확실'], ['s1e06-a3', '지하철이 재미있었어요.', '보류'], ['s1e06-a3', '지하철에서 길을 안 잃어요.', '보류'], ['s1e06-a3', '지하철 타는 게 힘들었어요. 주원 씨는 어땠어요?', '확실'], ['s1e06-a3', '지하철이 너무 복잡해요.', '확실'], ['s1e06-a3', '지하철을 잘못 탔어요.', '확실'],
    ['s1e06-a3#1', '지하철이야. 맨날 길을 잃거든.', '끝맺음'], ['s1e06-a3#1', '지하철은 안 어려웠어요.', '보류'],
    ['s1e06-a3#2', '높임말이 어려웠어요.', '확실'], ['s1e06-a3#2', '존댓말이 제일 어려워요. 자꾸 틀려요.', '확실'], ['s1e06-a3#2', '높임말이요. 선배들한테 말할 때 실수하거든요.', '확실'], ['s1e06-a3#2', '높임말이 쉬웠어요.', '보류'], ['s1e06-a3#2', '높임말이야. 맨날 헷갈리거든.', '끝맺음'], ['s1e06-a3#2', '높임말은 안 헷갈려요.', '보류'], ['s1e06-a3#2', '반말이 어려웠어요. 언제 하는지 몰랐어요.', '확실'],
    ['s1e06-a3#3', '주문이 어려웠어요.', '확실'], ['s1e06-a3#3', '키오스크가 제일 힘들었어요.', '확실'], ['s1e06-a3#3', '키오스크를 잘 몰라요.', '확실'], ['s1e06-a3#3', '주문하는 게 어려웠어요. 키오스크를 잘 못 했어요.', '확실'], ['s1e06-a3#3', '주문이 제일 쉬웠어요.', '보류'], ['s1e06-a3#3', '키오스크야. 맨날 헤매거든.', '끝맺음'], ['s1e06-a3#3', '메뉴 이름을 몰라요.', '확실'],
    ['s1e06-a4', '진짜요? 저도 그랬어요!', '보류'], ['s1e06-a4', '진짜요? 저도요!', '빠짐:줄 알았어요'], ['s1e06-a4', '진짜? 나만 그런 줄 알았어!', '끝맺음'], ['s1e06-a4', '진짜요? 저만 그런 줄 몰랐어요!', '보류'], ['s1e06-a4', '진짜요? 저는 안 그랬어요!', '보류'], ['s1e06-a4', '저만 그런 줄 알았어요!', '확실'],
    ['s1e06-a5', '아니, 안 먹었어.', '확실'], ['s1e06-a5', '아직 못 먹었어.', '확실'], ['s1e06-a5', '아니요, 아직 안 먹었어요.', '끝맺음'], ['s1e06-a5', '응, 먹었어.', '보류'], ['s1e06-a5', '아니, 아직 먹었어.', '보류'], ['s1e06-a5', '아니, 아직 안 먹었습니다.', '끝맺음'],
    ['s1e06-a5#1', '아니요, 아직 안 먹었어요.', '끝맺음'], ['s1e06-a5#1', '응, 먹었어.', '보류'],
    ['s1e06-a5#2', '응, 먹었어.', '확실'], ['s1e06-a5#2', '응, 아까 먹었어.', '확실'], ['s1e06-a5#2', '네, 먹었어요.', '끝맺음'], ['s1e06-a5#2', '아니, 안 먹었어.', '보류'], ['s1e06-a5#2', '응, 벌써 먹었어요.', '끝맺음'], ['s1e06-a5#2', '응, 벌써 먹을 거야.', '보류'],
    ['s1e06-a6', '그래, 해 지면 바로 가자.', '확실'], ['s1e06-a6', '좋아. 촬영 끝나자마자 가자.', '확실'], ['s1e06-a6', '좋아요. 해 지자마자 가요.', '끝맺음'], ['s1e06-a6', '좋아. 해 지기 전에 가자.', '보류'], ['s1e06-a6', '싫어. 해 지자마자 가자.', '보류'], ['s1e06-a6', '좋아. 해 뜨자마자 가자.', '보류'], ['s1e06-a6', '좋아. 해 지자마자 가지 말자.', '보류'], ['s1e06-a6', '응, 해 지자마자 가자.', '확실'],
    ['s1e06-a6#1', '좋아요. 해 지자마자 가요.', '끝맺음'], ['s1e06-a6#1', '좋아. 해 지기 전에 가자.', '보류'],
    ['s1e06-a6#2', '그럼 우리 고향 음식 먹으러 갈래요?', '끝맺음'], ['s1e06-a6#2', '그럼 우리 고향 음식 먹으러 가지 말자.', '보류'], ['s1e06-a6#2', '그럼 너희 고향 음식 먹으러 갈래?', '보류'], ['s1e06-a6#2', '그럼 한국 음식 먹으러 갈래?', '보류'],
    ['s1e06-a7', '멋있다. 꼭 말해 봐.', '확실'], ['s1e06-a7', '멋있다. 말하지 마.', '보류'], ['s1e06-a7', '맛있다. 꼭 말해 봐.', '보류'],
    ['s1e06-a7', '멋지다. 엄마한테 얘기해 봐.', '확실'], ['s1e06-a7', '멋있다. 엄마한테 말하지 마.', '보류'], ['s1e06-a7', '멋있어요. 엄마한테 꼭 말해 봐요.', '끝맺음'], ['s1e06-a7', '맛있다. 엄마한테 꼭 말해 봐.', '보류'], ['s1e06-a7', '멋있다. 아빠한테 꼭 말해 봐.', '보류'], ['s1e06-a7', '별로다. 엄마한테 꼭 말해 봐.', '보류'],
    ['s1e06-a8', '연기하고 싶어서 왔어.', '확실'], ['s1e06-a8', '배우가 되고 싶어서 왔어.', '확실'], ['s1e06-a8', '사실 배우가 꿈이라서 왔어.', '확실'], ['s1e06-a8', '드라마를 좋아해서 왔어.', '확실'], ['s1e06-a8', '연기 배우러 왔어.', '확실'], ['s1e06-a8', '연기하고 싶어서 왔어요.', '끝맺음'], ['s1e06-a8', '연기하려고 왔어.', '확실'], ['s1e06-a8', '연기하기 싫어서 왔어.', '보류'], ['s1e06-a8', '연기하고 싶어서 온 거 아니야.', '보류'], ['s1e06-a8', '엄마한테는 비밀인데, 배우가 되고 싶어서 왔어.', '확실'], ['s1e06-a8', '엄마한테는 공부하러 간다고 했어.', '보류'], ['s1e06-a8', '엄마한테는 공부하러 간다고 했는데 사실 배우가 되고 싶어서 왔어.', '확실'], ['s1e06-a8', '그냥 왔어.', '보류'], ['s1e06-a8', '친구 보러 왔어.', '확실'], ['s1e06-a8', '드라마 때문에 왔어.', '확실'], ['s1e06-a8', '공부하러 왔어.', '확실'], ['s1e06-a8', '혼자 살아 보고 싶어서 왔어.', '확실'], ['s1e06-a8', '나도 잘 모르겠어.', '보류'], ['s1e06-a8', '몰라.', '짧음'],
    ['s1e06-a5-yo', '아니요, 아직이요.', '확실'], ['s1e06-a5-yo', '아직이요.', '확실'], ['s1e06-a5-yo', '아직 안 먹었어요.', '확실'], ['s1e06-a5-yo', '아직 못 먹었어요.', '확실'], ['s1e06-a5-yo', '아니, 아직 안 먹었어.', '끝맺음'], ['s1e06-a5-yo', '네, 먹었어요.', '보류'], ['s1e06-a5-yo', '아니요, 아직 먹었어요.', '보류'],
    ['s1e06-a5-yo#1', '아니, 아직 안 먹었어.', '끝맺음'], ['s1e06-a5-yo#1', '네, 먹었어요.', '보류'],
    ['s1e06-a5-yo#2', '네, 먹었어요.', '확실'], ['s1e06-a5-yo#2', '네, 아까 먹었어요.', '확실'], ['s1e06-a5-yo#2', '응, 먹었어.', '끝맺음'], ['s1e06-a5-yo#2', '아니요, 안 먹었어요.', '보류'],
    ['s1e06-a6-yo', '네, 해 지면 바로 가요.', '확실'], ['s1e06-a6-yo', '좋아요. 촬영 끝나고 가요.', '확실'], ['s1e06-a6-yo', '좋아. 해 지자마자 가자.', '끝맺음'], ['s1e06-a6-yo', '좋아요. 해 지기 전에 가요.', '보류'], ['s1e06-a6-yo', '싫어요. 해 지자마자 가요.', '보류'],
    ['s1e06-a6-yo#1', '좋아. 해 지자마자 가자.', '끝맺음'], ['s1e06-a6-yo#1', '좋아요. 해 지기 전에 가요.', '보류'],
    ['s1e06-a6-yo#2', '우리 나라 음식 먹으러 가요.', '확실'], ['s1e06-a6-yo#2', '그럼 우리 고향 음식 먹으러 갈래?', '끝맺음'], ['s1e06-a6-yo#2', '그럼 한국 음식 먹으러 갈래요?', '보류'], ['s1e06-a6-yo#2', '제 고향 음식 먹으러 갈래요?', '확실'],
    ['s1e06-a7-yo', '멋있어요. 꼭 말해 봐요.', '확실'], ['s1e06-a7-yo', '멋있어요. 어머니한테 꼭 말해 봐요.', '확실'], ['s1e06-a7-yo', '멋있다. 꼭 말해 봐.', '끝맺음'], ['s1e06-a7-yo', '멋있어요. 말하지 마세요.', '보류'],
    ['s1e06-a7-yo', '멋져요. 엄마한테 꼭 말해 보세요.', '확실'], ['s1e06-a7-yo', '멋있다. 엄마한테 꼭 말해 봐.', '끝맺음'], ['s1e06-a7-yo', '맛있어요. 어머니한테 꼭 말해 봐요.', '보류'], ['s1e06-a7-yo', '멋있어요. 어머니한테 말하지 마세요.', '보류'], ['s1e06-a7-yo', '멋있어요. 어머니께 꼭 말씀드리세요.', '확실'],
    ['s1e06-a8-yo', '연기하고 싶어서 왔어요.', '확실'], ['s1e06-a8-yo', '연기하고 싶어서요.', '확실'], ['s1e06-a8-yo', '배우가 되고 싶어서요.', '확실'], ['s1e06-a8-yo', '배우가 되고 싶었어요.', '확실'], ['s1e06-a8-yo', '연기하고 싶어서 왔어.', '끝맺음'], ['s1e06-a8-yo', '연기하러 왔습니다.', '확실'], ['s1e06-a8-yo', '연기하려고 왔어요.', '확실'], ['s1e06-a8-yo', '배우가 꿈이거든요.', '확실'], ['s1e06-a8-yo', '연기하기 싫어서 왔어요.', '보류'], ['s1e06-a8-yo', '연기하고 싶어서 온 거 아니에요.', '보류'], ['s1e06-a8-yo', '그냥 왔어요.', '보류'], ['s1e06-a8-yo', '엄마한테는 공부하러 간다고 했어요.', '보류'], ['s1e06-a8-yo', '배우가 되려고요.', '확실'], ['s1e06-a8-yo', '배우가 되는 게 꿈이에요.', '확실'], ['s1e06-a8-yo', '저도 잘 모르겠어요.', '보류'], ['s1e06-a8-yo', '말하기 싫어요.', '보류'],
    ['s1e06-t6', '힘들었어요. 내릴 곳을 몰랐거든요.', '확실'], ['s1e06-t6', '처음에는 어려웠어요. 자꾸 지나쳤어요.', '확실'], ['s1e06-t6', '버스가 힘들었어요. 어디서 내리는지 몰랐거든요.', '확실'], ['s1e06-t6', '처음에는 힘들었어. 내릴 곳을 맨날 지나쳤거든.', '끝맺음'], ['s1e06-t6', '쉬웠어요. 내릴 곳을 안 지나쳤거든요.', '보류'], ['s1e06-t6', '처음에는 힘들었어요.', '보류'], ['s1e06-t6', '처음에는 안 힘들었어요. 내릴 곳을 알았거든요.', '보류'], ['s1e06-t6', '처음에는 쉬웠어요. 내릴 곳을 맨날 지나쳤거든요.', '보류'],
    // GPT 검수의 반례와 그 둘레의 쉬운 답(12-05).
    ['s1e06-a5-yo', '아니요, 아직이에요.', '확실'], ['s1e06-a8-yo', '연기 배우러요.', '확실'], ['s1e06-a8-yo', '일하러요.', '확실'], ['s1e06-a8', '일하려고.', '보류'], ['s1e06-a3#3', '주문이요.', '보류'], ['s1e06-a3', '네.', '짧음'],
    ['s1e06-a8-yo', '일하려고요.', '확실'], ['s1e06-a8-yo', '배우가 되고 싶어서 왔어요.', '확실'], ['s1e06-a8-yo', '서울이 싫어서요.', '보류'],
    ['s1e06-a8', '일하러 왔어.', '확실'], ['s1e06-a8', '배우가 되고 싶어서 서울을 떠났어.', '보류'], ['s1e06-a8', '연기하고 싶어요. 그래서 왔어.', '끝맺음'],
    ['s1e06-a3', '길을 잃어요.', '확실'], ['s1e06-a3', '지하철 노선이 복잡해요.', '확실'], ['s1e06-a3', '지하철이 너무 복잡했어요. 주원 씨는요?', '확실'], ['s1e06-a3', '지하철은 쉬웠는데 버스가 복잡했어요.', '보류'], ['s1e06-a3', '지하철이요. 너무 어려웠어요.', '확실'],
    ['s1e06-a3#2', '높임말이 제일 어려웠어요.', '확실'], ['s1e06-a3#2', '높임말은 쉬운데 지하철이 어려웠어요.', '보류'], ['s1e06-a3#2', '자꾸 틀려요.', '확실'], ['s1e06-a3#2', '존댓말이요. 너무 어려워요.', '확실'],
    ['s1e06-a3#3', '주문하는 게 어려웠어요.', '확실'], ['s1e06-a3#3', '키오스크가 너무 어려웠어요.', '확실'], ['s1e06-a3#3', '키오스크는 쉬웠는데 지하철이 어려웠어요.', '보류'],
    ['s1e06-t6', '처음에는 힘들었어요. 버스를 자꾸 놓쳤거든요.', '보류'], ['s1e06-t6', '처음에는 힘들었어요. 내릴 곳을 자꾸 놓쳤거든요.', '확실'], ['s1e06-t6', '처음에는 어려웠어요. 어디서 내릴지 몰랐거든요.', '확실'], ['s1e06-t6', '처음에는 힘들었어요. 정류장을 자꾸 지나쳤어요.', '확실'], ['s1e06-t6', '처음에는 힘들었어요. 못 내렸거든요.', '확실'], ['s1e06-t6', '처음에는 힘들었어요. 정류장을 놓쳤어요.', '확실'],
    // 12-05 명세 검수 1회차(Claude · 카본): 빈 줄 후보의 반말 대답(「어려워 · 복잡해」)은 온전한 술어로 끝나는 변형으로 잡고, 테이크 줄에서 목표 문형(「-자마자 · -는 줄 알았다」)을 뺀 말은 빠짐 노트로 받는다.
    //   「끝나고」는 「끝나기 전에」와 자모가 닮아 「끝나고 전화 · 끝나고 바로」처럼 이어진 말로만 받는다. 뜻 카드와 다른 때 · 매체 · 물건(수업 끝나면 · 겨울 · TV · 밥)은 보류이고, 길이를 줄인 꿈 대답 「그냥 왔어」도 이제 보류다.
    ['s1e06-a3', '지하철이 너무 복잡해.', '끝맺음'], ['s1e06-a3#3', '키오스크가 복잡해.', '끝맺음'],
    ['s1e06-a3#2', '선배들 앞에서 맨날 헷갈려요.', '보류'],
    ['s1e06-t1', '수업 끝나면 같이 바다 보러 갈까요? 기차 타면 금방이에요.', '보류'], ['s1e06-t1', '시험 끝나면 같이 바다 보러 갈까요? 기차 타면 안 멀어요.', '확실'],
    ['s1e06-t3', '바다는 사진으로만 본 적이 있어요. 이번 겨울에 처음 볼 거예요.', '보류'], ['s1e06-t3', '바다는 TV로만 본 적이 있어요. 이번 여름에 처음 볼 거예요.', '보류'],
    ['s1e06-t4', '오늘 밤에 같이 영화 볼래? 밥은 내가 살게.', '보류'], ['s1e06-t2', '감사하지만 주말에는 약속이 있어서. 다음에 꼭 가요.', '끝맺음'],
    ['s1e06-a8', '돈 벌려고.', '보류'],
    // 2회차 검수 뒤(12-05): 「끝나고」를 뒷말과 묶어 때를 뒤바꾼 「끝나기 전에」를 거른다. 고맙다며 거절하는 아홉 음절 대답에 길이 노트를 주지 않고, 「내가 사 올게」 같은 반말 약속을 확실로 받는다.
    ['s1e06-t1', '시험 끝나기 전에 같이 바다 보러 갈까요?', '보류'], ['s1e06-t1', '시험 끝나고 같이 바다 갈래요?', '확실'], ['s1e06-t2', '고맙지만 일이 있어요.', '보류'],
    ['s1e06-t4', '오늘 밤에 같이 영화 볼래? 과자는 내가 사 올게.', '확실'], ['s1e06-t4', '오늘 밤에 같이 영화 볼래요? 과자는 내가 살게요.', '끝맺음'], ['s1e06-t4', '과자는 내가 살게. 오늘 밤에 같이 영화 볼래?', '확실'],
    // 3회차 b 검수 뒤(12-05): 「영화를 같이 볼래」처럼 조사를 넣은 제안을 확실로 받는다. 같은 절에 말한 사람과 약속이 함께 있어야 한다.
    ['s1e06-t4', '오늘 밤에 영화를 같이 볼래? 과자는 내가 살게.', '확실'], ['s1e06-t4', '오늘 밤에 같이 영화 볼래? 네가 과자 살래?', '보류'], ['s1e06-t4', '오늘 밤에 같이 영화 볼래? 내가 과자 살게.', '확실'],
    // 4회차 검수 뒤(12-05): 「같이」를 따로 핵심 말로 두어 권유가 아닌 「혼자 영화 볼래」를 거른다. 함께 하자는 뜻을 담은 「보자 · 가자」도 그 칸에 받고, 「같이」 없이 말한 「오늘 밤에 영화 볼래?」는 통째 허용 변형으로 받는다.
    ['s1e06-t4', '오늘 밤에 혼자 영화 볼래. 과자는 내가 살게.', '보류'], ['s1e06-t4', '오늘 밤에 혼자 영화 보러 갈래. 과자는 내가 살게.', '보류'], ['s1e06-t4', '오늘 밤에 영화 보러 가자. 과자는 내가 살게.', '확실'], ['s1e06-t4', '오늘 밤에 영화 볼래? 과자는 내가 살게.', '확실'],
    // 12-10 그룹 합류로 새로 든 줄: 아침 연습 사과, 막내와 메신저, 리더의 밥 문자(칸 항목 id), 촬영하는 날의 아이돌 문 말과 재오디션 물음.
    ['s1e06-8', '죄송해요. 제가 늦었어요. 다시 해 볼까요?', '확실'], ['s1e06-8', '죄송합니다. 제가 계속 틀렸어요. 처음부터 다시 맞춰 볼까요?', '확실'], ['s1e06-8', '미안해. 내가 자꾸 늦었어. 처음부터 다시 맞춰 볼까?', '끝맺음'], ['s1e06-8', '제가 자꾸 늦었어요. 처음부터 다시 맞춰 볼까요?', '빠짐'],
    ['s1e06-9:idol.eonni.rivet', '고마워. 같이 하자!', '확실'], ['s1e06-9:idol.eonni.rivet', '고마워요. 좋아요, 같이 맞춰 봐요!', '끝맺음'], ['s1e06-9:idol.eonni.rivet', '언니, 고마워. 같이 맞춰 보자!', '틀린호칭:언니'], ['s1e06-9:idol.eonni.rivet', '고마운데 혼자 할게.', '보류'], ['s1e06-9:actor.seonbae.noctin', '고마워. 좋아, 세 번만 더 해 보자.', '확실'], ['s1e06-9:actor.seonbae.noctin', '선배, 고마워. 같이 맞춰 보자!', '틀린호칭:선배'],
    ['s1e06-10:actor.hyeong.noctin', '지금 기숙사예요. 방금 바다에서 돌아왔어요.', '끝맺음'], ['s1e06-10:actor.hyeong.noctin', '형, 지금 기숙사야. 방금 왔어.', '틀린호칭:형'], ['s1e06-10:actor.hyeong.noctin', '아직 바다야. 내일 돌아가.', '보류'], ['s1e06-10:idol.seonbae.rivet', '지금 기숙사예요. 방금 왔어요.', '끝맺음'],
    ['s1e06-11:idol.eonni.rivet', '언니, 네, 먹었어요.', '확실'], ['s1e06-11:idol.eonni.rivet', '언니, 먹고 왔어요. 다 같이 먹었어요.', '확실'], ['s1e06-11:idol.eonni.rivet', '언니, 응, 먹었어. 다 같이 먹고 왔어.', '끝맺음'], ['s1e06-11:idol.eonni.rivet', '네, 먹었어요. 다 같이 먹고 왔어요.', '호칭없음'], ['s1e06-11:idol.eonni.rivet', '누나, 네, 먹었어요.', '틀린호칭:누나'], ['s1e06-11:idol.eonni.rivet', '언니, 아니요, 안 먹었어요.', '보류'], ['s1e06-11:actor.hyeong.noctin', '형, 네, 먹었어요. 다 같이 먹고 왔어요.', '확실'], ['s1e06-11:actor.hyeong.noctin', '오빠, 네, 먹었어요.', '틀린호칭:오빠'], ['s1e06-11:actor.seonbae.rivet', '선배, 네, 먹었어요.', '확실'], ['s1e06-11:actor.seonbae.rivet', '선배님, 네, 먹었어요.', '틀린호칭:선배님'],
    ['s1e06-12:idol.hyeong.noctin', '형, 아직요. 떨려서 못 먹었어요.', '확실'], ['s1e06-12:idol.hyeong.noctin', '형, 아직 안 먹었어요. 긴장돼서요.', '확실'], ['s1e06-12:idol.hyeong.noctin', '형, 아직. 떨려서 못 먹었어.', '끝맺음'], ['s1e06-12:idol.hyeong.noctin', '아직요. 떨려서 못 먹었어요.', '호칭없음'], ['s1e06-12:idol.hyeong.noctin', '형, 네, 벌써 먹었어요. 안 떨려요.', '보류'], ['s1e06-12:actor.seonbae.noctin', '선배, 아직요. 떨려서요.', '확실'], ['s1e06-12:actor.seonbae.noctin', '누나, 아직요. 떨려서 못 먹었어요.', '틀린호칭:누나'],
    ['s1e06-a3-b2', '떡볶이요. 너무 매워서 못 먹어요.', '확실'], ['s1e06-a3-b2', '산낙지요. 무서워서 못 먹겠어요.', '확실'], ['s1e06-a3-b2', '매운 거. 먹으면 아직 눈물이 나거든.', '끝맺음'], ['s1e06-a3-b2', '없어요. 다 잘 먹어요.', '보류'],
    ['s1e06-a3-b3', '밤에도 사람이 많아요. 고향은 조용하거든요.', '확실'], ['s1e06-a3-b3', '지하철이 빨라요. 고향에는 없거든요.', '확실'], ['s1e06-a3-b3', '밤에도 사람이 많아. 고향은 일찍 조용해지거든.', '끝맺음'], ['s1e06-a3-b3', '별로 안 놀랐어요.', '보류'],
    ['s1e06-a3-b4', '미용실이요. 말이 어려워요.', '확실'], ['s1e06-a3-b4', '은행이요. 혼자 가면 무서워요.', '확실'], ['s1e06-a3-b4', '미용실. 원하는 머리를 말로 잘 못 하거든.', '끝맺음'], ['s1e06-a3-b4', '이제 다 혼자 해요.', '보류'],
    ['s1e06-a8', '무대에 서고 싶어서 왔어.', '확실'], ['s1e06-a8', '엄마한테는 공부하러 간다고 했어. 사실 노래하고 싶어서 왔어.', '확실'], ['s1e06-a8', '사실 무대에 서고 싶어서 왔어요.', '끝맺음'], ['s1e06-a8', '무대에 서기 싫어서 왔어.', '보류'],
    ['s1e06-a8-yo', '무대에 서고 싶어서 왔어요.', '확실'], ['s1e06-a8-yo', '무대에 서고 싶어서요.', '확실'], ['s1e06-a8-yo', '사실 무대에 서고 싶어서 왔어.', '끝맺음'], ['s1e06-a8-yo', '무대에 서기 싫어서 왔어요.', '보류'],
    ['s1e06-a8-b2', '한강이야. 고향 드라마에서 자주 봤어.', '확실'], ['s1e06-a8-b2', '한강이에요. 드라마에서 자주 봤어요.', '끝맺음'], ['s1e06-a8-b2', '아직 잘 모르겠어.', '보류'],
    ['s1e06-a8-b2-yo', '한강이요. 밤에 가면 예뻐요.', '확실'], ['s1e06-a8-b2-yo', '한강이 제일 좋아요.', '확실'], ['s1e06-a8-b2-yo', '한강. 드라마에서 자주 봤어.', '끝맺음'], ['s1e06-a8-b2-yo', '아직 잘 모르겠어요.', '보류'],
    ['s1e06-a8-b3', '친구들 만나고 싶어요. 오래 못 봤어요.', '끝맺음'], ['s1e06-a8-b3', '친구들 만나기 싫어.', '보류'],
    ['s1e06-a8-b3-yo', '가족들이랑 밥 먹고 싶어요.', '확실'], ['s1e06-a8-b3-yo', '친구들 만나고 싶어. 오래 못 봤어.', '끝맺음'], ['s1e06-a8-b3-yo', '고향에 안 가고 싶어요.', '보류'],
    ['s1e06-a8-b4', '응, 편의점에서 발음 좋다고 했어. 기분 좋았어.', '확실'], ['s1e06-a8-b4', '네, 편의점에서 발음이 좋다고 했어요. 기분 좋았어요.', '끝맺음'], ['s1e06-a8-b4', '아니, 기억 안 나.', '보류'],
    ['s1e06-a8-b4-yo', '네, 선생님이 잘한다고 했어요. 정말 기뻤어요.', '확실'], ['s1e06-a8-b4-yo', '응, 편의점에서 발음이 좋다고 했어. 기분 좋았어.', '끝맺음'], ['s1e06-a8-b4-yo', '아니요, 기억 안 나요.', '보류'],
  ],
  ep07: [
    ['s1e07-t3', '지난주에 독감에 걸려서 시험 날 병원에 있어서. 진단서를 가지고 왔습니다.', '확실'],
    ['s1e07-5', '선배, 사유서를 처음 써 봐서. 이렇게 쓰면 될까요?', '확실'],
    ['s1e07-3', '죄송해요. 지금 할 수 있는 게 있을까요?', '확실'], ['s1e07-3', '죄송합니다. 어떻게 하면 될까요?', '확실'], ['s1e07-3', '죄송합니다, 교수님. 제가 뭘 하면 될까요?', '확실'], ['s1e07-3', '미안해요. 지금 할 수 있는 게 있을까요?', '빠짐:죄송합니다'], ['s1e07-3', '미안해. 지금 내가 할 수 있는 게 있을까?', '끝맺음'], ['s1e07-3', '죄송해. 내가 할 수 있는 거 있어?', '끝맺음'],
    ['s1e07-4', '네, 금요일까지 꼭 낼게요.', '확실'], ['s1e07-4', '네, 늦지 않게 제출하겠습니다.', '확실'], ['s1e07-4', '응, 금요일까지 낼게.', '끝맺음'], ['s1e07-4', '네, 다음 주까지 내겠습니다.', '보류'], ['s1e07-4', '네, 금요일까지 못 내겠습니다.', '보류'],
    ['s1e07-5', '누나, 사유서를 처음 써 봐서요. 이렇게 쓰면 될까요?', '확실'], ['s1e07-5', '선배, 사유서 처음 써 봐요. 좀 봐 주실래요?', '확실'], ['s1e07-5', '서하 선배, 사유서 처음 써 봐서요. 이렇게 써도 돼요?', '확실'], ['s1e07-5', '사유서를 처음 써 봐서. 이렇게 쓰면 돼?', '끝맺음'], ['s1e07-5', '언니, 이거 봐 줘.', '짧음'],
    ['s1e07-6', '교수님, 사유서 내러 왔어요.', '확실'], ['s1e07-6', '사유서를 제출하러 왔습니다.', '확실'], ['s1e07-6', '교수님, 사유서 가져왔습니다.', '확실'], ['s1e07-6', '교수님, 사유서 드리러 왔어요.', '확실'], ['s1e07-6', '교수님, 사유서 내러 왔어.', '끝맺음'], ['s1e07-6', '교수님, 과제를 내러 왔습니다.', '빠짐:사유서'],
    ['s1e07-7', '다들 밥만 물어봐. 괜찮냐고는 안 물어봐.', '확실'], ['s1e07-7', '다들 밥 먹었냐고만 물어봐. 괜찮냐고는 아무도 안 물어봐.', '확실'], ['s1e07-7', '다들 밥만 물어봐요. 괜찮냐고는 아무도 안 물어봐요.', '끝맺음'], ['s1e07-7', '다들 밥만 물어봐. 괜찮냐고는 다들 물어봐.', '보류'], ['s1e07-7', '그냥 피곤해.', '짧음'],
    ['s1e07-8', '미안해. 나도 안 물어봤어.', '확실'], ['s1e07-8', '미안. 나도 못 물어봤어.', '확실'], ['s1e07-8', '미안해요. 저도 안 물어봤어요.', '끝맺음'], ['s1e07-8', '죄송합니다. 저도 안 물어봤습니다.', '끝맺음'], ['s1e07-8', '미안. 나도 물어봤어.', '보류'],
    ['s1e07-i1', '안녕하십니까. 저는 신인 바트입니다. 잘 부탁드립니다.', '확실'],
    ['s1e07-a5', '아직 잘 몰라. 그래서 매일 재밌어.', '끝맺음'],
    // 슬롯 줄은 5화 후보의 명세를 그대로 쓴다(GPT D25 · D26: 도시를 바꾼 첫인사와 「그래도」로 바꾼 고친 대사는 확실이 아니다).
    ['s1e07-a5', '아직 잘 몰라요. 그래서 매일 재밌어요.', '확실'], ['s1e07-a5', '아직 잘 몰라요. 그래도 매일 재밌어요.', '보류'], ['s1e07-a5', '아직 잘 몰라요. 그래서 가끔만 재밌어요.', '보류'],
    ['s1e07-t1', '안녕하십니까. 국제학부에 새로 온 유학생입니다. 열심히 배우는 중입니다.', '확실'], ['s1e07-t1', '안녕. 나는 국제학부 유학생이야. 열심히 배우고 있어.', '끝맺음'],
    ['s1e07-t2', '발표 날짜가 바뀌었어요. 자료는 이번 주말까지 모아요.', '확실'], ['s1e07-t2', '발표 날짜가 바뀌었어. 자료는 이번 주말까지 모으자.', '끝맺음'],
    ['s1e07-t3', '지난주에 독감에 걸려서 병원에 있었어요. 진단서를 가져왔어요.', '확실'], ['s1e07-t3', '지난주에 독감 걸려서 병원에 있었어. 진단서 가져왔어.', '끝맺음'],
    ['s1e07-t4', '어제 약속 깜빡해서 미안해. 다음엔 내가 먼저 연락할게.', '확실'], ['s1e07-t4', '어제 약속 잊어버려서 정말 죄송해요. 다음엔 제가 먼저 연락할게요.', '끝맺음'],
    ['s1e07-t5', '비자 연장은 누구한테 물어보면 될까요?', '확실'], ['s1e07-t5', '비자 연장은 누구한테 물어보면 돼?', '끝맺음'],
    ['s1e07-t6', '성적 확인 신청서 내러 왔어요.', '확실'], ['s1e07-t6', '성적 확인 신청서 내러 왔어.', '끝맺음'],
    // 교차 검수 반영(ep0607 도우미, 12-04)
    ['s1e07-3', '죄송합니다. 지금 선생님이 할 수 있는 게 있을까요?', '보류'], ['s1e07-3', '죄송합니다. 지금 할 수 있는 게 있을까요?', '확실'], ['s1e07-3', '죄송합니다. 제가 할 수 있는 일이 있을까요?', '확실'],
    ['s1e07-4', '네, 금요일 지나서 꼭 내겠습니다.', '보류'], ['s1e07-4', '네, 마감 전에 꼭 내겠습니다.', '확실'], ['s1e07-4', '네, 금요일 오후 여섯 시까지 꼭 내겠습니다.', '보류'],
    ['s1e07-5', '선배, 감상문을 처음 써 봐서요. 이렇게 쓰면 될까요?', '보류'], ['s1e07-5', '선배, 처음 써 봐서요. 이렇게 쓰면 될까요?', '확실'], ['s1e07-5', '언니, 이거 처음 써 봐서요. 이렇게 써도 돼요?', '확실'],
    ['s1e07-6', '교수님, 사유서 받으러 왔습니다.', '보류'], ['s1e07-6', '교수님, 사유서 가지러 왔습니다.', '보류'], ['s1e07-6', '교수님, 사유서 내러 온 거예요.', '확실'], ['s1e07-6', '사유서를 내려고 왔습니다.', '확실'],
    ['s1e07-7', '아무도 밥 안 물어봐. 다들 괜찮냐고만 물어봐.', '보류'], ['s1e07-7', '밥만 물어봐. 괜찮냐고는 아무도 안 물어봐.', '확실'], ['s1e07-7', '모두 밥만 물어봐. 괜찮냐고는 아무도 안 물어봐.', '확실'],
    ['s1e07-8', '미안. 너도 나한테 안 물어봤어.', '보류'], ['s1e07-8', '미안. 내가 안 물어봤어.', '확실'],
    ['s1e07-t1', '안녕하십니까. 국제학부의 신임 강사입니다. 아직 서툴지만 열심히 배우고 있습니다.', '보류'], ['s1e07-t1', '안녕하십니까. 국제학부 교환학생입니다. 열심히 배우고 있습니다.', '보류'],
    ['s1e07-t2', '회의 장소가 바뀌었어요. 그래서 자료는 이번 주말까지 모으면 어떨까요?', '보류'], ['s1e07-t2', '발표 장소가 바뀌었어요. 자료는 이번 주말까지 모아요.', '보류'], ['s1e07-t2', '발표 일정이 바뀌었어요. 자료는 이번 주말까지 모을까요?', '확실'],
    ['s1e07-t3', '지난주에 독감에 걸렸지만 시험은 봤습니다. 진단서를 가지고 왔습니다.', '보류'], ['s1e07-t3', '지난주에 독감에 걸렸지만 시험을 봤습니다. 진단서를 가지고 왔습니다.', '보류'], ['s1e07-t3', '독감에 걸려서 시험을 못 봤습니다. 진단서를 가져왔습니다.', '확실'],
    ['s1e07-t4', '내가 어제 숙제 잊어버려서 정말 미안해. 다음엔 내가 먼저 연락할게.', '보류'], ['s1e07-t4', '어제 만나기로 한 거 깜빡해서 미안해. 다음엔 내가 먼저 연락할게.', '확실'],
    ['s1e07-t5', '비자 발급은 어느 분께 여쭤보면 될까요?', '보류'], ['s1e07-t5', '비자 연장은 누구한테 물어봐야 돼요?', '확실'],
    ['s1e07-t6', '안녕하세요. 장학금 신청서를 내러 왔습니다.', '보류'], ['s1e07-t6', '안녕하세요. 성적 확인 신청서를 받으러 왔습니다.', '보류'], ['s1e07-t6', '안녕하세요. 성적 확인 신청서 제출하러 왔어요.', '확실'],
    ['s1e07-i1', '안녕하세요. 신인을 보고 싶어요.', '보류'],
    ['s1e07-3', '죄송합니다. 지금 교수님은 뭘 하면 될까요?', '보류'],
    ['s1e07-4', '네, 금요일까지 꼭 냈습니다.', '보류'],
    ['s1e07-5', '처음인데 봐 주세요.', '확실'],
    ['s1e07-6', '교수님, 사유서를 내려고 했습니다.', '보류'],
    ['s1e07-7', '다들 밥만 물어봐. 괜찮냐고는 하린이만 안 물어봐.', '보류'],
    ['s1e07-8', '미안. 네가 안 물어봤어.', '보류'],
    ['s1e07-t1', '안녕하십니까. 국제학부에 새로 들어온 학생들을 가르치고 있습니다. 저도 열심히 배우고 있습니다.', '보류'],
    ['s1e07-t2', '발표 날짜는 그대로지만 자료는 이번 주말까지 모으면 어떨까요? 준비 모임만 바뀌었어요.', '보류'],
    ['s1e07-t3', '독감에 걸려서 시험 날 병원에 있었습니다. 진단서를 놓고 왔습니다.', '보류'],
    ['s1e07-t4', '오늘 약속 잊어버려서 정말 미안해. 다음엔 내가 먼저 연락할게.', '보류'],
    ['s1e07-t5', '여권 연장은 어느 분께 여쭤보면 될까요?', '보류'],
    ['s1e07-t6', '안녕하세요. 성적 증명서 신청서를 내러 왔습니다.', '보류'], ['s1e07-t6', '안녕하세요. 성적 이의 신청서를 내러 왔습니다.', '보류'],
    // 7화 1회차 검수 뒤(12-05): 꿈 장면 줄은 짧은 맞는 대답이 길이 노트를 받지 않게 최소 음절을 낮추고, 처음 보는 대사는 다른 학과 · 신분 · 기한 · 물음말이 확실한 통과가 되지 않게 핵심 말을 더했다.
    // 「가 바뀌 · 입니 · 사유」 조각은 뜻을 뒤집은 말을 거르는 장치라 남긴다(채점 기준의 「닮은 말을 가르는 핵심 말」).
    ['s1e07-3', '죄송합니다. 지금 제가 할 수 있는 게 있습니까?', '확실'],
    ['s1e07-t1', '안녕하십니까. 경영학부에 새로 들어온 유학생입니다. 아직 서툴지만 열심히 배우고 있습니다.', '보류'], ['s1e07-t1', '안녕하세요. 이번에 새로 들어온 한국인 새내기입니다. 아직 서툴지만 열심히 배우고 있어요.', '보류'],
    ['s1e07-t1', '처음 뵙겠습니다. 국제학부에 새로 온 유학생입니다. 열심히 공부하고 있습니다.', '확실'],
    ['s1e07-t2', '발표 날짜가 바뀌었어요. 그래서 자료는 내일 저녁까지 모으면 어떨까요?', '보류'], ['s1e07-t2', '발표 날짜가 바뀌었어요. 그래서 내일 오후에 다 같이 모이면 어떨까요?', '보류'], ['s1e07-t2', '발표일이 달라졌어요. 자료는 이번 주말까지 모으면 어떨까요?', '확실'],
    ['s1e07-t3', '지난주에 감기에 걸려서 시험 날 병원에 있었습니다. 진단서를 가지고 왔습니다.', '보류'], ['s1e07-t3', '지난주에 독감에 걸려서 시험 날 병원에 있었습니다. 진단서는 내일 가져오겠습니다.', '보류'], ['s1e07-t3', '독감 때문에 시험을 못 봤어요. 진단서를 떼어 왔어요.', '확실'],
    ['s1e07-t4', '어제 약속 깜빡해서 미안해. 다음엔 그냥 집에 있을게.', '보류'], ['s1e07-t4', '약속 까먹어서 미안해.', '보류'],
    ['s1e07-t5', '비자 연장은 어디에서 여쭤보면 될까요?', '보류'], ['s1e07-t5', '비자 연장은 언제 물어보면 될까요?', '보류'], ['s1e07-t5', '비자 연장은 담당자한테 물어보면 될까요?', '보류'],
    // 2회차 검수 뒤(12-05): 「전화할게 · 문자할게」로 끝낸 반말 약속을 확실로 받는다.
    ['s1e07-t4', '어제 약속 깜빡해서 진짜 미안해. 다음에는 내가 먼저 전화할게.', '확실'], ['s1e07-t4', '어제 약속 잊어버려서 정말 미안해. 다음엔 네가 먼저 연락해.', '보류'],
    // 2회차 카본 뒤(12-05): 묻는 사람을 바꾼 「누가 물어보면」과 「담당자한테 언제 물어보면」을 거른다.
    ['s1e07-t5', '비자 연장은 담당자한테 언제 물어보면 될까요?', '보류'], ['s1e07-t5', '비자 연장은 누가 물어보면 될까요?', '보류'], ['s1e07-t5', '비자 연장은 어떤 분한테 여쭤봐야 돼요?', '확실'],
    // 4회차 카본 뒤(12-05): 「담당자한테 물어보면 될까요?」처럼 누구에게 물을지 묻지 않고 사람을 정해 묻는 예 · 아니요 물음은 다른 물음이라 허용 변형에서 빼 보류로 둔다(7화 1회차의 확실을 고침).
    // 「연장은 선생님께」와 0.83으로 닮는 「어느 선생님」은 「어느 선생」으로 줄이고, 「어떤 담당자 · 어떤 선생님 · 어떤 직원」과 합쇼체 · 「문의해야」 꼴을 받는다.
    ['s1e07-t5', '비자 연장은 선생님께 여쭤보면 될까요?', '보류'], ['s1e07-t5', '비자 연장은 어느 선생님께 여쭤보면 될까요?', '확실'], ['s1e07-t5', '비자 연장은 어떤 직원분께 문의해야 해요?', '확실'], ['s1e07-t5', '비자 연장은 어느 분께 문의하면 됩니까?', '확실'],
    // 12-10 말이 바뀐 줄: 혼자 새벽까지 연습한 결석 까닭, 축제 무대 인사, 바뀐 일정 보고와 대안.
    ['s1e07-2', '새벽까지 연습하다가 늦잠을 자서 수업에 못 왔어요.', '확실'], ['s1e07-2', '밤늦게까지 연습해서 늦게 일어났어요. 그래서 수업에 빠졌습니다.', '확실'], ['s1e07-2', '새벽까지 혼자 연습하느라 늦잠을 자서 수업에 빠졌어.', '끝맺음'], ['s1e07-2', '새벽까지 혼자 연습하느라 늦잠을 잤는데 수업에는 안 빠졌어요.', '보류'], ['s1e07-2', '새벽까지 게임하느라 늦잠을 자서 수업에 빠졌어요.', '보류'], ['s1e07-2', '늦잠을 자서 수업에 빠졌어요. 죄송합니다.', '빠짐'], ['s1e07-2', '그냥 늦잠을 잤어요.', '짧음'],
    ['s1e07-i1', '안녕하세요. 이번 축제 무대에 서는 신인입니다.', '확실'], ['s1e07-i1', '안녕하십니까. 이번 축제에 처음 서는 신인입니다.', '확실'], ['s1e07-i1', '안녕. 이번 축제 무대에 서는 신인이야.', '끝맺음'], ['s1e07-i1', '안녕하세요. 이번 축제 무대에 서는 신인이야.', '끝맺음'], ['s1e07-i1', '안녕하십니까. 이번 가을 축제 무대에 서는 진행자입니다.', '보류'],
    ['s1e07-i2', '아직 서툴지만 열심히 배우고 있어요. 친구들도 축제에 온다고 했어요.', '확실'], ['s1e07-i2', '아직 서툴지만 매일 배우고 있습니다. 반 친구들이 다 보러 오기로 했어요.', '확실'], ['s1e07-i2', '아직 서툴지만 매일 배우고 있어. 친구들도 다 보러 온대.', '끝맺음'], ['s1e07-i2', '아직 서툴지만 매일 배우고 있습니다. 친구들은 축제에 안 온대요.', '보류'], ['s1e07-i2', '네, 힘든 건 없습니다.', '보류'], ['s1e07-i2', '네, 잘 적응하고 있어요.', '보류'],
    ['s1e07-a3', '일정이 바뀌어서 오전 수업이랑 겹쳐요. 먼저 말씀드려요.', '확실'], ['s1e07-a3', '촬영 일정이 또 바뀌었는데 화요일 수업하고 겹쳤어요.', '확실'], ['s1e07-a3', '일정이 또 바뀌어서 오전 수업하고 겹쳐요. 저녁에 찍으면 안 돼요?', '확실'], ['s1e07-i1', '안녕하세요, 바트예요.', '보류'], ['s1e07-a3', '일정이 또 바뀌어서 오전 수업이랑 겹쳤어.', '끝맺음'], ['s1e07-a3', '일정이 또 바뀌었는데 수업과 안 겹쳐요. 괜찮아요.', '보류'], ['s1e07-a3', '그 시간에는 수업이 있어요.', '보류'],
    ['s1e07-a4', '수업 끝나고 저녁에 찍으면 어때요?', '확실'], ['s1e07-a4', '조금 늦더라도 수업 뒤 저녁으로 옮기면 좋겠어요.', '확실'], ['s1e07-a4', '조금 늦게 끝나더라도 수업 끝나고 저녁에 찍으면 어때?', '끝맺음'], ['s1e07-a4', '수업 시작하기 전에 아침에 찍으면 어떨까요?', '빠짐'], ['s1e07-a4', '저녁에 같이 하면 어떨까요?', '보류'],
  ],
  ep08: [
    ['s1e08-9', '엄마가 이모한테 밥 먹었냐고 물어봐.', '보류'],
    ['s1e08-9', '이모에게 엄마가 밥 먹었냐고 물어봐.', '보류'],
    ['s1e08-9', '엄마한테 이모가 밥 먹었냐고 물어봐.', '확실'],
    ['s1e08-9', '이모가 엄마에게 밥 먹었냐고 물어봐.', '확실'],
    ['s1e08-9', '엄마, 밥 먹었냐고 물어봐.', '확실'],
    ['s1e08-9', '이모가 엄마한테 밥 먹었냐고 물어봐.', '확실'],
    ['s1e08-7', '하린아, 통화 끊을게. 이 휴대폰 좀 맨 앞 가운데에 놓아 줘.', '보류'],
    ['s1e08-t4', '교수님이 네가 과제 다 했냐고 물어보셨어.', '확실'],
    ['s1e08-t2', '죄송한데 여기 제가 예약할 자리예요. 예약 내역도 있어요.', '보류'],
    ['s1e08-a6', '아니요, 제가 고친 거예요. 그 줄을 믿어 준 감독님께 감사드립니다.', '보류'],
    ['s1e08-t1', '과제를 마무리하느라 답장이 늦어서. 죄송합니다.', '확실'],
    ['s1e08-1', '결석 때문에 상담하러 왔어요.', '확실'], ['s1e08-1', '결석이 많았던 이유를 설명하러 왔어요.', '확실'], ['s1e08-1', '결석이 왜 많았는지 말하러 왔어.', '끝맺음'], ['s1e08-1', '결석이 왜 많았는지 궁금해요.', '빠짐:말씀드리러 왔습니다'], ['s1e08-1', '수강 신청 하러 왔어요.', '보류'],
    ['s1e08-2', '축제 공연 준비 때문에 수업에 많이 빠졌어요.', '확실'], ['s1e08-2', '공연 연습하느라 수업에 못 갔어요.', '확실'], ['s1e08-2', '축제 준비하느라 수업에 많이 빠졌어.', '끝맺음'], ['s1e08-2', '축제 공연을 준비하느라 수업에 안 빠졌습니다.', '보류'], ['s1e08-2', '늦잠을 자서 수업에 많이 빠졌어요.', '보류'],
    ['s1e08-3', '네, 학교 행사라서 돈은 안 받아요.', '확실'], ['s1e08-3', '응, 학교 축제라서 돈은 안 받아.', '끝맺음'], ['s1e08-3', '네, 학교 축제라서 무료예요.', '보류'], ['s1e08-3', '네, 학교 축제라서 돈을 받습니다.', '보류'], ['s1e08-3', '아니요, 학교 축제라서 돈을 받아요.', '보류'],
    ['s1e08-4', '철거가 유예됐대요. 카페 계속 써도 된대요.', '확실'], ['s1e08-4', '철거 안 한대요. 카페 계속 써도 돼요.', '확실'], ['s1e08-4', '철거 유예래. 카페 그대로 써도 된대.', '끝맺음'], ['s1e08-4', '철거한대요. 카페 못 써요.', '보류'], ['s1e08-4', '철거 유예 안 됐대요. 카페 못 쓴대요.', '보류'],
    ['s1e08-5', '우리 엄마는 전화하면 괜찮은지 물어봐요. 한국에서는 밥 먹었는지 물어봐요.', '확실'], ['s1e08-5', '우리 엄마는 전화하면 잘 지내냐고 물어. 한국에서는 밥 먹었냐고 물어.', '끝맺음'], ['s1e08-5', '저희 어머니는 전화하면 먼저 잘 지내는지 안 물어봐요. 한국에서는 밥을 먹었는지 묻습니다.', '보류'],
    ['s1e08-5-bap', '우리 엄마도 밥 먹었냐고 물어봐요. 그런데 한국에서는 사람마다 다르게 물어요.', '확실'], ['s1e08-5-bap', '우리 엄마도 밥 먹었냐고 물어. 근데 한국에서는 누구한테 묻는지에 따라 말이 달라져.', '끝맺음'], ['s1e08-5-bap', '저희 어머니도 전화하면 먼저 잘 지내는지 묻습니다. 한국에서는 다 똑같이 묻습니다.', '보류'],
    ['s1e08-6', '그럼 한국 사람들은 왜 밥 먹었냐고 물어볼까요?', '확실'], ['s1e08-6', '한국 사람들은 왜 밥을 먹었는지 물어요?', '확실'], ['s1e08-6', '그럼 한국 사람들은 왜 밥 먹었냐고 물을까?', '끝맺음'], ['s1e08-6', '그럼 한국 사람들은 왜 잘 지내냐고 물을까요?', '빠짐:먹었냐고'], ['s1e08-6', '그럼 한국 사람들은 왜 밥을 안 먹었냐고 물을까요?', '보류'],
    ['s1e08-6-bap', '그럼 교수님께도 밥 먹었냐고 물을까요?', '확실'], ['s1e08-6-bap', '그럼 선생님한테도 밥 먹었냐고 물어볼까요?', '확실'], ['s1e08-6-bap', '그럼 교수님께도 밥 먹었냐고 물을까?', '끝맺음'],
    ['s1e08-6-bap', '그럼 교수님께도 진지 드셨냐고 물을까요?', '보류'], ['s1e08-6-bap', '그럼 친구한테도 밥 먹었냐고 물을까요?', '보류'], ['s1e08-6-bap', '그럼 교수님께도 밥 먹었냐고 안 물을까요?', '보류'],
    ['s1e08-6-bap', '그럼 한국 사람들은 왜 밥을 먹었냐고 물을까요?', '빠짐:교수님께도'],
    ['s1e08-7', '하린아, 이 휴대폰 맨 앞에 놔 줄래?', '보류'], ['s1e08-7', '하린아, 이 휴대폰 맨 앞에 놔 줄 수 있어?', '보류'], ['s1e08-7', '하린아, 부탁이 있어. 이 휴대폰 맨 앞 가운데 자리에 둬 줘.', '확실'], ['s1e08-7', '하린 씨, 부탁 하나만요. 이 휴대폰 좀 맨 앞 가운데에 놓아 주세요.', '끝맺음'], ['s1e08-7', '하린아, 이 휴대폰 맨 앞에 놔 줄래요?', '끝맺음'], ['s1e08-7', '하린아, 부탁 하나만. 이 휴대폰 좀 맨 뒤에 놓아 줘.', '보류'],
    ['s1e08-8', '저희 어머니 자리예요. 표 여기 있어요.', '확실'], ['s1e08-8', '우리 엄마 자리야. 표도 있어.', '끝맺음'], ['s1e08-8', '우리 어머니 자리예요. 표는 없어요.', '보류'], ['s1e08-8', '그냥 빈자리예요.', '짧음'], ['s1e08-8', '제 친구 자리예요. 표도 있어요.', '보류'],
    ['s1e08-9', '식사하셨냐고 물어봐요.', '끝맺음'], ['s1e08-9', '밥 먹었냐고.', '보류'], ['s1e08-9', '밥 먹었냐고 물어봅니다.', '끝맺음'], ['s1e08-9', '잘 지내냐고 물어봐.', '빠짐:먹었냐고'], ['s1e08-9', '밥 안 먹었냐고 물어봐.', '보류'],
    ['s1e08-i1', '아니요, 혼자가 아니었어요. 제 발음을 도와준 친구가 있었어요.', '확실'], ['s1e08-i1', '아니, 혼자 한 거 아니야. 밤 연습실에서 내 발음 고쳐 준 동기가 있었어.', '끝맺음'], ['s1e08-i1', '네, 혼자 했어요.', '짧음'], ['s1e08-i1', '네, 혼자 한 게 맞아요. 밤 연습실에서 혼자 발음을 고쳤어요.', '보류'],
    ['s1e08-i2', '이름은 말 안 할게. 그래도 그 친구는 듣고 있을 거야.', '끝맺음'], ['s1e08-i2', '이름은 말할게요. 그래도 그 친구는 듣고 있을 거예요.', '보류'], ['s1e08-i2', '이름은 비밀이에요. 그래도 그 친구는 알 거예요.', '보류'],
    ['s1e08-a6', '아니요, 제가 고친 거예요. 그 줄을 믿어 주신 감독님께 감사드립니다.', '확실'], ['s1e08-a6', '아니, 내가 고친 대사야. 그 줄 믿어 준 감독님한테 고마워.', '끝맺음'], ['s1e08-a6', '아니요, 감독님이 고친 대사예요. 그 줄을 믿어 주신 감독님께 감사드려요.', '보류'],
    // 5화 후보를 다시 쓰는 슬롯 줄(첫 후보 명세). 고른 후보에 따라 엔진이 명세를 바꿔 끼운다.
    ['s1e08-a7', '아직 잘 몰라요. 그래서 매일 재밌어요.', '확실'], ['s1e08-a7', '아직 잘 몰라서 매일 재밌어요.', '확실'], ['s1e08-a7', '아직 잘 몰라요. 그래도 매일 재밌어요.', '보류'], ['s1e08-a7', '아직 잘 몰라요. 그래서 가끔만 재밌어요.', '보류'],
    ['s1e08-t1', '과제 때문에 답장이 늦었습니다. 죄송합니다.', '확실'], ['s1e08-t1', '과제 하느라 답장 늦었어. 미안해.', '끝맺음'],
    ['s1e08-t2', '여기 제가 예약한 자리예요. 예약 내역 보여 드릴게요.', '확실'], ['s1e08-t2', '여기 내가 예약한 자리야. 예약 내역도 있어.', '끝맺음'], ['s1e08-t2', '죄송한데 여기 제가 예약한 자리 아니에요. 예약 내역도 없어요.', '보류'],
    ['s1e08-t3', '제 고향에서도 명절에는 가족이 모여요. 그런데 음식은 많이 달라요.', '확실'], ['s1e08-t3', '우리 고향에서도 명절엔 가족이 다 모여. 근데 음식은 많이 달라.', '끝맺음'], ['s1e08-t3', '제 고향에서도 명절에는 가족이 다 모입니다. 그리고 먹는 음식도 똑같습니다.', '보류'],
    ['s1e08-t4', '교수님이 과제 다 했는지 물어보셨어.', '확실'], ['s1e08-t4', '교수님이 너 과제 다 했냐고 물어보셨어요.', '끝맺음'], ['s1e08-t4', '교수님이 너 과제 다 했다고 말하셨어.', '보류'],
    ['s1e08-t5', '그동안 정말 고마웠어요. 여러분 덕분에 많이 배웠어요.', '확실'], ['s1e08-t5', '그동안 진짜 고마웠어. 너희 덕분에 많이 배웠어.', '끝맺음'], ['s1e08-t5', '그동안 정말 감사했습니다. 여러분 때문에 많이 힘들었습니다.', '보류'],
    ['s1e08-t6', '선배 덕분에 첫 학기를 잘 보냈어요. 정말 감사했어요.', '확실'], ['s1e08-t6', '선배 덕분에 첫 학기 잘 버텼어. 진짜 고마웠어.', '끝맺음'],
    // 교차 검수 반영(ep08 도우미, 12-04)
    ['s1e08-1', '지각이 왜 많았는지 말씀드리러 왔습니다.', '보류'], ['s1e08-1', '결석이 왜 많았는지 여쭤보러 왔습니다.', '보류'], ['s1e08-1', '왜 결석했는지 설명드리려고요.', '확실'], ['s1e08-1', '결석이 많아서 이유를 말씀드리려고요.', '확실'],
    ['s1e08-2', '동아리 회의를 준비하느라 수업에 많이 빠졌습니다.', '보류'], ['s1e08-2', '학교 축제 공연을 준비하느라 동아리 모임에 많이 빠졌습니다.', '보류'], ['s1e08-2', '공연 준비로 바빠서 수업에 빠졌습니다.', '확실'],
    ['s1e08-3', '네, 학교 축제라서 표는 안 받아요.', '보류'], ['s1e08-3', '네, 시청 행사라서 돈은 받지 않습니다.', '보류'], ['s1e08-3', '네, 학교 축제라서 안 받아요.', '확실'], ['s1e08-3', '네, 축제라서 돈은 안 받아요.', '확실'],
    ['s1e08-4', '철거 유예래요. 도서관 그대로 써도 된대요.', '보류'], ['s1e08-4', '공사 유예래요. 카페 그대로 써도 된대요.', '보류'], ['s1e08-4', '카페 철거가 미뤄졌대요. 계속 쓸 수 있대요.', '확실'], ['s1e08-4', '유예래요. 카페 계속 써도 된대요.', '확실'],
    ['s1e08-5', '저희 어머니는 전화하면 먼저 잘 지내는지 묻습니다. 일본에서는 밥을 먹었는지 묻습니다.', '보류'], ['s1e08-5', '한국에서는 먼저 잘 지내는지 묻습니다. 저희 어머니는 전화하면 밥을 먹었는지 묻습니다.', '보류'], ['s1e08-5', '저희 어머니는 전화하면 먼저 잘 지내는지 묻습니다. 한국에서는 밥을 언제 먹었는지 묻습니다.', '보류'],
    ['s1e08-5', '엄마는 잘 있냐고 해요. 한국에서는 밥 먹었냐고 해요.', '확실'],
    ['s1e08-5-bap', '저희 어머니도 전화하면 먼저 밥을 먹었는지 묻습니다. 그런데 한국에서는 시간에 따라 말이 달라집니다.', '보류'], ['s1e08-5-bap', '저희 어머니는 누구에게 묻는지에 따라 말이 달라집니다. 그런데 한국에서는 전화하면 먼저 밥을 먹었는지 묻습니다.', '보류'],
    ['s1e08-5-bap', '저희 어머니도 전화하면 먼저 밥을 먹었는지 묻습니다. 그런데 한국에서는 누구에게 묻는지에 따라 밥이 달라집니다.', '보류'], ['s1e08-5-bap', '엄마도 밥 먹었냐고 해요. 한국에선 상대에 따라 말이 달라요.', '확실'],
    ['s1e08-6', '한국 사람들은 자주 밥을 먹었냐고 물어요.', '보류'], ['s1e08-6', '그럼 일본 사람들은 왜 밥을 먹었냐고 물을까요?', '보류'], ['s1e08-6', '왜 밥 먹었냐고 물어요?', '확실'],
    ['s1e08-6-bap', '그럼 교수님께도 밥 뭐 먹었냐고 물을까요?', '보류'], ['s1e08-6-bap', '그럼 교수님한테도 밥을 먹었냐고 물어볼까요?', '확실'],
    ['s1e08-7', '하린아, 이 휴대폰을 맨 앞 오른쪽에 놓아 줘.', '보류'], ['s1e08-7', '하린아, 이 가방 좀 맨 앞 가운데에 놓아 줘.', '보류'], ['s1e08-7', '하린아, 부탁 하나만. 통화 걸어 둘게. 이 휴대폰 좀 맨 뒤 가운데에 놓아 줘.', '보류'], ['s1e08-7', '하린아, 앞줄 가운데 폰 놔 줘.', '확실'],
    ['s1e08-7', '하린아, 이 휴대폰 맨 앞 가운데에 놔 줄래?', '확실'], ['s1e08-7', '하린아, 이 휴대폰 맨 앞 가운데에 놔 줄 수 있어?', '확실'],
    ['s1e08-8', '우리 엄마 자리예요. 표를 팔았어요.', '보류'], ['s1e08-8', '엄마 자리예요. 여기 표 있어요.', '확실'],
    ['s1e08-9', '밥 먹었냐고 물어봐요.', '끝맺음'], ['s1e08-9', '오늘 뭐 먹었냐고 물어봐.', '보류'], ['s1e08-9', '밥 뭐 먹었냐고 물어봐.', '보류'], ['s1e08-9', '식사하셨냐고 물어봐.', '확실'],
    ['s1e08-i1', '아니요, 혼자 한 게 아니에요. 제 춤을 고쳐 준 동기가 있었어요.', '보류'], ['s1e08-i1', '아뇨, 친구가 발음 고쳐 줬죠.', '보류'],
    ['s1e08-i2', '이름은 말 안 할게요. 그래도 하린이는 듣고 있을 거예요.', '보류'], ['s1e08-i2', '나이는 말하지 않을게요. 그래도 그 친구는 듣고 있을 거예요.', '보류'],
    ['s1e08-a6', '아니요, 제가 고친 대사예요. 그 줄을 믿어 준 기자님께 감사드려요.', '보류'], ['s1e08-a6', '아니요, 제가 바꾼 대사예요. 감독님, 감사합니다.', '확실'],
    ['s1e08-t1', '과제를 마무리하느라 과제 제출이 늦었습니다. 죄송합니다.', '보류'], ['s1e08-t1', '과제가 많아서 답장이 늦었어요. 죄송해요.', '확실'], ['s1e08-t1', '과제 때문에 답장이 늦어서 죄송합니다.', '확실'],
    ['s1e08-t2', '여기 친구가 예약한 자리예요. 예약 내역도 있어요.', '보류'], ['s1e08-t2', '죄송한데 제가 예약했어요. 예약 내역 보여 드릴게요.', '확실'],
    ['s1e08-t3', '제 고향에서도 명절에는 가족이 흩어집니다. 그런데 먹는 음식은 많이 다릅니다.', '보류'], ['s1e08-t3', '우리나라도 명절에 가족이 모여요. 그런데 음식이 달라요.', '확실'],
    ['s1e08-t4', '조교님이 너 과제 다 했냐고 물어보셨어.', '보류'], ['s1e08-t4', '교수님이 너 발표 다 했냐고 물어보셨어.', '보류'], ['s1e08-t4', '교수님이 너 과제 언제 했냐고 물어보셨어.', '보류'], ['s1e08-t4', '교수님이 너 숙제 다 했냐고 물어보셨어.', '확실'],
    ['s1e08-t4', '교수님이 너 과제 했냐고 물어보셨어.', '확실'],
    ['s1e08-t5', '그동안 정말 감사했습니다. 다른 반 친구들 덕분에 많이 배웠습니다.', '보류'], ['s1e08-t5', '감사해요. 덕분에 배웠어요.', '확실'],
    ['s1e08-t6', '친구들 덕분에 첫 학기를 잘 버텼어요. 정말 고마웠어요.', '보류'], ['s1e08-t6', '선배 덕분에 마지막 학기를 잘 버텼어요. 정말 고마웠어요.', '보류'], ['s1e08-t6', '덕분이에요. 감사해요.', '확실'], ['s1e08-t6', '선배가 도와줘서 첫 학기를 잘 버텼어요. 고마워요.', '확실'],
    ['s1e08-t2', '여기 제가 예약한 자리예요. 취소 내역 보여 드릴게요.', '보류'],
    ['s1e08-6-bap', '그럼 교수님께서도 밥 먹었냐고 물을까요?', '보류'], ['s1e08-6-bap', '교수님한테도 밥 드셨냐고 여쭤봐요?', '확실'], ['s1e08-6-bap', '그럼 교수님한테도 밥 먹었냐고 질문해요?', '확실'],
    // 12-05 GPT 검수 GA1: 옮긴 반말 「밥 먹었어」는 말하는 사람의 끝맺음이 아니다 — 노트 없이 보류(운영 7판 · 커밋된 8판과 같다).
    ['s1e08-6-bap', '그럼 교수님께도 밥 먹었어 물어봐도 될까요?', '보류'],
    // 12-05 GPT 4회차 GB3: 대사가 남의 말을 옮기는 줄이어도, 말하는 사람의 끝맺음 「물을까?」 뒤에 옮김 표지가 오면 확실한 통과가 아니라 보류다.
    ['s1e08-6-bap', '그럼 교수님께도 밥 먹었냐고 물을까? 이렇게 여쭤봐도 돼요?', '보류'],
    ['s1e08-1', '결석이 왜 많았는지 말씀드리러 갑니다.', '보류'],
    ['s1e08-2', '수업을 준비하느라 학교 축제 공연에 많이 빠졌습니다.', '보류'], ['s1e08-2', '공연 준비 때문에 강의에 자주 못 갔어요.', '확실'], ['s1e08-2', '숙제를 준비하느라 수업에 많이 빠졌습니다.', '보류'], ['s1e08-2', '학교 영화제를 준비하느라 수업에 많이 빠졌어요.', '확실'], ['s1e08-2', '축제 준비 때문에 결석을 많이 했어요.', '확실'],
    ['s1e08-3', '네, 학교 축제라서 돈은 내지 않습니다.', '보류'], ['s1e08-3', '네, 출연료는 없어요.', '확실'], ['s1e08-3', '네, 돈은 안 받아요.', '확실'], ['s1e08-3', '네, 학교 영화제라서 돈은 안 받아요.', '확실'],
    ['s1e08-4', '철거 유예래요. 다른 카페를 써도 된대요.', '보류'], ['s1e08-4', '철거 유예래요. 카페 써도 된대요.', '확실'],
    ['s1e08-5', '저희 어머니는 전화하면 먼저 잘 지내는지 묻습니다. 한국에서는 밥을 먹었는지 대답합니다.', '보류'],
    ['s1e08-5-bap', '우리 엄마도 밥 먹었냐고 물어봐요. 그런데 한국에서는 누구에게 묻는지에 따라 뜻이 달라집니다.', '보류'],
    ['s1e08-6', '한국 사람들은 왜 식사 여부를 물어봐요?', '확실'],
    ['s1e08-i2', '이름은 말할게요. 어차피 그 친구는 안 듣고 있을 거예요.', '보류'],
    ['s1e08-8', '우리 어머니 자리는 저기예요. 표도 있어요.', '보류'],
    ['s1e08-t4', '교수님이 내가 과제 다 했냐고 물어보셨어.', '보류'], ['s1e08-t4', '교수님이 너 과제 다 냈냐고 물어보셨어.', '보류'], ['s1e08-t4', '교수님이 너 과제 다 끝냈냐고 물어보셨어.', '확실'],
    ['s1e08-i1', '아니요, 밤 연습실에서 제 발음을 고쳐 준 동기가 있었어요.', '확실'], ['s1e08-i1', '아니요, 친구가 제 발음을 고쳐 줬어요.', '확실'], ['s1e08-i1', '제 발음을 고쳐 준 동기는 없어요. 제가 혼자 했어요.', '보류'],
    ['s1e08-i2', '이름은 비밀이에요. 그래도 그 친구는 듣고 있을 거예요.', '보류'],
    ['s1e08-i2', '이름은 비밀이에요. 그래도 그 친구는 안 듣고 있을 거예요.', '보류'],
    // 8화 1회차 검수 뒤(12-05): 꿈 장면 줄은 짧은 맞는 대답이 길이 노트를 받지 않게 최소 음절을 낮추고, 처음 보는 대사는 다른 사실(아르바이트 · 점심 · 모이는 날)이 확실한 통과가 되지 않게 핵심 말을 더했다.
    // 「약 내 · 너 · 했 · 여러분」 조각은 닮은 말(취소 내역 · 내가 · 냈냐고 · 다른 반 친구들)을 거르는 장치라 남긴다(채점 기준의 「닮은 말을 가르는 핵심 말」).
    ['s1e08-i2', '이름은 말하지 않을게요.', '보류'], ['s1e08-i2', '이름은 비밀로 할게요.', '보류'], ['s1e08-i2', '비밀로 할게요. 듣고 있겠죠.', '보류'], ['s1e08-i2', '말 안 할게요.', '짧음'],
    ['s1e08-t1', '아르바이트를 하느라 답장이 늦었습니다. 죄송합니다.', '보류'], ['s1e08-t1', '알바를 하느라 답장이 늦었습니다. 죄송합니다.', '보류'], ['s1e08-t1', '과제를 마무리하느라 답장이 늦었습니다.', '보류'],
    ['s1e08-t1', '과제를 하느라 답장을 늦게 드려서 죄송합니다.', '확실'], ['s1e08-t1', '과제를 끝내느라 답변이 늦었습니다. 죄송합니다.', '확실'],
    ['s1e08-t2', '죄송하지만 여기는 제가 예약한 자리입니다. 예약 내역도 있습니다.', '확실'], ['s1e08-t2', '죄송한데 여기 제가 예약한 자리거든요. 예약 기록도 있어요.', '확실'], ['s1e08-t2', '여기 제가 예약한 자리예요. 취소 기록도 있어요.', '보류'],
    ['s1e08-t3', '제 고향은 명절에 가족이 모이는 날도 다르고 먹는 음식도 많이 다릅니다.', '보류'], ['s1e08-t3', '제 고향에서도 명절에는 가족이 함께 지냅니다. 하지만 음식은 차이가 있습니다.', '확실'], ['s1e08-t3', '제 고향에서도 명절에는 가족이 모이는데, 음식은 많이 다릅니다.', '확실'],
    ['s1e08-t4', '교수님이 과제 다 마쳤냐고 물어보셨어.', '확실'], ['s1e08-t4', '교수님께서 리포트 다 했냐고 물어보셨어.', '확실'],
    ['s1e08-t5', '교수님, 가르쳐 주셔서 감사합니다. 많이 배웠습니다.', '확실'], ['s1e08-t5', '그동안 감사드립니다. 모두들 덕분에 많이 배울 수 있었습니다.', '확실'], ['s1e08-t5', '그동안 감사드립니다. 다들 덕분에 많이 배울 수 있었습니다.', '보류'],
    ['s1e08-t6', '선배님 덕분이에요. 오늘 점심 정말 감사했어요.', '보류'], ['s1e08-t6', '선배가 도와줘서 오늘 숙제를 다 끝냈어요. 정말 고마워요.', '보류'],
    ['s1e08-t6', '선배님이 챙겨 주셔서 이번 학기를 잘 마쳤어요. 감사합니다.', '확실'], ['s1e08-t6', '선배 덕분에 첫 학기를 잘 버텼습니다. 감사합니다.', '확실'],
    // 2회차 검수 뒤(12-05): 「많이」를 핵심 말로 더해 「조금 배웠습니다」를 거른다.
    ['s1e08-t5', '그동안 정말 감사했습니다. 여러분 덕분에 조금 배웠습니다.', '보류'], ['s1e08-t5', '그동안 감사했어요. 여러분 덕분에 정말 많은 것을 배웠어요.', '확실'],
    // 3회차 검수 뒤(12-05): 열한 음절의 맞는 대답 「제 자리예요. 예약 내역 있어요.」에 길이 노트를 주지 않는다.
    ['s1e08-t2', '제 자리예요. 예약 내역 있어요.', '확실'], ['s1e08-t2', '여기 제 자리예요.', '짧음'],
    // 12-10 말이 바뀐 줄과 재오디션 물음: 라디오 답, 무대 인사, 객석 질문 넷씩.
    ['s1e08-i1', '아니요, 혼자 한 게 아니에요. 감독님이 도와주셨어요.', '보류'],
    ['s1e08-i2', '이름은 말 안 할게요. 지금 무대 뒤에서 제일 바빠요.', '확실'], ['s1e08-i2', '이름은 말 안 할게. 지금도 무대 뒤에서 제일 바쁠 거야.', '끝맺음'], ['s1e08-i2', '이름은 말할게요. 지금 무대 뒤에서 제일 바쁠 거예요.', '보류'], ['s1e08-i2', '이름은 말 안 할게요. 지금 무대 뒤에서 제일 한가할 거예요.', '보류'],
    ['s1e08-i3', '안녕하세요. 처음에는 제가 이 무대에 서도 되나 싶었어요. 다섯이 같이 서서 그런지 덜 떨렸어요.', '확실'], ['s1e08-i3', '안녕. 처음엔 내가 이 무대에 서도 되나 싶었어. 다섯이 같이 서서인지 생각보다 덜 떨렸어.', '끝맺음'], ['s1e08-i3', '안녕하세요. 처음엔 제가 이 무대에 서도 되나 싶었어요. 다섯이 같이 서서인지 생각보다 더 떨렸어요.', '보류'], ['s1e08-i3', '안녕하세요. 처음엔 제가 이 무대에 서도 되나 싶었어요. 감사합니다.', '보류'],
    ['s1e08-i4', '안녕하십니까. 처음엔 제가 이 무대에 서도 되나 싶었습니다. 다섯이 같이 서서인지 생각보다 덜 떨렸습니다.', '확실'], ['s1e08-i4', '안녕하세요. 처음엔 제가 이 무대에 서도 되나 싶었어요. 다섯이 같이 서서인지 생각보다 더 떨렸어요.', '보류'],
    ['s1e08-i5', '아직 잘 몰라요. 그래서 매일 재밌어요.', '확실'], ['s1e08-i5', '아직 잘 몰라. 그래서 매일 재밌어.', '끝맺음'], ['s1e08-i5', '아직 잘 몰라요. 그래도 매일 재밌어요.', '보류'], ['s1e08-i5', '이제 잘 알아요. 그래서 매일 재밌어요.', '보류'],
    ['s1e08-i6', '첫 소절에서 늦을 뻔했어요. 멤버들한테 고마워요.', '확실'], ['s1e08-i6', '춤을 틀릴 뻔했어요. 옆에서 도와줘서 고마웠어요.', '확실'], ['s1e08-i6', '아까 첫 소절에서 늦을 뻔했어. 멤버들한테 정말 고마워.', '끝맺음'], ['s1e08-i6', '아까 첫 소절에서 반 박자 늦었어요. 멤버들이 화났어요.', '보류'], ['s1e08-i6', '아찔한 순간은 없었어요.', '보류'],
    ['s1e08-i7', '부를수록 더 좋아졌어요. 친구들 덕분이에요.', '확실'], ['s1e08-i7', '연습하면서 좋아졌어요. 같이 연습해 준 친구들한테 고마워요.', '확실'], ['s1e08-i7', '연습할수록 이 노래가 더 좋아졌어. 친구들 덕분이야.', '끝맺음'], ['s1e08-i7', '연습할수록 이 노래가 싫어졌어요.', '보류'], ['s1e08-i7', '아니요, 처음에는 어려웠어요.', '보류'],
    ['s1e08-i6-b2', '다 같이 손을 잡았어요. 정말 고마웠어요.', '확실'], ['s1e08-i6-b2', '물을 마셨어요.', '확실'], ['s1e08-i6-b2', '다 같이 손을 포개고 숨을 골랐어. 정말 고마웠어.', '끝맺음'], ['s1e08-i6-b2', '아무것도 안 했어요. 그냥 서 있었어요.', '보류'],
    ['s1e08-i7-b2', '룸메이트예요. 매일 도와줘서 정말 고마워요.', '확실'], ['s1e08-i7-b2', '같은 반 친구예요. 정말 고마워요.', '확실'], ['s1e08-i7-b2', '같은 과 동기야. 매일 도와줘서 정말 고마워.', '끝맺음'], ['s1e08-i7-b2', '아직 친구가 없어요.', '보류'],
    ['s1e08-i6-b3', '드라마를 보면서 공부했어요. 친구들한테 고마워요.', '확실'], ['s1e08-i6-b3', '매일 노래를 들었어요. 도와준 친구들 덕분이에요.', '확실'], ['s1e08-i6-b3', '노래 가사를 매일 따라 불렀어. 친구들한테 고마워.', '끝맺음'], ['s1e08-i6-b3', '한국어 공부는 안 했어요.', '보류'],
    ['s1e08-i7-b3', '서로 기다리는 거요. 멤버들 덕분이에요.', '확실'], ['s1e08-i7-b3', '밥 챙기는 거요. 정말 고마워요.', '확실'], ['s1e08-i7-b3', '밥부터 챙기는 거. 먼저 챙겨 준 멤버들 덕분이야.', '끝맺음'], ['s1e08-i7-b3', '아직 배운 게 없어요.', '보류'],
    ['s1e08-i6-b4', '푹 자고 싶어요. 오늘 정말 고마웠어요.', '확실'], ['s1e08-i6-b4', '멤버들이랑 치킨을 먹고 싶어요. 정말 고맙습니다.', '확실'], ['s1e08-i6-b4', '다 같이 밥 먹고 싶어. 멤버들한테 고맙다고 할 거야.', '끝맺음'], ['s1e08-i6-b4', '무대가 끝나서 슬퍼요.', '보류'],
    ['s1e08-i7-b4', '별 같아요. 와 주셔서 감사합니다.', '확실'], ['s1e08-i7-b4', '정말 예뻐요. 감사해요.', '확실'], ['s1e08-i7-b4', '별이 가득한 하늘 같아. 같이 흔들어 줘서 정말 고마워.', '끝맺음'], ['s1e08-i7-b4', '눈이 나빠서 잘 안 보여요.', '보류'],
    ['s1e08-a3', '안녕하세요. 처음에는 제가 주인공을 맡아도 되나 싶었어요. 다들 옆에 있어서 그런지 생각보다 덜 떨려요.', '확실'], ['s1e08-a3', '안녕. 처음엔 내가 주연을 맡아도 되나 싶었어. 다들 옆에 있어서인지 생각보다 덜 떨려.', '끝맺음'], ['s1e08-a3', '안녕하세요. 처음엔 제가 주연을 맡아도 되나 싶었어요. 다들 옆에 있어서인지 생각보다 더 떨려요.', '보류'], ['s1e08-a3', '안녕하세요. 처음엔 제가 주연을 맡아도 되나 싶었어요. 감사합니다.', '빠짐'],
    ['s1e08-a4', '안녕하십니까. 처음엔 제가 주연을 맡아도 되나 싶었습니다. 다들 옆에 있어서인지 생각보다 덜 떨립니다.', '확실'], ['s1e08-a4', '안녕하세요. 처음엔 제가 조연을 맡아도 되나 싶었어요. 다들 옆에 있어서인지 생각보다 덜 떨려요.', '보류'],
    ['s1e08-a5', '해가 빨리 져서 못 찍을 뻔했어요. 스태프분들께 감사합니다.', '확실'], ['s1e08-a5', '해가 너무 빨리 져서 다 못 찍을 뻔했어. 같이 뛰어 준 스태프분들한테 정말 고마워.', '끝맺음'], ['s1e08-a5', '하나도 안 힘들었어요. 재미있었어요.', '보류'], ['s1e08-a5', '더워서 힘들었어요.', '보류'], ['s1e08-a5', '더워요.', '짧음'], ['s1e08-a6', '아니요, 제가 직접 고쳤어요.', '보류'],
    ['s1e08-a5-b2', '너무 놀랐어요. 정말 감사합니다.', '확실'], ['s1e08-a5-b2', '꿈 같았어요. 믿어 주셔서 감사해요.', '확실'], ['s1e08-a5-b2', '처음엔 믿기지 않았어. 믿어 준 분들한테 정말 고마워.', '끝맺음'], ['s1e08-a5-b2', '별로 기쁘지 않았어요.', '보류'],
    ['s1e08-a6-b2', '저를 도와주는 사람들이에요. 정말 고마워요.', '확실'], ['s1e08-a6-b2', '내 대사를 끝까지 기다려 주는 사람들이야. 그래서 정말 고마워.', '끝맺음'], ['s1e08-a6-b2', '잘 모르는 사람들이에요.', '보류'],
    ['s1e08-a5-b3', '매일 소리 내서 읽었어요. 친구 덕분이에요.', '확실'], ['s1e08-a5-b3', '친구랑 같이 연습했어요. 정말 고마워요.', '확실'], ['s1e08-a5-b3', '소리 내어 읽을수록 장면이 그려졌어. 같이 맞춰 준 친구 덕분이야.', '끝맺음'], ['s1e08-a5-b3', '아직 다 못 외웠어요.', '보류'],
    ['s1e08-a6-b3', '괜찮다는 말이요. 정말 고마워요.', '확실'], ['s1e08-a6-b3', '밥 먹고 하자는 말이에요. 감사합니다.', '확실'], ['s1e08-a6-b3', '밥부터 먹고 하자는 말이야. 그 말 해 준 사람들한테 정말 고마워.', '끝맺음'], ['s1e08-a6-b3', '기억에 남는 말은 없어요.', '보류'],
    ['s1e08-a5-b4', '유학생이 친구를 만나는 이야기예요. 봐 주셔서 감사합니다.', '확실'], ['s1e08-a5-b4', '따뜻한 드라마예요. 정말 감사해요.', '확실'], ['s1e08-a5-b4', '서울에 막 온 사람의 이야기야. 끝까지 봐 줘서 고마워.', '끝맺음'], ['s1e08-a5-b4', '한마디로 말하기 어려워요.', '보류'],
    ['s1e08-a6-b4', '아직도 떨려요. 와 주셔서 감사합니다.', '확실'], ['s1e08-a6-b4', '화면 속 제가 조금 부끄러워요. 정말 감사해요.', '확실'], ['s1e08-a6-b4', '내가 저 화면 안에 있다는 게 아직 신기해. 보러 와 줘서 정말 고마워.', '끝맺음'], ['s1e08-a6-b4', '아무 생각도 안 했어요.', '보류'],
  ],
};

// 사람 눈의 기대와 판정기의 판정이 어긋나는 말(2026-12-10). 기대를 판정기에 맞춰 고치지 않고 [줄, 말, 사람의 기대, 지금 판정]으로 적어 둔다.
// 판정기나 명세가 고쳐져 판정이 달라지면 아래 시험이 알려 준다. 그때 기대와 맞으면 위 사례로 옮긴다.
// 앞의 둘은 뜻이 바뀐 말을 확실로 센 것이라 무겁고, 나머지는 맞는 말을 보류로 두거나 반말 끝을 놓친 것이다(장면은 이어지고 혼자 해냄으로만 세지 않는다).
const KNOWN_MISJUDGED = [
  ['s1e06-8', '죄송해요. 선배가 자꾸 늦었어요. 처음부터 다시 맞춰 볼까요?', '보류', '확실'],
  ['s1e08-i4', '안녕하세요. 처음엔 제가 이 무대에 서도 되나 싶었어요. 혼자 서서인지 생각보다 덜 떨렸어요.', '보류', '확실'],
  ['s1e02-a2-b4', '네, 한국 친구가 두 명 있어요.', '확실', '보류'],
  ['s1e04-a2-b2', '그럼 내가 먼저 가서 연습실 예약할게.', '확실', '보류'],
  ['s1e04-a2-b2', '그럼 내가 먼저 연습실 예약할게.', '확실', '보류'],
  ['s1e04-a1-b3', '내일 오후에 만나자. 나도 오후가 좋아.', '확실', '보류'],
  ['s1e04-a2-b3', '그럼 바로 시작하자. 대본은 다 외워 갈게.', '확실', '보류'],
  ['s1e04-a2-b4', '내일 오래 하자. 밥은 꼭 먹고 하자.', '확실', '보류'],
  ['s1e06-10:actor.hyeong.noctin', '지금 기숙사야. 방금 왔어.', '확실', '보류'],
  ['s1e06-10:actor.hyeong.noctin', '지금 기숙사 가는 길이야. 방금 바다에서 왔어.', '확실', '보류'],
  ['s1e06-10:idol.seonbae.rivet', '방금 기숙사에 도착했어.', '확실', '보류'],
  ['s1e06-a8-b2', '한강이야. 밤에 가면 예뻐.', '확실', '보류'],
  ['s1e06-a8-b2', '학교 옥상이 좋아. 조용해서 편해.', '확실', '보류'],
  ['s1e06-a8-b3', '친구들 만나고 싶어. 진짜 보고 싶어.', '확실', '보류'],
  ['s1e06-a8-b3', '가족들이랑 밥 먹고 싶어.', '확실', '보류'],
  ['s1e06-a8-b3', '엄마 밥 먹을 거야.', '확실', '보류'],
  ['s1e06-a8-b4', '응, 선생님이 발음 좋다고 했어. 진짜 기뻤어.', '확실', '보류'],
  ['s1e07-a3', '일정이 또 바뀌어서 오전 수업이랑 겹쳤어. 먼저 말하는 거야.', '끝맺음', '보류'],
  ['s1e08-i2', '이름은 말 안 할게요. 그 친구가 듣고 있을 거예요.', '확실', '보류'],
  ['s1e08-i2', '이름은 말 안 할게요. 그래도 듣고 있을 거예요.', '확실', '보류'],
  ['s1e08-i2', '누군지 말 안 할게요. 그래도 그 친구는 듣고 있을 거예요.', '확실', '보류'],
  ['s1e08-i2', '이름은 말 안 할게요. 그 친구는 알고 있을 거예요.', '확실', '보류'],
  ['s1e08-i2', '이름은 말 안 할게요. 그래도 그 동기는 듣고 있을 거예요.', '확실', '보류'],
  ['s1e08-i2', '이름은 말 안 할게요. 그래도 그 친구는 듣고 있겠죠.', '확실', '보류'],
  ['s1e08-i1', '아니요, 밤늦게 제 발음을 잡아 준 친구가 있었어요.', '확실', '보류'],
  ['s1e08-i2', '비밀이에요. 지금도 무대 뒤에서 뛰어다니고 있을 거예요.', '확실', '보류'],
  ['s1e08-i5', '아직 잘 몰라서 매일 재미있어요.', '확실', '보류'],
  ['s1e08-i6', '아까 마이크를 떨어뜨릴 뻔했어요.', '확실', '보류'],
  ['s1e08-a5', '너무 추워서 대사를 틀릴 뻔했어요. 같이 해 주셔서 감사해요.', '확실', '보류'],
  ['s1e08-a6-b2', '아주 따뜻한 사람들이에요.', '확실', '보류'],
];
function outcome(r) {
  if (r.verdict === 'pass') return r.sure ? '확실' : '보류';
  if (r.verdict === 'note') return r.note.kind === 'ending' ? '끝맺음' : r.note.kind === 'length' ? '짧음' : r.note.kind === 'call-wrong' ? `틀린호칭:${r.note.got}` : r.note.kind === 'call-unheard' ? '호칭없음' : `빠짐:${r.note.word}`;
  return String(r.verdict);
}
// 사례를 거는 줄: 장면과 꿈 장면의 학생 줄, 처음 보는 대사, 재오디션 물음의 줄. 부르는 말 표가 있는 줄은 칸 여덟로 펼친다.
const caseLines = e => [...linesOf(e), ...reauditionRows(e).map(row => ({ row, kind: 'reaudition', spec: specOf(row) }))];
const caseSpecs = e => new Map(caseLines(e).flatMap(l => cellSpecs(l.spec)).map(spec => [spec.id, spec]));
for (const ep of present) {
  test(`${ep} 학생이 할 법한 말을 판정기가 뜻대로 가른다`, () => {
    // 부르는 말 표가 있는 줄은 칸 항목 id(줄 id:문.addr.team, talk 은행과 같다)로 사례를 건다.
    const byId = caseSpecs(mods[ep].default);
    const ofLine = (id, c) => c[0] === id || c[0].startsWith(`${id}:`);
    const cases = CASES[ep] || [];
    assert.ok(cases.length >= 20, `${ep} 사례가 적다(${cases.length})`);
    const wrong = [];
    for (const [id, heard, want] of cases) {
      const spec = byId.get(id);
      assert.ok(spec, `없는 줄 ${id}`);
      const got = outcome(judge.judgeLine(spec, { transcript: heard }));
      if (!(got === want || (want === '빠짐' && got.startsWith('빠짐:')))) wrong.push(`${id} 「${heard}」 기대 ${want}, 판정 ${got}`);
    }
    assert.deepEqual(wrong, [], '오판');
    // 줄마다 높임이 어긋난 말 하나는 잡혀야 한다(끝맺음 노트). 테이크와 후보 줄은 대사 카드라 끝맺음 대신,
    // 뜻이나 높임을 바꾼 말이 확실로 세어지지 않는 사례가 줄마다 하나는 있어야 한다.
    const caught = new Set(cases.filter(c => c[2] === '끝맺음').map(c => c[0].split(':')[0]));
    for (const l of caseLines(mods[ep].default)) {
      if (!l.row.테이크 && !l.cand && l.kind !== 'take') assert.ok(caught.has(l.spec.id) || cases.some(c => ofLine(l.spec.id, c) && /^(빠짐|틀린호칭|호칭없음)/.test(c[2])), `${l.spec.id}에 잡히는 사례가 없다`);
      else assert.ok(cases.some(c => ofLine(l.spec.id, c) && c[2] !== '확실'), `테이크 · 후보 ${l.spec.id}에 확실이 아닌 사례가 없다`);
    }
  });
}

test('문마다 다르게 적은 학생 줄(꿈판)은 두 문의 말이 모두 그 줄의 명세로 확실히 통과한다', () => {
  // 명세는 한 줄에 하나라, 한 문의 모범 대사가 그 명세에서 걸리면 그 문의 학생만 맞게 말하고도 노트를 받는다(6화 s1e06-a8).
  let n = 0;
  for (const ep of present) for (const row of [...walk(mods[ep].default).map(w => w.row), ...reauditionRows(mods[ep].default)]) {
    if (!isJudged(row) || !row.꿈판) continue;
    for (const [문, v] of Object.entries(row.꿈판)) if (v.말) { n += 1; assert.equal(outcome(judge.judgeLine(specOf(row), { transcript: v.말 })), '확실', `${row.id} ${문} 「${v.말}」`); }
    assert.equal(outcome(judge.judgeLine(specOf(row), { transcript: row.말 })), '확실', `${row.id} 「${row.말}」`);
  }
  assert.ok(present.length !== EPS.length || n >= 2, `문마다 다른 학생 말 ${n}`); // 6화 s1e06-a8의 반말과 존댓말
});

test('사람의 기대와 판정이 어긋나는 말은 목록 그대로다(고쳐지면 사례로 옮긴다)', () => {
  const specs = new Map(present.flatMap(ep => [...caseSpecs(mods[ep].default)]));
  const moved = [];
  for (const [id, heard, want, now] of KNOWN_MISJUDGED) {
    if (!mods[`ep0${id[4]}`]) continue;
    assert.ok(specs.has(id), `없는 줄 ${id}`);
    assert.notEqual(want, now, `${id} 기대와 판정이 같으면 사례로 옮긴다`);
    const got = outcome(judge.judgeLine(specs.get(id), { transcript: heard }));
    if (got !== now) moved.push(`${id} 「${heard}」 ${now} → ${got}(기대 ${want})`);
  }
  assert.deepEqual(moved, [], '판정이 달라진 말');
});

// ⑥ 1화 대사 은행 빌더(tools/build-world-speaking-talk.mjs)를 고치지 않고 1화와 2~8화를 함께 넘긴다.
// 장면 줄 · 꿈 두 판 · 고른 후보 · 나라별 줄 · 처음 보는 대사가 하나도 빠지지 않고, 명세가 대본과 같아야 한다(12-04 GPT 검수 B1 · B2 · C1 · C2 · D1 · D2 · E1).
const builder = await load('tools/build-world-speaking-talk.mjs');
test('1화 대사 은행 빌더가 2~8화를 그대로 읽고 판정 줄을 하나도 빠뜨리지 않는다', () => {
  const episodes = present.map(ep => mods[ep].default);
  const built = builder.dramaLines([ep01, ...episodes]); // 명세가 어긋나거나 id가 겹치면 여기서 멈춘다
  const bank = new Map(built.map(l => [l.id, l]));
  const want = new Map(), rows = new Map();
  for (const e of episodes) for (const w of walk(e)) if (w.row.id) rows.set(w.row.id, w.row);
  for (const e of episodes) for (const l of linesOf(e)) {
    // 첫 후보는 고르는 줄의 id를, 둘째부터는 -c2, -c3 id를 쓴다.
    const [base, k] = l.spec.id.split('#');
    const id = Number(k) > 1 ? `${base}-c${k}` : base;
    // 부르는 말 표가 있는 줄은 은행에 칸 여덟 항목(줄 id:문.addr.team)으로 실린다(설계 3-5, GPT 검수 GA1의 자리).
    if (l.spec.부르는말 != null) for (const cell of cellSpecs({ ...l.spec, id })) want.set(cell.id, cell);
    else want.set(id, l.spec);
  }
  // 대본 없는 물음 벌 2~4의 줄(-b2 ~ -b4, 존댓말은 -yo)도 은행에 실린다. 재오디션에서 학생이 실제로 말하고 판정을 받는 줄이다(설계 3-4, 구현 계약 6).
  const reaud = episodes.flatMap(reauditionRows);
  assert.ok(present.length !== EPS.length || reaud.length >= 33, `재오디션 줄 ${reaud.length}`); // 2화 두 판 12, 4화 6, 6화 9(끝 줄은 말투마다), 8화 두 판 12에서 하한만 본다
  for (const row of reaud) { assert.match(row.id, /-b[2-4](-yo)?$/); want.set(row.id, specOf(row)); }
  // 5화에 고른 줄을 다시 말하는 슬롯 줄도 후보마다 한 줄이다.
  for (const row of rows.values()) if (row.슬롯?.고른곳) (rows.get(row.슬롯.고른곳)?.후보 || assert.fail(`${row.id}의 고른곳 ${row.슬롯.고른곳}에 후보가 없다`)).forEach((c, k) => { if (k) want.set(`${row.id}-c${k + 1}`, { line: c.말, ...c.명세 }); });
  const mine = new Set(episodes.map(e => e.id));
  assert.deepEqual(built.filter(l => mine.has(l.episode)).map(l => l.id).sort(), [...want.keys()].sort(), '대사 은행에 실린 줄');
  for (const [id, spec] of want) assert.deepEqual({ ...bank.get(id).spec, id: '' }, { ...spec, id: '' }, `${id}의 명세가 대본과 다르다`);
  // 후보 줄의 앞말은 고르는 줄의 앞말과 같다. 명세 검수자가 앞말을 보고 판단한다.
  for (const e of episodes) {
    const list = reviewUnit.dramaReviewRows(e), byRow = new Map(list.map(x => [x.row.id, x]));
    for (const x of list) if (/-c\d+$/.test(x.row.id)) {
      const base = byRow.get(x.row.id.replace(/-c\d+$/, ''));
      assert.equal(x.before?.말 ?? null, base.before?.말 ?? null, `${x.row.id} 앞말`);
    }
    // 재오디션 줄의 앞말은 그 벌의 물음이다. 벌 1의 물음이 앞말로 붙으면 검수자가 엉뚱한 답을 보게 된다.
    for (const day of e.촬영일) for (const v of Object.values(day.꿈?.판 || {})) for (const q of v.재오디션물음 || []) {
      const ask = q.앞.filter(r => r.누가).at(-1);
      assert.equal(byRow.get(q.줄.id)?.before?.말, ask.말, `${q.줄.id} 앞말`);
    }
    // 나라마다 말이 다른 줄의 앞말은 같은 나라의 줄이다. 나라마다 첫 줄은 상대 인물의 말을 받는다(12-04 GPT 검수 F1 · G1).
    const firsts = new Set();
    for (const x of list) if (x.row.나라) {
      assert.equal(x.before?.나라, x.row.나라, `${x.row.id}의 앞말이 다른 나라의 줄이다`);
      if (!firsts.has(x.row.나라)) { firsts.add(x.row.나라); assert.equal(x.before.누가, '교수', `${x.row.id}의 앞말`); assert.equal(x.before.말, '다음 발표, 시작할까요?'); }
    }
  }
});

// 12-05: 빌더가 1~8화를 기본으로 싣는다. 검수 도구는 대본 글의 「id:'<줄 id>',」 바로 뒤에 검수 표시를 단다(tools/topik-review.mjs markReviewed).
// 은행의 줄마다 그 자리가 대본에 꼭 한 번 있어야 통과 표시를 달 수 있다. 후보에서 편 줄(-c2 · -c3)은 회차 파일의 후보줄검수 목록이 그 자리다.
test('대사 은행 빌더는 1~8화를 기본으로 싣고, 은행의 줄마다 검수 표시를 달 자리가 대본에 한 번씩 있다', async () => {
  const names = ['ep01', ...EPS], files = names.map(ep => `experiences/drama/s1/${ep}.mjs`);
  assert.deepEqual(builder.EPISODE_FILES.map(f => path.relative(root, f).replace(/\\/g, '/')), files);
  const lines = builder.dramaLines(await builder.readEpisodes());
  const text = new Map(files.map(f => [f, readFileSync(path.join(root, f), 'utf8')]));
  for (const line of lines) {
    // 부르는 말 칸 항목(줄 id:문.addr.team)은 원문 줄 하나의 검수 표시를 물려받는다(검수 단위가 원문 줄이다).
    const slot = line.id.split(':')[0];
    const file = files[names.indexOf(`ep${line.episode.slice(-2)}`)], n = text.get(file).split(`id:'${slot}',`).length - 1;
    assert.equal(n, 1, `${line.id}의 검수 표시 자리가 ${file}에 ${n}번 있다`);
  }
  // 후보줄검수 목록에는 은행줄이 실제로 펴는 줄만 있다(대본을 고쳐 사라진 줄이 남지 않게).
  const ids = new Set(lines.map(l => l.id));
  for (const [file, src] of text) {
    const block = src.match(/const 후보줄검수=\[([\s\S]*?)\];/)?.[1] || '';
    for (const [, id] of block.matchAll(/id:'([^']+)'/g)) {
      assert.ok(ids.has(id), `${file} 후보줄검수의 ${id}는 은행에 없는 줄이다`);
      assert.match(id, /-c\d+$/, `${file} 후보줄검수의 ${id}는 후보에서 편 줄이 아니다`);
    }
  }
});

test('후보에서 편 줄은 고르는 줄의 검수 표시를 물려받지 않고 후보줄검수 목록의 표시만 단다', () => {
  const { 은행줄 } = mods.ep02;
  const a = 'a'.repeat(16), b = 'b'.repeat(16), c = 'c'.repeat(16);
  const 꿈 = { 판: { 아이돌: { 줄: [{ 누가: '정실장', 말: '해 봐요.' }, { 누가: '학생', id: 'x-i1', 검수: 'passed', 검수지문: a, 말: '하나', 명세: {},
    후보: [{ 말: '하나', 명세: {} }, { 말: '둘', 명세: {}, 검수: 'passed', 검수지문: b }, { 말: '셋', 명세: {} }] }] } } };
  const marks = rows => rows.filter(r => r.누가 === '학생').map(r => [r.id, r.말, r.검수 ?? null, r.검수지문 ?? null]);
  assert.deepEqual(marks(은행줄(꿈)), [['x-i1', '하나', 'passed', a], ['x-i1-c2', '둘', null, null], ['x-i1-c3', '셋', null, null]]);
  assert.deepEqual(marks(은행줄(꿈, {}, [{ id: 'x-i1-c3', 검수: 'passed', 검수지문: c }, { id: 'x-i1-c2' }])),
    [['x-i1', '하나', 'passed', a], ['x-i1-c2', '둘', null, null], ['x-i1-c3', '셋', 'passed', c]]);
});

// ⑤ 꿈 무대 소장 물건 원고. 장면의 「남는 것」과 슬롯 출처는 회차 대본과, 목소리 동의 문구는 기획안과 대조한다.
test('꿈 무대 소장 물건 원고가 있다', () => assert.ok(items, `${ITEMS_REL}가 없다`));
if (items) {
  // 첫날(0)은 꿈 장면이 아니지만 서울행에서 고른 꿈에 따라 받는 것이 달라 두 판이다. 나머지는 대본의 판과 같다.
  const itemPans = no => no === 0 ? ['배우', '아이돌'] : pansOf(no);
  // 문(배우 · 아이돌)으로 읽는 판. 공통이면 어느 문이든 그 판이다.
  const panOf = (x, 문) => x.판.공통 || x.판[문];
  test('소장 물건: 첫날과 꿈 장면 일곱, 판마다 한 컷과 물건이 있다', () => {
    assert.deepEqual(items.소장물건.map(x => x.번호), [0, 1, 2, 3, 4, 5, 6, 7]);
    const cell = (c, at) => {
      assert.ok(c.자리 && c.글 && c.뜻, `${at} 카피 칸: ${JSON.stringify(c).slice(0, 60)}`);
      // 한 판 안에서 문에 따라 나눈 칸은 두 문이 다 있어야 한다. 하나만 있으면 다른 문의 학생에게 빈 칸이 간다.
      if (c.꿈판) { assert.deepEqual(Object.keys(c.꿈판).sort(), ['배우', '아이돌'], `${at} 꿈판`); for (const p of Object.values(c.꿈판)) assert.ok(p.글 && p.뜻, `${at} 꿈판 글`); }
    };
    for (const x of items.소장물건) for (const 판 of itemPans(x.번호)) {
      assert.deepEqual(Object.keys(x.판).sort(), [...itemPans(x.번호)].sort(), `${x.번호} 판 키`);
      const v = x.판[판];
      assert.ok(v?.한컷?.이름 && v.한컷.그림 && v.한컷.만드는법, `${x.번호} ${판} 한 컷`);
      assert.ok(v.물건?.이름 && Array.isArray(v.물건.카피), `${x.번호} ${판} 물건`);
      for (const o of [v.물건, ...(v.더받는것 || [])]) for (const c of o.카피) cell(c, `${x.번호} ${판} ${o.이름}`);
    }
    // 6화 촬영하는 날은 일곱에 들지 않고 따로 적는다. 꼴은 같다.
    const film = items.촬영하는날;
    assert.equal(film?.번호, 3.5);
    assert.deepEqual(Object.keys(film.판), pansOf(3.5));
    for (const 판 of pansOf(3.5)) {
      const v = film.판[판];
      assert.ok(v.한컷.이름 && v.한컷.그림 && v.한컷.만드는법 && v.물건.이름 && v.물건.카피.length, `촬영하는 날 ${판}`);
      for (const c of v.물건.카피) cell(c, `촬영하는 날 ${판}`);
    }
    // 오래 갖고 있을 큰 기념물 넷(기획안 12-08): 5화 대본 한 쪽, 7화 축제 포스터, 7화 학보 한 면, 8화 영화 장면. 아이돌 문은 영화 장면 자리에 직캠을 받는다.
    const big = 문 => items.소장물건.flatMap(x => { const v = panOf(x, 문); return [v.물건, ...(v.더받는것 || []), v.한컷].filter(o => o.큰기념물).map(o => o.이름); });
    assert.deepEqual(big('배우'), ['대본 한 쪽', '축제 포스터', '학보 한 면', '영화 장면 20초']);
    assert.deepEqual(big('아이돌'), ['대본 한 쪽', '축제 포스터', '학보 한 면', '직캠 20초']);
  });

  test('소장 물건의 「남는 것」이 회차 대본의 꿈 장면과 같다', () => {
    for (const x of [...items.소장물건.filter(x => x.번호 > 0), items.촬영하는날]) {
      const e = mods[`ep0${x.회.slice(-1)}`]?.default;
      if (!e) continue;
      for (const 판 of pansOf(x.번호)) {
        const 대본 = e.촬영일.filter(d => d.꿈?.번호 === x.번호).map(d => d.꿈.판[판]?.남는것).find(Boolean);
        assert.ok(대본, `꿈 ${x.번호} ${판}의 남는것이 대본에 없다`);
        assert.equal(x.판[판].장면남는것, 대본, `꿈 ${x.번호} ${판}`);
      }
    }
  });

  test('카피의 슬롯은 슬롯 표에 있고, 슬롯 출처는 대본의 판정 줄이다', () => {
    const texts = allText({ 소장물건: items.소장물건, 촬영하는날: items.촬영하는날, 엔딩: items.엔딩 });
    const used = new Set(texts.flatMap(t => [...t.matchAll(/\{([^{}.]+)(?:\.[^{}]+)?\}/g)].map(m => m[1])));
    for (const name of used) assert.ok(name in items.슬롯, `슬롯 표에 없는 {${name}}`);
    const ids = new Set(present.flatMap(ep => linesOf(mods[ep].default).map(l => l.spec.id)));
    for (const [name, slot] of Object.entries(items.슬롯))
      for (const id of allText(slot).filter(t => /^s1e0\d-/.test(t)))
        if (mods[`ep0${id[4]}`]) assert.ok(ids.has(id), `{${name}}의 출처 ${id}가 대본에 없다`);
    // 대본의 슬롯 줄이 가리키는 이름(고친대사)도 표에 있고, 고른 곳이 표의 출처와 같다. 대본의 {팀}, {이름}, {고향}은 학생 기록이라 표에서 같은 이름으로 읽는다.
    const scriptSlots = new Map(present.flatMap(ep => walk(mods[ep].default)).filter(w => w.row.슬롯).map(w => [w.row.슬롯.이름, w.row.슬롯.고른곳]));
    for (const [name, at] of scriptSlots) assert.equal(items.슬롯[name]?.출처, at, `대본의 {${name}}이 슬롯 표와 다르다`);
    for (const name of ['팀', '이름', '고향']) assert.ok(name in items.슬롯, `대본의 {${name}}이 슬롯 표에 없다`);
    for (const t of texts) assert.ok(!t.includes('—'), `화면 글에 줄표: ${t}`);
    // 그룹 합류 설계로 내린 말과 인물은 받는 물건과 엔딩, 크레딧에도 남지 않는다.
    const shown = [...texts, ...allText({ 슬롯: items.슬롯, 한컷규칙: items.한컷규칙, 뒷면: items.학생증뒷면, 동의: items.목소리동의, 응원: items.응원법자리 })];
    if (present.length === EPS.length) for (const 판 of ['배우', '아이돌']) shown.push(...items.출연목록([ep01, ...EPS.map(ep => mods[ep].default)], { 판 }).map(x => x.표기));
    for (const t of shown) assert.doesNotMatch(t, /쇼케이스|영화제|시사회|티저|수민|조장|초청 손님/, `내린 말: ${t}`);
  });

  test('목소리 동의 문구는 기획안 글 그대로다', () => {
    const doc = readFileSync(path.join(root, 'docs/꿈무대_기획안_20261117.md'), 'utf8');
    const v = items.목소리동의;
    for (const line of [v.제목, ...v.줄, ...v.단추.map(b => `「${b}」`)]) assert.ok(doc.includes(line), `기획안에 없는 동의 문구: ${line}`);
    // 남은 글이 기획안에 있는지만이 아니라, 안내 넷과 단추 둘(넣기와 자막만)이 기획안 차례대로 빠짐없이 있는지 본다.
    assert.equal(v.줄.length, 4, '동의 안내는 네 줄');
    assert.deepEqual(v.단추, ['넣을게요', '자막만 넣을게요'], '넣는 단추와 넣지 않는 단추');
    const at = [v.제목, ...v.줄].map(l => doc.indexOf(l));
    at.forEach((p, k) => { if (k) assert.ok(p > at[k - 1], `기획안 차례: ${[v.제목, ...v.줄][k]}`); });
  });

  test('아이돌 판의 동의 문구는 기획안 글에서 「내 영화」만 바꾼 것이다', () => {
    const v = items.목소리동의;
    assert.equal(v.아이돌.제목, v.제목.replace('내 영화', '내 무대'));
    assert.deepEqual(v.아이돌.줄, v.줄.map(l => l.replace('내 영화와', '내 무대 영상과').replace('내 영화는', '내 무대 영상은')));
  });

  test('슬롯의 글은 출처 줄의 종류를 따른다', () => {
    // 5화에 고른 줄은 고른 글, 카드를 보고 한 줄은 대본 글, 카드 없이 한 말은 학생이 확인한 글이다.
    const rowOf = new Map(present.flatMap(ep => walk(mods[ep].default).filter(w => w.row.id).map(w => [w.row.id, w.row])));
    for (const [name, slot] of Object.entries(items.슬롯)) {
      if (!slot.글) continue;
      for (const [판, id] of typeof slot.출처 === 'string' ? [['공통', slot.출처], ...(slot.존댓말일때 ? [['공통', slot.존댓말일때]] : [])] : Object.entries(slot.출처)) {
        const row = rowOf.get(id);
        if (!row) { assert.ok(!mods[`ep0${id[4]}`], `{${name}}의 출처 ${id}`); continue; }
        const want = row.후보 || row.슬롯 ? '고른 줄' : row.테이크 ? '대본' : '확인한 말';
        assert.equal(typeof slot.글 === 'string' ? slot.글 : slot.글[판], want, `{${name}} ${판} ${id}`);
      }
    }
  });

  test('이름 자리는 이름이 비어도 말이 되게 채워진다', () => {
    const cells = [], find = v => {
      if (Array.isArray(v)) return v.forEach(find);
      if (!v || typeof v !== 'object') return;
      if (typeof v.글 === 'string' && typeof v.뜻 === 'string' && /\{이름씨?\}/.test(v.글 + v.뜻)) cells.push(v);
      Object.values(v).forEach(find);
    };
    find(items.소장물건); find(items.촬영하는날); find(items.엔딩);
    assert.ok(cells.length >= 5, `이름이 든 칸 ${cells.length}`);
    for (const c of cells) for (const name of ['', '바트']) {
      const r = items.이름채우기(c, name);
      if (!name && c.글 === '{이름}') { assert.equal(r.글, '', '이름만 있는 칸은 비워 둔다'); continue; }
      for (const t of [r.글, r.뜻]) {
        assert.ok(t.trim() && t === t.trim(), `빈 글이나 앞뒤 빈칸: 「${t}」`);
        assert.doesNotMatch(t, /\{이름씨?\}|undefined|null| {2}|^· | ·$|· ·/, `「${name}」로 채운 글: ${t}`);
      }
      if (name) assert.ok(r.글.includes(name), `이름이 빠진 글: ${r.글}`);
    }
  });

  test('목소리 동의는 학생 목소리를 처음 쓰는 꿈 장면(2화 ①) 끝 한 곳에서만 묻는다', () => {
    if (present.length !== EPS.length) return;
    const at = present.flatMap(ep => mods[ep].default.촬영일.filter(d => d.꿈?.목소리동의).map(d => `${mods[ep].default.id}:${d.꿈.번호}`));
    assert.deepEqual(at, ['s1e02:1']);
    // 한 컷에 내 목소리가 들어가는 가장 이른 꿈 번호와 동의 자리가 같다. 그 앞(첫날)에는 소리가 없다.
    const voiced = items.소장물건.filter(x => itemPans(x.번호).some(판 => x.판[판].한컷.소리)).map(x => x.번호);
    assert.equal(voiced[0], 1);
    // 받는 자리는 소리가 들어가는 한 컷 모두를 덮는다(판마다 2화 ①부터 8화 ⑦까지 일곱과 6화 촬영하는 날).
    for (const 판 of ['배우', '아이돌']) {
      const cuts = [...items.소장물건, items.촬영하는날].filter(x => panOf(x, 판).한컷.소리).sort((a, b) => a.번호 - b.번호).map(x => `${x.때} ${x.번호 % 1 ? x.이름 : '①②③④⑤⑥⑦'[x.번호 - 1]}`);
      assert.deepEqual(items.목소리동의.받는자리[판].map(s => s.match(/^\d화 ([①-⑦]|촬영하는 날)/)?.[0]), cuts, `${판} 받는 자리`);
    }
  });

  test('꿈 ⑥의 갈림은 받아쓰기가 아니라 학생이 고른 답으로 쉬운 답 쪽에 간다', () => {
    const e = mods.ep08?.default;
    if (!e) return;
    const day = e.촬영일.find(d => d.꿈?.번호 === 6);
    const lines = day.꿈.판.공통.줄;
    for (const id of ['s1e08-i1']) {
      const row = lines.find(r => r.id === id);
      const 고르기 = row?.갈림?.답하기?.고르기;
      assert.ok(Array.isArray(고르기) && 고르기.length === 2, `${id} 갈림에 고르는 답 둘`);
      assert.deepEqual(고르기.map(c => c.다음), ['아래 줄', '끝'], `${id} 앞 답은 이어 가고 뒤 답은 끝`);
      assert.ok(고르기.every(c => c.말 && c.뜻) && row.갈림.끝?.말, `${id} 갈림의 말과 끝 줄`);
      assert.equal(row.갈림.볼것, '확실', `${id}: 핵심 낱말만 들린 답으로 바로 이어 가지 않는다`);
    }
    // 기념물의 갈림 이름도 학생의 선택(쉬운답)이다.
    const six = items.소장물건.find(x => x.번호 === 6);
    for (const c of six.판.공통.물건.카피) if (c.갈림) assert.deepEqual(Object.keys(c.갈림), ['쉬운답'], c.자리);
    assert.ok(items.슬롯.내답.쉬운답일때, '쉬운 답을 고른 학생의 한 컷 출처');
    // 라디오 순서지의 「함께한 사람」은 혼자 했다고 고른 학생에게는 없다. 글은 대본에서 진행자가 적은 글과 같다.
    const 함께 = six.판.공통.물건.카피.filter(c => c.글 === '함께한 사람');
    assert.equal(함께.length, 1);
    assert.ok(lines.some(r => r.글 === '방송 순서지' && r.말 === 함께[0].글), '대본의 방송 순서지 글');
    assert.equal(함께[0].갈림?.쉬운답.글, '', '혼자 했다고 고른 학생의 순서지에는 「함께한 사람」이 없다');
  });

  test('응원법은 네 마디이고 넷째 마디는 「사랑해!」다', () => {
    assert.deepEqual(items.응원법('바트'), ['바! 트! 바! 트!', '바! 트! 바! 트!', '바트! 바트!', '사랑해!']);
    assert.deepEqual(items.응원법('아지즈'), ['아! 지! 즈! (쉼)', '아! 지! 즈! (쉼)', '아지즈! 아지즈!', '사랑해!']);
    assert.deepEqual(items.응원법('민'), ['민! (쉼) 민! (쉼)', '민! (쉼) 민! (쉼)', '민! (쉼) 민! (쉼)', '사랑해!']);
    assert.deepEqual(items.응원법('압둘라흐몬').slice(0, 1), ['압둘라흐몬! 압둘라흐몬!']);
    // 학생증에 이름을 적지 않은 학생은 「신인」으로 외친다.
    for (const empty of ['', '  ', undefined, null]) assert.deepEqual(items.응원법(empty), ['신! 인! 신! 인!', '신! 인! 신! 인!', '신인! 신인!', '사랑해!']);
  });

  test('출연 크레딧은 만난 사람만, 처음 말한 차례대로 오른다', () => {
    if (present.length !== EPS.length) return;
    const eps = [ep01, ...EPS.map(ep => mods[ep].default)];
    // 1차 오디션 뒤에 아이돌에서 배우로 꿈을 바꾼 학생: 2화에 같은 조였던 지원자들은 오르고, 처음부터 배우였던 학생에게는 오르지 않는다.
    const who = opts => items.출연목록(eps, opts).map(x => x.누가);
    const changed = who({ 판: { 1: '아이돌', 2: '배우' } });
    assert.ok(changed.includes('조원') && !who({ 판: '배우' }).includes('조원'), `꿈을 바꾼 학생의 출연: ${changed.join(' ')}`);
    // 촬영하는 날과 ②~⑥은 두 문이 같은 판이라 주원 역 멤버, 영화감독, 위원장, 진행자는 어느 문이든 만난다(설계 3-4).
    // 소수 번호(3.5)와 뒤섞인 차례도 읽는지 보려고 지어낸 이력을 하나 더했다. 시즌 1에서는 생기지 않는다.
    for (const 판 of ['배우', '아이돌', { 1: '아이돌', 2: '배우' }, { 3.5: '배우', 1: '아이돌', 4: '아이돌' }])
      for (const 사람 of ['상대역', '영화감독', '위원장', '진행자']) assert.ok(who({ 판 }).includes(사람), `${JSON.stringify(판)} 출연에 ${사람}이 없다`);
    // 멤버는 대본에 자리 키로만 있다. 팀을 주면 인물표의 이름으로, 주지 않으면 자리 이름으로 적는다.
    for (const 팀 of 인물표.팀값) {
      const named = items.출연목록(eps, { 판: '아이돌', 팀 });
      for (const 자리 of ['리더', '비주얼', '막내', '다른팀리더']) assert.equal(named.find(x => x.누가 === 자리)?.표기, 인물표.자리사람(팀, 자리).이름, `${팀} ${자리}`);
      assert.equal(named.find(x => x.누가 === '상대역')?.표기, `주원 역 ${인물표.자리사람(팀, '상대역').이름}`);
    }
    for (const 표기 of ['카페 손님', '축제 부스 손님']) assert.ok(items.출연목록(eps).some(x => x.표기 === 표기), `${표기}이 출연에 없다`);
    const order = Object.fromEntries(eps.map((e, k) => [e.id, k]));
    for (const 판 of ['배우', '아이돌']) for (const 선배 of ['태오', '유나']) {
      const list = items.출연목록(eps, { 판, 선배 });
      assert.equal(list[0].처음, 's1e01');
      // 같은 회 안의 차례까지: 대본을 따로 걸어(장면 줄, 그다음 고른 판의 꿈 줄) 처음 말한 사람 차례를 만들어 통째로 견준다.
      const want = [], met = new Set(['학생', '감독', '모범읽기', '관객', '엄마', '옆방', '사장님']);
      for (const e of eps) for (const w of walk(e)) {
        // 공통 판은 두 문이 모두 읽고, 「문」이 적힌 줄은 그 문의 학생에게만 보인다.
        if (w.kind === 'dream' && ![판, '공통'].includes(w.판)) continue;
        if (w.row.문 && w.row.문 !== 판) continue;
        const who = w.row.누가;
        if (who && !met.has(who) && e.인물?.[who]) { met.add(who); want.push(who); }
      }
      assert.deepEqual(list.map(x => x.누가), want, `${판} · ${선배} 출연 차례`);
      assert.equal(new Set(list.map(x => x.누가)).size, list.length, '한 사람은 한 번');
      list.forEach((x, k) => { if (k) assert.ok(order[x.처음] >= order[list[k - 1].처음], `차례: ${x.표기}`); });
      for (const who of ['감독', '모범읽기', '엄마', '옆방', '사장님', '관객']) assert.ok(!list.some(x => x.누가 === who), `${who}는 (고양이를 누르지 않은 학생의) 출연에 오르지 않는다`);
      assert.ok(list.every(x => x.표기 && !/null|undefined|미정/.test(x.표기)), '표기');
      assert.equal(list.some(x => x.누가 === '조원'), 판 === '아이돌');
      assert.ok(list.some(x => x.표기 === (선배 === '유나' ? '한유나 선배' : '권태오 선배')));
      // 3화에서 고양이를 누른 학생에게만 「사장님」이 처음 나온 회 자리에 오른다(ep03 숨은것).
      const withCat = items.출연목록(eps, { 판, 선배, 사장님: true });
      assert.equal(withCat.length, list.length + 1);
      const cat = withCat.find(x => x.누가 === '사장님');
      assert.deepEqual(cat, { 누가: '사장님', 표기: '사장님', 처음: 's1e03' });
      withCat.forEach((x, k) => { if (k) assert.ok(order[x.처음] >= order[withCat[k - 1].처음], `차례(사장님 판): ${x.표기}`); });
    }
  });
}
