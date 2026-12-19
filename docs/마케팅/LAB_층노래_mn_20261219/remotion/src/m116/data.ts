// LAB 몽골 M116 「층 노래」 — 시각은 영상칸/합성/편조립.py가 그림층(public/vid/film.mp4)을 내며 함께 적는 자리.json에서 읽는다(곡 A 목소리 갈래에서 잰 음절 시각).
import 자리 from './자리.json';

export const FPS = 24;
export const FILM = 자리.END;
export const fr = (t: number) => Math.round(t * FPS);
export const T = 자리;
export const NUM = ['일', '이', '삼', '사', '오', '육', '칠', '팔', '구', '십'];

// 효과음 [초, 파일, 크기] — 노래가 주인공이라 문이 미끄러지는 소리와 몽글이 내리는 통통만 낮게 깐다
const 문 = [0, 1, 2, 3, 6, 7, 8, 9].map((i) => [자리.끊어2[i] - 0.13, 'slide.wav', 0.16] as [number, string, number]);
export const SFX: [number, string, number][] = [
  ...문,
  [자리.띵2[0] + 0.10, 'slide.wav', 0.14],
  [자리.끊어2[9] + 0.3, 'boing.wav', 0.12],
  [자리.컷.c + 0.22, 'boing.wav', 0.1],
  [자리.컷.c + 0.47, 'boing.wav', 0.1],
  [자리.물음[0] - 0.05, 'slide.wav', 0.2],
];
