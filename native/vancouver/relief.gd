extends Node3D
## Replays a sampled APEX simulation. Rewind never re-simulates a battle.

const VIEWS := ["INLET", "WATERLINE", "ESCORT", "DISTRICT"]
const WHITE := Color("ebf7ff")
const ICE := Color("86deff")
const AMBER := Color("ffce8a")
const DARK := Color("061122e9")
var clip: Dictionary
var hulls := {}
var tracks: Array[MeshInstance3D] = []
var streaks: Array[MeshInstance3D] = []
var camera := Camera3D.new()
var clock := 0.0
var play := true
var view := 0
var zoom := 1.0
var pan := Vector2.ZERO
var selected := 0
var walker := 0
var hud := CanvasLayer.new()
var title: Label
var info: Label
var bar: HSlider
var alive_count := 0
var dragging := false
var walk_player: AnimationPlayer
var subject_list: Array[int] = []

func _ready() -> void:
    clip = JSON.parse_string(FileAccess.get_file_as_string("res://relief.json"))
    if clip.get("format") != "apex.vancouver.replay" or clip.version != 1 or clip.columns.size() != 9:
        push_error("Use the Vancouver v1 capture from this build.")
        get_tree().quit(1)
        return
    var importer := GLTFDocument.new()
    var state := GLTFState.new()
    var result := importer.append_from_buffer(FileAccess.get_file_as_bytes("res://hulls.bin"), "res://", state)
    if result != OK:
        push_error("Unable to read the APEX mesh library.")
        get_tree().quit(1)
        return
    var library := importer.generate_scene(state)
    for part in library.get_children():
        if part is MeshInstance3D:
            hulls[String(part.name)] = part.mesh
    library.free()
    var inlet = preload("res://inlet.gd").new()
    inlet.reserve(clip.units, clip.frames[0])
    add_child(inlet)
    add_child(camera)
    camera.near = 1.0
    camera.far = 32000.0
    camera.current = true
    for i in clip.units.size():
        var source: Dictionary = clip.units[i]
        var model := MeshInstance3D.new()
        model.name = "Track%02d" % i
        if source.groundKind != null:
            model.mesh = _map_marker(source)
        else:
            model.mesh = hulls[source.classId]
            if source.role == "fighter":
                model.scale = Vector3.ONE * .5 # APEX normally doubles small fighters for readability.
            if source.classId == "reaper_capital" and source.fleetId == "van-ground":
                walker = i
            if source.classId == "unsc_paris":
                selected = subject_list.size()
            subject_list.append(i)
        add_child(model)
        tracks.append(model)
    # The main walk is baked in world space from the same APEX rig and
    # scene clock. Only use a single pose for small background machines.
    if FileAccess.file_exists("res://walk.bin"):
        var walk_state := GLTFState.new()
        var doc := GLTFDocument.new()
        var data := FileAccess.get_file_as_bytes("res://walk.bin")
        if doc.append_from_buffer(data, "res://", walk_state) == OK:
            var animated := doc.generate_scene(walk_state)
            add_child(animated)
            var players := animated.find_children("*","AnimationPlayer",true,false)
            if !players.is_empty() and players[0].has_animation("Walk"):
                walk_player = players[0]
                walk_player.play("Walk")
                walk_player.pause()
            else:
                animated.queue_free()
    for hit in clip.impacts:
        var streak := MeshInstance3D.new()
        var beam := BoxMesh.new()
        beam.material = _glint(AMBER if hit[7] > 0 else ICE)
        streak.mesh = beam
        streak.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
        add_child(streak)
        streaks.append(streak)
    _make_hud()
    pose()
    print("Vancouver | %d assets, %d tracks, %d frames" % [hulls.size(),tracks.size(),clip.frames.size()])

func _glint(colour: Color) -> StandardMaterial3D:
    var paint := StandardMaterial3D.new()
    paint.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
    paint.albedo_color = colour
    return paint

func _map_marker(unit: Dictionary) -> Mesh:
    # Ground teams use survey marks in this viewer. Positions and losses
    # still come from the game, with no placement inference in the viewer.
    var beacon := CylinderMesh.new()
    beacon.radial_segments = 6
    beacon.top_radius = clampf(unit.lengthM * .15, 3, 26)
    beacon.bottom_radius = beacon.top_radius * .72
    beacon.height = 4
    beacon.material = _glint(ICE if unit.groundVariant == null else AMBER)
    return beacon

func _point(row: Array, offset: int) -> Vector3:
    return Vector3(row[offset], row[offset+1], row[offset+2])

func pose() -> void:
    var sample: float = clampf(clock * clip.fps, 0, clip.frames.size()-1)
    var lo := int(sample)
    var fract := sample-lo
    var a: Array = clip.frames[lo]
    var b: Array = clip.frames[mini(lo+1,clip.frames.size()-1)]
    alive_count = 0
    for i in tracks.size():
        var m := tracks[i]
        var u: Dictionary = clip.units[i]
        var row: Array = a[i]
        m.visible = row[6] > .5
        m.position = _point(row,0).lerp(_point(b[i],0),fract)
        if !m.visible:
            continue
        alive_count += 1
        if u.groundKind != null:
            # Survey markers sit on the road, not at a tower's pivot.
            m.position.y = 2.35
            continue
        var front := _point(row,3).lerp(_point(b[i],3),fract)
        if u.faction == "reaper":
            var on_ground: bool = row[8] == 1
            var variant: String = u.classId + ("_ground" if on_ground else "")
            if m.mesh != hulls[variant]:
                m.mesh = hulls[variant]
            if on_ground:
                front.y = 0
        if front.length_squared() > .0001:
            var up := Vector3.RIGHT if absf(front.normalized().y) > .998 else Vector3.UP
            m.look_at(m.position+front, up, true)
    if walk_player:
        tracks[walker].visible = false
        walk_player.seek(clock, true)
    for i in streaks.size():
        var hit: Array = clip.impacts[i]
        var age: float = (clock - hit[0]) / .17 + 1.0
        var bolt := streaks[i]
        bolt.visible = age > 0 and age < 1.11
        if !bolt.visible:
            continue
        var origin := _point(hit,1)
        var contact := _point(hit,4)
        var trail := origin.lerp(contact,maxf(0.0,age-.11))
        var tip := origin.lerp(contact,minf(1.0,age))
        if tip.distance_squared_to(trail) < .0001:
            bolt.visible = false
            continue
        bolt.position = (trail+tip)*.5
        bolt.look_at(tip,Vector3.RIGHT if absf((tip-trail).normalized().y)>.99 else Vector3.UP)
        bolt.scale = Vector3(2.2,2.2,tip.distance_to(trail))
    _frame_camera()
    bar.set_value_no_signal(clock)
    info.text = "%s    %05.2f   /   %02d s       %02d  ACTIVE" % ["PLAY" if play else "HOLD", clock, clip.duration, alive_count]

func _frame_camera() -> void:
    var hero := tracks[walker].position
    var eye: Vector3
    var aim: Vector3
    var fov := 56.0
    var caption: String = VIEWS[view]
    match view:
        0:
            eye = Vector3(70-clock*12,210+clock*4,-1250+clock*18)
            aim = hero + Vector3(385,-24,0)
        1:
            eye = Vector3(-580,15,-470+clock*11)
            aim = hero + Vector3(45,10,10)
            fov = 75.0
        2:
            # If a tracked ship falls, cut to a surviving ally. A rewind
            # restores the exact same subject at the same time.
            var idx := subject_list[selected]
            if !tracks[idx].visible and idx != walker:
                for k in range(1, subject_list.size()):
                    var other := subject_list[(selected+k)%subject_list.size()]
                    if (tracks[other].visible or other == walker) and clip.units[other].team == clip.units[idx].team:
                        idx = other
                        break
            var size: float = clip.units[idx].lengthM
            var target := tracks[idx]
            var body := target.basis.orthonormalized()
            aim = target.position
            caption = clip.units[idx].name.to_upper()
            if !target.visible and idx != walker:
                caption += "   /   LOST"
            eye = aim + body * Vector3(.88,.36,-1.11) * size
            eye.y = maxf(eye.y,270)
            fov = 46.0
        _:
            eye = Vector3(-850+clock*46,3100,-3860)
            aim = Vector3(0,380,60)
            fov = 52.0
    var arm := (eye-aim).rotated(Vector3.UP,pan.x)
    var tangent := arm.cross(Vector3.UP).normalized()
    arm = arm.rotated(tangent,pan.y)
    camera.position = aim + arm
    camera.position.y = maxf(4,camera.position.y)
    camera.fov = fov * zoom
    camera.look_at(aim,Vector3.UP)
    title.text = "0%d   /   %s" % [view+1,caption]

func _process(dt: float) -> void:
    if play and !dragging:
        clock = fmod(clock+dt,clip.duration)
        pose()

func _input(e: InputEvent) -> void:
    if e is InputEventKey and e.pressed and !e.echo:
        match e.keycode:
            KEY_SPACE: play = !play
            KEY_R: clock = 0
            KEY_LEFT, KEY_RIGHT:
                play = false
                clock = clampf(clock+(-.1 if e.keycode==KEY_LEFT else .1),0,clip.duration)
            KEY_H: hud.visible = !hud.visible
            KEY_C: set_view((view+1)%4)
            KEY_1,KEY_2,KEY_3,KEY_4: set_view(e.keycode-KEY_1)
            KEY_TAB:
                set_view(2)
                for k in subject_list.size():
                    selected = (selected+1)%subject_list.size()
                    if tracks[subject_list[selected]].visible or subject_list[selected] == walker:
                        break
            _: return
        get_viewport().set_input_as_handled()
        pose()
    if e is InputEventMouseMotion and e.button_mask & MOUSE_BUTTON_MASK_RIGHT:
        pan += Vector2(-e.relative.x,e.relative.y)*.004
        pan.y = clampf(pan.y,-.4,1.14)
        _frame_camera()
    if e is InputEventMouseButton and e.pressed:
        if e.button_index == MOUSE_BUTTON_WHEEL_UP or e.button_index == MOUSE_BUTTON_WHEEL_DOWN:
            zoom = clampf(zoom + (-.055 if e.button_index == MOUSE_BUTTON_WHEEL_UP else .055),.34,1.2)
            _frame_camera()

func set_view(index:int) -> void:
    view = index
    pan = Vector2.ZERO
    zoom = 1

func _text(parent:Control, colour:Color, height:int, text:String) -> Label:
    var item := Label.new()
    item.text = text
    item.add_theme_color_override("font_color",colour)
    item.add_theme_font_size_override("font_size",height)
    item.vertical_alignment=VERTICAL_ALIGNMENT_CENTER
    parent.add_child(item)
    return item

func _make_hud() -> void:
    add_child(hud)
    var band := ColorRect.new()
    hud.add_child(band)
    band.set_anchors_and_offsets_preset(Control.PRESET_TOP_WIDE)
    band.offset_bottom = 52
    band.color = DARK
    var top := HBoxContainer.new()
    band.add_child(top)
    top.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
    top.offset_left = 26
    top.offset_right = -26
    _text(top,ICE,15,"A P E X    /    12      •      VANCOUVER        ")
    title = _text(top,WHITE,16,"")
    title.size_flags_horizontal = Control.SIZE_EXPAND_FILL
    info = _text(top,AMBER,15,"")
    var footer := ColorRect.new()
    hud.add_child(footer)
    footer.set_anchors_and_offsets_preset(Control.PRESET_BOTTOM_WIDE)
    footer.offset_top = -79
    footer.color = DARK
    bar = HSlider.new()
    footer.add_child(bar)
    bar.set_anchors_and_offsets_preset(Control.PRESET_TOP_WIDE)
    bar.offset_left = 22
    bar.offset_right = -22
    bar.offset_top = 9
    bar.offset_bottom = 34
    bar.max_value = clip.duration
    bar.step = .001
    bar.focus_mode = Control.FOCUS_NONE
    bar.scrollable = false
    bar.drag_started.connect(func(): dragging = true)
    bar.drag_ended.connect(func(_changed): dragging = false)
    bar.value_changed.connect(func(t): clock=t; pose())
    var keys := _text(footer,WHITE,14,"SPACE    Pause       ←   →    Step       1–4    Camera       TAB    Track ship       RMB    Orbit       Wheel    Zoom       R    Replay       H    Hide UI")
    keys.set_anchors_and_offsets_preset(Control.PRESET_BOTTOM_LEFT)
    keys.position = Vector2(27,42)
