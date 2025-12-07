import * as THREE from 'three';
import { createStats, applyDamage } from './Unit.js';
import { HealthBar } from './HealthBar.js';

export class Minion {
    constructor(scene, team, path, stats = null) {
        console.log(`Minion spawned: ${team} at`, path[0]);
        this.scene = scene;
        this.team = team; // 'blue' or 'red'
        this.path = path; // Array of Vector3 waypoints
        this.currentPathIndex = 0;

        // Stats: HP, AD, Range, AS, Armor, Speed
        this.stats = stats || createStats(300, 10, 5, 1.0, 0, 8); // 8 units/sec speed

        // Visuals
        const geometry = new THREE.SphereGeometry(1, 8, 8);
        const color = team === 'blue' ? 0x4444ff : 0xff4444;
        const material = new THREE.MeshStandardMaterial({ color: color });
        this.mesh = new THREE.Mesh(geometry, material);
        this.mesh.position.copy(path[0]);
        this.mesh.position.y = 1; // On ground
        this.mesh.castShadow = true;
        this.mesh.receiveShadow = true;

        this.scene.add(this.mesh);
        this.healthBar = new HealthBar(this.mesh, {
            width: 2.2,
            height: 0.2,
            yOffset: 2.0,
            show: false,
            team: this.team,
            maxHp: this.stats.maxHp
        });
        // Register for hover selection
        if (typeof window !== 'undefined' && this.scene) {
            // game reference is not available here; registered from WaveManager after creation if needed
        }

        this.target = null;
        this.attackCooldown = 0;
        this.active = true;
    }

    update(delta, enemies, game) {
        if (!this.active || this.stats.dead) return;

        if (this.attackCooldown > 0) this.attackCooldown -= delta;

        // 1. Target Acquisition (Simple: closest enemy in range)
        if (!this.target || this.target.stats.dead) {
            this.target = this.findTarget(enemies);
        }

        // 2. Behavior
        if (this.target) {
            // Attack Logic
            const targetPos = this.target.mesh ? this.target.mesh.position : (this.target.group ? this.target.group.position : this.target.position);
            const dist = this.mesh.position.distanceTo(targetPos);
            if (dist <= this.stats.attackRange) {
                // In range, attack
                if (this.attackCooldown <= 0) {
                    this.attack(this.target);
                    this.attackCooldown = 1 / this.stats.attackSpeed;
                }
            } else {
                // Chase
                const targetPos = this.target.mesh ? this.target.mesh.position : (this.target.group ? this.target.group.position : this.target.position);
                this.moveTowards(targetPos, delta);
            }
        } else {
            // Move along path
            if (this.currentPathIndex < this.path.length) {
                const waypoint = this.path[this.currentPathIndex];
                const dist = this.mesh.position.distanceTo(waypoint);

                if (dist < 1.0) {
                    this.currentPathIndex++;
                } else {
                    this.moveTowards(waypoint, delta);
                }
            }
        }

        // Update HP Bar
        this.healthBar.updateHealth(this.stats.hp, this.stats.maxHp);
        this.healthBar.update(game.camera.instance);
    }

    moveTowards(targetPos, delta) {
        const direction = new THREE.Vector3().subVectors(targetPos, this.mesh.position).normalize();
        direction.y = 0; // Keep on ground
        const moveDist = this.stats.moveSpeed * delta;
        this.mesh.position.addScaledVector(direction, moveDist);
    }

    findTarget(enemies) {
        let closest = null;
        let minDist = Infinity;

        // Enemies can be Minions, Towers, or Champions
        // For now, let's assume 'enemies' is a flat list of objects with .mesh and .stats

        for (const enemy of enemies) {
            if (enemy.stats.dead) continue;

            const enemyPos = enemy.mesh ? enemy.mesh.position : (enemy.group ? enemy.group.position : enemy.position);
            const dist = this.mesh.position.distanceTo(enemyPos);
            if (dist < 20) { // Aggro range
                if (dist < minDist) {
                    minDist = dist;
                    closest = enemy;
                }
            }
        }
        return closest;
    }

    attack(target) {
        // Instant hit for now (melee-ish)
        applyDamage(target.stats, this.stats.attackDamage);

        // Visual bump
        this.mesh.position.y = 1.5;
        setTimeout(() => { if (this.active) this.mesh.position.y = 1; }, 100);
    }

    takeDamage(amount) {
        applyDamage(this.stats, amount);
        if (this.stats.dead) {
            this.destroy();
        }
    }

    destroy() {
        this.active = false;
        this.scene.remove(this.mesh);
        this.mesh.geometry.dispose();
        this.mesh.material.dispose();
    }
}
