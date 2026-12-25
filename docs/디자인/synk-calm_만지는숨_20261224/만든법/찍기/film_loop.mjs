// 고르는 첫 쪽에 쓸 짧은 되풀이: 첫 화면의 숨 한 바퀴와 겹칠 꼬리. LOOP=<초>, SKIP=<건너뛸 초>
export default async ({ frame }) => { const FPS = 30, T = +process.env.LOOP, skip = +(process.env.SKIP || 6); for (let i = 0; i < skip * FPS; i += 1) await frame(null, false); for (let i = 0; i < (T + .8) * FPS; i += 1) await frame(); };
