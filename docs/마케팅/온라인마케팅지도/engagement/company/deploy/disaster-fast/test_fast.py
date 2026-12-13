#!/usr/bin/env python3
"""Exercise the assembled host command, its unaccelerated fallback and the sealed recovery entry."""
import argparse
import contextlib
import gzip
import hashlib
import importlib.util
import io
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tarfile
import tempfile
import types
from unittest.mock import patch


def load(path):
    spec = importlib.util.spec_from_file_location('disaster_test_module', path)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def run(script, archive, receipt, output, native=False):
    args = [sys.executable, '-I', '-B', str(script), 'prepare', str(archive),
            '--sha256', receipt, '--destination', str(output)]
    if native:
        args.append('--native-gzip')
    result = subprocess.run(args, capture_output=True)
    assert not result.stderr, result.stderr
    return result.returncode, result.stdout


def tree(root):
    def record(path):
        with path.open('rb') as stream:
            digest = hashlib.file_digest(stream, 'sha256').digest()
        return digest, path.stat().st_mode & 0o777
    return {p.relative_to(root):record(p) for p in root.rglob('*') if p.is_file()}


def test_native_prepare(script, good, digest, destination):
    module = load(script)
    counts = {"bytes": 0, "fallbacks": 0}

    class CountedStream(module.NativeGzipStream):
        def readinto(self, buffer):
            count = super().readinto(buffer)
            if self.handle:
                counts["bytes"] += count
            return count

        def standard_reader(self):
            if self.standard is None:
                counts["fallbacks"] += 1
            return super().standard_reader()

    args = [str(script), "prepare", str(good), "--sha256", digest,
            "--destination", str(destination), "--native-gzip"]
    with patch.object(module, "NativeGzipStream", CountedStream), patch.object(sys, "argv", args):
        with contextlib.redirect_stdout(io.StringIO()):
            assert module.main() == 0
    assert counts["bytes"] >= len(gzip.decompress(good.read_bytes()))
    assert counts["fallbacks"] == 0


def test_rebuild(build, reference_dir):
    """A caller's compiler and release-profile settings must not affect the three release files."""
    builder = Path(__file__).resolve().with_name("build.py")
    with tempfile.TemporaryDirectory() as workspace:
        root = Path(workspace)
        (root / ".cargo").mkdir()
        (root / ".cargo/config.toml").write_text("[profile.release]\nopt-level = 0\n")
        alternate = root / "cargo-home"
        alternate.mkdir()
        (alternate / "config.toml").write_text('[build]\nrustc = "/no-such-test-compiler"\n')
        registry = Path(os.environ.get("CARGO_HOME", Path.home() / ".cargo")) / "registry"
        if registry.is_dir():
            (alternate / "registry").symlink_to(registry.resolve(), target_is_directory=True)
        output = root / "rebuilt"
        subprocess.run([sys.executable, "-I", "-B", str(builder), "--reference",
                        str(reference_dir / "disaster-restore.py"), "--out", str(output)],
                       env={**os.environ, "CARGO_HOME": str(alternate)}, check=True)
        for name in ("disaster-restore-fast.py", "libsynk_disaster_gzip.so", "disaster-gzip-LICENSE.txt"):
            assert (output / name).read_bytes() == (build / name).read_bytes()


def test(build, reference_dir):
    fixture = load(reference_dir / 'disaster-restore.test.py')
    baseline = reference_dir / 'disaster-restore.py'
    assert hashlib.sha256(baseline.read_bytes()).hexdigest() in ('56b92a4c2ebfed14fe7d989ad0dc86a7e4ced1835462d4d97b0367614a59741b',
        '7c83934e3b00991e6c20689ff4108a7fbbc86ce22bc520d1021df15de9953405')
    script = build / 'disaster-restore-fast.py'
    library = build / 'libsynk_disaster_gzip.so'
    module = load(script)
    import fcntl
    load_shared = module.ctypes.CDLL

    def check_sealed(fd_path):
        with open(fd_path, "rb") as snapshot:
            required = fcntl.F_SEAL_SEAL | fcntl.F_SEAL_WRITE | fcntl.F_SEAL_GROW | fcntl.F_SEAL_SHRINK
            assert fcntl.fcntl(snapshot, fcntl.F_GET_SEALS) & required == required
            assert hashlib.file_digest(snapshot, "sha256").hexdigest() == module.NATIVE_LIBRARY_SHA256
        return load_shared(fd_path)

    with patch.object(module.ctypes, "CDLL", side_effect=check_sealed) as checked:
        assert module.open_native_library(module.NATIVE_LIBRARY_SHA256) is not None
        checked.assert_called_once()
    with patch.dict(sys.modules, {"ctypes": None}):
        missing_ctypes = load(script)
        assert missing_ctypes.choose_gzip_reader(module.NATIVE_LIBRARY_SHA256) is tarfile.open
    case = fixture.RecoveryTests()
    case.setUp()
    try:
        records, image_id, paths = case.oci_image_records(absent_foreign_platform=True)
        image = case.new_path('image.tar')
        image.write_bytes(fixture.tar_bytes(records, compressed=False))
        body = types.ModuleType('delta_disaster_restore_validator')
        exec(compile(script.read_bytes(), 'reviewed-disaster-restore.py', 'exec'), body.__dict__)
        assert body.validate_images(str(image), [{'imageId':image_id}]) == 1
        assert body.open_native_library(body.NATIVE_LIBRARY_SHA256) is None

        def oci(manifest):
            manifest['images']=[{'imageId':image_id}]
        good, sha, _ = case.bundle(images=records, mutate_manifest=oci)
        bad_records = [(name,data[:-1]+bytes([data[-1]^1]) if name==paths['layer'] else data) for name,data in records]
        bad, bad_sha, _ = case.bundle(images=bad_records, mutate_manifest=oci)
        raw = gzip.decompress(good.read_bytes())
        middle = len(raw)//2
        padded = case.new_path('padded.tar.gz')
        padded.write_bytes(gzip.compress(raw[:middle])+bytes(64)+gzip.compress(raw[middle:]))
        padded_sha = hashlib.sha256(padded.read_bytes()).hexdigest()
        cases = [(good,sha,0),(padded,padded_sha,0),(bad,bad_sha,2),(good,'0'*64,2)]
        with tempfile.TemporaryDirectory(dir=case.directory) as workspace:
            root = Path(workspace)
            active = root/'active'; missing = root/'missing'; altered = root/'altered'
            for folder in [active,missing,altered]:
                folder.mkdir()
                shutil.copyfile(script,folder/script.name)
            shutil.copyfile(library,active/library.name)
            (altered/library.name).write_bytes(b'inert wrong bytes')
            for folder in [missing,altered]:
                verified=load(folder/script.name)
                assert verified.open_native_library(verified.NATIVE_LIBRARY_SHA256) is None
            test_native_prepare(active/script.name, good, sha, root/"instrumented")
            for i,(path,digest,code) in enumerate(cases):
                expected_output=root/('expected-'+str(i))
                expected=run(baseline,path,digest,expected_output)
                assert expected[0]==code
                expected_tree=tree(expected_output)
                for label, program, enabled in [('native',active/script.name,True),('disabled',active/script.name,False),
                                               ('missing',missing/script.name,True),('altered',altered/script.name,True)]:
                    output=root/(label+'-'+str(i))
                    assert run(program,path,digest,output,enabled)==expected
                    assert tree(output)==expected_tree
            # Read the very same bytes through the active backend and force a native read failure after partial delivery.
            reference=gzip.decompress(good.read_bytes())
            lib=module.open_native_library(module.NATIVE_LIBRARY_SHA256)
            with module.NativeGzipStream(good,lib) as reader:
                first=reader.read(1441)
                assert reader.handle and not reader.standard
                with patch.object(lib,'dr_read',return_value=-1):
                    rest=reader.read()
                assert first+rest==reference and reader.standard is not None and not reader.handle
        print(json.dumps({'ok':True,'cliChecks':16,'verifiedNative':True,'signedReference':True,
                          'sourceWithoutFile':True,'readFallbackAfterPartialDelivery':True,
                          'sealedDigest':True,'noCtypesFallback':True,'prepareNativeBytes':True}))
    finally:
        case.doCleanups()


if __name__ == '__main__':
    args=argparse.ArgumentParser(description=__doc__)
    args.add_argument('--build',type=Path,required=True)
    args.add_argument('--reference-dir',type=Path,default=Path(__file__).resolve().parents[1])
    args.add_argument('--verify-rebuild',action='store_true',help='rebuild with conflicting caller Cargo settings')
    options=args.parse_args()
    if options.verify_rebuild:
        test_rebuild(options.build.resolve(), options.reference_dir.resolve())
    test(options.build.resolve(),options.reference_dir.resolve())
