// Reads a request body into memory with a hard size limit. Nothing is ever spooled to disk.
import type { Readable } from 'node:stream';

/** Bytes of an oversize body that are read and thrown away so the client still gets the response. */
const MAX_DISCARDED_BYTES = 8 * 1024 * 1024;

export type ReadBodyResult =
  { ok: true; data: Buffer } | { ok: false; reason: 'too_large' | 'aborted' };

/**
 * Collects `stream` into a single Buffer of at most `maxBytes`. Stops as soon as the limit is
 * crossed, when `signal` aborts or when the stream fails, and then keeps none of the bytes.
 */
export function readBody(
  stream: Readable,
  maxBytes: number,
  signal: AbortSignal,
): Promise<ReadBodyResult> {
  return new Promise((resolve) => {
    const chunks: Buffer[] = [];
    let size = 0;

    const settle = (result: ReadBodyResult): void => {
      stream.off('data', onData).off('end', onEnd).off('close', onAbort);
      signal.removeEventListener('abort', onAbort);
      chunks.length = 0;
      if (!result.ok) discardRest(stream, size);
      resolve(result);
    };
    const onData = (chunk: Buffer): void => {
      size += chunk.length;
      if (size > maxBytes) settle({ ok: false, reason: 'too_large' });
      else chunks.push(chunk);
    };
    const onEnd = (): void => {
      // An unpooled Buffer, so a stored photo shares its memory with nothing else.
      const data = Buffer.allocUnsafeSlow(size);
      let offset = 0;
      for (const chunk of chunks) offset += chunk.copy(data, offset);
      settle({ ok: true, data });
    };
    const onAbort = (): void => {
      settle({ ok: false, reason: 'aborted' });
    };

    if (signal.aborted || stream.destroyed) {
      onAbort();
      return;
    }
    signal.addEventListener('abort', onAbort);
    // `close` before `end` means the client went away mid-upload.
    stream.on('data', onData).on('end', onEnd).on('close', onAbort);
    // Stays attached, so a late stream error is never unhandled; `close` follows every error.
    stream.on('error', () => {});
  });
}

/** Lets the rest of a rejected body drain, up to a cap. */
export function discardRest(stream: Readable, alreadyRead = 0): void {
  let size = alreadyRead;
  stream.on('data', (chunk: Buffer) => {
    size += chunk.length;
    if (size > MAX_DISCARDED_BYTES) stream.destroy();
  });
  stream.on('error', () => {});
  stream.resume();
}
