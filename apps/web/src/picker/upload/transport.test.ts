import {
  HttpErrorCodeSchema,
  PhotoUploadQuerySchema,
  PLAYER_TOKEN_HEADER,
} from '@foto-roulette/shared';
import { describe, expect, it, vi } from 'vitest';
import { UPLOAD_ERROR_MESSAGES } from './messages';
import { createFetchTransport, UploadError } from './transport';

const token = 'player-token-0123456789';

function setup(status: number, body: unknown) {
  const send = vi.fn<typeof fetch>(() =>
    Promise.resolve(
      new Response(typeof body === 'string' ? body : JSON.stringify(body), { status }),
    ),
  );
  const transport = createFetchTransport({ roomCode: 'ABCD', playerToken: token, fetch: send });
  const sent = () => {
    const [url, init] = send.mock.calls[0]!;
    return { url: new URL(url as string, 'http://test'), init: init! };
  };
  return { transport, send, sent };
}

const uploaded = { photo: { photoId: 'abc', planted: true }, photoCount: 1 };

describe('createFetchTransport', () => {
  it.each([true, false])('posts the raw bytes with the token and planted=%s', async (planted) => {
    const { transport, sent } = setup(201, uploaded);
    const blob = new Blob(['jpeg-bytes'], { type: 'image/jpeg' });

    await expect(transport.upload(blob, { planted })).resolves.toEqual(uploaded);

    const { url, init } = sent();
    expect(init.method).toBe('POST');
    expect(init.body).toBe(blob);
    expect(init.headers).toEqual({ [PLAYER_TOKEN_HEADER]: token });
    expect(url.pathname).toBe('/api/rooms/ABCD/photos');
    expect(PhotoUploadQuerySchema.parse(Object.fromEntries(url.searchParams))).toEqual({ planted });
    expect(url.href).not.toContain(token);
  });

  it('deletes a photo with the token', async () => {
    const response = { deletedPhotoId: 'abc', photoCount: 0 };
    const { transport, sent } = setup(200, response);

    await expect(transport.delete('abc')).resolves.toEqual(response);

    const { url, init } = sent();
    expect(init.method).toBe('DELETE');
    expect(init.headers).toEqual({ [PLAYER_TOKEN_HEADER]: token });
    expect(url.pathname).toBe('/api/rooms/ABCD/photos/abc');
  });

  it('ignores a trailing slash of the base URL', async () => {
    const send = vi.fn<typeof fetch>(() => Promise.resolve(new Response(JSON.stringify(uploaded))));
    const transport = createFetchTransport({
      roomCode: 'ABCD',
      playerToken: token,
      baseUrl: 'https://example.test/',
      fetch: send,
    });

    await transport.upload(new Blob(['x']), { planted: false });

    expect(send.mock.calls[0]![0]).toBe('https://example.test/api/rooms/ABCD/photos?planted=false');
  });

  it('prefixes the base URL and uses the global fetch by default', async () => {
    const send = vi.fn(() => Promise.resolve(new Response(JSON.stringify(uploaded))));
    vi.stubGlobal('fetch', send);
    const transport = createFetchTransport({
      roomCode: 'ABCD',
      playerToken: token,
      baseUrl: 'https://example.test',
    });

    await transport.upload(new Blob(['x']), { planted: true });

    expect(send).toHaveBeenCalledWith(
      'https://example.test/api/rooms/ABCD/photos?planted=true',
      expect.anything(),
    );
    vi.unstubAllGlobals();
  });

  it.each(HttpErrorCodeSchema.options)('rejects with the server code %s', async (code) => {
    const { transport } = setup(400, { error: { code, message: 'for developers' } });

    const error: unknown = await transport
      .upload(new Blob(['x']), { planted: false })
      .catch((reason: unknown) => reason);

    expect(error).toBeInstanceOf(UploadError);
    expect(error).toMatchObject({ code, message: 'for developers' });
  });

  it.each([
    ['an error without the shared body', 502, '<html>Bad gateway</html>'],
    ['a success with the wrong shape', 201, { photo: {} }],
  ])('rejects %s as an invalid response', async (_name, status, body) => {
    const { transport } = setup(status, body);

    await expect(transport.delete('abc')).rejects.toMatchObject({ code: 'invalid_response' });
  });

  it('rejects a failed request as a network error', async () => {
    const { transport, send } = setup(200, uploaded);
    send.mockRejectedValue(new TypeError('Failed to fetch'));

    await expect(transport.upload(new Blob(['x']), { planted: false })).rejects.toMatchObject({
      code: 'network',
    });
  });
});

describe('UPLOAD_ERROR_MESSAGES', () => {
  it('has its own Danish text for every error code', () => {
    const codes = [...HttpErrorCodeSchema.options, 'network', 'invalid_response'] as const;

    expect(Object.keys(UPLOAD_ERROR_MESSAGES).toSorted()).toEqual([...codes].toSorted());
    expect(new Set(Object.values(UPLOAD_ERROR_MESSAGES)).size).toBe(codes.length);
  });
});
