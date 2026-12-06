import { WS_PATH } from '@foto-roulette/shared';

export { WS_PATH };

export function webSocketUrl(
  location: Pick<Location, 'protocol' | 'host'>,
  override?: string,
): string {
  if (override) return override;
  return `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}${WS_PATH}`;
}
