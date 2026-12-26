"""
Stages 2–8: Blender 5.2 Headless CAD Conversion, Parametric Assembly & GLB Exporter
===================================================================================
Run via:
  blender.exe --background --python tools/model-pipeline/02_build_exhibits_blender.py

Performs:
  2. CAD mesh import & conversion (COLLADA .dae -> BMesh)
  3. Independent mechanical part separation & hierarchical joint parenting
  4. Duplicate vertex welding, manifold cleanup & outward normal recalculation
  5. Unified metric right-handed Y-up coordinate frame (1 unit = 1.0 m)
  6. Exact kinematic joint pivots, rotation axes & assembly datum metadata
  7. Triangle budget & PBR metallic-roughness material optimization
  8. Real-time WebGL GLB binary export + `public/models/manifest.json`
"""

from __future__ import annotations

import json
import math
import pathlib
import sys
from datetime import datetime, timezone

import bmesh
import bpy
from mathutils import Matrix, Vector

THIS_DIR = pathlib.Path(__file__).resolve().parent
if str(THIS_DIR) not in sys.path:
    sys.path.insert(0, str(THIS_DIR))

from cad_primitives import (  # noqa: E402
    add_annulus_extrusion,
    add_ball_bearing,
    add_box,
    add_extruded_2d_ring_profile,
    add_helical_spring,
    add_internal_ring_gear,
    add_involute_gear,
    add_lathe_profile,
    add_socket_cap_bolt,
    add_spiral_hairspring,
    finalize_bmesh_to_object,
    load_ros_collada_dae_into_bmesh,
    reset_scene,
)

ROOT_DIR = THIS_DIR.parents[1]
RAW_ABB_DIR = THIS_DIR / "raw_assets" / "abb_irb2400" / "meshes" / "irb2400" / "visual"
OUT_MODELS_DIR = ROOT_DIR / "public" / "models"


def calc_scene_stats() -> dict:
    total_verts = 0
    total_tris = 0
    part_stats = []
    min_v = Vector((1e9, 1e9, 1e9))
    max_v = Vector((-1e9, -1e9, -1e9))

    depsgraph = bpy.context.evaluated_depsgraph_get()
    for obj in bpy.context.scene.objects:
        if obj.type != "MESH":
            continue
        eval_obj = obj.evaluated_get(depsgraph)
        mesh = eval_obj.to_mesh()
        mesh.calc_loop_triangles()
        nv = len(mesh.vertices)
        nt = len(mesh.loop_triangles)
        total_verts += nv
        total_tris += nt

        mw = obj.matrix_world
        p_min = Vector((1e9, 1e9, 1e9))
        p_max = Vector((-1e9, -1e9, -1e9))
        for v in mesh.vertices:
            wv = mw @ v.co
            for k in range(3):
                p_min[k] = min(p_min[k], wv[k])
                p_max[k] = max(p_max[k], wv[k])
                min_v[k] = min(min_v[k], wv[k])
                max_v[k] = max(max_v[k], wv[k])

        part_stats.append(
            {
                "node": obj.name,
                "parent": obj.parent.name if obj.parent else None,
                "pivot": [round(float(c), 5) for c in obj.location],
                "world_center": [round(0.5 * float(p_min[k] + p_max[k]), 5) for k in range(3)],
                "bbox_size": [round(float(p_max[k] - p_min[k]), 5) for k in range(3)],
                "vertices": nv,
                "triangles": nt,
                "material": mesh.materials[0].name if mesh.materials else "Default",
            }
        )
        eval_obj.to_mesh_clear()

    return {
        "total_parts": len(part_stats),
        "total_vertices": total_verts,
        "total_triangles": total_tris,
        "bbox_min": [round(float(c), 5) for c in min_v],
        "bbox_max": [round(float(c), 5) for c in max_v],
        "parts": part_stats,
    }


def export_current_glb(exhibit_id: str) -> dict:
    OUT_MODELS_DIR.mkdir(parents=True, exist_ok=True)
    out_path = OUT_MODELS_DIR / f"{exhibit_id}.glb"
    stats = calc_scene_stats()
    bpy.ops.export_scene.gltf(
        filepath=str(out_path),
        export_format="GLB",
        export_yup=False,
        export_apply=False,
        export_normals=True,
        export_tangents=False,
        export_materials="EXPORT",
        export_cameras=False,
        export_lights=False,
        export_extras=True,
    )
    stats["exhibit_id"] = exhibit_id
    stats["glb_file"] = f"/models/{exhibit_id}.glb"
    stats["file_size_kb"] = round(out_path.stat().st_size / 1024.0, 1)
    print(
        f"  [Exported] {exhibit_id:<20} parts={stats['total_parts']:>2}  "
        f"tris={stats['total_triangles']:>6}  size={stats['file_size_kb']:>6.1f} KB"
    )
    return stats


# ===========================================================================
# 1. PLG-120 Precision Planetary Gear Reducer (`planetary-gearbox`)
# ===========================================================================

def build_planetary_gearbox() -> dict:
    reset_scene()
    m = 0.0025  # 2.5 mm module
    zs, zp, zr = 18, 27, 72
    rs = 0.5 * m * zs  # 0.0225 m
    rp = 0.5 * m * zp  # 0.03375 m
    rc = rs + rp       # 0.05625 m
    fw = 0.036

    # 1. Rear Input Flanged Housing
    bm = bmesh.new()
    add_annulus_extrusion(bm, r_inner=0.042, r_outer=0.106, z_min=-0.068, z_max=-0.048, segments=56)
    add_annulus_extrusion(bm, r_inner=0.096, r_outer=0.106, z_min=-0.048, z_max=-0.020, segments=56)
    add_annulus_extrusion(bm, r_inner=0.024, r_outer=0.044, z_min=-0.088, z_max=-0.068, segments=40)
    # 4 square mounting flange ears
    for i in range(4):
        ang = math.pi * 0.25 + i * math.pi * 0.5
        ex, ey = 0.096 * math.cos(ang), 0.096 * math.sin(ang)
        add_box(bm, (0.028, 0.028, 0.014), center=(ex, ey, -0.061), rot_euler=(0.0, 0.0, ang))
    finalize_bmesh_to_object(bm, "housing_rear", "CastIronDark", (0.0, 0.0, 0.0))

    # 2. Input Deep-Groove Ball Bearing 6008
    bm = bmesh.new()
    add_ball_bearing(bm, r_inner=0.016, r_outer=0.041, width=0.015, z_center=0.0, num_balls=12)
    finalize_bmesh_to_object(bm, "bearing_input", "ChromeShaftSteel", (0.0, 0.0, -0.052))

    # 3. Sun Gear (Zs=18) + Stepped Input Shaft
    bm = bmesh.new()
    add_involute_gear(
        bm, teeth=zs, module_m=m, face_width=fw, bore_radius=0.009,
        z_center=0.0, phase_rad=0.0, web_recess=False,
    )
    add_annulus_extrusion(bm, r_inner=0.0, r_outer=0.016, z_min=-0.128, z_max=-0.018, segments=36)
    add_annulus_extrusion(bm, r_inner=0.0, r_outer=0.011, z_min=-0.018, z_max=0.024, segments=28)
    # Parallel shaft key
    add_box(bm, (0.005, 0.005, 0.036), center=(0.0, 0.0165, -0.104))
    finalize_bmesh_to_object(bm, "sun_gear_shaft", "AnodizedAmber", (0.0, 0.0, 0.0))

    # 4. Internal Ring Gear (Zr=72)
    bm = bmesh.new()
    add_internal_ring_gear(
        bm, teeth=zr, module_m=m, face_width=fw + 0.004, outer_radius=0.106,
        z_center=0.0, phase_rad=math.pi / zr, locator_ribs=8,
    )
    finalize_bmesh_to_object(bm, "ring_gear", "HardenedGearSteel", (0.0, 0.0, 0.0))

    # 5-7. Three Planet Gears (Zp=27) at 0°, 120°, 240°
    for idx in range(3):
        orbit_ang = idx * (2.0 * math.pi / 3.0)
        px, py = rc * math.cos(orbit_ang), rc * math.sin(orbit_ang)
        bm = bmesh.new()
        add_involute_gear(
            bm, teeth=zp, module_m=m, face_width=fw - 0.002, bore_radius=0.011,
            z_center=0.0, phase_rad=orbit_ang, hub_radius=0.016, hub_width=fw,
            web_recess=True,
        )
        finalize_bmesh_to_object(
            bm, f"planet_gear_{idx + 1}", "MachinedSteel", (px, py, 0.0)
        )

    # 8. Planet Pins + Needle Bushings (rotates with carrier around 0,0,0)
    bm = bmesh.new()
    for idx in range(3):
        orbit_ang = idx * (2.0 * math.pi / 3.0)
        px, py = rc * math.cos(orbit_ang), rc * math.sin(orbit_ang)
        xf = Matrix.Translation((px, py, 0.0))
        add_annulus_extrusion(bm, r_inner=0.0, r_outer=0.0095, z_min=-0.031, z_max=0.033, segments=24, matrix=xf)
        add_annulus_extrusion(bm, r_inner=0.0096, r_outer=0.0109, z_min=-0.016, z_max=0.016, segments=24, matrix=xf)
    finalize_bmesh_to_object(bm, "planet_pins", "PhosphorBronze", (0.0, 0.0, 0.0))

    # 9. Caged Two-Wall Planet Carrier + Output Splined Shaft
    bm = bmesh.new()
    # Rear carrier plate
    add_annulus_extrusion(bm, r_inner=0.026, r_outer=0.074, z_min=-0.030, z_max=-0.021, segments=48)
    # Front carrier plate
    add_annulus_extrusion(bm, r_inner=0.018, r_outer=0.074, z_min=0.021, z_max=0.032, segments=48)
    # 3 structural bridges between planets (at 60°, 180°, 300°)
    for idx in range(3):
        ang = math.radians(60.0 + idx * 120.0)
        bx, by = 0.056 * math.cos(ang), 0.056 * math.sin(ang)
        add_box(bm, (0.018, 0.024, 0.044), center=(bx, by, 0.001), rot_euler=(0.0, 0.0, ang))
    # Stepped output shaft + splines
    add_annulus_extrusion(bm, r_inner=0.0, r_outer=0.024, z_min=0.032, z_max=0.068, segments=36)
    add_involute_gear(
        bm, teeth=16, module_m=0.0022, face_width=0.052, bore_radius=0.0,
        z_center=0.094, web_recess=False,
    )
    finalize_bmesh_to_object(bm, "planet_carrier", "AnodizedBlue", (0.0, 0.0, 0.0))

    # 10. Output Main Ball Bearing 6210
    bm = bmesh.new()
    add_ball_bearing(bm, r_inner=0.024, r_outer=0.054, width=0.018, z_center=0.0, num_balls=14)
    finalize_bmesh_to_object(bm, "bearing_output", "ChromeShaftSteel", (0.0, 0.0, 0.048))

    # 11. Output Flanged Front Cover
    bm = bmesh.new()
    add_annulus_extrusion(bm, r_inner=0.096, r_outer=0.106, z_min=0.020, z_max=0.044, segments=56)
    add_annulus_extrusion(bm, r_inner=0.054, r_outer=0.106, z_min=0.044, z_max=0.062, segments=56)
    add_annulus_extrusion(bm, r_inner=0.027, r_outer=0.058, z_min=0.058, z_max=0.076, segments=44)
    finalize_bmesh_to_object(bm, "housing_front", "BrushedAluminum", (0.0, 0.0, 0.0))

    # 12. 8x Perimeter Socket Head Cap Bolts
    bm = bmesh.new()
    for i in range(8):
        ang = (i + 0.5) * (2.0 * math.pi / 8.0)
        bx, by = 0.100 * math.cos(ang), 0.100 * math.sin(ang)
        add_socket_cap_bolt(
            bm, head_radius=0.0055, head_height=0.006, shank_radius=0.0035,
            shank_length=0.118, matrix=Matrix.Translation((bx, by, 0.063)),
        )
    finalize_bmesh_to_object(bm, "fastener_bolts", "ChromeShaftSteel", (0.0, 0.0, 0.0))

    return export_current_glb("planetary-gearbox")


# ===========================================================================
# 2. YE3-132M 3-Phase Squirrel-Cage Induction Motor (`motor-3phase`)
# ===========================================================================

def build_three_phase_motor() -> dict:
    reset_scene()

    # 1. Cast-Iron Ribbed IEC Motor Housing + Mounting Feet + Lifting Lug
    bm = bmesh.new()
    add_annulus_extrusion(bm, r_inner=0.106, r_outer=0.116, z_min=-0.105, z_max=0.105, segments=64)
    for i in range(24):
        ang = 2.0 * math.pi * i / 24.0
        # Skip top 2 fins where terminal box sits and bottom 3 where feet sit
        deg = math.degrees(ang) % 360.0
        if 72.0 < deg < 108.0 or 248.0 < deg < 292.0:
            continue
        fx, fy = 0.123 * math.cos(ang), 0.123 * math.sin(ang)
        add_box(bm, (0.018, 0.0042, 0.198), center=(fx, fy, 0.0), rot_euler=(0.0, 0.0, ang))
    # Mounting feet
    add_box(bm, (0.042, 0.024, 0.176), center=(-0.082, -0.122, 0.0))
    add_box(bm, (0.042, 0.024, 0.176), center=(0.082, -0.122, 0.0))
    add_box(bm, (0.216, 0.012, 0.184), center=(0.0, -0.132, 0.0))
    finalize_bmesh_to_object(bm, "stator_frame", "GraphiteHousing", (0.0, 0.0, 0.0))

    # 2. 36-Slot Laminated Silicon Steel Stator Core
    bm = bmesh.new()
    n_slots = 36
    outer_xy = []
    inner_xy = []
    for s in range(n_slots):
        base_a = 2.0 * math.pi * s / n_slots
        step_a = 2.0 * math.pi / n_slots
        # 4 points per slot pitch: tooth left, tooth right, slot bottom left, slot bottom right
        sub = [
            (0.00, 0.068),
            (0.46, 0.068),
            (0.54, 0.091),
            (0.92, 0.091),
        ]
        for frac, rad in sub:
            a = base_a + frac * step_a
            ca, sa = math.cos(a), math.sin(a)
            inner_xy.append((rad * ca, rad * sa))
            outer_xy.append((0.1055 * ca, 0.1055 * sa))
    add_extruded_2d_ring_profile(bm, outer_xy=outer_xy, inner_xy=inner_xy, z_min=-0.082, z_max=0.082)
    finalize_bmesh_to_object(bm, "stator_core", "SiliconSteelCore", (0.0, 0.0, 0.0))

    # 3. Three-Phase Distributed Copper Windings (36 slot coils + end-turn crowns)
    bm = bmesh.new()
    for s in range(n_slots):
        a = 2.0 * math.pi * (s + 0.73) / n_slots
        wx, wy = 0.081 * math.cos(a), 0.081 * math.sin(a)
        add_box(bm, (0.013, 0.0065, 0.194), center=(wx, wy, 0.0), rot_euler=(0.0, 0.0, a))
    # Braided copper end-winding crowns (front +Z and rear -Z)
    for z_sign in (-1.0, 1.0):
        zc = z_sign * 0.098
        for k in range(18):
            a = 2.0 * math.pi * k / 18.0
            cx, cy = 0.082 * math.cos(a), 0.082 * math.sin(a)
            add_box(
                bm, (0.018, 0.026, 0.024),
                center=(cx, cy, zc),
                rot_euler=(0.25 * z_sign, 0.0, a + 0.35),
            )
    finalize_bmesh_to_object(bm, "stator_windings", "ElectrolyticCopper", (0.0, 0.0, 0.0))

    # 4. Stepped Alloy-Steel Rotor Shaft + Drive Key
    bm = bmesh.new()
    add_annulus_extrusion(bm, r_inner=0.0, r_outer=0.019, z_min=-0.188, z_max=-0.110, segments=32)
    add_annulus_extrusion(bm, r_inner=0.0, r_outer=0.024, z_min=-0.110, z_max=0.115, segments=36)
    add_annulus_extrusion(bm, r_inner=0.0, r_outer=0.019, z_min=0.115, z_max=0.228, segments=32)
    add_box(bm, (0.006, 0.006, 0.068), center=(0.0, 0.0195, 0.184))
    finalize_bmesh_to_object(bm, "rotor_shaft", "ChromeShaftSteel", (0.0, 0.0, 0.0))

    # 5. Skewed Squirrel-Cage Rotor Core + Die-Cast Aluminum Bars & End-Rings
    bm = bmesh.new()
    add_annulus_extrusion(bm, r_inner=0.0242, r_outer=0.0645, z_min=-0.080, z_max=0.080, segments=52)
    # Front & rear aluminum short-circuit end rings
    add_annulus_extrusion(bm, r_inner=0.036, r_outer=0.0652, z_min=0.080, z_max=0.092, segments=48)
    add_annulus_extrusion(bm, r_inner=0.036, r_outer=0.0652, z_min=-0.092, z_max=-0.080, segments=48)
    # 28 skewed rotor conductor bars + end-ring cooling fins
    for b in range(28):
        a = 2.0 * math.pi * b / 28.0
        bx, by = 0.0635 * math.cos(a), 0.0635 * math.sin(a)
        add_box(bm, (0.0045, 0.0042, 0.168), center=(bx, by, 0.0), rot_euler=(0.06, 0.0, a))
        if b % 2 == 0:
            fx, fy = 0.051 * math.cos(a), 0.051 * math.sin(a)
            add_box(bm, (0.016, 0.0035, 0.010), center=(fx, fy, 0.096), rot_euler=(0.0, 0.0, a))
            add_box(bm, (0.016, 0.0035, 0.010), center=(fx, fy, -0.096), rot_euler=(0.0, 0.0, a))
    finalize_bmesh_to_object(bm, "rotor_core_cage", "BrushedAluminum", (0.0, 0.0, 0.0))

    # 6 & 7. Drive & Non-Drive Ball Bearings
    bm = bmesh.new()
    add_ball_bearing(bm, r_inner=0.019, r_outer=0.045, width=0.016, z_center=0.0, num_balls=12)
    finalize_bmesh_to_object(bm, "bearing_drive", "ChromeShaftSteel", (0.0, 0.0, 0.122))

    bm = bmesh.new()
    add_ball_bearing(bm, r_inner=0.019, r_outer=0.045, width=0.016, z_center=0.0, num_balls=12)
    finalize_bmesh_to_object(bm, "bearing_nondrive", "ChromeShaftSteel", (0.0, 0.0, -0.122))

    # 8. Front Drive-End Bearing Shield
    bm = bmesh.new()
    add_annulus_extrusion(bm, r_inner=0.104, r_outer=0.116, z_min=0.105, z_max=0.124, segments=56)
    add_annulus_extrusion(bm, r_inner=0.045, r_outer=0.116, z_min=0.124, z_max=0.136, segments=56)
    add_annulus_extrusion(bm, r_inner=0.022, r_outer=0.052, z_min=0.114, z_max=0.146, segments=40)
    finalize_bmesh_to_object(bm, "endbell_front", "CastIronDark", (0.0, 0.0, 0.0))

    # 9. Rear Non-Drive Bearing Shield
    bm = bmesh.new()
    add_annulus_extrusion(bm, r_inner=0.104, r_outer=0.116, z_min=-0.124, z_max=-0.105, segments=56)
    add_annulus_extrusion(bm, r_inner=0.045, r_outer=0.116, z_min=-0.136, z_max=-0.124, segments=56)
    add_annulus_extrusion(bm, r_inner=0.022, r_outer=0.052, z_min=-0.144, z_max=-0.114, segments=40)
    finalize_bmesh_to_object(bm, "endbell_rear", "CastIronDark", (0.0, 0.0, 0.0))

    # 10. Centrifugal Cooling Fan Impeller (rotates with rotor around Z!)
    bm = bmesh.new()
    add_annulus_extrusion(bm, r_inner=0.019, r_outer=0.034, z_min=-0.012, z_max=0.012, segments=32)
    add_annulus_extrusion(bm, r_inner=0.028, r_outer=0.094, z_min=0.006, z_max=0.011, segments=48)
    for b in range(7):
        a = 2.0 * math.pi * b / 7.0
        bx, by = 0.061 * math.cos(a), 0.061 * math.sin(a)
        add_box(bm, (0.058, 0.0035, 0.022), center=(bx, by, -0.003), rot_euler=(0.0, 0.0, a))
    finalize_bmesh_to_object(bm, "cooling_fan", "AnodizedBlue", (0.0, 0.0, -0.164))

    # 11. Perforated Protective Fan Cowl
    bm = bmesh.new()
    add_annulus_extrusion(bm, r_inner=0.108, r_outer=0.114, z_min=-0.194, z_max=-0.130, segments=56)
    add_annulus_extrusion(bm, r_inner=0.068, r_outer=0.114, z_min=-0.198, z_max=-0.192, segments=56)
    add_annulus_extrusion(bm, r_inner=0.028, r_outer=0.048, z_min=-0.198, z_max=-0.192, segments=36)
    for g in range(8):
        a = 2.0 * math.pi * g / 8.0
        gx, gy = 0.058 * math.cos(a), 0.058 * math.sin(a)
        add_box(bm, (0.032, 0.005, 0.006), center=(gx, gy, -0.195), rot_euler=(0.0, 0.0, a))
    finalize_bmesh_to_object(bm, "fan_cowl", "GraphiteHousing", (0.0, 0.0, 0.0))

    # 12. Top Terminal Box + 6 Brass U/V/W Studs
    bm = bmesh.new()
    add_box(bm, (0.088, 0.044, 0.092), center=(0.0, 0.0, 0.0))
    add_box(bm, (0.096, 0.008, 0.100), center=(0.0, 0.025, 0.0))
    # Cable gland on +X side
    xf_gland = Matrix.Translation((0.054, -0.004, 0.0)) @ Matrix.Rotation(math.pi * 0.5, 4, "Y")
    add_annulus_extrusion(bm, r_inner=0.008, r_outer=0.015, z_min=-0.010, z_max=0.014, segments=20, matrix=xf_gland)
    for row in (-0.018, 0.018):
        for col in (-0.022, 0.0, 0.022):
            xf_stud = Matrix.Translation((col, 0.008, row)) @ Matrix.Rotation(-math.pi * 0.5, 4, "X")
            add_annulus_extrusion(bm, r_inner=0.0, r_outer=0.0038, z_min=0.0, z_max=0.014, segments=12, matrix=xf_stud)
    finalize_bmesh_to_object(bm, "terminal_box", "PhosphorBronze", (0.0, 0.136, 0.0))

    return export_current_glb("motor-3phase")


# ===========================================================================
# 3. DOHC-250 Single-Cylinder 4-Stroke Engine (`engine-4stroke`)
# ===========================================================================

def build_four_stroke_engine() -> dict:
    reset_scene()
    # Exact slider-crank geometry: R = 0.036 m, L = 0.126 m, Bore = 0.078 m (r=0.039)
    r_crank = 0.036
    l_rod = 0.126
    y_tdc_pin = r_crank + l_rod  # 0.162 m

    # 1. Finned Lower Crankcase Sump
    bm = bmesh.new()
    add_box(bm, (0.148, 0.064, 0.156), center=(0.0, -0.068, 0.0))
    add_box(bm, (0.172, 0.010, 0.174), center=(0.0, -0.038, 0.0))
    for f in range(5):
        zf = -0.056 + f * 0.028
        add_box(bm, (0.156, 0.006, 0.004), center=(0.0, -0.102, zf))
    finalize_bmesh_to_object(bm, "crankcase_lower", "CastIronDark", (0.0, 0.0, 0.0))

    # 2. Upper Crankcase Split Housing (open cutaway window on +Z side or clean split)
    bm = bmesh.new()
    # Rear wall & bearing saddle
    add_box(bm, (0.148, 0.088, 0.026), center=(0.0, 0.008, -0.065))
    add_box(bm, (0.148, 0.088, 0.026), center=(0.0, 0.008, 0.065))
    add_box(bm, (0.024, 0.088, 0.106), center=(-0.062, 0.008, 0.0))
    add_box(bm, (0.024, 0.088, 0.106), center=(0.062, 0.008, 0.0))
    add_annulus_extrusion(bm, r_inner=0.018, r_outer=0.034, z_min=-0.084, z_max=-0.052, segments=32)
    add_annulus_extrusion(bm, r_inner=0.018, r_outer=0.034, z_min=0.052, z_max=0.084, segments=32)
    finalize_bmesh_to_object(bm, "crankcase_upper", "GraphiteHousing", (0.0, 0.0, 0.0))

    # 3. Finned Aluminum Cylinder Block + Honed Liner (along +Y!)
    bm = bmesh.new()
    xf_up = Matrix.Rotation(-math.pi * 0.5, 4, "X")
    add_annulus_extrusion(bm, r_inner=0.0398, r_outer=0.048, z_min=0.052, z_max=0.198, segments=52, matrix=xf_up)
    for idx in range(11):
        yf = 0.064 + idx * 0.012
        r_fin = 0.068 + (0.008 if idx > 5 else 0.0)
        add_annulus_extrusion(
            bm, r_inner=0.0475, r_outer=r_fin, z_min=yf - 0.0018, z_max=yf + 0.0018,
            segments=48, matrix=xf_up,
        )
    finalize_bmesh_to_object(bm, "cylinder_block", "BrushedAluminum", (0.0, 0.0, 0.0))

    # 4. Counterweighted Forged Crankshaft (origin at 0,0,0; crankpin at 0, +0.036, 0)
    bm = bmesh.new()
    # Main shaft journals
    add_annulus_extrusion(bm, r_inner=0.0, r_outer=0.0175, z_min=-0.108, z_max=-0.024, segments=32)
    add_annulus_extrusion(bm, r_inner=0.0, r_outer=0.0175, z_min=0.024, z_max=0.112, segments=32)
    # Eccentric crankpin at (0, +r_crank, 0)
    add_annulus_extrusion(
        bm, r_inner=0.0, r_outer=0.015, z_min=-0.020, z_max=0.020, segments=28,
        matrix=Matrix.Translation((0.0, r_crank, 0.0)),
    )
    # Dual crank webs + opposite counterweights (-Y side)
    for zw in (-0.020, 0.020):
        add_box(bm, (0.038, 0.064, 0.010), center=(0.0, 0.016, zw))
        # Heavy sector counterweight on -Y side
        add_box(bm, (0.068, 0.036, 0.012), center=(0.0, -0.024, zw))
        add_annulus_extrusion(
            bm, r_inner=0.0, r_outer=0.034, z_min=zw - 0.006, z_max=zw + 0.006,
            segments=28, matrix=Matrix.Translation((0.0, -0.022, 0.0)),
        )
    finalize_bmesh_to_object(bm, "crankshaft", "ChromeShaftSteel", (0.0, 0.0, 0.0))

    # 5. Flywheel with 56-Tooth Starter Ring Gear (rotates with crankshaft at z = -0.102)
    bm = bmesh.new()
    add_involute_gear(
        bm, teeth=56, module_m=0.003, face_width=0.016, bore_radius=0.017,
        z_center=0.0, hub_radius=0.032, hub_width=0.024, web_recess=True,
    )
    finalize_bmesh_to_object(bm, "flywheel", "HardenedGearSteel", (0.0, 0.0, -0.102))

    # 6. H-Beam Forged Connecting Rod (Origin at Wrist Pin (0, 0.162, 0); Big End at local (0, -0.126, 0))
    bm = bmesh.new()
    # Small end eye around local (0, 0, 0)
    add_annulus_extrusion(bm, r_inner=0.0095, r_outer=0.0155, z_min=-0.011, z_max=0.011, segments=28)
    # Big end journal housing around local (0, -l_rod, 0)
    add_annulus_extrusion(
        bm, r_inner=0.0152, r_outer=0.0245, z_min=-0.012, z_max=0.012, segments=32,
        matrix=Matrix.Translation((0.0, -l_rod, 0.0)),
    )
    # H-beam web & side flanges
    add_box(bm, (0.014, l_rod - 0.026, 0.005), center=(0.0, -0.5 * l_rod, 0.0))
    add_box(bm, (0.004, l_rod - 0.026, 0.016), center=(-0.007, -0.5 * l_rod, 0.0))
    add_box(bm, (0.004, l_rod - 0.026, 0.016), center=(0.007, -0.5 * l_rod, 0.0))
    # Big-end cap bolts
    for sx in (-0.021, 0.021):
        add_box(bm, (0.006, 0.026, 0.012), center=(sx, -l_rod, 0.0))
    finalize_bmesh_to_object(bm, "connecting_rod", "ForgedTitanium", (0.0, y_tdc_pin, 0.0))

    # 7. Forged Aluminum Piston + 3 Rings + Wrist Pin (Origin at Wrist Pin (0, 0.162, 0))
    bm = bmesh.new()
    xf_p = Matrix.Rotation(-math.pi * 0.5, 4, "X")
    # Piston crown & ring land (local y = +0.006 to +0.028 -> top crown at y=0.190)
    add_annulus_extrusion(bm, r_inner=0.0, r_outer=0.0386, z_min=0.018, z_max=0.028, segments=48, matrix=xf_p)
    add_annulus_extrusion(bm, r_inner=0.031, r_outer=0.0385, z_min=-0.018, z_max=0.018, segments=48, matrix=xf_p)
    # 3 Piston rings (2 compression + 1 oil ring)
    for ry in (0.0235, 0.0195, 0.0150):
        add_annulus_extrusion(bm, r_inner=0.0372, r_outer=0.0395, z_min=ry - 0.001, z_max=ry + 0.001, segments=48, matrix=xf_p)
    # Tubular steel wrist pin along Z
    add_annulus_extrusion(bm, r_inner=0.005, r_outer=0.0094, z_min=-0.031, z_max=0.031, segments=24)
    finalize_bmesh_to_object(bm, "piston_assembly", "MachinedSteel", (0.0, y_tdc_pin, 0.0))

    # 8. DOHC 4-Valve Cylinder Head with Intake (-X) & Exhaust (+X) Ports
    bm = bmesh.new()
    add_box(bm, (0.146, 0.056, 0.142), center=(0.0, 0.228, 0.0))
    # Intake runner (-X) & Exhaust runner (+X)
    xf_port = Matrix.Rotation(math.pi * 0.5, 4, "Y")
    add_annulus_extrusion(
        bm, r_inner=0.016, r_outer=0.023, z_min=-0.098, z_max=-0.068, segments=28,
        matrix=Matrix.Translation((0.0, 0.224, 0.0)) @ xf_port,
    )
    add_annulus_extrusion(
        bm, r_inner=0.016, r_outer=0.023, z_min=0.068, z_max=0.098, segments=28,
        matrix=Matrix.Translation((0.0, 0.224, 0.0)) @ xf_port,
    )
    finalize_bmesh_to_object(bm, "cylinder_head", "GraphiteHousing", (0.0, 0.0, 0.0))

    # 9 & 10. Dual Intake Valves (-X, +15° tilt) & Dual Exhaust Valves (+X, -15° tilt)
    tilt_deg = 15.0
    tilt_rad = math.radians(tilt_deg)
    for v_name, x_sign, mat_name in (
        ("valve_intake", -1.0, "AnodizedBlue"),
        ("valve_exhaust", 1.0, "InconelSuperalloy"),
    ):
        bm = bmesh.new()
        rot_z = -x_sign * tilt_rad
        xf_v = Matrix.Rotation(rot_z, 4, "Z") @ Matrix.Rotation(-math.pi * 0.5, 4, "X")
        for z_off in (-0.016, 0.016):
            xf_each = Matrix.Translation((0.0, 0.0, z_off)) @ xf_v
            # Poppet disc head + stem
            add_annulus_extrusion(bm, r_inner=0.0, r_outer=0.0135, z_min=-0.002, z_max=0.0015, segments=28, matrix=xf_each)
            add_annulus_extrusion(bm, r_inner=0.0, r_outer=0.0032, z_min=0.0015, z_max=0.056, segments=16, matrix=xf_each)
            add_annulus_extrusion(bm, r_inner=0.0, r_outer=0.0085, z_min=0.051, z_max=0.055, segments=20, matrix=xf_each)
        finalize_bmesh_to_object(bm, v_name, mat_name, (x_sign * 0.019, 0.200, 0.0))

    # 11. Four True 3D Helical Valve Springs
    bm = bmesh.new()
    for x_sign in (-1.0, 1.0):
        piv = (x_sign * 0.019, 0.200, 0.0)
        for z_off in (-0.016, 0.016):
            add_helical_spring(
                bm,
                coil_radius=0.0082,
                wire_radius=0.0013,
                y_bottom=0.214,
                y_top=0.248,
                turns=5.5,
                center_xz=(x_sign * 0.019, z_off),
                tilt_rad_z=-x_sign * tilt_rad,
                pivot=piv,
                steps_per_turn=16,
                wire_segs=7,
            )
    finalize_bmesh_to_object(bm, "valve_springs", "PhosphorBronze", (0.0, 0.0, 0.0))

    # 12 & 13. Intake & Exhaust Camshafts with Egg-Shaped Lobes + 24T Sprockets
    for c_name, cx, nose_ang in (
        ("camshaft_intake", -0.034, math.radians(-115.0)),
        ("camshaft_exhaust", 0.034, math.radians(115.0)),
    ):
        bm = bmesh.new()
        add_annulus_extrusion(bm, r_inner=0.0, r_outer=0.0085, z_min=-0.078, z_max=0.088, segments=24)
        # 2 egg-shaped cam lobes aligned with valves at z = -0.016, +0.016
        lobe_outer = []
        lobe_inner = []
        for k in range(36):
            a = 2.0 * math.pi * k / 36.0
            diff = math.atan2(math.sin(a - nose_ang), math.cos(a - nose_ang))
            lift = 0.0085 * max(0.0, math.cos(diff * 1.35)) ** 2 if abs(diff) < 1.16 else 0.0
            r = 0.0135 + lift
            lobe_outer.append((r * math.cos(a), r * math.sin(a)))
            lobe_inner.append((0.005 * math.cos(a), 0.005 * math.sin(a)))
        for z_lobe in (-0.016, 0.016):
            add_extruded_2d_ring_profile(bm, lobe_outer, lobe_inner, z_lobe - 0.005, z_lobe + 0.005)
        # Front timing sprocket (Z=24)
        add_involute_gear(
            bm, teeth=24, module_m=0.0020, face_width=0.008, bore_radius=0.008,
            z_center=0.082, web_recess=True,
        )
        finalize_bmesh_to_object(bm, c_name, "ChromeShaftSteel", (cx, 0.264, 0.0))

    # 14. Center Spark Plug + Top Cam Cover
    bm = bmesh.new()
    xf_sp = Matrix.Rotation(-math.pi * 0.5, 4, "X")
    add_annulus_extrusion(bm, r_inner=0.0, r_outer=0.007, z_min=0.204, z_max=0.240, segments=18, matrix=xf_sp)
    add_annulus_extrusion(bm, r_inner=0.0, r_outer=0.0055, z_min=0.240, z_max=0.296, segments=18, matrix=xf_sp)
    # Cam cover bridge arches
    add_box(bm, (0.128, 0.014, 0.132), center=(0.0, 0.288, 0.0))
    finalize_bmesh_to_object(bm, "spark_plug_cover", "CeramicWhite", (0.0, 0.0, 0.0))

    return export_current_glb("engine-4stroke")


# ===========================================================================
# 4. TF-900 High-Bypass Twin-Spool Turbofan Engine (`aero-turbofan`)
# ===========================================================================

def _add_bladed_stage(
    bm: bmesh.types.BMesh,
    n_blades: int,
    r_hub: float,
    r_tip: float,
    z_center: float,
    chord_z: float,
    thick: float,
    stagger_rad: float,
) -> None:
    add_annulus_extrusion(
        bm, r_inner=max(0.014, r_hub * 0.52), r_outer=r_hub,
        z_min=z_center - 0.55 * chord_z, z_max=z_center + 0.55 * chord_z, segments=40,
    )
    span = r_tip - r_hub
    r_mid = 0.5 * (r_hub + r_tip)
    for b in range(n_blades):
        a = 2.0 * math.pi * b / n_blades
        bx, by = r_mid * math.cos(a), r_mid * math.sin(a)
        xf = (
            Matrix.Translation((bx, by, z_center))
            @ Matrix.Rotation(a, 4, "Z")
            @ Matrix.Rotation(stagger_rad, 4, "X")
            @ Matrix.Diagonal((span, thick, chord_z, 1.0))
        )
        bmesh.ops.create_cube(bm, size=1.0, matrix=xf)


def build_aero_turbofan() -> dict:
    reset_scene()
    # +Z = Intake Front, -Z = Exhaust Rear

    # 1 & 2. Split Left (-X) & Right (+X) High-Bypass Nacelle Half-Shells
    nacelle_rz = [
        (0.156, 0.285),
        (0.168, 0.292),
        (0.182, 0.260),
        (0.186, 0.140),
        (0.180, -0.020),
        (0.164, -0.150),
        (0.148, -0.150),
        (0.164, -0.020),
        (0.168, 0.140),
        (0.164, 0.255),
    ]
    for side_name, a_start, a_end, mat_name in (
        ("nacelle_left", math.pi * 0.5, math.pi * 1.5, "BrushedAluminum"),
        ("nacelle_right", -math.pi * 0.5, math.pi * 0.5, "IndustrialRobotSilver"),
    ):
        bm = bmesh.new()
        segs = 30
        rings = []
        for s in range(segs + 1):
            ang = a_start + (a_end - a_start) * (s / segs)
            ca, sa = math.cos(ang), math.sin(ang)
            rings.append([bm.verts.new((r * ca, r * sa, z)) for (r, z) in nacelle_rz])
        n_p = len(nacelle_rz)
        for s in range(segs):
            for k in range(n_p):
                m_idx = (k + 1) % n_p
                bm.faces.new((rings[s][k], rings[s + 1][k], rings[s + 1][m_idx], rings[s][m_idx]))
        bm.faces.new(list(reversed(rings[0])))
        bm.faces.new(rings[-1])
        finalize_bmesh_to_object(bm, side_name, mat_name, (0.0, 0.0, 0.0))

    # 3. Wide-Chord Titanium Fan Rotor (18 twisted swept blades + conical spinner, N1 spool)
    bm = bmesh.new()
    # Conical intake spinner
    spinner_rz = [(0.001, 0.305), (0.048, 0.242), (0.048, 0.205), (0.015, 0.205)]
    add_lathe_profile(bm, spinner_rz, segments=40)
    _add_bladed_stage(
        bm, n_blades=18, r_hub=0.048, r_tip=0.160, z_center=0.222,
        chord_z=0.036, thick=0.0045, stagger_rad=0.58,
    )
    finalize_bmesh_to_object(bm, "fan_rotor", "ForgedTitanium", (0.0, 0.0, 0.0))

    # 4. Bypass Outlet Guide Vanes (24 stators) + Core Splitter Casing
    bm = bmesh.new()
    add_annulus_extrusion(bm, r_inner=0.088, r_outer=0.095, z_min=-0.210, z_max=0.185, segments=52)
    for v in range(24):
        a = 2.0 * math.pi * v / 24.0
        vx, vy = 0.130 * math.cos(a), 0.130 * math.sin(a)
        add_box(bm, (0.068, 0.0032, 0.028), center=(vx, vy, 0.168), rot_euler=(-0.18, 0.0, a))
    finalize_bmesh_to_object(bm, "fan_ogv_case", "GraphiteHousing", (0.0, 0.0, 0.0))

    # 5. 3-Stage Low-Pressure Compressor Booster (N1 spool)
    bm = bmesh.new()
    for stg, zc in enumerate((0.152, 0.126, 0.100)):
        _add_bladed_stage(
            bm, n_blades=24 + stg * 2, r_hub=0.042 + stg * 0.003, r_tip=0.085,
            z_center=zc, chord_z=0.016, thick=0.0028, stagger_rad=0.46,
        )
    finalize_bmesh_to_object(bm, "lpc_booster", "MachinedSteel", (0.0, 0.0, 0.0))

    # 6. 5-Stage High-Pressure Compressor Rotor (N2 spool)
    bm = bmesh.new()
    for stg in range(5):
        zc = 0.064 - stg * 0.020
        _add_bladed_stage(
            bm, n_blades=28 + stg * 2, r_hub=0.052 + stg * 0.002, r_tip=0.084,
            z_center=zc, chord_z=0.013, thick=0.0024, stagger_rad=-0.48,
        )
    finalize_bmesh_to_object(bm, "hpc_rotor_stator", "AnodizedAmber", (0.0, 0.0, 0.0))

    # 7. Annular Combustion Chamber Liner + 16 Fuel Swirl Nozzles
    bm = bmesh.new()
    add_annulus_extrusion(bm, r_inner=0.054, r_outer=0.057, z_min=-0.098, z_max=-0.032, segments=48)
    add_annulus_extrusion(bm, r_inner=0.080, r_outer=0.083, z_min=-0.098, z_max=-0.032, segments=48)
    for n in range(16):
        a = 2.0 * math.pi * n / 16.0
        nx, ny = 0.0685 * math.cos(a), 0.0685 * math.sin(a)
        add_annulus_extrusion(
            bm, r_inner=0.003, r_outer=0.0075, z_min=-0.045, z_max=-0.026,
            segments=14, matrix=Matrix.Translation((nx, ny, 0.0)),
        )
    finalize_bmesh_to_object(bm, "combustor_annular", "ElectrolyticCopper", (0.0, 0.0, 0.0))

    # 8. 1-Stage High-Pressure Turbine Rotor (N2 spool)
    bm = bmesh.new()
    _add_bladed_stage(
        bm, n_blades=30, r_hub=0.050, r_tip=0.085, z_center=-0.118,
        chord_z=0.018, thick=0.0030, stagger_rad=0.52,
    )
    finalize_bmesh_to_object(bm, "hpt_stage", "InconelSuperalloy", (0.0, 0.0, 0.0))

    # 9. 3-Stage Low-Pressure Turbine Rotor (N1 spool)
    bm = bmesh.new()
    for stg, (zc, r_tip) in enumerate(((-0.154, 0.087), (-0.180, 0.094), (-0.206, 0.102))):
        _add_bladed_stage(
            bm, n_blades=28 + stg * 2, r_hub=0.042, r_tip=r_tip,
            z_center=zc, chord_z=0.017, thick=0.0028, stagger_rad=-0.46,
        )
    finalize_bmesh_to_object(bm, "lpt_stages", "PhosphorBronze", (0.0, 0.0, 0.0))

    # 10. Inner Concentric N1 Low-Pressure Shaft (Fan + LPC <-> LPT)
    bm = bmesh.new()
    add_annulus_extrusion(bm, r_inner=0.008, r_outer=0.0155, z_min=-0.218, z_max=0.232, segments=32)
    finalize_bmesh_to_object(bm, "spool_shaft_n1", "AnodizedBlue", (0.0, 0.0, 0.0))

    # 11. Outer Concentric Hollow N2 High-Pressure Shaft (HPC <-> HPT)
    bm = bmesh.new()
    add_annulus_extrusion(bm, r_inner=0.019, r_outer=0.0265, z_min=-0.126, z_max=0.072, segments=36)
    finalize_bmesh_to_object(bm, "spool_shaft_n2", "AnodizedAmber", (0.0, 0.0, 0.0))

    # 12. Lobed Core Exhaust Nozzle + Acoustic Tailcone
    bm = bmesh.new()
    cone_rz = [(0.001, -0.320), (0.042, -0.214), (0.018, -0.214)]
    add_lathe_profile(bm, cone_rz, segments=36)
    # 12-lobed mixer nozzle
    m_out, m_in = [], []
    for k in range(72):
        a = 2.0 * math.pi * k / 72.0
        lobe = 0.010 * math.cos(12.0 * a)
        r_o = 0.096 + lobe
        r_i = 0.091 + lobe
        m_out.append((r_o * math.cos(a), r_o * math.sin(a)))
        m_in.append((r_i * math.cos(a), r_i * math.sin(a)))
    add_extruded_2d_ring_profile(bm, m_out, m_in, z_min=-0.278, z_max=-0.212)
    finalize_bmesh_to_object(bm, "exhaust_nozzle", "CastIronDark", (0.0, 0.0, 0.0))

    return export_current_glb("aero-turbofan")


# ===========================================================================
# 5. IRB-2400 6-Axis Industrial Robot (`robot-6axis` — Apache-2.0 CAD + Internal Drives)
# ===========================================================================

def _add_servo_motor_pack(
    bm: bmesh.types.BMesh,
    radius: float,
    length: float,
    matrix: Matrix,
) -> None:
    add_annulus_extrusion(bm, r_inner=0.0, r_outer=radius, z_min=0.0, z_max=length, segments=24, matrix=matrix)
    add_annulus_extrusion(
        bm, r_inner=0.0, r_outer=radius * 0.92, z_min=length, z_max=length + 0.032,
        segments=24, matrix=matrix,
    )
    for f in range(8):
        a = 2.0 * math.pi * f / 8.0
        fx, fy = radius * 1.04 * math.cos(a), radius * 1.04 * math.sin(a)
        xf_f = matrix @ Matrix.Translation((fx, fy, 0.5 * length)) @ Matrix.Rotation(a, 4, "Z")
        bmesh.ops.create_cube(bm, size=1.0, matrix=xf_f @ Matrix.Diagonal((0.008, 0.004, length * 0.85, 1.0)))


def build_six_axis_robot() -> dict:
    reset_scene()
    # Exact ABB IRB 2400 URDF joint origins in ROS (x,y,z) -> Three.js Y-up (x, z, -y):
    # base_link: (0, 0, 0)
    # joint_1: (0, 0, 0)           axis ROS (0,0,1) -> Three.js +Y
    # joint_2: (0.1, 0.615, 0)     axis ROS (0,1,0) -> Three.js -Z (pitch in XY plane)
    # joint_3: (0.0, 0.705, 0)     relative to J2 -> world (0.1, 1.320, 0)
    # joint_4: (0.258, 0.135, 0)   relative to J3 -> world (0.358, 1.455, 0), axis +X
    # joint_5: (0.497, 0.0, 0)     relative to J4 -> world (0.855, 1.455, 0), axis -Z
    # joint_6: (0.085, 0.0, 0)     relative to J5 -> world (0.940, 1.455, 0), axis +X

    # 1. Base Casting (`base_link.dae`)
    bm = bmesh.new()
    load_ros_collada_dae_into_bmesh(bm, RAW_ABB_DIR / "base_link.dae")
    add_annulus_extrusion(
        bm, r_inner=0.14, r_outer=0.29, z_min=-0.022, z_max=0.002, segments=48,
        matrix=Matrix.Rotation(-math.pi * 0.5, 4, "X"),
    )
    obj_base = finalize_bmesh_to_object(bm, "base_casting", "CastIronDark", (0.0, 0.0, 0.0))

    # 2. J1 Turret (`link_1.dae`)
    bm = bmesh.new()
    load_ros_collada_dae_into_bmesh(bm, RAW_ABB_DIR / "link_1.dae")
    obj_j1 = finalize_bmesh_to_object(bm, "j1_turret", "IndustrialRobotSilver", (0.0, 0.0, 0.0))
    obj_j1.parent = obj_base

    # 3. Internal J1 AC Servo Motor + Cycloidal RV Reducer + Crossed Roller Bearing
    bm = bmesh.new()
    xf_y = Matrix.Rotation(-math.pi * 0.5, 4, "X")
    add_ball_bearing(bm, r_inner=0.095, r_outer=0.165, width=0.028, z_center=0.24, num_balls=18)
    # Reorient bearing horizontal in XZ plane
    bmesh.ops.rotate(bm, verts=bm.verts[:], cent=(0.0, 0.0, 0.0), matrix=Matrix.Rotation(-math.pi * 0.5, 3, "X"))
    add_involute_gear(bm, teeth=32, module_m=0.004, face_width=0.035, bore_radius=0.025, z_center=0.31)
    bmesh.ops.rotate(bm, verts=bm.verts[-400:], cent=(0.0, 0.0, 0.0), matrix=Matrix.Rotation(-math.pi * 0.5, 3, "X"))
    _add_servo_motor_pack(bm, radius=0.052, length=0.18, matrix=Matrix.Translation((-0.12, 0.34, 0.0)) @ xf_y)
    obj_j1_drv = finalize_bmesh_to_object(bm, "j1_rv_drive", "AnodizedAmber", (0.0, 0.0, 0.0))
    obj_j1_drv.parent = obj_j1

    # 4. J2 Lower Arm (`link_2.dae`)
    bm = bmesh.new()
    load_ros_collada_dae_into_bmesh(bm, RAW_ABB_DIR / "link_2.dae")
    obj_j2 = finalize_bmesh_to_object(bm, "j2_lower_arm", "IndustrialRobotSilver", (0.100, 0.615, 0.0))
    obj_j2.parent = obj_j1

    # 5. J2 Shoulder Servo + Heavy RV Reducer (along Z axis at J2 pivot)
    bm = bmesh.new()
    add_ball_bearing(bm, r_inner=0.055, r_outer=0.105, width=0.026, z_center=-0.12, num_balls=16)
    add_involute_gear(bm, teeth=28, module_m=0.0035, face_width=0.032, bore_radius=0.018, z_center=-0.155)
    _add_servo_motor_pack(bm, radius=0.050, length=0.165, matrix=Matrix.Translation((0.0, 0.0, 0.145)))
    obj_j2_drv = finalize_bmesh_to_object(bm, "j2_rv_drive", "AnodizedBlue", (0.0, 0.0, 0.0))
    obj_j2_drv.parent = obj_j2

    # 6. J3 Upper Arm (`link_3.dae`)
    bm = bmesh.new()
    load_ros_collada_dae_into_bmesh(bm, RAW_ABB_DIR / "link_3.dae")
    obj_j3 = finalize_bmesh_to_object(bm, "j3_upper_arm", "BrushedAluminum", (0.0, 0.705, 0.0))
    obj_j3.parent = obj_j2

    # 7. J3/J4 Rear Servo Motor Pack + Bevel Transmission
    bm = bmesh.new()
    xf_x = Matrix.Rotation(-math.pi * 0.5, 4, "Y")
    _add_servo_motor_pack(bm, radius=0.044, length=0.150, matrix=Matrix.Translation((-0.08, 0.135, 0.055)) @ xf_x)
    _add_servo_motor_pack(bm, radius=0.044, length=0.150, matrix=Matrix.Translation((-0.08, 0.135, -0.055)) @ xf_x)
    add_involute_gear(bm, teeth=24, module_m=0.003, face_width=0.024, bore_radius=0.014, z_center=0.0)
    obj_j3_srv = finalize_bmesh_to_object(bm, "j3_servo_pack", "ElectrolyticCopper", (0.0, 0.0, 0.0))
    obj_j3_srv.parent = obj_j3

    # 8. J4 Forearm Tube (`link_4.dae`)
    bm = bmesh.new()
    load_ros_collada_dae_into_bmesh(bm, RAW_ABB_DIR / "link_4.dae")
    obj_j4 = finalize_bmesh_to_object(bm, "j4_forearm", "IndustrialRobotSilver", (0.258, 0.135, 0.0))
    obj_j4.parent = obj_j3

    # 9. J5 Wrist Pitch (`link_5.dae` + Internal Harmonic Flexspline)
    bm = bmesh.new()
    load_ros_collada_dae_into_bmesh(bm, RAW_ABB_DIR / "link_5.dae")
    add_ball_bearing(bm, r_inner=0.022, r_outer=0.044, width=0.014, z_center=0.0, num_balls=12)
    obj_j5 = finalize_bmesh_to_object(bm, "j5_wrist", "MachinedSteel", (0.497, 0.0, 0.0))
    obj_j5.parent = obj_j4

    # 10. J6 Tool Flange (`link_6.dae` + Harmonic Drive Output)
    bm = bmesh.new()
    load_ros_collada_dae_into_bmesh(bm, RAW_ABB_DIR / "link_6.dae")
    xf_flange = Matrix.Rotation(math.pi * 0.5, 4, "Y")
    add_annulus_extrusion(bm, r_inner=0.012, r_outer=0.046, z_min=0.0, z_max=0.016, segments=32, matrix=xf_flange)
    obj_j6 = finalize_bmesh_to_object(bm, "j6_flange", "DarkAnodizedBlack", (0.085, 0.0, 0.0))
    obj_j6.parent = obj_j5

    # 11. Pneumatic Parallel Gripper Body (mounted at tool flange +X)
    bm = bmesh.new()
    add_box(bm, (0.054, 0.056, 0.108), center=(0.042, 0.0, 0.0))
    add_box(bm, (0.016, 0.022, 0.124), center=(0.074, 0.0, 0.0))
    obj_grip = finalize_bmesh_to_object(bm, "end_gripper_body", "GraphiteHousing", (0.0, 0.0, 0.0))
    obj_grip.parent = obj_j6

    # 12. Dual Serrated Parallel Gripper Jaws
    bm = bmesh.new()
    for sz in (-0.036, 0.036):
        add_box(bm, (0.076, 0.020, 0.012), center=(0.118, 0.0, sz))
        add_box(bm, (0.024, 0.020, 0.006), center=(0.142, 0.0, sz * 0.72))
    obj_jaws = finalize_bmesh_to_object(bm, "end_gripper_jaws", "AnodizedAmber", (0.0, 0.0, 0.0))
    obj_jaws.parent = obj_grip

    return export_current_glb("robot-6axis")


# ===========================================================================
# 6. Calibre-M1 Swiss Lever Watch Escapement (`watch-escapement`)
# ===========================================================================

def build_watch_escapement() -> dict:
    reset_scene()
    # 10:1 Museum Horological Demonstration Scale (mainplate R = 0.125 m)

    # 1. Rhodium-Plated Brass Mainplate with Milled Recesses & Ruby Jewel Settings
    bm = bmesh.new()
    add_annulus_extrusion(bm, r_inner=0.008, r_outer=0.126, z_min=-0.022, z_max=-0.010, segments=72)
    add_annulus_extrusion(bm, r_inner=0.098, r_outer=0.126, z_min=-0.010, z_max=-0.004, segments=72)
    # 3 Ruby jewel bushings pressed into mainplate
    for jx, jy in ((-0.068, -0.034), (0.0, -0.028), (0.0, 0.012), (0.0, 0.058)):
        add_annulus_extrusion(
            bm, r_inner=0.0025, r_outer=0.0075, z_min=-0.011, z_max=-0.003,
            segments=20, matrix=Matrix.Translation((jx, jy, 0.0)),
        )
    finalize_bmesh_to_object(bm, "mainplate", "RhodiumPlate", (0.0, 0.0, 0.0))

    # 2. 48-Tooth Mainspring Barrel Wheel at (-0.068, -0.034, 0)
    bm = bmesh.new()
    add_involute_gear(
        bm, teeth=48, module_m=0.0021, face_width=0.008, bore_radius=0.006,
        z_center=0.0, hub_radius=0.028, hub_width=0.018, web_recess=True,
    )
    finalize_bmesh_to_object(bm, "barrel_wheel", "HorologyGoldBrass", (-0.068, -0.034, 0.0))

    # 3. 15-Tooth Club-Tooth Steel Escape Wheel + 8-Leaf Pinion at (0, -0.028, 0)
    bm = bmesh.new()
    esc_out, esc_in = [], []
    n_esc = 15
    for i in range(n_esc):
        a0 = 2.0 * math.pi * i / n_esc
        step = 2.0 * math.pi / n_esc
        # Acute forward-leaning horological club tooth profile
        tooth_pts = [
            (0.00, 0.025),
            (0.28, 0.025),
            (0.56, 0.038),
            (0.66, 0.0375),
            (0.46, 0.027),
            (0.85, 0.025),
        ]
        for frac, rad in tooth_pts:
            ang = a0 + frac * step
            esc_out.append((rad * math.cos(ang), rad * math.sin(ang)))
            esc_in.append((0.018 * math.cos(ang), 0.018 * math.sin(ang)))
    add_extruded_2d_ring_profile(bm, esc_out, esc_in, z_min=0.002, z_max=0.007)
    # 5 slender spokes + central pinion (Z=10) + arbor
    for s in range(5):
        a = 2.0 * math.pi * s / 5.0
        add_box(bm, (0.016, 0.0028, 0.004), center=(0.011 * math.cos(a), 0.011 * math.sin(a), 0.0045), rot_euler=(0.0, 0.0, a))
    add_involute_gear(bm, teeth=10, module_m=0.0021, face_width=0.010, bore_radius=0.0025, z_center=-0.002, web_recess=False)
    add_annulus_extrusion(bm, r_inner=0.0, r_outer=0.0026, z_min=-0.012, z_max=0.018, segments=18)
    finalize_bmesh_to_object(bm, "escape_wheel", "MachinedSteel", (0.0, -0.028, 0.0))

    # 4. Ruby Pallet Fork pivoting at (0, +0.012, 0)
    bm = bmesh.new()
    # Pivot boss & arbor
    add_annulus_extrusion(bm, r_inner=0.0, r_outer=0.0025, z_min=-0.010, z_max=0.016, segments=18)
    add_annulus_extrusion(bm, r_inner=0.0025, r_outer=0.0065, z_min=0.002, z_max=0.007, segments=22)
    # Anchor arms reaching down toward escape wheel + ruby pallet stones
    add_box(bm, (0.044, 0.005, 0.0045), center=(0.0, -0.009, 0.0045))
    add_box(bm, (0.0045, 0.016, 0.0055), center=(-0.020, -0.018, 0.0045), rot_euler=(0.0, 0.0, 0.32))
    add_box(bm, (0.0045, 0.016, 0.0055), center=(0.020, -0.018, 0.0045), rot_euler=(0.0, 0.0, -0.32))
    # Lever stem reaching up toward balance roller at (0, +0.046) local + fork horns
    add_box(bm, (0.0042, 0.032, 0.0045), center=(0.0, 0.016, 0.0045))
    add_box(bm, (0.0032, 0.010, 0.0045), center=(-0.005, 0.034, 0.0045))
    add_box(bm, (0.0032, 0.010, 0.0045), center=(0.005, 0.034, 0.0045))
    finalize_bmesh_to_object(bm, "pallet_fork", "SyntheticRuby", (0.0, 0.012, 0.0))

    # 5. Glucydur Balance Wheel + 8 Timing Screws + Impulse Jewel at (0, +0.058, 0)
    bm = bmesh.new()
    add_annulus_extrusion(bm, r_inner=0.043, r_outer=0.050, z_min=0.014, z_max=0.021, segments=64)
    add_annulus_extrusion(bm, r_inner=0.0, r_outer=0.0028, z_min=-0.010, z_max=0.038, segments=20)
    add_annulus_extrusion(bm, r_inner=0.0028, r_outer=0.0095, z_min=0.003, z_max=0.009, segments=24)
    # Impulse pin engaging pallet fork horns
    add_annulus_extrusion(
        bm, r_inner=0.0, r_outer=0.0018, z_min=0.001, z_max=0.008, segments=12,
        matrix=Matrix.Translation((0.0, -0.0075, 0.0)),
    )
    for sp in range(4):
        a = sp * math.pi * 0.5
        add_box(bm, (0.038, 0.004, 0.0035), center=(0.024 * math.cos(a), 0.024 * math.sin(a), 0.0175), rot_euler=(0.0, 0.0, a))
    for sc in range(8):
        a = (sc + 0.5) * (2.0 * math.pi / 8.0)
        sx, sy = 0.053 * math.cos(a), 0.053 * math.sin(a)
        add_box(bm, (0.006, 0.0042, 0.0042), center=(sx, sy, 0.0175), rot_euler=(0.0, 0.0, a))
    finalize_bmesh_to_object(bm, "balance_wheel", "HorologyGoldBrass", (0.0, 0.058, 0.0))

    # 6. Blued Nivarox Archimedean Spiral Hairspring at (0, +0.058, 0)
    bm = bmesh.new()
    add_spiral_hairspring(
        bm, r_start=0.006, r_end=0.030, ribbon_thick=0.0011,
        ribbon_height=0.0035, z_center=0.027, turns=5.2,
    )
    finalize_bmesh_to_object(bm, "hairspring", "BluedSteel", (0.0, 0.058, 0.0))

    # 7. Cantilevered Engraved Balance Cock Bridge
    bm = bmesh.new()
    add_box(bm, (0.034, 0.032, 0.048), center=(0.068, 0.064, 0.014))
    add_box(bm, (0.072, 0.018, 0.007), center=(0.034, 0.060, 0.038))
    add_annulus_extrusion(
        bm, r_inner=0.003, r_outer=0.013, z_min=0.034, z_max=0.043,
        segments=28, matrix=Matrix.Translation((0.0, 0.058, 0.0)),
    )
    finalize_bmesh_to_object(bm, "balance_cock", "BrushedAluminum", (0.0, 0.0, 0.0))

    # 8. Pallet & Escape Wheel Bridge
    bm = bmesh.new()
    add_box(bm, (0.028, 0.026, 0.026), center=(0.062, -0.010, 0.003))
    add_box(bm, (0.068, 0.056, 0.0055), center=(0.028, -0.008, 0.018))
    finalize_bmesh_to_object(bm, "pallet_bridge", "RhodiumPlate", (0.0, 0.0, 0.0))

    # 9. Blued Slotted Bridge Screws
    bm = bmesh.new()
    for sx, sy, sz in ((0.068, 0.072, 0.039), (0.068, 0.054, 0.039), (0.062, -0.010, 0.021)):
        add_socket_cap_bolt(
            bm, head_radius=0.0055, head_height=0.004, shank_radius=0.003,
            shank_length=0.024, matrix=Matrix.Translation((sx, sy, sz)),
        )
    finalize_bmesh_to_object(bm, "bridge_screws", "BluedSteel", (0.0, 0.0, 0.0))

    return export_current_glb("watch-escapement")


def main() -> int:
    print("[Stages 2-8] Building 6 precision mechanical GLB assemblies in Blender 5.2...")
    exhibits = [
        build_planetary_gearbox(),
        build_three_phase_motor(),
        build_four_stroke_engine(),
        build_aero_turbofan(),
        build_six_axis_robot(),
        build_watch_escapement(),
    ]
    manifest = {
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "blender_version": bpy.app.version_string,
        "coordinate_system": "Right-handed metric Y-up (1.0 = 1m)",
        "exhibits": {item["exhibit_id"]: item for item in exhibits},
    }
    manifest_path = OUT_MODELS_DIR / "manifest.json"
    manifest_path.write_text(json.dumps(manifest, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"[Stages 2-8] Complete! Wrote {manifest_path}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
