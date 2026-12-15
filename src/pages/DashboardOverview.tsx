import { useMemo } from 'react';
import { format, differenceInCalendarDays, parseISO } from 'date-fns';
import { IconPlus, IconPlayerPlay, IconCash, IconHexagon, IconDroplet } from '@tabler/icons-react';
import type { DashboardData } from '@/hooks/useDashboardData';
import { useEntityCrud } from '@/components/EntityCrud';
import { DashboardGrid } from '@/components/DashboardGrid';
import { StatStrip, StatStripItem } from '@/components/StatCard';
import { WorkList } from '@/components/WorkList';
import { Button } from '@/components/ui/button';
import { KanbanWidget, type KanbanCard, type KanbanColumn, type KanbanTone } from '@/components/widgets/KanbanWidget';
import { ChartWidget, type ChartRow } from '@/components/widgets/ChartWidget';
import type { Honigernten, Honigverkaeufe } from '@/types/app';
import { LOOKUP_OPTIONS, lookupOption } from '@/types/app';
import { LivingAppsService } from '@/services/livingAppsService';
import { formatDate, formatCurrency, lookupKey } from '@/lib/formatters';
import { useClock, gruss, namen, undoToast } from '@/lib/polish';
import { tx, appLabel } from '@/i18n';

const DURCHSICHT_TAGE = 14;

function statusTone(key: string | undefined): KanbanTone {
  if (key === 'aktiv') return 'success';
  if (key === 'ableger') return 'primary';
  if (key === 'aufgeloest') return 'default';
  return 'warning';
}

export default function DashboardOverview({ data }: { data: DashboardData }) {
  const {
    bienenvoelker, stockarbeiten, honigernten, honigverkaeufe,
    setBienenvoelker, setHonigverkaeufe, fetchAll,
  } = data;
  const clock = useClock();

  // Shared write path: the overlay footer and the work list both mark a sale as paid.
  const markPaid = async (v: Honigverkaeufe) => {
    setHonigverkaeufe(prev => prev.map(x => x.record_id === v.record_id ? { ...x, fields: { ...x.fields, bezahlt: true } } : x));
    try {
      await LivingAppsService.updateHonigverkaeufeEntry(v.record_id, { bezahlt: true });
      undoToast(tx('Verkauf als bezahlt markiert'), () => {
        setHonigverkaeufe(prev => prev.map(x => x.record_id === v.record_id ? { ...x, fields: { ...x.fields, bezahlt: false } } : x));
        void LivingAppsService.updateHonigverkaeufeEntry(v.record_id, { bezahlt: false }).catch(() => fetchAll());
      });
    } catch {
      void fetchAll();
    }
  };

  const crud = useEntityCrud(data, {
    footer: top => {
      if (top.type === 'honigverkaeufe' && !top.record.fields.bezahlt) {
        return { label: tx('Als bezahlt markieren'), onClick: () => markPaid(top.record) };
      }
      return undefined;
    },
  });
  const enrichedBienenvoelker = crud.enriched.bienenvoelker;

  const todayKey = format(clock, 'yyyy-MM-dd');

  // Last hive inspection per colony (Stockarbeiten.datum)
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

  const aktive = enrichedBienenvoelker.filter(v => lookupKey(v.fields.status) === 'aktiv');
  const faellig = aktive
    .map(v => {
      const last = lastWork.get(v.record_id);
      const days = last ? differenceInCalendarDays(parseISO(todayKey), parseISO(last.slice(0, 10))) : null;
      return { v, last, days };
    })
    .filter(x => x.days === null || x.days >= DURCHSICHT_TAGE)
    .sort((a, b) => (b.days ?? 9999) - (a.days ?? 9999));

  const unbezahlt = honigverkaeufe.filter(v => !v.fields.bezahlt);
  const offenSumme = unbezahlt.reduce((s, v) => s + (v.fields.preis_gesamt ?? 0), 0);
  const jahr = format(clock, 'yyyy');
  const ernteKg = honigernten
    .filter(e => (e.fields.erntedatum ?? '').startsWith(jahr))
    .reduce((s, e) => s + (e.fields.menge_kg ?? 0), 0);

  // Kanban: one column per colony status
  const columns: KanbanColumn[] = (LOOKUP_OPTIONS['bienenvoelker']?.['status'] ?? []).map(o => ({ key: o.key, label: o.label }));
  const cards: KanbanCard[] = enrichedBienenvoelker.map(v => {
    const key = lookupKey(v.fields.status) ?? columns[0]?.key ?? '';
    return {
      id: `volk:${v.record_id}`,
      column: key,
      title: v.fields.volksname ?? '—',
      subtitle: [v.standortName, v.fields.rasse?.label].filter(Boolean).join(' · '),
      tone: statusTone(key),
    };
  });

  const moveCard = async (cardId: string, newColumn: string) => {
    const rid = cardId.split(':')[1];
    const rec = bienenvoelker.find(v => v.record_id === rid);
    if (!rid || !rec) return;
    const before = rec.fields.status;
    const patch = (st: typeof before) =>
      setBienenvoelker(prev => prev.map(v => v.record_id === rid ? { ...v, fields: { ...v.fields, status: st } } : v));
    patch(lookupOption('bienenvoelker', 'status', newColumn));
    try {
      await LivingAppsService.updateBienenvoelkerEntry(rid, { status: newColumn });
      undoToast(tx`${rec.fields.volksname ?? ''} verschoben`, () => {
        patch(before);
        void LivingAppsService.updateBienenvoelkerEntry(rid, { status: before?.key }).catch(() => fetchAll());
      });
    } catch {
      void fetchAll();
    }
  };

  const chartRows: ChartRow<Honigernten>[] = honigernten.map(e => ({ id: `honigernten:${e.record_id}`, data: e }));

  const context = faellig.length > 0
    ? tx`${namen(faellig.map(x => x.v.fields.volksname ?? ''), 3)} — Durchsicht ist überfällig.`
    : tx`Alle aktiven Völker sind gut betreut.`;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-2xl font-semibold tracking-tight">{gruss(clock)}</h1>
          <p className="text-sm text-muted-foreground">{context}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {crud.stockarbeiten.canWrite && (
            <Button onClick={() => crud.stockarbeiten.openCreate({ datum: format(clock, "yyyy-MM-dd'T'HH:mm") })}>
              <IconPlus size={16} className="shrink-0" />
              <span>{tx('Stockarbeit erfassen')}</span>
            </Button>
          )}
          {crud.bienenvoelker.canWrite && (
            <Button variant="outline" onClick={() => crud.bienenvoelker.openCreate({ status: 'aktiv' })}>
              <IconHexagon size={16} className="shrink-0" />
              <span>{tx('Neues Volk')}</span>
            </Button>
          )}
        </div>
      </div>

      <DashboardGrid
        variant="wide"
        kpis={
          <StatStrip>
            <StatStripItem title={tx('Aktive Völker')} value={aktive.length} icon={<IconHexagon size={16} />} />
            <StatStripItem title={tx`Ernte ${jahr}`} value={`${ernteKg.toLocaleString()} kg`} icon={<IconDroplet size={16} />} />
            <StatStripItem
              title={tx('Offene Zahlungen')}
              value={formatCurrency(offenSumme)}
              icon={<IconCash size={16} />}
              tone={unbezahlt.length > 0 ? 'warning' : 'default'}
            />
          </StatStrip>
        }
        primary={
          <KanbanWidget
            cards={cards}
            columns={columns}
            defaultCollapsed={['aufgeloest']}
            onCardClick={card => {
              const rec = bienenvoelker.find(v => v.record_id === card.id.split(':')[1]);
              if (rec) crud.bienenvoelker.openDetail(rec);
            }}
            onCardMove={moveCard}
            onAddCard={crud.bienenvoelker.canWrite ? column => crud.bienenvoelker.openCreate({ status: column }) : undefined}
          />
        }
        aside={
          <>
            <WorkList
              title={tx('Durchsicht fällig')}
              items={faellig.map(({ v, last, days }) => ({
                id: v.record_id,
                title: v.fields.volksname ?? '—',
                secondLine: (
                  <>
                    <span className="font-medium text-amber-600">
                      {days === null ? tx('Noch keine Durchsicht') : tx`Seit ${days} Tagen`}
                    </span>
                    <span className="text-muted-foreground"> · {last ? formatDate(last) : v.standortName}</span>
                  </>
                ),
                action: {
                  label: tx('Durchsicht'),
                  onClick: () => crud.stockarbeiten.openCreate({
                    volk: v.record_id,
                    datum: format(clock, "yyyy-MM-dd'T'HH:mm"),
                    art: ['durchsicht'],
                  }),
                },
              }))}
              onItemClick={id => {
                const rec = bienenvoelker.find(v => v.record_id === id);
                if (rec) crud.bienenvoelker.openDetail(rec);
              }}
              empty={{ text: tx('Alle aktiven Völker wurden in den letzten zwei Wochen durchgesehen.') }}
            />
            <WorkList
              title={tx('Offene Zahlungen')}
              items={unbezahlt.map(v => ({
                id: v.record_id,
                title: [v.fields.kaeufer_vorname, v.fields.kaeufer_nachname].filter(Boolean).join(' ') || '—',
                secondLine: (
                  <>
                    <span className="font-medium text-amber-600">{formatCurrency(v.fields.preis_gesamt ?? 0)}</span>
                    <span className="text-muted-foreground"> · {formatDate(v.fields.verkaufsdatum)}</span>
                  </>
                ),
                action: { label: tx('Bezahlt'), onClick: () => markPaid(v) },
              }))}
              onItemClick={id => {
                const rec = honigverkaeufe.find(v => v.record_id === id);
                if (rec) crud.honigverkaeufe.openDetail(rec);
              }}
              empty={{
                text: tx('Alles bezahlt.'),
                action: crud.honigverkaeufe.canWrite
                  ? { label: tx('Verkauf erfassen'), onClick: () => crud.honigverkaeufe.openCreate({ verkaufsdatum: todayKey }) }
                  : undefined,
              }}
            />
            <ChartWidget<Honigernten>
              title={tx('Honigernte nach Sorte')}
              rows={chartRows}
              dimension={{ kind: 'category', accessor: r => r.data.fields.honigsorte, label: tx('Sorte') }}
              measure={{ aggregate: 'sum', label: tx('Erntemenge'), value: r => r.data.fields.menge_kg ?? null, format: 'number' }}
              interaction={{
                mode: 'drill',
                onSegmentClick: seg => {
                  const rec = honigernten.find(e => `honigernten:${e.record_id}` === seg.rowIds[0]);
                  if (rec) crud.honigernten.openDetail(rec);
                },
              }}
            />
          </>
        }
      />
      {crud.surfaces}
    </div>
  );
}
