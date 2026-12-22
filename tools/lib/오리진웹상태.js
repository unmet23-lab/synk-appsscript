'use strict';

const 웹 = require('../아르곤웹.js');

// 등록한 줄과 계정의 대응만 사용한다. 어제의 고정 명단이나 사용률로 전송 여부를 정하지 않는다.
function 상태(인자, api = 웹) {
  const 키 = 인자[1].split(',');
  const 가족 = api.태스크가족(키, 인자[3]);
  const 줄들 = api.줄들읽기();
  const 계정 = 키.map(k => {
    const 후보 = 줄들.filter(x => x.키 === k);
    const l = 후보[0];
    if (후보.length !== 1 || !가족.맞음('gemini-' + k, l.계정, l.ego) || l.줄 !== 'gemini-' + k)
      return { 키: k, 상태: '등록 불일치' };
    if (api.구독끝난줄(l)) return { 키: k, 상태: '구독 종료' };
    if (l.꺼짐 || api.꺼진줄(l.줄))
      return { 키: k, 상태: /로봇 확인|sorry/i.test(l.꺼진까닭 || '') ? '사람 확인' : '중지' };
    const 쉼 = api.태스크쉼 ? api.태스크쉼(l.줄) : api.줄쉼(l.줄);
    if (쉼) return { 키: k, 상태: Object.hasOwn(웹.쉼분, 쉼.꼴) ? 쉼.꼴 : '휴식', 까지: Number(쉼.까지) };
    return { 키: k, 상태: '가능', 사용중: !!l.쥔이 };
  });
  const 가능 = 계정.filter(x => x.상태 === '가능');
  const 대체가능 = 계정.length > 0 && 계정.every(x => ['사람 확인', '한도', '서버오류', '빈답', '사라짐'].includes(x.상태));
  return { 계정, 가능: 가능.length, 빈자리: 가능.filter(x => !x.사용중).length, 대체가능 };
}

// 평소에는 공용 차례를 추가로 호출하지 않는다. 대기 중이거나 단지 자리가 찬 경우도 웹 차례에 맡긴다.
function 전부막힘(인자, api = 웹) {
  if (!인자[1].split(',').every(k => api.꺼진줄('gemini-' + k) ||
      (api.태스크쉼 ? api.태스크쉼('gemini-' + k) : api.줄쉼('gemini-' + k)))) return false;
  return 상태(인자, api).대체가능;
}

module.exports = { 상태, 전부막힘 };
