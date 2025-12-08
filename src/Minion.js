import * as THREE from 'three';
import { createStats, applyDamage } from './Unit.js';
import { HealthBar } from './HealthBar.js';
import { Projectile } from './Projectile.js';

// Shared assets to reduce draw calls and memory
const MinionAssets = {
    geometries: {},
    materials: {},
    init() {
        if (this.initialized) return;

        // Geometries
        this.geometries.melee = new THREE.BoxGeometry(1.5, 1.5, 1.5);
        this.geometries.caster = new THREE.ConeGeometry(0.9, 1.6, 6);
        this.geometries.siege = new THREE.CylinderGeometry(1.2, 1.4, 1.2, 8);

        // Materials (Standard/Neon)
        const neonMat = (col, emissiveInt = 0.5) => new THREE.MeshStandardMaterial({
            color: col,
            roughness: 0.3,
            metalness: 0.7,
            emissive: col,
            emissiveIntensity: emissiveInt
        });

        this.materials.blueMelee = neonMat(0x3b6cff);
        this.materials.redMelee = neonMat(0xff3b3b);
        this.materials.blueCaster = neonMat(0x3b6cff, 0.8); // Brighter casters
        this.materials.redCaster = neonMat(0xff3b3b, 0.8);
        this.materials.siege = neonMat(0xffaa00, 0.6);

        this.initialized = true;
    },
    get(type, team) {
        this.init();
        let geo, mat;
        if (type === 'siege') {
            geo = this.geometries.siege;
            mat = this.materials.siege;
        } else if (type === 'caster') {
            geo = this.geometries.caster;
            mat = team === 'blue' ? this.materials.blueCaster : this.materials.redCaster;
        } else {
            geo = this.geometries.melee;
            mat = team === 'blue' ? this.materials.blueMelee : this.materials.redMelee;
        }
        return { geometry: geo, material: mat };
    }
};

export class Minion {
    constructor(scene, team, path, stats = null, type = 'melee') {
        this.scene = scene;
        this.team = team;
        this.path = path;
        this.type = type;
        this.stats = stats || createStats(300, 10, 5, 1.0, 0, 8);

        // Start at path[0], but target path[1] immediately
        this.currentPathIndex = 1;

        this.group = new THREE.Group();
        const startPos = this.path[0];
        this.group.position.set(startPos.x, 1, startPos.z); // y=1 for height
        this.scene.add(this.group);

        // Visuals (Shared Geometry, Cloned Material for independent HitFlash)
        const assets = MinionAssets.get(type, team);
        this.mesh = new THREE.Mesh(assets.geometry, assets.material.clone());
        // Minions do not cast/receive shadows by default to reduce casters cost
        this.mesh.castShadow = false;
        this.mesh.receiveShadow = false;

        // Enable Bloom Layer for Minions
        this.mesh.layers.enable(1);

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

        // Champion aggro
        this.aggroTarget = null; // champion reference
        this.aggroTimer = 0; // seconds remaining
        this.aggroRange = 14; // perception range (tightened to prevent premature aggro)

        // Stuck detection (XZ-plane)
        this._lastFlat = new THREE.Vector3(this.group.position.x, 0, this.group.position.z);
        this._stuckTime = 0;

        // Spawn grace: ignore aggro/attacks for a short time to avoid "out of gate" skirmishes
        this.spawnGrace = 1.2; // seconds
        // Temporary slow state applied by abilities
        this.slowMult = 1.0;
        this.slowTimer = 0.0;

        // Burn DoT
        this.burnTimer = 0.0;
        this.burnDps = 0.0;
    }

    update(delta, enemies, game) {
        if (!this.active || this.stats.dead) return;

        // Update HP Bar
        this.healthBar.updateHealth(this.stats.hp, this.stats.maxHp);
        this.healthBar.update(game.camera.instance);

        // Burn damage over time
        if (this.burnTimer > 0 && !this.stats.dead) {
            const tick = Math.min(this.burnTimer, delta);
            const dmg = this.burnDps * tick;
            if (dmg > 0) this.takeDamage(dmg, 'magic');
            // Subtle emissive pulse
            if (this.mesh && this.mesh.material && this.mesh.material.emissive) {
                const e = 0.6 + 0.4 * Math.random();
                this.mesh.material.emissiveIntensity = Math.max(this.mesh.material.emissiveIntensity || 0.5, e);
            }
            this.burnTimer -= tick;
            if (this.burnTimer <= 0 && this.mesh?.material?.emissiveIntensity !== undefined) {
                this.mesh.material.emissiveIntensity = 0.6;
            }
        }

        if (this.attackCooldown > 0) this.attackCooldown -= delta;
        if (this.spawnGrace > 0) this.spawnGrace -= delta;
        if (this.slowTimer > 0) {
            this.slowTimer -= delta;
            if (this.slowTimer <= 0) this.slowMult = 1.0;
        }

        // 1. Target Acquisition
        if ((!this.target || this.target.stats?.dead)) {
            // During spawn grace, do not acquire targets yet (still move out of base)
            this.target = this.spawnGrace > 0 ? null : this.findTarget(enemies, game);
        }

        // 2. Behavior
        // Prioritize path following unless target is very close or we are already fighting
        const targetPos = this.target ? this.getTargetPosition(this.target) : new THREE.Vector3();
        const distToTarget = this.target ? this.group.position.distanceTo(targetPos) : Infinity;

        // Effective range includes target radius (so melee can hit large towers)
        const targetRadius = this.target ? this.getTargetRadius(this.target) : 0;
        const engageRange = this.stats.attackRange + targetRadius;

        // If we have a target and are in range (or close enough to chase effectively off-path)
        // Fix: Use aggroRange as the chase limit so we don't ignore acquired targets
        if (this.target && distToTarget <= this.aggroRange + targetRadius) {
            if (distToTarget <= engageRange && this.spawnGrace <= 0) {
                if (this.attackCooldown <= 0) {
                    this.attack(this.target, game);
                    this.attackCooldown = 1 / this.stats.attackSpeed;
                }
            } else {
                this.moveTowards(targetPos, delta, game);
            }
        } else {
            // Move along path (ignore distant targets to stay in lane)
            if (this.currentPathIndex < this.path.length) {
                const waypoint = this.path[this.currentPathIndex];

                // XZ Distance check
                const dx = this.group.position.x - waypoint.x;
                const dz = this.group.position.z - waypoint.z;
                const distSq = dx * dx + dz * dz;

                if (distSq < 9.0) { // Looser radius for smoother progression
                    this.currentPathIndex++;
                } else {
                    this.moveTowards(waypoint, delta, game);
                }
            } else if (this.target) {
                // End of path, free chase
                this.moveTowards(targetPos, delta, game);
            }
        }

        // Aggro decay
        if (this.aggroTimer > 0) {
            this.aggroTimer -= delta;
            if (this.aggroTimer <= 0) {
                this.aggroTarget = null;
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

    applyBurn(dps, duration) {
        // Refresh burn with higher DPS and longer duration
        this.burnDps = Math.max(this.burnDps || 0, dps || 0);
        this.burnTimer = Math.max(this.burnTimer || 0, duration || 0);
    }

    moveTowards(targetPos, delta, game) {
        const currentPos = this.group.position.clone();

        // 1. Seek Target
        const direction = new THREE.Vector3().subVectors(targetPos, currentPos);
        direction.y = 0;
        direction.normalize();

        // 2. Separation (Avoid crowding) — prefer separating from allies strongly, enemies lightly
        const separation = new THREE.Vector3();
        let wsum = 0;
        if (game && game.minions) {
            for (const other of game.minions) {
                if (other === this || !other.active || other.stats.dead) continue;
                // Quick distance check before full math
                const dx = currentPos.x - other.group.position.x;
                const dz = currentPos.z - other.group.position.z;
                const distSq = dx * dx + dz * dz;

                if (distSq < 9.0) { // 3.0 squared
                    const dist = Math.sqrt(distSq);
                    const push = new THREE.Vector3(dx, 0, dz);
                    const weight = other.team === this.team ? 1.0 : 0.6; // push on enemies more than before
                    push.normalize().multiplyScalar(weight).divideScalar(Math.max(0.15, dist));
                    separation.add(push);
                    wsum += weight;
                }
            }
        }

        if (wsum > 0) {
            separation.divideScalar(wsum);
            direction.addScaledVector(separation, 2.6).normalize(); // stronger separation
        }

        const moveDist = this.stats.moveSpeed * (this.slowMult ?? 1.0) * delta;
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

        // Face target (pure seek direction for lookAt looks better)
        const lookTarget = new THREE.Vector3(targetPos.x, this.group.position.y, targetPos.z);
        this.group.lookAt(lookTarget);
    }

    updateCollider() {
        this.collider.setFromObject(this.group);
    }

    checkCollision(nextPos, game) {
        // 1. Create temp box for next position
        const box = new THREE.Box3();
        // Reduced size for physics to allow visual overlap/tighter formation
        const size = new THREE.Vector3(1.0, 1.5, 1.0);
        const center = nextPos.clone();
        box.setFromCenterAndSize(center, size);

        // 2. Check Walls (Static Map Geometry)
        const walls = game.map.getWalls();
        for (const wall of walls) {
            if (box.intersectsBox(wall)) return true;
        }

        // 3. Check Towers (Enemy only)
        for (const tower of game.map.towers) {
            if (tower.stats.dead) continue;
            if (tower.team === this.team) continue; // Pass through friendly towers
            if (box.intersectsBox(tower.collider)) return true;
        }

        // 4. Check Champions (Enemy only)
        if (game.champion && game.champion.mesh && !game.champion.stats.dead) {
            if (game.champion.team !== this.team) {
                if (box.intersectsBox(game.champion.collider)) return true;
            }
        }

        // 5. Check Other Minions (Enemy only)
        // Optimization: Distance check first
        for (const minion of game.minions) {
            if (minion === this || !minion.active || minion.stats.dead) continue;
            if (minion.team === this.team) continue;

            // Quick dist check
            const dx = nextPos.x - minion.group.position.x;
            const dz = nextPos.z - minion.group.position.z;
            if (dx * dx + dz * dz > 4.0) continue; // 2.0 radius squared

            if (box.intersectsBox(minion.collider)) {
                // Allow pass-through against enemy minions; separation handles spacing
                continue;
            }
        }

        return false;
    }

    getTargetPosition(target) {
        if (target.group) return target.group.position;
        if (target.mesh) return target.mesh.position;
        return target.position;
    }

    getTargetRadius(target) {
        const ctor = target.constructor?.name;
        if (ctor === 'Tower') return 4.5; // Base radius + plates
        if (ctor === 'Nexus') return 6.0; // Ring radius
        if (ctor === 'Minion') return 1.0;
        if (ctor === 'Champion') return 1.0;
        return 0;
    }

    findTarget(enemies, game) {
        const here = this.group.position;

        // 1) Forced champion aggro if active and in range
        if (this.aggroTarget && !this.aggroTarget.stats?.dead) {
            const dist = here.distanceTo(this.getTargetPosition(this.aggroTarget));
            if (dist <= this.aggroRange + 5) { // small grace
                return this.aggroTarget;
            } else {
                this.aggroTarget = null;
            }
        }

        // 2) Default target: nearest enemy minion in aggro range
        let closest = null;
        let minDist = Infinity;
        for (const enemy of enemies) {
            if (enemy.constructor?.name !== 'Minion') continue;
            if (enemy.stats.dead) continue;
            const d = here.distanceTo(this.getTargetPosition(enemy));
            if (d < this.aggroRange && d < minDist) {
                minDist = d;
                closest = enemy;
            }
        }
        if (closest) return closest;

        // 3) Otherwise, enemy structures (towers, nexus) — but never during spawn grace, and only when no enemy minions nearby
        minDist = Infinity;
        let closestStructure = null;
        if (this.spawnGrace <= 0) {
            for (const enemy of enemies) {
                const ctor = enemy.constructor?.name;
                if (ctor !== 'Tower' && ctor !== 'Nexus') continue;
                if (enemy.stats?.dead) continue;
                const d = here.distanceTo(this.getTargetPosition(enemy));
                if (d < this.aggroRange * 1.5 && d < minDist) {
                    minDist = d;
                    closestStructure = enemy;
                }
            }
        }
        if (closestStructure) return closestStructure;

        // 4) Fallback: target enemy champion in range (prototype simplification)
        for (const enemy of enemies) {
            if (enemy === game?.champion && enemy.team !== this.team && !enemy.stats?.dead) {
                const d = here.distanceTo(this.getTargetPosition(enemy));
                if (d < this.aggroRange) return enemy;
            }
        }

        return null;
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
            this.type === 'siege' ? 12 : 15,
            this.type === 'caster' ? (this.team === 'blue' ? 0x66ccff : 0xff66ff) : (this.team === 'blue' ? 0x00ffff : 0xff00ff),
            target
        );
        projectile.damage = this.stats.attackDamage;

        if (game) {
            game.addProjectile(projectile);
            // Muzzle Flash
            if (game.vfx) {
                // Small flash at firing point (lite for perf)
                const PERF = (typeof window !== 'undefined' && window.RIFT_PERF) ? window.RIFT_PERF : {};
                if (PERF.minionVfxLite) game.vfx.createExplosion(startPos, projectile.color, 0.15, { lite: true });
                else game.vfx.createExplosion(startPos, projectile.color, 0.2);
            }
        }
    }

    // Called to force aggro onto a champion for a short duration
    setAggro(targetChampion, duration = 2.5) {
        this.aggroTarget = targetChampion;
        this.aggroTimer = Math.max(this.aggroTimer, duration);
    }

    takeDamage(amount, type = 'physical') {
        const dealt = applyDamage(this.stats, amount, type);
        if (this.stats.dead) {
            this.destroy();
        }
        return dealt;
    }

    destroy() {
        this.active = false;
        this.scene.remove(this.group);
        // Dispose geometries/materials if needed, but simple remove is okay for now
    }
}
