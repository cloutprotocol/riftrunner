import * as THREE from 'three';
import { GameMap } from './GameMap.js';

export class Input {
    constructor(scene, camera, champion, map, game = null) {
        this.scene = scene;
        this.camera = camera;
        this.champion = champion;
        this.map = map;
        this.game = game;
        this.raycaster = new THREE.Raycaster();
        this.mouse = new THREE.Vector2();

        window.addEventListener('pointerdown', (e) => this.onPointerDown(e));
        window.addEventListener('pointermove', (e) => this.onPointerMove(e));
        window.addEventListener('keydown', (e) => this.onKeyDown(e));
    }

    onKeyDown(event) {
        const key = event.key.toLowerCase();
        if (key === 'm' && this.game && this.game.waveManager) {
            // Debug: force wave spawn
            this.game.waveManager.spawnWave(this.game.gameTime);
            return;
        }
        if (key === 'p' && this.game && this.game.camera) {
            this.game.camera.toggleFPS();
            return;
        }
        if (['q', 'w', 'e', 'r'].includes(key)) {
            // For Q (projectile), we might want to cast towards mouse position.
            // We need to raycast current mouse pos to ground to get world point.
            this.raycaster.setFromCamera(this.mouse, this.camera);
            const intersects = this.raycaster.intersectObject(this.map.ground);
            let point = null;
            if (intersects.length > 0) {
                point = intersects[0].point;
            }

            this.champion.abilityManager.cast(key, point);
        }
    }

    onPointerDown(event) {
        // Ignore clicks on GUI overlay (e.g., minimap, abilities)
        const gui = document.getElementById('gui-layer');
        if (gui && gui.contains(event.target)) {
            return;
        }

        // Calculate mouse position in normalized device coordinates
        // (-1 to +1) for both components
        this.mouse.x = (event.clientX / window.innerWidth) * 2 - 1;
        this.mouse.y = -(event.clientY / window.innerHeight) * 2 + 1;

        this.raycaster.setFromCamera(this.mouse, this.camera);

        // Intersect against ground only
        const intersects = this.raycaster.intersectObject(this.map.ground);

        if (intersects.length > 0) {
            const point = intersects[0].point;
            // Validate point (optional: check if inside wall?)
            // For now, just set target, Champion handles collision during movement
            this.champion.setTarget(point);
        }
    }

    onPointerMove(event) {
        if (!this.game) return;
        // Skip if over GUI overlay to avoid flicker
        const gui = document.getElementById('gui-layer');
        if (gui && gui.contains(event.target)) return;

        // Update mouse for potential ability casts
        this.mouse.x = (event.clientX / window.innerWidth) * 2 - 1;
        this.mouse.y = -(event.clientY / window.innerHeight) * 2 + 1;

        // Raycast against hover objects
        this.raycaster.setFromCamera(this.mouse, this.camera);
        const intersects = this.raycaster.intersectObjects(this.game.hoverObjects, true);
        let hoveredUnit = null;
        if (intersects.length > 0) {
            let obj = intersects[0].object;
            while (obj) {
                const unit = this.game.hoverUnits.get(obj.uuid);
                if (unit) { hoveredUnit = unit; break; }
                obj = obj.parent;
            }
        }
        this.game.setHoveredUnit(hoveredUnit);
    }
}
