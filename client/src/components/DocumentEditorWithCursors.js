import React, { useState, useEffect, useRef, useCallback } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import ReactQuill, { Quill } from 'react-quill';
import 'react-quill/dist/quill.snow.css';
import { useSocket } from '../context/SocketContext';
import { useAuth } from '../context/AuthContext';
import ShareModal from './ShareModal';
import axios from 'axios';
import './DocumentEditor.css';

// Register Quill Cursors
import QuillCursors from 'quill-cursors';
Quill.register('modules/cursors', QuillCursors);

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
  const [typingUsers, setTypingUsers] = useState(new Set());
  
  const quillRef = useRef(null);
  const contentRef = useRef(content);
  const isLocalChange = useRef(false);
  const saveTimeoutRef = useRef(null);
  const cursorsRef = useRef(null);
  const typingTimeoutRef = useRef(null);

  useEffect(() => {
    fetchDocument();
    
    return () => {
      if (saveTimeoutRef.current) {
        clearTimeout(saveTimeoutRef.current);
      }
      if (typingTimeoutRef.current) {
        clearTimeout(typingTimeoutRef.current);
      }
    };
  }, [id]);

  useEffect(() => {
    if (document && socket && isConnected) {
      joinDocument(id);

      // Socket event listeners
      socket.on('document-updated', handleRemoteChange);
      socket.on('active-users', handleActiveUsers);
      socket.on('user-joined', handleUserJoined);
      socket.on('user-left', handleUserLeft);
      socket.on('cursor-update', handleCursorUpdate);
      socket.on('user-typing', handleUserTyping);
      socket.on('user-stopped-typing', handleUserStoppedTyping);

      return () => {
        socket.off('document-updated');
        socket.off('active-users');
        socket.off('user-joined');
        socket.off('user-left');
        socket.off('cursor-update');
        socket.off('user-typing');
        socket.off('user-stopped-typing');
      };
    }
  }, [document, socket, isConnected]);

  // Initialize cursors when Quill is ready
  useEffect(() => {
    if (quillRef.current) {
      const quill = quillRef.current.getEditor();
      cursorsRef.current = quill.getModule('cursors');
    }
  }, [quillRef.current]);

  const handleCursorUpdate = useCallback((data) => {
    if (cursorsRef.current && data.userId !== user?.id) {
      cursorsRef.current.createCursor(
        data.userId,
        data.username,
        data.color || '#667eea'
      );
      cursorsRef.current.moveCursor(data.userId, data.range);
    }
  }, [user]);

  const handleUserTyping = useCallback((data) => {
    if (data.userId !== user?.id) {
      setTypingUsers(prev => new Set([...prev, data.username]));
    }
  }, [user]);

  const handleUserStoppedTyping = useCallback((data) => {
    if (data.userId !== user?.id) {
      setTypingUsers(prev => {
        const newSet = new Set(prev);
        newSet.delete(data.username);
        return newSet;
      });
    }
  }, [user]);

  const handleSelectionChange = (range, source, editor) => {
    if (range && source === 'user' && socket && isConnected) {
      socket.emit('cursor-position', {
        documentId: id,
        range: range,
        userId: user?.id,
        username: user?.username || user?.email
      });
    }
  };

  const fetchDocument = async () => {
    try {
      const token = localStorage.getItem('token');
      
      if (!token) {
        navigate('/login');
        return;
      }

      const response = await axios.get(
        `http://localhost:5000/api/documents/${id}`,
        {
          headers: { 'Authorization': `Bearer ${token}` }
        }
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

  const handleRemoteChange = useCallback((data) => {
    if (data.userId !== user?.id) {
      isLocalChange.current = false;
      setContent(data.content);
      contentRef.current = data.content;
    }
  }, [user]);

  const handleActiveUsers = (data) => {
    setActiveUsers(data.users.filter(u => u.userId !== user?.id));
    
    // Create cursors for active users
    if (cursorsRef.current) {
      data.users.forEach(u => {
        if (u.userId !== user?.id) {
          cursorsRef.current.createCursor(
            u.userId,
            u.username,
            u.color || '#667eea'
          );
        }
      });
    }
  };

  const handleUserJoined = (data) => {
    console.log(`${data.username} joined the document`);
    if (cursorsRef.current) {
      cursorsRef.current.createCursor(
        data.userId,
        data.username,
        data.color || '#667eea'
      );
    }
  };

  const handleUserLeft = (data) => {
    console.log(`${data.username} left the document`);
    if (cursorsRef.current) {
      cursorsRef.current.removeCursor(data.userId);
    }
    setTypingUsers(prev => {
      const newSet = new Set(prev);
      newSet.delete(data.username);
      return newSet;
    });
  };

  const handleContentChange = (newContent, delta, source, editor) => {
    if (source === 'user') {
      isLocalChange.current = true;
      setContent(newContent);
      contentRef.current = newContent;
      
      // Send changes to server
      if (socket && isConnected) {
        sendDocumentChange(id, delta, newContent);
        
        // Emit typing indicator
        socket.emit('user-typing', {
          documentId: id,
          userId: user?.id,
          username: user?.username || user?.email
        });
        
        // Clear previous typing timeout
        if (typingTimeoutRef.current) {
          clearTimeout(typingTimeoutRef.current);
        }
        
        // Set timeout to stop typing indicator
        typingTimeoutRef.current = setTimeout(() => {
          socket.emit('user-stopped-typing', {
            documentId: id,
            userId: user?.id,
            username: user?.username || user?.email
          });
        }, 1000);
      }
      
      // Auto-save
      if (saveTimeoutRef.current) {
        clearTimeout(saveTimeoutRef.current);
      }
      
      saveTimeoutRef.current = setTimeout(() => {
        saveDocument(newContent);
      }, 2000);
    }
  };

  const saveDocument = async (currentContent = content) => {
    if (access !== 'owner' && access !== 'editor') return;
    
    setIsSaving(true);
    
    try {
      const token = localStorage.getItem('token');
      await axios.put(
        `http://localhost:5000/api/documents/${id}`,
        {
          title,
          content: currentContent
        },
        {
          headers: { 'Authorization': `Bearer ${token}` }
        }
      );
      contentRef.current = currentContent;
    } catch (error) {
      console.error('Error saving document:', error);
    } finally {
      setIsSaving(false);
    }
  };

  const handleTitleChange = (e) => {
    setTitle(e.target.value);
    if (saveTimeoutRef.current) {
      clearTimeout(saveTimeoutRef.current);
    }
    saveTimeoutRef.current = setTimeout(() => saveDocument(contentRef.current), 1000);
  };

  const handleBackClick = async () => {
    if (saveTimeoutRef.current) {
      clearTimeout(saveTimeoutRef.current);
    }
    
    if ((access === 'owner' || access === 'editor') && contentRef.current !== document?.content) {
      await saveDocument(contentRef.current);
    }
    
    navigate('/dashboard');
  };

  const modules = {
    toolbar: access === 'viewer' ? false : [
      [{ 'header': [1, 2, 3, false] }],
      ['bold', 'italic', 'underline', 'strike'],
      [{ 'list': 'ordered'}, { 'list': 'bullet' }],
      ['blockquote', 'code-block'],
      [{ 'color': [] }, { 'background': [] }],
      ['link', 'image'],
      ['clean']
    ],
    cursors: true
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
          {typingUsers.size > 0 && (
            <span className="typing-indicator">
              {Array.from(typingUsers).join(', ')} typing...
            </span>
          )}
          {activeUsers.length > 0 && (
            <div className="active-users">
              <span>Active: </span>
              {activeUsers.map(user => (
                <span key={user.userId} className="user-pill" style={{background: user.color}}>
                  {user.username}
                </span>
              ))}
            </div>
          )}
        </div>
      </div>

      <div className="editor-wrapper">
        <ReactQuill
          ref={quillRef}
          theme="snow"
          value={content}
          onChange={handleContentChange}
          onChangeSelection={handleSelectionChange}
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
    </div>
  );
}

export default DocumentEditor;