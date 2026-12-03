CREATE TABLE IF NOT EXISTS reading (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id TEXT NOT NULL,
  title TEXT NOT NULL CHECK (length(title) BETWEEN 1 AND 200),
  author TEXT CHECK (author IS NULL OR length(author) <= 100),
  started_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  finished_at TIMESTAMPTZ,
  rating SMALLINT CHECK (rating IS NULL OR rating BETWEEN 1 AND 5),
  review TEXT CHECK (review IS NULL OR length(review) <= 1000),
  format TEXT CHECK (format IS NULL OR length(format) BETWEEN 1 AND 50)
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_open_book
  ON reading (user_id, lower(title)) WHERE finished_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_user ON reading (user_id, started_at);
