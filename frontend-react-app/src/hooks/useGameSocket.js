// src/hooks/useGameSocket.js
import { useEffect, useRef, useState, useCallback } from 'react';
import { io } from 'socket.io-client';
import { TOKEN_KEY } from '../utils/auth';

export function useGameSocket(roomId, events) {
  const socketRef = useRef(null);
  const [connected, setConnected] = useState(false);

  const eventsRef = useRef(events);
  useEffect(() => { eventsRef.current = events; }, [events]);

  const connect = useCallback(() => {
    if (socketRef.current?.connected) return;
    const token = localStorage.getItem(TOKEN_KEY);
    if (!token) return;

    const socket = io('http://localhost:5000', {
      auth: { token }, transports: ['websocket'], reconnection: true
    });

    socket.on('connect', () => {
      setConnected(true);
      socket.emit('game:join', { roomId });
    });

    socket.on('game:state', (s) => eventsRef.current.onState?.(s));
    socket.on('game:time', (t) => eventsRef.current.onTime?.(t));
    socket.on('game:start', (s) => eventsRef.current.onStart?.(s));
    socket.on('game:end', (r) => eventsRef.current.onEnd?.(r));
    socket.on('game:chat-message', (m) => eventsRef.current.onChat?.(m));
    socket.on('game:draw-offered', (d) => eventsRef.current.onDrawOffered?.(d));
    socket.on('game:draw-declined', () => eventsRef.current.onDrawDeclined?.());
    socket.on('game:user-disconnected', (d) => eventsRef.current.onUserDisconnect?.(d));
    socket.on('game:reconnected', (d) => eventsRef.current.onReconnect?.(d));
    socket.on('game:rematch-offered', (d) => eventsRef.current.onRematchOffered?.(d));
    socket.on('game:rematch-started', (d) => eventsRef.current.onRematchStarted?.(d));
    socket.on('game:online-users', (d) => eventsRef.current.onOnline?.(d.users));
    
    // Новые слушатели
    socket.on('game:players-update', (d) => eventsRef.current.onPlayersUpdate?.(d));
    socket.on('game:room-closed', () => eventsRef.current.onRoomClosed?.());
    socket.on('game:watchers-update', (count) => eventsRef.current.onWatchersUpdate?.(count));

    socketRef.current = socket;
    return () => { if (socket.connected) socket.disconnect(); };
  }, [roomId]);

  const emit = useCallback((event, data) => {
    if (socketRef.current?.connected) socketRef.current.emit(event, { roomId, ...data });
  }, [roomId]);

  useEffect(() => {
    const cleanup = connect();
    return () => { cleanup?.(); socketRef.current?.disconnect(); };
  }, [connect]);

  return { connected, emit };
}