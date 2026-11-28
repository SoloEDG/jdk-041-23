import { computed,onMounted,onUnmounted,ref,shallowRef } from 'vue';
import type { Admission, Board, Run, Sample, TrackRules } from '../shared/race';
import { tracks,spawn } from '../features/track';
import { drive,useControls } from '../features/drive';
import { surfaceAt } from '../features/surface';
import { gateCrossing,hitGate,maxDuration,sampleInterval } from '../features/timing';
import { ghostAt,readBoard,readLegacy,storeBoard,tidyRun,tryPromote } from '../features/ghost';
import { compareRules,admitRun,sameRules } from '../features/rules';

export function useRace() {
 const index=ref(0),track=computed(()=>tracks[index.value]),controls=useControls();
 const car=shallowRef(spawn(track.value)),next=ref(1),elapsed=ref(0),racing=ref(false),status=ref('');
 const board=ref<Board>('new'),shown=ref(true);
 const legacyRun=shallowRef<Run|null>(null),newRun=shallowRef<Run|null>(null);
 /** The conditions the race in progress was actually started under. */
 const raceRules=shallowRef<TrackRules>(track.value);
 const comparison=computed(()=>compareRules(legacyRun.value?.rules??track.value.legacy,track.value));
 const reference=computed(()=>board.value==='new'?newRun.value:legacyRun.value);
 const admission=shallowRef<Admission|null>(null);
 const surface=computed(()=>surfaceAt(raceRules.value,car.value));
 const ghost=computed(()=>shown.value&&elapsed.value>0?ghostAt(reference.value,elapsed.value):null);
 let samples:Sample[]=[], request=0, last=0;

 function refresh() {
  legacyRun.value=readLegacy(track.value.id);
  newRun.value=readBoard(track.value.id,'new');
  const old=legacyRun.value;
  admission.value=old?admitRun({...old,rules:old.rules??track.value.legacy},track.value):null;
 }

 function reset(i=index.value) {
  index.value=i;car.value=spawn(track.value);next.value=1;elapsed.value=0;racing.value=false;
  status.value='';samples=[];controls.reset();raceRules.value=track.value;last=0;refresh();
 }

 /**
  * Start a race. `mode` picks the conditions:
  * - `new`    run under today's rules and compete for the new board;
  * - `legacy` replay the old race under the old conditions to verify it.
  */
 function start(mode:Board='new') {
  reset();
  board.value=mode;
  raceRules.value=mode==='legacy'?track.value.legacy:track.value;
  // Spawn from the conditions actually in force: a replay must start where the
  // old race started, not where today's track starts.
  car.value=spawn(raceRules.value);
  next.value=1;
  racing.value=true;
  samples=[{...car.value,time:0}];
 }

 function finish() {
  const run=tidyRun({time:elapsed.value,samples:[...samples,{...car.value,time:elapsed.value}],rules:raceRules.value});
  const verdict=admitRun(run,track.value);
  const replayed=!sameRules(raceRules.value,track.value);
  if(replayed) {
   // A replay under the old conditions never sets a new-board time directly;
   // it only reports whether it would qualify.
   admission.value=verdict;
   status.value=verdict.eligible?'旧条件回放：完整符合新规则，可转入新榜':'旧条件回放：不符合新规则';
   return;
  }
  if(!verdict.eligible) {
   status.value='完赛但未通过新规则校验：'+(verdict.reasons.find(reason=>reason.severity==='block')?.text??'');
   return;
  }
  const boardRun={...run,board:'new' as const};
  const stored=storeBoard(track.value.id,'new',boardRun,{eligible:true});
  const best=!newRun.value||run.time<newRun.value.time;
  if(best)newRun.value=boardRun;
  status.value=stored==='failed'?'新榜未能保存':stored==='kept'?'完赛，慢于现有最佳，未改动新榜':'新的个人最佳';
 }

 function promote() {
  const old=legacyRun.value;
  if(!old)return;
  const outcome=tryPromote(track.value,old);
  admission.value=outcome.admission;
  if(outcome.result==='stored')refresh();
  status.value=outcome.result==='failed'?'旧成绩未通过回放，不能转入新榜'
   :outcome.result==='kept'?'旧成绩通过回放，但慢于新榜现有最佳':'旧成绩已通过回放并转入新榜';
 }

 function tick(now:number) {
  const delta=last?Math.min(40,now-last):0;last=now;
  if(racing.value&&delta) {
   const before=car.value;
   car.value=drive(before,controls.state,surface.value,delta/16.667);
   elapsed.value+=delta;
   if(elapsed.value-samples.at(-1)!.time>=sampleInterval)samples.push({...car.value,time:elapsed.value});
   if(hitGate(before,car.value,raceRules.value,next.value)) {
    // Record the exact pose at which the gate was crossed, so replaying the
    // stored samples reproduces the same gate hit a frame-for-frame race saw.
    const cross=gateCrossing(before,car.value,raceRules.value,next.value);
    if(cross) {
     const time=elapsed.value-delta+delta*cross.t;
     samples.push({...car.value,x:cross.x,y:cross.y,time});
    }
    if(next.value===0) {
     racing.value=false;
     finish();
    } else {
     // Drop zero-length duplicates so the stored samples stay strictly in order.
     next.value=(next.value+1)%raceRules.value.marks.length;
    }
   }
   if(elapsed.value>maxDuration&&racing.value){racing.value=false;status.value='计时结束';}
  }
  request=requestAnimationFrame(tick);
 }
 onMounted(()=>{refresh();request=requestAnimationFrame(tick);});
 onUnmounted(()=>cancelAnimationFrame(request));
 const best=computed(()=>board.value==='new'?newRun.value?.time??null:legacyRun.value?.time??null);
 return {index,track,controls,car,next,elapsed,racing,status,best,shown,surface,ghost,
  board,legacyRun,newRun,comparison,admission,start,reset,promote};
}
