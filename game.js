const canvas = document.getElementById('gameCanvas');
const ctx = canvas.getContext('2d');
const overlay = document.getElementById('overlay');
const startBtn = document.getElementById('start-btn');
const hpEl = document.getElementById('hp');
const ammoEl = document.getElementById('ammo');
const killsEl = document.getElementById('kills');
const botsLeftEl = document.getElementById('bots-left');
const reloadMsg = document.getElementById('reload-msg');

const SCREEN_WIDTH = 640;
const SCREEN_HEIGHT = 360;
canvas.width = SCREEN_WIDTH;
canvas.height = SCREEN_HEIGHT;

const RAW_MAP = [
    "1111111111111111",
    "1000000000000001",
    "1022000000330001",
    "1020000000030001",
    "1000001110000001",
    "1000001000000001",
    "1000000000022001",
    "1030000000020001",
    "1033000010000001",
    "1000000010000301",
    "1000000000000001",
    "1111111111111111"
];

const MAP = RAW_MAP.map(row => row.split('').map(Number));
const MAP_H = 12;
const MAP_W = 16;

const WEAPONS = {
    pistol: { name: 'PISTOL', magSize: 12, reloadTime: 1.1, recoil: 15, pellets: 1, spread: 0.04, damage: 35, color: '#555' },
    shotgun: { name: 'SHOTGUN', magSize: 6, reloadTime: 1.5, recoil: 28, pellets: 6, spread: 0.16, damage: 22, color: '#3b2b20' }
};

const FOV = Math.PI / 3;
const HALF_FOV = FOV / 2;
const NUM_RAYS = SCREEN_WIDTH;

// Генерация пиксельных спрайтов гуманоидных ботов (2 кадра шага + кадр урона)
function createBotSprite(frame, isHurt) {
    const c = document.createElement('canvas');
    c.width = 24;
    c.height = 48;
    const g = c.getContext('2d');

    const armorDark = isHurt ? '#ffffff' : '#6e1919';
    const armorMain = isHurt ? '#ffffff' : '#b82525';
    const armorLight = isHurt ? '#ffffff' : '#df4b4b';
    const pants = isHurt ? '#ffffff' : '#262930';
    const boots = isHurt ? '#ffffff' : '#121316';
    const skin = isHurt ? '#ffffff' : '#d4a373';
    const visor = isHurt ? '#ff4444' : '#00e5ff';
    const gun = isHurt ? '#ffffff' : '#1c1c1c';

    // Шлем и голова
    g.fillStyle = armorDark;
    g.fillRect(8, 2, 8, 8);
    g.fillStyle = armorMain;
    g.fillRect(9, 2, 6, 3);
    // Визор
    g.fillStyle = visor;
    g.fillRect(9, 5, 6, 2);
    // Подбородок
    g.fillStyle = skin;
    g.fillRect(10, 8, 4, 2);

    // Шея и плечи / бронежилет
    g.fillStyle = armorDark;
    g.fillRect(5, 11, 14, 15);
    g.fillStyle = armorMain;
    g.fillRect(7, 11, 10, 13);
    g.fillStyle = armorLight;
    g.fillRect(8, 12, 8, 4);
    // Ремень
    g.fillStyle = boots;
    g.fillRect(7, 24, 10, 2);

    // Руки
    g.fillStyle = armorMain;
    g.fillRect(4, 12, 3, 9);
    g.fillRect(17, 12, 3, 9);
    g.fillStyle = skin;
    g.fillRect(4, 21, 3, 2);
    g.fillRect(15, 19, 3, 2);

    // Оружие в руках
    g.fillStyle = gun;
    g.fillRect(11, 17, 9, 3);
    g.fillRect(13, 20, 2, 3);

    // Ноги с анимацией шага
    const leftLegY = frame === 1 ? 26 : 27;
    const rightLegY = frame === 2 ? 26 : 27;
    const leftH = frame === 1 ? 15 : 16;
    const rightH = frame === 2 ? 15 : 16;

    g.fillStyle = pants;
    g.fillRect(7, leftLegY, 4, leftH);
    g.fillRect(13, rightLegY, 4, rightH);

    // Ботинки
    g.fillStyle = boots;
    g.fillRect(6, leftLegY + leftH, 5, 4);
    g.fillRect(13, rightLegY + rightH, 5, 4);

    return c;
}

const BOT_SPRITES = {
    walk1: createBotSprite(1, false),
    walk2: createBotSprite(2, false),
    hurt: createBotSprite(0, true)
};

let audioCtx = null;
function playSound(type) {
    try {
        if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
        if (audioCtx.state === 'suspended') audioCtx.resume();
        const now = audioCtx.currentTime;

        if (type === 'pistol' || type === 'shotgun') {
            const dur = type === 'shotgun' ? 0.25 : 0.12;
            const bufferSize = Math.floor(audioCtx.sampleRate * dur);
            const buffer = audioCtx.createBuffer(1, bufferSize, audioCtx.sampleRate);
            const data = buffer.getChannelData(0);
            for (let i = 0; i < bufferSize; i++) data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (bufferSize * 0.3));

            const noise = audioCtx.createBufferSource();
            noise.buffer = buffer;

            const filter = audioCtx.createBiquadFilter();
            filter.type = 'lowpass';
            filter.frequency.setValueAtTime(type === 'shotgun' ? 900 : 1600, now);
            filter.frequency.exponentialRampToValueAtTime(100, now + 0.15);

            const gain = audioCtx.createGain();
            gain.gain.setValueAtTime(type === 'shotgun' ? 0.5 : 0.3, now);
            gain.gain.exponentialRampToValueAtTime(0.01, now + dur);

            noise.connect(filter);
            filter.connect(gain);
            gain.connect(audioCtx.destination);
            noise.start(now);
        } else if (type === 'reload') {
            const osc = audioCtx.createOscillator();
            const gain = audioCtx.createGain();
            osc.type = 'triangle';
            osc.frequency.setValueAtTime(320, now);
            osc.frequency.setValueAtTime(520, now + 0.1);
            gain.gain.setValueAtTime(0.15, now);
            gain.gain.exponentialRampToValueAtTime(0.01, now + 0.2);
            osc.connect(gain);
            gain.connect(audioCtx.destination);
            osc.start(now);
            osc.stop(now + 0.2);
        } else if (type === 'pickup') {
            const osc = audioCtx.createOscillator();
            const gain = audioCtx.createGain();
            osc.type = 'sine';
            osc.frequency.setValueAtTime(600, now);
            osc.frequency.exponentialRampToValueAtTime(950, now + 0.12);
            gain.gain.setValueAtTime(0.15, now);
            gain.gain.exponentialRampToValueAtTime(0.01, now + 0.12);
            osc.connect(gain);
            gain.connect(audioCtx.destination);
            osc.start(now);
            osc.stop(now + 0.12);
        }
    } catch (e) {}
}

let player = {};
let bots = [];
let pickups = [];
let tracers = [];
let keys = {};
let isPlaying = false;
let isPaused = false;
let weaponRecoil = 0;
let muzzleFlash = 0;
let zBuffer = new Array(SCREEN_WIDTH);

function getWallColor(id, shade) {
    let r = 140, g = 140, b = 150;
    if (id === 2) { r = 160; g = 70; b = 70; }
    else if (id === 3) { r = 60; g = 150; b = 85; }
    return `rgb(${Math.floor(r * shade)}, ${Math.floor(g * shade)}, ${Math.floor(b * shade)})`;
}

function initGame() {
    player = {
        x: 5.5,
        y: 6.5,
        angle: 0,
        hp: 100,
        kills: 0,
        speed: 3.8,
        currentWeapon: 'pistol',
        weapons: {
            pistol: { mag: 12, reserve: 36 },
            shotgun: { mag: 6, reserve: 18 }
        },
        isReloading: false,
        reloadTimer: 0
    };
    bots = [];
    pickups = [];
    tracers = [];
    isPaused = false;
    reloadMsg.style.display = 'none';
    spawnWave(5);
    updateUI();
}

function spawnWave(count) {
    for (let i = 0; i < count; i++) {
        let bx, by;
        let tries = 0;
        do {
            bx = Math.floor(Math.random() * (MAP_W - 2)) + 1.5;
            by = Math.floor(Math.random() * (MAP_H - 2)) + 1.5;
            tries++;
        } while (tries < 50 && (MAP[Math.floor(by)][Math.floor(bx)] !== 0 || Math.hypot(bx - player.x, by - player.y) < 3.5));

        bots.push({
            x: bx,
            y: by,
            hp: 65,
            speed: 1.6,
            attackCooldown: 1 + Math.random(),
            hurtTimer: 0,
            animTimer: Math.random() * 2
        });
    }
    updateUI();
}

function updateUI() {
    const wData = player.weapons[player.currentWeapon];
    const wSpec = WEAPONS[player.currentWeapon];
    hpEl.textContent = Math.max(0, Math.ceil(player.hp));
    ammoEl.textContent = `[${wSpec.name}] ${wData.mag} / ${wData.reserve}`;
    killsEl.textContent = player.kills;
    botsLeftEl.textContent = bots.length;
}

function pauseGame() {
    if (!isPlaying || isPaused || player.hp <= 0) return;
    isPlaying = false;
    isPaused = true;
    keys = {};
    if (document.pointerLockElement === canvas && document.exitPointerLock) {
        try { document.exitPointerLock(); } catch (e) {}
    }
    document.getElementById('overlay-title').textContent = 'ПАУЗА';
    document.getElementById('overlay-desc').textContent = 'P / Esc — пауза | WASD — ход | 1-2 — оружие | R — перезарядка';
    startBtn.textContent = 'ПРОДОЛЖИТЬ';
    overlay.style.display = 'flex';
}

function startGame() {
    if (!player.x || player.hp <= 0) {
        initGame();
    }
    overlay.style.display = 'none';
    isPlaying = true;
    isPaused = false;
    window.focus();
    try {
        if (canvas.requestPointerLock) canvas.requestPointerLock();
    } catch (e) {}
}

function switchWeapon(weaponKey) {
    if (!isPlaying || player.isReloading || player.currentWeapon === weaponKey) return;
    player.currentWeapon = weaponKey;
    weaponRecoil = 8;
    updateUI();
}

function startReload() {
    const wData = player.weapons[player.currentWeapon];
    const wSpec = WEAPONS[player.currentWeapon];
    if (player.isReloading || wData.mag === wSpec.magSize || wData.reserve <= 0) return;
    player.isReloading = true;
    player.reloadTimer = wSpec.reloadTime;
    reloadMsg.style.display = 'block';
    playSound('reload');
}

window.onkeydown = function(e) {
    keys[e.code] = true;
    if (e.key) keys[e.key.toLowerCase()] = true;

    if (e.code === 'KeyP' || (e.key && e.key.toLowerCase() === 'з')) {
        if (isPlaying) pauseGame();
        else if (isPaused) startGame();
    }

    if (e.code === 'Digit1') switchWeapon('pistol');
    if (e.code === 'Digit2') switchWeapon('shotgun');
    if (e.code === 'KeyR' || (e.key && e.key.toLowerCase() === 'к')) {
        if (!isPlaying && player.hp <= 0) startGame();
        else if (isPlaying) startReload();
    }
};

window.onkeyup = function(e) {
    keys[e.code] = false;
if (e.key) keys[e.key.toLowerCase()] = false;
};
startBtn.onclick = startGame;
canvas.onclick = function() {
window.focus();
if (isPlaying && document.pointerLockElement !== canvas) {
try {
if (canvas.requestPointerLock) canvas.requestPointerLock();
} catch (e) {}
}
};
document.addEventListener('pointerlockchange', () => {
if (document.pointerLockElement !== canvas && isPlaying && player.hp > 0) {
pauseGame();
}
});
window.onmousemove = function(e) {
if (isPlaying && document.pointerLockElement === canvas) {
player.angle += e.movementX * 0.0025;
}
};
window.onmousedown = function(e) {
if (isPlaying && e.button === 0 && weaponRecoil <= 0 && e.target !== startBtn) {
shoot();
}
};
function castRayEnd(x, y, angle, maxDist) {
const step = 0.08;
const dx = Math.cos(angle) * step;
const dy = Math.sin(angle) * step;
let cx = x;
let cy = y;
let d = 0;
while (d < maxDist) {
cx += dx;
cy += dy;
d += step;
const mx = Math.floor(cx);
const my = Math.floor(cy);
if (my < 0 || my >= MAP_H || mx < 0 || mx >= MAP_W || MAP[my][mx] > 0) {
return { x: cx - dx, y: cy - dy };
}
}
return { x: cx, y: cy };
}
function shoot() {
if (player.isReloading) return;
const wData = player.weapons[player.currentWeapon];
const wSpec = WEAPONS[player.currentWeapon];
if (wData.mag <= 0) {
startReload();
return;
}
wData.mag--;
weaponRecoil = wSpec.recoil;
muzzleFlash = 3;
playSound(player.currentWeapon);
updateUI();
if (wData.mag === 0 && wData.reserve > 0) startReload();
let sortedBots = [...bots].sort((a, b) =>
Math.hypot(a.x - player.x, a.y - player.y) - Math.hypot(b.x - player.x, b.y - player.y)
);
for (let p = 0; p < wSpec.pellets; p++) {
let pelletOffset = (wSpec.pellets > 1) ? (Math.random() - 0.5) * wSpec.spread : 0;
let shotAngle = player.angle + pelletOffset;
let hitPoint = castRayEnd(player.x, player.y, shotAngle, 16);
let hitBot = false;
for (let bot of sortedBots) {
if (bot.hp <= 0) continue;
let dx = bot.x - player.x;
let dy = bot.y - player.y;
let dist = Math.hypot(dx, dy);
let angleToBot = Math.atan2(dy, dx) - shotAngle;
while (angleToBot > Math.PI) angleToBot -= 2 * Math.PI;
while (angleToBot < -Math.PI) angleToBot += 2 * Math.PI;
let hitTolerance = 0.25 / dist;
if (Math.abs(angleToBot) < Math.max(0.05, hitTolerance) && hasLineOfSight(player.x, player.y, bot.x, bot.y)) {
hitPoint = { x: bot.x, y: bot.y };
hitBot = true;
bot.hp -= wSpec.damage;
bot.hurtTimer = 5;
if (bot.hp <= 0) {
const dropType = Math.random() < 0.35 ? 'health' : 'ammo';
pickups.push({ x: bot.x, y: bot.y, type: dropType });
player.kills++;
}
break;
}
}
tracers.push({
x1: player.x + Math.cos(player.angle) * 0.25,
y1: player.y + Math.sin(player.angle) * 0.25,
x2: hitPoint.x,
y2: hitPoint.y,
hitBot: hitBot,
life: 0.14,
maxLife: 0.14
});
}
bots = bots.filter(b => b.hp > 0);
if (bots.length === 0) spawnWave(5 + Math.floor(player.kills / 5));
updateUI();
}
function hasLineOfSight(x1, y1, x2, y2) {
    let dist = Math.hypot(x2 - x1, y2 - y1);
    let steps = Math.ceil(dist * 10);
    for (let i = 1; i < steps; i++) {
        let t = i / steps;
        let cx = Math.floor(x1 + (x2 - x1) * t);
        let cy = Math.floor(y1 + (y2 - y1) * t);
        if (cy < 0 || cy >= MAP_H || cx < 0 || cx >= MAP_W || MAP[cy][cx] > 0) return false;
    }
    return true;
}

function canMoveTo(nx, ny) {
    const r = 0.2;
    return MAP[Math.floor(ny - r)][Math.floor(nx - r)] === 0 &&
           MAP[Math.floor(ny - r)][Math.floor(nx + r)] === 0 &&
           MAP[Math.floor(ny + r)][Math.floor(nx - r)] === 0 &&
           MAP[Math.floor(ny + r)][Math.floor(nx + r)] === 0;
}

function update(dt) {
    if (!isPlaying) return;

    if (player.isReloading) {
        player.reloadTimer -= dt;
        if (player.reloadTimer <= 0) {
            const wData = player.weapons[player.currentWeapon];
            const wSpec = WEAPONS[player.currentWeapon];
            let needed = wSpec.magSize - wData.mag;
            let loaded = Math.min(needed, wData.reserve);
            wData.mag += loaded;
            wData.reserve -= loaded;
            player.isReloading = false;
            reloadMsg.style.display = 'none';
            updateUI();
        }
    }

    if (keys['ArrowLeft'] || keys['KeyQ'] || keys['q'] || keys['й']) player.angle -= 2.4 * dt;
    if (keys['ArrowRight'] || keys['KeyE'] || keys['e'] || keys['у']) player.angle += 2.4 * dt;

    let moveX = 0, moveY = 0;
    const forward = keys['KeyW'] || keys['w'] || keys['ц'] || keys['ArrowUp'];
    const backward = keys['KeyS'] || keys['s'] || keys['ы'] || keys['ArrowDown'];
    const left = keys['KeyA'] || keys['a'] || keys['ф'];
    const right = keys['KeyD'] || keys['d'] || keys['в'];

    if (forward) { moveX += Math.cos(player.angle); moveY += Math.sin(player.angle); }
    if (backward) { moveX -= Math.cos(player.angle); moveY -= Math.sin(player.angle); }
    if (left) { moveX += Math.sin(player.angle); moveY -= Math.cos(player.angle); }
    if (right) { moveX -= Math.sin(player.angle); moveY += Math.cos(player.angle); }

    let len = Math.hypot(moveX, moveY);
    if (len > 0) {
        moveX = (moveX / len) * player.speed * dt;
        moveY = (moveY / len) * player.speed * dt;
        if (canMoveTo(player.x + moveX, player.y)) player.x += moveX;
        if (canMoveTo(player.x, player.y + moveY)) player.y += moveY;
    }

    for (let i = pickups.length - 1; i >= 0; i--) {
        let p = pickups[i];
        if (Math.hypot(player.x - p.x, player.y - p.y) < 0.7) {
            if (p.type === 'health') {
                player.hp = Math.min(100, player.hp + 25);
            } else {
                player.weapons.pistol.reserve += 12;
                player.weapons.shotgun.reserve += 4;
            }
            pickups.splice(i, 1);
            playSound('pickup');
            updateUI();
        }
    }

    for (let i = tracers.length - 1; i >= 0; i--) {
        tracers[i].life -= dt;
        if (tracers[i].life <= 0) tracers.splice(i, 1);
    }

    if (weaponRecoil > 0) weaponRecoil -= 60 * dt;
    if (muzzleFlash > 0) muzzleFlash -= 60 * dt;

    for (let bot of bots) {
        if (bot.hurtTimer > 0) bot.hurtTimer -= 60 * dt;
        let dx = player.x - bot.x;
        let dy = player.y - bot.y;
        let dist = Math.hypot(dx, dy);

        if (hasLineOfSight(bot.x, bot.y, player.x, player.y)) {
            if (dist > 2.2) {
                let bx = (dx / dist) * bot.speed * dt;
                let by = (dy / dist) * bot.speed * dt;
                if (canMoveTo(bot.x + bx, bot.y)) bot.x += bx;
                if (canMoveTo(bot.x, bot.y + by)) bot.y += by;
                bot.animTimer += dt * 7;
            }
            bot.attackCooldown -= dt;
            if (bot.attackCooldown <= 0) {
                bot.attackCooldown = 1.2 + Math.random() * 0.8;
                player.hp -= 10;
                updateUI();
                if (player.hp <= 0) gameOver();
            }
        }
    }
}

function gameOver() {
    isPlaying = false;
    isPaused = false;
    reloadMsg.style.display = 'none';
    if (document.exitPointerLock) document.exitPointerLock();
    document.getElementById('overlay-title').textContent = 'ВЫ ПОГИБЛИ';
    document.getElementById('overlay-desc').textContent = `Убито врагов: ${player.kills}`;
    startBtn.textContent = 'ЗАНОВО';
    overlay.style.display = 'flex';
}

function renderTracers() {
    for (let tr of tracers) {
        const steps = 18;
        const alpha = Math.max(0, tr.life / tr.maxLife);
        ctx.fillStyle = tr.hitBot ? `rgba(255, 90, 50, ${alpha})` : `rgba(255, 235, 110, ${alpha})`;

        for (let i = 1; i <= steps; i++) {
            const t = i / steps;
            const px = tr.x1 + (tr.x2 - tr.x1) * t;
            const py = tr.y1 + (tr.y2 - tr.y1) * t;

            const dx = px - player.x;
            const dy = py - player.y;
            const dist = Math.hypot(dx, dy);
            if (dist < 0.2) continue;

            let angle = Math.atan2(dy, dx) - player.angle;
            while (angle > Math.PI) angle -= 2 * Math.PI;
            while (angle < -Math.PI) angle += 2 * Math.PI;

            if (Math.abs(angle) < HALF_FOV + 0.2) {
                const sx = Math.floor((0.5 + angle / FOV) * SCREEN_WIDTH);
                if (sx >= 0 && sx < SCREEN_WIDTH && dist <= zBuffer[sx] + 0.15) {
                    const perpDist = dist * Math.cos(angle);
                    const sy = Math.floor(SCREEN_HEIGHT / 2 + (SCREEN_HEIGHT / perpDist) * 0.08);
                    const size = Math.max(2, Math.floor(8 / perpDist));
                    ctx.fillRect(sx - size / 2, sy - size / 2, size, size);
                }
            }
        }
    }
}

function render() {
    ctx.fillStyle = '#222';
    ctx.fillRect(0, 0, SCREEN_WIDTH, SCREEN_HEIGHT / 2);
    ctx.fillStyle = '#3a3a3a';
    ctx.fillRect(0, SCREEN_HEIGHT / 2, SCREEN_WIDTH, SCREEN_HEIGHT / 2);

    if (!player.x) return;

    for (let x = 0; x < NUM_RAYS; x++) {
        let rayAngle = (player.angle - HALF_FOV) + (x / NUM_RAYS) * FOV;
        let rayDirX = Math.cos(rayAngle);
        let rayDirY = Math.sin(rayAngle);

        let mapX = Math.floor(player.x);
        let mapY = Math.floor(player.y);

        let deltaDistX = (rayDirX === 0) ? 1e30 : Math.abs(1 / rayDirX);
        let deltaDistY = (rayDirY === 0) ? 1e30 : Math.abs(1 / rayDirY);

        let stepX, stepY, sideDistX, sideDistY;

        if (rayDirX < 0) {
            stepX = -1;
            sideDistX = (player.x - mapX) * deltaDistX;
        } else {
            stepX = 1;
            sideDistX = (mapX + 1.0 - player.x) * deltaDistX;
        }
        if (rayDirY < 0) {
            stepY = -1;
            sideDistY = (player.y - mapY) * deltaDistY;
        } else {
            stepY = 1;
            sideDistY = (mapY + 1.0 - player.y) * deltaDistY;
        }

        let hit = 0, side = 0;
        while (hit === 0) {
            if (sideDistX < sideDistY) {
                sideDistX += deltaDistX;
                mapX += stepX;
                side = 0;
            } else {
                sideDistY += deltaDistY;
                mapY += stepY;
                side = 1;
            }
            if (mapY < 0 || mapY >= MAP_H || mapX < 0 || mapX >= MAP_W) {
                hit = 1;
            } else if (MAP[mapY][mapX] > 0) {
                hit = MAP[mapY][mapX];
            }
        }

        let perpWallDist = (side === 0) ? (sideDistX - deltaDistX) : (sideDistY - deltaDistY);
        perpWallDist = Math.max(0.1, perpWallDist * Math.cos(rayAngle - player.angle));
        zBuffer[x] = perpWallDist;

        let lineHeight = Math.floor(SCREEN_HEIGHT / perpWallDist);
        let drawStart = Math.max(0, -lineHeight / 2 + SCREEN_HEIGHT / 2);
        let drawEnd = Math.min(SCREEN_HEIGHT - 1, lineHeight / 2 + SCREEN_HEIGHT / 2);

        let shade = Math.max(0.2, 1 - perpWallDist / 14) * (side === 1 ? 0.75 : 1);
        ctx.fillStyle = getWallColor(hit, shade);
        ctx.fillRect(x, drawStart, 1, drawEnd - drawStart);
    }

    let sprites = [
        ...bots.map(b => ({ type: 'bot', obj: b, x: b.x, y: b.y })),
        ...pickups.map(p => ({ type: p.type, obj: p, x: p.x, y: p.y }))
    ];

    sprites.sort((a, b) => 
        Math.hypot(b.x - player.x, b.y - player.y) - Math.hypot(a.x - player.x, a.y - player.y)
    );

    ctx.imageSmoothingEnabled = false;

    for (let sp of sprites) {
        let dx = sp.x - player.x;
        let dy = sp.y - player.y;
        let dist = Math.hypot(dx, dy);

        let angle = Math.atan2(dy, dx) - player.angle;
        while (angle > Math.PI) angle -= 2 * Math.PI;
        while (angle < -Math.PI) angle += 2 * Math.PI;

        if (Math.abs(angle) < HALF_FOV + 0.3) {
            let screenX = (0.5 + angle / FOV) * SCREEN_WIDTH;
            let spriteHeight = Math.floor(SCREEN_HEIGHT / (dist * Math.cos(angle)));

            if (sp.type === 'bot') {
                let spriteWidth = Math.floor(spriteHeight * 0.5);
                let startX = Math.floor(screenX - spriteWidth / 2);
                let startY = Math.floor(SCREEN_HEIGHT / 2 - spriteHeight / 2);

                const tex = sp.obj.hurtTimer > 0
                    ? BOT_SPRITES.hurt
                    : (Math.floor(sp.obj.animTimer) % 2 === 0 ? BOT_SPRITES.walk1 : BOT_SPRITES.walk2);

                for (let stripe = startX; stripe < startX + spriteWidth; stripe++) {
                    if (stripe >= 0 && stripe < SCREEN_WIDTH && dist < zBuffer[stripe]) {
                        const texX = Math.floor(((stripe - startX) / spriteWidth) * tex.width);
                        ctx.drawImage(tex, texX, 0, 1, tex.height, stripe, startY, 1, spriteHeight);
                    }
                }
            } else {
                let boxHeight = spriteHeight * 0.25;
                let boxWidth = boxHeight * 1.2;
let startX = Math.floor(screenX - boxWidth / 2);
let startY = Math.floor(SCREEN_HEIGHT / 2 + spriteHeight * 0.25);
for (let stripe = startX; stripe < startX + boxWidth; stripe++) {
if (stripe >= 0 && stripe < SCREEN_WIDTH && dist < zBuffer[stripe]) {
ctx.fillStyle = sp.type === 'health' ? '#fff' : '#2d8a3e';
ctx.fillRect(stripe, startY, 1, boxHeight);
ctx.fillStyle = sp.type === 'health' ? '#e62e2e' : '#ffae00';
ctx.fillRect(stripe, startY + boxHeight * 0.25, 1, boxHeight * 0.25);
}
}
}
}
}
renderTracers();
const wSpec = WEAPONS[player.currentWeapon];
let reloadOffset = player.isReloading ? Math.sin((player.reloadTimer / wSpec.reloadTime) * Math.PI) * 55 : 0;
let gunWidth = player.currentWeapon === 'shotgun' ? 56 : 40;
let gunX = SCREEN_WIDTH / 2 - gunWidth / 2;
let gunY = SCREEN_HEIGHT - 90 + Math.max(0, weaponRecoil) + reloadOffset;
if (muzzleFlash > 0) {
ctx.fillStyle = '#ffea00';
ctx.beginPath();
ctx.arc(SCREEN_WIDTH / 2, gunY - 10, player.currentWeapon === 'shotgun' ? 38 : 24, 0, Math.PI * 2);
ctx.fill();
}
ctx.fillStyle = wSpec.color;
ctx.fillRect(gunX, gunY, gunWidth, 100);
ctx.fillStyle = '#222';
ctx.fillRect(gunX + gunWidth * 0.25, gunY - 15, gunWidth * 0.5, 30);
const mapScale = 6;
for (let y = 0; y < MAP_H; y++) {
for (let x = 0; x < MAP_W; x++) {
ctx.fillStyle = MAP[y][x] > 0 ? '#888' : 'rgba(0,0,0,0.5)';
ctx.fillRect(10 + x * mapScale, 10 + y * mapScale, mapScale, mapScale);
}
}
for (let p of pickups) {
ctx.fillStyle = p.type === 'health' ? '#fff' : '#ffae00';
ctx.fillRect(10 + p.x * mapScale - 1.5, 10 + p.y * mapScale - 1.5, 3, 3);
}
ctx.fillStyle = '#0f0';
ctx.fillRect(10 + player.x * mapScale - 2, 10 + player.y * mapScale - 2, 4, 4);
ctx.fillStyle = '#f00';
for (let bot of bots) {
ctx.fillRect(10 + bot.x * mapScale - 2, 10 + bot.y * mapScale - 2, 4, 4);
}
}
let lastTime = performance.now();
function gameLoop(now) {
let dt = (now - lastTime) / 1000;
if (dt > 0.1) dt = 0.1;
lastTime = now;
update(dt);
render();
requestAnimationFrame(gameLoop);
}
requestAnimationFrame(gameLoop);
