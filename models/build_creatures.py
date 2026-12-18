"""
Generates creatures.blend (currently: the wolf). Run once:

    /Applications/Blender.app/Contents/MacOS/Blender --background --python models/build_creatures.py

⚠ Re-running OVERWRITES creatures.blend (and your edits). It doesn't touch the other .blend files.
Then run export_glb.py (npm run models:export) to update the game.

Same conventions as build_models.py. The "eyes" material glows in the game (it's drawn unlit and bright).
"""

import math
import os

import bpy

HERE = os.path.dirname(os.path.abspath(__file__))

PALETTE = {
    "fur": (0.42, 0.42, 0.45),
    "fur_dark": (0.24, 0.24, 0.27),
    "fur_light": (0.66, 0.65, 0.66),
    "eyes": (1.0, 0.14, 0.08),
}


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
    if name == "eyes":
        bsdf.inputs["Emission Color"].default_value = (r, g, b, 1.0)
        bsdf.inputs["Emission Strength"].default_value = 4.0
    mat.diffuse_color = (r, g, b, 1.0)
    return mat


def _finish(obj, mat_name, loc, rot=(0, 0, 0)):
    obj.location = loc
    obj.rotation_euler = rot
    obj.data.materials.append(material(mat_name))
    return obj


def box(size, loc, mat, rot=(0, 0, 0)):
    bpy.ops.mesh.primitive_cube_add(size=1)
    obj = bpy.context.active_object
    obj.scale = size
    return _finish(obj, mat, loc, rot)


def cone(r, h, loc, mat, verts=4, r2=0.0, rot=(0, 0, 0)):
    bpy.ops.mesh.primitive_cone_add(vertices=verts, radius1=r, radius2=r2, depth=h)
    return _finish(bpy.context.active_object, mat, loc, rot)


def wolf():
    """A lean low-poly wolf facing +Y, about 0.6 tall at the ears."""
    box((0.2, 0.5, 0.2), (0, 0, 0.32), "fur")  # body
    box((0.22, 0.2, 0.22), (0, 0.16, 0.34), "fur_light")  # chest ruff
    for x in (-0.06, 0.06):
        for y in (-0.18, 0.18):
            box((0.06, 0.06, 0.24), (x, y, 0.12), "fur_dark")  # legs
    box((0.16, 0.16, 0.15), (0, 0.33, 0.45), "fur")  # head
    box((0.09, 0.14, 0.08), (0, 0.45, 0.41), "fur_light")  # snout
    box((0.04, 0.03, 0.03), (0, 0.53, 0.43), "fur_dark")  # nose
    for x in (-0.05, 0.05):
        cone(0.035, 0.1, (x, 0.3, 0.56), "fur_dark")  # ears
        box((0.035, 0.02, 0.025), (x, 0.415, 0.475), "eyes")  # glowing eyes
    cone(0.06, 0.3, (0, -0.33, 0.34), "fur_dark", rot=(math.radians(-115), 0, 0))  # tail


def model(name, build):
    coll = bpy.data.collections.new(name)
    bpy.context.scene.collection.children.link(coll)
    bpy.context.view_layer.active_layer_collection = bpy.context.view_layer.layer_collection.children[name]
    build()
    parts = list(coll.objects)
    bpy.ops.object.select_all(action="DESELECT")
    for p in parts:
        p.select_set(True)
    bpy.context.view_layer.objects.active = parts[0]
    bpy.ops.object.join()
    obj = bpy.context.active_object
    obj.name = obj.data.name = name
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    for poly in obj.data.polygons:
        poly.use_smooth = False
    return obj


bpy.ops.wm.read_factory_settings(use_empty=True)
model("wolf", wolf)
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(HERE, "creatures.blend"))
print("saved creatures.blend: wolf")
