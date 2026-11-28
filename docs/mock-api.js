// Browser-only sample API for the GitHub Pages prototype. The Flask app is unchanged.
(() => {
  const KEY = 'examshield-pages-prototype-v1';
  const englishQuestions = [
    { id: 1, type: 'mcq', text: 'Which sentence uses a simile?', options: ['The classroom was a zoo.', 'Her voice was like music.', 'Time is a thief.', 'The wind whispered.'], answer: 'Her voice was like music.', marks: 2 },
    { id: 2, type: 'mcq', text: 'What is the primary purpose of a thesis statement?', options: ['To list every source used', "To present the essay's central claim", 'To summarize each paragraph', 'To introduce the author'], answer: "To present the essay's central claim", marks: 2 },
    { id: 3, type: 'mcq', text: 'Which sentence is written in active voice?', options: ['The essay was written by Maya.', 'The students completed the assignment.', 'The assignment has been completed.', 'The speech was delivered yesterday.'], answer: 'The students completed the assignment.', marks: 2 },
    { id: 4, type: 'tf', text: 'A semicolon can join two closely related independent clauses.', options: ['True', 'False'], answer: 'True', marks: 2 },
    { id: 5, type: 'desc', text: "In 2–3 sentences, explain the difference between a text's theme and its plot.", options: [], answer: '', marks: 2 }
  ];
  const scienceQuestions = [
    { id: 11, type: 'mcq', text: 'Which planet is closest to the Sun?', options: ['Venus', 'Mercury', 'Mars'], answer: 'Mercury', marks: 2 },
    { id: 12, type: 'tf', text: 'Water boils at 100°C at sea level.', options: ['True', 'False'], answer: 'True', marks: 1 },
    { id: 13, type: 'desc', text: 'Explain photosynthesis in two sentences.', options: [], answer: '', marks: 5 }
  ];
  const offlineQuestions = [
    { id: 31, type: 'mcq', text: 'Which is a renewable energy source?', options: ['Coal', 'Solar power', 'Natural gas'], answer: 'Solar power', marks: 2 },
    { id: 32, type: 'tf', text: 'Plants use sunlight during photosynthesis.', options: ['True', 'False'], answer: 'True', marks: 2 }
  ];
  const names = ['Demo Student', 'Demo Student 2', 'Demo Student 3', 'Demo Student 4', 'Demo Student 5', 'Demo Student 6', 'Demo Student 7', 'Demo Student 8', 'Demo Student 9', 'Demo Student 10'];
  const englishScores = [9.5, 8, 7.5, 10, 6, 8.5, 7, 9, 5.5, 8];
  const now = () => new Date().toISOString().slice(0, 19);
  const initialState = () => {
    const exams = [
      { id: 2, title: 'First-Year English Skills (Demo: 10 sample attendees)', instructions: 'This published demo exam has 10 simulated active attempts. Sign in as a demo student to take it.', duration: 30, start: '', end: '', mode: 'online', max_violations: 3, restart_code: '', code: 'ENG101', status: 'published', released: false, questions: englishQuestions },
      { id: 3, title: 'First-Year English Practice (Sample Results)', instructions: 'Completed sample quiz. Review the descriptive response and released score.', duration: 30, start: '', end: '', mode: 'online', max_violations: 3, restart_code: '', code: 'ENRSLT', status: 'published', released: true, questions: englishQuestions.map(q => ({ ...q, id: q.id + 20 })) },
      { id: 1, title: 'Sample Science Quiz', instructions: 'Answer every question. Leaving the exam page is logged.', duration: 10, start: '', end: '', mode: 'online', max_violations: 3, restart_code: '', code: 'DEMO01', status: 'published', released: false, questions: scienceQuestions },
      { id: 4, title: 'Offline Practice Pack (Prototype)', instructions: 'Sample offline package for the GitHub Pages prototype.', duration: 20, start: '', end: '', mode: 'offline', max_violations: 3, restart_code: 'SAFE42', code: 'OFF001', status: 'published', released: false, questions: offlineQuestions }
    ];
    const attempts = [];
    names.forEach((name, index) => {
      const paused = index === 7;
      attempts.push({
        id: 501 + index, exam_id: 2, name, email: index ? `student${String(index).padStart(2, '0')}@demo.com` : 'student@demo.com',
        status: 'in_progress', started: now(), submitted: null, score: null, answered: index < 3 ? 2 : 1,
        violations: paused ? 3 : index === 4 ? 1 : 0, paused, answers: index === 0 ? { '1': 'Her voice was like music.', '2': "To present the essay's central claim" } : {},
        logs: paused ? [{ event: 'Tab hidden / app switched', ts: now() }] : index === 4 ? [{ event: 'Window lost focus', ts: now() }] : []
      });
      attempts.push({
        id: 601 + index, exam_id: 3, name, email: index ? `student${String(index).padStart(2, '0')}@demo.com` : 'student@demo.com',
        status: 'submitted', started: now(), submitted: now(), score: englishScores[index], answered: 5, violations: index % 4,
        paused: false, answers: {}, logs: []
      });
    });
    return { exams, attempts, nextExamId: 5, nextQuestionId: 40, nextAttemptId: 701 };
  };
  const load = () => {
    const stored = localStorage.getItem(KEY);
    if (!stored) {
      const state = initialState();
      localStorage.setItem(KEY, JSON.stringify(state));
      return state;
    }
    return JSON.parse(stored);
  };
  const save = state => localStorage.setItem(KEY, JSON.stringify(state));
  const json = (data, status = 200) => new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json' }
  });
  const error = (message, status = 400) => json({ error: message }, status);
  const total = exam => exam.questions.reduce((sum, question) => sum + Number(question.marks || 0), 0);
  const publicQuestions = exam => exam.questions.map(({ answer, ...question }) => question);
  const byCode = (state, code) => state.exams.find(exam => exam.code === code.toUpperCase() && exam.status === 'published');
  const attemptList = (state, examId) => state.attempts.filter(attempt => attempt.exam_id === Number(examId));
  const packageFor = async exam => {
    let restart_hash = '';
    if (exam.restart_code && crypto.subtle) {
      const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(exam.restart_code));
      restart_hash = [...new Uint8Array(digest)].map(byte => byte.toString(16).padStart(2, '0')).join('');
    }
    return {
      code: exam.code, title: exam.title, instructions: exam.instructions, duration: exam.duration,
      start: exam.start, end: exam.end, max_violations: exam.max_violations, restart_hash,
      questions: publicQuestions(exam)
    };
  };
  const makeAttempt = (state, exam, email = 'student@demo.com', name = 'Demo Student') => {
    const attempt = {
      id: state.nextAttemptId++, exam_id: exam.id, name, email, status: 'in_progress', started: now(),
      submitted: null, score: null, answered: 0, violations: 0, paused: false, answers: {}, logs: []
    };
    state.attempts.push(attempt);
    return attempt;
  };
  const findStudentAttempt = (state, examId) => state.attempts.find(
    attempt => attempt.exam_id === Number(examId) && attempt.email === 'student@demo.com'
  );
  const grade = (exam, answers) => exam.questions.reduce((score, question) => (
    question.type !== 'desc' && String(answers[question.id] || '') === question.answer
      ? score + Number(question.marks)
      : score
  ), 0);
  const saveImport = (state, payload) => {
    const exam = byCode(state, String(payload.code || ''));
    if (!exam || exam.mode !== 'offline' || !payload.email) return false;
    let attempt = state.attempts.find(item => item.exam_id === exam.id && item.email === payload.email);
    if (!attempt) attempt = makeAttempt(state, exam, payload.email, payload.email);
    attempt.answers = payload.answers || {};
    attempt.started = payload.started || now();
    attempt.submitted = payload.submitted || now();
    attempt.violations = Number(payload.violations || 0);
    attempt.status = 'submitted';
    attempt.paused = false;
    attempt.answered = Object.keys(attempt.answers).length;
    attempt.score = grade(exam, attempt.answers);
    return true;
  };
  const route = async (state, path, method, body) => {
    if (path === '/api/exams' && method === 'GET') {
      const exams = [...state.exams].sort((a, b) => {
        if (a.mode === 'offline') return 1;
        if (b.mode === 'offline') return -1;
        return b.id - a.id;
      });
      return json(exams.map(exam => {
        const attempts = attemptList(state, exam.id);
        return { ...exam, joined: attempts.length, submitted: attempts.filter(attempt => attempt.status === 'submitted').length };
      }));
    }
    if (path === '/api/exams' && method === 'POST') return saveExam(state, null, body);

    let match = path.match(/^\/api\/exams\/(\d+)$/);
    if (match && method === 'GET') {
      const exam = state.exams.find(item => item.id === Number(match[1]));
      return exam ? json(exam) : error('Not found', 404);
    }
    if (match && method === 'PUT') return saveExam(state, Number(match[1]), body);
    if (match && method === 'DELETE') {
      const id = Number(match[1]);
      if (!state.exams.some(exam => exam.id === id)) return error('Not found', 404);
      state.exams = state.exams.filter(exam => exam.id !== id);
      state.attempts = state.attempts.filter(attempt => attempt.exam_id !== id);
      return json({ ok: true });
    }
    match = path.match(/^\/api\/exams\/(\d+)\/publish$/);
    if (match && method === 'POST') {
      const exam = state.exams.find(item => item.id === Number(match[1]));
      if (!exam) return error('Not found', 404);
      if (!exam.questions.length) return error('Add at least one question before publishing.');
      exam.status = 'published';
      exam.code ||= `EXM${String(exam.id).padStart(3, '0')}`;
      return json({ code: exam.code });
    }
    match = path.match(/^\/api\/exams\/(\d+)\/release$/);
    if (match && method === 'POST') {
      const exam = state.exams.find(item => item.id === Number(match[1]));
      if (!exam) return error('Not found', 404);
      exam.released = !exam.released;
      return json({ ok: true });
    }
    match = path.match(/^\/api\/exams\/(\d+)\/attempts$/);
    if (match && method === 'GET') {
      const exam = state.exams.find(item => item.id === Number(match[1]));
      if (!exam) return error('Not found', 404);
      const attempts = attemptList(state, exam.id).map(attempt => ({
        ...attempt, answered: attempt.answered ?? Object.keys(attempt.answers || {}).length
      }));
      return json({ exam, total: total(exam), attempts });
    }
    match = path.match(/^\/api\/exams\/(\d+)\/package$/);
    if (match && method === 'GET') {
      const exam = state.exams.find(item => item.id === Number(match[1]));
      if (!exam) return error('Not found', 404);
      if (exam.status !== 'published') return error('Publish the exam first.');
      return json(await packageFor(exam));
    }
    match = path.match(/^\/api\/attempts\/(\d+)\/resume$/);
    if (match && method === 'POST') {
      const attempt = state.attempts.find(item => item.id === Number(match[1]));
      if (!attempt) return error('Not found', 404);
      attempt.paused = false;
      attempt.violations = 0;
      attempt.logs.push({ event: 'Teacher authorised restart', ts: now() });
      return json({ ok: true });
    }
    match = path.match(/^\/api\/attempts\/(\d+)\/score$/);
    if (match && method === 'POST') {
      const attempt = state.attempts.find(item => item.id === Number(match[1]));
      const exam = attempt && state.exams.find(item => item.id === attempt.exam_id);
      if (!attempt || !exam) return error('Not found', 404);
      const score = Number(body.score);
      if (attempt.status !== 'submitted') return error('Scores can be edited after the student submits.', 409);
      if (!Number.isFinite(score) || score < 0 || score > total(exam)) return error(`Score must be between 0 and ${total(exam)}.`);
      attempt.score = score;
      return json({ ok: true });
    }
    match = path.match(/^\/api\/join$/);
    if (match && method === 'POST') {
      const exam = byCode(state, String(body.code || '').trim());
      if (!exam) return error('No published exam has that code.', 404);
      const attempt = findStudentAttempt(state, exam.id);
      return json({
        code: exam.code, title: exam.title, instructions: exam.instructions, duration: exam.duration,
        mode: exam.mode, total: total(exam), count: exam.questions.length, start: exam.start, end: exam.end,
        status: attempt?.status || null, blocked: null
      });
    }
    match = path.match(/^\/api\/start\/([^/]+)$/);
    if (match && method === 'POST') {
      const exam = byCode(state, decodeURIComponent(match[1]));
      if (!exam) return error('No published exam has that code.', 404);
      if (exam.mode === 'offline') return error('This is an offline exam. Download the package instead.');
      let attempt = findStudentAttempt(state, exam.id);
      if (attempt?.status === 'submitted') return error('You have already submitted this exam.', 403);
      if (!attempt) attempt = makeAttempt(state, exam);
      return json({
        attempt: attempt.id, paused: attempt.paused, seconds_left: exam.duration * 60,
        saved: attempt.answers || {}, title: exam.title, questions: publicQuestions(exam), max_violations: exam.max_violations
      });
    }
    match = path.match(/^\/api\/attempt\/(\d+)\/answer$/);
    if (match && method === 'POST') {
      const attempt = state.attempts.find(item => item.id === Number(match[1]));
      const exam = attempt && state.exams.find(item => item.id === attempt.exam_id);
      if (!attempt || !exam) return error('Not found', 404);
      if (attempt.status !== 'in_progress' || attempt.paused) return error('Answers are locked.', 403);
      const question = exam.questions.find(item => item.id === Number(body.qid));
      if (!question || typeof body.answer !== 'string') return error('That answer is invalid for this exam.');
      attempt.answers[String(question.id)] = body.answer;
      attempt.answered = Object.keys(attempt.answers).length;
      return json({ ok: true });
    }
    match = path.match(/^\/api\/attempt\/(\d+)\/event$/);
    if (match && method === 'POST') {
      const attempt = state.attempts.find(item => item.id === Number(match[1]));
      const exam = attempt && state.exams.find(item => item.id === attempt.exam_id);
      if (!attempt || !exam) return error('Not found', 404);
      if (attempt.status !== 'in_progress' || attempt.paused) return error('This examination session is not active.', 403);
      attempt.violations++;
      attempt.logs.push({ event: String(body.event || '').slice(0, 80), ts: now() });
      attempt.paused = attempt.violations >= exam.max_violations;
      return json({ violations: attempt.violations, paused: attempt.paused });
    }
    match = path.match(/^\/api\/attempt\/(\d+)\/state$/);
    if (match && method === 'GET') {
      const attempt = state.attempts.find(item => item.id === Number(match[1]));
      return attempt ? json({ paused: attempt.paused, status: attempt.status }) : error('Not found', 404);
    }
    match = path.match(/^\/api\/attempt\/(\d+)\/submit$/);
    if (match && method === 'POST') {
      const attempt = state.attempts.find(item => item.id === Number(match[1]));
      const exam = attempt && state.exams.find(item => item.id === attempt.exam_id);
      if (!attempt || !exam) return error('Not found', 404);
      attempt.status = 'submitted';
      attempt.submitted = now();
      attempt.score = grade(exam, attempt.answers || {});
      return json({ ok: true });
    }
    match = path.match(/^\/api\/package\/([^/]+)$/);
    if (match && method === 'GET') {
      const exam = byCode(state, decodeURIComponent(match[1]));
      if (!exam) return error('No published exam has that code.', 404);
      if (exam.mode !== 'offline') return error('This exam is taken online.');
      return json(await packageFor(exam));
    }
    if (path === '/api/my-results' && method === 'GET') {
      const results = state.attempts.filter(attempt => attempt.email === 'student@demo.com').map(attempt => {
        const exam = state.exams.find(item => item.id === attempt.exam_id);
        if (!exam) return null;
        return {
          title: exam.title, code: exam.code, released: exam.released, status: attempt.status,
          score: exam.released ? attempt.score : null, total: total(exam)
        };
      }).filter(Boolean);
      return json(results);
    }
    if (path === '/api/sync' && method === 'POST') {
      if (!saveImport(state, body)) return error('Only offline exam answer files can be synchronized.', 400);
      return json({ ok: true });
    }
    if (path === '/api/import' && method === 'POST') {
      if (!Array.isArray(body)) return error('Upload a list of answer files.');
      const imported = body.filter(saveImport).length;
      return json({ imported, skipped: body.length - imported ? ['Some files did not match a demo offline exam.'] : [] });
    }
    return error('This endpoint is not available in the static prototype.', 404);
  };
  const saveExam = (state, id, body) => {
    if (!body.title?.trim() || !Array.isArray(body.questions) || !body.questions.length) {
      return error('Add a title and at least one question.');
    }
    let exam = id ? state.exams.find(item => item.id === id) : null;
    if (id && !exam) return error('Not found', 404);
    if (id && attemptList(state, id).length) return error("Students have already joined; this exam can't be edited.", 409);
    const questions = body.questions.map(question => ({
      ...question, id: state.nextQuestionId++, marks: Number(question.marks)
    }));
    if (!exam) {
      exam = { id: state.nextExamId++, code: '', status: 'draft', released: false };
      state.exams.push(exam);
    }
    Object.assign(exam, {
      title: body.title.trim(), instructions: body.instructions || '', duration: Number(body.duration),
      start: body.start || '', end: body.end || '', mode: body.mode || 'online',
      max_violations: Number(body.max_violations || 3), restart_code: body.restart_code || '', questions
    });
    return json({ id: exam.id });
  };

  const nativeFetch = window.fetch.bind(window);
  window.fetch = async (input, init = {}) => {
    const url = new URL(typeof input === 'string' || input instanceof URL ? input : input.url, location.href);
    if (url.origin !== location.origin || !url.pathname.startsWith('/api/')) return nativeFetch(input, init);
    const method = (init.method || (input instanceof Request ? input.method : 'GET')).toUpperCase();
    let body = {};
    if (init.body) body = JSON.parse(init.body);
    const state = load();
    const response = await route(state, url.pathname, method, body);
    save(state);
    return response;
  };

  if ('serviceWorker' in navigator) {
    const register = navigator.serviceWorker.register.bind(navigator.serviceWorker);
    navigator.serviceWorker.register = (script, options) =>
      register(script === '/sw.js' ? new URL('./sw.js', location.href).href : script, options);
  }

  const toast = message => {
    const node = document.querySelector('#toast');
    node.textContent = message;
    node.className = 'show';
    setTimeout(() => { node.className = ''; }, 2500);
  };

  document.addEventListener('click', event => {
    const target = event.target instanceof Element ? event.target : null;
    const qrButton = target?.closest('button[data-a="qr"]');
    if (qrButton) {
      event.preventDefault();
      event.stopImmediatePropagation();
      const code = qrButton.dataset.c || '';
      const studentUrl = new URL(`./student.html?code=${encodeURIComponent(code)}`, location.href).href;
      const box = document.querySelector('#codebox');
      const card = document.createElement('div');
      card.className = 'card row';
      const qrHolder = document.createElement('div');
      qrHolder.className = 'qr';
      qrHolder.setAttribute('aria-label', `QR code for exam ${code}`);
      const details = document.createElement('div');
      const codeLabel = document.createElement('div');
      codeLabel.className = 'code';
      codeLabel.textContent = code;
      const note = document.createElement('p');
      note.className = 'muted';
      note.textContent = 'Students scan the QR code or type this code.';
      const link = document.createElement('a');
      link.className = 'btn';
      link.textContent = 'Open student demo';
      link.href = studentUrl;
      const download = document.createElement('a');
      download.className = 'btn';
      download.textContent = 'Download QR';
      download.href = '#';
      const share = document.createElement('button');
      share.className = 'alt';
      share.id = 'sh';
      share.textContent = 'Share';
      details.append(codeLabel, note, link, document.createTextNode(' '), download, document.createTextNode(' '), share);
      card.append(qrHolder, details);
      box.replaceChildren(card);

      if (window.QRCode) {
        new QRCode(qrHolder, {
          text: studentUrl,
          width: 200,
          height: 200,
          correctLevel: QRCode.CorrectLevel.M
        });
        const canvas = qrHolder.querySelector('canvas');
        if (canvas) {
          download.href = canvas.toDataURL('image/png');
          download.download = `examshield-${code}.png`;
        } else {
          const image = qrHolder.querySelector('img');
          if (image) {
            download.href = image.src;
            download.download = `examshield-${code}.png`;
          }
        }
      } else {
        qrHolder.textContent = 'QR library unavailable';
        qrHolder.style.display = 'grid';
        qrHolder.style.placeItems = 'center';
        qrHolder.style.background = '#eef3f8';
        qrHolder.style.fontSize = '0.9rem';
      }

      share.onclick = () => navigator.share
        ? navigator.share({ title: 'ExamShield exam', text: `Exam code ${code}`, url: studentUrl })
        : navigator.clipboard.writeText(studentUrl).then(() => toast('Link copied'));
      return;
    }
    const share = target?.closest('#sh');
    if (share) {
      event.preventDefault();
      event.stopImmediatePropagation();
      const code = document.querySelector('.code')?.textContent || '';
      const link = new URL('./student.html', location.href);
      link.searchParams.set('code', code);
      if (navigator.share) {
        navigator.share({ title: 'ExamShield exam', text: `Exam code ${code}`, url: link.href })
          .catch(() => toast(`Enter exam code ${code} in the student portal.`));
      } else if (navigator.clipboard?.writeText) {
        navigator.clipboard.writeText(link.href)
          .then(() => toast('Student demo link copied.'))
          .catch(() => toast(`Enter exam code ${code} in the student portal.`));
      } else {
        toast(`Enter exam code ${code} in the student portal.`);
      }
      return;
    }
    const download = target?.closest('a[download][href^="/api/exams/"]');
    if (download) {
      event.preventDefault();
      event.stopImmediatePropagation();
      window.fetch(download.href).then(response => response.json()).then(data => {
        const file = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
        const link = document.createElement('a');
        link.href = URL.createObjectURL(file);
        link.download = download.download;
        link.click();
        URL.revokeObjectURL(link.href);
      });
    }
  }, true);
})();
