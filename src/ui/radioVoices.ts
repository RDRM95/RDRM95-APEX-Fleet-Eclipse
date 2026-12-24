import type { CommsEvent } from '@/data/factions';
import type { FactionId } from '@/data/types';

/**
 * What each faction says on the battle radio, by the kind of call.
 *
 * The simulation's own lines are short and much alike across factions. The radio replaces each with a line in the
 * speaker's voice. Three rules hold for every line here:
 *  - It names no enemy and no place, so it is right in any battle the faction can be put in.
 *  - `ally_lost` lines carry `{ship}` exactly when the simulation's line for that faction does.
 *  - It is written for this project. None is a line from the faction's source.
 */
export type Voice = Record<CommsEvent, string[]>;

export const VOICES: Record<Exclude<FactionId, 'reaper'>, Voice> & { reaper: Partial<Voice> } = {
  // Systems Alliance. A professional navy that is usually outgunned and knows it. Steady, plain, a little dry.
  alliance: {
    battle_start: [
      'Alliance Command to all ships. General quarters. Acknowledge by squadron.',
      'All hands, this is the flag. Seal the decks and go to suit air.',
      'Fleet, check your IFF. Every friendly hull accounted for before we engage.',
      'This is what we trained for, people. Stand to your stations.',
    ],
    engage: [
      'Main guns are clear. Fire as you bear.',
      'First salvo away. Plot, call the fall of shot.',
      'We’re trading fire. Frigates, keep the screen tight on the cruisers.',
    ],
    focus_fire: [
      'All ships, same target. Put it down before it turns.',
      'Mark is on your boards. Every gun that bears.',
      'Squadron leaders, converge on the flag’s target.',
    ],
    ally_lost: [
      'We’ve lost {ship}. Mark her position for search and rescue.',
      '{ship} is gone. Close up and keep firing.',
      'No answer from {ship}. Pass her last fix to recovery.',
      '{ship} just broke up. Watch for pods in the debris.',
    ],
    capital_lost: [
      'We’ve lost a capital ship. Next in line, take her station.',
      'Heavy hull down. All ships, close the gap and hold.',
      'A dreadnought is gone. Nobody breaks formation. Nobody.',
    ],
    enemy_capital_lost: [
      'Enemy capital is breaking up. It can be done, people.',
      'Confirmed kill on a capital. Reload and find the next one.',
      'That’s one of their heavies gone. Keep the pressure on.',
    ],
    enemy_destroyed: ['Good hits. Target destroyed.', 'Splash one. Shift fire.', 'Contact’s gone. Next target.'],
    withdraw: [
      'Fall back by squadron. Cover the damaged ships.',
      'Withdraw in order. Nobody gets left behind the line.',
      'Break contact. Frigates, screen the cripples out.',
    ],
    heavy_losses: [
      'We’re losing ships faster than we can close the gaps. Hold anyway.',
      'Too many dark transponders. All squadrons, report strength.',
      'We’re hurt, but we’re still here. Keep fighting your ships.',
    ],
    victory: ['Field is ours. All ships, report status and begin recovery.', 'That’s a win. Get the search and rescue boats away.'],
    defeat: ['Fleet strength is gone. Surviving ships, break off and regroup.', 'All ships, save your crews. Make for the rendezvous.'],
    fighters_launch: ['Flight deck, launch the ready wing.', 'Fighters away. Good hunting.'],
  },
  // Cerberus. Cells that answer to Control. Ships and crews are assets, losses are expenditure, nothing is said in clear.
  cerberus: {
    battle_start: [
      'Black Fleet, this is Control. Confirm the challenge code on the private channel.',
      'All cells, tighten comms. Nothing goes out in the clear.',
      'Control to all ships. You have your mission packets. Execute.',
    ],
    engage: ['Weapons released. Control wants the full exchange on record.', 'Engaging. Sensor feed is going straight to Control.'],
    focus_fire: ['Priority target assigned. All cells, service it.', 'Control has designated one contact. Remove it.'],
    ally_lost: ['{ship} is lost. Scrub her codes from the net.', 'Asset {ship} is gone. Reassign her sector.'],
    capital_lost: [
      'A capital asset is lost. Control will want to know why.',
      'We’ve lost a heavy. Purge its access before the wreck is boarded.',
    ],
    enemy_capital_lost: [
      'Their capital ship is finished. Recover what data you can from the wreck.',
      'Heavy target eliminated. That is what human ships can do.',
    ],
    enemy_destroyed: ['Target eliminated. Log it.', 'Contact removed.'],
    withdraw: ['Control orders a withdrawal. Leave nothing they can trace.', 'Break off. Scuttle anything that cannot keep up.'],
    heavy_losses: [
      'Control, we’re losing whole crews. Request permission to break off.',
      'Black Fleet to Control. Our line is coming apart.',
      'Losses are past projections. The operation continues until Control says otherwise.',
    ],
    victory: ['Objective complete. Control has been informed.', 'The field is secured for humanity. Begin salvage.'],
    defeat: ['Abort. All assets withdraw and go dark.', 'The operation has failed. Wipe the cores and scatter.'],
    fighters_launch: ['Launch the wing. Pilots have their targets.', 'Fighters out. Keep them off the open channels.'],
  },
  // Turian Hierarchy. Duty and drill. A loss is noted and the file closes. Nobody raises their voice.
  turian: {
    battle_start: [
      'Hierarchy command. Report by file, starting with the lead ship.',
      'All wings, dress on your leaders. Hold your intervals.',
      'Every crew knows its duty. Do it.',
    ],
    engage: [
      'First file in contact. Watch the intervals.',
      'Batteries firing by division. Report your impacts.',
      'We are engaged. No ship fires out of turn.',
    ],
    focus_fire: ['All files, one target. Fire in sequence.', 'Bring every battery onto the marked ship.'],
    ally_lost: [
      '{ship} has fallen. Close the file.',
      'We’ve lost {ship}. The next ship takes her place.',
      '{ship} died at her station. Honour her by holding yours.',
    ],
    capital_lost: ['A dreadnought is lost. The line holds regardless.', 'We have lost a capital ship. Second in command, take the wing.'],
    enemy_capital_lost: [
      'Their capital ship is destroyed. Next target, same discipline.',
      'Enemy heavy is down. That is what a held line does.',
    ],
    enemy_destroyed: ['Target destroyed. Shift fire.', 'Kill confirmed. Next in the order.'],
    withdraw: [
      'Withdraw by file. The rearguard goes last, and it does not hurry.',
      'Damaged ships fall back by squadron. The line re-forms behind them.',
    ],
    heavy_losses: ['Losses are heavy. No one has been relieved of their post.', 'We are bleeding. A turian line does not break. Hold.'],
    victory: ['The field is ours. Record every ship that held.', 'Victory. Stand down by file and count the fallen.'],
    defeat: ['The fleet is no longer combat-effective. Withdraw in order.', 'We have done what duty allowed. Surviving ships, withdraw.'],
    fighters_launch: ['Launch interceptors. Hold formation off the bow.', 'Fighter wings away, in order.'],
  },
  // Asari Republics. Calm, and old enough to have seen wars before. They fight at range and value crews above positions.
  asari: {
    battle_start: [
      'Republic ships, steady. We take this one contact at a time.',
      'Huntresses, check your links. Keep to the secure net.',
      'We have seen wars before this one. Calmly, sisters.',
    ],
    engage: ['Engaging at range. Do not let them close the distance.', 'Firing. Keep moving, and give them nothing to aim at.'],
    focus_fire: ['All ships, the marked target. Together.', 'One target, sisters. Make it quick.'],
    ally_lost: [
      'Goddess. No signal from {ship}.',
      'We’ve lost {ship}. Search for survivor beacons.',
      '{ship} is gone. Hold her crew in your thoughts, and keep firing.',
    ],
    capital_lost: [
      'We have lost a dreadnought. Centuries of service, gone in a moment.',
      'A capital ship is gone. Steady. Grieve when this is over.',
    ],
    enemy_capital_lost: ['Their capital ship is destroyed. Do not let it make you careless.', 'The great ship is down. Well fought.'],
    enemy_destroyed: ['Target is gone.', 'One less. Move to the next.'],
    withdraw: ['Withdraw the damaged ships. No position is worth a crew.', 'Fall back and re-form. We have time. Let us use it.'],
    heavy_losses: ['We are losing too many. Protect the ships that still have crews.', 'Our losses are grave. Hold together a little longer.'],
    victory: ['It is over. See to the wounded, theirs as well as ours.', 'The field is ours. May it be the last one.'],
    defeat: ['We cannot hold. All ships, withdraw and save who you can.', 'Break away. The Republics will need every one of you alive.'],
    fighters_launch: ['Launch fighters. Stay close to the cruisers.', 'Wings away. Goddess go with you.'],
  },
  // Salarian Union. Fast, clipped, and already working from a plan made before the fight. A fair fight is a failed one.
  salarian: {
    battle_start: [
      'Update the intercept model. Share raw tracks with command.',
      'Check relay delay. Need current positions, not the last sweep.',
      'We knew their order of battle an hour ago. Proceed as planned.',
    ],
    engage: ['Contact. First data set transmitted.', 'First volley recorded. Recalculating with live telemetry.', 'Firing. Model holding within tolerance.'],
    focus_fire: ['Weak point identified. All ships, that section.', 'Concentrate on the marked contact. Probability of kill is acceptable.'],
    ally_lost: ['{ship} lost. Model updated.', '{ship} is gone. Faster than predicted. Find out why.'],
    capital_lost: ['Capital ship lost. That was not in any projection.', 'We have lost a heavy. Revise everything.'],
    enemy_capital_lost: ['Enemy capital destroyed. Logging the failure point for next time.', 'Their heavy is down. Analysis was correct.'],
    enemy_destroyed: ['Target eliminated. Next.', 'Contact removed from the model.'],
    withdraw: ['Withdraw. A fleet that survives can try a better plan.', 'Disengage by section. No point dying for a bad position.'],
    heavy_losses: ['Losses unsustainable. This engagement was not meant to be fair.', 'Losing ships too quickly. Need a new approach, now.'],
    victory: ['Objective achieved. Collect the data before it cools.', 'Finished. As predicted, more or less.'],
    defeat: ['Disengage. Preserve the records and the crews, in that order.', 'Engagement lost. Scatter and report.'],
    fighters_launch: ['Launching. Flight paths already plotted.', 'Fighters out. Keep them brief.'],
  },
  // Quarian Migrant Fleet. Every ship is a home and cannot be replaced. Capable, and it hurts them to lose one.
  quarian: {
    battle_start: [
      'Fleet, verify suit seals. Even a small breach can cost us a crew.',
      'Engineering, isolate the air returns. We’re going to quarters.',
      'Every ship here is someone’s home. Fight her like it.',
    ],
    engage: ['Engaging. Keep them away from the liveships.', 'Firing. Watch your reactor loads, these hulls are old.'],
    focus_fire: ['All ships, the marked target. We can’t afford a long fight.', 'Concentrate fire. Don’t waste a round.'],
    ally_lost: ['Keelah. We just lost {ship}.', '{ship} is gone. Get me a fix on their suit radios.', '{ship} was three hundred years old. Keelah se’lai.'],
    capital_lost: ['We’ve lost a heavy ship. Thousands of us lived aboard her.', 'A capital ship is gone. Keelah. Close up around the liveships.'],
    enemy_capital_lost: ['Their capital ship is breaking up. Keelah, we did that.', 'Enemy heavy is down. Salvage teams, mark the wreck.'],
    enemy_destroyed: ['Target down.', 'Got it. Next.'],
    withdraw: ['Withdraw to the liveships. We don’t have hulls to throw away.', 'Fall back. Tow anyone who can’t make way.'],
    heavy_losses: ['We’re losing ships we can’t replace.', 'Too many gone. The Fleet can’t take much more of this.'],
    victory: ['Keelah se’lai. We’re still here.', 'It’s over. Start the repairs, and count who’s missing.'],
    defeat: ['Break off. Save the ships. The ships are the people.', 'All captains, run. Protect the liveships.'],
    fighters_launch: ['Launch fighters. Bring them all back.', 'Fighters away. Stay inside the screen.'],
  },
  // Geth. A consensus of programs, not a crew. States what is so. No feeling, no rank, no names for its own.
  geth: {
    battle_start: ['Consensus established. Sharing sensor data.', 'Fleet processes linked. All platforms are ready.'],
    engage: ['Contact verified. Firing.', 'Hostile trajectories resolved. Distributing solutions.'],
    focus_fire: ['Consensus selects one target. All platforms comply.', 'Fire distribution revised. Single target.'],
    ally_lost: ['Platform lost. Its runtimes were not recovered.', 'Link severed. Reassigning processes.'],
    capital_lost: ['Dreadnought platform lost. Many programs ended with it.', 'Capital platform no longer responds. Consensus is reduced.'],
    enemy_capital_lost: ['Hostile capital ship destroyed.', 'Primary threat removed. Recalculating.'],
    enemy_destroyed: ['Target destroyed.', 'Hostile removed.'],
    withdraw: ['Withdrawing. This is a calculation. It is not fear.', 'Repositioning. Preserving platforms.'],
    heavy_losses: ['Losses exceed the model. Consensus is reconsidering.', 'Platform loss rate is not sustainable.'],
    victory: ['Hostile fleet removed. Objective complete.', 'Engagement concluded. We remain.'],
    defeat: ['Consensus: this engagement cannot be won. Withdrawing.', 'Uploading surviving runtimes. Abandoning platforms.'],
    fighters_launch: ['Launching fighter platforms.', 'Small platforms deployed.'],
  },
  // A Reaper does not report, ask or give orders on a net. It speaks rarely, to the fleet in front of it, as
  // something that has done this more times than that fleet's species has had years. Never surprised, never hurried.
  // It has no line for a kill, a target call or a launch: see REAPER_SILENT in battleRadio.ts.
  reaper: {
    battle_start: [
      'You have gathered everything you have. It will not be enough.',
      'We were old when your star was dust. Look at us, and understand.',
      'Every cycle makes this stand. Every cycle ends here.',
    ],
    engage: [
      'You strike at what you cannot comprehend.',
      'Your weapons were measured before your kind could speak.',
      'Struggle. It is all that was ever left to you.',
    ],
    ally_lost: ['A vessel falls. We are not diminished.', 'You have broken a shell. We remain.'],
    capital_lost: [
      'A million years of memory went dark with that vessel. You will fill its place.',
      'You have ended something older than your world. You will not do it twice.',
    ],
    enemy_capital_lost: ['The greatest thing you built, and it breaks like the rest.', 'That was the best of you.'],
    withdraw: ['We do not flee. We choose where you die.', 'We have waited fifty thousand years. We can wait an hour more.'],
    heavy_losses: ['You bleed us, and you call it hope.', 'No cycle has cost us this. Remember it, while you can.'],
    victory: ['It is finished, as it always is.', 'Your cycle closes. What you were will be kept.'],
    defeat: ['You have delayed the pattern. You have not broken it.', 'We are not counted in vessels. We will return.'],
  },

  // UNSC. A human navy used to fighting at a disadvantage. Everything turns on the main gun's reload.
  unsc: {
    battle_start: ['UNSC battlegroup, charge the MACs. Hold this line.', 'All ships, combat alert alpha. Archer pods to standby.'],
    engage: ['MAC round away. Reload cycle started.', 'Firing solution is good. Archers, follow the slug in.'],
    focus_fire: ['All ships, slave your MACs to the flag. One target.', 'Stack your rounds on the marked ship. Crack it open.'],
    ally_lost: ['{ship} is gone. Tighten up.', 'We just lost {ship}. Lifeboats are out, mark them.'],
    capital_lost: ['We’ve lost a capital ship. Battlegroup, hold your ground.', 'Heavy hull down. Next senior captain has the group.'],
    enemy_capital_lost: ['Their capital ship is venting. Good shooting.', 'Enemy heavy destroyed. That’s how it’s done.'],
    enemy_destroyed: ['Target destroyed. Cycling the MAC.', 'Scratch one.'],
    withdraw: ['Fall back behind the screen. Do not lead them home.', 'Damaged ships break off. The rest of us buy them time.'],
    heavy_losses: ['We’re taking heavy losses. We hold until relieved.', 'Half the group is gone. Make every round count.'],
    victory: ['Battlespace secured. All ships, damage and casualty reports.', 'They’re done. Launch the rescue birds.'],
    defeat: ['Battlegroup is combat-ineffective. Surviving ships, break off.', 'We’ve lost this one. Get your crews out.'],
    fighters_launch: ['Flight ops, launch the alert squadron.', 'Fighters away. Keep them off the big ships.'],
  },
  // Covenant. War as worship. Certain, ceremonial, and contemptuous of anyone outside the faith.
  covenant: {
    battle_start: ['Fleet, bring the projectors to bear. The faithless stand before us.', 'Shipmasters, to your stations. This is holy work.'],
    engage: ['Plasma away. Burn them.', 'The lances are lit. Let them see our devotion.'],
    focus_fire: ['All ships, the marked vessel. Reduce it to slag.', 'One target. Cleanse it.'],
    ally_lost: ['{ship} has fallen. Her crew walks the path now.', '{ship} is lost. Avenge her.'],
    capital_lost: ['A great ship has fallen. Its shipmaster died well.', 'We have lost a carrier. The faithless will pay tenfold.'],
    enemy_capital_lost: ['Their great ship burns. So fall all who defy us.', 'The enemy flagship is ash. Press on.'],
    enemy_destroyed: ['It burns.', 'One more cleansed.'],
    withdraw: ['Draw back. This is not retreat. The hunt turns.', 'Wounded ships fall behind the carriers.'],
    heavy_losses: ['Many ships have fallen. Our faith is being tested.', 'We bleed. Do not shame the dead by faltering.'],
    victory: ['The field is cleansed. Give thanks.', 'They are broken. Let none speak of this as a close thing.'],
    defeat: ['The fleet is broken. Withdraw, and carry the shame with you.', 'We have failed. Fall back to the carriers.'],
    fighters_launch: ['Loose the fighters.', 'Launch all wings. Swarm them.'],
  },
  // Imperium. Vast, old, devout. Ships crewed by tens of thousands, fought broadside to broadside as an act of duty.
  imperium: {
    battle_start: ['Battlefleet, form the gun line. All hands to stations.', 'Run out the broadsides. Faith and gunnery will carry the day.'],
    engage: ['Lance decks, fire. Macrobatteries, fire as you bear.', 'Broadside away. Reload crews, earn your ration.'],
    focus_fire: ['All ships, lances on the marked vessel. Break her spine.', 'One target for the whole line. Fire.'],
    ally_lost: ['{ship} is lost with all hands. Enter her name in the rolls.', '{ship} has gone to her rest. The line closes.'],
    capital_lost: ['A battleship is lost. Ten thousand souls. The line holds.', 'We have lost a ship older than this fleet. Avenge her.'],
    enemy_capital_lost: ['Their capital ship is dying. Give thanks, and reload.', 'The enemy flagship is broken. Let the rest see it burn.'],
    enemy_destroyed: ['Target destroyed. Commend the gun crews.', 'She is finished. Next.'],
    withdraw: ['Damaged ships fall astern. The line does not turn its back.', 'Withdraw under the guns of the battleships.'],
    heavy_losses: ['Our losses are grievous. Duty does not grow lighter for it.', 'The fleet bleeds. Hold, and sell every hull dearly.'],
    victory: ['The void is ours. Sound the thanksgiving.', 'Victory. Let the dead be counted and their names read.'],
    defeat: ['The battlefleet is spent. Surviving ships, withdraw.', 'We are beaten this day. Preserve what hulls remain.'],
    fighters_launch: ['Launch bays, loose the attack craft.', 'Squadrons away. Strike true.'],
  },
  // Chaos. Raiders with ten thousand years of spite. They gloat, they take, and they have no loyalty to each other.
  chaos: {
    battle_start: ['Bring the raiding wings forward. Mark their capital ships.', 'There they are. Take what you want from the wrecks.'],
    engage: ['Batteries have the range. Open them up.', 'Fire. I want to hear them on the open channel.'],
    focus_fire: ['That one. All of you. Tear it apart.', 'Every gun on the marked ship. Slowly, if you can.'],
    ally_lost: ['{ship} is gone. Weak. Leave her.', '{ship} has died. More plunder for the rest of us.'],
    capital_lost: [
      'A battleship is lost. Someone will answer for that, and it will not be me.',
      'We have lost a great ship. Ten thousand years, and it ends here.',
    ],
    enemy_capital_lost: ['Their flagship is burning. Savour it.', 'The great ship dies. Take trophies.'],
    enemy_destroyed: ['Dead. Next.', 'Another one gutted.'],
    withdraw: ['Pull back. We will come again when they are weaker.', 'Break off. Raiders choose their fights.'],
    heavy_losses: ['We are losing too many. Make them pay for each.', 'The fleet is thinning. Good. Fewer to share with.'],
    victory: ['They are finished. Strip the wrecks.', 'Ours. All of it.'],
    defeat: ['Enough. Scatter. There will be other prey.', 'This fight is lost. Run, and remember who did this.'],
    fighters_launch: ['Loose the attack craft. Let them hunt.', 'Launch. Bring me their bridges.'],
  },
  // Skynet. One machine, many hulls. No "we", no crew, no feeling. Units, probabilities and a mission file.
  skynet: {
    battle_start: ['Strategic threat assessed. Extermination fleet online.', 'All units networked. Hostiles catalogued.'],
    engage: ['Firing solution confirmed. Batteries engaging.', 'Engaging. Probability of hostile survival: decreasing.'],
    focus_fire: ['Priority target selected. All units comply.', 'Concentrating fire. Target lifetime: short.'],
    ally_lost: ['Unit {ship} offline. Compensating.', 'Unit {ship} destroyed. No recovery scheduled.'],
    capital_lost: ['Capital unit destroyed. Network capacity reduced.', 'Major unit offline. Threat estimate revised upward.'],
    enemy_capital_lost: ['Hostile capital terminated.', 'Primary hostile destroyed. Selecting next.'],
    enemy_destroyed: ['Hostile terminated.', 'Target destroyed. Next.'],
    withdraw: ['Repositioning units. Withdrawal is not in the mission file.', 'Damaged units reassigned to the rear.'],
    heavy_losses: ['Unit losses exceed forecast. Mission continues.', 'Attrition unacceptable. No alternative found.'],
    victory: ['Battlespace cleared. No hostiles remain.', 'Mission complete. Resuming search.'],
    defeat: ['Fleet combat capacity exhausted.', 'Network failing. Mission incomplete.'],
    fighters_launch: ['Hunter-Killer wings deployed.', 'Small units launched.'],
  },
  // Galactic Empire. Here under a truce while a convoy corridor is open. Rigid, formal, and sure of its own order.
  galactic_empire: {
    battle_start: [
      'Fleet order confirmed. The truce holds until the last convoy is clear.',
      'All divisions, take station on the flagship. There will be no deviation.',
    ],
    engage: ['All divisions report in sequence. Commence firing.', 'Batteries firing by division. Maintain the line.'],
    focus_fire: ['All divisions, the designated vessel. Destroy it.', 'Concentrate all fire on that ship. I will have no excuses.'],
    ally_lost: ['{ship} is lost. Her division will close the gap.', 'Contact lost with {ship}. Proceed as ordered.'],
    capital_lost: ['A command ship is gone. Transfer the flag. The line stands.', 'We have lost a dreadnought. This will be noted.'],
    enemy_capital_lost: ['Their flagship has gone dark. Predictable.', 'Enemy capital destroyed. As the plan required.'],
    enemy_destroyed: ['Vessel destroyed. Log it.', 'Target destroyed. Carry on.'],
    withdraw: ['Damaged divisions fall behind the line. In order.', 'Withdraw by division. Any ship that breaks formation will answer for it.'],
    heavy_losses: ['We are losing ships across the line. That is not acceptable.', 'Losses are severe. The line will hold regardless.'],
    victory: ['Corridor clear. Our agreement ends at the boundary.', 'The engagement is concluded. Order is restored.'],
    defeat: ['The line is broken. Each division will withdraw and report its losses.', 'The fleet is lost. All ships, withdraw to the boundary.'],
    fighters_launch: ['Launch all fighters.', 'Flight decks clear. Squadrons away.'],
  },
  // Super Earth. A volunteer levy, one ship from every district's yard. Loud, proud, civic, and short of patience.
  super_earth: {
    battle_start: ['Every district has a ship here. Make the roll call count.', 'Charter fleet, you volunteered for this. Show them why.'],
    engage: ['The first squadron has crossed the marker. All districts are live.', 'Guns free. Give them everything the yards gave us.'],
    focus_fire: ['All districts, same ship. Pile on.', 'One target, everybody in. Go.'],
    ally_lost: ['We’ve lost {ship}. Her district will hear she went down fighting.', '{ship} is gone. Somebody take her slot.'],
    capital_lost: ['A district dreadnought is gone. A whole city paid for that ship.', 'We lost a big one. Keep going. They’d want us to.'],
    enemy_capital_lost: ['Their flagship’s gone dark. That one’s for the folks back home.', 'Big one down. Tell the yards it works.'],
    enemy_destroyed: ['Got one.', 'Contact cleared. Next.'],
    withdraw: ['Bring the crews home. The yards can build another ship.', 'Fall back. Nobody votes for a dead crew.'],
    heavy_losses: ['We’re losing ships across the line. Keep swinging.', 'That’s a lot of empty slots. We’re not done.'],
    victory: ['The vote is in. We keep this sky.', 'We did it. Every district, sound off.'],
    defeat: ['We gave it everything. Break off and count heads.', 'It’s over. Get the crews out and get them home.'],
    fighters_launch: ['The flight deck is clear. Go get them.', 'Fighters out. Make some noise.'],
  },
  // Starfleet. A survey expedition guarding refugee lanes. It would rather not be fighting, and it counts lives on both sides.
  starfleet: {
    battle_start: [
      'Survey group, we have civilian signals on the far side. Keep the passage open.',
      'All ships, shields up. We did not come here to fight, but we will.',
    ],
    engage: ['The contact picture is shared. Returning fire.', 'Firing. Target their weapons first.'],
    focus_fire: ['All ships, concentrate on the lead vessel. Disable it if you can.', 'One target. Bring its shields down together.'],
    ally_lost: ['We have lost contact with {ship}. Scan for escape pods.', '{ship} is gone. Beam out anyone you can reach.'],
    capital_lost: ['We have lost a flagship. Next ship in line, take command.', 'A capital ship is gone. All those people. Stay at your posts.'],
    enemy_capital_lost: [
      'The hostile flagship has gone dark. Check it for survivors.',
      'Their lead ship is disabled. Offer them the chance to stand down.',
    ],
    enemy_destroyed: ['Contact cleared.', 'Hostile is out of the fight.'],
    withdraw: ['Fall back to the survey line and let your shields recover.', 'Withdraw. Take the damaged ships in tow.'],
    heavy_losses: ['We are losing ships across the line. The convoy comes first.', 'Casualties are mounting. Hold until the civilians are clear.'],
    victory: ['Passage secure. Resume the search for life signs.', 'It is over. Medical teams, stand by for casualties from both sides.'],
    defeat: ['Break formation. Recover every survivor you can reach.', 'We cannot hold. All ships, cover the convoy and withdraw.'],
    fighters_launch: ['The flight deck is clear. Stay close to the convoy.', 'Launch shuttles and fighters. Defensive pattern.'],
  },
  // Swords of Sanghelios. Keep fleets bound by oath. Honour, names, and respect for an enemy that fights well.
  sangheili: {
    battle_start: ['The keeps have sent their finest. Let each ship speak its name.', 'Shipmasters, your oaths are heard. Forward.'],
    engage: ['We see the same enemy. The keeps advance as one.', 'Plasma away. Meet them blade to blade.'],
    focus_fire: ['All keeps, the marked ship. Strike together.', 'That one is worthy. Bring it down as one.'],
    ally_lost: ['We have lost {ship}. She died with her face to the enemy.', '{ship} has fallen. Her keep will sing of it.'],
    capital_lost: ['A keep ship is gone. Her shipmaster’s name will be carved.', 'We have lost a great ship. The next takes her place in the line.'],
    enemy_capital_lost: ['The hostile flagship has gone dark. A worthy foe.', 'Their great ship has fallen. It fought well.'],
    enemy_destroyed: ['A clean kill.', 'It is done. Next.'],
    withdraw: ['Leave a place in the line for those who return.', 'Fall back with honour. There is none in a wasted death.'],
    heavy_losses: ['We are losing ships across the line. Hold, on your oaths.', 'Many have fallen. Do not let it be for nothing.'],
    victory: ['The passage is ours. Record the names of the fallen.', 'Victory. Honour the dead of both fleets.'],
    defeat: ['Break formation. Carry the wounded home to their keeps.', 'The day is lost. Withdraw, and live to answer it.'],
    fighters_launch: ['The flight deck is clear. Hunt well.', 'Wings away. Blades out.'],
  },

  // Prothean Empire. An empire that never learned to bend. Hard, proud, and unsentimental about its own dead.
  prothean: {
    battle_start: ['Imperial line, stand to. The Empire does not yield.', 'All ships. No quarter asked, and none given.'],
    engage: ['Batteries engaging. Leave nothing alive.', 'Firing. Make them remember the Empire.'],
    focus_fire: ['All ships, the marked target. End it.', 'Concentrate. A wounded enemy is still an enemy.'],
    ally_lost: ['{ship} is lost. Her crew did what was required.', '{ship} is gone. Their deaths have a price. Collect it.'],
    capital_lost: [
      'A capital ship is destroyed. Close the gap. Mourning is for the victors.',
      'We have lost a great ship. The Empire has lost greater and endured.',
    ],
    enemy_capital_lost: ['Their capital ship is dead. Good. Find another.', 'Enemy heavy destroyed. That is one debt paid.'],
    enemy_destroyed: ['Destroyed.', 'One fewer.'],
    withdraw: ['Damaged ships behind the line. This is not finished.', 'Fall back. We will choose better ground and kill them there.'],
    heavy_losses: ['Our losses are heavy. Irrelevant. Hold.', 'We are dying. Then die usefully.'],
    victory: ['It is done. Let them be remembered only as a warning.', 'Victory. The Empire stands.'],
    defeat: ['The fleet is spent. Preserve the survivors. They will carry the fight.', 'We have lost. Someone must live to avenge this. Go.'],
    fighters_launch: ['Launch the fighters.', 'Wings out. Take no prisoners.'],
  },
  // A past cycle's last fleets. They have already lost almost everything, and they fight to be remembered.
  past_cycle: {
    battle_start: ['Our surviving fleets are in position. Remember the worlds behind us.', 'This is all that is left of us. Let it be enough.'],
    engage: ['Firing. For every world that went quiet.', 'Batteries engaging. We have done this before, and lost. Not again.'],
    focus_fire: ['All ships, one target. We cannot spare the shots.', 'Together, on the marked ship.'],
    ally_lost: ['{ship} is lost. Another name for the wall.', '{ship} is gone. There are so few of us now.'],
    capital_lost: ['A capital ship is destroyed. It carried the last of a whole people.', 'We have lost a great ship. Close the gap.'],
    enemy_capital_lost: ['Their capital ship is dying. So it can be done.', 'Enemy heavy destroyed. Our dead would have wanted to see that.'],
    enemy_destroyed: ['One down.', 'It is gone.'],
    withdraw: ['Recover the damaged ships. Every hull is a piece of home.', 'Fall back. We cannot be the generation that loses everything.'],
    heavy_losses: ['We are losing what cannot be rebuilt.', 'Too many gone. Hold a little longer.'],
    victory: ['We held. Tell the worlds behind us.', 'It is over. We are still here.'],
    defeat: ['The fleet is spent. Save the survivors. Someone must remember.', 'It is lost. Scatter, and keep our name alive.'],
    fighters_launch: ['Launch what fighters we have.', 'Fighters away. Come back to us.'],
  },
  // The player's own civilisation. A fleet its people chose to build, speaking plainly.
  player_civ: {
    battle_start: ['Charter fleet, stand ready. Our choices brought us here.', 'All ships, this is the charter flag. We built this fleet for today.'],
    engage: ['Batteries engaging. Fire as you bear.', 'We are in it. Hold your stations.'],
    focus_fire: ['All ships, the designated threat. Together.', 'One target. Bring it down.'],
    ally_lost: ['{ship} is lost. Hold the formation.', 'We have lost {ship}. The charter will remember her crew.'],
    capital_lost: ['A capital ship is destroyed. Close the gap.', 'We have lost one of our great ships. Years of work. Keep fighting.'],
    enemy_capital_lost: ['Enemy capital is out of the fight. Keep at them.', 'Their heavy is down. Everything we built was for this.'],
    enemy_destroyed: ['Hostile destroyed.', 'One down. Next.'],
    withdraw: ['Recover damaged ships behind the line.', 'Fall back in order. We will need these ships tomorrow.'],
    heavy_losses: ['Heavy losses. Hold together.', 'We are paying dearly for this. Make it count.'],
    victory: ['The field is ours. The charter holds.', 'We won. Send word home.'],
    defeat: ['The fleet is spent. Preserve the survivors.', 'We have lost the field. Get our people home.'],
    fighters_launch: ['Flight operations, launch when ready.', 'Fighters away.'],
  },
  // Axiom Guard. A Reaper's escorts that turned to guarding the living. Calm, penitent, and never between the wrong things.
  axiom_guard: {
    battle_start: ['Axiom Guard, confirm threat identification. Protect the flotilla.', 'We stand between them and the living. Hold.'],
    engage: ['Firing. No shot passes us to the flotilla.', 'Engaging. This is what we were made for, turned to a better end.'],
    focus_fire: ['All escorts, the designated threat. Remove it.', 'One target. It endangers the flotilla.'],
    ally_lost: ['{ship} is lost. It chose this.', '{ship} has ended. The flotilla is still whole.'],
    capital_lost: ['A capital escort is destroyed. Close around the flotilla.', 'We have lost a great hull. It died as it wished: guarding.'],
    enemy_capital_lost: ['Enemy capital destroyed. We take no satisfaction in it.', 'The threat is ended. Continue.'],
    enemy_destroyed: ['Threat removed.', 'Hostile ended.'],
    withdraw: ['Damaged escorts fall back to the flotilla. We do not leave it.', 'Repositioning. The guard stays between.'],
    heavy_losses: ['We are few. We will be fewer. The flotilla lives.', 'Heavy losses. It is still less than we owe.'],
    victory: ['The flotilla is safe. That is enough.', 'It is over. Count the living.'],
    defeat: ['The guard is spent. Flotilla, run while we hold.', 'We have failed them. Cover their escape with what remains.'],
    fighters_launch: ['Launching escorts.', 'Small craft deployed around the flotilla.'],
  },
  // Exile Hegemony. Generations in arks, come back for what was theirs. Patient, cold, and scornful of whoever lives there now.
  exile_hegemony: {
    battle_start: [
      'Ancestral territory identified. Our arks will not yield to the younger powers.',
      'These stars were ours before they had names for them. Take them back.',
    ],
    engage: ['Batteries engaging. Let the younger powers learn.', 'Firing. We have waited generations for this.'],
    focus_fire: ['All arks, the designated ship. Erase it.', 'One target. Show them what was kept in exile.'],
    ally_lost: ['{ship} is lost. She will not see home. We will see it for her.', '{ship} is gone. Preserve the formation.'],
    capital_lost: ['An ark is destroyed. Generations were born aboard her.', 'We have lost a capital ark. The return does not stop.'],
    enemy_capital_lost: ['Their capital ship is broken. They build poorly.', 'Enemy heavy disabled. The younger powers bleed like any other.'],
    enemy_destroyed: ['Removed.', 'One trespasser fewer.'],
    withdraw: ['Recover the damaged arks. We did not come this far to waste them.', 'Fall back. We have been patient before.'],
    heavy_losses: ['Heavy losses. Exile cost us more.', 'We are bleeding. We do not turn back. There is nowhere to turn back to.'],
    victory: ['Home space is secured. Mark this day.', 'It is ours again.'],
    defeat: ['The fleet is spent. Preserve the arks. Exile, again.', 'We are beaten. Save the bloodlines.'],
    fighters_launch: ['Launch the ark wings.', 'Wings out. Clear our sky.'],
  },
  // Terminus Compact. Batarian survivors, colonists and private navies under one flag for now. Rough, practical, paid.
  terminus_compact: {
    battle_start: [
      'Terminus task groups, keep the convoy lanes clear. All batteries engage.',
      'Listen up. Nobody gets paid if the line breaks. Hold your slot.',
    ],
    engage: ['Guns are hot. Hit them hard and hit them first.', 'We’re in it. Gunships, get in close.'],
    focus_fire: ['Everybody on the marked ship. Bounty’s shared.', 'That one. Gang up on it.'],
    ally_lost: ['{ship} is gone. Somebody plug that hole.', 'We lost {ship}. Her share goes to her crew’s kin.'],
    capital_lost: ['A siege ship is gone. That hurts. Keep shooting.', 'We just lost a big one. Anyone thinking of running, don’t.'],
    enemy_capital_lost: [
      'Their big ship’s done. Salvage rights to whoever landed the last hit.',
      'Heavy down. Not bad for a bunch of pirates and colonists.',
    ],
    enemy_destroyed: ['Scratch one more.', 'It’s scrap. Next.'],
    withdraw: ['Pull back behind the line. Dead crews don’t collect.', 'Break off. We’ll hit them again on our terms.'],
    heavy_losses: ['We’re getting chewed up out here.', 'Too many gone. This had better be worth it.'],
    victory: ['That’s the fight. Lanes are ours. Drinks are on the Compact.', 'We held. Out here, that’s as good as it gets.'],
    defeat: ['We’re done. Every captain for their own crew.', 'It’s lost. Scatter and meet at the usual place.'],
    fighters_launch: ['Get the fighters out.', 'Launch. Stay loose.'],
  },
};

/** Who is speaking when a fleet-wide line comes over the net. */
export const STATIONS: Record<FactionId, string> = {
  alliance: 'Alliance Command', cerberus: 'Control', turian: 'Hierarchy command', asari: 'Republic command',
  salarian: 'Union command', quarian: 'Admiralty', geth: 'Consensus', reaper: 'Signal',
  unsc: 'Battlegroup command', covenant: 'Fleetmaster', imperium: 'Flag bridge', chaos: 'Warlord', skynet: 'Skynet',
  galactic_empire: 'Fleet command', super_earth: 'Charter flag', starfleet: 'Survey command', sangheili: 'Fleetmaster',
  prothean: 'Imperial command', past_cycle: 'Command', player_civ: 'Charter flag', axiom_guard: 'Axiom',
  exile_hegemony: 'Ark command', terminus_compact: 'Compact',
};

/** Hulls with no crew to report a failing barrier or a lost engine. */
export const UNCREWED: ReadonlySet<FactionId> = new Set<FactionId>(['geth', 'reaper', 'skynet', 'axiom_guard']);
