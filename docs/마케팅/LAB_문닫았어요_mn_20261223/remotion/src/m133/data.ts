import {interpolate, useCurrentFrame} from 'remotion';
export const FPS = 30;
export const shots = [
  { id: 's1', at: 0, to: 1.4 },
  { id: 's2', at: 1.4, to: 3.1 },
  { id: 's3', at: 3.1, to: 5.6 },
  { id: 's4', at: 5.6, to: 7.5 },
  { id: 's5', at: 7.5, to: 8.8 },
  { id: 's6', at: 8.8, to: 9.766666666666666 },
  { id: 's7', at: 9.766666666666666, to: 12.5 },
  { id: 's8', at: 12.5, to: 15.466666666666667 },
  { id: 's9', at: 15.466666666666667, to: 17.8 },
  { id: 's10', at: 17.8, to: 19.1 },
  { id: 's11', at: 19.1, to: 21.3 },
];
export const lesson = {
  key: '문 닫았어요', at: 13.7, to: 16.0,
  ko: '문 닫았어요', read: 'Мүн дадассоё', meaning: 'Ажлын цаг дууссан',
};
export const frame = (s: number) => Math.round(s * FPS);
export const sample = shots.slice(4, 7);

// 5번 네 번째 판의 손잡이까지 걸어가는 동작과 문이 닫히는 시점을 맞춘다.
export const timing: Record<string, {playbackRate?: number; trimBefore?: number}> = {
  s10: {playbackRate: 0.86},
  s9: {playbackRate: 1.185},
  s4: {playbackRate: 1.03, trimBefore: 1},
  s5: {playbackRate: 0.82},
  s7: {playbackRate: 1.036},
  s6: {playbackRate: 1.7931, trimBefore: 5},
};

// 접사에서 몽글의 눈과 아래 문틀을 따라간다. 접사 동안 눈과 아래 문틀에 집중한다.

export const useFraming = (id: string): React.CSSProperties => {
  const f = useCurrentFrame();
  // 2번에서 뒤돌아선 표정이 보이는 첫 프레임에 맞춰 눈물로 컷인한다.
  if(id==='s2' && f>=35) return {transform:'scale(1.87)',transformOrigin:'12% 60%'};
  // 위쪽 가장자리에 잠깐 들어오는 천장등을 구도 밖에 둔다.
  if(id==='s3') return {transform:'scale(1.055)',transformOrigin:'50% 89%'};
  if(id==='s6') return {transform:'scale(1.47)',transformOrigin:'50% 87%'};
  if(id!=='s5') return {};
  // 손잡이와 몽글을 따라 왼쪽으로 열어 준다. 배경의 중복 양동이는 프레임에 걸리지 않게 한다.
  const x = interpolate(f,[0,10,18,25,32,39],[264,262,244,213,171,141],{extrapolateRight:'clamp'});
  const scale = 1080 / (1055 - x);
  const top = (1-1/scale)*738;
  return {transformOrigin:'0 0',transform:'scale('+scale+') translate('+(-x)+'px,'+(-top)+'px)'};
};
