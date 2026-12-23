'use strict';
// A2안 「한 쪽에 한 장면」을 고친 판: 작품 쪽의 제목은 장면이 정한 자리에 선다.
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
${무대(320, 'noctin', 34, 'nm-2-tall', T.p4.녹틴소개, '공식 영상 ZERO HOUR')}
${무대(640, 'rivet', 41, 'rm-5-tall', T.p4.리벳소개, '공식 영상 SOLAR DRIFT')}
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
${p(784, 86, 464, 'd', T.p5.받침, 'margin:0;font-size:17px;text-wrap:balance')}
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
<div class="ab" style="left:470px;top:128px;width:350px;height:592px;overflow:hidden"><img class="ab" src="그림/ondo-linen.webp" style="left:-10px;top:-24px;width:370px" alt=""></div>
<div class="ab" style="left:820px;top:128px;width:460px;height:592px;background:#0a0a0a;overflow:hidden"><img class="ab" src="그림/app-panel.webp" style="left:-478px;top:-164px;width:1000px;clip-path:inset(20.5% 0 18% 49.4%)" alt=""></div>
`, '무료 초안'));

// 7 세 번: 번호와 이름을 먼저 읽고 그림을 본다. 칸 사이를 띄워 셋이 차례로 보이게 한다
{
  const 대본 = [['3', '날개는 한 장씩, 손으로 달아 줬습니다'], ['4', '볼트 하나도, 그냥 넘긴 적 없습니다'], ['5', '삼 년을, 매일 들여다봤습니다']];
  const 왼 = [32, 456, 880], 너비 = 368, 위 = 268, 높 = 420;
  const 이름표 = (y, t) => `<div class="ab" style="left:32px;top:${y + 104}px;width:${너비}px;height:100px;background:linear-gradient(rgba(0,0,0,0),rgba(0,0,0,.72))"></div><p class="ab f" data-t style="left:50px;top:${y + 164}px;font-size:19px;color:#fff">${t}</p>`;
  s.push(쪽('낮', `
${줄('p7', { w: 640, fill: '#0a0a0a' })}
${p(748, 40, 500, 'f', T.p7.받침, 'text-align:right')}
${p(748, 72, 500, 'd', T.예시.방, 'margin:0;text-align:right')}
${T.p7.확인.map((c, i) => `<p class="ab" data-t style="left:${왼[i] - 4}px;top:164px;font:800 84px/1 'Inter Tight';letter-spacing:-.05em">${i + 1}</p><p class="ab h" data-t style="left:${왼[i] + 64}px;top:176px;width:300px;font-size:22px">${c.이름}</p><p class="ab d" data-t style="left:${왼[i] + 64}px;top:208px;width:304px;margin:0">${c.글}</p>`).join('')}
${칸(32, 위, 너비, 204, 'dir-1.webp', '58% 50%')}${이름표(위, '아이를 떠나보내는 마음')}
${칸(32, 위 + 216, 너비, 204, 'dir-2.webp', '30% 50%')}${이름표(위 + 216, '숫자로 보여 주는 규모')}
<div class="ab" style="left:456px;top:${위}px;width:${너비}px;height:${높}px;background:#0a0a0a;color:#fff;padding:0 26px">${대본.map(([n, b], i) => `<div style="display:grid;align-content:center;height:140px;${i ? 'border-top:1px solid #4a4a4a' : ''}"><p style="font:700 17px/1.4 'Inter Tight','SUIT';color:#a8a8a8">장면 ${n}</p><p style="font:800 26px/1.3 'Inter Tight','SUIT';letter-spacing:-.045em;margin-top:4px" data-t>${b}</p></div>`).join('')}</div>
${칸(880, 위, 너비, 높, 'd-out2.webp', '36% 50%')}
`, '세 번 확인'));
}

// 8 한 방: 영상 확인 화면을 크게
const 의견 = [['1', '0:09', '자막이 방송 자막처럼 조금 가벼워 보여요. 영상 분위기에 맞게 바꿔 주실 수 있을까요?'], ['2', '0:32', '운전석 장면에서 트럭이 뒤로 가는 것처럼 보여요. 앞으로 나가는 게 보이면 좋겠어요.'], ['3', '0:59', '끝에 회사 로고가 너무 잠깐 지나가요. 로고로 마무리해 주세요.']];
s.push(쪽('', `
${줄('p8', { w: 640 })}
${p(784, 38, 464, 'f', T.p8.받침, 'font-size:18px;text-wrap:pretty')}
<img class="ab" src="그림/app-player.webp" style="left:480px;top:128px;width:800px;height:342px;object-fit:cover;object-position:50% 45%" alt="">
<img class="ab" src="그림/app-bar-mono.webp" style="mix-blend-mode:screen;left:480px;top:470px;width:800px" alt="">
<div class="ab" style="left:32px;top:142px;width:412px;z-index:6">${의견.map(([n, t, g]) => `<div style="display:grid;grid-template-columns:44px 1fr;padding:15px 0"><span class="표">${n}</span><div><p class="h" style="line-height:30px">${t}</p><p class="d" data-t style="font-size:19px">${g}</p></div></div>`).join('')}</div>
${p(76, 580, 380, 'd', T.예시.방, 'color:#8f8f8f;z-index:6;margin:0')}
${띠(T.p8.짚기.slice(1).map((c, i) => [[32, 480][i], [420, 700][i], c.이름, c.글]))}
`, '내 광고 방'));

// 9 제품: 보내신 사진 한 장과 그 사진으로 만든 두 장면. 모델의 얼굴은 자르지 않는다
s.push(쪽('낮', `
${줄('p9', { w: 640, fill: '#0a0a0a' })}
${p(784, 38, 464, 'f', T.p9.받침, 'font-size:18px;text-wrap:pretty')}
${[['ondo-pack.webp', 900, 1200, .5007, .571, 325, 0], ['ondo-bar.webp', 720, 1280, .5, .591, 196, 324]].map(([f, W, H, lx, ly, bw, x]) => { const r = 156 / bw; return `<div class="ab" style="left:${x}px;top:128px;width:316px;height:496px;overflow:hidden"><img class="ab" src="그림/${f}" style="width:${(W * r).toFixed(1)}px;left:${(158 - lx * W * r).toFixed(1)}px;top:${(312 - ly * H * r).toFixed(1)}px" alt=""></div>`; }).join('')}
${칸(648, 128, 632, 496, 'karin-2028-ondo.webp', '50% 19%')}
${띠([[32, 280, '', '보내신 사진'], [340, 300, '', '그 사진으로 만든 장면 이미지'], [664, 584, '', `${T.p9.모델}<br>${T.예시.ondo}`]])}
`, '제품과 모델'));

// 10 시작하기: 의뢰 주소를 크게, 나머지 길은 조용한 한 줄로
s.push(쪽('', `
<div class="ab" style="left:0;top:0;width:1280px;height:474px;overflow:hidden"><img class="ab" src="그림/w-bus.webp" style="left:0;top:0;width:1280px" alt=""></div>
${줄('p10', { w: 640, y: 38 })}
<p class="ab" data-t style="left:32px;top:504px;font:700 61px/1.15 'Inter Tight';letter-spacing:-.025em;white-space:nowrap">${링크[0]}</p>
${p(33, 588, 500, 'f', T.p10.링크이름[0], 'font-size:21px')}
<div class="ab" style="left:33px;top:656px;width:1216px;display:flex;gap:44px">${링크.slice(1).map((u, i) => `<p data-t style="font:600 17px/1.5 'Inter Tight','SUIT';letter-spacing:-.02em">${u}<span style="color:#a8a8a8;font-weight:500;margin-left:10px">${T.p10.링크이름[i + 1]}</span></p>`).join('')}</div>
<div class="ab lg" style="right:32px;top:528px;width:220px">${로고('흰')}</div>
`, '시작하기'));

내기('A2', 'SYNK PULSE 소개서 시안 A 고친 판', css + `.값{display:grid;grid-template-columns:300px 1fr 420px;align-items:center;height:122px;border-top:1px solid #0a0a0a}.t{font:500 20px/1.4 'Inter Tight','SUIT';letter-spacing:-.02em;color:#c6c6c6}
.표{display:flex;align-items:center;justify-content:center;width:30px;height:30px;background:#fff;color:#0a0a0a;border-radius:15px 15px 15px 4px;font:700 17px/1 'Inter Tight'}`, s);
console.log('A2 지음', s.length + '쪽');
