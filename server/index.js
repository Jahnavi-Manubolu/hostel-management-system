const express = require("express");
const cors = require("cors");
const fs = require("fs/promises");
const path = require("path");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const crypto = require("crypto");

const app = express();
const PORT = process.env.PORT || 4000;
const JWT_SECRET = process.env.JWT_SECRET || "hms-dev-secret";
const DATA_FILE = path.join(__dirname, "data", "store.json");

app.use(cors());
app.use(express.json());

let writeQueue = Promise.resolve();

function roleFromPortal(portal) {
  if (portal === "admin" || portal === "warden" || portal === "student") {
    return portal;
  }
  return null;
}

async function readStore() {
  const raw = await fs.readFile(DATA_FILE, "utf-8");
  return JSON.parse(raw);
}

function writeStore(store) {
  writeQueue = writeQueue.then(() =>
    fs.writeFile(DATA_FILE, JSON.stringify(store, null, 2), "utf-8")
  );
  return writeQueue;
}

async function ensureSeedCredentials() {
  const store = await readStore();
  let changed = false;
  const defaults = [
    { email: "admin@hms.com", password: "admin123" },
    { email: "warden@hms.com", password: "warden123" },
    { email: "student@hms.com", password: "student123" }
  ];

  for (const item of defaults) {
    const user = store.users.find((u) => u.email === item.email);
    if (!user) continue;
    if (!user.passwordHash || !(await bcrypt.compare(item.password, user.passwordHash))) {
      user.passwordHash = await bcrypt.hash(item.password, 10);
      changed = true;
    }
  }

  if (changed) {
    await writeStore(store);
  }
}

function authRequired(req, res, next) {
  const header = req.headers.authorization || "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : null;
  if (!token) return res.status(401).json({ message: "Missing auth token." });
  try {
    req.user = jwt.verify(token, JWT_SECRET);
    return next();
  } catch {
    return res.status(401).json({ message: "Invalid or expired token." });
  }
}

function allowRoles(...roles) {
  return (req, res, next) => {
    if (!req.user || !roles.includes(req.user.role)) {
      return res.status(403).json({ message: "Access denied for this role." });
    }
    return next();
  };
}

function sanitizeUser(user) {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    phone: user.phone,
    role: user.role,
    roleId: user.roleId,
    block: user.block
  };
}

function nextSequence(prefix, list, key = "id") {
  const values = list
    .map((item) => item[key])
    .filter((v) => typeof v === "string" && v.startsWith(prefix))
    .map((v) => parseInt(v.slice(prefix.length), 10))
    .filter((n) => Number.isFinite(n));
  const next = values.length ? Math.max(...values) + 1 : 1;
  return `${prefix}${String(next).padStart(4, "0")}`;
}

function validatePhone(phone) {
  return /^[0-9]{10}$/.test(phone || "");
}

app.post("/api/auth/register", async (req, res) => {
  const { portal, name, email, phone, roleId, block, password, confirmPassword } = req.body || {};
  const role = roleFromPortal(portal);
  if (!role) return res.status(400).json({ message: "Invalid portal selected." });
  if (!name || !email || !phone || !roleId || !password) {
    return res.status(400).json({ message: "Please fill all required fields." });
  }
  if (!validatePhone(phone)) {
    return res.status(400).json({ message: "Phone number must be 10 digits." });
  }
  if (password.length < 6) {
    return res.status(400).json({ message: "Password must be at least 6 characters." });
  }
  if (password !== confirmPassword) {
    return res.status(400).json({ message: "Passwords do not match." });
  }

  const store = await readStore();
  const emailTaken = store.users.some((u) => u.email.toLowerCase() === email.toLowerCase());
  const roleIdTaken = store.users.some((u) => u.roleId.toLowerCase() === roleId.toLowerCase());
  if (emailTaken || roleIdTaken) {
    return res.status(400).json({ message: "Email or Role ID already exists." });
  }

  const user = {
    id: crypto.randomUUID(),
    name: name.trim(),
    email: email.toLowerCase().trim(),
    phone: phone.trim(),
    role,
    roleId: roleId.trim().toUpperCase(),
    block: (block || "").trim(),
    passwordHash: await bcrypt.hash(password, 10)
  };
  store.users.push(user);

  if (role === "student") {
    const student = {
      id: nextSequence("STU", store.students),
      name: user.name,
      email: user.email,
      phone: user.phone,
      course: "Not assigned",
      year: "1",
      guardian: "Not provided",
      block: user.block || "Unassigned",
      roomNo: "Unassigned",
      userId: user.id
    };
    store.students.push(student);
  }

  await writeStore(store);
  return res.status(201).json({ message: "Registration successful." });
});

app.post("/api/auth/login", async (req, res) => {
  const { portal, identifier, password } = req.body || {};
  const role = roleFromPortal(portal);
  if (!role || !identifier || !password) {
    return res.status(400).json({ message: "Please provide portal, identifier and password." });
  }

  const store = await readStore();
  const needle = identifier.trim().toLowerCase();
  const user = store.users.find((u) => {
    const matched =
      u.email.toLowerCase() === needle ||
      u.phone === identifier.trim() ||
      u.roleId.toLowerCase() === needle;
    return matched && u.role === role;
  });
  if (!user) return res.status(401).json({ message: "Invalid login credentials." });

  const ok = await bcrypt.compare(password, user.passwordHash);
  if (!ok) return res.status(401).json({ message: "Invalid login credentials." });

  const payload = { id: user.id, role: user.role, roleId: user.roleId, name: user.name };
  const token = jwt.sign(payload, JWT_SECRET, { expiresIn: "8h" });
  return res.json({ token, user: sanitizeUser(user) });
});

app.get("/api/auth/me", authRequired, async (req, res) => {
  const store = await readStore();
  const user = store.users.find((u) => u.id === req.user.id);
  if (!user) return res.status(404).json({ message: "User not found." });
  return res.json({ user: sanitizeUser(user) });
});

app.get("/api/students", authRequired, allowRoles("admin", "warden"), async (_req, res) => {
  const store = await readStore();
  return res.json(store.students);
});

app.post("/api/students", authRequired, allowRoles("admin"), async (req, res) => {
  const { name, email, phone, course, year, guardian, block } = req.body || {};
  if (!name || !email || !phone) {
    return res.status(400).json({ message: "Name, email and phone are required." });
  }
  if (!validatePhone(phone)) {
    return res.status(400).json({ message: "Phone number must be 10 digits." });
  }
  const store = await readStore();
  const student = {
    id: nextSequence("STU", store.students),
    name,
    email: email.toLowerCase(),
    phone,
    course: course || "NA",
    year: year || "NA",
    guardian: guardian || "NA",
    block: block || "Unassigned",
    roomNo: "Unassigned",
    userId: null
  };
  store.students.push(student);
  await writeStore(store);
  return res.status(201).json(student);
});

app.put("/api/students/:id", authRequired, allowRoles("admin"), async (req, res) => {
  const store = await readStore();
  const student = store.students.find((s) => s.id === req.params.id);
  if (!student) return res.status(404).json({ message: "Student not found." });
  Object.assign(student, req.body || {});
  await writeStore(store);
  return res.json(student);
});

app.delete("/api/students/:id", authRequired, allowRoles("admin"), async (req, res) => {
  const store = await readStore();
  const before = store.students.length;
  store.students = store.students.filter((s) => s.id !== req.params.id);
  if (store.students.length === before) return res.status(404).json({ message: "Student not found." });

  for (const room of store.rooms) {
    room.assignedStudentIds = room.assignedStudentIds.filter((id) => id !== req.params.id);
    room.occupancy = room.assignedStudentIds.length;
  }
  await writeStore(store);
  return res.json({ message: "Student removed successfully." });
});

app.get("/api/rooms", authRequired, allowRoles("admin", "warden"), async (_req, res) => {
  const store = await readStore();
  return res.json(store.rooms);
});

app.post("/api/rooms/allocate", authRequired, allowRoles("admin", "warden"), async (req, res) => {
  const { studentId, roomNo } = req.body || {};
  const store = await readStore();
  const student = store.students.find((s) => s.id === studentId);
  const room = store.rooms.find((r) => r.roomNo === roomNo);
  if (!student || !room) return res.status(404).json({ message: "Student or room not found." });
  if (room.occupancy >= room.capacity) {
    return res.status(400).json({ message: "Room is full. Over-allocation is not allowed." });
  }

  const oldRoom = store.rooms.find((r) => r.assignedStudentIds.includes(studentId));
  if (oldRoom) {
    oldRoom.assignedStudentIds = oldRoom.assignedStudentIds.filter((id) => id !== studentId);
    oldRoom.occupancy = oldRoom.assignedStudentIds.length;
  }

  if (!room.assignedStudentIds.includes(studentId)) room.assignedStudentIds.push(studentId);
  room.occupancy = room.assignedStudentIds.length;
  student.roomNo = room.roomNo;
  student.block = room.block;

  await writeStore(store);
  return res.json({ message: "Room allocated successfully.", room, student });
});

app.post("/api/fees/pay", authRequired, allowRoles("admin", "student"), async (req, res) => {
  const { studentId, amount, mode, transactionId } = req.body || {};
  if (!amount || !mode) {
    return res.status(400).json({ message: "amount and mode are required." });
  }
  const store = await readStore();
  let effectiveStudentId = studentId;

  if (req.user.role === "student") {
    const mine = store.students.find((s) => s.userId === req.user.id);
    if (!mine) return res.status(404).json({ message: "Student profile not found." });
    effectiveStudentId = mine.id;
  }

  if (!effectiveStudentId) {
    return res.status(400).json({ message: "studentId is required for admin payment entry." });
  }

  const student = store.students.find((s) => s.id === effectiveStudentId);
  if (!student) return res.status(404).json({ message: "Student not found." });

  if (req.user.role === "student") {
    const mine = store.students.find((s) => s.userId === req.user.id);
    if (!mine || mine.id !== effectiveStudentId) {
      return res.status(403).json({ message: "Students can only pay for themselves." });
    }
  }

  const fee = {
    id: nextSequence("FEE", store.fees),
    studentId: effectiveStudentId,
    amount: Number(amount),
    mode,
    transactionId: transactionId || `TXN-${Date.now()}`,
    receiptId: `RCP-${Date.now()}`,
    status: "paid",
    date: new Date().toISOString().slice(0, 10)
  };
  store.fees.push(fee);
  await writeStore(store);
  return res.status(201).json(fee);
});

app.get("/api/fees", authRequired, allowRoles("admin", "student"), async (req, res) => {
  const store = await readStore();
  if (req.user.role === "student") {
    const mine = store.students.find((s) => s.userId === req.user.id);
    const list = mine ? store.fees.filter((f) => f.studentId === mine.id) : [];
    return res.json(list);
  }
  return res.json(store.fees);
});

app.post("/api/complaints", authRequired, allowRoles("student"), async (req, res) => {
  const { title, description } = req.body || {};
  if (!title || !description) return res.status(400).json({ message: "Title and description are required." });
  const store = await readStore();
  const mine = store.students.find((s) => s.userId === req.user.id);
  if (!mine) return res.status(404).json({ message: "Student profile not found." });

  const complaint = {
    id: nextSequence("CMP", store.complaints),
    studentId: mine.id,
    title,
    description,
    status: "open",
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    updatedBy: req.user.id
  };
  store.complaints.push(complaint);
  await writeStore(store);
  return res.status(201).json(complaint);
});

app.get("/api/complaints", authRequired, allowRoles("admin", "warden", "student"), async (req, res) => {
  const store = await readStore();
  if (req.user.role === "student") {
    const mine = store.students.find((s) => s.userId === req.user.id);
    const list = mine ? store.complaints.filter((c) => c.studentId === mine.id) : [];
    return res.json(list);
  }
  return res.json(store.complaints);
});

app.patch("/api/complaints/:id/status", authRequired, allowRoles("admin", "warden"), async (req, res) => {
  const { status } = req.body || {};
  const allowed = ["open", "in_progress", "resolved"];
  if (!allowed.includes(status)) {
    return res.status(400).json({ message: "Invalid status." });
  }
  const store = await readStore();
  const complaint = store.complaints.find((c) => c.id === req.params.id);
  if (!complaint) return res.status(404).json({ message: "Complaint not found." });

  complaint.status = status;
  complaint.updatedAt = new Date().toISOString();
  complaint.updatedBy = req.user.id;
  await writeStore(store);
  return res.json(complaint);
});

app.get("/api/reports/summary", authRequired, allowRoles("admin", "warden"), async (_req, res) => {
  const store = await readStore();
  const totalRooms = store.rooms.length;
  const occupied = store.rooms.reduce((sum, room) => sum + room.occupancy, 0);
  const capacity = store.rooms.reduce((sum, room) => sum + room.capacity, 0);
  const pendingComplaints = store.complaints.filter((c) => c.status !== "resolved").length;
  const monthlyFees = store.fees
    .filter((f) => {
      const d = new Date(f.date);
      const now = new Date();
      return d.getMonth() === now.getMonth() && d.getFullYear() === now.getFullYear();
    })
    .reduce((sum, f) => sum + Number(f.amount || 0), 0);

  return res.json({
    students: store.students.length,
    totalRooms,
    occupiedBeds: occupied,
    totalCapacity: capacity,
    occupancyRate: capacity ? ((occupied / capacity) * 100).toFixed(1) : "0.0",
    pendingComplaints,
    monthlyFeeCollection: monthlyFees
  });
});

app.get("/api/export", authRequired, allowRoles("admin"), async (_req, res) => {
  const store = await readStore();
  return res.json(store);
});

app.use(express.static(path.join(__dirname, "..", "client")));
app.get("*", (_req, res) => {
  res.sendFile(path.join(__dirname, "..", "client", "index.html"));
});

ensureSeedCredentials()
  .then(() => {
    app.listen(PORT, () => {
      console.log(`HMS server running on http://localhost:${PORT}`);
    });
  })
  .catch((error) => {
    console.error("Failed to initialize HMS server:", error);
    process.exit(1);
  });
