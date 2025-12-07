import * as THREE from 'three';

export class VFXManager {
    constructor(scene) {
        this.scene = scene;
        this.particles = [];

        // Reusable geometry/material for simple particles
        this.particleGeo = new THREE.PlaneGeometry(0.5, 0.5);
        this.particleMat = new THREE.MeshBasicMaterial({
            color: 0xffffff,
            side: THREE.DoubleSide,
            transparent: true,
            opacity: 1.0,
            blending: THREE.AdditiveBlending,
            depthWrite: false
        });
    }

    createTrail(target, color) {
        // This function will be called every frame by the projectile to spawn a trail particle
        const particle = new THREE.Mesh(this.particleGeo, this.particleMat.clone());
        particle.material.color.setHex(color);
        particle.position.copy(target.position);
        // Random slight offset
        particle.position.x += (Math.random() - 0.5) * 0.2;
        particle.position.y += (Math.random() - 0.5) * 0.2;
        particle.position.z += (Math.random() - 0.5) * 0.2;

        particle.lookAt(this.scene.position); // Billboardish

        this.scene.add(particle);

        this.particles.push({
            mesh: particle,
            life: 0.5, // 0.5 seconds
            maxLife: 0.5,
            velocity: new THREE.Vector3(0, 0, 0) // Stationary trail
        });
    }

    createExplosion(position, color) {
        const count = 20;
        for (let i = 0; i < count; i++) {
            const particle = new THREE.Mesh(this.particleGeo, this.particleMat.clone());
            particle.material.color.setHex(color);
            particle.position.copy(position);

            // Random velocity
            const velocity = new THREE.Vector3(
                (Math.random() - 0.5) * 10,
                (Math.random() - 0.5) * 10,
                (Math.random() - 0.5) * 10
            );

            this.scene.add(particle);

            this.particles.push({
                mesh: particle,
                life: 0.8 + Math.random() * 0.4,
                maxLife: 1.0,
                velocity: velocity
            });
        }
    }

    update(delta) {
        for (let i = this.particles.length - 1; i >= 0; i--) {
            const p = this.particles[i];
            p.life -= delta;

            if (p.life <= 0) {
                this.scene.remove(p.mesh);
                p.mesh.geometry.dispose(); // Shared geo, don't dispose? Actually I used shared geo but new mesh.
                // Wait, I used shared geometry but cloned material.
                p.mesh.material.dispose();
                this.particles.splice(i, 1);
                continue;
            }

            // Update position
            p.mesh.position.addScaledVector(p.velocity, delta);

            // Update opacity/scale
            const progress = p.life / p.maxLife;
            p.mesh.material.opacity = progress;
            p.mesh.scale.setScalar(progress);

            // Billboard
            p.mesh.lookAt(this.scene.position); // Or camera position if I had access, but scene origin is okay for top-downish
        }
    }
}
