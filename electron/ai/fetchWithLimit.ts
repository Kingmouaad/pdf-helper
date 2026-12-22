/** fetch that gives up when the server sends nothing for `ms`. A long answer that keeps coming is fine. */
export function fetchWithLimit(ms: number, fetchImpl: typeof fetch = fetch): typeof fetch {
  return async (input, init) => {
    const limit = new AbortController();
    let timer: NodeJS.Timeout | undefined;
    const restart = () => {
      clearTimeout(timer);
      timer = setTimeout(
        () => limit.abort(new Error(`No answer for ${Math.round(ms / 1000)} seconds.`)),
        ms
      );
      timer.unref();
    };

    restart();
    try {
      const signal = init?.signal ? AbortSignal.any([init.signal, limit.signal]) : limit.signal;
      const res = await fetchImpl(input, { ...init, signal });
      if (!res.body) {
        clearTimeout(timer);
        return res;
      }
      restart();
      const body = res.body.pipeThrough(
        new TransformStream<Uint8Array, Uint8Array>({
          transform(chunk, out) {
            restart();
            out.enqueue(chunk);
          },
          flush: () => clearTimeout(timer),
        })
      );
      return new Response(body, res);
    } catch (err) {
      clearTimeout(timer);
      throw err;
    }
  };
}
