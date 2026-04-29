// sockets/gameSocket.js
const jwt = require('jsonwebtoken');
const { Chess } = require('chess.js');
const Room = require('../models/Room');
const { activeGames } = require('../utils/store');
const { parseMode, updateRating, getPlayersPayload } = require('../utils/helpers');
const GameHistory = require('../models/GameHistory');

module.exports = (io) => {

    const endGame = async (roomId, reason, winnerColor = null) => {
        const game = activeGames.get(roomId);
        if (!game || game.status === 'finished') return;

        game.status = 'finished';
        let ratingChanges = { white: 0, black: 0 };
        let resultW = 0.5;
        if (winnerColor === 'white') resultW = 1;
        if (winnerColor === 'black') resultW = 0;

        if (game.players.white.username && game.players.black.username) {
            const changes = await updateRating(game.players.white.username, game.players.black.username, resultW, game.mode);
            ratingChanges = { white: changes.wChange, black: changes.bChange };
            try {
                await new GameHistory({
                    white: game.players.white.username,
                    black: game.players.black.username,
                    mode: game.mode,
                    result: resultW === 1 ? '1-0' : (resultW === 0 ? '0-1' : '1/2-1/2'),
                    reason: reason,
                    pgn: game.chess.pgn(),
                    ratingChangeWhite: ratingChanges.white,
                    ratingChangeBlack: ratingChanges.black
                }).save();
            } catch (e) { console.error("Ошибка сохранения истории:", e); }
        }

        io.to(roomId).emit('game:end', {
            reason, winnerColor, ratingChanges, winnerName: winnerColor ? game.players[winnerColor].username : null
        });

        setTimeout(async () => {
            if (activeGames.has(roomId) && activeGames.get(roomId).status === 'finished') {
                await Room.findByIdAndDelete(roomId);
                activeGames.delete(roomId);
            }
        }, 5 * 60 * 1000);
    };

    setInterval(() => {
        for (const [roomId, game] of activeGames.entries()) {
            if (game.status === 'playing' && game.mode !== 'no-time') {
                const turn = game.chess.turn() === 'w' ? 'white' : 'black';
                game.timers[turn] -= 1000;
                if (game.timers[turn] <= 0) {
                    game.timers[turn] = 0;
                    endGame(roomId, 'timeout', turn === 'white' ? 'black' : 'white');
                } else {
                    io.to(roomId).emit('game:time', game.timers);
                }
            }
        }
    }, 1000);

    io.use(async (socket, next) => {
        const token = socket.handshake.auth.token;
        if (!token) return next(new Error("Токен не предоставлен"));
        try {
            socket.user = jwt.verify(token, process.env.JWT_SECRET);
            next();
        } catch (err) {
            next(new Error("Неверный токен"));
        }
    });

    io.on('connection', (socket) => {
        socket.on('game:join', async ({ roomId }) => {
            const dbRoom = await Room.findById(roomId);
            if (!dbRoom) return;

            socket.join(roomId);
            const username = socket.user.username;
            let role = 'spectator';
            if (dbRoom.player1Username === username) role = dbRoom.role1;
            else if (dbRoom.player2Username === username) role = dbRoom.role2;

            socket.roomId = roomId;
            socket.role = role;

            if (role === 'spectator') {
                socket.join(`${roomId}_spectators`);
                if (!dbRoom.watchers.includes(username)) {
                    dbRoom.watchers.push(username);
                    await dbRoom.save();
                }
                io.to(roomId).emit('game:watchers-update', dbRoom.watchers.length);
            } else {
                socket.join(`${roomId}_players`);
            }

            if (!activeGames.has(roomId)) {
                const { time, inc } = parseMode(dbRoom.gamemode);
                activeGames.set(roomId, {
                    chess: new Chess(),
                    lastMove: null, // Храним последний ход для правильной подсветки у переподключившихся
                    mode: dbRoom.gamemode,
                    timers: { white: time, black: time, inc },
                    players: {
                        white: { username: null, ready: false },
                        black: { username: null, ready: false }
                    },
                    status: 'waiting',
                    disconnectTimeout: null
                });
            }

            const game = activeGames.get(roomId);

            if (dbRoom.player1Username && dbRoom.player2Username && game.status === 'waiting') {
                game.status = 'ready';
                dbRoom.status = 'ready';
                await dbRoom.save();
            }

            const pPayload = getPlayersPayload(dbRoom);
            game.players.white.username = pPayload.white.name;
            game.players.black.username = pPayload.black.name;

            if (role !== 'spectator' && game.disconnectTimeout) {
                clearTimeout(game.disconnectTimeout);
                game.disconnectTimeout = null;
                io.to(roomId).emit('game:reconnected', { username });
            }

            io.to(roomId).emit('game:players-update', pPayload);

            // ✅ 1. Отправляем текущее состояние ВСЕМ ОСТАЛЬНЫМ (им не нужно знать yourRole подключающегося)
            socket.to(roomId).emit('game:state', {
                fen: game.chess.fen(),
                lastMove: game.lastMove,
                timers: game.timers,
                status: game.status,
                readyStatus: { white: game.players.white.ready, black: game.players.black.ready }
            });

            // ✅ 2. Отправляем ПОЛНОЕ состояние ТОЛЬКО ПОДКЛЮЧАЮЩЕМУСЯ (включая его роль, одним пакетом!)
            socket.emit('game:state', {
                fen: game.chess.fen(),
                lastMove: game.lastMove,
                timers: game.timers,
                status: game.status,
                readyStatus: { white: game.players.white.ready, black: game.players.black.ready },
                yourRole: role === 'spectator' ? null : role
            });

            const targetChat = role === 'spectator' ? `${roomId}_spectators` : `${roomId}_players`;
            io.to(targetChat).emit('game:chat-message', {
                id: Date.now(), isSystem: true, text: `*${username}* присоединился к чату`
            });

            const sockets = await io.in(roomId).fetchSockets();
            io.to(roomId).emit('game:online-users', { users: sockets.map(s => s.user?.username).filter(Boolean) });
        });

        socket.on('game:ready', ({ roomId }) => {
            const game = activeGames.get(roomId);
            if (!game || socket.role === 'spectator') return;

            game.players[socket.role].ready = !game.players[socket.role].ready;

            io.to(roomId).emit('game:state', {
                readyStatus: { white: game.players.white.ready, black: game.players.black.ready },
                fen: game.chess.fen(),
                lastMove: game.lastMove,
                status: game.status
            });

            if (game.players.white.ready && game.players.black.ready && game.status !== 'playing') {
                game.status = 'playing';
                Room.findByIdAndUpdate(roomId, { status: 'playing' }).exec();

                io.to(roomId).emit('game:start', { fen: game.chess.fen(), timers: game.timers });
            }
        });

        socket.on('game:move', ({ roomId, move }) => {
            console.log("--- SERVER RECEIVE MOVE ---");
            console.log("Room:", roomId);
            console.log("Move object:", move); // <--- ВАЖНО: есть ли тут поле promotion?

            const game = activeGames.get(roomId);
            if (!game || game.status !== 'playing' || socket.role === 'spectator') return;

            const turn = game.chess.turn() === 'w' ? 'white' : 'black';
            if (socket.role !== turn) return;

            try {
                const result = game.chess.move(move);
                if (result) {
                    game.lastMove = move; // Сохраняем ход на сервере
                    if (game.mode !== 'no-time') game.timers[turn] += game.timers.inc;

                    io.to(roomId).emit('game:state', {
                        fen: game.chess.fen(),
                        lastMove: move,
                        timers: game.timers,
                        status: game.status
                    });

                    if (game.chess.isCheckmate()) endGame(roomId, 'checkmate', turn);
                    else if (game.chess.isDraw() || game.chess.isStalemate()) endGame(roomId, 'stalemate');
                }
            } catch (e) { }
        });

        socket.on('game:draw-offer', ({ roomId }) => {
            if (socket.role !== 'spectator') socket.to(roomId).emit('game:draw-offered', { by: socket.user.username });
        });
        socket.on('game:draw-reply', ({ roomId, accept }) => {
            if (socket.role !== 'spectator') accept ? endGame(roomId, 'draw') : socket.to(roomId).emit('game:draw-declined');
        });
        socket.on('game:surrender', ({ roomId }) => {
            if (socket.role !== 'spectator') endGame(roomId, 'surrender', socket.role === 'white' ? 'black' : 'white');
        });
        socket.on('game:rematch-offer', ({ roomId }) => {
            if (socket.role !== 'spectator') socket.to(roomId).emit('game:rematch-offered', { by: socket.user.username });
        });

        socket.on('game:rematch-reply', async ({ roomId, accept }) => {
            if (socket.role === 'spectator') return;
            const game = activeGames.get(roomId);
            if (!game) return;

            if (accept) {
                game.chess.reset();
                game.lastMove = null;
                const temp = game.players.white.username;
                game.players.white.username = game.players.black.username;
                game.players.black.username = temp;

                const { time } = parseMode(game.mode);
                game.timers.white = time; game.timers.black = time;
                game.players.white.ready = false; game.players.black.ready = false;
                game.status = 'ready';

                const sockets = await io.in(roomId).fetchSockets();
                sockets.forEach(s => {
                    if (s.user.username === game.players.white.username) s.role = 'white';
                    else if (s.user.username === game.players.black.username) s.role = 'black';
                });

                io.to(roomId).emit('game:rematch-started', { fen: game.chess.fen(), players: game.players });
            } else {
                io.to(roomId).emit('game:chat-message', { isSystem: true, text: "Противник отказался от реванша. Вы можете покинуть комнату в любой момент." });
            }
        });

        socket.on('game:chat-message', ({ roomId, text }) => {
            const roleStr = socket.role === 'spectator' ? 'наблюдатель' : (socket.role === 'white' ? 'белые' : 'черные');
            const targetChat = socket.role === 'spectator' ? `${roomId}_spectators` : `${roomId}_players`;
            io.to(targetChat).emit('game:chat-message', {
                id: Date.now() + Math.random(), username: socket.user.username, roleSuffix: `(${roleStr})`, text: text.trim(), timestamp: new Date()
            });
        });

        socket.on('disconnecting', async () => {
            for (const roomId of socket.rooms) {
                if (roomId === socket.id || roomId.includes('_')) continue;

                const game = activeGames.get(roomId);
                const dbRoom = await Room.findById(roomId);

                if (socket.role !== 'spectator') {
                    if (game && game.status === 'playing') {
                        io.to(roomId).emit('game:user-disconnected', { username: socket.user.username, time: 30 });
                        game.disconnectTimeout = setTimeout(() => {
                            endGame(roomId, 'disconnect', socket.role === 'white' ? 'black' : 'white');
                        }, 30000);
                    } else if (game && game.status === 'finished') {
                        game.players[socket.role].left = true;
                        io.to(roomId).emit('game:chat-message', { isSystem: true, text: `Игрок ${socket.user.username} покинул комнату.` });

                        if ((!game.players.white.username || game.players.white.left) &&
                            (!game.players.black.username || game.players.black.left)) {
                            if (dbRoom) await Room.findByIdAndDelete(roomId);
                            activeGames.delete(roomId);
                        }
                    } else if (dbRoom) {
                        if (dbRoom.player1Username === socket.user.username) {
                            await Room.findByIdAndDelete(roomId);
                            activeGames.delete(roomId);
                            io.to(roomId).emit('game:room-closed');
                        } else if (dbRoom.player2Username === socket.user.username) {
                            dbRoom.player2 = null; dbRoom.player2Username = null; dbRoom.role2 = null; dbRoom.status = 'waiting';
                            await dbRoom.save();
                            if (game) {
                                game.status = 'waiting';
                                game.players[socket.role].username = null;
                                game.players[socket.role].ready = false;
                            }
                            io.to(roomId).emit('game:players-update', getPlayersPayload(dbRoom));
                            io.to(roomId).emit('game:state', { status: 'waiting', readyStatus: { white: false, black: false } });
                        }
                    }
                }
                else if (socket.role === 'spectator' && dbRoom) {
                    dbRoom.watchers = dbRoom.watchers.filter(u => u !== socket.user.username);
                    await dbRoom.save();
                    io.to(roomId).emit('game:watchers-update', dbRoom.watchers.length);
                }
            }
        });
    });
};