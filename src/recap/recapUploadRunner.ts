export function makeLimiter(concurrency: number) {
  const cap = Math.max(1, Math.floor(concurrency));
  let active = 0;
  const queue: (() => void)[] = [];
  return async function limit<T>(fn: () => Promise<T>): Promise<T> {
    if (active >= cap) {
      await new Promise<void>((resolve) => queue.push(resolve));
    }
    active += 1;
    try {
      return await fn();
    } finally {
      active -= 1;
      const next = queue.shift();
      if (next) next();
    }
  };
}

export function safeRecapUploadFilename(raw: string): string {
  return raw
    .replace(/[^a-zA-Z0-9._-]/g, "_")
    .replace(/_+/g, "_")
    .slice(0, 80);
}

export type RecapUploadTask = {
  id: string;
  file: File;
  prepared?: boolean;
};

export type RecapUploadBatchDeps = {
  prepConcurrency?: number;
  putConcurrency?: number;
  prepareFile: (file: File) => Promise<File>;
  uploadPrepared: (file: File, seq: number) => Promise<string>;
  onPrepared?: (id: string, preparedFile: File) => void;
  onSucceeded: (id: string, blobName: string) => void;
  onFailed: (id: string, error: unknown) => void;
};

export async function runRecapUploadBatch(
  tasks: RecapUploadTask[],
  deps: RecapUploadBatchDeps,
): Promise<{ done: number; failed: number }> {
  const prepLimit = makeLimiter(deps.prepConcurrency ?? 2);
  const putLimit = makeLimiter(deps.putConcurrency ?? 4);
  let done = 0;
  let failed = 0;

  await Promise.all(
    tasks.map(async (task, seq) => {
      try {
        const preparedFile = task.prepared
          ? task.file
          : await prepLimit(async () => {
              const next = await deps.prepareFile(task.file);
              deps.onPrepared?.(task.id, next);
              return next;
            });
        const blobName = await putLimit(() => deps.uploadPrepared(preparedFile, seq));
        deps.onSucceeded(task.id, blobName);
        done += 1;
      } catch (error) {
        deps.onFailed(task.id, error);
        failed += 1;
      }
    }),
  );

  return { done, failed };
}
