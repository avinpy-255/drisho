# Security Policy

## Reporting a Vulnerability

If you discover a security vulnerability in DRISHO (for example: authentication/RLS issues, XSS in editor/export rendering, or accidental secret exposure):

- **Do not** open a public GitHub issue with exploit details or credentials.
- Report it privately to the repository maintainer (e.g., via GitHub Private Vulnerability Reporting on the repository's **Security** tab).

## Deployment Security Notes

- Only `NEXT_PUBLIC_SUPABASE_URL` and the public anon/publishable key (`NEXT_PUBLIC_SUPABASE_ANON_KEY`) should ever reach the browser.
- Never place a Supabase `service_role` or `sb_secret_*` key in `.env.example` or any `NEXT_PUBLIC_*` variable.
- Keep Row Level Security (RLS) enabled on all tables defined in `supabase/migrations/`.

