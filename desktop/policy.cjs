const fs = require('node:fs');
const path = require('node:path');
function configuredOrigin() {
  const config = path.join(__dirname, 'server.json');
  const bundled = fs.existsSync(config) ? JSON.parse(fs.readFileSync(config, 'utf8')).origin : undefined;
  const url = new URL(process.env.UDANA_SERVER_ORIGIN || bundled || 'https://udana.example.invalid');
  if (url.protocol !== 'https:' || url.username || url.password || url.pathname !== '/' || url.search || url.hash) {
    throw new Error('Set UDANA_SERVER_ORIGIN to an HTTPS origin without credentials, a path, query or fragment.');
  }
  return url.origin;
}
const ORIGIN = configuredOrigin();
function workUrl(raw, origin = ORIGIN) {
  try {
    const u = new URL(raw);
    if(u.username || u.password)return null;
    return u.origin === origin && !u.username && !u.password ? u.href : null;
  } catch { return null; }
}
function deepLink(raw) {
  try {
    const u = new URL(raw);
    return ['udana:','work-team:'].includes(u.protocol) && u.hostname === 'open' && raw.length < 32768
      ? workUrl(u.searchParams.get('url')) : null;
  } catch { return null; }
}
function externalUrl(raw) {
  try {
    const u = new URL(raw);
    if (u.username || u.password) return null;
    return ['https:', 'http:', 'mailto:'].includes(u.protocol) ? u.href : null;
  } catch { return null; }
}
function safeFilename(name) {
  const cleaned = String(name).replace(/[<>:"/\\|?*\x00-\x1f]/g, '_').replace(/[. ]+$/, '').slice(0,180);
  return !cleaned || /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\.|$)/i.test(cleaned) ? 'udana-download' : cleaned;
}
module.exports = {ORIGIN, workUrl, deepLink, externalUrl, safeFilename};
