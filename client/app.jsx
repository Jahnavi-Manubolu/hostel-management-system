const { useEffect, useMemo, useState } = React;

const API_BASE = "/api";

const portalInfo = {
  admin: {
    title: "Admin Portal",
    subtitle: "Control students, rooms, fees and reports",
    image: 
      "https://images.openai.com/static-rsc-4/ax8fls_l9Tv46O5Qat0RBz0V212T4GpVENXDaMx_4zzuif4tETg7QaSgyT4hqP9ULpjmQTSrp2ICuCl5z60l54udMYEu4gc8Tgq4Dx26bDN5uzor3P_CZiMO_vAeJnsM0eTJoQRRb2ybw8lHZY04HJsNB42GhoJpm_qNQLxIF8pLgYzGKYia7gCg834QXCLl?purpose=fullsize"
  },
  warden: {
    title: "Warden Portal",
    subtitle: "Track rooms and resolve hostel complaints",
    image:
      "https://images.openai.com/static-rsc-4/usCvt0EbVrhJJ_-cCUvM1cS2IDU7MwRzNr3MrXAK9kkoCpeexDt8XYRRoc1rlthvJj0z6QsCJw29WRO2dPbKnsrz_8Qn74VL4psGjzHDMm5Kjsv03zeKjdWHJ_OFCX9_eFZEF2x7Vnat2M7QAgzPOBoJsRgwCd3rOCKohI5DonL5ulUjKvAZkXtrlNqdt4FC?purpose=fullsize"
  },
  student: {
    title: "Student Portal",
    subtitle: "View fee status, room details and raise complaints",
    image:
      "https://futuristarchitecture.com/wp-content/uploads/2019/02/SIMPLE-Hostel-1.jpg"
  }
};

const roleTabs = {
  admin: ["AdminDashboard", "AdminStats", "ManageFees", "ManageRooms", "ManageStudents"],
  warden: ["WardenDashboard", "ViewComplaints"],
  student: ["StudentDashboard", "StudentFees", "StudentComplaints"]
};

async function api(path, options = {}, token = "") {
  const res = await fetch(`${API_BASE}${path}`, {
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {})
    },
    ...options
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.message || "Request failed");
  return data;
}

function App() {
  const [portal, setPortal] = useState("admin");
  const [authMode, setAuthMode] = useState("login");
  const [token, setToken] = useState(localStorage.getItem("hms_token") || "");
  const [user, setUser] = useState(null);
  const [tab, setTab] = useState("Dashboard");
  const [message, setMessage] = useState("");

  const [students, setStudents] = useState([]);
  const [rooms, setRooms] = useState([]);
  const [fees, setFees] = useState([]);
  const [complaints, setComplaints] = useState([]);
  const [report, setReport] = useState(null);

  const [loginForm, setLoginForm] = useState({ identifier: "", password: "" });
  const [registerForm, setRegisterForm] = useState({
    name: "",
    email: "",
    phone: "",
    roleId: "",
    block: "",
    password: "",
    confirmPassword: ""
  });
  const [studentForm, setStudentForm] = useState({
    name: "",
    email: "",
    phone: "",
    course: "",
    year: "",
    guardian: "",
    block: ""
  });
  const [feeForm, setFeeForm] = useState({
    studentId: "",
    amount: "",
    mode: "UPI",
    transactionId: ""
  });
  const [complaintForm, setComplaintForm] = useState({ title: "", description: "" });
  const [allocationForm, setAllocationForm] = useState({ studentId: "", roomNo: "" });

  const activeTabs = user ? roleTabs[user.role] : roleTabs[portal];

  useEffect(() => {
    if (!token) return;
    api("/auth/me", {}, token)
      .then((res) => {
        setUser(res.user);
      })
      .catch(() => {
        localStorage.removeItem("hms_token");
        setToken("");
      });
  }, [token]);

  useEffect(() => {
    if (!user) return;
    const firstTab = roleTabs[user.role]?.[0];
    if (firstTab) setTab(firstTab);
  }, [user]);

  const loadData = async () => {
    if (!token || !user) return;
    try {
      if (user.role === "admin") {
        const [s, r, f, c, rep] = await Promise.all([
          api("/students", {}, token),
          api("/rooms", {}, token),
          api("/fees", {}, token),
          api("/complaints", {}, token),
          api("/reports/summary", {}, token)
        ]);
        setStudents(s);
        setRooms(r);
        setFees(f);
        setComplaints(c);
        setReport(rep);
      }
      if (user.role === "warden") {
        const [r, c, rep] = await Promise.all([
          api("/rooms", {}, token),
          api("/complaints", {}, token),
          api("/reports/summary", {}, token)
        ]);
        setRooms(r);
        setComplaints(c);
        setReport(rep);
        try {
          const s = await api("/students", {}, token);
          setStudents(s);
        } catch (err) {
          if (!/access denied/i.test(err.message || "")) {
            setMessage(err.message);
          }
        }
      }
      if (user.role === "student") {
        const [f, c] = await Promise.all([api("/fees", {}, token), api("/complaints", {}, token)]);
        setFees(f);
        setComplaints(c);
      }
    } catch (err) {
      setMessage(err.message);
    }
  };

  useEffect(() => {
    loadData();
  }, [token, user]);

  const roleIdHint = useMemo(() => {
    if (portal === "admin") return "ADM001";
    if (portal === "warden") return "WRD001";
    return "STD0001";
  }, [portal]);

  const doLogin = async (e) => {
    e.preventDefault();
    setMessage("");
    try {
      const res = await api("/auth/login", {
        method: "POST",
        body: JSON.stringify({ portal, ...loginForm })
      });
      localStorage.setItem("hms_token", res.token);
      setToken(res.token);
      setUser(res.user);
      setTab(roleTabs[res.user.role][0]);
      setMessage("Login successful.");
    } catch (err) {
      setMessage(err.message);
    }
  };

  const doRegister = async (e) => {
    e.preventDefault();
    setMessage("");
    try {
      await api("/auth/register", {
        method: "POST",
        body: JSON.stringify({ portal, ...registerForm })
      });
      setMessage("Registration successful. Please login.");
      setAuthMode("login");
      setRegisterForm({
        name: "",
        email: "",
        phone: "",
        roleId: "",
        block: "",
        password: "",
        confirmPassword: ""
      });
    } catch (err) {
      setMessage(err.message);
    }
  };

  const logout = () => {
    localStorage.removeItem("hms_token");
    setToken("");
    setUser(null);
    setMessage("Logged out.");
  };

  const addStudent = async (e) => {
    e.preventDefault();
    try {
      await api("/students", { method: "POST", body: JSON.stringify(studentForm) }, token);
      setStudentForm({ name: "", email: "", phone: "", course: "", year: "", guardian: "", block: "" });
      setMessage("Student created.");
      loadData();
    } catch (err) {
      setMessage(err.message);
    }
  };

  const allocateRoom = async (e) => {
    e.preventDefault();
    try {
      await api("/rooms/allocate", { method: "POST", body: JSON.stringify(allocationForm) }, token);
      setAllocationForm({ studentId: "", roomNo: "" });
      setMessage("Room allocation updated.");
      loadData();
    } catch (err) {
      setMessage(err.message);
    }
  };

  const payFee = async (e) => {
    e.preventDefault();
    try {
      await api("/fees/pay", { method: "POST", body: JSON.stringify(feeForm) }, token);
      setFeeForm({ studentId: "", amount: "", mode: "UPI", transactionId: "" });
      setMessage("Payment recorded and receipt generated.");
      loadData();
    } catch (err) {
      setMessage(err.message);
    }
  };

  const addComplaint = async (e) => {
    e.preventDefault();
    try {
      await api("/complaints", { method: "POST", body: JSON.stringify(complaintForm) }, token);
      setComplaintForm({ title: "", description: "" });
      setMessage("Complaint submitted.");
      loadData();
    } catch (err) {
      setMessage(err.message);
    }
  };

  const updateComplaintStatus = async (id, status) => {
    try {
      await api(`/complaints/${id}/status`, { method: "PATCH", body: JSON.stringify({ status }) }, token);
      setMessage("Complaint status updated.");
      loadData();
    } catch (err) {
      setMessage(err.message);
    }
  };

  const exportData = async () => {
    try {
      const data = await api("/export", {}, token);
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `hms-export-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setMessage(err.message);
    }
  };

  if (!user) {
    return (
      <div className="auth-shell">
        <aside className="hero-panel">
          <img
            src={portalInfo[portal].image}
            alt="Hostel life"
            onError={(e) => {
              e.currentTarget.onerror = null;
              e.currentTarget.src = "/hero-hostel.svg";
            }}
          />
          <div className="overlay">
            <h1>Hostel Management System</h1>
          </div>
        </aside>
        <main className="auth-panel">
          <div className="portal-grid">
            {Object.keys(portalInfo).map((key) => (
              <button key={key} className={`portal-card ${portal === key ? "active" : ""}`} onClick={() => setPortal(key)}>
                <h3>{portalInfo[key].title}</h3>
                <p>{portalInfo[key].subtitle}</p>
              </button>
            ))}
          </div>
          <div className="tab-row">
            <button className={authMode === "login" ? "active" : ""} onClick={() => setAuthMode("login")}>Login</button>
            <button className={authMode === "register" ? "active" : ""} onClick={() => setAuthMode("register")}>Register</button>
          </div>
          {authMode === "login" ? (
            <form className="card form-grid" onSubmit={doLogin}>
              <h2>{portalInfo[portal].title} Login</h2>
              <input placeholder="Email / Phone / Role ID" value={loginForm.identifier} onChange={(e) => setLoginForm({ ...loginForm, identifier: e.target.value })} required />
              <input type="password" placeholder="Password" value={loginForm.password} onChange={(e) => setLoginForm({ ...loginForm, password: e.target.value })} required />
              <button className="primary">Sign In</button>
            </form>
          ) : (
            <form className="card form-grid" onSubmit={doRegister}>
              <h2>{portalInfo[portal].title} Registration</h2>
              <input placeholder="Full Name" value={registerForm.name} onChange={(e) => setRegisterForm({ ...registerForm, name: e.target.value })} required />
              <input type="email" placeholder="Email" value={registerForm.email} onChange={(e) => setRegisterForm({ ...registerForm, email: e.target.value })} required />
              <input placeholder="Phone (10 digits)" value={registerForm.phone} onChange={(e) => setRegisterForm({ ...registerForm, phone: e.target.value })} required />
              <input placeholder={`Role ID (${roleIdHint})`} value={registerForm.roleId} onChange={(e) => setRegisterForm({ ...registerForm, roleId: e.target.value })} required />
              <input placeholder="Hostel Block / Office" value={registerForm.block} onChange={(e) => setRegisterForm({ ...registerForm, block: e.target.value })} required />
              <input type="password" placeholder="Password" value={registerForm.password} onChange={(e) => setRegisterForm({ ...registerForm, password: e.target.value })} required />
              <input type="password" placeholder="Confirm Password" value={registerForm.confirmPassword} onChange={(e) => setRegisterForm({ ...registerForm, confirmPassword: e.target.value })} required />
              <button className="primary">Create Account</button>
            </form>
          )}
          {message ? <p className="message">{message}</p> : null}
          <p className="seed">
            Seed logins: admin@hms.com / admin123, warden@hms.com / warden123, student@hms.com / student123
          </p>
        </main>
      </div>
    );
  }

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <h2>HMS</h2>
        <p className="badge">{user.role.toUpperCase()}</p>
        {activeTabs.map((name) => (
          <button key={name} className={tab === name ? "active" : ""} onClick={() => setTab(name)}>
            {name}
          </button>
        ))}
        <button className="logout" onClick={logout}>Logout</button>
      </aside>
      <main className="content">
        <header className="topbar">
          <h1>{tab}</h1>
          <p>{user.name} ({user.roleId})</p>
        </header>
        {message ? <div className="message-banner">{message}</div> : null}

        {tab === "AdminDashboard" && user.role === "admin" && (
          <section className="card-grid">
            <article className="card metric"><h3>Students</h3><p>{report?.students ?? students.length}</p></article>
            <article className="card metric"><h3>Occupancy</h3><p>{report ? `${report.occupancyRate}%` : "-"}</p></article>
            <article className="card metric"><h3>Pending Complaints</h3><p>{report?.pendingComplaints ?? complaints.filter((c) => c.status !== "resolved").length}</p></article>
            <article className="card metric"><h3>Monthly Fees</h3><p>INR {report?.monthlyFeeCollection ?? fees.reduce((a, f) => a + Number(f.amount || 0), 0)}</p></article>
          </section>
        )}

        {tab === "ManageStudents" && user.role === "admin" && (
          <section className="split">
            <form className="card form-grid" onSubmit={addStudent}>
              <h3>Add Student</h3>
              {Object.keys(studentForm).map((k) => (
                <input key={k} placeholder={k[0].toUpperCase() + k.slice(1)} value={studentForm[k]} onChange={(e) => setStudentForm({ ...studentForm, [k]: e.target.value })} required={["name", "email", "phone"].includes(k)} />
              ))}
              <button className="primary">Save Student</button>
            </form>
            <div className="card table-wrap">
              <h3>Registered Students</h3>
              <table><thead><tr><th>ID</th><th>Name</th><th>Block</th><th>Room</th></tr></thead><tbody>{students.map((s) => <tr key={s.id}><td>{s.id}</td><td>{s.name}</td><td>{s.block}</td><td>{s.roomNo}</td></tr>)}</tbody></table>
            </div>
          </section>
        )}

        {tab === "ManageRooms" && user.role === "admin" && (
          <section className="split">
            <form className="card form-grid" onSubmit={allocateRoom}>
              <h3>Room Allocation</h3>
              <input placeholder="Student ID (e.g. STU0001)" value={allocationForm.studentId} onChange={(e) => setAllocationForm({ ...allocationForm, studentId: e.target.value })} required />
              <input placeholder="Room Number (e.g. A-102)" value={allocationForm.roomNo} onChange={(e) => setAllocationForm({ ...allocationForm, roomNo: e.target.value })} required />
              <button className="primary">Allocate / Change Room</button>
            </form>
            <div className="card table-wrap">
              <h3>Room Status</h3>
              <table><thead><tr><th>Room</th><th>Block</th><th>Capacity</th><th>Occupied</th></tr></thead><tbody>{rooms.map((r) => <tr key={r.roomNo}><td>{r.roomNo}</td><td>{r.block}</td><td>{r.capacity}</td><td>{r.occupancy}</td></tr>)}</tbody></table>
            </div>
          </section>
        )}

        {tab === "ManageFees" && user.role === "admin" && (
          <section className="split">
            <form className="card form-grid" onSubmit={payFee}>
              <h3>Fee Payment</h3>
              <input placeholder="Student ID" value={feeForm.studentId} onChange={(e) => setFeeForm({ ...feeForm, studentId: e.target.value })} required />
              <input type="number" placeholder="Amount" value={feeForm.amount} onChange={(e) => setFeeForm({ ...feeForm, amount: e.target.value })} required />
              <select value={feeForm.mode} onChange={(e) => setFeeForm({ ...feeForm, mode: e.target.value })}>
                <option>UPI</option><option>Card</option><option>NetBanking</option><option>Cash</option>
              </select>
              <input placeholder="Transaction ID (optional)" value={feeForm.transactionId} onChange={(e) => setFeeForm({ ...feeForm, transactionId: e.target.value })} />
              <button className="primary">Record Payment</button>
            </form>
            <div className="card table-wrap">
              <h3>Payment Records</h3>
              <table><thead><tr><th>Receipt</th><th>Student</th><th>Amount</th><th>Date</th></tr></thead><tbody>{fees.map((f) => <tr key={f.id}><td>{f.receiptId}</td><td>{f.studentId}</td><td>INR {f.amount}</td><td>{f.date}</td></tr>)}</tbody></table>
            </div>
          </section>
        )}

        {tab === "AdminStats" && user.role === "admin" && (
          <section className="split">
            <div className="card table-wrap">
              <h3>Complaint Tracker</h3>
              <table><thead><tr><th>ID</th><th>Student</th><th>Issue</th><th>Status</th></tr></thead><tbody>
                {complaints.map((c) => (
                  <tr key={c.id}>
                    <td>{c.id}</td><td>{c.studentId}</td><td>{c.title}</td>
                    <td>
                      <select value={c.status} onChange={(e) => updateComplaintStatus(c.id, e.target.value)}>
                        <option value="open">open</option>
                        <option value="in_progress">in_progress</option>
                        <option value="resolved">resolved</option>
                      </select>
                    </td>
                  </tr>
                ))}
              </tbody></table>
            </div>
            <article className="card form-grid">
              <h3>System Reports</h3>
              <p>Total Rooms: {report?.totalRooms}</p>
              <p>Occupied Beds: {report?.occupiedBeds} / {report?.totalCapacity}</p>
              <p>Occupancy Rate: {report?.occupancyRate}%</p>
              <p>Pending Complaints: {report?.pendingComplaints}</p>
              <button className="primary" onClick={exportData}>Export JSON</button>
            </article>
            <article className="card banner">
              <img src="/admin-side.svg" alt="Admin control panel overview" />
            </article>
          </section>
        )}

        {tab === "StudentDashboard" && user.role === "student" && (
          <section className="split">
            <article className="card form-grid">
              <h3>Student Dashboard</h3>
              <p>Total Payments: {fees.length}</p>
              <p>Total Paid: INR {fees.reduce((sum, fee) => sum + Number(fee.amount || 0), 0)}</p>
              <p>Complaints Raised: {complaints.length}</p>
              <p>Open Complaints: {complaints.filter((c) => c.status !== "resolved").length}</p>
            </article>
            <article className="card banner">
              <img src="https://images.unsplash.com/photo-1456324504439-367cee3b3c32?auto=format&fit=crop&w=1200&q=80" alt="Student dashboard" />
            </article>
          </section>
        )}

        {tab === "StudentFees" && user.role === "student" && (
          <section className="split">
            <form className="card form-grid" onSubmit={payFee}>
              <h3>Student Fee Payment</h3>
              <input type="number" placeholder="Amount" value={feeForm.amount} onChange={(e) => setFeeForm({ ...feeForm, amount: e.target.value })} required />
              <select value={feeForm.mode} onChange={(e) => setFeeForm({ ...feeForm, mode: e.target.value })}>
                <option>UPI</option><option>Card</option><option>NetBanking</option><option>Cash</option>
              </select>
              <input placeholder="Transaction ID (optional)" value={feeForm.transactionId} onChange={(e) => setFeeForm({ ...feeForm, transactionId: e.target.value })} />
              <button className="primary">Pay & Generate Receipt</button>
            </form>
            <div className="card table-wrap">
              <h3>Student Fees</h3>
              <table><thead><tr><th>Receipt</th><th>Amount</th><th>Mode</th><th>Date</th></tr></thead><tbody>{fees.map((f) => <tr key={f.id}><td>{f.receiptId}</td><td>INR {f.amount}</td><td>{f.mode}</td><td>{f.date}</td></tr>)}</tbody></table>
            </div>
          </section>
        )}

        {tab === "StudentComplaints" && user.role === "student" && (
          <section className="split">
            <form className="card form-grid" onSubmit={addComplaint}>
              <h3>Student Complaints</h3>
              <input placeholder="Complaint title" value={complaintForm.title} onChange={(e) => setComplaintForm({ ...complaintForm, title: e.target.value })} required />
              <textarea placeholder="Describe the issue" value={complaintForm.description} onChange={(e) => setComplaintForm({ ...complaintForm, description: e.target.value })} required />
              <button className="primary">Submit Complaint</button>
            </form>
            <div className="card table-wrap">
              <h3>Complaint History</h3>
              <table><thead><tr><th>ID</th><th>Issue</th><th>Status</th><th>Updated</th></tr></thead><tbody>{complaints.map((c) => <tr key={c.id}><td>{c.id}</td><td>{c.title}</td><td>{c.status}</td><td>{new Date(c.updatedAt).toLocaleDateString()}</td></tr>)}</tbody></table>
            </div>
          </section>
        )}

        {tab === "WardenDashboard" && user.role === "warden" && (
          <section className="split">
            <article className="card form-grid">
              <h3>Warden Dashboard</h3>
              <p>Total Rooms: {report?.totalRooms}</p>
              <p>Occupied Beds: {report?.occupiedBeds} / {report?.totalCapacity}</p>
              <p>Occupancy Rate: {report?.occupancyRate}%</p>
              <p>Pending Complaints: {report?.pendingComplaints}</p>
            </article>
            <div className="card table-wrap">
              <h3>Room Overview</h3>
              <table><thead><tr><th>Room</th><th>Block</th><th>Capacity</th><th>Occupied</th></tr></thead><tbody>{rooms.map((r) => <tr key={r.roomNo}><td>{r.roomNo}</td><td>{r.block}</td><td>{r.capacity}</td><td>{r.occupancy}</td></tr>)}</tbody></table>
              <h3 style={{ marginTop: "16px" }}>Students List</h3>
              <table><thead><tr><th>ID</th><th>Name</th><th>Block</th><th>Room</th></tr></thead><tbody>{students.map((s) => <tr key={s.id}><td>{s.id}</td><td>{s.name}</td><td>{s.block}</td><td>{s.roomNo}</td></tr>)}</tbody></table>
            </div>
          </section>
        )}

        {tab === "ViewComplaints" && user.role === "warden" && (
          <section className="card table-wrap">
            <h3>View Complaints</h3>
            <table><thead><tr><th>ID</th><th>Student</th><th>Issue</th><th>Status</th></tr></thead><tbody>
              {complaints.map((c) => (
                <tr key={c.id}>
                  <td>{c.id}</td><td>{c.studentId}</td><td>{c.title}</td>
                  <td>
                    <select value={c.status} onChange={(e) => updateComplaintStatus(c.id, e.target.value)}>
                      <option value="open">open</option>
                      <option value="in_progress">in_progress</option>
                      <option value="resolved">resolved</option>
                    </select>
                  </td>
                </tr>
              ))}
            </tbody></table>
          </section>
        )}
      </main>
    </div>
  );
}

ReactDOM.createRoot(document.getElementById("root")).render(<App />);
