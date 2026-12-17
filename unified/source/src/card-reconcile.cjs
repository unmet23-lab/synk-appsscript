'use strict';

const {currencyDigits} = require('./card-currency.cjs');

const merchantKey = value => String(value ?? '').normalize('NFKC').trim().replace(/\s+/g, ' ').toUpperCase();

function addToGroup(groups, key, row) {
  const group = groups.get(key);
  if (group) group.push(row);
  else groups.set(key, [row]);
}

function groupBy(rows, key) {
  const groups = new Map();
  for (const row of rows) addToGroup(groups, key(row), row);
  return groups;
}

function scaleFor(currency) {
  const digits = currencyDigits(currency);
  if (digits == null) throw new Error('통화를 확인해 주세요.');
  return 10 ** digits;
}

function minorUnits(amount, currency) {
  const scale = scaleFor(currency);
  const units = Math.round(amount * scale);
  if (!Number.isSafeInteger(units) || units <= 0 || units / scale !== amount) {
    throw new Error('통화의 최소 단위로 표시할 수 있는 양수 금액이 필요합니다.');
  }
  return units;
}

function dateIsValid(date) {
  if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
  const time = Date.parse(date + 'T00:00:00Z');
  return Number.isFinite(time) && new Date(time).toISOString().startsWith(date + 'T');
}

function bankNamespace(a, b) {
  if (a.scope && b.scope) return a.scope === b.scope ? 'same' : 'different';
  return a.file && a.file === b.file ? 'same' : 'unknown';
}

const statementSheet = row => JSON.stringify([row.file, row.sheet]);

// 승인번호가 같을 때 한 시트에 실재하는 매입 건수까지만 인정한다.
function mostCompleteStatement(sameId, rowKey = row => row.units) {
  const batches = [...groupBy(sameId, statementSheet).values()];
  const largest = batches.reduce((best, batch) => batch.length > best.length ? batch : best);
  const quantities = groupBy(largest, rowKey);
  for (const batch of batches) {
    for (const [key, rows] of groupBy(batch, rowKey)) {
      if ((quantities.get(key)?.length ?? 0) < rows.length) return null;
    }
  }
  return new Set(largest);
}

function collectEvidence(input, source, customerEvidence) {
  const records = input.map(row => {
    const merchant = merchantKey(row.merchant);
    if (!merchant || !dateIsValid(row.date) || !['charge', 'refund'].includes(row.kind) ||
        (row.originalDate && (!dateIsValid(row.originalDate) || row.originalDate > row.date))) {
      throw new Error('거래 종류, 가맹점 또는 거래일을 확인해 주세요.');
    }
    return {...row, merchant, units: minorUnits(row.amount, row.currency), uncertain: false, used: false};
  });
  // 가맹점 발행 영수증만 표시 이름을 보완한다. 은행 행의 ID는 발급 범위 안에서만 의미가 있다.
  const signature = (row, amount) => JSON.stringify([row.date, row.merchant, row.currency, row.kind, amount,
    row.originalDate || '', row.reference || '', source === 'statement' ? row.service || '' : '',
    customerEvidence ? row.occurredAt || '' : '']);
  const copies = new Set();
  const issuerId = row => JSON.stringify([source === 'receipt' ? 'merchant' : row.scope ? 'scope' : 'file',
    source === 'receipt' ? row.merchant : row.scope || row.file, row.id]);
  const identifiable = records.filter(row => row.id && (source === 'receipt' || row.scope || row.file));
  for (const sameId of groupBy(identifiable, issuerId).values()) {
    const services = new Set(sameId.map(row => String(row.service ?? '').trim()).filter(Boolean));
    const issuerStatement = source === 'statement' && sameId[0].scope &&
      sameId.every(row => row.file && row.sheet != null);
    if (issuerStatement && sameId.every(row => row.kind === 'refund')) {
      // 한 원본 시트의 매입은 각각 보존한다. 다른 시트는 내용과 건수가 통째로 겹쳐야 사본이다.
      const retained = mostCompleteStatement(sameId, row => signature(row, row.units));
      if (retained) sameId.filter(row => !retained.has(row)).forEach(row => copies.add(row));
      else sameId.forEach(row => { row.uncertain = true; });
      continue;
    }
    const signatures = sameId.map(row => signature(row, row.units));
    if (new Set(signatures).size > 1 || services.size > 1) {
      sameId.forEach(row => { row.uncertain = true; });
    } else if (source === 'receipt') {
      const original = sameId.find(row => !row.candidateOnly) || sameId[0];
      if (services.size) original.service = [...services][0];
      sameId.filter(row => row !== original).forEach(row => copies.add(row));
    } else if (issuerStatement) {
      const retained = mostCompleteStatement(sameId);
      if (retained) sameId.filter(row => !retained.has(row)).forEach(row => copies.add(row));
      else sameId.forEach(row => { row.uncertain = true; });
    }
  }
  const rows = records.filter(row => !copies.has(row));
  if (source === 'statement') {
    // 거래 ID가 겹친 미상 출처의 청구는 금액만 달라도 다른 거래로 단정할 수 없다.
    const charges = rows.filter(row => row.kind === 'charge' && row.id);
    const sameId = row => JSON.stringify([row.merchant, row.currency, row.date, row.id]);
    for (const peers of groupBy(charges, sameId).values()) {
      if (peers.every(row => row.scope) || peers.every(row => row.file && row.file === peers[0].file)) continue;
      for (const row of peers) {
        if (peers.some(other => other !== row && bankNamespace(row, other) === 'unknown')) row.uncertain = true;
      }
    }
  }
  // 명세의 중복은 청구의 영수증 또는 환불의 원주문을 확인한 뒤 판정한다.
  if (source === 'receipt') markPossibleDuplicates(rows, source);
  return {rows, duplicates: copies.size};
}

function markPossibleDuplicates(rows, source, {refundMatches, verifiedCharges} = {}) {
  const context = row => JSON.stringify(source === 'statement' && row.kind === 'refund' ?
    [row.merchant, row.currency, row.kind] : [row.merchant, row.currency, row.kind, row.date, row.units]);
  for (const peers of groupBy(rows, context).values()) {
    for (const [index, row] of peers.entries()) {
      for (const other of peers.slice(index + 1)) {
        if (verifiedCharges?.has(row) && verifiedCharges.has(other) && row.reference !== other.reference) {
          // 발급 범위를 구별할 수 없는 같은 은행 거래 ID는 주문번호가 달라도 충돌로 남긴다.
          if (!row.id || row.id !== other.id || bankNamespace(row, other) === 'different') continue;
        }
        if (source === 'statement' && row.kind === 'refund') {
          const first = refundMatches.get(row), second = refundMatches.get(other);
          if (first.owner && second.owner && first.owner !== second.owner) {
            if (first.byReference && second.byReference) continue;
            // 같은 원본 시트에 따로 매입된 환불만 원거래일로 구별한다.
            if (row.originalDate && other.originalDate && row.originalDate !== other.originalDate &&
                row.file && row.file === other.file && row.sheet != null && row.sheet === other.sheet) continue;
          }
          const sharedOrder = first.matches.some(item => second.matches.includes(item));
          const sharedOrigin = sharedOrder || (row.reference && row.reference === other.reference) ||
            (row.originalDate && row.originalDate === other.originalDate);
          // 미상 발급처의 상충 기록은 같은 주문을 가리키고 환불일 또는 ID가 겹치면 금액이 달라도 후보로 남긴다.
          const conflictingRefund = sharedOrigin && bankNamespace(row, other) === 'unknown' &&
            (row.date === other.date || (row.id && row.id === other.id));
          if ((row.date !== other.date || row.units !== other.units) && !conflictingRefund) continue;
        }
        if (source === 'receipt') {
          if ((row.id && other.id) || (row.reference && other.reference && row.reference !== other.reference) ||
              (row.originalDate && other.originalDate && row.originalDate !== other.originalDate)) continue;
        } else if (row.scope && other.scope) {
          if (row.scope !== other.scope || (row.id && other.id &&
              (row.id !== other.id || (row.file && other.file && row.sheet != null && other.sheet != null)))) continue;
        } else if (row.file && row.file === other.file && row.id && other.id && row.id !== other.id) continue;
        row.uncertain = other.uncertain = true;
      }
    }
  }
}

function claim(expected, source) {
  if (!dateIsValid(expected.date) || (expected.refundSince && !dateIsValid(expected.refundSince)) ||
      !expected.merchants?.length || !expected.merchants.every(merchant => merchantKey(merchant))) {
    throw new Error('대조 기준의 가맹점 또는 날짜를 확인해 주세요.');
  }
  minorUnits(expected.amount, expected.currency);
  if (expected.refundExpected != null) minorUnits(expected.refundExpected, expected.currency);
  return {
    ...expected, source, aliases: new Set(expected.merchants.map(merchantKey)),
    references: new Set(expected.reference ? [expected.reference] : []),
    issueSet: new Set(), refunds: [], notices: [], uncertainRefund: false
  };
}

function merchantMatches(item, row) {
  return item.currency === row.currency && item.aliases.has(row.merchant);
}

const merchantCurrencyKey = (merchant, currency) => JSON.stringify([merchant, currency]);

function indexClaims(items) {
  const index = new Map();
  for (const item of items) {
    for (const alias of item.aliases) {
      const key = merchantCurrencyKey(alias, item.currency);
      let group = index.get(key);
      if (!group) {
        group = {items: [], byReference: new Map(), byDay: new Map()};
        index.set(key, group);
      }
      group.items.push(item);
      addToGroup(group.byDay, item.date, item);
      for (const reference of item.references) addToGroup(group.byReference, reference, item);
    }
  }
  return index;
}

// 가맹점과 통화는 항상 같아야 한다. 주문 식별자가 없으면 같은 원거래일까지만 잇는다.
function chargeCandidates(index, row) {
  const group = index.get(merchantCurrencyKey(row.merchant, row.currency));
  if (!group) return [];
  if (row.reference) {
    const exact = (group.byReference.get(row.reference) || []).filter(item =>
      item.date <= row.date && (!row.originalDate || item.date === row.originalDate));
    if (exact.length) return exact;
  }
  const day = group.byDay.get(row.originalDate || row.date) || [];
  return row.reference ? day.filter(item => !item.references.size) : day;
}

function chargeProposals(index, rows, checkStatementDuplicates = false) {
  const candidates = new Map();
  const possibleByRow = new Map();
  const unattached = [];
  for (const row of rows) {
    possibleByRow.set(row, chargeCandidates(index, row));
  }
  if (checkStatementDuplicates) {
    const verifiedCharges = new Set();
    for (const [row, matches] of possibleByRow) {
      if (!row.reference || row.uncertain || row.candidateOnly || matches.length !== 1) continue;
      const [owner] = matches;
      if (!owner.candidateOnly && owner.receipt?.reference === row.reference) verifiedCharges.add(row);
    }
    markPossibleDuplicates([...possibleByRow.keys()], 'statement', {verifiedCharges});
  }
  for (const [row, matches] of possibleByRow) {
    if (!matches.length && !row.uncertain) unattached.push(row);
    for (const item of matches) {
      if (!candidates.has(item)) candidates.set(item, []);
      candidates.get(item).push({row, unique: matches.length === 1 && !row.uncertain});
    }
  }
  return {candidates, possibleByRow, unattached};
}

function uniqueCharge(matches) {
  return matches.length === 1 && matches[0].unique ? matches[0].row : null;
}

function purchaseIsVerified(item, row, customerEvidence) {
  if (!customerEvidence || (row.reference && item.references.has(row.reference))) return true;
  const receipt = item.receipt;
  return Boolean(receipt?.occurredAt && receipt.occurredAt === row.occurredAt && receipt.units === row.units);
}

function attachCharges(index, rows, field, customerEvidence = false) {
  const {candidates, possibleByRow, unattached} = chargeProposals(index, rows, field === 'charge');
  for (const [item, matches] of candidates) {
    const row = uniqueCharge(matches);
    if (!row) {
      item.issueSet.add(field === 'receipt' ? '영수증을 한 거래로 특정할 수 없음' : '카드 청구를 한 거래로 특정할 수 없음');
      if (field === 'receipt') item.uncertainReceipt = true;
      if (field === 'charge') {
        // 금액이 한 번씩만 나타나는 쌍도 후보로만 보인다. 차액과 환불 확인에는 쓰지 않는다.
        const basis = item.receipt?.amount ?? item.amount;
        const sameAmount = matches.filter(({row}) => row.amount === basis);
        if (sameAmount.length === 1) {
          const {row} = sameAmount[0];
          const owners = possibleByRow.get(row).filter(owner => (owner.receipt?.amount ?? owner.amount) === basis);
          if (!row.uncertain && owners.length === 1) item.candidateCharge = row;
        }
      }
      continue;
    }
    if (field === 'charge' && !purchaseIsVerified(item, row, customerEvidence)) {
      item.candidateCharge = row;
      item.issueSet.add('영수증과 카드 청구가 같은 주문인지 확인 필요');
      continue;
    }
    if (row.candidateOnly || item.candidateOnly) {
      if (field === 'receipt') {
        item.candidateReceipt = row;
        item.issueSet.add('영수증과 장부가 같은 주문인지 확인 필요');
      } else {
        item.candidateCharge = row;
        item.issueSet.add('원본의 거래일과 가맹점 확인 필요');
      }
      continue;
    }
    item[field] = row;
    if (field === 'receipt' && row.reference) item.references.add(row.reference);
    row.used = true;
  }
  return {unattached, possibleByRow};
}

// 환불 뒤에 발생한 청구는 그 환불과 원청구의 연결을 입증하거나 뒤집을 수 없다.
function purchaseHistory(possibleByRow, charges, customerEvidence) {
  const periods = new Map();
  const timestamp = charge => charge.occurredAt || charge.date;
  const byTime = (a, b) => timestamp(a) < timestamp(b) ? -1 : timestamp(a) > timestamp(b) ? 1 : 0;
  const timeline = charges.sort(byTime);
  const history = new Map();
  let indexedThrough = 0;
  return refund => {
    const cutoff = refund.occurredAt || refund.date + 'T24';
    let end = 0, high = timeline.length;
    while (end < high) {
      const middle = Math.floor((end + high) / 2);
      if (timestamp(timeline[middle]) <= cutoff) end = middle + 1;
      else high = middle;
    }
    if (periods.has(end)) return periods.get(end);
    // 환불 시점까지의 후보만 읽는다. 다음 환불은 이미 읽은 위치부터 이어 간다.
    for (; indexedThrough < end; indexedThrough++) {
      const row = timeline[indexedThrough];
      const owners = possibleByRow.get(row);
      for (const item of owners) {
        const entry = history.get(item);
        if (entry) {
          if (entry.secondIndex === Infinity) entry.secondIndex = indexedThrough;
        } else {
          const verified = owners.length === 1 && !row.uncertain && !row.candidateOnly &&
            !item.candidateOnly && purchaseIsVerified(item, row, customerEvidence);
          history.set(item, {firstIndex: indexedThrough, secondIndex: Infinity, confirmedCharge: verified ? row : null});
        }
      }
    }
    const rows = timeline.slice(0, end);
    const chargeFor = item => {
      const entry = history.get(item);
      // undefined는 아직 후보가 없는 경우, null은 후보가 있어도 확정할 수 없는 경우다.
      if (!entry || entry.firstIndex >= end) return undefined;
      return entry.secondIndex < end ? null : entry.confirmedCharge;
    };
    const period = {rows, chargeFor, customerEvidence};
    // 같은 날 시각이 다른 환불도 있으므로 최근 결과만 재사용한다.
    if (periods.size >= 16) periods.delete(periods.keys().next().value);
    periods.set(end, period);
    return period;
  };
}

function refundCandidates(index, row, purchases, requiresCardCharge) {
  const group = index.get(merchantCurrencyKey(row.merchant, row.currency));
  const possible = group ? group.items.filter(item => item.date <= row.date) : [];
  const bankIdMatches = charge => charge && charge.id === row.reference && bankNamespace(row, charge) === 'same';
  const bankReferenceMatches = charge => charge && (bankIdMatches(charge) || charge.reference === row.reference);
  const linked = possible.filter(item => row.reference && (item.references.has(row.reference) ||
    (requiresCardCharge && bankReferenceMatches(purchases.chargeFor(item)))));
  const originalDateMatches = (item, purchase) => {
    if (!row.originalDate) return false;
    if (!purchase) return row.originalDate === item.date;
    if (purchase.originalDate) return row.originalDate === purchase.originalDate;
    if (row.originalDate === purchase.date) return true;
    // 원거래일을 생략한 매입 명세는 같은 주문번호로 연결된 구매 영수증보다 늦게 잡힐 수 있다.
    const receipt = item.receipt;
    return receipt?.reference && purchase.reference === receipt.reference &&
      (receipt.originalDate || receipt.date) === row.originalDate;
  };
  const sameDate = possible.filter(item => originalDateMatches(item, requiresCardCharge && purchases.chargeFor(item)));
  const conflictingDate = row.originalDate && linked.some(item => !sameDate.includes(item));
  let matches = conflictingDate ? [...new Set([...linked, ...sameDate])] : (linked.length ? linked : sameDate);
  let uncertain = row.uncertain || Boolean(row.reference && !linked.length) || Boolean(conflictingDate);
  if (!linked.length && !sameDate.length) {
    // 상점과 액수만 같은 환불은 어느 주문의 환불인지 확인할 수 없다.
    matches = possible.filter(item => item.refundExpected != null && !row.originalDate && !row.reference);
    uncertain = true;
  }
  if (row.originalDate && !linked.length) {
    const sameDayCharges = purchases.rows.filter(charge =>
      matches.some(item => merchantMatches(item, charge) && originalDateMatches(item, charge)));
    if (requiresCardCharge && purchases.customerEvidence && sameDayCharges.some(charge =>
      charge.date === row.date && (!charge.occurredAt || !row.occurredAt || charge.occurredAt >= row.occurredAt))) uncertain = true;
    if (requiresCardCharge && (sameDayCharges.length !== 1 || purchases.chargeFor(matches[0]) !== sameDayCharges[0])) uncertain = true;
    if (matches.some(item => item.uncertainReceipt || purchases.chargeFor(item) === null) || sameDayCharges.length > 1 ||
        sameDayCharges.some(charge => charge.uncertain)) uncertain = true;
  }
  if (requiresCardCharge && row.reference && matches.length === 1) {
    const [item] = matches;
    // 참조가 같은 날의 다른 청구까지 가리키면 그 주문이 장부에서 빠져 있어도 보류한다.
    const purchase = purchases.chargeFor(item);
    const hasLocalPurchaseId = bankIdMatches(purchase);
    const potentialReference = charge => bankReferenceMatches(charge) ||
      (!hasLocalPurchaseId && charge.id === row.reference && bankNamespace(row, charge) === 'unknown');
    if (purchases.rows.some(charge => merchantMatches(item, charge) && potentialReference(charge) &&
        (charge.uncertain || charge !== purchase))) uncertain = true;
  }
  if (requiresCardCharge && matches.some(item => row.scope && purchases.chargeFor(item)?.scope &&
      row.scope !== purchases.chargeFor(item).scope)) uncertain = true;
  if (requiresCardCharge && purchases.customerEvidence && matches.some(item => !purchases.chargeFor(item) ||
      (row.occurredAt && item.receipt?.occurredAt > row.occurredAt))) uncertain = true;
  if (requiresCardCharge && row.occurredAt && matches.some(item => item.charge?.occurredAt > row.occurredAt)) uncertain = true;
  if (matches.some(item => item.refundSince && row.date < item.refundSince)) uncertain = true;
  const owner = matches.length === 1 && !uncertain && !row.candidateOnly && !matches[0].candidateOnly ? matches[0] : null;
  return {matches, owner, byReference: linked.length === 1};
}

function attachRefunds(index, evidence, purchasesAt, field) {
  const candidates = new Map();
  for (const row of evidence.rows.filter(entry => entry.kind === 'refund')) {
    candidates.set(row, refundCandidates(index, row, purchasesAt(row), field === 'refunds'));
  }
  if (field === 'refunds') {
    markPossibleDuplicates([...candidates.keys()], 'statement', {refundMatches:candidates});
  }
  for (const [row, {matches, owner, byReference}] of candidates) {
    if (owner && !row.uncertain) {
      owner[field].push(row);
      row.byReference = byReference;
      row.used = true;
    } else {
      for (const item of matches) {
        item.issueSet.add(field === 'refunds' ? '환불 명세의 원거래 또는 중복 여부 확인 필요' : '환불 영수증의 원거래 또는 중복 여부 확인 필요');
        if (field === 'refunds') item.uncertainRefund = true;
        if (field === 'notices') item.uncertainNotice = true;
      }
    }
  }
}

function sumUnits(rows) {
  if (!rows.length) return null;
  const sum = rows.reduce((total, row) => total + row.units, 0);
  if (!Number.isSafeInteger(sum)) throw new Error('합산 가능한 금액을 넘었습니다.');
  return sum;
}

function summarize(item, customerEvidence) {
  const scale = scaleFor(item.currency);
  const expectedUnits = minorUnits(item.amount, item.currency);
  const notice = sumUnits(item.notices);
  const incompleteNotices = item.refundExpected == null && item.uncertainNotice;
  const completeNoticeTotal = incompleteNotices ? null : notice;
  const expectedRefund = item.refundExpected != null ? minorUnits(item.refundExpected, item.currency) : completeNoticeTotal;
  const refunds = sumUnits(item.refunds);
  const charge = item.charge?.units ?? null;
  const receipt = item.receipt?.units ?? null;
  const candidateBasis = item.receipt?.units ?? expectedUnits;
  const money = value => value == null ? null : value / scale;
  let refundStatus = '대상 아님';
  if (item.uncertainRefund || incompleteNotices) refundStatus = '확인 필요';
  else if (refunds != null) {
    if (expectedRefund == null) refundStatus = '환불액 확인';
    else if (refunds === expectedRefund) refundStatus = '반영';
    else refundStatus = refunds < expectedRefund ? '부분 반영' : '초과 반영';
  } else if (expectedRefund != null) refundStatus = '미확인';
  if (charge == null) item.issueSet.add('카드 청구액 미확인');
  if (charge != null && charge !== expectedUnits) item.issueSet.add('카드 청구액과 기준액이 다름');
  if (receipt != null && receipt !== expectedUnits) item.issueSet.add('영수증과 장부 금액이 다름');
  if (item.refundExpected != null && notice != null && notice !== expectedRefund) item.issueSet.add('환불 영수증과 장부의 환불 예정액이 다름');
  return {
    label: item.label, date: item.date, currency: item.currency, source: item.source,
    ...(customerEvidence && {
      receiptOccurredAt: (item.receipt || item.candidateReceipt)?.occurredAt ?? null,
      chargeOccurredAt: item.charge?.occurredAt ?? null,
      candidateChargeOccurredAt: item.candidateCharge?.occurredAt ?? null
    }),
    candidateOnly: Boolean(item.candidateOnly), candidateReceiptAmount: item.candidateReceipt?.amount ?? null,
    expectedAmount: item.amount, receiptAmount: money(receipt), chargeAmount: money(charge),
    candidateChargeAmount: item.candidateCharge?.amount ?? null,
    candidateChargeDifference: item.candidateCharge ? money(item.candidateCharge.units - candidateBasis) : null,
    chargeDifference: charge == null ? null : money(charge - expectedUnits),
    receiptDifference: charge == null || receipt == null ? null : money(charge - receipt),
    refundExpected: money(expectedRefund), refundAmount: money(refunds),
    referencedRefundAmount: money(sumUnits(item.refunds.filter(row => row.byReference))),
    refundStatus, issues: [...item.issueSet]
  };
}

function reconcile(expected, statements, receipts, {showReceiptMerchant = false, customerEvidence = false} = {}) {
  const items = expected.map(entry => claim(entry, 'ledger'));
  const bank = collectEvidence(statements, 'statement', customerEvidence);
  const vendor = collectEvidence(receipts, 'receipt', customerEvidence);
  const receiptCharges = vendor.rows.filter(row => row.kind === 'charge');
  const unattached = receiptCharges.length ? attachCharges(indexClaims(items), receiptCharges, 'receipt').unattached : [];
  for (const [index, receipt] of unattached.entries()) {
    const item = claim({
      label: receipt.service || (showReceiptMerchant ? receipt.merchant : `영수증 ${index + 1}`),
      date: receipt.originalDate || receipt.date, currency: receipt.currency,
      amount: receipt.amount, merchants: [receipt.merchant], reference: receipt.candidateOnly ? undefined : receipt.reference,
      candidateOnly: Boolean(receipt.candidateOnly)
    }, 'receipt');
    if (receipt.candidateOnly) item.candidateReceipt = receipt;
    else item.receipt = receipt;
    receipt.used = true;
    items.push(item);
  }
  // 영수증에서 받은 주문번호와 새로 생긴 주문까지 포함해 카드 청구 후보를 찾는다.
  const charges = bank.rows.filter(row => row.kind === 'charge');
  const hasRefunds = charges.length < bank.rows.length || receiptCharges.length < vendor.rows.length;
  if (charges.length || hasRefunds) {
    const index = indexClaims(items);
    const {possibleByRow} = attachCharges(index, charges, 'charge', customerEvidence);
    if (hasRefunds) {
      const purchasesAt = purchaseHistory(possibleByRow, charges, customerEvidence);
      attachRefunds(index, vendor, purchasesAt, 'notices');
      attachRefunds(index, bank, purchasesAt, 'refunds');
    }
  }
  const shownCandidates = new Set(items.map(item => item.candidateCharge));
  const unmatchedEntries = [];
  for (const [source, rows] of [['statement', bank.rows], ['receipt', vendor.rows]]) {
    for (const row of rows) {
      if (row.used || shownCandidates.has(row)) continue;
      const {date, kind, amount, currency, merchant, uncertain} = row;
      unmatchedEntries.push({source, date, kind, amount, currency, merchant, uncertain, candidateOnly: Boolean(row.candidateOnly),
        ...(customerEvidence && {occurredAt: row.occurredAt ?? null})});
    }
  }
  return {
    items: items.map(item => summarize(item, customerEvidence)), unmatchedEntries,
    unmatchedStatements: bank.rows.filter(row => !row.used).length,
    unmatchedReceipts: vendor.rows.filter(row => !row.used).length,
    suspectedDuplicateStatements: bank.rows.filter(row => row.uncertain).length,
    suspectedDuplicateReceipts: vendor.rows.filter(row => row.uncertain).length,
    duplicateStatements: bank.duplicates, duplicateReceipts: vendor.duplicates
  };
}

module.exports = {reconcile};
