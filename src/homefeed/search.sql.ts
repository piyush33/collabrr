// src/homefeed/search.sql.ts
//
// The SQL behind search, in one place: the expressions the indexes are built
// on must match the ones the queries use, character for character, or
// Postgres won't use the index.

/** Bump when DOC_EXTRA or the document expression changes (rebuilds the index). */
export const SEARCH_VERSION = 1;
export const IDX_CARD_FTS = `idx_homefeed_search_v${SEARCH_VERSION}`;
export const IDX_CARD_TITLE_TRGM = 'idx_homefeed_title_trgm';
export const IDX_LAYER_TOPIC_TRGM = 'idx_layer_topic_trgm';
export const IDX_PEOPLE_NAME_TRGM = 'idx_profile_user_name_trgm';
export const IDX_PEOPLE_USERNAME_TRGM = 'idx_profile_user_username_trgm';

/**
 * Hybrid-doc text the card's `text` doesn't carry: chart titles, labels and
 * series names, and the visible text of interactive blocks (scripts, styles
 * and tags removed). Text blocks and captions are already in `text`.
 */
export const DOC_EXTRA_FN = `
CREATE OR REPLACE FUNCTION collabrr_doc_extra(b jsonb) RETURNS text
LANGUAGE sql IMMUTABLE PARALLEL SAFE AS $fn$
  SELECT COALESCE(string_agg(x, ' '), '') FROM (
    SELECT CASE e->>'type'
      WHEN 'chart' THEN concat_ws(' ',
        e->>'title',
        (SELECT string_agg(v, ' ') FROM jsonb_array_elements_text(
          CASE WHEN jsonb_typeof(e->'labels') = 'array' THEN e->'labels' ELSE '[]'::jsonb END) v),
        (SELECT string_agg(s->>'name', ' ') FROM jsonb_array_elements(
          CASE WHEN jsonb_typeof(e->'series') = 'array' THEN e->'series' ELSE '[]'::jsonb END) s))
      WHEN 'html' THEN left(regexp_replace(regexp_replace(
        regexp_replace(COALESCE(e->>'html', ''), '<(script|style)[^>]*>.*?</(script|style)>', ' ', 'gi'),
        '<[^>]+>|&[a-zA-Z#0-9]+;', ' ', 'g'), '\s+', ' ', 'g'), 4000)
    END AS x
    FROM jsonb_array_elements(CASE WHEN jsonb_typeof(b) = 'array' THEN b ELSE '[]'::jsonb END) e
  ) t
$fn$`;

/** A card's search document: title (A), description (B), body (C). */
export const cardDoc = (a: string) =>
  `(setweight(to_tsvector('english'::regconfig, COALESCE(${a}.title, '')), 'A') || ` +
  `setweight(to_tsvector('english'::regconfig, COALESCE(${a}.description, '')), 'B') || ` +
  `setweight(to_tsvector('english'::regconfig, COALESCE(${a}.text, '') || ' ' || collabrr_doc_extra(${a}.blocks)), 'C'))`;

/** Statements that set search up; each is safe to run again. */
export const SETUP = (trgm: boolean) => [
  DOC_EXTRA_FN,
  `CREATE INDEX IF NOT EXISTS ${IDX_CARD_FTS} ON homefeed USING gin (${cardDoc('homefeed')})`,
  ...(trgm
    ? [
        `CREATE INDEX IF NOT EXISTS ${IDX_CARD_TITLE_TRGM} ON homefeed USING gin (title gin_trgm_ops)`,
        `CREATE INDEX IF NOT EXISTS ${IDX_LAYER_TOPIC_TRGM} ON linked_card_layer USING gin (topic gin_trgm_ops)`,
        `CREATE INDEX IF NOT EXISTS ${IDX_PEOPLE_NAME_TRGM} ON profile_user USING gin (name gin_trgm_ops)`,
        `CREATE INDEX IF NOT EXISTS ${IDX_PEOPLE_USERNAME_TRGM} ON profile_user USING gin (username gin_trgm_ops)`,
      ]
    : []),
];
