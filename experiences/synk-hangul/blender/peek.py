# 빛마다 구운 그림을 색을 입혀 더해 본다(브라우저와 같은 셈). 블렌더의 파이썬으로 돌린다.
# blender -b -P peek.py -- <구운 자리의 앞이름> <나갈 폴더> <때 이름,…> [높이]
import sys, os, math
import numpy as np
import OpenImageIO as oiio

LOOK = {       # 때: {빛: (색, 세기)}
    'dark': {'moon': ((0.42, 0.60, 1.0), 0.42), 'sky': ((0.30, 0.42, 0.95), 0.75), 'hill1': ((1, 0.62, 0.25), 0.25)},
    'fire': {'moon': ((0.42, 0.60, 1.0), 0.30), 'sky': ((0.30, 0.42, 0.95), 0.70), 'fireA': ((1.0, 0.40, 0.10), 1.0), 'fireB': ((1.0, 0.46, 0.13), 0.9), 'hill1': ((1, 0.62, 0.25), 0.5), 'hill2': ((1, 0.62, 0.25), 0.3)},
    'lamp': {'moon': ((0.42, 0.60, 1.0), 0.42), 'sky': ((0.32, 0.44, 0.95), 0.9), 'lamp': ((1.0, 0.70, 0.36), 1.0), 'hill1': ((1, 0.62, 0.25), 0.8), 'hill2': ((1, 0.62, 0.25), 0.8)},
    'open': {'moon': ((0.42, 0.60, 1.0), 0.42), 'sky': ((0.32, 0.44, 0.95), 0.9), 'lamp': ((1.0, 0.70, 0.36), 0.9), 'door': ((1.0, 0.74, 0.40), 1.0), 'win': ((1.0, 0.68, 0.32), 1.0), 'hill1': ((1, 0.62, 0.25), 0.8), 'hill2': ((1, 0.62, 0.25), 0.8)},
}


def read(p):
    im = oiio.ImageInput.open(p)
    a = im.read_image('float')
    im.close()
    return np.asarray(a)[..., :3]


def tone(x):
    """필름처럼 밝은 곳을 눌러 담는 곡선(브라우저와 같은 식)."""
    x = np.maximum(x, 0)
    m1 = np.array([[0.856627153315983, 0.0951212405381588, 0.0482516061458583], [0.137318972929847, 0.761241990602591, 0.101439036467562], [0.11189821299995, 0.0767994186031903, 0.811302368396859]])
    m2 = np.array([[1.1271005818144368, -0.11060664309660323, -0.016493938717834573], [-0.1413297634984383, 1.157823702216272, -0.016493938717834257], [-0.14132976349843826, -0.11060664309660294, 1.2519364065950405]])
    x = x @ m1.T
    x = np.clip((np.log2(np.maximum(x, 1e-10)) + 12.47393) / (4.026069 + 12.47393), 0, 1)
    x2 = x * x
    x4 = x2 * x2
    x = 15.5 * x4 * x2 - 40.14 * x4 * x + 31.96 * x4 - 6.868 * x2 * x + 0.4298 * x2 + 0.1191 * x - 0.00232
    # 대비를 조금 올린다
    lum = x @ np.array([0.2126, 0.7152, 0.0722])
    x = np.maximum(x, 0) ** 1.18
    x = lum[..., None] ** 1.18 + (x - lum[..., None] ** 1.18) * 1.18
    x = np.clip(x @ m2.T, 0, 1)
    return x


def show(base, out, names, look=None):
    os.makedirs(out, exist_ok=True)
    cache = {}
    for name in names:
        s = 0
        for g, (c, k) in (look or LOOK)[name].items():
            if not os.path.exists(f'{base}_{g}.exr'):
                continue
            if g not in cache:
                cache[g] = read(f'{base}_{g}.exr')
            s = s + cache[g] * np.array(c, np.float32) * k
        im = (tone(s) * 255 + 0.5).astype(np.uint8)
        p = os.path.join(out, f'{os.path.basename(base)}_{name}.png')
        o = oiio.ImageOutput.create(p)
        o.open(p, oiio.ImageSpec(im.shape[1], im.shape[0], 3, 'uint8'))
        o.write_image(im)
        o.close()
        print('그림', p, im.shape, flush=True)


if __name__ == '__main__':
    a = sys.argv[sys.argv.index('--') + 1:]
    show(a[0], a[1], a[2].split(','))
