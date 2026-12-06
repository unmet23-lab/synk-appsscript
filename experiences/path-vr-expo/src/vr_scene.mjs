import * as THREE from '../vendor/three.module.js';

export function createVrLobbyScene({ canvas, scenario, onPropClick, onHoverProp, onXrState, onVrBoardAction }) {
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    powerPreference: 'high-performance',
    alpha: false
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(window.innerWidth, window.innerHeight, false);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.06;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.xr.enabled = true;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x16120e);

  const cameraRig = new THREE.Group();
  cameraRig.position.set(0, 0, 0.30);
  scene.add(cameraRig);

  function adaptiveFov() {
    const aspect = window.innerWidth / Math.max(1, window.innerHeight);
    return aspect < 0.85 ? Math.min(76, 58 + (0.85 - aspect) * 42) : 58;
  }

  const camera = new THREE.PerspectiveCamera(adaptiveFov(), window.innerWidth / window.innerHeight, 0.05, 80);
  camera.position.set(0, 1.58, 0);
  cameraRig.add(camera);

  // Smooth comfort look-around state (desktop/kiosk)
  const look = {
    yaw: 0,
    pitch: -0.165,
    targetYaw: 0,
    targetPitch: -0.165,
    dragging: false,
    moved: false,
    downX: 0,
    downY: 0,
    lastX: 0,
    lastY: 0,
    idleDrift: true
  };

  // Lighting tuned for warm 5-star Seoul luxury hotel lobby
  const hemiLight = new THREE.HemisphereLight(0xfff4e0, 0x3b2c20, 1.05);
  scene.add(hemiLight);

  const keyLight = new THREE.DirectionalLight(0xffe8c6, 1.45);
  keyLight.position.set(-2.2, 4.2, 1.8);
  keyLight.castShadow = true;
  keyLight.shadow.mapSize.set(1024, 1024);
  keyLight.shadow.camera.near = 0.5;
  keyLight.shadow.camera.far = 12;
  keyLight.shadow.camera.left = -2.4;
  keyLight.shadow.camera.right = 2.4;
  keyLight.shadow.camera.top = 2.4;
  keyLight.shadow.camera.bottom = -2.4;
  keyLight.shadow.bias = -0.0005;
  scene.add(keyLight);

  const lampLight = new THREE.PointLight(0xffcf88, 1.25, 4.5, 1.8);
  lampLight.position.set(-1.02, 1.42, -0.78);
  scene.add(lampLight);

  const fillLight = new THREE.PointLight(0xd9e8ff, 0.45, 6.0, 1.6);
  fillLight.position.set(1.6, 2.2, 0.8);
  scene.add(fillLight);

  // Texture loader & PMREM environment reflections
  const texLoader = new THREE.TextureLoader();
  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();

  let envDay = null;
  let envNight = null;
  let currentLighting = 'day';
  let nightBlend = 0;
  let targetNightBlend = 0;

  function loadPano(url, onLoaded) {
    const t = texLoader.load(url, (loaded) => {
      loaded.colorSpace = THREE.SRGBColorSpace;
      loaded.mapping = THREE.EquirectangularReflectionMapping;
      loaded.minFilter = THREE.LinearFilter;
      loaded.magFilter = THREE.LinearFilter;
      loaded.needsUpdate = true;
      onLoaded?.(loaded);
    });
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }

  // 360° Equirectangular Spherical Room (day & night crossfade spheres)
  const sphereGeoDay = new THREE.SphereGeometry(28, 64, 32);
  sphereGeoDay.scale(-1, 1, 1);
  const panoDayMat = new THREE.MeshBasicMaterial({ color: 0xffffff, depthWrite: false });
  const panoDayMesh = new THREE.Mesh(sphereGeoDay, panoDayMat);
  panoDayMesh.rotation.y = -Math.PI / 2;
  panoDayMesh.renderOrder = -20;
  scene.add(panoDayMesh);

  const sphereGeoNight = new THREE.SphereGeometry(27.5, 64, 32);
  sphereGeoNight.scale(-1, 1, 1);
  const panoNightMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0,
    depthWrite: false
  });
  const panoNightMesh = new THREE.Mesh(sphereGeoNight, panoNightMat);
  panoNightMesh.rotation.y = -Math.PI / 2;
  panoNightMesh.renderOrder = -19;
  scene.add(panoNightMesh);

  panoDayMat.map = loadPano('assets/panos/lobby_360_day.webp', (tex) => {
    envDay = pmrem.fromEquirectangular(tex).texture;
    if (currentLighting === 'day') scene.environment = envDay;
  });
  panoNightMat.map = loadPano('assets/panos/lobby_360_night.webp', (tex) => {
    envNight = pmrem.fromEquirectangular(tex).texture;
    if (currentLighting === 'night') scene.environment = envNight;
  });

  // =========================================================================
  // REAL PHYSICAL 3D 5-STAR MARBLE & FLUTED WALNUT RECEPTION COUNTER
  // =========================================================================
  const DESK_Y = 1.04;
  const DESK_Z = -0.82;
  const deskGroup = new THREE.Group();
  scene.add(deskGroup);

  const marbleTex = texLoader.load('assets/textures/marble_top.webp');
  marbleTex.colorSpace = THREE.SRGBColorSpace;
  marbleTex.wrapS = THREE.RepeatWrapping;
  marbleTex.wrapT = THREE.RepeatWrapping;
  marbleTex.repeat.set(3.1, 0.95);

  const walnutTex = texLoader.load('assets/textures/walnut_fluted.webp');
  walnutTex.colorSpace = THREE.SRGBColorSpace;
  walnutTex.wrapS = THREE.RepeatWrapping;
  walnutTex.wrapT = THREE.RepeatWrapping;
  walnutTex.repeat.set(5.5, 1.6);

  const marbleMat = new THREE.MeshPhysicalMaterial({
    map: marbleTex,
    roughness: 0.22,
    metalness: 0.04,
    clearcoat: 0.55,
    clearcoatRoughness: 0.16,
    envMapIntensity: 0.85
  });
  const walnutMat = new THREE.MeshStandardMaterial({
    map: walnutTex,
    roughness: 0.58,
    metalness: 0.08
  });
  const brassMat = new THREE.MeshStandardMaterial({
    color: 0xd9b36c,
    roughness: 0.24,
    metalness: 0.88,
    envMapIntensity: 1.2
  });
  const darkMetalMat = new THREE.MeshStandardMaterial({
    color: 0x1c1d22,
    roughness: 0.34,
    metalness: 0.72
  });
  const leatherDarkMat = new THREE.MeshStandardMaterial({
    color: 0x261d18,
    roughness: 0.72,
    metalness: 0.06
  });
  const saddleLeatherMat = new THREE.MeshStandardMaterial({
    color: 0x7c4a26,
    roughness: 0.64,
    metalness: 0.06
  });

  // Counter marble slab
  const slab = new THREE.Mesh(new THREE.BoxGeometry(2.96, 0.056, 0.82), marbleMat);
  slab.position.set(0, DESK_Y - 0.028, DESK_Z);
  slab.receiveShadow = true;
  slab.castShadow = true;
  deskGroup.add(slab);

  // Brass bevel trim strips (player side & guest side)
  const trimFront = new THREE.Mesh(new THREE.BoxGeometry(2.97, 0.014, 0.016), brassMat);
  trimFront.position.set(0, DESK_Y - 0.054, DESK_Z + 0.41);
  deskGroup.add(trimFront);

  const trimBack = new THREE.Mesh(new THREE.BoxGeometry(2.97, 0.014, 0.016), brassMat);
  trimBack.position.set(0, DESK_Y - 0.054, DESK_Z - 0.41);
  deskGroup.add(trimBack);

  // Fluted walnut base cabinet
  const baseBody = new THREE.Mesh(new THREE.BoxGeometry(2.84, DESK_Y - 0.06, 0.74), walnutMat);
  baseBody.position.set(0, (DESK_Y - 0.06) / 2, DESK_Z);
  baseBody.receiveShadow = true;
  deskGroup.add(baseBody);

  // Warm concealed LED cove glow strip right below marble overhang
  const coveGlowMat = new THREE.MeshBasicMaterial({ color: 0xffd796 });
  const coveStrip = new THREE.Mesh(new THREE.BoxGeometry(2.86, 0.008, 0.012), coveGlowMat);
  coveStrip.position.set(0, DESK_Y - 0.065, DESK_Z + 0.372);
  deskGroup.add(coveStrip);

  // Espresso calfskin desk blotter right in front of the player
  const blotter = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.008, 0.38), leatherDarkMat);
  blotter.position.set(-0.04, DESK_Y + 0.004, DESK_Z - 0.02);
  blotter.receiveShadow = true;
  deskGroup.add(blotter);

  const blotterTrim = new THREE.Mesh(new THREE.BoxGeometry(0.932, 0.004, 0.392), brassMat);
  blotterTrim.position.set(-0.04, DESK_Y + 0.002, DESK_Z - 0.02);
  deskGroup.add(blotterTrim);

  // Subtle ambient luxury desk details (left brass alabaster lamp + right Korean white ceramic vase)
  const lampGroup = new THREE.Group();
  lampGroup.position.set(-1.12, DESK_Y, DESK_Z - 0.08);
  const lampBase = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.095, 0.022, 32), brassMat);
  lampBase.position.y = 0.011;
  lampGroup.add(lampBase);
  const lampStem = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.016, 0.34, 20), brassMat);
  lampStem.position.y = 0.18;
  lampGroup.add(lampStem);
  const lampShadeMat = new THREE.MeshStandardMaterial({
    color: 0xfff3d9,
    emissive: 0xffc670,
    emissiveIntensity: 0.72,
    roughness: 0.45
  });
  const lampShade = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.135, 0.14, 32, 1, false), lampShadeMat);
  lampShade.position.y = 0.35;
  lampGroup.add(lampShade);
  deskGroup.add(lampGroup);

  const vaseGroup = new THREE.Group();
  vaseGroup.position.set(1.10, DESK_Y, DESK_Z - 0.10);
  const vasePts = [
    new THREE.Vector2(0.048, 0.0),
    new THREE.Vector2(0.092, 0.08),
    new THREE.Vector2(0.105, 0.16),
    new THREE.Vector2(0.072, 0.24),
    new THREE.Vector2(0.042, 0.27)
  ];
  const vaseGeo = new THREE.LatheGeometry(vasePts, 32);
  const ceramicMat = new THREE.MeshPhysicalMaterial({
    color: 0xf4efe6,
    roughness: 0.28,
    clearcoat: 0.45
  });
  const moonJar = new THREE.Mesh(vaseGeo, ceramicMat);
  moonJar.castShadow = true;
  vaseGroup.add(moonJar);
  const branchMat = new THREE.MeshStandardMaterial({ color: 0x3b4d35, roughness: 0.65 });
  const stem1 = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.007, 0.24, 10), branchMat);
  stem1.position.set(0.01, 0.34, 0);
  stem1.rotation.z = -0.22;
  vaseGroup.add(stem1);
  for (let i = 0; i < 6; i++) {
    const leaf = new THREE.Mesh(new THREE.SphereGeometry(0.022, 12, 8), branchMat);
    leaf.scale.set(1.5, 0.4, 0.8);
    leaf.position.set(0.02 + Math.cos(i * 1.1) * 0.055, 0.31 + i * 0.028, Math.sin(i * 1.1) * 0.045);
    leaf.rotation.set(0.3, i * 0.9, -0.35);
    vaseGroup.add(leaf);
  }
  deskGroup.add(vaseGroup);

  // =========================================================================
  // 5 INTERACTIVE 3D COUNTER PROPS WITH LIVE PMS SCREEN, ANIMATED KEYCARD & BELL
  // =========================================================================
  const interactiveRoots = {};
  const interactiveMeshes = [];
  const haloRings = {};

  function registerProp(id, group, basePos, ringRadius = 0.13) {
    group.position.copy(basePos);
    group.userData.propId = id;
    group.traverse((obj) => {
      if (obj.isMesh) {
        obj.userData.propId = id;
        obj.castShadow = true;
        obj.receiveShadow = true;
        interactiveMeshes.push(obj);
      }
    });
    deskGroup.add(group);
    interactiveRoots[id] = group;

    // Pulsing champagne-gold desk highlight ring underneath prop
    const ringGeo = new THREE.RingGeometry(ringRadius * 0.78, ringRadius, 40);
    ringGeo.rotateX(-Math.PI / 2);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0xf4c76b,
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide
    });
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.position.set(basePos.x, DESK_Y + 0.011, basePos.z);
    deskGroup.add(ring);
    haloRings[id] = { mesh: ring, mat: ringMat, baseRadius: ringRadius };
  }

  // 1) PMS Live Hotel Monitor
  const pmsCanvas = document.createElement('canvas');
  pmsCanvas.width = 768;
  pmsCanvas.height = 480;
  const pmsCtx = pmsCanvas.getContext('2d');
  const pmsTex = new THREE.CanvasTexture(pmsCanvas);
  pmsTex.colorSpace = THREE.SRGBColorSpace;

  function drawPmsScreen(rooms, clock = '09:00', assignedRoom = null) {
    const ctx = pmsCtx;
    ctx.fillStyle = '#0e131b';
    ctx.fillRect(0, 0, 768, 480);
    // Header bar
    ctx.fillStyle = '#18202c';
    ctx.fillRect(0, 0, 768, 64);
    ctx.fillStyle = '#e5bd6e';
    ctx.font = '700 24px sans-serif';
    ctx.fillText('SYNK PMS  |  SEOUL 5-STAR', 24, 41);
    ctx.fillStyle = '#d7e2f0';
    ctx.font = '600 24px monospace';
    ctx.fillText(clock, 656, 41);

    const statusColors = {
      VC: { bg: '#153a2b', border: '#38d399', badge: '#38d399', text: '#062016' },
      VD: { bg: '#3b2b14', border: '#f5b041', badge: '#f5b041', text: '#241705' },
      OC: { bg: '#1b2c44', border: '#5ca9ff', badge: '#5ca9ff', text: '#08172b' },
      OOO: { bg: '#3c181d', border: '#f26b6b', badge: '#f26b6b', text: '#26080b' }
    };

    const cols = 3;
    const cardW = 224;
    const cardH = 172;
    rooms.slice(0, 6).forEach((rm, idx) => {
      const col = idx % cols;
      const row = Math.floor(idx / cols);
      const x = 24 + col * (cardW + 24);
      const y = 88 + row * (cardH + 22);
      const pal = statusColors[rm.status] || statusColors.VD;
      const isPicked = assignedRoom && String(assignedRoom) === String(rm.no);

      ctx.fillStyle = pal.bg;
      ctx.fillRect(x, y, cardW, cardH);
      ctx.strokeStyle = isPicked ? '#ffffff' : pal.border;
      ctx.lineWidth = isPicked ? 5 : 2.5;
      ctx.strokeRect(x, y, cardW, cardH);

      ctx.fillStyle = '#f8fafc';
      ctx.font = '800 38px sans-serif';
      ctx.fillText(`${rm.no}`, x + 18, y + 54);

      // Status pill
      ctx.fillStyle = pal.badge;
      ctx.fillRect(x + cardW - 84, y + 20, 68, 34);
      ctx.fillStyle = pal.text;
      ctx.font = '800 20px monospace';
      ctx.fillText(rm.status, x + cardW - 68, y + 44);

      ctx.fillStyle = '#dbe5f1';
      ctx.font = '600 20px sans-serif';
      ctx.fillText(rm.type.slice(0, 11), x + 18, y + 104);
      ctx.fillStyle = '#9db0c7';
      ctx.font = '500 17px sans-serif';
      ctx.fillText(rm.view.slice(0, 13), x + 18, y + 138);
    });
    pmsTex.needsUpdate = true;
  }
  drawPmsScreen(scenario.rooms, '09:00', null);

  const pmsGroup = new THREE.Group();
  const pmsFoot = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.085, 0.014, 28), darkMetalMat);
  pmsFoot.position.y = 0.007;
  pmsGroup.add(pmsFoot);
  const pmsNeck = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.13, 0.024), darkMetalMat);
  pmsNeck.position.set(0, 0.075, -0.025);
  pmsNeck.rotation.x = 0.18;
  pmsGroup.add(pmsNeck);
  const pmsScreenPivot = new THREE.Group();
  pmsScreenPivot.position.set(0, 0.195, 0.0);
  pmsScreenPivot.rotation.x = -0.18;
  const pmsChassis = new THREE.Mesh(new THREE.BoxGeometry(0.41, 0.27, 0.022), darkMetalMat);
  pmsScreenPivot.add(pmsChassis);
  const pmsBrassRim = new THREE.Mesh(new THREE.BoxGeometry(0.416, 0.276, 0.012), brassMat);
  pmsBrassRim.position.z = -0.004;
  pmsScreenPivot.add(pmsBrassRim);
  const pmsDisplayMat = new THREE.MeshBasicMaterial({ map: pmsTex });
  const pmsDisplay = new THREE.Mesh(new THREE.PlaneGeometry(0.386, 0.244), pmsDisplayMat);
  pmsDisplay.position.z = 0.012;
  pmsScreenPivot.add(pmsDisplay);
  pmsGroup.add(pmsScreenPivot);
  pmsGroup.rotation.y = 0.28;
  registerProp('pms', pmsGroup, new THREE.Vector3(-0.59, DESK_Y, DESK_Z - 0.06), 0.21);

  // 2) Saddle-Leather Passport Valet Tray + Embossed Navy Passport
  const passGroup = new THREE.Group();
  const trayFloor = new THREE.Mesh(new THREE.BoxGeometry(0.27, 0.014, 0.19), saddleLeatherMat);
  trayFloor.position.y = 0.007;
  passGroup.add(trayFloor);
  const wallFB = new THREE.BoxGeometry(0.27, 0.026, 0.012);
  const w1 = new THREE.Mesh(wallFB, saddleLeatherMat);
  w1.position.set(0, 0.013, 0.09);
  const w2 = new THREE.Mesh(wallFB, saddleLeatherMat);
  w2.position.set(0, 0.013, -0.09);
  const wallLR = new THREE.BoxGeometry(0.012, 0.026, 0.19);
  const w3 = new THREE.Mesh(wallLR, saddleLeatherMat);
  w3.position.set(-0.13, 0.013, 0);
  const w4 = new THREE.Mesh(wallLR, saddleLeatherMat);
  w4.position.set(0.13, 0.013, 0);
  passGroup.add(w1, w2, w3, w4);

  const passportBook = new THREE.Group();
  const ppCoverMat = new THREE.MeshStandardMaterial({ color: 0x16294a, roughness: 0.45, metalness: 0.12 });
  const ppCover = new THREE.Mesh(new THREE.BoxGeometry(0.092, 0.012, 0.132), ppCoverMat);
  ppCover.position.set(-0.048, 0.020, 0.004);
  ppCover.rotation.y = 0.09;
  passportBook.add(ppCover);
  const ppCrest = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.002, 20), brassMat);
  ppCrest.position.set(-0.048, 0.027, 0.002);
  passportBook.add(ppCrest);
  const slipMat = new THREE.MeshStandardMaterial({ color: 0xf7f2e7, roughness: 0.8 });
  const resSlip = new THREE.Mesh(new THREE.BoxGeometry(0.088, 0.004, 0.128), slipMat);
  resSlip.position.set(0.056, 0.017, -0.004);
  resSlip.rotation.y = -0.06;
  passportBook.add(resSlip);
  passGroup.add(passportBook);
  passGroup.rotation.y = 0.06;
  registerProp('passport', passGroup, new THREE.Vector3(-0.20, DESK_Y + 0.008, DESK_Z - 0.02), 0.16);

  // 3) Hotel Concierge Walkie-Talkie Radio in Cradle (OLED display + rotary knobs + perforated grille)
  const radioFaceCanvas = document.createElement('canvas');
  radioFaceCanvas.width = 160;
  radioFaceCanvas.height = 320;
  const rCtx = radioFaceCanvas.getContext('2d');
  rCtx.fillStyle = '#1b1d23';
  rCtx.fillRect(0, 0, 160, 320);
  // Perforated speaker grille
  rCtx.fillStyle = '#0d0f13';
  for (let row = 0; row < 7; row++) {
    rCtx.fillRect(22, 24 + row * 14, 116, 6);
  }
  // Brushed gold emblem strip
  rCtx.fillStyle = '#d9b36c';
  rCtx.fillRect(22, 128, 116, 6);
  // Crisp OLED channel readout
  rCtx.fillStyle = '#09151d';
  rCtx.fillRect(20, 148, 120, 62);
  rCtx.strokeStyle = '#38d399';
  rCtx.lineWidth = 2;
  rCtx.strokeRect(20, 148, 120, 62);
  rCtx.fillStyle = '#38d399';
  rCtx.font = '700 20px monospace';
  rCtx.fillText('CH 02', 32, 174);
  rCtx.fillStyle = '#c5e8db';
  rCtx.font = '600 15px sans-serif';
  rCtx.fillText('HOUSEKEEPING', 26, 198);
  // Keypad tactile dots
  rCtx.fillStyle = '#2d313c';
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 3; c++) {
      rCtx.fillRect(24 + c * 40, 228 + r * 24, 30, 16);
    }
  }
  const radioFaceTex = new THREE.CanvasTexture(radioFaceCanvas);
  radioFaceTex.colorSpace = THREE.SRGBColorSpace;

  const radioGroup = new THREE.Group();
  const cradle = new THREE.Mesh(new THREE.BoxGeometry(0.088, 0.032, 0.074), darkMetalMat);
  cradle.position.y = 0.016;
  radioGroup.add(cradle);
  const cradleRing = new THREE.Mesh(new THREE.BoxGeometry(0.091, 0.006, 0.077), brassMat);
  cradleRing.position.y = 0.030;
  radioGroup.add(cradleRing);
  const radioBody = new THREE.Mesh(new THREE.BoxGeometry(0.062, 0.145, 0.038), darkMetalMat);
  radioBody.position.set(0, 0.098, 0);
  radioGroup.add(radioBody);
  const radioFace = new THREE.Mesh(
    new THREE.PlaneGeometry(0.056, 0.128),
    new THREE.MeshBasicMaterial({ map: radioFaceTex })
  );
  radioFace.position.set(0, 0.098, 0.020);
  radioGroup.add(radioFace);
  const pttBtn = new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.038, 0.016), brassMat);
  pttBtn.position.set(-0.033, 0.118, 0);
  radioGroup.add(pttBtn);
  const knob1 = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.010, 0.018, 16), brassMat);
  knob1.position.set(-0.014, 0.178, 0);
  const knob2 = new THREE.Mesh(new THREE.CylinderGeometry(0.007, 0.008, 0.014, 16), darkMetalMat);
  knob2.position.set(0.004, 0.176, 0);
  radioGroup.add(knob1, knob2);
  const antenna = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.006, 0.088, 12), darkMetalMat);
  antenna.position.set(0.020, 0.214, 0);
  radioGroup.add(antenna);
  const radioLedMat = new THREE.MeshBasicMaterial({ color: 0x38d399 });
  const radioLed = new THREE.Mesh(new THREE.SphereGeometry(0.0055, 12, 12), radioLedMat);
  radioLed.position.set(-0.022, 0.168, 0.016);
  radioGroup.add(radioLed);
  radioGroup.rotation.y = -0.16;
  registerProp('radio', radioGroup, new THREE.Vector3(0.20, DESK_Y, DESK_Z - 0.13), 0.11);

  // 4) Obsidian & Brass RFID Keycard Encoder (NFC icon pad + animated gold keycard)
  const nfcCanvas = document.createElement('canvas');
  nfcCanvas.width = 256;
  nfcCanvas.height = 320;
  const nCtx = nfcCanvas.getContext('2d');
  nCtx.fillStyle = '#181412';
  nCtx.fillRect(0, 0, 256, 320);
  nCtx.strokeStyle = 'rgba(232, 190, 107, 0.55)';
  nCtx.lineWidth = 4;
  nCtx.strokeRect(14, 14, 228, 292);
  // Contactless NFC wave arcs
  nCtx.strokeStyle = '#e8be6b';
  nCtx.lineWidth = 7;
  for (let i = 1; i <= 3; i++) {
    nCtx.beginPath();
    nCtx.arc(128, 166, i * 24, -Math.PI * 0.78, -Math.PI * 0.22);
    nCtx.stroke();
  }
  nCtx.fillStyle = '#e8be6b';
  nCtx.font = '700 22px monospace';
  nCtx.textAlign = 'center';
  nCtx.fillText('RFID KEY', 128, 240);
  nCtx.fillStyle = '#a89a84';
  nCtx.font = '600 15px sans-serif';
  nCtx.fillText('SYNK HOTEL', 128, 270);
  const nfcTex = new THREE.CanvasTexture(nfcCanvas);
  nfcTex.colorSpace = THREE.SRGBColorSpace;

  const encGroup = new THREE.Group();
  const encBase = new THREE.Mesh(new THREE.BoxGeometry(0.162, 0.040, 0.198), darkMetalMat);
  encBase.position.y = 0.020;
  encGroup.add(encBase);
  const encTop = new THREE.Mesh(new THREE.BoxGeometry(0.150, 0.014, 0.184), brassMat);
  encTop.position.set(0, 0.044, -0.004);
  encTop.rotation.x = 0.16;
  encGroup.add(encTop);
  const encPad = new THREE.Mesh(
    new THREE.PlaneGeometry(0.132, 0.164),
    new THREE.MeshBasicMaterial({ map: nfcTex })
  );
  encPad.position.set(0, 0.0525, -0.002);
  encPad.rotation.x = -Math.PI / 2 + 0.16;
  encGroup.add(encPad);
  const encLedMat = new THREE.MeshBasicMaterial({ color: 0xf4c76b });
  const encLed = new THREE.Mesh(new THREE.BoxGeometry(0.105, 0.007, 0.008), encLedMat);
  encLed.position.set(0, 0.032, 0.100);
  encGroup.add(encLed);
  // Physical gold keycard that glides smoothly out when encoded
  const keycardMat = new THREE.MeshStandardMaterial({ color: 0xe6c173, roughness: 0.22, metalness: 0.78 });
  const keycardMesh = new THREE.Mesh(new THREE.BoxGeometry(0.066, 0.003, 0.100), keycardMat);
  keycardMesh.position.set(0, 0.060, 0.01);
  keycardMesh.rotation.x = 0.16;
  keycardMesh.visible = false;
  encGroup.add(keycardMesh);
  encGroup.rotation.y = -0.22;
  registerProp('encoder', encGroup, new THREE.Vector3(0.41, DESK_Y, DESK_Z - 0.02), 0.14);

  // 5) Turned Solid Brass Reception Service Bell (LatheGeometry true profile!)
  const bellGroup = new THREE.Group();
  const bellBase = new THREE.Mesh(new THREE.CylinderGeometry(0.064, 0.070, 0.017, 36), leatherDarkMat);
  bellBase.position.y = 0.0085;
  bellGroup.add(bellBase);
  const bellPts = [
    new THREE.Vector2(0.060, 0.017),
    new THREE.Vector2(0.058, 0.032),
    new THREE.Vector2(0.051, 0.049),
    new THREE.Vector2(0.036, 0.065),
    new THREE.Vector2(0.013, 0.072),
    new THREE.Vector2(0.0, 0.073)
  ];
  const bellDome = new THREE.Mesh(new THREE.LatheGeometry(bellPts, 40), brassMat);
  bellGroup.add(bellDome);
  const bellPlunger = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.009, 0.015, 20), brassMat);
  bellPlunger.position.y = 0.078;
  bellGroup.add(bellPlunger);
  registerProp('bell', bellGroup, new THREE.Vector3(0.64, DESK_Y, DESK_Z - 0.01), 0.11);

  // Expanding golden ripple ring when bell is rung
  const rippleGeo = new THREE.RingGeometry(0.048, 0.072, 40);
  rippleGeo.rotateX(-Math.PI / 2);
  const rippleMat = new THREE.MeshBasicMaterial({ color: 0xffdc8a, transparent: true, opacity: 0, side: THREE.DoubleSide });
  const bellRipple = new THREE.Mesh(rippleGeo, rippleMat);
  bellRipple.position.set(0.64, DESK_Y + 0.014, DESK_Z - 0.01);
  deskGroup.add(bellRipple);

  // =========================================================================
  // FLOATING 3D DIEGETIC BEACON SPRITE ABOVE ACTIVE TARGET PROP
  // =========================================================================
  const beaconCanvas = document.createElement('canvas');
  beaconCanvas.width = 512;
  beaconCanvas.height = 128;
  const beaconCtx = beaconCanvas.getContext('2d');
  const beaconTex = new THREE.CanvasTexture(beaconCanvas);
  beaconTex.colorSpace = THREE.SRGBColorSpace;
  const beaconSprite = new THREE.Sprite(
    new THREE.SpriteMaterial({ map: beaconTex, transparent: true, depthTest: false })
  );
  beaconSprite.scale.set(0.32, 0.08, 1);
  beaconSprite.renderOrder = 30;
  beaconSprite.visible = false;
  deskGroup.add(beaconSprite);

  let activeTargetProp = null;
  let hoveredProp = null;
  let bellAnim = 0;
  let encodeAnim = 0;

  function drawBeacon(label) {
    const ctx = beaconCtx;
    ctx.clearRect(0, 0, 512, 128);
    if (!label) return;
    // Rounded champagne-gold pill with dark espresso body
    const x = 18, y = 14, w = 476, h = 76, r = 38;
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r);
    ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
    ctx.fillStyle = 'rgba(20, 15, 11, 0.92)';
    ctx.fill();
    ctx.strokeStyle = '#f2c972';
    ctx.lineWidth = 5;
    ctx.stroke();

    // Downward pointer chevron
    ctx.beginPath();
    ctx.moveTo(238, 92);
    ctx.lineTo(274, 92);
    ctx.lineTo(256, 116);
    ctx.closePath();
    ctx.fillStyle = '#f2c972';
    ctx.fill();

    ctx.fillStyle = '#fff5dc';
    ctx.font = '800 32px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, 256, 53);
    beaconTex.needsUpdate = true;
  }

  // =========================================================================
  // LIFE-SIZE PHOTOREALISTIC PULSE CAST STANDING ACROSS THE MARBLE COUNTER
  // =========================================================================
  const castTexCache = new Map();
  function getCastTexture(url) {
    if (castTexCache.has(url)) return castTexCache.get(url);
    const t = texLoader.load(url);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 8;
    castTexCache.set(url, t);
    return t;
  }

  // Preload all PULSE model portraits cleanly so expression swaps are instant!
  for (const c of Object.values(scenario.cast)) {
    for (const url of Object.values(c.portraits)) {
      getCastTexture(url);
    }
  }

  const castPlaneGeo = new THREE.PlaneGeometry(0.98, 1.31);
  const castMatA = new THREE.MeshBasicMaterial({
    transparent: true,
    opacity: 0,
    alphaTest: 0.02,
    depthWrite: true,
    side: THREE.FrontSide
  });
  const castMeshA = new THREE.Mesh(castPlaneGeo, castMatA);
  castMeshA.position.set(0, 1.36, -1.46);
  castMeshA.renderOrder = 2;
  scene.add(castMeshA);

  const castState = {
    currentUrl: '',
    currentCastId: '',
    targetZ: -1.46,
    currentZ: -2.4,
    targetOpacity: 0,
    opacity: 0,
    baseY: 1.36,
    scale: 1.0
  };

  function setCharacter(castId, expression, { walkIn = false } = {}) {
    if (!castId || !scenario.cast[castId]) {
      castState.targetOpacity = 0;
      return;
    }
    const c = scenario.cast[castId];
    const url = c.portraits[expression] || Object.values(c.portraits)[0];
    const changedActor = castState.currentCastId !== castId;
    castState.currentCastId = castId;

    // Real-world height adjustment (Eunjeong 1.62m -> Taejun 1.84m)
    const hRatio = (c.heightM || 1.72) / 1.72;
    castState.scale = 0.96 + (hRatio - 1) * 0.55;
    castState.baseY = 1.35 + (hRatio - 1) * 0.14;

    if (castState.currentUrl !== url) {
      castState.currentUrl = url;
      castMatA.map = getCastTexture(url);
      castMatA.needsUpdate = true;
    }
    castState.targetOpacity = 1.0;
    if (walkIn || changedActor) {
      castState.currentZ = -2.65;
      castState.opacity = 0.05;
    }
  }

  // =========================================================================
  // RAYCASTING (MOUSE + TOUCH + WEBXR CONTROLLERS)
  // =========================================================================
  const raycaster = new THREE.Raycaster();
  const pointerNdc = new THREE.Vector2();

  function pickAtClient(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    pointerNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    pointerNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(pointerNdc, camera);
    const hits = raycaster.intersectObjects(interactiveMeshes, false);
    if (hits.length > 0) {
      return hits[0].object.userData.propId || null;
    }
    return null;
  }

  canvas.addEventListener('pointerdown', (e) => {
    if (renderer.xr.isPresenting) return;
    look.dragging = true;
    look.moved = false;
    look.idleDrift = false;
    look.downX = e.clientX;
    look.downY = e.clientY;
    look.lastX = e.clientX;
    look.lastY = e.clientY;
    canvas.setPointerCapture?.(e.pointerId);
  });

  canvas.addEventListener('pointermove', (e) => {
    if (renderer.xr.isPresenting) return;
    if (look.dragging) {
      const dx = e.clientX - look.lastX;
      const dy = e.clientY - look.lastY;
      if (Math.hypot(e.clientX - look.downX, e.clientY - look.downY) > 6) {
        look.moved = true;
      }
      look.lastX = e.clientX;
      look.lastY = e.clientY;
      // Smooth low-sensitivity look-around (comfort-first, zero vertigo)
      look.targetYaw += dx * 0.0038;
      look.targetPitch = Math.max(-0.48, Math.min(0.42, look.targetPitch + dy * 0.0028));
      canvas.style.cursor = 'grabbing';
      return;
    }
    const prop = pickAtClient(e.clientX, e.clientY);
    if (prop !== hoveredProp) {
      hoveredProp = prop;
      onHoverProp?.(prop);
    }
    canvas.style.cursor = prop ? 'pointer' : 'grab';
  });

  canvas.addEventListener('pointerup', (e) => {
    if (renderer.xr.isPresenting) return;
    const wasClick = !look.moved;
    look.dragging = false;
    canvas.releasePointerCapture?.(e.pointerId);
    if (wasClick) {
      const prop = pickAtClient(e.clientX, e.clientY);
      if (prop) onPropClick?.(prop);
    }
    canvas.style.cursor = hoveredProp ? 'pointer' : 'grab';
  });

  canvas.addEventListener('pointercancel', () => {
    look.dragging = false;
  });

  // =========================================================================
  // WORLD-SPACE INTERACTIVE 3D VR BOARD (for immersive-vr headsets: CA1)
  // =========================================================================
  const vrBoardCanvas = document.createElement('canvas');
  vrBoardCanvas.width = 1024;
  vrBoardCanvas.height = 560;
  const vrCtx = vrBoardCanvas.getContext('2d');
  const vrBoardTex = new THREE.CanvasTexture(vrBoardCanvas);
  vrBoardTex.colorSpace = THREE.SRGBColorSpace;
  const vrBoardMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(1.06, 0.58),
    new THREE.MeshBasicMaterial({ map: vrBoardTex, transparent: true })
  );
  vrBoardMesh.position.set(0, 1.54, -1.04);
  vrBoardMesh.rotation.x = -0.08;
  vrBoardMesh.visible = false;
  vrBoardMesh.renderOrder = 25;
  scene.add(vrBoardMesh);

  let vrBoardButtons = [];

  function wrapCanvasLines(ctx, text, maxW) {
    const words = String(text || '').split(' ');
    const lines = [];
    let cur = '';
    for (const w of words) {
      const next = cur ? `${cur} ${w}` : w;
      if (ctx.measureText(next).width > maxW && cur) {
        lines.push(cur);
        cur = w;
      } else {
        cur = next;
      }
    }
    if (cur) lines.push(cur);
    return lines;
  }

  function drawVrButton(ctx, rect, label, opts = {}) {
    const { fill = '#e8be6b', stroke = '#f7d68a', fg = '#16110a', fontSize = 24 } = opts;
    ctx.fillStyle = fill;
    ctx.fillRect(rect.x, rect.y, rect.w, rect.h);
    ctx.strokeStyle = stroke;
    ctx.lineWidth = 3;
    ctx.strokeRect(rect.x, rect.y, rect.w, rect.h);
    ctx.fillStyle = fg;
    ctx.font = `700 ${fontSize}px sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, rect.x + rect.w / 2, rect.y + rect.h / 2);
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    vrBoardButtons.push({ ...rect, action: opts.action });
  }

  function syncVrBoard(snap, modalError = '') {
    vrBoardButtons = [];
    const ctx = vrCtx;
    ctx.clearRect(0, 0, 1024, 560);
    ctx.fillStyle = 'rgba(15, 12, 9, 0.94)';
    ctx.fillRect(0, 0, 1024, 560);
    ctx.strokeStyle = '#e8be6b';
    ctx.lineWidth = 5;
    ctx.strokeRect(4, 4, 1016, 552);

    ctx.fillStyle = '#e8be6b';
    ctx.font = '700 22px sans-serif';
    ctx.fillText(`SYNK PATH VR  |  ${snap.clock}  |  ${snap.beaconText || snap.guideText.slice(0, 34)}`, 28, 44);

    // Dialogue box at top
    ctx.fillStyle = '#ffffff';
    ctx.font = '800 26px sans-serif';
    ctx.fillText(`${snap.dialogue.speakerName} (${snap.dialogue.speakerRole})`, 28, 90);
    ctx.fillStyle = '#ebe3d5';
    ctx.font = '500 23px sans-serif';
    const dLines = wrapCanvasLines(ctx, snap.dialogue.text, 960).slice(0, 3);
    dLines.forEach((ln, i) => ctx.fillText(ln, 28, 128 + i * 32));

    // Bilingual switcher inside VR headset
    if (snap.dialogue.bilingual) {
      [['en', '영어'], ['ko', '한국어'], ['hint', '핵심']].forEach(([code, lbl], idx) => {
        const active = snap.langMode === code;
        drawVrButton(ctx, { x: 690 + idx * 102, y: 62, w: 92, h: 38 }, lbl, {
          fill: active ? '#e8be6b' : '#241e18',
          fg: active ? '#16110a' : '#e8dfd1',
          fontSize: 18,
          action: { type: 'lang', mode: code }
        });
      });
    }

    // Contextual interactive VR panel area (y: 235..530)
    if (snap.phase === 'title') {
      drawVrButton(ctx, { x: 312, y: 320, w: 400, h: 76 }, '현장 체험 시작하기', {
        action: { type: 'start' }, fontSize: 28
      });
    } else if (snap.phase === 'orientation') {
      if (snap.orientation?.id === 'bell_test') {
        drawVrButton(ctx, { x: 262, y: 310, w: 500, h: 72 }, '카운터 황동 벨 울리기 (직접 가리켜도 됩니다)', {
          action: { type: 'prop', propId: 'bell' }, fontSize: 22
        });
      } else {
        drawVrButton(ctx, { x: 262, y: 310, w: 500, h: 76 }, '이해했어요, 첫 손님 맞기', {
          action: { type: 'finish_orient' }, fontSize: 26
        });
      }
      drawVrButton(ctx, { x: 362, y: 420, w: 300, h: 54 }, '오리엔테이션 건너뛰기', {
        fill: '#241e18', fg: '#ddd4c6', fontSize: 20, action: { type: 'finish_orient' }
      });
    } else if (snap.phase === 'summary' && snap.summary) {
      ctx.fillStyle = '#f7d68a';
      ctx.font = '800 30px sans-serif';
      ctx.fillText(`체험 완료: ${snap.summary.style}`, 28, 280);
      ctx.fillStyle = '#e6dfd2';
      ctx.font = '600 24px sans-serif';
      ctx.fillText(`응대 고객 ${snap.summary.guestsServed}명  |  최적 응대 ${snap.summary.bestChoices}/${snap.summary.totalChoices}  |  객실 정정 ${snap.summary.roomMistakes}회`, 28, 330);
      drawVrButton(ctx, { x: 312, y: 400, w: 400, h: 74 }, '처음부터 다시 체험하기', {
        action: { type: 'replay' }, fontSize: 26
      });
    } else if (snap.activeModal === 'passport' && snap.guest) {
      const pp = snap.guest.passport;
      ctx.fillStyle = '#f7d68a';
      ctx.font = '700 24px sans-serif';
      ctx.fillText(`여권: ${pp.holder}  |  ${pp.reservation}`, 28, 280);
      ctx.fillStyle = '#e6dfd2';
      ctx.font = '600 23px sans-serif';
      ctx.fillText(`요청 사항: ${pp.request}`, 28, 324);
      drawVrButton(ctx, { x: 282, y: 390, w: 460, h: 74 }, '여권 확인 완료 (객실 모니터로)', {
        action: { type: 'confirm_passport' }, fontSize: 24
      });
    } else if (snap.activeModal === 'pms') {
      const colors = { VC: '#153a2b', VD: '#3b2b14', OC: '#1b2c44', OOO: '#3c181d' };
      snap.rooms.slice(0, 6).forEach((rm, idx) => {
        const col = idx % 3;
        const row = Math.floor(idx / 3);
        const rx = 28 + col * 328;
        const ry = 236 + row * 124;
        drawVrButton(ctx, { x: rx, y: ry, w: 312, h: 108 }, `${rm.no}호 [${rm.status}] ${rm.type}`, {
          fill: colors[rm.status] || '#241e18',
          fg: '#ffffff',
          fontSize: 20,
          action: { type: 'select_room', roomNo: rm.no }
        });
      });
      if (modalError) {
        ctx.fillStyle = '#ffb8b8';
        ctx.font = '600 20px sans-serif';
        ctx.fillText(modalError.slice(0, 58), 28, 524);
      }
    } else if (snap.activeModal === 'radio') {
      ctx.fillStyle = '#f7d68a';
      ctx.font = '700 24px sans-serif';
      ctx.fillText('701호 에어컨 고장: 1004호 긴급 정비 완료 확인 요청', 28, 290);
      drawVrButton(ctx, { x: 242, y: 360, w: 540, h: 78 }, '하우스키핑 무전 송신 (1004호 정비 확인)', {
        action: { type: 'call_radio' }, fontSize: 24
      });
    } else if (snap.activeModal === 'choice' && snap.step?.type === 'choice') {
      snap.step.options.forEach((opt, idx) => {
        drawVrButton(ctx, { x: 28, y: 248 + idx * 126, w: 968, h: 106 }, opt.label, {
          fill: '#231d17', fg: '#f7d68a', fontSize: 22,
          action: { type: 'pick_choice', optionId: opt.id }
        });
      });
    } else if (snap.phase === 'guest' && snap.guestResolved) {
      const lbl = snap.guestIndex >= scenario.guests.length - 1 ? '직무 체험 리포트 보기' : '다음 손님 맞이하기';
      drawVrButton(ctx, { x: 292, y: 340, w: 440, h: 78 }, lbl, {
        action: { type: 'next_guest' }, fontSize: 26
      });
    } else if (snap.targetProp) {
      drawVrButton(ctx, { x: 242, y: 340, w: 540, h: 74 }, `${snap.beaconText} (카운터 장비를 가리켜도 됩니다)`, {
        action: { type: 'prop', propId: snap.targetProp }, fontSize: 22
      });
    }

    vrBoardTex.needsUpdate = true;
  }

  // WebXR Controller Laser Pointers (for Meta Quest 3 / Pico 4)
  const tempMat4 = new THREE.Matrix4();
  const xrControllers = [];
  for (let i = 0; i < 2; i++) {
    const ctrl = renderer.xr.getController(i);
    const rayGeo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(0, 0, -3.5)
    ]);
    const rayMat = new THREE.LineBasicMaterial({ color: 0xf4c76b, transparent: true, opacity: 0.78 });
    const rayLine = new THREE.Line(rayGeo, rayMat);
    ctrl.add(rayLine);
    ctrl.addEventListener('selectstart', () => {
      tempMat4.identity().extractRotation(ctrl.matrixWorld);
      raycaster.ray.origin.setFromMatrixPosition(ctrl.matrixWorld);
      raycaster.ray.direction.set(0, 0, -1).applyMatrix4(tempMat4);
      // 1) Check interactive world-space VR board buttons first when visible
      if (vrBoardMesh.visible) {
        const boardHits = raycaster.intersectObject(vrBoardMesh, false);
        if (boardHits.length > 0 && boardHits[0].uv) {
          const cx = boardHits[0].uv.x * 1024;
          const cy = (1 - boardHits[0].uv.y) * 560;
          const btn = vrBoardButtons.find((b) => cx >= b.x && cx <= b.x + b.w && cy >= b.y && cy <= b.y + b.h);
          if (btn && btn.action) {
            onVrBoardAction?.(btn.action);
            return;
          }
        }
      }
      // 2) Otherwise check physical 3D counter props
      const hits = raycaster.intersectObjects(interactiveMeshes, false);
      if (hits.length > 0 && hits[0].object.userData.propId) {
        onPropClick?.(hits[0].object.userData.propId);
      }
    });
    cameraRig.add(ctrl);
    xrControllers.push(ctrl);
  }

  // WebXR session manager
  let xrSession = null;
  async function checkXrSupport() {
    if (!navigator.xr || !navigator.xr.isSessionSupported) {
      onXrState?.('unsupported', 'VR 헤드셋 미연결 (360° 화면으로 바로 체험 가능)');
      return false;
    }
    try {
      const ok = await navigator.xr.isSessionSupported('immersive-vr');
      onXrState?.(
        ok ? 'ready' : 'unsupported',
        ok ? 'VR 헤드셋 연결됨 (바로 입장 가능)' : 'VR 헤드셋 미연결 (360° 화면으로 바로 체험 가능)'
      );
      return ok;
    } catch {
      onXrState?.('unsupported', 'VR 헤드셋 미연결 (360° 화면으로 바로 체험 가능)');
      return false;
    }
  }

  async function enterXr() {
    if (!navigator.xr || !navigator.xr.requestSession) {
      onXrState?.('unsupported', '이 브라우저에는 연결된 VR 헤드셋이 없습니다. 360° 화면으로 체험해 주세요.');
      return false;
    }
    if (xrSession) return false;
    try {
      const sess = await navigator.xr.requestSession('immersive-vr', {
        optionalFeatures: ['local-floor', 'bounded-floor']
      });
      xrSession = sess;
      sess.addEventListener('end', () => {
        xrSession = null;
        vrBoardMesh.visible = false;
        onXrState?.('ready', 'VR 종료 (360° 화면으로 복귀)');
      }, { once: true });
      await renderer.xr.setSession(sess);
      vrBoardMesh.visible = true;
      onXrState?.('active', 'VR 몰입 모드 실행 중');
      return true;
    } catch {
      onXrState?.('ready', 'VR 헤드셋을 연결한 뒤 다시 눌러 주세요.');
      return false;
    }
  }

  // Resize handler (with adaptive FOV for portrait phones: CA20)
  function onResize() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    camera.aspect = w / h;
    camera.fov = adaptiveFov();
    camera.updateProjectionMatrix();
    renderer.setSize(w, h, false);
  }
  window.addEventListener('resize', onResize);

  // =========================================================================
  // PUBLIC SCENE CONTROL API
  // =========================================================================
  function setLighting(mode) {
    currentLighting = mode === 'night' ? 'night' : 'day';
    targetNightBlend = currentLighting === 'night' ? 1 : 0;
    if (currentLighting === 'night' && envNight) scene.environment = envNight;
    if (currentLighting === 'day' && envDay) scene.environment = envDay;
  }

  function setTargetProp(propId, beaconLabel = '') {
    activeTargetProp = propId || null;
    if (activeTargetProp && interactiveRoots[activeTargetProp] && beaconLabel) {
      drawBeacon(beaconLabel);
      beaconSprite.visible = true;
    } else {
      beaconSprite.visible = false;
    }
  }

  function triggerBellAnim() {
    bellAnim = 1.0;
  }

  function triggerEncodeAnim() {
    encodeAnim = 1.0;
    keycardMesh.visible = true;
  }

  function hideKeycard() {
    encodeAnim = 0;
    keycardMesh.visible = false;
    keycardMesh.position.z = 0.01;
    encLedMat.color.setHex(0xf4c76b);
  }

  function snapYaw(deltaRad) {
    look.idleDrift = false;
    look.targetYaw += deltaRad;
  }

  function resetView() {
    look.idleDrift = false;
    look.targetYaw = 0;
    look.targetPitch = -0.165;
  }

  function setIdleDrift(enabled) {
    look.idleDrift = Boolean(enabled);
  }

  function setPassportOnTray(visible) {
    passportBook.visible = Boolean(visible);
  }

  // =========================================================================
  // ANIMATION LOOP
  // =========================================================================
  let lastT = performance.now();
  renderer.setAnimationLoop((now) => {
    const dt = Math.min((now - lastT) / 1000, 0.05);
    lastT = now;
    const t = now * 0.001;

    // Gentle title panoramic drift before experience starts
    if (look.idleDrift && !renderer.xr.isPresenting) {
      look.targetYaw = Math.sin(t * 0.16) * 0.32;
      look.targetPitch = -0.09 + Math.sin(t * 0.24) * 0.025;
    }

    // Smooth camera rotation (non-XR mode)
    if (!renderer.xr.isPresenting) {
      look.yaw += (look.targetYaw - look.yaw) * Math.min(1, dt * 8.5);
      look.pitch += (look.targetPitch - look.pitch) * Math.min(1, dt * 8.5);
      camera.rotation.order = 'YXZ';
      camera.rotation.y = look.yaw;
      camera.rotation.x = look.pitch;
    }

    // Day <-> Night lighting & 360° panorama crossfade
    nightBlend += (targetNightBlend - nightBlend) * Math.min(1, dt * 2.4);
    panoNightMat.opacity = nightBlend;
    hemiLight.intensity = 1.05 - nightBlend * 0.36;
    keyLight.intensity = 1.45 - nightBlend * 0.45;
    keyLight.color.setRGB(1.0, 0.91 - nightBlend * 0.10, 0.78 - nightBlend * 0.22);
    lampLight.intensity = 1.15 + nightBlend * 1.15;
    lampShadeMat.emissiveIntensity = 0.65 + nightBlend * 0.85;
    // Match character plane warmth subtly to night lobby tungsten light
    const cTint = 1.0 - nightBlend * 0.10;
    castMatA.color.setRGB(1.0, 1.0 - nightBlend * 0.06, cTint - nightBlend * 0.08);

    // Character walk-in + natural breathing & micro posture sway
    castState.opacity += (castState.targetOpacity - castState.opacity) * Math.min(1, dt * 4.5);
    castState.currentZ += (castState.targetZ - castState.currentZ) * Math.min(1, dt * 3.8);
    castMatA.opacity = castState.opacity;
    castMeshA.visible = castState.opacity > 0.015;
    const walkDist = Math.abs(castState.currentZ - castState.targetZ);
    const walkBob = walkDist > 0.03 ? Math.abs(Math.sin(t * 9.0)) * 0.018 * Math.min(1, walkDist) : 0;
    const breathe = Math.sin(t * 2.0) * 0.0045;
    castMeshA.position.set(
      Math.sin(t * 0.8) * 0.006,
      castState.baseY + walkBob + breathe,
      castState.currentZ
    );
    castMeshA.scale.set(
      castState.scale * (1 + breathe * 0.35),
      castState.scale * (1 + breathe * 0.55),
      1
    );

    // Pulsing desk highlight rings & floating beacon
    for (const [id, ringObj] of Object.entries(haloRings)) {
      const isTarget = id === activeTargetProp;
      const isHover = id === hoveredProp;
      const goalOp = isTarget ? 0.55 + Math.sin(t * 5.0) * 0.30 : (isHover ? 0.48 : 0);
      ringObj.mat.opacity += (goalOp - ringObj.mat.opacity) * Math.min(1, dt * 10);
      const pulse = isTarget ? 1.0 + Math.sin(t * 5.0) * 0.08 : 1.0;
      ringObj.mesh.scale.set(pulse, pulse, 1);
    }

    if (beaconSprite.visible && activeTargetProp && interactiveRoots[activeTargetProp]) {
      const root = interactiveRoots[activeTargetProp];
      const yLift = activeTargetProp === 'pms' ? 0.37 : (activeTargetProp === 'radio' ? 0.29 : 0.17);
      beaconSprite.position.set(
        root.position.x,
        root.position.y + yLift + Math.sin(t * 4.2) * 0.014,
        root.position.z
      );
    }

    // Radio LED blink
    radioLedMat.color.setHex(
      activeTargetProp === 'radio'
        ? (Math.sin(t * 10) > 0 ? 0xffc857 : 0x38d399)
        : 0x38d399
    );

    // Brass bell spring plunger + golden marble ripple
    if (bellAnim > 0) {
      bellAnim = Math.max(0, bellAnim - dt * 2.1);
      const dip = Math.sin(bellAnim * Math.PI) * 0.010;
      bellPlunger.position.y = 0.078 - dip;
      const prog = 1 - bellAnim;
      const s = 1 + prog * 3.0;
      bellRipple.scale.set(s, s, 1);
      rippleMat.opacity = bellAnim * 0.72;
    } else {
      bellPlunger.position.y = 0.078;
      rippleMat.opacity = 0;
    }

    // RFID keycard encoder LED + smooth card ejection animation
    if (encodeAnim > 0) {
      encodeAnim = Math.max(0, encodeAnim - dt * 0.65);
      const prog = 1 - encodeAnim;
      if (prog < 0.45) {
        encLedMat.color.setHex(0x45d6ff);
        keycardMesh.position.z = 0.01;
      } else {
        encLedMat.color.setHex(0x38d399);
        const eject = Math.min(1, (prog - 0.45) / 0.35);
        keycardMesh.position.z = 0.01 + eject * 0.085;
      }
      if (encodeAnim === 0) {
        encLedMat.color.setHex(0xf4c76b);
      }
    } else if (activeTargetProp === 'encoder') {
      encLedMat.color.setHex(Math.sin(t * 6) > 0 ? 0xf4c76b : 0xffebad);
    }

    renderer.render(scene, camera);
  });

  checkXrSupport();

  return {
    setLighting,
    setCharacter,
    setTargetProp,
    drawPmsScreen,
    triggerBellAnim,
    triggerEncodeAnim,
    hideKeycard,
    syncVrBoard,
    snapYaw,
    resetView,
    setIdleDrift,
    setPassportOnTray,
    enterXr,
    checkXrSupport,
    dispose() {
      renderer.setAnimationLoop(null);
      window.removeEventListener('resize', onResize);
      pmrem.dispose();
      renderer.dispose();
    }
  };
}
