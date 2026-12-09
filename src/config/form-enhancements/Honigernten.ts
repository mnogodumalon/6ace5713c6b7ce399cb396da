// Auto-generated. Per-entity form-enhancements config for "Honigernten".
// Written by the backend form polish (app/services/form_polish.py) from the
// generator's manifest; scripts/parse-formulas.mjs expands the formula strings.
// Schema: see ./types.ts.

import type { FormEnhancements } from './types';

export const formEnhancements: FormEnhancements = {
  fieldOrder: ["volk", {"row": ["honigsorte", "erntedatum"], "cols": "1fr 1fr"}, {"row": ["menge_kg", "wassergehalt"], "cols": "1fr 1fr"}, {"row": ["anzahl_glaeser", "charge"], "cols": "1fr 1fr"}, "bemerkungen"],
  defaults: {
    'erntedatum': { kind: 'today' },
  },
  computed: {},
  numberFields: {
    'wassergehalt': { max: 100 },
  },
};

export const computedDeps: Record<string, string[]> = {};
export const computedApplookupRefs: Record<string, {lookupKey: string}[]> = {};
