/* ═══════════════════════════════════════════════
   LABORAR — MÓDULOS: ASISTENCIA, HORARIOS, RECURSOS
   ═══════════════════════════════════════════════ */

/* ── NAVIGATE PATCH: add new pages to APP_PAGES ── */
document.addEventListener('DOMContentLoaded', function() {
  // Patch APP_PAGES to include new modules
  // This runs after app.js sets APP_PAGES, so we hook navigate
  var _origNav = window.navigate;
  if (_origNav) {
    window.navigate = function(page) {
      var newPages = ['asistencia','horarios','recursos'];
      if (newPages.includes(page)) {
        // Show sidebar, hide all pages, show target
        var sidebar = document.getElementById('app-sidebar');
        if (sidebar) sidebar.style.display = 'flex';
        document.querySelectorAll('.page').forEach(function(p){ p.classList.remove('active'); });
        document.querySelectorAll('[data-nav]').forEach(function(item){
          item.classList.toggle('active', item.dataset.nav === page);
        });
        var target = document.getElementById('page-' + page);
        if (target) { target.classList.add('active'); window.scrollTo(0,0); }
        history.pushState(null, '', '#' + page);
        if (window.lucide) lucide.createIcons();
        // Init modules on first visit
        if (page === 'recursos') initRecursos();
        if (page === 'asistencia') initAsistencia();
        if (page === 'horarios') initHorarios();
        return;
      }
      _origNav(page);
    };
  }

  // Wire new nav buttons if not already wired
  document.querySelectorAll('[data-nav]').forEach(function(item) {
    // Remove duplicate listeners by using a flag
    if (!item._navWired) {
      item._navWired = true;
      item.addEventListener('click', function(e) {
        e.stopPropagation();
        navigate(item.dataset.nav);
      });
    }
  });

  if (window.lucide) lucide.createIcons();
});

/* ══════════════════════════════════════════
   ASISTENCIA
   ══════════════════════════════════════════ */

// Función para inicializar la página de asistencia
async function initAsistencia() {
  try {
    // Actualizar botones de asistencia
    actualizarBotonesAsistencia();
    
    // Cargar datos de asistencia para la vista semanal
    await cargarAsistenciaSemanal();
  } catch (error) {
    console.error('Error inicializando asistencia:', error);
  }
}

// Función para cargar datos de asistencia semanal desde la API
async function cargarAsistenciaSemanal() {
  try {
    const token = window.getAccessToken ? window.getAccessToken() : null;
    if (!token) return;

    const response = await fetch('http://localhost:3001/api/asistencia', {
      headers: {
        'Authorization': `Bearer ${token}`
      }
    });

    const data = await response.json();

    if (response.ok && data.asistencia) {
      // Aquí puedes procesar los datos para mostrar en la tabla
      // Por ahora, solo mostramos un mensaje de que los datos se cargaron
      console.log('Datos de asistencia cargados:', data.asistencia);
      toast('Datos de asistencia actualizados.', 'ok');
    } else {
      console.error('Error cargando asistencia:', data.error);
    }
  } catch (error) {
    console.error('Error cargando asistencia semanal:', error);
  }
}

window.asistenciaVista = function(btn, vista) {
  document.querySelectorAll('#asistencia-view-tabs .ptab').forEach(function(b){ b.classList.remove('active'); });
  btn.classList.add('active');
  var semana = document.getElementById('asistencia-semana-view');
  if (semana) semana.style.display = vista === 'semana' ? 'block' : 'none';
  if (vista === 'mes') {
    if (semana) semana.innerHTML = _buildMesView();
  }
};

function _buildMesView() {
  return '<div class="card"><div class="card-header"><h3>Vista mensual — Abril 2026</h3></div>' +
    '<div class="card-body" style="color:var(--muted);font-size:.85rem;text-align:center;padding:2rem">📅 Vista mensual disponible próximamente</div></div>';
}

window.filtrarAsistencia = function(q) {
  q = q.toLowerCase();
  document.querySelectorAll('#asistencia-tbody tr').forEach(function(row) {
    var text = row.textContent.toLowerCase();
    row.style.display = (!q || text.includes(q)) ? '' : 'none';
  });
};

window.verAsistenciaDetalle = function(nombre, dia) {
  var estados = {
    presencial: { label:'Presencial', icon:'🏢', color:'#16a34a', desc:'Jornada presencial en oficina.' },
    remoto:     { label:'Remoto',     icon:'🏠', color:'#2563eb', desc:'Trabajo remoto desde el domicilio.' },
    ausente:    { label:'Ausente',    icon:'❌', color:'#dc2626', desc:'No se registró asistencia.' },
    libre:      { label:'Libre/Feriado', icon:'🌟', color:'#64748b', desc:'Día no laborable.' },
  };

  // Determine state from the pill that was clicked
  var pill = event && event.target;
  var estado = 'presencial';
  if (pill) {
    if (pill.classList.contains('remoto')) estado = 'remoto';
    else if (pill.classList.contains('ausente')) estado = 'ausente';
    else if (pill.classList.contains('libre')) estado = 'libre';
  }
  var est = estados[estado];

  document.getElementById('global-modal-content').innerHTML =
    '<div style="display:flex;align-items:center;gap:.9rem;margin-bottom:1.2rem;padding-bottom:1rem;border-bottom:1px solid var(--border)">' +
    '<div style="font-size:1.8rem">'+est.icon+'</div>' +
    '<div><h3 style="font-size:.95rem;font-weight:700;color:var(--text)">'+nombre+' — '+dia+'</h3>' +
    '<span style="font-size:.7rem;font-weight:700;background:rgba(0,0,0,.06);padding:.15rem .5rem;border-radius:20px;color:var(--muted)">Semana del 7 al 11 de Abril</span></div></div>' +
    '<div style="display:grid;grid-template-columns:1fr 1fr;gap:.6rem;margin-bottom:1rem">' +
    _dc('Estado', '<span style="font-weight:700;color:'+est.color+'">'+est.label+'</span>') +
    _dc('Día', dia) +
    _dc('Entrada', estado==='presencial'||estado==='remoto' ? '09:02' : '—') +
    _dc('Salida',  estado==='presencial'||estado==='remoto' ? '18:07' : '—') +
    _dc('Horas',   estado==='presencial'||estado==='remoto' ? '8h 5min' : '0h') +
    _dc('Modalidad', est.label) +
    '</div>' +
    (estado === 'ausente' ?
      '<div style="background:rgba(220,38,38,.06);border:1px solid rgba(220,38,38,.15);border-radius:8px;padding:.85rem;margin-bottom:1rem;font-size:.82rem">' +
      '<strong>Ausencia sin aviso previo.</strong><br>Se recomienda contactar al empleado para validar la situación.' +
      '</div>' +
      '<div style="display:flex;gap:.55rem"><button class="nav-cta" style="flex:1" onclick="toast(\'Mensaje enviado a '+nombre+'\',\'ok\');closeModal()">Enviar mensaje</button>' +
      '<button class="tb-btn ghost" style="flex:1" onclick="closeModal()">Cerrar</button></div>'
      :
      '<button class="tb-btn ghost" style="width:100%" onclick="closeModal()">Cerrar</button>'
    );
  document.getElementById('global-modal').style.display = 'flex';
};

function _dc(label, val) {
  return '<div style="background:var(--bg2);padding:.6rem .8rem;border-radius:7px;border:1px solid var(--border)"><div style="font-size:.58rem;text-transform:uppercase;letter-spacing:.06em;color:var(--muted);margin-bottom:.2rem;font-weight:700">'+label+'</div><div style="font-size:.82rem;font-weight:600;color:var(--text)">'+val+'</div></div>';
}

// Función para marcar asistencia (entrada o salida)
async function marcarAsistencia(tipo) {
  try {
    const token = window.getAccessToken ? window.getAccessToken() : null;
    if (!token) {
      toast('Sesión expirada. Inicia sesión nuevamente.', 'error');
      return;
    }

    const response = await fetch('http://localhost:3001/api/asistencia', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${token}`
      },
      body: JSON.stringify({ tipo })
    });

    const data = await response.json();

    if (response.ok) {
      toast(data.message || `Asistencia de ${tipo} registrada correctamente.`, 'ok');
      actualizarBotonesAsistencia(); // Actualizar botones después de marcar
    } else {
      toast(data.error || 'Error al registrar asistencia.', 'error');
    }
  } catch (error) {
    console.error('Error marcando asistencia:', error);
    toast('Error de conexión al registrar asistencia.', 'error');
  }
}

// Función para actualizar el estado de los botones de asistencia
async function actualizarBotonesAsistencia() {
  try {
    const token = window.getAccessToken ? window.getAccessToken() : null;
    if (!token) return;

    const response = await fetch('http://localhost:3001/api/asistencia', {
      headers: {
        'Authorization': `Bearer ${token}`
      }
    });

    const data = await response.json();

    if (response.ok && data.asistencia) {
      const hoy = new Date().toISOString().split('T')[0];
      const asistenciaHoy = data.asistencia.find(a => a.fecha === hoy);

      const btnEntrada = document.getElementById('btn-marcar-entrada');
      const btnSalida = document.getElementById('btn-marcar-salida');

      if (btnEntrada && btnSalida) {
        btnEntrada.style.display = 'inline-flex';
        btnSalida.style.display = 'inline-flex';
      }

      if (btnEntrada && btnSalida) {
        if (!asistenciaHoy || !asistenciaHoy.entrada) {
          btnEntrada.disabled = false;
          btnEntrada.textContent = 'Marcar Entrada';
          btnSalida.disabled = true;
          btnSalida.textContent = 'Marcar Salida';
        } else if (!asistenciaHoy.salida) {
          btnEntrada.disabled = true;
          btnEntrada.textContent = 'Entrada: ' + asistenciaHoy.entrada;
          btnSalida.disabled = false;
          btnSalida.textContent = 'Marcar Salida';
        } else {
          btnEntrada.disabled = true;
          btnEntrada.textContent = 'Entrada: ' + asistenciaHoy.entrada;
          btnSalida.disabled = true;
          btnSalida.textContent = 'Salida: ' + asistenciaHoy.salida;
        }
      }
    }
  } catch (error) {
    console.error('Error actualizando botones de asistencia:', error);
  }
}

// Modal registrar asistencia
if (typeof _modals !== 'undefined') {
  _modals['registrar-asistencia'] = function() {
    return '<h2 style="font-size:1.1rem;font-weight:800;margin-bottom:1.2rem;letter-spacing:-.3px">+ Registrar asistencia</h2>' +
      '<div class="modal-form">' +
      '<div class="mf-group"><label>Empleado</label><select class="s-select"><option>Ana García</option><option>Matías Ruiz</option><option>Sofía López</option><option>Carlos Flores</option><option>Paula Vera</option></select></div>' +
      '<div class="mf-group"><label>Fecha</label><input class="s-input" type="date"></div>' +
      '<div class="mf-group"><label>Modalidad</label><select class="s-select"><option>Presencial</option><option>Remoto</option><option>Ausente con aviso</option><option>Ausente sin aviso</option><option>Libre / Feriado</option></select></div>' +
      '<div class="mf-group"><label>Hora de entrada</label><input class="s-input" type="time" value="09:00"></div>' +
      '<div class="mf-group"><label>Hora de salida</label><input class="s-input" type="time" value="18:00"></div>' +
      '<div class="mf-group"><label>Observaciones (opcional)</label><textarea class="s-input" style="resize:vertical;font-family:inherit" rows="2" placeholder="Ej: médico, viaje, etc."></textarea></div>' +
      '</div>' +
      '<button class="nav-cta" style="width:100%;margin-top:1.2rem" onclick="toast(\'Asistencia registrada\',\'ok\');closeModal()">Guardar registro</button>';
  };
  _modals['ver-justificacion'] = function() {
    return '<h2 style="font-size:1.1rem;font-weight:800;margin-bottom:1rem">📋 Justificación de ausencia</h2>' +
      '<div style="background:var(--bg2);border:1px solid var(--border);border-radius:10px;padding:1rem;margin-bottom:1rem">' +
      '<div style="font-size:.78rem;color:var(--text);line-height:1.6"><strong>Empleado:</strong> Matías Ruiz<br>' +
      '<strong>Fecha:</strong> Martes 8 de Abril<br><strong>Motivo:</strong> Cita médica programada<br>' +
      '<strong>Presentó aviso:</strong> Sí, el día anterior por Slack</div></div>' +
      '<button class="tb-btn ghost" style="width:100%" onclick="closeModal()">Cerrar</button>';
  };
}

/* ══════════════════════════════════════════
   HORARIOS
   ══════════════════════════════════════════ */

window.filtrarHorarioArea = function(btn, area) {
  document.querySelectorAll('.filters .filter-btn').forEach(function(b){ b.classList.remove('active'); });
  btn.classList.add('active');
  document.querySelectorAll('.horario-card').forEach(function(card) {
    card.style.display = (area === 'all' || card.dataset.area === area) ? '' : 'none';
  });
};

window.verEmpleadoHorario = function(nombre, area) {
  var horarios = {
    'RRHH':       { entrada:'09:00', salida:'18:00', descanso:'13:00–14:00', dias:'Lun–Vie', modalidad:'Híbrido (3P / 2R)' },
    'Ventas':     { entrada:'08:00', salida:'17:00', descanso:'12:30–13:30', dias:'Lun–Vie', modalidad:'Presencial' },
    'Marketing':  { entrada:'10:00', salida:'19:00', descanso:'13:30–14:30', dias:'Lun–Vie', modalidad:'Híbrido (2P / 3R)' },
    'Producto':   { entrada:'09:00', salida:'18:00', descanso:'13:00–14:00', dias:'Lun–Vie', modalidad:'Remoto' },
    'Backend Dev':{ entrada:'09:00', salida:'18:00', descanso:'13:00–14:00', dias:'Lun–Vie', modalidad:'Remoto' },
    'Diseño UX':  { entrada:'09:00', salida:'18:00', descanso:'13:00–14:00', dias:'Lun–Vie', modalidad:'Híbrido' },
    'Legal':      { entrada:'09:00', salida:'17:30', descanso:'13:00–14:00', dias:'Lun–Vie', modalidad:'Presencial' },
    'Finanzas':   { entrada:'09:00', salida:'17:30', descanso:'13:00–14:00', dias:'Lun–Vie', modalidad:'Híbrido' },
    'Resp. Social':{ entrada:'10:00', salida:'18:00', descanso:'13:00–14:00', dias:'Lun–Vie', modalidad:'Híbrido' },
    'Comunicación':{ entrada:'09:00', salida:'18:00', descanso:'13:00–14:00', dias:'Lun–Vie', modalidad:'Híbrido' },
  };
  var h = horarios[area] || horarios['RRHH'];
  var ini = nombre.split(' ').map(function(w){return w[0];}).join('').slice(0,2).toUpperCase();

  document.getElementById('global-modal-content').innerHTML =
    '<div style="display:flex;align-items:center;gap:.9rem;margin-bottom:1.2rem;padding-bottom:1rem;border-bottom:1px solid var(--border)">' +
    '<div style="width:44px;height:44px;border-radius:50%;background:linear-gradient(135deg,var(--accent),var(--accent2));display:flex;align-items:center;justify-content:center;font-size:.9rem;font-weight:800;color:#fff;font-family:\'Syne\',sans-serif;flex-shrink:0">'+ini+'</div>' +
    '<div><h3 style="font-size:1rem;font-weight:700;color:var(--text)">'+nombre+'</h3><p style="font-size:.75rem;color:var(--muted)">'+area+'</p></div></div>' +
    '<div style="display:grid;grid-template-columns:1fr 1fr;gap:.6rem;margin-bottom:1rem">' +
    _dc('Horario', h.entrada+' — '+h.salida) +
    _dc('Descanso', h.descanso) +
    _dc('Días hábiles', h.dias) +
    _dc('Modalidad', h.modalidad) +
    '</div>' +
    '<div style="background:rgba(99,102,241,.06);border:1px solid rgba(99,102,241,.15);border-radius:8px;padding:.85rem;margin-bottom:1rem">' +
    '<div style="font-size:.65rem;font-weight:700;text-transform:uppercase;letter-spacing:.08em;color:var(--accent);margin-bottom:.4rem">Rutina del área</div>' +
    '<div style="font-size:.8rem;color:var(--text);line-height:1.6">'+_getAreaDesc(area)+'</div></div>' +
    '<button class="nav-cta" style="width:100%" onclick="navigate(\'asistencia\');closeModal()">Ver asistencia →</button>';
  document.getElementById('global-modal').style.display = 'flex';
};

function _getAreaDesc(area) {
  var descs = {
    'RRHH': 'Gestión de incorporaciones, legajos y bienestar. Atención a empleados de 09:00 a 17:00.',
    'Ventas': 'Prospección de clientes de 08:00 a 13:00. Follow-up y reuniones internas de 13:30 a 17:00.',
    'Marketing': 'Daily de equipo martes y jueves 10:00–11:00. Entregables antes de las 18:00.',
    'Producto': 'Daily standup 09:30. Sprint planning lunes. Code review y releases los viernes.',
    'Backend Dev': 'Daily standup 09:30. On-call rotativo entre semana.',
    'Diseño UX': 'Daily standup 09:30. Design review cada viernes a las 16:00.',
    'Legal': 'Atención interna 09:00–16:00. Cierre contable últimos 3 días del mes.',
    'Finanzas': 'Reportes quincenales. Reunión con CFO los miércoles a las 11:00.',
    'Resp. Social': 'Coordinación con ONGs los martes. Reportes de impacto mensuales.',
    'Comunicación': 'Newsletter interno cada miércoles. Reunión cultural el primer lunes del mes.',
  };
  return descs[area] || 'Horario flexible según proyecto.';
}

if (typeof _modals !== 'undefined') {
  _modals['editar-horario'] = function() {
    return '<h2 style="font-size:1.1rem;font-weight:800;margin-bottom:1.2rem">✏️ Editar horario de área</h2>' +
      '<div class="modal-form">' +
      '<div class="mf-group"><label>Área</label><select class="s-select"><option>RRHH</option><option>Ventas</option><option>Marketing</option><option>Desarrollo de Producto</option><option>Legal y Finanzas</option><option>Responsabilidad Social</option><option>Comunicación Interna</option></select></div>' +
      '<div style="display:grid;grid-template-columns:1fr 1fr;gap:.7rem">' +
      '<div class="mf-group"><label>Hora de entrada</label><input class="s-input" type="time" value="09:00"></div>' +
      '<div class="mf-group"><label>Hora de salida</label><input class="s-input" type="time" value="18:00"></div></div>' +
      '<div class="mf-group"><label>Modalidad</label><select class="s-select"><option>Presencial</option><option>Remoto</option><option>Híbrido (3P / 2R)</option><option>Híbrido (2P / 3R)</option></select></div>' +
      '<div class="mf-group"><label>Descripción del área</label><textarea class="s-input" style="resize:vertical;font-family:inherit" rows="3" placeholder="Qué hace el área y cuándo..."></textarea></div>' +
      '</div>' +
      '<button class="nav-cta" style="width:100%;margin-top:1.2rem" onclick="toast(\'Horario actualizado\',\'ok\');closeModal()">Guardar cambios</button>';
  };
}

/* ══════════════════════════════════════════
   RECURSOS
   ══════════════════════════════════════════ */

var _uploadedFiles = [];

function initRecursos() {
  var total = document.querySelectorAll('.recurso-card:not(.recurso-upload-pending)').length + _uploadedFiles.length;
  var el = document.getElementById('recursos-total');
  if (el) el.textContent = total;
}

window.filtrarRecursos = function(q) {
  q = q.toLowerCase();
  document.querySelectorAll('.recurso-card').forEach(function(card) {
    if (card.classList.contains('recurso-upload-pending')) return;
    var text = (card.dataset.nombre || '') + ' ' + (card.dataset.area || '');
    card.style.display = (!q || text.includes(q)) ? '' : 'none';
  });
};

window.filtrarRecursosArea = function(btn, area) {
  document.querySelectorAll('.filters .filter-btn').forEach(function(b){ b.classList.remove('active'); });
  btn.classList.add('active');
  document.querySelectorAll('.recurso-card').forEach(function(card) {
    if (card.classList.contains('recurso-upload-pending')) { card.style.display = ''; return; }
    card.style.display = (area === 'all' || card.dataset.area === area) ? '' : 'none';
  });
};

window.verRecurso = function(btn) {
  var card = btn.closest('.recurso-card');
  if (!card) return;
  var nombre = card.querySelector('.recurso-nombre').textContent;
  var meta   = card.querySelector('.recurso-meta').textContent;
  var desc   = card.querySelector('.recurso-desc').textContent;
  var tags   = Array.from(card.querySelectorAll('.recurso-tag')).map(function(t){ return t.textContent; });
  var isUpload = card.dataset.uploadId;

  document.getElementById('global-modal-content').innerHTML =
    '<div style="display:flex;align-items:flex-start;gap:.9rem;margin-bottom:1.2rem;padding-bottom:1rem;border-bottom:1px solid var(--border)">' +
    '<div style="width:44px;height:44px;border-radius:10px;background:rgba(99,102,241,.1);display:flex;align-items:center;justify-content:center;font-size:1.3rem;flex-shrink:0">📄</div>' +
    '<div><h3 style="font-size:.95rem;font-weight:700;color:var(--text);margin-bottom:.2rem">'+nombre+'</h3>' +
    '<p style="font-size:.72rem;color:var(--muted)">'+meta+'</p></div></div>' +
    '<div style="background:var(--bg2);border:1px solid var(--border);border-radius:9px;padding:1rem;margin-bottom:1rem">' +
    '<p style="font-size:.83rem;color:var(--text);line-height:1.6">'+desc+'</p></div>' +
    '<div style="display:flex;flex-wrap:wrap;gap:.35rem;margin-bottom:1.2rem">'+
    tags.map(function(t){ return '<span style="font-size:.68rem;font-weight:700;padding:.2rem .6rem;border-radius:20px;background:rgba(99,102,241,.1);color:var(--accent)">'+t+'</span>'; }).join('') +
    '</div>' +
    (isUpload
      ? '<div style="background:rgba(22,163,74,.06);border:1px solid rgba(22,163,74,.2);border-radius:8px;padding:.7rem;margin-bottom:1rem;font-size:.78rem;color:#16a34a">✅ Archivo subido por vos · Solo visible en esta sesión</div>'
      : '<div style="background:rgba(99,102,241,.06);border:1px solid rgba(99,102,241,.15);border-radius:8px;padding:.7rem;margin-bottom:1rem;font-size:.78rem;color:var(--accent)">📋 Vista previa disponible en la versión completa</div>'
    ) +
    '<div style="display:flex;gap:.55rem">' +
    '<button class="nav-cta" style="flex:1" onclick="descargarRecursoModal(\''+nombre+'\')">↓ Descargar</button>' +
    '<button class="tb-btn ghost" style="flex:1" onclick="closeModal()">Cerrar</button></div>';
  document.getElementById('global-modal').style.display = 'flex';
};

window.descargarRecurso = function(btn) {
  var card = btn.closest('.recurso-card');
  var nombre = card ? card.querySelector('.recurso-nombre').textContent : 'archivo';
  window.toast('Descargando "'+nombre+'"...', 'ok');
};

window.descargarRecursoModal = function(nombre) {
  window.toast('Descargando "'+nombre+'"...', 'ok');
  closeModal();
};

if (typeof _modals !== 'undefined') {
  _modals['subir-recurso'] = function() {
    return '<h2 style="font-size:1.1rem;font-weight:800;margin-bottom:1rem;letter-spacing:-.3px">↑ Subir recurso</h2>' +
      '<div class="modal-form">' +
      '<div class="mf-group"><label>Nombre del archivo</label><input class="s-input" id="rec-nombre" placeholder="Ej: Guía de Beneficios Q2 2026" type="text"></div>' +
      '<div class="mf-group"><label>Área</label><select class="s-select" id="rec-area"><option>General</option><option>RRHH</option><option>Ventas</option><option>Marketing</option><option>Desarrollo de Producto</option><option>Legal y Finanzas</option><option>Responsabilidad Social</option><option>Comunicación Interna</option></select></div>' +
      '<div class="mf-group"><label>Descripción</label><textarea class="s-input" id="rec-desc" style="resize:vertical;font-family:inherit" rows="2" placeholder="Describí brevemente el contenido..."></textarea></div>' +
      '<div class="mf-group"><label>Archivo</label>' +
      '<div id="rec-dropzone" style="border:2px dashed rgba(99,102,241,.3);border-radius:10px;padding:2rem;text-align:center;cursor:pointer;background:rgba(99,102,241,.03);transition:all .2s" ' +
      'onclick="document.getElementById(\'rec-file-input\').click()" ' +
      'ondragover="event.preventDefault();this.style.background=\'rgba(99,102,241,.08)\'" ' +
      'ondragleave="this.style.background=\'rgba(99,102,241,.03)\'" ' +
      'ondrop="handleRecursoFileDrop(event)">' +
      '<div style="font-size:1.8rem;margin-bottom:.5rem">📂</div>' +
      '<div style="font-size:.83rem;color:var(--text);font-weight:600" id="rec-file-label">Click o arrastrá el archivo aquí</div>' +
      '<div style="font-size:.68rem;color:var(--muted);margin-top:.25rem">PDF, DOCX, XLSX, PPT — máx 20 MB</div>' +
      '<input type="file" id="rec-file-input" style="display:none" accept=".pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx" onchange="handleRecursoFileSelect(this)">' +
      '</div></div>' +
      '</div>' +
      '<button class="nav-cta" style="width:100%;margin-top:1.2rem" onclick="subirRecurso()">Subir archivo</button>';
  };
}

window.handleRecursoFileSelect = function(input) {
  var file = input.files[0];
  if (!file) return;
  var lbl = document.getElementById('rec-file-label');
  if (lbl) lbl.textContent = '✓ ' + file.name + ' (' + (file.size/1024/1024).toFixed(1) + ' MB)';
  // Store file ref
  window._pendingFile = file;
};

window.handleRecursoFileDrop = function(e) {
  e.preventDefault();
  var file = e.dataTransfer.files[0];
  if (!file) return;
  var lbl = document.getElementById('rec-file-label');
  if (lbl) lbl.textContent = '✓ ' + file.name;
  window._pendingFile = file;
  var dz = document.getElementById('rec-dropzone');
  if (dz) dz.style.background = 'rgba(22,163,74,.06)';
};

window.subirRecurso = function() {
  var nombre = (document.getElementById('rec-nombre')||{}).value || '';
  var area   = (document.getElementById('rec-area')||{}).value   || 'General';
  var desc   = (document.getElementById('rec-desc')||{}).value   || '';
  var file   = window._pendingFile;

  if (!nombre.trim()) { toast('Ingresá un nombre para el archivo', 'err'); return; }

  // Build icon based on area
  var icons = { 'Ventas':'💰','RRHH':'👥','Marketing':'🎨','General':'📘','Desarrollo de Producto':'🔑','Legal y Finanzas':'🧾','Responsabilidad Social':'🌱','Comunicación Interna':'📢' };
  var icon = icons[area] || '📄';
  var ext = file ? file.name.split('.').pop().toUpperCase() : 'PDF';
  var size = file ? (file.size/1024/1024).toFixed(1)+' MB' : '—';
  var uploadId = 'up-' + Date.now();

  // Add card to grid
  var grid = document.getElementById('recursos-grid');
  var uploadPending = grid ? grid.querySelector('.recurso-upload-pending') : null;
  var card = document.createElement('div');
  card.className = 'recurso-card';
  card.dataset.area = area;
  card.dataset.nombre = nombre.toLowerCase();
  card.dataset.uploadId = uploadId;
  card.innerHTML =
    '<div class="recurso-card-icon" style="background:rgba(22,163,74,.1);color:#16a34a">'+icon+'</div>' +
    '<div class="recurso-card-body">' +
    '<div class="recurso-nombre">'+nombre+'</div>' +
    '<div class="recurso-meta">'+area+' · '+ext+' · '+size+'</div>' +
    '<div class="recurso-desc">'+(desc||'Archivo subido por el usuario.')+'</div>' +
    '<div class="recurso-tags"><span class="recurso-tag" style="background:rgba(22,163,74,.1);color:#16a34a">'+area+'</span><span class="recurso-tag">Nuevo</span></div>' +
    '</div>' +
    '<div class="recurso-actions">' +
    '<button class="recurso-btn" onclick="verRecurso(this)">Ver</button>' +
    '<button class="recurso-btn dl" onclick="descargarRecurso(this)">↓</button>' +
    '</div>';

  if (uploadPending) grid.insertBefore(card, uploadPending);
  else if (grid) grid.appendChild(card);

  // Update counter
  _uploadedFiles.push({ nombre, area, ext, size, uploadId });
  var el = document.getElementById('recursos-total');
  var defaultCount = document.querySelectorAll('.recurso-card:not(.recurso-upload-pending)').length;
  if (el) el.textContent = defaultCount;

  window._pendingFile = null;
  toast('Archivo "'+nombre+'" subido correctamente', 'ok');
  closeModal();
};