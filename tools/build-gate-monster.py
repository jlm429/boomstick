"""Run in Blender 5.3 with -- <private FBX folder> <output.glb>."""

from pathlib import Path
import sys

import bpy

source, output = map(Path, sys.argv[sys.argv.index("--") + 1 :])
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene


def import_rig(name):
    bpy.ops.import_scene.fbx(
        filepath=str(source / (name + ".fbx")), use_image_search=False
    )
    return next(obj for obj in bpy.context.selected_objects if obj.type == "ARMATURE")


rig = import_rig("Ch25_nonPBR")
rig.animation_data_clear()
for action in list(bpy.data.actions):
    bpy.data.actions.remove(action)
for name in ("Attack", "Run", "Death"):
    actor = import_rig(name)
    assert set(rig.data.bones.keys()) == set(actor.data.bones.keys())
    action = actor.animation_data.action
    action.name = name
    tracks = rig.animation_data_create().nla_tracks
    track = tracks.new()
    track.name = name
    track.strips.new(name, 0, action)
    bpy.data.objects.remove(actor, do_unlink=True)
scene.frame_set(0)

# Keep the two authored color and normal pairs. The gate is lit as rough
# stone and skin, without the FBX's legacy specular and shininess maps.
for material in bpy.data.materials:
    tree = material.node_tree
    shader = next(n for n in tree.nodes if n.type == "BSDF_PRINCIPLED")
    for name, value in (("Metallic", 0.04), ("Roughness", 0.72), ("Specular IOR Level", 0.4)):
        socket = shader.inputs[name]
        for link in list(socket.links):
            tree.links.remove(link)
        socket.default_value = value
    for node in tree.nodes:
        if node.type != "TEX_IMAGE" or not node.outputs["Color"].is_linked:
            continue
        image = node.image
        image.scale(1024, 1024)
        image.pack()

bpy.ops.export_scene.gltf(
    filepath=str(output),
    export_format="GLB",
    export_animations=True,
    export_animation_mode="NLA_TRACKS",
    export_frame_range=False,
    export_frame_step=2,
    export_image_format="JPEG",
    export_jpeg_quality=86,
    export_optimize_animation_size=True,
    export_extras=False,
)
