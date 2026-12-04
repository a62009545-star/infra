import { parseWorkbook } from './excel';

self.onmessage = (e: MessageEvent<{ id: string; buf: ArrayBuffer }>) => {
  try {
    const sheets = parseWorkbook(e.data.buf);
    (self as unknown as Worker).postMessage({ id: e.data.id, sheets });
  } catch (err) {
    (self as unknown as Worker).postMessage({ id: e.data.id, error: err instanceof Error ? err.message : String(err) });
  }
};
