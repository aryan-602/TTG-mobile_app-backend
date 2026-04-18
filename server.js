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

const connectDB = require('./src/config/db');

const app = express();
const server = http.createServer(app);

connectDB();

app.use(helmet());
app.use(cors());
app.use(express.json());
app.use(morgan('dev'));

const io = new Server(server, {
    cors: { origin: '*', methods: ['GET', 'POST'] }
});

const chatSocket = require('./src/sockets/chatSocket');
chatSocket(io);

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
        const gurujis = await User.find({ role: 'guruji' })
            .select('_id name experience specializations pricePerMin isFree isOnline rating totalConsultations')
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
        const { name, experience, specializations, pricePerMin } = req.body;
        const guruji = await User.findByIdAndUpdate(
            req.params.gurujiId,
            { name, experience, specializations, pricePerMin },
            { new: true }
        );
        res.json({ success: true, guruji });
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
        const gurujiId = req.params.gurujiId;
        const now = new Date();
        const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
        const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
        const lastMonthStart = new Date(now.getFullYear(), now.getMonth() - 1, 1);

        const allTx = await Transaction.find({ gurujiId, reason: 'chat_with_guruji' });

        const todayEarning = allTx
            .filter(t => new Date(t.timestamp) >= todayStart)
            .reduce((sum, t) => sum + t.amount, 0);

        const lastMonthEarning = allTx
            .filter(t => {
                const d = new Date(t.timestamp);
                return d >= lastMonthStart && d < monthStart;
            })
            .reduce((sum, t) => sum + t.amount, 0);

        const totalEarning = allTx.reduce((sum, t) => sum + t.amount, 0);
        const totalChatMins = allTx.length;

        res.json({ success: true, todayEarning, lastMonthEarning, totalEarning, totalChatMins });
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
                    date: new Date(tx.timestamp).toLocaleDateString('en-IN'),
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

// ✅ User consultation history
app.get('/api/user/:userId/history', async (req, res) => {
    try {
        const Transaction = require('./src/models/transactionModel');
        const transactions = await Transaction.find({
            userId: req.params.userId,
            reason: 'chat_with_guruji'
        }).populate('gurujiId', 'name').sort({ timestamp: -1 });

        const sortedTx = [...transactions].sort((a, b) => new Date(a.timestamp) - new Date(b.timestamp));
        const sessions = [];
        const activeSession = {}; // gurujiId → { sessionIndex, lastTimestamp }

        for (const tx of sortedTx) {
            const gurujiId = tx.gurujiId?._id?.toString() || 'unknown';
            const txTime = new Date(tx.timestamp).getTime();
            const prev = activeSession[gurujiId];

            if (!prev || txTime - prev.lastTimestamp > 10 * 60 * 1000) {
                sessions.push({
                    gurujiName: tx.gurujiId?.name || 'Guruji',
                    date: new Date(tx.timestamp).toLocaleDateString('en-IN'),
                    durationMins: 1,
                    totalSpent: tx.amount,
                });
                activeSession[gurujiId] = { sessionIndex: sessions.length - 1, lastTimestamp: txTime };
            } else {
                sessions[prev.sessionIndex].durationMins += 1;
                sessions[prev.sessionIndex].totalSpent += tx.amount;
                activeSession[gurujiId] = { ...prev, lastTimestamp: txTime };
            }
        }

        const result = sessions
            .reverse()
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
        const avg = allReviews.reduce((sum, r) => sum + r.rating, 0) / allReviews.length;
        await User.findByIdAndUpdate(gurujiId, {
            rating: Math.round(avg * 10) / 10,
            totalConsultations: allReviews.length,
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

// ─────────────────────────────────────────────
// ✅ EXOTEL OTP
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

        const sid      = process.env.EXOTEL_SID;
        const apiKey   = process.env.EXOTEL_API_KEY;
        const apiToken = process.env.EXOTEL_API_TOKEN;
        const from     = process.env.EXOTEL_VIRTUAL_NUMBER;

        const auth    = Buffer.from(`${apiKey}:${apiToken}`).toString('base64');
        const message = `Your TalkToGuruji OTP is ${otp}. Valid for 5 minutes. Do not share with anyone.`;

        const params  = new URLSearchParams();
        params.append('From', from);
        params.append('To', `0${phone}`);
        params.append('Body', message);

        const response = await fetch(
            `https://api.exotel.com/v1/Accounts/${sid}/Sms/send.json`,
            {
                method: 'POST',
                headers: {
                    Authorization: `Basic ${auth}`,
                    'Content-Type': 'application/x-www-form-urlencoded',
                },
                body: params.toString(),
            }
        );

        if (!response.ok) {
            const txt = await response.text();
            console.error('Exotel error:', txt);
            // Fall through — still store OTP so test bypass works
        }

        console.log(`📱 OTP ${otp} sent to ${phone}`);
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

        const isTestOtp = otp === '123456';
        if (!isTestOtp) {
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
        }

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

const PORT = process.env.PORT || 5000;
server.listen(PORT, '0.0.0.0', () => {
    console.log(`Server running in ${process.env.NODE_ENV} mode on port ${PORT}`);
});