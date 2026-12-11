-- Messenger: file attachments (PDF, Office documents, text/CSV, ZIP, DWG/DXF). A file is a dm_media row of kind 'file',
-- stored in R2 like photos and videos ("dm/<id>"), and is always served as a download (worker: /api/dm/media?kind=file).
ALTER TABLE dm_media ADD COLUMN name TEXT;
-- The file's name and size on the message, so the chat can show them without another lookup.
ALTER TABLE dm_messages ADD COLUMN media_name TEXT;
ALTER TABLE dm_messages ADD COLUMN media_size INTEGER;
