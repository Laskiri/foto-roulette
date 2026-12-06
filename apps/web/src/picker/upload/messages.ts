import type { UploadErrorCode } from './transport';

/** Danish text for every way an upload or delete can fail. */
export const UPLOAD_ERROR_MESSAGES: Record<UploadErrorCode, string> = {
  invalid_request: 'Serveren kunne ikke forstå forespørgslen',
  invalid_token: 'Din adgang til spillet er udløbet – deltag i spillet igen',
  forbidden: 'Du har ikke adgang til at ændre dette billede',
  room_not_found: 'Spillet findes ikke længere',
  photo_not_found: 'Billedet findes ikke længere på serveren',
  wrong_phase: 'Spillet er allerede i gang, så billederne kan ikke ændres',
  photo_too_large: 'Billedet er for stort',
  unsupported_media_type: 'Billedformatet understøttes ikke',
  photo_limit_reached: 'Du har nået det højeste antal billeder',
  upload_aborted: 'Uploaden blev afbrudt eller tog for lang tid',
  internal_error: 'Der skete en fejl på serveren',
  network: 'Ingen forbindelse til serveren – tjek dit netværk',
  invalid_response: 'Serveren gav et uventet svar',
};

/** Danish UI text of the upload and ready states. */
export const uploadCopy = {
  ready: 'Jeg er klar! ✅',
  uploading: (completed: number, total: number) => `Uploader billeder… ${completed} / ${total}`,
  preparing: 'Opdaterer dine billeder…',
  failedTitle: (count: number) =>
    `${count} ${count === 1 ? 'billede' : 'billeder'} kunne ikke uploades`,
  failure: (position: number, message: string) => `Billede ${position}: ${message}`,
  failedThumbnail: (position: number) => `Billede ${position}, ikke uploadet`,
  tooFewUploaded: (uploaded: number, min: number) =>
    `Kun ${uploaded} ${uploaded === 1 ? 'billede er' : 'billeder er'} uploadet. Der skal mindst ${min} til – prøv igen.`,
  retry: '🔁 Prøv igen',
  continueWith: (count: number) => `Fortsæt med ${count} billeder`,
  deleteFailed: {
    dropped: (message: string) => `Et fravalgt billede kunne ikke slettes på serveren: ${message}`,
    stray: (message: string) =>
      `En overflødig kopi af et billede kunne ikke slettes på serveren: ${message}`,
    planted: (message: string) =>
      `Et billede, hvor planteringen blev ændret, kunne ikke erstattes på serveren: ${message}`,
  },
  doneTitle: 'Du er klar!',
  doneText: (count: number) => `${count} billeder er uploadet. Vent på, at værten starter spillet.`,
  edit: 'Rediger billeder',
} as const;
