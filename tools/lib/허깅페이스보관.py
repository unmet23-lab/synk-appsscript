"""허깅페이스 비공개 저장소(PRO 1TB) 보관 · 동기화 도구(2026-12-04).

무엇을 두나:
  assets — q121235/synk-studio-assets : 공용 3D 블렌더 .blend · .glb 와 공용 비공개 제작 자산
  loras  — q121235/pulse-idol-loras    : PULSE AI 가상 모델 LoRA 최종 정본(.safetensors)

절대 안전장치(우회 인자 없음):
  1. 차단검사 — 파일 이름이나 상위 경로(소문자)에 실존 인물 · 학생 · 고객 · 비밀값 낱말이 하나라도 있으면 올리지 않는다.
     (yuho · 유호 · m03_ · 실사 · 본인 · student · 학생 · customer · 고객 · secret · 보안 · token · .env · password ·
      credential · private_key · clasprc · oauth와 SSH · 클라우드 열쇠 자리 · 열쇠 확장자) — 유호님 얼굴 LoRA(m03_yuho_*)는 이 줄로 늘 빠진다.
     저장소마다 정한 확장자만 올린다(허용확장자).
  2. 중간 체크포인트 제외 — `<이름>_000001500.safetensors`처럼 스텝 번호가 붙은 판은 건너뛰고 최종 정본만 올린다.
  3. 비공개 확인 — 올리기 직전에 repo_info로 private이 True인지 본다. 못 읽거나 공개면 보관차단오류로 멈춘다.
  4. ZIP 속 — .zip은 열어서 든 파일 이름과 확장자를 모두 같은 규칙으로 본다(깨졌거나 암호가 걸렸거나 속에 또 .zip이 있으면 막는다).
  5. 앞선 커밋 확인 — 원격을 읽은 때의 커밋을 parent_commit으로 같이 보내, 그 뒤 남이 올린 것이 있으면 Hub가 덮어쓰기를 거절한다(412).

사용:
  python -X utf8 tools/lib/허깅페이스보관.py 목록 [--저장소 assets|loras] [--json]
  python -X utf8 tools/lib/허깅페이스보관.py 올리기 <로컬> <원격경로> [--저장소 assets] [--미리보기] [--같아도올림]
  python -X utf8 tools/lib/허깅페이스보관.py 내려받기 <원격경로> <받을폴더> [--저장소 assets]
  python -X utf8 tools/lib/허깅페이스보관.py 동기화 [--대상 all|assets|loras] [--실행] [--json]   (기본은 미리보기)
  (tools/허깅페이스.py 보관 … 으로도 부른다)

원격과 크기가 같아도 내용(sha256 · git blob)이 다르면 다시 올린다. 원격 경로가 겹치는 LoRA는 어느 쪽도 올리지 않고 모두 충돌로 알린다.

끝 코드: 0 됨 · 1 인자 틀림 · 파일을 못 읽음 · 동기화에 실패나 충돌이 있거나 원격을 못 읽음 · 그 밖의 오류 · 2 막음(차단 · 비공개 아님).
"""
import argparse
import contextlib
import hashlib
import inspect
import json
import os
import re
import sys
import unicodedata
import zipfile
from pathlib import Path

REPO = Path(__file__).resolve().parents[2]

저장소들 = {
    'assets': {'id': 'q121235/synk-studio-assets', 'repo_type': 'model'},
    'loras': {'id': 'q121235/pulse-idol-loras', 'repo_type': 'model'},
}
차단패턴 = ('yuho', '유호', 'm03_', '실사', '본인', 'student', '학생', 'customer', '고객', 'secret', '보안', 'token',
         '.env', 'password', 'credential', 'private_key', 'clasprc', 'oauth',
         '.ssh', 'id_rsa', 'id_ed25519', 'id_ecdsa', 'id_dsa', '.gnupg', '.aws', '.kube', '.pem', '.key', '.p12', '.pfx',
         'synk_보안', 'credentials', 'auth.json')
허용확장자 = {
    'assets': {'.blend', '.glb', '.gltf', '.fbx', '.obj', '.png', '.jpg', '.jpeg', '.webp', '.hdr', '.exr', '.json', '.txt', '.md', '.zip'},
    'loras': {'.safetensors', '.json', '.md'},
}
중간꼴 = re.compile(r'_\d{6,}\.safetensors$', re.I)
자산확장자 = ('.blend', '.glb')


class 보관차단오류(Exception):
    """차단 낱말 · 확장자 · ZIP 속 · 비공개 확인에 걸렸다 — 올리지 않는다. 파일을 못 여는 OS의 PermissionError와는 다르다."""


업로드차단 = 보관차단오류      # 옛 이름


def _자산뿌리() -> Path:
    return Path(os.environ.get('SYNK_HF_ASSETS_ROOT') or REPO / 'experiences' / 'synk-world-home' / 'scene-assets')


def _로라뿌리() -> Path:
    return Path(os.environ.get('SYNK_LORA_OUTPUTS') or 'C:/SYNK-LoRA/outputs')


def _토큰() -> str | None:
    try:
        from huggingface_hub import get_token
        return get_token()
    except Exception:  # noqa: BLE001
        return None


def _api():
    from huggingface_hub import HfApi
    return HfApi(token=_토큰())


def _저장소(키: str) -> dict:
    if 키 not in 저장소들:
        raise ValueError(f'저장소는 {", ".join(저장소들)} 중 하나다: {키}')
    return 저장소들[키]


# ── 안전장치 ───────────────────────────────────────────────────────────

def 차단검사(파일경로, 글만: bool = False) -> str | None:
    """걸리면 까닭 글, 아니면 None. 이름과 상위 경로 전체를 소문자 · / 로 맞춰 본다(우회 인자 없음).
    글만이면 로컬 파일과 견주지 않는다(ZIP 속 이름이 지금 폴더의 파일과 우연히 같을 수 있다)."""
    글 = str(파일경로).replace('\\', '/').lower()
    with contextlib.suppress(Exception):
        if not 글만 and Path(파일경로).exists():   # 로컬 파일이면 실제 상위 경로까지(원격 경로 글은 그 글만 본다)
            글 += ' ' + str(Path(파일경로).resolve()).replace('\\', '/').lower()
    글 = unicodedata.normalize('NFC', 글)      # 맥에서 온 이름은 자모가 풀려 있다
    for 낱말 in 차단패턴:
        if 낱말 in 글:
            return f'차단 낱말 「{낱말}」 — 실존 인물 · 학생 · 고객 · 비밀값 파일은 올리지 않는다: {파일경로}'
    return None


def 확장자검사(파일경로, 저장소: str) -> str | None:
    if Path(str(파일경로)).suffix.lower() in 허용확장자[저장소]:
        return None
    return f'{저장소}에는 {" ".join(sorted(허용확장자[저장소]))}만 올린다: {파일경로}'


def _zip이름들(m: zipfile.ZipInfo) -> list:
    """멤버 이름이 될 수 있는 글 모두 — UTF-8 표시가 없는 한글 이름은 cp437로 깨져 읽히므로 되돌려 본 것까지."""
    이름들 = [m.filename, m.orig_filename]
    if not m.flag_bits & 0x800:
        for 글자표 in ('utf-8', 'cp949'):
            with contextlib.suppress(UnicodeError):
                이름들.append(m.orig_filename.encode('cp437').decode(글자표))
    return 이름들


def zip검사(파일) -> str | None:
    """ZIP 속 파일을 모두 본다. 걸리면 까닭 글, 아니면 None. 속에 든 .zip은 열어 보지 않고 막는다."""
    허용 = 허용확장자['assets'] - {'.zip'}
    try:
        with zipfile.ZipFile(파일) as z:
            for m in z.infolist():
                if m.is_dir() and not m.file_size:
                    continue
                for 이름 in _zip이름들(m):
                    까닭 = 차단검사(이름, 글만=True)
                    if 까닭:
                        return f'ZIP 속에서 막았다({파일}): {까닭}'
                if Path(m.filename).suffix.lower() not in 허용:
                    return f'ZIP 속에는 {" ".join(sorted(허용))}만 둔다({파일}): {m.filename}'
                if m.flag_bits & 0x1:
                    return f'암호가 걸린 ZIP이라 속을 볼 수 없다({파일}): {m.filename}'
            깨진것 = z.testzip()
    except OSError:
        raise
    except Exception as e:  # noqa: BLE001 — BadZipFile · 모르는 압축 · 깨진 압축 자료
        return f'ZIP을 끝까지 읽지 못했다({파일}): {type(e).__name__}'
    return f'깨진 ZIP이다({파일}): {깨진것}' if 깨진것 else None


def 중간체크포인트인가(이름) -> bool:
    return bool(중간꼴.search(Path(str(이름)).name))


def 비공개확인(저장소: str = 'assets', api=None) -> None:
    """repo_info의 private이 True가 아니면(못 읽어도) 보관차단오류."""
    s = _저장소(저장소)
    api = api or _api()
    try:
        정보 = api.repo_info(s['id'], repo_type=s['repo_type'])
    except Exception as e:  # noqa: BLE001
        raise 보관차단오류(f'{s["id"]}가 비공개인지 확인하지 못해 올리지 않는다: {type(e).__name__}') from None
    if getattr(정보, 'private', None) is not True:
        raise 보관차단오류(f'{s["id"]}가 비공개가 아니다(private={getattr(정보, "private", None)}) — 올리지 않는다')


# ── 원격 ───────────────────────────────────────────────────────────────

def _메타(크기, lfs=None, blob_id=None) -> dict:
    sha = lfs.get('sha256') if isinstance(lfs, dict) else getattr(lfs, 'sha256', None)
    return {'size': int(크기 or 0), 'sha256': sha, 'blob_id': blob_id}


def 원격상태(저장소: str, api=None) -> tuple:
    """({원격경로: {'size', 'sha256'(LFS 파일만), 'blob_id'}}, 지금 커밋 SHA 또는 None)"""
    s = _저장소(저장소)
    api = api or _api()
    정보 = api.repo_info(s['id'], repo_type=s['repo_type'], files_metadata=True)
    if getattr(정보, 'private', None) is not True:
        raise 보관차단오류(f'{s["id"]}가 비공개가 아니다(private={getattr(정보, "private", None)}) — 멈춘다')
    파일들 = getattr(정보, 'siblings', None)
    if 파일들 is None:        # 빈 저장소로 잘못 보면 모두 다시 올린다
        raise RuntimeError(f'{s["id"]} 파일 목록을 못 읽었다')
    맵 = {x.rfilename: _메타(x.size, getattr(x, 'lfs', None), getattr(x, 'blob_id', None)) for x in 파일들}
    sha = getattr(정보, 'sha', None)
    return 맵, sha if isinstance(sha, str) and sha else None


def _원격파일들(저장소: str, api=None) -> dict:
    return 원격상태(저장소, api)[0]


def _해시(파일: Path, 셈) -> str:
    with open(파일, 'rb') as f:
        for 덩이 in iter(lambda: f.read(1 << 20), b''):
            셈.update(덩이)
    return 셈.hexdigest()


def 같은파일인가(로컬: Path, 메타) -> bool:
    """원격 메타와 로컬 파일의 내용이 같은가. 메타가 크기(int)뿐이면 크기로만 본다."""
    if 메타 is None:
        return False
    if not isinstance(메타, dict):
        메타 = _메타(메타)
    크기 = 로컬.stat().st_size
    if 메타.get('size') != 크기:
        return False
    if 메타.get('sha256'):
        return _해시(로컬, hashlib.sha256()) == 메타['sha256']
    if 메타.get('blob_id'):
        return _해시(로컬, hashlib.sha1(f'blob {크기}\0'.encode())) == 메타['blob_id']
    return True


def 목록(저장소: str = 'assets', api=None) -> dict:
    파일 = _원격파일들(저장소, api)
    return {'저장소': _저장소(저장소)['id'], '파일': [{'경로': k, '크기': v['size']} for k, v in sorted(파일.items())],
            '개수': len(파일), '총바이트': sum(v['size'] for v in 파일.values())}


def 올리기(로컬경로, 원격경로: str, 저장소: str = 'assets', 미리보기: bool = False, 같으면건너뛰기: bool = True,
        api=None, 원격목록: dict | None = None, 중간제외: bool = True, 기준커밋: str | None = None) -> dict:
    """기준커밋을 주면 그 뒤 원격에 남의 커밋이 있을 때 Hub가 거절한다. 원격목록을 안 주면 여기서 원격을 읽어 그때 커밋을 쓴다."""
    로컬 = Path(로컬경로)
    if not 로컬.is_file():
        raise FileNotFoundError(f'올릴 파일이 없다: {로컬}')
    원격경로 = str(원격경로).replace('\\', '/').lstrip('/')
    _저장소(저장소)
    for 대상 in (로컬, 원격경로):
        까닭 = 차단검사(대상) or 확장자검사(대상, 저장소)
        if 까닭:
            raise 보관차단오류(까닭)
    if '.zip' in (로컬.suffix.lower(), Path(원격경로).suffix.lower()):
        까닭 = zip검사(로컬)
        if 까닭:
            raise 보관차단오류(까닭)
    if 중간제외 and 중간체크포인트인가(로컬.name):
        return {'결과': '건너뜀', '까닭': '중간 체크포인트', '로컬': str(로컬), '원격': 원격경로}
    s = _저장소(저장소)
    크기 = 로컬.stat().st_size
    if 미리보기:
        return {'결과': '미리보기', '로컬': str(로컬), '원격': 원격경로, '저장소': s['id'], '크기': 크기}
    api = api or _api()
    비공개확인(저장소, api)
    if 같으면건너뛰기:
        if 원격목록 is None:
            원격목록, 읽은커밋 = 원격상태(저장소, api)      # 못 읽으면 오류 그대로 — 모른 채 덮지 않는다
            기준커밋 = 기준커밋 or 읽은커밋
        if 같은파일인가(로컬, 원격목록.get(원격경로)):
            return {'결과': '건너뜀', '까닭': '같은 파일이 이미 있다', '로컬': str(로컬), '원격': 원격경로}
    elif not 기준커밋:
        기준커밋 = 원격상태(저장소, api)[1]      # 다시 올릴 때도 남의 새 커밋은 덮지 않는다
    덧 = {}
    if isinstance(기준커밋, str) and 기준커밋 and 'parent_commit' in inspect.signature(api.upload_file).parameters:
        덧['parent_commit'] = 기준커밋
    답 = api.upload_file(path_or_fileobj=str(로컬), path_in_repo=원격경로, repo_id=s['id'], repo_type=s['repo_type'],
                        commit_message=f'보관: {원격경로}', **덧)
    커밋 = getattr(답, 'oid', None) or getattr(답, 'commit_oid', None)
    return {'결과': '올림', '로컬': str(로컬), '원격': 원격경로, '저장소': s['id'], '크기': 크기,
            '커밋': 커밋 if isinstance(커밋, str) else None}


def 내려받기(원격경로: str, 받을폴더, 저장소: str = 'assets') -> str:
    from huggingface_hub import hf_hub_download
    s = _저장소(저장소)
    Path(받을폴더).mkdir(parents=True, exist_ok=True)
    return hf_hub_download(s['id'], str(원격경로).lstrip('/'), repo_type=s['repo_type'], local_dir=str(받을폴더), token=_토큰())


# ── 동기화 ─────────────────────────────────────────────────────────────

def _자산후보(뿌리: Path) -> list:
    if not 뿌리.is_dir():
        return []
    return [(p, '3d-assets/' + p.relative_to(뿌리).as_posix())
            for p in sorted(뿌리.rglob('*')) if p.is_file() and p.suffix.lower() in 자산확장자]


def 로라원격경로(파일: Path) -> str | None:
    m = re.match(r'^([a-z]\d{2,3})_', 파일.name, re.I)
    if not m:
        return None
    return f'{m.group(1).upper()}/{파일.name}'


def _로라후보(뿌리: Path) -> list:
    if not 뿌리.is_dir():
        return []
    return [(p, 로라원격경로(p)) for p in sorted(뿌리.rglob('*.safetensors')) if p.is_file()]


def 동기화(대상: str = 'all', 실행: bool = False, api=None, 자산뿌리=None, 로라뿌리=None) -> dict:
    대상들 = list(저장소들) if 대상 == 'all' else [대상]
    for x in 대상들:
        _저장소(x)
    보고 = {'실행': bool(실행), '저장소': {}}
    for 키 in 대상들:
        후보 = _자산후보(Path(자산뿌리) if 자산뿌리 else _자산뿌리()) if 키 == 'assets' else \
            _로라후보(Path(로라뿌리) if 로라뿌리 else _로라뿌리())
        칸 = {'올릴것': [], '차단': [], '건너뜀': [], '올림': [], '실패': [], '충돌': [], '원격읽기': '됨', '원격됨': True}
        기준커밋 = None
        try:
            api = api or _api()
            원격, 기준커밋 = 원격상태(키, api)
        except 보관차단오류:
            raise
        except Exception as e:  # noqa: BLE001
            원격 = {}
            칸['원격됨'] = False
            칸['원격읽기'] = f'못 읽음: {type(e).__name__} — 원격이 비었다고 보고 목록만 낸다'
        묶음 = {}            # 원격경로 → 그 자리를 바라는 로컬 파일 모두
        for 로컬, 원격경로 in 후보:
            까닭 = 차단검사(로컬) or (차단검사(원격경로) if 원격경로 else None)
            if 까닭:
                칸['차단'].append({'로컬': str(로컬), '까닭': 까닭})
                continue
            if 키 == 'loras' and 중간체크포인트인가(로컬.name):
                칸['건너뜀'].append({'로컬': str(로컬), '까닭': '중간 체크포인트'})
                continue
            if not 원격경로:
                칸['건너뜀'].append({'로컬': str(로컬), '까닭': '모델 코드(f09_ 같은 앞머리)를 모름'})
                continue
            묶음.setdefault(원격경로, []).append(로컬)
        for 원격경로, 로컬들 in 묶음.items():
            if len(로컬들) > 1:          # 어느 쪽이 맞는지 모르니 아무것도 올리지 않는다
                for 로컬 in 로컬들:
                    남들 = ', '.join(str(x) for x in 로컬들 if x != 로컬)
                    칸['충돌'].append({'로컬': str(로컬), '원격': 원격경로, '까닭': f'같은 원격 경로를 {남들}도 바란다'})
                continue
            로컬 = 로컬들[0]
            try:
                크기 = 로컬.stat().st_size
                같음 = 같은파일인가(로컬, 원격.get(원격경로))
            except OSError as e:
                칸['실패'].append({'로컬': str(로컬), '원격': 원격경로, '오류': f'{type(e).__name__}: {str(e)[:200]}'})
                continue
            if 같음:
                칸['건너뜀'].append({'로컬': str(로컬), '까닭': '원격에 이미 있다'})
                continue
            칸['올릴것'].append({'로컬': str(로컬), '원격': 원격경로, '크기': 크기})
        if 실행 and 칸['올릴것'] and not 칸['원격됨']:
            칸['실패'] += [{**x, '오류': '원격을 못 읽어 올리지 않았다'} for x in 칸['올릴것']]
        elif 실행 and 칸['올릴것']:
            비공개확인(키, api)
            for x in 칸['올릴것']:
                try:
                    out = 올리기(x['로컬'], x['원격'], 키, api=api, 원격목록=원격, 기준커밋=기준커밋)
                    if out['결과'] == '올림':
                        기준커밋 = out['커밋'] or 기준커밋
                        with contextlib.suppress(OSError):      # 이미 올랐다 — 여기서 못 읽어도 실패가 아니다
                            원격[x['원격']] = {'size': x['크기'], 'sha256': _해시(Path(x['로컬']), hashlib.sha256()), 'blob_id': None}
                    (칸['올림'] if out['결과'] == '올림' else 칸['건너뜀']).append({**x, **out})
                except 보관차단오류:
                    raise
                except Exception as e:  # noqa: BLE001 — 잠긴 파일(PermissionError) · 망 · 412도 그 파일만 실패
                    칸['실패'].append({**x, '오류': f'{type(e).__name__}: {str(e)[:200]}'})
        보고['저장소'][키] = 칸
    return 보고


# ── 명령줄 ─────────────────────────────────────────────────────────────

def _크기글(n: int) -> str:
    for 단위 in ('B', 'KB', 'MB', 'GB', 'TB'):
        if n < 1024 or 단위 == 'TB':
            return f'{n:.1f}{단위}' if 단위 != 'B' else f'{n}B'
        n /= 1024


def main(argv=None) -> int:
    p = argparse.ArgumentParser(prog='허깅페이스보관.py', description='허깅페이스 비공개 1TB 보관(차단 · 비공개 확인 후에만)')
    sub = p.add_subparsers(dest='명령', required=True)
    s = sub.add_parser('목록'); s.add_argument('--저장소', default='assets', choices=list(저장소들)); s.add_argument('--json', action='store_true')
    s = sub.add_parser('올리기'); s.add_argument('로컬'); s.add_argument('원격')
    s.add_argument('--저장소', default='assets', choices=list(저장소들)); s.add_argument('--미리보기', action='store_true')
    s.add_argument('--같아도올림', action='store_true', help='원격에 같은 크기가 있어도 다시 올린다')
    s = sub.add_parser('내려받기'); s.add_argument('원격'); s.add_argument('폴더'); s.add_argument('--저장소', default='assets', choices=list(저장소들))
    s = sub.add_parser('동기화'); s.add_argument('--대상', default='all', choices=['all', *저장소들])
    s.add_argument('--실행', action='store_true', help='주지 않으면 미리보기만'); s.add_argument('--json', action='store_true')
    a = p.parse_args(argv)
    try:
        if a.명령 == '목록':
            d = 목록(a.저장소)
            if a.json:
                print(json.dumps(d, ensure_ascii=False))
            else:
                for x in d['파일']:
                    print(f'{_크기글(x["크기"]):>10}  {x["경로"]}')
                print(f'{d["저장소"]} — {d["개수"]}개 · {_크기글(d["총바이트"])}')
            return 0
        if a.명령 == '올리기':
            d = 올리기(a.로컬, a.원격, a.저장소, a.미리보기, not a.같아도올림)
            print(json.dumps(d, ensure_ascii=False))
            return 0
        if a.명령 == '내려받기':
            print(내려받기(a.원격, a.폴더, a.저장소))
            return 0
        if a.명령 == '동기화':
            d = 동기화(a.대상, a.실행)
            코드 = 1 if any(칸['실패'] or 칸['충돌'] or (d['실행'] and not 칸['원격됨']) for 칸 in d['저장소'].values()) else 0
            if a.json:
                print(json.dumps(d, ensure_ascii=False))
                return 코드
            for 키, 칸 in d['저장소'].items():
                print(f'== {저장소들[키]["id"]} ({"실행" if d["실행"] else "미리보기"}) · 원격 {칸["원격읽기"]}')
                for x in 칸['올릴것']:
                    표 = '올림' if any(y['원격'] == x['원격'] for y in 칸['올림']) else ('올릴 것' if not d['실행'] else '…')
                    print(f'  {표}  {x["원격"]}  ({_크기글(x["크기"])})')
                for x in 칸['차단']:
                    print(f'  차단  {Path(x["로컬"]).name}')
                for x in 칸['건너뜀']:
                    print(f'  건너뜀  {Path(x["로컬"]).name} — {x["까닭"]}')
                for x in 칸['실패']:
                    print(f'  실패  {x["원격"]} — {x["오류"]}')
                for x in 칸['충돌']:
                    print(f'  충돌  {x["로컬"]} → {x["원격"]} — {x["까닭"]}')
            if not d['실행']:
                print('미리보기다 — 실제로 올리려면 --실행')
            return 코드
    except 보관차단오류 as e:
        print(e, file=sys.stderr)
        return 2
    except (ValueError, OSError) as e:
        print(e, file=sys.stderr)
        return 1
    return 1


if __name__ == '__main__':
    for 줄 in (sys.stdout, sys.stderr):
        with contextlib.suppress(AttributeError):
            줄.reconfigure(encoding='utf-8')
    sys.exit(main())
