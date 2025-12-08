import * as THREE from 'three';
import { applyDamage } from './Unit.js';

export class Projectile {
    constructor(scene, position, direction, range, speed, color, target = null) {
        this.scene = scene;
        this.startPos = position.clone();
        this.position = position.clone();
        this.direction = direction.normalize();
        this.range = range;
        this.speed = speed;
        this.color = color;
        this.target = target;

        this.active = true;
        this.game = null; // Injected by Game.addProjectile
        this.damage = 0; // Set by source
        this.source = null;
        this.damageType = 'physical';

        // Physics & Behavior
        this.radius = 1.0;
        this.gravity = 0;
        this.velocityY = 0;
        this.homingStrength = 0; // 0 = linear, 1 = instant turn
        this.pierceCount = 1;
        this.hitEnemies = true;
        this.hitAllies = false;
        this.destroyOnHit = true;

        // Plasma Visuals
        const geometry = new THREE.SphereGeometry(0.3, 16, 16);
        const material = new THREE.MeshStandardMaterial({
            color: color,
            emissive: color,
            emissiveIntensity: 2.0,
            roughness: 0.1,
            metalness: 0.5
        });
        this.mesh = new THREE.Mesh(geometry, material);
        // Respect performance config at creation
        const PERF = (typeof window !== 'undefined' && window.RIFT_PERF) ? window.RIFT_PERF : null;
        const enableShadows = !(PERF && PERF.enabled); // disable small-object shadows in perf mode
        this.mesh.castShadow = enableShadows;
        this.mesh.receiveShadow = enableShadows;

        // Enable Bloom Layer
        this.mesh.layers.enable(1);

        this.mesh.position.copy(this.position);

        // Light (optional; disabled in Performance Mode)
        const useLight = !(PERF && PERF.disableProjectileLights);
        if (useLight) {
            this.light = new THREE.PointLight(this.color, 2, 8);
            this.light.position.set(0, 0, 0);
            this.light.layers.enable(1);
            this.mesh.add(this.light);
        }

        this.scene.add(this.mesh);
    }

    update(delta) {
        if (!this.active) return;

        // Trail Effect
        if (this.game && this.game.vfx) {
            this.game.vfx.createTrail(this.mesh, this.color);
        }

        // Homing Control
        if (this.target && this.homingStrength > 0) {
            const targetPos = this.getTargetWorldPosition();
            const desiredDir = new THREE.Vector3().subVectors(targetPos, this.position).normalize();

            if (this.homingStrength >= 1) {
                this.direction.copy(desiredDir);
            } else {
                // Smooth turn
                this.direction.lerp(desiredDir, this.homingStrength * delta * 10).normalize();
            }
        }

        // Movement
        const moveDist = this.speed * delta;
        this.position.addScaledVector(this.direction, moveDist);

        // Gravity / Arc
        if (this.gravity !== 0) {
            this.velocityY -= this.gravity * delta;
            this.position.y += this.velocityY * delta;
        }

        this.mesh.position.copy(this.position);

        // Range Check
        if (this.position.distanceTo(this.startPos) >= this.range) {
            this.destroy();
            return;
        }

        // Collision Check
        this.checkCollisions();
    }

    checkCollisions() {
        if (!this.game) return;

        const candidates = [];
        if (this.hitEnemies) {
            const enemyTeam = this.source?.team === 'blue' ? 'red' : 'blue';
            // Add enemy minions
            candidates.push(...this.game.minions.filter(m => m.team === enemyTeam && m.active && !m.stats.dead));
            // Add enemy towers
            candidates.push(...this.game.map.towers.filter(t => t.team === enemyTeam && !t.stats.dead));
            // Add enemy nexus
            candidates.push(...this.game.map.nexuses.filter(n => n.team === enemyTeam && !n.stats.dead));
            // Add enemy champion
            if (this.game.champion && this.game.champion.team === enemyTeam && !this.game.champion.stats.dead) {
                candidates.push(this.game.champion);
            }
        }
        if (this.hitAllies) {
            const allyTeam = this.source?.team;
            // Add ally minions, etc. if needed (e.g. heals)
        }

        for (const unit of candidates) {
            const unitPos = this.getUnitPosition(unit);
            const dist = this.position.distanceTo(unitPos);
            const hitRadius = this.getHitRadius(unit);

            if (dist < this.radius + hitRadius) {
                this.onHit(unit);
                if (!this.active) break; // Destroyed
            }
        }
    }

    onHit(unit) {
        this.pierceCount--;

        // Apply Damage
        let dealt = 0;
        if (unit.takeDamage) {
            dealt = unit.takeDamage(this.damage, this.damageType, this.source);
        } else if (unit.stats) {
            dealt = applyDamage(unit.stats, this.damage, this.damageType);
        }

        // VFX & Feedback
        if (this.game) {
            // Damage Number
            if (dealt > 0) {
                this.game.vfx.createDamageNumber(this.getUnitPosition(unit), dealt, {
                    color: this.damageType === 'magic' ? '#ff3bff' : '#ff3b3b'
                });
            }

            // Hit Flash
            this.game.vfx.createHitFlash(unit.mesh || unit, 0xff0000, 0.1);

            // Explosion (smaller voxels)
            this.game.vfx.createExplosion(this.position, this.color, 0.25);

            // Ground Impact for Tower shots
            const isSourceStructure = this.source && (this.source.constructor.name === 'Tower' || this.source.constructor.name === 'Nexus');
            if (isSourceStructure) {
                // Find ground position (y=0 approx)
                const groundPos = this.position.clone();
                groundPos.y = 0.1;
                this.game.vfx.createGroundImpact(groundPos, this.color, 2.5);
            }

            // Camera Shake (Only for player involved hits or structure hits)
            const isPlayerSource = this.source === this.game.champion;
            const isPlayerTarget = unit === this.game.champion;
            const isTargetStructure = unit.constructor?.name === 'Tower' || unit.constructor?.name === 'Nexus';

            if (isPlayerSource || isPlayerTarget || isTargetStructure || isSourceStructure) {
                this.game.camera.shake(0.2, 0.15);
            }
        }

        // Minion Aggro Logic (if champion hit champion)
        if (this.game && dealt > 0) {
            const isTargetChamp = unit.constructor?.name === 'Champion';
            const isSourceChamp = this.source && this.source.constructor?.name === 'Champion';
            if (isTargetChamp && isSourceChamp) {
                this.game.drawMinionAggroOnChampion(this.source, unit.team);
            }
        }

        // Rewards
        if (unit.stats && unit.stats.dead && this.source === this.game?.champion) {
            const xp = unit.xpValue || 0;
            if (xp > 0 && this.game.champion.gainXp) this.game.champion.gainXp(xp);
            const gold = unit.goldValue || 0;
            if (gold > 0 && this.game.economy) this.game.economy.addCoins(gold);
        }

        if (this.pierceCount <= 0 && this.destroyOnHit) {
            this.destroy();
        }
    }

    getUnitPosition(unit) {
        if (unit.group) return unit.group.position;
        if (unit.mesh && unit.mesh.getWorldPosition) return unit.mesh.getWorldPosition(new THREE.Vector3());
        return unit.position;
    }

    getTargetWorldPosition() {
        // ... existing implementation or simplified ...
        return this.getUnitPosition(this.target);
    }

    getHitRadius(target) {
        const name = target?.constructor?.name || '';
        if (name === 'Minion') return 1.1;
        if (name === 'Champion') return 1.4;
        if (name === 'Tower') return 2.6;
        if (name === 'Nexus') return 3.0;
        return 1.2;
    }

    destroy() {
        this.active = false;
        this.scene.remove(this.mesh);
        this.mesh.geometry.dispose();
        this.mesh.material.dispose();
    }
}
