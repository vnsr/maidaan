import { pick, surname } from '../core/util.js';

const T = {
  six: [
    'Picked up and dispatched! {b} clears {r} with plenty to spare.', 'That is a monster from {b}. Somebody in the crowd has a souvenir.', 'Off the middle and gone. {b} makes it look effortless.', 'Straight into the second tier! {b} has teed off.',
    '{b} launches it over {r} — that is HUGE!', 'SIX! {b} clears the rope with ease.', 'Into the stands! {b} has middled that one.',
    'Massive hit from {b}, that sailed over {r}.', 'Gone, all the way! {b} sends it into orbit.', 'Clean strike, maximum! {b} picks the length early.',
  ],
  four: [
    'Pierced the field! {b} finds {r} and it hits the rope.', 'Short and punished. {b} rifles it away for four.', 'Pure timing from {b}, the fielder at {r} barely moved.', 'Width offered, width taken. Four to {b}.',
    'FOUR! {b} threads it through {r}.', 'Glorious {s} from {b} — races away for four.', 'Beautifully timed by {b}, no stopping that.',
    "Four more! {b} finds the gap at {r}.", 'Crunched! {b} sends it skidding to the rope.', 'Elegant {s}, {b} just leans into it. Four.',
  ],
  edgeFour: ['Thick edge and it runs away to third man. Four, not entirely convincing.', 'Edged... and it flies past the slips for four!'],
  bowled: [
    'Missed it and the off stump is cartwheeling! {w} strikes.', 'Plays all around it. {b} is bowled.','BOWLED HIM! {w} rattles the stumps.', 'Timber! {b} is cleaned up by {w}.', "Through the gate! {w} knocks back {b}'s off stump.", 'The stumps are a mess — {w} gets his man!'],
  playedOn: ['Dragged on! {b} chops it onto his own stumps.', 'Inside edge and onto the stumps — {b} has to go.'],
  caught: [
    'Skied... and safely taken by {f}. {w} has his man.', 'Holed out! {b} finds {f} in the deep.','Up in the air... and TAKEN! {f} makes no mistake.', '{b} picks out {f}. That is a simple catch.', 'Caught! {f} pouches it, {w} strikes.', "Top edge... {f} is under it... and holds on!"],
  caughtBehind: ['Edged and taken! {f} does the rest behind the stumps.', 'Feather of an edge and the keeper gobbles it up. {w} is pumped!'],
  caughtDive: ['WHAT A CATCH! {f} flies through the air and clings on!', 'Stunner! {f} dives full length and holds it!'],
  cAndB: ['Caught and bowled! {w} takes a sharp return catch.'],
  lbw: ['Big appeal... and the finger goes up! {b} is LBW.', 'Trapped in front! {w} gets the decision.'],
  stumped: ['STUMPED! {b} danced down, missed, and {f} whips the bails off.', 'Lightning glovework from {f}! {b} is stranded and stumped.', '{b} came charging, {w} saw him coming. Stumped!'],
  specialSix: ['What a {s}! {b} sends it into the stands.', 'Outrageous! The {s} from {b} goes all the way.', 'You cannot bowl there to {b}. {s}, six!'],
  specialFour: ['Cheeky {s} from {b}, and it races away for four.', 'Improvised brilliance! {b} plays the {s} for four.', 'The {s} comes off! Four more for {b}.'],
  specialMiss: ['{b} tried the {s} and missed completely.', 'Too cute from {b}. The {s} finds nothing but air.'],
  chargeSix: ['{b} skips down the track and launches it! SIX!', 'Down the pitch, over the top. {b} goes big!'],
  bowlerRead: ['{w} saw {b} coming and dragged it wide.'],
  runout: ['Direct hit! {b} is short of his ground. Run out!', 'Mix-up in the middle and {b} has to walk. Run out!', 'Brilliant work from {f}, {b} is run out!'],
  drop: ['Dropped! {f} puts down a chance.', "That's gone to ground! {f} will want that one back."],
  dot: [
    'Beaten for pace? No, {b} gets bat on it, but no run.', 'Tight line from {w}, {b} can only tap it back.', '{w} keeps it on a length. No run.', 'Good fielding stops the single.','Solid in defence from {b}.', 'Good ball, {b} watchful.', 'Dot ball. {w} keeps it tight.', 'Straight to the fielder, no run.', '{b} blocks it back to the bowler.'],
  beaten: [
    'Jaffa! That one jagged past the edge.', '{b} was squared up there. Lucky to survive.','Beaten! Past the outside edge.', 'Whoosh! {w} beats the bat.', 'Played and missed. Lovely delivery from {w}.'],
  leave: ['Left alone outside off.', '{b} shoulders arms.'],
  one: [
    'Dropped at their feet and they scamper through.', 'Rotates the strike nicely.', 'Into the leg side for one.','Pushed into the gap for a single.', 'Quick single, good running.', 'Worked away for one.', 'They take an easy single.'],
  two: [
    'Placed wide of the sweeper, they get two.', 'Turned hard for two, good throw just too late.','Placed well, they come back for two.', 'Good running, two more.', 'Hustled two there.'],
  three: ['They run three! Great running between the wickets.'],
  wide: ['Wide called. Strayed down the leg side.', 'Too wide, the umpire stretches his arms.'],
  noball: ['No ball! Free hit coming up.', 'He has overstepped. Free hit next!'],
  fifty: ['FIFTY for {b}! Raises the bat to the crowd.'],
  hundred: ['HUNDRED! What an innings from {b}!'],
  threeFor: ['Three wickets for {w} now!'],
  fiveFor: ['FIVE-WICKET HAUL for {w}! Sensational spell.'],
  hattrick: ['HAT-TRICK!!! {w} has three in three!'],
};

export function commentary(o, ctx) {
  const b = surname(ctx.batter.name), w = surname(ctx.bowler.name);
  const f = o.wicket && o.wicket.fielder ? surname(o.wicket.fielder.name) : '';
  const r = o.shot ? o.shot.region : 'the infield';
  const s = o.shot ? o.shot.name : 'shot';
  const fill = (t) => t.replace(/\{b\}/g, b).replace(/\{w\}/g, w).replace(/\{f\}/g, f).replace(/\{r\}/g, r).replace(/\{s\}/g, s);
  let k;
  if (o.wicket) {
    const wk = o.wicket;
    if (wk.kind === 'bowled') k = wk.playedOn ? 'playedOn' : 'bowled';
    else if (wk.kind === 'caught') k = wk.keeper ? 'caughtBehind' : wk.cb ? 'cAndB' : ctx.dive ? 'caughtDive' : 'caught';
    else if (wk.kind === 'lbw') k = 'lbw';
    else if (wk.kind === 'stumped') k = 'stumped';
    else k = 'runout';
  } else if (o.wide) k = 'wide';
  else if (o.noBall) k = 'noball';
  else if (o.boundary === 6) k = o.shot && o.shot.special && o.shot.type === 'hit' ? 'specialSix' : o.charged && o.shot && o.shot.type === 'hit' ? 'chargeSix' : 'six';
  else if (o.boundary === 4) k = o.shot && o.shot.type === 'edge' ? 'edgeFour' : o.shot && o.shot.special ? 'specialFour' : 'four';
  else if (o.beaten && o.shot && o.shot.special) k = 'specialMiss';
  else if (o.runs >= 3) k = 'three';
  else if (o.runs === 2) k = 'two';
  else if (o.runs === 1) k = 'one';
  else if (o.dropped) k = 'drop';
  else if (o.beaten) k = 'beaten';
  else if (o.left) k = 'leave';
  else k = 'dot';
  return fill(pick(T[k]));
}
export function milestoneLine(m) {
  if (m.kind === 'bat') return (m.runs >= 100 ? T.hundred : T.fifty)[0].replace('{b}', surname(m.p.name));
  if (m.kind === 'hattrick') return T.hattrick[0].replace('{w}', surname(m.p.name));
  return (m.wkts >= 5 ? T.fiveFor : T.threeFor)[0].replace('{w}', surname(m.p.name));
}
