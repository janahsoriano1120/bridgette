// Ingredient glossary for Label Reader.
// "what" is a plain description of what the ingredient is and why it is used.
// "claim" and "source" are published findings with their source. They stay hidden until
// the entry is marked reviewed: true, after David has checked the wording against the source.
// Never write a claim in your own words. Quote the source at its real strength.

export type Entry = { match: RegExp; name: string; kind: string; what: string; claim?: string; source?: string; url?: string; reviewed?: boolean }

export const SHOW_UNREVIEWED_CLAIMS = false

export const GLOSSARY: Entry[] = [
  { match: /enriched flour|wheat flour|flour/i, name: 'Enriched flour', kind: 'flour', what: 'Wheat flour with vitamins and iron added back after milling. It is made from wheat.' },
  { match: /\bsugar\b|cane sugar|sucrose/i, name: 'Sugar', kind: 'sweetener', what: 'Table sugar. It counts toward the sugar total on the label.' },
  { match: /high fructose corn syrup|corn syrup|glucose syrup|glucose-fructose/i, name: 'Corn syrup', kind: 'sweetener', what: 'A liquid sweetener made from corn starch. It counts toward the sugar total on the label.' },
  { match: /palm (kernel )?oil|palm and\/or|palm olein/i, name: 'Palm oil', kind: 'oil', what: 'A vegetable oil used for texture and shelf life. It is higher in saturated fat than most other vegetable oils.' },
  { match: /canola|rapeseed/i, name: 'Canola oil', kind: 'oil', what: 'A vegetable oil made from rapeseed. It is mostly unsaturated fat and has less saturated fat than palm oil.' },
  { match: /soybean oil|soya oil|vegetable oil/i, name: 'Vegetable oil', kind: 'oil', what: 'Oil used as packing liquid or for texture. Soybean oil is made from soybeans.' },
  { match: /coconut oil/i, name: 'Coconut oil', kind: 'oil', what: 'An oil pressed from coconut. It is high in saturated fat.' },
  { match: /cocoa.*alkali|dutch/i, name: 'Cocoa (processed with alkali)', kind: 'flavor', what: 'Cocoa treated to make it darker and milder in taste.' },
  { match: /cocoa|cacao/i, name: 'Cocoa', kind: 'flavor', what: 'Ground cocoa beans, used for chocolate flavor and color.' },
  { match: /baking soda|sodium bicarbonate/i, name: 'Baking soda', kind: 'leavening', what: 'Helps baked foods rise. It contains sodium.' },
  { match: /calcium phosphate/i, name: 'Calcium phosphate', kind: 'leavening', what: 'Helps baked foods rise and keeps dry mixes from clumping.' },
  { match: /leavening/i, name: 'Leavening', kind: 'leavening', what: 'Ingredients that help baked foods rise.' },
  { match: /corn ?starch|cornstarch|maize starch/i, name: 'Cornstarch', kind: 'thickener', what: 'A starch from corn, used to thicken and bind.' },
  { match: /xanthan/i, name: 'Xanthan gum', kind: 'thickener', what: 'A thickener made by fermenting sugars. It keeps sauces smooth and evenly mixed.' },
  { match: /guar gum/i, name: 'Guar gum', kind: 'thickener', what: 'A thickener made from guar beans.' },
  { match: /carrageenan/i, name: 'Carrageenan', kind: 'thickener', what: 'A thickener made from red seaweed.' },
  { match: /\bsalt\b|sodium chloride/i, name: 'Salt', kind: 'seasoning', what: 'Table salt, for flavor and preservation. It is the main source of sodium.' },
  { match: /soy lecithin|lecithin/i, name: 'Soy lecithin', kind: 'emulsifier', what: 'An emulsifier made from soybeans. It keeps oil and water mixed. It is also a soy allergen.' },
  { match: /vanillin/i, name: 'Vanillin', kind: 'flavor', what: 'The main flavor of vanilla, made in a lab when listed as artificial.' },
  { match: /artificial flavo/i, name: 'Artificial flavors', kind: 'flavor', what: 'Man-made flavorings. The label names the flavor they copy.' },
  { match: /natural flavo/i, name: 'Natural flavors', kind: 'flavor', what: 'Flavorings taken from plants or animals. The label does not list which ones.' },
  { match: /whey/i, name: 'Whey powder', kind: 'dairy', what: 'Dried milk protein left over from making cheese. It is made from milk.' },
  { match: /milk powder|skim milk|milk solids|\bmilk\b/i, name: 'Milk', kind: 'dairy', what: 'Dairy milk or a dried form of it. It is a milk allergen.' },
  { match: /\begg/i, name: 'Egg', kind: 'protein', what: 'Eggs or egg powder, used for structure and richness. It is an egg allergen.' },
  { match: /tuna|sardine|mackerel|bangus|fish/i, name: 'Fish', kind: 'protein', what: 'The fish named on the label. It is a fish allergen.' },
  { match: /monosodium glutamate|\bMSG\b|\b621\b/i, name: 'Monosodium glutamate (MSG)', kind: 'flavor enhancer', what: 'A flavor enhancer that gives a savory taste. It contains sodium.' },
  { match: /sodium benzoate|\b211\b/i, name: 'Sodium benzoate (INS 211)', kind: 'preservative', what: 'A preservative that keeps food from spoiling.' },
  { match: /potassium sorbate|\b202\b/i, name: 'Potassium sorbate (INS 202)', kind: 'preservative', what: 'A preservative that slows mold and yeast.' },
  { match: /sodium nitrite|\b250\b/i, name: 'Sodium nitrite (INS 250)', kind: 'preservative', what: 'A curing agent used in processed meat. It keeps the pink color and slows spoilage.' },
  { match: /citric acid|\b330\b/i, name: 'Citric acid (INS 330)', kind: 'acidity regulator', what: 'An acid found in citrus fruit, used for sour taste and to keep food fresh.' },
  { match: /ascorbic acid|vitamin c/i, name: 'Ascorbic acid', kind: 'vitamin', what: 'Vitamin C. It is also used to keep food from browning.' },
  { match: /aspartame|\b951\b/i, name: 'Aspartame (INS 951)', kind: 'sweetener', what: 'A low-calorie sweetener used in place of sugar. Labels carry a note for people with phenylketonuria.', claim: 'The WHO (IARC, 2023) classed aspartame as possibly able to cause cancer, its weakest warning level. JECFA kept its acceptable daily intake at up to 40 mg per kg of body weight.', source: 'WHO, IARC and JECFA, 2023', reviewed: false },
  { match: /sucralose|\b955\b/i, name: 'Sucralose (INS 955)', kind: 'sweetener', what: 'A low-calorie sweetener used in place of sugar.' },
  { match: /acesulfame|\b950\b/i, name: 'Acesulfame potassium (INS 950)', kind: 'sweetener', what: 'A low-calorie sweetener used in place of sugar.' },
  { match: /stevia|steviol/i, name: 'Stevia (steviol glycosides)', kind: 'sweetener', what: 'A low-calorie sweetener taken from the stevia plant.' },
  { match: /caramel color/i, name: 'Caramel color', kind: 'color', what: 'A brown coloring made by heating sugars.' },
  { match: /tartrazine|\b102\b|yellow 5/i, name: 'Tartrazine (INS 102)', kind: 'color', what: 'A yellow food coloring.' },
  { match: /annatto|\b160b\b/i, name: 'Annatto', kind: 'color', what: 'An orange-yellow coloring taken from the annatto seed.' },
  { match: /garlic/i, name: 'Garlic', kind: 'seasoning', what: 'Garlic, for flavor.' },
  { match: /ginger/i, name: 'Ginger', kind: 'seasoning', what: 'Ginger, for flavor.' },
  { match: /onion/i, name: 'Onion', kind: 'seasoning', what: 'Onion, for flavor.' },
  { match: /cinnamon/i, name: 'Cinnamon', kind: 'seasoning', what: 'A spice from tree bark, for flavor.' },
  { match: /chili|chilli|pepper/i, name: 'Chili or pepper', kind: 'seasoning', what: 'Spice for heat and flavor.' },
  { match: /seasoning/i, name: 'Seasonings', kind: 'seasoning', what: 'Spices and flavorings. The ingredients inside are listed in brackets.' },
  { match: /thickener/i, name: 'Thickeners', kind: 'thickener', what: 'Ingredients that make a sauce or filling thicker.' },
  { match: /niacin|thiamine|riboflavin|folic acid|reduced iron|vitamin|ferrous|zinc/i, name: 'Added vitamins and minerals', kind: 'vitamin', what: 'Vitamins and minerals added to the food, listed on the label as fortification.' },
  { match: /\bwater\b/i, name: 'Water', kind: 'liquid', what: 'Water, used as the packing liquid or to make the mix.' },
  { match: /tuna flakes|shredded tuna/i, name: 'Tuna flakes', kind: 'protein', what: 'Flaked tuna. It is fish.' },
]

export type Explained = { raw: string; entry: Entry | null }

export function explain(ingredients: string[]): Explained[] {
  return ingredients.map((raw) => {
    const text = raw.replace(/\(.*?\)|\{.*?\}/g, ' ')
    const entry = GLOSSARY.find((g) => g.match.test(raw) || g.match.test(text)) || null
    return { raw, entry }
  })
}


// Flags: published guidance from health bodies, shown with the source. We report what the source says.
// We only flag what the sources support. Review the wording with David before testers see it.
export const FLAGS_ON = true

export type FlagRule = { group: string; level: 'limit' | 'watch'; title: string; match: RegExp; text: string; source: string }

export const FLAG_RULES: FlagRule[] = [
  { group: 'sugar', level: 'limit', title: 'Added sugars', match: /\bsugars?\b|sucrose|glucose|fructose|dextrose|maltose|syrup|molasses|cane juice|\bhoney\b|agave|invert|juice concentrate|muscovado|panutsa|panocha|malt extract/i, text: 'The WHO suggests keeping added sugars under 10% of daily calories, and under 5% for extra benefit.', source: 'WHO guideline on sugars intake, 2015' },
  { group: 'satfat', level: 'limit', title: 'High in saturated fat', match: /palm (kernel )?(oil|olein|stearin)|palm and\/or|coconut oil|\bbutter\b|\blard\b|tallow|\bghee\b/i, text: 'The WHO suggests keeping saturated fat under 10% of daily calories.', source: 'WHO guideline on saturated fat and trans fat, 2023' },
  { group: 'trans', level: 'limit', title: 'Trans fat', match: /hydrogenated/i, text: 'The WHO calls for industrially produced trans fat to be removed from the food supply.', source: 'WHO, 2018 and 2023' },
  { group: 'nss', level: 'watch', title: 'Non-sugar sweeteners', match: /aspartame|sucralose|acesulfame|saccharin|advantame|neotame|cyclamate|stevia|steviol/i, text: 'The WHO suggests not using non-sugar sweeteners to control body weight or lower disease risk.', source: 'WHO guideline on non-sugar sweeteners, 2023' },
  { group: 'nitrite', level: 'watch', title: 'Cured with nitrite', match: /nitrite/i, text: 'The WHO cancer agency (IARC) classes processed meat as a cause of cancer. Nitrite is used to cure it.', source: 'IARC Monographs, 2015' },
]

export type Flag = { group: string; level: 'limit' | 'watch'; title: string; found: string[]; text: string; source: string }

export function flagsFor(ingredients: string[]): Flag[] {
  const out: Flag[] = []
  for (const r of FLAG_RULES) {
    const found = ingredients.filter((i) => r.match.test(i.replace(/\(.*?\)|\{.*?\}/g, ' ')) || r.match.test(i))
    if (found.length) out.push({ group: r.group, level: r.level, title: r.title, found: found.map((f) => f.replace(/\s+/g, ' ').trim()), text: r.text, source: r.source })
  }
  return out.sort((a, b) => (a.level === b.level ? 0 : a.level === 'limit' ? -1 : 1))
}
