import { describe, expect, it } from 'vitest';
import { MathUtils, Vector3 } from 'three';
import type { FilmView } from '@/director/types';
import { CameraRig, type CameraSubject } from '@/rendering/cameras';
import { cockpitStyle, seatFor } from '@/rendering/cockpit';
import { filmMode, FilmSubjects, type FilmShot } from '@/rendering/filmCamera';
import { fitCanopySeat, readHull } from '@/rendering/seatFit';
import { getShipTemplate, hasModel } from '@/rendering/ships';
import { createRefit } from '@/rendering/refit';
import { KM, M } from '@/rendering/geometry';
import { SHIP_CLASSES } from '@/data/ships';
import { BattleSimulation } from '@/simulation/battle';
import { getPreset } from '@/timelines/presets';

const zero = new Vector3();
const pilot = (): CameraSubject => ({
  id: 'flight', role: 'fighter', heading: new Vector3(0, 0, 1), up: new Vector3(0, 1, 0),
  position: new Vector3(), velocity: new Vector3(), seat: seatFor('fighter', 'alliance'), size: .36,
});
const take = (view: FilmView, attention?: Vector3): FilmShot => ({
  frame: { serial: 1, duration: 3, elapsed: 0, subjectId: 'flight', view }, attention,
});
const run = (rig: CameraRig, subject: CameraSubject, film: FilmShot, n = 1, dt = 1 / 60) => {
  rig.setMode(filmMode(film.frame.view));
  for (let i = 0; i < n; i++) rig.update(dt, { subject, film, fleetCentre: zero });
};
const gaze = (rig: CameraRig) => rig.camera.getWorldDirection(new Vector3());

describe('directed cockpit', () => {
  it('follows a glance at display rate even with no new sensor tick, then releases astern cues', () => {
    const s = pilot(), shot = take('fighter', new Vector3(-2, 1, 8));
    const rig = new CameraRig(16 / 9), slow = new CameraRig(16 / 9);
    run(rig, s, shot, 36, 1 / 144);
    run(slow, s, shot, 6, 1 / 24);
    expect(rig.glanceYaw).toBeGreaterThan(.1);
    expect(rig.glanceYaw).toBeCloseTo(slow.glanceYaw, 6);
    expect(rig.glancePitch).toBeCloseTo(slow.glancePitch, 6);
    const before = rig.glanceYaw;
    shot.frame.elapsed = 1;
    run(rig, s, shot, 1, 0);
    expect(rig.glanceYaw).toBeCloseTo(before, 10);
    shot.frame.elapsed = 0; // same pilot, continued cue
    shot.attention!.set(9, 0, 2);
    run(rig, s, shot);
    expect(Math.abs(rig.glanceYaw - before)).toBeLessThan(.04);
    run(rig, s, shot, 60);
    expect(rig.glanceYaw).toBeLessThan(-.88);
    for (let i = 0; i < 90; i++) {
      shot.attention!.set(i % 2 ? .1 : -.1, 0, -10);
      run(rig, s, shot);
    }
    expect(Math.abs(rig.glanceYaw)).toBeLessThan(.0001);
    expect(s.heading.toArray()).toEqual([0, 0, 1]);
  });

  it('braces through a turn, eases the bank, and has no random drift when steady', () => {
    const s = pilot(), rig = new CameraRig(16 / 9), shot = take('fighter');
    run(rig, s, shot);
    const first = rig.camera.position.clone();
    for (let i = 0; i < 60; i++) {
      rig.addShake(1);
      run(rig, s, shot);
    }
    expect(rig.camera.position.distanceTo(first)).toBeLessThan(1e-12);
    s.heading.set(-.4, 0, .91).normalize();
    s.up!.applyAxisAngle(s.heading, .76);
    run(rig, s, shot);
    expect(gaze(rig).angleTo(s.heading)).toBeGreaterThan(.02);
    expect(rig.camera.up.angleTo(new Vector3(0, 1, 0))).toBeLessThan(.04);
    const seat = s.position.clone().addScaledVector(s.heading, s.size * s.seat!.forward).addScaledVector(s.up!, s.size * s.seat!.up);
    expect(rig.camera.position.distanceTo(seat)).toBeGreaterThan(1e-7);
    expect(rig.camera.position.distanceTo(seat)).toBeLessThan(.04 * M);
    run(rig, s, shot, 120);
    expect(gaze(rig).dot(s.heading)).toBeCloseTo(1, 7);
    expect(rig.camera.up.angleTo(s.up!)).toBeGreaterThan(.1);
    expect(rig.camera.position.distanceTo(seat)).toBeLessThan(.000001);
    // Returning to the regular camera hands glance control back to the user.
    rig.glance(1, 0);
    rig.update(2, { subject: s, fleetCentre: zero });
    expect(rig.glanceYaw).toBeGreaterThan(1.2);
  });

  it('keeps the pilot eye and low sightline clear of every crewed canopy and refit', () => {
    for (const [id, cls] of Object.entries(SHIP_CLASSES)) {
      if (!hasModel(id) || cockpitStyle(cls.role, cls.faction) !== 'canopy') continue;
      const t = getShipTemplate(id), body = readHull(t.group, t.lengthUnits);
      const fittings = readHull(createRefit(id), t.lengthUnits);
      const seat = fitCanopySeat(body, t.lengthUnits, seatFor(cls.role, cls.faction));
      const subject = { ...pilot(), size: t.lengthUnits, seat };
      const rig = new CameraRig(16 / 9), shot = take('fighter', new Vector3());
      for (const side of [-1, 0, 1]) {
        shot.attention!.set(side * 8, -12, 3);
        run(rig, subject, shot, 90);
        const eye = rig.camera.position;
        const rest = new Vector3(0, seat.up * t.lengthUnits, seat.forward * t.lengthUnits);
        expect(eye.distanceTo(rest)).toBeLessThanOrEqual(.04 * M);
        expect(rig.camera.near).toBeLessThan(.01 * t.lengthUnits);
        expect(body.blocked(eye, gaze(rig)), id).toBe(false);
        expect(fittings.blocked(eye, gaze(rig)), id).toBe(false);
      }
    }
  });
});

describe('authored exterior cameras', () => {
  it('cuts without travelling between subjects and keeps the moving hull in frame', () => {
    const s = pilot(), rig = new CameraRig(16 / 9);
    for (const view of ['track', 'reverse', 'chase', 'wide'] as const) {
      const shot = take(view, new Vector3(0, 0, 500));
      let start = new Vector3();
      for (let i = 0; i <= 90; i++) {
        s.position.z = i * 2;
        shot.frame.elapsed = i / 30;
        run(rig, s, shot, 1, 1 / 30);
        const offset = rig.camera.position.clone().sub(s.position);
        if (!i) start = offset;
        expect(offset.length()).toBeGreaterThan(.83 * s.size);
        expect(offset.length()).toBeLessThan(8 * s.size);
        rig.camera.updateMatrixWorld();
        const image = s.position.clone().project(rig.camera);
        expect(Math.max(Math.abs(image.x), Math.abs(image.y))).toBeLessThan(.75);
        if (view === 'reverse') {
          const target = shot.attention!.clone().project(rig.camera);
          expect(Math.max(Math.abs(target.x), Math.abs(target.y))).toBeLessThan(.75);
        }
      }
      expect(rig.camera.position.clone().sub(s.position).distanceTo(start)).toBeGreaterThan(s.size * .2);
    }
  });

  it('samples a live subject before a fallback point at the same render alpha as the hulls', () => {
    const sim = new BattleSimulation({
      id: 'film', name: 'film', scenarioId: 'custom', seed: 8, rules: getPreset('prime_apex'),
      environment: 'deep_space', maxDuration: 180, perspectiveSide: 'A', objective: 'watch',
      fleets: [
        { id:'A', name:'A', faction:'alliance', side:'A', formation:'line_abreast', position:{x:0,y:0,z:0}, heading:{x:0,y:0,z:1}, ships:[{classId:'alliance_cruiser',count:17}] },
        { id:'B', name:'B', faction:'reaper', side:'B', formation:'line_abreast', position:{x:0,y:0,z:8}, heading:{x:0,y:0,z:-1}, ships:[{classId:'reaper_destroyer',count:1}] },
      ],
    });
    const resolver = new FilmSubjects(), lead = sim.ships[0], other = sim.ships.at(-1)!;
    other.prevPos = { x: 2, y: 3, z: 4 };
    other.pos = { x: 6, y: 7, z: 8 };
    const frame = { ...take('wide').frame, point: { x: 1, y: 0, z: 2 }, lookId: other.id, subjectId: lead.id };
    const shot = resolver.resolve(sim, lead, frame, .25);
    expect(shot.attention!.toArray()).toEqual([3 * KM, 4 * KM, 5 * KM]);
    expect(shot.wing!.radius).toBeGreaterThan(0);
    other.alive = false;
    expect(resolver.resolve(sim, lead, frame, .75).attention!.toArray()).toEqual([KM, 0, 2 * KM]);
  });

  it('frames both ends of a line on narrow and wide displays without a distant fly-in', () => {
    const lead = { ...pilot(), role: 'cruiser' as const, size: 6 };
    const hulls = [-4, -2, 0, 2, 4].map((x) => ({ centre: new Vector3(x * 10, 0, 0), radius: 3.6 }));
    const shot = take('wide');
    shot.wing = { centre: zero, radius: 43.6, hulls };
    for (const aspect of [9 / 16, 4 / 3, 16 / 9, 32 / 9]) {
      const rig = new CameraRig(aspect);
      for (let i = 0; i <= 90; i++) {
        shot.frame.elapsed = i / 30;
        run(rig, lead, shot, 1, 1 / 30);
        rig.camera.updateMatrixWorld();
        for (const { centre } of hulls) {
          const p = centre.clone().project(rig.camera);
          expect(Math.max(Math.abs(p.x), Math.abs(p.y))).toBeLessThan(.93);
        }
      }
    }
  });

  it('crosses a vertical flight path without a horizon flip', () => {
    const s = pilot(), rig = new CameraRig(16 / 9), shot = take('chase');
    let last = new Vector3();
    for (let i = 0; i <= 160; i++) {
      const angle = i * Math.PI / 160;
      s.heading.set(0, Math.sin(angle), Math.cos(angle));
      s.up!.set(0, Math.cos(angle), -Math.sin(angle));
      run(rig, s, shot);
      if (i) expect(rig.camera.up.angleTo(last)).toBeLessThan(MathUtils.degToRad(5));
      last = rig.camera.up.clone();
    }
  });
});
