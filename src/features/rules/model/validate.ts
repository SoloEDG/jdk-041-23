import type { Point, Reason, Run, SegmentCheck, SegmentDiff, Track, TrackRules, Validation } from '../../../shared/race';
import { closestOnSegment, frame } from '../../track/lib/geometry';

const EPS=1e-6;

const dot=(a:Point,b:Point)=>a.x*b.x+a.y*b.y;
const sub=(a:Point,b:Point)=>({x:a.x-b.x,y:a.y-b.y});

const timeAt=(run:Run,pair:number,t:number)=>{
 const a=run.samples[pair], b=run.samples[pair+1];
 return a.time+(b.time-a.time)*t;
};

/** Marks a lap must cross after the spawn, in race order; index 0 is the finish. */
const checkpointSequence=(rules:TrackRules)=>{
 const count=rules.marks.length;
 return [...Array.from({length:count-1},(_,i)=>i+1),0];
};

/** The gate plane faces the way the run arrives: along the previous segment. */
const gateAxis=(rules:TrackRules,target:number)=>{
 const count=rules.marks.length;
 return frame(rules,(target-1+count)%count).direction;
};

interface Crossing {
 pair:number;
 t:number;
 lateral:number;
 time:number;
}

/**
 * First forward crossing of the plane through `pole` perpendicular to `axis`.
 *
 * A run only crosses after it has been behind the plane: starting on the plane
 * (the spawn sits on the start gate) is not a crossing. A sample landing
 * exactly on the plane still counts, at t = 1.
 */
function firstCross(run:Run,pole:Point,axis:Point,width=Infinity):Crossing|null {
 let behind=false;
 for(let pair=0;pair<run.samples.length-1;pair++) {
  const a=run.samples[pair], b=run.samples[pair+1];
  const da=dot(sub(a,pole),axis), db=dot(sub(b,pole),axis);
  if(da<-EPS)behind=true;
  if(!behind||db<-EPS)continue;
  const t=da<-EPS?-da/(db-da):1;
  const point={x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t};
  const lateral=dot(sub(point,pole),{x:-axis.y,y:axis.x});
  if(Math.abs(lateral)>width)continue;
  return {pair,t,lateral,time:timeAt(run,pair,t)};
 }
 return null;
}

/**
 * Replay a recorded run under one set of rules.
 *
 * A lap counts only when it crosses every checkpoint, in race order, within the
 * road half-width of its mark. Every branch gate must also be passed on the
 * side it requires. A run that is not a complete lap did not finish under
 * those conditions; it is not merely "a little off".
 */
export function validateRun(run:Run,rules:TrackRules):Validation {
 const checkpoints:Validation['checkpoints']=[];
 const reasons:Reason[]=[];
 const sequence=checkpointSequence(rules);
 let missing:number|null=null;
 for(const target of sequence) {
  const gate=rules.marks[target];
  const hit=firstCross(run,gate,gateAxis(rules,target),rules.width);
  if(!hit){missing=target;break;}
  checkpoints.push({target,time:hit.time,pair:hit.pair,t:hit.t,lateral:hit.lateral});
 }
 const complete=missing===null;
 if(missing!==null) {
  const count=rules.marks.length;
  const mark=rules.marks[missing];
  reasons.push({code:'lap-incomplete',segment:(missing+count-1)%count,severity:'block',
   text:`未按规则顺序走完全部检查点：已过 ${checkpoints.length} / ${sequence.length}，缺 ${missing} 号门，轨迹停在 ${Math.round(mark.x)}, ${Math.round(mark.y)} 附近`});
 }
 const gates:Validation['gates']=rules.branchGates.map(gate=>visitGate(run,rules,gate));
 for(const visit of gates)if(visit.reason)reasons.push(visit.reason);
 return {rules,complete,ok:complete&&gates.every(gate=>gate.ok),checkpoints,gates,reasons};
}

function visitGate(run:Run,rules:TrackRules,gate:TrackRules['branchGates'][number]):Validation['gates'][number] {
 const f=frame(rules,gate.segment);
 const pole={x:f.a.x+f.direction.x*f.length*gate.along,y:f.a.y+f.direction.y*f.length*gate.along};
 const hit=firstCross(run,pole,f.direction);
 if(!hit)return {gate:gate.label,segment:gate.segment,ok:false,lateral:null,time:null,
  reason:{code:'branch-gate-skipped',segment:gate.segment,severity:'block',
   text:`第 ${gate.segment+1} 段的 ${gate.label} 未被穿过：轨迹没有经过该门所在的横断面`}};
 const ok=Math.abs(hit.lateral-gate.offset)<=gate.span;
 return {gate:gate.label,segment:gate.segment,ok,lateral:hit.lateral,time:hit.time,
  reason:ok?null:{code:'branch-gate-missed',segment:gate.segment,severity:'block',
   text:`第 ${gate.segment+1} 段未按要求通过 ${gate.label}：实际横向 ${Math.round(hit.lateral)}，要求 ${gate.offset>=0?'左':'右'}偏 ${Math.abs(gate.offset)}±${gate.span}，这一圈走了另一条分支`}};
}

const closestSegment=(sample:Point,rules:TrackRules)=>{
 let best:{index:number;distance:number}|null=null;
 for(let index=0;index<rules.marks.length;index++) {
  const p=closestOnSegment(sample,rules,index);
  if(!best||p.distance<best.distance)best={index,distance:p.distance};
 }
 return best;
};

/**
 * Verify that the run really used each interval the new rules carry over.
 *
 * Cutting a corner is normal race craft, so "coverage" is the wrong test: a
 * car may clip the inside of a bend and still have driven the interval in the
 * race direction. What matters is the *same interval, same way round*:
 * - entry: the run crosses the entry plane in the race direction, from the
 *   approach side, before it crosses the exit plane;
 * - exit: the run does reach and cross the exit plane;
 * - direction: the samples inside the interval advance along the race
 *   direction, with no backwards stretch.
 * A run that enters from the far end, or reverses through the interval, is not
 * the same interval even if it traces the same painted line.
 */
export function checkSegments(run:Run,rules:TrackRules,diffs:SegmentDiff[]):SegmentCheck[] {
 const count=rules.marks.length;
 const samples=run.samples;
 const checks:SegmentCheck[]=[];
 for(const diff of diffs) {
  if(!diff.retained)continue;
  const index=diff.index;
  const f=frame(rules,index);
  const incoming=frame(rules,(index-1+count)%count).direction;
  const width=rules.width;
  const entryHit=firstCross(run,f.a,incoming,width);
  const exitHit=firstCross(run,f.b,f.direction,width);
  const first=samples[0];
  const startsOnEntry=Math.abs(first.x-f.a.x)<=width&&Math.abs(first.y-f.a.y)<=width;
  const entryTime=startsOnEntry?0:entryHit?.time??null;
  // firstCross only reports a crossing after the run has been behind the plane,
  // so a hit already means "entered from the approach side".
  const entry=entryTime!==null;
  const exitAfterEntry=!!exitHit&&entryTime!==null&&exitHit.time>=entryTime;
  // Interior samples for this segment, nearest-segment owned so a corner is not
  // read as travel along a neighbour.
  let observed=false, lost=0;
  let previous:number|null=null;
  for(const sample of samples) {
   const best=closestSegment(sample,rules);
   if(!best||best.index!==index||best.distance>width)continue;
   const along=dot(sub(sample,f.a),f.direction);
   const param=along/f.length;
   if(param>0.05&&param<0.95)observed=true;
   if(previous!==null) {
    const step=along-previous;
    if(step<0&&param>0.05&&param<0.95)lost-=step;
   }
   previous=along;
  }
  const backward=lost>Math.max(4,Math.abs(f.length)*0.1);
  const direction=entry&&exitAfterEntry&&observed&&!backward;
  const reasons:Reason[]=[];
  if(!observed&&!entry) reasons.push({code:'segment-not-visited',segment:index,severity:'block',
   text:`沿用区间第 ${index+1} 段未被经过，无法核验同一入口与方向`});
  else if(!entry) reasons.push({code:'missing-entry',segment:index,severity:'block',
   text:`沿用区间第 ${index+1} 段没有从入口方向进入，无法确认是同一入口`});
  else if(!exitHit) reasons.push({code:'missing-exit',segment:index,severity:'block',
   text:`沿用区间第 ${index+1} 段没有到达出口，实际方向或路线不符`});
  else if(!exitAfterEntry) reasons.push({code:'wrong-direction',segment:index,severity:'block',
   text:`沿用区间第 ${index+1} 段先过出口再过入口，实际方向与新规则相反`});
  if(entry&&exitAfterEntry&&backward) reasons.push({code:'wrong-direction',segment:index,severity:'block',
   text:`沿用区间第 ${index+1} 段实际有逆行，方向与新规则赛道方向相反`});
  if(!observed&&entry&&exitAfterEntry) reasons.push({code:'segment-clipped',segment:index,severity:'block',
   text:`沿用区间第 ${index+1} 段只在门口擦过，没有真正经过，无法核验方向`});
  checks.push({index,observed,entry,direction,reasons});
 }
 return checks;
}
