import * as THREE from 'three';
import { AbilityManager } from './Ability.js';
import { createStats, applyDamage } from './Unit.js';
import { computeChampionStats } from './Balance.js';
import { HealthBar } from './HealthBar.js';

export class Champion {
    constructor(scene, game) {
        this.scene = scene;
        this.game = game; // Store game reference
        this.level = 1;
        this.stats = computeChampionStats(this.level);
        this.speed = this.stats.moveSpeed; // units per second
        this.target = null;
        this.velocity = new THREE.Vector3();
        this.team = 'blue';

        // Stats already initialized above via Balance

        // Mesh (Cube)
        const geometry = new THREE.BoxGeometry(2, 4, 2);
        const material = new THREE.MeshStandardMaterial({ color: 0xffff00 });
        this.mesh = new THREE.Mesh(geometry, material);
        this.mesh.position.set(0, 2, 0); // Start at Mid Lane (Center) to avoid collision
        this.mesh.castShadow = true;
        this.mesh.receiveShadow = true;
        this.scene.add(this.mesh);

        // Health Bar (always visible for player champion)
        this.healthBar = new HealthBar(this.mesh, {
            width: 3,
            height: 0.3,
            yOffset: 3.0,
            show: true,
            team: this.team,
            maxHp: this.stats.maxHp
        });
        this.game.registerHoverable(this, this.mesh);

        // Abilities
        this.abilityManager = new AbilityManager(this, this.scene);

        // Collider (Dynamic)
        this.collider = new THREE.Box3();
        this.updateCollider();

        // Target Marker (Destination)
        const markerGeo = new THREE.RingGeometry(0.5, 1, 16);
        const markerMat = new THREE.MeshBasicMaterial({ color: 0x00ff00, side: THREE.DoubleSide, transparent: true, opacity: 0.5 });
        this.marker = new THREE.Mesh(markerGeo, markerMat);
        this.marker.rotation.x = -Math.PI / 2;
        this.marker.visible = false;
        this.scene.add(this.marker);

        // Selection Ring (Footprint)
        const ringGeo = new THREE.RingGeometry(1.2, 1.4, 32);
        const ringMat = new THREE.MeshBasicMaterial({ color: 0xffff00, side: THREE.DoubleSide, transparent: true, opacity: 0.8 });
        this.selectionRing = new THREE.Mesh(ringGeo, ringMat);
        this.selectionRing.rotation.x = -Math.PI / 2;
        this.selectionRing.position.y = 0.05;
        this.scene.add(this.selectionRing);
    }

    setTarget(point) {
        this.target = point.clone();
        this.marker.position.copy(point);
        this.marker.position.y = 0.1;
        this.marker.visible = true;
    }

    update(delta, obstacles) {
        if (this.stats.dead) {
            // Respawn Timer
            this.respawnTimer -= delta;
            this.game.gui.updateDeathTimer(this.respawnTimer);

            if (this.respawnTimer <= 0) {
                this.respawn();
            }
            return; // Skip movement/abilities/healthbar update
        }

        // Update Health Bar first (even if not moving)
        this.healthBar.updateHealth(this.stats.hp, this.stats.maxHp);
        this.healthBar.update(this.game.camera.instance);

        // Update Abilities
        this.abilityManager.update(delta);

        // Movement Logic
        if (this.target) {
            const currentPos = this.mesh.position.clone();
            const direction = new THREE.Vector3().subVectors(this.target, currentPos);
            const distance = direction.length();

            if (distance < 0.5) {
                this.target = null;
                this.marker.visible = false;
                return;
            }

            direction.normalize();

            // Rotate to face target (Project to XZ plane to avoid tilting)
            const lookTarget = this.mesh.position.clone().add(direction);
            lookTarget.y = this.mesh.position.y; // Force same height
            this.mesh.lookAt(lookTarget);

            const moveDistance = this.speed * delta;

            // Sliding Collision: Try moving X and Z independently
            const nextPos = currentPos.clone();

            // Try X movement
            const nextPosX = nextPos.clone();
            nextPosX.x += direction.x * moveDistance;
            if (!this.checkCollision(nextPosX, this.game)) {
                nextPos.x = nextPosX.x;
            }

            // Try Z movement
            const nextPosZ = nextPos.clone();
            nextPosZ.z += direction.z * moveDistance;
            if (!this.checkCollision(nextPosZ, this.game)) {
                nextPos.z = nextPosZ.z;
            }

            // If we couldn't move at all (stuck), stop
            if (nextPos.equals(currentPos)) {
                // Optional: check if we are really close to target?
                // For now, if blocked on both axes, we stop.
                // But maybe we just keep trying?
                // If we are blocked, we might want to clear target if we are "close enough" or just stuck?
                // Let's just update position. If it didn't change, effectively we stopped.
            }

            this.mesh.position.copy(nextPos);
            this.updateCollider();

            // Update selection ring
            this.selectionRing.position.x = this.mesh.position.x;
            this.selectionRing.position.z = this.mesh.position.z;
        }
    }

    updateCollider() {
        this.collider.setFromObject(this.mesh);
        // Shrink slightly to avoid getting stuck on edges? Or keep strict.
        // Box3.setFromObject includes the full mesh.
    }

    checkCollision(nextPos, game) {
        // Create a temp box at nextPos
        const tempMesh = this.mesh.clone();
        tempMesh.position.copy(nextPos);
        const tempBox = new THREE.Box3().setFromObject(tempMesh);

        // 1. Walls
        const walls = game.map.getWalls();
        for (const wall of walls) {
            if (tempBox.intersectsBox(wall)) return true;
        }

        // 2. Towers (Enemy only)
        for (const tower of game.map.towers) {
            if (tower.stats.dead) continue;
            if (tower.team === this.team) continue;
            if (tempBox.intersectsBox(tower.collider)) return true;
        }

        // 3. Minions (Enemy only)
        for (const minion of game.minions) {
            if (!minion.active || minion.stats.dead) continue;
            if (minion.team === this.team) continue;
            if (tempBox.intersectsBox(minion.collider)) return true;
        }

        return false;
    }

    takeDamage(amount) {
        if (this.stats.dead) return;

        const dealt = applyDamage(this.stats, amount);

        // Floating damage number VFX over champion
        if (this.game && this.game.vfx) {
            this.game.vfx.createDamageNumber(this.mesh.position, dealt, { color: '#ff3b3b' });
        }

        if (this.stats.dead) {
            this.die();
        }
    }

    die() {
        this.stats.dead = true;
        this.mesh.visible = false;
        this.healthBar.setVisible(false);
        this.selectionRing.visible = false;
        this.marker.visible = false;
        this.target = null;

        // Timer: 5s base + 2s per minute
        const gameMinutes = this.game.gameTime / 60;
        this.respawnTimer = 5 + (gameMinutes * 2);

        this.game.gui.showDeathScreen();
        console.log(`Champion died. Respawn in ${this.respawnTimer.toFixed(1)}s`);
    }

    respawn() {
        this.stats.dead = false;
        this.stats.hp = this.stats.maxHp;
        this.mesh.visible = true;
        this.healthBar.setVisible(true);
        this.selectionRing.visible = true;

        // Reset Position (Blue Base - safe spot behind Nexus)
        this.mesh.position.set(-180, 2, 180);
        this.updateCollider();
        this.selectionRing.position.x = this.mesh.position.x;
        this.selectionRing.position.z = this.mesh.position.z;

        this.game.gui.hideDeathScreen();
        console.log("Champion respawned!");
    }
}
