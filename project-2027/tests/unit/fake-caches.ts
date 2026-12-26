/** Um `caches` de mentira, com o que o app usa, para testar no Node o que roda no navegador. */
type Target = string | URL | { url: string };

const pathOf = (target: Target): string => {
  const url = new URL(typeof target === "object" && "url" in target ? target.url : target, "https://app.teste");
  return url.pathname + url.search;
};

export class FakeCache {
  readonly entries = new Map<string, Response>();
  /** De onde `addAll` busca. */
  constructor(private readonly load: (path: string) => Promise<Response>) {}
  async match(target: Target): Promise<Response | undefined> {
    return this.entries.get(pathOf(target))?.clone();
  }
  async put(target: Target, response: Response): Promise<void> {
    this.entries.set(pathOf(target), response);
  }
  async delete(target: Target): Promise<boolean> {
    return this.entries.delete(pathOf(target));
  }
  async keys(): Promise<Array<{ url: string }>> {
    return [...this.entries.keys()].map((path) => ({ url: `https://app.teste${path}` }));
  }
  async addAll(targets: Target[]): Promise<void> {
    for (const target of targets) this.entries.set(pathOf(target), await this.load(pathOf(target)));
  }
}

export class FakeCaches {
  private readonly named = new Map<string, FakeCache>();
  constructor(private readonly load: (path: string) => Promise<Response> = async (path) => new Response(path)) {}
  async open(name: string): Promise<FakeCache> {
    let cache = this.named.get(name);
    if (!cache) this.named.set(name, (cache = new FakeCache(this.load)));
    return cache;
  }
  async keys(): Promise<string[]> {
    return [...this.named.keys()];
  }
  async delete(name: string): Promise<boolean> {
    return this.named.delete(name);
  }
  async match(target: Target, options?: { cacheName?: string }): Promise<Response | undefined> {
    for (const [name, cache] of this.named) {
      if (options?.cacheName && options.cacheName !== name) continue;
      const hit = await cache.match(target);
      if (hit) return hit;
    }
    return undefined;
  }
  paths(name: string): string[] {
    return [...(this.named.get(name)?.entries.keys() ?? [])].sort();
  }
}
