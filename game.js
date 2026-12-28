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

const WALL_COLORS = {
    1: { r: 140, g: 140, b: 150 },
    2: { r: 160, g: 70,  b: 70  },
    3: { r: 60,  g: 150, b: 85  }
};

const FOV = Math.PI / 3;
const HALF_FOV = FOV / 2;
const NUM_RAYS = SCREEN_WIDTH;
const MAG_SIZE = 12;
const RELOAD_DURATION = 1.2;

let player = {};
let bots = [];
let pickups = [];
let keys = {};
let isPlaying = false;
let weaponRecoil = 0;
let muzzleFlash = 0;
let zBuffer = new Array(SCREEN_WIDTH);

function initGame() {
    player = {
        x: 2.5,
        y: 2.5,
        angle: 0.1,
        hp: 100,
        kills: 0,
        speed: 3.5,
        magAmmo: MAG_SIZE,
        reserveAmmo: 36,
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
        do {
            bx = Math.floor(Math.random() * (MAP[0].length - 2)) + 1.5;
            by = Math.floor(Math.random() * (MAP.length - 2)) + 1.5;
        } while (MAP[Math.floor(by)][Math.floor(bx)] !== 0 || Math.hypot(bx - player.x, by - player.y) < 4);

        bots.push({
            x: bx,
            y: by,
            hp: 60,
            speed: 1.6,
            attackCooldown: 1 + Math.random(),
            hurtTimer: 0
        });
    }
    updateUI();
}

function updateUI() {
    hpEl.textContent = Math.max(0, Math.ceil(player.hp));
    ammoEl.textContent = `${player.magAmmo} / ${player.reserveAmmo}`;
    killsEl.textContent = player.kills;
    botsLeftEl.textContent = bots.length;
}

function startReload() {
    if (player.isReloading || player.magAmmo === MAG_SIZE || player.reserveAmmo <= 0) return;
    player.isReloading = true;
    player.reloadTimer = RELOAD_DURATION;
    reloadMsg.style.display = 'block';
}

window.addEventListener('keydown', e => {
    keys[e.code] = true;
    if (e.code === 'KeyR') {
        if (!isPlaying && player.hp <= 0) startGame();
        else if (isPlaying) startReload();
    }
});
window.addEventListener('keyup', e => keys[e.code] = false);

function startGame() {
    if (!player.x || player.hp <= 0) initGame();
    overlay.style.display = 'none';
    canvas.requestPointerLock();
    isPlaying = true;
}

startBtn.addEventListener('click', startGame);

document.addEventListener('pointerlockchange', () => {
    if (document.pointerLockElement !== canvas && isPlaying && player.hp > 0) {
        isPlaying = false;
        document.getElementById('overlay-title').textContent = 'ПАУЗА';
        startBtn.textContent = 'ПРОДОЛЖИТЬ';
        overlay.style.display = 'flex';
    }
});

document.addEventListener('mousemove', e => {
    if (isPlaying && document.pointerLockElement === canvas) {
        player.angle += e.movementX * 0.0025;
    }
});

document.addEventListener('mousedown', e => {
    if (isPlaying && e.button === 0 && weaponRecoil <= 0) {
        shoot();
    }
});

function shoot() {
    if (player.isReloading) return;

    if (player.magAmmo <= 0) {
        startReload();
        return;
    }

    player.magAmmo--;
    weaponRecoil = 15;
    muzzleFlash = 3;
    updateUI();

    if (player.magAmmo === 0 && player.reserveAmmo > 0) {
        startReload();
    }

    let sortedBots = [...bots].sort((a, b) => 
        Math.hypot(a.x - player.x, a.y - player.y) - Math.hypot(b.x - player.x, b.y - player.y)
    );

    for (let bot of sortedBots) {
        let dx = bot.x - player.x;
        let dy = bot.y - player.y;
        let dist = Math.hypot(dx, dy);
        let angleToBot = Math.atan2(dy, dx) - player.angle;
        
        while (angleToBot > Math.PI) angleToBot -= 2 * Math.PI;
        while (angleToBot < -Math.PI) angleToBot += 2 * Math.PI;

        let hitTolerance = 0.25 / dist;
        if (Math.abs(angleToBot) < Math.max(0.06, hitTolerance) && hasLineOfSight(player.x, player.y, bot.x, bot.y)) {
            bot.hp -= 35;
            bot.hurtTimer = 5;
            if (bot.hp <= 0) {
                pickups.push({ x: bot.x, y: bot.y, amount: 12 });
                bots = bots.filter(b => b !== bot);
                player.kills++;
                if (bots.length === 0) spawnWave(5 + Math.floor(player.kills / 5));
            }
            updateUI();
            break;
        }
    }
}

function hasLineOfSight(x1, y1, x2, y2) {
    let dist = Math.hypot(x2 - x1, y2 - y1);
    let steps = Math.ceil(dist * 10);
    for (let i = 1; i < steps; i++) {
        let t = i / steps;
        let cx = Math.floor(x1 + (x2 - x1) * t);
        let cy = Math.floor(y1 + (y2 - y1) * t);
        if (cy < 0 || cy >= MAP.length || cx < 0 || cx >= MAP[0].length || MAP[cy][cx] > 0) return false;
    }
    return true;
}

function update(dt) {
    if (!isPlaying) return;

    if (player.isReloading) {
        player.reloadTimer -= dt;
        if (player.reloadTimer <= 0) {
            let needed = MAG_SIZE - player.magAmmo;
            let loaded = Math.min(needed, player.reserveAmmo);
            player.magAmmo += loaded;
            player.reserveAmmo -= loaded;
            player.isReloading = false;
            reloadMsg.style.display = 'none';
            updateUI();
        }
    }

    let moveX = 0, moveY = 0;
    if (keys['KeyW']) { moveX += Math.cos(player.angle); moveY += Math.sin(player.angle); }
    if (keys['KeyS']) { moveX -= Math.cos(player.angle); moveY -= Math.sin(player.angle); }
    if (keys['KeyA']) { moveX += Math.sin(player.angle); moveY -= Math.cos(player.angle); }
    if (keys['KeyD']) { moveX -= Math.sin(player.angle); moveY += Math.cos(player.angle); }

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
            player.reserveAmmo += p.amount;
            pickups.splice(i, 1);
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
    document.exitPointerLock();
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
            if (mapY < 0 || mapY >= MAP.length || mapX < 0 || mapX >= MAP[0].length) {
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
        let col = WALL_COLORS[hit] || WALL_COLORS[1];
        ctx.fillStyle = `rgb(${col.r * shade}, ${col.g * shade}, ${col.b * shade})`;
        ctx.fillRect(x, drawStart, 1, drawEnd - drawStart);
    }

    let sprites = [
        ...bots.map(b => ({ type: 'bot', obj: b, x: b.x, y: b.y })),
        ...pickups.map(p => ({ type: 'ammo', obj: p, x: p.x, y: p.y }))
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
            } else if (sp.type === 'ammo') {
                let boxHeight = spriteHeight * 0.25;
                let boxWidth = boxHeight * 1.2;
                let startX = Math.floor(screenX - boxWidth / 2);
                let startY = Math.floor(SCREEN_HEIGHT / 2 + spriteHeight * 0.25);

                for (let stripe = startX; stripe < startX + boxWidth; stripe++) {
                    if (stripe >= 0 && stripe < SCREEN_WIDTH && dist < zBuffer[stripe]) {
                        ctx.fillStyle = '#2d8a3e';
                        ctx.fillRect(stripe, startY, 1, boxHeight);
                        ctx.fillStyle = '#ffae00';
                        ctx.fillRect(stripe, startY + boxHeight * 0.2, 1, boxHeight * 0.2);
                    }
                }
            }
        }
    }

    let reloadOffset = player.isReloading ? Math.sin((player.reloadTimer / RELOAD_DURATION) * Math.PI) * 55 : 0;
    let gunX = SCREEN_WIDTH / 2 - 20;
    let gunY = SCREEN_HEIGHT - 90 + Math.max(0, weaponRecoil) + reloadOffset;

    if (muzzleFlash > 0) {
        ctx.fillStyle = '#ffea00';
        ctx.beginPath();
        ctx.arc(SCREEN_WIDTH / 2, gunY - 10, 25, 0, Math.PI * 2);
        ctx.fill();
    }

    ctx.fillStyle = '#555';
    ctx.fillRect(gunX, gunY, 40, 100);
    ctx.fillStyle = '#222';
    ctx.fillRect(gunX + 12, gunY - 15, 16, 30);

    const mapScale = 6;
    for (let y = 0; y < MAP.length; y++) {
        for (let x = 0; x < MAP[y].length; x++) {
            ctx.fillStyle = MAP[y][x] > 0 ? '#888' : 'rgba(0,0,0,0.5)';
            ctx.fillRect(10 + x * mapScale, 10 + y * mapScale, mapScale, mapScale);
        }
    }
    ctx.fillStyle = '#ffae00';
    for (let p of pickups) {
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
