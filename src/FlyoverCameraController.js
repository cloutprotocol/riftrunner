import * as THREE from 'three';

export class FlyoverCameraController {
    constructor(camera, game, {
        center = new THREE.Vector3(0, 0, 0),
        radius = 140,
        height = 80,
        lapDuration = 60,
    } = {}) {
        this.camera = camera; // THREE.Camera instance
        this.game = game;     // Game instance for finding targets
        this.center = center;
        this.radius = radius;
        this.height = height;
        this.lapDuration = lapDuration;

        this.time = 0;
        this.modeTime = 0;
        this.currentMode = 'orbit'; // 'orbit', 'action', 'tower'
        this.modeDuration = 10;     // seconds before switching

        this.targetUnit = null;     // For action/tower modes
        this.targetOffset = new THREE.Vector3();
        this.originalFov = this.camera.fov;
    }

    update(delta) {
        this.time += delta;
        this.modeTime += delta;

        // Switch modes periodically
        if (this.modeTime > this.modeDuration) {
            this.switchMode();
        }

        // Execute current mode
        if (this.currentMode === 'orbit') {
            this.updateOrbit(delta);
        } else if (this.currentMode === 'action') {
            this.updateAction(delta);
        } else if (this.currentMode === 'tower') {
            this.updateTowerPOV(delta);
        } else if (this.currentMode === 'closeUp') {
            this.updateCloseUpCam(delta);
        }
    }

    switchMode() {
        this.modeTime = 0;
        const roll = Math.random();
        const isEarlyGame = this.game.gameTime < 90;

        let newMode = 'orbit';
        let duration = 10;

        if (isEarlyGame) {
            // Early Game: 40% Close-Up (Marching), 40% Orbit, 20% Tower
            if (roll < 0.4) {
                if (this.setupCloseUpCam()) {
                    newMode = 'closeUp';
                    duration = 6;
                }
            } else if (roll < 0.8) {
                newMode = 'orbit';
                duration = 15;
            } else {
                if (this.setupTowerCam()) {
                    newMode = 'tower';
                    duration = 8;
                }
            }
        } else {
            // Normal Rotation: 30% Orbit, 20% Battle, 30% Tower, 20% Close-Up
            if (roll < 0.3) {
                newMode = 'orbit';
                duration = 15;
            } else if (roll < 0.5) {
                if (this.setupBattleCam()) {
                    newMode = 'battle';
                    duration = 8;
                }
            } else if (roll < 0.8) {
                if (this.setupTowerCam()) {
                    newMode = 'tower';
                    duration = 10;
                }
            } else {
                if (this.setupCloseUpCam()) {
                    newMode = 'closeUp';
                    duration = 6;
                }
            }
        }

        this.currentMode = newMode;
        this.modeDuration = duration;

        // Apply Fish-eye effect for Tower mode
        if (this.currentMode === 'tower') {
            this.camera.fov = 110;
        } else {
            this.camera.fov = this.originalFov;
        }
        this.camera.updateProjectionMatrix();
    }

    setupBattleCam() {
        // Find a cluster of minions
        if (!this.game.minions || this.game.minions.length === 0) return false;

        // Pick a random active minion as a seed
        const activeMinions = this.game.minions.filter(m => m.active && !m.stats.dead);
        if (activeMinions.length === 0) return false;

        const seed = activeMinions[Math.floor(Math.random() * activeMinions.length)];
        const seedPos = seed.group.position.clone();

        // Calculate centroid of nearby units (simple approach: just use seed + random offset)
        // To make it cinematic, we place camera at a fixed offset and look at the fight

        // Random angle for the shot
        const angle = Math.random() * Math.PI * 2;
        const dist = 30;
        const height = 20;

        // Start Position
        this.camStartPos = new THREE.Vector3(
            seedPos.x + Math.cos(angle) * dist,
            height,
            seedPos.z + Math.sin(angle) * dist
        );

        // End Position (Slow Pan: move 5 units sideways)
        this.camEndPos = new THREE.Vector3(
            seedPos.x + Math.cos(angle + 0.2) * dist,
            height,
            seedPos.z + Math.sin(angle + 0.2) * dist
        );

        this.camLookAt = seedPos; // Look at the fight center
        return true;
    }

    setupTowerCam() {
        if (!this.game.map || !this.game.map.towers) return false;

        // Only consider towers that are alive AND have a target (striking enemies)
        // Relaxed check: allow target to be dead/dying as long as it was recently targeted
        const fightingTowers = this.game.map.towers.filter(t => !t.stats.dead && t.target);

        if (fightingTowers.length === 0) return false;

        const tower = fightingTowers[Math.floor(Math.random() * fightingTowers.length)];

        // Position: Tower head
        this.camStartPos = tower.position.clone();
        this.camStartPos.y = 22; // Slightly higher for better vantage

        // Look At: Target
        const t = tower.target;
        this.camLookAt = t.group ? t.group.position.clone() : t.mesh.position.clone();

        // Static camera for tower (no pan, just fixed POV)
        this.camEndPos = this.camStartPos.clone();

        return true;
    }

    setupCloseUpCam() {
        if (!this.game.minions || this.game.minions.length === 0) return false;

        // Prioritize fighting minions, then moving minions
        const fighting = this.game.minions.filter(m => m.active && !m.stats.dead && m.target);
        const moving = this.game.minions.filter(m => m.active && !m.stats.dead);

        const candidates = fighting.length > 0 ? fighting : moving;
        if (candidates.length === 0) return false;

        this.targetUnit = candidates[Math.floor(Math.random() * candidates.length)];

        // Determine angle: Front-side view
        // We'll track the unit, so we need an offset relative to its movement or just world space
        // Let's use a random low-angle offset
        const angle = Math.random() * Math.PI * 2;
        const dist = 8; // Very close
        const height = 4; // Low angle

        this.targetOffset = new THREE.Vector3(Math.cos(angle) * dist, height, Math.sin(angle) * dist);

        return true;
    }

    updateOrbit(delta) {
        const t = (this.time % this.lapDuration) / this.lapDuration;
        const angle = t * Math.PI * 2;
        const x = this.center.x + Math.cos(angle) * this.radius;
        const z = this.center.z + Math.sin(angle) * this.radius;
        const y = this.height;

        // Smooth lerp if we just switched
        this.camera.position.lerp(new THREE.Vector3(x, y, z), delta * 2);
        this.camera.lookAt(this.center);
    }

    updateBattleCam(delta) {
        // Linear interpolation based on mode time
        const progress = Math.min(1, this.modeTime / this.modeDuration);

        // Smooth pan
        this.camera.position.lerpVectors(this.camStartPos, this.camEndPos, progress);
        this.camera.lookAt(this.camLookAt);
    }

    updateTowerPOV(delta) {
        // Fixed position
        this.camera.position.lerp(this.camStartPos, delta * 5); // Fast snap to position
        this.camera.lookAt(this.camLookAt);
    }

    updateCloseUpCam(delta) {
        if (!this.targetUnit || this.targetUnit.stats?.dead || !this.targetUnit.active) {
            this.switchMode();
            return;
        }

        const targetPos = this.targetUnit.group ? this.targetUnit.group.position : this.targetUnit.mesh.position;
        const camPos = targetPos.clone().add(this.targetOffset);

        // Smooth follow
        this.camera.position.lerp(camPos, delta * 3);
        this.camera.lookAt(targetPos);
    }

    reset() {
        this.time = 0;
        this.modeTime = 0;
        this.currentMode = 'orbit';
    }
}
