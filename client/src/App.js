import './App.css';
import { useEffect, useState } from 'react';
import axios from 'axios';

function App() {
  const [serverMessage, setServerMessage] = useState('');

  useEffect(() => {
    // Test connection to backend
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
      <p>Welcome to our document editor!</p>
      <p>Server status: {serverMessage || 'Connecting...'}</p>
    </div>
  );
}

export default App;