// Vercel Serverless Proxy for Google Gemini API
// Keeps GEMINI_API_KEY / GEMINI_KEY_POOL strictly on the server (never exposed to browser)
export default async function handler(req, res) {
    if (req.method !== 'POST') {
        return res.status(405).json({ error: 'Method Not Allowed' });
    }

    const poolRaw = process.env.GEMINI_KEY_POOL || process.env.GEMINI_API_KEY || '';
    const keys = poolRaw.split(',').map(k => k.trim()).filter(Boolean);
    if (keys.length === 0) {
        return res.status(503).json({ error: 'Server Gemini API key not configured' });
    }

    const { model = 'gemini-3.1-flash-lite', apiVersion = 'v1beta', payload } = req.body || {};
    if (!payload || typeof payload !== 'object') {
        return res.status(400).json({ error: 'Missing request payload' });
    }

    // Validate model name strictly to prevent SSRF / path traversal
    const safeModel = String(model).replace(/[^a-zA-Z0-9._-]/g, '');
    const safeVer = apiVersion === 'v1' ? 'v1' : 'v1beta';

    for (let i = 0; i < keys.length; i++) {
        const key = keys[i];
        const url = `https://generativelanguage.googleapis.com/${safeVer}/models/${safeModel}:generateContent?key=${encodeURIComponent(key)}`;
        try {
            const upstream = await fetch(url, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload)
            });
            const data = await upstream.json();
            if (upstream.status === 429 && i < keys.length - 1) {
                continue; // Rotate to next server-side key on quota limit
            }
            return res.status(upstream.status).json(data);
        } catch (err) {
            if (i === keys.length - 1) {
                return res.status(502).json({ error: 'Upstream Gemini request failed' });
            }
        }
    }
}
