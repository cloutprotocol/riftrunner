import * as THREE from 'three';
import { Projectile } from './Projectile.js';
import { createStats, applyDamage } from './Unit.js';
import { computeTowerStats, Balance } from './Balance.js';
import { HealthBar } from './HealthBar.js';

export class Tower {
    constructor(scene, position, team, opts = {}) {
        this.scene = scene;
        this.position = position;
        this.team = team; // 'blue' or 'red'
        this.role = opts.role || 'lane'; // 'lane' | 'nexus'
        this.isTower = true;
        this.color = team === 'blue' ? 0x0000ff : 0xff0000;

        // Stats (scaled by game time later in update; initialize at t=0)
        this.stats = computeTowerStats('outer', 0);
        this.range = this.stats.attackRange;
        this.fireRate = 1.0 / this.stats.attackSpeed;
        this.cooldown = 0;

        this.group = new THREE.Group();
        this.group.position.copy(position);
        this.scene.add(this.group);

        this.createVisuals();

        // Rewards when destroyed
        this.xpValue = Balance.xp.perTower;
        this.goldValue = Balance.gold.tower;

        // Health Bar (hidden until hover)
        this.healthBar = new HealthBar(this.group, {
            width: 4,
            height: 0.3,
            yOffset: 16.0,
            show: false,
            team: this.team,
            maxHp: this.stats.maxHp
        });

        // Aggro Laser
        const laserGeo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, 14, 0), new THREE.Vector3(0, 14, 0)]);
        const laserMat = new THREE.LineBasicMaterial({ color: 0xff0000 });
        this.laser = new THREE.Line(laserGeo, laserMat);
        this.laser.visible = false;
        this.group.add(this.laser);

        // Collider
        this.collider = new THREE.Box3().setFromObject(this.group);

        // Range Indicator (Debug)
        // const rangeGeo = new THREE.RingGeometry(this.range - 0.5, this.range, 32);
        // const rangeMat = new THREE.MeshBasicMaterial({ color: this.color, side: THREE.DoubleSide, transparent: true, opacity: 0.2 });
        // const rangeMesh = new THREE.Mesh(rangeGeo, rangeMat);
        // rangeMesh.rotation.x = -Math.PI / 2;
        // rangeMesh.position.y = 0.5;
        // this.group.add(rangeMesh);
    }

    update(delta, champion, game) {
        if (this.stats.dead) return; // Tower destroyed?

        // Optional: scale towers over time while preserving HP ratio
        if (game && typeof game.gameTime === 'number') {
            const currentPct = this.stats.hp / this.stats.maxHp;
            const newStats = computeTowerStats('outer', game.gameTime);
            // Preserve current HP percentage when scaling
            newStats.hp = Math.max(1, newStats.maxHp * currentPct);
            this.stats = newStats;
            this.range = this.stats.attackRange;
            this.fireRate = 1.0 / this.stats.attackSpeed;

            if (Math.floor(game.gameTime) % 5 === 0 && Math.random() < 0.01) {
                console.log(`Tower ${this.team} stats: HP ${this.stats.hp}/${this.stats.maxHp}, Range ${this.range}, Time ${game.gameTime}`);
            }
        } else {
            console.warn("Tower update: gameTime is missing or invalid", game?.gameTime);
        }

        if (this.cooldown > 0) this.cooldown -= delta;

        // Targeting Logic
        // Priority: 1. Current Target (Sticky), 2. Enemy Minions, 3. Enemy Champion
        const getWorldPos = (unit) => {
            if (!unit) return null;
            if (unit.group) return unit.group.position.clone();
            if (unit.mesh && unit.mesh.getWorldPosition) return unit.mesh.getWorldPosition(new THREE.Vector3());
            if (unit.position && unit.position.isVector3) return unit.position.clone();
            return null;
        };

        // 1. Validate Current Target
        if (this.target) {
            const isDead = this.target.stats?.dead;
            const pos = getWorldPos(this.target) || this.position;
            const dist = this.position.distanceTo(pos);

            const hasActiveFlag = typeof this.target.active === 'boolean';
            const inactive = hasActiveFlag ? !this.target.active : false;

            if (isDead || dist > this.range || inactive) {
                this.target = null;
            }
        }

        // 2. Find New Target if needed
        if (!this.target) {
            // Check Minions
            let closestMinion = null;
            let minMinionDist = Infinity;

            if (game.minions) {
                for (const minion of game.minions) {
                    if (minion.team !== this.team && !minion.stats.dead) {
                        const mpos = getWorldPos(minion);
                        if (!mpos) continue;
                        const dist = this.position.distanceTo(mpos);
                        if (dist <= this.range && dist < minMinionDist) {
                            minMinionDist = dist;
                            closestMinion = minion;
                        }
                    }
                }
            }

            if (closestMinion) {
                this.target = closestMinion;
            } else {
                // Check Champion
                // Ensure champion exists, is enemy, is alive, and is in range
                if (champion && champion.mesh && champion.team !== this.team && !champion.stats?.dead) {
                    const cpos = getWorldPos(champion) || champion.mesh.position;
                    const dist = this.position.distanceTo(cpos);
                    if (dist <= this.range) {
                        this.target = champion;
                    }
                }
            }
        }

        const target = this.target; // Local var for rest of function

        if (target) {
            // Target Acquired
            this.laser.visible = true;

            // Update Laser position (convert target world pos to tower-local)
            const tpos = getWorldPos(target) || this.position;
            const localTargetPos = tpos.clone().sub(this.position);
            const positions = this.laser.geometry.attributes.position.array;
            positions[3] = localTargetPos.x;
            positions[4] = localTargetPos.y;
            positions[5] = localTargetPos.z;
            this.laser.geometry.attributes.position.needsUpdate = true;

            // Fire
            if (this.cooldown <= 0) {
                this.fire(target, game);
                this.cooldown = this.fireRate;
            }
        } else {
            this.laser.visible = false;
        }

        // Update health bar
        this.healthBar.updateHealth(this.stats.hp, this.stats.maxHp);
        this.healthBar.update(game.camera.instance);
    }

    fire(target, game) {
        if (this.role === 'nexus') {
            this.fireMissileVolley(target, game);
            return;
        }
        const startPos = this.position.clone().add(new THREE.Vector3(0, 14, 0));
        // Use WORLD position of target (works for grouped minions)
        let targetPos;
        if (target?.group?.isObject3D) targetPos = target.group.position.clone();
        else if (target?.mesh?.isObject3D) targetPos = target.mesh.getWorldPosition(new THREE.Vector3());
        else targetPos = (target?.position?.clone ? target.position.clone() : new THREE.Vector3());
        const direction = new THREE.Vector3().subVectors(targetPos, startPos).normalize();

        const projectile = new Projectile(
            this.scene,
            startPos,
            direction,
            40, // Range (slightly more than aggro to chase)
            15, // Speed (Slow)
            this.color,
            target // Homing target (Unit)
        );
        // Hack: Attach stats to projectile for damage calculation on hit?
        // Or handle damage here? Projectile.js handles hit logic currently.
        // Let's add damage to projectile.
        projectile.damage = this.stats.attackDamage;
        projectile.source = this;
        projectile.homingStrength = 0.3;
        projectile.radius = 0.9;
        projectile.hitEnemies = true;
        projectile.destroyOnHit = true;

        game.addProjectile(projectile);
    }

    selectEnemies(game, nearPos, maxCount = 3) {
        const pool = [];
        const myTeam = this.team;
        pool.push(...game.minions.filter(m => m.team !== myTeam && m.active && !m.stats.dead));
        pool.push(...game.map.towers.filter(t => t.team !== myTeam && !t.stats.dead));
        pool.push(...game.map.nexuses.filter(n => n.team !== myTeam && !n.stats.dead));
        if (game.champion && game.champion.team !== myTeam && !game.champion.stats.dead) pool.push(game.champion);
        const getPos = (u) => (u.group?.position) || (u.mesh?.position) || u.position || nearPos;
        pool.sort((a, b) => getPos(a).distanceToSquared(nearPos) - getPos(b).distanceToSquared(nearPos));
        return pool.slice(0, Math.max(1, maxCount));
    }

    fireMissileVolley(target, game) {
        const near = (target && (target.group?.position || target.mesh?.position || target.position)) || this.position;
        const targets = this.selectEnemies(game, near, 3);
        const count = 4; // restrained for perf
        const interval = 60; // ms
        for (let i = 0; i < count; i++) {
            const t = targets[i % targets.length];
            setTimeout(() => {
                const startPos = this.position.clone().add(new THREE.Vector3(0, 14, 0));
                const proj = new Projectile(this.scene, startPos, new THREE.Vector3(0, 0, 1), this.range, 22, this.color, t);
                proj.damage = this.stats.attackDamage * 0.6; // per missile
                proj.damageType = 'magic';
                proj.source = this;
                proj.radius = 0.9;
                proj.pierceCount = 1;
                proj.destroyOnHit = true;
                proj.hitOnce = false;
                proj.armed = false;
                proj.speed = 22;
                proj.armedSpeed = 38;
                const g = 30;
                proj.gravity = g;
                const tp = (t && (t.group?.position || t.mesh?.position || t.position)) || startPos.clone().add(new THREE.Vector3(0, 0, 20));
                const dist2d = new THREE.Vector3(tp.x - startPos.x, 0, tp.z - startPos.z).length();
                const nearFactor = Math.max(0, Math.min(1, 1.0 - dist2d / this.range));
                const H = 14.0 + 10.0 * nearFactor + Math.random() * 1.5;
                proj.velocityY = Math.sqrt(2.0 * g * H);
                proj.armDelay = (proj.velocityY / g) + 0.05 * Math.random();
                proj.homingStrength = 0.9;
                proj.trailType = 'missile';
                // Missile visuals (compact)
                try {
                    const body = new THREE.CylinderGeometry(0.14, 0.14, 0.8, 8);
                    const head = new THREE.ConeGeometry(0.18, 0.3, 8);
                    const matB = new THREE.MeshStandardMaterial({ color: 0xaaccff, metalness: 0.9, roughness: 0.25, emissive: 0x224466, emissiveIntensity: 0.9 });
                    const matH = new THREE.MeshStandardMaterial({ color: 0xffffff, metalness: 0.95, roughness: 0.18, emissive: 0x99ddff, emissiveIntensity: 1.2 });
                    const group = new THREE.Group();
                    const mBody = new THREE.Mesh(body, matB); mBody.position.y = 0.4; group.add(mBody);
                    const mHead = new THREE.Mesh(head, matH); mHead.position.y = 0.8; group.add(mHead);
                    group.layers.enable(1);
                    try { proj.scene.remove(proj.mesh); proj.mesh.geometry?.dispose?.(); proj.mesh.material?.dispose?.(); } catch { }
                    proj.mesh = group; proj.scene.add(group);
                } catch { }
                // Light splash on hit (no burn to keep perf sane for towers)
                proj.onHitEffect = (unit, gme) => {
                    const hitPos = proj.position.clone();
                    const aoeR = 2.4;
                    const aoeR2 = aoeR * aoeR;
                    const splash = this.stats.attackDamage * 0.35;
                    const pool = [];
                    pool.push(...gme.minions.filter(m => m.team !== this.team && m.active && !m.stats.dead));
                    for (const e of pool) {
                        const p = (e.group?.position) || (e.mesh?.position) || e.position;
                        if (!p) continue;
                        if (p.distanceToSquared(hitPos) <= aoeR2) {
                            if (e.takeDamage) e.takeDamage(splash, 'magic', this);
                        }
                    }
                    gme.vfx?.createGroundImpact(hitPos, this.color, 2.2);
                };
                game.addProjectile(proj);
            }, i * interval);
        }
    }

    createVisuals() {
        // Base (Dark Metal)
        const baseGeo = new THREE.CylinderGeometry(3, 4, 10, 8);
        const baseMat = new THREE.MeshStandardMaterial({
            color: 0x111111,
            roughness: 0.3,
            metalness: 0.8
        });
        const base = new THREE.Mesh(baseGeo, baseMat);
        base.position.y = 5;
        base.castShadow = true;
        base.receiveShadow = true;
        this.group.add(base);

        // Outline for Base
        const baseEdges = new THREE.EdgesGeometry(baseGeo);
        const baseLine = new THREE.LineSegments(baseEdges, new THREE.LineBasicMaterial({ color: this.color, transparent: true, opacity: 0.5 }));
        base.add(baseLine);

        // Crystal (Head)
        const crystalGeo = new THREE.OctahedronGeometry(2);
        const crystalMat = new THREE.MeshStandardMaterial({
            color: this.color,
            emissive: this.color,
            emissiveIntensity: this.team === 'red' ? 8.0 : 6.0,
            roughness: 0.1,
            metalness: 0.9
        });
        this.crystal = new THREE.Mesh(crystalGeo, crystalMat);
        this.crystal.position.y = 14;
        // Do not cast/receive shadows for crystal to reduce casters
        this.crystal.castShadow = false;
        this.crystal.layers.enable(1); // Bloom layer
        this.group.add(this.crystal);

        // Crystal Light (Glow) — optional for performance
        this.crystalLight = new THREE.PointLight(this.color, 3.0, 20); // Brighter light, wider range
        this.crystalLight.position.set(0, 0, 0);
        const PERF = (typeof window !== 'undefined' && window.RIFT_PERF) ? window.RIFT_PERF : null;
        if (!(PERF && PERF.disableTowerPointLights)) {
            this.crystal.add(this.crystalLight);
        }

        // Armor Plates (Floating Glass Panels)
        this.plates = [];
        const plateGeo = new THREE.BoxGeometry(2, 8, 0.2); // Thinner, taller
        const plateMat = new THREE.MeshStandardMaterial({
            color: this.color,
            roughness: 0.1,
            metalness: 0.1,
            transparent: true,
            opacity: 0.6,
            side: THREE.DoubleSide
        });
        const plateEdges = new THREE.EdgesGeometry(plateGeo);

        for (let i = 0; i < 5; i++) {
            const angle = (i / 5) * Math.PI * 2;
            const radius = 5.0;

            const plate = new THREE.Mesh(plateGeo, plateMat);

            // Position
            plate.position.x = Math.cos(angle) * radius;
            plate.position.z = Math.sin(angle) * radius;
            plate.position.y = 6;

            // Rotation: Face outward
            plate.lookAt(0, 6, 0);

            // Plates do not cast/receive shadows
            plate.castShadow = false;
            plate.receiveShadow = false;

            // Add outline to plate
            const plateLine = new THREE.LineSegments(plateEdges, new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.3 }));
            plate.add(plateLine);

            this.group.add(plate);
            this.plates.push(plate);
        }
    }

    takeDamage(amount, type = 'physical') {
        const dealt = applyDamage(this.stats, amount, type);
        if (this.stats.dead) {
            // Destroy tower visual
            this.group.visible = false;
            // Disable collider?
        }
        return dealt;
    }

    setCrystalLightEnabled(enabled) {
        if (!this.crystalLight) return;
        if (enabled) {
            if (!this.crystalLight.parent) this.crystal.add(this.crystalLight);
            this.crystalLight.visible = true;
        } else {
            this.crystalLight.visible = false;
            if (this.crystalLight.parent) this.crystal.remove(this.crystalLight);
        }
    }
}
