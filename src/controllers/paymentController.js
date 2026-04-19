const Razorpay = require('razorpay');
const crypto = require('crypto');
const User = require('../models/userModel');
const Transaction = require('../models/transactionModel');

const razorpay = new Razorpay({
    key_id: process.env.RAZORPAY_KEY_ID,
    key_secret: process.env.RAZORPAY_KEY_SECRET,
});

// Create Order for Recharge
exports.createOrder = async (req, res) => {
    const { amount, userId } = req.body; // Amount in INR

    try {
        console.log('Creating order for:', { amount, userId });
        const options = {
            amount: amount * 100, // Razorpay takes amount in paise
            currency: 'INR',
            receipt: `rc_${userId.toString().slice(-10)}_${Date.now()}`,
        };

        const order = await razorpay.orders.create(options);
        console.log('Order created successfully:', order.id);
        res.status(200).json({ success: true, order });
    } catch (error) {
        const errMsg = error?.error?.description || error?.message || JSON.stringify(error);
        console.error('Razorpay Order Error:', errMsg, error);
        res.status(500).json({ success: false, message: errMsg });
    }
};

// Verify Payment and Update Wallet
exports.verifyPayment = async (req, res) => {
    const { razorpay_order_id, razorpay_payment_id, razorpay_signature, userId, amount } = req.body;

    const body = razorpay_order_id + "|" + razorpay_payment_id;
    const expectedSignature = crypto
        .createHmac('sha256', process.env.RAZORPAY_KEY_SECRET)
        .update(body.toString())
        .digest('hex');

    if (expectedSignature === razorpay_signature) {
        // Payment verified, update user balance
        const user = await User.findById(userId);
        if (user) {
            user.walletBalance += amount; // Add coins/tokens
            await user.save();

            // Log Transaction
            await Transaction.create({
                userId,
                amount,
                type: 'credit',
                reason: 'recharge',
                razorpayOrderId: razorpay_order_id,
                razorpayPaymentId: razorpay_payment_id
            });

            res.status(200).json({ success: true, message: 'Wallet updated successfully!', balance: user.walletBalance });
        } else {
            res.status(404).json({ success: false, message: 'User not found' });
        }
    } else {
        res.status(400).json({ success: false, message: 'Invalid payment signature' });
    }
};
