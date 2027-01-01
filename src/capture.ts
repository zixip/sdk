import type { HttpClient, RequestOptions } from './http.ts';
import type { CaptureInput, CaptureResult } from './resources/leads.ts';

/** Public form submission shares the SDK transport without loading inbox or pagination code. */
export async function captureLead(
  http: HttpClient,
  input: CaptureInput,
  options?: RequestOptions,
): Promise<CaptureResult> {
  const { files = [], ...rest } = input;
  // With files: multipart, the rest as JSON in `payload` and one `file:{label}` part per file.
  let send: { body: CaptureInput } | { rawBody: FormData } = { body: rest };
  if (files.length > 0) {
    const form = new FormData();
    form.set('payload', JSON.stringify(rest));
    for (const f of files) {
      const name =
        f.name ?? ('name' in f.file && typeof f.file.name === 'string' ? f.file.name : 'file');
      form.append(`file:${f.label}`, f.file, name);
    }
    send = { rawBody: form };
  }
  const res = await http.request<{ capture: CaptureResult }>(
    { method: 'POST', path: '/capture', ...send },
    options,
  );
  return res.capture;
}
