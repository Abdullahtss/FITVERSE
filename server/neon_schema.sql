-- Neon Database Schema for FITVERSE
-- Clean schema without Supabase-specific features

-- Enable UUID extension
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- USERS TABLE
CREATE TABLE IF NOT EXISTS users (
  id uuid DEFAULT uuid_generate_v4() PRIMARY KEY,
  name text NOT NULL,
  email text NOT NULL UNIQUE,
  password text NOT NULL,
  role text DEFAULT 'user' CHECK (role IN ('user', 'trainer', 'admin')),
  bio text,
  phone text,
  location text,
  "profileImage" text,
  "isVerified" boolean DEFAULT false,
  "isActive" boolean DEFAULT true,
  "lastLogin" timestamp with time zone,
  preferences jsonb DEFAULT '{"notifications": true, "emailUpdates": true}',
  "createdAt" timestamp with time zone DEFAULT now(),
  "updatedAt" timestamp with time zone DEFAULT now()
);

-- TRAINERS TABLE (One-to-One with Users)
CREATE TABLE IF NOT EXISTS trainers (
  id uuid DEFAULT uuid_generate_v4() PRIMARY KEY,
  "userId" uuid NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
  specialization text NOT NULL,
  experience jsonb,
  certifications jsonb DEFAULT '[]',
  services jsonb DEFAULT '[]',
  availability jsonb,
  location jsonb,
  rating jsonb DEFAULT '{"average": 0, "count": 0}',
  clients jsonb DEFAULT '{"total": 0, "active": 0}',
  achievements jsonb DEFAULT '[]',
  "socialMedia" jsonb,
  "isVerified" boolean DEFAULT false,
  "isActive" boolean DEFAULT true,
  featured boolean DEFAULT false,
  tags text[],
  "createdAt" timestamp with time zone DEFAULT now(),
  "updatedAt" timestamp with time zone DEFAULT now()
);

-- TRAINER REVIEWS TABLE
CREATE TABLE IF NOT EXISTS trainer_reviews (
  id uuid DEFAULT uuid_generate_v4() PRIMARY KEY,
  "trainerId" uuid NOT NULL REFERENCES trainers(id) ON DELETE CASCADE,
  "userId" uuid NOT NULL REFERENCES users(id) ON DELETE SET NULL,
  rating integer NOT NULL CHECK (rating >= 1 AND rating <= 5),
  comment text,
  date timestamp with time zone DEFAULT now()
);

-- SESSIONS TABLE
CREATE TABLE IF NOT EXISTS sessions (
  id uuid DEFAULT uuid_generate_v4() PRIMARY KEY,
  "userId" uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  "trainerId" uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  type text NOT NULL CHECK (type IN ('in-person', 'virtual')),
  duration integer NOT NULL,
  date timestamp with time zone NOT NULL,
  status text DEFAULT 'scheduled' CHECK (status IN ('scheduled', 'in-progress', 'completed', 'cancelled', 'no-show')),
  location jsonb,
  notes text,
  price jsonb,
  rating jsonb,
  "statusHistory" jsonb DEFAULT '[]',
  reminders jsonb DEFAULT '[]',
  attachments jsonb DEFAULT '[]',
  "isRecurring" boolean DEFAULT false,
  "recurringPattern" jsonb,
  "createdAt" timestamp with time zone DEFAULT now(),
  "updatedAt" timestamp with time zone DEFAULT now()
);

-- BOOKINGS TABLE
CREATE TABLE IF NOT EXISTS bookings (
  id uuid DEFAULT uuid_generate_v4() PRIMARY KEY,
  "userId" uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  "trainerId" uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  "sessionType" text NOT NULL CHECK ("sessionType" IN ('single', 'package', 'subscription')),
  sessions jsonb NOT NULL,
  "totalPrice" numeric NOT NULL,
  "paymentMethod" text NOT NULL,
  "paymentStatus" text DEFAULT 'pending',
  "transactionId" text,
  notes text,
  "specialRequests" text,
  status text DEFAULT 'pending',
  "statusHistory" jsonb DEFAULT '[]',
  "paymentHistory" jsonb DEFAULT '[]',
  "cancellationPolicy" jsonb DEFAULT '{"hoursBeforeSession": 24, "refundPercentage": 100}',
  "isRecurring" boolean DEFAULT false,
  "recurringPattern" jsonb,
  "createdAt" timestamp with time zone DEFAULT now(),
  "updatedAt" timestamp with time zone DEFAULT now()
);

-- NOTIFICATIONS TABLE
CREATE TABLE IF NOT EXISTS notifications (
  id uuid DEFAULT uuid_generate_v4() PRIMARY KEY,
  recipient uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  sender uuid REFERENCES users(id) ON DELETE SET NULL,
  type text NOT NULL,
  title text NOT NULL,
  message text NOT NULL,
  "relatedId" uuid,
  "relatedModel" text,
  "isRead" boolean DEFAULT false,
  "createdAt" timestamp with time zone DEFAULT now()
);

-- CREATE INDEXES FOR PERFORMANCE
CREATE INDEX IF NOT EXISTS idx_users_email ON users(email);
CREATE INDEX IF NOT EXISTS idx_trainers_userId ON trainers("userId");
CREATE INDEX IF NOT EXISTS idx_sessions_userId ON sessions("userId");
CREATE INDEX IF NOT EXISTS idx_sessions_trainerId ON sessions("trainerId");
CREATE INDEX IF NOT EXISTS idx_bookings_userId ON bookings("userId");
CREATE INDEX IF NOT EXISTS idx_bookings_trainerId ON bookings("trainerId");
CREATE INDEX IF NOT EXISTS idx_notifications_recipient ON notifications(recipient);
CREATE INDEX IF NOT EXISTS idx_trainer_reviews_trainerId ON trainer_reviews("trainerId");

-- GRANT PERMISSIONS (for app user)
GRANT USAGE ON SCHEMA public TO neondb_owner;
GRANT ALL PRIVILEGES ON ALL TABLES IN SCHEMA public TO neondb_owner;
GRANT ALL PRIVILEGES ON ALL SEQUENCES IN SCHEMA public TO neondb_owner;
