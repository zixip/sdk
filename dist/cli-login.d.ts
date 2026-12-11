import type { FetchLike } from './http.ts';
export interface SignInTokens {
    access: string;
    refresh: string;
    /** Milliseconds since the epoch when the access token stops working. */
    expiresAt: number;
}
/** A sign-in that didn't finish: said to the person as one line. */
export declare class SignInError extends Error {
}
export interface BrowserSignInOptions {
    baseUrl: string;
    fetch: FetchLike;
    /** Opens the sign-in page; the CLI also prints it, for a browser on another computer. */
    openUrl: (url: string) => void;
    out: (text: string) => void;
    /** How long to wait for the person (default 5 minutes). */
    timeoutMs?: number;
}
/** Opens Zixip in the browser, waits for Allow on a loopback address, and trades the code. */
export declare function browserSignIn(options: BrowserSignInOptions): Promise<SignInTokens>;
/** A new pair for a refresh token (the old pair stops working). */
export declare function refreshSignIn(baseUrl: string, fetch: FetchLike, refresh: string): Promise<SignInTokens>;
/** Ends the sign-in on Zixip's side too (RFC 7009); a failure only means it was already gone. */
export declare function revokeSignIn(baseUrl: string, fetch: FetchLike, token: string): Promise<void>;
/** Opens a URL in the default browser, quietly; the URL is printed anyway. */
export declare function openInBrowser(url: string): Promise<void>;
