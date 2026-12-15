-- A single row coalesces edits to the same cache tag. Only the production
-- database opts in by inserting that row. Local and preview DBs stay empty.
CREATE TABLE content.blog_cdn (
    id boolean PRIMARY KEY DEFAULT true CHECK (id),
    requested bigint NOT NULL DEFAULT 0,
    delivered bigint NOT NULL DEFAULT 0 CHECK (delivered <= requested),
    lease uuid,
    available_at timestamptz NOT NULL DEFAULT '-infinity'
);
REVOKE ALL ON content.blog_cdn FROM PUBLIC;

-- Also cover publication by older CLI checkouts. Changes to the draft pointer
-- never queue an eviction. The update rolls back with the content transaction.
CREATE FUNCTION content.queue_blog_refresh() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    UPDATE content.blog_cdn SET requested = requested + 1 WHERE id;
    RETURN NEW;
END;
$$;

CREATE TRIGGER blog_cdn_changed
AFTER UPDATE OF published_revision_id, archived_at ON content.entries
FOR EACH ROW WHEN (NEW.kind = 'blog_post' AND
    (NEW.published_revision_id IS NOT NULL OR OLD.published_revision_id IS NOT NULL))
EXECUTE FUNCTION content.queue_blog_refresh();
