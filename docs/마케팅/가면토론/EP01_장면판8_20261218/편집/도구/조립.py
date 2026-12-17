"""가면 토론 30초 장면판 조립 — 편집/편집표.json을 읽어 ffmpeg 한 번으로 1920×1080 24fps 30초 mp4를 낸다.
컷: 영상 파일(시작점 in, 길이 dur) 또는 정지 그림. 소리: 컷마다 Omni 원음(크기), 진행 목소리, 틱 · 붐, 방 소리, 배경음악. 말자막 PNG를 시각대로 얹는다.
사용: python -I -X utf8 조립.py <편 폴더>
"""
import json, os, subprocess, sys

편 = sys.argv[1]
표 = json.load(open(os.path.join(편, '편집', '편집표.json'), encoding='utf-8'))
W, H, FPS = 1920, 1080, 24
총 = 표['총']

입력 = []
def 넣기(args):
    입력.append(args)
    return len(입력) - 1

v줄 = []
a줄 = []
꼬리 = []
무음수 = [0]
def 늦춤(앞글, 초, 이름):
    """[앞글] 소리를 초만큼 늦춰 [이름]으로(adelay 대신 anullsrc+concat — 현장 카드 VID-ED-02)."""
    if 초 <= 0.0005:
        a줄.append(f"{앞글}apad=whole_dur={총},atrim=0:{총}[{이름}]")
        return
    무음수[0] += 1
    z = f"z{무음수[0]}"
    a줄.append(f"anullsrc=r=48000:cl=stereo,atrim=0:{초:.3f}[{z}]")
    a줄.append(f"[{z}]{앞글}concat=n=2:v=0:a=1,apad=whole_dur={총},atrim=0:{총}[{이름}]")
# 컷마다 장 수를 정확히 끊는다(12-15): 시간(duration)으로 자르면 장 단위로 안 떨어지는 컷마다 한 장씩 남아
# 1분 35초 판 끝에서 영상이 소리보다 0.47초 늦었다(입모양검사 · 아스트라 직시청). 컷 k는 round(t·24)장째부터 다음 컷 시작 장까지다.
def 장(초):
    return int(round(초 * FPS))
for k, c in enumerate(표['컷']):
    c['장시작'] = 장(c['t'])
    c['장수'] = 장(c['t'] + c['dur']) - c['장시작']
for k, c in enumerate(표['컷']):
    if c.get('그림'):
        i = 넣기(['-loop', '1', '-t', str(c['dur'] + 1), '-i', os.path.join(편, c['그림'])])
        앞검정 = c.get('앞검정', 0)
        f = f"[{i}:v]scale={W}:{H}:flags=lanczos,setsar=1,format=yuv420p,setpts=PTS-STARTPTS,fps={FPS},trim=end_frame={c['장수']},setpts=N/({FPS}*TB)"
        if 앞검정:
            f += f",drawbox=x=0:y=0:w=iw:h=ih:color=0x0a0a0a@1:t=fill:enable='lt(t,{앞검정})'"
        v줄.append(f + f"[v{k}]")
    else:
        i = 넣기(['-i', os.path.join(편, c['영상'])])
        밀기 = ''
        if c.get('밀기'):
            밀기 = f",scale=w='trunc({W}*(1+{c['밀기']}*t/{c['dur']})/2)*2':h=-2:eval=frame:flags=lanczos,crop={W}:{H}"
        끝 = f"v{k}" if not c.get('되붙임') else f"vp{k}"
        v줄.append(f"[{i}:v]tpad=stop_mode=clone:stop_duration=3,trim=start_frame={장(c['in'])}:end_frame={장(c['in']) + c['장수']},setpts=N/({FPS}*TB),fps={FPS},scale={W}:{H}:flags=lanczos,setsar=1{',hflip' if c.get('좌우') else ''}{밀기},format=yuv420p[{끝}]")   # 좌우: 시선 방향을 앞 컷에 맞추려고 판을 거울로 뒤집는다
        if c.get('되붙임'):   # 고정 카메라 컷에서 뭉개진 장면 속 글자 자리에 시작 그림의 같은 조각을 되붙인다(1920×1080 좌표)
            b = c['되붙임']
            j = 넣기(['-loop', '1', '-t', str(c['dur'] + 1), '-i', os.path.join(편, b['그림'])])
            v줄.append(f"[{끝}][{j}:v]overlay={b['x']}:{b['y']}:shortest=1,format=yuv420p[v{k}]")
        if c.get('소리크기', 0) > 0:
            a줄.append(f"[{i}:a]atrim=start={장(c['in']) / FPS + c.get('소리앞', 0):.4f}:duration={c['장수'] / FPS:.4f},asetpts=PTS-STARTPTS,aformat=sample_rates=48000:channel_layouts=stereo,"
                       f"afade=t=in:d=0.03,afade=t=out:st={max(0, c['장수'] / FPS - 0.06):.4f}:d=0.06,volume={c['소리크기']}[ac{k}]")
            늦춤(f"[ac{k}]", c['장시작'] / FPS, f"a{k}")
            꼬리.append(f"[a{k}]")

v이음 = ''.join(f"[v{k}]" for k in range(len(표['컷'])))
v줄.append(f"{v이음}concat=n={len(표['컷'])}:v=1:a=0[vc]")

# 말자막
앞 = 'vc'
for j, s in enumerate(표['자막']):
    i = 넣기(['-loop', '1', '-t', str(총), '-i', os.path.join(편, '편집', '자막', s['이름'] + '.png')])
    v줄.append(f"[{앞}][{i}:v]overlay=0:0:enable='between(t,{s['from']},{s['to']})'[vs{j}]")
    앞 = f'vs{j}'

# 소리 조각(진행 · 틱 · 붐)
for j, s in enumerate(표['소리']):
    i = 넣기(['-i', os.path.join(편, s['파일'])])
    자름 = ''
    if 'dur' in s:
        자름 = f"atrim=start={s.get('in', 0)}:duration={s['dur']},asetpts=PTS-STARTPTS,afade=t=in:d=0.02,afade=t=out:st={s['dur'] - 0.08:.3f}:d=0.08,"
    a줄.append(f"[{i}:a]aformat=sample_rates=48000:channel_layouts=stereo,{자름}asetpts=PTS-STARTPTS,volume={s['크기']}[sc{j}]")
    늦춤(f"[sc{j}]", s['t'], f"s{j}")
    꼬리.append(f"[s{j}]")

# 바탕: 방 소리, 배경음악(크기 곡선)
for q, b in enumerate([표['방소리']] if isinstance(표.get('방소리'), dict) else 표.get('방소리') or []):   # 자리마다 나눠 깐다
    i = 넣기(['-stream_loop', '-1', '-i', b['파일']])
    st = b.get('시작', 0); d = round(b.get('끝', 총) - st, 3)
    a줄.append(f"[{i}:a]aformat=sample_rates=48000:channel_layouts=stereo,atrim=0:{d},asetpts=PTS-STARTPTS,volume={b['크기']},afade=t=in:d=0.05,afade=t=out:st={max(0, d - 0.15):.3f}:d=0.15[rr{q}]")
    늦춤(f"[rr{q}]", st, f"rt{q}")
    꼬리.append(f"[rt{q}]")
m = 표['음악']
i = 넣기(['-ss', str(m['시작']), '-i', m['파일']])
곡선 = m['곡선']  # [[t, 크기], …] 사이를 직선으로
식 = str(곡선[-1][1])
for (t0, g0), (t1, g1) in reversed(list(zip(곡선, 곡선[1:]))):
    식 = f"if(between(t,{t0},{t1}),{g0}+({g1}-{g0})*(t-{t0})/({t1}-{t0}),{식})"
a줄.append(f"[{i}:a]aformat=sample_rates=48000:channel_layouts=stereo,atrim=0:{총},asetpts=PTS-STARTPTS,volume='{식}':eval=frame,afade=t=out:st={총 - m.get('끝페이드', 1.5)}:d={m.get('끝페이드', 1.5)}[mu]")
꼬리.append('[mu]')
a줄.append(f"{''.join(꼬리)}amix=inputs={len(꼬리)}:normalize=0:duration=longest,atrim=0:{총},alimiter=limit=0.74,loudnorm=I=-16:TP=-1.5:LRA=11[ao]")

그래프 = ';'.join(v줄 + a줄)
open(os.path.join(편, '편집', '_그래프.txt'), 'w', encoding='utf-8').write(그래프)
cmd = ['ffmpeg', '-y', '-v', 'error']
for a in 입력: cmd += a
밖 = os.path.join(편, '편집', 표.get('밖', '가면토론_장면판_30초.mp4'))
cmd += ['-/filter_complex', os.path.join(편, '편집', '_그래프.txt'), '-map', f'[{앞}]', '-map', '[ao]', '-t', str(총),
        '-c:v', 'libx264', '-preset', 'slow', '-crf', '16', '-pix_fmt', 'yuv420p', '-r', str(FPS), '-c:a', 'aac', '-b:a', '256k', '-ar', '48000', 밖]
r = subprocess.run(cmd, capture_output=True, text=True, encoding='utf-8', errors='replace')
if r.returncode:
    print(r.stderr[-3000:]); sys.exit(1)
print('밖', 밖)
