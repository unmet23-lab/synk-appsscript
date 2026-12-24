'use strict';
// SYNK Calm 앱 소개서 아홉 쪽. 한 쪽에 큰 장면 하나와 큰 한 줄만 둔다. 까만 쪽은 장면, 흰 쪽은 여는 법과 약속이다.
// 문구는 문구.json, 큰 한 줄의 폭은 맞춤.json(맞춤재기.cjs), 젤리 장면은 장면/ 의 굽기 코드, 앱 화면은 앱찍기.cjs가 만든다.
const { T, 읽기, 줄, p, 칸, 오림, 로고, 아이콘, 쪽, 내기 } = require('./공통.cjs');
const 자리 = 읽기('눈금자리.json');
const 받침 = 'font-weight:500;color:#d6d6d6;font-size:18px;text-wrap:pretty';
const s = [];

// 1 표지. 왼쪽 아래 앱 아이콘은 유호님이 12-18에 「표지에 넣어줘」라고 하신 것이다(docs/디자인/앱아이콘_20261218)
s.push(쪽('', `
${칸(0, 0, 1280, 720, '젤리-표지.webp')}
${줄('p1', { w: 720, y: 38 })}
${아이콘(32, 636, 64)}
${p(114, 655, 560, 'h', T.p1.받침, 'font-size:21px')}
${로고(1034, 651, 34)}
`, '표지'));

// 2 숨 하나: 실제 세션 화면을 쪽 가득. 제목은 다음 숨이 오기 전 비어 있는 오른쪽 위에, 설명은 남은 초 왼쪽의 빈 바닥에 선다
s.push(쪽('', `
${칸(0, 0, 1280, 720, 'app-숨.webp')}
${줄('p2', { x: 660, w: 588, y: 38 })}
${p(33, 608, 400, 'f', T.p2.받침, 받침)}
`, '숨 하나'));

// 3 3분의 숨 열여덟 번: 앞에서 뒤로 멀어지는 봉우리 열여덟 개. 카메라를 멀리 물려 뒤쪽 숨도 앞쪽과 비슷한 길이로 보인다. 설명은 단계마다 시작하는 자리에서 세로 눈금으로 내린다
s.push(쪽('', `
${칸(3, 0, 1280, 720, '젤리-열여덟.webp')}
${줄('p3', { w: 640, y: 38 })}
${T.p3.단계.map(([때, 이름, 글], i) => { const x = 자리.열여덟[i][0] + 3, y = 자리.열여덟[i][1]; return `<div class="ab" style="left:${x - 14}px;top:${y + 12}px;width:1px;height:52px;background:#4c4c4c"></div><div class="ab" style="left:${x - 4}px;top:${y + 18}px;width:150px"><p style="font:300 44px/1 'Inter Tight';letter-spacing:-.05em" data-t>${때}</p><p class="h" style="margin-top:9px;white-space:nowrap" data-t>${이름}</p><p class="d" style="margin-top:2px;white-space:nowrap" data-t>${글.replace(/(마시고|마신 뒤) (?=[\d.]+초 내)/, '$1<br>')}</p></div>`; }).join('')}
<p class="ab f" data-t style="right:32px;bottom:30px;${받침};white-space:nowrap">${T.p3.받침}</p>
`, '3분의 숨 열여덟 번'));

// 4 네 장면: 젤리의 너비가 숨 한 번의 길이다. 1초가 네 젤리에서 모두 같은 폭이고, 구슬은 왼쪽 젤리부터 차례로 오르고 넘고 내려온다
{
  const 초 = 자리.넷.초, 처음 = 자리.넷.처음, 눈금 = 478;                      // 1초의 폭, 젤리 왼쪽 끝에서 들숨이 시작하는 곳까지, 눈금의 위(px)
  const 금 = (x) => `<div class="ab" style="left:${x.toFixed(1)}px;top:${눈금}px;width:1px;height:46px;background:#4c4c4c"></div>`;
  const 값 = (x, 글, n) => `<p class="ab d" data-t style="left:${(x + 7).toFixed(1)}px;top:${눈금 - 5}px;white-space:nowrap;line-height:1.35">${글}<br><b>${n}초</b></p>`;
  s.push(쪽('', `
<img class="ab" src="그림/젤리-넷.webp" style="left:0;top:118px;width:1280px" alt="">
${줄('p4', { w: 640, y: 38 })}
${p(784, 37, 464, 'f', T.p4.받침, 받침)}
${T.p4.장면.map(([이름, 때, [들, 날], 길이, 덧 = ''], i) => { const x = 32 + i * 312, a = x + 처음, b = a + 들 * 초, c = b + 날 * 초; return `${금(a)}${금(b)}${금(c)}${값(a, '들숨', 들)}${값(b, '날숨', 날)}<div class="ab" style="left:${x}px;top:560px;width:288px"><p style="font:700 30px/1.2 'Inter Tight','SUIT';letter-spacing:-.045em" data-t>${이름}</p><p class="f" style="margin-top:7px;font-size:18px" data-t>${때}</p><p class="d" style="margin-top:10px" data-t>${길이}</p>${덧 && `<p class="d" data-t>${덧}</p>`}</div>`; }).join('')}
`, '네 장면'));
}

// 5 소리 여섯: 막대의 길이는 「밤의 전환」을 처음 열었을 때의 크기 그대로다
{
  const 첫 = 218, 줄높 = 84, 막 = 246;                                    // 첫 막대의 가운데 높이, 줄 사이, 막대 그림의 왼쪽
  const 가운데 = (i) => 첫 + 줄높 * i;
  s.push(쪽('', `
<img class="ab" src="그림/젤리-소리.webp" style="left:${막}px;top:130px;width:720px" alt="">
${줄('p5', { w: 640, y: 38 })}
${p(784, 37, 464, 'f', T.p5.받침, 받침)}
${T.p5.소리.map(([이름, 값], i) => `${p(32, 가운데(i) - 14, 250, 'f', 이름)}<div class="ab" style="left:${막 + 자리.소리[i][1]}px;top:${가운데(i) + 13}px;width:${자리.소리[i][2] - 자리.소리[i][1]}px;height:1px;background:#3c3c3c"></div>${p(926, 가운데(i) - 17, 60, 'f', 값, "font:500 22px/1.5 'Inter Tight'")}`).join('')}
${T.p5.짚기.map((t, i) => p(1024, 가운데(i * 2) - 14, 224, 'f', t, 'font-size:18px;text-wrap:pretty')).join('')}
${p(1024, 가운데(5) + 2, 224, 'd', T.p5.그림설명, 'text-wrap:pretty;top:auto;bottom:32px')}
`, '소리 여섯'));
}

// 6 여는 법: 까만 앱 화면 둘이 흰 쪽에 그대로 놓인다
s.push(쪽('낮', `
${줄('p6', { w: 640, y: 38, fill: '#0a0a0a' })}
<img class="ab" src="그림/app-첫화면.webp" style="left:32px;top:142px;width:864px;height:486px;border-radius:10px" alt="PC에서 연 첫 화면">
<img class="ab" src="그림/app-휴대폰.webp" style="left:964px;top:38px;width:284px;height:614.6px;border-radius:30px" alt="휴대폰에서 숨을 고르는 화면">
${T.p6.짚기.map((t, i) => p([32, 964][i], 664, [860, 284][i], 'f', t, 'font-size:18px;white-space:nowrap')).join('')}
`, '여는 법'));

// 7 끝 화면과 회복 기록
s.push(쪽('', `
${오림('app-끝.webp', 1280, [420, 60, 852, 552], 14, 146, 772)}
${오림('app-기록.webp', 1280, [824, 0, 456, 720], 824, 0, 456)}
${줄('p7', { w: 640, y: 38 })}
${p(33, 112, 460, 'f', T.p7.받침, 받침)}
<p class="ab d" data-t style="right:488px;top:114px;white-space:nowrap">${T.p7.그림설명}</p>
<div class="ab" style="left:33px;top:664px;width:760px;display:flex;gap:44px">${T.p7.짚기.map((t) => `<p class="f" style="font-size:17px;white-space:nowrap" data-t>${t}</p>`).join('')}</div>
`, '끝 화면과 회복 기록'));

// 8 약속하지 않는 것: 큰 한 줄, 약속 넷, 연구 출처가 위에서 아래로 갈수록 작아진다. 연구는 이 앱을 시험한 것이 아니라는 말과 한 줄에 둔다
s.push(쪽('낮', `
${줄('p8', { w: 1216, y: 40, fill: '#0a0a0a' })}
<div class="ab 답" style="left:32px;top:200px;width:1216px">${T.p8.약속.map((t) => `<p data-t>${t.replace(/^(.+?[을를도]|.+?썼는지) /, '<b>$1</b> ')}</p>`).join('')}</div>
<div class="ab" style="left:32px;top:586px;width:1216px;height:1px;background:#0a0a0a"></div>
${p(32, 608, 320, 'f', T.p8.받침.replace('이 앱을', '이&nbsp;앱을'), 'font-size:18px')}
${[[0, 1, 2], [3, 4]].map((칸들, i) => `<div class="ab" style="left:${[400, 808][i]}px;top:609px;width:440px">${칸들.map((j) => `<p class="d" style="white-space:nowrap" data-t><b>${T.p8.연구[j][0]}</b> ${T.p8.연구[j][1]}</p>`).join('')}</div>`).join('')}
`, '약속하지 않는 것'));

// 9 시작하기: 표지와 같은 젤리에서 구슬이 언덕을 넘어 내려와 쉰다
s.push(쪽('', `
${칸(0, 0, 1280, 720, '젤리-끝.webp')}
${줄('p9', { w: 640, y: 38 })}
<p class="ab" data-t style="left:810px;top:512px;font:700 68px/1.1 'Inter Tight';letter-spacing:-.045em;white-space:nowrap"><a href="https://synk.im/calm/">synk.im/calm</a></p>
${p(814, 592, 435, 'f', T.p9.받침, 'font-weight:500;color:#d6d6d6')}
<p class="ab f" data-t style="left:814px;top:656px"><a href="mailto:hello@synk.im">hello@synk.im</a></p>
${로고(1034, 651, 34)}
`, '시작하기'));

내기('소개서', 'SYNK Calm 앱 소개서', `
.답 p{font:300 58px/1.44 'Inter Tight','SUIT';letter-spacing:-.05em;word-spacing:.05em;white-space:nowrap}
.답 b{font-weight:700}
.d b{font-weight:600;color:#fff}
.낮 .d b{color:#0a0a0a}
`, s);
console.log('지음', s.length + '쪽');
