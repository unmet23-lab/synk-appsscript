'use strict';
// 견적 답장 「메일에 넣어 열기」(솔리오 첫 화면 12-02, docs/디자인/솔리오_첫화면_20261201/README.md 「앱에 옮길 때」).
// 견적 담당이 쓴 맡긴 일 기록(받는 사람 · 제목 · 초안)으로 mailto 주소를 짓는다. 본체(main.cjs)가 shell.openExternal로 손님의 메일 프로그램을 열고,
// 보내기는 손님이 그 프로그램에서 누른다. 화면은 맡긴 일 번호만 보내고 주소 · 글은 보내지 않는다.
// 주소가 Windows가 넘기는 길이를 넘으면 본문을 빼고 받는 사람과 제목만 넣는다(body:false). 화면은 그때 초안을 복사해 둔다.

const MAILTO_MAX = 2000;
/* 받는 사람은 보통 주소 꼴만 받는다. 「%」는 받지 않는다(퍼센트 글자로 ? · & 같은 머리를 끼워 넣지 못하게) */
const ADDRESS = /^[A-Za-z0-9._+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+$/;

/* 「이름 <주소>」나 주소 하나에서 주소만. 꼴이 아니면 빈 글 */
function quoteAddress(from) {
  const f = String(from ?? '').trim(), m = /<([^<>\s]+)>\s*$/.exec(f), a = (m ? m[1] : f).trim();
  return ADDRESS.test(a) && a.length <= 254 ? a : '';
}

/* 견적 초안이 있는 맡긴 일 하나 → { url, body } 또는 null(초안 · 주소가 없음) */
function quoteMailto(task, { max = MAILTO_MAX } = {}) {
  if (!task || typeof task !== 'object' || task.status !== 'completed' || task.quoteOutcome !== 'draft') return null;
  const q = task.quoteSource && typeof task.quoteSource === 'object' && !Array.isArray(task.quoteSource) ? task.quoteSource : null;
  const text = typeof task.answer === 'string' ? task.answer.trim() : '';
  const to = q ? quoteAddress(q.from) : '';
  if (!to || !text) return null;
  // 200자는 글자(코드 포인트)로 센다. UTF-16으로 자르면 이모지 반쪽이 남아 encodeURIComponent가 URIError를 던진다(검수 C5)
  const subj = Array.from(String(q.subject ?? '').toWellFormed().replace(/[\r\n\t]+/g, ' ').replace(/\s+/g, ' ').trim()).slice(0, 200).join('');
  const subject = subj ? (/^re\s*:/i.test(subj) ? subj : 'Re: ' + subj) : '견적 문의 답장';
  const head = 'mailto:' + to + '?subject=' + encodeURIComponent(subject);
  // 줄바꿈은 메일 규칙대로 CRLF로 보낸다(RFC 6068)
  const full = head + '&body=' + encodeURIComponent(text.replace(/\r?\n/g, '\r\n'));
  return full.length <= max ? { url: full, body: true } : { url: head, body: false };
}

module.exports = { quoteMailto, quoteAddress, MAILTO_MAX };
