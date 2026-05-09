/**
 * Game.js - Core Physics Engine, Controls, Traps, Level Layout, and Canvas Renderer
 * Uses procedural vector graphics for premium, razor-sharp high-DPI rendering.
 */

// --- GLOBAL CONSTANTS & CONFIGS ---
const VIEW_WIDTH = 800;
const VIEW_HEIGHT = 450;
const TILE_SIZE = 30;
const GRAVITY = 0.42;
const MAX_FALL_SPEED = 11;
const WALK_ACCEL = 0.32;
const WALK_DRAG = 0.85;
const MAX_WALK_SPEED = 3.6;
const JUMP_FORCE = -8.2;
const JUMP_HOLD_BOOST = 0.22;
const MAX_JUMP_HOLD_TIME = 14; // frames player can hold jump for extra height

// --- GAME STATE ---
const state = {
    lives: -99,
    deaths: 0,
    coins: 0,
    checkpoint: null, // { x, y }
    activeLevelWidth: 3300,
    keys: {},
    prevKeys: {},
    isStarted: false,
    isVictory: false,
    unlockedTraps: [],
    trapsDatabase: {
        'hidden-block': { name: '隱形方塊', icon: '❓', desc: '跳躍時頭頂突然冒出隱形磚，直接阻截去路並把你撞進深淵。', joke: '「驚不驚喜？意不意外？牛頓直呼行內！」' },
        'falling-ground': { name: '地表塌陷', icon: '🕳️', desc: '看似堅實的地面，踩上去直接崩塌掉落。', joke: '「自由落體運動是免費的，所以特別無情。」' },
        'ceiling-spikes': { name: '重力天花板刺', icon: '▼', desc: '天花板懸掛的致命尖刺，在玩家走近時突然無情掉落。', joke: '「這不是裝飾品，這是給路過貓咪的洗頭大禮包。」' },
        'leaping-blob': { name: '起飛小白饅頭', icon: '⚪', desc: '深淵或水管中突然垂直高空彈射的白色史萊姆怪物。', joke: '「小白饅頭不只軟糯，還會朝著你的襠部發動沖擊！」' },
        'poison-mush': { name: '毒化假蘑菇', icon: '🍄', desc: '從問號箱撞出的不是超級蘑菇，而是走來走去的毒化紫怪。', joke: '「並非所有彩色蘑菇都代表成長，有的能直接送你去西天。」' },
        'moving-spike': { name: '橫衝直撞刺', icon: '▶', desc: '地面尖刺突然長出輪子朝你極速橫向撞擊。', joke: '「連刺都學會了百米衝刺，你還有什麼藉口不努力死掉？」' },
        'decoy-flag': { name: '終點惡作劇', icon: '🚩', desc: '觸碰終點旗杆前觸發的墜落巨石或地面地刺突襲。', joke: '「在勝利的曙光前死去，是這款遊戲最誠摯的浪漫。」' },
        'sky-fall': { name: '天降雲朵雷射', icon: '☁️', desc: '笑臉雲朵突然變臉，垂直召喚雷射或冰刺砸向玩家。', joke: '「連天上的雲彩都在對你翻白眼，並吐出一口大唾沫。」' }
    }
};

// --- INITIALIZE & LOCAL STORAGE ---
function loadProgress() {
    const savedDeaths = localStorage.getItem('cat_mario_deaths');
    const savedTraps = localStorage.getItem('cat_mario_traps');
    const savedCoins = localStorage.getItem('cat_mario_coins');
    const savedLives = localStorage.getItem('cat_mario_lives');

    if (savedDeaths !== null) state.deaths = parseInt(savedDeaths, 10);
    if (savedCoins !== null) state.coins = parseInt(savedCoins, 10);
    if (savedLives !== null) {
        state.lives = parseInt(savedLives, 10);
    } else {
        state.lives = -99; // Syobon standard start lives!
    }
    
    if (savedTraps !== null) {
        try {
            state.unlockedTraps = JSON.parse(savedTraps);
        } catch (e) {
            state.unlockedTraps = [];
        }
    }
}

function saveProgress() {
    localStorage.setItem('cat_mario_deaths', state.deaths);
    localStorage.setItem('cat_mario_coins', state.coins);
    localStorage.setItem('cat_mario_lives', state.lives);
    localStorage.setItem('cat_mario_traps', JSON.stringify(state.unlockedTraps));
}

// --- RENDERING CANVAS CONTEXT ---
const canvas = document.getElementById('game-canvas');
const ctx = canvas.getContext('2d');
let cameraX = 0;
let renderSmoothMode = false; // Toggle high res clean vector vs retro scale

// Setup high-DPI scaling
function resizeCanvas() {
    const rect = canvas.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    canvas.width = rect.width * dpr;
    canvas.height = rect.height * dpr;
    ctx.scale(dpr * (rect.width / VIEW_WIDTH), dpr * (rect.height / VIEW_HEIGHT));
    
    // Disable image smoothing for pixel-art feel unless smooth vector is active
    ctx.imageSmoothingEnabled = renderSmoothMode;
}
window.addEventListener('resize', resizeCanvas);

// --- ENTITIES & LEVEL DESIGN SCHEMA ---
let player = {
    x: 100,
    y: 320,
    vx: 0,
    vy: 0,
    width: 35,
    height: 43,
    onGround: false,
    isCrouching: false,
    facingLeft: false,
    isDead: false,
    deathTimer: 0,
    jumpHoldTimer: 0,
    isJumping: false,
    animFrame: 0,
    maxJumps: 2, // Starts with Double Jump!
    jumpCount: 0,
    isStarMode: false,
    isGigantic: false
};

let tiles = [];
let entities = []; // Spikes, enemies, coins, particles, etc.
let backgroundDecorations = []; // Mountains, bushes, clouds
let particles = []; // Jump dust clouds
let popups = []; // Fading upward floating indicators
let bushTrapTriggered = false;
let playerHasMovedRight = false;
let playerInactivityTimer = 0;
let flagpoleDeathCount = 0;
let bushDeathCount = 0;
let hasReachedDecoyFlagpole = false;

// --- HELPERS: PROCEDURAL VISUAL DRAWING ---
function drawMountain(ctx, x, y, size, color) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + size, y - size * 0.9);
    ctx.lineTo(x + size * 2, y);
    ctx.closePath();
    ctx.fill();

    // Shadow side
    ctx.fillStyle = 'rgba(0,0,0,0.06)';
    ctx.beginPath();
    ctx.moveTo(x + size, y - size * 0.9);
    ctx.lineTo(x + size * 2, y);
    ctx.lineTo(x + size, y);
    ctx.closePath();
    ctx.fill();
}

function drawBush(ctx, x, y, width, color) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(x, y, width * 0.4, Math.PI, 0);
    ctx.arc(x + width * 0.4, y, width * 0.5, Math.PI, 0);
    ctx.arc(x + width * 0.8, y, width * 0.4, Math.PI, 0);
    ctx.closePath();
    ctx.fill();
}

function drawCloud(ctx, x, y, width, height, scale = 1, isAngry = false) {
    ctx.fillStyle = isAngry ? 'rgba(255, 60, 60, 0.85)' : 'rgba(255, 255, 255, 0.85)';
    ctx.shadowBlur = renderSmoothMode ? 10 : 0;
    ctx.shadowColor = isAngry ? 'rgba(255,0,0,0.4)' : 'rgba(255,255,255,0.4)';
    
    ctx.beginPath();
    ctx.arc(x, y, 15 * scale, 0, Math.PI * 2);
    ctx.arc(x + 18 * scale, y - 8 * scale, 18 * scale, 0, Math.PI * 2);
    ctx.arc(x + 38 * scale, y, 15 * scale, 0, Math.PI * 2);
    ctx.arc(x + 20 * scale, y + 8 * scale, 15 * scale, 0, Math.PI * 2);
    ctx.closePath();
    ctx.fill();
    
    ctx.shadowBlur = 0; // Reset

    // Cute retro eyes and mouth
    ctx.fillStyle = isAngry ? '#fff' : '#4a4e69';
    if (isAngry) {
        // Angry slanted eyebrows
        ctx.lineWidth = 2;
        ctx.strokeStyle = '#fff';
        ctx.beginPath();
        ctx.moveTo(x + 8 * scale, y - 10 * scale);
        ctx.lineTo(x + 14 * scale, y - 6 * scale);
        ctx.moveTo(x + 28 * scale, y - 10 * scale);
        ctx.lineTo(x + 22 * scale, y - 6 * scale);
        ctx.stroke();
        
        ctx.fillRect(x + 10 * scale, y - 4 * scale, 3 * scale, 3 * scale);
        ctx.fillRect(x + 25 * scale, y - 4 * scale, 3 * scale, 3 * scale);
        
        // Open angry mouth
        ctx.beginPath();
        ctx.arc(x + 18 * scale, y + 6 * scale, 4 * scale, 0, Math.PI, true);
        ctx.closePath();
        ctx.fillStyle = '#600';
        ctx.fill();
    } else {
        // Happy sleeping eyes
        ctx.fillRect(x + 10 * scale, y - 4 * scale, 3 * scale, 3 * scale);
        ctx.fillRect(x + 25 * scale, y - 4 * scale, 3 * scale, 3 * scale);
        
        // Happy cute curve mouth
        ctx.strokeStyle = '#4a4e69';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(x + 18 * scale, y + 1 * scale, 3 * scale, 0, Math.PI);
        ctx.stroke();
    }
}

// Global player image loaded from player.png
const playerImage = new Image();
playerImage.src = 'player.png';

// Draw Mario Cat (Syobon)
function drawCat(ctx, x, y, width, height, flipX, isJumping, isDead) {
    ctx.save();
    
    if (player.isStarMode) {
        // Starman rainbow strobing hue shift!
        let hue = (Date.now() / 1.5) % 360;
        ctx.filter = `hue-rotate(${hue}deg) brightness(1.3) saturate(1.5)`;
        ctx.shadowBlur = 15;
        ctx.shadowColor = `hsl(${hue}, 100%, 50%)`;
    }

    ctx.translate(x + width / 2, y + height / 2);
    
    // Comedic death rotation: rotate 180 degrees (upside down) when dead
    if (isDead) {
        ctx.rotate(Math.PI);
    }
    
    if (flipX) ctx.scale(-1, 1);

    // If the custom protagonist image is loaded, draw it directly!
    if (playerImage.complete && playerImage.naturalWidth !== 0) {
        ctx.drawImage(playerImage, -width / 2, -height / 2, width, height);
        ctx.restore();
        return;
    }

    // --- PROCEDURAL FALLBACK ---
    // Color Palette matching the picture: Grey tabby cat, red shirt, blue overalls
    const greyCat = '#a0a0a0';
    const darkGrey = '#5a5a5a';
    const marioRed = '#e52521';
    const marioBlue = '#002fbe';
    const goldYellow = '#ffd700';

    // 1. Tail (Grey tabby with stripes)
    ctx.fillStyle = greyCat;
    ctx.strokeStyle = '#000000';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(-width / 4, height / 3);
    ctx.quadraticCurveTo(-width * 0.8, height / 2, -width * 0.7, -height / 8);
    ctx.quadraticCurveTo(-width * 0.8, -height / 4, -width * 0.6, -height / 4);
    ctx.quadraticCurveTo(-width * 0.5, -height / 8, -width / 4, height / 8);
    ctx.fill();
    ctx.stroke();

    // Dark grey tail stripes
    ctx.strokeStyle = darkGrey;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(-width * 0.65, -height * 0.15);
    ctx.lineTo(-width * 0.73, -height * 0.18);
    ctx.moveTo(-width * 0.60, -height * 0.05);
    ctx.lineTo(-width * 0.68, -height * 0.08);
    ctx.stroke();

    // 2. Feet (Grey paws with red undershirt sleeves / overalls cuffs)
    ctx.strokeStyle = '#000000';
    ctx.lineWidth = 1.5;
    if (!isDead) {
        let footOffset = isJumping ? 2 : Math.sin(player.animFrame * 0.2) * 2;
        
        // Left Foot: Red sleeve, then grey paw
        ctx.fillStyle = marioRed;
        ctx.fillRect(-width / 3 - 1, height / 2 - 5 + footOffset, 5, 3);
        ctx.strokeRect(-width / 3 - 1, height / 2 - 5 + footOffset, 5, 3);
        ctx.fillStyle = greyCat;
        ctx.fillRect(-width / 3 - 1, height / 2 - 2 + footOffset, 5, 3);
        ctx.strokeRect(-width / 3 - 1, height / 2 - 2 + footOffset, 5, 3);
        
        // Right Foot: Red sleeve, then grey paw
        ctx.fillStyle = marioRed;
        ctx.fillRect(width / 3 - 4, height / 2 - 5 - footOffset, 5, 3);
        ctx.strokeRect(width / 3 - 4, height / 2 - 5 - footOffset, 5, 3);
        ctx.fillStyle = greyCat;
        ctx.fillRect(width / 3 - 4, height / 2 - 2 - footOffset, 5, 3);
        ctx.strokeRect(width / 3 - 4, height / 2 - 2 - footOffset, 5, 3);
    }

    // 3. Main Cat Head/Body (Tabby Grey)
    ctx.fillStyle = greyCat;
    ctx.strokeStyle = '#000000';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(0, 0, width / 2, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Tabby Stripes on face sides and forehead
    ctx.fillStyle = darkGrey;
    ctx.beginPath();
    // Forehead stripes
    ctx.fillRect(-2, -width/2 + 2, 1.5, 4);
    ctx.fillRect(1, -width/2 + 2, 1.5, 4);
    // Left cheek stripes
    ctx.moveTo(-width/2 + 2, -1); ctx.lineTo(-width/3, -3); ctx.lineTo(-width/3, 1); ctx.closePath();
    ctx.moveTo(-width/2 + 3, 3); ctx.lineTo(-width/3, 1); ctx.lineTo(-width/3, 5); ctx.closePath();
    // Right cheek stripes
    ctx.moveTo(width/2 - 2, -1); ctx.lineTo(width/3, -3); ctx.lineTo(width/3, 1); ctx.closePath();
    ctx.moveTo(width/2 - 3, 3); ctx.lineTo(width/3, 1); ctx.lineTo(width/3, 5); ctx.closePath();
    ctx.fill();

    // 4. Cat Ears (Behind the cap)
    ctx.fillStyle = greyCat;
    ctx.strokeStyle = '#000000';
    ctx.lineWidth = 1.5;
    
    // Left ear
    ctx.beginPath();
    ctx.moveTo(-width / 2.8, -width / 2.8);
    ctx.lineTo(-width / 2.0, -width * 0.9);
    ctx.lineTo(-width / 6, -width / 2.5);
    ctx.fill();
    ctx.stroke();
    // Inner left ear (pink)
    ctx.fillStyle = '#ffb6c1';
    ctx.beginPath();
    ctx.moveTo(-width / 3.2, -width / 3.2);
    ctx.lineTo(-width / 2.2, -width * 0.8);
    ctx.lineTo(-width / 5, -width / 3.0);
    ctx.fill();
    
    // Right ear
    ctx.fillStyle = greyCat;
    ctx.beginPath();
    ctx.moveTo(width / 6, -width / 2.5);
    ctx.lineTo(width / 2.0, -width * 0.9);
    ctx.lineTo(width / 2.8, -width / 2.8);
    ctx.fill();
    ctx.stroke();
    // Inner right ear (pink)
    ctx.fillStyle = '#ffb6c1';
    ctx.beginPath();
    ctx.moveTo(width / 5, -width / 3.0);
    ctx.lineTo(width / 2.2, -width * 0.8);
    ctx.moveTo(width / 3.2, -width / 3.2);
    ctx.fill();

    // 5. Mario Overalls & Red Shirt (Costume covers lower half of body)
    // Blue Overalls Body
    ctx.fillStyle = marioBlue;
    ctx.strokeStyle = '#000000';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(0, height / 4, width / 2.4, 0, Math.PI, false);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Red undershirt collar row
    ctx.fillStyle = marioRed;
    ctx.beginPath();
    ctx.moveTo(-width/3, 1);
    ctx.quadraticCurveTo(0, height/5, width/3, 1);
    ctx.lineTo(width/3, height/4);
    ctx.quadraticCurveTo(0, height/4 + 2, -width/3, height/4);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Overalls blue straps extending up
    ctx.fillStyle = marioBlue;
    ctx.fillRect(-width/4 - 1.5, 1, 3, height/4);
    ctx.strokeRect(-width/4 - 1.5, 1, 3, height/4);
    ctx.fillRect(width/4 - 1.5, 1, 3, height/4);
    ctx.strokeRect(width/4 - 1.5, 1, 3, height/4);

    // Two Golden Yellow Overalls Buttons!
    ctx.fillStyle = goldYellow;
    ctx.beginPath();
    ctx.arc(-width/4, height/4 - 1, 2, 0, Math.PI*2);
    ctx.arc(width/4, height/4 - 1, 2, 0, Math.PI*2);
    ctx.fill();

    // 6. Mario Red Cap (on top of head)
    ctx.fillStyle = marioRed;
    ctx.strokeStyle = '#000';
    ctx.lineWidth = 1.5;
    // Cap main dome
    ctx.beginPath();
    ctx.arc(0, -width/3, width/3.2, Math.PI, 0);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    
    // Cap visor/brim
    ctx.beginPath();
    ctx.ellipse(0, -width/3 + 1, width/3.1, 3.5, 0, 0, Math.PI*2);
    ctx.fill();
    ctx.stroke();

    // White circle emblem
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(0, -width/3 - 1, 3.5, 0, Math.PI*2);
    ctx.fill();
    ctx.stroke();

    // Red "M" letter
    ctx.fillStyle = marioRed;
    ctx.font = 'bold 4.5px "Press Start 2P", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('M', 0, -width/3 - 0.5);

    // 7. Eyes, Nose, Mouth (Facial details on top)
    ctx.fillStyle = '#000000';
    if (isDead) {
        // Cross eyes 'xx'
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        // Left Cross
        ctx.moveTo(-width / 4 - 3, -width / 6 - 3);
        ctx.lineTo(-width / 4 + 3, -width / 6 + 3);
        ctx.moveTo(-width / 4 + 3, -width / 6 - 3);
        ctx.lineTo(-width / 4 - 3, -width / 6 + 3);
        // Right Cross
        ctx.moveTo(width / 4 - 3, -width / 6 - 3);
        ctx.lineTo(width / 4 + 3, -width / 6 + 3);
        ctx.moveTo(width / 4 + 3, -width / 6 - 3);
        ctx.lineTo(width / 4 - 3, -width / 6 + 3);
        ctx.stroke();
        
        // Sad mouth
        ctx.beginPath();
        ctx.arc(0, width / 6, 3, 0, Math.PI, true);
        ctx.stroke();
    } else {
        // Glowing round eyes matching the cute cat in the photo!
        ctx.fillStyle = '#1c1c1c';
        ctx.beginPath();
        ctx.arc(-width / 4, -width / 8, 3.5, 0, Math.PI * 2);
        ctx.arc(width / 4, -width / 8, 3.5, 0, Math.PI * 2);
        ctx.fill();
        
        // Cute eye highlights (white reflective shine dots)
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(-width / 4 - 1.2, -width / 8 - 1.2, 1.2, 0, Math.PI * 2);
        ctx.arc(width / 4 - 1.2, -width / 8 - 1.2, 1.2, 0, Math.PI * 2);
        ctx.arc(-width / 4 + 1.2, -width / 8 + 1.0, 0.6, 0, Math.PI * 2);
        ctx.arc(width / 4 + 1.2, -width / 8 + 1.0, 0.6, 0, Math.PI * 2);
        ctx.fill();

        // Cute pink cat nose
        ctx.fillStyle = '#ffb6c1';
        ctx.beginPath();
        ctx.moveTo(-1.5, -2);
        ctx.lineTo(1.5, -2);
        ctx.lineTo(0, -0.5);
        ctx.closePath();
        ctx.fill();

        // Cheerful Cat mouth '^ω^'
        ctx.strokeStyle = '#000000';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.arc(-1.5, -0.5, 1.5, Math.PI, 0, true);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(1.5, -0.5, 1.5, Math.PI, 0, true);
        ctx.stroke();
    }

    ctx.restore();
}

// Draw Ground, Bricks, Question, Hidden blocks
function drawBlock(ctx, type, x, y, width, height, triggered = false) {
    ctx.save();
    if (type === 'GROUND') {
        // Earth brick look
        ctx.fillStyle = '#d88b4d';
        ctx.fillRect(x, y, width, height);
        
        ctx.strokeStyle = '#4e1b00';
        ctx.lineWidth = 1.5;
        ctx.strokeRect(x, y, width, height);
        
        // Brick texture seams
        ctx.strokeStyle = '#fcae7c';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(x + 1, y + 1);
        ctx.lineTo(x + width - 1, y + 1);
        ctx.lineTo(x + 1, y + height - 1);
        ctx.stroke();
        
        ctx.strokeStyle = '#8c4e1b';
        ctx.beginPath();
        ctx.moveTo(x + width / 2, y + 1);
        ctx.lineTo(x + width / 2, y + height - 1);
        ctx.moveTo(x + 1, y + height / 2);
        ctx.lineTo(x + width - 1, y + height / 2);
        ctx.stroke();
    } else if (type === 'BRICK') {
        // Destructible brick block
        ctx.fillStyle = triggered ? '#555566' : '#b25329';
        ctx.fillRect(x, y, width, height);
        ctx.strokeStyle = '#000';
        ctx.lineWidth = 1.5;
        ctx.strokeRect(x, y, width, height);
        
        // Brick grid lines
        ctx.strokeStyle = triggered ? '#333' : '#db8158';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(x + 1, y + 5); ctx.lineTo(x + width - 1, y + 5);
        ctx.moveTo(x + 1, y + 15); ctx.lineTo(x + width - 1, y + 15);
        ctx.moveTo(x + 1, y + 25); ctx.lineTo(x + width - 1, y + 25);
        
        ctx.moveTo(x + 10, y + 1); ctx.lineTo(x + 10, y + 5);
        ctx.moveTo(x + 20, y + 5); ctx.lineTo(x + 20, y + 15);
        ctx.moveTo(x + 8, y + 15); ctx.lineTo(x + 8, y + 25);
        ctx.stroke();
    } else if (type === 'QUESTION') {
        // Glowing gold question block
        if (triggered) {
            // Turned empty block
            ctx.fillStyle = '#868e96';
            ctx.fillRect(x, y, width, height);
            ctx.strokeStyle = '#343a40';
            ctx.lineWidth = 1.5;
            ctx.strokeRect(x, y, width, height);
            // Little dot in center
            ctx.fillStyle = '#343a40';
            ctx.fillRect(x + width / 2 - 2, y + height / 2 - 2, 4, 4);
        } else {
            // Shiny neon gold question block
            let pulse = Math.abs(Math.sin(Date.now() * 0.005)) * 0.15;
            ctx.fillStyle = `rgba(255, 204, 0, ${0.85 + pulse})`;
            ctx.fillRect(x, y, width, height);
            ctx.strokeStyle = '#b77c00';
            ctx.lineWidth = 1.5;
            ctx.strokeRect(x, y, width, height);
            
            // Question Mark "?"
            ctx.fillStyle = '#fff';
            ctx.font = 'bold 14px "Press Start 2P"';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText('?', x + width / 2, y + height / 2);
        }
    } else if (type === 'SOLID') {
        // Steel grey solid block
        ctx.fillStyle = '#adb5bd';
        ctx.fillRect(x, y, width, height);
        ctx.strokeStyle = '#495057';
        ctx.lineWidth = 1.5;
        ctx.strokeRect(x, y, width, height);
        
        // 4 Rivets in corner
        ctx.fillStyle = '#495057';
        ctx.fillRect(x + 3, y + 3, 2, 2);
        ctx.fillRect(x + width - 5, y + 3, 2, 2);
        ctx.fillRect(x + 3, y + height - 5, 2, 2);
        ctx.fillRect(x + width - 5, y + height - 5, 2, 2);
    } else if (type === 'PIPE_TOP') {
        // Pipe Entrance (Horizontal flange)
        ctx.fillStyle = '#2b8a3e';
        ctx.fillRect(x, y, width, height);
        ctx.strokeStyle = '#0b2b11';
        ctx.lineWidth = 1.5;
        ctx.strokeRect(x, y, width, height);
        // Highlight shine
        ctx.fillStyle = '#5c3';
        ctx.fillRect(x + 4, y + 2, 4, height - 4);
    } else if (type === 'PIPE_BODY') {
        // Pipe Body
        ctx.fillStyle = '#37b24d';
        ctx.fillRect(x, y, width, height);
        ctx.strokeStyle = '#0b2b11';
        ctx.lineWidth = 1.5;
        ctx.strokeRect(x, y, width, height);
        // Highlight shine
        ctx.fillStyle = '#7c5';
        ctx.fillRect(x + 6, y + 2, 4, height - 4);
    } else if (type === 'LAVA') {
        // Bubbling lava tiles
        let bubble = Math.sin(Date.now() * 0.01 + x) * 3;
        ctx.fillStyle = '#f03e3e';
        ctx.fillRect(x, y + bubble, width, height - bubble + 5);
        ctx.fillStyle = '#e67700';
        ctx.fillRect(x, y + bubble + 4, width, height - bubble + 1);
    }
    ctx.restore();
}

function drawFlagpole(ctx, x, y, height) {
    ctx.save();
    // Metal pole
    ctx.fillStyle = '#ced4da';
    ctx.fillRect(x + 13, y, 4, height);
    ctx.strokeStyle = '#495057';
    ctx.strokeRect(x + 13, y, 4, height);
    
    // Top Ball
    ctx.fillStyle = '#ffd43b';
    ctx.beginPath();
    ctx.arc(x + 15, y - 5, 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Waving White Cat Flag
    let flagWave = Math.sin(Date.now() * 0.005) * 4;
    ctx.fillStyle = '#fff';
    ctx.beginPath();
    ctx.moveTo(x + 17, y + 10);
    ctx.quadraticCurveTo(x + 35, y + 10 + flagWave, x + 50, y + 15);
    ctx.quadraticCurveTo(x + 35, y + 30 + flagWave, x + 17, y + 35);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#000';
    ctx.lineWidth = 1;
    ctx.stroke();

    // Cat Face Emoji on Flag
    ctx.fillStyle = '#000';
    ctx.font = '10px "Noto Sans TC"';
    ctx.fillText('🐱', x + 25, y + 23 + flagWave * 0.5);

    ctx.restore();
}

function drawCheckpoint(ctx, x, y, isActivated) {
    ctx.save();
    // Stand
    ctx.fillStyle = '#868e96';
    ctx.fillRect(x + 12, y + 10, 6, 20);
    ctx.strokeRect(x + 12, y + 10, 6, 20);

    // Glowing Bulb Crystal
    let glow = isActivated ? '#39ff14' : '#ff3b30';
    let pulse = isActivated ? Math.abs(Math.sin(Date.now() * 0.007)) * 8 : 0;
    
    ctx.fillStyle = glow;
    ctx.shadowBlur = pulse + 5;
    ctx.shadowColor = glow;
    ctx.beginPath();
    ctx.arc(x + 15, y + 6, 8, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#000';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    
    ctx.restore();
}

// --- DYNAMIC TRAP DEFINITIONS ---
class BaseEntity {
    constructor(x, y, width, height, type) {
        this.x = x;
        this.y = y;
        this.width = width;
        this.height = height;
        this.type = type; // 'SPIKE', 'ENEMY_BLOB', 'COIN', 'POISON_MUSH', 'PROJECTILE'
        this.vx = 0;
        this.vy = 0;
        this.isDead = false;
        this.triggered = false;
    }
    update() {
        this.x += this.vx;
        this.y += this.vy;
    }
    draw(ctx) {}
}

class StaticSpike extends BaseEntity {
    constructor(x, y, direction = 'UP') {
        super(x, y, 30, 24, 'SPIKE');
        this.direction = direction; // 'UP', 'DOWN', 'LEFT', 'RIGHT'
    }
    draw(ctx) {
        ctx.save();
        ctx.fillStyle = '#ced4da';
        ctx.strokeStyle = '#343a40';
        ctx.lineWidth = 1.5;
        
        ctx.beginPath();
        if (this.direction === 'UP') {
            // Three little spikes side-by-side inside the 30px width
            for (let i = 0; i < 3; i++) {
                let sx = this.x + i * 10;
                ctx.moveTo(sx, this.y + 30);
                ctx.lineTo(sx + 5, this.y + 6);
                ctx.lineTo(sx + 10, this.y + 30);
            }
        } else if (this.direction === 'DOWN') {
            for (let i = 0; i < 3; i++) {
                let sx = this.x + i * 10;
                ctx.moveTo(sx, this.y);
                ctx.lineTo(sx + 5, this.y + 24);
                ctx.lineTo(sx + 10, this.y);
            }
        }
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.restore();
    }
}

// Falling Spike Trap (Spikes hanging on ceiling that fall on proximity)
class FallingSpike extends StaticSpike {
    constructor(x, y, triggerRangeX = 120) {
        super(x, y, 'DOWN');
        this.originalY = y;
        this.triggerRangeX = triggerRangeX;
        this.state = 'IDLE'; // 'IDLE', 'FALLING', 'DONE'
    }
    update() {
        if (this.state === 'IDLE') {
            // Trigger when player gets within range horizontally
            if (player.x > this.x - this.triggerRangeX && player.x < this.x + 30 + 30 && player.y > this.y) {
                this.state = 'FALLING';
                this.vy = 0;
                window.gameAudio.playTrap();
                triggerTrap('ceiling-spikes');
            }
        } else if (this.state === 'FALLING') {
            this.vy += 0.5; // High gravity for spike fall
            this.y += this.vy;
            
            // Check collision with solid tiles
            for (let tile of tiles) {
                if (tile.type !== 'HIDDEN' && tile.isVisible !== false && checkCollision(this, tile)) {
                    this.state = 'DONE';
                    this.vy = 0;
                    this.y = tile.y - this.height; // Rest on ground
                }
            }
            if (this.y > VIEW_HEIGHT + 100) this.state = 'DONE';
        }
    }
}

// Sliding Spike (An innocent spike on the floor that suddenly grows wheels and dashes at player!)
class SlidingSpike extends StaticSpike {
    constructor(x, y, triggerX) {
        super(x, y, 'UP');
        this.triggerX = triggerX;
        this.state = 'IDLE';
    }
    update() {
        if (this.state === 'IDLE') {
            if (player.x > this.triggerX) {
                this.state = 'SLIDING';
                this.vx = -4.5; // Fast glide left
                window.gameAudio.playTrap();
                triggerTrap('moving-spike');
            }
        } else if (this.state === 'SLIDING') {
            this.x += this.vx;
            // Roll wheels animations can be imagined
            if (this.x < 0) this.isDead = true;
        }
    }
    draw(ctx) {
        super.draw(ctx);
        if (this.state === 'SLIDING') {
            // Draw tiny wheels underneath spikes! Funny detail!
            ctx.save();
            ctx.fillStyle = '#000';
            ctx.beginPath();
            ctx.arc(this.x + 5, this.y + 28, 3, 0, Math.PI*2);
            ctx.arc(this.x + 25, this.y + 28, 3, 0, Math.PI*2);
            ctx.fill();
            ctx.restore();
        }
    }
}

// Leaping Blob Rocket Trap (Launches vertically upwards out of pits)
class LeapingBlob extends BaseEntity {
    constructor(x, y, triggerX, launchForce = -11.5) {
        super(x, y, 22, 22, 'ENEMY_BLOB');
        this.triggerX = triggerX;
        this.launchForce = launchForce;
        this.state = 'IDLE';
        this.originalY = y;
    }
    update() {
        if (this.state === 'IDLE') {
            if (player.x > this.triggerX) {
                this.state = 'LAUNCHED';
                this.vy = this.launchForce;
                window.gameAudio.playTrap();
                triggerTrap('leaping-blob');
            }
        } else if (this.state === 'LAUNCHED') {
            this.vy += 0.32; // Normal gravity
            this.y += this.vy;
            
            // If falls back into depth, die
            if (this.y > VIEW_HEIGHT + 150) {
                this.isDead = true;
            }
        }
    }
    draw(ctx) {
        if (this.state === 'IDLE') return; // Invisible inside pit before jump
        
        ctx.save();
        // Rocket trail particles if jumping up!
        if (this.vy < 0) {
            ctx.fillStyle = 'rgba(255, 100, 0, 0.4)';
            ctx.fillRect(this.x + 4, this.y + 20, 14, 10);
        }

        // Draw white round blob
        ctx.fillStyle = '#ffffff';
        ctx.strokeStyle = '#000000';
        ctx.lineWidth = 1.5;
        
        ctx.beginPath();
        ctx.arc(this.x + 11, this.y + 11, 11, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        // Funny simple shock eyes
        ctx.fillStyle = '#000';
        ctx.fillRect(this.x + 6, this.y + 7, 2, 4);
        ctx.fillRect(this.x + 14, this.y + 7, 2, 4);
        // Dumb flat line mouth
        ctx.beginPath();
        ctx.moveTo(this.x + 8, this.y + 15);
        ctx.lineTo(this.x + 14, this.y + 15);
        ctx.stroke();

        ctx.restore();
    }
}

// Standard Blob enemy (Patrols left and right)
class EnemyBlob extends BaseEntity {
    constructor(x, y) {
        super(x, y, 22, 22, 'ENEMY_BLOB');
        this.vx = -1.2; // Slowly walk left
    }
    update() {
        this.vy += GRAVITY;
        this.x += this.vx;
        this.y += this.vy;
        
        // Solid blocks collision response
        for (let tile of tiles) {
            if (tile.type !== 'HIDDEN' && tile.isVisible !== false && checkCollision(this, tile)) {
                // If collision vertical, stand
                if (this.vy > 0 && this.y + this.height - this.vy <= tile.y + 4) {
                    this.y = tile.y - this.height;
                    this.vy = 0;
                } else {
                    // Turn left / right on wall hit
                    this.vx = -this.vx;
                    this.x += this.vx;
                }
            }
        }
        
        // Die if falls out of level
        if (this.y > VIEW_HEIGHT + 100) this.isDead = true;
    }
    draw(ctx) {
        ctx.save();
        ctx.fillStyle = '#f8f9fa';
        ctx.strokeStyle = '#000000';
        ctx.lineWidth = 1.5;
        
        // Draw squishy blob body
        let squish = Math.sin(Date.now() * 0.015) * 1.5;
        ctx.beginPath();
        ctx.ellipse(this.x + 11, this.y + 11 + squish/2, 11, 11 - squish/2, 0, 0, Math.PI*2);
        ctx.fill();
        ctx.stroke();

        // Tiny innocent black dot eyes
        ctx.fillStyle = '#000';
        ctx.beginPath();
        ctx.arc(this.x + 8, this.y + 9, 1.5, 0, Math.PI*2);
        ctx.arc(this.x + 14, this.y + 9, 1.5, 0, Math.PI*2);
        ctx.fill();

        // Cute simple smile
        ctx.strokeStyle = '#000';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.arc(this.x + 11, this.y + 12, 3, 0, Math.PI);
        ctx.stroke();
        
        ctx.restore();
    }
}

// Poisonous Mushroom (Triggered from question block)
class PoisonMushroom extends BaseEntity {
    constructor(x, y) {
        super(x, y - 5, 22, 22, 'POISON_MUSH');
        this.vx = 1.3;
        this.vy = -3.5; // Bounce up out of block initially
    }
    update() {
        this.vy += GRAVITY;
        this.x += this.vx;
        this.y += this.vy;
        
        // Collide with tiles
        for (let tile of tiles) {
            if (tile.type !== 'HIDDEN' && tile.isVisible !== false && checkCollision(this, tile)) {
                if (this.vy > 0 && this.y + this.height - this.vy <= tile.y + 4) {
                    this.y = tile.y - this.height;
                    this.vy = 0;
                } else {
                    this.vx = -this.vx;
                    this.x += this.vx;
                }
            }
        }
        if (this.y > VIEW_HEIGHT + 100) this.isDead = true;
    }
    draw(ctx) {
        ctx.save();
        // Draw Poisonous Mushroom look
        // Cap (Purple with pink neon spots and angry eyes)
        ctx.fillStyle = '#862e9c'; // Deep purple
        ctx.strokeStyle = '#000';
        ctx.lineWidth = 1.5;
        
        ctx.beginPath();
        ctx.arc(this.x + 11, this.y + 10, 11, Math.PI, 0);
        ctx.lineTo(this.x + 22, this.y + 13);
        ctx.lineTo(this.x, this.y + 13);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        
        // Skull pink dots on cap
        ctx.fillStyle = '#ff8787';
        ctx.fillRect(this.x + 4, this.y + 4, 3, 3);
        ctx.fillRect(this.x + 14, this.y + 3, 4, 4);

        // Angry Eyes on Cap
        ctx.lineWidth = 1.5;
        ctx.strokeStyle = '#fff';
        ctx.beginPath();
        ctx.moveTo(this.x + 4, this.y + 8); ctx.lineTo(this.x + 8, this.y + 10);
        ctx.moveTo(this.x + 18, this.y + 8); ctx.lineTo(this.x + 14, this.y + 10);
        ctx.stroke();

        // Stem (White-ish)
        ctx.fillStyle = '#e9ecef';
        ctx.fillRect(this.x + 7, this.y + 13, 8, 9);
        ctx.strokeRect(this.x + 7, this.y + 13, 8, 9);
        
        ctx.restore();
    }
}

// Disintegrating Bridge Tile (Turns red and collapses 200ms after stepped on)
class BreakingTile {
    constructor(x, y) {
        this.x = x;
        this.y = y;
        this.width = 30;
        this.height = 30;
        this.type = 'BREAKING_GROUND';
        this.state = 'SOLID'; // 'SOLID', 'TRIGGERED', 'FALLING', 'DEAD'
        this.color = '#b25329';
        this.shakeOffset = 0;
        this.timer = 0;
        this.vy = 0;
    }
    update() {
        if (this.state === 'TRIGGERED') {
            this.timer++;
            this.shakeOffset = (this.timer % 4 === 0) ? 2 : -2;
            
            // Glow more red
            let ratio = Math.min(1.0, this.timer / 15);
            this.color = interpolateColor('#b25329', '#e03131', ratio);
            
            if (this.timer > 15) { // 250ms
                this.state = 'FALLING';
                this.vy = 1.0;
                window.gameAudio.playTrap();
                triggerTrap('falling-ground');
            }
        } else if (this.state === 'FALLING') {
            this.vy += GRAVITY * 0.7;
            this.y += this.vy;
            this.shakeOffset = 0;
            if (this.y > VIEW_HEIGHT + 100) {
                this.state = 'DEAD';
            }
        }
    }
    draw(ctx) {
        if (this.state === 'DEAD') return;
        
        ctx.save();
        ctx.fillStyle = this.color;
        ctx.fillRect(this.x + this.shakeOffset, this.y, this.width, this.height);
        ctx.strokeStyle = '#000000';
        ctx.lineWidth = 1.5;
        ctx.strokeRect(this.x + this.shakeOffset, this.y, this.width, this.height);
        
        // Draw cracks on decomposing bridge
        ctx.strokeStyle = 'rgba(0,0,0,0.45)';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(this.x + 4 + this.shakeOffset, this.y + 4);
        ctx.lineTo(this.x + 12 + this.shakeOffset, this.y + 18);
        ctx.lineTo(this.x + 25 + this.shakeOffset, this.y + 26);
        ctx.stroke();
        ctx.restore();
    }
}

// Trap Cloud (Turns evil and drops a lightning bolt / death spear)
class CloudLaserTrap extends BaseEntity {
    constructor(x, y, triggerX) {
        super(x, y, 60, 30, 'CLOUD_TRAP');
        this.triggerX = triggerX;
        this.state = 'HAPPY'; // 'HAPPY', 'EVIL', 'LASER_ACTIVE', 'DONE'
        this.animTimer = 0;
        this.laserY = y + 10;
    }
    update() {
        if (this.state === 'HAPPY') {
            if (player.x > this.triggerX) {
                this.state = 'EVIL';
                this.animTimer = 0;
                window.gameAudio.playTrap();
                triggerTrap('sky-fall');
            }
        } else if (this.state === 'EVIL') {
            this.animTimer++;
            if (this.animTimer > 15) { // Spark red warning, then shoot laser!
                this.state = 'LASER_ACTIVE';
                this.animTimer = 0;
                // Add a falling lightning spike spear that vanishes when laser is done!
                let bolt = new BaseEntity(this.x + 15, this.y + 20, 10, VIEW_HEIGHT - this.y, 'SPIKE');
                bolt.life = 40;
                bolt.update = function() {
                    this.life--;
                    if (this.life <= 0) {
                        this.isDead = true;
                    }
                };
                bolt.draw = function(ctx) {
                    ctx.save();
                    // Draw neon crackling laser beam
                    let pulse = Math.abs(Math.sin(Date.now() * 0.05)) * 4;
                    ctx.fillStyle = '#ff0055';
                    ctx.strokeStyle = '#fff';
                    ctx.lineWidth = 2 + pulse;
                    ctx.shadowBlur = 10;
                    ctx.shadowColor = '#ff0055';
                    
                    ctx.beginPath();
                    ctx.moveTo(this.x, this.y);
                    ctx.lineTo(this.x + 5, this.y + 150);
                    ctx.lineTo(this.x - 5, this.y + 300);
                    ctx.lineTo(this.x + 5, this.y + 450);
                    ctx.lineTo(this.x + 10, this.y);
                    ctx.closePath();
                    ctx.fill();
                    ctx.stroke();
                    ctx.restore();
                };
                entities.push(bolt);
            }
        } else if (this.state === 'LASER_ACTIVE') {
            this.animTimer++;
            if (this.animTimer > 40) { // Keep beam for 600ms
                this.state = 'CHASING';
                this.animTimer = 0;
                spawnPopupText(this.x + 30, this.y - 10, "來吧寶貝 💋");
            }
        } else if (this.state === 'CHASING') {
            // Chase the player!
            let dx = (player.x + player.width/2) - (this.x + this.width/2);
            let dy = (player.y + player.height/2) - (this.y + this.height/2);
            let dist = Math.sqrt(dx * dx + dy * dy);
            if (dist > 0) {
                let speed = 2.0; // Chasing speed!
                this.x += (dx / dist) * speed;
                this.y += (dy / dist) * speed;
            }
            // Periodically whisper '來吧寶貝'
            if (Math.random() < 0.015) {
                spawnPopupText(this.x + 30, this.y - 10, "來吧寶貝 💋");
            }
        }
    }
    draw(ctx) {
        drawCloud(ctx, this.x, this.y, 60, 30, 0.9, (this.state !== 'HAPPY'));
    }
}

// Gold Spin Coin
class SpinningCoin extends BaseEntity {
    constructor(x, y) {
        super(x + 5, y + 5, 20, 20, 'COIN');
        this.angle = Math.random() * Math.PI;
    }
    update() {
        this.angle += 0.15;
    }
    draw(ctx) {
        ctx.save();
        let scaleX = Math.abs(Math.sin(this.angle));
        ctx.translate(this.x + 10, this.y + 10);
        ctx.scale(scaleX, 1);
        
        ctx.fillStyle = '#ffd700';
        ctx.strokeStyle = '#b77c00';
        ctx.lineWidth = 1.5;
        
        ctx.beginPath();
        ctx.arc(0, 0, 9, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        
        // Inner detail
        ctx.strokeStyle = '#fff';
        ctx.lineWidth = 1;
        ctx.strokeRect(-2, -5, 4, 10);
        ctx.restore();
    }
}

// Multi Jump Acorn (Grants +1 max jump capacity)
class MultiJumpAcorn extends BaseEntity {
    constructor(x, y) {
        super(x + 4, y - 5, 22, 22, 'ACORN');
        this.vx = 1.1; // Bounces right slowly
        this.vy = -3.5; // Upward initial hop
    }
    update() {
        this.vy += GRAVITY;
        this.x += this.vx;
        this.y += this.vy;
        
        // Collide with tiles
        for (let tile of tiles) {
            if (tile.type !== 'HIDDEN' && tile.isVisible !== false && checkCollision(this, tile)) {
                if (this.vy > 0 && this.y + this.height - this.vy <= tile.y + 4) {
                    this.y = tile.y - this.height;
                    this.vy = 0;
                } else {
                    this.vx = -this.vx;
                    this.x += this.vx;
                }
            }
        }
        if (this.y > VIEW_HEIGHT + 100) this.isDead = true;
    }
    draw(ctx) {
        ctx.save();
        // Draw a cute procedural acorn
        // 1. Nut Body (Warm golden brown)
        ctx.fillStyle = '#b77c00';
        ctx.strokeStyle = '#000000';
        ctx.lineWidth = 1.5;
        
        ctx.beginPath();
        ctx.moveTo(this.x + 11, this.y + 22);
        ctx.bezierCurveTo(this.x, this.y + 15, this.x, this.y + 8, this.x + 11, this.y + 8);
        ctx.bezierCurveTo(this.x + 22, this.y + 8, this.x + 22, this.y + 15, this.x + 11, this.y + 22);
        ctx.fill();
        ctx.stroke();
        
        // 2. Cap (Dark brown semi-circle)
        ctx.fillStyle = '#5c3e0d';
        ctx.beginPath();
        ctx.arc(this.x + 11, this.y + 8, 11, Math.PI, 0);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        
        // 3. Cap Stem
        ctx.strokeStyle = '#5c3e0d';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.moveTo(this.x + 11, this.y + 3);
        ctx.quadraticCurveTo(this.x + 13, this.y + 1, this.x + 14, this.y - 2);
        ctx.stroke();
        
        ctx.restore();
    }
}

// --- COLOR INTERPOLATION HELPERS ---
function interpolateColor(color1, color2, factor) {
    // Basic hex parse
    const parse = c => {
        let hex = c.replace('#', '');
        return [
            parseInt(hex.slice(0, 2), 16),
            parseInt(hex.slice(2, 4), 16),
            parseInt(hex.slice(4, 6), 16)
        ];
    };
    const c1 = parse(color1);
    const c2 = parse(color2);
    
    const r = Math.round(c1[0] + (c2[0] - c1[0]) * factor);
    const g = Math.round(c1[1] + (c2[1] - c1[1]) * factor);
    const b = Math.round(c1[2] + (c2[2] - c1[2]) * factor);
    
    return `rgb(${r}, ${g}, ${b})`;
}

// --- LEVEL INITIALIZER (THE MASTER PLAN) ---
function createLevel() {
    tiles = [];
    entities = [];
    backgroundDecorations = [];
    
    // 1. Compile background decorations procedural patterns
    for (let x = 80; x < 3200; x += 380) {
        backgroundDecorations.push({ type: 'MOUNTAIN', x: x, y: 450 - 60, size: 100 + Math.random() * 60, color: '#40924a' });
        backgroundDecorations.push({ type: 'MOUNTAIN', x: x + 120, y: 450 - 60, size: 70 + Math.random() * 40, color: '#317f3a' });
    }
    for (let x = 50; x < 3200; x += 220) {
        backgroundDecorations.push({ type: 'BUSH', x: x, y: 450 - 60, width: 35 + Math.random() * 30, color: '#137a24' });
    }
    for (let x = 120; x < 3200; x += 450) {
        backgroundDecorations.push({ type: 'CLOUD', x: x, y: 80 + Math.random() * 60, width: 50, height: 25, scale: 0.7 + Math.random() * 0.5 });
    }

    // Helper to push standard solid ground block
    const addGround = (colStart, colCount) => {
        for (let i = 0; i < colCount; i++) {
            let gx = (colStart + i) * TILE_SIZE;
            tiles.push({ x: gx, y: 450 - TILE_SIZE - 30, width: TILE_SIZE, height: TILE_SIZE, type: 'GROUND' });
            tiles.push({ x: gx, y: 450 - TILE_SIZE, width: TILE_SIZE, height: TILE_SIZE, type: 'GROUND' });
        }
    };
    
    const addTile = (col, row, type, extraProps = {}) => {
        let tx = col * TILE_SIZE;
        let ty = row * TILE_SIZE;
        let t = { x: tx, y: ty, width: TILE_SIZE, height: TILE_SIZE, type: type, ...extraProps };
        tiles.push(t);
        return t;
    };

    // --- LEVEL SECTOR DESIGNS ---

    // SECTION 1: Warmup & The Hidden Block pit (0 to col 25, x = 0 - 750)
    addGround(0, 16); // Safe floor starting area
    
    // Floating question and brick blocks
    addTile(6, 9, 'BRICK');
    addTile(7, 9, 'QUESTION', { contains: 'acorn' }); // Spawns the Multi-Jump Acorn!
    addTile(8, 9, 'BRICK');
    
    // Gap 1: col 16, 17 (x = 480 to 540) - Narrower!
    addTile(16, 14, 'LAVA'); addTile(17, 14, 'LAVA');
    addTile(16, 13, 'LAVA'); addTile(17, 13, 'LAVA');
    
    // ** Trap A: Hidden invisible block in mid-air above the pit **
    // It is completely invisible. When player jumps across the gap, they strike it, fall into the lava.
    addTile(17, 10, 'HIDDEN', { isVisible: false, triggered: false });

    // Landing ground after gap
    addGround(18, 14); // Safe floor starts earlier!
    
    // A green pipe
    addTile(22, 11, 'PIPE_TOP');
    addTile(22, 12, 'PIPE_BODY');
    
    // ** Trap B: Question block with Poison Mushroom **
    addTile(25, 9, 'QUESTION', { triggered: false, contains: 'poison-mushroom' });
    
    // Checkpoint 1 (col 31, x = 930)
    addTile(31, 12, 'CHECKPOINT', { isActivated: false });

    // SECTION 2: Ceiling falling spikes (col 32 to 50, x = 960 to 1500)
    addGround(32, 14);
    
    // Normal floating path with second Acorn!
    addTile(34, 9, 'BRICK');
    addTile(35, 9, 'QUESTION', { contains: 'acorn' });
    addTile(36, 9, 'BRICK');
    
    // ** Trap C: Ceiling Spikes hanging at row 6, dropping when passing col 33 **
    entities.push(new FallingSpike(36 * TILE_SIZE, 6 * TILE_SIZE, 120));
    entities.push(new FallingSpike(37 * TILE_SIZE, 6 * TILE_SIZE, 120));
    entities.push(new FallingSpike(38 * TILE_SIZE, 6 * TILE_SIZE, 120));
    
    // Gap 2: col 46, 47 - Narrower!
    addTile(46, 14, 'LAVA'); addTile(47, 14, 'LAVA');
    addTile(46, 13, 'LAVA'); addTile(47, 13, 'LAVA');

    // ** Trap D: Breaking Brittle Bridge over Gap 2 (col 46 to 47) **
    entities.push(new BreakingTile(46 * TILE_SIZE, 12 * TILE_SIZE));
    entities.push(new BreakingTile(47 * TILE_SIZE, 12 * TILE_SIZE));

    addGround(48, 15); // Safe floor starts earlier

    // Checkpoint 2 (col 60, x = 1800)
    addTile(60, 12, 'CHECKPOINT', { isActivated: false });

    // SECTION 3: Underground & Leaping Blob rocket pit (col 63 to 85, x = 1890 - 2550)
    // Gap 3: col 63 to 64 - Narrower!
    addTile(63, 14, 'LAVA'); addTile(64, 14, 'LAVA');
    addTile(63, 13, 'LAVA'); addTile(64, 13, 'LAVA');
    
    // ** Trap E: Rocket leaping blob jumping up from pit 3 **
    entities.push(new LeapingBlob(64 * TILE_SIZE, VIEW_HEIGHT + 30, 61 * TILE_SIZE));

    addGround(65, 17); // Safe floor starts earlier
    
    // ** Trap F: Innocent looking spikes on ground that wheel-dash when you approach **
    entities.push(new SlidingSpike(75 * TILE_SIZE, 11 * TILE_SIZE + 6, 70 * TILE_SIZE));

    // A couple patrol enemies
    entities.push(new EnemyBlob(69 * TILE_SIZE, 11 * TILE_SIZE));
    entities.push(new EnemyBlob(78 * TILE_SIZE, 11 * TILE_SIZE));

    // Question block with third Acorn!
    addTile(71, 9, 'QUESTION', { contains: 'acorn' });

    // Coins scattered
    entities.push(new SpinningCoin(67 * TILE_SIZE, 9 * TILE_SIZE));
    entities.push(new SpinningCoin(68 * TILE_SIZE, 9 * TILE_SIZE));
    entities.push(new SpinningCoin(72 * TILE_SIZE, 9 * TILE_SIZE));

    // SECTION 4: Floating clouds and Flagpole Deception (col 85 to end)
    addGround(82, 12);
    
    // Checkpoint 3 (col 92, x = 2760)
    addTile(92, 12, 'CHECKPOINT', { isActivated: false });

    // ** Trap G: Laughing cloud shooting lightning bolts **
    entities.push(new CloudLaserTrap(87 * TILE_SIZE, 3 * TILE_SIZE, 85 * TILE_SIZE));

    // Gap 4: col 94 to 96 - Narrower!
    addTile(94, 14, 'LAVA'); addTile(95, 14, 'LAVA'); addTile(96, 14, 'LAVA');
    addTile(94, 13, 'LAVA'); addTile(95, 13, 'LAVA'); addTile(96, 13, 'LAVA');

    // Floating island staircase
    addTile(94, 10, 'SOLID');
    addTile(95, 8, 'SOLID');
    addTile(96, 6, 'SOLID');

    // Safe final stretch ground
    addGround(97, 17);
    
    // Flag pole structure (Col 107, x = 3210)
    addTile(107, 4, 'FLAGPOLE_DECOY', { isRealFlag: true }); // We will draw the flag manually using drawFlagpole
    
    // ** Trap H: Flagpole Spike trap! **
    // If player approaches flagpole, an invisible floor spike at col 106 pops up,
    // so they MUST jump directly onto the flag and slide, rather than running to it!
    let flagpoleFloorSpike = new StaticSpike(106 * TILE_SIZE, 12 * TILE_SIZE + 6, 'UP');
    flagpoleFloorSpike.draw = function(ctx) {
        if (!this.triggered) return; // Completely invisible/unrendered before triggered
        StaticSpike.prototype.draw.call(this, ctx);
    };
    flagpoleFloorSpike.update = function() {
        if (!this.triggered && player.x > 105 * TILE_SIZE - 10) {
            this.triggered = true;
            window.gameAudio.playTrap();
            triggerTrap('decoy-flag');
        }
    };
    entities.push(flagpoleFloorSpike);
}

// Spawns poison mushroom on block bump
function spawnPoisonMushroom(x, y) {
    let mush = new PoisonMushroom(x, y);
    entities.push(mush);
    window.gameAudio.playTrap();
}

function spawnMultiJumpAcorn(x, y) {
    let acorn = new MultiJumpAcorn(x, y);
    entities.push(acorn);
    window.gameAudio.playTrap();
}

// --- CONTROLS & PHYSICS SOLVER ---

// --- JUMP VFX AND POPUP HELPERS ---

function spawnJumpParticles(x, y) {
    for (let i = 0; i < 8; i++) {
        particles.push({
            x: x,
            y: y,
            vx: (Math.random() - 0.5) * 3.5,
            vy: (Math.random() - 0.2) * 1.5,
            radius: 2 + Math.random() * 3.5,
            color: '#ffffff',
            alpha: 0.7,
            life: 18 + Math.random() * 12
        });
    }
}

function spawnPopupText(x, y, text) {
    popups.push({
        x: x - 35, // offset center-alignment
        y: y,
        text: text,
        vy: -0.9,
        alpha: 1.0,
        life: 45
    });
}

function collectAcorn() {
    if (player.maxJumps < 5) {
        player.maxJumps++;
        updateJumpsUI();
        spawnPopupText(player.x + player.width/2, player.y - 15, `+1 JUMP 🌰`);
        if (window.gameAudio) {
            window.gameAudio.playCoin();
            setTimeout(() => { if (window.gameAudio) window.gameAudio.playCoin(); }, 120);
        }
    } else {
        killPlayer('太貪心了！吃那麼多橡實，你撐死了！最多只能到五段跳！', 'poison-mush');
    }
}

function updateJumpsUI() {
    const jumpsEl = document.getElementById('player-jumps');
    if (jumpsEl) {
        let icons = '';
        for (let i = 0; i < player.maxJumps; i++) {
            icons += '🌰 ';
        }
        jumpsEl.innerText = `${icons}(${player.maxJumps}段跳)`;
    }
}

function triggerJumpPress() {
    if (player.isDead || !state.isStarted) return;
    
    if (player.onGround) {
        player.vy = JUMP_FORCE;
        player.onGround = false;
        player.jumpCount = 1;
        player.isJumping = true;
        player.jumpHoldTimer = 0;
        window.gameAudio.playJump(1.0);
        spawnJumpParticles(player.x + player.width / 2, player.y + player.height);
    } else if (player.jumpCount < player.maxJumps) {
        // Mid-air jump!
        player.vy = JUMP_FORCE * 0.95;
        player.jumpCount++;
        player.isJumping = true;
        player.jumpHoldTimer = 0;
        
        // Pitch-increase chimes! Double jump = 1.25, triple = 1.45, quad = 1.65, quintuple = 1.85
        const pitchRatio = 1.05 + player.jumpCount * 0.16;
        window.gameAudio.playJump(pitchRatio);
        
        spawnJumpParticles(player.x + player.width / 2, player.y + player.height);
        spawnPopupText(player.x + player.width / 2, player.y - 15, `${player.jumpCount}段跳! 🌰`);
    } else {
        if (player.jumpCount >= 5) {
            killPlayer('哈哈傻逼！飛得高跌得慘，空中嘗試第六次跳躍直接暴斃！', 'sky-fall');
        }
    }
}

// Setup controls listeners
function setupControls() {
    window.addEventListener('keydown', e => {
        const isNewPress = !state.keys[e.code];
        state.keys[e.code] = true;
        
        if (isNewPress && ['Space', 'ArrowUp', 'KeyW'].includes(e.code)) {
            triggerJumpPress();
        }
        
        // Prevent browser scrolling for navigation keys
        if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'KeyW', 'KeyS', 'KeyA', 'KeyD'].includes(e.code)) {
            e.preventDefault();
        }

        // Trigger Instant Respawn or Start on space/enter
        if (isNewPress && (e.code === 'Space' || e.code === 'Enter')) {
            if (!state.isStarted) {
                startGame();
            } else if (player.isDead && player.deathTimer > 40) {
                respawnPlayer();
            }
        }
        
        // 'R' to self destruct / quick reset level
        if (isNewPress && e.code === 'KeyR' && state.isStarted && !player.isDead) {
            killPlayer('快速自我了斷！', 'hidden-block'); // Quick reset
        }
        
        // 'C' to respawn in-place falling from the sky!
        if (isNewPress && e.code === 'KeyC' && state.isStarted) {
            respawnPlayerFromSky();
        }
        
        // 'G' to toggle invincible Starman mode!
        if (isNewPress && e.code === 'KeyG' && state.isStarted && !player.isDead) {
            player.isStarMode = !player.isStarMode;
            if (player.isStarMode) {
                spawnPopupText(player.x + player.width/2, player.y - 15, "無敵星星！⭐");
            } else {
                spawnPopupText(player.x + player.width/2, player.y - 15, "無敵結束！🚫");
            }
        }
        
        // 'U' to toggle gigantic mode!
        if (isNewPress && e.code === 'KeyU' && state.isStarted && !player.isDead) {
            player.isGigantic = !player.isGigantic;
            if (player.isGigantic) {
                player.width = 65;
                player.height = 80;
                player.y -= 40; // Shift up slightly to prevent floor clipping
                spawnPopupText(player.x + player.width/2, player.y - 15, "超級巨無霸！🍄");
            } else {
                player.width = 35;
                player.height = 43;
                spawnPopupText(player.x + player.width/2, player.y - 15, "還原體型 🐱");
            }
        }
    });

    window.addEventListener('keyup', e => {
        state.keys[e.code] = false;
    });

    // High-precision Multi-Touch / Mouse binder helper
    function bindTouchButton(elementId, keyCode) {
        const el = document.getElementById(elementId);
        if (!el) return;
        
        const handleStart = (e) => {
            if (e.cancelable) e.preventDefault();
            
            const isNewPress = !state.keys[keyCode];
            state.keys[keyCode] = true;
            el.classList.add('active');
            
            // Handle Jump trigger immediately on press
            if (isNewPress && ['Space', 'KeyW', 'ArrowUp'].includes(keyCode)) {
                triggerJumpPress();
            }
            
            // Handle start and revive actions
            if (isNewPress && (keyCode === 'Space' || keyCode === 'Enter')) {
                if (!state.isStarted) {
                    startGame();
                } else if (player.isDead && player.deathTimer > 40) {
                    respawnPlayer();
                }
            }
            
            // Handle self-destruct key
            if (isNewPress && keyCode === 'KeyR' && state.isStarted && !player.isDead) {
                killPlayer('快速自我了斷！', 'hidden-block');
            }
        };
        
        const handleEnd = (e) => {
            if (e.cancelable) e.preventDefault();
            state.keys[keyCode] = false;
            el.classList.remove('active');
        };
        
        // Multi-touch events
        el.addEventListener('touchstart', handleStart, { passive: false });
        el.addEventListener('touchend', handleEnd, { passive: false });
        el.addEventListener('touchcancel', handleEnd, { passive: false });
        
        // Mouse fallback for testing on desktop
        el.addEventListener('mousedown', handleStart);
        el.addEventListener('mouseup', handleEnd);
        el.addEventListener('mouseleave', handleEnd);
    }

    // Bind directional keys
    bindTouchButton('btn-touch-w', 'KeyW');
    bindTouchButton('btn-touch-a', 'KeyA');
    bindTouchButton('btn-touch-s', 'KeyS');
    bindTouchButton('btn-touch-d', 'KeyD');

    // Bind action keys
    bindTouchButton('btn-touch-jump', 'Space');
    bindTouchButton('btn-touch-enter', 'Enter');
    bindTouchButton('btn-touch-reset', 'KeyR');

    // Bind floating screen rotate button
    const rotateBtn = document.getElementById('btn-toggle-rotation');
    if (rotateBtn) {
        rotateBtn.addEventListener('click', () => {
            document.body.classList.toggle('forced-landscape');
            // Trigger layout recalculation immediately
            setTimeout(resizeCanvas, 100);
        });
    }
}

function checkCollision(r1, r2) {
    return r1.x < r2.x + r2.width &&
           r1.x + r1.width > r2.x &&
           r1.y < r2.y + r2.height &&
           r1.y + r1.height > r2.y;
}

function updatePhysics() {
    if (player.isDead) {
        player.deathTimer++;
        player.vy += 0.25; // Slow dramatic falling gravity
        player.y += player.vy;
        return;
    }

    player.animFrame++;

    // Starman rainbow stardust particle spawning!
    if (player.isStarMode && Math.random() < 0.4) {
        particles.push({
            x: player.x + Math.random() * player.width,
            y: player.y + Math.random() * player.height,
            vx: (Math.random() - 0.5) * 1.5,
            vy: (Math.random() - 0.5) * 1.5,
            radius: 1.5 + Math.random() * 2.5,
            color: `hsl(${Math.random() * 360}, 100%, 65%)`,
            alpha: 1.0,
            life: 20 + Math.random() * 15
        });
    }

    // Inactivity check: if player doesn't move for too long, they automatically die
    let isMoving = (state.keys['ArrowLeft'] || state.keys['KeyA'] || state.keys['ArrowRight'] || state.keys['KeyD'] || state.keys['Space'] || state.keys['ArrowUp'] || state.keys['KeyW'] || state.keys['ArrowDown'] || state.keys['KeyS']);
    if (isMoving) {
        playerInactivityTimer = 0;
    } else {
        playerInactivityTimer++;
        if (playerInactivityTimer > 240) { // 4 seconds of stillness
            killPlayer('年輕人太虛了！站著不動是在養生嗎？', 'sky-fall');
            return;
        }
    }

    // 1. Horizontal movement
    let targetVx = 0;
    if (state.keys['ArrowLeft'] || state.keys['KeyA']) {
        targetVx = -MAX_WALK_SPEED;
        player.facingLeft = true;
    } else if (state.keys['ArrowRight'] || state.keys['KeyD']) {
        targetVx = MAX_WALK_SPEED;
        player.facingLeft = false;
    }

    // Apply acceleration/drag
    player.vx += (targetVx - player.vx) * WALK_DRAG;
    if (Math.abs(player.vx) < 0.1) player.vx = 0;

    // Apply crouching
    if (state.keys['ArrowDown'] || state.keys['KeyS']) {
        if (!player.isCrouching) {
            player.isCrouching = true;
            if (player.isGigantic) {
                player.height = 55;
                player.y += 25;
            } else {
                player.height = 31;
                player.y += 12; // Adjust position down
            }
        }
    } else {
        if (player.isCrouching) {
            // Check overhead clearance before uncrouching
            let canStand = true;
            let originalHeight = player.isGigantic ? 80 : 43;
            let offset = player.isGigantic ? 25 : 12;
            
            player.height = originalHeight;
            player.y -= offset;
            for (let tile of tiles) {
                if (tile.type !== 'HIDDEN' && checkCollision(player, tile)) {
                    canStand = false;
                }
            }
            if (!canStand) {
                player.isCrouching = true;
                player.height = player.isGigantic ? 55 : 31;
                player.y += offset;
            } else {
                player.isCrouching = false;
            }
        }
    }

    // Split Axis collision detection: 1. Horizontal
    player.x += player.vx;
    
    // Track if player has ever ventured right in this life
    if (player.x > 110) {
        playerHasMovedRight = true;
    }
    
    // Real victory check: if player walks past the left edge of the screen!
    if (player.x < -15) {
        if (!playerHasMovedRight) {
            victoryGame();
        } else {
            killPlayer('此時想回頭？太晚了！你被虛空吞噬。真正的秘密只留給一開始就選擇向左退出的貓。', 'sky-fall');
        }
        return;
    }
    
    for (let tile of tiles) {
        if (tile.isVisible !== false && tile.type !== 'HIDDEN' && checkCollision(player, tile)) {
            if (player.vx > 0) {
                player.x = tile.x - player.width;
            } else if (player.vx < 0) {
                player.x = tile.x + tile.width;
            }
            player.vx = 0;
        }
    }

    // 2. Vertical movement
    // Variable jump height controller (continues to apply upward force if player holds the key)
    if (player.isJumping && (state.keys['Space'] || state.keys['ArrowUp'] || state.keys['KeyW'])) {
        player.jumpHoldTimer++;
        if (player.jumpHoldTimer < MAX_JUMP_HOLD_TIME) {
            player.vy += JUMP_HOLD_BOOST; // Sustain upward boost
        }
    } else {
        player.isJumping = false;
    }

    // Apply gravity
    player.vy += player.isCrouching ? GRAVITY * 1.6 : GRAVITY;
    if (player.vy > MAX_FALL_SPEED) player.vy = MAX_FALL_SPEED;

    // Apply split axis collision detection: 2. Vertical
    player.y += player.vy;
    player.onGround = false;

    // Gigantic sky concussion check
    if (player.isGigantic && player.y < 80) {
        killPlayer('長那麼大隻幹嘛？頭頂到天花板，腦震盪當場去世！', 'sky-fall');
        return;
    }

    // Special Bush Trap at x = 270 (Walk into the second bush near the start)
    if (!bushTrapTriggered && player.x > 250 && player.x < 290 && player.y > 330) {
        bushTrapTriggered = true;
        // Spawn a spike entity inside the bush visually
        entities.push(new StaticSpike(270, 450 - TILE_SIZE - 30, 'UP'));
        window.gameAudio.playTrap();
        killPlayer('沒沒想到吧深藏不露！樹叢裡竟然藏著致命地刺！', 'decoy-flag');
        return;
    }

    // Flagpole check (Decoy win!)
    // Col 107 flag pole center is x = 107 * 30 + 13 = 3223
    if (player.x > 107 * TILE_SIZE - 10 && player.x < 107 * TILE_SIZE + 20 && player.y < 12 * TILE_SIZE) {
        fakeVictoryGame();
        return;
    }

    for (let tile of tiles) {
        // Lava tiles kill immediately!
        if (tile.type === 'LAVA' && checkCollision(player, tile)) {
            killPlayer('熱烈燃燒吧！掉進岩漿中洗了個滾燙熱水澡。', 'falling-ground');
            return;
        }

        // Standard solids
        if (tile.isVisible !== false && checkCollision(player, tile)) {
            // Check block hit from bottom
            if (player.vy < 0 && (player.y + player.vy) <= tile.y + tile.height - 4) {
                player.y = tile.y + tile.height;
                player.vy = 0;
                player.isJumping = false;

                // Trap trigger hidden blocks
                if (tile.type === 'HIDDEN' && !tile.triggered) {
                    tile.triggered = true;
                    tile.isVisible = true;
                    tile.type = 'SOLID'; // Solid steel now!
                    window.gameAudio.playTrap();
                    triggerTrap('hidden-block');
                } else if (tile.type === 'QUESTION' && !tile.triggered) {
                    tile.triggered = true;
                    if (tile.contains === 'poison-mushroom') {
                        spawnPoisonMushroom(tile.x, tile.y);
                    } else if (tile.contains === 'acorn') {
                        spawnMultiJumpAcorn(tile.x, tile.y);
                    } else {
                        killPlayer('還敢貪財啊！連敲擊方塊貪求金幣都要付出生命代價！', 'poison-mush');
                        return;
                    }
                }
            } 
            // Fall landing
            else if (player.vy > 0 && player.y + player.height - player.vy <= tile.y + 4) {
                if (tile.type !== 'HIDDEN') {
                    player.y = tile.y - player.height;
                    
                    // High-weight gigantic crush landing check!
                    if (player.isGigantic && player.vy > 3.0) {
                        killPlayer('巨大化的身體太沉重了！稍微一跳落地就當場骨折暴斃！', 'falling-ground');
                        return;
                    }
                    
                    player.vy = 0;
                    player.onGround = true;
                    player.jumpCount = 0; // Reset multi-jumps on ground contact
                }
            }
        }
    }

    // Checkpoint activation (col 31, 60, 92)
    for (let tile of tiles) {
        if (tile.type === 'CHECKPOINT' && !tile.isActivated && checkCollision(player, tile)) {
            tile.isActivated = true;
            state.checkpoint = { x: tile.x, y: tile.y - 10 };
            document.getElementById('active-checkpoint').innerText = `已存檔 (x: ${tile.x})`;
            document.getElementById('active-checkpoint').style.color = '#39ff14';
            window.gameAudio.playCoin();
        }
    }

    // Falls out of level bottom
    if (player.y > VIEW_HEIGHT) {
        killPlayer('自由落體很完美，可惜地心引力沒有給安全氣囊。', 'falling-ground');
    }
}

// --- UPDATE & RENDER GAME LOOP ---

function updateEntities() {
    // 1. Update and animate active particles
    for (let p of particles) {
        p.x += p.vx;
        p.y += p.vy;
        p.alpha = Math.max(0, p.life / 30); // smooth fade
        p.life--;
    }
    particles = particles.filter(p => p.life > 0);

    // 2. Update and float floating popups
    for (let pop of popups) {
        pop.y += pop.vy;
        pop.alpha = Math.max(0, pop.life / 45);
        pop.life--;
    }
    popups = popups.filter(pop => pop.life > 0);

    if (player.isDead) return;

    for (let ent of entities) {
        ent.update();
        
        // Entity collision with player
        if (checkCollision(player, ent)) {
            if (ent.type === 'SPIKE') {
                killPlayer('撞上了最誠實的鋼針！扎心了，老鐵。', ent.state === 'SLIDING' ? 'moving-spike' : 'ceiling-spikes');
                return;
            } else if (ent.type === 'ENEMY_BLOB') {
                // Mario stomping: if landing from above, kill enemy, else die!
                if (player.vy > 0.5 && player.y + player.height - player.vy <= ent.y + 6) {
                    ent.isDead = true;
                    player.vy = -5.0; // Bounce up
                    window.gameAudio.playCoin();
                } else {
                    killPlayer('小白史萊姆發出了親切的問候，奪去了你的靈魂。', 'leaping-blob');
                    return;
                }
            } else if (ent.type === 'CLOUD_TRAP') {
                if (ent.state === 'CHASING' || ent.state === 'EVIL' || ent.state === 'LASER_ACTIVE') {
                    killPlayer('被熱情的雷射雲緊緊擁抱！來吧寶貝 💋', 'sky-fall');
                    return;
                }
            } else if (ent.type === 'POISON_MUSH') {
                killPlayer('吃了偽裝成成長毒藥的紫色大毒菇！', 'poison-mush');
                return;
            } else if (ent.type === 'ACORN') {
                ent.isDead = true;
                collectAcorn();
            } else if (ent.type === 'COIN') {
                killPlayer('還敢貪財啊！天底下的金幣都是誘人的致命毒藥！', 'poison-mush');
                return;
            }
        }
    }

    // Filter dead entities
    entities = entities.filter(ent => !ent.isDead);
}

// Draw the entire scene
function render() {
    ctx.clearRect(0, 0, VIEW_WIDTH, VIEW_HEIGHT);

    // 1. Smooth Camera Scroll (Lerping)
    let targetCamX = player.x - VIEW_WIDTH * 0.38;
    if (targetCamX < 0) targetCamX = 0;
    if (targetCamX > state.activeLevelWidth - VIEW_WIDTH) targetCamX = state.activeLevelWidth - VIEW_WIDTH;
    cameraX += (targetCamX - cameraX) * 0.1;

    ctx.save();
    ctx.translate(-cameraX, 0);

    // Draw background procedural sky layers
    ctx.fillStyle = '#6b8cff'; // Sky blue
    ctx.fillRect(cameraX, 0, VIEW_WIDTH, VIEW_HEIGHT);

    // Draw mountains, bushes, clouds
    for (let bg of backgroundDecorations) {
        if (bg.type === 'MOUNTAIN') {
            drawMountain(ctx, bg.x, bg.y, bg.size, bg.color);
        } else if (bg.type === 'BUSH') {
            drawBush(ctx, bg.x, bg.y, bg.width, bg.color);
        } else if (bg.type === 'CLOUD') {
            drawCloud(ctx, bg.x, bg.y, bg.width, bg.height, bg.scale);
        }
    }

    // 2. Draw static tiles
    for (let tile of tiles) {
        if (tile.isVisible === false) continue;
        drawBlock(ctx, tile.type, tile.x, tile.y, tile.width, tile.height, tile.triggered);
    }

    // Special Checkpoints rendering
    for (let tile of tiles) {
        if (tile.type === 'CHECKPOINT') {
            drawCheckpoint(ctx, tile.x, tile.y, tile.isActivated);
        }
    }

    // Draw flagpole (Manual)
    drawFlagpole(ctx, 107 * TILE_SIZE, 4 * TILE_SIZE, 8 * TILE_SIZE);

    // 3. Draw entities
    for (let ent of entities) {
        ent.draw(ctx);
    }

    // 4. Draw Player Mario Cat
    drawCat(ctx, player.x, player.y, player.width, player.height, player.facingLeft, !player.onGround, player.isDead);

    // 5. Draw Jump Particles
    for (let p of particles) {
        ctx.save();
        ctx.fillStyle = p.color;
        ctx.globalAlpha = p.alpha;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
    }

    // 6. Draw Floating Popup indicators
    for (let pop of popups) {
        ctx.save();
        ctx.fillStyle = `rgba(255, 255, 255, ${pop.alpha})`;
        ctx.font = 'bold 9px "Press Start 2P", "Outfit", sans-serif';
        ctx.strokeStyle = '#000000';
        ctx.lineWidth = 2.5;
        ctx.strokeText(pop.text, pop.x, pop.y);
        ctx.fillText(pop.text, pop.x, pop.y);
        ctx.restore();
    }

    ctx.restore();
}

// Main tick loop
function gameTick() {
    updatePhysics();
    updateEntities();
    render();
    requestAnimationFrame(gameTick);
}

// --- CORE GAME CONTROL & RESPONSES ---

function startGame() {
    state.isStarted = true;
    document.getElementById('overlay-start').classList.add('hidden');
    window.gameAudio.init();
    window.gameAudio.startBgm();
    
    loadProgress();
    document.getElementById('player-lives').innerText = state.lives;
    document.getElementById('player-deaths').innerText = state.deaths;
    document.getElementById('player-coins').innerText = state.coins;
    
    player.maxJumps = 2;
    player.jumpCount = 0;
    particles = [];
    popups = [];
    updateJumpsUI();
    
    createLevel();
    updateTrapPediaUI();
    
    // Immediate death on starting the game for maximum trolling!
    killPlayer("還敢開始啊！就是要先來死一次", null);
}

function killPlayer(reason, trapType) {
    if (player.isDead) return;
    if (player.isStarMode) return; // Invincible! Bypass death!
    
    player.isDead = true;
    player.deathTimer = 0;
    player.vy = -6.5; // Bounce up dead
    
    state.deaths++;
    state.lives--; // Deplete standard/negative lives
    
    // Save state
    saveProgress();

    // Sound effect
    window.gameAudio.playDeath();

    // Trigger UI updates
    document.getElementById('player-deaths').innerText = state.deaths;
    document.getElementById('player-lives').innerText = state.lives;

    // Display Death Screen
    setTimeout(() => {
        const jokeText = state.trapsDatabase[trapType] ? state.trapsDatabase[trapType].joke : '「人生自古誰無死，多死幾次就習慣了。」';
        document.getElementById('death-joke').innerText = `「${reason}」\n${jokeText}`;
        document.getElementById('overlay-death').classList.remove('hidden');
    }, 900);
}

function respawnPlayer() {
    document.getElementById('overlay-death').classList.add('hidden');
    
    player.isDead = false;
    player.vx = 0;
    player.vy = 0;
    player.deathTimer = 0;
    player.isCrouching = false;
    player.width = 35;
    player.height = 43;
    player.isStarMode = false;
    player.isGigantic = false;
    
    if (state.checkpoint) {
        player.x = state.checkpoint.x;
        player.y = state.checkpoint.y;
    } else {
        player.x = 100;
        player.y = 320;
    }
    
    // Reload level to refresh traps
    bushTrapTriggered = false;
    playerHasMovedRight = false;
    playerInactivityTimer = 0;
    createLevel();
}

function respawnPlayerFromSky() {
    document.getElementById('overlay-death').classList.add('hidden');
    
    player.isDead = false;
    player.vx = 0;
    player.vy = 0;
    player.deathTimer = 0;
    player.isCrouching = false;
    player.width = 35;
    player.height = 43;
    player.isStarMode = false;
    player.isGigantic = false;
    
    // Fall from the very top of the screen at the current x coordinate!
    player.y = -80;
    
    // Reload level to refresh traps
    bushTrapTriggered = false;
    playerHasMovedRight = false;
    playerInactivityTimer = 0;
    createLevel();
    
    spawnPopupText(player.x + player.width/2, 40, "從天而降！🪂");
}

function fakeVictoryGame() {
    window.gameAudio.playClear();
    
    document.getElementById('final-deaths').innerText = state.deaths;
    document.getElementById('final-coins').innerText = state.coins;
    document.getElementById('final-traps').innerText = `${state.unlockedTraps.length} / 8`;
    
    document.getElementById('overlay-victory').classList.remove('hidden');
    
    // Decoy death transition
    setTimeout(() => {
        document.getElementById('overlay-victory').classList.add('hidden');
        if (!hasReachedDecoyFlagpole) {
            hasReachedDecoyFlagpole = true;
            killPlayer('哈哈！摸到旗桿就以為贏了嗎？其實那只是讓你感到絕望的假贏地帶，你中毒身亡了！', 'decoy-flag');
        } else {
            killPlayer('哈哈！摸到旗桿就以為贏了嗎？其實那只是讓你感到絕望的假贏地帶，你中毒身亡了！\n\n提示：真正的出口可能比起點更左。', 'decoy-flag');
        }
    }, 1500);
}

function victoryGame() {
    state.isVictory = true;
    window.gameAudio.playClear();
    
    document.getElementById('final-deaths').innerText = state.deaths;
    document.getElementById('final-coins').innerText = state.coins;
    document.getElementById('final-traps').innerText = `${state.unlockedTraps.length} / 8`;
    
    document.getElementById('overlay-victory').classList.remove('hidden');
}

function triggerTrap(trapType) {
    if (!state.unlockedTraps.includes(trapType)) {
        state.unlockedTraps.push(trapType);
        saveProgress();
        updateTrapPediaUI();
    }
}

// Dynamic Trap-pedia side drawer renderer
function updateTrapPediaUI() {
    const container = document.getElementById('trappedia-container');
    container.innerHTML = '';
    
    let unlockedCount = 0;
    
    for (let key in state.trapsDatabase) {
        const item = state.trapsDatabase[key];
        const isUnlocked = state.unlockedTraps.includes(key);
        
        const card = document.createElement('div');
        card.className = `trap-card ${isUnlocked ? '' : 'locked'}`;
        card.id = `trap-card-${key}`;
        
        const icon = document.createElement('div');
        icon.className = 'trap-icon';
        icon.innerText = isUnlocked ? item.icon : '❓';
        
        const info = document.createElement('div');
        info.className = 'trap-info';
        
        const name = document.createElement('h4');
        name.className = 'trap-name';
        name.innerText = item.name;
        
        const desc = document.createElement('p');
        desc.className = 'trap-desc';
        desc.innerText = isUnlocked ? item.desc : '？？？？？？？？？？';
        
        info.appendChild(name);
        info.appendChild(desc);
        card.appendChild(icon);
        card.appendChild(info);
        container.appendChild(card);
        
        if (isUnlocked) unlockedCount++;
    }
    
    document.getElementById('trappedia-count').innerText = `${unlockedCount} / 8`;
}

// Reset everything (Complete state wipe for clean start)
function fullReset() {
    state.deaths = 0;
    state.coins = 0;
    state.lives = -99;
    state.checkpoint = null;
    state.unlockedTraps = [];
    
    saveProgress();
    
    document.getElementById('player-lives').innerText = state.lives;
    document.getElementById('player-deaths').innerText = state.deaths;
    document.getElementById('player-coins').innerText = state.coins;
    document.getElementById('active-checkpoint').innerText = '無 (起點)';
    document.getElementById('active-checkpoint').style.color = '#a0a5c0';
    
    document.getElementById('overlay-victory').classList.add('hidden');
    document.getElementById('overlay-death').classList.add('hidden');
    
    player.isDead = false;
    player.x = 100;
    player.y = 320;
    player.vx = 0;
    player.vy = 0;
    player.isCrouching = false;
    player.width = 35;
    player.height = 43;
    player.isStarMode = false;
    player.isGigantic = false;
    player.maxJumps = 2; // Restore starting Double Jump!
    player.jumpCount = 0;
    particles = [];
    popups = [];
    updateJumpsUI();
    
    createLevel();
    bushTrapTriggered = false;
    playerHasMovedRight = false;
    playerInactivityTimer = 0;
    flagpoleDeathCount = 0;
    bushDeathCount = 0;
    hasReachedDecoyFlagpole = false;
    updateTrapPediaUI();
    
    window.gameAudio.stopBgm();
    window.gameAudio.startBgm();
}

// --- WEB INTERFACE ASSIGNMENTS ---

function bindInterfaceEvents() {
    // Start Overlay button
    document.getElementById('btn-start-game').addEventListener('click', startGame);
    
    // Respawn button
    document.getElementById('btn-respawn').addEventListener('click', respawnPlayer);
    
    // Victory Replay button
    document.getElementById('btn-replay').addEventListener('click', fullReset);
    
    // Reset levels button
    document.getElementById('btn-restart-level').addEventListener('click', () => {
        if (confirm('確定要徹底重置所有進度與死法圖鑑嗎？')) {
            fullReset();
        }
    });

    // Volume controllers
    const volumeSlider = document.getElementById('volume-slider');
    volumeSlider.addEventListener('input', e => {
        const val = e.target.value;
        window.gameAudio.setVolume(val);
        const valIndicator = document.querySelector('.audio-control-row .slider-val');
        if (valIndicator) {
            valIndicator.innerText = `${val}%`;
        }
    });
    
    document.getElementById('btn-sound-toggle').addEventListener('click', e => {
        const isMuted = window.gameAudio.toggleMute();
        e.target.innerText = isMuted ? '🔇' : '🔊';
    });

    document.getElementById('btn-bgm-toggle').addEventListener('click', () => {
        window.gameAudio.toggleBgm();
    });

    // CRT screen toggle filter
    const toggleCRT = document.getElementById('toggle-crt');
    const crtMonitor = document.getElementById('crt-monitor');
    toggleCRT.addEventListener('change', e => {
        if (e.target.checked) {
            crtMonitor.classList.add('scanlines-active');
        } else {
            crtMonitor.classList.remove('scanlines-active');
        }
    });

    // Smooth Vector rendering toggle filter
    const toggleVector = document.getElementById('toggle-vector');
    toggleVector.addEventListener('change', e => {
        renderSmoothMode = e.target.checked;
        resizeCanvas();
    });
}

// --- INIT APP ENTRY POINT ---
function init() {
    setupControls();
    resizeCanvas();
    bindInterfaceEvents();
    
    // Initial silent render to display preview screen
    createLevel();
    render();
    
    // Trigger tick loop
    requestAnimationFrame(gameTick);
}

// Run init when DOM ready
window.addEventListener('DOMContentLoaded', init);
