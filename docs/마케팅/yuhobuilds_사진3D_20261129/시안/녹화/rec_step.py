# rec_step.cjs를 허깅페이스 도구의 한도지키기 안에서 부른다 — python -X utf8 rec_pro.py <나갈 폴더> <넣을 그림>
# TRELLIS.2의 GPU 함수 둘(image_to_3d · extract_glb)이 duration 120초씩이라 240초를 예약한다.
import subprocess, sys, json
from pathlib import Path
뿌리 = Path(__file__).resolve().parents[5]
sys.path.insert(0, str(뿌리 / 'tools'))
from 허깅페이스 import 한도지키기  # noqa: E402
나갈, 그림 = sys.argv[1], sys.argv[2]
with 한도지키기('microsoft/TRELLIS.2', 240, 이름='microsoft/TRELLIS.2 웹 데모', 메모='yuhobuilds Y92 녹화(몽글 인형 사진 — 얼굴 · 고객 자료 아님)') as 셈:
    r = subprocess.run(['node', str(Path(__file__).with_name('rec_step.cjs')), 나갈, 그림])
    if r.returncode:
        raise RuntimeError(f'녹화 끝 코드 {r.returncode}')
print(json.dumps(셈, ensure_ascii=False))
