const Document = require('../models/Document');
const User = require('../models/User');
const jwt = require('jsonwebtoken');

// Store active connections
const activeConnections = new Map();

const socketAuth = async (socket, next) => {
  try {
    const token = socket.handshake.auth.token;
    if (!token) {
      return next(new Error('Authentication error'));
    }

    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    const user = await User.findById(decoded.userId).select('-password');
    
    if (!user) {
      return next(new Error('User not found'));
    }

    socket.userId = user._id.toString();
    socket.user = user;
    next();
  } catch (err) {
    next(new Error('Authentication error'));
  }
};

const handleSocketConnection = (io) => {
  // Authentication middleware
  io.use(socketAuth);

  io.on('connection', (socket) => {
    console.log(`User ${socket.user.username} connected`);
    
    // Store user connection
    activeConnections.set(socket.id, {
      userId: socket.userId,
      username: socket.user.username,
      documentId: null
    });

    // Join a document room
    socket.on('join-document', async (documentId) => {
      try {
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

        // Add user to active users in document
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
        
        io.to(documentId).emit('active-users', {
          users: updatedDoc.activeUsers.map(u => ({
            userId: u.userId._id,
            username: u.userId.username,
            color: u.color
          }))
        });

      } catch (error) {
        console.error('Error joining document:', error);
        socket.emit('error', { message: 'Failed to join document' });
      }
    });

    // Handle document changes
    socket.on('document-change', async (data) => {
      try {
        const { documentId, changes, content } = data;
        
        // Verify user has edit access
        const document = await Document.findById(documentId);
        const access = document.hasAccess(socket.userId);
        
        if (access !== 'owner' && access !== 'editor') {
          socket.emit('error', { message: 'No edit permission' });
          return;
        }

        // Update document
        document.content = content;
        document.lastModified = new Date();
        document.lastModifiedBy = socket.userId;
        document.version += 1;

        // Add to history (keep last 20 versions)
        document.history.push({
          content: content,
          modifiedBy: socket.userId,
          version: document.version
        });
        
        if (document.history.length > 20) {
          document.history.shift();
        }

        await document.save();

        // Broadcast changes to other users in the room
        socket.to(documentId).emit('document-updated', {
          changes,
          content,
          userId: socket.userId,
          username: socket.user.username,
          version: document.version
        });

      } catch (error) {
        console.error('Error updating document:', error);
        socket.emit('error', { message: 'Failed to update document' });
      }
    });

    // Handle cursor position updates
    socket.on('cursor-position', async (data) => {
      const { documentId, position, selection } = data;
      
      // Update user's cursor position in database
      await Document.updateOne(
        { 
          _id: documentId, 
          'activeUsers.userId': socket.userId 
        },
        {
          $set: {
            'activeUsers.$.cursor': {
              position,
              selection
            }
          }
        }
      );

      // Broadcast to others in the room
      socket.to(documentId).emit('cursor-update', {
        userId: socket.userId,
        username: socket.user.username,
        position,
        selection
      });
    });

    // Handle disconnection
    socket.on('disconnect', async () => {
      console.log(`User ${socket.user.username} disconnected`);
      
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
        
        socket.to(connection.documentId).emit('active-users', {
          users: document.activeUsers.map(u => ({
            userId: u.userId._id,
            username: u.userId.username,
            color: u.color
          }))
        });
      }
      
      activeConnections.delete(socket.id);
    });
  });
};

// Helper function to remove user from document
const removeUserFromDocument = async (documentId, userId) => {
  await Document.findByIdAndUpdate(documentId, {
    $pull: { activeUsers: { userId: userId } }
  });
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