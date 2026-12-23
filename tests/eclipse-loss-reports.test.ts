import { describe, expect, it, vi } from 'vitest';
import { LossReports, otherLosses } from '@/ui/lossReports';
import { ShipKillScoreboard } from '@/simulation/killScoreboard';
import type { BattleEvent } from '@/simulation/types';
import { BattleSimulation } from '@/simulation/battle';
import { buildCustomBattle } from '@/scenarios';

type Loss = Extract<BattleEvent, { type: 'ship_destroyed' }>;
const destroyed = (shipId: string, overrides: Partial<Loss> = {}): Loss => ({
  t:26, type:'ship_destroyed', shipId, name:'Interceptor '+shipId, killerId:'flagship',
  side:'A', faction:'alliance', classId:'alliance_fighter', role:'fighter', pos:{x:0,y:0,z:0},
  ...overrides,
});
const killer = (id: string) => ({id, name:'Sovereign'});

describe('casualty reports from the combat log', () => {
  it('distinguishes losses from hits, withdrawals and duplicate packets, using the observer’s actual side', () => {
    const reports = new LossReports('B');
    const fighter = destroyed('one');
    const events: BattleEvent[] = [
      { type:'ship_withdrawing', t:1, shipId:'withdrawn' },
      { type:'barriers_down', t:2, shipId:'disabled' },
      fighter, {...fighter},
    ];
    for (const e of events) reports.receive(e,'all');
    expect(reports.advance(0,true,killer)).toMatchObject({
      tier:'fighter', ownLoss:false, source:'Sovereign', allied:0, hostile:1,
    });
    expect(reports.advance(5,true,killer)).toBeUndefined();
  });

  it('reports the credited ship from live combat without changing the event stream', () => {
    const config = buildCustomBattle({
      seed:52, rulesId:'prime_apex', environment:'deep_space', startingDistanceKm:37,
      sideA:{ faction:'alliance', name:'Fifth', formation:'line_abreast', counts:{alliance_cruiser:2,alliance_fighter:6} },
      sideB:{ faction:'reaper', name:'Vanguard', formation:'strike_wedge', counts:{reaper_capital:2} },
    });
    const sim = new BattleSimulation(config), control = new BattleSimulation(config);
    const reports = new LossReports('A');
    sim.onEvent = e => reports.receive(e,'all');
    let seen = false;
    for (let i=0; i<600 && !sim.finished; i++) {
      sim.step();
      control.step();
      const report = reports.advance(.05,true,id => sim.getShip(id));
      if (report?.event.killerId) {
        expect(report.source).toBe(sim.getShip(report.event.killerId)!.name);
        seen = true;
        break;
      }
    }
    expect(seen).toBe(true);
    expect(sim.events).toEqual(control.events);
  });

  it('holds a single report for a 12,351-hull packet while the complete ledger still reconciles', () => {
    const reports = new LossReports('A'), ledger = new ShipKillScoreboard();
    const batch = Array.from({length:12351}, (_,i) => destroyed(String(i), {side:i<9245?'A':'B'}));
    batch[11000] = destroyed('11000', { side:'B', classId:'reaper_capital', role:'reaper_capital', killerId:'atlas' });
    for (const e of batch) reports.receive(e,'all');
    const source = vi.fn((id: string) => ({ id, name:'SSV Atlas' }));
    ledger.sync(batch);
    const report = reports.advance(.05,true,source)!;
    expect(report.event.shipId).toBe('11000');
    expect(report.tier).toBe('capital');
    expect(report.source).toBe('SSV Atlas');
    expect(report.allied).toBe(ledger.total('A'));
    expect(report.hostile).toBe(ledger.total('B'));
    expect(otherLosses(report)).toBe('+'+(9245).toLocaleString()+' allied   ·   +'+(3105).toLocaleString()+' hostile');
    expect(reports.advance(0,true,source)).toBe(report);
    expect(reports.advance(4,true,source)).toBeUndefined();
    expect(source).toHaveBeenCalledTimes(1);
  });

  it('prioritises the watched fighter and keeps the source attached only to its own victim', () => {
    const reports = new LossReports('A');
    reports.receive(destroyed('carrier', {role:'carrier'}),'all','pilot');
    reports.receive(destroyed('rival', {side:'B', killerId:'pilot'}),'all','pilot');
    const report = reports.advance(0,true,id => ({id, name:'Arrow Three'}))!;
    expect(report.event.shipId).toBe('rival');
    expect(report.source).toBe('Arrow Three');
    expect(otherLosses(report)).toBe('+1 allied');
  });

  it('filters ambient losses in the cockpit and promotes a capital after a readable interval', () => {
    const reports = new LossReports('A');
    reports.receive(destroyed('one'),'all','pilot',true);
    expect(reports.advance(.1,true,killer)).toBeUndefined();
    reports.receive(destroyed('two'),'all');
    const fighter = reports.advance(.1,true,killer);
    reports.receive(destroyed('flag', {role:'dreadnought',classId:'alliance_dreadnought'}),'major');
    expect(reports.advance(.5,true,killer)).toBe(fighter);
    expect(reports.advance(.5,true,killer)?.role).toBe('Dreadnought');
    reports.receive(destroyed('station',{role:'carrier',classId:'alliance_orbital_station'}),'major');
    expect(reports.advance(4,true,killer)?.tier).toBe('station');
  });

  it('clears pending notices during filming and never fabricates missing credit', () => {
    const reports = new LossReports('A');
    reports.receive(destroyed('one'),'off');
    reports.receive(destroyed('two'),'major');
    expect(reports.advance(.1,true,killer)).toBeUndefined();
    reports.receive(destroyed('unattributed',{killerId:undefined}),'all');
    expect(reports.advance(0,true,killer)?.source).toBeUndefined();
    reports.receive(destroyed('pending'),'all');
    expect(reports.advance(0,false,killer)).toBeUndefined();
    expect(reports.advance(9,true,killer)).toBeUndefined();
    reports.receive(destroyed('missing'),'all');
    const lost = reports.advance(0,true,() => undefined)!;
    expect(lost.source).toBeUndefined();
    expect(otherLosses(lost)).toBe('');
  });
});
