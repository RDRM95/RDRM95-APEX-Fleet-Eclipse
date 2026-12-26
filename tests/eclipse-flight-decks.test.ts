import {expect,it} from 'vitest';
import {flightDecks} from '@/ui/screens/flightDecks';
import {orbitalDefence} from '@/ui/screens/orbitalDefence';
import {fourFleetPreset} from '@/ui/screens/fleetSize';
import {buildCustomBattle} from '@/scenarios';
import {withOculus} from '@/scenarios/oculus';
import {BattleSimulation} from '@/simulation/battle';

it('counts carrier and station complements against deployed hangars, not active wings',()=>{
  const input=orbitalDefence(42);
  const sim=new BattleSimulation(withOculus(buildCustomBattle(input),'wings'));
  const ships=sim.ships;
  const capacity=ships.reduce((n,s)=>n+(s.hangar?.remaining??0),0);
  expect(flightDecks(input,'wings',false)).toEqual({embarked:capacity-128,oculus:128,total:capacity});
  input.sideA.counts.alliance_fighter=9000;
  expect(flightDecks(input,'wings',false).total).toBe(capacity);
  input.reinforcementCounts={alliance_carrier:2};
  input.reinforcementFaction='alliance';
  expect(flightDecks(input,'wings',false).total).toBe(capacity);
  input.reinforcementTime=10;
  expect(flightDecks(input,'wings',false).total).toBe(capacity+48);
});
it('honours the two existing per-fleet limits, custom overrides and Hardcore',()=>{
  const input=fourFleetPreset();
  expect(flightDecks(input,'wings',false)).toEqual({embarked:0,oculus:320,total:320});
  expect(flightDecks(input,'rules',true).total).toBe(48);
  expect(flightDecks(input,'rules',false).total).toBe(0);
  input.sideB.oculus=0;
  expect(flightDecks(input,'swarm',false).total).toBe(160);
});
