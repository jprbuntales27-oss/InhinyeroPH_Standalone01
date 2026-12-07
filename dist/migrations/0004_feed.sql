-- Home news feed: member posts, comments and "Helpful" reactions.
-- author_id has no foreign key on purpose: when an account is deleted its posts stay, shown as "Former member".
CREATE TABLE feed_posts (
  id         TEXT PRIMARY KEY,
  author_id  TEXT NOT NULL,
  kind       TEXT NOT NULL DEFAULT 'post',     -- post | question | article | calculation
  discipline TEXT NOT NULL DEFAULT '',
  title      TEXT NOT NULL DEFAULT '',
  body       TEXT NOT NULL,
  tag        TEXT NOT NULL DEFAULT '',
  deleted    INTEGER NOT NULL DEFAULT 0,
  deleted_by TEXT,
  edited_at  INTEGER,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX feed_posts_created ON feed_posts(deleted, created_at);
CREATE INDEX feed_posts_author ON feed_posts(author_id, created_at);

CREATE TABLE feed_comments (
  id         TEXT PRIMARY KEY,
  post_id    TEXT NOT NULL REFERENCES feed_posts(id),
  author_id  TEXT NOT NULL,
  body       TEXT NOT NULL,
  deleted    INTEGER NOT NULL DEFAULT 0,
  deleted_by TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX feed_comments_post ON feed_comments(post_id, created_at);
CREATE INDEX feed_comments_author ON feed_comments(author_id);

CREATE TABLE feed_reactions (
  post_id    TEXT NOT NULL REFERENCES feed_posts(id),
  user_id    TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (post_id, user_id)
);
CREATE INDEX feed_reactions_user ON feed_reactions(user_id);
