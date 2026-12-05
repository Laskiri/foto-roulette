import {
  MAX_CONCURRENT_DECODES,
  sanitizeImageFile,
  type SanitizeResult,
} from './sanitizeImageFile';

export interface SanitizeProgress {
  /** Files finished so far, including failed ones. */
  completed: number;
  failed: number;
  total: number;
}

export interface SanitizeManyOptions {
  /** Files processed at once. Capped at {@link MAX_CONCURRENT_DECODES}, which is also the default. */
  concurrency?: number;
  /** Called after each file finishes. */
  onProgress?: (progress: SanitizeProgress) => void;
}

/** Sanitizes a batch of files. `results[i]` always belongs to `files[i]`. */
export async function sanitizeMany(
  files: readonly File[],
  { concurrency = MAX_CONCURRENT_DECODES, onProgress }: SanitizeManyOptions = {},
): Promise<SanitizeResult[]> {
  if (!Number.isInteger(concurrency) || concurrency < 1) {
    throw new RangeError(`concurrency must be a positive integer, got ${concurrency}`);
  }
  const results = new Array<SanitizeResult>(files.length);
  const queue = files.entries();
  let completed = 0;
  let failed = 0;

  // The workers share one iterator, so each file is taken exactly once.
  const worker = async () => {
    for (const [index, file] of queue) {
      const result = await sanitizeImageFile(file);
      results[index] = result;
      completed += 1;
      if (!result.ok) failed += 1;
      onProgress?.({ completed, failed, total: files.length });
    }
  };

  const workers = Math.min(concurrency, MAX_CONCURRENT_DECODES, files.length);
  await Promise.all(Array.from({ length: workers }, worker));
  return results;
}
