import React, { useState, useEffect, useRef, useCallback } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import ReactQuill from 'react-quill';
import 'react-quill/dist/quill.snow.css';
import { useSocket } from '../context/SocketContext';
import { useAuth } from '../context/AuthContext';
import ShareModal from './ShareModal';
import VersionHistory from './VersionHistory';
import ExportDocument from './ExportDocument';
import axios from 'axios';
import './DocumentEditor.css';

function DocumentEditor() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const { socket, isConnected, joinDocument, sendDocumentChange } = useSocket();
  
  const [document, setDocument] = useState(null);
  const [content, setContent] = useState('');
  const [title, setTitle] = useState('');
  const [loading, setLoading] = useState(true);
  const [activeUsers, setActiveUsers] = useState([]);
  const [isSaving, setIsSaving] = useState(false);
  const [access, setAccess] = useState(null);
  const [showShareModal, setShowShareModal] = useState(false);
  const [showVersionHistory, setShowVersionHistory] = useState(false);
  const [showExportMenu, setShowExportMenu] = useState(false);
  const [exportFormat, setExportFormat] = useState(null);
  
  const quillRef = useRef(null);
  const contentRef = useRef(content);
  const isLocalChange = useRef(true);
  const saveTimeoutRef = useRef(null);

  useEffect(() => {
    fetchDocument();
    return () => {
      if (saveTimeoutRef.current) clearTimeout(saveTimeoutRef.current);
    };
  }, [id]);

  useEffect(() => {
    if (document && socket && isConnected) {
      console.log('Setting up socket listeners for document:', id);
      joinDocument(id);

      const handleRemoteUpdate = (data) => {
        console.log('Received remote update:', data);
        if (data.userId !== user?.id) {
          console.log('Applying remote changes');
          isLocalChange.current = false;
          setContent(data.content);
          contentRef.current = data.content;
        }
      };

      const handleActiveUsersUpdate = (data) => {
        console.log('Active users update:', data);
        setActiveUsers(data.users.filter(u => u.userId !== user?.id));
      };

      const handleUserJoinedDoc = (data) => {
        console.log(`${data.username} joined the document`);
      };

      const handleUserLeftDoc = (data) => {
        console.log(`${data.username} left the document`);
      };

      const handleDocumentLoaded = (data) => {
        console.log('Document loaded via socket:', data);
      };

      socket.on('document-updated', handleRemoteUpdate);
      socket.on('active-users', handleActiveUsersUpdate);
      socket.on('user-joined', handleUserJoinedDoc);
      socket.on('user-left', handleUserLeftDoc);
      socket.on('document-loaded', handleDocumentLoaded);

      return () => {
        console.log('Cleaning up socket listeners');
        socket.off('document-updated', handleRemoteUpdate);
        socket.off('active-users', handleActiveUsersUpdate);
        socket.off('user-joined', handleUserJoinedDoc);
        socket.off('user-left', handleUserLeftDoc);
        socket.off('document-loaded', handleDocumentLoaded);
      };
    }
  }, [document, socket, isConnected, id, user]);

  const fetchDocument = async () => {
    try {
      const token = localStorage.getItem('token');
      if (!token) {
        navigate('/login');
        return;
      }
      const response = await axios.get(
        `http://localhost:5000/api/documents/${id}`,
        { headers: { 'Authorization': `Bearer ${token}` } }
      );
      setDocument(response.data.document);
      setContent(response.data.document.content || '');
      contentRef.current = response.data.document.content || '';
      setTitle(response.data.document.title);
      setAccess(response.data.access);
      setLoading(false);
    } catch (error) {
      console.error('Error fetching document:', error);
      if (error.response?.status === 403) {
        alert('You do not have permission to view this document');
      }
      navigate('/dashboard');
    }
  };

  const handleContentChange = (newContent, delta, source, editor) => {
    console.log('Content change:', { source, isLocal: source === 'user' });
    if (source === 'user') {
      isLocalChange.current = true;
      setContent(newContent);
      contentRef.current = newContent;
      if (socket && isConnected) {
        console.log('Sending document change via socket');
        sendDocumentChange(id, delta, newContent);
      }
      if (saveTimeoutRef.current) clearTimeout(saveTimeoutRef.current);
      saveTimeoutRef.current = setTimeout(() => {
        saveDocument(newContent);
      }, 2000);
    } else if (!isLocalChange.current) {
      setContent(newContent);
      contentRef.current = newContent;
    }
    if (source !== 'user') {
      isLocalChange.current = true;
    }
  };

  // UPDATED: supports forceVersion flag
  const saveDocument = async (currentContent = content, forceVersion = false) => {
    if (access !== 'owner' && access !== 'editor') return;
    
    setIsSaving(true);
    console.log('Saving document to database', { forceVersion });
    
    try {
      const token = localStorage.getItem('token');
      
      // If forcing version, add a timestamp to make content different
      let contentToSave = currentContent;
      if (forceVersion) {
        const timestamp = `<!-- Version saved at ${new Date().toISOString()} -->`;
        contentToSave = currentContent + timestamp;
      }
      
      await axios.put(
        `http://localhost:5000/api/documents/${id}`,
        {
          title,
          content: contentToSave
        },
        {
          headers: { 'Authorization': `Bearer ${token}` }
        }
      );
      
      if (forceVersion) {
        alert('Version saved successfully!');
      }
      
      contentRef.current = contentToSave;
    } catch (error) {
      console.error('Error saving document:', error);
    } finally {
      setIsSaving(false);
    }
  };

  const handleTitleChange = (e) => {
    setTitle(e.target.value);
    if (saveTimeoutRef.current) clearTimeout(saveTimeoutRef.current);
    saveTimeoutRef.current = setTimeout(() => saveDocument(contentRef.current), 1000);
  };

  const handleBackClick = async () => {
    if (saveTimeoutRef.current) clearTimeout(saveTimeoutRef.current);
    if ((access === 'owner' || access === 'editor') && contentRef.current !== document?.content) {
      await saveDocument(contentRef.current);
    }
    navigate('/dashboard');
  };

  const handleVersionRestore = (restoredContent) => {
    setContent(restoredContent);
    contentRef.current = restoredContent;
    saveDocument(restoredContent);
  };

  // Reset export format after export (as per your instruction)
  useEffect(() => {
    if (exportFormat) {
      setExportFormat(null);
    }
  }, [exportFormat]);

  const modules = {
    toolbar: access === 'viewer' ? false : [
      [{ 'header': [1, 2, 3, false] }],
      ['bold', 'italic', 'underline', 'strike'],
      [{ 'list': 'ordered'}, { 'list': 'bullet' }],
      ['blockquote', 'code-block'],
      [{ 'color': [] }, { 'background': [] }],
      ['link', 'image'],
      ['clean']
    ]
  };

  if (loading) {
    return <div className="editor-loading">Loading document...</div>;
  }

  return (
    <div className="editor-container">
      <div className="editor-header">
        <button onClick={handleBackClick} className="back-btn">
          ← Back
        </button>
        
        <input
          type="text"
          value={title}
          onChange={handleTitleChange}
          className="title-input"
          placeholder="Document Title"
          disabled={access === 'viewer'}
        />
        
        <div className="editor-info">
          {/* Export menu */}
          <div className="export-menu-container">
            <button 
              onClick={() => setShowExportMenu(!showExportMenu)} 
              className="export-btn"
            >
              ⬇ Export
            </button>
            {showExportMenu && (
              <div className="export-dropdown">
                <button onClick={() => { setExportFormat('pdf'); setShowExportMenu(false); }}>Export as PDF</button>
                <button onClick={() => { setExportFormat('txt'); setShowExportMenu(false); }}>Export as Text</button>
                <button onClick={() => { setExportFormat('html'); setShowExportMenu(false); }}>Export as HTML</button>
              </div>
            )}
          </div>

          {/* Manual save button to force-create history entries */}
          <button 
            onClick={() => {
              console.log('Manual save triggered');
              saveDocument(content, true); // Pass true to force save
            }} 
            className="save-btn"
            disabled={access === 'viewer'}
          >
            💾 Save Version
          </button>

          {(access === 'owner' || access === 'editor') && (
            <button 
              onClick={() => setShowVersionHistory(true)} 
              className="history-btn"
            >
              📜 History
            </button>
          )}

          {access === 'owner' && (
            <button 
              onClick={() => setShowShareModal(true)} 
              className="share-btn"
            >
              🔗 Share
            </button>
          )}
          {isSaving && <span className="saving">Saving...</span>}
          <span className="access-badge">{access}</span>
          {activeUsers.length > 0 && (
            <div className="active-users">
              <span>Active: </span>
              {activeUsers.map((u, index) => (
                <span key={index} className="user-pill" style={{background: u.color}}>
                  {u.username}
                </span>
              ))}
            </div>
          )}
          <span className="connection-status">
            {isConnected ? '🟢' : '🔴'} {isConnected ? 'Connected' : 'Disconnected'}
          </span>
        </div>
      </div>

      <div className="editor-wrapper">
        <ReactQuill
          ref={quillRef}
          theme="snow"
          value={content}
          onChange={handleContentChange}
          modules={modules}
          readOnly={access === 'viewer'}
          placeholder="Start typing..."
        />
      </div>

      {showShareModal && (
        <ShareModal 
          documentId={id} 
          onClose={() => setShowShareModal(false)} 
        />
      )}

      {showVersionHistory && (
        <VersionHistory 
          documentId={id}
          currentContent={content}
          onRestore={handleVersionRestore}
          onClose={() => setShowVersionHistory(false)}
        />
      )}

      {exportFormat && (
        <ExportDocument 
          title={title}
          content={content}
          format={exportFormat}
        />
      )}
    </div>
  );
}

export default DocumentEditor;
