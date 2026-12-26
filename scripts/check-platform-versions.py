#!/usr/bin/env python3
# SPDX-License-Identifier: AGPL-3.0-only
"""Reject mixed desktop, installer and extension versions before building."""
import json
from pathlib import Path
import plistlib
import re
import tomllib
import xml.etree.ElementTree as ET

ROOT = Path(__file__).resolve().parents[1]
APP = ROOT / "hex-helper"
version = tomllib.loads((APP / "Cargo.toml").read_text())["package"]["version"]
if not re.fullmatch(r"\d+\.\d+\.\d+", version):
    raise SystemExit("Expected a numeric desktop version")


def check(name, actual):
    if actual != version:
        raise SystemExit(f"{name} has {actual}, expected {version}")


packages = tomllib.loads((APP / "Cargo.lock").read_text())["package"]
check("Cargo.lock", next(p["version"] for p in packages if p["name"] == "hex-helper"))
for browser in ("brave", "firefox"):
    check(browser, json.loads((APP / f"extension/{browser}.json").read_bytes())["version"])
info = plistlib.loads((APP / "macos/Info.plist").read_bytes())
for name in ("CFBundleVersion", "CFBundleShortVersionString"):
    check(name, info[name])
meta = ET.parse(APP / "flatpak/io.github.Tihulu.HexHelper.metainfo.xml")
check("Flatpak", meta.find("./releases/release").attrib["version"])
for name, pattern in (
    ("hex-helper/install.sh", r"Expected Hex Helper Rust ([\d.]+)"),
    ("hex-helper/extension/popup.js", r'info.version!=="([\d.]+)"'),
    ("scripts/install-windows.ps1.in", r"\$Version = '([\d.]+)'"),
    ("install.sh", r"Installing Hex Helper ([\d.]+) in"),
    ("hex-helper/bootstrap.sh", r"Installing Hex Helper ([\d.]+) in"),
):
    matches = re.findall(pattern, (ROOT / name).read_text(encoding="utf-8"))
    if not matches:
        raise SystemExit(f"Cannot determine the version in {name}")
    for value in matches:
        check(name, value)
print(version)
