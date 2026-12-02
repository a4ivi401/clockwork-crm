-- UI language of the user (ru | uk | en). Reports pick their own language per export.
ALTER TABLE users ADD COLUMN locale text NOT NULL DEFAULT 'ru' CHECK (locale IN ('ru', 'uk', 'en'));
