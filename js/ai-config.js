// ==========================================================================
// إعدادات وتكوين مفتاح الذكاء الاصطناعي (Gemini AI Configuration)
// «وداعاً للألم» للكايروبراكتيك
// ==========================================================================

const WADA3AN_AI_CONFIG = {
    STORAGE_KEY: 'wada3an_gemini_api_key',
    CANDIDATE_MODELS: [
        'gemini-3.1-flash-lite',
        'gemini-3.5-flash-lite',
        'gemini-3-flash-preview',
        'gemini-flash-lite-latest',
        'gemini-3.8-flash',
        'gemini-3.7-flash',
        'gemini-3.6-flash',
        'gemini-3.5-flash'
    ],
    DEFAULT_MODEL: 'gemini-3.1-flash-lite',

    BASE_URL: 'https://generativelanguage.googleapis.com/',
    PROXY_URL: '/api/gemini',

    // المفتاح محفوظ سراً في السيرفر (/api/gemini) ولا يُكشف في المتصفح
    DEFAULT_API_KEY: '',
    KEY_POOL: [],
    _currentPoolIndex: 0,
    _exhaustedKeys: new Map(),

    isProxyAvailable: function() {
        return typeof window !== 'undefined' && window.location && /^https?:/i.test(window.location.protocol) && Boolean(window.location.hostname);
    },

    isValidApiKey: function(key) {
        if (!key || typeof key !== 'string') return false;
        const clean = key.trim();
        if (clean === '__SERVER_PROXY__') return true;
        return (clean.startsWith('AIzaSy') || clean.startsWith('AQ.Ab8') || clean.startsWith('AQ.')) && clean.length >= 35;
    },

    // الحصول على المفاتيح (الخادم الوسيط أولاً، أو أي مفتاح محلي مضاف يدوياً)
    getPoolKeys: function() {
        const pool = [];
        if (this.isProxyAvailable()) {
            pool.push('__SERVER_PROXY__');
        }
        try {
            const extraKeys = JSON.parse(localStorage.getItem('wada3an_gemini_api_keys_pool') || '[]');
            if (Array.isArray(extraKeys)) {
                extraKeys.forEach(k => {
                    if (k && typeof k === 'string' && k.length >= 25 && !pool.includes(k.trim())) {
                        pool.push(k.trim());
                    }
                });
            }
        } catch (e) {}
        return pool;
    },

    // تنظيف وحذف أي مخلفات قديمة لـ ElevenLabs
    purgeLegacyVoiceProviders: function() {
        try {
            localStorage.removeItem('wada3an_elevenlabs_api_key');
            localStorage.removeItem('wada3an_elevenlabs_voice_id');
            localStorage.removeItem('wada3an_voice_provider');
            const actModel = localStorage.getItem('wada3an_active_ai_model');
            if (actModel && (actModel.includes('2.5') || actModel.includes('1.5') || actModel.includes('gemini-pro'))) {
                localStorage.removeItem('wada3an_active_ai_model');
            }
            if (!localStorage.getItem('wada3an_gemini_voice_name')) {
                localStorage.setItem('wada3an_gemini_voice_name', 'Aoede');
            }
            if (!localStorage.getItem('wada3an_voice_rotation_mode')) {
                localStorage.setItem('wada3an_voice_rotation_mode', 'random');
            }
        } catch (e) {}
        // استعادة سجل المفاتيح المستنفدة من الجلسة السابقة لتسريع بدء التشغيل
        this.loadExhaustedKeysFromStorage();
    },


    // تحميل المفاتيح المستنفدة من localStorage (تستمر عبر إعادة تحميل الصفحة)
    loadExhaustedKeysFromStorage: function() {
        try {
            const saved = JSON.parse(localStorage.getItem('wada3an_exhausted_keys') || '{}');
            const now = Date.now();
            Object.entries(saved).forEach(([k, t]) => {
                if (t > now) this._exhaustedKeys.set(k, t);
            });
            // بعد تحميل السجل، اضبط _currentPoolIndex على أول مفتاح غير مستنفد
            const pool = this.getPoolKeys();
            for (let i = 0; i < pool.length; i++) {
                const cd = this._exhaustedKeys.get(pool[i]);
                if (!cd || now > cd) {
                    this._currentPoolIndex = i;
                    break;
                }
            }
        } catch (e) {}
    },



    // استرجاع المفتاح النشط مع التوزيع المتوازن الذكي (Session Load Balancing) وتخطي المفاتيح المستنفدة
    getApiKey: function() {
        try {
            const now = Date.now();
            const localKey = (localStorage.getItem(this.STORAGE_KEY) || '').trim();
            if (this.isValidApiKey(localKey)) {
                const coolDown = this._exhaustedKeys.get(localKey);
                if (!coolDown || now > coolDown) {
                    return localKey;
                }
            }

            const pool = this.getPoolKeys().filter(k => this.isValidApiKey(k));
            if (pool.length === 0) return '';

            // توزيع عشوائي متوازن للجلسة الحالية لتفادي استخدام جميع الزوار لنفس المفتاح (Load Balancing)
            let sessionIdx = sessionStorage.getItem('wada3an_session_key_idx');
            if (sessionIdx === null) {
                sessionIdx = Math.floor(Math.random() * pool.length);
                sessionStorage.setItem('wada3an_session_key_idx', sessionIdx.toString());
            } else {
                sessionIdx = parseInt(sessionIdx, 10);
                if (isNaN(sessionIdx) || sessionIdx < 0 || sessionIdx >= pool.length) {
                    sessionIdx = Math.floor(Math.random() * pool.length);
                    sessionStorage.setItem('wada3an_session_key_idx', sessionIdx.toString());
                }
            }

            for (let i = 0; i < pool.length; i++) {
                const idx = (sessionIdx + i) % pool.length;
                const candidate = pool[idx];
                const coolDownUntil = this._exhaustedKeys.get(candidate);
                if (!coolDownUntil || now > coolDownUntil) {
                    this._currentPoolIndex = idx;
                    sessionStorage.setItem('wada3an_session_key_idx', idx.toString());
                    return candidate;
                }
            }
            return '';
        } catch (e) {
            return '';
        }
    },

    // تبديل تلقائي للمفتاح التالي في الحوض عند حدوث خطأ 429 (استنفاد الحصة)
    rotateKey: function(failedKey) {
        if (failedKey) {
            const coolUntil = Date.now() + 3600000;
            this._exhaustedKeys.set(failedKey, coolUntil);
            try {
                // إذا كان المفتاح الفاشل مخزناً في التخزين المحلي، يتم حذفه فوراً لعدم إعاقة المستخدم
                const curLocal = (localStorage.getItem(this.STORAGE_KEY) || '').trim();
                if (curLocal === failedKey) {
                    localStorage.removeItem(this.STORAGE_KEY);
                }
                const toSave = {};
                this._exhaustedKeys.forEach((v, k) => { toSave[k] = v; });
                localStorage.setItem('wada3an_exhausted_keys', JSON.stringify(toSave));
            } catch (e) {}

            // تحريك مؤشر الجلسة للمفتاح التالي فوراً
            try {
                const pool = this.getPoolKeys().filter(k => this.isValidApiKey(k));
                if (pool.length > 0) {
                    let cur = parseInt(sessionStorage.getItem('wada3an_session_key_idx') || '0', 10);
                    const next = (cur + 1) % pool.length;
                    sessionStorage.setItem('wada3an_session_key_idx', next.toString());
                    this._currentPoolIndex = next;
                    console.log(`🔄 تم تدوير المفتاح السحابي إلى المفتاح رقم [${next + 1} من ${pool.length}]`);
                }
            } catch(e) {}
        }
    },

    // التحقق من صحة الاتصال بمفتاح معين
    testConnection: async function(customKey) {
        const keyToTest = customKey || this.getApiKey();
        if (!this.isValidApiKey(keyToTest)) {
            return { success: false, message: 'مفتاح غير صالح أو الخادم غير متصل.' };
        }
        try {
            const testModel = this.DEFAULT_MODEL || 'gemini-3.1-flash-lite';
            const res = await this.fetchGemini(testModel, { contents: [{ parts: [{ text: 'اختبار' }] }] }, 'v1beta', null, keyToTest);
            if (res.ok) {
                return { success: true, message: 'تم الاتصال بنجاح بمحرك Google Gemini عبر الخادم الآمن!' };
            }
            return { success: false, message: `فشل الاتصال: كود الخطأ (${res.status})` };
        } catch (e) {
            return { success: false, message: `خطأ اتصال: ${e.message}` };
        }
    },

    fetchGemini: async function(model, payload, apiVersion = 'v1beta', signal = null, explicitKey = '') {
        const selectedModel = model || this.DEFAULT_MODEL;
        const apiVer = apiVersion || 'v1beta';
        const key = explicitKey || this.getApiKey();
        if (key === '__SERVER_PROXY__' || (!key && this.isProxyAvailable())) {
            return fetch(this.PROXY_URL || '/api/gemini', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ model: selectedModel, apiVersion: apiVer, payload }),
                signal: signal || undefined
            });
        }
        const url = `${this.BASE_URL}${apiVer}/models/${selectedModel}:generateContent?key=${encodeURIComponent(key)}`;
        return fetch(url, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
            signal: signal || undefined
        });
    },

    // حفظ المفتاح في التخزين المحلي الآمن
    setApiKey: function(key) {
        try {
            if (!key || !this.isValidApiKey(key)) {
                localStorage.removeItem(this.STORAGE_KEY);
            } else {
                localStorage.setItem(this.STORAGE_KEY, key.trim());
            }
            return true;
        } catch (e) {
            console.error('Error saving Gemini API key:', e);
            return false;
        }
    },

    // التحقق هل المفتاح موجود ومفعل
    isConfigured: function() {
        const key = this.getApiKey();
        return this.isValidApiKey(key);
    },

    // تكوين رابط الطلب للنموذج والإصدار
    getApiUrl: function(model, version) {
        const selectedModel = model || this.DEFAULT_MODEL;
        const apiVer = version || 'v1beta';
        const key = this.getApiKey();
        return `${this.BASE_URL}${apiVer}/models/${selectedModel}:generateContent?key=${key}`;
    }
};

if (typeof window !== 'undefined') {
    window.WADA3AN_AI_CONFIG = WADA3AN_AI_CONFIG;
    WADA3AN_AI_CONFIG.purgeLegacyVoiceProviders();
}
