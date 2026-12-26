"""
Wave 2 Precision Mechanical CAD Builders for Blender 5.2
========================================================
Builds 5 additional complete, multi-part, kinematically exact GLB assemblies
covering all 5 exhibition halls:
  7. `engine-v8`         — 90° Cross-Plane V8 Internal Combustion Engine
  8. `motor-pmsm`        — Interior Permanent Magnet Synchronous Motor (Hairpin + V-Magnets)
  9. `auto-differential` — Automotive Bevel-Gear Axle Differential
 10. `robot-scara`       — 4-Axis SCARA Selective-Compliance Robot (Ball-Screw/Spline Quill)
 11. `camera-zoom-lens`  — Multi-Track Helical Cam Cinema Zoom Lens (Live 9-Blade Iris)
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
    add_involute_gear,
    add_lathe_profile,
    add_socket_cap_bolt,
    finalize_bmesh_to_object,
    reset_scene,
)

# Reuse export & stats helpers from 02_build_exhibits_blender
from importlib import import_module  # noqa: E402

mod_stage2 = import_module("02_build_exhibits_blender")
export_current_glb = mod_stage2.export_current_glb
OUT_MODELS_DIR = mod_stage2.OUT_MODELS_DIR


# ===========================================================================
# 7. ICE-V8-90 90° Cross-Plane V8 Engine (`engine-v8`)
# ===========================================================================

def build_v8_engine() -> dict:
    reset_scene()
    r_crank = 0.030
    l_rod = 0.108
    z_throws = [0.105, 0.035, -0.035, -0.105]
    # 90° Cross-plane crankpin phases: 0°, 90°, 270°, 180°
    throw_phases = [0.0, math.pi * 0.5, math.pi * 1.5, math.pi]

    # 1. Finned Aluminum Deep Sump Oil Pan
    bm = bmesh.new()
    add_box(bm, (0.195, 0.058, 0.340), center=(0.0, -0.072, 0.0))
    add_box(bm, (0.220, 0.010, 0.358), center=(0.0, -0.042, 0.0))
    for k in range(7):
        zk = -0.135 + k * 0.045
        add_box(bm, (0.202, 0.005, 0.004), center=(0.0, -0.103, zk))
    finalize_bmesh_to_object(bm, "v8_oil_pan", "CastIronDark", (0.0, 0.0, 0.0))

    # 2. 90° V-Block Casting with 8 Honed Cylinder Barrels (-45° Left, +45° Right)
    bm = bmesh.new()
    # Main bearing crankcase web
    add_box(bm, (0.186, 0.078, 0.336), center=(0.0, -0.002, 0.0))
    for zt in z_throws:
        for bank_sign in (-1.0, 1.0):
            alpha = bank_sign * math.radians(45.0)
            # Align cylinder axis along u_b = (sin alpha, cos alpha, 0)
            xf_cyl = (
                Matrix.Translation((0.0, 0.0, zt + bank_sign * 0.008))
                @ Matrix.Rotation(-alpha, 4, "Z")
                @ Matrix.Rotation(-math.pi * 0.5, 4, "X")
            )
            add_annulus_extrusion(
                bm, r_inner=0.031, r_outer=0.039, z_min=0.052, z_max=0.168,
                segments=32, matrix=xf_cyl,
            )
    finalize_bmesh_to_object(bm, "v8_block", "GraphiteHousing", (0.0, 0.0, 0.0))

    # 3. 90° Cross-Plane 5-Main Forged Crankshaft
    bm = bmesh.new()
    # 5 main journals along Z
    for zm in (0.145, 0.070, 0.0, -0.070, -0.145):
        add_annulus_extrusion(bm, r_inner=0.0, r_outer=0.016, z_min=zm - 0.012, z_max=zm + 0.012, segments=24)
    add_annulus_extrusion(bm, r_inner=0.0, r_outer=0.015, z_min=-0.188, z_max=0.186, segments=24)
    # 4 orthogonal crankpins + opposite counterweights
    for zt, phi in zip(z_throws, throw_phases):
        cx, cy = r_crank * math.sin(phi), r_crank * math.cos(phi)
        add_annulus_extrusion(
            bm, r_inner=0.0, r_outer=0.0135, z_min=zt - 0.019, z_max=zt + 0.019,
            segments=22, matrix=Matrix.Translation((cx, cy, 0.0)),
        )
        for zw in (zt - 0.021, zt + 0.021):
            add_box(
                bm, (0.028, 0.056, 0.007),
                center=(0.45 * cx, 0.45 * cy, zw),
                rot_euler=(0.0, 0.0, -phi),
            )
            add_box(
                bm, (0.054, 0.028, 0.009),
                center=(-0.62 * cx, -0.62 * cy, zw),
                rot_euler=(0.0, 0.0, -phi),
            )
    finalize_bmesh_to_object(bm, "v8_crankshaft", "ChromeShaftSteel", (0.0, 0.0, 0.0))

    # 4. Rear Starter Flywheel + Front Harmonic Damper Pulley
    bm = bmesh.new()
    add_involute_gear(
        bm, teeth=64, module_m=0.0028, face_width=0.016, bore_radius=0.015,
        z_center=-0.182, hub_radius=0.032, hub_width=0.022, web_recess=True,
    )
    add_annulus_extrusion(bm, r_inner=0.014, r_outer=0.052, z_min=0.172, z_max=0.192, segments=40)
    finalize_bmesh_to_object(bm, "v8_flywheel", "HardenedGearSteel", (0.0, 0.0, 0.0))

    # 5–8. Grouped Left & Right Bank Pistons and H-Beam Connecting Rods
    # Each group contains 4 individually named child meshes (`piston_L0..3`, `conrod_L0..3`, etc.)
    # so the part tree stays clean (14 parts) while all 16 pistons & conrods animate independently!
    for bank_tag, bank_sign, grp_pis_name, grp_rod_name in (
        ("L", -1.0, "pistons_left_bank", "conrods_left_bank"),
        ("R", 1.0, "pistons_right_bank", "conrods_right_bank"),
    ):
        alpha = bank_sign * math.radians(45.0)
        # Create empty-like small carrier mesh or parent object? Wait: if parent is an empty or group,
        # ExhibitStage looks up `spec.nodeName` and collects meshes unless child is in `partLookup`!
        # Wait: in ExhibitStage: `while (owner && owner !== obj && !partLookup.has(owner.name)) owner = owner.parent;`
        # That means ANY child mesh object (`piston_L0..3`) parented under `pistons_left_bank` IS automatically
        # collected for highlighting/visibility/clipping/explosion of `pistons_left_bank`, AND can ALSO be
        # animated individually by `root.getObjectByName('piston_L0')`!! How clean is that?!
        grp_p = bpy.data.objects.new(grp_pis_name, None)
        bpy.context.collection.objects.link(grp_p)
        grp_r = bpy.data.objects.new(grp_rod_name, None)
        bpy.context.collection.objects.link(grp_r)

        for idx, (zt, phi) in enumerate(zip(z_throws, throw_phases)):
            z_cyl = zt + bank_sign * 0.008
            psi0 = -phi - alpha
            s0 = r_crank * math.cos(psi0) + math.sqrt(l_rod**2 - (r_crank * math.sin(psi0)) ** 2)
            wx = s0 * math.sin(alpha)
            wy = s0 * math.cos(alpha)

            # Piston mesh (local +Y along bore)
            bmp = bmesh.new()
            xf_up = Matrix.Rotation(-math.pi * 0.5, 4, "X")
            add_annulus_extrusion(bmp, r_inner=0.0, r_outer=0.0302, z_min=0.012, z_max=0.021, segments=32, matrix=xf_up)
            add_annulus_extrusion(bmp, r_inner=0.024, r_outer=0.0300, z_min=-0.014, z_max=0.012, segments=32, matrix=xf_up)
            add_annulus_extrusion(bmp, r_inner=0.004, r_outer=0.0075, z_min=-0.024, z_max=0.024, segments=18)
            p_obj = finalize_bmesh_to_object(bmp, f"piston_{bank_tag}{idx}", "MachinedSteel", (wx, wy, z_cyl))
            p_obj.rotation_euler = (0.0, 0.0, -alpha)
            p_obj.parent = grp_p

            # Connecting rod mesh (local 0,0,0 at wrist pin, big end at 0, -l_rod, 0)
            bmr = bmesh.new()
            add_annulus_extrusion(bmr, r_inner=0.0075, r_outer=0.012, z_min=-0.008, z_max=0.008, segments=22)
            add_annulus_extrusion(
                bmr, r_inner=0.0136, r_outer=0.0205, z_min=-0.008, z_max=0.008,
                segments=24, matrix=Matrix.Translation((0.0, -l_rod, 0.0)),
            )
            add_box(bmr, (0.011, l_rod - 0.020, 0.006), center=(0.0, -0.5 * l_rod, 0.0))
            r_obj = finalize_bmesh_to_object(bmr, f"conrod_{bank_tag}{idx}", "ForgedTitanium", (wx, wy, z_cyl))
            beta0 = math.asin((r_crank / l_rod) * math.sin(psi0))
            r_obj.rotation_euler = (0.0, 0.0, -alpha + beta0)
            r_obj.parent = grp_r

    # 9 & 10. Left & Right Multi-Valve Aluminum Cylinder Heads
    for h_name, bank_sign in (("v8_head_left", -1.0), ("v8_head_right", 1.0)):
        alpha = bank_sign * math.radians(45.0)
        bm = bmesh.new()
        s_head = 0.190
        hx, hy = s_head * math.sin(alpha), s_head * math.cos(alpha)
        add_box(bm, (0.102, 0.046, 0.328), center=(hx, hy, bank_sign * 0.008), rot_euler=(0.0, 0.0, -alpha))
        # Valve cover
        s_cov = 0.222
        add_box(
            bm, (0.092, 0.018, 0.318),
            center=(s_cov * math.sin(alpha), s_cov * math.cos(alpha), bank_sign * 0.008),
            rot_euler=(0.0, 0.0, -alpha),
        )
        finalize_bmesh_to_object(bm, h_name, "BrushedAluminum", (0.0, 0.0, 0.0))

    # 11 & 12. Left & Right Overhead Camshafts (rotate at 0.5x crank speed!)
    for cam_name, bank_sign in (("v8_cam_left", -1.0), ("v8_cam_right", 1.0)):
        alpha = bank_sign * math.radians(45.0)
        sc = 0.205
        cx, cy = sc * math.sin(alpha), sc * math.cos(alpha)
        bm = bmesh.new()
        add_annulus_extrusion(bm, r_inner=0.0, r_outer=0.0075, z_min=-0.165, z_max=0.178, segments=20)
        for zt in z_throws:
            add_box(bm, (0.016, 0.024, 0.008), center=(0.0, 0.004, zt - 0.008))
            add_box(bm, (0.024, 0.016, 0.008), center=(0.004, 0.0, zt + 0.008))
        add_involute_gear(bm, teeth=28, module_m=0.0018, face_width=0.008, bore_radius=0.007, z_center=0.175, web_recess=False)
        finalize_bmesh_to_object(bm, cam_name, "AnodizedBlue", (cx, cy, bank_sign * 0.008))

    # 13. Central V-Valley Dual-Plenum Intake Manifold
    bm = bmesh.new()
    add_box(bm, (0.096, 0.042, 0.292), center=(0.0, 0.195, 0.0))
    for k in range(4):
        zk = -0.105 + k * 0.070
        add_box(bm, (0.145, 0.016, 0.022), center=(0.0, 0.172, zk))
    # Front throttle body bore
    add_annulus_extrusion(
        bm, r_inner=0.022, r_outer=0.030, z_min=0.145, z_max=0.182,
        segments=28, matrix=Matrix.Translation((0.0, 0.198, 0.0)),
    )
    finalize_bmesh_to_object(bm, "v8_intake_manifold", "AnodizedAmber", (0.0, 0.0, 0.0))

    # 14. Left & Right Tubular Exhaust Headers
    bm = bmesh.new()
    for bank_sign in (-1.0, 1.0):
        add_annulus_extrusion(
            bm, r_inner=0.015, r_outer=0.020, z_min=-0.185, z_max=0.135,
            segments=22, matrix=Matrix.Translation((bank_sign * 0.205, 0.095, 0.0)),
        )
        for zt in z_throws:
            add_box(
                bm, (0.058, 0.018, 0.018),
                center=(bank_sign * 0.178, 0.112, zt + bank_sign * 0.008),
                rot_euler=(0.0, 0.0, -bank_sign * 0.45),
            )
    finalize_bmesh_to_object(bm, "v8_exhaust_headers", "InconelSuperalloy", (0.0, 0.0, 0.0))

    return export_current_glb("engine-v8")


# ===========================================================================
# 8. PMSM-IPM-8P Interior Permanent Magnet Synchronous Motor (`motor-pmsm`)
# ===========================================================================

def build_pmsm_motor() -> dict:
    reset_scene()

    # 1. Inner Aluminum Housing Core with Spiral Liquid-Cooling Ribs
    bm = bmesh.new()
    add_annulus_extrusion(bm, r_inner=0.106, r_outer=0.114, z_min=-0.102, z_max=0.102, segments=64)
    # Helical water-jacket ribs
    for turn in range(6):
        zc = -0.075 + turn * 0.030
        add_annulus_extrusion(bm, r_inner=0.1135, r_outer=0.1215, z_min=zc - 0.004, z_max=zc + 0.004, segments=56)
    finalize_bmesh_to_object(bm, "pmsm_housing_inner", "BrushedAluminum", (0.0, 0.0, 0.0))

    # 2. Outer Sealed Water-Jacket Sleeve + Coolant Nozzles (isOuterShell = True)
    bm = bmesh.new()
    add_annulus_extrusion(bm, r_inner=0.1218, r_outer=0.129, z_min=-0.104, z_max=0.104, segments=64)
    for z_noz in (-0.065, 0.065):
        xf_n = Matrix.Translation((0.136, 0.045, z_noz)) @ Matrix.Rotation(math.pi * 0.5, 4, "Y")
        add_annulus_extrusion(bm, r_inner=0.007, r_outer=0.013, z_min=-0.012, z_max=0.022, segments=20, matrix=xf_n)
    finalize_bmesh_to_object(bm, "pmsm_water_jacket", "GraphiteHousing", (0.0, 0.0, 0.0))

    # 3. 48-Slot Ultra-Thin Silicon-Steel Stator Core
    bm = bmesh.new()
    n_slots = 48
    outer_xy, inner_xy = [], []
    for s in range(n_slots):
        ba = 2.0 * math.pi * s / n_slots
        st = 2.0 * math.pi / n_slots
        for frac, rad in ((0.0, 0.072), (0.48, 0.072), (0.54, 0.093), (0.94, 0.093)):
            a = ba + frac * st
            inner_xy.append((rad * math.cos(a), rad * math.sin(a)))
            outer_xy.append((0.1058 * math.cos(a), 0.1058 * math.sin(a)))
    add_extruded_2d_ring_profile(bm, outer_xy, inner_xy, z_min=-0.078, z_max=0.078)
    finalize_bmesh_to_object(bm, "pmsm_stator_core", "SiliconSteelCore", (0.0, 0.0, 0.0))

    # 4. Flat-Wire Hairpin Laser-Welded Copper Windings
    bm = bmesh.new()
    for s in range(n_slots):
        a = 2.0 * math.pi * (s + 0.74) / n_slots
        # 2 layers of rectangular flat hairpin copper bars per slot
        for r_layer in (0.078, 0.087):
            add_box(
                bm, (0.007, 0.0042, 0.188),
                center=(r_layer * math.cos(a), r_layer * math.sin(a), 0.0),
                rot_euler=(0.0, 0.0, a),
            )
            # Bent hairpin weld tips at +Z & hairpin U-bends at -Z
            add_box(
                bm, (0.007, 0.014, 0.020),
                center=(r_layer * math.cos(a + 0.06), r_layer * math.sin(a + 0.06), 0.100),
                rot_euler=(0.35, 0.0, a),
            )
            add_box(
                bm, (0.007, 0.014, 0.018),
                center=(r_layer * math.cos(a - 0.06), r_layer * math.sin(a - 0.06), -0.098),
                rot_euler=(-0.35, 0.0, a),
            )
    finalize_bmesh_to_object(bm, "pmsm_hairpin_windings", "ElectrolyticCopper", (0.0, 0.0, 0.0))

    # 5. 8-Pole IPM Laminated Rotor Core
    bm = bmesh.new()
    add_annulus_extrusion(bm, r_inner=0.026, r_outer=0.0695, z_min=-0.076, z_max=0.076, segments=64)
    finalize_bmesh_to_object(bm, "pmsm_rotor_core", "MachinedSteel", (0.0, 0.0, 0.0))

    # 6. 16 Sintered NdFeB Permanent Magnet Bars in 8 V-Shaped Rotor Pockets!
    # Protruding 2mm axially at front/back so V-shaped magnet geometry shines vividly!
    bm = bmesh.new()
    for pole in range(8):
        p_ang = 2.0 * math.pi * pole / 8.0
        for side in (-1.0, 1.0):
            ang_m = p_ang + side * 0.16
            rm = 0.054
            mx, my = rm * math.cos(ang_m), rm * math.sin(ang_m)
            v_tilt = p_ang + side * 0.58
            add_box(bm, (0.0055, 0.021, 0.157), center=(mx, my, 0.0), rot_euler=(0.0, 0.0, v_tilt))
    finalize_bmesh_to_object(bm, "pmsm_ndfeb_magnets", "AnodizedAmber", (0.0, 0.0, 0.0))

    # 7. Hollow Oil-Cooled Splined Rotor Shaft
    bm = bmesh.new()
    add_annulus_extrusion(bm, r_inner=0.010, r_outer=0.026, z_min=-0.152, z_max=0.145, segments=36)
    add_involute_gear(bm, teeth=18, module_m=0.0022, face_width=0.056, bore_radius=0.010, z_center=0.173, web_recess=False)
    finalize_bmesh_to_object(bm, "pmsm_shaft", "ChromeShaftSteel", (0.0, 0.0, 0.0))

    # 8. Variable-Reluctance Resolver Position Sensor (at z = -0.125)
    bm = bmesh.new()
    add_annulus_extrusion(bm, r_inner=0.040, r_outer=0.054, z_min=-0.132, z_max=-0.118, segments=36)
    # 4-lobe sinusoidal resolver rotor
    res_o, res_i = [], []
    for k in range(48):
        a = 2.0 * math.pi * k / 48.0
        r = 0.035 + 0.0035 * math.cos(4.0 * a)
        res_o.append((r * math.cos(a), r * math.sin(a)))
        res_i.append((0.0262 * math.cos(a), 0.0262 * math.sin(a)))
    add_extruded_2d_ring_profile(bm, res_o, res_i, z_min=-0.131, z_max=-0.119)
    finalize_bmesh_to_object(bm, "pmsm_resolver", "PhosphorBronze", (0.0, 0.0, 0.0))

    # 9. High-Speed Hybrid Ceramic Ball Bearings
    bm = bmesh.new()
    add_ball_bearing(bm, r_inner=0.026, r_outer=0.052, width=0.016, z_center=0.118, num_balls=14)
    add_ball_bearing(bm, r_inner=0.026, r_outer=0.052, width=0.016, z_center=-0.104, num_balls=14)
    finalize_bmesh_to_object(bm, "pmsm_bearings", "ChromeShaftSteel", (0.0, 0.0, 0.0))

    # 10 & 11. Front Drive End-Shield & Rear HV Busbar End-Shield
    bm = bmesh.new()
    add_annulus_extrusion(bm, r_inner=0.052, r_outer=0.128, z_min=0.104, z_max=0.128, segments=56)
    add_annulus_extrusion(bm, r_inner=0.029, r_outer=0.060, z_min=0.126, z_max=0.140, segments=40)
    finalize_bmesh_to_object(bm, "pmsm_endshield_front", "IndustrialRobotSilver", (0.0, 0.0, 0.0))

    bm = bmesh.new()
    add_annulus_extrusion(bm, r_inner=0.052, r_outer=0.128, z_min=-0.128, z_max=-0.104, segments=56)
    add_annulus_extrusion(bm, r_inner=0.0, r_outer=0.064, z_min=-0.148, z_max=-0.128, segments=40)
    # Top High-Voltage 3-Phase Inverter Busbar Connector
    add_box(bm, (0.086, 0.042, 0.068), center=(0.0, 0.142, -0.045))
    finalize_bmesh_to_object(bm, "pmsm_endshield_rear", "CastIronDark", (0.0, 0.0, 0.0))

    return export_current_glb("motor-pmsm")


# ===========================================================================
# 9. DIFF-BEVEL-4S Automotive Bevel-Gear Differential (`auto-differential`)
# ===========================================================================

def _add_bevel_gear_along_z(
    bm: bmesh.types.BMesh,
    teeth: int,
    module_outer: float,
    face_width: float,
    cone_scale: float,
    bore_radius: float,
    z_back: float,
    z_front: float,
    matrix: Matrix | None = None,
) -> None:
    """Constructs a tapered conical bevel gear along local Z (outer pitch at z_back -> scaled inner at z_front)."""
    from cad_primitives import generate_involute_gear_xy

    outer_back = generate_involute_gear_xy(teeth=teeth, module_m=module_outer, pressure_deg=20.0)
    n = len(outer_back)
    xf = matrix or Matrix.Identity(4)

    v_b_out, v_b_in, v_f_out, v_f_in = [], [], [], []
    for k, (ox, oy) in enumerate(outer_back):
        ang = math.atan2(oy, ox)
        v_b_out.append(bm.verts.new(xf @ Vector((ox, oy, z_back))))
        v_b_in.append(bm.verts.new(xf @ Vector((bore_radius * math.cos(ang), bore_radius * math.sin(ang), z_back))))
        v_f_out.append(bm.verts.new(xf @ Vector((ox * cone_scale, oy * cone_scale, z_front))))
        v_f_in.append(bm.verts.new(xf @ Vector((bore_radius * math.cos(ang), bore_radius * math.sin(ang), z_front))))

    for k in range(n):
        m = (k + 1) % n
        bm.faces.new((v_b_out[k], v_b_out[m], v_f_out[m], v_f_out[k]))
        bm.faces.new((v_b_in[m], v_b_in[k], v_f_in[k], v_f_in[m]))
        bm.faces.new((v_f_in[k], v_f_out[k], v_f_out[m], v_f_in[m]))
        bm.faces.new((v_b_out[k], v_b_in[k], v_b_in[m], v_b_out[m]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])


def build_auto_differential() -> dict:
    reset_scene()
    # Input Drive Pinion along Z at (-0.056, 0, -0.105); Axle Half-Shafts along X!

    # 1. Cast-Iron Axle Differential Pumpkin Housing (open toward +Z for inspection)
    bm = bmesh.new()
    add_annulus_extrusion(bm, r_inner=0.112, r_outer=0.126, z_min=-0.088, z_max=0.058, segments=52)
    # Pinion snout along -Z
    add_annulus_extrusion(
        bm, r_inner=0.026, r_outer=0.044, z_min=-0.185, z_max=-0.085,
        segments=32, matrix=Matrix.Translation((-0.056, 0.0, 0.0)),
    )
    # Left & Right axle tubes along X
    xf_x = Matrix.Rotation(math.pi * 0.5, 4, "Y")
    add_annulus_extrusion(bm, r_inner=0.024, r_outer=0.036, z_min=-0.220, z_max=-0.114, segments=32, matrix=xf_x)
    add_annulus_extrusion(bm, r_inner=0.024, r_outer=0.036, z_min=0.114, z_max=0.220, segments=32, matrix=xf_x)
    finalize_bmesh_to_object(bm, "diff_housing_main", "CastIronDark", (0.0, 0.0, 0.0))

    # 2. Input Drive Bevel Pinion Shaft (at x = -0.056, rotates around Z)
    bm = bmesh.new()
    _add_bevel_gear_along_z(
        bm, teeth=13, module_outer=0.0046, face_width=0.028, cone_scale=0.68,
        bore_radius=0.008, z_back=-0.095, z_front=-0.062,
    )
    add_annulus_extrusion(bm, r_inner=0.0, r_outer=0.016, z_min=-0.215, z_max=-0.095, segments=28)
    # Companion drive flange
    add_annulus_extrusion(bm, r_inner=0.012, r_outer=0.038, z_min=-0.225, z_max=-0.212, segments=32)
    finalize_bmesh_to_object(bm, "input_pinion_shaft", "AnodizedAmber", (-0.056, 0.0, 0.0))

    # 3. Pinion Tapered Roller Bearing Pack
    bm = bmesh.new()
    add_ball_bearing(bm, r_inner=0.016, r_outer=0.034, width=0.016, z_center=-0.125, num_balls=12)
    add_ball_bearing(bm, r_inner=0.016, r_outer=0.034, width=0.016, z_center=-0.168, num_balls=12)
    finalize_bmesh_to_object(bm, "pinion_bearings", "ChromeShaftSteel", (-0.056, 0.0, 0.0))

    # 4. 39-Tooth Ring Crown Bevel Gear (at x = -0.042, rotates around X!)
    bm = bmesh.new()
    xf_ring = Matrix.Rotation(math.pi * 0.5, 4, "Y")
    _add_bevel_gear_along_z(
        bm, teeth=39, module_outer=0.0046, face_width=0.024, cone_scale=0.82,
        bore_radius=0.056, z_back=-0.056, z_front=-0.034, matrix=xf_ring,
    )
    finalize_bmesh_to_object(bm, "ring_crown_gear", "HardenedGearSteel", (0.0, 0.0, 0.0))

    # 5. Revolving Differential Carrier Cage (rotates around X; parent of spider gears!)
    bm = bmesh.new()
    xf_x = Matrix.Rotation(math.pi * 0.5, 4, "Y")
    # Left & Right flange rings of carrier + 2 bridging straps (leaving wide open viewing window!)
    add_annulus_extrusion(bm, r_inner=0.022, r_outer=0.068, z_min=-0.058, z_max=-0.046, segments=40, matrix=xf_x)
    add_annulus_extrusion(bm, r_inner=0.022, r_outer=0.062, z_min=0.046, z_max=0.056, segments=40, matrix=xf_x)
    add_box(bm, (0.096, 0.022, 0.016), center=(0.0, 0.056, 0.0))
    add_box(bm, (0.096, 0.022, 0.016), center=(0.0, -0.056, 0.0))
    obj_cage = finalize_bmesh_to_object(bm, "diff_carrier_cage", "BrushedAluminum", (0.0, 0.0, 0.0))

    # 6. Cross Spider Shaft (along Y, parented to carrier cage)
    bm = bmesh.new()
    xf_y = Matrix.Rotation(-math.pi * 0.5, 4, "X")
    add_annulus_extrusion(bm, r_inner=0.0, r_outer=0.0085, z_min=-0.064, z_max=0.064, segments=22, matrix=xf_y)
    obj_pin = finalize_bmesh_to_object(bm, "spider_cross_shaft", "ChromeShaftSteel", (0.0, 0.0, 0.0))
    obj_pin.parent = obj_cage

    # 7. Dual Spider Planet Bevel Gears (grouped under `spider_bevel_gears`, parented to `diff_carrier_cage`)
    grp_spiders = bpy.data.objects.new("spider_bevel_gears", None)
    grp_spiders.parent = obj_cage
    bpy.context.collection.objects.link(grp_spiders)

    for s_name, y_sign in (("spider_top", 1.0), ("spider_bot", -1.0)):
        bm = bmesh.new()
        xf_sp = Matrix.Rotation(y_sign * math.pi * 0.5, 4, "X")
        _add_bevel_gear_along_z(
            bm, teeth=12, module_outer=0.0042, face_width=0.014, cone_scale=0.68,
            bore_radius=0.0086, z_back=0.044, z_front=0.028, matrix=xf_sp,
        )
        sp_obj = finalize_bmesh_to_object(bm, s_name, "PhosphorBronze", (0.0, 0.0, 0.0))
        sp_obj.parent = grp_spiders

    # 8 & 9. Left (-X) & Right (+X) Axle Sun Bevel Gears + Splined Half-Shafts
    for ax_name, x_sign, mat_n in (
        ("axle_left_gear", -1.0, "AnodizedBlue"),
        ("axle_right_gear", 1.0, "MachinedSteel"),
    ):
        bm = bmesh.new()
        xf_ax = Matrix.Rotation(x_sign * math.pi * 0.5, 4, "Y")
        _add_bevel_gear_along_z(
            bm, teeth=16, module_outer=0.0042, face_width=0.015, cone_scale=0.70,
            bore_radius=0.012, z_back=0.042, z_front=0.026, matrix=xf_ax,
        )
        add_annulus_extrusion(bm, r_inner=0.0, r_outer=0.015, z_min=0.042, z_max=0.255, segments=28, matrix=xf_ax)
        # Wheel hub flange at outer end
        add_annulus_extrusion(bm, r_inner=0.014, r_outer=0.048, z_min=0.245, z_max=0.258, segments=32, matrix=xf_ax)
        finalize_bmesh_to_object(bm, ax_name, mat_n, (0.0, 0.0, 0.0))

    # 10. Finned Aluminum Rear Inspection Cover + Perimeter Bolts (+Z)
    bm = bmesh.new()
    add_annulus_extrusion(bm, r_inner=0.0, r_outer=0.126, z_min=0.058, z_max=0.068, segments=52)
    add_annulus_extrusion(bm, r_inner=0.0, r_outer=0.096, z_min=0.068, z_max=0.084, segments=44)
    for r_idx in range(5):
        yr = -0.056 + r_idx * 0.028
        add_box(bm, (0.165, 0.006, 0.012), center=(0.0, yr, 0.088))
    for b_idx in range(10):
        a = 2.0 * math.pi * b_idx / 10.0
        add_socket_cap_bolt(
            bm, head_radius=0.005, head_height=0.005, shank_radius=0.003,
            shank_length=0.022, matrix=Matrix.Translation((0.118 * math.cos(a), 0.118 * math.sin(a), 0.069)),
        )
    finalize_bmesh_to_object(bm, "diff_rear_cover", "GraphiteHousing", (0.0, 0.0, 0.0))

    return export_current_glb("auto-differential")


# ===========================================================================
# 10. SCARA-SR600 4-Axis Planar & Ball-Screw/Spline Robot (`robot-scara`)
# ===========================================================================

def build_scara_robot() -> dict:
    reset_scene()
    # L1 = 0.325 m, L2 = 0.275 m, Quill Z/Theta at distal tip (0.600, y, 0)

    # 1. Rigid Cast Pedestal Base
    bm = bmesh.new()
    xf_up = Matrix.Rotation(-math.pi * 0.5, 4, "X")
    add_box(bm, (0.24, 0.024, 0.24), center=(0.0, 0.012, 0.0))
    add_annulus_extrusion(bm, r_inner=0.058, r_outer=0.082, z_min=0.024, z_max=0.295, segments=44, matrix=xf_up)
    obj_base = finalize_bmesh_to_object(bm, "scara_base", "CastIronDark", (0.0, 0.0, 0.0))

    # 2. Internal J1 AC Servo + Harmonic Drive inside Base Column
    bm = bmesh.new()
    xf_up = Matrix.Rotation(-math.pi * 0.5, 4, "X")
    add_annulus_extrusion(bm, r_inner=0.0, r_outer=0.046, z_min=0.055, z_max=0.215, segments=28, matrix=xf_up)
    bm_brg = bmesh.new()
    add_ball_bearing(bm_brg, r_inner=0.042, r_outer=0.074, width=0.018, z_center=0.0, num_balls=14)
    bmesh.ops.rotate(bm_brg, verts=bm_brg.verts[:], cent=(0.0, 0.0, 0.0), matrix=Matrix.Rotation(-math.pi * 0.5, 3, "X"))
    bmesh.ops.translate(bm_brg, verts=bm_brg.verts[:], vec=(0.0, 0.265, 0.0))
    # Merge bearing into bm
    tmp_mesh = bpy.data.meshes.new("_tmp_brg")
    bm_brg.to_mesh(tmp_mesh)
    bm_brg.free()
    bm.from_mesh(tmp_mesh)
    bpy.data.meshes.remove(tmp_mesh)
    obj_j1_drv = finalize_bmesh_to_object(bm, "scara_j1_drive", "AnodizedAmber", (0.0, 0.0, 0.0))
    obj_j1_drv.parent = obj_base

    # 3. J1 Inner Link Arm (L1 = 0.325 m, pivots around +Y at (0, 0.300, 0))
    bm = bmesh.new()
    xf_up = Matrix.Rotation(-math.pi * 0.5, 4, "X")
    add_annulus_extrusion(bm, r_inner=0.022, r_outer=0.078, z_min=0.0, z_max=0.062, segments=40, matrix=xf_up)
    add_annulus_extrusion(
        bm, r_inner=0.028, r_outer=0.068, z_min=0.0, z_max=0.062, segments=36,
        matrix=Matrix.Translation((0.325, 0.0, 0.0)) @ xf_up,
    )
    add_box(bm, (0.325, 0.058, 0.124), center=(0.1625, 0.031, 0.0))
    obj_arm1 = finalize_bmesh_to_object(bm, "scara_arm1", "IndustrialRobotSilver", (0.0, 0.300, 0.0))
    obj_arm1.parent = obj_base

    # 4. Internal J2 Harmonic Drive & Servo at Elbow (0.325, 0.062, 0) local
    bm = bmesh.new()
    xf_up = Matrix.Rotation(-math.pi * 0.5, 4, "X")
    add_annulus_extrusion(bm, r_inner=0.0, r_outer=0.042, z_min=-0.045, z_max=0.085, segments=28, matrix=xf_up)
    obj_j2_drv = finalize_bmesh_to_object(bm, "scara_j2_drive", "AnodizedBlue", (0.325, 0.062, 0.0))
    obj_j2_drv.parent = obj_arm1

    # 5. J2 Outer Arm Structural Chassis (L2 = 0.275 m, pivots around +Y at (0.325, 0.064, 0) relative to Arm 1)
    bm = bmesh.new()
    xf_up = Matrix.Rotation(-math.pi * 0.5, 4, "X")
    add_annulus_extrusion(bm, r_inner=0.020, r_outer=0.066, z_min=0.0, z_max=0.026, segments=36, matrix=xf_up)
    add_annulus_extrusion(
        bm, r_inner=0.026, r_outer=0.058, z_min=0.0, z_max=0.026, segments=36,
        matrix=Matrix.Translation((0.275, 0.0, 0.0)) @ xf_up,
    )
    add_box(bm, (0.275, 0.024, 0.112), center=(0.1375, 0.013, 0.0))
    obj_arm2 = finalize_bmesh_to_object(bm, "scara_arm2_chassis", "BrushedAluminum", (0.325, 0.064, 0.0))
    obj_arm2.parent = obj_arm1

    # 6. Removable Top Protective Hood Cover (`isOuterShell = True`)
    bm = bmesh.new()
    xf_up = Matrix.Rotation(-math.pi * 0.5, 4, "X")
    add_annulus_extrusion(bm, r_inner=0.056, r_outer=0.068, z_min=0.026, z_max=0.148, segments=36, matrix=xf_up)
    add_annulus_extrusion(
        bm, r_inner=0.048, r_outer=0.060, z_min=0.026, z_max=0.148, segments=36,
        matrix=Matrix.Translation((0.275, 0.0, 0.0)) @ xf_up,
    )
    add_box(bm, (0.285, 0.012, 0.120), center=(0.1375, 0.152, 0.0))
    add_box(bm, (0.275, 0.122, 0.008), center=(0.1375, 0.087, 0.058))
    add_box(bm, (0.275, 0.122, 0.008), center=(0.1375, 0.087, -0.058))
    obj_hood = finalize_bmesh_to_object(bm, "scara_top_hood", "GraphiteHousing", (0.0, 0.0, 0.0))
    obj_hood.parent = obj_arm2

    # 7. Dual Z/Theta Servo Motors & Timing Belt Pulleys inside Arm 2
    bm = bmesh.new()
    xf_up = Matrix.Rotation(-math.pi * 0.5, 4, "X")
    for x_m, z_m in ((0.065, 0.026), (0.145, -0.026)):
        add_annulus_extrusion(
            bm, r_inner=0.0, r_outer=0.026, z_min=0.028, z_max=0.118,
            segments=22, matrix=Matrix.Translation((x_m, 0.0, z_m)) @ xf_up,
        )
        add_annulus_extrusion(
            bm, r_inner=0.005, r_outer=0.022, z_min=0.122, z_max=0.136,
            segments=24, matrix=Matrix.Translation((x_m, 0.0, z_m)) @ xf_up,
        )
    # Belt span bars toward quill pulley at x=0.275
    add_box(bm, (0.210, 0.010, 0.052), center=(0.170, 0.129, 0.0))
    obj_zt_m = finalize_bmesh_to_object(bm, "scara_z_theta_motors", "ElectrolyticCopper", (0.0, 0.0, 0.0))
    obj_zt_m.parent = obj_arm2

    # 8. Ball-Screw Nut & Ball-Spline Driven Pulley Unit at Distal Nose (0.275, 0, 0)
    bm = bmesh.new()
    xf_up = Matrix.Rotation(-math.pi * 0.5, 4, "X")
    add_involute_gear(bm, teeth=30, module_m=0.0022, face_width=0.014, bore_radius=0.014, z_center=0.129, web_recess=False)
    add_involute_gear(bm, teeth=30, module_m=0.0022, face_width=0.014, bore_radius=0.014, z_center=0.056, web_recess=False)
    bmesh.ops.rotate(bm, verts=bm.verts[:], cent=(0.0, 0.0, 0.0), matrix=Matrix.Rotation(-math.pi * 0.5, 3, "X"))
    obj_nut = finalize_bmesh_to_object(bm, "scara_ball_nut_spline", "PhosphorBronze", (0.275, 0.0, 0.0))
    obj_nut.parent = obj_arm2

    # 9. Vertical Ball-Screw/Spline Quill Shaft (J3 vertical stroke & J4 roll, at (0.275, 0, 0) in Arm 2)
    bm = bmesh.new()
    xf_up = Matrix.Rotation(-math.pi * 0.5, 4, "X")
    add_annulus_extrusion(bm, r_inner=0.006, r_outer=0.0135, z_min=-0.165, z_max=0.245, segments=28, matrix=xf_up)
    # Helical thread rings along quill
    for hr in range(16):
        yh = -0.140 + hr * 0.022
        add_annulus_extrusion(bm, r_inner=0.0132, r_outer=0.0152, z_min=yh - 0.002, z_max=yh + 0.002, segments=24, matrix=xf_up)
    obj_quill = finalize_bmesh_to_object(bm, "scara_quill_shaft", "ChromeShaftSteel", (0.275, 0.0, 0.0))
    obj_quill.parent = obj_arm2

    # 10. Precision Vacuum Pick-and-Place End-Effector Head (at bottom of quill y = -0.165)
    bm = bmesh.new()
    xf_up = Matrix.Rotation(-math.pi * 0.5, 4, "X")
    add_annulus_extrusion(bm, r_inner=0.0, r_outer=0.028, z_min=-0.180, z_max=-0.164, segments=28, matrix=xf_up)
    add_box(bm, (0.072, 0.012, 0.026), center=(0.0, -0.186, 0.0))
    for sx in (-0.024, 0.024):
        add_annulus_extrusion(
            bm, r_inner=0.003, r_outer=0.010, z_min=-0.212, z_max=-0.192,
            segments=18, matrix=Matrix.Translation((sx, 0.0, 0.0)) @ xf_up,
        )
    obj_eff = finalize_bmesh_to_object(bm, "scara_end_effector", "AnodizedAmber", (0.0, 0.0, 0.0))
    obj_eff.parent = obj_quill

    return export_current_glb("robot-scara")


# ===========================================================================
# 11. OPT-2470-F28 Helical Cam Cinema Zoom Lens (`camera-zoom-lens`)
# ===========================================================================

def _add_spherical_lens_element(
    bm: bmesh.types.BMesh,
    radius: float,
    z_center: float,
    edge_thick: float,
    bulge_front: float,
    bulge_back: float,
) -> None:
    """Revolves a biconvex / meniscus optical lens + black anodized retaining cell ring."""
    pts = []
    steps = 12
    # Front surface from axis (r=0.0005) out to radius
    for s in range(steps + 1):
        u = s / steps
        r = 0.0005 + u * (radius - 0.0005)
        zf = z_center + 0.5 * edge_thick + bulge_front * (1.0 - u * u)
        pts.append((r, zf))
    # Back surface from radius back to axis
    for s in range(steps, -1, -1):
        u = s / steps
        r = 0.0005 + u * (radius - 0.0005)
        zb = z_center - 0.5 * edge_thick - bulge_back * (1.0 - u * u)
        pts.append((r, zb))
    add_lathe_profile(bm, pts, segments=48)


def build_camera_zoom_lens() -> dict:
    reset_scene()
    # +Z = Front Objective, -Z = Rear Camera Bayonet Mount

    # 1. Stainless Steel F/E Bayonet Mount & Gold Electronic Contacts (-Z)
    bm = bmesh.new()
    add_annulus_extrusion(bm, r_inner=0.028, r_outer=0.048, z_min=-0.128, z_max=-0.114, segments=48)
    add_annulus_extrusion(bm, r_inner=0.032, r_outer=0.056, z_min=-0.114, z_max=-0.104, segments=48)
    # 3 bayonet locking lugs
    for k in range(3):
        a = 2.0 * math.pi * k / 3.0
        add_box(bm, (0.006, 0.020, 0.004), center=(0.049 * math.cos(a), 0.049 * math.sin(a), -0.122), rot_euler=(0.0, 0.0, a))
    finalize_bmesh_to_object(bm, "lens_mount_bayonet", "ChromeShaftSteel", (0.0, 0.0, 0.0))

    # 2. Rear Fixed Achromatic Doublet Glass Group
    bm = bmesh.new()
    _add_spherical_lens_element(bm, radius=0.029, z_center=-0.092, edge_thick=0.008, bulge_front=0.005, bulge_back=0.003)
    add_annulus_extrusion(bm, r_inner=0.0288, r_outer=0.034, z_min=-0.098, z_max=-0.084, segments=44)
    finalize_bmesh_to_object(bm, "lens_rear_group", "OpticalFlintGlass", (0.0, 0.0, 0.0))

    # 3. Magnesium-Aluminum Outer Barrel Chassis (`isOuterShell = True`)
    bm = bmesh.new()
    add_annulus_extrusion(bm, r_inner=0.052, r_outer=0.057, z_min=-0.104, z_max=0.088, segments=60)
    add_annulus_extrusion(bm, r_inner=0.057, r_outer=0.064, z_min=0.088, z_max=0.124, segments=60)
    # AF/MF switch & distance window boss on top (+Y)
    add_box(bm, (0.026, 0.008, 0.034), center=(0.0, 0.059, -0.052))
    finalize_bmesh_to_object(bm, "lens_outer_barrel", "DarkAnodizedBlack", (0.0, 0.0, 0.0))

    # 4. Knurled Rubber Zoom Control Ring (rotates around Z!)
    bm = bmesh.new()
    add_annulus_extrusion(bm, r_inner=0.0572, r_outer=0.0615, z_min=-0.034, z_max=0.026, segments=64)
    for g in range(48):
        a = 2.0 * math.pi * g / 48.0
        add_box(bm, (0.0022, 0.0022, 0.056), center=(0.0618 * math.cos(a), 0.0618 * math.sin(a), -0.004), rot_euler=(0.0, 0.0, a))
    finalize_bmesh_to_object(bm, "lens_zoom_ring", "MatteRubberGrip", (0.0, 0.0, 0.0))

    # 5. Multi-Track Helical Cam Cylinder (rotates around Z inside outer barrel!)
    bm = bmesh.new()
    # Build 3 helical cam rib tracks so the helical cam slots read unmistakably!
    add_annulus_extrusion(bm, r_inner=0.045, r_outer=0.049, z_min=-0.078, z_max=-0.068, segments=48)
    add_annulus_extrusion(bm, r_inner=0.045, r_outer=0.049, z_min=0.056, z_max=0.066, segments=48)
    for trk in range(3):
        base_a = 2.0 * math.pi * trk / 3.0
        for seg in range(18):
            u = seg / 18.0
            ang = base_a + u * 1.15
            zc = -0.064 + u * 0.118
            add_box(
                bm, (0.004, 0.014, 0.010),
                center=(0.047 * math.cos(ang), 0.047 * math.sin(ang), zc),
                rot_euler=(0.45, 0.0, ang),
            )
    finalize_bmesh_to_object(bm, "lens_cam_cylinder", "BrushedAluminum", (0.0, 0.0, 0.0))

    # 6. Compensator Positive Lens Group + Cam Follower Pins (slides axially along Z!)
    bm = bmesh.new()
    _add_spherical_lens_element(bm, radius=0.033, z_center=0.0, edge_thick=0.007, bulge_front=0.006, bulge_back=0.004)
    add_annulus_extrusion(bm, r_inner=0.0328, r_outer=0.043, z_min=-0.008, z_max=0.008, segments=44)
    for k in range(3):
        a = 2.0 * math.pi * k / 3.0
        add_box(bm, (0.010, 0.005, 0.005), center=(0.046 * math.cos(a), 0.046 * math.sin(a), 0.0), rot_euler=(0.0, 0.0, a))
    finalize_bmesh_to_object(bm, "lens_compensator_group", "OpticalCrownGlass", (0.0, 0.0, -0.046))

    # 7. 9-Blade Rounded Iris Diaphragm Unit (at z = -0.008; 9 pivoting child blades!)
    bm = bmesh.new()
    add_annulus_extrusion(bm, r_inner=0.034, r_outer=0.0445, z_min=-0.005, z_max=0.005, segments=48)
    obj_iris = finalize_bmesh_to_object(bm, "lens_iris_unit", "AnodizedAmber", (0.0, 0.0, -0.008))

    for b in range(9):
        a = 2.0 * math.pi * b / 9.0
        px, py = 0.035 * math.cos(a), 0.035 * math.sin(a)
        bmb = bmesh.new()
        # Curved crescent blade extending inward from pivot pin at r=0.035
        add_box(bmb, (0.028, 0.011, 0.0008), center=(-0.012, 0.007, 0.0), rot_euler=(0.0, 0.0, -0.35))
        blade_obj = finalize_bmesh_to_object(
            bmb, f"iris_blade_{b}", "GraphiteHousing", (px, py, 0.001 + (b % 3) * 0.0006)
        )
        blade_obj.rotation_euler = (0.0, 0.0, a)
        blade_obj.parent = obj_iris

    # 8. Variator Negative Zoom Group + Follower Carriage (slides axially along Z!)
    bm = bmesh.new()
    _add_spherical_lens_element(bm, radius=0.036, z_center=0.0, edge_thick=0.009, bulge_front=-0.002, bulge_back=-0.002)
    add_annulus_extrusion(bm, r_inner=0.0358, r_outer=0.044, z_min=-0.009, z_max=0.009, segments=44)
    for k in range(3):
        a = 2.0 * math.pi * k / 3.0 + 0.4
        add_box(bm, (0.010, 0.005, 0.005), center=(0.046 * math.cos(a), 0.046 * math.sin(a), 0.0), rot_euler=(0.0, 0.0, a))
    finalize_bmesh_to_object(bm, "lens_variator_group", "OpticalFlintGlass", (0.0, 0.0, 0.032))

    # 9. Ring Ultrasonic Motor (USM) Stator/Rotor & Internal Focus Group
    bm = bmesh.new()
    add_annulus_extrusion(bm, r_inner=0.0455, r_outer=0.0512, z_min=0.068, z_max=0.084, segments=52)
    for tooth in range(36):
        a = 2.0 * math.pi * tooth / 36.0
        add_box(bm, (0.005, 0.0025, 0.005), center=(0.048 * math.cos(a), 0.048 * math.sin(a), 0.066), rot_euler=(0.0, 0.0, a))
    finalize_bmesh_to_object(bm, "lens_usm_focus", "PhosphorBronze", (0.0, 0.0, 0.0))

    # 10. Large-Aperture Aspherical Fluorite Front Objective Element (+Z)
    bm = bmesh.new()
    _add_spherical_lens_element(bm, radius=0.052, z_center=0.104, edge_thick=0.010, bulge_front=0.011, bulge_back=-0.003)
    add_annulus_extrusion(bm, r_inner=0.0515, r_outer=0.057, z_min=0.096, z_max=0.116, segments=56)
    finalize_bmesh_to_object(bm, "lens_front_element", "OpticalCrownGlass", (0.0, 0.0, 0.0))

    return export_current_glb("camera-zoom-lens")


def main() -> int:
    print("[Wave 2] Building 5 additional precision GLB assemblies in Blender 5.2...")
    new_items = [
        build_v8_engine(),
        build_pmsm_motor(),
        build_auto_differential(),
        build_scara_robot(),
        build_camera_zoom_lens(),
    ]

    manifest_path = OUT_MODELS_DIR / "manifest.json"
    if manifest_path.exists():
        manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    else:
        manifest = {
            "blender_version": bpy.app.version_string,
            "coordinate_system": "Right-handed metric Y-up (1.0 = 1m)",
            "exhibits": {},
        }

    manifest["generated_at"] = datetime.now(timezone.utc).isoformat()
    for item in new_items:
        manifest["exhibits"][item["exhibit_id"]] = item

    manifest_path.write_text(json.dumps(manifest, ensure_ascii=False, indent=2), encoding="utf-8")
    print(
        f"[Wave 2] Updated {manifest_path} — total interactive GLB exhibits: "
        f"{len(manifest['exhibits'])}"
    )
    return 0


if __name__ == "__main__":
    sys.exit(main())
