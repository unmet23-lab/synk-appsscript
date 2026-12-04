// 내용이 엔진 약속을 지키는지 본다. 문제 목록을 돌려준다(빈 배열이면 통과).
// 시험(tests/campus-cafe.test.mjs)과 화면 시작 때 함께 쓴다.
import { CONTENT } from './cafe-content.mjs';

// 화면 글에 쓰지 않는 문장 부호와, 함께 쓰는 글꼴에 없어 혼자 다른 모양으로 나오는 로마자(é 같은 글자)
export const FORBIDDEN_MARKS = /[·—–ㆍ・À-ÖØ-öø-ɏ]/;

/** 내용 안의 모든 글을 [경로, 글]로 모은다. */
export function allStrings(node, path = 'content', out = []) {
  if (typeof node === 'string') out.push([path, node]);
  else if (Array.isArray(node)) node.forEach((x, i) => allStrings(x, `${path}[${i}]`, out));
  else if (node && typeof node === 'object') for (const [k, v] of Object.entries(node)) allStrings(v, `${path}.${k}`, out);
  return out;
}

const startsAnswer = (chunks, answer) => answer.every((c, i) => chunks[i] === c);

export function validateContent(content = CONTENT) {
  const errs = [];
  const people = content.people;
  const stepIds = new Set();
  const trailOk = (k) => {
    const [head] = k.split('.');
    return /^[a-z]+\.[a-z0-9]+$/i.test(k) && (head === 'cafe' || !!people[head]);
  };

  for (const [p, text] of allStrings(content)) if (FORBIDDEN_MARKS.test(text)) errs.push(`${p}: 금지 글자`);
  for (const k of ['defaultReask', 'idleLine', 'idleLineAfter']) if (!content[k]?.ko || !content[k]?.en) errs.push(`${k}: 한국어와 뜻이 함께 있어야 함`);

  const checkStep = (st, where) => {
    if (stepIds.has(st.id)) errs.push(`${where}: 차례 id 겹침 ${st.id}`);
    stepIds.add(st.id);
    if (!['pick', 'build', 'taste'].includes(st.type)) errs.push(`${where}: 종류 ${st.type}`);
    if (st.type !== 'taste' && !content.families[st.family]) errs.push(`${where}: 묶음 ${st.family}`);
    if (!st.line || (Array.isArray(st.line) && st.line.some((v, i) => v.if && i === st.line.length - 1))) errs.push(`${where}: 줄(마지막 판은 조건 없이)`);
    if (!st.task) errs.push(`${where}: 할 일`);
    if (st.type === 'pick') {
      if (st.options.length !== 3) errs.push(`${where}: 고르기 보기는 셋`);
      const oks = st.options.filter((o) => o.ok);
      if (oks.length !== 1) errs.push(`${where}: 정답 하나`);
      for (const o of st.options) if (!o.ok && (!o.react || !o.coach)) errs.push(`${where}: 오답 반응과 코치`);
      if (!st.key?.length || !oks[0] || !st.key.every((k) => oks[0].ko.includes(k))) errs.push(`${where}: 열쇠 조각이 정답에 없음`);
      if (st.options.filter((o) => !o.ok).some((o) => st.key?.every((k) => o.ko.includes(k)) && o.ko === oks[0]?.ko)) errs.push(`${where}: 오답이 정답과 같음`);
    }
    if (st.type === 'taste') {
      if (!(st.options.length >= 2)) errs.push(`${where}: 취향 보기`);
      for (const o of st.options) {
        if (!o.set || !Object.keys(o.set).length) errs.push(`${where}: 취향 흔적`);
        for (const k of Object.keys(o.set || {})) if (!trailOk(k)) errs.push(`${where}: 흔적 열쇠 ${k}`);
      }
    }
    if (st.type === 'build') {
      if (new Set(st.chunks).size !== st.chunks.length) errs.push(`${where}: 덩어리 겹침`);
      if (st.chunks.length < 4 || st.chunks.length > 6) errs.push(`${where}: 덩어리 수`);
      for (const ans of st.answers) {
        if (!ans.every((c) => st.chunks.includes(c))) errs.push(`${where}: 정답을 덩어리로 못 만듦`);
        // 엔진은 같은 덩어리를 두 번 낸 답을 받지 않는다
        if (new Set(ans).size !== ans.length) errs.push(`${where}: 정답에 같은 덩어리가 두 번`);
        if (startsAnswer(st.chunks, ans)) errs.push(`${where}: 덩어리가 정답 차례로 놓임`);
      }
      for (const m of st.misses || []) if (st.answers.some((ans) => ans.includes(m.has))) errs.push(`${where}: 오답 덩어리가 정답에 있음`);
      if (!st.model) errs.push(`${where}: 모범 없음`);
      if (!st.key?.length || !st.key.every((k) => st.model?.ko.includes(k))) errs.push(`${where}: 열쇠 조각이 모범에 없음`);
    }
    if (st.type !== 'taste' && !st.moveOn) errs.push(`${where}: 넘어갈 때 줄`);
  };

  content.days.forEach((d, i) => {
    const where = `${i + 1}일째`;
    if (d.n !== i + 1) errs.push(`${where}: n`);
    if (d.offer.menu.length !== 4 || d.offer.promos.length !== 3) errs.push(`${where}: 보기 수`);
    if (!d.offer.menu.includes(d.fit.menu)) errs.push(`${where}: 맞는 메뉴가 보기 밖`);
    if (!d.offer.promos.includes(d.fit.promo)) errs.push(`${where}: 맞는 홍보가 보기 밖`);
    if ((d.unavailable || []).includes(d.fit.menu)) errs.push(`${where}: 맞는 메뉴를 못 만듦`);
    for (const m of d.offer.menu) if (!content.menu[m]) errs.push(`${where}: 메뉴 ${m}`);
    for (const p of d.offer.promos) if (!content.promos[p]) errs.push(`${where}: 홍보 ${p}`);
    let key = 0;
    for (const v of d.visits) for (const c of typeof v === 'string' ? [v] : v.pair) {
      key += 1;
      if (!content.convs[c]) errs.push(`${where}: 대화 ${c}`);
      else if (typeof v !== 'string' && !content.convs[c].pairHint) errs.push(`${where}: 두 손님 단서 ${c}`);
    }
    if (d.special ? key !== 2 : key < 2 || key > 3) errs.push(`${where}: 핵심 손님 수 ${key}`);
    if (d.afterHours && content.convs[d.afterHours]?.setting !== 'after') errs.push(`${where}: 마감 뒤 ${d.afterHours}`);
    if (d.writing && !content.writing[d.writing]) errs.push(`${where}: 쓰기 ${d.writing}`);
    if ((d.reviews || []).filter((r) => !r.if).length < 2) errs.push(`${where}: 조건 없는 후기 둘`);
    if (!(d.overheard || []).some((o) => !o.if)) errs.push(`${where}: 조건 없는 들린 말`);
    for (const r of d.reviews || []) if (r.who && !people[r.who]) errs.push(`${where}: 후기 사람 ${r.who}`);
    if (d.bonus && !people[d.bonus.who]) errs.push(`${where}: 덤 단골 ${d.bonus.who}`);
    if (!d.ledger) errs.push(`${where}: 장부 한 줄`);
  });

  for (const [id, c] of Object.entries(content.convs)) {
    if (!people[c.who]) errs.push(`${id}: 사람 ${c.who}`);
    if (!c.steps.length || c.steps.every((st) => st.if)) errs.push(`${id}: 차례 없음`);
    c.steps.forEach((st) => checkStep(st, `${id}/${st.id}`));
    for (const n of c.remember || []) if (!n.id.startsWith(`${c.who}.`)) errs.push(`${id}: 쪽지 ${n.id}는 사람 이름으로 시작`);
    if (!Number.isFinite(c.order) || c.order < 0) errs.push(`${id}: 주문 값`);
    // 손님이 음료를 고르는 대화는 고른 음료 값대로 셈한다(보기의 order가 없으면 대화의 order)
    for (const st of c.steps) {
      if (st.type !== 'taste') continue;
      for (const o of st.options) {
        if (o.order !== undefined && (!Number.isFinite(o.order) || o.order < 0)) errs.push(`${id}/${st.id}: 보기 주문 값`);
        for (const v of Object.values(o.set || {})) {
          const item = typeof v === 'string' ? content.menu[v] : null;
          if (item && (o.order ?? c.order) !== item.price) errs.push(`${id}/${st.id}: ${v} 값 ${item.price}원과 주문 값이 다름`);
        }
      }
    }
  }
  for (const r of content.returnSteps) {
    if (!content.families[r.family]) errs.push(`다시 올 말 ${r.step.id}: 묶음 ${r.family}`);
    if (!content.convs[r.host]) errs.push(`다시 올 말 ${r.step.id}: 받는 대화 ${r.host}`);
    if (r.step.type !== 'pick') errs.push(`다시 올 말 ${r.step.id}: 고르기만`);
    checkStep({ ...r.step, family: r.family }, `다시 올 말 ${r.step.id}`);
  }

  for (const [id, w] of Object.entries(content.writing)) {
    for (const [k, b] of Object.entries(w.blanks)) {
      const where = `쓰기 ${id}.${k}`;
      if (!w.lines.some((line) => line.ko.some((seg) => typeof seg === 'object' && seg.blank === k))) errs.push(`${where}: 글에 빈칸 없음`);
      if (!b.task) errs.push(`${where}: 할 일`);
      if (b.taste) {
        if (!(b.options?.length >= 2)) errs.push(`${where}: 취향 보기`);
        if (!b.options?.some((o) => !o.if)) errs.push(`${where}: 조건 없는 보기 하나`);
        for (const o of b.options || []) for (const key of Object.keys(o.set || {})) if (!trailOk(key)) errs.push(`${where}: 흔적 열쇠 ${key}`);
        continue;
      }
      if (!content.families[b.family]) errs.push(`${where}: 묶음`);
      for (const ans of b.answers) {
        if (!ans.every((c) => b.chunks.includes(c))) errs.push(`${where}: 정답을 덩어리로 못 만듦`);
        if (startsAnswer(b.chunks, ans)) errs.push(`${where}: 덩어리가 정답 차례로 놓임`);
      }
      for (const m of b.misses || []) if (b.answers.some((ans) => ans.includes(m.has))) errs.push(`${where}: 오답 덩어리가 정답에 있음`);
      if (!b.model || !b.key?.every((key) => b.model.ko.includes(key))) errs.push(`${where}: 모범과 열쇠`);
    }
  }

  for (const [slot, def] of Object.entries(content.shop.slots)) {
    if (def.options.filter((o) => o.start).length !== 1) errs.push(`꾸미기 ${slot}: 처음 물건 하나`);
    for (const o of def.options) if (!o.start && !(o.price >= 40000 && o.price <= 90000)) errs.push(`꾸미기 ${o.id}: 값 4만~9만`);
  }
  return errs;
}
