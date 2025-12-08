import * as THREE from 'three';

export class Camera {
    constructor(targetMesh) {
        this.targetMesh = targetMesh;

        // Zoom settings
        this.minZoom = 0.5;
        this.maxZoom = 2.0;
        this.currentZoom = 1.0;
        this.targetZoom = 1.0;

        // Shake settings
        this.shakeDuration = 0;
        this.shakeIntensity = 0;

        // Base offset
        this.baseOffset = new THREE.Vector3(-30, 40, -30);
        this.offset = this.baseOffset.clone();

        // Follow/Free state
        this.follow = true; // follow targetMesh by default
        this.freeTarget = null; // world-space point when not following

        this.instance = new THREE.PerspectiveCamera(
            60,
            window.innerWidth / window.innerHeight,
            0.1,
            1000
        );

        // Time-constant smoothing (seconds^-1)
        this.smoothLambda = 6.0; // higher = snappier, frame-rate independent

        // Event Listener for Zoom
        window.addEventListener('wheel', (e) => this.onScroll(e));

        // Touch Events for Pinch-to-Zoom
        this.touchStartDist = 0;
        window.addEventListener('touchstart', (e) => this.onTouchStart(e), { passive: false });
        window.addEventListener('touchmove', (e) => this.onTouchMove(e), { passive: false });

        // Mode: 'isometric' or 'fps'
        this.mode = 'isometric';
        this.fpsOffset = new THREE.Vector3(0, 3, 0); // Head height
        this.fpsLookAtOffset = new THREE.Vector3(0, 3, 10); // Look forward

        this.update(true); // Force immediate update first time
    }

    toggleFPS() {
        this.mode = this.mode === 'isometric' ? 'fps' : 'isometric';
        if (this.mode === 'fps') {
            this.follow = true; // Force follow in FPS
        }
    }

    onScroll(event) {
        if (this.mode === 'fps') return; // No zoom in FPS
        const zoomSpeed = 0.001;
        this.targetZoom += event.deltaY * zoomSpeed;
        this.targetZoom = Math.max(this.minZoom, Math.min(this.maxZoom, this.targetZoom));
    }

    getTouchDistance(event) {
        return Math.hypot(
            event.touches[0].pageX - event.touches[1].pageX,
            event.touches[0].pageY - event.touches[1].pageY
        );
    }

    onTouchStart(event) {
        if (event.touches.length === 2) {
            this.touchStartDist = this.getTouchDistance(event);
        }
    }

    onTouchMove(event) {
        if (event.touches.length === 2) {
            const dist = this.getTouchDistance(event);
            const delta = this.touchStartDist - dist; // Positive if pinching in (distance shrinking) -> Zoom Out (increase targetZoom)

            const sensitivity = 0.005;
            this.targetZoom += delta * sensitivity;
            this.targetZoom = Math.max(this.minZoom, Math.min(this.maxZoom, this.targetZoom));

            this.touchStartDist = dist; // Update for next frame
        }
    }

    isFollowing() {
        return this.follow;
    }

    followTarget() {
        this.follow = true;
        this.freeTarget = null;
    }

    setFreeTarget(point) {
        this.follow = false;
        this.freeTarget = point.clone();
    }

    getFocusPoint() {
        if (!this.follow && this.freeTarget) return this.freeTarget.clone();
        if (this.targetMesh) return this.targetMesh.position.clone();
        return new THREE.Vector3(0, 0, 0);
    }

    shake(intensity, duration) {
        this.shakeIntensity = intensity;
        this.shakeDuration = duration;
    }

    pulseZoom(amount = 0.2, duration = 0.2) {
        this.pulseAmount = amount;
        this.pulseTime = duration;
        this.pulseElapsed = 0;
    }

    update(force = false) {
        // We need delta for shake, but update() signature in Game.js is update(delta, walls).
        // Wait, Game.js calls camera.update() without arguments.
        // I need to update Game.js to pass delta to camera.update(delta).
        // For now, I'll assume delta is passed or use a fixed value if not.
        // Actually, let's change the signature to update(delta).
        const delta = typeof force === 'number' ? Math.min(0.05, Math.max(0.001, force)) : 0.016;
        const isForce = typeof force === 'boolean' ? force : false;
        const damp = (lambda, dt) => 1 - Math.exp(-lambda * dt);

        if (this.mode === 'fps') {
            if (this.targetMesh) {
                const headPos = this.targetMesh.position.clone().add(this.fpsOffset);
                this.instance.position.copy(headPos);
                this.instance.quaternion.copy(this.targetMesh.quaternion);
                const forward = new THREE.Vector3(0, 0, 1).applyAxisAngle(new THREE.Vector3(0, 1, 0), this.targetMesh.rotation.y);
                const targetLook = this.targetMesh.position.clone().add(new THREE.Vector3(0, 3, 0)).add(forward.multiplyScalar(10));
                this.instance.lookAt(targetLook);
            }
            return;
        }

        const focus = this.getFocusPoint();
        if (focus) {
            // Pulse Zoom Logic
            let pulseOffset = 0;
            if (this.pulseTime > 0 && this.pulseElapsed < this.pulseTime) {
                this.pulseElapsed += delta;
                const progress = this.pulseElapsed / this.pulseTime;
                // Sine wave pulse: 0 -> 1 -> 0
                pulseOffset = Math.sin(progress * Math.PI) * this.pulseAmount;
            }

            // Smooth Zoom
            const targetZ = this.targetZoom - pulseOffset; // Zoom in means smaller value? No, offset multiplier.
            // this.offset = baseOffset * zoom. So smaller zoom = closer? 
            // Usually zoom 1.0 is normal. Zoom 0.5 is closer. Zoom 2.0 is far.
            // So pulseZoom(0.2) should probably make it 0.8 (closer).
            // Let's say pulseZoom(0.2) means zoom * (1.0 - 0.2).

            // Zoom smoothing (delta-based)
            this.currentZoom += (targetZ - this.currentZoom) * damp(8.0, delta);

            // Calculate offset based on zoom
            this.offset.copy(this.baseOffset).multiplyScalar(this.currentZoom);

            const targetPos = focus;
            const desiredPos = targetPos.clone().add(this.offset);

            if (isForce) {
                this.instance.position.copy(desiredPos);
            } else {
                this.instance.position.lerp(desiredPos, damp(this.smoothLambda, delta));
            }

            this.instance.lookAt(targetPos);

            // Apply Shake (Delta-based)
            if (this.shakeDuration > 0) {
                const shakeX = (Math.random() - 0.5) * this.shakeIntensity;
                const shakeY = (Math.random() - 0.5) * this.shakeIntensity;
                const shakeZ = (Math.random() - 0.5) * this.shakeIntensity;
                this.instance.position.add(new THREE.Vector3(shakeX, shakeY, shakeZ));
                this.shakeDuration -= delta;
            }
        }
    }
}
