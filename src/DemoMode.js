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
            powerPreference: "high-performance"
        });
        this.renderer.setSize(window.innerWidth, window.innerHeight);
        this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
        this.renderer.shadowMap.enabled = true;
        this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
        this.renderer.outputColorSpace = THREE.SRGBColorSpace;
        this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
        this.renderer.toneMappingExposure = 1.1;

        // Append to container (Game expects #game-container, but we can append directly or ensure element exists)
        const gameContainer = document.getElementById('game-container') || document.body;
        gameContainer.appendChild(this.renderer.domElement);

        this.demoOverlay = new DemoOverlay(demoDurationSeconds);

        this.currentGame = null;
        this.flyover = null;

        this.lastTime = performance.now() / 1000;

        window.addEventListener('resize', () => this.onResize());
        this.startNewSimulation();
        this.loop = this.loop.bind(this);
        requestAnimationFrame(this.loop);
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

        // Disable camera shake and internal update in demo mode to prevent jitter/conflict
        if (this.currentGame.camera) {
            this.currentGame.camera.shake = () => { };
            this.currentGame.camera.pulseZoom = () => { };
            this.currentGame.camera.update = () => { }; // Disable internal camera logic (follow/zoom)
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
    }

    loop() {
        const now = performance.now() / 1000;
        const delta = now - this.lastTime;
        this.lastTime = now;

        if (this.currentGame) {
            // Update game logic (physics, AI, etc.)
            // We call updateLogic instead of update() to skip the default render
            this.currentGame.updateLogic(delta);
            // Camera: run intro timeline first
            if (this.intro && this.intro.active) {
                this.updateIntroCinematic(delta);
            } else {
                // Resume flyover control
                this.flyover.update(delta);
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
            // Helicopter overhead hover/flyby across the match area
            const helic = this._heli ? this._heli.group : null;
            if (!helic) { this.nextIntroStep(); return; }
            const center = new THREE.Vector3(0, 0, 0);
            const hY = 85;
            const rad = 100;
            const pMove = ease(this.intro.t / this.intro.dur[2]);
            const angle0 = -Math.PI * 0.25;
            const angle1 = Math.PI * 0.35;
            const ang = angle0 + (angle1 - angle0) * pMove;
            const targetPos = new THREE.Vector3(Math.cos(ang) * rad, hY, Math.sin(ang) * rad);
            dampVec(helic.position, targetPos, 4.5);
            const look = center.clone().add(new THREE.Vector3(0, 10, 0));
            const lookMatH = new THREE.Matrix4().lookAt(helic.position, look, new THREE.Vector3(0, 1, 0));
            const qH = new THREE.Quaternion().setFromRotationMatrix(lookMatH);
            slerpQuatTo(helic, qH, 4.5);
            const camOffsetLocal = new THREE.Vector3(-6.0, 2.5, -6.0);
            const camPos = camOffsetLocal.clone().applyQuaternion(helic.quaternion).add(helic.position);
            dampVec(cam.position, camPos, 5.0);
            const lookMat = new THREE.Matrix4().lookAt(cam.position, center.clone().add(new THREE.Vector3(0, 5, 0)), new THREE.Vector3(0, 1, 0));
            const qCam = new THREE.Quaternion().setFromRotationMatrix(lookMat);
            slerpQuatTo(cam, qCam, 5.0);
            if (this.currentGame.vfx) this.currentGame.vfx.enableRain(true, { count: 700, area: new THREE.Vector3(90, 70, 90), speed: 70 });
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

        // Use glitch for a harder cut that hides priming
        if (this.currentGame && typeof this.currentGame.triggerGlitch === 'function') {
            this.currentGame.triggerGlitch(0.45, false);
        }

        // If entering step 1 (billboard), prime vantage and heli start
        if (this.intro.step === 1 && this._heli && this.currentGame?.camera?.instance) {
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
            this._stepFreeze = 0.12;
        }
        // If entering step 2 (overhead), prime positions immediately for a visible change
        if (this.intro.step === 2 && this._heli && this.currentGame?.camera?.instance) {
            const helic = this._heli.group;
            const center = new THREE.Vector3(0, 0, 0);
            const hY = 85;
            const rad = 100;
            const angle0 = -Math.PI * 0.25;
            const pos = new THREE.Vector3(Math.cos(angle0) * rad, hY, Math.sin(angle0) * rad);
            helic.position.copy(pos);
            helic.lookAt(center.clone().add(new THREE.Vector3(0, 10, 0)));
            const cam = this.currentGame.camera.instance;
            const camOffsetLocal = new THREE.Vector3(-6.0, 2.5, -6.0);
            const camPos = camOffsetLocal.clone().applyQuaternion(helic.quaternion).add(helic.position);
            cam.position.copy(camPos);
            cam.lookAt(center.clone().add(new THREE.Vector3(0, 5, 0)));
            // Freeze a few frames after cut to avoid visible lerp jitter
            this._stepFreeze = 0.18;
        }
    }

    finishIntro(cam) {
        console.log('[Cinematic] finishIntro called');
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
}
