const Document = require('../models/Document');
const User = require('../models/User');
const jwt = require('jsonwebtoken');

// Store active connections
const activeConnections = new Map();

const socketAuth = async (socket, next) => {
  try {
    const token = socket.handshake.auth.token;
    console.log('Socket auth attempt with token:', token ? 'Token present' : 'No token');
    
    if (!token) {
      return next(new Error('Authentication error - No token'));
    }

    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    console.log('Token decoded, userId:', decoded.userId);
    
    const user = await User.findById(decoded.userId).select('-password');
    
    if (!user) {
      console.log('User not found for ID:', decoded.userId);
      return next(new Error('User not found'));
    }

    console.log('User authenticated:', user.username);
    socket.userId = user._id.toString();
    socket.user = user;
    next();
  } catch (err) {
    console.error('Socket auth error:', err.message);
    next(new Error('Authentication error'));
  }
};

const handleSocketConnection = (io) => {
  // Authentication middleware
  io.use(socketAuth);

  io.on('connection', (socket) => {
    console.log(`User ${socket.user.username} connected (${socket.id})`);
    
    // Store user connection
    activeConnections.set(socket.id, {
      userId: socket.userId,
      username: socket.user.username,
      documentId: null
    });

    // Join a document room
    socket.on('join-document', async (documentId) => {
      try {
        if (!documentId) {
          socket.emit('error', { message: 'Document ID required' });
          return;
        }

        console.log(`${socket.user.username} joining document ${documentId}`);
        
        // Leave previous room if any
        const currentConnection = activeConnections.get(socket.id);
        if (currentConnection.documentId) {
          socket.leave(currentConnection.documentId);
          await removeUserFromDocument(currentConnection.documentId, socket.userId);
        }

        // Find document and check access
        const document = await Document.findById(documentId);
        if (!document) {
          socket.emit('error', { message: 'Document not found' });
          return;
        }

        const access = document.hasAccess(socket.userId);
        if (!access) {
          socket.emit('error', { message: 'Access denied' });
          return;
        }

        // Join the room
        socket.join(documentId);
        currentConnection.documentId = documentId;

        // Add user to active users in document (avoid duplicates)
        await Document.findByIdAndUpdate(documentId, {
          $pull: { activeUsers: { userId: socket.userId } }
        });
        await Document.findByIdAndUpdate(documentId, {
          $push: {
            activeUsers: {
              userId: socket.userId,
              socketId: socket.id,
              color: generateUserColor()
            }
          }
        });

        // Send document content to the user
        socket.emit('document-loaded', {
          document: {
            _id: document._id,
            title: document.title,
            content: document.content,
            access: access
          }
        });

        // Notify others in the room
        socket.to(documentId).emit('user-joined', {
          userId: socket.userId,
          username: socket.user.username
        });

        // Get and send active users list
        const updatedDoc = await Document.findById(documentId)
          .populate('activeUsers.userId', 'username');
        
        if (updatedDoc && updatedDoc.activeUsers) {
          io.to(documentId).emit('active-users', {
            users: updatedDoc.activeUsers.map(u => ({
              userId: (u.userId && u.userId._id) ? u.userId._id : u.userId,
              username: (u.userId && u.userId.username) ? u.userId.username : socket.user.username,
              color: u.color
            }))
          });
        }

      } catch (error) {
        console.error('Error joining document:', error);
        socket.emit('error', { message: 'Failed to join document' });
      }
    });

    // Handle document changes (broadcast only; saving handled via HTTP)
    // Handle document changes
socket.on('document-change', async (data) => {
  try {
    const { documentId, changes, content } = data;
    console.log(`Document change from ${socket.user.username} for doc ${documentId}`);
    console.log(`Broadcasting to room: ${documentId}`);
    
    // Get list of sockets in the room
    const roomSockets = await io.in(documentId).fetchSockets();
    console.log(`Users in room: ${roomSockets.length}`);
    
    // Verify user has edit access
    const document = await Document.findById(documentId);
    if (!document) {
      console.log('Document not found');
      return;
    }
    
    const access = document.hasAccess(socket.userId);
    
    if (access !== 'owner' && access !== 'editor') {
      console.log('User does not have edit permission');
      socket.emit('error', { message: 'No edit permission' });
      return;
    }

    // Broadcast to all OTHER users in the room
    socket.to(documentId).emit('document-updated', {
      changes,
      content,
      userId: socket.userId,
      username: socket.user.username,
      timestamp: new Date()
    });
    
    console.log('Change broadcasted to other users');

  } catch (error) {
    console.error('Error handling document change:', error);
    socket.emit('error', { message: 'Failed to update document' });
  }
});

    // -------------------------------
    // NEW: Cursor and Typing Handlers
    // -------------------------------

    // Handle cursor position updates
    socket.on('cursor-position', async (data) => {
      try {
        const { documentId, range } = data || {};
        if (!documentId || !range) return;

        // Read user's color from activeUsers for this document
        const doc = await Document.findById(documentId);
        const activeUser = doc?.activeUsers?.find(
          u => u.userId.toString() === socket.userId
        );

        socket.to(documentId).emit('cursor-update', {
          userId: socket.userId,
          username: socket.user.username,
          range,
          color: activeUser?.color || '#667eea'
        });
      } catch (err) {
        console.error('cursor-position error:', err);
      }
    });

    // Handle typing indicators (start)
    socket.on('user-typing', (data) => {
      try {
        const { documentId } = data || {};
        if (!documentId) return;

        socket.to(documentId).emit('user-typing', { 
          userId: socket.userId, 
          username: socket.user.username 
        });
      } catch (err) {
        console.error('user-typing error:', err);
      }
    });

    // Handle typing indicators (stop)
    socket.on('user-stopped-typing', (data) => {
      try {
        const { documentId } = data || {};
        if (!documentId) return;

        socket.to(documentId).emit('user-stopped-typing', { 
          userId: socket.userId, 
          username: socket.user.username 
        });
      } catch (err) {
        console.error('user-stopped-typing error:', err);
      }
    });

    // Handle disconnection
    socket.on('disconnect', async () => {
      console.log(`User ${socket.user.username} disconnected (${socket.id})`);
      
      const connection = activeConnections.get(socket.id);
      if (connection && connection.documentId) {
        await removeUserFromDocument(connection.documentId, socket.userId);
        
        // Notify others in the room
        socket.to(connection.documentId).emit('user-left', {
          userId: socket.userId,
          username: socket.user.username
        });

        // Update active users list
        const document = await Document.findById(connection.documentId)
          .populate('activeUsers.userId', 'username');
        
        if (document) {
          socket.to(connection.documentId).emit('active-users', {
            users: document.activeUsers.map(u => ({
              userId: (u.userId && u.userId._id) ? u.userId._id : u.userId,
              username: (u.userId && u.userId.username) ? u.userId.username : socket.user.username,
              color: u.color
            }))
          });
        }
      }
      
      activeConnections.delete(socket.id);
    });
  });
};

// Helper function to remove user from document
const removeUserFromDocument = async (documentId, userId) => {
  try {
    await Document.findByIdAndUpdate(documentId, {
      $pull: { activeUsers: { userId: userId } }
    });
  } catch (err) {
    console.error('removeUserFromDocument error:', err);
  }
};

// Helper function to generate user color
const generateUserColor = () => {
  const colors = [
    '#FF6B6B', '#4ECDC4', '#45B7D1', '#96CEB4', 
    '#FFEAA7', '#DDA0DD', '#98D8C8', '#F7DC6F'
  ];
  return colors[Math.floor(Math.random() * colors.length)];
};

module.exports = handleSocketConnection;
