#!/usr/bin/env python3
"""Regenerate/check the one-line installer's pinned, complete source manifest.

Run from any directory in a Git checkout. Pin to the source commit containing
all application changes, before committing the two generated installers.
"""
import argparse
import hashlib
from pathlib import Path
import re
import subprocess
import sys

ROOT = Path(__file__).resolve().parents[1]
INSTALLERS = (ROOT / "install.sh", ROOT / "hex-helper/bootstrap.sh")

def git(*args):
    return subprocess.check_output(["git", "-C", str(ROOT), *args])

def expected_manifest():
    paths = ["LICENSE"]
    paths += [p for p in git("ls-files", "-z", "hex-helper").decode().split("\0")
              if p and p != "hex-helper/bootstrap.sh"]
    rows = []
    for path in sorted(paths):
        file = ROOT / path
        if not file.is_file() or file.is_symlink() or not re.fullmatch(r"(LICENSE|hex-helper/[A-Za-z0-9./_-]+)", path) or ".." in path:
            raise ValueError(f"Invalid source path: {path}")
        rows.append(f"{hashlib.sha256(file.read_bytes()).hexdigest()}  {path}\n")
    return "".join(rows)

def replace_once(text, pattern, replacement):
    new, n = re.subn(pattern, lambda _: replacement, text, count=1, flags=re.MULTILINE | re.DOTALL)
    if n != 1:
        raise ValueError(f"Installer template missing: {pattern}")
    return new

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--revision", help="40-character SHA of the source commit")
    parser.add_argument("--check", action="store_true", help="Verify without modifying files")
    args = parser.parse_args()
    manifest = expected_manifest()
    checksum = hashlib.sha256(manifest.encode()).hexdigest()
    version = re.search(r'^version = "([^"]+)"', (ROOT / "hex-helper/Cargo.toml").read_text(), re.M)[1]
    if args.revision and not re.fullmatch(r"[a-f0-9]{40}", args.revision):
        parser.error("--revision must be a full lowercase Git SHA")
    if not args.revision and not args.check:
        parser.error("Use --revision SHA to pin or --check to verify")
    for path in INSTALLERS:
        before = path.read_text()
        revision = args.revision or re.search(r"^ revision=([0-9a-f]{40})$", before, re.M)[1]
        updated = replace_once(before, r"^ revision=[0-9a-f]{40}$", f" revision={revision}")
        updated = replace_once(updated, r"^ manifest_sha=[0-9a-f]{64}$", f" manifest_sha={checksum}")
        updated = replace_once(updated, r"(?<=cat > checksums <<'SUMS'\n).*?(?=^SUMS$)", manifest)
        updated = replace_once(updated, r'^ echo "Installing Hex Helper [^"]+ in the current user account\."$', f' echo "Installing Hex Helper {version} in the current user account."')
        if args.check:
            if updated != before:
                sys.exit(f"Stale installer manifest: {path.relative_to(ROOT)}")
        else:
            path.write_text(updated)
    print(f"Verified {len(manifest.splitlines())} source files for Hex Helper {version}")

if __name__ == "__main__":
    main()
