# Contributing

Thanks for contributing to Slopcode.

## Local setup

1. Use Node.js 20 (`.nvmrc`).
2. Install dependencies:

```bash
npm install
```

## Quality checks

Before opening a PR, run:

```bash
npm run check
```

This runs linting, format checks, manifest validation, type checks, and tests.

## Packaging

```bash
npm run build
```

Artifacts are generated in `dist/`.

## Pull request guidance

- Keep changes focused and small.
- Add or update tests for logic changes.
- Update `README.md` when behavior or developer workflow changes.
