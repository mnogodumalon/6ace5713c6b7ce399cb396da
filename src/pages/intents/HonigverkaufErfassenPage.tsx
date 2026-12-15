/**
 * Honigverkauf erfassen — 4-Schritt-Wizard.
 * Steps: 1) Ernte wählen (optional) → 2) Verkauf → 3) Käufer → 4) Prüfen & anlegen.
 * Reads: honigernten. Writes: honigverkaeufe (ernte optional verknüpft).
 * Composes: IntentWizardShell, EntitySelectStep, Bound, StepNav, SummaryStep, SuccessStep.
 */
import { useEffect, useState } from 'react';
import { IntentWizardShell, WizardStep } from '@/components/blocks/IntentWizardShell';
import { EntitySelectStep } from '@/components/blocks/EntitySelectStep';
import { Bound } from '@/components/blocks/Bound';
import { StepNav } from '@/components/blocks/StepNav';
import { SummaryStep } from '@/components/blocks/SummaryStep';
import { SuccessStep } from '@/components/blocks/SuccessStep';
import {
  useStepForm, useJourneySubmit, useRecordSearch,
  fieldText, fieldLookup, fieldDate, fieldNumber, todayIso,
} from '@/lib/journey';
import { servicePort } from '@/services/journeyPort';
import { formatDate } from '@/lib/formatters';
import { tx } from '@/i18n';

const KG_PER_GEBINDE: Record<string, number> = { glas_250: 0.25, glas_500: 0.5, glas_1000: 1 };

export default function HonigverkaufErfassenPage() {
  const [step, setStep] = useState(1);

  const ernten = useRecordSearch(servicePort, 'honigernten', {
    searchFields: ['charge', 'bemerkungen'],
    orderby: ['r.v_erntedatum desc'],
    toItem: e => {
      const datum = fieldDate(e, 'erntedatum');
      const sorte = fieldLookup(e, 'honigsorte')?.label ?? tx('Honig');
      const charge = fieldText(e, 'charge');
      const menge = fieldNumber(e, 'menge_kg');
      return {
        id: e.id,
        title: datum ? tx`${sorte} — ${formatDate(datum)}` : sorte,
        subtitle: charge ? tx`Charge ${charge}` : undefined,
        stats: menge != null ? [{ label: tx('Ernte (kg)'), value: menge }] : undefined,
      };
    },
  });

  const verkauf = useStepForm('honigverkaeufe', {
    fields: [
      'ernte', 'verkaufsdatum', 'gebindegroesse', 'anzahl', 'menge_kg', 'preis_gesamt',
      'kaeufer_vorname', 'kaeufer_nachname', 'bezahlt', 'bemerkungen',
    ],
    steps: {
      ernte: 1, verkaufsdatum: 2, gebindegroesse: 2, anzahl: 2, menge_kg: 2, preis_gesamt: 2,
      kaeufer_vorname: 3, kaeufer_nachname: 3, bezahlt: 3, bemerkungen: 3,
    },
    initial: { verkaufsdatum: todayIso() },
  });

  const submit = useJourneySubmit(servicePort, [
    { key: 'verkauf', entity: 'honigverkaeufe', form: verkauf, primary: true },
  ], { draftKey: 'honigverkauf-erfassen' });

  // Menge in kg ableiten: Gebindegröße × Anzahl (bleibt editierbar)
  const gebinde = String(verkauf.get('gebindegroesse') ?? '');
  const anzahlRaw = String(verkauf.get('anzahl') ?? '');
  useEffect(() => {
    const kg = KG_PER_GEBINDE[gebinde];
    const n = Number(anzahlRaw.replace(',', '.'));
    if (kg && Number.isFinite(n) && n > 0) {
      verkauf.prefill('menge_kg', String(Math.round(kg * n * 1000) / 1000));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gebinde, anzahlRaw]);

  const ernteId = verkauf.get('ernte') as string | null | undefined;

  return (
    <IntentWizardShell
      title={tx('Honigverkauf erfassen')}
      currentStep={step}
      onStepChange={setStep}
      forms={[verkauf]}
      draftKey="honigverkauf-erfassen"
      intro={{
        description: tx('Halte einen Honigverkauf fest — auf Wunsch mit Bezug zur Ernte.'),
        needs: [tx('Verkaufsdatum und Preis'), tx('Gebindegröße und Anzahl')],
      }}
    >
      <WizardStep label={tx('Ernte')} description={tx('Aus welcher Ernte stammt der Honig? Das ist optional.')}>
        <div className="space-y-4">
          <EntitySelectStep
            {...ernten.select}
            create={false}
            selectedId={ernteId ?? null}
            searchPlaceholder={tx('Charge oder Bemerkung suchen …')}
            emptyText={tx('Noch keine Honigernte erfasst — du kannst ohne Ernte fortfahren.')}
            onSelect={id => { verkauf.set('ernte', id, ernten.labelOf(id)); setStep(2); }}
          />
          <StepNav
            hideBack
            nextLabel={ernteId ? tx('Weiter') : tx('Ohne Ernte fortfahren')}
            onNext={() => { setStep(2); }}
          />
        </div>
      </WizardStep>

      <WizardStep label={tx('Verkauf')} description={tx('Was wurde wann zu welchem Preis verkauft?')}>
        <div className="space-y-4">
          <Bound form={verkauf} name="verkaufsdatum" />
          <Bound form={verkauf} name="gebindegroesse" allowClear />
          <Bound form={verkauf} name="anzahl" />
          <Bound form={verkauf} name="menge_kg" hint={tx('Wird bei Gläsern aus Gebinde × Anzahl berechnet — du kannst es ändern.')} />
          <Bound form={verkauf} name="preis_gesamt" />
          <StepNav
            onBack={() => setStep(1)}
            onNext={() => verkauf.validate(['verkaufsdatum', 'gebindegroesse', 'anzahl', 'menge_kg', 'preis_gesamt'])}
            nextStepLabel={tx('Käufer')}
          />
        </div>
      </WizardStep>

      <WizardStep label={tx('Käufer')} description={tx('Wer hat den Honig gekauft und wurde schon bezahlt?')}>
        <div className="space-y-4">
          <Bound form={verkauf} name="kaeufer_vorname" />
          <Bound form={verkauf} name="kaeufer_nachname" />
          <Bound form={verkauf} name="bezahlt" />
          <Bound form={verkauf} name="bemerkungen" rows={3} />
          <StepNav
            onBack={() => setStep(2)}
            onNext={() => verkauf.validate(['kaeufer_vorname', 'kaeufer_nachname', 'bezahlt', 'bemerkungen'])}
            nextStepLabel={tx('Prüfen')}
          />
        </div>
      </WizardStep>

      <WizardStep label={tx('Prüfen')}>
        {!submit.done && (
          <SummaryStep
            forms={[verkauf]}
            submit={submit}
            whatHappensNext={tx('Der Verkauf wird gespeichert und, falls gewählt, der Honigernte zugeordnet.')}
          />
        )}
      </WizardStep>

      {submit.result && (
        <SuccessStep
          result={submit.result}
          forms={[verkauf]}
          submit={submit}
          restartLabel={tx('Weiteren Verkauf erfassen')}
          next={[
            { label: tx('Honigernte erfassen'), href: '#/intents/honigernte-erfassen' },
            { label: tx('Stockarbeit erfassen'), href: '#/intents/stockarbeit-erfassen' },
            { label: tx('Zum Dashboard'), href: '#/' },
          ]}
          whatHappensNext={tx('Du kannst direkt einen weiteren Verkauf erfassen.')}
        />
      )}
    </IntentWizardShell>
  );
}
