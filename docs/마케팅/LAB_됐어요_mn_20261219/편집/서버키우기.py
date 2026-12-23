"""편집이 쓰는 구간만 우리 비공개 서버(ZeroGPU)에서 1080p로 키운다. 이 PC 메모리는 거의 쓰지 않는다.
쓰는 법: python -X utf8 서버키우기.py <칸> <밑그림 720p> <처음 장> <끝 장> [묶음=53] [타일=1024] [GPU 초 상한=200]
나오는 것: <작업 폴더>/키움_<칸>_<처음>_<끝>.mkv (1080×1920, 24장/초, RGB). 다음은 서버판맞추기.py.
작업 폴더는 환경 변수 SYNK_KIUM, 없으면 아래 WORK. 45~95장에 ZeroGPU 몫 61~194초(한 장에 2초쯤)가 든다. 서버 코드는 비공개 Space 안에 있다."""
import importlib, json, os, subprocess, sys, time
sys.stdout.reconfigure(encoding='utf-8')
sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), *['..'] * 4, 'tools')))
hf = importlib.import_module('허깅페이스')
cid, src, a, b = sys.argv[1], sys.argv[2], int(sys.argv[3]), int(sys.argv[4])
batch = int(sys.argv[5]) if len(sys.argv) > 5 else 53
tile = int(sys.argv[6]) if len(sys.argv) > 6 else 1024
limit = int(sys.argv[7]) if len(sys.argv) > 7 else 200
WORK = os.environ.get('SYNK_KIUM') or r'D:\SYNK-tmp\lab_m115_up'; n = b - a + 1; name = f'{cid}_{a}_{b}'
os.makedirs(WORK, exist_ok=True)
clip = os.path.join(WORK, f'보냄_{cid}_{a}_{b}.mkv')
subprocess.run(['ffmpeg', '-nostdin', '-v', 'error', '-y', '-i', src, '-vf',
                f"select='between(n\\,{a}\\,{b})',setpts=N/24/TB,scale=flags=accurate_rnd+full_chroma_int,format=gbrp",
                '-an', '-r', '24', '-c:v', 'libx264rgb', '-crf', '0', '-preset', 'veryfast', clip], check=True, stdin=subprocess.DEVNULL)


def 재기(p):
    r = subprocess.run(['ffprobe', '-v', 'error', '-select_streams', 'v:0', '-count_packets', '-show_entries', 'stream=width,height,nb_read_packets,r_frame_rate', '-of', 'json', p], capture_output=True, text=True)
    s = json.loads(r.stdout)['streams'][0]; return s['width'], s['height'], int(s['nb_read_packets']), s['r_frame_rate']


assert 재기(clip) == (720, 1280, n, '24/1'), 재기(clip)
t = time.time()
out = hf.지키며_부르기('q121235/synk-video-upscale', api='/upscale_clip', 인자=[{'$파일': clip}, 1080, batch, 4, tile, 42, limit],
                 예상초=limit, 배수=1, 받을곳=os.path.join(WORK, '받음_' + name), 메모=f'LAB 됐어요 {name} 업스케일')
got, note = out['결과']
got = got['path'] if isinstance(got, dict) else got
print(name, '왕복', round(time.time() - t, 1), '초 · 쓴', out.get('쓴초'), '초 · 남은', out.get('남은초'), '초'); print(note)
if 재기(got) != (1080, 1920, n, '24/1'):
    sys.exit(f'받은 클립이 다르다 {재기(got)}')
mid = os.path.join(WORK, f'키움_{name}.mkv')
if os.path.exists(mid): os.remove(mid)
os.rename(got, mid) if os.path.splitdrive(got)[0].upper() == 'D:' else __import__('shutil').move(got, mid)
os.remove(clip)
print('→', mid)
