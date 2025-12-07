import * as THREE from 'three';

export class FlyoverCameraController {
    constructor(camera, {
        center = new THREE.Vector3(0, 0, 0),
        radius = 140,
        height = 80,
        lapDuration = 60, // seconds per full lap
    } = {}) {
        this.camera = camera; // THREE.Camera instance
        this.center = center;
        this.radius = radius;
        this.height = height;
        this.lapDuration = lapDuration;
        this.time = 0;
    }

    update(delta) {
        this.time += delta;

        const t = (this.time % this.lapDuration) / this.lapDuration; // 0..1
        const angle = t * Math.PI * 2; // full circle

        // Simple circular path around map center
        const x = this.center.x + Math.cos(angle) * this.radius;
        const z = this.center.z + Math.sin(angle) * this.radius;
        const y = this.height;

        this.camera.position.set(x, y, z);
        this.camera.lookAt(this.center);
    }

    reset() {
        this.time = 0;
    }
}
