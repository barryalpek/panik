import { useState, useEffect, useCallback } from "react";
import { supabase } from "./supabase";

const DEADLINE_TYPES = ["Exam", "Assignment", "Seminar", "Project", "Other"];
const TYPE_ICONS = { Exam: "✎", Assignment: "↑", Seminar: "◉", Project: "⬡", Other: "·" };

const UNI_COLORS = [
  { bg: "#2a2218", accent: "#c49060" },
  { bg: "#24202a", accent: "#b898c8" },
  { bg: "#1c2420", accent: "#8aad9a" },
  { bg: "#202428", accent: "#88a8b8" },
  { bg: "#2a2024", accent: "#c88898" },
  { bg: "#26261e", accent: "#a8a878" },
  { bg: "#201e28", accent: "#9898c0" },
  { bg: "#281e1e", accent: "#c09888" },
];

function getUniColor(uni, allUnis) {
  const names = allUnis.map((u) => u.name);
  const idx = names.indexOf(uni);
  return UNI_COLORS[(idx >= 0 ? idx : 0) % UNI_COLORS.length];
}

function daysUntil(dateStr) {
  const now = new Date();
  now.setHours(0, 0, 0, 0);
  const d = new Date(dateStr);
  d.setHours(0, 0, 0, 0);
  return Math.ceil((d - now) / 86400000);
}

function formatDate(dateStr) {
  const d = new Date(dateStr);
  const yy = String(d.getFullYear()).slice(2);
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  return `${yy}${mm}${dd}`;
}

function urgencyLabel(days) {
  if (days < 0) return { text: `${Math.abs(days)}d ago`, cls: "urgency-past" };
  if (days === 0) return { text: "TODAY", cls: "urgency-today" };
  if (days === 1) return { text: "TOMORROW", cls: "urgency-tomorrow" };
  if (days <= 3) return { text: `${days} days`, cls: "urgency-soon" };
  if (days <= 7) return { text: `${days} days`, cls: "urgency-week" };
  if (days <= 14) return { text: `${days} days`, cls: "urgency-two-weeks" };
  return { text: `${days}d`, cls: "urgency-later" };
}

function generateICS(deadlines, courseMap) {
  const pad = (n) => String(n).padStart(2, "0");
  const now = new Date();
  const stamp = `${now.getUTCFullYear()}${pad(now.getUTCMonth() + 1)}${pad(now.getUTCDate())}T${pad(now.getUTCHours())}${pad(now.getUTCMinutes())}${pad(now.getUTCSeconds())}Z`;
  const lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Panik//Student//EN", "CALSCALE:GREGORIAN"];
  deadlines.filter((d) => !d.done).forEach((d) => {
    const dateStr = d.due_date.replace(/-/g, "");
    const course = courseMap[d.course_id];
    const uni = course ? course._uniName : "";
    const summary = `${d.title}${course ? ` — ${course.name}` : ""}`;
    const desc = `${d.type}${uni ? ` · ${uni}` : ""}`;
    lines.push("BEGIN:VEVENT", `UID:${d.id}@panik`, `DTSTAMP:${stamp}`, `DTSTART;VALUE=DATE:${dateStr}`, `SUMMARY:${summary}`, `DESCRIPTION:${desc}`, "END:VEVENT");
  });
  lines.push("END:VCALENDAR");
  return lines.join("\r\n");
}

function downloadICS(ics) {
  const blob = new Blob([ics], { type: "text/calendar;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `panik-${new Date().toISOString().slice(0, 10)}.ics`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function Modal({ open, onClose, title, children }) {
  if (!open) return null;
  return (
    <div className="overlay" style={S.overlay} onClick={onClose}>
      <div className="modal-panel" style={S.modal} onClick={(e) => e.stopPropagation()}>
        <div style={S.modalHeader}>
          <span style={S.modalTitle}>{title}</span>
          <button onClick={onClose} style={S.modalClose}>✕</button>
        </div>
        {children}
      </div>
    </div>
  );
}

export default function App({ session }) {
  const userId = session.user.id;

  const [unis, setUnis] = useState([]);
  const [courses, setCourses] = useState([]);
  const [deadlines, setDeadlines] = useState([]);
  const [view, setView] = useState("deadlines");
  const [loaded, setLoaded] = useState(false);

  const [showAddCourse, setShowAddCourse] = useState(false);
  const [showAddDeadline, setShowAddDeadline] = useState(false);
  const [showAddUni, setShowAddUni] = useState(false);
  const [expandedCourse, setExpandedCourse] = useState(null);
  const [expandedUniMenu, setExpandedUniMenu] = useState(null);
  const [renamingUni, setRenamingUni] = useState(null);
  const [renameValue, setRenameValue] = useState("");
  const [confirmDeleteCourse, setConfirmDeleteCourse] = useState(null);
  const [confirmDeleteUni, setConfirmDeleteUni] = useState(null);
  const [editingDeadline, setEditingDeadline] = useState(null);
  const [editingCourse, setEditingCourse] = useState(null);

  const [cName, setCName] = useState("");
  const [cUniId, setCUniId] = useState("");
  const [cLink, setCLink] = useState("");
  const [newUniName, setNewUniName] = useState("");

  const [dTitle, setDTitle] = useState("");
  const [dDate, setDDate] = useState("");
  const [dType, setDType] = useState("Assignment");
  const [dCourse, setDCourse] = useState("");

  // --- Load data ---
  useEffect(() => {
    (async () => {
      const [uRes, cRes, dRes] = await Promise.all([
        supabase.from("universities").select("*").order("created_at"),
        supabase.from("courses").select("*").order("created_at"),
        supabase.from("deadlines").select("*").order("due_date"),
      ]);
      setUnis(uRes.data || []);
      setCourses(cRes.data || []);
      setDeadlines(dRes.data || []);
      setLoaded(true);
    })();
  }, []);

  // --- Uni helpers ---
  const uniMap = {};
  unis.forEach((u) => { uniMap[u.id] = u; });

  // Build courseMap with _uniName attached
  const courseMap = {};
  courses.forEach((c) => {
    const uni = uniMap[c.university_id];
    courseMap[c.id] = { ...c, _uniName: uni ? uni.name : "" };
  });

  const coursesByUni = {};
  unis.forEach((u) => { coursesByUni[u.id] = []; });
  courses.forEach((c) => {
    if (!coursesByUni[c.university_id]) coursesByUni[c.university_id] = [];
    coursesByUni[c.university_id].push(c);
  });

  // --- University CRUD ---
  const addUni = async () => {
    const name = newUniName.trim();
    if (!name || unis.some((u) => u.name === name)) return;
    const { data, error } = await supabase.from("universities").insert({ user_id: userId, name }).select().single();
    if (data) { setUnis([...unis, data]); setCUniId(data.id); }
    setNewUniName("");
    setShowAddUni(false);
  };

  const renameUni = async (uniId) => {
    const newName = renameValue.trim();
    const old = unis.find((u) => u.id === uniId);
    if (!newName || !old || newName === old.name || unis.some((u) => u.name === newName)) { setRenamingUni(null); return; }
    await supabase.from("universities").update({ name: newName }).eq("id", uniId);
    setUnis(unis.map((u) => u.id === uniId ? { ...u, name: newName } : u));
    setRenamingUni(null);
    setRenameValue("");
  };

  const deleteUni = async (uniId) => {
    const courseIds = courses.filter((c) => c.university_id === uniId).map((c) => c.id);
    await supabase.from("universities").delete().eq("id", uniId);
    setUnis(unis.filter((u) => u.id !== uniId));
    setCourses(courses.filter((c) => c.university_id !== uniId));
    setDeadlines(deadlines.filter((d) => !courseIds.includes(d.course_id)));
    setConfirmDeleteUni(null);
    setExpandedUniMenu(null);
  };

  // --- Course CRUD ---
  const courseFormValid = cName.trim().length > 0 && cUniId.length > 0;

  const addCourse = async () => {
    if (!courseFormValid) return;
    const { data } = await supabase.from("courses").insert({ user_id: userId, university_id: cUniId, name: cName.trim(), notebook_link: cLink.trim() || null }).select().single();
    if (data) setCourses([...courses, data]);
    setCName(""); setCUniId(""); setCLink("");
    setShowAddCourse(false);
  };

  const updateCourse = async () => {
    if (!editingCourse || !courseFormValid) return;
    await supabase.from("courses").update({ name: cName.trim(), university_id: cUniId, notebook_link: cLink.trim() || null }).eq("id", editingCourse.id);
    setCourses(courses.map((c) => c.id === editingCourse.id ? { ...c, name: cName.trim(), university_id: cUniId, notebook_link: cLink.trim() || null } : c));
    setCName(""); setCUniId(""); setCLink("");
    setEditingCourse(null);
    setShowAddCourse(false);
  };

  const deleteCourse = async (id) => {
    await supabase.from("courses").delete().eq("id", id);
    setCourses(courses.filter((c) => c.id !== id));
    setDeadlines(deadlines.filter((d) => d.course_id !== id));
    setExpandedCourse(null);
    setConfirmDeleteCourse(null);
  };

  // --- Deadline CRUD ---
  const deadlineFormValid = dTitle.trim().length > 0 && dDate.length > 0 && dCourse.length > 0;

  const addDeadline = async () => {
    if (!deadlineFormValid) return;
    const { data } = await supabase.from("deadlines").insert({ user_id: userId, course_id: dCourse, title: dTitle.trim(), due_date: dDate, type: dType, done: false }).select().single();
    if (data) setDeadlines([...deadlines, data]);
    setDTitle(""); setDDate(""); setDType("Assignment"); setDCourse("");
    setShowAddDeadline(false);
  };

  const updateDeadline = async () => {
    if (!editingDeadline || !deadlineFormValid) return;
    await supabase.from("deadlines").update({ title: dTitle.trim(), due_date: dDate, type: dType, course_id: dCourse }).eq("id", editingDeadline.id);
    setDeadlines(deadlines.map((dl) => dl.id === editingDeadline.id ? { ...dl, title: dTitle.trim(), due_date: dDate, type: dType, course_id: dCourse } : dl));
    setDTitle(""); setDDate(""); setDType("Assignment"); setDCourse("");
    setEditingDeadline(null);
    setShowAddDeadline(false);
  };

  const toggleDone = async (id) => {
    const dl = deadlines.find((d) => d.id === id);
    if (!dl) return;
    await supabase.from("deadlines").update({ done: !dl.done }).eq("id", id);
    setDeadlines(deadlines.map((d) => d.id === id ? { ...d, done: !d.done } : d));
  };

  const deleteDeadline = async (id) => {
    await supabase.from("deadlines").delete().eq("id", id);
    setDeadlines(deadlines.filter((d) => d.id !== id));
  };

  // --- Sorting ---
  const sortedDeadlines = [...deadlines].sort((a, b) => {
    if (a.done !== b.done) return a.done ? 1 : -1;
    return new Date(a.due_date) - new Date(b.due_date);
  });

  // --- UI helpers ---
  const openEditDeadline = (dl) => {
    setEditingDeadline(dl);
    setDTitle(dl.title); setDDate(dl.due_date); setDType(dl.type); setDCourse(dl.course_id);
    setShowAddDeadline(true);
  };

  const openEditCourse = (c) => {
    setEditingCourse(c);
    setCName(c.name); setCUniId(c.university_id); setCLink(c.notebook_link || "");
    setShowAddCourse(true);
  };

  const openNewDeadline = (preselectedCourseId) => {
    setEditingDeadline(null);
    setDTitle(""); setDDate(""); setDType("Assignment");
    setDCourse(preselectedCourseId || (courses.length === 1 ? courses[0].id : ""));
    setShowAddDeadline(true);
  };

  const openNewCourse = () => {
    setEditingCourse(null);
    setCName(""); setCUniId(""); setCLink("");
    setShowAddCourse(true);
  };

  const handleExport = () => {
    if (deadlines.filter((d) => !d.done).length === 0) return;
    downloadICS(generateICS(deadlines, courseMap));
  };

  const handleLogout = async () => {
    await supabase.auth.signOut();
  };

  if (!loaded) return <div style={S.loading}><div className="spinner" /></div>;

  const activeCount = deadlines.filter((d) => !d.done).length;
  const nextDeadline = sortedDeadlines.find((d) => !d.done);
  const hasCourses = courses.length > 0;

  return (
    <div style={S.root}>
      {/* Header */}
      <header className="app-header" style={S.header}>
        <div style={S.headerTop}>
          <h1 style={S.logo}>panik<span style={S.logoDot}>.</span></h1>
          <div style={S.headerRight}>
            <span style={S.headerCount}>{activeCount > 0 ? `${activeCount} active` : "0 active"}</span>
            <button
              style={{ ...S.exportBtn, opacity: activeCount > 0 ? 1 : 0.3, cursor: activeCount > 0 ? "pointer" : "not-allowed" }}
              onClick={handleExport}
              title="Export to .ics"
              disabled={activeCount === 0}
            >↗</button>
            <button style={S.logoutBtn} onClick={handleLogout} title="Log out">⏻</button>
          </div>
        </div>
        {nextDeadline && (() => {
          const days = daysUntil(nextDeadline.due_date);
          const u = urgencyLabel(days);
          return (
            <div style={S.nextUp} className="fade-in">
              <span style={S.nextUpLabel}>NEXT UP →</span>
              <span style={S.nextUpTitle}>{nextDeadline.title}</span>
              <span className={u.cls} style={S.nextUpDays}>{u.text}</span>
            </div>
          );
        })()}
      </header>

      {/* Tabs */}
      <nav style={S.tabs}>
        <button style={{ ...S.tab, ...(view === "deadlines" ? S.tabActive : {}) }} onClick={() => setView("deadlines")}>Deadlines</button>
        <button style={{ ...S.tab, ...(view === "courses" ? S.tabActive : {}) }} onClick={() => setView("courses")}>Courses</button>
      </nav>

      {/* Content */}
      <main style={S.main}>
        {view === "deadlines" && (
          <div>
            {sortedDeadlines.length === 0 && (
              <div style={S.empty} className="fade-in">
                <div style={S.emptyIcon}>◇</div>
                <p style={S.emptyText}>No deadlines yet.</p>
                <p style={S.emptyHint}>{hasCourses ? "Tap ⏰ to add one." : "Add a course first."}</p>
              </div>
            )}
            {sortedDeadlines.map((dl, idx) => {
              const course = courseMap[dl.course_id];
              const uniName = course ? course._uniName : "";
              const days = daysUntil(dl.due_date);
              const u = urgencyLabel(days);
              const colors = course ? getUniColor(uniName, unis) : UNI_COLORS[0];
              return (
                <div key={dl.id} className="deadline-card list-item" style={{ ...S.deadlineCard, opacity: dl.done ? 0.35 : 1, borderLeftColor: colors.accent, animationDelay: `${idx * 25}ms` }}>
                  <button className="check-btn" style={{ ...S.checkbox, background: dl.done ? colors.accent : "transparent", borderColor: dl.done ? colors.accent : "var(--border-bright)" }} onClick={() => toggleDone(dl.id)}>
                    {dl.done && <span className="check-mark" style={{ color: "#111", fontSize: 11, fontWeight: 800 }}>✓</span>}
                  </button>
                  <div style={S.deadlineBody} onClick={() => openEditDeadline(dl)}>
                    <div style={S.deadlineTop}>
                      <span style={{ ...S.deadlineType, color: colors.accent }}>{TYPE_ICONS[dl.type]} {dl.type}</span>
                      <span className={u.cls} style={S.deadlineDays}>{u.text}</span>
                    </div>
                    <div style={{ ...S.deadlineTitle, textDecoration: dl.done ? "line-through" : "none" }}>{dl.title}</div>
                    <div style={S.deadlineMeta}>
                      <span>{course?.name || "—"}</span>
                      <span style={S.deadlineDate}>{formatDate(dl.due_date)}</span>
                    </div>
                  </div>
                  <button className="del-btn" style={S.deleteBtn} onClick={() => deleteDeadline(dl.id)}>✕</button>
                </div>
              );
            })}
          </div>
        )}

        {view === "courses" && (
          <div>
            {unis.length === 0 && (
              <div style={S.empty} className="fade-in">
                <div style={S.emptyIcon}>◈</div>
                <p style={S.emptyText}>No universities yet.</p>
                <p style={S.emptyHint}>Add a university to get started.</p>
                <button style={S.emptyAction} onClick={() => setShowAddUni(true)}>+ Add University</button>
              </div>
            )}
            {unis.length > 0 && courses.length === 0 && (
              <div style={S.emptyInline} className="fade-in">
                <p style={S.emptyHint}>No courses yet. Tap + to add one.</p>
              </div>
            )}
            {unis.map((uni, idx) => {
              const uniCourses = coursesByUni[uni.id] || [];
              const colors = getUniColor(uni.name, unis);
              const isMenuOpen = expandedUniMenu === uni.id;
              const isRenaming = renamingUni === uni.id;
              return (
                <div key={uni.id} className="list-item" style={{ ...S.uniGroup, animationDelay: `${idx * 40}ms` }}>
                  <div style={{ ...S.uniHeader, background: colors.bg }} onClick={() => { if (!isRenaming) setExpandedUniMenu(isMenuOpen ? null : uni.id); }}>
                    {isRenaming ? (
                      <input
                        autoFocus
                        style={{ ...S.uniRenameInput, color: colors.accent, borderColor: colors.accent }}
                        value={renameValue}
                        onChange={(e) => setRenameValue(e.target.value)}
                        onClick={(e) => e.stopPropagation()}
                        onKeyDown={(e) => { if (e.key === "Enter") renameUni(uni.id); if (e.key === "Escape") setRenamingUni(null); }}
                        onBlur={() => renameUni(uni.id)}
                      />
                    ) : (
                      <span style={{ ...S.uniName, color: colors.accent }}>{uni.name}</span>
                    )}
                    <div style={S.uniHeaderRight}>
                      <span style={{ ...S.uniCount, color: colors.accent }}>{uniCourses.length} {uniCourses.length === 1 ? "course" : "courses"}</span>
                      <span style={{ ...S.uniMenuDots, color: colors.accent, opacity: isMenuOpen ? 1 : 0.5 }}>⋯</span>
                    </div>
                  </div>
                  {isMenuOpen && !isRenaming && (
                    <div style={{ ...S.uniMenu, background: colors.bg, borderColor: "var(--border)" }} className="slide-down">
                      <button style={{ ...S.uniMenuBtn, color: colors.accent }} onClick={(e) => { e.stopPropagation(); setRenamingUni(uni.id); setRenameValue(uni.name); setExpandedUniMenu(null); }}>Rename</button>
                      <button style={{ ...S.uniMenuBtn, color: "#d07878" }} onClick={(e) => {
                        e.stopPropagation();
                        if (confirmDeleteUni === uni.id) { deleteUni(uni.id); }
                        else { setConfirmDeleteUni(uni.id); setTimeout(() => setConfirmDeleteUni((p) => p === uni.id ? null : p), 3000); }
                      }}>
                        {confirmDeleteUni === uni.id ? `Tap again — removes ${uniCourses.length} course${uniCourses.length === 1 ? "" : "s"}` : "Delete"}
                      </button>
                    </div>
                  )}
                  {uniCourses.length === 0 ? (
                    <div style={S.uniEmpty}><span style={S.uniEmptyText}>No courses under this university yet.</span></div>
                  ) : uniCourses.map((c) => {
                    const cDeadlines = deadlines.filter((d) => d.course_id === c.id && !d.done).sort((a, b) => new Date(a.due_date) - new Date(b.due_date));
                    const isExpanded = expandedCourse === c.id;
                    const isConfirming = confirmDeleteCourse === c.id;
                    return (
                      <div key={c.id} className="course-card" style={{ ...S.courseCard, borderLeftColor: colors.accent }}>
                        <div style={S.courseHeader} onClick={() => setExpandedCourse(isExpanded ? null : c.id)}>
                          <div>
                            <div style={S.courseName}>{c.name}</div>
                            <div style={S.courseMeta}>
                              {cDeadlines.length > 0 ? `${cDeadlines.length} deadline${cDeadlines.length > 1 ? "s" : ""}` : <span style={{ opacity: 0.4 }}>No active deadlines</span>}
                            </div>
                          </div>
                          <div style={S.courseActions}>
                            {c.notebook_link && <a href={c.notebook_link} target="_blank" rel="noopener noreferrer" style={S.nbLink} onClick={(e) => e.stopPropagation()} title="NotebookLM">📓</a>}
                            <span style={{ ...S.expandArrow, transform: isExpanded ? "rotate(180deg)" : "rotate(0)" }}>▾</span>
                          </div>
                        </div>
                        {isExpanded && (
                          <div style={S.courseExpanded} className="slide-down">
                            {cDeadlines.length === 0 && <p style={S.courseEmptyHint}>No active deadlines for this course.</p>}
                            {cDeadlines.map((dl) => {
                              const days = daysUntil(dl.due_date);
                              const u = urgencyLabel(days);
                              return (
                                <div key={dl.id} style={S.miniDeadline}>
                                  <button className="check-btn" style={{ ...S.miniCheck, borderColor: colors.accent, background: dl.done ? colors.accent : "transparent" }} onClick={() => toggleDone(dl.id)}>{dl.done && "✓"}</button>
                                  <div style={S.miniBody} onClick={() => openEditDeadline(dl)}>
                                    <span style={S.miniTitle}>{dl.title}</span>
                                    <span style={S.miniMeta}>{TYPE_ICONS[dl.type]} {dl.type} · {formatDate(dl.due_date)}</span>
                                  </div>
                                  <span className={u.cls} style={S.miniDays}>{u.text}</span>
                                </div>
                              );
                            })}
                            <div style={S.courseFooter}>
                              <button style={{ ...S.courseFooterBtn, color: colors.accent }} onClick={() => openNewDeadline(c.id)}>+ Deadline</button>
                              <button style={{ ...S.courseFooterBtn, color: colors.accent }} onClick={() => openEditCourse(c)}>Edit</button>
                              <button style={{ ...S.courseFooterBtn, color: "#d07878", fontWeight: isConfirming ? 700 : 500 }} onClick={() => {
                                if (isConfirming) { deleteCourse(c.id); }
                                else { setConfirmDeleteCourse(c.id); setTimeout(() => setConfirmDeleteCourse((p) => p === c.id ? null : p), 3000); }
                              }}>
                                {isConfirming ? "Tap to confirm" : "Delete"}
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              );
            })}
            {unis.length > 0 && <button style={S.addUniBtn} onClick={() => setShowAddUni(true)}>+ Add University</button>}
          </div>
        )}
      </main>

      {/* FABs */}
      <div className="fab-group" style={S.fabGroup}>
        {hasCourses && (
          <button className="fab fab-secondary" style={S.fabSecondary} onClick={openNewCourse} title="Add course">
            <span style={S.fabSecIcon}>＋</span>
          </button>
        )}
        <button
          className="fab fab-primary"
          style={S.fab}
          onClick={() => hasCourses ? openNewDeadline(null) : (unis.length > 0 ? openNewCourse() : setShowAddUni(true))}
          title={hasCourses ? "Add deadline" : (unis.length > 0 ? "Add course" : "Add university")}
        >
          <span style={S.fabPlus}>{hasCourses ? "⏰" : "+"}</span>
        </button>
      </div>

      {/* University Modal */}
      <Modal open={showAddUni} onClose={() => { setShowAddUni(false); setNewUniName(""); }} title="New University">
        <div style={S.form}>
          <label style={S.label}>University name</label>
          <input style={S.input} value={newUniName} onChange={(e) => setNewUniName(e.target.value)} placeholder="e.g. KTH" autoFocus onKeyDown={(e) => { if (e.key === "Enter" && newUniName.trim()) addUni(); }} />
          <button style={{ ...S.submitBtn, ...(newUniName.trim() && !unis.some((u) => u.name === newUniName.trim()) ? {} : S.submitDisabled) }} onClick={addUni} disabled={!newUniName.trim() || unis.some((u) => u.name === newUniName.trim())}>
            {unis.some((u) => u.name === newUniName.trim()) ? "Already exists" : "Add University"}
          </button>
        </div>
      </Modal>

      {/* Course Modal */}
      <Modal open={showAddCourse} onClose={() => { setShowAddCourse(false); setEditingCourse(null); }} title={editingCourse ? "Edit Course" : "New Course"}>
        <div style={S.form}>
          <label style={S.label}>Course name</label>
          <input style={S.input} value={cName} onChange={(e) => setCName(e.target.value)} placeholder="e.g. Linear Algebra" autoFocus />
          <label style={S.label}>University</label>
          {unis.length === 0 ? (
            <div style={S.inlineNotice}>
              <span style={{ color: "var(--text-muted)", fontSize: 13 }}>Add a university first.</span>
              <button style={S.smallBtn} onClick={() => { setShowAddCourse(false); setShowAddUni(true); }}>+ Add</button>
            </div>
          ) : (
            <div style={S.chips}>
              {unis.map((u) => {
                const colors = getUniColor(u.name, unis);
                const active = cUniId === u.id;
                return <button key={u.id} style={{ ...S.chip, background: active ? colors.bg : "transparent", color: active ? colors.accent : "var(--text-muted)", borderColor: active ? colors.accent : "var(--border)" }} onClick={() => setCUniId(u.id)}>{u.name}</button>;
              })}
            </div>
          )}
          <label style={S.label}>NotebookLM link <span style={{ opacity: 0.35, textTransform: "none", fontWeight: 400 }}>(optional)</span></label>
          <input style={S.input} value={cLink} onChange={(e) => setCLink(e.target.value)} placeholder="https://notebooklm.google.com/..." />
          <button style={{ ...S.submitBtn, ...(courseFormValid ? {} : S.submitDisabled) }} onClick={editingCourse ? updateCourse : addCourse} disabled={!courseFormValid}>
            {editingCourse ? "Save Changes" : "Add Course"}
          </button>
        </div>
      </Modal>

      {/* Deadline Modal */}
      <Modal open={showAddDeadline} onClose={() => { setShowAddDeadline(false); setEditingDeadline(null); }} title={editingDeadline ? "Edit Deadline" : "New Deadline"}>
        <div style={S.form}>
          <label style={S.label}>Course</label>
          <select style={S.input} value={dCourse} onChange={(e) => setDCourse(e.target.value)}>
            <option value="">Select course...</option>
            {courses.map((c) => {
              const uni = uniMap[c.university_id];
              return <option key={c.id} value={c.id}>{c.name} — {uni ? uni.name : ""}</option>;
            })}
          </select>
          <label style={S.label}>Title</label>
          <input style={S.input} value={dTitle} onChange={(e) => setDTitle(e.target.value)} placeholder="e.g. Assignment 3" />
          <label style={S.label}>Type</label>
          <div style={S.chips}>
            {DEADLINE_TYPES.map((t) => (
              <button key={t} style={{ ...S.chip, background: dType === t ? "var(--text-primary)" : "transparent", color: dType === t ? "var(--bg)" : "var(--text-muted)", borderColor: dType === t ? "var(--text-primary)" : "var(--border)" }} onClick={() => setDType(t)}>{TYPE_ICONS[t]} {t}</button>
            ))}
          </div>
          <label style={S.label}>Due date</label>
          <input style={S.input} type="date" value={dDate} onChange={(e) => setDDate(e.target.value)} />
          <button style={{ ...S.submitBtn, ...(deadlineFormValid ? {} : S.submitDisabled) }} onClick={editingDeadline ? updateDeadline : addDeadline} disabled={!deadlineFormValid}>
            {editingDeadline ? "Save Changes" : "Add Deadline"}
          </button>
        </div>
      </Modal>
    </div>
  );
}

const S = {
  root: { fontFamily: "var(--font)", background: "var(--bg)", color: "var(--text-primary)", minHeight: "100vh", maxWidth: 520, margin: "0 auto", paddingBottom: 110, position: "relative" },
  loading: { display: "flex", justifyContent: "center", alignItems: "center", height: "100vh", background: "var(--bg)" },

  header: { padding: "28px 20px 18px", borderBottom: "1px solid var(--border)" },
  headerTop: { display: "flex", justifyContent: "space-between", alignItems: "center" },
  logo: { fontFamily: "var(--mono)", fontSize: 22, fontWeight: 600, letterSpacing: "-0.5px", color: "var(--text-primary)" },
  logoDot: { color: "var(--accent)", fontWeight: 700 },
  headerRight: { display: "flex", alignItems: "center", gap: 10 },
  headerCount: { fontFamily: "var(--mono)", fontSize: 12, color: "var(--text-muted)" },
  exportBtn: { width: 28, height: 28, borderRadius: 7, border: "1px solid var(--border)", background: "transparent", color: "var(--accent)", fontSize: 15, fontWeight: 600, display: "flex", alignItems: "center", justifyContent: "center", padding: 0 },
  logoutBtn: { width: 28, height: 28, borderRadius: 7, border: "1px solid var(--border)", background: "transparent", color: "var(--text-muted)", fontSize: 14, display: "flex", alignItems: "center", justifyContent: "center", padding: 0, cursor: "pointer" },

  nextUp: { marginTop: 12, display: "flex", alignItems: "center", gap: 8, fontSize: 13, flexWrap: "wrap" },
  nextUpLabel: { fontFamily: "var(--mono)", color: "var(--text-muted)", fontSize: 10, letterSpacing: "1px" },
  nextUpTitle: { color: "var(--text-secondary)", fontWeight: 500 },
  nextUpDays: { fontFamily: "var(--mono)", fontSize: 12, marginLeft: "auto" },

  tabs: { display: "flex", borderBottom: "1px solid var(--border)", padding: "0 20px" },
  tab: { flex: 1, padding: "12px 0", background: "none", border: "none", borderBottom: "2px solid transparent", color: "var(--text-muted)", fontSize: 14, fontFamily: "var(--font)", fontWeight: 500, cursor: "pointer" },
  tabActive: { color: "var(--text-primary)", borderBottomColor: "var(--accent)" },

  main: { padding: "10px 14px" },

  empty: { textAlign: "center", padding: "60px 20px" },
  emptyInline: { textAlign: "center", padding: "20px" },
  emptyIcon: { fontSize: 34, color: "var(--border-bright)", marginBottom: 12 },
  emptyText: { fontSize: 15, color: "var(--text-muted)" },
  emptyHint: { fontSize: 13, color: "var(--text-muted)", opacity: 0.55, marginTop: 4 },
  emptyAction: { marginTop: 18, padding: "10px 18px", borderRadius: 9, border: "1px solid var(--accent)", background: "transparent", color: "var(--accent)", fontSize: 14, fontWeight: 500, fontFamily: "var(--font)", cursor: "pointer" },

  deadlineCard: { display: "flex", alignItems: "flex-start", gap: 12, padding: "13px 12px 13px 15px", marginBottom: 3, background: "var(--bg-card)", borderRadius: "var(--radius)", borderLeft: "3px solid" },
  checkbox: { width: 21, height: 21, borderRadius: 5, border: "2px solid", cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0, marginTop: 2 },
  deadlineBody: { flex: 1, cursor: "pointer", minWidth: 0 },
  deadlineTop: { display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 3 },
  deadlineType: { fontFamily: "var(--mono)", fontSize: 10, fontWeight: 600, textTransform: "uppercase", letterSpacing: "0.5px" },
  deadlineDays: { fontFamily: "var(--mono)", fontSize: 11 },
  deadlineTitle: { fontSize: 15, fontWeight: 500, marginBottom: 4, lineHeight: 1.3 },
  deadlineMeta: { display: "flex", justifyContent: "space-between", fontSize: 12, color: "var(--text-muted)" },
  deadlineDate: { fontFamily: "var(--mono)", fontSize: 11, letterSpacing: "0.5px" },
  deleteBtn: { background: "none", border: "none", color: "var(--text-muted)", fontSize: 12, cursor: "pointer", opacity: 0.25, padding: "2px 6px" },

  uniGroup: { marginBottom: 14, borderRadius: "var(--radius)", overflow: "hidden" },
  uniHeader: { padding: "10px 16px", display: "flex", justifyContent: "space-between", alignItems: "center", cursor: "pointer" },
  uniName: { fontFamily: "var(--mono)", fontSize: 13, fontWeight: 600, letterSpacing: "0.5px" },
  uniHeaderRight: { display: "flex", alignItems: "center", gap: 10 },
  uniCount: { fontSize: 11, opacity: 0.7 },
  uniMenuDots: { fontSize: 15, fontWeight: 700 },
  uniMenu: { display: "flex", gap: 16, padding: "8px 16px", borderTop: "1px solid" },
  uniMenuBtn: { background: "none", border: "none", fontSize: 13, fontFamily: "var(--font)", cursor: "pointer", fontWeight: 500, padding: "3px 0" },
  uniRenameInput: { background: "transparent", border: "1px dashed", borderRadius: 5, padding: "3px 8px", fontFamily: "var(--mono)", fontSize: 13, fontWeight: 600, letterSpacing: "0.5px", outline: "none", width: "60%" },
  uniEmpty: { padding: "10px 16px", background: "var(--bg-card)" },
  uniEmptyText: { fontSize: 12, color: "var(--text-muted)", opacity: 0.6 },

  courseCard: { background: "var(--bg-card)", borderLeft: "3px solid", marginBottom: 1, padding: "11px 16px" },
  courseHeader: { display: "flex", justifyContent: "space-between", alignItems: "center", cursor: "pointer" },
  courseName: { fontSize: 15, fontWeight: 500 },
  courseMeta: { fontSize: 12, color: "var(--text-muted)", marginTop: 2 },
  courseActions: { display: "flex", alignItems: "center", gap: 10 },
  nbLink: { fontSize: 16, textDecoration: "none", opacity: 0.6 },
  expandArrow: { fontSize: 14, color: "var(--text-muted)", transition: "transform .2s ease" },

  courseExpanded: { marginTop: 10, paddingTop: 10, borderTop: "1px solid var(--border)" },
  courseEmptyHint: { fontSize: 13, color: "var(--text-muted)", opacity: 0.4, padding: "4px 0 8px" },
  miniDeadline: { display: "flex", alignItems: "center", gap: 10, padding: "6px 0" },
  miniCheck: { width: 17, height: 17, borderRadius: 4, border: "2px solid", cursor: "pointer", fontSize: 10, color: "#111", display: "flex", alignItems: "center", justifyContent: "center", fontWeight: 700 },
  miniBody: { flex: 1, cursor: "pointer", minWidth: 0 },
  miniTitle: { fontSize: 14, display: "block" },
  miniMeta: { fontSize: 11, color: "var(--text-muted)", fontFamily: "var(--mono)" },
  miniDays: { fontFamily: "var(--mono)", fontSize: 11, whiteSpace: "nowrap" },
  courseFooter: { display: "flex", gap: 14, marginTop: 10, paddingTop: 8, borderTop: "1px solid var(--border)", flexWrap: "wrap" },
  courseFooterBtn: { background: "none", border: "none", fontSize: 13, fontFamily: "var(--font)", cursor: "pointer", fontWeight: 500, padding: "4px 0" },

  addUniBtn: { marginTop: 10, width: "100%", padding: "11px", borderRadius: 9, border: "1px dashed var(--border-bright)", background: "transparent", color: "var(--text-muted)", fontSize: 13, fontFamily: "var(--font)", cursor: "pointer", fontWeight: 500 },

  fabGroup: { position: "fixed", bottom: 24, right: 24, display: "flex", flexDirection: "column", gap: 10, alignItems: "center", zIndex: 50 },
  fab: { width: 54, height: 54, borderRadius: 14, background: "var(--accent)", border: "none", cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center", boxShadow: "0 4px 16px rgba(196,144,96,0.22)" },
  fabPlus: { fontSize: 24, color: "#1a1410", fontWeight: 500, lineHeight: 1 },
  fabSecondary: { width: 40, height: 40, borderRadius: 11, background: "var(--bg-card)", border: "1px solid var(--border-bright)", cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center", boxShadow: "none" },
  fabSecIcon: { fontSize: 20, color: "var(--text-secondary)", fontWeight: 300, lineHeight: 1 },

  overlay: { position: "fixed", inset: 0, background: "rgba(0,0,0,0.72)", backdropFilter: "blur(6px)", display: "flex", alignItems: "flex-end", justifyContent: "center", zIndex: 100, padding: 16 },
  modal: { background: "var(--bg-elevated)", borderRadius: "14px 14px 6px 6px", width: "100%", maxWidth: 460, maxHeight: "85vh", overflow: "auto", padding: 20, border: "1px solid var(--border)" },
  modalHeader: { display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 16 },
  modalTitle: { fontSize: 16, fontWeight: 600 },
  modalClose: { background: "none", border: "none", color: "var(--text-muted)", fontSize: 16, cursor: "pointer", padding: "4px 8px" },

  form: { display: "flex", flexDirection: "column", gap: 10 },
  label: { fontSize: 11, color: "var(--text-muted)", fontWeight: 600, textTransform: "uppercase", letterSpacing: "0.8px" },
  input: { padding: "10px 12px", borderRadius: 8, border: "1px solid var(--border)", background: "var(--bg)", color: "var(--text-primary)", fontSize: 14, outline: "none", boxSizing: "border-box", width: "100%", fontFamily: "var(--font)" },
  inlineNotice: { display: "flex", alignItems: "center", justifyContent: "space-between", padding: "10px 12px", background: "var(--bg)", border: "1px dashed var(--border-bright)", borderRadius: 8 },
  smallBtn: { padding: "4px 10px", borderRadius: 6, border: "1px solid var(--accent)", background: "transparent", color: "var(--accent)", fontSize: 12, fontFamily: "var(--font)", cursor: "pointer", fontWeight: 500 },
  chips: { display: "flex", gap: 6, flexWrap: "wrap" },
  chip: { padding: "5px 11px", borderRadius: 7, border: "1px solid", fontSize: 12, fontFamily: "var(--mono)", cursor: "pointer", fontWeight: 500 },
  submitBtn: { marginTop: 10, padding: "12px", borderRadius: 10, border: "none", background: "var(--accent)", color: "#1a1410", fontSize: 15, fontWeight: 600, fontFamily: "var(--font)", cursor: "pointer" },
  submitDisabled: { background: "var(--border)", color: "var(--text-muted)", cursor: "not-allowed", opacity: 0.45 },
};
