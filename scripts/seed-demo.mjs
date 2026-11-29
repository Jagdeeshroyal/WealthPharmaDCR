// Generates demo data SQL (relative to today) on stdout.
//   npm run db:seed:local   (writes .wrangler/demo-seed.sql and applies it to the local D1)
//
// 3 employees under the Administrator, 12 towns × 12 doctors, 4 towns per employee,
// ~2 months of DCRs. Re-running replaces the demo rows (fixed id ranges).
//   Ravi   — submits regularly (status OK)
//   Suresh — last DCR 9 days ago (gets the daily reminder)
//   Anil   — last DCR 16 days ago (gets blocked on next check)
import { hashPassword } from './hash-password.mjs';

const TZ = 'Asia/Kolkata';
const today = new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(new Date());
const addDays = (s, n) => { const d = new Date(`${s}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const weekday = (s) => new Date(`${s}T00:00:00Z`).getUTCDay();

let seed = 20261129;
const rand = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
const pick = (a) => a[Math.floor(rand() * a.length)];
const shuffle = (a) => { const r = [...a]; for (let i = r.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [r[i], r[j]] = [r[j], r[i]]; } return r; };
const q = (v) => (v === null || v === undefined ? 'NULL' : typeof v === 'number' ? String(v) : `'${String(v).replace(/'/g, "''")}'`);
const values = (rows) => rows.map((r) => `(${r.map(q).join(', ')})`).join(',\n');

const ADMIN = `(SELECT id FROM users WHERE email = 'admin@wealthpharma.example')`;
const PASSWORD = 'Employee123';

const employees = [
  { id: 101, name: 'Ravi Kumar', email: 'ravi@wealthpharma.example', lastDcr: 1 },
  { id: 102, name: 'Suresh Reddy', email: 'suresh@wealthpharma.example', lastDcr: 9 },
  { id: 103, name: 'Anil Sharma', email: 'anil@wealthpharma.example', lastDcr: 16 },
];

const towns = [
  ['Guntur', 'Guntur', '522001', 0], ['Tenali', 'Guntur', '522201', 28], ['Narasaraopet', 'Palnadu', '522601', 45], ['Mangalagiri', 'Guntur', '522503', 21],
  ['Vijayawada', 'NTR', '520001', 35], ['Machilipatnam', 'Krishna', '521001', 70], ['Gudivada', 'Krishna', '521301', 75], ['Eluru', 'Eluru', '534001', 95],
  ['Ongole', 'Prakasam', '523001', 115], ['Chirala', 'Bapatla', '523155', 60], ['Nellore', 'SPSR Nellore', '524001', 230], ['Kavali', 'SPSR Nellore', '524201', 180],
].map(([name, district, pincode, km], i) => ({ id: 1001 + i, name, district, pincode, km }));

const first = ['Srinivas', 'Lakshmi', 'Venkata', 'Padma', 'Ramesh', 'Anitha', 'Prasad', 'Kavitha', 'Mahesh', 'Sujatha', 'Rajesh', 'Swathi', 'Krishna', 'Madhavi', 'Naveen', 'Haritha', 'Sai', 'Divya', 'Kiran', 'Bhavani'];
const last = ['Rao', 'Reddy', 'Naidu', 'Chowdary', 'Varma', 'Sastry', 'Prasad', 'Murthy', 'Gupta', 'Raju', 'Kumar', 'Devi'];
const specs = ['General Physician', 'Cardiologist', 'Diabetologist', 'Pediatrician', 'Gynecologist', 'Orthopedic', 'Dermatologist', 'ENT Specialist', 'Pulmonologist', 'Neurologist', 'Gastroenterologist', 'Psychiatrist'];

let docId = 10001;
const doctors = towns.flatMap((t) => specs.map((spec) => ({
  id: docId++, town: t.id, first: pick(first), last: pick(last), spec,
  dob: rand() < 0.6 ? `19${60 + Math.floor(rand() * 30)}-${String(1 + Math.floor(rand() * 12)).padStart(2, '0')}-${String(1 + Math.floor(rand() * 28)).padStart(2, '0')}` : null,
  ann: rand() < 0.4 ? `${1990 + Math.floor(rand() * 25)}-${String(1 + Math.floor(rand() * 12)).padStart(2, '0')}-${String(1 + Math.floor(rand() * 28)).padStart(2, '0')}` : null,
})));

// 4 towns each: Ravi = Guntur area, Suresh = Krishna/Eluru, Anil = Prakasam/Nellore
const assignments = employees.flatMap((e, i) => towns.slice(i * 4, i * 4 + 4).map((t) => [e.id, t.id]));

// Ravi: approved leave 3 weeks ago; Suresh: pending future leave
const leaves = [
  [101, addDays(today, -22), addDays(today, -21), 'Casual Leave', 'Family function', 'APPROVED', 'Approved'],
  [102, addDays(today, 5), addDays(today, 6), 'Sick Leave', 'Medical check-up', 'PENDING', null],
];
const onLeave = (empId, d) => leaves.some(([u, f, t, , , s]) => u === empId && s === 'APPROVED' && d >= f && d <= t);

const reasons = ['Doctor busy, follow up next week', 'Stock not available at chemist', 'Prefers competitor brand', 'New patient load low this week', 'Asked for samples first'];
let dcrId = 100001;
const dcrs = [];
const entries = [];
for (const e of employees) {
  const myTowns = assignments.filter(([u]) => u === e.id).map(([, t]) => t);
  for (let back = 60; back >= e.lastDcr; back--) {
    const date = addDays(today, -back);
    if (weekday(date) === 0 || onLeave(e.id, date) || (back !== e.lastDcr && rand() < 0.08)) continue; // Sundays, leave, occasional miss
    const town = pick(myTowns);
    const id = dcrId++;
    dcrs.push([id, e.id, date, town, `${date} 19:${String(Math.floor(rand() * 60)).padStart(2, '0')}:00`]);
    const count = 6 + Math.floor(rand() * 4);
    for (const d of shuffle(doctors.filter((x) => x.town === town)).slice(0, count)) {
      const target = 2000 + Math.round(rand() * 26) * 500;
      const confirmed = Math.round((target * (0.3 + rand() * 0.8)) / 100) * 100;
      const c = Math.min(confirmed, target + 2000);
      entries.push([id, d.id, target, c, c < target * 0.6 ? pick(reasons) : null]);
    }
  }
}

const out = [];
out.push('-- Demo data generated ' + today);
out.push('DELETE FROM dcr_entries WHERE dcr_id >= 100001;', 'DELETE FROM dcr WHERE id >= 100001;', 'DELETE FROM leaves WHERE user_id IN (101,102,103);',
  'DELETE FROM user_towns WHERE user_id IN (101,102,103);', 'DELETE FROM sessions WHERE user_id IN (101,102,103);', 'DELETE FROM doctors WHERE id >= 10001;',
  'DELETE FROM towns WHERE id BETWEEN 1001 AND 1012;', 'DELETE FROM users WHERE id IN (101,102,103);');

const created = addDays(today, -75);
for (const e of employees) {
  out.push(`INSERT INTO users (id, name, email, password_hash, role, manager_id, created_at) VALUES (${e.id}, ${q(e.name)}, ${q(e.email)}, ${q(hashPassword(PASSWORD))}, 'EMPLOYEE', ${ADMIN}, ${q(created)});`);
}
out.push(`INSERT INTO towns (id, name, district, state, pincode, distance_km, created_by) VALUES\n${towns.map((t) => `(${[t.id, t.name, t.district, 'Andhra Pradesh', t.pincode, t.km].map(q).join(', ')}, ${ADMIN})`).join(',\n')};`);
out.push(`INSERT INTO doctors (id, first_name, last_name, specialization, town_id, dob, anniversary, status, created_by, approved_by) VALUES\n${doctors.map((d) => `(${[d.id, d.first, d.last, d.spec, d.town, d.dob, d.ann, 'APPROVED'].map(q).join(', ')}, ${ADMIN}, ${ADMIN})`).join(',\n')};`);
// Two doctors waiting for the manager's approval
out.push(`INSERT INTO doctors (id, first_name, last_name, specialization, town_id, status, created_by) VALUES\n${values([[10901, 'Pavan', 'Teja', 'Nephrologist', 1001, 'PENDING', 101], [10902, 'Rekha', 'Sarma', 'Ophthalmologist', 1005, 'PENDING', 102]])};`);
out.push(`INSERT INTO user_towns (user_id, town_id) VALUES\n${values(assignments)};`);
out.push(`INSERT INTO leaves (user_id, from_date, to_date, leave_type, reason, status, decided_by, decision_note) VALUES\n${leaves.map((l) => `(${l.slice(0, 6).map(q).join(', ')}, ${l[5] === 'PENDING' ? 'NULL' : ADMIN}, ${q(l[6])})`).join(',\n')};`);
for (let i = 0; i < dcrs.length; i += 200) out.push(`INSERT INTO dcr (id, user_id, report_date, town_id, submitted_at) VALUES\n${values(dcrs.slice(i, i + 200))};`);
for (let i = 0; i < entries.length; i += 200) out.push(`INSERT INTO dcr_entries (dcr_id, doctor_id, targeted_sale, confirmed_sale, reason) VALUES\n${values(entries.slice(i, i + 200))};`);

console.log(out.join('\n\n'));
console.error(`Demo: ${employees.length} employees (password ${PASSWORD}), ${towns.length} towns, ${doctors.length} doctors, ${dcrs.length} DCRs, ${entries.length} DCR rows.`);
