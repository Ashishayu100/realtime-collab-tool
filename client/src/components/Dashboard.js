import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import axios from 'axios';
import './Dashboard.css';

function Dashboard() {
  const [documents, setDocuments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showNewDocModal, setShowNewDocModal] = useState(false);
  const [newDocTitle, setNewDocTitle] = useState('');
  const [currentUser, setCurrentUser] = useState(null);
  
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  useEffect(() => {
  // Fetch fresh data every time component mounts
  fetchDocuments();
  fetchUserProfile();
  
  // Optional: Set up interval to refresh
  const interval = setInterval(fetchDocuments, 30000); // Refresh every 30 seconds
  
  return () => clearInterval(interval);
}, []);

  const fetchUserProfile = async () => {
    try {
      const token = localStorage.getItem('token');
      const response = await axios.get('http://localhost:5000/api/auth/profile', {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      setCurrentUser(response.data.user);
    } catch (error) {
      console.error('Error fetching profile:', error);
    }
  };

  const fetchDocuments = async () => {
    try {
      const response = await axios.get('http://localhost:5000/api/documents');
      setDocuments(response.data);
    } catch (error) {
      console.error('Error fetching documents:', error);
    } finally {
      setLoading(false);
    }
  };

  const createDocument = async () => {
    try {
      const response = await axios.post('http://localhost:5000/api/documents', {
        title: newDocTitle || 'Untitled Document'
      });
      
      navigate(`/document/${response.data._id}`);
    } catch (error) {
      console.error('Error creating document:', error);
    }
  };

  const deleteDocument = async (id, e) => {
    e.stopPropagation();
    if (window.confirm('Are you sure you want to delete this document?')) {
      try {
        await axios.delete(`http://localhost:5000/api/documents/${id}`);
        fetchDocuments();
      } catch (error) {
        alert('Error deleting document: ' + error.response?.data?.message);
      }
    }
  };

  const handleLogout = () => {
    logout();
    navigate('/login');
  };

  return (
    <div className="dashboard">
      <header className="dashboard-header">
        <h1>My Documents</h1>
        <div className="header-actions">
          <span className="user-info">
  👤 {currentUser?.username || currentUser?.email || user?.email || 'User'}
</span>
          <button onClick={handleLogout} className="logout-btn">
            Logout
          </button>
        </div>
      </header>

      <div className="dashboard-content">
        <button 
          className="new-doc-btn"
          onClick={() => setShowNewDocModal(true)}
        >
          + New Document
        </button>

        {loading ? (
          <div className="loading">Loading documents...</div>
        ) : documents.length === 0 ? (
          <div className="empty-state">
            <p>No documents yet</p>
            <p>Create your first document to get started!</p>
          </div>
        ) : (
          <div className="documents-grid">
            {documents.map(doc => (
              <div 
                key={doc._id} 
                className="document-card"
                onClick={() => navigate(`/document/${doc._id}`)}
              >
                <h3>{doc.title}</h3>
                <p className="doc-meta">
                  Last modified: {new Date(doc.lastModified).toLocaleDateString()}
                </p>
                <p className="doc-owner">
                  Owner: {doc.owner.username || doc.owner.email}
                </p>
                {doc.owner._id === user?.id && (
                  <button 
                    className="delete-btn"
                    onClick={(e) => deleteDocument(doc._id, e)}
                  >
                    🗑️
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {showNewDocModal && (
        <div className="modal-overlay" onClick={() => setShowNewDocModal(false)}>
          <div className="modal" onClick={e => e.stopPropagation()}>
            <h2>Create New Document</h2>
            <input
              type="text"
              placeholder="Document title (optional)"
              value={newDocTitle}
              onChange={(e) => setNewDocTitle(e.target.value)}
              onKeyPress={(e) => {
                if (e.key === 'Enter') createDocument();
              }}
            />
            <div className="modal-actions">
              <button onClick={createDocument}>Create</button>
              <button onClick={() => setShowNewDocModal(false)}>Cancel</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default Dashboard;