export const FORMAT_EMAIL_SIMPLE = /^[^\s@<>"'(),;:\\]{1,64}@[a-z0-9-]+(\.[a-z0-9-]+)+$/;
export const nettoyerEmail = (v: unknown): string | undefined => (typeof v === 'string' && v.length <= 254 ? v.trim().toLowerCase() || undefined : undefined);
export const nettoyerPrenom = (v: unknown): string | undefined => { const p = typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f]/g, '').replace(/\s+/g, ' ').trim() : ''; return p && p.length <= 40 ? p : undefined; };
