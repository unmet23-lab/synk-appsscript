'use strict';
// 열린 일을 적는 세 장. 기다림과 후속은 보관 폴더에 두어 기록 찾기와 기록 검사가 그대로 읽는다.
const 지금 = 'docs/_ops/트랙.md';            // 지금 손댈 일
const 기다림 = 'docs/_ops/보관/트랙_기다림.md'; // 남의 응답이나 날짜를 기다리는 일
const 후속 = 'docs/_ops/보관/트랙_후속.md';     // 언젠가 할 일

const 줄머리 = /^\s*- (?:\[[ xX]\]\s+)?(?:(?:(?:20[0-9]{2}-)?[0-9]{2}-[0-9]{2}(?:~[0-9-]+)?|(?:20[0-9]{2}년\s*)?[0-9]{1,2}월\s*[0-9]{1,2}일)\s+)?/;
const 링크떼기 = (글) => 글.replace(/\[([^\]]*)\]\([^)]*\)/g, '$1');

/**
 * 트랙 목록 줄 → { 제목, 몸 }, 제목이 없으면 null.
 * 줄 머리의 날짜를 건너뛰고 굵은 글씨, 링크 글, 첫 문장 차례로 제목을 고른다. 들여 쓴 곁줄은 굵은 제목이 있을 때만 읽는다.
 * tools/now-hook-bench의 track_title이 같은 일을 한다. 고치면 그쪽도 고치고 parity.cjs로 맞춘다.
 */
function 줄제목(줄) {
  const 머리 = 줄머리.exec(줄);
  if (!머리) return null;
  const 뒤 = 줄.slice(머리[0].length);
  const 굵은 = /^\*\*(.+?)\*\*/.exec(뒤);
  if (굵은) return { 제목: 링크떼기(굵은[1]), 몸: 뒤.slice(굵은[0].length) };
  if (/^\s/.test(줄)) return null;
  const 링크 = /^\[([^\]]+)\]\([^)]*\)/.exec(뒤);
  if (링크) return { 제목: 링크[1], 몸: 뒤.slice(링크[0].length) };
  const 첫 = /^[^]*?(?:[.。](?=\s|$)|$)/.exec(뒤)[0];
  const 제목 = 링크떼기(첫).replace(/[.。]$/, '').trim();
  return 제목 ? { 제목, 몸: 뒤.slice(첫.length) } : null;
}

module.exports = { 지금, 기다림, 후속, 트랙들: [지금, 기다림, 후속], 줄제목 };
