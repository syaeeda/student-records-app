// server/index.js 
const express = require('express') 
const cors    = require('cors') 
const pool    = require('./db') 
  
const app = express() 
app.use(cors())              // allow requests from http://localhost:5173
app.use(express.json())      // parse application/json request bodies 
  
// --- Validation helper ---
function validate(body, excludeMatricNo = false) {
  const errors = {}
  const matricRegex = /^[A-Z][0-9]{2}[A-Z]{2}[0-9]{4}$/
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

  if (!excludeMatricNo) {
    if (!body.matricNo || !matricRegex.test(body.matricNo.toUpperCase())) {
      errors.matricNo = 'Format: A21CS0001 (1 letter, 2 digits, 2 letters, 4 digits)'
    }
  }

  if (!body.name || body.name.trim().length < 3) {
    errors.name = 'Name must be at least 3 characters'
  }

  if (!emailRegex.test(body.email || '')) {
    errors.email = 'Please enter a valid email address'
  }

  const gpa = Number(body.gpa)
  if (Number.isNaN(gpa) || gpa < 0 || gpa > 4) {
    errors.gpa = 'GPA must be between 0.00 and 4.00'
  }

  const year = Number(body.year)
  if (Number.isNaN(year) || year < 1 || year > 6) {
    errors.year = 'Year must be between 1 and 6'
  }

  if (!body.course || !body.course.trim()) {
    errors.course = 'Course is required'
  }

  if (!body.faculty || !body.faculty.trim()) {
    errors.faculty = 'Faculty is required'
  }

  return Object.keys(errors).length ? errors : null
}

// --- Check for duplicate matricNo or email ---
async function checkDuplicates(body, excludeId = null) {
  const errors = {}
  
  // Check matricNo
  if (body.matricNo) {
    let query = 'SELECT id FROM students WHERE matricNo = ?'
    const params = [body.matricNo]
    if (excludeId) {
      query += ' AND id != ?'
      params.push(excludeId)
    }
    const [rows] = await pool.query(query, params)
    if (rows.length) {
      errors.matricNo = 'This matric number already exists'
    }
  }

  // Check email
  if (body.email) {
    let query = 'SELECT id FROM students WHERE email = ?'
    const params = [body.email]
    if (excludeId) {
      query += ' AND id != ?'
      params.push(excludeId)
    }
    const [rows] = await pool.query(query, params)
    if (rows.length) {
      errors.email = 'This email already exists'
    }
  }

  return Object.keys(errors).length ? errors : null
}

// --- Health check --- 
app.get('/', (req, res) => res.json({ status: 'ok' })) 
  
// --- READ list (with optional search & sort) --- 
app.get('/students', async (req, res) => {
  try {
    // 1. Get query params with defaults
    const { q, sortBy, order, page = 1, size = 10 } = req.query 
    
    let sql = 'SELECT * FROM students'
    let countSql = 'SELECT COUNT(*) AS total FROM students'
    const params = []

    // 2. Search logic (applies to both queries)
    if (q) {
      const whereClause = ` WHERE name LIKE ? OR matricNo LIKE ? OR email LIKE ? OR course LIKE ?`
      sql += whereClause
      countSql += whereClause
      const like = `%${q}%`
      params.push(like, like, like, like)
    }

    // 3. Sorting logic
    const allowedSort = ['name', 'matricNo', 'gpa', 'year']
    if (sortBy && allowedSort.includes(sortBy)) {
      const direction = order === 'desc' ? 'DESC' : 'ASC'
      sql += ` ORDER BY ${sortBy} ${direction}`
    } else {
      sql += ` ORDER BY id` // Default sort needed for reliable pagination
    }

    // 4. Pagination logic (LIMIT and OFFSET)
    const limit = Number(size)
    const offset = (Number(page) - 1) * limit
    sql += ` LIMIT ? OFFSET ?`

    // 5. Execute both queries
    const [countRows] = await pool.query(countSql, params) // Get total rows
    const total = countRows[0].total

    // Add limit and offset to the parameters for the main query
    const [rows] = await pool.query(sql, [...params, limit, offset])

    // 6. Return the wrapped response
    res.json({ data: rows, total: total, page: Number(page), size: limit })

  } catch (err) {
    console.error(err)
    res.status(500).json({ error: 'Database error' })
  }
})
  
// --- STATS (faculty statistics) ---
app.get('/students/stats', async (req, res) => {
  try {
    const [rows] = await pool.query(`
      SELECT 
        faculty,
        COUNT(*) AS total,
        AVG(gpa) AS avgGpa,
        MIN(year) AS minYear,
        MAX(year) AS maxYear
      FROM students
      GROUP BY faculty
      ORDER BY total DESC
    `)
    res.json(rows)
  } catch (err) {
    console.error(err)
    res.status(500).json({ error: 'Database error' })
  }
})

// --- READ single --- 
app.get('/students/:id', async (req, res) => { 
  try { 
    const [rows] = await pool.query( 
      'SELECT * FROM students WHERE id = ?', [req.params.id]) 
    if (!rows.length) return res.status(404).json({ error: 'Not found' }) 
    res.json(rows[0]) 
  } catch (err) { 
    res.status(500).json({ error: 'Database error' }) 
  } 
}) 
  
// --- CREATE --- 
app.post('/students', async (req, res) => { 
  try {
    // Validate format
    const validationErrors = validate(req.body)
    if (validationErrors) {
      return res.status(400).json({ errors: validationErrors })
    }

    // Check for duplicates
    const duplicateErrors = await checkDuplicates(req.body)
    if (duplicateErrors) {
      return res.status(400).json({ errors: duplicateErrors })
    }

    const { matricNo, name, course, faculty, gpa, email, year, active } = req.body 
    const [r] = await pool.query( 
        `INSERT INTO students 
            (matricNo, name, course, faculty, gpa, email, year, active) 
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)`, 
        [matricNo, name, course, faculty, gpa, email, year, active ? 1 : 0] 
    ) 
    res.status(201).json({ id: r.insertId, ...req.body }) 
  } catch (err) { 
    if (err.code === 'ER_DUP_ENTRY') {
      const field = err.sqlMessage.includes('matricNo') ? 'matricNo' : 'email'
      return res.status(400).json({ errors: { [field]: 'Already exists' } }) 
    } 
    console.error(err) 
    res.status(500).json({ error: 'Database error' }) 
  } 
}) 
  
// --- UPDATE --- 
app.put('/students/:id', async (req, res) => { 
  try {
    // Validate format (exclude matricNo from validation for update)
    const validationErrors = validate(req.body, true)
    if (validationErrors) {
      return res.status(400).json({ errors: validationErrors })
    }

    // Check for duplicates (exclude current student)
    const duplicateErrors = await checkDuplicates(req.body, Number(req.params.id))
    if (duplicateErrors) {
      return res.status(400).json({ errors: duplicateErrors })
    }

    const { matricNo, name, course, faculty, gpa, email, year, active } = req.body 
    const [r] = await pool.query( 
      `UPDATE students SET 
         matricNo=?, name=?, course=?, faculty=?, 
         gpa=?, email=?, year=?, active=? 
       WHERE id=?`, 
      [matricNo, name, course, faculty, gpa, email, year, 
       active ? 1 : 0, req.params.id] 
    ) 
    if (!r.affectedRows) return res.status(404).json({ error: 'Not found' }) 
    res.json({ id: Number(req.params.id), ...req.body }) 
  } catch (err) {
    if (err.code === 'ER_DUP_ENTRY') {
      const field = err.sqlMessage.includes('matricNo') ? 'matricNo' : 'email'
      return res.status(400).json({ errors: { [field]: 'Already exists' } })
    }
    res.status(500).json({ error: 'Database error' }) 
  } 
})

// --- PATCH (partial update) ---
app.patch('/students/:id', async (req, res) => {
  try {
    const allowed = ['matricNo', 'name', 'course', 'faculty', 'gpa', 'email', 'year', 'active']
    const entries = Object.entries(req.body).filter(([k, _]) => allowed.includes(k))
    if (!entries.length) return res.status(400).json({ error: 'No valid fields to update' })
    
    const setClause = entries.map(([k, _]) => `${k}=?`).join(', ')
    const values = entries.map(([k, v]) => k === 'active' ? (v ? 1 : 0) : v)
    
    const [r] = await pool.query(
      `UPDATE students SET ${setClause} WHERE id=?`,
      [...values, req.params.id]
    )
    if (!r.affectedRows) return res.status(404).json({ error: 'Not found' })
    res.json({ id: Number(req.params.id), ...req.body })
  } catch (err) {
    console.error(err)
    res.status(500).json({ error: 'Database error' })
  }
})
  
// --- DELETE --- 
app.delete('/students/:id', async (req, res) => { 
  try { 
    const [r] = await pool.query( 
      'DELETE FROM students WHERE id = ?', [req.params.id]) 
    if (!r.affectedRows) return res.status(404).json({ error: 'Not found' }) 
    res.json({ deleted: true }) 
  } catch (err) { 
    res.status(500).json({ error: 'Database error' }) 
  } 
}) 
  
const PORT = 3000 
app.listen(PORT, () => 
  console.log(`API running at http://localhost:${PORT}`))
