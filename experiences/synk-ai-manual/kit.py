"""AI 매뉴얼 웹북 — 스타터 킷 ZIP을 풀어 뷰어 글(kit.json 꼴)로 낸다. build.mjs가 부른다.

  python kit.py read <zip>             → 표준 출력에 JSON {"files":[{"name","path","text","bytes"}]}
  python kit.py make <폴더> <나갈 zip>  → 폴더 안 글 파일로 ZIP을 짓는다(시험 자료용, 이름 순)

이름: UTF-8 깃발(0x800)이 있으면 UTF-8, 없으면 윈도에서 만든 ZIP이 흔히 쓰는 CP949로 읽는다(Python은 깃발이 없으면 CP437로 읽어
글자가 깨진다 — 설계 D10). 글: UTF-8(BOM 뺌)만 받는다. 다른 인코딩이면 멈춘다. 줄끝은 바꾸지 않고 그대로 낸다(뷰어 글 = ZIP 안 바이트).
폴더 항목, __MACOSX, .DS_Store · Thumbs.db · desktop.ini는 뺀다. .gitignore 같은 점 파일은 킷의 파일이라 남긴다.
"""
import json
import os
import sys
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
            data = z.read(info)
            if data.startswith(b'\xef\xbb\xbf'):
                data = data[3:]
            try:
                text = data.decode('utf-8')
            except UnicodeDecodeError:
                raise SystemExit(f'UTF-8 글이 아니에요: {name}')
            out.append({'name': parts[-1], 'path': '/'.join(parts), 'text': text, 'bytes': len(data)})
    return {'files': out}


def make(folder, out_zip):
    names = sorted(os.listdir(folder))
    with zipfile.ZipFile(out_zip, 'w', zipfile.ZIP_DEFLATED) as z:
        for n in names:
            p = os.path.join(folder, n)
            if os.path.isfile(p):
                z.write(p, arcname='하네스_스타터킷/' + n)


if __name__ == '__main__':
    cmd = sys.argv[1]
    if cmd == 'read':
        print(json.dumps(read(sys.argv[2]), ensure_ascii=False))
    elif cmd == 'make':
        make(sys.argv[2], sys.argv[3])
    else:
        raise SystemExit('read <zip> | make <폴더> <zip>')
