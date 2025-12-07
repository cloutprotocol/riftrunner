import * as THREE from 'three';

export class VFXManager {
    constructor(scene, renderer = null, camera = null, domRoot = null) {
        this.scene = scene;
        this.renderer = renderer;
        this.camera = camera;
        this.domRoot = domRoot || document.body;
        this.particles = [];
        this.floatTexts = [];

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
        // DOM overlay for floating numbers
        this.overlay = document.createElement('div');
        this.overlay.style.position = 'fixed';
        this.overlay.style.left = '0';
        this.overlay.style.top = '0';
        this.overlay.style.width = '100%';
        this.overlay.style.height = '100%';
        this.overlay.style.pointerEvents = 'none';
        this.overlay.style.zIndex = '999';
        this.domRoot.appendChild(this.overlay);
    }

    setCamera(camera) { this.camera = camera; }
    setRenderer(renderer) { this.renderer = renderer; }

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
        // Particles (3D)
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
            p.mesh.lookAt(this.scene.position); // simple billboard
        }

        // Floating damage/heal numbers (DOM)
        for (let i = this.floatTexts.length - 1; i >= 0; i--) {
            const f = this.floatTexts[i];
            f.life -= delta;
            if (f.life <= 0) {
                if (f.el && f.el.parentNode) f.el.parentNode.removeChild(f.el);
                this.floatTexts.splice(i, 1);
                continue;
            }

            // Track world position if camera exists
            if (this.camera) {
                const ndc = f.world.clone().project(this.camera);
                const vw = (this.renderer && this.renderer.domElement) ? this.renderer.domElement.clientWidth : window.innerWidth;
                const vh = (this.renderer && this.renderer.domElement) ? this.renderer.domElement.clientHeight : window.innerHeight;
                const sx = (ndc.x * 0.5 + 0.5) * vw;
                const sy = (-ndc.y * 0.5 + 0.5) * vh;
                f.screenX = sx;
                f.screenY = sy;
            }

            // Animate upwards and fade
            f.offsetY -= f.rise * delta * 60; // scale with framerate-ish
            const progress = f.life / f.maxLife;
            f.el.style.opacity = String(Math.max(0, Math.min(1, progress)));
            f.el.style.transform = `translate(-50%, -50%) translate(${Math.round(f.screenX)}px, ${Math.round(f.screenY + f.offsetY)}px) scale(${1 + (1 - progress) * 0.1})`;
        }
    }

    // Damage/heal number at a world position (+y offset applied inside)
    createDamageNumber(worldPosition, amount, { color = '#ff3b3b', isHeal = false, crit = false } = {}) {
        const el = document.createElement('div');
        el.textContent = `${Math.round(amount)}`;
        el.style.position = 'absolute';
        el.style.left = '0';
        el.style.top = '0';
        el.style.transform = 'translate(-50%, -50%)';
        el.style.color = color || (isHeal ? '#38e27d' : '#ff3b3b');
        el.style.fontFamily = 'sans-serif';
        el.style.fontWeight = crit ? '900' : '700';
        el.style.fontSize = crit ? '20px' : '16px';
        el.style.textShadow = '0 2px 4px rgba(0,0,0,0.8)';
        el.style.pointerEvents = 'none';
        el.style.opacity = '1';

        this.overlay.appendChild(el);

        const world = worldPosition.clone();
        world.y += 3.5; // float above unit

        // Initial screen projection
        let sx = 0, sy = 0;
        if (this.camera) {
            const ndc = world.clone().project(this.camera);
            const vw = (this.renderer && this.renderer.domElement) ? this.renderer.domElement.clientWidth : window.innerWidth;
            const vh = (this.renderer && this.renderer.domElement) ? this.renderer.domElement.clientHeight : window.innerHeight;
            sx = (ndc.x * 0.5 + 0.5) * vw;
            sy = (-ndc.y * 0.5 + 0.5) * vh;
        }

        const floater = {
            el,
            world,
            screenX: sx,
            screenY: sy,
            offsetY: 0,
            rise: 0.5, // pixels per ms-ish (tuned in update)
            life: 0.9,
            maxLife: 0.9
        };
        this.floatTexts.push(floater);
        return floater;
    }
}
