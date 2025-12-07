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
        // Separate map click (right-click) from enemy click (left-click)
        window.addEventListener('contextmenu', (e) => this.onContextMenu(e));
    }

    onKeyDown(event) {
        const key = event.key.toLowerCase();
        if (key === 'm' && this.game && this.game.waveManager) {
            // Debug: force wave spawn
            this.game.waveManager.spawnWave(this.game.gameTime);
            return;
        }
        // (attack-move removed per request)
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
        // Ignore clicks on explicitly interactive GUI (minimap, shop, abilities)
        if (event.target && event.target.closest("[data-interactive='true']")) {
            return;
        }

        // Calculate mouse position in normalized device coordinates
        this.mouse.x = (event.clientX / window.innerWidth) * 2 - 1;
        this.mouse.y = -(event.clientY / window.innerHeight) * 2 + 1;

        this.raycaster.setFromCamera(this.mouse, this.camera);

        // Left-click: attack enemy unit if clicked; otherwise treat as map move
        if (event.button === 0) {
            const unitHits = this.raycaster.intersectObjects(this.game.hoverObjects, true);
            if (unitHits.length > 0) {
                let obj = unitHits[0].object;
                let unit = null;
                while (obj) {
                    unit = this.game.hoverUnits.get(obj.uuid);
                    if (unit) break;
                    obj = obj.parent;
                }
                if (unit && unit.team && unit.team !== this.champion.team && unit.stats && !unit.stats.dead) {
                    if (typeof this.champion.setAttackTarget === 'function') {
                        this.champion.setAttackTarget(unit);
                        return;
                    }
                }
            }
            // Fallback: left-click on ground moves character
            const groundHits = this.raycaster.intersectObject(this.map.ground);
            if (groundHits.length > 0) {
                const point = groundHits[0].point;
                this.champion.setTarget(point);
                if (typeof this.champion.clearAttackTarget === 'function') this.champion.clearAttackTarget();
            }
            return;
        }

        // For any other button we do nothing here.
    }

    onContextMenu(event) {
        // Right-click: move command to ground
        event.preventDefault();
        if (event.target && event.target.closest("[data-interactive='true']")) return;
        this.mouse.x = (event.clientX / window.innerWidth) * 2 - 1;
        this.mouse.y = -(event.clientY / window.innerHeight) * 2 + 1;
        this.raycaster.setFromCamera(this.mouse, this.camera);
        const groundHits = this.raycaster.intersectObject(this.map.ground);
        if (groundHits.length > 0) {
            const point = groundHits[0].point;
            this.champion.setTarget(point);
            if (typeof this.champion.clearAttackTarget === 'function') this.champion.clearAttackTarget();
        }
    }

    onPointerMove(event) {
        if (!this.game) return;
        // Skip if over GUI overlay to avoid flicker
        const gui = document.getElementById('gui-layer');
        if (gui && gui.contains(event.target)) { if (this.game?.hideAttackCursor) this.game.hideAttackCursor(); return; }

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
        const canAttack = hoveredUnit && hoveredUnit.team && hoveredUnit.team !== this.champion.team && !hoveredUnit.stats?.dead;
        if (canAttack && this.game?.showAttackCursor) {
            this.game.showAttackCursor(event.clientX, event.clientY, !!this.champion.attackTarget);
        } else if (this.game?.hideAttackCursor) {
            this.game.hideAttackCursor();
        }
    }
}
