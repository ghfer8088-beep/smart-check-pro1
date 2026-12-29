// Vercel Serverless Notification Proxy (hides private ntfy topic from browser)
export default async function handler(req, res) {
    if (req.method !== 'POST') {
        return res.status(405).json({ ok: false, error: 'Method Not Allowed' });
    }
    const topic = process.env.NTFY_DOCTOR_TOPIC;
    if (!topic) {
        return res.status(503).json({ ok: false, error: 'Notification topic not configured on server' });
    }
    const { title, message, priority = 5, tags = ['bell'], actions } = req.body || {};
    if (!title || !message) {
        return res.status(400).json({ ok: false, error: 'Missing title or message' });
    }
    try {
        const upstream = await fetch('https://ntfy.sh', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json; charset=utf-8' },
            body: JSON.stringify({
                topic,
                title: String(title).slice(0, 160),
                message: String(message).slice(0, 1200),
                priority: Number(priority) || 5,
                tags: Array.isArray(tags) ? tags.slice(0, 6) : ['bell'],
                actions: Array.isArray(actions) ? actions.slice(0, 2) : undefined
            })
        });
        return res.status(upstream.ok ? 200 : 502).json({ ok: upstream.ok });
    } catch (e) {
        return res.status(502).json({ ok: false, error: 'Upstream notification failed' });
    }
}
