P="psql -h /tmp -p 5499 -U postgres -v ON_ERROR_STOP=1 -q"
$P -c "drop schema if exists private cascade; drop schema public cascade; create schema public; grant usage on schema public to public; grant usage on schema auth to anon, authenticated" 2>/dev/null
cd "$(dirname "$0")/..";$P -f db/schema.sql && $P -f db/002-plakaty.sql && $P -f db/003-vice-hracu.sql && $P -c "insert into private.config values('admin@example.test')"
