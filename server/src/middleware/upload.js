const multer = require('multer');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');

const ALLOWED_TYPES = [
  'application/pdf',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.ms-excel',
  'text/csv',
  'text/plain',
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
];

const ALLOWED_EXTENSIONS = ['.pdf', '.docx', '.doc', '.xlsx', '.xls', '.csv', '.txt', '.jpg', '.jpeg', '.png', '.webp'];

const ALLOWED_DETECTED_MIMES = new Set([
  'application/pdf',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.ms-excel',
  'application/msword',
  'application/zip', // OOXML (.docx/.xlsx) containers
  'application/x-cfb', // Legacy .doc/.xls containers
  'image/jpeg',
  'image/png',
  'image/webp',
]);

const TEXT_EXTENSIONS = new Set(['.csv', '.txt']);

const MAX_SIZE = 20 * 1024 * 1024; // 20 MB

const resolveUploadsBase = () => {
  const configured = process.env.UPLOAD_DIR;
  if (!configured) return path.resolve(__dirname, '../../uploads');
  return path.isAbsolute(configured)
    ? configured
    : path.resolve(__dirname, '../..', configured);
};

const createStorage = (subfolder) =>
  multer.diskStorage({
    destination: (req, file, cb) => {
      const dir = path.join(resolveUploadsBase(), subfolder);
      fs.mkdirSync(dir, { recursive: true });
      cb(null, dir);
    },
    filename: (req, file, cb) => {
      const ext = path.extname(file.originalname || '').toLowerCase();
      const safeExt = ALLOWED_EXTENSIONS.includes(ext) ? ext : '';
      cb(null, `${req.user?.id || 'unknown'}_${Date.now()}_${crypto.randomUUID()}${safeExt}`);
    },
  });

const fileFilter = (req, file, cb) => {
  const ext = path.extname(file.originalname || '').toLowerCase();
  const mime = (file.mimetype || '').toLowerCase();
  // Require allowed extension AND either an allowed MIME type or generic octet-stream (verified by magic bytes below)
  if (ALLOWED_EXTENSIONS.includes(ext) && (ALLOWED_TYPES.includes(mime) || mime === 'application/octet-stream')) {
    cb(null, true);
  } else {
    cb(new Error(`File type not allowed: ${file.mimetype} (${ext || 'unknown ext'})`), false);
  }
};

const safeUnlink = (filePath) => {
  try {
    if (filePath && fs.existsSync(filePath)) fs.unlinkSync(filePath);
  } catch (_) {}
};

// Verify uploaded file contents via magic bytes (uses dynamic import for ESM-only file-type)
const verifyUploadedFile = async (req, res, next) => {
  if (!req.file) return next();
  try {
    const ext = path.extname(req.file.originalname || '').toLowerCase();
    const { fileTypeFromFile } = await import('file-type');
    const detected = await fileTypeFromFile(req.file.path);

    if (TEXT_EXTENSIONS.has(ext)) {
      // Plain text / CSV should not contain binary magic headers (e.g. disguised EXE/PDF/HTML zip)
      if (detected) {
        safeUnlink(req.file.path);
        return res.status(400).json({
          success: false,
          error: { code: 'INVALID_FILE_TYPE', message: `Uploaded ${ext} file contains unexpected binary content (${detected.mime})` },
        });
      }
      return next();
    }

    if (!detected || !ALLOWED_DETECTED_MIMES.has(detected.mime)) {
      safeUnlink(req.file.path);
      return res.status(400).json({
        success: false,
        error: { code: 'INVALID_FILE_TYPE', message: `File content does not match an allowed format (${detected?.mime || 'unknown'})` },
      });
    }

    next();
  } catch (err) {
    safeUnlink(req.file.path);
    next(err);
  }
};

const auditDocUpload = multer({
  storage: createStorage('audit-documents'),
  fileFilter,
  limits: { fileSize: MAX_SIZE },
});

const evidenceUpload = multer({
  storage: createStorage('capa-evidence'),
  fileFilter,
  limits: { fileSize: MAX_SIZE },
});

module.exports = { auditDocUpload, evidenceUpload, verifyUploadedFile };
