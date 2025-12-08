import * as THREE from 'three';
import { FloorAbility } from './FloorAbility.js';

export class VFXManager {
    constructor(scene, renderer = null, camera = null, domRoot = null) {
        this.scene = scene;
        this.renderer = renderer;
        this.camera = camera;
        this.domRoot = domRoot || document.body;
        this.particles = [];
        this.floatTexts = [];
        const PERF = (typeof window !== 'undefined' && window.RIFT_PERF) ? window.RIFT_PERF : null;
        this.trailModulo = (PERF && typeof PERF.trailModulo === 'number') ? Math.max(1, Math.floor(PERF.trailModulo)) : 1;
        this.maxParticles = (PERF && typeof PERF.maxParticles === 'number') ? Math.max(50, Math.floor(PERF.maxParticles)) : 2000;
        this._trailTick = 0;
        this._trailLastTime = new WeakMap(); // per-target last spawn timestamp
        this._missileTrailLastTime = new WeakMap(); // per-target last spawn timestamp

        // Ground (floor) ability effects
        this.floorAbilities = [];

        // Rain system
        this.rain = {
            enabled: false,
            count: 600,
            area: new THREE.Vector3(60, 60, 60), // width, height, depth
            speed: 60,
            points: null,
            geometry: null,
            material: null
        };

        // Reusable geometry/material for simple particles
        this.particleGeo = new THREE.PlaneGeometry(0.5, 0.5);

        // Procedural Glow Texture
        const canvas = document.createElement('canvas');
        canvas.width = 32;
        canvas.height = 32;
        const ctx = canvas.getContext('2d');
        const grad = ctx.createRadialGradient(16, 16, 0, 16, 16, 16);
        grad.addColorStop(0, 'rgba(255, 255, 255, 1)');
        grad.addColorStop(0.2, 'rgba(255, 255, 255, 0.8)');
        grad.addColorStop(0.5, 'rgba(255, 255, 255, 0.2)');
        grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, 32, 32);
        const particleTex = new THREE.CanvasTexture(canvas);

        this.particleMat = new THREE.MeshBasicMaterial({
            map: particleTex,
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
    setPerfConfig(perf) {
        if (!perf) return;
        if (typeof perf.trailModulo === 'number') this.trailModulo = Math.max(1, Math.floor(perf.trailModulo));
        if (typeof perf.maxParticles === 'number') this.maxParticles = Math.max(50, Math.floor(perf.maxParticles));
    }

    // ---- Rain ----
    enableRain(enabled = true, { count = 600, area = new THREE.Vector3(60, 60, 60), speed = 60 } = {}) {
        const r = this.rain;
        r.enabled = !!enabled;
        r.count = count;
        r.area = area.clone();
        r.speed = speed;
        if (r.enabled && !r.points) {
            // Create texture for streaks
            const tex = this._createRainTexture();
            r.material = new THREE.PointsMaterial({
                map: tex,
                transparent: true,
                opacity: 0.25,
                depthWrite: false,
                size: 0.75,
                color: 0x99aaff
            });
            r.geometry = new THREE.BufferGeometry();
            const positions = new Float32Array(r.count * 3);
            for (let i = 0; i < r.count; i++) {
                positions[i * 3 + 0] = (Math.random() - 0.5) * r.area.x;
                positions[i * 3 + 1] = Math.random() * r.area.y;
                positions[i * 3 + 2] = (Math.random() - 0.5) * r.area.z;
            }
            r.geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
            r.points = new THREE.Points(r.geometry, r.material);
            r.points.frustumCulled = false;
            this.scene.add(r.points);
        } else if (!r.enabled) {
            this._disposeRain();
        }
    }

    _disposeRain() {
        const r = this.rain;
        if (r.points) { this.scene.remove(r.points); }
        try { r.geometry?.dispose(); } catch {}
        try { r.material?.map?.dispose(); } catch {}
        try { r.material?.dispose(); } catch {}
        r.points = r.geometry = r.material = null;
    }

    _createRainTexture() {
        const c = document.createElement('canvas');
        c.width = 8; c.height = 32;
        const ctx = c.getContext('2d');
        const g = ctx.createLinearGradient(0, 0, 0, 32);
        g.addColorStop(0, 'rgba(255,255,255,0)');
        g.addColorStop(0.2, 'rgba(255,255,255,0.35)');
        g.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = g;
        ctx.fillRect(3, 0, 2, 32);
        const tex = new THREE.CanvasTexture(c);
        tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
        tex.needsUpdate = true;
        return tex;
    }

    createTrail(target, color) {
        // Per-target throttle and global cap
        if (this.particles.length >= this.maxParticles) return;
        const now = performance.now() * 0.001;
        const last = this._trailLastTime.get(target) || 0;
        // Minimum interval: 1 / (60 / trailModulo). trailModulo=3 -> 20 FPS per target
        const minInterval = (this.trailModulo <= 1) ? (1 / 60) : (this.trailModulo / 60);
        if (now - last < minInterval) return;
        this._trailLastTime.set(target, now);
        // Smoother, smaller trail
        const particle = new THREE.Mesh(this.particleGeo, this.particleMat.clone());
        particle.material.color.setHex(color);
        particle.position.copy(target.position);
        // Tiny offset
        particle.position.x += (Math.random() - 0.5) * 0.1;
        particle.position.y += (Math.random() - 0.5) * 0.1;
        particle.position.z += (Math.random() - 0.5) * 0.1;

        particle.scale.setScalar(0.6); // Smaller
        particle.lookAt(this.scene.position);
        particle.layers.enable(1); // Bloom

        this.scene.add(particle);

        this.particles.push({
            mesh: particle,
            life: 0.2, // Short life
            maxLife: 0.2,
            velocity: new THREE.Vector3(0, 0, 0)
        });
    }

    // Missile-style pixel/smoke trail: denser, tiny white puffs with very short life.
    createMissileTrail(target, { count = 2, size = 0.22, life = 0.12 } = {}) {
        if (this.particles.length >= this.maxParticles) return;
        const now = performance.now() * 0.001;
        const last = this._missileTrailLastTime.get(target) || 0;
        // throttle: roughly 45 FPS per target when trailModulo=1
        const minInterval = (this.trailModulo <= 1) ? (1 / 45) : (this.trailModulo / 45);
        if (now - last < minInterval) return;
        this._missileTrailLastTime.set(target, now);
        for (let i = 0; i < count; i++) {
            if (this.particles.length >= this.maxParticles) break;
            const p = new THREE.Mesh(this.particleGeo, this.particleMat.clone());
            p.material.color.setHex(0xffffff);
            p.position.copy(target.position);
            p.position.x += (Math.random() - 0.5) * 0.05;
            p.position.y += (Math.random() - 0.5) * 0.05;
            p.position.z += (Math.random() - 0.5) * 0.05;
            p.scale.setScalar(size * (0.8 + Math.random() * 0.4));
            p.layers.enable(1);
            this.scene.add(p);
            this.particles.push({
                mesh: p,
                life: life * (0.8 + Math.random() * 0.4),
                maxLife: life,
                velocity: new THREE.Vector3(0, 0, 0)
            });
        }
    }

    createExplosion(position, color, size = 0.5, opts = {}) {
        if (this.particles.length >= this.maxParticles) return;
        // 1. Central Flash
        const flash = new THREE.Mesh(this.particleGeo, this.particleMat.clone());
        flash.material.color.setHex(0xffffff);
        flash.position.copy(position);
        flash.scale.setScalar(size * 2.5);
        flash.layers.enable(1);
        this.scene.add(flash);
        this.particles.push({
            mesh: flash,
            life: opts.lite ? 0.06 : 0.1,
            maxLife: opts.lite ? 0.06 : 0.1,
            velocity: new THREE.Vector3(0, 0, 0)
        });

        // 2. Sparks (Fast, Stretched)
        const sparkCount = (typeof opts.sparkCount === 'number') ? opts.sparkCount : (opts.lite ? 4 : 12);
        for (let i = 0; i < sparkCount; i++) {
            if (this.particles.length >= this.maxParticles) break;
            const spark = new THREE.Mesh(this.particleGeo, this.particleMat.clone());
            spark.material.color.setHex(color);
            spark.position.copy(position);

            // Random direction
            const theta = Math.random() * Math.PI * 2;
            const phi = Math.acos(2 * Math.random() - 1);
            const speed = 8 + Math.random() * 12;
            const velocity = new THREE.Vector3(
                speed * Math.sin(phi) * Math.cos(theta),
                speed * Math.sin(phi) * Math.sin(theta),
                speed * Math.cos(phi)
            );

            // Stretch along velocity
            spark.lookAt(position.clone().add(velocity));
            spark.scale.set(0.2, 0.2, 1.5); // Long and thin (Z is forward?) No, Plane is XY.
            // Plane is XY. We need to scale X or Y.
            // Actually billboard looks at camera usually.
            // For sparks, we want them to align with velocity.
            // We'll handle orientation in update or just let them be "streaks"
            // Let's just make them small round particles moving fast for now, "granular"
            spark.scale.setScalar((opts.lite ? 0.2 : 0.3) * size);

            spark.layers.enable(1);
            this.scene.add(spark);
            this.particles.push({
                mesh: spark,
                life: (opts.lite ? 0.18 : 0.3) + Math.random() * (opts.lite ? 0.12 : 0.3),
                maxLife: opts.lite ? 0.3 : 0.6,
                velocity: velocity
            });
        }

        // 3. Debris (Slow, Round, Granular)
        const debrisCount = (typeof opts.debrisCount === 'number') ? opts.debrisCount : (opts.lite ? 4 : 20);
        for (let i = 0; i < debrisCount; i++) {
            if (this.particles.length >= this.maxParticles) break;
            const p = new THREE.Mesh(this.particleGeo, this.particleMat.clone());
            const c = new THREE.Color(color);
            // Variation
            c.offsetHSL(0, 0, (Math.random() - 0.5) * 0.2);
            p.material.color = c;
            p.position.copy(position);

            p.scale.setScalar((opts.lite ? size * 0.15 : size * (0.2 + Math.random() * 0.3))); // Small
            p.layers.enable(1);

            const speed = 2 + Math.random() * 6;
            const velocity = new THREE.Vector3(
                (Math.random() - 0.5) * speed,
                (Math.random() - 0.5) * speed,
                (Math.random() - 0.5) * speed
            );

            this.scene.add(p);
            this.particles.push({
                mesh: p,
                life: (opts.lite ? 0.25 : 0.5) + Math.random() * (opts.lite ? 0.25 : 0.5),
                maxLife: opts.lite ? 0.5 : 1.0,
                velocity: velocity,
                gravity: 5.0 // Some gravity
            });
        }
    }

    createGroundImpact(position, color, radius = 2.0) {
        if (this.particles.length >= this.maxParticles) return;
        // Shockwave ring
        this.createCastRing(position, radius, color, 0.4);

        // Debris / Dust
        const count = 4; // Reduced from 8
        for (let i = 0; i < count; i++) {
            if (this.particles.length >= this.maxParticles) break;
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
            particle.layers.enable(1); // Bloom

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
            if (p.gravity) p.velocity.y -= p.gravity * delta; // Apply gravity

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

        // Rain update
        const r = this.rain;
        if (r.enabled && r.points && this.camera) {
            const attr = r.geometry.getAttribute('position');
            const arr = attr.array;
            for (let i = 0; i < r.count; i++) {
                const idx = i * 3 + 1; // y
                arr[idx] -= r.speed * delta;
                if (arr[idx] < 0) {
                    arr[idx] = r.area.y;
                    // slight horizontal jitter when respawning
                    const ix = i * 3;
                    arr[ix + 0] = (Math.random() - 0.5) * r.area.x;
                    arr[ix + 2] = (Math.random() - 0.5) * r.area.z;
                }
            }
            attr.needsUpdate = true;
            // Follow camera
            r.points.position.copy(this.camera.position);
        }

        // Floor abilities
        if (this.floorAbilities.length > 0) {
            const now = performance.now() * 0.001;
            for (let i = this.floorAbilities.length - 1; i >= 0; i--) {
                const fa = this.floorAbilities[i];
                fa.update(now);
                if (!fa.active) {
                    this.floorAbilities.splice(i, 1);
                }
            }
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
        if (this.particles.length >= this.maxParticles) return;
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
        mesh.layers.enable(1); // Bloom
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
        beam.layers.enable(1); // Bloom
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

    dispose() {
        // Remove all particles
        for (let i = this.particles.length - 1; i >= 0; i--) {
            const p = this.particles[i];
            try { this.scene.remove(p.mesh); } catch {}
            try { p.mesh.geometry?.dispose(); } catch {}
            try { p.mesh.material?.dispose(); } catch {}
        }
        this.particles.length = 0;
        // Remove overlay
        if (this.overlay && this.overlay.parentNode) {
            try { this.overlay.parentNode.removeChild(this.overlay); } catch {}
        }
        // Remove remaining float texts
        for (let i = this.floatTexts.length - 1; i >= 0; i--) {
            const f = this.floatTexts[i];
            try { if (f.el && f.el.parentNode) f.el.parentNode.removeChild(f.el); } catch {}
        }
        this.floatTexts.length = 0;

        // Rain
        this._disposeRain();
    }

    // Public API: create a soft pulsing glow/rings on the ground for ability telegraphs
    createFloorPulse(position, { color = 0x74ccf4, radius = 6.0, duration = 1.6, ringCount = 2, ringWidth = 0.12, pulseSpeed = 1.6, reflection = false, reflectionTexture = 256, reflectionBlur = 2.0, reflectionMix = 1.0 } = {}) {
        // Limit reflective pulses to avoid many reflectors alive at once (GPU RT budget)
        let allowReflection = !!reflection;
        if (allowReflection) {
            let activeReflectors = 0;
            for (const fa of this.floorAbilities) if (fa.reflector) activeReflectors++;
            if (activeReflectors >= 2) allowReflection = false; // degrade gracefully
        }
        const fx = new FloorAbility(this.scene, position, { color, radius, duration, ringCount, ringWidth, pulseSpeed, reflection: allowReflection, reflectionTexture, reflectionBlur, reflectionMix });
        this.floorAbilities.push(fx);
        return fx;
    }
}
