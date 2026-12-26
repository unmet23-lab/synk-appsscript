import { createAccountClient } from './generated/account-client.cjs';
import { PRODUCTS, readConfig, beginOAuth, consumeCallback, tokenRequest } from './core.mjs';
import { createAccountView } from './account-view.mjs';
import { speakSignIn } from './sign-in-words.mjs';
import { createDesktopAccountClient, createDesktopClassroomClient, authMessage } from './desktop-account.mjs';
import { createClassroomTransport } from './classroom-client.mjs';
import { createAccountWorkspace } from './account-classroom.mjs';
import { rememberWorldPlayEntry } from './world-play-entry.mjs';
import { createPlatformEntry } from './platform-entry.mjs';
import { studyCallbackIntent, finishStudyLogin, rememberStudyLogin, STUDY_INTENT } from './study-login.mjs';
import { finishMongleLogin, mongleIntent, mongleRelogin, reloginAddress, rememberMongleLogin } from './mongle-login.mjs';
import { finishLevelLogin, LEVEL_HOME, levelIntent, rememberLevelLogin } from './level-login.mjs';
import {
  PLATFORM_LOGIN_NOTICE,
  clearPlatformAutoLoginPause,
  pausePlatformAutoLogin,
  platformCallbackIntent,
  platformErrorCallbackIntent,
  finishPlatformLogin,
  finishPlatformErrorReturn,
  takePlatformLoginNotice,
} from './platform-login-return.mjs';
import { createPortalOrb } from '../../../desktop/renderer/portal-orb.mjs';
export { PLATFORM_LOGIN_NOTICE, takePlatformLoginNotice };
const isClientDocument = typeof window !== 'undefined' && typeof document?.getElementById === 'function' && !!document.getElementById('connect') && !!document.getElementById('notice');
// 로그인 요청(consumeCallback이 지운다)에 적힌 말을 읽어야 하므로 다른 일보다 먼저 부른다
// 내 계정은 전처럼 플랫폼 연결에서만 영어 사전을 쓴다. SYNK LEVEL의 내 계정에는 회원 이름이 서 있어, 사전에 같은 낱말이 있으면 이름까지 바뀐다
if (isClientDocument) speakSignIn({ sorry: '계정 연결을 확인하지 못했어요. 다시 시도해 주세요.', accountEnglish: (new URLSearchParams(location.search).get('product') || 'platform') === 'platform' });
if (isClientDocument) rememberWorldPlayEntry();
const $ = id => document.getElementById(id);
let platformBootOrb = null;
function syncPlatformPortalBootOrb() {
  if (!isClientDocument || closed) return;
  const active = document.documentElement?.dataset?.platformPortalBoot === 'true';
  const orbHost = $('platform-portal-orb');
  if (!active || !orbHost) {
    if (platformBootOrb) {
      try { platformBootOrb.dispose(); } catch {}
      platformBootOrb = null;
    }
    return;
  }
  if (!platformBootOrb) {
    try {
      platformBootOrb = createPortalOrb(orbHost, {
        documentObj: document,
        windowObj: window,
        getReducedMotion: () => {
          try { return window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches === true; }
          catch { return false; }
        },
      });
    } catch {
      platformBootOrb = null;
    }
  }
  platformBootOrb?.setScene?.({ portal: 0, interior: 0, hover: 0, pointerX: 0, pointerY: 0, active: true });
  if (document.visibilityState !== 'hidden') platformBootOrb?.resume?.();
}
function releasePlatformPortalBoot() {
  try { delete document.documentElement?.dataset?.platformPortalBoot; } catch {}
  if (platformBootOrb) {
    try { platformBootOrb.dispose(); } catch {}
    platformBootOrb = null;
  }
}
const notice = (text, error = false) => { $('notice').textContent = text;$('notice').className = `notice${error ? ' error' : ''}`; };
let generation = 0, session, view, closed = false, entry = 0;
let browserConfig = null, browserProduct = null, retryButton = null, recoveryNeeded = false, checking = false;
let callbackHandled = false, pendingExchange = null, verification = null;
let studyReturn = null, mongleReturn = null, levelReturn = null, platformReturn = null;
// 이 문서가 SYNK HANGUL 365의 로그인 콜백으로 열렸는지. 콜백 주소를 비운 뒤의 「연결 다시 확인」과 오류 뒤 로그인도 그 앱으로 돌아가게 문서가 살아 있는
// 동안 기억한다. 콜백이 아닌 주소로 새로 연 화면은 남은 쓰임을 보지 않는다(카본 화면 B2)
let mongleDoc = false;
// SYNK LEVEL의 공부 화면(/level/)에서 시작한 로그인도 같은 까닭으로 이 문서가 기억한다
let levelDoc = false;
let platformEntry = null;
const worldPlatformEntry = () => createPlatformEntry({ clientKey: 'world', getUrl: () => location.href, replaceUrl: url => history.replaceState(null, '', url) });
const AUTH_ERRORS = new Set(['AUTH_REQUIRED', 'AUTH_SESSION_MISSING', 'SESSION_REVOKED']);
const accountChanged = () => Object.assign(new Error('계정 연결이 바뀌었어요.'), { code: 'ACCOUNT_CHANGED' });
if (isClientDocument) syncPlatformPortalBootOrb();
// Register before configuration/authentication can await a network response.
if (isClientDocument) window.addEventListener('pagehide', () => { closed = true;entry++;generation++;platformBootOrb?.pause?.();view?.stop();view = null;session = null;verification = null;pendingExchange = null;studyReturn = null;mongleReturn = null;levelReturn = null;platformReturn = null; });
function recoveryControl() {
  if (!retryButton) { retryButton = document.createElement('button');retryButton.id = 'retry-connect';retryButton.type = 'button';retryButton.className = 'sb-btn soft';retryButton.textContent = '연결 다시 확인';retryButton.hidden = true;retryButton.onclick = () => { void reconnect(); };$('connect').before(retryButton); }
  return retryButton;
}
function reportConnectionError(error) {
  if (closed || error?.code === 'ACCOUNT_CHANGED') return;
  const wasPlatformBoot = document.documentElement?.dataset?.platformPortalBoot === 'true';
  releasePlatformPortalBoot();
  recoveryNeeded = true;let text = error.message || '계정 연결을 확인하지 못했어요. 「연결 다시 확인」을 눌러 주세요.';
  const revoked = AUTH_ERRORS.has(error?.code);
  if (error?.code === 'PLATFORM_ACCOUNT_MISMATCH') {
    generation++;view?.stop();view = null;session = null;verification = null;pendingExchange = null;studyReturn = null;mongleReturn = null;levelReturn = null;platformReturn = null;
  }
  if (revoked) {
    generation++;view?.stop();view = null;session = null;verification = null;pendingExchange = null;studyReturn = null;mongleReturn = null;levelReturn = null;platformReturn = null;
    try { sessionStorage.removeItem(`synk.oauth.session.${browserProduct}`); }
    catch { text = '현재 화면의 연결은 종료했지만 브라우저 저장을 지우지 못했어요. 이 창을 닫아 주세요.'; }
  } else if (session?.access_token && error.retryable !== false) text += ' 로그인 정보는 유지했으니 「연결 다시 확인」을 눌러 주세요.';
  notice(text, true);
  const configured = browserConfig?.configured && browserConfig.clients[browserProduct]?.clientId && browserConfig.clients[browserProduct]?.redirectUri;
  $('connect').hidden = !configured || !!session?.access_token;$('connect').disabled = false;
  if (browserProduct) recoveryControl().hidden = revoked;
  if (wasPlatformBoot) {
    const focusTarget = [retryButton, $('connect')].find(el => el && !el.hidden && !el.disabled);
    focusTarget?.focus?.({ preventScroll: true });
  }
}
async function startDesktop(product, bridge) {
  releasePlatformPortalBoot();
  const environment = await bridge.getEnvironment();
  if (closed) return;
  if (environment.clientId !== product) throw new Error('이 앱에 맞는 계정 화면으로 이동해 주세요.');
  const accountLink = document.querySelector('footer a');
  accountLink.href = '#notice';accountLink.textContent = '이 앱의 로그인 상태';
  if (product === 'platform') {
    const worldLink = document.querySelector('header a[href="./client.html?product=world"]');
    worldLink.onclick = async event => {
      event.preventDefault();
      try { const result = await bridge.launch('world');notice(result.ok ? 'SYNK LEVEL 앱을 열었어요.' : 'SYNK LEVEL을 열지 못했어요. 「설치·업데이트」에서 SYNK LEVEL 설치 상태를 봐 주세요.', !result.ok); }
      catch { notice('SYNK LEVEL 앱을 열지 못했어요. 잠시 뒤 SYNK LEVEL을 다시 눌러 주세요.', true); }
    };
  }
  let identity = null, activeSessionGeneration = null, unsubscribe, disposed = false, revision = 0;
  let nativeGeneration = -1, signedOutGeneration = -1, authEvents = 0, actionRevision = 0, latestState = null;
  const clear = () => { generation++;view?.stop();view = null;identity = null;activeSessionGeneration = null; };
  async function show(state) {
    if (disposed || closed) return;
    const stateGeneration = state.sessionGeneration;
    if (Number.isSafeInteger(stateGeneration)) {
      if (stateGeneration < nativeGeneration) return;
      nativeGeneration = stateGeneration;
    }
    latestState = state;
    // A refresh/focus snapshot cannot reopen the session this renderer just closed.
    // A new native sign-in creates a newer generation in the main process.
    if ((state.signedIn || state.status === 'restoring') && Number.isSafeInteger(stateGeneration) && stateGeneration <= signedOutGeneration) return;
    const entry = ++revision;
    $('setup').hidden = !!state.configured;
    const busy = ['restoring', 'signing-in'].includes(state.status);
    $('connect').hidden = !state.configured || state.signedIn;
    $('connect').disabled = busy;
    $('connect').textContent = busy ? '로그인 확인 중…' : 'SYNK ID로 로그인';
    $('cancel-connect').hidden = state.status !== 'signing-in';
    notice(authMessage(state), !!state.error);
    // Main refreshes the credentials inside the same authenticated session. Keep
    // its active game/learning host alive while that refresh is being verified.
    if (state.status === 'restoring' && !state.error && view && identity
      && Number.isSafeInteger(state.sessionGeneration) && state.sessionGeneration === activeSessionGeneration) {
      $('connect').hidden = true;return;
    }
    if (!state.signedIn || !state.account?.synk_user_id) { clear();return; }
    const identityKey = `${state.account.synk_user_id}:${state.sessionGeneration ?? 0}`;
    if (identity === identityKey && view) return;
    clear();identity = identityKey;activeSessionGeneration = state.sessionGeneration ?? null;
    const token = generation;
    const guard = () => { if (disposed || token !== generation || !identity) throw Object.assign(new Error('계정 연결이 바뀌었어요.'), { code: 'ACCOUNT_CHANGED' }); };
    const client = createDesktopAccountClient({ bridge, product, guard });
    const transport=product==='world'?createDesktopClassroomClient({bridge,product,guard}):null;
    view = (product==='world'?createAccountWorkspace:createAccountView)({ client, transport, product, guard, notice, logout: async (note, request = {}) => {
      guard();
      const intent = ++actionRevision, closingGeneration = activeSessionGeneration;
      const current = () => !disposed && !closed && intent === actionRevision;
      const newerLogin = () => latestState?.sessionGeneration !== closingGeneration && ['signed-in', 'signing-in', 'restoring', 'error'].includes(latestState?.status);
      if (Number.isSafeInteger(closingGeneration)) signedOutGeneration = Math.max(signedOutGeneration, closingGeneration);
      clear();$('connect').hidden = false;$('connect').disabled = true;$('cancel-connect').hidden = true;
      notice('현재 계정 화면을 닫았어요. 기기 로그인 저장과 서버의 연결 종료를 확인하고 있어요…');
      let result, allResult;
      try {
        if (request.scope === 'all') {
          try { allResult = await bridge.accountRequest('revokeAll', {}); } catch { allResult = { ok: false }; }
          if (!current() || newerLogin()) return;
          if (allResult.ok) result = { ok: true, serverRevoked: allResult.refreshRevoked === true && allResult.legacyAccessGuard === true };
          else {
            await readStatus();if (!current()) return;
            // Main still owns the credentials. Never let an old global request
            // fall back to signing out an account that arrived while it waited.
            if (latestState?.sessionGeneration !== closingGeneration) return;
            result = await bridge.authSignOut();
          }
        } else result = await bridge.authSignOut();
        if (!current() || newerLogin()) return;
        await readStatus();if (!current() || latestState?.signedIn || latestState?.status === 'signing-in') return;
        const incomplete = result.serverRevoked === false || request.scope === 'all' && !allResult?.ok;
        notice(note || result.message || (!result.ok ? '기기 로그인 저장을 지우지 못했어요. 다시 로그아웃해 주세요.' : incomplete ? '이 앱에서 로그아웃했어요. 서버의 로그인 종료는 연결 후 다시 확인해 주세요.' : request.scope === 'all' ? '모든 제품에 로그인 종료를 요청하고 이 앱에서 로그아웃했어요.' : '이 앱에서 로그아웃했어요.'), !result.ok || incomplete);
      } catch (error) {
        if (current()) notice('화면은 닫았지만 이 기기의 로그아웃을 확인하지 못했어요. 이 창을 닫았다가 다시 열어 로그아웃됐는지 봐 주세요.', true);
      } finally { if (current() && !newerLogin()) $('connect').disabled = false; }
    } });
    try { await view.load();guard();if (entry === revision) notice(`${PRODUCTS[product]}에 로그인했어요. 휴대폰과 PC에서 같은 SYNK ID로 이어 써요.`); }
    catch (error) { if (token === generation) { clear();notice(error.message, true);$('connect').hidden = false; } }
  }
  const report = error => { if (!disposed && !closed) notice(error.message || '연결을 확인하지 못했어요.', true); };
  async function readStatus() {
    const observed = authEvents, state = await bridge.authStatus();
    if (observed === authEvents) await show(state);
  }
  const authAction = async method => {
    if (disposed || closed) return;
    const intent = ++actionRevision, observed = authEvents;
    $('connect').disabled = true;
    try { const state = await bridge[method]();if (intent === actionRevision && observed === authEvents) await show(state); }
    catch (error) { if (intent === actionRevision && observed === authEvents) { report(error);$('connect').disabled = false; } }
  };
  $('connect').onclick = () => { if (!$('connect').disabled) return authAction('authSignIn'); };
  $('cancel-connect').onclick = () => authAction('authCancelSignIn');
  unsubscribe = bridge.onAuthChanged(state => { authEvents++;void show(state).catch(report); });
  window.addEventListener('pagehide', () => { disposed = true;actionRevision++;clear();unsubscribe?.(); });
  await readStatus();
}
async function start(attempt) {
  const checkEntry = () => { if (closed || attempt !== entry) throw accountChanged(); };
  checkEntry();generation++;view?.stop();view = null;session = null;verification = null;browserConfig = null;
  $('setup').hidden = true;$('connect').hidden = true;notice('로그인 상태를 확인하고 있어요…');
  const product = new URL(location.href).searchParams.get('product') || 'platform';if (!PRODUCTS[product]) throw new Error('등록된 SYNK 제품 주소를 확인해 주세요.');
  if (product !== 'platform') releasePlatformPortalBoot();
  const studyEntry=product==='world'&&!!(pendingExchange&&studyReturn||studyCallbackIntent({storage:sessionStorage,url:location.href,product}));
  // SYNK HANGUL 365(/korean/mongle/)도 WORLD 클라이언트를 빌린다(계정 잇기 설계 D2). 콜백이 취소나 오류로 끝나도 쓰임은 남아 이 화면의 로그인이 앱으로 돌아간다.
  // 쓰임은 콜백 주소에서만 읽고, 그 문서의 다시 시작은 mongleDoc이 잇는다(카본 화면 B2)
  const mongleEntry=product==='world'&&!studyEntry&&!!(pendingExchange&&mongleReturn||mongleDoc||mongleIntent({storage:sessionStorage,url:location.href,product}));
  if(mongleEntry)mongleDoc=true;
  // SYNK LEVEL의 공부 화면(/level/). 세션은 SYNK LEVEL의 칸 하나를 같이 쓰고, 마치면 그 화면으로 돌아간다(level-login.mjs)
  const levelEntry=product==='world'&&!studyEntry&&!mongleEntry&&!!(pendingExchange&&levelReturn||levelDoc||levelIntent({storage:sessionStorage,url:location.href,product}));
  if(levelEntry)levelDoc=true;
  $('product-label').textContent = PRODUCTS[product];$('product-copy').textContent = product === 'world' ? '로그인하면 게임 진도와 코인을 다른 기기에서도 이어 써요.' : '로그인하면 내 소속과 이용 권한, 로그인한 기기를 볼 수 있어요.';
  document.getElementById('app-manifest').href = product === 'world' ? './world.webmanifest' : './platform.webmanifest';
  document.querySelector('link[rel="apple-touch-icon"]').href = product === 'world' ? './assets/app-world.png' : './assets/app-platform.png';
  if(studyEntry){$('product-label').textContent='SYNK 한국어 공부';$('product-copy').textContent='로그인을 마치면 쓰던 한국어 공부 화면으로 돌아가요.';}
  if(mongleEntry){$('product-label').textContent='SYNK HANGUL 365';$('product-copy').textContent='로그인을 마치면 SYNK HANGUL 365로 돌아가요.';}
  if(levelEntry){$('product-copy').textContent='로그인을 마치면 SYNK LEVEL로 돌아가요.';const home=document.querySelector('.footer-links a[href="https://synk.im/world/"]');if(home)home.href=LEVEL_HOME;}
  if (product === 'messenger') throw new Error('SYNK Workspace는 Workspace 로그인 화면에서 들어가 주세요.');
  if (typeof window.synkDesktop?.authStatus === 'function') { await startDesktop(product, window.synkDesktop);return; }
  browserProduct = product;recoveryControl().hidden = true;
  if (product === 'world'&&!studyEntry&&!mongleEntry&&!levelEntry) {
    platformEntry ||= worldPlatformEntry();
    platformEntry.capture(() => sessionStorage);platformEntry.restore(sessionStorage);
  }
  let raw;const abort = new AbortController(), timer = setTimeout(() => abort.abort(), 8000);
  try {
    const response = await fetch('./config.json', { cache: 'no-store', credentials: 'omit', signal: abort.signal });checkEntry();
    if (response.ok) raw = await response.json();
    else if (response.status !== 404) throw new Error('Configuration unavailable');
    checkEntry();
  } catch (error) {
    checkEntry();throw Object.assign(new Error('인터넷 연결이 불안정해 로그인 설정을 못 불러왔어요. 연결되면 「연결 다시 확인」을 눌러 주세요.'), { code: 'NETWORK', retryable: true });
  } finally { clearTimeout(timer); }
  const config = readConfig(raw || { version: 1 }, location.href), key = `synk.oauth.session.${product}`;
  browserConfig = config;
  $('learning-link').href = config.learningUrl;
  if (!config.configured || !config.clients[product].clientId || !config.clients[product].redirectUri) { releasePlatformPortalBoot();$('setup').hidden = false;recoveryNeeded = true;recoveryControl().hidden = false;notice('이 화면의 로그인 설정이 아직 없어요. 기본 학습은 로그인 없이 할 수 있어요.');return; }
  const connect = async (explicit = true) => {
    releasePlatformPortalBoot();
    const intent = ++generation;view?.stop();view = null;session = null;verification = null;
    $('connect').disabled = true;recoveryControl().hidden = true;pendingExchange = null;studyReturn = null;mongleReturn = null;levelReturn = null;platformReturn = null;
    notice('SYNK ID 로그인 화면으로 이동하고 있어요…');
    try { if (explicit) { platformEntry?.resume();platformEntry?.stop(); }const destination = await beginOAuth({ config, product, storage: sessionStorage });if (closed || attempt !== entry || intent !== generation) throw accountChanged();if(studyEntry)rememberStudyLogin(sessionStorage);if(levelEntry)rememberLevelLogin(sessionStorage);if(mongleEntry){const relogin=mongleRelogin();rememberMongleLogin(sessionStorage,{relogin});if(relogin){location.assign(reloginAddress(destination,config.portalUrl));return;}}location.assign(destination); }
    catch (error) { if (!closed && attempt === entry && intent === generation) { notice(error.message, true);$('connect').hidden = false;$('connect').disabled = false; } }
  };
  $('connect').onclick = () => connect(true);
  if (platformEntry?.isCancelled()) { releasePlatformPortalBoot();$('connect').hidden = false;$('connect').disabled = false;notice('SYNK LEVEL에서 로그아웃했어요. 다시 쓰려면 SYNK ID로 로그인해 주세요.');return; }
  const params = new URL(location.href).searchParams;
  if (!callbackHandled && (params.has('code') || params.has('error'))) {
    callbackHandled = true;
    const callbackUrl = location.href;
    let errorDestination = null;
    try {
      const platformError = platformErrorCallbackIntent({ storage: sessionStorage, url: callbackUrl, product, config });
      if (platformError) {
        errorDestination = finishPlatformErrorReturn(sessionStorage, platformError);
      } else {
        platformReturn = platformCallbackIntent({ storage: sessionStorage, url: callbackUrl, product, config });
        studyReturn = studyCallbackIntent({ storage: sessionStorage, url: callbackUrl, product });
        mongleReturn = studyReturn ? null : mongleIntent({ storage: sessionStorage, url: callbackUrl, product });
        levelReturn = studyReturn || mongleReturn ? null : levelIntent({ storage: sessionStorage, url: callbackUrl, product });
        pendingExchange = consumeCallback({ config, product, url: callbackUrl, storage: sessionStorage });
      }
    } catch (error) {
      platformReturn = null;
      studyReturn = null;
      mongleReturn = null;
      levelReturn = null;
      throw error;
    } finally {
      const clean = new URL(location.href);
      for (const name of ['code', 'state', 'error', 'error_description', 'error_uri', 'error_code']) clean.searchParams.delete(name);
      history.replaceState(null, '', clean);
    }
    if (errorDestination) {
      location.replace(errorDestination);
      return;
    }
  }
  if (pendingExchange) {
    session = await tokenRequest(config, pendingExchange);
    checkEntry();
    if (studyReturn) {
      const destination = finishStudyLogin(sessionStorage, session, studyReturn);
      pendingExchange = null;
      studyReturn = null;
      location.replace(destination);
      return;
    }
    if (mongleReturn) {
      const destination = finishMongleLogin(sessionStorage, session, mongleReturn);
      pendingExchange = null;
      mongleReturn = null;
      location.replace(destination);
      return;
    }
    if (levelReturn) {
      const destination = finishLevelLogin(sessionStorage, session, levelReturn);
      // 플랫폼에서 연 SYNK LEVEL에서 로그아웃했던 탭이면 그 표시를 푼다. /world/에서 한 로그인도 이렇게 푼다. 망가진 표시는 /world/가 스스로 거절한다
      try { const left = worldPlatformEntry();left.restore(sessionStorage);left.resume();left.stop(); } catch {}
      pendingExchange = null;
      levelReturn = null;
      location.replace(destination);
      return;
    }
    sessionStorage.setItem(key, JSON.stringify(session));
    if (product === 'platform') {
      try { clearPlatformAutoLoginPause(localStorage); } catch {}
    }
    pendingExchange = null;
    if (platformReturn) {
      const capturedPlatformReturn = platformReturn;
      platformReturn = null;
      const destination = finishPlatformLogin(sessionStorage, capturedPlatformReturn);
      location.replace(destination);
      return;
    }
    releasePlatformPortalBoot();
  }
  else { releasePlatformPortalBoot();if(studyEntry){$('connect').hidden=false;$('connect').disabled=false;notice('한국어 공부로 돌아가려면 SYNK ID를 다시 연결해 주세요.');return;}if(mongleEntry){$('connect').hidden=false;$('connect').disabled=false;notice('SYNK HANGUL 365로 돌아가려면 SYNK ID로 다시 로그인해 주세요.');return;}if(levelEntry){$('connect').hidden=false;$('connect').disabled=false;notice('SYNK LEVEL로 돌아가려면 SYNK ID로 다시 로그인해 주세요.');return;}
    try { session = JSON.parse(sessionStorage.getItem(key) || 'null'); } catch { throw Object.assign(new Error('브라우저가 저장 공간을 막아 로그인 정보를 못 읽었어요. 사이트 데이터 저장을 허용한 뒤 다시 열어 주세요.'), { code: 'STORAGE' }); } }
  if (!session?.access_token) { if (platformEntry?.beginAttempt()) { await connect(false);return; }$('connect').hidden = false;notice('SYNK ID로 로그인하면 이 화면으로 돌아와요.');return; }
  const token = ++generation, guard = () => { if (closed || attempt !== entry || token !== generation || !session) throw accountChanged(); };
  async function logout(note, request = {}) {
    let logoutSession = session ? { ...session } : null;
    const logoutGeneration = ++generation, logoutEntry = entry;session = null;
    let complete = false, removed = true;
    // Close this device immediately; a slow revocation must not keep its screen,
    // game host or durable credentials open until the server answers.
    view?.stop();view = null;verification = null;recoveryControl().hidden = true;
    let cancellationError = null;
    try { platformEntry?.cancel(); } catch (error) { cancellationError = error; }
    if (product === 'platform') {
      try { pausePlatformAutoLogin(localStorage); } catch {}
    }
    try { sessionStorage.removeItem(key); } catch { removed = false; }
    $('connect').hidden = false;$('connect').disabled = false;
    notice(removed ? '이 기기에서 로그아웃했어요. 서버의 연결 종료를 확인하고 있어요…' : '현재 화면의 로그인은 종료했지만 브라우저 저장을 지우지 못했어요. 이 창을 닫아 주세요.', !removed);
    // Only the logout operation may use the captured credentials. All ordinary
    // account/record requests were fenced by the generation change above.
    const logoutGuard = () => { if (closed || logoutGeneration !== generation || logoutEntry !== entry || !logoutSession) throw accountChanged(); };
    const revoker = createAccountClient({ url: config.accountApiUrl, anonKey: config.supabasePublishableKey, product,
      guard: logoutGuard, getAccessToken: () => logoutSession?.access_token,
      refresh: async () => { logoutGuard();if (!logoutSession.refresh_token) return null;const renewed = await tokenRequest(config, { grant_type: 'refresh_token', client_id: config.clients[product].clientId, refresh_token: logoutSession.refresh_token });logoutGuard();logoutSession = { ...renewed, refresh_token: renewed.refresh_token || logoutSession.refresh_token };return logoutSession.access_token; } });
    try {
      if (request.scope === 'all') { const result = await revoker.revokeAll();complete = result.refreshRevoked === true && result.legacyAccessGuard === true; }
      else if (request.sessionId) { const result = await revoker.revokeSession(request.sessionId);complete = result.refreshRevoked === true; }
    } catch {}
    finally { logoutSession = null; }
    if (closed || logoutGeneration !== generation || logoutEntry !== entry) return;
    if (!removed || cancellationError) { notice(cancellationError?.message || '현재 화면의 로그인은 종료했지만 브라우저 저장을 지우지 못했어요. 이 창을 닫아 주세요.', true);return; }
    $('connect').hidden = false;
    notice(note || (!complete ? '이 브라우저에서 로그아웃했어요. 서버의 로그인 종료는 연결 후 다시 확인해 주세요.' : request.scope === 'all' ? '모든 제품에 로그인 종료를 요청하고 이 브라우저에서 로그아웃했어요.' : '이 브라우저에서 로그아웃했어요.'), !complete);
  }
  let refreshing=null;
  const refresh=() => refreshing||= (async () => {
      guard();if (!session.refresh_token) return null;const renewed = await tokenRequest(config, { grant_type: 'refresh_token', client_id: config.clients[product].clientId, refresh_token: session.refresh_token });
      guard();session = { ...renewed, refresh_token: renewed.refresh_token || session.refresh_token };sessionStorage.setItem(key, JSON.stringify(session));return session.access_token;
    })().finally(()=>{refreshing=null;});
  const baseClient = createAccountClient({ url: config.accountApiUrl, anonKey: config.supabasePublishableKey, product, guard,getAccessToken:()=>session?.access_token,refresh });
  const loadAccount = async () => { const result = await baseClient.load();guard();platformEntry?.assertAccount(result.account?.synk_user_id);return result; };
  let firstAccount = null;
  if (platformEntry?.accountId()) {
    try { firstAccount = await loadAccount(); }
    catch (error) { if ((error.code === 'PLATFORM_ACCOUNT_MISMATCH' || AUTH_ERRORS.has(error.code)) && platformEntry.beginAttempt()) { await connect(false);return; }throw error; }
  }
  const record = { attempt, token, guard, client: baseClient, signature: null, pending: false, viewLoads: 0 };
  const signature = data => JSON.stringify([data.account?.synk_user_id, data.account?.status, data.learning?.revision, data.learning?.enabled, data.capabilities?.learningSync]);
  record.signatureFor = signature;
  const client = { ...baseClient, load: async () => { record.viewLoads++;const result = firstAccount || await loadAccount();firstAccount = null;guard();record.signature = signature(result);return result; } };
  const transport=product==='world'?createClassroomTransport({url:config.accountApiUrl,anonKey:config.supabasePublishableKey,product,guard,getAccessToken:()=>session?.access_token,refresh}):null;
  view = (product==='world'?createAccountWorkspace:createAccountView)({ client, transport, product, guard, notice, logout });await view.load();guard();verification = record;recoveryNeeded = false;recoveryControl().hidden = true;$('connect').hidden = true;notice(`${PRODUCTS[product]}에 로그인했어요.`);
}
async function reconnect() {
  if (closed || checking) return;checking = true;const attempt = ++entry;
  if (retryButton) retryButton.disabled = true;
  try { await start(attempt); }
  catch (error) { if (attempt === entry) reportConnectionError(error); }
  finally { if (attempt === entry) { checking = false;if (retryButton) retryButton.disabled = false; } }
}
if (isClientDocument) document.addEventListener?.('visibilitychange', async () => {
  if (document.visibilityState === 'hidden') platformBootOrb?.pause?.();
  else if (document.documentElement?.dataset?.platformPortalBoot === 'true') platformBootOrb?.resume?.();
  const record = verification;if (closed || checking || recoveryNeeded || document.visibilityState !== 'visible' || !record || record.pending) return;
  record.pending = true;const startedAfter = record.viewLoads;
  try {
    const result = await record.client.load();record.guard();
    // A newer explicit account read (for example after ending another session)
    // wins over an older visibility response, even when learning is unchanged.
    if (record.viewLoads !== startedAfter) return;
    platformEntry?.assertAccount(result.account?.synk_user_id);
    if (view?.applyAccount?.(result) === true) record.signature = record.signatureFor(result);
    else await reconnect();
  }
  catch (error) { if (!closed && record.attempt === entry && record.token === generation && record.viewLoads === startedAfter) reportConnectionError(error); }
  finally { record.pending = false; }
});
if (isClientDocument) void reconnect();
// BFCache retained a stopped host; a fresh entry revalidates browser/native credentials.
if (isClientDocument) window.addEventListener('pageshow',event=>{if(event.persisted)location.reload();});
