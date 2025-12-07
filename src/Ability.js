import * as THREE from 'three';
import { Projectile } from './Projectile.js';

export class AbilityManager {
    constructor(champion, scene) {
        this.champion = champion;
        this.scene = scene;
        this.cooldownMultiplier = 1.0; // Global modifier from items/buffs
        this.abilities = {
            q: new QAbility(champion, scene),
            w: new WAbility(champion, scene),
            e: new EAbility(champion, scene),
            r: new RAbility(champion, scene)
        };
    }

    // Attempt to cast, checking cooldowns, mana, and unlock
    cast(key, mousePos) {
        const a = this.abilities[key];
        if (!a) return;
        if (!a.isUnlocked(this.champion.stats?.level || this.champion.level || 1)) return;
        if (!a.isReady()) return;
        const cost = a.getManaCost();
        if ((this.champion.stats?.mana ?? 0) < cost) {
            // TODO: OOM feedback
            return;
        }
        // Pay cost and start cooldown scaled by multiplier
        this.champion.stats.mana = Math.max(0, this.champion.stats.mana - cost);
        a.startCooldown(this.cooldownMultiplier);
        a.onActivate(mousePos);
    }

    update(delta) {
        for (const key in this.abilities) this.abilities[key].update(delta);
    }

    setCooldownMultiplier(multiplier) { this.cooldownMultiplier = Math.max(0.1, multiplier); }
    getCooldownMultiplier() { return this.cooldownMultiplier; }

    // Auto-allocate ranks following a simple schedule per level
    onLevelUp(level) {
        // R at 6/11/16; prioritise Q/W early; simple schedule
        const plan = {
            1: 'q', 2: 'w', 3: 'e', 4: 'q', 5: 'w', 6: 'r', 7: 'q', 8: 'w', 9: 'q',
            10: 'w', 11: 'r', 12: 'w', 13: 'w', 14: 'e', 15: 'e', 16: 'r', 17: 'e', 18: 'e'
        };
        const key = plan[level];
        if (!key) return;
        const a = this.abilities[key];
        if (a && a.canRankUp(level)) a.rankUp();
    }
}

class Ability {
    constructor(champion, scene, data) {
        this.champion = champion;
        this.scene = scene;
        this.id = data.id;
        this.name = data.name || data.id.toUpperCase();
        this.maxRank = data.maxRank;
        this.currentRank = data.currentRank ?? 0; // starts locked until auto-alloc
        this.unlockedLevel = data.unlockedLevel ?? 1;
        this.manaCost = data.manaCost || [];
        this.cooldown = data.cooldown || [];
        this.baseDamage = data.baseDamage || [];
        this.adRatio = data.adRatio || 0;
        this.apRatio = data.apRatio || 0;
        this.damageType = data.damageType || 'magic';
        this.range = data.range || 10;
        this.radius = data.radius || 0;
        this.isSkillshot = !!data.isSkillshot;
        this.projectileSpeed = data.projectileSpeed || 0;
        this.castTime = data.castTime || 0;
        this.color = data.color || 0xffffff;
        this.currentCooldown = 0;
    }

    isUnlocked(level) { return level >= this.unlockedLevel; }
    rankIndex() { return Math.max(0, Math.min(this.currentRank, this.maxRank) - 1); }
    getManaCost() { return this.manaCost[this.rankIndex()] || 0; }
    getCooldown() { return this.cooldown[this.rankIndex()] || 0; }
    canRankUp(level) { return this.currentRank < this.maxRank && level >= this.unlockedLevel; }
    rankUp() { this.currentRank = Math.min(this.maxRank, this.currentRank + 1); }
    isReady() { return this.currentCooldown <= 0; }
    startCooldown(mult = 1.0) { this.currentCooldown = this.getCooldown() * mult; }

    computeDamage() {
        const idx = this.rankIndex();
        const base = this.baseDamage[idx] || 0;
        const s = this.champion.stats || {};
        const scaled = (this.adRatio * (s.attackDamage || 0)) + (this.apRatio * (s.abilityPower || 0));
        return base + scaled;
    }

    update(delta) {
        if (this.currentCooldown > 0) this.currentCooldown -= delta;
        this.onUpdate(delta);
    }

    onActivate(mousePos) { }
    onUpdate(delta) { }

    // Hitscan: cast a line from origin along direction up to range, apply damage to first enemy hit
    performHitscan(origin, direction, range, damage, damageType = 'magic', color = 0xff3333, radius = 1.0) {
        const game = this.champion?.game;
        if (!game) return;

        // Build candidate list (enemies only)
        const enemies = [];
        const myTeam = this.champion.team;
        enemies.push(...game.minions.filter(m => m.team !== myTeam && m.active && !m.stats.dead));
        if (game.map?.towers) enemies.push(...game.map.towers.filter(t => t.team !== myTeam && !t.stats.dead));
        if (game.map?.nexuses) enemies.push(...game.map.nexuses.filter(n => n.team !== myTeam && !n.stats.dead));
        if (game.champion && game.champion.team !== myTeam && !game.champion.stats.dead) enemies.push(game.champion);

        const getPos = (u) => (u.group?.position) || (u.mesh?.position) || u.position;
        const getR = (u) => {
            const name = u?.constructor?.name || '';
            if (name === 'Minion') return 1.1;
            if (name === 'Champion') return 1.4;
            if (name === 'Tower') return 2.6;
            if (name === 'Nexus') return 3.0;
            return 1.2;
        };

        let best = null;
        let bestT = Infinity;
        const dir = direction.clone().normalize();
        const upY = 1.8;
        const o3 = origin.clone(); o3.y = upY;

        for (const e of enemies) {
            const p = getPos(e);
            if (!p) continue;
            const p2 = p.clone(); p2.y = upY; // evaluate on a flat plane for consistency
            const op = new THREE.Vector3().subVectors(p2, o3);
            let t = op.dot(dir); // projection length
            if (t < 0 || t > range) continue;
            const closest = o3.clone().addScaledVector(dir, t);
            const d = p2.distanceTo(closest);
            const rr = radius + getR(e);
            if (d <= rr && t < bestT) { bestT = t; best = { unit: e, point: closest }; }
        }

        const endPoint = o3.clone().addScaledVector(dir, range);
        if (best) {
            // Damage and VFX
            const u = best.unit;
            const hitPoint = best.point;
            if (u.takeDamage) u.takeDamage(damage, damageType, this.champion);
            else if (u.stats) applyDamage(u.stats, damage, damageType);
            game.vfx?.createBeam(o3, hitPoint, color, 0.06, 0.06);
            game.vfx?.createDamageNumber(hitPoint, damage, { color: damageType === 'magic' ? '#ff3bff' : '#ff3b3b' });
            const obj = u.mesh || u.group;
            if (obj) game.vfx?.createHitFlash(obj);
            game.camera?.shake(0.15, 0.12);
        } else {
            // Miss beam (to max range) for feedback
            game.vfx?.createBeam(o3, endPoint, 0x88aaff, 0.04, 0.04);
        }
    }
}

// Q: Projectile
class QAbility extends Ability {
    constructor(champion, scene) {
        super(champion, scene, {
            id: 'q', name: 'Q', maxRank: 5, currentRank: 1, unlockedLevel: 1,
            manaCost: [50, 55, 60, 65, 70],
            cooldown: [7, 6.5, 6, 5.5, 5],
            baseDamage: [70, 110, 150, 190, 230],
            adRatio: 0.0, apRatio: 0.5, damageType: 'magic',
            range: 25, projectileSpeed: 40, color: 0x00ffff, isSkillshot: true
        });
        this.recoilTime = 0;
    }

    onActivate(mousePos) {
        const origin = this.champion.mesh.position.clone();
        let direction;
        if (mousePos) {
            direction = new THREE.Vector3().subVectors(mousePos, origin);
            direction.y = 0;
        } else {
            direction = new THREE.Vector3(0, 0, 1).applyQuaternion(this.champion.mesh.quaternion);
        }
        direction.normalize();

        // Hitscan Q
        const dmg = this.computeDamage();
        this.performHitscan(origin, direction, this.range, dmg, this.damageType, this.color, 1.0);

        // Trigger Recoil Animation
        this.recoilTime = 0.2; // 200ms recoil

        // Camera Kick
        if (this.champion.game.camera) {
            this.champion.game.camera.shake(0.1, 0.1);
        }
    }

    onUpdate(delta) {
        if (this.recoilTime > 0) {
            this.recoilTime -= delta;
            // Simple squash/stretch
            if (this.recoilTime > 0.1) {
                // Squash
                this.champion.mesh.scale.set(1.2, 0.8, 1.2);
            } else {
                // Stretch return
                this.champion.mesh.scale.set(0.9, 1.1, 0.9);
            }

            if (this.recoilTime <= 0) {
                this.champion.mesh.scale.set(1, 1, 1);
            }
        }
    }
}

// W: Charging Ring
class WAbility extends Ability {
    constructor(champion, scene) {
        super(champion, scene, {
            id: 'w', name: 'W', maxRank: 5, currentRank: 1, unlockedLevel: 1,
            manaCost: [60, 65, 70, 75, 80],
            cooldown: [12, 11, 10, 9, 8],
            baseDamage: [60, 90, 120, 150, 180],
            apRatio: 0.6, damageType: 'magic', range: 15, radius: 4, color: 0xff00ff
        });
        this.activeTime = 0;
        this.duration = 2.5; // seconds active
        this.tickInterval = 0.25; // DoT tick
        this._tickTimer = 0;
        this.slowMult = 0.6; // 40% slow
        this.slowDuration = 0.5; // slow lasts per tick
        this.center = new THREE.Vector3();

        // Visual Ring (double ring for thicker effect)
        const geo = new THREE.RingGeometry(this.radius - 0.6, this.radius, 48);
        const mat = new THREE.MeshBasicMaterial({ color: this.color, side: THREE.DoubleSide, transparent: true, opacity: 0.0 });
        this.ringMesh = new THREE.Mesh(geo, mat);
        this.ringMesh.rotation.x = -Math.PI / 2;
        this.ringMesh.visible = false;
        this.scene.add(this.ringMesh);
    }

    onActivate(mousePos) {
        this.activeTime = this.duration;
        this._tickTimer = 0;
        this.center.copy(mousePos || this.champion.mesh.position.clone());
        this.ringMesh.visible = true;
        this.ringMesh.material.opacity = 0.85;
        this.ringMesh.position.copy(this.center);
        this.ringMesh.scale.set(1.0, 1.0, 1.0);

        // Initial shake
        if (this.champion.game.camera) {
            this.champion.game.camera.shake(0.2, 0.2);
        }
    }

    onUpdate(delta) {
        if (this.activeTime <= 0) return;
        this.activeTime -= delta;

        // Pulsing ring animation
        const t = this.duration - this.activeTime;
        const pulse = 1.0 + 0.05 * Math.sin(t * 8.0);
        this.ringMesh.scale.set(pulse, pulse, pulse);
        this.ringMesh.material.opacity = 0.55 + 0.3 * Math.sin(t * 6.0);
        this.ringMesh.position.copy(this.center);

        // Damage over time ticks
        this._tickTimer += delta;
        const game = this.champion.game;
        if (!game) return;
        const totalDamage = this.computeDamage();
        const dps = totalDamage / this.duration;
        const radiusSq = this.radius * this.radius;
        while (this._tickTimer >= this.tickInterval) {
            this._tickTimer -= this.tickInterval;
            const dmg = dps * this.tickInterval;
            const enemies = [
                ...game.minions.filter(m => m.team !== this.champion.team),
                ...game.map.towers.filter(t => t.team !== this.champion.team)
            ];
            for (const e of enemies) {
                const pos = e.mesh?.position || e.group?.position || e.position;
                if (!pos) continue;
                if (pos.distanceToSquared(this.center) <= radiusSq) {
                    if (e.takeDamage) e.takeDamage(dmg, 'magic');
                    // Apply slow to units that can move
                    if (e.constructor?.name === 'Minion') {
                        e.slowMult = Math.min(e.slowMult ?? 1.0, this.slowMult);
                        e.slowTimer = Math.max(e.slowTimer ?? 0, this.slowDuration);
                    }
                }
            }
        }

        if (this.activeTime <= 0) {
            this.ringMesh.visible = false;
            // End explosion VFX
            if (game.vfx) {
                game.vfx.createExplosion(this.center, this.color);
            }
        }
    }
}

// E: Vanish + Speed Up
class EAbility extends Ability {
    constructor(champion, scene) {
        super(champion, scene, {
            id: 'e', name: 'E', maxRank: 5, currentRank: 1, unlockedLevel: 1,
            manaCost: [40, 45, 50, 55, 60],
            cooldown: [16, 15, 14, 13, 12],
            baseDamage: [50, 80, 110, 140, 170],
            adRatio: 0.4, damageType: 'physical', color: 0x0000ff
        });
        this.duration = 3.0;
        this.timeLeft = 0;
    }

    onActivate(mousePos) {
        this.timeLeft = this.duration;
        this.champion.speed *= 1.5; // 50% Speed boost
        // Visual transparency
        this.champion.mesh.material.transparent = true;
        this.champion.mesh.material.opacity = 0.3;
        this.champion.mesh.material.needsUpdate = true;

        // Small AoE on cast around champion
        const dmg = this.computeDamage();
        const radiusSq = 3 * 3;
        const enemies = [];
        const game = this.champion.game;
        if (game) {
            enemies.push(...game.minions.filter(m => m.team !== this.champion.team));
        }
        enemies.forEach(e => {
            const pos = e.mesh?.position || e.group?.position || e.position;
            if (pos && pos.distanceToSquared(this.champion.mesh.position) <= radiusSq) {
                if (e.takeDamage) {
                    const dealt = e.takeDamage(dmg, 'physical');
                    if (e.stats?.dead && this.champion?.game?.champion === this.champion) {
                        const xp = e.xpValue || 0;
                        if (xp > 0) this.champion.gainXp(xp);
                        const gold = e.goldValue || 0;
                        if (gold > 0 && this.champion.game?.economy) this.champion.game.economy.addCoins(gold);
                    }
                }
            }
        });
    }

    onUpdate(delta) {
        if (this.timeLeft > 0) {
            this.timeLeft -= delta;
            if (this.timeLeft <= 0) {
                // Revert
                this.champion.speed /= 1.5;
                this.champion.mesh.material.opacity = 1.0;
                this.champion.mesh.material.transparent = false;
                this.champion.mesh.material.needsUpdate = true;
            }
        }
    }
}

class RAbility extends Ability {
    constructor(champion, scene) {
        super(champion, scene, {
            id: 'r', name: 'R', maxRank: 3, currentRank: 0, unlockedLevel: 6,
            manaCost: [100, 125, 150],
            cooldown: [100, 80, 60],
            baseDamage: [200, 350, 500],
            apRatio: 0.75, damageType: 'magic', range: 35, projectileSpeed: 30, color: 0xff5555, isSkillshot: true
        });
    }

    onActivate(mousePos) {
        if (this.currentRank <= 0) return; // locked
        let direction;
        if (mousePos) {
            direction = new THREE.Vector3().subVectors(mousePos, this.champion.mesh.position);
            direction.y = 0;
        } else {
            direction = new THREE.Vector3(0, 0, 1).applyQuaternion(this.champion.mesh.quaternion);
        }
        const projectile = new Projectile(
            this.scene,
            this.champion.mesh.position,
            direction,
            this.range,
            this.projectileSpeed,
            this.color
        );
        projectile.damage = this.computeDamage();
        projectile.damageType = this.damageType;
        projectile.source = this.champion;

        // R: Semi-Homing Nuke
        projectile.radius = 1.5;
        projectile.homingStrength = 0.3; // Semi-homing
        projectile.pierceCount = 1;
        projectile.hitEnemies = true;
        projectile.destroyOnHit = true;

        // Acquire best target in a narrow cone for R as well
        const game = this.champion.game;
        if (game) {
            const candidates = [
                ...game.minions.filter(m => m.team !== this.champion.team && !m.stats.dead),
                ...game.map.towers.filter(t => t.team !== this.champion.team && !t.stats.dead),
                ...game.map.nexuses.filter(n => n.team !== this.champion.team && !n.stats.dead)
            ];
            const origin = this.champion.mesh.position.clone();
            const fwd = direction.clone().normalize();
            let best = null;
            let bestDist = Infinity;
            for (const e of candidates) {
                const pos = (e.group?.position) || (e.mesh?.position) || e.position;
                if (!pos) continue;
                const to = new THREE.Vector3().subVectors(pos, origin);
                const dist = to.length();
                if (dist > this.range) continue;
                to.normalize();
                const dot = to.dot(fwd);
                if (dot >= 0.7 && dist < bestDist) { // narrower cone
                    best = e; bestDist = dist;
                }
            }
            if (best) projectile.target = best;
        }
        this.champion.game.addProjectile(projectile);

        // Heavy Camera Effect
        if (this.champion.game.camera) {
            this.champion.game.camera.shake(0.4, 0.3);
            this.champion.game.camera.pulseZoom(0.15, 0.3);
        }
    }
}
