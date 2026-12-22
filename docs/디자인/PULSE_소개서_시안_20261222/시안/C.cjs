'use strict';
// C안 「작품집」: 흰 면과 검은 면을 번갈아 두고 사진에는 여백을 두른다. 글은 작고 조용하게, 사진만 크게.
const { 아이콘, T, 로고, 팀, 쪽, 내기, 값, 링크, 이력 } = require('./공통.cjs');
const K = '#0b0b0c', W = '#FFFFFF';
const p = (x, y, w, cls, t, 더 = '') => `<p class="ab ${cls}" data-t style="left:${x}px;top:${y}px;width:${w}px;${더}">${t}</p>`;
const 사진 = (x, y, w, h, img, 자리 = '50% 50%') => `<img class="ab" src="그림/${img}" style="left:${x}px;top:${y}px;width:${w}px;height:${h}px;object-fit:cover;object-position:${자리}" alt="">`;

const css = `
.sl{background:${W}}
.bk{background:${K}}
.b{font:450 20px/1.5 'Inter Tight','SUIT';letter-spacing:-.02em}
.s{font:450 17px/1.48 'Inter Tight','SUIT';letter-spacing:-.012em}
.t{font:300 58px/1.2 'Inter Tight','SUIT';letter-spacing:-.05em}
.w{color:#fff}.k{color:${K}}.m{color:#666d71}
`;
const s = [];

s.push(쪽('', `
${사진(0, 0, 880, 720, 'b-2.webp', '20% 50%')}
<div class="ab lg" style="left:916px;top:40px;width:220px">${로고('검정')}</div>
<p class="ab k" data-t style="left:911px;top:244px;width:360px;font:400 75px/1.18 'Inter Tight','SUIT';letter-spacing:-.075em;white-space:nowrap">${T.p1.큰말.join('<br>')}</p>
${아이콘(916, 608, 72)}
${p(1006, 621, 240, 's k', T.p1.받침.replace('웹 앱 ', '웹 앱<br>'))}
`, '표지'));

s.push(쪽('', `
${사진(640, 0, 640, 720, 'j-16.6.webp', '40% 62%')}
${사진(40, 40, 300, 400, 'j-28.5.webp', '36% 58%')}
<p class="ab t k" data-t style="left:36px;top:470px;width:540px">잠깐</p>
${p(40, 556, 500, 'b k', T.p2.이야기)}
${p(40, 648, 560, 's k', `${T.p2.수상}, 40초`, 'font-weight:700')}
`, '잠깐'));

// 같은 자리, 1970년과 오늘. 다리 상판의 높이를 두 장에서 맞춘다
s.push(쪽('bk', `
<div class="ab" style="left:40px;top:40px;width:500px;height:452px;overflow:hidden"><img class="ab" src="그림/w-1970.webp" style="left:-50px;top:-9px;width:884px" alt=""></div>
<div class="ab" style="left:556px;top:40px;width:684px;height:452px;overflow:hidden"><img class="ab" src="그림/w-light2.webp" style="left:-10px;top:-3.5px;width:884px" alt=""></div>
<p class="ab t w" data-t style="left:36px;top:518px;width:540px">다리가<br>기억하는 것</p>
${p(556, 526, 480, 'b w', T.p3.이야기)}
${p(556, 602, 592, 's w', `${이력.다리.join(' ')}, 2분 58초<br>${이력.상영[1]}<br>${이력.상영[0]}`, 'opacity:.72')}
`, '다리가 기억하는 것'));

// 얼굴 하나와 네 명이 함께 선 장면을 짝지어 놓고, 이름과 곡을 그 그룹 아래에 붙인다
s.push(쪽('', `
${사진(40, 40, 384, 540, 'n-15.2.webp', '50% 38%')}${사진(440, 40, 400, 262, 'n_k2.webp', '50% 41%')}
${사진(440, 318, 400, 262, 'r_k2.webp', '50% 45%')}${사진(856, 40, 384, 540, 'r-13.4.webp', '50% 36%')}
${p(454, 52, 200, 's w', 'NOCTIN', 'font-weight:600')}${p(454, 330, 200, 's w', 'RIVET', 'font-weight:600')}
${[['NOCTIN', T.p4.녹틴소개, T.p4.녹틴], ['RIVET', T.p4.리벳소개, T.p4.리벳]].map(([이름, 소개, 곡], i) => `<p class="ab k" data-t style="left:${39 + i * 816}px;top:598px;width:180px;font:500 32px/1.2 'Inter Tight';letter-spacing:-.04em">${이름}</p>
${p(40 + i * 816, 641, 384, 's k', `${소개}<br><span class="m">${곡}</span>`)}`).join('')}
`, '녹틴과 리벳'));

// 값: 칸 이름이 있는 색인 표. 칸 이름과 협의 줄은 지금 소개서에 있는 말이다
{
  const 칸폭 = 'display:grid;grid-template-columns:226px 1fr 112px 112px 128px 290px;align-items:center';
  const 줄 = 값.map(([n, v], i) => {
    const [a, b, c, d] = T.p5.표[i];
    const 사실 = i === 3 ? `<p class="b k" data-t style="grid-column:2/6">편수와 컷 수, 일정, 수정 횟수 협의</p>` : `<p class="b k" data-t style="padding-right:20px">${a}</p><p class="b k" data-t>${b || '5장'}</p><p class="b k" data-t>${c}</p><p class="b k" data-t>${d}</p>`;
    const 큼 = i === 0;
    return `<div style="${칸폭};height:${큼 ? 128 : 76}px;border-top:1px solid ${K}"><p class="k" data-t style="font:500 ${큼 ? 38 : 26}px/1.2 'Inter Tight','SUIT';letter-spacing:-.04em">${n.replace(' 5장', '')}</p>${사실}<p class="k" data-t style="font:${큼 ? '500 88px' : '300 46px'}/1 'Inter Tight','SUIT';letter-spacing:-.055em;text-align:right;white-space:nowrap">${v}</p></div>`;
  }).join('');
  s.push(쪽('', `
<p class="ab t k" data-t style="left:36px;top:36px;width:900px">${T.p5.큰말.join(' ')}</p>
<div class="ab" style="left:40px;top:146px;width:1200px"><div style="${칸폭};height:40px"><p></p><p></p>${['컷 수', '일정', '수정 횟수'].map((t) => `<p class="s k" data-t style="font-weight:600">${t}</p>`).join('')}<p></p></div>${줄}<div style="border-top:1px solid ${K}"></div></div>
${p(40, 656, 1100, 'b k', T.p5.받침)}
`, '맡길 일과 값'));
}

s.push(쪽('', `
<img class="ab" src="그림/app-panel.webp" style="left:473px;top:0;width:807px;height:720px;object-fit:cover;object-position:0 0" alt="">
<p class="ab k" data-t style="left:35px;top:34px;width:430px;font:300 70px/1.16 'Inter Tight','SUIT';letter-spacing:-.07em">${T.p6.큰말.join('<br>')}</p>
${p(40, 224, 400, 'b k', T.p6.받침, 'font-size:19px')}
${p(40, 300, 400, 's k', T.p6.짚기.join('<br>'), 'opacity:.72')}
<img class="ab" src="그림/app-in.webp" style="left:40px;top:466px;width:393px" alt="">
`, '무료 초안'));

// 세 번 확인: 위아래 선을 맞춘 세 칸. 뒤로 갈수록 넓어진다
s.push(쪽('', `
<p class="ab t k" data-t style="left:36px;top:34px;width:760px;font-size:50px">${T.p7.큰말.join(' ')}</p>
${p(40, 104, 560, 'b k', T.p7.받침)}
${사진(40, 240, 290, 206, 'dir-1.webp', '58% 50%')}${사진(40, 454, 290, 206, 'dir-2.webp', '30% 50%')}
${['아이를 떠나보내는 마음', '숫자로 보여 주는 규모'].map((t, i) => `<div class="ab" style="left:40px;top:${366 + i * 214}px;width:290px;height:80px;background:linear-gradient(rgba(0,0,0,0),rgba(0,0,0,.68))"></div>${p(54, 414 + i * 214, 260, 's w', t, 'font-weight:600')}`).join('')}
<div class="ab" style="left:354px;top:240px;width:330px;height:420px;background:#111213;padding:0 24px">${[['3', '날개는 한 장씩, 손으로 달아 줬습니다'], ['4', '볼트 하나도, 그냥 넘긴 적 없습니다'], ['5', '삼 년을, 매일 들여다봤습니다']].map(([n, b], i) => `<div style="display:grid;align-content:center;height:140px;${i ? 'border-top:1px solid #4b5053' : ''}"><p class="s w" style="opacity:.62">장면 ${n}</p><p class="w" data-t style="font:400 27px/1.3 'Inter Tight','SUIT';letter-spacing:-.05em;margin-top:2px">${b}</p></div>`).join('')}</div>
${사진(708, 240, 532, 420, 'd-out2.webp', '32% 50%')}
${T.p7.확인.map((c, i) => { const x = [40, 354, 708][i]; return `<p class="ab k" data-t style="left:${x - 1}px;top:164px;width:44px;font:300 56px/1.05 'Inter Tight';letter-spacing:-.04em">${i + 1}</p><p class="ab b k" data-t style="left:${x + 46}px;top:166px;width:${[250, 290, 490][i]}px;font-weight:650">${c.이름}</p>${p(x + 46, 196, [264, 284, 480][i], 's k', c.글)}`; }).join('')}
${p(940, 108, 300, 's k', T.예시.방, 'opacity:.72;text-align:right')}
`, '세 번 확인'));

s.push(쪽('bk', `
<img class="ab" src="그림/app-player.webp" style="left:448px;top:0;width:832px;height:390px;object-fit:cover;object-position:50% 40%" alt="">
<img class="ab" src="그림/app-bar-mono.webp" style="mix-blend-mode:screen;left:448px;top:390px;width:832px" alt="">
<p class="ab t w" data-t style="left:36px;top:36px;width:400px;font-size:50px">${T.p8.큰말.join('<br>')}</p>
<div class="ab" style="left:40px;top:206px;width:368px;display:grid;gap:18px">${[['0:09', '자막이 방송 자막처럼 조금 가벼워 보여요. 영상 분위기에 맞게 바꿔 주실 수 있을까요?'], ['0:32', '운전석 장면에서 트럭이 뒤로 가는 것처럼 보여요. 앞으로 나가는 게 보이면 좋겠어요.'], ['0:59', '끝에 회사 로고가 너무 잠깐 지나가요. 로고로 마무리해 주세요.']].map(([t, g], i) => `<div style="display:grid;grid-template-columns:62px 1fr;opacity:${i === 1 ? 1 : .6}"><p class="s w" data-t style="font-weight:650">${t}</p><p class="s w" data-t>${g}</p></div>`).join('')}</div>
<div class="ab" style="left:448px;top:576px;width:792px;display:grid;grid-template-columns:repeat(3,1fr);column-gap:24px">${T.p8.짚기.map((c) => `<div><p class="b w" data-t style="font-weight:650">${c.이름}</p><p class="s w" data-t style="margin-top:4px;opacity:.72">${c.글}</p></div>`).join('')}</div>
${p(40, 576, 368, 's w', T.p8.받침, 'opacity:.72')}
${p(40, 652, 368, 's w', T.예시.방, 'opacity:.72')}
`, '내 광고 방'));

// 제품: 보내신 사진은 작게, 그 사진으로 만든 두 장면은 크게. 셋 다 병이 정면으로 선 그림이다
s.push(쪽('', `
<p class="ab k" data-t style="left:37px;top:32px;width:300px;font:300 50px/1.2 'Inter Tight','SUIT';letter-spacing:-.055em;white-space:nowrap">${T.p9.큰말.join('<br>')}</p>
${p(40, 172, 280, 's k', T.p9.받침, 'text-wrap:pretty')}
${사진(40, 366, 240, 314, 'ondo-pack.webp', '50% 62%')}
${p(56, 646, 200, 's k', '보내신 사진')}
${사진(400, 0, 432, 720, 'ondo-bar.webp', '50% 58%')}
${사진(848, 0, 432, 720, 'karin-2028-ondo.webp', '38% 50%')}
<div class="ab" style="left:848px;top:520px;width:432px;height:200px;background:linear-gradient(rgba(0,0,0,0),rgba(0,0,0,.74))"></div>
${p(424, 646, 390, 's w', `그 사진으로 만든 장면 이미지<br><span style="opacity:.72">${T.예시.ondo}</span>`)}
${p(872, 646, 384, 's w', T.p9.모델)}
`, '제품과 모델'));

s.push(쪽('bk', `
${사진(640, 0, 640, 720, 'b-4.webp', '49% 50%')}
<p class="ab t w" data-t style="left:34px;top:30px;width:600px;font-size:116px;line-height:1.1;letter-spacing:-.065em">${T.p10.큰말.join('<br>')}</p>
<p class="ab w" data-t style="left:38px;top:338px;width:590px;white-space:nowrap;font:500 43px/1.2 'Inter Tight';letter-spacing:-.03em">${링크[0]}</p>
${p(40, 398, 560, 'b w', T.p10.받침, 'opacity:.72')}
<div class="ab" style="left:40px;top:512px;width:580px">${링크.slice(1).map((u, i) => `<div style="display:grid;grid-template-columns:200px 1fr;align-items:baseline"><p class="s w" data-t style="line-height:1.75">${u}</p><p class="s w" data-t style="opacity:.72">${T.p10.링크이름[i + 1]}</p></div>`).join('')}</div>
<div class="ab lg" style="left:40px;top:642px;width:200px">${로고('흰')}</div>
`, '시작하기'));

내기('C', 'SYNK PULSE 소개서 시안 C', css, s);
console.log('C 지음', s.length + '쪽');
