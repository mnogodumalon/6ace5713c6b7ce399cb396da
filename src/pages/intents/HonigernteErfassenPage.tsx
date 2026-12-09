/**
 * Honigernte erfassen — 3-Schritt-Wizard mit Prüfen & Erfolg.
 * Steps: 1) Volk wählen → 2) Ernte (Datum, Sorte, Menge) → 3) Abfüllung (Wassergehalt, Gläser, Charge) → 4) Prüfen & anlegen.
 * Reads: bienenvoelker (aktiv/ableger), honigernten (Anzahl am Erntetag für den Chargen-Vorschlag).
 * Writes: honigernten (ein create, Volk verknüpft).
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
  useStepForm,
  useJourneySubmit,
  useRecordSearch,
  useRecordCount,
  fieldText,
  fieldLookup,
  fieldDate,
  todayIso,
} from '@/lib/journey';
import { servicePort } from '@/services/journeyPort';
import { tx } from '@/i18n';

const MAX_WATER = 18;

export default function HonigernteErfassenPage() {
  const [step, setStep] = useState(1);

  const voelker = useRecordSearch(servicePort, 'bienenvoelker', {
    filter: "r.v_status in ['aktiv', 'ableger']",
    where: r => ['aktiv', 'ableger'].includes(fieldLookup(r, 'status')?.key ?? ''),
    searchFields: ['volksname'],
    toItem: (v, ctx) => ({
      id: v.id,
      title: fieldText(v, 'volksname'),
      subtitle: ctx.ref('standort'),
      status: fieldLookup(v, 'status') ?? undefined,
    }),
  });

  const ernte = useStepForm('honigernten', {
    fields: ['volk', 'erntedatum', 'honigsorte', 'menge_kg', 'wassergehalt', 'anzahl_glaeser', 'charge', 'bemerkungen'],
    steps: {
      volk: 1,
      erntedatum: 2,
      honigsorte: 2,
      menge_kg: 2,
      wassergehalt: 3,
      anzahl_glaeser: 3,
      charge: 3,
      bemerkungen: 3,
    },
    initial: { erntedatum: todayIso() },
  });

  const submit = useJourneySubmit(
    servicePort,
    [{ key: 'ernte', entity: 'honigernten', form: ernte, primary: true }],
    { draftKey: 'honigernte-erfassen' },
  );

  const datum = String(ernte.get('erntedatum') ?? '');
  const dayCount = useRecordCount(servicePort, 'honigernten', {
    filter: datum ? `r.v_erntedatum == @(${datum})` : undefined,
    where: r => fieldDate(r, 'erntedatum') === datum,
    enabled: Boolean(datum),
  });

  // Chargen-Vorschlag: H-<Erntedatum>-<laufende Nummer des Tages>
  useEffect(() => {
    if (!datum || dayCount.count === null) return;
    const nr = String(dayCount.count + 1).padStart(2, '0');
    ernte.prefill('charge', `H-${datum.replace(/-/g, '')}-${nr}`);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [datum, dayCount.count]);

  const water = Number(String(ernte.get('wassergehalt') ?? '').replace(',', '.'));
  const waterTooHigh = Number.isFinite(water) && String(ernte.get('wassergehalt') ?? '') !== '' && water > MAX_WATER;

  return (
    <IntentWizardShell
      title={tx('Honigernte erfassen')}
      currentStep={step}
      onStepChange={setStep}
      forms={[ernte]}
      draftKey="honigernte-erfassen"
      intro={{
        description: tx('Eine Ernte für ein Volk mit Sorte, Menge und Gläsern festhalten.'),
        needs: [tx('Welches Volk geerntet wurde'), tx('Sorte und Menge in kg'), tx('Optional: Wassergehalt und Gläserzahl')],
      }}
    >
      <WizardStep label={tx('Volk')} description={tx('Von welchem Volk stammt der Honig? Nur aktive Völker und Ableger stehen zur Wahl.')}>
        <EntitySelectStep
          {...voelker.select}
          selectedId={(ernte.get('volk') as string) || null}
          onSelect={id => {
            ernte.set('volk', id, voelker.labelOf(id));
            setStep(2);
          }}
          searchPlaceholder={tx('Volksname suchen …')}
          emptyText={tx('Kein aktives Volk oder Ableger vorhanden. Aufgelöste und eingewinterte Völker liefern keine Ernte.')}
          create={false}
        />
      </WizardStep>

      <WizardStep label={tx('Ernte')} description={tx('Wann wurde geerntet, welche Sorte und wie viel?')} needs={['volk']}>
        <div className="space-y-4">
          <Bound form={ernte} name="erntedatum" />
          <Bound form={ernte} name="honigsorte" />
          <Bound form={ernte} name="menge_kg" hint={tx('Gesamtmenge in Kilogramm, z. B. 12,5')} />
          <StepNav
            onBack={() => setStep(1)}
            onNext={() => ernte.validate(['erntedatum', 'honigsorte', 'menge_kg'])}
            nextStepLabel={tx('Abfüllung')}
          />
        </div>
      </WizardStep>

      <WizardStep label={tx('Abfüllung')} description={tx('Wassergehalt, Gläser und Charge — alles optional.')} needs={['volk', 'erntedatum']}>
        <div className="space-y-4">
          <Bound form={ernte} name="wassergehalt" hint={tx('Prozent, z. B. 17,5')} />
          {waterTooHigh && (
            <p className="rounded-lg bg-amber-100 px-3 py-2 text-sm text-amber-800" role="status">
              {tx`Wassergehalt über ${MAX_WATER} Prozent: Der Honig kann gären. Du kannst trotzdem speichern.`}
            </p>
          )}
          <Bound form={ernte} name="anzahl_glaeser" />
          <Bound
            form={ernte}
            name="charge"
            label={tx('Chargennummer')}
            hint={tx('Vorschlag aus Erntedatum und laufender Nummer des Tages — du kannst ihn ändern.')}
          />
          <Bound form={ernte} name="bemerkungen" rows={3} />
          <StepNav
            onBack={() => setStep(2)}
            onNext={() => ernte.validate(['wassergehalt', 'anzahl_glaeser', 'charge', 'bemerkungen'])}
            nextStepLabel={tx('Prüfen')}
          />
        </div>
      </WizardStep>

      <WizardStep label={tx('Prüfen')} description={tx('Stimmt alles? Dann legst du die Ernte jetzt an.')}>
        {!submit.done && (
          <SummaryStep
            forms={[ernte]}
            submit={submit}
            whatHappensNext={tx('Die Ernte wird dem Volk zugeordnet und kann danach verkauft werden.')}
          />
        )}
      </WizardStep>

      {submit.result && (
        <SuccessStep
          result={submit.result}
          forms={[ernte]}
          submit={submit}
          restartLabel={tx('Weitere Ernte erfassen')}
          next={[
            { label: tx('Honig verkaufen'), href: '#/intents/honig-verkaufen' },
            { label: tx('Stockarbeit erfassen'), href: '#/intents/stockarbeit-erfassen' },
            { label: tx('Zum Dashboard'), href: '#/' },
          ]}
          whatHappensNext={tx('Im Ablauf „Honig verkaufen" kannst du diese Ernte verkaufen.')}
        />
      )}
    </IntentWizardShell>
  );
}
