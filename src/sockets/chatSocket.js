const mongoose = require('mongoose');
const Message = require('../models/messageModel');
const User = require('../models/userModel');
const Transaction = require('../models/transactionModel');
const CallSession = require('../models/callSessionModel');

const chatSocket = (io, admin) => {
    const activeChats = new Map();
    const socketRooms = new Map();
    const pendingCalls = new Map();        // gurujiId → call data
    const pendingChatRequests = new Map(); // gurujiId → chat request data

    // Active call billing timers: key = call room string
    const activeCallBilling = new Map();
    // Map socket.id → call billing data for cleanup on disconnect
    const socketCallRooms = new Map();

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
                    message: msg.message || '',
                    mediaUrl: msg.mediaUrl,
                    mediaType: msg.mediaType,
                    timestamp: msg.timestamp,
                }));

                socket.emit('chat_history', plainHistory);
                console.log(`📜 Sent ${plainHistory.length} history messages to socket`);
            } catch (err) {
                console.error('Error fetching chat history:', err.message);
            }
        });

        // Helper: send FCM notification to a guruji
        // `tag` lets repeated pushes for the same call/request (e.g. the voice
        // and video call screens' retry timer, which re-notifies every 8s
        // until answered) replace the previous Android notification instead
        // of stacking a new one each time.
        const sendFcmToGuruji = async (gurujiId, title, body, data, tag) => {
            if (!admin) return;
            try {
                const gurujiUser = await User.findById(gurujiId).select('fcmToken');
                if (gurujiUser?.fcmToken) {
                    await admin.messaging().send({
                        token: gurujiUser.fcmToken,
                        notification: { title, body },
                        data,
                        android: { priority: 'high', ...(tag ? { notification: { tag } } : {}) },
                    });
                    console.log(`🔔 FCM sent to guruji ${gurujiId}: ${title}`);
                }
            } catch (e) {
                console.error('FCM send error:', e.message);
            }
        };

        // User requests to chat with Guruji
        socket.on('request_chat', async ({ userId, gurujiId, userName }) => {
            const room = [userId, gurujiId].sort().join('_');
            console.log(`📨 Chat request from ${userId} to Guruji ${gurujiId}`);

            const gurujiForCheck = await User.findById(gurujiId).select('acceptChats pricePerMin');
            if (gurujiForCheck && gurujiForCheck.acceptChats === false) {
                io.to(room).emit('request_rejected', { reason: 'Guruji is not accepting chats right now.' });
                console.log(`🚫 Chat request blocked — guruji ${gurujiId} has chats turned off`);
                return;
            }

            // Require at least 5 minutes of balance at this guruji's rate before
            // a chat session can even be requested.
            const requestingUser = await User.findById(userId).select('walletBalance');
            const chatRate = gurujiForCheck ? gurujiForCheck.pricePerMin : 0;
            if (requestingUser && chatRate && requestingUser.walletBalance < chatRate * 5) {
                io.to(room).emit('request_rejected', { reason: `You need at least ₹${chatRate * 5} in your wallet (5 minutes) to start this chat.` });
                console.log(`🚫 Chat request blocked — ${userId} has insufficient balance for ${gurujiId}`);
                return;
            }

            const gurujiRoom = io.sockets.adapter.rooms.get(`guruji_${gurujiId}`);
            console.log(`👥 Sockets in guruji room:`, gurujiRoom ? [...gurujiRoom] : 'EMPTY');

            const fcmData = {
                type: 'incoming_request',
                userId: userId || '',
                userName: userName || '',
                gurujiId: gurujiId || '',
            };

            if (!gurujiRoom || gurujiRoom.size === 0) {
                // Guruji socket offline — send FCM + store pending (don't reject)
                console.log(`⏳ Guruji ${gurujiId} not connected — storing pending chat request`);
                pendingChatRequests.set(gurujiId, { userId, userName, room, storedAt: Date.now() });
                await sendFcmToGuruji(gurujiId,
                    'Incoming Chat Request',
                    `${userName || 'A User'} wants to chat with you`,
                    fcmData);
                return;
            }

            // Socket is connected — forward immediately + send FCM for background visibility
            io.to(`guruji_${gurujiId}`).emit('incoming_request', { userId, userName: userName || 'A User', room });
            await sendFcmToGuruji(gurujiId,
                'Incoming Chat Request',
                `${userName || 'A User'} wants to chat with you`,
                fcmData);
        });

        // Guruji registers their personal room to receive requests
        socket.on('register_guruji', async ({ gurujiId }) => {
            socket.join(`guruji_${gurujiId}`);
            socket.data.gurujiId = gurujiId; // remember for disconnect
            console.log(`✅ Guruji ${gurujiId} is online and waiting`);
            // Update DB so user list shows correct online status, and grab current availability
            // so any pending request queued before a toggle was flipped off doesn't slip through.
            let guruji;
            try {
                guruji = await User.findByIdAndUpdate(
                    gurujiId,
                    { isOnline: true },
                    { new: true }
                ).select('acceptCalls acceptChats acceptVideo');
            } catch (e) {
                console.error('Failed to mark guruji online:', e.message);
            }
            // Forward a pending call only if it arrived within the last 90 seconds AND the service is still enabled
            if (pendingCalls.has(gurujiId)) {
                const pending = pendingCalls.get(gurujiId);
                const ageMs = Date.now() - (pending.storedAt || 0);
                pendingCalls.delete(gurujiId);
                const serviceStillEnabled = !guruji || (pending.callType === 'video' ? guruji.acceptVideo !== false : guruji.acceptCalls !== false);
                if (ageMs <= 90000 && serviceStillEnabled) {
                    socket.emit('incoming_call', pending);
                    console.log(`📞 Forwarded pending ${pending.callType} call to guruji ${gurujiId} (age: ${Math.round(ageMs/1000)}s)`);
                } else if (!serviceStillEnabled) {
                    console.log(`🚫 Discarded pending ${pending.callType} call for guruji ${gurujiId} — service now disabled`);
                } else {
                    console.log(`🗑️  Discarded stale pending call for guruji ${gurujiId} (age: ${Math.round(ageMs/1000)}s)`);
                }
            }
            // Forward a pending chat request within the last 2 minutes AND chats still enabled
            if (pendingChatRequests.has(gurujiId)) {
                const pending = pendingChatRequests.get(gurujiId);
                const ageMs = Date.now() - (pending.storedAt || 0);
                pendingChatRequests.delete(gurujiId);
                const chatsStillEnabled = !guruji || guruji.acceptChats !== false;
                if (ageMs <= 120000 && chatsStillEnabled) {
                    socket.emit('incoming_request', { userId: pending.userId, userName: pending.userName, room: pending.room });
                    console.log(`📨 Forwarded pending chat request to guruji ${gurujiId} (age: ${Math.round(ageMs/1000)}s)`);
                } else if (!chatsStillEnabled) {
                    console.log(`🚫 Discarded pending chat request for guruji ${gurujiId} — chats now disabled`);
                }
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

        // ─────────────────────────────────────────────────────────────
        // ✅ INCOMING CALL — notify guruji or store as pending + FCM
        // ─────────────────────────────────────────────────────────────
        socket.on('incoming_call', async (data) => {
            const { gurujiId, userId, userName, callType, channelName, token } = data;

            const gurujiForCallCheck = await User.findById(gurujiId).select('acceptCalls acceptVideo');
            const serviceDisabled = gurujiForCallCheck && (
                (callType === 'video' && gurujiForCallCheck.acceptVideo === false) ||
                (callType !== 'video' && gurujiForCallCheck.acceptCalls === false)
            );
            if (serviceDisabled) {
                socket.emit('call_billing_end', { reason: `Guruji is not accepting ${callType === 'video' ? 'video calls' : 'calls'} right now.` });
                console.log(`🚫 ${callType} call blocked — guruji ${gurujiId} has this service turned off`);
                return;
            }

            const gurujiRoom = io.sockets.adapter.rooms.get(`guruji_${gurujiId}`);
            if (!gurujiRoom || gurujiRoom.size === 0) {
                // Guruji not yet connected — try FCM push, then store pending
                console.log(`⏳ Guruji ${gurujiId} not connected — storing pending ${callType} call`);
                pendingCalls.set(gurujiId, { userId, userName, callType, channelName, token, storedAt: Date.now() });

                // Send FCM push if token exists
                if (admin) {
                    try {
                        const gurujiUser = await User.findById(gurujiId).select('fcmToken');
                        if (gurujiUser && gurujiUser.fcmToken) {
                            await admin.messaging().send({
                                token: gurujiUser.fcmToken,
                                notification: {
                                    title: `Incoming ${callType === 'video' ? 'Video' : 'Voice'} Call`,
                                    body: `from ${userName || 'A User'}`,
                                },
                                data: {
                                    type: 'incoming_call',
                                    callType: callType || 'voice',
                                    userId: userId || '',
                                    userName: userName || '',
                                    channelName: channelName || '',
                                    token: token || '',
                                    gurujiId: gurujiId || '',
                                },
                                android: { priority: 'high', notification: { tag: channelName || gurujiId } },
                            });
                            console.log(`🔔 FCM push sent to guruji ${gurujiId}`);
                        }
                    } catch (fcmErr) {
                        console.error('FCM send error:', fcmErr.message);
                    }
                }
            } else {
                io.to(`guruji_${gurujiId}`).emit('incoming_call', { userId, userName, callType, channelName, token });
                console.log(`📞 ${callType} call from ${userName} to guruji ${gurujiId}`);
                // Also send FCM so notification shows when app is in background
                await sendFcmToGuruji(gurujiId,
                    `Incoming ${callType === 'video' ? 'Video' : 'Voice'} Call`,
                    `from ${userName || 'A User'}`,
                    {
                        type: 'incoming_call',
                        callType: callType || 'voice',
                        userId: userId || '',
                        userName: userName || '',
                        channelName: channelName || '',
                        token: token || '',
                        gurujiId: gurujiId || '',
                    },
                    channelName || gurujiId);
            }
        });

        // ─────────────────────────────────────────────────────────────
        // ✅ CANCEL CALL — user navigated away before guruji answered
        // ─────────────────────────────────────────────────────────────
        socket.on('cancel_call', ({ gurujiId }) => {
            if (pendingCalls.has(gurujiId)) {
                pendingCalls.delete(gurujiId);
                console.log(`❌ Pending call cancelled for guruji ${gurujiId}`);
            }
        });

        // ─────────────────────────────────────────────────────────────
        // ✅ START CALL BILLING (emitted by user when remote joins Agora)
        // ─────────────────────────────────────────────────────────────
        socket.on('start_call_billing', async ({ userId, gurujiId, callType }) => {
            if (!mongoose.Types.ObjectId.isValid(userId) ||
                !mongoose.Types.ObjectId.isValid(gurujiId)) {
                return;
            }

            const callRoom = `call_${[userId, gurujiId].sort().join('_')}_${callType}`;

            if (activeCallBilling.has(callRoom)) {
                console.log(`Call billing already running for ${callRoom}`);
                return;
            }

            try {
                const user = await User.findById(userId);
                if (!user || user.role !== 'user') {
                    console.log(`Call billing rejected - not a user role`);
                    return;
                }

                const guruji = await User.findById(gurujiId).select('voiceCallRate videoCallRate');
                const ratePerMin = callType === 'video'
                    ? ((guruji && guruji.videoCallRate > 0) ? guruji.videoCallRate : 50)
                    : ((guruji && guruji.voiceCallRate > 0) ? guruji.voiceCallRate : 20);

                if (user.walletBalance < ratePerMin) {
                    socket.emit('call_billing_end', { reason: 'Insufficient balance.' });
                    return;
                }

                // Store call data on socket for cleanup on disconnect
                const callData = { callRoom, userId, gurujiId, callType, ratePerMin, startedAt: new Date(), minsElapsed: 0 };
                socketCallRooms.set(socket.id, callData);

                console.log(`📞💰 Call billing started: ${callRoom} at ₹${ratePerMin}/min`);

                const timer = setInterval(async () => {
                    try {
                        const updatedUser = await User.findById(userId);
                        if (!updatedUser || updatedUser.walletBalance < ratePerMin) {
                            // Save call session before ending
                            const cd = socketCallRooms.get(socket.id);
                            if (cd) {
                                await CallSession.create({
                                    userId,
                                    gurujiId,
                                    callType,
                                    durationMins: cd.minsElapsed,
                                    totalCost: cd.minsElapsed * ratePerMin,
                                    ratePerMin,
                                    startedAt: cd.startedAt,
                                    endedAt: new Date(),
                                });
                            }
                            clearInterval(timer);
                            activeCallBilling.delete(callRoom);
                            socketCallRooms.delete(socket.id);
                            socket.emit('call_billing_end', { reason: 'Insufficient balance.' });
                            console.log(`📞🛑 Call billing ended - insufficient balance for ${userId}`);
                            return;
                        }

                        updatedUser.walletBalance -= ratePerMin;
                        await updatedUser.save();

                        await Transaction.create({
                            userId,
                            gurujiId,
                            amount: ratePerMin,
                            type: 'debit',
                            reason: `${callType}_call_with_guruji`,
                        });

                        // Increment minutes elapsed
                        const cd = socketCallRooms.get(socket.id);
                        if (cd) cd.minsElapsed += 1;

                        socket.emit('balance_update', updatedUser.walletBalance);
                        console.log(`📞💸 Deducted ₹${ratePerMin} (${callType} call) from ${userId}. Remaining: ${updatedUser.walletBalance}`);

                    } catch (err) {
                        console.error('Call billing error:', err.message);
                    }
                }, 60000);

                activeCallBilling.set(callRoom, timer);

            } catch (err) {
                console.error('start_call_billing error:', err.message);
            }
        });

        // ─────────────────────────────────────────────────────────────
        // ✅ END CALL BILLING (emitted by user when call ends)
        // ─────────────────────────────────────────────────────────────
        socket.on('end_call_billing', async ({ userId, gurujiId, callType }) => {
            const callRoom = `call_${[userId, gurujiId].sort().join('_')}_${callType}`;

            if (activeCallBilling.has(callRoom)) {
                clearInterval(activeCallBilling.get(callRoom));
                activeCallBilling.delete(callRoom);
                console.log(`📞🛑 Call billing manually ended: ${callRoom}`);
            }

            // Save call session
            const cd = socketCallRooms.get(socket.id);
            if (cd && cd.minsElapsed > 0) {
                try {
                    await CallSession.create({
                        userId,
                        gurujiId,
                        callType,
                        durationMins: cd.minsElapsed,
                        totalCost: cd.minsElapsed * cd.ratePerMin,
                        ratePerMin: cd.ratePerMin,
                        startedAt: cd.startedAt,
                        endedAt: new Date(),
                    });
                    console.log(`📋 Call session saved: ${cd.minsElapsed} min, ₹${cd.minsElapsed * cd.ratePerMin}`);
                } catch (err) {
                    console.error('Error saving call session:', err.message);
                }
            }
            socketCallRooms.delete(socket.id);
        });

        socket.on('typing', ({ senderId, receiverId }) => {
            const room = [senderId, receiverId].sort().join('_');
            socket.to(room).emit('user_typing', { senderId });
        });

        socket.on('stop_typing', ({ senderId, receiverId }) => {
            const room = [senderId, receiverId].sort().join('_');
            socket.to(room).emit('user_stop_typing', { senderId });
        });

        socket.on('send_message', async (data) => {
            const { senderId, receiverId, message, mediaUrl, mediaType } = data;
            const room = [senderId, receiverId].sort().join('_');

            if (!mongoose.Types.ObjectId.isValid(senderId) ||
                !mongoose.Types.ObjectId.isValid(receiverId)) {
                const newMessage = { senderId, receiverId, message: message || '', mediaUrl, mediaType, timestamp: new Date() };
                io.to(room).emit('receive_message', newMessage);
                return;
            }

            try {
                const msgData = { senderId, receiverId, message: message || '' };
                if (mediaUrl) { msgData.mediaUrl = mediaUrl; msgData.mediaType = mediaType; }
                const newMessage = await Message.create(msgData);

                io.to(room).emit('receive_message', {
                    senderId: newMessage.senderId.toString(),
                    receiverId: newMessage.receiverId.toString(),
                    message: newMessage.message,
                    mediaUrl: newMessage.mediaUrl,
                    mediaType: newMessage.mediaType,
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
                    console.log(`🛑 Chat timer cleared on disconnect for room ${room}`);
                }
                // Notify the other participant even if 'end_chat' never made it
                // to the server before this socket disconnected (race condition).
                io.to(room).emit('chat_ended', { reason: 'Participant disconnected' });
                socketRooms.delete(socket.id);
            }
            // Clean up call billing on disconnect
            if (socketCallRooms.has(socket.id)) {
                const cd = socketCallRooms.get(socket.id);
                if (activeCallBilling.has(cd.callRoom)) {
                    clearInterval(activeCallBilling.get(cd.callRoom));
                    activeCallBilling.delete(cd.callRoom);
                    console.log(`📞🛑 Call billing cleared on disconnect for ${cd.callRoom}`);
                }
                // Save partial session if any minutes elapsed
                if (cd.minsElapsed > 0) {
                    try {
                        await CallSession.create({
                            userId: cd.userId,
                            gurujiId: cd.gurujiId,
                            callType: cd.callType,
                            durationMins: cd.minsElapsed,
                            totalCost: cd.minsElapsed * cd.ratePerMin,
                            ratePerMin: cd.ratePerMin,
                            startedAt: cd.startedAt,
                            endedAt: new Date(),
                        });
                    } catch (e) {
                        console.error('Error saving call session on disconnect:', e.message);
                    }
                }
                socketCallRooms.delete(socket.id);
            }
        });
    });
};

module.exports = chatSocket;
