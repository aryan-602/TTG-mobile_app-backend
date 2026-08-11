const User = require('../models/userModel');

const CMS_ASTROLOGER_URL = 'https://talktoguruji.com/api/get_new_astro';

function toNumber(value) {
    const n = parseFloat(value);
    return Number.isFinite(n) ? n : 0;
}

const PRICE_FIELDS = [
    ['pricePerMin', 'chat_price'],
    ['voiceCallRate', 'call_price'],
    ['videoCallRate', 'video_price'],
];

async function syncAstrologersFromCMS() {
    const resp = await fetch(CMS_ASTROLOGER_URL);
    const body = await resp.json();
    const astrologers = Array.isArray(body?.data) ? body.data : [];

    let synced = 0;
    for (const a of astrologers) {
        const phone = (a.phone || '').replace(/^\+91/, '').replace(/^0/, '').trim();
        if (!phone) continue;

        const existing = await User.findOne({ cmsAstrologerId: a.id })
            .select('priceLastEditedBy pricePerMin voiceCallRate videoCallRate');

        const setFields = {
            role: 'guruji',
            languages: a.languages || '',
            profilePic: a.profile_img || '',
            isApproved: a.status === 'true',
            cmsAstrologerId: a.id,
        };

        // Only let the CMS push a price change if the guruji hasn't personally
        // overridden their own rates since the last time the CMS touched them.
        // Every actual change gets logged so it's clear whether the CMS or the
        // guruji themselves last moved a given rate.
        const logEntries = [];
        if (!existing || existing.priceLastEditedBy !== 'guruji') {
            for (const [localField, cmsField] of PRICE_FIELDS) {
                const newValue = toNumber(a[cmsField]);
                if (existing && existing[localField] !== newValue) {
                    logEntries.push({ field: localField, oldValue: existing[localField], newValue, source: 'cms', timestamp: new Date() });
                }
                setFields[localField] = newValue;
            }
            setFields.priceLastEditedBy = 'cms';
        }

        const updateDoc = { $set: setFields };
        if (logEntries.length > 0) {
            updateDoc.$push = { priceChangeLog: { $each: logEntries, $slice: -20 } };
        }
        // A guruji can edit name/experience/specializations themselves in the app
        // once they exist — only seed them from the CMS the first time the record
        // is created, so later syncs don't stomp on their own edits.
        updateDoc.$setOnInsert = {
            name: a.astrologer_display_name || a.astrologer_name || 'Guruji',
            email: `guruji.${a.id}@talktoguru.app`,
            phone,
            experience: a.experience || '',
            specializations: a.skills || '',
        };

        await User.findOneAndUpdate(
            { cmsAstrologerId: a.id },
            updateDoc,
            { upsert: true, setDefaultsOnInsert: true }
        );
        synced++;
    }

    // Anything previously synced from the CMS that no longer appears in this fetch
    // (deleted on the CMS side) should stop showing up in the app's guruji list.
    const currentIds = astrologers.map(a => a.id);
    const { modifiedCount: removed } = await User.updateMany(
        { role: 'guruji', cmsAstrologerId: { $ne: null, $nin: currentIds } },
        { $set: { isApproved: false } }
    );

    console.log(`🔄 CMS astrologer sync: ${synced}/${astrologers.length} records synced, ${removed} removed`);
    return synced;
}

module.exports = { syncAstrologersFromCMS };
