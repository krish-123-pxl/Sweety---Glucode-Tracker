import Redis from 'ioredis';

export interface ReportCache {
  readonly ready: boolean;
  get(key: string): Promise<string | null>;
  put(key: string, value: string): Promise<void>;
}

export function connectReportCache(url: string, ttl: number) {
  const redis = new Redis(url, {
    enableOfflineQueue: false,
    maxRetriesPerRequest: 0,
    commandTimeout: 500,
    connectTimeout: 1000,
  });
  redis.on('error', () => {
    /* Reports fall back to PostgreSQL. */
  });
  return {
    get ready() {
      return redis.status === 'ready';
    },
    get: (key: string) => redis.get(key),
    async put(key: string, value: string) {
      await redis.set(key, value, 'EX', ttl);
    },
    close: () => redis.disconnect(),
  };
}
