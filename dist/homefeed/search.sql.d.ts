export declare const SEARCH_VERSION = 1;
export declare const IDX_CARD_FTS = "idx_homefeed_search_v1";
export declare const IDX_CARD_TITLE_TRGM = "idx_homefeed_title_trgm";
export declare const IDX_LAYER_TOPIC_TRGM = "idx_layer_topic_trgm";
export declare const IDX_PEOPLE_NAME_TRGM = "idx_profile_user_name_trgm";
export declare const IDX_PEOPLE_USERNAME_TRGM = "idx_profile_user_username_trgm";
export declare const DOC_EXTRA_FN = "\nCREATE OR REPLACE FUNCTION collabrr_doc_extra(b jsonb) RETURNS text\nLANGUAGE sql IMMUTABLE PARALLEL SAFE AS $fn$\n  SELECT COALESCE(string_agg(x, ' '), '') FROM (\n    SELECT CASE e->>'type'\n      WHEN 'chart' THEN concat_ws(' ',\n        e->>'title',\n        (SELECT string_agg(v, ' ') FROM jsonb_array_elements_text(\n          CASE WHEN jsonb_typeof(e->'labels') = 'array' THEN e->'labels' ELSE '[]'::jsonb END) v),\n        (SELECT string_agg(s->>'name', ' ') FROM jsonb_array_elements(\n          CASE WHEN jsonb_typeof(e->'series') = 'array' THEN e->'series' ELSE '[]'::jsonb END) s))\n      WHEN 'html' THEN left(regexp_replace(regexp_replace(\n        regexp_replace(COALESCE(e->>'html', ''), '<(script|style)[^>]*>.*?</(script|style)>', ' ', 'gi'),\n        '<[^>]+>|&[a-zA-Z#0-9]+;', ' ', 'g'), 's+', ' ', 'g'), 4000)\n    END AS x\n    FROM jsonb_array_elements(CASE WHEN jsonb_typeof(b) = 'array' THEN b ELSE '[]'::jsonb END) e\n  ) t\n$fn$";
export declare const cardDoc: (a: string) => string;
export declare const SETUP: (trgm: boolean) => string[];
