import * as XLSX from 'xlsx';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { formatDateTime, formatHours } from './parse';
import type { Incident } from './types';

export interface ReportTable {
  title: string;
  headers: string[];
  rows: (string | number | null)[][];
}

function download(blob: Blob, filename: string) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

export const stamp = () => new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-');

function safeSheetName(s: string, used: Set<string>) {
  let n = s.replace(/[\\/?*[\]:]/g, ' ').slice(0, 31) || 'Sheet';
  let i = 2;
  while (used.has(n)) n = `${n.slice(0, 28)} ${i++}`;
  used.add(n);
  return n;
}

export function exportXlsx(filename: string, tables: ReportTable[], meta?: string[][]) {
  const wb = XLSX.utils.book_new();
  const used = new Set<string>();
  if (meta?.length) XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(meta), safeSheetName('Report Info', used));
  for (const t of tables) {
    const ws = XLSX.utils.aoa_to_sheet([t.headers, ...t.rows]);
    ws['!cols'] = t.headers.map((h, i) => ({ wch: Math.min(48, Math.max(h.length, ...t.rows.slice(0, 200).map((r) => String(r[i] ?? '').length)) + 2) }));
    XLSX.utils.book_append_sheet(wb, ws, safeSheetName(t.title, used));
  }
  const out = XLSX.write(wb, { bookType: 'xlsx', type: 'array', compression: true });
  download(new Blob([out], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), `${filename}.xlsx`);
}

function csvCell(v: unknown) {
  const s = v === null || v === undefined ? '' : String(v);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function exportCsv(filename: string, tables: ReportTable[]) {
  const parts: string[] = [];
  for (const t of tables) {
    if (tables.length > 1) parts.push(csvCell(t.title));
    parts.push(t.headers.map(csvCell).join(','));
    for (const r of t.rows) parts.push(r.map(csvCell).join(','));
    if (tables.length > 1) parts.push('');
  }
  download(new Blob(['﻿' + parts.join('\r\n')], { type: 'text/csv;charset=utf-8' }), `${filename}.csv`);
}

export function exportPdf(title: string, filename: string, tables: ReportTable[], meta: string[][] = []) {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'pt', format: 'a4' });
  const W = doc.internal.pageSize.getWidth();
  doc.setFillColor(11, 37, 89);
  doc.rect(0, 0, W, 54, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(16);
  doc.text(title, 32, 34);
  doc.setFontSize(9);
  doc.text(`Generated ${new Date().toLocaleString()}`, W - 32, 34, { align: 'right' });
  doc.setTextColor(40, 40, 40);
  let y = 74;
  if (meta.length) {
    doc.setFontSize(8.5);
    for (const [k, v] of meta) {
      doc.text(`${k}: ${v}`, 32, y);
      y += 12;
    }
    y += 6;
  }
  const H = doc.internal.pageSize.getHeight();
  for (const t of tables) {
    const maxRows = 2000;
    if (y > H - 90) {
      doc.addPage();
      y = 40;
    }
    doc.setFontSize(11);
    doc.setTextColor(11, 37, 89);
    doc.text(t.title, 32, y);
    doc.setTextColor(40, 40, 40);
    autoTable(doc, {
      startY: y + 8,
      head: [t.headers],
      body: t.rows.slice(0, maxRows).map((r) => r.map((c) => (c === null || c === undefined ? '' : String(c)))),
      styles: { fontSize: t.headers.length > 10 ? 6 : 7.5, cellPadding: 3, overflow: 'linebreak' },
      headStyles: { fillColor: [18, 51, 111], textColor: 255 },
      alternateRowStyles: { fillColor: [245, 248, 253] },
      margin: { left: 32, right: 32 },
      showHead: 'everyPage',
    });
    y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 30;
    if (t.rows.length > maxRows) {
      doc.setFontSize(8);
      doc.text(`(${t.rows.length - maxRows} more rows omitted in PDF – use Excel/CSV for the full table)`, 32, y - 16);
    }
  }
  const pages = doc.getNumberOfPages();
  for (let p = 1; p <= pages; p++) {
    doc.setPage(p);
    doc.setFontSize(8);
    doc.setTextColor(120);
    doc.text(`Page ${p} of ${pages}`, W - 32, H - 16, { align: 'right' });
  }
  doc.save(`${filename}.pdf`);
}

/** All original columns + source metadata + standardized values, for full-fidelity export. */
export function incidentsToTable(incs: Incident[], columns: string[], title = 'Incidents'): ReportTable {
  const headers = ['Source File', 'Sheet', 'Excel Row', 'Uploaded At', ...columns, 'Analysis Date', 'Resolution Duration (hrs, standardized)', 'Up Time (hrs, standardized)', 'Status Class'];
  const rows = incs.map((i) => [
    i.sourceFile,
    i.sheet,
    i.row,
    i.uploadedAt,
    ...columns.map((c) => {
      const v = i.data[c];
      return v === null || v === undefined ? '' : typeof v === 'boolean' ? String(v) : v;
    }),
    formatDateTime(i.date),
    i.resHrs === null ? '' : Number(i.resHrs.toFixed(3)),
    i.upHrs === null ? '' : Number(i.upHrs.toFixed(3)),
    i.statusClass,
  ]);
  return { title, headers, rows };
}

export const hrs = (h: number | null) => (h === null ? '' : Number(h.toFixed(2)));
export const hrsText = formatHours;
