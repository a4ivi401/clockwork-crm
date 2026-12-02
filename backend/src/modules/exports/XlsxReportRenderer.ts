import ExcelJS from 'exceljs';
import { round2 } from './ReportBuilder.js';
import { DEFAULT_REPORT_LANGUAGE, REPORT_LABELS, type ReportLabels } from './ReportLabels.js';
import type { ReportSnapshot } from './ReportSnapshot.js';

const FIRST_ROW = 17;
const SPARE_ROWS = 10; // empty rows with formulas, for manual additions (mirrors the original template)
const USD = '$#,##0.00';
const HOURS = '0.00';

/** Renders a ReportSnapshot into the "Звіт про виконані роботи" workbook layout, in the snapshot's language. */
export class XlsxReportRenderer {
  async render(s: ReportSnapshot): Promise<Buffer> {
    const L = this.labels(s);
    const wb = new ExcelJS.Workbook();
    wb.creator = 'Clockwork CRM';
    wb.created = new Date();

    const ws = wb.addWorksheet(this.sheetName(s, L));
    ws.columns = [{ width: 33 }, { width: 27 }, { width: 43 }, { width: 10 }, { width: 14 }, { width: 34 }];

    ws.getCell('A1').value = L.title;
    ws.getCell('A1').font = { bold: true, size: 14 };

    const header: Array<[string, ExcelJS.CellValue, string?]> = [
      [L.number, s.reportNumber],
      [L.period, `${this.fmtDate(s.periodFrom)} – ${this.fmtDate(s.periodTo)}`],
      [L.executor, s.executor],
      [L.client, s.client],
      [L.rate, s.hourlyRate, USD],
      [L.exchangeRate, s.exchangeRate, '0.00##'],
      [L.paymentDetails, s.paymentDetails],
    ];
    header.forEach(([label, value, fmt], i) => {
      const row = 3 + i;
      ws.getCell(`A${row}`).value = label;
      const cell = ws.getCell(`B${row}`);
      cell.value = value;
      cell.alignment = { horizontal: 'left', wrapText: true };
      if (fmt) cell.numFmt = fmt;
    });

    const lastRow = FIRST_ROW + s.rows.length + SPARE_ROWS - 1;
    const totals: Array<[number, string, string, number | null, string]> = [
      [11, L.totalHours, `SUM(D${FIRST_ROW}:D${lastRow})`, s.totals.hours, HOURS],
      [12, L.dueUsd, 'B11*B7', s.totals.usd, USD],
      [13, L.dueUah, 'B12*B8', s.totals.uah, L.uahFormat],
    ];
    for (const [row, label, formula, result, fmt] of totals) {
      ws.getCell(`A${row}`).value = label;
      ws.getCell(`A${row}`).font = { bold: true };
      const cell = ws.getCell(`B${row}`);
      cell.value = { formula, result: result ?? undefined };
      cell.font = { bold: true };
      cell.numFmt = fmt;
      cell.alignment = { horizontal: 'left' };
    }

    ws.getCell('A15').value = L.tasks;
    ws.getCell('A15').font = { bold: true };

    const headRow = ws.getRow(16);
    headRow.values = [...L.columns];
    headRow.eachCell((cell) => {
      cell.font = { bold: true };
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFEDEFF5' } };
      cell.border = { bottom: { style: 'thin', color: { argb: 'FF9CA3AF' } } };
    });

    for (let i = 0; i <= lastRow - FIRST_ROW; i++) {
      const r = FIRST_ROW + i;
      const data = s.rows[i];
      const row = ws.getRow(r);
      if (data) {
        row.getCell(1).value = this.toExcelDate(data.date);
        row.getCell(2).value = data.stage;
        row.getCell(3).value = data.task;
        row.getCell(4).value = data.hours;
        row.getCell(6).value = data.comment || null;
      }
      row.getCell(1).numFmt = 'dd.mm.yyyy';
      row.getCell(4).numFmt = HOURS;
      row.getCell(5).value = {
        formula: `IF(D${r}="","",D${r}*$B$7)`,
        result: data ? round2(data.hours * s.hourlyRate) : '',
      };
      row.getCell(5).numFmt = USD;
      row.getCell(3).alignment = { wrapText: true, vertical: 'top' };
      row.getCell(6).alignment = { wrapText: true, vertical: 'top' };
    }

    // Stage dropdown, like the original template's "Dropdown options" sheet.
    if (s.stages.length) {
      const opts = wb.addWorksheet('Dropdown options', { state: 'hidden' });
      s.stages.forEach((name, i) => (opts.getCell(`A${i + 1}`).value = name));
      for (let r = FIRST_ROW; r <= lastRow; r++) {
        ws.getCell(`B${r}`).dataValidation = {
          type: 'list',
          allowBlank: true,
          formulae: [`'Dropdown options'!$A$1:$A$${s.stages.length}`],
        };
      }
    }

    return Buffer.from(await wb.xlsx.writeBuffer());
  }

  fileName(s: ReportSnapshot): string {
    const who = s.client || s.projectName;
    const L = this.labels(s);
    return `${L.title} ${L.numberSign}${s.reportNumber} — ${who} (${this.fmtDate(s.periodFrom)}–${this.fmtDate(s.periodTo)}).xlsx`;
  }

  /** "Грудень 2026" / "December 2026" for a single-month period, otherwise a short date range. Max 31 chars, no []:*?/\ */
  private labels(s: ReportSnapshot): ReportLabels {
    return REPORT_LABELS[s.language ?? DEFAULT_REPORT_LANGUAGE];
  }

  private sheetName(s: ReportSnapshot, L: ReportLabels): string {
    const [fy, fm] = s.periodFrom.split('-');
    const [ty, tm] = s.periodTo.split('-');
    if (fy === ty && fm === tm) {
      const month = new Intl.DateTimeFormat(L.intlLocale, { month: 'long', timeZone: 'UTC' }).format(
        new Date(`${s.periodFrom}T00:00:00Z`),
      );
      return `${month[0]!.toUpperCase()}${month.slice(1)} ${fy}`;
    }
    return `${this.fmtDate(s.periodFrom)}–${this.fmtDate(s.periodTo)}`.slice(0, 31);
  }

  private fmtDate(iso: string): string {
    const [y, m, d] = iso.split('-');
    return `${d}.${m}.${y}`;
  }

  /** exceljs writes Date in UTC; midnight UTC keeps the calendar day intact. */
  private toExcelDate(iso: string): Date {
    return new Date(`${iso}T00:00:00Z`);
  }
}
