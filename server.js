// require('dotenv').config();
// const express = require('express');
// const http = require('http');
// const cors = require('cors');
// const helmet = require('helmet');
// const morgan = require('morgan');
// const { Server } = require('socket.io');

// const connectDB = require('./src/config/db');

// // Initialize Express
// const app = express();
// const server = http.createServer(app);

// // Connect to Database
// connectDB();

// // Middlewares
// app.use(helmet());
// app.use(cors());
// app.use(express.json());
// app.use(morgan('dev'));

// // Initialize Socket.io
// const io = new Server(server, {
//     cors: {
//         origin: '*', // For mobile apps, adjust accordingly
//         methods: ['GET', 'POST']
//     }
// });

// // Import Socket Logic
// const chatSocket = require('./src/sockets/chatSocket');
// chatSocket(io);

// // Import Routes
// const paymentRoutes = require('./src/routes/paymentRoutes');
// app.use('/api/payments', paymentRoutes);

// // Basic Route
// app.get('/', (req, res) => {
//     res.send('Talk to Guruji API is running...');
// });

// // const User = require('./src/models/userModel');
// // app.get('/api/test/balance/:userId', async (req, res) => {
//     const User = require('./src/models/userModel');

// // ✅ Get all Gurujis
// app.get('/api/gurujis', async (req, res) => {
//     try {
//         const gurujis = await User.find({ role: 'guruji' })
//             .select('_id name experience specializations pricePerMin isFree isOnline rating totalConsultations')
//             .sort({ rating: -1 });
//         res.json({ success: true, gurujis });
//     } catch (e) {
//         res.status(500).json({ success: false, error: e.message });
//     }
// });

// // ✅ Update Guruji online status
// app.post('/api/gurujis/:gurujiId/status', async (req, res) => {
//     try {
//         const { isOnline } = req.body;
//         await User.findByIdAndUpdate(req.params.gurujiId, { isOnline });
//         res.json({ success: true });
//     } catch (e) {
//         res.status(500).json({ success: false, error: e.message });
//     }
// });

//     try {
//         const user = await User.findById(req.params.userId);
//         if (!user) return res.json({ error: 'User not found' });
//         res.json({ name: user.name, walletBalance: user.walletBalance });
//     } catch (e) {
//         res.json({ error: e.message });
//     }
// });

// // Start Server
// const PORT = process.env.PORT || 5000;
// server.listen(PORT, '0.0.0.0', () => {
//     console.log(`Server running in ${process.env.NODE_ENV} mode on port ${PORT}`);
// });


require('dotenv').config();
const express = require('express');
const http = require('http');
const cors = require('cors');
const helmet = require('helmet');
const morgan = require('morgan');
const { Server } = require('socket.io');
const multer = require('multer');
const nodePath = require('path');
const fs = require('fs');
const crypto = require('crypto');

// Ensure uploads directory exists
const uploadsDir = nodePath.join(__dirname, 'uploads');
if (!fs.existsSync(uploadsDir)) fs.mkdirSync(uploadsDir, { recursive: true });

const _multerStorage = multer.diskStorage({
    destination: (req, file, cb) => cb(null, uploadsDir),
    filename: (req, file, cb) => {
        const ext = nodePath.extname(file.originalname);
        cb(null, `${Date.now()}-${Math.random().toString(36).substr(2, 9)}${ext}`);
    },
});
const upload = multer({
    storage: _multerStorage,
    limits: { fileSize: 150 * 1024 * 1024 },
});

const connectDB = require('./src/config/db');

const app = express();
const server = http.createServer(app);

connectDB();

app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));
app.use(cors());
app.use(express.json());
app.use(morgan('dev'));
app.use('/uploads', express.static(uploadsDir));

const io = new Server(server, {
    cors: { origin: '*', methods: ['GET', 'POST'] }
});

// Firebase Admin — supports FIREBASE_SERVICE_ACCOUNT env var (Render) or local file
let admin = null;
try {
    admin = require('firebase-admin');
    const serviceAccount = process.env.FIREBASE_SERVICE_ACCOUNT
        ? JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT)
        : require('./firebase-service-account.json');
    admin.initializeApp({ credential: admin.credential.cert(serviceAccount) });
    console.log('✅ Firebase Admin initialized');
} catch (e) {
    admin = null;
    console.warn('⚠️  Firebase Admin not initialized:', e.message);
}

const chatSocket = require('./src/sockets/chatSocket');
chatSocket(io, admin);

const paymentRoutes = require('./src/routes/paymentRoutes');
app.use('/api/payments', paymentRoutes);

const User = require('./src/models/userModel');

app.get('/', (req, res) => {
    res.send('Talk to Guruji API is running...');
});

// ✅ Login by phone number — returns userId, name, role
app.post('/api/auth/login', async (req, res) => {
    try {
        const { phone, role } = req.body;
        if (!phone) return res.status(400).json({ success: false, error: 'Phone number required' });

        const query = { phone };
        if (role) query.role = role;

        const user = await User.findOne(query).select('_id name role');
        if (!user) {
            return res.status(404).json({ success: false, error: 'No account found for this number. Please contact support.' });
        }

        res.json({ success: true, userId: user._id.toString(), name: user.name, role: user.role });
    } catch (e) {
        res.status(500).json({ success: false, error: e.message });
    }
});

// ✅ Get all Gurujis
app.get('/api/gurujis', async (req, res) => {
    try {
        const gurujis = await User.find({ role: 'guruji', isApproved: { $ne: false } })
            .select('_id name experience specializations languages profilePic pricePerMin voiceCallRate videoCallRate isFree isOnline acceptCalls acceptChats acceptVideo rating totalConsultations')
            .sort({ rating: -1 });
        res.json({ success: true, gurujis });
    } catch (e) {
        res.status(500).json({ success: false, error: e.message });
    }
});

// ✅ Get user profile
app.get('/api/user/:userId', async (req, res) => {
    try {
        const user = await User.findById(req.params.userId)
            .select('name email walletBalance');
        res.json({ success: true, user });
    } catch (e) {
        res.status(500).json({ success: false, error: e.message });
    }
});

// ✅ Update user profile
app.put('/api/user/:userId', async (req, res) => {
    try {
        const { name, email } = req.body;
        const user = await User.findByIdAndUpdate(
            req.params.userId,
            { name, email },
            { new: true }
        );
        res.json({ success: true, user });
    } catch (e) {
        res.status(500).json({ success: false, error: e.message });
    }
});

// ✅ Update Guruji profile
app.put('/api/guruji/:gurujiId', async (req, res) => {
    try {
        const { name, experience, specializations } = req.body;
        // Pricing authority is Admin-only (CMS) now — ignore any price fields
        // an app client sends, even from an old/modified build, rather than
        // trusting the disabled UI fields alone.
        const pricePerMin = undefined, voiceCallRate = undefined, videoCallRate = undefined;
        const update = {};

        // Log any actual price change and mark the guruji as the source, so the
        // CMS sync won't silently overwrite it on the next run.
        const priceFields = [
            ['pricePerMin', pricePerMin],
            ['voiceCallRate', voiceCallRate],
            ['videoCallRate', videoCallRate],
        ];
        const before = await User.findById(req.params.gurujiId).select('name experience specializations pricePerMin voiceCallRate videoCallRate cmsAstrologerId email');
        const logEntries = [];
        if (before) {
            for (const [field, newValue] of priceFields) {
                if (newValue !== undefined && Number(newValue) !== before[field]) {
                    logEntries.push({ field, oldValue: before[field], newValue: Number(newValue), source: 'guruji', timestamp: new Date() });
                }
            }
        }
        if (logEntries.length > 0) {
            update.priceLastEditedBy = 'guruji';
            update.$push = { priceChangeLog: { $each: logEntries, $slice: -20 } };

            // Push the change back to the CMS too, so its own record doesn't go
            // stale. Fire-and-forget: a slow/unreachable CMS must never delay or
            // break the guruji's own profile save.
            if (before.cmsAstrologerId) {
                const cmsPayload = { _source: 'app' };
                if (pricePerMin !== undefined) cmsPayload.chat_price = Number(pricePerMin);
                if (voiceCallRate !== undefined) cmsPayload.call_price = Number(voiceCallRate);
                if (videoCallRate !== undefined) cmsPayload.video_price = Number(videoCallRate);
                fetch(`https://talktoguruji.com/api/update_new_astro/${before.cmsAstrologerId}`, {
                    method: 'PUT',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify(cmsPayload),
                }).catch(err => console.error('CMS reverse price-sync failed:', err.message));
            }
        }

        // Profile fields (name/experience/specializations) go through Admin
        // approval instead of applying immediately. Held as a pending change
        // on the guruji's own record; Admin approves/rejects via an emailed
        // link, which calls the endpoints below.
        let pendingSubmitted = false;
        if (before) {
            const proposed = {};
            if (name !== undefined && name !== before.name) proposed.name = name;
            if (experience !== undefined && experience !== before.experience) proposed.experience = experience;
            if (specializations !== undefined && specializations !== before.specializations) proposed.specializations = specializations;

            if (Object.keys(proposed).length > 0) {
                const token = crypto.randomBytes(16).toString('hex');
                update.pendingProfileChange = { ...proposed, submittedAt: new Date(), token };
                pendingSubmitted = true;

                // Fire-and-forget: ask the CMS (which already has working SMTP)
                // to email Admin with Approve/Reject links. Must never delay or
                // break the guruji's own save if the CMS is slow/unreachable.
                fetch('https://talktoguruji.com/api/notify_profile_change', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        gurujiId: req.params.gurujiId,
                        gurujiName: before.name,
                        changes: proposed,
                        token,
                    }),
                }).catch(err => console.error('Admin profile-change notification failed:', err.message));
            }
        }

        const { $push, ...setFields } = update;
        const guruji = await User.findByIdAndUpdate(
            req.params.gurujiId,
            $push ? { $set: setFields, $push } : setFields,
            { new: true }
        );
        res.json({ success: true, guruji, pendingSubmitted });
    } catch (e) {
        res.status(500).json({ success: false, error: e.message });
    }
});

// ✅ Admin approves a pending profile-change request (called from the email
// link's landing page on the CMS).
app.post('/api/gurujis/:gurujiId/approve-profile-change', async (req, res) => {
    try {
        const { token } = req.body;
        const guruji = await User.findById(req.params.gurujiId).select('pendingProfileChange');
        if (!guruji || !guruji.pendingProfileChange || guruji.pendingProfileChange.token !== token) {
            return res.status(400).json({ success: false, error: 'No matching pending change found (it may already be handled).' });
        }
        const { name, experience, specializations } = guruji.pendingProfileChange;
        const setFields = {};
        if (name !== undefined) setFields.name = name;
        if (experience !== undefined) setFields.experience = experience;
        if (specializations !== undefined) setFields.specializations = specializations;
        await User.findByIdAndUpdate(req.params.gurujiId, { $set: setFields, $unset: { pendingProfileChange: '' } });
        res.json({ success: true });
    } catch (e) {
        res.status(500).json({ success: false, error: e.message });
    }
});

// ✅ Admin rejects a pending profile-change request.
app.post('/api/gurujis/:gurujiId/reject-profile-change', async (req, res) => {
    try {
        const { token } = req.body;
        const guruji = await User.findById(req.params.gurujiId).select('pendingProfileChange');
        if (!guruji || !guruji.pendingProfileChange || guruji.pendingProfileChange.token !== token) {
            return res.status(400).json({ success: false, error: 'No matching pending change found (it may already be handled).' });
        }
        await User.findByIdAndUpdate(req.params.gurujiId, { $unset: { pendingProfileChange: '' } });
        res.json({ success: true });
    } catch (e) {
        res.status(500).json({ success: false, error: e.message });
    }
});

// ✅ Receive an immediate price push from the CMS when an admin edits price
// there, instead of relying only on the 10-min pull sync (which permanently
// skips a guruji once priceLastEditedBy is 'guruji'). This also resets that
// flag to 'cms' so ownership correctly reflects whoever edited last.
app.put('/api/gurujis/cms-price-update/:cmsAstrologerId', async (req, res) => {
    try {
        const { chat_price, call_price, video_price } = req.body;
        const before = await User.findOne({ cmsAstrologerId: req.params.cmsAstrologerId }).select('pricePerMin voiceCallRate videoCallRate');
        if (!before) return res.status(404).json({ success: false, error: 'Guruji not found for this CMS astrologer id' });

        const priceFields = [
            ['pricePerMin', chat_price],
            ['voiceCallRate', call_price],
            ['videoCallRate', video_price],
        ];
        const update = {};
        const logEntries = [];
        for (const [field, newValue] of priceFields) {
            if (newValue !== undefined && Number(newValue) !== before[field]) {
                update[field] = Number(newValue);
                logEntries.push({ field, oldValue: before[field], newValue: Number(newValue), source: 'cms', timestamp: new Date() });
            }
        }

        if (logEntries.length === 0) {
            return res.json({ success: true, guruji: before });
        }

        update.priceLastEditedBy = 'cms';
        const guruji = await User.findOneAndUpdate(
            { cmsAstrologerId: req.params.cmsAstrologerId },
            { $set: update, $push: { priceChangeLog: { $each: logEntries, $slice: -20 } } },
            { new: true }
        );
        res.json({ success: true, guruji });
    } catch (e) {
        res.status(500).json({ success: false, error: e.message });
    }
});

// ✅ Update Guruji per-service availability (Accept Calls/Chats/Video)
app.post('/api/gurujis/:gurujiId/availability', async (req, res) => {
    try {
        const { acceptCalls, acceptChats, acceptVideo } = req.body;
        const update = {};
        if (acceptCalls !== undefined) update.acceptCalls = acceptCalls;
        if (acceptChats !== undefined) update.acceptChats = acceptChats;
        if (acceptVideo !== undefined) update.acceptVideo = acceptVideo;
        await User.findByIdAndUpdate(req.params.gurujiId, update);
        res.json({ success: true });
    } catch (e) {
        res.status(500).json({ success: false, error: e.message });
    }
});

// ✅ Update Guruji online status
app.post('/api/gurujis/:gurujiId/status', async (req, res) => {
    try {
        const { isOnline } = req.body;
        await User.findByIdAndUpdate(req.params.gurujiId, { isOnline });
        res.json({ success: true });
    } catch (e) {
        res.status(500).json({ success: false, error: e.message });
    }
});

// ✅ Guruji earnings summary
app.get('/api/guruji/:gurujiId/earnings', async (req, res) => {
    try {
        const Transaction = require('./src/models/transactionModel');
        const CallSession = require('./src/models/callSessionModel');
        const gurujiId = req.params.gurujiId;
        // Day/month boundaries must follow IST, not the server's system
        // timezone (UTC) - otherwise "today" flips over at 5:30am IST
        // instead of midnight IST.
        const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;
        const nowIST = new Date(Date.now() + IST_OFFSET_MS);
        const todayStart = new Date(Date.UTC(nowIST.getUTCFullYear(), nowIST.getUTCMonth(), nowIST.getUTCDate()) - IST_OFFSET_MS);
        const monthStart = new Date(Date.UTC(nowIST.getUTCFullYear(), nowIST.getUTCMonth(), 1) - IST_OFFSET_MS);
        const lastMonthStart = new Date(Date.UTC(nowIST.getUTCFullYear(), nowIST.getUTCMonth() - 1, 1) - IST_OFFSET_MS);

        const chatTx = await Transaction.find({ gurujiId, reason: 'chat_with_guruji' });
        const callDocs = await CallSession.find({ gurujiId });

        // Combine chat + call earning events so today/last-month/total reflect ALL income, not just chat.
        const allEarningEvents = [
            ...chatTx.map(t => ({ amount: t.amount, timestamp: t.timestamp })),
            ...callDocs.map(cs => ({ amount: cs.totalCost, timestamp: cs.endedAt || cs.startedAt })),
        ];

        const todayEarning = allEarningEvents
            .filter(t => new Date(t.timestamp) >= todayStart)
            .reduce((sum, t) => sum + t.amount, 0);

        const lastMonthEarning = allEarningEvents
            .filter(t => {
                const d = new Date(t.timestamp);
                return d >= lastMonthStart && d < monthStart;
            })
            .reduce((sum, t) => sum + t.amount, 0);

        const totalEarning = allEarningEvents.reduce((sum, t) => sum + t.amount, 0);
        const totalChatMins = chatTx.length;
        const totalCallMins = callDocs
            .filter(cs => cs.callType !== 'video')
            .reduce((sum, cs) => sum + cs.durationMins, 0);
        const totalVideoMins = callDocs
            .filter(cs => cs.callType === 'video')
            .reduce((sum, cs) => sum + cs.durationMins, 0);

        res.json({ success: true, todayEarning, lastMonthEarning, totalEarning, totalChatMins, totalCallMins, totalVideoMins });
    } catch (e) {
        res.status(500).json({ success: false, error: e.message });
    }
});

// ✅ Guruji session history
app.get('/api/guruji/:gurujiId/history', async (req, res) => {
    try {
        const Transaction = require('./src/models/transactionModel');
        const gurujiId = req.params.gurujiId;

        const transactions = await Transaction.find({
            gurujiId,
            reason: 'chat_with_guruji'
        }).populate('userId', 'name').sort({ timestamp: -1 });

        // Sort ascending by time to group consecutive transactions
        const sortedTx = [...transactions].sort((a, b) => new Date(a.timestamp) - new Date(b.timestamp));
        const sessions = [];
        const activeSession = {}; // userId → { sessionIndex, lastTimestamp }

        for (const tx of sortedTx) {
            const userId = tx.userId?._id?.toString() || 'unknown';
            const txTime = new Date(tx.timestamp).getTime();
            const prev = activeSession[userId];

            if (!prev || txTime - prev.lastTimestamp > 10 * 60 * 1000) {
                sessions.push({
                    name: tx.userId?.name || 'Unknown User',
                    type: 'Chat',
                    date: new Date(tx.timestamp).toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata' }),
                    durationMins: 1,
                    earning: tx.amount,
                });
                activeSession[userId] = { sessionIndex: sessions.length - 1, lastTimestamp: txTime };
            } else {
                sessions[prev.sessionIndex].durationMins += 1;
                sessions[prev.sessionIndex].earning += tx.amount;
                activeSession[userId] = { ...prev, lastTimestamp: txTime };
            }
        }

        const result = sessions
            .reverse() // newest first
            .map(s => ({ ...s, duration: `${s.durationMins} min` }));

        res.json({ success: true, sessions: result });
    } catch (e) {
        res.status(500).json({ success: false, error: e.message });
    }
});

// ✅ User consultation history (chat + voice + video calls)
app.get('/api/user/:userId/history', async (req, res) => {
    try {
        const Transaction = require('./src/models/transactionModel');
        const CallSession  = require('./src/models/callSessionModel');
        const userId = req.params.userId;

        // --- Chat sessions ---
        const transactions = await Transaction.find({
            userId,
            reason: 'chat_with_guruji'
        }).populate('gurujiId', 'name').sort({ timestamp: 1 });

        const chatSessions = [];
        const activeSession = {};
        for (const tx of transactions) {
            const gId = tx.gurujiId?._id?.toString() || 'unknown';
            const txTime = new Date(tx.timestamp).getTime();
            const prev = activeSession[gId];
            if (!prev || txTime - prev.lastTimestamp > 10 * 60 * 1000) {
                chatSessions.push({
                    gurujiName: tx.gurujiId?.name || 'Guruji',
                    type: 'Chat',
                    date: new Date(tx.timestamp).toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata' }),
                    sortDate: new Date(tx.timestamp),
                    durationMins: 1,
                    totalSpent: tx.amount,
                });
                activeSession[gId] = { sessionIndex: chatSessions.length - 1, lastTimestamp: txTime };
            } else {
                chatSessions[prev.sessionIndex].durationMins += 1;
                chatSessions[prev.sessionIndex].totalSpent += tx.amount;
                activeSession[gId] = { ...prev, lastTimestamp: txTime };
            }
        }

        // --- Call sessions ---
        const callDocs = await CallSession.find({ userId })
            .populate('gurujiId', 'name')
            .sort({ startedAt: -1 });

        const callSessions = callDocs.map(cs => ({
            gurujiName: cs.gurujiId?.name || 'Guruji',
            type: cs.callType === 'video' ? 'Video Call' : 'Voice Call',
            date: new Date(cs.startedAt).toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata' }),
            sortDate: new Date(cs.startedAt),
            durationMins: cs.durationMins,
            totalSpent: cs.totalCost,
        }));

        // Merge and sort newest first
        const result = [...chatSessions, ...callSessions]
            .sort((a, b) => new Date(b.sortDate) - new Date(a.sortDate))
            .map(s => ({ ...s, duration: `${s.durationMins} min` }));

        res.json({ success: true, sessions: result });
    } catch (e) {
        res.status(500).json({ success: false, error: e.message });
    }
});

// ─────────────────────────────────────────────
// ✅ REVIEWS & RATINGS
// ─────────────────────────────────────────────

// Submit or update a review
app.post('/api/review', async (req, res) => {
    try {
        const Review = require('./src/models/reviewModel');
        const { userId, gurujiId, rating, comment } = req.body;
        if (!userId || !gurujiId || !rating) {
            return res.status(400).json({ success: false, error: 'userId, gurujiId and rating are required' });
        }

        // Upsert: one review per user per guruji
        await Review.findOneAndUpdate(
            { userId, gurujiId },
            { rating, comment: comment || '' },
            { upsert: true, new: true }
        );

        // Recalculate guruji's average rating
        const allReviews = await Review.find({ gurujiId });
        const avg = allReviews.length > 0
            ? allReviews.reduce((sum, r) => sum + r.rating, 0) / allReviews.length
            : 0;
        // Note: totalConsultations intentionally not touched here — it's the guruji's
        // actual session count, not the review count (only some sessions get reviewed).
        await User.findByIdAndUpdate(gurujiId, {
            rating: Math.round(avg * 10) / 10,
        });

        res.json({ success: true });
    } catch (e) {
        res.status(500).json({ success: false, error: e.message });
    }
});

// Get reviews for a guruji
app.get('/api/guruji/:gurujiId/reviews', async (req, res) => {
    try {
        const Review = require('./src/models/reviewModel');
        const reviews = await Review.find({ gurujiId: req.params.gurujiId })
            .populate('userId', 'name')
            .sort({ createdAt: -1 })
            .limit(20);
        res.json({ success: true, reviews });
    } catch (e) {
        res.status(500).json({ success: false, error: e.message });
    }
});

// ✅ Price change history for a guruji (who changed a rate, from where, and when)
app.get('/api/guruji/:gurujiId/price-history', async (req, res) => {
    try {
        const guruji = await User.findById(req.params.gurujiId).select('priceChangeLog priceLastEditedBy');
        if (!guruji) return res.status(404).json({ success: false, error: 'Guruji not found' });
        const log = [...(guruji.priceChangeLog || [])].sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp));
        res.json({ success: true, priceLastEditedBy: guruji.priceLastEditedBy, log });
    } catch (e) {
        res.status(500).json({ success: false, error: e.message });
    }
});

// ─────────────────────────────────────────────
// ✅ MEDIA UPLOAD
// ─────────────────────────────────────────────

app.post('/api/chat/upload', upload.single('file'), (req, res) => {
    try {
        if (!req.file) return res.status(400).json({ success: false, error: 'No file uploaded' });
        const url = `https://api.talktoguruji.in/uploads/${req.file.filename}`;
        res.json({ success: true, url });
    } catch (e) {
        res.status(500).json({ success: false, error: e.message });
    }
});

// ─────────────────────────────────────────────
// ✅ FIREBASE PHONE AUTH VERIFY
// ─────────────────────────────────────────────

app.post('/api/auth/firebase-verify', async (req, res) => {
    try {
        const { idToken, role } = req.body;
        if (!idToken) return res.status(400).json({ success: false, error: 'ID token required' });
        if (!admin) return res.status(500).json({ success: false, error: 'Firebase not initialized on server' });

        const decoded = await admin.auth().verifyIdToken(idToken);
        let phone = decoded.phone_number;
        if (!phone) return res.status(400).json({ success: false, error: 'Phone number not found in token' });

        // Normalize: strip +91 prefix for DB lookup
        const rawPhone = phone.replace(/^\+91/, '').replace(/^0/, '').trim();
        const query = { phone: { $in: [rawPhone, `+91${rawPhone}`] } };
        if (role) query.role = role;

        let user = await User.findOne(query).select('_id name role');

        if (!user) {
            if (role === 'guruji') {
                return res.status(404).json({ success: false, error: 'No Guruji account found for this number. Please contact support.' });
            }
            user = await User.create({ phone: rawPhone, name: 'User', role: 'user', walletBalance: 0, email: `${rawPhone}@talktoguru.app` });
        }

        res.json({ success: true, userId: user._id.toString(), name: user.name, role: user.role });
    } catch (e) {
        console.error('firebase-verify error:', e.message);
        res.status(500).json({ success: false, error: e.message });
    }
});

// ─────────────────────────────────────────────
// ✅ EXOTEL OTP (kept for fallback reference)
// ─────────────────────────────────────────────

// OTP stored in MongoDB so it survives server restarts
const otpSchema = new (require('mongoose').Schema)({
    phone: { type: String, required: true, unique: true },
    otp:   { type: String, required: true },
    expiry: { type: Date, required: true },
});
const OtpModel = require('mongoose').models.Otp || require('mongoose').model('Otp', otpSchema);

app.post('/api/auth/send-otp', async (req, res) => {
    try {
        let { phone } = req.body;
        if (!phone || phone.length < 10) {
            return res.status(400).json({ success: false, error: 'Valid phone number required' });
        }
        // Normalize: strip +91 or leading 0, keep 10 digits
        phone = phone.replace(/^\+91/, '').replace(/^0/, '').trim();

        const otp = Math.floor(100000 + Math.random() * 900000).toString();
        await OtpModel.findOneAndUpdate(
            { phone },
            { otp, expiry: new Date(Date.now() + 5 * 60 * 1000) },
            { upsert: true }
        );

        // ── AiSensy (WhatsApp OTP) ──
        const existingUser = await User.findOne({ phone: { $in: [phone, `+91${phone}`] } }).select('name');

        try {
            const waResp = await fetch('https://backend.aisensy.com/campaign/t1/api/v2', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    apiKey: process.env.AISENSY_API_KEY,
                    campaignName: process.env.AISENSY_CAMPAIGN_NAME,
                    destination: `91${phone}`,
                    userName: existingUser?.name || 'User',
                    templateParams: [otp],
                    source: 'app-login',
                    buttons: [
                        {
                            type: 'button',
                            sub_type: 'url',
                            index: 0,
                            parameters: [
                                { type: 'text', text: otp },
                            ],
                        },
                    ],
                }),
            });
            const waData = await waResp.json();
            console.log(`📱 AiSensy WhatsApp OTP [${phone}]:`, waData);
        } catch (waErr) {
            console.error('AiSensy send error:', waErr.message);
        }
        // ── End AiSensy ──

        res.json({ success: true, message: 'OTP sent' });
    } catch (e) {
        res.status(500).json({ success: false, error: e.message });
    }
});

app.post('/api/auth/verify-otp', async (req, res) => {
    try {
        let { phone, otp, role } = req.body;
        // Normalize phone
        phone = phone.replace(/^\+91/, '').replace(/^0/, '').trim();

        // ── OTP verification ──
        const stored = await OtpModel.findOne({ phone });
        if (!stored) {
            return res.status(400).json({ success: false, error: 'OTP not requested or expired. Please resend.' });
        }
        if (new Date() > stored.expiry) {
            await OtpModel.deleteOne({ phone });
            return res.status(400).json({ success: false, error: 'OTP expired. Please request a new one.' });
        }
        if (stored.otp !== otp) {
            return res.status(400).json({ success: false, error: 'Incorrect OTP. Please try again.' });
        }
        await OtpModel.deleteOne({ phone });
        // ── End OTP check ──

        // Look up user by phone + role (check both with and without +91)
        const query = { phone: { $in: [phone, `+91${phone}`] } };
        if (role) query.role = role;
        let user = await User.findOne(query).select('_id name role');

        // Auto-create user if not found (only for role=user, not guruji)
        if (!user) {
            if (role === 'guruji') {
                return res.status(404).json({ success: false, error: 'No Guruji account found for this number. Please contact support.' });
            }
            user = await User.create({ phone, name: 'User', role: 'user', walletBalance: 0, email: `${phone}@talktoguru.app` });
        }

        res.json({ success: true, userId: user._id.toString(), name: user.name, role: user.role });
    } catch (e) {
        res.status(500).json({ success: false, error: e.message });
    }
});

// ─────────────────────────────────────────────
// ✅ AGORA TOKEN (Voice + Video Calls)
// ─────────────────────────────────────────────

app.post('/api/call/token', async (req, res) => {
    try {
        const { channelName, userId, role } = req.body;
        const appId          = process.env.AGORA_APP_ID;
        const appCertificate = process.env.AGORA_APP_CERTIFICATE;

        if (!appId) return res.status(500).json({ success: false, error: 'Agora App ID not configured' });

        // If no certificate yet, return App ID only (works in Agora testing mode)
        if (!appCertificate || appCertificate === 'YOUR_APP_CERTIFICATE_HERE') {
            console.warn('⚠️  Agora App Certificate not set — running in testing mode (no token)');
            return res.json({ success: true, token: null, appId, channelName });
        }

        const { RtcTokenBuilder, RtcRole } = require('agora-token');
        const agoraRole   = role === 'publisher' ? RtcRole.PUBLISHER : RtcRole.SUBSCRIBER;
        const expireTime  = 3600; // 1 hour
        const currentTime = Math.floor(Date.now() / 1000);
        const privilegeExpire = currentTime + expireTime;

        const token = RtcTokenBuilder.buildTokenWithUid(
            appId, appCertificate, channelName, 0, agoraRole, privilegeExpire
        );

        res.json({ success: true, token, appId, channelName });
    } catch (e) {
        res.status(500).json({ success: false, error: e.message });
    }
});

// ─────────────────────────────────────────────
// ✅ Test balance route
app.get('/api/test/token-check', async (req, res) => {
    const appId = process.env.AGORA_APP_ID;
    const cert  = process.env.AGORA_APP_CERTIFICATE;
    try {
        const { RtcTokenBuilder, RtcRole } = require('agora-token');
        const token = RtcTokenBuilder.buildTokenWithUid(
            appId, cert, 'test_channel', 0, RtcRole.PUBLISHER,
            Math.floor(Date.now() / 1000) + 3600
        );
        res.json({ appId, certSet: !!cert, token, tokenLength: token?.length });
    } catch(e) {
        res.json({ appId, certSet: !!cert, error: e.message });
    }
});

app.get('/api/test/gurujis', async (req, res) => {
    const gurujis = await User.find({ role: 'guruji' }).select('name phone role');
    res.json(gurujis);
});

app.get('/api/test/users', async (req, res) => {
    const users = await User.find({ role: 'user' }).select('name phone walletBalance');
    res.json(users);
});

app.get('/api/test/topup/:userId/:amount', async (req, res) => {
    const user = await User.findByIdAndUpdate(
        req.params.userId,
        { $inc: { walletBalance: Number(req.params.amount) } },
        { new: true }
    ).select('name walletBalance');
    res.json(user);
});

app.get('/api/test/fix-guruji-phone/:phone', async (req, res) => {
    const result = await User.findOneAndUpdate(
        { role: 'guruji' },
        { $set: { phone: req.params.phone } },
        { new: true }
    ).select('name phone role');
    res.json(result);
});

app.get('/api/test/balance/:userId', async (req, res) => {
    try {
        const user = await User.findById(req.params.userId);
        if (!user) return res.json({ error: 'User not found' });
        res.json({ name: user.name, walletBalance: user.walletBalance });
    } catch (e) {
        res.json({ error: e.message });
    }
});

// ✅ User wallet transactions
app.get('/api/user/:userId/transactions', async (req, res) => {
    try {
        const Transaction = require('./src/models/transactionModel');
        const txs = await Transaction.find({ userId: req.params.userId })
            .populate('gurujiId', 'name')
            .sort({ timestamp: -1 })
            .limit(50);
        const result = txs.map(t => {
            const gurujiName = t.gurujiId?.name || 'Guruji';
            let title;
            if (t.reason === 'recharge') title = 'Wallet Recharge';
            else if (t.reason === 'chat_with_guruji') title = `Chat with ${gurujiName}`;
            else if (t.reason === 'voice_call_with_guruji') title = `Call with ${gurujiName}`;
            else if (t.reason === 'video_call_with_guruji') title = `Video Call with ${gurujiName}`;
            else title = t.reason;
            return {
                title,
                date: new Date(t.timestamp).toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata' }),
                amount: t.type === 'credit' ? t.amount : -t.amount,
                type: t.type,
            };
        });
        res.json({ success: true, transactions: result });
    } catch (e) {
        res.status(500).json({ success: false, error: e.message });
    }
});

// ✅ Save FCM token for a user/guruji
app.post('/api/user/fcm-token', async (req, res) => {
    try {
        const { userId, token } = req.body;
        if (!userId || !token) return res.status(400).json({ success: false, error: 'userId and token required' });
        await User.findByIdAndUpdate(userId, { fcmToken: token });
        res.json({ success: true });
    } catch (e) {
        res.status(500).json({ success: false, error: e.message });
    }
});

// ✅ Full call + chat history for guruji (sorted by date desc)
app.get('/api/guruji/:gurujiId/full-history', async (req, res) => {
    try {
        const Transaction = require('./src/models/transactionModel');
        const CallSession  = require('./src/models/callSessionModel');
        const gurujiId = req.params.gurujiId;

        // --- Chat transactions: one row per billed minute, not consolidated
        // into a session total, so each individual transaction is visible. ---
        const transactions = await Transaction.find({
            gurujiId,
            reason: 'chat_with_guruji'
        }).populate('userId', 'name').sort({ timestamp: -1 });

        const chatSessions = transactions.map(tx => ({
            name: tx.userId?.name || 'Unknown User',
            type: 'Chat',
            iconType: 'chat',
            date: new Date(tx.timestamp).toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata' }),
            time: new Date(tx.timestamp).toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit' }),
            sortDate: new Date(tx.timestamp),
            durationMins: 1,
            earning: tx.amount,
        }));

        // --- Call sessions (already one row per call) ---
        const callDocs = await CallSession.find({ gurujiId })
            .populate('userId', 'name')
            .sort({ startedAt: -1 });

        const callSessions = callDocs.map(cs => ({
            name: cs.userId?.name || 'Unknown User',
            type: cs.callType === 'video' ? 'Video Call' : 'Voice Call',
            iconType: cs.callType === 'video' ? 'video' : 'voice',
            date: new Date(cs.startedAt).toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata' }),
            time: new Date(cs.startedAt).toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit' }),
            sortDate: new Date(cs.startedAt),
            durationMins: cs.durationMins,
            earning: cs.totalCost,
        }));

        // Merge, sort newest first
        const allSessions = [...chatSessions, ...callSessions]
            .sort((a, b) => new Date(b.sortDate) - new Date(a.sortDate))
            .map(s => ({
                name: s.name,
                type: s.type,
                iconType: s.iconType,
                duration: `${s.durationMins} min`,
                date: s.date,
                time: s.time,
                earning: s.earning,
            }));

        res.json({ success: true, sessions: allSessions });
    } catch (e) {
        res.status(500).json({ success: false, error: e.message });
    }
});

// ─────────────────────────────────────────────
// ✅ Chat History — browse & reopen past conversations
// ─────────────────────────────────────────────

// List of everyone a User/Guruji has ever chatted with, most recent first.
app.get('/api/chat-partners/:selfId', async (req, res) => {
    try {
        const Message = require('./src/models/messageModel');
        const mongoose = require('mongoose');
        const selfId = new mongoose.Types.ObjectId(req.params.selfId);

        const partners = await Message.aggregate([
            { $match: { $or: [{ senderId: selfId }, { receiverId: selfId }] } },
            { $sort: { timestamp: -1 } },
            {
                $group: {
                    _id: { $cond: [{ $eq: ['$senderId', selfId] }, '$receiverId', '$senderId'] },
                    lastMessage: { $first: '$message' },
                    lastMediaType: { $first: '$mediaType' },
                    lastTimestamp: { $first: '$timestamp' },
                }
            },
            { $sort: { lastTimestamp: -1 } },
        ]);

        const populated = await Promise.all(partners.map(async (p) => {
            const other = await User.findById(p._id).select('name profilePic');
            return {
                id: p._id.toString(),
                name: other?.name || 'Unknown',
                profilePic: other?.profilePic || '',
                lastMessage: p.lastMessage || (p.lastMediaType ? `[${p.lastMediaType}]` : ''),
                lastTimestamp: p.lastTimestamp,
            };
        }));

        res.json({ success: true, partners: populated });
    } catch (e) {
        res.status(500).json({ success: false, error: e.message });
    }
});

// Full message transcript between two specific people (read-only, past or present).
app.get('/api/chat-history/:selfId/:otherId', async (req, res) => {
    try {
        const Message = require('./src/models/messageModel');
        const { selfId, otherId } = req.params;
        const history = await Message.find({
            $or: [
                { senderId: selfId, receiverId: otherId },
                { senderId: otherId, receiverId: selfId }
            ]
        }).sort({ timestamp: 1 }).limit(500);

        const plainHistory = history.map(msg => ({
            senderId: msg.senderId.toString(),
            receiverId: msg.receiverId.toString(),
            message: msg.message || '',
            mediaUrl: msg.mediaUrl,
            mediaType: msg.mediaType,
            timestamp: msg.timestamp,
        }));

        res.json({ success: true, messages: plainHistory });
    } catch (e) {
        res.status(500).json({ success: false, error: e.message });
    }
});

// ─────────────────────────────────────────────
// ✅ Support Tickets
// ─────────────────────────────────────────────

// Tickets are stored in the CMS's MySQL `support` table (the same one
// admin manages from the CMS "Support Tickets" page) rather than MongoDB,
// so both the app and Admin are looking at the same data.
app.post('/api/support/tickets', async (req, res) => {
    try {
        const { userId, userRole, subject, message } = req.body;
        if (!userId || !subject || !message) {
            return res.status(400).json({ success: false, error: 'userId, subject and message are required' });
        }
        const submitter = await User.findById(userId).select('name');
        const cmsRes = await fetch('https://talktoguruji.com/api/create_support_ticket', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                text: message,
                subject,
                submitter_id: userId,
                submitter_name: submitter?.name || 'Unknown',
                submitter_role: userRole === 'guruji' ? 'guruji' : 'user',
            }),
        });
        const cmsData = await cmsRes.json();
        if (cmsRes.ok && cmsData.data) {
            res.status(201).json({ success: true, ticket: cmsData.data });
        } else {
            res.status(500).json({ success: false, error: 'Could not create ticket' });
        }
    } catch (e) {
        res.status(500).json({ success: false, error: e.message });
    }
});

app.get('/api/support/tickets/:userId', async (req, res) => {
    try {
        const cmsRes = await fetch(`https://talktoguruji.com/api/get_support_ticket_by_submitter/${req.params.userId}`);
        const cmsData = await cmsRes.json();
        const tickets = (cmsData.data || []).map(t => ({
            subject: t.subject,
            message: t.text,
            status: t.status,
            adminReply: t.reply,
            createdAt: t.created_at,
        }));
        res.json({ success: true, tickets });
    } catch (e) {
        res.status(500).json({ success: false, error: e.message });
    }
});

const PORT = process.env.PORT || 5000;
server.listen(PORT, '0.0.0.0', () => {
    console.log(`Server running in ${process.env.NODE_ENV} mode on port ${PORT}`);
});

// ─────────────────────────────────────────────
// ✅ CMS Astrologer Sync (every 10 minutes)
// ─────────────────────────────────────────────
const { syncAstrologersFromCMS } = require('./src/services/cmsAstrologerSync');
syncAstrologersFromCMS().catch(e => console.error('CMS astrologer sync failed:', e.message));
setInterval(() => {
    syncAstrologersFromCMS().catch(e => console.error('CMS astrologer sync failed:', e.message));
}, 10 * 60 * 1000);