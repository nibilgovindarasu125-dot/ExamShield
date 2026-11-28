# ExamShield

Flask examination platform backed by PostgreSQL (Supabase) with teacher/student accounts, online exams, QR join codes, monitoring, results, and offline exam packages.

## Run locally (Windows PowerShell)

```powershell
python -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -r requirements.txt
python app.py
```

Set `DATABASE_URL` to a PostgreSQL connection string and `SECRET_KEY` to a long random value before starting the application. The schema and demo data are initialized at local startup and lazily on the first dynamic Vercel request.

```powershell
$env:DATABASE_URL = "postgresql://..."
$env:SECRET_KEY = "replace-with-a-long-random-value"
python app.py
```

Open <http://localhost:5000>.

Demo accounts (created with the sample database):

- Teacher: `teacher@demo.com` / `teacher123`
- Student: `student@demo.com` / `student123`
- Additional sample students: `student01@demo.com` through `student09@demo.com` / `student123`
- Science sample exam: `DEMO01`
- First-year English live demo: `ENG101` (10 simulated attending attempts)
- First-year English released sample results: `ENRSLT`

The English demo includes a published five-question first-year skills quiz, ten sample in-progress attempts for Monitoring, and ten submitted attempts in a separate released results exam. The attendance is clearly sample data, not ten live browser connections. Sign in as `student@demo.com` to see the released sample score; use the other demo accounts to exercise the live quiz.

## GitHub Pages prototype

The `docs/` directory contains a static prototype that reuses copies of the app's existing styles and teacher/student scripts. GitHub Pages only publishes files in `docs/`, so keep `docs/public/static/` in sync with `public/static/` when those assets change. To publish it, open the repository's **Settings → Pages**, choose **Deploy from a branch**, select `main` and the `/docs` folder, then save. The prototype provides sample teacher and student flows without a database or real sign-in; its sample state is stored in the browser. Try `ENG101`, `DEMO01`, or `OFF001` in the student portal. QR generation, authentication, and cross-device/live exam behavior still require the Flask backend.

## Vercel prototype

The static prototype is deployed from `docs/` and does not use the root Flask app or require `DATABASE_URL`. Its `vercel.json` sets the output directory to the project root. To redeploy from this repository, run `npx vercel deploy docs --prod`.

For mobile testing on a local network, use the computer's LAN address. Camera access, fullscreen, and service workers require HTTPS or localhost; deploy behind HTTPS for real devices and production.

## Main workflows

1. Sign in as a teacher, create questions, then save and publish the exam.
2. Share or download the published exam's QR code; students can also type the unique code.
3. Use Monitoring to review session state and interruption logs. Score descriptive answers in Results and release results when ready.
4. For an offline exam, choose **Offline package**, publish, and download its package from **Offline exams**. Students download the package before disconnecting, answer locally, then export their answer file for teacher import or automatic sync after reconnecting.

## Browser and offline limitations

A website cannot block other applications. It can only observe browser signals such as hidden tabs, focus changes, and fullscreen exits; mobile browsers—especially iOS Safari—may report these inconsistently. These signals are recorded for teacher review and are not proof of cheating. Stronger restrictions require an institution-managed kiosk or dedicated application integration (for example Android lock-task, iOS Guided Access/MDM, or Safe Exam Browser); that integration is not included.

Offline devices cannot send live teacher warnings or receive remote restart authorization. A supervising teacher can instead provide the offline restart code configured for that exam. Offline start/end checks and timers rely on the device clock and are not tamper-proof. Browser storage is device-local and can be cleared, so students should export their completed answer file before closing the browser.

## Deploy to Vercel with Supabase

1. Create a Supabase project and copy its PostgreSQL connection string from **Connect**. Use the **Transaction pooler** connection for Vercel/serverless (commonly port `6543`); use the exact URI Supabase provides and do not commit it.
2. In Vercel project **Settings → Environment Variables**, set:
   - `DATABASE_URL`: the Supabase transaction-pooler URI, including its password.
   - `SECRET_KEY`: a long, random, stable value. Generate one locally with `python -c "import secrets; print(secrets.token_urlsafe(48))"`.
   - `PGSSLMODE` is optional; the application defaults it to `require`.
3. Apply the variables to the desired Vercel environments and redeploy. The app creates its PostgreSQL tables and demo data lazily on the first dynamic request; static assets remain in `public/`.

The local `examshield.db` file is not used by the PostgreSQL deployment and is not migrated automatically. Export or migrate any local records separately before switching databases. A new, empty Supabase database is seeded with the demo teacher/student accounts and sample exams. These demo credentials are public in this repository; change or remove them before using a public deployment with real students.
