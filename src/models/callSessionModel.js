const mongoose = require('mongoose');

const callSessionSchema = new mongoose.Schema({
    userId:      { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    gurujiId:    { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    callType:    { type: String, enum: ['voice', 'video'], required: true },
    durationMins: { type: Number, default: 0 },
    totalCost:   { type: Number, default: 0 },
    ratePerMin:  { type: Number, default: 0 },
    startedAt:   { type: Date, default: Date.now },
    endedAt:     { type: Date, default: null },
});

module.exports = mongoose.model('CallSession', callSessionSchema);
