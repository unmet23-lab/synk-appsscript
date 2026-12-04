# 실험 화면 조각 · 목소리 · 효과음 · 배경음 · 자료 쪽 그림을 remotion/public으로 모은다(12-04 Y88).
#   python -I 시안/재료모으기.py   (편 폴더에서)
# 실험 원본 화면은 git 밖 C:/Users/q1212/ego/yuhobuilds-checkout-20261204/ 에 있다(시크릿 대화라 계정 이름 없음).
import os, shutil, subprocess
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
EP = os.path.dirname(HERE)
ROOT = os.path.abspath(os.path.join(EP, '..', '..', '..'))
EGO = 'C:/Users/q1212/ego/yuhobuilds-checkout-20261204/'
PUB = os.path.join(EP, 'remotion', 'public')
for d in ('img', 'vo', 'sfx'):
    os.makedirs(os.path.join(PUB, d), exist_ok=True)

def crop(src, box, dst):
    im = Image.open(EGO + src).convert('RGB')
    im.crop(box).save(os.path.join(PUB, 'img', dst))
    print(dst, box)

# 다나와 휴대폰 상품 화면(1290×1925) — 클로드에 올린 그 그림
shutil.copy(EGO + 'laptop.png', os.path.join(PUB, 'img', 'product.png'))
# 「사도 괜찮겠지?」 답(A0c · 쓰임 없이) — 보낸 말풍선부터 「1.95kg … 가벼운 편」 줄까지
crop('A0c/03_scroll_1.png', (24, 440, 1266, 2160), 'a1.png')
# 「이유 세 개만」 보내기 직전 입력 칸(B4) — 상품 그림 · 쓰임 · 한 줄
crop('B4/01_before_send.png', (48, 1792, 1242, 2655), 'send.png')
# 「이유 세 개만」 답(B4) — 세 이유 머리줄 · 본문
crop('B4/03_scroll_2.png', (24, 270, 1266, 1930), 'b1.png')

# 자료 PDF 쪽 그림
pages = os.path.join(EP, '게시', '자료_결제말려줘_쪽')
for i in (1, 2, 5):
    shutil.copy(os.path.join(pages, f'0{i}.png'), os.path.join(PUB, 'img', f'pdf{i}.png'))

# 목소리(범수)
vo = os.path.join(EP, '음성', '범수')
for f in os.listdir(vo):
    if f.endswith('.wav') or f.endswith('.json'):
        shutil.copy(os.path.join(vo, f), os.path.join(PUB, 'vo', f))

# 효과음(휙 · 톡 · 틱 · 쿵) — Y103과 같은 판
sfx_src = 'C:/Users/q1212/Documents/SYNK-appsscript/docs/마케팅/yuhobuilds_잡음지우기_20261203/remotion/public/sfx/'
for f in ('swish', 'tok', 'tick', 'thud'):
    shutil.copy(sfx_src + f + '.wav', os.path.join(PUB, 'sfx', f + '.wav'))

# 배경음 — 보유곡 01_Joyful 6.0초부터 31초(README 「가장 꽉 찬 30초 6.0초부터」 · 빈 마디 없는 구간 0~38초 · 지난 두 편 따뜻_118 · 시티팝_147과 다른 곡)
bgm_src = os.path.join(ROOT, 'docs', '홍보물', 'BGM', '01_Joyful-Happy-Upbeat_alex-morgan.mp3')
subprocess.run(['ffmpeg', '-y', '-v', 'error', '-ss', '6.0', '-t', '31', '-i', bgm_src, '-ar', '48000', '-ac', '2', os.path.join(PUB, 'bgm.wav')], check=True)
print('bgm.wav')
