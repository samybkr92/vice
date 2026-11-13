"""Study Grid film props and textures (Blender, headless).
Run:  python props.blender.py <out_dir>        (python = a venv with `pip install bpy`)
Writes props.glb (named nodes: lamp, mug, hl_yellow, hl_pink, hl_green, hl_blue, pin, books, pencil)
and baked textures cork.png, wood.png, kraft.png (procedural shaders rendered to images).
"""
import math
import os
import sys
import bpy
from mathutils import Vector

OUT = sys.argv[1] if len(sys.argv) > 1 else "."
os.makedirs(OUT, exist_ok=True)
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene


def lin(h):
    h = h.lstrip("#")
    c = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    return tuple(((x / 12.92) if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4) for x in c) + (1.0,)


def mat(name, color, rough=0.6, metal=0.0, emit=0.0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = lin(color)
    b.inputs["Roughness"].default_value = rough
    b.inputs["Metallic"].default_value = metal
    if emit:
        b.inputs["Emission Color"].default_value = lin(color)
        b.inputs["Emission Strength"].default_value = emit
    return m


def smooth(o):
    for p in o.data.polygons:
        p.use_smooth = True


def bake(o):
    dg = bpy.context.evaluated_depsgraph_get()
    me = bpy.data.meshes.new_from_object(o.evaluated_get(dg))
    o.modifiers.clear()
    o.data = me


def bevel(o, w, seg=3):
    m = o.modifiers.new("bev", "BEVEL")
    m.width = w
    m.segments = seg
    m.limit_method = "ANGLE"
    bake(o)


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


def cyl(r, d, loc, m, rot=(0, 0, 0), v=32):
    bpy.ops.mesh.primitive_cylinder_add(vertices=v, radius=r, depth=d, location=loc, rotation=rot)
    o = bpy.context.active_object
    o.data.materials.append(m)
    return o


def box(size, loc, m, rot=(0, 0, 0)):
    bpy.ops.mesh.primitive_cube_add(size=1, location=loc, rotation=rot)
    o = bpy.context.active_object
    o.scale = size
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    o.data.materials.append(m)
    return o


objs = []

# ---------------------------------------------------------------- desk lamp (pivot at base)
lamp_m = mat("lamp_metal", "#23202c", rough=0.38, metal=0.6)
lamp_in = mat("lamp_inner", "#f6efe0", rough=0.5)
bulb = mat("lamp_bulb", "#fff1c8", rough=0.3, emit=6.0)
parts = [cyl(0.32, 0.06, (0, 0, 0.03), lamp_m, v=48)]
a1 = cyl(0.03, 1.1, (0, 0, 0), lamp_m)
a1.location = (0.18, 0, 0.52); a1.rotation_euler = (0, math.radians(20), 0)
a2 = cyl(0.03, 0.9, (0, 0, 0), lamp_m)
a2.location = (0.0, 0, 1.25); a2.rotation_euler = (0, math.radians(-75), 0)
j = bpy.ops.mesh.primitive_uv_sphere_add(radius=0.06, location=(0.36, 0, 1.03)); jj = bpy.context.active_object; jj.data.materials.append(lamp_m)
bpy.ops.mesh.primitive_cone_add(vertices=48, radius1=0.28, radius2=0.08, depth=0.36, location=(-0.42, 0, 1.25), rotation=(0, math.radians(-120), 0))
shade = bpy.context.active_object; shade.data.materials.append(lamp_m)
sol = shade.modifiers.new("sol", "SOLIDIFY"); sol.thickness = 0.015
bake(shade)
bpy.ops.mesh.primitive_uv_sphere_add(radius=0.09, location=(-0.5, 0, 1.18)); b = bpy.context.active_object; b.data.materials.append(bulb)
parts += [a1, a2, jj, shade]
lamp = join(parts, "lamp")
smooth(lamp)
bpy.ops.object.shade_auto_smooth() if hasattr(bpy.ops.object, "shade_auto_smooth") else None
b.name = "lamp_bulb"
b.parent = lamp
objs += [lamp]

# ---------------------------------------------------------------- coffee mug with coffee
mug_m = mat("mug", "#ff4fa3", rough=0.35)
mug_in = mat("mug_in", "#f3ede0", rough=0.4)
coffee = mat("coffee", "#2a160c", rough=0.15)
bpy.ops.mesh.primitive_cylinder_add(vertices=48, radius=0.22, depth=0.42, location=(0, 0, 0.21))
mug = bpy.context.active_object
bm = bpy.context.active_object
# hollow it: delete the top face and solidify
import bmesh
bmm = bmesh.new(); bmm.from_mesh(mug.data)
top = [f for f in bmm.faces if f.normal.z > 0.9]
bmesh.ops.delete(bmm, geom=top, context="FACES")
bmm.to_mesh(mug.data); bmm.free()
mug.data.materials.append(mug_m)
s = mug.modifiers.new("sol", "SOLIDIFY"); s.thickness = 0.025
bev = mug.modifiers.new("bev", "BEVEL"); bev.width = 0.01; bev.segments = 2
bake(mug)
bpy.ops.mesh.primitive_torus_add(major_radius=0.11, minor_radius=0.03, location=(0.23, 0, 0.22), rotation=(math.radians(90), 0, 0))
h = bpy.context.active_object; h.data.materials.append(mug_m)
cyl(0.2, 0.01, (0, 0, 0.34), coffee, v=48)
cf = bpy.context.active_object
mug = join([mug, h, cf], "mug")
smooth(mug)
objs.append(mug)

# ---------------------------------------------------------------- highlighters (chunky, chisel tip)
for name, col in (("hl_yellow", "#f7ff4a"), ("hl_pink", "#ff4fa3"), ("hl_green", "#5cff8a"), ("hl_blue", "#4fd8ff")):
    body_m = mat(name + "_body", col, rough=0.45)
    cap_m = mat(name + "_cap", col, rough=0.3)
    ink = mat(name + "_tip", col, rough=0.6, emit=1.5)
    bd = box((0.16, 0.11, 0.62), (0, 0, 0.31), body_m)
    bevel(bd, 0.04, 4)
    cp = box((0.17, 0.12, 0.2), (0, 0, 0.7), cap_m)
    bevel(cp, 0.05, 4)
    clip = box((0.03, 0.03, 0.17), (0, 0.07, 0.66), cap_m)
    tip = box((0.08, 0.05, 0.06), (0, 0, 0.82), ink)
    hl = join([bd, cp, clip, tip], name)
    smooth(hl)
    objs.append(hl)

# ---------------------------------------------------------------- push pin
pin_m = mat("pin_head", "#e63a2e", rough=0.3)
steel = mat("pin_steel", "#c9c9d2", rough=0.25, metal=1.0)
p1 = cyl(0.07, 0.05, (0, 0, 0.2), pin_m)
bevel(p1, 0.02, 3)
p2 = cyl(0.04, 0.12, (0, 0, 0.12), pin_m)
p3 = cyl(0.085, 0.03, (0, 0, 0.055), pin_m)
bevel(p3, 0.012, 2)
p4 = cyl(0.008, 0.1, (0, 0, -0.01), steel, v=8)
pin = join([p1, p2, p3, p4], "pin")
smooth(pin)
objs.append(pin)

# ---------------------------------------------------------------- stack of three books (Kubo sits on it)
books = []
for i, (w, d, h, col, rot) in enumerate(((1.4, 1.0, 0.18, "#4fd8ff", 4), (1.3, 0.95, 0.16, "#ff9a3c", -6), (1.2, 0.9, 0.2, "#5cff8a", 10))):
    z = sum(x[2] for x in ((1.4, 1.0, 0.18), (1.3, 0.95, 0.16), (1.2, 0.9, 0.2))[:i]) + h / 2
    cover = mat(f"book{i}", col, rough=0.55)
    pages = mat(f"pages{i}", "#efe6d2", rough=0.9)
    c = box((w, d, h), (0, 0, z), cover, rot=(0, 0, math.radians(rot)))
    bevel(c, 0.02, 2)
    pg = box((w - 0.06, d - 0.04, h - 0.05), (0.04 * math.cos(math.radians(rot)), 0.04 * math.sin(math.radians(rot)), z), pages, rot=(0, 0, math.radians(rot)))
    books += [c, pg]
bk = join(books, "books")
objs.append(bk)

# ---------------------------------------------------------------- pencil
pc = cyl(0.035, 0.9, (0, 0, 0.45), mat("pencil_body", "#ffc83a", 0.6), v=6)
bpy.ops.mesh.primitive_cone_add(vertices=6, radius1=0.035, radius2=0.004, depth=0.12, location=(0, 0, 0.96))
tp = bpy.context.active_object; tp.data.materials.append(mat("pencil_wood", "#f0c79a", 0.8))
rb = cyl(0.036, 0.08, (0, 0, -0.03), mat("pencil_rubber", "#ff7aa8", 0.7), v=12)
pencil = join([pc, tp, rb], "pencil")
objs.append(pencil)

# spread them out (the film positions each node itself)
for i, o in enumerate(objs):
    o.location = (i * 2.0, 0, 0)

for x in bpy.context.view_layer.objects:
    x.select_set(True)
bpy.ops.export_scene.gltf(filepath=os.path.join(OUT, "props.glb"), export_format="GLB", export_apply=True, export_yup=True)
print("exported props.glb")

# ---------------------------------------------------------------- baked textures: render a procedural plane with an ortho camera
for o in list(bpy.data.objects):
    bpy.data.objects.remove(o, do_unlink=True)

scene.render.engine = "CYCLES"
scene.cycles.samples = 8
scene.cycles.use_denoising = False
scene.view_settings.view_transform = "Standard"
scene.render.film_transparent = False
cam_d = bpy.data.cameras.new("c")
cam_d.type = "ORTHO"
cam = bpy.data.objects.new("c", cam_d)
scene.collection.objects.link(cam)
scene.camera = cam
bpy.ops.mesh.primitive_plane_add(size=2, location=(0, 0, 0))
plane = bpy.context.active_object


def emission_material(build):
    m = bpy.data.materials.new("tex")
    m.use_nodes = True
    nt = m.node_tree
    for n in list(nt.nodes):
        nt.nodes.remove(n)
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    em = nt.nodes.new("ShaderNodeEmission")
    nt.links.new(em.outputs[0], out.inputs[0])
    tc = nt.nodes.new("ShaderNodeTexCoord")
    col = build(nt, tc)
    nt.links.new(col, em.inputs["Color"])
    return m


def ramp(nt, fac, stops):
    r = nt.nodes.new("ShaderNodeValToRGB")
    r.color_ramp.elements[0].position = stops[0][0]
    r.color_ramp.elements[0].color = lin(stops[0][1])
    r.color_ramp.elements[1].position = stops[-1][0]
    r.color_ramp.elements[1].color = lin(stops[-1][1])
    for pos, c in stops[1:-1]:
        e = r.color_ramp.elements.new(pos)
        e.color = lin(c)
    nt.links.new(fac, r.inputs[0])
    return r.outputs[0]


def noise(nt, vec, scale, detail=6, rough=0.6, dim="3D"):
    n = nt.nodes.new("ShaderNodeTexNoise")
    n.inputs["Scale"].default_value = scale
    n.inputs["Detail"].default_value = detail
    n.inputs["Roughness"].default_value = rough
    nt.links.new(vec, n.inputs["Vector"])
    return n


def cork(nt, tc):
    v = nt.nodes.new("ShaderNodeTexVoronoi")
    v.inputs["Scale"].default_value = 90
    nt.links.new(tc.outputs["Object"], v.inputs["Vector"])
    n = noise(nt, tc.outputs["Object"], 40, 8, 0.7)
    mixn = nt.nodes.new("ShaderNodeMix")
    mixn.data_type = "FLOAT"
    mixn.inputs["Factor"].default_value = 0.5
    nt.links.new(v.outputs["Distance"], mixn.inputs[2])
    nt.links.new(n.outputs["Fac"], mixn.inputs[3])
    return ramp(nt, mixn.outputs[0], [(0.15, "#4a2c17"), (0.4, "#8a5a33"), (0.6, "#b07a48"), (0.85, "#d6a46a")])


def wood(nt, tc):
    mp = nt.nodes.new("ShaderNodeMapping")
    mp.inputs["Scale"].default_value = (0.35, 1.0, 1.0)
    nt.links.new(tc.outputs["Object"], mp.inputs["Vector"])
    w = nt.nodes.new("ShaderNodeTexWave")
    w.wave_type = "BANDS"
    w.bands_direction = "Y"
    w.inputs["Scale"].default_value = 4.0
    w.inputs["Distortion"].default_value = 5.0
    w.inputs["Detail"].default_value = 8
    nt.links.new(mp.outputs[0], w.inputs["Vector"])
    bands = ramp(nt, w.outputs["Fac"], [(0.0, "#1a100b"), (0.5, "#33211a"), (1.0, "#4b3123")])
    mf = nt.nodes.new("ShaderNodeMapping")
    mf.inputs["Scale"].default_value = (1.5, 60.0, 1.0)
    nt.links.new(tc.outputs["Object"], mf.inputs["Vector"])
    f = noise(nt, mf.outputs[0], 3.0, 8, 0.7)
    fib = ramp(nt, f.outputs["Fac"], [(0.35, "#8a8a8a"), (0.65, "#ffffff")])
    mx = nt.nodes.new("ShaderNodeMix")
    mx.data_type = "RGBA"
    mx.blend_type = "MULTIPLY"
    mx.inputs["Factor"].default_value = 0.85
    nt.links.new(bands, mx.inputs[6])
    nt.links.new(fib, mx.inputs[7])
    return mx.outputs[2]


def kraft(nt, tc):
    n = noise(nt, tc.outputs["Object"], 160, 10, 0.75)
    return ramp(nt, n.outputs["Fac"], [(0.3, "#9f7a52"), (0.5, "#bd966a"), (0.7, "#d1ad80")])


for name, fn, (w, h) in (("cork", cork, (2048, 1024)), ("wood", wood, (2048, 1024)), ("kraft", kraft, (1024, 1024))):
    plane.data.materials.clear()
    plane.data.materials.append(emission_material(fn))
    plane.scale = (w / h, 1, 1)
    cam.location = (0, 0, 5)
    cam.rotation_euler = (0, 0, 0)
    cam_d.ortho_scale = 2 * w / h
    scene.render.resolution_x, scene.render.resolution_y = w, h
    scene.render.filepath = os.path.join(OUT, f"{name}.png")
    bpy.ops.render.render(write_still=True)
    print("baked", name)
