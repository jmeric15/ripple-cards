# Ripple

A personal flashcard app for iPhone: an installable, offline web app with spaced repetition and
short daily games. Card files are imported on the phone and stored only there, never in this repo.

Live: https://jmeric15.github.io/ripple-cards/

## Card data stays out of git

`.gitignore` blocks `*.csv`, `*.tsv`, `*.txt` and `*.ripple.json` backups. Don't force-add them:
the repo is public.

## Development

Needs Node 24 (`nvm use` reads `.nvmrc`).

```sh
npm ci            # install
npm run dev       # local server at http://localhost:5173/ripple-cards/
npm test          # unit tests (Vitest)
npm run lint      # ESLint + Prettier check
npm run format    # apply Prettier
npm run build     # type-check and build to dist/
npm run preview   # serve dist/ at http://localhost:4173/ripple-cards/
```

TypeScript is pinned to 6.0 because typescript-eslint 8 doesn't support TypeScript 7 yet.

## Deployment

Every push to `main` runs `.github/workflows/deploy.yml`: lint, test, build, then publish `dist/`
to GitHub Pages. Pull requests run the same checks in `ci.yml` without deploying.
