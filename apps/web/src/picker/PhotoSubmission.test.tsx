import { HttpErrorCodeSchema } from '@foto-roulette/shared';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { StrictMode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PhotoSubmission, type PhotoSubmissionProps } from './PhotoSubmission';
import { sanitizeMany, type SanitizeResult } from './sanitize';
import { seededRng } from './testRng';
import { UPLOAD_ERROR_MESSAGES } from './upload/messages';
import { createMockTransport } from './upload/testTransport';
import { UploadError, type UploadErrorCode } from './upload/transport';

vi.mock('./sanitize', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./sanitize')>()),
  sanitizeMany: vi.fn(),
}));

let mock = createMockTransport();

beforeEach(() => {
  mock = createMockTransport();
  vi.mocked(sanitizeMany).mockImplementation((files) =>
    Promise.resolve(
      files.map((file): SanitizeResult => {
        const blob = new Blob([file.name]);
        mock.names.set(blob, file.name);
        return { ok: true, blob, width: 4, height: 3 };
      }),
    ),
  );
  Object.assign(URL, { createObjectURL: () => 'blob:test', revokeObjectURL: () => {} });
});

afterEach(() => {
  Reflect.deleteProperty(URL, 'createObjectURL');
  Reflect.deleteProperty(URL, 'revokeObjectURL');
});

const flush = () => act(() => new Promise<void>((resolve) => setTimeout(resolve)));

async function setup(count = 6, props: Partial<PhotoSubmissionProps> = {}) {
  const onReady = vi.fn<(ready: boolean) => void>();
  const rng = seededRng();
  const element = (extra: Partial<PhotoSubmissionProps> = {}) => (
    <PhotoSubmission
      transport={mock.transport}
      onReady={onReady}
      rng={rng}
      settings={{ playSetSize: 6, plantMode: true }}
      {...props}
      {...extra}
    />
  );
  const view = render(element(), { wrapper: StrictMode });
  const files = Array.from({ length: count }, (_, i) => new File(['x'], `photo-${i}.jpg`));
  fireEvent.change(screen.getByTestId('photo-input'), { target: { files } });
  await flush();
  const change = (extra: Partial<PhotoSubmissionProps>) => view.rerender(element(extra));
  return { onReady, change, unmount: view.unmount };
}

const button = (name: string) => screen.getByRole<HTMLButtonElement>('button', { name });
const queryButton = (name: string | RegExp) => screen.queryByRole('button', { name });
const click = async (name: string) => {
  fireEvent.click(button(name));
  await flush();
};
const ready = () => click('Jeg er klar! ✅');
const pressed = () => screen.queryAllByRole('button', { pressed: true });
const serverNames = () => [...mock.server.values()].map((entry) => entry.name).toSorted();

/** Makes the uploads of the named photos fail with `code`. */
function failUploads(names: string[], code: UploadErrorCode = 'internal_error') {
  mock.upload.mockImplementation((blob, { planted }) =>
    names.includes(mock.names.get(blob) ?? '')
      ? Promise.reject(new UploadError(code))
      : Promise.resolve(mock.store(blob, planted)),
  );
}
/** Name of the photo that is drawn at `position`, learned from the order of the uploads. */
const uploadedName = (index: number) => mock.names.get(mock.upload.mock.calls[index]![0])!;

describe('planting', () => {
  it('offers no planting outside plant mode', async () => {
    await setup(6, { settings: { playSetSize: 6 } });

    expect(queryButton(/Plant/)).toBeNull();
  });

  it('plants one photo at a time and shows the green pill', async () => {
    await setup();

    await click('Plant et foto: billede 1');
    expect(button('Plantet: billede 1').textContent).toBe('🌱 Plantet');
    await click('Plant et foto: billede 2');

    expect(pressed()).toEqual([button('Plantet: billede 2')]);
    expect(button('Plant et foto: billede 1').textContent).toBe('🌱 Plant et foto');
    await click('Plantet: billede 2');
    expect(pressed()).toEqual([]);
  });

  it('clears the plant when the planted photo is vetoed', async () => {
    await setup(12);
    await click('Plant et foto: billede 3');

    await click('Afvis billede 3');

    expect(pressed()).toEqual([]);
    await ready();
    expect(mock.upload.mock.calls.every(([, options]) => !options.planted)).toBe(true);
  });

  it('uploads exactly one photo as planted', async () => {
    await setup();
    await click('Plant et foto: billede 4');

    await ready();

    expect(mock.upload.mock.calls.filter(([, options]) => options.planted)).toHaveLength(1);
  });

  it('plants nothing once the host has turned plant mode off', async () => {
    const { change } = await setup();
    await click('Plant et foto: billede 1');

    change({ settings: { playSetSize: 6, plantMode: false } });
    await ready();

    expect(mock.upload.mock.calls.every(([, options]) => !options.planted)).toBe(true);
  });
});

describe('uploading', () => {
  it('needs the minimum number of photos', async () => {
    await setup(4);

    expect(button('Jeg er klar! ✅').disabled).toBe(true);
  });

  it('shows progress, freezes the picker and then reports ready', async () => {
    const finish: (() => void)[] = [];
    mock.upload.mockImplementation((blob, { planted }) => {
      return new Promise((resolve) => finish.push(() => resolve(mock.store(blob, planted))));
    });
    const { onReady } = await setup();

    await ready();
    expect(screen.getByText('Uploader billeder… 0 / 6')).toBeTruthy();
    expect(button('Afvis billede 1').disabled).toBe(true);
    expect(finish).toHaveLength(3);
    finish.shift()?.();
    await flush();
    expect(screen.getByText('Uploader billeder… 1 / 6')).toBeTruthy();
    expect(screen.getByRole<HTMLProgressElement>('progressbar').value).toBe(1);
    expect(onReady).not.toHaveBeenCalled();
    while (finish.length > 0) {
      finish.shift()?.();
      await flush();
    }

    expect(screen.getByText('Du er klar!')).toBeTruthy();
    expect(screen.getByText(/6 billeder er uploadet/)).toBeTruthy();
    expect(onReady.mock.calls).toEqual([[true]]);
  });

  it('stays silent when unmounted during the upload', async () => {
    const finish: (() => void)[] = [];
    mock.upload.mockImplementation((blob, { planted }) => {
      return new Promise((resolve) => finish.push(() => resolve(mock.store(blob, planted))));
    });
    const { onReady, unmount } = await setup();
    await ready();

    unmount();
    finish.forEach((done) => done());
    await flush();

    expect(mock.upload).toHaveBeenCalledTimes(3);
    expect(onReady).not.toHaveBeenCalled();
  });

  it('retries a failed photo once without bothering the player', async () => {
    mock.upload.mockRejectedValueOnce(new UploadError('network'));
    const { onReady } = await setup();

    await ready();

    expect(mock.upload).toHaveBeenCalledTimes(7);
    expect(screen.queryByRole('alert')).toBeNull();
    expect(onReady).toHaveBeenCalledWith(true);
  });

  /** Mimics the server of #69: every successful delete marks the player as not ready. */
  function trackServerReady(onReady: ReturnType<typeof vi.fn<(ready: boolean) => void>>) {
    const state = { ready: false, deletes: 0 };
    onReady.mockImplementation((value) => {
      state.ready = value;
    });
    const original = mock.remove.getMockImplementation()!;
    mock.remove.mockImplementation(async (photoId) => {
      const response = await original(photoId);
      state.ready = false;
      state.deletes += 1;
      return response;
    });
    return state;
  }
  const listed = () =>
    [...mock.server].map(([photoId, entry]) => ({ photoId, planted: entry.planted }));
  const loseFirstResponse = () =>
    mock.upload.mockImplementationOnce((blob, { planted }) => {
      mock.store(blob, planted);
      return Promise.reject(new UploadError('network'));
    });

  it('deletes the stray copy of a retried upload and stays ready on the server', async () => {
    loseFirstResponse();
    const onReady = vi.fn<(ready: boolean) => void>();
    const server = trackServerReady(onReady);
    const { change } = await setup(6, { onReady });
    await ready();
    expect(mock.server.size).toBe(7);

    change({ serverPhotos: listed() });
    await flush();

    expect(mock.server.size).toBe(6);
    expect(server.deletes).toBe(1);
    expect(server.ready).toBe(true);
    expect(screen.getByText('Du er klar!')).toBeTruthy();
  });

  it('sends ready again when a stray delete finishes after continuing anyway', async () => {
    const onReady = vi.fn<(ready: boolean) => void>();
    const server = trackServerReady(onReady);
    failUploads(['photo-2.jpg'], 'photo_too_large');
    const { change } = await setup(6, { onReady });
    await ready();
    expect(screen.getByRole('alert')).toBeTruthy();
    const stray = mock.store(new Blob(['stray']), false).photo;
    const original = mock.remove.getMockImplementation()!;
    let finish = () => {};
    mock.remove.mockImplementation(
      (photoId) =>
        new Promise((resolve) => {
          finish = () => void original(photoId).then(resolve);
        }),
    );

    change({ serverPhotos: [...listed(), stray] });
    await flush();
    await click('Fortsæt med 5 billeder');
    expect(server.ready).toBe(true);
    finish();
    await flush();

    expect(server.ready).toBe(true);
    expect(onReady.mock.calls.at(-1)).toEqual([true]);
    expect(server.deletes).toBe(1);
  });

  it('keeps a retry under the photo limit while a stray delete is in flight', async () => {
    failUploads(['photo-2.jpg']);
    const { change } = await setup(6);
    await ready();
    const stray = mock.store(new Blob(['stray']), false).photo;
    const original = mock.remove.getMockImplementation()!;
    let finish = () => {};
    mock.remove.mockImplementation(
      (photoId) =>
        new Promise((resolve) => {
          finish = () => void original(photoId).then(resolve);
        }),
    );
    mock.upload.mockImplementation((blob, { planted }) => {
      expect(mock.server.has(stray.photoId)).toBe(false);
      return Promise.resolve(mock.store(blob, planted));
    });
    change({ serverPhotos: [...listed(), stray] });
    await flush();

    const before = mock.upload.mock.calls.length;
    fireEvent.click(button('🔁 Prøv igen'));
    await flush();
    expect(mock.upload).toHaveBeenCalledTimes(before);
    finish();
    await flush();
    expect(mock.upload).toHaveBeenCalledTimes(before + 1);

    expect(screen.getByText('Du er klar!')).toBeTruthy();
    expect(mock.server.size).toBe(6);
  });

  it('never deletes the photos listed when it was mounted before uploading anything', async () => {
    const old = mock.store(new Blob(['old']), false).photo;

    const { change } = await setup(6, { serverPhotos: [old] });
    change({ serverPhotos: [old] });
    await flush();

    expect(mock.remove).not.toHaveBeenCalled();
    expect(mock.server.size).toBe(1);
  });

  it.each([...HttpErrorCodeSchema.options, 'network', 'invalid_response'] as const)(
    'explains %s in Danish for each failed photo',
    async (code) => {
      mock.upload.mockRejectedValue(new UploadError(code, 'developer text'));
      await setup();

      await ready();

      const alert = screen.getByRole('alert');
      expect(alert.textContent).toContain('6 billeder kunne ikke uploades');
      expect(alert.textContent).toContain(`Billede 1: ${UPLOAD_ERROR_MESSAGES[code]}`);
      expect(alert.textContent).not.toContain('developer text');
    },
  );

  it('lets the player continue when enough photos succeeded', async () => {
    failUploads(['photo-2.jpg'], 'photo_too_large');
    const { onReady } = await setup();

    await ready();
    expect(screen.getByRole('alert').textContent).toContain('1 billede kunne ikke uploades');
    expect(onReady).not.toHaveBeenCalled();
    await click('Fortsæt med 5 billeder');

    expect(screen.getByText('Du er klar!')).toBeTruthy();
    expect(onReady.mock.calls).toEqual([[true]]);
  });

  it('says "billede" when exactly one photo was uploaded', async () => {
    failUploads(['photo-1.jpg', 'photo-2.jpg', 'photo-3.jpg', 'photo-4.jpg', 'photo-5.jpg']);
    await setup();

    await ready();

    expect(screen.getByText(/Kun 1 billede er uploadet\./)).toBeTruthy();
  });

  it('does not let the player continue below the minimum, only retry what failed', async () => {
    failUploads(['photo-1.jpg', 'photo-2.jpg']);
    const { onReady } = await setup();

    await ready();
    expect(queryButton(/Fortsæt/)).toBeNull();
    expect(screen.getByText(/Kun 4 billeder er uploadet. Der skal mindst 5 til/)).toBeTruthy();
    failUploads([]);
    mock.upload.mockClear();
    await click('🔁 Prøv igen');

    expect(mock.upload).toHaveBeenCalledTimes(2);
    expect(serverNames()).toHaveLength(6);
    expect(onReady.mock.calls).toEqual([[true]]);
  });

  it('drops the failure report once the selection changes', async () => {
    failUploads(['photo-1.jpg']);
    await setup(12);
    await ready();

    await click('Afvis billede 1');

    expect(queryButton(/Fortsæt/)).toBeNull();
    expect(button('Jeg er klar! ✅').disabled).toBe(false);
  });
});

describe('editing after ready', () => {
  it('deletes the removed photo and uploads its replacement', async () => {
    const { onReady } = await setup(12);
    await ready();
    const before = serverNames();
    const removed = uploadedName(0);
    mock.upload.mockClear();

    await click('Rediger billeder');
    expect(onReady).toHaveBeenLastCalledWith(false);
    await click('Afvis billede 1');

    // Deleted at once, before the player is ready again.
    expect(mock.remove).toHaveBeenCalledOnce();
    expect(serverNames()).toEqual(before.filter((name) => name !== removed));
    expect(mock.upload).not.toHaveBeenCalled();

    await ready();

    expect(mock.upload).toHaveBeenCalledOnce();
    expect(before).not.toContain(uploadedName(0));
    expect(serverNames()).toEqual(
      [...before.filter((name) => name !== removed), uploadedName(0)].toSorted(),
    );
    expect(onReady.mock.calls).toEqual([[true], [false], [true]]);
  });

  it('sends nothing when nothing was changed', async () => {
    await setup();
    await ready();
    mock.upload.mockClear();

    await click('Rediger billeder');
    await ready();

    expect(mock.upload).not.toHaveBeenCalled();
    expect(mock.remove).not.toHaveBeenCalled();
    expect(screen.getByText('Du er klar!')).toBeTruthy();
  });

  it('uploads again when the plant moves', async () => {
    await setup();
    await click('Plant et foto: billede 1');
    await ready();
    mock.upload.mockClear();

    await click('Rediger billeder');
    await click('Plant et foto: billede 2');
    await ready();

    expect(mock.remove).toHaveBeenCalledTimes(2);
    expect(mock.upload).toHaveBeenCalledTimes(2);
    expect([...mock.server.values()].filter((entry) => entry.planted)).toHaveLength(1);
    expect(serverNames()).toHaveLength(6);
  });

  it('does not report ready while a vetoed photo is still on the server', async () => {
    const { onReady } = await setup(12);
    await ready();
    await click('Rediger billeder');
    mock.remove.mockRejectedValue(new UploadError('network'));

    await click('Afvis billede 1');
    expect(screen.getByRole('alert').textContent).toContain(
      `Et fravalgt billede kunne ikke slettes på serveren: ${UPLOAD_ERROR_MESSAGES.network}`,
    );
    await ready();

    expect(screen.queryByText('Du er klar!')).toBeNull();
    expect(onReady).toHaveBeenLastCalledWith(false);

    mock.remove.mockImplementation((photoId) => {
      mock.server.delete(photoId);
      return Promise.resolve({ deletedPhotoId: photoId, photoCount: mock.server.size });
    });
    await ready();

    expect(screen.getByText('Du er klar!')).toBeTruthy();
    expect(serverNames()).toHaveLength(6);
  });
});
