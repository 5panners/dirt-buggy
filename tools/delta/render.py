"""Preview renders of the exported model: Blender -b --factory-startup -P tools/delta/render.py -- OUTDIR view..."""
import bpy, sys, os, math
from mathutils import Vector
HERE = os.path.dirname(os.path.abspath(__file__)); a = sys.argv[sys.argv.index('--')+1:]; out, want = a[0], a[1:]
sc = bpy.context.scene
for o in list(bpy.data.objects): bpy.data.objects.remove(o)
bpy.ops.import_scene.gltf(filepath=os.path.join(HERE, '..', '..', 'assets', 'models', 'delta.glb'))
bpy.ops.mesh.primitive_plane_add(size=60); m = bpy.data.materials.new('g'); m.use_nodes = True; m.node_tree.nodes['Principled BSDF'].inputs[0].default_value = (.05, .05, .07, 1); m.node_tree.nodes['Principled BSDF'].inputs['Roughness'].default_value = .8; bpy.context.object.data.materials.append(m)
w = bpy.data.worlds.new('w'); sc.world = w; w.use_nodes = True; w.node_tree.nodes['Background'].inputs[0].default_value = (.55, .62, .75, 1); w.node_tree.nodes['Background'].inputs[1].default_value = .55
for loc, e, s in (((4, -5, 6), 420, 3), ((-6, -2, 4), 260, 4), ((2, 7, 5), 320, 4), ((0, 0, 7), 200, 5)):
    l = bpy.data.lights.new('l', 'AREA'); l.energy = e; l.size = s; o = bpy.data.objects.new('l', l); o.location = loc; o.rotation_euler = (Vector((0, 0, .5))-Vector(loc)).to_track_quat('-Z', 'Y').to_euler(); sc.collection.objects.link(o)
sc.render.engine = 'CYCLES'; sc.cycles.samples = 40; sc.cycles.use_denoising = True
try: p = bpy.context.preferences.addons['cycles'].preferences; p.compute_device_type = 'METAL'; p.get_devices(); [setattr(d, 'use', True) for d in p.devices]; sc.cycles.device = 'GPU'
except Exception as e: print(e)
sc.render.resolution_x, sc.render.resolution_y = 1440, 810; sc.view_settings.view_transform = 'Standard'
# Blender: game (x, h, f) -> (x, -f, h)
V = {'side': ((-13, 0, .85), (0, 0, .66), 85), 'sideL': ((13, 0, .85), (0, 0, .66), 85), 'front': ((0, -8.2, 1.0), (0, 0, .70), 95), 'rear': ((0, 8.8, 1.3), (0, 0, .68), 95), 'top': ((0, .02, 10.5), (0, 0, 0), 85), 'f34': ((-3.4, -4.6, 2.3), (0, -.1, .62), 45), 'r34': ((3.2, 4.8, 2.5), (0, .1, .60), 45), 'fc': ((-1.9, -3.2, 1.15), (-.35, -1.5, .62), 45), 'rc': ((1.7, 3.2, 1.15), (.35, 1.5, .62), 45), 'wheel': ((2.6, -1.9, .6), (.8, -1.2, .4), 60), 'in': ((2.2, -1.6, 1.5), (.2, 0, .95), 50)}
cam = bpy.data.cameras.new('c'); co = bpy.data.objects.new('c', cam); sc.collection.objects.link(co); sc.camera = co
for k in want:
    p, t, f = V[k]; co.location = p; d = Vector(t)-Vector(p); co.rotation_euler = d.to_track_quat('-Z', 'X' if k == 'top' else 'Y').to_euler(); cam.lens = f; sc.render.filepath = os.path.join(out, k+'.png'); bpy.ops.render.render(write_still=True)
