extends Node
## Optional Harbour Command link. One request in flight, no simulation in the viewer.
const HOST := "http://127.0.0.1:5198"
var http := HTTPRequest.new()
var enabled := false
var pending := false
var queued := {}
var state := {}
var previous: Array = []
var blend_time := 0.0
var phase := 1.0
var since_poll := 0.0
var retry := 0.0
var message := ""
var message_time := 0.0
var dirty := false
var units: Array

func _ready() -> void:
    http.use_threads = true
    http.timeout = 5.0
    http.body_size_limit = 131072
    http.max_redirects = 0
    add_child(http)
    http.request_completed.connect(_received)

func toggle() -> void:
    enabled = !enabled
    http.cancel_request()
    queued = {}
    state = {}
    previous = []
    pending = false
    since_poll = 1.0
    retry = 0.0
    phase = 1.0
    message = "Connecting to Harbour Command…" if enabled else ""
    message_time = 0.0
    dirty = true

func ready_for_orders() -> bool:
    return enabled and !state.is_empty() and retry <= 0.0

func tell(line: String) -> void:
    message = line
    message_time = 2.0
    dirty = true

func send(order: Dictionary) -> void:
    if !ready_for_orders() or !queued.is_empty():
        return
    queued = order.duplicate()
    queued.epoch = state.epoch

func advance(dt: float) -> bool:
    if !enabled:
        return false
    since_poll += dt
    if phase < 1.0:
        phase = minf(1.0,phase + dt/blend_time)
        dirty = true
    if message_time > 0:
        message_time -= dt
        if message_time <= 0:
            message = ""
            dirty = true
    retry = maxf(0.0,retry-dt)
    if !pending and retry == 0:
        var interval := .12 if !state.is_empty() and !state.running else .032
        if !queued.is_empty() or since_poll >= interval:
            var err: int
            if queued.is_empty():
                err = http.request(HOST + "/native")
            else:
                var headers := PackedStringArray(["Content-Type: application/json", "X-Apex: harbour"])
                err = http.request(HOST + "/control", headers, HTTPClient.METHOD_POST, JSON.stringify(queued))
                queued = {}
            pending = err == OK
            since_poll = 0
            if !pending:
                _offline()
    var redraw := dirty
    dirty = false
    return redraw

func _offline() -> void:
    message = "Link offline   /   Start PLAY_VANCOUVER.cmd or press L for the replay"
    message_time = 0
    queued = {}
    retry = 1.0
    dirty = true

func _valid(data: Variant) -> bool:
    if !(data is Dictionary) or data.get("format") != "apex.harbour.1" or data.get("hz") != 20 or data.get("seed") != 42:
        return false
    if !(data.get("frame") is Array) or data.frame.size() != units.size() or data.get("limit") != 1800:
        return false
    if data.get("rosterId") != "joint-relief-42-v1" or !(data.get("focus") is Array) or data.focus.is_empty():
        return false
    for index in data.focus:
        if int(index) < 0 or int(index) >= units.size() or units[int(index)].groundKind != "infantry":
            return false
    for row in data.frame:
        if !(row is Array) or row.size() != 9:
            return false
    return true

func _received(result:int, code:int, _headers:PackedStringArray, bytes:PackedByteArray) -> void:
    pending = false
    if !enabled:
        return
    if result != HTTPRequest.RESULT_SUCCESS:
        _offline()
        return
    var data = JSON.parse_string(bytes.get_string_from_utf8())
    if code == 400 and data is Dictionary and data.has("error"):
        tell(str(data.error))
        return
    if code != 200 or !_valid(data):
        _offline()
        return
    if message_time <= 0 and !message.is_empty():
        message = ""
        dirty = true
    if !state.is_empty() and data.revision == state.revision and data.epoch == state.epoch and data.tick == state.tick:
        return
    # A paused frame must be exact, even when a stop arrived between two samples.
    phase = 1.0
    previous = data.frame
    if data.running and !state.is_empty() and data.epoch == state.epoch:
        var delta_ticks: int = int(data.tick - state.tick)
        if delta_ticks > 0 and delta_ticks <= 8:
            previous = state.frame
            blend_time = clampf(delta_ticks / (data.hz * data.speed),.012,.1)
            phase = 0
    state = data
    dirty = true

func tracking() -> int:
    for i in state.focus:
        if state.frame[int(i)][6] > 0:
            return int(i)
    return int(state.focus[0])

func cycle_squad() -> void:
    if !ready_for_orders():
        return
    var start := tracking()
    for j in range(1, units.size() + 1):
        var i := (start + j) % units.size()
        if units[i].groundKind == "infantry" and state.frame[i][6] > 0:
            send({"action":"select","ids":[i]})
            return
    tell("No squads remain")

func move_to(point: Vector3) -> void:
    if !ready_for_orders() or state.result != null:
        return
    var ids := []
    for i in state.focus:
        if state.frame[int(i)][6] > 0:
            ids.append(int(i))
    if ids.is_empty():
        tell("Press Q to select a surviving squad")
    else:
        send({"action":"move", "ids":ids, "x":roundi(point.x), "z":roundi(point.z)})
