-- Artifacts may carry an uploaded file (pdf, docx, pptx, images, …); `content` stays as markdown notes.
-- file_path is relative to UPLOAD_DIR and never leaves the API.
ALTER TABLE artifacts
  ADD COLUMN file_path text,
  ADD COLUMN file_name text,
  ADD COLUMN file_mime text,
  ADD COLUMN file_size bigint;

CREATE INDEX artifacts_file_path_idx ON artifacts(file_path) WHERE file_path IS NOT NULL;
