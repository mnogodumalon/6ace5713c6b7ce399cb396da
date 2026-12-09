/**
 * Stockarbeit erfassen — Wizard für eine Arbeit am Bienenvolk.
 * Steps: 1) Volk wählen → 2) Arbeit (Datum, Art, Mittel/Menge) → 3) Befund (nur bei Durchsicht) → 4) Prüfen & anlegen.
 * Reads: bienenvoelker. Writes: stockarbeiten (one create, volk linked).
 * Composes: IntentWizardShell, EntitySelectStep, Bound, Field, ChoiceChecks, StepNav, SummaryStep, SuccessStep.
 */
import { useState } from 'react';
import { IntentWizardShell, WizardStep } from '@/components/blocks/IntentWizardShell';
import { EntitySelectStep } from '@/components/blocks/EntitySelectStep';
import { Bound } from '@/components/blocks/Bound';
import { Field } from '@/components/blocks/Field';
import { ChoiceChecks } from '@/components/blocks/ChoiceChecks';
import { StepNav } from '@/components/blocks/StepNav';
import { SummaryStep } from '@/components/blocks/SummaryStep';
import { SuccessStep } from '@/components/blocks/SuccessStep';
import {
  useStepForm,
  useJourneySubmit,
  useRecordSearch,
  fieldText,
  fieldLookup,
  nowIso,
  optionsOf,
} from '@/lib/journey';
import { servicePort } from '@/services/journeyPort';
import { tx } from '@/i18n';

const ACTIVE_STATES = ['aktiv', 'ableger', 'eingewintert'];

export default function StockarbeitErfassenPage() {
  const [step, setStep] = useState(1);

  const voelker = useRecordSearch(servicePort, 'bienenvoelker', {
    filter: "r.v_status in ['aktiv', 'ableger', 'eingewintert']",
    where: r => ACTIVE_STATES.includes(fieldLookup(r, 'status')?.key ?? ''),
    searchFields: ['volksname', 'koenigin_herkunft'],
    toItem: v => ({
      id: v.id,
      title: fieldText(v, 'volksname'),
      subtitle: fieldText(v, 'koenigin_herkunft') || undefined,
      status: fieldLookup(v, 'status') ?? undefined,
    }),
  });

  const arbeit = useStepForm('stockarbeiten', {
    fields: [
      'volk', 'datum', 'art', 'varroabefall', 'mittel', 'menge',
      'volksstaerke', 'sanftmut', 'brutbild', 'weiselrichtig', 'bemerkungen',
    ],
    steps: {
      volk: 1, datum: 2, art: 2, varroabefall: 2, mittel: 2, menge: 2,
      volksstaerke: 3, sanftmut: 3, brutbild: 3, weiselrichtig: 3, bemerkungen: 3,
    },
    initial: { datum: nowIso() },
  });

  const submit = useJourneySubmit(
    servicePort,
    [{ key: 'arbeit', entity: 'stockarbeiten', form: arbeit, primary: true }],
    { draftKey: 'stockarbeit-erfassen' },
  );

  const rawArt = arbeit.get('art');
  const artKeys: string[] = Array.isArray(rawArt) ? (rawArt as string[]) : [];
  const hasDurchsicht = artKeys.includes('durchsicht');
  const hasBehandlung = artKeys.includes('behandlung');
  const hasFuetterung = artKeys.includes('fuetterung');
  const artOptions = optionsOf('stockarbeiten', 'art');

  const toggleArt = (key: string) => {
    const next = artKeys.includes(key) ? artKeys.filter(k => k !== key) : [...artKeys, key];
    arbeit.set('art', next);
  };

  const validateArbeit = () => {
    const keys = ['datum', 'art'];
    return arbeit.validate(keys);
  };

  return (
    <IntentWizardShell
      title={tx('Stockarbeit erfassen')}
      currentStep={step}
      onStepChange={setStep}
      forms={[arbeit]}
      draftKey="stockarbeit-erfassen"
      intro={{
        description: tx('Halte fest, was du heute am Bienenvolk gemacht hast.'),
        needs: [tx('Das Volk'), tx('Art der Arbeit'), tx('Deine Beobachtungen bei der Durchsicht')],
      }}
    >
      <WizardStep label={tx('Volk')} description={tx('An welchem Volk hast du gearbeitet?')}>
        <EntitySelectStep
          {...voelker.select}
          selectedId={arbeit.get('volk') as string | null}
          onSelect={id => {
            arbeit.set('volk', id, voelker.labelOf(id));
            setStep(2);
          }}
          searchPlaceholder={tx('Volksname oder Herkunft der Königin …')}
          emptyText={tx('Kein aktives Volk gefunden. Lege zuerst ein neues Volk an.')}
          create={false}
        />
      </WizardStep>

      <WizardStep
        label={tx('Arbeit')}
        description={tx('Wann und was hast du gemacht?')}
        needs={['volk']}
      >
        <div className="space-y-4">
          <Bound form={arbeit} name="datum" />
          <Field form={arbeit} name="art">
            <ChoiceChecks
              id={arbeit.fieldId('art')}
              selectedIds={artKeys}
              onToggle={toggleArt}
              options={artOptions}
              invalid={Boolean(arbeit.error('art'))}
            />
          </Field>
          {hasBehandlung && (
            <Bound
              form={arbeit}
              name="varroabefall"
              label={tx('Milben pro Tag')}
              hint={tx('Gemülldiagnose: durchschnittlicher natürlicher Milbenfall')}
            />
          )}
          {(hasBehandlung || hasFuetterung) && (
            <>
              <Bound form={arbeit} name="mittel" label={tx('Medikament oder Futter')} />
              <Bound form={arbeit} name="menge" label={tx('Menge')} />
            </>
          )}
          <StepNav
            onBack={() => setStep(1)}
            onNext={validateArbeit}
            nextStepLabel={hasDurchsicht ? tx('Befund') : tx('Prüfen')}
          />
        </div>
      </WizardStep>

      <WizardStep
        label={tx('Befund')}
        description={tx('Was hast du bei der Durchsicht gesehen?')}
        enabledIf={hasDurchsicht}
      >
        <div className="space-y-4">
          <Bound form={arbeit} name="volksstaerke" allowClear />
          <Bound form={arbeit} name="sanftmut" allowClear />
          <Bound form={arbeit} name="brutbild" allowClear />
          <Bound form={arbeit} name="weiselrichtig" />
          <Bound form={arbeit} name="bemerkungen" rows={3} />
          <StepNav onBack={() => setStep(2)} nextStepLabel={tx('Prüfen')} />
        </div>
      </WizardStep>

      <WizardStep label={tx('Prüfen')}>
        {!submit.done && (
          <SummaryStep
            forms={[arbeit]}
            submit={submit}
            whatHappensNext={tx('Die Stockarbeit wird in der Stockkarte des Volkes gespeichert.')}
          />
        )}
      </WizardStep>

      {submit.result && (
        <SuccessStep
          result={submit.result}
          forms={[arbeit]}
          submit={submit}
          restartLabel={tx('Noch eine Arbeit')}
          next={[
            { label: tx('Honigernte erfassen'), href: '#/intents/honigernte-erfassen' },
            { label: tx('Zum Dashboard'), href: '#/' },
          ]}
        />
      )}
    </IntentWizardShell>
  );
}
