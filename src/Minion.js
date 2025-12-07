import * as THREE from 'three';
import { createStats, applyDamage } from './Unit.js';
import { HealthBar } from './HealthBar.js';
import { Projectile } from './Projectile.js';

export class Minion {
    constructor(scene, team, path, stats = null) {
        this.scene = scene;
        this.team = team;
        this.path = path;
        this.stats = stats || createStats(300, 10, 5, 1.0, 0, 8);

        // Start at path[0], but target path[1] immediately
        this.currentPathIndex = 1;

        this.group = new THREE.Group();
        const startPos = this.path[0];
        this.group.position.set(startPos.x, 1, startPos.z); // y=1 for height
        this.scene.add(this.group);

        // Visuals
        const geometry = new THREE.BoxGeometry(1.5, 1.5, 1.5);
        const color = team === 'blue' ? 0x0000ff : 0xff0000;
        const material = new THREE.MeshStandardMaterial({ color: color });
        this.mesh = new THREE.Mesh(geometry, material);
        this.mesh.castShadow = true;
        this.mesh.receiveShadow = true;
        this.group.add(this.mesh);

        // Collider
        this.collider = new THREE.Box3();
        this.updateCollider();

        // Health Bar
        this.healthBar = new HealthBar(this.group, {
            width: 2,
            height: 0.2,
            yOffset: 2.5,
            team: this.team,
            maxHp: this.stats.maxHp
        });

        this.target = null;
        this.attackCooldown = 0;
        this.active = true;

        // Stuck detection (XZ-plane)
        this._lastFlat = new THREE.Vector3(this.group.position.x, 0, this.group.position.z);
        this._stuckTime = 0;
    }

    update(delta, enemies, game) {
        if (!this.active || this.stats.dead) return;

        // Update HP Bar
        this.healthBar.updateHealth(this.stats.hp, this.stats.maxHp);
        this.healthBar.update(game.camera.instance);

        if (this.attackCooldown > 0) this.attackCooldown -= delta;

        // 1. Target Acquisition
        if (!this.target || this.target.stats.dead) {
            this.target = this.findTarget(enemies);
        }

        // 2. Behavior
        if (this.target) {
            const targetPos = this.getTargetPosition(this.target);
            const dist = this.group.position.distanceTo(targetPos);

            if (dist <= this.stats.attackRange) {
                if (this.attackCooldown <= 0) {
                    this.attack(this.target, game);
                    this.attackCooldown = 1 / this.stats.attackSpeed;
                }
            } else {
                this.moveTowards(targetPos, delta, game);
            }
        } else {
            // Move along path
            if (this.currentPathIndex < this.path.length) {
                const waypoint = this.path[this.currentPathIndex];

                // XZ Distance check
                const dx = this.group.position.x - waypoint.x;
                const dz = this.group.position.z - waypoint.z;
                const distSq = dx * dx + dz * dz;

                if (distSq < 1.0) { // Epsilon squared
                    this.currentPathIndex++;
                } else {
                    this.moveTowards(waypoint, delta, game);
                }
            }
        }

        // Stuck Resolver
        const nowFlat = new THREE.Vector3(this.group.position.x, 0, this.group.position.z);
        const moved = nowFlat.distanceTo(this._lastFlat);
        if (moved < 0.02 * delta * 60) {
            this._stuckTime += delta;
        } else {
            this._stuckTime = 0;
            this._lastFlat.copy(nowFlat);
        }

        if (this._stuckTime > 1.0) {
            if (!this.target && this.currentPathIndex < this.path.length) {
                this.currentPathIndex++;
            }
            // Nudge
            this.group.position.x += (Math.random() - 0.5) * 0.5;
            this.group.position.z += (Math.random() - 0.5) * 0.5;
            this._stuckTime = 0;
        }
    }

    moveTowards(targetPos, delta, game) {
        const currentPos = this.group.position.clone();
        const direction = new THREE.Vector3().subVectors(targetPos, currentPos);
        direction.y = 0;
        direction.normalize();

        const moveDist = this.stats.moveSpeed * delta;
        const nextPos = currentPos.clone();

        // Try X
        const nextPosX = nextPos.clone();
        nextPosX.x += direction.x * moveDist;
        if (!this.checkCollision(nextPosX, game)) {
            nextPos.x = nextPosX.x;
        }

        // Try Z
        const nextPosZ = nextPos.clone();
        nextPosZ.z += direction.z * moveDist;
        if (!this.checkCollision(nextPosZ, game)) {
            nextPos.z = nextPosZ.z;
        }

        this.group.position.copy(nextPos);
        this.updateCollider();

        // Face target
        const lookTarget = new THREE.Vector3(targetPos.x, this.group.position.y, targetPos.z);
        this.group.lookAt(lookTarget);
    }

    updateCollider() {
        // Box3 from mesh (which is at 0,0,0 local) will be relative to world if we use setFromObject on group?
        // setFromObject(this.group) works.
        this.collider.setFromObject(this.group);
    }

    checkCollision(nextPos, game) {
        // 1. Create temp box for next position
        const box = new THREE.Box3();
        const size = new THREE.Vector3(1.5, 1.5, 1.5);
        const center = nextPos.clone();
        box.setFromCenterAndSize(center, size);

        // 2. Check Walls (Static Map Geometry)
        const walls = game.map.getWalls();
        for (const wall of walls) {
            if (box.intersectsBox(wall)) return true;
        }

        // 3. Check Towers (Team filtered)
        for (const tower of game.map.towers) {
            if (tower.stats.dead) continue;
            if (tower.team === this.team) continue; // Pass through friendly towers
            if (box.intersectsBox(tower.collider)) return true;
        }

        // 4. Check Champions (Team filtered)
        // TODO: If we want to pass through friendly champions
        if (game.champion && game.champion.mesh && !game.champion.stats.dead) {
            if (game.champion.team !== this.team) { // Only collide if enemy
                if (box.intersectsBox(game.champion.collider)) return true;
            }
        }

        // 5. Check Other Minions (Team filtered)
        // Optional: Avoid overlapping too much with allies? 
        // User said "pass through my team players", implying full ghosting.
        // So we only collide with enemy minions.
        for (const minion of game.minions) {
            if (minion === this || !minion.active || minion.stats.dead) continue;
            if (minion.team === this.team) continue; // Ghost allies
            if (box.intersectsBox(minion.collider)) return true;
        }

        return false;
    }

    getTargetPosition(target) {
        if (target.group) return target.group.position;
        if (target.mesh) return target.mesh.position;
        return target.position;
    }

    findTarget(enemies) {
        let closest = null;
        let minDist = Infinity;

        for (const enemy of enemies) {
            if (enemy.stats.dead) continue;
            const pos = this.getTargetPosition(enemy);
            const dist = this.group.position.distanceTo(pos);
            if (dist < 20) { // Aggro range
                if (dist < minDist) {
                    minDist = dist;
                    closest = enemy;
                }
            }
        }
        return closest;
    }

    attack(target, game) {
        const startPos = this.group.position.clone();
        startPos.y = 1.5;

        const targetPos = this.getTargetPosition(target);
        const direction = new THREE.Vector3().subVectors(targetPos, startPos).normalize();

        const projectile = new Projectile(
            this.scene,
            startPos,
            direction,
            this.stats.attackRange + 2,
            15,
            this.team === 'blue' ? 0x00ffff : 0xff00ff,
            target
        );
        projectile.damage = this.stats.attackDamage;

        if (game) {
            game.addProjectile(projectile);
        }
    }

    takeDamage(amount) {
        applyDamage(this.stats, amount);
        if (this.stats.dead) {
            this.destroy();
        }
    }

    destroy() {
        this.active = false;
        this.scene.remove(this.group);
        // Dispose geometries/materials if needed, but simple remove is okay for now
    }
}
