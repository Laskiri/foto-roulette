import { APP_NAME, AVATAR_EMOJIS, type AvatarEmoji, type RoomCode } from '@foto-roulette/shared';
import { useState, type FormEvent } from 'react';
import { useSearchParams } from 'react-router';
import { useRoomState, useSession } from '../../app/session';
import { Button, errorText } from '../../ui';
import { normalizeRoomCode, validateName, validateRoomCode } from './validation';
import './MainMenu.css';

interface FieldErrors {
  name?: string | undefined;
  code?: string | undefined;
}

/**
 * Hovedmenu: create a room, or join one with its code. `initialRoomCode` comes from `/r/:code`;
 * otherwise `?code=` prefills the code, as the QR code does.
 */
export function MainMenu({ initialRoomCode }: { initialRoomCode?: RoomCode | undefined }) {
  const session = useSession();
  const { lastError, connection } = useRoomState();
  const [searchParams] = useSearchParams();
  const [name, setName] = useState('');
  const [emoji, setEmoji] = useState<AvatarEmoji>(AVATAR_EMOJIS[0]);
  const prefill = normalizeRoomCode(initialRoomCode ?? searchParams.get('code')?.trim() ?? '');
  const [code, setCode] = useState(prefill);
  // The menu can stay mounted while the route's room code changes (e.g. from one link to another):
  // the input follows the new prefill, but typing in between is kept.
  const [seenPrefill, setSeenPrefill] = useState(prefill);
  if (prefill !== seenPrefill) {
    setSeenPrefill(prefill);
    setCode(prefill);
  }
  const [errors, setErrors] = useState<FieldErrors>({});

  const busy = connection === 'connecting';

  function create() {
    const nameResult = validateName(name);
    // The code is not part of creating a room, so a stale code error is dropped here.
    setErrors({ name: nameResult.ok ? undefined : nameResult.error, code: undefined });
    if (!nameResult.ok || busy) return;
    session.createRoom({ name: nameResult.value, emoji });
  }

  function join(event: FormEvent) {
    event.preventDefault();
    const nameResult = validateName(name);
    const codeResult = validateRoomCode(code);
    setErrors({
      name: nameResult.ok ? undefined : nameResult.error,
      code: codeResult.ok ? undefined : codeResult.error,
    });
    if (!nameResult.ok || !codeResult.ok || busy) return;
    session.joinRoom({ roomCode: codeResult.value, name: nameResult.value, emoji });
  }

  return (
    <main className="screen menu">
      <header className="menu-hero">
        <h1 className="menu-logo">{APP_NAME}</h1>
        <p className="menu-tagline">Hvem gemmer på det billede?</p>
      </header>

      <form className="menu-form" onSubmit={join} noValidate>
        <section className="card menu-identity" aria-labelledby="menu-identity-heading">
          <h2 id="menu-identity-heading" className="menu-section-title">
            Dit navn og avatar
          </h2>
          <label className="menu-field">
            <span>Navn</span>
            <input
              type="text"
              name="name"
              autoComplete="nickname"
              maxLength={40}
              value={name}
              aria-invalid={errors.name ? true : undefined}
              aria-describedby={errors.name ? 'menu-name-error' : undefined}
              onChange={(event) => {
                setName(event.target.value);
                if (errors.name) setErrors((previous) => ({ ...previous, name: undefined }));
              }}
            />
          </label>
          {errors.name && (
            <p id="menu-name-error" className="menu-error" role="alert">
              {errors.name}
            </p>
          )}
          <fieldset className="menu-emojis">
            <legend>Vælg avatar</legend>
            <div className="menu-emoji-grid">
              {AVATAR_EMOJIS.map((option) => (
                <button
                  key={option}
                  type="button"
                  className="menu-emoji"
                  aria-pressed={option === emoji}
                  aria-label={option}
                  onClick={() => setEmoji(option)}
                >
                  {option}
                </button>
              ))}
            </div>
          </fieldset>
        </section>

        <section className="card menu-create" aria-labelledby="menu-create-heading">
          <h2 id="menu-create-heading" className="menu-section-title">
            Opret nyt rum
          </h2>
          <p className="menu-hint">Du bliver vært og får en 4-tegns kode + QR til vennerne</p>
          <Button variant="primary" onClick={create} disabled={busy}>
            Opret rum
          </Button>
        </section>

        <p className="menu-divider" aria-hidden="true">
          ELLER DELTAG
        </p>

        <section className="card menu-join" aria-labelledby="menu-join-heading">
          <h2 id="menu-join-heading" className="menu-section-title">
            Deltag i rum
          </h2>
          <label className="menu-field">
            <span>Rumkode (4 tegn)</span>
            <input
              type="text"
              name="code"
              className="menu-code-input"
              inputMode="text"
              autoCapitalize="characters"
              autoComplete="off"
              spellCheck={false}
              maxLength={12}
              value={code}
              aria-invalid={errors.code ? true : undefined}
              aria-describedby={errors.code ? 'menu-code-error' : undefined}
              onChange={(event) => {
                setCode(normalizeRoomCode(event.target.value));
                if (errors.code) setErrors((previous) => ({ ...previous, code: undefined }));
              }}
            />
          </label>
          {errors.code && (
            <p id="menu-code-error" className="menu-error" role="alert">
              {errors.code}
            </p>
          )}
          <Button type="submit" variant="highlight" disabled={busy}>
            Deltag i rum{code ? ` ${code}` : ''} →
          </Button>
        </section>
      </form>

      <p className="menu-status" role="status">
        {busy ? 'Forbinder…' : ''}
      </p>
      {lastError && (
        <p className="menu-error" role="alert">
          {errorText(lastError.code)}
        </p>
      )}

      <p className="menu-trust">🔒 Ingen login · Ingen reklamer · Slettes automatisk</p>
    </main>
  );
}
