/**
 * Honigernte erfassen — 3-Schritt-Wizard.
 * Steps: 1) Volk wählen → 2) Ernte erfassen → 3) Prüfen & anlegen.
 * Reads: bienenvoelker (nur aktiv/ableger). Writes: honigernten (volk verknüpft).
 * Composes: IntentWizardShell, EntitySelectStep, Bound, SuggestionPicker, StepNav, SummaryStep, SuccessStep.
 */
import { useState } from 'react';
import { format, parseISO } from 'date-fns';
import { IconAlertTriangle } from '@tabler/icons-react';
import { IntentWizardShell, WizardStep } from '@/components/blocks/IntentWizardShell';
import { EntitySelectStep } from '@/components/blocks/EntitySelectStep';
import { Bound } from '@/components/blocks/Bound';
import { SuggestionPicker } from '@/components/blocks/SuggestionPicker';
import { StepNav } from '@/components/blocks/StepNav';
import { SummaryStep } from '@/components/blocks/SummaryStep';
import { SuccessStep } from '@/components/blocks/SuccessStep';
import {
  useStepForm, useJourneySubmit, useRecordSearch, fieldText, fieldLookup, optionsOf, todayIso,
} from '@/lib/journey';
import { servicePort } from '@/services/journeyPort';
import { tx } from '@/i18n';

const PRODUCING = ['aktiv', 'ableger'];

export default function HonigerneteErfassenPage() {
  const [step, setStep] = useState(1);

  const voelker = useRecordSearch(servicePort, 'bienenvoelker', {
    filter: "r.v_status in ['aktiv', 'ableger']",
    where: r => PRODUCING.includes(fieldLookup(r, 'status')?.key ?? ''),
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
    steps: { volk: 1, erntedatum: 2, honigsorte: 2, menge_kg: 2, wassergehalt: 2, anzahl_glaeser: 2, charge: 2, bemerkungen: 2 },
    initial: { erntedatum: todayIso() },
  });

  const submit = useJourneySubmit(servicePort, [
    { key: 'ernte', entity: 'honigernten', form: ernte, primary: true },
  ], { draftKey: 'honigernte-erfassen' });

  const wasser = Number(String(ernte.get('wassergehalt') ?? '').replace(',', '.'));
  const wasserHoch = Number.isFinite(wasser) && wasser > 18;

  const sorteKey = String(ernte.get('honigsorte') ?? '');
  const sorteLabel = optionsOf('honigernten', 'honigsorte').find(o => o.key === sorteKey)?.label ?? '';
  const datumRaw = String(ernte.get('erntedatum') ?? '');
  let datumCode = '';
  try {
    datumCode = datumRaw ? format(parseISO(datumRaw), 'yyyyMMdd') : '';
  } catch {
    datumCode = '';
  }
  const sortCode = sorteLabel.replace(/[^A-Za-zÄÖÜäöüß]/g, '').slice(0, 4).toUpperCase();
  const suggestions = sortCode && datumCode ? [`${sortCode}-${datumCode}`, `${sortCode}-${datumCode}-1`] : [];

  return (
    <IntentWizardShell
      title={tx('Honigernte erfassen')}
      currentStep={step}
      onStepChange={setStep}
      forms={[ernte]}
      draftKey="honigernte-erfassen"
      intro={{
        description: tx('Eine Honigernte eines Volkes festhalten.'),
        needs: [tx('Welches Volk geerntet wurde'), tx('Menge in kg und Honigsorte')],
      }}
    >
      <WizardStep label={tx('Volk')} description={tx('Von welchem Volk stammt der Honig?')}>
        <EntitySelectStep
          {...voelker.select}
          selectedId={ernte.get('volk') as string}
          onSelect={id => ernte.set('volk', id, voelker.labelOf(id))}
          searchPlaceholder={tx('Volksname suchen …')}
          emptyText={tx('Kein Volk ist aktiv oder Ableger — nur diese Völker liefern Honig.')}
          create={false}
        />
      </WizardStep>

      <WizardStep label={tx('Ernte')} description={tx('Wann, wie viel und welcher Honig?')} needs={['volk']}>
        <div className="space-y-4">
          <Bound form={ernte} name="erntedatum" />
          <Bound form={ernte} name="honigsorte" />
          <Bound form={ernte} name="menge_kg" hint={tx('In Kilogramm, z. B. 12,5')} />
          <div className="space-y-2">
            <Bound form={ernte} name="wassergehalt" hint={tx('In Prozent, üblich sind bis 18 %')} />
            {wasserHoch && (
              <p className="flex items-start gap-2 rounded-lg bg-amber-100 px-3 py-2 text-sm text-amber-800">
                <IconAlertTriangle size={16} className="mt-0.5 shrink-0" />
                <span>{tx('Über 18 % Wassergehalt kann der Honig gären — du kannst trotzdem speichern.')}</span>
              </p>
            )}
          </div>
          <Bound form={ernte} name="anzahl_glaeser" />
          <div className="space-y-2">
            <Bound form={ernte} name="charge" />
            <SuggestionPicker
              suggestions={suggestions}
              value={ernte.get('charge')}
              onPick={s => ernte.set('charge', s)}
              label={tx('Chargennummer vorschlagen')}
              emptyText={tx('Wähle Sorte und Datum, dann gibt es einen Vorschlag.')}
            />
          </div>
          <Bound form={ernte} name="bemerkungen" rows={3} />
          <StepNav
            onBack={() => setStep(1)}
            onNext={() => ernte.validate(['erntedatum', 'honigsorte', 'menge_kg', 'wassergehalt', 'anzahl_glaeser', 'charge', 'bemerkungen'])}
            nextStepLabel={tx('Prüfen')}
          />
        </div>
      </WizardStep>

      <WizardStep label={tx('Prüfen')}>
        {!submit.done && (
          <SummaryStep
            forms={[ernte]}
            submit={submit}
            whatHappensNext={tx('Die Ernte wird beim gewählten Volk gespeichert und kann danach verkauft werden.')}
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
            { label: tx('Honig verkaufen'), href: '#/intents/honigverkauf-erfassen' },
            { label: tx('Zum Dashboard'), href: '#/' },
          ]}
        />
      )}
    </IntentWizardShell>
  );
}
