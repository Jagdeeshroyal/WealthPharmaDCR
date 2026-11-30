// Reads the first sheet of an .xlsx file in the browser. No dependencies: unzips with
// DecompressionStream and parses the sheet XML with DOMParser.

export type XCell = string | number | boolean | null;

async function inflate(data: Uint8Array): Promise<Uint8Array> {
  const stream = new Blob([data as BlobPart]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

async function unzip(buf: ArrayBuffer): Promise<Map<string, () => Promise<Uint8Array>>> {
  const v = new DataView(buf), bytes = new Uint8Array(buf);
  let eocd = -1;
  for (let i = buf.byteLength - 22; i >= Math.max(0, buf.byteLength - 65557); i--) if (v.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) throw new Error('not a zip');
  const count = v.getUint16(eocd + 10, true);
  let p = v.getUint32(eocd + 16, true);
  const files = new Map<string, () => Promise<Uint8Array>>();
  const dec = new TextDecoder();
  for (let n = 0; n < count; n++) {
    if (v.getUint32(p, true) !== 0x02014b50) throw new Error('bad zip');
    const method = v.getUint16(p + 10, true), size = v.getUint32(p + 20, true);
    const nameLen = v.getUint16(p + 28, true), extraLen = v.getUint16(p + 30, true), commentLen = v.getUint16(p + 32, true);
    const local = v.getUint32(p + 42, true);
    const name = dec.decode(bytes.subarray(p + 46, p + 46 + nameLen));
    const start = local + 30 + v.getUint16(local + 26, true) + v.getUint16(local + 28, true);
    const raw = bytes.subarray(start, start + size);
    files.set(name.replace(/^\/+/, ''), () => (method === 0 ? Promise.resolve(raw) : method === 8 ? inflate(raw) : Promise.reject(new Error('unsupported compression'))));
    p += 46 + nameLen + extraLen + commentLen;
  }
  return files;
}

const parse = (text: string) => new DOMParser().parseFromString(text, 'application/xml');
const els = (node: Document | Element, tag: string) => Array.from(node.getElementsByTagNameNS('*', tag));
const textOf = (node: Element) => els(node, 't').map((t) => t.textContent ?? '').join('');

/** Column letters → 0-based index ("A1" → 0, "AB7" → 27). */
const colIndex = (ref: string) => { let n = 0; for (const ch of ref.replace(/\d+$/, '')) n = n * 26 + ch.charCodeAt(0) - 64; return n - 1; };

/** Returns the first worksheet as rows of cell values (row 0 is the header). */
export async function readXlsx(file: File): Promise<XCell[][]> {
  const files = await unzip(await file.arrayBuffer());
  const read = async (path: string) => { const f = files.get(path); return f ? new TextDecoder().decode(await f()) : null; };

  // First sheet's path, via workbook.xml + its relationships.
  let sheetPath = 'xl/worksheets/sheet1.xml';
  const wb = await read('xl/workbook.xml'), rels = await read('xl/_rels/workbook.xml.rels');
  if (wb && rels) {
    const sheet = els(parse(wb), 'sheet')[0];
    const rid = sheet?.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'id') ?? sheet?.getAttribute('r:id');
    const target = els(parse(rels), 'Relationship').find((r) => r.getAttribute('Id') === rid)?.getAttribute('Target');
    if (target) sheetPath = target.startsWith('/') ? target.slice(1) : `xl/${target.replace(/^\.\//, '')}`;
  }

  const ssXml = await read('xl/sharedStrings.xml');
  const shared = ssXml ? els(parse(ssXml), 'si').map(textOf) : [];
  const sheetXml = await read(sheetPath);
  if (!sheetXml) throw new Error('no sheet');

  const rows: XCell[][] = [];
  for (const row of els(parse(sheetXml), 'row')) {
    const r = Number(row.getAttribute('r')) - 1 || rows.length;
    const out: XCell[] = [];
    for (const c of els(row, 'c')) {
      const ref = c.getAttribute('r');
      const i = ref ? colIndex(ref) : out.length;
      const t = c.getAttribute('t');
      const v = els(c, 'v')[0]?.textContent ?? null;
      out[i] = t === 's' ? shared[Number(v)] ?? ''
        : t === 'inlineStr' ? textOf(c)
        : t === 'str' || t === 'e' ? v
        : t === 'b' ? v === '1'
        : v === null || v === '' ? null : Number(v);
    }
    rows[r] = Array.from(out, (x) => x ?? null);
  }
  return Array.from(rows, (x) => x ?? []);
}

/** Excel date serial (days since 1899-12-30) → 'YYYY-MM-DD'. */
export function serialToYmd(n: number): string {
  return new Date(Date.UTC(1899, 11, 30) + Math.round(n) * 864e5).toISOString().slice(0, 10);
}
