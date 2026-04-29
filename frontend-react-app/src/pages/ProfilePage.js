//ProfilePage.js
import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import './ProfilePage.css';
import { TOKEN_KEY } from '../utils/auth';
import ProfileModal from '../components/ProfileModal';

function ProfilePage({ user }) {
    const [profile, setProfile] = useState(null);
    const [history, setHistory] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);
    const navigate = useNavigate();
    const [viewProfile, setViewProfile] = useState(null);

    // 🔒 Проверка: гостям вход запрещён
    useEffect(() => {
        if (user?.isGuest) {
            alert('🚫 Личный кабинет доступен только зарегистрированным пользователям');
            navigate('/main');
            return;
        }
        fetchProfile();
    }, [user, navigate]);

    const fetchProfile = async () => {
        try {
            const token = localStorage.getItem(TOKEN_KEY);
            const response = await fetch('http://localhost:5000/api/profile', {
                headers: { 'Authorization': `Bearer ${token}` }
            });

            if (response.status === 403) {
                throw new Error('Доступ запрещён для гостей');
            }

            const result = await response.json();
            if (result.success) {
                setProfile(result.user);
                setHistory(result.history || []); // ✅ Сохраняем историю
            } else {
                throw new Error(result.error);
            }
        } catch (err) {
            setError(err.message);
            console.error('Ошибка загрузки профиля:', err);
        } finally {
            setLoading(false);
        }
    };

    // ✅ Кнопка "Назад" — просто возвращает в лобби, без выхода из аккаунта
    const handleBack = () => {
        navigate('/main');
    };

    const getRatingColor = (rating) => {
        if (rating >= 2000) return 'gold';
        if (rating >= 1600) return 'silver';
        if (rating >= 1200) return 'bronze';
        return 'default';
    };

    if (loading) return <div className="profile-loading">Загрузка профиля...</div>;
    if (error) return <div className="profile-error">❌ {error}</div>;

    return (
        <div className="profile-page">
            {viewProfile && <ProfileModal username={viewProfile} onClose={() => setViewProfile(null)} />}
            {/* Header */}
            <header className="profile-header">
                {/* ✅ Центрированный заголовок без ♞ */}
                <h1 className="profile-title">Личный кабинет</h1>
                {/* ✅ Кнопка "Назад" со стрелкой */}
                <button className="back-btn" onClick={handleBack}>
                    ← Назад
                </button>
            </header>

            <div className="profile-content">
                {/* Карточка пользователя */}
                <div className="profile-card">
                    <div className="avatar">♟</div>
                    <h2>{profile?.username}</h2>
                    <div className={`rating-badge ${getRatingColor(profile?.rating)}`}>
                        ⭐ Рейтинг: {profile?.rating}
                    </div>
                    <p className="member-since">
                        Участник с {new Date(profile?.createdAt).toLocaleDateString('ru-RU')}
                    </p>
                </div>

                {/* Статистика */}
                <div className="stats-grid">
                    <div className="stat-card">
                        <h3>📊 Общая статистика</h3>
                        <div className="stat-row">
                            <span>Игр сыграно:</span>
                            <strong>{profile?.statistics?.gamesPlayed || 0}</strong>
                        </div>
                        <div className="stat-row">
                            <span>✅ Победы:</span>
                            <strong>{profile?.statistics?.wins || 0}</strong>
                        </div>
                        <div className="stat-row">
                            <span>❌ Поражения:</span>
                            <strong>{profile?.statistics?.losses || 0}</strong>
                        </div>
                        <div className="stat-row">
                            <span>🤝 Ничьи:</span>
                            <strong>{profile?.statistics?.draws || 0}</strong>
                        </div>
                        <div className="stat-row highlight">
                            <span>🏆 Win Rate:</span>
                            <strong>{profile?.statistics?.winRate?.toFixed(1) || 0}%</strong>
                        </div>
                    </div>

                    <div className="stat-card">
                        <h3>🎮 По режимам (побед/игр)</h3>
                        {Object.entries(profile?.modeStats || {}).map(([mode, stats]) => (
                            <div key={mode} className="mode-stat">
                                <span className="mode-name">{getModeLabel(mode)}:</span>
                                <span>{stats.wins}/{stats.games}</span>
                            </div>
                        ))}
                    </div>

                    <div className="stat-card">
                        <h3>📈 Достижения</h3>
                        <div className="stat-row">
                            <span>Лучший рейтинг:</span>
                            <strong>⭐ {profile?.statistics?.bestRating}</strong>
                        </div>
                        <div className="stat-row">
                            <span>Последняя игра:</span>
                            <strong>
                                {profile?.statistics?.lastGameDate
                                    ? new Date(profile.statistics.lastGameDate).toLocaleDateString('ru-RU')
                                    : '—'}
                            </strong>
                        </div>
                    </div>
                </div>
                {/* ✅ Новая секция истории */}
                <div className="profile-history-section">
                    <h3>📜 Последние игры (10)</h3>
                    <div className="profile-history-list">
                        {history.length === 0 ? (
                            <p style={{ textAlign: 'center', color: '#ccc' }}>Нет сыгранных партий</p>
                        ) : (
                            history.map(game => {
                                const isWhite = game.white === profile.username;
                                const ratingChange = isWhite ? game.ratingChangeWhite : game.ratingChangeBlack;
                                const won = (isWhite && game.result === '1-0') || (!isWhite && game.result === '0-1');
                                const draw = game.result === '1/2-1/2';

                                return (
                                    <div key={game._id} className={`profile-history-item ${won ? 'won' : (draw ? 'draw' : 'lost')}`}>
                                        <div className="history-header">
                                            <span>{getModeLabel(game.mode)}</span>
                                            <span>{new Date(game.createdAt).toLocaleDateString('ru-RU')}</span>
                                        </div>
                                        <div className="history-players">
                                            <div className="history-players">
                                                <span className="history-user-link" onClick={() => setViewProfile(game.white)}>
                                                    ⚪ {game.white}
                                                </span>
                                                {" vs "}
                                                <span className="history-user-link" onClick={() => setViewProfile(game.black)}>
                                                    ⚫ {game.black}
                                                </span>
                                            </div>
                                        </div>
                                        <div className="history-result">
                                            {game.result} ({game.reason})
                                            <b className={ratingChange > 0 ? 'rating-up' : (ratingChange < 0 ? 'rating-down' : 'rating-draw')}>
                                                {ratingChange !== 0 ? (ratingChange > 0 ? ` +${ratingChange}` : ` ${ratingChange}`) : ''}
                                            </b>
                                        </div>
                                    </div>
                                );
                            })
                        )}
                    </div>
                </div>
            </div> {/* Закрытие profile-content */}
        </div> /* Закрытие profile-page */
    );
}

// Вспомогательная функция для названий режимов
function getModeLabel(mode) {
    const labels = {
        'rapid': 'Рапид',
        'classical': 'Классика',
        'blitz': 'Блиц',
        'no-time': 'Без времени'
    };
    return labels[mode] || mode;
}

export default ProfilePage;