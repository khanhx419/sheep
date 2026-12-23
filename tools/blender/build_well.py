# Stylised farm well, built through the live bridge (or headless with --python).
# Chunky bevelled parts, closed meshes, flat-ish colours matching the game palette.
import bpy, math, random
from mathutils import Vector

random.seed(4)
NAME = 'Well'
col = bpy.data.collections.get(NAME) or bpy.data.collections.new(NAME)
if col.name not in bpy.context.scene.collection.children:
    bpy.context.scene.collection.children.link(col)
for o in list(col.objects):
    bpy.data.objects.remove(o, do_unlink=True)

def srgb(h):
    c = [(h >> s & 255) / 255 for s in (16, 8, 0)]
    return [x / 12.92 if x <= .04045 else ((x + .055) / 1.055) ** 2.4 for x in c] + [1]

def mat(name, hexc, rough=.85):
    m = bpy.data.materials.get('W_' + name) or bpy.data.materials.new('W_' + name)
    m.use_nodes = True
    b = m.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = srgb(hexc); b.inputs['Roughness'].default_value = rough
    m.diffuse_color = srgb(hexc)
    return m

M = {k: mat(k, *v) for k, v in {
    'stone': (0x9c968b,), 'stone2': (0x86807a,), 'mortar': (0x5e5850,), 'wood': (0x8a5a33,),
    'wood_dark': (0x5f3c22,), 'roof': (0x8a3f2c,), 'rope': (0xc9ad7a,), 'metal': (0x4a4a4e, .5),
    'water': (0x24506a, .1)}.items()}

def add(obj, m, bevel=.03, segs=2):
    col.objects.link(obj)
    obj.data.materials.append(m)
    if bevel:
        bv = obj.modifiers.new('bevel', 'BEVEL'); bv.width = bevel; bv.segments = segs; bv.limit_method = 'ANGLE'
    for p in obj.data.polygons: p.use_smooth = True
    return obj

def box(name, m, size, loc, rot=(0, 0, 0), bevel=.03):
    bpy.ops.mesh.primitive_cube_add(size=1, location=loc, rotation=rot)
    o = bpy.context.active_object; o.name = name; o.scale = size
    bpy.ops.object.transform_apply(scale=True)
    for c in o.users_collection: c.objects.unlink(o)
    return add(o, m, bevel)

def cyl(name, m, r, depth, loc, rot=(0, 0, 0), verts=16, bevel=.015):
    bpy.ops.mesh.primitive_cylinder_add(radius=r, depth=depth, location=loc, rotation=rot, vertices=verts)
    o = bpy.context.active_object; o.name = name
    for c in o.users_collection: c.objects.unlink(o)
    return add(o, m, bevel)

# Stone ring: two courses of irregular blocks, offset like real masonry.
R, H = .95, .36
for row in range(2):
    n = 13
    for i in range(n):
        a = (i + row * .5) / n * math.tau
        w = math.tau * R / n * .93
        s = Vector((w * random.uniform(.9, 1.0), .34 * random.uniform(.9, 1.1), H * random.uniform(.88, 1.0)))
        loc = (math.cos(a) * R, math.sin(a) * R, H * (row + .5) + .02)
        box(f'Stone{row}_{i}', M['stone' if random.random() > .35 else 'stone2'], s, loc,
            (random.uniform(-.04, .04), random.uniform(-.04, .04), a + math.pi / 2), bevel=.06)
cyl('Mortar', M['mortar'], R - .02, H * 2 - .02, (0, 0, H + .01), verts=32, bevel=0)
cap = cyl('Rim', M['stone2'], R + .2, .12, (0, 0, H * 2 + .08), verts=32, bevel=.04)
hole = cyl('Hole', M['mortar'], R - .24, .3, (0, 0, H * 2 + .08), verts=32, bevel=0)
bo = cap.modifiers.new('hole', 'BOOLEAN'); bo.object = hole; bo.operation = 'DIFFERENCE'
cap.modifiers.move(1, 0); hole.hide_viewport = hole.hide_render = True
cyl('Water', M['water'], R - .22, .02, (0, 0, H * 1.4), verts=32, bevel=0)

# Posts, crossbeam and crank.
TOP = 2.35
for x in (-1.0, 1.0):
    box(f'Post{x:+.0f}', M['wood'], (.16, .16, TOP), (x, 0, TOP / 2 + .02), bevel=.025)
    box(f'Brace{x:+.0f}', M['wood_dark'], (.08, .08, .7), (x * .82, 0, TOP - .45), (0, x * .6, 0), bevel=.015)
cyl('Axle', M['wood_dark'], .09, 2.3, (0, 0, TOP - .5), rot=(0, math.pi / 2, 0), verts=12)
cyl('RopeCoil', M['rope'], .13, .6, (0, 0, TOP - .5), rot=(0, math.pi / 2, 0), verts=16, bevel=.03)
box('CrankArm', M['metal'], (.05, .05, .38), (1.2, 0, TOP - .5 - .15), bevel=.01)
cyl('CrankGrip', M['wood'], .04, .22, (1.3, 0, TOP - .5 - .32), rot=(0, math.pi / 2, 0), verts=10)

# Gable roof with overlapping shingle rows.
pitch = math.radians(32); half = 1.05; ridge = TOP + .52
for side in (-1, 1):
    for k in range(4):
        d = half * (k + .5) / 4
        y = side * d * math.cos(pitch); z = ridge - d * math.sin(pitch) - .03 * k
        box(f'Shingle{side:+d}_{k}', M['roof'], (2.55, half / 4 + .08, .07),
            (0, y, z), (-side * pitch, 0, 0), bevel=.02)
box('Ridge', M['wood_dark'], (2.6, .12, .12), (0, 0, ridge + .04), (math.pi / 4, 0, 0), bevel=.015)
for x in (-1.0, 1.0):
    for side in (-1, 1):
        box(f'Rafter{x:+.0f}{side:+d}', M['wood_dark'], (.1, .1, half * 1.05),
            (x, side * half * .5 * math.cos(pitch), ridge - half * .5 * math.sin(pitch) - .07), (side * (math.pi / 2 - pitch), 0, 0), bevel=0)

# Rope and bucket hanging over the water.
cyl('Rope', M['rope'], .018, .95, (0, 0, TOP - .5 - .5), verts=8, bevel=0)
bucket = cyl('Bucket', M['wood'], .2, .3, (0, 0, TOP - 1.2), verts=14, bevel=.02)
for z in (-.09, .09):
    cyl(f'Hoop{z:+.2f}', M['metal'], .215, .04, (0, 0, TOP - 1.2 + z), verts=14, bevel=0)
bpy.ops.mesh.primitive_torus_add(major_radius=.2, minor_radius=.012, location=(0, 0, TOP - 1.05), rotation=(0, math.pi / 2, 0))
h = bpy.context.active_object; h.name = 'Handle'
for c in h.users_collection: c.objects.unlink(h)
add(h, M['metal'], bevel=0)

print(f'built {len(col.objects)} objects')
