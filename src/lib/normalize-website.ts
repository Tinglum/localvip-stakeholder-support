/**
 * Accept what people actually type for a website (#281): "fathersclub.org",
 * "www.fathersclub.org" or a full URL. Adds https:// when no scheme is given;
 * returns null for an empty value.
 */
export function normalizeWebsite(value: string | null | undefined): string | null {
  const v = (value ?? '').trim()
  if (!v) return null
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(v)) return v
  return `https://${v.replace(/^\/+/, '')}`
}
