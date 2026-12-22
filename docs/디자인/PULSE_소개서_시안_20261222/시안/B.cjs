'use strict';
// B안 「큰 컷 작은 컷」: 흰 바탕과 굵은 검정 글자. 크기가 다른 컷을 섞되 짜임은 쪽마다 내용이 정한다.
// 분홍은 시작하는 자리에만, 열 쪽에서 한 번만 쓴다(10쪽).
const { 아이콘, T, 로고, 쪽, 내기, 값, 링크, 이력 } = require('./공통.cjs');
const 베리 = '#E36FA2';

const css = `
.sl{background:#fff;color:#0a0a0a}
.t{font:800 84px/1.04 'Inter Tight','SUIT';letter-spacing:-.06em}
.h{font:800 40px/1.14 'Inter Tight','SUIT';letter-spacing:-.055em}
.b{font:700 20px/1.42 'Inter Tight','SUIT';letter-spacing:-.03em;text-wrap:pretty}
.s{font:700 17px/1.42 'Inter Tight','SUIT';letter-spacing:-.025em;text-wrap:pretty}
.m{color:#6a6a6a}.w{color:#fff}
.칸{position:absolute;overflow:hidden}.칸>img{width:100%;height:100%;object-fit:cover}
.분홍{background:${베리};font:800 34px/1.16 'Inter Tight','SUIT';letter-spacing:-.05em}
.먹{background:#0b0b0b;color:#fff}
.분홍쪽{background:${베리}}
`;
const p = (x, y, w, cls, t, 더 = '') => `<p class="ab ${cls}" data-t style="left:${x}px;top:${y}px;width:${w}px;${더}">${t}</p>`;
const 아래 = (안, w = 360, x = 40) => `<div class="ab" style="left:${x}px;bottom:38px;width:${w}px;display:grid;gap:14px">${안}</div>`;
const 큰 = (줄들) => p(34, 32, 620, 't', 줄들.join('<br>'));
const 컷 = (x, y, w, h, img, 자리 = '50% 50%', z = 1, 더 = '') => `<div class="칸" style="left:${x}px;top:${y}px;width:${w}px;height:${h}px;z-index:${z};${더}"><img src="그림/${img}" style="object-position:${자리}" alt=""></div>`;
const 분홍 = (x, y, w, h, t, 크기, z = 4) => `<div class="칸 분홍" style="left:${x}px;top:${y}px;width:${w}px;height:${h}px;z-index:${z};padding:20px 22px;font-size:${크기}px"><p data-t>${t}</p></div>`;
const s = [];

// 다섯 시절을 잘라 붙이면 다리 하나가 쪽을 가로지른다. 상판 높이를 모두 맞춘다
const 다리띠 = (위, 높, 비, 상판) => {
  const 시절 = [['w-1970.webp', 170, 1428, 621], ['w-rain.webp', 200, 1282, 622], ['w-night.webp', 240, 768, 612], ['w-build.webp', 230, 1176, 613], ['w-bus.webp', 440, 838, 609]];
  let x = 0;
  return 시절.map(([f, w, 왼, 상]) => { const h = `<div class="칸" style="left:${x}px;top:${위}px;width:${w + 0.5}px;height:${높}px"><img class="ab" src="그림/${f}" style="width:${1920 * 비}px;height:auto;left:${(-왼 * 비).toFixed(1)}px;top:${(상판 - 상 * 비).toFixed(1)}px" alt=""></div>`; x += w; return h; }).join('');
};

// 1 표지: 장면들이 영상 한 줄처럼 먼저 펼쳐진다
s.push(쪽('', `
${다리띠(0, 456, 0.62, 300)}
${p(34, 498, 620, 't', T.p1.큰말.join('<br>'))}
${아이콘(720, 528, 112)}
<div class="ab lg" style="left:860px;top:546px;width:236px">${로고('검정')}</div>
${p(861, 602, 400, 'b', T.p1.받침)}
`, '표지'));

// 2 잠깐: 큰 컷 하나로 끝낸다. 이야기는 제목에, 상은 아래에 붙는다
{
  const [공모, 상] = T.p2.수상.split(' 공모전 ');
  s.push(쪽('', `
${컷(480, 0, 800, 720, 'j-28.5.webp', '50% 57%')}
${큰(['잠깐'])}
${p(40, 140, 390, 'b', T.p2.이야기)}
${아래(`<div><p class="h" data-t>${상}</p><p class="b m" data-t style="margin-top:8px">${공모} 공모전<br>40초</p></div>`, 400)}
`, '잠깐'));
}

// 3 다리가 기억하는 것: 할머니와 손주가 걷는 오늘, 위에 겹친 그 시절
s.push(쪽('', `
<div class="칸" style="left:0;top:250px;width:1280px;height:470px"><img src="그림/b-4.webp" style="object-position:50% 74%" alt=""></div>
${컷(860, 0, 420, 330, 'w-rain.webp', '37% 50%', 3)}
${큰(['다리가', '기억하는 것'])}
${p(440, 44, 390, 's', T.p3.이야기)}
${p(440, 104, 390, 's m', `${이력.다리.join(' ')}<br>${이력.상영[1]}<br>${이력.상영[0]}, 2분 58초`, 'font-size:17px')}
`, '다리가 기억하는 것'));

// 4 녹틴과 리벳: 같은 크기의 두 칸이 모서리로만 만난다
s.push(쪽('', `
${컷(560, 0, 720, 360, 'n_k2.webp', '50% 38.5%')}${컷(0, 360, 720, 360, 'r_k2.webp', '50% 45.5%')}
${p(34, 32, 480, 't', 'NOCTIN')}
${p(40, 136, 440, 'b', `${T.p4.녹틴소개}<br><span class="m">${T.p4.녹틴}</span>`)}
${p(754, 392, 480, 't', 'RIVET')}
${p(760, 496, 440, 'b', `${T.p4.리벳소개}<br><span class="m">${T.p4.리벳}</span>`)}
`, '녹틴과 리벳'));

// 5 값: 검은 면 하나에 값 하나. 나머지 넷은 조용한 표
{
  const [첫, ...남] = 값.map((v, i) => [...v, [T.p5.표[i][0], T.p5.표[i][1], T.p5.표[i][2], T.p5.표[i][3] ? `수정 ${T.p5.표[i][3]}` : ''].filter(Boolean).join(', ')]);
  s.push(쪽('', `
${큰(T.p5.큰말)}
${p(40, 228, 440, 'b m', T.p5.받침, 'text-wrap:balance')}
<div class="칸 먹" style="left:600px;top:0;width:680px;height:312px;padding:34px 36px;display:grid;grid-template-rows:auto 1fr auto"><p data-t style="font:700 27px/1.16 'Inter Tight','SUIT';letter-spacing:-.045em">${첫[0]}</p><p data-t style="font:700 126px/1 'Inter Tight','SUIT';letter-spacing:-.05em;margin-left:-6px;align-self:end;white-space:nowrap">${첫[1]}</p><p data-t style="font:600 19px/1.4 'Inter Tight','SUIT';letter-spacing:-.025em;margin-top:12px">${첫[2]}</p></div>
<div class="ab" style="left:40px;top:352px;width:1200px">${남.map(([n, v, 글]) => `<div class="값"><p data-t style="font:700 27px/1.2 'Inter Tight','SUIT';letter-spacing:-.045em">${n}</p><p class="s m" data-t style="font-size:19px;font-weight:600">${글}</p><p data-t style="font:600 42px/1 'Inter Tight','SUIT';letter-spacing:-.055em;text-align:right">${v}</p></div>`).join('')}</div>
`, '맡길 일과 값'));
}

// 6 무료 초안: 작은 입력 칸 하나가 큰 초안이 된다
s.push(쪽('', `
<img class="ab" src="그림/app-panel.webp" style="left:500px;top:0;width:819px;height:720px" alt="">
<img class="ab" src="그림/app-in.webp" style="left:40px;top:454px;width:420px" alt="">
${큰(T.p6.큰말)}
${p(40, 232, 400, 'b', T.p6.받침)}
${p(40, 340, 400, 's m', T.p6.짚기.join('<br>'))}
`, '무료 초안'));

// 7 세 번 확인: 크기와 높이가 같은 세 칸이 차례로 선다
{
  const 대본 = [['3', '날개는 한 장씩, 손으로 달아 줬습니다'], ['4', '볼트 하나도, 그냥 넘긴 적 없습니다'], ['5', '삼 년을, 매일 들여다봤습니다']];
  const W7 = 400, H7 = 396, 위 = 324, 왼 = [40, 440, 840];
  const 이름 = (i) => `<p class="ab" data-t style="left:${왼[i]}px;top:236px;width:60px;font:800 70px/1 'Inter Tight';letter-spacing:-.05em">${i + 1}</p><div class="ab" style="left:${왼[i] + 56}px;top:244px;width:${W7 - 60}px"><p class="b" data-t style="font-size:23px;font-weight:800;letter-spacing:-.045em;line-height:1.25">${T.p7.확인[i].이름}</p><p class="s m" data-t>${T.p7.확인[i].글}</p></div>`;
  const 방향 = (img, 자리, t) => `<div style="position:relative;height:${H7 / 2}px;overflow:hidden"><img src="그림/${img}" style="width:100%;height:100%;object-fit:cover;object-position:${자리}" alt=""><div class="ab" style="left:0;top:0;width:100%;height:84px;background:linear-gradient(rgba(0,0,0,.72),rgba(0,0,0,0))"></div><p class="s w" data-t style="position:absolute;left:18px;top:13px;font-size:18px">${t}</p></div>`;
  s.push(쪽('', `
${큰(T.p7.큰말)}
${p(840, 42, 400, 'b', T.p7.받침, 'font-size:24px;font-weight:800;letter-spacing:-.045em;line-height:1.3;text-wrap:balance')}
${p(840, 118, 400, 's m', T.예시.방)}
${[0, 1, 2].map(이름).join('')}
<div class="칸" style="left:40px;top:${위}px;width:${W7}px;height:${H7}px">${방향('dir-1.webp', '56% 50%', '아이를 떠나보내는 마음')}${방향('dir-2.webp', '30% 50%', '숫자로 보여 주는 규모')}</div>
<div class="칸 먹" style="left:440px;top:${위}px;width:${W7}px;height:${H7}px;padding:0 28px">${대본.map(([n, b], i) => `<div style="display:grid;align-content:center;height:132px;${i ? 'border-top:1px solid #4a4a4a' : ''}"><p class="s" style="color:#a8a8a8">장면 ${n}</p><p data-t style="font:800 26px/1.26 'Inter Tight','SUIT';letter-spacing:-.05em;margin-top:3px">${b}</p></div>`).join('')}</div>
${컷(840, 위, W7, H7, 'd-out2.webp', '36% 50%')}
`, '세 번 확인'));
}

// 8 광고 방: 오른쪽은 영상과 그 순간에 찍은 의견 하나, 왼쪽은 되는 일 셋
s.push(쪽('', `
<div class="칸" style="left:500px;top:0;width:780px;height:412px"><img src="그림/app-player.webp" style="object-position:50% 42%" alt=""></div>
<div class="칸 먹" style="left:500px;top:412px;width:780px;height:308px"><img class="ab" src="그림/app-bar-mono.webp" style="mix-blend-mode:screen;left:0;top:6px;width:780px;height:auto" alt="">
<p class="ab" data-t style="left:28px;top:192px;width:130px;font:800 40px/1.1 'Inter Tight';letter-spacing:-.05em">0:32</p><p class="ab" data-t style="left:158px;top:192px;width:590px;font:700 25px/1.4 'Inter Tight','SUIT';letter-spacing:-.04em">운전석 장면에서 트럭이 뒤로 가는 것처럼 보여요. 앞으로 나가는 게 보이면 좋겠어요.</p></div>
${큰(T.p8.큰말)}
${p(40, 232, 400, 'b', T.p8.받침)}
${아래(`${T.p8.짚기.map((c) => `<p class="b" data-t>${c.이름}<br><span class="m" style="font-weight:600">${c.글}</span></p>`).join('')}<p class="s m" data-t>${T.예시.방}</p>`, 420)}
`, '내 광고 방'));

// 9 제품: 보내신 사진은 작게, 그 사진으로 만든 장면은 크게. 두 병이 나란히 서되 겹치지 않는다
s.push(쪽('', `
<div class="칸" style="left:570px;top:0;width:710px;height:720px"><img class="ab" src="그림/karin-2028-ondo.webp" style="width:851px;height:auto;left:-46px;top:-71px" alt=""></div>
<div class="칸" style="left:300px;top:340px;width:270px;height:380px"><img class="ab" src="그림/ondo-pack.webp" style="width:340px;height:auto;left:-35px;top:-44px" alt=""></div>
${p(318, 354, 200, 's', '보내신 사진', 'z-index:4')}
${p(960, 24, 300, 's', '그 사진으로 만든 장면 이미지', 'z-index:4;text-align:right')}
${큰(T.p9.큰말)}
${p(40, 228, 480, 'b', T.p9.받침)}
${아래(`<p class="b" data-t>${T.p9.모델}</p><p class="s m" data-t>${T.예시.ondo}</p>`, 236)}
`, '제품과 모델'));

// 10 시작: 분홍은 여기 한 번. 사진 없이 큰 한마디와 주소로 끝낸다
s.push(쪽('분홍쪽', `
<p class="ab" data-t="bleed" style="left:32px;top:24px;width:1236px;font:800 184px/1.03 'Inter Tight','SUIT';letter-spacing:-.07em;white-space:nowrap">${T.p10.큰말.join('<br>')}</p>
<div class="ab lg" style="right:40px;top:44px;width:220px">${로고('검정')}</div>
<p class="ab" data-t style="left:37px;top:520px;font:800 52px/1.15 'Inter Tight';letter-spacing:-.055em;white-space:nowrap">${링크[0]}</p>
${p(40, 592, 640, 'b', T.p10.받침)}
<div class="ab" style="left:860px;top:532px;width:400px;display:grid;gap:7px">${링크.slice(1).map((u, i) => `<p class="b" data-t style="display:grid;grid-template-columns:206px 1fr;font-size:18px"><span>${u}</span><span style="font-weight:600">${T.p10.링크이름[i + 1]}</span></p>`).join('')}</div>
`, '시작하기'));

내기('B', 'SYNK PULSE 소개서 시안 B', css + `.값{display:grid;grid-template-columns:320px 1fr 340px;align-items:center;height:82px;border-top:1px solid #0a0a0a}.값:last-child{border-bottom:1px solid #0a0a0a}`, s);
console.log('B 지음', s.length + '쪽');
