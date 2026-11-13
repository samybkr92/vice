"""Kubo, the Study Grid mascot: a clay owl student with round glasses and a backpack.
Run:  blender-venv/bin/python kubo.py <out_dir> [render]
Writes <out_dir>/kubo.glb (separate wing/eye/pupil nodes for animation) and, with `render`, mood PNGs.
"""
import math
import sys
import os
import bpy
import bmesh
from mathutils import Vector

OUT = sys.argv[1] if len(sys.argv) > 1 else "."
RENDER = "render" in sys.argv[2:]
os.makedirs(OUT, exist_ok=True)

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene


def hexrgb(h):
    h = h.lstrip("#")
    c = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    return tuple(((x / 12.92) if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4) for x in c) + (1.0,)


def mat(name, color, rough=0.62, sss=0.06, metal=0.0, emit=None):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = hexrgb(color)
    b.inputs["Roughness"].default_value = rough
    b.inputs["Metallic"].default_value = metal
    for key in ("Subsurface Weight", "Subsurface"):
        if key in b.inputs:
            b.inputs[key].default_value = sss
            break
    if "Subsurface Radius" in b.inputs:
        b.inputs["Subsurface Radius"].default_value = (0.08, 0.04, 0.03)
    if emit and "Emission Color" in b.inputs:
        b.inputs["Emission Color"].default_value = hexrgb(emit)
        b.inputs["Emission Strength"].default_value = 0.0
    return m


M = {
    "body": mat("clay_body", "#6f55d9", rough=0.74, sss=0.1),
    "body_dark": mat("clay_body_dark", "#5440b3", rough=0.74, sss=0.1),
    "face": mat("clay_face", "#9d8cf2"),
    "belly": mat("clay_belly", "#e3d2ae", rough=0.8),
    "belly_mark": mat("clay_belly_mark", "#b99b6b", rough=0.8),
    "eye": mat("clay_eye", "#fbfaf6", rough=0.35, sss=0.02),
    "pupil": mat("clay_pupil", "#17121f", rough=0.25, sss=0.0),
    "shine": mat("clay_shine", "#ffffff", rough=0.2, sss=0.0),
    "beak": mat("clay_beak", "#ff9a3c"),
    "feet": mat("clay_feet", "#ff8a2a"),
    "glasses": mat("clay_glasses", "#ff4fa3", rough=0.45),
    "pack": mat("clay_pack", "#e9f24a"),
    "pack_dark": mat("clay_pack_dark", "#b9c22c"),
    "pocket": mat("clay_pocket", "#4fd8ff"),
    "pen": mat("clay_pen", "#5cff8a"),
    "pen_cap": mat("clay_pen_cap", "#1c1830"),
}


def active(o):
    for x in bpy.context.view_layer.objects:
        x.select_set(False)
    o.select_set(True)
    bpy.context.view_layer.objects.active = o


def bake(o):
    """Apply all modifiers by replacing the mesh with its evaluated copy."""
    dg = bpy.context.evaluated_depsgraph_get()
    ev = o.evaluated_get(dg)
    me = bpy.data.meshes.new_from_object(ev)
    old = o.data
    o.modifiers.clear()
    o.data = me
    if old.users == 0:
        bpy.data.meshes.remove(old)


def smooth(o):
    for p in o.data.polygons:
        p.use_smooth = True


def sphere(name, loc, scale, m, seg=48, rings=28):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=seg, ring_count=rings, radius=1, location=loc)
    o = bpy.context.active_object
    o.name = name
    o.scale = scale
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    o.data.materials.append(m)
    smooth(o)
    return o


def clayify(o, voxel=0.011, lumps=0.006, tex_scale=0.07, decimate=None):
    r = o.modifiers.new("remesh", "REMESH")
    r.mode = "VOXEL"
    r.voxel_size = voxel
    r.use_smooth_shade = True
    s = o.modifiers.new("smooth", "SMOOTH")
    s.factor = 0.8
    s.iterations = 6
    if lumps:
        t = bpy.data.textures.new(o.name + "_clay", "CLOUDS")
        t.noise_scale = tex_scale
        t.noise_depth = 2
        d = o.modifiers.new("lumps", "DISPLACE")
        d.texture = t
        d.strength = lumps
        d.mid_level = 0.5
    if decimate:
        dc = o.modifiers.new("dec", "DECIMATE")
        dc.ratio = decimate
    bake(o)
    smooth(o)


def keep_half(o, axis=2, below=True, at=None):
    """Delete vertices on one side of the object's centre (local axis), e.g. keep the bottom half of a torus."""
    bm = bmesh.new()
    bm.from_mesh(o.data)
    c = at if at is not None else sum((v.co[axis] for v in bm.verts), 0.0) / len(bm.verts)
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if (v.co[axis] > c + 1e-4 if below else v.co[axis] < c - 1e-4)], context="VERTS")
    bm.to_mesh(o.data)
    bm.free()


def join(objs, name):
    for x in bpy.context.view_layer.objects:
        x.select_set(False)
    for x in objs:
        x.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.join()
    o = bpy.context.active_object
    o.name = name
    return o


def set_origin(o, point):
    cursor = scene.cursor.location.copy()
    scene.cursor.location = point
    active(o)
    bpy.ops.object.origin_set(type="ORIGIN_CURSOR")
    scene.cursor.location = cursor


# ---------------------------------------------------------------- body (one clay blob: body + head + ear tufts)
parts = [
    sphere("b", (0, 0, 0.6), (0.56, 0.5, 0.6), M["body"]),
    sphere("h", (0, -0.02, 1.08), (0.5, 0.45, 0.42), M["body"]),
]
for sx in (-1, 1):
    bpy.ops.mesh.primitive_cone_add(vertices=32, radius1=0.12, radius2=0.02, depth=0.34, location=(sx * 0.33, 0.02, 1.43), rotation=(0, sx * math.radians(-28), 0))
    c = bpy.context.active_object
    c.data.materials.append(M["body"])
    parts.append(c)
body = join(parts, "body")
clayify(body, voxel=0.012, lumps=0.014, tex_scale=0.05, decimate=0.35)

# face disc (lighter heart shape around the eyes) and belly
face = join([
    sphere("fl", (-0.17, -0.31, 1.07), (0.21, 0.12, 0.22), M["face"]),
    sphere("fr", (0.17, -0.31, 1.07), (0.21, 0.12, 0.22), M["face"]),
], "face")
clayify(face, voxel=0.01, lumps=0.003, decimate=0.4)

belly = sphere("belly", (0, -0.36, 0.55), (0.38, 0.17, 0.4), M["belly"])
clayify(belly, voxel=0.01, lumps=0.008, tex_scale=0.05, decimate=0.4)
marks = []
for row, (z, xs) in enumerate([(0.72, (-0.13, 0.0, 0.13)), (0.56, (-0.2, -0.07, 0.07, 0.2)), (0.4, (-0.13, 0.0, 0.13))]):
    for x in xs:
        y = -0.5 - 0.02 * (1 - abs(x) * 3) + (0.03 if row == 1 else 0.0) * (abs(x) > 0.15)
        bpy.ops.mesh.primitive_torus_add(major_radius=0.055, minor_radius=0.017, major_segments=24, minor_segments=8, location=(x, y + 0.01, z), rotation=(math.radians(90), 0, 0))
        t = bpy.context.active_object
        t.scale = (1, 0.6, 1)
        bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
        keep_half(t, axis=2, below=True)
        t.data.materials.append(M["belly_mark"])
        smooth(t)
        marks.append(t)
belly_marks = join(marks, "belly_marks")

# ---------------------------------------------------------------- eyes (white, pupil, shine) as separate nodes for blinking/looking
eyes = {}
for side, sx in (("L", -1), ("R", 1)):
    e = sphere(f"eye_{side}", (sx * 0.17, -0.38, 1.08), (0.135, 0.07, 0.145), M["eye"], seg=40, rings=24)
    set_origin(e, Vector((sx * 0.17, -0.38, 1.08)))
    p = sphere(f"pupil_{side}", (sx * 0.16, -0.445, 1.07), (0.068, 0.03, 0.072), M["pupil"], seg=32, rings=18)
    set_origin(p, Vector((sx * 0.16, -0.445, 1.07)))
    s = sphere(f"shine_{side}", (sx * 0.16 - 0.025, -0.47, 1.1), (0.02, 0.01, 0.02), M["shine"], seg=16, rings=10)
    s.parent = p
    s.matrix_parent_inverse = p.matrix_world.inverted()
    p.parent = e
    p.matrix_parent_inverse = e.matrix_world.inverted()
    eyes[side] = e

# glasses: two rings, a bridge and arms going back to the head
gl = []
for sx in (-1, 1):
    bpy.ops.mesh.primitive_torus_add(major_radius=0.175, minor_radius=0.026, major_segments=48, minor_segments=12, location=(sx * 0.18, -0.465, 1.085), rotation=(math.radians(90), 0, 0))
    gl.append(bpy.context.active_object)
    bpy.ops.mesh.primitive_cylinder_add(vertices=12, radius=0.018, depth=0.42, location=(sx * 0.37, -0.25, 1.11), rotation=(math.radians(90), 0, sx * math.radians(-12)))
    gl.append(bpy.context.active_object)
bpy.ops.mesh.primitive_torus_add(major_radius=0.06, minor_radius=0.02, major_segments=24, minor_segments=10, location=(0, -0.48, 1.12), rotation=(math.radians(90), 0, 0))
br = bpy.context.active_object
bpy.ops.object.transform_apply(location=False, rotation=True, scale=False)
keep_half(br, axis=2, below=False)
gl.append(br)
for o in gl:
    o.data.materials.clear()
    o.data.materials.append(M["glasses"])
    smooth(o)
glasses = join(gl, "glasses")
# keep only the top half of the bridge ring
bev = glasses.modifiers.new("bev", "BEVEL")
bev.width = 0.004
bake(glasses)
smooth(glasses)

# beak
bpy.ops.mesh.primitive_cone_add(vertices=32, radius1=0.09, radius2=0.0, depth=0.21, location=(0, -0.5, 0.87), rotation=(math.radians(118), 0, 0))
beak = bpy.context.active_object
beak.name = "beak"
beak.scale = (1.0, 0.8, 1.0)
bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
beak.data.materials.append(M["beak"])
clayify(beak, voxel=0.006, lumps=0.0015)

# feet: three toes each
toes = []
for sx in (-1, 1):
    for k in (-1, 0, 1):
        bpy.ops.mesh.primitive_uv_sphere_add(segments=20, ring_count=12, radius=1, location=(sx * 0.17 + k * 0.055, -0.27 - (0.03 if k == 0 else 0.0), 0.035))
        t = bpy.context.active_object
        t.scale = (0.035, 0.085, 0.035)
        t.rotation_euler = (0, 0, k * math.radians(-18))
        bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
        t.data.materials.append(M["feet"])
        toes.append(t)
feet = join(toes, "feet")
clayify(feet, voxel=0.008, lumps=0.002)

# wings: separate nodes pivoting at the shoulders
wings = {}
for side, sx in (("L", -1), ("R", 1)):
    w = sphere(f"wing_{side}", (sx * 0.52, -0.02, 0.56), (0.12, 0.27, 0.36), M["body_dark"])
    w.rotation_euler = (math.radians(-6), sx * math.radians(14), 0)
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=False)
    clayify(w, voxel=0.01, lumps=0.004, decimate=0.45)
    set_origin(w, Vector((sx * 0.47, -0.02, 0.86)))
    wings[side] = w

# backpack (behind) and straps (visible from the front over the shoulders)
bpy.ops.mesh.primitive_cube_add(size=1, location=(0, 0.47, 0.66))
pack = bpy.context.active_object
pack.name = "backpack"
pack.scale = (0.66, 0.26, 0.66)
bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
bv = pack.modifiers.new("bevel", "BEVEL"); bv.width = 0.11; bv.segments = 6
ss = pack.modifiers.new("sub", "SUBSURF"); ss.levels = 2
pack.data.materials.append(M["pack"])
bake(pack)
clayify(pack, voxel=0.012, lumps=0.005, decimate=0.5)
bpy.ops.mesh.primitive_cube_add(size=1, location=(0, 0.62, 0.55))
pocket = bpy.context.active_object
pocket.name = "pocket"
pocket.scale = (0.42, 0.08, 0.3)
bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
bv = pocket.modifiers.new("bevel", "BEVEL"); bv.width = 0.05; bv.segments = 4
ss = pocket.modifiers.new("sub", "SUBSURF"); ss.levels = 2
pocket.data.materials.append(M["pocket"])
bake(pocket)
clayify(pocket, voxel=0.01, lumps=0.003)
straps = []
for sx in (-1, 1):
    bpy.ops.mesh.primitive_torus_add(major_radius=0.36, minor_radius=0.032, major_segments=48, minor_segments=10, location=(sx * 0.33, 0.02, 0.75), rotation=(0, math.radians(90), 0))
    t = bpy.context.active_object
    t.scale = (1, 1.35, 1.05)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    t.data.materials.append(M["pack_dark"])
    smooth(t)
    straps.append(t)
strap = join(straps, "straps")
# straps: keep the parts outside the body only (shrinkwrap-free trick: they mostly hide inside the clay)

# highlighter pen prop (hidden by default; the film shows it in Kubo's wing)
bpy.ops.mesh.primitive_cylinder_add(vertices=24, radius=0.045, depth=0.36, location=(0, 0, 0.18))
pen = bpy.context.active_object
pen.name = "pen"
pen.data.materials.append(M["pen"])
bv = pen.modifiers.new("bevel", "BEVEL"); bv.width = 0.02; bv.segments = 3
bake(pen)
smooth(pen)
bpy.ops.mesh.primitive_cylinder_add(vertices=24, radius=0.048, depth=0.13, location=(0, 0, 0.42))
cap = bpy.context.active_object
cap.data.materials.append(M["pen_cap"])
bv = cap.modifiers.new("bevel", "BEVEL"); bv.width = 0.02; bv.segments = 3
bake(cap)
smooth(cap)
pen = join([pen, cap], "pen")
set_origin(pen, Vector((0, 0, 0)))
pen.location = (0.62, -0.25, 0.42)
pen.rotation_euler = (math.radians(-60), math.radians(20), 0)

# pencil tucked behind the right ear tuft
bpy.ops.mesh.primitive_cylinder_add(vertices=6, radius=0.03, depth=0.5, location=(0, 0, 0))
pc = bpy.context.active_object
pc.data.materials.append(mat("pencil", "#ffc83a", rough=0.6))
bpy.ops.mesh.primitive_cone_add(vertices=6, radius1=0.03, radius2=0.0, depth=0.08, location=(0, 0, 0.29))
tip = bpy.context.active_object
tip.data.materials.append(mat("pencil_wood", "#f0c79a", rough=0.8))
bpy.ops.mesh.primitive_cylinder_add(vertices=12, radius=0.031, depth=0.06, location=(0, 0, -0.27))
rub = bpy.context.active_object
rub.data.materials.append(mat("pencil_rubber", "#ff7aa8", rough=0.7))
pencil = join([pc, tip, rub], "pencil")
pencil.location = (0.36, 0.05, 1.28)
pencil.rotation_euler = (math.radians(15), math.radians(62), math.radians(-10))

# ---------------------------------------------------------------- hierarchy
bpy.ops.object.empty_add(type="PLAIN_AXES", location=(0, 0, 0))
root = bpy.context.active_object
root.name = "Kubo"
for o in (body, face, belly, belly_marks, glasses, beak, feet, pack, pocket, strap, pen, pencil, eyes["L"], eyes["R"], wings["L"], wings["R"]):
    o.parent = root
    o.matrix_parent_inverse = root.matrix_world.inverted()
pen.parent = wings["R"]
pen.matrix_parent_inverse = wings["R"].matrix_world.inverted()

TARGET = {"body": 15000, "belly": 4500, "face": 3000, "backpack": 4000, "wing_L": 3500, "wing_R": 3500, "pocket": 1800, "beak": 900, "feet": 1500}
for o in [x for x in bpy.data.objects if x.type == "MESH"]:
    n = sum(len(p.vertices) - 2 for p in o.data.polygons)
    t = TARGET.get(o.name)
    if t and n > t:
        d = o.modifiers.new("lod", "DECIMATE")
        d.ratio = t / n
        bake(o)
        smooth(o)
tris = sum(sum(len(p.vertices) - 2 for p in o.data.polygons) for o in bpy.data.objects if o.type == "MESH")
print("triangles:", tris)

# ---------------------------------------------------------------- export GLB
for x in bpy.context.view_layer.objects:
    x.select_set(x.name == "Kubo" or x.parent is not None)
bpy.ops.export_scene.gltf(filepath=os.path.join(OUT, "kubo-raw.glb"), export_format="GLB", use_selection=False, export_apply=True, export_yup=True, export_materials="EXPORT")
bpy.ops.export_scene.gltf(filepath=os.path.join(OUT, "kubo.glb"), export_format="GLB", use_selection=False, export_apply=True, export_yup=True, export_materials="EXPORT",
                          export_draco_mesh_compression_enable=True, export_draco_mesh_compression_level=7, export_draco_position_quantization=13, export_draco_normal_quantization=9)
print("exported", os.path.join(OUT, "kubo-raw.glb"))

if not RENDER:
    sys.exit(0)

# ---------------------------------------------------------------- mood renders for the app (transparent PNGs)
scene.render.engine = "CYCLES"
scene.cycles.device = "CPU"
scene.cycles.samples = int(os.environ.get("SAMPLES", "64"))
scene.cycles.use_denoising = True
scene.render.film_transparent = True
scene.render.resolution_x = scene.render.resolution_y = 640
scene.view_settings.view_transform = "Standard"
scene.view_settings.look = "None"
world = bpy.data.worlds.new("w")
world.use_nodes = True
world.node_tree.nodes["Background"].inputs[0].default_value = (0.22, 0.2, 0.3, 1)
world.node_tree.nodes["Background"].inputs[1].default_value = 0.6
scene.world = world


def light(name, kind, loc, energy, color=(1, 1, 1), size=1.0):
    d = bpy.data.lights.new(name, kind)
    d.energy = energy
    d.color = color
    if hasattr(d, "size"):
        d.size = size
    o = bpy.data.objects.new(name, d)
    o.location = loc
    scene.collection.objects.link(o)
    o.rotation_euler = (Vector((0, 0, 0.75)) - Vector(loc)).to_track_quat("-Z", "Y").to_euler()
    return o


light("key", "AREA", (-1.8, -2.6, 2.6), 300, (1.0, 0.96, 0.9), 2.0)
light("fill", "AREA", (2.4, -1.6, 1.2), 140, (0.85, 0.9, 1.0), 2.5)
light("rim", "AREA", (1.2, 2.4, 2.2), 380, (1.0, 0.45, 0.75), 1.5)

cam_d = bpy.data.cameras.new("cam")
cam_d.lens = 58
cam = bpy.data.objects.new("cam", cam_d)
scene.collection.objects.link(cam)
cam.location = (1.15, -3.7, 1.55)
cam.rotation_euler = (Vector((0, 0, 0.78)) - cam.location).to_track_quat("-Z", "Y").to_euler()
scene.camera = cam


def pose(mood):
    wings["L"].rotation_euler = (0, 0, 0)
    wings["R"].rotation_euler = (0, 0, 0)
    for s in "LR":
        eyes[s].scale = (1, 1, 1)
        p = eyes[s].children[0]
        p.location = p.location  # keep
    pen.hide_render = True
    root.rotation_euler = (0, 0, math.radians(-8))
    pup = {s: eyes[s].children[0] for s in "LR"}
    base = {s: pup[s].matrix_parent_inverse.copy() for s in "LR"}
    for s in "LR":
        pup[s].delta_location = (0, 0, 0)
    if mood == "wave":
        wings["R"].rotation_euler = (math.radians(-20), math.radians(-150), math.radians(-10))
    elif mood == "cheer":
        wings["L"].rotation_euler = (math.radians(-15), math.radians(155), math.radians(10))
        wings["R"].rotation_euler = (math.radians(-15), math.radians(-155), math.radians(-10))
        for s in "LR":
            eyes[s].scale = (1, 1, 0.18)
    elif mood == "think":
        wings["R"].rotation_euler = (math.radians(-115), math.radians(-25), math.radians(40))
        for s in "LR":
            pup[s].delta_location = (0.02, 0, 0.045)
    elif mood == "wow":
        for s in "LR":
            eyes[s].scale = (1.15, 1, 1.15)
            pup[s].delta_location = (0, -0.005, 0)
    elif mood == "study":
        pen.hide_render = False
        wings["R"].rotation_euler = (0, math.radians(-55), 0)
        for s in "LR":
            pup[s].delta_location = (0.0, 0, -0.04)
    elif mood == "sleepy":
        for s in "LR":
            eyes[s].scale = (1, 1, 0.12)
        root.rotation_euler = (0, math.radians(8), math.radians(-8))


for mood in os.environ.get("MOODS", "happy,wave,cheer,think,wow,study,sleepy").split(","):
    pose(mood)
    scene.render.filepath = os.path.join(OUT, f"kubo-{mood}.png")
    bpy.ops.render.render(write_still=True)
    print("rendered", mood)
