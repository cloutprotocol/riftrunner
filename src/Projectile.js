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
            // Homing Logic
            // If target is a Mesh (from old code), use it. If it's a Unit, use .mesh.
            const targetMesh = this.target.mesh || this.target;
            const targetPos = targetMesh.position.clone();
            // targetPos.y = this.position.y; // REMOVED: Allow 3D homing to strike character center

            const dirToTarget = new THREE.Vector3().subVectors(targetPos, this.position).normalize();
            // Steer towards target (perfect homing for now)
            this.direction.copy(dirToTarget);
        }

        const moveDist = this.speed * delta;
        this.position.addScaledVector(this.direction, moveDist);
        this.mesh.position.copy(this.position);

        if (this.position.distanceTo(this.startPos) >= this.range) {
            this.destroy();
        }

        // Simple collision check with target if homing
        if (this.target) {
            const targetMesh = this.target.mesh || this.target;
            // Check distance to target center (assuming target is ~2 units tall, center at y=2)
            // Champion mesh is at y=2, so target.position is center.
            const dist = this.position.distanceTo(targetMesh.position);
            if (dist < 1.5) { // Increased hit radius slightly
                this.destroy();

                // Apply Damage
                // We need the Unit object to apply damage to stats.
                // If this.target is the mesh, we can't easily get the stats unless we link them.
                // Tower.js passed `target.mesh`. I should update Tower.js to pass the Unit.
                // But for now, let's see if we can hack it or if I should fix Tower.js first.
                // I'll fix Tower.js to pass the Unit, so `this.target` is the Unit.

                if (this.target.stats) {
                    applyDamage(this.target.stats, this.damage);
                    console.log(`Hit! Target HP: ${this.target.stats.hp}`);
                }

                // Visual feedback: Flash target red
                if (targetMesh.material && targetMesh.material.emissive) {
                    const oldEmissive = targetMesh.material.emissive.getHex();
                    targetMesh.material.emissive.setHex(0xff0000);
                    setTimeout(() => {
                        if (targetMesh && targetMesh.material) {
                            targetMesh.material.emissive.setHex(oldEmissive);
                        }
                    }, 100);
                }

                // Camera Shake & Explosion
                if (this.game) {
                    this.game.vfx.createExplosion(this.position, this.color);
                    this.game.camera.shake(0.5, 0.2); // Intensity, Duration
                }
            }
        }
    }

    destroy() {
        this.active = false;
        this.scene.remove(this.mesh);
        this.mesh.geometry.dispose();
        this.mesh.material.dispose();
        // Light is child, auto removed
    }
}
