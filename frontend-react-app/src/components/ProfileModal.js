// src/components/ProfileModal.js
import React, { useEffect, useState } from 'react';
import { TOKEN_KEY } from '../utils/auth';
import './ProfileModal.css'; // Используем только свои стили

function ProfileModal({ username, onClose }) {
    const [profile, setProfile] = useState(null);
    const [history, setHistory] = useState([]);
    const [loading, setLoading] = useState(true);

    useEffect(() => {
        const fetchProfile = async () => {
            try {
                const token = localStorage.getItem(TOKEN_KEY);
                const res = await fetch(`http://localhost:5000/api/user/${username}`, {
                    headers: { 'Authorization': `Bearer ${token}` }
                });
                const data = await res.json();
                if (data.success) {
                    setProfile(data.user);
                    setHistory(data.history || []);
                }
            } catch (err) {
                console.error('Ошибка загрузки', err);
            } finally {
                setLoading(false);
            }
        };
        fetchProfile();
    }, [username]);

    if (loading) return <div className="modal-overlay"><div className="profile-modal-content">Загрузка...</div></div>;
    if (!profile) return <div className="modal-overlay"><div className="profile-modal-content"><button className="modal-close" onClick={onClose}>✕</button><h2 style={{textAlign:'center', marginTop: '10px'}}>Игрок не найден (Гость)</h2></div></div>;

    const getModeLabel = (mode) => ({ 'rapid': 'Рапид', 'classical': 'Классика', 'blitz': 'Блиц', 'no-time': 'Без времени' }[mode] || mode);

    // ✅ Функция для цвета бейджа
    const getRatingColor = (rating) => {
        if (rating >= 2000) return 'gold';
        if (rating >= 1600) return 'silver';
        if (rating >= 1200) return 'bronze';
        return 'default';
    };


    return (
        <div className="modal-overlay" onClick={onClose}>
            <div className="profile-modal-content" onClick={e => e.stopPropagation()}>
                <button className="modal-close" onClick={onClose}>✕</button>
                
                <div className="profile-modal-header">
                    <div className="avatar">♟</div>
                    <h2>{profile.username}</h2>
                    <div className={`rating-badge ${getRatingColor(profile.rating)}`}>⭐ Рейтинг: {profile.rating}</div>
                </div>

                <div className="profile-modal-stats">
                    <div className="modal-stat-box">
                        <span>Сыграно</span>
                        <strong>{profile.statistics?.gamesPlayed || 0}</strong>
                    </div>
                    <div className="modal-stat-box">
                        <span>Win Rate</span>
                        <strong>{profile.statistics?.winRate?.toFixed(1) || 0}%</strong>
                    </div>
                </div>

                <h3 className="history-title">Последние игры (10)</h3>
                
                <div className="history-list-container">
                    {history.length === 0 ? <p style={{textAlign: 'center', color: '#888'}}>Нет сыгранных партий</p> : history.map(game => {
                        const isWhite = game.white === username;
                        const ratingChange = isWhite ? game.ratingChangeWhite : game.ratingChangeBlack;
                        const won = (isWhite && game.result === '1-0') || (!isWhite && game.result === '0-1');
                        const draw = game.result === '1/2-1/2';
                        
                        return (
                            <div key={game._id} className={`history-item ${won ? 'won' : (draw ? 'draw' : 'lost')}`}>
                                <div className="history-header">
                                    <span>{getModeLabel(game.mode)}</span>
                                    <span>{new Date(game.createdAt).toLocaleDateString('ru-RU')}</span>
                                </div>
                                <div className="history-players">
                                    <span>⚪ {game.white}</span> vs <span>⚫ {game.black}</span>
                                </div>
                                <div className="history-result">
                                    {game.result} ({game.reason}) 
                                    <b className={ratingChange > 0 ? 'rating-up' : (ratingChange < 0 ? 'rating-down' : 'rating-draw')}>
                                        {ratingChange > 0 ? ` +${ratingChange}` : ` ${ratingChange}`}
                                    </b>
                                </div>
                            </div>
                        );
                    })}
                </div>
            </div>
        </div>
    );
}
export default ProfileModal;