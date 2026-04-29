// src/pages/MainPage.js
import React, { useEffect, useState, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import './MainPage.css';
import { TOKEN_KEY } from '../utils/auth';
import ProfileModal from '../components/ProfileModal';

function MainPage({ user, onLogout }) {
  const navigate = useNavigate();
  const [rooms, setRooms] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [formData, setFormData] = useState({ mode: 'rapid', role: 'white', password: '' });
  const [search, setSearch] = useState('');
  const [filters, setFilters] = useState({
    mode: 'all', status: 'all', ratingMin: '', ratingMax: '', freeSide: 'all'
  });
  const [sortConfig, setSortConfig] = useState({ field: 'rating', order: 'desc' });
  const [lastFetch, setLastFetch] = useState(Date.now());
  const [passwordModal, setPasswordModal] = useState({ open: false, roomId: null, color: null });
  const [activeGameAlert, setActiveGameAlert] = useState(null);
  const [viewProfile, setViewProfile] = useState(null);

  const fetchRooms = async () => {
    try {
      const token = localStorage.getItem(TOKEN_KEY);
      const res = await fetch('http://localhost:5000/api/rooms', {
        headers: { 'Authorization': `Bearer ${token}` }
      });

      if (res.status === 401) {
        alert('Время сессии истекло или токен недействителен. Пожалуйста, войдите снова.');
        onLogout(); 
        return;
      }

      const data = await res.json();
      if (data.success) setRooms(data.rooms);
    } catch (e) {
      console.error('Ошибка загрузки:', e);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const checkActiveGame = async () => {
      try {
        const token = localStorage.getItem(TOKEN_KEY);
        const res = await fetch('http://localhost:5000/api/active-game', {
          headers: { 'Authorization': `Bearer ${token}` }
        });
        const data = await res.json();
        if (data.success && data.hasGame) {
          setActiveGameAlert(data.roomId);
        }
      } catch (e) { }
    };
    checkActiveGame();
  }, []);

  useEffect(() => {
    const interval = setInterval(() => {
      setLastFetch(Date.now());
    }, 3000);
    return () => clearInterval(interval);
  }, []);

  useEffect(() => {
    fetchRooms();
  }, [lastFetch]);

  const handleCreateRoom = async (e) => {
    e.preventDefault();
    const token = localStorage.getItem(TOKEN_KEY);

    try {
      const res = await fetch('http://localhost:5000/api/rooms', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({
          gamemode: formData.mode,
          role: formData.role,
          password: formData.password
        })
      });

      const data = await res.json();

      if (data.success) {
        setShowCreateModal(false);
        navigate(`/game/${data.roomId}`, { state: { accessGranted: true } });
      } else {
        alert('Ошибка создания: ' + data.error);
      }
    } catch (err) {
      alert('Ошибка сети');
    }
  };

  const handleJoin = async (roomId, color) => {
    const room = rooms.find(r => r.id === roomId);

    if (room?.hasPassword) {
      setPasswordModal({ open: true, roomId, color });
      return;
    }

    await attemptJoin(roomId, color);
  };

  const attemptJoin = async (roomId, color, password = null) => {
    const token = localStorage.getItem(TOKEN_KEY);

    if (password != null) {
      try {
        const res = await fetch(`http://localhost:5000/api/rooms/${roomId}/check-password`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${token}`
          },
          body: JSON.stringify({ password })
        });
        const data = await res.json();

        if (!data.success) {
          alert(data.error || 'Неверный пароль');
          return;
        }
      } catch (err) {
        alert('Ошибка проверки пароля');
        return;
      }
    }

    try {
      const res = await fetch(`http://localhost:5000/api/rooms/${roomId}/join`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({ role: color, password })
      });
      if (res.status === 404) {
        alert('❌ Комната не существует или была удалена');
        fetchRooms(); 
        return;
      }
      const data = await res.json();
      if (data.success) {
        navigate(`/game/${roomId}`, { state: { accessGranted: true } });
      } else {
        alert(data.error || 'Не удалось подключиться');
      }
    } catch (err) {
      alert('Ошибка сети');
    }
  };

  const handlePasswordSubmit = async () => {
    const pwdInput = document.getElementById('room-password-input');
    const pwd = pwdInput ? pwdInput.value : '';

    if (passwordModal.color === 'watch') {
      const token = localStorage.getItem(TOKEN_KEY);
      try {
        const res = await fetch(`http://localhost:5000/api/rooms/${passwordModal.roomId}/check-password`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
          body: JSON.stringify({ password: pwd })
        });

        if (res.status === 404) {
          alert('❌ Комната не существует или была удалена');
          setPasswordModal({ open: false, roomId: null, color: null });
          fetchRooms();
          return;
        }

        const data = await res.json();

        if (data.success) {
          navigate(`/game/${passwordModal.roomId}`, { state: { accessGranted: true } });
          setPasswordModal({ open: false, roomId: null, color: null });
        } else {
          alert('Неверный пароль');
        }
      } catch (err) {
        alert('Ошибка проверки пароля');
      }
    } else {
      await attemptJoin(passwordModal.roomId, passwordModal.color, pwd);
      setPasswordModal({ open: false, roomId: null, color: null });
    }
  };

  const handleWatch = async (roomId) => {
    try {
      const token = localStorage.getItem(TOKEN_KEY);

      const res = await fetch(`http://localhost:5000/api/rooms/${roomId}`, {
        headers: { 'Authorization': `Bearer ${token}` }
      });

      if (res.status === 404) {
        alert('❌ Комната не существует или была удалена');
        fetchRooms();
        return;
      }

      const data = await res.json();

      if (!data.success) {
        alert('❌ Ошибка доступа к комнате');
        fetchRooms();
        return;
      }

      if (data.room.hasPassword) {
        setPasswordModal({ open: true, roomId, color: 'watch' });
        return;
      }

      navigate(`/game/${roomId}`, { state: { accessGranted: true } });
    } catch (err) {
      alert('Ошибка при попытке наблюдения');
    }
  };
  const handleLogout = () => { onLogout(); navigate('/'); };
  const handleUsernameClick = () => user?.isGuest ? alert('Войдите в аккаунт для просмотра статистики') : navigate('/profile');

  const displayedRooms = useMemo(() => {
    let filtered = rooms.filter(room => {
      if (search) {
        const s = search.toLowerCase();
        const match1 = room.player1 && room.player1.toLowerCase().includes(s);
        const match2 = room.player2 && room.player2.toLowerCase().includes(s);
        const matchId = room.id.includes(search);
        if (!match1 && !match2 && !matchId) return false;
      }

      if (filters.mode !== 'all' && room.gamemode !== filters.mode) return false;
      if (filters.status !== 'all' && room.status !== filters.status) return false;

      const r = room.player2 ? room.rating2 : room.rating1;
      const min = Number(filters.ratingMin) || 0;
      const max = Number(filters.ratingMax) || 99999;
      if (r < min || r > max) return false;

      if (filters.freeSide !== 'all') {
        const freeSide = room.player2 ? null : (room.role1 === 'white' ? 'black' : 'white');
        if (freeSide !== filters.freeSide) return false;
      }
      return true;
    });

    filtered.sort((a, b) => {
      const rA = a.player2 ? a.rating2 : a.rating1;
      const rB = b.player2 ? b.rating2 : b.rating1;
      if (sortConfig.field === 'rating') return sortConfig.order === 'asc' ? rA - rB : rB - rA;
      return sortConfig.order === 'asc' ? a.watchers_count - b.watchers_count : b.watchers_count - a.watchers_count;
    });
    return filtered;
  }, [rooms, search, filters, sortConfig]);

  const getModeLabel = (mode) => ({
    rapid: 'Рапид (10+5)', classical: 'Классика (90+30)',
    blitz: 'Блиц (3+2)', 'no-time': 'Без времени'
  }[mode] || mode);

  if (loading) return <div className="loading-container">Загрузка комнат...</div>;

  return (
    <div className="main-page">
      <header className="main-header">
        <div className="header-left"><h1 className="header-title">♞ Гроссмейстер Онлайн</h1></div>
        <div className="header-right">
          <button className="username-btn" onClick={handleUsernameClick} title={user?.isGuest ? "Войдите для просмотра профиля" : "Открыть профиль"}>
            👤 {user?.username}
          </button>
          <button className="logout-btn" onClick={handleLogout}>Выйти</button>
        </div>
      </header>

      {/* ✅ Окно теперь отделено от хедера и красиво центрируется по ширине страницы */}
      {activeGameAlert && (
        <div style={{ background: '#dc3545', color: 'white', padding: '15px 25px', textAlign: 'center', margin: '20px auto', width: '70%', borderRadius: '10px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', boxShadow: '0 4px 15px rgba(220, 53, 69, 0.4)' }}>
          <span style={{fontWeight: 'bold', fontSize: '1.1rem'}}>⚠️ У вас есть незаконченная партия! Вы рискуете проиграть.</span>
          <div style={{display: 'flex', gap: '10px'}}>
            <button onClick={() => navigate(`/game/${activeGameAlert}`)} style={{ padding: '8px 16px', background: 'white', color: '#dc3545', border: 'none', borderRadius: '6px', cursor: 'pointer', fontWeight: 'bold', transition: '0.2s' }}>Переподключиться</button>
            <button onClick={() => setActiveGameAlert(null)} style={{ padding: '8px 16px', background: 'transparent', color: 'white', border: '2px solid white', borderRadius: '6px', cursor: 'pointer', fontWeight: 'bold', transition: '0.2s' }}>Скрыть</button>
          </div>
        </div>
      )}

      <div className="controls-container">
        <button className="create-btn" onClick={() => setShowCreateModal(true)}>➕ Создать игру</button>
        <button className="refresh-btn" onClick={() => setLastFetch(Date.now())}>🔄 Обновить</button>
        <div className="filters-grid">
          <div className="search-row">
            <input type="text" placeholder="Поиск по игроку или ID..." value={search} onChange={e => setSearch(e.target.value)} />
          </div>
          <div className="filter-row">
            <select value={filters.mode} onChange={e => setFilters({ ...filters, mode: e.target.value })}>
              <option value="all">Все режимы</option>
              <option value="rapid">Рапид</option><option value="classical">Классика</option>
              <option value="blitz">Блиц</option><option value="no-time">Без времени</option>
            </select>
            <select value={filters.status} onChange={e => setFilters({ ...filters, status: e.target.value })}>
              <option value="all">Все статусы</option>
              <option value="waiting">Ожидание</option><option value="ready">Готовность</option>
              <option value="playing">Игра идёт</option>
            </select>
            <div className="rating-range">
              <input type="number" min="0" placeholder="Мин. рейтинг" value={filters.ratingMin}
                onInput={e => e.target.value = Math.max(0, e.target.value)}
                onChange={e => setFilters({ ...filters, ratingMin: e.target.value })} />
              <input type="number" min="0" placeholder="Макс. рейтинг" value={filters.ratingMax}
                onInput={e => e.target.value = Math.max(0, e.target.value)}
                onChange={e => setFilters({ ...filters, ratingMax: e.target.value })} />
            </div>
            <select value={filters.freeSide} onChange={e => setFilters({ ...filters, freeSide: e.target.value })}>
              <option value="all">Любая сторона</option>
              <option value="white">Только белые</option>
              <option value="black">Только чёрные</option>
            </select>
          </div>
          <button className="sort-toggle" onClick={() => setSortConfig(s => ({ ...s, order: s.order === 'asc' ? 'desc' : 'asc' }))}>
            {sortConfig.field === 'rating' ? 'Сортировка: по рейтингу' : 'Сортировка: по зрителям'} ({sortConfig.order === 'asc' ? '↑' : '↓'})
          </button>
        </div>
      </div>

      <main className="rooms-container">
        {displayedRooms.length > 0 ? displayedRooms.map(room => {
          const whiteTaken = room.role1 === 'white' || (room.player2 && room.role2 === 'white');
          const blackTaken = room.role1 === 'black' || (room.player2 && room.role2 === 'black');
          const statusLabel = { waiting: '⏳ Ожидание', ready: '✅ Готовность', playing: '🔥 Игра' }[room.status];

          return (
            <div key={room.id} className="room-card">
              <div className="room-header">
                <span className="player-name" style={{ cursor: 'pointer', color: '#613909' }}
                  onClick={() => setViewProfile(room.player1)}>
                  {room.player1}
                </span>
                <span className="player-rating">★ {room.rating1}</span>
              </div>
              {room.player2 && <div className="room-header">
                <span className="player-name" style={{ cursor: 'pointer', color: '#613909' }}
                  onClick={() => setViewProfile(room.player2)}>
                  {room.player2}
                </span>
                <span className="player-rating">★ {room.rating2}</span>
              </div>}
              <span className={`room-mode ${room.gamemode}`}>{getModeLabel(room.gamemode)}</span>
              <div className="room-status">{statusLabel} 👁 {room.watchers_count}</div>
              {room.hasPassword && <span className="lock-icon">🔒 Закрытая</span>}

              <div className="room-actions">
                <button className="btn-white" disabled={whiteTaken} onClick={() => handleJoin(room.id, 'white')}>♙ Белые</button>
                <button className="btn-black" disabled={blackTaken} onClick={() => handleJoin(room.id, 'black')}>♟ Чёрные</button>
                <button className="btn-watch" onClick={() => handleWatch(room.id)}>👁 Наблюдать</button>
              </div>
            </div>
          );
        }) : (
          <div className="rooms-empty">
            <div className="empty-icon">🏰</div>
            <p>Нет доступных комнат, соответствующих фильтрам</p>
            <span>Попробуйте изменить параметры поиска или создайте новую игру</span>
          </div>
        )}
      </main>

      {showCreateModal && (
        <div className="modal-overlay" onClick={(e) => e.target === e.currentTarget && setShowCreateModal(false)}>
          <div className="modal-content">
            <button className="modal-close" onClick={() => setShowCreateModal(false)}>✕</button>
            <h2>🎲 Новая игра</h2>
            <form className="create-form-modal" onSubmit={handleCreateRoom}>
              <select value={formData.mode} onChange={e => setFormData({ ...formData, mode: e.target.value })}>
                <option value="rapid">Рапид (10+5)</option>
                <option value="classical">Классика (90+30)</option>
                <option value="blitz">Блиц (3+2)</option>
                <option value="no-time">Без времени</option>
              </select>
              <div className="role-selector">
                <label className={formData.role === 'white' ? 'active' : ''} onClick={() => setFormData({ ...formData, role: 'white' })}>♙ Белые</label>
                <label className={formData.role === 'black' ? 'active' : ''} onClick={() => setFormData({ ...formData, role: 'black' })}>♟ Чёрные</label>
              </div>
              <input type="text" placeholder="Пароль (необязательно)" value={formData.password} onChange={e => setFormData({ ...formData, password: e.target.value })} />
              <button type="submit" className="submit-create-btn">Создать комнату</button>
            </form>
          </div>
        </div>
      )}
      {passwordModal.open && (
        <div className="modal-overlay" onClick={() => setPasswordModal({ open: false, roomId: null, color: null })}>
          <div className="modal-content" onClick={(e) => e.stopPropagation()}>
            <button className="modal-close" onClick={() => setPasswordModal({ open: false, roomId: null, color: null })}>✕</button>
            <h2 style={{ marginTop: '10px' }}>🔒 Вход по паролю</h2>
            <div className="create-form-modal">
              <input
                type="password"
                placeholder="Введите пароль комнаты"
                id="room-password-input"
                autoFocus
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    handlePasswordSubmit();
                  }
                }}
              />
              <div className="modal-actions">
                <button className="modal-btn-cancel" onClick={() => setPasswordModal({ open: false, roomId: null, color: null })}>
                  Отмена
                </button>
                <button className="modal-btn-submit" onClick={handlePasswordSubmit}>
                  Войти
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
      {viewProfile && <ProfileModal username={viewProfile} onClose={() => setViewProfile(null)} />}
    </div>
  );
}
export default MainPage;