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
        this.target = target; // Object3D to follow (actually Unit object usually, but here we passed mesh in Tower.js)
        // Wait, Tower.js passed `target.mesh`. We need `target` (the Unit) to access stats.
        // Let's fix Tower.js later or handle it here.
        // Ideally target is the Unit.

        this.active = true;
        this.game = null; // Injected by Game.addProjectile
        this.damage = 0; // Set by source
        this.source = null;
        this.damageType = 'physical';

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
        this.mesh.position.copy(this.position);

        // Light
        this.light = new THREE.PointLight(color, 2, 10);
        this.mesh.add(this.light);

        this.scene.add(this.mesh);
    }

    update(delta) {
        if (!this.active) return;

        // Trail Effect
        if (this.game && this.game.vfx) {
            this.game.vfx.createTrail(this.mesh, this.color);
        }

        if (this.target) {
            // Homing toward target's WORLD position (works for units with groups)
            const targetPos = this.getTargetWorldPosition();
            const dirToTarget = new THREE.Vector3().subVectors(targetPos, this.position).normalize();
            this.direction.copy(dirToTarget);
        }

        const moveDist = this.speed * delta;
        this.position.addScaledVector(this.direction, moveDist);
        this.mesh.position.copy(this.position);

        if (this.position.distanceTo(this.startPos) >= this.range) {
            this.destroy();
        }

        // Collision check with target using world coords + adaptive radius
        if (this.target) {
            const targetPos = this.getTargetWorldPosition();
            const dist = this.position.distanceTo(targetPos);
            const hitRadius = this.getHitRadius(this.target);
            if (dist <= hitRadius) {
                this.destroy();

                // Apply Damage via target API if available, else direct
                let dealt = 0;
                if (this.target.takeDamage) {
                    dealt = this.target.takeDamage(this.damage, this.damageType);
                } else if (this.target.stats) {
                    dealt = applyDamage(this.target.stats, this.damage, this.damageType);
                }
                if (this.game && dealt > 0) {
                    this.game.vfx.createDamageNumber(targetPos, dealt, { color: this.damageType === 'magic' ? '#ff3bff' : '#ff3b3b' });
                }

                // Minion aggro: if a champion damages an enemy champion,
                // nearby enemy minions aggro onto the attacker briefly.
                if (this.game && dealt > 0) {
                    const isTargetChamp = this.target.constructor?.name === 'Champion';
                    const isSourceChamp = this.source && this.source.constructor?.name === 'Champion';
                    if (isTargetChamp && isSourceChamp) {
                        const aggroRadius = 20;
                        for (const m of this.game.minions) {
                            if (!m.active || m.stats.dead) continue;
                            if (m.team !== this.target.team) continue; // only minions allied to the damaged champion
                            const d2 = m.group.position.distanceTo(this.source.mesh.position);
                            if (d2 <= aggroRadius && m.setAggro) {
                                m.setAggro(this.source, 2.5);
                            }
                        }
                    }
                }

                // Visual feedback: Flash target red
                const flashObj = (this.target.mesh || this.target);
                if (flashObj && flashObj.material && flashObj.material.emissive) {
                    const oldEmissive = flashObj.material.emissive.getHex();
                    flashObj.material.emissive.setHex(0xff0000);
                    setTimeout(() => {
                        if (flashObj && flashObj.material) {
                            flashObj.material.emissive.setHex(oldEmissive);
                        }
                    }, 100);
                }

                // Explosion VFX only; camera shake handled in Champion.takeDamage
                if (this.game) {
                    this.game.vfx.createExplosion(this.position, this.color);
                }

                // Rewards on kill if source is champion
                if (this.target.stats && this.target.stats.dead && this.source && this.source === this.game?.champion) {
                    const xp = this.target.xpValue || 0;
                    if (xp > 0 && this.game?.champion?.gainXp) {
                        this.game.champion.gainXp(xp);
                    }
                    const gold = this.target.goldValue || 0;
                    if (gold > 0 && this.game?.economy) {
                        this.game.economy.addCoins(gold);
                    }
                }
            }
        }
    }

    // Resolve the target's WORLD position robustly
    getTargetWorldPosition() {
        const temp = new THREE.Vector3();
        if (!this.target) return this.position.clone();
        if (this.target.group && this.target.group.isObject3D) {
            return this.target.group.getWorldPosition(temp);
        }
        if (this.target.mesh && this.target.mesh.isObject3D) {
            return this.target.mesh.getWorldPosition(temp);
        }
        if (this.target.position && this.target.position.isVector3) {
            return this.target.position.clone();
        }
        if (this.target.isObject3D) {
            return this.target.getWorldPosition(temp);
        }
        return this.position.clone();
    }

    // Approximate hit radius per target type for contact checks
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
        // Light is child, auto removed
    }
}
