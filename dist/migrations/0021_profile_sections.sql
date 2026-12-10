-- Profile sections (src/worker.js "profile sections"): Work Experience, Education, Projects, About, Skills, Licenses &
-- Certifications, Training and Seminars, Recommendations, Publications and Organizations, as one JSON object per member.
-- Shown on the member's profile page and used to fill the CV / Resume Builder.
CREATE TABLE profile_sections (
  user_id    TEXT PRIMARY KEY,
  data       TEXT NOT NULL DEFAULT '{}',
  updated_at INTEGER NOT NULL
);
