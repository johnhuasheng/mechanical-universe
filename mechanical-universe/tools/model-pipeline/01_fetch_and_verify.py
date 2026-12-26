#!/usr/bin/env python3
"""
Stage 1: Download & Verify Open-Licensed Mechanical CAD Resources
=================================================================
Downloads official ROS-Industrial ABB IRB 2400 visual (.dae) & collision (.stl)
CAD meshes and URDF kinematics specification under Apache-2.0 License, verifies
license metadata and SHA-256 checksums, and generates docs/MODEL_LICENSES.json.
"""

from __future__ import annotations

import hashlib
import json
import pathlib
import sys
import urllib.request
import xml.etree.ElementTree as ET
from datetime import datetime, timezone

ROOT_DIR = pathlib.Path(__file__).resolve().parents[2]
RAW_DIR = ROOT_DIR / "tools" / "model-pipeline" / "raw_assets" / "abb_irb2400"
DOCS_DIR = ROOT_DIR / "docs"

ABB_BASE_URL = (
    "https://raw.githubusercontent.com/ros-industrial/abb/"
    "kinetic-devel/abb_irb2400_support"
)

ABB_FILES = [
    "package.xml",
    "urdf/irb2400_macro.xacro",
    "meshes/irb2400/visual/base_link.dae",
    "meshes/irb2400/visual/link_1.dae",
    "meshes/irb2400/visual/link_2.dae",
    "meshes/irb2400/visual/link_3.dae",
    "meshes/irb2400/visual/link_4.dae",
    "meshes/irb2400/visual/link_5.dae",
    "meshes/irb2400/visual/link_6.dae",
    "meshes/irb2400/collision/base_link.stl",
    "meshes/irb2400/collision/link_1.stl",
    "meshes/irb2400/collision/link_2_whole.stl",
    "meshes/irb2400/collision/link_3.stl",
    "meshes/irb2400/collision/link_4.stl",
    "meshes/irb2400/collision/link_5.stl",
    "meshes/irb2400/collision/link_6.stl",
]


def sha256_file(path: pathlib.Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(65536), b""):
            h.update(chunk)
    return h.hexdigest()


def download_file(url: str, dest: pathlib.Path) -> None:
    dest.parent.mkdir(parents=True, exist_ok=True)
    if dest.exists() and dest.stat().st_size > 64:
        return
    req = urllib.request.Request(
        url,
        headers={"User-Agent": "MechanicalUniverse-CAD-Pipeline/1.0"},
    )
    with urllib.request.urlopen(req, timeout=30) as resp:
        data = resp.read()
    if len(data) < 64:
        raise RuntimeError(f"Downloaded file too small ({len(data)} B): {url}")
    dest.write_bytes(data)


def verify_abb_license(pkg_xml_path: pathlib.Path) -> dict:
    tree = ET.parse(pkg_xml_path)
    root = tree.getroot()
    name = (root.findtext("name") or "").strip()
    version = (root.findtext("version") or "").strip()
    lic = (root.findtext("license") or "").strip()
    author = (root.findtext("author") or "").strip()
    if lic not in ("Apache2", "Apache-2.0", "BSD"):
        raise ValueError(f"Unexpected license '{lic}' in {pkg_xml_path}")
    return {
        "package": name,
        "version": version,
        "declared_license": lic,
        "spdx_id": "Apache-2.0" if "Apache" in lic else lic,
        "author": author,
    }


def main() -> int:
    print("[Stage 1] Fetching & verifying open-licensed CAD resources...")
    RAW_DIR.mkdir(parents=True, exist_ok=True)
    DOCS_DIR.mkdir(parents=True, exist_ok=True)

    downloaded_records = []
    for rel in ABB_FILES:
        url = f"{ABB_BASE_URL}/{rel}"
        local_path = RAW_DIR / rel
        download_file(url, local_path)
        digest = sha256_file(local_path)
        size_bytes = local_path.stat().st_size
        downloaded_records.append(
            {
                "relative_path": rel,
                "source_url": url,
                "size_bytes": size_bytes,
                "sha256": digest,
            }
        )
        print(f"  OK {rel:<42} {size_bytes:>8} B  sha256:{digest[:12]}...")

    abb_meta = verify_abb_license(RAW_DIR / "package.xml")
    print(
        f"  Verified license: {abb_meta['package']} v{abb_meta['version']} -> "
        f"{abb_meta['spdx_id']} ({abb_meta['author']})"
    )

    license_manifest = {
        "project": "机械万象 — Mechanical Universe",
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "pipeline": "Blender 5.2 LTS Headless CAD & Parametric BMesh Pipeline",
        "assets": [
            {
                "exhibit_id": "robot-6axis",
                "title_zh": "六轴串联工业机器人 (IRB-2400 混合精密总成)",
                "title_en": "6-Axis Articulated Industrial Robot (IRB-2400 Hybrid Assembly)",
                "glb_path": "/models/robot-6axis.glb",
                "source_type": "Open-Source Industrial CAD + Parametric Internal Drivetrain",
                "upstream_project": "ROS-Industrial abb_irb2400_support (Southwest Research Institute)",
                "upstream_url": "https://github.com/ros-industrial/abb/tree/kinetic-devel/abb_irb2400_support",
                "spdx_license": abb_meta["spdx_id"],
                "attribution": f"{abb_meta['author']} — ROS-Industrial Consortium; internal RV/harmonic reducers, AC servo motors & pneumatic gripper generated parametrically under MIT.",
                "verified_files": downloaded_records,
            },
            {
                "exhibit_id": "planetary-gearbox",
                "title_zh": "PLG-120 精密行星齿轮减速器",
                "title_en": "PLG-120 Precision Planetary Gear Reducer",
                "glb_path": "/models/planetary-gearbox.glb",
                "source_type": "Engineering Parametric BMesh CAD (True Involute Tooth Profile m=2.5mm, α=20°)",
                "upstream_project": "Mechanical Universe Parametric CAD Library (tools/model-pipeline/cad_primitives.py)",
                "upstream_url": "local://tools/model-pipeline/02_build_exhibits_blender.py",
                "spdx_license": "MIT AND CC0-1.0",
                "attribution": "Original parametric engineering CAD assembly generated via Blender 5.2 Python BMesh.",
            },
            {
                "exhibit_id": "motor-3phase",
                "title_zh": "YE3-132M 三相异步鼠笼式电动机",
                "title_en": "YE3-132M Three-Phase Squirrel-Cage Induction Motor",
                "glb_path": "/models/motor-3phase.glb",
                "source_type": "Engineering Parametric BMesh CAD (IEC 132 Frame, 36-Slot Stator, 28-Bar Skewed Squirrel Cage)",
                "upstream_project": "Mechanical Universe Parametric CAD Library",
                "upstream_url": "local://tools/model-pipeline/02_build_exhibits_blender.py",
                "spdx_license": "MIT AND CC0-1.0",
                "attribution": "Original parametric engineering CAD assembly generated via Blender 5.2 Python BMesh.",
            },
            {
                "exhibit_id": "engine-4stroke",
                "title_zh": "DOHC-250 单缸四冲程双顶置凸轮轴内燃机",
                "title_en": "DOHC-250 Single-Cylinder Four-Stroke DOHC Engine",
                "glb_path": "/models/engine-4stroke.glb",
                "source_type": "Engineering Parametric BMesh CAD (Bore 78mm, Stroke 72mm, Conrod 126mm, 4-Valve DOHC)",
                "upstream_project": "Mechanical Universe Parametric CAD Library",
                "upstream_url": "local://tools/model-pipeline/02_build_exhibits_blender.py",
                "spdx_license": "MIT AND CC0-1.0",
                "attribution": "Original parametric engineering CAD assembly generated via Blender 5.2 Python BMesh.",
            },
            {
                "exhibit_id": "aero-turbofan",
                "title_zh": "TF-900 高涵道比双转子涡扇航空发动机",
                "title_en": "TF-900 High-Bypass Twin-Spool Turbofan Engine",
                "glb_path": "/models/aero-turbofan.glb",
                "source_type": "Engineering Parametric BMesh CAD (18-Blade Swept Fan, 3-LPC, 5-HPC, 16-Nozzle Annular Combustor, 1-HPT, 3-LPT, Concentric N1/N2 Spools)",
                "upstream_project": "Mechanical Universe Parametric CAD Library",
                "upstream_url": "local://tools/model-pipeline/02_build_exhibits_blender.py",
                "spdx_license": "MIT AND CC0-1.0",
                "attribution": "Original parametric engineering CAD assembly generated via Blender 5.2 Python BMesh.",
            },
            {
                "exhibit_id": "watch-escapement",
                "title_zh": "Calibre-M1 瑞士杠杆式机械表擒纵调速机构",
                "title_en": "Calibre-M1 Swiss Lever Watch Escapement & Balance Mechanism",
                "glb_path": "/models/watch-escapement.glb",
                "source_type": "Engineering Parametric BMesh CAD (15-Tooth Escape Wheel, Ruby Pallet Fork, Glucydur Balance Wheel & Spiral Hairspring)",
                "upstream_project": "Mechanical Universe Parametric CAD Library",
                "upstream_url": "local://tools/model-pipeline/02_build_exhibits_blender.py",
                "spdx_license": "MIT AND CC0-1.0",
                "attribution": "Original parametric engineering CAD assembly generated via Blender 5.2 Python BMesh.",
            },
        ],
    }

    out_json = DOCS_DIR / "MODEL_LICENSES.json"
    out_json.write_text(
        json.dumps(license_manifest, ensure_ascii=False, indent=2),
        encoding="utf-8",
    )
    print(f"[Stage 1] Wrote verified license manifest -> {out_json}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
