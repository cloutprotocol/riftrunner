import * as THREE from 'three';

export class Projectile {
    constructor(scene, position, direction, range, speed, color, target = null) {
        this.scene = scene;
        this.startPos = position.clone();
        this.position = position.clone();
        this.direction = direction.normalize();
        this.range = range;
        this.speed = speed;
        this.color = color;
        this.target = target; // Object3D to follow
        this.active = true;
        this.game = null; // Injected by Game.addProjectile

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
            const targetPos = this.target.position.clone();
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
            // Check distance to target center (assuming target is ~2 units tall, center at y=2)
            // Champion mesh is at y=2, so target.position is center.
            const dist = this.position.distanceTo(this.target.position);
            if (dist < 1.5) { // Increased hit radius slightly
                this.destroy();
                // Visual feedback: Flash target red
                if (this.target.material && this.target.material.emissive) {
                    const oldEmissive = this.target.material.emissive.getHex();
                    this.target.material.emissive.setHex(0xff0000);
                    setTimeout(() => {
                        if (this.target && this.target.material) {
                            this.target.material.emissive.setHex(oldEmissive);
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
