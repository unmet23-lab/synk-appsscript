'use strict';
// 저장소의 원클릭, 정본, 부서 업무 시험과 같은 가상 회원·임시 저장소·고정 응답을 쓴다.
// 운영 PC 경로, 구독, 메일, 외부 공고 사이트를 연결하지 않는다.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const {setTimeout: sleep} = require('node:timers/promises');
const {createSolioBizplan} = require('../../../../desktop/src/solio-bizplan.cjs');
const {createSolioCanon} = require('../../../../desktop/src/solio-canon.cjs');
const {createOfficeFeatures} = require('../../../../desktop/src/office-features.cjs');
const {enabled} = require('../../../../desktop/src/office-task-runtime.cjs');
const {dueNow} = require('../../../../desktop/src/office-feature-auto-reply.cjs');
const {candidateOf} = require('../../../../desktop/src/office-feature-contests.cjs');

const day0 = Date.parse('2026-12-14T09:00:00+09:00');
const day7 = day0 + 7 * 86400000;
const read = async file => (await fs.readFile(file, 'utf8')).replaceAll('\r\n', '\n');
const ok = v => { assert.equal(v.ok, true, v.code || v.notice?.code); return v; };
const rows = md => md.split('\n').filter(l => l.startsWith('|')).map(l => l.split('|').slice(1,-1).map(v => v.trim()));
const account = {synk_user_id: '11111111-1111-4111-8111-111111111111', sessionGeneration: 1};

// solio-bizplan.test.cjs의 가상 서버 규격. 점수와 의견은 시험용으로만 채우고 결과로 쓰지 않는다.
async function loadPlan(userData, file) {
  let starts = 0, turns = 0;
  const server = {
    status: async () => ({ready: true, maxChars: 50000}),
    start: async () => { starts++; return {ticket: 'local-test'}; },
    async turn(_, prompt, schema) {
      turns++;
      const p = schema.properties;
      if (p.notes) return {value: {notes: []}};
      if (p.items) return {value: {items: []}};
      const scores = p.scores.items.properties.crit.enum.map(crit =>
        ({crit, score: 1, strong: false, why: '시험용 응답', para: 0, quote: ''}));
      return {value: {scores, reacts: [], line: '시험용 응답'}};
    },
    finish: async () => ({counted: true})
  };
  const svc = createSolioBizplan({userData, server, current: () => account, pick: async () => [file]});
  assert.equal(ok(await svc.act(account, 'pick')).ask, 'consent');
  const {pending} = ok(await svc.snapshot(account));
  assert.equal(pending.dataSignature, 'none');
  assert.deepEqual([starts, turns], [0, 0]);
  ok(await svc.act(account, 'consent', {dataSignature: pending.dataSignature}));
  const until = Date.now() + 60000;
  while (Date.now() < until) {
    const v = ok(await svc.snapshot(account));
    if (!v.busy) {
      assert.equal(v.view.read?.status, 'ok', JSON.stringify(v.notice));
      assert.equal(starts, 1);
      assert.ok(turns > 0);
      return;
    }
    await sleep(20);
  }
  assert.fail('계획서 읽기 시간 초과');
}

function canonAt(userData, at, target) {
  return createSolioCanon({userData, now: () => at, saveFile: async () => target,
    getAuthState: () => ({signedIn: true, sessionGeneration: 1, account})});
}

async function setup(t, name) {
  const dir = path.join(__dirname, '..', name);
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'solio-rehearsal-'));
  t.after(() => fs.rm(root, {recursive: true, force: true, maxRetries: 3, retryDelay: 100}));
  const userData = path.join(root, 'local');
  const file = path.join(root, '사업계획서.md');
  await fs.copyFile(path.join(dir, '사업계획서.md'), file);
  const card = await read(path.join(dir, '업무카드.md'));
  const plan = await read(file);
  const target = path.join(root, '정본.md');
  await loadPlan(userData, file);
  const c = canonAt(userData, day0, target);
  const {sessionStamp, expectedVersion, bizplanAvailable} = ok(await c.snapshot());
  assert.equal(bizplanAvailable, true);
  assert.equal(expectedVersion, 0);
  const imported = ok(await c.importBizplan({mode: 'fill-empty', expectedVersion, sessionStamp}));
  assert.equal(imported.imported.source, 'oneclick');
  assert.equal(imported.changed.length, 8);
  const {identity, essence, audience, taste} = imported.canon;
  const line = key => plan.split('\n').find(l => l.startsWith(key + ': ')).slice(key.length + 2);
  assert.deepEqual([identity.brandName, identity.oneLiner, identity.industry, essence.products,
    essence.differentiators, essence.pricing, audience.targetCustomers, taste.voiceTone],
    [plan.split('\n')[0].slice(2), ...['사업 소개','업종','상품','차별점','가격 정책','핵심 고객','말투'].map(line)]);
  const field = key => rows(card).find(r => r[0] === key)[1];
  const manual = {identity: {stage: 'operating'}, essence: {problem: field('해결하는 문제'), solution: field('해법')}};
  const {canon} = ok(await c.save({canon: manual, expectedVersion: imported.canon.version, sessionStamp}));
  assert.equal(canon.version, 2);
  ok(await c.exportMarkdown({sessionStamp}));
  const exported = await read(target);
  assert.equal(exported, await read(path.join(dir, '정본.md')));
  const reopen = async () => {
    const fresh = canonAt(userData, day7, target);
    const saved = ok(await fresh.snapshot());
    assert.deepEqual(saved.canon, canon);
    assert.equal(saved.expectedVersion, 2);
  };
  t.diagnostic(name + ' / 계획서 읽기, ' + imported.changed.length + '칸 가져오기, 수동 3칸, 정본 대조');
  return {card, userData, reopen, canon, dir};
}

function room(userData, at, feature, adapters) {
  const dept = feature === 'auto-reply' ? {id:'mkt001', name:'마케팅부'} : {id:'plan01', name:'기획부'};
  const context = {feature, departmentId: dept.id};
  const f = createOfficeFeatures({userData, now: () => at, departments: async () => [dept],
    tasks: {featureRows: async () => ({ok:true, tasks:[]})}, ...adapters});
  return {
    snapshot: async () => ok(await f.snapshot(account, context)),
    act: (action, args = {}) => f.act(account, {...context, action, args})
  };
}

test('부서 업무의 실행 조건을 일반 설치판과 구분한다', () => {
  const host = {platform:'win32', clientId:'platform', smoke:false};
  assert.equal(enabled({...host, packaged:true, mode:'production'}), false);
  assert.equal(enabled({...host, packaged:false, mode:'development'}), true);
});

// 서버 심사 없이 직접 입력한 경우에도 같은 정본 파일을 받아야 한다.
for (const name of ['꽃집','소기업']) test(name + ' / 설치판 정본 내보내기와 직접 입력을 비교한다', async t => {
  const {userData, dir, canon, reopen} = await setup(t, name);
  await reopen();
  const separate = path.join(path.dirname(userData), 'manual');
  const file = path.join(separate, '직접입력.md');
  const manual = canonAt(separate, day0, file);
  const {sessionStamp, expectedVersion, bizplanAvailable} = ok(await manual.snapshot());
  assert.equal(bizplanAvailable, false);
  const {identity, essence, audience, taste} = canon;
  ok(await manual.save({sessionStamp, expectedVersion, canon:{identity, essence, audience, taste}}));
  const resumed = canonAt(separate, day7, file);
  const saved = ok(await resumed.snapshot());
  assert.equal(saved.expectedVersion, 1);
  assert.equal(saved.bizplanAvailable, false);
  ok(await resumed.exportMarkdown({sessionStamp:saved.sessionStamp}));
  assert.equal(await read(file), await read(path.join(dir, '정본.md')));
});

test('꽃집 / 약속 경고를 확인하고 수정한 뒤 7일 후 다른 문의로 재사용한다', async t => {
  const {card, userData, reopen, canon} = await setup(t, '꽃집');
  const rules = card.split('\n').filter(l => l.startsWith('> ')).map(l => l.slice(2));
  assert.equal(rules.length, 3);
  const text = key => card.split('\n').find(l => l.startsWith('- ' + key + ' / ')).split(' / ')[1];
  const mail = {on:false, intervalMinutes:60, tone:'polite_warm', signature:canon.identity.brandName, rules};
  const signed = key => text(key) + '\n\n' + mail.signature;
  let prompt;
  function open(at, answer) {
    prompt = '';
    return room(userData, at, 'auto-reply', {replyTurn: async value => {
      prompt = value;
      return {reply: text(answer)};
    }});
  }
  async function draft(r, key) {
    const incomingText = text(key);
    const {draft} = ok(await r.act('draft-create', {channel:'mail', sender:'가상 문의', incomingText}));
    assert.equal(draft.status, 'pending');
    for (const field of [incomingText, ...rules]) assert.ok(prompt.includes(field), field);
    assert.ok(!prompt.includes(canon.essence.pricing));
    assert.equal((await r.snapshot()).pendingCount, 1);
    return draft;
  }
  async function confirm(r, d, answer) {
    assert.equal(d.safetyWarning, false);
    assert.equal(d.replyText, signed(answer));
    const checked = ok(await r.act('draft-status', {draftId:d.id, status:'approved'})).draft;
    assert.equal(checked.status, 'approved');
    assert.equal((await r.snapshot()).pendingCount, 0);
  }
  const first = open(day0, '오류 예시 A');
  ok(await first.act('mail-settings', mail));
  const a = await draft(first, '문의 A');
  assert.equal(a.safetyWarning, true);
  assert.equal(a.replyText, signed('오류 예시 A'));
  const fixed = ok(await first.act('draft-edit', {draftId:a.id, replyText:signed('검토본 A')})).draft;
  assert.equal(fixed.edited, true);
  assert.match(fixed.replyText, /예산/);
  await confirm(first, fixed, '검토본 A');

  await reopen();
  const week = open(day7, '검토본 B');
  const saved = await week.snapshot();
  assert.deepEqual(saved.list.mail, {...mail, autoSend:false});
  assert.equal(saved.mailConnected, false);
  assert.equal(dueNow({...saved.list, checked:saved.lastCheckedAt}, 'mail', day7), false);
  assert.equal(saved.drafts.length, 1);
  assert.equal(saved.drafts[0].status, 'approved');
  assert.equal(saved.drafts[0].replyText, signed('검토본 A'));
  const b = await draft(week, '문의 B');
  assert.doesNotMatch(prompt, /분홍/);
  assert.match(b.replyText, /매장.*몇 시/);
  assert.doesNotMatch(b.replyText, /분홍|6시/);
  await confirm(week, b, '검토본 B');
  const end = await week.snapshot();
  assert.deepEqual(end.drafts.map(d => d.status), ['approved','approved']);
  assert.deepEqual(end.drafts.map(d => d.at), [day7, day0]);
  assert.equal(end.lastCheckedAt.mail, null);
  t.diagnostic('꽃집 / 경고 1건 수정, 보관 2건, 메일 미연결, 발송 없음');
});

// 표를 RSS로 바꿔 앱의 실제 파서에 넣는다. 공고 제목·날짜·대상은 카드 한 곳에서 관리한다.
const feed = 'https://funding.example.org/rss';
function notices(card) {
  const records = rows(card).filter(r => r.length === 4 && /^[A-E]$/.test(r[0])).map(([key,title,deadline,summary]) => {
    assert.doesNotMatch(title + summary, /[<&]/);
    const url = 'https://funding.example.org/notice/' + key;
    return [key, {id:candidateOf({url,title}).id, title, deadline, url, summary}];
  });
  assert.deepEqual(records.map(([key]) => key), ['A','B','C','D','E']);
  return Object.fromEntries(records);
}

function offlineSurvey(userData, at, data, down = false) {
  const available = Object.values(data).filter(n => at >= day7 || n.id !== data.E.id);
  const rss = '<rss><channel>' + available.map(n =>
    '<item><title>' + n.title + '</title><link>' + n.url + '</link><deadline>' + n.deadline +
    '</deadline><description>' + n.summary + '</description></item>').join('') + '</channel></rss>';
  const fetcher = {read: async url => {
    const detail = available.find(n => n.url === url);
    if (down || (!detail && url !== feed)) return {status:'error'};
    return {status:'ok', finalUrl:url, text:detail ? detail.summary : rss};
  }};
  // 추천 판단은 고정 응답이다. C를 일부러 넣어 지역이 안 맞는 추천을 사람이 거르는 과정을 시험한다.
  const capture = {};
  const contestsTurn = async (prompt, schema) => {
    capture.prompt = prompt;
    capture.ids = schema.properties.picks.items.properties.id.enum;
    const pick = (key, checklist) => ({id:data[key].id, why:'포장 시제품 또는 금형 제작비와 관련됩니다.',
      fit:70, eligibility:[data[key].summary], checklist, pros:[], cons:['원문 대조 필요']});
    const picks = at === day0 ? [pick('A',['견적서','도면']), pick('C',['금형 견적서'])]
      : [pick('E',['공장등록증','금형 견적서'])];
    return {picks};
  };
  return {...room(userData, at, 'contests', {fetcher, contestsTurn}), capture};
}

test('소기업 / 공고 마감과 숨김을 반영하고 7일 후 새 공고의 증빙을 확인한다', async t => {
  const {card, userData, reopen, canon} = await setup(t, '소기업');
  const data = notices(card);
  async function scan(r, candidates, picked, at) {
    const result = ok(await r.act('scan'));
    assert.equal(result.candidates, candidates.length);
    assert.equal(result.picks, picked.length);
    assert.deepEqual(r.capture.ids.slice().sort(), candidates.map(k => data[k].id).sort());
    for (const value of [canon.identity.industry, canon.essence.products, canon.audience.targetCustomers,
      canon.essence.differentiators, ...candidates.map(k => data[k].title)]) {
      assert.ok(r.capture.prompt.includes(value), value);
    }
    const {read, unseen} = await r.snapshot();
    assert.equal(unseen, true);
    assert.equal(read.at, at);
    assert.equal(read.level, 2);
    assert.deepEqual(read.picks.map(({title,deadline,url}) => [title, deadline, url]),
      picked.map(k => [data[k].title, data[k].deadline, data[k].url]));
    const contestId = data[picked[0]].id;
    const {draft} = ok(await r.act('prepare', {readId:read.id, contestId}));
    assert.equal(draft.deadline, data[picked[0]].deadline);
    assert.match(draft.text, /공고 원문을 먼저 확인/);
    assert.match(draft.text, at === day0 ? /도면/ : /공장등록증/);
    ok(await r.act('seen', {readId:read.id}));
    assert.equal((await r.snapshot()).unseen, false);
    return read.id;
  }
  const first = offlineSurvey(userData, day0, data);
  assert.equal((await first.act('scan')).code, 'NO_SOURCES');
  ok(await first.act('source-add', {url:feed, label:'가상 공고'}));
  ok(await first.act('level', {level:2}));
  const original = await first.snapshot();
  assert.deepEqual(original.list.about, {work:'',target:'',strength:''});
  assert.equal(original.list.effective.target, canon.audience.targetCustomers);
  const id = await scan(first, ['A','B','C'], ['A','C'], day0);
  ok(await first.act('hide', {contestId:data.C.id}));
  assert.equal((await first.snapshot()).read.picks.find(p => p.id === data.C.id).hidden, true);

  await reopen();
  const week = offlineSurvey(userData, day7, data);
  const saved = await week.snapshot();
  assert.equal(saved.read.id, id);
  assert.equal(saved.unseen, false);
  assert.deepEqual(saved.list.sources, original.list.sources);
  assert.deepEqual(saved.list.hidden, [data.C.id]);
  assert.deepEqual(saved.list.effective, original.list.effective);
  const second = await scan(week, ['B','E'], ['E'], day7);
  assert.notEqual(second, id);
  // 추가 읽기 실패를 0건으로 오인하지 않는다.
  const offline = offlineSurvey(userData, day7 + 60000, data, true);
  assert.equal((await offline.act('scan')).code, 'SOURCES_FAILED');
  const failure = await offline.snapshot();
  assert.equal(failure.last.reason, 'SOURCES_FAILED');
  assert.equal(failure.read.id, second);
  assert.equal(offline.capture.prompt, undefined);
  t.diagnostic('소기업 / 첫날 4 → 후보 3 → 고정 추천 2 → 직접 제외 1, 7일 뒤 5 → 후보 2 → 고정 추천 1, 출처 실패 시 앞 결과 유지');
});

// 사업 점검에서 읽는 배송 조건은 자동 답장 비서의 주의사항과 별도다.
for (const name of ['꽃집','소기업']) test(name + ' / 사업 점검 전용 버튼으로 실제 연락문 파일을 두 번 만든다', async t => {
  const {createOps} = require('../../../../desktop/src/solio-ops-host.cjs');
  const {userData, canon, reopen} = await setup(t, name);
  const dir = path.join(__dirname, '..', name);
  const folder = path.join(path.dirname(userData), '업무');
  await fs.mkdir(folder);
  const csv = path.join(folder, '문의.csv');
  const first = await read(path.join(dir, '첫날', '문의.csv'));
  const next = await read(path.join(dir, '7일뒤', '문의.csv'));
  assert.equal(first.split('\n')[0], next.split('\n')[0]);
  await fs.writeFile(csv, first);
  const policy = path.join(folder, '가게정보.csv');
  const shop = name === '꽃집';
  const terms = shop && await read(path.join(dir, '첫날', '가게정보.csv'));
  if (shop) await fs.writeFile(policy, terms);
  const auth = () => ({signedIn:true, account, sessionGeneration:1});
  let last;
  function service(day) {
    const c = canonAt(userData, day === 14 ? day0 : day7);
    const api = createOps({userData, getAuthState:auth, now:() => new Date(2026,11,day,9),
      pick: async () => ({path:folder, online:false}),
      readApp: async () => ({plan:await c.snapshot()}),
      open: async p => {last = p; return ''; }});
    const call = async (action, data, args) => ok(action ? await api.run({action, revision:data.revision, ...args})
      : await api.snapshot()).data;
    call.expectStale = async data => {
      last = null;
      const before = await fs.readdir(folder);
      const result = await api.run({action:'runRecipe', revision:data.revision, id:data.recipes[0].id});
      assert.equal(result.code, 'STALE');
      assert.equal(last, null);
      assert.deepEqual(await fs.readdir(folder), before);
    };
    return call;
  }
  const button = name === '꽃집' ? '꽃다발 문의 확인' : '시제품 문의 확인';
  async function output(call, data, when, customer) {
    const leads = data.cards.filter(c => c.kind === 'lead' && c.canExport);
    assert.equal(leads.length, 1, JSON.stringify(data.notices));
    const [lead] = leads;
    assert.ok(lead.draft.includes(canon.identity.brandName));
    assert.ok(lead.draft.includes(customer));
    assert.doesNotMatch(lead.draft, /연습나/);
    assert.equal(data.asOf, when === '첫날' ? '2026-12-14' : '2026-12-21');
    assert.equal(data.recipes.length, 1);
    assert.equal(data.recipes[0].name, button);
    last = null;
    const done = await call('runRecipe', data, {id:data.recipes[0].id});
    assert.match(done.message, /1건을 .*저장했습니다/);
    assert.equal(path.dirname(last), folder);
    assert.deepEqual(await fs.readdir(last), ['연락문.txt']);
    const text = await read(path.join(last, '연락문.txt'));
    assert.equal(text, lead.draft);
    assert.equal(text.trimEnd(), (await read(path.join(dir, when, '연락문.txt'))).trimEnd());
    const body = text.split('\n').slice(1).join(' ');
    if (shop && when === '첫날') {
      assert.match(body, /예산.*할인.*확인/);
      assert.doesNotMatch(body, /수령 날짜|수령 시간|할인해 드리|확정/);
    } else if (shop) {
      assert.match(body, /매장 수령만 가능합니다.*직접 들르실/);
      assert.doesNotMatch(body, /배송비|배송이 가능|예산/);
    } else if (when === '첫날') {
      assert.match(body, /상자 규격.*희망 일정/);
      assert.doesNotMatch(body, /수량/);
    } else {
      assert.match(body, /도면.*버전.*기존 합의.*별도 견적/);
      assert.doesNotMatch(body, /수량|확정/);
    }
    return {done, id:lead.id, path:last, text};
  }
  const start = service(14);
  let data = await start('connect', await start());
  data = await start('saveRecipe', data, {name:button, kinds:['lead']});
  const a = await output(start, data, '첫날', '연습가');
  // 가상 문의에서 검토 연습을 끝냄. 발송은 하지 않는다.
  const closed = await start('choose', a.done, {id:a.id, choice:'handled'});
  assert.equal(await read(csv), first);
  await reopen();
  const week = service(21);
  await week.expectStale(closed);
  const restored = await week();
  assert.deepEqual(restored.recipes, closed.recipes);
  assert.ok(!restored.cards.some(c => c.kind === 'lead' && c.canExport));
  const combined = first.trimEnd() + '\n' + next.slice(next.indexOf('\n') + 1);
  await fs.writeFile(csv, combined);
  await week.expectStale(restored);
  if (shop) {
    const before = await week();
    assert.equal(await read(policy), terms);
    // 임시 폴더에서만 배송 기준을 빼 본다. 변경 전 초안을 그대로 저장하지 않는다.
    await fs.writeFile(policy, terms.split('\n')[0] + '\n');
    await week.expectStale(before);
    const missing = await week();
    const fallback = missing.cards.find(c => c.kind === 'lead' && c.canExport).draft;
    assert.match(fallback, /배송이 가능한지와 배송비를 확인/);
    assert.doesNotMatch(fallback, /매장 수령만/);
    await fs.writeFile(policy, terms);
    await week.expectStale(missing);
  }
  const b = await output(week, await week(), '7일뒤', '연습다');
  assert.notEqual(a.path, b.path);
  assert.equal(await read(path.join(a.path,'연락문.txt')), a.text);
  assert.doesNotMatch(b.text, /연습가|연습나/);
  assert.equal(await read(csv), combined);
  const removed = await week('removeRecipe', b.done, {id:b.done.recipes[0].id});
  assert.deepEqual(removed.recipes, []);
  assert.equal((await week('disconnect', removed)).source, '');
  assert.equal(await read(csv), combined);
  assert.equal(await read(path.join(b.path,'연락문.txt')), b.text);
  if (shop) assert.equal(await read(policy), terms);
  t.diagnostic(name + ' / 같은 버튼, 다른 문의, 원본과 첫 결과 보존, 시험 연결 해제');
});
