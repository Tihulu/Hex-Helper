#!/usr/bin/env python3
# SPDX-License-Identifier: AGPL-3.0-only
"""Pin the installers to the tested artifacts. Never modify a source checkout."""
import hashlib
from pathlib import Path
import re
import sys

ROOT = Path(__file__).resolve().parents[1]
version, target = sys.argv[1:]
dest = Path(target).resolve()
if not re.fullmatch(r"\d+\.\d+\.\d+", version) or dest == ROOT:
    raise SystemExit("Expected a release version and a separate output directory")


def digest(name):
    file = dest / name
    if not file.is_file() or file.stat().st_size == 0:
        raise SystemExit(f"Missing package {name}")
    with file.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def replace_once(text, pattern, replacement):
    new, count = re.subn(pattern, lambda _: replacement, text, flags=re.MULTILINE)
    if count != 1:
        raise SystemExit(f"Expected exactly one occurrence of {pattern}")
    return new


digest("Hex-Helper-Linux-x86_64.tar.gz")
digest(f"Hex-Helper-{version}-install.sh")
mac = digest(f"Hex-Helper-{version}-arm64.dmg")
win = digest("Hex-Helper-Windows-x64.zip")
template = (ROOT / "install-mac.sh").read_text(encoding="utf-8")
template = replace_once(template, r"^version=[\d.]+$", f"version={version}")
template = replace_once(template, r"^sha=[a-f0-9]{64}$", f"sha={mac}")
template = template.replace("/v$version-macos/", "/v$version/")
if "/v$version/Hex-Helper-$version-arm64.dmg" not in template:
    raise SystemExit("Unexpected macOS download URL")
ps = (ROOT / "scripts/install-windows.ps1.in").read_text(encoding="ascii")
if f"$Version = '{version}'" not in ps:
    raise SystemExit("Windows installer version mismatch")
ps = replace_once(ps, "__HEX_HELPER_WINDOWS_SHA256__", win)
(dest / "install-mac.sh").write_text(template, encoding="utf-8")
(dest / "install-windows.ps1").write_text(ps, encoding="ascii")
print(f"Verified package set for {version}. macOS = {mac} Windows = {win}")
