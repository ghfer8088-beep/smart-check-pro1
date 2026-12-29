// Vercel Serverless Activation Code Verification Endpoint
import crypto from 'crypto';

function normalizeCodeSeed(raw) {
    const s = String(raw || '').replace(/[\u0660-\u0669]/g, d => String(d.charCodeAt(0) - 0x0660)).trim();
    if (!s) return '';
    const digits = s.replace(/\D/g, '');
    if (digits.length >= 7 && !/[A-Za-z\u0600-\u06FF]/.test(s)) return 'P' + digits.slice(-7);
    return 'N' + s.replace(/[\u064B-\u0652\u0640]/g, '').replace(/[أإآ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه').replace(/\s+/g, ' ').toLowerCase();
}

function computeLegacyCode(seedRaw, tier = 1, serial = 0) {
    const seed = normalizeCodeSeed(seedRaw);
    if (!seed) return '';
    const str = seed + '#' + serial;
    let hash = 5381;
    for (let i = 0; i < str.length; i++) {
        hash = ((hash * 33) ^ str.charCodeAt(i)) & 0x7fffffff;
    }
    const pin = String(1000 + (hash % 9000));
    if (tier === 'humanitarian' || tier === 'hum' || tier === 'H') return 'H' + pin;
    return tier === 10 ? '10' + pin : (tier === 5 ? '5' + pin : pin);
}

export default async function handler(req, res) {
    if (req.method !== 'POST') {
        return res.status(405).json({ ok: false, error: 'Method Not Allowed' });
    }
    const { code, seed, adminToken } = req.body || {};
    const cleanCode = String(code || '').trim().toUpperCase();
    if (!cleanCode) {
        return res.status(400).json({ ok: false, error: 'Code is required' });
    }

    // Check against server-side promo/master codes if configured
    const masterCodes = (process.env.MASTER_PROMO_CODES || '').split(',').map(c => c.trim().toUpperCase()).filter(Boolean);
    if (masterCodes.includes(cleanCode)) {
        return res.status(200).json({ ok: true, tier: 10, type: 'promo' });
    }

    // Verify user-bound code across tiers
    if (seed) {
        for (let serial = 0; serial < 20; serial++) {
            for (const tier of [1, 5, 10, 'humanitarian']) {
                const expected = computeLegacyCode(seed, tier, serial).toUpperCase();
                if (expected && expected === cleanCode) {
                    return res.status(200).json({
                        ok: true,
                        tier: tier === 'humanitarian' ? 'humanitarian' : Number(tier),
                        serial,
                        signature: crypto.createHmac('sha256', process.env.ADMIN_SESSION_SECRET || 'scp_dev').update(cleanCode).digest('hex').slice(0, 16)
                    });
                }
            }
        }
    }

    return res.status(401).json({ ok: false, error: 'Invalid activation code' });
}
