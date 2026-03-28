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