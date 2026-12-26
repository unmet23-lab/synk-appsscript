// 가상 아이폰의 사파리 안에서 앱을 스스로 눌러 가며, 걸음마다 화면의 글과 오류를 점검 서버(/__said)에 보낸다. 서버가 화면을 찍은 뒤 답하면 다음으로 간다.
(function () {
  var bad = []; addEventListener('error', function (e) { bad.push(String(e.message || (e.target && e.target.src) || e)); }, true); addEventListener('unhandledrejection', function (e) { bad.push('약속 ' + String((e.reason && e.reason.message) || e.reason)); });
  var wait = function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); };
  var text = function () { return ['app', 'layer'].map(function (id) { var e = document.getElementById(id); return e ? e.textContent : ''; }).join(' ').replace(/\s+/g, ' ').trim(); };
  var seen = function (sel) { return [].slice.call(document.querySelectorAll(sel)).filter(function (e) { var r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(e).visibility !== 'hidden'; })[0]; };
  var steps = [];
  async function say(step, more) { await wait(700); var body = Object.assign({ step: step, text: text(), bad: bad.slice(), w: innerWidth, h: innerHeight, tall: document.documentElement.scrollHeight, over: document.documentElement.scrollWidth - innerWidth }, more || {}); await fetch('/__said', { method: 'POST', body: JSON.stringify(body) }); }
  async function press(sel) { var e = seen(sel); if (!e) { bad.push('안 보임 ' + sel); return false; } if (e.scrollIntoView) e.scrollIntoView({ block: 'center' }); await wait(250); e.click(); await wait(900); return true; }
  async function act(d) { var e = document.createElement('button'); e.type = 'button'; e.hidden = true; Object.keys(d).forEach(function (k) { e.dataset[k] = d[k]; }); document.querySelector('#app').append(e); e.click(); e.remove(); await wait(500); }
  var nav = function (p) { return '.tabbar [data-action="nav"][data-page="' + p + '"]'; };
  addEventListener('load', async function () {
    await wait(2500); var knows; try { knows = String(new RegExp('(?<!a)b').test('cb')); } catch (e) { knows = e.name + ': ' + e.message; }
    await act({ action: 'setLang', id: 'ko' }); await say('1첫화면', { knows: knows, ua: navigator.userAgent, wrapped: String(RegExp).slice(0, 60), container: CSS.supports('container-type', 'inline-size') });
    var first = text(); await press('[data-action="skip"]'); await say('2둘러보기', { changed: text() !== first }); if (text() === first) { await press(nav('univ')); await say('3대학', { changed: text() !== first }); await say('끝'); return; }
    await press(nav('univ')); await say('3대학'); await press('.pane [data-action="rowOpen"][data-id^="prog:"]'); await say('4대학하나'); await press('[data-action="pathPick"]'); await say('5과정고름'); await press(nav('path')); await say('6서류'); scrollBy(0, 420); await say('7서류아래');
    await press('.top .ask-go'); await say('8물어보기'); var qs = ['전북대 어학당 등록금이 얼마예요?', '비자 서류는 뭐가 필요해요?', '토픽 없어도 지원할 수 있어요?'];
    for (var i = 0; i < qs.length; i++) { var q = document.querySelector('#ev-q'), t = performance.now(); q.value = qs[i]; q.dispatchEvent(new Event('input', { bubbles: true })); await wait(60); document.querySelector('form[data-form="ev"] button[type="submit"], form[data-form="ev"] button:not([type="button"])').click(); var ms = Math.round(performance.now() - t); await wait(900); scrollBy(0, document.querySelector('#ev-q').getBoundingClientRect().top - 80); await say('9답' + (i + 1), { ms: ms }); }
    await press('[data-action="askUrgent"]'); await say('A위험해요'); await press('.tabbar [data-action="more"]'); await wait(900); await press('#layer [data-action="setLang"][data-id="en"], .sheet [data-action="setLang"][data-id="en"], [data-action="setLang"][data-id="en"]'); await say('B영어로');
    await act({ action: 'setLang', id: 'ko' }); await act({ action: 'pickGoal', id: 'study' });
    var deep = [['ladder', 180], ['ladder', 760], ['channels', 160], ['cond', 160], ['help', 0], ['studyConsent', 160], ['univ', 0], ['path', 160]];
    for (var n = 0; n < deep.length; n++) { await act({ action: 'nav', page: deep[n][0] }); scrollTo(0, deep[n][1]); await say('C' + (n + 1) + deep[n][0]); }
    await act({ action: 'pickGoal', id: 'student' }); await act({ action: 'nav', page: 'settle' }); scrollTo(0, 160); await say('D1settle'); await act({ action: 'nav', page: 'arrival' }); scrollTo(0, 160); await say('D2arrival');
    await say('끝');
  });
})();
