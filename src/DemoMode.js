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
    }

    loop() {
        const now = performance.now() / 1000;
        const delta = now - this.lastTime;
        this.lastTime = now;

        if (this.currentGame) {
            // Update game logic (physics, AI, etc.)
            // We call updateLogic instead of update() to skip the default render
            this.currentGame.updateLogic(delta);

            // Override Camera
            this.flyover.update(delta);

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
