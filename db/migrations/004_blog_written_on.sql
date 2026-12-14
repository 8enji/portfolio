-- Allow an optional original writing date on blog revisions. This only
-- extends the blog validator. Existing revisions and publication times are unchanged.
CREATE OR REPLACE FUNCTION content.valid_metadata(kind text, metadata jsonb) RETURNS boolean
LANGUAGE sql IMMUTABLE STRICT AS $$
    SELECT coalesce(jsonb_typeof(metadata) = 'object' AND CASE kind
        WHEN 'garden_note' THEN
            metadata - 'maturity' = '{}'::jsonb
            AND metadata->>'maturity' IN ('seedling', 'budding', 'evergreen')
        WHEN 'blog_post' THEN
            metadata - ARRAY['coverImage', 'series', 'writtenOn'] = '{}'::jsonb
            AND (NOT metadata ? 'writtenOn' OR (jsonb_typeof(metadata->'writtenOn') = 'string'
                AND metadata->>'writtenOn' ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
                AND pg_input_is_valid(metadata->>'writtenOn', 'date')))
            AND (NOT metadata ? 'coverImage' OR (jsonb_typeof(metadata->'coverImage') = 'string'
                AND length(metadata->>'coverImage') BETWEEN 1 AND 2048))
            AND (NOT metadata ? 'series' OR (jsonb_typeof(metadata->'series') = 'string'
                AND length(btrim(metadata->>'series')) BETWEEN 1 AND 160))
        WHEN 'music_review' THEN
            metadata - ARRAY['artist', 'album', 'rating', 'artwork', 'listeningLinks'] = '{}'::jsonb
            AND jsonb_typeof(metadata->'artist') = 'string' AND length(btrim(metadata->>'artist')) BETWEEN 1 AND 200
            AND jsonb_typeof(metadata->'album') = 'string' AND length(btrim(metadata->>'album')) BETWEEN 1 AND 200
            AND CASE WHEN NOT metadata ? 'rating' THEN true
                WHEN jsonb_typeof(metadata->'rating') = 'number' THEN (metadata->>'rating')::numeric BETWEEN 0 AND 10
                ELSE false END
            AND (NOT metadata ? 'artwork' OR (jsonb_typeof(metadata->'artwork') = 'string'
                AND length(metadata->>'artwork') BETWEEN 1 AND 2048))
            AND CASE WHEN NOT metadata ? 'listeningLinks' THEN true
                WHEN jsonb_typeof(metadata->'listeningLinks') = 'array' THEN
                    jsonb_array_length(metadata->'listeningLinks') <= 10 AND NOT EXISTS (
                        SELECT 1 FROM jsonb_array_elements(metadata->'listeningLinks') AS link
                        WHERE jsonb_typeof(link) <> 'object' OR link - ARRAY['label', 'url'] <> '{}'::jsonb
                        OR coalesce(jsonb_typeof(link->'label') <> 'string' OR length(btrim(link->>'label')) NOT BETWEEN 1 AND 80, true)
                        OR coalesce(jsonb_typeof(link->'url') <> 'string' OR length(link->>'url') NOT BETWEEN 1 AND 2048, true)
                    )
                ELSE false END
        ELSE false END, false);
$$;
