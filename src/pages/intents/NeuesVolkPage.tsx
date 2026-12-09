/**
 * Neues Volk — 4-Schritt-Wizard.
 * Steps: 1) Standort wählen → 2) Volk beschreiben → 3) Königin erfassen → 4) Prüfen & anlegen.
 * Reads: standorte (useRecordSearch). Writes: bienenvoelker (one create, standort linked).
 * Composes: IntentWizardShell, EntitySelectStep, Bound, StepNav, SummaryStep, SuccessStep.
 */
import { useState } from 'react';
import { IconCrown } from '@tabler/icons-react';
import { Button } from '@/components/ui/button';
import { IntentWizardShell, WizardStep } from '@/components/blocks/IntentWizardShell';
import { EntitySelectStep } from '@/components/blocks/EntitySelectStep';
import { Bound } from '@/components/blocks/Bound';
import { Field } from '@/components/blocks/Field';
import { ChoiceGroup } from '@/components/blocks/ChoiceGroup';
import { StepNav } from '@/components/blocks/StepNav';
import { SummaryStep } from '@/components/blocks/SummaryStep';
import { SuccessStep } from '@/components/blocks/SuccessStep';
import { useStepForm, useJourneySubmit, useRecordSearch, fieldText } from '@/lib/journey';
import { servicePort } from '@/services/journeyPort';
import { LOOKUP_OPTIONS } from '@/types/app';
import { tx } from '@/i18n';

// Internationaler Farbcode: Farbe nach der letzten Ziffer des Baujahrs
const FARBE_ZIFFERN: Record<string, string> = {
  weiss: '1/6',
  gelb: '2/7',
  rot: '3/8',
  gruen: '4/9',
  blau: '0/5',
};

function farbeFuerJahr(jahr: number): string | null {
  const d = Math.abs(Math.trunc(jahr)) % 10;
  for (const [key, ziffern] of Object.entries(FARBE_ZIFFERN)) {
    if (ziffern.split('/').includes(String(d))) return key;
  }
  return null;
}

export default function NeuesVolkPage() {
  const [step, setStep] = useState(1);

  const standorte = useRecordSearch(servicePort, 'standorte', {
    searchFields: ['bezeichnung', 'ort', 'strasse'],
    toItem: s => ({
      id: s.id,
      title: fieldText(s, 'bezeichnung'),
      subtitle: [fieldText(s, 'strasse'), fieldText(s, 'ort')].filter(Boolean).join(', ') || undefined,
    }),
  });

  const statusOptions = LOOKUP_OPTIONS['bienenvoelker']?.['status'] ?? [];
  const volk = useStepForm('bienenvoelker', {
    steps: {
      standort: 1,
      volksname: 2, status: 2, rasse: 2, beutentyp: 2, einrichtungsdatum: 2,
      koenigin_baujahr: 3, koenigin_farbe: 3, koenigin_herkunft: 3, bemerkungen: 3,
    },
    initial: { status: statusOptions[0]?.key },
  });

  const submit = useJourneySubmit(
    servicePort,
    [{ key: 'volk', entity: 'bienenvoelker', form: volk, primary: true }],
    { draftKey: 'neues-volk' },
  );

  const baujahrRaw = volk.get('koenigin_baujahr');
  const baujahr = baujahrRaw === '' || baujahrRaw == null ? null : Number(baujahrRaw);
  const vorschlag = baujahr != null && Number.isFinite(baujahr) ? farbeFuerJahr(baujahr) : null;
  const farbe = volk.choice('koenigin_farbe');
  const farbOptionen = farbe.options.map(o => {
    const ziffern = FARBE_ZIFFERN[o.key];
    return { key: o.key, label: ziffern ? tx`${o.label} (Jahre auf ${ziffern})` : o.label };
  });
  const vorschlagLabel = farbe.options.find(o => o.key === vorschlag)?.label;

  return (
    <IntentWizardShell
      title={tx('Neues Volk anlegen')}
      currentStep={step}
      onStepChange={setStep}
      forms={[volk]}
      draftKey="neues-volk"
      intro={{
        description: tx('Ein Bienenvolk an einem Standort anlegen — mit Angaben zur Königin.'),
        needs: [tx('Standort des Volks'), tx('Volksnummer oder Name'), tx('Baujahr der Königin (falls bekannt)')],
      }}
    >
      <WizardStep label={tx('Standort')} description={tx('Wo steht das Volk? Du kannst auch einen neuen Standort anlegen.')}>
        <EntitySelectStep
          {...standorte.select}
          selectedId={volk.get('standort') as string | null}
          onSelect={id => volk.set('standort', id, standorte.labelOf(id))}
          searchPlaceholder={tx('Bezeichnung oder Ort …')}
        />
      </WizardStep>

      <WizardStep label={tx('Volk')} description={tx('Name, Status und Beute des Volks.')} needs={['standort']}>
        <div className="space-y-4">
          <Bound form={volk} name="volksname" />
          <Bound form={volk} name="status" />
          <Bound form={volk} name="rasse" allowClear />
          <Bound form={volk} name="beutentyp" allowClear />
          <Bound form={volk} name="einrichtungsdatum" />
          <StepNav
            onBack={() => setStep(1)}
            onNext={() => volk.validate(['volksname', 'status'])}
            nextStepLabel={tx('Königin')}
          />
        </div>
      </WizardStep>

      <WizardStep label={tx('Königin')} description={tx('Baujahr, Zeichnung und Herkunft der Königin.')} needs={['standort', 'volksname']}>
        <div className="space-y-4">
          <Bound form={volk} name="koenigin_baujahr" hint={tx('z. B. 2025 — daraus schlagen wir die Zeichnungsfarbe vor')} />
          <Field form={volk} name="koenigin_farbe">
            <ChoiceGroup {...farbe} options={farbOptionen} allowClear />
          </Field>
          {vorschlag && vorschlagLabel && farbe.value !== vorschlag && (
            <div className="flex flex-wrap items-center gap-2 rounded-xl bg-muted p-3 text-sm">
              <IconCrown size={16} className="shrink-0 text-muted-foreground" />
              <span className="min-w-0 flex-1">{tx`Zum Baujahr ${baujahr} passt die Farbe ${vorschlagLabel}.`}</span>
              <Button type="button" size="sm" variant="secondary" onClick={() => farbe.onChange(vorschlag)}>
                {tx('Übernehmen')}
              </Button>
            </div>
          )}
          <Bound form={volk} name="koenigin_herkunft" />
          <Bound form={volk} name="bemerkungen" rows={3} />
          <StepNav
            onBack={() => setStep(2)}
            onNext={() => volk.validate(['koenigin_baujahr', 'koenigin_farbe', 'koenigin_herkunft', 'bemerkungen'])}
            nextStepLabel={tx('Prüfen')}
          />
        </div>
      </WizardStep>

      <WizardStep label={tx('Prüfen')}>
        {!submit.done && (
          <SummaryStep
            forms={[volk]}
            submit={submit}
            whatHappensNext={tx('Das Volk wird dem Standort zugeordnet und steht danach für Stockarbeiten und Ernten bereit.')}
          />
        )}
      </WizardStep>

      {submit.result && (
        <SuccessStep
          result={submit.result}
          forms={[volk]}
          submit={submit}
          restartLabel={tx('Weiteres Volk anlegen')}
          next={[
            { label: tx('Weiteres Volk anlegen'), onClick: () => { submit.reset(); volk.reset(); setStep(1); } },
            { label: tx('Stockarbeit erfassen'), href: '#/intents/stockarbeit-erfassen' },
            { label: tx('Honigernte erfassen'), href: '#/intents/honigernte-erfassen' },
            { label: tx('Honig verkaufen'), href: '#/intents/honig-verkaufen' },
            { label: tx('Zum Dashboard'), href: '#/' },
          ]}
          whatHappensNext={tx('Als Nächstes kannst du die erste Stockarbeit am neuen Volk festhalten.')}
        />
      )}
    </IntentWizardShell>
  );
}
