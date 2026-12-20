'use strict';
const path = require('node:path');
const 웹 = require('../아르곤웹.js');

// 한 번의 전송에만 사용한다. 재시도, 미등록 기본 계정, 서버 홈, 다른 API로의 전환을 허용하지 않는다.
async function 구독대체({ prompt, dir, 인자, 재확인 }, {
  계정 = require('./agy계정.js'), 구독 = require('./제미나이구독호출.js'),
} = {}) {
  const 등록 = new Set(인자[3].split(','));
  const 허용 = a => a && a.집 && !a.서버홈 && 등록.has(웹.태스크계정값(a.이름))
    && !웹.구독끝난줄({ 계정: a.이름 }) && a.메일?.toLowerCase() === a.이름.toLowerCase() + '@gmail.com';
  const 목록 = 계정.계정들().filter(허용);
  if (!목록.length) throw Error('승인된 구독 계정 없음');
  const 고르기 = 제외 => {
    if (제외.length) throw Error('중복 전송 금지');
    const 대상 = 계정.고르기({ 목록, 역할: '기본', 제외, 기본있음: () => false });
    if (!허용(대상) || 대상.쉬던 || !목록.some(a => a.집 === 대상.집 && a.이름 === 대상.이름))
      throw Error('구독 계정 확인 필요');
    return 대상;
  };
  let 보낸계정;
  const 기록 = await 구독.넘기며부르기({
    고르기, 역할: '기본', model: 'gemini-4-carbon', thinking: 'high', timeoutMs: 600000,
    prompt, out: path.join(dir, '구독결과.json'),
    부름: 요청 => {
      if (보낸계정 || !허용(요청.계정) || !재확인()) throw Error('등록 변경 또는 기존 제출 확인 필요');
      보낸계정 = 요청.계정.이름;
      return 구독.한번부르기(요청);
    },
  });
  if (기록.route !== 'google-ai-subscription' || 기록.selectedModel !== 'gemini-4-carbon-high'
      || !보낸계정 || 기록.account !== 보낸계정 || 기록.finishReason !== 'SUCCESS')
    throw Error('구독 응답 확인 필요');
  return 기록.text;
}
module.exports = { 구독대체 };
