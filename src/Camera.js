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

        this.smoothSpeed = 0.1;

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

    update(force = false) {
        if (this.mode === 'fps') {
            if (this.targetMesh) {
                // Position at head height
                const headPos = this.targetMesh.position.clone().add(this.fpsOffset);
                this.instance.position.copy(headPos);

                // Look forward relative to champion rotation
                // We assume champion mesh rotation.y is the facing direction
                const forward = new THREE.Vector3(0, 0, 1).applyAxisAngle(new THREE.Vector3(0, 1, 0), this.targetMesh.rotation.y);
                const lookTarget = headPos.clone().add(forward);

                // Or just use the champion's lookAt target if available? 
                // Champion.js uses lookAt(target), so rotation is correct.
                // But we want to look slightly down or straight?
                // Let's look at where the champion is looking + some distance

                // Actually, let's just use the rotation of the mesh
                this.instance.quaternion.copy(this.targetMesh.quaternion);
                // Adjust for camera needing to look -Z by default? 
                // ThreeJS cameras look down -Z. If champion looks +Z, we might need rotation.
                // Usually characters look +Z.

                // Let's try simple lookAt first
                const targetLook = this.targetMesh.position.clone().add(new THREE.Vector3(0, 3, 0)).add(forward.multiplyScalar(10));
                this.instance.lookAt(targetLook);
            }
            return;
        }

        const focus = this.getFocusPoint();
        if (focus) {
            // Smooth Zoom
            this.currentZoom += (this.targetZoom - this.currentZoom) * 0.1;

            // Calculate offset based on zoom
            this.offset.copy(this.baseOffset).multiplyScalar(this.currentZoom);

            const targetPos = focus;
            const desiredPos = targetPos.clone().add(this.offset);

            if (force) {
                this.instance.position.copy(desiredPos);
            } else {
                // Smooth Follow
                this.instance.position.lerp(desiredPos, this.smoothSpeed);
            }

            this.instance.lookAt(targetPos);

            // Apply Shake
            if (this.shakeDuration > 0) {
                const shakeX = (Math.random() - 0.5) * this.shakeIntensity;
                const shakeY = (Math.random() - 0.5) * this.shakeIntensity;
                const shakeZ = (Math.random() - 0.5) * this.shakeIntensity;
                this.instance.position.add(new THREE.Vector3(shakeX, shakeY, shakeZ));
                this.shakeDuration -= 0.016; // Approx delta
            }
        }
    }
}
