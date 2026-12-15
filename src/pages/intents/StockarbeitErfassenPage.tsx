/**
 * Stockarbeit erfassen — 3-Schritt-Wizard + Prüfen.
 * Steps: 1) Volk wählen → 2) Arbeit (Datum, Art, Mittel/Menge) → 3) Beurteilung → 4) Prüfen & anlegen.
 * Reads: bienenvoelker (aktiv | ableger | eingewintert). Writes: stockarbeiten (volk → gewähltes Volk).
 * Composes: IntentWizardShell, EntitySelectStep, Bound, StepNav, SummaryStep, SuccessStep.
 */
import { useState } from 'react';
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
  fieldText,
  fieldLookup,
  nowIso,
} from '@/lib/journey';
import { servicePort } from '@/services/journeyPort';
import { tx } from '@/i18n';

const ELIGIBLE = ['aktiv', 'ableger', 'eingewintert'];

export default function StockarbeitErfassenPage() {
  const [step, setStep] = useState(1);

  const voelker = useRecordSearch(servicePort, 'bienenvoelker', {
    filter: "r.v_status in ['aktiv', 'ableger', 'eingewintert']",
    where: r => ELIGIBLE.includes(fieldLookup(r, 'status')?.key ?? ''),
    searchFields: ['volksname', 'koenigin_herkunft'],
    toItem: v => ({
      id: v.id,
      title: fieldText(v, 'volksname'),
      subtitle: fieldText(v, 'koenigin_herkunft'),
      status: fieldLookup(v, 'status') ?? undefined,
    }),
    orderby: ['r.v_volksname asc'],
  });

  const arbeit = useStepForm('stockarbeiten', {
    fields: [
      'volk', 'datum', 'art', 'mittel', 'menge',
      'volksstaerke', 'sanftmut', 'brutbild', 'weiselrichtig', 'varroabefall', 'bemerkungen',
    ],
    steps: {
      volk: 1,
      datum: 2, art: 2, mittel: 2, menge: 2,
      volksstaerke: 3, sanftmut: 3, brutbild: 3, weiselrichtig: 3, varroabefall: 3, bemerkungen: 3,
    },
    initial: { datum: nowIso() },
  });

  const submit = useJourneySubmit(
    servicePort,
    [{ key: 'stockarbeit', entity: 'stockarbeiten', form: arbeit, primary: true }],
    { draftKey: 'stockarbeit-erfassen' },
  );

  const artValue = arbeit.get('art');
  const arten = Array.isArray(artValue) ? (artValue as string[]) : [];
  const needsMittel = arten.includes('behandlung') || arten.includes('fuetterung');

  const nextFromWork = () => {
    if (!arbeit.validate(['datum', 'art'])) return false;
    if (!needsMittel) {
      if (arbeit.get('mittel')) arbeit.set('mittel', '');
      if (arbeit.get('menge')) arbeit.set('menge', '');
    }
    return true;
  };

  return (
    <IntentWizardShell
      title={tx('Stockarbeit erfassen')}
      currentStep={step}
      onStepChange={setStep}
      forms={[arbeit]}
      draftKey="stockarbeit-erfassen"
      intro={{
        description: tx('Eine Durchsicht oder Behandlung für ein Volk festhalten.'),
        needs: [tx('Volk, an dem du gearbeitet hast'), tx('Eingesetzte Mittel und Beobachtungen')],
      }}
    >
      <WizardStep label={tx('Volk')} description={tx('An welchem Volk hast du gearbeitet?')}>
        <EntitySelectStep
          {...voelker.select}
          selectedId={arbeit.get('volk') as string | null}
          onSelect={id => arbeit.set('volk', id, voelker.labelOf(id))}
          searchPlaceholder={tx('Volksname oder Herkunft der Königin …')}
          emptyText={tx('Es gibt kein aktives Volk. Aufgelöste Völker bekommen keine Stockarbeit.')}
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
          <Bound form={arbeit} name="art" />
          {needsMittel && (
            <>
              <Bound form={arbeit} name="mittel" />
              <Bound form={arbeit} name="menge" />
            </>
          )}
          <StepNav
            onBack={() => setStep(1)}
            onNext={nextFromWork}
            nextStepLabel={tx('Beurteilung')}
          />
        </div>
      </WizardStep>

      <WizardStep
        label={tx('Beurteilung')}
        description={tx('Wie steht das Volk da?')}
        needs={['volk']}
      >
        <div className="space-y-4">
          <Bound form={arbeit} name="volksstaerke" allowClear />
          <Bound form={arbeit} name="sanftmut" allowClear />
          <Bound form={arbeit} name="brutbild" allowClear />
          <Bound form={arbeit} name="weiselrichtig" />
          <Bound form={arbeit} name="varroabefall" />
          <Bound form={arbeit} name="bemerkungen" rows={3} />
          <StepNav
            onBack={() => setStep(2)}
            onNext={() => arbeit.validate(['volksstaerke', 'sanftmut', 'brutbild', 'weiselrichtig', 'varroabefall', 'bemerkungen'])}
            nextStepLabel={tx('Prüfen')}
          />
        </div>
      </WizardStep>

      <WizardStep label={tx('Prüfen')}>
        {!submit.done && (
          <SummaryStep
            forms={[arbeit]}
            submit={submit}
            whatHappensNext={tx('Die Stockarbeit wird beim gewählten Volk gespeichert.')}
          />
        )}
      </WizardStep>

      {submit.result && (
        <SuccessStep
          result={submit.result}
          forms={[arbeit]}
          submit={submit}
          restartLabel={tx('Weitere Stockarbeit erfassen')}
          next={[
            { label: tx('Honigernte erfassen'), href: '#/intents/honigernte-erfassen' },
            { label: tx('Zum Dashboard'), href: '#/' },
          ]}
        />
      )}
    </IntentWizardShell>
  );
}
