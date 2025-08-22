import React, { useState, useEffect } from 'react';
import axios from 'axios';
import './VersionHistory.css';

function VersionHistory({ documentId, currentContent, onRestore, onClose }) {
  const [versions, setVersions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [selectedVersion, setSelectedVersion] = useState(null);
  const [comparing, setComparing] = useState(false);

  useEffect(() => {
    fetchVersionHistory();
  }, [documentId]);

  const fetchVersionHistory = async () => {
    try {
      const token = localStorage.getItem('token');
      const response = await axios.get(
        `http://localhost:5000/api/documents/${documentId}/history`,
        {
          headers: { 'Authorization': `Bearer ${token}` }
        }
      );
      setVersions(response.data.history || []);
      setLoading(false);
    } catch (error) {
      console.error('Error fetching version history:', error);
      setLoading(false);
    }
  };

  const handleRestore = async (version) => {
    if (window.confirm('Are you sure you want to restore this version? Current changes will be saved as a new version.')) {
      try {
        const token = localStorage.getItem('token');
        await axios.post(
          `http://localhost:5000/api/documents/${documentId}/restore`,
          { 
            versionId: version._id,
            content: version.content 
          },
          {
            headers: { 'Authorization': `Bearer ${token}` }
          }
        );
        onRestore(version.content);
        onClose();
      } catch (error) {
        alert('Failed to restore version: ' + error.response?.data?.message);
      }
    }
  };

  const handleCompare = (version) => {
    setSelectedVersion(version);
    setComparing(true);
  };

  const formatDate = (date) => {
    return new Date(date).toLocaleString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    });
  };

  const getContentPreview = (content) => {
    // Strip HTML tags for preview
    const text = content.replace(/<[^>]*>/g, '');
    return text.length > 100 ? text.substring(0, 100) + '...' : text;
  };

  const getDiff = (oldContent, newContent) => {
    // Simple diff visualization (you can use a library like diff for better results)
    const oldText = oldContent.replace(/<[^>]*>/g, '');
    const newText = newContent.replace(/<[^>]*>/g, '');
    
    return {
      old: oldText,
      new: newText,
      changes: oldText !== newText
    };
  };

  if (loading) {
    return (
      <div className="version-history-modal">
        <div className="version-history-content">
          <div className="loading">Loading version history...</div>
        </div>
      </div>
    );
  }

  return (
    <div className="version-history-modal" onClick={onClose}>
      <div className="version-history-content" onClick={e => e.stopPropagation()}>
        <div className="version-history-header">
          <h2>Version History</h2>
          <button className="close-btn" onClick={onClose}>×</button>
        </div>

        {comparing && selectedVersion ? (
          <div className="version-comparison">
            <h3>Comparing Versions</h3>
            <div className="comparison-grid">
              <div className="version-pane">
                <h4>Selected Version (v{selectedVersion.version})</h4>
                <p className="version-meta">{formatDate(selectedVersion.modifiedAt)}</p>
                <div className="version-content-preview">
                  {getContentPreview(selectedVersion.content)}
                </div>
              </div>
              <div className="version-pane">
                <h4>Current Version</h4>
                <p className="version-meta">Now</p>
                <div className="version-content-preview">
                  {getContentPreview(currentContent)}
                </div>
              </div>
            </div>
            <div className="comparison-actions">
              <button 
                className="restore-btn"
                onClick={() => handleRestore(selectedVersion)}
              >
                Restore This Version
              </button>
              <button 
                className="cancel-btn"
                onClick={() => {
                  setComparing(false);
                  setSelectedVersion(null);
                }}
              >
                Cancel
              </button>
            </div>
          </div>
        ) : (
          <div className="version-list">
            {versions.length === 0 ? (
              <p className="no-versions">No version history available</p>
            ) : (
              <>
                <div className="current-version">
                  <div className="version-item current">
                    <div className="version-info">
                      <span className="version-label">Current Version</span>
                      <span className="version-time">Now</span>
                    </div>
                    <div className="version-preview">
                      {getContentPreview(currentContent)}
                    </div>
                  </div>
                </div>
                
                <div className="past-versions">
                  <h3>Previous Versions</h3>
                  {versions.map((version, index) => (
                    <div key={version._id || index} className="version-item">
                      <div className="version-info">
                        <span className="version-number">Version {version.version}</span>
                        <span className="version-time">{formatDate(version.modifiedAt)}</span>
                        {version.modifiedBy && (
                          <span className="version-author">
                            by {version.modifiedBy.username || version.modifiedBy.email}
                          </span>
                        )}
                      </div>
                      <div className="version-preview">
                        {getContentPreview(version.content)}
                      </div>
                      <div className="version-actions">
                        <button 
                          className="compare-btn"
                          onClick={() => handleCompare(version)}
                        >
                          Compare
                        </button>
                        <button 
                          className="restore-btn"
                          onClick={() => handleRestore(version)}
                        >
                          Restore
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

export default VersionHistory;