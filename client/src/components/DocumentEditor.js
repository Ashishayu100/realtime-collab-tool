import React, { useState, useEffect, useRef, useCallback } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import ReactQuill from 'react-quill';
import 'react-quill/dist/quill.snow.css';
import { useSocket } from '../context/SocketContext';
import { useAuth } from '../context/AuthContext';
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
  
  const quillRef = useRef(null);
  const contentRef = useRef(content);
  const isLocalChange = useRef(false);
  const saveTimeoutRef = useRef(null);

  useEffect(() => {
    fetchDocument();
    
    // Cleanup function to save on unmount
    return () => {
      if (saveTimeoutRef.current) {
        clearTimeout(saveTimeoutRef.current);
      }
    };
  }, [id]);

  useEffect(() => {
    if (document && socket && isConnected) {
      joinDocument(id);

      socket.on('document-updated', handleRemoteChange);
      socket.on('active-users', handleActiveUsers);
      socket.on('user-joined', handleUserJoined);
      socket.on('user-left', handleUserLeft);
      socket.on('document-loaded', handleDocumentLoaded);

      return () => {
        socket.off('document-updated');
        socket.off('active-users');
        socket.off('user-joined');
        socket.off('user-left');
        socket.off('document-loaded');
      };
    }
  }, [document, socket, isConnected]);

  // Save on browser/tab close
  useEffect(() => {
    const handleBeforeUnload = (e) => {
      if (contentRef.current !== document?.content) {
        saveDocument(contentRef.current);
        e.preventDefault();
        e.returnValue = '';
      }
    };

    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [document]);

  const fetchDocument = async () => {
    try {
      const token = localStorage.getItem('token');
      
      if (!token) {
        console.error('No token found');
        navigate('/login');
        return;
      }

      const response = await axios.get(
        `http://localhost:5000/api/documents/${id}`,
        {
          headers: {
            'Authorization': `Bearer ${token}`
          }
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
      } else if (error.response?.status === 401) {
        alert('Your session has expired. Please login again.');
        navigate('/login');
      } else {
        alert('Error loading document');
      }
      navigate('/dashboard');
    }
  };

  const handleDocumentLoaded = (data) => {
    console.log('Document loaded via socket:', data);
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
  };

  const handleUserJoined = (data) => {
    console.log(`${data.username} joined the document`);
  };

  const handleUserLeft = (data) => {
    console.log(`${data.username} left the document`);
  };

  const handleContentChange = (newContent, delta, source, editor) => {
    if (source === 'user') {
      console.log('Content changed by user');
      isLocalChange.current = true;
      setContent(newContent);
      contentRef.current = newContent;
      
      // Send changes to server via socket
      if (socket && isConnected) {
        sendDocumentChange(id, delta, newContent);
      }
      
      // Clear existing timeout
      if (saveTimeoutRef.current) {
        clearTimeout(saveTimeoutRef.current);
      }
      
      // Auto-save after 2 seconds of no changes
      saveTimeoutRef.current = setTimeout(() => {
        console.log('Auto-saving document...');
        saveDocument(newContent);
      }, 2000);
    }
  };

  const saveDocument = async (currentContent = content) => {
    if (access !== 'owner' && access !== 'editor') {
      console.log('No permission to save');
      return;
    }
    
    setIsSaving(true);
    console.log('Saving document...');
    
    try {
      const token = localStorage.getItem('token');
      
      const response = await axios.put(
        `http://localhost:5000/api/documents/${id}`,
        {
          title,
          content: currentContent
        },
        {
          headers: {
            'Authorization': `Bearer ${token}`,
            'Content-Type': 'application/json'
          }
        }
      );
      
      console.log('Document saved successfully');
      contentRef.current = currentContent;
    } catch (error) {
      console.error('Error saving document:', error);
      // Don't show alert for every save failure
      if (error.response?.status === 403) {
        console.log('No permission to save');
      }
    } finally {
      setIsSaving(false);
    }
  };

  const handleTitleChange = (e) => {
    setTitle(e.target.value);
    
    // Clear existing timeout
    if (saveTimeoutRef.current) {
      clearTimeout(saveTimeoutRef.current);
    }
    
    saveTimeoutRef.current = setTimeout(() => saveDocument(contentRef.current), 1000);
  };

  const handleBackClick = async () => {
    // Clear any pending save timeout
    if (saveTimeoutRef.current) {
      clearTimeout(saveTimeoutRef.current);
    }
    
    // Save document before leaving if there are unsaved changes
    if ((access === 'owner' || access === 'editor') && contentRef.current !== document?.content) {
      console.log('Saving before leaving...');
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
          {isSaving && <span className="saving">Saving...</span>}
          <span className="access-badge">{access}</span>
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
          modules={modules}
          readOnly={access === 'viewer'}
          placeholder="Start typing..."
        />
      </div>
    </div>
  );
}

export default DocumentEditor;