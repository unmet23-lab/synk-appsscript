// 솔리오 원클릭 허브 시안 A/B/C를 한 원고에서 짓는다.
// 쓰는 법: node docs/디자인/솔리오_원클릭허브_20261206/_짓기.cjs
// 세 시안은 화면 구조와 동작을 같이 쓰고, 색과 공간 배치만 다르다.
'use strict';
const fs = require('fs');
const path = require('path');

const FONT = '../../../desktop/assets/launcher/';

const THEMES = {
  A: {
    file: '시안A_새틴블랙콕핏.html',
    title: '솔리오 원클릭 시안 A 새틴 블랙 콕핏',
    layout: 'side',
    scheme: 'dark',
    eyes: [[2.4, -1.8], [2.8, -0.6], [2.8, 0.6], [2.4, 1.8]],
    css: `
:root{
  --bg:#08090C;--bg-glow:radial-gradient(1100px 700px at 30% 42%,rgba(230,199,138,.07),rgba(230,199,138,0) 62%),radial-gradient(900px 600px at 92% 10%,rgba(255,255,255,.035),rgba(255,255,255,0) 60%);
  --panel:rgba(255,255,255,.028);--panel-hi:rgba(255,255,255,.05);--line:rgba(255,255,255,.075);--line-hi:rgba(255,255,255,.14);
  --ink:#F2EFE8;--ink2:rgba(242,239,232,.66);--ink3:rgba(242,239,232,.42);
  --accent:#E6C78A;--accent-soft:rgba(230,199,138,.12);--accent-ink:#17120A;
  --btn:#E6C78A;--btn-ink:#17120A;--btn-hover:#EDD3A0;
  --pill:rgba(255,255,255,.09);--pill-ink:#F2EFE8;
  --track:rgba(255,255,255,.06);--arc1:#B8955A;--arc2:#F1DCAE;--glow:rgba(230,199,138,.55);
  --ok:#4ADE80;--ok-soft:rgba(74,222,128,.12);--warn:#E9B872;--warn-soft:rgba(233,184,114,.13);
  --drawer:#0E0F13;--scrim:rgba(3,4,6,.55);--card-shadow:0 1px 0 rgba(255,255,255,.04) inset;
  --stage-bg:linear-gradient(180deg,rgba(255,255,255,.03),rgba(255,255,255,.012));
  --orb-rim:0 0 0 1px rgba(255,255,255,.09),0 24px 60px rgba(0,0,0,.65),0 0 80px rgba(230,199,138,.06);
  --focus:#E6C78A;--select:rgba(230,199,138,.28);
  --g:min(44vh,392px);
}
.glabel,.when{color:rgba(242,239,232,.64)}
.step{color:rgba(242,239,232,.78)}`
  },
  B: {
    file: '시안B_스튜디오화이트.html',
    title: '솔리오 원클릭 시안 B 스튜디오 화이트',
    layout: 'grid',
    scheme: 'light',
    eyes: [[2.2, -1.6], [3, -1.6], [2.2, 1.6], [3, 1.6]],
    css: `
:root{
  --bg:#F4F5F7;--bg-glow:radial-gradient(1000px 640px at 26% 40%,rgba(255,255,255,.9),rgba(255,255,255,0) 64%);
  --panel:#FFFFFF;--panel-hi:#FAFAFB;--line:rgba(15,17,22,.08);--line-hi:rgba(15,17,22,.16);
  --ink:#111318;--ink2:#4F535B;--ink3:#8A8E96;
  --accent:#C9821A;--accent-soft:rgba(201,130,26,.10);--accent-ink:#fff;
  --btn:#111318;--btn-ink:#FFFFFF;--btn-hover:#2A2D34;
  --pill:#111318;--pill-ink:#FFFFFF;
  --track:rgba(15,17,22,.06);--arc1:#E0A33C;--arc2:#B46F10;--glow:rgba(224,163,60,.55);
  --ok:#15803D;--ok-soft:#E6F6EC;--warn:#B46F10;--warn-soft:rgba(180,111,16,.10);
  --drawer:#FFFFFF;--scrim:rgba(17,19,24,.18);--card-shadow:0 1px 2px rgba(15,17,22,.04),0 8px 24px rgba(15,17,22,.05);
  --stage-bg:#FFFFFF;
  --orb-rim:0 0 0 1px rgba(0,0,0,.28),0 6px 14px -9px rgba(15,17,22,.14),0 1px 2px rgba(15,17,22,.05);
  --focus:#C9821A;--select:rgba(201,130,26,.2);
  --g:min(44vh,384px);
}`
  },
  C: {
    file: '시안C_미드나잇글래스.html',
    title: '솔리오 원클릭 시안 C 미드나잇 글래스',
    layout: 'pano',
    scheme: 'dark',
    eyes: [[-2.6, 2], [-0.9, 2.6], [0.9, 2.6], [2.6, 2]],
    css: `
:root{
  --bg:#0C1018;--bg-glow:radial-gradient(900px 520px at 50% 34%,rgba(120,160,255,.13),rgba(120,160,255,0) 66%),radial-gradient(700px 420px at 50% 100%,rgba(150,120,255,.06),rgba(150,120,255,0) 70%);
  --panel:rgba(255,255,255,.045);--panel-hi:rgba(255,255,255,.075);--line:rgba(255,255,255,.09);--line-hi:rgba(255,255,255,.18);
  --ink:#EEF2FA;--ink2:rgba(226,234,250,.68);--ink3:rgba(226,234,250,.44);
  --accent:#A9C7FF;--accent-soft:rgba(169,199,255,.12);--accent-ink:#0C1018;
  --btn:#EEF2FA;--btn-ink:#0C1018;--btn-hover:#FFFFFF;
  --pill:rgba(255,255,255,.12);--pill-ink:#FFFFFF;
  --track:rgba(169,199,255,.17);--arc1:#7FA6F5;--arc2:#D8E6FF;--glow:rgba(169,199,255,.6);
  --ok:#4ADE80;--ok-soft:rgba(74,222,128,.12);--warn:#F2C982;--warn-soft:rgba(242,201,130,.13);
  --drawer:rgba(18,23,34,.92);--scrim:rgba(4,6,10,.5);
  --card-shadow:inset 0 1px 0 rgba(255,255,255,.14),inset 0 -1px 0 rgba(255,255,255,.03),0 20px 40px rgba(0,0,0,.28);
  --stage-bg:transparent;
  --orb-rim:0 0 0 1px rgba(255,255,255,.1),0 24px 60px rgba(0,0,0,.6),0 0 90px rgba(120,160,255,.12);
  --focus:#A9C7FF;--select:rgba(169,199,255,.28);
  --g:min(49vh,420px);
}
html[data-layout=pano] .glabel,html[data-layout=pano] .pct small{color:var(--ink2)}
.glass,.mod,.panel,.drawer{backdrop-filter:blur(18px) saturate(140%);-webkit-backdrop-filter:blur(18px) saturate(140%)}
.mod,.panel{background:linear-gradient(180deg,rgba(255,255,255,.07),rgba(255,255,255,.025))}
.mod::before,.panel::before{content:"";position:absolute;inset:0;border-radius:inherit;pointer-events:none;
  background:linear-gradient(135deg,rgba(255,255,255,.16),rgba(255,255,255,0) 28%,rgba(255,255,255,0) 72%,rgba(255,255,255,.06));
  -webkit-mask:linear-gradient(#000 0 0) content-box,linear-gradient(#000 0 0);-webkit-mask-composite:xor;mask-composite:exclude;padding:1px}`
  }
};

const LAYOUT_CSS = {
  side: `
.oc{display:grid;grid-template-columns:minmax(0,1.12fr) minmax(360px,.88fr);gap:20px;height:100%}
.stage{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:clamp(14px,2.4vh,24px);padding:28px 32px}
.stage .copy{text-align:center;max-width:520px}
.mods{display:flex;flex-direction:column;gap:10px;min-height:0}
.mods-head{display:flex;align-items:baseline;justify-content:space-between;padding:4px 4px 6px}
.mod{flex:1;min-height:0;padding-left:22px}
.mod .viz{max-width:400px}`,
  grid: `
.oc{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:20px;height:100%}
.stage{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:clamp(14px,2.4vh,24px);padding:28px 32px}
.stage .copy{text-align:center;max-width:500px}
.mods{display:grid;grid-template-columns:1fr 1fr;grid-template-rows:auto 1fr 1fr;gap:14px;min-height:0}
.mods-head{grid-column:1/-1;display:flex;align-items:baseline;justify-content:space-between;padding:4px 4px 0}
.mod{flex-direction:column;align-items:stretch;gap:0;padding:22px 22px 20px}
.mod .m-top{display:flex;width:100%;align-items:center;justify-content:space-between;gap:10px}
.mod .m-body{flex:1;display:flex;flex-direction:column;width:100%;padding-top:4px}
.mod .m-metric{display:block;font-size:clamp(34px,5.2vh,48px);margin:auto 0;padding:clamp(10px,1.6vh,16px) 0;text-align:left;line-height:1.1}
.mod .viz{flex:none;margin-top:0;height:calc(74px + 3*clamp(9px,1.5vh,14px) + clamp(12px,2vh,18px));padding-top:clamp(12px,2vh,18px);border-top:1px solid var(--line);gap:clamp(9px,1.5vh,14px)}
.mod .v-row{font-size:13px}
.mod .v-more{display:flex}
.mod .v-row b{font-size:13.5px}
.mod .meter{height:8px}
.mod .meter i{border-radius:3px}
.mod .q{font-size:13px;grid-template-columns:54px minmax(0,1fr) 56px}
.mod .q b{font-size:13px}
.mod .qb{height:5px}
.mod .folds{gap:5px}
.mod .folds i,.mod .ver i{height:clamp(24px,3.2vh,28px);padding:0 9px;font-size:12.5px;border-radius:8px}
.mod .m-go{display:none}`,
  pano: `
.oc{display:grid;grid-template-rows:auto auto;align-content:center;gap:clamp(10px,1.6vh,16px);height:100%}
.stage{display:grid;grid-template-columns:minmax(0,1fr) auto minmax(0,1fr);align-items:center;gap:clamp(24px,3vw,48px);padding:clamp(4px,1vh,12px) 36px;border:0;background:transparent;box-shadow:none}
.stage::before{display:none}
.stage .copy{text-align:left;max-width:380px;justify-self:end}
.stage .copy .br{display:inline}
.stage .act{justify-self:start;align-items:flex-start;max-width:340px}
.mods{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:14px}
.mods-head{display:none}
.mod{flex-direction:column;align-items:stretch;gap:0;padding:18px 20px 18px}
.mod .m-top{display:flex;width:100%;align-items:center;justify-content:space-between;gap:10px}
.mod .m-body{flex:1;display:flex;flex-direction:column;width:100%;padding-top:2px}
.mod .m-metric{display:block;font-size:24px;margin:8px 0 14px;text-align:left}
.mod .viz{flex:none;margin-top:auto;height:96px;padding-top:14px;gap:9px;border-top:1px solid var(--line)}
.mod .m-go{display:none}
.when,.step:empty{display:none}
.stats{display:flex;flex-direction:column;gap:10px;margin-top:6px;width:100%}
.stats div{display:flex;justify-content:space-between;gap:18px;font-size:13px;color:var(--ink2);padding-top:10px;border-top:1px solid var(--line)}
.stats b{font-weight:600;color:var(--ink)}
.stats b.on{display:inline-flex;align-items:center;gap:7px}
.stats b.on::before{content:"";width:6px;height:6px;border-radius:50%;background:var(--ok)}`
};

const BASE_CSS = `
@font-face{font-family:"SUIT";src:url("${FONT}SUIT.woff2") format("woff2");font-weight:100 900;font-display:swap}
@font-face{font-family:"Inter Tight";src:url("${FONT}InterTight.woff2") format("woff2");font-weight:100 900;font-display:swap}
*{box-sizing:border-box}
html,body{margin:0;height:100%}
body{font:400 14px/1.5 "SUIT",system-ui,sans-serif;color:var(--ink);background:var(--bg);word-break:keep-all;overflow-wrap:break-word;-webkit-font-smoothing:antialiased;overflow:hidden}
body::before{content:"";position:fixed;inset:0;background:var(--bg-glow);pointer-events:none}
button{appearance:none;border:0;background:none;margin:0;padding:0;font:inherit;color:inherit;cursor:pointer}
:focus-visible{outline:2px solid var(--focus);outline-offset:2px;border-radius:10px}
::selection{background:var(--select)}
.num{font-family:"Inter Tight","SUIT",sans-serif;font-variant-numeric:tabular-nums;letter-spacing:-.01em}
svg.i{width:18px;height:18px;fill:none;stroke:currentColor;stroke-width:1.7;stroke-linecap:round;stroke-linejoin:round;flex:none}
.app{position:relative;z-index:1;height:100vh;display:flex;flex-direction:column}

/* 머리 */
.head{flex:none;height:60px;display:flex;align-items:center;gap:18px;padding:0 8px 0 22px;border-bottom:1px solid var(--line)}
.brand{display:flex;align-items:center;gap:10px;font:650 14px/1 "Inter Tight",sans-serif;letter-spacing:.14em}
/* 새틴 흑요석 구: 위쪽 얇은 림, 무광 깊이, 눈 둘레의 은은한 오목함. 뿌연 반사 얼룩은 쓰지 않는다 */
.orb{position:relative;border-radius:50%;flex:none;
  background:
    radial-gradient(ellipse 58% 30% at 50% 4%,rgba(255,255,255,.11) 0,rgba(255,255,255,.035) 55%,rgba(255,255,255,0) 100%),
    radial-gradient(ellipse 70% 40% at 50% 104%,rgba(255,255,255,.05) 0,rgba(255,255,255,0) 70%),
    radial-gradient(circle at 50% 30%,#2A2B30 0,#18191C 36%,#0C0C0E 68%,#050506 100%);}
.orb::before{content:"";position:absolute;inset:0;border-radius:50%;pointer-events:none;
  box-shadow:inset 0 1.5px 1px -.5px rgba(255,255,255,.34),inset 0 0 0 1px rgba(255,255,255,.035),inset 0 -16px 28px -8px rgba(0,0,0,.7)}
.orb.sm{width:26px;height:26px;box-shadow:0 0 0 1px rgba(255,255,255,.12)}
.orb.sm::before{box-shadow:inset 0 1px 0 rgba(255,255,255,.28)}
.orb .eyes{position:absolute;inset:0;transition:transform .5s cubic-bezier(.22,1,.36,1)}
.orb .eyes::before{content:"";position:absolute;left:22%;right:22%;top:34%;height:31%;border-radius:50%;background:radial-gradient(closest-side,rgba(0,0,0,.46),rgba(0,0,0,.18) 60%,rgba(0,0,0,0))}
.orb .eyes i{position:absolute;top:43%;width:13%;height:13%;border-radius:50%;
  background:radial-gradient(circle at 50% 38%,#FFFCF6 0,#EEE9DF 64%,rgba(236,230,218,.9) 86%,rgba(236,230,218,0) 100%);
  box-shadow:0 1px 1.5px rgba(0,0,0,.35)}
.orb .eyes i:first-child{left:31%}.orb .eyes i:last-child{right:31%}
.seg{position:relative;display:inline-flex;padding:3px;border-radius:999px;background:var(--panel);border:1px solid var(--line)}
.seg button{position:relative;z-index:1;height:32px;padding:0 18px;border-radius:999px;font-weight:600;font-size:14px;color:var(--ink2);transition:color .2s}
.seg button[aria-selected=true]{color:var(--pill-ink)}
.seg .pill{position:absolute;top:3px;bottom:3px;left:3px;right:auto;border-radius:999px;background:var(--pill)}
.seg.sm button{height:28px;padding:0 14px;font-size:13px}
.head .sp{flex:1}
.hbtn{display:inline-flex;align-items:center;gap:7px;height:36px;padding:0 12px;border-radius:10px;font-weight:500;color:var(--ink2);position:relative;transition:background .15s,color .15s}
.hbtn:hover{background:var(--panel-hi);color:var(--ink)}
.hbtn.set{color:var(--ink);border:1px solid var(--line-hi);padding:0 14px 0 12px}
.badge{min-width:18px;height:18px;padding:0 5px;border-radius:9px;background:var(--accent);color:var(--accent-ink);font:600 11px/18px "Inter Tight",sans-serif;text-align:center}
.wins{display:flex;margin-left:8px;padding-left:10px;border-left:1px solid var(--line)}
.wins button{width:40px;height:36px;display:grid;place-items:center;color:var(--ink3);border-radius:8px}
.wins button:hover{background:var(--panel-hi);color:var(--ink)}
.wins svg{width:14px;height:14px}

/* 본문 */
main{flex:1;min-height:0;position:relative;padding:20px 24px 22px}
.screen{position:absolute;inset:20px 24px 22px;transition:opacity .22s ease,transform .26s cubic-bezier(.22,1,.36,1)}
.screen[aria-hidden=true]{opacity:0;transform:translateY(6px);pointer-events:none;visibility:hidden}
.panel,.mod{position:relative;background:var(--panel);border:1px solid var(--line);border-radius:20px;box-shadow:var(--card-shadow)}
.stage{background:var(--stage-bg)}
.eyebrow{font-size:12px;font-weight:600;letter-spacing:.02em;color:var(--ink3)}
.copy h1{margin:6px 0 8px;font-size:clamp(24px,3.4vh,30px);line-height:1.3;font-weight:700;letter-spacing:-.01em}
.copy .br{display:none}
.copy p{margin:0;color:var(--ink2);font-size:15px;line-height:1.6}

/* 게이지 */
.gauge{position:relative;width:var(--g);height:var(--g);flex:none}
.gauge svg{position:absolute;inset:0;width:100%;height:100%;overflow:visible}
.gauge .trk{fill:none;stroke:var(--track);stroke-width:9}
.gauge .arc{fill:none;stroke:url(#arcGrad);stroke-width:9;stroke-linecap:round}
.gauge .tip circle{fill:#FFFFFF;opacity:.92}
.gauge .tip{opacity:0;transition:opacity .3s}
.gauge.live .tip{opacity:1}
.gauge .core{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:calc(var(--g)*.05)}
.orb.big{width:calc(var(--g)*.36);height:calc(var(--g)*.36);box-shadow:var(--orb-rim)}
.pct{font-size:calc(var(--g)*.115);font-weight:500;line-height:1;letter-spacing:-.03em}
.pct small{font-size:.48em;margin-left:2px;color:var(--ink3);font-weight:500}
.glabel{font-size:13px;color:var(--ink3);margin-top:-4px}
.gauge.done .glowring{animation:land 1.3s cubic-bezier(.22,1,.36,1) 1}
.glowring{position:absolute;inset:0;border-radius:50%;pointer-events:none;opacity:0;box-shadow:0 0 0 0 var(--glow)}
@keyframes land{0%{opacity:0;box-shadow:0 0 0 0 var(--glow)}25%{opacity:.7}100%{opacity:0;box-shadow:0 0 0 14px rgba(0,0,0,0)}}

.act{display:flex;flex-direction:column;align-items:center;gap:12px}
.go{display:inline-flex;align-items:center;justify-content:center;gap:12px;height:54px;padding:0 30px;border-radius:16px;background:var(--btn);color:var(--btn-ink);font-size:16px;font-weight:700;letter-spacing:-.005em;min-width:280px;transition:background .15s,transform .15s,opacity .2s}
.go:hover{background:var(--btn-hover)}
.go:active{transform:scale(.985)}
.go[disabled]{cursor:default;opacity:.85}
.go.running,.go.running:hover{position:relative;overflow:hidden;cursor:default;opacity:1;transform:none;background:var(--panel);color:var(--ink2);border:1px solid var(--line-hi);border-radius:999px;font-weight:600;box-shadow:none}
.go.running::before{content:"";position:absolute;inset:0;width:var(--p,0%);background:var(--accent-soft);border-right:1px solid var(--line-hi)}
.go.running #goTxt{position:relative}
#goTxt{display:inline-flex;align-items:center;gap:12px}
.go .sep{width:1px;height:18px;background:currentColor;opacity:.3}
.go .re{font-weight:600;opacity:.8}
.step{min-height:22px;font-size:14px;color:var(--ink2);text-align:center}
.when{font-size:12.5px;color:var(--ink3)}

/* 모듈 */
.mods-head h2{margin:0;font-size:15px;font-weight:700}
.mods-head span{font-size:12.5px;color:var(--ink3)}
.mod{display:flex;align-items:center;gap:16px;padding:16px 18px;text-align:left;width:100%;transition:border-color .2s,background .2s,transform .2s cubic-bezier(.22,1,.36,1)}
.mod:hover{border-color:var(--line-hi);background:var(--panel-hi)}
.mod.on{border-color:var(--accent)}
.m-body{flex:1;min-width:0}
.m-title{display:block;font-size:15.5px;font-weight:700;line-height:1.35}
.m-stat{display:block;font-size:13.5px;color:var(--ink2);margin-top:3px;line-height:1.45;transition:color .2s}
.m-metric{font-size:20px;font-weight:600;color:var(--ink);text-align:right;white-space:nowrap}
.chip{display:inline-flex;align-items:center;gap:6px;height:24px;padding:0 10px;border-radius:999px;font-size:12px;font-weight:600;background:var(--panel-hi);color:var(--ink2);border:1px solid var(--line);white-space:nowrap}
.chip .d{width:6px;height:6px;border-radius:50%;background:currentColor}
.mod[data-s=run] .chip{color:var(--accent);border-color:var(--accent);background:var(--accent-soft)}
.mod[data-s=run] .chip .d{animation:blink 1s ease-in-out infinite}
.mod[data-s=done] .chip{color:var(--ok);background:var(--ok-soft);border-color:transparent}
.mod[data-s=wait] .chip{color:var(--warn)}
@keyframes blink{50%{opacity:.25}}
.m-go{color:var(--ink3)}
/* 카드마다 그 기능만의 시각 단서 */
.viz{display:flex;flex-direction:column;gap:8px;margin-top:12px;width:100%}
.v-row{display:flex;align-items:baseline;justify-content:space-between;gap:12px;font-size:12.5px;line-height:1.3}
.v-row em{font-style:normal;color:var(--ink3);white-space:nowrap}
.v-more{display:none}
.v-row b{font-weight:600;color:var(--ink);white-space:nowrap;font-size:13px}
.meter{display:flex;gap:2px;height:4px}
.meter i{display:block;height:100%;border-radius:2px;transition:opacity .5s,background .5s}
.meter .m-now{background:var(--ink3);opacity:.5}
.meter .m-gain{background:var(--accent);opacity:.32}
.mod[data-s=run] .meter .m-gain{animation:blink 1s ease-in-out infinite}
.mod[data-s=done] .meter .m-gain{opacity:1;animation:none}
.folds{display:flex;flex-wrap:wrap;gap:6px}
.folds i,.ver i{font-style:normal;display:inline-flex;align-items:center;gap:6px;height:22px;padding:0 9px;border-radius:7px;border:1px solid var(--line-hi);font-size:12px;font-weight:500;color:var(--ink2);white-space:nowrap}
.folds i.chg::before{content:"";width:5px;height:5px;border-radius:50%;background:var(--warn);transition:background .4s}
.mod[data-s=done] .folds i.chg::before{background:var(--ok)}
.q{display:grid;grid-template-columns:50px minmax(0,1fr) 52px;align-items:center;gap:10px;font-size:12.5px;line-height:1.3}
.q em{font-style:normal;color:var(--ink2)}
.q b{text-align:right;font-weight:600;color:var(--ink);font-size:12.5px;white-space:nowrap}
.qb{height:3px;border-radius:2px;background:var(--line-hi);overflow:hidden}
.qb i{display:block;height:100%;border-radius:2px;background:var(--accent);transition:width .8s cubic-bezier(.22,1,.36,1)}
.q.warn b{color:var(--warn)}
.mod:not([data-s=done]) .q.warn em{color:var(--warn);font-weight:700}
.mod:not([data-s=done]) .q.warn b{justify-self:end;padding:2px 7px;border-radius:6px;background:var(--warn-soft);font-weight:700}
.mod:not([data-s=done]) .q.warn .qb{background:var(--warn-soft)}
.mod[data-mod=ai]:not([data-s=done]) .m-metric{color:var(--warn)}
.mod[data-s=done] .q.warn b{color:var(--ink)}
.ver{display:flex;align-items:center;gap:8px}
.ver .arw{color:var(--ink3);font-size:12px}
.ver i.new{border-color:var(--accent);color:var(--accent)}
.mod[data-s=done] .ver i.old{opacity:.5}
.v-row b.on{display:inline-flex;align-items:center;gap:6px}
.v-row b.on::before{content:"";width:6px;height:6px;border-radius:50%;background:var(--ok)}
.m-side{display:flex;flex-direction:column;align-items:flex-end;gap:8px}

/* 서랍 */
.scrim{position:fixed;inset:60px 0 0 0;background:var(--scrim);opacity:0;pointer-events:none;transition:opacity .24s;z-index:20}
.scrim.on{opacity:1;pointer-events:auto}
.drawer{position:fixed;top:60px;right:0;bottom:0;width:min(452px,92vw);background:var(--drawer);border-left:1px solid var(--line);z-index:21;transform:translateX(102%);visibility:hidden;transition:transform .32s cubic-bezier(.22,1,.36,1),box-shadow .32s,visibility 0s linear .32s;display:flex;flex-direction:column;box-shadow:none}
.drawer.on{transform:none;visibility:visible;box-shadow:-30px 0 60px rgba(0,0,0,.18);transition:transform .32s cubic-bezier(.22,1,.36,1),box-shadow .32s,visibility 0s}
.d-head{display:flex;align-items:center;gap:12px;padding:20px 22px 14px}
.d-head h3{margin:0;font-size:18px;font-weight:700;flex:1}
.d-x{width:34px;height:34px;border-radius:10px;display:grid;place-items:center;color:var(--ink2)}
.d-x:hover{background:var(--panel-hi);color:var(--ink)}
.d-body{flex:1;overflow:auto;padding:0 22px 24px}
.d-sec[hidden]{display:none}
.d-lead{margin:0 0 18px;color:var(--ink2);font-size:14px}
.blk{padding:16px 0;border-top:1px solid var(--line)}
.blk h4{margin:0 0 12px;font-size:13px;font-weight:700;color:var(--ink2)}
.row{display:flex;align-items:center;gap:12px;padding:9px 0}
.row .t{flex:1;min-width:0}
.row .t b{display:block;font-weight:600;font-size:14px}
.row .t span{display:block;font-size:12.5px;color:var(--ink3)}
.bar{height:6px;border-radius:3px;background:var(--track);overflow:hidden;margin-top:8px}
.bar i{display:block;height:100%;border-radius:3px;background:var(--accent);transition:width .8s cubic-bezier(.22,1,.36,1)}
.sw{width:40px;height:24px;border-radius:12px;background:var(--track);border:1px solid var(--line-hi);position:relative;flex:none;transition:background .2s}
.sw::after{content:"";position:absolute;top:2px;left:2px;width:18px;height:18px;border-radius:50%;background:var(--ink3);transition:transform .24s cubic-bezier(.22,1,.36,1),background .2s}
.sw[aria-checked=true]{background:var(--accent)}
.sw[aria-checked=true]::after{transform:translateX(16px);background:var(--accent-ink)}
.ghost{display:inline-flex;align-items:center;gap:6px;height:34px;padding:0 14px;border-radius:10px;border:1px solid var(--line-hi);font-weight:600;font-size:13px;color:var(--ink)}
.ghost:hover{background:var(--panel-hi)}
.solid{display:inline-flex;align-items:center;justify-content:center;gap:6px;height:40px;padding:0 18px;border-radius:12px;background:var(--btn);color:var(--btn-ink);font-weight:700;font-size:14px}
.solid:hover{background:var(--btn-hover)}
.btns{display:flex;gap:8px;flex-wrap:wrap;margin-top:12px}
.tag{font-size:12px;font-weight:600;padding:3px 9px;border-radius:999px;background:var(--panel-hi);color:var(--ink2);border:1px solid var(--line);white-space:nowrap}
.tag.ok{color:var(--ok);background:var(--ok-soft);border-color:transparent}
.tag.warn{color:var(--warn)}
.hint{font-size:12.5px;color:var(--ink3);margin-top:10px}

/* 사무실 */
.office{display:flex;flex-direction:column;height:100%;gap:16px}
.o-top{display:flex;align-items:center;gap:16px}
.o-top h1{margin:0;font-size:22px;font-weight:700}
.o-top p{margin:0;color:var(--ink3);font-size:13.5px;flex:1}
.o-pane{flex:1;min-height:0;display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.15fr);gap:18px}
.o-pane[hidden]{display:none}
.drop{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:14px;text-align:center;padding:28px;border:1.5px dashed var(--line-hi);border-radius:20px;background:var(--panel);transition:border-color .2s,background .2s;width:100%;height:100%}
.drop:hover{border-color:var(--accent);background:var(--panel-hi)}
.drop .up{width:56px;height:56px;border-radius:16px;display:grid;place-items:center;background:var(--accent-soft);color:var(--accent)}
.drop .up svg.i{width:24px;height:24px}
.drop b{font-size:18px}
.drop span{color:var(--ink2);font-size:14px}
.drop.busy{border-style:solid;cursor:default}
.drop .file{display:none;width:min(320px,90%)}
.drop.has .file{display:block}
.res{padding:24px;display:flex;flex-direction:column;gap:18px;overflow:auto}
.res .empty{margin:auto;text-align:center;color:var(--ink3);max-width:300px}
.score{display:flex;align-items:flex-end;gap:16px}
.score .big{font-size:64px;font-weight:500;line-height:.9;letter-spacing:-.04em}
.score .big small{font-size:22px;color:var(--ink3);margin-left:4px}
.score .side{padding-bottom:6px}
.score .side b{display:block;font-size:15px}
.score .side span{font-size:13px;color:var(--ink3)}
.list{display:flex;flex-direction:column;gap:8px;margin:0;padding:0;list-style:none}
.list li{display:flex;gap:12px;align-items:flex-start;padding:12px 14px;border-radius:14px;background:var(--panel-hi);border:1px solid var(--line);font-size:14px;line-height:1.5}
.list li .n{flex:none;width:22px;height:22px;border-radius:7px;display:grid;place-items:center;background:var(--accent-soft);color:var(--accent);font-size:12px;font-weight:700}
.list li .t{flex:1}
.preview li{background:transparent}
.list li .t span{display:block;color:var(--ink3);font-size:12.5px}
.sub-h{font-size:13px;font-weight:700;color:var(--ink2);margin:0}
.fade-in{animation:fin .4s cubic-bezier(.22,1,.36,1) both}
@keyframes fin{from{opacity:0;transform:translateY(6px)}to{opacity:1;transform:none}}
.task{display:flex;flex-direction:column;padding:26px;gap:14px}
.task .who{display:flex;align-items:center;gap:10px;font-size:13px;color:var(--ink2)}
.task .who .av{width:30px;height:30px;border-radius:10px;display:grid;place-items:center;background:var(--accent-soft);color:var(--accent);font-weight:700;font-size:12px}
.task h2{margin:0;font-size:22px;line-height:1.35}
.task p{margin:0;color:var(--ink2);font-size:15px;line-height:1.6}
.task .cnt{margin-left:auto}
.task .acts{display:flex;gap:10px;margin-top:auto}
.task .acts .solid{flex:1;height:48px;font-size:15px}
.task .acts .ghost{height:48px;padding:0 22px;font-size:15px}
.task-card{display:flex;flex-direction:column;gap:14px;flex:1}
.crew{display:grid;grid-template-columns:1fr 1fr;gap:10px}
.crew > div{padding:12px 14px;border-radius:14px;background:var(--panel-hi);border:1px solid var(--line)}
.crew b{display:block;font-size:13px}
.crew span{display:block;font-size:12px;color:var(--ink3);margin-top:2px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.right-col{display:flex;flex-direction:column;gap:14px;min-height:0}
.right-col .panel{padding:20px 22px}
.right-col .grow{flex:1;min-height:0;overflow:auto}

.toast{position:fixed;left:50%;bottom:26px;transform:translate(-50%,20px);opacity:0;padding:12px 18px;border-radius:12px;background:var(--btn);color:var(--btn-ink);font-weight:600;font-size:13.5px;transition:opacity .2s,transform .26s cubic-bezier(.22,1,.36,1);z-index:40;pointer-events:none}
.toast.on{opacity:1;transform:translate(-50%,0)}
@media (prefers-reduced-motion:reduce){*{transition-duration:.01ms!important;animation-duration:.01ms!important}}
@media (max-height:820px){.mod{padding-top:12px;padding-bottom:12px}.copy p{font-size:14px}}
`;

const IC = {
  gear: '<path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z"/><circle cx="12" cy="12" r="3"/>',
  bell: '<path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/>',
  people: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/>',
  chev: '<path d="m9 18 6-6-6-6"/>',
  x: '<path d="M18 6 6 18M6 6l12 12"/>',
  up: '<path d="M12 15V3M7 8l5-5 5 5M5 21h14"/>',
  min: '<path d="M5 12h14"/>',
  max: '<rect x="5" y="5" width="14" height="14" rx="1.5"/>'
};
const ic = (k) => `<svg class="i" viewBox="0 0 24 24" aria-hidden="true">${IC[k]}</svg>`;

const MODS = [
  { id: 'pc', title: '내 PC 점검과 정리', idle: '정리할 파일 12.0GB 발견', run: '임시 파일과 보안 상태를 확인하는 중', done: '불필요한 파일 정리와 보안 확인 끝', mIdle: '12.0GB', mDone: '+12.0GB' },
  { id: 'backup', title: '업무 파일 자동 백업', idle: '바뀐 파일 14개 대기 중', run: '바뀐 파일 14개를 안전하게 올리는 중', done: '업무 폴더 4곳 최신 상태로 보관', mIdle: '14개', mDone: '14개 완료' },
  { id: 'ai', title: 'AI 구독과 남은 한도', idle: 'Gemini 로그인이 풀렸어요', run: '연결된 AI 계정의 남은 한도를 읽는 중', done: 'Claude 72%, GPT 84%, Gemini 확인 끝', mIdle: '1곳 확인', mDone: '3곳 정상' },
  { id: 'update', title: '앱과 설정 최신 유지', idle: '새 버전 0.5.34 준비됨', run: '최신 버전과 설정 상태를 맞추는 중', done: '앱과 백업 설정 모두 최신 상태', mIdle: '1건', mDone: '최신' }
];

/* 카드마다 그 기능만 보여 주는 작은 그림. data-idle과 data-done 글은 상태에 따라 바뀐다 */
const sw = (idle, done) => `data-idle="${idle}" data-done="${done}">${idle}`;
const VIZ = {
  pc: `<span class="v-row"><em>C 드라이브 여유</em><b class="num" ${sw('88GB → 100GB 확보', '100GB 확보함')}</b></span>
    <span class="meter" aria-hidden="true"><i class="m-now" style="width:88%"></i><i class="m-gain" style="width:12%"></i></span>
    <span class="v-row"><em>켤 때 열리는 프로그램</em><b class="num">3개</b></span>
    <span class="v-row v-more"><em>바이러스 검사</em><b class="on">실시간 보호 켜짐</b></span>`,
  backup: `<span class="folds"><i>바탕화면</i><i>문서</i><i class="chg">사업 자료</i><i>사진</i></span>
    <span class="v-row"><em>복구 코드</em><b class="on">안전하게 보관됨</b></span>
    <span class="v-row v-more"><em>마지막 백업</em><b class="num" data-idle="어제 오후 6시" data-done="방금">어제 오후 6시</b></span>`,
  ai: `<span class="q"><em>Claude</em><span class="qb"><i style="width:72%"></i></span><b class="num">72%</b></span>
    <span class="q"><em>GPT</em><span class="qb"><i style="width:84%"></i></span><b class="num">84%</b></span>
    <span class="q warn"><em>Gemini</em><span class="qb"><i style="width:0%" data-wd="90%"></i></span><b class="num" ${sw('재로그인', '90%')}</b></span>
    <span class="v-row v-more"><em>Claude 다시 채워지는 때</em><b>오늘 밤 11시</b></span>`,
  update: `<span class="ver"><i class="old num">0.5.33</i><span class="arw num">→</span><i class="new num" ${sw('0.5.34', '0.5.34 설치됨')}</i></span>
    <span class="v-row"><em>자동 업데이트</em><b class="on">켜짐</b></span>
    <span class="v-row v-more"><em>새 버전에서 좋아지는 점</em><b>백업이 더 빨라져요</b></span>`
};

function modHTML(m, i, layout) {
  const viz = `<span class="viz">${VIZ[m.id]}</span>`;
  const metric = `<span class="m-metric num" data-metric>${m.mIdle}</span>`;
  const chip = `<span class="chip"><span class="d"></span><span data-chip>확인 필요</span></span>`;
  const stat = `<span class="m-stat" data-stat>${m.idle}</span>`;
  const title = `<span class="m-title">${m.title}</span>`;
  if (layout === 'side') {
    return `<button class="mod" data-mod="${m.id}" data-i="${i}" data-s="wait">
  <span class="m-body">${title}${stat}${viz}</span>
  <span class="m-side">${metric}${chip}</span>
  <span class="m-go">${ic('chev')}</span>
</button>`;
  }
  return `<button class="mod" data-mod="${m.id}" data-i="${i}" data-s="wait">
  <span class="m-top">${title}${chip}</span>
  <span class="m-body">${stat}${metric}${viz}</span>
</button>`;
}

function gaugeHTML() {
  return `<div class="gauge" id="gauge">
  <svg viewBox="0 0 400 400" aria-hidden="true">
    <defs>
      <linearGradient id="arcGrad" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="var(--arc2)"/><stop offset="1" stop-color="var(--arc1)"/></linearGradient>
    </defs>
    <circle class="trk" cx="200" cy="200" r="176"/>
    <circle class="arc" id="arc" cx="200" cy="200" r="176" transform="rotate(-90 200 200)" stroke-dasharray="1105.84" stroke-dashoffset="1105.84"/>
    <g class="tip" id="tip"><circle r="2.2"/></g>
  </svg>
  <span class="glowring"></span>
  <div class="core">
    <span class="orb big" role="img" aria-label="솔리오"><span class="eyes" id="eyes"><i></i><i></i></span></span>
    <span class="pct num" id="pct" aria-live="polite">0<small>%</small></span>
    <span class="glabel" id="glabel">점검 전</span>
  </div>
</div>`;
}

function stageHTML(layout) {
  const copy = `<div class="copy">
    <div class="eyebrow">원클릭 점검</div>
    <h1 id="headline">12GB 비우고 <br class="br">파일 백업까지 한 번에</h1>
    <p id="sub">버튼 한 번이면 내 PC 정리, 업무 파일 백업, AI 구독 확인과 업데이트가 함께 끝납니다.</p>
  </div>`;
  const act = `<div class="act">
    <button class="go" id="go"><span id="goTxt">한 번에 점검하고 업데이트</span></button>
    <div class="step" id="step">${layout === 'pano' ? '' : '평소 3초 남짓이면 끝나요'}</div>
    <div class="when" id="when">마지막 점검 3일 전</div>
    ${layout === 'pano' ? '<div class="stats" aria-label="보호 상태"><div>자동 백업<b class="on">켜짐</b></div><div>마지막 전체 점검<b id="st2">3일 전</b></div><div>소요 시간<b class="num">약 3초</b></div></div>' : ''}
  </div>`;
  if (layout === 'pano') return `<section class="panel stage" id="stage">${copy}${gaugeHTML()}${act}</section>`;
  return `<section class="panel stage" id="stage">${gaugeHTML()}${copy}${act}</section>`;
}

function drawerHTML() {
  return `<div class="scrim" id="scrim"></div>
<aside class="drawer" id="drawer" aria-hidden="true" aria-labelledby="dTitle">
  <div class="d-head"><h3 id="dTitle">설정</h3><button class="d-x" id="dClose" aria-label="닫기">${ic('x')}</button></div>
  <div class="d-body">

  <section class="d-sec" data-sec="settings">
    <p class="d-lead">솔리오가 어떻게 알려 주고 어디까지 대신할지 정합니다.</p>
    <div class="blk"><h4>보고 방식</h4>
      <div class="seg sm" data-seg="report" role="tablist"><span class="pill"></span><button role="tab" aria-selected="true" data-v="자세하게">자세하게</button><button role="tab" aria-selected="false" data-v="간략하게">간략하게</button><button role="tab" aria-selected="false" data-v="한 줄로">한 줄로</button></div>
      <div class="hint" id="reportHint">점검이 끝나면 무엇을 왜 했는지 자세히 알려 드려요.</div>
    </div>
    <div class="blk"><h4>실행 권한</h4>
      <div class="seg sm" data-seg="perm" role="tablist"><span class="pill"></span><button role="tab" aria-selected="false" data-v="보고만">보고만</button><button role="tab" aria-selected="true" data-v="실행 전 확인">실행 전 확인</button><button role="tab" aria-selected="false" data-v="자동 실행">자동 실행</button></div>
      <div class="hint" id="permHint">파일을 지우거나 옮기기 전에는 꼭 한 번 물어봐요.</div>
    </div>
    <div class="blk"><h4>백업 폴더와 복구 열쇠</h4>
      <div class="row"><div class="t"><b>지키는 폴더 4곳</b><span>바탕화면, 문서, 사업 자료, 사진 작업</span></div><button class="ghost" data-open="backup">폴더 보기</button></div>
      <div class="row"><div class="t"><b>복구 열쇠</b><span>PC를 잃어도 파일을 되찾는 비밀 코드</span></div><span class="tag ok">안전하게 보관됨</span></div>
    </div>
    <div class="blk"><h4>알림과 계정</h4>
      <div class="row"><div class="t"><b>점검이 끝나면 알려 주기</b></div><button class="sw" role="switch" aria-checked="true" aria-label="점검이 끝나면 알려 주기"></button></div>
      <div class="row"><div class="t"><b>매주 월요일 아침 자동 점검</b></div><button class="sw" role="switch" aria-checked="false" aria-label="매주 월요일 아침 자동 점검"></button></div>
      <div class="row"><div class="t"><b>SYNK 계정</b><span>로그인되어 있어요</span></div><button class="ghost" data-toast="계정 화면을 열었어요">계정 관리</button></div>
    </div>
  </section>

  <section class="d-sec" data-sec="pc" hidden>
    <p class="d-lead">PC가 느려지는 원인과 보안 상태를 한눈에 봅니다.</p>
    <div class="blk"><h4>남은 저장 공간</h4>
      <div class="row"><div class="t"><b>C 드라이브</b><span id="cFree">512GB 중 88GB 남음</span><div class="bar"><i id="cBar" style="width:83%"></i></div></div></div>
      <div class="row"><div class="t"><b>D 드라이브</b><span>2TB 중 820GB 남음</span><div class="bar"><i style="width:59%"></i></div></div></div>
    </div>
    <div class="blk"><h4>켤 때 같이 열리는 프로그램</h4>
      <div class="row"><div class="t"><b>카카오톡</b><span>자주 쓰는 프로그램</span></div><button class="sw" role="switch" aria-checked="true" aria-label="카카오톡"></button></div>
      <div class="row"><div class="t"><b>게임 실행기</b><span>켤 때 9초 늦어져요</span></div><button class="sw" role="switch" aria-checked="true" aria-label="게임 실행기"></button></div>
      <div class="row"><div class="t"><b>프린터 도우미</b><span>쓸 때만 열어도 충분해요</span></div><button class="sw" role="switch" aria-checked="true" aria-label="프린터 도우미"></button></div>
    </div>
    <div class="blk"><h4>보안</h4>
      <div class="row"><div class="t"><b>바이러스 검사</b><span>실시간 보호가 켜져 있어요</span></div><span class="tag ok">안전</span></div>
      <div class="row"><div class="t"><b>Windows 보안 업데이트</b><span id="secTxt">설치할 업데이트 1건</span></div><span class="tag warn" id="secTag">확인 필요</span></div>
      <div class="btns"><button class="solid" data-run>지금 정리하기</button></div>
    </div>
  </section>

  <section class="d-sec" data-sec="backup" hidden>
    <p class="d-lead">바뀐 업무 파일을 알아서 챙기고, 지운 파일도 다시 꺼내 드려요.</p>
    <div class="blk"><h4>지키는 폴더</h4>
      <div id="folders">
        <div class="row"><div class="t"><b>바탕화면</b><span class="num">3.2GB</span></div><span class="tag ok" data-bk>오늘 오전 9시</span></div>
        <div class="row"><div class="t"><b>문서</b><span class="num">18.4GB</span></div><span class="tag ok" data-bk>오늘 오전 9시</span></div>
        <div class="row"><div class="t"><b>사업 자료</b><span class="num">6.7GB</span></div><span class="tag warn" data-bk>바뀐 파일 14개</span></div>
        <div class="row"><div class="t"><b>사진 작업</b><span class="num">41.0GB</span></div><span class="tag ok" data-bk>어제 오후 6시</span></div>
      </div>
      <div class="btns"><button class="ghost" id="addFolder">폴더 추가</button><button class="ghost" data-toast="지난 30일 안의 파일을 고르는 창을 열었어요">파일 되살리기</button><button class="ghost" data-toast="오래된 백업 2.4GB를 비웠어요">공간 비우기</button></div>
    </div>
    <div class="blk"><h4>파일을 되찾는 방법</h4>
      <div class="row"><div class="t"><b>복구 코드 보관</b><span>종이에 적어 두셨어요</span></div><span class="tag ok">보관됨</span></div>
      <div class="row"><div class="t"><b>USB에 한 벌 더</b><span>USB를 꽂으면 한 벌 더 담아 둬요</span></div><span class="tag">연결 안 됨</span></div>
    </div>
  </section>

  <section class="d-sec" data-sec="ai" hidden>
    <p class="d-lead">쓰고 있는 AI 서비스의 남은 사용량과 로그인 상태입니다.</p>
    <div class="blk"><h4>서비스별 남은 한도</h4>
      <div class="row"><div class="t"><b>Claude</b><span><span class="num">72%</span> 남음, 오늘 밤 11시에 다시 채워져요</span><div class="bar"><i style="width:72%"></i></div></div><span class="tag ok">로그인됨</span></div>
      <div class="row"><div class="t"><b>GPT</b><span><span class="num">84%</span> 남음, 금요일에 다시 채워져요</span><div class="bar"><i style="width:84%"></i></div></div><span class="tag ok">로그인됨</span></div>
      <div class="row"><div class="t"><b>Gemini</b><span><span class="num">90%</span> 남음</span><div class="bar"><i style="width:90%"></i></div></div><span class="tag warn" id="gemTag">다시 로그인 필요</span></div>
    </div>
    <div class="blk"><h4>도움말</h4>
      <div class="hint" style="margin-top:0">한도가 거의 다 찬 서비스는 솔리오가 남은 서비스로 일을 넘겨 드려요.</div>
      <div class="btns"><button class="ghost" id="gemLogin">Gemini 다시 로그인</button></div>
    </div>
  </section>

  <section class="d-sec" data-sec="update" hidden>
    <p class="d-lead">솔리오와 설정을 늘 최신으로 맞춰 둡니다.</p>
    <div class="blk"><h4>버전</h4>
      <div class="row"><div class="t"><b>지금 쓰는 솔리오</b><span id="verTxt">지금 0.5.33, 새 버전 0.5.34가 준비됐어요. 백업이 더 빨라져요.</span></div><span class="tag warn" id="verTag">새 버전 1건</span></div>
      <div class="row"><div class="t"><b>자동으로 업데이트</b><span>쓰지 않는 밤 시간에 설치해요</span></div><button class="sw" role="switch" aria-checked="true" aria-label="자동으로 업데이트"></button></div>
    </div>
    <div class="blk"><h4>설정 옮기기</h4>
      <div class="row"><div class="t"><b>설정 내보내기</b><span>새 PC에서도 같은 설정으로 바로 시작해요</span></div><button class="ghost" data-toast="설정 파일을 문서 폴더에 저장했어요">내보내기</button></div>
      <div class="row"><div class="t"><b>설정 가져오기</b><span>예전 PC의 설정 파일을 불러와요</span></div><button class="ghost" data-toast="불러올 설정 파일을 고르는 창을 열었어요">가져오기</button></div>
    </div>
  </section>

  <section class="d-sec" data-sec="notify" hidden>
    <p class="d-lead">아직 읽지 않은 알림 3건입니다.</p>
    <div class="blk" id="notiList">
      <div class="row"><div class="t"><b>바뀐 업무 파일 14개가 백업을 기다려요</b><span>오늘 오전 10시 12분</span></div></div>
      <div class="row"><div class="t"><b>마케팅 담당 AI가 결정을 기다려요</b><span>오늘 오전 9시 40분</span></div><button class="ghost" data-go-office="tasks">보기</button></div>
      <div class="row"><div class="t"><b>Gemini 로그인이 풀렸어요</b><span>어제 오후 8시</span></div><button class="ghost" data-open="ai">확인</button></div>
      <div class="btns"><button class="ghost" id="readAll">모두 읽음</button></div>
    </div>
  </section>

  <section class="d-sec" data-sec="community" hidden>
    <p class="d-lead">다른 사장님들이 솔리오를 어떻게 쓰는지 둘러보세요.</p>
    <div class="blk">
      <div class="row"><div class="t"><b>월요일 아침 자동 점검, 이렇게 맞췄어요</b><span>좋아요 128</span></div></div>
      <div class="row"><div class="t"><b>사진 작업 폴더를 USB에 따로 담는 법</b><span>좋아요 96</span></div></div>
      <div class="row"><div class="t"><b>AI 한도가 모자랄 때 일을 나눠 맡기는 요령</b><span>좋아요 74</span></div></div>
      <div class="btns"><button class="solid" data-toast="커뮤니티를 새 창으로 열었어요">커뮤니티 전체 보기</button></div>
    </div>
  </section>
  </div>
</aside>`;
}

function officeHTML() {
  return `<section class="screen" data-screen="office" aria-hidden="true">
  <div class="office">
    <div class="o-top">
      <h1>사무실</h1>
      <div class="seg" data-seg="office" role="tablist"><span class="pill"></span><button role="tab" aria-selected="true" data-v="plan">사업계획서</button><button role="tab" aria-selected="false" data-v="tasks">일감 확인</button></div>
      <p id="oDesc">계획서를 올리면 심사 점수와 고칠 점, 맞는 지원사업을 바로 알려 드려요.</p>
    </div>

    <div class="o-pane" data-pane="plan">
      <button class="drop" id="drop">
        <span class="up">${ic('up')}</span>
        <b id="dropT">사업계획서를 여기에 올려 주세요</b>
        <span id="dropS">눌러서 샘플 계획서로 바로 해 볼 수 있어요</span>
        <span class="hint" id="dropF" style="margin-top:4px">PDF, 한글, 워드 파일 모두 괜찮아요</span>
        <span class="file"><span class="bar"><i id="dropBar" style="width:0%"></i></span></span>
      </button>
      <div class="panel res" id="res">
        <div id="resEmpty" style="display:flex;flex-direction:column;gap:14px;height:100%">
          <h3 class="sub-h">계획서를 올리면 이렇게 알려 드려요</h3>
          <ul class="list preview">
            <li><span class="n">1</span><span class="t">심사 점수<span>심사위원 눈으로 100점 만점 점수와 비슷한 계획서 중 순위를 알려 드려요</span></span></li>
            <li><span class="n">2</span><span class="t">먼저 고치면 좋은 점<span>점수를 가장 많이 올릴 고칠 점 세 가지를 쉬운 말로 짚어 드려요</span></span></li>
            <li><span class="n">3</span><span class="t">지금 신청할 만한 지원사업<span>마감이 남은 지원사업 중 내 계획서와 잘 맞는 곳을 골라 드려요</span></span></li>
          </ul>
          <div class="hint" style="margin-top:auto">올린 계획서는 내 PC 안에서만 읽고, 다른 곳에 보내지 않아요.</div>
        </div>
      </div>
    </div>

    <div class="o-pane" data-pane="tasks" hidden>
      <div class="panel task">
        <div class="task-card" id="taskCard"></div>
      </div>
      <div class="right-col">
        <div class="panel">
          <h3 class="sub-h" style="margin-bottom:12px">AI 직원 진행 현황</h3>
          <div class="crew">
            <div><b>마케팅 담당</b><span>인스타그램 글 준비 끝</span><div class="bar"><i style="width:100%"></i></div></div>
            <div><b>회계 담당</b><span>영수증 분류 끝</span><div class="bar"><i style="width:100%"></i></div></div>
            <div><b>지원사업 담당</b><span>신청서 칸 채우는 중</span><div class="bar"><i style="width:68%"></i></div></div>
            <div><b>고객 응대</b><span>새 문의 기다리는 중</span><div class="bar"><i style="width:30%"></i></div></div>
          </div>
        </div>
        <div class="panel grow">
          <h3 class="sub-h" style="margin-bottom:12px">오늘 AI 직원이 끝낸 일 <span class="num" id="doneCnt" style="color:var(--ink3);font-weight:500">3</span></h3>
          <ul class="list" id="doneList">
            <li><span class="n">✓</span><span class="t">고객 문의 메일 6건에 답장<span>고객 응대, 오전 9시 12분</span></span></li>
            <li><span class="n">✓</span><span class="t">경쟁사 가격 변화 정리<span>시장 조사, 오전 8시 40분</span></span></li>
            <li><span class="n">✓</span><span class="t">지난주 매출 보고서 만들기<span>회계 담당, 오전 8시 5분</span></span></li>
          </ul>
        </div>
      </div>
    </div>
  </div>
</section>`;
}

const SCRIPT = `
(function(){
  var MODS = __MODS__;
  var EYES = __EYES__;
  var LAYOUT = '__LAYOUT__';
  var STEPS = ['내 PC에서 정리할 파일과 보안 상태를 살피는 중', '바뀐 업무 파일 14개를 안전하게 백업하는 중', 'Claude, GPT, Gemini의 남은 한도를 확인하는 중', '앱과 설정을 최신으로 맞추는 중'];
  var C = 2 * Math.PI * 176;
  var $ = function(s, r){ return (r || document).querySelector(s); };
  var $$ = function(s, r){ return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var st = { tab: 'oneclick', run: 'idle', drawer: null, sub: 'plan' };

  /* 젤리 알약: 가는 쪽 끝이 먼저 닿고 뒤 끝이 따라온다 */
  function placePill(seg, animate){
    var pill = $('.pill', seg); var btn = $('button[aria-selected=true]', seg);
    if (!pill || !btn || !seg.offsetWidth) return;
    var l = btn.offsetLeft, w = btn.offsetWidth;
    var oldL = parseFloat(pill.dataset.l || l);
    var right = l > oldL;
    if (animate && !reduce) {
      pill.style.transition = 'left 240ms cubic-bezier(.22,1,.36,1) ' + (right ? 70 : 0) + 'ms, width 240ms cubic-bezier(.22,1,.36,1) ' + (right ? 0 : 0) + 'ms';
      if (right) { pill.style.width = (l + w - oldL) + 'px'; setTimeout(function(){ pill.style.left = l + 'px'; pill.style.width = w + 'px'; }, 70); }
      else { pill.style.left = l + 'px'; pill.style.width = (oldL + parseFloat(pill.dataset.w || w) - l) + 'px'; setTimeout(function(){ pill.style.width = w + 'px'; }, 70); }
    } else { pill.style.transition = 'none'; pill.style.left = l + 'px'; pill.style.width = w + 'px'; }
    pill.dataset.l = l; pill.dataset.w = w;
  }
  function selectSeg(seg, v, animate){
    $$('button', seg).forEach(function(b){ b.setAttribute('aria-selected', b.dataset.v === v ? 'true' : 'false'); });
    placePill(seg, animate);
  }
  function refreshPills(){ $$('.seg').forEach(function(s){ placePill(s, false); }); }
  $$('.seg').forEach(function(seg){
    seg.addEventListener('click', function(e){
      var b = e.target.closest('button'); if (!b) return;
      selectSeg(seg, b.dataset.v, true);
      var k = seg.dataset.seg;
      if (k === 'tab') setTab(b.dataset.v);
      if (k === 'office') setSub(b.dataset.v);
      if (k === 'report') $('#reportHint').textContent = { '자세하게': '점검이 끝나면 무엇을 왜 했는지 자세히 알려 드려요.', '간략하게': '바뀐 것만 세 줄 안으로 알려 드려요.', '한 줄로': '괜찮은지 아닌지 한 줄로만 알려 드려요.' }[b.dataset.v];
      if (k === 'perm') $('#permHint').textContent = { '보고만': '솔리오는 살펴보고 알려 드리기만 해요. 실행은 직접 하세요.', '실행 전 확인': '파일을 지우거나 옮기기 전에는 꼭 한 번 물어봐요.', '자동 실행': '안전한 일은 묻지 않고 끝낸 뒤 알려 드려요.' }[b.dataset.v];
    });
  });

  /* 화면 탭 */
  function setTab(t, quiet){
    if (t !== 'office') t = 'oneclick';
    st.tab = t;
    $$('.screen').forEach(function(s){ s.setAttribute('aria-hidden', s.dataset.screen === t ? 'false' : 'true'); });
    selectSeg($('[data-seg=tab]'), t, !quiet);
    requestAnimationFrame(refreshPills);
    syncURL();
  }
  function setSub(v){
    st.sub = v === 'tasks' ? 'tasks' : 'plan';
    $$('.o-pane').forEach(function(p){ p.hidden = p.dataset.pane !== st.sub; });
    selectSeg($('[data-seg=office]'), st.sub, false);
    $('#oDesc').textContent = st.sub === 'plan' ? '계획서를 올리면 심사 점수와 고칠 점, 맞는 지원사업을 바로 알려 드려요.' : 'AI 직원이 올린 일을 승인하거나 미뤄 두세요. 끝난 일은 오른쪽에 쌓여요.';
    syncURL();
  }

  /* 서랍 */
  var TITLES = { settings: '설정', pc: '내 PC 점검과 정리', backup: '업무 파일 백업', ai: 'AI 구독과 남은 한도', update: '앱과 설정 최신 유지', notify: '알림', community: '커뮤니티' };
  function openDrawer(id){
    if (!TITLES[id]) { closeDrawer(); return; }
    st.drawer = id;
    $$('.d-sec').forEach(function(s){ s.hidden = s.dataset.sec !== id; });
    $('#dTitle').textContent = TITLES[id];
    $('#drawer').classList.add('on'); $('#drawer').setAttribute('aria-hidden', 'false'); $('#scrim').classList.add('on');
    $$('.mod').forEach(function(m){ m.classList.toggle('on', m.dataset.mod === id); });
    requestAnimationFrame(refreshPills);
    syncURL();
  }
  function closeDrawer(){
    st.drawer = null;
    $('#drawer').classList.remove('on'); $('#drawer').setAttribute('aria-hidden', 'true'); $('#scrim').classList.remove('on');
    $$('.mod').forEach(function(m){ m.classList.remove('on'); });
    syncURL();
  }
  $('#scrim').addEventListener('click', closeDrawer);
  $('#dClose').addEventListener('click', closeDrawer);
  document.addEventListener('keydown', function(e){ if (e.key === 'Escape') closeDrawer(); });
  $$('[data-drawer]').forEach(function(b){ b.addEventListener('click', function(){ st.drawer === b.dataset.drawer ? closeDrawer() : openDrawer(b.dataset.drawer); }); });
  $$('.mod').forEach(function(m){ m.addEventListener('click', function(){ openDrawer(m.dataset.mod); }); });
  document.addEventListener('click', function(e){
    var t = e.target.closest('[data-open]'); if (t) openDrawer(t.dataset.open);
    var g = e.target.closest('[data-go-office]'); if (g) { closeDrawer(); setTab('office'); setSub(g.dataset.goOffice); }
    var r = e.target.closest('[data-run]'); if (r) { closeDrawer(); setTab('oneclick'); run(); }
    var s = e.target.closest('.sw'); if (s) s.setAttribute('aria-checked', s.getAttribute('aria-checked') === 'true' ? 'false' : 'true');
    var to = e.target.closest('[data-toast]'); if (to) toast(to.dataset.toast);
  });
  $('#addFolder').addEventListener('click', function(){
    var d = document.createElement('div'); d.className = 'row fade-in';
    d.innerHTML = '<div class="t"><b>새 폴더</b><span>다음 점검 때 처음 백업해요</span></div><span class="tag">대기</span>';
    $('#folders').appendChild(d); toast('지킬 폴더를 하나 더했어요');
  });
  $('#gemLogin').addEventListener('click', function(){ $('#gemTag').textContent = '로그인됨'; $('#gemTag').className = 'tag ok'; toast('Gemini에 다시 로그인했어요'); });
  $('#readAll').addEventListener('click', function(){ $('#badge').hidden = true; toast('알림을 모두 읽었어요'); });

  var tt;
  function toast(msg){ var el = $('#toast'); el.textContent = msg; el.classList.add('on'); clearTimeout(tt); tt = setTimeout(function(){ el.classList.remove('on'); }, 2200); }

  /* 원클릭 게이지 */
  var arc = $('#arc'), tip = $('#tip'), gauge = $('#gauge'), eyes = $('#eyes');
  function setPct(p){
    arc.setAttribute('stroke-dashoffset', (C * (1 - p / 100)).toFixed(2));
    var a = (p / 100) * Math.PI * 2 - Math.PI / 2;
    tip.setAttribute('transform', 'translate(' + (200 + 176 * Math.cos(a)).toFixed(2) + ' ' + (200 + 176 * Math.sin(a)).toFixed(2) + ')');
    $('#pct').innerHTML = Math.round(p) + '<small>%</small>';
    $('#go').style.setProperty('--p', p.toFixed(1) + '%');
  }
  function look(i){
    var d = i == null ? [0, 0] : EYES[i];
    eyes.style.transform = 'translate(' + d[0] + 'px,' + d[1] + 'px)';
  }
  function setMod(i, s){
    var m = $$('.mod')[i], d = MODS[i];
    m.dataset.s = s;
    $('[data-chip]', m).textContent = s === 'run' ? '점검 중' : s === 'done' ? '완료' : '확인 필요';
    $('[data-stat]', m).textContent = s === 'done' ? d.done : s === 'run' ? d.run : d.idle;
    $('[data-metric]', m).textContent = s === 'done' ? d.mDone : d.mIdle;
    $$('[data-idle]', m).forEach(function(el){ el.textContent = s === 'done' ? el.dataset.done : el.dataset.idle; });
    $$('[data-wd]', m).forEach(function(el){ if (el.dataset.wi == null) el.dataset.wi = el.style.width; el.style.width = s === 'done' ? el.dataset.wd : el.dataset.wi; });
  }
  function applyDone(){
    $('#cFree').textContent = '512GB 중 100GB 남음'; $('#cBar').style.width = '80.5%';
    $('#secTxt').textContent = '최신 보안 업데이트까지 설치했어요'; $('#secTag').textContent = '안전'; $('#secTag').className = 'tag ok';
    $$('[data-bk]').forEach(function(t){ t.textContent = '방금 백업'; t.className = 'tag ok'; });
    $('#gemTag').textContent = '로그인됨'; $('#gemTag').className = 'tag ok';
    $('#verTxt').textContent = '가장 새 버전 0.5.34를 쓰고 있어요'; $('#verTag').textContent = '최신'; $('#verTag').className = 'tag ok';
    if ($('#st2')) $('#st2').textContent = '방금';
  }
  function finish(animated){
    st.run = 'done';
    setPct(100); look(null);
    MODS.forEach(function(_, i){ setMod(i, 'done'); });
    gauge.classList.remove('done'); void gauge.offsetWidth; if (animated) gauge.classList.add('done');
    $('#glabel').textContent = '모두 끝남';
    $('#headline').textContent = '모두 최신 상태입니다';
    $('#sub').textContent = '공간 12.0GB를 비우고, 업무 폴더 4곳을 백업하고, AI 서비스 3개를 확인했어요.';
    $('#step').textContent = '다음 자동 점검은 월요일 아침이에요';
    $('#when').textContent = '방금 점검을 마쳤어요';
    $('#goTxt').innerHTML = '모두 최신 상태입니다<span class="sep"></span><span class="re">다시 점검</span>';
    $('#go').disabled = false; $('#go').classList.remove('running'); $('#go').removeAttribute('aria-busy');
    applyDone();
  }
  function ease(x){ return x < .5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2; }
  function run(){
    if (st.run === 'running') return;
    st.run = 'running';
    gauge.classList.remove('done'); gauge.classList.add('live');
    MODS.forEach(function(_, i){ setMod(i, 'wait'); });
    $('#go').disabled = true; $('#go').classList.add('running'); $('#go').setAttribute('aria-busy', 'true'); $('#goTxt').textContent = '점검하는 중...';
    $('#headline').textContent = '한 번에 점검하고 있어요';
    $('#sub').textContent = '끝날 때까지 하던 일을 계속하셔도 괜찮아요.';
    $('#glabel').textContent = '점검 중';
    var T = 3600, t0 = performance.now(), cur = -1;
    function frame(now){
      var t = Math.min(1, (now - t0) / T);
      var k = Math.min(3, Math.floor(t * 4)), local = (t * 4) - k;
      var p = t >= 1 ? 100 : (k + ease(local)) * 25;
      if (k !== cur) {
        if (cur >= 0) setMod(cur, 'done');
        cur = k; setMod(k, 'run'); look(k);
        $('#step').textContent = STEPS[k];
      }
      setPct(p);
      if (t < 1) requestAnimationFrame(frame); else finish(true);
    }
    setPct(0);
    requestAnimationFrame(frame);
  }
  $('#go').addEventListener('click', run);

  /* 사업계획서 */
  var planDone = false;
  $('#drop').addEventListener('click', function(){
    var d = $('#drop'); if (d.classList.contains('busy')) return;
    d.classList.add('busy', 'has');
    $('#dropT').textContent = '샘플 계획서를 읽는 중'; $('#dropS').textContent = '카페 창업 사업계획서.pdf, 18쪽';
    var bar = $('#dropBar'); bar.style.width = '0%';
    requestAnimationFrame(function(){ bar.style.transition = 'width 1.4s cubic-bezier(.22,1,.36,1)'; bar.style.width = '100%'; });
    setTimeout(function(){
      $('#dropT').textContent = '다 읽었어요'; $('#dropS').textContent = '카페 창업 사업계획서.pdf, 18쪽'; $('#dropF').textContent = '다른 계획서를 올리려면 다시 눌러 주세요';
      d.classList.remove('busy'); showPlan();
    }, 1500);
  });
  function showPlan(){
    var r = $('#res');
    r.innerHTML = '<div class="score fade-in"><span class="big num" id="scoreN">0<small>점</small></span><span class="side"><b>심사에서 좋은 점수를 받을 만해요</b><span>비슷한 계획서 중 상위 15%예요</span></span></div>' +
      '<div class="fade-in" style="animation-delay:.1s"><h3 class="sub-h" style="margin-bottom:10px">먼저 고치면 좋은 점 3가지</h3><ul class="list">' +
      '<li><span class="n">1</span><span class="t">시장 규모 근거가 한 줄뿐이에요<span>출처가 있는 숫자 두 개를 더하면 설득력이 커져요</span></span></li>' +
      '<li><span class="n">2</span><span class="t">매출 계획이 월별로 나뉘어 있지 않아요<span>첫해 열두 달 표를 넣으면 심사위원이 바로 이해해요</span></span></li>' +
      '<li><span class="n">3</span><span class="t">팀 소개에 각자 맡을 일이 빠졌어요<span>이름 옆에 맡는 일 한 줄씩이면 충분해요</span></span></li></ul></div>' +
      '<div class="fade-in" style="animation-delay:.2s"><h3 class="sub-h" style="margin-bottom:10px">지금 신청할 만한 지원사업</h3><ul class="list">' +
      '<li><span class="n">A</span><span class="t">예비창업패키지<span>마감까지 13일, 이 계획서와 92% 맞아요</span></span><button class="ghost" data-toast="신청 준비를 일감에 올렸어요">준비하기</button></li>' +
      '<li><span class="n">B</span><span class="t">청년창업사관학교<span>마감까지 24일, 85% 맞아요</span></span><button class="ghost" data-toast="신청 준비를 일감에 올렸어요">준비하기</button></li>' +
      '<li><span class="n">C</span><span class="t">지역 창업 도약 지원<span>상시 모집, 78% 맞아요</span></span><button class="ghost" data-toast="신청 준비를 일감에 올렸어요">준비하기</button></li></ul></div>';
    var n = $('#scoreN'), t0 = performance.now();
    (function tick(now){ var t = Math.min(1, (now - t0) / 900); n.innerHTML = Math.round(88 * ease(t)) + '<small>점</small>'; if (t < 1) requestAnimationFrame(tick); })(t0);
    planDone = true;
  }

  /* 일감 확인 */
  var TASKS = [
    { who: '마케팅 담당 AI', av: '마', title: '이번 주 인스타그램 글 3편 올리기', desc: '글과 그림을 모두 준비했어요. 승인하시면 수요일부터 하루 한 편씩 올립니다.', due: '오늘 결정', items: [['글 3편', '겨울 신메뉴, 단골 이벤트, 매장 소식'], ['그림 3장', '매장 사진으로 만든 정사각형 그림'], ['올리는 때', '수요일부터 저녁 7시']] },
    { who: '회계 담당 AI', av: '회', title: '11월 카드 영수증 41건 장부에 옮기기', desc: '분류를 끝냈어요. 승인하시면 장부에 옮기고 세무사님께 보낼 파일을 만듭니다.', due: '내일까지', items: [['재료 구입', '27건, 184만 원'], ['가게 운영비', '11건, 62만 원'], ['확인이 필요한 영수증', '3건, 따로 표시해 둠']] },
    { who: '지원사업 담당 AI', av: '지', title: '예비창업패키지 신청서 초안 만들기', desc: '88점 받은 사업계획서를 바탕으로 칸을 채웠어요. 승인하시면 제출 전 최종본을 만듭니다.', due: '이번 주', items: [['채운 칸', '14칸 중 12칸'], ['직접 적을 칸', '대표자 경력, 자금 계획'], ['마감', '13일 남음']] }
  ];
  var ti = 0;
  function renderTask(){
    var c = $('#taskCard');
    if (ti >= TASKS.length) {
      c.innerHTML = '<div class="fade-in" style="margin:auto;text-align:center"><span class="orb" style="display:inline-block;width:64px;height:64px;box-shadow:var(--orb-rim)"><span class="eyes"><i></i><i></i></span></span><h2 style="margin:16px 0 6px">오늘 결정할 일을 모두 마쳤어요</h2><p>새 일감이 오면 알림으로 알려 드릴게요.</p><div class="btns" style="justify-content:center"><button class="ghost" id="resetTasks">처음부터 다시 보기</button></div></div>';
      $('#resetTasks').addEventListener('click', function(){ ti = 0; renderTask(); });
      return;
    }
    var k = TASKS[ti];
    c.innerHTML = '<div class="task-card fade-in"><div class="who"><span class="av">' + k.av + '</span>' + k.who + '<span class="tag cnt"><span class="num">' + (ti + 1) + '/' + TASKS.length + '</span>  ' + k.due + '</span></div>' +
      '<div class="eyebrow">지금 결정할 일</div><h2>' + k.title + '</h2><p>' + k.desc + '</p>' +
      '<div><h3 class="sub-h" style="margin:6px 0 10px">AI 직원이 준비한 것</h3><ul class="list">' + k.items.map(function(x, j){ return '<li><span class="n">' + (j + 1) + '</span><span class="t">' + x[0] + '<span>' + x[1] + '</span></span></li>'; }).join('') + '</ul></div>' +
      '<div class="acts"><button class="solid" data-act="ok">승인</button><button class="ghost" data-act="hold">보류</button></div></div>';
    $$('[data-act]', c).forEach(function(b){ b.addEventListener('click', function(){ decide(b.dataset.act); }); });
  }
  function decide(a){
    var k = TASKS[ti]; var li = document.createElement('li'); li.className = 'fade-in';
    var now = new Date(); var h = now.getHours(), m = now.getMinutes();
    var tm = (h < 12 ? '오전 ' : '오후 ') + ((h % 12) || 12) + '시 ' + m + '분';
    li.innerHTML = '<span class="n">' + (a === 'ok' ? '✓' : '‖') + '</span><span class="t">' + k.title + '<span>' + k.who.replace(' AI', '') + ', ' + tm + '</span></span><span class="tag ' + (a === 'ok' ? 'ok' : '') + '">' + (a === 'ok' ? '승인함' : '보류함') + '</span>';
    $('#doneList').insertBefore(li, $('#doneList').firstChild);
    $('#doneCnt').textContent = $$('#doneList li').length;
    toast(a === 'ok' ? '승인했어요. AI 직원이 바로 시작해요' : '보류했어요. 내일 다시 여쭤볼게요');
    ti++; renderTask();
  }
  renderTask();

  /* 주소와 비교 뷰어 연결 */
  var booting = true;
  function syncURL(){
    if (booting) return;
    try {
      var q = new URLSearchParams(location.search);
      q.set('tab', st.tab); if (st.drawer) q.set('drawer', st.drawer); else q.delete('drawer');
      if (st.tab === 'office') q.set('sub', st.sub); else q.delete('sub');
      history.replaceState(null, '', location.pathname + '?' + q.toString());
    } catch (e) {}
    try { if (parent !== window) parent.postMessage({ type: 'solio-state', tab: st.tab, drawer: st.drawer, sub: st.sub }, '*'); } catch (e) {}
  }
  function apply(o){
    if (o.tab) setTab(o.tab, true);
    if (o.sub) setSub(o.sub);
    if (o.drawer !== undefined) { if (o.drawer) openDrawer(o.drawer); else closeDrawer(); }
    if (o.run) { setTab('oneclick', true); run(); }
    if (o.state === 'done') finish(false);
    if (o.plan) { setTab('office', true); setSub('plan'); if (!planDone) { $('#drop').classList.add('has'); $('#dropBar').style.width = '100%'; $('#dropT').textContent = '다 읽었어요'; $('#dropS').textContent = '카페 창업 사업계획서.pdf, 18쪽'; showPlan(); } }
  }
  window.addEventListener('message', function(e){ var d = e.data; if (d && d.type === 'solio-view') apply(d); });
  window.addEventListener('resize', refreshPills);
  var q = new URLSearchParams(location.search);
  setPct(0);
  apply({ tab: q.get('tab') || 'oneclick', sub: q.get('sub') || null, drawer: q.get('drawer') || null, run: q.get('run') === '1', state: q.get('state'), plan: q.get('plan') === '1' });
  booting = false;
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(refreshPills);
  setTimeout(refreshPills, 60);
})();
`;

function page(k) {
  const t = THEMES[k];
  const script = SCRIPT
    .replace('__MODS__', JSON.stringify(MODS))
    .replace('__EYES__', JSON.stringify(t.eyes))
    .replace('__LAYOUT__', t.layout);
  return `<!doctype html>
<html lang="ko" data-scheme="${t.scheme}" data-layout="${t.layout}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${t.title}</title>
<!-- 이 파일은 _짓기.cjs가 만든다. 고칠 때는 원고를 고치고 다시 짓는다. -->
<style>${t.css}
${BASE_CSS}
${LAYOUT_CSS[t.layout]}
</style>
</head>
<body>
<div class="app">
  <header class="head">
    <div class="brand"><span class="orb sm" role="img" aria-label="솔리오"><span class="eyes"><i></i><i></i></span></span>SOLIO</div>
    <div class="seg" data-seg="tab" role="tablist" aria-label="화면"><span class="pill"></span><button role="tab" aria-selected="true" data-v="oneclick">원클릭</button><button role="tab" aria-selected="false" data-v="office">사무실</button></div>
    <span class="sp"></span>
    <button class="hbtn" data-drawer="community">${ic('people')}커뮤니티</button>
    <button class="hbtn" data-drawer="notify" aria-label="알림 3건">${ic('bell')}알림<span class="badge" id="badge">3</span></button>
    <button class="hbtn set" data-drawer="settings">${ic('gear')}설정</button>
    <div class="wins"><button aria-label="최소화"><svg class="i" viewBox="0 0 24 24">${IC.min}</svg></button><button aria-label="최대화"><svg class="i" viewBox="0 0 24 24">${IC.max}</svg></button><button aria-label="닫기"><svg class="i" viewBox="0 0 24 24">${IC.x}</svg></button></div>
  </header>
  <main>
    <section class="screen" data-screen="oneclick" aria-hidden="false">
      <div class="oc">
        ${stageHTML(t.layout)}
        <div class="mods">
          <div class="mods-head"><h2>함께 점검하는 영역</h2><span>눌러서 자세히 보기</span></div>
          ${MODS.map((m, i) => modHTML(m, i, t.layout)).join('\n          ')}
        </div>
      </div>
    </section>
    ${officeHTML()}
  </main>
</div>
${drawerHTML()}
<div class="toast" id="toast" role="status"></div>
<script>${script}</script>
</body>
</html>
`;
}

const dir = __dirname;
for (const k of Object.keys(THEMES)) {
  fs.writeFileSync(path.join(dir, THEMES[k].file), page(k), 'utf8');
  console.log('지음', THEMES[k].file);
}
