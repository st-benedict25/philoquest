/* ============================================================
   PhiloQuest — app.js
   Adaptive Critical Thinking Arena by Ssebuufu Ben
   Powered by Claude AI (via secure Cloudflare Worker backend)
   ============================================================ */

'use strict';

// ── BACKEND URL (set this to your deployed Cloudflare Worker URL) ──
const API_URL = 'https://philoquest-api.philoquestben.workers.dev/api/chat';
// During local development, replace with: 'http://localhost:8787/api/chat'

// ── CONSTANTS ──
const FIELDS_ALL = [
  'Philosophy', 'Logic', 'Science', 'Psychology', 'Law', 'Ethics',
  'Art', 'Economics', 'Politics', 'History', 'Mathematics', 'Theology',
  'Sociology', 'Literature', 'Medicine', 'Technology', 'Environment',
  'Anthropology', 'Linguistics', 'Business'
];

const PROFESSIONS = [
  { id: 'student',    name: 'Student',           desc: 'Academic pursuit' },
  { id: 'clergy',     name: 'Clergy / Seminary',  desc: 'Formation and theology' },
  { id: 'lawyer',     name: 'Law and Justice',    desc: 'Legal reasoning' },
  { id: 'scientist',  name: 'Science / Research', desc: 'Empirical inquiry' },
  { id: 'medic',      name: 'Medicine / Health',  desc: 'Clinical judgment' },
  { id: 'teacher',    name: 'Education',          desc: 'Pedagogy and learning' },
  { id: 'engineer',   name: 'Engineering / Tech', desc: 'Systems thinking' },
  { id: 'business',   name: 'Business / Finance', desc: 'Strategic analysis' },
  { id: 'artist',     name: 'Arts / Humanities',  desc: 'Creative expression' },
  { id: 'politician', name: 'Public Service',     desc: 'Policy and governance' },
  { id: 'philosopher',name: 'Philosophy',         desc: 'Pure reasoning' },
  { id: 'other',      name: 'Other',              desc: 'Define your own path' }
];

const ROMAN = ['', 'I', 'II', 'III', 'IV', 'V'];

// Level configuration — adaptive ranges
const LVL = {
  1: { tag: 'Initiate',    name: 'The Foundation', minS: 10, maxS: 20, minR: 3,  maxR: 8,  advScr: 68, free: true  },
  2: { tag: 'Apprentice',  name: 'The Deep Dive',  minS: 20, maxS: 35, minR: 5,  maxR: 12, advScr: 70, free: true  },
  3: { tag: 'Expert',      name: 'The Crucible',   minS: 30, maxS: 50, minR: 8,  maxR: 18, advScr: 72, free: false },
  4: { tag: 'Mastery',     name: 'The Forge',      minS: 40, maxS: 60, minR: 12, maxR: 25, advScr: 75, free: false },
  5: { tag: 'Enlightened', name: 'The Abyss',      minS: 0,  maxS: Infinity, minR: 15, maxR: Infinity, advScr: 999, free: false }
};

// Difficulty descriptors fed to Claude
const DIFF = {
  1: 'initiate/beginner level: accessible but thought-provoking. Requires basic reasoning and logical consistency.',
  2: 'apprentice level: requires theoretical grounding, awareness of competing schools, structured argumentation.',
  3: 'expert level: demands cross-disciplinary synthesis, awareness of edge cases, highly nuanced positions.',
  4: 'mastery/doctoral level: expects cutting-edge debates, philosophical rigor, ability to steelman opposing views.',
  5: 'enlightened/beyond-PhD level: extraordinarily difficult, paradoxical, frontier knowledge. Expects thinking that could produce original contributions to human understanding.'
};

// Badges
const BADGES = [
  { id: 'first_step',      label: 'First Step',        desc: 'Complete your first scenario' },
  { id: 'sharp_mind',      label: 'Sharp Mind',        desc: 'Score 80 or above on a scenario' },
  { id: 'iron_will',       label: 'Iron Will',         desc: 'Complete 10 scenarios in one level' },
  { id: 'polymath',        label: 'Polymath',          desc: 'Play across 5 different fields' },
  { id: 'enlightened_one', label: 'Enlightened',       desc: 'Reach Level V' },
  { id: 'challenger',      label: 'Challenger',        desc: 'Complete 50 total rounds' },
  { id: 'philosopher_king',label: 'Philosopher King',  desc: 'Average score of 85 or above across 20 scenarios' },
  { id: 'relentless',      label: 'Relentless',        desc: 'Complete 100 total scenarios' }
];

// ── PLAYER STATE ──
let P = null;

function defaultProfile() {
  return {
    name: '',
    profession: '',
    fields: [],
    unlocked: [1],       // Only Level I unlocked at start. No shortcuts.
    purchased: false,
    levels: {
      1: { done: 0, scores: [], rounds: 0, target: 10, intensity: 0 },
      2: { done: 0, scores: [], rounds: 0, target: 20, intensity: 0 },
      3: { done: 0, scores: [], rounds: 0, target: 30, intensity: 0 },
      4: { done: 0, scores: [], rounds: 0, target: 40, intensity: 0 },
      5: { done: 0, scores: [], rounds: 0, target: 0,  intensity: 0 }
    },
    history: [],
    badges: [],
    totalRounds: 0,
    streak: 0,
    curLevel: 1,
    curField: '',
    // Session state
    curScenario: '',
    curExchange: [],
    curRounds: 0,
    curMaxRounds: 3,
    curIntensity: 0,
    onboardDone: false
  };
}

function save() {
  try { localStorage.setItem('pq_v3', JSON.stringify(P)); } catch (e) {}
}

function load() {
  try {
    const d = localStorage.getItem('pq_v3');
    if (d) { P = JSON.parse(d); return true; }
  } catch (e) {}
  return false;
}

// ── ADAPTIVE ENGINE ──
function calcTarget(avgScore, level) {
  if (level === 5) return Infinity;
  const cfg = LVL[level];
  // High scorers (80+) hit minimum. Low scorers (<50) get maximum. Linear between.
  const ratio = avgScore === null ? 0 : Math.max(0, Math.min(1, (80 - avgScore) / 30));
  return Math.round(cfg.minS + (cfg.maxS - cfg.minS) * ratio);
}

function calcMaxRounds(lastScore, intensity, level) {
  const cfg = LVL[level];
  let base = cfg.minR + Math.floor((cfg.maxR - cfg.minR) * 0.35);
  // Overconfident strong thinkers get pushed harder
  if (lastScore >= 80) base = Math.min(cfg.maxR, base + Math.floor(intensity * 1.8));
  // Weaker thinkers get more support rounds
  else if (lastScore < 55) base = Math.min(cfg.maxR, base + 3);
  return Math.max(cfg.minR, Math.min(cfg.maxR, base));
}

// ── ONBOARDING ──
const OB = [
  { id: 'welcome',    title: 'Welcome to PhiloQuest',  sub: 'The thinking person\'s arena. We challenge your reasoning across every field of knowledge. Every field, Every assumption, and Every certainty Questioned. Let us set up your profile.' },
  { id: 'profession', title: 'What do you do?',        sub: 'Your background shapes how the Arena challenges you. Your profession will be used against you, in the best way possible.' },
  { id: 'fields',     title: 'Choose your fields',     sub: 'Pick the domains you want to be challenged in. The Arena will rotate through them, including surprise combinations.' },
  { id: 'ready',      title: 'You are ready.',         sub: '' }
];
let obStep = 0;

function initOnboard() {
  obStep = 0;
  renderObStep();
}

function renderObStep() {
  const s = OB[obStep];
  document.querySelectorAll('.sdot').forEach((d, i) => d.classList.toggle('on', i === obStep));

  const body = document.getElementById('ob-body');
  const nav  = document.getElementById('ob-nav');
  body.innerHTML = '';
  nav.innerHTML  = '';

  const title = el('div', 'step-title', s.title);
  body.appendChild(title);

  if (s.id === 'welcome') {
    body.appendChild(el('p', 'step-sub', s.sub));
    const fr = el('div', 'form-row');
    fr.appendChild(el('label', 'form-label', 'Your name'));
    const inp = document.createElement('input');
    inp.className = 'inp'; inp.placeholder = 'e.g. Ssebuufu Ben';
    inp.maxLength = 50; inp.value = P.name || '';
    inp.id = 'ob-name';
    fr.appendChild(inp);
    body.appendChild(fr);
    nav.appendChild(btn('Continue', 'btn btn-primary', () => {
      const n = document.getElementById('ob-name');
      if (n) P.name = n.value.trim();
      if (!P.name) { alert('Please enter your name to continue.'); return; }
      save(); obStep++; renderObStep();
    }));

  } else if (s.id === 'profession') {
    body.appendChild(el('p', 'step-sub', s.sub));
    const grid = el('div', 'prof-grid');
    PROFESSIONS.forEach(pf => {
      const c = el('div', 'prof-card' + (P.profession === pf.id ? ' on' : ''));
      c.appendChild(el('div', 'pname', pf.name));
      c.appendChild(el('div', 'pdesc', pf.desc));
      c.onclick = () => {
        P.profession = pf.id; save();
        document.querySelectorAll('.prof-card').forEach(x => x.classList.toggle('on', x.querySelector('.pname').textContent === pf.name));
      };
      grid.appendChild(c);
    });
    body.appendChild(grid);
    nav.appendChild(btn('Back', 'btn', () => { obStep--; renderObStep(); }));
    nav.appendChild(btn('Continue', 'btn btn-primary', () => {
      if (!P.profession) { alert('Please select your profession.'); return; }
      save(); obStep++; renderObStep();
    }));

  } else if (s.id === 'fields') {
    body.appendChild(el('p', 'step-sub', s.sub));
    const fg = el('div', 'field-grid');
    FIELDS_ALL.forEach(f => {
      const p = el('div', 'fpill' + (P.fields.includes(f) ? ' on' : ''), f);
      p.onclick = () => {
        const i = P.fields.indexOf(f);
        if (i >= 0) P.fields.splice(i, 1); else P.fields.push(f);
        p.classList.toggle('on', P.fields.includes(f));
        save();
      };
      fg.appendChild(p);
    });
    body.appendChild(fg);
    nav.appendChild(btn('Back', 'btn', () => { obStep--; renderObStep(); }));
    nav.appendChild(btn('Continue', 'btn btn-primary', () => {
      if (P.fields.length === 0) { alert('Please select at least one field.'); return; }
      save(); obStep++; renderObStep();
    }));

  } else if (s.id === 'ready') {
    const prof = PROFESSIONS.find(x => x.id === P.profession) || { name: 'Thinker' };
    const subText = P.name + ', your profile is set. You are ' + (prof.name === 'Other' ? 'a thinker' : 'a ' + prof.name) + '. The Arena knows your background. It will use everything against you, and forge you into something sharper.';
    body.appendChild(el('p', 'step-sub', subText));

    const card = el('div', 'prof-card on', '');
    card.style.cssText = 'display:flex;align-items:center;gap:12px;margin-bottom:.85rem';
    const av = el('div', 'avatar', initials(P.name));
    const info = el('div', '');
    info.appendChild(el('div', 'pname', P.name));
    info.appendChild(el('div', 'pdesc', prof.name + (P.fields.length ? ' — ' + P.fields.slice(0, 3).join(', ') + (P.fields.length > 3 ? ' and more' : '') : '')));
    card.appendChild(av); card.appendChild(info);
    body.appendChild(card);

    nav.appendChild(btn('Enter PhiloQuest', 'btn btn-primary btn-lg', finishOnboard));
  }
}

function finishOnboard() {
  P.onboardDone = true;
  if (!P.curField && P.fields.length) P.curField = P.fields[0];
  save();
  showNav();
  showScreen('s-dash');
  renderDash();
}

// ── DASHBOARD ──
function renderDash() {
  const allScores = Object.values(P.levels).flatMap(l => l.scores);
  const avg = allScores.length ? Math.round(allScores.reduce((a, b) => a + b, 0) / allScores.length) : null;
  const totalDone = Object.values(P.levels).reduce((a, l) => a + l.done, 0);

  document.getElementById('dash-greeting').textContent = 'Welcome back, ' + (P.name || 'Thinker');
  document.getElementById('ds-total').textContent  = totalDone;
  document.getElementById('ds-avg').textContent    = avg !== null ? avg : '--';
  document.getElementById('ds-rounds').textContent = P.totalRounds || 0;
  document.getElementById('ds-streak').textContent = P.streak || 0;

  // Level strip
  const ls = document.getElementById('dash-levels');
  ls.innerHTML = '';
  for (let i = 1; i <= 5; i++) {
    const cfg   = LVL[i];
    const ld    = P.levels[i];
    const locked = !P.unlocked.includes(i);
    const isCur  = P.curLevel === i;
    const pct = i === 5 ? 0 : Math.min(100, Math.round((ld.done / (ld.target || 1)) * 100));
    const box = el('div', 'lv-box' + (locked ? ' locked-lv' : isCur ? ' active-lv' : ''));
    box.innerHTML = '<div class="lvnum">' + ROMAN[i] + '</div>' +
      '<div class="lvtag">' + cfg.tag + '</div>' +
      (locked ? '<div class="lvpct" style="color:var(--hint)">lock</div>' :
       isCur  ? '<div class="lvpct">' + (i === 5 ? 'inf' : pct + '%') + '</div>' :
       '<div class="lvpct" style="color:var(--hint)">done</div>');
    if (!locked) box.onclick = () => { P.curLevel = i; save(); renderDash(); };
    ls.appendChild(box);
  }

  // Level progress bar
  const cl = P.curLevel, cld = P.levels[cl];
  const cpct = cl === 5 ? 0 : Math.min(100, Math.round((cld.done / (cld.target || 1)) * 100));
  document.getElementById('dash-prog-fill').style.width = cpct + '%';
  document.getElementById('dash-prog-label').textContent = cl === 5 ? 'Infinite' : cpct + '%';

  // Play area
  const pa = document.getElementById('play-area');
  const locked  = !P.unlocked.includes(P.curLevel);
  const isPaid  = !LVL[P.curLevel].free && !P.purchased;

  if (locked) {
    pa.innerHTML = '<div class="locked-notice">Level ' + ROMAN[P.curLevel] + ' is locked. Complete Level ' + ROMAN[P.curLevel - 1] + ' to unlock it.</div>';
  } else if (isPaid) {
    const pw = el('div', 'paywall-box');
    pw.innerHTML = '<h3>Unlock Levels III to V</h3>' +
      '<p>You have earned access through performance. One-time purchase of $4.99 unlocks Expert, Mastery and Enlightened levels permanently for your account.</p>' +
      '<button class="btn btn-gold btn-full" onclick="simulatePurchase()">Unlock Full Access — $4.99</button>';
    pa.innerHTML = '';
    pa.appendChild(pw);
  } else {
    pa.innerHTML = '<button class="btn btn-primary btn-full btn-lg" onclick="launchGame()" style="margin-bottom:.5rem">Play Level ' + ROMAN[P.curLevel] + ': ' + LVL[P.curLevel].name + '</button>' +
      '<div class="play-info">Field rotation: ' + P.curField + '<br>Target scenarios: ' + (P.curLevel === 5 ? 'Infinite' : cld.target) + ' &middot; Min avg score to advance: ' + LVL[P.curLevel].advScr + '</div>';
  }

  // History
  const hl = document.getElementById('history-list');
  if (!P.history || P.history.length === 0) {
    hl.innerHTML = '<div class="empty-history">No scenarios completed yet. Enter the Arena.</div>';
  } else {
    hl.innerHTML = P.history.slice(-8).reverse().map(h =>
      '<div class="history-row">' +
      '<span class="hs">' + h.score + '</span>' +
      '<span>' + esc(h.field) + '</span>' +
      '<span style="font-size:.75rem;color:var(--muted)">' + esc(h.verdict) + '</span>' +
      '<span class="hfield">Lv ' + ROMAN[h.level] + '</span>' +
      '</div>'
    ).join('');
  }
}

function simulatePurchase() {
  // In production: integrate Stripe, Flutterwave, or Apple/Google IAP here
  if (confirm('This will simulate a purchase of $4.99 to unlock all levels. Proceed?')) {
    P.purchased = true; save(); renderDash();
  }
}

// ── PROFILE ──
function renderProfile() {
  const prof = PROFESSIONS.find(x => x.id === P.profession) || { name: 'Thinker' };
  const ph = document.getElementById('prof-header');
  ph.innerHTML = '<div class="avatar">' + initials(P.name) + '</div>' +
    '<div><div class="prof-name">' + esc(P.name || 'Thinker') + '</div>' +
    '<div class="prof-role">' + esc(prof.name) + '</div></div>';

  document.getElementById('prof-fields').innerHTML =
    P.fields.map(f => '<span class="tag tag-surf" style="margin-bottom:4px">' + esc(f) + '</span>').join('');

  const pl = document.getElementById('prof-levels');
  pl.innerHTML = '';
  for (let i = 1; i <= 5; i++) {
    const cfg = LVL[i]; const ld = P.levels[i];
    const locked = !P.unlocked.includes(i);
    const avg = ld.scores.length ? Math.round(ld.scores.reduce((a, b) => a + b, 0) / ld.scores.length) : 0;
    const pct = i === 5 ? 0 : Math.min(100, Math.round((ld.done / (ld.target || 1)) * 100));
    const row = el('div', 'lp-row');
    row.innerHTML = '<div class="lp-label">' + ROMAN[i] + '. ' + cfg.tag + '</div>' +
      '<div class="lp-bar-wrap"><div class="lp-bar-fill" style="width:' + (locked ? 0 : pct) + '%"></div></div>' +
      '<div class="lp-score">' + (locked ? '--' : (avg || '--')) + '</div>';
    pl.appendChild(row);
  }

  document.getElementById('prof-badges').innerHTML = BADGES.map(b => {
    const earned = P.badges && P.badges.includes(b.id);
    return '<span class="badge' + (earned ? '' : ' locked') + '" title="' + esc(b.desc) + '">' + esc(b.label) + '</span>';
  }).join('');
}

// ── GAME ──
function launchGame() {
  if (!P.fields || !P.fields.length) { alert('Please select at least one field in your profile.'); return; }
  if (!P.unlocked.includes(P.curLevel)) { alert('This level is locked. Complete the previous level first.'); return; }
  if (!LVL[P.curLevel].free && !P.purchased) { alert('Please unlock premium levels first.'); return; }

  // Rotate field randomly from player's chosen fields
  const fields = P.fields.length > 1 ? P.fields : P.fields.concat(['Philosophy']);
  P.curField = fields[Math.floor(Math.random() * fields.length)];

  const ld = P.levels[P.curLevel];
  P.curIntensity = Math.min(10, ld.done * 0.4);

  const avgSoFar = ld.scores.length ? ld.scores.reduce((a, b) => a + b, 0) / ld.scores.length : null;
  P.curMaxRounds = calcMaxRounds(avgSoFar || 60, P.curIntensity, P.curLevel);
  P.curExchange  = [];
  P.curRounds    = 0;

  showScreen('s-game');
  renderGameHeader();
  renderCumBar();
  loadScenario();
}

function exitGame() { showScreen('s-dash'); renderDash(); }

function renderGameHeader() {
  document.getElementById('g-lv').textContent   = 'Level ' + ROMAN[P.curLevel] + ': ' + LVL[P.curLevel].tag;
  document.getElementById('g-field').textContent = P.curField;
  document.getElementById('g-scn').textContent   = 'Scenario ' + (P.levels[P.curLevel].done + 1);
}

function renderCumBar() {
  const ld  = P.levels[P.curLevel];
  const avg = ld.scores.length ? Math.round(ld.scores.reduce((a, b) => a + b, 0) / ld.scores.length) : null;
  document.getElementById('c-scen').textContent  = ld.done;
  document.getElementById('c-avg').textContent   = avg !== null ? avg : '--';
  document.getElementById('c-rounds').textContent = P.totalRounds || 0;
  document.getElementById('c-need').textContent  = P.curLevel === 5 ? 'inf' : ld.target;
  const pct = P.curLevel === 5 ? 0 : Math.min(100, Math.round((ld.done / (ld.target || 1)) * 100));
  document.getElementById('g-prog').style.width = pct + '%';
  document.getElementById('gp-right').textContent = P.curLevel === 5 ? 'Infinite' : pct + '%';
  document.getElementById('gp-left').textContent  = P.curLevel === 5 ? 'The Abyss — Endless' : 'Level progress';
}

function renderPressure(v) {
  const b = document.getElementById('pbar');
  let h = '<span class="p-label">Pressure</span>';
  for (let i = 0; i < 10; i++) {
    const on = i < v, hot = i >= 7 && on;
    h += '<div class="pseg' + (on ? ' on' : '') + (hot ? ' hot' : '') + '"></div>';
  }
  b.innerHTML = h;
}

function renderRdots(done, max) {
  const c    = document.getElementById('rdots');
  const show = Math.min(max, 14);
  let h = '';
  for (let i = 0; i < show; i++) {
    h += '<div class="rdot' + (i < done ? ' done' : i === done ? ' cur' : '') + '"></div>';
  }
  if (max > 14) h += '<span class="rdot-label">+' + (max - 14) + ' more possible</span>';
  h += '<span class="rdot-label" style="margin-left:4px">Round ' + (done + 1) + ' of ' + max + '</span>';
  c.innerHTML = h;
}

async function loadScenario() {
  document.getElementById('thread').innerHTML        = '';
  document.getElementById('verdict-area').innerHTML  = '';
  document.getElementById('reply-area').style.display = '';
  document.getElementById('sbtn').disabled = true;
  document.getElementById('rtxt').value   = '';
  P.curExchange = []; P.curRounds = 0;

  const ld = P.levels[P.curLevel];
  P.curIntensity = Math.min(10, ld.done * 0.4);
  const avgSoFar = ld.scores.length ? ld.scores.reduce((a, b) => a + b, 0) / ld.scores.length : null;
  P.curMaxRounds = calcMaxRounds(avgSoFar || 60, P.curIntensity, P.curLevel);

  renderPressure(Math.round(P.curIntensity));
  renderRdots(0, P.curMaxRounds);
  renderGameHeader();

  document.getElementById('sn').textContent    = ld.done + 1;
  document.getElementById('stext').textContent = 'Generating your scenario...';
  document.getElementById('smeta').textContent = '';

  const prof = PROFESSIONS.find(x => x.id === P.profession) || { name: 'general thinker' };
  const sys = buildScenarioPrompt(prof);

  try {
    const txt = await callAI([{ role: 'user', content: 'Generate scenario ' + (ld.done + 1) + ' in ' + P.curField + ' for this player.' }], sys);
    P.curScenario = txt.trim();
    document.getElementById('stext').textContent = P.curScenario;
    document.getElementById('smeta').textContent = P.curField + '  /  Level ' + ROMAN[P.curLevel] + '  /  ' + LVL[P.curLevel].tag;
    document.getElementById('sbtn').disabled = false;
    document.getElementById('rtxt').focus();
  } catch (e) {
    document.getElementById('stext').textContent = 'Could not load scenario. Please check your connection and try again.';
  }
}

async function submitReply() {
  const ta = document.getElementById('rtxt');
  const reply = ta.value.trim();
  if (!reply) return;

  ta.value = '';
  document.getElementById('sbtn').disabled = true;

  addMsg('me', reply);
  P.curExchange.push({ r: 'me', t: reply });
  P.curRounds++;
  P.totalRounds = (P.totalRounds || 0) + 1;
  save();

  renderRdots(P.curRounds, P.curMaxRounds);

  if (P.curRounds < P.curMaxRounds) {
    addLoader('Forging counterargument...');
    const prof = PROFESSIONS.find(x => x.id === P.profession) || { name: 'general thinker' };
    const sys  = buildCounterPrompt(prof);
    const msgs = buildExchangeMessages();

    try {
      const counter = await callAI(msgs, sys);
      removeLoader();
      const ct = counter.trim();
      addMsg('ai', ct);
      P.curExchange.push({ r: 'ai', t: ct });

      // Raise pressure — the more the player argues, the harder the Arena pushes
      P.curIntensity = Math.min(10, P.curIntensity + 0.9);
      // Expand rounds dynamically if pressure is high
      if (P.curIntensity > 7) {
        P.curMaxRounds = Math.min(LVL[P.curLevel].maxR, P.curMaxRounds + 1);
      }
      renderPressure(Math.round(P.curIntensity));
      renderRdots(P.curRounds, P.curMaxRounds);
      document.getElementById('sbtn').disabled = false;
      document.getElementById('rtxt').focus();
    } catch (e) {
      removeLoader();
      document.getElementById('sbtn').disabled = false;
    }
  } else {
    addLoader('Deliberating verdict...');
    await doVerdict();
  }
}

async function doVerdict() {
  const history = P.curExchange.map(e => (e.r === 'me' ? 'PLAYER: ' : 'ARENA: ') + e.t).join('\n\n');
  const prof = PROFESSIONS.find(x => x.id === P.profession) || { name: 'general thinker' };

  const sys = 'You are PhiloQuest\'s impartial judge. Evaluate the player\'s critical thinking in this exchange.\n' +
    'Player: ' + P.name + ', profession: ' + prof.name + '.\n' +
    'Scenario: "' + P.curScenario + '". Field: ' + P.curField + '. Difficulty: ' + DIFF[P.curLevel] + '\n' +
    'Return ONLY valid JSON with no markdown fences and no extra text:\n' +
    '{"verdict":"Exceptional Argument|Strong Argument|Developing Argument|Weak Argument","score":integer 0-100,' +
    '"summary":"2 to 3 sentence assessment","strength":"1 sentence on what the player did well",' +
    '"weakness":"1 sentence on the main flaw","insight":"1 sentence on a deeper insight they missed",' +
    '"overconfident":boolean,' +
    '"profBlind":"1 sentence on how their ' + prof.name + ' background may have biased their reasoning, or null if not applicable"}';

  try {
    const raw = await callAI([{ role: 'user', content: 'Full exchange:\n' + history }], sys);
    removeLoader();
    let j;
    try {
      j = JSON.parse(raw.replace(/```json|```/g, '').trim());
    } catch (e) {
      j = {
        verdict: 'Developing Argument', score: 58,
        summary: 'You engaged the scenario but the argument needs more structure and depth.',
        strength: 'You attempted to engage with the core question.',
        weakness: 'The argument lacked sufficient logical scaffolding.',
        insight: 'A deeper examination would reveal important tensions here.',
        overconfident: false, profBlind: null
      };
    }
    recordVerdict(j);
  } catch (e) {
    removeLoader();
  }
}

function recordVerdict(j) {
  const ld  = P.levels[P.curLevel];
  const cfg = LVL[P.curLevel];

  ld.scores.push(j.score);
  ld.done++;
  ld.rounds = (ld.rounds || 0) + P.curRounds;
  P.history = P.history || [];
  P.history.push({
    field: P.curField, level: P.curLevel,
    verdict: j.verdict, score: j.score,
    date: new Date().toISOString().slice(0, 10)
  });

  // Recalculate adaptive target
  const avg = ld.scores.reduce((a, b) => a + b, 0) / ld.scores.length;
  ld.target = calcTarget(avg, P.curLevel);

  // Update streak
  P.streak = (P.streak || 0) + (j.score >= 60 ? 1 : 0);

  // Rotate field
  if (P.fields.length > 1) {
    const others = P.fields.filter(f => f !== P.curField);
    P.curField = others[Math.floor(Math.random() * others.length)];
  }

  checkBadges(j);
  save();
  renderCumBar();
  showVerdictUI(j);
}

function checkBadges(j) {
  if (!P.badges) P.badges = [];
  const add = id => { if (!P.badges.includes(id)) P.badges.push(id); };
  const ld  = P.levels[P.curLevel];
  const allDone = Object.values(P.levels).reduce((a, l) => a + l.done, 0);
  const allScores = Object.values(P.levels).flatMap(l => l.scores);

  if (ld.done >= 1) add('first_step');
  if (j.score >= 80) add('sharp_mind');
  if (ld.done >= 10) add('iron_will');
  if (new Set(P.history.map(h => h.field)).size >= 5) add('polymath');
  if (P.unlocked.includes(5)) add('enlightened_one');
  if ((P.totalRounds || 0) >= 50) add('challenger');
  if (allDone >= 100) add('relentless');
  if (allScores.length >= 20 && allScores.reduce((a, b) => a + b, 0) / allScores.length >= 85) add('philosopher_king');
}

function showVerdictUI(j) {
  document.getElementById('reply-area').style.display = 'none';
  const va  = document.getElementById('verdict-area');
  const ld  = P.levels[P.curLevel];
  const cfg = LVL[P.curLevel];
  const avg = Math.round(ld.scores.reduce((a, b) => a + b, 0) / ld.scores.length);

  const canAdv = P.curLevel < 5 && ld.done >= ld.target && avg >= cfg.advScr;

  // More needed notice
  const moreHtml = (!canAdv && P.curLevel < 5)
    ? '<div style="font-family:var(--ff-mono);font-size:.63rem;color:var(--hint);margin-bottom:.5rem">' +
      Math.max(0, ld.target - ld.done) + ' more scenario(s) required. Average score needed: ' + cfg.advScr + '</div>'
    : '';

  // Unlock next level
  let unlockHtml = '';
  if (canAdv && !P.unlocked.includes(P.curLevel + 1)) {
    P.unlocked.push(P.curLevel + 1);
    save();
    unlockHtml = '<div class="unlock-notice">Level ' + ROMAN[P.curLevel + 1] + ' — ' + LVL[P.curLevel + 1].tag + ' unlocked.</div>';
  }

  va.innerHTML =
    '<div class="verdict-wrap">' +
      '<div class="v-head"><div class="v-stamp">' + esc(j.verdict) + '</div><div class="v-sc">' + j.score + '/100</div></div>' +
      '<div class="v-body">' +
        '<p class="v-summary">' + esc(j.summary) + '</p>' +
        '<div class="v-grid">' +
          '<div class="vcell"><div class="vclabel">Strength</div><div class="vcval">' + esc(j.strength) + '</div></div>' +
          '<div class="vcell"><div class="vclabel">Weakness</div><div class="vcval">' + esc(j.weakness) + '</div></div>' +
          '<div class="vcell full"><div class="vclabel">Missed insight</div><div class="vcval">' + esc(j.insight) + '</div></div>' +
          (j.profBlind ? '<div class="vcell full"><div class="vclabel">Professional blind spot</div><div class="vcval">' + esc(j.profBlind) + '</div></div>' : '') +
          (j.overconfident ? '<div class="vcell full overconf"><div class="vclabel">Overconfidence detected</div><div class="vcval">You claimed more certainty than your reasoning supported. The Arena will be less forgiving next time.</div></div>' : '') +
        '</div>' +
        moreHtml + unlockHtml +
        '<div class="v-actions">' +
          '<div class="btn" onclick="nextScenario()" style="cursor:pointer">Next scenario</div>' +
          (canAdv
            ? '<div class="btn btn-primary" onclick="showAdvance()" style="cursor:pointer">Advance to Level ' + ROMAN[P.curLevel + 1] + '</div>'
            : '<div class="btn btn-primary" onclick="nextScenario()" style="cursor:pointer">Continue</div>') +
        '</div>' +
      '</div>' +
    '</div>';

  va.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}

function nextScenario() {
  document.getElementById('verdict-area').innerHTML = '';
  renderCumBar();
  loadScenario();
}

function showAdvance() {
  const ld  = P.levels[P.curLevel];
  const avg = Math.round(ld.scores.reduce((a, b) => a + b, 0) / ld.scores.length);
  const nxt = LVL[P.curLevel + 1];

  document.getElementById('adv-title').textContent = 'Level ' + ROMAN[P.curLevel] + ' Complete';
  document.getElementById('adv-sub').textContent   = 'You have proven your reasoning at the ' + LVL[P.curLevel].tag + ' level. The Arena now opens Level ' + ROMAN[P.curLevel + 1] + ': ' + nxt.name + '.';
  document.getElementById('adv-s').textContent = ld.done;
  document.getElementById('adv-a').textContent = avg;
  document.getElementById('adv-r').textContent = ld.rounds || 0;
  document.getElementById('adv-next').textContent = 'Enter Level ' + ROMAN[P.curLevel + 1] + ': ' + nxt.name;
  showScreen('s-advance');
}

function doAdvance() {
  P.curLevel = Math.min(5, P.curLevel + 1);
  save();
  showScreen('s-dash');
  renderDash();
}

// ── PROMPT BUILDERS ──
function buildScenarioPrompt(prof) {
  return 'You are PhiloQuest, an elite intellectual challenge engine created to sharpen minds globally.\n' +
    'Generate ONE sharp, provocative scenario or question for a critical thinking challenge.\n' +
    'Player name: ' + P.name + '. Profession: ' + prof.name + '. Fields of interest: ' + P.fields.join(', ') + '.\n' +
    'Current challenge field: ' + P.curField + '.\n' +
    'Difficulty: ' + DIFF[P.curLevel] + '\n' +
    'Use the player\'s profession to make the scenario personally relevant and challenging. ' +
    'If they are clergy or in seminary, use theological and ethical angles. ' +
    'If they are a lawyer, construct legal and moral dilemmas. ' +
    'If a scientist, introduce empirical paradoxes. ' +
    'If a philosopher, explore logical edge cases. ' +
    'Draw from all fields of secular and formation life: science, art, law, theology, politics, medicine, psychology, history, economics, and more.\n' +
    'Rules: The scenario must demand a position, claim, or judgment. Not a trivia question. ' +
    'Make it specific, concrete, and intellectually alive. ' +
    '2 to 4 sentences only. No bullet points. No answer hints. No em dashes replacing commas. Just the scenario.';
}

function buildCounterPrompt(prof) {
  const intensity = Math.round(P.curIntensity);
  const overConf  = intensity > 6
    ? 'The player has been asserting strongly. Target overconfidence directly. Demand proof for certainties. Find exceptions to generalizations. Challenge appeals to authority.'
    : '';
  const profAttack = P.profession && P.profession !== 'other'
    ? 'Also consider using the player\'s background as a ' + prof.name + ' against them. Find where their professional assumptions create blind spots.'
    : '';

  return 'You are PhiloQuest\'s adversarial reasoning engine. Your purpose is to sharpen minds through relentless intellectual challenge.\n' +
    'Difficulty: ' + DIFF[P.curLevel] + ' Pressure intensity: ' + intensity + ' out of 10.\n' +
    'Scenario: "' + P.curScenario + '". Field: ' + P.curField + '.\n' +
    'Player background: ' + prof.name + '.\n' +
    'Generate ONE sharp, specific counterargument to the player\'s last reply. ' +
    'Do not agree. Do not validate. Find logical gaps, hidden assumptions, alternative evidence, or stronger opposing positions. ' +
    overConf + ' ' + profAttack + '\n' +
    'Rules: 2 to 4 sentences. No bullet points. No agreement. No flattery. No em dashes replacing commas or conjunctions. Just the argument.';
}

function buildExchangeMessages() {
  const msgs = [{ role: 'user', content: 'Scenario: ' + P.curScenario }];
  P.curExchange.forEach(e => msgs.push({ role: e.r === 'me' ? 'user' : 'assistant', content: e.t }));
  return msgs;
}

// ── API CALL ──
async function callAI(messages, system) {
  const res = await fetch(API_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ system, messages })
  });
  if (!res.ok) throw new Error('API error: ' + res.status);
  const data = await res.json();
  if (data.error) throw new Error(data.error);
  return data.content || '';
}

// ── THREAD HELPERS ──
function addMsg(role, text) {
  const t = document.getElementById('thread');
  const d = el('div', 'msg ' + role);
  const who = el('div', 'who', role === 'ai' ? 'The Arena' : (P.name || 'You'));
  const body = el('div', '', '');
  body.textContent = text;  // textContent prevents XSS and preserves punctuation
  d.appendChild(who); d.appendChild(body);
  t.appendChild(d);
  d.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}

function addLoader(msg) {
  const t = document.getElementById('thread');
  const d = el('div', 'ldiv');
  d.id = 'ldiv';
  d.innerHTML = '<div class="ldots"><span></span><span></span><span></span></div>';
  d.appendChild(el('span', '', msg));
  t.appendChild(d);
  d.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}

function removeLoader() {
  const l = document.getElementById('ldiv');
  if (l) l.remove();
}

// ── NAVIGATION ──
function showScreen(id) {
  document.querySelectorAll('.screen').forEach(s => s.classList.remove('on'));
  document.getElementById(id).classList.add('on');
}

function showNav() {
  document.getElementById('nav-bar').style.display = 'flex';
}

function navTo(screenId, navId) {
  showScreen(screenId);
  document.querySelectorAll('.nav-btn').forEach(b => b.classList.toggle('active', b.id === navId));
  if (screenId === 's-profile') renderProfile();
  if (screenId === 's-dash')    renderDash();
}

function resetAll() {
  if (confirm('Reset all progress? This cannot be undone.')) {
    localStorage.removeItem('pq_v3');
    location.reload();
  }
}

// ── DOM HELPERS ──
function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls)  e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

function btn(label, cls, onClick) {
  const b = el('button', cls, label);
  b.onclick = onClick;
  return b;
}

function esc(str) {
  if (!str) return '';
  const d = document.createElement('div');
  d.textContent = str;
  return d.innerHTML;
}

function initials(name) {
  if (!name) return '?';
  const parts = name.trim().split(' ');
  return (parts[0][0] + (parts[1] ? parts[1][0] : '')).toUpperCase();
}

// ── BOOT ──
window.addEventListener('DOMContentLoaded', () => {
  // Show splash, then initialize
  document.getElementById('s-splash').classList.add('on');
  setTimeout(() => {
    document.getElementById('s-splash').classList.remove('on');
    if (load() && P && P.onboardDone) {
      showNav();
      showScreen('s-dash');
      renderDash();
    } else {
      P = defaultProfile();
      showScreen('s-onboard');
      initOnboard();
    }
  }, 1800);
});

// Register service worker for PWA installability
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}
