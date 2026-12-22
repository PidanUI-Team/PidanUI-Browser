// 内部页面统一走 pidan://<host>/api/*，不依赖 preload，也拿不到 Node 能力

export async function apiGet<T = any>(path: string): Promise<T> {
  const res = await fetch('/api/' + path);
  return (await res.json()) as T;
}

export async function apiPost<T = any>(
  path: string,
  body: Record<string, unknown> = {},
): Promise<T> {
  const res = await fetch('/api/' + path, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body || {}),
  });
  return (await res.json()) as T;
}
