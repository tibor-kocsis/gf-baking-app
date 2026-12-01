// Flour mix calculation logic
//
// Solves a gluten-free bread blend from the ingredients the baker actually has
// at home. The batch size is the flour + starch weight, which is the 100%
// reference for every baker's percentage below.
//
// The hard part is that the targets contradict each other for some cupboards.
// With only potato and tapioca on hand, potato wants to stay at or below 45% of
// the starch (it gelatinises at 58-65 C with a very high peak viscosity, so it
// sets the crumb before the oven spring window closes) while tapioca wants to
// stay at or below 50% - and the two shares have to add up to 100%. One of them
// must give. The solver therefore picks the least-bad blend and reports every
// cap it had to relax, rather than silently exceeding one.
//
// What holds throughout: the batch size (flour + starch) is the 100% base of every
// percentage shown; the sorghum unimix is never counted as a flour, only its flour
// + starch part counts toward the base and its parts count toward the caps; potato
// is the cap protected hardest; a tangzhong, when picked, draws on the pantry in
// the order below, and only a chickpea-only pantry goes without one; hydration has no style
// term of its own (the style moves the flour:starch split, the psyllium dose and
// the additions, and the water rules only read the resulting shares).

import { parseCount, roundGrams, roundTenth } from './calculators/scaling';
import {
  SORGHUM_UNIMIX as UNIMIX,
  TANGZHONG_WATER_RATIO,
  BAMBOO_FIBER_WATER_RATIO,
  clampTangzhongPercent,
  MIN_FREE_WATER_SHARE,
  psylliumGelWater,
} from './calculators/dough';

export const FLOUR_KEYS = ['sorghum', 'millet', 'brownRice', 'chickpea'];
export const STARCH_KEYS = ['potato', 'tapioca', 'corn'];
export const STYLE_KEYS = ['sandwich', 'rustic', 'softRoll', 'enrichedBun'];

// What holds extra water in the crumb: a tangzhong, bamboo fibre, or neither.
// The baker picks one; both together have not been baked.
export const WATER_HOLD_KEYS = ['tangzhong', 'bamboo', 'none'];

// Bamboo fibre at 2% of the base, the dose the baker has baked this bread with,
// weighed dry with the flours. Its water (dough.js) goes in with the mixing liquid.
const BAMBOO_FIBER = 0.02;

// The sorghum unimix (calculators/dough.js) is NOT a flour: every gram is
// decomposed into the flour, starch and psyllium totals, and only the flour +
// starch part (95%) counts toward the batch base.

// The soft roll and the hot dog bun sit at 50:50 for a lighter, airier crumb:
// starch raises the volume and softens the crumb (in rice bread the volume peaked
// near 47:53 flour : starch) at the cost of a paler crust and a blander taste.
// The baker's call, as is the sandwich loaf at 60:40.
const STYLE_FLOUR_SHARE = { sandwich: 0.6, rustic: 0.7, softRoll: 0.5, enrichedBun: 0.5 };
const FLOUR_SHARE_MIN = 0.6;
const FLOUR_SHARE_MAX = 0.7;

// The band the solver may move the split in. A style aiming below 60:40 takes
// its own target as the floor, so the 50:50 styles do not drag the others down.
function flourBand(style) {
  return { min: Math.min(FLOUR_SHARE_MIN, STYLE_FLOUR_SHARE[style]), max: FLOUR_SHARE_MAX };
}

const ratioLabel = (share) => `${Math.round(share * 100)}:${100 - Math.round(share * 100)}`;

// The style's flour : starch target as the baker reads it, e.g. "65 : 35".
export function styleRatioLabel(style) {
  const flour = Math.round(STYLE_FLOUR_SHARE[style] * 100);
  return `${flour} : ${100 - flour}`;
}

// Share of its own fraction one ingredient may hold. Only applied when the
// fraction has two or more sources, unimix-derived ones included — chickpea is
// the exception, and is reported even when it is the only flour.
// Chickpea is held at 15% by choice rather than by the published sensory data,
// which finds no rejection threshold below 30%: it is here for the protein, not
// for its flavour, so it stays in the background.
export const FLOUR_CAPS = { sorghum: 0.6, brownRice: 0.6, millet: 0.35, chickpea: 0.15 };
export const STARCH_CAPS = { potato: 0.45, tapioca: 0.5, corn: 0.5 };

// Preference weights for filling what is left of a fraction. Sorghum is the
// neutral workhorse; corn is the late-gelatinising starch worth the most room.
const FLOUR_WEIGHTS = { sorghum: 3, brownRice: 2, millet: 1, chickpea: 1 };
const STARCH_WEIGHTS = { corn: 3, tapioca: 2, potato: 1 };

// Who absorbs grams no cap could take. Potato is last on purpose, and chickpea
// only absorbs when it is the one flour in the cupboard.
const FLOUR_ABSORB_ORDER = ['sorghum', 'brownRice', 'millet', 'chickpea'];
const STARCH_ABSORB_ORDER = ['tapioca', 'corn', 'potato'];

// Whole psyllium husk, not powder: the husk hydrates more slowly and builds less
// structure per gram, so the dose runs about 1.5x the figure usually quoted for
// powder (3% target, 2.5-3.5% band).
const PSYLLIUM_TARGET = 0.045;

// The enriched bun doses a little less: its egg white sets into a protein film
// that carries part of the structure, and in a whole-sorghum trial volume peaked
// and then fell as psyllium rose. This is the baker's call to trial, not a
// measured optimum. The hydration still keys off the 4.5% it was calibrated at.
const STYLE_PSYLLIUM_TARGET = { enrichedBun: 0.04 };
const PSYLLIUM_MIN = 0.0375;
const PSYLLIUM_MAX = 0.0525;

const BASE_HYDRATION = 0.85;

// Flour first, which is what the published practice actually does: every source
// that describes a tangzhong describes flour and water, and none discusses a pure
// starch. The usual reason given - that cooking flour denatures the gluten, so
// only ~10% may be gelatinised - does not apply without gluten, but that only
// makes the reason irrelevant here, not the practice wrong. One reason for flour
// does carry over: pre-cooking a whole-grain flour softens its bran and takes the
// grittiness out, which is why brown rice leads. Starches stay available as a
// fallback so a cupboard holding no flour can still build one.
//
// Chickpea is excluded: raw legume flour carries its flavour through a boil, and
// its protein is wanted set in the crumb rather than denatured in a paste.
//
// The 1:5 ratio below is a flour ratio. Flour is only ~75% starch, so a pure
// starch at 1:5 is about a third more concentrated and gives a stiffer paste;
// it is kept at 1:5 anyway, since starch is now only a fallback.
const TANGZHONG_SOURCES = [
  'brownRice',
  'sorghum',
  'millet',
  'unimix',
  'tapioca',
  'corn',
  'potato',
];

const MAX_PSYLLIUM_HYDRATION_BUMP = 0.075;

// How far ahead of the other starches corn has to sit to count as the largest
// share once everything is rounded to whole grams.
const CORN_LEAD_MARGIN = 0.01;

// Percent of the base, all of them outside the flour + starch reference.
const ADDITIONS = { salt: 0.02, honey: 0.02, oil: 0.04, freshYeast: 0.025, vinegar: 0.01 };
const DRY_YEAST_DIVISOR = 3;

// The enriched bun (hot dog, hamburger) takes egg, milk, more sugar and more oil
// on the same blend. Egg white and milk protein both form films around the gas
// cells that the psyllium alone does not, which is where the softer, lighter
// crumb comes from. Sugar stops at 6%: in a whole-sorghum trial the optimum sat
// near 5 g per 100 g of flour, and high sugar with high yeast over-proofed and
// collapsed. Oil rather than butter: liquid oil raised volume and softened rice
// bread up to 20%, where a solid fat did nothing or cut the volume.
const ENRICHED_ADDITIONS = { salt: 0.018, sugar: 0.06, oil: 0.09, freshYeast: 0.03, vinegar: 0.01 };
const WHOLE_EGG = 0.25;
// Eggs are counted, not weighed: 25% of the base rounded to whole large eggs of
// about 50 g out of the shell, and the milk takes up whatever the rounding moved.
const EGG_GRAMS = 50;

// The lean styles can take an egg too, one per 400 g of base, as the baker bakes
// the sandwich loaf: the egg white sets into the same film round the gas cells.
// Its water comes off the mixing water, so the hydration stays where it was.
const LEAN_EGG = 0.125;

// With bamboo fibre the lean dough still came out stiff at the computed water:
// a 400 g loaf without egg wanted another 30-40 ml (35 here), while one egg on
// top of the computed water was right. So the egg's water is that extra, and
// without an egg the same extra comes as water.
const BAMBOO_EXTRA_WATER = 0.0875;

// Egg and milk are counted by the water they carry, so hydration stays one
// water-equivalent figure whichever liquid delivers it. The psyllium gel stays
// water; the tangzhong and the mixing liquid become milk.
const EGG_WATER = 0.75;
const MILK_WATER = 0.88;

const EPS = 1e-9;

// Distributes `amount` across `sources` in proportion to their preference
// weights, clipping each at its remaining room and handing the clipped surplus
// to the sources that still have headroom. Returns whatever could not be
// placed, which the caller gives to an absorber (or reports as a shortfall).
function distribute(amount, sources) {
  const placed = {};
  sources.forEach((source) => {
    placed[source.key] = 0;
  });

  let remaining = amount;
  let open = sources.filter((source) => source.room > EPS);

  while (remaining > EPS && open.length > 0) {
    const totalWeight = open.reduce((sum, source) => sum + source.weight, 0);
    const stillOpen = [];
    let placedThisPass = 0;

    open.forEach((source) => {
      const want = remaining * (source.weight / totalWeight);
      const room = source.room - placed[source.key];
      const give = Math.min(want, room);
      placed[source.key] += give;
      placedThisPass += give;
      if (room - give > EPS) {
        stillOpen.push(source);
      }
    });

    if (placedThisPass <= EPS) break;
    remaining -= placedThisPass;
    open = stillOpen;
  }

  return { placed, unplaced: Math.max(0, remaining) };
}

// Fills one fraction (flour or starch) up to `target`, given what the unimix
// already contributed to one of its ingredients.
function fillFraction(target, keys, caps, weights, absorbOrder, capsActive, preplaced) {
  const amounts = {};
  keys.forEach((key) => {
    amounts[key] = 0;
  });
  Object.keys(preplaced).forEach((key) => {
    amounts[key] = (amounts[key] || 0) + preplaced[key];
  });

  const already = Object.keys(preplaced).reduce((sum, key) => sum + preplaced[key], 0);
  const toPlace = Math.max(0, target - already);

  const sources = keys.map((key) => ({
    key,
    weight: weights[key],
    room: Math.max(0, (capsActive ? caps[key] * target : target) - (amounts[key] || 0)),
  }));

  const { placed, unplaced } = distribute(toPlace, sources);
  const plain = {};
  keys.forEach((key) => {
    amounts[key] += placed[key];
    plain[key] = placed[key];
  });

  // Grams no cap could take go to the least harmful ingredient on hand.
  let shortfall = unplaced;
  if (shortfall > EPS && keys.length > 0) {
    const absorber = absorbOrder.find((key) => keys.indexOf(key) !== -1);
    if (absorber) {
      amounts[absorber] += shortfall;
      plain[absorber] += shortfall;
      shortfall = 0;
    }
  }

  return { amounts, plain, shortfall };
}

// The starch fraction filled as the solver fills it, for a recipe that keeps to
// the flour mix's starch rules (pizza dough 2): `target` spread over `starches`
// around the tapioca the unimix already brought, under the caps once the starch
// comes from two sources or more. Returns the plain starch to weigh out per key.
export function fillStarch(target, starches, unimixTapioca) {
  const fromUnimix = unimixTapioca > EPS;
  return fillFraction(
    target,
    starches,
    STARCH_CAPS,
    STARCH_WEIGHTS,
    STARCH_ABSORB_ORDER,
    distinctCount(starches, fromUnimix ? 'tapioca' : null) >= 2,
    fromUnimix ? { tapioca: unimixTapioca } : {}
  ).plain;
}

// Builds one candidate blend for a given flour:starch split and unimix weight.
function buildCandidate(ctx, flourShare, unimixWeight) {
  const { base, flours, starches, psylliumAvailable, styleFlourShare } = ctx;
  const { flourCapsActive, starchCapsActive } = ctx;

  const unimixSorghum = unimixWeight * UNIMIX.sorghum;
  const unimixTapioca = unimixWeight * UNIMIX.tapioca;
  const unimixPsyllium = unimixWeight * UNIMIX.psyllium;

  const starchTarget = base * (1 - flourShare);

  // Starch first: the unimix drags tapioca in at a fixed rate, so the rest of
  // the starch fraction has to be built around it.
  const starchFill = fillFraction(
    starchTarget,
    starches,
    STARCH_CAPS,
    STARCH_WEIGHTS,
    STARCH_ABSORB_ORDER,
    starchCapsActive,
    unimixTapioca > EPS ? { tapioca: unimixTapioca } : {}
  );
  const starchTotal = STARCH_KEYS.reduce((sum, key) => sum + (starchFill.amounts[key] || 0), 0);

  // Whatever the starch fraction could not take stays with the flour, so the
  // two fractions always add up to the requested base.
  const flourTarget = base - starchTotal;
  if (flourTarget <= EPS || unimixSorghum > flourTarget + EPS) return null;

  const flourFill = fillFraction(
    flourTarget,
    flours,
    FLOUR_CAPS,
    FLOUR_WEIGHTS,
    FLOUR_ABSORB_ORDER,
    flourCapsActive,
    unimixSorghum > EPS ? { sorghum: unimixSorghum } : {}
  );
  const flourTotal = FLOUR_KEYS.reduce((sum, key) => sum + (flourFill.amounts[key] || 0), 0);
  if (flourTotal <= EPS) return null;

  // Psyllium: the style's target (4.5% husk), minus whatever the mix already brought.
  const psylliumTargetG = base * ctx.psylliumTarget;
  const psylliumOverBand = unimixPsyllium > base * PSYLLIUM_MAX + EPS;
  const psylliumAdded =
    psylliumAvailable && !psylliumOverBand ? Math.max(0, psylliumTargetG - unimixPsyllium) : 0;
  const psylliumTotal = unimixPsyllium + psylliumAdded;

  const shares = {};
  FLOUR_KEYS.forEach((key) => {
    shares[key] = (flourFill.amounts[key] || 0) / flourTotal;
  });
  STARCH_KEYS.forEach((key) => {
    shares[key] = starchTotal > EPS ? (starchFill.amounts[key] || 0) / starchTotal : 0;
  });

  // Score: lower is better. The weights rank the caps by physical consequence -
  // a potato overshoot costs ten times what any other overshoot costs, because
  // it is the one that kills the rise.
  let potatoOvershoot = 0;
  let otherOvershoots = 0;
  const relaxed = [];

  const checkCap = (key, cap, capsActive, fraction) => {
    if (!capsActive) return;
    const overshoot = shares[key] - cap;
    if (overshoot > 0.0005) {
      relaxed.push({ key, fraction, share: shares[key], cap, overshoot });
      if (key === 'potato') potatoOvershoot += overshoot;
      else otherOvershoots += overshoot;
    }
  };
  FLOUR_KEYS.forEach((key) => {
    // Chickpea's cap is about flavour rather than structure, so it is reported
    // even when chickpea is the only flour and nothing else could have filled
    // the fraction. The other caps stay off in that case: a blend of one neutral
    // flour is not a fault, a blend of one assertive one is worth saying out loud.
    const capsActive = flourCapsActive || key === 'chickpea';
    if (flourFill.amounts[key] > EPS) checkCap(key, FLOUR_CAPS[key], capsActive, 'flour');
  });
  STARCH_KEYS.forEach((key) => {
    if (starchFill.amounts[key] > EPS) checkCap(key, STARCH_CAPS[key], starchCapsActive, 'starch');
  });

  // Corn is the preferred late-gelatinising starch: when it is on hand it
  // should hold the largest single share, by a wide enough margin to survive
  // rounding to whole grams.
  let cornNotLargest = 0;
  if (starches.indexOf('corn') !== -1 && starchTotal > EPS) {
    ['tapioca', 'potato'].forEach((key) => {
      const wanted = Math.min(STARCH_CAPS.corn, shares[key] + CORN_LEAD_MARGIN);
      cornNotLargest += Math.max(0, wanted - shares.corn);
    });
  }

  // Grams no ingredient on hand could supply. A candidate that leaves the batch
  // short is barely an answer at all, so this outranks every other term.
  const shortfall = (flourFill.shortfall + starchFill.shortfall) / base;
  const psylliumExcess = Math.max(0, unimixPsyllium - base * PSYLLIUM_MAX) / base;
  const psylliumDeviation = Math.abs(psylliumTotal - psylliumTargetG) / base;
  const actualFlourShare = flourTotal / (flourTotal + starchTotal);
  const ratioDeviation = Math.abs(actualFlourShare - styleFlourShare);

  const score =
    5000 * shortfall +
    1000 * potatoOvershoot +
    100 * otherOvershoots +
    2000 * psylliumExcess +
    300 * psylliumDeviation +
    100 * cornNotLargest +
    200 * ratioDeviation +
    0.00001 * (ctx.unimixMax - unimixWeight);

  return {
    score,
    shortfall,
    unimixWeight,
    unimixSorghum,
    unimixTapioca,
    unimixPsyllium,
    flourAmounts: flourFill.amounts,
    starchAmounts: starchFill.amounts,
    flourPlain: flourFill.plain,
    starchPlain: starchFill.plain,
    flourTotal,
    starchTotal,
    flourCapsActive,
    starchCapsActive,
    shares,
    relaxed,
    psylliumAdded,
    psylliumTotal,
    psylliumOverBand,
  };
}

// Searches the unimix weight coarsely, then refines around the best value.
function solve(ctx, flourShares) {
  let best = null;
  const consider = (flourShare, unimixWeight) => {
    const candidate = buildCandidate(ctx, flourShare, unimixWeight);
    if (candidate && (!best || candidate.score < best.score - EPS)) {
      best = Object.assign({ flourShare }, candidate);
    }
  };

  flourShares.forEach((flourShare) => {
    if (ctx.unimixMax <= 0) {
      consider(flourShare, 0);
      return;
    }
    for (let weight = 0; weight <= ctx.unimixMax; weight += 5) {
      consider(flourShare, weight);
    }
    consider(flourShare, ctx.unimixMax);
  });

  if (best && ctx.unimixMax > 0) {
    const around = best.unimixWeight;
    const from = Math.max(0, Math.floor(around) - 5);
    const to = Math.min(ctx.unimixMax, Math.ceil(around) + 5);
    for (let weight = from; weight <= to; weight += 1) {
      consider(best.flourShare, weight);
    }
  }

  return best;
}

// Rounds the parts of a fraction to whole grams, absorbing the rounding drift
// in the largest adjustable line so the parts sum exactly to the total.
function roundParts(parts, target) {
  const rounded = parts.map((part) => ({ ...part, amount: Math.round(part.amount) }));
  const sum = rounded.reduce((total, part) => total + part.amount, 0);
  const drift = target - sum;
  if (drift !== 0) {
    const adjustable = rounded.filter((part) => part.adjustable && part.amount > 0);
    const candidates = adjustable.length > 0 ? adjustable : rounded.filter((part) => part.amount > 0);
    if (candidates.length > 0) {
      const largest = candidates.reduce((a, b) => (b.amount > a.amount ? b : a));
      largest.amount += drift;
    }
  }
  return rounded;
}

// Counts the distinct ingredients a fraction is built from, folding in the one
// the unimix contributes.
function distinctCount(keys, fromUnimix) {
  const seen = keys.slice();
  if (fromUnimix && seen.indexOf(fromUnimix) === -1) seen.push(fromUnimix);
  return seen.length;
}

function pct(value, total) {
  return total > EPS ? Math.round((value / total) * 1000) / 10 : 0;
}

export function calculateFlourMix(options) {
  const settings = options || {};
  const base = parseCount(settings.batchSizeG) || 0;
  const unimixAvailable = !!settings.unimixAvailable;
  const psylliumAvailable = !!settings.psylliumAvailable;
  const waterHold = WATER_HOLD_KEYS.indexOf(settings.waterHold) !== -1 ? settings.waterHold : 'none';
  const wantsTangzhong = waterHold === 'tangzhong';
  const tangzhongPercent = clampTangzhongPercent(settings.tangzhongPercent);
  const wantsEgg = !!settings.egg;
  const flours = FLOUR_KEYS.filter((key) => (settings.floursAvailable || []).indexOf(key) !== -1);
  const starches = STARCH_KEYS.filter(
    (key) => (settings.starchesAvailable || []).indexOf(key) !== -1
  );
  const style = STYLE_KEYS.indexOf(settings.targetStyle) !== -1 ? settings.targetStyle : 'sandwich';

  if (!unimixAvailable && flours.length === 0) return { error: 'noFlourSource' };
  if (base <= 0) return null;

  const notes = [];
  const styleFlourShare = STYLE_FLOUR_SHARE[style];
  const band = flourBand(style);
  const bandLabel = `${ratioLabel(band.min)} – ${ratioLabel(band.max)}`;

  // Which starches end up in the blend at all - the unimix always brings tapioca.
  const effectiveStarches = starches.slice();
  if (unimixAvailable && effectiveStarches.indexOf('tapioca') === -1) {
    effectiveStarches.push('tapioca');
  }

  // Single-starch overrides, and the cupboard with no starch at all.
  let flourShares;
  if (effectiveStarches.length === 0) {
    flourShares = [1];
    notes.push({ key: 'noStarch' });
  } else if (effectiveStarches.length === 1 && effectiveStarches[0] === 'potato') {
    flourShares = [0.7];
    notes.push({ key: 'singleStarchPotato' });
  } else {
    flourShares = [];
    for (let share = band.min; share <= band.max + EPS; share += 0.01) {
      flourShares.push(Math.round(share * 100) / 100);
    }
  }

  // Caps are activated by the cupboard, not by the solve: deciding this per
  // candidate would let the solver dodge a cap by leaving the unimix out, since
  // dropping to a single source is what switches the cap off.
  const ctx = {
    base,
    flours,
    starches,
    psylliumAvailable,
    styleFlourShare,
    psylliumTarget: STYLE_PSYLLIUM_TARGET[style] || PSYLLIUM_TARGET,
    flourCapsActive: distinctCount(flours, unimixAvailable ? 'sorghum' : null) >= 2,
    starchCapsActive: distinctCount(starches, unimixAvailable ? 'tapioca' : null) >= 2,
    // Enough unimix to build the whole base out of the mix alone, which a
    // unimix-only cupboard needs; the psyllium ceiling is scored, not hard.
    unimixMax: unimixAvailable ? Math.ceil(base / (UNIMIX.sorghum + UNIMIX.tapioca)) : 0,
  };

  const best = solve(ctx, flourShares);
  if (!best) return null;

  // Whole grams. The unimix is a weighed line, so round it first and let the
  // plain flours and starches absorb the drift.
  const unimixWeight = Math.round(best.unimixWeight);
  const unimixSorghum = unimixWeight * UNIMIX.sorghum;
  const unimixTapioca = unimixWeight * UNIMIX.tapioca;
  const unimixPsyllium = unimixWeight * UNIMIX.psyllium;

  const flourTargetG = Math.round(best.flourTotal);
  const starchTargetG = base - flourTargetG;

  const flourParts = roundParts(
    [{ key: 'unimixSorghum', amount: unimixSorghum, adjustable: false }].concat(
      flours.map((key) => ({ key, amount: best.flourPlain[key] || 0, adjustable: true }))
    ),
    flourTargetG
  );
  const starchParts = roundParts(
    [{ key: 'unimixTapioca', amount: unimixTapioca, adjustable: false }].concat(
      starches.map((key) => ({ key, amount: best.starchPlain[key] || 0, adjustable: true }))
    ),
    starchTargetG
  );

  const amountOf = (parts, key) => {
    const part = parts.find((entry) => entry.key === key);
    return part ? part.amount : 0;
  };
  const flourTotal = flourParts.reduce((sum, part) => sum + part.amount, 0);
  const starchTotal = starchParts.reduce((sum, part) => sum + part.amount, 0);
  const baseTotal = flourTotal + starchTotal;

  const psylliumFromMix = Math.round(unimixPsyllium);
  const psylliumAdded = Math.round(best.psylliumAdded);
  const psylliumTotal = psylliumFromMix + psylliumAdded;
  const psylliumShare = psylliumTotal / baseTotal;

  // Drawn in TANGZHONG_SOURCES order, taking whatever the cupboard has most
  // readily. The unimix sits last rather than being excluded: its psyllium was
  // once thought to set into a stiff, non-yielding gel when boiled, but psyllium
  // is a mucilage rather than a starch and its gel does not melt below 80 C, with
  // heating and cooling curves that superimpose - the change is reversible, so a
  // boil neither ruins it nor locks it.
  const tangzhongFlour = [];
  let tangzhongFlourTotal = 0;
  if (wantsTangzhong) {
    let wanted = Math.round((base * tangzhongPercent) / 100);
    TANGZHONG_SOURCES.forEach((key) => {
      if (wanted <= 0) return;
      const available =
        key === 'unimix' ? unimixWeight : amountOf(flourParts, key) + amountOf(starchParts, key);
      const take = Math.min(wanted, available);
      if (take > 0) {
        tangzhongFlour.push({ key, amount: take });
        tangzhongFlourTotal += take;
        wanted -= take;
      }
    });
    if (tangzhongFlourTotal === 0) {
      // Only reachable for a chickpea-only cupboard: every other ingredient, the
      // unimix included, can carry a tangzhong.
      notes.push({ key: 'tangzhongNoSource' });
    } else if (wanted > 0) {
      notes.push({ key: 'tangzhongScaledDown', params: { amount: tangzhongFlourTotal } });
    }
  }
  const tangzhongActive = tangzhongFlourTotal > 0;

  // Share of a fraction held by these parts together (a mix part and its plain twin).
  const shareOf = (parts, total, ...keys) =>
    total > EPS ? keys.reduce((sum, key) => sum + amountOf(parts, key), 0) / total : 0;
  const flourShareOf = (key) => shareOf(flourParts, flourTotal, key);
  const starchShareOf = (key) => shareOf(starchParts, starchTotal, key);
  const brownRiceShare = flourShareOf('brownRice');
  const milletShare = flourShareOf('millet');
  const chickpeaShare = flourShareOf('chickpea');
  const potatoShare = starchShareOf('potato');
  const sorghumShare = shareOf(flourParts, flourTotal, 'unimixSorghum', 'sorghum');
  const tapiocaShare = shareOf(starchParts, starchTotal, 'unimixTapioca', 'tapioca');

  // Hydration: 85% and the documented adjustments. The psyllium term is applied
  // proportionally rather than in steps so the stepper does not jump.
  let hydration = BASE_HYDRATION;
  if (brownRiceShare > 0.4) hydration += 0.03;
  if (milletShare > 0.25) hydration -= 0.02;
  // Chickpea holds about twice the water of rice flour (206 vs 115 g/100 g), but
  // the trials disagree on whether a share this small needs any correction at
  // all, so this stays at the low end of the 1-3 point range the data supports.
  if (chickpeaShare > 0.1) hydration += 0.02;
  if (potatoShare > 0.4) hydration -= 0.03;
  if (tangzhongActive) hydration += 0.03;
  const bambooFiber = waterHold === 'bamboo' ? roundGrams(BAMBOO_FIBER * baseTotal) : 0;
  const bambooWater = BAMBOO_FIBER * BAMBOO_FIBER_WATER_RATIO;
  if (bambooFiber > 0) hydration += bambooWater;
  const enriched = style === 'enrichedBun';
  const leanEgg = !enriched && wantsEgg;
  let eggCount = 0;
  if (enriched) eggCount = Math.max(1, Math.round((baseTotal * WHOLE_EGG) / EGG_GRAMS));
  else if (leanEgg) eggCount = Math.max(1, Math.round((baseTotal * LEAN_EGG) / EGG_GRAMS));
  const egg = eggCount * EGG_GRAMS;
  const eggWater = Math.round(egg * EGG_WATER);
  const bambooExtra = bambooFiber > 0 && !enriched ? (leanEgg ? eggWater / baseTotal : BAMBOO_EXTRA_WATER) : 0;
  hydration += bambooExtra;
  if (psylliumShare > PSYLLIUM_TARGET) {
    // +5% for each 0.5% above target, capped at the band's own headroom: past
    // 5.25% the psyllium is already flagged and more water stops helping.
    hydration += Math.min(
      MAX_PSYLLIUM_HYDRATION_BUMP,
      0.05 * ((psylliumShare - PSYLLIUM_TARGET) / 0.005)
    );
  }

  const psylliumWeak = !psylliumAvailable && psylliumShare < PSYLLIUM_MIN;
  if (psylliumWeak) hydration -= 0.05;

  const waterTotal = Math.round(hydration * baseTotal);

  // The 1:5 tangzhong ratio is a liquid ratio, so a milk tangzhong keeps it and
  // simply brings less water than a water one.
  const tangzhongLiquid = Math.round(tangzhongFlourTotal * TANGZHONG_WATER_RATIO);
  const tangzhongWater = enriched ? Math.round(tangzhongLiquid * MILK_WATER) : tangzhongLiquid;
  const fixedWater = tangzhongWater + eggWater;

  // Psyllium gel at 1:10, dropping to 1:8 when the remainder would leave too
  // little free water to slurry the yeast and bring the dough together.
  // Only the husk weighed out separately can be gelled: the unimix's psyllium is
  // already dispersed through its flour and starch, so it hydrates from the
  // mixing water instead and must not be counted into the gel.
  const minRemainder = baseTotal * MIN_FREE_WATER_SHARE;
  const gelWater = psylliumGelWater(psylliumAdded, waterTotal, fixedWater, minRemainder);
  const gelRatio = gelWater.ratio;
  let { gel: psylliumGel, remainder } = gelWater;
  if (gelWater.reduced) {
    notes.push({ key: 'gelRatioReduced' });
    if (remainder < minRemainder) {
      psylliumGel = Math.max(0, Math.round(waterTotal - fixedWater - minRemainder));
      remainder = waterTotal - fixedWater - psylliumGel;
      notes.push({ key: 'gelRatioCapped' });
    }
  }
  // In water equivalents, so the streams still sum exactly to the hydration.
  const waterStreams = roundParts(
    [
      { key: 'tangzhong', amount: tangzhongWater, adjustable: false },
      { key: 'egg', amount: eggWater, adjustable: false },
      { key: 'psylliumGel', amount: psylliumGel, adjustable: false },
      { key: 'remainder', amount: remainder, adjustable: true },
    ],
    waterTotal
  );

  // What actually goes into the bowl. For the enriched bun the tangzhong and the
  // mixing liquid are milk, weighed rather than measured.
  const pouredTangzhong = enriched ? tangzhongLiquid : amountOf(waterStreams, 'tangzhong');
  const pouredRemainder = enriched
    ? Math.round(amountOf(waterStreams, 'remainder') / MILK_WATER)
    : amountOf(waterStreams, 'remainder');
  const milk = enriched ? pouredTangzhong + pouredRemainder : 0;

  // Notes, most consequential first, trimmed to the four the output allows.
  const shareOfFraction = (entry) => {
    if (entry.fraction === 'starch') {
      return entry.key === 'tapioca' ? tapiocaShare : starchShareOf(entry.key);
    }
    return entry.key === 'sorghum' ? sorghumShare : flourShareOf(entry.key);
  };
  const relaxedCaps = best.relaxed.map((entry) => {
    const share = Math.round(shareOfFraction(entry) * 100);
    const cap = Math.round(entry.cap * 100);
    return { key: entry.key, fraction: entry.fraction, share, cap, excess: Math.max(1, share - cap) };
  });

  const relaxedStarch = best.relaxed.filter((entry) => entry.fraction === 'starch');
  const relaxedFlour = best.relaxed.filter((entry) => entry.fraction === 'flour');
  const potatoAtCap = potatoShare >= STARCH_CAPS.potato - 0.01 && potatoShare > EPS;

  relaxedStarch.forEach((entry) => {
    const share = Math.round(starchShareOf(entry.key) * 100) || Math.round(entry.share * 100);
    const params = {
      share: entry.key === 'tapioca' ? Math.round(tapiocaShare * 100) : share,
      cap: Math.round(entry.cap * 100),
      potatoShare: Math.round(potatoShare * 100),
    };
    params.excess = Math.max(1, params.share - params.cap);
    notes.push({
      key: entry.key === 'potato' ? 'potatoOverCap' : potatoAtCap ? 'starchOverCapForPotato' : 'starchOverCap',
      ingredientKey: STARCH_INGREDIENT_KEYS[entry.key],
      params,
    });
  });

  relaxedFlour.forEach((entry) => {
    const share = Math.round(
      (entry.key === 'sorghum' ? sorghumShare : flourShareOf(entry.key)) * 100
    );
    notes.push({
      key: entry.key === 'brownRice' ? 'brownRiceOverCap' : 'flourOverCap',
      ingredientKey: FLOUR_INGREDIENT_KEYS[entry.key],
      params: { share, cap: Math.round(entry.cap * 100) },
    });
  });

  // Raw chickpea flour is the wrong ingredient: at 25% of the flour it lowered
  // loaf volume and left the crumb far firmer than the control, while the same
  // flour roasted gave the highest volume, the softest crumb and the slowest
  // staling of the trial. The dose is not what decides this, the treatment is.
  if (amountOf(flourParts, 'chickpea') > 0) {
    notes.push({
      key: 'chickpeaRoast',
      params: { amount: amountOf(flourParts, 'chickpea') },
    });
  }

  const flourSharePct = Math.round((flourTotal / baseTotal) * 100);
  if (starchTotal > 0 && (flourSharePct < Math.round(band.min * 100) || flourSharePct > Math.round(band.max * 100))) {
    notes.push({
      key: 'ratioOutOfBand',
      params: { flour: flourSharePct, starch: 100 - flourSharePct, band: bandLabel },
    });
  }
  if (psylliumWeak) notes.push({ key: 'psylliumWeak' });
  if (best.psylliumOverBand) {
    notes.push({
      key: 'psylliumFromMixOnly',
      params: { percent: Math.round(psylliumShare * 1000) / 10 },
    });
  }
  if (effectiveStarches.length === 1 && effectiveStarches[0] === 'tapioca') {
    notes.push({ key: 'tapiocaGummy' });
  }
  if (tapiocaShare > 0.5) notes.push({ key: 'tapiocaBake' });
  if (brownRiceShare > 0.4 && !relatedNote(notes, 'brownRiceOverCap')) {
    notes.push({ key: 'brownRiceRest', params: { share: Math.round(brownRiceShare * 100) } });
  }
  if (milletShare >= FLOUR_CAPS.millet - 0.005) notes.push({ key: 'milletCapped' });
  if (tangzhongActive) {
    notes.push({
      key: enriched ? 'tangzhongSourceMilk' : 'tangzhongSource',
      ingredientKeys: tangzhongFlour.map((part) => FLOUR_MIX_INGREDIENT_KEYS[part.key]),
      params: { amount: tangzhongFlourTotal, water: pouredTangzhong },
    });
  }
  if (bambooFiber > 0) {
    notes.push({
      key: 'bambooWater',
      params: { amount: bambooFiber, points: Math.round(bambooWater * 100) },
    });
    if (bambooExtra > 0) {
      notes.push({
        key: leanEgg ? 'bambooEggWater' : 'bambooExtraWater',
        params: { amount: Math.round(bambooExtra * baseTotal) },
      });
    }
  }

  // One line per ingredient, biggest first. The lead ingredient (sorghum, tapioca)
  // adds up its plain and unimix parts and says how much came from the mix.
  const breakdownOf = (parts, total, lead, leadMixKey, others) => {
    const lines = [];
    const fromMix = amountOf(parts, leadMixKey);
    const leadAmount = fromMix + amountOf(parts, lead);
    if (leadAmount > 0) lines.push({ key: lead, amount: leadAmount, fromMix, percent: pct(leadAmount, total) });
    others.forEach((key) => {
      const amount = amountOf(parts, key);
      if (amount > 0) lines.push({ key, amount, fromMix: 0, percent: pct(amount, total) });
    });
    return lines.sort((a, b) => b.amount - a.amount);
  };
  const flourBreakdown = breakdownOf(flourParts, flourTotal, 'sorghum', 'unimixSorghum', [
    'brownRice',
    'millet',
    'chickpea',
  ]);
  const starchBreakdown = breakdownOf(starchParts, starchTotal, 'tapioca', 'unimixTapioca', ['corn', 'potato']);

  const weighed = [];
  if (unimixWeight > 0) {
    weighed.push({ key: 'unimix', group: 'flour', amount: unimixWeight, percent: pct(unimixWeight, baseTotal) });
  }
  flours.forEach((key) => {
    const amount = amountOf(flourParts, key);
    if (amount > 0) weighed.push({ key, group: 'flour', amount, percent: pct(amount, baseTotal) });
  });
  starches.forEach((key) => {
    const amount = amountOf(starchParts, key);
    if (amount > 0) weighed.push({ key, group: 'starch', amount, percent: pct(amount, baseTotal) });
  });
  if (psylliumAdded > 0) {
    weighed.push({
      key: 'psylliumHusk',
      group: 'psyllium',
      amount: psylliumAdded,
      percent: pct(psylliumAdded, baseTotal),
    });
  }
  if (bambooFiber > 0) {
    weighed.push({ key: 'bambooFiber', group: 'addition', amount: bambooFiber, percent: pct(bambooFiber, baseTotal) });
  }
  if (enriched) {
    const gelWater = amountOf(waterStreams, 'psylliumGel');
    weighed.push({ key: 'milk', group: 'liquid', amount: milk, percent: pct(milk, baseTotal) });
    weighed.push({ key: 'egg', group: 'liquid', amount: eggCount, percent: pct(egg, baseTotal), unit: 'pcs' });
    if (gelWater > 0) {
      weighed.push({ key: 'water', group: 'liquid', amount: gelWater, percent: pct(gelWater, baseTotal), unit: 'ml' });
    }
  } else {
    // With an egg the water line is what is poured: the egg brings the rest.
    const poured = waterTotal - amountOf(waterStreams, 'egg');
    weighed.push({ key: 'water', group: 'liquid', amount: poured, percent: pct(poured, baseTotal), unit: 'ml' });
    if (leanEgg) {
      weighed.push({ key: 'egg', group: 'liquid', amount: eggCount, percent: pct(egg, baseTotal), unit: 'pcs' });
    }
  }

  const additionRates = enriched ? ENRICHED_ADDITIONS : ADDITIONS;
  const additions = {};
  Object.keys(additionRates).forEach((key) => {
    const raw = additionRates[key] * baseTotal;
    additions[key] = roundGrams(raw);
  });
  weighed.push({ key: 'oil', group: 'liquid', amount: additions.oil, percent: Math.round(additionRates.oil * 1000) / 10 });
  Object.keys(additionRates)
    .filter((key) => key !== 'oil')
    .forEach((key) => {
      weighed.push({ key, group: 'addition', amount: additions[key], percent: Math.round(additionRates[key] * 1000) / 10 });
    });

  // Raw dough as it leaves the bowl: every weighed line, eggs by their weight out
  // of the shell, fresh yeast as listed. The egg wash is not part of it.
  const totalDough = Math.round(
    weighed.reduce((sum, line) => sum + (line.key === 'egg' ? egg : line.amount), 0)
  );

  return {
    base: baseTotal,
    requestedBase: base,
    totalDough,
    style,
    flourTotal,
    starchTotal,
    flourPercent: Math.round((flourTotal / baseTotal) * 100),
    starchPercent: 100 - Math.round((flourTotal / baseTotal) * 100),
    inBand:
      flourTotal / baseTotal >= band.min - 0.005 &&
      flourTotal / baseTotal <= band.max + 0.005,
    bandLabel,
    onStyleTarget: Math.abs(flourTotal / baseTotal - styleFlourShare) < 0.005,
    unimix: unimixWeight,
    weighed,
    flourBreakdown,
    starchBreakdown,
    psyllium: {
      total: psylliumTotal,
      fromMix: psylliumFromMix,
      added: psylliumAdded,
      percent: Math.round(psylliumShare * 1000) / 10,
    },
    hydration: Math.round(hydration * 1000) / 10,
    // `total` is in water equivalents; the streams are what gets poured, so for
    // the enriched bun the tangzhong and remainder are grams of milk, `egg` is
    // grams of whole egg out of the shell and `eggCount` the number of eggs.
    water: {
      total: waterTotal,
      liquid: enriched ? 'milk' : 'water',
      tangzhong: pouredTangzhong,
      egg,
      eggCount,
      psylliumGel: amountOf(waterStreams, 'psylliumGel'),
      remainder: pouredRemainder,
      gelRatio,
    },
    tangzhong: tangzhongActive
      ? {
          flour: tangzhongFlour,
          flourTotal: tangzhongFlourTotal,
          water: pouredTangzhong,
          percent: tangzhongPercent,
        }
      : null,
    bambooFiber,
    additions,
    relaxedCaps,
    flags: {
      potatoAtCap: potatoAtCap && !relaxedCaps.some((entry) => entry.key === 'potato'),
      milletCapped: milletShare >= FLOUR_CAPS.millet - 0.005,
      brownRiceRest: brownRiceShare > 0.4,
    },
    dryYeast: roundTenth(additions.freshYeast / DRY_YEAST_DIVISOR),
    notes: notes.slice(0, 4),
  };
}

const FLOUR_INGREDIENT_KEYS = {
  sorghum: 'ingredients.sorghumFlour',
  brownRice: 'ingredients.brownRiceFlour',
  millet: 'ingredients.milletFlour',
  chickpea: 'ingredients.chickpeaFlour',
};

const STARCH_INGREDIENT_KEYS = {
  potato: 'ingredients.potatoStarch',
  tapioca: 'ingredients.tapiocaStarch',
  corn: 'ingredients.cornStarch',
};

export const FLOUR_MIX_INGREDIENT_KEYS = {
  unimix: 'ingredients.sorghumUnimix',
  sorghum: FLOUR_INGREDIENT_KEYS.sorghum,
  brownRice: FLOUR_INGREDIENT_KEYS.brownRice,
  millet: FLOUR_INGREDIENT_KEYS.millet,
  chickpea: FLOUR_INGREDIENT_KEYS.chickpea,
  potato: STARCH_INGREDIENT_KEYS.potato,
  tapioca: STARCH_INGREDIENT_KEYS.tapioca,
  corn: STARCH_INGREDIENT_KEYS.corn,
  psylliumHusk: 'ingredients.psylliumHusk',
  bambooFiber: 'ingredients.bambooFiber',
  water: 'ingredients.water',
  milk: 'ingredients.milk',
  egg: 'ingredients.egg',
  oil: 'ingredients.oil',
  salt: 'ingredients.salt',
  honey: 'ingredients.honey',
  sugar: 'ingredients.sugar',
  freshYeast: 'ingredients.freshYeast',
  vinegar: 'ingredients.ciderVinegar',
};

function relatedNote(notes, key) {
  return notes.some((note) => note.key === key);
}
