/**
 * OpenRouter Free AI Service
 * Assigned tasks:
 *  - Basic audit summaries
 *  - Simple finding generation (plain text / CSV / TXT / short documents)
 *  - Severity classification
 *  - Basic corrective action suggestions
 *
 * Strictly enforces FREE models (`:free` suffix) — never silently switches to a paid model.
 */

const OPENROUTER_API_URL = process.env.OPENROUTER_API_URL || 'https://openrouter.ai/api/v1/chat/completions';
const TIMEOUT_MS = Math.max(5000, Number(process.env.OPENROUTER_TIMEOUT_MS) || 45000);
const MAX_INPUT_CHARS = Math.max(2000, Number(process.env.MAX_AI_INPUT_CHARS) || 32000);
const MAX_OUTPUT_TOKENS = Math.max(256, Number(process.env.OPENROUTER_MAX_TOKENS) || 1536);
const MAX_RETRIES = Math.min(3, Math.max(0, Number(process.env.AI_MAX_RETRIES) || 2));

const VALID_SEVERITIES = new Set(['critical', 'major', 'minor', 'observation']);

// Verified $0 input / $0 output free models from OpenRouter /api/v1/models catalog
const DEFAULT_FREE_MODELS = [
  'google/gemma-4-26b-a4b-it:free',
  'google/gemma-4-31b-it:free',
  'z-ai/glm-5.3:free',
];

const isStrictlyFreeModel = (modelId) => {
  const id = String(modelId || '').trim();
  return id.length > 0 && id.endsWith(':free');
};

const getModelChain = () => {
  const configuredPrimary = (process.env.OPENROUTER_MODEL || '').trim();
  const configuredFallbacks = String(process.env.OPENROUTER_FALLBACK_MODELS || '')
    .split(',')
    .map((m) => m.trim())
    .filter(Boolean);

  const candidates = configuredPrimary
    ? [configuredPrimary, ...configuredFallbacks, ...DEFAULT_FREE_MODELS]
    : [...configuredFallbacks, ...DEFAULT_FREE_MODELS];

  // Filter strictly to :free models so we NEVER silently call a paid model
  const unique = [...new Set(candidates)];
  const paidAttempt = configuredPrimary && !isStrictlyFreeModel(configuredPrimary);
  if (paidAttempt) {
    const err = new Error(
      `OPENROUTER_MODEL "${configuredPrimary}" is not a verified free model (must end with ":free"). Refusing to switch to a paid model.`
    );
    err.status = 400;
    err.code = 'AI_PAID_MODEL_BLOCKED';
    throw err;
  }
  return unique.filter(isStrictlyFreeModel);
};

const isConfigured = () => Boolean((process.env.OPENROUTER_API_KEY || '').trim());

const getStatus = () => ({
  provider: 'openrouter',
  configured: isConfigured(),
  primary_model: (process.env.OPENROUTER_MODEL || DEFAULT_FREE_MODELS[0]).trim(),
  fallback_models: getSafeModelList(),
  free_only_enforced: true,
});

const getSafeModelList = () => {
  try {
    return getModelChain();
  } catch {
    return [];
  }
};

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const preprocessText = (text) => {
  const cleaned = String(text || '')
    .replace(/\r\n/g, '\n')
    .replace(/[ \t]{3,}/g, '  ')
    .replace(/\n{4,}/g, '\n\n\n')
    .trim();
  if (cleaned.length <= MAX_INPUT_CHARS) return cleaned;
  return `${cleaned.slice(0, MAX_INPUT_CHARS)}\n\n[Truncated at ${MAX_INPUT_CHARS} characters for free-tier token optimization]`;
};

const parseJson = (text) => {
  if (!text) return null;
  const cleaned = String(text).replace(/```json\s*/gi, '').replace(/```\s*/g, '').trim();
  try {
    return JSON.parse(cleaned);
  } catch {
    const match = cleaned.match(/\{[\s\S]*\}/) || cleaned.match(/\[[\s\S]*\]/);
    if (!match) return null;
    return JSON.parse(match[0]);
  }
};

const normalizeSeverity = (sev) => {
  const s = String(sev || '').trim().toLowerCase();
  if (VALID_SEVERITIES.has(s)) return s;
  if (s.includes('crit') || s.includes('severe') || s.includes('high')) return 'critical';
  if (s.includes('maj') || s.includes('med')) return 'major';
  if (s.includes('obs') || s.includes('info') || s.includes('low')) return 'observation';
  return 'minor';
};

const makeAiError = (message, status = 502, code = 'AI_ERROR') => {
  const err = new Error(message);
  err.status = status;
  err.code = code;
  err.provider = 'openrouter';
  return err;
};

const callOpenRouter = async (messages, { jsonMode = false, temperature = 0.2, maxTokens = MAX_OUTPUT_TOKENS } = {}) => {
  const apiKey = (process.env.OPENROUTER_API_KEY || '').trim();
  if (!apiKey) {
    throw makeAiError(
      'OPENROUTER_API_KEY is not configured in server/.env. Add a free OpenRouter API key to use OpenRouter Free features.',
      503,
      'AI_NOT_CONFIGURED'
    );
  }

  const models = getModelChain();
  if (models.length === 0) {
    throw makeAiError('No valid free OpenRouter models configured (must end with ":free").', 400, 'AI_PAID_MODEL_BLOCKED');
  }

  const headers = {
    Authorization: `Bearer ${apiKey}`,
    'Content-Type': 'application/json',
    'HTTP-Referer': String(process.env.APP_URL || 'http://localhost:5173').split(',')[0].trim(),
    'X-Title': 'AuditPulse Audit & CAPA System',
  };

  let lastErr;
  for (const model of models) {
    for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
      try {
        const body = {
          model,
          messages,
          temperature,
          max_tokens: maxTokens,
          ...(jsonMode ? { response_format: { type: 'json_object' } } : {}),
        };

        const res = await fetch(OPENROUTER_API_URL, {
          method: 'POST',
          headers,
          body: JSON.stringify(body),
          signal: AbortSignal.timeout(TIMEOUT_MS),
        });

        const rawText = await res.text();
        if (!res.ok) {
          let detail = rawText.slice(0, 300);
          try {
            const parsed = JSON.parse(rawText);
            detail = parsed?.error?.message || detail;
          } catch {}

          if (res.status === 429) {
            if (attempt < MAX_RETRIES) {
              const retryAfter = Number(res.headers.get('retry-after')) || 0;
              await sleep(Math.max(1000 * Math.pow(2, attempt), retryAfter * 1000));
              continue;
            }
            lastErr = makeAiError(`OpenRouter free-tier rate limit exceeded (429) on ${model}: ${detail}`, 429, 'AI_RATE_LIMIT');
            break;
          }
          if (res.status === 401 || res.status === 403) {
            throw makeAiError(`OpenRouter authentication/access error (${res.status}): ${detail}`, res.status === 401 ? 401 : 403, 'AI_AUTH_ERROR');
          }
          if (res.status >= 500 && attempt < MAX_RETRIES) {
            await sleep(1000 * Math.pow(2, attempt));
            continue;
          }
          lastErr = makeAiError(`OpenRouter model ${model} failed (HTTP ${res.status}): ${detail}`, 502, 'AI_ERROR');
          break;
        }

        const data = JSON.parse(rawText);
        const content = data?.choices?.[0]?.message?.content;
        if (!content || !String(content).trim()) {
          lastErr = makeAiError(`OpenRouter model ${model} returned an empty response.`, 502, 'AI_EMPTY_RESPONSE');
          break;
        }

        return {
          text: String(content).trim(),
          model: data?.model || model,
          provider: 'openrouter',
          usage: data?.usage || null,
        };
      } catch (err) {
        if (err.code === 'AI_AUTH_ERROR' || err.code === 'AI_PAID_MODEL_BLOCKED') throw err;
        if (err.name === 'TimeoutError' || err.name === 'AbortError') {
          lastErr = makeAiError(`OpenRouter request timed out after ${Math.round(TIMEOUT_MS / 1000)}s on ${model}.`, 504, 'AI_TIMEOUT');
          break;
        }
        lastErr = makeAiError(`OpenRouter error on ${model}: ${err.message}`, err.status || 502, err.code || 'AI_ERROR');
        if (attempt < MAX_RETRIES) {
          await sleep(1000 * Math.pow(2, attempt));
          continue;
        }
        break;
      }
    }
    console.warn(`[OpenRouter] Model ${model} failed: ${lastErr?.message}`);
  }

  throw lastErr || makeAiError('All configured OpenRouter free models failed.', 502, 'AI_ERROR');
};

/**
 * Basic executive summary for an audit
 */
const summarizeAuditBasic = async (auditData) => {
  const findings = (auditData.findings || []).filter((f) => f && f.title);
  const findingsList = findings
    .slice(0, 40)
    .map((f, i) => `${i + 1}. [${String(f.severity || 'minor').toUpperCase()}] ${f.title}`)
    .join('\n');

  const prompt = `Write a concise, clear engineering audit summary paragraph (3-5 sentences) describing overall compliance posture, key findings, and immediate priorities.

Audit: ${auditData.title}
Department: ${auditData.department_name || 'N/A'}
Date: ${auditData.audit_date || 'N/A'}
Status: ${auditData.status || 'N/A'}
Total Findings: ${findings.length}
Critical: ${findings.filter((f) => f.severity === 'critical').length}
Major: ${findings.filter((f) => f.severity === 'major').length}
Minor: ${findings.filter((f) => f.severity === 'minor').length}
Observations: ${findings.filter((f) => f.severity === 'observation').length}

Findings:
${findingsList || 'None recorded yet.'}

Return ONLY plain summary prose (no JSON, no markdown headings).`;

  const result = await callOpenRouter([{ role: 'user', content: prompt }], { jsonMode: false, maxTokens: 512 });
  return {
    summary: result.text,
    provider: 'openrouter',
    model: result.model,
    usage: result.usage,
  };
};

/**
 * Simple finding generation for plain text / short documents (TXT, CSV)
 */
const generateSimpleFindings = async (textContent) => {
  const processed = preprocessText(textContent);
  const prompt = `You are an engineering audit assistant. Extract compliance issues and findings from the document text below.

Return ONLY a valid JSON object matching this schema:
{
  "summary": "Brief 1-2 sentence summary of the document",
  "recurring_flags": [],
  "findings": [
    {
      "title": "Short finding title",
      "description": "Clear description grounded in the document",
      "severity": "critical|major|minor|observation",
      "suggested_action": "Basic corrective action suggestion",
      "investigation_questions": []
    }
  ]
}

Document text:
${processed}`;

  const result = await callOpenRouter([{ role: 'user', content: prompt }], { jsonMode: true, maxTokens: MAX_OUTPUT_TOKENS });
  const parsed = parseJson(result.text);
  if (!parsed || typeof parsed !== 'object') {
    throw makeAiError('OpenRouter returned invalid JSON for finding extraction.', 502, 'AI_INVALID_JSON');
  }

  const findings = (Array.isArray(parsed.findings) ? parsed.findings : [])
    .filter((f) => f && (f.title || f.description))
    .map((f) => ({
      title: String(f.title || 'Untitled Finding').slice(0, 290),
      description: String(f.description || f.title || '').trim(),
      severity: normalizeSeverity(f.severity),
      suggested_action: f.suggested_action ? String(f.suggested_action).trim() : '',
      investigation_questions: Array.isArray(f.investigation_questions) ? f.investigation_questions.map(String) : [],
    }));

  return {
    summary: parsed.summary || 'Document analyzed with OpenRouter Free.',
    recurring_flags: Array.isArray(parsed.recurring_flags) ? parsed.recurring_flags : [],
    findings,
    provider: 'openrouter',
    model: result.model,
    usage: result.usage,
  };
};

/**
 * Severity classification + basic corrective action suggestion for a finding
 */
const classifyAndSuggestAction = async (title, description) => {
  const prompt = `You are an engineering compliance assistant. Classify the severity of the audit finding below and suggest a concise, practical corrective action.

Severity scale:
- critical: Immediate safety hazard, major regulatory breach, or critical failure
- major: Significant process/system non-conformance affecting quality or compliance
- minor: Isolated deviation with low immediate risk
- observation: Opportunity for improvement or preventive note

Finding Title: ${String(title || '').slice(0, 300)}
Finding Description: ${preprocessText(description).slice(0, 4000)}

Return ONLY valid JSON:
{
  "severity": "critical|major|minor|observation",
  "severity_reason": "One sentence rationale",
  "suggested_action": "Clear, actionable corrective action"
}`;

  const result = await callOpenRouter([{ role: 'user', content: prompt }], { jsonMode: true, maxTokens: 512 });
  const parsed = parseJson(result.text);
  if (!parsed || typeof parsed !== 'object') {
    throw makeAiError('OpenRouter returned invalid JSON for severity classification.', 502, 'AI_INVALID_JSON');
  }

  return {
    severity: normalizeSeverity(parsed.severity),
    severity_reason: String(parsed.severity_reason || '').trim(),
    suggested_action: String(parsed.suggested_action || '').trim(),
    provider: 'openrouter',
    model: result.model,
    usage: result.usage,
  };
};

module.exports = {
  isConfigured,
  getStatus,
  summarizeAuditBasic,
  generateSimpleFindings,
  classifyAndSuggestAction,
  preprocessText,
};
