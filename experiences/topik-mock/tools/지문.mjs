// 지문(해시) — 검수 통과를 내용에 묶는 mockHash, 시험지 전체의 formHash, 소리와 대본을 잇는 scriptHash.
// mockHash는 문항 은행의 contentHash(experiences/topik-items/validate.mjs)가 보는 칸에 번호 · 배점 · 꼴 · 함정 · 세트 · 그림과 그래프 자료를 더한 값이다(설계 5절).
// 쓰기 문항은 검수 기록(review · reviewStatus)과 소리, 합치기가 붙이는 section을 뺀 모든 칸을 본다(묶음 파일과 시험지에서 같은 값).
// 그림 파일 경로와 소리는 지문에 넣지 않는다(굽거나 다시 그려도 통과가 풀리지 않게). 보기 풀이 번역(choiceNotesI18n)은 문항 검수자가 보지 않고
// 현지어 대조(tools/현지어묶음.mjs)가 맡으므로 넣지 않는다.
import { createHash } from 'node:crypto';

// 키 순서와 상관없이 같은 값이면 같은 글이 되게 늘어놓는다.
export function canonical(value) {
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  if (value && typeof value === 'object') return `{${Object.keys(value).filter(k => value[k] !== undefined).sort().map(k => `${JSON.stringify(k)}:${canonical(value[k])}`).join(',')}}`;
  return JSON.stringify(value ?? null);
}
export const hashOf = value => createHash('sha256').update(canonical(value)).digest('hex').slice(0, 16);

function mediaContent(media) {
  if (!media) return null;
  const strip = picture => { const { file, ...rest } = picture || {}; return rest; };
  return {
    choicePictures: media.choicePictures ? media.choicePictures.map(strip) : undefined,
    chart: media.chart || undefined,
    choiceCharts: media.choiceCharts || undefined,
  };
}

export const isWritingItem = item => item.section === 'writing' || item.domain === 'writing' || !Array.isArray(item.choices);

export function mockHash(item) {
  if (isWritingItem(item)) {
    const { review, reviewStatus, audio, section, ...rest } = item;
    return hashOf(rest);
  }
  return hashOf({
    officialType: item.officialType, skillId: item.skillId, difficulty: item.difficulty, targetGrade: item.targetGrade,
    passage: item.passage ?? null, script: item.script ?? null, question: item.question, choices: item.choices, answer: item.answer,
    explanation: item.explanation, choiceNotes: item.choiceNotes,
    number: item.number, points: item.points, kind: item.kind ?? null, traps: item.traps ?? null,
    media: mediaContent(item.media), set: item.set ?? null,
  });
}

// 소리를 구운 대본의 지문(줄마다 말하는 사람과 글). 세트는 세트 대본 하나다.
export const scriptHash = script => hashOf(script ?? null);

export function formHashOf(form) {
  return hashOf({ exam: form.exam, round: form.round, sections: form.sections, items: form.items.map(item => [item.id, item.rev, mockHash(item)]) });
}

// 검수 응답 줄 하나를 가리키는 지문. 판정 줄은 자기가 본 두 응답(Opus · 카본)의 지문을 basis에 적는다.
// 지적 글(notes)은 넣지 않는다: 어느 묶음의 어느 응답이 무엇이라고 했는지만 가리킨다.
export const responseId = entry => hashOf([entry.packet ?? null, entry.stage, entry.verdict ?? null, entry.at ?? null]);

// 그 판정이 지금 두 응답을 보고 내린 것인가. basis가 없는 옛 줄은 같은 묶음(비어 있지 않은 이름)의 판정이고 두 응답보다 먼저 적히지 않았을 때만 쓴다.
function judgedThese(judge, claude, argon) {
  if (judge.basis) return judge.basis.claude === responseId(claude) && judge.basis.argon === responseId(argon);
  const packet = judge.packet;
  return typeof packet === 'string' && packet !== '' && [claude, argon].every(entry => entry.packet === packet && Date.parse(judge.at) >= Date.parse(entry.at));
}

// 지금 내용에 걸린 검수만으로 통과를 판단한다(은행의 reviewOutcome과 같은 규칙에 mockHash를 쓴다).
export function mockOutcome(item) {
  const hash = mockHash(item);
  const current = (item.review || []).filter(entry => entry.hash === hash && entry.rev === item.rev);
  const last = stage => current.filter(entry => entry.stage === stage).at(-1) || null;
  const claude = last('claude'), argon = last('argon'), judge = last('adjudication');
  if (judge && claude && argon && judgedThese(judge, claude, argon)) return judge.verdict;
  if (claude?.verdict === 'pass' && argon?.verdict === 'pass') return 'pass';
  if (claude && argon) {
    if (claude.verdict !== 'pass' && argon.verdict !== 'pass') return claude.verdict === 'drop' && argon.verdict === 'drop' ? 'drop' : 'fix';
    return 'split';
  }
  if (claude || argon) return 'partial';
  return 'none';
}
