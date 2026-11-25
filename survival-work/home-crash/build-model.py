"""Build the fictional utility helicopter for the game home (Blender 5.x).

Run: blender --background --factory-startup --python survival-work/home-crash/build-model.py
Pass -- --preview to also render a three-quarter model preview in work/home-crash.
"""
from math import ceil, cos, pi, sin, sqrt
from pathlib import Path
import sys

import bpy
from mathutils import Vector

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent))
from weathering import atlas_uv, build_atlas
from loft_surface import LoftSurface, PROFILE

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


paint = material('Matte olive-drab paint', (0.068, 0.082, 0.061), 0.68)
edge = material('Sun-faded upper olive paint', (0.073, 0.087, 0.065), 0.67)
belly = material('Dark underside and fairing joints', (0.054, 0.066, 0.051), 0.73)
service = material('Dark olive service covers', (0.051, 0.058, 0.041), 0.78)
door = material('Worn olive door and hatch paint', (0.067, 0.080, 0.061), 0.69)
nacelle = material('Soot-stained engine skin', (0.066, 0.078, 0.057), 0.73)
seals = material('Black gaskets and deep recesses', (0.009, 0.012, 0.012), 0.9)
glass = material('Smoked laminated cockpit glazing', (0.014, 0.031, 0.042), 0.18, 0.23)
shader = glass.node_tree.nodes.get('Principled BSDF')
shader.inputs['Coat Weight'].default_value = 0.82
shader.inputs['Coat Roughness'].default_value = 0.16
cabin_glass = material('Smoked cabin glazing', (0.022, 0.038, 0.043), 0.28, 0.18)
metal = material('Worn exposed metal', (0.22, 0.24, 0.23), 0.39, 0.77)
anodized = material('Dark anodized fittings', (0.082, 0.10, 0.107), 0.48, 0.63)
primer = material('Subdued airframe markings and fasteners', (0.20, 0.19, 0.126), 0.76)
tire = material('Landing tire rubber', (0.024, 0.027, 0.024), 0.93)
exhaust = material('Heat-darkened exhaust alloy', (0.097, 0.077, 0.058), 0.61, 0.57)
rotor_paint = material('Rotor composite', (0.038, 0.046, 0.047))
stripe = material('Desaturated identification stripe', (0.43, 0.35, 0.203))
red = material('Tail position lamp', (0.35, 0.084, 0.044), 0.38)
lamp = material('Landing lamp glass', (0.59, 0.39, 0.21), 0.3)
green = material('Starboard position lamp', (0.04, 0.32, 0.15), 0.38)
for mat, power in [(red, 0.48), (green, 0.43), (lamp, 0.65)]:
    shader = mat.node_tree.nodes.get('Principled BSDF')
    shader.inputs['Emission Color'].default_value = mat.diffuse_color
    shader.inputs['Emission Strength'].default_value = power


WEAR = build_atlas([(paint, 'skin'), (edge, 'skin'), (belly, 'skin'), (service, 'cover'),
                    (door, 'cover'), (nacelle, 'nacelle'), (exhaust, 'alloy')])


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


def finish_uv(obj, parameterize=None):
    """Assign the packed tile for each surface after its material slots are set."""
    data = obj.data
    layer = data.uv_layers.new(name='UVMap')
    for face in data.polygons:
        index = WEAR.get(data.materials[face.material_index].name)
        if index is None:
            continue
        coordinates = [data.vertices[v].co for v in face.vertices]
        if parameterize:
            uv = parameterize(face, coordinates)
        else:
            axes = [i for i in range(3) if i != max(range(3), key=lambda k: abs(face.normal[k]))]
            lo = [min(p[a] for p in coordinates) for a in axes]
            hi = [max(p[a] for p in coordinates) for a in axes]
            uv = [tuple((p[a] - l) / max(h - l, 0.0001) for a, l, h in zip(axes, lo, hi)) for p in coordinates]
        for i, (u, v) in zip(face.loop_indices, uv):
            layer.uv[i].vector = atlas_uv(index, u, v)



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
    if mat.name in WEAR:
        finish_uv(obj)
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
    obj = mesh(name, [a + p for p in ring] + [b + p for p in ring], faces, [mat], parent)
    if mat.name in WEAR:
        finish_uv(obj)
    return obj


def loft(name, stations, materials, face_mat, offset_y=0, steps=None):
    surface = LoftSurface(stations, offset_y)
    # Spend sections on the radome and tail shoulder rather than subdividing the whole asset.
    steps = steps or [2] * (len(stations)-1)
    samples = [(i, k/count) for i,count in enumerate(steps) for k in range(count)] + [(len(steps)-1, 1)]
    n = 2 * len(PROFILE)
    pts = [surface.point(i, j//2, u, (j % 2)/2) for i,u in samples for j in range(n)]
    faces = [tuple(range(n))]
    indices = [0]
    for row,(span,_) in enumerate(samples[:-1]):
        for j in range(n):
            k = (j+1) % n
            faces.append((row*n+j, (row+1)*n+j, (row+1)*n+k, row*n+k))
            indices.append(face_mat(span,j//2))
    faces.append(tuple(reversed(range(len(pts)-n,len(pts)))))
    obj = mesh(name, pts, faces, materials)
    for face, index in zip(obj.data.polygons, indices+[0]):
        face.material_index = index
        face.use_smooth = len(face.vertices) == 4

    def loft_uv(face, coords):
        if len(coords) != 4:
            return [(.5+(p.y-offset_y)*.42, .5+(p.z-coords[0].z)*.42) for p in coords]
        j = (face.index-1) % n
        return [((p.x-stations[0][0])/(stations[-1][0]-stations[0][0]), (j+off)/n)
                for p,off in zip(coords,(0,0,1,1))]

    finish_uv(obj, loft_uv)
    return surface


hull = loft('Fuselage / radome, cockpit and troop cabin', [
    (-2.53, -0.155, 0.020, 0.045), (-2.41, -0.145, 0.205, 0.38),
    (-2.07, -0.085, 0.35, 0.575), (-1.37, 0.105, 0.675, 0.73),
    (-0.63, 0.08, 0.72, 0.79), (0.77, 0.065, 0.68, 0.79),
    (1.40, 0.145, 0.52, 0.67), (1.98, 0.37, 0.28, 0.34),
    (2.31, 0.50, 0.215, 0.23), (3.12, 0.69, 0.145, 0.155),
    (3.99, 0.82, 0.105, 0.12), (4.17, 0.86, 0.07, 0.08),
], [paint, edge, belly], lambda s, j: 1 if j in (0, 1, 11) else 2 if 4 <= j <= 8 else 0,
    steps=[3, 3, 4, 3, 3, 3, 3, 2, 2, 2, 1])

loft('Main gearbox cowling', [(-1.04, 0.72, 0.07, 0.27), (-0.65, 0.80, 0.21, 0.41),
     (0.43, 0.80, 0.20, 0.41), (0.96, 0.69, 0.14, 0.31)], [edge, paint], lambda s, j: 0 if j < 2 or j > 9 else 1)


hull_patch = hull.patch


def polygon(name, project, points, mat, lift):
    # Sample broad panes and gaskets on the *same* curved skin rather than
    # bridging their corners with one flat face. Tiny latches stay single faces.
    pts = list(map(Vector, points))
    if len(pts) == 4:
        a,b,c,d = pts
        nu = max(1, ceil(4 * (b-a).length)); nv = max(1, ceil(4 * (d-a).length))
        params = [a.lerp(b,i/nu).lerp(d.lerp(c,i/nu),j/nv) for j in range(nv+1) for i in range(nu+1)]
        faces = [(k,k+1,k+nu+2,k+nu+1) for j in range(nv) for i in range(nu) for k in [j*(nu+1)+i]]
    else:
        # Clipped windscreen corner: project two concentric rings, not an n-gon.
        center = sum(pts,Vector((0,0)))/len(pts)
        rim = [p.lerp(pts[(i+1)%len(pts)],t/3) for i,p in enumerate(pts) for t in range(3)]
        n = len(rim)
        params = [center]+[center.lerp(p,.5) for p in rim]+rim
        faces = [(0,1+i,1+(i+1)%n) for i in range(n)] + [
            (1+i,1+i+n,1+(i+1)%n+n,1+(i+1)%n) for i in range(n)]
    obj = mesh(name,[project(u,v,lift) for u,v in params],faces,[mat])
    for face in obj.data.polygons:
        face.use_smooth = True
    if mat.name in WEAR:
        u0,v0 = map(min,zip(*points)); u1,v1 = map(max,zip(*points))
        finish_uv(obj, lambda face, _: [((params[i].x-u0)/(u1-u0), (params[i].y-v0)/(v1-v0)) for i in face.vertices])
    return obj


def panel(name, project, u0, u1, v0, v1, mat, lift):
    return polygon(name, project, [(u0, v0), (u1, v0), (u1, v1), (u0, v1)], mat, lift)


def radial(name, center, axis, rings, materials, bands, sides=16, caps=True):
    """Surface of revolution: (axial position, radius) rings in drawing order."""
    center, axis = Vector(center), Vector(axis).normalized()
    u = axis.cross(Vector((0, 0, 1))).normalized()
    v = axis.cross(u)
    points = [center + axis * along + r * (cos(i * 2*pi/sides)*u + sin(i * 2*pi/sides)*v)
              for along, r in rings for i in range(sides)]
    faces, indices = [], []
    for k, band in enumerate(bands):
        for i in range(sides):
            j = (i+1) % sides
            faces.append((k*sides+i, k*sides+j, (k+1)*sides+j, (k+1)*sides+i))
            indices.append(band)
    if caps:
        faces += [tuple(reversed(range(sides))), tuple(range(len(points)-sides, len(points)))]
        indices += [bands[0], bands[-1]]
    obj = mesh(name, points, faces, materials)
    for i, (face, index) in enumerate(zip(obj.data.polygons, indices)):
        face.material_index = index
        face.use_smooth = i < len(bands) * sides
    if any(mat.name in WEAR for mat in materials):
        lo, hi = min(x for x, _ in rings), max(x for x, _ in rings)

        def radial_uv(face, coords):
            t = face.index % sides / sides
            circumference = [t, t + 1/sides, t + 1/sides, t] if len(coords) == 4 else [0.5]*len(coords)
            return [(((pos - center).dot(axis) - lo)/(hi - lo), v) for pos, v in zip(coords, circumference)]

        finish_uv(obj, radial_uv)
    return obj


# Broad split windscreen with black seals, angled side panes and parked wipers.
front = hull_patch(2, 0)
for lo, hi in [(0.025, 0.465), (0.535, 0.975)]:
    outline = [(0.105, lo+0.036), (0.19, lo), (0.93, lo), (0.91, hi), (0.105, hi)]
    pane = [(0.15, lo+0.044), (0.22, lo+0.017), (0.895, lo+0.017), (0.875, hi-0.017), (0.15, hi-0.017)]
    polygon('Windscreen rubber surround', front, outline, seals, 0.010)
    polygon('Windscreen glazing', front, pane, glass, 0.017)
    arm = [front(u, v, 0.030) for u, v in [(0.14, lo+0.12), (0.28, lo+0.20), (0.47, lo+0.24)]]
    for a, b in zip(arm, arm[1:]):
        tube('Windscreen wiper arm', a, b, 0.010, anodized, sides=6)
    tube('Windscreen wiper blade', front(0.49, lo+0.08, 0.027), front(0.46, hi-0.08, 0.027), 0.014, seals, sides=6)

for j in [1, 2, 10, 11]:
    patch = hull_patch(2, j)
    panel('Wraparound window gasket', patch, 0.17, 0.96, 0.035, 0.965, seals, 0.009)
    panel('Wraparound glazing', patch, 0.22, 0.92, 0.067, 0.933, glass, 0.017)

for side in [-1, 1]:
    face = 3 if side == 1 else 9
    cabin = hull_patch(4, face)
    cockpit = hull_patch(3, face)
    # Patch winding mirrors naturally; v describes height from the roof on both sides.
    def oriented(project):
        return lambda u, v, lift: project(u, v if side == 1 else 1-v, lift)
    def patch_panel(name, project, u0, u1, v0, v1, mat, lift):
        if side < 0:
            v0, v1 = 1-v1, 1-v0
        return panel(name, project, u0, u1, v0, v1, mat, lift)

    patch_panel('Pilot door surround', cockpit, 0.06, 0.94, 0.04, 0.96, seals, 0.006)
    patch_panel('Pilot door skin', cockpit, 0.08, 0.92, 0.06, 0.94, door, 0.012)
    patch_panel('Pilot side window seal', cockpit, 0.13, 0.87, 0.10, 0.62, seals, 0.016)
    patch_panel('Pilot side glazing', cockpit, 0.16, 0.84, 0.13, 0.58, glass, 0.022)
    patch_panel('Lower pilot vision panel', cockpit, 0.13, 0.55, 0.70, 0.86, cabin_glass, 0.021)
    patch_panel('Sliding troop door perimeter', cabin, 0.085, 0.95, 0.05, 0.95, seals, 0.006)
    patch_panel('Sliding troop door skin', cabin, 0.095, 0.94, 0.075, 0.925, door, 0.013)
    for x in [0.16, 0.51]:
        patch_panel('Troop cabin window gasket', cabin, x, x+0.30, 0.15, 0.57, seals, 0.018)
        patch_panel('Troop cabin window', cabin, x+0.019, x+0.281, 0.18, 0.53, cabin_glass, 0.023)
    patch_panel('Recessed troop door handle', cabin, 0.145, 0.24, 0.64, 0.725, seals, 0.019)
    patch_panel('Troop door handle', cabin, 0.16, 0.226, 0.665, 0.70, anodized, 0.026)
    patch_panel('Sliding door rail', cabin, 0.02, 0.99, 0.955, 0.984, anodized, 0.014)
    for i in range(10):
        u = 0.12 + 0.079*i
        patch_panel('Flush panel fastener', cabin, u, u+0.011, 0.86, 0.883, primer, 0.017)
    for i in range(3):
        # Low-visibility service chevrons, not the insignia of a real unit.
        u = 0.68 + 0.055*i
        points = [(u, 0.66), (u+0.025, 0.66), (u+0.056, 0.77), (u+0.034, 0.77)]
        polygon('Low-visibility service marking', oriented(cabin), points if side == 1 else points[::-1], primer, 0.019)

    y = side * 0.585
    loft('Armored engine nacelle', [(-0.78, 0.76, 0.14, 0.20), (-0.61, 0.83, 0.22, 0.255),
         (-0.30, 0.85, 0.23, 0.27), (0.57, 0.84, 0.217, 0.25), (0.89, 0.80, 0.17, 0.19)],
         [nacelle], lambda s, j: 0, offset_y=y)
    radial('Shrouded engine intake', (-0.75, y, 0.78), (1, 0, 0),
           [(-0.044, 0.115), (-0.09, 0.122), (-0.105, 0.147), (-0.088, 0.166), (0.0, 0.17)],
           [paint, anodized, seals], [2, 1, 1, 0], caps=False)
    tube('Deep intake backing', (-0.8, y, 0.78), (-0.77, y, 0.78), 0.119, seals, sides=16)
    for shift in [-0.073, -0.036, 0.0, 0.036, 0.073]:
        half = sqrt(0.113**2 - shift**2)
        box('Intake louver', (-0.84, y, 0.78+shift), (0.024, 2*half, 0.010), anodized, 0)
    radial('Recessed exhaust outlet', (0.85, y, 0.81), (1, 0, 0),
           [(0, 0.151), (0.33, 0.143), (0.359, 0.133), (0.36, 0.106), (0.15, 0.104)],
           [exhaust, anodized, seals], [0, 0, 1, 2], caps=False)
    tube('Dark core of exhaust', (0.945, y, 0.81), (1.005, y, 0.81), 0.11, seals, sides=16)
    for i in range(5):
        box('Nacelle cooling slot', (0.02 + 0.069*i, side*0.845, 0.865), (0.043, 0.018, 0.080), seals, 0)

    # Wheeled sprung gear and cargo step, kept as independent parts in the source.
    wheel_y = side * 1.025
    loft('Main gear shoulder fairing', [(-1.32,-.36,.035,.04), (-1.12,-.40,.14,.145),
         (-.88,-.41,.145,.17), (-.68,-.36,.045,.065)], [belly], lambda s,j: 0, offset_y=side*.64)
    tube('Main gear trailing arm', (-1.12, side*0.62, -0.45), (-0.80, wheel_y, -0.91), 0.063, anodized, sides=10)
    tube('Main oleo cylinder', (-0.70, side*0.67, -0.43), (-0.765, side*0.88, -0.73), 0.058, belly, sides=10)
    tube('Main oleo piston', (-0.76, side*0.85, -0.69), (-0.80, wheel_y, -0.91), 0.034, metal, sides=10)
    radial('Main landing wheel', (-0.80, wheel_y, -0.91), (0, side, 0),
           [(-0.073, 0.115), (-0.101, 0.15), (-0.083, 0.183), (-0.045, 0.198), (0.046, 0.198),
            (0.088, 0.178), (0.106, 0.145), (0.102, 0.104), (0.121, 0.091), (0.124, 0.036)],
           [tire, anodized, metal], [1, 0, 0, 0, 0, 0, 0, 1, 2], sides=20)
    box('Troop boarding step', (-0.20, side*0.88, -0.62), (0.55, 0.19, 0.048), anodized, 0.017)
    for x in [-0.42, 0.01]:
        tube('Boarding step stay', (x, side*0.67, -0.45), (x, side*0.86, -0.61), 0.027, belly, sides=6)
    aft = hull_patch(5, face)
    patch_panel('Rear service access seam', aft, 0.16, 0.65, 0.27, 0.69, belly, 0.007)
    patch_panel('Rear service access cover', aft, 0.182, 0.628, 0.29, 0.67, door, 0.011)
    patch_panel('Rear service access latch', aft, 0.56, 0.61, 0.44, 0.53, anodized, 0.015)

# The underside crosses the lens; give its access covers their own silhouette
# and hardware so seam shadows remain visible at grazing angles.
for span, u0, u1 in [(3, 0.11, 0.91), (4, 0.07, 0.86)]:
    underside = hull_patch(span, 6)
    panel('Belly service cover recess', underside, u0, u1, 0.09, 0.91, seals, 0.006)
    panel('Belly service cover', underside, u0+0.023, u1-0.023, 0.13, 0.87, service, 0.013)
    for u in [u0+0.075, (u0+u1)/2, u1-0.075]:
        for v in [0.19, 0.81]:
            panel('Countersunk belly fastener', underside, u-0.012, u+0.012, v-0.017, v+0.017, anodized, 0.017)
    for v in [0.36, 0.64]:
        panel('Recessed belly cover latch', underside, u0+0.07, u0+0.16, v-0.045, v+0.045, seals, 0.015)
for side in [-1, 1]:
    tube('Belly blade antenna', (-1.38, side*0.25, -0.49), (-1.21, side*0.27, -0.75), 0.022, anodized, sides=6)
    lamp_patch = hull_patch(5, 3 if side == 1 else 9)
    box('Position lamp housing', lamp_patch(.21, .5, .014), (.108, .058, .064), belly, .018)
    box('Position lamp lens', lamp_patch(.21, .5, .044), (.072, .028, .036), red if side < 0 else green, .012)

# Two recessed lights and a dark radome seam make the nose read at lens distance.
for j in [4, 8]:
    chin = hull_patch(0, j)
    tube('Recessed landing light bezel', chin(.65,.5,-.015), chin(.65,.5,.018), .062, anodized, sides=12)
    tube('Landing light lens', chin(.65,.5,.018), chin(.65,.5,.024), .048, lamp, sides=12)
radome = hull_patch(1, 0)
panel('Radome access seam', radome, 0.67, 0.705, 0.04, 0.96, belly, 0.005)

# Fine geometry pass: shallow seams, fasteners, service wiring and flight hardware
# are deliberately small enough to batch into the existing airframe draw.
for side in [-1, 1]:
    face = 3 if side == 1 else 9
    cockpit = hull_patch(3, face)
    cabin = hull_patch(4, face)

    def detail_panel(name, project, u0, u1, v0, v1, mat, lift):
        if side < 0:
            v0, v1 = 1-v1, 1-v0
        return panel(name, project, u0, u1, v0, v1, mat, lift)

    # Break up the large painted side surfaces with structural panel joints.
    for u in [0.31, 0.67]:
        detail_panel('Fuselage vertical panel joint', cabin, u-0.006, u+0.006, 0.08, 0.91, belly, 0.014)
    for u in [0.22, 0.77]:
        detail_panel('Cabin inspection fastener row', cabin, u-0.012, u+0.012, 0.84, 0.875, primer, 0.018)
    for u in [0.12, 0.90]:
        detail_panel('Troop door hinge plate', cabin, u-0.018, u+0.018, 0.20, 0.34, anodized, 0.019)
        detail_panel('Troop door hinge plate', cabin, u-0.018, u+0.018, 0.58, 0.72, anodized, 0.019)
    detail_panel('Cargo door lower sill', cabin, 0.08, 0.95, 0.905, 0.935, anodized, 0.018)

    # Narrow engine service cable and a pair of attachment clamps.
    tube('Engine service cable', (-0.45, side*0.845, 0.94), (0.28, side*0.86, 0.98), 0.014, anodized, sides=6)

    # Small pitot probe and protective strut under each nose cheek.
    cheek = hull_patch(1, 2 if side == 1 else 10)(.52,.5,.0)
    elbow = cheek + Vector((-.04, side*.055, .045))
    tube('Nose pitot support', cheek, elbow, .019, anodized)
    tube('Nose pitot probe', elbow, elbow+Vector((-.30, side*.015, .012)), .011, metal)

# Tail fin braces catch highlights during the close pass.
for side in [-1, 1]:
    tube('Tail fin reinforcement brace', (3.16, side*0.07, 0.82), (3.72, side*0.075, 1.38), 0.020, anodized, sides=6)

tube('Tail wheel trailing arm', (2.66, 0, 0.48), (3.06, 0, -0.04), 0.057, belly)
tube('Tail wheel damper', (3.0, 0, 0.53), (3.06, 0, -0.02), 0.028, anodized)
radial('Tail landing wheel', (3.05, 0, -0.04), (0, 1, 0),
       [(-0.061, 0.057), (-0.054, 0.093), (-0.033, 0.113), (0.033, 0.113), (0.054, 0.093), (0.061, 0.057)],
       [tire, anodized], [1, 0, 0, 0, 1], sides=16)

fin = mesh('Swept tail fin', [(3.47, -0.1, 0.77), (4.13, -0.1, 0.82), (4.04, -0.06, 1.71), (3.81, -0.064, 1.72),
          (3.47, 0.1, 0.77), (4.13, 0.1, 0.82), (4.04, 0.06, 1.71), (3.81, 0.064, 1.72)],
          [(0,1,2,3), (7,6,5,4), (0,4,5,1), (1,5,6,2), (2,6,7,3), (3,7,4,0)], [paint])
finish_uv(fin)
bevel(fin, 0.027)
box('Horizontal stabilizer', (3.23, 0, 0.72), (0.52, 1.67, 0.103), paint, 0.05)
box('Tail marking', (3.93, 0, 1.58), (0.28, 0.145, 0.10), stripe, 0.022)
box('Tail lamp', (4.025, 0, 1.702), (0.12, 0.10, 0.10), red, 0.033)

tube('Rotor mast', (-0.18, 0, 0.93), (-0.18, 0, 1.24), 0.106, metal)
main = pivot('MainRotor', (-0.18, 0, 1.23), root)
tube('Machined rotor head', (0, 0, -0.073), (0, 0, 0.079), 0.184, metal, main, sides=12)
tube('Rotor hub cap', (0, 0, 0.061), (0, 0, 0.108), 0.105, anodized, main, sides=10)

# Six visible rotor-head bolts add scale without changing the rotor pivot names.
for i in range(6):
    angle = i * pi / 3
    box('Rotor head bolt', (.135*cos(angle), .135*sin(angle), .082),
        (0.038, 0.030, 0.030), metal, 0.006, main)

for i in range(4):
    blade = pivot(f'Blade {i + 1}', (0, 0, 0), main)
    blade.rotation_euler.z = i * pi / 2
    box('Articulated blade grip', (0.28, 0, 0.0), (0.34, 0.16, 0.078), anodized, 0.017, blade)
    tube('Pitch link', (0.10, -0.08, 0.03), (0.57, -0.08, 0.039), 0.025, metal, blade, sides=6)
    # Rounded leading edge and a thin trailing edge instead of a flat plank.
    # The outer span sweeps aft and twists slightly down towards the tip.
    sections = [(.40,.00,.125,.019), (.82,.01,.20,.023), (3.23,.00,.205,.018),
                (3.45,-.018,.19,.015), (3.68,-.085,.125,.010), (3.76,-.115,.065,.006)]
    contour = [(-.5,0),(-.34,.83),(-.02,1),(.50,0),(-.08,-.43),(-.40,-.38)]
    points = [(x, y+c*t, h*z - .012*(x-.4)*t) for x,y,c,h in sections for t,z in contour]
    n = len(contour)
    faces = [tuple(range(n))] + [(k+j,k+n+j,k+n+(j+1)%n,k+(j+1)%n)
        for k in range(0,len(points)-n,n) for j in range(n)] + [tuple(reversed(range(len(points)-n,len(points))))]
    leaf = mesh('Twisted composite blade', points, faces, [rotor_paint, stripe] if i%2 == 0 else [rotor_paint], blade)
    for face in leaf.data.polygons[1:-1]:
        face.use_smooth = True
        if i%2 == 0 and (face.index-1)//n == 3:
            face.material_index = 1

tail = pivot('TailRotor', (3.86, 0.159, 0.98), root)
tube('Tail hub', (0, -0.06, 0), (0, 0.06, 0), 0.072, metal, tail)
for i in range(3):
    blade = pivot(f'Tail blade {i + 1}', (0, 0, 0), tail)
    blade.rotation_euler.y = i * 2*pi/3
    box('Tail rotor blade', (0.289, 0.046, 0), (0.475, 0.03, 0.093), rotor_paint, 0.013, blade)

def export_model():
    # Keep the Blender parts individually editable; batch evaluated meshes per
    # pivot in the browser so panels and fasteners do not cost one draw each.
    depsgraph = bpy.context.evaluated_depsgraph_get()
    groups = [(obj, [child for child in obj.children if child.type == 'MESH'])
              for obj in [root, *root.children_recursive] if obj.type == 'EMPTY']
    batches, temporary_meshes = [], []
    names = {'UtilityHelicopter': 'Airframe surfaces', 'MainRotor': 'Main rotor hub', 'TailRotor': 'Tail rotor hub'}
    try:
        for parent, parts in groups:
            if not parts:
                continue
            bpy.ops.object.select_all(action='DESELECT')
            batch = bpy.data.objects.new(names.get(parent.name, f'{parent.name} surfaces'), bpy.data.meshes.new(parent.name))
            scene.collection.objects.link(batch)
            batch.parent = parent
            batches.append(batch)
            temporary_meshes.append(batch.data)
            for part in parts:
                data = bpy.data.meshes.new_from_object(part.evaluated_get(depsgraph), depsgraph=depsgraph)
                temporary_meshes.append(data)
                copy = bpy.data.objects.new(part.name, data)
                scene.collection.objects.link(copy)
                copy.parent = parent
                copy.matrix_basis = part.matrix_basis.copy()
                copy.select_set(True)
            batch.select_set(True)
            bpy.context.view_layer.objects.active = batch
            bpy.ops.object.join()
        bpy.ops.object.select_all(action='DESELECT')
        for obj in [*(parent for parent, _ in groups), *batches]:
            obj.select_set(True)
        bpy.context.view_layer.objects.active = root
        bpy.ops.export_scene.gltf(filepath=str(ASSETS / 'utility-helicopter.glb'), export_format='GLB',
                                 use_selection=True, export_animations=False, export_shared_accessors=True)
    finally:
        for obj in batches:
            bpy.data.objects.remove(obj, do_unlink=True)
        for data in temporary_meshes:
            if not data.users:
                bpy.data.meshes.remove(data)


export_model()

# A studio scene in the editable source makes it easy to evaluate the silhouette.
def aim(obj, target):
    obj.rotation_euler = (Vector(target) - obj.location).to_track_quat('-Z', 'Y').to_euler()


bpy.ops.object.camera_add(location=(-6.7, 10.9, 4.1))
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
bpy.ops.mesh.primitive_plane_add(size=200, location=(0, 0, -1.20))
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
    camera.location = (-8.8, 5.8, 1.35)
    camera.data.ortho_scale = 6.5
    aim(camera, (-0.10, 0, 0.48))
    scene.render.filepath = str(WORK / 'utility-helicopter-approach.png')
    bpy.ops.render.render(write_still=True)
