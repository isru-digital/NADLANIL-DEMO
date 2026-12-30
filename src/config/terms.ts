/**
 * Prompt 110: the terms of the site, /terms.
 * TERMS_VERSION names the wording a broker agrees to; the server keeps the same word beside the broker
 * (members.terms_version, with the time of the agreement). It is the server's own constant that is kept
 * (server/src/vip.js); this one is for the page, and a check holds the two equal. When the wording changes, both do.
 * 'v2-...': version 2 of the wording, as the site shows it (version 1: docs/terms-archive/v1-2026-12-29.md).
 * A broker who agreed to version 1 keeps 'v1-...' beside them; nobody is asked to agree again. It is still the legal adviser's draft and waits for a
 * lawyer's approval; that is said in the code only (src/pages/termsText.ts), not on the page.
 */
export const TERMS_VERSION = 'v2-2026-12-30'
/** prompt 112: the day the wording was last changed, as the page writes it under the version (DD.MM.YYYY) */
export const TERMS_UPDATED_AT = '30.12.2026'
export const TERMS_PATH = '/terms'
export const PRIVACY_PATH = '/privacy'
