# rec_omni.cjs를 허깅페이스 도구의 한도지키기 안에서 부른다 — python -X utf8 rec_omni.py <나갈 폴더> <동화.txt> <목소리.wav> <목소리 글>
# OmniVoice의 GPU 함수(_clone_fn)는 duration 60초다. 넉넉히 90초를 예약한다.
import subprocess, sys, json
from pathlib import Path
뿌리 = Path(__file__).resolve().parents[5]
sys.path.insert(0, str(뿌리 / 'tools'))
from 허깅페이스 import 한도지키기  # noqa: E402
with 한도지키기('k2-fsa/OmniVoice', 90, 이름='k2-fsa/OmniVoice 웹 데모', 메모='yuhobuilds Y109 녹화(AI로 만든 아빠 역할 목소리 — 실존 인물 · 고객 자료 아님)') as 셈:
    r = subprocess.run(['node', str(Path(__file__).with_name('rec_omni.cjs')), *sys.argv[1:5]])
    if r.returncode:
        raise RuntimeError(f'녹화 끝 코드 {r.returncode}')
print(json.dumps(셈, ensure_ascii=False))
