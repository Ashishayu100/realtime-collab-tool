import React, { createContext, useContext, useEffect, useState, useRef } from 'react';
import io from 'socket.io-client';
import { useAuth } from './AuthContext';

const SocketContext = createContext();

export const useSocket = () => {
  const context = useContext(SocketContext);
  if (!context) {
    throw new Error('useSocket must be used within SocketProvider');
  }
  return context;
};

export const SocketProvider = ({ children }) => {
  const [socket, setSocket] = useState(null);
  const [isConnected, setIsConnected] = useState(false);
  const { token } = useAuth();
  const socketRef = useRef(null);

  useEffect(() => {
    // Only create socket if we have token and don't already have a socket
    if (token && !socketRef.current) {
      console.log('Creating socket connection...');
      
      const newSocket = io('http://localhost:5000', {
        auth: {
          token: token
        },
        reconnection: true,
        reconnectionAttempts: 5,
        reconnectionDelay: 1000,
      });

      newSocket.on('connect', () => {
        console.log('Socket connected');
        setIsConnected(true);
      });

      newSocket.on('disconnect', () => {
        console.log('Socket disconnected');
        setIsConnected(false);
      });

      newSocket.on('error', (error) => {
        console.error('Socket error:', error);
      });

      socketRef.current = newSocket;
      setSocket(newSocket);
    } else if (!token && socketRef.current) {
      // If no token, close any existing socket
      console.log('Closing socket connection (no token)');
      socketRef.current.close();
      socketRef.current = null;
      setSocket(null);
      setIsConnected(false);
    }

    // Cleanup on unmount
    return () => {
      if (socketRef.current) {
        console.log('Cleaning up socket connection');
        socketRef.current.close();
        socketRef.current = null;
      }
    };
  }, [token]);

  const joinDocument = (documentId) => {
    if (socketRef.current && isConnected) {
      console.log('Joining document:', documentId);
      socketRef.current.emit('join-document', documentId);
    }
  };

  const sendDocumentChange = (documentId, changes, content) => {
    if (socketRef.current && isConnected) {
      socketRef.current.emit('document-change', {
        documentId,
        changes,
        content
      });
    }
  };

  const updateCursorPosition = (documentId, position, selection) => {
    if (socketRef.current && isConnected) {
      socketRef.current.emit('cursor-position', {
        documentId,
        position,
        selection
      });
    }
  };

  const value = {
    socket: socketRef.current,
    isConnected,
    joinDocument,
    sendDocumentChange,
    updateCursorPosition
  };

  return (
    <SocketContext.Provider value={value}>
      {children}
    </SocketContext.Provider>
  );
};