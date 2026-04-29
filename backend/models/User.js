const mongoose = require('mongoose');

const formSchema = new mongoose.Schema({
    username: { type: String, required: true, trim: true, unique: true },
    password: { type: String, required: true, trim: true },
    sessionId: { type: String },
    rating: { type: Number, default: 1200 },
    statistics: {
        gamesPlayed: { type: Number, default: 0 },
        wins: { type: Number, default: 0 },
        losses: { type: Number, default: 0 },
        draws: { type: Number, default: 0 },
        winRate: { type: Number, default: 0 },
        bestRating: { type: Number, default: 1200 },
        lastGameDate: { type: Date }
    },
    modeStats: {
        rapid: { games: { type: Number, default: 0 }, wins: { type: Number, default: 0 } },
        classical: { games: { type: Number, default: 0 }, wins: { type: Number, default: 0 } },
        blitz: { games: { type: Number, default: 0 }, wins: { type: Number, default: 0 } },
        'no-time': { games: { type: Number, default: 0 }, wins: { type: Number, default: 0 } }
    },
    createdAt: { type: Date, default: Date.now }
});

module.exports = mongoose.model('user_data', formSchema);