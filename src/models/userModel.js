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
    pricePerMin: { type: Number, default: 0 },
    voiceCallRate: { type: Number, default: 20 },
    videoCallRate: { type: Number, default: 50 },
    isFree: { type: Boolean, default: false },
    isOnline: { type: Boolean, default: false },
    rating: { type: Number, default: 0 },
    totalConsultations: { type: Number, default: 0 },
    fcmToken: { type: String, default: '' },
    createdAt: { type: Date, default: Date.now },
});

module.exports = mongoose.model('User', userSchema);
