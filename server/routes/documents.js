const express = require('express');
const router = express.Router();
const Document = require('../models/Document');
const { protect } = require('../middleware/auth');

// @route   GET /api/documents
// @desc    Get all documents visible to the user (owner or collaborator)
// @access  Private
router.get('/', protect, async (req, res) => {
  try {
    const userId = req.user._id;

    const documents = await Document.find({
      $or: [{ owner: userId }, { 'collaborators.user': userId }]
    })
      .populate('owner', 'username email')
      .populate('collaborators.user', 'username email')
      .populate('lastModifiedBy', 'username')
      .sort({ lastModified: -1 });

    res.json(documents);
  } catch (error) {
    console.error('Error fetching documents list:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
});

// @route   POST /api/documents
// @desc    Create new document
// @access  Private
router.post('/', protect, async (req, res) => {
  try {
    const { title, content } = req.body;

    const document = new Document({
      title: title || 'Untitled Document',
      content: content || '',
      owner: req.user._id,
      lastModifiedBy: req.user._id
    });

    await document.save();
    await document.populate('owner', 'username email');

    res.status(201).json(document);
  } catch (error) {
    console.error('Error creating document:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
});

// @route   GET /api/documents/:id
// @desc    Get single document
// @access  Private
router.get('/:id', protect, async (req, res) => {
  try {
    console.log('=== Document Access Debug ===');
    console.log('User ID from token:', req.user._id);
    console.log('Document ID requested:', req.params.id);
    console.log('User object:', req.user);

    const document = await Document.findById(req.params.id)
      .populate('owner', 'username email')
      .populate('collaborators.user', 'username email')
      .populate('lastModifiedBy', 'username');

    if (!document) {
      return res.status(404).json({ message: 'Document not found' });
    }

    console.log('Document owner ID:', document.owner._id || document.owner);
    console.log('Document owner username:', document.owner.username);
    console.log('Checking access...');

    const access = document.hasAccess(req.user._id);
    console.log('Access result:', access);

    if (!access) {
      console.log('Access denied for user:', req.user._id);
      return res.status(403).json({ message: 'Access denied' });
    }

    res.json({ document, access });
  } catch (error) {
    console.error('Error in document route:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
});

// @route   PUT /api/documents/:id
// @desc    Update document
// @access  Private
router.put('/:id', protect, async (req, res) => {
  try {
    const { title, content } = req.body;

    console.log('Saving document:', req.params.id);
    console.log('User:', req.user?.username || req.user?._id?.toString?.() || 'unknown');
    console.log('Content length:', typeof content === 'string' ? content.length : (content ? JSON.stringify(content).length : 0));

    const document = await Document.findById(req.params.id);

    if (!document) {
      return res.status(404).json({ message: 'Document not found' });
    }

    const access = document.hasAccess(req.user._id);
    console.log('User access level:', access);

    if (access !== 'owner' && access !== 'editor') {
      return res.status(403).json({ message: 'No edit permission' });
    }

    if (typeof title !== 'undefined') {
      document.title = title || document.title;
    }
    if (typeof content !== 'undefined') {
      document.content = content;
    }

    document.lastModified = Date.now();
    document.lastModifiedBy = req.user._id;
    document.version = (document.version || 0) + 1;

    await document.save();
    console.log('Document saved successfully');

    await document.populate('owner', 'username email');

    res.json(document);
  } catch (error) {
    console.error('Error saving document:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
});

// @route   DELETE /api/documents/:id
// @desc    Delete document
// @access  Private (Owner only)
router.delete('/:id', protect, async (req, res) => {
  try {
    const document = await Document.findById(req.params.id);

    if (!document) {
      return res.status(404).json({ message: 'Document not found' });
    }

    if (document.owner.toString() !== req.user._id.toString()) {
      return res.status(403).json({ message: 'Only owner can delete document' });
    }

    await document.deleteOne();
    res.json({ message: 'Document deleted' });
  } catch (error) {
    console.error('Error deleting document:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
});

// @route   POST /api/documents/:id/collaborators
// @desc    Add collaborator to document
// @access  Private (Owner only)
router.post('/:id/collaborators', protect, async (req, res) => {
  try {
    const { email, permission } = req.body;

    const document = await Document.findById(req.params.id);

    if (!document) {
      return res.status(404).json({ message: 'Document not found' });
    }

    if (document.owner.toString() !== req.user._id.toString()) {
      return res.status(403).json({ message: 'Only owner can add collaborators' });
    }

    const User = require('../models/User');
    const collaborator = await User.findOne({ email });

    if (!collaborator) {
      return res.status(404).json({ message: 'User not found' });
    }

    await document.addCollaborator(collaborator._id, permission);
    document.lastModified = Date.now();
    document.lastModifiedBy = req.user._id;
    await document.save();

    await document.populate('collaborators.user', 'username email');

    res.json(document);
  } catch (error) {
    console.error('Error adding collaborator:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
});

//
// === New Routes per Step 3 ===
//

// @route   DELETE /api/documents/:id/collaborators/:userId
// @desc    Remove collaborator from document
// @access  Private (Owner only)
router.delete('/:id/collaborators/:userId', protect, async (req, res) => {
  try {
    const document = await Document.findById(req.params.id);

    if (!document) {
      return res.status(404).json({ message: 'Document not found' });
    }

    // Only owner can remove collaborators
    if (document.owner.toString() !== req.user._id.toString()) {
      return res.status(403).json({ message: 'Only owner can remove collaborators' });
    }

    // Remove collaborator (noop if not present)
    const before = document.collaborators.length;
    document.collaborators = document.collaborators.filter(
      (c) => c.user.toString() !== req.params.userId
    );

    if (document.collaborators.length === before) {
      return res.status(404).json({ message: 'Collaborator not found' });
    }

    document.lastModified = Date.now();
    document.lastModifiedBy = req.user._id;

    await document.save();
    await document.populate('collaborators.user', 'username email');

    res.json({ message: 'Collaborator removed', document });
  } catch (error) {
    console.error('Error removing collaborator:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
});

// @route   PUT /api/documents/:id/collaborators/:userId
// @desc    Update collaborator permission
// @access  Private (Owner only)
router.put('/:id/collaborators/:userId', protect, async (req, res) => {
  try {
    const { permission } = req.body;

    // Optional: basic validation
    const allowed = ['viewer', 'editor'];
    if (permission && !allowed.includes(permission)) {
      return res.status(400).json({ message: 'Invalid permission' });
    }

    const document = await Document.findById(req.params.id);

    if (!document) {
      return res.status(404).json({ message: 'Document not found' });
    }

    // Only owner can update permissions
    if (document.owner.toString() !== req.user._id.toString()) {
      return res.status(403).json({ message: 'Only owner can update permissions' });
    }

    // Find and update collaborator
    const collaborator = document.collaborators.find(
      (c) => c.user.toString() === req.params.userId
    );

    if (!collaborator) {
      return res.status(404).json({ message: 'Collaborator not found' });
    }

    collaborator.permission = permission;
    document.lastModified = Date.now();
    document.lastModifiedBy = req.user._id;

    await document.save();
    await document.populate('collaborators.user', 'username email');

    res.json({ message: 'Permission updated', document });
  } catch (error) {
    console.error('Error updating collaborator permission:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
});

module.exports = router;
