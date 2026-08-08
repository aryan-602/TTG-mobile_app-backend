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
});

module.exports = mongoose.model('User', userSchema);
