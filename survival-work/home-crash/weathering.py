"""Bake the helicopter's authored UV wear into two compact, packed glTF textures."""
from pathlib import Path
from struct import pack
from tempfile import TemporaryDirectory
from zlib import compress, crc32

import bpy
import numpy as np

TILE = 128
PAD = 4
COLS, ROWS = 4, 2


def _png(rgb):
    def chunk(tag, data):
        return pack('>I', len(data)) + tag + data + pack('>I', crc32(tag + data))

    height, width, _ = rgb.shape
    # PNG Sub prediction (left component) keeps the smooth, fine-grained wear small.
    residual = rgb.copy()
    residual[:, 1:] -= rgb[:, :-1]
    data = b''.join(b'\x01' + row.tobytes() for row in residual)
    return (b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', pack('>2I5B', width, height, 8, 2, 0, 0, 0))
            + chunk(b'IDAT', compress(data, 9)) + chunk(b'IEND', b''))


def build_atlas(surfaces):
    """Each tile has its original base tint, a coarse finish, and part-specific wear."""
    assert len(surfaces) <= COLS * ROWS
    size = TILE - PAD * 2
    v, u = np.mgrid[0:size, 0:size] / (size - 1)
    rng = np.random.default_rng(871934)

    def field(nx, ny):
        samples = rng.uniform(-1, 1, (ny + 1, nx + 1))
        x, y = u * (nx - 0.001), v * (ny - 0.001)
        i, j = x.astype(int), y.astype(int)
        a, b = x - i, y - j
        a, b = a*a*(3-2*a), b*b*(3-2*b)
        return ((samples[j, i]*(1-a) + samples[j, i+1]*a)*(1-b)
                + (samples[j+1, i]*(1-a) + samples[j+1, i+1]*a)*b)

    def smooth(lo, hi, value):
        t = np.clip((value - lo) / (hi - lo), 0, 1)
        return t*t*(3-2*t)

    def mix(rgb, color, mask):
        mask = np.asarray(mask)[..., None]
        return rgb * (1 - mask) + np.asarray(color) * mask

    color_atlas = np.zeros((TILE * ROWS, TILE * COLS, 3), dtype=np.uint8)
    pbr_atlas = np.zeros_like(color_atlas)
    for index, (mat, kind) in enumerate(surfaces):
        shader = mat.node_tree.nodes.get('Principled BSDF')
        base = np.array(shader.inputs['Base Color'].default_value[:3])
        base_rough = shader.inputs['Roughness'].default_value
        base_metal = shader.inputs['Metallic'].default_value
        broad, grain, flecks = field(5, 6), field(26, 29), field(73, 79)
        run = field(35, 4)
        rgb = base * (1 + .14*broad + .045*grain + .021*flecks)[..., None]
        rough = base_rough + .055*broad + .024*grain
        metal = np.zeros_like(u) + base_metal

        if kind == 'alloy':
            # Heat tint along the exhaust outlet; fine machining marks in the alloy.
            bands = smooth(.44, .90, u + .028*broad)
            rgb = mix(rgb, (.17, .087, .037), (.48 + .22*run) * smooth(.08, .64, u) * (1 - bands))
            rgb = mix(rgb, (.032, .029, .037), bands * (.78 + .13*broad))
            rgb *= (1 + .18*field(4, 61))[..., None]
            rough += .17*bands
        else:
            rim = np.minimum(np.minimum(u, 1-u), np.minimum(v, 1-v))
            border = 1 - smooth(.012, .12 if kind == 'cover' else .077, rim)
            dirt = smooth(.12, .72, .58*broad + .44*run + .45*border) * .39
            rgb = mix(rgb, (.025, .025, .016), dirt)
            if kind == 'nacelle':
                soot = smooth(.62, .96, u + .060*broad + .024*grain) * (.86 + .09*run)
                rgb = mix(rgb, (.014, .014, .013), soot)
                rough += .13*soot
            # Isolated shallow nicks expose warm primer, with cool bare alloy inside.
            erosion = .55*grain + .22*flecks + .22*broad + border * (.50 if kind == 'cover' else .37)
            primer = smooth(.52, .72, erosion)
            chip = smooth(.68, .82, erosion)
            rgb = mix(rgb, (.18, .131, .061), primer * .65)
            rgb = mix(rgb, (.21, .22, .20), chip * .64)
            rough = rough * (1 - chip * .51) + .08*dirt
            metal = metal + (.79 - metal) * chip
            # Directional drag scratches, distinct from random paint flecks.
            for _ in range(17 if kind == 'cover' else 12):
                x, y = rng.uniform(.055, .945, 2)
                length = rng.uniform(.012, .10)
                along = (u - x) / length
                transverse = np.abs(v - y - rng.uniform(-.45, .45)*(u-x))
                scratch = (1 - smooth(.12, 1, np.abs(along))) * (1 - smooth(.0018, .008, transverse))
                scratch *= (.28 + .14*flecks)
                rgb = mix(rgb, (.28, .30, .29), scratch)
                rough -= .19*scratch
                metal += .46*scratch * (1 - metal)

        srgb = np.where(rgb < .0031308, rgb*12.92, 1.055*np.maximum(rgb, 0)**(1/2.4)-.055)
        pbr = np.stack([np.ones_like(u), rough, metal], axis=-1)
        row, col = divmod(index, COLS)
        region = (slice(row*TILE, (row+1)*TILE), slice(col*TILE, (col+1)*TILE))
        for dest, values, levels in [(color_atlas, srgb, 95), (pbr_atlas, pbr, 47)]:
            # Fine albedo steps; coarser material channels filter smoothly between texels.
            mapped = np.rint(np.rint(np.clip(values, 0, 1) * levels) * (255/levels)).astype(np.uint8)
            dest[region] = np.pad(mapped, ((PAD, PAD), (PAD, PAD), (0, 0)), mode='edge')

    def load(directory, name, rgb, space):
        path = Path(directory) / f'{name}.png'
        path.write_bytes(_png(rgb))
        image = bpy.data.images.load(str(path))
        image.colorspace_settings.name = space
        image.pack()
        image.filepath = '//' + path.name
        return image

    with TemporaryDirectory() as directory:
        color = load(directory, 'Airframe weathered finish', color_atlas, 'sRGB')
        pbr = load(directory, 'Airframe wear roughness and metal', pbr_atlas, 'Non-Color')

    for mat, _ in surfaces:
        nodes, links = mat.node_tree.nodes, mat.node_tree.links
        shader = nodes.get('Principled BSDF')
        albedo = nodes.new('ShaderNodeTexImage')
        albedo.image, albedo.location = color, (-480, 280)
        packed = nodes.new('ShaderNodeTexImage')
        packed.image, packed.location = pbr, (-480, -30)
        uv = nodes.new('ShaderNodeUVMap')
        uv.uv_map, uv.location = 'UVMap', (-720, 220)
        links.new(uv.outputs['UV'], albedo.inputs['Vector'])
        links.new(uv.outputs['UV'], packed.inputs['Vector'])
        split = nodes.new('ShaderNodeSeparateColor')
        split.location = (-180, -30)
        links.new(albedo.outputs['Color'], shader.inputs['Base Color'])
        links.new(packed.outputs['Color'], split.inputs['Color'])
        links.new(split.outputs['Green'], shader.inputs['Roughness'])
        links.new(split.outputs['Blue'], shader.inputs['Metallic'])
    return {mat.name: i for i, (mat, _) in enumerate(surfaces)}


def atlas_uv(index, u, v):
    row, col = divmod(index, COLS)
    stride = TILE - 2 * PAD - 1
    return ((col*TILE + PAD + .5 + u*stride)/(COLS*TILE),
            1 - (row*TILE + PAD + .5 + (1-v)*stride)/(ROWS*TILE))
