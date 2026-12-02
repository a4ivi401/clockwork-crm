import { Button, Input, Label, TextArea, TextField, toast } from '@heroui/react';
import { AlertTriangle, Download, RefreshCw } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import {
  exportDownloadUrl, useExchangeRate, useExportActions, useExportDefaults, useExports, useProjects, useReportPreview,
} from '../../api/hooks';
import type { ExportRequest, ReportDetail, ReportSnapshot } from '../../api/types';
import { DateRangePicker, formatRange, standardPresets, type DateRange, type Preset } from '../../components/DateRangePicker';
import { download } from '../../lib/download';
import { toastError } from '../../lib/errors';
import { decimal2, dmy, isoDate, money, parseNumber, uah } from '../../lib/format';
import { useDebounced } from '../../lib/useDebounced';
import { PageHeader } from '../layout/AppShell';
import { LOCALES, t, type Locale } from '../../i18n';
import { lastReportLanguage, rememberReportLanguage, REPORT_LABELS } from '../../i18n/report';

interface Fields {
  reportNumber: string;
  executor: string;
  client: string;
  hourlyRate: string;
  exchangeRate: string;
  paymentDetails: string;
}

const nextDay = (iso: string) => {
  const [y, m, d] = iso.split('-').map(Number) as [number, number, number];
  return isoDate(new Date(y, m - 1, d + 1));
};

/** Frame 05: parameters on the left, live preview of the xlsx on the right. */
export function NewReportPage() {
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const { data: projects = [] } = useProjects();
  const projectId = params.get('projectId') ?? projects[0]?.id ?? '';
  const { data: defaults } = useExportDefaults(projectId || undefined);
  const { data: history = [] } = useExports(projectId || undefined);
  const today = isoDate(new Date());
  const rate = useExchangeRate(today);
  const actions = useExportActions();

  const [range, setRange] = useState<DateRange>(() => standardPresets()[0]!.range!);
  const [detail, setDetail] = useState<ReportDetail>('task');
  const [language, setLanguage] = useState<Locale>(lastReportLanguage);
  const [f, setF] = useState<Fields>({ reportNumber: '', executor: '', client: '', hourlyRate: '', exchangeRate: '', paymentDetails: '' });
  const [rateTouched, setRateTouched] = useState(false);

  // Fill from server defaults whenever the project changes.
  useEffect(() => {
    if (!defaults) return;
    setF((s) => ({
      ...s,
      reportNumber: String(defaults.reportNumber),
      executor: defaults.executor,
      client: defaults.client,
      hourlyRate: String(defaults.hourlyRate),
      paymentDetails: defaults.paymentDetails,
    }));
  }, [defaults]);

  useEffect(() => {
    if (rate.data && !rateTouched) setF((s) => ({ ...s, exchangeRate: String(rate.data) }));
  }, [rate.data, rateTouched]);

  useEffect(() => {
    if (rate.isError) toast.warning(t('Курс НБУ недоступен'), { description: t('Введите курс вручную или оставьте пустым — сумма в гривнах не попадёт в отчёт.') });
  }, [rate.isError]);

  const lastReport = history.reduce<(typeof history)[number] | undefined>((a, r) => (!a || r.periodTo > a.periodTo ? r : a), undefined);
  const presets: Preset[] = useMemo(
    () => [
      {
        id: 'since-last',
        label: t('С последнего отчёта'),
        range: lastReport && nextDay(lastReport.periodTo) <= today ? { from: nextDay(lastReport.periodTo), to: today } : null,
      },
      ...standardPresets(),
    ],
    [lastReport, today],
  );

  const req = useMemo<ExportRequest | null>(() => {
    if (!projectId) return null;
    const n = parseNumber(f.reportNumber);
    const hr = parseNumber(f.hourlyRate);
    const xr = parseNumber(f.exchangeRate);
    return {
      projectId,
      from: range.from,
      to: range.to,
      detail,
      language,
      reportNumber: n && n > 0 ? Math.round(n) : undefined,
      executor: f.executor,
      client: f.client,
      hourlyRate: hr ?? undefined,
      exchangeRate: xr && xr > 0 ? xr : null,
      paymentDetails: f.paymentDetails,
    };
  }, [projectId, range, detail, language, f]);

  const debounced = useDebounced(req, 350);
  const preview = useReportPreview(debounced);
  const set = (k: keyof Fields) => (v: string) => setF((s) => ({ ...s, [k]: v }));

  const save = () => {
    if (!req) return;
    rememberReportLanguage(language);
    actions.create.mutate(req, {
      onSuccess: (rec) => {
        download(exportDownloadUrl(rec.id));
        toast.success(t('Отчёт №{n} сохранён', { n: rec.reportNumber }), { description: t('Файл скачивается, запись добавлена в историю') });
        navigate('/reports');
      },
      onError: (e) => toastError(e, t('Не удалось сформировать отчёт')),
    });
  };

  const empty = preview.data && preview.data.rows.length === 0;

  return (
    <>
      <PageHeader
        title={t('Новый отчёт')}
        subtitle={<Link to="/reports" className="hover:text-ink">{t('← История отчётов')}</Link>}
        actions={
          <Button isPending={actions.create.isPending} isDisabled={!req || !!empty || preview.isFetching} onPress={save}>
            <Download size={15} /> {t('Сохранить и скачать .xlsx')}
          </Button>
        }
      />

      <div className="grid grid-cols-[380px_minmax(0,1fr)] items-start gap-8 max-xl:grid-cols-1">
        <div className="flex flex-col gap-5 rounded-xl border border-line bg-card p-5">
          <label className="flex flex-col gap-1.5">
            <span className="text-xs font-medium text-ink-2">{t('Проект')}</span>
            <select
              value={projectId}
              onChange={(e) =>
                setParams((p) => {
                  const n = new URLSearchParams(p);
                  n.set('projectId', e.target.value);
                  return n;
                }, { replace: true })
              }
              className="h-10 rounded-[var(--field-radius)] border border-line bg-card px-3 text-sm outline-none focus:border-ink"
            >
              {projects.map((p) => (
                <option key={p.id} value={p.id}>{p.name}</option>
              ))}
            </select>
          </label>
          <div className="flex flex-col gap-1.5">
            <span className="text-xs font-medium text-ink-2">{t('Период')}</span>
            <DateRangePicker value={range} onChange={setRange} presets={presets} projectId={projectId || undefined} />
            {lastReport && (
              <span className="text-xs text-ink-3">
                {t('Прошлый отчёт №{n}:', { n: lastReport.reportNumber })} {formatRange({ from: lastReport.periodFrom, to: lastReport.periodTo })}
              </span>
            )}
          </div>
          <div className="flex flex-col gap-1.5">
            <span className="text-xs font-medium text-ink-2">{t('Детализация строк')}</span>
            <div className="grid grid-cols-2 rounded-lg bg-wash p-0.5">
              {(['task', 'subtask'] as const).map((d) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => setDetail(d)}
                  className={`rounded-md py-1.5 text-[13px] ${detail === d ? 'bg-card font-medium shadow-[0_1px_2px_rgba(0,0,0,0.06)]' : 'text-ink-2'}`}
                >
                  {d === 'task' ? t('По задачам') : t('По подзадачам')}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-col gap-1.5">
            <span className="text-xs font-medium text-ink-2">{t('Язык отчёта')}</span>
            <div className="grid grid-cols-3 rounded-lg bg-wash p-0.5" role="radiogroup" aria-label={t('Язык отчёта')}>
              {LOCALES.map((l) => (
                <button
                  key={l.id}
                  type="button"
                  role="radio"
                  aria-checked={language === l.id}
                  onClick={() => setLanguage(l.id)}
                  className={`rounded-md py-1.5 text-[13px] ${language === l.id ? 'bg-card font-medium shadow-[0_1px_2px_rgba(0,0,0,0.06)]' : 'text-ink-2'}`}
                >
                  {l.label}
                </button>
              ))}
            </div>
          </div>

          <div className="h-px bg-line" />

          <div className="grid grid-cols-2 gap-3">
            <TextField value={f.reportNumber} onChange={set('reportNumber')}>
              <Label className="text-xs font-medium text-ink-2">{t('№ отчёта')}</Label>
              <Input inputMode="numeric" className="num" />
            </TextField>
            <TextField value={f.hourlyRate} onChange={set('hourlyRate')}>
              <Label className="text-xs font-medium text-ink-2">{t('Ставка, $/ч')}</Label>
              <Input inputMode="decimal" className="num" />
            </TextField>
          </div>
          <TextField value={f.executor} onChange={set('executor')}>
            <Label className="text-xs font-medium text-ink-2">{t('Исполнитель')}</Label>
            <Input />
          </TextField>
          <TextField value={f.client} onChange={set('client')}>
            <Label className="text-xs font-medium text-ink-2">{t('Заказчик')}</Label>
            <Input />
          </TextField>
          <TextField value={f.exchangeRate} onChange={(v) => { setRateTouched(true); set('exchangeRate')(v); }}>
            <Label className="flex items-center justify-between text-xs font-medium text-ink-2">
              <span>{t('Курс USD/UAH')}</span>
              {rate.data && (
                <span className="font-normal text-ink-3">
                  {t('НБУ на {date}:', { date: dmy(today) })} <span className="num">{rate.data}</span>
                  {rateTouched && String(rate.data) !== f.exchangeRate && (
                    <button type="button" className="ml-1.5 inline-flex items-center gap-1 text-ink-2 hover:text-ink" onClick={() => { setRateTouched(false); set('exchangeRate')(String(rate.data)); }}>
                      <RefreshCw size={11} /> {t('вернуть')}
                    </button>
                  )}
                </span>
              )}
            </Label>
            <Input inputMode="decimal" className="num" placeholder={rate.isError ? t('Недоступен — введите вручную') : ''} />
          </TextField>
          <TextField value={f.paymentDetails} onChange={set('paymentDetails')}>
            <Label className="text-xs font-medium text-ink-2">{t('Реквизиты для оплаты')}</Label>
            <TextArea rows={3} className="text-[13px]" />
          </TextField>
        </div>

        <ReportPreview snapshot={preview.data} loading={preview.isFetching} error={preview.error} />
      </div>
    </>
  );
}

function ReportPreview({ snapshot: s, loading, error }: { snapshot?: ReportSnapshot; loading: boolean; error: unknown }) {
  if (error) {
    return (
      <div className="flex items-center gap-2 rounded-xl border border-line bg-card p-6 text-sm text-timer">
        <AlertTriangle size={16} /> {error instanceof Error ? error.message : t('Ошибка превью')}
      </div>
    );
  }
  if (!s) return <div className="h-96 animate-pulse rounded-xl border border-line bg-card" />;

  // Preview speaks the report's language, not the UI's.
  const L = REPORT_LABELS[s.language ?? 'uk'];
  const head: Array<[string, string]> = [
    [L.number, String(s.reportNumber)],
    [L.period, `${dmy(s.periodFrom)} – ${dmy(s.periodTo)}`],
    [L.executor, s.executor],
    [L.client, s.client],
    [L.rate, decimal2(s.hourlyRate)],
    [L.exchangeRate, s.exchangeRate ? String(s.exchangeRate) : '—'],
    [L.paymentDetails, s.paymentDetails],
  ];

  return (
    <div className={`flex flex-col gap-4 transition-opacity ${loading ? 'opacity-60' : ''}`}>
      <div className="grid grid-cols-3 gap-3">
        <Stat label={L.totalHours} value={decimal2(s.totals.hours)} />
        <Stat label={L.dueUsd} value={money(s.totals.usd)} />
        <Stat label={L.dueUah} value={s.totals.uah !== null ? uah(s.totals.uah) : '—'} />
      </div>
      <div className="overflow-hidden rounded-xl border border-line bg-card">
        <div className="border-b border-line bg-[#FAF9F7] px-5 py-3 text-[13px] font-semibold">{L.title}</div>
        <dl className="grid grid-cols-[160px_minmax(0,1fr)] gap-x-4 gap-y-1.5 px-5 py-4 text-[13px]">
          {head.map(([k, v]) => (
            <div key={k} className="contents">
              <dt className="text-ink-3">{k}</dt>
              <dd className="whitespace-pre-line">{v || <span className="text-ink-3">—</span>}</dd>
            </div>
          ))}
        </dl>
        <div className="border-t border-line px-5 pt-4 pb-2 text-[13px] font-semibold">{L.tasks}</div>
        {s.rows.length === 0 ? (
          <div className="px-5 pb-8 pt-4 text-center text-sm text-ink-3">{t('За выбранный период нет закрытых записей времени')}</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-[13px]">
              <thead>
                <tr className="border-y border-line bg-[#FAF9F7] text-left text-xs text-ink-2">
                  <th className="px-5 py-2 font-medium">{L.columns[0]}</th>
                  <th className="px-3 py-2 font-medium">{L.columns[1]}</th>
                  <th className="px-3 py-2 font-medium">{L.columns[2]}</th>
                  <th className="px-3 py-2 text-right font-medium">{L.columns[3]}</th>
                  <th className="px-3 py-2 text-right font-medium">{L.columns[4]}</th>
                  <th className="px-5 py-2 font-medium">{L.columns[5]}</th>
                </tr>
              </thead>
              <tbody>
                {s.rows.map((r, i) => (
                  <tr key={i} className="border-b border-line align-top last:border-0">
                    <td className="num px-5 py-2 whitespace-nowrap text-ink-2">{dmy(r.date)}</td>
                    <td className="px-3 py-2 text-ink-2">{r.stage}</td>
                    <td className="px-3 py-2">{r.task}</td>
                    <td className="num px-3 py-2 text-right">{decimal2(r.hours)}</td>
                    <td className="num px-3 py-2 text-right">{decimal2(r.hours * s.hourlyRate)}</td>
                    <td className="px-5 py-2 text-xs text-ink-2">{r.comment}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex flex-col gap-1 rounded-xl border border-line bg-card px-4 py-3">
      <span className="text-xs text-ink-3">{label}</span>
      <span className="num text-lg font-medium">{value}</span>
    </div>
  );
}
