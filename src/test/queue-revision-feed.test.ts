import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { useQueueRefresh } from '@/hooks/useQueueRefresh';
import { watchQueue } from '@/lib/queueRevisionFeed';
import { prepareRealtimeSession, supabase } from '@/integrations/supabase/client';

describe('foreground revision fallback', () => {
  let revision: () => void;
  let socketStatus: (status: string) => void;
  const stop: Array<() => void> = [];
  let check: () => Promise<{ data: string | null; error: unknown }>;
  let count: number;

  beforeEach(() => {
    vi.useFakeTimers();
    vi.spyOn(Math, 'random').mockReturnValue(0);
    vi.spyOn(document, 'hidden', 'get').mockReturnValue(false);
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(true);
    count = 0;
    const channel = {
      on: (_event: string, _filter: unknown, cb: () => void) => { revision = cb; return channel; },
      subscribe: (cb: typeof socketStatus) => { socketStatus = cb; return channel; },
    };
    vi.mocked(supabase.channel).mockReturnValue(channel as unknown as ReturnType<typeof supabase.channel>);
    vi.mocked(supabase.rpc).mockImplementation(() => ({
      abortSignal: () => { count++; return check(); },
    }) as unknown as ReturnType<typeof supabase.rpc>);
  });
  afterEach(() => {
    stop.splice(0).forEach(dispose => dispose());
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it('shares a stalled initial join, caps backoff, and ignores repeated channel errors', async () => {
    check = async () => ({data:null,error:'unavailable'});
    const first = vi.fn(), second = vi.fn();
    stop.push(watchQueue('test-site',first), watchQueue('test-site',second));
    await vi.advanceTimersByTimeAsync(3000);
    expect(count).toBe(1);
    expect(first).toHaveBeenLastCalledWith('stale',false);
    for (const interval of [6000,12000,24000,27000,27000]) {
      const previous = count;
      socketStatus('CHANNEL_ERROR');
      await vi.advanceTimersByTimeAsync(interval-1);
      expect(count).toBe(previous);
      await vi.advanceTimersByTimeAsync(1);
      expect(count).toBe(previous+1);
    }
    check = async () => ({data:'fixture-token',error:null});
    await vi.advanceTimersByTimeAsync(27000);
    expect(second).toHaveBeenLastCalledWith('polling',true);
    await vi.advanceTimersByTimeAsync(3000);
    expect(second).toHaveBeenLastCalledWith('polling',false);
  });

  it('backs off a failing authorized read even while queue revisions keep arriving', async () => {
    const refresh = vi.fn().mockResolvedValue({isError:true});
    const {result, unmount} = renderHook(() => useQueueRefresh(true, 'failure-site', refresh));
    try {
      await act(() => Promise.resolve());
      act(() => socketStatus('SUBSCRIBED'));
      await act(() => vi.advanceTimersByTimeAsync(100));
      expect(result.current).toBe('stale');
      for (let i=0; i<10; i++) act(() => revision());
      await act(() => vi.advanceTimersByTimeAsync(2999));
      expect(refresh).toHaveBeenCalledTimes(1);
      refresh.mockResolvedValue({isError:false});
      await act(() => vi.advanceTimersByTimeAsync(1));
      expect(refresh).toHaveBeenCalledTimes(2);
      expect(result.current).toBe('live');
    } finally { unmount(); }
  });

  it('waits for session resolution before joining and retries a failed read on the foreground probe', async () => {
    socketStatus = undefined!;
    vi.mocked(prepareRealtimeSession).mockRejectedValueOnce(Error('Session unavailable'));
    check = async () => ({data:'fixture-token',error:null});
    stop.push(watchQueue('session-site',vi.fn()));
    await Promise.resolve();
    expect(socketStatus).toBeUndefined();
    await vi.advanceTimersByTimeAsync(3000);
    expect(socketStatus).toBeTypeOf('function');
  });

  it('discards an outstanding probe when the socket rejoins', async () => {
    let finish!: (value: {data:string;error:null}) => void;
    check = () => new Promise(resolve => { finish = resolve; });
    const listener = vi.fn();
    stop.push(watchQueue(undefined,listener));
    await Promise.resolve();
    socketStatus('CHANNEL_ERROR');
    await vi.advanceTimersByTimeAsync(0);
    expect(count).toBe(1);
    socketStatus('SUBSCRIBED');
    finish({data:'late',error:null});
    await vi.advanceTimersByTimeAsync(60000);
    expect(count).toBe(1);
    expect(listener).toHaveBeenLastCalledWith('live',true);
  });
});
