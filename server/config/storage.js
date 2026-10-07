const { S3Client, PutObjectCommand } = require('@aws-sdk/client-s3');
const fs = require('fs');
const path = require('path');
require('dotenv').config();

const accountId = process.env.R2_ACCOUNT_ID;
const bucketName = process.env.R2_BUCKET_NAME || 'fitverse-uploads';
const publicUrlBase = (process.env.R2_PUBLIC_URL || '').replace(/\/$/, '');

// Check if R2 is configured
const hasR2Credentials = accountId && process.env.R2_ACCESS_KEY_ID && process.env.R2_SECRET_ACCESS_KEY;

// Local storage setup
const uploadsDir = path.join(__dirname, '..', 'uploads');
if (!fs.existsSync(uploadsDir)) {
  fs.mkdirSync(uploadsDir, { recursive: true });
}

let s3;
if (hasR2Credentials) {
  s3 = new S3Client({
    region: 'auto',
    endpoint: `https://${accountId}.r2.cloudflarestorage.com`,
    credentials: {
      accessKeyId: process.env.R2_ACCESS_KEY_ID,
      secretAccessKey: process.env.R2_SECRET_ACCESS_KEY
    }
  });
  console.log('✅ R2 storage configured');
} else {
  console.warn('⚠️ R2 credentials missing. Using local file storage for uploads.');
  console.warn('   Files will be stored at: ' + uploadsDir);
  console.warn('   To enable R2, add credentials to .env');
}

// Upload function with R2 fallback to local storage
async function uploadFile(key, buffer, contentType) {
  try {
    // Try R2 first if configured
    if (hasR2Credentials && s3) {
      await s3.send(new PutObjectCommand({
        Bucket: bucketName,
        Key: key,
        Body: buffer,
        ContentType: contentType
      }));
      return `${publicUrlBase}/${key}`;
    }
  } catch (err) {
    console.warn('⚠️ R2 upload failed, falling back to local storage:', err.message);
  }

  // Fall back to local storage
  const fileDir = path.join(uploadsDir, path.dirname(key));
  const filePath = path.join(uploadsDir, key);

  // Create directory if it doesn't exist
  if (!fs.existsSync(fileDir)) {
    fs.mkdirSync(fileDir, { recursive: true });
  }

  // Write file to disk
  fs.writeFileSync(filePath, buffer);

  // Return local URL
  const localUrl = `/uploads/${key.replace(/\\/g, '/')}`;
  console.log(`✓ File uploaded locally: ${localUrl}`);
  return localUrl;
}

module.exports = { uploadFile, bucketName };
