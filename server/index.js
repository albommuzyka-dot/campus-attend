const path = require("path");
const fs = require("fs");
const os = require("os");
const express = require("express");
const Database = require("better-sqlite3");
const jwt = require("jsonwebtoken");
const bcrypt = require("bcryptjs");
const QRCode = require("qrcode");

const app = express();
const PORT = process.env.PORT || 3000;
const JWT_SECRET = process.env.JWT_SECRET || "campus-attend-dev-secret";
const dataDir = process.env.DATA_DIR || process.env.RAILWAY_VOLUME_MOUNT_PATH || path.join(__dirname, "..", "data");
const dbPath = process.env.DATABASE_PATH || path.join(dataDir, "campus-attend.db");
const walPath = `${dbPath}-wal`;
const shmPath = `${dbPath}-shm`;

fs.mkdirSync(path.dirname(dbPath), { recursive: true });

function removeDbArtifacts() {
  [dbPath, walPath, shmPath].forEach((file) => {
    try {
      if (fs.existsSync(file)) {
        fs.unlinkSync(file);
      }
    } catch {
      // Ignore cleanup errors and let sqlite surface the final error.
    }
  });
}

function createDatabaseConnection() {
  try {
    const connection = new Database(dbPath);
    connection.pragma("journal_mode = WAL");
    return connection;
  } catch (error) {
    if (error.code === "SQLITE_IOERR_SHORT_READ" || error.code === "SQLITE_IOERR") {
      console.warn("SQLite file appears corrupted, recreating local database...");
      removeDbArtifacts();
      const connection = new Database(dbPath);
      connection.pragma("journal_mode = WAL");
      return connection;
    }
    throw error;
  }
}

const db = createDatabaseConnection();

app.set("trust proxy", true);
app.use(express.json());
app.use(express.static(path.join(__dirname, "..", "public")));

function runMigrations() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      full_name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL CHECK(role IN ('admin', 'teacher')),
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS groups (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL UNIQUE,
      curator TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS students (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      full_name TEXT NOT NULL,
      student_code TEXT NOT NULL UNIQUE,
      group_id INTEGER NOT NULL,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (group_id) REFERENCES groups(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS subjects (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      teacher_id INTEGER NOT NULL,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (teacher_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS sessions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      group_id INTEGER NOT NULL,
      subject_id INTEGER NOT NULL,
      teacher_id INTEGER NOT NULL,
      session_date TEXT NOT NULL,
      notes TEXT DEFAULT '',
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      UNIQUE (group_id, subject_id, session_date),
      FOREIGN KEY (group_id) REFERENCES groups(id) ON DELETE CASCADE,
      FOREIGN KEY (subject_id) REFERENCES subjects(id) ON DELETE CASCADE,
      FOREIGN KEY (teacher_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS attendance_records (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      session_id INTEGER NOT NULL,
      student_id INTEGER NOT NULL,
      status TEXT NOT NULL CHECK(status IN ('present', 'late', 'absent', 'excused')),
      UNIQUE (session_id, student_id),
      FOREIGN KEY (session_id) REFERENCES sessions(id) ON DELETE CASCADE,
      FOREIGN KEY (student_id) REFERENCES students(id) ON DELETE CASCADE
    );
  `);
}

function seedData() {
  const usersCount = db.prepare("SELECT COUNT(*) AS count FROM users").get().count;
  if (usersCount > 0) {
    return;
  }

  const insertUser = db.prepare(`
    INSERT INTO users (full_name, email, password_hash, role)
    VALUES (@fullName, @email, @passwordHash, @role)
  `);
  const insertGroup = db.prepare(`
    INSERT INTO groups (name, curator)
    VALUES (@name, @curator)
  `);
  const insertStudent = db.prepare(`
    INSERT INTO students (full_name, student_code, group_id)
    VALUES (@fullName, @studentCode, @groupId)
  `);
  const insertSubject = db.prepare(`
    INSERT INTO subjects (name, teacher_id)
    VALUES (@name, @teacherId)
  `);
  const insertSession = db.prepare(`
    INSERT INTO sessions (group_id, subject_id, teacher_id, session_date, notes)
    VALUES (@groupId, @subjectId, @teacherId, @sessionDate, @notes)
  `);
  const insertAttendance = db.prepare(`
    INSERT INTO attendance_records (session_id, student_id, status)
    VALUES (@sessionId, @studentId, @status)
  `);

  const transaction = db.transaction(() => {
    insertUser.run({
      fullName: "Администратор системы",
      email: "admin@campus.local",
      passwordHash: bcrypt.hashSync("admin123", 10),
      role: "admin",
    });

    const teacherId = insertUser.run({
      fullName: "Анна Соколова",
      email: "teacher@campus.local",
      passwordHash: bcrypt.hashSync("teacher123", 10),
      role: "teacher",
    }).lastInsertRowid;

    insertUser.run({
      fullName: "Игорь Лапшин",
      email: "teacher2@campus.local",
      passwordHash: bcrypt.hashSync("teacher123", 10),
      role: "teacher",
    });
    const teacher2Id = db.prepare("SELECT id FROM users WHERE email = ?").get("teacher2@campus.local").id;

    const groupSpecs = [
      { name: "ИВТ-101", curator: "Анна Соколова", code: "IVT101" },
      { name: "ПМИ-202", curator: "Марина Егорова", code: "PMI202" },
      { name: "КТ-301", curator: "Игорь Лапшин", code: "KT301" },
      { name: "ИС-115", curator: "Дилором Ахмедова", code: "IS115" },
      { name: "ПО-220", curator: "Рустам Каримов", code: "PO220" },
      { name: "ИИ-410", curator: "Нигина Юлдашева", code: "II410" },
    ];

    const firstNames = [
      "Шахзод", "Малика", "Азизбек", "Ситора", "Самир", "Зебо", "Жасур", "Дониёр",
      "Камола", "Абдулла", "Нозима", "Бекзод", "Нодира", "Жавохир", "Лола", "Фаррух",
      "Феруза", "Акмал", "Ширин", "Дильшод", "Гулноза", "Ислом", "Муниса", "Улугбек",
    ];
    const lastNames = [
      "Ибрагимов", "Саидова", "Юлдашев", "Рахимова", "Давронов", "Турсунова", "Назаров", "Исмоилов",
      "Каримова", "Абдуллаев", "Шарипова", "Бекмуродов", "Эргашева", "Холматов", "Тошпулатова", "Хасанов",
      "Ниязова", "Рузибоев", "Махмудова", "Жумаев", "Кодирова", "Султанов", "Мирзаева", "Маматкулов",
    ];

    const allGroups = groupSpecs.map((spec) => {
      const groupId = insertGroup.run({
        name: spec.name,
        curator: spec.curator,
      }).lastInsertRowid;

      const students = [];
      for (let i = 0; i < 18; i += 1) {
        const fullName = `${lastNames[(i + groupId) % lastNames.length]} ${firstNames[(i * 2 + groupId) % firstNames.length]}`;
        const studentCode = `${spec.code}-${String(i + 1).padStart(2, "0")}`;
        const studentId = insertStudent.run({ fullName, studentCode, groupId }).lastInsertRowid;
        students.push(studentId);
      }

      return { id: groupId, students };
    });

    const subjects = [
      { name: "Алгоритмы и структуры данных", teacherId },
      { name: "Веб-разработка", teacherId },
      { name: "Базы данных", teacherId },
      { name: "Операционные системы", teacherId: teacher2Id },
      { name: "Программная инженерия", teacherId: teacher2Id },
      { name: "Сетевые технологии", teacherId: teacher2Id },
    ].map((item) =>
      insertSubject.run({ name: item.name, teacherId: item.teacherId }).lastInsertRowid,
    );

    const statusCycle = ["present", "present", "late", "present", "absent", "excused"];
    const days = [1, 3, 5, 8, 10, 12, 15, 17, 20, 22];

    allGroups.forEach((group, groupIndex) => {
      days.forEach((delta, sessionIndex) => {
        const date = new Date();
        date.setDate(date.getDate() - delta);
        const subjectId = subjects[(groupIndex + sessionIndex) % subjects.length];
        const subject = db.prepare("SELECT teacher_id AS teacherId FROM subjects WHERE id = ?").get(subjectId);

        const sessionId = insertSession.run({
          groupId: group.id,
          subjectId,
          teacherId: subject.teacherId,
          sessionDate: date.toISOString().slice(0, 10),
          notes: `Учебное занятие №${sessionIndex + 1}`,
        }).lastInsertRowid;

        group.students.forEach((studentId, studentIndex) => {
          const status = statusCycle[(studentIndex + sessionIndex + groupIndex) % statusCycle.length];
          insertAttendance.run({
            sessionId,
            studentId,
            status,
          });
        });
      });
    });
  });

  transaction();
}

runMigrations();
seedData();

function createToken(user) {
  return jwt.sign(
    { id: user.id, role: user.role, email: user.email, fullName: user.full_name },
    JWT_SECRET,
    { expiresIn: "12h" },
  );
}

function auth(requiredRoles = []) {
  return (req, res, next) => {
    const header = req.headers.authorization;
    if (!header?.startsWith("Bearer ")) {
      return res.status(401).json({ error: "Требуется авторизация." });
    }

    try {
      const token = header.slice(7);
      const payload = jwt.verify(token, JWT_SECRET);
      req.user = payload;

      if (requiredRoles.length && !requiredRoles.includes(payload.role)) {
        return res.status(403).json({ error: "Недостаточно прав." });
      }

      next();
    } catch {
      return res.status(401).json({ error: "Недействительный токен." });
    }
  };
}

function serializeUser(user) {
  return {
    id: user.id,
    fullName: user.full_name,
    email: user.email,
    role: user.role,
  };
}

function getTeachers() {
  return db
    .prepare("SELECT id, full_name AS fullName, email FROM users WHERE role = 'teacher' ORDER BY full_name")
    .all();
}

function getGroups() {
  const groups = db
    .prepare(
      `
      SELECT
        g.id,
        g.name,
        g.curator,
        COUNT(s.id) AS studentsCount
      FROM groups g
      LEFT JOIN students s ON s.group_id = g.id
      GROUP BY g.id
      ORDER BY g.name
    `,
    )
    .all();

  const students = db
    .prepare(
      `
      SELECT id, full_name AS fullName, student_code AS studentCode, group_id AS groupId
      FROM students
      ORDER BY full_name
    `,
    )
    .all();

  return groups.map((group) => ({
    ...group,
    students: students.filter((student) => student.groupId === group.id),
  }));
}

function getSubjectsForUser(user) {
  const params = [];
  let query = `
    SELECT
      s.id,
      s.name,
      s.teacher_id AS teacherId,
      u.full_name AS teacherName
    FROM subjects s
    JOIN users u ON u.id = s.teacher_id
  `;

  if (user.role === "teacher") {
    query += " WHERE s.teacher_id = ?";
    params.push(user.id);
  }

  query += " ORDER BY s.name";
  return db.prepare(query).all(...params);
}

function getSessionsForUser(user) {
  const params = [];
  let query = `
    SELECT
      sess.id,
      sess.session_date AS sessionDate,
      sess.notes,
      sess.group_id AS groupId,
      g.name AS groupName,
      sess.subject_id AS subjectId,
      subj.name AS subjectName,
      sess.teacher_id AS teacherId,
      u.full_name AS teacherName
    FROM sessions sess
    JOIN groups g ON g.id = sess.group_id
    JOIN subjects subj ON subj.id = sess.subject_id
    JOIN users u ON u.id = sess.teacher_id
  `;

  if (user.role === "teacher") {
    query += " WHERE sess.teacher_id = ?";
    params.push(user.id);
  }

  query += " ORDER BY sess.session_date DESC, sess.id DESC";

  const sessions = db.prepare(query).all(...params);
  const attendance = db
    .prepare(
      `
      SELECT
        ar.session_id AS sessionId,
        ar.student_id AS studentId,
        ar.status,
        st.full_name AS studentName
      FROM attendance_records ar
      JOIN students st ON st.id = ar.student_id
      ORDER BY st.full_name
    `,
    )
    .all();

  return sessions.map((session) => ({
    ...session,
    attendance: attendance.filter((entry) => entry.sessionId === session.id),
  }));
}

function getReport(user) {
  const groups = getGroups();
  const subjects = getSubjectsForUser(user);
  const sessions = getSessionsForUser(user);
  const totals = { present: 0, late: 0, absent: 0, excused: 0 };

  sessions.forEach((session) => {
    session.attendance.forEach((entry) => {
      totals[entry.status] += 1;
    });
  });

  const totalMarks = Object.values(totals).reduce((sum, value) => sum + value, 0);
  const positive = totals.present + totals.late;
  const attendanceRate = totalMarks ? Math.round((positive / totalMarks) * 100) : 0;

  return {
    summary: {
      users: db.prepare("SELECT COUNT(*) AS count FROM users").get().count,
      groups: groups.length,
      students: groups.reduce((sum, group) => sum + group.students.length, 0),
      subjects: subjects.length,
      sessions: sessions.length,
      attendanceRate,
    },
    statusTotals: totals,
    recentSessions: sessions.slice(0, 5),
  };
}

function getLocalIpv4() {
  const interfaces = os.networkInterfaces();
  for (const entries of Object.values(interfaces)) {
    if (!entries) continue;
    for (const entry of entries) {
      if (entry.family === "IPv4" && !entry.internal) {
        return entry.address;
      }
    }
  }
  return "localhost";
}

app.post("/api/auth/login", (req, res) => {
  const { email, password } = req.body ?? {};

  if (!email || !password) {
    return res.status(400).json({ error: "Укажите email и пароль." });
  }

  const user = db.prepare("SELECT * FROM users WHERE email = ?").get(email);
  if (!user || !bcrypt.compareSync(password, user.password_hash)) {
    return res.status(401).json({ error: "Неверные учетные данные." });
  }

  return res.json({
    token: createToken(user),
    user: serializeUser(user),
  });
});

app.get("/api/me", auth(), (req, res) => {
  const user = db.prepare("SELECT * FROM users WHERE id = ?").get(req.user.id);
  res.json({ user: serializeUser(user) });
});

app.get("/api/bootstrap", auth(), (req, res) => {
  res.json({
    user: req.user,
    teachers: getTeachers(),
    groups: getGroups(),
    subjects: getSubjectsForUser(req.user),
    sessions: getSessionsForUser(req.user),
    report: getReport(req.user),
  });
});

app.get("/api/users", auth(["admin"]), (req, res) => {
  const users = db
    .prepare(
      `
      SELECT id, full_name AS fullName, email, role, created_at AS createdAt
      FROM users
      ORDER BY created_at DESC
    `,
    )
    .all();
  res.json(users);
});

app.post("/api/users", auth(["admin"]), (req, res) => {
  const { fullName, email, password, role } = req.body ?? {};
  if (!fullName || !email || !password || !["admin", "teacher"].includes(role)) {
    return res.status(400).json({ error: "Некорректные данные пользователя." });
  }

  try {
    const result = db
      .prepare(
        `
        INSERT INTO users (full_name, email, password_hash, role)
        VALUES (?, ?, ?, ?)
      `,
      )
      .run(fullName, email, bcrypt.hashSync(password, 10), role);

    const user = db.prepare("SELECT * FROM users WHERE id = ?").get(result.lastInsertRowid);
    res.status(201).json(serializeUser(user));
  } catch (error) {
    res.status(400).json({ error: "Не удалось создать пользователя. Email должен быть уникальным." });
  }
});

app.post("/api/groups", auth(["admin"]), (req, res) => {
  const { name, curator } = req.body ?? {};
  if (!name || !curator) {
    return res.status(400).json({ error: "Укажите название группы и куратора." });
  }

  try {
    const result = db.prepare("INSERT INTO groups (name, curator) VALUES (?, ?)").run(name, curator);
    const group = db.prepare("SELECT id, name, curator FROM groups WHERE id = ?").get(result.lastInsertRowid);
    res.status(201).json({ ...group, students: [], studentsCount: 0 });
  } catch {
    res.status(400).json({ error: "Группа с таким названием уже существует." });
  }
});

app.post("/api/groups/:id/students", auth(["admin"]), (req, res) => {
  const groupId = Number(req.params.id);
  const { students } = req.body ?? {};

  if (!groupId || !Array.isArray(students)) {
    return res.status(400).json({ error: "Некорректные данные студентов." });
  }

  const group = db.prepare("SELECT id FROM groups WHERE id = ?").get(groupId);
  if (!group) {
    return res.status(404).json({ error: "Группа не найдена." });
  }

  const transaction = db.transaction(() => {
    db.prepare("DELETE FROM students WHERE group_id = ?").run(groupId);
    const insert = db.prepare(
      "INSERT INTO students (full_name, student_code, group_id) VALUES (?, ?, ?)",
    );

    students.forEach((student, index) => {
      insert.run(student.fullName, student.studentCode || `G${groupId}-${index + 1}`, groupId);
    });
  });

  try {
    transaction();
    res.json({ success: true });
  } catch {
    res.status(400).json({ error: "Не удалось сохранить список студентов. Проверьте уникальность кодов." });
  }
});

app.post("/api/subjects", auth(["admin"]), (req, res) => {
  const { name, teacherId } = req.body ?? {};
  if (!name || !teacherId) {
    return res.status(400).json({ error: "Укажите дисциплину и преподавателя." });
  }

  const teacher = db.prepare("SELECT id FROM users WHERE id = ? AND role = 'teacher'").get(teacherId);
  if (!teacher) {
    return res.status(400).json({ error: "Преподаватель не найден." });
  }

  const result = db
    .prepare("INSERT INTO subjects (name, teacher_id) VALUES (?, ?)")
    .run(name, teacherId);

  const subject = db
    .prepare(
      `
      SELECT s.id, s.name, s.teacher_id AS teacherId, u.full_name AS teacherName
      FROM subjects s
      JOIN users u ON u.id = s.teacher_id
      WHERE s.id = ?
    `,
    )
    .get(result.lastInsertRowid);

  res.status(201).json(subject);
});

app.post("/api/sessions", auth(["admin", "teacher"]), (req, res) => {
  const { groupId, subjectId, sessionDate, notes = "", attendance = [] } = req.body ?? {};

  if (!groupId || !subjectId || !sessionDate || !Array.isArray(attendance) || !attendance.length) {
    return res.status(400).json({ error: "Некорректные данные занятия." });
  }

  const subject = db.prepare("SELECT * FROM subjects WHERE id = ?").get(subjectId);
  if (!subject) {
    return res.status(404).json({ error: "Дисциплина не найдена." });
  }

  if (req.user.role === "teacher" && subject.teacher_id !== req.user.id) {
    return res.status(403).json({ error: "Вы можете вести посещаемость только по своим дисциплинам." });
  }

  const teacherId = req.user.role === "admin" ? subject.teacher_id : req.user.id;
  const transaction = db.transaction(() => {
    let session = db
      .prepare(
        `
        SELECT id FROM sessions
        WHERE group_id = ? AND subject_id = ? AND session_date = ?
      `,
      )
      .get(groupId, subjectId, sessionDate);

    if (session) {
      db.prepare("UPDATE sessions SET notes = ?, teacher_id = ? WHERE id = ?").run(notes, teacherId, session.id);
      db.prepare("DELETE FROM attendance_records WHERE session_id = ?").run(session.id);
    } else {
      const result = db
        .prepare(
          `
          INSERT INTO sessions (group_id, subject_id, teacher_id, session_date, notes)
          VALUES (?, ?, ?, ?, ?)
        `,
        )
        .run(groupId, subjectId, teacherId, sessionDate, notes);
      session = { id: result.lastInsertRowid };
    }

    const insertAttendance = db.prepare(
      "INSERT INTO attendance_records (session_id, student_id, status) VALUES (?, ?, ?)",
    );

    attendance.forEach((entry) => {
      insertAttendance.run(session.id, entry.studentId, entry.status);
    });

    return session.id;
  });

  const sessionId = transaction();
  const created = getSessionsForUser(req.user).find((item) => item.id === sessionId);
  res.status(201).json(created);
});

app.get("/api/reports/overview", auth(["admin", "teacher"]), (req, res) => {
  res.json(getReport(req.user));
});

app.get("/api/meta/demo-credentials", (req, res) => {
  res.json({
    admin: { email: "admin@campus.local", password: "admin123" },
    teacher: { email: "teacher@campus.local", password: "teacher123" },
  });
});

app.get("/api/meta/android-qr", async (req, res) => {
  try {
    const forwardedProto = String(req.headers["x-forwarded-proto"] || "").split(",")[0].trim();
    const protocol = forwardedProto || req.protocol || "http";
    const host = req.get("host");
    const url = host ? `${protocol}://${host}` : `http://${getLocalIpv4()}:${PORT}`;
    const qrDataUrl = await QRCode.toDataURL(url, {
      margin: 1,
      width: 320,
      color: {
        dark: "#0b1220",
        light: "#ffffff",
      },
    });

    res.json({ url, qrDataUrl });
  } catch {
    res.status(500).json({ error: "Не удалось создать QR-код." });
  }
});

app.use((req, res) => {
  res.sendFile(path.join(__dirname, "..", "public", "index.html"));
});

const httpServer = app.listen(PORT, () => {
  console.log(`Campus Attend server running on http://localhost:${PORT}`);
  console.log(`Database path: ${dbPath}`);
});

function shutdown(signal) {
  httpServer.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 2000).unref();
}

process.on("SIGINT", () => shutdown("SIGINT"));
process.on("SIGTERM", () => shutdown("SIGTERM"));
