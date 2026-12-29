extends Node3D

# Vancouver replay backdrop. All dimensions are metres, Y up. The procedural
# district is scenery only. Layout and lighting never feed back into APEX.
const SUN := Vector3(-0.246, 0.202, 0.948)
const NOISE := """
float hash21(vec2 p) {
    vec3 h = fract(vec3(p.xyx)*vec3(.1031,.103,.0973));
    h += dot(h,h.yzx+33.33);
    return fract((h.x+h.y)*h.z);
}
float noise2d(vec2 p) {
    vec2 i=floor(p), f=fract(p);
    f=f*f*(3.-2.*f);
    return mix(mix(hash21(i),hash21(i+vec2(1,0)),f.x),
               mix(hash21(i+vec2(0,1)),hash21(i+vec2(1)),f.x), f.y);
}
const vec3 sun = vec3(-.246,.202,.948);
"""

const SKY := """shader_type sky;
""" + NOISE + """
void sky() {
    vec3 d = EYEDIR;
    float y = max(.0,d.y);
    float radius = length(d-sun);
    float dusk = exp(-radius*1.46);
    vec3 horizon = mix(vec3(.85,.63,.59),vec3(1.,.80,.51),dusk);
    vec3 top = vec3(.10,.20,.37);
    vec3 col = mix(horizon,top,1.-exp(-y*2.75));
    vec2 p = d.xz * vec2(1.35,5.4) / (.17+y);
    float n = noise2d(p)*.52+noise2d(p*2.07)*.29+noise2d(p*4.02)*.13+noise2d(p*9.8)*.06;
    vec3 cloud = mix(vec3(1.,.64,.45),vec3(.35,.31,.42),smoothstep(.44,.78,n));
    col = mix(col,cloud,smoothstep(.46,.625,n)*.67*smoothstep(.03,.17,y));
    col += vec3(1.,.40,.12) * (.55*exp(-radius*4.) + .75*exp(-radius*22.));
    col = mix(col,vec3(1.5,1.32,.98),1.-smoothstep(.033,.035,radius));
    COLOR = col;
}
"""

const WATER := """shader_type spatial;
render_mode unshaded;
varying vec3 world;
void vertex(){ world=(MODEL_MATRIX*vec4(VERTEX,1.)).xyz; }
""" + NOISE + """
void fragment(){
    vec3 dir=normalize(world-CAMERA_POSITION_WORLD);
    vec2 p=world.xz;
    float wave=noise2d(p*vec2(.035,.21)+vec2(0.,TIME*.42));
    float chop=noise2d(p*vec2(.155,.84)-vec2(TIME*.26,.0));
    float ripple=(wave*.67+chop*.33-.5)*(1.-.74*smoothstep(1500.,4700.,distance(world,CAMERA_POSITION_WORLD)));
    vec3 ref=reflect(dir,normalize(vec3((chop-.5)*.087,1.,ripple*.25)));
    float rim=1.-smoothstep(.04,.53,abs(dir.y));
    float solar=exp(-4.*length(ref-sun));
    float spec=1.-smoothstep(.0,.069,length(ref-sun));
    vec3 sky=mix(vec3(.31,.45,.61),vec3(.98,.59,.36),solar);
    vec3 sea=mix(vec3(.052,.14,.23),sky,.58*rim+.07);
    float bank=abs(world.x)+abs(ref.x)*310.+ripple*113.;
    float near_shore=1.-smoothstep(2070.,2490.,abs(world.z));
    sea*=1.-.46*smoothstep(622.,812.,bank)*near_shore;
    sea+=vec3(1.,.56,.24)*(spec*.95+.3*solar*rim)+vec3(.13,.20,.23)*ripple;
    ALBEDO=mix(sea,vec3(.57,.48,.51),smoothstep(1200.,7300.,distance(world,CAMERA_POSITION_WORLD))*.67);
}
"""

const DISTRICT := """shader_type spatial;
render_mode unshaded;
varying vec3 world;
varying vec3 wall;
varying vec3 local;
varying vec4 data;
void vertex() {
    world = (MODEL_MATRIX*vec4(VERTEX,1.)).xyz;
    wall = normalize(mat3(MODEL_MATRIX)*NORMAL);
    local = VERTEX;
    data = INSTANCE_CUSTOM;
}
""" + NOISE + """
void fragment() {
    float dst=distance(world,CAMERA_POSITION_WORLD);
    float lit=max(.0,dot(wall,sun));
    vec3 c;
    if (data.x<.5) {
        c=data.yzw*(.66+.34*max(.0,wall.y)+lit*.32);
        if(world.y<.18 && wall.y>.5) {
            vec2 tile=abs(fract(world.xz/165.)-.5)*165.;
            float verge=min(tile.x,tile.y);
            float lane=1.-smoothstep(.26,.45+min(1.5,fwidth(verge)),abs(verge-1.8));
            c+=lane*(.16+.52*step(.42,fract((world.x+world.z)*.15)))*vec3(.75,.60,.34)*(1.-smoothstep(750.,2100.,dst));
        }
    } else if (data.x<1.5) {
        float k=data.y;
        vec3 cool=mix(vec3(.075,.134,.219),vec3(.28,.42,.53),k);
        float elev=world.y*.0041+.32*(local.y+.5);
        c=cool*(.46+.54*elev)+vec3(.42,.19,.092)*lit*(.28+.66*elev);
        float horizontal=abs(wall.z)>.5?world.x:world.z;
        vec2 uv=vec2(horizontal*.207,world.y*.233)+k*36.;
        vec2 f=fract(uv);
        float window=smoothstep(.04,.19,f.x)*(1.-smoothstep(.82,.98,f.x))*smoothstep(.18,.30,f.y)*(1.-smoothstep(.77,.91,f.y));
        float id=hash21(floor(uv)*vec2(1.,1.02));
        float band=hash21(vec2(floor(uv.y),k));
        float fade=1.-smoothstep(.36,1.13,max(fwidth(uv.x),fwidth(uv.y)));
        float pillar=step(.85,fract(uv.x*.21));
        float sidewall=1.-abs(wall.y);
        float glass=window*fade*sidewall;
        float trims = step(.65,k)*step(.89,fract(uv.x*.15))*fade*sidewall;
        c+=vec3(.045,.127,.19)*trims;
        c+=cool*.45*step(.53,data.w)*smoothstep(.41,.5,max(abs(local.x*wall.z),abs(local.z*wall.x)))*sidewall;
        c+=glass*(.18+.21*band)*cool;
        c*=1.-.22*pillar*fade;
        vec3 light=mix(vec3(.57,.90,1.),vec3(1.,.77,.46),data.z);
        c+=light*glass*smoothstep(.79,.94,id+.22*(band-.5))*1.03;
        float stripe=smoothstep(.476,.49,local.y)*sidewall*step(.71,data.w);
        c+=light*stripe*.62;
        c=mix(c,cool*.8+vec3(.06,.049,.042),max(.0,wall.y));
    } else {
        c=data.yzw;
    }
    ALBEDO=mix(c,vec3(.62,.55,.575),1.-exp(-dst*.000126));
}
"""

var rng := RandomNumberGenerator.new()
var blocks: Array[Transform3D] = []
var paints: Array[Color] = []

# Clear space for deployment markers when a clip is supplied before _ready.
var pads: Array[Vector3] = []

func reserve(units: Array, first_frame: Array) -> void:
    pads.clear()
    for i in units.size():
        if units[i].groundKind != null:
            var reach := clampf(float(units[i].lengthM)*.36,9.,150.)
            pads.append(Vector3(first_frame[i][0],reach,first_frame[i][2]))

func clear_site(base: Vector3) -> bool:
    for pad in pads:
        if absf(base.x-pad.x)<pad.y+33. and absf(base.z-pad.z)<pad.y+33.:
            return false
    return true

func shader(code: String) -> Shader:
    var program := Shader.new()
    program.code = code
    return program

func _ready() -> void:
    rng.seed = 2176
    var env := Environment.new()
    var sky := Sky.new()
    sky.radiance_size = Sky.RADIANCE_SIZE_32
    var mat := ShaderMaterial.new()
    mat.shader = shader(SKY)
    sky.sky_material = mat
    env.sky = sky
    env.background_mode = Environment.BG_SKY
    env.ambient_light_source = Environment.AMBIENT_SOURCE_COLOR
    env.ambient_light_color = Color("#a1c4ed")
    env.ambient_light_energy = .68
    var scene := WorldEnvironment.new()
    scene.environment = env
    add_child(scene)
    var light := DirectionalLight3D.new()
    add_child(light)
    light.light_color = Color("#ffcb99")
    light.light_energy = 2.05
    light.look_at(-SUN)
    var fill := DirectionalLight3D.new()
    add_child(fill)
    fill.light_color = Color("#98c7ff")
    fill.light_energy = .9
    fill.look_at(Vector3(-.35,-.72,.56))
    var ocean := MeshInstance3D.new()
    var water := PlaneMesh.new()
    water.size = Vector2(24000.,24000.)
    var ocean_mat := ShaderMaterial.new()
    ocean_mat.shader = shader(WATER)
    ocean.mesh = water
    ocean.material_override = ocean_mat
    add_child(ocean)
    mountains()
    for sign_x in [-1, 1]:
        district(sign_x)
    bridge()
    # A lower belt of industrial blocks links downtown to the foothills.
    # Reuse the same atlas-free facade and the same instanced draw.
    for side in [-1,1]:
        for x in range(3135,3990,165):
            for z in range(-2145,2146,165):
                var h := rng.randf_range(10.,68.) * (1.1 - .0007 * (x - 3135))
                var p := Vector3(x*side, h*.5, z)
                var paint := Color(1.,rng.randf()*.64,rng.randf(),rng.randf())
                box(p,Vector3(119.,h,108.),paint)
                box(p+Vector3(20.,h*.5,13.),Vector3(46.,4.,29.),stone("#41516a"))
    var batch := MultiMesh.new()
    batch.transform_format = MultiMesh.TRANSFORM_3D
    batch.use_custom_data = true
    batch.mesh = BoxMesh.new()
    batch.instance_count = blocks.size()
    for i in blocks.size():
        batch.set_instance_transform(i,blocks[i])
        batch.set_instance_custom_data(i,paints[i])
    var town := MultiMeshInstance3D.new()
    town.multimesh = batch
    var facades := ShaderMaterial.new()
    facades.shader = shader(DISTRICT)
    town.material_override = facades
    add_child(town)
    blocks.clear()
    paints.clear()

func box(at: Vector3,size: Vector3,paint: Color,angle := 0.) -> void:
    blocks.append(Transform3D(Basis(Vector3.BACK,angle)*Basis.from_scale(size),at))
    paints.append(paint)

func stone(hex: String) -> Color:
    var p := Color(hex)
    return Color(0.,p.r,p.g,p.b)

func district(s: int) -> void:
    var slab := stone("#30435c")
    var road := stone("#1c2b40")
    var led := Color(2.,.97,.69,.39)
    box(Vector3(2435*s,-18,0),Vector3(3330,36.1,4690),road)
    box(Vector3(776*s,1,0),Vector3(14,3,4600),slab)
    box(Vector3(769*s,2,0),Vector3(1,.7,4600),led)
    for j in range(-13,14):
        var z := 165.*j
        if j % 3 != 0:
            box(Vector3(715*s,1.,z),Vector3(118,3,33),slab)
            box(Vector3(714*s,2.6,z+16),Vector3(115,.55,.86),led)
            var finger := 1. if j%2==0 else -1.
            for depth in [679.,704.,729.,754.]:
                box(Vector3(s*depth,1.,z+finger*30.),Vector3(4.,3.4,26.),slab)
                box(Vector3(s*depth,3.,z+finger*43.),Vector3(1.4,1.5,1.4),led)
        for i in 14:
            var x := 825.+i*165.
            var centre := Vector3(s*x,.1,z)
            box(centre,Vector3(142.,.19,142.),slab)
            box(centre+Vector3(0,.15,-71),Vector3(142,.3,1),led)
            for corner in [Vector2(-1,-1),Vector2(1,-1),Vector2(1,1),Vector2(-1,1)]:
                var base := centre+Vector3(34*s*corner.x,0.,34*corner.y)
                var cluster := .52+.48*pow(cos(x*.0034+z*.0017),2.)
                var h := rng.randf_range(41.,183.) * cluster
                if i == 0 or rng.randf()<.25:
                    h *= .49
                if base.distance_to(Vector3(-1250,1,990))<176.:
                    h = minf(35.,h)
                var w := rng.randf_range(39.,65.)
                var d := rng.randf_range(40.,65.)
                if i==0 and corner.x<0:
                    w=20.
                if not clear_site(base) or (absf(base.z-1850.)<40. and absf(base.x)<900.):
                    continue
                var paint := Color(1.,rng.randf(),rng.randf(),rng.randf())
                box(base+Vector3(0,h*.5,0),Vector3(w,h,d),paint)
                box(base+Vector3(0,h+1,0),Vector3(w+1.2,2,d+1.2),slab)
                if paint.b>.66:
                    box(base+Vector3(w*.15,h+3.7,0),Vector3(w*.32,4.4,d*.76),road)
                    box(base+Vector3(-w*.25,h+2.9,0),Vector3(w*.27,2,d*.55),slab)
                if paint.g>.44 and h>62.:
                    box(base+Vector3(-s*w*.495,h*.48,0),Vector3(2.2,h*.96,d*.20),slab)
                if h>72.:
                    box(base+Vector3(0,h+5,0),Vector3(w*.65,9,d*.64),paint)
                    if rng.randf()<.39:
                        box(base+Vector3(0,h+16,0),Vector3(1.1,19,1.1),slab)
                        box(base+Vector3(0,h+26,0),Vector3(1.8,1.8,1.8),Color(2.,1.,.18,.08))

func bridge() -> void:
    var iron := stone("#678199")
    var lights := Color(2.,1.,.83,.60)
    var z := 1850.
    box(Vector3(0,44,z),Vector3(1680.,7.,28),iron)
    box(Vector3(0,47,z-14),Vector3(1670,2,1),lights)
    for s in [-1,1]:
        var x: float = s*428.
        for offset in [-11.,11.]:
            box(Vector3(x,96,z+offset),Vector3(13.,196.,11.),iron)
            for n in range(-6,7):
                var span := n*59.
                var height := 135.-absf(span)*.116
                var angle := atan2(-height,span)
                box(Vector3(x+span*.5,48+height*.5,z+offset),Vector3(Vector2(span,height).length(),1.65,1.65),iron,angle)
        box(Vector3(x,184,z),Vector3(16,6,34),lights)

func mountains() -> void:
    var mesh := ImmediateMesh.new()
    var material := StandardMaterial3D.new()
    material.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
    material.vertex_color_use_as_albedo = true
    material.cull_mode = BaseMaterial3D.CULL_DISABLED
    # Each mountain is a shelf and a broken ridge. Snow only collects
    # above the tree line. Vertex colours carry depth without dynamic fog.
    var noise := FastNoiseLite.new()
    noise.seed = 118
    noise.frequency = .0027
    noise.fractal_octaves = 4
    for j in 3:
        var shade := [Color("#303b54"),Color("#695973"),Color("#a47577")][j] as Color
        var radius := 4700.+2100*j
        var steps := 960
        var line := PackedVector3Array()
        for i in steps+1:
            var a := i*TAU/steps
            var v := Vector3(cos(a),0,sin(a))
            var ridge := .94+.25*sin(7*a+j)+.16*sin(17*a-2*j)+.145*noise.get_noise_2d(a*radius,185.*j)+.06*sin(42*a+j)
            line.append(v*(radius+200.*sin(23.*a))+Vector3.UP*ridge*(525.+j*414))
        line[steps]=line[0]
        for tier in 4:
            mesh.surface_begin(Mesh.PRIMITIVE_TRIANGLE_STRIP,material)
            for i in steps+1:
                var summit := line[i]
                for k in [tier,tier+1]:
                    var t: float = k*.25
                    var slope := Vector3(summit.x,0.,summit.z)
                    var detail := noise.get_noise_2d(slope.x+80.*k,slope.z)
                    var rise := lerpf(-115.,summit.y,t)+detail*118.*sin(t*PI)
                    var pos := slope.normalized()*(slope.length()-lerpf(870.,0.,t)+detail*98.)+Vector3.UP*rise
                    var flank := clampf((line[(i+1)%steps].y-summit.y)/82.,-.44,.44)
                    var snow := smoothstep(1130.,1750.,rise+detail*288.)*.58
                    var col := shade.lightened(.165*(1.-t)+.053*detail+.054*flank*t)
                    mesh.surface_set_color(col.lerp(Color("#efb9a2"),snow))
                    mesh.surface_add_vertex(pos)
            mesh.surface_end()
    var range_mesh := MeshInstance3D.new()
    range_mesh.mesh = mesh
    add_child(range_mesh)
