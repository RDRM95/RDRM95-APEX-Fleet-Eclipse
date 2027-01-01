extends Node3D
## Reuse bounded meshes. No contacts or casualties are inferred in the renderer.
var lines: Array[MeshInstance3D] = []
var rings: Array[MeshInstance3D] = []
var pulses: Array[MeshInstance3D] = []
var red := paint(Color("ff5633"))
var gold := paint(Color("ffc45e"))
var ice := paint(Color("79dbff"))
var guide := paint(Color("ffd069"),true)
var used := 0
var marks := 0
var flashes := 0

func paint(colour: Color, overlay:=false) -> StandardMaterial3D:
    var m := StandardMaterial3D.new()
    m.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
    m.albedo_color = colour
    m.no_depth_test = overlay
    if overlay:
        m.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
        m.render_priority = 2
    return m

func item(pool: Array[MeshInstance3D], i:int) -> MeshInstance3D:
    if i == pool.size():
        var part := MeshInstance3D.new()
        part.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
        pool.append(part)
        add_child(part)
    pool[i].visible = true
    return pool[i]

func beam(a:Vector3,b:Vector3, radius:float, colour:Material) -> void:
    if used >= 160 or a.distance_squared_to(b) < .01:
        return
    var part := item(lines,used)
    used += 1
    if !part.mesh:
        part.mesh = BoxMesh.new()
    part.material_override = colour
    part.position = (a+b)*.5
    var up := Vector3.RIGHT if absf((b-a).normalized().y) > .99 else Vector3.UP
    part.look_at(b,up)
    part.scale = Vector3(radius,radius,a.distance_to(b))

func ring(pos:Vector3, radius:float) -> void:
    if marks >= 24:
        return
    var part := item(rings,marks)
    marks += 1
    if !part.mesh:
        var disc := TorusMesh.new()
        disc.inner_radius = .85
        disc.outer_radius = 1.
        disc.rings = 32
        disc.ring_segments = 6
        part.mesh = disc
        part.material_override = guide
    part.position = pos
    part.scale = Vector3.ONE * radius

func pulse(pos:Vector3, radius:float, colour:Material) -> void:
    if flashes >= 40:
        return
    var part := item(pulses,flashes)
    flashes += 1
    if !part.mesh:
        var ball := SphereMesh.new()
        ball.radial_segments = 10
        ball.rings = 5
        part.mesh = ball
    part.position = pos
    part.material_override = colour
    part.scale = Vector3.ONE * radius

func plot(s: Dictionary, tracks: Array[MeshInstance3D], guides: bool) -> void:
    used = 0
    marks = 0
    flashes = 0
    for p in s.streams:
        var end := Vector3(p[3],p[4],p[5])
        beam(Vector3(p[0],p[1],p[2]),end,4.2,red)
        if p[6]:
            pulse(end,29,gold)
    for fx in s.effects:
        var pos := Vector3(fx[2],fx[3],fx[4])
        var age:float = s.tick-fx[0]
        if fx[1] == "trail":
            var hit := Vector3(fx[5],fx[6],fx[7])
            beam(pos.lerp(hit,age*.2),hit,2.0,gold if fx[8] else ice)
        elif age < 8:
            pulse(pos,(1.-age/8.)*43.,gold if fx[1] == "loss" else red)
    if guides:
        for t in s.teams:
            if !s.focus.has(t.i) or t.status == "lost":
                continue
            ring(tracks[int(t.i)].position,13.)
            if t.goal == null or t.status == "cover":
                continue
            ring(Vector3(t.goal[0],4,t.goal[1]),9.)
            if t.has("path"):
                for j in range(1,t.path.size()):
                    var a: Array = t.path[j-1]
                    var b: Array = t.path[j]
                    beam(Vector3(a[0],4,a[1]),Vector3(b[0],4,b[1]),2.4,guide)
    for i in range(used,lines.size()):
        lines[i].visible = false
    for i in range(marks,rings.size()):
        rings[i].visible = false
    for i in range(flashes,pulses.size()):
        pulses[i].visible = false
