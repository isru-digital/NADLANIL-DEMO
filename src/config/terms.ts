/**
 * Prompt 110: the terms of the site, /terms.
 * TERMS_VERSION names the wording a broker agrees to; the server keeps the same word beside the broker
 * (members.terms_version, with the time of the agreement). It is the server's own constant that is kept
 * (server/src/vip.js); this one is for the page, and a check holds the two equal. When the wording changes, both do.
 * 'v1-...': version 1 of the wording, as the site shows it. It is still the legal adviser's draft and waits for a
 * lawyer's approval; that is said in the code only (src/pages/termsText.ts), not on the page.
 */
export const TERMS_VERSION = 'v1-2026-12-29'
export const TERMS_PATH = '/terms'
export const PRIVACY_PATH = '/privacy'
