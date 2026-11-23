"""Build the fictional utility helicopter for the game home (Blender 5.x).

Run: blender --background --factory-startup --python survival-work/home-crash/build-model.py
Pass -- --preview to also render a three-quarter model preview in work/home-crash.
"""
from math import cos, pi, sin
from pathlib import Path
import sys

import bpy
from mathutils import Vector

ROOT = Path(__file__).resolve().parents[2]
WORK = ROOT / 'work' / 'home-crash'
ASSETS = ROOT / 'public' / 'survival' / 'assets' / 'home-crash'
WORK.mkdir(parents=True, exist_ok=True)
ASSETS.mkdir(parents=True, exist_ok=True)
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene


def material(name, rgb, roughness=0.8, metallic=0.0):
    mat = bpy.data.materials.new(name)
    mat.diffuse_color = (*rgb, 1)
    mat.use_nodes = True
    shader = mat.node_tree.nodes.get('Principled BSDF')
    shader.inputs['Base Color'].default_value = (*rgb, 1)
    shader.inputs['Roughness'].default_value = roughness
    shader.inputs['Metallic'].default_value = metallic
    return mat


paint = material('Oxidized field-grey paint', (0.095, 0.127, 0.117))
edge = material('Faded paint on upper shells', (0.132, 0.164, 0.147))
belly = material('Dark belly panels', (0.063, 0.083, 0.079))
seals = material('Rubber and intake recesses', (0.018, 0.024, 0.026))
glass = material('Cold laminated cockpit glazing', (0.030, 0.066, 0.088), 0.25, 0.12)
shader = glass.node_tree.nodes.get('Principled BSDF')
shader.inputs['Coat Weight'].default_value = 0.82
shader.inputs['Coat Roughness'].default_value = 0.16
cabin_glass = material('Cabin glazing', (0.046, 0.083, 0.103), 0.34, 0.16)
metal = material('Worn exposed metal', (0.22, 0.24, 0.23), 0.39, 0.77)
anodized = material('Dark anodized fittings', (0.082, 0.10, 0.107), 0.48, 0.63)
primer = material('Exposed primer at edges', (0.17, 0.17, 0.14), 0.67, 0.09)
rotor_paint = material('Rotor composite', (0.038, 0.046, 0.047))
stripe = material('Desaturated identification stripe', (0.43, 0.35, 0.203))
red = material('Tail position lamp', (0.35, 0.084, 0.044), 0.38)
lamp = material('Landing lamp glass', (0.59, 0.39, 0.21), 0.3)
for mat, power in [(red, 0.44), (lamp, 0.7)]:
    shader = mat.node_tree.nodes.get('Principled BSDF')
    shader.inputs['Emission Color'].default_value = mat.diffuse_color
    shader.inputs['Emission Strength'].default_value = power


def pivot(name, at, parent=None):
    node = bpy.data.objects.new(name, None)
    scene.collection.objects.link(node)
    node.parent = parent
    node.location = at
    node.empty_display_size = 0.25
    return node


root = pivot('UtilityHelicopter', (0, 0, 0))


def mesh(name, points, faces, materials, parent=root):
    data = bpy.data.meshes.new(name)
    data.from_pydata(points, [], faces)
    data.update()
    obj = bpy.data.objects.new(name, data)
    scene.collection.objects.link(obj)
    obj.parent = parent
    for mat in materials:
        data.materials.append(mat)
    return obj


def bevel(obj, width, segments=1):
    modifier = obj.modifiers.new('Chamfer', 'BEVEL')
    modifier.width = width
    modifier.segments = segments
    modifier = obj.modifiers.new('Balanced face normals', 'WEIGHTED_NORMAL')
    modifier.keep_sharp = True
    return obj


def box(name, at, dimensions, mat, radius=0.015, parent=root):
    a, b, c = [d / 2 for d in dimensions]
    pts = [(-a, -b, -c), (a, -b, -c), (a, b, -c), (-a, b, -c),
           (-a, -b, c), (a, -b, c), (a, b, c), (-a, b, c)]
    faces = [(0, 3, 2, 1), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7), (4, 5, 6, 7)]
    obj = mesh(name, pts, faces, [mat], parent)
    obj.location = at
    return bevel(obj, radius) if radius else obj


def tube(name, a, b, r, mat, parent=root, sides=8):
    a, b = Vector(a), Vector(b)
    axis = (b - a).normalized()
    u = axis.cross(Vector((0, 0, 1)))
    if u.length < 0.001:
        u = axis.cross(Vector((0, 1, 0)))
    u.normalize()
    v = axis.cross(u)
    ring = [(u * cos(t * 2 * pi / sides) + v * sin(t * 2 * pi / sides)) * r for t in range(sides)]
    faces = [tuple(reversed(range(sides))), tuple(range(sides, sides * 2))]
    for i in range(sides):
        j = (i + 1) % sides
        faces.append((i, j, j + sides, i + sides))
    return mesh(name, [a + p for p in ring] + [b + p for p in ring], faces, [mat], parent)


PROFILE = [(-0.55, 0.95), (0.55, 0.95), (0.87, 0.70), (1, 0.30), (1, -0.35), (0.79, -0.74),
           (0.45, -0.94), (-0.45, -0.94), (-0.79, -0.74), (-1, -0.35), (-1, 0.30), (-0.87, 0.70)]


def loft(name, stations, materials, face_mat):
    n = len(PROFILE)
    pts = [Vector((x, y * width, cz + z * height)) for x, cz, height, width in stations for y, z in PROFILE]
    faces, surface = [tuple(range(n))], [0]
    for s in range(len(stations) - 1):
        for j in range(n):
            t = (j + 1) % n
            faces.append((s*n + j, (s+1)*n + j, (s+1)*n + t, s*n + t))
            surface.append(face_mat(s, j))
    faces.append(tuple(reversed(range(len(pts)-n, len(pts)))))
    surface.append(0)
    obj = mesh(name, pts, faces, materials)
    for face, mat in zip(obj.data.polygons, surface):
        face.material_index = mat
    return pts


hull = loft('Fuselage / nose, crew cabin and cargo ramp', [
    (-2.16, -0.19, 0.19, 0.41), (-1.98, -0.14, 0.31, 0.58), (-1.59, 0.08, 0.55, 0.73),
    (-1.05, 0.08, 0.73, 0.80), (-0.44, 0.06, 0.74, 0.85), (0.70, 0.05, 0.71, 0.85),
    (1.37, 0.12, 0.54, 0.65), (1.76, 0.28, 0.28, 0.37),
], [paint, edge, belly], lambda s, j: 1 if j in (0, 1, 11) else 2 if 4 <= j <= 8 else 0)

loft('Tapered tail boom', [(1.29, 0.43, 0.32, 0.39), (1.90, 0.52, 0.24, 0.27),
     (3.05, 0.69, 0.155, 0.155), (3.94, 0.82, 0.107, 0.12), (4.13, 0.84, 0.07, 0.08)],
     [paint, edge, belly], lambda s, j: 1 if j in (0, 1, 11) else 2 if 5 <= j <= 7 else 0)
loft('Transmission fairing', [(-1.02, 0.70, 0.07, 0.27), (-0.60, 0.77, 0.24, 0.43),
     (0.47, 0.77, 0.215, 0.43), (1.0, 0.69, 0.14, 0.31)], [edge, paint], lambda s, j: 0 if j < 2 or j > 9 else 1)


def panel(name, span, side, u0, u1, v0, v1, mat, lift=0.012):
    n = len(PROFILE)
    next_side = (side + 1) % n
    a, b, c, d = [hull[i] for i in [span*n+side, (span+1)*n+side, (span+1)*n+next_side, span*n+next_side]]
    normal = (b - a).cross(d - a).normalized()
    def p(u, v):
        return a.lerp(b, u).lerp(d.lerp(c, u), v) + normal * lift
    pts = [p(u0, v0), p(u1, v0), p(u1, v1), p(u0, v1)]
    mesh(name, pts, [(0, 1, 2, 3)], [mat])


# Split windscreen; narrow painted mullions are left between the glass panels.
for span in [1, 2]:
    for face in [0, 1, 2, 10, 11] if span == 2 else [0, 1, 11]:
        if face == 0:
            for lo, hi in [(0.04, 0.46), (0.54, 0.96)]:
                panel('Windscreen seal', span, face, 0.09, 0.95, lo, hi, seals)
                panel('Windscreen glass', span, face, 0.13, 0.91, lo + 0.022, hi - 0.022, glass, 0.019)
        else:
            panel('Cockpit wraparound seal', span, face, 0.12, 0.96, 0.07, 0.93, seals)
            panel('Cockpit wraparound glass', span, face, 0.17, 0.91, 0.11, 0.89, glass, 0.019)
for side in [3, 9]:
    a, b = (0.10, 0.58) if side == 3 else (0.42, 0.90)
    for s in [3, 4]:
        panel('Crew window gasket', s, side, 0.12, 0.7, a, b, seals)
        panel('Crew window glazing', s, side, 0.16, 0.66, a+0.04, b-0.04, cabin_glass, 0.019)
    for s in [3, 4, 5]:
        a, b = (0.77, 0.84) if side == 3 else (0.16, 0.23)
        panel('Weathered hull belt', s, side, 0.01, 0.99, a, b, belly, 0.007)
    for span, u in [(3, 0.83), (4, 0.84)]:
        panel('Cargo door joint', span, side, u, u+0.014, 0.06, 0.93, seals, 0.008)
        panel('Primer exposed at the joint', span, side, u+0.014, u+0.038, 0.16, 0.50, primer, 0.008)
for side in [-1, 1]:
    box('Exhaust shoulder', (0.55, side*0.48, 0.68), (0.89, 0.29, 0.22), paint, 0.07)
    box('Recessed grille', (0.56, side*0.629, 0.70), (0.61, 0.025, 0.13), seals)
    for i in range(6):
        box('Grille rib', (0.32 + 0.092*i, side*0.646, 0.70), (0.019, 0.024, 0.11), metal, 0.003)
    y = side * 0.89
    rails = [(-1.96, y, -0.76), (-1.75, y, -0.92), (-1.52, y, -0.96), (1.26, y, -0.96), (1.48, y, -0.91)]
    for a, b in zip(rails, rails[1:]):
        tube('Raised tip and landing skid', a, b, 0.055, metal)
    for x in [-0.94, 0.82]:
        tube('Skid mounting strut', (x, side*0.53, -0.48), (x, y, -0.94), 0.076, belly)
    box('Cargo step', (-0.18, side*0.87, -0.61), (0.74, 0.2, 0.08), belly, 0.025)
    box('Cargo door handle', (-0.38, side*0.855, -0.064), (0.18, 0.04, 0.046), anodized, 0.008)
    for z in [-0.22, 0.24]:
        box('Cargo door hinge', (0.51, side*0.857, z), (0.081, 0.042, 0.074), anodized, 0.008)
    for x in [-1.035, -0.87, 0.72, 0.90]:
        tube('Worn skid collar', (x-0.052, y, -0.96), (x+0.052, y, -0.96), 0.071, anodized, sides=10)
    for x in [0.18, 0.67]:
        tube('Transmission vent rim', (x, side*0.45, 0.823), (x, side*0.62, 0.823), 0.085, anodized, sides=10)
        tube('Transmission vent opening', (x, side*0.62, 0.823), (x, side*0.625, 0.823), 0.055, seals, sides=10)
    tube('Belly antenna', (-1.42, side*0.32, -0.58), (-1.16, side*0.36, -0.82), 0.028, anodized, sides=6)
    for i in range(6):
        box('Cargo belt fastener', (-0.33 + 0.164*i, side*0.856, -0.23), (0.027, 0.012, 0.024), primer, 0)

fin = mesh('Swept tail fin', [(3.47, -0.1, 0.77), (4.13, -0.1, 0.82), (4.04, -0.06, 1.71), (3.81, -0.064, 1.72),
          (3.47, 0.1, 0.77), (4.13, 0.1, 0.82), (4.04, 0.06, 1.71), (3.81, 0.064, 1.72)],
          [(0,1,2,3), (7,6,5,4), (0,4,5,1), (1,5,6,2), (2,6,7,3), (3,7,4,0)], [paint])
bevel(fin, 0.027)
box('Horizontal stabilizer', (3.23, 0, 0.72), (0.52, 1.67, 0.103), paint, 0.05)
box('Tail marking', (3.93, 0, 1.58), (0.28, 0.145, 0.10), stripe, 0.022)
box('Tail lamp', (4.025, 0, 1.702), (0.12, 0.10, 0.10), red, 0.033)
box('Nose landing lamp', (-2.11, 0, -0.286), (0.11, 0.23, 0.13), lamp, 0.04)

tube('Rotor mast', (-0.18, 0, 0.93), (-0.18, 0, 1.24), 0.106, metal)
main = pivot('MainRotor', (-0.18, 0, 1.23), root)
box('Rotor head', (0, 0, 0), (0.39, 0.39, 0.155), metal, 0.045, main)
for i in range(4):
    blade = pivot(f'Blade {i + 1}', (0, 0, 0), main)
    blade.rotation_euler.z = i * pi / 2
    tube('Pitch link', (0.09, 0, 0.04), (0.62, 0, 0.03), 0.036, metal, blade)
    shape = [(0.39, -0.063), (3.21, -0.127), (3.54, -0.067), (3.4, 0.064), (0.41, 0.105)]
    mesh('Tapered composite blade', [(x, y, z) for z in [-0.018, 0.019] for x, y in shape],
               [(4,3,2,1,0), (5,6,7,8,9)] + [(j, (j+1)%5, (j+1)%5+5, j+5) for j in range(5)], [rotor_paint], blade)
    if i % 2 == 0:
        box('Faded blade tip', (3.27, 0, 0.013), (0.19, 0.16, 0.028), stripe, 0.007, blade)

tail = pivot('TailRotor', (3.86, 0.159, 0.98), root)
tube('Tail hub', (0, -0.06, 0), (0, 0.06, 0), 0.072, metal, tail)
for i in range(3):
    blade = pivot(f'Tail blade {i + 1}', (0, 0, 0), tail)
    blade.rotation_euler.y = i * 2*pi/3
    box('Tail rotor blade', (0.289, 0.046, 0), (0.475, 0.03, 0.093), rotor_paint, 0.013, blade)

# Only the model hierarchy is exported to the browser, not the studio.
bpy.ops.object.select_all(action='DESELECT')
for obj in [root, *root.children_recursive]:
    obj.select_set(True)
bpy.context.view_layer.objects.active = root
bpy.ops.export_scene.gltf(filepath=str(ASSETS / 'utility-helicopter.glb'), export_format='GLB',
                         use_selection=True, export_animations=False, export_apply=True)

# A studio scene in the editable source makes it easy to evaluate the silhouette.
def aim(obj, target):
    obj.rotation_euler = (Vector(target) - obj.location).to_track_quat('-Z', 'Y').to_euler()


bpy.ops.object.camera_add(location=(-7.4, 9.8, 5.8))
camera = bpy.context.object
camera.data.type = 'ORTHO'
camera.data.ortho_scale = 8.6
aim(camera, (0.55, 0, 0.40))
scene.camera = camera
for name, at, energy, color, size in [
    ('Overcast key', (-3.5, 2, 7), 1100, (0.76, 0.87, 1), 5),
    ('Warm bounce', (1, 5, 2), 460, (1, 0.82, 0.62), 4),
    ('Tail rim', (5, -4, 5), 1350, (0.69, 0.82, 1), 4),
]:
    bpy.ops.object.light_add(type='AREA', location=at)
    light = bpy.context.object
    light.name = name
    light.data.energy = energy
    light.data.color = color
    light.data.shape = 'DISK'
    light.data.size = size
    aim(light, (0, 0, 0))
scene.world = bpy.data.worlds.new('Slate ambient')
scene.world.use_nodes = True
scene.world.node_tree.nodes.get('Background').inputs[0].default_value = (0.058, 0.075, 0.09, 1)
scene.world.node_tree.nodes.get('Background').inputs[1].default_value = 0.6
bpy.ops.mesh.primitive_plane_add(size=200, location=(0, 0, -1.05))
bpy.context.object.name = 'Studio slate / not exported'
bpy.context.object.data.materials.append(material('Studio slate', (0.055, 0.072, 0.078)))
scene.render.engine = 'CYCLES'
scene.cycles.samples = 24
scene.cycles.use_denoising = True
scene.render.resolution_x = 1080
scene.render.resolution_y = 680
scene.render.resolution_percentage = 100
scene.render.image_settings.file_format = 'PNG'
scene.render.filepath = str(WORK / 'utility-helicopter-preview.png')
for screen in bpy.data.screens:
    for area in screen.areas:
        if area.type == 'VIEW_3D':
            region = area.spaces.active.region_3d
            region.view_perspective = 'CAMERA'
            region.view_camera_zoom = 12
bpy.ops.object.select_all(action='DESELECT')
root.select_set(True)
bpy.context.view_layer.objects.active = root
bpy.context.preferences.filepaths.save_version = 0
bpy.ops.wm.save_as_mainfile(filepath=str(Path(__file__).resolve().with_name('utility-helicopter.blend')), compress=True)
args = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
if '--preview' in args:
    bpy.ops.render.render(write_still=True)
