'use strict';

/** GC19: 등급은 severity · grade · 등급 어느 이름으로 와도 읽는다(대소문자·앞뒤 공백 무시). */
function severityOf(f) {
  if (!f || typeof f !== 'object') return '';
  return String(f.severity ?? f.grade ?? f.등급 ?? '').trim().toUpperCase();
}
/**
 * GA64: 검수 지적 원소 스키마 — 객체이고, 등급이 P0~P3이며, 비어 있지 않은 식별자나 설명이 하나는 있어야 한다.
 */
function validFinding(f) {
  if (!f || typeof f !== 'object' || Array.isArray(f)) return false;
  if (!/^P[0-3]$/i.test(severityOf(f))) return false;
  if (f.newSymbol !== undefined && typeof f.newSymbol !== 'boolean') return false; // GB15
  const strs = (a) => Array.isArray(a) && a.length > 0 && a.every((x) => typeof x === 'string' && x.trim());
  if (f.newSymbol === true && !(typeof f.newSymbolReason === 'string' && f.newSymbolReason.trim() && strs(f.allowedNewSymbols))) return false;
  return ['id', 'problem', 'message', 'title', '문제', '지적'].some((k) => typeof f[k] === 'string' && f[k].trim().length > 0);
}

/** GF17: 아는 비코드 종류만 Red-to-Green에서 뺀다. 대소문자·공백을 접고, 모르는 종류(예: "Code", "bug")는 코드 지적으로 본다. */
const NON_CODE_KINDS = new Set(['doc', 'docs', 'documentation', 'copy', 'content', 'design', 'style', '문서', '문구', '디자인']);
const isCodeFinding = (f) => !NON_CODE_KINDS.has(String(f.kind ?? 'code').trim().toLowerCase());

/** GE16: 명시적 종결값만 닫힌 지적이다. 모르는 상태(예: 미해결)는 열린 지적으로 센다. */
const CLOSED_STATUS = new Set(['closed', 'resolved', 'fixed', '반영', '해결']);
function isOpen(f) {
  if (!f || typeof f !== 'object') return false;
  const st = f.status ?? f.상태;
  return st == null || !CLOSED_STATUS.has(String(st).trim().toLowerCase());
}

function countOpen(findings, sev) {
  return (findings || []).filter((f) => isOpen(f) && severityOf(f) === sev).length;
}

/** 열린 지적 가운데 등급을 알 수 없는 것(P0~P3 밖) — 0건으로 셀 수 없으니 수렴을 막는다. */
function countUnknownSeverity(findings) {
  return (findings || []).filter((f) => isOpen(f) && !/^P[0-3]$/.test(severityOf(f))).length;
}

/** GC19: 검수 응답이 스스로 미완결(coverage.complete === false 등)을 밝히면 수렴으로 보지 않는다. */
function reviewIncompleteReason(rv) {
  if (!rv || typeof rv !== 'object') return 'review_missing';
  const cov = rv.coverage ?? rv.범위;
  if (cov && typeof cov === 'object' && (cov.complete === false || cov.완결 === false)) return 'coverage_incomplete';
  if (cov === false) return 'coverage_incomplete';
  if (rv.complete === false || rv.incomplete === true || rv.완결 === false) return 'review_incomplete';
  if (/^(?:incomplete|partial|미완결|부분)$/iu.test(String(rv.status ?? rv.상태 ?? ''))) return 'review_incomplete';
  return null;
}

module.exports = { severityOf, reviewIncompleteReason, validFinding, isCodeFinding, isOpen, countOpen, countUnknownSeverity };
