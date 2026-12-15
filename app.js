/* Amigo Invisible: dos modos.
 *  - "juntos": se pasa el celular de mano en mano.
 *  - "remoto": el organizador sortea y le manda a cada uno, por WhatsApp, un link personal.
 *    El link lleva el resultado cifrado (no se lee el nombre en el texto del link); quien lo
 *    abre ve solo su amigo invisible.
 */
var CLAVE = 'amigo_invisible_v1', CLAVE_R = 'amigo_invisible_remoto_v1', CLAVE_M = 'amigo_invisible_modo';
var E = cargar(CLAVE, nuevaLista);            // modo juntos
var R = cargar(CLAVE_R, nuevoRemoto);         // modo remoto
var modo = leer(CLAVE_M) || '';
var vista = { pantalla: null, persona: null };
var recibido = null;                          // resultado que llego por link (solo en memoria)
var URL_WEB = 'https://tomyneiro.github.io/Amigo-invisible/';

function nuevaLista() { return { personas: [], presupuesto: '', fecha: '', nota: '', sorteo: null, vistas: {} }; }
function nuevoRemoto() { return { org: nuevaLista(), links: null, enviados: {} }; }
function leer(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
function cargar(k, def) { try { var s = JSON.parse(leer(k)); if (s) return s; } catch (e) {} return def(); }
function guardar() { try { localStorage.setItem(CLAVE, JSON.stringify(E)); localStorage.setItem(CLAVE_R, JSON.stringify(R)); localStorage.setItem(CLAVE_M, modo); } catch (e) {} }
function L() { return modo === 'remoto' ? R.org : E; }   // lista activa
function $(id) { return document.getElementById(id); }
function esc(t) { return String(t).replace(/[&<>"']/g, function (c) { return { '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' }[c]; }); }
function persona(id) { var ps = L().personas; for (var i = 0; i < ps.length; i++) if (ps[i].id === id) return ps[i]; return null; }
function toast(t) { var d = document.createElement('div'); d.className = 'toast'; d.textContent = t; document.body.appendChild(d); setTimeout(function () { d.remove(); }, 2800); }
function azar(n) { var a = new Uint32Array(1); crypto.getRandomValues(a); return a[0] % n; }
function mezclar(a) { a = a.slice(); for (var i = a.length - 1; i > 0; i--) { var j = azar(i + 1); var t = a[i]; a[i] = a[j]; a[j] = t; } return a; }
function nuevoId() { return 'p' + Date.now().toString(36) + azar(1e9).toString(36); }
function ir(p, extra) { vista = { pantalla: p, persona: extra || null }; render(); window.scrollTo(0, 0); }

/* ---------- Compartir / portapapeles ---------- */
var APP = !!window.Android;   // dentro del APK hay puente nativo; en el navegador no
function compartir(t) { if (APP) Android.compartir(t); else copiar(t, 'Copiado. Pegalo en el chat de WhatsApp.'); }
function copiar(t, msj) {
  msj = msj || 'Copiado';
  if (APP) { Android.copiar(t); toast(msj); return; }
  function aMano() { // sin permiso de portapapeles: se copia con una caja de texto oculta
    var ta = document.createElement('textarea'); ta.value = t; ta.style.position = 'fixed'; ta.style.opacity = '0';
    document.body.appendChild(ta); ta.select(); var ok = false; try { ok = document.execCommand('copy'); } catch (e) {}
    ta.remove(); toast(ok ? msj : 'No se pudo copiar: mantene apretado el texto y elegi Copiar');
  }
  if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(t).then(function () { toast(msj); }, aMano);
  else aMano();
}
function confirmar(texto, siTxt, fn) {
  $('capa').innerHTML = '<div class="modal-fondo"><div class="modal"><h2>&iquest;Seguro?</h2><p class="ayuda" style="font-size:15px;color:var(--tinta)">' + texto + '</p>' +
    '<button class="btn ancho" id="confSi">' + siTxt + '</button><button class="btn claro ancho" onclick="cerrarCapa()">Cancelar</button></div></div>';
  $('confSi').onclick = function () { cerrarCapa(); fn(); };
}
/* ---------- Sorteo ---------- */
// Cada uno le regala a otro distinto, respetando excepciones. Primero intenta sin
// parejas cruzadas (A->B y B->A); si no se puede, las permite.
function sortear(lista) {
  var ids = lista.personas.map(function (p) { return p.id; });
  return intentar(lista, ids, true) || intentar(lista, ids, false);
}
function intentar(lista, ids, sinCruces) {
  var excl = {}; lista.personas.forEach(function (p) { excl[p.id] = p.excl || []; });
  var dadores = mezclar(ids), asig = {}, usados = {}, pasos = 0;
  function bt(k) {
    if (++pasos > 200000) return false;
    if (k === dadores.length) return true;
    var d = dadores[k], cands = mezclar(ids);
    for (var i = 0; i < cands.length; i++) {
      var r = cands[i];
      if (d === r || usados[r] || excl[d].indexOf(r) >= 0) continue;
      if (sinCruces && ids.length > 3 && asig[r] === d) continue;
      asig[d] = r; usados[r] = true;
      if (bt(k + 1)) return true;
      delete asig[d]; delete usados[r];
    }
    return false;
  }
  return bt(0) ? asig : null;
}

/* ---------- Links personales ---------- */
// El resultado viaja en el #hash del link, cifrado con AES-GCM. La clave esta en la app: no es
// para frenar a un experto, es para que el nombre no se lea en el texto del link ni en la vista
// previa de WhatsApp, y para que nadie pueda fabricar un link trucho.
var CLAVE_LINK = [83,111,114,116,101,111,65,109,105,103,111,73,110,118,105,115];
function hex(b) { var s = ''; for (var i = 0; i < b.length; i++) s += (b[i] < 16 ? '0' : '') + b[i].toString(16); return s; }
function dehex(t) { var b = new Uint8Array(t.length / 2); for (var i = 0; i < b.length; i++) b[i] = parseInt(t.substr(i * 2, 2), 16); return b; }
function claveLink() { return crypto.subtle.importKey('raw', new Uint8Array(CLAVE_LINK), 'AES-GCM', false, ['encrypt', 'decrypt']); }
function armarToken(datos) {
  var iv = crypto.getRandomValues(new Uint8Array(12));
  datos.z = new Array(Math.max(1, 31 - datos.p.length)).join(' ');   // largo parejo
  var txt = new TextEncoder().encode(JSON.stringify(datos));
  return claveLink().then(function (k) { return crypto.subtle.encrypt({ name: 'AES-GCM', iv: iv }, k, txt); })
    .then(function (ct) { return 's' + hex(iv) + hex(new Uint8Array(ct)); });
}
function leerToken(t) {
  if (!/^s[0-9a-f]{50,}$/.test(t) || t.length % 2 === 0) return Promise.reject('formato');
  var b = dehex(t.slice(1));
  return claveLink().then(function (k) { return crypto.subtle.decrypt({ name: 'AES-GCM', iv: b.slice(0, 12) }, k, b.slice(12)); })
    .then(function (p) { var d = JSON.parse(new TextDecoder().decode(p));
      return { de: d.d, para: d.p, presupuesto: d.b || '', fecha: d.f || '', nota: d.n || '' }; });
}
function textoLink(p) {
  return '\uD83C\uDF81 Hola ' + p.name + '! Ya se hizo el sorteo del Amigo Invisible.\n' +
    'Toca este link para ver a quien le regalas. Es solo para vos: no lo reenvies.\n\n' + URL_WEB + '#' + R.links[p.id];
}
// Al abrir la pagina con un link personal, se muestra solo ese resultado.
function revisarHash() {
  var t = (location.hash || '').slice(1);
  if (!t) return;
  leerToken(t).then(function (r) { recibido = r; vista = { pantalla: 'recibido' }; render(); window.scrollTo(0, 0); },
    function () { if (t.charAt(0) === 's') toast('Ese link esta incompleto. Pedile al organizador que te lo mande de nuevo.'); });
}

/* ---------- Render ---------- */
function render() {
  var app = $('app');
  if (recibido) return vista.pantalla === 'recibido' ? renderRecibido(app) : renderGuardado(app);
  if (!modo) return renderInicio(app);
  if (modo === 'juntos') {
    if (!E.sorteo) return renderArmado(app);
    if (vista.pantalla === 'confirmar') return renderConfirmar(app);
    if (vista.pantalla === 'revelar') return renderRevelar(app, persona(vista.persona).name, persona(E.sorteo[vista.persona]).name, E, listo);
    return renderReparto(app);
  }
  // remoto
  return R.links ? renderLinks(app) : renderArmado(app);
}

function renderInicio(app) {
  app.innerHTML =
    '<div class="centro" style="margin:6px 0 18px"><img src="icon.png" style="width:96px;border-radius:22px"><div class="grande">&iquest;Como lo hacen?</div></div>' +
    '<button class="modo" onclick="elegirModo(\'juntos\')"><span class="e">&#129309;</span><b>Estamos juntos</b>' +
    '<span>Un solo celular que pasa de mano en mano. Cada uno mira el suyo a escondidas.</span></button>' +
    '<button class="modo" onclick="elegirModo(\'remoto\')"><span class="e">&#128241;</span><b>Estamos separados</b>' +
    '<span>Pones los nombres, sorteas y le mandas a cada uno su link por WhatsApp. Tocan el link y ven a quien le regalan.</span></button>';
}
function elegirModo(m) { modo = m; guardar(); ir(null); }

/* ----- remoto: quien recibe el link ----- */
function renderRecibido(app) {
  renderRevelar(app, recibido.de, recibido.para, recibido, function () { vista = { pantalla: 'guardado' }; render(); window.scrollTo(0, 0); });
}
function renderGuardado(app) {
  app.innerHTML = '<div class="centro"><div class="aviso">&#129323;</div><div class="grande">&iexcl;Shhh!</div>' +
    '<p class="ayuda" style="font-size:16px">No le cuentes a nadie a quien le regalas, ' + esc(recibido.de) + '.</p>' +
    datosHtml(recibido, true) +
    '<button class="btn claro ancho" onclick="vista={pantalla:\'recibido\'};render()">Ver de nuevo</button>' +
    '<button class="btn claro ancho" onclick="salirDeLink()">Organizar mi propio sorteo</button></div>';
}
function salirDeLink() { recibido = null; try { history.replaceState(null, '', location.pathname + location.search); } catch (e) { location.hash = ''; } ir(null); }

/* ----- remoto: organizador ----- */
function sortearRemoto() {
  var lista = R.org, s = sortear(lista);
  if (!s) { toast('Con esas excepciones no hay forma de sortear. Quita alguna.'); return; }
  var nota = (lista.nota || '').slice(0, 140);
  var tareas = lista.personas.map(function (p) {
    return armarToken({ d: p.name, p: persona(s[p.id]).name, b: lista.presupuesto, f: lista.fecha, n: nota });
  });
  s = null; // el resultado en claro no se guarda
  Promise.all(tareas).then(function (tok) {
    R.links = {}; R.enviados = {};
    lista.personas.forEach(function (p, i) { R.links[p.id] = tok[i]; });
    guardar(); ir(null); toast('Sorteo hecho. Nadie vio nada.');
  }, function () { toast('Este navegador no permite hacer el sorteo'); });
}
function renderLinks(app) {
  var ps = R.org.personas, env = 0;
  var filas = ps.map(function (p) {
    var ok = R.enviados[p.id]; if (ok) env++;
    var boton = APP
      ? '<button class="btn' + (ok ? ' claro' : ' verde') + '" onclick="enviar(\'' + p.id + '\')">' + (ok ? 'Reenviar' : 'Enviar') + '</button>'
      : '<a class="btn' + (ok ? ' claro' : ' verde') + '" style="text-decoration:none" href="https://wa.me/?text=' + encodeURIComponent(textoLink(p)) +
        '" target="_blank" rel="noopener" onclick="marcar(\'' + p.id + '\')">' + (ok ? 'Reenviar' : 'Enviar') + '</a>';
    return '<li><span class="nombre">' + esc(p.name) + (ok ? ' <span class="ok">&#10003;</span>' : '') + '</span>' +
      '<button class="ico" onclick="copiarLink(\'' + p.id + '\')" aria-label="Copiar link">&#128203;</button>' + boton + '</li>';
  }).join('');
  app.innerHTML =
    '<div class="card centro"><div style="font-size:42px">&#128233;</div><h2>Manda cada link por privado</h2>' +
    '<p class="ayuda">Toca <b>Enviar</b>, elegi en WhatsApp el chat de esa persona y manda. Cada link muestra solo el amigo invisible de esa persona.</p>' +
    '<p class="ayuda"><b>' + env + ' de ' + ps.length + '</b> enviados.</p></div>' +
    '<div class="card"><ul class="personas" style="margin:0">' + filas + '</ul></div>' +
    '<p class="ayuda centro">&#9888;&#65039; No abras los links de los demas: ahi esta su resultado. Con &#128203; copias el link si preferis pegarlo a mano.</p>' +
    datosHtml(R.org, true);
}
function marcar(id) { R.enviados[id] = true; guardar(); setTimeout(render, 400); }
function enviar(id) { compartir(textoLink(persona(id))); marcar(id); }
function copiarLink(id) { copiar(textoLink(persona(id)), 'Copiado. Pegalo en el chat de ' + persona(id).name); marcar(id); }

/* ----- armado de la lista (los dos modos) ----- */
function renderArmado(app) {
  var lista = L(), remoto = modo === 'remoto';
  var filas = lista.personas.map(function (p) {
    var n = (p.excl || []).length;
    return '<li><span class="nombre">' + esc(p.name) + '</span>' +
      (n ? '<span class="chip">' + n + ' excepci' + (n === 1 ? 'on' : 'ones') + '</span>' : '') +
      '<button class="ico" onclick="abrirExcl(\'' + p.id + '\')" aria-label="Excepciones">&#128683;</button>' +
      '<button class="ico" onclick="quitar(\'' + p.id + '\')" aria-label="Quitar">&#10005;</button></li>';
  }).join('');
  var entrada = '<div class="fila"><input id="nuevo" type="text" placeholder="Nombre" maxlength="30" enterkeyhint="done">' +
      '<button class="btn" onclick="agregar()">+</button></div>';
  app.innerHTML =
    '<div class="card"><h2>1. Quienes participan</h2>' + entrada +
    (lista.personas.length ? '<ul class="personas">' + filas + '</ul>' : '<div class="vacio">Todavia no hay nadie. Hacen falta al menos 3.</div>') +
    '<p class="ayuda">Con &#128683; marcas a quien <b>no</b> le puede tocar a cada uno (por ejemplo, parejas).</p></div>' +
    '<div class="card"><h2>2. Detalles (opcional)</h2>' +
    '<label class="campo">Presupuesto</label><input type="text" placeholder="Ej: $20.000" value="' + esc(lista.presupuesto) + '" oninput="L().presupuesto=this.value;guardar()">' +
    '<label class="campo">Fecha del intercambio</label><input type="date" value="' + esc(lista.fecha) + '" oninput="L().fecha=this.value;guardar()">' +
    '<label class="campo">Mensaje para todos</label><textarea placeholder="Ej: Cena en lo de la abuela, 21 hs" oninput="L().nota=this.value;guardar()">' + esc(lista.nota) + '</textarea></div>' +
    '<button class="btn verde ancho" onclick="' + (remoto ? 'sortearRemoto()' : 'hacerSorteo()') + '"' + (lista.personas.length < 3 ? ' disabled' : '') + '>&#127873; Sortear</button>' +
    '<p class="ayuda centro">' + (remoto ? 'Despues de sortear vas a tener un link para mandarle a cada uno.' : 'Nadie, ni quien organiza, ve el resultado completo.') + '</p>';
  $('nuevo').addEventListener('keydown', function (e) { if (e.key === 'Enter') agregar(); });
}

/* ----- juntos: reparto ----- */
function renderReparto(app) {
  var total = E.personas.length, vistos = 0;
  var botones = E.personas.map(function (p) {
    var v = E.vistas[p.id] || 0; if (v) vistos++;
    var cls = 'persona' + (v ? ' visto' : '') + (v > 1 ? ' repe' : '');
    var est = v === 0 ? 'Toca para ver' : (v === 1 ? '&#10003; Ya lo vio' : '&#9888; Lo vio ' + v + ' veces');
    return '<button class="' + cls + '" onclick="ir(\'confirmar\',\'' + p.id + '\')">' + esc(p.name) + '<small>' + est + '</small></button>';
  }).join('');
  app.innerHTML =
    '<div class="card centro"><div style="font-size:42px">&#129323;</div><h2>Pasa el celular</h2>' +
    '<p class="ayuda">Cada uno, solo y sin que nadie mire, toca su nombre y descubre a quien le regala.</p>' +
    '<p class="ayuda"><b>' + vistos + ' de ' + total + '</b> ya lo vieron.</p></div>' +
    '<div class="grilla">' + botones + '</div>' + datosHtml(E, true);
}
function renderConfirmar(app) {
  var p = persona(vista.persona), v = E.vistas[p.id] || 0;
  app.innerHTML =
    '<div class="centro"><div class="aviso">&#128584;</div>' +
    '<div class="grande">&iquest;Sos ' + esc(p.name) + '?</div>' +
    '<p class="ayuda">Asegurate de que nadie este mirando la pantalla.</p>' +
    (v > 0 ? '<p class="ayuda" style="color:#B26B00">&#9888; Este resultado ya se abrio ' + v + (v === 1 ? ' vez' : ' veces') + '. Si lo volves a abrir, queda registrado.</p>' : '') +
    '<button class="btn verde ancho" onclick="irRevelar()">Si, soy ' + esc(p.name) + '</button>' +
    '<button class="btn claro ancho" onclick="volver()">No, volver</button></div>';
}
function renderRevelar(app, de, para, datos, alTerminar) {
  app.innerHTML =
    '<div class="centro"><div class="grande">Hola, ' + esc(de) + '</div>' +
    '<p class="ayuda">Mantene apretado el regalo para ver. Al soltar se vuelve a tapar.</p>' +
    '<div class="regalo" id="regalo"><div class="res"><small>Le regalas a</small>' + esc(para) + '</div>' +
    '<div class="tapa"><span>Mantener apretado &#128070;</span></div></div>' +
    datosHtml(datos, false) +
    '<button class="btn ancho" id="btnListo">Listo, ya lo memorice</button></div>';
  $('btnListo').onclick = alTerminar;
  var g = $('regalo');
  function abrir(e) { e.preventDefault(); g.classList.add('abierto'); }
  function cerrar() { g.classList.remove('abierto'); }
  g.addEventListener('touchstart', abrir); g.addEventListener('mousedown', abrir);
  ['touchend', 'touchcancel', 'mouseup', 'mouseleave'].forEach(function (ev) { g.addEventListener(ev, cerrar); });
}
function fechaTxt(f) { var d = f.split('-'); return d[2] + '/' + d[1] + '/' + d[0]; }
function datosHtml(d, conCard) {
  var f = '';
  if (d.presupuesto) f += '&#128176; Presupuesto: <b>' + esc(d.presupuesto) + '</b><br>';
  if (d.fecha) f += '&#128197; Fecha: <b>' + fechaTxt(d.fecha) + '</b><br>';
  if (d.nota) f += '&#128221; ' + esc(d.nota);
  if (!f) return '';
  return '<div class="' + (conCard ? 'card ' : '') + 'datos" style="margin-top:14px;text-align:left">' + f + '</div>';
}

/* ---------- Acciones ---------- */
function agregar() {
  var lista = L(), inp = $('nuevo'), n = inp.value.trim();
  if (!n) return;
  for (var i = 0; i < lista.personas.length; i++) if (lista.personas[i].name.toLowerCase() === n.toLowerCase()) { toast('Ya hay alguien con ese nombre'); return; }
  lista.personas.push({ id: nuevoId(), name: n, excl: [] });
  guardar(); render(); $('nuevo').focus();
}
function quitar(id) {
  var lista = L();
  lista.personas = lista.personas.filter(function (p) { return p.id !== id; });
  lista.personas.forEach(function (p) { p.excl = (p.excl || []).filter(function (x) { return x !== id; }); });
  guardar(); render();
}
function hacerSorteo() {
  var s = sortear(E);
  if (!s) { toast('Con esas excepciones no hay forma de sortear. Quita alguna.'); return; }
  E.sorteo = s; E.vistas = {}; guardar(); ir(null);
  toast('Sorteo hecho. Nadie vio nada.');
}
function irRevelar() { E.vistas[vista.persona] = (E.vistas[vista.persona] || 0) + 1; guardar(); vista.pantalla = 'revelar'; render(); }
function listo() { ir(null); toast('Pasale el celular al siguiente'); }
function ocultar() {
  if (vista.pantalla === 'revelar') ir(null);
  else if (vista.pantalla === 'recibido') { vista = { pantalla: 'guardado' }; render(); }
}

/* ---------- Excepciones ---------- */
function abrirExcl(id) {
  var p = persona(id), otros = L().personas.filter(function (o) { return o.id !== id; });
  $('capa').innerHTML = '<div class="modal-fondo" onclick="if(event.target===this)cerrarCapa()"><div class="modal">' +
    '<h2>A ' + esc(p.name) + ' NO le puede tocar...</h2>' +
    (otros.length ? otros.map(function (o) {
      return '<label class="check"><input type="checkbox" data-id="' + o.id + '"' + ((p.excl || []).indexOf(o.id) >= 0 ? ' checked' : '') + '>' + esc(o.name) + '</label>';
    }).join('') : '<div class="vacio">Agrega mas personas primero.</div>') +
    '<label class="check"><input type="checkbox" id="mutuo" checked>Aplicar tambien al reves</label>' +
    '<button class="btn ancho" onclick="guardarExcl(\'' + id + '\')">Guardar</button></div></div>';
}
function guardarExcl(id) {
  var p = persona(id), mutuo = $('mutuo').checked, nuevas = [];
  var cajas = document.querySelectorAll('#capa input[data-id]');
  for (var i = 0; i < cajas.length; i++) {
    var oid = cajas[i].getAttribute('data-id'), o = persona(oid), m = cajas[i].checked;
    if (m) nuevas.push(oid);
    if (mutuo) { o.excl = (o.excl || []).filter(function (x) { return x !== id; }); if (m) o.excl.push(id); }
  }
  p.excl = nuevas; guardar(); cerrarCapa(); render();
}
function cerrarCapa() { $('capa').innerHTML = ''; }

/* ---------- Menu ---------- */
function opcion(fn, txt, cls) { return '<button class="menu-item' + (cls ? ' ' + cls : '') + '" onclick="cerrarCapa();' + fn + '">' + txt + '</button>'; }
function abrirMenu() {
  if (vista.pantalla === 'revelar' || vista.pantalla === 'recibido') return;
  var h = '<div class="modal-fondo" onclick="if(event.target===this)cerrarCapa()"><div class="modal">';
  if (recibido) h += opcion('salirDeLink()', '&#127922; Organizar mi propio sorteo');
  else {
    if (modo) h += opcion('irInicio()', '&#127968; Inicio (cambiar de modo)');
    if (modo === 'juntos' && E.sorteo) {
      h += opcion('resortear()', '&#128260; Volver a sortear (mismas personas)') +
           opcion('editar()', '&#9999;&#65039; Editar participantes (borra el sorteo)');
    }
    if (modo === 'remoto' && R.links) {
      h += opcion('resortearRemoto()', '&#128260; Volver a sortear (links nuevos)') +
           opcion('editarRemoto()', '&#9999;&#65039; Editar participantes (borra el sorteo)');
    }
    if (modo) h += opcion('borrarTodo()', '&#128465;&#65039; Empezar de cero', 'peligro');
  }
  h += opcion('ayuda()', '&#10067; Como funciona') + opcion('', 'Cerrar') + '</div></div>';
  $('capa').innerHTML = h;
}
function irInicio() { modo = ''; guardar(); ir(null); }
function resortear() { confirmar('Se hace un sorteo nuevo y el anterior deja de valer. Todos tienen que volver a mirar.', 'Si, volver a sortear', hacerSorteo); }
function editar() { confirmar('Para editar participantes se borra el sorteo actual.', 'Si, borrar el sorteo', function () { E.sorteo = null; E.vistas = {}; guardar(); ir(null); }); }
var AVISO_LINKS = ' Los links que ya mandaste siguen mostrando el sorteo viejo: avisale a todos que usen solo el link nuevo.';
function resortearRemoto() { confirmar('Se hace un sorteo nuevo y hay que mandar todos los links otra vez.' + AVISO_LINKS, 'Si, volver a sortear', sortearRemoto); }
function editarRemoto() { confirmar('Para editar participantes se borra el sorteo actual.' + (Object.keys(R.enviados || {}).length ? AVISO_LINKS : ''), 'Si, borrar el sorteo', function () { R.links = null; R.enviados = {}; guardar(); ir(null); }); }
function borrarTodo() {
  confirmar('Se borran participantes, detalles y sorteo.', 'Si, borrar todo', function () {
    if (modo === 'remoto') R = nuevoRemoto(); else E = nuevaLista(); guardar(); ir(null);
  });
}
function ayuda() {
  $('capa').innerHTML = '<div class="modal-fondo" onclick="if(event.target===this)cerrarCapa()"><div class="modal">' +
    '<h2>Como funciona</h2><p class="ayuda" style="font-size:15px;color:var(--tinta)">' +
    '<b>Estamos juntos:</b> se cargan los nombres, se sortea y se pasa el celular. Cada uno toca su nombre y mantiene apretado el regalo. ' +
    'Si alguien abre un resultado ajeno, queda registrado ("&#9888; lo vio 2 veces").<br><br>' +
    '<b>Estamos separados:</b> se cargan los nombres y se sortea. La app da un link para cada persona; se lo mandas por WhatsApp, por privado. ' +
    'Al tocarlo, esa persona ve solo a quien le regala. El nombre no aparece escrito en el link, pero si abris el link de otro vas a ver su resultado: no lo hagas.<br><br>' +
    (APP ? 'La app bloquea las capturas de pantalla y oculta su contenido en la lista de apps recientes.' : 'Si cambias de app con un resultado a la vista, se tapa solo.') + '</p>' +
    '<button class="btn ancho" onclick="cerrarCapa()">Entendido</button></div></div>';
}

// Boton "atras" de Android: devuelve true si lo manejo la app.
function volver() {
  if ($('capa').innerHTML) { cerrarCapa(); return true; }
  if (recibido) { if (vista.pantalla === 'recibido') { ocultar(); return true; } return false; }
  if (vista.pantalla) { ir(null); return true; }
  if (modo) { irInicio(); return true; }
  return false;
}

// Si la pantalla se apaga o se cambia de app con un resultado a la vista, se tapa.
document.addEventListener('visibilitychange', function () { if (document.hidden) ocultar(); });
window.addEventListener('hashchange', revisarHash);
render();
revisarHash();
