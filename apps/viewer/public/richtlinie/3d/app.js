/* Interaktive Modellierungsrichtlinie: Beispielhaus (three.js) + Anforderungs-Panel.
   Die Anforderungen kommen aus data.js (erzeugt aus dem IDS). Das Haus kommt aus haus.js (erzeugt aus dem
   IFC «EFH_Grundlage» mit build_haus.py): Geometrie und die Werte unter «Dieses Element im IFC» sind die des IFC. */
(function () {
  'use strict';
  var D = window.RICHTLINIE;
  var SPECS = {};
  D.specs.forEach(function (s) { SPECS[s.id] = s; });

  var COLORS = { 'IVHB-04': '#7c6cf0', 'IVHB-05': '#2fa36b', 'IVHB-06': '#2fa36b', 'IVHB-07': '#b79f7d', 'IVHB-08': '#c2603a', 'IVHB-01': '#1f7ae0',
    'IVHB-02': '#1f7ae0', 'IVHB-09': '#4aa3ff', 'IVHB-03': '#e0a020', 'IVHB-10': '#8a8f98' };
  var IFCNAME = { IFCBUILDINGSTOREY: 'IfcBuildingStorey', IFCSPACE: 'IfcSpace', IFCWALL: 'IfcWall', IFCSLAB: 'IfcSlab',
    IFCBEAM: 'IfcBeam', IFCMAPCONVERSION: 'IfcMapConversion', IFCPROJECTEDCRS: 'IfcProjectedCRS', IFCCURTAINWALL: 'IfcCurtainWall',
    IFCWINDOW: 'IfcWindow', IFCOPENINGELEMENT: 'IfcOpeningElement', IFCBUILDING: 'IfcBuilding', IFCROOF: 'IfcRoof',
    IFCCOLUMN: 'IfcColumn', IFCCOVERING: 'IfcCovering', IFCDOOR: 'IfcDoor', IFCMEMBER: 'IfcMember', IFCPLATE: 'IfcPlate', IFCSTAIR: 'IfcStair', IFCRELAGGREGATES: 'IfcRelAggregates',
    IFCLABEL: 'IfcLabel', IFCAREAMEASURE: 'IfcAreaMeasure', IFCLENGTHMEASURE: 'IfcLengthMeasure', IFCBOOLEAN: 'IfcBoolean',
    IFCRELFILLSELEMENT: 'IfcRelFillsElement', IFCRELCONTAINEDINSPATIALSTRUCTURE: 'IfcRelContainedInSpatialStructure',
    IFCRELVOIDSELEMENT: 'IfcRelVoidsElement', IFCVOLUMEMEASURE: 'IfcVolumeMeasure' };
  var ifcn = function (s) { return IFCNAME[s] || s; };

  /* ---------- kleine DOM-Helfer ---------- */
  function h(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }
  function add(parent) {
    for (var i = 1; i < arguments.length; i++) if (arguments[i]) parent.appendChild(arguments[i]);
    return parent;
  }
  function table(head, rows) {
    var t = h('table'), thd = h('thead'), tr = h('tr');
    head.forEach(function (c) { add(tr, h('th', null, c)); });
    add(t, add(thd, tr));
    var tb = h('tbody');
    rows.forEach(function (r) {
      var row = h('tr');
      r.forEach(function (c) {
        var td = h('td');
        if (c instanceof Node) td.appendChild(c); else td.textContent = c == null ? '' : c;
        row.appendChild(td);
      });
      tb.appendChild(row);
    });
    return add(t, tb);
  }
  function copyBtn(text) {
    var b = h('button', 'copy', 'kopieren');
    b.type = 'button';
    b.addEventListener('click', function () {
      var done = function () { b.textContent = 'kopiert'; setTimeout(function () { b.textContent = 'kopieren'; }, 1200); };
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(done, done);
      else done();
    });
    return b;
  }
  // Angezeigte Kennung: die aus dem IDS (z. B. «01»), intern bleibt der Schlüssel IVHB-xx
  function kz(id) { return (SPECS[id] && SPECS[id].kennung) || id; }

  function badge(id) {
    var b = h('span', 'badge', kz(id));
    b.style.background = COLORS[id];
    return b;
  }

  /* ---------- Szene ---------- */
  var view = document.getElementById('view');
  var renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setClearColor(0xe7e7e5, 1);   // Hintergrund wie im IFClite-Viewer
  view.appendChild(renderer.domElement);
  var scene = new THREE.Scene();
  var camera = new THREE.PerspectiveCamera(40, 1, 0.1, 200);
  var controls = new THREE.OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.maxPolarAngle = Math.PI * 0.499;
  scene.add(new THREE.HemisphereLight(0xffffff, 0x8a93a3, 0.95));
  var sun = new THREE.DirectionalLight(0xffffff, 0.6);
  sun.position.set(8, 16, 10);
  scene.add(sun);

  var ground = new THREE.Mesh(new THREE.PlaneGeometry(60, 60),
    new THREE.MeshLambertMaterial({ color: 0xdcdbd4, transparent: true, opacity: 0.35, side: THREE.DoubleSide, depthWrite: false }));
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -0.02;
  scene.add(ground);
  var grid = new THREE.GridHelper(60, 60, 0xc4c3bb, 0xd6d5ce);
  grid.position.y = -0.03;
  scene.add(grid);

  var houseRoot = new THREE.Group();
  scene.add(houseRoot);

  /* ---------- Modell: Elemente und Meshes ---------- */
  var elements = [];     // {name, bg:[ids], ifc, props:[], note, meshes:[], storey}
  var allMeshes = [];
  var storeyGroups = [];

  function mkMesh(geo, color, opacity) {
    var m = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({
      color: color, transparent: true, opacity: opacity == null ? 1 : opacity,
      polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 }));
    m.userData.base = opacity == null ? 1 : opacity;
    m.userData.color = new THREE.Color(color);
    return m;
  }
  function box(w, hh, d, x, y, z, color, opacity) {
    var g = new THREE.BoxGeometry(w, hh, d);
    var m = mkMesh(g, color, opacity);
    m.position.set(x, y + hh / 2, z);
    return m;
  }
  function reg(group, info, meshes) {
    var el = { name: info.name, bg: info.bg || [], ifc: info.ifc || '', props: info.props || [], note: info.note || '',
      meshes: meshes, storey: info.storey, rooms: info.room || null, part: !!info.part, id: elements.length, dach: info.dach || null };
    meshes.forEach(function (m) {
      m.userData.el = el;
      m.userData.ctx = !el.bg.length;
      group.add(m);
      allMeshes.push(m);
    });
    elements.push(el);
    return el;
  }
  function sprite(text, scale, color) {
    var c = document.createElement('canvas');
    c.width = 384; c.height = 96;
    var g = c.getContext('2d');
    g.fillStyle = 'rgba(252,252,250,.96)';
    g.strokeStyle = color || '#5d6678';
    g.lineWidth = 4;
    g.beginPath();
    g.rect(4, 4, 376, 88);
    g.fill(); g.stroke();
    g.fillStyle = '#111110';
    g.font = '600 36px Archivo, system-ui, sans-serif';
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(text, 192, 50, 360);
    var tex = new THREE.CanvasTexture(c);
    var s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, transparent: true }));
    s.scale.set(scale * 4, scale, 1);
    s.renderOrder = 10;
    return s;
  }

  /* ---------- Haus aus dem IFC (haus.js, erzeugt aus EFH_Grundlage) ---------- */
  var HAUS = window.HAUS;
  var STOREYS = HAUS.geschosse;
  var BB = HAUS.bbox;                                   // minx, miny, minz, maxx, maxy, maxz (three.js-Achsen)
  var SPANX = BB[3] - BB[0], SPANZ = BB[5] - BB[2];
  var CLR = { ext: 0xd8cdb8, int: 0xe6e0d2, slab: 0xb4b9c4, roof: 0xc2603a, glass: 0x8ec9ff, door: 0x9a7b5a, stair: 0xa0a6b0,
    IfcRailing: 0x6b7280, frame: 0x5b6470, storey: 0x7c6cf0 };
  var ROOMCLR = { HNF: 0x39b878, NNF: 0x4fb8c4, VF: 0xb9c74a, FF: 0xe39a45 };
  var f2 = function (n) { return n.toFixed(2); };
  var thousands = function (n) { return f2(n).replace(/\B(?=(\d{3})+(?!\d))/g, '\u2009'); };

  var groupByStorey = {};
  STOREYS.forEach(function (st) {
    var g = new THREE.Group();
    g.userData.explode = st.explode;
    houseRoot.add(g);
    storeyGroups.push(g);
    groupByStorey[st.name] = g;
  });
  function groupOf(name) { return groupByStorey[name] || houseRoot; }

  function meshFromItem(it, color, opacity) {
    var n = it.f.length, arr = new Float32Array(n * 3), v = it.v;
    for (var i = 0; i < n; i++) {
      var k = it.f[i] * 3;
      arr[i * 3] = v[k]; arr[i * 3 + 1] = v[k + 1]; arr[i * 3 + 2] = v[k + 2];
    }
    var geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(arr, 3));
    geo.computeVertexNormals();                          // nicht indiziert: flache Flächen
    var m = mkMesh(geo, color, opacity);
    m.material.side = THREE.DoubleSide;
    return m;
  }

  // Geschosse (IVHB-04): Ebene als Platte über dem Grundriss
  STOREYS.forEach(function (st) {
    var plate = mkMesh(new THREE.PlaneGeometry(SPANX + 1.6, SPANZ + 1.6), CLR.storey, 0.2);
    plate.material.side = THREE.DoubleSide; plate.material.depthWrite = false;
    plate.rotation.x = -Math.PI / 2;
    plate.position.set((BB[0] + BB[3]) / 2, st.elevation + 0.03, (BB[2] + BB[5]) / 2);
    plate.add(new THREE.LineSegments(new THREE.EdgesGeometry(plate.geometry), new THREE.LineBasicMaterial({ color: CLR.storey })));
    reg(groupOf(st.name), { name: 'Geschoss ' + st.name, bg: ['IVHB-04'], ifc: 'IfcBuildingStorey', storey: st.name, props: st.props }, [plate]);
  });

  // Bauteile aus dem IFC
  HAUS.items.forEach(function (it) {
    var color, op = 1;
    if (it.ifc === 'IfcWall') color = it.kind === 'ext' ? CLR.ext : CLR.int;
    else if (it.ifc === 'IfcSpace') { color = ROOMCLR[it.sia] || 0x888888; op = 0.5; }
    else if (it.ifc === 'IfcWindow') { color = CLR.glass; op = 0.75; }
    else if (it.ifc === 'IfcDoor') color = CLR.door;
    else if (it.ifc === 'IfcStairFlight') color = CLR.stair;
    else if (it.ifc === 'IfcRailing') color = CLR.IfcRailing;
    else if (it.ifc === 'IfcCurtainWall') color = CLR.frame;
    else if (it.kind === 'roof') color = CLR.roof;
    else color = CLR.slab;
    var m = meshFromItem(it, color, op), meshes = [m];
    if (it.glass) meshes.push(meshFromItem(it.glass, CLR.glass, 0.45));   // Vorhangfassade: Glas als zweites Netz
    var el = reg(groupOf(it.storey), { name: it.name, bg: it.bg, ifc: it.ifc, storey: it.storey, props: it.props, note: it.note, part: true, dach: it.dach }, meshes);
    if (it.ifc === 'IfcSpace') {
      m.geometry.computeBoundingBox();
      var c = new THREE.Vector3(); m.geometry.boundingBox.getCenter(c);
      el.rooms = { label: it.label + (it.sia ? ' · ' + it.sia : ''), pos: c };
    }
  });

  // Gebäude (IVHB-03): das IfcBuilding hat keine Geometrie, die Marke zeigt seinen Namen
  var labelSprites = [];
  (function () {
    var s = sprite(HAUS.gebaeude || 'Gebäude', 1.1, COLORS['IVHB-03']);
    s.position.set((BB[0] + BB[3]) / 2, BB[4] + 1.6, (BB[2] + BB[5]) / 2);
    reg(houseRoot, { name: 'Gebäude ' + (HAUS.gebaeude || ''), bg: ['IVHB-03'], ifc: 'IfcBuilding',
      props: [{ set: '(Attribut)', name: 'Name', value: HAUS.gebaeude || 'fehlt', type: 'IfcLabel', ok: !!HAUS.gebaeude }],
      note: 'Das Gebäude hat keine eigene Form. Ein freistehender Nebenbau wäre ein eigenes IfcBuilding; ein Anbau darf im Hauptgebäude liegen.' }, [s]);
  })();

  // Georeferenz (IVHB-01/02): Pfahl mit Fahne neben dem Haus
  (function () {
    var G = HAUS.georef;
    if (!G) return;
    var px = BB[0] - 2.2, pz = BB[5] + 1.8;
    var blue = new THREE.MeshLambertMaterial({ color: 0x1f7ae0, transparent: true });
    var pole = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 3.4, 12), blue.clone());
    pole.position.set(px, 1.7, pz);
    pole.userData.base = 1; pole.userData.color = new THREE.Color(0x1f7ae0);
    var flag = box(1.6, 0.9, 0.05, px + 0.8, 2.4, pz, 0x1f7ae0, 1);
    var tipM = new THREE.Mesh(new THREE.SphereGeometry(0.2, 16, 12), blue.clone());
    tipM.position.set(px, 3.5, pz);
    tipM.userData.base = 1; tipM.userData.color = new THREE.Color(0x1f7ae0);
    var lab = sprite('LV95 · ' + G.crs, 0.7, COLORS['IVHB-01']);
    lab.position.set(px + 0.5, 4.4, pz);
    reg(houseRoot, { name: 'Georeferenz (Projektposition LV95)', bg: ['IVHB-01', 'IVHB-02'], ifc: 'IfcMapConversion · IfcProjectedCRS',
      props: [
        { set: 'IfcMapConversion', name: 'Eastings', value: thousands(G.eastings) + ' m', type: 'IfcLengthMeasure', ok: true },
        { set: 'IfcMapConversion', name: 'Northings', value: thousands(G.northings) + ' m', type: 'IfcLengthMeasure', ok: true },
        { set: 'IfcMapConversion', name: 'OrthogonalHeight', value: thousands(G.height) + ' m', type: 'IfcLengthMeasure', ok: true },
        { set: 'IfcProjectedCRS', name: 'Name', value: G.crs, type: 'IfcLabel', ok: true }
      ], note: 'Die Georeferenz kommt aus der Projektposition des Modells, nicht aus einem Bauteil. Das Symbol steht nur als Anschauung neben dem Haus.' },
      [pole, flag, tipM, lab]);
  })();

  /* ---------- Zustand und Darstellung ---------- */
  var state = { focus: null, selected: null, hover: null, glass: false, explode: false, section: false, dach: 'balken' };
  // Dach als Balken (Sparren, Pfetten) oder als Dachfläche (Platte): nur die gewählte Variante ist sichtbar
  function shown(el) { return !el.dach || el.dach === state.dach; }
  // Horizontaler Schnitt: alles über der Schnitthöhe wird weggeschnitten (constant = Höhe in m)
  var clipPlane = new THREE.Plane(new THREE.Vector3(0, -1, 0), 1.2);

  // Fokus «Gebäude» (IVHB-03): das ganze Haus zählt als Gebäude, nicht nur die Marke
  function isBuildingFocus() { return state.focus === 'IVHB-03'; }
  function inFocus(el) { return !state.focus || (el.bg.indexOf(state.focus) >= 0) || (isBuildingFocus() && el.part); }
  var BLD_TINT = new THREE.Color(COLORS['IVHB-03']);
  function buildingEl() { return elements.filter(function (e) { return e.ifc === 'IfcBuilding'; })[0] || null; }
  function pickable(m) {
    if (m.userData.ctx || !m.userData.el) return false;
    var o = m;
    while (o) { if (o.visible === false) return false; o = o.parent; }
    return inFocus(m.userData.el);
  }
  function refresh() {
    allMeshes.forEach(function (m) {
      if (!m.material || !m.material.color) return;
      var el = m.userData.el, op = m.userData.base;
      if (m.userData.isLabel) return;
      if (state.glass && el.bg.indexOf('IVHB-07') >= 0) op = 0.18;
      var foc = !state.focus || (el.bg.length ? inFocus(el) : false);
      var tint = isBuildingFocus() && el.part;
      if (tint) foc = true;
      if (m.material.color && m.userData.color) {
        if (tint) m.material.color.copy(m.userData.color).lerp(BLD_TINT, 0.65); else m.material.color.copy(m.userData.color);
      }
      var emissive = 0x000000;
      if (state.focus && !foc) op = Math.min(op, 0.05);
      if (state.selected === el) emissive = 0x2b3f9a;
      else if (state.hover === el && foc) emissive = 0x1a2a66;
      if (m.material.emissive) m.material.emissive.setHex(emissive);
      m.material.opacity = op;
      m.material.depthWrite = op >= 0.9;
    });
  }
  var selEdges = [];
  function highlightEdges() {
    selEdges.forEach(function (l) { if (l.parent) l.parent.remove(l); l.geometry.dispose(); });
    selEdges = [];
    if (!state.selected) return;
    state.selected.meshes.forEach(function (m) {
      if (!m.geometry || m.isSprite) return;
      var l = new THREE.LineSegments(new THREE.EdgesGeometry(m.geometry, 20), new THREE.LineBasicMaterial({ color: 0xffb703, depthTest: false }));
      l.renderOrder = 9;
      m.add(l); selEdges.push(l);
    });
  }

  /* ---------- Kamera ---------- */
  var CX = (BB[0] + BB[3]) / 2, CZ = (BB[2] + BB[5]) / 2, CY = (BB[1] + BB[4]) / 2, RR = Math.max(SPANX, SPANZ);
  var CAM = { persp: [CX + RR * 1.7, CY + RR * 1.0, CZ + RR * 1.9, CX, CY, CZ], sued: [CX, CY + RR * 0.2, CZ + RR * 3.1, CX, CY, CZ],
    ost: [CX + RR * 3.1, CY + RR * 0.2, CZ, CX, CY, CZ], oben: [CX, RR * 3.3, CZ + 0.01, CX, 0, CZ] };
  var camTarget = null;
  function setCam(key) {
    var c = CAM[key];
    camTarget = { pos: new THREE.Vector3(c[0], c[1], c[2]), look: new THREE.Vector3(c[3], c[4], c[5]) };
    document.querySelectorAll('[data-cam]').forEach(function (b) { b.classList.toggle('on', b.getAttribute('data-cam') === key); });
  }
  camera.position.set(CAM.persp[0], CAM.persp[1], CAM.persp[2]);
  controls.target.set(CAM.persp[3], CAM.persp[4], CAM.persp[5]);
  controls.update();

  function resize() {
    var w = view.clientWidth || 600, hh = view.clientHeight || 400;
    renderer.setSize(w, hh, false);
    camera.aspect = w / hh;
    camera.updateProjectionMatrix();
  }
  window.addEventListener('resize', resize);
  if (window.ResizeObserver) new ResizeObserver(resize).observe(view);
  resize();

  var clock = new THREE.Clock();
  function loop() {
    requestAnimationFrame(loop);
    var dt = Math.min(clock.getDelta(), 0.05);
    storeyGroups.forEach(function (g) {
      var t = state.explode ? g.userData.explode : 0;
      g.position.y += (t - g.position.y) * Math.min(1, dt * 6);
    });
    if (camTarget) {
      camera.position.lerp(camTarget.pos, Math.min(1, dt * 5));
      controls.target.lerp(camTarget.look, Math.min(1, dt * 5));
      if (camera.position.distanceTo(camTarget.pos) < 0.05) camTarget = null;
    }
    controls.update();
    renderer.render(scene, camera);
  }
  loop();
  controls.addEventListener('start', function () { camTarget = null; });

  /* ---------- Auswahl per Maus ---------- */
  var ray = new THREE.Raycaster();
  var mouse = new THREE.Vector2();
  var tip = document.getElementById('tip');
  function hit(ev) {
    var r = renderer.domElement.getBoundingClientRect();
    mouse.set(((ev.clientX - r.left) / r.width) * 2 - 1, -((ev.clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(mouse, camera);
    var list = allMeshes.filter(pickable);
    var res = ray.intersectObjects(list, false);
    if (state.section) res = res.filter(function (x) { return clipPlane.distanceToPoint(x.point) >= -0.001; });
    var found = res.length ? res[0].object.userData.el : null;
    if (found && found.part && isBuildingFocus()) return buildingEl();   // im Fokus «Gebäude» wählt ein Klick auf das Haus das Gebäude
    return found;
  }
  renderer.domElement.addEventListener('pointermove', function (ev) {
    if (ev.buttons) { tip.hidden = true; return; }
    var el = hit(ev);
    if (el !== state.hover) { state.hover = el; refresh(); }
    renderer.domElement.style.cursor = el ? 'pointer' : 'grab';
    if (el) {
      var r = view.getBoundingClientRect();
      tip.textContent = el.name + (el.bg.length ? ' · ' + el.bg.map(kz).join(' / ') : '');
      tip.style.left = (ev.clientX - r.left + 12) + 'px';
      tip.style.top = (ev.clientY - r.top + 12) + 'px';
      tip.hidden = false;
    } else tip.hidden = true;
  });
  renderer.domElement.addEventListener('pointerleave', function () { tip.hidden = true; if (state.hover) { state.hover = null; refresh(); } });
  var down = null;
  renderer.domElement.addEventListener('pointerdown', function (ev) { down = { x: ev.clientX, y: ev.clientY }; });
  renderer.domElement.addEventListener('pointerup', function (ev) {
    if (!down || Math.hypot(ev.clientX - down.x, ev.clientY - down.y) > 4) return;
    var el = hit(ev);
    select(el);
  });

  function select(el) {
    state.selected = el;
    highlightEdges();
    refresh();
    renderPanel();
  }

  /* ---------- Navigation links ---------- */
  var nav = document.getElementById('navList');
  var focusOff = document.getElementById('focusOff');
  function count(id) { return elements.filter(function (e) { return e.bg.indexOf(id) >= 0 && shown(e); }).length; }
  D.specs.forEach(function (s) {
    var li = h('li'), b = h('button');
    b.type = 'button';
    b.setAttribute('data-bg', s.id);
    var dot = h('span', 'dot'); dot.style.background = COLORS[s.id];
    add(b, dot, h('span', 'id', s.kennung || s.id), h('span', null, s.titel), h('span', 'cnt', count(s.id) ? String(count(s.id)) : ''));
    b.addEventListener('click', function () { setFocus(state.focus === s.id ? null : s.id); });
    add(nav, add(li, b));
  });
  function setFocus(id) {
    state.focus = id;
    if (state.selected && id && state.selected.bg.indexOf(id) < 0) { state.selected = null; highlightEdges(); }
    nav.querySelectorAll('button').forEach(function (b) { b.classList.toggle('on', b.getAttribute('data-bg') === id); });
    focusOff.hidden = !id;
    refresh();
    renderPanel();
  }
  focusOff.addEventListener('click', function () { setFocus(null); });
  /* Link von aussen (#IVHB-05, aus dem Viewer «So modellieren»): die Seite öffnet mit diesem Kapitel im Fokus */
  function ausHash() {
    var id = decodeURIComponent(location.hash.slice(1));
    if (D.specs.some(function (s) { return s.id === id; })) setFocus(id);
  }
  window.addEventListener('hashchange', ausHash);

  /* ---------- Panel ---------- */
  var panel = document.getElementById('panel');
  function facetRow(f) {
    var pf = function (v) { return Array.isArray(v) ? v.join(' · ') : v; };
    var bool = function (f2_, v) { return (f2_.datentyp === 'IFCBOOLEAN' && v) ? String(v).toUpperCase() : v; };
    if (f.typ === 'property') {
      var key = f.pset + '.' + f.name;
      var c = h('span'); add(c, h('code', null, f.name), copyBtn(key));
      if (f.auchErlaubt && f.auchErlaubt.length) add(c, h('span', 'sub', ' (auch ' + f.auchErlaubt.join(', ') + ')'));
      return [f.pset, c, ifcn(f.datentyp), f.wert ? pf(bool(f, f.wert)) : 'beliebig'];
    }
    if (f.typ === 'attribute') return ['Attribut', h('code', null, f.name), '', f.wert ? pf(f.wert) : 'vorhanden'];
    if (f.typ === 'classification') return ['Klassifikation «' + f.system + '»', h('code', null, 'Identification'), 'IfcLabel', pf(f.wert)];
    if (f.typ === 'partOf') return ['Beziehung ' + (f.relation ? f.relation.split(' ').map(ifcn).join(' oder ') : '(beliebig)'), (Array.isArray(f.name) ? f.name : [f.name]).map(ifcn).join(' oder '), '', 'erforderlich'];
    return [f.typ, f.name || '', '', ''];
  }
  function giltText(s) {
    var ents = s.gilt.filter(function (f) { return f.typ === 'entity'; });
    var names = [];
    ents.forEach(function (f) { (Array.isArray(f.name) ? f.name : [f.name]).forEach(function (n) { names.push(ifcn(n)); }); });
    var txt = names.join(' oder ');
    var pt = ents.length && ents[0].predefinedType ? ' (PredefinedType ' + ents[0].predefinedType + ')' : '';
    var occ = s.minOccurs === '0' ? 'Nur wenn das Modell solche Elemente enthält.' : 'Pflicht: mindestens eines im Modell.';
    return txt + pt + '. ' + occ;
  }
  function specCard(id) {
    var s = SPECS[id], box_ = h('section', 'spec');
    var top = h('h2'); add(top, badge(id), document.createTextNode(s.titel));
    add(box_, top, h('p', 'sub', 'Kapitel ' + s.kapitel + ' der Richtlinie · ' + s.klasse));
    add(box_, h('p', null, s.text));
    add(box_, h('h3', null, 'Gilt für'), h('p', null, giltText(s)));
    add(box_, h('h3', null, 'Pflichteigenschaften im IFC'),
      table(['Eigenschaftssatz', 'Eigenschaft', 'Datentyp', 'Erlaubt'], s.verlangt.map(facetRow)));
    if (id === 'IVHB-05') {
      var wrap = h('p');
      (s.sia416 || []).forEach(function (r) { add(wrap, h('span', 'chip', r.code + ' · ' + r.name)); });
      add(box_, h('h3', null, 'Raumtypen SIA 416'), wrap);
    }
    if (s.hinweise && s.hinweise.length) {
      var ul = h('ul', 'plain'); s.hinweise.forEach(function (t) { add(ul, h('li', null, t)); });
      add(box_, h('h3', null, 'Hinweise'), ul);
    }
    if (s.nichtGeprueft) add(box_, h('h3', null, 'Vom IDS nicht geprüft'), h('p', 'note', s.nichtGeprueft));
    var det = h('details');
    add(det, h('summary', null, 'Text aus dem IDS'), h('p', null, s.beschreibung), h('p', 'mono', s.anleitung));
    add(box_, det);
    return box_;
  }
  function renderPanel() {
    panel.textContent = '';
    var el = state.selected;
    /* Rechts erscheint nur etwas, wenn ein Bauteil oder ein Prüfpunkt gewählt ist; die Erklärung kommt als Hinweise (unten) */
    var leer = !el && !state.focus;
    panel.hidden = leer;
    document.querySelector('.layout').classList.toggle('ohnePanel', leer);
    if (!leer) endeHinweise();
    if (el) {
      var inst = h('div', 'inst');
      add(inst, h('h3', null, 'Dieses Element im IFC (' + HAUS.quelle.replace(/\.ifc$/, '') + ')'));
      var hd = h('p'); add(hd, h('strong', null, el.name));
      if (el.ifc) add(hd, document.createTextNode(' · ' + el.ifc));
      add(inst, hd);
      if (el.props.length) {
        add(inst, table(['Eigenschaftssatz', 'Eigenschaft', 'Wert', ''], el.props.map(function (p) {
          return [p.set, p.name, p.value, p.info ? h('span', null, '') : (p.ok === false ? h('span', 'bad', '✗') : h('span', 'ok', '✓'))];
        })));
      } else add(inst, h('p', null, 'Kontextelement: wird nicht geprüft, hilft aber zur Orientierung.'));
      if (el.note) add(inst, h('p', 'note', el.note));
      add(panel, inst);
      el.bg.forEach(function (id) { add(panel, specCard(id)); });
      var back = h('p'); var bb = h('button', 'ghost', 'Auswahl aufheben'); bb.type = 'button';
      bb.addEventListener('click', function () { select(null); });
      add(panel, add(back, bb));
      return;
    }
    if (state.focus) {
      add(panel, specCard(state.focus));
      return;
    }
  }
  renderPanel();

  /* ---------- Symbolleiste ---------- */
  document.querySelectorAll('[data-cam]').forEach(function (b) {
    b.addEventListener('click', function () { setCam(b.getAttribute('data-cam')); });
  });
  function toggle(id, key, fn) {
    var b = document.getElementById(id);
    b.addEventListener('click', function () {
      state[key] = !state[key];
      b.setAttribute('aria-pressed', state[key] ? 'true' : 'false');
      if (fn) fn();
      refresh();
    });
  }
  // Dach: Balken oder Dachfläche
  function setDach(v) {
    state.dach = v;
    elements.forEach(function (e) { if (e.dach) e.meshes.forEach(function (m) { m.visible = shown(e); }); });
    if (state.selected && !shown(state.selected)) { state.selected = null; highlightEdges(); }
    document.querySelectorAll('[data-dach]').forEach(function (b) {
      var on = b.getAttribute('data-dach') === v; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    nav.querySelectorAll('button[data-bg]').forEach(function (b) {
      var n = count(b.getAttribute('data-bg')); b.querySelector('.cnt').textContent = n ? String(n) : '';
    });
    refresh();
    renderPanel();
  }
  document.querySelectorAll('[data-dach]').forEach(function (b) {
    b.addEventListener('click', function () { setDach(b.getAttribute('data-dach')); });
  });
  setDach('balken');
  toggle('tglExplode', 'explode');
  toggle('tglGlass', 'glass');
  toggle('tglSection', 'section', function () {
    renderer.clippingPlanes = state.section ? [clipPlane] : [];
    document.getElementById('sectionWrap').hidden = !state.section;
  });
  var secPos = document.getElementById('sectionPos');
  secPos.min = String(Math.floor(BB[1])); secPos.max = String(Math.ceil(BB[4])); secPos.value = String(clipPlane.constant);
  secPos.addEventListener('input', function (e) { clipPlane.constant = parseFloat(e.target.value); });

  /* ---------- Fenster (Modal) ---------- */
  var modal = document.getElementById('modal'), mTitle = document.getElementById('modalTitle'), mBody = document.getElementById('modalBody');
  var lastFocus = null;
  function openModal(title, node) {
    lastFocus = document.activeElement;
    mTitle.textContent = title;
    mBody.textContent = '';
    mBody.appendChild(node);
    modal.hidden = false;
    document.getElementById('modalClose').focus();
  }
  function closeModal() { modal.hidden = true; if (lastFocus && lastFocus.focus) lastFocus.focus(); }
  document.getElementById('modalClose').addEventListener('click', closeModal);
  modal.addEventListener('click', function (e) { if (e.target === modal) closeModal(); });
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') { if (!hw.hidden) endeHinweise(); else if (!modal.hidden) closeModal(); else if (state.selected) select(null); }
  });

  function store(k, v) { try { if (v === undefined) return JSON.parse(localStorage.getItem(k) || 'null'); localStorage.setItem(k, JSON.stringify(v)); } catch (e) { return null; } }

  function checklistNode() {
    var wrap = h('div'), saved = store('rw-check') || {};
    var bar = h('div', 'progress'), fill = h('i'); add(bar, fill);
    var info = h('p', 'sub');
    add(wrap, info, bar);
    function upd() {
      var n = D.checkliste.filter(function (_, i) { return saved[i]; }).length;
      info.textContent = n + ' von ' + D.checkliste.length + ' erledigt';
      fill.style.width = (100 * n / D.checkliste.length) + '%';
    }
    D.checkliste.forEach(function (t, i) {
      var row = h('label', 'check'), cb = h('input'); cb.type = 'checkbox'; cb.checked = !!saved[i];
      cb.addEventListener('change', function () { saved[i] = cb.checked; store('rw-check', saved); upd(); });
      add(row, cb, h('span', null, t));
      add(wrap, row);
    });
    var rs = h('button', 'ghost', 'Zurücksetzen'); rs.type = 'button';
    rs.addEventListener('click', function () { saved = {}; store('rw-check', saved); openModal('Prüfen vor der Baurechtsprüfung', checklistNode()); });
    add(wrap, h('p'), rs);
    upd();
    return wrap;
  }
  function exportNode() {
    var wrap = h('div');
    add(wrap, h('p', null, 'Was beim IFC-Export einzustellen ist, damit die Angaben der Richtlinie im IFC stehen. Die Bezeichnungen der Einstellungen sind je nach Software verschieden.'));
    add(wrap, table(['Einstellung', 'Anforderung'], D.exportEinstellungen));
    return wrap;
  }
  function saveBytes(name, b64) {
    var bin = atob(b64), bytes = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    var url = URL.createObjectURL(new Blob([bytes], { type: 'application/octet-stream' })), a = document.createElement('a');
    a.href = url; a.download = name; document.body.appendChild(a); a.click();
    setTimeout(function () { URL.revokeObjectURL(url); a.remove(); }, 1000);
  }
  /* «Modellierung in Revit»: Menü mit den Dateien, zuoberst die Anleitung als PDF (Druck von revit-druck.html) */
  (function () {
    var liste = document.getElementById('revitListe'), menu = document.getElementById('revitMenu');
    function eintrag(el, name, text) { add(el, h('strong', null, name), h('span', null, text)); add(liste, el); return el; }
    var pdf = h('a', 'file'); pdf.href = '../Modellierung_in_Revit_Baugesetz.pdf'; pdf.download = 'Modellierung_in_Revit_Baugesetz.pdf';
    eintrag(pdf, 'Modellierung_in_Revit_Baugesetz.pdf', 'Anleitung für Revit 2027 mit dem Plug-in und von Hand');
    D.revit.dateien.forEach(function (f) {
      var b = h('button', 'file'); b.type = 'button';
      eintrag(b, f.name, f.beschreibung);
      b.addEventListener('click', function () { saveBytes(f.name, f.b64); menu.open = false; });
    });
    pdf.addEventListener('click', function () { menu.open = false; });
    document.addEventListener('click', function (e) { if (menu.open && !menu.contains(e.target)) menu.open = false; });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && menu.open) { menu.open = false; menu.querySelector('summary').focus(); } });
  })();
  function siaNode() {
    var wrap = h('div');
    add(wrap, h('p', null, 'Raumtypen nach SIA 416. Am Raum steht der Code als Klassifikation «SIA 416».'));
    add(wrap, table(['Code', 'Bedeutung', 'Gruppe'], SPECS['IVHB-05'].sia416.map(function (r) { return [r.code, r.name, r.gruppe]; })));
    add(wrap, h('p', 'sub', 'Erlaubt sind HNF, NNF, VF und FF (Nettogeschossfläche). Konstruktionsflächen (KFT, KFN) werden nicht als Räume klassifiziert.'));
    return wrap;
  }
  var MODALS = {
    checkliste: ['Prüfen vor der Baurechtsprüfung', checklistNode],
    export: ['Export-Einstellungen', exportNode],
    sia: ['Raumtypen SIA 416', siaNode]
  };
  document.querySelectorAll('[data-modal]').forEach(function (b) {
    b.addEventListener('click', function () { var m = MODALS[b.getAttribute('data-modal')]; openModal(m[0], m[1]()); });
  });

  /* ---------- Hinweise beim Öffnen: wie der Rundgang im Viewer (hervorgehobene Stelle, Karte mit Schritten) ---------- */
  var HINWEISE = [
    { ziel: '#view', lage: 'innen', titel: 'Wie muss das Modell aussehen?',
      text: 'Klicke im Beispielhaus ein Bauteil an. Rechts erscheint, welche IFC-Eigenschaften die Baugesuchsprüfung verlangt und welche Werte das Bauteil im Beispielmodell hat. Ein ✗ heisst: Die Eigenschaft fehlt in diesem Modell.' },
    { ziel: '#navList', lage: 'rechts', titel: 'Prüfpunkte',
      text: 'Ein Prüfpunkt blendet den Rest aus (Fokus) und zeigt rechts, was das IDS dafür verlangt. Die Farbe ist die Farbe der Bauteile im Haus.' },
    { ziel: '.dachwahl', lage: 'rechts', titel: 'Dachart',
      text: 'Das Dach lässt sich zwischen Balken (Sparren und Pfetten) und einer tragenden Dachfläche umschalten.' },
    { ziel: '.toolbar', lage: 'oben', titel: 'Ansicht und Darstellung',
      text: 'Explosion und Schnitt zeigen die Geschosse und Räume.' },
    { ziel: '.quick', lage: 'unten', titel: 'Checkliste und Downloads',
      text: 'Oben findest du die Checkliste, die Export-Einstellungen, SIA 416, das IDS und die Richtlinie als PDF. «Modellierung in Revit» bietet die Revit-Anleitung (PDF) und die Dateien für Revit an. «Hinweise» zeigt diese Hinweise wieder.' },
    { ziel: null, titel: 'Grenzen',
      text: 'Das IDS prüft nur, ob Elemente und Eigenschaften vorhanden sind und zulässige Werte haben. Es prüft nicht die Beziehung zwischen Räumen und Wänden, ob ein Bau freistehend ist, ob die Öffnung eines Fensters in einer Wand liegt und ob jedes Dachelement LoadBearing trägt. Grenzwerte der Gemeinde werden nicht geprüft.' }
  ];
  var hw = h('div', 'hw'); hw.hidden = true;
  var hwSpot = h('div', 'hw-spot');
  var hwCard = h('div', 'hw-card');
  hwCard.setAttribute('role', 'dialog'); hwCard.setAttribute('aria-label', 'Hinweise'); hwCard.tabIndex = -1;
  add(hw, hwSpot, hwCard); document.body.appendChild(hw);
  var hwStep = 0;
  function zeigeHinweis(i) {
    hwStep = i; hw.hidden = false;
    var st = HINWEISE[i];
    hwCard.textContent = '';
    var kopf = h('div', 'hw-kopf'), dots = h('div', 'hw-dots');
    HINWEISE.forEach(function (_, k) { add(dots, h('span', k === i ? 'on' : (k < i ? 'war' : null))); });
    var zu = h('button', 'hw-zu', '×'); zu.type = 'button'; zu.setAttribute('aria-label', 'Hinweise schliessen');
    zu.addEventListener('click', endeHinweise);
    add(hwCard, add(kopf, dots, zu), h('strong', null, st.titel), h('p', null, st.text));
    var fuss = h('div', 'hw-fuss'), knoepfe = h('div');
    add(fuss, h('span', 'mono', (i + 1) + ' / ' + HINWEISE.length));
    if (i > 0) {
      var zr = h('button', 'ghost', 'Zurück'); zr.type = 'button';
      zr.addEventListener('click', function () { zeigeHinweis(i - 1); });
      add(knoepfe, zr);
    }
    var wt = h('button', 'primary', i + 1 === HINWEISE.length ? 'Fertig' : 'Weiter'); wt.type = 'button';
    wt.addEventListener('click', function () { if (i + 1 < HINWEISE.length) zeigeHinweis(i + 1); else endeHinweise(); });
    add(hwCard, add(fuss, add(knoepfe, wt)));
    platziereHinweis();
    wt.focus({ preventScroll: true });
  }
  function platziereHinweis() {
    if (hw.hidden) return;
    var st = HINWEISE[hwStep], ziel = st.ziel && document.querySelector(st.ziel);
    var vw = window.innerWidth, vh = window.innerHeight, cw = hwCard.offsetWidth, ch = hwCard.offsetHeight, gap = 12, x, y;
    if (!ziel) {
      hwSpot.hidden = true; hw.classList.add('dunkel');
      x = (vw - cw) / 2; y = (vh - ch) / 2;
    } else {
      var r = ziel.getBoundingClientRect();
      hwSpot.hidden = false; hw.classList.remove('dunkel');
      hwSpot.style.left = (r.left - 4) + 'px'; hwSpot.style.top = (r.top - 4) + 'px';
      hwSpot.style.width = (r.width + 8) + 'px'; hwSpot.style.height = (r.height + 8) + 'px';
      if (st.lage === 'rechts') { x = r.right + gap; y = r.top; }
      else if (st.lage === 'unten') { x = r.right - cw; y = r.bottom + gap; }
      else if (st.lage === 'oben') { x = r.left; y = r.top - ch - gap; }
      else { x = r.left + (r.width - cw) / 2; y = r.top + 24; }
    }
    hwCard.style.left = Math.max(8, Math.min(x, vw - cw - 8)) + 'px';
    hwCard.style.top = Math.max(8, Math.min(y, vh - ch - 8)) + 'px';
  }
  function endeHinweise() { if (hw) hw.hidden = true; }
  window.addEventListener('resize', platziereHinweis);
  document.getElementById('hinweiseZeigen').addEventListener('click', function () { select(null); setFocus(null); zeigeHinweis(0); });

  /* Datum aus der IDS, die «IDS laden» liefert (dieselbe wie im Viewer); ohne sie das Datum der IDS, aus der data.js stammt */
  document.getElementById('idsInfo').textContent = 'IVHB · IDS vom ' + D.ids.datum;
  fetch('../ivhb-pruefung-erzeugt.ids').then(function (r) { return r.ok ? r.text() : ''; }).then(function (t) {
    var m = /<ids:date>([^<]+)</.exec(t);
    if (m) document.getElementById('idsInfo').textContent = 'IVHB · IDS vom ' + m[1];
  }, function () {});
  refresh();
  ausHash(); // erst hier: das Panel (renderPanel) ist jetzt aufgebaut
  if (!state.focus) zeigeHinweis(0); // ohne Link auf ein Kapitel: beim Öffnen die Hinweise zeigen
  window.__rw = { state: state, select: select, setFocus: setFocus, elements: elements };
})();
