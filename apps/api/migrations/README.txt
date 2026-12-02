Migrations are intentionally empty.

The brief asks for a reviewed, normalised schema before any migration is created.
The proposal lives in docs/DATABASE.md. Once it is approved, numbered SQL files
(0001_init.sql, ...) go in this folder and are applied with `wrangler d1 migrations apply`.
