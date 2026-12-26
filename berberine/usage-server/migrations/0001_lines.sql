CREATE TABLE lines (
  install TEXT NOT NULL,
  id TEXT NOT NULL,
  received INTEGER NOT NULL,
  line TEXT NOT NULL,
  PRIMARY KEY (install, id)
) WITHOUT ROWID;

CREATE INDEX lines_received ON lines (received);

CREATE TABLE days (
  day INTEGER PRIMARY KEY,
  lines INTEGER NOT NULL
);
