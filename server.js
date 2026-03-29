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

// Initialize Express
const app = express();
const server = http.createServer(app);

// Connect to Database
connectDB();

// Middlewares
app.use(helmet());
app.use(cors());
app.use(express.json());
app.use(morgan('dev'));

// Initialize Socket.io
const io = new Server(server, {
    cors: {
        origin: '*',
        methods: ['GET', 'POST']
    }
});

// Import Socket Logic
const chatSocket = require('./src/sockets/chatSocket');
chatSocket(io);

// Import Routes
const paymentRoutes = require('./src/routes/paymentRoutes');
app.use('/api/payments', paymentRoutes);

// Import User Model
const User = require('./src/models/userModel');

// Basic Route
app.get('/', (req, res) => {
    res.send('Talk to Guruji API is running...');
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

// ✅ Guruji earnings summary
app.get('/api/guruji/:gurujiId/earnings', async (req, res) => {
    try {
        const Transaction = require('./src/models/transactionModel');
        const gurujiId = req.params.gurujiId;

        const now = new Date();
        const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
        const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
        const lastMonthStart = new Date(now.getFullYear(), now.getMonth() - 1, 1);

        const allTx = await Transaction.find({
            gurujiId,
            reason: 'chat_with_guruji'
        });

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

        // Total chat mins (each transaction = 1 min)
        const totalChatMins = allTx.length;

        res.json({
            success: true,
            todayEarning,
            lastMonthEarning,
            totalEarning,
            totalChatMins,
        });
    } catch (e) {
        res.status(500).json({ success: false, error: e.message });
    }
});

// ✅ Guruji session history
app.get('/api/guruji/:gurujiId/history', async (req, res) => {
    try {
        const Transaction = require('./src/models/transactionModel');
        const gurujiId = req.params.gurujiId;

        // Group transactions by userId + date to create sessions
        const transactions = await Transaction.find({
            gurujiId,
            reason: 'chat_with_guruji'
        }).populate('userId', 'name').sort({ timestamp: -1 });

        // Group by user+day to create session entries
        const sessionMap = {};
        for (const tx of transactions) {
            const date = new Date(tx.timestamp).toLocaleDateString('en-IN');
            const userName = tx.userId?.name || 'Unknown User';
            const key = `${tx.userId?._id}_${date}`;
            if (!sessionMap[key]) {
                sessionMap[key] = {
                    name: userName,
                    type: 'Chat',
                    date,
                    durationMins: 0,
                    earning: 0,
                };
            }
            sessionMap[key].durationMins += 1;
            sessionMap[key].earning += tx.amount;
        }

        const sessions = Object.values(sessionMap).map(s => ({
            ...s,
            //duration: '${s.durationMins} min',
            duration: `${s.durationMins} min`,
        }));

        res.json({ success: true, sessions });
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

        const sessionMap = {};
        for (const tx of transactions) {
            const date = new Date(tx.timestamp).toLocaleDateString('en-IN');
            const gurujiName = tx.gurujiId?.name || 'Guruji';
            const key = `${tx.gurujiId?._id}_${date}`;
            if (!sessionMap[key]) {
                sessionMap[key] = {
                    gurujiName,
                    date,
                    durationMins: 0,
                    totalSpent: 0,
                };
            }
            sessionMap[key].durationMins += 1;
            sessionMap[key].totalSpent += tx.amount;
        }

        const sessions = Object.values(sessionMap).map(s => ({
            ...s,
            duration: `${s.durationMins} min`,
        }));

        res.json({ success: true, sessions });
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

// ✅ TEMP: Seed Guruji data — remove after running once
// app.get('/api/seed/guruji', async (req, res) => {
//     try {
//         await User.findByIdAndUpdate('69b06aada35f4bb87f416d6d', {
//             experience: '12 Years Experience',
//             specializations: 'Vedic, Numerology',
//             pricePerMin: 15,
//             isFree: false,
//             isOnline: true,
//             rating: 4.8,
//             totalConsultations: 1240,
//         });
//         res.json({ success: true, message: 'Guruji seeded!' });
//     } catch (e) {
//         res.json({ error: e.message });
//     }
// });

// ✅ Test balance route
app.get('/api/test/balance/:userId', async (req, res) => {
    try {
        const user = await User.findById(req.params.userId);
        if (!user) return res.json({ error: 'User not found' });
        res.json({ name: user.name, walletBalance: user.walletBalance });
    } catch (e) {
        res.json({ error: e.message });
    }
});

// Start Server
const PORT = process.env.PORT || 5000;
server.listen(PORT, '0.0.0.0', () => {
    console.log(`Server running in ${process.env.NODE_ENV} mode on port ${PORT}`);
});