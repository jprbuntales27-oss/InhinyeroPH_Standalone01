-- Search index for the header search (worker siteSearch, GET /api/search).
-- Full-text tables (SQLite FTS5) let a search read only the rows that match, so it stays fast however many members,
-- discussions and posts there are. Words match by their start: "libu" finds "Libunao", "cab" finds "cable".
-- Accents are ignored ("pena" finds "Peña").
--
-- search_keys gives every indexed row a stable number (the full-text tables need an integer row id; the site's ids are
-- text). The triggers below keep the index up to date on every insert, edit and delete, whichever part of the site
-- makes the change. Members are indexed only on what others can see of them: name, username, discipline, job title.
-- Who is shown in results (privacy settings, completed profile) is still decided by the worker.

CREATE TABLE search_keys (
  id   INTEGER PRIMARY KEY,
  kind TEXT NOT NULL,          -- 'u' member, 't' Forum discussion, 'p' feed post
  ref  TEXT NOT NULL,
  UNIQUE (kind, ref)
);

CREATE VIRTUAL TABLE people_fts USING fts5(name, about, tokenize = 'unicode61 remove_diacritics 2', prefix = '2 3');
CREATE VIRTUAL TABLE thread_fts USING fts5(title, body, tokenize = 'unicode61 remove_diacritics 2', prefix = '2 3');
CREATE VIRTUAL TABLE post_fts   USING fts5(title, body, tokenize = 'unicode61 remove_diacritics 2', prefix = '2 3');

-- ---------------------------------------------------------------- members
CREATE TRIGGER users_search_ins AFTER INSERT ON users BEGIN
  INSERT OR IGNORE INTO search_keys (kind, ref) VALUES ('u', new.id);
  INSERT INTO people_fts (rowid, name, about)
    SELECT k.id,
      COALESCE(new.username, '') || ' ' || CASE WHEN json_valid(new.profile) THEN COALESCE(json_extract(new.profile, '$.first'), '') || ' ' || COALESCE(json_extract(new.profile, '$.last'), '') || ' ' || COALESCE(json_extract(new.profile, '$.suffix'), '') ELSE '' END,
      CASE WHEN json_valid(new.profile) THEN COALESCE(json_extract(new.profile, '$.discipline'), '') || ' ' || COALESCE(json_extract(new.profile, '$.jobRole'), '') || ' ' || COALESCE(json_extract(new.profile, '$.title'), '') ELSE '' END
    FROM search_keys k WHERE k.kind = 'u' AND k.ref = new.id AND new.status = 'active' AND new.hidden_at = 0;
END;

CREATE TRIGGER users_search_upd AFTER UPDATE OF username, profile, status, hidden_at ON users BEGIN
  DELETE FROM people_fts WHERE rowid = (SELECT id FROM search_keys WHERE kind = 'u' AND ref = old.id);
  INSERT OR IGNORE INTO search_keys (kind, ref) VALUES ('u', new.id);
  INSERT INTO people_fts (rowid, name, about)
    SELECT k.id,
      COALESCE(new.username, '') || ' ' || CASE WHEN json_valid(new.profile) THEN COALESCE(json_extract(new.profile, '$.first'), '') || ' ' || COALESCE(json_extract(new.profile, '$.last'), '') || ' ' || COALESCE(json_extract(new.profile, '$.suffix'), '') ELSE '' END,
      CASE WHEN json_valid(new.profile) THEN COALESCE(json_extract(new.profile, '$.discipline'), '') || ' ' || COALESCE(json_extract(new.profile, '$.jobRole'), '') || ' ' || COALESCE(json_extract(new.profile, '$.title'), '') ELSE '' END
    FROM search_keys k WHERE k.kind = 'u' AND k.ref = new.id AND new.status = 'active' AND new.hidden_at = 0;
END;

CREATE TRIGGER users_search_del AFTER DELETE ON users BEGIN
  DELETE FROM people_fts WHERE rowid = (SELECT id FROM search_keys WHERE kind = 'u' AND ref = old.id);
  DELETE FROM search_keys WHERE kind = 'u' AND ref = old.id;
END;

-- ---------------------------------------------------------------- Forum discussions
CREATE TRIGGER threads_search_ins AFTER INSERT ON forum_threads BEGIN
  INSERT OR IGNORE INTO search_keys (kind, ref) VALUES ('t', new.id);
  INSERT INTO thread_fts (rowid, title, body)
    SELECT k.id, COALESCE(new.title, ''), substr(COALESCE(new.body, ''), 1, 4000) || ' ' || COALESCE(new.tags, '')
    FROM search_keys k WHERE k.kind = 't' AND k.ref = new.id AND new.deleted = 0;
END;

CREATE TRIGGER threads_search_upd AFTER UPDATE OF title, body, tags, deleted ON forum_threads BEGIN
  DELETE FROM thread_fts WHERE rowid = (SELECT id FROM search_keys WHERE kind = 't' AND ref = old.id);
  INSERT OR IGNORE INTO search_keys (kind, ref) VALUES ('t', new.id);
  INSERT INTO thread_fts (rowid, title, body)
    SELECT k.id, COALESCE(new.title, ''), substr(COALESCE(new.body, ''), 1, 4000) || ' ' || COALESCE(new.tags, '')
    FROM search_keys k WHERE k.kind = 't' AND k.ref = new.id AND new.deleted = 0;
END;

CREATE TRIGGER threads_search_del AFTER DELETE ON forum_threads BEGIN
  DELETE FROM thread_fts WHERE rowid = (SELECT id FROM search_keys WHERE kind = 't' AND ref = old.id);
  DELETE FROM search_keys WHERE kind = 't' AND ref = old.id;
END;

-- ---------------------------------------------------------------- feed posts (not reposts, not the feed copies of Forum discussions)
CREATE TRIGGER posts_search_ins AFTER INSERT ON feed_posts BEGIN
  INSERT OR IGNORE INTO search_keys (kind, ref) VALUES ('p', new.id);
  INSERT INTO post_fts (rowid, title, body)
    SELECT k.id, COALESCE(new.title, ''), substr(COALESCE(new.body, ''), 1, 4000) || ' ' || COALESCE(new.tag, '')
    FROM search_keys k WHERE k.kind = 'p' AND k.ref = new.id AND new.deleted = 0 AND new.kind <> 'forum' AND new.repost_id IS NULL;
END;

CREATE TRIGGER posts_search_upd AFTER UPDATE OF title, body, tag, deleted ON feed_posts BEGIN
  DELETE FROM post_fts WHERE rowid = (SELECT id FROM search_keys WHERE kind = 'p' AND ref = old.id);
  INSERT OR IGNORE INTO search_keys (kind, ref) VALUES ('p', new.id);
  INSERT INTO post_fts (rowid, title, body)
    SELECT k.id, COALESCE(new.title, ''), substr(COALESCE(new.body, ''), 1, 4000) || ' ' || COALESCE(new.tag, '')
    FROM search_keys k WHERE k.kind = 'p' AND k.ref = new.id AND new.deleted = 0 AND new.kind <> 'forum' AND new.repost_id IS NULL;
END;

CREATE TRIGGER posts_search_del AFTER DELETE ON feed_posts BEGIN
  DELETE FROM post_fts WHERE rowid = (SELECT id FROM search_keys WHERE kind = 'p' AND ref = old.id);
  DELETE FROM search_keys WHERE kind = 'p' AND ref = old.id;
END;

-- ---------------------------------------------------------------- everything that already exists
INSERT INTO search_keys (kind, ref) SELECT 'u', id FROM users WHERE status = 'active' AND hidden_at = 0;
INSERT INTO people_fts (rowid, name, about)
  SELECT k.id,
    COALESCE(u.username, '') || ' ' || CASE WHEN json_valid(u.profile) THEN COALESCE(json_extract(u.profile, '$.first'), '') || ' ' || COALESCE(json_extract(u.profile, '$.last'), '') || ' ' || COALESCE(json_extract(u.profile, '$.suffix'), '') ELSE '' END,
    CASE WHEN json_valid(u.profile) THEN COALESCE(json_extract(u.profile, '$.discipline'), '') || ' ' || COALESCE(json_extract(u.profile, '$.jobRole'), '') || ' ' || COALESCE(json_extract(u.profile, '$.title'), '') ELSE '' END
  FROM search_keys k JOIN users u ON u.id = k.ref WHERE k.kind = 'u';

INSERT INTO search_keys (kind, ref) SELECT 't', id FROM forum_threads WHERE deleted = 0;
INSERT INTO thread_fts (rowid, title, body)
  SELECT k.id, COALESCE(t.title, ''), substr(COALESCE(t.body, ''), 1, 4000) || ' ' || COALESCE(t.tags, '')
  FROM search_keys k JOIN forum_threads t ON t.id = k.ref WHERE k.kind = 't';

INSERT INTO search_keys (kind, ref) SELECT 'p', id FROM feed_posts WHERE deleted = 0 AND kind <> 'forum' AND repost_id IS NULL;
INSERT INTO post_fts (rowid, title, body)
  SELECT k.id, COALESCE(p.title, ''), substr(COALESCE(p.body, ''), 1, 4000) || ' ' || COALESCE(p.tag, '')
  FROM search_keys k JOIN feed_posts p ON p.id = k.ref WHERE k.kind = 'p';
