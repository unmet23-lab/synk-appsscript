'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const 행동목록 = require('../사이트방문/핵심행동목록.json');
const { 공개경로 } = require('../사이트방문/측정범위.js');

const 기본파일 = path.join(__dirname, '../../docs/오리진/지금걸주소.json');
const 허용주소 = new Set(Object.keys(행동목록).filter(공개경로).map(쪽 => 'https://synk.im' + 쪽));
const 캡션채널 = new Set(['youtube', 'instagram', 'facebook', 'tiktok', 'telegram']);
const 브랜드목록 = new Set(['lab', 'synkbrief', 'yuhobuilds', 'shift_blog']);
const 안내문구 = {
  try_here: { ko: '직접 해보기', en: 'Try it here', mn: 'Энд туршаарай' }
};
const 관리끝줄 = new Set();
for (const 안내 of Object.values(안내문구).flatMap(Object.values)) {
  for (const 주소 of 허용주소) 관리끝줄.add(안내 + ' ' + 주소);
}
const 빈값 = Object.freeze({ 주소: '', 끝줄: '' });

// expiresOn은 한국 날짜이며 그날이 끝날 때까지 게시할 수 있다.
function 만료시각(만료일) {
  if (만료일 === null) return Infinity;
  if (typeof 만료일 !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(만료일)) return NaN;
  const 자정 = new Date(만료일 + 'T00:00:00Z');
  if (!Number.isFinite(+자정) || 자정.toISOString().slice(0, 10) !== 만료일) return NaN;
  return +자정 + 15 * 3600_000; // 다음 날 00:00 KST는 같은 UTC 날짜의 15:00
}

function 주소선택({ 브랜드, 언어, 채널 } = {}) {
  const brand = 브랜드 === 'LAB' ? 'lab' : 브랜드;
  if (!브랜드목록.has(brand) || (brand === 'shift_blog' ? 채널 !== 'naver-blog' : !캡션채널.has(채널))) return null;
  if (typeof 언어 !== 'string' || !/^[a-z]{2}(?:-[a-z]{2})?$/i.test(언어)) return null;
  return { brand, lang: 언어.slice(0, 2).toLowerCase(), 채널 };
}

function 주소설정읽기(파일 = 기본파일) {
  try {
    // Windows의 폴더 별칭 아래 상대 심볼릭 링크도 실제 정본에서 읽는다.
    const 설정 = JSON.parse(fs.readFileSync(fs.realpathSync(파일), 'utf8').replace(/^\uFEFF/, ''));
    return 설정?.version === 1 && Array.isArray(설정.links) ? 설정 : null;
  } catch {
    return null;
  }
}

function 주소행(설정, brand, 채널, lang) {
  const 후보 = 설정.links.filter(행 => 행?.brand === brand
    && Array.isArray(행.channels) && 행.channels.includes(채널)
    && Array.isArray(행.languages) && 행.languages.includes(lang));
  if (후보.length !== 1) return null;
  const 행 = 후보[0];
  if (typeof 행.active !== 'boolean' || !허용주소.has(행.url)
    || typeof 행.messageKey !== 'string' || !Object.hasOwn(안내문구, 행.messageKey)
    || !Object.hasOwn(안내문구[행.messageKey], lang) || Number.isNaN(만료시각(행.expiresOn))) return null;
  return 행;
}

// 원본에서 선택자가 유일한지 먼저 확인한다. 잘못된 중복 행을 거른 뒤 다른 행이 살아나는 일을 막는다.
function 편별주소설정(원본) {
  const links = [];
  if (원본) {
    const 언어들 = new Set(Object.values(안내문구).flatMap(Object.keys));
    for (const brand of 브랜드목록) {
      for (const 채널 of brand === 'shift_blog' ? ['naver-blog'] : 캡션채널) {
        for (const lang of 언어들) {
          const 행 = 주소행(원본, brand, 채널, lang);
          if (행) links.push({ brand, channels: [채널], languages: [lang],
            url: 행.url, active: 행.active, expiresOn: 행.expiresOn, messageKey: 행.messageKey });
        }
      }
    }
  }
  return { version: 1, links };
}

function 편설정재사용가능(설정) {
  if (설정?.version !== 1 || !Array.isArray(설정.links) || Object.keys(설정).some(k => k !== 'version' && k !== 'links')) return false;
  const 허용필드 = ['brand', 'channels', 'languages', 'url', 'active', 'expiresOn', 'messageKey'];
  return 설정.links.every(행 => {
    if (!행 || Object.keys(행).some(k => !허용필드.includes(k))
      || !Array.isArray(행.channels) || !행.channels.length
      || !Array.isArray(행.languages) || !행.languages.length) return false;
    // 이전 제작기는 채널과 언어를 한 행에 묶었다. 그 조합 모두가 안전하고 유일하면 그대로 쓴다.
    return 행.channels.every(채널 => 행.languages.every(언어 => {
      const 선택 = 주소선택({ 브랜드: 행.brand, 채널, 언어 });
      return 선택 && 선택.brand === 행.brand && 선택.lang === 언어 && 주소행(설정, 행.brand, 채널, 언어) === 행;
    }));
  });
}

function 지금걸주소(선택, { 파일, 지금 = new Date(), 게시시각미정 = false, 알림 } = {}) {
  const 대상 = 주소선택(선택);
  if (!대상) return 빈값;
  const { brand, lang, 채널 } = 대상;
  const 설정 = 주소설정읽기(파일);
  if (!설정) {
    알림?.('사용할 수 있는 주소 설정이 없어 새 주소를 생략합니다.');
    return 빈값;
  }
  const 행 = 주소행(설정, brand, 채널, lang);
  if (!행?.active || !(지금 instanceof Date) || !Number.isFinite(+지금) || +지금 >= 만료시각(행.expiresOn)) return 빈값;
  const 안내 = 안내문구[행.messageKey];
  if (게시시각미정 && 행.expiresOn !== null) {
    알림?.('게시 시각이 정해지지 않아 만료일이 있는 주소를 생략합니다.');
    return 빈값;
  }
  return { 주소: 행.url, 끝줄: 안내[lang] + ' ' + 행.url };
}

function 원고해시(글) {
  // txt와 Markdown이 저장하면서 바꿀 수 있는 줄바꿈과 문서 끝 개행 1개만 같게 본다.
  return createHash('sha256').update(글.replace(/\r\n/g, '\n').replace(/\n$/, ''), 'utf8').digest('hex');
}

function 이전끝줄제외(원문, 기록) {
  if (!관리끝줄.has(기록?.문단) || 기록.원고해시 !== 원고해시(원문)) return 원문;
  const 글 = 원문.replace(/\r?\n$/, '');
  if (!글.endsWith(기록.문단)) return 원문;
  const 앞글 = 글.slice(0, -기록.문단.length);
  return /\r?\n\r?\n$/.test(앞글) ? 앞글.replace(/\r?\n\r?\n$/, '') : 원문;
}

function 원고주소적용(원문, 선택, 옵션) {
  if (typeof 원문 !== 'string' || !원문.trim()) return { 본문: 원문, 자동끝줄: null };
  const 본문 = 이전끝줄제외(원문, 옵션?.이전끝줄);
  const { 주소, 끝줄 } = 지금걸주소(선택, 옵션);
  if (!주소 || !본문.trim()) return { 본문, 자동끝줄: null };
  // 기존 글만 비교한다. 다른 사이트 URL의 경로나 쿼리에 들어 있는 주소는 그 링크 전체에 속한다.
  const 비교주소 = 주소.slice('https://'.length).replace(/\/$/, '');
  const 링크 = 본문.matchAll(/(\]\([ \t]*<?)?(?<![\p{L}\p{N}.@/_-])((?:[a-z][a-z\d+.-]*:\/\/|(?:[a-z\d-]+\.)+[a-z]{2,}\/)[^\s()[\]{}<>"'“”‘’]*)/giu);
  for (const [, 마크다운대상, 토큰] of 링크) {
    let 경로 = 토큰.split(/[?#]/, 1)[0].replace(/^(?:https?:\/\/)?synk\.im\//i, 'synk.im/');
    if (!마크다운대상) {
      경로 = 경로.replace(/[.,!?;:…。，！？]+$/u, '').replace(/(?:에서|으로|부터|까지|로|을|를|이|가|은|는|와|과|에|의|도|만)(?:는|도|만)?$/u, '');
    }
    if (경로.replace(/\/$/, '') === 비교주소) return { 본문, 자동끝줄: null };
  }
  const 새원고 = 본문 + '\n\n' + 끝줄;
  return { 본문: 새원고, 자동끝줄: { 문단: 끝줄, 원고해시: 원고해시(새원고) } };
}

function 주소붙이기(원문, 선택, 옵션) {
  return 원고주소적용(원문, 선택, 옵션).본문;
}

module.exports = { 기본파일, 지금걸주소, 원고주소적용, 주소붙이기, 주소선택, 주소설정읽기, 편별주소설정, 편설정재사용가능 };
