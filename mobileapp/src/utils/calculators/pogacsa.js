import { BAMBOO_FIBER_WATER_RATIO } from './dough';
import { parseCount, scaleAmounts, roundSpoons, roundWhole, roundingTable } from './scaling';

// Túrós-sajtos pogácsa: the cottage cheese stick dough (cheeseSticks.js, recipes/sajtos-rud.md)
// with butter for the margarine, cut 2 cm thick instead of 6-7 mm strips. The base is
// the same 250 g cottage cheese, two trays of pogácsa.
const POGACSA_BASE_TRAYS = 2;
const POGACSA_BASE = {
  brownRiceFlourFine: 100,
  sorghumFlour: 80,
  tapiocaStarch: 50,
  potatoStarch: 50,
  psylliumHuskGround: 6,
  bakingPowder: 4,
  salt: 3,
  butter: 150, // cold, rubbed in: the cold fat between the folded layers is what flakes
  cottageCheese: 250,
  sourCream: 60,
  gratedCheese: 100,
  toppingCheese: 50,
};

// The egg option: one yolk in the dough for richness and a softer crumb, and one
// whole egg beaten for a shiny, deep golden top. Without it the top gets melted butter.
const EGG_BASE = { eggYolk: 1, eggWash: 1 };
const NO_EGG_BASE = { meltedButter: 1 }; // tablespoons

// The bamboo option: insoluble fibre that holds water, so the pogácsa stays moist
// longer. 2% of the flours and starches, the flour mix's default share, with five
// times its weight in water (dough.js). Not yet tested in this dough.
const BAMBOO_FIBER_SHARE = 0.02;
const BLEND_KEYS = ['brownRiceFlourFine', 'sorghumFlour', 'tapiocaStarch', 'potatoStarch'];

export const POGACSA_UNITS = { eggYolk: 'count', eggWash: 'count', meltedButter: 'tbsp', bambooWater: 'ml' };

// Eggs are whole: never less than one, so a single tray still gets its yolk and wash.
const roundEggs = (raw) => Math.max(1, roundWhole(raw));
const ROUNDING = roundingTable(['eggYolk', 'eggWash'], roundEggs, { meltedButter: roundSpoons });

export function calculatePogacsaIngredients(trays, { egg = true, bamboo = false } = {}) {
  const trayCount = parseCount(trays);
  if (!trayCount) return null;
  const ratio = trayCount / POGACSA_BASE_TRAYS;
  const blend = BLEND_KEYS.reduce((sum, key) => sum + POGACSA_BASE[key], 0);
  const bambooFiber = bamboo ? blend * BAMBOO_FIBER_SHARE : 0;
  const base = {
    ...POGACSA_BASE,
    eggYolk: 0,
    eggWash: 0,
    meltedButter: 0,
    ...(egg ? EGG_BASE : NO_EGG_BASE),
    bambooFiber,
    bambooWater: bambooFiber * BAMBOO_FIBER_WATER_RATIO,
  };
  const scaled = scaleAmounts(base, ratio, ROUNDING);
  // Options that are off stay at zero, so their lines drop out of the cards.
  if (!egg) Object.assign(scaled, { eggYolk: 0, eggWash: 0 });
  if (egg) scaled.meltedButter = 0;
  return { trayCount, ...scaled };
}
