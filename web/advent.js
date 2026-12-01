/* Seasonal scene: configuration, finite interactions and independent weather layers. */
const ADVENT_DAYS = [
 ['Doghouse & dog','dog',[]], ['Friendly snowman','snowman',[]], ['Snowy owl','owl',[]],
 ['Child in blue','child-blue',[]], ['Wooden sled','sled',[2]], ['Reindeer','reindeer',[]],
 ['Squirrel','squirrel',[]], ['Warm cabin lights','cabin',[]], ['Child in red','child-red',[4]],
 ['Ice-skating girl','skater',[]], ['Elf & oversized gift','elf',[]], ['Decorated Christmas tree','pine',[]],
 ['Gentle snowfall','snow',[]], ['People at a fire barrel','fire',[]], ['Snowball fight','child-blue',[4,9]],
 ['Gingerbread cabin','cabin',[8]], ['Bird feeder','feeder',[]], ['Tree with a scarf','scarf-tree',[]],
 ['Shooting stars','stars',[]], ['Skating mishap','skater',[10]], ['Snowman sled ride','snowman',[2,5]],
 ['Sparkling icicles','icicles',[]], ['A red reindeer nose','reindeer',[6]], ['Santa in the sky','santa',[]]
].map(([name,target,dependencies],i)=>({day:i+1,name,target,dependencies}));
// Bounding boxes measured in pixels from the 1200×401 arranged reference.
// A common scene coordinate system keeps the sprites registered during resize.
const FOREST_REFERENCE_WIDTH = 1200;
const FOREST_REFERENCE_HEIGHT = 401;
const FOREST_OBJECTS = [
 {id:'cabin',day:0,asset:'cabin-baked',x:950,y:140,w:243,h:159,z:3,variants:[[8,'cabin-baked-lit'],[16,'cabin-reference-gingerbread']]},
 {id:'pine',day:0,asset:'pine',x:466,y:141,w:121,h:150,z:2,variants:[[12,'pine-decorated']]},
 {id:'scarf-tree',day:0,asset:'empty-tree',x:17,y:140,w:51,h:70,z:2,variants:[[18,'scarf-reference']]},
 {id:'doghouse',day:1,asset:'doghouse',x:68,y:219,w:75,h:70,z:4,replayDays:[1]},
 {id:'dog',day:1,asset:'dog',x:112,y:250,w:35,h:39,z:5},
 {id:'snowman',day:2,asset:'snowman',x:270,y:233,w:70,h:64,z:5},
 {id:'owl',day:3,asset:'owl',x:89,y:52,w:29,h:36,z:4},
 {id:'child-blue',day:4,asset:'child-blue',x:240,y:280,w:75,h:81,z:5},
 {id:'sled',day:5,asset:'sled',x:345,y:243,w:45,h:56,z:6,replayDays:[5,21]},
 {id:'reindeer',day:6,asset:'reindeer',x:831,y:220,w:67,h:85,z:5},
 {id:'squirrel',day:7,asset:'squirrel',x:913,y:295,w:49,h:35,z:5},
 {id:'child-red',day:9,asset:'child-red',x:383,y:285,w:66,h:75,z:5,replayDays:[9,15]},
 {id:'skater',day:10,asset:'skater',x:730,y:245,w:65,h:78,z:5},
 {id:'elf',day:11,asset:'elf',x:520,y:277,w:94,h:83,z:6},
 {id:'fire',day:14,asset:'fire',x:593,y:212,w:117,h:75,z:6},
 {id:'feeder',day:17,asset:'feeder',x:211,y:185,w:58,h:101,z:3},
 {id:'santa',day:24,asset:'santa',x:693,y:11,w:238,h:68,z:8}
];
let forestVisible = false;
let forestTransition = false;
let forestSeen = new Set();
let forestSeenYear = null;
let forestAnimationQueue = [];
const forestTimers = new Set();
const forestAnimations = new Set();
const forestLocks = new Set();
let weatherCancel = null;
let forestObserver=null;
let cityScroll = null;
let forestScroll = 0;
const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
function later(fn, ms) {const t=setTimeout(()=>{forestTimers.delete(t);fn();},ms);forestTimers.add(t);return t;}
function completedDays() {return new Set((state.advent?.completed || []).map(r=>r.day));}
function cleanupForest() {
    for (const stop of forestRuns) stop();
    forestObserver?.disconnect();
    forestTimers.forEach(clearTimeout); forestTimers.clear();
    forestAnimations.forEach(a=>a.cancel()); forestAnimations.clear(); forestLocks.clear();
    if(weatherCancel) weatherCancel(); weatherCancel=null;
}
function rememberUnlocks(data) {
    const a=data.advent;if(!a)return;
    const current=new Set(a.completed.map(r=>r.day));
    // Initial load replays persisted unlocks once on first visit in this session.
    if(forestSeenYear!==a.year){forestSeen=new Set();forestSeenYear=a.year;forestAnimationQueue=[];}
    for(const day of (a.pending_animations || []))if(!forestAnimationQueue.includes(day))forestAnimationQueue.push(day);
    forestSeen=current;
    forestAnimationQueue=forestAnimationQueue.filter(day=>current.has(day));
}
function makeSprite(asset, className='forest-sprite') {
    const spec=(window.FOREST_ASSETS || {})[asset];
    const wrapper=document.createElement('span');wrapper.className=className;
    if(!spec){wrapper.dataset.missing=asset;return wrapper;}
    const [x,y,w,h]=spec.rect;wrapper.style.aspectRatio=`${w} / ${h}`;
    const image=document.createElement('img');image.src=spec.src;image.alt='';image.draggable=false;
    image.style.width=`${spec.width/w*100}%`;image.style.height=`${spec.height/h*100}%`;
    image.style.left=`${-x/w*100}%`;image.style.top=`${-y/h*100}%`;
    image.onerror=()=>{wrapper.classList.add('asset-unavailable');wrapper.title='Artwork needs refinement';};
    wrapper.appendChild(image);return wrapper;
}
function forestAsset(o,done){let asset=o.asset;(o.variants||[]).forEach(([day,a])=>{if(done.has(day))asset=a;});return asset;}
function renderForest() {
    const viewport=document.querySelector('.city-viewport');if(!viewport)return;
    viewport.className='forest-viewport';viewport.innerHTML='';
    const scene=document.createElement('div');scene.className='winter-scene';
    scene.setAttribute('aria-label','Interactive Winter Forest');
    const done=completedDays();
    FOREST_OBJECTS.forEach(o=>{
        if(o.day&&!done.has(o.day))return;
        const node=document.createElement('button');node.className='forest-object';node.dataset.object=o.id;
        const relevant=ADVENT_DAYS.filter(d=>(o.replayDays ? o.replayDays.includes(d.day) : d.target === o.id)&&done.has(d.day)).pop();
        node.title=relevant?`${relevant.name} — click to replay`:o.id.replace(/-/g,' ');
        node.setAttribute('aria-label',node.title);
        node.style.left=`${o.x / FOREST_REFERENCE_WIDTH * 100}%`;
        node.style.top=`${o.y / FOREST_REFERENCE_HEIGHT * 100}%`;
        node.style.width=`${o.w / FOREST_REFERENCE_WIDTH * 100}%`;
        node.style.height=`${o.h / FOREST_REFERENCE_HEIGHT * 100}%`;
        node.style.zIndex=o.z;
        const asset=forestAsset(o,done);
        if (asset.startsWith('cabin-baked')) {
            if (asset.endsWith('-lit')) {
                const windows=document.createElement('span');
                windows.className='forest-cabin-windows';
                windows.innerHTML='<i></i><i></i><i></i><i></i>';
                node.appendChild(windows);
            }
        } else if (asset !== 'empty-tree') {
            const sprite=makeSprite(asset);
            if (asset === 'cabin-reference-gingerbread' || asset === 'scarf-reference') {
                sprite.classList.add(asset);
            } else {
                const [,,width,height]=window.FOREST_ASSETS[asset].rect;
                const factor=Math.min(o.w/width,o.h/height);
                sprite.style.width=`${width*factor/o.w*100}%`;
                sprite.style.height=`${height*factor/o.h*100}%`;
            }
            node.appendChild(sprite);
        }
        if(o.id==='reindeer'&&done.has(23)){const nose=document.createElement('span');nose.className='red-nose';node.appendChild(nose);}
        if(relevant)node.addEventListener('click',()=>playAdvent(relevant.day));
        else node.disabled=true;
        scene.appendChild(node);
    });
    if(done.has(22)){
        for(const [x,y] of [[6.2,21.5],[8.6,22.7]]){const ice=document.createElement('button');ice.className='forest-icicles';ice.style.left=x+'%';ice.style.top=y+'%';ice.title='Sparkle icicles';ice.innerHTML='<span class="icicle-cluster"></span>';ice.onclick=()=>playAdvent(22);scene.appendChild(ice);}
    }
    viewport.appendChild(scene);
    const resize=()=>scene.style.setProperty('--forest-height',viewport.clientHeight+'px');resize();
    if(typeof ResizeObserver!=='undefined'){forestObserver=new ResizeObserver(resize);forestObserver.observe(viewport);}
    viewport.scrollLeft=forestScroll;viewport.onscroll=()=>{forestScroll=viewport.scrollLeft;};
    const panel=document.createElement('details');panel.className='advent-panel';
    const a=state.advent||{completed:[],required:25,progress:0,available:0,next_day:1};
    const next=ADVENT_DAYS[a.next_day-1];const locked=a.next_day>a.available;
    const summary=document.createElement('summary');
    summary.textContent=`❄ ${a.completed.length}/24 · ${!next?'A forest full of Christmas':!a.in_season?'Returns December 1':locked?`Day ${a.next_day} opens December ${a.next_day}`:`Day ${a.next_day} · ${Number(a.progress.toFixed(1))}/${a.required} reviews`}`;
    panel.appendChild(summary);
    const title=document.createElement('p');title.textContent=next?`Next: ${next.name}`:'Santa has arrived. Click any object to replay its story.';panel.appendChild(title);
    const grid=document.createElement('div');grid.className='advent-grid';
    ADVENT_DAYS.forEach(d=>{const btn=document.createElement('button');btn.textContent=d.day;btn.title=d.name;
        btn.className=done.has(d.day)?'completed':d.day>a.available?'date-locked':'available';
        btn.disabled=!done.has(d.day);btn.onclick=()=>playAdvent(d.day);grid.appendChild(btn);});
    panel.appendChild(grid);
    const note=document.createElement('small');note.textContent='Complete days in order. Each day grants 1 weighted resource drop. Reviews are not banked for future days.';panel.appendChild(note);
    viewport.appendChild(panel);
    const controls=document.createElement('div');controls.className='forest-effects';
    for(const [day,label] of [[13,'❄ Snowfall'],[19,'✦ Stars']])if(done.has(day)){const b=document.createElement('button');b.className='hud-btn';b.textContent=label;b.onclick=()=>playAdvent(day);controls.appendChild(b);}
    viewport.appendChild(controls);
    playQueuedUnlock();
}
function playQueuedUnlock() {
    if (!forestVisible || !forestAnimationQueue.length) return;
    const day = forestAnimationQueue[0];
    if (playAdvent(day) !== false) {
        forestAnimationQueue.shift();
        triggerAction('advent_animation_seen', {day, year:state.advent.year});
        later(playQueuedUnlock, 4500);
    } else {
        later(playQueuedUnlock, 250);
    }
}
function animateNode(node, frames, options={}) {
    if(!node||reducedMotion())return;
    const animation=node.animate(frames,{duration:2400,easing:'ease-in-out',...options});forestAnimations.add(animation);
    animation.onfinish=()=>forestAnimations.delete(animation);return animation;
}
/* Each Advent replay owns its temporary layers, timers, and participating objects. */
const forestRuns = new Set();
const FOREST_REVISIONS = {
    1: ({duration:3900, targets:['dog','doghouse'], play({node, obj, animate, later, point, travel, defer}) {
        const house = obj('doghouse');
        const idle = node.querySelector('.forest-sprite');
        const feet = point(node, .5, 1);
        const home = point(house, 0, 1);
        const left = Math.max(feet.w * .58, home.x - feet.w * .58);
        const right = home.x + home.w + feet.w * .58;
        const rear = home.y - home.h * .24;
        const front = Math.max(feet.y, home.y + feet.h * .23);

        const lap = [
            [0, feet.x, feet.y, 1],
            [130, feet.x, feet.y, 1, 'ease-in'],
            [530, home.x + home.w * .42, front + feet.h * .07, 1],
            [960, left + feet.w * .15, front, 1],
            [1200, left, home.y - home.h * .03, .97],
            [1440, left + feet.w * .12, rear, .89, 'ease-in'],
            [1860, home.x + home.w * .36, rear - feet.h * .07, .88],
            [2270, home.x + home.w * .79, rear - feet.h * .03, .88],
            [2580, right - feet.w * .1, rear + feet.h * .12, .91],
            [2800, right, home.y - home.h * .05, .96],
            [3060, right - feet.w * .12, front + feet.h * .09, 1],
            [3420, feet.x + feet.w * .43, front + feet.h * .05, 1, 'ease-out'],
            [3690, feet.x, feet.y, 1],
            [3900, feet.x, feet.y, 1]
        ];
        animate(node, lap.map(([time, x, y, scale, easing = 'linear']) => ({
            ...travel(x - feet.x, y - feet.y, 0, scale),
            offset:time / 3900,
            easing
        })), {easing:'linear'});

        const foreground = getComputedStyle(node).zIndex;
        const rearLayer = String(Number(getComputedStyle(house).zIndex) - 1);
        animate(node, [
            {zIndex:foreground, offset:0, easing:'step-end'},
            {zIndex:rearLayer, offset:1200 / 3900, easing:'step-end'},
            {zIndex:foreground, offset:2800 / 3900},
            {zIndex:foreground, offset:1}
        ], {easing:'linear'});

        const gait = document.createElement('span');
        Object.assign(gait.style, {position:'absolute', inset:'0', pointerEvents:'none', visibility:'hidden'});
        gait.setAttribute('aria-hidden', 'true');
        const frames = Array.from({length:7}, (_, index) => {
            const frame = makeSprite(`dog-walk-${index + 1}`);
            Object.assign(frame.style, {
                position:'absolute', inset:'auto 0 0', visibility:'hidden',
                width:'100%', height:'auto', aspectRatio:'107 / 93'
            });
            const image = frame.querySelector('img');
            if (image) Object.assign(image.style, {width:'100%', height:'100%', left:'0', top:'0'});
            gait.appendChild(frame);
            return frame;
        });
        if (frames.some(frame => !frame.querySelector('img'))) return;

        const restoreIdle = () => {
            idle.style.visibility = '';
            gait.remove();
        };
        node.appendChild(gait);
        defer(restoreIdle);
        let previousFrame;
        for (let time = 130, index = 0; time < 3690; time += 96, index++) {
            later(() => {
                idle.style.visibility = 'hidden';
                gait.style.visibility = 'visible';
                gait.style.transform = time < 1340 || time >= 3030 ? 'scaleX(-1)' : 'scaleX(1)';
                if (previousFrame) previousFrame.style.visibility = 'hidden';
                previousFrame = frames[index % frames.length];
                previousFrame.style.visibility = 'visible';
            }, time);
        }
        later(restoreIdle, 3690);
    }}),
    2: ({
        duration: 1900,
        targets: ['snowman'],
        play({node, animate, layer}) {
            // The diagonal cut crosses the viewer-right twig at the wrist, clear of the scarf and torso.
            const arm = layer(node, 'polygon(76.8% 42%, 100% 42%, 100% 58%, 83.3% 62.5%, 76.8% 56.3%)', '80.2% 59.6%');
            const poses = [
                [0, 0],
                [.17, -31],
                [.30, 8],
                [.43, -34],
                [.56, 8],
                [.69, -29],
                [.85, 0],
                [.92, -4],
                [1, 0]
            ];
            animate(arm, poses.map(([offset, angle]) => ({
                offset,
                transform: `rotate(${angle}deg)`,
                easing: 'ease-in-out'
            })), {easing: 'linear', fill: 'both'});
        }
    }),
    3: ({
        duration: 1600,
        targets: ['owl'],
        play({node, animate, layer}) {
            // The lower edge meets the neck. Shearing around that edge keeps the head attached as it turns.
            const head = layer(node, 'inset(0 0 67.5% 0)', '60% 32.5%');
            const glances = [
                [0, 0, 1],
                [.09, -3, 1],
                [.26, 17, .97],
                [.43, 16, .97],
                [.61, -13, .98],
                [.76, -12, .98],
                [.91, 2, 1],
                [1, 0, 1]
            ];
            animate(head, glances.map(([offset, angle, width]) => ({
                offset,
                transform: `skewX(${angle}deg) scaleX(${width})`,
                easing: 'ease-in-out'
            })), {easing: 'linear', fill: 'both'});
        }
    }),
    4: ({duration:1600, targets:['child-blue'], play({node, animate, layer, point, travel}) {
        const {w, h} = point(node);
        const arm = layer(
            node,
            'polygon(33% 55%, 40% 52.5%, 48% 54%, 49% 59%, 46% 65%, 40% 69%, 40% 75%, 35% 78%, 25% 79%, 17% 76%, 16% 71%, 18% 66%, 24% 60%)',
            '40% 55%'
        );
        // The tall sprite is narrower than its button, so both halves share its centered alignment.
        if (arm) arm.style.marginInline = 'auto';

        animate(node, [
            {...travel(), offset:0},
            {...travel(w * .025, h * .04, 5, 1.04, .94), offset:.13},
            {...travel(-w * .035, -h * .025, -7, .98, 1.03), offset:.32},
            {...travel(-w * .02, -h * .01, -4), offset:.57},
            {...travel(w * .02, h * .012, 2, 1.02, .98), offset:.83},
            {...travel(), offset:.94},
            {...travel(), offset:1}
        ]);

        animate(arm, [
            {...travel(), offset:0},
            {...travel(0, 0, -9), offset:.13, easing:'ease-out'},
            {...travel(0, 0, 126), offset:.30, easing:'ease-in-out'},
            {...travel(0, 0, 97), offset:.39, easing:'ease-in-out'},
            {...travel(0, 0, 132), offset:.48, easing:'ease-in-out'},
            {...travel(0, 0, 102), offset:.57, easing:'ease-in-out'},
            {...travel(0, 0, 124), offset:.64, easing:'ease-in'},
            {...travel(0, 0, -5), offset:.83, easing:'ease-out'},
            {...travel(), offset:.92},
            {...travel(), offset:1}
        ], {easing:'linear'});
    }}),
    5: ({
        duration: 1600,
        targets: ['sled'],
        play({obj, animate, particle, point, travel}) {
            const sled = obj('sled');
            const {x, y, w, h} = point(sled, .86, .95);
            animate(sled, [
                {...travel(), offset: 0, easing: 'ease-in'},
                {...travel(w * .034, 0, -2), offset: .13, easing: 'ease-in'},
                {...travel(-w * .25, h * .045, 2), offset: .37, easing: 'ease-out'},
                {...travel(-w * .37, h * .058), offset: .55, easing: 'ease-in-out'},
                {...travel(), offset: .95},
                {...travel(), offset: 1}
            ], {easing: 'linear'});

            for (const [delay, start, lift, size] of [
                [390, -.13, .07, .065],
                [443, -.18, .10, .086],
                [500, -.24, .056, .054]
            ]) {
                const powder = particle('snowball', x + w * start, y + h * .038, w * size);
                animate(powder, [
                    {...travel(), opacity: 0},
                    {...travel(w * .12, -h * lift), opacity: .8, offset: .25},
                    {...travel(w * .23, -h * lift * .55, 0, .45), opacity: 0}
                ], {duration: 350, delay, fill: 'both'});
            }
        }
    }),
    6: ({
        duration: 1600,
        targets: ['reindeer'],
        play({node, animate, layer}) {
            // Follow the top edge of the scarf so the head and antlers move together.
            const head = layer(node, 'polygon(20% 0, 100% 0, 100% 39%, 87% 41.5%, 77% 41%, 65% 39.5%, 57% 37.5%, 51% 36%, 48% 32%, 37% 30%, 20% 29%)', '50% 50%');
            if (!head) return;

            const glances = [
                [0, 0, 1],
                [.13, 5, 1.01],
                [.33, -19, .9],
                [.53, -18, .9],
                [.72, 10, .97],
                [.84, 9, .98],
                [1, 0, 1]
            ];
            const timing = {easing: 'linear', fill: 'both'};
            const nose = node.querySelector('.red-nose');
            if (nose) {
                node.insertBefore(head, nose);
                const headBox = head.getBoundingClientRect();
                const noseBox = nose.getBoundingClientRect();
                const mirrored = parseFloat(getComputedStyle(head).scale) < 0;
                const pivotX = headBox.left + headBox.width * (mirrored ? .31 : .69) - noseBox.left;
                const pivotY = headBox.top + headBox.height * .39 - noseBox.top;
                // Keep the unlocked glow attached to the head during the Day 6 replay.
                animate(nose, glances.map(([offset, angle, width]) => ({
                    offset,
                    transformOrigin: `${pivotX}px ${pivotY}px`,
                    transform: `skewX(${mirrored ? -angle : angle}deg) scaleX(${width})`,
                    easing: 'ease-in-out'
                })), timing);
            }

            // Keep the sprite's center as its mirror origin, and pivot the glance at the neck.
            animate(head, glances.map(([offset, angle, width]) => ({
                offset,
                transform: `translate(19%, -11%) skewX(${angle}deg) scaleX(${width}) translate(-19%, 11%)`,
                easing: 'ease-in-out'
            })), timing);
        }
    }),
    7: ({
        duration: 1600,
        targets: ['squirrel'],
        play({node, animate, layer}) {
            // Hinge the head at the neck so the paws, acorn and stump stay in place.
            const head = layer(node,
                'polygon(51% 0, 94% 0, 94% 34%, 76% 34%, 69% 35%, 61% 34%, 53% 31%, 51% 28%)',
                '53% 31%');
            const bites = [
                [0, 0], [.13, 3], [.24, 10], [.31, 4], [.40, 11],
                [.48, 4], [.57, 9], [.65, 3], [.73, 7], [.86, 0], [1, 0]
            ];
            animate(head, bites.map(([offset, angle]) => ({
                offset,
                transform: `rotate(${angle}deg)`,
                easing: 'ease-in-out'
            })), {easing: 'linear'});
        }
    }),
    9: ({duration:1850,targets:['child-red'],play({node,animate,layer,point,travel}){
        const arm = layer(
            node,
            'polygon(75% 47.8%, 84% 47.7%, 100% 58%, 100% 71.8%, 84.9% 71.5%, 80.6% 65.6%, 78.7% 56.8%)',
            '76% 49%'
        );
        const {h} = point(node);
        animate(node, [
            travel(),
            {...travel(0,h*.025,0,1.04,.96),offset:.18},
            {...travel(0,-h*.075,-3),offset:.34},
            {...travel(0,0,2),offset:.48},
            travel()
        ]);
        animate(arm, [
            travel(),
            {...travel(0,0,-29),offset:.30},
            {...travel(0,0,-49),offset:.44},
            {...travel(0,0,-24),offset:.54},
            {...travel(0,0,-47),offset:.67},
            travel()
        ]);
    }}),
    10: ({
        duration: 2300,
        targets: ['skater'],
        play({node, animate, point, travel}) {
            const {w, h} = point(node);
            // Keep the leading blade on the ice while she leans into each turn.
            const glide = [
                [0, 0, 0, 0, 1, 1, 'ease-in'],
                [.10, .09, .005, 8, 1, .95, 'ease-out'],
                [.27, .61, -.015, 8, 1, 1, 'ease-out'],
                [.34, .68, -.045, 3, .7, 1, 'linear'],
                [.40, .64, -.070, -7, -.94, 1, 'ease-in'],
                [.55, .02, -.094, -9, -1, 1, 'linear'],
                [.69, -.66, -.053, -7, -1, .98, 'ease-out'],
                [.75, -.72, -.017, -1, -.62, 1, 'linear'],
                [.81, -.65, .006, 7, .94, 1, 'ease-in'],
                [1, 0, 0, 0, 1, 1, 'ease-out']
            ];
            animate(node, glide.map(([offset, x, y, lean, facing, height, easing]) => ({
                ...travel(x * w, y * h, lean, facing, height),
                offset,
                easing,
                transformOrigin: '43% 97%'
            })), {easing: 'linear', fill: 'both'});
        }
    }),
    11: ({duration:2400,targets:['elf'],play({node,animate,point,travel}){
        const sprite=node.querySelector('.forest-sprite');
        const {h}=point(sprite);
        // The box and hands share the same artwork. Rock them around the elf's boot line.
        const rock=(offset,x,y,angle,scaleY=1)=>({
            ...travel(h*x,h*y,angle,1,scaleY),offset,transformOrigin:'54% 92%'
        });
        animate(sprite,[
            rock(0,0,0,0),
            rock(.15,-.025,0,-6),
            rock(.36,.035,0,15),
            rock(.48,.12,-.025,11),
            rock(.57,.13,0,4,.96),
            rock(.70,.085,0,-8),
            rock(.83,.03,0,4),
            rock(.94,0,0,-1),
            rock(1,0,0,0)
        ]);
    }}),
    14: ({duration:2680,targets:['fire'],play({node,animate,layer,particle,point,travel}){
        const left=layer(node,'polygon(0 0,45% 0,45% 50%,38% 53%,34% 54%,32.5% 58%,32.5% 89%,11% 89%,0 84%)','23% 89%');
        const right=layer(node,'polygon(58% 0,100% 0,100% 84%,91% 89%,68% 89%,68% 55%,64% 52%,58% 48%)','81% 89%');
        const warming=direction=>[
            travel(),
            {...travel(0,0,direction*5),offset:.30},
            {...travel(0,0,direction*3),offset:.49},
            {...travel(0,0,direction*4.5),offset:.68},
            travel()
        ];
        animate(left,warming(1));
        animate(right,warming(-1),{delay:155,duration:2440});

        const flame=point(node.querySelector('.forest-sprite'),.51,.49);
        const sparks=[
            {delay:345,drift:-.16,rise:.36},
            {delay:510,drift:.10,rise:.49},
            {delay:730,drift:-.03,rise:.43},
            {delay:1180,drift:.17,rise:.42},
            {delay:1330,drift:-.11,rise:.55},
            {delay:1580,drift:.06,rise:.39}
        ];
        sparks.forEach(({delay,drift,rise},index)=>{
            const spark=particle('forest-ember',flame.x+flame.h*drift*.25,flame.y,Math.max(1.5,flame.h*(index%2 ? .028 : .036)));
            spark.style.opacity='0';
            animate(spark,[
                {opacity:0,...travel()},
                {opacity:.95,...travel(flame.h*drift*.12,-flame.h*rise*.25),offset:.20},
                {opacity:0,...travel(flame.h*drift,-flame.h*rise,0,.55)}
            ],{delay,duration:790,easing:'ease-out'});
        });
    }}),
    15: ({
        duration: 2300,
        targets: ['child-blue', 'child-red'],
        play({obj, animate, layer, particle, point, travel}) {
            const blue = obj('child-blue');
            const red = obj('child-red');
            const blueSprite = blue.querySelector('.forest-sprite');
            const redSprite = red.querySelector('.forest-sprite');
            const shoulder = point(blueSprite, .40, .55);
            const mitten = point(blueSprite, .29, .73);
            const impact = point(redSprite, .30, .58);
            const height = Math.min(shoulder.h, impact.h);
            const duration = 2300;
            const releaseAt = 620;
            const impactAt = 1160;
            const releaseAngle = -122;
            const angle = releaseAngle * Math.PI / 180;
            const stepX = height * .09;
            const stepY = -height * .035;
            const offset = time => time / duration;
            const arm = layer(
                blue,
                'polygon(33% 55%, 40% 52.5%, 48% 54%, 49% 59%, 46% 65%, 40% 69%, 40% 75%, 35% 78%, 25% 79%, 17% 76%, 16% 71%, 18% 66%, 24% 60%)',
                '40% 55%'
            );

            animate(blue, [
                travel(),
                {...travel(-.09 * height, .025 * height, -8, .98, .96), offset:offset(355), easing:'ease-in'},
                {...travel(stepX, stepY), offset:offset(releaseAt), easing:'ease-out'},
                {...travel(.12 * height, -.015 * height, 7), offset:offset(735), easing:'ease-in-out'},
                {...travel(), offset:offset(1060)},
                travel()
            ], {easing:'linear'});
            animate(arm, [
                travel(),
                {...travel(0, 0, 29), offset:offset(355), easing:'ease-in'},
                {...travel(0, 0, releaseAngle), offset:offset(releaseAt), easing:'ease-out'},
                {...travel(0, 0, -135), offset:offset(735), easing:'ease-in-out'},
                {...travel(), offset:offset(1060)},
                travel()
            ], {easing:'linear'});
            animate(red, [
                travel(),
                {...travel(), offset:offset(impactAt), easing:'ease-out'},
                {...travel(.11 * height, 0, 13), offset:offset(1290), easing:'ease-in-out'},
                {...travel(.07 * height, -.07 * height, -3), offset:offset(1470), easing:'ease-in-out'},
                {...travel(0, .018 * height, 3, 1.03, .96), offset:offset(1730), easing:'ease-out'},
                {...travel(), offset:offset(2070)},
                travel()
            ], {easing:'linear'});

            // Match the ball's center to the rotated mitten at the release keyframe.
            const handX = mitten.x - shoulder.x;
            const handY = mitten.y - shoulder.y;
            const fromX = shoulder.x + stepX + handX * Math.cos(angle) - handY * Math.sin(angle);
            const fromY = shoulder.y + stepY + handX * Math.sin(angle) + handY * Math.cos(angle);
            const ballSize = Math.max(3, height * .11);
            const ball = particle('snowball', fromX - ballSize / 2, fromY - ballSize / 2, ballSize);
            ball.style.opacity = '0';
            const arc = Array.from({length:13}, (_, i) => {
                const t = i / 12;
                const x = (impact.x - fromX) * t;
                const y = (impact.y - fromY) * t - .42 * height * 4 * t * (1 - t);
                return {...travel(x, y), offset:t, opacity:1};
            });
            animate(ball, arc, {delay:releaseAt, duration:impactAt - releaseAt, easing:'linear'});

            for (let i = 0; i < 6; i++) {
                const size = Math.max(2, height * (i % 2 ? .04 : .06));
                const fleck = particle('snowball', impact.x - size / 2, impact.y - size / 2, size);
                fleck.style.opacity = '0';
                const x = (i - 2.5) * height * .125;
                const y = -height * (.15 + (i % 3) * .12);
                animate(fleck, [{...travel(), opacity:.95}, {...travel(x, y), opacity:0}],
                    {delay:impactAt, duration:320, easing:'ease-out'});
            }
        }
    }),
    17: ({
        duration: 3450,
        targets: ['feeder'],
        play({node, animate, particle, point, travel}) {
            const sprite = node.querySelector('.forest-sprite');
            const body = [
                '..............',
                '..............',
                '..............',
                '.........ooo..',
                '........oddko.',
                '.......odddoob',
                '......oddbbo..',
                'oo...oddblbo..',
                '.odoodbbllo...',
                '..oodbblllo...',
                '....oooooo....',
                '.......f.f....',
                '.......ff.f...'
            ];
            const wings = [
                [],
                ['...oo.........', '..oddo........', '...oddo.......', '....oddo......', '.....odoo.....', '......o.......'],
                ['..............', '..............', '..............', '..............', '..............',
                    '..............', '..............', '.....ooo......', '....oddo......', '...oddo.......',
                    '..oddo........', '.odoo.........', '.oo...........']
            ];
            const plumage = [
                {o:'#522f33', d:'#a55c44', k:'#201a2a', b:'#e1a355', l:'#f3c488', f:'#7f4739'},
                {o:'#2c3948', d:'#637f93', k:'#171b26', b:'#c5a398', l:'#f0dcc3', f:'#776050'}
            ];
            const flap = (offset, frame) => ({
                offset,
                transform: `translateX(-${frame * 100 / wings.length}%)`,
                easing: 'steps(1, end)'
            });

            for (let i = 0; i < plumage.length; i++) {
                const direction = i === 0 ? -1 : 1;
                const perch = point(sprite, i === 0 ? .38 : .66, .55);
                const {h} = perch;
                const width = Math.max(6, h * .156);
                const height = width * body.length / body[0].length;
                const bird = particle('forest-perching-bird', perch.x - width / 2, perch.y - height, width);
                Object.assign(bird.style, {
                    height: `${height}px`,
                    background: 'none',
                    boxShadow: 'none',
                    clipPath: 'none',
                    opacity: '0',
                    overflow: 'hidden',
                    transformOrigin: '50% 100%'
                });

                const sheet = document.createElement('canvas');
                const tileWidth = body[0].length;
                sheet.width = tileWidth * wings.length;
                sheet.height = body.length;
                Object.assign(sheet.style, {
                    display: 'block',
                    width: `${100 * wings.length}%`,
                    height: '100%',
                    imageRendering: 'pixelated'
                });
                const context = sheet.getContext('2d');
                wings.forEach((wing, frame) => {
                    for (const rows of [body, wing]) {
                        rows.forEach((row, y) => Array.from(row).forEach((pixel, x) => {
                            if (pixel === '.') return;
                            context.fillStyle = plumage[i][pixel];
                            context.fillRect(frame * tileWidth + x, y, 1, 1);
                        }));
                    }
                });
                bird.appendChild(sheet);

                const pose = (x=0, y=0, angle=0) => travel(x * h, y * h, -direction * angle, -direction, 1);
                const timing = {delay: i * 220, duration: 3000, easing: 'linear'};
                animate(bird, [
                    {...pose(direction * 1.22, -.82, 17), opacity:0},
                    {...pose(direction * .66, -.36, 12), opacity:1, offset:.10},
                    {...pose(direction * .22, -.12, -9), opacity:1, offset:.24, easing:'ease-out'},
                    {...pose(), opacity:1, offset:.34},
                    {...pose(0, 0, 22), opacity:1, offset:.44},
                    {...pose(), opacity:1, offset:.51},
                    {...pose(0, 0, 22), opacity:1, offset:.58},
                    {...pose(), opacity:1, offset:.65},
                    {...pose(), opacity:1, offset:.71},
                    {...pose(-direction * .27, -.38, -24), opacity:1, offset:.83},
                    {...pose(-direction * 1.16, -.92, -12), opacity:0}
                ], timing);
                animate(sheet, [
                    flap(0, 1), flap(.05, 2), flap(.10, 1), flap(.16, 2),
                    flap(.22, 1), flap(.28, 2), flap(.33, 0), flap(.71, 1),
                    flap(.77, 2), flap(.83, 1), flap(.89, 2), flap(.95, 1), flap(1, 2)
                ], timing);
            }
        }
    }),
    18: ({
        duration: 2000,
        targets: ['scarf-tree'],
        play({node, animate, particle, point, travel, defer}) {
            const scarf = node.querySelector('.forest-sprite');
            if (!scarf) return;

            // Leave the wrapped band on the trunk and pivot the free end under the knot.
            const tail = scarf.cloneNode(true);
            const originalClipPath = scarf.style.clipPath;
            scarf.style.clipPath = 'polygon(8% 2%, 90% 1%, 88% 34%, 18% 34%, 5% 27%)';
            tail.style.clipPath = 'polygon(23% 27%, 52% 27%, 49% 56%, 47% 74%, 52% 89%, 47% 94%, 9% 92%, 5% 86%, 9% 74%, 10% 55%, 16% 42%)';
            tail.style.transformOrigin = '37% 29%';
            node.appendChild(tail);
            defer(() => {
                tail.remove();
                scarf.style.clipPath = originalClipPath;
            });
            animate(tail, [
                travel(),
                {...travel(0, 0, -11, 1, .95), offset: .16},
                {...travel(0, 0, 7, .94, 1), offset: .30},
                {...travel(0, 0, -8, 1, .96), offset: .45},
                {...travel(0, 0, 4), offset: .59},
                {...travel(0, 0, -2), offset: .72},
                {...travel(), offset: .84},
                travel()
            ]);

            const {x, y, w, h} = point(node, 0, 0);
            const branches = [[-.11, -.54], [1.25, -.53], [1.66, -.69]];
            branches.forEach(([branchX, branchY], branchIndex) => {
                for (let i = 0; i < 4; i++) {
                    const size = Math.max(1.5, w * (.037 + i * .013));
                    const flake = particle('snowball',
                        x + w * (branchX + i * .13) - size / 2,
                        y + h * (branchY + i * .022) - size / 2,
                        size);
                    flake.style.opacity = '0';
                    const drift = w * (.15 + i * .12);
                    const drop = h * (.56 + (i % 3) * .16);
                    animate(flake, [
                        {...travel(0, 0, 0, .8), opacity: 0},
                        {...travel(drift * .3, -size, 0, 1), opacity: .9, offset: .15},
                        {...travel(drift * .7, drop * .48), opacity: .7, offset: .62},
                        {...travel(drift, drop, 0, .65), opacity: 0}
                    ], {delay: 180 + branchIndex * 170 + i * 58, duration: 650 + i * 87, easing: 'ease-in'});
                }
            });
        }
    }),
    20: ({
        duration: 3200,
        targets: ['skater'],
        play({node, animate, particle, point, travel}) {
            const sprite = node.querySelector('.forest-sprite');
            const blade = point(sprite, .71, .967);
            const mitten = point(sprite, .93, .64);
            const box = point(node, 0, 0);
            const {h} = blade;
            const transformOrigin = `${blade.x - box.x}px ${blade.y - box.y}px`;
            const pose = (offset, x, y, angle, easing = 'ease-in-out') => ({
                ...travel(h * x, h * y, angle), transformOrigin, offset, easing
            });
            const impactAngle = 86;
            const radians = impactAngle * Math.PI / 180;
            const mittenX = mitten.x - blade.x;
            const mittenY = mitten.y - blade.y;
            const impactX = h * .09;
            // Lower the mitten to the blade's ice line at the end of the fall.
            const impactY = -(mittenX * Math.sin(radians) + mittenY * Math.cos(radians));
            animate(node, [
                pose(0, 0, 0, 0),
                pose(.14, -.24, 0, -6, 'ease-out'),
                pose(.24, -.09, 0, 13),
                pose(.29, -.02, 0, -10, 'ease-in'),
                pose(.38, impactX / h, impactY / h, impactAngle, 'ease-out'),
                pose(.49, .15, impactY / h, impactAngle),
                pose(.57, .15, impactY / h, impactAngle),
                pose(.69, .14, -.03, 49),
                pose(.81, .10, 0, 14),
                pose(.90, .08, 0, -4),
                pose(1, 0, 0, 0)
            ], {easing: 'linear'});

            const contactX = blade.x + impactX + mittenX * Math.cos(radians) - mittenY * Math.sin(radians);
            for (let i = 0; i < 6; i++) {
                const chip = particle('forest-ice-chip', contactX, blade.y, Math.max(2, h * .045));
                chip.style.opacity = '0';
                animate(chip, [
                    {opacity: .95, ...travel()},
                    {opacity: 0, ...travel((i - 2) * h * .12, -h * (i % 3 + 1) * .10, i * 20)}
                ], {delay: 1216 + i * 12, duration: 410, easing: 'ease-out'});
            }
        }
    }),
    21: ({
        duration: 3800,
        targets: ['snowman', 'sled'],
        play({obj, animate, point, travel}) {
            const snowman = obj('snowman');
            const sled = obj('sled');
            const rider = point(snowman.querySelector('.forest-sprite'), .51, .96);
            const seat = point(sled.querySelector('.forest-sprite'), .60, .40);
            const mountX = seat.x - rider.x;
            const mountY = seat.y - rider.y;
            const distance = -seat.w * 1.12;
            const descent = seat.h * .18;
            // Both sprites follow the same path from touchdown to dismount.
            const ride = [
                [.26, 0, 0],
                [.30, 0, 0],
                [.57, distance, descent],
                [.61, distance, descent],
                [.84, 0, 0]
            ];
            const rideFrames = (xOffset = 0, yOffset = 0) => ride.map(([offset, x, y]) => ({
                ...travel(xOffset + x, yOffset + y), offset, easing: 'ease-in-out'
            }));
            animate(sled, [
                {...travel(), offset: 0},
                ...rideFrames(),
                {...travel(), offset: 1}
            ], {easing: 'linear'});

            animate(snowman, [
                {...travel(), offset: 0, easing: 'ease-in-out'},
                {...travel(mountX * .09, 0, -4, 1.07, .90), offset: .08, easing: 'ease-out'},
                {...travel(mountX * .55, mountY * .6 - rider.h * .24, 6), offset: .17, easing: 'ease-in'},
                ...rideFrames(mountX, mountY),
                {...travel(mountX * .50, mountY * .55 - rider.h * .18, -6), offset: .91, easing: 'ease-in'},
                {...travel(0, 0, 0, 1.05, .94), offset: .98, easing: 'ease-out'},
                {...travel(), offset: 1}
            ], {easing: 'linear'});
        }
    }),
    22: ({
        duration: 1800,
        targets: [],
        play({scene, animate, particle, point, travel}) {
            const tips = [[.08, .65], [.32, .80], [.60, 1], [.87, .90]];
            for (const [clusterIndex, cluster] of [...scene.querySelectorAll('.forest-icicles')].entries()) {
                const icicles = cluster.querySelector('.icicle-cluster') || cluster;
                const clusterDelay = clusterIndex * 130;
                animate(icicles, [
                    {filter: 'brightness(1)'},
                    {filter: 'brightness(1.38)', offset: .36},
                    {filter: 'brightness(1)'}
                ], {delay: clusterDelay, duration: 940});
                for (const [tipIndex, [x, y]] of tips.entries()) {
                    const tip = point(icicles, x, y);
                    const size = Math.max(2, Math.min(4, tip.h * .16));
                    const glint = particle('forest-ice-chip', tip.x - size / 2, tip.y - size / 2, size);
                    glint.style.opacity = '0';
                    animate(glint, [
                        {opacity: 0, ...travel(0, 0, 45, .35)},
                        {opacity: 1, ...travel(0, 0, 45), offset: .28},
                        {opacity: 0, ...travel(0, tip.h * .12, 45, .4)}
                    ], {delay: 100 + tipIndex * 105 + clusterDelay, duration: 460, easing: 'ease-out'});
                }
            }
        }
    }),
};

function inverseForestClip(clipPath) {
    // WAAPI animates the isolated region while the base shows its exact complement.
    let corners;
    if (clipPath.startsWith('polygon(')) {
        corners = clipPath.slice(8, -1).split(',').map(point => point.trim());
    } else if (clipPath.startsWith('inset(')) {
        const [top, right = top, bottom = top, left = right] = clipPath.slice(6, -1).trim().split(/\s+/);
        const farX = right === '0' ? '100%' : `calc(100% - ${right})`;
        const farY = bottom === '0' ? '100%' : `calc(100% - ${bottom})`;
        corners = [`${left} ${top}`, `${farX} ${top}`, `${farX} ${farY}`, `${left} ${farY}`];
    } else {
        return null;
    }
    return `${corners.join(', ')}, ${corners[0]}, 0 0`;
}

function playForestRevision(revision, scene, obj, node, def) {
    const targets = new Set(revision.targets?.length ? revision.targets : [def.target]);
    if ([...targets].some(target => forestLocks.has(target))) return false;
    if (revision.targets?.some(target => !obj(target))) return false;
    if (reducedMotion()) return true;
    for (const target of targets) forestLocks.add(target);
    const timers = new Set();
    const animations = new Set();
    const restore = [];
    const spriteCuts = new Map();
    let stopped = false;
    function stop() {
        if (stopped) return;
        stopped = true;
        forestRuns.delete(stop);
        timers.forEach(clearTimeout);
        animations.forEach(animation => animation.cancel());
        restore.reverse().forEach(fn => fn());
        for (const target of targets) forestLocks.delete(target);
    }
    forestRuns.add(stop);
    function later(fn, ms) {
        const timer = setTimeout(() => {
            timers.delete(timer);
            try {
                fn();
            } catch (error) {
                stop();
                throw error;
            }
        }, ms);
        timers.add(timer);
        return timer;
    }
    function animate(element, frames, options={}) {
        if (!element || stopped) return;
        const animation = element.animate(frames, {duration: revision.duration, easing:'ease-in-out', ...options});
        animations.add(animation);
        return animation;
    }
    function layer(element, clipPath, origin) {
        const original = element?.querySelector('.forest-sprite');
        if (!original) return null;
        const isolated = original.cloneNode(true);
        const oldClip = original.style.clipPath;
        isolated.classList.add('sprite-motion-layer');
        // Static sprites are bottom-centered inside their reference bounds. Keep
        // that alignment when the animated copy opts out of the static rule.
        Object.assign(isolated.style, {
            left: `${original.offsetLeft / element.clientWidth * 100}%`,
            top: `${original.offsetTop / element.clientHeight * 100}%`,
            right: 'auto', bottom: 'auto', margin: '0'
        });
        isolated.style.clipPath = clipPath;
        isolated.style.transformOrigin = origin;
        const inverse = inverseForestClip(clipPath);
        if (inverse) {
            const cuts = spriteCuts.get(original) || [];
            cuts.push(inverse);
            spriteCuts.set(original, cuts);
            original.style.clipPath = `polygon(evenodd, 0 0, 100% 0, 100% 100%, 0 100%, 0 0, ${cuts.join(', ')})`;
        }
        element.appendChild(isolated);
        restore.push(() => {
            isolated.remove();
            original.style.clipPath = oldClip;
        });
        return isolated;
    }
    function particle(className, x, y, sizePx) {
        const element = document.createElement('span');
        element.className = className;
        Object.assign(element.style, {position:'absolute', left:`${x}px`, top:`${y}px`, pointerEvents:'none'});
        if (sizePx) Object.assign(element.style, {width:`${sizePx}px`, height:`${sizePx}px`});
        element.setAttribute('aria-hidden', 'true');
        scene.appendChild(element);
        restore.push(() => element.remove());
        return element;
    }
    function point(element, x=.5, y=.5) {
        const stage = scene.getBoundingClientRect();
        const box = element.getBoundingClientRect();
        return {x:box.left - stage.left + box.width*x, y:box.top - stage.top + box.height*y, w:box.width, h:box.height};
    }
    function travel(x=0, y=0, rotation=0, scaleX=1, scaleY=scaleX) {
        return {transform:`translate(${x}px, ${y}px) rotate(${rotation}deg) scale(${scaleX}, ${scaleY})`};
    }
    function defer(callback) {restore.push(callback);}
    try {
        revision.play({node, obj, scene, animate, later, layer, particle, point, travel, defer, def});
        later(stop, revision.duration + 50);
    } catch (error) {
        stop();
        throw error;
    }
    return true;
}

function playAdvent(day) {
    const def = ADVENT_DAYS[day - 1];
    const done = completedDays();
    if (!def || !done.has(day) || def.dependencies.some(dependency => !done.has(dependency))) return false;
    const scene = document.querySelector('.winter-scene');
    if (!scene) return false;
    const obj = id => scene.querySelector(`[data-object="${id}"]`);
    const node = obj(def.target);
    const revision = FOREST_REVISIONS[day];
    if (revision) return playForestRevision(revision, scene, obj, node, def);

    const duration = {8: 2450, 12: 2450, 13: 4050, 16: 2450, 19: 4050, 23: 2650, 24: 4050}[day];
    if (!duration || forestLocks.has(def.target)) return false;
    if (reducedMotion()) return true;
    forestLocks.add(def.target);
    later(() => forestLocks.delete(def.target), duration);
    if (day === 13 || day === 19) {
        weatherCancel?.();
        weatherCancel = drawWeather(scene, day === 13 ? 'snow' : 'stars', 4000);
    } else if (day === 23) {
        animateNode(node?.querySelector('.red-nose'), [
            {opacity:1}, {opacity:.2}, {opacity:1}
        ], {duration:650, iterations:4});
    } else if (day === 24) {
        const move = (x, y=0, r=0) => ({transform:`translate(${x}%,${y}%) rotate(${r}deg)`});
        animateNode(node,[move(0),move(0,-8),move(-350,-20),{...move(-480,-25),opacity:0},{...move(0),opacity:0},{...move(0),opacity:1}],{duration:4000});
    } else {
        animateNode(node, [
            {filter:'brightness(1)'},
            {filter:'brightness(1.7) drop-shadow(0 0 8px #fff3b0)'},
            {filter:'brightness(1)'}
        ]);
    }
    return true;
}
function drawWeather(host,kind,duration,midpoint){
    const canvas=document.createElement('canvas');canvas.className='weather-canvas';host.appendChild(canvas);
    const ctx=canvas.getContext('2d');const start=performance.now();let frame=0,switched=false,cancelled=false;
    const particles=Array.from({length:kind==='storm'?150:kind==='stars'?8:65},()=>({x:Math.random(),y:Math.random(),s:1+Math.random()*3,v:.2+Math.random()*.7}));
    function draw(now){if(cancelled)return;const t=(now-start)/duration;if(t>=1){canvas.remove();return;}
        if(t>=.5&&!switched){switched=true;midpoint?.();}
        const w=host.clientWidth,h=host.clientHeight;const dpr=Math.min(devicePixelRatio||1,2);
        if(canvas.width!==Math.round(w*dpr)||canvas.height!==Math.round(h*dpr)){canvas.width=Math.round(w*dpr);canvas.height=Math.round(h*dpr);}
        ctx.setTransform(dpr,0,0,dpr,0,0);ctx.clearRect(0,0,w,h);
        const fade=Math.sin(Math.PI*t);if(kind==='storm'){ctx.fillStyle=`rgba(235,245,255,${Math.min(1,fade*1.25)})`;ctx.fillRect(0,0,w,h);}
        ctx.strokeStyle=`rgba(255,244,198,${fade})`;ctx.fillStyle=`rgba(255,255,255,${fade})`;
        particles.forEach(p=>{const x=((p.x+t*p.v*.4)%1)*w,y=((p.y+t*p.v*2)%1)*h;
            if(kind==='stars'){ctx.beginPath();ctx.moveTo(x,y*.4);ctx.lineTo(x-25,y*.4-8);ctx.stroke();}
            else {ctx.beginPath();ctx.arc(kind==='shake'?w*.91+(p.x-.5)*60:x,kind==='shake'?h*.42+t*100:y,p.s,0,7);ctx.fill();}});
        frame=requestAnimationFrame(draw);
    }
    if(reducedMotion()){midpoint?.();canvas.remove();return ()=>{};}
    frame=requestAnimationFrame(draw);return ()=>{cancelled=true;cancelAnimationFrame(frame);canvas.remove();};
}
function toggleForest(){
    if(forestTransition)return;forestTransition=true;cleanupForest();
    const city=document.querySelector('.city-viewport');if(city)cityScroll=city.scrollLeft;
    const switchScene=()=>{forestVisible=!forestVisible;renderApp();};
    if(reducedMotion()){switchScene();forestTransition=false;return;}
    // Attached to body so renderApp cannot remove the transition mid-flight.
    drawWeather(document.body,'storm',1500,switchScene);
    setTimeout(()=>{forestTransition=false;},1520);
}
function openDifficultyDialog(initial=false){
    if(document.querySelector('.difficulty-dialog'))return;
    const overlay=createOverlay();const modal=overlay.querySelector('.modal');modal.classList.add('difficulty-dialog');
    overlay.querySelector('.modal-title').textContent='Choose your pace';
    const body=overlay.querySelector('.modal-body');
    body.innerHTML='<p>Ankicity is designed to motivate you to study regularly and gradually improve your learning performance. Choose a difficulty that matches your study habits.</p><p>If it is too easy, you may finish your city too quickly and lose motivation. If it is too difficult, rewards may come too slowly.</p>';
    const options=[['easy','Easy','Occasional or less intensive use','Significantly fewer than 150 reviews a day, irregular study, or Anki alongside other learning methods. Cheaper buildings.'],['normal','Normal','About 150–300 reviews daily','Intensive study for around a month, such as psychology exam preparation. Original building prices.'],['hard','Hard','500 or more reviews daily','Sustained high-volume study for a month or longer, such as medicine. Substantially higher building prices.']];
    options.forEach(([id,label,subtitle,text])=>{const row=document.createElement('label');row.className='difficulty-option';row.innerHTML=`<input type="radio" name="difficulty" value="${id}" ${id===(state.difficulty||'normal')?'checked':''}><span><strong>${label}</strong> · ${subtitle}<small>${text}</small></span>`;body.appendChild(row);});
    const note=document.createElement('p');note.textContent='These review counts are recommendations, not requirements. You can change difficulty later.';body.appendChild(note);
    const warning=document.createElement('p');warning.className='difficulty-confirmation';warning.hidden=true;
    warning.textContent='Construction and upgrade costs will change. Already purchased buildings and upgrades remain unchanged. Your resources stay unchanged. Only future building purchases and upgrades use the new prices. Advent review requirements also change; your current percentage of progress is preserved.';body.appendChild(warning);
    const button=document.createElement('button');button.className='action-btn';button.textContent=initial?'Confirm difficulty':'Continue';
    let confirming=false;body.onchange=()=>{confirming=false;warning.hidden=true;button.textContent=initial?'Confirm difficulty':'Continue';};
    button.onclick=()=>{const difficulty=body.querySelector('input:checked').value;
        if(!initial&&difficulty!==state.difficulty&&!confirming){confirming=true;warning.hidden=false;button.textContent='Confirm change';warning.scrollIntoView({block:'nearest'});return;}
        closeOverlay();triggerAction('set_difficulty',{difficulty});};
    body.appendChild(button);activateOverlay(overlay);
}
