'use strict';

// 단색 배경, 같은 높이의 한 줄 자막. 겹침, 반투명, 애니메이션 등은 기존 PC 경로를 쓴다.
function 자막규격({폭,높이,크기,배경,색,글꼴,줄}) {
  if (![폭,높이,크기].every(n=>Number.isSafeInteger(n) && n>0) || 폭>4096 || 높이>1024 || 크기>높이 ||
      !Array.isArray(줄) || !줄.length || 줄.length*높이>15000 || 폭*높이*줄.length>16000000 ||
      줄.some(t=>typeof t!=='string' || !t.trim() || t.length>200 || /[\x00-\x1f]/.test(t)) ||
      ![배경,색].every(s=>typeof s==='string' && /^#[0-9a-f]{6}$/i.test(s)) ||
      typeof 글꼴!=='string' || !/^[\p{L}\p{N}][\p{L}\p{N} -]{0,79}$/u.test(글꼴)) {
    throw new Error('한 줄 단색 자막의 규격이나 글을 확인하세요');
  }
  return {폭,높이,크기,배경,색,글꼴,줄};
}

// Remotion의 Img와 바깥 div에 그대로 적용한다. 리사이즈나 소수점 이동을 하지 않는다.
function 자막칸(규격,번호) {
  const {폭,높이,줄}=규격;
  if (!Number.isSafeInteger(번호) || 번호<0 || 번호>=줄.length) throw new Error('없는 자막');
  return {
    상자:{height:높이,width:폭,overflow:'hidden',position:'relative'},
    그림:{position:'absolute',top:-(높이*번호),left:0,width:폭},
  };
}
// 숫자로 시작하는 낱말이 있는 이름도 CSS가 무시하지 않도록 한다. 따옴표를 붙이면 일반 이름의 뜻은 달라진다.
function 글꼴값(이름) {
  return /^(?:sans-serif|serif|monospace|cursive|fantasy|system-ui|ui-serif|ui-sans-serif|ui-monospace|ui-rounded|math|emoji|fangsong)$/i.test(이름)
    ? 이름 : JSON.stringify(이름);
}
module.exports={자막규격,자막칸,글꼴값};
