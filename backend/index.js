require('dotenv').config();

const express = require('express');
const cors = require('cors');
const http = require('http');
const { Server } = require('socket.io');

const connectDB = require('./config/db');
const apiRoutes = require('./routes/api');
const gameSocket = require('./sockets/gameSocket');

const PORT = process.env.PORT || 5000;

// Инициализация Express
const app = express();
app.use(cors());
app.use(express.json());

// Подключение к базе данных
connectDB();

// Создание HTTP и Socket серверов
const server = http.createServer(app);
const io = new Server(server, { cors: { origin: "http://localhost:3000", methods: ["GET", "POST"] } });

// Подключаем API Роуты (передаем io, чтобы использовать его внутри роутов)
app.use('/api', apiRoutes(io));

// Инициализируем логику сокетов
gameSocket(io);

// Запуск сервера
server.listen(PORT, () => console.log(`🚀 Сервер запущен: http://localhost:${PORT}`));