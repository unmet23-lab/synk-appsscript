"""손맛 소리 한 장(art/foley.wav)과 자리표(foley.json)를 읽고 고쳐 적는다. make_hit.py와 make_clap.py가 함께 쓴다.
소리 하나를 다시 지을 때는 그 소리만 들어내고 끝에 새로 붙인다. 뒤에 있던 다른 소리는 앞으로 당겨 그대로 남긴다."""
import json, os, wave
import numpy as np
SR = 44100
seconds = lambda n: round(n / SR, 5)
pcm = lambda x: (np.clip(x, -1, 1) * 32767).astype('<i2')


def load(art):
    with wave.open(os.path.join(art, 'foley.wav')) as w: x = np.frombuffer(w.readframes(w.getnframes()), '<i2')
    return x, json.load(open(os.path.join(art, 'foley.json')))


def drop(x, marks, *names):
    for name in names:
        if name not in marks: continue
        at = marks.pop(name)[0]; after = [m for m in marks.values() if m[0] > at]; i = round(at * SR); j = round(min(m[0] for m in after) * SR) if after else len(x); x = np.concatenate([x[:i], x[j:]])
        for m in after: m[0] = seconds(round(m[0] * SR) - (j - i))
    return x


def put(x, marks, name, y, rest):
    """끝에 소리 하나를 붙이고 rest초만큼 비운다"""
    marks[name] = [seconds(len(x)), seconds(len(y))]; return np.concatenate([x, pcm(y), np.zeros(int(rest * SR), '<i2')])


def write(path, x):
    with wave.open(path, 'wb') as w: w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR); w.writeframes(x.astype('<i2').tobytes())


def save(art, x, marks): write(os.path.join(art, 'foley.wav'), x); json.dump(marks, open(os.path.join(art, 'foley.json'), 'w'))
