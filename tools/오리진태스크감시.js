'use strict';
// 현재 사용자의 공용 차례와 실행 기록만 읽는다. 웹 접속, 계정 켜기, 자동 재전송은 하지 않는다.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const 웹 = require('./아르곤웹.js');
const { 태스크인자 } = require('./오리진업무.js');
const { 상태 } = require('./lib/오리진웹상태.js');
const { 성능집계, 대기지연 } = require('./lib/오리진성능.js');

const 뿌리 = path.join(os.homedir(), 'workspace', 'mcp-sandbox', 'origin-tasks');
function 안전(파일, 폴더 = false) {
  const st = fs.lstatSync(파일, { throwIfNoEntry: false });
  if (!st) return false;
  if (폴더 ? !st.isDirectory() : !st.isFile() || st.nlink !== 1) throw Error('감시 위치 확인 필요');
  return true;
}

function 통계(로그, 등록, 지금) {
  const 집계 = Object.fromEntries(등록.map(x => [x.key, { 완료: 0, 중지: 0, 한도: 0, 배정: 0, 대기합: 0 }]));
  const 기록 = [];
  const 성능 = () => 성능집계(기록, Object.keys(집계), 지금);
  if (!안전(로그)) return { 집계, 일부: true, 성능24시간: 성능() };
  const fd = fs.openSync(로그, 'r');
  try {
    const 크기 = fs.fstatSync(fd).size;
    const buf = Buffer.alloc(Math.min(크기, 4 * 1024 * 1024));
    const 길이 = fs.readSync(fd, buf, 0, buf.length, 크기 - buf.length);
    const 행들 = buf.toString('utf8', 0, 길이).split('\n');
    if (크기 > buf.length) 행들.shift();
    let 이전 = false;
    for (const 행 of 행들) {
      let x;
      try { x = JSON.parse(행); } catch { continue; }
      if (!x || x.곳 || !/^[0-9a-f]{24}$/.test(x.태스크) || !['보내기', '읽기'].includes(x.할일)) continue;
      const 시각 = Date.parse(String(x.때).replace(' ', 'T') + '+09:00');
      if (!Number.isFinite(시각) || 시각 > 지금) continue;
      if (시각 < 지금 - 86400000) { 이전 = true; continue; }
      const r = 등록.find(y => x.줄 === 'gemini-' + y.key && y.id === 웹.태스크계정값(x.계정));
      if (!r) continue;
      const a = 집계[r.key];
      기록.push({ x, k: r.key, 시각 });
      if (x.결과 === '받음') a.완료++;
      if (x.결과 === '멈춤') a.중지++;
      if (x.꼴 === '한도') a.한도++;
      if (x.할일 === '보내기' && Number.isFinite(x.대기시작) && Number.isFinite(x.배정시각) && x.배정시각 >= x.대기시작) {
        a.대기합 += x.배정시각 - x.대기시작;
        a.배정++;
      }
    }
    return { 집계, 일부: 크기 > buf.length && !이전, 성능24시간: 성능() };
  } finally { fs.closeSync(fd); }
}

function 관측(폴더 = 뿌리, 지금 = Date.now()) {
  const 인자 = 태스크인자(폴더, null);
  const 등록 = 웹.태스크가족(인자[1].split(','), 인자[3]).등록;
  const s = 상태(인자);
  const q = 웹.차례(['보기']);
  if (q.code !== 0 || !q.out.includes('[gemini-')) throw Error('공용 차례 확인 필요');
  const 대기 = q.out.split(/\r?\n/).filter(x => /^\s*\d+\. \d+_/.test(x)).length;
  const { 집계, 일부, 성능24시간 } = 통계(path.join(path.dirname(웹.쉼파일('gemini-a')), 'gemini.아르곤웹.jsonl'), 등록, 지금);
  if (JSON.stringify(인자) !== JSON.stringify(태스크인자(폴더, null))) throw Error('관측 중 등록 변경');
  return { 시각: 지금, ...s, 대기, 공용대기: 대기지연(q.out, 지금), 일부, 성능24시간, 계정: s.계정.map(x => {
    const { 대기합, 배정, ...건수 } = 집계[x.키];
    return { ...x, 최근24시간: { ...건수, 배정, 평균대기초: 배정 ? Math.round(대기합 / 배정 / 1000) : null } };
  }) };
}

function 변화(전, 후) {
  if (후.오류) return 전?.오류 ? '' : '계정 상태를 읽을 수 없습니다. 공용 차례와 등록을 확인하세요.';
  if (후.가능 === 0 && 전?.가능 !== 0) {
    return (후.계정.some(x => x.상태 === '사람 확인') ? 'Google 사람 확인으로 웹 업무가 중지됐습니다. ' : '사용 가능한 웹 계정이 없습니다. ')
      + (후.대체가능 ? '새 공개 업무는 AGY 구독으로 시도합니다.' : '계정 등록과 사용 상태를 확인하세요.');
  }
  if (!전) return '';
  if (후.가능 && (전.가능 === 0 || 전.오류)) return 'Gemini 웹이 복구됐습니다. 사용 가능 계정 ' + 후.가능 + '개';
  if (후.계정.some(x => x.상태 === '등록 불일치' || x.상태 === '구독 종료') &&
      !전.계정?.some(x => x.상태 === '등록 불일치' || x.상태 === '구독 종료')) return '등록 계정과 현재 구독을 확인하세요.';
  if (후.계정.some(x => x.상태 === '한도' && 전.계정?.find(y => y.키 === x.키)?.상태 !== '한도'))
    return 'Gemini 웹 한도에 도달한 계정이 있습니다. 사용 가능 계정 ' + 후.가능 + '개';
  if (후.가능 < 전.가능) {
    const 새상태 = 후.계정.filter(x => x.상태 !== '가능' && 전.계정?.find(y => y.키 === x.키)?.상태 === '가능');
    if (새상태.length) return 'Gemini 웹에서 ' + [...new Set(새상태.map(x => x.상태))].join(', ') + ' 감지. 사용 가능 계정 ' + 후.가능 + '개';
  }
  if (후.가능 > 전.가능 && 후.가능 === 후.계정.length) return '등록된 Gemini 웹 계정 ' + 후.가능 + '개가 모두 복구됐습니다.';
  return '';
}

// 화면 알림은 사람이 손대야 풀리는 상태가 새로 생겼을 때만 띄운다. 서버 오류, 한도와 복구는 저절로 오가고 새 업무는 다른 계정이나
// 구독이 받으므로 변화.jsonl에만 남긴다. 이 알림은 「Windows PowerShell」 이름으로 뜬다(12-22 유호님 「자꾸 파워셀같은거 갑자기
// 무작위로 한번씩 뜨는데」 — 12-20부터 뜬 89번 가운데 사람이 할 일은 1번이었다).
const 사람몫 = new Set(['사람 확인', '등록 불일치', '구독 종료']);
function 사람차례(전, 후) {
  return (후.계정 || []).some(x => 사람몫.has(x.상태) && 전?.계정?.find(y => y.키 === x.키)?.상태 !== x.상태);
}

function 알림(문장) {
  // 알림 설정을 변경하지 않고 현재 로그인한 사용자의 Windows 알림 센터만 사용한다.
  const ps = [
    "$ErrorActionPreference='Stop'",
    '[Windows.UI.Notifications.ToastNotificationManager,Windows.UI.Notifications,ContentType=WindowsRuntime] | Out-Null',
    '[Windows.Data.Xml.Dom.XmlDocument,Windows.Data.Xml.Dom.XmlDocument,ContentType=WindowsRuntime] | Out-Null',
    '$xml=New-Object Windows.Data.Xml.Dom.XmlDocument',
    '$xml.LoadXml(\'<toast><visual><binding template="ToastText02"><text id="1">SYNK 오리진</text><text id="2"></text></binding></visual></toast>\')',
    '$xml.GetElementsByTagName("text").Item(1).InnerText=$env:SYNK_ORIGIN_NOTICE',
    '$app=(Get-StartApps | Where-Object { $_.Name -eq "Windows PowerShell" } | Select-Object -First 1).AppID',
    'if (!$app) { throw "app" }',
    '$n=[Windows.UI.Notifications.ToastNotificationManager]::CreateToastNotifier($app)',
    'if ([int]$n.Setting -ne 0) { throw "disabled" }',
    '$n.Show([Windows.UI.Notifications.ToastNotification]::new($xml))'
  ].join('\n');
  const r = spawnSync('powershell.exe', ['-NoProfile','-NonInteractive','-EncodedCommand',Buffer.from(ps,'utf16le').toString('base64')],
    { windowsHide: true, timeout: 15000, env: { ...process.env, SYNK_ORIGIN_NOTICE: 문장 }, stdio: 'ignore' });
  return r.status === 0;
}

function 점검({ 폴더 = 뿌리, 읽기 = 관측, 알리기 = 알림, 지금 = Date.now() } = {}) {
  if (![path.dirname(폴더), 폴더].every(f => 안전(f, true))) throw Error('감시 폴더 확인 필요');
  const 방 = path.join(폴더, '자동감시');
  if (!안전(방, true)) fs.mkdirSync(방);
  const 파일 = path.join(방, '현재.json');
  const 기록 = path.join(방, '변화.jsonl');
  안전(기록);
  let 전;
  if (안전(파일)) {
    try { 전 = JSON.parse(fs.readFileSync(파일, 'utf8')); } catch { 전 = { 오류: true }; }
  }
  let 후;
  try { 후 = 읽기(폴더, 지금); } catch { 후 = { 시각: 지금, 오류: true }; }
  const 문장 = 변화(전, 후) || (전?.알림실패 && 전.가능 === 후.가능 && 전.오류 === 후.오류 ? 전.알림실패 : '');
  if (문장 && (사람차례(전, 후) || 문장 === 전?.알림실패)) {
    후.알림성공 = 알리기(문장);
    if (!후.알림성공 && (전?.시도 || 0) < 2) {
      후.알림실패 = 문장;
      후.시도 = (전?.시도 || 0) + 1;
    }
  }
  // 장기 대기는 건수가 바뀔 때만 기록하고 Windows 알림이나 새 요청을 만들지 않는다.
  const 비교 = x => JSON.stringify([x?.오류, x?.계정, x?.대기, x?.가능, x?.공용대기?.지연건수]);
  if (문장 || 비교(전) !== 비교(후)) fs.appendFileSync(기록, JSON.stringify({ ...후, 문장 }) + '\n');
  const 임시 = 파일 + '.' + process.pid + '.tmp';
  fs.writeFileSync(임시, JSON.stringify(후, null, 2), { flag: 'wx' });
  fs.renameSync(임시, 파일);
  return 후;
}

if (require.main === module) {
  const 후 = 점검();
  console.log(JSON.stringify(후));
  if (후.오류 || 후.알림성공 === false) process.exitCode = 1;
}
module.exports = { 통계, 관측, 변화, 점검, 알림 };
