"""8화 관객 1~3번(「리벳! 리벳! 리벳!」, 「녹틴! 녹틴! 녹틴!」, 「사랑해!」)을 객석의 함성으로 만든다. 대본 「여러 사람 소리를 겹친다」.
굽기.mjs가 놓은 ep08-audience-01~03은 맨 먼저 외치는 한 사람(Coco)이다. 그 뒤에 같은 구호를 외친 여섯 목소리(후보 「ep08-audience」)를
낱말 머리끼리 맞추어 겹치고, 같은 목소리를 조금 높이거나 낮춘 판과 공연장 울림, 첫 화면에서 쓰던 객석 소리(sfx_crowd)를 깐다.
맨 먼저 외치는 사람이 또렷이 앞에 있어 무슨 말인지 들린다. 뽑기는 씨앗이 정해져 있어 다시 돌려도 같은 소리가 나온다.
  굽기.mjs --화 8 --역 ep08-audience --후보 --실행     먼저 여섯 목소리를 받아 줄로 자른다
  python -X utf8 객석합치기.py [--들어보기]            합쳐서 s1/소리에 놓는다(--들어보기는 작업 폴더에만)"""
import json, pathlib, re, subprocess, sys
import numpy as np
from scipy.signal import fftconvolve, resample

뿌리 = pathlib.Path(__file__).resolve().parents[5]
작업 = 뿌리 / '.tmp/drama-ep06-08-voices'
앞사람, 여럿 = 작업 / '놓기전/ep08-audience', 작업 / '후보/ep08-audience'
소리칸 = 뿌리 / 'experiences/drama/s1/소리'
객석소리 = 뿌리 / 'experiences/seoul-arrival/assets/snd/sfx_crowd.mp3'
SR = 24000
씨 = np.random.default_rng(20261220)


def 읽기(p):
    r = subprocess.run(['ffmpeg', '-v', 'error', '-i', str(p), '-ac', '1', '-ar', str(SR), '-f', 'f32le', '-'], capture_output=True, check=True)
    return np.frombuffer(r.stdout, np.float32).astype(np.float64)


def 크기(x):
    return np.sqrt(np.mean(x ** 2)) + 1e-9


def 결(x, 칸=240):
    n = len(x) // 칸
    e = np.sqrt(np.mean(x[:n * 칸].reshape(n, 칸) ** 2, axis=1))
    return np.convolve(e, np.ones(5) / 5, 'same')


def 낱말자리(x, 수):
    """세 번 외친 줄을 조용한 골에서 셋으로 나눈다. (시작, 끝) 표본 자리."""
    e, 칸 = 결(x), 240
    소리난 = np.where(e > e.max() * .08)[0]
    a, b = 소리난[0], 소리난[-1] + 1
    if 수 == 1:
        return [(a * 칸, b * 칸)]
    폭, 골 = (b - a) / 수, [a]
    for i in range(1, 수):
        l, r = int(a + 폭 * (i - .28)), int(a + 폭 * (i + .28))
        골.append(l + int(np.argmin(e[l:r])))
    골.append(b)
    자리 = []
    for i in range(수):                                   # 골부터 다음 골까지에서 소리가 커지는 자리가 낱말 머리다
        s = e[골[i]:골[i + 1]]
        자리.append((골[i] + int(np.where(s > s.max() * .15)[0][0]), 골[i + 1]))
    return [(s * 칸, t * 칸) for s, t in 자리]


def 높낮이(x, 비):
    """빠르기와 높이를 함께 바꾼다(비 1.06이면 조금 높고 빠르다). 물먹은 소리가 나지 않는 쪽을 쓴다."""
    return resample(x, max(8, round(len(x) / 비)))


def 더하기(판, x, 자리):
    자리 = max(0, int(자리)); 끝 = min(len(판), 자리 + len(x))
    if 끝 > 자리: 판[자리:끝] += x[:끝 - 자리]


def 여닫기(x, 초=.012):
    n = min(len(x) // 2, int(SR * 초)); w = np.ones(len(x)); w[:n] = np.linspace(0, 1, n); w[-n:] = np.linspace(1, 0, n)
    return x * w


def 울림(초=.9):
    n = int(SR * 초); t = np.arange(n) / SR
    h = 씨.standard_normal(n) * np.exp(-t * 6.9 / 초); h[:int(SR * .012)] = 0
    return h / np.sqrt(np.sum(h ** 2))


def 함성(n, 수):
    앞 = 읽기(소리칸 / f'ep08-audience-{n:02d}.mp3') if not (작업 / f'함성/앞사람-{n:02d}.mp3').exists() else 읽기(작업 / f'함성/앞사람-{n:02d}.mp3')
    머리 = 낱말자리(앞, 수); 꼬리 = .7
    판 = np.zeros(len(앞) + int(SR * 꼬리)); 무리 = np.zeros_like(판); 기준 = 크기(앞)
    for p in sorted(여럿.glob(f'*/{n:02d}.mp3')):
        x = 읽기(p)
        if len(x) > len(앞) * 1.5: continue                # 말끝에 다른 소리가 붙은 줄은 쓰지 않는다
        x *= 기준 / 크기(x); 제자리 = 낱말자리(x, 수)
        for 비, 세기, 흔들 in ((1, .62, .03), (.945, .42, .07), (1.06, .42, .07), (.975, .3, .12), (1.03, .3, .12)):
            밀림 = 씨.uniform(-흔들, 흔들) + (.02 if 비 != 1 else 0)
            for (s, _), (a, b) in zip(머리, 제자리):      # 낱말마다 앞사람의 머리에 맞춘다. 사람마다 조금씩 어긋난다
                더하기(무리, 여닫기(높낮이(x[a:b], 비)) * 세기 * 씨.uniform(.8, 1.1), s + (밀림 + 씨.uniform(-.02, .02)) * SR)
    젖은 = fftconvolve(무리 + .35 * np.pad(앞, (0, len(판) - len(앞))), 울림())[:len(판)]
    바닥 = 읽기(객석소리); 바닥 = np.tile(바닥, 2)[:len(판)]; 바닥 *= 기준 * .34 / 크기(바닥)
    w = np.ones(len(판)); 오름 = int(SR * .18); 내림 = int(SR * .65); w[:오름] = np.linspace(.25, 1, 오름); w[-내림:] = np.linspace(1, 0, 내림) ** 1.4
    더하기(판, 앞 * 1.35, 0)
    판 += 무리 * .48 + 젖은 * .36 + 바닥 * .8
    return 판 * w


def 놓기(x, 길):
    """−18.5 LUFS, 봉우리 −1.8dB 안쪽, 24kHz 모노 96k mp3(다른 줄과 같은 자)."""
    길.parent.mkdir(parents=True, exist_ok=True); 세기 = 1.0
    x = x / np.max(np.abs(x)) * .7
    for _ in range(6):
        y = np.tanh(x * 세기 * 1.15) / 1.15
        subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(SR), '-ac', '1', '-i', '-', '-b:a', '96k', str(길)], input=y.astype(np.float32).tobytes(), check=True)
        o = subprocess.run(['ffmpeg', '-hide_banner', '-i', str(길), '-af', 'ebur128=peak=true', '-f', 'null', '-'], capture_output=True, text=True, encoding='utf-8', errors='replace').stderr
        I, 봉 = float(re.findall(r'I:\s+(-?[\d.]+) LUFS', o)[-1]), float(re.findall(r'Peak:\s+(-?[\d.]+) dBFS', o)[-1])
        if abs(I + 18.5) < .15: break
        세기 *= 10 ** ((-18.5 - I) / 20)
    if 봉 > -1.0: raise SystemExit(f'{길.name} 봉우리가 높다 {봉}')
    return round(len(x) / SR, 2), I, 봉


if __name__ == '__main__':
    들어보기 = '--들어보기' in sys.argv; (작업 / '함성').mkdir(exist_ok=True)
    if len(list(여럿.glob('*/03.mp3'))) < 6: raise SystemExit('여섯 목소리를 아직 자르지 않았다. 굽기.mjs --후보 --실행을 먼저 돌린다')
    기록길 = 소리칸 / 'ep08-audience.json'; 기록 = json.loads(기록길.read_text('utf-8'))
    for n, 수 in ((1, 3), (2, 3), (3, 1)):
        둘 = 작업 / f'함성/앞사람-{n:02d}.mp3'
        if not 둘.exists(): 둘.write_bytes((소리칸 / f'ep08-audience-{n:02d}.mp3').read_bytes())   # 합친 소리 위에 다시 겹치지 않게 앞사람의 원래 소리를 따로 둔다
        길 = (작업 / '함성' if 들어보기 else 소리칸) / f'ep08-audience-{n:02d}.mp3'
        초, I, 봉 = 놓기(함성(n, 수), 길); print(길.name, 초, '초', I, 'LUFS', 봉, 'dB')
        줄 = next(l for l in 기록['줄'] if l['번호'] == n); 줄['초'] = 초; 줄['겹친목소리'] = '앞사람 Coco 뒤에 Miri, Haeun, Aria, Ryu, Dong, Harry와 객석 소리(객석합치기.py)'
    if not 들어보기: 기록길.write_text(json.dumps(기록, ensure_ascii=False, indent=1) + '\n', 'utf-8', newline='\n')
