import { run, setting } from './db';

export interface Mail { to: string | string[]; cc?: string | string[]; subject: string; text: string }

const list = (v?: string | string[]) => (v ? (Array.isArray(v) ? v : [v]).filter(Boolean) : []);

/** Sends an email via Resend (or only logs it when RESEND_API_KEY is not set). Never throws. */
export async function sendMail(mail: Mail): Promise<void> {
  const apiKey = await setting('RESEND_API_KEY');
  const to = list(mail.to), cc = list(mail.cc);
  const log = (status: string, error: string | null) =>
    run('INSERT INTO email_log (to_addr, cc_addr, subject, body, status, error) VALUES (?, ?, ?, ?, ?, ?)', to.join(', '), cc.join(', '), mail.subject, mail.text, status, error);

  if (!apiKey) {
    console.log(`[mail:not-configured] to=${to.join(', ')} cc=${cc.join(', ')} subject="${mail.subject}"`);
    await log('LOGGED', null);
    return;
  }
  try {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from: (await setting('MAIL_FROM')) || 'Wealth Pharma DCR <no-reply@wealthpharma.example>', to, cc: cc.length ? cc : undefined, subject: mail.subject, text: mail.text }),
    });
    if (!res.ok) throw new Error(`${res.status} ${await res.text()}`);
    await log('SENT', null);
  } catch (err) {
    console.error('[mail] send failed', err);
    await log('FAILED', String(err));
  }
}

export async function appUrl(p = ''): Promise<string> {
  return `${(await setting('APP_URL')) || 'http://localhost:3000'}${p}`;
}
