import path from 'node:path';

function stripTrailingSlash(url) {
  return String(url || '').trim().replace(/\/+$/, '');
}

const absUrl = stripTrailingSlash(process.env.ABS_URL || '');
const absPublicUrl = stripTrailingSlash(process.env.ABS_PUBLIC_URL || absUrl);

export const config = {
  port: Number(process.env.PORT || 13379),
  host: process.env.HOST || '0.0.0.0',
  absUrl,
  absPublicUrl,
  absUrlFromEnv: Boolean(absUrl),
  dataDir: path.resolve(process.env.DATA_DIR || './data'),
  cookieSecure: process.env.COOKIE_SECURE === 'true',
  sessionTtlDays: Number(process.env.SESSION_TTL_DAYS || 30),
  mockAbs: process.env.MOCK_ABS === 'true',
  appTitle: process.env.APP_TITLE || 'ABS Companion'
};
