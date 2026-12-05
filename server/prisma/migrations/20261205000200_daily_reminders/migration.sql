CREATE TABLE daily_reminders (
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  reading_date date NOT NULL,
  PRIMARY KEY (user_id, reading_date)
);
