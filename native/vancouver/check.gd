extends SceneTree
## Optional smoke test. Pass an output directory after -- for four rendered shots.
func _initialize() -> void:
    verify.call_deferred()

func verify() -> void:
    var scene = load("res://relief.tscn").instantiate()
    root.add_child(scene)
    scene.play = false
    if scene.tracks.size() != 76 or scene.clip.frames.size() != 201 or scene.hulls.size() != 11:
        push_error("Incomplete capture")
        quit(1)
        return
    if !scene.walk_player:
        push_error("The capital's animation is missing")
        quit(1)
        return
    var body: Node3D = scene.walk_player.get_parent().get_node("Walker")
    var args := OS.get_cmdline_user_args()
    for i in 4:
        scene.set_view(i)
        scene.clock = [4.4,8.6,1.6,12.25][i]
        scene.pose()
        if !args.is_empty():
            await process_frame
            await RenderingServer.frame_post_draw
            if root.get_texture().get_image().save_png(args[0].path_join("shot%d.png" % i)) != OK:
                quit(1)
                return
    scene.clock = 20.0
    scene.pose()
    if absf(body.global_position.z - 810.0) > .01:
        push_error("Incorrect final walker transform")
        quit(1)
        return
    var final_count: int = scene.alive_count
    scene.clock = 0.0
    scene.pose()
    if absf(body.global_position.z-1170) > .01 or final_count >= 76 or scene.alive_count != 76 or !scene.tracks[scene.walker].position.is_equal_approx(Vector3(-1250,880,1170)):
        push_error("Replay failed to restore initial state")
        quit(1)
        return
    print("Four camera modes and rewind verified. Survivors at 20 s = ", final_count)
    quit()
