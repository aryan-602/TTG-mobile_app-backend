const User = require('../models/userModel');

const CMS_ASTROLOGER_URL = 'https://talktoguruji.com/api/get_new_astro';

function toNumber(value) {
    const n = parseFloat(value);
    return Number.isFinite(n) ? n : 0;
}

async function syncAstrologersFromCMS() {
    const resp = await fetch(CMS_ASTROLOGER_URL);
    const body = await resp.json();
    const astrologers = Array.isArray(body?.data) ? body.data : [];

    let synced = 0;
    for (const a of astrologers) {
        const phone = (a.phone || '').replace(/^\+91/, '').replace(/^0/, '').trim();
        if (!phone) continue;

        await User.findOneAndUpdate(
            { cmsAstrologerId: a.id },
            {
                // Only touched by the CMS, never editable in-app — safe to re-sync every time.
                $set: {
                    role: 'guruji',
                    languages: a.languages || '',
                    profilePic: a.profile_img || '',
                    isApproved: a.status === 'true',
                    cmsAstrologerId: a.id,
                },
                // A guruji can edit these themselves in the app once they exist —
                // only seed them from the CMS the first time the record is created,
                // so later syncs don't stomp on their own edits.
                $setOnInsert: {
                    name: a.astrologer_display_name || a.astrologer_name || 'Guruji',
                    email: `guruji.${a.id}@talktoguru.app`,
                    phone,
                    experience: a.experience || '',
                    specializations: a.skills || '',
                    pricePerMin: toNumber(a.chat_price),
                    voiceCallRate: toNumber(a.call_price),
                    videoCallRate: toNumber(a.video_price),
                },
            },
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
