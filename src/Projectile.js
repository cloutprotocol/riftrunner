import * as THREE from 'three';

export class Projectile {
    constructor(scene, position, direction, range, speed, color) {
        this.scene = scene;
        this.startPos = position.clone();
        this.position = position.clone();
        this.direction = direction.normalize();
        this.range = range;
        this.speed = speed;
        this.active = true;

        const geometry = new THREE.SphereGeometry(0.8, 8, 8);
        const material = new THREE.MeshBasicMaterial({ color: color });
        this.mesh = new THREE.Mesh(geometry, material);
        this.mesh.position.copy(this.position);
        this.scene.add(this.mesh);
    }

    update(delta) {
        if (!this.active) return;

        const moveDist = this.speed * delta;
        this.position.addScaledVector(this.direction, moveDist);
        this.mesh.position.copy(this.position);

        if (this.position.distanceTo(this.startPos) >= this.range) {
            this.destroy();
        }
    }

    destroy() {
        this.active = false;
        this.scene.remove(this.mesh);
        this.mesh.geometry.dispose();
        this.mesh.material.dispose();
    }
}
