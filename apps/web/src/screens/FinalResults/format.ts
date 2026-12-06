import type { SuperlativeId } from '@foto-roulette/shared';

/** "1,3 s" from milliseconds, Danish decimal comma. */
export function formatSeconds(ms: number): string {
  return `${(ms / 1000).toFixed(1).replace('.', ',')} s`;
}

/** The value line of a superlative card. */
export function formatSuperlativeValue(id: SuperlativeId, value: number): string {
  switch (id) {
    case 'lightning':
      return `${formatSeconds(value)} i snit`;
    case 'unstoppable':
      return `${Math.round(value)} rigtige i træk`;
    case 'master_detective':
    case 'most_mysterious':
      return `${Math.round(value)} %`;
  }
}

/** The URL of a round's photo. Plain GET: the unguessable round token is the credential. */
export function photoUrl(roomCode: string, roundToken: string): string {
  return `/api/rooms/${encodeURIComponent(roomCode)}/photo/${encodeURIComponent(roundToken)}`;
}
