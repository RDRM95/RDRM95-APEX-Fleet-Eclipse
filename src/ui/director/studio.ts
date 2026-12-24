import { ChronicleDirector } from '@/films/direction';
import { FilmTitles } from '@/films/titles';
import { numberOf, type Chapter } from '@/films/chronicle';
import type { BattleEvent } from '@/simulation/types';
import type { CameraMode } from '@/rendering/cameras';
import { filmMode } from '@/rendering/filmCamera';
import { LiveDirector } from '@/director/live';
import type { FilmFrame, FilmPlan } from '@/director/types';
import { FILM_PRESETS } from '@/director/brief';
import { SPEEDS, type BattleController } from '../app';
import { ShuffleDirector } from './shuffle';
import { freshSeed } from '@/core/rng';
import { FilmRecorder } from './recorder';
import { FilmMatte } from './matte';
import { editPlan } from './editor';
import './studio.css';

interface Restore {
  mode: CameraMode; follow?: string; speed: number; bars: boolean; autoGun: boolean;
}

export class DirectorStudio {
  private readonly recorder: FilmRecorder;
  private matte?: FilmMatte;
  private restore?: Restore;
  private draft?: FilmPlan;
  private last?: FilmFrame;
  private dialog?: HTMLDialogElement;
  private history?: LiveDirector | ShuffleDirector | ChronicleDirector;
  private compositing = false;
  private withCanopy = false;
  run?: LiveDirector | ShuffleDirector | ChronicleDirector;
  private titles?:FilmTitles;
  private showTitles=false;
  private returnToFilms?:(run:ChronicleDirector,complete:boolean)=>void;
  private recordingLabel?:string;
  private gradeShots=false;
  get chapter(){return this.run instanceof ChronicleDirector ? this.run.chapter : undefined;}
  playChapter(c:Chapter,record:boolean,titles:boolean,done:(run:ChronicleDirector,complete:boolean)=>void) {
    const b=this.host;
    this.stop(true);
    const restore={mode:b.cameraMode,follow:b.view.followId,speed:b.speedIndex,bars:b.theatre.bars,autoGun:b.autoGunCam};
    b.setTheatre(true);
    this.restore=restore;
    b.autoGunCam=false;
    b.theatre.bars=true;
    this.gradeShots=!b.view.settings.grade||b.view.settings.grade==='clean';
    this.showTitles=titles;
    this.returnToFilms=done;
    this.run=new ChronicleDirector(c,b.sim,!!b.view.settings.reducedFlash||window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    this.update([]);
    if(b.paused)b.togglePause();
    b.theatre.refresh();b.theatre.poke();
    // Wait for the first resolved frame. Shader compilation and scene setup
    // should not become several seconds of black in a recording.
    if(record)this.recordingLabel=numberOf(c.id)+'-'+c.id+'-s'+b.config.seed;
  }
  finishChapter(early=false) {
    const run=this.run;
    if(!(run instanceof ChronicleDirector)||!this.returnToFilms)return false;
    if(!early&&run.elapsed<run.chapter.seconds&&!this.host.sim.finished)return false;
    const done=this.returnToFilms;
    this.returnToFilms=undefined;
    this.recorder.stop();
    done(run,!early);
    return true;
  }
  get shuffling() { return this.run instanceof ShuffleDirector; }
  manualGrade() {
    this.gradeShots=false;
    this.host.view.shotGrade=undefined;
  }

  /** Start directly in the current battle. Reshuffling keeps the same
   * return camera, current playback speed, recording and authored draft. */
  shuffle() {
    const b=this.host;
    if (this.isOpen || b.sim.finished) return;
    if (b.benchmark || b.helm || b.sensors.active) {
      b.app.toast(b.benchmark ? 'Finish the benchmark before directing' :
        b.helm ? 'Release the helm with C to direct this battle' : 'Close the sensor plot with U to direct this battle');
      return;
    }
    const reroll=this.shuffling;
    const avoid=reroll ? this.last?.view : undefined;
    const selected=reroll ? undefined : this.seat;
    if (!reroll) {
      this.stop(true);
      this.restore={mode:b.cameraMode,follow:b.view.followId,speed:b.speedIndex,bars:b.theatre.bars,autoGun:b.autoGunCam};
      b.autoGunCam=false;
      b.setTheatre(true);
      this.gradeShots=!b.view.settings.grade || b.view.settings.grade==='clean';
    }
    const calm=!!b.view.settings.reducedFlash || window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.last=undefined;
    this.run=new ShuffleDirector(freshSeed(),b.sim,calm,selected,avoid);
    this.update([]);
    b.theatre.refresh();
    b.theatre.poke();
    if (!reroll && b.paused) b.togglePause();
  }

  constructor(private readonly host: BattleController, canvas: HTMLCanvasElement) {
    this.recorder=new FilmRecorder(canvas, message=>host.app.toast(message));
  }
  get active() { return !!this.run; }
  get isOpen() { return !!this.dialog; }
  get recording() { return this.recorder.recording; }
  get elapsed() { return this.recorder.elapsed; }
  get supported() { return this.recorder.supported; }
  private get seat() {
    const view=this.host.view;
    return view.selectedIds.size===1 ? [...view.selectedIds][0] : this.restore?.follow ?? view.followId;
  }

  open(preset?: number) {
    const b=this.host;
    if (this.isOpen || b.sim.finished) return;
    if (b.benchmark || b.helm) {
      b.app.toast(b.benchmark ? 'Finish the benchmark before directing' : 'Release the helm with C to direct this battle');
      return;
    }
    if (this.recording) this.recorder.stop();
    const paused=b.paused;
    if (!paused) b.togglePause();
    const ships=b.config.fleets.flatMap(f=>f.ships.map(s=>s.classId));
    const selected=this.seat;
    const pilot=selected ? b.sim.getShip(selected) : undefined;
    const index=preset ?? (pilot?.role==='fighter' && pilot.alive && !pilot.rearming && !pilot.escaped && pilot.faction!=='reaper' ? 0 :
      ships.includes('cerberus_klendagon') && ships.includes('cerberus_carrier') ? 1 :
      ships.includes('normandy_sr2') ? 3 : 2);
    const initial=preset===undefined && this.draft ? this.draft : FILM_PRESETS[index];
    this.dialog=editPlan({
      initial, battle:b, previous:this.run ?? this.history, supported:this.supported, selected,
      exit:(draft, action)=>{
        this.draft=draft;
        this.dialog?.close();
        this.dialog?.remove();
        this.dialog=undefined;
        if (!action) {
          if (!paused && b.paused) b.togglePause();
          b.theatre.poke();
          return;
        }
        if (action.shuffle) {
          this.shuffle();
          if (b.paused && (!paused || this.shuffling)) b.togglePause();
          return;
        }
        if (action.restart) {
          const seat=this.seat;
          b.app.startBattle(structuredClone(b.config),{replay:true});
          b.app.battle?.studio.play(draft,action.record,seat);
        } else this.play(draft,action.record);
      },
    });
    b.app.ui.append(this.dialog);
    this.dialog.showModal();
  }

  play(plan:FilmPlan, record=false, selected=this.seat) {
    const b=this.host;
    this.stop(true);
    this.draft=plan;
    this.restore={mode:b.cameraMode,follow:b.view.followId,speed:b.speedIndex,bars:b.theatre.bars,autoGun:b.autoGunCam};
    b.autoGunCam=false;
    b.setTheatre(true);
    b.theatre.bars=plan.bars;
    this.run=new LiveDirector(plan,b.sim,selected);
    this.update([]);
    b.theatre.refresh();
    b.theatre.poke();
    if (b.paused) b.togglePause();
    if (record) this.recorder.start();
  }
  toggleRecording() {
    if (this.recording) this.recorder.stop();
    else if (!this.host.benchmark && !this.isOpen) this.recorder.start();
    this.host.theatre.refresh();
    this.host.theatre.poke();
  }
  /** One update per presented frame. A new cue can reuse a pilot's exact
   * head pose and camera while changing the time scale. */
  update(events:readonly BattleEvent[]) {
    if (!this.run || this.isOpen) return;
    const b=this.host;
    const random=this.run instanceof ShuffleDirector ? this.run : undefined;
    const frame=random ? random.update(b.sim,events,b.speed) : this.run.update(b.sim,events);
    if (!frame || this.last===frame) return;
    b.view.filmFrame=frame.view==='auto' ? undefined : frame;
    if (frame.serial!==this.last?.serial) {
      b.view.followId=frame.subjectId || undefined;
      b.setCamera(filmMode(frame.view),true);
    }
    if (this.run instanceof ShuffleDirector || this.run instanceof ChronicleDirector) {
      b.view.shotGrade=this.gradeShots ? this.run.frame?.grade : undefined;
    } else {
      const speed=SPEEDS.indexOf(this.run.rate);
      if (speed>=0 && speed!==b.speedIndex) b.setSpeed(speed);
    }
    this.last=frame;
    b.theatre.refresh();
  }

  composite() {
    if (!this.active && !this.recording) {
      if (this.compositing) this.clearMatte();
      return;
    }
    const {view,sim,theatre}=this.host;
    if (!this.compositing) {
      this.compositing=true;
      document.body.classList.add('film-composite');
    }
    const ship=view.rig.mode==='cockpit' && view.followId ? sim.getShip(view.followId) : undefined;
    const fighter=ship?.role==='fighter' ? ship : undefined;
    if (this.withCanopy!==!!fighter) {
      this.withCanopy=!!fighter;
      document.body.classList.toggle('film-canopy',this.withCanopy);
    }
    const bars=theatre.active && theatre.bars;
    if (bars || fighter) (this.matte??=new FilmMatte()).draw(view.renderer,bars,fighter);
    if (this.showTitles && this.run instanceof ChronicleDirector)
      (this.titles??=new FilmTitles()).draw(view.renderer,this.run,bars);
    if(this.recordingLabel) {
      this.recorder.start(this.recordingLabel,this.chapter?.seconds);
      this.recordingLabel=undefined;
    }
    if (this.recorder.recording) this.recorder.present();
  }
  private clearMatte() {
    document.body.classList.remove('film-composite','film-canopy');
    this.compositing=this.withCanopy=false;
  }
  stop(restoreCamera:boolean) {
    if (!this.run || !this.restore) return;
    const b=this.host, old=this.restore;
    const autoRate=!this.shuffling;
    this.returnToFilms=undefined; this.recordingLabel=undefined;
    this.manualGrade();
    this.history=this.run;
    this.run=this.restore=this.last=b.view.filmFrame=undefined;
    if (!this.recording) this.clearMatte();
    b.theatre.bars=old.bars;
    if (autoRate && old.speed!==b.speedIndex) b.setSpeed(old.speed);
    if (restoreCamera) {
      b.view.followId=old.follow;
      b.setCamera(old.mode,true);
    }
    b.autoGunCam=old.autoGun;
    b.theatre.refresh();
  }
  leave() {
    if(this.recording) this.recorder.stop();
    this.stop(true);
    this.clearMatte();
  }
  dispose() {
    this.dialog?.close();
    this.dialog?.remove();
    this.manualGrade();
    this.recorder.dispose();
    this.clearMatte();
    this.matte?.dispose();
    this.titles?.dispose();
  }
}
