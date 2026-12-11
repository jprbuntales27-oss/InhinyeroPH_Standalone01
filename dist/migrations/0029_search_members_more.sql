-- Members page directory search (worker membersPage) uses the member search index too, so it also needs what the
-- directory search always covered: industry and areas of expertise (both public on every profile). Rebuilds the member
-- triggers and the member rows of the index with those added.

DROP TRIGGER users_search_ins;
DROP TRIGGER users_search_upd;

CREATE TRIGGER users_search_ins AFTER INSERT ON users BEGIN
  INSERT OR IGNORE INTO search_keys (kind, ref) VALUES ('u', new.id);
  INSERT INTO people_fts (rowid, name, about)
    SELECT k.id,
      COALESCE(new.username, '') || ' ' || CASE WHEN json_valid(new.profile) THEN COALESCE(json_extract(new.profile, '$.first'), '') || ' ' || COALESCE(json_extract(new.profile, '$.last'), '') || ' ' || COALESCE(json_extract(new.profile, '$.suffix'), '') ELSE '' END,
      CASE WHEN json_valid(new.profile) THEN COALESCE(json_extract(new.profile, '$.discipline'), '') || ' ' || COALESCE(json_extract(new.profile, '$.jobRole'), '') || ' ' || COALESCE(json_extract(new.profile, '$.title'), '') || ' ' || COALESCE(json_extract(new.profile, '$.industry'), '') || ' ' || COALESCE(json_extract(new.profile, '$.expertise'), '') ELSE '' END
    FROM search_keys k WHERE k.kind = 'u' AND k.ref = new.id AND new.status = 'active' AND new.hidden_at = 0;
END;

CREATE TRIGGER users_search_upd AFTER UPDATE OF username, profile, status, hidden_at ON users BEGIN
  DELETE FROM people_fts WHERE rowid = (SELECT id FROM search_keys WHERE kind = 'u' AND ref = old.id);
  INSERT OR IGNORE INTO search_keys (kind, ref) VALUES ('u', new.id);
  INSERT INTO people_fts (rowid, name, about)
    SELECT k.id,
      COALESCE(new.username, '') || ' ' || CASE WHEN json_valid(new.profile) THEN COALESCE(json_extract(new.profile, '$.first'), '') || ' ' || COALESCE(json_extract(new.profile, '$.last'), '') || ' ' || COALESCE(json_extract(new.profile, '$.suffix'), '') ELSE '' END,
      CASE WHEN json_valid(new.profile) THEN COALESCE(json_extract(new.profile, '$.discipline'), '') || ' ' || COALESCE(json_extract(new.profile, '$.jobRole'), '') || ' ' || COALESCE(json_extract(new.profile, '$.title'), '') || ' ' || COALESCE(json_extract(new.profile, '$.industry'), '') || ' ' || COALESCE(json_extract(new.profile, '$.expertise'), '') ELSE '' END
    FROM search_keys k WHERE k.kind = 'u' AND k.ref = new.id AND new.status = 'active' AND new.hidden_at = 0;
END;

DELETE FROM people_fts;
INSERT INTO people_fts (rowid, name, about)
  SELECT k.id,
    COALESCE(u.username, '') || ' ' || CASE WHEN json_valid(u.profile) THEN COALESCE(json_extract(u.profile, '$.first'), '') || ' ' || COALESCE(json_extract(u.profile, '$.last'), '') || ' ' || COALESCE(json_extract(u.profile, '$.suffix'), '') ELSE '' END,
    CASE WHEN json_valid(u.profile) THEN COALESCE(json_extract(u.profile, '$.discipline'), '') || ' ' || COALESCE(json_extract(u.profile, '$.jobRole'), '') || ' ' || COALESCE(json_extract(u.profile, '$.title'), '') || ' ' || COALESCE(json_extract(u.profile, '$.industry'), '') || ' ' || COALESCE(json_extract(u.profile, '$.expertise'), '') ELSE '' END
  FROM search_keys k JOIN users u ON u.id = k.ref WHERE k.kind = 'u' AND u.status = 'active' AND u.hidden_at = 0;
