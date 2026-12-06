import { run, setting } from './db';

export interface Mail { to: string | string[]; cc?: string | string[]; subject: string; text: string }

const list = (v?: string | string[]) => (v ? (Array.isArray(v) ? v : [v]).filter(Boolean) : []);

/**
 * Sends an email from the HR Gmail account over SMTP (secrets GMAIL_USER and GMAIL_APP_PASSWORD, a Google App Password).
 * Without them (e.g. `next dev`) the email is only logged. Never throws.
 */
export async function sendMail(mail: Mail): Promise<void> {
  const user = await setting('GMAIL_USER'), pass = (await setting('GMAIL_APP_PASSWORD'))?.replace(/\s/g, '');
  const to = list(mail.to), cc = list(mail.cc);
  const log = (status: string, error: string | null) =>
    run('INSERT INTO email_log (to_addr, cc_addr, subject, body, status, error) VALUES (?, ?, ?, ?, ?, ?)', to.join(', '), cc.join(', '), mail.subject, mail.text, status, error);

  if (!user || !pass) {
    console.log(`[mail:not-configured] to=${to.join(', ')} cc=${cc.join(', ')} subject="${mail.subject}"`);
    await log('LOGGED', null);
    return;
  }
  try {
    // Loaded only when sending: it needs Cloudflare's socket API, which exists in the Worker, not in `next dev`.
    const { WorkerMailer } = await import('worker-mailer');
    await WorkerMailer.send(
      { host: 'smtp.gmail.com', port: 465, secure: true, authType: 'plain', credentials: { username: user, password: pass } },
      { from: { name: 'Wealth Pharma DCR', email: user }, to, cc: cc.length ? cc : undefined, subject: mail.subject, text: mail.text },
    );
    await log('SENT', null);
  } catch (err) {
    console.error('[mail] send failed', err);
    await log('FAILED', String(err));
  }
}

export async function appUrl(p = ''): Promise<string> {
  return `${(await setting('APP_URL')) || 'http://localhost:3000'}${p}`;
}
