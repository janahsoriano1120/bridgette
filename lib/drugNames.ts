// Common generic medicine names, used to fix spelling when someone types a medicine allergy.
export const GENERICS = [
  'paracetamol','acetaminophen','ibuprofen','aspirin','mefenamic acid','naproxen','diclofenac','celecoxib','etoricoxib','ketorolac','tramadol','morphine','codeine',
  'amoxicillin','amoxicillin-clavulanate','penicillin','ampicillin','cloxacillin','dicloxacillin','cefalexin','cefuroxime','cefixime','ceftriaxone','cefazolin','cefaclor','cefradoxil',
  'azithromycin','clarithromycin','erythromycin','doxycycline','tetracycline','ciprofloxacin','levofloxacin','moxifloxacin','metronidazole','clindamycin','gentamicin','amikacin',
  'sulfamethoxazole-trimethoprim','co-trimoxazole','nitrofurantoin','fluconazole','ketoconazole','nystatin','acyclovir','oseltamivir','ivermectin','albendazole','mebendazole',
  'cetirizine','loratadine','levocetirizine','fexofenadine','chlorphenamine','diphenhydramine','montelukast','salbutamol','prednisone','prednisolone','dexamethasone','hydrocortisone','methylprednisolone',
  'omeprazole','esomeprazole','pantoprazole','lansoprazole','ranitidine','famotidine','domperidone','metoclopramide','ondansetron','loperamide','simethicone','hyoscine',
  'metformin','gliclazide','glimepiride','insulin','sitagliptin','atorvastatin','simvastatin','rosuvastatin','amlodipine','losartan','valsartan','telmisartan','enalapril','lisinopril','captopril',
  'metoprolol','atenolol','bisoprolol','carvedilol','furosemide','hydrochlorothiazide','spironolactone','clopidogrel','warfarin','allopurinol','colchicine','levothyroxine',
  'lidocaine','bupivacaine','tetanus toxoid','sertraline','fluoxetine','escitalopram','alprazolam','diazepam','phenytoin','carbamazepine','levetiracetam','folic acid','ferrous sulfate','vitamin c',
]
export const BRANDS: Record<string, string> = {
  biogesic: 'paracetamol', tempra: 'paracetamol', calpol: 'paracetamol', panadol: 'paracetamol',
  advil: 'ibuprofen', medicol: 'ibuprofen', dolan: 'ibuprofen',
  dolfenal: 'mefenamic acid', ponstan: 'mefenamic acid',
  amoxil: 'amoxicillin', augmentin: 'amoxicillin-clavulanate', bactrim: 'sulfamethoxazole-trimethoprim',
  zyrtec: 'cetirizine', claritin: 'loratadine', lipitor: 'atorvastatin', norvasc: 'amlodipine', cozaar: 'losartan', glucophage: 'metformin',
  voltaren: 'diclofenac', celebrex: 'celecoxib', zithromax: 'azithromycin', cipro: 'ciprofloxacin', losec: 'omeprazole',
}

function dist(a: string, b: string): number {
  const m = a.length, n = b.length
  const d: number[] = Array.from({ length: n + 1 }, (_, j) => j)
  for (let i = 1; i <= m; i++) {
    let prev = d[0]; d[0] = i
    for (let j = 1; j <= n; j++) {
      const t = d[j]
      d[j] = Math.min(d[j] + 1, d[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1))
      prev = t
    }
  }
  return d[n]
}

export type DrugFix = { kind: 'exact' | 'brand' | 'close' | 'none'; name?: string }

// What the typed word most likely means. 'exact' means it is already a correct generic name.
export function checkDrug(input: string): DrugFix {
  const v = input.trim().toLowerCase().replace(/\s+/g, ' ')
  if (!v) return { kind: 'none' }
  if (GENERICS.includes(v)) return { kind: 'exact', name: v }
  if (BRANDS[v]) return { kind: 'brand', name: BRANDS[v] }
  let best: string | undefined, bd = 99
  for (const g of [...GENERICS, ...Object.keys(BRANDS)]) {
    const x = dist(v, g)
    if (x < bd) { bd = x; best = g }
  }
  const limit = v.length >= 9 ? 3 : v.length >= 5 ? 2 : 1
  if (best && bd <= limit) return { kind: BRANDS[best] ? 'brand' : 'close', name: BRANDS[best] || best }
  return { kind: 'none' }
}

// Live suggestions while typing: names that start with the text, then near misses.
export function suggestDrugs(input: string): string[] {
  const v = input.trim().toLowerCase()
  if (v.length < 2) return []
  const out: string[] = []
  for (const g of GENERICS) if (g.startsWith(v) && g !== v) out.push(g)
  for (const b of Object.keys(BRANDS)) if (b.startsWith(v)) out.push(BRANDS[b])
  if (out.length < 3) { const f = checkDrug(v); if (f.name && f.kind !== 'exact') out.push(f.name) }
  return Array.from(new Set(out)).slice(0, 4)
}
