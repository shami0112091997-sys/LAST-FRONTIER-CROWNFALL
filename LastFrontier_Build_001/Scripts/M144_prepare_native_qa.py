#!/usr/bin/env python3
"""Prepare an isolated, install-separate CROWNFALL native startup test, never release."""
import argparse
import hashlib
import json
from pathlib import Path
import re
import runpy
import sys

PROJECT = "LastFrontier_Build_001"
ENTRY = "/Engine/Maps/Entry"
QA_PACKAGE = "com.crownfall.stronghold.nativeqa"
EXPECTED_MAP_SHA256 = "c611bffdf4db55675d253407c5ac5c924b3ef944236a4ce48790c2ce42393474"
MAPS = "/Script/EngineSettings.GameMapsSettings"
ANDROID = "/Script/AndroidRuntimeSettings.AndroidRuntimeSettings"
PAD = "/Script/GooglePADEditor.GooglePADRuntimeSettings"
PACKAGING = "/Script/UnrealEd.ProjectPackagingSettings"


def change(ini, section, key, before, after):
    lines = ini.splitlines(keepends=True)
    active = False
    matches = []
    sections = 0
    for i, line in enumerate(lines):
        header = re.fullmatch(r"\s*\[([^\]]+)\]\s*", line)
        if header:
            active = header[1] == section
            sections += active
        elif active and re.match(r"^\s*" + re.escape(key) + r"\s*=", line, re.I):
            matches.append(i)
    if sections != 1 or len(matches) != 1 or lines[matches[0]].strip() != f"{key}={before}":
        raise ValueError(f"unexpected or duplicate config: {section}:{key}")
    i = matches[0]
    lines[i] = f"{key}={after}" + ("\n" if lines[i].endswith("\n") else "")
    return "".join(lines)


def configure(game, engine, descriptor):
    for key in ("GameDefaultMap", "EditorStartupMap"):
        engine = change(engine, MAPS, key, ENTRY, ENTRY)
    for key, before, after in (
        ("PackageName", "com.crownfall.stronghold", QA_PACKAGE),
        ("StoreVersion", "215", "1"),
        ("VersionDisplayName", "2.2.0", "qa-entry-1"),
        ("bPackageDataInsideApk", "False", "True"),
        ("bEnableBundle", "True", "False"),
    ):
        engine = change(engine, ANDROID, key, before, after)
    engine = change(engine, PAD, "bEnablePlugin", "True", "False")
    game = change(game, "/Script/EngineSettings.GeneralProjectSettings",
                  "ProjectName", "LAST FRONTIER: CROWNFALL", "CROWNFALL Native QA")
    if game.count(f"[{PACKAGING}]") != 1 or re.search(r"(?im)^\s*[+!.-]?MapsToCook\s*=", game):
        raise ValueError("unexpected map packaging settings")
    game = game.replace(f"[{PACKAGING}]", f'[{PACKAGING}]\n+MapsToCook=(FilePath="{ENTRY}")')
    if "/Game/Maps/TestMap" in engine or "/Game/Maps/TestMap" in game:
        raise ValueError("historic bad map is still referenced")
    project = json.loads(descriptor)
    if project.get("EngineAssociation") != "5.8":
        raise ValueError("unexpected engine version")
    enabled = [p for p in project["Plugins"] if p.get("Name") == "GooglePAD"]
    if len(enabled) != 1 or enabled[0].get("Enabled") is not True:
        raise ValueError("unexpected GooglePAD plugin config")
    enabled[0]["Enabled"] = False
    return game, engine, json.dumps(project, indent=2) + "\n"


def prepare(repo, target):
    repo = repo.resolve(strict=True)
    target = target.resolve()
    recovery = runpy.run_path(str(repo / PROJECT / "Scripts/M136_Isolated_Map_Sandbox.py"))
    status, rc = recovery["prepare"](repo, target)
    if rc:
        raise ValueError(status)
    root = target / PROJECT
    quarantine = target / "M136_Quarantine"
    quarantined = quarantine / "TestMap_M60_KNOWN_BAD_DO_NOT_USE.umap"
    if hashlib.sha256(quarantined.read_bytes()).hexdigest() != EXPECTED_MAP_SHA256:
        raise ValueError("unexpected historical map SHA-256")
    if any((root / "Content").rglob("*.umap")):
        raise ValueError("QA source must not contain the historic bad map")
    outputs = configure((root / "Config/DefaultGame.ini").read_text(),
                        (root / "Config/DefaultEngine.ini").read_text(),
                        (quarantine / "OriginalLastFrontier.uproject").read_text())
    for relative, contents in zip(("Config/DefaultGame.ini", "Config/DefaultEngine.ini",
                                   "LastFrontier.uproject"), outputs):
        base = root / relative
        base.write_text(contents, encoding="utf-8")
    report = {"status": "NATIVE_QA_SOURCE_PREPARED", "startup_map": ENTRY,
              "android_package": QA_PACKAGE, "android_version_code": 1,
              "historical_map_sha256": EXPECTED_MAP_SHA256,
              "engine_executed": False, "apk_built": False, "device_tested": False,
              "production_distribution": False}
    (target / "NATIVE_QA_PREFLIGHT.json").write_text(json.dumps(report, indent=2) + "\n")
    return report


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--repo", required=True, type=Path)
    parser.add_argument("--new-sandbox", required=True, type=Path)
    cfg = parser.parse_args()
    try:
        result = prepare(cfg.repo, cfg.new_sandbox)
    except (OSError, ValueError, KeyError, TypeError) as e:
        print(f"NATIVE_QA_BLOCKED: {e}", file=sys.stderr)
        return 2
    print(json.dumps(result, indent=2))
    return 0


if __name__ == "__main__":
    sys.exit(main())
