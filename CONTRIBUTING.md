# Contributing to DRISHO

Thank you for helping improve DRISHO (`দৃশ্য`)!

## Development Setup

```bash
npm install
npm run dev
```

No Supabase credentials are required for local development—the app automatically runs in local-first IndexedDB mode.

## Before Opening a Pull Request

Run the verification suite and make sure all checks pass:

```bash
npm run lint
npm run typecheck
npm test
npm run build
```

If you changed editor behavior, Banglish transliteration, routing, themes, or exports, also run the Playwright suite:

```bash
npm run test:e2e
```

## Guidelines

- **Transliteration**: Keep `lib/translit/` as pure TypeScript functions with zero GPL/MPL dependencies, normalize output to Unicode NFC, and add regression cases in `tests/translit.test.ts`.
- **Themes & Tokens**: Keep all UI colors in CSS variables inside `app/themes.css` (don't hardcode light-mode surfaces or raw hex colors in components).
- **Secrets**: Never commit `.env*` files or real API keys (even in `.env.example` or tests).

## Reporting Issues

- For Banglish conversion bugs, please include: the exact Roman input, current Bengali output, and expected Bengali output.
- For editor or mobile keyboard bugs, include your browser/OS and input method (IME).

