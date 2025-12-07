import * as THREE from 'three';
import { GUI } from './GUI.js';
import { Minimap } from './Minimap.js';
import { AbilitiesUI } from './AbilitiesUI.js';
import { Champion } from './Champion.js';
import { Map } from './Map.js';
import { Camera } from './Camera.js';
import { Input } from './Input.js';
import { VFXManager } from './VFXManager.js';

export class Game {
    constructor() {
        this.container = document.getElementById('game-container');

        // Scene Setup
        this.scene = new THREE.Scene();
        this.scene.background = new THREE.Color(0x111111); // Darker background for plasma
        this.scene.fog = new THREE.FogExp2(0x111111, 0.002);

        // Renderer Setup
        this.renderer = new THREE.WebGLRenderer({ antialias: true });
        this.renderer.setSize(window.innerWidth, window.innerHeight);
        this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
        this.renderer.shadowMap.enabled = true;
        this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
        this.container.appendChild(this.renderer.domElement);

        // Lighting
        const hemiLight = new THREE.HemisphereLight(0xffffff, 0x444444, 0.6);
        hemiLight.position.set(0, 200, 0);
        this.scene.add(hemiLight);

        const dirLight = new THREE.DirectionalLight(0xffffff, 0.8);
        dirLight.position.set(50, 100, 50);
        dirLight.castShadow = true;
        dirLight.shadow.mapSize.width = 2048;
        dirLight.shadow.mapSize.height = 2048;
        dirLight.shadow.camera.near = 0.5;
        dirLight.shadow.camera.far = 500;
        dirLight.shadow.camera.left = -150;
        dirLight.shadow.camera.right = 150;
        dirLight.shadow.camera.top = 150;
        dirLight.shadow.camera.bottom = -150;
        this.scene.add(dirLight);

        // Components
        this.map = new Map(this.scene);
        this.champion = new Champion(this.scene, this);
        this.camera = new Camera(this.champion.mesh);
        this.input = new Input(this.scene, this.camera.instance, this.champion, this.map);

        // VFX
        this.vfx = new VFXManager(this.scene);

        // GUI
        this.gui = new GUI(this);
        this.minimap = new Minimap(this);
        this.abilitiesUI = new AbilitiesUI(this);
        this.gui.addComponent(this.minimap);
        this.gui.addComponent(this.abilitiesUI);

        this.projectiles = [];

        // Clock
        this.clock = new THREE.Clock();

        // FPS Counter
        this.fpsDiv = document.createElement('div');
        this.fpsDiv.style.position = 'absolute';
        this.fpsDiv.style.top = '10px';
        this.fpsDiv.style.left = '10px';
        this.fpsDiv.style.color = 'white';
        this.fpsDiv.style.backgroundColor = 'rgba(0,0,0,0.5)';
        this.fpsDiv.style.padding = '5px';
        this.fpsDiv.style.fontFamily = 'monospace';
        this.fpsDiv.style.pointerEvents = 'none'; // Important so clicks pass through
        this.container.appendChild(this.fpsDiv);
        this.frameCount = 0;
        this.lastTime = 0;

        // Resize Handler
        window.addEventListener('resize', () => this.onWindowResize());
    }

    addProjectile(projectile) {
        this.projectiles.push(projectile);
        // Inject game reference to projectile for VFX access
        projectile.game = this;
    }

    start() {
        this.renderer.setAnimationLoop(() => this.update());
    }

    update() {
        const delta = this.clock.getDelta();
        const now = performance.now();

        // FPS Counter Logic
        this.frameCount++;
        if (now - this.lastTime >= 1000) {
            this.fpsDiv.innerText = `FPS: ${this.frameCount}`;
            this.frameCount = 0;
            this.lastTime = now;
        }

        // Update logic
        this.champion.update(delta, this.map.getObstacles());
        this.camera.update();
        this.gui.update();
        this.vfx.update(delta);

        // Update Towers
        if (this.map.towers) {
            for (const tower of this.map.towers) {
                tower.update(delta, this.champion, this);
            }
        }

        // Update Projectiles (Global)
        for (let i = this.projectiles.length - 1; i >= 0; i--) {
            const p = this.projectiles[i];
            p.update(delta);
            if (!p.active) {
                this.projectiles.splice(i, 1);
            }
        }

        // Render
        this.renderer.render(this.scene, this.camera.instance);
    }

    onWindowResize() {
        this.camera.instance.aspect = window.innerWidth / window.innerHeight;
        this.camera.instance.updateProjectionMatrix();
        this.renderer.setSize(window.innerWidth, window.innerHeight);
    }
}
