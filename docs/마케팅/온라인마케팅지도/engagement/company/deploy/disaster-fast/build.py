#!/usr/bin/env python3
"""Build the Linux x86-64 host verifier from its pinned recovery script and locked crate."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import shutil
import subprocess
import tempfile


HERE = Path(__file__).resolve().parent
REFERENCE_SHA256 = "7c83934e3b00991e6c20689ff4108a7fbbc86ce22bc520d1021df15de9953405"
LEGACY_SHA256 = "56b92a4c2ebfed14fe7d989ad0dc86a7e4ced1835462d4d97b0367614a59741b"
TOOLCHAIN = "1.99.1"
TARGET = "x86_64-unknown-linux-gnu"
GUARD = 'if __name__ == "__main__":'
LIBRARY = "libsynk_disaster_gzip.so"


def build_native(work):
    # Use a fresh source and target directory. No prebuilt library is accepted.
    crate = work / "native"
    (crate / "src").mkdir(parents=True)
    for relative in ("Cargo.toml", "Cargo.lock", "src/lib.rs"):
        shutil.copyfile(HERE / "native" / relative, crate / relative)
    env = {key: os.environ[key] for key in ("PATH", "HOME", "RUSTUP_HOME", "CARGO_HOME")
           if key in os.environ}
    cached_home = Path(env.get("CARGO_HOME", Path.home() / ".cargo")).resolve()
    cargo_home = work / "cargo-home"
    cargo_home.mkdir(mode=0o700)
    registry = cached_home / "registry"
    if registry.is_dir():
        (cargo_home / "registry").symlink_to(registry, target_is_directory=True)
    env["CARGO_HOME"] = str(cargo_home)
    # Cargo discovers config from cwd up to the filesystem root, plus CARGO_HOME.
    # The fresh home shares only the registry cache. Do not consult the output
    # tree, caller's home config, target linker overrides, or compiler wrappers.
    cwd = Path("/")
    if any(os.path.lexists(cwd / ".cargo" / name) for name in ("config", "config.toml")):
        raise ValueError("Unexpected Cargo config at filesystem root")
    env["CARGO_ENCODED_RUSTFLAGS"] = "\x1f".join((
        f"--remap-path-prefix={work}=/build",
        f"--remap-path-prefix={cargo_home}=/cargo",
    ))
    def tool(name):
        return subprocess.check_output(["rustup", "which", "--toolchain", TOOLCHAIN, name],
                                       cwd=cwd, env=env, text=True).strip()
    env["RUSTC"] = tool("rustc")
    version = subprocess.check_output([env["RUSTC"], "--version"], cwd=cwd, env=env, text=True)
    if version.split()[:2] != ["rustc", TOOLCHAIN]:
        raise ValueError("Unexpected Rust compiler")
    subprocess.run([tool("cargo"), "build", "--release", "--locked",
                    "--target", TARGET, "--target-dir", str(work / "target"),
                    "--manifest-path", str(crate / "Cargo.toml")], cwd=cwd, env=env, check=True)
    return (work / "target" / TARGET / "release" / LIBRARY).read_bytes()


def build(output, reference):
    original = reference.read_bytes()
    reference_sha = hashlib.sha256(original).hexdigest()
    if reference_sha not in (REFERENCE_SHA256, LEGACY_SHA256):
        raise ValueError("Unreviewed recovery verifier")
    if output.exists():
        raise FileExistsError("Output directory must be new")
    output.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=output.parent) as temp:
        work = Path(temp)
        source = work / "disaster-restore.py"
        source.write_bytes(original)
        subprocess.run(["git", "apply", "--no-index", "--whitespace=error",
                        str(HERE / "standalone.patch")], cwd=work, check=True)
        joined = source.read_text("utf8")
        if joined.count(GUARD) != 1:
            raise ValueError("Missing pinned script entry")
        before, after = joined.split(GUARD)
        library = build_native(work)
        digest = hashlib.sha256(library).hexdigest()
        constants = f"NATIVE_LIBRARY_SHA256 = {digest!r}\nNATIVE_LIBRARY_SIZE = {len(library)}\n"
        adapter = (HERE / "adapter.py").read_text("utf8")
        result = before + constants + "\n" + adapter + "\n\n" + GUARD + after
        compile(result, "disaster-restore-fast.py", "exec")
        stage = work / "host"
        stage.mkdir()
        runtime = result.encode("utf8")
        (stage / "disaster-restore-fast.py").write_bytes(runtime)
        (stage / LIBRARY).write_bytes(library)
        shutil.copyfile(HERE / "THIRD-PARTY-NOTICES.txt", stage / "disaster-gzip-LICENSE.txt")
        stage.rename(output)
    print(json.dumps({"referenceSha256": reference_sha, "scriptSha256": hashlib.sha256(runtime).hexdigest(),
                      "librarySha256": digest, "rust": TOOLCHAIN, "target": TARGET}))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out", type=Path, required=True)
    parser.add_argument("--reference", type=Path, default=HERE.parent / "disaster-restore.py")
    args = parser.parse_args()
    build(args.out.resolve(), args.reference.resolve())
