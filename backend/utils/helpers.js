const User = require('../models/User'); // Используем модель User

const getPlayersPayload = (dbRoom) => {
    const isW1 = dbRoom.role1 === 'white';
    return {
        white: { name: isW1 ? dbRoom.player1Username : dbRoom.player2Username, rating: isW1 ? dbRoom.rating1 : dbRoom.rating2 },
        black: { name: !isW1 ? dbRoom.player1Username : dbRoom.player2Username, rating: !isW1 ? dbRoom.rating1 : dbRoom.rating2 }
    };
};

const parseMode = (mode) => {
    switch (mode) {
        case 'rapid': return { time: 10 * 60 * 1000, inc: 5 * 1000 };
        case 'classical': return { time: 90 * 60 * 1000, inc: 30 * 1000 };
        case 'blitz': return { time: 3 * 60 * 1000, inc: 2 * 1000 };
        default: return { time: null, inc: null };
    }
};

const getKFactor = (rating, gamesPlayed) => {
    if (gamesPlayed < 20) return 40;
    if (rating < 2000) return 32;
    if (rating < 2400) return 24;
    return 16;
};

const updateRating = async (whiteUsername, blackUsername, resultWhite, mode) => {
    try {
        const wUser = await User.findOne({ username: whiteUsername });
        const bUser = await User.findOne({ username: blackUsername });

        let wChange = 0;
        let bChange = 0;

        // ✅ 1. Меняем РЕЙТИНГ только если ОБА игрока зарегистрированы
        if (wUser && bUser) {
            const rw = wUser.rating; 
            const rb = bUser.rating;
            
            const ew = 1 / (1 + Math.pow(10, (rb - rw) / 400));
            const eb = 1 / (1 + Math.pow(10, (rw - rb) / 400));
            
            const Kw = getKFactor(rw, wUser.statistics.gamesPlayed);
            const Kb = getKFactor(rb, bUser.statistics.gamesPlayed);

            const resultBlack = resultWhite === 1 ? 0 : (resultWhite === 0 ? 1 : 0.5);
            
            const newRw = Math.round(rw + Kw * (resultWhite - ew));
            const newRb = Math.round(rb + Kb * (resultBlack - eb));
            
            const finalRw = Math.max(100, newRw);
            const finalRb = Math.max(100, newRb);

            wChange = finalRw - rw;
            bChange = finalRb - rb;

            wUser.rating = finalRw; 
            bUser.rating = finalRb;
        }

        // ✅ 2. Обновляем СТАТИСТИКУ белых (если это авторизованный игрок)
        if (wUser) {
            wUser.statistics.gamesPlayed++; 
            if (resultWhite === 1) wUser.statistics.wins++; 
            else if (resultWhite === 0) wUser.statistics.losses++; 
            else wUser.statistics.draws++;

            wUser.statistics.winRate = (wUser.statistics.wins / wUser.statistics.gamesPlayed) * 100;
            if (wUser.rating > (wUser.statistics.bestRating || 0)) wUser.statistics.bestRating = wUser.rating;
            wUser.statistics.lastGameDate = new Date();

            if (mode && wUser.modeStats && wUser.modeStats[mode] !== undefined) {
                wUser.modeStats[mode].games += 1;
                if (resultWhite === 1) wUser.modeStats[mode].wins += 1;
                wUser.markModified(`modeStats.${mode}`);
            }
            await wUser.save(); 
        }
        
        // ✅ 3. Обновляем СТАТИСТИКУ черных (если это авторизованный игрок)
        if (bUser) {
            const resultBlack = resultWhite === 1 ? 0 : (resultWhite === 0 ? 1 : 0.5);
            bUser.statistics.gamesPlayed++; 
            if (resultBlack === 1) bUser.statistics.wins++; 
            else if (resultBlack === 0) bUser.statistics.losses++; 
            else bUser.statistics.draws++;

            bUser.statistics.winRate = (bUser.statistics.wins / bUser.statistics.gamesPlayed) * 100;
            if (bUser.rating > (bUser.statistics.bestRating || 0)) bUser.statistics.bestRating = bUser.rating;
            bUser.statistics.lastGameDate = new Date();

            if (mode && bUser.modeStats && bUser.modeStats[mode] !== undefined) {
                bUser.modeStats[mode].games += 1;
                if (resultBlack === 1) bUser.modeStats[mode].wins += 1;
                bUser.markModified(`modeStats.${mode}`);
            }
            await bUser.save();
        }
        
        return { wChange, bChange };
    } catch(e) { 
        console.error("ELO ERROR", e); 
        return { wChange: 0, bChange: 0 }; 
    }
};

module.exports = { getPlayersPayload, parseMode, updateRating };