// server/server.js
require('dotenv').config();

const express = require('express');
const cors = require('cors');
const { createServer } = require('http');
const { Server } = require('socket.io');

const connectDB = require('./config/db');
const handleSocketConnection = require('./socket/socketHandlers');

// Routes
const documentRoutes = require('./routes/documents');
const authRoutes = require('./routes/auth');

const app = express();
const httpServer = createServer(app);

// ------- CORS (HTTP) -------
const corsOptions = {
  origin:
    process.env.NODE_ENV === 'production'
      ? process.env.CLIENT_URL // e.g. https://your-frontend.vercel.app
      : 'http://localhost:3000',
  credentials: true,
};
app.use(cors(corsOptions));

// ------- JSON body parsing -------
app.use(express.json());

// ------- Socket.IO with CORS -------
const io = new Server(httpServer, {
  cors: {
    origin:
      process.env.NODE_ENV === 'production'
        ? process.env.CLIENT_URL
        : 'http://localhost:3000',
    methods: ['GET', 'POST'],
    credentials: true,
  },
});

const PORT = process.env.PORT || 5000;

// Connect to Database
connectDB();

// Basic health/info
app.get('/', (req, res) => {
  res.json({ message: 'Server is running!' });
});

// API Routes
app.use('/api/auth', authRoutes);
app.use('/api/documents', documentRoutes);

// Socket.IO handlers
handleSocketConnection(io);

// Start server
httpServer.listen(PORT, '0.0.0.0', () => {
  console.log(
    `Server running on port ${PORT} (NODE_ENV=${process.env.NODE_ENV || 'development'})`
  );
});
