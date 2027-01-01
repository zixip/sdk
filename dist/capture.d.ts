import type { HttpClient, RequestOptions } from './http.ts';
import type { CaptureInput, CaptureResult } from './resources/leads.ts';
/** Public form submission shares the SDK transport without loading inbox or pagination code. */
export declare function captureLead(http: HttpClient, input: CaptureInput, options?: RequestOptions): Promise<CaptureResult>;
