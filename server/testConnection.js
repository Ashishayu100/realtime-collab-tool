require('dotenv').config();

console.log('Environment variables loaded:');
console.log('PORT:', process.env.PORT);
console.log('MONGODB_URI exists:', !!process.env.MONGODB_URI);
console.log('JWT_SECRET exists:', !!process.env.JWT_SECRET);

// Show first part of URI (hiding password)
if (process.env.MONGODB_URI) {
  const uri = process.env.MONGODB_URI;
  const passwordStart = uri.indexOf('://') + 3;
  const passwordEnd = uri.indexOf('@');
  console.log('URI structure:', uri.substring(0, passwordStart) + '***' + uri.substring(passwordEnd));
}