import { useMemo, useState } from 'react';
import { format, parseISO, differenceInCalendarDays } from 'date-fns';
import { IconPlus, IconStethoscope, IconCoin } from '@tabler/icons-react';
import type { DashboardData } from '@/hooks/useDashboardData';
import { useEntityCrud } from '@/components/EntityCrud';
import { LOOKUP_OPTIONS, lookupOption } from '@/types/app';
import { LivingAppsService } from '@/services/livingAppsService';
import { formatCurrency, lookupKey } from '@/lib/formatters';
import { tx } from '@/i18n';
import { useClock, gruss, namen, undoToast } from '@/lib/polish';
import { Button } from '@/components/ui/button';
import { DashboardGrid } from '@/components/DashboardGrid';
import { StatStrip, StatStripItem } from '@/components/StatCard';
import { WorkList } from '@/components/WorkList';
import { KanbanWidget, type KanbanCard, type KanbanColumn, type KanbanTone } from '@/components/widgets/KanbanWidget';
import { ChartWidget, type ChartRow } from '@/components/widgets/ChartWidget';
import type { Honigernten } from '@/types/app';

const DUE_DAYS = 14;

function toneForStatus(status: string): KanbanTone {
  if (status === 'aktiv') return 'success';
  if (status === 'ableger') return 'primary';
  if (status === 'eingewintert') return 'warning';
  return 'default';
}

export default function DashboardOverview({ data }: { data: DashboardData }) {
  const { stockarbeiten, honigverkaeufe, setBienenvoelker, setHonigverkaeufe, fetchAll } = data;
  const crud = useEntityCrud(data, {
    footer: (top) => {
      if (top.type !== 'honigverkaeufe' || top.record.fields.bezahlt) return undefined;
      return { label: tx('Als bezahlt markieren'), onClick: () => markPaid(top.record.record_id) };
    },
  });
  const enrichedBienenvoelker = crud.enriched.bienenvoelker;
  const enrichedHonigernten = crud.enriched.honigernten;
  const clock = useClock();
  const [onlyDue, setOnlyDue] = useState(false);

  const columns = useMemo<KanbanColumn[]>(
    () => (LOOKUP_OPTIONS['bienenvoelker']?.['status'] ?? []).map(o => ({ key: o.key, label: o.label, tone: toneForStatus(o.key) })),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [tx('Aktiv')],
  );

  // letzte Stockarbeit pro Volk
  const lastWork = useMemo(() => {
    const m = new Map<string, string>();
    for (const s of stockarbeiten) {
      const id = s.fields.volk?.match(/([a-f0-9]{24})$/i)?.[1];
      const d = s.fields.datum;
      if (!id || !d) continue;
      const cur = m.get(id);
      if (!cur || d > cur) m.set(id, d);
    }
    return m;
  }, [stockarbeiten]);

  const daysSince = (id: string): number | null => {
    const d = lastWork.get(id);
    return d ? differenceInCalendarDays(clock, parseISO(d)) : null;
  };

  const due = useMemo(() => {
    return enrichedBienenvoelker
      .filter(v => {
        const st = lookupKey(v.fields.status);
        if (st !== 'aktiv' && st !== 'ableger') return false;
        const d = lastWork.get(v.record_id);
        return !d || differenceInCalendarDays(clock, parseISO(d)) >= DUE_DAYS;
      })
      .sort((a, b) => (lastWork.get(a.record_id) ?? '').localeCompare(lastWork.get(b.record_id) ?? ''));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enrichedBienenvoelker, lastWork, clock]);
  const dueIds = useMemo(() => new Set(due.map(v => v.record_id)), [due]);

  const unpaid = honigverkaeufe.filter(v => !v.fields.bezahlt);
  const unpaidSum = unpaid.reduce((s, v) => s + (v.fields.preis_gesamt ?? 0), 0);

  const cards = useMemo<KanbanCard[]>(
    () => enrichedBienenvoelker
      .filter(v => !onlyDue || dueIds.has(v.record_id))
      .map(v => {
        const st = lookupKey(v.fields.status) ?? columns[0]?.key ?? '';
        return {
          id: `volk:${v.record_id}`,
          column: st,
          title: v.fields.volksname ?? '—',
          subtitle: v.standortName || undefined,
          tone: dueIds.has(v.record_id) ? 'warning' : toneForStatus(st),
        };
      }),
    [enrichedBienenvoelker, onlyDue, dueIds, columns],
  );

  async function markPaid(id: string) {
    const prev = honigverkaeufe.find(v => v.record_id === id);
    if (!prev) return;
    setHonigverkaeufe(list => list.map(v => (v.record_id === id ? { ...v, fields: { ...v.fields, bezahlt: true } } : v)));
    try {
      await LivingAppsService.updateHonigverkaeufeEntry(id, { bezahlt: true });
      undoToast(tx`Verkauf an ${prev.fields.kaeufer_nachname ?? ''} als bezahlt markiert`, () => {
        setHonigverkaeufe(list => list.map(v => (v.record_id === id ? { ...v, fields: { ...v.fields, bezahlt: false } } : v)));
        void LivingAppsService.updateHonigverkaeufeEntry(id, { bezahlt: false }).catch(() => fetchAll());
      });
    } catch {
      fetchAll();
    }
  }

  const moveCard = async (cardId: string, newColumn: string) => {
    const id = cardId.split(':')[1];
    const prev = data.bienenvoelker.find(v => v.record_id === id);
    if (!id || !prev) return;
    const prevStatus = lookupKey(prev.fields.status);
    setBienenvoelker(list => list.map(v => (v.record_id === id ? { ...v, fields: { ...v.fields, status: lookupOption('bienenvoelker', 'status', newColumn) } } : v)));
    try {
      await LivingAppsService.updateBienenvoelkerEntry(id, { status: newColumn });
      undoToast(tx`${prev.fields.volksname ?? ''} verschoben`, () => {
        if (!prevStatus) return;
        setBienenvoelker(list => list.map(v => (v.record_id === id ? { ...v, fields: { ...v.fields, status: lookupOption('bienenvoelker', 'status', prevStatus) } } : v)));
        void LivingAppsService.updateBienenvoelkerEntry(id, { status: prevStatus }).catch(() => fetchAll());
      });
    } catch {
      fetchAll();
    }
  };

  const logWork = (volkId: string) =>
    crud.stockarbeiten.openCreate({
      volk: volkId,
      art: ['durchsicht'],
      datum: format(clock, "yyyy-MM-dd'T'HH:mm"),
    });

  const chartRows = useMemo<ChartRow<Honigernten>[]>(
    () => data.honigernten.map(h => ({ id: `ernte:${h.record_id}`, data: h })),
    [data.honigernten],
  );

  // Kontextzeile — nennt in jedem Zweig Dinge beim Namen
  const dueNames = namen(due.map(v => v.fields.volksname ?? ''));
  let context: string;
  if (enrichedBienenvoelker.length === 0) context = tx('Lege dein erstes Bienenvolk an.');
  else if (due.length > 0) context = tx`Bei ${dueNames} steht eine Durchsicht an.`;
  else if (unpaid.length > 0) context = tx`Alle Völker sind versorgt — ${namen(unpaid.map(v => v.fields.kaeufer_nachname ?? ''))} hat noch nicht bezahlt.`;
  else context = tx`Alle Völker sind versorgt, alle Verkäufe bezahlt.`;

  const nextUnpaid = unpaid[0];

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-2xl font-semibold tracking-tight">{gruss(clock)}</h1>
          <p className="text-sm text-muted-foreground">{context}</p>
        </div>
        {crud.bienenvoelker.canWrite && (
          <Button onClick={() => crud.bienenvoelker.openCreate({ status: 'aktiv' })} className="w-full sm:w-auto">
            <IconPlus size={16} className="shrink-0" />
            {tx('Neues Volk')}
          </Button>
        )}
      </div>

      {enrichedBienenvoelker.length > 0 && (
        <DashboardGrid
          variant="wide"
          kpis={
            <StatStrip>
              <StatStripItem
                title={tx('Durchsicht fällig')}
                value={due.length}
                icon={<IconStethoscope size={18} className="text-muted-foreground" />}
                tone={due.length > 0 ? 'warning' : 'default'}
                onClick={() => setOnlyDue(f => !f)}
                active={onlyDue}
              />
              <StatStripItem
                title={tx('Offen zu kassieren')}
                value={formatCurrency(unpaidSum)}
                icon={<IconCoin size={18} className="text-muted-foreground" />}
                tone={unpaid.length > 0 ? 'primary' : 'default'}
                onClick={nextUnpaid ? () => crud.honigverkaeufe.openDetail(nextUnpaid) : undefined}
              />
            </StatStrip>
          }
          primary={
            <KanbanWidget
              cards={cards}
              columns={columns}
              defaultCollapsed={['aufgeloest']}
              onCardClick={card => {
                const v = enrichedBienenvoelker.find(x => x.record_id === card.id.split(':')[1]);
                if (v) crud.bienenvoelker.openDetail(v);
              }}
              onCardMove={moveCard}
              onAddCard={column => crud.bienenvoelker.openCreate({ status: column })}
            />
          }
          aside={
            <>
              <WorkList
                title={tx('Durchsicht fällig')}
                items={due.map(v => {
                  const d = daysSince(v.record_id);
                  return {
                    id: v.record_id,
                    title: v.fields.volksname ?? '—',
                    secondLine: (
                      <>
                        <span className="font-medium text-amber-600">
                          {d === null ? tx('Noch keine Durchsicht') : tx`Vor ${d} Tagen`}
                        </span>
                        {v.standortName && <span className="text-muted-foreground"> · {v.standortName}</span>}
                      </>
                    ),
                    action: { label: tx('Durchsicht erfassen'), onClick: () => logWork(v.record_id) },
                  };
                })}
                onItemClick={id => {
                  const v = enrichedBienenvoelker.find(x => x.record_id === id);
                  if (v) crud.bienenvoelker.openDetail(v);
                }}
                empty={{ text: tx('Alle Völker sind in den letzten zwei Wochen durchgesehen worden.') }}
              />
              <ChartWidget<Honigernten>
                title={tx('Honigernte nach Sorte')}
                rows={chartRows}
                dimension={{ kind: 'category', accessor: r => r.data.fields.honigsorte, label: tx('Sorte') }}
                measure={{ aggregate: 'sum', label: tx('Ernte (kg)'), value: r => r.data.fields.menge_kg ?? null, format: 'number' }}
              />
            </>
          }
        />
      )}

      {enrichedBienenvoelker.length === 0 && crud.bienenvoelker.canWrite && (
        <div className="rounded-[27px] bg-card p-8 text-center shadow-lg">
          <p className="mb-4 text-muted-foreground">{tx('Noch kein Volk angelegt — starte mit deinem ersten Bienenvolk.')}</p>
          <Button onClick={() => crud.bienenvoelker.openCreate({ status: 'aktiv' })}>
            <IconPlus size={16} className="shrink-0" />
            {tx('Erstes Volk anlegen')}
          </Button>
        </div>
      )}
      {crud.surfaces}
    </div>
  );
}
