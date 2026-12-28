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
let keys = {};
let isPlaying = false;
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
        x: 2.5,
        y: 2.5,
        angle: 0.1,
        hp: 100,
        kills: 0,
        speed: 3.5,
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
        } while (tries < 50 && (MAP[Math.floor(by)][Math.floor(bx)] !== 0 || Math.hypot(bx - player.x, by - player.y) < 4));

        bots.push({
            x: bx,
            y: by,
            hp: 65,
            speed: 1.6,
            attackCooldown: 1 + Math.random(),
            hurtTimer: 0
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

document.addEventListener('keydown', e => {
    keys[e.code] = true;
    if (e.key) keys[e.key.toLowerCase()] = true;

    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) {
        e.preventDefault();
    }

    if (e.code === 'Digit1') switchWeapon('pistol');
    if (e.code === 'Digit2') switchWeapon('shotgun');
    if (e.code === 'KeyR' || (e.key && e.key.toLowerCase() === 'к')) {
        if (!isPlaying && player.hp <= 0) startGame();
        else if (isPlaying) startReload();
    }
    if (e.code === 'KeyP' && isPlaying) {
        isPlaying = false;
        if (document.exitPointerLock) document.exitPointerLock();
        document.getElementById('overlay-title').textContent = 'ПАУЗА';
        startBtn.textContent = 'ПРОДОЛЖИТЬ';
        overlay.style.display = 'flex';
    }
});

document.addEventListener('keyup', e => {
    keys[e.code] = false;
    if (e.key) keys[e.key.toLowerCase()] = false;
});

function startGame() {
    if (!player.x || player.hp <= 0) initGame();
    overlay.style.display = 'none';
    isPlaying = true;
    window.focus();
    if (document.activeElement) document.activeElement.blur();
    try {
        if (canvas.requestPointerLock) canvas.requestPointerLock();
    } catch (e) {}
}

startBtn.addEventListener('click', startGame);

canvas.addEventListener('click', () => {
    window.focus();
    if (isPlaying && document.pointerLockElement !== canvas) {
        try {
            if (canvas.requestPointerLock) canvas.requestPointerLock();
        } catch (e) {}
    }
});

document.addEventListener('mousemove', e => {
    if (isPlaying && document.pointerLockElement === canvas) {
        player.angle += e.movementX * 0.0025;
    }
});

document.addEventListener('mousedown', e => {
    if (isPlaying && e.button === 0 && weaponRecoil <= 0 && e.target !== startBtn) {
        shoot();
    }
});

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
        if (MAP[Math.floor(player.y)][Math.floor(player.x + moveX * 2)] === 0) player.x += moveX;
        if (MAP[Math.floor(player.y + moveY * 2)][Math.floor(player.x)] === 0) player.y += moveY;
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
                if (MAP[Math.floor(bot.y)][Math.floor(bot.x + bx * 2)] === 0) bot.x += bx;
                if (MAP[Math.floor(bot.y + by * 2)][Math.floor(bot.x)] === 0) bot.y += by;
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
    reloadMsg.style.display = 'none';
    if (document.exitPointerLock) document.exitPointerLock();
    document.getElementById('overlay-title').textContent = 'ВЫ ПОГИБЛИ';
    document.getElementById('overlay-desc').textContent = `Убито врагов: ${player.kills}`;
    startBtn.textContent = 'ЗАНОВО';
    overlay.style.display = 'flex';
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
                let spriteWidth = spriteHeight * 0.6;
                let startX = Math.floor(screenX - spriteWidth / 2);
                let startY = Math.floor(SCREEN_HEIGHT / 2 - spriteHeight / 2);

                for (let stripe = startX; stripe < startX + spriteWidth; stripe++) {
                    if (stripe >= 0 && stripe < SCREEN_WIDTH && dist < zBuffer[stripe]) {
                        ctx.fillStyle = sp.obj.hurtTimer > 0 ? '#fff' : '#d92b2b';
                        ctx.fillRect(stripe, startY + spriteHeight * 0.2, 1, spriteHeight * 0.8);
                        ctx.fillStyle = '#ffae00';
                        ctx.fillRect(stripe, startY + spriteHeight * 0.25, 1, spriteHeight * 0.15);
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
lastTime = now;
update(dt);
render();
requestAnimationFrame(gameLoop);
}
requestAnimationFrame(gameLoop);
