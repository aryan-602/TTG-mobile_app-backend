/**
 * Seed script: creates 3 Gurujis + 3 Users for testing.
 * Run once: node scripts/seedUsers.js
 * Safe to re-run — uses upsert so existing records are not duplicated.
 */

require('dotenv').config({ path: require('path').join(__dirname, '../.env') });
const mongoose = require('mongoose');
const User = require('../src/models/userModel');

const GURUJIS = [
  {
    phone: '1234567890',
    name: 'Guruji Ayush',
    role: 'guruji',
    email: '1234567890@talktoguru.app',
    experience: '5 years',
    specializations: 'Vedic Astrology, Numerology',
    pricePerMin: 15,
    voiceCallRate: 20,
    videoCallRate: 50,
    walletBalance: 0,
    isOnline: false,
  },
  {
    phone: '9638527410',
    name: 'Guruji Prajwal',
    role: 'guruji',
    email: '9638527410@talktoguru.app',
    experience: '8 years',
    specializations: 'Tarot, Palmistry',
    pricePerMin: 20,
    voiceCallRate: 25,
    videoCallRate: 60,
    walletBalance: 0,
    isOnline: false,
  },
  {
    phone: '3698521470',
    name: 'Guruji Kunal',
    role: 'guruji',
    email: '3698521470@talktoguru.app',
    experience: '10 years',
    specializations: 'Vastu Shastra, Meditation',
    pricePerMin: 25,
    voiceCallRate: 30,
    videoCallRate: 70,
    walletBalance: 0,
    isOnline: false,
  },
];

const USERS = [
  {
    phone: '9569382770',
    name: 'Aryan',
    role: 'user',
    email: '9569382770@talktoguru.app',
    walletBalance: 500,
  },
  {
    phone: '1593574620',
    name: 'Tester 2',
    role: 'user',
    email: '1593574620@talktoguru.app',
    walletBalance: 500,
  },
  {
    phone: '7539514620',
    name: 'Tester 3',
    role: 'user',
    email: '7539514620@talktoguru.app',
    walletBalance: 500,
  },
  {
    phone: '8520369741',
    name: 'Tester 4',
    role: 'user',
    email: '8520369741@talktoguru.app',
    walletBalance: 500,
  },
];

async function seed() {
  await mongoose.connect(process.env.MONGODB_URI);
  console.log('Connected to MongoDB');

  for (const g of GURUJIS) {
    const result = await User.findOneAndUpdate(
      { phone: g.phone },
      { $setOnInsert: g },
      { upsert: true, new: true }
    );
    console.log(`✅ Guruji: ${g.name} (${g.phone}) — ${result._id}`);
  }

  for (const u of USERS) {
    const result = await User.findOneAndUpdate(
      { phone: u.phone },
      { $setOnInsert: u },
      { upsert: true, new: true }
    );
    console.log(`✅ User: ${u.name} (${u.phone}) — ${result._id}`);
  }

  await mongoose.disconnect();
  console.log('\nDone! All accounts created.');
}

seed().catch((e) => { console.error(e); process.exit(1); });
