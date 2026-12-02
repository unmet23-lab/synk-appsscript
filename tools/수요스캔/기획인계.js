'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { createHash, randomUUID } = require('node:crypto');
const { 브랜드목록, 누적검사 } = require('./수요판정.js');

// 18:30 운영 사본과 19:30 기획 사본이 공유하는 날짜 폴더에만 쓴다.
const 파일명 = '기획인계.json';
const 형식판 = 1;
const 해시 = 값 => createHash('sha256').update(값).digest('hex');
const 지문 = 값 => 해시(JSON.stringify(값));
const 텍스트 = 파일 => fs.readFileSync(파일, 'utf8').replace(/\r\n/g, '\n');
const 네브랜드 = 값 => 값 && Object.keys(값).length === 브랜드목록.length
  && 브랜드목록.every(b => Object.hasOwn(값, b));
let 코드지문;

function 판지문(o, 설정들) {
  if (!코드지문) {
    const 파일들 = ['스캔.js', '수요판정.js', '수요수집.js', '../lib/평소배수.js'];
    코드지문 = 지문(파일들.map(이름 => 해시(텍스트(path.join(__dirname, 이름)))));
  }
  // 인계만은 19:30 판단 회차만 붙인다 — 18:30 원천과 같은 판으로 보도록 뺀다.
  const { 날짜, 출력, 누적, 누적안씀, 기획인계, 인계만, ...조건 } = o;
  return 지문([코드지문, 조건, 설정들]);
}

function 자료지문(출력, 날짜) {
  const 요약글 = 텍스트(path.join(출력, '요약.json'));
  const 요약 = JSON.parse(요약글);
  if (요약.날짜 !== 날짜 || !네브랜드(요약.브랜드)) throw new Error('당일 네 브랜드 요약이 없다');
  const 문서 = 텍스트(path.join(출력, '요약.md'));
  if (!문서.trim()) throw new Error('요약.md가 비었다');
  const 지문들 = [해시(요약글), 해시(문서)];
  for (const b of 브랜드목록) {
    const 줄 = 요약.브랜드[b];
    const { 유튜브, 틱톡 } = 줄.표본;
    if (!(유튜브.읽음 + 틱톡.읽음 > 0)
        || [유튜브, 틱톡].some(s => s.대상 > 0 && s.읽음 === 0)) throw new Error(b + ' 수집이 미완료다');
    const 원자료 = 텍스트(path.join(출력, '원자료', b + '.json'));
    const raw = JSON.parse(원자료);
    if (![raw.채널, raw.검색, raw.틱톡].every(Array.isArray)) throw new Error(b + ' 원자료 형식 오류');
    지문들.push(해시(원자료));
    const 댓글 = [
      ...줄.새튄편.filter(r => r.댓글?.파일).map(r => r.댓글.파일),
      ...줄.우리.flatMap(u => (u.댓글 || []).map(r => r.파일)),
    ];
    for (const 이름 of new Set(댓글)) {
      // 요약에 실린 댓글만 확인하고 외부 경로나 다른 브랜드의 파일은 읽지 않는다.
      if (!이름.startsWith('댓글/' + b + '/') || !/^댓글\/[\w-]+\/(?:우리_)?[\w-]+\.json$/.test(이름)) {
        throw new Error('댓글 경로가 잘못됐다');
      }
      const 파일 = 텍스트(path.join(출력, 이름));
      if (!Array.isArray(JSON.parse(파일).댓글)) throw new Error('댓글 형식 오류');
      지문들.push(해시(파일));
    }
  }
  return 지문(지문들);
}

function 온전한결과(결과) {
  return 네브랜드(결과) && 브랜드목록.every(b => {
    const 검사 = 누적검사(결과[b], b);
    return !검사.새로 && 지문(검사.누적) === 지문(결과[b]);
  });
}

function 인계저장(출력, 날짜, 판, 기준, 결과) {
  const 파일 = path.join(출력, 파일명);
  const 임시 = 파일 + '.' + randomUUID() + '.tmp';
  try {
    if (!네브랜드(기준) || !브랜드목록.every(b => /^[a-f0-9]{64}$/.test(기준[b])) || !온전한결과(결과)) return false;
    const 산출물 = 자료지문(출력, 날짜);
    const 기록 = { 형식판, 날짜, 판, 기준, 결과, 누적지문: 지문([기준, 결과]), 산출물 };
    fs.writeFileSync(임시, JSON.stringify(기록), { flag: 'wx' });
    fs.renameSync(임시, 파일);
    return true;
  } catch {
    try { fs.rmSync(임시, { force: true }); } catch { /* 임시 파일을 지우지 못해도 기존 인계는 그대로다. */ }
    return false;
  }
}

function 인계읽기(출력, 날짜, 판, 기준) {
  try {
    const 기록 = JSON.parse(fs.readFileSync(path.join(출력, 파일명), 'utf8'));
    if (기록.형식판 !== 형식판 || 기록.날짜 !== 날짜 || 기록.판 !== 판) return null;
    const { 결과 } = 기록;
    if (!네브랜드(기준) || !네브랜드(기록.기준) || !온전한결과(결과) || 지문([기록.기준, 결과]) !== 기록.누적지문) return null;
    // 중간에 끊긴 적용을 재시도할 때에는 이미 적용한 브랜드와 아직 원래 판인 브랜드가 섞일 수 있다.
    if (!브랜드목록.every(b => 기준[b] === 기록.기준[b] || 기준[b] === 지문(결과[b]))) return null;
    return 자료지문(출력, 날짜) === 기록.산출물 ? 결과 : null;
  } catch {
    return null;
  }
}

module.exports = { 지문, 판지문, 인계저장, 인계읽기 };
