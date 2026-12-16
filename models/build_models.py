"""
Generates the STARTING low-poly models as editable .blend files. Run once:

    /Applications/Blender.app/Contents/MacOS/Blender --background --python models/build_models.py

⚠ Re-running OVERWRITES units.blend, settlements.blend and buildings.blend (and your edits).
After that, edit the .blend files in Blender and run export_glb.py to update the game.

Conventions (see models/README.md):
- One object per model, named like the game id (e.g. "warrior", "settlement_2"), in a collection of the same name.
- Origin at the base center; about 1 Blender unit tall; Z up (the exporter converts to glTF's Y up).
- Flat shading; colors come from the shared materials below. "team" is recolored per player by the game.
"""

import math
import os

import bpy

HERE = os.path.dirname(os.path.abspath(__file__))

PALETTE = {
    "team": (0.85, 0.15, 0.15),  # placeholder; the game swaps in the player's color
    "skin": (0.93, 0.74, 0.58),
    "wood": (0.45, 0.28, 0.14),
    "wood_light": (0.70, 0.52, 0.30),
    "stone": (0.66, 0.64, 0.60),
    "stone_dark": (0.42, 0.40, 0.38),
    "metal": (0.75, 0.77, 0.80),
    "plaster": (0.93, 0.89, 0.80),
    "roof": (0.62, 0.30, 0.20),
    "straw": (0.86, 0.72, 0.36),
    "crop": (0.55, 0.70, 0.25),
    "horse": (0.48, 0.32, 0.20),
    "dark": (0.12, 0.11, 0.10),
    "gold": (0.95, 0.75, 0.25),
}


# --- Scene helpers -------------------------------------------------------------------------------


def reset_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def material(name):
    mat = bpy.data.materials.get(name)
    if mat:
        return mat
    mat = bpy.data.materials.new(name)
    if hasattr(mat, "use_nodes") and not mat.use_nodes:
        mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    r, g, b = PALETTE[name]
    bsdf.inputs["Base Color"].default_value = (r, g, b, 1.0)
    bsdf.inputs["Roughness"].default_value = 0.9
    mat.diffuse_color = (r, g, b, 1.0)  # viewport solid-mode color
    return mat


def _finish(obj, mat_name, loc, rot=(0, 0, 0)):
    obj.location = loc
    obj.rotation_euler = rot
    obj.data.materials.append(material(mat_name))
    return obj


def box(size, loc, mat, rot=(0, 0, 0)):
    bpy.ops.mesh.primitive_cube_add(size=1)
    o = bpy.context.active_object
    o.scale = size
    return _finish(o, mat, loc, rot)


def cyl(r, h, loc, mat, verts=8, rot=(0, 0, 0)):
    bpy.ops.mesh.primitive_cylinder_add(vertices=verts, radius=r, depth=h)
    return _finish(bpy.context.active_object, mat, loc, rot)


def cone(r, h, loc, mat, verts=8, r2=0.0, rot=(0, 0, 0)):
    bpy.ops.mesh.primitive_cone_add(vertices=verts, radius1=r, radius2=r2, depth=h)
    return _finish(bpy.context.active_object, mat, loc, rot)


def ball(r, loc, mat, subdiv=1):
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=subdiv, radius=r)
    return _finish(bpy.context.active_object, mat, loc)


def house(x, y, w=0.36, d=0.3, h=0.28, rot=0.0, roof="team", wall="plaster"):
    """A little house: box walls with a pyramid-ish roof."""
    box((w, d, h), (x, y, h / 2), wall, (0, 0, rot))
    cone(max(w, d) * 0.78, h * 0.75, (x, y, h + h * 0.37), roof, verts=4, rot=(0, 0, rot + math.pi / 4))


def ring(radius, count, make):
    """Call make(x, y, angle) at `count` points around a circle."""
    for i in range(count):
        a = 2 * math.pi * i / count
        make(radius * math.cos(a), radius * math.sin(a), a)


def model(name, offset_x, build):
    """Build parts, join them into one object at the origin, then shift it along X for the overview."""
    coll = bpy.data.collections.new(name)
    bpy.context.scene.collection.children.link(coll)
    layer = bpy.context.view_layer.layer_collection.children[name]
    bpy.context.view_layer.active_layer_collection = layer
    build()
    parts = list(coll.objects)
    bpy.ops.object.select_all(action="DESELECT")
    for p in parts:
        p.select_set(True)
    bpy.context.view_layer.objects.active = parts[0]
    bpy.ops.object.join()
    obj = bpy.context.active_object
    obj.name = obj.data.name = name
    # Apply transforms so the mesh itself sits at the origin with its base at z=0, then lay it out along X.
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    for poly in obj.data.polygons:
        poly.use_smooth = False
    obj.location.x = offset_x
    return obj


def save(filename):
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(HERE, filename))


# --- Units ---------------------------------------------------------------------------------------


def person(x=0.0, y=0.0, body="team", scale=1.0):
    s = scale
    cone(0.16 * s, 0.42 * s, (x, y, 0.21 * s), body, verts=6, r2=0.1 * s)  # tunic
    ball(0.1 * s, (x, y, 0.52 * s), "skin")  # head


def warrior():
    person()
    cyl(0.025, 0.45, (0.2, 0.0, 0.32), "wood", verts=5, rot=(0, 0.35, 0))  # club
    ball(0.055, (0.27, 0.0, 0.53), "wood", subdiv=0)


def archer():
    person()
    cone(0.11, 0.12, (0, 0, 0.64), "team", verts=6)  # hood
    # Bow: three short staves in an arc, plus a string.
    for i, (z, ry) in enumerate([(0.18, 0.5), (0.36, 0.0), (0.54, -0.5)]):
        box((0.03, 0.03, 0.2), (0.22 + (0.03 if i == 1 else 0.0), 0.0, z), "wood", (0, ry, 0))
    box((0.008, 0.008, 0.42), (0.17, 0.0, 0.36), "plaster")


def swordsman():
    person()
    cone(0.12, 0.14, (0, 0, 0.66), "metal", verts=6)  # helmet
    box((0.03, 0.012, 0.38), (0.22, 0.0, 0.4), "metal")  # blade
    box((0.1, 0.02, 0.02), (0.22, 0.0, 0.22), "dark")  # crossguard
    cyl(0.14, 0.03, (-0.16, 0.0, 0.3), "team", verts=8, rot=(0, math.pi / 2, 0))  # shield
    ball(0.035, (-0.18, 0.0, 0.3), "metal", subdiv=0)


def horseman():
    box((0.5, 0.2, 0.2), (0, 0, 0.34), "horse")  # body
    for x in (-0.18, 0.18):
        for y in (-0.07, 0.07):
            box((0.06, 0.06, 0.26), (x, y, 0.13), "horse")  # legs
    box((0.1, 0.12, 0.26), (0.26, 0, 0.5), "horse", (0, -0.5, 0))  # neck
    box((0.18, 0.1, 0.1), (0.34, 0, 0.6), "horse")  # head
    box((0.08, 0.04, 0.2), (-0.28, 0, 0.32), "dark", (0, 0.6, 0))  # tail
    person(0.0, 0.0, scale=0.8)
    # Lift the rider onto the saddle by building them higher instead.
    for o in list(bpy.context.view_layer.active_layer_collection.collection.objects)[-2:]:
        o.location.z += 0.42
    box((0.02, 0.02, 0.6), (0.12, 0.12, 0.75), "wood", (0.0, 0.4, 0))  # lance
    cone(0.03, 0.08, (0.24, 0.12, 1.02), "metal", verts=4, rot=(0, 0.4, 0))


# --- Settlements (levels 1–4) --------------------------------------------------------------------


def settlement_houses():
    house(-0.22, -0.12, rot=0.3)
    house(0.2, -0.16, w=0.3, rot=-0.2)
    house(0.0, 0.24, w=0.4, d=0.32, h=0.34, rot=0.1)


def settlement_1():
    settlement_houses()


def settlement_2():
    """Stronghold: houses + wooden palisade."""
    settlement_houses()
    ring(0.6, 22, lambda x, y, a: cone(0.045, 0.34, (x, y, 0.17), "wood", verts=5, r2=0.02))
    box((0.14, 0.16, 0.42), (0.6, 0.0, 0.21), "wood_light")  # gate post


def tower(x, y, r=0.11, h=0.7, roof="team"):
    cyl(r, h, (x, y, h / 2), "stone", verts=8)
    cone(r * 1.35, h * 0.35, (x, y, h + h * 0.17), roof, verts=8)


def stone_wall(radius, height, segments=12, thick=0.08):
    seg_len = 2 * math.pi * radius / segments * 1.05

    def piece(x, y, a):
        box((thick, seg_len, height), (x, y, height / 2), "stone", (0, 0, a))
        box((thick * 1.2, seg_len * 0.3, 0.06), (x, y, height + 0.03), "stone_dark", (0, 0, a))  # crenel

    ring(radius, segments, piece)


def settlement_3():
    """Fortress: houses + stone wall + two towers."""
    settlement_houses()
    stone_wall(0.62, 0.26)
    tower(0.62, 0.0)
    tower(-0.62, 0.0)


def settlement_4():
    """Citadel: taller walls, four towers, a central keep and a banner."""
    house(-0.3, -0.2, rot=0.3)
    house(0.32, -0.22, w=0.3, rot=-0.2)
    house(-0.28, 0.3, w=0.3, rot=0.6)
    box((0.34, 0.34, 0.62), (0.08, 0.1, 0.31), "stone")  # keep
    box((0.4, 0.4, 0.06), (0.08, 0.1, 0.65), "stone_dark")
    cyl(0.012, 0.4, (0.08, 0.1, 0.88), "dark", verts=4)  # flagpole
    box((0.2, 0.01, 0.12), (0.18, 0.1, 1.0), "team")  # banner
    stone_wall(0.7, 0.36, segments=14, thick=0.1)
    ring(0.7, 4, lambda x, y, a: tower(x, y, r=0.13, h=0.85))


# --- Buildings -----------------------------------------------------------------------------------


def farm():
    house(-0.12, 0.05, w=0.34, d=0.26, h=0.24, roof="roof", wall="wood_light")  # barn
    for i, y in enumerate((-0.3, -0.18, 0.3)):
        box((0.5, 0.08, 0.05), (0.15, y, 0.025), "crop" if i % 2 == 0 else "straw")
    cone(0.08, 0.14, (0.3, 0.12, 0.07), "straw", verts=6)  # haystack


def granary():
    farm()
    cyl(0.13, 0.42, (0.28, 0.12, 0.21), "plaster", verts=8)  # silo
    cone(0.16, 0.14, (0.28, 0.12, 0.49), "team", verts=8)


def lumber_camp():
    house(0.15, 0.15, w=0.26, d=0.22, h=0.2, roof="wood", wall="wood_light")
    for i in range(3):
        cyl(0.05, 0.42, (-0.15, -0.12 + i * 0.1, 0.05), "wood", verts=6, rot=(0, math.pi / 2, 0))
    for i in range(2):
        cyl(0.05, 0.42, (-0.15, -0.07 + i * 0.1, 0.13), "wood", verts=6, rot=(0, math.pi / 2, 0))
    box((0.02, 0.02, 0.2), (0.32, -0.2, 0.1), "wood")  # axe handle
    box((0.08, 0.02, 0.05), (0.32, -0.2, 0.2), "metal")


def quarry():
    for i, (x, y, s) in enumerate([(-0.15, -0.1, 0.2), (0.12, -0.12, 0.16), (0.0, 0.15, 0.24), (0.22, 0.12, 0.12)]):
        box((s, s * 0.9, s * 0.8), (x, y, s * 0.4), "stone" if i % 2 == 0 else "stone_dark", (0, 0, i * 0.4))
    cyl(0.015, 0.3, (-0.28, 0.2, 0.15), "wood", verts=4, rot=(0.4, 0, 0))  # pickaxe handle
    box((0.14, 0.02, 0.025), (-0.28, 0.25, 0.28), "metal")


def mine():
    box((0.5, 0.3, 0.32), (0, 0.06, 0.16), "stone_dark")  # rock face
    box((0.2, 0.04, 0.22), (0, -0.1, 0.11), "dark")  # tunnel mouth
    box((0.04, 0.04, 0.26), (-0.12, -0.12, 0.13), "wood")
    box((0.04, 0.04, 0.26), (0.12, -0.12, 0.13), "wood")
    box((0.3, 0.05, 0.04), (0, -0.12, 0.27), "wood")
    box((0.16, 0.1, 0.08), (0.05, -0.32, 0.08), "wood")  # cart
    box((0.12, 0.08, 0.04), (0.05, -0.32, 0.14), "gold")
    box((0.6, 0.02, 0.01), (0, -0.25, 0.005), "metal", (0, 0, math.pi / 2))  # rail


def library():
    box((0.56, 0.4, 0.06), (0, 0, 0.03), "stone")  # base
    ring(0.24, 8, lambda x, y, a: cyl(0.03, 0.32, (x * 1.0, y * 0.75, 0.22), "plaster", verts=6))
    box((0.36, 0.26, 0.3), (0, 0, 0.21), "plaster")
    box((0.58, 0.42, 0.05), (0, 0, 0.4), "stone")
    cone(0.42, 0.14, (0, 0, 0.5), "team", verts=4, rot=(0, 0, math.pi / 4))


def barracks():
    box((0.6, 0.28, 0.24), (0, 0, 0.12), "wood_light")
    cone(0.43, 0.14, (0, 0, 0.31), "roof", verts=4, rot=(0, 0, math.pi / 4))
    cyl(0.012, 0.5, (0.36, 0.2, 0.25), "dark", verts=4)  # flagpole
    box((0.14, 0.01, 0.09), (0.43, 0.2, 0.44), "team")  # flag
    box((0.03, 0.03, 0.18), (-0.36, -0.2, 0.09), "wood")  # training dummy
    box((0.14, 0.03, 0.03), (-0.36, -0.2, 0.15), "wood")


def monument():
    box((0.36, 0.36, 0.08), (0, 0, 0.04), "stone")
    box((0.26, 0.26, 0.06), (0, 0, 0.11), "stone_dark")
    cone(0.1, 0.8, (0, 0, 0.54), "plaster", verts=4, r2=0.04, rot=(0, 0, math.pi / 4))
    cone(0.05, 0.08, (0, 0, 0.98), "gold", verts=4, rot=(0, 0, math.pi / 4))


def wall():
    """One fortified-hex wall segment, 1 unit long along X (the game stretches it to the edge length)."""
    box((1.0, 0.12, 0.3), (0, 0, 0.15), "stone")
    for i in range(5):
        box((0.12, 0.14, 0.08), (-0.4 + i * 0.2, 0, 0.34), "stone_dark")


# --- Build all three files -----------------------------------------------------------------------

FILES = {
    "units.blend": [("warrior", warrior), ("archer", archer), ("swordsman", swordsman), ("horseman", horseman)],
    "settlements.blend": [
        ("settlement_1", settlement_1),
        ("settlement_2", settlement_2),
        ("settlement_3", settlement_3),
        ("settlement_4", settlement_4),
        ("wall", wall),
    ],
    "buildings.blend": [
        ("farm", farm),
        ("granary", granary),
        ("lumberCamp", lumber_camp),
        ("quarry", quarry),
        ("mine", mine),
        ("library", library),
        ("barracks", barracks),
        ("monument", monument),
    ],
}

for filename, models in FILES.items():
    reset_scene()
    for i, (name, build) in enumerate(models):
        model(name, i * 2.0, build)
    save(filename)
    print(f"saved {filename}: {', '.join(n for n, _ in models)}")
