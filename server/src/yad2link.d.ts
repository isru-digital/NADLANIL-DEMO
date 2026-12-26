export declare const YAD2_HOSTS: string[]
export declare const YAD2_MAX_URL: number
export declare function cleanUnseen(s: unknown): string
export type Yad2LinkCode = 'empty' | 'long' | 'shape' | 'https' | 'host' | 'list' | 'short'
export type Yad2Link = { ok: true; url: string; source: 'yad2'; externalId: string; short: boolean } | { ok: false; code: Yad2LinkCode; error: string }
export declare function readYad2Link(raw: unknown): Yad2Link
