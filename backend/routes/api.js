const express = require('express');
const bcrypt = require('bcryptjs');
const crypto = require('crypto');
const User = require('../models/User');
const Room = require('../models/Room');
const { authMiddleware, generateToken } = require('../middleware/auth');
const { activeGames } = require('../utils/store');
const { getPlayersPayload } = require('../utils/helpers');
 const GameHistory = require('../models/GameHistory');

module.exports = (io) => {
    const router = express.Router();

    // Регистрация
    router.post('/register', async (req, res) => {
        const { username, password } = req.body;
        try {
            const existingUser = await User.findOne({ username: username.trim() });
            if (existingUser) {
                return res.status(400).json({ success: false, error: 'Пользователь уже существует' });
            }

            const hashedPassword = await bcrypt.hash(password, 10);
            const sessionId = crypto.randomUUID();
            
            const newForm = new User({ 
                username, 
                password: hashedPassword, 
                sessionId 
            });
            const savedForm = await newForm.save();
            
            const token = generateToken({ 
                userId: savedForm._id, 
                username: savedForm.username, 
                isGuest: false, 
                sessionId 
            });

            res.status(201).json({ 
                success: true, 
                token, 
                user: { username: savedForm.username, isGuest: false } 
            });
        } catch (err) {
            res.status(500).json({ success: false, error: err.message });
        }
    });
    
    // Авторизация
    router.post('/auth', async (req, res) => {
        const { username, password } = req.body;
        try {
            const existingUser = await User.findOne({ username: username.trim() });
            if (!existingUser) {
                return res.status(401).json({ success: false, error: 'Неверное имя или пароль' });
            }

            const isMatch = await bcrypt.compare(password, existingUser.password);
            if (isMatch) {
                const sessionId = crypto.randomUUID();
                existingUser.sessionId = sessionId;
                await existingUser.save();
                
                const token = generateToken({ 
                    userId: existingUser._id, 
                    username: existingUser.username, 
                    isGuest: false, 
                    sessionId 
                });

                res.status(200).json({ 
                    success: true, 
                    token, 
                    user: { username: existingUser.username, isGuest: false } 
                });
            } else {
                return res.status(401).json({ success: false, error: 'Неверное имя или пароль' });
            }
        } catch (err) {
            res.status(400).json({ success: false, error: err.message });
        }
    });
    
    // Вход для гостя
    router.post('/guest-login', async (req, res) => {
        try {
            const guestName = `Гость_${crypto.randomUUID().replace(/-/g, '').substring(0, 8).toUpperCase()}`;
            const token = generateToken({ username: guestName, isGuest: true });
            
            res.status(200).json({ 
                success: true, 
                username: guestName, 
                isGuest: true, 
                token 
            });
        } catch (err) {
            res.status(500).json({ success: false, error: 'Ошибка' });
        }
    });
    
    // Получение профиля
    router.get('/profile', authMiddleware, async (req, res) => {
        try {
            const user = await User.findById(req.user.userId).select('-password');
            if (!user) {
                return res.status(404).json({ success: false, error: 'Не найден' });
            }
            
            // ✅ Добавляем поиск истории партий
            const history = await GameHistory.find({ 
                $or: [{ white: user.username }, { black: user.username }] 
            }).sort({ createdAt: -1 }).limit(10);

            // ✅ Отправляем user и history
            res.status(200).json({ success: true, user, history });
        } catch (err) {
            res.status(500).json({ success: false, error: 'Ошибка' });
        }
    });
    
    // Получение списка комнат
    router.get('/rooms', authMiddleware, async (req, res) => {
        try {
            const rooms = await Room.find().lean();
            const formatted = rooms.map(r => ({
                id: r._id,
                player1: r.player1Username,
                role1: r.role1,
                rating1: r.rating1,
                player2: r.player2Username,
                role2: r.role2,
                rating2: r.rating2,
                gamemode: r.gamemode,
                status: r.status,
                watchers_count: r.watchers ? r.watchers.length : 0,
                hasPassword: !!r.passwordHash
            }));
            
            res.json({ success: true, rooms: formatted });
        } catch (err) {
            res.status(500).json({ success: false, error: err.message });
        }
    });
    
    // Создание комнаты
    router.post('/rooms', authMiddleware, async (req, res) => {
        try {
            const { gamemode, role, password } = req.body;
            let player1Id = null, rating1 = 1200, player1Username = req.user.username;
            
            if (!req.user.isGuest && req.user.userId) {
                const userDb = await User.findById(req.user.userId);
                if (userDb) {
                    player1Id = userDb._id;
                    rating1 = userDb.rating;
                }
            }
            
            let passwordHash = password?.trim() ? await bcrypt.hash(password.trim(), 10) : null;
            
            const newRoom = new Room({
                player1: player1Id,
                player1Username,
                role1: role,
                rating1,
                gamemode,
                passwordHash,
                status: 'waiting'
            });
            
            const saved = await newRoom.save();
            res.status(201).json({ success: true, roomId: saved._id });
        } catch (err) {
            res.status(500).json({ success: false, error: err.message });
        }
    });
    
    // Получение данных конкретной комнаты
    router.get('/rooms/:roomId', authMiddleware, async (req, res) => {
        try {
            const room = await Room.findById(req.params.roomId).lean();
            if (!room) {
                return res.status(404).json({ success: false, error: 'Комната не найдена' });
            }
            
            res.json({
                success: true,
                room: {
                    id: room._id,
                    player1: room.player1Username,
                    role1: room.role1,
                    rating1: room.rating1,
                    player2: room.player2Username,
                    role2: room.role2,
                    rating2: room.rating2,
                    gamemode: room.gamemode,
                    status: room.status,
                    watchers_count: room.watchers?.length || 0,
                    hasPassword: !!room.passwordHash
                }
            });
        } catch (err) {
            res.status(500).json({ success: false, error: err.message });
        }
    });
    
    // Присоединение к комнате
    router.post('/rooms/:roomId/join', authMiddleware, async (req, res) => {
        try {
            const { role } = req.body;
            const room = await Room.findById(req.params.roomId);
            
            if (!room) return res.status(404).json({ success: false, error: 'Комната не найдена' });
            if (room.player2) return res.status(400).json({ success: false, error: 'Место занято' });
            if (room.player1Username === req.user.username) return res.status(400).json({ success: false, error: 'Сам с собой' });
            
            const occupiedRoles = [room.role1];
            if (room.role2) occupiedRoles.push(room.role2);
            if (occupiedRoles.includes(role)) return res.status(400).json({ success: false, error: 'Сторона занята' });
            
            let player2Id = null, rating2 = 1200, player2Username = req.user.username;
            if (!req.user.isGuest && req.user.userId) {
                const userDb = await User.findById(req.user.userId);
                if (userDb) {
                    player2Id = userDb._id;
                    rating2 = userDb.rating;
                }
            }
            
            room.player2 = player2Id;
            room.player2Username = player2Username;
            room.role2 = role;
            room.rating2 = rating2;
            room.status = 'ready';
            
            await room.save();
            res.json({ success: true, room });
        } catch (err) {
            res.status(500).json({ success: false, error: err.message });
        }
    });
    
    // Проверка пароля комнаты
    router.post('/rooms/:roomId/check-password', authMiddleware, async (req, res) => {
        try {
            const { password } = req.body;
            const room = await Room.findById(req.params.roomId);
            
            if (!room) return res.status(404).json({ success: false, error: 'Не найдена' });
            if (!room.passwordHash) return res.json({ success: true });
            
            const isMatch = await bcrypt.compare(password, room.passwordHash);
            if (isMatch) {
                res.json({ success: true });
            } else {
                res.status(403).json({ success: false, error: 'Неверный пароль' });
            }
        } catch (err) {
            res.status(500).json({ success: false, error: err.message });
        }
    });

    // Чистый выход из комнаты
    router.post('/rooms/:roomId/leave', authMiddleware, async (req, res) => {
        try {
            const room = await Room.findById(req.params.roomId);
            if (!room) return res.json({ success: true });

            const username = req.user.username;
            const game = activeGames.get(req.params.roomId);

            if (game && game.status === 'finished') {
                const role = game.players.white.username === username 
                    ? 'white' 
                    : (game.players.black.username === username ? 'black' : null);
                
                if (role) game.players[role].left = true; 

                if ((!game.players.white.username || game.players.white.left) && 
                    (!game.players.black.username || game.players.black.left)) {
                    await Room.findByIdAndDelete(room._id);
                    activeGames.delete(room._id.toString());
                }
                return res.json({ success: true });
            }

            if (room.player1Username === username) {
                if (!game || game.status !== 'playing') {
                    await Room.findByIdAndDelete(room._id);
                    if (game) activeGames.delete(room._id.toString());
                    io.to(room._id.toString()).emit('game:room-closed');
                }
            } 
            else if (room.player2Username === username) {
                if (!game || game.status !== 'playing') {
                    room.player2 = null; 
                    room.player2Username = null; 
                    room.role2 = null; 
                    room.rating2 = 0; 
                    room.status = 'waiting';
                    
                    await room.save();
                    
                    if (game) {
                        const role = room.role1 === 'white' ? 'black' : 'white';
                        game.status = 'waiting'; 
                        game.players[role].username = null; 
                        game.players[role].ready = false;
                        
                        io.to(room._id.toString()).emit('game:state', { 
                            status: 'waiting', 
                            readyStatus: { white: false, black: false } 
                        });
                        io.to(room._id.toString()).emit('game:players-update', getPlayersPayload(room));
                    }
                }
            }
            res.json({ success: true });
        } catch (err) {
            res.status(500).json({ success: false, error: err.message });
        }
    });

    // Проверка активной игры
    router.get('/active-game', authMiddleware, async (req, res) => {
        try {
            const username = req.user.username;
            for (const [roomId, game] of activeGames.entries()) {
                if ((game.players.white.username === username || game.players.black.username === username) && game.status === 'playing') {
                    const roomExists = await Room.findById(roomId);
                    if (roomExists) {
                        return res.json({ success: true, hasGame: true, roomId });
                    } else {
                        activeGames.delete(roomId);
                    }
                }
            }
            res.json({ success: true, hasGame: false });
        } catch (err) {
            res.status(500).json({ success: false, error: err.message });
        }
    });

    // Получение публичного профиля и истории партий
    router.get('/user/:username', authMiddleware, async (req, res) => {
        try {
            const user = await User.findOne({ username: req.params.username }).select('-password -sessionId');
            if (!user) return res.status(404).json({ success: false, error: 'Игрок не найден' });
            
            const history = await GameHistory.find({ 
                $or: [{ white: user.username }, { black: user.username }] 
            }).sort({ createdAt: -1 }).limit(10);

            res.json({ success: true, user, history });
        } catch (err) {
            res.status(500).json({ success: false, error: err.message });
        }
    });

    return router;
};