# 4화와 5화 줄자르기(2026-12-19). 3화 줄자르기.py(experiences/drama/qa/3화재생-20261217/목소리/)를 두 화에 맞게 고쳤다.
#   python -X utf8 줄자르기.py <계획.json…>     굽기.mjs가 계획을 써서 부른다. 여러 역을 주면 낱말 시각과 받아쓰기 모델을 한 번만 연다
# 계획: { 머리, 역, 길:'대화'|'한줄', 모드:'놓기'|'후보', 목소리판, 원본, 모델, 설정, 만든날, 작업, 놓을곳, 음색:{기준:[파일], 세기, 까닭}|null,
#         줄:[{번호, 말, 읽기, 견줄, 되묻기, 파일, 판, 전화, 멀리, 일부러틀림, id, 크기, 허용, 허용까닭, 빠르게, 사람?, 목소리?}],
#         판:{키:{소리, 경계:[[시작,끝],…]|null, 번호들:[그 판이 읽은 줄 번호]} | {소리들:{번호: 소리}}} }
#   · 이어 읽힌 판(길 「대화」): 낱말 시각(tools/대본정렬.py)으로 앞 줄의 끝과 다음 줄의 시작을 찾고, 그 사이에서 가장 조용한 곳에서 자른다.
#     공식 API가 준 줄 경계 근처를 먼저 본다. 앞뒤 빈자리는 2화와 3화 대사처럼 말 앞 0.06초, 말 뒤 0.16초를 남긴다.
#     판마다 읽은 줄(번호들)이 따로 있다. 한 기록 안에서 줄마다 다른 사람이 말하는 역(5화 관객)은 묶음마다 다른 판에서 자른다.
#   · 줄마다 구운 판(길 「한줄」, 모범 읽기): 자르지 않고 앞뒤 빈자리만 말 앞 0.06초, 말 뒤 0.34초로 다듬는다.
#   · 음색: 계획에 음색이 있으면 그 역의 자른 줄 전체의 긴 평균 스펙트럼을 기준 녹음(태오는 1화 녹음 일곱)의 것 쪽으로 세기만큼 옮긴다.
#     3분의 1 옥타브 띠마다 차이를 재서 이웃 띠와 고르게 펴고 ±9dB 안으로 묶은 뒤 ffmpeg firequalizer로 건다. 크기는 뒤에서 다시 맞춘다.
#   · 전화 줄: 300~3400Hz로 거르고 가볍게 누른 뒤, 실제 전화처럼 8kHz 표본으로 한 번 내렸다 올려 4000Hz 위를 없앤다(3화와 같다).
#     수화기 너머 멀리서 들리는 줄(전화이면서 멀리)은 거르기 전에 방 울림을 조금 더한다(3화 리더와 같다).
#   · 유리벽 너머 줄(멀리, 전화 아님): 연습실 울림을 더하고 높은 소리를 깎아(2.6kHz 위를 두 번) 유리 너머로 작게 들리게 한다.
#     멀리 들리는 줄은 크기를 대사보다 4dB 작게 둔다(−22.5 LUFS, 3화 리더 전화 줄과 같은 값).
#   · 크기: 줄마다 받은 값(LUFS)을 다 만든 mp3에서 다시 재서 0.15dB 안으로 맞춘다. 봉우리는 −1.8dB 안쪽, 24kHz 모노 96k mp3. 만든 도구 이름을 남기지 않는다.
#   · 받아쓰기: 이 컴퓨터의 faster-whisper(large-v3)로 듣고, 다르면 일레븐랩스 scribe_v2로 한 번 더 듣는다. 어느 귀에도 대본을 알려 주지 않는다.
#     견줄 때는 띄어쓰기와 문장 부호를 빼고, 대본 글과 견주고, 숫자나 로마자를 읽는 말로 푼 줄은 푼 글(견줄)과도 견준다.
#   · 모드 「후보」: 놓지 않는다. 후보마다 자른 소리를 <놓을곳>/<후보>/에 두고, 줄마다 받아쓰기 · 말 빠르기 · 음높이 · 엉킴을 후보표.json에 남긴다.
# 나가는 값: 0 모두 놓음(후보 모드는 다 잼), 4 대본과 다르게 들린 줄이 있어 놓지 않음, 그 밖은 고장
import datetime, difflib, importlib.util, json, math, os, pathlib, re, subprocess, sys, time, urllib.request, uuid
# 이 컴퓨터를 다른 작업과 나눠 쓴다. 낱말 시각과 받아쓰기는 코어 여섯만 쓴다(numpy를 부르기 전에 정해야 듣는다).
코어 = 6
for _이름 in ('OMP_NUM_THREADS', 'MKL_NUM_THREADS', 'OPENBLAS_NUM_THREADS'):
    os.environ.setdefault(_이름, str(코어))
import numpy as np

뿌리 = pathlib.Path(__file__).resolve().parents[5]
표본율 = 48000
귀들 = ('large-v3', 'scribe_v2')
# 귀에 미리 알려 주는 것은 지어낸 이름뿐이다. 4화와 5화 줄에 나오는 이름은 하린이다(「하린아」).
이름들 = ('하린', '서하', '지호')
도구이름 = (b'Lavf', b'Lavc', b'LAME', b'eleven', b'ElevenLabs', b'higgsfield')
앞여백 = {'대화': .06, '한줄': .06}
뒤여백 = {'대화': .16, '한줄': .34}
전화거르기 = 'highpass=f=300:poles=2,highpass=f=300:poles=2,lowpass=f=3400:poles=2,lowpass=f=3400:poles=2,equalizer=f=1800:t=q:w=1.2:g=3,acompressor=threshold=-20dB:ratio=2.5:attack=5:release=80:makeup=2dB,aresample=8000,aresample=48000'
멀리울림 = 'aecho=0.9:0.9:17|31|53:0.25|0.16|0.09,lowpass=f=6000'
# 유리벽 너머: 연습실의 단단한 벽 울림(짧은 메아리 셋)을 더하고, 유리를 지나며 줄어드는 높은 소리를 깎는다. 낮은 쿵 소리도 조금 덜어 작은 방 소리로 만든다.
유리벽 = 'aecho=0.85:0.85:19|37|61:0.32|0.2|0.12,highpass=f=160:poles=2,lowpass=f=2600:poles=2,lowpass=f=2600:poles=2,equalizer=f=900:t=q:w=1.0:g=2'

시수 = {'한': 1, '두': 2, '세': 3, '네': 4, '다섯': 5, '여섯': 6, '일곱': 7, '여덟': 8, '아홉': 9, '열': 10, '열한': 11, '열두': 12}

def 글만(s):
    """띄어쓰기와 문장 부호를 빼고, 같은 낱말의 다른 표기를 하나로 바꿔 견준다."""
    s = re.sub(r'(\d)\s+(시|분|번|잔|개|차|화)', r'\1\2', s)
    for a, b in (('라떼', '라테'), ('펄스', 'PULSE'), ('Pulse', 'PULSE'), ('pulse', 'PULSE')):
        s = s.replace(a, b)
    return re.sub(r'[^가-힣0-9a-zA-Z]', '', s)

def 시간맞춤(s):
    """대본이 「세 시」처럼 고유어로 적은 시각을 받아쓰기 귀는 「3시」로 적는다. 견줄 때만 두 쪽에 똑같이 걸어 같은 말로 본다(낱말 시각 맞추기에는 쓰지 않는다)."""
    # 「시」 뒤에 붙는 토씨(에, 까지, 부터, 쯤, 반 …)와 「시간」은 시각으로 보고, 「시작」 「시험」처럼 다른 낱말은 그대로 둔다.
    return re.sub(r'(?<![가-힣])(열한|열두|다섯|여섯|일곱|여덟|아홉|한|두|세|네|열)\s*시(?=[^가-힣]|$|간|에|엔|까지|부터|쯤|반|요|예요|이에요|도|로)', lambda m: f"{시수[m.group(1)]}시", s)

def 맞음(말, 글, 견줄=None):
    """받아 적은 글이 대본 글(또는 숫자를 읽는 말로 푼 글)과 얼마나 같은가. 1이면 같다."""
    값 = difflib.SequenceMatcher(None, 글만(시간맞춤(말)), 글만(시간맞춤(글)), autojunk=False).ratio()
    if 견줄 and 견줄 != 말:
        값 = max(값, difflib.SequenceMatcher(None, 글만(시간맞춤(견줄)), 글만(시간맞춤(글)), autojunk=False).ratio())
    return round(값, 3)

# 이 컴퓨터가 붐빌 때 하위 프로그램이 떠 보지도 못하고 끝나는 값(0xC0000142, DLL 초기화 실패). 소리와 상관없는 일이라 쉬었다 다시 띄운다.
못뜸 = (3221225794, -1073741502)

def 돌리기(args, check=True, **kw):
    for 번 in range(4):
        r = subprocess.run(args, capture_output=True, **kw)
        if r.returncode not in 못뜸 or 번 == 3:
            break
        time.sleep(2 + 3 * 번)
    if check:
        r.check_returncode()
    return r

def 풀기(p, sr=표본율):
    return np.frombuffer(돌리기(['ffmpeg', '-v', 'error', '-i', str(p), '-f', 'f32le', '-ac', '1', '-ar', str(sr), '-']).stdout, dtype=np.float32).copy()

def 쓰기(y, p):
    날 = pathlib.Path(str(p) + '.f32')
    y.astype(np.float32).tofile(날)
    돌리기(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(표본율), '-ac', '1', '-i', str(날), '-c:a', 'pcm_f32le', str(p)])
    날.unlink()

def 세기(x):
    h, w = int(.01 * 표본율), int(.02 * 표본율)
    n = max(1, (len(x) - w) // h + 1)
    return np.array([math.sqrt(float(np.mean(x[k * h:k * h + w] ** 2)) + 1e-12) for k in range(n)])

def 크기(p):
    """짧은 줄은 이어 붙여 재야 흔들리지 않는다."""
    o = 돌리기(['ffmpeg', '-hide_banner', '-nostats', '-stream_loop', '12', '-i', str(p), '-af', 'ebur128=peak=true', '-f', 'null', '-'], text=True, encoding='utf-8', errors='replace').stderr
    return float(re.findall(r'I:\s+(-?[\d.]+) LUFS', o)[-1]), float(re.findall(r'Peak:\s+(-?[\d.]+) dBFS', o)[-1])

def 정렬캐시(소리):
    return pathlib.Path(str(소리) + '.정렬.json')

def 판대본(P, 판):
    """그 판이 읽은 줄의 굽는 글(꼬리표 없이), 판이 읽은 차례대로."""
    읽기 = {L['번호']: L['읽기'] for L in P['줄']}
    return [읽기[n] for n in 판['번호들']]

def 미리정렬(계획들):
    """아직 재지 않은 이어 읽힌 판을 모아 낱말 시각을 한 번에 잰다(모델을 한 번만 싣는다)."""
    일 = {str(판['소리']): 판대본(P, 판) for P in 계획들 if P['길'] == '대화' for 판 in P['판'].values() if not 정렬캐시(판['소리']).exists()}
    if not 일:
        return
    작업 = pathlib.Path(계획들[0]['작업'])
    요청, 답 = 작업 / f'_정렬요청_{os.getpid()}.json', 작업 / f'_정렬답_{os.getpid()}.json'
    요청.write_text(json.dumps([{'소리': 소리.replace('\\', '/'), '글': ' '.join(대본), '언어': 'ko'} for 소리, 대본 in 일.items()], ensure_ascii=False), encoding='utf-8')
    장치 = 'cuda' if os.environ.get('SYNK_GPU_TURN') else 'cpu'
    r = 돌리기([sys.executable, '-X', 'utf8', str(뿌리 / 'tools' / '대본정렬.py'), '묶음', str(요청), '-o', str(답), '--장치', 장치], check=False, text=True, encoding='utf-8', errors='replace')
    if r.returncode:
        sys.exit(f'[자르기] 낱말 시각을 재지 못했다: {(r.stderr or r.stdout)[-600:]}')
    for 소리, 잰 in zip(일, json.loads(답.read_text(encoding='utf-8')), strict=True):
        정렬캐시(소리).write_text(json.dumps(잰, ensure_ascii=False), encoding='utf-8')
    요청.unlink(); 답.unlink()

def 정렬(소리, 대본):
    """줄마다 (첫 낱말 시작, 마지막 낱말 끝)."""
    캐시 = 정렬캐시(소리)
    낱말 = json.loads(캐시.read_text(encoding='utf-8'))['낱말']
    i, 줄들 = 0, []
    for 말 in 대본:
        바랄, 온, a = 글만(말), '', i
        while len(온) < len(바랄) and i < len(낱말):
            온 += 글만(낱말[i]['글']); i += 1
        if 온 != 바랄:
            sys.exit(f'[자르기] 낱말 시각이 대본 줄과 맞지 않는다: 「{말}」 자리에 「{온}」')
        있는 = [w for w in 낱말[a:i] if w['끝'] > w['시작']] or 낱말[a:i]
        줄들.append((있는[0]['시작'], 있는[-1]['끝']))
    if i != len(낱말):
        sys.exit(f'[자르기] 대본보다 낱말이 {len(낱말) - i}개 많다')
    return 줄들

def 말자리(y):
    """소리 안에서 말이 있는 첫 칸과 끝 칸(0.01초 칸)."""
    e = 세기(y)
    바닥 = float(np.percentile(e, 5))
    있 = np.where(e > max(바닥 * 3, e.max() * .025))[0]
    return (있[0], 있[-1]) if len(있) else (None, None)

def 다듬기(y, 앞, 뒤):
    """말 앞 「앞」초, 말 뒤 「뒤」초만 남기고(모자라면 빈소리로 채움) 앞 8ms · 뒤 40ms를 부드럽게 연다/닫는다."""
    a, b = 말자리(y)
    if a is None:
        return None
    t0 = max(0, int((a * .01 - 앞) * 표본율))
    t1 = int((b * .01 + .02 + 뒤) * 표본율)
    z = y[t0:t1].copy()
    if t1 > len(y):
        z = np.concatenate([z, np.zeros(t1 - len(y), dtype=np.float32)])
    fi, fo = int(.008 * 표본율), int(.04 * 표본율)
    z[:fi] *= np.linspace(0, 1, fi); z[-fo:] *= np.linspace(1, 0, fo)
    return z

def 자르기(판, 대본, 길):
    """판 하나를 줄마다 float 소리로. 돌려주는 것은 {줄 번호: 배열}."""
    if 길 == '한줄':
        return {int(n): 다듬기(풀기(p), 앞여백['한줄'], 뒤여백['한줄']) for n, p in 판['소리들'].items()}
    x = 풀기(판['소리'])
    줄들 = 정렬(판['소리'], 대본)
    경계 = 판.get('경계') or None
    if 경계 and len(경계) != len(대본):
        sys.exit(f'[자르기] 받은 줄 경계가 {len(경계)}개인데 대본은 {len(대본)}줄이다')
    r, 끝 = 세기(x), len(x) / 표본율
    바닥 = float(np.percentile(r, 5))
    def 조용한자리(lo, hi, 기준):
        i0, i1 = int(max(0, lo) * 100), int(min(len(r) - 1, hi * 100))
        if i1 <= i0:
            return (lo + hi) / 2
        구간 = r[i0:i1 + 1]
        후보 = [i0 + j for j in range(len(구간)) if 구간[j] <= 구간.min() * 1.6]
        return min((j * .01 + .01 for j in 후보), key=lambda t: abs(t - 기준))
    자리 = [0.0]
    for k in range(len(줄들) - 1):
        a, b = 줄들[k][1], 줄들[k + 1][0]
        자리.append(조용한자리(min(a, b) - .02, max(a, b) + .02, 경계[k][1] if 경계 else (a + b) / 2))
    자리.append(끝)
    낸 = {}
    for k in range(len(줄들)):
        lo, hi = 자리[k], 자리[k + 1]
        구간 = x[int(lo * 표본율):int(hi * 표본율)]
        e = 세기(구간)
        있 = np.where(e > max(바닥 * 3, e.max() * .025))[0]
        if not len(있):
            sys.exit(f'[자르기] {k + 1}번째 줄 자리에 소리가 없다')
        t0, t1 = max(lo, lo + 있[0] * .01 - 앞여백['대화']), min(hi, lo + 있[-1] * .01 + 뒤여백['대화'])
        y = x[int(t0 * 표본율):int(t1 * 표본율)].copy()
        fi, fo = int(.008 * 표본율), int(.04 * 표본율)
        y[:fi] *= np.linspace(0, 1, fi); y[-fo:] *= np.linspace(1, 0, fo)
        낸[판['번호들'][k]] = y
    return 낸

def 빠르게하기(y, 배수, 폴더, 이름, 길):
    """말 빠르기만 배수만큼 올린다(음높이는 그대로). 늘어난 앞뒤 빈자리는 다시 맞춘다."""
    if not 배수 or 배수 <= 1:
        return y
    들, 날 = 폴더 / f'_{이름}_전속.wav', 폴더 / f'_{이름}_후속.wav'
    쓰기(y, 들)
    돌리기(['ffmpeg', '-v', 'error', '-y', '-i', str(들), '-af', f'rubberband=tempo={배수}:pitchq=quality:transients=crisp', '-ar', str(표본율), '-ac', '1', '-c:a', 'pcm_f32le', str(날)])
    z = 풀기(날)
    들.unlink(); 날.unlink()
    return 다듬기(z, 앞여백[길], 뒤여백[길])

def 사슬걸기(y, 사슬, 폴더, 이름):
    들, 날 = 폴더 / f'_{이름}_전.wav', 폴더 / f'_{이름}_후.wav'
    쓰기(y, 들)
    돌리기(['ffmpeg', '-v', 'error', '-y', '-i', str(들), '-af', 사슬, '-ar', str(표본율), '-ac', '1', '-c:a', 'pcm_f32le', str(날)])
    z = 풀기(날)
    들.unlink(); 날.unlink()
    return z

def 거르기(y, 전화, 멀리, 폴더, 이름):
    """전화 줄이면 전화 음질로, 유리벽 너머 줄이면 멀리서 들리게 거른 배열. 둘 다 아니면 그대로."""
    if not 전화 and not 멀리:
        return y
    # 누르는 정도가 판마다 같도록 거르기 전에 봉우리를 −3dB로 맞춘다.
    y = y * (10 ** (-3 / 20) / max(float(np.abs(y).max()), 1e-6))
    사슬 = ((멀리울림 + ',' if 멀리 else '') + 전화거르기) if 전화 else 유리벽
    z = 사슬걸기(y, 사슬, 폴더, 이름)
    # 거른 뒤 꼬리에 남은 울림까지 다시 다듬지 않는다. 앞뒤 빈자리는 이미 정했다. 끝만 다시 닫는다.
    fo = int(.04 * 표본율); z[-fo:] *= np.linspace(1, 0, fo)
    return z

# ── 음색 ──
띠 = np.array([63 * 2 ** (k / 3) for k in range(0, 23)])  # 63Hz ~ 10kHz, 3분의 1 옥타브(1화 녹음이 24kHz mp3라 그 위는 비어 있다)

def 결(ys):
    """말이 있는 칸만 모아 잰 긴 평균 스펙트럼(dB), 3분의 1 옥타브 띠마다."""
    n, h = 4096, 1024
    창 = np.hanning(n)
    합, 칸수 = np.zeros(n // 2 + 1), 0
    for y in ys:
        if len(y) < n:
            continue
        틀 = np.lib.stride_tricks.sliding_window_view(y, n)[::h]
        에너지 = np.sqrt(np.mean(틀 ** 2, axis=1))
        쓸 = 틀[에너지 > max(에너지.max() * .05, 1e-5)]
        if len(쓸):
            합 += (np.abs(np.fft.rfft(쓸 * 창, axis=1)) ** 2).sum(axis=0); 칸수 += len(쓸)
    if not 칸수:
        sys.exit('[자르기] 음색을 잴 소리가 없다')
    주파수 = np.fft.rfftfreq(n, 1 / 표본율)
    평균 = 합 / 칸수
    out = []
    for f in 띠:
        안 = (주파수 >= f / 2 ** (1 / 6)) & (주파수 < f * 2 ** (1 / 6))
        out.append(10 * math.log10(float(평균[안].mean()) + 1e-20))
    return np.array(out)

def 결차이(a, b):
    """두 결의 차이를 125Hz~8kHz 띠에서, 전체 크기 차이를 빼고 잰 제곱평균(dB)."""
    안 = (띠 >= 125) & (띠 <= 8000)
    d = (a - b)[안]
    return round(float(np.sqrt(np.mean((d - d.mean()) ** 2))), 2)

def 음색곡선(원, 기준, 세기):
    """띠마다 더할 dB. 전체 크기는 바꾸지 않고(200Hz~4kHz 평균을 0으로), 이웃 띠와 고르게 펴고 ±9dB 안으로 묶는다."""
    d = (기준 - 원) * 세기
    d = np.convolve(np.pad(d, 1, mode='edge'), np.ones(3) / 3, mode='valid')
    안 = (띠 >= 200) & (띠 <= 4000)
    d = d - d[안].mean()
    return np.clip(d, -9, 9)

def 음색걸기(y, 곡선, 폴더, 이름):
    항 = ';'.join(f'entry({f:.0f},{g:.2f})' for f, g in zip(띠, 곡선))
    return 사슬걸기(y, f"firequalizer=gain_entry='entry(0,{곡선[0]:.2f});{항};entry(24000,{곡선[-1]:.2f})'", 폴더, 이름)

class 다시굳힘(Exception):
    """소리 데이터 안에 우연히 도구 이름과 같은 바이트가 생겨, 지우면 소리가 달라지는 경우."""

def 굳히기(wav, 낸):
    """mp3로 굳힌다. 파일 안의 도구 이름 네 글자를 지우되 소리가 한 표본도 달라지지 않는지 본다."""
    pcm = lambda p: 돌리기(['ffmpeg', '-v', 'error', '-i', str(p), '-f', 's16le', '-ac', '1', '-ar', '24000', '-']).stdout
    돌리기(['ffmpeg', '-v', 'error', '-y', '-fflags', '+bitexact', '-i', str(wav), '-map_metadata', '-1', '-map_chapters', '-1', '-vn', '-c:a', 'libmp3lame', '-flags:a', '+bitexact', '-b:a', '96k', '-ar', '24000', '-ac', '1', '-write_xing', '0', '-id3v2_version', '0', '-write_id3v1', '0', str(낸)])
    전 = pcm(낸)
    b = 낸.read_bytes().replace(b'LAME', b'UUUU')
    낸.write_bytes(b)
    if pcm(낸) != 전:
        raise 다시굳힘(낸.name)
    남 = [n.decode() for n in 도구이름 if n in b] + (['ID3'] if b[:3] == b'ID3' else []) + (['TAG'] if b[-128:-125] == b'TAG' else [])
    if 남:
        sys.exit(f'[자르기] 파일에 만든 정보가 남았다: {낸.name} {남}')

def 맞추기(y, 목표, 낸, 폴더):
    """배열을 목표 크기의 mp3로. 다 만든 mp3를 다시 재서 0.15dB 넘게 어긋나면 한 번 더 맞춘다. 돌려주는 것은 (크기, 봉우리)."""
    날 = 폴더 / f'_{낸.stem}_날.wav'
    쓰기(y, 날)
    I, P = 크기(날)
    g = 목표 - I
    for 번 in range(16):
        중 = 폴더 / f'_{낸.stem}_24k.wav'
        사슬 = f'volume={g:.2f}dB' + (f',alimiter=level=disabled:limit={10 ** (-1.8 / 20):.4f}:attack=2:release=40' if P + g > -1.8 else '')
        돌리기(['ffmpeg', '-v', 'error', '-y', '-i', str(날), '-af', 사슬, '-ar', '24000', '-ac', '1', '-c:a', 'pcm_s16le', str(중)])
        try:
            굳히기(중, 낸)
        except 다시굳힘:
            # 소리 데이터 속 우연한 네 바이트다. 이득을 0.01dB 바꾸면 굳힌 바이트가 달라져 우연이 사라진다(크기 오차 안).
            if 번 == 15:
                sys.exit(f'[자르기] 도구 이름을 지우다 소리가 달라졌다: {낸.name}')
            g += (번 + 1) * (.01 if 번 % 2 else -.01)   # 이득은 0.01dB까지만 적히므로 −.01, +.01, −.02, +.02…로 벌려 늘 다른 값을 쓴다
            continue
        finally:
            중.unlink(missing_ok=True)
        I2, P2 = 크기(낸)
        if abs(I2 - 목표) <= .15:
            break
        g += 목표 - I2
    날.unlink()
    return I2, P2

def 초(p):
    return round(float(돌리기(['ffprobe', '-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', str(p)], text=True).stdout), 2)

def 크레딧적기(작업, 일, 값):
    """굽기.mjs와 같은 장부(작업 폴더의 크레딧.json)에 쓴 값을 한 줄 더한다."""
    파일 = pathlib.Path(작업) / '크레딧.json'
    장부 = json.loads(파일.read_text(encoding='utf-8')) if 파일.exists() else []
    장부.append({'때': datetime.datetime.now(datetime.timezone.utc).strftime('%Y-%m-%dT%H:%M:%S.000Z'), '일': 일, '크레딧': 값})
    임시 = pathlib.Path(str(파일) + '.tmp'); 임시.write_text(json.dumps(장부, ensure_ascii=False, indent=1), encoding='utf-8'); os.replace(임시, 파일)

작업폴더 = None

def 서버귀(p, 더할=()):
    """일레븐랩스 scribe_v2로 한 줄을 받아 적는다. 열쇠 값은 찍지 않는다."""
    열쇠 = (pathlib.Path.home() / 'SYNK_보안' / 'elevenlabs.txt').read_text(encoding='utf-8').split()[-1]
    금 = uuid.uuid4().hex
    몸 = b''.join(f'--{금}\r\nContent-Disposition: form-data; name="{k}"\r\n\r\n{v}\r\n'.encode() for k, v in (('model_id', 'scribe_v2'), ('language_code', 'ko'), ('tag_audio_events', 'false'), *(('keyterms', n) for n in (*이름들, *더할))))
    몸 += f'--{금}\r\nContent-Disposition: form-data; name="file"; filename="a.mp3"\r\nContent-Type: audio/mpeg\r\n\r\n'.encode() + p.read_bytes() + f'\r\n--{금}--\r\n'.encode()
    요청 = urllib.request.Request('https://api.elevenlabs.io/v1/speech-to-text', data=몸, headers={'xi-api-key': 열쇠, 'content-type': f'multipart/form-data; boundary={금}'})
    try:
        with urllib.request.urlopen(요청, timeout=90) as 답:
            값 = 답.headers.get('character-cost') or 답.headers.get('x-character-count')
            if 작업폴더:
                크레딧적기(작업폴더, f'받아쓰기_{p.parent.name}_{p.stem}', int(값) if 값 and 값.isdigit() else None)
            return json.loads(답.read())['text'].strip()
    except OSError as 탈:  # 둘째 귀를 못 부르면 그 줄은 맞다고 하지 않는다
        return f'(서버 귀를 부르지 못함: {탈})'

def 엉킴(파일들):
    """tools/목소리엉킴.py로 줄마다 엉킨 비율(%)과 가운데 기본음(Hz)."""
    r = 돌리기([sys.executable, '-X', 'utf8', str(뿌리 / 'tools' / '목소리엉킴.py'), '--json', '--no-pitch', *map(str, 파일들)], check=False, text=True, encoding='utf-8', errors='replace')
    try:
        return {pathlib.Path(x['파일']).name: x for x in json.loads(r.stdout)}
    except ValueError:
        return {}

def 빠르기(말, p):
    """1초에 읽은 글자 수(한글 음절 ÷ 말이 있는 길이)."""
    a, b = 말자리(풀기(p))
    길이 = ((b - a) * .01 + .02) if a is not None else 0
    return round(len(re.findall(r'[가-힣]', 말)) / 길이, 1) if 길이 else 0

def 귀세우기():
    spec = importlib.util.spec_from_file_location('받아쓰기장치', 뿌리 / 'tools' / 'lib' / '받아쓰기장치.py')
    모듈 = importlib.util.module_from_spec(spec); sys.modules['받아쓰기장치'] = 모듈; spec.loader.exec_module(모듈)
    모델, _ = 모듈.모델열기('large-v3', cpu_threads=코어)
    def 듣기(귀, p):
        if 귀 == 'scribe_v2':
            return 서버귀(p)
        return ' '.join(s.text.strip() for s in 모델.transcribe(str(p), language='ko', beam_size=5, condition_on_previous_text=False, initial_prompt=', '.join(이름들) + '.')[0])
    def 받아쓰기(L, p):
        들은 = []
        for 귀 in 귀들:
            글 = 듣기(귀, p); m = 맞음(L['말'], 글, L.get('견줄')); 들은.append((귀, 글, m))
            if m == 1:
                break
        return 들은
    return 받아쓰기

def 후보모드(P, 받아쓰기):
    놓을곳 = pathlib.Path(P['놓을곳'])
    파일 = 놓을곳 / '후보표.json'
    표 = {}
    줄표 = {L['번호']: L for L in P['줄']}
    for 키, 판 in P['판'].items():
        잘린 = 자르기(판, 판대본(P, 판), '대화')
        폴더 = 놓을곳 / 키; 폴더.mkdir(parents=True, exist_ok=True)
        줄들 = []
        for n in 판['번호들']:
            L = 줄표[n]
            p = 폴더 / f"{n:02d}.mp3"
            y = 거르기(잘린[n], L['전화'], L['멀리'], 폴더, f"{n:02d}")
            I, Pk = 맞추기(y, L['크기'], p, 폴더)
            들은 = 받아쓰기(L, p)
            줄들.append({'번호': n, '말': L['말'], '파일': str(p), '초': 초(p), '크기': I, '빠르기': 빠르기(L['말'], p), '받아쓰기': [{'귀': g, '글': t, '맞음': m} for g, t, m in 들은], '맞음': 들은[-1][2]})
        재기 = 엉킴([pathlib.Path(x['파일']) for x in 줄들])
        for x in 줄들:
            e = 재기.get(pathlib.Path(x['파일']).name, {})
            x['엉킴'] = round(e.get('엉킨비율', -1), 1); x['기본음'] = round(e.get('중앙기본음', 0) or 0)
        맞은 = sum(1 for x in 줄들 if x['맞음'] == 1)
        기본음 = [x['기본음'] for x in 줄들 if x['기본음']]
        표[키] = {'이름': 판['이름'], 'id': 판['id'], '묶음': 판.get('묶음'), '맞은줄': 맞은, '줄수': len(줄들), '빠르기': round(float(np.median([x['빠르기'] for x in 줄들])), 1),
                 '기본음': round(float(np.median(기본음))) if 기본음 else 0, '엉킴': round(float(np.median([x['엉킴'] for x in 줄들])), 1), '줄': 줄들}
        print(f"{P['머리']} {판['이름']}: 받아쓰기 {맞은}/{len(줄들)} · 1초에 {표[키]['빠르기']}자 · 기본음 {표[키]['기본음']}Hz · 엉킴 {표[키]['엉킴']}%", flush=True)
        for x in 줄들:
            print(f"   {x['번호']:2d} {x['초']:5.2f}초 {x['빠르기']:4.1f}자/초 {'맞음' if x['맞음'] == 1 else '다름'} 「{x['받아쓰기'][-1]['글']}」", flush=True)
        파일.write_text(json.dumps(표, ensure_ascii=False, indent=1), encoding='utf-8')  # 후보마다 적어, 중간에 끊겨도 잰 값이 남는다
    print(f"[자르기] {P['머리']} 후보 {len(표)}명을 쟀다: {파일}")
    return 0

def 놓기모드(P, 받아쓰기):
    작업, 놓을곳 = pathlib.Path(P['작업']), pathlib.Path(P['놓을곳'])
    잘린 = {t: 자르기(판, 판대본(P, 판) if P['길'] == '대화' else None, P['길']) for t, 판 in P['판'].items()}
    # 같은 역의 계획 여럿(줄 하나를 두 판으로 견줄 때)이 서로의 자른 소리를 덮지 않게, 쓰는 판 이름까지 폴더에 넣는다.
    앞 = 작업 / '놓기전' / P['머리'] / '+'.join(sorted({L['판'] for L in P['줄']})); 앞.mkdir(parents=True, exist_ok=True)
    날것 = {}
    for L in P['줄']:
        y = 잘린[L['판']].get(L['번호'])
        if y is None:
            sys.exit(f"[자르기] {L['파일']} 판 {L['판']}에 소리가 없다")
        날것[L['번호']] = 빠르게하기(y, L.get('빠르게', 1), 앞, L['파일'], P['길'])
    음색값 = None
    if P.get('음색'):
        기준 = 결([풀기(f) for f in P['음색']['기준']])
        원 = 결(list(날것.values()))
        곡선 = 음색곡선(원, 기준, P['음색']['세기'])
        날것 = {n: 음색걸기(y, 곡선, 앞, f'{P["머리"]}-{n:02d}') for n, y in 날것.items()}
        뒤 = 결(list(날것.values()))
        음색값 = {'전': 결차이(원, 기준), '뒤': 결차이(뒤, 기준), '곡선': {f'{f:.0f}Hz': round(float(g), 1) for f, g in zip(띠, 곡선)}}
        print(f"[자르기] {P['머리']} 음색 보정: 1화 녹음과의 결 차이 {음색값['전']}dB → {음색값['뒤']}dB", flush=True)
        (앞 / '음색.json').write_text(json.dumps(음색값, ensure_ascii=False, indent=1), encoding='utf-8')
    낸, 다름 = [], []
    for L in P['줄']:
        p = 앞 / L['파일']
        y = 거르기(날것[L['번호']], L['전화'], L['멀리'], 앞, L['파일'])
        I, Pk = 맞추기(y, L['크기'], p, 앞)
        들은 = 받아쓰기(L, p)
        귀, 글, m = 들은[-1]
        # 배역표가 미리 적어 둔 꼴로만 다르게 들렸으면 놓되, 그 까닭을 기록에 남긴다.
        허용 = {글만(x) for x in L.get('허용') or []}
        인정 = m != 1 and bool(허용) and all(글만(x[1]) in 허용 for x in 들은)  # 들은 귀가 모두 그 꼴로 적었을 때만
        print(f"{L['파일']} 판 {L['판']} {초(p)}초 {I:.1f}LUFS " + ('맞음' if m == 1 else f"대본과 다르지만 배역표가 인정한 꼴 {[x[1] for x in 들은]}" if 인정 else f"다르게 들림 {[x[1] for x in 들은]}"), flush=True)
        줄 = {'번호': L['번호'], '말': L['말'], '되묻기': bool(L['되묻기']), '파일': L['파일'], '초': 초(p)}
        if L.get('id'):
            줄['id'] = L['id']
        줄['전화'] = bool(L['전화'])
        if L.get('멀리'):
            줄['멀리'] = True
        if L.get('사람'):
            줄['사람'] = L['사람']; 줄['목소리'] = L['목소리']
        if L.get('일부러틀림'):
            줄['일부러틀림'] = True
        줄['받아쓰기'] = 글 if m == 1 or 인정 else 들은[0][1]
        줄['맞음'] = 1 if m == 1 else 맞음(L['말'], 글 if 인정 else 들은[0][1], L.get('견줄'))
        if 인정:
            줄['인정'] = L['허용까닭']
        메모 = []
        if L['읽기'] != L['말']:
            메모.append(f"굽는 글은 문장 부호만 바꿔 「{L['읽기']}」로 썼다" if 글만(L['읽기']) == 글만(L['말']) else f"굽는 글에서는 「{L['읽기']}」로 풀어 읽혔다")
        if (L.get('빠르게') or 1) > 1:
            메모.append(f"구운 뒤 말 빠르기만 {L['빠르게']}배로 올렸다(음높이는 그대로)")
        if 메모:
            줄['메모'] = '. '.join(메모)
        낸.append(줄)
        if m != 1 and not 인정:
            다름.append(L['번호'])
    if 다름:
        print(f"[자르기] {P['머리']}: {다름}번 줄이 대본과 다르게 들려 아무것도 놓지 않았다. 자른 소리는 {앞}에 있다.")
        (앞 / '받아쓰기.json').write_text(json.dumps(낸, ensure_ascii=False, indent=1), encoding='utf-8')
        return 4
    놓을곳.mkdir(parents=True, exist_ok=True)
    for L in P['줄']:
        임시 = 놓을곳 / (L['파일'] + '.tmp'); 임시.write_bytes((앞 / L['파일']).read_bytes()); os.replace(임시, 놓을곳 / L['파일'])
    머리글 = {'역': P['역'], '목소리판': P['목소리판']}
    if P.get('원본'):
        머리글['원본'] = P['목소리판'] + '.mp3'
    머리글.update({'모델': P['모델'], '설정': P['설정'], '만든날': P['만든날']})
    if 음색값:
        머리글['마감'] = P['음색']['까닭']
    판들 = sorted({L['판'] for L in P['줄']})
    메모 = []
    사람들 = {}
    for L in P['줄']:
        if L.get('사람'):
            사람들.setdefault(L['사람'], []).append(str(L['번호']))
    if 사람들:
        메모.append('줄마다 다른 사람이다(대본 「줄마다 다른 사람」). 사람마다 따로 이어 읽혔다: ' + ', '.join(f"{k} {', '.join(v)}번" for k, v in 사람들.items()))
        판들 = sorted({L['판'].split('_')[0] for L in P['줄']})
    if len(판들) > 1 or 판들[0] != 'a':
        메모.append('줄마다 고른 판: ' + ', '.join(f"{L['번호']}번 {L['판'].split('_')[0]}" for L in P['줄']))
    if P['길'] == '한줄':
        메모.append('모든 줄에 지문에 맞춘 연기 꼬리표를 붙였다(3화와 같다)')
    if any(L['전화'] for L in P['줄']):
        메모.append('전화 줄은 300~3400Hz로 거르고 가볍게 눌렀다(3화와 같다)')
    if any(L['멀리'] and not L['전화'] for L in P['줄']):
        메모.append('유리벽 너머 줄은 연습실 울림을 더하고 2.6kHz 위를 깎아 멀리서 들리게 했고, 대사보다 4dB 작게 두었다')
    if 메모:
        머리글['메모'] = '. '.join(메모)
    기록 = 놓을곳 / f"{P['머리']}.json"; 임시 = pathlib.Path(str(기록) + '.tmp')
    임시.write_text(json.dumps({**머리글, '줄': 낸}, ensure_ascii=False, indent=1) + '\n', encoding='utf-8', newline='\n')
    os.replace(임시, 기록)
    print(f"[자르기] {P['머리']}: {len(낸)}줄을 {놓을곳}에 놓았다.")
    return 0

def main(계획파일들):
    global 작업폴더
    계획들 = [json.loads(pathlib.Path(p).read_text(encoding='utf-8')) for p in 계획파일들]
    작업폴더 = 계획들[0]['작업']
    미리정렬(계획들)
    받아쓰기 = 귀세우기()
    나감 = []
    for P in 계획들:  # 한 역이 걸려도 나머지 역은 끝까지 본다
        try:
            나감.append(후보모드(P, 받아쓰기) if P['모드'] == '후보' else 놓기모드(P, 받아쓰기))
        except SystemExit as 탈:
            print(f"[자르기] {P['머리']}: {탈.code}", flush=True)
            나감.append(1)
    return 1 if 1 in 나감 else max(나감)

if __name__ == '__main__':
    if len(sys.argv) < 2:
        sys.exit('쓰는 법: python -X utf8 줄자르기.py <계획.json…>')
    sys.exit(main(sys.argv[1:]))
