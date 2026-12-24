-- Widen file_type columns to store full MIME types such as .docx (71 chars) and .xlsx (65 chars)
ALTER TABLE audit_documents ALTER COLUMN file_type TYPE VARCHAR(150);
ALTER TABLE capa_evidence ALTER COLUMN file_type TYPE VARCHAR(150);
