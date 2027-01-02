import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  clearLeaderboardCache,
  fetchOnlineLeaderboard,
  submitOnlineScore,
  type LeaderboardEntry,
} from '../../src/core/leaderboard';

function jsonRes(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('Online Leaderboard 15s TTL Cache', () => {
  beforeEach(() => {
    clearLeaderboardCache();
    (window as any).__LEADERBOARD_API_URL__ = 'https://api-a.test';
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2027-01-01T00:00:00Z'));
  });

  afterEach(() => {
    vi.useRealTimers();
    delete (window as any).__LEADERBOARD_API_URL__;
    clearLeaderboardCache();
  });

  it('returns cached scores within 15s with 0 extra fetches and refetches after TTL expiry', async () => {
    const sample: LeaderboardEntry[] = [
      { id: 1, name: 'Dr. Eugene', score: 9000, round: 6, mode: 'standard', difficulty: 'urgent', provider: 'eugene' },
    ];
    const fetchMock = vi.fn().mockImplementation(async () => jsonRes({ ok: true, scores: sample }));
    vi.stubGlobal('fetch', fetchMock);

    const first = await fetchOnlineLeaderboard({ mode: 'standard', difficulty: 'urgent', limit: 10 });
    expect(first).toEqual({ ok: true, scores: sample });
    expect(fetchMock).toHaveBeenCalledTimes(1);

    // 2nd call within 15s makes 0 fetches
    vi.advanceTimersByTime(14_999);
    const second = await fetchOnlineLeaderboard({ mode: 'standard', difficulty: 'urgent', limit: 10 });
    expect(second).toEqual({ ok: true, scores: sample });
    expect(fetchMock).toHaveBeenCalledTimes(1);

    // At 15s boundary, cache expires and fetches again
    vi.advanceTimersByTime(1);
    const third = await fetchOnlineLeaderboard({ mode: 'standard', difficulty: 'urgent', limit: 10 });
    expect(third).toEqual({ ok: true, scores: sample });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('invalidates cached entries for the active apiUrl on submitOnlineScore success', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(jsonRes({ ok: true, scores: [{ name: 'Old', score: 100, round: 1, mode: 'standard', difficulty: 'urgent', provider: 'eugene' }] }))
      .mockResolvedValueOnce(jsonRes({ ok: true, submitted: { name: 'New' } }, 201))
      .mockResolvedValueOnce(jsonRes({ ok: true, scores: [{ name: 'New', score: 500, round: 2, mode: 'standard', difficulty: 'urgent', provider: 'eugene' }] }));
    vi.stubGlobal('fetch', fetchMock);

    const r1 = await fetchOnlineLeaderboard({ mode: 'standard', difficulty: 'urgent', limit: 10 });
    expect(r1.scores[0].name).toBe('Old');
    expect(fetchMock).toHaveBeenCalledTimes(1);

    const submit = await submitOnlineScore({
      name: 'New',
      score: 500,
      round: 2,
      mode: 'standard',
      difficulty: 'urgent',
      provider: 'eugene',
    });
    expect(submit).toEqual({ ok: true });
    expect(fetchMock).toHaveBeenCalledTimes(2);

    const r2 = await fetchOnlineLeaderboard({ mode: 'standard', difficulty: 'urgent', limit: 10 });
    expect(r2.scores[0].name).toBe('New');
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it('misses cache across different apiUrl backends or query filters', async () => {
    const fetchMock = vi.fn().mockImplementation(async (url: string) => {
      return jsonRes({
        ok: true,
        scores: [{ name: url.includes('api-b') ? 'BackendB' : 'BackendA', score: 100, round: 1, mode: 'standard', difficulty: 'urgent', provider: 'eugene' }],
      });
    });
    vi.stubGlobal('fetch', fetchMock);

    const a1 = await fetchOnlineLeaderboard({ mode: 'standard', difficulty: 'urgent', limit: 10 });
    expect(a1.scores[0].name).toBe('BackendA');

    // Different filter misses cache
    await fetchOnlineLeaderboard({ mode: 'fluSeason', difficulty: 'urgent', limit: 10 });
    expect(fetchMock).toHaveBeenCalledTimes(2);

    // Different apiUrl misses cache and never leaks scores from api-a
    (window as any).__LEADERBOARD_API_URL__ = 'https://api-b.test';
    const b1 = await fetchOnlineLeaderboard({ mode: 'standard', difficulty: 'urgent', limit: 10 });
    expect(b1.scores[0].name).toBe('BackendB');
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it('never caches HTTP errors or network failures', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(jsonRes({ ok: false, error: 'DB down' }, 500))
      .mockRejectedValueOnce(new Error('Offline'))
      .mockResolvedValueOnce(jsonRes({ ok: true, scores: [{ name: 'Recovered', score: 200, round: 2, mode: 'standard', difficulty: 'urgent', provider: 'eugene' }] }));
    vi.stubGlobal('fetch', fetchMock);

    const err1 = await fetchOnlineLeaderboard({ limit: 10 });
    expect(err1.ok).toBe(false);
    expect(err1.error).toBe('DB down');

    const err2 = await fetchOnlineLeaderboard({ limit: 10 });
    expect(err2.ok).toBe(false);
    expect(err2.error).toBe('Offline');

    const okRes = await fetchOnlineLeaderboard({ limit: 10 });
    expect(okRes.ok).toBe(true);
    expect(okRes.scores[0].name).toBe('Recovered');
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it('returns shallow-cloned arrays and entries so caller mutations cannot corrupt the cache', async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(
      jsonRes({
        ok: true,
        scores: [{ name: 'Original', score: 1000, round: 3, mode: 'standard', difficulty: 'urgent', provider: 'eugene' }],
      }),
    );
    vi.stubGlobal('fetch', fetchMock);

    const first = await fetchOnlineLeaderboard({ limit: 10 });
    first.scores[0].name = 'Tampered';
    first.scores.push({ name: 'Injected', score: 999999, round: 99, mode: 'standard', difficulty: 'urgent', provider: 'eugene' });

    const second = await fetchOnlineLeaderboard({ limit: 10 });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(second.scores).toHaveLength(1);
    expect(second.scores[0].name).toBe('Original');
  });

  it('prevents an older in-flight GET from overwriting a newer GET or post-submit cache invalidation', async () => {
    let resolveSlow!: (res: Response) => void;
    let resolveFast!: (res: Response) => void;
    const slowPromise = new Promise<Response>((r) => { resolveSlow = r; });
    const fastPromise = new Promise<Response>((r) => { resolveFast = r; });

    const fetchMock = vi
      .fn()
      .mockReturnValueOnce(slowPromise)
      .mockReturnValueOnce(fastPromise);
    vi.stubGlobal('fetch', fetchMock);

    const p1 = fetchOnlineLeaderboard({ mode: 'standard', difficulty: 'urgent', limit: 10 });
    const p2 = fetchOnlineLeaderboard({ mode: 'standard', difficulty: 'urgent', limit: 10, force: true });

    // Newer fetch resolves first, older fetch resolves later.
    resolveFast(jsonRes({ ok: true, scores: [{ name: 'Fresh', score: 900, round: 5, mode: 'standard', difficulty: 'urgent', provider: 'eugene' }] }));
    await p2;
    resolveSlow(jsonRes({ ok: true, scores: [{ name: 'Stale', score: 100, round: 1, mode: 'standard', difficulty: 'urgent', provider: 'eugene' }] }));
    await p1;

    // Cache must still hold the newer response, not the late older one.
    const cached = await fetchOnlineLeaderboard({ mode: 'standard', difficulty: 'urgent', limit: 10 });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(cached.scores[0].name).toBe('Fresh');

    // A GET started before submitOnlineScore completes must not repopulate the cache after submit clears it.
    clearLeaderboardCache();
    let resolvePreSubmit!: (res: Response) => void;
    const preSubmitGet = new Promise<Response>((r) => { resolvePreSubmit = r; });
    fetchMock
      .mockReturnValueOnce(preSubmitGet)
      .mockResolvedValueOnce(jsonRes({ ok: true, submitted: { name: 'After' } }, 201))
      .mockResolvedValueOnce(jsonRes({ ok: true, scores: [{ name: 'After', score: 999, round: 6, mode: 'standard', difficulty: 'urgent', provider: 'eugene' }] }));

    const pendingGet = fetchOnlineLeaderboard({ mode: 'standard', difficulty: 'urgent', limit: 10 });
    await submitOnlineScore({ name: 'After', score: 999, round: 6, mode: 'standard', difficulty: 'urgent', provider: 'eugene' });
    resolvePreSubmit(jsonRes({ ok: true, scores: [{ name: 'Before', score: 50, round: 1, mode: 'standard', difficulty: 'urgent', provider: 'eugene' }] }));
    await pendingGet;

    const afterSubmit = await fetchOnlineLeaderboard({ mode: 'standard', difficulty: 'urgent', limit: 10 });
    expect(afterSubmit.scores[0].name).toBe('After');
  });

  it('bypasses HTTP and edge caches on manual force refresh', async () => {
    const fetchMock = vi.fn().mockImplementation(async () =>
      jsonRes({ ok: true, scores: [{ name: 'Live', score: 500, round: 3, mode: 'standard', difficulty: 'urgent', provider: 'eugene' }] }),
    );
    vi.stubGlobal('fetch', fetchMock);

    await fetchOnlineLeaderboard({ mode: 'standard', difficulty: 'urgent', limit: 10, force: true });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [reqUrl, reqInit] = fetchMock.mock.calls[0];
    expect(String(reqUrl)).toContain('refresh=1');
    expect((reqInit as RequestInit).cache).toBe('no-store');
  });
});
