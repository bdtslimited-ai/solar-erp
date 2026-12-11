const escapeHtml = (value: string) => value.replace(/[&<>"']/g, (character) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[character]!);

export async function sendChangeConfirmation(recipient: string, personName: string, companyName: string, module: string, action: string) {
  const apiKey = process.env.RESEND_API_KEY;
  const from = process.env.NOTIFICATION_FROM_EMAIL;
  if (!apiKey || !from) return false;
  const safeName = escapeHtml(personName);
  const safeCompany = escapeHtml(companyName);
  const safeModule = escapeHtml(module);
  const safeAction = escapeHtml(action);
  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      from,
      to: [recipient],
      subject: `Suryan update saved · ${safeModule}`,
      html: `<div style="font-family:Arial,sans-serif;color:#263a50;line-height:1.6;max-width:600px;margin:0 auto;padding:28px"><div style="font-size:13px;letter-spacing:2px;color:#3976d7;font-weight:700">SURYAN ERP &amp; CRM</div><h1 style="font-size:24px;margin:22px 0 8px">Your update is saved</h1><p>Hello ${safeName},</p><p>Your <strong>${safeAction}</strong> in <strong>${safeModule}</strong> was saved to the <strong>${safeCompany}</strong> workspace.</p><p>This receipt does not include customer or project details. Sign in to Suryan to review the record.</p><p style="margin-top:28px;color:#68788c">The Suryan team</p></div>`,
    }),
  });
  if (!response.ok) throw new Error(`Email provider returned ${response.status}`);
  return true;
}

export async function sendWelcomeEmail(recipient: string, personName: string, companyName: string) {
  const apiKey = process.env.RESEND_API_KEY;
  const from = process.env.NOTIFICATION_FROM_EMAIL;
  if (!apiKey || !from) return false;
  const safeName = escapeHtml(personName);
  const safeCompany = escapeHtml(companyName);
  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      from,
      to: [recipient],
      subject: "Welcome to Suryan — your workspace is ready",
      html: `<div style="font-family:Arial,sans-serif;color:#263a30;line-height:1.6;max-width:600px;margin:0 auto;padding:28px"><div style="font-size:13px;letter-spacing:2px;color:#267454;font-weight:700">SURYAN ERP &amp; CRM</div><h1 style="font-size:26px;margin:22px 0 8px">Welcome, ${safeName}!</h1><p>Your <strong>${safeCompany}</strong> workspace is ready.</p><p>You can now sign in to manage your solar leads, projects, installations and customer service from one place.</p><p>We’re glad to have you with us.</p><p style="margin-top:28px;color:#68776d">The Suryan team</p></div>`,
    }),
  });
  if (!response.ok) throw new Error(`Email provider returned ${response.status}`);
  return true;
}

export async function sendReminderDigest(recipients: string[], reminders: { title: string; body: string }[]) {
  const apiKey = process.env.RESEND_API_KEY;
  const from = process.env.NOTIFICATION_FROM_EMAIL;
  if (!apiKey || !from || !recipients.length || !reminders.length) return;
  const rows = reminders.map((item) => `<li><strong>${escapeHtml(item.title)}</strong><br>${escapeHtml(item.body)}</li>`).join("");
  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from, to: recipients, subject: `Suryan workspace reminders · ${reminders.length} due`, html: `<p>Here are today's solar operations reminders:</p><ul>${rows}</ul><p>Open your Suryan workspace to review and update these records.</p>` }),
  });
  if (!response.ok) throw new Error(`Email provider returned ${response.status}`);
}
