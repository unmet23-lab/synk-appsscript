# 한 번에 이어 읽힌 소리를 줄마다 자르고, 자른 소리를 다시 받아 적어 대본과 대 본다. 모두 맞을 때만 놓을 곳에 한꺼번에 놓는다(2026-12-15).
#   python -X utf8 줄자르기.py <계획.json>      굽기.mjs가 계획을 써서 부른다
# 계획: { 머리, 역, 목소리판, 빠르게, 작업, 놓을곳, 대본:[줄 글 차례대로], 줄:[{번호, 말, 되묻기, 파일, 판}], 판:{a:{소리, 경계:[[시작,끝],…]|null}} }
#   · 자르는 자리: 낱말 시각(tools/대본정렬.py)으로 앞 줄의 끝과 다음 줄의 시작을 찾고, 그 사이에서 가장 조용한 곳을 고른다.
#     공식 API가 준 줄 경계가 있으면 그 근처를, 없으면(힉스필드) 한가운데를 먼저 본다.
#   · 크기는 -18 LUFS, 봉우리는 -1.8dB 안쪽, 24kHz 모노 96k mp3. 만든 도구 이름과 꼬리표를 남기지 않는다.
#   · 받아쓰기는 이 컴퓨터의 faster-whisper(large-v3)로 듣고, 다르면 일레븐랩스 scribe_v2로 한 번 더 듣는다(한 줄에 1~3크레딧).
#     첫 귀는 짧은 추임새를 빠뜨리거나 「맡고」를 소리가 같은 「맞고」로 적곤 한다. 어느 귀에도 대본을 알려 주지 않는다.
# 나가는 값: 0 모두 놓음, 4 대본과 다르게 들린 줄이 있어 놓지 않음, 그 밖은 고장
import difflib, json, math, os, pathlib, re, subprocess, sys, urllib.request, uuid
# 이 컴퓨터를 다른 작업과 나눠 쓴다. 낱말 시각과 받아쓰기는 코어 여섯만 쓴다(numpy를 부르기 전에 정해야 듣는다).
코어 = 6
for _이름 in ('OMP_NUM_THREADS', 'MKL_NUM_THREADS', 'OPENBLAS_NUM_THREADS'):
    os.environ.setdefault(_이름, str(코어))
import numpy as np

뿌리 = pathlib.Path(__file__).resolve().parents[4]
표본율 = 48000
귀들 = ('large-v3', 'scribe_v2')
# 귀에 미리 알려 주는 것은 지어낸 이름뿐이다(모르면 「녹틴이」를 소리대로 「녹티니」로 적는다).
이름들 = ('새솔대학교', '리벳', '녹틴', '하린', '서하', '지호')
도구이름 = (b'Lavf', b'Lavc', b'LAME', b'eleven', b'ElevenLabs', b'higgsfield')

def 글만(s):
    """띄어쓰기와 문장 부호를 빼고, 숫자로 적힌 것은 읽는 말로 바꿔 견준다."""
    for a, b in (('1차', '일차'), ('12시', '열두시'), ('12 시', '열두시'), ('3번', '세번'), ('3 번', '세번'), ('1명', '한명'), ('5명', '다섯명'), ('5 명', '다섯명'), ('1번', '한번')):
        s = s.replace(a, b)
    return re.sub(r'[^가-힣0-9a-zA-Z]', '', s)

def 맞음(말, 글):
    return round(difflib.SequenceMatcher(None, 글만(말), 글만(글), autojunk=False).ratio(), 3)

def 돌리기(args, **kw):
    return subprocess.run(args, check=True, capture_output=True, **kw)

def 풀기(p, sr=표본율):
    return np.frombuffer(돌리기(['ffmpeg', '-v', 'error', '-i', str(p), '-f', 'f32le', '-ac', '1', '-ar', str(sr), '-']).stdout, dtype=np.float32).copy()

def 세기(x):
    h, w = int(.01 * 표본율), int(.02 * 표본율)
    n = max(1, (len(x) - w) // h + 1)
    return np.array([math.sqrt(float(np.mean(x[k * h:k * h + w] ** 2)) + 1e-12) for k in range(n)])

def 크기(p):
    """짧은 줄은 이어 붙여 재야 흔들리지 않는다."""
    o = subprocess.run(['ffmpeg', '-hide_banner', '-nostats', '-stream_loop', '12', '-i', str(p), '-af', 'ebur128=peak=true', '-f', 'null', '-'], capture_output=True, text=True, encoding='utf-8', errors='replace').stderr
    return float(re.findall(r'I:\s+(-?[\d.]+) LUFS', o)[-1]), float(re.findall(r'Peak:\s+(-?[\d.]+) dBFS', o)[-1])

def 정렬(소리, 대본):
    """줄마다 (첫 낱말 시작, 마지막 낱말 끝)."""
    캐시 = pathlib.Path(str(소리) + '.정렬.json')
    if not 캐시.exists():
        요청 = pathlib.Path(str(소리) + '.요청.json')
        답 = pathlib.Path(str(소리) + '.답.json')
        요청.write_text(json.dumps([{'소리': str(소리).replace('\\', '/'), '글': ' '.join(대본), '언어': 'ko'}], ensure_ascii=False), encoding='utf-8')
        r = subprocess.run([sys.executable, '-X', 'utf8', str(뿌리 / 'tools' / '대본정렬.py'), '묶음', str(요청), '-o', str(답)], capture_output=True, text=True, encoding='utf-8', errors='replace')
        if r.returncode:
            sys.exit(f'[자르기] 낱말 시각을 재지 못했다: {(r.stderr or r.stdout)[-600:]}')
        캐시.write_text(json.dumps(json.loads(답.read_text(encoding='utf-8'))[0], ensure_ascii=False), encoding='utf-8')
        요청.unlink(); 답.unlink()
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

def 자르기(판, 대본, 빠르게, 폴더):
    """판 하나를 줄마다 wav로. 돌려주는 것은 줄 차례대로의 파일 길."""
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
    폴더.mkdir(parents=True, exist_ok=True)
    파일 = []
    for k in range(len(줄들)):
        lo, hi = 자리[k], 자리[k + 1]
        e = 세기(x[int(lo * 표본율):int(hi * 표본율)])
        있 = np.where(e > max(바닥 * 3, e.max() * .025))[0]
        if not len(있):
            sys.exit(f'[자르기] {k + 1}번 줄 자리에 소리가 없다')
        t0, t1 = max(lo, lo + 있[0] * .01 - .06), min(hi, lo + 있[-1] * .01 + .16)
        y = x[int(t0 * 표본율):int(t1 * 표본율)].copy()
        fi, fo = int(.008 * 표본율), int(.04 * 표본율)
        y[:fi] *= np.linspace(0, 1, fi); y[-fo:] *= np.linspace(1, 0, fo)
        날, 첫, 낸 = 폴더 / f'_{k + 1:02d}.f32', 폴더 / f'_{k + 1:02d}.wav', 폴더 / f'{k + 1:02d}.wav'
        y.astype(np.float32).tofile(날)
        돌리기(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(표본율), '-ac', '1', '-i', str(날), *(['-af', f'rubberband=tempo={빠르게}:pitchq=quality:transients=crisp'] if 빠르게 != 1 else []), '-c:a', 'pcm_f32le', str(첫)])
        I, P = 크기(첫); g = -18 - I
        돌리기(['ffmpeg', '-v', 'error', '-y', '-i', str(첫), '-af', f'volume={g:.2f}dB' + (f',alimiter=level=disabled:limit={10 ** (-1.8 / 20):.4f}:attack=2:release=40' if P + g > -1.8 else ''), '-ar', '24000', '-ac', '1', '-c:a', 'pcm_s16le', str(낸)])
        날.unlink(); 첫.unlink(); 파일.append(낸)
    return 파일

def 굳히기(wav, 낸):
    """mp3로 굳힌다. 파일 안의 도구 이름 네 글자를 지우되 소리가 한 표본도 달라지지 않는지 본다."""
    pcm = lambda p: 돌리기(['ffmpeg', '-v', 'error', '-i', str(p), '-f', 's16le', '-ac', '1', '-ar', '24000', '-']).stdout
    돌리기(['ffmpeg', '-v', 'error', '-y', '-fflags', '+bitexact', '-i', str(wav), '-map_metadata', '-1', '-map_chapters', '-1', '-vn', '-c:a', 'libmp3lame', '-flags:a', '+bitexact', '-b:a', '96k', '-ar', '24000', '-ac', '1', '-write_xing', '0', '-id3v2_version', '0', '-write_id3v1', '0', str(낸)])
    전 = pcm(낸)
    b = 낸.read_bytes().replace(b'LAME', b'UUUU')
    낸.write_bytes(b)
    if pcm(낸) != 전:
        sys.exit(f'[자르기] 도구 이름을 지우다 소리가 달라졌다: {낸.name}')
    남 = [n.decode() for n in 도구이름 if n in b] + (['ID3'] if b[:3] == b'ID3' else []) + (['TAG'] if b[-128:-125] == b'TAG' else [])
    if 남:
        sys.exit(f'[자르기] 파일에 만든 정보가 남았다: {낸.name} {남}')

def 초(p):
    return round(float(돌리기(['ffprobe', '-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', str(p)], text=True).stdout), 2)

def 서버귀(p):
    """일레븐랩스 scribe_v2로 한 줄을 받아 적는다. 열쇠 값은 찍지 않는다."""
    열쇠 = (pathlib.Path.home() / 'SYNK_보안' / 'elevenlabs.txt').read_text(encoding='utf-8').split()[-1]
    금 = uuid.uuid4().hex
    몸 = b''.join(f'--{금}\r\nContent-Disposition: form-data; name="{k}"\r\n\r\n{v}\r\n'.encode() for k, v in (('model_id', 'scribe_v2'), ('language_code', 'ko'), ('tag_audio_events', 'false'), *(('keyterms', n) for n in 이름들)))
    몸 += f'--{금}\r\nContent-Disposition: form-data; name="file"; filename="a.mp3"\r\nContent-Type: audio/mpeg\r\n\r\n'.encode() + p.read_bytes() + f'\r\n--{금}--\r\n'.encode()
    요청 = urllib.request.Request('https://api.elevenlabs.io/v1/speech-to-text', data=몸, headers={'xi-api-key': 열쇠, 'content-type': f'multipart/form-data; boundary={금}'})
    try:
        with urllib.request.urlopen(요청, timeout=90) as 답:
            return json.loads(답.read())['text'].strip()
    except OSError as 탈:  # 둘째 귀를 못 부르면 그 줄은 맞다고 하지 않는다
        return f'(서버 귀를 부르지 못함: {탈})'

def main(계획파일):
    P = json.loads(pathlib.Path(계획파일).read_text(encoding='utf-8'))
    작업, 놓을곳 = pathlib.Path(P['작업']), pathlib.Path(P['놓을곳'])
    잘린 = {t: 자르기(판, P['대본'], float(P.get('빠르게') or 1), 작업 / '자름' / f"{P['머리']}_{t}") for t, 판 in P['판'].items()}
    앞 = 작업 / '놓기전' / P['머리']; 앞.mkdir(parents=True, exist_ok=True)
    from faster_whisper import WhisperModel
    모델 = WhisperModel('large-v3', device='cpu', compute_type='int8', cpu_threads=코어)
    def 듣기(귀, p):
        if 귀 == 'scribe_v2':
            return 서버귀(p)
        return ' '.join(s.text.strip() for s in 모델.transcribe(str(p), language='ko', beam_size=5, condition_on_previous_text=False, initial_prompt=', '.join(이름들) + '.')[0])
    낸, 다름 = [], []
    for L in P['줄']:
        p = 앞 / L['파일']
        굳히기(잘린[L['판']][L['번호'] - 1], p)
        들은 = []
        for 귀 in 귀들:
            글 = 듣기(귀, p); m = 맞음(L['말'], 글); 들은.append(글)
            if m == 1: break
        print(f"{L['파일']} 판 {L['판']} {초(p)}초 " + ('맞음' if m == 1 else f"다르게 들림 {들은}"), flush=True)
        낸.append({'번호': L['번호'], '말': L['말'], '되묻기': bool(L['되묻기']), '파일': L['파일'], '초': 초(p), '받아쓰기': 글 if m == 1 else 들은[0], '맞음': 1 if m == 1 else 맞음(L['말'], 들은[0])})
        if m != 1: 다름.append(L['번호'])
    if 다름:
        print(f"[자르기] {P['머리']}: {다름}번 줄이 대본과 다르게 들려 아무것도 놓지 않았다. 자른 소리는 {앞}에 있다.")
        return 4
    놓을곳.mkdir(parents=True, exist_ok=True)
    for L in P['줄']:
        임시 = 놓을곳 / (L['파일'] + '.tmp'); 임시.write_bytes((앞 / L['파일']).read_bytes()); os.replace(임시, 놓을곳 / L['파일'])
    기록 = 놓을곳 / f"ep02-{P['머리']}.json"; 임시 = pathlib.Path(str(기록) + '.tmp')
    임시.write_text(json.dumps({'역': P['역'], '목소리판': P['목소리판'], '원본': P['목소리판'] + '.mp3', '줄': 낸}, ensure_ascii=False, indent=1) + '\n', encoding='utf-8', newline='\n')
    os.replace(임시, 기록)
    print(f"[자르기] {P['머리']}: {len(낸)}줄을 {놓을곳}에 놓았다.")
    return 0

if __name__ == '__main__':
    if len(sys.argv) != 2:
        sys.exit('쓰는 법: python -X utf8 줄자르기.py <계획.json>')
    sys.exit(main(sys.argv[1]))
