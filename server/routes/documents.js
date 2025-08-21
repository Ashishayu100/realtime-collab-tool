const express = require('express');
const router = express.Router();
const Document = require('../models/Document');
const { protect } = require('../middleware/auth');

// @route   GET /api/documents
// @desc    Get all documents for user
// @access  Private
router.get('/', protect, async (req, res) => {
  try {
    const documents = await Document.find({
      $or: [
        { owner: req.user._id },
        { 'collaborators.user': req.user._id }
      ]
    })
    .populate('owner', 'username email')
    .populate('collaborators.user', 'username email')
    .sort('-lastModified');

    res.json(documents);
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: 'Server error' });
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
    console.error(error);
    res.status(500).json({ message: 'Server error' });
  }
});

// @route   GET /api/documents/:id
// @desc    Get single document
// @access  Private
router.get('/:id', protect, async (req, res) => {
  try {
    const document = await Document.findById(req.params.id)
      .populate('owner', 'username email')
      .populate('collaborators.user', 'username email')
      .populate('lastModifiedBy', 'username');

    if (!document) {
      return res.status(404).json({ message: 'Document not found' });
    }

    // Check access
    const access = document.hasAccess(req.user._id);
    if (!access) {
      return res.status(403).json({ message: 'Access denied' });
    }

    res.json({ document, access });
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: 'Server error' });
  }
});

// @route   PUT /api/documents/:id
// @desc    Update document
// @access  Private
router.put('/:id', protect, async (req, res) => {
  try {
    const { title, content } = req.body;
    
    const document = await Document.findById(req.params.id);
    
    if (!document) {
      return res.status(404).json({ message: 'Document not found' });
    }

    // Check access
    const access = document.hasAccess(req.user._id);
    if (access !== 'owner' && access !== 'editor') {
      return res.status(403).json({ message: 'No edit permission' });
    }

    document.title = title || document.title;
    document.content = content || document.content;
    document.lastModified = Date.now();
    document.lastModifiedBy = req.user._id;
    document.version += 1;

    await document.save();
    await document.populate('owner', 'username email');

    res.json(document);
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: 'Server error' });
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

    // Only owner can delete
    if (document.owner.toString() !== req.user._id.toString()) {
      return res.status(403).json({ message: 'Only owner can delete document' });
    }

    await document.deleteOne();
    res.json({ message: 'Document deleted' });
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: 'Server error' });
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

    // Only owner can add collaborators
    if (document.owner.toString() !== req.user._id.toString()) {
      return res.status(403).json({ message: 'Only owner can add collaborators' });
    }

    // Find user by email
    const User = require('../models/User');
    const collaborator = await User.findOne({ email });
    
    if (!collaborator) {
      return res.status(404).json({ message: 'User not found' });
    }

    // Add collaborator
    await document.addCollaborator(collaborator._id, permission);
    await document.populate('collaborators.user', 'username email');

    res.json(document);
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: 'Server error' });
  }
});

module.exports = router;