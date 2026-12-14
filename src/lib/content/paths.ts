import type { EntryKind } from "./validation.js";

export const contentPaths: Record<EntryKind, string> = {
    garden_note: "/garden/",
    blog_post: "/post/",
    music_review: "/reviews/music/",
};

export function entryPath(kind: EntryKind, slug: string): string {
    return contentPaths[kind] + slug + "/";
}
