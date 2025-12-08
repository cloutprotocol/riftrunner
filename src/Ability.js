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

// Q: Plasma Ball — Slow, long, pierces, applies burn DoT
class QAbility extends Ability {
    constructor(champion, scene) {
        super(champion, scene, {
            id: 'q', name: 'Q', maxRank: 5, currentRank: 1, unlockedLevel: 1,
            manaCost: [50, 55, 60, 65, 70],
            cooldown: [8, 7.5, 7, 6.5, 6],
            baseDamage: [60, 90, 120, 150, 180],
            adRatio: 0.0, apRatio: 0.6, damageType: 'magic',
            range: 38, projectileSpeed: 12, color: 0x66e0ff, isSkillshot: true
        });
        this.recoilTime = 0;
        this.burnDps = [20, 28, 36, 44, 52];
        this.burnDuration = [2.5, 2.7, 2.9, 3.1, 3.3];
    }

    onActivate(mousePos) {
        const origin = this.champion.mesh.position.clone();
        const game = this.champion.game;
        const idx = this.rankIndex();
        const burnDps = this.burnDps[idx] || 20;
        const burnDur = this.burnDuration[idx] || 2.5;
        const baseDmg = this.computeDamage();

        // Pick up to 3 nearest enemies to mouse or forward
        const enemies = [];
        const myTeam = this.champion.team;
        if (game) {
            enemies.push(...game.minions.filter(m => m.team !== myTeam && m.active && !m.stats.dead));
            enemies.push(...game.map.towers.filter(t => t.team !== myTeam && !t.stats.dead));
            enemies.push(...game.map.nexuses.filter(n => n.team !== myTeam && !n.stats.dead));
            if (game.champion && game.champion.team !== myTeam && !game.champion.stats.dead) enemies.push(game.champion);
        }
        const aimPoint = mousePos ? mousePos.clone() : origin.clone().add(new THREE.Vector3(0, 0, 1).applyQuaternion(this.champion.mesh.quaternion).multiplyScalar(10));
        const getPos = (u) => (u.group?.position) || (u.mesh?.position) || u.position || origin;
        enemies.sort((a, b) => getPos(a).distanceToSquared(aimPoint) - getPos(b).distanceToSquared(aimPoint));
        const targets = enemies.slice(0, 3);
        if (targets.length === 0) return;

        // Build a 1..3 target selection for distribution; allow zero (forward fire)
        const targetPool = targets.length ? targets.slice(0, 3) : [null];
        // Launch 6 missiles with slight stagger and radial offsets
        const missileCount = 6;
        const launchIntervalMs = 70;
        for (let i = 0; i < missileCount; i++) {
            const t = targetPool[i % targetPool.length] || null;
            const delay = i * launchIntervalMs;
            setTimeout(() => {
                const basePos = this.champion.mesh.position.clone();
                // Small radial spread around champion
                const theta = (i / missileCount) * Math.PI * 2 + (Math.random() * 0.3);
                const r = 0.6 + Math.random() * 0.4;
                const spawn = basePos.clone().add(new THREE.Vector3(Math.cos(theta) * r, 0, Math.sin(theta) * r));
                const dir = new THREE.Vector3(0, 0, 1); // unused while unarmed
                const proj = new Projectile(this.scene, spawn, dir, this.range, 22, this.color, t);
                proj.damage = baseDmg;
                proj.damageType = this.damageType;
                proj.source = this.champion;
                proj.radius = 0.9;
                proj.pierceCount = 1;
                proj.destroyOnHit = true;
                proj.hitOnce = false;
                // Launch up, then arm and dive fast
                proj.armed = false;
                proj.speed = 22;
                proj.armedSpeed = 38;
                // Higher initial arc for nearer enemies
                const g = 30;
                proj.gravity = g;
                let targetPos = t ? getPos(t).clone() : spawn.clone().add(new THREE.Vector3(0, 0, 1).applyQuaternion(this.champion.mesh.quaternion).multiplyScalar(8));
                const dist2d = new THREE.Vector3(targetPos.x - spawn.x, 0, targetPos.z - spawn.z).length();
                const nearFactor = Math.max(0, Math.min(1, 1.0 - dist2d / this.range)); // closer -> 1
                const baseH = 16.0, extraH = 12.0; // tune
                const H = baseH + extraH * nearFactor + Math.random() * 2.0;
                const vY = Math.sqrt(2.0 * g * H);
                proj.velocityY = vY;
                proj.armDelay = (vY / g) + 0.05 * Math.random(); // arm near apex
                proj.homingStrength = 0.95;
                proj.trailType = 'missile';
                // Missile mesh (body+head)
                try {
                    const body = new THREE.CylinderGeometry(0.16, 0.16, 0.9, 8);
                    const head = new THREE.ConeGeometry(0.2, 0.35, 8);
                    const matB = new THREE.MeshStandardMaterial({ color: 0xaaccff, metalness: 0.9, roughness: 0.25, emissive: 0x224466, emissiveIntensity: 0.9 });
                    const matH = new THREE.MeshStandardMaterial({ color: 0xffffff, metalness: 0.95, roughness: 0.18, emissive: 0x99ddff, emissiveIntensity: 1.2 });
                    const group = new THREE.Group();
                    const mBody = new THREE.Mesh(body, matB); mBody.position.y = 0.45; group.add(mBody);
                    const mHead = new THREE.Mesh(head, matH); mHead.position.y = 0.9; group.add(mHead);
                    group.layers.enable(1);
                    // Swap mesh
                    try { proj.scene.remove(proj.mesh); proj.mesh.geometry?.dispose?.(); proj.mesh.material?.dispose?.(); } catch { }
                    proj.mesh = group; proj.scene.add(group);
                } catch { }
                // Impact effects
                proj.onHitEffect = (unit, g) => {
                    const hitPos = proj.position.clone();
                    const aoeR = 3.0;
                    const aoeR2 = aoeR * aoeR;
                    const splash = baseDmg * 0.55;
                    const pool = [];
                    pool.push(...g.minions.filter(m => m.team !== myTeam && m.active && !m.stats.dead));
                    pool.push(...g.map.towers.filter(x => x.team !== myTeam && !x.stats.dead));
                    pool.push(...g.map.nexuses.filter(x => x.team !== myTeam && !x.stats.dead));
                    for (const e of pool) {
                        const p = getPos(e);
                        if (!p) continue;
                        if (p.distanceToSquared(hitPos) <= aoeR2) {
                            if (e.takeDamage) e.takeDamage(splash, 'magic', this.champion);
                            const name = e?.constructor?.name || '';
                            if (name === 'Minion' && typeof e.applyBurn === 'function') e.applyBurn(burnDps, burnDur);
                        }
                    }
                    g.vfx?.createGroundImpact(hitPos, this.color, 2.6);
                    g.camera?.shake(0.13, 0.12);
                };
                game.addProjectile(proj);
            }, delay);
        }

        // Recoil and small kick
        this.recoilTime = 0.2;
        if (game?.camera) game.camera.shake(0.12, 0.12);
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
            apRatio: 0.6, damageType: 'magic', range: 15, radius: 5.5, color: 0x66e0ff
        });
        this.activeTime = 0;
        this.duration = 2.5; // seconds active
        this.tickInterval = 0.25; // DoT tick
        this._tickTimer = 0;
        this.slowMult = 0.6; // 40% slow
        this.slowDuration = 0.5; // slow lasts per tick
        this.center = new THREE.Vector3();
        this._pulseTimer = 0;
        // Ensure slow, consistent DPS to minions regardless of frame/tick variance
        this.minionDps = [18, 24, 30, 36, 42];
        // Caustic Ring (shader) — an additive shimmering light patch projected on ground
        const plane = new THREE.PlaneGeometry(2, 2, 1, 1); // scale to radius at runtime
        this._wUniforms = {
            uTime: { value: 0 },
            uColor: { value: new THREE.Color(this.color) },
            uInner: { value: 0.65 }, // inner radius (normalized 0..1)
            uOuter: { value: 1.0 },  // outer radius (normalized 0..1)
            uIntensity: { value: 1.4 },
            uOpacity: { value: 1.0 },
        };
        const frag = `
            uniform vec3 uColor; uniform float uTime; uniform float uInner; uniform float uOuter; uniform float uIntensity; uniform float uOpacity;
            varying vec2 vUv;
            float ringMask(vec2 p, float inner, float outer){ float r = length(p); float o = smoothstep(outer, outer-0.06, r); float i = 1.0 - smoothstep(inner, inner+0.06, r); return clamp(o*i, 0.0, 1.0); }
            float caustics(vec2 p, float t){
                // simple multi-wave interference pattern
                float a = sin(p.x*14.0 + t*3.6);
                float b = sin(p.y*16.0 - t*3.9);
                float c = sin((p.x+p.y)*10.0 + t*2.5);
                float d = sin((p.x*1.7 - p.y*1.3)*9.0 - t*4.1);
                float v = a*a*0.35 + b*b*0.35 + max(0.0,c)*0.2 + max(0.0,d)*0.1;
                return pow(v, 1.6);
            }
            void main(){
                // map uv to [-1,1] local plane space
                vec2 p = (vUv*2.0 - 1.0);
                // scale caustics domain so pattern density is stable across radii
                vec2 q = p * 6.0;
                float ring = ringMask(p, uInner, uOuter);
                float c = caustics(q, uTime);
                float i = ring * c * uIntensity;
                vec3 col = uColor * i;
                gl_FragColor = vec4(col, i * uOpacity);
            }
        `;
        const vert = `
            varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }
        `;
        const shaderMat = new THREE.ShaderMaterial({
            uniforms: this._wUniforms,
            vertexShader: vert,
            fragmentShader: frag,
            blending: THREE.AdditiveBlending,
            transparent: true,
            depthWrite: false
        });
        this.ringMesh = new THREE.Mesh(plane, shaderMat);
        this.ringMesh.rotation.x = -Math.PI / 2;
        this.ringMesh.visible = false;
        this.scene.add(this.ringMesh);
    }

    onActivate(mousePos) {
        this.activeTime = this.duration;
        this._tickTimer = 0;
        // Always centered on champion and follows them during duration
        this.center.copy(this.champion.mesh.position.clone());
        this.ringMesh.visible = true;
        const yGround = 0.35; // just above lanes/ground to avoid z-fighting
        this.ringMesh.position.set(this.center.x, yGround, this.center.z);
        // Scale plane to match radius
        const s = this.radius;
        this.ringMesh.scale.set(s, s, s);
        // Set normalized inner/outer bounds; thinner band for rim highlight
        const inner = Math.max(0.0, (this.radius - 0.9) / this.radius);
        this._wUniforms.uInner.value = inner;
        this._wUniforms.uOuter.value = 1.0;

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
        // Animate caustics
        this._wUniforms.uTime.value += delta * 1.5;
        // Subtle breathing on intensity
        this._wUniforms.uIntensity.value = 1.2 + 0.35 * Math.sin(t * 5.0);
        // Follow champion
        this.center.copy(this.champion.mesh.position);
        const yG = 0.35; // Raised to clear lane geometry (0.3)
        this.ringMesh.position.set(this.center.x, yG, this.center.z);

        // Damage over time ticks
        this._tickTimer += delta;
        const game = this.champion.game;
        if (!game) return;
        const totalDamage = this.computeDamage();
        const dps = totalDamage / this.duration;
        const idx = this.rankIndex();
        const minionDps = this.minionDps[idx] || 18;
        const radiusSq = this.radius * this.radius;
        while (this._tickTimer >= this.tickInterval) {
            this._tickTimer -= this.tickInterval;
            const dmg = dps * this.tickInterval; // structures/others
            const dmgMinion = minionDps * this.tickInterval; // consistent minion damage
            const enemies = [];
            if (game.minions) enemies.push(...game.minions.filter(m => m.team !== this.champion.team && m.active && !m.stats.dead));
            if (game.map?.towers) enemies.push(...game.map.towers.filter(t => t.team !== this.champion.team && !t.stats.dead));
            if (game.map?.nexuses) enemies.push(...game.map.nexuses.filter(n => n.team !== this.champion.team && !n.stats.dead));
            if (game.champion && game.champion.team !== this.champion.team && !game.champion.stats.dead) enemies.push(game.champion);

            for (const e of enemies) {
                const pos = e.mesh?.position || e.group?.position || e.position;
                if (!pos) continue;
                if (pos.distanceToSquared(this.center) <= radiusSq) {
                    if (e.takeDamage) {
                        let dealt = 0;
                        if (e.isMinion) dealt = e.takeDamage(dmgMinion, 'magic', this.champion);
                        else dealt = e.takeDamage(dmg, 'magic', this.champion);

                        // Vamp: Heal champion for 30% of damage dealt
                        if (dealt > 0 && this.champion.stats.hp < this.champion.stats.maxHp) {
                            const heal = dealt * 0.3;
                            this.champion.stats.hp = Math.min(this.champion.stats.maxHp, this.champion.stats.hp + heal);
                            // Optional: Green floating number for heal?
                            // if (game.vfx) game.vfx.createDamageNumber(this.champion.mesh.position, heal, { color: '#00ff00' });
                        }
                    }
                    // Apply slow to units that can move
                    if (e.isMinion || e.isChampion) {
                        if (typeof e.slowMult !== 'undefined') e.slowMult = Math.min(e.slowMult ?? 1.0, this.slowMult);
                        if (typeof e.slowTimer !== 'undefined') e.slowTimer = Math.max(e.slowTimer ?? 0, this.slowDuration);
                        // Apply a mild burn while standing in ring
                        if (typeof e.applyBurn === 'function') e.applyBurn(10, 0.5);
                    }
                }
            }
            // Optional: could add a faint secondary ring pulse — removed glyph look per request
        }

        if (this.activeTime <= 0) {
            this.ringMesh.visible = false;
            // End explosion VFX
            if (game.vfx) game.vfx.createExplosion(this.center, this.color);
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
            baseDamage: [40, 60, 80], // Per missile (x18 missiles = huge damage)
            apRatio: 0.15, damageType: 'magic', range: 60, projectileSpeed: 24, color: 0xff4400, isSkillshot: false
        });
    }

    onActivate(mousePos) {
        if (this.currentRank <= 0) return; // locked

        const game = this.champion.game;
        if (!game) return;

        // R: "Swarm" - 3 waves of missiles targeting all enemies in range
        // Find all valid targets in range (360 degrees)
        const candidates = [];
        const myTeam = this.champion.team;
        const origin = this.champion.mesh.position.clone();

        const pool = [
            ...game.minions.filter(m => m.team !== myTeam && m.active && !m.stats.dead),
            ...game.map.towers.filter(t => t.team !== myTeam && !t.stats.dead),
            ...game.map.nexuses.filter(n => n.team !== myTeam && !n.stats.dead)
        ];
        if (game.champion && game.champion.team !== myTeam && !game.champion.stats.dead) pool.push(game.champion);

        for (const e of pool) {
            const pos = (e.group?.position) || (e.mesh?.position) || e.position;
            if (!pos) continue;
            if (pos.distanceTo(origin) <= this.range) {
                candidates.push(e);
            }
        }

        if (candidates.length === 0) return; // No targets, save cooldown? (Currently consumes)

        const swarmWaves = 3;
        const missilesPerWave = 6;
        const waveInterval = 250; // ms between waves
        const baseDmg = this.computeDamage();

        for (let w = 0; w < swarmWaves; w++) {
            setTimeout(() => {
                // For each wave, fire a burst of missiles
                for (let i = 0; i < missilesPerWave; i++) {
                    setTimeout(() => {
                        // Pick a random target from candidates
                        const target = candidates[Math.floor(Math.random() * candidates.length)];
                        if (!target || target.stats?.dead) return; // skip if dead

                        const startPos = this.champion.mesh.position.clone();
                        // Random launch offset (swarm feel)
                        const theta = Math.random() * Math.PI * 2;
                        const r = 1.0 + Math.random() * 1.5;
                        const spawn = startPos.clone().add(new THREE.Vector3(Math.cos(theta) * r, 1.5 + Math.random(), Math.sin(theta) * r));

                        // Initial direction: Up and out
                        const dir = new THREE.Vector3(Math.cos(theta), 1, Math.sin(theta)).normalize();

                        const proj = new Projectile(this.scene, spawn, dir, this.range + 20, 24, this.color, target);
                        proj.damage = baseDmg;
                        proj.damageType = this.damageType;
                        proj.source = this.champion;
                        proj.radius = 1.2; // Larger hit
                        proj.hitEnemies = true;
                        proj.destroyOnHit = true;

                        // Swarm missile physics - DRAMATIC HIGH ARC
                        proj.armed = false;
                        proj.speed = 15; // Slower initial launch
                        proj.armedSpeed = 55; // Extremely fast dive
                        proj.gravity = 25; // Heavy gravity for punchy fall
                        proj.velocityY = 25 + Math.random() * 8; // SHOOT WAY UP (approx 30-40 units high)
                        proj.armDelay = 0.8 + Math.random() * 0.4; // Long hang time in air
                        proj.homingStrength = 0.99; // Near perfect homing once armed
                        proj.trailType = 'missile'; // Use heavy trail

                        // Visuals: Larger, fiery missiles
                        try {
                            const body = new THREE.CylinderGeometry(0.25, 0.25, 1.2, 8);
                            const head = new THREE.ConeGeometry(0.3, 0.5, 8);
                            const mat = new THREE.MeshStandardMaterial({
                                color: 0xff5500,
                                emissive: 0xff2200,
                                emissiveIntensity: 2.0,
                                metalness: 0.5,
                                roughness: 0.2
                            });
                            const group = new THREE.Group();
                            const mBody = new THREE.Mesh(body, mat); mBody.position.y = 0.6; group.add(mBody);
                            const mHead = new THREE.Mesh(head, mat); mHead.position.y = 1.45; group.add(mHead);
                            group.layers.enable(1);

                            // Replace default mesh
                            if (proj.mesh) { proj.scene.remove(proj.mesh); }
                            proj.mesh = group;
                            proj.scene.add(group);
                        } catch { }

                        // Impact: Large explosion
                        proj.onHitEffect = (unit, g) => {
                            const hitPos = proj.position.clone();
                            g.vfx?.createExplosion(hitPos, 0xffaa00, 0.8); // Large explosion
                            g.camera?.shake(0.2, 0.15);
                        };

                        game.addProjectile(proj);

                    }, i * 40); // Stagger within wave
                }
                // Screen shake per wave launch
                if (game.camera) game.camera.shake(0.3, 0.2);
            }, w * waveInterval);
        }
    }
}
