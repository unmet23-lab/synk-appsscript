'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const 행동목록 = require('../사이트방문/핵심행동목록.json');
const { 공개경로 } = require('../사이트방문/측정범위.js');
const 계정낱말 = require('./댓글DM계정낱말.js');
const { 계정대응 } = require('./메타페이지대응.js');

const 기본파일 = path.join(__dirname, '../../docs/오리진/지금걸주소.json');
const 허용주소 = new Set(Object.keys(행동목록).filter(공개경로).map(쪽 => 'https://synk.im' + 쪽));
const 캡션채널 = new Set(['youtube', 'instagram', 'facebook', 'tiktok', 'telegram']);
const 브랜드목록 = new Set(['lab', 'synkbrief', 'yuhobuilds', 'shift_blog']);
const 안내문구 = {
  try_here: { ko: '직접 해보기', en: 'Try it here', mn: 'Энд туршаарай' }
};
// comment_word 줄은 주소 대신 「댓글에 낱말을 쓰면 DM으로 보낸다」는 줄을 낸다. 글은 계정 낱말 파일에 있고,
// 낱말 줄을 낼 수 없으면(꺼짐 · 기한 지남 · 게시 시각 미정 · 파일 깨짐) try_here 주소 줄로 돌아간다.
const 낱말열쇠 = 'comment_word';
const 관리끝줄 = new Set();
for (const 안내 of Object.values(안내문구).flatMap(Object.values)) {
  for (const 주소 of 허용주소) 관리끝줄.add(안내 + ' ' + 주소);
}
const 빈값 = Object.freeze({ 주소: '', 끝줄: '' });

function 안내키맞음(키, lang) {
  const 실제 = 키 === 낱말열쇠 ? 'try_here' : 키;
  return typeof 키 === 'string' && Object.hasOwn(안내문구, 실제) && Object.hasOwn(안내문구[실제], lang);
}

// 자동으로 붙인 낱말 줄의 꼴. 주소가 없는 한 줄이라 관리끝줄 표에는 없고, 원고에 남긴 기록의 열쇠와 원고 해시로 알아본다.
function 낱말줄꼴(문단) {
  return typeof 문단 === 'string' && 문단.trim() === 문단 && 문단.length > 0 && [...문단].length <= 200
    && !/[\r\n]/.test(문단) && !/https?:\/\/|synk\.im/i.test(문단);
}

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
    || !안내키맞음(행.messageKey, lang) || Number.isNaN(만료시각(행.expiresOn))) return null;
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

// 계정 낱말 파일에서 이 판의 낱말 줄을 찾는다. 낼 수 없으면 ''이고, 그때는 주소 줄이 나간다.
// 파일이 없거나 깨졌거나 줄이 설정과 어긋나면 조용히 넘어가지 않고 알린다. 꺼진 줄은 알리지 않는다(평소 상태다).
function 낱말끝줄({ brand, lang, 채널 }, 행, { 계정, 낱말파일, 지금, 게시시각미정, 알림 }) {
  const 읽음 = 계정낱말.읽기(낱말파일);
  if (!읽음.ok) {
    알림?.(`계정 낱말 파일을 읽지 못해 주소 줄로 냅니다(${읽음.까닭}).`);
    return '';
  }
  const 줄 = 계정낱말.판줄찾기(읽음.rows, { brand, channel: 채널, lang });
  if (!줄) {
    알림?.('이 판에 맞는 계정 낱말 줄이 하나가 아니어서 주소 줄로 냅니다.');
    return '';
  }
  if (줄.lang !== lang || 줄.link.split('#', 1)[0] !== 행.url) {
    알림?.(`계정 낱말 줄 ${줄.id}의 언어나 링크가 주소 설정과 달라 주소 줄로 냅니다.`);
    return '';
  }
  if (!줄.captionOn) return '';
  const 빠진 = 계정낱말.빠진계정들(줄.accountKeys);
  if (빠진.length) {
    알림?.(`계정 낱말 줄 ${줄.id}에 같은 페이지의 계정(${빠진.join(', ')})이 빠져 주소 줄로 냅니다.`);
    return '';
  }
  // 이 캡션이 나갈 계정에 건 낱말이어야 DM이 간다. 계정을 고르지 않았으면 그 브랜드의 본 계정(lab-instagram)이다. 다른 나라 계정(lab-jp-instagram)은 다른 페이지다.
  const 나갈계정 = 계정 || `${brand}-${채널}`;
  // 줄에 적혀 있어도 자동화를 걸 수 있는 페이지(메타 대응표)의 계정이 아니면 메타 등록이 되지 않는다.
  if (!줄.accountKeys.includes(나갈계정) || !Object.hasOwn(계정대응, 나갈계정)) {
    알림?.(`계정 낱말 줄 ${줄.id}은 이 채널의 계정(${나갈계정})에 건 것이 아니어서 주소 줄로 냅니다.`);
    return '';
  }
  if (게시시각미정) {
    알림?.('게시 시각이 정해지지 않아 기한이 있는 낱말 줄 대신 주소 줄로 냅니다.');
    return '';
  }
  if (!계정낱말.끝줄낼수있나(줄, 지금)) {
    알림?.(`계정 낱말 줄 ${줄.id}의 자동화가 꺼졌거나 끝줄 끝나는 날이 지나 주소 줄로 냅니다.`);
    return '';
  }
  return 줄.captionLine;
}

function 지금걸주소(선택, 옵션 = {}) {
  const { 파일, 낱말파일, 지금 = new Date(), 게시시각미정 = false, 알림 } = 옵션;
  // 낱말 줄은 기한이 있어 부르는 쪽이 게시 예정 시각을 꼭 넘긴다. 시각을 빼면 지금으로 치지 않고 주소 줄로 낸다(12-18 아스트라 GA7).
  const 낱말시각없음 = 게시시각미정 || 옵션.지금 === undefined;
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
  if (게시시각미정 && 행.expiresOn !== null) {
    알림?.('게시 시각이 정해지지 않아 만료일이 있는 주소를 생략합니다.');
    return 빈값;
  }
  let link = 행.url;
  if (선택.계정) {
    const accounts = require('../../docs/마케팅/sns-계정.json').accounts;
    const account = accounts[선택.계정];
    // 원장의 brand는 담당 조직이다. SHIFT 소속 두 제작 브랜드는 계정 키로 구분한다.
    if (account?.platform !== 채널 || 선택.계정.split('-')[0] !== brand) throw Error('계정과 브랜드 또는 채널이 다릅니다.');
    link = require('../SNS편성확인.cjs').accountLink(선택.계정, link, accounts);
  }
  if (행.messageKey === 낱말열쇠) {
    const 낱말줄 = 낱말끝줄(대상, 행, { 계정: 선택.계정, 낱말파일, 지금, 게시시각미정: 낱말시각없음, 알림 });
    if (낱말줄) return { 주소: link, 끝줄: 낱말줄, 낱말: true };
  }
  const 안내 = 안내문구[행.messageKey === 낱말열쇠 ? 'try_here' : 행.messageKey];
  return { 주소: link, 끝줄: 안내[lang] + ' ' + link };
}

function 원고해시(글) {
  // txt와 Markdown이 저장하면서 바꿀 수 있는 줄바꿈과 문서 끝 개행 1개만 같게 본다.
  return createHash('sha256').update(글.replace(/\r\n/g, '\n').replace(/\n$/, ''), 'utf8').digest('hex');
}

function 이전끝줄제외(원문, 기록) {
  const 줄 = 기록?.문단;
  if (typeof 줄 !== 'string' || 기록.원고해시 !== 원고해시(원문)) return 원문;
  if (!관리끝줄.has(줄) && !(기록.열쇠 === 낱말열쇠 && 낱말줄꼴(줄))) {
    const tag = /\?from=([a-z0-9-]{1,40})$/.exec(줄);
    if (!tag || !관리끝줄.has(줄.slice(0,tag.index)) ||
        require('../../docs/마케팅/sns-계정.json').accounts[tag[1]]?.visitTag !== tag[1]) return 원문;
  }
  const 글 = 원문.replace(/\r?\n$/, '');
  if (!글.endsWith(기록.문단)) return 원문;
  const 앞글 = 글.slice(0, -기록.문단.length);
  return /\r?\n\r?\n$/.test(앞글) ? 앞글.replace(/\r?\n\r?\n$/, '') : 원문;
}

// 질의 한 칸이 nocount인지 보고, 지울 범위(이름, =, 안전한 ASCII 값) 뒤에 남는 글자를 남은꼬리로 돌려준다.
// '='가 있으면 이름 전체를 대조해 ?nocount메모=1 같은 다른 매개변수를 건드리지 않는다.
// 짝이 있는 강조 밑줄(_…_)은 링크분리가 먼저 떼므로, 값 안의 밑줄과 물결표(qa_preview_)는 값의 일부로 함께 지운다.
// 끝 점, 따옴표, 괄호, 한글, 이모지는 남겨 문장 글자를 지우지 않는다.
const 빈값뒤꼬리 = /^(?:[.,!?;:…。，！？、」』》〉】〕'"*~_]|[\p{Extended_Pictographic}\p{So}]|(?:에서|으로|부터|까지|로부터|로|을|를|이|가|은|는|와|과|에|의|도|만|입니다|이에요|예요|이라|이라는)(?:는|도|만)?(?=$|[^\p{L}\p{N}]))/u;
function 수집끄기분해(칸) {
  const 아님 = { 지움: false, 남은꼬리: '' };
  const 등호 = 칸.indexOf('=');
  if (등호 >= 0) {
    let 이름 = 칸.slice(0, 등호).replace(/^amp;/i, '');
    try { 이름 = decodeURIComponent(이름.replace(/\+/g, ' ')); } catch { /* 깨진 이스케이프는 그대로 비교한다. */ }
    if (이름.trim().toLowerCase() !== 'nocount') return 아님;
    const 뒤 = 칸.slice(등호);
    const 값 = /^=[a-zA-Z0-9%+\-_]*(?:[.~]+[a-zA-Z0-9%+\-_]+)*/.exec(뒤);
    return { 지움: true, 남은꼬리: 뒤.slice(값[0].length) };
  }
  const 머리 = /^(?:amp;)?([a-zA-Z0-9%+-]+)/i.exec(칸);
  if (!머리) return 아님;
  let 이름 = 머리[1];
  try { 이름 = decodeURIComponent(이름.replace(/\+/g, ' ')); } catch { /* 깨진 이스케이프는 그대로 비교한다. */ }
  if (이름.trim().toLowerCase() !== 'nocount') return 아님;
  const 뒤 = 칸.slice(머리[0].length);
  if (!뒤) return { 지움: true, 남은꼬리: '' };
  // nocount_x나 nocount이벤트처럼 등호 없이 다른 글자가 붙은 매개변수는 경계가 확실한 조사·기호 뒤일 때만 지운다.
  if (/^[\w.~*']/.test(뒤) && !/^[_.~*']+$|^[_.~*'][^\x00-\x7f]/.test(뒤)) return 아님;
  if (!빈값뒤꼬리.test(뒤)) return 아님;
  return { 지움: true, 남은꼬리: 뒤 };
}

function 수집끄기링크(토큰) {
  const 질의 = 토큰.split('#', 1)[0].split('?').slice(1).join('?');
  return 질의.split(/&(?:amp;)?/i).some(칸 => 수집끄기분해(칸).지움);
}

// 링크 토큰에서 nocount 매개변수만 뺀다. 다른 매개변수, 구분자(&, &amp;)와 해시는 그대로 둔다.
// nocount 칸 뒤에 꼬리로 못 뗀 글자가 남으면, 끝 칸이고 해시와 마크다운 대상이 아닐 때만 그 글자를 새 주소 끝에 잇는다.
// 그 밖에는 글자를 잃지 않도록 링크를 건드리지 않는다.
function 수집끄기제거(토큰, 마크다운대상) {
  const 해시칸 = 토큰.indexOf('#');
  const 앞 = 해시칸 < 0 ? 토큰 : 토큰.slice(0, 해시칸), 해시 = 해시칸 < 0 ? '' : 토큰.slice(해시칸);
  const 물음 = 앞.indexOf('?');
  if (물음 < 0) return 토큰;
  const 조각 = 앞.slice(물음 + 1).split(/(&(?:amp;)?)/i);
  let 질의 = '', 남은글 = '';
  for (let i = 0; i < 조각.length; i += 2) {
    const { 지움, 남은꼬리 } = 수집끄기분해(조각[i]);
    if (지움) {
      if (남은꼬리) {
        if (i < 조각.length - 1 || 해시 || 마크다운대상 || /^[a-zA-Z0-9%+\-=@/]/.test(남은꼬리)) return 토큰;
        남은글 = 남은꼬리;
      }
      continue;
    }
    질의 += (질의 ? 조각[i - 1] || '&' : '') + 조각[i];
  }
  return 앞.slice(0, 물음) + (질의 ? '?' + 질의 : '') + 해시 + 남은글;
}

// 선형 시간 스캐너로 링크 토큰을 찾는다. 괄호 중첩(a(b(c)))이나 닫히지 않은 '('에서도 역추적 없이 O(N)으로 동작한다.
// <…>, ](<…>), ](…)처럼 경계가 명시된 링크는 내부 특수문자(예: 도‘후기’)를 끊지 않고 끝 기호까지 그대로 읽는다.
const 링크시작 = /(?:[a-z][a-z\d+.-]*:\/\/|(?:[a-z\d-]+\.)+[a-z]{2,}\/)/giu;
const 앞붙음금지 = /[\p{L}\p{N}.@/_-]/u;
const 일반끝문자 = /[\s[\]{}<>"“”‘’|`]/;

function 링크앞허용(글, 위치) {
  if (위치 <= 0) return true;
  if (!앞붙음금지.test(글[위치 - 1])) return true;
  // 기울임(_…_)과 굵게(__…__)로 감싼 주소만 허용한다(a_https://는 계속 막는다).
  let 앞 = 위치;
  while (앞 > 0 && 글[앞 - 1] === '_' && 위치 - 앞 < 2) 앞--;
  return 앞 < 위치 && (앞 === 0 || !앞붙음금지.test(글[앞 - 1]));
}

function 링크찾기(글) {
  const 결과 = [];
  링크시작.lastIndex = 0;
  let 찾음;
  while ((찾음 = 링크시작.exec(글))) {
    const 시작 = 찾음.index;
    if (!링크앞허용(글, 시작)) continue;
    let p = 시작 - 1;
    const 꺾쇠 = p >= 0 && 글[p] === '<';
    if (꺾쇠) p--;
    while (p >= 0 && (글[p] === ' ' || 글[p] === '\t')) p--;
    const 마크다운괄호 = p >= 1 && 글[p] === '(' && 글[p - 1] === ']';
    let 끝 = -1, 명시 = false, 다음커서 = -1;
    if (마크다운괄호 && 꺾쇠) {
      let i = 시작;
      while (i < 글.length && 글[i] !== '>' && 글[i] !== '\r' && 글[i] !== '\n') i++;
      if (i < 글.length && 글[i] === '>') { 끝 = i; 명시 = true; 다음커서 = i + 1; }
    } else if (꺾쇠) {
      let i = 시작;
      while (i < 글.length && 글[i] !== '>' && !/\s/.test(글[i])) i++;
      if (i < 글.length && 글[i] === '>') { 끝 = i; 명시 = true; 다음커서 = i + 1; }
    } else if (마크다운괄호) {
      let i = 시작, 깊이 = 0;
      while (i < 글.length && !/[\s<>"]/.test(글[i])) {
        if (글[i] === '(') 깊이++;
        else if (글[i] === ')') {
          if (깊이 === 0) break;
          깊이--;
        }
        i++;
      }
      끝 = i;
      명시 = true;
      다음커서 = i;
    }
    if (끝 < 0) {
      let i = 시작;
      const 열린괄호 = [];
      while (i < 글.length) {
        const 문자 = 글[i];
        if (일반끝문자.test(문자)) break;
        if (문자 === '(') 열린괄호.push(i);
        else if (문자 === ')') {
          if (!열린괄호.length) break;
          열린괄호.pop();
        }
        i++;
      }
      // 닫히지 않은 '('가 쿼리 앞(경로)에 있으면 주소 뒤의 설명 괄호로 보고 거기서 끊는다.
      if (열린괄호.length && !글.slice(시작, 열린괄호[0]).includes('?')) 끝 = 열린괄호[0];
      else 끝 = i;
      다음커서 = 끝;
    }
    결과.push({ 위치: 시작, 토큰: 글.slice(시작, 끝), 명시 });
    링크시작.lastIndex = Math.max(다음커서, 시작 + 1);
  }
  return 결과;
}

const 조사 = '(?:에서|으로|부터|까지|로부터|로|을|를|이|가|은|는|와|과|에|의|도|만|입니다|이에요|예요|이라|이라는)(?:는|도|만)?';
const 경로조사 = new RegExp(조사 + '$', 'u');
const 값뒤조사 = new RegExp('(?<=[a-zA-Z0-9\'*_~])' + 조사 + '$', 'u');
const 경로꼬리기호 = /(?:[.,!?;:…。，！？、」』》〉】〕'"*~_]|[\p{Extended_Pictographic}\p{So}\u200d\ufe0f])+$/u;

function 열림짝(줄앞, 기호) {
  if (기호 === '_') return ((줄앞.match(/(?<!_)_(?!_)/g)?.length || 0) % 2) === 1;
  // Don't처럼 글자 사이의 아포스트로피는 여는 따옴표가 아니다.
  if (기호 === "'") return ((줄앞.replace(/(?<=[\p{L}\p{N}])'(?=[\p{L}\p{N}])/gu, '').split("'").length - 1) % 2) === 1;
  if (기호 === '*') return ((줄앞.match(/(?<!\*)\*(?!\*)/g)?.length || 0) % 2) === 1;
  if (기호 === '***') return ((줄앞.split('***').length - 1) % 2) === 1 || (열림짝(줄앞, '**') && 열림짝(줄앞, '*'));
  return ((줄앞.split(기호).length - 1) % 2) === 1;
}

// 일반 글에서 주소 뒤에 붙은 문장부호, 닫는 따옴표·강조 기호와 허용된 한글 조사만 주소에서 떼어 꼬리로 돌려준다.
// <…>·](…)처럼 경계가 명시된 주소와 경로의 일반 한글(/후기)은 보존한다. 쿼리 안의 한글 키와 값은 주소의 일부다.
function 링크분리(글, 위치, 토큰, 명시) {
  if (명시) return { 주소토큰: 토큰, 꼬리: '' };
  const 줄앞 = 글.slice(글.lastIndexOf('\n', 위치 - 1) + 1, 위치);
  let 주소토큰 = 토큰, 꼬리 = '';
  const 떼기 = 길이 => { 꼬리 = 주소토큰.slice(-길이) + 꼬리; 주소토큰 = 주소토큰.slice(0, -길이); };
  for (let 이전 = -1; 이전 !== 주소토큰.length;) {
    이전 = 주소토큰.length;
    const 구두점 = 주소토큰.match(/[.,!?;:…。，！？]+$/u);
    if (구두점) 떼기(구두점[0].length);
    // 순수 경로 끝의 닫는 기호·이모지·허용된 조사와, 끝 매개변수가 nocount일 때 그 뒤 조사만 뗀다(/후기·?nocount=1&미리보기는 그대로).
    const 물음 = 주소토큰.includes('?'), 해시 = 주소토큰.includes('#');
    let 조사꼬리 = '';
    if (!물음 && !해시) 조사꼬리 = 주소토큰.match(경로꼬리기호)?.[0] || 주소토큰.match(경로조사)?.[0] || '';
    else if (물음 && !해시) {
      const 질의 = 주소토큰.slice(주소토큰.indexOf('?') + 1);
      if (수집끄기분해(질의.slice(질의.lastIndexOf('&') + 1)).지움) 조사꼬리 = 주소토큰.match(값뒤조사)?.[0] || '';
    }
    if (조사꼬리) 떼기(조사꼬리.length);
    if (주소토큰.endsWith("'") && 열림짝(줄앞, "'")) 떼기(1);
    const 기호 = 주소토큰.match(/(?:\*{1,3}|~{2,}|_{1,2})$/)?.[0];
    if (기호 && 열림짝(줄앞, 기호)) 떼기(기호.length);
  }
  return { 주소토큰, 꼬리 };
}

function 링크경로(주소토큰) {
  return 주소토큰.split(/[?#]/, 1)[0].replace(/^(?:https?:\/\/)?synk\.im\//i, 'synk.im/').replace(/\/$/, '');
}

// ?nocount=가 붙은 체험 주소는 누른 기기의 방문 수집을 꺼서 독자의 방문과 행동이 집계되지 않는다.
// 원고에서 그 매개변수만 지워 정식 주소로 되돌린다. 바꿈의 위치는 넘겨받은 글 기준이다.
function 수집끄기정리(글, 주소) {
  const 비교주소 = 주소.slice('https://'.length).replace(/\/$/, '');
  const 바꿈 = [];
  for (const { 위치, 토큰, 명시 } of 링크찾기(글)) {
    // 일반 글의 주소 뒤에 붙은 문장부호, 닫는 기호와 한글 조사는 주소가 아니므로 떼어 두었다가 다시 붙인다.
    const { 주소토큰, 꼬리 } = 링크분리(글, 위치, 토큰, 명시);
    if (링크경로(주소토큰) !== 비교주소 || !수집끄기링크(주소토큰)) continue;
    const 새토큰 = 수집끄기제거(주소토큰, 명시) + 꼬리;
    if (새토큰 !== 토큰) 바꿈.push({ 위치, 길이: 토큰.length, 새토큰 });
  }
  let 새글 = 글;
  for (const { 위치, 길이, 새토큰 } of [...바꿈].reverse()) 새글 = 새글.slice(0, 위치) + 새토큰 + 새글.slice(위치 + 길이);
  return { 글: 새글, 바꿈 };
}

function 원고주소적용(원문, 선택, 옵션) {
  if (typeof 원문 !== 'string' || !원문.trim()) return { 본문: 원문, 자동끝줄: null };
  let 본문 = 이전끝줄제외(원문, 옵션?.이전끝줄);
  const { 주소, 끝줄, 낱말 } = 지금걸주소(선택, 옵션);
  if (!주소 || !본문.trim()) return { 본문, 자동끝줄: null };
  const 기본주소 = 주소.split('?')[0];
  const 정리 = 수집끄기정리(본문, 기본주소);
  if (정리.바꿈.length) {
    본문 = 정리.글;
    옵션?.알림?.('체험 주소에서 수집 끄기 매개변수(nocount)를 제거했습니다.');
  }
  const 바꿈칸 = 정리.바꿈.length ? { 수집끄기바꿈: 정리.바꿈 } : {};
  // 낱말 줄에는 주소가 없다. 같은 줄을 작성자가 이미 적었으면 다시 붙이지 않는다.
  if (낱말 && 본문.split(/\r?\n/).some(줄 => 줄.trim() === 끝줄)) return { 본문, 자동끝줄: null, ...바꿈칸 };
  // 기존 글만 비교한다. 다른 사이트 URL의 경로나 쿼리에 들어 있는 주소는 그 링크 전체에 속한다.
  // 낱말 줄을 붙일 때도 본문에 이미 체험 주소(옛 끝줄 포함)가 있으면 덧붙이지 않는다(12-18 카본 핵심 A4).
  const 비교주소 = 기본주소.slice('https://'.length).replace(/\/$/, '');
  for (const { 위치, 토큰, 명시 } of 링크찾기(본문)) {
    const { 주소토큰 } = 링크분리(본문, 위치, 토큰, 명시);
    if (수집끄기링크(주소토큰)) continue;
    // 네이버 게시기는 스킴 없는 주소를 링크로 만들지 않으므로 누를 수 있는 https 주소만 기존 주소로 본다.
    if (옵션?.스킴필수 && !/^https?:\/\//i.test(주소토큰)) continue;
    if (링크경로(주소토큰) === 비교주소) return { 본문, 자동끝줄: null, ...바꿈칸 };
  }
  const 새원고 = 본문 + '\n\n' + 끝줄;
  const 자동끝줄 = { 문단: 끝줄, 원고해시: 원고해시(새원고), ...(낱말 ? { 열쇠: 낱말열쇠 } : {}) };
  return { 본문: 새원고, 자동끝줄, ...바꿈칸 };
}

const 끝줄기록없음 = '(낸 끝줄 기록 없음)';
/** 원고에 이 판의 옛 계정 낱말 줄이 남아 있으면 그 줄을 돌려준다. 건 적이 있는데 계정 낱말 파일에 낸 끝줄 기록이 없으면 끝줄기록없음이다. 물린 끝줄은 늘, 지금 끝줄은 지금 낼 수 없을 때만이다. 없으면 null이다.
 *  텍스트 원고는 이전 자동 끝줄 기록이 없어 옛 낱말 줄을 지우지 못한다 — 꺼진 자동화를 안내하는 글이 게시되지 않게 부르는 쪽이 만들기를 멈춘다(12-18 아스트라 GA2). */
function 남은낱말줄(본문, 선택, 옵션 = {}) {
  const 대상 = 주소선택(선택);
  if (!대상 || typeof 본문 !== 'string') return null;
  const 판 = { brand: 대상.brand, channel: 대상.채널, lang: 대상.lang };
  const 꼴 = 계정낱말.낱말꼴;
  const 줄들 = 본문.split(/\r?\n/).map(x => x.trim()).filter(Boolean);
  const 읽음 = 계정낱말.읽기(옵션.낱말파일);
  if (!읽음.ok) {
    // 파일이 틀린 동안은 낱말 줄을 낼 수 없다. 느슨하게 모은 이 판의 끝줄 후보가 원고에 남았으면 멈춘다(12-18 아스트라 넷째 판 GA1).
    // 건 적이 있는데 낸 끝줄 기록이 지워졌으면 옛 끝줄을 알아볼 수 없으니 멈춘다(다섯째 판 GA1 · GA2). 그 밖의 깨짐은 주소 줄과 경고 그대로다.
    const 후보 = 계정낱말.판끝줄후보(옵션.낱말파일, 판);
    const 후보꼴 = new Set(후보.줄들.map(꼴));
    return 줄들.find(x => 후보꼴.has(꼴(x))) || (후보.기록없음 ? 끝줄기록없음 : null);
  }
  const 줄 = 계정낱말.판줄찾기(읽음.rows, 판);
  if (!줄) {
    // 자동화를 새 줄로 바꿔 이 판의 줄이 여럿이면 낱말 줄을 낼 수 없다. 어느 줄의 끝줄이든 원고에 남았으면 멈춘다.
    const 판것 = r => r.captionFor.some(c => c.brand === 판.brand && c.channel === 판.channel && c.lang === 판.lang);
    const 모든꼴 = new Set(읽음.rows.filter(판것).flatMap(r => [r.captionLine, r.liveCaptionLine, ...(r.retiredCaptionLines || [])]).filter(x => typeof x === 'string').map(꼴));
    return 줄들.find(x => 모든꼴.has(꼴(x))) || null;
  }
  // 지금 끝줄이나 물린 끝줄(retiredCaptionLines)과 문장부호 · 빈칸만 다른 줄은 어디에 있든 옛 낱말 줄이다(12-18 아스트라 재검수 GA3).
  // 낱말이 들어 있기만 한 본문 줄은 막지 않는다 — 몽골어 「тест」는 흔한 말이다(12-18 아스트라 셋째 판 GA1).
  const 지금꼴 = 꼴(줄.captionLine);
  // 물린 끝줄은 지금 낱말 줄을 낼 수 있을 때도 멈춘다 — 낱말을 바꿔 다시 걸었으면 옛 줄은 메타에 없는 낱말을 약속한다(12-18 Fable 설계 검토).
  const 물린꼴 = new Set([...(줄.retiredCaptionLines || []), 줄.liveCaptionLine].filter(x => typeof x === 'string').map(꼴).filter(x => x !== 지금꼴));
  const 물린 = 줄들.find(x => 물린꼴.has(꼴(x)));
  if (물린) return 물린;
  if (지금걸주소(선택, { ...옵션, 알림: undefined }).낱말) return null;
  return 줄들.find(x => 꼴(x) === 지금꼴) || null;
}

function 주소붙이기(원문, 선택, 옵션) {
  return 원고주소적용(원문, 선택, 옵션).본문;
}

module.exports = { 기본파일, 지금걸주소, 원고주소적용, 남은낱말줄, 끝줄기록없음, 주소붙이기, 주소선택, 주소설정읽기, 편별주소설정, 편설정재사용가능 };
