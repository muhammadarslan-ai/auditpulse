const nodemailer = require('nodemailer');

const hasEmailConfig = () => Boolean(process.env.EMAIL_USER && process.env.EMAIL_PASS);

const transporter = hasEmailConfig()
  ? nodemailer.createTransport({
      service: 'gmail',
      auth: {
        user: process.env.EMAIL_USER,
        pass: process.env.EMAIL_PASS,
      },
    })
  : null;

const escapeHtml = (value) =>
  String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

const baseTemplate = (title, bodyHtml) => `
<!DOCTYPE html>
<html>
<head>
  <meta charset="UTF-8">
  <style>
    body { font-family: Arial, sans-serif; background: #f4f6f9; margin: 0; padding: 20px; }
    .container { max-width: 600px; margin: 0 auto; background: #ffffff; border-radius: 8px; overflow: hidden; box-shadow: 0 2px 8px rgba(0,0,0,0.1); }
    .header { background: linear-gradient(135deg, #1e3a5f 0%, #2563eb 100%); color: white; padding: 30px 40px; }
    .header h1 { margin: 0; font-size: 22px; }
    .header p { margin: 4px 0 0; opacity: 0.8; font-size: 13px; }
    .body { padding: 32px 40px; }
    .body h2 { color: #1e3a5f; margin-top: 0; font-size: 20px; }
    table.info { width: 100%; border-collapse: collapse; margin: 20px 0; }
    table.info td { padding: 10px 12px; border-bottom: 1px solid #e5e7eb; font-size: 14px; }
    table.info td:first-child { font-weight: bold; color: #374151; width: 40%; }
    .btn { display: inline-block; background: #2563eb; color: white; padding: 12px 28px; border-radius: 6px; text-decoration: none; font-weight: bold; margin-top: 20px; }
    .badge-critical { background: #fee2e2; color: #dc2626; padding: 2px 10px; border-radius: 20px; font-size: 12px; font-weight: bold; }
    .badge-major    { background: #ffedd5; color: #ea580c; padding: 2px 10px; border-radius: 20px; font-size: 12px; font-weight: bold; }
    .badge-minor    { background: #fef9c3; color: #ca8a04; padding: 2px 10px; border-radius: 20px; font-size: 12px; font-weight: bold; }
    .badge-obs      { background: #dbeafe; color: #2563eb; padding: 2px 10px; border-radius: 20px; font-size: 12px; font-weight: bold; }
    .footer { background: #f9fafb; padding: 20px 40px; font-size: 12px; color: #9ca3af; text-align: center; border-top: 1px solid #e5e7eb; }
  </style>
</head>
<body>
  <div class="container">
    <div class="header">
      <h1>🔍 Audit &amp; CAPA System</h1>
      <p>Engineering Compliance Management</p>
    </div>
    <div class="body">
      <h2>${escapeHtml(title)}</h2>
      ${bodyHtml}
    </div>
    <div class="footer">
      This is an automated message from the Audit &amp; CAPA Management System.<br>
      Please do not reply to this email.
    </div>
  </div>
</body>
</html>
`;

const sendMail = async (to, subject, html) => {
  if (!transporter) {
    console.warn(`[EMAIL] SKIPPED "${subject}" to ${to} — EMAIL_USER / EMAIL_PASS not configured.`);
    return { status: 'skipped', reason: 'SMTP credentials not configured', to, subject };
  }
  try {
    const info = await transporter.sendMail({
      from: process.env.EMAIL_FROM || process.env.EMAIL_USER,
      to,
      subject,
      html,
    });
    const accepted = Array.isArray(info.accepted) ? info.accepted : [];
    const rejected = Array.isArray(info.rejected) ? info.rejected : [];
    const status = rejected.length > 0 && accepted.length === 0 ? 'rejected' : 'sent';
    console.log(`[EMAIL] ${status.toUpperCase()} "${subject}" -> ${to} (id=${info.messageId || 'n/a'})`);
    return { status, messageId: info.messageId, accepted, rejected, to, subject };
  } catch (err) {
    console.error(`[EMAIL] FAILED "${subject}" -> ${to}: ${err.message}`);
    return { status: 'failed', reason: err.message, to, subject };
  }
};

const getEmailStatus = () => ({
  configured: hasEmailConfig(),
  user_set: Boolean(process.env.EMAIL_USER),
  pass_set: Boolean(process.env.EMAIL_PASS),
  from: process.env.EMAIL_FROM || process.env.EMAIL_USER || null,
});

const verifyConnection = async () => {
  if (!transporter) {
    return { ok: false, status: 'not_configured', message: 'EMAIL_USER and EMAIL_PASS must be set in server/.env' };
  }
  try {
    await transporter.verify();
    return { ok: true, status: 'verified', message: 'Gmail SMTP connection and authentication verified' };
  } catch (err) {
    return { ok: false, status: 'failed', message: err.message };
  }
};

const sendTestEmail = async (to) => {
  const html = baseTemplate('AuditPulse SMTP Test Message', `
    <p>This is a live test email from your <strong>AuditPulse</strong> backend.</p>
    <table class="info">
      <tr><td>Recipient</td><td>${escapeHtml(to)}</td></tr>
      <tr><td>Sender</td><td>${escapeHtml(process.env.EMAIL_FROM || process.env.EMAIL_USER || 'Unconfigured')}</td></tr>
      <tr><td>Timestamp</td><td>${escapeHtml(new Date().toISOString())}</td></tr>
    </table>
    <p>If you received this message, Gmail SMTP delivery is working correctly.</p>
  `);
  return sendMail(to, 'AuditPulse — Live SMTP Test Email', html);
};

const severityBadge = (s) => {
  const map = { critical: 'badge-critical', major: 'badge-major', minor: 'badge-minor', observation: 'badge-obs' };
  const key = String(s || '').toLowerCase();
  return `<span class="${map[key] || 'badge-obs'}">${escapeHtml(key.toUpperCase())}</span>`;
};

const appUrl = () => {
  const primary = String(process.env.APP_URL || '').split(',')[0].trim().replace(/\/+$/, '');
  if (!primary) {
    if (process.env.NODE_ENV === 'production') {
      throw new Error('APP_URL must be set in production to send emails with links.');
    }
    return 'http://localhost:5173';
  }
  return escapeHtml(primary);
};

// --- Email templates ---

const sendAccountCreated = async (email, name, tempPassword) => {
  const html = baseTemplate('Your Account is Ready', `
    <p>Hello <strong>${escapeHtml(name)}</strong>,</p>
    <p>Your account has been created on the Audit &amp; CAPA Management System.</p>
    <table class="info">
      <tr><td>Email</td><td>${escapeHtml(email)}</td></tr>
      <tr><td>Temporary Password</td><td><code>${escapeHtml(tempPassword)}</code></td></tr>
    </table>
    <p>Please log in and change your password immediately.</p>
    <a href="${appUrl()}/login" class="btn">Login Now</a>
  `);
  await sendMail(email, 'Your Audit CAPA System Account is Ready', html);
};

const sendCapaAssigned = async (email, name, capa) => {
  const html = baseTemplate('New Corrective Action Assigned', `
    <p>Hello <strong>${escapeHtml(name)}</strong>,</p>
    <p>A new corrective action has been assigned to you.</p>
    <table class="info">
      <tr><td>CAPA Title</td><td>${escapeHtml(capa.title)}</td></tr>
      <tr><td>Severity</td><td>${severityBadge(capa.severity)}</td></tr>
      <tr><td>Due Date</td><td>${escapeHtml(capa.due_date)}</td></tr>
      <tr><td>Required Action</td><td>${escapeHtml(capa.required_action)}</td></tr>
    </table>
    <a href="${appUrl()}/my-capas" class="btn">View My CAPAs</a>
  `);
  await sendMail(email, `New Corrective Action Assigned: ${capa.title}`, html);
};

const sendAuditCompleted = async (email, name, audit) => {
  const html = baseTemplate('Audit Completed — Findings Ready', `
    <p>Hello <strong>${escapeHtml(name)}</strong>,</p>
    <p>An audit in your department has been completed and findings are ready for review.</p>
    <table class="info">
      <tr><td>Audit Title</td><td>${escapeHtml(audit.title)}</td></tr>
      <tr><td>Audit Date</td><td>${escapeHtml(audit.audit_date)}</td></tr>
      <tr><td>Department</td><td>${escapeHtml(audit.dept_name || audit.department_name || '')}</td></tr>
    </table>
    <a href="${appUrl()}/audits/${encodeURIComponent(audit.id)}" class="btn">View Audit</a>
  `);
  await sendMail(email, `Audit Completed — ${audit.title}`, html);
};

const sendEvidenceSubmitted = async (email, name, capa, employeeName) => {
  const html = baseTemplate('Evidence Submitted for Review', `
    <p>Hello <strong>${escapeHtml(name)}</strong>,</p>
    <p><strong>${escapeHtml(employeeName)}</strong> has submitted evidence for a CAPA that requires your review.</p>
    <table class="info">
      <tr><td>CAPA Title</td><td>${escapeHtml(capa.title)}</td></tr>
      <tr><td>Severity</td><td>${severityBadge(capa.severity)}</td></tr>
      <tr><td>Submitted By</td><td>${escapeHtml(employeeName)}</td></tr>
    </table>
    <a href="${appUrl()}/capas/${encodeURIComponent(capa.id)}" class="btn">Review Evidence</a>
  `);
  await sendMail(email, `Evidence Submitted — ${capa.title}`, html);
};

const sendCapaApproved = async (email, name, capa) => {
  const html = baseTemplate('✅ Corrective Action Approved', `
    <p>Hello <strong>${escapeHtml(name)}</strong>,</p>
    <p>Your corrective action has been reviewed and <strong>approved</strong>. Well done!</p>
    <table class="info">
      <tr><td>CAPA Title</td><td>${escapeHtml(capa.title)}</td></tr>
      <tr><td>Closed Date</td><td>${escapeHtml(new Date().toLocaleDateString())}</td></tr>
      <tr><td>Status</td><td><span class="badge-obs">CLOSED</span></td></tr>
    </table>
    <a href="${appUrl()}/my-capas" class="btn">View My CAPAs</a>
  `);
  await sendMail(email, `Corrective Action Approved: ${capa.title}`, html);
};

const sendCapaRejected = async (email, name, capa, comment) => {
  const html = baseTemplate('❌ Corrective Action Rejected — Please Resubmit', `
    <p>Hello <strong>${escapeHtml(name)}</strong>,</p>
    <p>Your corrective action has been reviewed and <strong>rejected</strong>. Please address the feedback and resubmit.</p>
    <table class="info">
      <tr><td>CAPA Title</td><td>${escapeHtml(capa.title)}</td></tr>
      <tr><td>Rejection Reason</td><td style="color:#dc2626">${escapeHtml(comment)}</td></tr>
    </table>
    <a href="${appUrl()}/my-capas" class="btn">Resubmit Evidence</a>
  `);
  await sendMail(email, `CAPA Rejected — Action Required: ${capa.title}`, html);
};

const sendDeadlineApproaching = async (email, name, capa) => {
  const html = baseTemplate('⚠️ CAPA Deadline Approaching', `
    <p>Hello <strong>${escapeHtml(name)}</strong>,</p>
    <p>A corrective action assigned to you is due in <strong>3 days</strong>.</p>
    <table class="info">
      <tr><td>CAPA Title</td><td>${escapeHtml(capa.title)}</td></tr>
      <tr><td>Due Date</td><td>${escapeHtml(capa.due_date)}</td></tr>
      <tr><td>Severity</td><td>${severityBadge(capa.severity)}</td></tr>
    </table>
    <a href="${appUrl()}/my-capas" class="btn">Take Action Now</a>
  `);
  await sendMail(email, `Deadline Approaching — ${capa.title}`, html);
};

const sendOverdue = async (email, name, capa) => {
  const html = baseTemplate('🚨 OVERDUE: Corrective Action Required', `
    <p>Hello <strong>${escapeHtml(name)}</strong>,</p>
    <p>A corrective action assigned to you is <strong style="color:#dc2626">OVERDUE</strong>.</p>
    <table class="info">
      <tr><td>CAPA Title</td><td>${escapeHtml(capa.title)}</td></tr>
      <tr><td>Due Date</td><td style="color:#dc2626">${escapeHtml(capa.due_date)}</td></tr>
      <tr><td>Severity</td><td>${severityBadge(capa.severity)}</td></tr>
    </table>
    <a href="${appUrl()}/my-capas" class="btn">Submit Evidence Now</a>
  `);
  await sendMail(email, `OVERDUE — ${capa.title}`, html);
};

module.exports = {
  getEmailStatus,
  verifyConnection,
  sendTestEmail,
  sendAccountCreated,
  sendCapaAssigned,
  sendAuditCompleted,
  sendEvidenceSubmitted,
  sendCapaApproved,
  sendCapaRejected,
  sendDeadlineApproaching,
  sendOverdue,
};
