import React, { useState, useEffect } from 'react';
import axios from 'axios';
import './ShareModal.css';

function ShareModal({ documentId, onClose }) {
  const [email, setEmail] = useState('');
  const [permission, setPermission] = useState('viewer');
  const [collaborators, setCollaborators] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  useEffect(() => {
    fetchCollaborators();
  }, [documentId]);

  const fetchCollaborators = async () => {
    try {
      const token = localStorage.getItem('token');
      const response = await axios.get(
        `http://localhost:5000/api/documents/${documentId}`,
        {
          headers: { 'Authorization': `Bearer ${token}` }
        }
      );
      setCollaborators(response.data.document.collaborators || []);
    } catch (error) {
      console.error('Error fetching collaborators:', error);
    }
  };

  const handleAddCollaborator = async (e) => {
    e.preventDefault();
    setError('');
    setSuccess('');
    setLoading(true);

    try {
      const token = localStorage.getItem('token');
      await axios.post(
        `http://localhost:5000/api/documents/${documentId}/collaborators`,
        { email, permission },
        {
          headers: { 'Authorization': `Bearer ${token}` }
        }
      );
      
      setSuccess(`Successfully added ${email} as ${permission}`);
      setEmail('');
      fetchCollaborators();
    } catch (error) {
      setError(error.response?.data?.message || 'Failed to add collaborator');
    } finally {
      setLoading(false);
    }
  };

  const handleRemoveCollaborator = async (userId) => {
    try {
      const token = localStorage.getItem('token');
      await axios.delete(
        `http://localhost:5000/api/documents/${documentId}/collaborators/${userId}`,
        {
          headers: { 'Authorization': `Bearer ${token}` }
        }
      );
      fetchCollaborators();
    } catch (error) {
      setError('Failed to remove collaborator');
    }
  };

  const handlePermissionChange = async (userId, newPermission) => {
    try {
      const token = localStorage.getItem('token');
      await axios.put(
        `http://localhost:5000/api/documents/${documentId}/collaborators/${userId}`,
        { permission: newPermission },
        {
          headers: { 'Authorization': `Bearer ${token}` }
        }
      );
      fetchCollaborators();
    } catch (error) {
      setError('Failed to update permission');
    }
  };

  return (
    <div className="share-modal-overlay" onClick={onClose}>
      <div className="share-modal" onClick={e => e.stopPropagation()}>
        <div className="share-modal-header">
          <h2>Share Document</h2>
          <button className="close-btn" onClick={onClose}>×</button>
        </div>

        <form onSubmit={handleAddCollaborator} className="share-form">
          <div className="form-row">
            <input
              type="email"
              placeholder="Enter email address"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
              className="email-input"
            />
            <select 
              value={permission} 
              onChange={(e) => setPermission(e.target.value)}
              className="permission-select"
            >
              <option value="viewer">Viewer</option>
              <option value="editor">Editor</option>
            </select>
            <button type="submit" disabled={loading} className="add-btn">
              {loading ? 'Adding...' : 'Add'}
            </button>
          </div>
        </form>

        {error && <div className="error-msg">{error}</div>}
        {success && <div className="success-msg">{success}</div>}

        <div className="collaborators-list">
          <h3>Current Collaborators</h3>
          {collaborators.length === 0 ? (
            <p className="no-collaborators">No collaborators yet</p>
          ) : (
            <ul>
              {collaborators.map(collab => (
                <li key={collab.user._id} className="collaborator-item">
                  <div className="collaborator-info">
                    <span className="collaborator-email">
                      {collab.user.email}
                    </span>
                    <span className="collaborator-name">
                      ({collab.user.username})
                    </span>
                  </div>
                  <div className="collaborator-actions">
                    <select 
                      value={collab.permission}
                      onChange={(e) => handlePermissionChange(collab.user._id, e.target.value)}
                      className="permission-change"
                    >
                      <option value="viewer">Viewer</option>
                      <option value="editor">Editor</option>
                    </select>
                    <button 
                      onClick={() => handleRemoveCollaborator(collab.user._id)}
                      className="remove-btn"
                    >
                      Remove
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}

export default ShareModal;