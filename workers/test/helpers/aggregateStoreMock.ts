import { AggregateStore } from '../../src/aggregateStore';
import type { Env } from '../../src/types';

class MemoryDurableObjectStorage {
  private readonly data = new Map<string, unknown>();
  readonly kv: SyncKvStorage = {
    get: <T>(key: string) => this.data.get(key) as T | undefined,
    list: <T>(options: SyncKvListOptions = {}) => {
      const prefix = options.prefix ?? '';
      const start = options.start ?? '';
      const end = options.end;
      const rows = [...this.data.entries()]
        .filter(([key]) => key.startsWith(prefix) && key >= start && (!end || key < end))
        .map(([key, value]) => [key, value as T] as [string, T]);
      return rows;
    },
    put: <T>(key: string, value: T) => {
      this.data.set(key, value);
    },
    delete: (key: string) => this.data.delete(key),
  };

  transactionSync<T>(closure: () => T): T {
    const before = new Map(this.data);
    try {
      return closure();
    } catch (error) {
      this.data.clear();
      for (const [key, value] of before) this.data.set(key, value);
      throw error;
    }
  }
}

export interface AggregateStoreHarness {
  binding: DurableObjectNamespace;
  store: AggregateStore;
  advance(milliseconds: number): void;
}

export function createAggregateStoreMock(): AggregateStoreHarness {
  let currentTime = Date.now();
  const storage = new MemoryDurableObjectStorage();
  const store = new AggregateStore(
    { storage } as unknown as DurableObjectState,
    {} as Env,
    () => currentTime,
  );
  const binding = {
    idFromName: (name: string) => name as unknown as DurableObjectId,
    get: () => ({
      fetch: (input: RequestInfo | URL, init?: RequestInit) => {
        const request = input instanceof Request ? input : new Request(input, init);
        return store.fetch(request);
      },
    }),
  } as unknown as DurableObjectNamespace;

  return {
    binding,
    store,
    advance(milliseconds: number) {
      currentTime += milliseconds;
    },
  };
}
