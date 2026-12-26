'use strict';
// A3: 2026-12-23 유호님이 「웅 그렇게 진행해」로 고르신 소개서다. A2(고친 A)에서 6쪽부터 9쪽까지를 향수 광고 한 편으로 이었다.
// 작품 쪽의 제목은 장면이 정한 자리에 선다.
// 「잠깐」은 스쿨존 길바닥에, 「다리가 기억하는 것」은 해가 지는 하늘에, 두 그룹은 큰 얼굴 사이에 둔다.
// 밤과 낮: 작품과 광고 방은 검은 쪽, 값과 맡기는 방법은 흰 쪽이다. 고르신 새 홈페이지와 같은 박자다.
const fs = require('fs'), path = require('path');
const { 아이콘, T, 로고, 팀, 쪽, 내기, 값, 링크, 이력 } = require('./공통.cjs');
const 재 = JSON.parse(fs.readFileSync(path.join(__dirname, '맞춤.json'), 'utf8'));
const 띠위 = 624, 위 = 36, 옆 = 32, 폭 = 1216;

/** 큰 한 줄: 글자의 실제 잉크 폭이 w가 되도록 크기를 맞추고, 왼쪽 끝을 x에 붙인다. */
const 줄 = (k, { x = 옆, w = 폭, y = 위, fill = '#fff' } = {}) => {
  const m = 재[k], f = w / m.폭;
  return `<svg class="ab" style="left:0;top:0;width:1280px;height:720px;z-index:5" viewBox="0 0 1280 720"><text x="${(x - m.왼 * f).toFixed(2)}" y="${(y + m.위 * f).toFixed(2)}" fill="${fill}" xml:space="preserve" style="font-family:'Inter Tight','SUIT';font-size:${f.toFixed(2)}px;letter-spacing:-.055em">${m.부.map(([t, g]) => `<tspan style="font-weight:${g}">${t}</tspan>`).join('')}</text></svg>`;
};
const 채움 = (img, 더 = '') => `<img class="ab" src="그림/${img}" style="left:0;top:0;width:1280px;height:${띠위}px;object-fit:cover;${더}" alt="">`;
const 칸 = (x, y, w, h, img, 자리 = '50% 50%', 더 = '') => `<img class="ab" src="그림/${img}" style="left:${x}px;top:${y}px;width:${w}px;height:${h}px;object-fit:cover;object-position:${자리};${더}" alt="">`;
const p = (x, y, w, cls, t, 더 = '') => `<p class="ab ${cls}" data-t style="left:${x}px;top:${y}px;width:${w}px;${더}">${t}</p>`;
/** 아래 검은 띠: 칸마다 굵은 줄 하나와 설명 한두 줄 */
const 띠 = (칸들) => `<div class="ab 띠" style="left:0;top:${띠위}px;width:1280px;height:${720 - 띠위}px">${칸들.map(([x, w, a, b]) => `<div class="ab" style="left:${x}px;top:16px;width:${w}px">${a ? `<p class="h" data-t>${a}</p>` : ''}${b ? `<p class="d" data-t>${b}</p>` : ''}</div>`).join('')}</div>`;

const css = `
.sl{background:#000;color:#fff}
.낮{background:#fff;color:#0a0a0a}
.띠{background:#000;z-index:6}
.h{font:700 19px/1.35 'Inter Tight','SUIT';letter-spacing:-.025em}
.d{font:500 16px/1.42 'Inter Tight','SUIT';letter-spacing:-.015em;color:#c6c6c6;margin-top:2px}
.f{font:600 19px/1.4 'Inter Tight','SUIT';letter-spacing:-.025em;z-index:6}
.그늘{position:absolute;left:0;top:0;width:1280px;height:260px;background:linear-gradient(rgba(0,0,0,.42),rgba(0,0,0,0));z-index:2}
.낮 .띠{background:#fff}.낮 .d,.낮 .t{color:#5a5a5a}
.word svg{width:100%;height:auto}.word path{fill:currentColor}
.먹{color:#160b04;z-index:5}
`;
const s = [];

// 1 표지
s.push(쪽('', `
${채움('w-night.webp', 'height:auto')}
<div class="그늘" style="height:180px;opacity:.55"></div>
${줄('p1', { w: 860, y: 38 })}
<div class="ab lg" style="right:32px;top:658px;width:200px;z-index:7">${로고('흰')}</div>
<div class="ab 띠" style="left:0;top:${띠위}px;width:1280px;height:96px"></div>
${아이콘(32, 640, 64).replace('z-index:4', 'z-index:7')}
<p class="ab h" data-t style="left:112px;top:659px;width:640px;z-index:7;font-size:21px">${T.p1.받침}</p>
`, '표지'));

// 2 잠깐: 제목이 스쿨존 노면 글씨로 길에 칠해져 있다(노면글씨.py가 굽는다). 왼쪽 검은 칸은 다른 쪽의 큰 한 줄 자리에 「대상」을 세운다
s.push(쪽('', `
<img class="ab" src="그림/잠깐-노면.webp" style="left:320px;top:0;width:960px;height:720px" alt="잠깐">
<p class="ab" data-t style="left:29px;top:21px;font:800 84px/1.2 'SUIT';letter-spacing:-.055em">대상</p>
${p(32, 134, 270, 'h', T.p2.수상.replace('유스업 ', '유스업<br>').replace('공모전 ', '공모전<br>').replace(/ 대상$/, ''), 'font-size:20px;letter-spacing:-.035em')}
<div class="ab" style="left:32px;bottom:30px;width:268px">
<p class="d" data-t style="color:#e2e2e2">${T.p2.이야기.replace('위험을 ', '위험을<br>').replace('아빠를 ', '아빠를<br>')}</p>
<p class="d" data-t style="margin-top:12px;color:#b4b4b4">${이력.잠깐주최}, 40초</p>
</div>
`, '잠깐'));

// 3 다리가 기억하는 것: 제목은 해가 지는 쪽 하늘에 조용히 두고, 사실은 맞은편 하늘에 작게 적는다
s.push(쪽('', `
<img class="ab" src="그림/b-4-tall.webp" style="left:0;top:-226px;width:1280px" alt="">
${줄('다리', { x: 828, w: 420, y: 37, fill: '#160b04' })}
${p(32, 34, 420, 'h 먹', 이력.다리.join(' '))}
${p(32, 62, 420, 'd 먹', `${이력.상영[1]}<br>${이력.상영[0]}, 2분 58초`, 'margin:0')}
`, '다리가 기억하는 것'));
// 4 녹틴과 리벳: 세로 장면 넷이 쪽을 꽉 채운다. 이름과 소개는 비 오는 밤하늘과 맑은 하늘에 선다(하늘잇기.py가 하늘만 위로 잇는다)
{
  // [파일, 두 눈 가운데 x, y] (1080 폭 장면에서 잰 값), r은 확대 배율. 두 얼굴의 눈높이는 y=300에 맞춘다
  const 얼굴 = (f, cx, cy, x, r) => `<div class="ab" style="left:${x}px;top:0;width:320px;height:720px;overflow:hidden"><img class="ab" src="그림/${f}.webp" style="left:${Math.min(0, Math.round(160 - cx * r))}px;top:${Math.round(300 - cy * r)}px;width:${Math.round(1080 * r)}px" alt=""></div>`;
  const 무대 = (x, 팀이름, 로고y, 장면, 소개, 곡) => `<img class="ab" src="그림/${장면}.webp" style="left:${x}px;top:0;width:320px;height:720px" alt=""><div class="ab word" style="left:${x + 32}px;top:${로고y}px;width:256px">${팀(팀이름)}</div>${p(x + 32, 122, 280, 'h', 소개, 'font-size:18px;white-space:nowrap')}${p(x + 32, 149, 280, 'd', 곡, 'color:#fff;margin:0')}`;
  s.push(쪽('', `
${얼굴('n-15.2', 545, 792, 0, .385)}
${무대(320, 'noctin', 34, 'nm-2-tall', T.p4.녹틴소개, T.p4.녹틴곡)}
${무대(640, 'rivet', 41, 'rm-5-tall', T.p4.리벳소개, T.p4.리벳곡)}
${얼굴('r-13.4', 540, 702, 960, .5)}
`, '녹틴과 리벳'));
}

// 5 값: 가장 많이 찾을 값 하나를 크게, 오른쪽은 비워 둔다
{
  const [첫, ...남] = 값.map((v, i) => [...v, T.p5.표[i]]);
  const 사실 = ([a, b, c, d]) => [a, b, c, d ? `수정 ${d}` : ''].filter(Boolean).join(', ');
  s.push(쪽('낮', `
${줄('값', { w: 660, y: 44, fill: '#0a0a0a' })}
${p(784, 42, 464, 'f', 사실(첫[2]), 'font-size:27px;line-height:1.3;letter-spacing:-.035em')}
${p(784, 86, 464, 'd', T.p5.받침.replace('않습니다. ', '않습니다.<br>'), 'margin:0;font-size:17px;text-wrap:balance')}
<div class="ab" style="left:32px;top:196px;width:1216px">${남.map(([n, v, 표]) => `<div class="값"><p style="font:700 30px/1.2 'Inter Tight','SUIT';letter-spacing:-.035em" data-t>${n}</p><p class="t" data-t>${사실(표)}</p><p style="font:300 68px/1 'Inter Tight','SUIT';letter-spacing:-.055em;text-align:right;white-space:nowrap" data-t>${v}</p></div>`).join('')}</div>
`, '맡길 일과 값'));
}

// 6 무료 초안: 흰 쪽이라 앱의 입력 칸이 종이에 그대로 놓이고, 옆에 나온 초안이 선다. 왼쪽 세 줄은 한 묶음으로 두고 첫 줄을 초안의 「길이」 칸 높이에 맞춘다
s.push(쪽('낮', `
${줄('p6', { w: 640, fill: '#0a0a0a' })}
${p(784, 25, 464, 'f', T.p6.받침, 'font-size:18px;text-wrap:pretty')}
${p(784, 80, 464, 'd', T.예시.ondo, 'margin:0')}
<img class="ab" src="그림/app-in.webp" style="left:32px;top:152px;width:406px" alt="">
<div class="ab" style="left:32px;top:495px;width:410px">${T.p6.짚기.map((t) => `<p style="font:600 27px/43px 'Inter Tight','SUIT';letter-spacing:-.04em;white-space:nowrap" data-t>${t}</p>`).join('')}</div>
<div class="ab" style="left:470px;top:128px;width:350px;height:592px;overflow:hidden"><img class="ab" src="그림/ondo-linen-one.webp" style="left:-10px;top:-24px;width:370px" alt=""></div>
<div class="ab" style="left:820px;top:128px;width:460px;height:592px;background:#0a0a0a;overflow:hidden"><img class="ab" src="그림/app-panel.webp" style="left:-478px;top:-164px;width:1000px;clip-path:inset(20.5% 0 18% 49.4%)" alt=""></div>
`, '무료 초안'));

// 7 세 번: 향수 광고 한 편이 방향, 글, 그림으로 차례차례 서는 것을 세 줄로 보인다. 줄마다 위에 가는 선이 쪽을 가로지르고, 그림이 있는 줄은 그림의 윗변이 그 선을 잇는다.
// 글 네 칸과 그림 네 칸은 같은 장면이 위아래로 짝이다. 네 장면은 얼굴, 먼 자리, 손끝, 제품으로 거리를 달리해 영상의 컷처럼 이어진다
{
  const 왼 = 320, 칸폭 = 234, 틈 = 8, 줄위 = [128, 352, 456], 줄높 = [212, 92, 264];
  const 나눔 = [' 함께', ' 결제', ' 의견'].map((말, i) => T.p7.확인[i].글.replace(말, 말.replace(' ', '<br>')));
  const 머리 = (i) => `<p class="ab" data-t style="left:29px;top:${줄위[i] + 11}px;font:800 62px/1 'Inter Tight';letter-spacing:-.05em">${i + 1}</p><p class="ab h" data-t style="left:84px;top:${줄위[i] + 14}px;width:220px;font-size:22px">${T.p7.확인[i].이름}</p><p class="ab d" data-t style="left:84px;top:${줄위[i] + 45}px;width:220px;margin:0">${나눔[i]}</p>`;
  const 선 = (y, w) => `<div class="ab" style="left:32px;top:${y}px;width:${w}px;height:1px;background:#0a0a0a"></div>`;
  // 방향 두 안: 같은 병과 같은 모델을 같은 자리에 두고 아침과 밤만 바꾼 가로 장면. 왼쪽 빈자리에 안 이름이 앉는다
  const 방향 = (i, img, 그늘) => `<div class="ab" style="left:${왼 + i * 484}px;top:${줄위[0]}px;width:476px;height:${줄높[0]}px;overflow:hidden"><img class="ab" src="그림/${img}.webp" style="left:0;top:0;width:476px;height:${줄높[0]}px;object-fit:cover;object-position:62% 50%" alt=""><div class="ab" style="left:0;top:0;width:476px;height:${줄높[0]}px;background:linear-gradient(90deg,rgba(0,0,0,${그늘}),rgba(0,0,0,0) 56%)"></div><p class="ab" data-t style="left:22px;bottom:16px;font:700 28px/1.25 'Inter Tight','SUIT';letter-spacing:-.04em;color:#fff"><span style="font-size:17px;letter-spacing:-.02em;display:block">${T.p7.방향[i][0]}</span>${T.p7.방향[i][1]}</p></div>`;
  // 네 장면: [파일, 자리를 잰 폭, 칸 가운데에 올 x, y, 배율]
  const 눈 = [['ondo-morning-cut', 1064, 597, 828, .252], ['ondo-gallery', 720, 360, 742, .34], ['ondo-night-hand', 1122, 527, 640, .222], ['ondo-box', 720, 366, 700, .4]];
  s.push(쪽('낮', `
${줄('p7', { w: 640, fill: '#0a0a0a' })}
${p(784, 37, 464, 'f', T.p7.받침.replace('그만두면 ', '그만두면<br>'), 'font-size:25px;line-height:1.32;letter-spacing:-.035em')}
${선(줄위[0], 288)}${선(줄위[1], 1248)}${선(줄위[2], 288)}
${[0, 1, 2].map(머리).join('')}
${p(32, 0, 270, 'd', T.예시.ondo.replace('브랜드 ', '브랜드<br>'), 'margin:0;top:auto;bottom:24px')}
${방향(0, 'ondo-way-morning', .42)}${방향(1, 'ondo-way-night', 0)}
${T.p7.장면.map(([t, g], i) => { const x = 왼 + i * (칸폭 + 틈), [f, W, cx, cy, r] = 눈[i]; return `<div class="ab" style="left:${x}px;top:${줄위[1] + 11}px;width:${칸폭}px;padding-right:12px"><p style="font:700 17px/1.3 'Inter Tight'" data-t>${t}</p><p data-t style="font:600 17px/1.42 'Inter Tight','SUIT';letter-spacing:-.03em;margin-top:3px;text-wrap:pretty">${g}</p></div><div class="ab" style="left:${x}px;top:${줄위[2]}px;width:${i === 3 ? 1280 - x : 칸폭}px;height:${줄높[2]}px;overflow:hidden"><img class="ab" src="그림/${f}.webp" style="left:${(칸폭 / 2 - cx * r).toFixed(1)}px;top:${(줄높[2] * .5 - cy * r).toFixed(1)}px;width:${(W * r).toFixed(1)}px" alt=""></div>`; }).join('')}
`, '세 번 확인'));
}

// 8 한 방: 세로 광고 한 편을 쪽 높이 그대로 세우고, 그 순간에 남긴 의견을 시각과 함께 크게 읽힌다
const 의견 = T.p8.의견;
{
  const 영x = 875, 지금 = 5, 길이 = 15, 막대 = [28, 349];
  const 자리 = (초) => (막대[0] + (막대[1] - 막대[0]) * 초 / 길이).toFixed(1);
  const 초 = (t) => { const [m, s2] = t.split(':').map(Number); return m * 60 + s2; };
  s.push(쪽('', `
${줄('p8', { w: 640 })}
${p(33, 118, 760, 'f', T.p8.받침, 'font-size:20px;color:#d2d2d2;font-weight:500')}
${p(33, 150, 760, 'd', T.예시.ondo, 'margin:0;color:#8f8f8f')}
<div class="ab" style="left:32px;top:196px;width:783px">${의견.map(([t, g]) => `<div class="의견${초(t) === 지금 ? ' 켬' : ''}"><p class="때" data-t>${t}</p><p class="말" data-t>${g}</p></div>`).join('')}</div>
<img class="ab" src="그림/ondo-gallery.webp" style="left:${영x}px;top:0;width:405px;height:720px" alt="">
<div class="ab" style="left:${영x}px;top:500px;width:405px;height:220px;background:linear-gradient(rgba(0,0,0,0),rgba(0,0,0,.78))"></div>
<svg class="ab" style="left:${영x}px;top:0;width:405px;height:720px;z-index:4" viewBox="0 0 405 720"><g transform="translate(14 0)"><rect x="${막대[0]}" y="628" width="${막대[1] - 막대[0]}" height="4" rx="2" fill="#fff" opacity=".38"/><rect x="${막대[0]}" y="628" width="${자리(지금) - 막대[0]}" height="4" rx="2" fill="#fff"/>${의견.map(([t]) => `<circle cx="${자리(초(t))}" cy="630" r="${초(t) === 지금 ? 10 : 6}" fill="#fff"/>`).join('')}<circle cx="46" cy="672" r="18" fill="#fff"/><path d="M41 663.5v17l14-8.5z" fill="#0a0a0a"/></g></svg>
<p class="ab" data-t style="left:${영x + 90}px;top:659px;font:600 18px/26px 'Inter Tight';color:#fff;z-index:5">0:05 / 0:15</p>
<p class="ab" data-t style="left:${영x + 263}px;top:659px;width:100px;text-align:right;font:600 18px/26px 'Inter Tight','SUIT';letter-spacing:-.03em;color:#fff;z-index:5">${T.p8.크게}</p>
<div class="ab" style="left:32px;top:616px;width:800px">${T.p8.짚기.slice(1).map((c, i) => `<div class="ab" style="left:${[0, 420][i]}px;top:0;width:${[400, 380][i]}px"><p class="h" data-t>${c.이름}</p><p class="d" data-t>${c.글}</p></div>`).join('')}</div>
`, '내 광고 방'));
}

// 9 제품: 보내신 사진 한 장과 그 사진으로 만든 두 장면. 모델의 얼굴은 자르지 않는다
s.push(쪽('낮', `
${줄('p9', { w: 640, fill: '#0a0a0a' })}
${p(784, 38, 464, 'f', T.p9.받침, 'font-size:18px;text-wrap:pretty')}
${[['ondo-pack.webp', 900, 1200, 0.50106, 0.57063, 325, 0], ['ondo-bar-one.webp', 720, 1280, 0.49848, 0.58861, 194.36, 324]].map(([f, W, H, lx, ly, bw, x]) => { const r = 156 / bw; return `<div class="ab" style="left:${x}px;top:128px;width:316px;height:496px;overflow:hidden"><img class="ab" src="그림/${f}" style="width:${(W * r).toFixed(1)}px;left:${(158 - lx * W * r).toFixed(1)}px;top:${(312 - ly * H * r).toFixed(1)}px" alt=""></div>`; }).join('')}
${칸(648, 128, 632, 496, 'karin-ondo-one.webp', '50% 19%')}
${띠([[32, 280, '', T.p9.사진[0]], [340, 300, '', T.p9.사진[1]], [664, 584, '', `${T.p9.모델}<br>${T.예시.ondo}`]])}
`, '제품과 모델'));

// 10 시작하기: 의뢰 주소를 크게, 나머지 길은 조용한 한 줄로
const 주소 = ['https://workspace.synk.im/pulse-app/', 'https://synk.im/studio/fit/', 'https://synk.im/pulse/casting/', 'mailto:hello@synk.im'];
s.push(쪽('', `
<div class="ab" style="left:0;top:0;width:1280px;height:474px;overflow:hidden"><img class="ab" src="그림/w-bus.webp" style="left:0;top:0;width:1280px" alt=""></div>
${줄('p10', { w: 640, y: 38 })}
<p class="ab" data-t style="left:32px;top:505px;font:700 54px/1.15 'Inter Tight';letter-spacing:-.025em;white-space:nowrap"><a href="${주소[0]}">${링크[0]}</a></p>
${p(33, 574, 500, 'f', T.p10.링크이름[0], 'font-size:22px')}
<div class="ab" style="left:33px;top:650px;width:1216px;display:flex;justify-content:space-between">${링크.slice(1).map((u, i) => `<p data-t style="font:600 20px/1.5 'Inter Tight','SUIT';letter-spacing:-.03em"><a href="${주소[i + 1]}">${u}</a><span style="color:#a8a8a8;font-weight:500;margin-left:10px">${T.p10.링크이름[i + 1]}</span></p>`).join('')}</div>
<div class="ab lg" style="right:32px;top:528px;width:220px">${로고('흰')}</div>
`, '시작하기'));

const 판css = css + `.값{display:grid;grid-template-columns:300px 1fr 420px;align-items:center;height:122px;border-top:1px solid #0a0a0a}.t{font:500 20px/1.4 'Inter Tight','SUIT';letter-spacing:-.02em;color:#c6c6c6}
a{color:inherit;text-decoration:none}.의견{display:grid;grid-template-columns:188px 1fr;align-items:center;height:124px;border-top:1px solid #3a3a3a}.의견:last-child{border-bottom:1px solid #3a3a3a}.때{font:300 60px/1 'Inter Tight';letter-spacing:-.05em;color:#8d8d8d}.말{font:600 30px/1.3 'Inter Tight','SUIT';letter-spacing:-.045em;color:#8d8d8d}.켬 .때,.켬 .말{color:#fff}`;
내기('A3', 'SYNK PULSE 소개서', 판css, s);
// 가게용 네 쪽: 문의하신 가게에 그날 바로 붙여 보내는 판이다. 위 열 쪽에서 골라 묶기만 하니 글과 값은 늘 열 쪽 판과 같다.
// 표지가 빠져 제품 쪽이 첫 쪽이 되므로, 어디서 온 소개서인지 그 쪽 오른쪽 아래에 로고 하나만 더한다
const 가게 = ['제품과 모델', '맡길 일과 값', '세 번 확인', '시작하기'].map((n) => s.find((x) => x.includes(`aria-label="${n}"`)));
if (가게.some((x) => !x)) throw new Error('가게용 판의 쪽 이름이 바뀌었다');
가게[0] = 가게[0].replace(/<\/section>\s*$/, `<div class="ab lg" style="right:32px;top:644px;width:176px;z-index:7">${로고('먹')}</div>\n</section>`);
내기('A3_가게', 'SYNK PULSE 소개서, 가게', 판css, 가게);
console.log('A3 지음', s.length + '쪽, 가게용', 가게.length + '쪽');
