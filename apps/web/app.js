/* LaborAr SPA — app.js */

document.addEventListener('DOMContentLoaded', function () {

  /* ── CURSOR ── */
  const cursor = document.getElementById('cursor');
  const cursorRing = document.getElementById('cursorRing');
  let cx = 0, cy = 0, rx = 0, ry = 0;

  document.addEventListener('mousemove', e => {
    cx = e.clientX; cy = e.clientY;
    if (cursor) cursor.style.transform = `translate(${cx - 5}px, ${cy - 5}px)`;
  });

  (function animRing() {
    rx += (cx - rx) * 0.12;
    ry += (cy - ry) * 0.12;
    if (cursorRing) cursorRing.style.transform = `translate(${rx - 18}px, ${ry - 18}px)`;
    requestAnimationFrame(animRing);
  })();

  /* IDEBAR MÓVIL */
  window.toggleSidebar = function () {
    const sidebar = document.getElementById('app-sidebar');
    const overlay = document.getElementById('sidebar-overlay');
    const toggles = document.querySelectorAll('.menu-toggle');
    if (!sidebar) return;
    const isOpen = sidebar.classList.contains('open');
    if (isOpen) {
      sidebar.classList.remove('open');
      overlay.classList.remove('visible');
      toggles.forEach(t => t.classList.remove('open'));
    } else {
      sidebar.classList.add('open');
      overlay.classList.add('visible');
      toggles.forEach(t => t.classList.add('open'));
    }
  };

  window.closeSidebar = function () {
    const sidebar = document.getElementById('app-sidebar');
    const overlay = document.getElementById('sidebar-overlay');
    sidebar.classList.remove('open');
    overlay.classList.remove('visible');
    document.querySelectorAll('.menu-toggle').forEach(t => t.classList.remove('open'));
  };

  // Cerrar sidebar al navegar en móvil
  document.querySelectorAll('.sb-item[data-nav]').forEach(item => {
    item.addEventListener('click', closeSidebar);
  });

  // Cerrar con tecla Escape
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape') closeSidebar();
  });
  const APP_PAGES = ['dashboard', 'empleados', 'asistencia', 'horarios', 'recursos', 'flujos', 'analytics', 'alertas', 'reportes', 'integraciones', 'ajustes'];
  const AUTH_PAGES = ['login', 'register', 'forgot-password', 'reset-password'];
  const ALL_PAGES = [...APP_PAGES, 'contacto', 'terminos', 'privacidad', ...AUTH_PAGES];

  /* AUTH — Estado y configuración */
  const AUTH_URL = 'http://localhost:3001';
  const AUTH_ENABLED = true;
  let accessToken = null;
  let currentUser = null;

  // Access token vive solo en memoria — nunca en localStorage/sessionStorage (T-02)
  function saveToken(t) { accessToken = t; }
  function loadToken() { return accessToken; }
  function clearToken() { accessToken = null; }
  window.getAccessToken = loadToken;

  async function authFetch(path, opts) {
    opts = opts || {};
    const token = loadToken();
    opts.headers = Object.assign({}, opts.headers || {}, { 'Content-Type': 'application/json' });
    if (token) opts.headers['Authorization'] = 'Bearer ' + token;
    opts.credentials = 'include';
    var res = await fetch(AUTH_URL + path, opts);
    if (res.status === 401 && token) {
      var rr = await fetch(AUTH_URL + '/auth/refresh', { method: 'POST', credentials: 'include' });
      if (rr.ok) {
        var rd = await rr.json();
        saveToken(rd.access_token);
        opts.headers['Authorization'] = 'Bearer ' + rd.access_token;
        res = await fetch(AUTH_URL + path, opts);
      }
    }
    return res;
  }

  function updateUserUI(user) {
    currentUser = user;
    if (!user) return;
    // Support both old and new sidebar
    var sbName = document.getElementById('sb-name') || document.querySelector('.sb-user-info .name') || document.querySelector('.u-name');
    var sbRole = document.getElementById('sb-role') || document.querySelector('.sb-user-info .role') || document.querySelector('.u-role');
    var sbAv   = document.getElementById('sb-avatar') || document.querySelector('.sb-avatar') || document.querySelector('.u-avatar');
    var displayName = user.name || user.email;
    if (sbName) sbName.textContent = displayName;
    if (sbRole) sbRole.textContent = user.role || user.company || 'HR Manager';
    if (sbAv)   sbAv.textContent = displayName.slice(0, 2).toUpperCase();
    // Update dashboard greeting
    var dashTitle = document.querySelector('#page-dashboard .topbar-left h1');
    if (dashTitle) dashTitle.textContent = 'Hola, ' + (user.name ? user.name.split(' ')[0] : 'bienvenido/a');
  }

  async function checkAuth() {
    if (!AUTH_ENABLED) {
      console.warn('[auth] auth server disabled: set AUTH_ENABLED=true para intentarlo.');
      return null;
    }
    var token = loadToken();
    if (!token) {
      try {
        var rr = await fetch(AUTH_URL + '/auth/refresh', { method: 'POST', credentials: 'include' });
        if (rr.ok) {
          var rd = await rr.json();
          saveToken(rd.access_token);
          var me = await authFetch('/auth/me');
          if (me.ok) { var d = await me.json(); updateUserUI(d.user); return d.user; }
        }
      } catch (e) {
        console.warn('[auth] no se pudo refrescar token (servidor no disponible):', e.message || e);
      }
      return null;
    }
    try {
      var me = await authFetch('/auth/me');
      if (me.ok) { var d = await me.json(); updateUserUI(d.user); return d.user; }
      clearToken();
    } catch (e) { }
    return null;
  }

  function handleGoogleCallback() {
    var params = new URLSearchParams(window.location.hash.replace(/^#[^?]*\?/, ''));
    if (params.get('error') === 'google') { navigate('login'); return; }
    // El backend ya seteó la cookie httpOnly — obtenemos el access token via refresh
    fetch(AUTH_URL + '/auth/refresh', { method: 'POST', credentials: 'include' })
      .then(function (rr) { return rr.ok ? rr.json() : null; })
      .then(function (rd) {
        if (!rd) { navigate('login'); return; }
        saveToken(rd.access_token);
        authFetch('/auth/me').then(function (r) { return r.json(); }).then(function (d) {
          if (d.user) { updateUserUI(d.user); navigate('dashboard'); }
          else navigate('login');
        });
      })
      .catch(function () { navigate('login'); });
  }

  function handleResetCallback() {
    var hash = window.location.hash;
    if (hash.indexOf('reset-password') !== -1) {
      var params = new URLSearchParams(hash.replace(/#reset-password\??/, ''));
      window.resetToken = params.get('token');
      window.resetUserId = params.get('id');
    }
  }

  window.loginSubmit = async function () {
    var email = (document.getElementById('login-email') || {}).value || '';
    var password = (document.getElementById('login-pass') || {}).value || '';
    var remember = (document.getElementById('login-remember') || {}).checked || false;
    var errEl = document.getElementById('login-error');
    var btn = document.getElementById('login-btn');
    var spin = document.getElementById('login-spinner');
    email = email.trim();
    if (!email || !password) { showAuthErr(errEl, 'Completá email y contraseña'); return; }
    errEl.style.display = 'none'; btn.disabled = true; spin.style.display = 'block';
    try {
      var res = await fetch(AUTH_URL + '/auth/login', { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password, remember }) });
      var data = await res.json();
      if (!res.ok) { showAuthErr(errEl, data.error || 'Error al iniciar sesión'); return; }
      saveToken(data.access_token);
      updateUserUI(data.user);
      navigate('dashboard');
    } catch (e) { showAuthErr(errEl, 'No se pudo conectar al servidor de auth. ¿Está corriendo auth.js en el puerto 3002?'); }
    finally { btn.disabled = false; spin.style.display = 'none'; }
  };

  window.registerSubmit = async function () {
    var name = ((document.getElementById('reg-name') || {}).value || '').trim();
    var email = ((document.getElementById('reg-email') || {}).value || '').trim();
    var password = (document.getElementById('reg-pass') || {}).value || '';
    var company = ((document.getElementById('reg-company') || {}).value || '').trim();
    var errEl = document.getElementById('register-error');
    var btn = document.getElementById('reg-btn');
    var spin = document.getElementById('reg-spinner');
    if (!name || !email || !password) { showAuthErr(errEl, 'Completá nombre, email y contraseña'); return; }
    if (password.length < 8) { showAuthErr(errEl, 'La contraseña debe tener al menos 8 caracteres'); return; }
    errEl.style.display = 'none'; btn.disabled = true; spin.style.display = 'block';
    try {
      var res = await fetch(AUTH_URL + '/auth/register', { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name, email, password, company }) });
      var data = await res.json();
      if (!res.ok) { showAuthErr(errEl, data.error || 'Error al crear cuenta'); return; }
      saveToken(data.access_token);
      updateUserUI(data.user);
      navigate('dashboard');
    } catch (e) { showAuthErr(errEl, 'No se pudo conectar al servidor de auth'); }
    finally { btn.disabled = false; spin.style.display = 'none'; }
  };

  window.forgotSubmit = async function () {
    var email = ((document.getElementById('forgot-email') || {}).value || '').trim();
    var errEl = document.getElementById('forgot-error');
    var okEl = document.getElementById('forgot-ok');
    var btn = document.getElementById('forgot-btn');
    var spin = document.getElementById('forgot-spinner');
    if (!email) { showAuthErr(errEl, 'Ingresá tu email'); return; }
    errEl.style.display = 'none'; okEl.style.display = 'none'; btn.disabled = true; spin.style.display = 'block';
    try {
      await fetch(AUTH_URL + '/auth/forgot-password', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email }) });
      okEl.textContent = '✅ Si ese email existe, te enviamos el link. Revisá tu bandeja (y spam).';
      okEl.style.display = 'block';
    } catch (e) { showAuthErr(errEl, 'No se pudo conectar al servidor'); }
    finally { btn.disabled = false; spin.style.display = 'none'; }
  };

  window.resetSubmit = async function () {
    var pass = (document.getElementById('reset-pass') || {}).value || '';
    var pass2 = (document.getElementById('reset-pass2') || {}).value || '';
    var errEl = document.getElementById('reset-error');
    var okEl = document.getElementById('reset-ok');
    var btn = document.getElementById('reset-btn');
    var spin = document.getElementById('reset-spinner');
    if (!pass || !pass2) { showAuthErr(errEl, 'Completá ambos campos'); return; }
    if (pass !== pass2) { showAuthErr(errEl, 'Las contraseñas no coinciden'); return; }
    if (pass.length < 8) { showAuthErr(errEl, 'Mínimo 8 caracteres'); return; }
    if (!window.resetToken || !window.resetUserId) { showAuthErr(errEl, 'Link inválido. Solicitá uno nuevo.'); return; }
    errEl.style.display = 'none'; okEl.style.display = 'none'; btn.disabled = true; spin.style.display = 'block';
    try {
      var res = await fetch(AUTH_URL + '/auth/reset-password', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ user_id: window.resetUserId, token: window.resetToken, password: pass }) });
      var data = await res.json();
      if (!res.ok) { showAuthErr(errEl, data.error || 'Error al restablecer'); return; }
      okEl.textContent = '✅ Contraseña actualizada. Redirigiendo al login...';
      okEl.style.display = 'block';
      setTimeout(function () { navigate('login'); }, 2000);
    } catch (e) { showAuthErr(errEl, 'No se pudo conectar al servidor'); }
    finally { btn.disabled = false; spin.style.display = 'none'; }
  };

  window.logoutUser = async function () {
    if (!AUTH_ENABLED) {
      clearToken(); currentUser = null;
      toast('Sesión cerrada localmente', 'ok');
      navigate('dashboard');
      closeModal();
      return;
    }

    try {
      var res = await fetch(AUTH_URL + '/auth/logout', { method: 'POST', credentials: 'include' });
      if (!res.ok) {
        console.warn('[logout] logout request no OK', res.status);
      }
    } catch (e) {
      console.warn('[logout] no se pudo conectar al servidor auth:', e.message || e);
    }

    clearToken(); currentUser = null;
    toast('Sesión cerrada', 'ok');
    navigate('dashboard');
    closeModal();
  };
  window.loginWithGoogle = function () { window.location.href = AUTH_URL + '/auth/google'; };

  window.checkPassStrength = function (val) {
    ['', '2'].forEach(function (sfx) {
      var fill = document.getElementById('ps-fill' + sfx);
      var lbl = document.getElementById('ps-label' + sfx);
      if (!fill || !lbl) return;
      var score = 0;
      if (val.length >= 8) score++;
      if (/[A-Z]/.test(val)) score++;
      if (/[0-9]/.test(val)) score++;
      if (/[^A-Za-z0-9]/.test(val)) score++;
      var colors = ['#ef4444', '#f59e0b', '#3b82f6', '#00e5a0'];
      var labels = ['Débil', 'Regular', 'Buena', 'Fuerte'];
      fill.style.width = (score * 25) + '%';
      fill.style.background = colors[score - 1] || 'transparent';
      lbl.textContent = score > 0 ? labels[score - 1] : '';
    });
  };

  window.togglePass = function (inputId, btn) {
    var inp = document.getElementById(inputId);
    if (!inp) return;
    inp.type = inp.type === 'password' ? 'text' : 'password';
    btn.textContent = inp.type === 'password' ? '👁' : '🙈';
  };

  function showAuthErr(el, msg) { if (!el) return; el.textContent = '⚠️ ' + msg; el.style.display = 'block'; }

  // Logout desde sidebar (click en avatar)
  var sbUser = document.querySelector('.sidebar-user, #sb-user-row');
  if (sbUser) { sbUser.style.cursor = 'pointer'; sbUser.title = 'Cerrar sesión'; sbUser.addEventListener('click', function () { openLogoutModal(); }); }

  // Inicializar auth
  checkAuth();
  if (window.location.hash.indexOf('auth-callback') !== -1) handleGoogleCallback();
  if (window.location.hash.indexOf('reset-password') !== -1) handleResetCallback();

  /* ROUTER */

  window.navigate = function (page) {
    closeModal();
    closeEmpModal();
    ALL_PAGES.forEach(p => {
      const el = document.getElementById('page-' + p);
      if (el) el.classList.remove('active');
    });

    const sidebar = document.getElementById('app-sidebar');
    if (sidebar) {
      if (APP_PAGES.includes(page)) {
        sidebar.style.display = 'flex';
        document.querySelectorAll('[data-nav]').forEach(item => {
          item.classList.toggle('active', item.dataset.nav === page);
        });
        if (window.lucide) lucide.createIcons();
      } else {
        sidebar.style.display = 'none';
      }
    }

    const target = document.getElementById('page-' + page);
    if (target) {
      target.classList.add('active');
      window.scrollTo(0, 0);
    }

    history.pushState(null, '', '#' + page);
    onNavigate(page);
  };

  function onNavigate(page) {
    if (page === 'dashboard') {
      const d = new Date();
      const opts = { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' };
      const str = d.toLocaleDateString('es-AR', opts);
      const week = Math.ceil(((d - new Date(d.getFullYear(), 0, 1)) / 86400000 + new Date(d.getFullYear(), 0, 1).getDay() + 1) / 7);
      const el = document.getElementById('dash-date');
      if (el) el.textContent = str.charAt(0).toUpperCase() + str.slice(1) + ' · Semana ' + week;
      window._updateNotifDot && window._updateNotifDot();
    }
    if (page === 'analytics') buildHeatmap();
    if (page === 'recursos' && window.initRecursos) window.initRecursos();
    if (page === 'ajustes') {
      closeModal && closeModal();
      var firstTab = document.querySelector('.snav-item');
      if (firstTab && window.settingsTab) settingsTab(firstTab, 'org');
    }
  }

  window.buildHeatmap = function () {
    const container = document.getElementById('analytics-heatmap');
    if (!container) return;
    container.innerHTML = '';

    const days = ['L', 'M', 'M', 'J', 'V', 'S', 'D'];
    const header = document.createElement('div');
    header.className = 'hm-header';
    days.forEach(day => {
      const d = document.createElement('div');
      d.className = 'hm-day';
      d.textContent = day;
      header.appendChild(d);
    });
    container.appendChild(header);

    const grid = document.createElement('div');
    grid.className = 'heatmap';

    const colorMap = ['var(--surface2)', '#d6f5e0', '#7fdba3', '#4bb673', '#11874f'];
    for (let i = 0; i < 35; i++) {
      const cell = document.createElement('div');
      cell.className = 'hm-cell';
      const value = Math.floor(Math.random() * colorMap.length);
      cell.style.background = colorMap[value];
      cell.title = `Semana ${Math.floor(i / 7) + 1}, dia ${days[i % 7]}: ${value ? value * 5 : 0} tareas`; 
      grid.appendChild(cell);
    }

    container.appendChild(grid);
  };

  // Init
  const hash = window.location.hash.replace('#', '');
  navigate(ALL_PAGES.includes(hash) ? hash : 'dashboard');

  window.addEventListener('popstate', () => {
    const h = window.location.hash.replace('#', '');
    if (ALL_PAGES.includes(h)) navigate(h);
  });

  document.querySelectorAll('[data-nav]').forEach(item => {
    item.addEventListener('click', function() { navigate(item.dataset.nav); });
  });

  // setup para botón +nuevo empleado
  function setupNuevoEmpleadoButtons() {
    document.querySelectorAll('[data-new-emp]').forEach(function(btn){
      btn.removeEventListener('click', window._nuevoEmpHandler);
      window._nuevoEmpHandler = function(e){
        e.preventDefault();
        openModal('nuevo-empleado');
      };
      btn.addEventListener('click', window._nuevoEmpHandler);
      btn.style.cursor = 'pointer';
    });
  }
  setupNuevoEmpleadoButtons();

  // Ajuste: Reportes recientes clickables
  function abrirReporteReciente(el) {
    var titulo = el.querySelector('.ri-name') ? el.querySelector('.ri-name').textContent.trim() : 'Reporte reciente';
    var tipo   = el.querySelector('.ri-type') ? el.querySelector('.ri-type').textContent.trim() : '';
    var fecha  = el.querySelector('.ri-date') ? el.querySelector('.ri-date').textContent.trim() : '';
    var tamaño = el.querySelector('.ri-size') ? el.querySelector('.ri-size').textContent.trim() : '';
    document.getElementById('global-modal-content').innerHTML =
      '<h2 style="font-family:\'Syne\',sans-serif;font-size:1.1rem;font-weight:800;margin-bottom:1rem">📄 '+titulo+'</h2>' +
      '<div style="color:var(--muted);font-size:.82rem;margin-bottom:1rem">'+tipo+' · '+tamaño+' · '+fecha+'</div>' +
      '<p style="font-size:.82rem;color:var(--text);line-height:1.5;margin-bottom:1rem">Detalle: Este reporte contiene métricas de onboarding, riesgos y progresos por departamento. Podés descargarlo para compartir.</p>' +
      '<button class="nav-cta" style="width:100%;margin-top:.5rem" onclick="descargarReporte(this);closeModal()">Descargar</button>' +
      '<button class="tb-btn ghost" style="width:100%;margin-top:.5rem" onclick="closeModal()">Cerrar</button>';
    document.getElementById('global-modal').style.display = 'flex';
  }
  document.querySelectorAll('#page-reportes .recent-item').forEach(function(item){
    item.style.cursor = 'pointer';
    item.addEventListener('click', function(){ abrirReporteReciente(this); });
  });

  // Inicializaciones pequeñas
  _refreshEmpPagination();
  _updateNotifDot();

  /* ── Scroll to section (landing) ── */
  window.scrollToSection = function (id) {
    navigate('landing');
    setTimeout(() => {
      const el = document.getElementById(id);
      if (el) el.scrollIntoView({ behavior: 'smooth' });
    }, 120);
  };

  /* AJUSTES */
  const settingsMap = { org: 'st-org', cuenta: 'st-cuenta', equipo: 'st-equipo', notif: 'st-notif', ia: 'st-ia', api: 'st-api', billing: 'st-billing' };

  window.settingsTab = function (el, key) {
    document.querySelectorAll('.snav-item').forEach(function (i) { i.classList.remove('active'); });
    el.classList.add('active');
    Object.values(settingsMap).forEach(function (id) {
      var e = document.getElementById(id);
      if (e) e.style.display = 'none';
    });
    var target = document.getElementById(settingsMap[key]);
    if (target) target.style.display = 'block';
  };

  document.querySelectorAll('.toggle').forEach(function (t) {
    t.addEventListener('click', function () { t.classList.toggle('on'); });
  });

  /* ── FAQ ── */
  window.toggleFaq = function (el) {
    var item = el.closest('.faq-item');
    var isOpen = item.classList.contains('open');
    document.querySelectorAll('.faq-item').forEach(function (i) { i.classList.remove('open'); });
    if (!isOpen) item.classList.add('open');
  };

}); // end DOMContentLoaded

/* LABORAR — ALL FEATURES */

/* ── THEME — light only ── */
(function(){
  document.documentElement.setAttribute('data-theme', 'light');
  localStorage.removeItem('laborar-theme');
  if(window.lucide) lucide.createIcons();
})();
function _applyTheme(theme, save) { /* intentionally empty — single theme */ }
window.toggleTheme = function() { /* removed */ };

/* ── TOAST ── */
window.toast = function(msg, type) {
  var wrap = document.getElementById('toast-wrap');
  if (!wrap) return;
  var clr = type==='ok' ? '#00e5a0' : type==='err' ? '#ef4444' : '#f59e0b';
  var ico = type==='ok' ? '✅' : type==='err' ? '❌' : '⚠️';
  var t = document.createElement('div');
  t.style.cssText = 'pointer-events:auto;background:var(--surface);border:1px solid var(--border);border-left:3px solid '+clr+';color:var(--text);padding:.6rem 1rem;border-radius:10px;font-size:.8rem;display:flex;align-items:center;gap:.5rem;box-shadow:0 4px 24px rgba(0,0,0,.4);animation:slideInToast .25s ease;max-width:290px';
  t.textContent = ico+' '+msg;
  wrap.appendChild(t);
  setTimeout(function(){ t.style.transition='all .3s'; t.style.opacity='0'; t.style.transform='translateX(20px)'; setTimeout(function(){ t.remove(); },300); },3000);
};

/* ── MODAL ── */
var _modals = {
  'nuevo-empleado': function() {
    return '<h2 style="font-family:-apple-system, BlinkMacSystemFont, \'Segoe UI\', sans-serif; font-size:1.3rem; font-weight:800; margin-bottom:1.5rem; letter-spacing:-.5px">+ Nuevo empleado</h2>' +
      '<div class="modal-form">' +
      '<div class="mf-group"><label>Nombre completo</label><input class="s-input" id="nv-nombre" placeholder="Ej: María González" type="text"></div>' +
      '<div class="mf-group"><label>Email corporativo</label><input class="s-input" id="nv-email" placeholder="maria@empresa.com" type="email"></div>' +
      '<div class="mf-group"><label>Área</label><select class="s-select" id="nv-area"><option>RRHH</option><option>Responsabilidad Social</option><option>Desarrollo de Producto</option><option>Ventas</option><option>Marketing</option><option>Legal y Finanzas</option><option>Comunicación Interna</option></select></div>' +
      '<div class="mf-group"><label>Fecha de ingreso</label><input class="s-input" id="nv-ingreso" type="date"></div>' +
      '<div class="mf-group"><label>Cumpleaños</label><input class="s-input" id="nv-bday" type="date"></div>' +
      '<div class="mf-group"><label>Flujo de onboarding</label><select class="s-select" id="nv-flujo"><option>Onboarding General</option><option>RRHH</option><option>Ventas & Comercial</option><option>Marketing & Comunicación</option><option>Legal & Finanzas</option></select></div>' +
      '</div>' +
      '<div style="display:flex;gap:.7rem;margin-top:1.5rem">' +
      '<button class="nav-cta" style="flex:1" onclick="crearEmpleado()">Crear empleado</button>' +
      '<button class="tb-btn ghost" style="flex:1" onclick="closeModal()">Cancelar</button></div>';
  },
  'notificaciones': function() {
    var empData = _getEmployees();
    var rows = empData.length === 0
      ? '<div style="padding:1.5rem;text-align:center;color:var(--muted);font-size:.82rem">No hay notificaciones nuevas</div>'
      : empData.slice(0,5).map(function(e){
          var bday = e.bday ? '🎂 Cumpleaños: '+e.bday : '';
          return '<div style="display:flex;gap:.7rem;align-items:flex-start;padding:.7rem;background:var(--surface2);border-radius:9px;border:1px solid var(--border)"><span>👤</span><div style="flex:1"><div style="font-size:.78rem;font-weight:600;color:var(--text);margin-bottom:.1rem">'+e.nombre+' — '+e.area+'</div><div style="font-size:.65rem;color:var(--muted)">Ingresó: '+e.ingreso+(bday?' · '+bday:'')+'</div></div></div>';
        }).join('');
    return '<h2 style="font-family:\'Syne\',sans-serif;font-size:1.3rem;font-weight:800;margin-bottom:1.2rem;letter-spacing:-.5px">🔔 Notificaciones</h2>' +
      '<div style="display:flex;flex-direction:column;gap:.4rem">'+rows+'</div>' +
      '<button class="tb-btn ghost" style="width:100%;margin-top:1rem" onclick="closeModal()">Cerrar</button>';
  },
  'nuevo-flujo': function() {
    return '<h2 style="font-family:\'Syne\',sans-serif;font-size:1.3rem;font-weight:800;margin-bottom:1.5rem;letter-spacing:-.5px">+ Nuevo flujo</h2>' +
      '<div class="modal-form">' +
      '<div class="mf-group"><label>Nombre del flujo</label><input class="s-input" id="fl-nombre" placeholder="Ej: Ingreso Legal" type="text"></div>' +
      '<div class="mf-group"><label>Área</label><select class="s-select"><option>RRHH</option><option>Ventas</option><option>Marketing</option><option>Legal y Finanzas</option><option>Producto</option><option>Comunicación Interna</option><option>Responsabilidad Social</option></select></div>' +
      '<div class="mf-group"><label>Duración estimada (días)</label><input class="s-input" type="number" value="14" min="1" max="90"></div>' +
      '</div>' +
      '<button class="nav-cta" style="width:100%;margin-top:1.2rem" onclick="toast(\'Flujo creado\',\'ok\');closeModal()">Crear flujo</button>';
  },
  'importar-flujo': function() {
    return '<h2 style="font-family:\'Syne\',sans-serif;font-size:1.3rem;font-weight:800;margin-bottom:1rem;letter-spacing:-.5px">Importar flujo</h2>' +
      '<p style="color:var(--muted);font-size:.85rem;margin-bottom:1.5rem">Subí un archivo JSON o CSV con la estructura del flujo.</p>' +
      '<div style="border:2px dashed rgba(0,229,160,.2);border-radius:12px;padding:2.5rem;text-align:center;cursor:pointer;background:rgba(0,229,160,.03)" onclick="toast(\'Seleccioná un archivo\',\'warn\')">' +
      '<div style="font-size:2rem;margin-bottom:.5rem">📂</div><div style="font-size:.85rem;color:var(--muted)">Click para seleccionar archivo</div></div>' +
      '<button class="nav-cta" style="width:100%;margin-top:1rem" onclick="toast(\'Flujo importado\',\'ok\');closeModal()">Importar</button>';
  },
  'nueva-integracion': function() {
    var integrations = [
      {icon:'🔵', name:'Salesforce', cat:'CRM & Ventas', desc:'Sincronizá contactos y oportunidades.'},
      {icon:'🟣', name:'Rippling', cat:'RRHH & Nómina', desc:'Gestión de empleados, nómina y beneficios.'},
      {icon:'⬛', name:'Notion', cat:'Documentación', desc:'Wiki interna y base de conocimiento.'},
      {icon:'🔶', name:'Jira', cat:'Gestión técnica', desc:'Tickets, sprints y seguimiento de tareas.'},
      {icon:'🟤', name:'HubSpot', cat:'Marketing', desc:'Automatización y seguimiento de leads.'},
      {icon:'💙', name:'Zoom', cat:'Videollamadas', desc:'Reuniones de onboarding y capacitaciones.'},
      {icon:'🔴', name:'Greenhouse', cat:'Reclutamiento', desc:'ATS para candidatos y nuevos ingresos.'},
      {icon:'🟢', name:'Zendesk', cat:'Soporte', desc:'Tickets y soporte para nuevos empleados.'},
    ];
    var rows = integrations.map(function(i){
      return '<div style="display:flex;align-items:center;gap:.75rem;padding:.75rem;border:1px solid var(--border);border-radius:10px;cursor:pointer;transition:border-color .15s" onmouseover="this.style.borderColor=\'var(--accent)\'" onmouseout="this.style.borderColor=\'var(--border)\'">' +
        '<span style="font-size:1.4rem;flex-shrink:0">'+i.icon+'</span>' +
        '<div style="flex:1;min-width:0"><div style="font-size:.84rem;font-weight:700;color:var(--text)">'+i.name+'</div>' +
        '<div style="font-size:.68rem;color:var(--muted)">'+i.cat+' · '+i.desc+'</div></div>' +
        '<button class="int-btn connect" style="flex-shrink:0" onclick="event.stopPropagation();this.textContent=\'Conectando...\';this.disabled=true;setTimeout(function(){toast(\''+i.name+' conectado\',\'ok\');closeModal();},1200)">Conectar</button></div>';
    }).join('');
    return '<h2 style="font-family:\'Syne\',sans-serif;font-size:1.1rem;font-weight:800;margin-bottom:1rem;letter-spacing:-.3px">+ Nueva integración</h2>' +
      '<input class="s-input" placeholder="Buscar integración..." style="margin-bottom:.8rem;width:100%;box-sizing:border-box" oninput="var q=this.value.toLowerCase();this.closest(\'[id=global-modal-box]\').querySelectorAll(\'.int-row-item\').forEach(function(el){el.style.display=el.dataset.name.includes(q)?\'flex\':\'none\'})">' +
      '<div style="display:flex;flex-direction:column;gap:.5rem;max-height:380px;overflow-y:auto">' +
      integrations.map(function(i){
        return '<div class="int-row-item" data-name="'+i.name.toLowerCase()+'" style="display:flex;align-items:center;gap:.75rem;padding:.75rem;border:1px solid var(--border);border-radius:10px;cursor:pointer;transition:border-color .15s" onmouseover="this.style.borderColor=\'var(--accent)\'" onmouseout="this.style.borderColor=\'var(--border)\'">' +
          '<span style="font-size:1.4rem;flex-shrink:0">'+i.icon+'</span>' +
          '<div style="flex:1;min-width:0"><div style="font-size:.84rem;font-weight:700;color:var(--text)">'+i.name+'</div>' +
          '<div style="font-size:.68rem;color:var(--muted)">'+i.cat+' · '+i.desc+'</div></div>' +
          '<button class="int-btn connect" style="flex-shrink:0" onclick="event.stopPropagation();var btn=this;btn.textContent=\'Conectando...\';btn.disabled=true;setTimeout(function(){toast(\''+i.name+' conectado\',\'ok\');closeModal();},1200)">Conectar</button></div>';
      }).join('') +
      '</div>';
  },
  'cambiar-pass': function() {
    return '<h2 style="font-family:\'Syne\',sans-serif;font-size:1.3rem;font-weight:800;margin-bottom:1.5rem;letter-spacing:-.5px">🔒 Cambiar contraseña</h2>' +
      '<div class="modal-form">' +
      '<div class="mf-group"><label>Contraseña actual</label><div style="position:relative"><input class="s-input" id="cp-actual" type="password" placeholder="••••••••" style="padding-right:2.4rem"><button class="af-eye" onclick="togglePass(\'cp-actual\',this)" style="position:absolute;right:.5rem;top:50%;transform:translateY(-50%);background:none;border:none;cursor:pointer;font-size:.9rem;color:var(--muted)">👁</button></div></div>' +
      '<div class="mf-group"><label>Nueva contraseña</label><div style="position:relative"><input class="s-input" id="cp-nueva" type="password" placeholder="Mínimo 8 caracteres" oninput="cambiarPassStrength(this.value)" style="padding-right:2.4rem"><button class="af-eye" onclick="togglePass(\'cp-nueva\',this)" style="position:absolute;right:.5rem;top:50%;transform:translateY(-50%);background:none;border:none;cursor:pointer;font-size:.9rem;color:var(--muted)">👁</button></div>' +
      '<div style="margin-top:.4rem"><div style="height:3px;background:var(--border);border-radius:2px;overflow:hidden"><div id="cp-strength-bar" style="height:100%;width:0%;border-radius:2px;transition:all .3s"></div></div><div id="cp-strength-lbl" style="font-size:.68rem;color:var(--muted);margin-top:.2rem"></div></div></div>' +
      '<div class="mf-group"><label>Confirmar nueva contraseña</label><div style="position:relative"><input class="s-input" id="cp-confirm" type="password" placeholder="Repetí la nueva contraseña" style="padding-right:2.4rem"><button class="af-eye" onclick="togglePass(\'cp-confirm\',this)" style="position:absolute;right:.5rem;top:50%;transform:translateY(-50%);background:none;border:none;cursor:pointer;font-size:.9rem;color:var(--muted)">👁</button></div></div>' +
      '<div id="cp-error" style="display:none;background:rgba(220,38,38,.08);color:#dc2626;border-radius:8px;padding:.6rem .9rem;font-size:.78rem;margin-top:.5rem"></div>' +
      '</div>' +
      '<div style="display:flex;gap:.6rem;margin-top:1.2rem"><button class="nav-cta" style="flex:1" onclick="submitCambiarPass()">Cambiar contraseña</button><button class="tb-btn ghost" style="flex:1" onclick="closeModal()">Cancelar</button></div>';
  },
  'programar-reporte': function() {
    return '<h2 style="font-family:\'Syne\',sans-serif;font-size:1.3rem;font-weight:800;margin-bottom:1.5rem;letter-spacing:-.5px">Programar reporte</h2>' +
      '<div class="modal-form">' +
      '<div class="mf-group"><label>Tipo de reporte</label><select class="s-select"><option>Onboarding mensual</option><option>Riesgo de fallo en la tarea</option><option>Por departamento</option><option>Analytics ejecutivo</option></select></div>' +
      '<div class="mf-group"><label>Frecuencia</label><select class="s-select"><option>Semanal (lunes 9am)</option><option>Mensual (día 1)</option><option>Trimestral</option></select></div>' +
      '<div class="mf-group"><label>Enviar a</label><input class="s-input" placeholder="email@empresa.com" type="email"></div>' +
      '</div>' +
      '<button class="nav-cta" style="width:100%;margin-top:1.2rem" onclick="toast(\'Reporte programado\',\'ok\');closeModal()">Guardar</button>';
  },
  'nuevo-reporte': function() {
    return '<h2 style="font-family:\'Syne\',sans-serif;font-size:1.3rem;font-weight:800;margin-bottom:1.5rem;letter-spacing:-.5px">+ Nuevo reporte</h2>' +
      '<div class="modal-form">' +
      '<div class="mf-group"><label>Nombre del reporte</label><input class="s-input" placeholder="Ej: Resumen Q1 2026" type="text"></div>' +
      '<div class="mf-group"><label>Métricas a incluir</label><div style="display:flex;flex-direction:column;gap:.4rem;margin-top:.3rem">' +
      ['Tasa de retención','Progreso por área','Riesgo de fallo','NPS empleados','Tiempo promedio'].map(function(m){ return '<label style="display:flex;align-items:center;gap:.5rem;font-size:.82rem;font-weight:400;text-transform:none;letter-spacing:0;color:var(--text);cursor:pointer"><input type="checkbox" checked> '+m+'</label>'; }).join('') +
      '</div></div>' +
      '<div class="mf-group"><label>Período</label><select class="s-select"><option>Último mes</option><option>Últimos 3 meses</option><option>Último año</option></select></div>' +
      '</div>' +
      '<button class="nav-cta" style="width:100%;margin-top:1.2rem" onclick="toast(\'Reporte generado\',\'ok\');closeModal()">Generar reporte</button>';
  },
  'config-alertas': function() {
    return '<h2 style="font-family:\'Syne\',sans-serif;font-size:1.1rem;font-weight:800;margin-bottom:1.2rem">⚙ Configurar alertas</h2>' +
      '<div class="modal-form">' +
      '<div class="mf-group"><label>Canal de alertas</label><select class="s-select"><option>Email</option><option>Slack</option><option>Email + Slack</option></select></div>' +
      '<div class="mf-group"><label>Días sin actividad para alerta</label><input class="s-input" type="number" value="3" min="1" max="30"></div>' +
      '<div class="mf-group"><label>% mínimo semana 1</label><input class="s-input" type="number" value="25" min="5" max="100"></div>' +
      '</div>' +
      '<button class="nav-cta" style="width:100%;margin-top:1rem" onclick="toast(\'Configuración guardada\',\'ok\');closeModal()">Guardar configuración</button>';
  },
  'logout-confirm': function() {
    return '<div class="modal-logout-confirm">' +
      '<h2>¿Deseas cerrar sesión?</h2>' +
      '<p>Se cerrará tu sesión actual y volverás a la pantalla de login. Todos los datos están guardados.</p>' +
      '<div class="modal-actions">' +
      '<button class="btn-cancel" onclick="closeModal()">Cancelar</button>' +
      '<button class="btn-danger" onclick="logoutUser()">Cerrar sesión</button>' +
      '</div>' +
      '</div>';
  }
};

window.openModal = function(id) {
  console.log('[openModal] id=', id);
  var modal = document.getElementById('global-modal');
  var content = document.getElementById('global-modal-content');
  if (!modal) {
    console.error('[openModal] No existe #global-modal');
    return;
  }
  if (!content) {
    console.error('[openModal] No existe #global-modal-content');
    return;
  }
  var tpl = _modals && _modals[id];
  if (!tpl) {
    toast('Función no disponible: ' + id,'warn');
    return;
  }
  content.innerHTML = tpl();
  modal.style.display = 'flex';
  modal.style.opacity = '1';
  modal.style.visibility = 'visible';
  modal.style.pointerEvents = 'auto';
  if (id === 'nuevo-empleado') {
    setTimeout(function() {
      var focusField = document.getElementById('nv-nombre');
      if (focusField) focusField.focus();
    }, 30);
  }
};
window.closeModal = function() {
  var m = document.getElementById('global-modal'); if(m) m.style.display='none';
};
window.closeEmpModal = function() {
  var m = document.getElementById('emp-modal'); if(m) m.style.display='none';
};

var _empPerPage = 8;
var _empCurrentPage = 1;

window._refreshEmpPagination = function() {
  var rowsAll = Array.from(document.querySelectorAll('#emp-tbody tr[data-nombre]'));
  var filtered = rowsAll.filter(function(r){ return r.style.display !== 'none'; });
  var total = filtered.length;
  var pages = Math.max(1, Math.ceil(total / _empPerPage));
  if (_empCurrentPage > pages) _empCurrentPage = pages;

  filtered.forEach(function(r, idx){
    var show = idx >= (_empCurrentPage - 1) * _empPerPage && idx < _empCurrentPage * _empPerPage;
    r.style.display = show ? '' : 'none';
  });

  var info = document.querySelector('.pag-info');
  if (info) {
    if (total === 0) info.textContent = 'Mostrando 0 de 0 empleados';
    else info.textContent = 'Mostrando ' + (Math.min(((_empCurrentPage - 1) * _empPerPage) + 1, total)) + '-' + Math.min(_empCurrentPage * _empPerPage, total) + ' de ' + total + ' empleados';
  }

  var pagBtns = document.querySelector('.pag-btns');
  if (pagBtns) {
    var html = '';
    html += '<button class="pag-btn' + (_empCurrentPage === 1 ? ' disabled' : '') + '" onclick="pagEmpleados(' + Math.max(1, _empCurrentPage - 1) + ')">‹</button>';
    for (var p = 1; p <= pages; p++) {
      html += '<button class="pag-btn' + (p === _empCurrentPage ? ' active' : '') + '" onclick="pagEmpleados(' + p + ')">' + p + '</button>';
    }
    html += '<button class="pag-btn' + (_empCurrentPage === pages ? ' disabled' : '') + '" onclick="pagEmpleados(' + Math.min(pages, _empCurrentPage + 1) + ')">›</button>';
    pagBtns.innerHTML = html;
  }
};

window.pagEmpleados = function(page) {
  _empCurrentPage = page;
  _refreshEmpPagination();
};

/* ── EMPLOYEES DATA STORE ── */
var _employees = [];
function _getEmployees() { return _employees; }

window.crearEmpleado = function() {
  console.debug('[crearEmpleado] llamado');
  var nombre  = (document.getElementById('nv-nombre')||{}).value||'';
  var area    = (document.getElementById('nv-area')||{}).value||'General';
  var ingreso = (document.getElementById('nv-ingreso')||{}).value||'';
  var bday    = (document.getElementById('nv-bday')||{}).value||'';
  var flujo   = (document.getElementById('nv-flujo')||{}).value||'Onboarding General';
  var email   = (document.getElementById('nv-email')||{}).value||'';
  if (!nombre.trim()) { toast('Completá el nombre','err'); return; }
  if (email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) { toast('Email inválido','err'); return; }
  var emp = {
    id: Date.now(),
    nombre: nombre.trim(),
    area: area,
    ingreso: ingreso ? new Date(ingreso).toLocaleDateString('es-AR',{day:'2-digit',month:'short'}) : 'Hoy',
    bday: bday ? '🎂 '+new Date(bday).toLocaleDateString('es-AR',{day:'numeric',month:'short'}) : '—',
    estado: 'Activo',
    progreso: 0,
    dia: 1,
    flujo: flujo,
    initials: nombre.trim().split(' ').map(function(w){return w[0]||'';}).join('').slice(0,2).toUpperCase(),
  };
  _employees.push(emp);
  _renderEmployeeTable();
  _updateDashboardStats();
  _updateFlujoEmployees();
  toast(nombre.trim()+' agregado correctamente','ok');
  var info = document.querySelector('.pag-info');
  if(info) info.textContent = 'Mostrando '+_employees.length+' de '+_employees.length+' empleados';
  closeModal();
};

function _renderEmployeeTable() {
  var tbody = document.getElementById('emp-tbody');
  if (!tbody) return;
  if (_employees.length === 0) {
    tbody.innerHTML = '<tr id="emp-empty-row"><td colspan="8" style="text-align:center;padding:3rem;color:var(--muted);font-size:.85rem"><div style="font-size:2rem;margin-bottom:.5rem">👥</div><div style="font-weight:600;margin-bottom:.25rem">No hay empleados aún</div><div style="font-size:.75rem">Agregá el primer empleado con el botón + Agregar empleado</div></td></tr>';
    _empCurrentPage = 1;
    _refreshEmpPagination();
    return;
  }
  var colors = ['linear-gradient(135deg,#00e5a0,#00b8ff)','linear-gradient(135deg,#8b5cf6,#ec4899)','linear-gradient(135deg,#f59e0b,#ef4444)','linear-gradient(135deg,#10b981,#3b82f6)','linear-gradient(135deg,#00b8ff,#8b5cf6)'];
  tbody.innerHTML = _employees.map(function(e,i) {
    var col = colors[i % colors.length];
    var pill = e.estado === 'Activo' ? 's-active' : e.estado === 'En riesgo' ? 's-risk' : 's-pending';
    var pfill = e.progreso >= 70 ? 'pf-green' : e.progreso >= 40 ? 'pf-yellow' : 'pf-red';
    return '<tr data-estado="'+e.estado.toLowerCase().replace(' ','-')+'" data-nombre="'+e.nombre.toLowerCase()+'" data-area="'+e.area.toLowerCase()+'">' +
      '<td style="padding:.75rem 1rem .75rem 1.5rem"><div class="emp-name-cell"><div class="av" style="background:'+col+';color:#000;font-size:.65rem">'+e.initials+'</div><div class="emp-info"><div class="n">'+e.nombre+'</div></div></div></td>' +
      '<td style="padding:.75rem 1rem">'+e.area+'</td>' +
      '<td style="padding:.75rem 1rem"><span class="status-pill '+pill+'">'+e.estado+'</span></td>' +
      '<td style="padding:.75rem 1rem"><div class="progress-wrap"><div class="progress-bar-sm"><div class="'+pfill+'" style="width:'+e.progreso+'%;height:100%;border-radius:100px"></div></div><span class="pct">'+e.progreso+'%</span></div></td>' +
      '<td style="padding:.75rem .75rem"><span class="day-chip">Día '+e.dia+'</span></td>' +
      '<td style="padding:.75rem 1rem;color:var(--muted);font-size:.8rem">'+e.bday+'</td>' +
      '<td style="padding:.75rem 1rem;color:var(--muted);font-size:.8rem">'+e.ingreso+'</td>' +
      '<td style="padding:.75rem 1.5rem .75rem 0"><button class="action-btn" onclick="verEmpleado(this)">Ver →</button></td></tr>';
  }).join('');
  _empCurrentPage = 1;
  _refreshEmpPagination();
}

function _updateDashboardStats() {
  var count = _employees.length;
  var kv = document.querySelector('#page-dashboard .kpi-value');
  if (kv) kv.textContent = count;
  var sub = document.querySelector('#page-empleados .topbar-left p');
  if (sub) sub.textContent = count+' en onboarding activo';
}

function _updateFlujoEmployees() {
  // Update flow-count badges
  document.querySelectorAll('.flow-card[data-flujo]').forEach(function(card) {
    var flujoId = card.dataset.flujo;
    var count = _employees.filter(function(e){ return e.flujo && e.flujo.toLowerCase().includes(flujoId.replace('-',' ')); }).length;
    var fc = card.querySelector('.flow-count');
    if (fc) fc.textContent = count + (count===1?' empleado activo':' empleados activos');
  });
}

/* ── EMPLOYEE SEARCH ── */
window.searchEmpleados = function(val, isDash) {
  var q = (val||'').toLowerCase().trim();
  if (isDash) {
    if (q) {
      navigate('empleados');
      setTimeout(function(){
        var empSearch = document.getElementById('emp-search');
        if(empSearch){ empSearch.value=val; searchEmpleados(val,false); }
      },100);
    }
    return;
  }
  var rows = document.querySelectorAll('#emp-tbody tr[data-nombre]');
  var shown = 0;
  rows.forEach(function(row) {
    var nombre = row.dataset.nombre || '';
    var area   = row.dataset.area   || '';
    var show = !q || nombre.includes(q) || area.includes(q);
    row.style.display = show ? '' : 'none';
    if(show) shown++;
  });
  _empCurrentPage = 1;
  _refreshEmpPagination();
  var info = document.querySelector('.pag-info');
  if(info) info.textContent += q ? ' · Filtrando por "' + q + '"' : '';
};

/* ── EMPLOYEE FILTERS ── */
window.filterEmps = function(btn, estado) {
  document.querySelectorAll('.filters .filter-btn').forEach(function(b){ b.classList.remove('active'); });
  btn.classList.add('active');
  document.querySelectorAll('#emp-tbody tr[data-estado]').forEach(function(row) {
    if (estado === 'all') { row.style.display = ''; return; }
    var e  = row.dataset.estado || '';
    var ar = row.dataset.area   || '';
    var show =
      (estado === 'activo'      && e === 'activo') ||
      (estado === 'pendiente'   && e === 'pendiente') ||
      (estado === 'riesgo'      && e === 'en-riesgo') ||
      (estado === 'rrhh'        && ar.includes('rrhh')) ||
      (estado === 'resp-social' && ar.includes('responsabilidad')) ||
      (estado === 'producto'    && ar.includes('producto')) ||
      (estado === 'ventas'      && ar.includes('ventas')) ||
      (estado === 'marketing'   && ar.includes('marketing')) ||
      (estado === 'legal'       && ar.includes('legal')) ||
      (estado === 'comunicacion'&& ar.includes('comunicación'));
    row.style.display = show ? '' : 'none';
  });
  _empCurrentPage = 1;
  _refreshEmpPagination();
};

/* ── ACTIVIDAD RECIENTE ── */
window.verActividad = function(el) {
  var title = el.querySelector('.act-text') ? el.querySelector('.act-text').textContent : 'Actividad';
  var time  = el.querySelector('.act-time')  ? el.querySelector('.act-time').textContent  : '';
  document.getElementById('global-modal-content').innerHTML =
    '<h2 style="font-family:\'Syne\',sans-serif;font-size:1.2rem;font-weight:800;margin-bottom:1rem;letter-spacing:-.5px">Detalle de actividad</h2>' +
    '<div style="background:var(--surface2);border-radius:12px;padding:1.2rem;border:1px solid var(--border);margin-bottom:1rem">' +
    '<div style="font-size:.85rem;font-weight:600;color:var(--text);margin-bottom:.4rem">'+title+'</div>' +
    '<div style="font-size:.72rem;color:var(--muted)">'+time+'</div></div>' +
    '<div style="display:flex;flex-direction:column;gap:.5rem;margin-bottom:1rem">' +
    '<div style="font-size:.8rem;color:var(--text)">📍 <strong>Origen:</strong> Sistema LaborAr</div>' +
    '<div style="font-size:.8rem;color:var(--text)">🔔 <strong>Tipo:</strong> Evento de onboarding</div>' +
    '<div style="font-size:.8rem;color:var(--text)">⏱ <strong>Duración:</strong> Procesado en tiempo real</div>' +
    '</div>' +
    '<button class="tb-btn ghost" style="width:100%" onclick="closeModal()">Cerrar</button>';
  document.getElementById('global-modal').style.display = 'flex';
};

/* ── VER EMPLEADO ── */
window.verEmpleado = function(btn) {
  var row = btn.closest('tr'); if (!row) return;
  var nombre  = row.querySelector('.n')          ? row.querySelector('.n').textContent.trim()          : 'Empleado';
  var area    = row.cells[1]                      ? row.cells[1].textContent.trim()                     : '';
  var estado  = row.querySelector('.status-pill') ? row.querySelector('.status-pill').textContent.trim(): '';
  var pct     = row.querySelector('.pct')         ? row.querySelector('.pct').textContent.trim()        : '0%';
  var dia     = row.querySelector('.day-chip')    ? row.querySelector('.day-chip').textContent.trim()   : 'Día 1';
  var bday    = row.cells[5]                      ? row.cells[5].textContent.trim()                     : '—';
  var ingreso = row.cells[6]                      ? row.cells[6].textContent.trim()                     : '—';
  var ini = nombre.split(' ').map(function(w){return w[0]||'';}).join('').slice(0,2).toUpperCase();
  var modal = document.getElementById('emp-modal');
  var mc    = document.getElementById('emp-modal-content');
  if (!modal||!mc) return;
  function ic(l,v){ return '<div style="background:var(--surface2);padding:.7rem;border-radius:8px;border:1px solid var(--border)"><div style="font-size:.62rem;color:var(--muted);margin-bottom:.2rem">'+l+'</div><div style="font-size:.85rem;font-weight:600;color:var(--text)">'+v+'</div></div>'; }
  mc.innerHTML =
    '<div style="display:flex;align-items:center;gap:1rem;margin-bottom:1.5rem;padding-bottom:1.2rem;border-bottom:1px solid var(--border)">' +
    '<div style="width:52px;height:52px;border-radius:50%;background:linear-gradient(135deg,var(--accent),var(--accent2));display:flex;align-items:center;justify-content:center;font-family:\'Syne\',sans-serif;font-size:1rem;font-weight:800;color:#000">'+ini+'</div>' +
    '<div><div style="font-family:\'Syne\',sans-serif;font-size:1.2rem;font-weight:800;letter-spacing:-.5px">'+nombre+'</div><div style="font-size:.8rem;color:var(--muted)">'+area+'</div></div></div>' +
    '<div style="display:grid;grid-template-columns:1fr 1fr;gap:.8rem;margin-bottom:1.2rem">'+ic('Estado',estado)+ic('Progreso',pct)+ic('Día actual',dia)+ic('Cumpleaños',bday)+ic('Ingreso',ingreso)+ic('Área',area)+'</div>' +
    '<div style="background:var(--surface2);border-radius:10px;padding:1rem;margin-bottom:1.2rem;border:1px solid var(--border)">' +
    '<div style="font-size:.7rem;font-weight:700;color:var(--muted);margin-bottom:.7rem;letter-spacing:.1em">ACTIVIDAD RECIENTE</div>' +
    '<div style="font-size:.8rem;color:var(--text);display:flex;flex-direction:column;gap:.5rem">' +
    '<div style="cursor:pointer;padding:.3rem .5rem;border-radius:6px;transition:background .15s" onmouseenter="this.style.background=\'var(--surface)\'" onmouseleave="this.style.background=\'\'" onclick="toast(\'Módulo de bienvenida — 45 min, completado al 100%\',\'ok\')">✅ Completó módulo de bienvenida</div>' +
    '<div style="cursor:pointer;padding:.3rem .5rem;border-radius:6px;transition:background .15s" onmouseenter="this.style.background=\'var(--surface)\'" onmouseleave="this.style.background=\'\'" onclick="toast(\'Documentos firmados — NDA y contrato el día de ingreso\',\'ok\')">📋 Firmó NDA y contrato</div>' +
    '<div style="cursor:pointer;padding:.3rem .5rem;border-radius:6px;transition:background .15s" onmouseenter="this.style.background=\'var(--surface)\'" onmouseleave="this.style.background=\'\'" onclick="toast(\'Capacitación — en progreso, 2 de 5 módulos completados\',\'warn\')">🎓 Inició capacitación</div>' +
    '</div></div>' +
    '<div style="display:flex;gap:.7rem">' +
    '<button class="nav-cta" style="flex:1" onclick="toast(\'Mensaje enviado a '+nombre+'\',\'ok\');closeEmpModal()">Enviar mensaje</button>' +
    '<button class="tb-btn ghost" style="flex:1" onclick="closeEmpModal()">Cerrar</button></div>';
};

/* ── ALERTAS ── */
window.alertaContactar = function(nombre) {
  document.getElementById('global-modal-content').innerHTML =
    '<h2 style="font-family:\'Syne\',sans-serif;font-size:1.3rem;font-weight:800;margin-bottom:.5rem;letter-spacing:-.5px">Contactar a '+nombre+'</h2>' +
    '<p style="color:var(--muted);font-size:.83rem;margin-bottom:1.2rem">Enviá un mensaje directo desde LaborAr</p>' +
    '<div class="modal-form">' +
    '<div class="mf-group"><label>Canal</label><select class="s-select"><option>Email</option><option>Slack</option><option>WhatsApp</option></select></div>' +
    '<div class="mf-group"><label>Mensaje</label><textarea class="s-input" rows="4" style="resize:vertical;font-family:inherit">Hola '+nombre+', ¿cómo te está yendo en tu proceso de incorporación?</textarea></div>' +
    '</div>' +
    '<button class="nav-cta" style="width:100%;margin-top:1rem" onclick="toast(\'Mensaje enviado a '+nombre+'\',\'ok\');closeModal()">Enviar</button>';
  document.getElementById('global-modal').style.display = 'flex';
};
window.alertaRecordatorio = function(nombre) { toast('Recordatorio enviado a '+nombre,'ok'); };
window.alertaResolver = function(btn) {
  var card = btn.closest('.alert-card'); if(!card) return;
  card.style.transition='all .3s'; card.style.opacity='0'; card.style.transform='translateX(20px)';
  setTimeout(function(){ card.remove(); },300);
  toast('Alerta resuelta','ok');
};

/* ── FLUJOS SELECCIONABLES ── */
window.selectFlujo = function(card, flujoId) {
  if (card.style.borderStyle === 'dashed') { openModal('nuevo-flujo'); return; }
  var title = (card.querySelector('.flow-title')||{}).textContent || '';
  var sub   = (card.querySelector('.flow-sub')  ||{}).textContent || '';
  var panel = document.getElementById('flow-detail-panel');
  var list  = document.getElementById('flows-list-panel');
  if (!panel || !list) return;
  document.getElementById('flow-detail-title').textContent = title;
  document.getElementById('flow-detail-sub').textContent   = sub;
  // Show employees in this flow
  var emps = _employees.filter(function(e){ return e.flujo && e.flujo.toLowerCase().includes(flujoId.replace('-',' ')); });
  var empList = document.getElementById('flow-emp-list');
  if (emps.length === 0) {
    empList.innerHTML = '<div style="text-align:center;padding:2rem;color:var(--muted);font-size:.83rem"><div style="font-size:1.8rem;margin-bottom:.5rem">👤</div>No hay empleados asignados a este flujo aún.<br><button class="tb-btn" style="margin-top:.8rem" onclick="openModal(\'nuevo-empleado\')">+ Agregar empleado</button></div>';
  } else {
    empList.innerHTML = emps.map(function(e){
      return '<div style="display:flex;align-items:center;gap:.75rem;padding:.7rem;border-bottom:1px solid var(--border)">' +
        '<div style="width:32px;height:32px;border-radius:50%;background:linear-gradient(135deg,var(--accent),var(--accent2));display:flex;align-items:center;justify-content:center;font-size:.65rem;font-weight:800;color:#000;flex-shrink:0">'+e.initials+'</div>' +
        '<div style="flex:1"><div style="font-size:.83rem;font-weight:600">'+e.nombre+'</div><div style="font-size:.7rem;color:var(--muted)">'+e.area+' · Día '+e.dia+'</div></div>' +
        '<div style="font-size:.75rem;color:var(--muted)">'+e.progreso+'%</div>' +
        '</div>';
    }).join('');
  }
  list.style.display  = 'none';
  panel.style.display = 'block';
  document.querySelectorAll('.flow-card').forEach(function(c){ c.classList.remove('selected'); });
  card.classList.add('selected');
};
window.closeFlujoDetail = function() {
  var panel = document.getElementById('flow-detail-panel');
  var list  = document.getElementById('flows-list-panel');
  if (panel) panel.style.display = 'none';
  if (list)  list.style.display  = '';
};

/* ── EQUIPO ── */
window.editarMiembro = function(btn) {
  var row  = btn.closest('.member-row'); if(!row) return;
  var name = row.querySelector('.n') ? row.querySelector('.n').textContent.trim() : '';
  var role = row.querySelector('[class*=role-badge]') ? row.querySelector('[class*=role-badge]').textContent.trim() : 'Manager';
  document.getElementById('global-modal-content').innerHTML =
    '<h2 style="font-family:\'Syne\',sans-serif;font-size:1.3rem;font-weight:800;margin-bottom:1.5rem;letter-spacing:-.5px">Editar miembro</h2>' +
    '<div class="modal-form">' +
    '<div class="mf-group"><label>Nombre</label><input class="s-input" value="'+name+'" type="text"></div>' +
    '<div class="mf-group"><label>Rol</label><select class="s-select">' +
    '<option'+(role==='Admin'?' selected':'')+'>Admin</option>' +
    '<option'+(role==='Manager'?' selected':'')+'>Manager</option>' +
    '<option'+(role==='Viewer'?' selected':'')+'>Viewer</option></select></div>' +
    '</div>' +
    '<div style="display:flex;gap:.7rem;margin-top:1.5rem">' +
    '<button class="nav-cta" style="flex:1" onclick="toast(\'Cambios guardados\',\'ok\');closeModal()">Guardar</button>' +
    '<button class="danger-btn" style="flex:1" onclick="toast(\'Miembro eliminado\',\'warn\');closeModal()">Eliminar</button></div>';
  document.getElementById('global-modal').style.display = 'flex';
};
window.invitarMiembro = function() {
  var inp = document.querySelector('#st-equipo input[placeholder="email@empresa.com"]');
  var email = inp ? inp.value.trim() : '';
  if (!email || !email.includes('@')) { toast('Ingresá un email válido','err'); return; }
  toast('Invitación enviada a '+email,'ok'); if(inp) inp.value='';
};

/* ── CUENTA ── */
window.guardarCuenta = function() { toast('Cambios guardados','ok'); };

window.togglePasswordPanel = function() {
  var panel = document.getElementById('cuenta-pass-panel');
  if (!panel) return;
  panel.style.display = panel.style.display === 'flex' ? 'none' : 'flex';
};

window.guardarPassCuenta = function() {
  var actual  = (document.getElementById('cuenta-pass-antigua') || {}).value || '';
  var nueva   = (document.getElementById('cuenta-pass-nueva') || {}).value || '';
  var confirm = (document.getElementById('cuenta-pass-confirm') || {}).value || '';
  if (!actual || !nueva || !confirm) { toast('Completá todos los campos','err'); return; }
  if (nueva.length < 8) { toast('La nueva contraseña debe tener 8 o más caracteres','err'); return; }
  if (nueva !== confirm) { toast('Las contraseñas no coinciden','err'); return; }
  toast('Contraseña actualizada','ok');
  document.getElementById('cuenta-pass-panel').style.display = 'none';
  document.getElementById('cuenta-pass-antigua').value = '';
  document.getElementById('cuenta-pass-nueva').value = '';
  document.getElementById('cuenta-pass-confirm').value = '';
};

window.cambiarPassStrength = function(val) {
  var bar = document.getElementById('cp-strength-bar');
  var lbl = document.getElementById('cp-strength-lbl');
  if (!bar || !lbl) return;
  var score = 0;
  if (val.length >= 8) score++;
  if (/[A-Z]/.test(val)) score++;
  if (/[0-9]/.test(val)) score++;
  if (/[^A-Za-z0-9]/.test(val)) score++;
  var colors = ['#ef4444','#f59e0b','#3b82f6','#00e5a0'];
  var labels = ['Débil','Regular','Buena','Fuerte'];
  bar.style.width = (score * 25) + '%';
  bar.style.background = colors[score - 1] || 'transparent';
  lbl.textContent = score > 0 ? labels[score - 1] : '';
};

window.submitCambiarPass = function() {
  var actual   = (document.getElementById('cp-actual')  || {}).value || '';
  var nueva    = (document.getElementById('cp-nueva')   || {}).value || '';
  var confirm  = (document.getElementById('cp-confirm') || {}).value || '';
  var errEl    = document.getElementById('cp-error');
  function showErr(msg) { if(errEl){ errEl.textContent = '⚠️ ' + msg; errEl.style.display = 'block'; } }
  errEl.style.display = 'none';
  if (!actual) { showErr('Ingresá tu contraseña actual'); return; }
  if (nueva.length < 8) { showErr('La nueva contraseña debe tener al menos 8 caracteres'); return; }
  if (nueva !== confirm) { showErr('Las contraseñas no coinciden'); return; }
  toast('Contraseña actualizada correctamente','ok');
  closeModal();
};

/* ── NOTIFICACIONES TOGGLE ── */
window.toggleNotif = function(el) {
  var isOn = el.classList.contains('on');
  el.classList.toggle('on');
  var lbl = el.previousElementSibling;
  if (lbl && lbl.classList.contains('notif-status-lbl')) {
    if (isOn) {
      lbl.textContent = 'Inactivo';
      lbl.style.color = 'var(--muted)';
    } else {
      lbl.textContent = 'Activo';
      lbl.style.color = 'var(--accent)';
    }
  }
  toast(isOn ? 'Notificación desactivada' : 'Notificación activada', isOn ? 'warn' : 'ok');
};


/* ── INTEGRACIONES ── */
var _intConfigFields = {
  'Workday': [
    {label:'URL de instancia',val:'https://acme.workday.com',type:'text'},
    {label:'Client ID',val:'wday_client_••••••',type:'text'},
    {label:'Client Secret',val:'••••••••••••••••',type:'password'},
    {label:'Frecuencia de sync',type:'select',opts:['Tiempo real','Cada hora','Cada 6 horas','Diario']},
  ],
  'Google Workspace': [
    {label:'Dominio',val:'empresa.com',type:'text'},
    {label:'Admin email',val:'admin@empresa.com',type:'email'},
    {label:'Crear calendarios',type:'select',opts:['Sí, automático','No']},
    {label:'Frecuencia de sync',type:'select',opts:['Tiempo real','Cada hora','Diario']},
  ],
  'Slack': [
    {label:'Workspace',val:'empresa.slack.com',type:'text'},
    {label:'Bot Token',val:'xoxb-••••••',type:'password'},
    {label:'Canal de bienvenida',val:'#general',type:'text'},
  ],
  'DocuSign': [
    {label:'Account ID',val:'ds_••••••••',type:'text'},
    {label:'Integration Key',val:'••••••••',type:'password'},
    {label:'Plantilla por defecto',val:'Contrato laboral LATAM',type:'text'},
  ],
};
window.configurarIntegracion = function(btn) {
  var card = btn.closest('.int-card');
  var name = card ? (card.querySelector('.int-name')||{}).textContent.trim() : 'Integración';
  var meta = card ? (card.querySelector('.int-meta')||{}).textContent.trim() : '';
  var logo = card ? (card.querySelector('.int-logo')||{}).textContent.trim() : '🔌';
  var fields = _intConfigFields[name] || [
    {label:'API Key',val:'••••••••••••',type:'password'},
    {label:'Frecuencia de sync',type:'select',opts:['Tiempo real','Cada hora','Diario']},
  ];
  var fieldsHtml = fields.map(function(f){
    if(f.type==='select'){return '<div class="mf-group"><label>'+f.label+'</label><select class="s-select">'+f.opts.map(function(o){return '<option>'+o+'</option>';}).join('')+'</select></div>';}
    return '<div class="mf-group"><label>'+f.label+'</label><input class="s-input" value="'+(f.val||'')+'" type="'+f.type+'" placeholder="'+f.label+'"></div>';
  }).join('');
  document.getElementById('global-modal-content').innerHTML =
    '<div style="display:flex;align-items:center;gap:.75rem;margin-bottom:1.4rem;padding-bottom:1rem;border-bottom:1px solid var(--border,#e2e8f0)">' +
    '<div style="font-size:1.4rem;width:42px;height:42px;border-radius:10px;background:var(--surface2);border:1px solid var(--border);display:flex;align-items:center;justify-content:center;flex-shrink:0">'+logo+'</div>' +
    '<div><h2 style="font-size:1rem;font-weight:800;color:var(--text);letter-spacing:-.3px">Configurar '+name+'</h2>' +
    '<div style="font-size:.68rem;color:var(--muted)">'+meta+'</div></div></div>' +
    '<div class="modal-form">'+fieldsHtml+'</div>' +
    '<div style="margin-top:.6rem;padding:.7rem;background:rgba(0,229,160,.06);border:1px solid rgba(0,229,160,.15);border-radius:8px;font-size:.72rem;color:var(--muted);line-height:1.5">🔒 Las credenciales se almacenan cifradas y nunca se exponen en logs.</div>' +
    '<div style="display:flex;gap:.6rem;margin-top:1.2rem">' +
    '<button class="nav-cta" style="flex:1" onclick="toast(\'Configuración guardada\',\'ok\');closeModal()">Guardar</button>' +
    '<button class="tb-btn ghost" style="flex:1" onclick="closeModal()">Cancelar</button></div>';
  document.getElementById('global-modal').style.display = 'flex';
};
window.desconectarIntegracion = function(btn) {
  var card = btn.closest('.int-card');
  var name = card ? (card.querySelector('.int-name')||{}).textContent.trim() : 'Integración';
  document.getElementById('global-modal-content').innerHTML =
    '<div style="text-align:center;padding:.5rem 0">' +
    '<div style="font-size:2.2rem;margin-bottom:.8rem">⚠️</div>' +
    '<h2 style="font-size:1rem;font-weight:800;color:var(--text);margin-bottom:.5rem">Desconectar '+name+'</h2>' +
    '<p style="font-size:.82rem;color:var(--muted);margin-bottom:1.5rem;line-height:1.5">Esto detendrá la sincronización. Podés reconectar en cualquier momento.</p>' +
    '<div style="display:flex;gap:.6rem">' +
    '<button style="flex:1;padding:10px;background:#dc2626;color:#fff;border:none;border-radius:7px;cursor:pointer;font-size:.88rem;font-weight:700" onclick="toast(\''+name+' desconectado\',\'warn\');var c=this.closest(\'[id=global-modal]\').previousElementSibling;closeModal()">Sí, desconectar</button>' +
    '<button class="tb-btn ghost" style="flex:1" onclick="closeModal()">Cancelar</button></div></div>';
  /* Also visually update card */
  var _card = btn.closest('.int-card');
  document.getElementById('global-modal-content').querySelector('button[style*=dc2626]').addEventListener('click', function(){
    if(_card){ var s=_card.querySelector('.int-status'); if(s){s.textContent='Desconectado';s.className='int-status is-inactive';} var si=_card.querySelector('.sync-info'); if(si)si.style.display='none'; btn.textContent='Conectar'; btn.className='int-btn connect'; btn.onclick=function(){conectarIntegracion(btn);}; }
  });
  document.getElementById('global-modal').style.display = 'flex';
};
window.conectarIntegracion = function(btn) {
  var card = btn.closest('.int-card');
  var name = card ? (card.querySelector('.int-name')||{}).textContent.trim() : 'Integración';
  var logo = card ? (card.querySelector('.int-logo')||{}).textContent.trim() : '🔌';
  document.getElementById('global-modal-content').innerHTML =
    '<div style="display:flex;align-items:center;gap:.75rem;margin-bottom:1.4rem;padding-bottom:1rem;border-bottom:1px solid var(--border)">' +
    '<div style="font-size:1.4rem;width:42px;height:42px;border-radius:10px;background:var(--surface2);border:1px solid var(--border);display:flex;align-items:center;justify-content:center">'+logo+'</div>' +
    '<div><h2 style="font-size:1rem;font-weight:800;color:var(--text)">Conectar '+name+'</h2>' +
    '<div style="font-size:.68rem;color:var(--muted)">Configurá las credenciales de acceso</div></div></div>' +
    '<div class="modal-form">' +
    '<div class="mf-group"><label>API Key / Client ID</label><input class="s-input" id="conn-key" placeholder="Ingresá la clave de API" type="password"></div>' +
    '<div class="mf-group"><label>Client Secret (si aplica)</label><input class="s-input" placeholder="••••••••" type="password"></div>' +
    '</div>' +
    '<button class="nav-cta" style="width:100%;margin-top:1.2rem" id="conn-btn" onclick="var k=document.getElementById(\'conn-key\');if(!k||!k.value.trim()){toast(\'Ingresá la API Key\',\'err\');return;}this.textContent=\'Conectando...\';this.disabled=true;var _b=document.querySelector(\'.int-card:hover .int-btn\');setTimeout(function(){toast(\''+name+' conectado\',\'ok\');closeModal();},1400)">Conectar</button>';
  document.getElementById('global-modal').style.display = 'flex';
};
window.reconectarSAP = function(btn) {
  btn.textContent = 'Reconectando...'; btn.disabled = true;
  setTimeout(function() {
    var card = btn.closest('.int-card');
    if (card) {
      var s = card.querySelector('.int-status'); if(s){s.textContent='Conectado';s.className='int-status is-connected';}
      var si = card.querySelector('.sync-info'); if(si){si.innerHTML='<div class="sync-dot"></div>Sincronizando...';si.style.color='';}
      var m = card.querySelector('.int-meta'); if(m){m.textContent='Token renovado · 47 empleados · 0 errores';m.style.color='';}
    }
    btn.textContent='Configurar'; btn.className='int-btn'; btn.disabled=false;
    btn.setAttribute('onclick','configurarIntegracion(this)');
    toast('SAP SuccessFactors reconectado','ok');
  }, 1800);
};
window.verLogsSAP = function() {
  var logs = [
    {time:'Hace 1h 03m',type:'error',msg:'Token OAuth expirado — refresh fallido'},
    {time:'Hace 3h 15m',type:'warn',msg:'Latencia elevada en endpoint /employees (2.3s)'},
    {time:'Hace 5h 40m',type:'ok',msg:'Sync completada — 47 empleados actualizados'},
    {time:'Ayer 18:22',type:'ok',msg:'Módulo Performance sincronizado'},
    {time:'Ayer 09:00',type:'ok',msg:'Sync diaria — sin errores'},
  ];
  var icons = {error:'🔴',warn:'🟡',ok:'🟢'};
  document.getElementById('global-modal-content').innerHTML =
    '<h2 style="font-size:1rem;font-weight:800;color:var(--text);margin-bottom:1.2rem;letter-spacing:-.3px">📋 Logs — SAP SuccessFactors</h2>' +
    '<div style="display:flex;flex-direction:column;gap:.4rem;max-height:320px;overflow-y:auto">' +
    logs.map(function(l){return '<div style="display:flex;gap:.65rem;align-items:flex-start;padding:.6rem .75rem;background:var(--surface2);border-radius:8px;border:1px solid var(--border)"><span style="flex-shrink:0">'+icons[l.type]+'</span><div style="flex:1"><div style="font-size:.78rem;font-weight:600;color:var(--text)">'+l.msg+'</div><div style="font-size:.65rem;color:var(--muted);margin-top:.1rem">'+l.time+'</div></div></div>';}).join('') +
    '</div>' +
    '<button class="tb-btn ghost" style="width:100%;margin-top:1rem" onclick="closeModal()">Cerrar</button>';
  document.getElementById('global-modal').style.display = 'flex';
};

/* ── LOGO UPLOAD ── */
window.handleLogoUpload = function(input) {
  var file = input.files[0]; if(!file) return;
  if(file.size > 500*1024){ toast('Archivo muy grande (máx 500KB)','err'); return; }
  var reader = new FileReader();
  reader.onload = function(e){
    var prev = document.getElementById('org-logo-preview'); if(!prev) return;
    prev.style.cssText += ';background-image:url('+e.target.result+');background-size:cover;background-position:center;color:transparent';
    toast('Logo actualizado','ok');
  };
  reader.readAsDataURL(file);
};

/* ── REPORTES ── */
var _reportPreviewData = {
  'Reporte de onboarding': {
    icon: '📊', badge: '📅 Mensual',
    stats: [['Empleados procesados','47'],['Completitud promedio','74%'],['Tiempo prom.','8.2 días'],['NPS','78']],
    highlights: ['Ana García completó onboarding en Día 4 (82%)', 'Paula Vera lidera con 95% de avance', 'Carlos Flores en riesgo — sin actividad 3 días', '3 empleados inician el lunes próximo']
  },
  'Analytics ejecutivo': {
    icon: '📈', badge: '',
    stats: [['Tasa de retención 90d','94%'],['NPS empleados nuevos','78'],['Abandono','6%'],['Comparativa QoQ','+12 pts']],
    highlights: ['Retención aumentó 6% vs trimestre anterior', 'NPS creció 12 puntos respecto a Q3 2025', 'Tiempo de onboarding redujo 5 días vs el año anterior', 'Mayor tasa de éxito en área Legal & Finanzas (95%)']
  },
  'Riesgo de fallo en la tarea': {
    icon: '⚠️', badge: '📅 Semanal',
    stats: [['En riesgo alto','2'],['En riesgo medio','3'],['Score prom. semana','68/100'],['Resueltos esta semana','1']],
    highlights: ['Carlos Flores — Día 12, 18% completitud. Sin actividad 3 días.', 'María Fernández — Documentos sin firmar 5 días.', 'Sofía López — Perfil al 35%, 9 días en onboarding.', 'Se recomienda contacto inmediato con los 2 casos críticos.']
  },
  'Por departamento': {
    icon: '👥', badge: '',
    stats: [['Legal & Fin.','95%'],['RRHH','82%'],['Producto','70%'],['Ventas','30%']],
    highlights: ['Legal & Finanzas lidera completitud (95%)', 'Ventas requiere atención urgente (30% prom.)', 'Marketing creció 15% vs mes anterior', 'Comunicación Interna: 40%, 3 empleados activos']
  }
};

window.vistaPrevia = function(btn) {
  if(event) event.stopPropagation();
  var card  = btn.closest('.report-card');
  var title = card ? (card.querySelector('.rc-title')||{}).textContent.trim() : 'Reporte';
  var desc  = card ? (card.querySelector('.rc-desc') ||{}).textContent.trim() : '';
  var date  = card ? (card.querySelector('.rc-date') ||{}).textContent.trim() : '';
  var data  = _reportPreviewData[title] || null;

  var statsHtml = '';
  var highlightsHtml = '';
  if (data) {
    statsHtml = '<div style="display:grid;grid-template-columns:1fr 1fr;gap:.6rem;margin-bottom:1rem">' +
      data.stats.map(function(s){ return '<div style="background:var(--surface2);border:1px solid var(--border);border-radius:8px;padding:.6rem .8rem"><div style="font-size:.58rem;text-transform:uppercase;letter-spacing:.06em;color:var(--muted);margin-bottom:.15rem;font-weight:700">'+s[0]+'</div><div style="font-size:1rem;font-weight:800;color:var(--text)">'+s[1]+'</div></div>'; }).join('') +
      '</div>';
    highlightsHtml = '<div style="background:var(--surface2);border:1px solid var(--border);border-radius:10px;padding:.9rem 1rem;margin-bottom:1rem"><div style="font-size:.62rem;text-transform:uppercase;letter-spacing:.1em;font-weight:700;color:var(--muted);margin-bottom:.6rem">Puntos clave</div>' +
      data.highlights.map(function(h){ return '<div style="font-size:.78rem;color:var(--text);padding:.3rem 0;border-bottom:1px solid var(--border);line-height:1.5">• '+h+'</div>'; }).join('') +
      '</div>';
  } else {
    highlightsHtml = '<div style="background:var(--surface2);border-radius:10px;padding:1.2rem;border:1px solid var(--border);margin-bottom:1rem;font-size:.82rem;color:var(--muted);text-align:center">'+desc+'</div>';
  }

  document.getElementById('global-modal-content').innerHTML =
    '<div style="display:flex;align-items:center;gap:.75rem;margin-bottom:1.2rem;padding-bottom:1rem;border-bottom:1px solid var(--border)">' +
    '<div style="font-size:1.6rem">'+(data?data.icon:'📊')+'</div>' +
    '<div><h2 style="font-family:\'Syne\',sans-serif;font-size:1rem;font-weight:800;letter-spacing:-.3px;color:var(--text)">'+title+'</h2>' +
    '<div style="font-size:.7rem;color:var(--muted)">'+date+'</div></div></div>' +
    statsHtml + highlightsHtml +
    '<div style="display:flex;gap:.6rem">' +
    '<button class="nav-cta" style="flex:1" onclick="descargarReporte(this.closest(\'div\'));toast(\'Descargando '+title+'...\',\'ok\');closeModal()">↓ Descargar PDF</button>' +
    '<button class="tb-btn ghost" style="flex:1" onclick="closeModal()">Cerrar</button></div>';
  document.getElementById('global-modal').style.display = 'flex';
};
window.descargarReporte = function(btn) {
  if(event) event.stopPropagation();
  var card  = btn ? btn.closest('.report-card') : null;
  var title = card ? (card.querySelector('.rc-title')||{}).textContent.trim() : 'reporte';
  var btn2 = btn && btn.tagName ? btn : null;
  if(btn2){ btn2.textContent='Descargando...'; btn2.disabled=true; }
  toast('Preparando ' + title + '...', 'ok');
  setTimeout(function(){
    toast('✓ ' + title + '.pdf descargado','ok');
    if(btn2){ btn2.textContent='Descargar'; btn2.disabled=false; }
  }, 1800);
};

/* ── BAR DAYS ── */
window.selectBarDay = function(col, dia, count) {
  document.querySelectorAll('.bar-col').forEach(function(c){ c.classList.remove('bar-col-selected'); var b=c.querySelector('.bar'); if(b) b.classList.remove('active'); });
  col.classList.add('bar-col-selected');
  var bar=col.querySelector('.bar'); if(bar) bar.classList.add('active');
  var label=document.getElementById('bar-day-label');
  if(label) label.textContent = dia+' seleccionado: '+count+(count===1?' ingreso':' ingresos');
};

/* ── PERIOD TABS ── */
window.setPeriod = function(btn, period) {
  var grp = btn.closest('.period-tabs');
  if(grp) grp.querySelectorAll('.ptab').forEach(function(b){ b.classList.remove('active'); });
  btn.classList.add('active');
  toast('Mostrando datos de los últimos '+period,'ok');
};


window.marcarLeidas = function() {
  document.querySelectorAll('.alert-card:not(.resolved)').forEach(function(c){ c.style.opacity='.5'; });
  toast('Todas las alertas marcadas como leídas','ok');
  var dot = document.querySelector('.notif-dot');
  if (dot) dot.style.display = 'none';
};

window._updateNotifDot = function() {
  var dot = document.querySelector('.notif-dot');
  if (!dot) return;
  var unread = document.querySelectorAll('#page-alertas .alert-card:not(.resolved)').length;
  dot.style.display = unread > 0 ? 'block' : 'none';
  dot.title = unread + ' notificaciones sin leer';
};

window.exportarAnalytics = function() {
  document.getElementById('global-modal-content').innerHTML =
    '<h2 style="font-family:\'Syne\',sans-serif;font-size:1.1rem;font-weight:800;margin-bottom:.4rem;letter-spacing:-.3px">↓ Exportar Analytics</h2>' +
    '<p style="font-size:.8rem;color:var(--muted);margin-bottom:1.2rem">Elegí el formato y el período a exportar.</p>' +
    '<div class="modal-form">' +
    '<div class="mf-group"><label>Formato</label><select class="s-select" id="exp-fmt"><option>PDF (informe visual)</option><option>CSV (datos crudos)</option><option>Excel (.xlsx)</option></select></div>' +
    '<div class="mf-group"><label>Período</label><select class="s-select" id="exp-period"><option>Último mes</option><option>Últimos 3 meses</option><option>Último año</option><option>Todo el historial</option></select></div>' +
    '<div class="mf-group"><label>Incluir</label><div style="display:flex;flex-direction:column;gap:.35rem;margin-top:.3rem">' +
    ['KPIs principales','Ingresos por mes','Progreso por área','Funnel de onboarding','Riesgo de fallo'].map(function(m){
      return '<label style="display:flex;align-items:center;gap:.5rem;font-size:.81rem;font-weight:400;text-transform:none;letter-spacing:0;color:var(--text);cursor:pointer"><input type="checkbox" checked> '+m+'</label>';
    }).join('') +
    '</div></div>' +
    '</div>' +
    '<button class="nav-cta" style="width:100%;margin-top:1.2rem" onclick="var fmt=document.getElementById(\'exp-fmt\').value;var period=document.getElementById(\'exp-period\').value;toast(\'Exportando (\'+fmt+\') — \'+period+\'...\',\'ok\');setTimeout(function(){toast(\'✓ Archivo listo para descargar\',\'ok\');},1600);closeModal()">Exportar ahora</button>';
  document.getElementById('global-modal').style.display = 'flex';
};

/* ── LOGOUT MODAL ── */
window.openLogoutModal = function() {
  openModal('logout-confirm');
};
window.closeLogoutModal = function() {
  closeModal();
};

/* ── RING CHART — ver grupo empleados ── */
var _ringData = {
  activos: {
    color: 'var(--accent)', label: 'Activos',
    employees: [
      { name: 'Ana García',    area: 'Diseño UX',  progress: 82, day: 'Día 4',  status: 'Activo' },
      { name: 'Paula Vera',    area: 'Finanzas',    progress: 95, day: 'Día 2',  status: 'Activo' },
      { name: 'Roberto Díaz',  area: 'Producto',    progress: 70, day: 'Día 5',  status: 'Activo' },
      { name: 'Matías Ruiz',   area: 'Backend Dev', progress: 61, day: 'Día 7',  status: 'Activo' },
      { name: 'Carla Pérez',   area: 'Marketing',   progress: 55, day: 'Día 6',  status: 'Activo' },
      { name: 'Diego Morel',   area: 'Ventas',      progress: 43, day: 'Día 8',  status: 'Activo' },
      { name: 'Romina Castro', area: 'Legal',       progress: 78, day: 'Día 3',  status: 'Activo' },
    ]
  },
  pendientes: {
    color: 'var(--warn)', label: 'Pendientes',
    employees: [
      { name: 'Sofía López',   area: 'Marketing',   progress: 35, day: 'Día 9',  status: 'Pendiente' },
      { name: 'Lucas Torres',  area: 'Frontend Dev', progress: 48, day: 'Día 6',  status: 'Pendiente' },
      { name: 'Valeria Ríos',  area: 'RRHH',         progress: 22, day: 'Día 11', status: 'Pendiente' },
    ]
  },
  riesgo: {
    color: 'var(--red)', label: 'En riesgo',
    employees: [
      { name: 'Carlos Flores',   area: 'Ventas',  progress: 18, day: 'Día 12', status: 'En riesgo' },
      { name: 'María Fernández', area: 'RRHH',    progress: 22, day: 'Día 11', status: 'En riesgo' },
    ]
  }
};

window.verGrupoEmpleados = function(grupo) {
  var data = _ringData[grupo];
  if (!data) return;
  var rows = data.employees.map(function(e) {
    var ini = e.name.split(' ').map(function(w){return w[0];}).join('').slice(0,2).toUpperCase();
    var pctColor = e.progress >= 70 ? '#16a34a' : e.progress >= 40 ? '#d97706' : '#dc2626';
    return '<div style="display:flex;align-items:center;gap:.75rem;padding:.65rem .75rem;border-radius:8px;transition:background .12s" onmouseover="this.style.background=\'var(--bg2,#fafaf7)\'" onmouseout="this.style.background=\'transparent\'">' +
      '<div style="width:32px;height:32px;border-radius:50%;background:'+data.color+';display:flex;align-items:center;justify-content:center;font-size:.65rem;font-weight:800;color:#fff;flex-shrink:0;font-family:\'Syne\',sans-serif">'+ini+'</div>' +
      '<div style="flex:1;min-width:0"><div style="font-size:.84rem;font-weight:600;color:var(--text,#1e1e1e)">'+e.name+'</div><div style="font-size:.7rem;color:var(--muted,#64748b)">'+e.area+'</div></div>' +
      '<div style="text-align:right;flex-shrink:0"><div style="font-size:.72rem;font-weight:700;color:'+pctColor+'">'+e.progress+'%</div><div style="font-size:.65rem;color:var(--muted,#64748b)">'+e.day+'</div></div>' +
      '</div>';
  }).join('');

  document.getElementById('global-modal-content').innerHTML =
    '<div style="display:flex;align-items:center;gap:.7rem;margin-bottom:1.2rem;padding-bottom:1rem;border-bottom:1px solid var(--border,#e2e8f0)">' +
    '<div style="width:12px;height:12px;border-radius:50%;background:'+data.color+';flex-shrink:0"></div>' +
    '<h3 style="font-size:1rem;font-weight:700;color:var(--text,#1e1e1e)">Empleados '+data.label+'</h3>' +
    '<span style="margin-left:auto;font-size:.75rem;color:var(--muted,#64748b)">'+data.employees.length+' empleados</span></div>' +
    '<div style="display:flex;flex-direction:column;gap:2px">'+rows+'</div>' +
    '<button onclick="navigate(\'empleados\');closeModal()" style="width:100%;margin-top:1rem;padding:9px;background:var(--accent,#6366f1);color:#fff;border:none;border-radius:7px;cursor:pointer;font-size:.85rem;font-weight:700;transition:background .15s">Ver todos en Empleados →</button>';
  document.getElementById('global-modal').style.display = 'flex';
};

/* ── ALERTA DETALLE ── */
window.verAlertaDetalle = function(card) {
  if (event && event.target.closest('.act-btn')) return; // ignore clicks on action buttons
  var title  = card.querySelector('.alert-title')  ? card.querySelector('.alert-title').textContent.trim()  : 'Alerta';
  var desc   = card.querySelector('.alert-desc')   ? card.querySelector('.alert-desc').textContent.trim()   : '';
  var time   = card.querySelector('.alert-time')   ? card.querySelector('.alert-time').textContent.trim()   : '';
  var pill   = card.querySelector('.pill')         ? card.querySelector('.pill').textContent.trim()         : '';
  var icon   = card.querySelector('.alert-icon-wrap') ? card.querySelector('.alert-icon-wrap').textContent.trim() : '⚠️';
  var isCrit = card.classList.contains('crit');
  var isWarn = card.classList.contains('warn');
  var borderColor = isCrit ? '#dc2626' : isWarn ? '#d97706' : '#6366f1';

  var actBtns = card.querySelectorAll('.act-btn');
  var actionHtml = Array.from(actBtns).map(function(b) {
    var label = b.textContent.trim();
    var isPrimary = b.classList.contains('primary');
    return '<button onclick="'+b.getAttribute('onclick')+';closeModal()" style="flex:1;padding:9px;border:1px solid '+(isPrimary?'var(--accent,#6366f1)':'var(--border,#e2e8f0)')+';background:'+(isPrimary?'var(--accent,#6366f1)':'transparent')+';color:'+(isPrimary?'#fff':'var(--muted,#64748b)')+';border-radius:7px;cursor:pointer;font-size:.84rem;font-weight:700">'+label+'</button>';
  }).join('');

  document.getElementById('global-modal-content').innerHTML =
    '<div style="display:flex;align-items:flex-start;gap:.9rem;margin-bottom:1.2rem">' +
    '<div style="font-size:1.6rem;flex-shrink:0">'+icon+'</div>' +
    '<div><h3 style="font-size:.95rem;font-weight:700;color:var(--text,#1e1e1e);margin-bottom:.3rem">'+title+'</h3>' +
    '<span style="font-size:.68rem;font-weight:700;background:'+(isCrit?'rgba(220,38,38,.1)':isWarn?'rgba(217,119,6,.1)':'rgba(99,102,241,.1)')+';color:'+borderColor+';padding:.15rem .55rem;border-radius:20px">'+pill+'</span></div></div>' +
    '<div style="background:var(--bg2,#fafaf7);border:1px solid var(--border,#e2e8f0);border-left:3px solid '+borderColor+';border-radius:8px;padding:1rem;margin-bottom:1rem">' +
    '<p style="font-size:.84rem;color:var(--text,#1e1e1e);line-height:1.6;margin-bottom:.6rem">'+desc+'</p>' +
    '<div style="font-size:.72rem;color:var(--muted,#64748b)">🕐 '+time+'</div></div>' +
    '<div style="display:grid;grid-template-columns:1fr 1fr;gap:.5rem;margin-bottom:1rem">' +
    _detailCard('Prioridad', pill) + _detailCard('Detectado', time) +
    _detailCard('Estado', isCrit?'Crítica':isWarn?'Advertencia':'Informativa') + _detailCard('Módulo', 'Onboarding') +
    '</div>' +
    (actionHtml ? '<div style="display:flex;gap:.55rem;margin-top:.5rem">'+actionHtml+'</div>' : '') +
    '<button onclick="closeModal()" style="width:100%;margin-top:.5rem;padding:8px;border:1px solid var(--border,#e2e8f0);background:transparent;border-radius:7px;cursor:pointer;font-size:.82rem;color:var(--muted,#64748b)">Cerrar</button>';
  document.getElementById('global-modal').style.display = 'flex';
};
function _detailCard(label, val) {
  return '<div style="background:var(--bg2,#fafaf7);padding:.6rem .8rem;border-radius:7px;border:1px solid var(--border,#e2e8f0)"><div style="font-size:.58rem;text-transform:uppercase;letter-spacing:.06em;color:var(--muted,#64748b);margin-bottom:.2rem;font-weight:700">'+label+'</div><div style="font-size:.82rem;font-weight:600;color:var(--text,#1e1e1e)">'+val+'</div></div>';
}

/* ── ANALYTICS BAR DETAIL ── */
var _monthlyData = {
  'Mar':  { count:3,  emps:['Valentina G.','Carlos M.','Sofia R.']},
  'Abr':  { count:5,  emps:['Roberto D.','Ana G.','Luis F.','Paula V.','Marco A.']},
  'May':  { count:4,  emps:['Diego T.','Carmen L.','Facundo P.','Natalia S.']},
  'Jun':  { count:7,  emps:['Esteban R.','Florencia M.','Hugo C.','Isabel N.','Javier O.','Karen P.','Leonardo Q.']},
  'Jul':  { count:6,  emps:['Mariana R.','Nicolás S.','Olga T.','Pablo U.','Quentin V.','Rosa W.']},
  'Ago':  { count:9,  emps:['Samuel X.','Teresa Y.','Ulises Z.','Verónica A.','Walter B.','Xavier C.','Yolanda D.','Zoila E.','Agustín F.']},
  'Sep':  { count:8,  emps:['Beatriz G.','Cecilia H.','Daniel I.','Elena J.','Fernando K.','Gabriela L.','Héctor M.','Irene N.']},
  'Oct':  { count:11, emps:['Julio O.','Karina P.','Lucas Q.','Mercedes R.','Nelson S.','Olga T.','Pedro U.','Quintín V.','Raúl W.','Silvia X.','Tomás Y.']},
  'Nov':  { count:10, emps:['Ulises Z.','Valentín A.','Wendy B.','Ximena C.','Yanina D.','Zacarías E.','Alba F.','Bernardo G.','Claudia H.','Daniel I.']},
  'Dic':  { count:8,  emps:['Emilio J.','Fernanda K.','Gustavo L.','Helena M.','Ignacio N.','Juliana O.','Kiko P.','Laura Q.']},
  'Ene':  { count:12, emps:['Manuel R.','Nadia S.','Oscar T.','Patricia U.','Quirino V.','Raquel W.','Santiago X.','Tamara Y.','Ulises Z.','Victoria A.','Walter B.','Ximena C.']},
};

window.verBarDetalle = function(col) {
  var lbl  = col.querySelector('.an-bc-lbl');
  var mes  = lbl ? lbl.textContent.trim() : '';
  var data = _monthlyData[mes];
  if (!data) { toast('Sin datos para '+mes,'warn'); return; }
  
  // Highlight selected bar
  document.querySelectorAll('.an-bc-col').forEach(function(c){
    var b = c.querySelector('.an-bc-bar');
    if(b){ b.classList.remove('hi'); b.style.opacity='0.55'; }
  });
  var bar = col.querySelector('.an-bc-bar');
  if (bar) { bar.style.opacity='1'; bar.classList.add('hi'); }

  var empList = data.emps.map(function(e){
    var ini = e.split(' ').map(function(w){return w[0]||'';}).join('').slice(0,2).toUpperCase();
    return '<div style="display:flex;align-items:center;gap:.6rem;padding:.5rem .6rem;border-radius:7px;transition:background .12s" onmouseover="this.style.background=\'var(--surface2,#f4f4f1)\'" onmouseout="this.style.background=\'transparent\'">' +
      '<div style="width:28px;height:28px;border-radius:50%;background:var(--accent,#6366f1);display:flex;align-items:center;justify-content:center;font-size:.58rem;font-weight:800;color:#fff;flex-shrink:0">'+ini+'</div>' +
      '<span style="font-size:.8rem;color:var(--text,#1e1e1e)">'+e+'</span></div>';
  }).join('');

  document.getElementById('global-modal-content').innerHTML =
    '<div style="display:flex;align-items:center;gap:.75rem;margin-bottom:1.2rem;padding-bottom:1rem;border-bottom:1px solid var(--border,#e2e8f0)">' +
    '<div style="width:40px;height:40px;border-radius:10px;background:rgba(99,102,241,.1);display:flex;align-items:center;justify-content:center;font-size:1.2rem;flex-shrink:0">📅</div>' +
    '<div><h2 style="font-size:1rem;font-weight:800;color:var(--text)">'+mes+' — Ingresos</h2>' +
    '<div style="font-size:.68rem;color:var(--muted)">'+data.count+' empleados incorporados este mes</div></div></div>' +
    '<div style="display:grid;grid-template-columns:1fr 1fr;gap:.6rem;margin-bottom:1rem">' +
    '<div style="background:var(--surface2);border:1px solid var(--border);border-radius:8px;padding:.6rem .8rem"><div style="font-size:.58rem;text-transform:uppercase;letter-spacing:.06em;color:var(--muted);margin-bottom:.15rem;font-weight:700">Total ingresos</div><div style="font-size:1.2rem;font-weight:800;color:var(--accent)">'+data.count+'</div></div>' +
    '<div style="background:var(--surface2);border:1px solid var(--border);border-radius:8px;padding:.6rem .8rem"><div style="font-size:.58rem;text-transform:uppercase;letter-spacing:.06em;color:var(--muted);margin-bottom:.15rem;font-weight:700">Estado</div><div style="font-size:.82rem;font-weight:700;color:var(--green)">✓ Procesados</div></div>' +
    '</div>' +
    '<div style="font-size:.68rem;text-transform:uppercase;letter-spacing:.08em;font-weight:700;color:var(--muted);margin-bottom:.5rem">Empleados incorporados</div>' +
    '<div style="display:flex;flex-direction:column;gap:2px;max-height:240px;overflow-y:auto">'+empList+'</div>' +
    '<button onclick="closeModal()" style="width:100%;margin-top:1rem;padding:9px;border:1px solid var(--border);background:transparent;border-radius:7px;cursor:pointer;font-size:.82rem;color:var(--muted)">Cerrar</button>';
  document.getElementById('global-modal').style.display = 'flex';
};

/* ── PAGINATION EMPLEADOS ── */
window.pagEmpleados = function(page) {
  document.querySelectorAll('.pag-btn').forEach(function(b){ b.classList.remove('active'); });
  document.querySelectorAll('.pag-btn').forEach(function(b){ if(b.textContent.trim() == String(page)) b.classList.add('active'); });
  var rows = document.querySelectorAll('#emp-tbody tr[data-nombre]');
  var total = rows.length;
  var perPage = 8;
  var start = (page-1)*perPage;
  var shown = 0;
  rows.forEach(function(r,i){
    var vis = (i >= start && i < start+perPage);
    r.style.display = vis ? '' : 'none';
    if(vis) shown++;
  });
  var info = document.querySelector('.pag-info');
  if(info) info.textContent = 'Mostrando '+(start+1)+'-'+Math.min(start+perPage,total)+' de '+total+' empleados';
  if(page > 1) toast('Página '+page,'ok');
};

/* ── VER DOCS (API) ── */
if (!_modals['ver-docs']) {
  _modals['ver-docs'] = function() {
    return '<h2 style="font-family:\'Syne\',sans-serif;font-size:1.1rem;font-weight:800;margin-bottom:1rem;letter-spacing:-.3px">📄 Documentación API</h2>' +
      '<p style="font-size:.83rem;color:var(--muted,#64748b);margin-bottom:1.2rem;line-height:1.6">La documentación completa está disponible en el portal de developers de LaborAr.</p>' +
      '<div style="display:flex;flex-direction:column;gap:.5rem;margin-bottom:1.2rem">' +
      _docsLink('🔗','REST API Reference','docs.laborar.com/api/v1') +
      _docsLink('🔐','Autenticación & JWT','docs.laborar.com/api/auth') +
      _docsLink('🪝','Webhooks & Eventos','docs.laborar.com/webhooks') +
      _docsLink('📦','SDKs disponibles','docs.laborar.com/sdks') +
      '</div>' +
      '<button onclick="toast(\'Abriendo docs...\',\'ok\');closeModal()" style="width:100%;padding:10px;background:var(--accent,#6366f1);color:#fff;border:none;border-radius:7px;cursor:pointer;font-size:.88rem;font-weight:700">Ir a la documentación →</button>';
  };
}
function _docsLink(icon, title, url) {
  return '<div style="display:flex;align-items:center;gap:.75rem;padding:.75rem;background:var(--bg2,#fafaf7);border:1px solid var(--border,#e2e8f0);border-radius:8px;cursor:pointer;transition:border-color .15s" onmouseover="this.style.borderColor=\'var(--accent,#6366f1)\'" onmouseout="this.style.borderColor=\'var(--border,#e2e8f0)\'" onclick="toast(\'Abriendo '+title+'...\',\'ok\')">' +
    '<span style="font-size:1.1rem">'+icon+'</span>' +
    '<div style="flex:1"><div style="font-size:.83rem;font-weight:600;color:var(--text,#1e1e1e)">'+title+'</div>' +
    '<div style="font-size:.68rem;color:var(--muted,#64748b)">'+url+'</div></div>' +
    '<span style="font-size:.7rem;color:var(--muted,#64748b)">→</span></div>';
}

/* ── NOTIFICACIONES modal — show real data ── */
if (_modals['notificaciones']) {
  var _origNotif = _modals['notificaciones'];
  _modals['notificaciones'] = function() {
    var empData = _getEmployees();
    var staticItems = [
      { icon:'🔴', title:'Carlos Flores — Sin actividad por 3 días', sub:'Hace 2h · Alta prioridad', dot:'#dc2626' },
      { icon:'⚠️', title:'María Fernández — Documentos sin firmar', sub:'Hace 5h · Bloqueo legal', dot:'#d97706' },
      { icon:'🚨', title:'Workday — Error de sincronización', sub:'Hace 1h · Sistema', dot:'#dc2626' },
      { icon:'📋', title:'Sofía López — Perfil al 35%', sub:'Hace 6h · Media prioridad', dot:'#d97706' },
      { icon:'📊', title:'Reporte mensual disponible', sub:'Hoy · Informativo', dot:'#6366f1' },
    ];
    var empItems = empData.slice(0,3).map(function(e){
      return { icon:'👤', title:e.nombre+' — '+e.area, sub:'Ingresó: '+e.ingreso, dot:'#16a34a' };
    });
    var allItems = empItems.concat(staticItems);
    var rows = allItems.map(function(it){
      return '<div style="display:flex;align-items:flex-start;gap:.65rem;padding:.65rem .75rem;border-radius:8px;cursor:pointer;transition:background .12s" onmouseover="this.style.background=\'var(--bg2,#fafaf7)\'" onmouseout="this.style.background=\'transparent\'" onclick="closeModal();navigate(\'alertas\')">' +
        '<span style="font-size:.95rem;flex-shrink:0;margin-top:1px">'+it.icon+'</span>' +
        '<div style="flex:1;min-width:0"><div style="font-size:.8rem;font-weight:600;color:var(--text,#1e1e1e);margin-bottom:.1rem">'+it.title+'</div>' +
        '<div style="font-size:.68rem;color:var(--muted,#64748b)">'+it.sub+'</div></div>' +
        '<div style="width:7px;height:7px;border-radius:50%;background:'+it.dot+';flex-shrink:0;margin-top:5px"></div></div>';
    }).join('');
    return '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:1rem;padding-bottom:.8rem;border-bottom:1px solid var(--border,#e2e8f0)">' +
      '<h3 style="font-size:1rem;font-weight:700;color:var(--text,#1e1e1e)">🔔 Notificaciones</h3>' +
      '<span style="font-size:.68rem;font-weight:700;background:rgba(220,38,38,.1);color:#dc2626;padding:.15rem .55rem;border-radius:20px">'+allItems.length+' nuevas</span></div>' +
      '<div style="display:flex;flex-direction:column;gap:2px;max-height:360px;overflow-y:auto">'+rows+'</div>' +
      '<button onclick="document.querySelectorAll(\'.notif-dot\').forEach(function(d){d.style.display=\'none\'});closeModal()" style="width:100%;margin-top:.8rem;padding:8px;border:1px solid var(--border,#e2e8f0);background:transparent;border-radius:7px;cursor:pointer;font-size:.82rem;color:var(--muted,#64748b)">Marcar todas como leídas</button>';
  };
}