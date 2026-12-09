/**
 * Honig verkaufen — 4-Schritt-Wizard.
 * Steps: 1) Ernte zuordnen (optional) → 2) Verkauf → 3) Käufer → 4) Prüfen & anlegen.
 * Reads: honigernten (Suche, Volksname über ctx.ref). Writes: honigverkaeufe (createHonigverkaeufeEntry, Ernte verknüpft wenn gewählt).
 * Composes: IntentWizardShell, EntitySelectStep, Bound, StepNav, SummaryStep, SuccessStep.
 */
import { useEffect, useState } from 'react';
import { IconX } from '@tabler/icons-react';
import { Button } from '@/components/ui/button';
import { IntentWizardShell, WizardStep } from '@/components/blocks/IntentWizardShell';
import { EntitySelectStep } from '@/components/blocks/EntitySelectStep';
import { Field } from '@/components/blocks/Field';
import { Bound } from '@/components/blocks/Bound';
import { StepNav } from '@/components/blocks/StepNav';
import { SummaryStep } from '@/components/blocks/SummaryStep';
import { SuccessStep } from '@/components/blocks/SuccessStep';
import {
  useStepForm,
  useJourneySubmit,
  useRecordSearch,
  fieldText,
  fieldNumber,
  fieldDate,
  todayIso,
} from '@/lib/journey';
import { servicePort } from '@/services/journeyPort';
import { tx } from '@/i18n';

// kg pro Gebinde — Eimer und Sonstige bleiben leer
const KG_PER_UNIT: Record<string, number> = { glas_250: 0.25, glas_500: 0.5, glas_1000: 1 };

export default function HonigVerkaufenPage() {
  const [step, setStep] = useState(1);

  const ernten = useRecordSearch(servicePort, 'honigernten', {
    searchFields: ['charge', 'bemerkungen'],
    toItem: (e, ctx) => {
      const kg = fieldNumber(e, 'menge_kg');
      const datum = fieldDate(e, 'erntedatum');
      const charge = fieldText(e, 'charge');
      return {
        id: e.id,
        title: ctx.ref('volk') ?? tx('Ohne Volk'),
        subtitle: [charge ? tx`Charge ${charge}` : '', datum ?? '', kg != null ? `${kg} kg` : '']
          .filter(Boolean)
          .join(' · '),
      };
    },
  });

  const f = useStepForm('honigverkaeufe', {
    fields: [
      'ernte',
      'verkaufsdatum',
      'gebindegroesse',
      'anzahl',
      'menge_kg',
      'preis_gesamt',
      'kaeufer_vorname',
      'kaeufer_nachname',
      'bezahlt',
      'bemerkungen',
    ],
    steps: {
      ernte: 1,
      verkaufsdatum: 2,
      gebindegroesse: 2,
      anzahl: 2,
      menge_kg: 2,
      preis_gesamt: 2,
      kaeufer_vorname: 3,
      kaeufer_nachname: 3,
      bezahlt: 3,
      bemerkungen: 3,
    },
    initial: { verkaufsdatum: todayIso() },
  });

  const submit = useJourneySubmit(
    servicePort,
    [{ key: 'verkauf', entity: 'honigverkaeufe', form: f, primary: true }],
    { draftKey: 'honig-verkaufen' },
  );

  // Menge in kg aus Gebinde und Anzahl ableiten (nur solange nicht selbst überschrieben)
  const gebinde = String(f.get('gebindegroesse') ?? '');
  const anzahl = Number(String(f.get('anzahl') ?? '').replace(',', '.'));
  useEffect(() => {
    const perUnit = KG_PER_UNIT[gebinde];
    if (perUnit && Number.isFinite(anzahl) && anzahl > 0) {
      f.prefill('menge_kg', String(Math.round(perUnit * anzahl * 1000) / 1000));
    } else {
      f.prefill('menge_kg', '');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gebinde, anzahl]);

  const ernteId = f.get('ernte') as string | null | undefined;
  const ernteName = ernteId ? ernten.labelOf(ernteId) : undefined;

  return (
    <IntentWizardShell
      title={tx('Honig verkaufen')}
      currentStep={step}
      onStepChange={setStep}
      forms={[f]}
      draftKey="honig-verkaufen"
      intro={{
        description: tx('Einen Honigverkauf erfassen und optional einer Ernte zuordnen.'),
        needs: [tx('Gebindegröße und Anzahl'), tx('Gesamtpreis'), tx('Name des Käufers (optional)')],
      }}
    >
      <WizardStep
        label={tx('Ernte')}
        description={tx('Aus welcher Ernte stammt der Honig? Du kannst diesen Schritt überspringen.')}
      >
        <div className="space-y-4">
          <Field form={f} name="ernte">
          <EntitySelectStep
            {...ernten.select}
            selectedId={ernteId ?? null}
            onSelect={id => f.set('ernte', id, ernten.labelOf(id))}
            searchPlaceholder={tx('Charge oder Bemerkung suchen …')}
            emptyText={tx('Noch keine Honigernte erfasst. Du kannst den Verkauf auch ohne Ernte anlegen.')}
          />
          </Field>
          {ernteId && (
            <div className="flex flex-wrap items-center gap-2 rounded-xl bg-muted px-3 py-2 text-sm">
              <span className="min-w-0 flex-1 truncate">{tx`Gewählt: ${ernteName ?? ''}`}</span>
              <Button type="button" variant="ghost" size="sm" onClick={() => f.record('ernte').onChange(null)}>
                <IconX size={16} className="shrink-0" />
                {tx('Auswahl entfernen')}
              </Button>
            </div>
          )}
          <StepNav
            hideBack
            onNext={() => true}
            nextLabel={ernteId ? tx('Weiter') : tx('Überspringen')}
            nextStepLabel={tx('Verkauf')}
          />
        </div>
      </WizardStep>

      <WizardStep label={tx('Verkauf')} description={tx('Was wurde wann zu welchem Preis verkauft?')}>
        <div className="space-y-4">
          <Bound form={f} name="verkaufsdatum" />
          <Bound form={f} name="gebindegroesse" allowClear />
          <Bound form={f} name="anzahl" />
          <Bound
            form={f}
            name="menge_kg"
            hint={tx('Wird bei Gläsern automatisch berechnet, bei Eimern und Sonstigem selbst eintragen.')}
          />
          <Bound form={f} name="preis_gesamt" hint={tx('Gesamtpreis in Euro')} />
          <StepNav
            onBack={() => setStep(1)}
            onNext={() => f.validate(['verkaufsdatum', 'anzahl', 'preis_gesamt'])}
            nextStepLabel={tx('Käufer')}
          />
        </div>
      </WizardStep>

      <WizardStep label={tx('Käufer')} description={tx('Wer hat den Honig gekauft und wurde schon bezahlt?')}>
        <div className="space-y-4">
          <Bound form={f} name="kaeufer_vorname" />
          <Bound form={f} name="kaeufer_nachname" />
          <Bound form={f} name="bezahlt" />
          <Bound form={f} name="bemerkungen" rows={3} />
          <StepNav onBack={() => setStep(2)} onNext={() => f.validate()} nextStepLabel={tx('Prüfen')} />
        </div>
      </WizardStep>

      <WizardStep label={tx('Prüfen')}>
        {!submit.done && (
          <SummaryStep
            forms={[f]}
            submit={submit}
            whatHappensNext={tx('Der Verkauf wird angelegt und, falls gewählt, mit der Ernte verknüpft.')}
          />
        )}
      </WizardStep>

      {submit.result && (
        <SuccessStep
          result={submit.result}
          forms={[f]}
          submit={submit}
          title={tx('Honigverkauf erfasst')}
          next={[
            { label: tx('Honigernte erfassen'), href: '#/intents/honigernte-erfassen' },
            { label: tx('Zum Dashboard'), href: '#/' },
          ]}
        />
      )}
    </IntentWizardShell>
  );
}
