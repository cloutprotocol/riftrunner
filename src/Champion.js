import * as THREE from 'three';
import { AbilityManager } from './Ability.js';
import { createStats, applyDamage } from './Unit.js';
import { computeChampionStats, xpForLevel } from './Balance.js';
import { HealthBar } from './HealthBar.js';
import { Projectile } from './Projectile.js';

export class Champion {
    constructor(scene, game) {
        this.scene = scene;
        this.game = game; // Store game reference
        this.team = 'blue';
        this.isChampion = true;
        this.level = 1;
        this.currentXp = 0;
        this.abilityPoints = 0;
        this.stats = computeChampionStats(this.level);
        this.movementLocked = false;
        this.speed = this.stats.moveSpeed; // units per second
        this.target = null;
        this.velocity = new THREE.Vector3();
        this.team = 'blue';

        // Stats already initialized above via Balance

        // Visuals
        const geometry = new THREE.CapsuleGeometry(0.8, 2, 4, 8);
        // Neon/Gold material for champion
        const material = new THREE.MeshStandardMaterial({
            color: 0xffd700, // Gold
            roughness: 0.2,
            metalness: 0.8,
            emissive: 0xffaa00,
            emissiveIntensity: 0.5
        });
        this.mesh = new THREE.Mesh(geometry, material);
        this.mesh.position.set(-180, 2, 180); // Spawn at Blue Base
        this.mesh.castShadow = true;
        this.mesh.receiveShadow = true;
        this.mesh.layers.enable(1); // Bloom
        this.scene.add(this.mesh);

        // Atmospheric Light (Player Volume)
        const playerLight = new THREE.PointLight(0xffaa00, 2, 15);
        playerLight.position.set(0, 2, 0);
        this.mesh.add(playerLight);

        // Outline
        const edges = new THREE.EdgesGeometry(geometry);
        const line = new THREE.LineSegments(edges, new THREE.LineBasicMaterial({ color: 0xffffff }));
        this.mesh.add(line);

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

        // Basic attack
        this.attackTarget = null;
        this.attackCooldown = 0;

        // Temporary slow (from enemy effects)
        this.slowMult = 1.0;
        this.slowTimer = 0.0;

        // Visuals: attack range ring (child of champion) and target reticles
        const rangeRingGeo = new THREE.RingGeometry(0.98, 1.0, 64);
        const rangeRingMat = new THREE.MeshBasicMaterial({ color: 0xff5555, transparent: true, opacity: 0.45, side: THREE.DoubleSide });
        this.attackRangeRing = new THREE.Mesh(rangeRingGeo, rangeRingMat);
        this.attackRangeRing.rotation.x = -Math.PI / 2;
        this.attackRangeRing.position.y = 0.06;
        this.attackRangeRing.visible = false;
        this.mesh.add(this.attackRangeRing);

        const targetMat = new THREE.MeshBasicMaterial({ color: 0xff3333, transparent: true, opacity: 0.8, side: THREE.DoubleSide });
        this.attackTargetMarker = new THREE.Mesh(new THREE.RingGeometry(0.5, 0.7, 32), targetMat);
        this.attackTargetMarker.rotation.x = -Math.PI / 2;
        this.attackTargetMarker.position.y = 0.05;
        this.attackTargetMarker.visible = false;
        this.scene.add(this.attackTargetMarker);

        const holdMat = new THREE.MeshBasicMaterial({ color: 0xffff66, transparent: true, opacity: 0.9, side: THREE.DoubleSide });
        this.holdPointMarker = new THREE.Mesh(new THREE.RingGeometry(0.22, 0.3, 16), holdMat);
        this.holdPointMarker.rotation.x = -Math.PI / 2;
        this.holdPointMarker.position.y = 0.051;
        this.holdPointMarker.visible = false;
        this.scene.add(this.holdPointMarker);

        // Vertical pillar/beam at target
        const pillarGeo = new THREE.CylinderGeometry(0.15, 0.15, 3.0, 12, 1, true);
        const pillarMat = new THREE.MeshBasicMaterial({ color: 0xff3333, transparent: true, opacity: 0.35, side: THREE.DoubleSide });
        this.attackPillar = new THREE.Mesh(pillarGeo, pillarMat);
        this.attackPillar.position.y = 1.6;
        this.attackPillar.visible = false;
        this.scene.add(this.attackPillar);

        // Track hovered enemy for indicators
        this._hoverEnemy = null;

        // Attack cursor sprite above targets
        const cursorMat = new THREE.SpriteMaterial({ color: 0xff3333, transparent: true, opacity: 0.95 });
        this.attackCursor = new THREE.Sprite(cursorMat);
        this.attackCursor.scale.set(0.9, 0.9, 0.9);
        this.attackCursor.position.y = 2.2;
        this.attackCursor.visible = false;
        this.scene.add(this.attackCursor);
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

        // Mana regen
        if (typeof this.stats.manaRegen === 'number') {
            this.stats.mana = Math.min(this.stats.maxMana, this.stats.mana + this.stats.manaRegen * delta);
        }

        // Update Health Bar first (even if not moving)
        this.healthBar.updateHealth(this.stats.hp, this.stats.maxHp);
        this.healthBar.update(this.game.camera.instance);

        // Update Abilities
        this.abilityManager.update(delta);

        // Basic attack cooldown
        if (this.attackCooldown > 0) this.attackCooldown -= delta;

        // Decay slows
        if (this.slowTimer > 0) {
            this.slowTimer -= delta;
            if (this.slowTimer <= 0) this.slowMult = 1.0;
        }

        // (attack-move removed per request)

        // Handle auto-attack target
        if (this.attackTarget && (!this.attackTarget.stats || this.attackTarget.stats.dead)) {
            this.attackTarget = null;
        }

        // Movement + attack-chase logic
        if (this.attackTarget) {
            const targetPos = this.getUnitWorldPosition(this.attackTarget);
            const dist = this.mesh.position.distanceTo(targetPos);
            const myRange = this.stats.attackRange || 10;
            const targetRange = (this.attackTarget.stats && this.attackTarget.stats.attackRange) ? this.attackTarget.stats.attackRange : myRange;
            const isTurret = this.attackTarget.constructor?.name === 'Tower';
            // Smaller buffer for turrets => stand farther away (closer to the edge)
            const buffer = isTurret ? 0.2 : 0.6;
            // Stand at a radius where BOTH can attack
            const engageRadius = Math.max(0.6, Math.min(myRange, targetRange) - buffer);
            const desiredDist = engageRadius;
            const holdTol = 0.45; // tolerance band to avoid jittering

            // Update visual indicators when attacking
            this.attackRangeRing.visible = true;
            this.attackRangeRing.material.color.setHex(0xff5555);
            this.attackRangeRing.scale.set(myRange, myRange, myRange);
            this.attackTargetMarker.visible = true;
            (this.attackTargetMarker.material && this.attackTargetMarker.material.color.setHex(0xff3333));
            this.attackTargetMarker.position.set(targetPos.x, 0.05, targetPos.z);
            // Pillar
            this.attackPillar.visible = true;
            this.attackPillar.position.set(targetPos.x, 1.6, targetPos.z);
            const pulse = 0.9 + 0.1 * Math.sin((this.game?.gameTime || 0) * 10.0);
            this.attackPillar.scale.set(pulse, 1.0, pulse);
            // Hold point marker on ground where champion wants to stand
            const awayForHold = this.mesh.position.clone().sub(targetPos);
            const dirHold = awayForHold.lengthSq() > 0.0001 ? awayForHold.normalize() : new THREE.Vector3(1, 0, 0);
            const approachPointVis = targetPos.clone().addScaledVector(dirHold, desiredDist);
            this.holdPointMarker.visible = true;
            this.holdPointMarker.position.set(approachPointVis.x, 0.051, approachPointVis.z);

            if (dist <= myRange + holdTol) {
                // In range: attack if ready
                if (this.attackCooldown <= 0) {
                    this.fireBasicProjectile(this.attackTarget);
                    this.attackCooldown = 1 / (this.stats.attackSpeed || 1);
                }
                // Face target while holding position
                const look = targetPos.clone(); look.y = this.mesh.position.y;
                this.mesh.lookAt(look);

                // If too close inside the hold band, step back toward ring
                if (dist < desiredDist - holdTol) {
                    const away = this.mesh.position.clone().sub(targetPos).normalize();
                    const backPoint = targetPos.clone().addScaledVector(away, desiredDist);
                    if (!this.movementLocked) this.moveTowards(backPoint, delta);
                }
            } else {
                // Out of range by more than band: move to nearest point on desired ring
                const away = this.mesh.position.clone().sub(targetPos);
                const dir = away.lengthSq() > 0.0001 ? away.normalize() : new THREE.Vector3(1, 0, 0);
                const approachPoint = targetPos.clone().addScaledVector(dir, desiredDist);
                if (!this.movementLocked) this.moveTowards(approachPoint, delta);
            }
        } else if (this.target) {
            // Hover indicator: show range ring if hovering an enemy (not attacking)
            if (this._hoverEnemy && this._hoverEnemy.team !== this.team && !this._hoverEnemy.stats?.dead) {
                const range = this.stats.attackRange || 10;
                this.attackRangeRing.visible = true;
                this.attackRangeRing.material.color.setHex(0xffff77);
                this.attackRangeRing.scale.set(range, range, range);
                // Target ring on hovered unit (orange)
                const pos = this.getUnitWorldPosition(this._hoverEnemy);
                this.attackTargetMarker.visible = true;
                (this.attackTargetMarker.material && this.attackTargetMarker.material.color.setHex(0xffaa33));
                this.attackTargetMarker.position.set(pos.x, 0.05, pos.z);
                this.attackCursor.visible = true;
                this.attackCursor.material.color.setHex(0xffaa33);
                this.attackCursor.position.set(pos.x, 2.2, pos.z);
                this.holdPointMarker.visible = false;
                this.attackPillar.visible = false;
            } else {
                this.attackRangeRing.visible = false;
                this.attackTargetMarker.visible = false;
                this.holdPointMarker.visible = false;
                this.attackPillar.visible = false;
                this.attackCursor.visible = false;
            }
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

            if (this.movementLocked) return; // ignore pathing while locked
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
                // Auto-Attack Logic (Basic)
                // If we have a target (enemy unit), and we are in range, attack it.
                // For now, let's just use the 'target' point as movement.
                // Real AA needs a Unit target.
                // If we are blocked, we might want to clear target if we are "close enough" or just stuck?
                // Let's just update position. If it didn't change, effectively we stopped.
            }

            this.mesh.position.copy(nextPos);
            this.updateCollider();

            // Update selection ring
            this.selectionRing.position.x = this.mesh.position.x;
            this.selectionRing.position.z = this.mesh.position.z;
        }
        if (!this.attackTarget && !this.target && !this._hoverEnemy) {
            this.attackRangeRing.visible = false;
            this.attackTargetMarker.visible = false;
            this.holdPointMarker.visible = false;
            this.attackPillar.visible = false;
            this.attackCursor.visible = false;
        }
    }

    moveTowards(targetPos, delta) {
        if (this.movementLocked) return;
        const currentPos = this.mesh.position.clone();
        const direction = new THREE.Vector3().subVectors(targetPos, currentPos);
        const distance = direction.length();
        if (distance < 0.5) return;
        direction.normalize();
        const lookTarget = this.mesh.position.clone().add(direction);
        lookTarget.y = this.mesh.position.y;
        this.mesh.lookAt(lookTarget);
        const moveDistance = this.speed * (this.slowMult ?? 1.0) * delta;
        const nextPos = currentPos.clone();
        const nextPosX = nextPos.clone(); nextPosX.x += direction.x * moveDistance;
        if (!this.checkCollision(nextPosX, this.game)) nextPos.x = nextPosX.x;
        const nextPosZ = nextPos.clone(); nextPosZ.z += direction.z * moveDistance;
        if (!this.checkCollision(nextPosZ, this.game)) nextPos.z = nextPosZ.z;
        this.mesh.position.copy(nextPos);
        this.updateCollider();
        this.selectionRing.position.x = this.mesh.position.x;
        this.selectionRing.position.z = this.mesh.position.z;
    }

    getUnitWorldPosition(unit) {
        const v = new THREE.Vector3();
        if (unit.group && unit.group.isObject3D) return unit.group.getWorldPosition(v);
        if (unit.mesh && unit.mesh.isObject3D) return unit.mesh.getWorldPosition(v);
        if (unit.position && unit.position.isVector3) return unit.position.clone();
        return v.set(0, 0, 0);
    }

    setAttackTarget(unit) {
        this.attackTarget = unit;
        this.target = null; // cancel move
        this.marker.visible = false;
        // Cursor feedback
        try { document.body.style.cursor = 'crosshair'; } catch { }
    }

    clearAttackTarget() {
        this.attackTarget = null;
        try { document.body.style.cursor = 'default'; } catch { }
    }

    onHoverChange(unit) {
        this._hoverEnemy = (unit && unit.team && unit.team !== this.team && !unit.stats?.dead) ? unit : null;
    }

    // (attack-move methods removed per request)

    fireBasicProjectile(target) {
        const startPos = this.mesh.position.clone();
        const to = this.getUnitWorldPosition(target).clone().sub(startPos).normalize();
        const proj = new Projectile(this.scene, startPos, to, (this.stats.attackRange || 10) + 2, 45, 0xffff66, target);
        proj.damage = this.stats.attackDamage || 10;
        proj.damageType = 'physical';
        proj.source = this;
        this.game.addProjectile(proj);
        // Muzzle Flash
        if (this.game.vfx) {
            const PERF = (typeof window !== 'undefined' && window.RIFT_PERF) ? window.RIFT_PERF : {};
            if (PERF.minionVfxLite) this.game.vfx.createExplosion(startPos, 0xffff66, 0.15, { lite: true });
            else this.game.vfx.createExplosion(startPos, 0xffff66, 0.25);
        }
    }

    // Manual fire toward an arbitrary world point (Space-hold quick shots)
    fireAtPoint(point) {
        if (!point) return;
        const startPos = this.mesh.position.clone();
        let dir = point.clone().sub(startPos);
        dir.y = 0;
        if (dir.lengthSq() < 1e-5) dir.set(0, 0, 1);
        dir.normalize();
        const proj = new Projectile(this.scene, startPos, dir, (this.stats.attackRange || 10) + 6, 55, 0xffff66, null);
        proj.damage = this.stats.attackDamage || 10;
        proj.damageType = 'physical';
        proj.source = this;
        this.game.addProjectile(proj);
        if (this.game.vfx) {
            const PERF = (typeof window !== 'undefined' && window.RIFT_PERF) ? window.RIFT_PERF : {};
            if (PERF.minionVfxLite) this.game.vfx.createExplosion(startPos, 0xffff66, 0.15, { lite: true });
            else this.game.vfx.createExplosion(startPos, 0xffff66, 0.25);
        }
    }

    setMovementLocked(locked) {
        this.movementLocked = !!locked;
        if (locked) {
            this.target = null;
            this.marker.visible = false;
        }
    }

    // Passive cleave when basic hitting minions
    onBasicHit(target, dealt, projectile) {
        const PERF = (typeof window !== 'undefined' && window.RIFT_PERF) ? window.RIFT_PERF : {};
        if (!PERF.cleaveEnabled) return;
        if (!target || target.constructor?.name !== 'Minion') return;
        const radius = Math.max(0.5, PERF.cleaveRadius || 3.5);
        const pct = Math.max(0, Math.min(1, PERF.cleavePct || 0.35));
        const center = (projectile && projectile.position) ? projectile.position.clone() : this.mesh.position.clone();
        const myTeam = this.team;
        const enemies = this.game.minions.filter(m => m.active && !m.stats.dead && m.team !== myTeam);
        let any = false;
        for (const m of enemies) {
            if (m === target) continue;
            const d = m.group.position.distanceTo(center);
            if (d <= radius) {
                // Apply reduced damage
                try { m.takeDamage((this.stats.attackDamage || 10) * pct, 'physical'); any = true; } catch { }
            }
        }
        // Cheap ring VFX once when cleave applied
        if (any && this.game.vfx && PERF.minionVfxLite) {
            const ringPos = center.clone(); ringPos.y = 0.08;
            this.game.vfx.createCastRing(ringPos, radius, 0xffdd66, 0.18);
        }
    }

    updateCollider() {
        // Use a slightly shrunken collider to reduce snagging
        const center = this.mesh.position.clone();
        const size = new THREE.Vector3(1.6, 3.5, 1.6);
        this.collider.setFromCenterAndSize(center, size);
    }

    checkCollision(nextPos, game) {
        // Temp shrunken box at nextPos
        const tempBox = new THREE.Box3();
        const size = new THREE.Vector3(1.6, 3.5, 1.6);
        tempBox.setFromCenterAndSize(nextPos.clone(), size);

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

        // 3. Minions: allow passing through to prevent getting stuck in crowds
        // (We may add a small push-out later, but no hard block.)

        return false;
    }

    takeDamage(amount, type = 'physical') {
        if (this.stats.dead) return;

        const dealt = applyDamage(this.stats, amount, type);

        // Only shake the camera when the local champion takes damage
        if (dealt > 0 && this.game?.camera) {
            this.game.camera.shake(0.5, 0.2);
        }

        if (this.stats.dead) {
            this.die();
        }
        return dealt;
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
        this.stats.mana = this.stats.maxMana;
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

    gainXp(amount) {
        this.currentXp = (this.currentXp || 0) + (amount || 0);
        let nextLevel = (this.stats.level || this.level) + 1;
        while (nextLevel <= 18 && this.currentXp >= xpForLevel(nextLevel)) {
            this.levelUp();
            nextLevel++;
        }
    }

    levelUp() {
        const oldHpPct = this.stats.hp / this.stats.maxHp;
        const oldManaPct = (this.stats.mana || 0) / (this.stats.maxMana || 1);
        this.level = Math.min(18, this.level + 1);
        const newStats = computeChampionStats(this.level);
        newStats.hp = Math.max(1, newStats.maxHp * oldHpPct);
        newStats.mana = Math.max(0, newStats.maxMana * oldManaPct);
        this.stats = newStats;
        this.abilityPoints = (this.abilityPoints || 0) + 1;
        // Auto allocate using manager plan (can replace with UI later)
        this.abilityManager.onLevelUp(this.level);
        // VFX: small sparkle on level up
        if (this.game?.vfx) this.game.vfx.createExplosion(this.mesh.position.clone().add(new THREE.Vector3(0, 2, 0)), 0xffff00);
    }
}
