//App.js
import React, { useState } from 'react';
import './App.css';
import { BrowserRouter as Router, Routes, Route, Navigate, useNavigate } from 'react-router-dom';
import MainPage from './pages/MainPage';
import ProfilePage from './pages/ProfilePage';
import { setAuth, getAuth, clearAuth } from '../src/utils/auth';
import GamePage from './pages/GamePage';

// Компонент формы авторизации
function AuthForm({ onAuthSuccess }) {
    const [mode, setMode] = useState('login');
    const [formData, setFormData] = useState({ username: '', password: '' });
    const navigate = useNavigate();

    const toggleMode = () => {
        setMode(prev => prev === 'login' ? 'register' : 'login');
        setFormData({ username: '', password: '' });
    };

    const handleChange = (e) => {
        const { name, value } = e.target;
        setFormData(prev => ({ ...prev, [name]: value }));
    };

    const handleSubmit = async (e) => {
        e.preventDefault();

        // Клиентская валидация
        if (!formData.username.trim() || !formData.password.trim()) {
            alert('Имя пользователя и пароль не могут состоять только из пробелов');
            return;
        }

        const endpoint = mode === 'register'
            ? 'http://localhost:5000/api/register'
            : 'http://localhost:5000/api/auth';

        try {
            const response = await fetch(endpoint, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(formData)
            });
            const result = await response.json();

            if (response.ok) {
                // ✅ Передаём данные пользователя и перенаправляем
                setAuth(result.token, result.user);
                onAuthSuccess(result.user);
                navigate('/main');
            } else {
                alert(result.error);
            }
        } catch (error) {
            console.error('Ошибка сети:', error);
            alert('Ошибка подключения к серверу');
        }
    };

    const guestLogin = async (e) => {
        e.preventDefault();
        try {
            const response = await fetch('http://localhost:5000/api/guest-login', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' }
            });
            const result = await response.json();

            if (response.ok) {
                // ✅ Получаем сгенерированное имя гостя
                setAuth(result.token, { username: result.username, isGuest: true });
                onAuthSuccess({ username: result.username, isGuest: true });
                navigate('/main');
            }
        } catch (error) {
            console.error('Ошибка гостевого входа:', error);
        }
    };

    return (
        <div className="app">
            <div className='window'>
                <h1>Добро пожаловать в Гроссмейстер Онлайн</h1>
                <h3>{mode === 'login' ? 'Авторизация' : 'Регистрация'}</h3>
                <form className='auth' onSubmit={handleSubmit}>
                    <input onChange={handleChange} className='ip-1' name='username'
                        placeholder='Имя пользователя' type='text'
                        value={formData.username} required />
                    <input onChange={handleChange} className='ip-2' name='password'
                        placeholder='Пароль' type='password'
                        value={formData.password} required />
                    <button type="submit" className='btn'>
                        {mode === 'login' ? 'Войти' : 'Зарегистрироваться'}
                    </button>
                </form>
                <a href='#' className='text_under_auth' onClick={toggleMode}>
                    {mode === 'login' ? 'У вас нет аккаунта? Зарегистрируйтесь!' : 'Уже есть аккаунт? Войдите!'}
                </a>
                <p>или</p>
                <a href='#' className='text_under_auth' onClick={guestLogin}>
                    Войти как гость
                </a>
            </div>
        </div>
    );
}

// Главный компонент с роутингом
function App() {
    const [user, setUser] = useState(null);
    const [authChecked, setAuthChecked] = useState(false); // ← Новый стейт

    const handleAuthSuccess = (userData) => {
        setUser(userData);
    };

    // Заменяем handleLogout в компоненте App
    const handleLogout = () => {
        clearAuth(); // ✅ Удаляем токен и пользователя
        setUser(null);
    };

    // Проверка сессии при загрузке
    React.useEffect(() => {
        const { token, user: storedUser } = getAuth();
        if (token && storedUser) {
            // Опционально: можно проверить токен на валидность через API
            setUser(storedUser);
        }
        setAuthChecked(true); // ← Помечаем, что проверка завершена
    }, []);

    return (
        <Router>
            <Routes>
                <Route
                    path="/"
                    element={user ? <Navigate to="/main" /> : <AuthForm onAuthSuccess={handleAuthSuccess} />}
                />
                <Route
                    path="/main"
                    element={authChecked ? (user ? <MainPage user={user} onLogout={handleLogout} /> : <Navigate to="/" />) : <div>Загрузка...</div>}
                />
                <Route
                    path="/profile"
                    element={authChecked ? (user && !user.isGuest ? <ProfilePage user={user} /> : <Navigate to="/" />) : <div>Загрузка...</div>}
                />
                <Route
                    path="/game/:roomId"
                    element={authChecked ? (user ? <GamePage /> : <Navigate to="/" />) : <div>Загрузка...</div>}
                />
                <Route
                    path="*"
                    element={<Navigate to="/" />}
                />
            </Routes>
        </Router>
    );
}

export default App;