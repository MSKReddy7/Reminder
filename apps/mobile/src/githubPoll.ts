// Only validators and timing metadata are stored. Activity stays in SQLite.
type State = {
  handle: string;
  at: number;
  due: number;
  etag?: string;
  failures: number;
};
type Prefs = {
  getString(key: string): string | undefined;
  set(key: string, value: string): unknown;
};
export function githubPoll(
  kv: Prefs,
  id: string,
  handle: string,
  send: typeof fetch = fetch,
) {
  const key = "github-poll." + id;
  const previous: State | null = JSON.parse(kv.getString(key) ?? "null");
  const now = Date.now();
  const current = previous?.handle === handle ? previous : null;
  const delay =
    current && now >= current.at ? Math.max(0, current.due - now) : 0;
  let etag = current?.etag,
    candidate = etag,
    due = 0,
    limited = false,
    failures = current?.failures ?? 0;
  const request: typeof fetch = async (url, init) => {
    const first =
      String(url).includes("/events/public") && !String(url).includes("&page=");
    const headers = new Headers(init?.headers);
    headers.set("Accept", "application/vnd.github+json");
    if (first && etag) headers.set("If-None-Match", etag);
    const started = Date.now();
    const response = await send(url, { ...init, headers });
    const h = response.headers;
    const server = Date.parse(h.get("date") ?? "") || started;
    const poll = Math.max(60, Number(h.get("x-poll-interval")) || 0);
    if (!due) due = started + poll * 1000;
    const retry = h.get("retry-after");
    const wait =
      retry && !Number.isFinite(Number(retry))
        ? Date.parse(retry) - server
        : Number(retry) * 1000;
    const reset = Number(h.get("x-ratelimit-reset")) * 1000 - server;
    const exhausted = h.get("x-ratelimit-remaining") === "0";
    const remaining = Number(h.get("x-ratelimit-remaining"));
    if (remaining > 0 && reset > 0 && !first)
      due = Math.max(due, started + Math.ceil(reset / remaining));
    if (exhausted && reset > 0) due = Math.max(due, started + reset + 1000);
    if (wait > 0) due = Math.max(due, started + wait);
    limited =
      response.status === 429 ||
      (response.status === 403 && (exhausted || !!retry));
    if (limited) {
      failures++;
      if (!(wait > 0) && !(exhausted && reset > 0))
        due = Math.max(due, started + 60000 * 2 ** Math.min(6, failures - 1));
    }
    if (first && response.ok) candidate = h.get("etag") ?? undefined;
    return response;
  };
  return {
    delay,
    request,
    get limited() {
      return limited;
    },
    // Never advance a validator before the entire response has been committed.
    finish(success: boolean) {
      if (!due) return;
      kv.set(
        key,
        JSON.stringify({
          handle,
          at: Date.now(),
          due,
          etag: success ? candidate : etag,
          failures: success ? 0 : failures,
        }),
      );
    },
  };
}
