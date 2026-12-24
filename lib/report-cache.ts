// Only cache immutable database projections, never sessions, user objects or
// rendered reports. Every lookup checks the live row version before reuse.
type Entry = { version: string; body: string };
export class ReportCache {
  private entries = new Map<string, { version: string; body: Buffer }>();
  private inFlight = new Map<string, Promise<Entry | undefined>>();
  private bytes = 0;

  constructor(private readonly limit = 48 * 1024 * 1024) {}

  async read(
    key: string,
    version: string,
    load: () => Promise<Entry | undefined>,
  ) {
    const hit = this.entries.get(key);
    if (hit?.version === version) {
      this.entries.delete(key);
      this.entries.set(key, hit);
      return hit.body.toString("utf8");
    }
    const action = JSON.stringify([key, version]);
    const pending = this.inFlight.get(action);
    if (pending) return (await pending)?.body;
    const task = load();
    this.inFlight.set(action, task);
    try {
      const next = await task;
      if (!next) return;
      // An update can race the version probe. Label only with the version
      // returned by the SELECT that supplied the body.
      const size = Buffer.byteLength(next.body);
      if (size <= this.limit) {
        this.drop(key);
        while (this.bytes + size > this.limit)
          this.drop(this.entries.keys().next().value!);
        this.entries.set(key, {
          version: next.version,
          body: Buffer.from(next.body),
        });
        this.bytes += size;
      }
      return next.body;
    } finally {
      this.inFlight.delete(action);
    }
  }

  private drop(key: string) {
    const old = this.entries.get(key);
    if (old) this.bytes -= old.body.length;
    this.entries.delete(key);
  }
}
