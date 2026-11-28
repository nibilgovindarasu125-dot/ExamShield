"""ExamShield – Flask backend. Run: python app.py  (SQLite; set DB_PATH / swap sqlite3 for MySQL later)."""
import os, io, json, sqlite3, secrets, hashlib, math
from datetime import datetime, timedelta
from functools import wraps
from flask import Flask, g, request, session, jsonify, redirect, render_template, send_file, url_for, abort
from werkzeug.security import generate_password_hash, check_password_hash
import qrcode

app = Flask(__name__)
app.secret_key = os.environ.get("SECRET_KEY", "change-me-in-production")
app.config.update(SESSION_COOKIE_HTTPONLY=True, SESSION_COOKIE_SAMESITE="Lax")
DB = os.environ.get("DB_PATH", "examshield.db")
GRACE = 15  # seconds of tolerance on server-side timer

SCHEMA = """
CREATE TABLE IF NOT EXISTS users(id INTEGER PRIMARY KEY, name TEXT, email TEXT UNIQUE, pw TEXT, role TEXT);
CREATE TABLE IF NOT EXISTS exams(id INTEGER PRIMARY KEY, teacher_id INT, title TEXT, instructions TEXT, duration INT,
  start TEXT, end TEXT, code TEXT UNIQUE, status TEXT DEFAULT 'draft', mode TEXT DEFAULT 'online',
  max_violations INT DEFAULT 3, restart_code TEXT, released INT DEFAULT 0);
CREATE TABLE IF NOT EXISTS questions(id INTEGER PRIMARY KEY, exam_id INT, type TEXT, text TEXT, options TEXT, answer TEXT, marks REAL);
CREATE TABLE IF NOT EXISTS attempts(id INTEGER PRIMARY KEY, exam_id INT, student_id INT, status TEXT DEFAULT 'in_progress',
  started TEXT, submitted TEXT, score REAL DEFAULT 0, violations INT DEFAULT 0, paused INT DEFAULT 0, paused_at TEXT, UNIQUE(exam_id, student_id));
CREATE TABLE IF NOT EXISTS answers(attempt_id INT, question_id INT, answer TEXT, PRIMARY KEY(attempt_id, question_id));
CREATE TABLE IF NOT EXISTS logs(id INTEGER PRIMARY KEY, attempt_id INT, event TEXT, ts TEXT);
"""

def db():
    if "db" not in g:
        g.db = sqlite3.connect(DB); g.db.row_factory = sqlite3.Row
    return g.db

@app.teardown_appcontext
def _close(_):
    d = g.pop("db", None)
    if d: d.close()

def q(sql, a=(), one=False):
    r = db().execute(sql, a).fetchall()
    return (dict(r[0]) if r else None) if one else [dict(x) for x in r]

def run(sql, a=()):
    c = db().execute(sql, a); db().commit(); return c.lastrowid

def now(): return datetime.now().isoformat(timespec="seconds")
def need(role):
    def deco(f):
        @wraps(f)
        def w(*a, **k):
            if session.get("role") != role:
                if request.path.startswith("/api"): return jsonify(error="Please log in again."), 401
                return redirect(url_for("auth", role=role))
            return f(*a, **k)
        return w
    return deco

# ---------- auth ----------
@app.route("/")
def home(): return redirect(url_for(session["role"]) if session.get("role") else url_for("auth", role="student"))

@app.route("/auth/<role>", methods=["GET", "POST"])
def auth(role):
    if role not in ("teacher", "student"): abort(404)
    err = None
    if request.method == "POST":
        f = request.form; email = f.get("email", "").strip().lower(); pw = f.get("password", "")
        if f.get("mode") == "register":
            if not f.get("name", "").strip() or "@" not in email or len(pw) < 6:
                err = "Enter your name, a valid email and a password of 6+ characters."
            elif q("SELECT 1 FROM users WHERE email=?", (email,), one=True): err = "That email is already registered."
            else:
                uid = run("INSERT INTO users(name,email,pw,role) VALUES(?,?,?,?)", (f["name"].strip(), email, generate_password_hash(pw), role))
                session.update(uid=uid, role=role, name=f["name"].strip()); return redirect(session.pop("next", None) or url_for(role))
        else:
            u = q("SELECT * FROM users WHERE email=? AND role=?", (email, role), one=True)
            if u and check_password_hash(u["pw"], pw):
                session.update(uid=u["id"], role=role, name=u["name"]); return redirect(session.pop("next", None) or url_for(role))
            err = "Email or password is incorrect."
    return render_template("auth.html", role=role, err=err)

@app.route("/logout")
def logout(): session.clear(); return redirect("/")

@app.route("/teacher")
@need("teacher")
def teacher(): return render_template("teacher.html")

@app.route("/student")
@need("student")
def student(): return render_template("student.html", code=request.args.get("code", ""), email=q("SELECT email FROM users WHERE id=?", (session["uid"],), one=True)["email"])

@app.route("/join/<code>")  # target of the QR code
def join(code):
    if session.get("role") != "student": session["next"] = f"/student?code={code}"; return redirect(url_for("auth", role="student"))
    return redirect(f"/student?code={code}")

@app.route("/qr/<code>.png")
def qr(code):
    img = qrcode.make(request.host_url.rstrip("/") + f"/join/{code}"); b = io.BytesIO(); img.save(b, "PNG"); b.seek(0)
    return send_file(b, mimetype="image/png", download_name=f"examshield-{code}.png")

# ---------- teacher API ----------
def own(eid): return q("SELECT * FROM exams WHERE id=? AND teacher_id=?", (eid, session["uid"]), one=True) or abort(404)

@app.get("/api/exams")
@need("teacher")
def exams():
    return jsonify(q("""SELECT e.*, (SELECT COUNT(*) FROM attempts a WHERE a.exam_id=e.id) joined,
      (SELECT COUNT(*) FROM attempts a WHERE a.exam_id=e.id AND a.status='submitted') submitted FROM exams e WHERE teacher_id=? ORDER BY id DESC""", (session["uid"],)))

@app.get("/api/exams/<int:eid>")
@need("teacher")
def exam_get(eid):
    e = own(eid); e["questions"] = q("SELECT * FROM questions WHERE exam_id=?", (eid,))
    for x in e["questions"]: x["options"] = json.loads(x["options"] or "[]")
    return jsonify(e)

@app.post("/api/exams")
@app.put("/api/exams/<int:eid>")
@need("teacher")
def exam_save(eid=None):
    d = request.get_json(silent=True) or {}
    qs = d.get("questions")
    try:
        dur = int(d["duration"])
        mv = int(d.get("max_violations", 3))
    except (KeyError, TypeError, ValueError):
        return jsonify(error="Duration and interruption threshold must be whole numbers."), 400
    title = d.get("title")
    if not isinstance(qs, list) or not isinstance(title, str) or not title.strip() or dur < 1 or mv < 1 or not qs:
        return jsonify(error="Add a title, valid duration and interruption threshold, and at least one question."), 400
    if len(title.strip()) > 180:
        return jsonify(error="Exam titles must be 180 characters or fewer."), 400
    if d.get("mode", "online") not in ("online", "offline"):
        return jsonify(error="Choose online or offline exam mode."), 400
    restart_code = str(d.get("restart_code") or "").strip()
    if d.get("mode") == "offline" and len(restart_code) < 4:
        return jsonify(error="Set an offline restart code of at least four characters."), 400
    start_time, end_time = d.get("start") or None, d.get("end") or None
    try:
        start_dt = datetime.fromisoformat(start_time) if start_time else None
        end_dt = datetime.fromisoformat(end_time) if end_time else None
    except (TypeError, ValueError):
        return jsonify(error="Exam opening and closing times must be valid local date and times."), 400
    if (start_dt and start_dt.tzinfo) or (end_dt and end_dt.tzinfo):
        return jsonify(error="Use local times without a timezone offset."), 400
    if start_dt and end_dt and end_dt <= start_dt:
        return jsonify(error="The closing time must be after the opening time."), 400
    for x in qs:
        if not isinstance(x, dict) or x.get("type") not in ("mcq", "tf", "desc"):
            return jsonify(error="Each question must use a supported question type."), 400
        try:
            marks = float(x.get("marks") or 0)
        except (TypeError, ValueError):
            marks = 0
        if not isinstance(x.get("text"), str) or not x["text"].strip() or len(x["text"]) > 2000 or not math.isfinite(marks) or marks <= 0:
            return jsonify(error="Every question needs text (up to 2,000 characters) and positive marks."), 400
        options = x.get("options", [])
        if not isinstance(options, list) or any(not isinstance(o, str) or not o.strip() or len(o) > 250 for o in options):
            return jsonify(error="Question options must be non-empty text of 250 characters or fewer."), 400
        answer = x.get("answer", "")
        if x["type"] == "mcq" and (len(options) < 2 or len(options) > 20 or answer not in options):
            return jsonify(error="Multiple-choice questions need 2–20 options and a matching correct answer."), 400
        if x["type"] == "tf" and answer not in ("True", "False"):
            return jsonify(error="True/False questions need True or False as the correct answer."), 400
    vals = (title.strip(), str(d.get("instructions", ""))[:4000], dur, start_time, end_time, d.get("mode", "online"), mv, restart_code[:100])
    if eid:
        e = own(eid)
        if q("SELECT 1 FROM attempts WHERE exam_id=?", (eid,), one=True): return jsonify(error="Students have already joined; this exam can't be edited."), 409
        run("UPDATE exams SET title=?,instructions=?,duration=?,start=?,end=?,mode=?,max_violations=?,restart_code=? WHERE id=?", vals + (eid,))
        run("DELETE FROM questions WHERE exam_id=?", (eid,))
    else:
        eid = run("INSERT INTO exams(title,instructions,duration,start,end,mode,max_violations,restart_code,teacher_id) VALUES(?,?,?,?,?,?,?,?,?)", vals + (session["uid"],))
    for x in qs: run("INSERT INTO questions(exam_id,type,text,options,answer,marks) VALUES(?,?,?,?,?,?)", (eid, x["type"], x["text"], json.dumps(x.get("options", [])), x.get("answer", ""), float(x["marks"])))
    return jsonify(id=eid)

@app.post("/api/exams/<int:eid>/publish")
@need("teacher")
def publish(eid):
    e = own(eid); code = e["code"]
    if not q("SELECT 1 FROM questions WHERE exam_id=? LIMIT 1", (eid,), one=True):
        return jsonify(error="Add at least one question before publishing."), 400
    while not code or q("SELECT 1 FROM exams WHERE code=? AND id<>?", (code, eid), one=True): code = secrets.token_hex(3).upper()
    run("UPDATE exams SET status='published', code=? WHERE id=?", (code, eid)); return jsonify(code=code)

@app.post("/api/exams/<int:eid>/release")
@need("teacher")
def release(eid): own(eid); run("UPDATE exams SET released=1-released WHERE id=?", (eid,)); return jsonify(ok=True)

@app.delete("/api/exams/<int:eid>")
@need("teacher")
def exam_del(eid):
    own(eid)
    for t, c in (("answers", "attempt_id IN (SELECT id FROM attempts WHERE exam_id=?)"), ("logs", "attempt_id IN (SELECT id FROM attempts WHERE exam_id=?)"), ("attempts", "exam_id=?"), ("questions", "exam_id=?"), ("exams", "id=?")): run(f"DELETE FROM {t} WHERE {c}", (eid,))
    return jsonify(ok=True)

def attempts_of(eid):
    rows = q("""SELECT a.*, u.name, u.email, (SELECT COUNT(*) FROM answers w WHERE w.attempt_id=a.id) answered FROM attempts a JOIN users u ON u.id=a.student_id WHERE exam_id=?""", (eid,))
    for r in rows: r["logs"] = q("SELECT event, ts FROM logs WHERE attempt_id=? ORDER BY id", (r["id"],))
    return rows

@app.get("/api/exams/<int:eid>/attempts")
@need("teacher")
def attempts(eid):
    e = own(eid); return jsonify(exam=e, total=q("SELECT SUM(marks) t FROM questions WHERE exam_id=?", (eid,), one=True)["t"], attempts=attempts_of(eid))

@app.post("/api/attempts/<int:aid>/resume")
@need("teacher")
def resume(aid):
    a = q("SELECT a.id,a.started,a.paused_at FROM attempts a JOIN exams e ON e.id=a.exam_id WHERE a.id=? AND e.teacher_id=?", (aid, session["uid"]), one=True) or abort(404)
    started = datetime.fromisoformat(a["started"])
    if a["paused_at"]:
        started += datetime.now() - datetime.fromisoformat(a["paused_at"])
    run("UPDATE attempts SET started=?,paused=0,paused_at=NULL,violations=0 WHERE id=?", (started.isoformat(timespec="seconds"), aid))
    run("INSERT INTO logs(attempt_id,event,ts) VALUES(?,?,?)", (aid, "Teacher authorised restart", now())); return jsonify(ok=True)

@app.post("/api/attempts/<int:aid>/score")
@need("teacher")
def set_score(aid):
    attempt = q("SELECT a.id,a.status FROM attempts a JOIN exams e ON e.id=a.exam_id WHERE a.id=? AND e.teacher_id=?", (aid, session["uid"]), one=True) or abort(404)
    if attempt["status"] != "submitted":
        return jsonify(error="Scores can be edited after the student submits."), 409
    try:
        score = float((request.get_json(silent=True) or {})["score"])
        total = q("SELECT SUM(marks) t FROM questions WHERE exam_id=(SELECT exam_id FROM attempts WHERE id=?)", (aid,), one=True)["t"] or 0
    except (KeyError, TypeError, ValueError):
        return jsonify(error="Enter a valid score."), 400
    if not math.isfinite(score) or score < 0 or score > total:
        return jsonify(error=f"Score must be between 0 and {total}."), 400
    run("UPDATE attempts SET score=? WHERE id=?", (score, aid)); return jsonify(ok=True)

def package(e):
    qs = q("SELECT id,type,text,options,marks FROM questions WHERE exam_id=?", (e["id"],))
    for x in qs: x["options"] = json.loads(x["options"] or "[]")
    return dict(code=e["code"], title=e["title"], instructions=e["instructions"], duration=e["duration"], start=e["start"], end=e["end"], max_violations=e["max_violations"],
                restart_hash=hashlib.sha256((e["restart_code"] or "").encode()).hexdigest() if e["restart_code"] else "", questions=qs)

@app.get("/api/exams/<int:eid>/package")
@need("teacher")
def pkg_teacher(eid):
    e = own(eid)
    if e["status"] != "published": return jsonify(error="Publish the exam first."), 400
    return jsonify(package(e))

def grade(eid, answers):
    s = 0
    for x in q("SELECT * FROM questions WHERE id IN (%s)" % ",".join("?" * max(1, len(answers))), tuple(answers) or (0,)):
        if x["type"] != "desc" and str(answers.get(str(x["id"]), "")) == x["answer"]: s += x["marks"]
    return s

def store(eid, uid, p):
    if not isinstance(p, dict) or not isinstance(p.get("answers"), dict):
        raise ValueError("Answer file must contain an answers object.")
    valid_ids = {str(x["id"]) for x in q("SELECT id FROM questions WHERE exam_id=?", (eid,))}
    ans = {}
    for k, v in p["answers"].items():
        if str(k) not in valid_ids or not isinstance(v, (str, int, float)) or len(str(v)) > 4000:
            raise ValueError("Answer file contains an invalid question or answer.")
        ans[str(k)] = str(v)
    a = q("SELECT id FROM attempts WHERE exam_id=? AND student_id=?", (eid, uid), one=True)
    aid = a["id"] if a else run("INSERT INTO attempts(exam_id,student_id,started) VALUES(?,?,?)", (eid, uid, p.get("started") or now()))
    run("DELETE FROM answers WHERE attempt_id=?", (aid,))
    for k, v in ans.items(): run("INSERT INTO answers VALUES(?,?,?)", (aid, int(k), str(v)))
    run("UPDATE attempts SET status='submitted', submitted=?, score=?, violations=? WHERE id=?", (p.get("submitted") or now(), grade(eid, ans), int(p.get("violations") or 0), aid))
    for ev in p.get("log") or []: run("INSERT INTO logs(attempt_id,event,ts) VALUES(?,?,?)", (aid, ev.get("event", ""), ev.get("ts", "")))
    return aid

@app.post("/api/import")
@need("teacher")
def import_files():
    done, errs = 0, []
    files = request.get_json(silent=True)
    if not isinstance(files, list):
        return jsonify(error="Upload a list of answer files."), 400
    for p in files:
        if not isinstance(p, dict):
            errs.append("invalid file")
            continue
        e = q("SELECT * FROM exams WHERE code=? AND teacher_id=?", (p.get("code"), session["uid"]), one=True)
        u = q("SELECT id FROM users WHERE email=? AND role='student'", (str(p.get("email", "")).lower(),), one=True)
        if e and e["mode"] == "offline" and u:
            try:
                store(e["id"], u["id"], p)
                done += 1
            except (ValueError, TypeError):
                errs.append(p.get("email") or "invalid answer file")
        else:
            errs.append(p.get("email") or "unknown file or non-offline exam")
    return jsonify(imported=done, skipped=errs)

# ---------- student API ----------
def exam_by_code(code):
    e = q("SELECT * FROM exams WHERE code=? AND status='published'", ((code or "").strip().upper(),), one=True)
    return e or abort(404, "No published exam has that code.")

@app.errorhandler(404)
def nf(e):
    return (jsonify(error=getattr(e, "description", "Not found")), 404) if request.path.startswith("/api") else ("Not found", 404)

def window_ok(e):
    t = now()[:16]
    if e["start"] and t < e["start"]: return "This exam hasn't started yet. It opens " + e["start"].replace("T", " ") + "."
    if e["end"] and t > e["end"]: return "This exam has closed."

@app.post("/api/join")
@need("student")
def api_join():
    e = exam_by_code(request.get_json(force=True).get("code"))
    a = q("SELECT status FROM attempts WHERE exam_id=? AND student_id=?", (e["id"], session["uid"]), one=True)
    tot = q("SELECT SUM(marks) t, COUNT(*) n FROM questions WHERE exam_id=?", (e["id"],), one=True)
    return jsonify(code=e["code"], title=e["title"], instructions=e["instructions"], duration=e["duration"], mode=e["mode"], total=tot["t"], count=tot["n"],
                   start=e["start"], end=e["end"], status=a["status"] if a else None, blocked=window_ok(e))

def my_attempt(aid):
    return q("SELECT a.*, e.duration, e.max_violations, e.end FROM attempts a JOIN exams e ON e.id=a.exam_id WHERE a.id=? AND a.student_id=?", (aid, session["uid"]), one=True) or abort(404)

def expired(a): return (datetime.now() - datetime.fromisoformat(a["started"])).total_seconds() > a["duration"] * 60 + GRACE

@app.post("/api/start/<code>")
@need("student")
def start(code):
    e = exam_by_code(code)
    if e["mode"] == "offline": return jsonify(error="This is an offline exam. Download the package instead."), 400
    if (m := window_ok(e)): return jsonify(error=m), 403
    a = q("SELECT * FROM attempts WHERE exam_id=? AND student_id=?", (e["id"], session["uid"]), one=True)
    if a and a["status"] == "submitted": return jsonify(error="You have already submitted this exam."), 403
    if not a: a = q("SELECT * FROM attempts WHERE id=?", (run("INSERT INTO attempts(exam_id,student_id,started) VALUES(?,?,?)", (e["id"], session["uid"], now())),), one=True)
    p = package(e)
    elapsed = (datetime.now() - datetime.fromisoformat(a["started"])).total_seconds()
    if a["paused"] and a["paused_at"]:
        elapsed -= (datetime.now() - datetime.fromisoformat(a["paused_at"])).total_seconds()
    left = max(0, int(e["duration"] * 60 - elapsed))
    saved = {str(r["question_id"]): r["answer"] for r in q("SELECT * FROM answers WHERE attempt_id=?", (a["id"],))}
    return jsonify(attempt=a["id"], paused=a["paused"], seconds_left=left, saved=saved, **{k: p[k] for k in ("title", "questions", "max_violations")})

@app.post("/api/attempt/<int:aid>/answer")
@need("student")
def save_answer(aid):
    a = my_attempt(aid); d = request.get_json(force=True)
    if a["status"] != "in_progress" or expired(a) or a["paused"]: return jsonify(error="Answers are locked."), 403
    try:
        qid = int(d["qid"])
        answer = d["answer"]
    except (KeyError, TypeError, ValueError):
        return jsonify(error="A question and answer are required."), 400
    if not isinstance(answer, str) or len(answer) > 4000 or not q("SELECT 1 FROM questions WHERE id=? AND exam_id=(SELECT exam_id FROM attempts WHERE id=?)", (qid, aid), one=True):
        return jsonify(error="That answer is invalid for this exam."), 400
    run("INSERT OR REPLACE INTO answers VALUES(?,?,?)", (aid, qid, answer)); return jsonify(ok=True)

@app.post("/api/attempt/<int:aid>/event")
@need("student")
def event(aid):
    a = my_attempt(aid); ev = request.get_json(force=True).get("event", "")[:80]
    if a["status"] != "in_progress" or expired(a) or a["paused"]:
        return jsonify(error="This examination session is not active."), 403
    if not ev.strip():
        return jsonify(error="An event description is required."), 400
    run("INSERT INTO logs(attempt_id,event,ts) VALUES(?,?,?)", (aid, ev, now()))
    v = a["violations"] + 1; pause = int(v >= a["max_violations"])
    run("UPDATE attempts SET violations=?,paused=?,paused_at=? WHERE id=?", (v, pause, now() if pause else None, aid)); return jsonify(violations=v, paused=pause)

@app.get("/api/attempt/<int:aid>/state")
@need("student")
def state(aid): a = my_attempt(aid); return jsonify(paused=a["paused"], status=a["status"])

@app.post("/api/attempt/<int:aid>/submit")
@need("student")
def submit(aid):
    a = my_attempt(aid)
    if a["status"] == "in_progress":
        ans = {str(r["question_id"]): r["answer"] for r in q("SELECT * FROM answers WHERE attempt_id=?", (aid,))}
        run("UPDATE attempts SET status='submitted', submitted=?, score=? WHERE id=?", (now(), grade(a["exam_id"], ans), aid))
    return jsonify(ok=True)

@app.get("/api/package/<code>")
@need("student")
def pkg_student(code):
    e = exam_by_code(code)
    if e["mode"] != "offline": return jsonify(error="This exam is taken online."), 400
    return jsonify(package(e))

@app.post("/api/sync")
@need("student")
def sync():
    p = request.get_json(silent=True) or {}
    e = exam_by_code(p.get("code"))
    if e["mode"] != "offline":
        return jsonify(error="Only offline exam answer files can be synchronized."), 400
    try:
        store(e["id"], session["uid"], p)
    except (ValueError, TypeError) as err:
        return jsonify(error=str(err)), 400
    return jsonify(ok=True)

@app.get("/api/my-results")
@need("student")
def my_results():
    return jsonify(q("""SELECT e.title, e.code, e.released, a.status, CASE WHEN e.released=1 THEN a.score END score,
      (SELECT SUM(marks) FROM questions WHERE exam_id=e.id) total FROM attempts a JOIN exams e ON e.id=a.exam_id WHERE a.student_id=?""", (session["uid"],)))

@app.get("/sw.js")
def sw(): return send_file(os.path.join(app.root_path, "static", "sw.js"), mimetype="application/javascript")

def init():
    with sqlite3.connect(DB) as c:
        c.executescript(SCHEMA)
        if "paused_at" not in {row[1] for row in c.execute("PRAGMA table_info(attempts)")}:
            c.execute("ALTER TABLE attempts ADD COLUMN paused_at TEXT")
        if not c.execute("SELECT 1 FROM users").fetchone():
            c.execute("INSERT INTO users(name,email,pw,role) VALUES('Demo Teacher','teacher@demo.com',?,'teacher')", (generate_password_hash("teacher123"),))
            c.execute("INSERT INTO users(name,email,pw,role) VALUES('Demo Student','student@demo.com',?,'student')", (generate_password_hash("student123"),))

        teacher = c.execute("SELECT id FROM users WHERE email='teacher@demo.com' AND role='teacher'").fetchone()
        demo_student = c.execute("SELECT id FROM users WHERE email='student@demo.com' AND role='student'").fetchone()
        if teacher and demo_student:
            teacher_id = teacher[0]
            students = [demo_student[0]]
            student_pw = generate_password_hash("student123")
            for number in range(1, 10):
                email = "student%02d@demo.com" % number
                row = c.execute("SELECT id FROM users WHERE email=? AND role='student'", (email,)).fetchone()
                if not row:
                    c.execute("INSERT INTO users(name,email,pw,role) VALUES(?,?,?,'student')",
                              ("Demo Student %02d" % (number + 1), email, student_pw))
                    row = c.execute("SELECT id FROM users WHERE email=?", (email,)).fetchone()
                students.append(row[0])

            if not c.execute("SELECT 1 FROM exams WHERE code='DEMO01'").fetchone():
                cur = c.execute("INSERT INTO exams(teacher_id,title,instructions,duration,code,status,max_violations) VALUES(?,?,?,?,?,'published',3)",
                                (teacher_id, "Sample Science Quiz", "Answer every question. Leaving the exam page is logged.", 10, "DEMO01"))
                for t, x, o, a, m in (("mcq", "Which planet is closest to the Sun?", ["Venus", "Mercury", "Mars"], "Mercury", 2),
                                      ("tf", "Water boils at 100°C at sea level.", ["True", "False"], "True", 1),
                                      ("desc", "Explain photosynthesis in two sentences.", [], "", 5)):
                    c.execute("INSERT INTO questions(exam_id,type,text,options,answer,marks) VALUES(?,?,?,?,?,?)",
                              (cur.lastrowid, t, x, json.dumps(o), a, m))

            question_seed = [
                ("mcq", "Which sentence uses a simile?", ["The classroom was a zoo.", "Her voice was like music.", "Time is a thief.", "The wind whispered."], "Her voice was like music.", 2),
                ("mcq", "What is the primary purpose of a thesis statement?", ["To list every source used", "To present the essay's central claim", "To summarize each paragraph", "To introduce the author"], "To present the essay's central claim", 2),
                ("mcq", "Which sentence is written in active voice?", ["The essay was written by Maya.", "The students completed the assignment.", "The assignment has been completed.", "The speech was delivered yesterday."], "The students completed the assignment.", 2),
                ("tf", "A semicolon can join two closely related independent clauses.", ["True", "False"], "True", 2),
                ("desc", "In 2–3 sentences, explain the difference between a text's theme and its plot.", [], "", 2),
            ]

            if not c.execute("SELECT 1 FROM exams WHERE code='ENG101'").fetchone():
                cur = c.execute("INSERT INTO exams(teacher_id,title,instructions,duration,code,status,mode,max_violations) VALUES(?,?,?,?,?,'published','online',3)",
                                (teacher_id, "First-Year English Skills (Demo: 10 sample attendees)",
                                 "This published demo exam has 10 simulated active attempts. Sign in as a demo student to take it.", 30, "ENG101"))
                live_exam = cur.lastrowid
                live_qids = []
                for t, text, options, answer, marks in question_seed:
                    qcur = c.execute("INSERT INTO questions(exam_id,type,text,options,answer,marks) VALUES(?,?,?,?,?,?)",
                                     (live_exam, t, text, json.dumps(options), answer, marks))
                    live_qids.append(qcur.lastrowid)
                started = now()
                for student_id in students:
                    attempt = c.execute("INSERT INTO attempts(exam_id,student_id,status,started) VALUES(?,?,'in_progress',?)",
                                        (live_exam, student_id, started))
                    for qid, answer in zip(live_qids[:2], [question_seed[0][3], question_seed[1][3]]):
                        c.execute("INSERT INTO answers(attempt_id,question_id,answer) VALUES(?,?,?)",
                                  (attempt.lastrowid, qid, answer))

            if not c.execute("SELECT 1 FROM exams WHERE code='ENRSLT'").fetchone():
                cur = c.execute("INSERT INTO exams(teacher_id,title,instructions,duration,code,status,mode,released) VALUES(?,?,?,?,?,'published','online',1)",
                                (teacher_id, "First-Year English Practice (Sample Results)",
                                 "Completed sample quiz. Review the descriptive response and released score.", 30, "ENRSLT"))
                result_exam = cur.lastrowid
                result_qids = []
                for t, text, options, answer, marks in question_seed:
                    qcur = c.execute("INSERT INTO questions(exam_id,type,text,options,answer,marks) VALUES(?,?,?,?,?,?)",
                                     (result_exam, t, text, json.dumps(options), answer, marks))
                    result_qids.append(qcur.lastrowid)
                scores = [9.5, 8.0, 7.5, 10.0, 6.0, 8.5, 7.0, 9.0, 5.5, 8.0]
                submitted_at = datetime.now() - timedelta(days=2)
                for index, (student_id, score) in enumerate(zip(students, scores)):
                    started = (submitted_at - timedelta(minutes=30)).isoformat(timespec="seconds")
                    submitted = (submitted_at + timedelta(minutes=index)).isoformat(timespec="seconds")
                    attempt = c.execute("INSERT INTO attempts(exam_id,student_id,status,started,submitted,score) VALUES(?,?,'submitted',?,?,?)",
                                        (result_exam, student_id, started, submitted, score))
                    correct_count = min(4, int(score // 2))
                    for question_index, qid in enumerate(result_qids[:4]):
                        correct = question_seed[question_index][3]
                        answer = correct if question_index < correct_count else next(option for option in question_seed[question_index][2] if option != correct)
                        c.execute("INSERT INTO answers(attempt_id,question_id,answer) VALUES(?,?,?)",
                                  (attempt.lastrowid, qid, answer))
                    c.execute("INSERT INTO answers(attempt_id,question_id,answer) VALUES(?,?,?)",
                              (attempt.lastrowid, result_qids[4],
                               "Theme is the message a text communicates; plot is the sequence of events that reveals it."))

if __name__ == "__main__":
    init(); app.run(host="0.0.0.0", port=5000, debug=bool(os.environ.get("DEBUG")))
