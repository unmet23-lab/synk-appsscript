'use strict';
// 올리기 전 검사의 「확인할 것」을 사람이 실제로 볼 줄 몇 개로 묶는다(2026-12-25).
//
// 왜: 240편 1,229회차를 세어 보니 막은 줄 하나에 알림이 9.5개씩 붙었고(18,090개), 뜬 뒤 고쳐진 적이 거의 없는 알림이 많았다.
//   그런 알림은 내는 자리에서 지웠다. 남은 것은 여기서 둘로 묶는다. 막는 것(고칠 것)은 건드리지 않는다.
//     할 일          규칙마다 한 줄. 글이 똑같은 것만 합치고, 다른 글은 그 한 줄 안에 하나씩 남긴다. 기계가 못 재거나 못 찾은 것도 여기에 글째 낸다
//     보고 들을 자리  편마다 한 줄. 무엇이 어디인지만 적는다
//   하나하나는 .tmp/올리기전검사/<편>/검사.json 「항목」과 게시/검사이력.jsonl에 그대로 남는다.

// 규칙 → [무엇, 어디인지를 무엇으로 적나(시각이나 화면 글)]
const 볼자리 = {
  'text-right': ['글자가 오른쪽 단추 자리에 걸침', '초'], 'text-bottom': ['글자가 아래 앱 글자 자리에 걸침', '초'],
  'text-top': ['글자가 위 머리 자리에 걸침', '초'], 'text-left': ['글자가 왼쪽 끝에 붙음', '초'],
  'text-whiteShort': ['판 없이 얹은 밝은 글자', '초'], 'cover-safe-area': ['표지 글자가 안전선 밖', '표지'],
  'screen-text-머묾': ['떴다 금방 사라지는 글', '글'], 'screen-text-읽기': ['다 읽기 전에 사라지는 글', '글'], 'screen-text-핵심': ['짧게 머무는 답', '글'],
  'screen-text-배우는말': ['짧게 머무는 배우는 말', '글'], 'screen-text-바뀜': ['앞 글을 읽을 틈 없이 뜨는 글', '글'],
  'screen-text-자막튐': ['자막 높이가 튐', '초'], 'screen-text-끝말': ['끝에 화면 글이 없음'],
  'final-cut-굳음': ['사람이 굳음', '초'], 'final-cut-구간굳음': ['사람이 굳음', '초'], 'final-cut-첫머리굳음': ['컷이 굳은 채 시작함', '초'],
  'final-cut-화면멈춤': ['화면이 멈춤', '초'], 'final-cut-같은판': ['같은 그림이 되풀이됨', '초'], 'final-cut-같은구도': ['같은 그림이 되풀이됨', '초'],
  'final-cut-되풀이': ['같은 그림이 되풀이됨', '초'], 'final-cut-말넘김': ['말이 끝나기 전에 컷이 넘어감', '초'],
  'final-cut-끝소리': ['끝에 소리 한 방이 없음'], 'final-cut-컷앞말': ['말이 컷보다 먼저 시작함', '초'], 'final-cut-말보다짧은컷': ['말보다 짧은 컷', '초'],
  'audio-gap': ['소리가 빈 자리', '초'], 'bed-noise': ['쉬익거리는 바탕 소리'], 'music-layer-low': ['음악이 너무 작음'], 'music-layer-dip': ['음악이 얇아짐', '초'],
};
// 까닭 없는 새 편은 고칠 것으로 올라가니 재기는 하되, 올라가지 않은 것은 알리지 않는다 — 뜬 편 열에 여덟 넘게가 그대로 나갔다
const 안냄 = new Set(['end-card', 'screen-text-새낱말']);
// 「…판단」: 까닭 꼴로 이미 답한 알림은 다시 묻지 않는다. 까닭을 적으라는 안내 글에는 콜론이 없어 걸리지 않는다
const 까닭적힘 = /「[^」]*(?:판단|못함|없음|가로판)」: \S| · 까닭: \S/;

const 모음 = (xs, n) => { const s = [...new Set(xs.filter(Boolean))]; return s.slice(0, n).join(', ') + (s.length > n ? ` 외 ${s.length - n}` : ''); };

// 알림 글에서 어디인지만 모두 뽑는다. 「3.4~6.8 · 9.0~9.5초」처럼 구간이 있으면 구간만, 없으면 시각을 본다.
// 시각이 여럿인 글은 「 · 」로 잇고 조각마다 맨 앞에 시각을 쓴다. 「0.65초 먼저」, 「1.5초 넘게」처럼 조각 가운데 있는 것은 길이라 세지 않는다
function 어디(글, 갈래) {
  if (갈래 === '표지') return 글.match(/(?<=^표지 ).+?(?= \d+군데)/) || [];
  if (갈래 === '글') return (글.match(/「[^」]+」/) || []).map((t) => t.replace(/^「(.{16}).+」$/u, '「$1…」'));
  if (갈래 !== '초') return [];
  const 맨글 = 글.replace(/「[^」]*」/g, ''), 수 = '\\d+(?:\\.\\d+)?';
  const 때 = new RegExp(`${수}~${수}초`).test(맨글) ? 맨글.match(new RegExp(`${수}~${수}`, 'g'))
    : 맨글.slice(Math.max(0, 맨글.search(new RegExp(`${수}초`)))).split(' · ').map((조각) => 조각.match(new RegExp(`^${수}(?=초)`))?.[0]);
  return 때.filter(Boolean).map((t) => `${t}초`);
}

// 어느 영상, 어느 표지의 알림인지. 「화면 글 01-ig-fb-mn/video.mp4」는 「01-ig-fb-mn」, 「최종본 영상/최종_게시글판.mp4」는 「최종_게시글판」, 「표지(lab-br-youtube)」는 「lab-br-youtube」
function 어느것(where) {
  const w = String(where || ''), 표지 = w.match(/^표지\((.+)\)$/)?.[1];
  if (표지) return 모음(표지.split(' · '), 2);
  if (!/\.(?:mp4|mov|webm)$/i.test(w)) return '';
  const 길 = w.replace(/^(?:최종본|화면 글|바탕 소리)\s+/, '').replace(/\.\w+$/, '').split(/[\\/]/);
  return 길.length > 1 && 길.at(-1) === 'video' ? 길.at(-2) : 길.at(-1);
}

// 같은 규칙의 알림들 → 한 줄. 글이 다르면 모두 남긴다. 할 일(「 — 」 뒤)이 같으면 할 일만 한 번 쓰고, 자리가 여럿이면 글마다 자리를 붙인다
function 한줄(fs) {
  const 글별 = new Map();
  for (const f of fs) 글별.set(f.message, [...(글별.get(f.message) || []), f.where]);
  const where = 모음(fs.map((f) => f.where), 6);
  if (글별.size === 1) return { where, message: fs[0].message };
  const 자리붙임 = new Set(fs.map((f) => f.where)).size > 1, 할일별 = new Map();
  for (const [글, 곳] of [...글별].slice(0, 12)) {
    const i = 글.indexOf(' — '), 앞 = i < 0 ? 글 : 글.slice(0, i), 할일 = i < 0 ? '' : 글.slice(i);
    할일별.set(할일, [...(할일별.get(할일) || []), 자리붙임 ? `${모음(곳, 6)}: ${앞}` : 앞]);
  }
  return { where, message: [...할일별].map(([할일, 앞들]) => 앞들.join(', ') + 할일).join(' / ') + (글별.size > 12 ? ` / 그 밖에 ${글별.size - 12}개는 검사.json 「항목」에서 본다` : '') };
}

// 올리기 전 검사의 항목들 → 화면과 준비.json 「확인할것」에 적을 [{ where, message }]. 편의 영상이 둘 이상이면(영상수) 몇 초 앞에 어느 영상인지 붙인다
function 알림줄(findings, { 영상수 = 0 } = {}) {
  const 볼 = new Map(), 할 = new Map(), 본영상 = new Set();
  for (const f of findings) {
    if (!f || f.level !== '확인할 것' || 안냄.has(f.code) || 까닭적힘.test(f.message)) continue;
    // 못 찾았거나 못 쟀다는 글은 볼 자리가 아니라 사람이 대신 볼 일이다
    const 이름표 = /못 (?:찾았|쟀)다/.test(f.message) ? null : 볼자리[f.code] || (/^final-cut-[가-힣]/.test(f.code) ? [f.code.slice('final-cut-'.length), '초'] : null);
    if (!이름표) { 할.set(f.code, [...(할.get(f.code) || []), f]); continue; }
    const [무엇, 갈래] = 이름표, 것 = 어느것(f.where), 곳 = 볼.get(무엇) || { 갈래, 것별: new Map() };
    if (것 && 갈래 !== '표지') 본영상.add(것);
    볼.set(무엇, { ...곳, 것별: 곳.것별.set(것, [...(곳.것별.get(것) || []), ...어디(String(f.message), 갈래)]) });
  }
  const 볼글 = ([무엇, { 갈래, 것별 }]) => {
    const 전체 = 갈래 === '표지' ? 것별.size : Math.max(영상수, 본영상.size), 자리 = [...것별].map(([것, 때]) => [것, 모음(때, 12)]);
    const 이름붙임 = 전체 > 1 && !(것별.size === 전체 && new Set(자리.map(([, 때]) => 때)).size === 1); // 모든 영상이 같은 자리면 이름이 필요 없다
    const 글 = 이름붙임 ? 자리.map((x) => x.filter(Boolean).join(' ')).filter(Boolean).join(' / ') : 모음([...것별.values()].flat(), 12);
    return 글 ? `${무엇}(${글})` : 무엇;
  };
  const out = [...할.values()].map(한줄);
  if (볼.size) out.push({ where: '보고 들을 자리', message: [...볼].map(볼글).join(', ') });
  return out;
}

module.exports = { 알림줄, 어디 };
