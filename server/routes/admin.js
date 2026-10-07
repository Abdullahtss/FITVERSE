const express = require('express');
const { body, validationResult } = require('express-validator');
const pool = require('../config/db');
const auth = require('../middleware/auth');

const router = express.Router();

// Middleware to check if user is admin
const requireAdmin = (req, res, next) => {
  if (req.user.role !== 'admin') {
    return res.status(403).json({
      success: false,
      message: 'Access denied. Admin only.'
    });
  }
  next();
};

// Apply admin middleware to all routes
router.use(auth, requireAdmin);

const USER_SORT_COLUMNS = ['createdAt', 'name', 'email', 'role', 'isActive', 'lastLogin'];

// @route   GET /api/admin/dashboard
// @desc    Get admin dashboard statistics
// @access  Private (admin only)
router.get('/dashboard', async (req, res) => {
  try {
    const thirtyDaysAgo = new Date();
    thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);
    const thirtyDaysAgoStr = thirtyDaysAgo.toISOString();

    const [userStats, sessionStats, bookingStats, revenueStats, topTrainersRaw] = await Promise.all([
      pool.query(`
        SELECT
          COUNT(*)::int AS total,
          COUNT(*) FILTER (WHERE "isActive" = true)::int AS active,
          COUNT(*) FILTER (WHERE role = 'trainer' AND "isActive" = true)::int AS trainers,
          COUNT(*) FILTER (WHERE role = 'user' AND "isActive" = true)::int AS regular_users,
          COUNT(*) FILTER (WHERE role = 'admin' AND "isActive" = true)::int AS admins,
          COUNT(*) FILTER (WHERE "createdAt" >= $1)::int AS new_users
        FROM users
      `, [thirtyDaysAgoStr]),
      pool.query(`
        SELECT
          COUNT(*)::int AS total,
          COUNT(*) FILTER (WHERE status = 'completed')::int AS completed,
          COUNT(*) FILTER (WHERE status = 'scheduled')::int AS scheduled,
          COUNT(*) FILTER (WHERE status = 'cancelled')::int AS cancelled
        FROM sessions
      `),
      pool.query(`
        SELECT
          COUNT(*)::int AS total,
          COUNT(*) FILTER (WHERE status = 'confirmed')::int AS confirmed,
          COUNT(*) FILTER (WHERE status = 'pending')::int AS pending,
          COUNT(*) FILTER (WHERE status = 'completed')::int AS completed
        FROM bookings
      `),
      pool.query(`
        SELECT
          COALESCE(SUM("totalPrice") FILTER (WHERE "paymentStatus" = 'paid'), 0) AS total_revenue,
          COALESCE(SUM("totalPrice") FILTER (WHERE "paymentStatus" = 'paid' AND "createdAt" >= $1), 0) AS monthly_revenue
        FROM bookings
      `, [thirtyDaysAgoStr]),
      pool.query(`
        SELECT t.*, u.name AS "userName", u.email AS "userEmail"
        FROM trainers t
        JOIN users u ON u.id = t."userId"
        WHERE t."isActive" = true
        LIMIT 50
      `)
    ]);

    const u = userStats.rows[0];
    const s = sessionStats.rows[0];
    const b = bookingStats.rows[0];
    const r = revenueStats.rows[0];

    const topTrainers = topTrainersRaw.rows
      .sort((a, b2) => (b2.rating?.average || 0) - (a.rating?.average || 0))
      .slice(0, 5)
      .map(t => ({
        name: t.userName,
        email: t.userEmail,
        specialization: t.specialization,
        rating: t.rating,
        clients: t.clients?.total || 0
      }));

    res.json({
      success: true,
      stats: {
        users: {
          total: u.total,
          active: u.active,
          trainers: u.trainers,
          regularUsers: u.regular_users,
          admins: u.admins,
          newUsers: u.new_users,
          inactiveUsers: u.total - u.active
        },
        sessions: {
          total: s.total,
          completed: s.completed,
          scheduled: s.scheduled,
          cancelled: s.cancelled,
          completionRate: s.total > 0 ? ((s.completed / s.total) * 100).toFixed(1) : 0
        },
        bookings: {
          total: b.total,
          confirmed: b.confirmed,
          pending: b.pending,
          completed: b.completed
        },
        revenue: {
          total: Number(r.total_revenue),
          monthly: Number(r.monthly_revenue)
        },
        topTrainers
      }
    });

  } catch (error) {
    console.error('Get admin dashboard error:', error);
    res.status(500).json({
      success: false,
      message: 'Server error while fetching dashboard statistics'
    });
  }
});

// @route   GET /api/admin/users
// @desc    Get all users with pagination and filters
// @access  Private (admin only)
router.get('/users', async (req, res) => {
  try {
    const {
      role,
      status,
      search,
      page = 1,
      limit = 20,
      sortBy = 'createdAt',
      sortOrder = 'desc'
    } = req.query;

    const conditions = [];
    const values = [];
    let i = 1;

    if (role) {
      conditions.push(`role = $${i++}`);
      values.push(role);
    }

    if (status !== undefined && status !== '') {
      conditions.push(`"isActive" = $${i++}`);
      values.push(status === 'active');
    }

    if (search) {
      conditions.push(`(name ILIKE $${i} OR email ILIKE $${i})`);
      values.push(`%${search}%`);
      i++;
    }

    const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
    const safeSortBy = USER_SORT_COLUMNS.includes(sortBy) ? sortBy : 'createdAt';
    const safeSortOrder = sortOrder === 'asc' ? 'ASC' : 'DESC';
    const skip = (parseInt(page) - 1) * parseInt(limit);

    values.push(parseInt(limit), skip);

    const { rows } = await pool.query(
      `SELECT *, COUNT(*) OVER()::int AS "fullCount" FROM users ${where} ORDER BY "${safeSortBy}" ${safeSortOrder} LIMIT $${i++} OFFSET $${i++}`,
      values
    );

    const count = rows.length ? rows[0].fullCount : 0;
    const users = rows.map(row => {
      const { password, fullCount, ...rest } = row;
      return { ...rest, _id: row.id };
    });
    const to = skip + users.length - 1;

    res.json({
      success: true,
      users,
      count: users.length,
      pagination: {
        currentPage: parseInt(page),
        totalPages: Math.ceil(count / parseInt(limit)),
        totalUsers: count,
        hasNext: to < count - 1,
        hasPrev: parseInt(page) > 1
      }
    });

  } catch (error) {
    console.error('Get admin users error:', error);
    res.status(500).json({
      success: false,
      message: 'Server error while fetching users'
    });
  }
});

// @route   PUT /api/admin/users/:id/status
// @desc    Update user status (activate/deactivate)
// @access  Private (admin only)
router.put('/users/:id/status', [
  body('isActive', 'isActive must be a boolean').isBoolean()
], async (req, res) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({
        success: false,
        message: 'Validation failed',
        errors: errors.array()
      });
    }

    const { isActive } = req.body;

    // Prevent admin from deactivating themselves
    if (req.params.id === req.user.id) {
      return res.status(400).json({
        success: false,
        message: 'Cannot change your own status'
      });
    }

    const { rows: existingRows } = await pool.query(
      'SELECT id, name, email, role, "isActive" FROM users WHERE id = $1',
      [req.params.id]
    );

    if (!existingRows[0]) {
      return res.status(404).json({
        success: false,
        message: 'User not found'
      });
    }

    const { rows: updatedRows } = await pool.query(
      'UPDATE users SET "isActive" = $1, "updatedAt" = $2 WHERE id = $3 RETURNING id, name, email, role, "isActive"',
      [isActive, new Date().toISOString(), req.params.id]
    );

    const updatedUser = updatedRows[0];

    res.json({
      success: true,
      message: `User ${isActive ? 'activated' : 'deactivated'} successfully`,
      user: { ...updatedUser, _id: updatedUser.id }
    });

  } catch (error) {
    console.error('Update user status error:', error);
    res.status(500).json({
      success: false,
      message: 'Server error while updating user status'
    });
  }
});

// @route   PUT /api/admin/users/:id/role
// @desc    Update user role
// @access  Private (admin only)
router.put('/users/:id/role', [
  body('role', 'Role must be either user, trainer, or admin').isIn(['user', 'trainer', 'admin'])
], async (req, res) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({
        success: false,
        message: 'Validation failed',
        errors: errors.array()
      });
    }

    const { role } = req.body;

    // Prevent admin from changing their own role
    if (req.params.id === req.user.id) {
      return res.status(400).json({
        success: false,
        message: 'Cannot change your own role'
      });
    }

    const { rows: existingRows } = await pool.query(
      'SELECT id, name, email, role FROM users WHERE id = $1',
      [req.params.id]
    );

    if (!existingRows[0]) {
      return res.status(404).json({
        success: false,
        message: 'User not found'
      });
    }

    const { rows: updatedRows } = await pool.query(
      'UPDATE users SET role = $1, "updatedAt" = $2 WHERE id = $3 RETURNING id, name, email, role',
      [role, new Date().toISOString(), req.params.id]
    );

    const updatedUser = updatedRows[0];

    res.json({
      success: true,
      message: 'User role updated successfully',
      user: { ...updatedUser, _id: updatedUser.id }
    });

  } catch (error) {
    console.error('Update user role error:', error);
    res.status(500).json({
      success: false,
      message: 'Server error while updating user role'
    });
  }
});

// @route   GET /api/admin/trainers
// @desc    Get all trainers with verification status
// @access  Private (admin only)
router.get('/trainers', async (req, res) => {
  try {
    const {
      verified,
      status,
      search,
      page = 1,
      limit = 20
    } = req.query;

    const conditions = [];
    const values = [];
    let i = 1;

    if (verified !== undefined && verified !== '') {
      conditions.push(`t."isVerified" = $${i++}`);
      values.push(verified === 'true');
    }

    if (status !== undefined && status !== '') {
      conditions.push(`t."isActive" = $${i++}`);
      values.push(status === 'active');
    }

    if (search) {
      conditions.push(`(t.specialization ILIKE $${i} OR u.name ILIKE $${i} OR u.email ILIKE $${i})`);
      values.push(`%${search}%`);
      i++;
    }

    const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
    const skip = (parseInt(page) - 1) * parseInt(limit);
    values.push(parseInt(limit), skip);

    const { rows } = await pool.query(`
      SELECT t.*,
        json_build_object('id', u.id, 'name', u.name, 'email', u.email, 'profileImage', u."profileImage", 'isActive', u."isActive") AS "userId",
        COUNT(*) OVER()::int AS "fullCount"
      FROM trainers t
      JOIN users u ON u.id = t."userId"
      ${where}
      ORDER BY t."createdAt" DESC
      LIMIT $${i++} OFFSET $${i++}
    `, values);

    const count = rows.length ? rows[0].fullCount : 0;
    const trainers = rows.map(row => {
      const { fullCount, ...rest } = row;
      return { ...rest, _id: row.id };
    });
    const to = skip + trainers.length - 1;

    res.json({
      success: true,
      trainers,
      count: trainers.length,
      pagination: {
        currentPage: parseInt(page),
        totalPages: Math.ceil(count / parseInt(limit)),
        totalTrainers: count,
        hasNext: to < count - 1,
        hasPrev: parseInt(page) > 1
      }
    });

  } catch (error) {
    console.error('Get admin trainers error:', error);
    res.status(500).json({
      success: false,
      message: 'Server error while fetching trainers'
    });
  }
});

// @route   PUT /api/admin/trainers/:id/verify
// @desc    Verify trainer profile
// @access  Private (admin only)
router.put('/trainers/:id/verify', [
  body('isVerified', 'isVerified must be a boolean').isBoolean(),
  body('notes', 'Verification notes').optional().isString()
], async (req, res) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({
        success: false,
        message: 'Validation failed',
        errors: errors.array()
      });
    }

    const { isVerified } = req.body;

    const { rows: existingRows } = await pool.query('SELECT * FROM trainers WHERE id = $1', [req.params.id]);

    if (!existingRows[0]) {
      return res.status(404).json({
        success: false,
        message: 'Trainer not found'
      });
    }

    const { rows: updatedRows } = await pool.query(
      'UPDATE trainers SET "isVerified" = $1, "updatedAt" = $2 WHERE id = $3 RETURNING *',
      [isVerified, new Date().toISOString(), req.params.id]
    );

    const updatedTrainer = updatedRows[0];

    res.json({
      success: true,
      message: `Trainer ${isVerified ? 'verified' : 'unverified'} successfully`,
      trainer: { ...updatedTrainer, _id: updatedTrainer.id }
    });

  } catch (error) {
    console.error('Verify trainer error:', error);
    res.status(500).json({
      success: false,
      message: 'Server error while verifying trainer'
    });
  }
});

// @route   GET /api/admin/sessions
// @desc    Get all sessions with filters
// @access  Private (admin only)
router.get('/sessions', async (req, res) => {
  try {
    const {
      status,
      type,
      dateFrom,
      dateTo,
      page = 1,
      limit = 20
    } = req.query;

    const conditions = [];
    const values = [];
    let i = 1;

    if (status) { conditions.push(`s.status = $${i++}`); values.push(status); }
    if (type) { conditions.push(`s.type = $${i++}`); values.push(type); }
    if (dateFrom) { conditions.push(`s.date >= $${i++}`); values.push(new Date(dateFrom).toISOString()); }
    if (dateTo) { conditions.push(`s.date <= $${i++}`); values.push(new Date(dateTo).toISOString()); }

    const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
    const skip = (parseInt(page) - 1) * parseInt(limit);
    values.push(parseInt(limit), skip);

    const { rows } = await pool.query(`
      SELECT s.*,
        json_build_object('id', su.id, 'name', su.name, 'email', su.email) AS "userId",
        json_build_object('id', tu.id, 'name', tu.name, 'email', tu.email) AS "trainerId",
        COUNT(*) OVER()::int AS "fullCount"
      FROM sessions s
      JOIN users su ON su.id = s."userId"
      JOIN users tu ON tu.id = s."trainerId"
      ${where}
      ORDER BY s.date DESC
      LIMIT $${i++} OFFSET $${i++}
    `, values);

    const count = rows.length ? rows[0].fullCount : 0;
    const sessions = rows.map(row => {
      const { fullCount, ...rest } = row;
      return { ...rest, _id: row.id };
    });
    const to = skip + sessions.length - 1;

    res.json({
      success: true,
      sessions,
      count: sessions.length,
      pagination: {
        currentPage: parseInt(page),
        totalPages: Math.ceil(count / parseInt(limit)),
        totalSessions: count,
        hasNext: to < count - 1,
        hasPrev: parseInt(page) > 1
      }
    });

  } catch (error) {
    console.error('Get admin sessions error:', error);
    res.status(500).json({
      success: false,
      message: 'Server error while fetching sessions'
    });
  }
});

// @route   GET /api/admin/bookings
// @desc    Get all bookings with filters
// @access  Private (admin only)
router.get('/bookings', async (req, res) => {
  try {
    const {
      status,
      paymentStatus,
      sessionType,
      page = 1,
      limit = 20
    } = req.query;

    const conditions = [];
    const values = [];
    let i = 1;

    if (status) { conditions.push(`status = $${i++}`); values.push(status); }
    if (paymentStatus) { conditions.push(`"paymentStatus" = $${i++}`); values.push(paymentStatus); }
    if (sessionType) { conditions.push(`"sessionType" = $${i++}`); values.push(sessionType); }

    const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
    const skip = (parseInt(page) - 1) * parseInt(limit);
    values.push(parseInt(limit), skip);

    const { rows } = await pool.query(
      `SELECT *, COUNT(*) OVER()::int AS "fullCount" FROM bookings ${where} ORDER BY "createdAt" DESC LIMIT $${i++} OFFSET $${i++}`,
      values
    );

    const count = rows.length ? rows[0].fullCount : 0;
    const bookings = rows.map(row => {
      const { fullCount, ...rest } = row;
      return { ...rest, _id: row.id };
    });
    const to = skip + bookings.length - 1;

    res.json({
      success: true,
      bookings,
      count: bookings.length,
      pagination: {
        currentPage: parseInt(page),
        totalPages: Math.ceil(count / parseInt(limit)),
        totalBookings: count,
        hasNext: to < count - 1,
        hasPrev: parseInt(page) > 1
      }
    });

  } catch (error) {
    console.error('Get admin bookings error:', error);
    res.status(500).json({
      success: false,
      message: 'Server error while fetching bookings'
    });
  }
});

module.exports = router;
