import * as THREE from 'three';
import { PointerLockControls } from 'three/addons/controls/PointerLockControls.js';

// --- GAME VARIABLES ---
let camera, scene, renderer, controls;
const objects = [];
let raycaster;

// Movement
let moveForward = false, moveBackward = false, moveLeft = false, moveRight = false;
let isSprinting = false, isCrouching = false;
let canJump = false;

// Physics Constants
const NORMAL_HEIGHT = 16;
const CROUCH_HEIGHT = 9;
const NORMAL_SPEED = 400.0;
const SPRINT_SPEED = 700.0;
const CROUCH_SPEED = 200.0;
const JUMP_FORCE = 250.0;
const GRAVITY = 700.0; // scale up gravity slightly

let prevTime = performance.now();
const velocity = new THREE.Vector3();
const direction = new THREE.Vector3();

// Player State
let health = 100;
let score = 0;
let isGameOver = false;

// UI Elements
const healthEl = document.getElementById('healthValue');
const ammoEl = document.getElementById('ammoValue');
const scoreEl = document.getElementById('scoreValue');
const weaponEl = document.getElementById('weaponName');
const stanceEl = document.getElementById('stanceValue');
const crosshairEl = document.getElementById('crosshair');
const damageOverlay = document.getElementById('damage-overlay');

// Game Entities
const bots = [];
const botHitboxes = []; // Used solely for raycaster precision

// Weapons
const WEAPONS = {
    PISTOL: {
        id: 'PISTOL',
        name: 'Pistolet (PVP 9mm)',
        ammoMax: 12,
        damage: 35,
        fireRate: 250,
        reloadTime: 1000,
        recoilX: 0.03, // Visual sway only
        recoilZ: -1.5,
        scale: { x: 0.8, y: 0.8, z: 0.8 },
        pos: { x: 1.5, y: -2, z: -3.5 },
        adsPos: { x: 0, y: -1.5, z: -3 } // Aim Down Sights (optional future config)
    },
    AK47: {
        id: 'AK47',
        name: 'АК-47 (Assault)',
        ammoMax: 30,
        damage: 40,
        fireRate: 110,
        reloadTime: 2200,
        recoilX: 0.05,
        recoilZ: -2.0,
        scale: { x: 1.2, y: 1.2, z: 1.2 },
        pos: { x: 2.5, y: -2.5, z: -4.5 },
        adsPos: { x: 0, y: -1.8, z: -4 }
    }
};

let currentWeapon = WEAPONS.AK47;
let ammo = currentWeapon.ammoMax;
let isReloading = false;
let lastFireTime = 0;
let isFiring = false;

init();
animate();

function init() {
    // 1. Scene Setup
    scene = new THREE.Scene();
    scene.background = new THREE.Color(0xdce6c9); // Dusty sky
    scene.fog = new THREE.FogExp2(0xcbb990, 0.001); // Dusty sandy fog

    // Lighting (Sunlight style)
    const hemiLight = new THREE.HemisphereLight(0xffffee, 0x887755, 0.6);
    hemiLight.position.set(0, 200, 0);
    scene.add(hemiLight);

    const dirLight = new THREE.DirectionalLight(0xfff7c9, 1.2); // Warm sunlight
    dirLight.position.set(200, 300, 100);
    dirLight.castShadow = true;
    dirLight.shadow.camera.top = 250;
    dirLight.shadow.camera.bottom = -250;
    dirLight.shadow.camera.left = -250;
    dirLight.shadow.camera.right = 250;
    dirLight.shadow.camera.near = 0.1;
    dirLight.shadow.camera.far = 1000;
    dirLight.shadow.mapSize.width = 4096;
    dirLight.shadow.mapSize.height = 4096;
    scene.add(dirLight);

    // 2. Camera Setup
    camera = new THREE.PerspectiveCamera(75, window.innerWidth / window.innerHeight, 0.1, 1500);
    camera.position.y = NORMAL_HEIGHT;

    // 3. Controls Setup
    controls = new PointerLockControls(camera, document.body);

    const blocker = document.getElementById('blocker');
    const menuScreen = document.getElementById('instructions');
    const deathScreen = document.getElementById('deathScreen');
    const playBtn = document.getElementById('playBtn');
    const restartBtn = document.getElementById('restartBtn');

    // UI Setup
    loadHighScore();

    playBtn.addEventListener('click', function () {
        controls.lock();
    });

    restartBtn.addEventListener('click', function () {
        restartGame();
    });

    controls.addEventListener('lock', function () {
        blocker.style.display = 'none';
        menuScreen.style.display = 'none';
        deathScreen.style.display = 'none';
    });

    controls.addEventListener('unlock', function () {
        blocker.style.display = 'flex';
        if (isGameOver) {
            menuScreen.style.display = 'none';
            deathScreen.style.display = 'block';
            document.getElementById('finalScore').innerText = score;
            checkHighScore();
        } else {
            // PAUSE STATE
            menuScreen.style.display = 'block';
            deathScreen.style.display = 'none';
            document.getElementById('menuTitle').innerText = 'PAUSED';
            document.getElementById('currentScoreInfo').style.display = 'block';
            document.getElementById('currentScore').innerText = score;
            document.querySelector('#playBtn .btn-text').innerText = 'DAVOM ETISH';
        }
    });

    scene.add(controls.getObject());

    // Input Listeners
    document.addEventListener('keydown', onKeyDown);
    document.addEventListener('keyup', onKeyUp);
    document.addEventListener('mousedown', (e) => { if (e.button === 0) isFiring = true; });
    document.addEventListener('mouseup', (e) => { if (e.button === 0) isFiring = false; });

    raycaster = new THREE.Raycaster();

    // 4. Environment
    createEnvironment();

    // 5. Player Weapon
    createPlayerWeapon();
    updateHUD();

    // Spawn bots
    for (let i = 0; i < 7; i++) spawnBot();
    setInterval(spawnBot, 5000); // New bot every 5 seconds

    // 6. Renderer
    renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2)); // Limit pixel ratio for performance
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    // renderer.outputEncoding = THREE.sRGBEncoding; // For better colors in newer Three.js versions
    document.body.appendChild(renderer.domElement);

    window.addEventListener('resize', onWindowResize);
}

function onKeyDown(event) {
    if (!controls.isLocked) return;
    switch (event.code) {
        case 'ArrowUp':
        case 'KeyW': moveForward = true; break;
        case 'ArrowLeft':
        case 'KeyA': moveLeft = true; break;
        case 'ArrowDown':
        case 'KeyS': moveBackward = true; break;
        case 'ArrowRight':
        case 'KeyD': moveRight = true; break;
        case 'ShiftLeft':
        case 'ShiftRight': isSprinting = true; updateStanceUI(); break;
        case 'ControlLeft':
        case 'KeyC': isCrouching = true; isSprinting = false; updateStanceUI(); break;
        case 'Space':
            if (canJump && !isCrouching) velocity.y += JUMP_FORCE;
            canJump = false;
            break;
        case 'KeyR': reloadWeapon(); break;
        case 'Digit1': switchWeapon(WEAPONS.PISTOL); break;
        case 'Digit2': switchWeapon(WEAPONS.AK47); break;
    }
}

function onKeyUp(event) {
    switch (event.code) {
        case 'ArrowUp':
        case 'KeyW': moveForward = false; break;
        case 'ArrowLeft':
        case 'KeyA': moveLeft = false; break;
        case 'ArrowDown':
        case 'KeyS': moveBackward = false; break;
        case 'ArrowRight':
        case 'KeyD': moveRight = false; break;
        case 'ShiftLeft':
        case 'ShiftRight': isSprinting = false; updateStanceUI(); break;
        case 'ControlLeft':
        case 'KeyC': isCrouching = false; updateStanceUI(); break;
    }
}

function createEnvironment() {
    // Floor - higher resolution concrete texture
    const floorGeo = new THREE.PlaneGeometry(2000, 2000, 50, 50);
    floorGeo.rotateX(-Math.PI / 2);

    const floorTex = createProceduralTexture('concrete');
    const floorMat = new THREE.MeshStandardMaterial({
        map: floorTex,
        roughness: 0.9,
        metalness: 0.0,
        color: 0x888888
    });

    const floor = new THREE.Mesh(floorGeo, floorMat);
    floor.receiveShadow = true;
    scene.add(floor);

    // Surrounding High Walls
    const wallTex = createProceduralTexture('brick');
    const wallMat = new THREE.MeshStandardMaterial({ map: wallTex, roughness: 1.0 });

    const wallThickness = 20;
    const wallHeight = 60;
    const arenaSize = 1000;

    const walls = [
        { x: 0, z: -arenaSize / 2, w: arenaSize, d: wallThickness },
        { x: 0, z: arenaSize / 2, w: arenaSize, d: wallThickness },
        { x: -arenaSize / 2, z: 0, w: wallThickness, d: arenaSize },
        { x: arenaSize / 2, z: 0, w: wallThickness, d: arenaSize },
    ];

    walls.forEach(w => {
        const mesh = new THREE.Mesh(new THREE.BoxGeometry(w.w, wallHeight, w.d), wallMat);
        mesh.position.set(w.x, wallHeight / 2, w.z);
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        scene.add(mesh);
        objects.push(mesh); // Add to raycast obstacles
    });

    // Inner obstacles (Containers & Blocks)
    const boxMat = new THREE.MeshStandardMaterial({ map: createProceduralTexture('crate'), roughness: 0.8 });
    const metalMat = new THREE.MeshStandardMaterial({ map: createProceduralTexture('metal'), roughness: 0.4, metalness: 0.6 });

    for (let i = 0; i < 60; i++) {
        const isMetal = Math.random() > 0.6;
        const w = (Math.random() * 2 + 1) * 20;
        const h = (Math.random() * 2 + 1) * 15;
        const d = (Math.random() * 2 + 1) * 20;

        const box = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), isMetal ? metalMat : boxMat);
        box.position.x = (Math.random() - 0.5) * 800;
        box.position.z = (Math.random() - 0.5) * 800;
        box.position.y = h / 2;

        // Don't spawn strictly on (0,0) (player spawn)
        if (Math.abs(box.position.x) < 50 && Math.abs(box.position.z) < 50) continue;

        box.castShadow = true;
        box.receiveShadow = true;
        scene.add(box);
        objects.push(box);
    }
}

// Custom Procedural Textures to look better than basic colors
function createProceduralTexture(type) {
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 512;
    const ctx = canvas.getContext('2d');

    if (type === 'concrete') {
        // Sand/Dirt ground
        ctx.fillStyle = '#cbb78d'; ctx.fillRect(0, 0, 512, 512);
        for (let i = 0; i < 15000; i++) {
            ctx.fillStyle = 'rgba(100, 80, 50, ' + Math.random() * 0.15 + ')';
            ctx.fillRect(Math.random() * 512, Math.random() * 512, 2 + (Math.random() * 3), 2 + (Math.random() * 3));
            if (Math.random() > 0.9) {
                ctx.fillStyle = 'rgba(255, 240, 200, 0.1)';
                ctx.fillRect(Math.random() * 512, Math.random() * 512, 3, 3);
            }
        }
    } else if (type === 'brick') {
        // Dusty plaster wall with bottom grit
        ctx.fillStyle = '#dfd8b4'; ctx.fillRect(0, 0, 512, 512);

        ctx.fillStyle = 'rgba(0,0,0,0.05)';
        for (let i = 0; i < 5000; i++) {
            ctx.fillRect(Math.random() * 512, Math.random() * 512, 3, 3);
        }

        // Dirt gradient at the bottom
        const grad = ctx.createLinearGradient(0, 400, 0, 512);
        grad.addColorStop(0, 'rgba(120, 100, 70, 0)');
        grad.addColorStop(1, 'rgba(120, 100, 70, 0.6)');
        ctx.fillStyle = grad;
        ctx.fillRect(0, 400, 512, 112);

        // Dark top trim
        ctx.fillStyle = 'rgba(0,0,0,0.2)';
        ctx.fillRect(0, 0, 512, 20);

    } else if (type === 'crate') {
        // Old middle-eastern style wood crate
        ctx.fillStyle = '#a68c66'; ctx.fillRect(0, 0, 512, 512);
        ctx.strokeStyle = '#5a4630'; ctx.lineWidth = 14;
        ctx.strokeRect(0, 0, 512, 512);
        ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(512, 512); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(512, 0); ctx.lineTo(0, 512); ctx.stroke();

        // Wood grain
        ctx.fillStyle = 'rgba(60,40,20,0.1)';
        for (let i = 0; i < 150; i++) ctx.fillRect(0, Math.random() * 512, 512, 2);
    } else if (type === 'metal') {
        // Rusted iron doors
        ctx.fillStyle = '#445555'; ctx.fillRect(0, 0, 512, 512);
        ctx.strokeStyle = '#223333'; ctx.lineWidth = 6;
        for (let x = 0; x < 512; x += 128) {
            ctx.strokeRect(x, 0, 128, 512);
        }
        // Rust spots
        ctx.fillStyle = 'rgba(100, 40, 10, 0.4)';
        for (let i = 0; i < 300; i++) {
            ctx.beginPath();
            ctx.arc(Math.random() * 512, Math.random() * 512, Math.random() * 15 + 5, 0, Math.PI * 2);
            ctx.fill();
        }
    }

    const texture = new THREE.CanvasTexture(canvas);
    texture.wrapS = THREE.RepeatWrapping;
    texture.wrapT = THREE.RepeatWrapping;
    // Repeat to avoid blurriness on huge planes
    if (type === 'concrete') texture.repeat.set(40, 40);
    else if (type === 'brick') texture.repeat.set(5, 1);

    return texture;
}

// ---------------- WEAPONS & PLAYER ----------------

function createPlayerWeapon() {
    if (window.weaponGroup) camera.remove(window.weaponGroup);
    const wg = new THREE.Group();

    // Better Materials based on image
    const darkMetal = new THREE.MeshStandardMaterial({ color: 0x2b2b32, metalness: 0.8, roughness: 0.4 });
    const woodMat = new THREE.MeshStandardMaterial({ color: 0x6e3c15, roughness: 0.7 });
    const blackGrip = new THREE.MeshStandardMaterial({ color: 0x111111, roughness: 0.9 });
    const skinMat = new THREE.MeshStandardMaterial({ color: 0xdeb887, roughness: 0.6 });
    const gloveMat = new THREE.MeshStandardMaterial({ color: 0x334433, roughness: 0.9 });

    if (currentWeapon.id === 'AK47') {
        // Barrel
        const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 12, 8), darkMetal);
        barrel.rotation.x = Math.PI / 2; barrel.position.set(0, 0.5, -5); wg.add(barrel);

        // Gas Tube
        const gasTube = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, 5, 8), darkMetal);
        gasTube.rotation.x = Math.PI / 2; gasTube.position.set(0, 0.9, -3.5); wg.add(gasTube);

        // Receiver Body (Ribbed detailed look)
        const body = new THREE.Mesh(new THREE.BoxGeometry(0.9, 1.8, 6.5), darkMetal);
        body.position.set(0, 0, 1.5); wg.add(body);

        // Front Sight
        const frontSight = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.7, 0.3), darkMetal);
        frontSight.position.set(0, 0.9, -9); wg.add(frontSight);

        // Bipod folded underneath (like in screenshot)
        const bipod = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 3, 6), darkMetal);
        bipod.rotation.x = Math.PI / 2; bipod.position.set(-0.3, 0.2, -6); wg.add(bipod);
        const bipod2 = bipod.clone();
        bipod2.position.set(0.3, 0.2, -6); wg.add(bipod2);

        // Handguard (wood)
        const handguard = new THREE.Mesh(new THREE.BoxGeometry(1.2, 1.2, 4), woodMat);
        handguard.position.set(0, 0.3, -2); wg.add(handguard);

        // Stock (wood)
        const stock = new THREE.Mesh(new THREE.BoxGeometry(0.8, 1.6, 6), woodMat);
        stock.position.set(0, -0.6, 7.5);
        stock.rotation.x = 0.15; wg.add(stock);

        // Magazine (curved approximation)
        const mag = new THREE.Mesh(new THREE.BoxGeometry(0.8, 3.5, 1.8), darkMetal);
        mag.position.set(0, -1.8, 0.5); mag.rotation.x = 0.3; wg.add(mag);

        // Pistol grip
        const grip = new THREE.Mesh(new THREE.BoxGeometry(0.7, 2, 1.2), woodMat);
        grip.position.set(0, -1.6, 4.2); grip.rotation.x = -0.25; wg.add(grip);

        // Player Left Hand holding handguard
        const lHand = new THREE.Mesh(new THREE.BoxGeometry(1.5, 1.5, 2.5), gloveMat);
        lHand.position.set(-0.8, -0.2, -2);
        lHand.rotation.z = -Math.PI / 6;
        wg.add(lHand);
        // Player Right Hand holding grip
        const rHand = new THREE.Mesh(new THREE.BoxGeometry(1.8, 1.8, 2), gloveMat);
        rHand.position.set(0.5, -1.4, 4.5);
        wg.add(rHand);

    }
    else if (currentWeapon.id === 'PISTOL') {
        const greyMetal = new THREE.MeshStandardMaterial({ color: 0x555555, metalness: 0.9, roughness: 0.4 });
        const slide = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.8, 4), greyMetal);
        slide.position.set(0, 0.8, 0); wg.add(slide);

        const body = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.4, 4), darkMetal);
        body.position.set(0, 0.2, 0); wg.add(body);

        const grip = new THREE.Mesh(new THREE.BoxGeometry(0.6, 2.5, 1.2), blackGrip);
        grip.position.set(0, -1, 1); grip.rotation.x = -0.15; wg.add(grip);

        // Right hand
        const rHand = new THREE.Mesh(new THREE.BoxGeometry(1.5, 2, 2), gloveMat);
        rHand.position.set(0, -1, 1.2);
        wg.add(rHand);
    }

    wg.position.set(currentWeapon.pos.x, currentWeapon.pos.y, currentWeapon.pos.z);
    wg.scale.set(currentWeapon.scale.x, currentWeapon.scale.y, currentWeapon.scale.z);

    camera.add(wg);
    window.weaponGroup = wg;
    updateHUD();
}

function switchWeapon(newWeapon) {
    if (isReloading || currentWeapon.id === newWeapon.id) return;

    // Quick switch animation (hide down, show up)
    window.weaponGroup.position.y -= 2;

    setTimeout(() => {
        currentWeapon = newWeapon;
        ammo = currentWeapon.ammoMax;
        isFiring = false;
        createPlayerWeapon();
    }, 150);
}

function updateStanceUI() {
    if (isSprinting && !isCrouching) {
        stanceEl.innerText = "🏃 Yugurish";
        stanceEl.style.color = "#44ff44";
    } else if (isCrouching) {
        stanceEl.innerText = "🧎 O'tirish";
        stanceEl.style.color = "#ffaa44";
    } else {
        stanceEl.innerText = "🚶 Yurish";
        stanceEl.style.color = "#ffffff";
    }
}

function updateHUD() {
    healthEl.innerText = Math.floor(health);
    ammoEl.innerText = ammo;
    scoreEl.innerText = score;
    weaponEl.innerText = currentWeapon.name;
}

function reloadWeapon() {
    if (isReloading || ammo === currentWeapon.ammoMax) return;
    isReloading = true;
    ammoEl.innerText = "Re...";

    // Reload animation sequence
    let startY = window.weaponGroup.position.y;
    let startRotX = window.weaponGroup.rotation.x;

    // Drop down slightly
    window.weaponGroup.position.y = startY - 1;
    window.weaponGroup.rotation.x = startRotX - 0.5;

    setTimeout(() => {
        if (isGameOver) return;
        ammo = currentWeapon.ammoMax;
        updateHUD();
        // Bring back up
        window.weaponGroup.position.y = startY;
        window.weaponGroup.rotation.x = startRotX;
        isReloading = false;
    }, currentWeapon.reloadTime);
}

// ---------------- BOTS ----------------

// Better Scaled Humanoid Bot
// Player eye is at 16, so head should be around 14-18
function createHumanoidBot() {
    const group = new THREE.Group();

    // Uniforms and skin for Terrorist style (Balaclava, Blue/Orange shirt, Grey camo pants)
    const skinMat = new THREE.MeshStandardMaterial({ color: 0xc89f7b, roughness: 0.6 }); // Face cutout
    const maskMat = new THREE.MeshStandardMaterial({ color: 0x151515, roughness: 0.9 }); // Balaclava
    const shirtMat = new THREE.MeshStandardMaterial({ color: 0x3d6896, roughness: 0.9 }); // Blueish shirt
    const sleeveMat = new THREE.MeshStandardMaterial({ color: 0xd97534, roughness: 0.9 }); // Orange accented sleeves
    const pantsMat = new THREE.MeshStandardMaterial({ color: 0x666666, roughness: 0.9 }); // Dark grey / camo pants
    const vestMat = new THREE.MeshStandardMaterial({ color: 0x222222, roughness: 0.8 }); // Black vest
    const gloveMat = new THREE.MeshStandardMaterial({ color: 0x111111, roughness: 0.9 }); // Gloves

    // Proportions relative to 10 units = 1 meter
    // Legs (height 8)
    const legGeo = new THREE.BoxGeometry(2, 8, 2);
    const rLeg = new THREE.Mesh(legGeo, pantsMat);
    rLeg.position.set(-1.5, 4, 0); group.add(rLeg);

    const lLeg = new THREE.Mesh(legGeo, pantsMat);
    lLeg.position.set(1.5, 4, 0); group.add(lLeg);

    // Torso (height 6.5)
    const torso = new THREE.Mesh(new THREE.BoxGeometry(5.5, 6.5, 3), shirtMat);
    torso.position.set(0, 11.25, 0); group.add(torso);

    // Black tactical vest (slightly larger around torso)
    const vest = new THREE.Mesh(new THREE.BoxGeometry(5.8, 5, 3.3), vestMat);
    vest.position.set(0, 11.5, 0); group.add(vest);

    // Shirt collar/shoulders visible above vest
    const collar = new THREE.Mesh(new THREE.BoxGeometry(5.2, 1, 2.8), sleeveMat);
    collar.position.set(0, 14, 0); group.add(collar);

    // Arms
    const armGeo = new THREE.BoxGeometry(1.8, 6.5, 1.8);
    const rArm = new THREE.Mesh(armGeo, sleeveMat);
    rArm.position.set(-3.7, 11.25, 0); group.add(rArm);

    const lArmGrp = new THREE.Group();
    lArmGrp.position.set(3.7, 13.5, 0); // Shoulder joint
    const lArmMesh = new THREE.Mesh(armGeo, sleeveMat);
    lArmMesh.position.set(0, -2.25, 0); // Offset to joint
    lArmGrp.add(lArmMesh);

    // Pose left arm to hold gun
    lArmGrp.rotation.x = Math.PI / 2.2;
    lArmGrp.rotation.z = -0.2;
    // Add Glove
    const lGlove = new THREE.Mesh(new THREE.BoxGeometry(1.9, 1.5, 1.9), gloveMat);
    lGlove.position.set(0, -5, 0);
    lArmGrp.add(lGlove);

    group.add(lArmGrp);

    // Head (Balaclava + Skin cutout)
    const headGrp = new THREE.Group();
    headGrp.position.set(0, 16, 0);
    const head = new THREE.Mesh(new THREE.BoxGeometry(2.8, 3.2, 2.8), maskMat);
    headGrp.add(head);
    // Face cutout
    const faceShape = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.8, 0.2), skinMat);
    faceShape.position.set(0, 0.4, 1.35); // Front of face
    headGrp.add(faceShape);
    group.add(headGrp);

    // Bot Gun (AK-47 approximation)
    const botGunGrp = new THREE.Group();
    botGunGrp.position.set(3, 13, -3);

    const gunBody = new THREE.Mesh(new THREE.BoxGeometry(0.8, 1.5, 7), new THREE.MeshStandardMaterial({ color: 0x222222 }));
    botGunGrp.add(gunBody);

    const gunWood = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 3), new THREE.MeshStandardMaterial({ color: 0x6e3c15 }));
    gunWood.position.set(0, 0, -1);
    botGunGrp.add(gunWood);

    group.add(botGunGrp);

    group.traverse(c => { if (c.isMesh) { c.castShadow = true; c.receiveShadow = true; } });

    return { group, lLeg, rLeg, lArmGrp, botGun: botGunGrp };
}

function spawnBot() {
    if (bots.length > 12 || isGameOver) return;

    const botData = createHumanoidBot();
    const botGrp = botData.group;

    const angle = Math.random() * Math.PI * 2;
    const radius = 250 + Math.random() * 100;
    botGrp.position.x = Math.cos(angle) * radius;
    botGrp.position.z = Math.sin(angle) * radius;
    botGrp.position.y = 0; // Stand on floor at Y=0

    botGrp.botData = botData;
    botGrp.health = 100;
    botGrp.lastShotTime = 0;

    // Scaled Hitbox (approx 6x17x4) representing exact bot height bounds
    const hitbox = new THREE.Mesh(new THREE.BoxGeometry(6, 17, 4), new THREE.MeshBasicMaterial({ visible: false }));
    hitbox.position.y = 8.5; // Center of 17 height
    botGrp.add(hitbox);
    botGrp.hitbox = hitbox;

    scene.add(botGrp);
    bots.push(botGrp);
    botHitboxes.push(hitbox); // Fast access for raycaster
}

// ---------------- GAME LOGIC ----------------

function handleShooting(time) {
    if (!controls.isLocked || isGameOver || isReloading) {
        crosshairEl.classList.remove('firing');
        return;
    }

    if (!isFiring) {
        crosshairEl.classList.remove('firing');
        return;
    }

    if (time - lastFireTime < currentWeapon.fireRate) return;

    if (ammo <= 0) {
        crosshairEl.classList.remove('firing');
        reloadWeapon();
        return;
    }

    lastFireTime = time;
    ammo--;
    updateHUD();

    // Crosshair visual effect
    crosshairEl.classList.add('firing');
    setTimeout(() => { crosshairEl.classList.remove('firing'); }, 50);

    // Visual Recoil (Model only, no camera tilt to avoid bug)
    window.weaponGroup.position.z += currentWeapon.recoilZ;
    window.weaponGroup.rotation.x += currentWeapon.recoilX;

    // Smoothly restore position happens in the animate() weapon sway section

    // Raycast strictly against bot hitboxes + walls for optimal performance
    raycaster.setFromCamera(new THREE.Vector2(0, 0), camera);
    const hitTargets = [...objects, ...botHitboxes];
    const intersects = raycaster.intersectObjects(hitTargets, false);

    let hitPoint = null;
    if (intersects.length > 0) {
        hitPoint = intersects[0].point;
        let hitObj = intersects[0].object;

        let hitBotGrp = null;
        bots.forEach(b => { if (b.hitbox === hitObj) hitBotGrp = b; });

        if (hitBotGrp) {
            // Flash red
            hitBotGrp.children.forEach(c => {
                if (c.isMesh && c.material && c.material.color && c !== hitBotGrp.hitbox) {
                    const orig = c.material.color.getHex();
                    c.material.color.setHex(0xff2222);
                    setTimeout(() => { if (c && c.material) c.material.color.setHex(orig); }, 100);
                }
            });

            // Damage calculation based on where hit (pseudo headshot logic via Y pos)
            let dmg = currentWeapon.damage;
            if (hitPoint.y > hitBotGrp.position.y + 14) dmg *= 2; // Headshot

            hitBotGrp.health -= dmg;

            if (hitBotGrp.health <= 0) {
                scene.remove(hitBotGrp);
                botHitboxes.splice(botHitboxes.indexOf(hitBotGrp.hitbox), 1);
                bots.splice(bots.indexOf(hitBotGrp), 1);
                score++;
                health = Math.min(100, health + 5); // Small heal
                updateHUD();
            }
        }
    } else {
        hitPoint = raycaster.ray.at(200, new THREE.Vector3());
    }

    drawTracer(hitPoint, new THREE.Vector3(1, -1, -3).applyMatrix4(camera.matrixWorld), 0xffffcc);

    if (currentWeapon.id === 'PISTOL') isFiring = false; // Semi-auto constraint
}

function botShoot(bot, playerPos, time) {
    if (time - bot.lastShotTime > 1200) { // Time between bursts
        bot.lastShotTime = time;

        // Ensure line of sight
        const headPos = bot.position.clone().add(new THREE.Vector3(0, 16, 0));
        const dir = new THREE.Vector3().subVectors(playerPos, headPos).normalize();

        raycaster.set(headPos, dir);
        const intersects = raycaster.intersectObjects(objects, false);

        // If it hits a wall before hitting player distance
        if (intersects.length > 0 && intersects[0].distance < headPos.distanceTo(playerPos) - 5) {
            return; // Wall in the way
        }

        // Add muzzle flash effect to bot gun (it's a group now, so iterate)
        if (bot.botData.botGun.isGroup) {
            bot.botData.botGun.children.forEach(child => {
                if (child.isMesh) {
                    const originalColor = child.material.color.getHex();
                    child.material.color.setHex(0xffffaa);
                    setTimeout(() => {
                        if (child && child.material) child.material.color.setHex(originalColor);
                    }, 50);
                }
            });
        } else {
            bot.botData.botGun.material.color.setHex(0xffffaa);
            setTimeout(() => { bot.botData.botGun.material.color.setHex(0x111111); }, 50);
        }

        // Accuracy check (50% hit chance scaling with distance)
        const distToPlayer = headPos.distanceTo(playerPos);
        const hitChance = Math.max(0.1, 0.7 - (distToPlayer / 400));

        if (Math.random() < hitChance) {
            health -= 12; // Damage taken
            damageOverlay.classList.add('damage-active');
            setTimeout(() => { damageOverlay.classList.remove('damage-active'); }, 150);
            updateHUD();

            // Render tracer to player
            const offset = new THREE.Vector3((Math.random() - 0.5) * 2, (Math.random() - 0.5) * 2, (Math.random() - 0.5) * 2);
            drawTracer(playerPos.clone().add(offset), headPos, 0xffaa44);

            if (health <= 0) {
                isGameOver = true;
                controls.unlock();
            }
        } else {
            // Render miss tracer
            const missPos = playerPos.clone().add(new THREE.Vector3((Math.random() - 0.5) * 15, (Math.random() - 0.5) * 15, (Math.random() - 0.5) * 15));
            drawTracer(missPos, headPos, 0xffaa44);
        }
    }
}

function drawTracer(endPoint, startVec, colorHex) {
    const material = new THREE.LineBasicMaterial({ color: colorHex, linewidth: 2 });
    const points = [startVec, endPoint];
    const geometry = new THREE.BufferGeometry().setFromPoints(points);
    const line = new THREE.Line(geometry, material);
    scene.add(line);
    setTimeout(() => scene.remove(line), 40); // Flash very quickly
}

function onWindowResize() {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
}

function restartGame() {
    health = 100;
    score = 0;
    isGameOver = false;
    isReloading = false;
    switchWeapon(WEAPONS.AK47);
    updateHUD();

    damageOverlay.classList.remove('damage-active');

    bots.forEach(b => { scene.remove(b); });
    bots.length = 0;
    botHitboxes.length = 0;

    controls.getObject().position.set(0, NORMAL_HEIGHT, 0);
    velocity.set(0, 0, 0);
    camera.rotation.set(0, 0, 0); // Explicitly reset any bad tilt

    for (let i = 0; i < 7; i++) spawnBot();
    controls.lock();
}

function animate() {
    requestAnimationFrame(animate);

    const time = performance.now();
    const delta = Math.min((time - prevTime) / 1000, 0.1);

    if (controls.isLocked === true && !isGameOver) {

        handleShooting(time);

        // Physics logic
        velocity.x -= velocity.x * 10.0 * delta;
        velocity.z -= velocity.z * 10.0 * delta;
        velocity.y -= GRAVITY * delta;

        direction.z = Number(moveForward) - Number(moveBackward);
        direction.x = Number(moveRight) - Number(moveLeft);
        direction.normalize();

        // Adjust speed based on stance
        let activeSpeed = NORMAL_SPEED;
        if (isSprinting && moveForward) activeSpeed = SPRINT_SPEED;
        else if (isCrouching) activeSpeed = CROUCH_SPEED;

        if (moveForward || moveBackward) velocity.z -= direction.z * activeSpeed * delta;
        if (moveLeft || moveRight) velocity.x -= direction.x * activeSpeed * delta;

        // Apply Movement
        controls.moveRight(-velocity.x * delta);
        controls.moveForward(-velocity.z * delta);
        controls.getObject().position.y += (velocity.y * delta);

        // Stance (Crouch / Stand transitions)
        const targetHeight = isCrouching ? CROUCH_HEIGHT : NORMAL_HEIGHT;

        // Floor Collision
        if (controls.getObject().position.y < targetHeight) {
            velocity.y = 0;
            controls.getObject().position.y = targetHeight;
            canJump = true;
        } else if (controls.getObject().position.y > targetHeight && canJump) {
            // Smoothly go down if uncrouching to standing on floor
            if (velocity.y === 0) {
                controls.getObject().position.y -= 25 * delta;
            }
        }

        const pos = controls.getObject().position;

        // Simple Arena Bounds Constraint
        const limit = 480;
        if (pos.x > limit) pos.x = limit;
        if (pos.x < -limit) pos.x = -limit;
        if (pos.z > limit) pos.z = limit;
        if (pos.z < -limit) pos.z = -limit;

        // Player vs Obstacles simple radius collision
        // Use a 3 unit radius for player cylinder
        objects.forEach(obj => {
            if (obj.geometry.type === "BoxGeometry") {
                const bw = obj.geometry.parameters.width / 2;
                const bd = obj.geometry.parameters.depth / 2;

                // Extremely simple AABB push out approximation
                // For a more robust physics, we'd use bounding boxes properly.
                // Assuming objects are properly sized and positioned at y=height/2
                if (Math.abs(pos.x - obj.position.x) < bw + 3 && Math.abs(pos.z - obj.position.z) < bd + 3) {
                    // Check if player is NOT above the box
                    if (pos.y - targetHeight < obj.geometry.parameters.height) {
                        const dx = pos.x - obj.position.x;
                        const dz = pos.z - obj.position.z;
                        if (Math.abs(dx) > Math.abs(dz)) {
                            pos.x = obj.position.x + Math.sign(dx) * (bw + 3);
                        } else {
                            pos.z = obj.position.z + Math.sign(dz) * (bd + 3);
                        }
                        // cancel velocity in that direction
                        velocity.x *= 0.1; velocity.z *= 0.1;
                    }
                }
            }
        });

        // Weapon Sway and Bobbing recovery
        if (!isReloading && window.weaponGroup) {
            const speed = Math.sqrt(velocity.x ** 2 + velocity.z ** 2);
            let targetY = currentWeapon.pos.y;
            let targetX = currentWeapon.pos.x;
            let targetRotX = 0;

            if (speed > 5) { // Bobbing while moving
                const freq = isSprinting ? 0.02 : 0.012;
                const amp = isSprinting ? 0.15 : 0.05;
                targetY += Math.sin(time * freq) * amp;
                targetX += Math.cos(time * (freq / 2)) * amp;
            }

            // Lerp back to target visually (smooth out recoil and bobbing)
            window.weaponGroup.position.y = THREE.MathUtils.lerp(window.weaponGroup.position.y, targetY, 0.1);
            window.weaponGroup.position.x = THREE.MathUtils.lerp(window.weaponGroup.position.x, targetX, 0.1);
            window.weaponGroup.position.z = THREE.MathUtils.lerp(window.weaponGroup.position.z, currentWeapon.pos.z, 0.1);
            window.weaponGroup.rotation.x = THREE.MathUtils.lerp(window.weaponGroup.rotation.x, targetRotX, 0.1);
        }

        // Update Bots Logic
        bots.forEach(bot => {
            const dx = pos.x - bot.position.x;
            const dz = pos.z - bot.position.z;
            const dist = Math.sqrt(dx * dx + dz * dz);

            // Face player
            bot.lookAt(pos.x, bot.position.y, pos.z);

            if (dist > 40) {
                // Move towards player
                const moveSpeed = Math.min(50, 20 + (score * 1.2)); // progressively gets harder
                bot.position.x += (dx / dist) * moveSpeed * delta;
                bot.position.z += (dz / dist) * moveSpeed * delta;

                // Animate Legs walking
                const walkSpeed = time * 0.015;
                bot.botData.lLeg.position.z = Math.sin(walkSpeed) * 1.5;
                bot.botData.rLeg.position.z = -Math.sin(walkSpeed) * 1.5;
                bot.botData.lArmGrp.rotation.x = Math.PI / 2.2 + Math.sin(walkSpeed) * 0.1;

            } else {
                // Stop moving if very close
                bot.botData.lLeg.position.z = 0;
                bot.botData.rLeg.position.z = 0;
            }

            // Shoot if within decent sight range
            if (dist < 350) {
                botShoot(bot, pos, time);
            }
        });
    }

    prevTime = time;
    renderer.render(scene, camera);
}

// --- SCORE SYSTEM ---
function loadHighScore() {
    let saved = localStorage.getItem('neonStrikeHighScore');
    if (saved) {
        document.getElementById('highScoreMain').innerText = saved;
    }
}

function checkHighScore() {
    let saved = parseInt(localStorage.getItem('neonStrikeHighScore')) || 0;
    const alertEl = document.getElementById('newRecordAlert');

    if (score > saved) {
        localStorage.setItem('neonStrikeHighScore', score);
        document.getElementById('highScoreMain').innerText = score;
        alertEl.style.display = 'block';
    } else {
        alertEl.style.display = 'none';
    }
}
