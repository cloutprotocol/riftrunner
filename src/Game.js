import { GUI } from './GUI.js';
import { Minimap } from './Minimap.js';
import { AbilitiesUI } from './AbilitiesUI.js';
import { Shop } from './Shop.js';
import { Champion } from './Champion.js';
import { GameMap } from './GameMap.js';
import { Camera } from './Camera.js';
import { Input } from './Input.js';
import { VFXManager } from './VFXManager.js';
import { WaveManager } from './WaveManager.js';
import * as THREE from 'three';

export class Game {
    constructor() {
        this.container = document.getElementById('game-container');

        // Scene Setup
        this.scene = new THREE.Scene();
        this.scene.background = new THREE.Color(0x000000); // Space black
        // this.scene.fog = new THREE.FogExp2(0x111111, 0.002); // No fog in space

        // Renderer Setup
        this.renderer = new THREE.WebGLRenderer({ antialias: true });
        this.renderer.setSize(window.innerWidth, window.innerHeight);
        this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
        this.renderer.shadowMap.enabled = true;
        this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
        this.container.appendChild(this.renderer.domElement);

        // Starfield
        this.createStarfield();

        // Lighting
        const hemiLight = new THREE.HemisphereLight(0xffffff, 0x444444, 0.4); // Lower ambient for contrast
        hemiLight.position.set(0, 200, 0);
        this.scene.add(hemiLight);

        const dirLight = new THREE.DirectionalLight(0xffffff, 1.2); // Brighter sun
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

        // Hover/select infrastructure (must initialize before Map/Champion)
        this.hoverObjects = [];
        this.hoverUnits = new Map(); // uuid -> unit
        this.hoveredUnit = null;

        // Register hoverable helper
        this.registerHoverable = (unit, mesh) => {
            this.hoverObjects.push(mesh);
            this.hoverUnits.set(mesh.uuid, unit);
        };

        // Minions & Waves
        this.minions = [];

        // VFX (pass renderer now; set camera after it's created)
        this.vfx = new VFXManager(this.scene, this.renderer);

        // Components
        this.map = new GameMap(this.scene, this); // Pass this (game)
        this.champion = new Champion(this.scene, this);
        this.camera = new Camera(this.champion.mesh);
        // Provide camera to VFX for screen projection
        this.vfx.setCamera(this.camera.instance);
        this.input = new Input(this.scene, this.camera.instance, this.champion, this.map, this);

        this.waveManager = new WaveManager(this);

        // GUI
        this.gui = new GUI(this);
        this.minimap = new Minimap(this);
        this.abilitiesUI = new AbilitiesUI(this);
        this.shop = new Shop(this);
        this.gui.addComponent(this.minimap);
        this.gui.addComponent(this.abilitiesUI);
        this.gui.addComponent(this.shop);

        this.projectiles = [];

        // Clock
        this.clock = new THREE.Clock();
        this.gameTime = 0; // seconds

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

    registerHoverable(unit, object3D) {
        this.hoverObjects.push(object3D);
        this.hoverUnits.set(object3D.uuid, unit);
    }

    // Draw minion aggro from team 'defenderTeam' onto attackerChampion for a short duration
    drawMinionAggroOnChampion(attackerChampion, defenderTeam, duration = 2.5, radius = 20) {
        if (!attackerChampion || !defenderTeam) return;
        for (const m of this.minions) {
            if (!m.active || m.stats.dead) continue;
            if (m.team !== defenderTeam) continue;
            const dist = m.group.position.distanceTo(attackerChampion.mesh.position);
            if (dist <= radius && m.setAggro) {
                m.setAggro(attackerChampion, duration);
            }
        }
    }

    setHoveredUnit(unit) {
        this.hoveredUnit = unit || null;
        // Champion health bar always on
        if (this.champion && this.champion.healthBar) {
            this.champion.healthBar.setVisible(true);
        }
        // Minions
        for (const m of this.minions) {
            if (m.healthBar) m.healthBar.setVisible(unit === m);
        }
        // Towers
        if (this.map && this.map.towers) {
            for (const t of this.map.towers) {
                if (t.healthBar) t.healthBar.setVisible(unit === t);
            }
        }
        // Nexuses
        if (this.map && this.map.nexuses) {
            for (const n of this.map.nexuses) {
                if (n.healthBar) n.healthBar.setVisible(unit === n);
            }
        }
    }

    start() {
        this.renderer.setAnimationLoop(() => this.update());
    }

    update() {
        const delta = this.clock.getDelta();
        this.gameTime += delta;
        const now = performance.now();

        // FPS Counter Logic
        this.frameCount++;
        if (now - this.lastTime >= 1000) {
            this.fpsDiv.innerText = `FPS: ${this.frameCount}`;
            this.frameCount = 0;
            this.lastTime = now;
        }

        // Update logic
        this.champion.update(delta, this.map.getWalls()); // Fixed: getObstacles -> getWalls
        this.camera.update();
        this.gui.update();
        this.vfx.update(delta);
        this.waveManager.update(delta, this.gameTime);

        // Update Minions and prune dead/inactive to avoid stacking and perf issues
        for (let i = this.minions.length - 1; i >= 0; i--) {
            const minion = this.minions[i];
            if (!minion || minion.stats?.dead || !minion.active) {
                this.minions.splice(i, 1);
                continue;
            }
            const enemies = [
                ...this.minions.filter(m => m.team !== minion.team && m !== minion),
                ...this.map.towers.filter(t => t.team !== minion.team),
                ...this.map.nexuses.filter(n => n.team !== minion.team)
            ];

            if (this.champion.team !== minion.team) enemies.push(this.champion);

            minion.update(delta, enemies, this);
        }

        // Update Towers
        if (this.map.towers) {
            for (const tower of this.map.towers) {
                tower.update(delta, this.champion, this);
            }
        }

        // Update Nexuses
        if (this.map.nexuses) {
            for (const nexus of this.map.nexuses) {
                nexus.update(delta);
            }
        }

        // Update Projectiles (Global)
        for (let i = this.projectiles.length - 1; i >= 0; i--) {
            const projectile = this.projectiles[i];
            projectile.update(delta);
            // Check if projectile is inactive (using .active property from Projectile.js)
            if (!projectile.active) {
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

    gameOver(winner) {
        // Simple overlay
        const div = document.createElement('div');
        div.style.position = 'absolute';
        div.style.top = '50%';
        div.style.left = '50%';
        div.style.transform = 'translate(-50%, -50%)';
        div.style.color = winner === 'blue' ? '#4444ff' : '#ff4444';
        div.style.fontSize = '64px';
        div.style.fontWeight = 'bold';
        div.style.textShadow = '0 0 10px black';
        div.innerText = `${winner.toUpperCase()} WINS!`;
        this.container.appendChild(div);

        this.renderer.setAnimationLoop(null); // Stop loop
    }
    createStarfield() {
        const starsGeometry = new THREE.BufferGeometry();
        const starsCount = 2000;
        const posArray = new Float32Array(starsCount * 3);

        for (let i = 0; i < starsCount * 3; i += 3) {
            // Spread stars far out
            posArray[i] = (Math.random() - 0.5) * 1000; // x
            posArray[i + 1] = -Math.random() * 400 - 50;  // y: -50 to -450 (below map)
            posArray[i + 2] = (Math.random() - 0.5) * 1000; // z
        }

        starsGeometry.setAttribute('position', new THREE.BufferAttribute(posArray, 3));
        const starsMaterial = new THREE.PointsMaterial({
            size: 1.5,
            color: 0xffffff,
            transparent: true,
            opacity: 0.8,
            sizeAttenuation: true
        });

        const starMesh = new THREE.Points(starsGeometry, starsMaterial);
        this.scene.add(starMesh);
    }
}
