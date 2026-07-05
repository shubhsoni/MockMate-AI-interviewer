/** Shared line-oriented stream readers for SSE and NDJSON responses. */

export async function readLines(res: Response, onLine: (line: string) => void): Promise<void> {
  if (!res.body) return;
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buf = '';
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buf += decoder.decode(value, { stream: true });
    let idx: number;
    while ((idx = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, idx).replace(/\r$/, '');
      buf = buf.slice(idx + 1);
      if (line.trim()) onLine(line);
    }
  }
  buf += decoder.decode();
  if (buf.trim()) onLine(buf.trim());
}

/** Calls onData with each SSE `data:` payload, skipping `[DONE]` sentinels. */
export async function streamSse(res: Response, onData: (data: string) => void): Promise<void> {
  await readLines(res, (line) => {
    if (!line.startsWith('data:')) return;
    const data = line.slice(5).trim();
    if (data && data !== '[DONE]') onData(data);
  });
}

/** Calls onJson with each parsed NDJSON line (invalid lines are skipped). */
export async function streamNdjson(res: Response, onJson: (obj: unknown) => void): Promise<void> {
  await readLines(res, (line) => {
    let obj: unknown;
    try {
      obj = JSON.parse(line);
    } catch {
      return;
    }
    onJson(obj);
  });
}
