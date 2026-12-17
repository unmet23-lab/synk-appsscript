import {motionOn} from './world-motion.mjs';
// 화면 언어(10-19 1판): 고른 언어가 있으면 부제·시작 단추·소리 단추를 그 언어로. 고르기 전에는 한국어 원문이다.
import {t,setLang,currentLang,onLang,LANG_NAMES} from './world-lang.mjs';
const SEEN='synk.brand-opening.v1.seen';
const asset=name=>new URL(`./assets/${name}`,import.meta.url).href;
// 12-16 제목 화면은 리벳과 녹틴의 첫 공개 필름이다(유호님 「우리 아이돌 뮤비 준비되어있는거로 초반 game start 전까지 전부 다 재구성」,
// 판 docs/오리진/판/261216-LIFE-world-title-pulse-film.md). 두 필름에서 이름표와 끝 로고가 없는 구간만 잘라 소리째 돌린다:
// 리벳 DAYLIGHT SEOUL 20.667~28.583초(190장), 녹틴 MIDNIGHT MONOLITH 19.958~28.25초(199장). 새로 구운 장면은 없다.
// 세로 화면은 두 구간을 이은 한 편(앞 190장이 리벳)을, 가로 화면은 양옆에 팀마다 한 편씩 돌린다. 가운데 검정 칸은 홈페이지 시안의 두 문 짜임이다.
// poster는 영상 첫 장이라 영상이 늦게 와도 이어 붙인 듯 바뀌고, still은 네 사람이 다 보이는 장으로 움직임 줄이기와 영상이 안 열릴 때 선다.
// 화면에는 팀 이름만 쓴다. 필름 제목(DAYLIGHT SEOUL, MIDNIGHT MONOLITH)은 처음 보는 사람에게 뜻이 닿지 않는다(12-16 미학 맹검 「이해」).
const FILMS={
 rivet:{team:'RIVET',poster:'world-title-rivet-poster.webp',still:'world-title-rivet-still.webp',video:'world-title-rivet'},
 noctin:{team:'NOCTIN',poster:'world-title-noctin-poster.webp',still:'world-title-noctin-still.webp',video:'world-title-noctin'}
};
const REEL='world-title-reel',REEL_SPLIT=190/24;
// 영상은 git 밖이다(저장 규칙). 이 PC의 시험 서버(localhost, 127.0.0.1)만 assets/의 사본을 부르고, 그 밖(synk.im, 미리 보기, PC 앱)은 미디어 CDN 주소를 부른다.
// 사본이나 CDN 영상을 못 받으면 still이 그대로 선다.
// 판은 둘이다. 720 판(720×1280)과 원본 그대로인 1080 판(1080×1920, 이름 끝 -1080). 고르는 법은 filmSize에 있다.
// 이름에 확장자를 붙여 적지 않는다: 공개판 빌드는 따옴표 안 파일 이름을 assets/에서 찾아 싣는데 영상은 그 자리에 없다.
const FILM_CDN=Object.freeze({
 'world-title-reel':'https://cdn.synk.im/site/v1/world-title/e5e7861024d95b12/world-title-reel.mp4',
 'world-title-rivet':'https://cdn.synk.im/site/v1/world-title/767c84171ff14645/world-title-rivet.mp4',
 'world-title-noctin':'https://cdn.synk.im/site/v1/world-title/9bb3a70c3dca15ab/world-title-noctin.mp4',
 'world-title-reel-1080':'https://cdn.synk.im/site/v1/world-title/7fa8ddd3905b10ab/world-title-reel-1080.mp4',
 'world-title-rivet-1080':'https://cdn.synk.im/site/v1/world-title/88cadf1fe5370d3b/world-title-rivet-1080.mp4',
 'world-title-noctin-1080':'https://cdn.synk.im/site/v1/world-title/d620ace8ac719648/world-title-noctin-1080.mp4'
});
const LOCAL_HOST=/^(?:localhost|127(?:\.\d{1,3}){3}|\[::1\]|[\w-]+\.localhost)$/i;
const filmUrl=name=>(!LOCAL_HOST.test(location.hostname)&&FILM_CDN[name])||asset(name+'.mp4');
// 필름을 화면에 깔려면 720 판을 1.25배 넘게 늘려야 하는 기기(대부분의 휴대폰, 고해상도 PC 화면)는 1080 판을 부른다(12-16 미학 맹검 「확대해 흐리다」).
// 가로 칸은 너비가 높이의 9/16을 넘지 않아 높이가 크기를 정하고, 세로는 화면을 덮는 쪽이 정한다. 데이터 절약이나 느린 망은 늘 720 판이다.
const filmSize=wideLayout=>{
 const link=globalThis.navigator?.connection;
 if(link?.saveData||/(?:^|-)(?:2g|3g)$/.test(link?.effectiveType||''))return '';
 const need=Math.max(innerHeight,wideLayout?0:innerWidth*16/9)*(globalThis.devicePixelRatio||1);
 return need>1600?'-1080':'';
};
const LANG_ORDER=['ko','en','mn'];
const CARET='<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m4 6 4 4 4-4"/></svg>';
// SYNK 마스터 로고 정본(docs/디자인/브랜드로고_정본_20261209/svg/synk-master-white.svg)의 두 경로. 숫자만 소수 둘째 자리로 줄였다
// (2000px 폭으로 그려 견준 화소 차이 0.1%). 상자는 글자에 꼭 맞춘 0 -8.06 506.61 105.73이고 여백은 CSS가 심볼 높이 절반 넘게 둔다.
const LOCKUP_SYMBOL='M52.89 15.89 52.57 15.29 52.48 14.71 52.45 14.14 52.44 13.58 52.45 13.02 52.47 12.46 52.51 11.91 52.56 11.36 52.62 10.81 52.69 10.27 52.77 9.73 52.86 9.2 52.96 8.67 53.07 8.14 53.19 7.62 53.32 7.1 53.45 6.59 53.6 6.07 53.75 5.57 53.92 5.07 54.09 4.57 54.27 4.08 54.47 3.59 54.67 3.1 54.88 2.63 55.1 2.15 55.33 1.69 55.58 1.22 55.83 0.77 56.1 0.32 56.37-0.13 56.66-0.56 56.96-0.99 57.27-1.41 57.59-1.83 57.92-2.23 58.27-2.63 58.63-3.02 59-3.4 59.39-3.77 59.79-4.13 60.2-4.47 60.63-4.81 61.07-5.13 61.52-5.44 61.99-5.73 62.47-6.01 62.97-6.28 63.47-6.53 63.99-6.76 64.53-6.97 65.07-7.17 65.63-7.35 66.2-7.51 66.77-7.65 67.36-7.77 67.96-7.87 68.57-7.95 69.19-8.01 69.82-8.05 70.46-8.06 71.1-8.06 71.76-8.03 72.41-7.98 73.08-7.91 73.75-7.82 74.43-7.7 75.12-7.56 75.81-7.4 76.5-7.21 77.21-7.01 77.91-6.78 78.62-6.52 79.34-6.25 80.06-5.95 80.79-5.62 81.51-5.28 82.25-4.9 82.99-4.51 83.73-4.09 84.48-3.65 85.23-3.18 85.98-2.68 86.75-2.16 87.51-1.61 88.29-1.04 89.07-0.43 89.86 0.2 90.65 0.87 91.47 1.57 92.29 2.32 93.14 3.11 94.03 3.95 94.96 4.88 96.01 5.97 97.44 7.5 98.47 8.6 99.37 9.57 100.2 10.48 100.97 11.36 101.71 12.2 102.41 13.03 103.08 13.85 103.73 14.66 104.34 15.46 104.93 16.26 105.5 17.05 106.04 17.84 106.56 18.62 107.06 19.4 107.53 20.19 107.99 20.97 108.42 21.75 108.83 22.53 109.21 23.32 109.57 24.1 109.91 24.88 110.23 25.67 110.53 26.46 110.8 27.24 111.05 28.03 111.27 28.83 111.47 29.62 111.64 30.42 111.79 31.21 111.92 32.01 112.01 32.81 112.08 33.61 112.13 34.41 112.14 35.2 112.13 36 112.09 36.8 112.02 37.59 111.92 38.37 111.79 39.15 111.63 39.93 111.45 40.7 111.23 41.45 110.99 42.2 110.72 42.94 110.42 43.66 110.09 44.37 109.74 45.06 109.37 45.74 108.97 46.4 108.55 47.04 108.11 47.66 107.65 48.26 107.17 48.85 106.67 49.41 106.16 49.95 105.63 50.47 105.09 50.97 104.54 51.45 103.98 51.91 103.41 52.35 102.82 52.76 102.24 53.16 101.64 53.54 101.04 53.9 100.43 54.24 99.81 54.56 99.19 54.86 98.57 55.15 97.95 55.42 97.32 55.67 96.69 55.91 96.06 56.14 95.42 56.34 94.79 56.54 94.15 56.72 93.51 56.88 92.87 57.03 92.23 57.17 91.59 57.3 90.95 57.42 90.31 57.52 89.67 57.61 89.03 57.7 88.38 57.77 87.74 57.83 87.1 57.88 86.46 57.92 85.82 57.95 85.18 57.97 84.54 57.99 83.9 57.99 83.25 57.99 82.61 57.98 81.97 57.96 81.33 57.93 80.69 57.9 80.05 57.86 79.4 57.81 78.76 57.75 78.12 57.69 77.47 57.62 76.83 57.55 76.18 57.47 75.54 57.38 74.89 57.29 74.24 57.19 73.59 57.08 72.94 56.97 72.28 56.86 71.62 56.74 70.96 56.61 70.3 56.48 69.64 56.35 68.97 56.21 68.29 56.06 67.62 55.91 66.93 55.76 66.25 55.6 65.55 55.44 64.85 55.27 64.15 55.1 63.43 54.92 62.7 54.74 61.97 54.56 61.22 54.37 60.45 54.18 59.67 53.98 58.87 53.77 58.04 53.56 57.18 53.34 56.28 53.12 55.32 52.87 54.25 52.61 52.8 52.28 51.36 51.95 50.29 51.69 49.33 51.45 48.44 51.22 47.6 51 46.79 50.78 46.01 50.58 45.26 50.37 44.52 50.17 43.81 49.98 43.11 49.79 42.42 49.6 41.75 49.42 41.09 49.24 40.44 49.06 39.8 48.89 39.17 48.72 38.55 48.55 37.94 48.39 37.34 48.23 36.74 48.08 36.15 47.93 35.57 47.78 35 47.64 34.43 47.5 33.87 47.37 33.31 47.24 32.76 47.11 32.21 46.99 31.67 46.87 31.14 46.76 30.61 46.65 30.09 46.55 29.57 46.45 29.06 46.36 28.55 46.27 28.04 46.19 27.55 46.11 27.05 46.04 26.56 45.97 26.08 45.91 25.6 45.85 25.13 45.8 24.66 45.75 24.19 45.71 23.74 45.68 23.28 45.65 22.83 45.63 22.39 45.62 21.95 45.61 21.52 45.61 21.1 45.61 20.68 45.62 20.26 45.64 19.85 45.66 19.45 45.69 19.06 45.73 18.67 45.77 18.29 45.82 17.91 45.87 17.55 45.94 17.19 46 16.83 46.08 16.49 46.16 16.15 46.25 15.82 46.34 15.5 46.44 15.19 46.55 14.89 46.66 14.6 46.78 14.31 46.91 14.03 47.04 13.77 47.17 13.51 47.32 13.26 47.46 13.02 47.62 12.79 47.77 12.57 47.94 12.36 48.1 12.16 48.28 11.97 48.45 11.78 48.64 11.61 48.82 11.45 49.02 11.29 49.22 11.14 49.42 11 49.63 10.87 49.85 10.75 50.07 10.64 50.3 10.53 50.53 10.43 50.78 10.35 51.03 10.27 51.29 10.2 51.56 10.14 51.84 10.09 52.13 10.04 52.43 10.01 52.74 9.99 53.06 9.99 53.4 9.99 53.74 10 54.1 10.03 54.47 10.08 54.85 10.13 55.24 10.2 55.65 10.29 56.07 10.39 56.5 10.51 56.94 10.65 57.4 10.8 57.86 10.97 58.34 11.16 58.84 11.37 59.34 11.6 59.85 11.85 60.38 12.12 60.92 12.41 61.47 12.72 62.03 13.06 62.6 13.41 63.19 13.79 63.79 14.2 64.4 14.63 65.02 15.09 65.66 15.58 66.32 16.09 66.99 16.64 67.69 17.23 68.41 17.87 69.17 18.56 69.97 19.33 70.85 20.25 71.88 21.58 73.37 22.52 74.38 23.33 75.22 24.07 75.98 24.77 76.67 25.45 77.3 26.1 77.9 26.73 78.46 27.35 78.98 27.95 79.48 28.53 79.94 29.11 80.37 29.67 80.78 30.22 81.16 30.76 81.52 31.29 81.85 31.8 82.16 32.3 82.45 32.79 82.71 33.27 82.96 33.74 83.18 34.19 83.39 34.63 83.57 35.06 83.74 35.47 83.89 35.87 84.02 36.25 84.13 36.63 84.23 36.98 84.32 37.33 84.39 37.66 84.45 37.97 84.5 38.28 84.54 38.57 84.56 38.85 84.58 39.11 84.59 39.37 84.59 39.61 84.58 39.84 84.57 40.07 84.55 40.29 84.52 40.5 84.49 40.7 84.46 40.9 84.42 41.09 84.37 41.28 84.32 41.47 84.27 41.65 84.21 41.84 84.15 42.02 84.08 42.21 84 42.39 83.92 42.58 83.83 42.77 83.73 42.96 83.62 43.15 83.51 43.35 83.39 43.55 83.25 43.75 83.11 43.95 82.96 44.15 82.8 44.36 82.63 44.57 82.44 44.78 82.25 44.99 82.04 45.2 81.83 45.42 81.6 45.63 81.36 45.85 81.11 46.06 80.85 46.28 80.58 46.5 80.3 46.71 80.01 46.93 79.71 47.15 79.39 47.37 79.07 47.58 78.74 47.8 78.39 48.02 78.04 48.23 77.68 48.45 77.3 48.67 76.92 48.88 76.53 49.1 76.13 49.32 75.72 49.54 75.31 49.77 74.88 50 74.45 50.23 74.01 50.47 73.56 50.71 73.11 50.98 72.65 51.26 72.18 51.57 71.71 51.96 71.23 52.78 70.79 52.78 70.79 52.8 70.68 52.84 70.53 52.89 70.38 52.95 70.24 53.03 70.11 53.12 69.99 53.23 69.87 53.34 69.77 53.47 69.68 53.6 69.6 53.74 69.53 53.88 69.48 54.03 69.44 54.18 69.42 54.34 69.41 54.49 69.42 54.64 69.44 54.79 69.48 54.94 69.53 55.08 69.6 55.21 69.68 55.33 69.77 55.45 69.87 55.55 69.99 55.64 70.11 55.72 70.24 55.79 70.38 55.84 70.53 55.88 70.68 55.9 70.83 55.91 70.98 55.9 71.14 55.89 71.17 55.9 71.17 56.59 71.81 56.83 72.42 57 73.01 57.12 73.6 57.22 74.19 57.29 74.77 57.34 75.35 57.37 75.93 57.39 76.5 57.4 77.08 57.39 77.65 57.37 78.22 57.33 78.79 57.29 79.36 57.23 79.93 57.16 80.49 57.07 81.05 56.98 81.61 56.87 82.17 56.75 82.72 56.62 83.28 56.47 83.83 56.31 84.38 56.14 84.92 55.95 85.46 55.75 86 55.53 86.54 55.3 87.07 55.05 87.59 54.79 88.11 54.51 88.63 54.21 89.14 53.9 89.64 53.56 90.14 53.22 90.63 52.85 91.11 52.46 91.58 52.06 92.04 51.64 92.49 51.19 92.93 50.73 93.36 50.25 93.77 49.75 94.17 49.24 94.55 48.7 94.91 48.15 95.26 47.57 95.58 46.99 95.89 46.38 96.17 45.76 96.44 45.13 96.67 44.48 96.89 43.82 97.08 43.15 97.24 42.46 97.38 41.77 97.49 41.07 97.58 40.36 97.64 39.65 97.67 38.93 97.67 38.2 97.65 37.47 97.6 36.74 97.52 36.01 97.42 35.27 97.29 34.54 97.13 33.8 96.95 33.06 96.74 32.33 96.51 31.59 96.25 30.85 95.96 30.12 95.66 29.38 95.32 28.65 94.96 27.92 94.58 27.19 94.18 26.46 93.75 25.73 93.29 25 92.81 24.27 92.31 23.55 91.78 22.82 91.23 22.1 90.66 21.37 90.06 20.64 89.43 19.91 88.77 19.18 88.09 18.44 87.38 17.7 86.64 16.94 85.86 16.18 85.05 15.39 84.19 14.58 83.27 13.71 82.27 12.73 81.12 11.38 79.52 10.43 78.36 9.61 77.32 8.87 76.35 8.17 75.42 7.52 74.52 6.91 73.63 6.33 72.76 5.79 71.91 5.27 71.06 4.78 70.23 4.31 69.4 3.87 68.58 3.46 67.77 3.07 66.96 2.7 66.17 2.36 65.37 2.04 64.59 1.75 63.8 1.48 63.03 1.23 62.26 1.01 61.5 0.81 60.74 0.63 59.99 0.47 59.24 0.34 58.5 0.22 57.77 0.13 57.05 0.07 56.33 0.02 55.61 0 54.91 0 54.21 0.02 53.52 0.07 52.84 0.13 52.17 0.22 51.51 0.33 50.85 0.46 50.21 0.61 49.57 0.78 48.95 0.97 48.34 1.18 47.74 1.41 47.15 1.66 46.58 1.93 46.02 2.22 45.47 2.52 44.94 2.84 44.42 3.18 43.92 3.53 43.43 3.89 42.95 4.27 42.49 4.66 42.05 5.06 41.62 5.48 41.21 5.9 40.81 6.34 40.42 6.78 40.05 7.23 39.69 7.69 39.35 8.16 39.02 8.63 38.71 9.12 38.4 9.6 38.11 10.1 37.83 10.6 37.56 11.1 37.31 11.61 37.06 12.13 36.83 12.65 36.61 13.17 36.39 13.7 36.19 14.23 35.99 14.76 35.8 15.3 35.63 15.84 35.46 16.39 35.3 16.94 35.14 17.49 35 18.05 34.86 18.61 34.73 19.17 34.6 19.73 34.49 20.3 34.38 20.87 34.27 21.45 34.17 22.03 34.08 22.61 33.99 23.19 33.91 23.77 33.84 24.36 33.77 24.96 33.7 25.55 33.64 26.15 33.58 26.75 33.53 27.35 33.49 27.96 33.45 28.57 33.41 29.18 33.38 29.79 33.35 30.41 33.32 31.03 33.3 31.66 33.28 32.29 33.27 32.92 33.26 33.56 33.26 34.19 33.25 34.84 33.25 35.48 33.26 36.14 33.27 36.79 33.28 37.45 33.29 38.12 33.31 38.79 33.33 39.46 33.36 40.14 33.39 40.83 33.42 41.52 33.45 42.22 33.49 42.93 33.53 43.64 33.57 44.36 33.62 45.1 33.67 45.84 33.73 46.6 33.79 47.37 33.85 48.15 33.91 48.95 33.99 49.78 34.06 50.63 34.14 51.51 34.23 52.43 34.33 53.42 34.44 54.52 34.57 55.99 34.77 57.45 34.97 58.54 35.1 59.52 35.22 60.43 35.32 61.3 35.41 62.13 35.49 62.93 35.57 63.71 35.65 64.46 35.72 65.2 35.79 65.92 35.85 66.62 35.92 67.31 35.97 67.99 36.03 68.65 36.08 69.3 36.14 69.94 36.18 70.57 36.23 71.19 36.27 71.81 36.31 72.41 36.35 73 36.39 73.58 36.42 74.16 36.46 74.73 36.49 75.28 36.51 75.83 36.54 76.38 36.56 76.91 36.58 77.44 36.6 77.96 36.62 78.47 36.63 78.97 36.64 79.47 36.65 79.96 36.66 80.44 36.66 80.91 36.66 81.38 36.66 81.84 36.66 82.29 36.65 82.73 36.64 83.17 36.63 83.59 36.62 84.01 36.6 84.42 36.59 84.83 36.57 85.22 36.55 85.61 36.52 85.99 36.49 86.36 36.47 86.72 36.43 87.07 36.4 87.42 36.37 87.75 36.33 88.08 36.29 88.39 36.25 88.7 36.21 89 36.17 89.29 36.12 89.57 36.08 89.84 36.03 90.1 35.98 90.35 35.93 90.59 35.89 90.83 35.84 91.05 35.79 91.26 35.74 91.46 35.69 91.66 35.65 91.84 35.6 92.02 35.55 92.18 35.51 92.34 35.47 92.49 35.43 92.64 35.39 92.77 35.35 92.9 35.32 93.03 35.28 93.15 35.25 93.26 35.22 93.37 35.19 93.48 35.16 93.58 35.13 93.68 35.1 93.78 35.07 93.88 35.04 93.98 35 94.08 34.96 94.18 34.91 94.28 34.86 94.39 34.8 94.49 34.73 94.59 34.64 94.7 34.55 94.8 34.44 94.91 34.32 95.01 34.19 95.11 34.03 95.21 33.86 95.3 33.67 95.39 33.47 95.47 33.24 95.55 32.99 95.62 32.72 95.68 32.44 95.72 32.13 95.76 31.8 95.78 31.45 95.79 31.08 95.79 30.68 95.77 30.27 95.73 29.84 95.67 29.39 95.6 28.92 95.51 28.43 95.39 27.92 95.26 27.4 95.1 26.85 94.92 26.29 94.72 25.71 94.49 25.12 94.24 24.51 93.97 23.88 93.66 23.23 93.33 22.57 92.97 21.88 92.58 21.18 92.15 20.45 91.69 19.7 91.19 18.93 90.64 18.11 90.03 17.24 89.34 16.3 88.5 15.21 87.24 13.65 86.38 12.58 85.64 11.67 84.96 10.84 84.33 10.08 83.71 9.37 83.12 8.7 82.54 8.07 81.98 7.47 81.43 6.9 80.88 6.36 80.35 5.84 79.82 5.36 79.3 4.89 78.79 4.45 78.28 4.04 77.78 3.65 77.29 3.28 76.8 2.93 76.33 2.6 75.85 2.29 75.39 2.01 74.93 1.74 74.48 1.5 74.04 1.27 73.61 1.06 73.18 0.87 72.76 0.7 72.35 0.54 71.95 0.41 71.56 0.28 71.17 0.18 70.8 0.09 70.43 0.01 70.06-0.05 69.71-0.1 69.36-0.13 69.02-0.15 68.69-0.16 68.36-0.16 68.05-0.14 67.73-0.11 67.42-0.07 67.12-0.02 66.83 0.04 66.53 0.11 66.25 0.19 65.96 0.29 65.68 0.39 65.41 0.51 65.14 0.64 64.87 0.78 64.61 0.92 64.34 1.09 64.09 1.26 63.83 1.44 63.58 1.63 63.33 1.84 63.09 2.05 62.85 2.28 62.61 2.51 62.38 2.76 62.15 3.02 61.92 3.29 61.7 3.56 61.49 3.85 61.27 4.15 61.06 4.46 60.86 4.78 60.66 5.1 60.46 5.44 60.27 5.79 60.08 6.14 59.89 6.5 59.71 6.87 59.53 7.25 59.36 7.64 59.19 8.04 59.02 8.44 58.86 8.85 58.7 9.27 58.54 9.69 58.39 10.12 58.24 10.56 58.09 11 57.94 11.46 57.79 11.91 57.65 12.38 57.5 12.85 57.35 13.32 57.19 13.8 57.04 14.29 56.87 14.78 56.68 15.28 56.46 15.78 56.01 16.26 56 16.26 55.99 16.38 55.95 16.53 55.9 16.67 55.83 16.81 55.75 16.95 55.66 17.07 55.56 17.18 55.44 17.29 55.32 17.38 55.19 17.46 55.05 17.52 54.9 17.58 54.75 17.61 54.6 17.64 54.45 17.64 54.29 17.64 54.14 17.61 53.99 17.58 53.85 17.52 53.71 17.46 53.58 17.38 53.45 17.29 53.34 17.18 53.23 17.07 53.14 16.95 53.06 16.81 53 16.67 52.95 16.53 52.91 16.38 52.89 16.23 52.88 16.07 52.89 15.92 52.89 15.89Z';
const LOCKUP_WORD='M186.17 89.61Q174.13 89.61 165.18 86.29Q156.23 82.98 151.26 76.21Q146.29 69.43 146.14 59.09H168.64Q168.94 63.22 171.08 66.05Q173.23 68.88 176.99 70.31Q180.75 71.75 185.85 71.75Q190.39 71.75 193.59 70.64Q196.79 69.53 198.49 67.56Q200.19 65.59 200.19 63Q200.19 60.63 198.61 58.94Q197.02 57.26 193.71 55.95Q190.39 54.64 185.13 53.6L175.22 51.54Q162.86 49 155.74 43.13Q148.61 37.26 148.61 27.23Q148.61 19.07 153.43 12.95Q158.25 6.83 166.7 3.42Q175.15 0 186.1 0Q197.28 0 205.48 3.46Q213.68 6.92 218.19 13.14Q222.7 19.36 222.79 27.6H200.18Q199.78 22.97 196.23 20.41Q192.68 17.84 186.04 17.84Q181.71 17.84 178.81 18.85Q175.91 19.87 174.47 21.67Q173.03 23.48 173.03 25.78Q173.03 28.24 174.63 30Q176.23 31.76 179.31 32.97Q182.38 34.18 186.7 35.07L194.78 36.75Q201.97 38.17 207.45 40.54Q212.93 42.91 216.64 46.18Q220.35 49.44 222.21 53.65Q224.07 57.86 224.07 63.03Q224.07 71.39 219.54 77.35Q215 83.31 206.54 86.46Q198.07 89.61 186.17 89.61ZM224.28 1.17H250.64L270.43 37.52H271.26L291.13 1.17H317.4L282.59 59.69V88.48H259.18V59.69ZM405.23 1.17V88.48H385.39L348.25 39.02H347.55V88.48H324.03V1.17H344.27L380.93 50.55H381.72V1.17ZM421.2 88.48V1.17H441.53V88.48ZM448.65 62.13V36.23L478.26 1.17H505.97L472.55 40.15L506.61 88.48H478.42L455.21 54.53L448.65 62.13Z';
const LOCKUP_BOX='0 -8.06 506.61 105.73',SYMBOL_BOX='0 -8.06 112.14 105.73';
// SYNK LEVEL 로고(12-17 유호님 「로고 글자로 바꿔」): 로고 정본 1절의 짜임대로 굵은 SYNK 뒤에 같은 높이로 Inter Tight 굵기 440의 LEVEL을
// 구분선 없이 붙였다. 자리와 자간은 정본 SYNK PULSE SVG의 PULSE를 같은 글꼴로 다시 지어 맞춘 값이다. 상자는 LEVEL 끝까지 넓힌 0 -8.06 907.51 105.73이다.
const LEVEL_WORD='M540.61 88.3V0.99H552.21V78.15H592.45V88.3ZM613.52 88.3V0.99H667.07V11.14H625.12V39.17H664.22V49.29H625.12V78.15H667.59V88.3ZM696.08 0.99 721.33 73.51H722.36L747.62 0.99H759.89L728.15 88.3H715.54L683.69 0.99ZM778.38 88.3V0.99H831.93V11.14H789.98V39.17H829.08V49.29H789.98V78.15H832.45V88.3ZM855.68 88.3V0.99H867.28V78.15H907.51V88.3Z',LEVEL_BOX='0 -8.06 907.51 105.73';
const lockup=(cls,more='')=>`<svg class="${cls}" viewBox="${LOCKUP_BOX}" role="img" aria-label="SYNK" focusable="false"><path d="${LOCKUP_SYMBOL}"/><path d="${LOCKUP_WORD}"/>${more}</svg>`;
// 소리를 처음 낼 팀: 낮(6시~18시)은 리벳의 한낮 필름, 밤은 녹틴의 한밤 필름.
const dayTeam=()=>{const hour=new Date().getHours();return hour>=6&&hour<18?'rivet':'noctin';};

/** Shared company splash. Product hosts own loading, sign-in, and launch. */
export function mountBrandOpening({product='',replay=false,companyOnly=false,reducedMotion=false,onEnter=()=>{},onLanguage=null,onTap=null}={}){
  // 앱 이름은 화면 언어를 따른다(12-17 유호님: SYNK LEVEL). 다른 제품은 product로 제 이름을 준다.
  const productName=()=>product||t('app.name');
  const cover=document.querySelector('#synk-opening-cover');
  const removeCover=()=>{cover?.remove();clearTimeout(window.__synkOpeningSafetyTimer);};
  let previouslySeen=false;try{previouslySeen=sessionStorage.getItem(SEEN)==='1';}catch{}
  const query=new URLSearchParams(location.search);
  if(!replay&&(query.get('opening')==='off'||(previouslySeen&&query.get('opening')!=='replay'))){removeCover();return {done:Promise.resolve('return'),destroy:()=>{},stage:()=> 'closed'};}
  const reduced=reducedMotion||matchMedia('(prefers-reduced-motion: reduce)').matches;
  // 움직임 줄이기(기기 설정 · WORLD 설정 · 앱이 준 값)면 영상을 보이지 않고 사진 한 장만 세운다. 소리를 켜면 그 팀 영상의 소리만 낸다.
  const motionCalm=!(!reduced&&motionOn());
  // 데이터 절약을 켠 기기는 움직임 줄이기처럼 영상을 미리 받지 않고 네 사람 사진을 세운다. 소리를 켜면 그 팀 영상만 받는다.
  const calm=motionCalm||globalThis.navigator?.connection?.saveData===true;
  const dialog=document.createElement('dialog');dialog.className='synk-opening';dialog.dataset.stage='company';dialog.dataset.reduced=String(motionCalm);dialog.setAttribute('aria-label',t('opening.dialog',{product:productName()}));dialog.tabIndex=-1;
  // 사진과 영상은 꾸밈이라 화면 읽기에서 빼고, 팀 이름은 읽힌다(두 팀의 이야기라는 것이 첫 화면의 뜻이다).
  const panel=team=>`<div class="title-film" data-team="${team}"><img class="film-still" alt="" decoding="async"><video class="film-video" aria-hidden="true" muted playsinline disablepictureinpicture disableremoteplayback preload="none"></video><p class="film-credit"><b>${FILMS[team].team}</b></p></div>`;
  dialog.innerHTML=`<section class="opening-company" aria-label="${t('opening.company')}">${lockup('opening-lockup')}</section>`
   +`<section class="opening-title" aria-labelledby="opening-world-title" hidden><div class="title-films">${panel('rivet')}${panel('noctin')}</div>`
   +`<div class="title-copy">${lockup('title-lockup',`<path class="lockup-level" d="${LEVEL_WORD}"/>`)}<h1 class="title-name" id="opening-world-title"></h1><p class="title-line"></p><p class="title-start" aria-hidden="true" hidden></p></div>`
   +`<p class="opening-copyright">© 2026 SYNK</p></section>`
   +`<button class="opening-enter" type="button" aria-label="${t('opening.skip')}"></button>`
   +`<div class="title-lang-wrap"><button class="title-lang" type="button"><span class="title-lang-name"></span>${CARET}</button></div>`
   +`<div class="opening-controls"><button class="opening-sound" type="button" aria-pressed="false"><span class="title-sound-label"></span></button></div>`;
  // Product names are text, never interpolated markup or a false engine badge.
  const worldTitle=dialog.querySelector('.title-name'),titleMark=dialog.querySelector('.title-lockup');
  // 앱 제 이름(app.name)으로 여는 첫 화면은 SYNK LEVEL 로고를 세운다. 로고가 곧 이름이라 제목 글은 세 언어 모두 화면 읽기에만 둔다
  // (12-17 맹검이 로고 아래 이름 줄을 두 번째 제목으로 읽었다). 다른 제품 이름이 SYNK로 시작하면 위에는 심볼만 세운다(SYNK가 두 번 읽히지 않게).
  const showName=()=>{
    const name=productName();if(worldTitle.textContent!==name)worldTitle.textContent=name;
    const mark=!product?'level':/^SYNK\b/.test(name)?'symbol':'lockup';
    dialog.dataset.mark=mark;dialog.dataset.titleName=mark==='level'?'logo':'text';
    titleMark.setAttribute('viewBox',mark==='level'?LEVEL_BOX:mark==='symbol'?SYMBOL_BOX:LOCKUP_BOX);titleMark.setAttribute('aria-hidden',String(mark!=='lockup'));
  };showName();
  let stage='company',settled=false,leaving=false,timer,hideTimer,leaveTimer,soundOn=false,wide=null,audible=dayTeam(),filmSuffix='';
  let resolveDone;const done=new Promise(resolve=>{resolveDone=resolve;});
  const previousFocus=document.activeElement;
  const previousBodyOverflow=document.body.style.overflow;document.body.style.overflow='hidden';
  const titleSection=dialog.querySelector('.opening-title'),soundButton=dialog.querySelector('.opening-sound'),enter=dialog.querySelector('.opening-enter'),hint=dialog.querySelector('.title-start'),langButton=dialog.querySelector('.title-lang');
  const panels={rivet:dialog.querySelector('[data-team=rivet]'),noctin:dialog.querySelector('[data-team=noctin]')};
  const videoOf=team=>panels[team].querySelector('video');
  const startLabel=()=>matchMedia('(pointer:coarse)').matches?'TOUCH TO START':'CLICK TO START';
  // 시작 글자 뒤 화살표는 홈페이지 시안의 「다음」 띠처럼 누르면 넘어간다는 표시다(밑줄 · 상자 없이).
  hint.innerHTML='<span class="title-start-label"></span><i class="title-start-arrow">→</i>';
  hint.querySelector('.title-start-label').textContent=startLabel();
  const updateSound=()=>{const label=t(soundOn?'opening.soundOff':'opening.soundOn');soundButton.querySelector('.title-sound-label').textContent=label;soundButton.setAttribute('aria-pressed',String(soundOn));soundButton.setAttribute('aria-label',label);soundButton.title=label;};
  // 왼쪽 위 언어: 누를 때마다 한국어 → English → Монгол. 이 기기에 저장하고(setLang) 앱에 알려(onLanguage) 첫 실행 · 설정과 같은 길로 계정에도 쓴다.
  // 계정 복원이 회사 화면 뒤에서 언어를 바꾸면 onLang으로 단추 · 글을 따라 바꾼다.
  function applyLang(){
    const code=currentLang();dialog.lang=code;showName();
    langButton.querySelector('.title-lang-name').textContent=LANG_NAMES[code];
    langButton.setAttribute('aria-label',t('opening.concert.lang',{lang:LANG_NAMES[code]}));
    dialog.setAttribute('aria-label',t('opening.dialog',{product:productName()}));
    titleSection.querySelector('.title-line').textContent=t('opening.concert.line');
    enter.setAttribute('aria-label',stage==='company'?t('opening.skip'):t('opening.startProduct',{product:productName()}));
    updateSound();
  }
  // 세로 화면의 한 칸이 이은 한 편을 돌리는 동안, 아래 이름은 지금 나오는 팀을 따른다(영상의 장 시각으로 바꿔 컷과 같이 넘어간다).
  const credit=panels.rivet.querySelector('.film-credit');
  const showCredit=team=>{if(credit.dataset.team===team)return;credit.dataset.team=team;credit.querySelector('b').textContent=FILMS[team].team;};
  let following=false;
  const followReel=()=>{
    const video=videoOf('rivet');if(following)return;following=true;
    // 한 편을 못 받아 리벳 사진이 서 있는 동안은 이름을 따라 바꾸지 않는다.
    const broke=()=>panels.rivet.dataset.failed!==undefined;
    if(typeof video.requestVideoFrameCallback!=='function'){video.addEventListener('timeupdate',()=>{if(!wide&&!calm&&!broke())showCredit(video.currentTime<REEL_SPLIT?'rivet':'noctin');});return;}
    const tick=(_now,meta)=>{if(settled||wide||calm||broke()){following=false;return;}showCredit(meta.mediaTime<REEL_SPLIT?'rivet':'noctin');video.requestVideoFrameCallback(tick);};
    video.requestVideoFrameCallback(tick);
  };
  // 짜임: 가로 화면은 리벳 · 가운데 검정 칸 · 녹틴의 세 칸, 세로 화면은 한 칸. 영상은 회사 화면 동안 받아 두고 제목에서 돌린다.
  const tallTeam=()=>calm?audible:'rivet';
  // 판은 짜임이 정해질 때 한 번 고른다(휴대폰 주소창이 접혀 높이가 조금 바뀌어도 영상을 다시 받지 않게). 움직임 줄이기와 데이터 절약은 소리용이라 늘 720 판이다.
  function sourceFor(team){
    if(calm)return soundOn&&team===audibleTeam()?filmUrl(FILMS[team].video):'';
    if(wide)return filmUrl(FILMS[team].video+filmSuffix);
    return team==='rivet'?filmUrl(REEL+filmSuffix):'';
  }
  function audibleTeam(){return wide?audible:tallTeam();}
  // 한 번 못 받은 영상 주소는 이 화면에서 다시 부르지 않는다. 두 팀을 다 못 받았을 때 소리 팀을 번갈아 넘기며 영상을 되풀이해 부르지 않게 한다.
  // 실패 표시는 새 주소를 걸 때만 지운다(주소를 비우는 것으로는 지우지 않는다). 화면을 돌려 못 받은 주소로 돌아오면 주소는 비우고 실패 표시를 다시 세운다.
  const broken=new Set();
  function setSource(team){
    const video=videoOf(team);let src=sourceFor(team);
    if(src&&broken.has(src)){src='';panels[team].dataset.failed='';}
    if((video.dataset.src||'')===src)return;
    video.dataset.src=src;delete panels[team].dataset.playing;
    if(src){delete panels[team].dataset.failed;video.loop=true;video.preload='auto';video.src=src;}else{video.pause();video.removeAttribute('src');video.load();}
  }
  function setup(){
    // 가로 세 칸은 양옆 필름 칸이 100px 넘게 나오는 폭(560px)부터 쓴다. 더 좁은 가로 창은 세로 짜임의 한 칸이다.
    const nextWide=matchMedia('(orientation: landscape) and (min-width: 560px)').matches;
    if(nextWide===wide)return;
    wide=nextWide;dialog.dataset.layout=wide?'wide':'tall';filmSuffix=calm?'':filmSize(wide);
    for(const team of ['rivet','noctin']){
      const shown=wide||team===tallTeam(),image=panels[team].querySelector('.film-still');
      panels[team].hidden=!shown;
      setSource(team);
      const picture=asset(calm||panels[team].dataset.failed!==undefined?FILMS[team].still:FILMS[team].poster);
      if(image.dataset.src!==picture){image.dataset.src=picture;image.src=picture;}
    }
    showCredit(wide?'rivet':tallTeam());if(!wide&&!calm)followReel();
    applySound();
    if(stage==='title')play();
  }
  function play(){
    if(settled||stage!=='title'||document.hidden)return;
    for(const team of ['rivet','noctin']){const video=videoOf(team);if(video.dataset.src&&video.paused)video.play().catch(()=>{});}
  }
  function pauseAll(){for(const team of ['rivet','noctin'])videoOf(team).pause();}
  // 소리: 세로는 이은 한 편, 가로는 소리 나는 팀(처음은 시간대의 팀)만 소리를 낸다. 다른 쪽 필름은 홈페이지 시안의 두 문처럼 옅어진다.
  function applySound(){
    const sync=()=>{for(const team of ['rivet','noctin'])setSource(team);};
    sync();
    // 소리 낼 팀의 영상을 못 받았으면 가로 화면은 다른 팀으로 넘기고, 둘 다 못 받았거나 세로 화면이면 소리를 끈 상태로 둔다(단추가 「소리 끄기」인 채 아무 소리도 없지 않게).
    if(soundOn&&panels[audibleTeam()].dataset.failed!==undefined){
      const other=audibleTeam()==='rivet'?'noctin':'rivet';
      if(wide&&panels[other].dataset.failed===undefined)audible=other;else{soundOn=false;updateSound();}
      sync();
    }
    const loudTeam=soundOn?audibleTeam():null;
    dialog.dataset.audible=loudTeam||'';
    // 소리를 끌 팀을 먼저 음소거한 뒤 소리 낼 팀을 푼다. iOS는 소리 나는 영상을 한 번에 하나만 돌려, 거꾸로 하면 아직 소리 나던 쪽 필름이 멈춘다.
    for(const team of ['rivet','noctin']){
      if(team===loudTeam)continue;
      const video=videoOf(team);video.muted=true;if(calm)video.pause();
    }
    if(loudTeam){
      const video=videoOf(loudTeam);video.muted=false;
      // 영상 주소를 바꾸며 끊긴 재생(AbortError)은 그대로 두고, 그 밖의 실패(소리 재생 막힘, 못 받은 영상)는 소리 상태를 바로잡는다.
      if(stage==='title'&&!document.hidden&&video.dataset.src)video.play().catch(error=>{if(error?.name!=='AbortError')soundFailed(loudTeam,error?.name==='NotSupportedError');});
    }
    // 소리를 넘기는 사이 멈춘 필름(iOS)이나 소리가 막혀 멈춘 필름(Safari)을 소리 없이 다시 돌린다(소리 없는 재생은 늘 허락된다).
    play();
  }
  // 소리 나는 팀의 소리를 낼 수 없을 때: 가로 화면에서 그 팀 영상을 못 받았으면 다른 팀 소리로 넘기고, 그 밖에는 단추까지 소리를 끈 상태로 돌린다.
  function soundFailed(team,loadError){
    if(!soundOn||settled||team!==audibleTeam())return;
    if(loadError)panels[team].dataset.failed='';
    const other=team==='rivet'?'noctin':'rivet';
    if(loadError&&wide&&panels[other].dataset.failed===undefined){passSound(other);return;}
    // Safari는 막힌 영상을 멈춰 두는데, 소리를 끈 뒤 applySound가 필름을 소리 없이 다시 돌린다.
    soundOn=false;updateSound();applySound();
  }
  // 가로 화면에서 소리를 켠 채 아무 쪽도 고르지 않았으면(터치 · 키보드), 소리 나는 팀 필름이 한 바퀴 돌 때마다 다른 팀으로 넘긴다.
  // 넘겨받은 팀은 처음부터 다시 돌아 노래 한 토막을 온전히 들려준다. 마우스로 가리키거나 화살표 키로 고르면 그 팀에 머문다.
  let chosen=false;const lastTime={rivet:0,noctin:0};
  function passSound(team){
    const video=videoOf(team);lastTime[team]=0;
    if(video.readyState>0)try{video.currentTime=0;}catch{}
    audible=team;applySound();
  }
  for(const team of ['rivet','noctin']){
    const video=videoOf(team);
    video.addEventListener('playing',()=>{panels[team].dataset.playing='';});
    video.addEventListener('timeupdate',()=>{
      const time=video.currentTime,looped=time+1<lastTime[team];lastTime[team]=time;
      const other=team==='rivet'?'noctin':'rivet';
      if(looped&&wide&&soundOn&&!chosen&&stage==='title'&&team===audible&&panels[other].dataset.failed===undefined)passSound(other);
    });
    // 영상을 못 받으면 네 사람이 다 보이는 사진으로 바꿔 세운다.
    // 세로 화면의 한 편이 녹틴 구간에서 끊겨도 리벳 사진이 서므로 아래 이름도 리벳으로 돌린다.
    video.addEventListener('error',()=>{if(!video.getAttribute('src'))return;broken.add(video.dataset.src);panels[team].dataset.failed='';delete panels[team].dataset.playing;const picture=asset(FILMS[team].still),image=panels[team].querySelector('.film-still');image.dataset.src=picture;image.src=picture;if(team==='rivet')showCredit('rivet');soundFailed(team,true);});
  }
  function finish(reason='start'){
    if(settled)return;settled=true;stage='closed';offLang();clearTimeout(timer);clearTimeout(hideTimer);clearTimeout(leaveTimer);pauseAll();
    document.removeEventListener('visibilitychange',onVisibility);window.removeEventListener('pagehide',onPageHide);window.removeEventListener('resize',onResize);dialog.removeEventListener('cancel',onCancel);
    if(!replay&&!companyOnly&&!['pagehide','destroy','unavailable'].includes(reason)){try{sessionStorage.setItem(SEEN,'1');}catch{}}
    if(dialog.open)dialog.close();dialog.remove();removeCover();document.body.style.overflow=previousBodyOverflow;
    for(const team of ['rivet','noctin']){const video=videoOf(team);video.removeAttribute('src');video.load();}
    if(previousFocus?.isConnected&&previousFocus!==document.body)previousFocus.focus({preventScroll:true});
    resolveDone(reason);try{onEnter(reason,{});}catch(error){console.error('Opening handoff:',error);}
  }
  function title(){
    if(settled||stage!=='company')return;
    if(companyOnly){finish('company-end');return;}
    stage='title';dialog.dataset.stage='title';titleSection.hidden=false;dialog.querySelector('.opening-company').setAttribute('aria-hidden','true');hint.hidden=false;
    enter.setAttribute('aria-label',t('opening.startProduct',{product:productName()}));
    hideTimer=setTimeout(()=>{if(!settled)dialog.querySelector('.opening-company').hidden=true;},470);
    play();applySound();
  }
  const onVisibility=()=>{if(document.hidden)pauseAll();else play();};
  const onPageHide=()=>finish('pagehide');
  const onCancel=event=>{event.preventDefault();finish('skip');};
  let resizeTimer;const onResize=()=>{clearTimeout(resizeTimer);resizeTimer=setTimeout(()=>{if(!settled)setup();},120);};
  // Safari는 영상마다 잠금이 있어, 누르는 동작 밖에서 소리를 푼 영상은 멈추고 재생을 거절한다. 소리를 켜는 이 누름 안에서 두 팀 영상을 한 번씩
  // 재생해 잠금을 풀어 두면, 한 바퀴 뒤 다른 팀으로 넘기거나 마우스로 고를 때도 그 팀 소리를 낼 수 있다. 세로에서 켜고 가로로 돌려도 되게 짜임과 상관없이 푼다.
  // 주소가 없는 영상(세로의 녹틴, 움직임 줄이기의 소리 안 나는 팀)은 잠금만 풀고 바로 세운다.
  soundButton.addEventListener('click',()=>{
    soundOn=!soundOn;updateSound();
    if(soundOn&&stage==='title')for(const team of ['rivet','noctin']){const video=videoOf(team);video.play().catch(()=>{});if(!video.dataset.src)video.pause();}
    applySound();
  });
  langButton.addEventListener('click',()=>{const next=LANG_ORDER[(LANG_ORDER.indexOf(currentLang())+1)%LANG_ORDER.length];setLang(next);applyLang();try{onLanguage?.(next);}catch(error){console.warn('Opening language save failed',error);}});
  const offLang=onLang(()=>{if(!settled)applyLang();});
  // 가로 화면에서 소리를 켠 채 마우스가 다른 팀 칸에 새로 들어가면 그 팀 소리로 바뀐다(누르는 자리는 화면 전체라 칸이 아니라 위치로 본다).
  // 칸 안에서 움직이는 것으로는 바꾸지 않는다. 소리 단추가 녹틴 칸 위에 있어, 단추를 누르고 손을 떼며 조금 움직인 것이 고른 것이 되면 안 된다.
  let pointerZone=null;
  dialog.addEventListener('pointermove',event=>{
    if(!wide||event.pointerType!=='mouse'||stage!=='title')return;
    const left=panels.rivet.getBoundingClientRect().right,right=panels.noctin.getBoundingClientRect().left;
    const zone=event.clientX<=left?'rivet':event.clientX>=right?'noctin':null;
    if(zone===pointerZone)return;
    pointerZone=zone;
    if(!soundOn||!zone)return;
    chosen=true;
    if(zone!==audible&&panels[zone].dataset.failed===undefined){audible=zone;applySound();}
  });
  // 누르면 바로 들어간다. 움직임이 있으면 제목이 0.36초 동안 어두워진 뒤 닫힌다(번쩍임 · 꽃가루 없음).
  // onTap(선택): 누른 바로 그 순간 동기로 부른다(뒤에 깔린 화면이 이 누름으로 소리를 깨운다). 참을 돌려주면 그 자리에서 닫는다.
  const enterWorld=()=>{
    let instant=false;if(!leaving&&!settled)try{instant=onTap?.()===true;}catch{}
    if(stage==='company'){finish('skip');return;}
    if(leaving||settled)return;
    if(instant||motionCalm){finish('start');return;}
    leaving=true;dialog.dataset.leaving='';
    leaveTimer=setTimeout(()=>finish('start'),360);
  };
  enter.addEventListener('click',enterWorld);
  dialog.addEventListener('keydown',event=>{
    if(event.key==='Tab')dialog.dataset.keyboard='true';
    // 가로 화면에서 소리를 켠 채 ← · →로 왼쪽(리벳) · 오른쪽(녹틴) 팀 소리를 고른다.
    if(wide&&soundOn&&stage==='title'&&(event.key==='ArrowLeft'||event.key==='ArrowRight')){
      event.preventDefault();chosen=true;
      const team=event.key==='ArrowLeft'?'rivet':'noctin';
      if(team!==audible&&panels[team].dataset.failed===undefined){audible=team;applySound();}
      return;
    }
    if(event.target===dialog&&['Enter',' '].includes(event.key)){event.preventDefault();enterWorld();}
  });
  dialog.addEventListener('pointerdown',()=>{delete dialog.dataset.keyboard;});
  dialog.addEventListener('cancel',onCancel);document.addEventListener('visibilitychange',onVisibility);window.addEventListener('pagehide',onPageHide);window.addEventListener('resize',onResize);
  applyLang();
  document.body.append(dialog);setup();
  try{dialog.showModal();}catch{finish('unavailable');return {done,destroy:finish,stage:()=>stage};}
  removeCover();dialog.focus({preventScroll:true});timer=setTimeout(title,reduced?240:2200);
  const status=team=>{const video=videoOf(team),image=panels[team].querySelector('.film-still');return {team,shown:!panels[team].hidden,src:video.currentSrc||null,playing:!video.paused,muted:video.muted,ready:video.readyState,failed:panels[team].dataset.failed!==undefined,still:image.currentSrc||image.src,stillLoaded:image.complete&&image.naturalWidth>0};};
  return {done,destroy:()=>finish('destroy'),stage:()=>stage,
   audioStatus:()=>{const video=videoOf(audibleTeam());return {enabled:soundOn,team:audibleTeam(),paused:video.paused,muted:video.muted,currentTime:video.currentTime,duration:Number.isFinite(video.duration)?video.duration:null};},
   sceneStatus:()=>({layout:wide?'wide':'tall',reduced:calm,motion:!motionCalm,credit:credit.dataset.team||null,films:['rivet','noctin'].map(status)})};
}
