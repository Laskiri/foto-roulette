# Foto Roulette

## Workspace layout

| Path              | Package                 | Contents                                                        |
| ----------------- | ----------------------- | --------------------------------------------------------------- |
| `packages/shared` | `@foto-roulette/shared` | Game contracts and logic. Pure TypeScript: no Node or DOM APIs. |
| `apps/server`     | `@foto-roulette/server` | Fastify server with WebSocket support.                          |
| `apps/web`        | `@foto-roulette/web`    | Vite + React client.                                            |

Developer docs and code are in English. All user-facing UI text is Danish.

Colours in the web app come from the theme object in `apps/web/src/theme/`, exposed as CSS custom
properties. Never hard-code them.

## Getting started

Requires Node 22 (see `.nvmrc`).

```sh
npm ci
npm test
```

## Scripts

Run from the repository root.

| Script                 | What it does                                   |
| ---------------------- | ---------------------------------------------- |
| `npm test`             | Vitest for all workspaces, with v8 coverage.   |
| `npm run test:watch`   | Vitest in watch mode.                          |
| `npm run typecheck`    | `tsc -b` across all project references.        |
| `npm run lint`         | ESLint.                                        |
| `npm run format`       | Format with Prettier.                          |
| `npm run format:check` | Check formatting.                              |
| `npm run build`        | Build `shared` and `server`, and bundle `web`. |

After a build, `npm start -w @foto-roulette/server` runs the server (port `PORT`, default 3000), and
`npm run dev -w @foto-roulette/web` starts the web dev server (no build needed).

## Conventions

- Each workspace has `tsconfig.src.json` (shipped code) and `tsconfig.test.json` (tests and config).
  A new project also needs an entry in the root `tsconfig.json`.
- `@foto-roulette/shared` resolves to its sources in Vite and Vitest through the
  `@foto-roulette/source` export condition, and to `dist/` when run by Node.
- Relative imports in `shared` and `server` use the `.js` extension (`NodeNext` resolution).
