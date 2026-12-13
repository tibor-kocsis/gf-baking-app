import {
  calculatePizzaIngredients,
  calculatePizza2Ingredients,
  calculatePizza3Ingredients,
  calculateWaffleIngredients,
  calculatePancakeIngredients,
  calculateCrepeIngredients,
  calculateCheeseStickIngredients,
  CHEESE_STICK_SPOON_UNITS,
  calculatePogacsaIngredients,
  POGACSA_UNITS,
} from '../utils/calculators';

// The recipe catalog: the single source for the catalog screen, navigation and
// cooking steps. A new scaled recipe is a calculator plus an entry here plus its
// translations; no screen needs to change.
//
// Every recipe:
//   id, type ('scaled' | 'flour-mix'), nameKey, descriptionKey, image,
//   initialValue, stepSize         the stepper's start and step
//   featured                       full-width card under the catalog grid
// Scaled recipes also:
//   calculate(count, options)      ingredient amounts, or null for no count
//   options                        settings passed to calculate:
//                                    switch  { key, default, labelKey, onHintKey, offHintKey }
//                                    choice  { key, type: 'choice', default, labelKey,
//                                              choices: [{ key, labelKey, hintKey }],
//                                              multiple } multiple: value is an array of
//                                              choice keys, never empty; a choice may carry
//                                              a literal `label` such as '2%' instead of labelKey
//                                  either may have visibleWhen(options); a choice
//                                  sits in the card of the switch above it
//   howManyKey, unitLabelKey       the stepper's label and suffix
//   summary                        dark summary card: [{ labelKey, key, unit }], unit a token
//                                  from utils/format.js, default grams
//   metaKey                        one line of times under the ingredients title
//   ingredientGroups               [{ key, titleKey, items: [ingredient keys] }]
//   ingredientNamesKey             namespace for names (default 'ingredients')
//   ingredientNames                per-key translation overrides
//   units                          per-key unit tokens (default 'g'), see utils/format.js
//   instructionsKey, stepTitlesKey, notesKey
//   cookingSteps                   [{ instructionIndex, ingredients: [keys], timerSeconds }]
//   variantFor(options)            fields that replace the above for the chosen options

// Pizza dough 2's flours and starches: the chosen flours (the unimix among them) and starches.
// Only the ones the options use have an amount; the rest drop out of the cards.
const PIZZA2_BLEND = [
  'sorghumUnimix',
  'sorghumFlour',
  'brownRiceFlour',
  'milletFlour',
  'tapiocaStarch',
  'potatoStarch',
  'cornStarch',
];

// Cooking steps in instruction order, the index implied by position. Each is
// [ingredients, timerSeconds]; a step with nothing to weigh is `[]`.
const steps = (...list) =>
  list.map(([ingredients = [], timerSeconds], instructionIndex) => ({
    instructionIndex,
    ingredients,
    ...(timerSeconds && { timerSeconds }),
  }));

// The crêpe flours and starches, weighed together in the first step and listed in its card.
const CREPE_DRY = [
  'brownRiceFlour',
  'sorghumFlour',
  'milletFlour',
  'buckwheatFlour',
  'tapiocaStarch',
  'potatoStarch',
  'sugar',
  'salt',
];

// Pizza dough 3's blend, weighed together in the dough step and listed in its card.
const PIZZA3_BLEND = ['buckwheatFlour', 'sorghumFlour', 'cornStarch', 'potatoStarch', 'tapiocaStarch'];

// Cheese sticks: the dry mix and the wet mix are both a step and a card group.
const CHEESE_DRY = [
  'brownRiceFlourFine',
  'sorghumFlour',
  'tapiocaStarch',
  'potatoStarch',
  'psylliumHuskGround',
  'bakingPowder',
  'salt',
];
const CHEESE_WET = ['margarine', 'cottageCheese', 'sourCream', 'gratedCheese'];

// Pogácsa: the cheese stick dough with butter, plus the egg yolk and bamboo options.
const POGACSA_DRY = [...CHEESE_DRY.slice(0, 4), 'bambooFiber', ...CHEESE_DRY.slice(4)];
const POGACSA_WET = ['butter', 'cottageCheese', 'sourCream', 'gratedCheese', 'eggYolk', 'bambooWater'];
const POGACSA_TOP = ['eggWash', 'meltedButter', 'toppingCheese'];

const PIZZA_SUMMARY = [
  { labelKey: 'common.totalDough', key: 'totalWeight' },
  { labelKey: 'common.perPizza', key: 'weightPerPizza' },
];
// The pizza doughs also show their hydration, the baker's first read on a dough.
const PIZZA_DOUGH_SUMMARY = [...PIZZA_SUMMARY, { labelKey: 'common.hydration', key: 'hydrationPercent', unit: '%' }];

export const recipes = [
  {
    id: 'pizza',
    type: 'scaled',
    nameKey: 'recipes.pizza.name',
    image: require('../../assets/recipes/pizza.jpg'), // Unsplash photo, credits in assets/recipes/CREDITS.md
    descriptionKey: 'recipes.pizza.description',
    unitLabelKey: 'recipes.pizza.unitLabel',
    howManyKey: 'recipes.pizza.howMany',
    calculate: (count) => calculatePizzaIngredients(count),
    summary: PIZZA_DOUGH_SUMMARY,
    ingredientNames: { glutenFreeFlour: 'ingredients.universalGfFlour' },
    ingredientGroups: [
      { key: 'flour', titleKey: 'common.flour', items: ['sorghumFlour', 'glutenFreeFlour'] },
      { key: 'wet', titleKey: 'common.wetIngredients', items: ['water', 'oil', 'honey'] },
      { key: 'dry', titleKey: 'common.dryIngredients', items: ['salt', 'yeast'] },
    ],
  },
  {
    // The first pizza without the Miklos universal mix; the original stays as is.
    id: 'pizza-2',
    type: 'scaled',
    nameKey: 'recipes.pizza2.name',
    image: require('../../assets/recipes/pizza-2.jpg'),
    descriptionKey: 'recipes.pizza2.description',
    unitLabelKey: 'recipes.pizza2.unitLabel',
    howManyKey: 'recipes.pizza2.howMany',
    instructionsKey: 'instructions.pizza2',
    notesKey: 'recipes.pizza2.notes',
    calculate: (count, options) => calculatePizza2Ingredients(count, options),
    options: [
      {
        key: 'flour',
        type: 'choice',
        multiple: true,
        default: ['unimix'],
        labelKey: 'recipes.pizza2.flourLabel',
        choices: [
          { key: 'unimix', labelKey: 'recipes.pizza2.flours.unimix', hintKey: 'recipes.pizza2.flourHints.unimix' },
          { key: 'sorghum', labelKey: 'recipes.pizza2.flours.sorghum', hintKey: 'recipes.pizza2.flourHints.sorghum' },
          { key: 'brownRice', labelKey: 'recipes.pizza2.flours.brownRice', hintKey: 'recipes.pizza2.flourHints.brownRice' },
          { key: 'millet', labelKey: 'recipes.pizza2.flours.millet', hintKey: 'recipes.pizza2.flourHints.millet' },
        ],
      },
      {
        // Any of the three; the flour mix's caps split them (calculators/pizza2.js).
        key: 'starch',
        type: 'choice',
        multiple: true,
        default: ['tapioca', 'potato'],
        labelKey: 'recipes.pizza2.starchLabel',
        choices: [
          { key: 'tapioca', labelKey: 'recipes.pizza2.starches.tapioca', hintKey: 'recipes.pizza2.starchHints.tapioca' },
          { key: 'potato', labelKey: 'recipes.pizza2.starches.potato', hintKey: 'recipes.pizza2.starchHints.potato' },
          { key: 'corn', labelKey: 'recipes.pizza2.starches.corn', hintKey: 'recipes.pizza2.starchHints.corn' },
        ],
      },
      {
        key: 'bamboo',
        default: false,
        labelKey: 'recipes.pizza2.bambooLabel',
        onHintKey: 'recipes.pizza2.bambooOnHint',
        offHintKey: 'recipes.pizza2.bambooOffHint',
      },
    ],
    summary: PIZZA_DOUGH_SUMMARY,
    ingredientGroups: [
      { key: 'flour', titleKey: 'common.flour', items: [...PIZZA2_BLEND, 'psylliumHusk', 'bambooFiber'] },
      { key: 'wet', titleKey: 'common.wetIngredients', items: ['waterGel', 'waterYeast', 'oil', 'honey'] },
      { key: 'dry', titleKey: 'common.dryIngredients', items: ['salt', 'freshYeast'] },
    ],
    cookingSteps: steps(
      [['psylliumHusk', 'waterGel']],
      [['freshYeast', 'honey', 'waterYeast']],
      [[...PIZZA2_BLEND, 'bambooFiber', 'salt', 'oil'], 900],
      [], [], [], []
    ),
  },
  {
    // On the principle of Caputo Fioreglut: starch-led, heavy binder, stretched.
    id: 'pizza-3',
    type: 'scaled',
    nameKey: 'recipes.pizza3.name',
    image: require('../../assets/recipes/pizza-3.jpg'),
    descriptionKey: 'recipes.pizza3.description',
    unitLabelKey: 'recipes.pizza3.unitLabel',
    howManyKey: 'recipes.pizza3.howMany',
    instructionsKey: 'instructions.pizza3',
    notesKey: 'recipes.pizza3.notes',
    calculate: (count, options) => calculatePizza3Ingredients(count, options),
    options: [
      {
        key: 'corn',
        default: true,
        labelKey: 'recipes.pizza3.cornLabel',
        onHintKey: 'recipes.pizza3.cornOnHint',
        offHintKey: 'recipes.pizza3.cornOffHint',
      },
    ],
    summary: PIZZA_DOUGH_SUMMARY,
    ingredientGroups: [
      {
        key: 'flour',
        titleKey: 'common.flour',
        items: [...PIZZA3_BLEND, 'psylliumHusk'],
      },
      { key: 'wet', titleKey: 'common.wetIngredients', items: ['waterGel', 'waterYeast', 'oil', 'honey'] },
      { key: 'dry', titleKey: 'common.dryIngredients', items: ['salt', 'freshYeast'] },
    ],
    cookingSteps: steps(
      [['psylliumHusk', 'waterGel']],
      [['freshYeast', 'honey', 'waterYeast']],
      [[...PIZZA3_BLEND, 'salt', 'oil']],
      [[], 1800],
      [], [], []
    ),
  },
  {
    id: 'waffles',
    type: 'scaled',
    nameKey: 'recipes.waffles.name',
    image: require('../../assets/recipes/waffles.jpg'),
    descriptionKey: 'recipes.waffles.description',
    unitLabelKey: 'recipes.waffles.unitLabel',
    howManyKey: 'recipes.waffles.howMany',
    instructionsKey: 'instructions.waffles',
    calculate: (count, options) => calculateWaffleIngredients(count, options),
    options: [
      {
        key: 'starch',
        default: false,
        labelKey: 'recipes.waffles.starchLabel',
        onHintKey: 'recipes.waffles.starchOnHint',
        offHintKey: 'recipes.waffles.starchOffHint',
      },
      {
        key: 'starchType',
        type: 'choice',
        default: 'both',
        labelKey: 'recipes.waffles.starchTypeLabel',
        visibleWhen: (options) => options.starch,
        choices: [
          { key: 'tapioca', labelKey: 'recipes.waffles.starches.tapioca', hintKey: 'recipes.waffles.starchHints.tapioca' },
          { key: 'potato', labelKey: 'recipes.waffles.starches.potato', hintKey: 'recipes.waffles.starchHints.potato' },
          { key: 'both', labelKey: 'recipes.waffles.starches.both', hintKey: 'recipes.waffles.starchHints.both' },
        ],
      },
    ],
    ingredientNames: { flour: 'ingredients.gfFlour' },
    units: { egg: 'count', milk: 'ml', vanilla: 'tsp' },
    ingredientGroups: [
      { key: 'dry', titleKey: 'common.dryIngredients', items: ['flour', 'tapiocaStarch', 'potatoStarch', 'sugar', 'bakingPowder'] },
      { key: 'wet', titleKey: 'common.wetIngredients', items: ['egg', 'milk', 'butter', 'vanilla'] },
    ],
    cookingSteps: steps(
      [['egg']],
      [['butter']],
      [['flour', 'tapiocaStarch', 'potatoStarch', 'milk', 'sugar', 'vanilla', 'bakingPowder']],
      [], [], []
    ),
  },
  {
    id: 'pancakes',
    type: 'scaled',
    nameKey: 'recipes.pancakes.name',
    image: require('../../assets/recipes/pancakes.jpg'),
    descriptionKey: 'recipes.pancakes.description',
    unitLabelKey: 'recipes.pancakes.unitLabel',
    howManyKey: 'recipes.pancakes.howMany',
    instructionsKey: 'instructions.pancakes',
    initialValue: 22,
    stepSize: 1,
    calculate: (count) => calculatePancakeIngredients(count),
    units: { egg: 'count', milk: 'ml' },
    ingredientGroups: [
      { key: 'dry', titleKey: 'common.dryIngredients', items: ['riceFlour', 'potatoStarch', 'tapiocaStarch', 'sugar', 'bakingPowder', 'salt'] },
      { key: 'wet', titleKey: 'common.wetIngredients', items: ['egg', 'butter', 'milk'] },
    ],
    cookingSteps: steps(
      [['egg', 'sugar', 'salt']],
      [['butter', 'milk']],
      [['riceFlour', 'potatoStarch', 'tapiocaStarch', 'bakingPowder']],
      [], [], [], []
    ),
  },
  {
    // Thin Hungarian palacsinta; the stepper is the flour + starch weight.
    id: 'crepes',
    type: 'scaled',
    nameKey: 'recipes.crepes.name',
    image: require('../../assets/recipes/crepes.jpg'),
    descriptionKey: 'recipes.crepes.description',
    unitLabelKey: 'recipes.crepes.unitLabel',
    howManyKey: 'recipes.crepes.howMany',
    instructionsKey: 'instructions.crepes',
    notesKey: 'recipes.crepes.notes',
    initialValue: 200,
    stepSize: 50,
    calculate: (grams, options) => calculateCrepeIngredients(grams, options),
    options: [
      {
        key: 'flour',
        type: 'choice',
        multiple: true,
        default: ['brownRice'],
        labelKey: 'recipes.crepes.flourLabel',
        choices: [
          { key: 'brownRice', labelKey: 'recipes.crepes.flours.brownRice', hintKey: 'recipes.crepes.flourHints.brownRice' },
          { key: 'sorghum', labelKey: 'recipes.crepes.flours.sorghum', hintKey: 'recipes.crepes.flourHints.sorghum' },
          { key: 'millet', labelKey: 'recipes.crepes.flours.millet', hintKey: 'recipes.crepes.flourHints.millet' },
          { key: 'buckwheat', labelKey: 'recipes.crepes.flours.buckwheat', hintKey: 'recipes.crepes.flourHints.buckwheat' },
        ],
      },
    ],
    summary: [
      { labelKey: 'recipes.crepes.totalBatter', key: 'totalBatter', unit: 'ml' },
      { labelKey: 'recipes.crepes.crepeCount', key: 'crepeCount', unit: 'pcs' },
    ],
    units: { egg: 'count', milk: 'ml' },
    ingredientNames: { fat: 'recipes.crepes.fat' },
    ingredientGroups: [
      { key: 'dry', titleKey: 'common.dryIngredients', items: CREPE_DRY },
      { key: 'wet', titleKey: 'common.wetIngredients', items: ['egg', 'milk', 'fat'] },
    ],
    cookingSteps: steps(
      [CREPE_DRY],
      [['egg', 'milk', 'fat']],
      [[], 3600],
      [], []
    ),
  },
  {
    id: 'cheese-sticks',
    type: 'scaled',
    nameKey: 'recipes.cheeseSticks.name',
    image: require('../../assets/recipes/cheese-sticks.jpg'),
    descriptionKey: 'recipes.cheeseSticks.description',
    unitLabelKey: 'recipes.cheeseSticks.unitLabel',
    howManyKey: 'recipes.cheeseSticks.howMany',
    instructionsKey: 'instructions.cheeseSticks',
    stepTitlesKey: 'recipes.cheeseSticks.stepTitles',
    notesKey: 'recipes.cheeseSticks.notes',
    metaKey: 'recipes.cheeseSticks.meta',
    ingredientNamesKey: 'recipes.cheeseSticks.ingredients',
    units: CHEESE_STICK_SPOON_UNITS,
    initialValue: 2, // trays: the base recipe, 250 g cottage cheese
    stepSize: 1,
    calculate: (count) => calculateCheeseStickIngredients(count),
    // The recipe's own groups, in the order it lists them.
    ingredientGroups: [
      {
        key: 'dough',
        titleKey: 'recipes.cheeseSticks.groups.dough',
        items: [...CHEESE_DRY, ...CHEESE_WET],
      },
      { key: 'topping', titleKey: 'recipes.cheeseSticks.groups.topping', items: ['meltedMargarine', 'toppingCheese'] },
    ],
    cookingSteps: steps(
      [CHEESE_DRY],
      [CHEESE_WET],
      [[], 2700],
      [['meltedMargarine', 'toppingCheese']],
      [[], 900],
      [[], 1020],
      [[], 600]
    ),
  },
  {
    id: 'pogacsa',
    type: 'scaled',
    nameKey: 'recipes.pogacsa.name',
    image: require('../../assets/recipes/pogacsa.jpg'),
    descriptionKey: 'recipes.pogacsa.description',
    unitLabelKey: 'recipes.pogacsa.unitLabel',
    howManyKey: 'recipes.pogacsa.howMany',
    instructionsKey: 'instructions.pogacsa',
    stepTitlesKey: 'recipes.pogacsa.stepTitles',
    notesKey: 'recipes.pogacsa.notes',
    metaKey: 'recipes.pogacsa.meta',
    ingredientNamesKey: 'recipes.pogacsa.ingredients',
    units: POGACSA_UNITS,
    initialValue: 2, // trays: the base recipe, 250 g cottage cheese
    stepSize: 1,
    calculate: (count, options) => calculatePogacsaIngredients(count, options),
    options: [
      {
        key: 'egg',
        default: true,
        labelKey: 'recipes.pogacsa.eggLabel',
        onHintKey: 'recipes.pogacsa.eggOnHint',
        offHintKey: 'recipes.pogacsa.eggOffHint',
      },
      {
        key: 'bamboo',
        default: false,
        labelKey: 'recipes.pogacsa.bambooLabel',
        onHintKey: 'recipes.pogacsa.bambooOnHint',
        offHintKey: 'recipes.pogacsa.bambooOffHint',
      },
    ],
    // Without egg the top is brushed with butter, so the brushing step says so.
    variantFor: ({ egg }) => (egg ? {} : { instructionsKey: 'instructions.pogacsaNoEgg' }),
    ingredientGroups: [
      { key: 'dough', titleKey: 'recipes.pogacsa.groups.dough', items: [...POGACSA_DRY, ...POGACSA_WET] },
      { key: 'topping', titleKey: 'recipes.pogacsa.groups.topping', items: POGACSA_TOP },
    ],
    cookingSteps: steps(
      [POGACSA_DRY],
      [POGACSA_WET],
      [[], 2700],
      [],
      [],
      [POGACSA_TOP],
      [[], 900],
      [[], 1200],
      [[], 600]
    ),
  },
  {
    // A calculator rather than a recipe: it solves a flour blend from whatever
    // flours and starches the baker has, so it gets its own screen.
    id: 'flour-mix',
    type: 'flour-mix',
    nameKey: 'recipes.flourMix.name',
    image: require('../../assets/recipes/flour-mix.jpg'),
    descriptionKey: 'recipes.flourMix.description',
    initialValue: 500,
    stepSize: 50,
  },
];

export function findRecipe(recipeId) {
  return recipes.find((recipe) => recipe.id === recipeId) || null;
}
