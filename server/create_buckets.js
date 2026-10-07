const { S3Client, CreateBucketCommand, HeadBucketCommand } = require('@aws-sdk/client-s3');
require('dotenv').config();

const bucketName = process.env.R2_BUCKET_NAME || 'fitverse-uploads';

const s3 = new S3Client({
  region: 'auto',
  endpoint: `https://${process.env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
  credentials: {
    accessKeyId: process.env.R2_ACCESS_KEY_ID,
    secretAccessKey: process.env.R2_SECRET_ACCESS_KEY
  }
});

// R2 stores both avatars/ and certificates/ as key prefixes inside one bucket,
// so there's just one bucket to create (unlike the old two Supabase buckets).
async function ensureBucket() {
  try {
    await s3.send(new HeadBucketCommand({ Bucket: bucketName }));
    console.log(`✅ Bucket "${bucketName}" already exists.`);
  } catch (err) {
    console.log(`Bucket "${bucketName}" not found, creating it...`);
    await s3.send(new CreateBucketCommand({ Bucket: bucketName }));
    console.log(`✅ Bucket "${bucketName}" created.`);
  }

  console.log('');
  console.log('R2 does not expose "public" as a bucket-creation flag like Supabase did.');
  console.log('To make uploaded files publicly viewable, open the Cloudflare dashboard:');
  console.log(`  R2 -> ${bucketName} -> Settings -> Public access -> enable the r2.dev subdomain`);
  console.log('  (or attach a custom domain), then set R2_PUBLIC_URL in your .env to that URL.');
}

ensureBucket().catch((err) => {
  console.error('Failed to ensure R2 bucket:', err);
  process.exit(1);
});
