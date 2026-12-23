import type { MailMessage } from './mail.service';

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function layout(heading: string, paragraphs: string[], action: { label: string; url: string }) {
  const html = `<!doctype html><html><body style="font-family:system-ui,sans-serif;color:#1e2330;max-width:560px;margin:0 auto;padding:24px">
<h1 style="font-size:20px">${escapeHtml(heading)}</h1>
${paragraphs.map((p) => `<p style="line-height:1.5">${escapeHtml(p)}</p>`).join('\n')}
<p><a href="${escapeHtml(action.url)}" style="display:inline-block;background:#3b4fd8;color:#fff;padding:10px 18px;border-radius:6px;text-decoration:none">${escapeHtml(action.label)}</a></p>
<p style="font-size:12px;color:#667">If the button does not work, copy this link into your browser:<br>${escapeHtml(action.url)}</p>
</body></html>`;
  const text = `${heading}\n\n${paragraphs.join('\n\n')}\n\n${action.label}: ${action.url}\n`;
  return { html, text };
}

export function passwordResetEmail(params: {
  to: string;
  name: string;
  url: string;
  expiresInMinutes: number;
}): MailMessage {
  return {
    to: params.to,
    subject: 'Reset your Heyjinie PM password',
    ...layout(
      `Hi ${params.name},`,
      [
        'We received a request to reset your password.',
        `This link works once and expires in ${params.expiresInMinutes} minutes. If you did not ask for this, you can ignore this email; your password stays the same.`,
      ],
      { label: 'Reset password', url: params.url },
    ),
  };
}

export function invitationEmail(params: {
  to: string;
  inviterName: string;
  organizationName: string;
  url: string;
  expiresInDays: number;
}): MailMessage {
  return {
    to: params.to,
    subject: `You are invited to ${params.organizationName} on Heyjinie PM`,
    ...layout(
      'You have been invited',
      [
        `${params.inviterName} invited you to join ${params.organizationName} on Heyjinie PM.`,
        `Set your password to activate your account. This link expires in ${params.expiresInDays} days.`,
      ],
      { label: 'Accept invitation', url: params.url },
    ),
  };
}
