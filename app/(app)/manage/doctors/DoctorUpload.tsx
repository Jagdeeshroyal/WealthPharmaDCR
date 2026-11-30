'use client';

import { useRef, useState } from 'react';
import { findExistingDoctors, uploadDoctors, type DoctorInput } from '../../../actions';
import { checkDoctor, doctorKey, MAX_UPLOAD_ROWS, stripDr } from '@/lib/doctorRules';
import { readXlsx, serialToYmd, type XCell } from '@/lib/readXlsx';
import SavedModal from '../../SavedModal';
import { useSubmit } from '../../useSubmit';
import UploadTable, { type PreviewRow } from './UploadTable';

type Field = keyof Omit<DoctorInput, 'townId'> | 'territory';
const HEADERS: Record<string, Field> = {
  doctorname: 'name', name: 'name', doctor: 'name',
  speciality: 'specialization', specialty: 'specialization', specialization: 'specialization',
  medicalshopname: 'medicalShopName', medicalshop: 'medicalShopName', shopname: 'medicalShopName',
  medicalshopnumber: 'medicalShopNumber', shopnumber: 'medicalShopNumber',
  territory: 'territory', town: 'territory',
  address: 'address',
  mobilenumber: 'mobile', mobile: 'mobile', phone: 'mobile', phonenumber: 'mobile',
  dateofbirth: 'dob', dob: 'dob', birthdate: 'dob',
  marriagedate: 'anniversary', anniversary: 'anniversary', dateofmarriage: 'anniversary',
  players: 'players', supportvalue: 'supportValue', support: 'supportValue', visits: 'visits',
};
const REQUIRED: [Field, string][] = [['name', 'Doctor name'], ['specialization', 'Speciality'], ['medicalShopName', 'Medical shop name'], ['territory', 'Territory']];

const text = (v: XCell) => (v === null || typeof v === 'boolean' ? '' : String(v).trim());
/** Date cell → 'YYYY-MM-DD' when recognisable, otherwise the raw text (which then fails validation). */
function dateCell(v: XCell): string {
  if (typeof v === 'number') return serialToYmd(v);
  const s = text(v);
  const m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(s);
  if (m) return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  return s;
}

interface Parsed { fileName: string; inputs: DoctorInput[]; preview: PreviewRow[]; badRows: number; skipped: number }

export default function DoctorUpload({ towns, today, isManager }: { towns: { id: number; name: string; district: string }[]; today: string; isManager: boolean }) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [reading, setReading] = useState(false);
  const [fileError, setFileError] = useState('');
  const [parsed, setParsed] = useState<Parsed | null>(null);
  const { pending, error, setError, saved, closeSaved, run } = useSubmit();

  const reset = () => { setParsed(null); setFile(null); setFileError(''); setError(''); if (fileRef.current) fileRef.current.value = ''; };
  const close = () => { reset(); setOpen(false); };

  async function check() {
    if (!file) return setFileError('Choose an Excel file first.');
    setFileError(''); setReading(true);
    try {
      if (!/\.xlsx$/i.test(file.name)) throw new Error('Upload an Excel .xlsx file. (Older .xls files: open in Excel and "Save As" .xlsx.)');
      let rows: XCell[][];
      try { rows = await readXlsx(file); } catch { throw new Error("Couldn't read this file. Make sure it's an Excel .xlsx file."); }
      const header = (rows[0] ?? []).map((h) => HEADERS[text(h).toLowerCase().replace(/[^a-z]/g, '')]);
      const missing = REQUIRED.filter(([f]) => !header.includes(f)).map(([, l]) => l);
      if (missing.length) throw new Error(`Missing column(s): ${missing.join(', ')}. Download the template to see the expected columns.`);

      const byName = new Map<string, number>();
      for (const t of towns) { byName.set(t.name.toLowerCase(), t.id); byName.set(`${t.name} (${t.district})`.toLowerCase(), t.id); }
      const townIds = new Set(towns.map((t) => t.id));
      const seen = new Map<string, number>();
      const inputs: DoctorInput[] = [], preview: PreviewRow[] = [];

      rows.slice(1).forEach((cells, i) => {
        if (!cells.some((c) => text(c))) return; // skip blank rows
        const get = (f: Field) => { const idx = header.indexOf(f); return idx < 0 ? null : cells[idx] ?? null; };
        const territory = text(get('territory'));
        const input: DoctorInput = {
          name: text(get('name')), specialization: text(get('specialization')), medicalShopName: text(get('medicalShopName')),
          medicalShopNumber: text(get('medicalShopNumber')), townId: byName.get(territory.toLowerCase()) ?? 0,
          address: text(get('address')), mobile: text(get('mobile')),
          dob: get('dob') === null ? '' : dateCell(get('dob')), anniversary: get('anniversary') === null ? '' : dateCell(get('anniversary')),
          players: text(get('players')), supportValue: text(get('supportValue')), visits: text(get('visits')),
        };
        const res = checkDoctor(input, { today, townIds });
        const errors = res.ok ? [] : res.errors.map((e) => (e === 'Select a valid territory.' ? (territory ? `Territory "${territory}" not found.` : 'Territory is required.') : e));
        const key = doctorKey(input.name, input.medicalShopName, input.townId);
        if (input.name && seen.has(key)) errors.push(`Duplicate of row ${seen.get(key)}.`); else seen.set(key, i + 2);

        inputs.push(input);
        preview.push({
          row: i + 2, name: stripDr(input.name), specialization: input.specialization, shop: input.medicalShopName, shopNumber: input.medicalShopNumber || null,
          territory, mobile: input.mobile || null, address: input.address || null, dob: input.dob || null, anniversary: input.anniversary || null,
          players: input.players || null, supportValue: input.supportValue || null, visits: input.visits || null, errors,
        });
      });
      if (!inputs.length) throw new Error('The file has no doctors below the header row.');
      if (inputs.length > MAX_UPLOAD_ROWS) throw new Error(`The file has ${inputs.length} doctors. Upload at most ${MAX_UPLOAD_ROWS} at a time.`);
      // Doctors already approved or waiting for approval are skipped, so re-uploading an export only adds new rows.
      let existing: Set<string>;
      try { existing = new Set(await findExistingDoctors([...new Set(inputs.map((d) => d.townId))])); }
      catch { throw new Error("Couldn't check for existing doctors. Please try again."); }
      const fresh: DoctorInput[] = [];
      inputs.forEach((d, i) => {
        if (!preview[i].errors?.length && existing.has(doctorKey(d.name, d.medicalShopName, d.townId))) preview[i].skip = 'ALREADY EXISTS';
        else fresh.push(d);
      });
      setOpen(false);
      setParsed({ fileName: file.name, inputs: fresh, preview, badRows: preview.filter((p) => p.errors?.length).length, skipped: preview.filter((p) => p.skip).length });
    } catch (e) {
      setFileError(e instanceof Error ? e.message : 'Could not read the file.');
    } finally {
      setReading(false);
    }
  }

  return (
    <>
      <button type="button" className="wp-button outline sm" onClick={() => setOpen(true)}>EXCEL UPLOAD</button>

      {open && (
        <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="xu-title" onKeyDown={(e) => e.key === 'Escape' && !reading && close()}>
          <div className="modal upload-modal">
            <h3 id="xu-title">Upload doctors from Excel</h3>
            <ol className="upload-steps">
              <li>
                <a className="wp-button outline sm" href="/manage/doctors/template" download>DOWNLOAD TEMPLATE</a>
                <span className="small muted">Empty sheet with all the columns — same format as Export to Excel.</span>
              </li>
              <li>
                <span className="small muted">Fill one doctor per row. Required: Doctor name, Speciality, Medical shop name, Territory. Dates as DD/MM/YYYY.</span>
              </li>
              <li>
                <input ref={fileRef} type="file" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" className="wp-input file-input"
                  onChange={(e) => { setFile(e.target.files?.[0] ?? null); setFileError(''); }} aria-label="Excel file" />
              </li>
            </ol>
            {fileError && <p className="wp-error">{fileError}</p>}
            <div className="row modal-actions">
              <button type="button" className="wp-button ghost" onClick={close} disabled={reading}>CANCEL</button>
              <button type="button" className="wp-button" onClick={check} disabled={!file || reading}>{reading ? 'CHECKING…' : 'DONE'}</button>
            </div>
          </div>
        </div>
      )}

      {parsed && (
        <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="up-title" onKeyDown={(e) => e.key === 'Escape' && !pending && close()}>
          <div className="modal wide">
            <h3 id="up-title">Review upload</h3>
            <p>
              {parsed.fileName}: <strong>{parsed.inputs.length}</strong> new doctor(s)
              {parsed.skipped > 0 && <>, <strong>{parsed.skipped}</strong> already exist and will be skipped</>}.{' '}
              {parsed.badRows
                ? <span className="wp-error">{parsed.badRows} row(s) have problems. Fix them in the file and upload again.</span>
                : !parsed.inputs.length ? <span className="wp-error">Nothing new to add.</span>
                : isManager ? 'They will be added right away.' : 'They will be sent to your manager for approval.'}
            </p>
            <div className="modal-body"><UploadTable rows={parsed.preview} /></div>
            {error && <p className="wp-error">{error}</p>}
            <div className="row modal-actions">
              <button type="button" className="wp-button ghost" onClick={() => { reset(); setOpen(true); }} disabled={pending}>BACK</button>
              <button type="button" className="wp-button" disabled={pending || parsed.badRows > 0 || parsed.inputs.length === 0}
                onClick={() => run(() => uploadDoctors(parsed.fileName, parsed.inputs), close)}>
                {pending ? 'SUBMITTING…' : `SUBMIT ${parsed.inputs.length} DOCTOR(S)`}
              </button>
            </div>
          </div>
        </div>
      )}
      {saved && <SavedModal message={saved} onOk={closeSaved} />}
    </>
  );
}
