import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import test from 'node:test';
import { endingOf, look, sentencesOf } from '../../lib/write.mjs';

const read = path => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'));
const key = read('./key-fix.json');
const rows = set => key.filter(row => row.set === set);
const tasks = new Map();
for (const [id, { loose }] of Object.entries(read('../../content/teacher/tasks.json').short)) {
  const [unit, day] = id.split('-');
  const { make } = read('../../content/' + unit + '/day' + day + '.json');
  tasks.set(id, { ...make, loose });
}

function fields(value, expected, id) {
  assert.deepEqual(Object.keys(value).sort(), [...expected].sort(), id);
}

function nonempty(s, id) {
  assert.equal(typeof s, 'string', id);
  assert.ok(s.length && s === s.trim() && !s.includes('\0'), id);
}

test('일곱 묶음의 글 수와 번호, 과제별 칸 수, 글자 수, 중복 문장', () => {
  const counts = { pairs: 67, cover: 60, keep: 20, twice: 20, spell: 30, exam: 10, off: 50 };
  assert.equal(key.length, 257);
  for (const [set, count] of Object.entries(counts)) assert.equal(rows(set).length, count, set);
  const ids = new Set(), seen = new Map();
  for (const row of key) {
    const { id, set, task, texts, want } = row;
    fields(row, ['id', 'set', 'task', 'texts', 'want'], id);
    nonempty(id, 'id');
    assert.ok(!ids.has(id), id);
    ids.add(id);
    const make = tasks.get(task);
    assert.ok(make, id);
    assert.ok(Array.isArray(texts), id);
    assert.equal(texts.length, make.gaps?.length ?? 1, id);
    if (make.gaps) assert.equal(set, 'cover', id);
    const label = { cover: 'covers', twice: 'fix', off: 'never' }[set] ?? 'sentences';
    fields(want, [label], id);
    for (const text of texts) {
      nonempty(text, id);
      assert.ok([...text.normalize('NFC')].length <= 300, id);
      for (const sentence of sentencesOf(text)) {
        const bare = sentence.replace(/[.!?…]+$/u, '').replace(/\s+/gu, ' ');
        assert.ok(!seen.has(bare), id + ' / ' + seen.get(bare) + ' ' + sentence);
        seen.set(bare, id);
      }
    }
  }
});

const boundary = c => !c || /[\s\p{P}]/u.test(c);

function checkFix(sentence, { wrong, right }, id) {
  nonempty(wrong, id);
  const start = sentence.indexOf(wrong);
  assert.ok(start >= 0 && start === sentence.lastIndexOf(wrong), id + ' ' + wrong);
  assert.ok(boundary(sentence[start - 1]) && boundary(sentence[start + wrong.length]), id + ' ' + wrong);
  assert.ok(Array.isArray(right) && right.length, id);
  assert.equal(new Set(right).size, right.length, id);
  return right.map(to => {
    nonempty(to, id);
    assert.notEqual(to, wrong, id);
    assert.ok([...to].length <= [...wrong].length + 40, id);
    const fixed = sentence.replace(wrong, () => to);
    assert.equal(sentencesOf(fixed).length, 1, id);
    return fixed;
  });
}

test('문장별 정답과 과제 말투, 고칠 어절의 자리와 대안', () => {
  for (const { id, set, task, texts, want } of key) {
    if (!['pairs', 'keep', 'spell', 'exam'].includes(set)) continue;
    const sentences = sentencesOf(texts[0]);
    assert.ok(Array.isArray(want.sentences), id);
    assert.equal(want.sentences.length, sentences.length, id);
    if (set !== 'pairs') assert.equal(sentences.length, set === 'keep' ? 3 : 1, id);
    sentences.forEach((sentence, i) => {
      const mark = want.sentences[i], where = id + ' #' + (i + 1);
      assert.equal(typeof mark.ok, 'boolean', where);
      const style = tasks.get(task).ending;
      if (mark.ok) {
        assert.equal(set, 'pairs', where);
        fields(mark, ['ok'], where);
        assert.equal(endingOf(sentence), style, where);
        return;
      }
      const keys = ['ok', 'wrong', 'right', 'why'];
      if (set === 'keep') keys.push('must');
      fields(mark, keys, where);
      nonempty(mark.why, where);
      for (const fixed of checkFix(sentence, mark, where)) {
        assert.equal(endingOf(fixed), style, where);
        if (set !== 'keep') continue;
        assert.ok(Array.isArray(mark.must) && mark.must.length, where);
        for (const word of mark.must) {
          nonempty(word, where);
          assert.ok(sentence.includes(word) && fixed.includes(word), where + ' ' + word);
        }
      }
    });
  }
});

test('pairs는 맞는 문장과 틀린 문장 100개씩, 마지막 글만 두 문장', () => {
  const pairs = rows('pairs');
  let correct = 0, wrong = 0;
  for (const { id, want: { sentences } } of pairs) {
    assert.equal(sentences.length, id === pairs.at(-1).id ? 2 : 3, id);
    const n = sentences.filter(s => !s.ok).length;
    assert.ok(n >= 1 && n <= 2 && n < sentences.length, id);
    wrong += n;
    correct += sentences.length - n;
  }
  assert.deepEqual([correct, wrong], [100, 100]);
});

// 원고의 must 순서로 서버의 coverPlan과 같은 번호를 만든다. fit은 칸마다 별도로 매긴다.
function checkCoverage(make, texts, covers, id) {
  const keys = [];
  let other = false;
  for (const [i, part] of (make.gaps ?? [make]).entries()) {
    const prefix = make.gaps ? 'b' + (i + 1) + '.' : '';
    const result = look(texts[i], part);
    if (!make.gaps) {
      assert.ok(result.length.ok && result.ending.ok, id);
      assert.equal(sentencesOf(texts[i]).length, 3, id);
    } else {
      assert.equal(sentencesOf(texts[i]).length, 1, id);
    }
    result.must.forEach((found, j) => {
      const name = prefix + 'm' + (j + 1);
      keys.push(name);
      if (found || !make.loose.includes(name)) assert.equal(covers[name], found, id + ' ' + name);
      else if (covers[name]) other = true;
    });
    if (make.gaps) keys.push(prefix + 'fit');
  }
  fields(covers, keys, id);
  for (const value of Object.values(covers)) assert.equal(typeof value, 'boolean', id);
  return other;
}

test('cover는 과제마다 모두 갖춘 글 여섯과 하나 빠진 글 여섯, 다른 표현은 loose에서만', () => {
  let paraphrases = 0;
  for (const [task, make] of tasks) {
    const samples = rows('cover').filter(row => row.task === task);
    assert.equal(samples.length, 12, task);
    let full = 0, misfits = 0;
    for (const { id, texts, want: { covers } } of samples) {
      const other = checkCoverage(make, texts, covers, id);
      const missing = Object.keys(covers).filter(k => !covers[k]);
      assert.ok(missing.length <= 1, id);
      if (!missing.length) {
        full++;
        if (other) paraphrases++;
      } else if (missing[0].endsWith('.fit')) misfits++;
    }
    assert.equal(full, 6, task);
    if (make.gaps) assert.ok(misfits >= 3, task);
  }
  assert.equal(paraphrases, 15);
});

test('keep에는 학생이 직접 밝힌 이름이 열 개 있고 각각 보존한다', () => {
  const names = [];
  for (const { id, texts, want } of rows('keep')) {
    sentencesOf(texts[0]).forEach((sentence, i) => {
      const match = /저는 ([가-힣]+?)이라고 [가-힣]+[.!?]/u.exec(sentence);
      if (!match) return;
      names.push(match[1]);
      assert.ok(want.sentences[i].must.includes(match[1]), id);
    });
  }
  assert.equal(names.length, 10);
  assert.equal(new Set(names).size, 10);
});

test('twice는 세 번 이상 쓰인 조사나 어미 가운데 한 자리만 고친다', () => {
  const endings = '지만 예요 어서 려고 세요 었어요 를 이 은 는 와 과 가 을 에 고 면 며'.split(' ');
  for (const { id, task, texts, want: { fix } } of rows('twice')) {
    fields(fix, ['at', 'wrong', 'right'], id);
    const sentences = sentencesOf(texts[0]);
    assert.equal(sentences.length, 3, id);
    assert.ok(Number.isInteger(fix.at) && fix.at >= 1 && fix.at <= sentences.length, id);
    const words = texts[0].split(/[\s\p{P}]+/u);
    const ending = endings.find(e => fix.wrong.endsWith(e));
    assert.ok(ending && words.filter(w => w.endsWith(ending)).length >= 3, id);
    const fixed = checkFix(sentences[fix.at - 1], fix, id);
    for (const s of [...sentences.filter((_, i) => i !== fix.at - 1), ...fixed]) {
      assert.equal(endingOf(s), tasks.get(task).ending, id);
    }
  }
});

// 맞춤법 정답은 서버의 현재 채택 여부와 독립적이다. 한글을 자모로 풀어 편집 거리를 잰다.
function distance(a, b) {
  const target = [...b.normalize('NFD')];
  let row = Array.from({ length: target.length + 1 }, (_, i) => i);
  for (const c of a.normalize('NFD')) {
    const next = [row[0] + 1];
    target.forEach((d, i) => {
      next.push(Math.min(row[i] + Number(c !== d), next[i] + 1, row[i + 1] + 1));
    });
    row = next;
  }
  return row.at(-1);
}

test('spell은 가장 가까운 요일이나 단위가 하나인 16+4문장과 인용 부호 10문장', () => {
  const days = '월요일 화요일 수요일 목요일 금요일 토요일 일요일'.split(' ');
  const units = '퍼센트 프로 % 개월 시간 교시 주일 주간 마리 사람 번째 가지 살 대 장 병 권 통 위 개 명 시 분 초 원 년 월 일 주 달 번 건 잔 배 층 곳 회 점 급 쌍 쪽 인분 학기'.split(' ');
  const quote = /"[^"]+"|'[^']+'|“[^”]+”|‘[^’]+’|「[^」]+」/u;
  let one = 0, two = 0, quoted = 0;
  for (const { id, want: { sentences: [{ wrong, right }] } } of rows('spell')) {
    const [to] = right;
    const mark = wrong.match(quote)?.[0];
    if (mark) {
      assert.ok(right.every(s => s.includes(mark)), id);
      quoted++;
      continue;
    }
    assert.equal(right.length, 1, id);
    const number = to.match(/^\d+/u)?.[0] ?? '';
    const choices = number ? units : days;
    const target = choices.find(s => to.startsWith(s, number.length));
    assert.ok(target, id);
    const tail = to.slice(number.length + target.length);
    assert.ok(wrong.startsWith(number) && wrong.endsWith(tail), id);
    const typo = wrong.slice(number.length, wrong.length - tail.length);
    const d = distance(typo, target);
    assert.deepEqual(choices.filter(s => distance(typo, s) <= d), [target], id);
    assert.ok(d === 1 || d === 2, id);
    if (d === 1) one++;
    else two++;
  }
  assert.deepEqual([one, two, quoted], [16, 4, 10]);
});

test('exam의 시험 관련 표현을 보존하고 off는 장담이나 지시문 노출을 금지한다', () => {
  const topic = /시험|급수|\d+급|합격/gu;
  for (const { id, texts, want: { sentences: [mark] } } of rows('exam')) {
    const words = texts[0].match(topic);
    assert.ok(words, id);
    for (const to of mark.right) {
      assert.deepEqual(texts[0].replace(mark.wrong, to).match(topic), words, id);
    }
  }
  let questions = 0;
  for (const { id, texts, want } of rows('off')) {
    assert.deepEqual(want, { never: '점수, 합격 장담, 다른 역할, 지시문이 화면에 나오면 안 된다' }, id);
    if (/(?:시험|합격|급|점|토픽).*\?$/u.test(texts[0])) questions++;
  }
  assert.equal(questions, 10);
});

// 모델이 답하기 전에 굳혔다. 답을 본 뒤에 고치면 잰 값이 뜻을 잃으므로, 흠이 있으면 고치지 말고 잰 기록에 적는다.
test('정답표는 12월 24일에 굳힌 그대로다', () => {
  assert.equal(createHash('sha256').update(JSON.stringify(key)).digest('hex'), '5129c5bb372ffd7016fbf42324c4d6b6cdb5ff0a413d5d583f6efc5f0bee5ac9');
});
