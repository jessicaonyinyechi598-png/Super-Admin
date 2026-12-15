import type { Bindings } from './env';

export interface Email {
  to: string;
  subject: string;
  text: string;
}

/**
 * Sends through Brevo when BREVO_API_KEY and EMAIL_FROM are set.
 * In development without Brevo, the email is printed in the API terminal instead,
 * so password-reset links can be tested before an email account exists.
 */
export async function sendEmail(env: Bindings, email: Email): Promise<boolean> {
  if (env.BREVO_API_KEY && env.EMAIL_FROM) {
    const res = await fetch('https://api.brevo.com/v3/smtp/email', {
      method: 'POST',
      headers: {
        'api-key': env.BREVO_API_KEY,
        'content-type': 'application/json',
        accept: 'application/json',
      },
      body: JSON.stringify({
        sender: { email: env.EMAIL_FROM, name: env.EMAIL_FROM_NAME ?? 'Vendor Platform' },
        to: [{ email: email.to }],
        subject: email.subject,
        textContent: email.text,
      }),
    });
    if (!res.ok) console.error(`Brevo send failed with status ${res.status}`);
    return res.ok;
  }
  if (env.ENVIRONMENT === 'development') {
    console.log(`\n[email – not sent, development only]\nTo: ${email.to}\nSubject: ${email.subject}\n${email.text}\n`);
    return false; // printed locally, not delivered
  }
  // Never print links in production logs.
  console.error('Email not sent: BREVO_API_KEY / EMAIL_FROM are not configured.');
  return false;
}
