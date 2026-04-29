// src/pages/GamePage.js
import React, { useState, useEffect, useRef } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { Chessboard } from 'react-chessboard';
import { Chess } from 'chess.js';
import { getAuth, TOKEN_KEY } from '../utils/auth';
import { useGameSocket } from '../hooks/useGameSocket';
import ProfileModal from '../components/ProfileModal';
import './GamePage.css';

function GamePage() {
    const { roomId } = useParams();
    const navigate = useNavigate();
    const { user } = getAuth();

    const initialGame = new Chess();
    const [game, setGame] = useState(initialGame);
    const [fen, setFen] = useState(initialGame.fen());
    const [isInitialized, setIsInitialized] = useState(false);

    const [status, setStatus] = useState('waiting');
    const [myRole, setMyRole] = useState(null);
    const [players, setPlayers] = useState({ white: {}, black: {} });
    const [readyStatus, setReadyStatus] = useState({ white: false, black: false });
    const [timers, setTimers] = useState({ white: null, black: null });
    const [watchersCount, setWatchersCount] = useState(0);

    const [messages, setMessages] = useState([]);
    const [chatInput, setChatInput] = useState('');
    const [modal, setModal] = useState({ show: false, title: '', msg: '', type: null, reason: null });
    const [viewProfile, setViewProfile] = useState(null);
    const [disconnectTimer, setDisconnectTimer] = useState(null);
    const messagesEndRef = useRef(null);

    const [lastMove, setLastMove] = useState(null);
    const [pendingCondition, setPendingCondition] = useState(null);
    const [premoves, setPremoves] = useState([]);
    const [pendingPromotion, setPendingPromotion] = useState(null);

    useEffect(() => {
        fetch(`http://localhost:5000/api/rooms/${roomId}`, {
            headers: { 'Authorization': `Bearer ${localStorage.getItem(TOKEN_KEY)}` }
        }).then(r => r.json()).then(data => {
            if (!data.success) navigate('/main');
            else setWatchersCount(data.room.watchers_count || 0);
        }).catch(() => navigate('/main'));
    }, [roomId, navigate]);

    const { emit } = useGameSocket(roomId, {
        onState: (s) => {
            if (s.lastMove !== undefined) setLastMove(s.lastMove);
            if (s.fen) {
                setGame(new Chess(s.fen));
                setFen(s.fen);
            }
            if (s.timers) setTimers(s.timers);
            if (s.status) setStatus(s.status);
            if (s.readyStatus) setReadyStatus(s.readyStatus);
            if (s.yourRole !== undefined) setMyRole(s.yourRole);
            setIsInitialized(true);
        },
        onPlayersUpdate: (p) => setPlayers(p),
        onWatchersUpdate: (c) => setWatchersCount(c),
        onRoomClosed: () => { alert('Комната закрыта.'); navigate('/main'); },
        onTime: (t) => setTimers(t),
        onStart: (s) => {
            setStatus('playing');
            setGame(new Chess(s.fen));
            setFen(s.fen);
            setLastMove(null);
            setTimers(s.timers);
            setPremoves([]);
            setPendingCondition(null);
            setIsInitialized(true);
        },
        onEnd: (r) => {
            setStatus('finished'); setDisconnectTimer(null); setPremoves([]); setPendingCondition(null);
            const change = r.ratingChanges ? (myRole === 'white' ? r.ratingChanges.white : r.ratingChanges.black) : 0;
            const iWon = r.winnerColor === myRole;
            setModal({
                show: true, type: 'end', reason: r.reason,
                title: !r.winnerColor ? 'Ничья' : (myRole === null ? 'Конец игры' : (iWon ? '🏆 Победа!' : '❌ Поражение')),
                msg: !r.winnerColor
                    ? 'Партия завершилась вничью.'
                    : (myRole === null
                        ? `Победили ${r.winnerColor === 'white' ? 'Белые' : 'Черные'}`
                        : `${iWon ? 'Вы выиграли' : 'Вы проиграли'}${change !== 0 ? `. Рейтинг: ${change > 0 ? '+' : ''}${change}` : ''}`)
            });
        },
        onChat: (m) => setMessages(p => [...p, m]),
        onDrawOffered: (d) => setModal({ show: true, title: 'Ничья', msg: `${d.by} предлагает ничью`, type: 'draw-offer' }),
        onDrawDeclined: () => alert('Противник отклонил ничью'),
        onUserDisconnect: (d) => setDisconnectTimer(d.time),
        onReconnect: () => setDisconnectTimer(null),
        onRematchOffered: (d) => setModal({ show: true, title: 'Реванш', msg: `${d.by} хочет реванш!`, type: 'rematch-offer' }),
        onRematchStarted: (d) => {
            setModal({ show: false });
            setGame(new Chess(d.fen));
            setFen(d.fen);
            setLastMove(null);
            setStatus('ready');
            setReadyStatus({ white: false, black: false });
            if (myRole === 'white') setMyRole('black'); else if (myRole === 'black') setMyRole('white');
            setMessages(p => [...p, { id: Date.now(), isSystem: true, text: "Реванш начат!" }]);
        }
    });

    useEffect(() => { messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' }); }, [messages]);

    useEffect(() => {
        if (status !== 'playing') return;
        const interval = setInterval(() => {
            const turn = game.turn() === 'w' ? 'white' : 'black';
            setTimers(prev => ({ ...prev, [turn]: Math.max(0, (prev[turn] || 0) - 1000) }));
            if (disconnectTimer !== null) setDisconnectTimer(p => Math.max(0, p - 1));
        }, 1000);
        return () => clearInterval(interval);
    }, [status, game, disconnectTimer]);

    useEffect(() => {
        if (status === 'playing' && myRole && game.turn() === myRole.charAt(0) && premoves.length > 0) {
            const gameCopy = new Chess(game.fen());
            let validMoveFound = false;
            let moveToEmit = null;
            let remainingPremoves = [...premoves];

            while (remainingPremoves.length > 0 && !validMoveFound) {
                const next = remainingPremoves.shift();

                if (next.condition) {
                    if (lastMove && next.condition.from === lastMove.from && next.condition.to === lastMove.to) {
                        try {
                            if (gameCopy.move(next.move)) {
                                validMoveFound = true;
                                moveToEmit = next.move;
                            }
                        } catch (e) { }
                    } else {
                        remainingPremoves = [];
                    }
                } else {
                    try {
                        if (gameCopy.move(next.move)) {
                            validMoveFound = true;
                            moveToEmit = next.move;
                        } else {
                            remainingPremoves = [];
                        }
                    } catch (e) {
                        remainingPremoves = [];
                    }
                }
            }

            if (validMoveFound) {
                setGame(gameCopy);
                setFen(gameCopy.fen());
                setLastMove(moveToEmit);
                setPremoves(remainingPremoves);
                emit('game:move', { move: moveToEmit });
            } else {
                setPremoves([]);
            }
        }
    }, [fen, myRole, status, game, emit, lastMove, premoves]);

    const handleMove = (sourceSquare, targetSquare, piece) => {
        if (myRole === null || status !== 'playing') return false;

        const turnColor = game.turn() === 'w' ? 'white' : 'black';
        const isPromotion = piece[1] === 'P' && (targetSquare[1] === '8' || targetSquare[1] === '1');

        // --- ХОД ТЕКУЩЕГО ИГРОКА ---
        if (myRole === turnColor) {
            // Если это превращение – пусть доска покажет диалог, мы обработаем в onPromotionPieceSelect
            if (isPromotion) return false;

            // Обычный ход (без превращения)
            try {
                const gameCopy = new Chess(game.fen());
                const moveData = { from: sourceSquare, to: targetSquare };
                if (gameCopy.move(moveData)) {
                    setGame(gameCopy);
                    setFen(gameCopy.fen());
                    setLastMove(moveData);
                    setPremoves([]);
                    setPendingCondition(null);
                    emit('game:move', { move: moveData });
                    return true;
                }
            } catch (e) { }
            return false;
        }

        // --- ХОД ПРОТИВНИКА (PREMOVE) ---
        const isMyPiece = piece[0] === myRole.charAt(0);
        let moveData = { from: sourceSquare, to: targetSquare };
        if (isPromotion) moveData.promotion = 'q'; // premove всегда превращаем в ферзя

        if (!isMyPiece) {
            setPendingCondition(moveData);
            return false;
        } else {
            setPremoves(prev => [...prev, { condition: pendingCondition, move: moveData }]);
            setPendingCondition(null);
            return false;
        }
    };

    const customStyles = {};
    if (lastMove) {
        customStyles[lastMove.from] = { backgroundColor: 'rgba(255, 255, 0, 0.4)' };
        customStyles[lastMove.to] = { backgroundColor: 'rgba(255, 255, 0, 0.4)' };
    }

    if (pendingCondition) {
        customStyles[pendingCondition.from] = { backgroundColor: 'rgba(255, 165, 0, 0.6)' };
        customStyles[pendingCondition.to] = { backgroundColor: 'rgba(255, 165, 0, 0.6)' };
    }

    premoves.forEach(p => {
        if (p.condition) {
            customStyles[p.condition.from] = { backgroundColor: 'rgba(255, 165, 0, 0.6)' };
            customStyles[p.condition.to] = { backgroundColor: 'rgba(255, 165, 0, 0.6)' };
        }
        customStyles[p.move.from] = { backgroundColor: 'rgba(255, 0, 0, 0.5)' };
        customStyles[p.move.to] = { backgroundColor: 'rgba(255, 0, 0, 0.5)' };
    });

    if (game.inCheck()) {
        const board = game.board();
        for (let r = 0; r < 8; r++) {
            for (let c = 0; c < 8; c++) {
                if (board[r][c] && board[r][c].type === 'k' && board[r][c].color === game.turn()) {
                    const sq = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'][c] + (8 - r);
                    customStyles[sq] = { background: 'radial-gradient(circle, red, transparent)' };
                }
            }
        }
    }

    const formatTime = (ms) => {
        if (!ms) return "00:00";
        const totalSeconds = Math.floor(ms / 1000);
        return `${Math.floor(totalSeconds / 60).toString().padStart(2, '0')}:${(totalSeconds % 60).toString().padStart(2, '0')}`;
    };

    const isSpectator = myRole === null;
    const topP = isSpectator ? 'black' : (myRole === 'white' ? 'black' : 'white');
    const botP = isSpectator ? 'white' : myRole;

    const handleReadyClick = () => {
        const opponentColor = myRole === 'white' ? 'black' : 'white';
        const opponentName = players[opponentColor]?.name;

        const amIGuest = user?.isGuest || user?.username?.startsWith('Гость_');
        const isOpponentGuest = opponentName?.startsWith('Гость_');

        if (!amIGuest && isOpponentGuest && !readyStatus[myRole]) {
            const confirmed = window.confirm(
                "Оппонент является гостем!\n\nРейтинговые очки за эту партию не начисляются и не списываются (рейтинг не изменится).\nВы уверены, что хотите начать игру?"
            );
            if (confirmed) {
                emit('game:ready');
            }
        } else {
            emit('game:ready');
        }
    };

    // ✅ Вычисление активного хода и стилей таймеров
    const currentTurn = game.turn() === 'w' ? 'white' : 'black';
    const isTopActive = status === 'playing' && currentTurn === topP;
    const isBotActive = status === 'playing' && currentTurn === botP;

    const isTopWarning = isTopActive && timers[topP] !== null && timers[topP] !== undefined && timers[topP] <= 20000;
    const isBotWarning = isBotActive && timers[botP] !== null && timers[botP] !== undefined && timers[botP] <= 20000;
    const topTimerClass = `timer opp-timer ${isTopActive ? 'active-timer' : ''} ${isTopWarning ? 'warning-timer' : ''}`.trim();
    const botTimerClass = `timer my-timer ${isBotActive ? 'active-timer' : ''} ${isBotWarning ? 'warning-timer' : ''}`.trim();

    return (
        <div className="game-page" onContextMenu={e => { e.preventDefault(); setPremoves([]); setPendingCondition(null); setPendingPromotion(null); }}>
            {viewProfile && <ProfileModal username={viewProfile} onClose={() => setViewProfile(null)} />}

            {modal.show && (
                <div className="modal-overlay">
                    <div className="modal-content text-center">
                        <h2>{modal.title}</h2><p>{modal.msg}</p>
                        <div className="modal-actions justify-center">
                            {modal.type === 'surrender' && !isSpectator && <>
                                <button className="modal-btn-submit" style={{ backgroundColor: '#dc3545' }} onClick={() => { emit('game:surrender'); setModal({ show: false }); }}>Да, сдаться</button>
                                <button className="modal-btn-cancel" onClick={() => setModal({ show: false })}>Отмена</button>
                            </>}

                            {modal.type === 'end' && !isSpectator && modal.reason !== 'disconnect' && (
                                <button className="modal-btn-submit" onClick={() => { emit('game:rematch-offer'); setModal({ show: false }); }}>Предложить реванш</button>
                            )}
                            {modal.type === 'draw-offer' && !isSpectator && <>
                                <button className="modal-btn-submit" onClick={() => { emit('game:draw-reply', { accept: true }); setModal({ show: false }); }}>Принять</button>
                                <button className="modal-btn-cancel" onClick={() => { emit('game:draw-reply', { accept: false }); setModal({ show: false }); }}>Отклонить</button>
                            </>}
                            {modal.type === 'rematch-offer' && !isSpectator && <>
                                <button className="modal-btn-submit" onClick={() => { emit('game:rematch-reply', { accept: true }); setModal({ show: false }); }}>Играть!</button>
                                <button className="modal-btn-cancel" onClick={() => { emit('game:rematch-reply', { accept: false }); setModal({ show: false }); }}>Отклонить</button>
                            </>}

                            {modal.type !== 'surrender' && (
                                <button className="modal-btn-cancel" onClick={() => setModal({ show: false })}>Закрыть</button>
                            )}
                        </div>
                    </div>
                </div>
            )}

            <div className="game-layout">
                <div className="game-board-area">
                    {disconnectTimer !== null && (
                        <div className="disconnect-warning">
                            ⚠️ Противник отключился! Ожидание: <b>{disconnectTimer} сек.</b>
                        </div>
                    )}

                    <div className="game-info-banner">
                        <div style={{ cursor: 'pointer' }} onClick={() => players[topP]?.name && setViewProfile(players[topP].name)}>
                            {players[topP]?.name ? `${players[topP].name} (★ ${players[topP].rating})` : `Код комнаты: ${roomId}`}
                        </div>
                        <div className={topTimerClass}>{formatTime(timers[topP])}</div>
                    </div>

                    <div className="board-wrapper" style={{ width: '100%', maxWidth: '600px', margin: '0 auto' }}>
                        {isInitialized ? (
                            <Chessboard
                                position={fen}
                                onPieceDrop={handleMove}
                                onPromotionPieceSelect={(piece, promoteFromSquare, promoteToSquare) => {
                                    // Если кликнули в пустую клетку или piece не передан — выходим без ошибки
                                    if (!piece || !promoteFromSquare || !promoteToSquare) return;

                                    const promotionPiece = piece[1].toLowerCase();
                                    const moveData = {
                                        from: promoteFromSquare,
                                        to: promoteToSquare,
                                        promotion: promotionPiece,
                                    };

                                    try {
                                        const gameCopy = new Chess(game.fen());
                                        if (gameCopy.move(moveData)) {
                                            setGame(gameCopy);
                                            setFen(gameCopy.fen());
                                            setLastMove(moveData);
                                            setPremoves([]);
                                            setPendingCondition(null);
                                            emit('game:move', { move: moveData });
                                        }
                                    } catch (e) { }
                                }}
                                boardOrientation={isSpectator ? 'white' : myRole}
                                arePiecesDraggable={!isSpectator && status === 'playing'}
                                customSquareStyles={customStyles}
                                customBoardStyle={{ borderRadius: '4px', boxShadow: '0 5px 15px rgba(0,0,0,0.5)' }}
                            />
                        ) : (
                            <div className="chessboard-placeholder">
                                Загрузка доски...
                            </div>
                        )}
                    </div>

                    {/* ✅ Обернули нижний баннер в position: relative */}
                    <div style={{ position: 'relative' }}>
                        <div className="game-info-banner mt-top" style={{ marginBottom: 0 }}>
                            <div style={{ cursor: 'pointer' }} onClick={() => players[botP]?.name && setViewProfile(players[botP].name)}>
                                {players[botP]?.name ? `${players[botP].name} (★ ${players[botP].rating})` : user.username}
                            </div>
                            <div className={botTimerClass}>{formatTime(timers[botP])}</div>
                        </div>
                    </div>
                </div>

                <div className="game-sidebar">
                    <div className="game-chat">
                        <div className="chat-header">
                            <span>💬 Чат</span>
                            <span style={{ color: '#ccc', fontWeight: 'normal', fontSize: '0.9rem' }}>👁 {watchersCount}</span>
                        </div>

                        <div className="chat-messages">
                            {messages.map(msg => msg.isSystem ? (
                                <div key={msg.id} className="chat-system">{msg.text}</div>
                            ) : (
                                <div key={msg.id} className="chat-msg">
                                    <span className="chat-user">{msg.username}:</span> <span className="chat-text">{msg.text}</span>
                                </div>
                            ))}
                            <div ref={messagesEndRef} />
                        </div>
                        <form className="chat-input" onSubmit={e => { e.preventDefault(); if (chatInput.trim()) { emit('game:chat-message', { text: chatInput }); setChatInput(''); } }}>
                            <input value={chatInput} onChange={e => setChatInput(e.target.value)} placeholder="Сообщение..." />
                            <button type="submit">➤</button>
                        </form>
                    </div>
                    <div className="action-buttons">
                        {isSpectator ? <button className="leave-btn" onClick={() => navigate('/main')}>🚪 Покинуть комнату</button> : <>
                            {(status === 'waiting' || status === 'ready' || status === 'finished') && (
                                <button className="leave-btn" onClick={() => { fetch(`http://localhost:5000/api/rooms/${roomId}/leave`, { method: 'POST', headers: { 'Authorization': `Bearer ${localStorage.getItem(TOKEN_KEY)}` } }); navigate('/main'); }}>🚪 Покинуть комнату</button>
                            )}
                            {status === 'ready' && <button className={`ready-btn ${readyStatus[myRole] ? 'active' : ''}`} onClick={handleReadyClick}>{readyStatus[myRole] ? '✅ Готов' : 'Подтвердить готовность'}</button>}
                            {status === 'playing' && <>
                                <button className="draw-btn" onClick={() => emit('game:draw-offer')}>🤝 Предложить ничью</button>
                                <button className="leave-btn" onClick={() => setModal({ show: true, type: 'surrender', title: 'Сдаться?', msg: 'Вы уверены, что хотите признать поражение?' })}>🏳️ Сдаться</button>
                            </>}
                        </>}
                    </div>
                </div>
            </div>
        </div>
    );
}
export default GamePage;