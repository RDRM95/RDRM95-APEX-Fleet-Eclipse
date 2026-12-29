import { v3 } from '@/core/vec3';
import { GROUND_EDGE, groundCap, groundLand, groundRadius, type GroundPlan, type MapPoint } from './groundPlan';
import type { ShipState } from './types';

// Vancouver streets are 165 m apart, centred half a block from the origin.
// A 15 m cell puts every intersection exactly on this grid. A closed outer
// row on each side makes all four neighbour lookups safe, even at the edge.
const CELL = .015, BLOCK = 11;
const X = Math.ceil(GROUND_EDGE.x / CELL) + 1, Z = Math.ceil(GROUND_EDGE.z / CELL) + 1;
const WIDTH = 2 * X, SIZE = WIDTH * 2 * Z;
const NEIGHBOURS = [-WIDTH, -1, 1, WIDTH];
const RADIUS = groundRadius('infantry');
const VERGE = .012 - RADIUS;
const PARCEL = CELL * BLOCK;
const REACH = .115;
const DEPLOY_SECONDS = .5;
const walkingSpeed = (s:ShipState) => s.maxSpeed * (.4 + .6 * s.subsystems.engines);
const street = (i:number) => (i - 5) % BLOCK === 0;
const centre = (i:number) => (i + .5) * CELL;
const cell = (x:number,z:number) => x + X + (z + Z) * WIDTH;
const point = (id:number) => ({x:centre(id % WIDTH - X), z:centre(Math.floor(id / WIDTH) - Z)});

// Lower bound on distance to a kerb. The search can stop as soon as the
// closest possible position is reached on a free, connected street.
function closestKerb(x:number,z:number) {
  const across = Math.abs(x-(Math.floor(x/PARCEL)+.5)*PARCEL) - VERGE;
  const along = z-centre(Math.floor(z/CELL));
  return across*across + along*along;
}

interface Route {
  path: MapPoint[];
  next: number;
  deploy: number;
}

/** Static geography shared by all teams on one plan. Navigation is built
 * lazily and searched only when orders change, never by the combat tick. */
class Streets {
  private readonly open = new Uint8Array(SIZE);
  private readonly queue = new Int32Array(SIZE);
  private readonly previous = new Int32Array(SIZE);
  private readonly pads: (MapPoint & { clearance:number })[];

  constructor(plan:GroundPlan) {
    this.pads = plan.units.filter(p => p.kind !== 'infantry')
      .map(p => ({x:p.x, z:p.z, clearance:groundRadius(p.kind,p.variant) + RADIUS}));
    for (let iz=1-Z; iz<Z-1; iz++) {
      for (let ix=1-X; ix<X-1; ix++) {
        // One extra metre at each node keeps the 15 m leg between two
        // clear endpoints from clipping the edge of a circular pad.
        if ((street(ix) || street(iz)) && this.clear(centre(ix),centre(iz),.001)) this.open[cell(ix,iz)] = 1;
      }
    }
  }

  private clear(x:number,z:number,margin=0) {
    if (!groundLand(x,z,RADIUS+margin)) return false;
    for (const pad of this.pads) if ((pad.x-x)**2 + (pad.z-z)**2 < (pad.clearance+margin)**2) return false;
    return true;
  }

  /** Each starting pad opens onto its own parcel. Take the shortest clear
   * connection to the surrounding roads, checking the leg past emplacements. */
  private entrance(from:MapPoint) {
    let start = -1, best = REACH ** 2;
    const x = Math.round(from.x/PARCEL)*BLOCK - Math.ceil(BLOCK/2);
    const z = Math.round(from.z/PARCEL)*BLOCK - Math.ceil(BLOCK/2);
    for (let iz=z; iz<=z+BLOCK; iz++) {
      for (let ix=x; ix<=x+BLOCK; ix++) {
        if (ix!==x && ix!==x+BLOCK && iz!==z && iz!==z+BLOCK) continue;
        if (ix < -X || ix >= X || iz < -Z || iz >= Z || !this.open[cell(ix,iz)]) continue;
        const dx = centre(ix)-from.x, dz = centre(iz)-from.z;
        const d = dx*dx+dz*dz;
        if (d >= best) continue;
        const steps = Math.ceil(Math.sqrt(d)/.005);
        let i=1;
        while (i<steps && this.clear(from.x+dx*i/steps,from.z+dz*i/steps)) i++;
        if (i < steps) continue;
        best=d;
        start=cell(ix,iz);
      }
    }
    return start;
  }

  route(from:MapPoint, goal:MapPoint, occupied:MapPoint[], reach:number):MapPoint[] | undefined {
    if (!groundLand(goal.x,goal.z) || from.x * goal.x <= 0) return;
    const start = this.entrance(from);
    if (start < 0) return;

    // Breadth first gives shortest road distances. Reserve distinct places
    // on the kerb near the order, keeping intersections clear for traffic.
    const { queue, previous, open } = this;
    previous.fill(-1);
    previous[start] = queue[0] = start;
    const closest = Math.min(closestKerb(goal.x,goal.z),closestKerb(goal.z,goal.x));
    let best = reach ** 2, end = -1;
    const cover = {x:0,z:0};
    for (let head=0, tail=1; head<tail; head++) {
      const id = queue[head];
      for (const offset of NEIGHBOURS) {
        const next = id+offset;
        if (!open[next] || previous[next] !== -1) continue;
        previous[next] = id;
        queue[tail++] = next;
      }
      const ix = id % WIDTH - X, iz = Math.floor(id / WIDTH) - Z;
      const x = centre(ix), z = centre(iz);
      if (Math.abs(x-goal.x) > reach+VERGE || Math.abs(z-goal.z) > reach+VERGE || (street(ix) && street(iz))) continue;
      for (let side = -1; side <= 1; side += 2) {
        const cx = street(ix) ? x+side*VERGE : x, cz = street(iz) ? z+side*VERGE : z;
        const d = (cx-goal.x)**2+(cz-goal.z)**2;
        if (d >= best || !this.clear(cx,cz)) continue;
        if (occupied.some(p => (p.x-cx)**2+(p.z-cz)**2 < (2*RADIUS)**2)) continue;
        best=d;
        end=id;
        cover.x=cx;
        cover.z=cz;
      }
      if (end >= 0 && best <= closest + 1e-12) break;
    }
    if (end < 0) return;
    // Retain only corners. The tick follows one short array without any
    // per-agent searches, collision scans or references to rendering objects.
    const path=[cover,point(end)];
    for (let id=end; id!==start;) {
      const p=previous[id];
      if (p===start || id-p !== p-previous[p]) path.push(point(p));
      id=p;
    }
    return path.reverse();
  }
}

export class SquadMovement {
  private readonly teams:ShipState[];
  private readonly orders = new Map<ShipState,Route>();
  private streets?: Streets;

  constructor(ships:readonly ShipState[], private readonly plan:GroundPlan) {
    this.teams = ships.filter(s => s.fleetId === 'van-infantry');
    for (const s of this.teams) {
      s.maxSpeed = .006; // 6 m/s, in uncompressed city kilometres
      s.squadStatus = 'cover';
    }
  }

  order(s:ShipState,groupSize:number) {
    this.orders.delete(s);
    s.vel = v3();
    if (s.command && s.command.kind !== 'move') {
      if (s.squadStatus !== 'cover') s.squadStatus = 'exposed';
      return;
    }
    if (!s.command && s.squadStatus === 'cover') return;

    const occupied = this.teams.filter(t => t!==s && t.alive && !t.escaped)
      .map(t => this.orders.get(t)?.path.at(-1) ?? t.pos);
    this.streets ??= new Streets(this.plan);
    // Let larger groups fan out when every nearby place is occupied.
    const reach = REACH + Math.max(0,Math.min(groupSize,groundCap('infantry'))-4) * CELL/2;
    const path = this.streets.route(s.pos, s.command?.position ?? s.pos, occupied, reach);
    if (!path) {
      s.command = undefined;
      s.squadStatus = 'blocked';
      return;
    }
    const goal = path[path.length-1];
    if (s.command) s.command = {kind:'move',position:v3(goal.x,s.pos.y,goal.z)};
    // Repeating a group order must not make teams already in place pack
    // their screens and step into the road for a round trip to the same kerb.
    if (s.squadStatus === 'cover' && goal.x === s.pos.x && goal.z === s.pos.z) return;
    s.squadStatus = 'moving';
    this.orders.set(s,{path,next:0,deploy:DEPLOY_SECONDS});
  }

  move(s:ShipState, dt:number) {
    const route = this.orders.get(s);
    if (!route) return;
    const { path } = route;
    const speed = walkingSpeed(s);
    let left = dt * speed;
    let { x, z } = s.pos;
    while (route.next < path.length) {
      const waypoint = path[route.next];
      const dx = waypoint.x-x, dz = waypoint.z-z;
      const distance = Math.hypot(dx,dz);
      if (distance > left) {
        x += dx * left / distance;
        z += dz * left / distance;
        break;
      }
      x = waypoint.x;
      z = waypoint.z;
      left -= distance;
      route.next++;
    }
    if (route.next >= path.length-1) s.squadStatus = 'seeking';
    s.vel.x = (x-s.pos.x)/dt;
    s.vel.z = (z-s.pos.z)/dt;
    s.pos = v3(x,s.pos.y,z);
    if (route.next === path.length && (route.deploy -= left / speed) <= 0) {
      this.orders.delete(s);
      s.squadStatus = 'cover';
    }
  }
}


export interface CoverRoute {
  path: MapPoint[];
  metres: number;
  seconds: number;
}

/** Paused orders only. Reconstruct from public snapshot fields so a worker
 * and a local simulation show the same estimate. Command positions are
 * reserved kerbs, not the click that originally requested a group move. */
export class SquadRoutePreview {
  private streets?: Streets;
  private readonly saved = new Map<string,{
    from:MapPoint; goal:MapPoint; speed:number; seeking:boolean; route:CoverRoute;
  }>();

  constructor(private readonly plan:GroundPlan) {}

  get(s:ShipState):CoverRoute|undefined {
    const seeking = s.squadStatus==='seeking';
    if (!s.alive || s.escaped || s.command?.kind!=='move' || !(seeking || s.squadStatus==='moving')) return;
    const from = s.pos, goal = s.command.position, speed = walkingSpeed(s);
    if (!(speed>0)) return;
    const cached = this.saved.get(s.id);
    if (cached && cached.from.x===from.x && cached.from.z===from.z &&
        cached.goal.x===goal.x && cached.goal.z===goal.z &&
        cached.speed===speed && cached.seeking===seeking) return cached.route;

    // On the final three metres the squad has left the road. Re-entering
    // from here would double back and overestimate the time to take cover.
    let corners: MapPoint[];
    if (seeking) corners=[];
    else {
      this.streets ??= new Streets(this.plan);
      // The simulation has already reserved the goal. Require that exact
      // destination, never suggest a neighbouring post or a line over water.
      const path = this.streets.route(from,goal,[],1e-6);
      if (!path) return;
      path.pop();
      corners=path;
      // A moving squad between grid nodes may be just past the nearest
      // node. Omit that first step when already on its outgoing segment.
      if (corners.length>1) {
        const [a,b]=corners;
        if ((a.x===b.x && Math.abs(from.x-a.x)<1e-7 && (from.z-a.z)*(from.z-b.z)<=0) ||
            (a.z===b.z && Math.abs(from.z-a.z)<1e-7 && (from.x-a.x)*(from.x-b.x)<=0)) corners.shift();
      }
    }
    const start={x:from.x,z:from.z}, end={x:goal.x,z:goal.z};
    const path = [start,...corners,end];
    let distance=0;
    for (let i=1;i<path.length;i++) distance+=Math.hypot(path[i].x-path[i-1].x,path[i].z-path[i-1].z);
    // Deployment progress is private to the sim. Allow the full half-second
    // even when the squad has just arrived and is setting up its screen.
    const route={path,metres:distance*1000,seconds:distance/speed+DEPLOY_SECONDS};
    this.saved.set(s.id,{from:start,goal:end,speed,seeking,route});
    return route;
  }
}
