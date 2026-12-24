'use strict';
// 올리기 전 검사의 「확인할 것」을 사람이 실제로 볼 줄 몇 개로 묶는다(2026-12-25).
//
// 왜: 240편 1,229회차를 세어 보니 막은 줄 하나에 알림이 9.5개씩 붙었고(18,090개), 뜬 뒤 고쳐진 적이 거의 없는 알림이 많았다.
//   그런 알림은 내는 자리에서 지웠다. 남은 것은 여기서 둘로 묶는다. 막는 것(고칠 것)은 건드리지 않는다.
//     할 일          규칙마다 한 줄. 계정이나 그림이 여럿이면 한 줄에 모은다. 기계가 못 잰 것도 대신 무엇을 볼지가 글 끝에 있어 줄이지 않고 여기에 낸다
//     보고 들을 자리  편마다 한 줄. 무엇이 어디인지만 적는다
//   하나하나는 .tmp/올리기전검사/<편>/검사.json 「항목」과 게시/검사이력.jsonl에 그대로 남는다.

// 규칙 → [무엇, 어디인지를 무엇으로 적나(시각이나 화면 글)]
const 볼자리 = {
  'text-right': ['글자가 오른쪽 단추 자리에 걸침', '초'], 'text-bottom': ['글자가 아래 앱 글자 자리에 걸침', '초'],
  'text-top': ['글자가 위 머리 자리에 걸침', '초'], 'text-left': ['글자가 왼쪽 끝에 붙음', '초'],
  'text-whiteShort': ['판 없이 얹은 밝은 글자', '초'], 'cover-safe-area': ['표지 글자가 안전선 밖'],
  'screen-text-머묾': ['떴다 금방 사라지는 글', '글'], 'screen-text-읽기': ['다 읽기 전에 사라지는 글', '글'], 'screen-text-핵심': ['짧게 머무는 답', '글'],
  'screen-text-배우는말': ['짧게 머무는 배우는 말', '글'], 'screen-text-바뀜': ['앞 글을 읽을 틈 없이 뜨는 글', '글'],
  'screen-text-자막튐': ['자막 높이가 튐', '초'], 'screen-text-끝말': ['끝에 화면 글이 없음'],
  'final-cut-굳음': ['사람이 굳음', '초'], 'final-cut-구간굳음': ['사람이 굳음', '초'], 'final-cut-첫머리굳음': ['컷이 굳은 채 시작함', '초'],
  'final-cut-화면멈춤': ['화면이 멈춤', '초'], 'final-cut-같은판': ['같은 그림이 되풀이됨', '초'], 'final-cut-같은구도': ['같은 그림이 되풀이됨', '초'],
  'final-cut-되풀이': ['같은 그림이 되풀이됨', '초'], 'final-cut-말넘김': ['말이 끝나기 전에 컷이 넘어감', '초'],
  'final-cut-컷앞말': ['말이 컷보다 먼저 시작함', '초'], 'final-cut-말보다짧은컷': ['말보다 짧은 컷', '초'],
  'audio-gap': ['소리가 빈 자리', '초'], 'bed-noise': ['쉬익거리는 바탕 소리'], 'music-layer-low': ['음악이 너무 작음'], 'music-layer-dip': ['음악이 얇아짐', '초'],
};
// 까닭 없는 새 편은 고칠 것으로 올라가니 재기는 하되, 올라가지 않은 것은 알리지 않는다 — 뜬 편 열에 여덟 넘게가 그대로 나갔다
const 안냄 = new Set(['end-card', 'screen-text-새낱말']);
// 「…판단」: 까닭 꼴로 이미 답한 알림은 다시 묻지 않는다. 까닭을 적으라는 안내 글에는 콜론이 없어 걸리지 않는다
const 까닭적힘 = /「[^」]*(?:판단|못함|없음|가로판)」: \S| · 까닭: \S/;

const 모음 = (xs, n) => { const s = [...new Set(xs.filter(Boolean))]; return s.slice(0, n).join(', ') + (s.length > n ? ` 외 ${s.length - n}` : ''); };

// 알림 글에서 어디인지만 뽑는다. 시각은 「3.4~6.8초」 구간이 먼저고 없으면 첫 시각이다
function 어디(글, 갈래) {
  if (갈래 === '글') return (/「[^」]+」/.exec(글) || [''])[0].replace(/^「(.{16}).+」$/u, '「$1…」');
  if (갈래 !== '초') return '';
  return (/\d+(?:\.\d+)?~\d+(?:\.\d+)?초/.exec(글) || /\d+(?:\.\d+)?초/.exec(글) || [''])[0];
}

// 올리기 전 검사의 항목들 → 화면과 준비.json 「확인할것」에 적을 [{ where, message }]
function 알림줄(findings) {
  const 볼 = new Map(), 할 = new Map();
  for (const f of findings) {
    if (!f || f.level !== '확인할 것' || 안냄.has(f.code) || 까닭적힘.test(f.message)) continue;
    const 이름표 = 볼자리[f.code] || (/^final-cut-[가-힣]/.test(f.code) ? [f.code.slice('final-cut-'.length), '초'] : null);
    if (이름표) 볼.set(이름표[0], [...(볼.get(이름표[0]) || []), 어디(String(f.message), 이름표[1])]);
    else 할.set(f.code, [...(할.get(f.code) || []), f]);
  }
  const out = [...할.values()].map((fs) => ({ where: 모음(fs.map((f) => f.where), 6),
    message: `${fs[0].message}${new Set(fs.map((f) => f.message)).size > 1 ? ` (같은 알림 ${fs.length - 1}개 더)` : ''}` }));
  if (볼.size) out.push({ where: '보고 들을 자리', message: [...볼].map(([이름, 곳]) => { const m = 모음(곳, 4); return m ? `${이름}(${m})` : 이름; }).join(', ') });
  return out;
}

module.exports = { 알림줄, 어디 };
