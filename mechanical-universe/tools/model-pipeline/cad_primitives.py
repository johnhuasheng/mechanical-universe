"""
Precision Parametric Mechanical CAD Primitives for Blender 5.2 (BMesh)
======================================================================
Coordinate convention inside all builders:
- Right-handed metric space (1.0 unit = 1.0 meter)
- +X = Right, +Y = Up, +Z = Axial / Front (matches glTF 2.0 & Three.js natively)
- Exported with `export_yup=False` so Blender node positions & axes map 1:1 to Three.js!
"""

from __future__ import annotations

import math
import pathlib
import xml.etree.ElementTree as ET
from typing import Iterable

import bmesh
import bpy
from mathutils import Matrix, Vector


# ---------------------------------------------------------------------------
# Scene & Material Utilities
# ---------------------------------------------------------------------------

PBR_PRESETS: dict[str, tuple[tuple[float, float, float, float], float, float]] = {
    # name: (RGBA base color in linear space, metallic, roughness)
    "CastIronDark": ((0.055, 0.062, 0.072, 1.0), 0.78, 0.52),
    "GraphiteHousing": ((0.090, 0.100, 0.118, 1.0), 0.82, 0.42),
    "MachinedSteel": ((0.520, 0.545, 0.580, 1.0), 0.94, 0.24),
    "HardenedGearSteel": ((0.360, 0.385, 0.425, 1.0), 0.95, 0.22),
    "ChromeShaftSteel": ((0.720, 0.745, 0.780, 1.0), 0.98, 0.14),
    "BrushedAluminum": ((0.610, 0.635, 0.665, 1.0), 0.91, 0.29),
    "ForgedTitanium": ((0.410, 0.425, 0.445, 1.0), 0.93, 0.26),
    "SiliconSteelCore": ((0.165, 0.185, 0.215, 1.0), 0.88, 0.36),
    "ElectrolyticCopper": ((0.780, 0.330, 0.140, 1.0), 0.95, 0.23),
    "PhosphorBronze": ((0.720, 0.520, 0.210, 1.0), 0.92, 0.25),
    "HorologyGoldBrass": ((0.810, 0.630, 0.250, 1.0), 0.95, 0.19),
    "RhodiumPlate": ((0.660, 0.680, 0.710, 1.0), 0.94, 0.21),
    "BluedSteel": ((0.060, 0.150, 0.380, 1.0), 0.92, 0.18),
    "SyntheticRuby": ((0.650, 0.035, 0.085, 1.0), 0.15, 0.10),
    "InconelSuperalloy": ((0.285, 0.270, 0.255, 1.0), 0.90, 0.32),
    "AnodizedBlue": ((0.095, 0.320, 0.580, 1.0), 0.82, 0.28),
    "AnodizedAmber": ((0.760, 0.410, 0.080, 1.0), 0.84, 0.27),
    "CeramicWhite": ((0.850, 0.845, 0.820, 1.0), 0.04, 0.22),
    "IndustrialRobotSilver": ((0.560, 0.585, 0.615, 1.0), 0.86, 0.30),
    "DarkAnodizedBlack": ((0.038, 0.042, 0.048, 1.0), 0.72, 0.38),
    "MagnetNorthRed": ((0.720, 0.095, 0.095, 1.0), 0.65, 0.28),
    "MagnetSouthBlue": ((0.085, 0.280, 0.740, 1.0), 0.65, 0.28),
    "OpticalCrownGlass": ((0.520, 0.780, 0.920, 1.0), 0.08, 0.05),
    "OpticalFlintGlass": ((0.620, 0.560, 0.880, 1.0), 0.10, 0.06),
    "MatteRubberGrip": ((0.025, 0.027, 0.030, 1.0), 0.05, 0.78),
}


def reset_scene() -> None:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.unit_settings.system = "METRIC"
    scene.unit_settings.scale_length = 1.0


def get_material(preset_name: str) -> bpy.types.Material:
    mat = bpy.data.materials.get(preset_name)
    if mat is not None:
        return mat
    rgba, metallic, roughness = PBR_PRESETS[preset_name]
    mat = bpy.data.materials.new(name=preset_name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    if bsdf is not None:
        bsdf.inputs["Base Color"].default_value = rgba
        bsdf.inputs["Metallic"].default_value = metallic
        bsdf.inputs["Roughness"].default_value = roughness
    return mat


def finalize_bmesh_to_object(
    bm: bmesh.types.BMesh,
    name: str,
    material_name: str,
    origin: tuple[float, float, float] = (0.0, 0.0, 0.0),
    auto_smooth_deg: float = 34.0,
) -> bpy.types.Object:
    """
    Repairs duplicate vertices, recalculates outward normals, splits sharp edges
    for crisp CAD chamfers & smooth cylindrical surfaces, and binds to scene.
    Note: `bm` vertices are expected in LOCAL coordinates relative to `origin`.
    """
    bmesh.ops.remove_doubles(bm, verts=bm.verts[:], dist=1e-6)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])

    # Split sharp edges so glTF exports crisp CAD hard edges + smooth curved fillets
    angle_rad = math.radians(auto_smooth_deg)
    sharp_edges = [
        e for e in bm.edges if len(e.link_faces) == 2 and e.calc_face_angle(0.0) > angle_rad
    ]
    if sharp_edges:
        bmesh.ops.split_edges(bm, edges=sharp_edges)

    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()

    for poly in mesh.polygons:
        poly.use_smooth = True

    mesh.materials.append(get_material(material_name))
    obj = bpy.data.objects.new(name, mesh)
    obj.location = Vector(origin)
    bpy.context.collection.objects.link(obj)
    return obj


# ---------------------------------------------------------------------------
# Basic Constructive BMesh Helpers (All centered around local origin, Z-axial)
# ---------------------------------------------------------------------------

def add_annulus_extrusion(
    bm: bmesh.types.BMesh,
    r_inner: float,
    r_outer: float,
    z_min: float,
    z_max: float,
    segments: int = 48,
    matrix: Matrix | None = None,
) -> None:
    """Creates a clean closed hollow cylinder (tube/ring) along +Z from z_min to z_max."""
    if r_inner <= 1e-6:
        ret = bmesh.ops.create_cone(
            bm,
            cap_ends=True,
            cap_tris=False,
            segments=segments,
            radius1=r_outer,
            radius2=r_outer,
            depth=(z_max - z_min),
            matrix=(matrix or Matrix.Identity(4))
            @ Matrix.Translation((0.0, 0.0, 0.5 * (z_min + z_max))),
        )
        return

    xf = matrix or Matrix.Identity(4)
    v_bot_out = []
    v_bot_in = []
    v_top_out = []
    v_top_in = []
    for i in range(segments):
        ang = 2.0 * math.pi * i / segments
        ca, sa = math.cos(ang), math.sin(ang)
        v_bot_out.append(bm.verts.new(xf @ Vector((r_outer * ca, r_outer * sa, z_min))))
        v_bot_in.append(bm.verts.new(xf @ Vector((r_inner * ca, r_inner * sa, z_min))))
        v_top_out.append(bm.verts.new(xf @ Vector((r_outer * ca, r_outer * sa, z_max))))
        v_top_in.append(bm.verts.new(xf @ Vector((r_inner * ca, r_inner * sa, z_max))))

    for i in range(segments):
        j = (i + 1) % segments
        # Outer wall
        bm.faces.new((v_bot_out[i], v_bot_out[j], v_top_out[j], v_top_out[i]))
        # Inner wall
        bm.faces.new((v_bot_in[j], v_bot_in[i], v_top_in[i], v_top_in[j]))
        # Top cap (+Z)
        bm.faces.new((v_top_in[i], v_top_out[i], v_top_out[j], v_top_in[j]))
        # Bottom cap (-Z)
        bm.faces.new((v_bot_out[i], v_bot_in[i], v_bot_in[j], v_bot_out[j]))


def add_lathe_profile(
    bm: bmesh.types.BMesh,
    rz_points: list[tuple[float, float]],
    segments: int = 48,
    matrix: Matrix | None = None,
) -> None:
    """Revolves a closed 2D (radius, z) polygon around the Z axis."""
    xf = matrix or Matrix.Identity(4)
    rings: list[list[bmesh.types.BMVert]] = []
    n_pts = len(rz_points)
    for i in range(segments):
        ang = 2.0 * math.pi * i / segments
        ca, sa = math.cos(ang), math.sin(ang)
        ring = [bm.verts.new(xf @ Vector((r * ca, r * sa, z))) for (r, z) in rz_points]
        rings.append(ring)

    for i in range(segments):
        j = (i + 1) % segments
        for k in range(n_pts):
            m = (k + 1) % n_pts
            v0, v1, v2, v3 = rings[i][k], rings[j][k], rings[j][m], rings[i][m]
            if (v0.co - v1.co).length < 1e-6 and (v2.co - v3.co).length < 1e-6:
                continue
            try:
                bm.faces.new((v0, v1, v2, v3))
            except ValueError:
                pass


def add_box(
    bm: bmesh.types.BMesh,
    size: tuple[float, float, float],
    center: tuple[float, float, float] = (0.0, 0.0, 0.0),
    rot_euler: tuple[float, float, float] = (0.0, 0.0, 0.0),
) -> None:
    sx, sy, sz = size
    xf = (
        Matrix.Translation(center)
        @ Matrix.Rotation(rot_euler[2], 4, "Z")
        @ Matrix.Rotation(rot_euler[1], 4, "Y")
        @ Matrix.Rotation(rot_euler[0], 4, "X")
        @ Matrix.Diagonal((sx, sy, sz, 1.0))
    )
    bmesh.ops.create_cube(bm, size=1.0, matrix=xf)


def add_extruded_2d_ring_profile(
    bm: bmesh.types.BMesh,
    outer_xy: list[tuple[float, float]],
    inner_xy: list[tuple[float, float]],
    z_min: float,
    z_max: float,
    twist_rad: float = 0.0,
    z_slices: int = 1,
    matrix: Matrix | None = None,
) -> None:
    """
    Extrudes a 2D profile with a matching vertex-count inner hole (or scaled inner ring)
    from z_min to z_max, supporting optional helical twist (`twist_rad`).
    `outer_xy` and `inner_xy` must have the same length N in counter-clockwise order!
    """
    assert len(outer_xy) == len(inner_xy) and len(outer_xy) >= 3
    n = len(outer_xy)
    xf = matrix or Matrix.Identity(4)

    outer_layers: list[list[bmesh.types.BMVert]] = []
    inner_layers: list[list[bmesh.types.BMVert]] = []

    for s in range(z_slices + 1):
        t = s / z_slices
        z = z_min + t * (z_max - z_min)
        ang = t * twist_rad
        ca, sa = math.cos(ang), math.sin(ang)
        o_ring = []
        i_ring = []
        for k in range(n):
            ox, oy = outer_xy[k]
            ix, iy = inner_xy[k]
            rx_o, ry_o = ox * ca - oy * sa, ox * sa + oy * ca
            rx_i, ry_i = ix * ca - iy * sa, ix * sa + iy * ca
            o_ring.append(bm.verts.new(xf @ Vector((rx_o, ry_o, z))))
            i_ring.append(bm.verts.new(xf @ Vector((rx_i, ry_i, z))))
        outer_layers.append(o_ring)
        inner_layers.append(i_ring)

    for s in range(z_slices):
        for k in range(n):
            m = (k + 1) % n
            bm.faces.new(
                (outer_layers[s][k], outer_layers[s][m], outer_layers[s + 1][m], outer_layers[s + 1][k])
            )
            bm.faces.new(
                (inner_layers[s][m], inner_layers[s][k], inner_layers[s + 1][k], inner_layers[s + 1][m])
            )

    # Front (+Z) and Back (-Z) annular caps
    top_o, top_i = outer_layers[-1], inner_layers[-1]
    bot_o, bot_i = outer_layers[0], inner_layers[0]
    for k in range(n):
        m = (k + 1) % n
        bm.faces.new((top_i[k], top_o[k], top_o[m], top_i[m]))
        bm.faces.new((bot_o[k], bot_i[k], bot_i[m], bot_o[m]))


# ---------------------------------------------------------------------------
# True Involute External & Internal Gear Generator
# ---------------------------------------------------------------------------

def involute_angle(alpha: float) -> float:
    return math.tan(alpha) - alpha


def generate_involute_gear_xy(
    teeth: int,
    module_m: float,
    pressure_deg: float = 20.0,
    internal: bool = False,
    phase_rad: float = 0.0,
    flank_samples: int = 5,
    clearance_factor: float = 0.22,
) -> list[tuple[float, float]]:
    """
    Generates an exact, CCW-ordered 2D tooth perimeter for an external or internal
    involute gear so meshing gears align cleanly without overlap.
    """
    alpha = math.radians(pressure_deg)
    r_pitch = 0.5 * module_m * teeth
    r_base = r_pitch * math.cos(alpha)

    if not internal:
        r_add = r_pitch + 1.00 * module_m
        r_ded = max(0.001, r_pitch - (1.0 + clearance_factor) * module_m)
    else:
        # Internal ring gear: tips point inward (smaller radius), roots outward
        r_add = r_pitch - 0.92 * module_m
        r_ded = r_pitch + (1.0 + clearance_factor) * module_m

    inv_alpha = involute_angle(alpha)
    # Half angular tooth thickness at pitch circle (with slight backlash 2%)
    half_pitch_thick_ang = (math.pi / (2.0 * teeth)) * (0.97 if not internal else 1.03)

    r_start = max(r_base, r_ded if not internal else r_add)
    r_end = r_add if not internal else min(r_ded, max(r_base * 1.02, r_ded))

    pts: list[tuple[float, float]] = []
    pitch_step = 2.0 * math.pi / teeth

    for idx in range(teeth):
        center_ang = phase_rad + idx * pitch_step
        right_flank: list[tuple[float, float]] = []
        left_flank: list[tuple[float, float]] = []

        # Root point before right flank
        root_half_ang = pitch_step * 0.5
        r_root = r_ded
        a_root_r = center_ang - root_half_ang * 0.82
        pts.append((r_root * math.cos(a_root_r), r_root * math.sin(a_root_r)))

        for s in range(flank_samples):
            frac = s / max(1, flank_samples - 1)
            if not internal:
                r = r_start + frac * (r_add - r_start)
            else:
                r = min(r_ded * 0.992, max(r_base, r_ded - frac * (r_ded - r_add)))

            if r <= r_base:
                inv_r = 0.0
            else:
                phi = math.acos(min(1.0, r_base / r))
                inv_r = involute_angle(phi)

            if not internal:
                half_ang = half_pitch_thick_ang + inv_alpha - inv_r
            else:
                half_ang = (pitch_step * 0.5 - half_pitch_thick_ang) - (inv_alpha - inv_r)

            half_ang = max(0.03 * pitch_step, min(0.46 * pitch_step, half_ang))
            a_r = center_ang - half_ang
            a_l = center_ang + half_ang
            right_flank.append((r * math.cos(a_r), r * math.sin(a_r)))
            left_flank.append((r * math.cos(a_l), r * math.sin(a_l)))

        pts.extend(right_flank)
        pts.extend(reversed(left_flank))

        a_root_l = center_ang + root_half_ang * 0.82
        pts.append((r_root * math.cos(a_root_l), r_root * math.sin(a_root_l)))

    return pts


def add_involute_gear(
    bm: bmesh.types.BMesh,
    teeth: int,
    module_m: float,
    face_width: float,
    bore_radius: float,
    z_center: float = 0.0,
    pressure_deg: float = 20.0,
    phase_rad: float = 0.0,
    helix_twist_rad: float = 0.0,
    hub_radius: float = 0.0,
    hub_width: float = 0.0,
    web_recess: bool = True,
) -> None:
    """Adds a solid machined external involute spur/helical gear with optional recessed web & hub."""
    outer_xy = generate_involute_gear_xy(
        teeth=teeth,
        module_m=module_m,
        pressure_deg=pressure_deg,
        internal=False,
        phase_rad=phase_rad,
    )
    n = len(outer_xy)
    r_ded = 0.5 * module_m * teeth - 1.22 * module_m
    r_rim_inner = max(bore_radius + 0.0025, r_ded * 0.78)

    if not web_recess or r_rim_inner <= bore_radius + 0.004:
        inner_xy = [
            (
                bore_radius * math.cos(2.0 * math.pi * i / n + phase_rad),
                bore_radius * math.sin(2.0 * math.pi * i / n + phase_rad),
            )
            for i in range(n)
        ]
        add_extruded_2d_ring_profile(
            bm,
            outer_xy=outer_xy,
            inner_xy=inner_xy,
            z_min=z_center - 0.5 * face_width,
            z_max=z_center + 0.5 * face_width,
            twist_rad=helix_twist_rad,
            z_slices=3 if abs(helix_twist_rad) > 1e-4 else 1,
        )
    else:
        # Outer toothed rim + recessed central web + hub boss
        rim_in_xy = [
            (
                r_rim_inner * math.cos(math.atan2(y, x)),
                r_rim_inner * math.sin(math.atan2(y, x)),
            )
            for (x, y) in outer_xy
        ]
        add_extruded_2d_ring_profile(
            bm,
            outer_xy=outer_xy,
            inner_xy=rim_in_xy,
            z_min=z_center - 0.5 * face_width,
            z_max=z_center + 0.5 * face_width,
            twist_rad=helix_twist_rad,
            z_slices=3 if abs(helix_twist_rad) > 1e-4 else 1,
        )
        web_half = 0.28 * face_width
        r_hub = max(hub_radius, bore_radius + 0.0045)
        add_annulus_extrusion(
            bm,
            r_inner=bore_radius,
            r_outer=r_rim_inner + 0.0006,
            z_min=z_center - web_half,
            z_max=z_center + web_half,
            segments=48,
        )
        h_half = max(web_half + 0.002, 0.5 * (hub_width if hub_width > 0 else face_width * 1.12))
        add_annulus_extrusion(
            bm,
            r_inner=bore_radius,
            r_outer=r_hub,
            z_min=z_center - h_half,
            z_max=z_center + h_half,
            segments=36,
        )


def add_internal_ring_gear(
    bm: bmesh.types.BMesh,
    teeth: int,
    module_m: float,
    face_width: float,
    outer_radius: float,
    z_center: float = 0.0,
    pressure_deg: float = 20.0,
    phase_rad: float = 0.0,
    locator_ribs: int = 8,
) -> None:
    """Adds a precision internal involute ring gear with outer locator splines/ribs."""
    inner_xy = generate_involute_gear_xy(
        teeth=teeth,
        module_m=module_m,
        pressure_deg=pressure_deg,
        internal=True,
        phase_rad=phase_rad,
    )
    outer_xy = []
    for x, y in inner_xy:
        ang = math.atan2(y, x)
        rib = 0.0025 if locator_ribs > 0 and math.cos(locator_ribs * ang) > 0.72 else 0.0
        r_out = outer_radius + rib
        outer_xy.append((r_out * math.cos(ang), r_out * math.sin(ang)))

    add_extruded_2d_ring_profile(
        bm,
        outer_xy=outer_xy,
        inner_xy=inner_xy,
        z_min=z_center - 0.5 * face_width,
        z_max=z_center + 0.5 * face_width,
    )


# ---------------------------------------------------------------------------
# Deep-Groove Ball Bearing Generator
# ---------------------------------------------------------------------------

def add_ball_bearing(
    bm: bmesh.types.BMesh,
    r_inner: float,
    r_outer: float,
    width: float,
    z_center: float = 0.0,
    num_balls: int = 12,
) -> None:
    """Builds inner raceway, outer raceway, spherical rolling balls, and retainer cage."""
    span = r_outer - r_inner
    r_mid = 0.5 * (r_inner + r_outer)
    r_ball = 0.27 * span
    race_thick = 0.24 * span
    hw = 0.5 * width

    # Inner race
    add_annulus_extrusion(
        bm,
        r_inner=r_inner,
        r_outer=r_inner + race_thick,
        z_min=z_center - hw,
        z_max=z_center + hw,
        segments=40,
    )
    # Outer race
    add_annulus_extrusion(
        bm,
        r_inner=r_outer - race_thick,
        r_outer=r_outer,
        z_min=z_center - hw,
        z_max=z_center + hw,
        segments=48,
    )
    # Cage ring
    add_annulus_extrusion(
        bm,
        r_inner=r_mid - 0.32 * r_ball,
        r_outer=r_mid + 0.32 * r_ball,
        z_min=z_center - 0.28 * hw,
        z_max=z_center + 0.28 * hw,
        segments=36,
    )
    # Steel balls
    for i in range(num_balls):
        ang = 2.0 * math.pi * i / num_balls
        bx, by = r_mid * math.cos(ang), r_mid * math.sin(ang)
        bmesh.ops.create_uvsphere(
            bm,
            u_segments=14,
            v_segments=10,
            radius=r_ball,
            matrix=Matrix.Translation((bx, by, z_center)),
        )


# ---------------------------------------------------------------------------
# True 3D Helical Wire Spring & Archimedean Spiral Hairspring
# ---------------------------------------------------------------------------

def add_helical_spring(
    bm: bmesh.types.BMesh,
    coil_radius: float,
    wire_radius: float,
    y_bottom: float,
    y_top: float,
    turns: float = 6.5,
    center_xz: tuple[float, float] = (0.0, 0.0),
    tilt_rad_z: float = 0.0,
    pivot: tuple[float, float, float] = (0.0, 0.0, 0.0),
    steps_per_turn: int = 20,
    wire_segs: int = 8,
) -> None:
    """Sweeps a circular wire cross-section along a helical path around local Y (or tilted)."""
    total_steps = max(12, int(turns * steps_per_turn))
    rings: list[list[bmesh.types.BMVert]] = []
    xf_tilt = (
        Matrix.Translation(pivot)
        @ Matrix.Rotation(tilt_rad_z, 4, "Z")
        @ Matrix.Translation((-pivot[0], -pivot[1], -pivot[2]))
    )

    for s in range(total_steps + 1):
        t = s / total_steps
        theta = 2.0 * math.pi * turns * t
        # Ease pitch at top & bottom ends for realistic ground spring seats
        ease = t
        y = y_bottom + ease * (y_top - y_bottom)
        cx = center_xz[0] + coil_radius * math.cos(theta)
        cz = center_xz[1] + coil_radius * math.sin(theta)
        center = Vector((cx, y, cz))

        tangent = Vector(
            (
                -coil_radius * math.sin(theta) * 2.0 * math.pi * turns,
                (y_top - y_bottom),
                coil_radius * math.cos(theta) * 2.0 * math.pi * turns,
            )
        ).normalized()
        radial = Vector((math.cos(theta), 0.0, math.sin(theta))).normalized()
        binorm = tangent.cross(radial).normalized()

        ring = []
        for k in range(wire_segs):
            phi = 2.0 * math.pi * k / wire_segs
            pt = center + wire_radius * (math.cos(phi) * radial + math.sin(phi) * binorm)
            ring.append(bm.verts.new(xf_tilt @ pt))
        rings.append(ring)

    for s in range(total_steps):
        for k in range(wire_segs):
            m = (k + 1) % wire_segs
            bm.faces.new((rings[s][k], rings[s][m], rings[s + 1][m], rings[s + 1][k]))

    # End caps
    bm.faces.new(list(reversed(rings[0])))
    bm.faces.new(rings[-1])


def add_spiral_hairspring(
    bm: bmesh.types.BMesh,
    r_start: float,
    r_end: float,
    ribbon_thick: float,
    ribbon_height: float,
    z_center: float,
    turns: float = 5.5,
) -> None:
    """Builds a precision horological Archimedean flat spiral hairspring in XY plane."""
    steps = int(turns * 32)
    layers_in_bot = []
    layers_out_bot = []
    layers_in_top = []
    layers_out_top = []
    z0, z1 = z_center - 0.5 * ribbon_height, z_center + 0.5 * ribbon_height

    for s in range(steps + 1):
        t = s / steps
        ang = 2.0 * math.pi * turns * t
        r = r_start + t * (r_end - r_start)
        ca, sa = math.cos(ang), math.sin(ang)
        r_i, r_o = r - 0.5 * ribbon_thick, r + 0.5 * ribbon_thick
        layers_in_bot.append(bm.verts.new((r_i * ca, r_i * sa, z0)))
        layers_out_bot.append(bm.verts.new((r_o * ca, r_o * sa, z0)))
        layers_in_top.append(bm.verts.new((r_i * ca, r_i * sa, z1)))
        layers_out_top.append(bm.verts.new((r_o * ca, r_o * sa, z1)))

    for s in range(steps):
        bm.faces.new((layers_out_bot[s], layers_out_bot[s + 1], layers_out_top[s + 1], layers_out_top[s]))
        bm.faces.new((layers_in_bot[s + 1], layers_in_bot[s], layers_in_top[s], layers_in_top[s + 1]))
        bm.faces.new((layers_in_top[s], layers_out_top[s], layers_out_top[s + 1], layers_in_top[s + 1]))
        bm.faces.new((layers_out_bot[s], layers_in_bot[s], layers_in_bot[s + 1], layers_out_bot[s + 1]))

    bm.faces.new((layers_in_bot[0], layers_out_bot[0], layers_out_top[0], layers_in_top[0]))
    bm.faces.new((layers_out_bot[-1], layers_in_bot[-1], layers_in_top[-1], layers_out_top[-1]))


# ---------------------------------------------------------------------------
# Fasteners: Socket Head Cap Screws
# ---------------------------------------------------------------------------

def add_socket_cap_bolt(
    bm: bmesh.types.BMesh,
    head_radius: float,
    head_height: float,
    shank_radius: float,
    shank_length: float,
    matrix: Matrix,
) -> None:
    """Adds a socket head cap bolt pointing its shank toward -Z from z=0, head toward +Z."""
    # Cylindrical head with hex socket recess
    add_annulus_extrusion(
        bm,
        r_inner=head_radius * 0.52,
        r_outer=head_radius,
        z_min=0.25 * head_height,
        z_max=head_height,
        segments=18,
        matrix=matrix,
    )
    add_annulus_extrusion(
        bm,
        r_inner=0.0,
        r_outer=head_radius,
        z_min=0.0,
        z_max=0.25 * head_height,
        segments=18,
        matrix=matrix,
    )
    # Washer collar + threaded shank
    add_annulus_extrusion(
        bm,
        r_inner=0.0,
        r_outer=head_radius * 1.18,
        z_min=-0.18 * head_height,
        z_max=0.0,
        segments=18,
        matrix=matrix,
    )
    add_annulus_extrusion(
        bm,
        r_inner=0.0,
        r_outer=shank_radius,
        z_min=-shank_length,
        z_max=-0.18 * head_height,
        segments=14,
        matrix=matrix,
    )


# ---------------------------------------------------------------------------
# Collada (.dae) Importer for ROS-Industrial Open CAD Meshes
# ---------------------------------------------------------------------------

def _parse_collada_matrix(text: str) -> Matrix:
    vals = [float(v) for v in text.strip().split()]
    if len(vals) != 16:
        return Matrix.Identity(4)
    return Matrix((vals[0:4], vals[4:8], vals[8:12], vals[12:16]))


def load_ros_collada_dae_into_bmesh(
    bm: bmesh.types.BMesh,
    dae_path: pathlib.Path,
    local_ros_offset: tuple[float, float, float] = (0.0, 0.0, 0.0),
) -> None:
    """
    Parses a COLLADA 1.4/1.5 (.dae) CAD visual file from ROS-Industrial,
    applies internal node transforms & unit meter scale, shifts relative to
    `local_ros_offset`, and maps ROS Z-up `(x, y, z)` -> Three.js Y-up `(x, z, -y)`.
    """
    tree = ET.parse(dae_path)
    root = tree.getroot()
    ns = ""
    if root.tag.startswith("{"):
        ns = root.tag.split("}")[0] + "}"

    unit_el = root.find(f".//{ns}asset/{ns}unit")
    unit_meter = float(unit_el.attrib.get("meter", "1.0")) if unit_el is not None else 1.0

    # Map geometry id -> list of (positions_xyz, triangle_index_triplets)
    geometries: dict[str, list[tuple[list[tuple[float, float, float]], list[tuple[int, int, int]]]]] = {}

    for geom in root.findall(f".//{ns}library_geometries/{ns}geometry"):
        gid = geom.attrib.get("id", "")
        mesh_el = geom.find(f"{ns}mesh")
        if mesh_el is None:
            continue

        sources: dict[str, list[float]] = {}
        for src in mesh_el.findall(f"{ns}source"):
            sid = src.attrib.get("id", "")
            fa = src.find(f"{ns}float_array")
            if fa is not None and fa.text:
                sources[sid] = [float(x) for x in fa.text.split()]

        vert_pos_src: dict[str, str] = {}
        for verts_el in mesh_el.findall(f"{ns}vertices"):
            vid = verts_el.attrib.get("id", "")
            for inp in verts_el.findall(f"{ns}input"):
                if inp.attrib.get("semantic") == "POSITION":
                    vert_pos_src[vid] = inp.attrib.get("source", "").lstrip("#")

        prims = []
        for tag_name in ("triangles", "polylist", "polygons"):
            for prim in mesh_el.findall(f"{ns}{tag_name}"):
                inputs = prim.findall(f"{ns}input")
                if not inputs:
                    continue
                max_offset = max(int(inp.attrib.get("offset", "0")) for inp in inputs)
                stride = max_offset + 1
                pos_offset = 0
                pos_source_id = ""
                for inp in inputs:
                    sem = inp.attrib.get("semantic", "")
                    src_ref = inp.attrib.get("source", "").lstrip("#")
                    if sem == "VERTEX" and src_ref in vert_pos_src:
                        pos_offset = int(inp.attrib.get("offset", "0"))
                        pos_source_id = vert_pos_src[src_ref]
                    elif sem == "POSITION":
                        pos_offset = int(inp.attrib.get("offset", "0"))
                        pos_source_id = src_ref

                raw_floats = sources.get(pos_source_id)
                if not raw_floats:
                    continue
                pts = [
                    (raw_floats[i], raw_floats[i + 1], raw_floats[i + 2])
                    for i in range(0, len(raw_floats) - 2, 3)
                ]

                tris: list[tuple[int, int, int]] = []
                if tag_name == "triangles":
                    p_el = prim.find(f"{ns}p")
                    if p_el is not None and p_el.text:
                        idx = [int(v) for v in p_el.text.split()]
                        n_verts = len(idx) // stride
                        v_indices = [idx[k * stride + pos_offset] for k in range(n_verts)]
                        for t in range(0, len(v_indices) - 2, 3):
                            tris.append((v_indices[t], v_indices[t + 1], v_indices[t + 2]))
                elif tag_name == "polylist":
                    vc_el = prim.find(f"{ns}vcount")
                    p_el = prim.find(f"{ns}p")
                    if vc_el is not None and p_el is not None and vc_el.text and p_el.text:
                        vcounts = [int(v) for v in vc_el.text.split()]
                        idx = [int(v) for v in p_el.text.split()]
                        cursor = 0
                        for vc in vcounts:
                            poly = [idx[(cursor + k) * stride + pos_offset] for k in range(vc)]
                            cursor += vc
                            for k in range(1, vc - 1):
                                tris.append((poly[0], poly[k], poly[k + 1]))
                if tris:
                    prims.append((pts, tris))
        geometries[gid] = prims

    # Traverse visual_scene nodes for instance_geometry transforms
    instances: list[tuple[str, Matrix]] = []

    def walk_node(node_el: ET.Element, parent_mat: Matrix) -> None:
        local_mat = Matrix.Identity(4)
        for child in node_el:
            ctag = child.tag.replace(ns, "")
            if ctag == "matrix" and child.text:
                local_mat = local_mat @ _parse_collada_matrix(child.text)
            elif ctag == "translate" and child.text:
                tx, ty, tz = [float(v) for v in child.text.split()]
                local_mat = local_mat @ Matrix.Translation((tx, ty, tz))
            elif ctag == "scale" and child.text:
                sx, sy, sz = [float(v) for v in child.text.split()]
                local_mat = local_mat @ Matrix.Diagonal((sx, sy, sz, 1.0))
            elif ctag == "rotate" and child.text:
                rx, ry, rz, deg = [float(v) for v in child.text.split()]
                local_mat = local_mat @ Matrix.Rotation(math.radians(deg), 4, Vector((rx, ry, rz)))
        world_mat = parent_mat @ local_mat
        for ig in node_el.findall(f"{ns}instance_geometry"):
            url = ig.attrib.get("url", "").lstrip("#")
            instances.append((url, world_mat))
        for sub in node_el.findall(f"{ns}node"):
            walk_node(sub, world_mat)

    for vs in root.findall(f".//{ns}library_visual_scenes/{ns}visual_scene"):
        for top_node in vs.findall(f"{ns}node"):
            walk_node(top_node, Matrix.Identity(4))

    if not instances:
        for gid in geometries:
            instances.append((gid, Matrix.Identity(4)))

    ox, oy, oz = local_ros_offset
    for gid, xf in instances:
        for pts, tris in geometries.get(gid, []):
            bm_verts = []
            for px, py, pz in pts:
                v_ros = (xf @ Vector((px, py, pz))) * unit_meter
                rx, ry, rz = v_ros.x - ox, v_ros.y - oy, v_ros.z - oz
                # ROS Z-up (X forward, Y left, Z up) -> Three.js Y-up (X right/forward, Y up, Z=-Y_ros)
                bm_verts.append(bm.verts.new((rx, rz, -ry)))
            for i0, i1, i2 in tris:
                if i0 == i1 or i1 == i2 or i0 == i2:
                    continue
                try:
                    bm.faces.new((bm_verts[i0], bm_verts[i1], bm_verts[i2]))
                except ValueError:
                    pass
