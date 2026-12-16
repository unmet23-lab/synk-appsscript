"""말 조각 경계 검사 (2026-12-17, 슬롭 점검표 70).

한 판에 이어 녹음된 말(속말 · 내레이션 · 긴 대사)에서 줄마다 조각을 잘라 편집에 얹을 때, 끝을 늦게 잡으면 다음 줄 첫소리가,
앞을 이르게 잡으면 앞 줄 꼬리가 딸려 온다. 그 줄이 곧 다시 나오면 같은 낱말이 두 번 들린다.
12-17 공모전 편(제출 전이라 작품 내용은 적지 않는다) 유호님 「갑자기 "[다음 줄 첫 낱말]" 이게 왜 들어가? 그리고 이어서 [그 낱말]
나오는데 니가 실수한것같은데?」 — 받아쓰기 시각으로 줄 끝을 잡아 숨 자리를 0.17초 넘겼다.

조각마다 앞뒤 0.3초를 0.02초 칸으로 재어
  · 끝 0.3초 안에서 바닥보다 15dB 넘게 새로 커지는 칸이 있으면(다음 말 시작) 걸림
  · 첫 칸이 바닥보다 20dB 넘게 크고 그 뒤로 줄어들면(앞 말 꼬리) 걸림
걸림이 하나라도 있으면 끝 코드 1이다. 받아쓰기로 시각을 잡지 말고 이 검사가 알려 주는 숨 자리 안쪽으로 끝을 당긴다.

  python -I -X utf8 tools/말조각경계.py <판.json>            판의 「얹는소리」 목록 [{src, a, b, 자막}]을 모두 본다
  python -I -X utf8 tools/말조각경계.py <소리 · 영상 파일> <a> <b> [<a> <b> …]
"""
import json
import subprocess
import sys

import numpy as np

SR = 16000


def 읽기(src, a, b):
    raw = subprocess.run(['ffmpeg', '-nostdin', '-v', 'error', '-ss', f'{a:.3f}', '-t', f'{b - a:.3f}', '-i', src,
                          '-vn', '-ac', '1', '-ar', str(SR), '-f', 's16le', '-'], capture_output=True, check=True).stdout
    return np.frombuffer(raw, np.int16).astype(np.float32) / 32768


def 검사(src, a, b, 이름=''):
    시작 = max(0.0, a - 0.3)
    x = 읽기(src, 시작, b + 0.3)
    칸 = int(0.02 * SR)
    줄 = [20 * np.log10(np.sqrt((x[i:i + 칸] ** 2).mean()) + 1e-9) for i in range(0, len(x) - 칸, 칸)]
    안 = [(시작 + k * 0.02, v) for k, v in enumerate(줄) if a <= 시작 + k * 0.02 < b - 0.02]
    if not 안:
        return []
    바닥 = min(v for _, v in 안)
    걸림 = []
    끝쪽 = [(t, v) for t, v in 안 if t >= b - 0.3]
    for (t1, v1), (t2, v2) in zip(끝쪽, 끝쪽[1:]):
        if v1 < 바닥 + 15 and v2 - v1 > 15:
            걸림.append(f'「{이름}」 끝 {b}초 앞 {t2:.2f}초에 다음 말이 시작된다 — 끝을 {t1:.2f}초 안쪽으로 당긴다')
            break
    if 안[0][1] > 바닥 + 20 and 안[0][1] > 안[min(7, len(안) - 1)][1]:
        걸림.append(f'「{이름}」 앞 {a}초에 앞 말 꼬리가 남아 있다 — 앞을 숨 자리 뒤로 민다')
    return 걸림


def main(argv):
    if len(argv) == 2 and argv[1].endswith('.json'):
        판 = json.load(open(argv[1], encoding='utf-8'))
        조각 = [(e['src'], e['a'], e['b'], e.get('자막') or e.get('말') or '') for e in 판.get('얹는소리', [])]
    elif len(argv) >= 4 and len(argv) % 2 == 0:
        조각 = [(argv[1], float(argv[i]), float(argv[i + 1]), f'{argv[i]}~{argv[i + 1]}') for i in range(2, len(argv), 2)]
    else:
        print(__doc__)
        return 2
    모두 = []
    for src, a, b, 이름 in 조각:
        걸림 = 검사(src, a, b, 이름)
        모두 += 걸림
        print(('걸림 ' + ' / '.join(걸림)) if 걸림 else f'통과 「{이름}」 {a}~{b}')
    print(f'조각 {len(조각)}개, 걸림 {len(모두)}개')
    return 1 if 모두 else 0


if __name__ == '__main__':
    sys.exit(main(sys.argv))
