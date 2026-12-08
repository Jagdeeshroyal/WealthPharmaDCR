/** Salary rules, same as the HR panel (no PF / ESI / gratuity / statutory bonus at present).
 *  Gross = in-hand + Professional Tax; CTC = gross + company-paid insurance.
 *  Basic = 50% of CTC (capped at gross), HRA = 40% of Basic, rest = Conveyance / Special. */
export interface SalarySplit {
  inhand: number; pt: number; ins: number;
  basic: number; hra: number; spl: number; gross: number; ctc: number;
}

export const num = (v: unknown): number => {
  const n = parseFloat(String(v ?? '').replace(/,/g, ''));
  return Number.isFinite(n) && n > 0 ? n : 0;
};

export function splitSalary(inhandRaw: unknown, ptRaw: unknown, insRaw: unknown): SalarySplit {
  const inhand = num(inhandRaw), pt = num(ptRaw), ins = num(insRaw);
  const gross = inhand + pt;
  const ctc = gross + ins;
  const basic = Math.min(Math.round(ctc / 2), gross);
  let hra = Math.round(basic * 0.4);
  let spl = gross - basic - hra;
  if (spl < 0) { hra += spl; spl = 0; }
  return { inhand, pt, ins, basic, hra, spl, gross, ctc };
}

/** 20200 -> "20,200.00" */
export const rs = (n: number): string => n.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

const ONES = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve',
  'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];
const TENS = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];
const w2 = (n: number) => (n < 20 ? ONES[n] : TENS[Math.floor(n / 10)] + (n % 10 ? ' ' + ONES[n % 10] : ''));
const w3 = (n: number) =>
  (n >= 100 ? ONES[Math.floor(n / 100)] + ' Hundred' + (n % 100 ? ' ' : '') : '') + (n % 100 ? w2(n % 100) : '');

/** Indian-system amount in words: 240000 -> "Two Lakh Forty Thousand". */
export function amountInWords(value: number): string {
  let n = Math.round(value);
  if (!n) return 'Zero';
  const parts: string[] = [];
  const crore = Math.floor(n / 1e7); n %= 1e7;
  const lakh = Math.floor(n / 1e5); n %= 1e5;
  const thousand = Math.floor(n / 1e3); n %= 1e3;
  if (crore) parts.push(amountInWords(crore) + ' Crore');
  if (lakh) parts.push(w2(lakh) + ' Lakh');
  if (thousand) parts.push(w2(thousand) + ' Thousand');
  if (n) parts.push(w3(n));
  return parts.join(' ');
}

/** Everything printed on a payslip, already formatted. Built on the server, drawn into a PDF in the browser. */
export interface PayslipData {
  fileName: string;
  ref: string; date: string; month: string;
  name: string; empId: string; desig: string; dept: string; hq: string; doj: string;
  bank: string; pan: string; days: number; paidDays: number; lopDays: number;
  basic: string; hra: string; spl: string; gross: string;
  pt: string; lopAmt: string; totalDed: string; net: string; words: string;
  /** Company-paid insurance note, when the employee has insurance in their CTC. */
  insNote: string | null;
}
