const mongoose = require('mongoose');

const userSchema = new mongoose.Schema({
    name: { type: String, required: true },
    email: { type: String, required: true, unique: true },
    phone: { type: String, default: '' },
    password: { type: String, required: false },
    walletBalance: { type: Number, default: 0 },
    role: { type: String, enum: ['user', 'guruji'], default: 'user' },
    // Guruji-specific fields
    experience: { type: String, default: '' },
    specializations: { type: String, default: '' },
    languages: { type: String, default: '' },
    profilePic: { type: String, default: '' },
    pricePerMin: { type: Number, default: 0 },
    voiceCallRate: { type: Number, default: 20 },
    videoCallRate: { type: Number, default: 50 },
    isFree: { type: Boolean, default: false },
    isOnline: { type: Boolean, default: false },
    acceptCalls: { type: Boolean, default: true },
    acceptChats: { type: Boolean, default: true },
    acceptVideo: { type: Boolean, default: true },
    rating: { type: Number, default: 0 },
    totalConsultations: { type: Number, default: 0 },
    fcmToken: { type: String, default: '' },
    createdAt: { type: Date, default: Date.now },
    // CMS sync fields (guruji profiles approved on talktoguruji.com's astrologer CMS)
    cmsAstrologerId: { type: Number, default: null },
    isApproved: { type: Boolean, default: true },
    // Tracks who last changed pricePerMin/voiceCallRate/videoCallRate, so the CMS
    // sync knows whether it's safe to push a price update or whether the guruji's
    // own edit should take priority. priceChangeLog is a capped audit trail both
    // sides can be shown so it's clear where a rate change actually came from.
    priceLastEditedBy: { type: String, enum: ['cms', 'guruji'], default: 'cms' },
    priceChangeLog: [{
        field: String,
        oldValue: Number,
        newValue: Number,
        source: { type: String, enum: ['cms', 'guruji'] },
        timestamp: { type: Date, default: Date.now },
    }],
    // Profile edits (name/experience/specializations) a guruji submits from
    // the app are held here pending Admin approval instead of applying
    // immediately. Cleared once approved or rejected.
    pendingProfileChange: {
        name: String,
        experience: String,
        specializations: String,
        submittedAt: Date,
        token: String,
    },
});

module.exports = mongoose.model('User', userSchema);
