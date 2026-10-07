import React, { useState, useEffect } from 'react';
import axios from 'axios';
import './App.css';
import TrainerDashboard from './components/trainer/TrainerDashboard';
import UserDashboard from './components/user/StudentDashboard'; // Renamed import to avoid conflict
import Profile from './components/common/Profile';
import Fitverse from './components/common/Fitverse';
import AdminDashboard from './components/admin/AdminDashboard';

// Set up axios defaults
axios.defaults.baseURL = import.meta.env.VITE_API_URL || '/api';
axios.defaults.headers.common['Content-Type'] = 'application/json';

// AI Fitness Avatar with Skeletal Tracking
const AIAvatarPose = ({ pose = 'standing', color = '#a855f7', delay = 0 }) => {
  const poses = {
    standing: { shoulders: [0, 0], elbows: [0, 30], wrists: [0, 60], hips: [0, 80], knees: [0, 120], ankles: [0, 150] },
    squatting: { shoulders: [0, 0], elbows: [20, 20], wrists: [40, 40], hips: [0, 40], knees: [0, 100], ankles: [0, 150] },
    lifting: { shoulders: [-20, -20], elbows: [-60, -60], wrists: [-90, -90], hips: [0, 80], knees: [0, 120], ankles: [0, 150] },
  };

  const p = poses[pose] || poses.standing;

  return (
    <svg viewBox="0 0 100 200" style={{ width: '120px', height: '200px', opacity: 0.6 }}>
      <defs>
        <style>{`
          @keyframes pose-${color.replace('#', '')}-${delay} {
            0%, 100% { transform: rotate(0deg); transform-origin: 50px 100px; }
            25% { transform: rotate(-3deg); transform-origin: 50px 100px; }
            75% { transform: rotate(3deg); transform-origin: 50px 100px; }
          }
        `}</style>
      </defs>

      {/* Head */}
      <circle cx="50" cy="15" r="8" fill={color} opacity="0.8" />

      {/* Spine */}
      <line x1="50" y1="23" x2="50" y2={80 + p.hips[1]} stroke={color} strokeWidth="1.5" opacity="0.6" />

      {/* Left Arm */}
      <line x1="50" y1="30" x2={50 - p.elbows[0]} y2={30 + p.elbows[1]} stroke={color} strokeWidth="1.5" opacity="0.7" />
      <line x1={50 - p.elbows[0]} y1={30 + p.elbows[1]} x2={50 - p.wrists[0]} y2={30 + p.wrists[1]} stroke={color} strokeWidth="1.5" opacity="0.5" />

      {/* Right Arm */}
      <line x1="50" y1="30" x2={50 + p.elbows[0]} y2={30 + p.elbows[1]} stroke={color} strokeWidth="1.5" opacity="0.7" />
      <line x1={50 + p.elbows[0]} y1={30 + p.elbows[1]} x2={50 + p.wrists[0]} y2={30 + p.wrists[1]} stroke={color} strokeWidth="1.5" opacity="0.5" />

      {/* Left Leg */}
      <line x1="48" y1={80 + p.hips[1]} x2="45" y2={80 + p.knees[1]} stroke={color} strokeWidth="1.5" opacity="0.7" />
      <line x1="45" y1={80 + p.knees[1]} x2="44" y2={80 + p.ankles[1]} stroke={color} strokeWidth="1.5" opacity="0.5" />

      {/* Right Leg */}
      <line x1="52" y1={80 + p.hips[1]} x2="55" y2={80 + p.knees[1]} stroke={color} strokeWidth="1.5" opacity="0.7" />
      <line x1="55" y1={80 + p.knees[1]} x2="56" y2={80 + p.ankles[1]} stroke={color} strokeWidth="1.5" opacity="0.5" />

      {/* Joints */}
      <circle cx="50" cy="15" r="1.5" fill={color} opacity="0.9" />
      <circle cx="50" cy="30" r="1.2" fill={color} opacity="0.8" />
      <circle cx={50 - p.elbows[0]} cy={30 + p.elbows[1]} r="1" fill={color} opacity="0.7" />
      <circle cx={50 + p.elbows[0]} cy={30 + p.elbows[1]} r="1" fill={color} opacity="0.7" />
      <circle cx="48" cy={80 + p.hips[1]} r="1.2" fill={color} opacity="0.8" />
      <circle cx="52" cy={80 + p.hips[1]} r="1.2" fill={color} opacity="0.8" />
    </svg>
  );
};

// Floating Animation Component
const FloatingElements = () => {
  return (
    <div className="floating-elements">
      <div className="floating-shape shape-1" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <div style={{ animation: 'float 8s infinite ease-in-out', transform: 'translateY(-50px)', opacity: 0.7 }}>
          <AIAvatarPose pose="standing" color="#a855f7" delay={0} />
        </div>
      </div>
      <div className="floating-shape shape-2" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <div style={{ animation: 'float 10s infinite ease-in-out', delay: '2s', opacity: 0.6 }}>
          <AIAvatarPose pose="squatting" color="#ec4899" delay={1} />
        </div>
      </div>
      <div className="floating-shape shape-3" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <div style={{ animation: 'float 12s infinite ease-in-out', delay: '4s', opacity: 0.6 }}>
          <AIAvatarPose pose="lifting" color="#06b6d4" delay={2} />
        </div>
      </div>
      <div className="floating-shape shape-4"></div>
      <div className="floating-shape shape-5"></div>
    </div>
  );
};

// Navigation Component
// Navigation Component
const Navigation = ({ user, onLogout, onNavigate }) => {
  return (
    <nav className="navbar">
      <div className="nav-container">
        <div className="nav-brand" onClick={() => onNavigate('welcome')}>
          <div className="brand-icon">💪</div>
          <h2>FITVERSE</h2>
        </div>
        <div className="nav-links">
          {user ? (
            <>
              <div className="user-info" onClick={() => onNavigate('profile')} style={{ cursor: 'pointer' }}>
                <div className="avatar" style={user.profileImage ? { padding: 0, overflow: 'hidden' } : {}}>
                  {user.profileImage
                    ? <img src={user.profileImage} alt={user.name} style={{ width: '100%', height: '100%', objectFit: 'cover', borderRadius: '50%' }} />
                    : user.name.charAt(0).toUpperCase()
                  }
                </div>
                <span>Welcome, {user.name}!</span>
              </div>
              <button onClick={() => onNavigate('profile')} className="btn btn-ghost">
                <span>Profile</span>
                <div className="btn-bg"></div>
              </button>
              <button onClick={onLogout} className="btn btn-ghost">
                <span>Logout</span>
                <div className="btn-bg"></div>
              </button>
            </>
          ) : (
            <>
              <button onClick={() => onNavigate('login')} className="btn btn-ghost">
                <span>Login</span>
                <div className="btn-bg"></div>
              </button>
              <button onClick={() => onNavigate('register')} className="btn btn-primary">
                <span>Get Started</span>
                <div className="btn-bg"></div>
              </button>
            </>
          )}
        </div>
      </div>
    </nav>
  );
};

// Animated Counter Component
const AnimatedCounter = ({ end, suffix = "", duration = 2000 }) => {
  const [count, setCount] = useState(0);

  useEffect(() => {
    let startTime = null;
    const startCount = 0;

    const animate = (currentTime) => {
      if (startTime === null) startTime = currentTime;
      const progress = Math.min((currentTime - startTime) / duration, 1);
      setCount(Math.floor(progress * (end - startCount) + startCount));

      if (progress < 1) {
        requestAnimationFrame(animate);
      }
    };

    requestAnimationFrame(animate);
  }, [end, duration]);

  return <span>{count.toLocaleString()}{suffix}</span>;
};

// Login Component
const Login = ({ onLogin, onNavigate }) => {
  const [formData, setFormData] = useState({
    email: '',
    password: ''
  });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);
    setError('');

    try {
      const response = await axios.post('/auth/login', formData);

      // Check if login was successful
      if (response.data.success && response.data.token && response.data.user) {
        localStorage.setItem('token', response.data.token);
        localStorage.setItem('user', JSON.stringify(response.data.user));
        axios.defaults.headers.common['Authorization'] = `Bearer ${response.data.token}`;
        onLogin(response.data.user);
      } else {
        setError('Invalid response from server');
      }
    } catch (error) {
      setError(error.response?.data?.message || 'Login failed. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="auth-container">
      <div className="auth-background"></div>
      <div className="auth-card">
        <div className="auth-header">
          <h2>Welcome Back</h2>
          <p>Sign in to continue your fitness journey</p>
        </div>

        <form onSubmit={handleSubmit} className="auth-form">
          <div className="form-group">
            <input
              type="email"
              placeholder="Email Address"
              value={formData.email}
              onChange={(e) => setFormData({ ...formData, email: e.target.value })}
              required
              className="form-input"
            />
            <div className="input-highlight"></div>
          </div>

          <div className="form-group">
            <input
              type="password"
              placeholder="Password"
              value={formData.password}
              onChange={(e) => setFormData({ ...formData, password: e.target.value })}
              required
              className="form-input"
            />
            <div className="input-highlight"></div>
          </div>

          {error && <div className="error-message">{error}</div>}

          <button type="submit" className="btn btn-primary btn-full" disabled={loading}>
            <span>{loading ? 'Signing In...' : 'Sign In'}</span>
            <div className="btn-bg"></div>
            {loading && <div className="loading-spinner"></div>}
          </button>
        </form>

        <div className="auth-footer">
          <p>Don't have an account?
            <button onClick={() => onNavigate('register')} className="link-btn">
              Join Now
            </button>
          </p>
        </div>
      </div>
    </div>
  );
};

// Register Component
const Register = ({ onRegister, onNavigate }) => {
  const [formData, setFormData] = useState({
    name: '',
    email: '',
    password: '',
    role: 'user'
  });
  const [certificateFile, setCertificateFile] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);
    setError('');

    try {
      // Create FormData to send multipart/form-data
      const submitData = new FormData();
      submitData.append('name', formData.name);
      submitData.append('email', formData.email);
      submitData.append('password', formData.password);
      submitData.append('role', formData.role);
      
      if (formData.role === 'trainer') {
        if (!certificateFile) {
          setError('Trainers must upload a valid professional certificate.');
          setLoading(false);
          return;
        }
        submitData.append('certificate', certificateFile);
      }

      const response = await axios.post('/auth/register', submitData, {
        headers: {
          'Content-Type': 'multipart/form-data'
        }
      });

      // Check if registration was successful
      if (response.data.success && response.data.token && response.data.user) {
        localStorage.setItem('token', response.data.token);
        localStorage.setItem('user', JSON.stringify(response.data.user));
        axios.defaults.headers.common['Authorization'] = `Bearer ${response.data.token}`;
        onRegister(response.data.user);
      } else {
        setError('Invalid response from server');
      }
    } catch (error) {
      setError(error.response?.data?.message || 'Registration failed. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="auth-container">
      <div className="auth-background register-bg"></div>
      <div className="auth-card">
        <div className="auth-header">
          <h2>Join FITVERSE</h2>
          <p>Start your transformation today</p>
        </div>

        <form onSubmit={handleSubmit} className="auth-form">
          <div className="form-group">
            <input
              type="text"
              placeholder="Full Name"
              value={formData.name}
              onChange={(e) => setFormData({ ...formData, name: e.target.value })}
              required
              className="form-input"
            />
            <div className="input-highlight"></div>
          </div>

          <div className="form-group">
            <input
              type="email"
              placeholder="Email Address"
              value={formData.email}
              onChange={(e) => setFormData({ ...formData, email: e.target.value })}
              required
              className="form-input"
            />
            <div className="input-highlight"></div>
          </div>

          <div className="form-group">
            <input
              type="password"
              placeholder="Password"
              value={formData.password}
              onChange={(e) => setFormData({ ...formData, password: e.target.value })}
              required
              className="form-input"
            />
            <div className="input-highlight"></div>
          </div>

          <div className="form-group">
            <select
              value={formData.role}
              onChange={(e) => setFormData({ ...formData, role: e.target.value })}
              className="form-select"
            >
              <option value="user">I'm looking for a trainer</option>
              <option value="trainer">I'm a personal trainer</option>
            </select>
            <div className="input-highlight"></div>
          </div>

          {/* [NEW] Strict Registration Certificate Upload */}
          {formData.role === 'trainer' && (
            <div className="form-group certificate-upload-group" style={{ padding: '1rem', backgroundColor: '#f3f4f6', borderRadius: '8px', border: '1px solid #d1d5db' }}>
              <label style={{ display: 'block', marginBottom: '0.5rem', fontSize: '0.9rem', fontWeight: 'bold' }}>
                <span style={{ color: '#000000' }}>Upload Certificate (Required)</span>
              </label>
              <p style={{ fontSize: '0.8rem', color: '#000000', marginBottom: '1rem' }}>
                Our AI will instantly verify your certificate to approve your account.
              </p>
              <input
                type="file"
                id="registration-certificate"
                accept="image/jpeg, image/png, image/jpg"
                style={{ display: 'none' }}
                onChange={(e) => setCertificateFile(e.target.files[0])}
                required
              />
              <label 
                htmlFor="registration-certificate" 
                className={`btn ${certificateFile ? 'btn-primary' : 'btn-ghost'}`}
                style={{ width: '100%', display: 'flex', justifyContent: 'center', cursor: 'pointer', color: certificateFile ? '#fff' : '#1f2937', border: '1px solid #d1d5db', backgroundColor: certificateFile ? '' : '#f3f4f6' }}
              >
                <span style={{ color: certificateFile ? '#fff' : '#1f2937', fontWeight: 'bold' }}>
                  {certificateFile ? `Selected: ${certificateFile.name}` : 'Choose File (.jpg, .png)'}
                </span>
              </label>
            </div>
          )}

          {error && <div className="error-message">{error}</div>}

          <button type="submit" className="btn btn-primary btn-full" disabled={loading}>
            <span>{loading ? 'Creating Account...' : 'Create Account'}</span>
            <div className="btn-bg"></div>
            {loading && <div className="loading-spinner"></div>}
          </button>
        </form>

        <div className="auth-footer">
          <p>Already have an account?
            <button onClick={() => onNavigate('login')} className="link-btn">
              Sign In
            </button>
          </p>
        </div>
      </div>
    </div>
  );
};

// Enhanced Trainer Card Component
const TrainerCard = ({ trainer }) => {
  const [imageLoaded, setImageLoaded] = useState(false);
  const [cardError, setCardError] = useState(false);

  // Defensive programming - check if trainer data exists
  if (!trainer || !trainer.name) {
    return (
      <div className="trainer-card">
        <div className="trainer-content">
          <h3>Trainer Not Available</h3>
          <p>This trainer's information is currently unavailable.</p>
        </div>
      </div>
    );
  }

  // Safe access to trainer properties with fallbacks
  const safeTrainer = {
    name: trainer.name || 'Unknown Trainer',
    specialization: trainer.specialization || 'General Fitness',
    location: trainer.location || 'Location not specified',
    rating: trainer.rating || '5.0',
    experience: trainer.experience || '5+',
    clients: trainer.clients || '100+',
    pricePerHour: trainer.pricePerHour || '80'
  };

  return (
    <div className="trainer-card">
      <div className="trainer-image">
        <img
          src={`https://images.unsplash.com/photo-${Math.floor(Math.random() * 1000000000)}?w=300&h=300&fit=crop&auto=format&q=80`}
          alt={safeTrainer.name}
          onLoad={() => setImageLoaded(true)}
          onError={() => setCardError(true)}
          className={imageLoaded ? 'loaded' : ''}
        />
        <div className="trainer-overlay">
          <div className="trainer-rating">
            <span className="stars">⭐⭐⭐⭐⭐</span>
            <span className="rating-number">{safeTrainer.rating}</span>
          </div>
        </div>
      </div>

      <div className="trainer-content">
        <h3>{safeTrainer.name}</h3>
        <p className="specialization">{safeTrainer.specialization}</p>

        <div className="trainer-stats">
          <div className="stat">
            <span className="stat-number">{safeTrainer.experience}</span>
            <span className="stat-label">Years</span>
          </div>
          <div className="stat">
            <span className="stat-number">{safeTrainer.clients}</span>
            <span className="stat-label">Clients</span>
          </div>
          <div className="stat">
            <span className="stat-number">${safeTrainer.pricePerHour}</span>
            <span className="stat-label">Per Hour</span>
          </div>
        </div>

        <div className="trainer-location">
          <span className="location-icon">📍</span>
          {safeTrainer.location}
        </div>

        <div className="trainer-actions">
          <button className="btn btn-primary btn-small">
            <span>Book Session</span>
            <div className="btn-bg"></div>
          </button>
          <button className="btn btn-ghost btn-small">
            <span>View Profile</span>
            <div className="btn-bg"></div>
          </button>
        </div>
      </div>
    </div>
  );
};



// Welcome Component with stunning visuals
const Welcome = ({ onNavigate }) => {
  return (
    <div className="welcome-container">
      <FloatingElements />

      <div className="hero-section">
        <div className="hero-background">
          <div className="bg-overlay"></div>
        </div>

        <div className="hero-content">
          <div className="hero-badge">
            <span>🏆 #1 Trainer Platform</span>
          </div>

          <h1 className="hero-title">
            Transform Your
            <span className="gradient-text"> Body</span>
            <br />
            Transform Your
            <span className="gradient-text"> Life</span>
          </h1>

          <p className="hero-description">
            Connect with world-class personal trainers, nutritionists, and fitness experts.
            Your journey to the best version of yourself starts here.
          </p>

          <div className="hero-actions">
            <button
              className="btn btn-primary btn-large"
              onClick={() => onNavigate('register')}
            >
              <span>Start Your Journey</span>
              <div className="btn-bg"></div>
            </button>
            <button
              className="btn btn-ghost btn-large"
              onClick={() => onNavigate('login')}
            >
              <span>Sign In</span>
              <div className="btn-bg"></div>
            </button>
          </div>

          <div className="hero-stats">
            <div className="stat-item">
              <div className="stat-number">
                <AnimatedCounter end={95} suffix="%" />
              </div>
              <div className="stat-label">Success Rate</div>
            </div>
            <div className="stat-item">
              <div className="stat-number">
                <AnimatedCounter end={24} suffix="/7" />
              </div>
              <div className="stat-label">Support</div>
            </div>
            <div className="stat-item">
              <div className="stat-number">
                <AnimatedCounter end={30} suffix=" Days" />
              </div>
              <div className="stat-label">Money Back</div>
            </div>
          </div>
        </div>
      </div>

      <div className="features-section">
        <div className="section-header">
          <h2>Why Choose FITVERSE?</h2>
          <p>Experience the difference with our premium features</p>
        </div>

        <div className="features-grid">
          <div className="feature-card">
            <div className="feature-icon">🎯</div>
            <h3>AI-Powered Matching</h3>
            <p>Our advanced algorithm matches you with the perfect trainer based on your goals and preferences</p>
          </div>
          <div className="feature-card">
            <div className="feature-icon">🏆</div>
            <h3>Certified Professionals</h3>
            <p>All trainers are verified, certified, and continuously evaluated for quality assurance</p>
          </div>
          <div className="feature-card">
            <div className="feature-icon">📱</div>
            <h3>Smart Tracking</h3>
            <p>Track your progress with our intelligent analytics and personalized workout plans</p>
          </div>
          <div className="feature-card">
            <div className="feature-icon">💎</div>
            <h3>Flexible Pricing</h3>
            <p>Choose from various packages and payment options that fit your budget and lifestyle</p>
          </div>
        </div>
      </div>
    </div>
  );
};

// Simple Error Boundary Component
class SimpleErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError(error) {
    return { hasError: true };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="error-container" style={{
          padding: '2rem',
          textAlign: 'center',
          background: 'rgba(239, 68, 68, 0.1)',
          borderRadius: '0.5rem',
          margin: '1rem'
        }}>
          <h3>Something went wrong with the dashboard</h3>
          <p>Please try refreshing the page or contact support if the problem persists.</p>
          <button
            onClick={() => this.setState({ hasError: false })}
            style={{
              background: '#ef4444',
              color: 'white',
              border: 'none',
              padding: '0.5rem 1rem',
              borderRadius: '0.25rem',
              cursor: 'pointer'
            }}
          >
            Try Again
          </button>
        </div>
      );
    }

    return this.props.children;
  }
}

// Main App Component
function App() {
  const [user, setUser] = useState(null);
  const [currentPage, setCurrentPage] = useState('welcome');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    // Only check auth status once on app load
    const token = localStorage.getItem('token');
    if (token) {
      // Set the token in axios headers
      axios.defaults.headers.common['Authorization'] = `Bearer ${token}`;

      // Try to get user data from localStorage first
      const userData = localStorage.getItem('user');
      if (userData) {
        try {
          const user = JSON.parse(userData);
          setUser(user);
          setCurrentPage('dashboard');
        } catch (error) {
          console.error('Error parsing user data:', error);
          localStorage.removeItem('token');
          localStorage.removeItem('user');
        }
      }
    }
    setLoading(false);
  }, []);

  const handleLogin = (userData) => {
    console.log('Login successful for user:', userData);
    setUser(userData);
    setCurrentPage('dashboard');
  };

  const handleRegister = (userData) => {
    console.log('Registration successful for user:', userData);
    setUser(userData);
    setCurrentPage('dashboard');
  };

  const handleLogout = () => {
    localStorage.removeItem('token');
    localStorage.removeItem('user');
    delete axios.defaults.headers.common['Authorization'];
    setUser(null);
    setCurrentPage('welcome');
  };

  const handleNavigate = (page) => {
    setCurrentPage(page);
  };

  if (loading) {
    return (
      <div className="loading-screen">
        <div className="loading-content">
          <div className="loading-logo">
            <div className="logo-icon">💪</div>
            <h2>FITVERSE</h2>
          </div>
          <div className="loading-spinner large"></div>
          <p>Preparing your fitness journey...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="App">
      {/* Hide default nav on landing page — FitverseLanding has its own */}
      {currentPage !== 'welcome' && (
        <Navigation user={user} onLogout={handleLogout} onNavigate={handleNavigate} />
      )}

      <main className={currentPage !== 'welcome' ? 'main-content' : ''}>
        {currentPage === 'welcome' && (
          <Fitverse onNavigate={handleNavigate} />
        )}
        {currentPage === 'login' && (
          <Login onLogin={handleLogin} onNavigate={handleNavigate} />
        )}
        {currentPage === 'register' && (
          <Register onRegister={handleRegister} onNavigate={handleNavigate} />
        )}
        {currentPage === 'dashboard' && user && user.role === 'trainer' && (
          <SimpleErrorBoundary>
            {console.log('Rendering TrainerDashboard for user:', user)}
            <TrainerDashboard user={user} />
          </SimpleErrorBoundary>
        )}
        {currentPage === 'dashboard' && user && user.role === 'user' && (
          <SimpleErrorBoundary>
            {console.log('Rendering UserDashboard for user:', user)}
            <UserDashboard user={user} />
          </SimpleErrorBoundary>
        )}
        {currentPage === 'dashboard' && user && user.role === 'admin' && (
          <SimpleErrorBoundary>
            {console.log('Rendering AdminDashboard for user:', user)}
            <AdminDashboard user={user} />
          </SimpleErrorBoundary>
        )}
        {currentPage === 'profile' && user && (
          <SimpleErrorBoundary>
            <Profile user={user} onUpdate={(updatedUser) => setUser(updatedUser)} onBack={() => handleNavigate('dashboard')} />
          </SimpleErrorBoundary>
        )}
      </main>
    </div>
  );
}

export default App;