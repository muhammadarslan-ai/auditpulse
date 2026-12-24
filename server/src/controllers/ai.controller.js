const AppDataSource = require('../config/data-source');
const Audit = require('../entities/Audit');
const AuditDocument = require('../entities/AuditDocument');
const Finding = require('../entities/Finding');
const aiRouter = require('../services/ai.router');
const { extractText, isImage, isPDF, resolveMimeType } = require('../utils/fileParser');
const fs = require('fs');

const getAuditRepo = () => AppDataSource.getRepository(Audit);
const getDocRepo = () => AppDataSource.getRepository(AuditDocument);
const getFindingRepo = () => AppDataSource.getRepository(Finding);

/**
 * GET /api/v1/ai/status
 * Returns configured AI providers, model chains, and routing table (never exposes API keys).
 */
const getStatus = async (req, res) => {
  res.json({ success: true, data: aiRouter.getProviderStatus() });
};

/**
 * POST /api/v1/audits/:id/analyze
 * Trigger AI analysis on unanalyzed documents (or force re-scan / single doc via body).
 * Routing:
 *  - Images & scanned PDFs -> Google Gemini Vision
 *  - Plain TXT / CSV (short) -> OpenRouter Free
 *  - PDF / DOCX / XLSX / complex docs -> Google Gemini
 */
const analyzeAudit = async (req, res, next) => {
  try {
    const { id: audit_id } = req.params;
    const { force = false, document_id = null, provider: forceProvider = null } = req.body || {};

    const auditCheck = await getAuditRepo().findOne({
      where: { id: audit_id },
      select: { id: true, auditor_id: true, department_id: true },
    });
    if (!auditCheck) {
      return res.status(404).json({ success: false, error: { code: 'NOT_FOUND', message: 'Audit not found' } });
    }
    if (req.user.role === 'auditor' && auditCheck.auditor_id !== req.user.id) {
      return res.status(403).json({ success: false, error: { code: 'FORBIDDEN', message: 'Not authorized to analyze this audit' } });
    }

    const where = { audit_id };
    if (document_id) {
      where.id = document_id;
    } else if (!force) {
      where.gemini_analyzed = false;
    }

    const docs = await getDocRepo().find({
      where,
      order: { uploaded_at: 'ASC' },
    });

    if (docs.length === 0) {
      return res.status(400).json({
        success: false,
        error: {
          code: 'NO_DOCUMENTS',
          message: force
            ? 'No documents uploaded for this audit yet.'
            : 'All uploaded documents have already been analyzed. Use Re-scan to analyze them again.',
        },
      });
    }

    const allFindings = [];
    const summaries = [];
    const recurringFlags = [];
    const errors = [];
    let documentsScanned = 0;

    for (const doc of docs) {
      try {
        if (!fs.existsSync(doc.file_path)) {
          errors.push({ file: doc.file_name, error: 'Uploaded file is missing on server disk' });
          continue;
        }

        let analysisResult;
        let scanMode = 'text';
        const resolvedMime = resolveMimeType(doc.file_path, doc.file_type);

        if (isImage(resolvedMime, doc.file_path)) {
          scanMode = 'vision_image';
          analysisResult = await aiRouter.analyzeFileMultimodal(doc.file_path, resolvedMime);
        } else {
          let textContent = doc.text_content;
          if (!textContent || textContent.trim().length < 20) {
            textContent = await extractText(doc.file_path, resolvedMime);
            if (textContent) {
              await getDocRepo().update({ id: doc.id }, { text_content: textContent });
            }
          }

          if (textContent && textContent.trim().length >= 30) {
            const useSimple =
              forceProvider === 'openrouter' ||
              (!forceProvider && aiRouter.isSimpleTextDocument(resolvedMime, doc.file_name, textContent));
            scanMode = useSimple ? 'simple_text' : 'complex_text';
            analysisResult = await aiRouter.analyzeDocumentText({
              textContent,
              mimeType: resolvedMime,
              fileName: doc.file_name,
              forceProvider: forceProvider === 'openrouter' || forceProvider === 'gemini' ? forceProvider : null,
            });
          } else if (isPDF(resolvedMime, doc.file_path)) {
            scanMode = 'vision_pdf';
            analysisResult = await aiRouter.analyzeFileMultimodal(doc.file_path, 'application/pdf');
          } else {
            errors.push({
              file: doc.file_name,
              error: 'Could not extract sufficient text from this document. Try uploading a PDF, DOCX, XLSX, CSV, TXT, or clear image.',
            });
            continue;
          }
        }

        if (analysisResult?.summary) {
          summaries.push({
            file: doc.file_name,
            mode: scanMode,
            provider: analysisResult.provider,
            model: analysisResult.model,
            summary: analysisResult.summary,
          });
        }
        if (Array.isArray(analysisResult?.recurring_flags)) {
          recurringFlags.push(...analysisResult.recurring_flags);
        }

        if (analysisResult?.findings?.length) {
          const findingRepo = getFindingRepo();
          for (const f of analysisResult.findings) {
            const payloadToStore = {
              summary: analysisResult.summary,
              source_file: doc.file_name,
              scan_mode: scanMode,
              ai_provider: analysisResult.provider,
              ai_model: analysisResult.model,
              suggested_action: f.suggested_action || '',
              investigation_questions: f.investigation_questions || [],
              recurring_flags: analysisResult.recurring_flags || [],
            };

            const inserted = await findingRepo.save(
              findingRepo.create({
                audit_id,
                title: f.title,
                description: f.description,
                severity: f.severity || 'minor',
                source: 'ai_suggested',
                ai_raw_output: JSON.stringify(payloadToStore),
              })
            );
            allFindings.push({
              ...inserted,
              source_file: doc.file_name,
              scan_mode: scanMode,
              ai_provider: analysisResult.provider,
              ai_model: analysisResult.model,
              suggested_action: f.suggested_action,
              investigation_questions: f.investigation_questions,
            });
          }
        }

        await getDocRepo().update({ id: doc.id }, { gemini_analyzed: true });
        documentsScanned++;
      } catch (docErr) {
        console.error(`Failed scanning ${doc.file_name}:`, docErr.message);
        errors.push({
          file: doc.file_name,
          provider: docErr.provider || null,
          code: docErr.code || 'SCAN_ERROR',
          error: docErr.message,
        });
      }
    }

    if (documentsScanned === 0 && errors.length > 0) {
      const firstStatus = errors.some((e) => e.code === 'AI_RATE_LIMIT') ? 429 : 422;
      return res.status(firstStatus).json({
        success: false,
        error: {
          code: 'SCAN_FAILED',
          message: errors.map((e) => `${e.file}: ${e.error}`).join(' | '),
          details: errors,
        },
      });
    }

    res.json({
      success: true,
      data: {
        documents_scanned: documentsScanned,
        findings_created: allFindings.length,
        findings: allFindings,
        summaries,
        recurring_flags: [...new Set(recurringFlags)],
        errors: errors.length > 0 ? errors : undefined,
      },
    });
  } catch (err) {
    next(err);
  }
};

/**
 * POST /api/v1/ai/suggest-questions (Google Gemini)
 */
const suggestQuestions = async (req, res, next) => {
  try {
    const { finding_id, finding_title, finding_description } = req.body;
    if (!finding_title || !finding_description) {
      return res.status(400).json({
        success: false,
        error: { code: 'VALIDATION_ERROR', message: 'finding_title and finding_description are required' },
      });
    }

    let findingRow = null;
    if (finding_id) {
      const findingRows = await AppDataSource.query(
        `SELECT f.id, f.ai_raw_output, a.auditor_id, a.department_id
         FROM findings f JOIN audits a ON f.audit_id = a.id
         WHERE f.id = $1`,
        [finding_id]
      );
      if (findingRows[0]) {
        const f = findingRows[0];
        const allowed =
          req.user.role === 'admin' ||
          (req.user.role === 'auditor' && f.auditor_id === req.user.id) ||
          (req.user.role === 'manager' && f.department_id === req.user.department_id);
        if (!allowed) {
          return res.status(403).json({ success: false, error: { code: 'FORBIDDEN', message: 'Access denied' } });
        }
        findingRow = f;
      }
    }

    const result = await aiRouter.generateInvestigationQuestions(finding_title, finding_description);
    const questions = result.questions || [];

    if (findingRow && questions.length > 0) {
      let existingAI = {};
      try {
        existingAI = findingRow.ai_raw_output ? JSON.parse(findingRow.ai_raw_output) : {};
      } catch (_) {
        existingAI = {};
      }
      const nextAI = {
        ...existingAI,
        investigation_questions: questions,
        questions_provider: result.provider,
        questions_model: result.model,
      };
      await getFindingRepo().update({ id: findingRow.id }, { ai_raw_output: JSON.stringify(nextAI) });
    }

    res.json({
      success: true,
      data: {
        questions,
        provider: result.provider,
        model: result.model,
        usage: result.usage,
      },
    });
  } catch (err) {
    next(err);
  }
};

/**
 * POST /api/v1/ai/summarize-audit
 * mode: 'basic' (default -> OpenRouter Free) | 'complex' (-> Google Gemini)
 */
const summarizeAudit = async (req, res, next) => {
  try {
    const { audit_id, mode = 'basic' } = req.body;
    const auditRows = await AppDataSource.query(
      `SELECT a.*, d.name as department_name,
              COALESCE(
                json_agg(json_build_object('title', f.title, 'severity', f.severity))
                FILTER (WHERE f.id IS NOT NULL),
                '[]'::json
              ) as findings
       FROM audits a
       JOIN departments d ON a.department_id = d.id
       LEFT JOIN findings f ON f.audit_id = a.id
       WHERE a.id = $1
       GROUP BY a.id, d.name`,
      [audit_id]
    );
    if (!auditRows[0]) {
      return res.status(404).json({ success: false, error: { code: 'NOT_FOUND', message: 'Audit not found' } });
    }
    const a = auditRows[0];
    const allowed =
      req.user.role === 'admin' ||
      (req.user.role === 'auditor' && a.auditor_id === req.user.id) ||
      (req.user.role === 'manager' && a.department_id === req.user.department_id);
    if (!allowed) {
      return res.status(403).json({ success: false, error: { code: 'FORBIDDEN', message: 'Access denied' } });
    }
    const result = await aiRouter.summarizeAudit(a, mode === 'complex' ? 'complex' : 'basic');
    res.json({
      success: true,
      data: {
        summary: result.summary,
        provider: result.provider,
        model: result.model,
        usage: result.usage,
      },
    });
  } catch (err) {
    next(err);
  }
};

/**
 * POST /api/v1/ai/classify-finding (OpenRouter Free)
 * Classifies severity and suggests a basic corrective action.
 */
const classifyFinding = async (req, res, next) => {
  try {
    const { title, description } = req.body || {};
    if (!title || !description) {
      return res.status(400).json({
        success: false,
        error: { code: 'VALIDATION_ERROR', message: 'title and description are required' },
      });
    }
    const result = await aiRouter.classifyAndSuggestAction(title, description);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
};

/**
 * POST /api/v1/ai/recurring-check (Google Gemini)
 */
const recurringCheck = async (req, res, next) => {
  try {
    const { finding_id } = req.body;
    const findingRows = await AppDataSource.query(
      `SELECT f.*, a.auditor_id, a.department_id
       FROM findings f JOIN audits a ON f.audit_id = a.id
       WHERE f.id = $1`,
      [finding_id]
    );
    if (!findingRows[0]) {
      return res.status(404).json({ success: false, error: { code: 'NOT_FOUND', message: 'Finding not found' } });
    }
    const fRow = findingRows[0];
    const allowed =
      req.user.role === 'admin' ||
      (req.user.role === 'auditor' && fRow.auditor_id === req.user.id) ||
      (req.user.role === 'manager' && fRow.department_id === req.user.department_id);
    if (!allowed) {
      return res.status(403).json({ success: false, error: { code: 'FORBIDDEN', message: 'Access denied' } });
    }

    const historical = await AppDataSource.query(
      `SELECT id, title, description FROM findings WHERE id != $1 ORDER BY created_at DESC LIMIT 50`,
      [finding_id]
    );

    const result = await aiRouter.checkRecurring(fRow.title, fRow.description, historical);

    if (result.is_recurring) {
      await getFindingRepo().update({ id: finding_id }, { is_recurring: true });
    }

    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
};

module.exports = {
  getStatus,
  analyzeAudit,
  suggestQuestions,
  summarizeAudit,
  classifyFinding,
  recurringCheck,
};
