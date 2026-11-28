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
    'wool': material('Wool', 0xf3e6cb, .95, .6), 'face': material('Face', 0x6f5d53, .8),
    'muzzle': material('Muzzle', 0xa88c76, .75), 'nose': material('Nose', 0x3e3534, .5),
    'leg': material('Leg', 0x7d614b, .8), 'hoof': material('Hoof', 0x34302b, .45),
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
mb = bpy.data.metaballs.new('WoolBall'); mb.resolution = .05; mb.render_resolution = .05; mb.threshold = .6
wool_obj = link(bpy.data.objects.new('Wool', mb))
def puff(x, y, z, r, kind='BALL', size=None, stiff=2.0):
    e = mb.elements.new(type=kind); e.co = (x, y, z); e.radius = r; e.stiffness = stiff
    if size: e.size_x, e.size_y, e.size_z = size
body = mb.elements.new(type='ELLIPSOID'); body.co = (0, .02, .93); body.radius = .62; body.size_x, body.size_y, body.size_z = .78, 1.15, .78
for row, (ring_r, z) in enumerate([(.52, .58), (.68, .84), (.62, 1.1), (.4, 1.3)]):
    for j in range(11):
        a = j / 11 * math.tau + row * .37
        puff(math.cos(a) * ring_r, math.sin(a) * ring_r * 1.3, z + math.sin(j * 2.3) * .03, .34 + math.sin(j * 7 + row) * .03)
puff(0, -.52, 1.12, .34)               # neck ruff, fills the head joint
puff(0, -.72, 1.55, .2); puff(-.1, -.66, 1.5, .17); puff(.1, -.66, 1.5, .17)  # topknot
puff(0, .98, 1.02, .24)                # tail tuft
wool = bake_mesh(wool_obj)
dec = wool.modifiers.new('dec', 'DECIMATE'); dec.ratio = .45
tex = bpy.data.textures.new('fluff', 'CLOUDS'); tex.noise_scale = .09; tex.noise_depth = 2
disp = wool.modifiers.new('fluff', 'DISPLACE'); disp.texture = tex; disp.strength = .045; disp.mid_level = .5
wool = bake_mesh(wool)
wool.data.materials.clear(); wool.data.materials.append(M['wool'])
for p in wool.data.polygons: p.use_smooth = True

# ---------------------------------------------------------------- head
HEAD = Vector((0, -.8, 1.28))
parts = {'head': [], 'ear.L': [], 'ear.R': []}
def head_part(obj, group='head'): parts[group].append(obj); return obj
head_part(ellipsoid('Skull', M['face'], HEAD, (.3, .4, .33), rot=(math.radians(-18), 0, 0)))
head_part(ellipsoid('Muzzle', M['muzzle'], HEAD + Vector((0, -.27, -.15)), (.23, .2, .17)))
head_part(ellipsoid('Nose', M['nose'], HEAD + Vector((0, -.45, -.07)), (.08, .05, .055)))
head_part(ellipsoid('Mouth', M['nose'], HEAD + Vector((0, -.43, -.23)), (.06, .02, .012), 12, 8))
for side, tag in ((-1, 'R'), (1, 'L')):
    ex = side * .17
    head_part(ellipsoid('EyeWhite' + tag, M['eyewhite'], HEAD + Vector((ex, -.27, .08)), (.11, .085, .135)))
    head_part(ellipsoid('Iris' + tag, M['iris'], HEAD + Vector((ex * 1.04, -.34, .07)), (.065, .03, .085)))
    head_part(ellipsoid('Shine' + tag, M['shine'], HEAD + Vector((ex * 1.04 - .02, -.37, .11)), (.02, .01, .02), 10, 6))
    ear = ellipsoid('Ear' + tag, M['ear'], HEAD + Vector((side * .42, -.02, .1)), (.24, .09, .1), rot=(0, side * .35, 0))
    inner = ellipsoid('EarIn' + tag, M['inner'], HEAD + Vector((side * .44, -.075, .1)), (.17, .035, .06), rot=(0, side * .35, 0))
    parts['ear.' + tag] += [ear, inner]

# ---------------------------------------------------------------- legs
LEGS = {'leg.FL': (.36, -.5), 'leg.FR': (-.36, -.5), 'leg.BL': (.36, .5), 'leg.BR': (-.36, .5)}
for bone, (x, y) in LEGS.items():
    parts[bone] = [tapered('Shin' + bone, M['leg'], (x, y, .1), (x, y, .62), .085, .105),
                   ellipsoid('Hoof' + bone, M['hoof'], (x, y - .03, .07), (.12, .14, .08))]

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
    world.node_tree.nodes['Background'].inputs['Color'].default_value = (.55, .62, .5, 1)
    world.node_tree.nodes['Background'].inputs['Strength'].default_value = .7
    sun = link(bpy.data.objects.new('Sun', bpy.data.lights.new('Sun', 'SUN'))); sun.data.energy = 3.5
    sun.rotation_euler = (math.radians(50), 0, math.radians(35))
    ground = ellipsoid('Ground', material('Grass', 0x6f8f55, 1), (0, 0, -.5), (8, 8, .5))
    camd = bpy.data.cameras.new('Cam'); camd.lens = 50; cam = link(bpy.data.objects.new('Cam', camd)); scene.camera = cam
    try: scene.render.engine = 'BLENDER_EEVEE'
    except TypeError: scene.render.engine = 'BLENDER_EEVEE_NEXT'
    scene.render.resolution_x, scene.render.resolution_y = 420, 360
    views = [((2.6, -3.6, 1.9), 'Idle', 10), ((4.3, 0, 1.3), 'Walk', 8), ((2.8, -3.2, 1.6), 'Graze', 60), ((-2.6, 3.4, 1.8), 'Idle', 30)]
    tiles = []
    for i, (pos, action, frame) in enumerate(views):
        for tr in rig.animation_data.nla_tracks: tr.mute = tr.name != action
        scene.frame_set(frame)
        cam.location = pos; d = Vector((0, 0, .85)) - cam.location
        cam.rotation_euler = d.to_track_quat('-Z', 'Y').to_euler()
        path = os.path.join(os.path.dirname(PREVIEW), f'_tile{i}.png'); scene.render.filepath = path
        bpy.ops.render.render(write_still=True)
        img = bpy.data.images.load(path); tiles.append(np.array(img.pixels[:]).reshape(360, 420, 4))
    strip = np.concatenate([np.concatenate(tiles[:2], 1), np.concatenate(tiles[2:], 1)], 0)
    out = bpy.data.images.new('preview', strip.shape[1], strip.shape[0]); out.pixels = strip.ravel()
    out.filepath_raw = PREVIEW; out.file_format = 'PNG'; out.save()
    print('PREVIEW', PREVIEW)
