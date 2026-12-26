// 방의 뼈대. 모든 방이 한 벌을 나눠 쓴다. 이름과 칸은 방에 들어설 때 껍데기(room/shell.mjs)가 채운다.
import { LIGHT_COPY, UI_COPY, UX_COPY } from '../core/index.mjs';
import { ASSETS, ICON, NEW_COPY, esc } from '../ui/dom.mjs';

const key = (id, text, more = '') => `<button type="button" class="key ${more}" id="${id}"><span data-label="${esc(text)}">${esc(text)}</span></button>`;
/** 내일은 가볍게. 고르는 화면과 끝 화면에 하나씩 있고, 눌러 둔 동안 글이 굵다 */
const tomorrow = `<button type="button" class="key tomorrow" data-tomorrow aria-pressed="false" hidden><span data-label="${LIGHT_COPY.ask}">${LIGHT_COPY.ask}</span></button>`;
const item = (sheet, text) => `<button type="button" class="menu-item" role="menuitem" data-open-sheet="${sheet}"><span class="menu-label">${esc(text)}</span></button>`;

export const roomMarkup = () => `
  <main class="room" id="room" tabindex="-1" aria-label="숨 고르기">
    <div class="stage" id="stage"></div>
    <header class="top">
      <button type="button" class="back" id="backBtn" aria-label="처음 화면으로 돌아가기">${ICON.back}<img class="lt" src="${ASSETS}/brand/synk-master-dark.svg" alt="" /><img class="dk" src="${ASSETS}/brand/synk-master-white.svg" alt="" /><span>Calm</span></button>
      <div class="tools">
        <button type="button" class="key more" id="moreBtn" aria-haspopup="menu" aria-expanded="false" aria-controls="moreMenu"><span data-label="${NEW_COPY.more}">${NEW_COPY.more}</span></button>
        <button type="button" class="key mute" id="mute" aria-pressed="false" aria-label="소리 끄기"><span>소리</span><svg viewBox="0 0 44 18" aria-hidden="true"><path d="M1 9H43"/></svg></button>
      </div>
    </header>
    <div class="say" id="say" role="status" aria-live="polite"><strong></strong><span></span></div>
    <section class="pick" id="pick">
      ${tomorrow}
      <div class="now"><h1 id="name"></h1><p id="when"></p></div>
      ${key('others', LIGHT_COPY.others)}
      <div class="len" id="len" role="radiogroup" aria-label="길이"></div>
      <div class="scenes" id="scenes" role="radiogroup" aria-label="지금 어떤 때인가요"></div>
    </section>
    <div class="run"><span id="left" class="num" aria-label="남은 시간"></span><div>${key('pause', UI_COPY.pause)}${key('stop', UI_COPY.stop)}</div></div>
    <section class="end" id="end" aria-label="오늘의 숨">
      <div class="chart" id="chart"><svg aria-hidden="true"></svg><span>처음 숨</span><span>마지막 숨</span></div>
      ${tomorrow}
      <div class="go">${key('cool', '커튼으로 3분 식히기', 'solid')}${key('again', '한 번 더')}${key('homeBtn', '처음으로')}</div>
    </section>
    <button type="button" class="begin" id="begin"></button>
  </main>
  <div class="menu" id="moreMenu" role="menu" aria-label="${NEW_COPY.more}" inert hidden>
    ${item('sound', UX_COPY.soundSpace)}
    <button type="button" class="menu-item" role="menuitemcheckbox" id="guideBtn" aria-checked="false" hidden><span class="menu-text"><span class="menu-label">${esc(UX_COPY.nsdrGuide)}</span><span class="menu-hint">${esc(UX_COPY.nsdrHint)}</span></span><span class="switch" aria-hidden="true"><span></span></span></button>
    ${item('records', UX_COPY.records)}
    ${item('science', UI_COPY.scienceButton)}
    <button type="button" class="menu-item only-fullscreen" role="menuitemcheckbox" id="fullscreenBtn" aria-checked="false"><span class="menu-label">${NEW_COPY.fullscreen}</span><span class="menu-key" aria-hidden="true">F</span></button>
  </div>`;
