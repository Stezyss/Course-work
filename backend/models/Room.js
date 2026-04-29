const mongoose = require('mongoose');

const roomSchema = new mongoose.Schema({
    player1: { type: mongoose.Schema.Types.ObjectId, ref: 'user_data', default: null },
    player1Username: { type: String, required: true },
    role1: { type: String, enum: ['white', 'black'], required: true },
    rating1: { type: Number, default: 1200 },
    player2: { type: mongoose.Schema.Types.ObjectId, ref: 'user_data', default: null },
    player2Username: { type: String, default: null },
    role2: { type: String, enum: ['white', 'black'], default: null },
    rating2: { type: Number, default: 0 },
    passwordHash: { type: String, default: null },
    gamemode: { type: String, enum: ['rapid', 'classical', 'blitz', 'no-time'], required: true },
    status: { type: String, enum: ['waiting', 'ready', 'playing'], default: 'waiting' },
    watchers: [{ type: String }],
    createdAt: { type: Date, default: Date.now }
});

module.exports = mongoose.model('room', roomSchema);