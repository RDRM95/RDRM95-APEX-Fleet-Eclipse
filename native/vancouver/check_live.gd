extends SceneTree
## Paired with scripts/harbour/check-godot.mjs, which owns a fresh local session.
var scene
var link

func _initialize() -> void:
    run.call_deferred()

func insist(ok: bool, why: String) -> bool:
    if !ok:
        push_error(why + "   " + scene.detail.text)
        quit(1)
    return ok

func synced(condition:Callable, why: String) -> bool:
    var deadline := Time.get_ticks_msec() + 8500
    while Time.get_ticks_msec() < deadline:
        await process_frame
        if link.ready_for_orders() and condition.call():
            # The HTTP reply is applied at the next scene update.
            await process_frame
            return true
    return insist(false,why)

func key(code:Key) -> void:
    var event := InputEventKey.new()
    event.pressed = true
    event.keycode = code
    scene._input(event)

func run() -> void:
    # The headless dummy display defaults to a 64 x 64 square. Match the game window.
    root.size = Vector2i(1280,720)
    await process_frame
    scene = load("res://relief.tscn").instantiate()
    root.add_child(scene)
    scene.play = false
    scene.clock = 4.4
    scene.pose()
    link = scene.live
    key(KEY_L)
    if !await synced(func(): return link.state.tick == 0, "No connection"):
        return
    if !insist(scene.clock == 0.0 and scene.alive_count == 76 and !scene.bar.visible, "Initial state"):
        return
    key(KEY_5)
    if !insist(scene.view == 4 and scene.title.text.contains("02"), "Squad camera"):
        return
    var start: Vector3 = scene.tracks[56].position
    var mouse := InputEventMouseButton.new()
    mouse.button_index = MOUSE_BUTTON_LEFT
    mouse.position = scene.camera.unproject_position(Vector3(-1180,0,240))
    mouse.pressed = true
    print("Screen click ",mouse.position," in ",root.get_visible_rect()," with size ",root.size, " camera ",scene.camera.position)
    if !insist(root.get_visible_rect().has_point(mouse.position), "Order point outside the squad camera"):
        return
    scene._input(mouse)
    if !await synced(func(): return link.state.orders == 1,"Paused order"):
        return
    if !insist(scene.field.marks == 2 and scene.field.used > 0 and scene.detail.text.contains("404 m"), "Route overlay"):
        return
    key(KEY_RIGHT)
    if !await synced(func(): return link.state.tick == 1, "Single tick"):
        return
    if !insist(scene.tracks[56].position.distance_to(start) > .2, "Squad movement"):
        return
    key(KEY_SPACE)
    if !await synced(func(): return link.state.tick >= 6 and link.state.running,"Run"):
        return
    key(KEY_SPACE)
    if !await synced(func(): return !link.state.running,"Pause"):
        return
    if !insist(!scene.tracks[65].visible and scene.clock == link.state.tick/20.0,"Casualty or clock mismatch"):
        return
    var restore := {"format":"apex.harbour.1","seed":42,"focus":[56],"orders":[{"tick":0,"action":"move","ids":[56],"x":-1180,"z":240}]}
    for tick in [410,800,1800,0]:
        restore.tick = tick
        link.send({"action":"load","save":restore})
        if !await synced(func(): return link.state.tick == tick,"Checkpoint %d" % tick):
            return
        var expected := 0
        for i in link.state.frame.size():
            var r: Array = link.state.frame[i]
            var visible_now: bool = r[6] > 0
            expected += int(visible_now)
            var p := Vector3(r[0],r[1],r[2])
            if visible_now and scene.clip.units[i].groundKind != null:
                p.y = 2.35
            if !insist(scene._alive(i) == visible_now and scene.tracks[i].position.distance_to(p) < .02, "Track %d at tick %d, expected %s, got %s" % [i,tick,p,scene.tracks[i].position]):
                return
        if !insist(expected == scene.alive_count, "Active total"):
            return
        if tick == 410:
            var root_pos: Vector3 = scene.walk_root.get_node("Walker").position
            if !insist(scene.walk_root.visible and root_pos.distance_to(scene.tracks[scene.walker].position)<.01, "Animation after 20 s"):
                return
        if tick == 800 and !insist(!scene.walk_root.visible, "Destroyed walker still visible"):
            return
        if tick == 1800 and !insist(link.state.flights == 3 and link.state.result.winner == "A" and expected == 29, "Final result"):
            return
        if tick == 0 and !insist(scene.walk_root.visible and expected == 76, "Reset"):
            return
    key(KEY_Q)
    if !await synced(func(): return link.tracking() == 57, "Cycle squad"):
        return
    key(KEY_L)
    if !insist(scene.clock == 4.4 and !link.enabled and scene.bar.visible and !scene.field.visible and scene.view == 3, "Offline replay"):
        return
    print("Live orders, paused route, clock, 76 tracks, walker, final result, reload and return to replay verified.")
    quit()
