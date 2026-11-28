# ExamShield

Flask + SQLite examination platform with teacher/student accounts, online exams, QR join codes, monitoring, results, and offline exam packages.

## Run locally (Windows PowerShell)

```powershell
python -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -r requirements.txt
python app.py
```

Open <http://localhost:5000>. The SQLite database is created as `examshield.db` on first run; set `DB_PATH` to use another location.

Demo accounts (created with the sample database):

- Teacher: `teacher@demo.com` / `teacher123`
- Student: `student@demo.com` / `student123`
- Additional sample students: `student01@demo.com` through `student09@demo.com` / `student123`
- Science sample exam: `DEMO01`
- First-year English live demo: `ENG101` (10 simulated attending attempts)
- First-year English released sample results: `ENRSLT`

The English demo includes a published five-question first-year skills quiz, ten sample in-progress attempts for Monitoring, and ten submitted attempts in a separate released results exam. The attendance is clearly sample data, not ten live browser connections. Sign in as `student@demo.com` to see the released sample score; use the other demo accounts to exercise the live quiz.

Set a long random `SECRET_KEY` before deployment. For mobile testing on a local network, use the computer's LAN address. Camera access, fullscreen, and service workers require HTTPS or localhost; deploy behind HTTPS for real devices and production.

## Main workflows

1. Sign in as a teacher, create questions, then save and publish the exam.
2. Share or download the published exam's QR code; students can also type the unique code.
3. Use Monitoring to review session state and interruption logs. Score descriptive answers in Results and release results when ready.
4. For an offline exam, choose **Offline package**, publish, and download its package from **Offline exams**. Students download the package before disconnecting, answer locally, then export their answer file for teacher import or automatic sync after reconnecting.

## Browser and offline limitations

A website cannot block other applications. It can only observe browser signals such as hidden tabs, focus changes, and fullscreen exits; mobile browsers—especially iOS Safari—may report these inconsistently. These signals are recorded for teacher review and are not proof of cheating. Stronger restrictions require an institution-managed kiosk or dedicated application integration (for example Android lock-task, iOS Guided Access/MDM, or Safe Exam Browser); that integration is not included.

Offline devices cannot send live teacher warnings or receive remote restart authorization. A supervising teacher can instead provide the offline restart code configured for that exam. Offline start/end checks and timers rely on the device clock and are not tamper-proof. Browser storage is device-local and can be cleared, so students should export their completed answer file before closing the browser.

## Database upgrade

SQLite is used through the `db`, `q`, and `run` helpers in `app.py`. A MySQL migration requires replacing the SQLite connection and adapting SQLite-specific statements such as `INSERT OR REPLACE`.
