import React, { createContext, useContext, useEffect, useState } from 'react';
import io from 'socket.io-client';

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

  useEffect(() => {
    // Get token from localStorage (we'll set this up later)
    const token = localStorage.getItem('token');
    
    if (token) {
      const newSocket = io('http://localhost:5000', {
        auth: {
          token: token
        }
      });

      newSocket.on('connect', () => {
        console.log('Connected to server');
        setIsConnected(true);
      });

      newSocket.on('disconnect', () => {
        console.log('Disconnected from server');
        setIsConnected(false);
      });

      newSocket.on('error', (error) => {
        console.error('Socket error:', error);
      });

      setSocket(newSocket);

      return () => {
        newSocket.close();
      };
    }
  }, []);

  const joinDocument = (documentId) => {
    if (socket) {
      socket.emit('join-document', documentId);
    }
  };

  const sendDocumentChange = (documentId, changes, content) => {
    if (socket) {
      socket.emit('document-change', {
        documentId,
        changes,
        content
      });
    }
  };

  const updateCursorPosition = (documentId, position, selection) => {
    if (socket) {
      socket.emit('cursor-position', {
        documentId,
        position,
        selection
      });
    }
  };

  const value = {
    socket,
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