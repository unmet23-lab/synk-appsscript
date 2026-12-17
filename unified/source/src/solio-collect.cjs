'use strict';
// 정본 자동 수집(솔리오 메뉴 정리 2단계 3절). 업무 줄은 구독 업무의 끝을,
// 이 파일은 그 결과가 어느 지문과 어느 몫에 속하는지를 기억한다.
const path = require('node:path');
const {createHash, randomUUID} = require('node:crypto');
const {createFeatureStore, SOLIO_DEPT_ID, COLLECT_FEATURES} = require('./office-features.cjs');
const {readQuota, liveRead} = require('./office-features-due.cjs');
const {validatePageUrl, hasProxy} = require('./office-page-fetch.cjs');
const {privateUrl, privateText} = require('./office-page-privacy.cjs');

const SENT_FIELDS = Object.freeze(['한 줄 소개', '업종', '핵심 고객', '상품', '차별점', '하는 일과 쓰는 도구', '경쟁사 이름과 주소']);
// 시장 수요 방에서 고르는 나라(MARKET_COUNTRIES). set-countries는 두 글자 코드도 받는다.
const COUNTRIES = new Set(['KR','US','JP','CN','VN','MN','GB','DE','FR','CA','AU','IN']);
const MARKET = 'market-demand';
const SUBSCRIPTIONS = ['contests','oss','competitors'];
const MIN = 60_000, HOUR = 60 * MIN, DAY = 24 * HOUR;
const DAYS = {contests:3, oss:7, competitors:7, [MARKET]:30};
const STOP = ['WRITE','STORAGE','STORAGE_FULL','BROKEN','FEATURE_EXTRA_USAGE'];
const LOGIN = ['LOGIN','NO_CLI'];
const QUOTA = [...LOGIN,'UNKNOWN','LOW_QUOTA','PROXY'];
const BLOCK = {NO_SOURCES:'NOT_CONFIGURED', ABOUT_EMPTY:'NO_ABOUT', NO_PLAN:'NO_CANON',
  COUNTRIES_REQUIRED:'NO_COUNTRY', NOT_CONFIGURED:'NOT_CONFIGURED'};
const BLOCKED = new Set(['NO_CANON','NO_INDUSTRY','NO_TARGET','NO_COMPETITOR_URL','NO_COUNTRY','NO_ABOUT','NOT_CONFIGURED']);
const ACTIVE = ['queued','running','paused','terminal'];
const fail = code => Object.assign(new Error(code), {code});
const hash = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const consentHash = hash(SENT_FIELDS);
const matches = s => Number.isSafeInteger(s.consent.at) && s.consent.hash === consentHash && hash(s.consent.fields) === consentHash;
const enabled = s => s.on && matches(s);
const clean = value => typeof value === 'string' ? value.normalize('NFC').trim().replace(/\s+/gu,' ') : '';
const sameSlot = (x,y) => !!x && !!y && x.fp === y.fp && x.at === y.at;
const nextDay = at => new Date(at).setHours(24,0,0,0);

function inputs(canon) {
  const industry = clean(canon?.identity?.industry), intro = clean(canon?.identity?.oneLiner);
  const target = clean(canon?.audience?.targetCustomers), products = clean(canon?.essence?.products);
  const rivals = (canon?.competitors || []).map(r => ({name:clean(r.name), url:clean(r.url)}));
  const fields = {contests:[industry,target,clean(canon?.essence?.differentiators),products],
    [MARKET]:[industry,target], competitors:rivals, oss:[intro,industry,products]};
  const missing = {contests:!industry && !products && 'NO_INDUSTRY',
    [MARKET]:!industry ? 'NO_INDUSTRY' : !target && 'NO_TARGET',
    competitors:!rivals.some(r => r.url) && 'NO_COMPETITOR_URL',
    oss:!intro && !industry && !products && 'NO_ABOUT'};
  return {rivals, about:{work:intro || industry, make:products},
    fp:f => canon ? hash(fields[f]) : null, missing:f => !canon ? 'NO_CANON' : missing[f] || null};
}

function initial() {
  const engines = {};
  for (const f of COLLECT_FEATURES) {
    engines[f] = {fp:null,fpAt:null,doneFp:null,slot:null,taskId:null,runFp:null,provider:null,startedAt:null,
      doneAt:null,failedAt:null,code:null,tries:0,until:null,stopped:false,nudgedFor:null};
  }
  engines.competitors.list = {fp:null,syncedAt:null,skipped:0};
  return {v:1,on:false,consent:{at:null,fields:[],hash:null},seeded:{contests:false,[MARKET]:false},engines};
}

function valid(s) {
  const time = t => t === null || Number.isSafeInteger(t);
  const slot = v => v === null || (typeof v?.fp === 'string' && Number.isSafeInteger(v.at));
  return s?.v === 1 && typeof s.on === 'boolean' && Array.isArray(s.consent?.fields) &&
    time(s.consent.at) && typeof s.seeded?.contests === 'boolean' && typeof s.seeded[MARKET] === 'boolean' &&
    Number.isInteger(s.engines?.competitors?.list?.skipped) && COLLECT_FEATURES.every(f => {
      const e = s.engines[f];
      return e && slot(e.slot) && slot(e.nudgedFor) && Number.isInteger(e.tries) && e.tries >= 0 &&
        typeof e.stopped === 'boolean' && [e.fpAt,e.doneAt,e.failedAt,e.startedAt,e.until].every(time) &&
        [e.fp,e.doneFp,e.runFp,e.taskId,e.provider,e.code].every(v => v === null || typeof v === 'string');
    });
}

// 몫 판정(설계 검토 r3 2절의 규칙 일곱 줄). 판정(judge)과 화면 읽기(snapshot)가 이 함수 하나를 위에서 아래로 한 번만 읽는다.
// 몫이 이뤘는지는 시각으로 본다. 헛몫은 지문 때문에 열렸다가 이룬 지문으로 되돌려 할 일이 없어진 몫이다.
// 이룬 몫과 헛몫(닫힌 몫)은 이룬 지문(doneFp)과, 열린 몫은 몫의 지문과 지금 지문을 견준다. 재시도와 한 번 더는 그때의 지금 지문으로 돈다.
function timing(e, f, at) {
  const interval = DAYS[f] * DAY, stable = e.fpAt + 10 * MIN;
  const settling = {state:'waiting', reason:'SETTLING', nextAt:stable};
  // 1. 몫이 없으면 마지막 지문 변경 뒤 10분을 기다려 지금 시각으로 연다
  if (!e.slot) return at < stable ? settling : {open:at};
  const done = e.doneAt !== null && e.doneAt >= e.slot.at;
  const moot = !done && e.doneAt !== null && e.fp === e.doneFp && e.slot.at < e.doneAt + interval;
  const settled = done || moot;
  const due = (settled ? e.doneAt : e.slot.at) + interval;
  const changed = e.fp !== (settled ? e.doneFp : e.slot.fp);
  // 2. 지문이 바뀌었으면 앞선 실패나 멈춤보다 10분 안정을 먼저 기다린다. 닫힌 몫이면 보이는 때는 안정 뒤 5줄이 실제로 여는 때다
  //    (오늘 이룬 몫은 다음 날, 간격이 먼저 오면 간격). 판정은 이 때를 쓰지 않고 화면만 읽는다(GPT 화면 검수 GC2)
  if (changed && at < stable) return settled ? {...settling, nextAt:Math.max(stable, Math.min(due, nextDay(Math.max(e.slot.at,e.doneAt))))} : settling;
  // 3. 간격이 지났으면 간격의 새 몫을 연다
  if (at >= due) return {open:due + Math.floor((at - due) / interval) * interval};
  if (settled) {
    // 4. 닫힌 몫에서 지문이 그대로면 간격까지 쉰다. 헛몫은 늘 여기로 온다
    if (!changed) return {state:'idle', nextAt:due};
    // 5. 지문이 바뀌었으면 몫을 연 날과 이룬 날 가운데 늦은 날의 다음 날부터 지문의 새 몫을 연다
    const tomorrow = nextDay(Math.max(e.slot.at,e.doneAt));
    return at >= tomorrow ? {open:at} : {state:'idle', nextAt:Math.min(due,tomorrow)};
  }
  // 6. 열린 몫에서 지문이 바뀌면, 한 번도 넣지 못한 몫은 그 자리에서, 멈춘 몫은 몫을 연 날의 다음 날부터 새 몫으로 바꾼다
  const tomorrow = nextDay(e.slot.at);
  if (changed && (!e.tries || e.stopped && at >= tomorrow)) return {open:at};
  // 7. 그 밖은 열린 몫에 머문다. nextSlot은 이 몫이 멈춘 채로 다음 몫이 오는 때이고 화면이 보인다
  return {nextSlot:changed ? Math.min(due,Math.max(tomorrow,at)) : due};
}
function newSlot(e, at, today) {
  // 어제 열린 몫의 표를 오늘 쓴 경우, 새 몫도 오늘은 기다림을 건너뛰지 않는다.
  if (!e.nudgedFor || today >= nextDay(Math.max(e.nudgedFor.at,e.failedAt ?? 0,e.doneAt ?? 0)))
    e.nudgedFor = null;
  Object.assign(e,{slot:{fp:e.fp,at},tries:0,stopped:false,until:null,code:null,failedAt:null});
}
function canNudge(e, at) {
  if (e.nudgedFor && (sameSlot(e.nudgedFor,e.slot) || at < nextDay(e.slot.at))) return false;
  return e.failedAt !== null && (e.tries >= 3 || !e.stopped) &&
    ![...STOP,...LOGIN,'LIMIT'].includes(e.code);
}
function clearJob(e) {
  Object.assign(e,{taskId:null,runFp:null,startedAt:null});
}
// 두 창이 모두 20% 이상이어야 고르므로(choose) 낮은 창이 모두 다시 차는 때를 적는다. 남은 양을 모르는 창의 시각은 쓰지 않는다
function resetAt(q, at) {
  const resets = [q.weekly,q.session].filter(w => Number.isFinite(w?.left) && w.left < 20 && w.reset > at).map(w => w.reset);
  return resets.length ? Math.max(...resets) : null;
}
async function choose(quota, at, env) {
  let first;
  for (const provider of ['claude','codex']) {
    const q = await readQuota(quota,provider,at);
    const windows = [q.weekly,q.session];
    const reason = LOGIN.includes(q.reason) ? q.reason :
      windows.some(w => Number.isFinite(w?.left) && w.left < 20) ? 'LOW_QUOTA' :
      windows.some(w => !Number.isFinite(w?.left) || w.left > 100) ? 'UNKNOWN' :
      hasProxy(env) ? 'PROXY' : null;
    if (!reason) return {provider};
    first ??= {reason};
  }
  return first;
}

// office-competitors-store의 주소 열쇠와 같은 정규화. 비밀 주소와 이름은 장부에 복사하지 않는다.
function urlKey(url) {
  const u = validatePageUrl(url);
  u.pathname = u.pathname.replace(/\/+$/,'') || '/';
  return u.href;
}
function rivalTargets(rows) {
  const targets = new Map();
  for (const {name,url} of rows) {
    if (!url || targets.size >= 5) continue;
    let key;
    try { key = urlKey(url); } catch { key = null; }
    if (targets.has(key || url)) continue;
    targets.set(key || url,key ? {url,name:name || new URL(key).hostname.replace(/^www\./,'').split('.')[0].slice(0,80)} : null);
  }
  return targets;
}
async function syncRivals(rows, snapshot, act) {
  const targets = rivalTargets(rows);
  const wanted = new Map([...targets].filter(([,r]) => r && !privateUrl(r.url) && !privateText(r.name) && r.name.length <= 80));
  const list = await snapshot();
  const existing = new Map();
  for (const owner of list.rivals) {
    const key = owner.pages.length === 1 && urlKey(owner.pages[0].url);
    if (!wanted.has(key)) await act('owner-remove',{owner:owner.id});
    else existing.set(key,owner);
  }
  for (const [key,{url,name}] of wanted) {
    const owner = existing.get(key);
    try {
      if (!owner) await act('page-add',{url,name});
      else if (name !== owner.name) await act('owner-rename',{owner:owner.id,name});
    } catch (err) {
      if (!['SECRET_DETECTED','VALUE'].includes(err.code)) throw err;
      if (owner) await act('owner-remove',{owner:owner.id});
      wanted.delete(key);
    }
  }
  const check = await snapshot();
  if (check.rivals.length !== wanted.size || check.rivals.some(r =>
    r.pages.length !== 1 || wanted.get(urlKey(r.pages[0].url))?.name !== r.name)) throw fail('WRITE');
  return {skipped:targets.size - wanted.size,empty:!wanted.size};
}

function createSolioCollect({features, tasks, userData, io, now=Date.now, quota, localeCountry=()=>'',
  readCanon=require('./solio-canon.cjs').readCanonFile, env=process.env, changed=()=>{}}) {
  const store = features.store || createFeatureStore(userData,io);
  // late: 로그아웃이나 계정 전환으로 옛 로그인의 줄이 끊겨 적지 못한 시장 수요 결과(회원 → {id, code, at})
  const chains = new Map(), markets = new Map(), late = new Map();
  let closed = false;
  const current = a => !closed && features.isCurrent(a);
  async function check(a) {
    if (!current(a)) throw fail('AUTH_CHANGED');
    if (!await features.authorized(a)) throw fail('NOT_ALLOWED');
    if (!current(a)) throw fail('AUTH_CHANGED');
  }

  // store.line은 엔진 안에서 잡는다. 이 줄은 회원별 수집 장부만 직렬화한다.
  function line(a, work) {
    const member = a.synk_user_id;
    const next = (chains.get(member) || Promise.resolve()).then(async () => {
      await check(a);
      const dir = store.dir(member,'collect',SOLIO_DEPT_ID);
      let state;
      try { state = await store.readJson(path.join(dir,'list.json')); }
      catch (e) { if (e.code !== 'BROKEN') throw e; }
      if (!valid(state)) state = initial();
      let saved = JSON.stringify(state);
      const save = async () => {
        const value = JSON.stringify(state);
        if (value === saved) return;
        await check(a);
        await store.writeJson(dir,'list.json',state,() => current(a));
        saved = value;
        try { changed(); } catch {}
      };
      const result = await work(state,save);
      if (!current(a)) throw fail('AUTH_CHANGED');
      return result;
    }).catch(e => ({ok:false,code:e.code || 'STORAGE'}));
    chains.set(member,next);
    return next;
  }

  async function rows(a) {
    const result = await tasks.featureRows(a);
    if (!result?.ok) throw fail(result?.code || 'STORAGE');
    return result.tasks;
  }
  async function inspect(a,feature) {
    const r = await features.snapshot(a,{feature,departmentId:SOLIO_DEPT_ID});
    if (!r.ok || r.broken) throw fail(r.code || 'BROKEN');
    return r;
  }
  async function call(a,feature,action,args={},job={}) {
    await check(a);
    const live = () => current(a) && (action !== 'run' || markets.get(a.synk_user_id) === job.taskId);
    if (!live()) throw fail('AUTH_CHANGED');
    const r = await features.collectAct(a,{feature,action,args},{...job,current:live});
    if (!r?.ok) throw fail(r?.code || 'VALUE');
    return r;
  }
  async function setCountry(a,s,code) {
    if (!COUNTRIES.has(code)) throw fail('VALUE');
    await call(a,MARKET,'set-countries',{countries:[code]});
    s.seeded[MARKET] = true;
  }
  async function prepare(a,s,f,data,fp) {
    const e = s.engines[f];
    if (f === 'contests' && (!s.seeded[f] || e.code === 'NOT_CONFIGURED')) {
      if (!(await inspect(a,f)).list.sources.length) {
        if (s.seeded[f]) return 'NOT_CONFIGURED';
        await call(a,f,'preset-apply',{packId:'gov_startup'});
      }
      s.seeded[f] = true;
    } else if (f === MARKET && (!s.seeded[f] || ['NO_COUNTRY','NOT_CONFIGURED'].includes(e.code))) {
      const snap = await inspect(a,f);
      if (snap.countries.length) s.seeded[f] = true;
      else if (s.seeded[f]) return 'NO_COUNTRY';
      else {
        const code = typeof localeCountry === 'function' ? localeCountry() : localeCountry;
        if (!COUNTRIES.has(code)) return 'NO_COUNTRY';
        await setCountry(a,s,code);
      }
      if (snap.readerReady === false) return 'NOT_CONFIGURED';
    } else if (f === 'oss') {
      if (fp !== e.fp) await call(a,f,'about-save',data.about);
      else if (e.code === 'NO_ABOUT') return 'NO_ABOUT';
    } else if (f === 'competitors' && fp !== e.list.fp) {
      const {skipped,empty} = await syncRivals(data.rivals,async () => (await inspect(a,f)).list,
        (action,args) => call(a,f,action,args));
      e.list = {fp,syncedAt:now(),skipped};
      return empty ? 'NO_COMPETITOR_URL' : null;
    }
    if (f === 'competitors' && e.list.skipped && rivalTargets(data.rivals).size === e.list.skipped) return 'NO_COMPETITOR_URL';
    return null;
  }

  async function limitUntil(e, at) {
    return resetAt(await readQuota(quota,e.provider,at),at) || at + HOUR;
  }
  async function finish(e, code, at) {
    const fp = e.runFp;
    clearJob(e);
    if (code === 'AUTH_CHANGED') return;
    e.tries++;
    if (!code) {
      Object.assign(e,{doneAt:at,doneFp:fp,failedAt:null,code:null,until:null,stopped:false});
      return;
    }
    e.code = code;
    e.failedAt = at;
    e.stopped = STOP.includes(code) || e.tries >= 3;
    e.until = e.stopped ? null : code === 'LIMIT' ? await limitUntil(e,at) : at + (LOGIN.includes(code) ? 6 : 1) * HOUR;
  }
  // 행이 생기지 않은 거절은 시도 수에 들어가지 않는다. 번호를 적으며 쓴 표는 되돌리지 않는다.
  async function refused(s,e,code,at) {
    clearJob(e);
    if (['NOT_ALLOWED','AUTH_CHANGED'].includes(code)) return;
    if (code === 'NOTICE') {
      s.on = false;
      s.consent.hash = null;
      return;
    }
    if (e.stopped) return;
    e.failedAt = null;
    e.until = null;
    if (code === 'LIMIT') {
      e.code = 'LOW_QUOTA';
      e.until = await limitUntil(e,at);
    } else if (code === 'BUSY' || code === 'STORAGE_FULL') {
      e.code = 'BUSY';
      if (code === 'STORAGE_FULL') e.until = at + HOUR;
    } else if (Object.hasOwn(BLOCK,code)) e.code = BLOCK[code];
    else { e.code = code; e.stopped = true; }
  }

  async function settle(a,s,jobs,at) {
    for (const f of SUBSCRIPTIONS) {
      const e = s.engines[f];
      if (!e.taskId) continue;
      const row = jobs.find(t => t.id === e.taskId && t.feature === f && t.departmentId === SOLIO_DEPT_ID && t.trigger === 'collect');
      if (!row) { clearJob(e); continue; }
      if (row.status === 'queued' && !enabled(s)) {
        await check(a);
        const r = await tasks.cancelQueued(a,e.taskId);
        if (r.ok && r.cancelled) clearJob(e);
      } else if (['paused','terminal'].includes(row.status) && at - (row.updatedAt ?? e.startedAt) > 30 * MIN) {
        await check(a);
        if ((await tasks.action(a,e.taskId,'cancel')).ok) await finish(e,'STUCK',at);
      } else if (!ACTIVE.includes(row.status)) {
        // 다른 세션이 쥐었던 행(로그아웃 뒤 다시 로그인)은 업무 줄이 AUTH_CHANGED로 끊는다. 실패 표대로 세지 않고 다시 낸다
        const code = row.status === 'completed' ? row.featureCounted === true ? null : row.featureCode || 'UNREAD'
          : row.status === 'interrupted' ? row.reason === 'AUTH_CHANGED' ? 'AUTH_CHANGED' : 'CANCELLED' : row.reason || 'UNREAD';
        await finish(e,code,row.updatedAt ?? at);
      }
    }
    // 옛 로그인이 적지 못한 시장 결과는 같은 회원이 다시 판정할 때 적는다(실행이 로그아웃으로 끊겼으면 시도로 세지 않는다)
    const market = s.engines[MARKET], left = late.get(a.synk_user_id);
    if (left) late.delete(a.synk_user_id);
    if (left && market.taskId === left.id) await marketResult(s,market,left.code,left.at);
    else if (market.taskId && at - market.startedAt > 30 * MIN) {
      markets.delete(a.synk_user_id);
      await finish(market,'RESTART',at);
    }
  }

  // 통계 응답은 줄 밖에서 기다린다. 늦은 답은 같은 회원, 같은 업무 번호일 때만 적는다.
  async function marketResult(s,e,code,at) {
    if (['BUSY','NOT_ALLOWED','AUTH_CHANGED','NOTICE',...Object.keys(BLOCK)].includes(code)) await refused(s,e,code,at);
    else await finish(e,code,at);
  }
  function launchMarket(a,id) {
    const member = a.synk_user_id;
    markets.set(member,id);
    const complete = code => {
      const at = now();
      return line(a,async (s,save) => {
        const e = s.engines[MARKET];
        if (e.taskId !== id) return;
        await marketResult(s,e,code,at);
        await save();
      }).then(r => { if (r?.ok === false && r.code === 'AUTH_CHANGED') late.set(member,{id,code,at}); });
    };
    void call(a,MARKET,'run',{},{taskId:id}).then(() => complete(null),err => complete(err.code || 'UNREAD'))
      .finally(() => { if (markets.get(member) === id) markets.delete(member); });
  }

  async function start(a,s,save,f,provider,extra) {
    const e = s.engines[f];
    if (!enabled(s)) throw fail('NOT_ALLOWED');
    if (extra) e.nudgedFor = {...e.slot};
    Object.assign(e,{taskId:randomUUID(),runFp:e.fp,startedAt:now(),provider});
    await save();
    if (f === MARKET) { launchMarket(a,e.taskId); return; }
    const args = f === 'competitors' ? {} : f === 'oss' ? {provider,confirm:true} : {provider};
    try {
      await call(a,f,f === 'competitors' ? 'read' : 'scan',args,{taskId:e.taskId,provider});
    } catch (err) {
      await refused(s,e,err.code || 'VALUE',now());
      await save();
      if (['NOT_ALLOWED','AUTH_CHANGED'].includes(err.code)) throw err;
    }
  }

  async function judge(a,s,save,mode) {
    const at = now();
    const tracked = SUBSCRIPTIONS.some(f => s.engines[f].taskId);
    const jobs = tracked || enabled(s) ? await rows(a) : [];
    await settle(a,s,jobs,at);
    await save();
    if (!enabled(s)) return {ok:true};

    const data = inputs(await readCanon(userData,a.synk_user_id));
    let busy = jobs.some(t => liveRead(t,SOLIO_DEPT_ID) || t.trigger === 'collect' && ACTIVE.includes(t.status) ||
      t.status === 'queued' && t.trigger !== 'weekly');
    let choice;
    for (const f of [MARKET,...SUBSCRIPTIONS]) {
      if (!enabled(s)) break;
      const e = s.engines[f];
      if (e.taskId) continue;
      const fp = data.fp(f);
      let block = data.missing(f);
      if (fp !== null && (!block || f === 'competitors')) {
        try { block = await prepare(a,s,f,data,fp) || block; }
        catch (err) {
          if (['AUTH_CHANGED','NOT_ALLOWED'].includes(err.code)) throw err;
          block = 'NOT_CONFIGURED';
          // 준비를 마치지 못한 지문은 다음 판정에서 다시 맞춘다.
          if (!e.stopped && e.failedAt === null) e.code = block;
          continue;
        }
      }
      if (e.fp !== fp) { e.fp = fp; e.fpAt = at; }
      if (block) {
        if (!e.stopped && e.failedAt === null) e.code = block;
        continue;
      }
      if (e.failedAt === null && !e.stopped && BLOCKED.has(e.code)) e.code = null;
      if (mode === 'on' || mode === 'country') continue;
      const plan = timing(e,f,at);
      if (plan.state) continue;
      if (plan.open != null) newSlot(e,plan.open,at);
      const held = e.stopped || e.until > at;
      const extra = held && mode === 'nudge' && canNudge(e,at);
      if (held && !extra) continue;
      if (f === MARKET) {
        if (!markets.has(a.synk_user_id)) await start(a,s,save,f,null,extra);
        continue;
      }
      if (!busy) choice ??= await choose(quota,at,env);
      if (busy || choice.reason) {
        if (!held) Object.assign(e,{code:busy ? 'BUSY' : choice.reason,failedAt:null,until:null});
        continue;
      }
      busy = true;
      await start(a,s,save,f,choice.provider,extra);
    }
    await save();
    return {ok:true};
  }

  function act(a,action,args={}) {
    if (!['on','off','country','nudge'].includes(action)) return Promise.resolve({ok:false,code:'VALUE'});
    if ((action !== 'nudge' || args?.accountKey !== undefined) && args?.accountKey !== a.synk_user_id)
      return Promise.resolve({ok:false,code:'AUTH_CHANGED'});
    return line(a,async (s,save) => {
      if (action === 'on') {
        s.on = true;
        s.consent = {at:now(),fields:[...SENT_FIELDS],hash:consentHash};
      } else if (action === 'off') s.on = false;
      else if (action === 'country') {
        if (!enabled(s)) throw fail('NOT_ALLOWED');
        await setCountry(a,s,args.code);
      }
      await save();
      return judge(a,s,save,action);
    });
  }

  function snapshot(a) {
    return line(a,async (s,save) => {
      const on = enabled(s), at = now();
      const off = !matches(s) && (s.on || s.consent.at !== null) ? 'CONSENT_CHANGED' : 'OFF';
      const jobs = on && SUBSCRIPTIONS.some(f => s.engines[f].taskId) ? await rows(a) : [];
      // 끝난 수집 업무를 다음 판정(2분 뒤)까지 「모으는 중」으로 두지 않는다. 판정과 같은 거두기만 하고 새 업무는 내지 않는다
      const ended = on && SUBSCRIPTIONS.some(f => {
        const id = s.engines[f].taskId, row = id ? jobs.find(t => t.id === id) : null;
        return !!id && (!row || !ACTIVE.includes(row.status));
      });
      if (ended) { await settle(a,s,jobs,at); await save(); }
      // 정본에 필요한 칸이 비었으면 앞선 실패보다 그것을 먼저 알린다. 판정도 그동안 이 엔진을 내지 않는다
      let data = null;
      if (on) { try { data = inputs(await readCanon(userData,a.synk_user_id)); } catch { data = null; } }
      const provider = {last:null,reason:null};
      let latest = -1;
      const engines = [];
      for (const feature of COLLECT_FEATURES) {
        const e = s.engines[feature];
        const last = Math.max(e.startedAt ?? -1,e.doneAt ?? -1,e.failedAt ?? -1);
        if (e.provider && (!provider.last || last > latest)) { latest = last; provider.last = e.provider; }
        const note = e.list?.skipped ? '넣지 못한 곳 ' + e.list.skipped + '곳' : null;
        const item = (state,reason=null,nextAt=null) => ({feature,state,reason,lastDoneAt:e.doneAt,nextAt,note});
        const miss = data ? data.missing(feature) : null;
        if (!on) engines.push(item('off',off));
        else if (e.taskId) {
          const row = jobs.find(t => t.id === e.taskId);
          engines.push(item(row?.status === 'queued' ? 'queued' : 'running'));
        } else if (miss) engines.push(item('blocked',miss));
        else if (!e.stopped && e.failedAt === null && BLOCKED.has(e.code)) engines.push(item('blocked',e.code));
        else if (e.fp === null) engines.push(item('blocked','NO_CANON'));
        else {
          // 판정과 같은 timing()과 canNudge()로 짓는다. 다음 판정 전에 고친 정본은 방금 고친 것으로 보고, 장부에는 쓰지 않는다
          const fp = data ? data.fp(feature) : e.fp;
          const plan = timing(fp === e.fp || fp === null ? e : {...e,fp,fpAt:at},feature,at);
          if (plan.state) engines.push(item(plan.state,plan.reason,plan.nextAt));
          // 멈춘 엔진은 오늘 점검이 실제로 한 번 더 넣을 수 있을 때만 다음 때를 비운다. 화면은 그때만 「누르면 한 번 더」라고 말한다
          else if (plan.open == null && e.stopped)
            engines.push(item('failed',e.code,STOP.includes(e.code) || canNudge(e,at) ? null : plan.nextSlot));
          else if (plan.open == null && e.failedAt !== null) engines.push(item('failed',e.code,e.until));
          else {
            // 새 몫이 열릴 차례면 다음 판정까지 기다림으로 보인다(앞 몫의 실패 까닭은 끝난 일이다)
            const reason = plan.open != null ? 'BUSY' : e.code || 'BUSY';
            if (QUOTA.includes(reason)) provider.reason ??= reason;
            let nextAt = plan.open != null ? null : e.until;
            if (reason === 'LOW_QUOTA' && !nextAt) nextAt = resetAt(await readQuota(quota,'claude',at),at);
            engines.push(item('waiting',reason,nextAt));
          }
        }
      }
      return {ok:true,on,consent:{needed:!matches(s),fields:[...SENT_FIELDS]},provider,engines};
    });
  }
  return {snapshot,act,tick:a => line(a,(s,save) => judge(a,s,save,'tick')),close(){closed = true;}};
}

module.exports = {createSolioCollect,SENT_FIELDS};
