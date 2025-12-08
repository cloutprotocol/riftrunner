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
        // Optional: only apply one hit per unit (useful for piercing projectiles)
        this.hitOnce = false;
        this._hitUnits = new Set();
        // Optional callback hook for custom on-hit side effects
        this.onHitEffect = null;
        // Arming delay: while > 0, projectile won't collide and horizontal speed is zero (useful for "launch up" phase)
        this.armDelay = 0;
        this.armed = true;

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
        // Projectiles never cast/receive shadows (too small; saves cost)
        this.mesh.castShadow = false;
        this.mesh.receiveShadow = false;

        // Enable Bloom Layer
        this.mesh.layers.enable(1);

        this.mesh.position.copy(this.position);

        // Light logic moved to Game.js LightManager for performance (pooling)

        this.scene.add(this.mesh);
        this.prevPos = this.position.clone();
        this.trailType = 'default'; // 'default' | 'missile'
    }

    update(delta) {
        if (!this.active) return;

        // Trail Effect (skip for minion projectiles in lite mode)
        if (this.game && this.game.vfx) {
            const PERF = (typeof window !== 'undefined' && window.RIFT_PERF) ? window.RIFT_PERF : {};
            const isFromMinion = this.source && this.source.constructor?.name === 'Minion';
            if (!isFromMinion || !PERF.minionVfxLite) {
                if (this.trailType === 'missile' && this.game.vfx.createMissileTrail) this.game.vfx.createMissileTrail(this.mesh, { count: 3, size: 0.2, life: 0.12 });
                else this.game.vfx.createTrail(this.mesh, this.color);
            }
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
        let moveDist = 0;
        if (this.armDelay > 0) {
            this.armDelay -= delta;
            if (this.armDelay <= 0) this.armed = true;
        } else {
            this.armed = true;
        }
        if (this.armed) {
            moveDist = this.speed * delta;
            this.position.addScaledVector(this.direction, moveDist);
        } else {
            // While unarmed, we ignore horizontal but still update orientation by vertical velocity
        }

        // Gravity / Arc
        if (this.gravity !== 0) {
            this.velocityY -= this.gravity * delta;
            this.position.y += this.velocityY * delta;
        }

        // Orient to movement
        const newPos = this.position.clone();
        const deltaVec = newPos.clone().sub(this.prevPos);
        this.mesh.position.copy(newPos);
        if (deltaVec.lengthSq() > 1e-6) {
            const fwd = deltaVec.clone().normalize();
            const q = new THREE.Quaternion();
            q.setFromUnitVectors(new THREE.Vector3(0, 1, 0), fwd); // cylinder default Y-up
            this.mesh.quaternion.copy(q);
        }
        this.prevPos.copy(newPos);

        // Range Check
        if (this.position.distanceTo(this.startPos) >= this.range) {
            this.destroy();
            return;
        }

        // Collision Check
        if (this.armed) this.checkCollisions();

        // Promote speed on arming transition
        if (this.armed && this.armedSpeed && this.speed !== this.armedSpeed) {
            this.speed = this.armedSpeed;
        }
    }

    checkCollisions() {
        if (!this.game) return;

        const candidates = [];
        if (this.hitEnemies) {
            // Determine enemy team with safe fallbacks
            let enemyTeam = null;
            if (this.source && this.source.team) {
                enemyTeam = this.source.team === 'blue' ? 'red' : 'blue';
            } else if (this.target && this.target.team) {
                // Fall back to target's team if source is unknown
                enemyTeam = this.target.team;
            }
            // If still unknown, we will allow hits on any team (rare)
            // Add enemy minions
            candidates.push(...this.game.minions.filter(m => (!enemyTeam || m.team === enemyTeam) && m.active && !m.stats.dead));
            // Add enemy towers
            candidates.push(...this.game.map.towers.filter(t => (!enemyTeam || t.team === enemyTeam) && !t.stats.dead));
            // Add enemy nexus
            candidates.push(...this.game.map.nexuses.filter(n => (!enemyTeam || n.team === enemyTeam) && !n.stats.dead));
            // Add enemy champion
            if (enemyTeam && this.game.champion && this.game.champion.team === enemyTeam && !this.game.champion.stats.dead) {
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
                if (this.hitOnce && this._hitUnits.has(unit)) continue;
                if (this.hitOnce) this._hitUnits.add(unit);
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
            const PERF = (typeof window !== 'undefined' && window.RIFT_PERF) ? window.RIFT_PERF : {};
            const isMinion = unit.constructor?.name === 'Minion';
            // Damage Number
            if (dealt > 0 && (!isMinion || PERF.minionDamageNumbers)) {
                this.game.vfx.createDamageNumber(this.getUnitPosition(unit), dealt, {
                    color: this.damageType === 'magic' ? '#ff3bff' : '#ff3b3b'
                });
            }

            // Hit Flash
            this.game.vfx.createHitFlash(unit.mesh || unit, 0xff0000, 0.1);

            // Explosion (smaller voxels)
            if (isMinion && PERF.minionVfxLite) {
                this.game.vfx.createExplosion(this.position, this.color, 0.18, { lite: true });
            } else {
                this.game.vfx.createExplosion(this.position, this.color, 0.25);
            }

            // Ground Impact for Tower shots
            const isSourceStructure = this.source && (this.source.isTower || this.source.isNexus);
            if (isSourceStructure) {
                // Find ground position (y=0 approx)
                const groundPos = this.position.clone();
                groundPos.y = 0.1;
                this.game.vfx.createGroundImpact(groundPos, this.color, 2.5);
            }

            // Camera Shake (Only for player involved hits or structure hits)
            const isPlayerSource = this.source === this.game.champion;
            const isPlayerTarget = unit === this.game.champion;
            const isTargetStructure = unit.isTower || unit.isNexus;

            if (isPlayerSource || isPlayerTarget || isTargetStructure || isSourceStructure) {
                this.game.camera.shake(0.2, 0.15);
            }
        }

        // Minion Aggro Logic (if champion hit champion)
        if (this.game && dealt > 0) {
            const isTargetChamp = unit.isChampion;
            const isSourceChamp = this.source && this.source.isChampion;
            if (isTargetChamp && isSourceChamp) {
                this.game.drawMinionAggroOnChampion(this.source, unit.team);
            }
        }

        // Optional ability-specific hook
        if (typeof this.onHitEffect === 'function') {
            try { this.onHitEffect(unit, this.game); } catch { }
        }

        // Champion passive on-hit (e.g., cleave near minions)
        if (this.source && typeof this.source.onBasicHit === 'function') {
            try { this.source.onBasicHit(unit, dealt, this); } catch { }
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
        if (target.isMinion) return 1.1;
        if (target.isChampion) return 1.4;
        if (target.isTower) return 2.6;
        if (target.isNexus) return 3.0;
        return 1.2;
    }

    destroy() {
        if (!this.active) return;
        this.active = false;
        try { this.scene.remove(this.mesh); } catch { }
        const disposeMesh = (m) => {
            if (!m) return;
            try { m.geometry && m.geometry.dispose && m.geometry.dispose(); } catch { }
            try { m.material && m.material.dispose && m.material.dispose(); } catch { }
        };
        if (this.mesh && this.mesh.isMesh) {
            disposeMesh(this.mesh);
        } else if (this.mesh && this.mesh.traverse) {
            try { this.mesh.traverse((child) => { if (child.isMesh) disposeMesh(child); }); } catch { }
        }
        this.mesh = null;
    }
}
