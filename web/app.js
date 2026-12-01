// Anki-City Frontend Controller - 2D Side Scrolling
let state = {
    resources: { straw: 999, wood: 999, stone: 999, gold: 999 },
    current_counter: 24,
    cards_per_resource: 24,
    next_resource: 'straw',
    street_lineup: [],
    unlocked_cosmetics: ['default'],
    streak: 0,
    streak_milestone: 0,
    costs: {}
};

// Metadata for building upgrade descriptions
const BUILDINGS_METADATA = {
    HOUSE: {
        name: "House",
        effects: {
            1: "Provides housing for 5 people",
            2: "Provides housing for 15 people",
            3: "Provides housing for 50 people",
            4: "Provides housing for 120 people"
        },
        upgrade_effects: {
            2: "Improves comfort, increases population capacity by +10",
            3: "Spacious stone design, increases population capacity by +35",
            4: "Grand manor style, increases population capacity by +70"
        }
    },
    TOWNHALL: {
        name: "Town Hall",
        effects: {
            1: "Resources awarded every 20 reviews.",
            2: "Speeds up reviews to 19 per resource.",
            3: "Speeds up reviews to 17 per resource.",
            4: "Speeds up reviews to 15 per resource."
        }
    },
    TAVERN: {
        name: "Tavern",
        effects: {
            1: "Unlocks Tavern menu. Trades Straw ➡️ Wood.",
            2: "Unlocks trading Wood ➡️ Stone.",
            3: "Unlocks trading Stone ➡️ Gold.",
            4: "Unlocks reverse resource trading: 1 Gold → 3 Stone and 1 Stone → 2 Wood."
        }
    },
    STRAW_MILL: {
        name: "Straw Mill",
        effects: {
            1: "Grants +5% chance of double Straw.",
            2: "Grants +12% chance of double Straw.",
            3: "Grants +25% chance of double Straw.",
            4: "Grants +40% chance of double Straw."
        }
    },
    SAWMILL: {
        name: "Sawmill",
        effects: {
            1: "Grants +5% chance of double Wood.",
            2: "Grants +12% chance of double Wood.",
            3: "Grants +25% chance of double Wood.",
            4: "Grants +40% chance of double Wood."
        }
    },
    QUARRY: {
        name: "Quarry",
        effects: {
            1: "Grants +5% chance of double Stone.",
            2: "Grants +12% chance of double Stone.",
            3: "Grants +25% chance of double Stone.",
            4: "Grants +40% chance of double Stone."
        }
    },
    GOLD_MINE: {
        name: "Gold Mine",
        effects: {
            1: "Grants +5% chance of double Gold.",
            2: "Grants +12% chance of double Gold.",
            3: "Grants +25% chance of double Gold.",
            4: "Grants +40% chance of double Gold, and increases Gold drop rate to 10%."
        }
    },
    CRAFTING_HUT: {
        name: "Crafting Hut",
        effects: {
            1: "Trains daily artisans to assist you. (Max Level 5)",
            2: "Artisan Level 2 available. Upgrades one random artisan.",
            3: "Artisan Level 2 available. Upgrades one random artisan.",
            4: "Artisan Level 2 available. Upgrades one random artisan.",
            5: "All 4 artisans are now guaranteed Level 2!"
        }
    }
};

// Initial setup when JS loads
document.addEventListener('DOMContentLoaded', () => {
    // QWebChannel can become ready just after DOMContentLoaded. Never show mock
    // resources in Anki while waiting for the real bridge.
    if (document.body.dataset.ankicityHost === 'true' && typeof pycmd !== 'function') {
        const deadline = performance.now() + 10000;
        document.getElementById('app').textContent = 'Loading your city…';
        const connect = () => {
            if (typeof pycmd === 'function') pycmd('ankicity:ready');
            else if (performance.now() < deadline) requestAnimationFrame(connect);
            else document.getElementById('app').textContent = 'Could not load your city. Reopen the dashboard to try again.';
        };
        requestAnimationFrame(connect);
        return;
    }
    // Notify Python backend we are ready to fetch state
    if (typeof pycmd !== 'undefined') {
        pycmd("ankicity:ready");
    } else {
        // Fallback for browser-based sandbox testing
        // Mocking the backend for isolated testing
        state.street_lineup = [
            {id: "HOUSE", tier: 1},
            {id: "HOUSE", tier: 1},
            {id: "SAWMILL", tier: 1},
            {id: "HOUSE", tier: 1},
            {id: "TAVERN", tier: 1},
            {id: "HOUSE", tier: 1},
            {id: "HOUSE", tier: 1},
            {id: "TOWNHALL", tier: 1},
            {id: "HOUSE", tier: 1},
            {id: "HOUSE", tier: 1},
            {id: "STRAW_MILL", tier: 1},
            {id: "QUARRY", tier: 1},
            {id: "HOUSE", tier: 1},
            {id: "HOUSE", tier: 1},
            {id: "GOLD_MINE", tier: 1}
        ];
        state.costs = {
            "HOUSE_lvl2": { straw: 10, wood: 5 },
            "TOWNHALL_lvl2": { wood: 15, stone: 5 }
        };
        renderApp();
    }
});

// Standard Anki listener registered globally
window.onAnkiData = function(command, data) {
    if (command === "state_update") {
        rememberUnlocks(data);
        state = data;
        renderApp();
    } else if (command === "error") {
        showToast(data.message, true);
    } else if (command === "toast") {
        showToast(data.message, false);
    }
};

// Communicate actions to Python with local fallback for sandbox mode
function triggerAction(actionName, payload = {}) {
    if (typeof pycmd !== 'undefined') {
        pycmd(`ankicity:${actionName}:${JSON.stringify(payload)}`);
    } else {
        console.log(`Action: ${actionName}`, payload);
        handleLocalActionFallback(actionName, payload);
    }
}

// Sandbox local simulation handler
function handleLocalActionFallback(action, payload) {
    if (action === "upgrade") {
        const { index } = payload;
        const cell = state.street_lineup[index];
        if (cell && cell.tier < 4) {
            const next_tier = cell.tier + 1;
            const cost_key = `${cell.id}_lvl${next_tier}`;
            const cost = state.costs[cost_key] || {};
            for (const [res, amt] of Object.entries(cost)) {
                state.resources[res] = Math.max(0, (state.resources[res] || 0) - amt);
            }
            cell.tier = next_tier;
            recalculateLocalEfficiency();
            checkLocalMilestones();
            renderApp();
        }
    } else if (action === "trade") {
        const { from_res, to_res } = payload;
        const reverseRules = {
            "gold_stone": { cost: 1, gain: 3 },
            "stone_wood": { cost: 1, gain: 2 }
        };
        const key = `${from_res}_${to_res}`;
        if (reverseRules[key]) {
            const rule = reverseRules[key];
            if (state.resources[from_res] >= rule.cost) {
                state.resources[from_res] -= rule.cost;
                state.resources[to_res] = (state.resources[to_res] || 0) + rule.gain;
                renderApp();
                showToast(`Traded ${rule.cost}x ${from_res} for ${rule.gain}x ${to_res}!`, false);
            }
        } else {
            // Standard trade
            if (state.resources[from_res] >= 3) {
                state.resources[from_res] -= 3;
                state.resources[to_res] = (state.resources[to_res] || 0) + 1;
                renderApp();
                showToast(`Traded 3x ${from_res} for 1x ${to_res}!`, false);
            }
        }
    } else if (action === "claim_milestone") {
        const { threshold } = payload;
        state.pending_milestones = (state.pending_milestones || []).filter(m => m.threshold !== threshold);
        renderApp();
    } else if (action === "hide_dashboard") {
        state.dashboard_visible = false;
        renderApp();
    } else if (action === "restore_dashboard") {
        state.dashboard_visible = true;
        renderApp();
    } else if (action === "set_house_skin") {
        const { index, skin_id } = payload;
        const cell = state.street_lineup[index];
        if (cell && cell.tier === 4) {
            cell.skin = skin_id;
            renderApp();
        }
    } else if (action === "buy_house_skin") {
        const { index, skin_id } = payload;
        const skin_costs = {
            "Skin1": {"straw": 36, "wood": 12, "stone": 2, "gold": 0},
            "Skin2": {"straw": 18, "wood": 6, "stone": 10, "gold": 1},
            "Skin3": {"straw": 12, "wood": 5, "stone": 4, "gold": 5},
            "Skin4": {"straw": 24, "wood": 12, "stone": 6, "gold": 7}
        };
        const cost = skin_costs[skin_id];
        if (cost) {
            let canAfford = true;
            for (const [res, amt] of Object.entries(cost)) {
                if ((state.resources[res] || 0) < amt) canAfford = false;
            }
            if (canAfford) {
                for (const [res, amt] of Object.entries(cost)) {
                    state.resources[res] -= amt;
                }
                if (!state.unlocked_skins) state.unlocked_skins = ["default"];
                if (!state.unlocked_skins.includes(skin_id)) {
                    state.unlocked_skins.push(skin_id);
                }
                if (index !== undefined) {
                    const cell = state.street_lineup[index];
                    if (cell && cell.tier === 4) {
                        cell.skin = skin_id;
                    }
                }
                renderApp();
                showToast("Skin unlocked successfully!", false);
            } else {
                showToast("Cannot afford this skin!", true);
            }
        }
    }
}

function checkLocalMilestones() {
    const pop = getPopulation();
    const lastMilestone = state.last_milestone_claimed || 0;
    if (!state.pending_milestones) state.pending_milestones = [];
    
    let currentThreshold = 100;
    while (currentThreshold <= pop) {
        if (currentThreshold > lastMilestone) {
            const numRewards = 5 + Math.floor((currentThreshold - 100) / 100);
            const rewards = { straw: 0, wood: 0, stone: 0, gold: 0 };
            for (let i = 0; i < numRewards; i++) {
                const r = Math.random();
                if (r < 0.45) rewards.straw++;
                else if (r < 0.80) rewards.wood++;
                else if (r < 0.95) rewards.stone++;
                else rewards.gold++;
            }
            for (const [res, count] of Object.entries(rewards)) {
                state.resources[res] = (state.resources[res] || 0) + count;
            }
            state.pending_milestones.push({
                threshold: currentThreshold,
                rewards: rewards
            });
            state.last_milestone_claimed = currentThreshold;
        }
        currentThreshold += 100;
    }
}

function recalculateLocalEfficiency() {
    let town_hall_tier = 1;
    state.street_lineup.forEach(cell => {
        if (cell.id === "TOWNHALL") {
            town_hall_tier = cell.tier;
        }
    });
    const repsMap = {1: 20, 2: 19, 3: 17, 4: 15};
    state.cards_per_resource = repsMap[town_hall_tier] || 20;
}

// Calculate total population based on street buildings
function getPopulation() {
    let pop = 0;
    state.street_lineup.forEach(cell => {
        if (cell.id === "HOUSE") {
            if (cell.tier === 1) pop += 5;
            else if (cell.tier === 2) pop += 15;
            else if (cell.tier === 3) pop += 50;
            else if (cell.tier === 4) pop += 120;
        } else if (cell.id === "TOWNHALL") {
            if (cell.tier === 1) pop += 10;
            else if (cell.tier === 2) pop += 30;
            else if (cell.tier === 3) pop += 100;
            else if (cell.tier === 4) pop += 250;
        }
        pop += (cell.extra_pop || 0);
    });
    return pop;
}

// Check if resource building upgrade is blocked by population gate
function canUpgradeBuilding(index, nextTier) {
    const cell = state.street_lineup[index];
    const resourceBuildings = new Set(["SAWMILL", "STRAW_MILL", "QUARRY", "GOLD_MINE"]);
    if (!resourceBuildings.has(cell.id)) {
        return { allowed: true, reqPop: 0, currentPop: getPopulation() };
    }
    
    // Count k_other: resource buildings currently at level >= nextTier before upgrade
    const k_other = state.street_lineup.filter(c => resourceBuildings.has(c.id) && c.tier >= nextTier).length;
    
    let reqPop = 0;
    if (nextTier === 2) {
        reqPop = 45 + 10 * k_other;
    } else if (nextTier === 3) {
        reqPop = 120 + 20 * k_other;
    } else if (nextTier === 4) {
        reqPop = 300 + 40 * k_other;
    } else {
        return { allowed: true, reqPop: 0, currentPop: getPopulation() };
    }
    
    const currentPop = getPopulation();
    return {
        allowed: currentPop >= reqPop,
        reqPop: reqPop,
        currentPop: currentPop
    };
}

// Render the application
function renderApp() {
    cleanupForest();
    const oldCity=document.querySelector('.city-viewport');
    if(oldCity)cityScroll=oldCity.scrollLeft;
    const app = document.getElementById('app');
    app.innerHTML = '';

    if (state.dashboard_visible === false) {
        const minimized = document.createElement('div');
        minimized.className = 'minimized-bar';
        minimized.innerHTML = `
            <span class="minimized-text">🌆 Anki-City is hidden</span>
            <button class="hud-btn" id="hud-btn-restore" title="Open City View (Ctrl+Alt+C)">➕ Show City</button>
        `;
        app.appendChild(minimized);
        minimized.querySelector('#hud-btn-restore').addEventListener('click', () => {
            triggerAction("restore_dashboard");
        });
        return;
    }

    // Create HUD
    const hud = document.createElement('div');
    hud.className = 'hud';
    
    // Check if Anki is in night mode to match styling
    if (document.body.classList.contains('nightMode')) {
        hud.classList.add('night');
    }

    const pop = getPopulation();
    const debtHint = res => state.resources[res] < 0 ? 'Undo correction: future earnings repay this balance. Your purchases are preserved.' : res.charAt(0).toUpperCase()+res.slice(1);
    const nextMilestonePop = (Math.floor(pop / 100) + 1) * 100;
    const progress = Math.max(0, Math.min(100, ((state.cards_per_resource - state.current_counter) / state.cards_per_resource) * 100));

    const nextEmojiMap = { straw: '🌾', wood: '🪵', stone: '🪨', gold: '<span class="gold-emoji">🪙</span>' };
    const nextLabel = nextEmojiMap[state.next_resource] || state.next_resource;

    let artisanHtml = '';
    if (state.active_artisan && state.artisan_reviews_remaining > 0) {
        const artName = state.active_artisan.charAt(0).toUpperCase() + state.active_artisan.slice(1);
        const artLvl = state.artisan_levels ? (state.artisan_levels[state.active_artisan] || 1) : 1;
        artisanHtml = `
            <div class="active-artisan-widget" id="hud-btn-crafting" style="cursor: pointer;" title="Click to view Artisan details!">
                <img src="images/characters/${state.active_artisan}.png" class="artisan-thumbnail">
                <div class="artisan-info">
                    <span class="artisan-name">${artName} Lvl ${artLvl} (Active)</span>
                    <span class="artisan-remaining">${state.artisan_reviews_remaining} left</span>
                </div>
            </div>
        `;
    } else if (state.artisan_options && state.artisan_options.length > 0) {
        artisanHtml = `
            <button class="hud-btn pulsing-btn" id="hud-btn-crafting" style="background:#e53e3e; color:white; font-weight:bold; border-color:#e53e3e;" title="Select your daily artisan!">🛠️ Choose Artisan!</button>
        `;
    } else {
        artisanHtml = `
            <button class="hud-btn" id="hud-btn-crafting" style="background:#2f855a; color:white; border-color:#2f855a; font-weight:500;" title="Daily artisan task completed! Click to view details.">🛠️ Completed</button>
        `;
    }

    hud.innerHTML = `
        <div class="hud-resources">
            <div class="resource-item" title="${debtHint('straw')}">🌾 <span>${state.resources.straw}</span></div>
            <div class="resource-item" title="${debtHint('wood')}">🪵 <span>${state.resources.wood}</span></div>
            <div class="resource-item" title="${debtHint('stone')}">🪨 <span>${state.resources.stone}</span></div>
            <div class="resource-item" title="${debtHint('gold')}"><span class="gold-emoji">🪙</span> <span>${state.resources.gold}</span></div>
            <div class="population-container">
                <div class="resource-item" title="Total Population">👥 <span>${pop}</span></div>
                <div class="milestone-forecast">Next Milestone Reward (at Pop ${nextMilestonePop}): ${5 + Math.floor((nextMilestonePop - 100) / 100)}x Resources</div>
            </div>
        </div>
        <div class="hud-center">
            <span>Next: <b>${nextLabel}</b> (${state.current_counter} left)</span>
            <div class="progress-container">
                <div class="progress-bar" style="width: ${progress}%"></div>
            </div>
            <span class="streak-display-btn" id="streak-hud-display" title="Click to view all streak tiers">
                <span class="streak-flame dimmed">🔥</span> <b>0 Ankis</b>
            </span>
        </div>
        ${artisanHtml}
        <div class="hud-actions">
            <button class="hud-btn" id="hud-btn-difficulty" title="Change difficulty">${(state.difficulty || "Choose pace").replace(/^./, c => c.toUpperCase())}</button>
            <button class="hud-btn" id="hud-btn-forest">${forestVisible ? "Village" : "❄ Winter Forest"}</button>
            <button class="hud-btn" id="hud-btn-tavern" title="Trade resources">🍻 Tavern</button>
            <button class="hud-btn" id="hud-btn-hide" title="Hide City Dashboard (Ctrl+Alt+C)">➖ Hide</button>
        </div>
    `;
    
    // Dynamic streak rendering
    const streakDetails = state.streak_details || { streak_50: 0, streak_100: 0, streak_200: 0, streak_500: 0, today_reviews: 0 };
    const todayReviews = streakDetails.today_reviews || 0;
    let flameClass = 'streak-flame dimmed';
    let streakText = `${todayReviews} Ankis`;
    if (todayReviews >= 500 && streakDetails.streak_500 >= 2) {
        flameClass = 'streak-flame active';
        streakText = `${streakDetails.streak_500}d 500 Ankis`;
    } else if (todayReviews >= 200 && streakDetails.streak_200 >= 2) {
        flameClass = 'streak-flame active';
        streakText = `${streakDetails.streak_200}d 200 Ankis`;
    } else if (todayReviews >= 100 && streakDetails.streak_100 >= 2) {
        flameClass = 'streak-flame active';
        streakText = `${streakDetails.streak_100}d 100 Ankis`;
    } else if (todayReviews >= 50 && streakDetails.streak_50 >= 2) {
        flameClass = 'streak-flame active';
        streakText = `${streakDetails.streak_50}d 50 Ankis`;
    }
    
    const streakHUD = hud.querySelector('#streak-hud-display');
    if (streakHUD) {
        streakHUD.innerHTML = `<span class="${flameClass}">🔥</span> <b>${streakText}</b>`;
    }

    app.appendChild(hud);

    // Programmatically bind events for HUD buttons (fixes CSP issues)
    hud.querySelector('#hud-btn-difficulty').onclick=()=>openDifficultyDialog(!state.difficulty);
    hud.querySelector('#hud-btn-forest').onclick=toggleForest;
    hud.querySelector('#hud-btn-tavern').addEventListener('click', openTavernModal);
    hud.querySelector('#hud-btn-hide').addEventListener('click', () => {
        triggerAction("hide_dashboard");
    });
    const craftingBtn = hud.querySelector('#hud-btn-crafting');
    if (craftingBtn) {
        craftingBtn.addEventListener('click', openArtisanActivityModal);
    }
    const streakDisplayBtn = hud.querySelector('#streak-hud-display');
    if (streakDisplayBtn) {
        streakDisplayBtn.addEventListener('click', openStreakOverviewModal);
    }

    // Create Viewport
    const viewport = document.createElement('div');
    viewport.className = 'city-viewport';
    
    // Render 2D Street
    const lineup = state.street_lineup || [];
    lineup.forEach((cell, index) => {
        const slot = document.createElement('div');
        slot.className = 'street-slot';
        slot.dataset.index = index;
        
        const b = document.createElement('img');
        b.className = `building-sprite type-${cell.id} level-${cell.tier}`;
        if (cell.id === 'HOUSE' && cell.tier === 4 && cell.skin && cell.skin !== 'default') {
            b.src = cell.skin === "BirthdaySkin" ? "images/skins/BirthdaySkin-transparent.png" : `images/skins/${cell.skin}.png`;
        } else {
            b.src = `images/${cell.id}_lvl${cell.tier}.png`;
        }
        const metrics=(window.BUILDING_METRICS || {})[`${cell.id}_lvl${cell.tier}`] || {aspect: .6, visible:1, bottom:0};
        const levelHeights=[0,.36,.48,.59,.72,.78];
        const target=(levelHeights[cell.tier] || .72)+(cell.id==='TOWNHALL'?.07:0);
        slot.style.setProperty('--target-height',target);
        slot.style.setProperty('--sprite-aspect',metrics.aspect);
        slot.style.setProperty('--visible-fraction',metrics.visible);
        slot.style.setProperty('--bottom-padding',metrics.bottom);
        if(cell.skin && cell.skin!=='default')slot.style.setProperty('--sprite-aspect',.65);
        b.alt = `${cell.id} Level ${cell.tier}`;
        slot.appendChild(b);
        
        // Vertical spacer to sit precisely on the sand riverbank path
        const spacer = document.createElement('div');
        spacer.className = 'street-slot-spacer';
        slot.appendChild(spacer);
        
        // Capsule badge at the bottom (Hiding street labels to keep streets clean)
        /*
        const badgeName = cell.id.replace('_', ' ');
        const badge = document.createElement('div');
        badge.className = 'building-badge';
        badge.innerText = `${badgeName} Lvl ${cell.tier}`;
        slot.appendChild(badge);
        */
        
        // Inline popover in the sky
        const popover = createInlinePopover(index, cell);
        slot.appendChild(popover);
        
        slot.addEventListener('click', (e) => {
            // Prevent toggling if click is inside popover itself
            if (e.target.closest('.building-popover')) {
                return;
            }
            togglePopover(slot);
        });
        
        viewport.appendChild(slot);
    });
    
    app.appendChild(viewport);

    // Create Resize Handle at the top of the widget
    const resizeHandle = document.createElement('div');
    resizeHandle.className = 'resize-handle';
    app.prepend(resizeHandle);
    setupResizeHandler(resizeHandle);
    
    if(forestVisible)renderForest();
    else {
        observeSceneSize(viewport);
        requestAnimationFrame(()=>{viewport.scrollLeft=cityScroll===null?(viewport.scrollWidth-viewport.clientWidth)/2:cityScroll;});
    }
    if(!state.difficulty && !document.querySelector('.difficulty-dialog')) {
        openDifficultyDialog(true);
        return;
    }

    // Check for pending milestones and display them
    if (state.pending_milestones && state.pending_milestones.length > 0) {
        if (!document.querySelector('.modal-overlay.active')) {
            showMilestoneModal(state.pending_milestones[0]);
        }
    }
}

// A single animation-frame update, stable screen coordinates, one persisted final size.
let isResizing=false, startY=0, startHeight=0, currentHeight=0, resizeFrame=0;
let resizeHandleNode=null, sceneObserver=null;
function observeSceneSize(viewport){
    sceneObserver?.disconnect();
    const update=()=>viewport.style.setProperty('--scene-height',viewport.clientHeight+'px');
    update();
    if(typeof ResizeObserver!=='undefined'){sceneObserver=new ResizeObserver(update);sceneObserver.observe(viewport);}
}
function setupResizeHandler(handle){
    handle.addEventListener('pointerdown', e=>{
        if(e.button!==0)return;
        isResizing=true;startY=e.screenY;startHeight=window.innerHeight;currentHeight=startHeight;
        resizeHandleNode=handle;handle.setPointerCapture(e.pointerId);
        document.body.classList.add('resizing');e.preventDefault();
    });
    handle.addEventListener('pointermove',handleMouseMove);
    handle.addEventListener('pointerup',handleMouseUp);
    handle.addEventListener('pointercancel',handleMouseUp);
    handle.addEventListener('lostpointercapture',handleMouseUp);
}
function handleMouseMove(e){
    if(!isResizing)return;
    currentHeight=Math.round(Math.max(150,Math.min(800,startHeight-(e.screenY-startY))));
    if(!resizeFrame)resizeFrame=requestAnimationFrame(()=>{resizeFrame=0;triggerAction('resize',{height:currentHeight});});
}
function handleMouseUp(){
    if(!isResizing)return;isResizing=false;
    if(resizeFrame)cancelAnimationFrame(resizeFrame);resizeFrame=0;
    document.body.classList.remove('resizing');triggerAction('resize_end',{height:currentHeight});
}
window.addEventListener('blur',handleMouseUp);

// Create inline sky popover
function createInlinePopover(index, cell) {
    const popover = document.createElement('div');
    popover.className = 'building-popover';
    
    const meta = BUILDINGS_METADATA[cell.id] || { name: cell.id.replace('_', ' '), effects: {} };
    
    const title = document.createElement('div');
    title.className = 'popover-title';
    title.innerText = meta.name;
    popover.appendChild(title);
    
    const maxTier = cell.id === 'CRAFTING_HUT' ? 5 : 4;
    
    const subtitle = document.createElement('div');
    subtitle.className = 'popover-subtitle';
    subtitle.innerText = `Current Level: ${cell.tier} / ${maxTier}`;
    popover.appendChild(subtitle);
    
    // Add Crafting Hut Artisan levels info in popover
    if (cell.id === 'CRAFTING_HUT') {
        const levels = state.artisan_levels || { builder: 1, merchant: 1, haggler: 1, alchemist: 1 };
        const artisanLevelsDiv = document.createElement('div');
        artisanLevelsDiv.className = 'artisan-levels-popover';
        artisanLevelsDiv.innerHTML = `
            <div style="font-weight:bold; font-size:11px; margin-bottom: 4px; border-bottom: 1px solid rgba(0,0,0,0.08); padding-bottom: 2px;">👥 Artisan Mastery:</div>
            <div style="display:flex; flex-direction:column; gap:2px; font-size:10px; text-align:left; width:100%; margin-bottom: 6px;">
                <div>🛠️ Builder: Lvl <b>${levels.builder}</b></div>
                <div><span class="gold-emoji">🪙</span> Merchant: Lvl <b>${levels.merchant}</b></div>
                <div>🏷️ Haggler: Lvl <b>${levels.haggler}</b></div>
                <div>🧪 Alchemist: Lvl <b>${levels.alchemist}</b></div>
            </div>
        `;
        popover.appendChild(artisanLevelsDiv);
    }
    
    // Add effect descriptions
    const desc = document.createElement('div');
    desc.style.fontSize = '11px';
    desc.style.margin = '4px 0 8px 0';
    desc.style.lineHeight = '1.3';
    
    const currentEff = meta.effects[cell.tier] || "Basic building.";
    let descHtml = `<div style="opacity: 0.85;"><b>Current:</b> ${currentEff}</div>`;
    
    if (cell.tier < maxTier) {
        const nextEff = (meta.upgrade_effects && meta.upgrade_effects[cell.tier + 1]) || meta.effects[cell.tier + 1];
        descHtml += `<div style="margin-top: 4px; color: #3182ce; font-weight: 500;"><b>Next Level:</b> ${nextEff}</div>`;
    }
    
    // Display permanent Builder bonuses in the popover
    if (cell.extra_pop && cell.extra_pop > 0) {
        descHtml += `<div style="font-size: 10px; color: #48bb78; font-weight: bold; margin-top: 6px;">⚡ Permanent Bonus: +${cell.extra_pop} Population!</div>`;
    }
    if (cell.extra_double && cell.extra_double > 0) {
        const pct = Math.round(cell.extra_double * 100);
        descHtml += `<div style="font-size: 10px; color: #48bb78; font-weight: bold; margin-top: 6px;">⚡ Permanent Bonus: +${pct}% Double Drop Chance!</div>`;
    }
    
    desc.innerHTML = descHtml;
    popover.appendChild(desc);
    
    const costs = state.costs || {};
    
    if (cell.tier < maxTier) {
        const nextTier = cell.tier + 1;
        const cost_key = `${cell.id}_lvl${nextTier}`;
        const quote=state.building_quotes?.[index];
        const cost = quote?.base || costs[cost_key] || {};
        
        // Next Level Preview Thumbnail
        const previewImg = document.createElement('img');
        previewImg.className = 'popover-preview-sprite';
        if (cell.id === 'HOUSE' && nextTier === 4) {
            previewImg.src = 'images/HOUSE_lvl4.png';
        } else {
            previewImg.src = `images/${cell.id}_lvl${nextTier}.png`;
        }
        popover.appendChild(previewImg);
        
        const costContainer = document.createElement('div');
        costContainer.className = 'popover-cost-container';
        
        let canUpgrade = true;
        const emojiMap = { straw: '🌾', wood: '🪵', stone: '🪨', gold: '<span class="gold-emoji">🪙</span>' };
        
        const finalCost=quote?.final || cost;
        const hasDiscount=Object.keys(cost).some(res=>finalCost[res]!==cost[res]);

        const costItems = Object.entries(cost);
        if (costItems.length === 0) {
            costContainer.innerHTML = '<span class="popover-cost-badge">Free</span>';
        } else {
            costItems.forEach(([res, amt]) => {
                const finalAmt=finalCost[res] ?? amt;
                const has = state.resources[res] || 0;
                const isInsufficient = has < finalAmt;
                if (isInsufficient) canUpgrade = false;
                
                const badge = document.createElement('span');
                badge.className = `popover-cost-badge ${isInsufficient ? 'insufficient' : ''}`;
                
                if (hasDiscount && amt > 0 && finalAmt !== amt) {
                    badge.innerHTML = `
                        ${emojiMap[res]} 
                        <span class="struck-cost">${amt}</span> 
                        <span class="discounted-cost">${finalAmt}</span>
                    `;
                } else {
                    badge.innerHTML = `${emojiMap[res]} ${amt}`;
                }
                costContainer.appendChild(badge);
            });
        }
        popover.appendChild(costContainer);
        
        // Add population gate validation
        const gateInfo = canUpgradeBuilding(index, nextTier);
        if (!gateInfo.allowed) {
            canUpgrade = false;
            const warningBadge = document.createElement('div');
            warningBadge.className = 'popover-warning-text';
            warningBadge.innerHTML = `⚠️ Requires 👥 ${gateInfo.reqPop} Pop (Current: ${gateInfo.currentPop})`;
            popover.appendChild(warningBadge);
        }
        
        const upgradeBtn = document.createElement('button');
        upgradeBtn.className = 'popover-btn';
        upgradeBtn.innerText = `Upgrade to Tier ${nextTier}`;
        if (!canUpgrade) {
            upgradeBtn.disabled = true;
        } else {
            upgradeBtn.addEventListener('click', (e) => {
                e.stopPropagation();
                upgradeBuilding(index);
            });
        }
        popover.appendChild(upgradeBtn);
    } else {
        if (cell.id === 'HOUSE') {
            // Render Endgame House Skins tab
            const skinsTitle = document.createElement('div');
            skinsTitle.style.fontWeight = 'bold';
            skinsTitle.style.fontSize = '12px';
            skinsTitle.style.marginTop = '6px';
            skinsTitle.innerText = "🎭 House Skins";
            popover.appendChild(skinsTitle);
            
            const skinsContainer = document.createElement('div');
            skinsContainer.style.display = 'flex';
            skinsContainer.style.flexDirection = 'column';
            skinsContainer.style.gap = '6px';
            skinsContainer.style.width = '100%';
            skinsContainer.style.marginTop = '6px';
            
            const skins = [
                { id: 'default', name: 'Default Lvl 4', cost: {} },
                { id: 'Skin1', name: 'Colourful House', cost: {"straw": 36, "wood": 12, "stone": 2, "gold": 0} },
                { id: 'Skin2', name: 'Observatory House', cost: {"straw": 18, "wood": 6, "stone": 10, "gold": 1} },
                { id: 'Skin3', name: 'Cozy Cottage', cost: {"straw": 12, "wood": 5, "stone": 4, "gold": 5} },
                { id: 'Skin4', name: 'Mansion', cost: {"straw": 24, "wood": 12, "stone": 6, "gold": 7} }
            ];
            
            if (state.has_birthday_skin) {
                skins.push({ id: 'BirthdaySkin', name: 'Birthday Special 🎉', cost: {} });
            }
            
            const unlockedSkins = state.unlocked_skins || ['default'];
            const activeSkin = cell.skin || 'default';
            
            skins.forEach(s => {
                const row = document.createElement('div');
                row.style.display = 'flex';
                row.style.justifyContent = 'space-between';
                row.style.alignItems = 'center';
                row.style.padding = '4px 6px';
                row.style.border = '1px solid rgba(0,0,0,0.06)';
                row.style.borderRadius = '4px';
                row.style.fontSize = '10px';
                row.style.background = 'rgba(0,0,0,0.02)';
                
                if (document.body.classList.contains('nightMode')) {
                    row.style.border = '1px solid rgba(255,255,255,0.08)';
                    row.style.background = 'rgba(255,255,255,0.02)';
                }
                
                const skinLeft = document.createElement('div');
                skinLeft.style.display = 'flex';
                skinLeft.style.alignItems = 'center';
                skinLeft.style.gap = '8px';

                const preview = document.createElement('img');
                preview.style.width = '24px';
                preview.style.height = '24px';
                preview.style.objectFit = 'contain';
                preview.style.borderRadius = '2px';
                preview.style.border = '1px solid rgba(0,0,0,0.1)';
                if (s.id === 'default') {
                    preview.src = 'images/HOUSE_lvl4.png';
                } else {
                    preview.src = s.id === "BirthdaySkin" ? "images/skins/BirthdaySkin-transparent.png" : `images/skins/${s.id}.png`;
                }
                skinLeft.appendChild(preview);

                const label = document.createElement('span');
                label.innerText = s.name;
                label.style.fontWeight = '500';
                skinLeft.appendChild(label);

                row.appendChild(skinLeft);
                
                const rightDiv = document.createElement('div');
                rightDiv.style.display = 'flex';
                rightDiv.style.alignItems = 'center';
                rightDiv.style.gap = '6px';
                
                const isUnlocked = unlockedSkins.includes(s.id);
                const isActive = activeSkin === s.id;
                
                if (isActive) {
                    const activeBadge = document.createElement('span');
                    activeBadge.style.color = '#3182ce';
                    activeBadge.style.fontWeight = 'bold';
                    activeBadge.innerText = 'Active';
                    rightDiv.appendChild(activeBadge);
                } else if (isUnlocked) {
                    const selectBtn = document.createElement('button');
                    selectBtn.className = 'trade-btn';
                    selectBtn.style.padding = '2px 6px';
                    selectBtn.style.fontSize = '9px';
                    selectBtn.innerText = 'Apply';
                    selectBtn.addEventListener('click', (e) => {
                        e.stopPropagation();
                        triggerAction("set_house_skin", { index: index, skin_id: s.id });
                    });
                    rightDiv.appendChild(selectBtn);
                } else {
                    // Show cost and Unlock button
                    const costBadges = document.createElement('div');
                    costBadges.style.display = 'flex';
                    costBadges.style.gap = '3px';
                    
                    let canAfford = true;
                    const emojiMap = { straw: '🌾', wood: '🪵', stone: '🪨', gold: '<span class="gold-emoji">🪙</span>' };
                    
                    Object.entries(s.cost).forEach(([res, amt]) => {
                        if (amt > 0) {
                            const has = state.resources[res] || 0;
                            if (has < amt) canAfford = false;
                            const badge = document.createElement('span');
                            badge.style.opacity = has < amt ? '0.5' : '1';
                            badge.innerHTML = `${emojiMap[res]}${amt}`;
                            costBadges.appendChild(badge);
                        }
                    });
                    rightDiv.appendChild(costBadges);
                    
                    const buyBtn = document.createElement('button');
                    buyBtn.className = 'trade-btn';
                    buyBtn.style.padding = '2px 6px';
                    buyBtn.style.fontSize = '9px';
                    buyBtn.style.background = '#48bb78';
                    buyBtn.innerText = 'Unlock';
                    if (!canAfford) {
                        buyBtn.disabled = true;
                        buyBtn.style.background = '#cbd5e0';
                        buyBtn.style.color = '#718096';
                    } else {
                        buyBtn.addEventListener('click', (e) => {
                            e.stopPropagation();
                            triggerAction("buy_house_skin", { index: index, skin_id: s.id });
                        });
                    }
                    rightDiv.appendChild(buyBtn);
                }
                row.appendChild(rightDiv);
                skinsContainer.appendChild(row);
            });
            popover.appendChild(skinsContainer);
        } else {
            const maxText = document.createElement('div');
            maxText.style.fontSize = '11px';
            maxText.style.fontWeight = 'bold';
            maxText.style.color = '#48bb78';
            maxText.style.margin = '10px 0';
            maxText.innerText = '✨ Maximum level reached! ✨';
            popover.appendChild(maxText);
        }
    }
    
    return popover;
}

// Toggle Popover Active states
function togglePopover(slot) {
    const popover = slot.querySelector('.building-popover');
    const wasActive = popover.classList.contains('active');
    
    // Close other popovers first
    document.querySelectorAll('.building-popover').forEach(p => {
        p.classList.remove('active');
    });
    document.querySelectorAll('.street-slot').forEach(s => {
        s.classList.remove('selected');
    });
    
    if (!wasActive) {
        popover.classList.add('active');
        slot.classList.add('selected');
    }
}

// Close popovers on click outside
document.addEventListener('click', (e) => {
    if (!e.target.closest('.street-slot')) {
        document.querySelectorAll('.building-popover').forEach(p => {
            p.classList.remove('active');
        });
        document.querySelectorAll('.street-slot').forEach(s => {
            s.classList.remove('selected');
        });
    }
});

// Tavern Modal (Marketplace Trading)
function openTavernModal() {
    const tavernCell = state.street_lineup.find(c => c.id === "TAVERN");
    
    const overlay = createOverlay();
    overlay.querySelector('.modal-title').innerText = "Tavern & Trade Hub";

    if (!tavernCell) {
        const emptyDiv = document.createElement('div');
        emptyDiv.style.textAlign = 'center';
        emptyDiv.style.padding = '12px';
        emptyDiv.style.opacity = '0.8';
        emptyDiv.innerHTML = `
            🍻 <b>The Tavern is missing!</b><br><br>
            A Tavern must be present in your street lineup.
        `;
        overlay.querySelector('.modal-body').appendChild(emptyDiv);
    } else {
        const tavernTier = tavernCell.tier;
        const canTradeStraw = state.resources.straw >= 3;
        const canTradeWood = state.resources.wood >= 3;
        const canTradeStone = state.resources.stone >= 3;

        const tradeBox = document.createElement('div');
        tradeBox.className = 'trade-box';
        
        const ratioHeader = document.createElement('div');
        ratioHeader.style.fontSize = '12px';
        ratioHeader.style.fontWeight = 'bold';
        ratioHeader.style.textAlign = 'center';
        ratioHeader.style.marginBottom = '8px';
        ratioHeader.style.opacity = '0.9';
        ratioHeader.innerText = "Trade Ratio: 3:1";
        tradeBox.appendChild(ratioHeader);
        
        const trades = [
            { from: 'straw', to: 'wood', label: '🌾 3x Straw ➡️ 🪵 1x Wood', canTrade: canTradeStraw, reqTier: 1 },
            { from: 'wood', to: 'stone', label: '🪵 3x Wood ➡️ 🪨 1x Stone', canTrade: canTradeWood, reqTier: 2 },
            { from: 'stone', to: 'gold', label: '🪨 3x Stone ➡️ <span class="gold-emoji">🪙</span> 1x Gold', canTrade: canTradeStone, reqTier: 3 },
            { from: 'gold', to: 'stone', label: '<span class="gold-emoji">🪙</span> 1x Gold ➡️ 🪨 3x Stone', canTrade: state.resources.gold >= 1, reqTier: 4 },
            { from: 'stone', to: 'wood', label: '🪨 1x Stone ➡️ 🪵 2x Wood', canTrade: state.resources.stone >= 1, reqTier: 4 }
        ];
        
        trades.forEach(t => {
            const row = document.createElement('div');
            row.className = 'trade-row';
            
            const isLocked = tavernTier < t.reqTier;
            row.innerHTML = `<span>${t.label}</span>`;
            
            const btn = document.createElement('button');
            btn.className = 'trade-btn';
            
            if (isLocked) {
                btn.innerText = `Lvl ${t.reqTier} 🔒`;
                btn.disabled = true;
                btn.title = `Requires Tavern Level ${t.reqTier} to unlock.`;
                row.style.opacity = '0.5';
            } else {
                btn.innerText = 'Trade';
                if (!t.canTrade) {
                    btn.disabled = true;
                } else {
                    btn.addEventListener('click', () => {
                        tradeResource(t.from, t.to);
                        closeOverlay();
                    });
                }
            }
            row.appendChild(btn);
            tradeBox.appendChild(row);
        });
        overlay.querySelector('.modal-body').appendChild(tradeBox);
    }
    
    // Promo/Unlock Code Section (always visible at the bottom of Tavern modal)
    const codeSection = document.createElement('div');
    codeSection.style.marginTop = '16px';
    codeSection.style.paddingTop = '12px';
    codeSection.style.borderTop = '1px solid rgba(0,0,0,0.1)';
    if (document.body.classList.contains('nightMode')) {
        codeSection.style.borderTop = '1px solid rgba(255,255,255,0.1)';
    }
    codeSection.style.display = 'flex';
    codeSection.style.flexDirection = 'column';
    codeSection.style.alignItems = 'center';
    codeSection.style.gap = '8px';

    const codeTitle = document.createElement('div');
    codeTitle.style.fontSize = '11px';
    codeTitle.style.fontWeight = 'bold';
    codeTitle.style.opacity = '0.8';
    codeTitle.innerText = "🔑 Redeem Secret Code";
    codeSection.appendChild(codeTitle);

    const codeInputRow = document.createElement('div');
    codeInputRow.style.display = 'flex';
    codeInputRow.style.gap = '6px';
    codeInputRow.style.width = '100%';
    codeInputRow.style.justifyContent = 'center';

    const codeInput = document.createElement('input');
    codeInput.type = 'text';
    codeInput.placeholder = 'Enter code...';
    codeInput.style.padding = '4px 8px';
    codeInput.style.fontSize = '11px';
    codeInput.style.border = '1px solid rgba(0,0,0,0.15)';
    codeInput.style.borderRadius = '4px';
    codeInput.style.width = '140px';
    codeInput.style.outline = 'none';
    if (document.body.classList.contains('nightMode')) {
        codeInput.style.background = '#2d3748';
        codeInput.style.color = '#fff';
        codeInput.style.border = '1px solid rgba(255,255,255,0.2)';
    }

    const unlockBtn = document.createElement('button');
    unlockBtn.className = 'trade-btn';
    unlockBtn.style.padding = '4px 10px';
    unlockBtn.style.fontSize = '11px';
    unlockBtn.innerText = 'Unlock';

    unlockBtn.addEventListener('click', () => {
        const val = codeInput.value.trim();
        if (val) {
            triggerAction("unlock_birthday_skin", { code: val });
            closeOverlay();
        }
    });

    codeInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
            unlockBtn.click();
        }
    });

    codeInputRow.appendChild(codeInput);
    codeInputRow.appendChild(unlockBtn);
    codeSection.appendChild(codeInputRow);

    overlay.querySelector('.modal-body').appendChild(codeSection);
    
    activateOverlay(overlay);
}

// Helper methods to execute actions
function upgradeBuilding(index) {
    triggerAction("upgrade", { index });
}

function tradeResource(from_res, to_res) {
    triggerAction("trade", { from_res, to_res });
}

// Overlay DOM creation utility
function createOverlay() {
    closeOverlay();

    const overlay = document.createElement('div');
    overlay.className = 'modal-overlay';
    overlay.innerHTML = `
        <div class="modal">
            <div class="modal-header">
                <span class="modal-title">Menu</span>
                <span class="modal-close" id="modal-close-btn">✕</span>
            </div>
            <div class="modal-body"></div>
        </div>
    `;
    
    overlay.querySelector('#modal-close-btn').addEventListener('click', closeOverlay);
    
    // Backdrop / outside click listener
    overlay.addEventListener('click', (e) => {
        if (e.target === overlay) {
            const popoverBtns = overlay.querySelectorAll('.popover-btn');
            let claimBtn = null;
            popoverBtns.forEach(btn => {
                if (!btn.classList.contains('choose-artisan-btn')) {
                    claimBtn = btn;
                }
            });
            if (claimBtn) {
                claimBtn.click();
            } else {
                closeOverlay();
            }
        }
    });
    
    document.body.appendChild(overlay);
    return overlay;
}

function activateOverlay(overlay) {
    setTimeout(() => {
        overlay.classList.add('active');
    }, 10);
}

function closeOverlay() {
    const overlays = document.querySelectorAll('.modal-overlay');
    overlays.forEach(o => {
        o.classList.remove('active');
        setTimeout(() => o.remove(), 200);
    });
}

// Toast Notifications
function showToast(message, isError = false) {
    let toast = document.getElementById('ankicity-toast');
    if (!toast) {
        toast = document.createElement('div');
        toast.id = 'ankicity-toast';
        toast.className = 'toast';
        document.body.appendChild(toast);
    }
    
    toast.innerText = message;
    toast.style.borderColor = isError ? 'rgba(245, 101, 101, 0.4)' : 'rgba(255, 255, 255, 0.1)';
    toast.style.color = isError ? '#feb2b2' : 'white';
    
    toast.classList.add('show');
    setTimeout(() => {
        toast.classList.remove('show');
    }, 2500);
}

function showMilestoneModal(milestone) {
    const overlay = createOverlay();
    overlay.querySelector('.modal-title').innerText = "🎉 Milestone Reward!";
    
    // Hide close button so they must claim it
    overlay.querySelector('#modal-close-btn').style.display = 'none';

    const modalBody = overlay.querySelector('.modal-body');
    modalBody.innerHTML = '';

    const content = document.createElement('div');
    content.style.textAlign = 'center';
    content.style.padding = '8px 0';
    
    const subtitle = document.createElement('div');
    subtitle.style.fontSize = '14px';
    subtitle.style.fontWeight = 'bold';
    subtitle.style.marginBottom = '16px';
    subtitle.innerText = `City population reached ${milestone.threshold}!`;
    content.appendChild(subtitle);

    const numRewards = 5 + Math.floor((milestone.threshold - 100) / 100);
    const desc = document.createElement('div');
    desc.style.fontSize = '12px';
    desc.style.marginBottom = '16px';
    desc.innerText = `You have been awarded ${numRewards} random resources:`;
    content.appendChild(desc);

    const rewardGrid = document.createElement('div');
    rewardGrid.style.display = 'flex';
    rewardGrid.style.justifyContent = 'center';
    rewardGrid.style.gap = '12px';
    rewardGrid.style.marginBottom = '20px';

    const emojiMap = { straw: '🌾', wood: '🪵', stone: '🪨', gold: '<span class="gold-emoji">🪙</span>' };
    const nameMap = { straw: 'Straw', wood: 'Wood', stone: 'Stone', gold: 'Gold' };

    for (const [res, count] of Object.entries(milestone.rewards)) {
        if (count > 0) {
            const card = document.createElement('div');
            card.className = 'reward-card';

            const icon = document.createElement('span');
            icon.style.fontSize = '24px';
            icon.innerHTML = emojiMap[res] || '📦';
            card.appendChild(icon);

            const amountText = document.createElement('span');
            amountText.style.fontWeight = 'bold';
            amountText.style.fontSize = '16px';
            amountText.style.marginTop = '4px';
            amountText.innerText = `+${count}`;
            card.appendChild(amountText);

            const nameText = document.createElement('span');
            nameText.style.fontSize = '10px';
            nameText.style.opacity = '0.75';
            nameText.innerText = nameMap[res] || res;
            card.appendChild(nameText);

            rewardGrid.appendChild(card);
        }
    }
    content.appendChild(rewardGrid);

    const claimBtn = document.createElement('button');
    claimBtn.className = 'popover-btn';
    claimBtn.style.padding = '10px';
    claimBtn.style.fontSize = '14px';
    claimBtn.innerText = "Claim Rewards 🎁";
    claimBtn.addEventListener('click', () => {
        triggerAction("claim_milestone", { threshold: milestone.threshold });
        closeOverlay();
    });
    content.appendChild(claimBtn);

    modalBody.appendChild(content);
    activateOverlay(overlay);
}

function showStreakRewardModal(reward) {
    const overlay = createOverlay();
    overlay.querySelector('.modal-title').innerText = "🎉 Daily Streak Reward!";
    
    // Hide close button so they must claim it
    overlay.querySelector('#modal-close-btn').style.display = 'none';

    const modalBody = overlay.querySelector('.modal-body');
    modalBody.innerHTML = '';

    const content = document.createElement('div');
    content.style.textAlign = 'center';
    content.style.padding = '8px 0';
    
    const subtitle = document.createElement('div');
    subtitle.style.fontSize = '14px';
    subtitle.style.fontWeight = 'bold';
    subtitle.style.marginBottom = '16px';
    subtitle.innerText = `Consecutive learning streak: ${reward.streak} days! 🔥`;
    content.appendChild(subtitle);

    const desc = document.createElement('div');
    desc.style.fontSize = '12px';
    desc.style.marginBottom = '16px';
    const total = Object.values(reward.rewards).reduce((a, b) => a + b, 0);
    desc.innerText = `You have been awarded ${total} free resources:`;
    content.appendChild(desc);

    const rewardGrid = document.createElement('div');
    rewardGrid.style.display = 'flex';
    rewardGrid.style.justifyContent = 'center';
    rewardGrid.style.gap = '12px';
    rewardGrid.style.marginBottom = '20px';

    const emojiMap = { straw: '🌾', wood: '🪵', stone: '🪨', gold: '<span class="gold-emoji">🪙</span>' };
    const nameMap = { straw: 'Straw', wood: 'Wood', stone: 'Stone', gold: 'Gold' };

    for (const [res, count] of Object.entries(reward.rewards)) {
        if (count > 0) {
            const card = document.createElement('div');
            card.className = 'reward-card';

            const icon = document.createElement('span');
            icon.style.fontSize = '24px';
            icon.innerHTML = emojiMap[res] || '📦';
            card.appendChild(icon);

            const amountText = document.createElement('span');
            amountText.style.fontWeight = 'bold';
            amountText.style.fontSize = '16px';
            amountText.style.marginTop = '4px';
            amountText.innerText = `+${count}`;
            card.appendChild(amountText);

            const nameText = document.createElement('span');
            nameText.style.fontSize = '10px';
            nameText.style.opacity = '0.75';
            nameText.innerText = nameMap[res] || res;
            card.appendChild(nameText);

            rewardGrid.appendChild(card);
        }
    }
    content.appendChild(rewardGrid);

    const claimBtn = document.createElement('button');
    claimBtn.className = 'popover-btn';
    claimBtn.style.padding = '10px';
    claimBtn.style.fontSize = '14px';
    claimBtn.innerText = "Claim Rewards 🎁";
    claimBtn.addEventListener('click', () => {
        triggerAction("claim_streak_reward");
        closeOverlay();
    });
    content.appendChild(claimBtn);

    modalBody.appendChild(content);
    activateOverlay(overlay);
}

function openStreakOverviewModal() {
    const streakDetails = state.streak_details || { streak_50: 0, streak_100: 0, streak_200: 0, streak_500: 0, today_reviews: 0 };
    const overlay = createOverlay();
    overlay.querySelector('.modal-title').innerText = "🔥 Streak Overview";
    
    const modalBody = overlay.querySelector('.modal-body');
    modalBody.innerHTML = '';
    
    const content = document.createElement('div');
    content.style.textAlign = 'center';
    content.style.padding = '8px 0';
    
    const subtitle = document.createElement('div');
    subtitle.style.fontSize = '13px';
    subtitle.style.marginBottom = '20px';
    subtitle.style.lineHeight = '1.5';
    subtitle.innerHTML = `
        <div style="font-size:15px; font-weight:bold; margin-bottom:12px;">Your streak milestones:</div>
        <div style="display:flex; flex-direction:column; gap:8px; text-align:left; width:fit-content; margin:0 auto; font-size:14px;">
            <div>🔥 <b>50 Ankis:</b> ${streakDetails.streak_50}d</div>
            <div>🔥 <b>100 Ankis:</b> ${streakDetails.streak_100}d</div>
            <div>🔥 <b>200 Ankis:</b> ${streakDetails.streak_200}d</div>
            <div>🔥 <b>500 Ankis:</b> ${streakDetails.streak_500}d</div>
        </div>
    `;
    content.appendChild(subtitle);
    
    const closeBtn = document.createElement('button');
    closeBtn.className = 'popover-btn';
    closeBtn.innerText = "Close";
    closeBtn.addEventListener('click', closeOverlay);
    content.appendChild(closeBtn);
    
    modalBody.appendChild(content);
    activateOverlay(overlay);
}

function getArtisanAbilities(id, lvl) {
    if (id === 'builder') {
        return lvl === 2 
            ? "After 100 reviews, permanently improves a random House (+5 population) or production building, such as a Sawmill (+2 percentage points of double-drop chance)."
            : "After 100 reviews, permanently improves a random House (+2 population) or production building, such as a Sawmill (+1 percentage point of double-drop chance).";
    } else if (id === 'merchant') {
        return lvl === 2
            ? "After 100 and 200 reviews, awards 2 random resource drops."
            : "After 100 and 200 reviews, awards 1 random resource drop.";
    } else if (id === 'haggler') {
        return lvl === 2
            ? "After 100 reviews, secures a 15% upgrade discount on one eligible building upgrade. Maximum-level buildings are excluded."
            : "After 100 reviews, secures a 10% upgrade discount on one eligible building upgrade. Maximum-level buildings are excluded.";
    } else if (id === 'alchemist') {
        return lvl === 2
            ? "After 100 reviews, transmutes 1x Straw ➔ 1x Gold."
            : "After 100 reviews, transmutes 1x Straw ➔ 1x Stone.";
    }
    return "";
}

function openArtisanActivityModal() {
    const overlay = createOverlay();
    overlay.querySelector('.modal-title').innerText = "🧙 Artisan Activity Panel";
    
    const modal = overlay.querySelector('.modal');
    modal.style.width = '680px';
    modal.style.maxWidth = '95%';
    
    const modalBody = overlay.querySelector('.modal-body');
    modalBody.innerHTML = '';
    
    const container = document.createElement('div');
    container.className = 'artisan-draw-container';
    
    const artisans = ["builder", "merchant", "haggler", "alchemist"];
    
    let currentUiState = 3;
    if (state.active_artisan) {
        currentUiState = 2;
    } else if (state.artisan_options && state.artisan_options.length > 0) {
        currentUiState = 1;
    }
    
    artisans.forEach(artId => {
        const card = document.createElement('div');
        card.className = 'artisan-card';
        
        const lvl = state.artisan_levels ? (state.artisan_levels[artId] || 1) : 1;
        const artName = artId.charAt(0).toUpperCase() + artId.slice(1);
        const ability = getArtisanAbilities(artId, lvl);
        
        let statusLabel = '';
        let buttonText = 'Choose';
        let buttonDisabled = false;
        
        if (currentUiState === 1) {
            const isChosenYesterday = state.last_chosen_artisan === artId;
            if (isChosenYesterday) {
                card.style.opacity = '0.65';
                card.style.filter = 'grayscale(50%)';
                statusLabel = '<div style="font-size: 10px; color: #e53e3e; font-weight: bold; margin-top: 4px;">Chosen Yesterday</div>';
                buttonText = 'Unavailable';
                buttonDisabled = true;
            } else {
                buttonText = 'Choose';
                buttonDisabled = false;
            }
        } else if (currentUiState === 2) {
            const isActive = state.active_artisan === artId;
            if (isActive) {
                card.style.border = '2px solid #3182ce';
                card.style.boxShadow = '0 0 10px rgba(49, 130, 206, 0.4)';
                statusLabel = '<div style="font-size: 10px; color: #3182ce; font-weight: bold; margin-top: 4px;">Active</div>';
                buttonText = 'Active';
                buttonDisabled = true;
            } else {
                card.style.opacity = '0.4';
                card.style.filter = 'grayscale(80%)';
                statusLabel = '<div style="font-size: 10px; color: #718096; font-weight: bold; margin-top: 4px;">Locked</div>';
                buttonText = 'Locked';
                buttonDisabled = true;
            }
        } else if (currentUiState === 3) {
            const isCompletedToday = state.last_chosen_artisan === artId;
            if (isCompletedToday) {
                card.style.border = '2px solid #38a169';
                card.style.boxShadow = '0 0 10px rgba(56, 161, 105, 0.4)';
                statusLabel = '<div style="font-size: 10px; color: #38a169; font-weight: bold; margin-top: 4px;">Completed / Worked Today</div>';
                buttonText = 'Completed';
                buttonDisabled = true;
            } else {
                buttonText = 'Unavailable';
                buttonDisabled = true;
            }
        }
        
        card.innerHTML = `
            <div class="artisan-card-badge">Lvl ${lvl}</div>
            <img src="images/characters/${artId}.png" class="artisan-card-img">
            <div class="artisan-card-name">${artName}</div>
            <div class="artisan-card-desc">${ability}</div>
            ${statusLabel}
        `;
        
        const chooseBtn = document.createElement('button');
        chooseBtn.className = 'popover-btn choose-artisan-btn';
        chooseBtn.innerText = buttonText;
        if (buttonDisabled) {
            chooseBtn.disabled = true;
            chooseBtn.style.background = '#a0aec0';
            chooseBtn.style.cursor = 'not-allowed';
        } else {
            chooseBtn.addEventListener('click', () => {
                triggerAction('select_artisan', { artisan_id: artId });
                closeOverlay();
            });
        }
        card.appendChild(chooseBtn);
        container.appendChild(card);
    });
    
    modalBody.appendChild(container);
    activateOverlay(overlay);
}
