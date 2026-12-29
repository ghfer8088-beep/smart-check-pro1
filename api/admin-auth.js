// Vercel Serverless Admin Authentication Endpoint
import crypto from 'crypto';

const SALT = process.env.ADMIN_AUTH_SALT || 'SCP_ADMIN_SALT_2026:';
const EXPECTED_HASH = process.env.ADMIN_PASSWORD_HASH || 'd710ca9ea77b27ff84a9c359082d9ff86d7a868d3028b93c4fb27df0554a0b2f';
const SESSION_SECRET = process.env.ADMIN_SESSION_SECRET || crypto.randomBytes(32).toString('hex');

export default async function handler(req, res) {
    if (req.method !== 'POST') {
        return res.status(405).json({ ok: false, error: 'Method Not Allowed' });
    }
    const { password } = req.body || {};
    if (!password || typeof password !== 'string') {
        return res.status(400).json({ ok: false, error: 'Password required' });
    }
    const hash = crypto.createHash('sha256').update(SALT + password).digest('hex');
    const a = Buffer.from(hash, 'utf8');
    const b = Buffer.from(EXPECTED_HASH, 'utf8');
    const valid = a.length === b.length && crypto.timingSafeEqual(a, b);
    if (!valid) {
        return res.status(401).json({ ok: false, error: 'Invalid credentials' });
    }
    const exp = Date.now() + 4 * 60 * 60 * 1000;
    const sig = crypto.createHmac('sha256', SESSION_SECRET).update(`admin:${exp}`).digest('hex');
    return res.status(200).json({ ok: true, exp, token: `${exp}.${sig}` });
}
