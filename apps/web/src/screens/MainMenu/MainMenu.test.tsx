import { AVATAR_EMOJIS, RoomSnapshotSchema } from '@foto-roulette/shared';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SessionContext } from '../../app/session';
import { createCredentialStore, createRoomSession, type RoomSession } from '../../net';
import { mockSnapshot } from '../../mocks/fixtures';
import { createMockNetwork } from '../../mocks/mockSocket';
import type { RoomCode } from '@foto-roulette/shared';
import { MainMenu } from './MainMenu';

afterEach(() => window.localStorage.clear());

function offline(): { network: ReturnType<typeof createMockNetwork>; session: RoomSession } {
  const network = createMockNetwork();
  const session = createRoomSession({
    transport: network.transport,
    credentials: createCredentialStore(),
  });
  return { network, session };
}

function renderMenu(
  session: RoomSession,
  { path = '/', initialRoomCode }: { path?: string; initialRoomCode?: RoomCode } = {},
) {
  return render(
    <SessionContext value={session}>
      <MemoryRouter initialEntries={[path]}>
        <MainMenu initialRoomCode={initialRoomCode} />
      </MemoryRouter>
    </SessionContext>,
  );
}

const field = (label: string) => screen.getByRole<HTMLInputElement>('textbox', { name: label });

describe('MainMenu', () => {
  it('shows the logo, both actions and the trust pill', () => {
    renderMenu(offline().session);

    expect(screen.getByRole('heading', { level: 1, name: 'Foto Roulette' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Opret rum' })).toBeTruthy();
    expect(screen.getByRole('button', { name: /Deltag i rum/ })).toBeTruthy();
    expect(screen.getByText('🔒 Ingen login · Ingen reklamer · Slettes automatisk')).toBeTruthy();
  });

  it('offers every shared avatar emoji and starts with one selected', () => {
    renderMenu(offline().session);

    const buttons = AVATAR_EMOJIS.map((emoji) => screen.getByRole('button', { name: emoji }));
    expect(buttons).toHaveLength(AVATAR_EMOJIS.length);
    expect(buttons.filter((b) => b.getAttribute('aria-pressed') === 'true')).toHaveLength(1);
  });

  it('selects the tapped avatar', () => {
    renderMenu(offline().session);

    fireEvent.click(screen.getByRole('button', { name: '🐼' }));

    expect(screen.getByRole('button', { name: '🐼' }).getAttribute('aria-pressed')).toBe('true');
    expect(
      screen.getByRole('button', { name: AVATAR_EMOJIS[0] }).getAttribute('aria-pressed'),
    ).toBe('false');
  });

  it('creates a room with the trimmed name and chosen avatar', () => {
    const { session } = offline();
    const create = vi.spyOn(session, 'createRoom');
    renderMenu(session);

    fireEvent.change(field('Navn'), { target: { value: '  Sofie ' } });
    fireEvent.click(screen.getByRole('button', { name: '🦄' }));
    fireEvent.click(screen.getByRole('button', { name: 'Opret rum' }));

    expect(create).toHaveBeenCalledWith({ name: 'Sofie', emoji: '🦄' });
  });

  it('asks for a name before creating a room, in Danish', () => {
    const { session } = offline();
    const create = vi.spyOn(session, 'createRoom');
    renderMenu(session);

    fireEvent.click(screen.getByRole('button', { name: 'Opret rum' }));

    expect(screen.getByText('Skriv dit navn for at deltage.')).toBeTruthy();
    expect(create).not.toHaveBeenCalled();
  });

  it('rejects a name longer than the shared maximum', () => {
    const { session } = offline();
    const create = vi.spyOn(session, 'createRoom');
    renderMenu(session);

    fireEvent.change(field('Navn'), { target: { value: 'A'.repeat(21) } });
    fireEvent.click(screen.getByRole('button', { name: 'Opret rum' }));

    expect(screen.getByText('Navnet må højst være 20 tegn.')).toBeTruthy();
    expect(field('Navn').getAttribute('aria-invalid')).toBe('true');
    expect(create).not.toHaveBeenCalled();
  });

  it('upper-cases the room code as it is typed', () => {
    renderMenu(offline().session);

    fireEvent.change(field('Rumkode (4 tegn)'), { target: { value: 'k7p4' } });

    expect(field('Rumkode (4 tegn)').value).toBe('K7P4');
  });

  it('joins with the code, trimmed name and avatar', () => {
    const { session } = offline();
    const join = vi.spyOn(session, 'joinRoom');
    renderMenu(session);

    fireEvent.change(field('Rumkode (4 tegn)'), { target: { value: 'k7p4' } });
    fireEvent.change(field('Navn'), { target: { value: 'Mads' } });
    fireEvent.click(screen.getByRole('button', { name: AVATAR_EMOJIS[1] }));
    fireEvent.click(screen.getByRole('button', { name: /Deltag i rum/ }));

    expect(join).toHaveBeenCalledWith({ roomCode: 'K7P4', name: 'Mads', emoji: AVATAR_EMOJIS[1] });
  });

  it.each([
    ['', 'Skriv rumkoden for at deltage.'],
    ['K7P', 'Rumkoden skal have 4 tegn.'],
    ['K7P40', 'Rumkoden skal have 4 tegn.'],
    ['K7P0', 'Rumkoden må kun bestå af bogstaver og tal, uden I, L, O, 0 og 1.'],
    ['K7PI', 'Rumkoden må kun bestå af bogstaver og tal, uden I, L, O, 0 og 1.'],
  ])('rejects the code %j without joining', (code, message) => {
    const { session } = offline();
    const join = vi.spyOn(session, 'joinRoom');
    renderMenu(session);

    fireEvent.change(field('Navn'), { target: { value: 'Mads' } });
    fireEvent.change(field('Rumkode (4 tegn)'), { target: { value: code } });
    fireEvent.click(screen.getByRole('button', { name: /Deltag i rum/ }));

    expect(screen.getByText(message)).toBeTruthy();
    expect(join).not.toHaveBeenCalled();
  });

  it('prefills the code from the /r/:code link', () => {
    renderMenu(offline().session, { path: '/r/abcd', initialRoomCode: 'ABCD' });

    expect(field('Rumkode (4 tegn)').value).toBe('ABCD');
  });

  it('prefills the code from ?code= as on the QR code', () => {
    renderMenu(offline().session, { path: '/?code=k7p4' });

    expect(field('Rumkode (4 tegn)').value).toBe('K7P4');
  });

  it('follows a new room code from the route while mounted', () => {
    const { session } = offline();
    const view = renderMenu(session, { path: '/r/abcd', initialRoomCode: 'ABCD' });
    expect(field('Rumkode (4 tegn)').value).toBe('ABCD');

    view.rerender(
      <SessionContext value={session}>
        <MemoryRouter initialEntries={['/r/k7p4']}>
          <MainMenu initialRoomCode={'K7P4'} />
        </MemoryRouter>
      </SessionContext>,
    );

    expect(field('Rumkode (4 tegn)').value).toBe('K7P4');
  });

  it('clears a stale room-code error when creating a room', () => {
    const { session } = offline();
    renderMenu(session);
    fireEvent.change(field('Navn'), { target: { value: 'Sofie' } });
    fireEvent.click(screen.getByRole('button', { name: /Deltag i rum/ }));
    expect(screen.getByText('Skriv rumkoden for at deltage.')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Opret rum' }));

    expect(screen.queryByText('Skriv rumkoden for at deltage.')).toBeNull();
  });

  it('shows the joining state and blocks a second submit while the room is being joined', () => {
    const { session } = offline();
    const create = vi.spyOn(session, 'createRoom');
    renderMenu(session);
    fireEvent.change(field('Navn'), { target: { value: 'Sofie' } });

    fireEvent.click(screen.getByRole('button', { name: 'Opret rum' }));

    expect(screen.getByRole('status').textContent).toBe('Forbinder…');
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Opret rum' }).disabled).toBe(
      true,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Opret rum' }));
    expect(create).toHaveBeenCalledTimes(1);
  });

  it('shows a server rejection in Danish', () => {
    const { session } = offline();
    renderMenu(session);

    act(() => session.store.dispatch({ type: 'error', code: 'room_not_found' }));

    expect(screen.getByRole('alert').textContent).toBe('Rummet findes ikke.');
  });

  it('keeps what was typed when the server rejects the join', () => {
    const { network, session } = offline();
    renderMenu(session, { path: '/r/abcd', initialRoomCode: 'ABCD' });
    fireEvent.change(field('Navn'), { target: { value: 'Mads' } });
    fireEvent.click(screen.getByRole('button', { name: /Deltag i rum/ }));

    act(() => {
      network.latest().open();
      network.latest().receive({ type: 'error', code: 'name_taken', message: 'taken' });
    });

    expect(screen.getByRole('alert').textContent).toBe('Navnet er optaget. Vælg et andet.');
    expect(field('Navn').value).toBe('Mads');
    expect(field('Rumkode (4 tegn)').value).toBe('ABCD');
  });
});

// Keeps the snapshot fixtures honest against the shared schema.
describe('mock snapshots used by the menu', () => {
  it('are valid room snapshots', () => {
    expect(RoomSnapshotSchema.safeParse(mockSnapshot('LOBBY')).success).toBe(true);
  });
});
