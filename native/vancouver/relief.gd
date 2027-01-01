extends Node3D
## Offline capture by default. L links the optional local Joint Relief simulation.

const VIEWS := ["INLET", "WATERLINE", "ESCORT", "DISTRICT", "SQUAD"]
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
var live := preload("res://live.gd").new()
var field := preload("res://field.gd").new()
var walk_root: Node3D
var keys: Label
var detail: Label
var replay_time := 0.0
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
                walk_root = animated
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
    live.units = clip.units
    add_child(live)
    add_child(field)
    _make_hud()
    if "--live" in OS.get_cmdline_user_args():
        toggle_live()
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
    var linked := !live.state.is_empty()
    if linked:
        b = live.state.frame
        a = live.previous
        fract = live.phase
    alive_count = 0
    for i in tracks.size():
        var m := tracks[i]
        var u: Dictionary = clip.units[i]
        var row: Array = a[i]
        var flags: Array = b[i] if linked else row
        m.visible = flags[6] > .5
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
            var on_ground: bool = flags[8] == 1
            var variant: String = u.classId + ("_ground" if on_ground else "")
            if m.mesh != hulls[variant]:
                m.mesh = hulls[variant]
            if on_ground:
                front.y = 0
        if front.length_squared() > .0001:
            var up := Vector3.RIGHT if absf(front.normalized().y) > .998 else Vector3.UP
            m.look_at(m.position+front, up, true)
    if walk_player:
        walk_root.visible = tracks[walker].visible
        tracks[walker].visible = false
        # Only the joints loop. Re-anchor the GLB root to the actual live
        # position even if the capital has slowed down or the viewer joined late.
        var at := clock
        if at > 20.0:
            at = 12.56 + fmod(at - 20.0, 7.44) # two 3.72 s beats
        walk_player.seek(at, true)
        if linked:
            walk_root.get_node("Walker").position = tracks[walker].position
    field.visible = linked
    if linked:
        field.plot(live.state,tracks,hud.visible and view >= 3)
        for bolt in streaks:
            bolt.visible = false
    else:
        _recorded_trails()
    _frame_camera()
    if live.enabled:
        _live_hud()
    else:
        bar.set_value_no_signal(clock)
        info.text = "%s    %05.2f   /   %02d s       %02d  ACTIVE" % ["PLAY" if play else "HOLD", clock, clip.duration, alive_count]

func _recorded_trails() -> void:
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

func _alive(i: int) -> bool:
    return tracks[i].visible or (i == walker and walk_root != null and walk_root.visible)

func _frame_camera() -> void:
    var hero := tracks[walker].position
    # The original dolly ends at 20 s. Do not drive into buildings or
    # follow an empty location once the lead walker has been destroyed.
    var travel := minf(clock,20.)
    if !_alive(walker):
        for i in subject_list:
            if clip.units[i].team == "B" and _alive(i):
                hero = tracks[i].position
                break
    var eye: Vector3
    var aim: Vector3
    var fov := 56.0
    var caption: String = VIEWS[view]
    match view:
        0:
            eye = Vector3(70-travel*12,210+travel*4,-1250+travel*18)
            aim = hero + Vector3(385,-24,0)
        1:
            eye = Vector3(-580,15,-470+travel*11)
            aim = hero + Vector3(45,10,10)
            fov = 75.0
        2:
            # If a tracked ship falls, cut to a surviving ally. A rewind
            # restores the exact same subject at the same time.
            var idx := subject_list[selected]
            if !_alive(idx):
                for k in range(1, subject_list.size()):
                    var other := subject_list[(selected+k)%subject_list.size()]
                    if _alive(other) and clip.units[other].team == clip.units[idx].team:
                        idx = other
                        break
            var size: float = clip.units[idx].lengthM
            var target := tracks[idx]
            var body := target.basis.orthonormalized()
            aim = target.position
            caption = clip.units[idx].name.to_upper()
            if !_alive(idx):
                caption += "   /   LOST"
            eye = aim + body * Vector3(.88,.36,-1.11) * size
            eye.y = maxf(eye.y,270)
            fov = 46.0
        4:
            var focus := live.tracking()
            aim = tracks[focus].position
            eye = aim + Vector3(0,385,126)
            caption = clip.units[focus].name.to_upper()
            if !_alive(focus):
                caption += "   /   LOST"
            fov = 54.
        _:
            eye = Vector3(-850+travel*46,3100,-3860)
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

func _live_hud() -> void:
    detail.text = live.message
    if live.state.is_empty():
        info.text = "LIVE   /   WAITING"
        return
    var s := live.state
    var mode := "REPLAY" if s.replay else "LIVE"
    if !s.running:
        mode = "HOLD" if s.result == null else "END"
    info.text = "%s   %05.2f   /   90 s     %d / 3 CLEAR     %02d ACTIVE" % [mode,clock,s.flights,alive_count]
    if !detail.text.is_empty():
        return
    if s.result != null:
        detail.text = s.result.reason
        return
    var i := live.tracking()
    for t in s.teams:
        if t.i == i:
            var extra := "    •    %d m    /    ~%d s" % [t.metres,t.eta] if t.has("eta") else ""
            detail.text = "%s    /    %s%s" % [clip.units[i].name,t.status.to_upper(),extra]
            if s.focus.size() > 1:
                detail.text += "    •    %d selected" % s.focus.size()
            break

func toggle_live() -> void:
    live.toggle()
    bar.visible = !live.enabled
    detail.visible = live.enabled
    dragging = false
    if live.enabled:
        replay_time = clock
        clock = 0.
        keys.text = "L   Offline replay      SPACE   Play / pause      1–5   Camera      Q   Next squad      5 + left click   Move to street      H   Hide UI"
    else:
        clock = replay_time
        if view == 4:
            set_view(3)
        keys.text = OFFLINE_KEYS
    pose()

func _process(dt: float) -> void:
    if live.enabled:
        if live.advance(dt):
            if !live.state.is_empty():
                clock = live.state.tick / float(live.state.hz)
            pose()
        return
    if play and !dragging:
        clock = fmod(clock+dt,clip.duration)
        pose()

func _input(e: InputEvent) -> void:
    if e is InputEventKey and e.pressed and !e.echo:
        if e.keycode == KEY_L:
            toggle_live()
            get_viewport().set_input_as_handled()
            return
        if live.enabled and e.keycode in [KEY_SPACE,KEY_R,KEY_LEFT,KEY_RIGHT,KEY_Q,KEY_5]:
            if live.ready_for_orders():
                match e.keycode:
                    KEY_SPACE: live.send({"action":"run","on":!live.state.running})
                    KEY_RIGHT: live.send({"action":"step"})
                    KEY_5: set_view(4)
                    KEY_Q:
                        live.cycle_squad()
                        set_view(4)
            get_viewport().set_input_as_handled()
            pose()
            return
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
                    if _alive(subject_list[selected]):
                        break
            _: return
        get_viewport().set_input_as_handled()
        pose()
    if e is InputEventMouseMotion and e.button_mask & MOUSE_BUTTON_MASK_RIGHT:
        pan += Vector2(-e.relative.x,e.relative.y)*.004
        pan.y = clampf(pan.y,-.4,1.14)
        _frame_camera()
    if e is InputEventMouseButton and e.pressed:
        if e.button_index == MOUSE_BUTTON_LEFT and view == 4 and live.ready_for_orders() and hud.visible:
            # Select a street on the ground plane, not a roof under the pointer.
            if e.position.y > 52 and e.position.y < get_viewport().get_visible_rect().size.y-79:
                var hit = Plane(Vector3.UP,0).intersects_ray(camera.project_ray_origin(e.position),camera.project_ray_normal(e.position))
                if hit is Vector3:
                    live.move_to(hit)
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

const OFFLINE_KEYS := "L   Live command      SPACE   Pause      ← →   Step      1–4   Camera      TAB   Track ship      RMB   Orbit      Wheel   Zoom      R   Replay      H   Hide UI"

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
    _text(top,ICE,15,"A P E X    /    13      •      VANCOUVER        ")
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
    detail = _text(footer,ICE,16,"")
    detail.position = Vector2(27,12)
    detail.visible = false
    keys = _text(footer,WHITE,14,OFFLINE_KEYS)
    keys.set_anchors_and_offsets_preset(Control.PRESET_BOTTOM_LEFT)
    keys.position = Vector2(27,42)
