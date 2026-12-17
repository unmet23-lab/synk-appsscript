'use strict';
/* 서브스택글 — 영문 질문형 글 원고의 본문을 Substack이 저장하는 글 짜임(ProseMirror 문서 JSON)으로 바꾼다(2026-12-17).
 * Substack에는 글을 올리는 공개 API가 없어, 편집기가 쓰는 같은 주소(/api/v1/drafts)에 로그인된 ego 탭에서 보낸다.
 * 12-10에 올린 글을 읽어 보니 저장 꼴은 paragraph(textAlign), heading(level), text, 굵게는 strong, 링크는 link(href, target, rel, class)였다.
 * 목록은 편집기 스키마의 bulletList, orderedList(start), listItem(paragraph block*)을 그대로 쓴다.
 * 본문 틀은 tools/질문글.cjs 틀검사가 허용하는 것만 다룬다: 문단, 「## 」 소제목, 「- 」 목록, 「1. 」 목록, **굵게**, 맨 주소. 그 밖의 꼴은 멈춘다.
 */

const 주소식 = /https?:\/\/[^\s)<>"]+/g;
const 끝문장부호 = /[.,;:!?'"]+$/;

/** 한 줄 글 → text 마디 배열(굵게와 맨 주소 링크만). */
function 글마디(글) {
  const 마디 = [];
  const 밀기 = (text, marks) => { if (text) 마디.push(marks ? { type: 'text', marks, text } : { type: 'text', text }); };
  // **굵게**를 먼저 나누고, 각 조각 안에서 주소를 링크로 만든다
  const 조각 = 글.split(/(\*\*[^*\n]+\*\*)/);
  for (const c of 조각) {
    if (!c) continue;
    const 굵게 = /^\*\*([^*\n]+)\*\*$/.exec(c);
    const 안 = 굵게 ? 굵게[1] : c;
    const 바깥표 = 굵게 ? [{ type: 'strong' }] : null;
    let 끝 = 0;
    for (const m of 안.matchAll(주소식)) {
      const 꼬리 = (m[0].match(끝문장부호) || [''])[0];
      const 주소 = m[0].slice(0, m[0].length - 꼬리.length);
      밀기(안.slice(끝, m.index), 바깥표);
      const 링크 = { type: 'link', attrs: { href: 주소, target: '_blank', rel: 'noopener noreferrer nofollow', class: null } };
      밀기(주소, 바깥표 ? [...바깥표, 링크] : [링크]);
      끝 = m.index + 주소.length;
    }
    밀기(안.slice(끝), 바깥표);
  }
  if (/\*\*/.test(마디.map((x) => x.text).join(''))) throw new Error(`짝이 안 맞는 굵게 표시가 있다: ${글.slice(0, 60)}`);
  return 마디;
}

const 문단 = (글) => ({ type: 'paragraph', attrs: { textAlign: null }, content: 글마디(글) });

/** 원고 본문(마크다운 일부) → { type: 'doc', content }. */
function 문서(본문) {
  const content = [];
  for (const 덩 of 본문.replace(/\r\n/g, '\n').trim().split(/\n{2,}/)) {
    const 줄들 = 덩.split('\n').map((x) => x.trim()).filter(Boolean);
    if (!줄들.length) continue;
    const 소제목 = /^(#{1,6}) (.+)$/.exec(줄들[0]);
    if (소제목 && 줄들.length === 1) {
      content.push({ type: 'heading', attrs: { textAlign: null, level: 소제목[1].length }, content: 글마디(소제목[2].trim()) });
      continue;
    }
    if (줄들.every((x) => /^- \S/.test(x))) {
      content.push({ type: 'bulletList', content: 줄들.map((x) => ({ type: 'listItem', content: [문단(x.slice(2).trim())] })) });
      continue;
    }
    const 번호 = 줄들.map((x) => /^(\d+)\. (\S.*)$/.exec(x));
    if (번호.every(Boolean)) {
      content.push({ type: 'orderedList', attrs: { start: Number(번호[0][1]), type: null }, content: 번호.map((m) => ({ type: 'listItem', content: [문단(m[2].trim())] })) });
      continue;
    }
    if (줄들.some((x) => /^(#{1,6} |- |\d+\. |\||>)/.test(x))) throw new Error(`Substack 글로 바꿀 수 없는 덩어리다(섞인 목록, 표, 인용): ${줄들[0].slice(0, 60)}`);
    content.push(문단(줄들.join(' ')));
  }
  return { type: 'doc', content };
}

/** 문서 JSON에서 읽는 글만 뽑는다(올린 뒤 대조용). 덩어리마다 한 줄. */
function 문서글(doc) {
  const 줄 = [];
  const 글 = (n) => (n.type === 'text' ? n.text : (n.content || []).map(글).join(''));
  const 걷기 = (n) => {
    if (['paragraph', 'heading'].includes(n.type)) { 줄.push(글(n)); return; }
    for (const c of n.content || []) 걷기(c);
  };
  걷기(doc);
  return 줄.join('\n');
}

/** 원고 본문 마크다운에서 같은 꼴의 글만 뽑는다(문서글과 맞대는 쪽). */
function 원고글(본문) {
  return 본문.replace(/\r\n/g, '\n').trim().split(/\n{2,}/).flatMap((덩) => {
    const 줄들 = 덩.split('\n').map((x) => x.trim()).filter(Boolean);
    const 목록 = 줄들.every((x) => /^(- |\d+\. )\S/.test(x));
    const 뗌 = (x) => x.replace(/^#{1,6} /, '').replace(/^- /, '').replace(/^\d+\. /, '').replace(/\*\*([^*\n]+)\*\*/g, '$1');
    return 목록 ? 줄들.map(뗌) : [뗌(줄들.join(' '))];
  }).join('\n');
}

module.exports = { 글마디, 문서, 문서글, 원고글 };
