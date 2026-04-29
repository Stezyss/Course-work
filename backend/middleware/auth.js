const jwt = require('jsonwebtoken');
const User = require('../models/User');

const generateToken = (payload) => jwt.sign(payload, process.env.JWT_SECRET, { expiresIn: 60 * 60 * 24 });

const authMiddleware = async (req, res, next) => {
    const token = req.headers['authorization']?.split(' ')[1];
    if (!token) return res.status(401).json({ success: false, error: 'Токен не предоставлен' });
    
    try {
        const decoded = jwt.verify(token, process.env.JWT_SECRET);
        if (!decoded.isGuest) {
            const user = await User.findById(decoded.userId);
            if (!user || user.sessionId !== decoded.sessionId) {
                return res.status(401).json({ success: false, error: 'Сессия истекла' });
            }
        }
        req.user = decoded; 
        next();
    } catch (err) { 
        res.status(401).json({ success: false, error: 'Неверный токен' }); 
    }
};

module.exports = { generateToken, authMiddleware };