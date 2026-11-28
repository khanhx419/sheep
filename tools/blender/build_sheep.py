"""Build the rigged, animated sheep used by the game.

Run headless (no Blender UI needed):
  "C:/Program Files/Blender Foundation/Blender 5.3/blender.exe" --background --factory-startup \
      --python tools/blender/build_sheep.py -- --out public/assets/models/sheep.glb --preview <png>

The wool is one metaball surface (body, neck, topknot and tail merge), so no
gaps open at the joints. Parts are rigidly skinned to a small armature and the
clip names (Idle, Walk, Graze, Startle) are what the game's AnimationMixer plays.
Blender axes: Z up, the sheep faces -Y (the glTF exporter turns that into +Z).
"""
import bpy, bmesh, math, sys, os
from mathutils import Vector, Matrix

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
def arg(name, default=None):
    return argv[argv.index(name) + 1] if name in argv else default
OUT = os.path.abspath(arg('--out', 'public/assets/models/sheep.glb'))
PREVIEW = arg('--preview')

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
col = scene.collection

def lin(hexcolor):
    c = [(hexcolor >> s & 255) / 255 for s in (16, 8, 0)]
    return [x / 12.92 if x <= .04045 else ((x + .055) / 1.055) ** 2.4 for x in c] + [1]

def material(name, hexcolor, rough=.85, sheen=0.0):
    m = bpy.data.materials.new(name); m.use_nodes = True
    b = m.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = lin(hexcolor); b.inputs['Roughness'].default_value = rough
    if sheen and 'Sheen Weight' in b.inputs: b.inputs['Sheen Weight'].default_value = sheen
    return m

M = {
    'wool': material('Wool', 0xf3e6cb, .95, .6), 'face': material('Face', 0x6a554a, .75),
    'muzzle': material('Muzzle', 0xa88c76, .75), 'nose': material('Nose', 0x3e3534, .5),
    'leg': material('Leg', 0x5c4636, .8), 'hoof': material('Hoof', 0x34302b, .45),
    'ear': material('Ear', 0x86705f, .8), 'inner': material('EarInner', 0xd6a598, .7),
    'eyewhite': material('EyeWhite', 0xfff6e6, .25), 'iris': material('Iris', 0x2f3430, .2),
    'shine': material('Shine', 0xffffff, .05),
}

def link(obj):
    col.objects.link(obj); return obj

def bake_mesh(obj):
    """Apply modifiers without operators by evaluating the object."""
    deps = bpy.context.evaluated_depsgraph_get()
    mesh = bpy.data.meshes.new_from_object(obj.evaluated_get(deps))
    out = link(bpy.data.objects.new(obj.name, mesh)); out.matrix_world = obj.matrix_world.copy()
    bpy.data.objects.remove(obj); return out

def ellipsoid(name, mat, loc, scale, segments=24, rings=16, rot=(0, 0, 0)):
    mesh = bpy.data.meshes.new(name); bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=segments, v_segments=rings, radius=1)
    bm.to_mesh(mesh); bm.free()
    obj = link(bpy.data.objects.new(name, mesh))
    obj.location = loc; obj.scale = scale; obj.rotation_euler = rot
    mesh.materials.append(mat)
    for p in mesh.polygons: p.use_smooth = True
    return obj

def tapered(name, mat, bottom, top, r0, r1, segments=14):
    mesh = bpy.data.meshes.new(name); bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, segments=segments, radius1=r0, radius2=r1, depth=(Vector(top) - Vector(bottom)).length)
    bm.to_mesh(mesh); bm.free()
    obj = link(bpy.data.objects.new(name, mesh)); obj.location = (Vector(bottom) + Vector(top)) / 2
    mesh.materials.append(mat)
    for p in mesh.polygons: p.use_smooth = len(p.vertices) == 4
    return obj

# ---------------------------------------------------------------- wool
# Many small curls on an ellipsoid shell read as fleece instead of dough.
mb = bpy.data.metaballs.new('WoolBall'); mb.resolution = .032; mb.render_resolution = .032; mb.threshold = .6
wool_obj = link(bpy.data.objects.new('Wool', mb))
def puff(x, y, z, r, stiff=2.4):
    e = mb.elements.new(type='BALL'); e.co = (x, y, z); e.radius = r; e.stiffness = stiff
CORE = Vector((0, .04, .95)); AX = Vector((.5, .74, .46))
core = mb.elements.new(type='ELLIPSOID'); core.co = CORE; core.radius = .5; core.size_x, core.size_y, core.size_z = AX.x * 1.2, AX.y * 1.2, AX.z * 1.2
N = 190; golden = math.pi * (3 - math.sqrt(5))
for i in range(N):
    zc = 1 - 2 * (i + .5) / N; r = math.sqrt(1 - zc * zc); a = i * golden
    d = Vector((math.cos(a) * r, math.sin(a) * r, zc))
    p = CORE + Vector((d.x * AX.x, d.y * AX.y, d.z * AX.z))
    puff(p.x, p.y, p.z, .19 + .035 * math.sin(i * 12.9898), 3.2)
for x in (.34, -.34):                          # fleece "trousers" over the hips/shoulders
    for y in (-.46, .46): puff(x, y, .56, .21)
puff(0, -.6, 1.1, .3); puff(.16, -.55, 1.22, .2); puff(-.16, -.55, 1.22, .2)          # neck ruff
for i, (x, y, z, r) in enumerate([(0, -.78, 1.56, .14), (.11, -.73, 1.53, .12), (-.11, -.73, 1.53, .12), (.05, -.85, 1.5, .1), (-.05, -.85, 1.5, .1), (0, -.68, 1.6, .12)]):
    puff(x, y, z, r, 2.8)                       # curly topknot
puff(0, .86, 1.0, .19, 2.8); puff(0, .95, .9, .13, 2.8)                                # tail
wool = bake_mesh(wool_obj)
dec = wool.modifiers.new('dec', 'DECIMATE'); dec.ratio = .3
wool = bake_mesh(wool)
# Fake ambient occlusion in vertex colours: curl tops bright, crevices darker.
wc = [(0xf3e9d2 >> s & 255) / 255 for s in (16, 8, 0)]
wc = [x / 12.92 if x <= .04045 else ((x + .055) / 1.055) ** 2.4 for x in wc]
attr = wool.data.color_attributes.new('Col', 'FLOAT_COLOR', 'POINT')
for v in wool.data.vertices:
    q = wool.matrix_world @ v.co - CORE
    rn = math.sqrt((q.x / AX.x) ** 2 + (q.y / AX.y) ** 2 + (q.z / AX.z) ** 2)
    t = max(0, min(1, (rn - 1.02) / .3)); ao = .5 + .5 * t * t * (3 - 2 * t)
    ao *= .9 + .1 * max(0, min(1, (q.z + .4) / .8))   # belly a touch darker
    attr.data[v.index].color = (wc[0] * ao, wc[1] * ao, wc[2] * ao, 1)
wm = bpy.data.materials.new('Wool'); wm.use_nodes = True
nodes = wm.node_tree.nodes; bsdf = nodes['Principled BSDF']; ca = nodes.new('ShaderNodeVertexColor'); ca.layer_name = 'Col'
wm.node_tree.links.new(ca.outputs['Color'], bsdf.inputs['Base Color']); bsdf.inputs['Roughness'].default_value = .95
if 'Sheen Weight' in bsdf.inputs: bsdf.inputs['Sheen Weight'].default_value = .8
wool.data.materials.clear(); wool.data.materials.append(wm)
for p in wool.data.polygons: p.use_smooth = True

# ---------------------------------------------------------------- head
HEAD = Vector((0, -.86, 1.3))
parts = {'head': [], 'ear.L': [], 'ear.R': []}
def head_part(obj, group='head'): parts[group].append(obj); return obj
tilt = math.radians(-24)
head_part(ellipsoid('Skull', M['face'], HEAD, (.25, .4, .27), 28, 18, rot=(tilt, 0, 0)))
head_part(ellipsoid('Cheeks', M['face'], HEAD + Vector((0, -.12, -.06)), (.27, .22, .21), 24, 16))
head_part(ellipsoid('Muzzle', M['muzzle'], HEAD + Vector((0, -.33, -.15)), (.19, .17, .15), 24, 16))
for side in (-1, 1):
    head_part(ellipsoid('Nostril', M['nose'], HEAD + Vector((side * .055, -.48, -.1)), (.032, .018, .022), 12, 8, rot=(0, 0, side * .5)))
head_part(ellipsoid('Mouth', M['nose'], HEAD + Vector((0, -.45, -.235)), (.07, .02, .01), 12, 8))
for side, tag in ((-1, 'R'), (1, 'L')):
    eye = HEAD + Vector((side * .175, -.2, .05))
    head_part(ellipsoid('Eye' + tag, M['iris'], eye, (.062, .05, .07), 18, 12))
    head_part(ellipsoid('Shine' + tag, M['shine'], eye + Vector((side * .01 - .012, -.045, .03)), (.016, .008, .016), 10, 6))
    # Heavy upper lid gives the calm, sleepy sheep expression.
    head_part(ellipsoid('Lid' + tag, M['face'], eye + Vector((0, -.004, .035)), (.072, .058, .045), 18, 12, rot=(math.radians(-12), 0, side * -.2)))
    ear = ellipsoid('Ear' + tag, M['ear'], HEAD + Vector((side * .36, .02, .07)), (.21, .075, .085), 20, 12, rot=(math.radians(10), side * .55, side * -.25))
    inner = ellipsoid('EarIn' + tag, M['inner'], HEAD + Vector((side * .37, -.025, .065)), (.15, .03, .05), 16, 10, rot=(math.radians(10), side * .55, side * -.25))
    parts['ear.' + tag] += [ear, inner]

# ---------------------------------------------------------------- legs
LEGS = {'leg.FL': (.33, -.46), 'leg.FR': (-.33, -.46), 'leg.BL': (.33, .46), 'leg.BR': (-.33, .46)}
for bone, (x, y) in LEGS.items():
    parts[bone] = [tapered('Shin' + bone, M['leg'], (x, y, .1), (x, y, .6), .062, .08),
                   ellipsoid('Hoof' + bone, M['hoof'], (x, y - .015, .065), (.085, .1, .07), 16, 10)]

# ---------------------------------------------------------------- armature
arm_data = bpy.data.armatures.new('SheepRig'); rig = link(bpy.data.objects.new('SheepRig', arm_data))
bpy.context.view_layer.objects.active = rig
bpy.ops.object.mode_set(mode='EDIT')
def bone(name, head, tail, parent=None):
    b = arm_data.edit_bones.new(name); b.head = head; b.tail = tail
    if parent: b.parent = arm_data.edit_bones[parent]
    return b
bone('root', (0, 0, 0), (0, 0, .3))
bone('body', (0, .45, .9), (0, -.35, .95), 'root')
bone('neck', (0, -.35, .98), (0, -.62, 1.18), 'body')
bone('head', HEAD + Vector((0, .12, -.05)), HEAD + Vector((0, -.35, -.05)), 'neck')
for tag, side in (('L', 1), ('R', -1)):
    bone('ear.' + tag, HEAD + Vector((side * .25, 0, .1)), HEAD + Vector((side * .6, 0, .1)), 'head')
for name, (x, y) in LEGS.items():
    bone(name, (x, y, .72), (x, y, .05), 'body')
bone('tail', (0, .9, 1.0), (0, 1.15, .95), 'body')
bpy.ops.object.mode_set(mode='OBJECT')

# Rigid skinning: every part follows exactly one bone; wool blends body/neck.
def assign(obj, weights):
    for name in weights if isinstance(weights, dict) else [weights]:
        obj.vertex_groups.new(name=name)
    if isinstance(weights, str): obj.vertex_groups[weights].add(range(len(obj.data.vertices)), 1, 'REPLACE'); return
    for v in obj.data.vertices:
        co = obj.matrix_world @ v.co
        for name, fn in weights.items():
            w = fn(co)
            if w > 0: obj.vertex_groups[name].add([v.index], w, 'REPLACE')
smooth = lambda e0, e1, x: max(0, min(1, (x - e0) / (e1 - e0))) ** 2 * (3 - 2 * max(0, min(1, (x - e0) / (e1 - e0))))
head_w = lambda co: smooth(-.6, -.75, co.y) * smooth(1.2, 1.4, co.z)
neck_w = lambda co: smooth(-.3, -.55, co.y) * (1 - head_w(co))
tail_w = lambda co: smooth(.8, .98, co.y) * smooth(.85, .95, co.z)
assign(wool, {'body': lambda co: 1 - neck_w(co) - head_w(co) - tail_w(co), 'neck': neck_w, 'head': head_w, 'tail': tail_w})
pieces = [wool]
for group, objs in parts.items():
    for o in objs: assign(o, group); pieces.append(o)

with bpy.context.temp_override(active_object=wool, selected_editable_objects=pieces, selected_objects=pieces):
    bpy.ops.object.join()
sheep = wool; sheep.name = 'Sheep'
sheep.parent = rig
mod = sheep.modifiers.new('Rig', 'ARMATURE'); mod.object = rig

# ---------------------------------------------------------------- animation
rig.animation_data_create()
pb = rig.pose.bones
for p in pb: p.rotation_mode = 'XYZ'
FPS = 30; scene.render.fps = FPS

def clip(name, frames, keys):
    """keys(frame_index) -> {bone: (rot_xyz_degrees, loc_xyz)} sampled every few frames."""
    act = bpy.data.actions.new(name); rig.animation_data.action = act
    step = 3
    for f in list(range(0, frames, step)) + [frames]:
        t = f / frames
        for p in pb: p.rotation_euler = (0, 0, 0); p.location = (0, 0, 0); p.scale = (1, 1, 1)
        for name_, (rot, loc, *scale) in keys(t).items():
            p = pb[name_]; p.rotation_euler = [math.radians(a) for a in rot]; p.location = loc
            if scale: p.scale = scale[0]
        for p in pb:
            p.keyframe_insert('rotation_euler', frame=f + 1); p.keyframe_insert('location', frame=f + 1); p.keyframe_insert('scale', frame=f + 1)
    track = rig.animation_data.nla_tracks.new(); track.name = name
    track.strips.new(name, 1, act); rig.animation_data.action = None
    return act

S = lambda t, k=1, ph=0: math.sin((t * k + ph) * math.tau)
clip('Idle', 72, lambda t: {
    'body': ((0, 0, 0), (0, 0, 0), (1 + .012 * S(t, 2), 1, 1 + .012 * S(t, 2))),
    'neck': ((2 * S(t), 0, 0), (0, 0, 0)),
    'head': ((3 * S(t, 1, .2), 6 * S(t, 1, .1), 2 * S(t)), (0, 0, 0)),
    'ear.L': ((0, 8 * max(0, S(t, 2, .3)) ** 8 * 3, 0), (0, 0, 0)),
    'ear.R': ((0, -5 * S(t, 1), 0), (0, 0, 0)),
    'tail': ((0, 0, 14 * S(t, 3)), (0, 0, 0)),
})
def walk(t):
    swing = 26
    return {
        'root': ((0, 0, 0), (0, 0, .03 * abs(S(t, 2)))),
        'body': ((2 * S(t, 2), 0, 2 * S(t)), (0, 0, 0)),
        'head': ((4 * S(t, 2, .25), 3 * S(t), 0), (0, 0, 0)),
        'leg.FL': ((swing * S(t), 0, 0), (0, 0, 0)), 'leg.BR': ((swing * S(t), 0, 0), (0, 0, 0)),
        'leg.FR': ((-swing * S(t), 0, 0), (0, 0, 0)), 'leg.BL': ((-swing * S(t), 0, 0), (0, 0, 0)),
        'ear.L': ((0, 6 * S(t, 2), 0), (0, 0, 0)), 'ear.R': ((0, -6 * S(t, 2), 0), (0, 0, 0)),
        'tail': ((0, 0, 10 * S(t, 2)), (0, 0, 0)),
    }
clip('Walk', 30, walk)
def graze(t):
    down = smooth(0, .15, t) * (1 - smooth(.85, 1, t))
    chew = S(t, 9) * down
    return {
        'neck': ((38 * down, 0, 0), (0, 0, 0)),
        'head': ((26 * down + 3 * chew, 4 * S(t, 2) * down, 0), (0, 0, 0)),
        'body': ((3 * down, 0, 0), (0, 0, 0)),
        'tail': ((0, 0, 8 * S(t, 4)), (0, 0, 0)),
    }
clip('Graze', 120, graze)
def startle(t):
    hop = math.sin(min(1, t / .5) * math.pi)
    return {
        'root': ((0, 0, 0), (0, 0, .22 * hop)),
        'neck': ((12 * hop, 0, 0), (0, 0, 0)), 'head': ((10 * hop, 0, 0), (0, 0, 0)),
        'leg.FL': ((-18 * hop, 0, 0), (0, 0, 0)), 'leg.FR': ((-18 * hop, 0, 0), (0, 0, 0)),
        'leg.BL': ((14 * hop, 0, 0), (0, 0, 0)), 'leg.BR': ((14 * hop, 0, 0), (0, 0, 0)),
        'ear.L': ((0, 25 * hop, 0), (0, 0, 0)), 'ear.R': ((0, -25 * hop, 0), (0, 0, 0)),
        'tail': ((-30 * hop, 0, 0), (0, 0, 0)),
    }
clip('Startle', 24, startle)

# ---------------------------------------------------------------- export
os.makedirs(os.path.dirname(OUT), exist_ok=True)
for o in list(col.objects):
    o.select_set(o in (rig, sheep))
bpy.ops.export_scene.gltf(filepath=OUT, export_format='GLB', use_selection=True, export_animations=True,
                          export_animation_mode='NLA_TRACKS', export_apply=False, export_yup=True)
print('EXPORTED', OUT, 'verts', len(sheep.data.vertices), 'tris', sum(len(p.vertices) - 2 for p in sheep.data.polygons))

# ---------------------------------------------------------------- preview
if PREVIEW:
    import numpy as np
    world = bpy.data.worlds.new('W'); scene.world = world; world.use_nodes = True
    world.node_tree.nodes['Background'].inputs['Color'].default_value = (.42, .55, .72, 1)
    world.node_tree.nodes['Background'].inputs['Strength'].default_value = .9
    sun = link(bpy.data.objects.new('Sun', bpy.data.lights.new('Sun', 'SUN'))); sun.data.energy = 4.2; sun.data.color = (1, .9, .76)
    sun.data.angle = math.radians(12); sun.rotation_euler = (math.radians(48), 0, math.radians(-40))
    rim = link(bpy.data.objects.new('Rim', bpy.data.lights.new('Rim', 'SUN'))); rim.data.energy = 2.2; rim.data.color = (.75, .85, 1)
    rim.rotation_euler = (math.radians(65), 0, math.radians(160))
    try: scene.view_settings.view_transform = 'AgX'
    except TypeError: pass
    ground = ellipsoid('Ground', material('Grass', 0x6f8f55, 1), (0, 0, -.5), (8, 8, .5))
    camd = bpy.data.cameras.new('Cam'); camd.lens = 70; cam = link(bpy.data.objects.new('Cam', camd)); scene.camera = cam
    try: scene.render.engine = 'BLENDER_EEVEE'
    except TypeError: scene.render.engine = 'BLENDER_EEVEE_NEXT'
    scene.render.resolution_x, scene.render.resolution_y = 420, 360
    views = [((3.2, -4.4, 2.0), 'Idle', 10), ((5.4, -.6, 1.4), 'Walk', 8), ((3.6, -3.9, 1.7), 'Graze', 60), ((-1.2, -5.2, 1.35), 'Idle', 30)]
    tiles = []
    for i, (pos, action, frame) in enumerate(views):
        for tr in rig.animation_data.nla_tracks: tr.mute = tr.name != action
        scene.frame_set(frame)
        cam.location = pos; d = Vector((0, 0, .85)) - cam.location
        cam.rotation_euler = d.to_track_quat('-Z', 'Y').to_euler()
        path = os.path.join(os.path.dirname(PREVIEW), f'_tile{i}.png'); scene.render.filepath = path
        bpy.ops.render.render(write_still=True)
        img = bpy.data.images.load(path); tiles.append(np.array(img.pixels[:]).reshape(360, 420, 4))
    strip = np.concatenate([np.concatenate(tiles[2:], 1), np.concatenate(tiles[:2], 1)], 0)
    out = bpy.data.images.new('preview', strip.shape[1], strip.shape[0]); out.pixels = strip.ravel()
    out.filepath_raw = PREVIEW; out.file_format = 'PNG'; out.save()
    print('PREVIEW', PREVIEW)
