-- Trigram matching for fuzzy name search and the attendance matcher (docs/modules/02 §3).
-- Must run before the GIN trigram indexes created in the next migration. Neon supports pg_trgm.
CREATE EXTENSION IF NOT EXISTS pg_trgm;
