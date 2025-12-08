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

        // Intro cinematic state
        this.intro = {
            active: true,
            step: 0, // 0 = heli billboard vantage, 1 = police chase
            t: 0,
            dur: [7.0, 7.0],
            fovOrig: this.currentGame.camera.instance.fov
        };
        // Narrow FOV for cinematic
        this.currentGame.camera.instance.fov = 55;
        this.currentGame.camera.instance.updateProjectionMatrix();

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
                start: bbPos.clone().add(new THREE.Vector3(-140, 15, 40)),
                mid:   bbPos.clone().add(new THREE.Vector3(0, 12, 10)),
                end:   bbPos.clone().add(new THREE.Vector3(140, 10, -20))
            };
            this._heli.group.position.copy(this._heli.script.start);
            this._heli.height = this._heli.group.position.y; // maintain bobbing baseline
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

        // New streamlined intro flow:
        // step 0: fixed billboard vantage, heli flies across
        // step 1: police chase with follow cam and street lights
        if (this.intro.step === 0) {
            const bb = (map.billboards && map.billboards[0]) ? map.billboards[0] : null;
            const helic = this._heli ? this._heli.group : null;
            if (!bb || !helic || !this._heli?.script) { this.nextIntroStep(); return; }
            const bbPos = bb.position.clone();
            const dist = 60; // ~200ft
            const vantage = bbPos.clone().add(new THREE.Vector3(0, -15, dist));
            const pMove = ease(this.intro.t / this.intro.dur[0]);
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
            if (this.intro.t >= this.intro.dur[0]) this.nextIntroStep();
            return;
        } else if (this.intro.step === 1) {
            // Police chase step (smooth follow cam). Ensure street lights on.
            if (!this._chase) {
                this.setupChaseStart(cam);
            }
            const p = ease(this.intro.t / this.intro.dur[1]);
            const theta = this._chaseTheta0 + p * this._chaseThetaSpan;
            const radius = this._chaseBaseRadius + Math.sin(p * Math.PI * 4) * this._chaseAmp;
            const aheadTheta = theta + 0.06;
            const toPos = (th) => new THREE.Vector3(Math.cos(th) * radius, this._chaseY, Math.sin(th) * radius);
            const policePos = toPos(theta);
            const suspectPos = toPos(theta + 0.04);
            const aheadPos = toPos(aheadTheta);
            this._chase.police.position.lerp(policePos, dampT(5.0));
            this._chase.suspect.position.lerp(suspectPos, dampT(5.0));
            this._chase.police.lookAt(aheadPos);
            this._chase.suspect.lookAt(toPos(theta + 0.1));
            // Siren alt pulse
            const pulse = (Math.sin(performance.now() * 0.02) + 1) * 0.5;
            if (this._chase.sirenL) this._chase.sirenL.intensity = 1.5 + pulse * 3.0;
            if (this._chase.sirenR) this._chase.sirenR.intensity = 3.0 - pulse * 3.0;
            // Smooth follow camera just behind police
            const fwd = aheadPos.clone().sub(policePos).normalize();
            const up = new THREE.Vector3(0, 1, 0);
            const right = new THREE.Vector3().crossVectors(fwd, up).normalize();
            const follower = policePos.clone()
                .add(fwd.clone().multiplyScalar(-10))
                .add(up.clone().multiplyScalar(3))
                .add(right.clone().multiplyScalar(3));
            dampVec(cam.position, follower, 6.0);
            const lookMat = new THREE.Matrix4().lookAt(cam.position, suspectPos.clone().add(fwd.multiplyScalar(3)), up);
            const qCam = new THREE.Quaternion().setFromRotationMatrix(lookMat);
            slerpQuatTo(cam, qCam, 6.0);
            if (this.currentGame.vfx) this.currentGame.vfx.enableRain(true, { count: 800, area: new THREE.Vector3(90, 70, 90), speed: 80 });
            if (this.currentGame.map) { this.currentGame.map.ensureStreetLights(); this.currentGame.map.setStreetLightsEnabled(true); this.currentGame.map.setStreetLightsMode('lights'); }
            if (this.intro.t >= this.intro.dur[1]) this.nextIntroStep();
            return;
        }

        if (this.intro.step === 0) {
            // Onboard helicopter shot (camera mounted near cockpit, with smooth damping)
            const helic = this._heli ? this._heli.group : null;
            if (!helic) { this.nextIntroStep(); return; }
            // Animate heli from start -> mid during step 0
            if (this._heli && this._heli.script) {
                const pMove = ease(this.intro.t / this.intro.dur[0]);
                const pos = this._heli.script.start.clone().lerp(this._heli.script.mid, pMove);
                dampVec(this._heli.group.position, pos, 6.0);
                // Smoothly orient helicopter toward forward path
                const ahead = pos.clone().add(new THREE.Vector3(10, -1, -8));
                const lookMat = new THREE.Matrix4().lookAt(this._heli.group.position, ahead, new THREE.Vector3(0, 1, 0));
                const q = new THREE.Quaternion().setFromRotationMatrix(lookMat);
                slerpQuatTo(this._heli.group, q, 6.0);
            }
            const hePos = helic.position.clone();
            // Camera offset in helicopter local space for stable framing
            const camOffsetLocal = new THREE.Vector3(0.5, 0.8, 0.3); // slight right shoulder cam
            const camOffsetWorld = camOffsetLocal.clone().applyQuaternion(helic.quaternion).add(hePos);
            dampVec(cam.position, camOffsetWorld, 7.0);
            const lookTarget = hePos.clone().add(new THREE.Vector3(0, 0.4, 1.6).applyQuaternion(helic.quaternion));
            const lookMat = new THREE.Matrix4().lookAt(cam.position, lookTarget, new THREE.Vector3(0, 1, 0));
            const qCam = new THREE.Quaternion().setFromRotationMatrix(lookMat);
            slerpQuatTo(cam, qCam, 7.0);
            if (this.intro.t >= this.intro.dur[0]) this.nextIntroStep();
            return;
        }

        if (this.intro.step === 1) {
            // Police chase through outer city ring
            if (!this._chase) {
                this._chase = this.currentGame.map.getOrCreateChase();
                // Initialize path params
                this._chaseBaseRadius = 260;
                this._chaseAmp = 24;
                this._chaseTheta0 = -Math.PI * 0.75; // start near billboard side
                this._chaseThetaSpan = Math.PI * 0.9; // sweep across ring
                // Height slightly above ring floor (buildings at -50 base)
                this._chaseY = -35;
            }
            const p = ease(this.intro.t / this.intro.dur[1]);
            const theta = this._chaseTheta0 + p * this._chaseThetaSpan;
            const radius = this._chaseBaseRadius + Math.sin(p * Math.PI * 4) * this._chaseAmp;
            const aheadTheta = theta + 0.06;
            // Compute positions
            const toPos = (th) => new THREE.Vector3(Math.cos(th) * radius, this._chaseY, Math.sin(th) * radius);
            const policePos = toPos(theta);
            const suspectPos = toPos(theta + 0.04); // suspect slightly ahead
            const aheadPos = toPos(aheadTheta);
            // Update groups
            this._chase.police.position.lerp(policePos, delta * 5);
            this._chase.suspect.position.lerp(suspectPos, delta * 5);
            this._chase.police.lookAt(aheadPos);
            this._chase.suspect.lookAt(toPos(theta + 0.1));
            // Siren pulse
            const pulse = (Math.sin(performance.now() * 0.02) + 1) * 0.5; // 0..1
            if (this._chase.sirenL) this._chase.sirenL.intensity = 1.5 + pulse * 3.0;
            if (this._chase.sirenR) this._chase.sirenR.intensity = 3.0 - pulse * 3.0; // opposite phase

            // Follow camera just behind police, offset to side
            const fwd = aheadPos.clone().sub(policePos).normalize();
            const up = new THREE.Vector3(0, 1, 0);
            const right = new THREE.Vector3().crossVectors(fwd, up).normalize();
            const camTarget = policePos.clone()
                .add(fwd.clone().multiplyScalar(-10))
                .add(up.clone().multiplyScalar(3))
                .add(right.clone().multiplyScalar(3));
            cam.position.lerp(camTarget, delta * 3);
            cam.lookAt(suspectPos.clone().add(fwd.multiplyScalar(3)));
            // Keep gentle rain
            if (this.currentGame.vfx) this.currentGame.vfx.enableRain(true, { count: 800, area: new THREE.Vector3(90, 70, 90), speed: 80 });
            // Ensure street lights visible for chase
            if (this.currentGame.map) { this.currentGame.map.ensureStreetLights(); this.currentGame.map.setStreetLightsEnabled(true); }
            if (this.intro.t >= this.intro.dur[1]) this.nextIntroStep();
            return;
        }

        // Finish intro
        this.intro.active = false;
        cam.fov = this.intro.fovOrig;
        cam.updateProjectionMatrix();
        // Restore traffic spotlights to runtime preference
        if (this.currentGame.map && typeof this.currentGame.map.setTrafficSpotlightsEnabled === 'function') {
            const want = !(window.RIFT_PERF && window.RIFT_PERF.disableTrafficSpotlights);
            this.currentGame.map.setTrafficSpotlightsEnabled(want);
        }
        // Disable rain and release helicopter scripting
        if (this.currentGame.vfx) this.currentGame.vfx.enableRain(false);
        if (this._heli) this._heli.scripted = false;
        // Remove chase vehicles
        if (this._chase) { this.currentGame.map.removeChase(); this._chase = null; }
        // Apply configured street light mode after intro
        if (this.currentGame.map && typeof this.currentGame.map.setStreetLightsMode === 'function') {
            const mode = (window.RIFT_PERF && window.RIFT_PERF.streetLightsMode) || 'emissive';
            this.currentGame.map.setStreetLightsMode(mode);
        }
    }

    nextIntroStep() {
        this.intro.step++;
        this.intro.t = 0;
        // Snap-to setup at transitions to avoid drifting frames
        if (this.intro.step === 1) {
            this.setupChaseStart(this.currentGame.camera.instance);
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
