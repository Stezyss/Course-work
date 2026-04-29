const mongoose = require('mongoose');

const historySchema = new mongoose.Schema({
    white: { type: String, required: true },
    black: { type: String, required: true },
    mode: { type: String, required: true },
    result: { type: String, enum: ['1-0', '0-1', '1/2-1/2'], required: true },
    reason: { type: String },
    pgn: { type: String, required: true },
    ratingChangeWhite: { type: Number, default: 0 },
    ratingChangeBlack: { type: Number, default: 0 },
    createdAt: { type: Date, default: Date.now }
});

module.exports = mongoose.model('game_history', historySchema);