import { APP_NAME, type RoomCode } from '@foto-roulette/shared';

/** The address that the QR code and *Del link* point to. */
export function joinUrl(roomCode: RoomCode, origin: string = window.location.origin): string {
  return `${origin}/r/${roomCode}`;
}

export type ShareOutcome = 'shared' | 'cancelled' | 'copied' | 'failed';

/** Opens the share sheet, or copies the link where there is none or it fails. */
export async function shareJoinLink(roomCode: RoomCode): Promise<ShareOutcome> {
  const url = joinUrl(roomCode);
  if (typeof navigator.share === 'function') {
    try {
      await navigator.share({ title: APP_NAME, text: `Spil med! Rumkode: ${roomCode}`, url });
      return 'shared';
    } catch (error) {
      // The player closed the share sheet.
      if ((error as Partial<Error> | null)?.name === 'AbortError') return 'cancelled';
    }
  }
  try {
    // Missing outside secure contexts, such as plain HTTP on a local network.
    await navigator.clipboard.writeText(url);
    return 'copied';
  } catch {
    return 'failed';
  }
}
