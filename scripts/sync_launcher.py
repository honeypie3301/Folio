#!/usr/bin/env python3
"""Build and sync codex_pdf.bat (root & src/generated) as an offline Folio.exe builder."""

from __future__ import annotations

import argparse
import base64
import io
import os
import subprocess
import sys
import tempfile
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
PS_PATH = ROOT / "src" / "scripts" / "build_desktop.ps1"
CS_PATH = ROOT / "src" / "scripts" / "FolioDesktop.cs"
ICO_PATH = ROOT / "public" / "favicon.ico"
ROOT_BAT = ROOT / "codex_pdf.bat"
GENERATED_BAT = ROOT / "src" / "generated" / "codex_pdf.bat"
TARGETS = (ROOT_BAT, GENERATED_BAT)

BOOTSTRAP_PS = "\n".join(
    [
        "$ErrorActionPreference = 'Stop'",
        "$batPath = $env:SCRIPT_PATH",
        "if (-not $batPath -or -not [System.IO.File]::Exists($batPath)) { throw 'Launcher script path was not found.' }",
        "$raw = [System.IO.File]::ReadAllText($batPath, [System.Text.Encoding]::UTF8)",
        "$sTag = '#__PS' + '_START__'",
        "$eTag = '#__PS' + '_END__'",
        "$sIdx = $raw.IndexOf($sTag, [System.StringComparison]::Ordinal)",
        "$eIdx = $raw.IndexOf($eTag, [System.StringComparison]::Ordinal)",
        "if ($sIdx -lt 0 -or $eIdx -le $sIdx) { throw 'Missing embedded PowerShell builder section.' }",
        "$psBody = $raw.Substring($sIdx + $sTag.Length, $eIdx - ($sIdx + $sTag.Length)).Trim()",
        "$tmpPs = [System.IO.Path]::Combine([System.IO.Path]::GetTempPath(), 'folio-build-' + [Guid]::NewGuid().ToString('N') + '.ps1')",
        "try {",
        "  [System.IO.File]::WriteAllText($tmpPs, $psBody, (New-Object System.Text.UTF8Encoding($true)))",
        "  & $tmpPs",
        "  exit $LASTEXITCODE",
        "} finally {",
        "  if ([System.IO.File]::Exists($tmpPs)) { [System.IO.File]::Delete($tmpPs) }",
        "}",
    ]
)

BOOTSTRAP_B64 = base64.b64encode(BOOTSTRAP_PS.encode("utf-16-le")).decode("ascii")

BAT_HEADER = "\r\n".join(
    [
        "@echo off",
        "setlocal EnableExtensions",
        "title Folio - Build Desktop App",
        'set "SCRIPT_PATH=%~f0"',
        f"powershell -NoProfile -ExecutionPolicy Bypass -EncodedCommand {BOOTSTRAP_B64}",
        "if errorlevel 1 (",
        "  echo.",
        "  echo Build failed.",
        '  if /i not "%~1"=="--no-pause" pause',
        "  exit /b 1",
        ")",
        'if /i not "%~1"=="--no-pause" pause',
        "exit /b 0",
        "REM ================== EMBEDDED PAYLOAD ==================",
        "#__PS_START__",
    ]
)

FIXED_ZIP_TIME = (2026, 1, 1, 0, 0, 0)


def wrap_b64(data: bytes, width: int = 76) -> str:
    encoded = base64.b64encode(data).decode("ascii")
    return "\n".join(encoded[i : i + width] for i in range(0, len(encoded), width))


def extract_section(text: str, name: str) -> str:
    start_tag = f"#__{name}_START__"
    end_tag = f"#__{name}_END__"
    s = text.find(start_tag)
    e = text.find(end_tag)
    if s < 0 or e <= s:
        raise AssertionError(f"Missing section {name}")
    return text[s + len(start_tag) : e]


def load_folio_ico() -> bytes:
    """Load the crisp multi-size monochrome ICO used by Folio.exe and the web app."""
    if not ICO_PATH.is_file():
        raise FileNotFoundError(f"Missing icon file: {ICO_PATH}")
    data = ICO_PATH.read_bytes()
    if data[:4] != b"\x00\x00\x01\x00":
        raise ValueError(f"Invalid ICO header in {ICO_PATH}")
    return data


def build_desktop_bundle_zip() -> bytes:
    env = os.environ.copy()
    env["FOLIO_DESKTOP_BUILD"] = "1"
    vite_bin = ROOT / "node_modules" / ".bin" / ("vite.cmd" if os.name == "nt" else "vite")
    with tempfile.TemporaryDirectory(prefix="folio-vite-") as tmp_dir:
        out_dir = Path(tmp_dir)
        cmd = [str(vite_bin), "build", "--outDir", str(out_dir), "--emptyOutDir"]
        if not vite_bin.exists():
            cmd = ["npx", "vite", "build", "--outDir", str(out_dir), "--emptyOutDir"]
        res = subprocess.run(cmd, cwd=ROOT, env=env, capture_output=True, text=True)
        if res.returncode != 0:
            sys.stderr.write(res.stdout)
            sys.stderr.write(res.stderr)
            raise RuntimeError(f"Desktop Vite build failed with exit code {res.returncode}")

        files = sorted(
            p for p in out_dir.rglob("*") if p.is_file() and "assets/aistudio/" not in p.relative_to(out_dir).as_posix()
        )
        if not any(p.relative_to(out_dir).as_posix() == "index.html" for p in files):
            raise RuntimeError("Desktop Vite build did not produce index.html")

        buf = io.BytesIO()
        with zipfile.ZipFile(buf, "w", compression=zipfile.ZIP_DEFLATED, compresslevel=9) as zf:
            for file_path in files:
                rel = file_path.relative_to(out_dir).as_posix()
                info = zipfile.ZipInfo(rel, date_time=FIXED_ZIP_TIME)
                info.compress_type = zipfile.ZIP_DEFLATED
                info.external_attr = 0o644 << 16
                zf.writestr(info, file_path.read_bytes())
        return buf.getvalue()


def build_payload() -> tuple[bytes, str, bytes]:
    ps = PS_PATH.read_text(encoding="utf-8").replace("\r\n", "\n").strip()
    cs_bytes = CS_PATH.read_bytes().replace(b"\r\n", b"\n")
    app_zip = build_desktop_bundle_zip()
    ico_bytes = load_folio_ico()

    body = "\n".join(
        [
            ps,
            "#__PS_END__",
            "#__CS_B64_START__",
            wrap_b64(cs_bytes),
            "#__CS_B64_END__",
            "#__APP_ZIP_B64_START__",
            wrap_b64(app_zip),
            "#__APP_ZIP_B64_END__",
            "#__ICO_B64_START__",
            wrap_b64(ico_bytes),
            "#__ICO_B64_END__",
        ]
    )
    blob = f"{BAT_HEADER}\r\n{body.replace(chr(10), chr(13) + chr(10))}\r\n".encode("utf-8")
    return blob, ps, cs_bytes


def verify_blob(blob: bytes, expected_ps: str, expected_cs: bytes) -> None:
    if b"\r\n" not in blob:
        raise AssertionError("Generated .bat is missing CRLF line endings")
    stripped = blob.replace(b"\r\n", b"")
    if b"\n" in stripped or b"\r" in stripped:
        raise AssertionError("Generated .bat contains non-CRLF line endings")

    text = blob.decode("utf-8").replace("\r\n", "\n")
    embedded_ps = extract_section(text, "PS").strip()
    if embedded_ps != expected_ps:
        raise AssertionError("Embedded PowerShell builder mismatch")

    embedded_cs = base64.b64decode("".join(extract_section(text, "CS_B64").split()))
    if embedded_cs != expected_cs:
        raise AssertionError("Embedded FolioDesktop.cs mismatch")

    embedded_zip = base64.b64decode("".join(extract_section(text, "APP_ZIP_B64").split()))
    with zipfile.ZipFile(io.BytesIO(embedded_zip), "r") as zf:
        names = set(zf.namelist())
        if "index.html" not in names:
            raise AssertionError("Embedded app.zip missing index.html")
        if any("aistudio/" in n for n in names):
            raise AssertionError("Embedded app.zip unexpectedly contains aistudio assets")

    embedded_ico = base64.b64decode("".join(extract_section(text, "ICO_B64").split()))
    if embedded_ico != ICO_PATH.read_bytes():
        raise AssertionError("Embedded folio.ico does not match public/favicon.ico")

    for line in blob.splitlines():
        if line.startswith(b"powershell ") and b"-EncodedCommand " in line:
            if len(line) > 4096:
                raise AssertionError(f"Generated .bat header command too long ({len(line)} bytes)")
        elif len(line) > 1000:
            raise AssertionError(f"Generated .bat line too long ({len(line)} bytes)")


def main() -> int:
    parser = argparse.ArgumentParser(
        description="Build and sync root and src/generated codex_pdf.bat (Folio.exe builder)."
    )
    parser.add_argument(
        "--check",
        action="store_true",
        help="Verify generated launchers match source scripts and embedded payload integrity.",
    )
    args = parser.parse_args()

    if args.check:
        expected_ps = PS_PATH.read_text(encoding="utf-8").replace("\r\n", "\n").strip()
        expected_cs = CS_PATH.read_bytes().replace(b"\r\n", b"\n")
        blobs: list[bytes] = []
        for target in TARGETS:
            if not target.is_file():
                print(f"MISSING: {target.relative_to(ROOT)}", file=sys.stderr)
                return 1
            data = target.read_bytes()
            verify_blob(data, expected_ps, expected_cs)
            blobs.append(data)
        if blobs[0] != blobs[1]:
            print("OUT OF SYNC: codex_pdf.bat and src/generated/codex_pdf.bat differ", file=sys.stderr)
            return 1
        print(
            f"OK: codex_pdf.bat and src/generated/codex_pdf.bat are in sync "
            f"({len(blobs[0])} bytes, verified)."
        )
        return 0

    payload, expected_ps, expected_cs = build_payload()
    verify_blob(payload, expected_ps, expected_cs)

    for target in TARGETS:
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_bytes(payload)

    print(
        f"Synced codex_pdf.bat and src/generated/codex_pdf.bat "
        f"({len(payload)} bytes, verified)."
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
