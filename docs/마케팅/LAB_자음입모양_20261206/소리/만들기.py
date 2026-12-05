# LAB 영어 E56 「ㄱ ㄴ ㅁ ㅅ ㅇ」 소리 — 음악만 자른다. 효과음(뽁 · 쿵 · 쾅 · 와르르 · 반짝 · 한숨 · 손뼉)은 앞 LAB 편들의 sfx를 그대로 가져왔다(remotion/public/sfx).
# 바탕 소리는 만들지 않는다(11-27 결정 「바탕 소리는 실제 녹음만」 · 올리기 전 검사 ㉔).
# 음악은 보유곡 「따뜻_118」 0초부터 편 길이까지(빈 마디 없는 0~62초 안 — 지난 영어 편 E60 밝은_052 · E55 Toddler-Kids와 다른 곡, BGM README 「곡 안 빈 마디」).
# 만들기(저장소 뿌리에서): python -X utf8 docs/마케팅/LAB_자음입모양_20261206/소리/만들기.py
import os
import re
import subprocess

여기 = os.path.dirname(os.path.abspath(__file__))
뿌리 = os.path.abspath(os.path.join(여기, '..', '..', '..', '..'))
FILM = float(re.search(r'export const FILM = ([0-9.]+)', open(os.path.join(여기, '..', 'remotion', 'src', 'e56', 'data.ts'), encoding='utf-8').read()).group(1))
bgm = os.path.join(뿌리, 'docs', '홍보물', 'BGM', '따뜻_118.wav')
if not os.path.exists(bgm):
    bgm = os.path.join('C:/Users/q1212/Documents/SYNK-appsscript', 'docs', '홍보물', 'BGM', '따뜻_118.wav')
out = os.path.join(여기, '..', 'remotion', 'public', 'bgm.wav')
subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-i', bgm, '-t', str(FILM), '-af', f'afade=t=in:d=0.2,afade=t=out:st={FILM - 0.6}:d=0.6', '-ar', '48000', '-ac', '2', out], check=True)
print('bgm.wav', FILM, '초')
