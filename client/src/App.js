import './App.css';
import { useEffect, useState } from 'react';
import axios from 'axios';
import { SocketProvider, useSocket } from './context/SocketContext';

function AppContent() {
  const [serverMessage, setServerMessage] = useState('');
  const { isConnected } = useSocket();

  useEffect(() => {
    axios.get('http://localhost:5000')
      .then(response => {
        setServerMessage(response.data.message);
      })
      .catch(error => {
        console.error('Error connecting to server:', error);
      });
  }, []);

  return (
    <div className="App">
      <h1>Real-Time Collaboration Tool</h1>
      <p>Server status: {serverMessage || 'Connecting...'}</p>
      <p>Socket status: {isConnected ? '🟢 Connected' : '🔴 Disconnected'}</p>
    </div>
  );
}

function App() {
  return (
    <SocketProvider>
      <AppContent />
    </SocketProvider>
  );
}

export default App;