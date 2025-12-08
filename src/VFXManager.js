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

    createExplosion(position, color, size = 0.5) {
        const count = 8; // Reduced from 20 for performance
        // Create a temporary geometry for this burst if size differs from default
        // Optimization: For now just scale the mesh
        for (let i = 0; i < count; i++) {
            const particle = new THREE.Mesh(this.particleGeo, this.particleMat.clone());
            particle.material.color.setHex(color);
            particle.position.copy(position);
            particle.scale.setScalar(size); // Apply size scaling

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

    createGroundImpact(position, color, radius = 2.0) {
        // Shockwave ring
        this.createCastRing(position, radius, color, 0.4);

        // Debris / Dust
        const count = 4; // Reduced from 8
        for (let i = 0; i < count; i++) {
            const particle = new THREE.Mesh(this.particleGeo, this.particleMat.clone());
            particle.material.color.setHex(color);
            // Start at ground level
            particle.position.copy(position);
            particle.position.y += 0.1;

            // Spread out
            const angle = (i / count) * Math.PI * 2;
            const dist = Math.random() * 1.0;
            particle.position.x += Math.cos(angle) * dist;
            particle.position.z += Math.sin(angle) * dist;

            particle.scale.setScalar(0.3); // Small debris

            // Upward velocity
            const velocity = new THREE.Vector3(
                Math.cos(angle) * 2,
                3 + Math.random() * 2,
                Math.sin(angle) * 2
            );

            this.scene.add(particle);

            this.particles.push({
                mesh: particle,
                life: 0.6,
                maxLife: 0.6,
                velocity: velocity,
                gravity: 9.8 // Apply gravity to debris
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
                if (p.mesh.geometry) p.mesh.geometry.dispose();
                if (p.mesh.material) p.mesh.material.dispose();
                this.particles.splice(i, 1);
                continue;
            }

            // Update position
            p.mesh.position.addScaledVector(p.velocity, delta);

            // Update opacity/scale
            const progress = p.life / p.maxLife;
            p.mesh.material.opacity = progress;
            p.mesh.scale.setScalar(progress);

            // Billboard toward camera
            if (this.camera) {
                p.mesh.lookAt(this.camera.position);
            } else {
                p.mesh.lookAt(this.scene.position);
            }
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

    createHitFlash(targetMesh, color = 0xff0000, duration = 0.1) {
        if (!targetMesh || !targetMesh.material) return;
        // Handle array of materials?
        const mat = targetMesh.material;
        if (!mat.emissive) return;

        const oldColor = mat.emissive.getHex();
        const oldIntensity = mat.emissiveIntensity;

        mat.emissive.setHex(color);
        mat.emissiveIntensity = 2.0;

        setTimeout(() => {
            if (targetMesh && targetMesh.material) {
                mat.emissive.setHex(oldColor);
                mat.emissiveIntensity = oldIntensity;
            }
        }, duration * 1000);
    }

    createCastRing(center, radius, color, duration) {
        const geometry = new THREE.RingGeometry(radius - 0.2, radius, 32);
        const material = new THREE.MeshBasicMaterial({
            color: color,
            side: THREE.DoubleSide,
            transparent: true,
            opacity: 0.8
        });
        const mesh = new THREE.Mesh(geometry, material);
        mesh.position.copy(center);
        mesh.position.y = 0.1;
        mesh.rotation.x = -Math.PI / 2;
        this.scene.add(mesh);

        this.particles.push({
            mesh: mesh,
            life: duration,
            maxLife: duration,
            velocity: new THREE.Vector3(0, 0, 0)
        });
    }

    // Instant beam between two points (e.g., hitscan). Very short-lived.
    createBeam(start, end, color = 0xff3333, duration = 0.06, thickness = 0.06) {
        const dir = new THREE.Vector3().subVectors(end, start);
        const len = Math.max(0.001, dir.length());
        const mid = new THREE.Vector3().addVectors(start, end).multiplyScalar(0.5);
        const geo = new THREE.CylinderGeometry(thickness, thickness, len, 8, 1, true);
        const mat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.95, side: THREE.DoubleSide });
        const beam = new THREE.Mesh(geo, mat);
        beam.position.copy(mid);
        beam.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().normalize());
        this.scene.add(beam);

        this.particles.push({
            mesh: beam,
            life: duration,
            maxLife: duration,
            velocity: new THREE.Vector3(0, 0, 0)
        });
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
