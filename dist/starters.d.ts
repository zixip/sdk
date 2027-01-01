/** Standalone files for a hosted site or a private team tool. No build or embedded key. */
import type { SiteVisibility } from './resources/sites.ts';
interface StarterFile {
    path: string;
    content: string;
}
/** The files of an internal tool, to deploy as they are (filling `{{…}}`) and build on. */
export declare const INTERNAL_TOOL_FILES: readonly StarterFile[];
export interface StarterOptions {
    kind: 'site' | 'tool';
    /** The business or tool name displayed on the page. */
    name?: string;
    lang?: 'en' | 'es';
    /** Explicitly request CRM changes for a private team tool. Read-only by default. */
    editable?: boolean;
}
/** Ready to pass to `sites.publish` with a name and slug, or save each file to a new folder. */
export declare function siteStarter({ kind, name, lang, editable }: StarterOptions): {
    files: StarterFile[];
    visibility: SiteVisibility;
    access: ('lead:read' | 'lead:write')[];
    createOnly: true;
};
export {};
