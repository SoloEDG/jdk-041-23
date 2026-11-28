import type { Board, Run, Track } from '../../../shared/race';
import { admitRun } from '../../rules/model/admission';

const legacyKey=(id:string)=>'gravel-clock:best:1:'+id;
const boardKey=(id:string,board:Board)=>`gravel-clock:best:2:${board}:${id}`;

const isSample=(value:unknown):value is Run['samples'][number]=>{
 if(!value||typeof value!=='object')return false;
 const sample=value as Record<string,unknown>;
 return [sample.x,sample.y,sample.angle,sample.speed,sample.time].every(v=>Number.isFinite(v));
};

/** Validate the shape of a stored run before trusting it. */
export function parseRun(raw:string|null):Run|null {
 try {
  const run:Run=JSON.parse(raw??'null');
  if(!run||!Number.isFinite(run.time)||run.time<=0)return null;
  if(!Array.isArray(run.samples)||run.samples.length<2||run.samples.length>5000)return null;
  let previous=-1;
  for(const sample of run.samples) {
   if(!isSample(sample))return null;
   if(sample.time<previous||sample.time>run.time||sample.speed<0)return null;
   previous=sample.time;
  }
  if(run.samples[0].time!==0||previous!==run.time)return null;
  return run;
 } catch {return null;}
}

/** Normalise a freshly recorded run so it can be stored and replayed. */
export function tidyRun(run:Run):Run {
 const time=run.time;
 const samples=run.samples
  .filter(sample=>isSample(sample)&&sample.time<=time)
  .sort((a,b)=>a.time-b.time)
  .filter((sample,index,list)=>index===0||sample.time>list[index-1].time);
 if(samples.length<2)return {...run,samples};
 samples[0]={...samples[0],time:0};
 samples[samples.length-1]={...samples[samples.length-1],time};
 return {...run,samples};
}

/**
 * Read the old personal best. Runs in the old slot predate rule revisions, so
 * they carry no rules snapshot and belong to the legacy board.
 */
export function readLegacy(id:string):Run|null {
 const run=parseRun(localStorage.getItem(legacyKey(id)));
 return run?{...run,board:'legacy'}:null;
}

export function readBoard(id:string,board:Board):Run|null {
 const run=parseRun(localStorage.getItem(boardKey(id,board)));
 return run?{...run,board}:null;
}

export type StoreResult='stored'|'kept'|'failed';

export function storeBoard(id:string,board:Board,run:Run,admission:{eligible:boolean}):StoreResult {
 if(!admission.eligible)return 'failed';
 const previous=readBoard(id,board);
 // A slower run must never replace a faster personal best, and a slower old
 // result must not overwrite a better new-board time when it is promoted.
 if(previous&&previous.time<=run.time)return 'kept';
 try {localStorage.setItem(boardKey(id,board),JSON.stringify(tidyRun({...run,board})));return 'stored';}
 catch {return 'failed';}
}

/**
 * Promote an old result to the new board only when the replay says it fully
 * executed the new rules. Returns the validated admission so the caller can
 * show exactly why it was or was not accepted.
 */
export function tryPromote(track:Track,run:Run) {
 const admission=admitRun({...run,rules:run.rules??track.legacy},track);
 if(!admission.eligible)return {result:'failed' as const,admission};
 const result=storeBoard(track.id,'new',{...run,board:'new',converted:true},{eligible:true});
 return {result,admission};
}

export const storageKeys={legacy:legacyKey,board:boardKey};
