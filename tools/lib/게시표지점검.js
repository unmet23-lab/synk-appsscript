'use strict';
/* 게시표지점검 — 아침 점검이 부르는 판정(2026-12-22 유호님 「아침 점검에 넣기」). 페이스북 예약 도구(tools/브라우저예약.mjs)는 표지를
 * 끝내 못 넣으면 표지 없이 예약하고, 편의 게시/게시결과.json 줄에 coverSkipped와 표지빠짐 { 때, 까닭 }을 남긴다. 그런 편은 페이스북이
 * 영상에서 고른 장면이 표지가 된다. 첫 장면이 아닐 때가 많다(12-23에 공개된 네 편을 보니 첫 장면은 하나였다).
 * 12-16부터 여덟 편이 그렇게 걸렸는데 알려 주는 곳이 없어 일주일 동안 아무도 몰랐다.
 * 12-25부터는 인스타 릴스 줄도 같은 칸으로 본다. 작업실 예약 도구(tools/작업실예약.js)가 표지 그림을 못 싣고 걸었거나, 공개할 때 인스타그램이
 * 그림을 받지 않아 서버가 표지만 빼고 올린 판이다.
 *
 *   const { 게시표지점검 } = require('./lib/게시표지점검.js');
 *   게시표지점검({ 뿌리들, 보낸폴더, 지금, 최대일 = 7 }) → 이벤트 하나(아직 알리지 않은 편을 모두 묶는다) 또는 null
 *
 * - 빠질 때마다 한 번만 알린다. 이벤트 id에 묶은 편과 빠진 때를 모두 담아, 본문에 실려 나간 영수증(보낸폴더의 daily-<날>.receipt.json)에
 *   있는 편은 뺀다. 못 보냈거나 여덟 줄 밖으로 잘렸거나 그날 기록을 읽지 못한 편은 영수증에 없으므로 다음 날 다시 실린다.
 *   영수증을 읽지 못하면 안 보낸 것으로 본다. 놓치는 것보다 한 번 더 알리는 쪽이 낫다.
 * - 빠진 때는 도구가 남긴 표지빠짐.때로 본다. 기록시각은 공개를 확인하는 회차가 새로 적어, 이것으로 보면 같은 편을 또 알린다.
 *   표지빠짐이 없는 옛 줄(12-16~22 여덟 편)은 이미 말씀드린 것이라 보지 않는다.
 * - coverSkipped 없이 표지빠짐만 있는 줄은 이미 걸려 있던 예약이라 표지를 볼 수 없었던 편이다. 대개는 표지가 들어가 있어 홀로는
 *   알리지 않고, 빠진 편이 나온 날 「확인 못 함」으로 함께 적는다. 도구가 또 표지를 못 넣는 때라면 이 편도 빠졌기 쉽다.
 * - 같은 편의 줄이 공용 작업본과 운영 사본에서 다르면 기록시각이 나중인 줄을 믿는다. 취소하고 표지를 넣어 다시 건 편을 잘못 알리지 않게 한다.
 *   작업실 줄에는 기록시각이 없어 뒤에 읽은 줄을 믿는다(한 파일 안에서는 나중에 덧붙인 줄, 두 사본 가운데서는 도구가 쓰는 운영 사본).
 *   앞줄에만 기록시각이 있으면 표지가 빠진 때와 견준다.
 * - 게시 기록 폴더를 하나도 읽지 못하면 조용히 넘기지 않고 오류를 낸다.
 */
const fs = require('node:fs');
const path = require('node:path');

const 하루 = 86_400_000;
const 머리 = 'post-cover-skipped:'; // 뒤에 「편@때」를 |로 이어 붙인다. |는 Windows 폴더 이름에 쓸 수 없다.
const 보일편수 = 3;

const 읽기 = (파일) => JSON.parse(fs.readFileSync(파일, 'utf8').replace(/^\uFEFF/, ''));
/** 편 폴더 이름에서 부르는 이름만 남긴다: LAB_손글씨이름_훌란_mn_20261222 → 손글씨이름 훌란 */
const 편이름 = (폴더) => 폴더.replace(/^LAB_/, '').replace(/_\d{8}$/, '').replace(/_[a-z]{2}$/i, '').replace(/_/g, ' ');
const 플랫폼이름 = (계정) => (/-instagram$/.test(계정) ? '인스타그램' : '페이스북');
const 한국 = (ms) => new Date(ms + 9 * 3600_000);

function 때글(시각) {
  const ms = Date.parse(시각 || '');
  if (!Number.isFinite(ms)) return '시각 모름';
  const d = 한국(ms), 분 = d.getUTCMinutes();
  return `${d.getUTCMonth() + 1}월 ${d.getUTCDate()}일 ${d.getUTCHours()}시${분 ? ` ${분}분` : ''}`;
}

/** 이미 실려 나간 편들. 빠진 때는 최대일 안의 것만 보므로 그보다 하루 더 앞의 영수증까지면 넉넉하다. */
function 알린편들(보낸폴더, 지금, 최대일) {
  const 알림 = new Set();
  for (let i = 0; i <= 최대일 + 1; i++) {
    const 날 = 한국(지금 - i * 하루).toISOString().slice(0, 10);
    try {
      const 영수증 = 읽기(path.join(보낸폴더, `daily-${날}.receipt.json`));
      const id = 영수증.status === 'sent' && 영수증.shownIds.find((x) => x.startsWith(머리));
      if (id) for (const 열쇠 of id.slice(머리.length).split('|')) 알림.add(열쇠);
    } catch { /* 알릴 것이 없던 날은 영수증이 없다 */ }
  }
  return 알림;
}

function 게시표지점검({ 뿌리들 = [], 보낸폴더 = '', 지금 = Date.now(), 최대일 = 7 } = {}) {
  const 최신 = new Map();
  let 읽은뿌리 = 0;
  for (const 뿌리 of new Set(뿌리들.map((p) => path.resolve(p)))) {
    const 자리 = path.join(뿌리, 'docs', '마케팅');
    let 편들;
    try { 편들 = fs.readdirSync(자리); } catch { continue; }
    읽은뿌리 += 1;
    for (const 편 of 편들) {
      let 기록;
      try { 기록 = 읽기(path.join(자리, 편, '게시', '게시결과.json')); } catch { continue; }
      for (const 줄 of Array.isArray(기록?.판) ? 기록.판 : []) {
        if (!줄?.계정) continue;
        const 자리표 = `${편}\n${줄.계정}`;
        const 적은때 = Date.parse(줄.기록시각) || 0;
        if (!(최신.get(자리표)?.적은때 > (적은때 || Date.parse(줄.표지빠짐?.때) || 0))) 최신.set(자리표, { 편, 줄, 적은때, 열쇠: `${편}@${줄.표지빠짐?.때}` });
      }
    }
  }
  if (!읽은뿌리) throw Object.assign(new Error('게시 기록 폴더를 찾지 못함'), { code: 'NO_POST_RECORDS' });

  const 알림 = 알린편들(보낸폴더, 지금, 최대일);
  const 새것 = [...최신.values()].filter(({ 열쇠, 줄 }) => ['예약됨', '게시됨'].includes(줄.상태)
    && Date.parse(줄.표지빠짐?.때) >= 지금 - 최대일 * 하루 && !알림.has(열쇠))
    .map((x) => ({ ...x, 빠짐: x.줄.coverSkipped === true, 공개전: Date.parse(x.줄.시각) > 지금, 플랫폼: 플랫폼이름(x.줄.계정) }))
    // 빠진 것이 확실하고 아직 손쓸 수 있는 편부터 적는다.
    .sort((a, b) => b.빠짐 - a.빠짐 || b.공개전 - a.공개전 || (Date.parse(a.줄.시각) || 0) - (Date.parse(b.줄.시각) || 0));
  const 빠진편 = 새것.filter((x) => x.빠짐);
  if (!빠진편.length) return null;

  // 본문이 길면 제목은 앞 40자, 설명은 앞 60자까지 줄어든다. 편 수와 첫 편 이름이 남도록 제목 앞쪽에 둔다.
  const 플랫폼들 = [...new Set(새것.map((x) => x.플랫폼))];
  const 이름들 = 새것.slice(0, 보일편수).map((x) => `${편이름(x.편)}(${플랫폼들.length > 1 ? `${x.플랫폼} ` : ''}${때글(x.줄.시각)}${x.빠짐 ? '' : ', 확인 못 함'})`).join(', ');
  const 까닭들 = [...new Set(빠진편.map((x) => x.줄.표지빠짐.까닭 || '까닭 모름'))].join(', ');
  return {
    id: 머리 + 새것.map((x) => x.열쇠).join('|'), kind: 'post_cover', needs_attention: true, notify: true,
    title: `${플랫폼들.join('과 ')} 표지가 ${빠진편.length < 새것.length ? '빠졌거나 확인 못 한' : '빠진'} 편 ${new Set(새것.map((x) => x.편)).size}개: ${이름들}${새것.length > 보일편수 ? ' 등' : ''}`,
    detail: `${까닭들}. ${빠진편.some((x) => x.공개전)
      ? '공개 전인 편은 예약을 지우고 다시 걸면 표지를 넣을 수 있어요.' : '이미 공개돼 영상 속 장면이 표지로 나갔어요.'}`,
  };
}

module.exports = { 게시표지점검 };
