# Web client

## Layout of `src/`

| Path                    | Contents                                                                      |
| ----------------------- | ----------------------------------------------------------------------------- |
| `main.tsx`, `App.tsx`   | Bootstrap: session, router and theme.                                         |
| `app/`                  | Routes and the room-phase → screen mapping (`PhaseScreen.tsx`).               |
| `screens/<ScreenName>/` | One folder per screen. Replace the placeholder; routing stays as it is.       |
| `ui/`                   | Layout primitives and shared components. Their styles are in `index.css`.     |
| `theme/`                | The `Theme` object, Neon, and the code that turns tokens into CSS properties. |
| `net/`                  | Transport, socket client (backoff), room session (rejoin), stored token.      |
| `store/`                | The room state reducer and its store.                                         |
| `mocks/`                | Fixtures per phase, a mock socket and the `?mock=` harness.                   |

Routes: `/` main menu, `/r/:code` player app (renders by `RoomPhase`), `/tv/:code` big screen.

## Writing a screen

- In-room screens receive `{ snapshot }` (`screens/types.ts`). `useRoomState()` gives the rest:
  connection status, identity, last error, deletion reason and `serverOffsetMs` for countdowns.
- Send commands with `useSession().send(…)`. It returns `false`, and drops the command, while
  offline. Create and join with `createRoom`, `joinRoom` or `joinTv`.
- The player token (photo upload and delete, host TV) comes from `useSession().getPlayerToken()`,
  never from `localStorage`. A TV tab asks with the room code: `getPlayerToken(code)`.
- Photo picking is not a room phase: `PhotoSelect` is opened from the lobby while the room stays in
  `LOBBY`.
- Style with `var(--color-…)`, `--gradient-…`, `--radius-…`, `--font-…`, `--space-…` and
  `--shadow-…`. A test rejects hard-coded colours. Player colours come from
  `usePlayerColorStyle(colorIndex)`, which sets `--player-fill` and `--player-text`.
- Wrap screens in `<Screen>` (safe areas, `100dvh`). Controls are at least `--tap-target` (44 px).

## Room state

`store/reducer.ts` is a plain reducer holding one `RoomSnapshot`, in a ~20-line external store read
with `useSyncExternalStore`; no state library. `room_joined` and `room_snapshot` replace the
snapshot, other server events patch it.

## Working without a server

`npm run dev -w @foto-roulette/web`, then open `/?mock=<RoomPhase>`, for example
`/?mock=ROUND_ACTIVE`. Add `&as=guest`, `&as=tv` or `&as=host-tv` to change who is looking (default:
the host). Dev builds only.

With a server, the dev server proxies `/api` and `/ws` to `localhost:3000`. Set `VITE_WS_URL` to
connect elsewhere.

## Adding a theme (#62)

Add the id and player palette in `packages/shared`, then a theme object in `theme/` and its entry in
`theme/themes.ts`. Components do not change.
