'use client';

import type { Content, CustomTableLayout, TableCell, TDocumentDefinitions } from 'pdfmake/interfaces';
import type { PayslipData } from '@/lib/salary';

const PURPLE = '#32162F';
const GOLD = '#E0A33A';
const BLUE = '#1E8FBF';
const CREAM = '#F6F0E4';
const PAGE_W = 595.28; // A4 width; the height fits the content.
const SIDE = 36;

let logo: Promise<string> | null = null;
/** public/letter-logo.png as a data URL (cached). */
function loadLogo(): Promise<string> {
  logo ??= fetch('/letter-logo.png')
    .then((res) => { if (!res.ok) throw new Error('Logo not found.'); return res.blob(); })
    .then((blob) => new Promise<string>((resolve, reject) => {
      const r = new FileReader();
      r.onload = () => resolve(r.result as string);
      r.onerror = () => reject(r.error);
      r.readAsDataURL(blob);
    }));
  logo.catch(() => { logo = null; });
  return logo;
}

/** Draws the payslip as a PDF in the browser. */
export async function buildPayslipPdf(d: PayslipData): Promise<Blob> {
  const [{ default: pdfMake }, { default: vfs }, img] = await Promise.all([
    import('pdfmake/build/pdfmake'),
    import('pdfmake/build/vfs_fonts'),
    loadLogo(),
  ]);
  pdfMake.addVirtualFileSystem(vfs);
  return pdfMake.createPdf(doc(d, img)).getBlob();
}

const hl = (text: string | number): Content => ({ text: String(text), bold: true, color: PURPLE });

function doc(d: PayslipData, img: string): TDocumentDefinitions {
  return {
    info: { title: `Payslip - ${d.name} - ${d.month}`, author: 'Wealth Pharma Private Limited' },
    pageSize: { width: PAGE_W, height: 'auto' },
    pageMargins: [0, 0, 0, 0],
    defaultStyle: { font: 'Roboto', fontSize: 9.75, color: '#222222' },
    content: [header(d, img), body(d), footer()],
  };
}

function header(d: PayslipData, img: string): Content {
  return {
    stack: [
      {
        columns: [
          { image: img, fit: [44, 44], width: 40 },
          { width: '*', margin: [10, 7, 0, 0], stack: [
            { text: 'WEALTH PHARMA PRIVATE LIMITED', bold: true, color: PURPLE, fontSize: 15, characterSpacing: 1.1 },
            { text: 'Serving people, Healing lives', italics: true, color: GOLD, fontSize: 9, margin: [0, 2, 0, 0] },
          ] },
          { width: 'auto', alignment: 'right', margin: [0, 9, 0, 0], stack: [
            { text: 'PAYSLIP', bold: true, color: PURPLE, fontSize: 13.5, characterSpacing: 1.5 },
            { text: d.month, color: '#555555', fontSize: 9, margin: [0, 2, 0, 0] },
          ] },
        ],
        margin: [SIDE, 13, SIDE, 10],
      },
      { canvas: [
        { type: 'rect', x: 0, y: 0, w: PAGE_W, h: 2.25, color: GOLD },
        { type: 'rect', x: 0, y: 2.25, w: PAGE_W, h: 1.1, color: BLUE },
      ] },
    ],
  };
}

function body(d: PayslipData): Content {
  const k = (text: string): TableCell => ({ text, bold: true, color: '#FFFFFF', fillColor: PURPLE });
  const v = (text: string | number): TableCell => ({ text: String(text), bold: true, color: PURPLE, fillColor: CREAM });
  const infoLayout: CustomTableLayout = {
    hLineWidth: (i, node) => (i === 0 || i === node.table.body.length ? 0 : 0.75),
    hLineColor: () => '#FFFFFF', vLineWidth: () => 0,
    paddingLeft: () => 6, paddingRight: () => 6, paddingTop: () => 3, paddingBottom: () => 3,
  };

  const th = (text: string, right = false): TableCell => ({ text, bold: true, color: '#FFFFFF', fillColor: PURPLE, alignment: right ? 'right' : 'left' });
  const money = (text: string): TableCell => ({ text, bold: true, color: PURPLE, alignment: 'right' });
  const tot = (text: string, right = false): TableCell => ({ text, bold: true, color: PURPLE, fillColor: CREAM, alignment: right ? 'right' : 'left' });
  const net = { bold: true, color: '#FFFFFF', fillColor: PURPLE, fontSize: 10.5 };

  return {
    margin: [SIDE, 12, SIDE, 9],
    stack: [
      { columns: [
        { text: [{ text: 'Ref: ', bold: true }, hl(d.ref)] },
        { text: [{ text: 'Date: ', bold: true }, hl(d.date)], alignment: 'right' },
      ], margin: [0, 0, 0, 8] },
      {
        table: {
          widths: [100, '*', 100, '*'],
          body: [
            [k('Employee Name'), v(d.name), k('Employee ID'), v(d.empId)],
            [k('Designation'), v(d.desig), k('Department'), v(d.dept)],
            [k('Headquarters'), v(d.hq), k('Date of Joining'), v(d.doj)],
            [k('Bank A/c'), v(d.bank), k('PAN'), v(d.pan)],
            [k('Days in Month'), v(d.days), k('Paid Days / LOP'), v(`${d.paidDays} / ${d.lopDays}`)],
          ],
        },
        layout: infoLayout,
      },
      {
        margin: [0, 10, 0, 0],
        table: {
          widths: ['*', 90, '*', 90],
          body: [
            [th('Earnings'), th('Amount (Rs.)', true), th('Deductions'), th('Amount (Rs.)', true)],
            ['Basic Salary', money(d.basic), 'Professional Tax', money(d.pt)],
            ['House Rent Allowance (HRA)', money(d.hra), `Loss of Pay (${d.lopDays} day${d.lopDays === 1 ? '' : 's'})`, money(d.lopAmt)],
            ['Conveyance / Special Allowance', money(d.spl), '', ''],
            [tot('Gross Earnings (A)'), tot(d.gross, true), tot('Total Deductions (B)'), tot(d.totalDed, true)],
            [{ text: 'NET PAY (A − B)', colSpan: 3, ...net }, {}, {}, { text: d.net, alignment: 'right', ...net }],
            [{ text: ['In Words: Rupees ', hl(d.words), ' Only'], colSpan: 4 }, {}, {}, {}],
          ],
        },
        layout: {
          hLineWidth: () => 0.75, vLineWidth: () => 0.75, hLineColor: () => '#CCCCCC', vLineColor: () => '#CCCCCC',
          paddingLeft: () => 6, paddingRight: () => 6, paddingTop: () => 3, paddingBottom: () => 3,
        },
      },
      { margin: [0, 8, 0, 0], fontSize: 8.5, color: '#555555', alignment: 'justify', stack: [
        ...(d.insNote ? [d.insNote] : []),
        '* This is a computer-generated payslip and does not need a signature.',
      ] },
    ],
  };
}

function footer(): Content {
  return {
    table: { widths: [PAGE_W], body: [[{
      alignment: 'center',
      stack: [
        { text: 'WEALTH PHARMA PRIVATE LIMITED', bold: true, color: GOLD, fontSize: 9, characterSpacing: 0.75 },
        { text: 'Regd. Office: New Balaji Nagar-South, Mumbai, Maharashtra, India   |   CIN: U46497MR2026PTC477618', color: '#FFFFFF', fontSize: 7.5 },
        { text: 'Ph: +91 63022 70347   |   Web: www.wealthpharmaindia.com   |   Email: support.wealthpharma@gmail.com', color: '#FFFFFF', fontSize: 7.5 },
      ],
    }]] },
    layout: {
      hLineWidth: () => 0, vLineWidth: () => 0, fillColor: () => PURPLE,
      paddingLeft: () => 0, paddingRight: () => 0, paddingTop: () => 4, paddingBottom: () => 4,
    },
  };
}
