export interface Point { x:number; y:number }
export type Surface = 'tarmac'|'gravel'|'grass';
export interface Controls { throttle:boolean; brake:boolean; left:boolean; right:boolean }
export interface Car extends Point { angle:number; speed:number }
export interface Sample extends Car { time:number }

/**
 * A gate that splits a road segment into two routes. The gate plane is
 * perpendicular to the segment, `along` of the way from its start (0–1).
 * A run passes the gate when it crosses that plane with a lateral offset from
 * the centreline inside `offset ± span`; anywhere else on the road is the
 * other side of the fork. Positive offsets are to the left of travel.
 */
export interface BranchGate {
 segment:number;
 along:number;
 offset:number;
 span:number;
 label:string;
}

/** Everything that decides how a lap is timed and whether it can be compared. */
export interface TrackRules {
 revision:string;
 label:string;
 marks:Point[];
 width:number;
 gravel:number[];
 /** Cosmetic accent per segment. Never affects physics or comparability. */
 paint:string[];
 branchGates:BranchGate[];
 /** Segments of this revision still accepted for direct comparison. `null` means all. */
 retained:number[]|null;
}

export interface Track extends TrackRules {
 id:string;
 name:string;
 /** The exact conditions older results were recorded under. */
 legacy:TrackRules;
}

export type Board = 'legacy'|'new';

export interface Run {
 time:number;
 samples:Sample[];
 /** Snapshot of the conditions actually in force when the run was recorded. */
 rules?:TrackRules;
 board?:Board;
 /** An older result carried over to the new board after replay validation. */
 converted?:boolean;
}

export type Severity = 'block'|'warn'|'note';

export interface Reason {
 code:string;
 segment:number|null;
 severity:Severity;
 text:string;
}

/**
 * How one interval differs between the old and the new rules:
 * - `same`       no change at all
 * - `paint`      repainted only; still directly comparable
 * - `gate`       branch gate moved; route qualification must be replayed
 * - `changed`    surface, width, entry, exit or line changed
 * - `removed`    interval no longer exists
 * - `new`        interval added by the new rules
 * - `unretained` new rules do not accept this interval for direct comparison
 */
export type SegmentState='same'|'paint'|'gate'|'changed'|'removed'|'new'|'unretained';

export interface SegmentChange {
 kind:'missing'|'entry'|'exit'|'direction'|'surface'|'paint'|'gate'|'width';
 detail:string;
}

export interface SegmentDiff {
 /** Zero-based road segment, between mark `index` and `index + 1`. */
 index:number;
 state:SegmentState;
 fromSurface:Surface|null;
 toSurface:Surface|null;
 /** The new rules still list this segment as carried over. */
 retained:boolean;
 /** An old time on this interval may be compared directly, without a replay. */
 comparable:boolean;
 /** Route qualification changed (branch gate), so only a replay can decide. */
 conditional:boolean;
 /** The segment cannot be accepted as the same interval at all. */
 blocked:boolean;
 changes:SegmentChange[];
 reasons:Reason[];
}

export interface RulesComparison {
 previous:TrackRules;
 current:TrackRules;
 segments:SegmentDiff[];
 /** Blocking and warning reasons per interval, ready to display. */
 reasons:Reason[];
 /** Segments whose physics or line changed, paint and gates excluded. */
 changed:number[];
 /** Segments whose route qualification changed, i.e. branch gates. */
 requalified:number[];
 /** Segments directly comparable without replay. */
 comparable:number[];
 /** Intervals the new rules do not accept as directly comparable. */
 blocked:number[];
}

export interface Checkpoint {
 target:number;
 time:number;
 /** Index of the sample pair that crossed the gate. */
 pair:number;
 /** Interpolation factor inside that pair. */
 t:number;
 lateral:number;
}

export interface GateVisit {
 gate:string;
 segment:number;
 ok:boolean;
 /** Signed offset of the forward crossing from the segment centreline. */
 lateral:number|null;
 time:number|null;
 reason:Reason|null;
}

export interface Validation {
 rules:TrackRules;
 /** Every checkpoint was crossed in race order. */
 complete:boolean;
 /** Complete and every branch gate passed on its required side. */
 ok:boolean;
 checkpoints:Checkpoint[];
 gates:GateVisit[];
 reasons:Reason[];
}

export interface SegmentCheck {
 index:number;
 observed:boolean;
 /** The run entered where the new rules put this segment's start. */
 entry:boolean;
 /** The run actually travelled the segment in its race direction. */
 direction:boolean;
 reasons:Reason[];
}

export interface Admission {
 run:Run;
 recorded:TrackRules;
 comparison:RulesComparison;
 /** Replay under the conditions actually in force when the run was set. */
 actual:Validation;
 /** Replay under the current new rules. */
 current:Validation;
 /** Entry and actual direction on every segment the new rules carry over. */
 segments:SegmentCheck[];
 /** The run fully executed the new rules and may enter the new board. */
 eligible:boolean;
 /** The run was recorded under the current revision. */
 fresh:boolean;
 reasons:Reason[];
}
