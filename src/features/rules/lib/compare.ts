import type { BranchGate, Point, Reason, RulesComparison, SegmentChange, SegmentDiff, SegmentState, Surface, TrackRules } from '../../../shared/race';
import { frame } from '../../track/lib/geometry';

const EPS=1e-6;
const samePoint=(a:Point,b:Point)=>Math.abs(a.x-b.x)<EPS&&Math.abs(a.y-b.y)<EPS;
const pointText=(p:Point)=>`(${Math.round(p.x*10)/10}, ${Math.round(p.y*10)/10})`;
const surfaceName=(surface:Surface)=>surface==='gravel'?'碎石':'柏油';

const surfaceOf=(rules:TrackRules,index:number):Surface|null=>
 index<rules.marks.length?(rules.gravel.includes(index)?'gravel':'tarmac'):null;

/** Same timing and route conditions; revision labels alone do not matter. */
export const sameRules=(a:TrackRules,b:TrackRules)=>{
 const content=(rules:TrackRules)=>JSON.stringify({
  marks:rules.marks,width:rules.width,gravel:rules.gravel,
  branchGates:rules.branchGates,retained:rules.retained,
 });
 return content(a)===content(b);
};

/** Retained means the new rules say this interval may still be compared. */
const retainedBy=(rules:TrackRules,index:number)=>
 index<rules.marks.length&&(rules.retained===null||rules.retained.includes(index));

const describeGate=(gate:BranchGate)=>
 `${gate.label}（第 ${(gate.along*100).toFixed(0)}% 处，${gate.offset>=0?'左':'右'}偏 ${Math.abs(gate.offset)}，容差 ±${gate.span}）`;

const gateFingerprint=(gate:BranchGate)=>
 `${gate.along.toFixed(4)},${gate.offset.toFixed(3)},${gate.span.toFixed(3)}`;

function compareGates(previous:BranchGate[],current:BranchGate[],index:number,reasons:Reason[],changes:SegmentChange[]):boolean {
 if(!previous.length&&!current.length)return false;
 const before=previous.map(gateFingerprint).sort().join('|');
 const after=current.map(gateFingerprint).sort().join('|');
 if(before===after) {
  const namesBefore=previous.map(gate=>gate.label).sort().join('、');
  const namesAfter=current.map(gate=>gate.label).sort().join('、');
  if(namesBefore!==namesAfter)
   changes.push({kind:'gate',detail:`第 ${index+1} 段分支门仅改名称：${namesBefore||'无'} → ${namesAfter||'无'}`});
  return false;
 }
 const describe=(gates:BranchGate[])=>gates.length?gates.map(describeGate).join('；'):'无';
 changes.push({kind:'gate',detail:`第 ${index+1} 段分支门改变：${describe(previous)} → ${describe(current)}`});
 reasons.push({code:'branch-gate-changed',segment:index,severity:'block',
  text:`第 ${index+1} 段分支门改变；过去同姿态的轨迹可能已经走了另一条路线，旧成绩不能直接沿用`});
 return true;
}

/**
 * Compare the conditions an older result was recorded under with the current
 * rules. Only route, surface and timing conditions matter: a repaint is
 * reported but never blocks comparability. `retained` limits which intervals
 * may be compared directly at all.
 */
export function compareRules(previous:TrackRules,current:TrackRules):RulesComparison {
 const count=Math.max(previous.marks.length,current.marks.length);
 const segments:SegmentDiff[]=[];
 const reasons:Reason[]=[];
 const changed:number[]=[];
 const requalified:number[]=[];
 const comparable:number[]=[];
 const blocked:number[]=[];
 for(let index=0;index<count;index++) {
  const hasBefore=index<previous.marks.length;
  const hasAfter=index<current.marks.length;
  const retained=retainedBy(current,index);
  const changes:SegmentChange[]=[];
  const local:Reason[]=[];
  let routeChanged=false;
  let gateChanged=false;
  if(!hasBefore||!hasAfter) {
   changes.push({kind:'missing',detail:hasBefore?`新规则移除第 ${index+1} 段`:`新规则新增第 ${index+1} 段`});
   local.push({code:hasBefore?'segment-removed':'segment-new',segment:index,severity:'block',
    text:hasBefore?`第 ${index+1} 段在新规则中已不存在`:`第 ${index+1} 段是新规则新增区间，旧成绩没有对应路段`});
   routeChanged=true;
  } else {
   const before=frame(previous,index), after=frame(current,index);
   if(!samePoint(before.a,after.a)) {
    changes.push({kind:'entry',detail:`第 ${index+1} 段入口 ${pointText(before.a)} → ${pointText(after.a)}`});
    local.push({code:'entry-changed',segment:index,severity:'block',
     text:`第 ${index+1} 段入口改变（${pointText(before.a)} → ${pointText(after.a)}），不是同一入口`});
    routeChanged=true;
   }
   if(!samePoint(before.b,after.b)) {
    changes.push({kind:'exit',detail:`第 ${index+1} 段出口 ${pointText(before.b)} → ${pointText(after.b)}`});
    local.push({code:'exit-changed',segment:index,severity:'block',
     text:`第 ${index+1} 段出口改变（${pointText(before.b)} → ${pointText(after.b)}），线形不再一致`});
    routeChanged=true;
   }
   const dot=before.direction.x*after.direction.x+before.direction.y*after.direction.y;
   if(dot<0.9998) {
    const angle=Math.acos(Math.max(-1,Math.min(1,dot)))*180/Math.PI;
    changes.push({kind:'direction',detail:`第 ${index+1} 段行进方向偏转 ${angle.toFixed(1)}°`});
    local.push({code:'direction-changed',segment:index,severity:'block',
     text:`第 ${index+1} 段实际行进方向改变（偏转 ${angle.toFixed(1)}°），不能直接比较`});
    routeChanged=true;
   }
   const beforeSurface=surfaceOf(previous,index), afterSurface=surfaceOf(current,index);
   if(beforeSurface!==afterSurface) {
    changes.push({kind:'surface',detail:`第 ${index+1} 段路面 ${surfaceName(beforeSurface!)} → ${surfaceName(afterSurface!)}`});
    local.push({code:'surface-changed',segment:index,severity:'block',
     text:`第 ${index+1} 段路面由 ${surfaceName(beforeSurface!)} 改为 ${surfaceName(afterSurface!)}；旧成绩用的是当时路面`});
    routeChanged=true;
   }
   if(previous.width!==current.width) {
    changes.push({kind:'width',detail:`赛道宽度 ${previous.width} → ${current.width}`});
    local.push({code:'width-changed',segment:index,severity:'block',
     text:`赛道宽度由 ${previous.width} 改为 ${current.width}，第 ${index+1} 段可用线位不同`});
    routeChanged=true;
   }
   if((previous.paint[index]??null)!==(current.paint[index]??null)&&beforeSurface===afterSurface)
    local.push({code:'paint-only',segment:index,severity:'note',
     text:`第 ${index+1} 段只改涂装，不影响可比性`});
   gateChanged=compareGates(previous.branchGates.filter(gate=>gate.segment===index),
    current.branchGates.filter(gate=>gate.segment===index),index,local,changes);
  }
  if(!retained&&hasAfter) local.push({code:'not-retained',segment:index,severity:'warn',
   text:`新规则未将第 ${index+1} 段列为可直接比较区间，旧成绩在该段不作对照`});
  // A hard block means the interval is no longer the same interval: different
  // entry, exit, line, surface or width. A gate change is conditional instead:
  // the interval is still the same, but only a replay can say which branch the
  // old trace actually took.
  const hardBlock=local.some(reason=>reason.severity==='block'&&reason.code!=='branch-gate-changed');
  const state:SegmentState=!hasAfter?'removed':!hasBefore?'new':hardBlock?'changed':
   !retained?'unretained':gateChanged?'gate':local.some(reason=>reason.code==='paint-only')?'paint':'same';
  if(retained&&!hardBlock&&!gateChanged) comparable.push(index);
  if(!retained||hardBlock) blocked.push(index);
  if(routeChanged) changed.push(index);
  if(gateChanged) requalified.push(index);
  segments.push({index,state,fromSurface:surfaceOf(previous,index),toSurface:surfaceOf(current,index),
   retained,comparable:retained&&!hardBlock&&!gateChanged,conditional:gateChanged&&!hardBlock,
   blocked:!retained||hardBlock,changes,reasons:local});
  reasons.push(...local);
 }
 return {previous,current,segments,reasons,changed,requalified,comparable,blocked};
}
