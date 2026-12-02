"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.SETUP = exports.cardDoc = exports.DOC_EXTRA_FN = exports.IDX_PEOPLE_USERNAME_TRGM = exports.IDX_PEOPLE_NAME_TRGM = exports.IDX_LAYER_TOPIC_TRGM = exports.IDX_CARD_TITLE_TRGM = exports.IDX_CARD_FTS = exports.SEARCH_VERSION = void 0;
exports.SEARCH_VERSION = 1;
exports.IDX_CARD_FTS = `idx_homefeed_search_v${exports.SEARCH_VERSION}`;
exports.IDX_CARD_TITLE_TRGM = 'idx_homefeed_title_trgm';
exports.IDX_LAYER_TOPIC_TRGM = 'idx_layer_topic_trgm';
exports.IDX_PEOPLE_NAME_TRGM = 'idx_profile_user_name_trgm';
exports.IDX_PEOPLE_USERNAME_TRGM = 'idx_profile_user_username_trgm';
exports.DOC_EXTRA_FN = `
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
const cardDoc = (a) => `(setweight(to_tsvector('english'::regconfig, COALESCE(${a}.title, '')), 'A') || ` +
    `setweight(to_tsvector('english'::regconfig, COALESCE(${a}.description, '')), 'B') || ` +
    `setweight(to_tsvector('english'::regconfig, COALESCE(${a}.text, '') || ' ' || collabrr_doc_extra(${a}.blocks)), 'C'))`;
exports.cardDoc = cardDoc;
const SETUP = (trgm) => [
    exports.DOC_EXTRA_FN,
    `CREATE INDEX IF NOT EXISTS ${exports.IDX_CARD_FTS} ON homefeed USING gin (${(0, exports.cardDoc)('homefeed')})`,
    ...(trgm
        ? [
            `CREATE INDEX IF NOT EXISTS ${exports.IDX_CARD_TITLE_TRGM} ON homefeed USING gin (title gin_trgm_ops)`,
            `CREATE INDEX IF NOT EXISTS ${exports.IDX_LAYER_TOPIC_TRGM} ON linked_card_layer USING gin (topic gin_trgm_ops)`,
            `CREATE INDEX IF NOT EXISTS ${exports.IDX_PEOPLE_NAME_TRGM} ON profile_user USING gin (name gin_trgm_ops)`,
            `CREATE INDEX IF NOT EXISTS ${exports.IDX_PEOPLE_USERNAME_TRGM} ON profile_user USING gin (username gin_trgm_ops)`,
        ]
        : []),
];
exports.SETUP = SETUP;
//# sourceMappingURL=search.sql.js.map