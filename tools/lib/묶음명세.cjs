'use strict';
/**
 * 명세(build-manifest.json)째 올리는 화면 묶음이 올린 뒤에도 명세와 맞는지 공개하는 순간에 본다(2026-12-15).
 *
 * PATH 앱의 자료 회차와 되돌리기는 지금 공개본의 명세가 적은 원본을 되살려 그 위에 얹는다(tools/path자료/공개판짓기.mjs).
 * 명세 없이 첫 쪽만 바꾼 공개가 끼면 명세가 실제 화면과 어긋나, 그 뒤의 자료 공개와 되돌리기가 모두 멈춘다. 12-06부터 12-10까지 그런 공개가
 * 여섯 번 있었고, 그 절반은 올린 첫 쪽의 원본이 저장소에 없어 나중에 맞출 수도 없었다. 그래서 tools/공개.js가 올리기 전에 셋을 본다.
 *   1. 이번에 바꾸는 파일이 명세와 같다. 명세까지 바꾸면 명세에 적힌 파일 전부가 같다(글 파일의 줄 끝만 다른 것은 같은 판이다).
 *   2. 새 명세는 묶음 도구가 적은 그대로다. 도구가 적은 봉인(seal)을 다시 세어, 파일 줄이나 원본 목록을 손으로 고친 명세를 가린다.
 *   3. 묶음이 자기가 본 공개본 위에 올라간다. 명세의 builtOn이 그 폴더를 마지막으로 바꾼 공개 커밋이어야 한다. 한 번도 올린 적 없는 폴더만 비워 둔다.
 *      지은 뒤에 다른 공개가 나갔으면 그 공개를 말없이 앞 판으로 덮게 된다. 올리는 사람이 --기준으로 무엇을 주든 여기서 멈춘다.
 * 이번 공개가 손대지 않은 어긋남(전부터 있던 것)은 남의 공개를 막지 않는다. 꼬리표만 갈린 파일도 손댄 것이다. 명세와 어긋나면 다음 자료 회차가 서므로,
 * 공개.js는 명세를 함께 올리지 않는 공개에서 묶음 안 파일의 ?v= 꼬리표를 갈지 않고 알린다(명세자리, 4차 교차 검수 GA1).
 * 명세 없이 묶음 폴더에 파일을 올리는 것은 명세가 없던 때의 앱에서 전부터 있던 파일을 고칠 때뿐이다. 지웠던 폴더나 처음 여는 폴더에 명세 없이 올리면 막고(4차 GB5),
 * 명세 없는 앱에 없던 파일을 더하는 것도 막는다(5차 GB3).
 */
const { createHash } = require('node:crypto');

const 명세이름 = 'build-manifest.json';
const 묶음들 = Object.freeze([Object.freeze({ 폴더: 'path/app/', 짓기: 'tools/path자료/공개판짓기.mjs' })]);
const sha = (b) => createHash('sha256').update(b).digest('hex');

/** 글 파일의 줄 끝을 하나로 맞춘다(기본 CRLF). 바이너리(NUL이 있는 것)는 null. */
function crlf(b, 줄끝 = '\r\n') {
  if (b.includes(0)) return null;
  return Buffer.from(b.toString('latin1').replace(/\r?\n/g, 줄끝), 'latin1');
}
/** 이 바이트가 그 해시의 판인지. 글 파일은 줄 끝만 다른 것도 같은 판이다(공개.js는 줄 끝만 다른 파일을 건너뛴다). */
const 같은판 = (b, 해시) => sha(b) === 해시 || [crlf(b, '\n'), crlf(b)].some((w) => w && sha(w) === 해시);

/** 묶음 도구가 명세 끝(seal)에 적는 봉인: seal을 뺀 나머지 전부의 해시. 도구와 관문이 이 함수 하나를 쓴다. */
const 봉인 = ({ seal, ...나머지 }) => sha(JSON.stringify(나머지));

/** 명세 바이트 → { files, builtOn, 그대로 }. 읽을 수 없거나 파일 목록이 없으면 null. builtOn은 온전한 커밋이 아니면 null이고, 그대로는 도구가 적은 뒤 고치지 않았다는 뜻이다. */
function 명세읽기(바이트) {
  let 명세;
  try { 명세 = JSON.parse(바이트.toString('utf8')); } catch { return null; }
  const 줄들 = Array.isArray(명세?.files) ? 명세.files : [];
  if (!줄들.length || !줄들.every((x) => typeof x?.name === 'string' && typeof x.sha256 === 'string')) return null;
  return { files: 줄들, builtOn: typeof 명세.builtOn === 'string' && /^[0-9a-f]{40}$/.test(명세.builtOn) ? 명세.builtOn : null, 그대로: 명세.seal === 봉인(명세) };
}

/**
 * changed: Map(공개 경로 → { 경로, 종류 }), read(경로): 올린 뒤의 바이트나 null, previous(경로): 지금 공개본의 바이트나 null,
 * lastCommit(폴더): 올릴 바탕에서 그 폴더를 마지막으로 바꾼 공개 커밋(한 번도 올린 적이 없으면 빈 글). 돌려줌: 걸림 [{ 경로, 검사, 이유 }].
 */
function checkCandidate({ changed, read, previous, lastCommit }) {
  const 걸림 = [];
  for (const { 폴더, 짓기 } of 묶음들) {
    const 자리 = 폴더 + 명세이름;
    const 손댄 = new Set([...changed.values()].filter((x) => x.경로.startsWith(폴더)).map((x) => x.경로));
    if (!손댄.size) continue;
    const 막기 = (경로, 이유) => 걸림.push({ 경로, 검사: '묶음 명세', 이유 });
    const 다시 = `고친 원본으로 묶음을 새로 지어(${짓기}) 명세까지 함께 올린다`;
    const 바이트 = read(자리), 앞바이트 = previous(자리), 명세바뀜 = 손댄.has(자리);
    if (!바이트) {
      // 폴더째 지우는 것은 받는다. 명세만 사라지고 파일이 남으면 다음 자료 확인과 되돌리기가 명세를 못 받아 멈춘다.
      // 명세 없이 올리는 것은 명세가 없던 때의 앱에서 전부터 있던 파일을 고칠 때만 받는다. 지웠던 폴더에 옛 화면을 명세 없이 되살리면 바탕 검사도 건너뛴다(4차 교차 검수 GB5).
      // 옛 파일 하나를 고치거나 지우는 김에 없던 파일을 더하는 것도 막는다. 더한 파일은 어느 명세에도 없어 다음 회차가 되살리지 못한다(5차 교차 검수 GB3).
      const 남은 = (앞바이트 && 명세읽기(앞바이트)?.files || []).find((x) => read(폴더 + x.name));
      const 올린 = [...손댄].find((경로) => read(경로) && (앞바이트 || !previous(경로)));
      if (남은) 막기(자리, `명세만 사라지고 ${남은.name}은 남는다. 그러면 자료 확인과 되돌리기가 멈춘다. ${다시}`);
      else if (올린) 막기(올린, `명세 없이 묶음 폴더에 파일을 올린다. 그러면 다음 자료 확인과 되돌리기가 명세를 받지 못해 멈춘다. ${다시}`);
      continue;
    }
    const 명세 = 명세읽기(바이트);
    if (!명세) { if (명세바뀜) 막기(자리, `명세에서 파일 목록을 읽지 못했다. ${다시}`); continue; }
    const 다른 = 명세.files.filter(({ name, sha256 }) => {
      if (!명세바뀜 && !손댄.has(폴더 + name)) return false;
      const b = read(폴더 + name);
      return !b || !같은판(b, sha256);
    }).map((x) => x.name);
    if (다른.length) 막기(명세바뀜 ? 자리 : 폴더 + 다른[0], `올린 뒤의 파일이 명세와 다르다(${다른.slice(0, 5).join(', ')}${다른.length > 5 ? ' …' : ''}). 이대로 올리면 다음 자료 확인과 되돌리기가 멈춘다. ${다시}`);
    if (!명세바뀜) continue;
    if (!명세.그대로) { 막기(자리, `묶음 도구가 적은 그대로의 명세가 아니다(손으로 고쳤거나 옛 도구로 지었다). ${다시}`); continue; }
    const 마지막 = lastCommit(폴더);
    if (!마지막 && !명세.builtOn) continue; // 한 번도 올린 적 없는 폴더
    if (!명세.builtOn) 막기(자리, `어느 공개본 위에서 지었는지 적혀 있지 않은 묶음이다(검수용으로 지었다). ${다시}`);
    else if (명세.builtOn !== 마지막) 막기(자리, `${명세.builtOn.slice(0, 8)} 위에서 지은 묶음인데 ${마지막 ? `지금 공개본은 ${마지막.slice(0, 8)}이다` : '이 폴더를 올린 적이 없다'}. 그대로 올리면 그사이 나간 공개를 앞 판으로 덮는다. 지금 공개본 위에서 다시 지어 올린다`);
  }
  return 걸림;
}

/** 그 공개 경로가 든 묶음의 명세 자리('path/app/build-manifest.json'), 묶음 밖이면 null. 공개.js는 이 명세를 함께 올리지 않는 공개에서 묶음 안 꼬리표를 갈지 않는다. */
const 명세자리 = (경로) => { const 묶음 = 묶음들.find((x) => 경로.startsWith(x.폴더)); return 묶음 ? 묶음.폴더 + 명세이름 : null; };

module.exports = { checkCandidate, 봉인, 같은판, crlf, 명세자리 };
