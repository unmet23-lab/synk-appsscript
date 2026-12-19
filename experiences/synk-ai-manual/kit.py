"""AI 매뉴얼 웹북 — 스타터 킷 ZIP을 풀어 뷰어 글(kit.json 꼴)로 낸다. build.mjs가 부른다.

  python kit.py read <zip>             → 표준 출력에 JSON {"files":[{"name","path","text","bytes","utf8","sha256"}]}
                                         (name: 맨 위 폴더를 뺀 상대 경로, path: 맨 위 폴더부터의 경로)
                                         (utf8: 이름 UTF-8 깃발, sha256: BOM을 빼기 전 항목 바이트 그대로의 해시)
  python kit.py make <폴더> <나갈 zip> [맨 위 폴더 이름]  → 폴더 안 글 파일로 ZIP을 짓는다(원본 킷과 시험 자료 모두, 정해진 꼴). 이름을 안 주면 하네스_스타터킷이고, 영어 킷은 판매처에서 받은 ZIP과 같은 AI_Workspace_Kit_EN이다

make의 꼴(설계 「스타터 킷」 E16): 하위 폴더까지 모두 담고, 이름 끝의 .tmpl은 떼고(CLAUDE.md.tmpl → CLAUDE.md), 상대 경로(/ 구분)를 NFC로 맞춰 이름 순, 폴더 하네스_스타터킷/ 아래, 날짜 2026-12-04 00:00,
권한 0o100644, 만든 곳 유닉스(create_system=3), UTF-8 이름 깃발. 파일 시각 · 이 PC의 권한을 싣지 않아 같은 글이면 같은 항목이 된다.
압축 바이트는 Python · zlib 판에 따라 다를 수 있어 견주지 않는다. 빌드는 이름과, 압축을 푼 항목 바이트 그대로(sha256)를 원본 파일과 견준다.

이름: UTF-8 깃발(0x800)이 있으면 UTF-8, 없으면 윈도에서 만든 ZIP이 흔히 쓰는 CP949로 읽는다(Python은 깃발이 없으면 CP437로 읽어
글자가 깨진다 — 설계 D10). 글: UTF-8(BOM 뺌)만 받는다. 다른 인코딩이면 멈춘다. 줄끝은 바꾸지 않고 그대로 낸다(뷰어 글 = ZIP 안 바이트).
폴더 항목, __MACOSX, .DS_Store · Thumbs.db · desktop.ini는 뺀다. .gitignore 같은 점 파일은 킷의 파일이라 남긴다.
"""
import hashlib
import json
import os
import re
import sys
import unicodedata
import zipfile

sys.stdout.reconfigure(encoding='utf-8')


def real_name(info):
    if info.flag_bits & 0x800:
        return info.filename
    raw = info.filename.encode('cp437')
    try:
        return raw.decode('utf-8')
    except UnicodeDecodeError:
        return raw.decode('cp949')


def read(zip_path):
    out = []
    with zipfile.ZipFile(zip_path) as z:
        for info in z.infolist():
            if info.is_dir():
                continue
            name = real_name(info)
            parts = name.replace('\\', '/').split('/')
            if any(p == '__MACOSX' for p in parts) or parts[-1] in ('.DS_Store', 'Thumbs.db', 'desktop.ini'):
                continue
            raw = z.read(info)
            data = raw[3:] if raw.startswith(b'\xef\xbb\xbf') else raw
            try:
                text = data.decode('utf-8')
            except UnicodeDecodeError:
                raise SystemExit(f'UTF-8 글이 아니에요: {name}')
            parts = [unicodedata.normalize('NFC', x) for x in parts]
            # name: 맨 위 폴더를 뺀 상대 경로(하네스_스타터킷/01_brand/brand_voice.md → 01_brand/brand_voice.md). 하위 폴더 파일도 이름이 겹치지 않는다
            out.append({'name': '/'.join(parts[1:]) if len(parts) > 1 else parts[0], 'path': '/'.join(parts), 'text': text, 'bytes': len(data), 'utf8': bool(info.flag_bits & 0x800),
                        'sha256': hashlib.sha256(raw).hexdigest()})
    return {'files': out}


FOLDER = '하네스_스타터킷'
STAMP = (2026, 12, 4, 0, 0, 0)


def make(folder, out_zip, top=FOLDER):
    files = []
    for root, dirs, names in os.walk(folder):
        dirs[:] = [d for d in dirs if d != '__MACOSX']
        for n in names:
            if n in ('.DS_Store', 'Thumbs.db', 'desktop.ini'):
                continue
            p = os.path.join(root, n)
            rel = os.path.relpath(p, folder).replace(os.sep, '/')
            # 원본 폴더의 CLAUDE.md.tmpl 같은 이름은 끝의 .tmpl만 떼어 ZIP에 싣는다(저장소 안 에이전트가 킷 파일을 자기 규칙으로 읽지 않게)
            rel = re.sub(r'\.tmpl$', '', rel)
            files.append((unicodedata.normalize('NFC', rel), p))
    files.sort()
    with zipfile.ZipFile(out_zip, 'w', zipfile.ZIP_DEFLATED) as z:
        for name, p in files:
            info = zipfile.ZipInfo(top + '/' + name, date_time=STAMP)
            info.create_system = 3
            info.external_attr = 0o100644 << 16
            info.compress_type = zipfile.ZIP_DEFLATED
            info.flag_bits |= 0x800
            with open(p, 'rb') as f:
                z.writestr(info, f.read())


if __name__ == '__main__':
    cmd = sys.argv[1]
    if cmd == 'read':
        print(json.dumps(read(sys.argv[2]), ensure_ascii=False))
    elif cmd == 'make':
        make(*sys.argv[2:5])
    else:
        raise SystemExit('read <zip> | make <폴더> <zip> [맨 위 폴더 이름]')
