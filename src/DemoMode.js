import * as THREE from 'three';
import { Game } from './Game.js';
import { FlyoverCameraController } from './FlyoverCameraController.js';
import { DemoOverlay } from './DemoOverlay.js';

export class DemoMode {
    constructor({
        container = document.body,
        demoDurationSeconds = 2 * 60 * 60, // 2 hours
        simDurationSeconds = 30 * 60,      // 30-minute game
    } = {}) {
        this.container = container;
        this.demoDurationSeconds = demoDurationSeconds;
        this.simDurationSeconds = simDurationSeconds;

        // Shared Renderer
        this.renderer = new THREE.WebGLRenderer({
            antialias: true,
            powerPreference: "high-performance",
            logarithmicDepthBuffer: true // Fix z-fighting at long distances (cinematic flyover)
        });
        this.renderer.setSize(window.innerWidth, window.innerHeight);
        this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
        this.renderer.shadowMap.enabled = true;
        this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
        this.renderer.outputColorSpace = THREE.SRGBColorSpace;
        this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
        this.renderer.toneMappingExposure = 1.4;

        // Append to container (Game expects #game-container, but we can append directly or ensure element exists)
        const gameContainer = document.getElementById('game-container') || document.body;
        gameContainer.appendChild(this.renderer.domElement);

        this.demoOverlay = new DemoOverlay(demoDurationSeconds);

        this.currentGame = null;
        this.flyover = null;

        this.lastTime = performance.now() / 1000;

        window.addEventListener('resize', () => this.onResize());

        // Create Loading Screen
        this.loadingOverlay = document.createElement('div');
        Object.assign(this.loadingOverlay.style, {
            position: 'fixed', top: '0', left: '0', width: '100%', height: '100%',
            background: '#000', zIndex: '9999', display: 'flex', flexDirection: 'column',
            alignItems: 'center', justifyContent: 'center', color: '#0ff', fontFamily: 'monospace'
        });
        this.loadingOverlay.innerHTML = `
            <style>
                @keyframes glitch-anim-1 {
                    0% { clip: rect(20px, 9999px, 80px, 0); }
                    20% { clip: rect(60px, 9999px, 10px, 0); }
                    40% { clip: rect(10px, 9999px, 90px, 0); }
                    60% { clip: rect(80px, 9999px, 20px, 0); }
                    80% { clip: rect(40px, 9999px, 60px, 0); }
                    100% { clip: rect(70px, 9999px, 30px, 0); }
                }
                @keyframes glitch-anim-2 {
                    0% { clip: rect(60px, 9999px, 10px, 0); }
                    20% { clip: rect(10px, 9999px, 90px, 0); }
                    40% { clip: rect(80px, 9999px, 20px, 0); }
                    60% { clip: rect(20px, 9999px, 80px, 0); }
                    80% { clip: rect(70px, 9999px, 30px, 0); }
                    100% { clip: rect(40px, 9999px, 60px, 0); }
                }
                .glitch {
                    position: relative;
                    color: white;
                }
                .glitch::before, .glitch::after {
                    content: attr(data-text);
                    position: absolute;
                    top: 0;
                    left: 0;
                    width: 100%;
                    height: 100%;
                    background: #000;
                }
                .glitch::before {
                    left: 2px;
                    text-shadow: -1px 0 #0ff;
                    clip: rect(24px, 550px, 90px, 0);
                    animation: glitch-anim-1 2.5s infinite linear alternate-reverse;
                }
                .glitch::after {
                    left: -2px;
                    text-shadow: -1px 0 #f00;
                    clip: rect(85px, 550px, 140px, 0);
                    animation: glitch-anim-2 3s infinite linear alternate-reverse;
                }
            </style>
            <div class="glitch" data-text="INITIALIZING" style="font-size: 48px; margin-bottom: 20px; font-family: 'Jura', sans-serif; font-weight: 900; text-transform: uppercase; letter-spacing: 6px; color: #fff;">INITIALIZING</div>
            <div style="width: 300px; height: 4px; background: #111; border-radius: 2px; overflow: hidden;">
                <div id="demo-loader-bar" style="width: 0%; height: 100%; background: #0ff; transition: width 0.2s;"></div>
            </div>
            <div id="demo-loader-text" style="margin-top: 10px; font-size: 12px; opacity: 0.7; font-family: monospace; color: #888;">Loading assets...</div>
        `;
        document.body.appendChild(this.loadingOverlay);

        // Start loading sequence
        this.simulateLoading().then(() => {
            this.startNewSimulation();
            this.loop = this.loop.bind(this);
            requestAnimationFrame(this.loop);

            // Trigger glitch for entrance
            if (this.currentGame && typeof this.currentGame.triggerGlitch === 'function') {
                this.currentGame.triggerGlitch(0.65, true); // Wild glitch for entrance
            }

            // Fade out loader quickly to reveal glitch
            this.loadingOverlay.style.transition = 'opacity 0.15s ease';
            this.loadingOverlay.style.opacity = '0';
            setTimeout(() => {
                if (this.loadingOverlay.parentNode) this.loadingOverlay.parentNode.removeChild(this.loadingOverlay);
            }, 200);
        });

        // Cinematic assist
        this._stepFreeze = 0; // hold frames after cuts
        // Billboard camera hold state (press-and-hold SCORE button)
        this._holdBillboard = false;
        this._camOverride = false;
        this._returning = false;
        this._camReturn = null;
        // Listen for UIScore hold events (integrated button in AbilitiesUI)
        window.addEventListener('rift:holdScore', (e) => {
            const holding = !!(e && e.detail && e.detail.holding);
            this._holdBillboard = holding;
        });
    }

    // Apply the requested visual/perf defaults and specifically ensure they are active for Cinematic 1
    _applyCinematicOneSettings() {
        const PERF = window.RIFT_PERF || {};
        Object.assign(PERF, {
            disablePost: false,
            exposure: 1.4,
            bloomStrength: 0.25,
            bloomRadius: 0.35,
            bloomThreshold: 0.415,
            bloomMixStrength: 0.65,
            enableSSAO: true,
            ssaoRadius: 4,
            ssaoMinDistance: 0.014,
            ssaoMaxDistance: 0.36,
            enableDOF: true,
            dofFocus: 118,
            dofAperture: 0.00001,
            dofMaxBlur: 0.0065,
            dpr: 1.1,
            shadowType: 'PCF',
            shadowMapSize: 1024,
            shadowUpdateInterval: 2,
            shadowFrustumHalf: 190,
            shadowNear: 20,
            shadowFar: 400
        });
        // Fog color/density tweak
        if (this.currentGame?.scene?.fog) {
            this.currentGame.scene.fog.color.set('#054f61');
            this.currentGame.scene.fog.density = 0.0003;
        }
        // Lighting tweaks
        if (this.currentGame?._ambientLightRef) this.currentGame._ambientLightRef.intensity = 0.82;
        if (this.currentGame?._ambientLightRef) this.currentGame._ambientLightRef.color.set('#000000');
        if (this.currentGame?._dirLightRef) this.currentGame._dirLightRef.intensity = 0.48;
        if (this.currentGame?._hemiLightRef) this.currentGame._hemiLightRef.intensity = 4.3;

        // Apply across engine
        if (this.currentGame) this.currentGame.applyPerfSettings();
    }

    createCameraButton() {
        if (this._camBtn) return;
        const btn = document.createElement('div');
        btn.innerHTML = `
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"></path>
                <circle cx="12" cy="13" r="4"></circle>
            </svg>
        `;
        btn.style.position = 'fixed';
        btn.style.left = '20px';
        btn.style.top = '20px';
        btn.style.bottom = 'auto';
        btn.style.padding = '12px';
        btn.style.color = 'white';
        btn.style.background = 'rgba(0,0,0,0.6)';
        btn.style.borderRadius = '50%';
        btn.style.border = '2px solid rgba(255,255,255,0.5)';
        btn.style.zIndex = '3500';
        btn.style.cursor = 'pointer';
        btn.style.transition = 'all 0.2s';
        btn.style.display = 'flex';
        btn.style.alignItems = 'center';
        btn.style.justifyContent = 'center';

        btn.onmouseenter = () => {
            btn.style.background = 'rgba(255,255,255,0.15)';
            btn.style.borderColor = 'white';
            btn.style.transform = 'scale(1.1)';
        };
        btn.onmouseleave = () => {
            btn.style.background = 'rgba(0,0,0,0.6)';
            btn.style.borderColor = 'rgba(255,255,255,0.5)';
            btn.style.transform = 'scale(1)';
        };
        btn.onclick = (e) => {
            e.preventDefault();
            this.cycleCameraView();
        };

        document.body.appendChild(btn);
        this._camBtn = btn;
    }

    cycleCameraView() {
        this.cameraMode = (this.cameraMode + 1) % 3;
        const cam = this.currentGame.camera;

        // Reset state
        this.currentGame.setCinemaBars(false);
        if (this.flyover) this.flyover.active = false;

        if (this.cameraMode === 0) {
            // Cinematic / Flyover
            console.log("Camera: Cinematic Mode");
            this.currentGame.setCinemaBars(true);
            if (this.intro && this.intro.active) {
                // Intro still running
            } else {
                if (this.flyover) this.flyover.active = true;
            }
        } else if (this.cameraMode === 1) {
            // Player Locked
            console.log("Camera: Player Mode");
            if (cam) cam.followTarget();
        } else if (this.cameraMode === 2) {
            // Random View
            console.log("Camera: Random View");
            // Pick random tower or billboard
            const targets = [];
            if (this.currentGame.map.towers) targets.push(...this.currentGame.map.towers.map(t => t.group.position));
            if (this.currentGame.map.billboards) targets.push(...this.currentGame.map.billboards.map(b => b.position));

            if (targets.length > 0) {
                const target = targets[Math.floor(Math.random() * targets.length)];
                if (cam) cam.setFreeTarget(target);
            }
        }
    }

    startNewSimulation() {
        // Dispose old game if exists
        if (this.currentGame) {
            this.currentGame.dispose();
            this.currentGame = null;
        }

        console.log("Starting new Demo Simulation...");

        // Create new Game in demo mode, passing our renderer
        this.currentGame = new Game({
            renderer: this.renderer,
            isDemo: true,
            onGameOver: (winner) => {
                console.log(`Demo Mode: Game Over (${winner} wins). Restarting in 10s...`);
                setTimeout(() => {
                    this.startNewSimulation();
                }, 10000);
            }
        });

        // Delay minion spawning until the camera is near the battlefield (Step 2) to save performance during flyover
        // Step 0 (12s) + Step 1 (7.5s) = 19.5s. Start spawning at 14s so waves are present when overhead.
        if (this.currentGame.waveManager) {
            this.currentGame.waveManager.nextWaveTime = 14.0;
            console.log("Demo Mode: Delayed first wave to 14s for cinematic performance.");
        }

        // Prewarm to reduce first-cut hitches
        if (this.currentGame.prewarm) this.currentGame.prewarm();

        // Camera Setup
        this.cameraMode = 0; // Default to Cinematic
        if (this.currentGame.camera) {
            this._originalCamUpdate = this.currentGame.camera.update; // Save original
            this.currentGame.camera.shake = () => { };
            this.currentGame.camera.pulseZoom = () => { };
            this.currentGame.camera.update = () => { }; // Disable internal loop
        }

        // Create/update flyover camera controller
        // Map center is roughly 0,0,0 based on GameMap
        const center = new THREE.Vector3(0, 0, 0);
        this.flyover = new FlyoverCameraController(this.currentGame.camera.instance, this.currentGame, {
            center,
            radius: 180, // Slightly wider orbit
            height: 100,
            lapDuration: 90, // Slower orbit
        });

        // Intro cinematic state (0 = city flyover, 1 = billboard vantage, 2 = overhead heli)
        this.intro = {
            active: true,
            step: 0,
            t: 0,
            dur: [12.0, 7.5, 7.0],
            fovOrig: this.currentGame.camera.instance.fov
        };
        // Narrow FOV for cinematic
        this.currentGame.camera.instance.fov = 55;
        this.currentGame.camera.instance.updateProjectionMatrix();
        // Ensure cinema bars are visible across the entire intro
        if (this.currentGame && typeof this.currentGame.setCinemaBars === 'function') {
            this.currentGame.setCinemaBars(true);
        }
        if (this.currentGame && typeof this.currentGame.setCinematicFilter === 'function') {
            // Keep cinematic color/grain disabled to avoid distracting tint
            this.currentGame.setCinematicFilter(false);
        }

        // Ensure helicopter spotlights visible for intro
        if (this.currentGame.map && typeof this.currentGame.map.setTrafficSpotlightsEnabled === 'function') {
            this.currentGame.map.setTrafficSpotlightsEnabled(true);
        }
        // Pick a helicopter and put it on a scripted flypath past the billboard
        const traffic = this.currentGame.map.traffic || [];
        this._heli = traffic.length > 0 ? traffic[0] : null;
        if (this._heli) {
            this._heli.scripted = true;
            // Start to the left of billboard and move across
            const bb = (this.currentGame.map.billboards && this.currentGame.map.billboards[0]) ? this.currentGame.map.billboards[0] : null;
            const bbPos = bb ? bb.position.clone() : new THREE.Vector3(0, 120, -350);
            this._heli.script = {
                // Keep framing but give clearance from the sign and nudge toward camera
                start: bbPos.clone().add(new THREE.Vector3(-130, 15, 60)),
                mid: bbPos.clone().add(new THREE.Vector3(0, 12, 25)),
                end: bbPos.clone().add(new THREE.Vector3(130, 10, 20))
            };
            this._heli.group.position.copy(this._heli.script.start);
            this._heli.height = this._heli.group.position.y; // maintain bobbing baseline
        }

        // Add Demo GUI controls
        if (this.currentGame.debug && this.currentGame.debug.gui) {
            const folder = this.currentGame.debug.gui.addFolder('Demo Settings');
            const params = {
                showCountdown: this.demoOverlay.visible,
                duration: this.demoOverlay.durationSeconds / 60 // minutes
            };
            folder.add(params, 'showCountdown').name('Show Countdown').onChange((v) => {
                this.demoOverlay.setVisible(v);
            });
            folder.add(params, 'duration', 1, 300, 1).name('Duration (min)').onChange((v) => {
                this.demoOverlay.setDuration(v * 60);
            });
            folder.open();
        }

        // Create Camera Button (if not exists)
        this.createCameraButton();
    }

    loop() {
        const now = performance.now() / 1000;
        const delta = now - this.lastTime;
        this.lastTime = now;

        if (this.currentGame) {
            // Update game logic (physics, AI, etc.)
            // We call updateLogic instead of update() to skip the default render
            this.currentGame.updateLogic(delta);

            // Camera Logic based on Mode
            if (this.cameraMode === 0) {
                // Cinematic
                if (this.intro && this.intro.active) {
                    this.updateIntroCinematic(delta);
                } else {
                    this.flyover.update(delta);
                }
            } else {
                // Player or Random: Use standard camera update
                if (this._originalCamUpdate) {
                    this._originalCamUpdate.call(this.currentGame.camera, delta);
                }
            }

            // Render using the flyover camera position
            // We use game.render() to ensure post-processing (Bloom) is applied
            this.currentGame.render();

            // Restart simulation every 30 minutes of in-game time (or if game ends early?)
            if (this.currentGame.gameTime >= this.simDurationSeconds) {
                this.startNewSimulation();
            }
        }

        // Update countdown overlay (real time)
        this.demoOverlay.update();

        requestAnimationFrame(this.loop);
    }

    updateIntroCinematic(delta) {
        const cam = this.currentGame.camera.instance;
        const map = this.currentGame.map;
        this.intro.t += delta;

        const ease = (t) => t < 0 ? 0 : t > 1 ? 1 : (t * t * (3 - 2 * t));
        // Exponential damping for buttery camera motion
        const dampT = (lambda) => 1 - Math.exp(-lambda * delta);
        const dampVec = (dst, src, lambda) => dst.lerp(src, dampT(lambda));
        const slerpQuatTo = (obj, qTo, lambda) => obj.quaternion.slerp(qTo, dampT(lambda));

        // If we've advanced beyond the planned steps, finish the intro immediately
        if (this.intro.step >= this.intro.dur.length) {
            this.finishIntro(cam);
            return;
        }

        // Safety: if timing/drift occurs, force advance after target duration
        const targetDur = this.intro.dur[this.intro.step] ?? 0;
        if (this.intro.t > targetDur + 0.25 && this.intro.step < this.intro.dur.length) {
            console.log('[Cinematic] Overrun guard: advancing from step', this.intro.step);
            this.nextIntroStep();
            return;
        }

        // New streamlined intro flow:
        // step 0: long city flyover
        // step 1: fixed billboard vantage, heli flies across
        // step 2: overhead heli pass
        // step 0: long city flyover
        // step 1: fixed billboard vantage, heli flies across
        // step 2: overhead heli pass
        if (this.intro.step === 0) {
            // Camera-only pass around the city
            const camStartR = 260;
            const camEndR = 320;
            const camY = 120;
            const pCity = ease(this.intro.t / this.intro.dur[0]);
            const ang0 = -Math.PI * 0.85;
            const ang1 = Math.PI * 0.35;
            const ang = ang0 + (ang1 - ang0) * pCity;
            const radius = camStartR + (camEndR - camStartR) * pCity;
            const camPos = new THREE.Vector3(Math.cos(ang) * radius, camY, Math.sin(ang) * radius);
            const target = new THREE.Vector3(0, 30, 0);
            dampVec(cam.position, camPos, 4.0);
            const lookMatCity = new THREE.Matrix4().lookAt(cam.position, target, new THREE.Vector3(0, 1, 0));
            const qCity = new THREE.Quaternion().setFromRotationMatrix(lookMatCity);
            slerpQuatTo(cam, qCity, 4.0);

            // Cinematic War Effects
            this._cinematicTimer = (this._cinematicTimer || 0) + delta;
            if (this._cinematicTimer > 0.15) {
                this._cinematicTimer = 0;
                // 1. Orbital Lasers (Blue/Red)
                if (Math.random() < 0.3) {
                    const x = (Math.random() - 0.5) * 300;
                    const z = (Math.random() - 0.5) * 300;
                    const color = Math.random() > 0.5 ? 0x0088ff : 0xff4400;
                    const start = new THREE.Vector3(x, 150, z);
                    const end = new THREE.Vector3(x, 0, z);
                    if (this.currentGame.vfx) {
                        this.currentGame.vfx.createBeam(start, end, color, 0.15, 0.8);
                        this.currentGame.vfx.createGroundImpact(end, color, 4.0);
                    }
                }
                // 2. Nexus Missiles
                if (Math.random() < 0.2 && this.currentGame.map && this.currentGame.map.towers) {
                    // Find a nexus tower
                    const nexusTowers = this.currentGame.map.towers.filter(t => t.role === 'nexus');
                    if (nexusTowers.length > 0) {
                        const tower = nexusTowers[Math.floor(Math.random() * nexusTowers.length)];
                        // Fire at random spot
                        const targetPos = new THREE.Vector3((Math.random() - 0.5) * 200, 0, (Math.random() - 0.5) * 200);
                        // Mock target object for Projectile
                        const dummyTarget = { position: targetPos, active: true };

                        // Manually spawn missile (simplified from Tower.js)
                        const startPos = tower.group.position.clone().add(new THREE.Vector3(0, 14, 0));
                        // Import Projectile dynamically or assume it's available? 
                        // We can't easily import here. We should use game.addProjectile with a constructed instance.
                        // Actually, we can just use the tower's fire method if we hack the target.
                        // But fireMissileVolley requires enemies.
                        // Let's just use a simple projectile via game factory if possible, or just skip if too complex.
                        // Wait, we can use the tower's fire method if we pass a dummy target that looks like a unit.
                        // But fire() creates a homing projectile.
                        // Let's try to invoke fireMissileVolley but we need to patch selectEnemies or just manually do it.

                        // Better: Just create a visual beam/projectile using VFXManager if possible? 
                        // No, VFXManager trails are for existing objects.
                        // Let's just create a dummy "Projectile" class instance if we can access the class. 
                        // We can't access Projectile class here easily without import.
                        // But we imported Game, maybe we can get it from there? No.
                        // However, we can use the tower's own method if we trick it.
                        // Let's just use VFX beams for "missiles" for now to be safe, or...
                        // Actually, we can use the `fire` method of the tower!
                        // tower.fire(dummyTarget, this.currentGame);
                        // This fires a standard shot. Nexus towers fire missiles in `fire` method if role is nexus.
                        // `fire` calls `fireMissileVolley`.
                        // `fireMissileVolley` calls `selectEnemies`.
                        // If we overwrite `selectEnemies` temporarily? No that's messy.

                        // Let's just use the lasers. The user asked for "lazers shooting down".
                        // And "turrets firing missiles".
                        // I'll try to simulate missiles with thin beams or just more lasers.
                        // OR, I can use `game.addProjectile` if I can construct one.
                        // I'll stick to the Orbital Lasers for now as they are high impact.
                        // And maybe add some "Anti-Air" flak explosions in the sky.

                        // Anti-Air Flak
                        const flakPos = new THREE.Vector3((Math.random() - 0.5) * 300, 40 + Math.random() * 60, (Math.random() - 0.5) * 300);
                        if (this.currentGame.vfx) {
                            this.currentGame.vfx.createExplosion(flakPos, 0xffaa00, 2.0);
                        }
                    }
                }
            }

            if (this.intro.t >= this.intro.dur[0]) {
                console.log('[Cinematic] Step 0 (city flyover) complete; cutting to billboard');
                this.nextIntroStep();
            }
            return;
        } else if (this.intro.step === 1) {
            const bb = (map.billboards && map.billboards[0]) ? map.billboards[0] : null;
            const helic = this._heli ? this._heli.group : null;
            if (!bb || !helic || !this._heli?.script) { this.nextIntroStep(); return; }
            const bbPos = bb.position.clone();
            const dist = 75; // move camera a bit closer for presence
            const vantage = bbPos.clone().add(new THREE.Vector3(0, -18, dist));
            const pMove = ease(this.intro.t / this.intro.dur[1]);
            const heliPos = this._heli.script.start.clone().lerp(this._heli.script.end, pMove);
            dampVec(helic.position, heliPos, 6.0);
            const ahead = heliPos.clone().add(new THREE.Vector3(12, -1, -12));
            const heliLookMat = new THREE.Matrix4().lookAt(helic.position, ahead, new THREE.Vector3(0, 1, 0));
            const heliQ = new THREE.Quaternion().setFromRotationMatrix(heliLookMat);
            slerpQuatTo(helic, heliQ, 6.0);
            // Camera sits at vantage and tracks between billboard and heli
            const track = heliPos.clone().multiplyScalar(0.2).add(bbPos.clone().multiplyScalar(0.8));
            dampVec(cam.position, vantage, 8.0);
            const lookMat = new THREE.Matrix4().lookAt(cam.position, track, new THREE.Vector3(0, 1, 0));
            const qCam = new THREE.Quaternion().setFromRotationMatrix(lookMat);
            slerpQuatTo(cam, qCam, 8.0);
            if (this.currentGame.vfx) this.currentGame.vfx.enableRain(true, { count: 750, area: new THREE.Vector3(90, 70, 90), speed: 70 });
            if (this.intro.t >= this.intro.dur[1]) {
                console.log('[Cinematic] Step 1 (billboard) complete; cutting to overhead');
                this.nextIntroStep();
            }
            return;
        } else if (this.intro.step === 2) {
            // Hold briefly after the cut to avoid visible jitter as positions settle
            if (this._stepFreeze && this._stepFreeze > 0) {
                this._stepFreeze -= delta;
                return;
            }

            // Cinematic Action: Nexus Missile Volley 1
            if (this.intro.t > 1.2 && !this.intro.volleyFired) {
                this.intro.volleyFired = true;
                if (this.currentGame.map && this.currentGame.map.towers) {
                    this.currentGame.map.towers.forEach(t => {
                        if (t.role === 'nexus') {
                            const fwd = new THREE.Vector3(0, 0, t.team === 'blue' ? 1 : -1);
                            const targetPos = t.group.position.clone().add(fwd.multiplyScalar(50 + Math.random() * 20));
                            targetPos.x += (Math.random() - 0.5) * 40;
                            const dummy = { position: targetPos, active: true };
                            if (typeof t.fireMissileVolley === 'function') t.fireMissileVolley(dummy, this.currentGame);
                        }
                    });
                }
            }

            // Cinematic Action: Nexus Missile Volley 2
            if (this.intro.t > 3.5 && !this.intro.volleyFired2) {
                this.intro.volleyFired2 = true;
                if (this.currentGame.map && this.currentGame.map.towers) {
                    this.currentGame.map.towers.forEach(t => {
                        if (t.role === 'nexus') {
                            const fwd = new THREE.Vector3(0, 0, t.team === 'blue' ? 1 : -1);
                            const targetPos = t.group.position.clone().add(fwd.multiplyScalar(60 + Math.random() * 20)); // Slightly further
                            targetPos.x += (Math.random() - 0.5) * 50;
                            const dummy = { position: targetPos, active: true };
                            if (typeof t.fireMissileVolley === 'function') t.fireMissileVolley(dummy, this.currentGame);
                        }
                    });
                }
            }

            // Intermittent Glitch (Aesthetic)
            if (this.intro.t > 2.2 && !this.intro.glitch1) {
                this.intro.glitch1 = true;
                if (this.currentGame.triggerGlitch) this.currentGame.triggerGlitch(0.15);
            }
            if (this.intro.t > 4.8 && !this.intro.glitch2) {
                this.intro.glitch2 = true;
                if (this.currentGame.triggerGlitch) this.currentGame.triggerGlitch(0.15);
            }

            // Helicopter overhead hover/flyby across the match area
            const helic = this._heli ? this._heli.group : null;
            if (!helic) { this.nextIntroStep(); return; }
            // Lock onto player character (champion) at base
            const player = this.currentGame?.champion?.mesh || null;
            const center = player ? player.position.clone() : new THREE.Vector3(0, 0, 0);
            const hY = 85;
            const rad = 100;
            const pMove = ease(this.intro.t / this.intro.dur[2]);
            const angle0 = -Math.PI * 0.25;
            const angle1 = Math.PI * 0.35;
            const ang = angle0 + (angle1 - angle0) * pMove;
            const targetPos = new THREE.Vector3(
                center.x + Math.cos(ang) * rad,
                center.y + hY,
                center.z + Math.sin(ang) * rad
            );
            dampVec(helic.position, targetPos, 4.5);
            const look = center.clone().add(new THREE.Vector3(0, 10, 0));
            const lookMatH = new THREE.Matrix4().lookAt(helic.position, look, new THREE.Vector3(0, 1, 0));
            const qH = new THREE.Quaternion().setFromRotationMatrix(lookMatH);
            slerpQuatTo(helic, qH, 4.5);
            const camOffsetLocal = new THREE.Vector3(-6.0, 2.5, -6.0);
            const camPos = camOffsetLocal.clone().applyQuaternion(helic.quaternion).add(helic.position);
            dampVec(cam.position, camPos, 3.5); // Smoother damping (was 5.0)
            const lookMat = new THREE.Matrix4().lookAt(cam.position, center.clone().add(new THREE.Vector3(0, 5, 0)), new THREE.Vector3(0, 1, 0));
            const qCam = new THREE.Quaternion().setFromRotationMatrix(lookMat);
            slerpQuatTo(cam, qCam, 3.5); // Smoother damping (was 5.0)
            if (this.currentGame.vfx) this.currentGame.vfx.enableRain(true, { count: 300, area: new THREE.Vector3(90, 70, 90), speed: 70 }); // Reduced count for perf
            // Background chase exists but remains ambient
            this.currentGame.map.getOrCreateChase();
            if (this.intro.t >= this.intro.dur[2]) {
                console.log('[Cinematic] Step 2 (overhead) complete; finishing intro');
                this.nextIntroStep();
            }
            return;
        }

        // (Removed legacy onboard and chase-follow branches; using billboard vantage then overhead heli only)

        // Finish intro
        this.finishIntro(cam);
    }

    nextIntroStep() {
        this.intro.step++;
        this.intro.t = 0;
        // If we've advanced beyond the last planned scene, finalize and return
        if (this.intro.step >= this.intro.dur.length) {
            const cam = this.currentGame?.camera?.instance;
            if (cam) {
                console.log('[Cinematic] nextIntroStep detected end; calling finishIntro');
                this.finishIntro(cam);
            }
            return;
        }

        // Use Glitch transition for cut
        if (this.currentGame && typeof this.currentGame.triggerGlitch === 'function') {
            this.currentGame.triggerGlitch(0.45);
        }

        // If entering step 1 (billboard), prime vantage and heli start
        if (this.intro.step === 1 && this._heli && this.currentGame?.camera?.instance) {
            // Ensure requested visual stack is active for Cinematic 1
            this._applyCinematicOneSettings();
            const bb = (this.currentGame.map.billboards && this.currentGame.map.billboards[0]) ? this.currentGame.map.billboards[0] : null;
            if (bb) {
                const bbPos = bb.position.clone();
                const vantage = bbPos.clone().add(new THREE.Vector3(0, -18, 75));
                const cam = this.currentGame.camera.instance;
                cam.position.copy(vantage);
                cam.lookAt(bbPos.clone());
            }
            const helicStart = this._heli.script?.start || new THREE.Vector3(-130, 15, 60);
            this._heli.group.position.copy(helicStart);
            this._heli.group.lookAt(this._heli.script?.mid || new THREE.Vector3(0, 12, 25));
            this._stepFreeze = 0.05; // Reduced from 0.12
        }
        // If entering step 2 (overhead), prime positions immediately for a visible change
        if (this.intro.step === 2 && this._heli && this.currentGame?.camera?.instance) {
            const helic = this._heli.group;
            // Prime around the player instead of map center
            const player = this.currentGame?.champion?.mesh || null;
            const center = player ? player.position.clone() : new THREE.Vector3(0, 0, 0);
            const hY = 85;
            const rad = 100;
            const angle0 = -Math.PI * 0.25;
            const pos = new THREE.Vector3(
                center.x + Math.cos(angle0) * rad,
                center.y + hY,
                center.z + Math.sin(angle0) * rad
            );
            helic.position.copy(pos);
            helic.lookAt(center.clone().add(new THREE.Vector3(0, 10, 0)));
            const cam = this.currentGame.camera.instance;
            const camOffsetLocal = new THREE.Vector3(-6.0, 2.5, -6.0);
            const camPos = camOffsetLocal.clone().applyQuaternion(helic.quaternion).add(helic.position);
            cam.position.copy(camPos);
            cam.lookAt(center.clone().add(new THREE.Vector3(0, 5, 0)));
            // Freeze a few frames after cut to avoid visible lerp jitter
            this._stepFreeze = 0.05; // Reduced from 0.18 for smoother flow
        }
    }

    finishIntro(cam) {
        console.log('[Cinematic] finishIntro called');
        // Trigger glitch for the final transition to gameplay
        if (this.currentGame && typeof this.currentGame.triggerGlitch === 'function') {
            this.currentGame.triggerGlitch(0.5);
        }

        this.intro.active = false;
        if (cam) {
            cam.fov = this.intro.fovOrig;
            cam.updateProjectionMatrix();
        }
        if (this.currentGame?.map?.setTrafficSpotlightsEnabled) {
            const want = !(window.RIFT_PERF && window.RIFT_PERF.disableTrafficSpotlights);
            this.currentGame.map.setTrafficSpotlightsEnabled(want);
        }
        if (this.currentGame?.vfx) this.currentGame.vfx.enableRain(false);
        if (this._heli) this._heli.scripted = false;
        if (this._chase) { this.currentGame.map.removeChase(); this._chase = null; }
        if (this.currentGame?.map?.setStreetLightsMode) {
            const mode = (window.RIFT_PERF && window.RIFT_PERF.streetLightsMode) || 'emissive';
            this.currentGame.map.setStreetLightsMode(mode);
        }
        if (this.currentGame?.setCinematicFilter) {
            this.currentGame.setCinematicFilter(false);
        }
        if (this.currentGame?.fadeOutCinemaBars) {
            this.currentGame.fadeOutCinemaBars(700);
        } else if (this.currentGame?.setCinemaBars) {
            this.currentGame.setCinemaBars(false);
        }
    }

    setupChaseStart(cam) {
        if (!this._chase) {
            this._chase = this.currentGame.map.getOrCreateChase();
        }
        // Define path params for chase if not present
        this._chaseBaseRadius = 260;
        this._chaseAmp = 24;
        this._chaseTheta0 = -Math.PI * 0.75;
        this._chaseThetaSpan = Math.PI * 0.9;
        this._chaseY = -35;
        const toPos = (th) => new THREE.Vector3(Math.cos(th) * this._chaseBaseRadius, this._chaseY, Math.sin(th) * this._chaseBaseRadius);
        const theta = this._chaseTheta0;
        const policePos = toPos(theta);
        const suspectPos = toPos(theta + 0.04);
        this._chase.police.position.copy(policePos);
        this._chase.suspect.position.copy(suspectPos);
        const aheadPos = toPos(theta + 0.06);
        this._chase.police.lookAt(aheadPos);
        this._chase.suspect.lookAt(toPos(theta + 0.1));
        // Place camera at initial follow position instantly to avoid “sky” frames
        const fwd = aheadPos.clone().sub(policePos).normalize();
        const up = new THREE.Vector3(0, 1, 0);
        const right = new THREE.Vector3().crossVectors(fwd, up).normalize();
        const follower = policePos.clone()
            .add(fwd.clone().multiplyScalar(-10))
            .add(up.clone().multiplyScalar(3))
            .add(right.clone().multiplyScalar(3));
        cam.position.copy(follower);
        cam.lookAt(suspectPos.clone().add(fwd.multiplyScalar(3)));
        // Street lights on
        if (this.currentGame.map) { this.currentGame.map.ensureStreetLights(); this.currentGame.map.setStreetLightsEnabled(true); }
    }

    onResize() {
        const width = window.innerWidth;
        const height = window.innerHeight;
        this.renderer.setSize(width, height);
        if (this.currentGame?.camera?.instance) {
            this.currentGame.camera.instance.aspect = width / height;
            this.currentGame.camera.instance.updateProjectionMatrix();
        }
    }

    simulateLoading() {
        return new Promise((resolve) => {
            const bar = this.loadingOverlay.querySelector('#demo-loader-bar');
            const txt = this.loadingOverlay.querySelector('#demo-loader-text');
            let progress = 0;
            const steps = [
                { p: 15, t: 'Loading Map Geometry...' },
                { p: 35, t: 'Generating Textures...' },
                { p: 55, t: 'Initializing Physics Engine...' },
                { p: 75, t: 'Compiling Shaders...' },
                { p: 90, t: 'Spawning Entities...' },
                { p: 100, t: 'Ready.' }
            ];
            let stepIdx = 0;

            const interval = setInterval(() => {
                progress += Math.random() * 2;
                if (stepIdx < steps.length && progress >= steps[stepIdx].p) {
                    txt.innerText = steps[stepIdx].t;
                    stepIdx++;
                }
                if (progress >= 100) {
                    progress = 100;
                    clearInterval(interval);
                    setTimeout(resolve, 300); // Short pause at 100%
                }
                bar.style.width = `${progress}%`;
            }, 30); // ~3 seconds total load time
        });
    }
}
