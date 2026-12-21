#!/usr/bin/env python3
"""Synchronize codex_pdf.bat (root & src/generated) from shared CSS and PowerShell sources."""

from __future__ import annotations

import argparse
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
CSS_PATH = ROOT / "src" / "shared" / "transcriptPdf.css"
PS_PATH = ROOT / "src" / "scripts" / "codex_pdf.ps1"
ROOT_BAT = ROOT / "codex_pdf.bat"
GENERATED_BAT = ROOT / "src" / "generated" / "codex_pdf.bat"
TARGETS = (ROOT_BAT, GENERATED_BAT)

MARKER = "REM ================== EMBEDDED PAYLOAD =================="
CSS_PLACEHOLDER = "/*__TRANSCRIPT_CSS__*/"

BAT_HEADER = "\r\n".join(
    [
        "@echo off",
        "setlocal",
        "title Folio - Codex CLI to PDF",
        'set "SCRIPT_PATH=%~f0"',
        'powershell -NoProfile -ExecutionPolicy Bypass -Command "$c=[IO.File]::ReadAllText($env:SCRIPT_PATH,[Text.Encoding]::UTF8);$p=($c -split (\'#__\'+\'PS__\'),2)[1];Invoke-Expression $p"',
        "if errorlevel 1 pause",
        "exit /b",
        MARKER,
        "#__PS__",
    ]
)


def build_payload() -> tuple[bytes, str, str]:
    css = CSS_PATH.read_text(encoding="utf-8").replace("\r\n", "\n").strip()
    ps = PS_PATH.read_text(encoding="utf-8").replace("\r\n", "\n").strip()

    if CSS_PLACEHOLDER not in ps:
        raise ValueError(f"Missing placeholder {CSS_PLACEHOLDER!r} in {PS_PATH}")

    indented_css = "\n".join(f"  {line}" if line else "" for line in css.splitlines())
    merged_ps = ps.replace(CSS_PLACEHOLDER, indented_css)

    if CSS_PLACEHOLDER in merged_ps:
        raise ValueError("Placeholder remained after CSS injection")

    merged_crlf = merged_ps.replace("\n", "\r\n")
    blob = f"{BAT_HEADER}\r\n{merged_crlf}\r\n".encode("utf-8")
    return blob, indented_css, merged_ps


def verify_roundtrip(blob: bytes, expected_css: str, expected_ps: str) -> None:
    if b"\r\n" not in blob:
        raise AssertionError("Generated .bat is missing CRLF line endings")
    stripped_crlf = blob.replace(b"\r\n", b"")
    if b"\n" in stripped_crlf or b"\r" in stripped_crlf:
        raise AssertionError("Generated .bat contains non-CRLF line endings")

    text = blob.decode("utf-8").replace("\r\n", "\n")
    parts = text.split("#__PS__\n", 1)
    if len(parts) != 2:
        raise AssertionError("Generated .bat is missing #__PS__ payload marker")

    embedded_ps = parts[1].strip()
    if embedded_ps != expected_ps:
        raise AssertionError("Round-trip PowerShell payload mismatch")
    if expected_css not in embedded_ps:
        raise AssertionError("Round-trip shared CSS missing from embedded payload")
    if CSS_PLACEHOLDER in embedded_ps:
        raise AssertionError("Unresolved CSS placeholder found in payload")


def main() -> int:
    parser = argparse.ArgumentParser(
        description="Sync root and src/generated codex_pdf.bat with round-trip verification."
    )
    parser.add_argument(
        "--check",
        action="store_true",
        help="Verify generated launchers are in sync without modifying disk.",
    )
    args = parser.parse_args()

    payload, expected_css, expected_ps = build_payload()
    verify_roundtrip(payload, expected_css, expected_ps)

    if args.check:
        ok = True
        for target in TARGETS:
            if not target.is_file() or target.read_bytes() != payload:
                print(f"OUT OF SYNC: {target.relative_to(ROOT)}", file=sys.stderr)
                ok = False
        if not ok:
            print("Run: python3 scripts/sync_launcher.py", file=sys.stderr)
            return 1
        print(
            f"OK: codex_pdf.bat and src/generated/codex_pdf.bat are in sync "
            f"({len(payload)} bytes, round-trip verified)."
        )
        return 0

    for target in TARGETS:
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_bytes(payload)

    print(
        f"Synced codex_pdf.bat and src/generated/codex_pdf.bat "
        f"({len(payload)} bytes, round-trip verified)."
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
