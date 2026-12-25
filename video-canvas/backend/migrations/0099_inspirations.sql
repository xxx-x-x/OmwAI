CREATE TABLE inspirations (
    key text PRIMARY KEY, name text, category text, tags text, prompt text, subject text,
    author text, source text, cover text, status text, slot bigint, sort bigint,
    reviewed_by bigint, views bigint, remixes bigint
);
CREATE TABLE inspiration_favorites (
    user_id bigint, key text, PRIMARY KEY (user_id, key)
);