import { describe, expect, it } from 'vitest';
import { HELM_CLIMB_LIMIT, HELM_LEAD, HELM_SEND_EVERY, THROTTLE_RATE, helmDue, helmSent, steerHelm, takeHelm, turned } from '@/ui/helm';

/**
 * Owner's request, 7 Dec 2026: "make good player control any unit". The player's hand on a ship's helm: what the
 * keys make of the heading and throttle asked of the ship (helm.ts), before the simulation is told.
 */
const idle = { turn: 0, climb: 0, power: 0, stop: false };
const ahead = { x: 0, y: 0, z: 1 };
const angle = (a: { x: number; y: number; z: number }, b: { x: number; y: number; z: number }): number => Math.acos(Math.max(-1, Math.min(1, a.x * b.x + a.y * b.y + a.z * b.z)));

describe('the helm in the player’s hand', () => {
  it('is taken with the ship as it is: its own heading, the share of its speed it is making', () => {
    const helm = takeHelm('s', { x: 0.6, y: 0, z: 0.8 }, 0.4);
    expect(helm).toMatchObject({ shipId: 's', heading: { x: 0.6, y: 0, z: 0.8 }, throttle: 0.4, turning: false });
    expect(takeHelm('s', ahead, 7).throttle).toBe(1);
    expect(takeHelm('s', ahead, -1).throttle).toBe(0);
  });

  it('a key held asks for a heading a fixed angle ahead of the ship’s own, so the ship goes on turning; let go, it steadies', () => {
    const helm = takeHelm('s', ahead, 0.5);
    // Hard to starboard: to starboard of a bow at +z is +x.
    steerHelm(helm, { ...idle, turn: 1 }, ahead, 1 / 60);
    expect(angle(helm.heading, ahead)).toBeCloseTo(HELM_LEAD.yaw, 9);
    expect(helm.heading.x).toBeGreaterThan(0);
    expect(helm.heading.y).toBeCloseTo(0, 12);
    // The ship has come round twenty degrees: what is asked for is still the same angle ahead of it.
    const now = turned(ahead, (20 * Math.PI) / 180, 0);
    steerHelm(helm, { ...idle, turn: 1 }, now, 1 / 60);
    expect(angle(helm.heading, now)).toBeCloseTo(HELM_LEAD.yaw, 9);
    // Let go: the heading asked for is the heading it has. And it stays that when the ship then moves under it.
    steerHelm(helm, idle, now, 1 / 60);
    expect(angle(helm.heading, now)).toBeCloseTo(0, 6);
    const steady = { ...helm.heading };
    steerHelm(helm, idle, turned(now, 0.1, 0), 1 / 60);
    expect(helm.heading).toEqual(steady);
    // To port is the other way.
    steerHelm(helm, { ...idle, turn: -1 }, ahead, 1 / 60);
    expect(helm.heading.x).toBeLessThan(0);
  });

  it('climbs and dives within a limit: a ship is not stood on its nose or its tail', () => {
    const helm = takeHelm('s', ahead, 0.5);
    steerHelm(helm, { ...idle, climb: 1 }, ahead, 1 / 60);
    expect(Math.asin(helm.heading.y)).toBeCloseTo(HELM_LEAD.pitch, 9);
    let heading = { ...ahead };
    for (let i = 0; i < 20; i++) { steerHelm(helm, { ...idle, climb: 1 }, heading, 1 / 60); heading = { ...helm.heading }; }
    expect(Math.asin(helm.heading.y)).toBeCloseTo(HELM_CLIMB_LIMIT, 9);
    for (let i = 0; i < 40; i++) { steerHelm(helm, { ...idle, climb: -1 }, heading, 1 / 60); heading = { ...helm.heading }; }
    expect(Math.asin(helm.heading.y)).toBeCloseTo(-HELM_CLIMB_LIMIT, 9);
    expect(Math.hypot(helm.heading.x, helm.heading.y, helm.heading.z)).toBeCloseTo(1, 9);
  });

  it('the throttle runs up and down while its key is held, between stopped and full, and all stop is all stop', () => {
    const helm = takeHelm('s', ahead, 0);
    for (let i = 0; i < 60; i++) steerHelm(helm, { ...idle, power: 1 }, ahead, 1 / 60);
    expect(helm.throttle).toBeCloseTo(THROTTLE_RATE, 6);
    for (let i = 0; i < 120; i++) steerHelm(helm, { ...idle, power: 1 }, ahead, 1 / 60);
    expect(helm.throttle).toBe(1);
    for (let i = 0; i < 30; i++) steerHelm(helm, { ...idle, power: -1 }, ahead, 1 / 60);
    expect(helm.throttle).toBeCloseTo(1 - THROTTLE_RATE / 2, 6);
    steerHelm(helm, { ...idle, power: 1, stop: true }, ahead, 1 / 60);
    expect(helm.throttle).toBe(0);
  });

  it('the simulation is told of a change worth telling, and not more often than it need be', () => {
    const helm = takeHelm('s', ahead, 0.5);
    expect(helmDue(helm, 10)).toBe(true);
    helmSent(helm, 10);
    // Nothing has changed: nothing to tell, however long it has been.
    expect(helmDue(helm, 60)).toBe(false);
    // A turn begun: told, but not within the interval of the last telling.
    steerHelm(helm, { ...idle, turn: 1 }, ahead, 1 / 60);
    expect(helmDue(helm, 10 + HELM_SEND_EVERY / 2)).toBe(false);
    expect(helmDue(helm, 10 + HELM_SEND_EVERY * 1.01)).toBe(true);
    helmSent(helm, 11);
    // A hair more throttle is not worth telling; a tenth more is; and all stop is told however small the step to it.
    helm.throttle = 0.505;
    expect(helmDue(helm, 12)).toBe(false);
    helm.throttle = 0.6;
    expect(helmDue(helm, 12)).toBe(true);
    helm.throttle = 0.01; helmSent(helm, 12);
    helm.throttle = 0;
    expect(helmDue(helm, 13)).toBe(true);
  });
});
