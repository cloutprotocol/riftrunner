import * as THREE from 'three';

export class Camera {
    constructor(targetMesh) {
        this.targetMesh = targetMesh;

        // Zoom settings
        this.minZoom = 1.0;
        this.maxZoom = 2.0;
        this.currentZoom = 1.0;
        this.targetZoom = 1.0;

        // Base offset (closest zoom)
        this.baseOffset = new THREE.Vector3(-30, 40, -30);
        this.offset = this.baseOffset.clone();

        this.instance = new THREE.PerspectiveCamera(
            60,
            window.innerWidth / window.innerHeight,
            0.1,
            1000
        );

        // Event Listener for Zoom
        window.addEventListener('wheel', (e) => this.onScroll(e));

        // Touch Events for Pinch-to-Zoom
        this.touchStartDist = 0;
        window.addEventListener('touchstart', (e) => this.onTouchStart(e), { passive: false });
        window.addEventListener('touchmove', (e) => this.onTouchMove(e), { passive: false });

        this.update(true); // Force immediate update first time
    }

    onScroll(event) {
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

    update(force = false) {
        if (this.targetMesh) {
            // Smooth Zoom
            this.currentZoom += (this.targetZoom - this.currentZoom) * 0.1;

            // Calculate offset based on zoom
            this.offset.copy(this.baseOffset).multiplyScalar(this.currentZoom);

            const targetPos = this.targetMesh.position.clone();
            const desiredPos = targetPos.clone().add(this.offset);

            if (force) {
                this.instance.position.copy(desiredPos);
            } else {
                // Smooth Follow
                this.instance.position.lerp(desiredPos, 0.1);
            }

            this.instance.lookAt(targetPos);
        }
    }
}
