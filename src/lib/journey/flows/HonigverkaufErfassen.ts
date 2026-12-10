/**
 * useHonigverkaufErfassenFlow — the plumbing of the flow « Honigverkauf erfassen », generated from the plan.
 *
 * Writes `honigverkaeufe`: asks `ernte`, `anzahl`, `bezahlt`, `bemerkungen`, `preis_gesamt`, `gebindegroesse`, `kaeufer_vorname`, `kaeufer_nachname`; sets `verkaufsdatum` itself.
 * The hook OWNS: the form(s) with exactly these fields and the plan's required
 * ingredients, one record search per picked field (columns and filter from
 * the plan), and the submit plan with its fixed and derived values. A page
 * that only calls `flow.submit.run()` cannot write a field the plan does not
 * know — there is no way to spell it.
 *
 * YOU decide what a person notices, through the options:
 *   steps     which wizard step asks which field (default: one step per pick,
 *             then one for the typed fields, then "Prüfen" = step 3)
 *   items     how a search hit is displayed per pick (title, subtitle, status …)
 *   initial   prefills for typed fields
 *   messages  the sentence for an empty required field, per field
 *
 *   const flow = useHonigverkaufErfassenFlow({
 *     steps: { ernte: 1, anzahl: 2, bezahlt: 2, bemerkungen: 2, preis_gesamt: 2, gebindegroesse: 2, kaeufer_vorname: 2, kaeufer_nachname: 2 },
 *     items: { ernte: r => ({ id: r.id, title: fieldText(r, 'charge') }) },
 *   });
 *   <IntentWizardShell forms={flow.forms} draftKey={flow.draftKey} …>
 *     <EntitySelectStep {...flow.picks.ernte.select} {...flow.pick('ernte')} />
 *     <Bound form={flow.forms.honigverkaeufe} name="anzahl" />
 *     <Bound form={flow.forms.honigverkaeufe} name="bezahlt" />
 *     <Bound form={flow.forms.honigverkaeufe} name="bemerkungen" />
 *     <Bound form={flow.forms.honigverkaeufe} name="preis_gesamt" />
 *     <Bound form={flow.forms.honigverkaeufe} name="gebindegroesse" />
 *     <Bound form={flow.forms.honigverkaeufe} name="kaeufer_vorname" />
 *     <Bound form={flow.forms.honigverkaeufe} name="kaeufer_nachname" />
 *     <StepNav onNext={() => flow.validateStep(n)} />
 *     {!flow.submit.done && <SummaryStep forms={flow.formList} submit={flow.submit} />}
 *     {flow.submit.result && <SuccessStep result={flow.submit.result} forms={flow.formList} submit={flow.submit} />}
 *   </IntentWizardShell>
 */
import { useEffect, useRef, useState } from 'react';
import { readJourneyExtra, writeJourneyExtra } from '@/lib/journey/draft';
import { DOOR_PARENTS, nounOne } from '@/config/plan';
import { syncDoorsAfterWrite } from '@/lib/publicDoors';
import {
  useStepForm, useJourneySubmit, useRecordSearch,
  fieldText, fieldLookup, fieldLookups, fieldNumber, fieldDate, fieldRef,
  todayIso, nowIso, isEmptyValue, policyFixedValue, withPickPolicy, usePolicyVersion,  type StepForm, type JourneyRecord, type RefContext, type SelectItemLike, type FormValues, type PlanStep, type PlanContext,} from '@/lib/journey';
import { servicePort } from '@/services/journeyPort';
import { readOnly } from '@/lib/journey/port';
import { pickHint, whereSentence, type PickWhere } from '@/lib/journey/policy';
import { labelOf, optionsOf, type EntityKey } from '@/lib/journey/rules';
import { entityLabel } from '@/lib/journey/rules';

export type HonigverkaufErfassenFieldKey = 'anzahl' | 'bemerkungen' | 'bezahlt' | 'ernte' | 'gebindegroesse' | 'kaeufer_nachname' | 'kaeufer_vorname' | 'preis_gesamt';

export interface HonigverkaufErfassenForms {
  honigverkaeufe: StepForm<'honigverkaeufe'>;
}

// Alias so the option generics stay readable.
type Key = HonigverkaufErfassenFieldKey;

export interface HonigverkaufErfassenFlowOptions {
  /** field → wizard step that asks it; drives „Ändern“ links and answer chips. */
  steps?: Partial<Record<Key, number>>;
  initial?: Partial<Record<Key, unknown>>;
  messages?: Partial<Record<Key, string>>;
  /** How a search hit reads — the card's title/subtitle/status per pick. */
  items?: {
    ernte?: (record: JourneyRecord, ctx: RefContext) => SelectItemLike;
  };
  /** A page-side narrowing per pick, on top of the plan's filter (J-3): the
   *  questions of the picked event, the open ones — `r => fieldRef(r, 'veranstaltung') === eventId`. */
  where?: {
    ernte?: (record: JourneyRecord) => boolean;
  };
  /** The plan's checks BEFORE the write (custom-block spec, step 2: they had no way into the send — the page may
   *  not call useJourneySubmit next to its hook): fresh reads, the sentence that refuses, or null. */
  check?: (ctx: PlanContext) => Promise<string | null | undefined> | string | null | undefined;
}

const DEFAULT_STEPS: Record<string, number> = {"anzahl": 2, "bemerkungen": 2, "bezahlt": 2, "ernte": 1, "gebindegroesse": 2, "kaeufer_nachname": 2, "kaeufer_vorname": 2, "preis_gesamt": 2};
/** The door a page of this flow reads through — one stable object, no write on it. */
const flowReadPort = readOnly(servicePort);

export const HONIGVERKAUFERFASSEN_REVIEW_STEP = 3;

function fromPick<T>(pick: { recordOf(id: string): JourneyRecord | undefined }, form: StepForm, field: string, read: (r: JourneyRecord) => T): T | undefined {
  const id = form.get(field);
  const rec = typeof id === 'string' && id ? pick.recordOf(id) : undefined;
  return rec ? read(rec) : undefined;
}
// local calendar day — the ISO-string of a Date is UTC and flips the date in the evening (J-7)
function isoDaysFromToday(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

// Returns T, not Partial<T>: a Record's index signature is already "maybe
// absent", and Partial<Record<string, string>> does not assign to the
// Record<string, string> useStepForm wants (tsc, live 23.09.2026 — eight
// errors, one per hook, caught only in the sandbox build).
function only<T extends Record<string, unknown>>(obj: T | undefined, keys: string[]): T | undefined {
  if (!obj) return undefined;
  const out: Record<string, unknown> = {};
  for (const k of keys) if (k in obj) out[k] = obj[k];
  return out as T;
}

function hasValues(form: StepForm): boolean {
  return form.keys.some(k => !isEmptyValue(form.values[k]));
}

export function useHonigverkaufErfassenFlow(options: HonigverkaufErfassenFlowOptions = {}) {
  const steps = { ...DEFAULT_STEPS, ...(options.steps ?? {}) } as Record<string, number>;
  const honigverkaeufe = useStepForm('honigverkaeufe', {
    fields: ["ernte", "anzahl", "bezahlt", "bemerkungen", "preis_gesamt", "gebindegroesse", "kaeufer_vorname", "kaeufer_nachname"],
    steps: only(steps, ["ernte", "anzahl", "bezahlt", "bemerkungen", "preis_gesamt", "gebindegroesse", "kaeufer_vorname", "kaeufer_nachname"]) as Record<string, number>,
    // the plan builds a value from these — required here, whatever the app's base view says
    required: { anzahl: true, gebindegroesse: true },
    initial: only(options.initial as FormValues | undefined, ["ernte", "anzahl", "bezahlt", "bemerkungen", "preis_gesamt", "gebindegroesse", "kaeufer_vorname", "kaeufer_nachname"]),
    messages: only(options.messages as Record<string, string> | undefined, ["ernte", "anzahl", "bezahlt", "bemerkungen", "preis_gesamt", "gebindegroesse", "kaeufer_vorname", "kaeufer_nachname"]),
  });
  const forms: HonigverkaufErfassenForms = { honigverkaeufe };
  // the editor of a list is not a record of its own: the review and the success
  // page read the entries (PlanStep.review), never the half-filled editor
  const formList: StepForm[] = [honigverkaeufe];
  // The owner's rules after the build (intent-policies.json): a fixed value
  // for a field this flow sets itself, a narrower or wider pick — read at
  // render time, so a change works on the running application.
  usePolicyVersion();
  const searches = {
    ernte: useRecordSearch(servicePort, 'honigernten', withPickPolicy('ernte', {
      searchFields: ["charge"] as never,
      where: options.where?.ernte,
      toItem: options.items?.ernte as never,
      claim: 'honigverkaeufe.ernte',
    })),
  };
  // Whether a pick offers „Neu anlegen“ is the plan's call: off for the record
  // this flow changes, for multi picks, for a catalogue entity and for an
  // entity with its own flow. The page spreads `.select` and writes no `create=`.
  // what the person sees under the search field: the rule that narrows the
  // pick (the owner's, else the plan's) — and the link that changes it
  const hintFor = (key: string, entity: EntityKey, planned: PickWhere | null) => pickHint(key, planned,
    w => whereSentence(w, f => labelOf(entity, f), (f, v) => optionsOf(entity, f).find(o => o.key === String(v))?.label ?? String(v)),
    `#/verwaltung/anwendung?line=intent:honigverkauf-erfassen:read:${entity}`);
  const picks = {
    ernte: { ...searches.ernte, select: { ...searches.ernte.select, create: false as boolean, hint: hintFor('ernte', 'honigernten', null as PickWhere | null) } },
  };

  const plan: PlanStep[] = [
    {
      key: 'honigverkaeufe', entity: 'honigverkaeufe', form: honigverkaeufe, label: nounOne('honigverkaeufe', entityLabel('honigverkaeufe')), primary: true,
      values: (): FormValues => ({
        verkaufsdatum: policyFixedValue('honigverkaeufe', 'verkaufsdatum') ?? todayIso(),
      }),
    },
  ];

  const submit = useJourneySubmit(servicePort, plan, { draftKey: 'honigverkauf-erfassen', ...(options.check ? { check: options.check } : {}), onSuccess: (r) => {
    // EF-51: a created or changed parent record keeps its pair of doors in step (made, closed, reopened)
    for (const [k, rec] of Object.entries(r.records)) {
      const ent = plan.find(s => s.key === k)?.entity;
      if (ent && Object.values(DOOR_PARENTS).some(d => d.entity === ent)) void syncDoorsAfterWrite(ent, rec.id, rec.fields);
    }
  } });

  // A typed field the plan prefills from the picked record (`user:from_pick`),
  // still the person's to change: filled once, only while empty (PV-12)
  const prefillFrom = (pickKey: string, rec: JourneyRecord) => {
    void pickKey; void rec;
  };

  // Opened with `?<field>=<value>` for a field this flow asks — a dashboard
  // link that pre-picks the event, a form that hands the question on (J-2):
  // a typed field takes the value while it is empty (a draft wins), a pick
  // loads the record, takes it into the pick and selects it WITH its name.
  // `initial` with a bare record id gets its name the same way.
  const [linkedParams] = useState(() => new URLSearchParams(window.location.hash.split('?')[1] ?? ''));
  useEffect(() => {
    let on = true;
    const coerce = (form: StepForm, key: string, raw: string): unknown => {
      const kind = form.rules[key]?.kind;
      if (kind === 'number') { const n = Number(raw); return Number.isFinite(n) ? n : raw; }
      if (kind === 'bool') return raw === 'true' || raw === '1' || raw === 'ja';
      return raw;
    };
    { const v = linkedParams.get('anzahl'); if (v !== null && isEmptyValue(honigverkaeufe.get('anzahl'))) (honigverkaeufe.set as (k: string, v: unknown) => void)('anzahl', coerce(honigverkaeufe, 'anzahl', v)); }
    { const v = linkedParams.get('bezahlt'); if (v !== null && isEmptyValue(honigverkaeufe.get('bezahlt'))) (honigverkaeufe.set as (k: string, v: unknown) => void)('bezahlt', coerce(honigverkaeufe, 'bezahlt', v)); }
    { const v = linkedParams.get('bemerkungen'); if (v !== null && isEmptyValue(honigverkaeufe.get('bemerkungen'))) (honigverkaeufe.set as (k: string, v: unknown) => void)('bemerkungen', coerce(honigverkaeufe, 'bemerkungen', v)); }
    { const v = linkedParams.get('preis_gesamt'); if (v !== null && isEmptyValue(honigverkaeufe.get('preis_gesamt'))) (honigverkaeufe.set as (k: string, v: unknown) => void)('preis_gesamt', coerce(honigverkaeufe, 'preis_gesamt', v)); }
    { const v = linkedParams.get('gebindegroesse'); if (v !== null && isEmptyValue(honigverkaeufe.get('gebindegroesse'))) (honigverkaeufe.set as (k: string, v: unknown) => void)('gebindegroesse', coerce(honigverkaeufe, 'gebindegroesse', v)); }
    { const v = linkedParams.get('kaeufer_vorname'); if (v !== null && isEmptyValue(honigverkaeufe.get('kaeufer_vorname'))) (honigverkaeufe.set as (k: string, v: unknown) => void)('kaeufer_vorname', coerce(honigverkaeufe, 'kaeufer_vorname', v)); }
    { const v = linkedParams.get('kaeufer_nachname'); if (v !== null && isEmptyValue(honigverkaeufe.get('kaeufer_nachname'))) (honigverkaeufe.set as (k: string, v: unknown) => void)('kaeufer_nachname', coerce(honigverkaeufe, 'kaeufer_nachname', v)); }
    {
      const cur = forms.honigverkaeufe.get('ernte');
      const fromLink = linkedParams.get('ernte');
      const unnamed = typeof cur === 'string' && cur !== '' && !forms.honigverkaeufe.labels[cur] ? cur : null;
      const id = fromLink && isEmptyValue(cur) ? fromLink : unnamed;
      if (id) void servicePort.get('honigernten', id).then(rec => {
        if (!on || !rec) return;
        picks.ernte.adopt(rec);
        const name = picks.ernte.labelOf(rec.id) ?? rec.id;
        (forms.honigverkaeufe.set as (k: string, v: unknown, l?: string) => void)('ernte', rec.id, name);
        prefillFrom('ernte', rec);
      }).catch(() => undefined);
    }
    return () => { on = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per link
  }, []);

  /** Props for a single-record pick step: {...flow.picks.x.select} {...flow.pick('x')} */
  const pick = (field: HonigverkaufErfassenFieldKey) => {
    const owner = formList.find(f => f.keys.includes(field)) ?? formList[0];
    const search = (picks as Record<string, { labelOf(id: string): string | undefined; recordOf?(id: string): JourneyRecord | undefined }>)[field];
    return {
      selectedId: (typeof owner.get(field) === 'string' ? (owner.get(field) as string) : null) || null,
      // `field as never` collapsed the conditional SetArgs<E, never> to never and
      // no argument was assignable any more (tsc, live 23.09.2026); widen `set`
      // itself instead — the label stays a required third argument.
      onSelect: (id: string) => {
        (owner.set as (k: string, v: unknown, l?: string) => void)(field, id, search?.labelOf(id));
        const rec = search?.recordOf?.(id);
        if (rec) prefillFrom(field, rec);
      },
    };
  };
  /** Props for a multi-record pick step: {...flow.picks.x.select} {...flow.pickMany('x')} */
  const pickMany = (field: HonigverkaufErfassenFieldKey) => {
    const owner = formList.find(f => f.keys.includes(field)) ?? formList[0];
    const search = (picks as Record<string, { labelOf(id: string): string | undefined }>)[field];
    return owner.records(field, id => search?.labelOf(id));
  };
  /** Validate every field the wizard asks in step `n` — for StepNav.onNext. */
  const validateStep = (n: number): boolean =>
    formList.every(f => f.validate(f.keys.filter(k => steps[k] === n)));
  const reset = () => { submit.reset(); formList.forEach(f => f.reset()); };

  return {
    slug: 'honigverkauf-erfassen' as const,
    draftKey: 'honigverkauf-erfassen' as const,    entity: 'honigverkaeufe' as const,
    form: honigverkaeufe,
    forms, formList, picks, submit, steps,    reviewStep: HONIGVERKAUFERFASSEN_REVIEW_STEP,
    pick, pickMany, validateStep, reset,    // the door the hook reads through — for what it does not own: availability
    // (useOccupancy(flow.port, …)), a count (useRecordCount(flow.port, …)). A page
    // importing servicePort next to the hook fails gate 3 (fewo 05.10.2026: the
    // gate taught useOccupancy(servicePort, …) and forbade servicePort at once)
    // READ ONLY (list, count, get): the hook's submit plan is the one way this flow
    // writes — `flow.port.create` / `.update` do not exist, in the type or at runtime.
    port: flowReadPort,
  };
}

export type HonigverkaufErfassenFlow = ReturnType<typeof useHonigverkaufErfassenFlow>;
