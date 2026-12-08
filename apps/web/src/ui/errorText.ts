import type { RoomErrorCode } from '../store';

const ERROR_TEXT: Record<RoomErrorCode, string> = {
  invalid_message: 'Noget gik galt. Prøv igen.',
  room_not_found: 'Rummet findes ikke.',
  room_full: 'Rummet er fyldt.',
  name_taken: 'Navnet er optaget. Vælg et andet.',
  invalid_token: 'Din plads i rummet er udløbet. Deltag igen.',
  not_host: 'Kun værten kan gøre det.',
  wrong_phase: 'Det kan ikke lade sig gøre lige nu.',
  player_not_found: 'Spilleren findes ikke.',
  player_still_connected: 'Spilleren er stadig forbundet og kan ikke fjernes.',
  not_enough_players: 'Der er ikke spillere nok endnu.',
  not_enough_photos: 'Der er ikke billeder nok endnu.',
  kicked: 'Du er blevet fjernet fra rummet.',
  not_joined: 'Du er ikke med i rummet endnu.',
  already_joined: 'Du er allerede med i rummet.',
  internal_error: 'Serverfejl. Prøv igen om lidt.',
  rate_limited: 'For mange forsøg. Vent lidt og prøv igen.',
  connection_lost: 'Forbindelsen blev afbrudt. Prøv igen.',
};

export function errorText(code: RoomErrorCode): string {
  return ERROR_TEXT[code];
}
