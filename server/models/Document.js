const mongoose = require('mongoose');

const documentSchema = new mongoose.Schema({
  title: {
    type: String,
    required: [true, 'Document title is required'],
    trim: true,
    maxlength: [100, 'Title cannot exceed 100 characters'],
    default: 'Untitled Document'
  },
  content: {
    type: String,
    default: ''
  },
  owner: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true
  },
  collaborators: [{
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User'
    },
    permission: {
      type: String,
      enum: ['viewer', 'editor'],
      default: 'viewer'
    },
    addedAt: {
      type: Date,
      default: Date.now
    }
  }],
  lastModified: {
    type: Date,
    default: Date.now
  },
  lastModifiedBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User'
  },
  version: {
    type: Number,
    default: 1
  },
  isPublic: {
    type: Boolean,
    default: false
  },
  activeUsers: [{
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User'
    },
    socketId: String,
    cursor: {
      position: Number,
      selection: {
        start: Number,
        end: Number
      }
    },
    color: String
  }],
  history: [{
    content: String,
    modifiedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User'
    },
    modifiedAt: {
      type: Date,
      default: Date.now
    },
    version: Number
  }]
}, {
  timestamps: true
});

// Index for better search performance
documentSchema.index({ owner: 1, 'collaborators.user': 1 });
documentSchema.index({ title: 'text', content: 'text' });

// Method to check if user has access
// Method to check if user has access
documentSchema.methods.hasAccess = function(userId) {
  // Convert both to strings for comparison
  const userIdStr = userId.toString();
  
  // Check if owner
  if (this.owner._id) {
    // If owner is populated
    if (this.owner._id.toString() === userIdStr) {
      return 'owner';
    }
  } else {
    // If owner is not populated
    if (this.owner.toString() === userIdStr) {
      return 'owner';
    }
  }
  
  // Check if collaborator
  const collaborator = this.collaborators.find(c => {
    if (c.user._id) {
      return c.user._id.toString() === userIdStr;
    } else {
      return c.user.toString() === userIdStr;
    }
  });
  
  if (collaborator) {
    return collaborator.permission;
  }
  
  // Check if document is public
  if (this.isPublic) {
    return 'viewer';
  }
  
  return null;
};

// Method to add collaborator
documentSchema.methods.addCollaborator = function(userId, permission = 'viewer') {
  const existingCollaborator = this.collaborators.find(
    c => c.user.toString() === userId.toString()
  );
  
  if (!existingCollaborator) {
    this.collaborators.push({
      user: userId,
      permission: permission
    });
  } else {
    existingCollaborator.permission = permission;
  }
  
  return this.save();
};

const Document = mongoose.model('Document', documentSchema);

module.exports = Document;