/**
 * Two-Provider AI Router: OpenRouter Free + Google Gemini
 *
 * Assignment matrix (configurable via env, NO silent fallback to paid models, NO fake results):
 *  - OpenRouter Free:
 *      • Basic audit summaries (summarizeAudit when mode !== 'complex')
 *      • Simple finding generation (plain .txt / .csv documents under threshold)
 *      • Severity classification & basic corrective action suggestions
 *  - Google Gemini:
 *      • Image and scanned PDF multimodal vision analysis
 *      • Complex document analysis (PDF, DOCX, XLSX, or long documents)
 *      • Root-cause investigation questions
 *      • Recurring issue detection across historical audits
 *      • Complex audit analysis / executive summaries
 */

const openrouterService = require('./openrouter.service');
const geminiService = require('./gemini.service');

const SIMPLE_DOC_MAX_CHARS = Math.max(1000, Number(process.env.SIMPLE_DOC_MAX_CHARS) || 8000);

const getProviderStatus = () => ({
  openrouter: openrouterService.getStatus(),
  gemini: geminiService.getStatus(),
  routing: {
    basic_audit_summary: process.env.AI_SUMMARY_PROVIDER || 'openrouter',
    simple_document_scan: process.env.AI_SIMPLE_DOC_PROVIDER || 'openrouter',
    severity_classification: process.env.AI_CLASSIFY_PROVIDER || 'openrouter',
    corrective_action_suggestion: process.env.AI_ACTION_PROVIDER || 'openrouter',
    complex_document_scan: 'gemini',
    image_and_scanned_pdf_vision: 'gemini',
    investigation_questions: 'gemini',
    recurring_issue_detection: 'gemini',
    complex_audit_summary: 'gemini',
  },
});

/**
 * Determine whether a document should be scanned by OpenRouter Free (simple text)
 * or Google Gemini (complex document / PDF / DOCX / XLSX).
 */
const isSimpleTextDocument = (mimeType, fileName, textContent) => {
  const name = String(fileName || '').toLowerCase();
  const mime = String(mimeType || '').toLowerCase();
  const isPlain =
    mime === 'text/plain' ||
    mime === 'text/csv' ||
    name.endsWith('.txt') ||
    name.endsWith('.csv');
  const len = String(textContent || '').trim().length;
  return isPlain && len > 0 && len <= SIMPLE_DOC_MAX_CHARS;
};

const analyzeDocumentText = async ({ textContent, mimeType, fileName, forceProvider = null }) => {
  const preferred =
    forceProvider ||
    (isSimpleTextDocument(mimeType, fileName, textContent)
      ? (process.env.AI_SIMPLE_DOC_PROVIDER || 'openrouter')
      : 'gemini');

  if (preferred === 'openrouter') {
    return openrouterService.generateSimpleFindings(textContent);
  }
  return geminiService.analyzeText(textContent);
};

const analyzeFileMultimodal = async (filePath, mimeType) => {
  // Image and scanned PDF analysis is always assigned to Google Gemini Vision
  return geminiService.analyzeFileMultimodal(filePath, mimeType);
};

const summarizeAudit = async (auditData, mode = 'basic') => {
  const provider =
    mode === 'complex'
      ? 'gemini'
      : (process.env.AI_SUMMARY_PROVIDER || 'openrouter');

  if (provider === 'openrouter') {
    return openrouterService.summarizeAuditBasic(auditData);
  }
  return geminiService.summarizeAudit(auditData);
};

const classifyAndSuggestAction = async (title, description) => {
  // Assigned to OpenRouter Free
  const provider = process.env.AI_CLASSIFY_PROVIDER || 'openrouter';
  if (provider === 'openrouter') {
    return openrouterService.classifyAndSuggestAction(title, description);
  }
  // Explicit env override to gemini only if user chooses it
  const result = await geminiService.analyzeText(`Classify severity and suggest a corrective action for:\nTitle: ${title}\nDescription: ${description}`);
  const first = result.findings?.[0] || {};
  return {
    severity: first.severity || 'minor',
    severity_reason: result.summary || '',
    suggested_action: first.suggested_action || '',
    provider: 'gemini',
    model: result.model,
    usage: result.usage,
  };
};

const generateInvestigationQuestions = async (findingTitle, findingDescription) => {
  // Assigned to Google Gemini
  return geminiService.generateInvestigationQuestions(findingTitle, findingDescription);
};

const checkRecurring = async (findingTitle, findingDescription, historicalFindings) => {
  // Assigned to Google Gemini
  return geminiService.checkRecurring(findingTitle, findingDescription, historicalFindings);
};

module.exports = {
  getProviderStatus,
  isSimpleTextDocument,
  analyzeDocumentText,
  analyzeFileMultimodal,
  summarizeAudit,
  classifyAndSuggestAction,
  generateInvestigationQuestions,
  checkRecurring,
};
