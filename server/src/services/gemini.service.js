const { GoogleGenerativeAI } = require('@google/generative-ai');
const fs = require('fs');
const path = require('path');

/**
 * Google Gemini AI Service
 * Assigned tasks:
 *  - Image & scanned PDF multimodal vision analysis
 *  - Complex document analysis (PDF, DOCX, XLSX, long docs)
 *  - Root-cause investigation questions (5-7)
 *  - Recurring issue detection across historical audits
 *  - Complex audit analysis / executive summary
 *
 * Uses verified free-tier-eligible Flash models only.
 * Never silently switches to paid-only Pro models.
 */

const getGenAI = () => {
  if (!process.env.GEMINI_API_KEY) {
    const err = new Error('GEMINI_API_KEY is not configured in server/.env');
    err.status = 503;
    err.code = 'AI_NOT_CONFIGURED';
    err.provider = 'gemini';
    throw err;
  }
  return new GoogleGenerativeAI(process.env.GEMINI_API_KEY);
};

// Verified working free-tier Flash models on Google AI Studio (tested live 2026-12-23)
// - gemini-3-flash-preview (~1.0s)
// - gemini-3.1-flash-lite-preview (~0.96s)
// - gemini-3.5-flash-lite (~4.8s, recommended replacement in Google API 404 notices)
const DEFAULT_MODELS = [
  'gemini-3-flash-preview',
  'gemini-3.1-flash-lite-preview',
  'gemini-3.5-flash-lite',
];

const getModelChain = () => {
  const primary = (process.env.GEMINI_MODEL || '').trim();
  const extra = String(process.env.GEMINI_FALLBACK_MODELS || '')
    .split(',')
    .map((m) => m.trim())
    .filter(Boolean);
  const combined = primary ? [primary, ...extra, ...DEFAULT_MODELS] : [...extra, ...DEFAULT_MODELS];
  return [...new Set(combined)];
};

const isConfigured = () => Boolean((process.env.GEMINI_API_KEY || '').trim());

const getStatus = () => ({
  provider: 'gemini',
  configured: isConfigured(),
  primary_model: (process.env.GEMINI_MODEL || DEFAULT_MODELS[0]).trim(),
  fallback_models: getModelChain(),
});

const TIMEOUT_MS = Math.max(5000, Number(process.env.GEMINI_TIMEOUT_MS) || 60000);
const MAX_INPUT_CHARS = Math.max(4000, Number(process.env.MAX_AI_INPUT_CHARS) || 40000);
const MAX_OUTPUT_TOKENS = Math.max(512, Number(process.env.GEMINI_MAX_TOKENS) || 4096);
const MAX_RETRIES = Math.min(3, Math.max(0, Number(process.env.AI_MAX_RETRIES) || 2));

const VALID_SEVERITIES = new Set(['critical', 'major', 'minor', 'observation']);

// Simple in-memory rate limiter aligned with free-tier RPM/RPD protection
const rateLimiter = { count: 0, resetAt: Date.now() + 3600000 };

const checkRateLimit = () => {
  if (Date.now() > rateLimiter.resetAt) {
    rateLimiter.count = 0;
    rateLimiter.resetAt = Date.now() + 3600000;
  }
  const limit = Math.max(10, Number(process.env.GEMINI_HOURLY_LIMIT) || 100);
  if (rateLimiter.count >= limit) {
    const err = new Error('Local Gemini rate limit exceeded for this hour. Please try again later.');
    err.status = 429;
    err.code = 'AI_RATE_LIMIT';
    err.provider = 'gemini';
    throw err;
  }
  rateLimiter.count++;
};

const ANALYZE_PROMPT = fs.readFileSync(path.join(__dirname, '../prompts/analyze_document.txt'), 'utf-8');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const preprocessText = (text) => {
  const cleaned = String(text || '')
    .replace(/\r\n/g, '\n')
    .replace(/[ \t]{3,}/g, '  ')
    .replace(/\n{4,}/g, '\n\n\n')
    .trim();
  if (cleaned.length <= MAX_INPUT_CHARS) return cleaned;
  return `${cleaned.slice(0, MAX_INPUT_CHARS)}\n\n[Truncated at ${MAX_INPUT_CHARS} characters for token optimization]`;
};

const normalizeSeverity = (sev) => {
  const s = String(sev || '').trim().toLowerCase();
  if (VALID_SEVERITIES.has(s)) return s;
  if (s.includes('crit') || s.includes('severe') || s.includes('high')) return 'critical';
  if (s.includes('maj') || s.includes('med')) return 'major';
  if (s.includes('obs') || s.includes('info') || s.includes('low')) return 'observation';
  return 'minor';
};

const parseJsonFromResponse = (text, expectArray = false) => {
  if (!text) return null;
  const cleaned = text.replace(/```json\s*/gi, '').replace(/```\s*/g, '').trim();
  try {
    return JSON.parse(cleaned);
  } catch (_) {
    const pattern = expectArray ? /\[[\s\S]*\]/ : /\{[\s\S]*\}/;
    const match = cleaned.match(pattern);
    if (!match) return null;
    return JSON.parse(match[0]);
  }
};

const classifyGeminiError = (err, modelName) => {
  const msg = String(err?.message || 'Unknown Gemini error');
  const statusHint = err?.status || err?.statusCode || 0;
  if (statusHint === 429 || /429|RESOURCE_EXHAUSTED|quota|rate limit/i.test(msg)) {
    const e = new Error(`Gemini free-tier quota or rate limit exceeded (429) on ${modelName}: ${msg}`);
    e.status = 429;
    e.code = 'AI_RATE_LIMIT';
    e.provider = 'gemini';
    return e;
  }
  if (statusHint === 403 || /403|PERMISSION_DENIED|API_KEY_INVALID|billing/i.test(msg)) {
    const e = new Error(`Gemini access/API key error (403) on ${modelName}: ${msg}`);
    e.status = 403;
    e.code = 'AI_AUTH_ERROR';
    e.provider = 'gemini';
    return e;
  }
  if (statusHint === 404 || /404|NOT_FOUND|no longer available/i.test(msg)) {
    const e = new Error(`Gemini model ${modelName} is unavailable (404): ${msg}`);
    e.status = 502;
    e.code = 'AI_MODEL_UNAVAILABLE';
    e.provider = 'gemini';
    return e;
  }
  if (err?.name === 'TimeoutError' || err?.name === 'AbortError' || /timed out/i.test(msg)) {
    const e = new Error(`Gemini request timed out after ${Math.round(TIMEOUT_MS / 1000)}s on ${modelName}.`);
    e.status = 504;
    e.code = 'AI_TIMEOUT';
    e.provider = 'gemini';
    return e;
  }
  const e = new Error(`Gemini error on ${modelName}: ${msg}`);
  e.status = 502;
  e.code = 'AI_ERROR';
  e.provider = 'gemini';
  return e;
};

const withTimeout = (promise, ms, label) => {
  let timer;
  const timeoutPromise = new Promise((_, reject) => {
    timer = setTimeout(() => {
      const err = new Error(`${label} timed out after ${Math.round(ms / 1000)}s`);
      err.name = 'TimeoutError';
      reject(err);
    }, ms);
  });
  return Promise.race([promise, timeoutPromise]).finally(() => clearTimeout(timer));
};

const runWithFallback = async (contents, jsonMode = false, maxOutputTokens = MAX_OUTPUT_TOKENS) => {
  const genAI = getGenAI();
  const models = getModelChain();
  let lastErr;

  for (const modelName of models) {
    for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
      try {
        const model = genAI.getGenerativeModel({
          model: modelName,
          generationConfig: {
            temperature: 0.2,
            maxOutputTokens,
            ...(jsonMode ? { responseMimeType: 'application/json' } : {}),
          },
        });
        const result = await withTimeout(
          model.generateContent(contents),
          TIMEOUT_MS,
          `Gemini ${modelName}`
        );
        const text = result.response.text();
        if (!text || !text.trim()) {
          throw new Error(`Empty response from ${modelName}`);
        }
        return {
          text,
          model: modelName,
          provider: 'gemini',
          usage: result.response.usageMetadata || null,
        };
      } catch (err) {
        const classified = classifyGeminiError(err, modelName);
        lastErr = classified;
        if (classified.code === 'AI_AUTH_ERROR') throw classified;
        if (classified.code === 'AI_RATE_LIMIT' && attempt < MAX_RETRIES) {
          await sleep(1200 * Math.pow(2, attempt));
          continue;
        }
        if (classified.code === 'AI_MODEL_UNAVAILABLE' || classified.code === 'AI_TIMEOUT') {
          break; // Immediately move to next model in fallback chain
        }
        if (attempt < MAX_RETRIES) {
          await sleep(800 * Math.pow(2, attempt));
          continue;
        }
        break;
      }
    }
    console.warn(`[Gemini] Model ${modelName} failed: ${lastErr?.message}`);
  }
  throw lastErr || new Error('All configured Gemini models failed');
};

const extractStringArray = (parsed) => {
  if (Array.isArray(parsed)) {
    return parsed.map((q) => (typeof q === 'string' ? q : q?.question || JSON.stringify(q))).filter(Boolean);
  }
  if (parsed && typeof parsed === 'object') {
    const candidate = parsed.questions || parsed.investigation_questions || parsed.items;
    if (Array.isArray(candidate)) {
      return candidate.map((q) => (typeof q === 'string' ? q : q?.question || JSON.stringify(q))).filter(Boolean);
    }
  }
  return [];
};

const sanitizeAnalysis = (parsed) => {
  if (!parsed || typeof parsed !== 'object') {
    const err = new Error('Invalid JSON structure returned by Gemini');
    err.status = 502;
    err.code = 'AI_INVALID_JSON';
    throw err;
  }
  const findings = Array.isArray(parsed.findings) ? parsed.findings : [];
  return {
    summary: parsed.summary || 'Document analyzed successfully.',
    recurring_flags: Array.isArray(parsed.recurring_flags) ? parsed.recurring_flags : [],
    findings: findings
      .filter((f) => f && (f.title || f.description))
      .map((f) => ({
        title: String(f.title || 'Untitled Finding').slice(0, 290),
        description: String(f.description || f.title || '').trim(),
        severity: normalizeSeverity(f.severity),
        suggested_action: f.suggested_action ? String(f.suggested_action).trim() : '',
        investigation_questions: Array.isArray(f.investigation_questions)
          ? f.investigation_questions.map(String)
          : [],
      })),
  };
};

/**
 * Analyze complex extracted text content using Gemini
 */
const analyzeText = async (textContent) => {
  checkRateLimit();
  const processed = preprocessText(textContent);
  const prompt = `${ANALYZE_PROMPT}\n\n${processed}`;

  const result = await runWithFallback(prompt, true, MAX_OUTPUT_TOKENS);
  const parsed = parseJsonFromResponse(result.text, false);
  return {
    ...sanitizeAnalysis(parsed),
    provider: 'gemini',
    model: result.model,
    usage: result.usage,
  };
};

/**
 * Analyze image or scanned PDF file directly using Gemini multimodal vision
 */
const analyzeFileMultimodal = async (filePath, mimeType) => {
  checkRateLimit();
  const fileData = fs.readFileSync(filePath);
  const base64 = fileData.toString('base64');

  const result = await runWithFallback(
    [
      ANALYZE_PROMPT,
      {
        inlineData: {
          mimeType: mimeType === 'image/jpg' ? 'image/jpeg' : mimeType,
          data: base64,
        },
      },
    ],
    true,
    MAX_OUTPUT_TOKENS
  );
  const parsed = parseJsonFromResponse(result.text, false);
  return {
    ...sanitizeAnalysis(parsed),
    provider: 'gemini',
    model: result.model,
    usage: result.usage,
  };
};

/**
 * Backwards-compatible alias for image analysis
 */
const analyzeImage = analyzeFileMultimodal;

/**
 * Check if a finding is recurring based on historical findings
 */
const checkRecurring = async (findingTitle, findingDescription, historicalFindings) => {
  checkRateLimit();
  if (!historicalFindings || historicalFindings.length === 0) {
    return {
      is_recurring: false,
      matching_ids: [],
      confidence: 'low',
      reason: 'No historical findings to compare.',
      provider: 'gemini',
      model: getModelChain()[0],
    };
  }

  const historicalText = historicalFindings
    .slice(0, 50)
    .map((f, i) => `${i + 1}. [${f.id}] ${f.title}: ${String(f.description || '').slice(0, 300)}`)
    .join('\n');

  const prompt = `You are an audit analysis assistant. Determine if the new finding below is recurring (appears in the historical findings list).

New Finding:
Title: ${findingTitle}
Description: ${String(findingDescription || '').slice(0, 2000)}

Historical Findings (last 50):
${historicalText}

Return ONLY a valid JSON object with no markdown:
{
  "is_recurring": true|false,
  "matching_ids": ["uuid1", "uuid2"],
  "confidence": "high|medium|low",
  "reason": "Brief explanation"
}`;

  const result = await runWithFallback(prompt, true, 1024);
  const parsed = parseJsonFromResponse(result.text, false);
  if (!parsed || typeof parsed !== 'object') {
    const err = new Error('Invalid JSON response from Gemini during recurring check');
    err.status = 502;
    err.code = 'AI_INVALID_JSON';
    throw err;
  }
  return {
    ...parsed,
    provider: 'gemini',
    model: result.model,
    usage: result.usage,
  };
};

/**
 * Generate 5-7 structured root-cause investigation questions for a finding
 */
const generateInvestigationQuestions = async (findingTitle, findingDescription) => {
  checkRateLimit();

  const prompt = `You are an expert engineering auditor. Generate 5-7 structured investigation questions for the following finding to guide root cause analysis (e.g. 5-Whys, process controls, training, verification).

Finding Title: ${findingTitle}
Finding Description: ${String(findingDescription || '').slice(0, 3000)}

Return ONLY a valid JSON array of strings with no markdown:
["Question 1", "Question 2", "Question 3", "Question 4", "Question 5"]`;

  const result = await runWithFallback(prompt, true, 1024);
  const parsed = parseJsonFromResponse(result.text, true);
  const questions = extractStringArray(parsed);
  if (questions.length === 0) {
    const err = new Error('Gemini returned no investigation questions');
    err.status = 502;
    err.code = 'AI_EMPTY_RESPONSE';
    throw err;
  }
  return {
    questions,
    provider: 'gemini',
    model: result.model,
    usage: result.usage,
  };
};

/**
 * Complex executive audit summary using Gemini
 */
const summarizeAudit = async (auditData) => {
  checkRateLimit();
  const findings = (auditData.findings || []).filter((f) => f && f.title);
  const findingsList = findings
    .map((f, i) => `${i + 1}. [${String(f.severity || 'minor').toUpperCase()}] ${f.title}`)
    .join('\n');

  const prompt = `Write a crisp, executive-ready engineering audit summary paragraph (4-5 sentences) highlighting overall risk posture, key findings, systemic patterns, and immediate priorities.

Audit: ${auditData.title}
Department: ${auditData.department_name}
Date: ${auditData.audit_date}
Status: ${auditData.status}
Total Findings: ${findings.length}
Critical: ${findings.filter((f) => f.severity === 'critical').length}
Major: ${findings.filter((f) => f.severity === 'major').length}
Minor: ${findings.filter((f) => f.severity === 'minor').length}
Observations: ${findings.filter((f) => f.severity === 'observation').length}

Findings:
${findingsList || 'None recorded yet.'}

Return ONLY plain summary prose, no JSON, no markdown headings.`;

  const result = await runWithFallback(prompt, false, 768);
  const trimmed = (result.text || '').trim();
  if (!trimmed) {
    const err = new Error('Gemini returned an empty summary');
    err.status = 502;
    err.code = 'AI_EMPTY_RESPONSE';
    throw err;
  }
  return {
    summary: trimmed,
    provider: 'gemini',
    model: result.model,
    usage: result.usage,
  };
};

module.exports = {
  isConfigured,
  getStatus,
  analyzeText,
  analyzeImage,
  analyzeFileMultimodal,
  checkRecurring,
  generateInvestigationQuestions,
  summarizeAudit,
  preprocessText,
};
