// Vercel Serverless Admin Authentication Endpoint
// Uses PBKDF2-SHA512 (120,000 iterations, per-password random salt) + HttpOnly Secure SameSite=Strict Cookie.
// Zero default passwords or fallback hashes in code.
import crypto from 'crypto';

const COOKIE_NAME = 'scp_admin_session';
const SESSION_TTL_MS = 4 * 60 * 60 * 1000; // 4 hours

function parseCookies(cookieHeader) {
    const out = {};
    if (!cookieHeader) return out;
    cookieHeader.split(';').forEach(part => {
        const idx = part.indexOf('=');
        if (idx > 0) {
            const k = part.slice(0, idx).trim();
            const v = decodeURIComponent(part.slice(idx + 1).trim());
            out[k] = v;
        }
    });
    return out;
}

function getSessionSecret() {
    return process.env.ADMIN_SESSION_SECRET || '';
}

function signToken(exp, secret) {
    const sig = crypto.createHmac('sha256', secret).update(`admin:${exp}`).digest('hex');
    return `${exp}.${sig}`;
}

function verifyToken(token, secret) {
    if (!token || !secret || !token.includes('.')) return false;
    const [expStr, sig] = token.split('.');
    const exp = parseInt(expStr, 10);
    if (!exp || exp <= Date.now() || !sig) return false;
    const expectedSig = crypto.createHmac('sha256', secret).update(`admin:${exp}`).digest('hex');
    const a = Buffer.from(sig, 'utf8');
    const b = Buffer.from(expectedSig, 'utf8');
    return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function verifyPbkdf2Password(inputPassword, storedRecord) {
    if (!inputPassword || !storedRecord) return false;
    const parts = String(storedRecord).split('$');
    if (parts.length !== 4 || parts[0] !== 'pbkdf2') return false;
    const iterations = parseInt(parts[1], 10);
    const salt = parts[2];
    const expectedHex = parts[3];
    if (!iterations || iterations < 10000 || !salt || !expectedHex) return false;
    const derivedHex = crypto.pbkdf2Sync(inputPassword, salt, iterations, 64, 'sha512').toString('hex');
    const a = Buffer.from(derivedHex, 'utf8');
    const b = Buffer.from(expectedHex, 'utf8');
    return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function setSessionCookie(res, token, maxAgeSec) {
    const cookieVal = `${COOKIE_NAME}=${encodeURIComponent(token)}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=${maxAgeSec}`;
    res.setHeader('Set-Cookie', cookieVal);
}

export default async function handler(req, res) {
    res.setHeader('Cache-Control', 'no-store');
    const secret = getSessionSecret();
    const storedPbkdf2 = process.env.ADMIN_PASSWORD_PBKDF2 || '';

    // 1. Check active session
    if (req.method === 'GET') {
        if (!secret || !storedPbkdf2) {
            return res.status(503).json({ ok: false, configured: false, error: 'Admin authentication is not configured on server' });
        }
        const cookies = parseCookies(req.headers.cookie || '');
        const valid = verifyToken(cookies[COOKIE_NAME], secret);
        return res.status(valid ? 200 : 401).json({ ok: valid, configured: true });
    }

    // 2. Logout (clear HttpOnly cookie)
    if (req.method === 'DELETE') {
        setSessionCookie(res, '', 0);
        return res.status(200).json({ ok: true });
    }

    // 3. Login with PBKDF2 verification
    if (req.method !== 'POST') {
        return res.status(405).json({ ok: false, error: 'Method Not Allowed' });
    }

    if (!secret || !storedPbkdf2) {
        return res.status(503).json({
            ok: false,
            configured: false,
            error: 'Admin password is not configured. Set ADMIN_PASSWORD_PBKDF2 and ADMIN_SESSION_SECRET in Vercel.'
        });
    }

    const { password } = req.body || {};
    if (!password || typeof password !== 'string') {
        return res.status(400).json({ ok: false, error: 'Password required' });
    }

    const valid = verifyPbkdf2Password(password, storedPbkdf2);
    if (!valid) {
        return res.status(401).json({ ok: false, error: 'Invalid credentials' });
    }

    const exp = Date.now() + SESSION_TTL_MS;
    const token = signToken(exp, secret);
    setSessionCookie(res, token, Math.floor(SESSION_TTL_MS / 1000));
    return res.status(200).json({ ok: true, exp });
}
