/**
 * Types shared across resources. Resource-specific request and response types live next to their
 * resource in `src/resources/*.ts`; everything is re-exported from the package root.
 *
 * Conventions: timestamps are ISO 8601 strings (`2026-12-02T15:04:05.000Z`); ids are UUIDs except
 * user ids (opaque strings). Inputs that take an instant accept a `Date` or an ISO string.
 */
/** Permissions of each key access level (intersected with its creator's current permissions). */
export const KEY_SCOPES = {
    read: ['link:read', 'page:read', 'lead:read', 'analytics:read'],
    write: [
        'link:read',
        'page:read',
        'lead:read',
        'analytics:read',
        'link:write',
        'link:publish',
        'page:write',
        'page:publish',
        'lead:write',
        'lead:capture',
        'integration:manage',
        'crm:manage',
        'mail:broadcast',
    ],
    /** Publishable: only adds leads, so it can sit in a public page. */
    public: ['lead:capture'],
};
export function toIso(value) {
    return value instanceof Date ? value.toISOString() : value;
}
//# sourceMappingURL=types.js.map