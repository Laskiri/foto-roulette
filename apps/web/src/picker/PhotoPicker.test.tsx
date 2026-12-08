import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { StrictMode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PhotoPicker, type PhotoPickerProps } from './PhotoPicker';
import { sanitizeMany, type SanitizeManyOptions, type SanitizeResult } from './sanitize';
import { seededRng } from './testRng';
import type { PickerSelection } from './usePhotoPicker';

vi.mock('./sanitize', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./sanitize')>()),
  sanitizeMany: vi.fn(),
}));

const sanitize = vi.mocked(sanitizeMany);
const sanitizedBlobs = new Map<Blob, string>();

/** Succeeds for every file, except those whose name starts with `bad`. */
function fakeSanitize(files: readonly File[]): Promise<SanitizeResult[]> {
  return Promise.resolve(
    files.map((file): SanitizeResult => {
      if (file.name.startsWith('bad')) return { ok: false, reason: 'decode_failed' };
      const blob = new Blob([file.name]);
      sanitizedBlobs.set(blob, file.name);
      return { ok: true, blob, width: 4, height: 3 };
    }),
  );
}

const liveUrls = new Map<string, Blob | MediaSource>();
const createObjectURL = vi.fn((blob: Blob | MediaSource) => {
  const url = `blob:${createObjectURL.mock.calls.length}`;
  liveUrls.set(url, blob);
  return url;
});
const revokeObjectURL = vi.fn((url: string) => {
  liveUrls.delete(url);
});

beforeEach(() => {
  sanitize.mockReset().mockImplementation(fakeSanitize);
  sanitizedBlobs.clear();
  liveUrls.clear();
  createObjectURL.mockClear();
  revokeObjectURL.mockClear();
  Object.assign(URL, { createObjectURL, revokeObjectURL });
});

afterEach(() => {
  Reflect.deleteProperty(URL, 'createObjectURL');
  Reflect.deleteProperty(URL, 'revokeObjectURL');
});

const files = (count: number, prefix = 'photo') =>
  Array.from(
    { length: count },
    (_, i) => new File(['x'], `${prefix}-${i}.jpg`, { lastModified: 1 }),
  );

function setup(props: Partial<PhotoPickerProps> = {}) {
  const onChange = vi.fn<(selection: PickerSelection) => void>();
  const view = render(<PhotoPicker rng={seededRng()} onChange={onChange} {...props} />, {
    wrapper: StrictMode,
  });
  return { ...view, onChange };
}

async function pick(selection: File[]) {
  await act(async () => {
    fireEvent.change(screen.getByTestId('photo-input'), { target: { files: selection } });
    await Promise.resolve();
  });
}

const click = async (name: string) => {
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name }));
    await Promise.resolve();
  });
};

const sanitizedNames = () => sanitize.mock.calls.flatMap(([batch]) => batch.map((f) => f.name));
const shownNames = () => [...liveUrls.values()].map((blob) => sanitizedBlobs.get(blob as Blob));
const thumbnails = () => screen.queryAllByRole('img', { name: /^Billede \d+$/ });

describe('PhotoPicker', () => {
  it('shows the Danish instructions, privacy callout and camera roll button', () => {
    setup();

    expect(screen.getByText(/renses for GPS\/EXIF på din telefon før upload/)).toBeTruthy();
    expect(screen.getByRole('button', { name: '📸 Vælg billeder fra kamerarulle' })).toBeTruthy();
    const input = screen.getByTestId<HTMLInputElement>('photo-input');
    expect(input.type).toBe('file');
    expect(input.multiple).toBe(true);
    expect(input.accept).toBe('image/*');
    expect(screen.getByText('Mindst 5 · anbefalet 16 · højst 30')).toBeTruthy();
  });

  it('opens the file dialog from the button', () => {
    setup();
    const open = vi.spyOn(screen.getByTestId<HTMLInputElement>('photo-input'), 'click');

    fireEvent.click(screen.getByRole('button', { name: '📸 Vælg billeder fra kamerarulle' }));

    expect(open).toHaveBeenCalledOnce();
  });

  it('sanitizes only the drawn files and shows only sanitized output', async () => {
    const { onChange } = setup();

    await pick(files(100));

    expect(sanitize).toHaveBeenCalledOnce();
    expect(sanitize.mock.calls[0]?.[1]?.concurrency).toBe(3);
    expect(thumbnails()).toHaveLength(16);
    expect(shownNames().toSorted()).toEqual(sanitizedNames().toSorted());
    expect([...liveUrls.values()].every((blob) => !(blob instanceof File))).toBe(true);
    const selection = onChange.mock.lastCall?.[0];
    expect(selection?.processing).toBe(false);
    expect(selection?.photos.map((photo) => sanitizedBlobs.has(photo.blob))).toEqual(
      Array(16).fill(true),
    );
    expect(screen.getByText('16 billeder valgt')).toBeTruthy();
  });

  it('performance guard: 100 selected files cost at most one play set of sanitizing', async () => {
    setup({ settings: { playSetSize: 12 } });

    await pick(files(100));

    expect(sanitizedNames().length).toBeLessThanOrEqual(12);
  });

  it('ignores files beyond 100 with a notice', async () => {
    setup();

    await pick(files(103));

    expect(
      screen.getByText('3 filer blev ignoreret – du kan højst vælge 100 billeder'),
    ).toBeTruthy();
  });

  it('shows progress while sanitizing and locks adding and redrawing', async () => {
    let options: SanitizeManyOptions | undefined;
    let finish = () => {};
    sanitize.mockImplementation((batch, given) => {
      options = given;
      return new Promise((resolve) => {
        finish = () => void fakeSanitize(batch).then(resolve);
      });
    });
    const { onChange } = setup();

    await pick(files(20));
    act(() => options?.onProgress?.({ completed: 9, failed: 0, total: 16 }));

    expect(screen.getByText('Renser metadata og klargør 9 / 16 billeder…')).toBeTruthy();
    expect(onChange.mock.lastCall?.[0]).toEqual({ photos: [], processing: true });
    for (const name of ['+ Tilføj flere', '🎲 Bland udvalg (16)']) {
      expect(screen.getByRole<HTMLButtonElement>('button', { name }).disabled).toBe(true);
    }

    await act(async () => {
      finish();
      await Promise.resolve();
    });
    await waitFor(() => expect(thumbnails()).toHaveLength(16));
    expect(screen.queryByText(/Renser metadata og klargør/)).toBeNull();
  });

  it('replaces a vetoed photo, revokes its URL and drops its blob', async () => {
    const { onChange } = setup();
    await pick(files(30));
    const before = onChange.mock.lastCall![0].photos;
    const vetoedName = sanitizedBlobs.get(before[0]!.blob);

    await click('Afvis billede 1');

    const after = onChange.mock.lastCall![0].photos;
    expect(after).toHaveLength(16);
    expect(after.map((photo) => photo.blob)).not.toContain(before[0]!.blob);
    expect(shownNames()).toHaveLength(16);
    expect(shownNames()).not.toContain(vetoedName);
    expect(sanitizedNames()).toHaveLength(17);
    expect(new Set(sanitizedNames()).size).toBe(17);
  });

  it('redraws without repeats and reports an exhausted batch', async () => {
    setup();
    await pick(files(32));
    expect(screen.queryByText(/ikke flere nye billeder/)).toBeNull();

    await click('🎲 Bland udvalg (16)');

    expect(new Set(sanitizedNames()).size).toBe(32);
    expect(shownNames()).toHaveLength(16);
    expect(screen.getByText(/ikke flere nye billeder.*Tilføj flere/)).toBeTruthy();
    const redraw = screen.getByRole<HTMLButtonElement>('button', { name: '🎲 Bland udvalg (16)' });
    expect(redraw.disabled).toBe(true);
  });

  it('removes a vetoed photo without replacement when the batch is exhausted', async () => {
    setup();
    await pick(files(5));

    await click('Afvis billede 1');

    expect(thumbnails()).toHaveLength(4);
    expect(screen.getByText('Der mangler 1 for at nå minimum')).toBeTruthy();
    expect(screen.getByText(/ikke flere nye billeder/)).toBeTruthy();
  });

  it('does not suggest adding more once the batch is full', async () => {
    setup({ limits: { maxPick: 6 } });

    await pick(files(6));

    expect(
      screen.getByText('Der er ikke flere nye billeder at trække fra dit udvalg.'),
    ).toBeTruthy();
    const add = screen.getByRole<HTMLButtonElement>('button', { name: '+ Tilføj flere' });
    expect(add.disabled).toBe(true);
  });

  it('adds more files and mentions the ones already picked', async () => {
    setup();
    await pick(files(10));

    await pick([...files(2), ...files(10, 'more')]);

    expect(thumbnails()).toHaveLength(16);
    expect(screen.getByText('2 billeder var allerede valgt')).toBeTruthy();
  });

  it('replaces files that cannot be read and says how many were skipped', async () => {
    setup({ settings: { playSetSize: 5 } });

    await pick([...files(3, 'bad'), ...files(5)]);

    await waitFor(() => expect(thumbnails()).toHaveLength(5));
    expect(screen.getByText('3 filer kunne ikke indlæses og blev sprunget over')).toBeTruthy();
  });

  it('skips a file that stays too large and draws another in its place', async () => {
    sanitize.mockImplementationOnce(async (batch) => {
      const results = await fakeSanitize(batch);
      return results.with(0, { ok: false, reason: 'too_large' });
    });
    setup({ settings: { playSetSize: 5 } });

    await pick(files(20));

    await waitFor(() => expect(thumbnails()).toHaveLength(5));
    expect(screen.getByText('1 fil kunne ikke indlæses og blev sprunget over')).toBeTruthy();
    expect(sanitize.mock.calls.map(([batch]) => batch.length)).toEqual([5, 1]);
    expect(new Set(sanitizedNames()).size).toBe(6);
    expect(shownNames()).not.toContain(sanitizedNames()[0]);
  });

  it('stops replacing unreadable files at the cap and shows the shortfall', async () => {
    setup();

    await pick(files(100, 'bad'));

    await waitFor(() => expect(screen.getByText(/udvalget mangler 16 billeder/)).toBeTruthy());
    expect(sanitizedNames()).toHaveLength(20);
    expect(screen.getByText('20 filer kunne ikke indlæses og blev sprunget over')).toBeTruthy();

    await click('🎲 Bland udvalg (16)');

    await waitFor(() => expect(sanitizedNames()).toHaveLength(40));
    expect(screen.getByText(/udvalget mangler 16 billeder/)).toBeTruthy();
  });

  it('can be frozen', async () => {
    const { rerender, onChange } = setup();
    await pick(files(20));

    rerender(<PhotoPicker rng={seededRng()} onChange={onChange} disabled />);

    const buttons = screen.getAllByRole<HTMLButtonElement>('button');
    expect(buttons.every((button) => button.disabled)).toBe(true);
  });

  it('ignores a selection that arrives after the picker was frozen', async () => {
    const { rerender, onChange } = setup();
    await pick(files(10));

    rerender(<PhotoPicker rng={seededRng()} onChange={onChange} disabled />);
    await pick(files(10, 'more'));

    expect(sanitizedNames()).toHaveLength(10);
    expect(thumbnails()).toHaveLength(10);
  });

  it('revokes every URL on unmount', async () => {
    const { unmount } = setup();
    await pick(files(20));

    unmount();

    expect(liveUrls.size).toBe(0);
  });

  it('stays quiet when it is unmounted while sanitizing', async () => {
    let finish = () => {};
    sanitize.mockImplementation((batch) => {
      return new Promise((resolve) => {
        finish = () => void fakeSanitize(batch).then(resolve);
      });
    });
    const { unmount, onChange } = setup();
    await pick(files(20));

    unmount();
    await act(async () => {
      finish();
      await Promise.resolve();
    });

    expect(onChange).toHaveBeenCalledOnce();
    expect(createObjectURL).not.toHaveBeenCalled();
  });

  it('reports no planted photo once plant mode is off', async () => {
    const { rerender, onChange } = setup({ settings: { plantMode: true } });
    await pick(files(20));
    await click('Plant et foto: billede 1');
    expect(onChange.mock.lastCall![0].photos.filter((photo) => photo.planted)).toHaveLength(1);

    rerender(<PhotoPicker rng={seededRng()} onChange={onChange} settings={{ plantMode: false }} />);
    await click('Afvis billede 2');

    expect(onChange.mock.lastCall![0].photos.some((photo) => photo.planted)).toBe(false);
  });
});
