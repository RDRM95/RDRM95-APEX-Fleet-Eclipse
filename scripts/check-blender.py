"""Run with Blender in a fresh background process. Never save over a working file."""
import json
import math
from pathlib import Path
import shutil
import tempfile

import bpy

if not bpy.app.background or bpy.data.filepath:
    raise RuntimeError("Use a dedicated background Blender process without a project.")

source = Path(__file__).resolve().parents[1] / "native" / "vancouver"
replay = json.loads((source / "relief.json").read_text(encoding="utf-8"))
units = replay["units"]
walker = next(i for i, u in enumerate(units)
              if u["classId"] == "reaper_capital" and u["fleetId"] == "van-ground")


def load_asset(name):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    # Three Blender frames per recorded sample. Frame zero is the initial pose.
    scene.render.fps = replay["fps"] * 3
    scene.render.fps_base = 1
    scene.frame_start = 0
    scene.frame_end = 3 * (len(replay["frames"]) - 1)
    # The native viewer stores binary glTF with a .bin suffix.
    with tempfile.TemporaryDirectory(prefix="apex-") as tmp:
        path = Path(tmp) / (name + ".glb")
        shutil.copyfile(source / (name + ".bin"), path)
        if "FINISHED" not in bpy.ops.import_scene.gltf(filepath=str(path)):
            raise RuntimeError("Blender could not import " + name)
    return scene


hulls = load_asset("hulls")
expected = {u["classId"] for u in units if u["groundKind"] is None}
expected.update({"reaper_capital_ground", "reaper_destroyer_ground"})
if {o.name for o in hulls.objects if o.type == "MESH" and o.data.polygons} != expected:
    raise RuntimeError("Vancouver model list does not match the replay")
length = hulls.objects["reaper_capital"].dimensions.y
if not math.isclose(length, units[walker]["lengthM"], abs_tol=0.1):
    raise RuntimeError("Ship scale changed during import")

walk = load_asset("walk")
body = walk.objects["Walker"]
elbow = walk.objects["elbow_0"]
poses = set()
for index, frame in enumerate(replay["frames"]):
    walk.frame_set(index * 3)
    x, _, z = frame[walker][:3]
    # glTF is Y-up. Blender is Z-up and negates the horizontal Z coordinate.
    # The walk solver also adds a vertical sway, so compare the ground track.
    if math.hypot(body.location.x - x, body.location.y + z) > 0.02:
        raise RuntimeError(f"Walker out of position at sample {index}")
    poses.add(tuple(round(v, 4) for v in elbow.rotation_quaternion))
if len(poses) < 2:
    raise RuntimeError("Walker joints did not animate")
print(f"APEX | {len(expected)} models | {length:g} m capital | "
      f"{len(replay['frames'])} walker positions and joint motion verified")
