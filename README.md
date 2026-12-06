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

## Run it for a party

The server runs as one process. It serves the built web app, the API and `/ws` on the same port
(`PORT`, default 3000). `GET /healthz` reports that the process is up.

### Local

```sh
npm ci
npm run build
npm start -w @foto-roulette/server
```

Open `http://localhost:3000`. Players on the same Wi-Fi can use `http://<your-computer-ip>:3000`.

### Docker

Requires Docker. The image runs as a non-root user with production dependencies only.

```sh
docker build -t foto-roulette .
docker run --rm -p 3000:3000 foto-roulette
curl http://localhost:3000/healthz
```

To use another port, set `PORT` and publish it, for example `-e PORT=8080 -p 8080:8080`. The image
has no volumes: photos and rooms live in RAM only, so stopping the container ends the party.

### Public URL over mobile data

Players on mobile data need a public HTTPS URL. `scripts/tunnel.sh` gives you one with a
[Cloudflare quick tunnel](https://developers.cloudflare.com/cloudflare-one/networks/connectors/cloudflare-tunnel/do-more-with-tunnels/trycloudflare/),
which needs no account:

1. Install [`cloudflared`](https://github.com/cloudflare/cloudflared/releases)
   (macOS: `brew install cloudflared`).
2. Build the app once with `npm ci` and `npm run build`.
3. Run `scripts/tunnel.sh` (or `PORT=8080 scripts/tunnel.sh`).

The script reuses a server that already answers on `PORT`. Otherwise it starts the built server and
stops it again when the tunnel closes. It prints the `https://*.trycloudflare.com` address for
players to open. The address changes on every run, and quick tunnels are for parties, not for
production. Keep the terminal open while people play.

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
