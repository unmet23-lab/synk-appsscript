"""10칸 s10_b 다듬기(12-18): 비토 옆에 떠다니는 만화 음표(하늘색)가 단추판을 가리는 것과, 층 표시창 점 모양이 바뀌는 것을
고정 카메라의 깨끗한 판으로 덮는다. 깨끗한 판은 클립 전체 프레임의 화소별 중앙값(사람은 움직이고 단추판은 그대로)이다.
비토 바이저 속 음표 눈은 둘레가 검은 바이저라 지우지 않는다(검은 화소 근처의 하늘색은 뺀다).
인자: 입력 mp4, 출력 mp4
"""
import sys, subprocess, numpy as np, cv2

src, out = sys.argv[1], sys.argv[2]
W, H = 720, 1280
raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', src, '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'],
                     capture_output=True, check=True).stdout
F = np.frombuffer(raw, np.uint8).reshape(-1, H, W, 3).copy()
n = len(F)

# 1) 층 표시창: 첫 프레임의 주황 점 셋(삼각형)으로 덮는다
DX0, DY0, DX1, DY1 = 492, 368, 564, 417
disp = F[0, DY0:DY1, DX0:DX1].astype(np.float32)
m = np.ones((DY1 - DY0, DX1 - DX0), np.float32)
for i in range(4):
    a = (i + 1) / 5
    m[i, :] = np.minimum(m[i, :], a); m[-1 - i, :] = np.minimum(m[-1 - i, :], a)
    m[:, i] = np.minimum(m[:, i], a); m[:, -1 - i] = np.minimum(m[:, -1 - i], a)
m = m[..., None]
for i in range(n):
    cur = F[i, DY0:DY1, DX0:DX1].astype(np.float32)
    F[i, DY0:DY1, DX0:DX1] = np.clip(disp * m + cur * (1 - m), 0, 255).astype(np.uint8)

# 2) 떠다니는 음표: 단추판 둘레에서 하늘색이고, 검은 바이저와 멀고, 깨끗한 판과 다른 화소
RX0, RY0, RX1, RY1 = 340, 470, 660, 780
plate = np.median(F[:, RY0:RY1, RX0:RX1], axis=0).astype(np.uint8)
k_dark = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (17, 17))
k_grow = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (13, 13))
count = 0
for i in range(n):
    reg = F[i, RY0:RY1, RX0:RX1]
    r, g, b = [reg[..., c].astype(int) for c in range(3)]
    cyan = (b - r > 22) & (g - r > 8) & (b > 105)
    gray = reg.mean(2)
    near_dark = cv2.dilate((gray < 60).astype(np.uint8), k_dark) > 0
    diff = np.abs(reg.astype(int) - plate.astype(int)).sum(2) > 30
    mask = (cyan & ~near_dark & diff).astype(np.uint8)
    if mask.sum() < 12:
        continue
    mask = cv2.dilate(mask, k_grow)
    soft = cv2.GaussianBlur(mask.astype(np.float32), (7, 7), 0)[..., None]
    F[i, RY0:RY1, RX0:RX1] = np.clip(plate * soft + reg * (1 - soft), 0, 255).astype(np.uint8)
    count += 1

subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', f'{W}x{H}', '-r', '24', '-i', '-',
                '-c:v', 'libx264', '-crf', '12', '-preset', 'slow', '-pix_fmt', 'yuv420p',
                '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', out],
               input=F.tobytes(), check=True)
print('ok', out, f'음표 지운 프레임 {count}개')
