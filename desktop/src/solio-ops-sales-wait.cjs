'use strict';

const { whenKo, spanKo } = require('./solio-when-text.cjs');
const clock = s => /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(s);
const padTime = s => /^\d:\d\d$/.test(s) ? '0' + s : s;
function normalizeTimes(row) {
  const copy = { ...row, 시작: padTime(row.시작), 종료: padTime(row.종료) };
  if (row.응답기한) copy.응답기한 = row.응답기한.slice(0, 11) + padTime(row.응답기한.slice(11));
  return copy;
}
const validWindow = (r, date) => date(r.날짜) && clock(r.시작) && clock(r.종료) && r.시작 < r.종료;
const active = r => ['연락', '입금대기'].includes(r.상태);
const booked = r => ['입금완료', '확정'].includes(r.상태);
const phases = ['contact', 'hold', 'next', 'closed'];

function waiting(g, ctx, { date, short, positive, hash }) {
  const slot = g.취소자리?.length && normalizeTimes(g.취소자리[0]);
  if (!slot || !validWindow(slot, date) || !['취소', '입금대기', '확정', '마감'].includes(slot.상태)) {
    return { error: '취소자리의 번호, 날짜, 시작과 종료 시각, 상태를 확인하세요.' };
  }
  const start = slot.날짜 + ' ' + slot.시작;
  const when = start + '~' + slot.종료;
  const stop = detail => ({ title: '다음 안내를 멈췄습니다', detail: when + '\n' + detail, blocked: true });
  if (slot.상태 !== '취소') return stop('자리 상태가 ' + slot.상태 + '입니다.');
  const local = padTime(ctx.nowHHmm);
  const now = ctx.today + ' ' + (clock(local) ? local : '23:59');
  if (start <= now) return stop(!clock(local) ? '현재 시각을 확인하세요.' : '시작 시각이 지났습니다.');
  if (!g.대기자?.length) return stop(ctx.tables.대기자 ? '등록한 대기자가 없습니다.' : '사업자료.xlsx의 대기자 시트에 명단을 적어 주세요.');
  const queue = g.대기자.map(normalizeTimes).sort((a, b) => +a.순서 - +b.순서);
  const people = new Set();
  for (const [i, r] of queue.entries()) {
    if (!short(r.고객) || !positive(r.순서) || !validWindow(r, date) ||
        !['대기', '연락', '입금대기', '거절', '확정', '입금완료'].includes(r.상태) ||
        !['예', '아니오', ''].includes(r.동의 || '') || (r.응답기한 && (r.응답기한.length !== 16 ||
          !date(r.응답기한.slice(0, 10)) || r.응답기한[10] !== ' ' || !clock(r.응답기한.slice(11))))) {
      return stop('대기번호 ' + r.대기번호 + '의 순서, 시각, 기한과 상태를 확인하세요.');
    }
    if (people.has(r.고객) || queue[i - 1]?.순서 === r.순서) return stop('고객 또는 대기 순서가 겹칩니다.');
    people.add(r.고객);
  }
  if (queue.some(booked)) return stop('이미 예약 확정 또는 입금 완료 기록이 있습니다.');
  if (queue.filter(active).length > 1) return stop('이미 연락한 사람이 여러 명입니다. 예약 여부를 확인하세요.');

  // 상태에는 고객 정보 대신 해당 자리와 명단의 지문, 현재 위치만 남긴다.
  const key = 'sales_wait_' + hash(g.ref);
  const signature = hash(slot, queue);
  const state = ctx.state?.[key];
  if (state && (state.signature !== signature || !phases.includes(state.phase) ||
      !Number.isInteger(state.index) || state.index < 0 || state.index > queue.length)) {
    return { validUntil: start, title: '대기 명단을 다시 확인하세요', detail: when + '\n이전 확인 후 자료가 달라졌습니다. 기존 연락과 입금 여부를 원본에 반영한 뒤 이어 가세요.',
      choices: [{ id: 'reset', label: '최신 명단과 예약 확인 후 다시 읽기', key, value: null }] };
  }
  if (state?.phase === 'closed') return stop('직접 확인한 입금 또는 예약이 있습니다.');
  const from = state?.index || 0;
  const current = queue.findIndex((r, i) => i >= from && active(r));
  const eligible = r => r.상태 === '대기' && r.동의 === '예' && r.날짜 === slot.날짜 &&
    r.시작 <= slot.시작 && r.종료 >= slot.종료;
  const index = current >= 0 ? current : queue.findIndex((r, i) => i >= from && eligible(r));
  if (index < 0) return stop('시간과 연락 동의가 일치하는 다음 대기자가 없습니다.');
  const r = queue[index];
  const phase = state && state.phase !== 'next' ? state.phase :
    r.상태 === '연락' ? 'contact' : r.상태 === '입금대기' ? 'hold' : 'ready';
  const choice = (id, label, next) => ({ id, label, key,
    value: { signature, index: next === 'next' ? index + 1 : index, phase: next } });
  const expired = r.응답기한 && r.응답기한 <= now;
  // 호스트가 저장 직전에 이 시각만 다시 대조한다. 분이 바뀌어도 판단이 그대로면 유효하다.
  const validUntil = r.응답기한 && !expired && r.응답기한 < start ? r.응답기한 : start;
  const detail = [when, '대기 ' + r.순서 + '번 ' + r.고객 + '님', r.응답기한 && '응답 기한 ' + r.응답기한].filter(Boolean);
  if (phase === 'ready' && !expired) {
    const until = r.응답기한 && r.응답기한 < start ? r.응답기한 : '', deadline = until ? whenKo(until.slice(0, 10), until.slice(11)) + '까지 ' : '';
    return { validUntil, title: r.고객 + '님에게 빈자리 안내', detail: detail.join('\n') + '\n직접 보낸 뒤 연락을 기록하세요.',
      draft: r.고객 + '님, 안녕하세요. 기다리시던 자리가 났습니다. ' + spanKo(slot.날짜, slot.시작, slot.종료) + '입니다. 원하시면 ' + deadline +
        '답장해 주세요. 예약이 확정되면 다시 안내드리겠습니다.',
      choices: [choice('contact', '직접 연락했어요', 'contact'), choice('skip', '이번 순서 넘기기', 'next')] };
  }
  const hold = phase === 'hold';
  detail.push(hold ? '예약금이 들어왔는지 확인할 때까지 다음 연락을 보류합니다.' :
    expired ? '기한이 지났습니다. 응답과 입금 여부를 확인하세요.' : '답장을 기다리는 동안 다음 연락을 보류합니다.');
  const choices = [];
  if (phase !== 'ready') {
    if (!hold) choices.push(choice('hold', '예약금 기다리기', 'hold'));
    choices.push(choice('paid', '예약금 입금 확인', 'closed'), choice('booked', '예약 확정 확인', 'closed'),
      choice('declined', '거절 확인 후 넘기기', 'next'));
  }
  if (expired) choices.push(choice('expired', '기한 경과와 미입금 확인 후 넘기기', 'next'));
  else choices.push(choice('skip', '예약과 입금이 없어 넘기기', 'next'));
  return { validUntil, title: r.고객 + '님 ' + (hold ? '예약금 확인' : expired ? '기한 경과' : '응답 대기'), detail: detail.join('\n'), choices };
}

module.exports = { waiting };
