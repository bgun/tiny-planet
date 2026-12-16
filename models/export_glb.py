"""
Exports every model object in the .blend files here to game/public/models/<object name>.glb.

    npm run models:export
    # or: /Applications/Blender.app/Contents/MacOS/Blender --background --python models/export_glb.py

Each mesh object is exported on its own, moved to the origin (the .blend files lay models out side by side;
that layout is restored and never saved). Objects whose names start with "_" are skipped (scratch/helpers).
"""

import glob
import os

import bpy

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "..", "game", "public", "models")
os.makedirs(OUT, exist_ok=True)

exported = []
for blend in sorted(glob.glob(os.path.join(HERE, "*.blend"))):
    bpy.ops.wm.open_mainfile(filepath=blend)
    for obj in [o for o in bpy.data.objects if o.type == "MESH" and not o.name.startswith("_")]:
        saved = obj.location.copy()
        obj.location = (0.0, 0.0, 0.0)
        bpy.ops.object.select_all(action="DESELECT")
        obj.select_set(True)
        bpy.context.view_layer.objects.active = obj
        bpy.ops.export_scene.gltf(
            filepath=os.path.join(OUT, f"{obj.name}.glb"),
            export_format="GLB",
            use_selection=True,
            export_apply=True,
            export_yup=True,
            export_materials="EXPORT",
            export_extras=False,
        )
        obj.location = saved
        exported.append(f"{os.path.basename(blend)}:{obj.name}")

print("exported", len(exported), "models:", ", ".join(exported))
