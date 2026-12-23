export const FPS = 30;
export const shots = [
  { id: 's1', at: 0, to: 1.4 },
  { id: 's2', at: 1.4, to: 3.1 },
  { id: 's3', at: 3.1, to: 5.6 },
  { id: 's4', at: 5.6, to: 7.5 },
  { id: 's5', at: 7.5, to: 9.4 },
  { id: 's6', at: 9.4, to: 10.7 },
  { id: 's7', at: 10.7, to: 12.5 },
  { id: 's8', at: 12.5, to: 16.0 },
  { id: 's9', at: 16.0, to: 17.8 },
  { id: 's10', at: 17.8, to: 19.1 },
  { id: 's11', at: 19.1, to: 21.3 },
];
export const lesson = {
  key: '문 닫았어요', at: 13.7, to: 16.0,
  ko: '문 닫았어요.', read: 'Мүн дадассоё', meaning: 'Ажлын цаг дууссан.',
};
export const frame = (s: number) => Math.round(s * FPS);
export const sample = shots.slice(4, 7);
