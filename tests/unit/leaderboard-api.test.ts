import { describe, expect, it, vi } from 'vitest';
import {
  handleRequest,
  validateName,
  countGraphemes,
  type D1Database,
} from '../../worker/index';

function createMockDb(initialRows: any[] = []) {
  const rows = [...initialRows];
  const executed: { query: string; params: unknown[] }[] = [];

  const db: D1Database = {
    prepare(query: string) {
      let boundParams: unknown[] = [];
      return {
        bind(...params: unknown[]) {
          boundParams = params;
          return this;
        },
        async all<T = unknown>() {
          executed.push({ query, params: boundParams });
          // Filter rows if simple matching
          let result = [...rows];
          if (query.includes('WHERE')) {
            const mode = boundParams[0];
            const difficulty = boundParams[1];
            result = result.filter((r) => r.mode === mode && r.difficulty === difficulty);
            if (boundParams.length > 3) {
              const provider = boundParams[2];
              result = result.filter((r) => r.provider === provider);
            }
          }
          return { results: result as T[], success: true };
        },
        async run() {
          executed.push({ query, params: boundParams });
          if (query.includes('INSERT INTO scores')) {
            rows.push({
              name: boundParams[0],
              score: boundParams[1],
              round: boundParams[2],
              mode: boundParams[3],
              difficulty: boundParams[4],
              provider: boundParams[5],
              streak: boundParams[6],
              kills: boundParams[7],
              created_at: boundParams[8],
            });
          }
          return { success: true };
        },
      };
    },
  };

  return { db, executed, rows };
}

describe('Leaderboard Worker & API', () => {
  it('validates 1-10 player visible characters with grapheme counting', () => {
    expect(countGraphemes('ABCDEFGHIJ')).toBe(10);
    expect(validateName('ABCDEFGHIJ')).toEqual({ ok: true, name: 'ABCDEFGHIJ' });
    expect(validateName('ABCDEFGHIJK')).toEqual({ ok: false, reason: 'tooLong' });
    expect(validateName('   ')).toEqual({ ok: false, reason: 'required' });
    expect(validateName('A\u0000B')).toEqual({ ok: false, reason: 'invalid' });
  });

  it('handles CORS OPTIONS requests', async () => {
    const { db } = createMockDb();
    const req = new Request('https://worker.test/api/scores', { method: 'OPTIONS' });
    const res = await handleRequest(req, { DB: db });
    expect(res.status).toBe(204);
    expect(res.headers.get('Access-Control-Allow-Origin')).toBe('*');
  });

  it('handles GET /api/health probe', async () => {
    const { db } = createMockDb();
    const req = new Request('https://worker.test/api/health', { method: 'GET' });
    const res = await handleRequest(req, { DB: db });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body).toEqual({ status: 'ok', service: 'eugeneicks-leaderboard' });
  });

  it('POST /api/scores validates submission and executes parameterized insert', async () => {
    const { db, executed } = createMockDb();
    const payload = {
      name: 'Dr. Eugene',
      score: 12500,
      round: 6,
      mode: 'fluSeason',
      difficulty: 'urgent',
      provider: 'eugene',
      streak: 8,
      kills: 45,
    };

    const req = new Request('https://worker.test/api/scores', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });

    const res = await handleRequest(req, { DB: db });
    expect(res.status).toBe(201);
    const body = await res.json();
    expect(body.ok).toBe(true);
    expect(body.submitted.name).toBe('Dr. Eugene');
    expect(body.submitted.score).toBe(12500);

    // Verify parameterized SQL was executed with bound values
    expect(executed.length).toBe(1);
    expect(executed[0].query).toContain('INSERT INTO scores');
    expect(executed[0].params[0]).toBe('Dr. Eugene');
    expect(executed[0].params[1]).toBe(12500);
    expect(executed[0].params[2]).toBe(6);
    expect(executed[0].params[3]).toBe('fluSeason');
    expect(executed[0].params[4]).toBe('urgent');
    expect(executed[0].params[5]).toBe('eugene');
  });

  it('POST /api/scores rejects invalid names, scores, or oversized payloads', async () => {
    const { db } = createMockDb();

    // Name too long
    const req1 = new Request('https://worker.test/api/scores', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'ThisNameIsWayTooLong123', score: 100, round: 1 }),
    });
    const res1 = await handleRequest(req1, { DB: db });
    expect(res1.status).toBe(400);

    // Negative score
    const req2 = new Request('https://worker.test/api/scores', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Eugene', score: -50, round: 1 }),
    });
    const res2 = await handleRequest(req2, { DB: db });
    expect(res2.status).toBe(400);

    // Large payload (> 2048 bytes)
    const req3 = new Request('https://worker.test/api/scores', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Content-Length': '3000' },
      body: JSON.stringify({ name: 'Eugene', score: 100, round: 1 }),
    });
    const res3 = await handleRequest(req3, { DB: db });
    expect(res3.status).toBe(413);

    // A big body without a Content-Length (chunked) is caught too
    const req4 = new Request('https://worker.test/api/scores', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Eugene', score: 100, round: 1, pad: 'x'.repeat(3000) }),
    });
    const res4 = await handleRequest(req4, { DB: db });
    expect(res4.status).toBe(413);
  });

  it('GET /api/scores retrieves scores with parameterized filtering and edge cache header', async () => {
    const sample = [
      { name: 'Player1', score: 9000, round: 8, mode: 'standard', difficulty: 'urgent', provider: 'eugene' },
      { name: 'Player2', score: 8500, round: 7, mode: 'standard', difficulty: 'urgent', provider: 'kaya' },
      { name: 'Player3', score: 7000, round: 5, mode: 'fluSeason', difficulty: 'urgent', provider: 'eugene' },
    ];
    const { db, executed } = createMockDb(sample);

    const req = new Request('https://worker.test/api/scores?mode=standard&difficulty=urgent&limit=5', {
      method: 'GET',
    });

    const res = await handleRequest(req, { DB: db });
    expect(res.status).toBe(200);
    expect(res.headers.get('Cache-Control')).toBe('public, max-age=15');

    const body = await res.json();
    expect(body.ok).toBe(true);
    expect(body.scores.length).toBe(2);
    expect(executed[0].query).toContain('WHERE mode = ? AND difficulty = ?');
    expect(executed[0].params[0]).toBe('standard');
    expect(executed[0].params[1]).toBe('urgent');
  });

  it('caches GET /api/scores by canonical key across reordered params and purges on POST', async () => {
    const store = new Map<string, Response>();
    const mockCache = {
      async match(key: RequestInfo | URL) {
        const k = typeof key === 'string' ? key : key instanceof URL ? key.toString() : key.url;
        const found = store.get(k);
        return found ? found.clone() : undefined;
      },
      async put(key: RequestInfo | URL, res: Response) {
        const k = typeof key === 'string' ? key : key instanceof URL ? key.toString() : key.url;
        store.set(k, res.clone());
      },
      async delete(key: RequestInfo | URL) {
        const k = typeof key === 'string' ? key : key instanceof URL ? key.toString() : key.url;
        return store.delete(k);
      },
    };
    vi.stubGlobal('caches', { default: mockCache });

    const sample = [
      { name: 'Player1', score: 9000, round: 8, mode: 'standard', difficulty: 'urgent', provider: 'kaya' },
    ];
    const { db, executed } = createMockDb(sample);

    // 1. First GET -> MISS, queries D1 once
    const res1 = await handleRequest(
      new Request('https://worker.test/api/scores?mode=standard&difficulty=urgent&limit=10'),
      { DB: db },
    );
    expect(res1.status).toBe(200);
    expect(res1.headers.get('X-Cache')).toBe('MISS');
    expect(executed.length).toBe(1);

    // 2. Second GET with reordered query params -> HIT, 0 extra D1 queries
    const res2 = await handleRequest(
      new Request('https://worker.test/api/scores?limit=10&difficulty=urgent&mode=standard'),
      { DB: db },
    );
    expect(res2.status).toBe(200);
    expect(res2.headers.get('X-Cache')).toBe('HIT');
    expect(executed.length).toBe(1);
    expect((await res2.json()).scores).toHaveLength(1);

    // 3. Also populate provider-filtered cache key
    const resProv1 = await handleRequest(
      new Request('https://worker.test/api/scores?provider=kaya&mode=standard&difficulty=urgent&limit=10'),
      { DB: db },
    );
    expect(resProv1.headers.get('X-Cache')).toBe('MISS');
    expect(executed.length).toBe(2);

    // 4. POST /api/scores purges both unfiltered & provider-filtered limit=10 keys
    const postRes = await handleRequest(
      new Request('https://worker.test/api/scores', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: 'NewTop',
          score: 15000,
          round: 12,
          mode: 'standard',
          difficulty: 'urgent',
          provider: 'kaya',
        }),
      }),
      { DB: db },
    );
    expect(postRes.status).toBe(201);
    expect(executed.length).toBe(3);

    // 5. Subsequent GETs miss cache and see the newly inserted score
    const resAfterUnfiltered = await handleRequest(
      new Request('https://worker.test/api/scores?mode=standard&difficulty=urgent&limit=10'),
      { DB: db },
    );
    expect(resAfterUnfiltered.headers.get('X-Cache')).toBe('MISS');
    expect((await resAfterUnfiltered.json()).scores).toHaveLength(2);

    const resAfterProvider = await handleRequest(
      new Request('https://worker.test/api/scores?mode=standard&difficulty=urgent&provider=kaya&limit=10'),
      { DB: db },
    );
    expect(resAfterProvider.headers.get('X-Cache')).toBe('MISS');
    expect((await resAfterProvider.json()).scores).toHaveLength(2);
    expect(executed.length).toBe(5);
  });

  it('never caches 4xx or 5xx responses in caches.default', async () => {
    const putSpy = vi.fn();
    vi.stubGlobal('caches', {
      default: {
        match: vi.fn().mockResolvedValue(undefined),
        put: putSpy,
        delete: vi.fn().mockResolvedValue(false),
      },
    });

    const failingDb: D1Database = {
      prepare() {
        return {
          bind() {
            return this;
          },
          async all() {
            throw new Error('D1 unavailable');
          },
          async run() {
            throw new Error('D1 unavailable');
          },
        };
      },
    };

    const badModeRes = await handleRequest(
      new Request('https://worker.test/api/scores?mode=invalidMode'),
      { DB: failingDb },
    );
    expect(badModeRes.status).toBe(400);

    const dbErrRes = await handleRequest(
      new Request('https://worker.test/api/scores?mode=standard&difficulty=urgent'),
      { DB: failingDb },
    );
    expect(dbErrRes.status).toBe(500);
    expect(putSpy).not.toHaveBeenCalled();
  });

  it('awaits delayed edge cache deletion before POST returns 201 and invalidates all limit variants', async () => {
    const store = new Map<string, Response>();
    let deleteResolved = false;
    const waitUntilCalls: Promise<unknown>[] = [];
    const mockCtx = {
      waitUntil(p: Promise<unknown>) {
        waitUntilCalls.push(p);
      },
    };
    const mockCache = {
      async match(key: RequestInfo | URL) {
        const k = typeof key === 'string' ? key : key instanceof URL ? key.toString() : key.url;
        const found = store.get(k);
        return found ? found.clone() : undefined;
      },
      async put(key: RequestInfo | URL, res: Response) {
        const k = typeof key === 'string' ? key : key instanceof URL ? key.toString() : key.url;
        store.set(k, res.clone());
      },
      async delete(key: RequestInfo | URL) {
        const k = typeof key === 'string' ? key : key instanceof URL ? key.toString() : key.url;
        await new Promise((r) => setTimeout(r, 15));
        deleteResolved = true;
        return store.delete(k);
      },
    };
    vi.stubGlobal('caches', { default: mockCache });

    const sample = [
      { name: 'P1', score: 9000, round: 8, mode: 'standard', difficulty: 'urgent', provider: 'kaya' },
      { name: 'P2', score: 8000, round: 7, mode: 'standard', difficulty: 'urgent', provider: 'kaya' },
      { name: 'P3', score: 7000, round: 6, mode: 'standard', difficulty: 'urgent', provider: 'kaya' },
    ];
    const { db, executed } = createMockDb(sample);

    // Warm cache with limit=5, then hit with limit=2 (sliced from the shared top-50 cache entry).
    const r1 = await handleRequest(
      new Request('https://worker.test/api/scores?mode=standard&difficulty=urgent&limit=5'),
      { DB: db },
      mockCtx,
    );
    await Promise.all(waitUntilCalls);
    expect(r1.headers.get('X-Cache')).toBe('MISS');
    expect((await r1.json()).scores).toHaveLength(3);

    const r2 = await handleRequest(
      new Request('https://worker.test/api/scores?mode=standard&difficulty=urgent&limit=2'),
      { DB: db },
      mockCtx,
    );
    expect(r2.headers.get('X-Cache')).toBe('HIT');
    expect((await r2.json()).scores).toHaveLength(2);
    expect(executed.length).toBe(1);

    // Manual refresh=1 bypasses edge cache and hits D1 directly.
    const rRefresh = await handleRequest(
      new Request('https://worker.test/api/scores?mode=standard&difficulty=urgent&limit=5&refresh=1'),
      { DB: db },
      mockCtx,
    );
    await Promise.all(waitUntilCalls);
    expect(rRefresh.headers.get('X-Cache')).toBe('BYPASS');
    expect(rRefresh.headers.get('Cache-Control')).toBe('no-store');
    expect(executed.length).toBe(2);

    // POST must await delayed cache.delete even when ctx.waitUntil is provided.
    const postRes = await handleRequest(
      new Request('https://worker.test/api/scores', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: 'Winner',
          score: 20000,
          round: 15,
          mode: 'standard',
          difficulty: 'urgent',
          provider: 'kaya',
        }),
      }),
      { DB: db },
      mockCtx,
    );
    expect(postRes.status).toBe(201);
    expect(deleteResolved).toBe(true);

    // Immediate GET with limit=5 must miss the purged edge cache and see the new score.
    const rAfter = await handleRequest(
      new Request('https://worker.test/api/scores?mode=standard&difficulty=urgent&limit=5'),
      { DB: db },
      mockCtx,
    );
    expect(rAfter.headers.get('X-Cache')).toBe('MISS');
    expect((await rAfter.json()).scores).toHaveLength(4);
  });
});
