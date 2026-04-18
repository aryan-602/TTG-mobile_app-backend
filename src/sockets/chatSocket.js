// const mongoose = require('mongoose');
// const Message = require('../models/messageModel');
// const User = require('../models/userModel');
// const Transaction = require('../models/transactionModel');

// const chatSocket = (io) => {
//     const activeChats = new Map();
//     const socketRooms = new Map(); // Track which room each socket belongs to

//     io.on('connection', (socket) => {
//         console.log(`Socket connected: ${socket.id}`);

//         socket.on('join_chat', async ({ userId, gurujiId }) => {
//             const room = [userId, gurujiId].sort().join('_');
//             socket.join(room);

//             if (!mongoose.Types.ObjectId.isValid(userId) || 
//                 !mongoose.Types.ObjectId.isValid(gurujiId)) {
//                 console.log(`Special room joined: ${room} (Skipping DB)`);
//                 return;
//             }

//             console.log(`User ${userId} joined room ${room}`);

//             const history = await Message.find({
//                 $or: [
//                     { senderId: userId, receiverId: gurujiId },
//                     { senderId: gurujiId, receiverId: userId }
//                 ]
//             }).sort({ timestamp: 1 }).limit(50);

//             socket.emit('chat_history', history);
//         });
        
//         // User requests to chat with Guruji
//         socket.on('request_chat', ({ userId, gurujiId, userName }) => {
//     const room = [userId, gurujiId].sort().join('_');
//     console.log(`📨 Chat request from ${userId} to Guruji ${gurujiId}`);
    
//     const gurujiRoom = io.sockets.adapter.rooms.get(`guruji_${gurujiId}`);
//     console.log(`👥 Sockets in guruji room:`, gurujiRoom ? [...gurujiRoom] : 'EMPTY');

//     if (!gurujiRoom || gurujiRoom.size === 0) {
//         // Guruji is offline - notify user immediately
//         socket.emit('request_rejected', { reason: 'Guruji is currently offline.' });
//         console.log(`❌ Guruji ${gurujiId} is offline - rejecting request`);
//         return;
//     }

//     io.to(`guruji_${gurujiId}`).emit('incoming_request', {
//         userId,
//         userName: userName || 'A User',
//         room
//     });
// });

//         // Guruji registers their personal room to receive requests
//         socket.on('register_guruji', ({ gurujiId }) => {
//          socket.join(`guruji_${gurujiId}`);
//         console.log(`✅ Guruji ${gurujiId} is online and waiting`);
//         });

//         // Guruji accepts the request
//         socket.on('accept_request', ({ userId, gurujiId }) => {
//          const room = [userId, gurujiId].sort().join('_');
//         console.log(`✅ Guruji accepted request from ${userId}`);
//         io.to(room).emit('request_accepted', { userId, gurujiId });
//         });

//         // Guruji rejects the request
//         socket.on('reject_request', ({ userId, gurujiId }) => {
//         const room = [userId, gurujiId].sort().join('_');
//         console.log(`❌ Guruji rejected request from ${userId}`);
//         io.to(room).emit('request_rejected');
//         });

//         // Only USER device should emit start_chat
//         socket.on('start_chat', async ({ userId, gurujiId }) => {
//             const room = [userId, gurujiId].sort().join('_');

//             if (!mongoose.Types.ObjectId.isValid(userId) || 
//                 !mongoose.Types.ObjectId.isValid(gurujiId)) {
//                 return;
//             }

//             // Verify this is actually the USER (not guruji)
//             const user = await User.findById(userId);
//             if (!user || user.role !== 'user') {
//                 console.log(`Billing rejected - not a user role`);
//                 return;
//             }

//             if (user.walletBalance < 5) {
//                 socket.emit('chat_ended', 'Insufficient balance.');
//                 return;
//             }

//             if (activeChats.has(room)) {
//                 console.log(`Timer already running for room ${room}`);
//                 return;
//             }

//             // Track this socket → room mapping for cleanup on disconnect
//             socketRooms.set(socket.id, { room, userId, gurujiId });

//             console.log(`💰 Billing started for room ${room}`);

//             const timer = setInterval(async () => {
//                 try {
//                     const updatedUser = await User.findById(userId);

//                     if (!updatedUser || updatedUser.walletBalance < 5) {
//                         io.to(room).emit('chat_ended', 'Insufficient balance. Please recharge your wallet.');
//                         clearInterval(timer);
//                         activeChats.delete(room);
//                         console.log(`Chat ended - insufficient balance for ${userId}`);
//                         return;
//                     }

//                     updatedUser.walletBalance -= 5;
//                     await updatedUser.save();

//                     await Transaction.create({
//                         userId,
//                         amount: 5,
//                         type: 'debit',
//                         reason: 'chat_with_guruji'
//                     });

//                     io.to(room).emit('balance_update', updatedUser.walletBalance);
//                     console.log(`💸 Deducted 5 tokens from ${userId}. Remaining: ${updatedUser.walletBalance}`);

//                 } catch (err) {
//                     console.error('Billing error:', err.message);
//                 }
//             }, 60000);

//             activeChats.set(room, timer);
//         });

//         // Stop billing manually
//         socket.on('end_chat', ({ userId, gurujiId }) => {
//             const room = [userId, gurujiId].sort().join('_');
//             if (activeChats.has(room)) {
//                 clearInterval(activeChats.get(room));
//                 activeChats.delete(room);
//                 console.log(`🛑 Chat manually ended for room ${room}`);
//             }
//         });

//         socket.on('send_message', async (data) => {
//             const { senderId, receiverId, message } = data;
//             const room = [senderId, receiverId].sort().join('_');

//             if (!mongoose.Types.ObjectId.isValid(senderId) || 
//                 !mongoose.Types.ObjectId.isValid(receiverId)) {
//                 const newMessage = { senderId, receiverId, message, timestamp: new Date() };
//                 io.to(room).emit('receive_message', newMessage);
//                 return;
//             }

//             const newMessage = await Message.create({ senderId, receiverId, message });
//             io.to(room).emit('receive_message', newMessage);
//         });

//         // Auto cleanup on disconnect
//         socket.on('disconnect', () => {
//             console.log(`Socket disconnected: ${socket.id}`);

//             // If this socket had a billing timer, stop it
//             if (socketRooms.has(socket.id)) {
//                 const { room } = socketRooms.get(socket.id);
//                 if (activeChats.has(room)) {
//                     clearInterval(activeChats.get(room));
//                     activeChats.delete(room);
//                     console.log(`🛑 Timer cleared on disconnect for room ${room}`);
//                 }
//                 socketRooms.delete(socket.id);
//             }
//         });
//     });
// };

// module.exports = chatSocket;

const mongoose = require('mongoose');
const Message = require('../models/messageModel');
const User = require('../models/userModel');
const Transaction = require('../models/transactionModel');

const chatSocket = (io) => {
    const activeChats = new Map();
    const socketRooms = new Map();
    const pendingCalls = new Map(); // gurujiId → call data (if Guruji not yet connected)

    io.on('connection', (socket) => {
        console.log(`Socket connected: ${socket.id}`);

        socket.on('join_chat', async ({ userId, gurujiId }) => {
            const room = [userId, gurujiId].sort().join('_');
            socket.join(room);

            if (!mongoose.Types.ObjectId.isValid(userId) ||
                !mongoose.Types.ObjectId.isValid(gurujiId)) {
                console.log(`Special room joined: ${room} (Skipping DB)`);
                return;
            }

            console.log(`User ${userId} joined room ${room}`);

            try {
                const history = await Message.find({
                    $or: [
                        { senderId: userId, receiverId: gurujiId },
                        { senderId: gurujiId, receiverId: userId }
                    ]
                }).sort({ timestamp: -1 }).limit(100).then(msgs => msgs.reverse());

                

                    

                // ✅ FIX: Send plain strings so Flutter can compare with widget.myId
                const plainHistory = history.map(msg => ({
                    senderId: msg.senderId.toString(),
                    receiverId: msg.receiverId.toString(),
                    message: msg.message,
                    timestamp: msg.timestamp,
                }));

                socket.emit('chat_history', plainHistory);
                console.log(`📜 Sent ${plainHistory.length} history messages to socket`);
            } catch (err) {
                console.error('Error fetching chat history:', err.message);
            }
        });

        // User requests to chat with Guruji
        socket.on('request_chat', ({ userId, gurujiId, userName }) => {
            const room = [userId, gurujiId].sort().join('_');
            console.log(`📨 Chat request from ${userId} to Guruji ${gurujiId}`);

            const gurujiRoom = io.sockets.adapter.rooms.get(`guruji_${gurujiId}`);
            console.log(`👥 Sockets in guruji room:`, gurujiRoom ? [...gurujiRoom] : 'EMPTY');

            if (!gurujiRoom || gurujiRoom.size === 0) {
                socket.emit('request_rejected', { reason: 'Guruji is currently offline.' });
                console.log(`❌ Guruji ${gurujiId} is offline - rejecting request`);
                return;
            }

            io.to(`guruji_${gurujiId}`).emit('incoming_request', {
                userId,
                userName: userName || 'A User',
                room
            });
        });

        // Guruji registers their personal room to receive requests
        socket.on('register_guruji', async ({ gurujiId }) => {
            socket.join(`guruji_${gurujiId}`);
            socket.data.gurujiId = gurujiId; // remember for disconnect
            console.log(`✅ Guruji ${gurujiId} is online and waiting`);
            // Update DB so user list shows correct online status
            try {
                await User.findByIdAndUpdate(gurujiId, { isOnline: true });
            } catch (e) {
                console.error('Failed to mark guruji online:', e.message);
            }
            // Forward any call that arrived while Guruji was reconnecting
            if (pendingCalls.has(gurujiId)) {
                const pending = pendingCalls.get(gurujiId);
                socket.emit('incoming_call', pending);
                pendingCalls.delete(gurujiId);
                console.log(`📞 Forwarded pending ${pending.callType} call to guruji ${gurujiId}`);
            }
        });

        // Guruji accepts the request
        socket.on('accept_request', ({ userId, gurujiId }) => {
            const room = [userId, gurujiId].sort().join('_');
            console.log(`✅ Guruji accepted request from ${userId}`);
            io.to(room).emit('request_accepted', { userId, gurujiId });
        });

        // Guruji rejects the request
        socket.on('reject_request', ({ userId, gurujiId }) => {
            const room = [userId, gurujiId].sort().join('_');
            console.log(`❌ Guruji rejected request from ${userId}`);
            io.to(room).emit('request_rejected', { reason: 'Guruji is unavailable.' });
        });

        // Only USER device should emit start_chat
        socket.on('start_chat', async ({ userId, gurujiId }) => {
            const room = [userId, gurujiId].sort().join('_');

            if (!mongoose.Types.ObjectId.isValid(userId) ||
                !mongoose.Types.ObjectId.isValid(gurujiId)) {
                return;
            }

            try {
                const user = await User.findById(userId);
                if (!user || user.role !== 'user') {
                    console.log(`Billing rejected - not a user role`);
                    return;
                }

                const guruji = await User.findById(gurujiId).select('pricePerMin');
                const ratePerMin = (guruji && guruji.pricePerMin > 0) ? guruji.pricePerMin : 15;

                if (user.walletBalance < ratePerMin) {
                    socket.emit('chat_ended', 'Insufficient balance.');
                    return;
                }

                if (activeChats.has(room)) {
                    console.log(`Timer already running for room ${room}`);
                    return;
                }

                socketRooms.set(socket.id, { room, userId, gurujiId });
                console.log(`💰 Billing started for room ${room} at ₹${ratePerMin}/min`);

                const timer = setInterval(async () => {
                    try {
                        const updatedUser = await User.findById(userId);

                        if (!updatedUser || updatedUser.walletBalance < ratePerMin) {
                            io.to(room).emit('chat_ended', 'Insufficient balance. Please recharge your wallet.');
                            clearInterval(timer);
                            activeChats.delete(room);
                            console.log(`Chat ended - insufficient balance for ${userId}`);
                            return;
                        }

                        updatedUser.walletBalance -= ratePerMin;
                        await updatedUser.save();

                        await Transaction.create({
                            userId,
                            gurujiId,
                            amount: ratePerMin,
                            type: 'debit',
                            reason: 'chat_with_guruji'
                        });

                        io.to(room).emit('balance_update', updatedUser.walletBalance);
                        console.log(`💸 Deducted ₹${ratePerMin} from ${userId}. Remaining: ${updatedUser.walletBalance}`);

                    } catch (err) {
                        console.error('Billing error:', err.message);
                    }
                }, 60000);

                activeChats.set(room, timer);
            } catch (err) {
                console.error('start_chat error:', err.message);
            }
        });

        // Stop billing manually
        socket.on('end_chat', ({ userId, gurujiId }) => {
            const room = [userId, gurujiId].sort().join('_');
            if (activeChats.has(room)) {
                clearInterval(activeChats.get(room));
                activeChats.delete(room);
                console.log(`🛑 Chat manually ended for room ${room}`);
            }
            io.to(room).emit('chat_ended', { reason: 'Session ended by participant' });
        });

        socket.on('incoming_call', (data) => {
            const { gurujiId, userId, userName, callType, channelName, token } = data;
            const gurujiRoom = io.sockets.adapter.rooms.get(`guruji_${gurujiId}`);
            if (!gurujiRoom || gurujiRoom.size === 0) {
                // Guruji not yet connected/registered — store and forward when they reconnect
                pendingCalls.set(gurujiId, { userId, userName, callType, channelName, token });
                console.log(`⏳ Guruji ${gurujiId} not connected — storing pending ${callType} call`);
            } else {
                io.to(`guruji_${gurujiId}`).emit('incoming_call', { userId, userName, callType, channelName, token });
                console.log(`📞 ${callType} call from ${userName} to guruji ${gurujiId}`);
            }
        });

        socket.on('send_message', async (data) => {
            const { senderId, receiverId, message } = data;
            const room = [senderId, receiverId].sort().join('_');

            if (!mongoose.Types.ObjectId.isValid(senderId) ||
                !mongoose.Types.ObjectId.isValid(receiverId)) {
                const newMessage = { senderId, receiverId, message, timestamp: new Date() };
                io.to(room).emit('receive_message', newMessage);
                return;
            }

            try {
                const newMessage = await Message.create({ senderId, receiverId, message });

                // ✅ FIX: Emit plain strings so Flutter isMe check works correctly
                io.to(room).emit('receive_message', {
                    senderId: newMessage.senderId.toString(),
                    receiverId: newMessage.receiverId.toString(),
                    message: newMessage.message,
                    timestamp: newMessage.timestamp,
                });
            } catch (err) {
                console.error('send_message error:', err.message);
            }
        });

        // Auto cleanup on disconnect
        socket.on('disconnect', async () => {
            console.log(`Socket disconnected: ${socket.id}`);
            // Mark guruji offline in DB when their socket drops
            if (socket.data.gurujiId) {
                try {
                    await User.findByIdAndUpdate(socket.data.gurujiId, { isOnline: false });
                    console.log(`📴 Guruji ${socket.data.gurujiId} marked offline`);
                } catch (e) {
                    console.error('Failed to mark guruji offline:', e.message);
                }
            }
            if (socketRooms.has(socket.id)) {
                const { room } = socketRooms.get(socket.id);
                if (activeChats.has(room)) {
                    clearInterval(activeChats.get(room));
                    activeChats.delete(room);
                    console.log(`🛑 Timer cleared on disconnect for room ${room}`);
                }
                socketRooms.delete(socket.id);
            }
        });
    });
};

module.exports = chatSocket;