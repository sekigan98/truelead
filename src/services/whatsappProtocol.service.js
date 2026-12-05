// Use the actual WhatsApp Web revision instead of assuming a GitHub manifest is current.
export function parseProtocolVersion(value) {
  const raw = typeof value === 'string' ? value.trim() : '';
  if (!Array.isArray(value) && !/^2\.3000\.\d+$/.test(raw)) return null;
  const parts = Array.isArray(value) ? value : raw.split('.').map(Number);
  if (parts.length !== 3 || parts[0] !== 2 || parts[1] !== 3000 || !Number.isSafeInteger(parts[2]) || parts[2] <= 0 || parts[2] > 4294967295) return null;
  return [...parts];
}
export function extractWebVersion(body) {
  const revision = String(body).match(/\\?"client_revision\\?":\s*(\d+)/)?.[1];
  return revision ? parseProtocolVersion([2, 3000, Number(revision)]) : null;
}
export async function resolveProtocolVersion({ override = '', fetchWeb = globalThis.fetch, fetchManifest } = {}) {
  if (override.trim()) {
    const version = parseProtocolVersion(override);
    if (!version) throw Object.assign(new Error('WHATSAPP_WEB_VERSION inválida; usá 2.3000.revisión.'), { permanent: true });
    return { version, source: 'configured' };
  }
  let webError;
  try {
    const response = await fetchWeb('https://web.whatsapp.com/sw.js', { signal: AbortSignal.timeout(8000), cache: 'no-store' });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const version = extractWebVersion(await response.text());
    if (!version) throw new Error('client_revision no disponible');
    return { version, source: 'WhatsApp Web' };
  } catch (err) { webError = err.message; }
  try {
    const result = await fetchManifest?.({ timeout: 8000 });
    const version = result?.isLatest ? parseProtocolVersion(result.version) : null;
    if (version) return { version, source: 'Baileys manifest (no verificado)', webError };
  } catch {}
  // Fail visibly rather than looping indefinitely on a stale bundled revision.
  throw new Error(`No se pudo obtener la versión del protocolo de WhatsApp (${webError || 'sin respuesta'}).`);
}
export function reconnectDelay(attempt, initial = 5000) {
  return Math.min(300000, Math.max(initial, 1000) * 2 ** Math.min(8, Math.max(0, attempt - 1)));
}
