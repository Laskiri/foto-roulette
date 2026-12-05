// CONTRACT-GAP: the shared contract does not name the WebSocket endpoint. `/ws` is assumed; set
// `VITE_WS_URL` to override it.
export const WS_PATH = '/ws';

export function webSocketUrl(
  location: Pick<Location, 'protocol' | 'host'>,
  override?: string,
): string {
  if (override) return override;
  return `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}${WS_PATH}`;
}
