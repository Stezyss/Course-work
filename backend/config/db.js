const mongoose = require('mongoose');

const connectDB = () => {
    mongoose.connect(process.env.MONGO_URI)
        .then(() => console.log('Подключено к MongoDB'))
        .catch(err => console.error('Ошибка MongoDB:', err));
};

module.exports = connectDB;