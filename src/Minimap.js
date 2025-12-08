import * as THREE from 'three';

export class Minimap {
    constructor(game) {
        this.game = game;
        const isMobile = window.innerWidth < 768;
        this.size = isMobile ? 140 : 200; // Smaller on mobile
        this.mapScale = 1.0;

        this.element = document.createElement('div');
        this.element.dataset.interactive = 'true';
        this.element.style.position = 'absolute';

        if (isMobile) {
            // Top-right on mobile to clear bottom controls
            this.element.style.top = '10px';
            this.element.style.right = '10px';
            this.element.style.bottom = 'auto';
        } else {
            // Bottom-right on desktop
            this.element.style.bottom = '20px';
            this.element.style.right = '20px';
            this.element.style.top = 'auto';
        }

        this.element.style.width = `${this.size}px`;
        this.element.style.height = `${this.size}px`;
        this.element.style.backgroundColor = 'rgba(0, 0, 0, 0.8)';
        this.element.style.border = '2px solid #444';
        this.element.style.pointerEvents = 'auto';

        this.canvas = document.createElement('canvas');
        this.canvas.dataset.interactive = 'true';
        this.canvas.width = this.size;
        this.canvas.height = this.size;
        this.element.appendChild(this.canvas);
        this.ctx = this.canvas.getContext('2d');

        // Interaction state
        this.isPointerDown = false;
        this.isDragging = false;
        this.dragThreshold = 4; // px
        this.startPos = { x: 0, y: 0 };
        this.pointerId = null;
        this.canvas.style.touchAction = 'none';
        this.canvas.addEventListener('pointerdown', (e) => this.onPointerDown(e));
        this.canvas.addEventListener('pointermove', (e) => this.onPointerMove(e));
        this.canvas.addEventListener('pointerup', (e) => this.onPointerUp(e));
        this.canvas.addEventListener('pointerleave', (e) => this.onPointerUp(e));
        this.canvas.addEventListener('contextmenu', (e) => { e.preventDefault(); e.stopPropagation(); });

        // Cache static map data
        this.staticMapDrawn = false;
        this.offscreenCanvas = document.createElement('canvas');
        this.offscreenCanvas.width = this.size;
        this.offscreenCanvas.height = this.size;
        this.offCtx = this.offscreenCanvas.getContext('2d');
    }

    worldToMap(x, z) {
        // Map world [-187.5, 187.5] to [0, size]
        // World (0,0) is Map (size/2, size/2)
        const mapX = (x + 187.5) / 375 * this.size;
        // Invert Y so positive world Z maps upward on the minimap
        const mapY = this.size - ((z + 187.5) / 375 * this.size);
        return { x: mapX, y: mapY };
    }

    mapToWorld(mx, my) {
        // Inverse of worldToMap
        const clamp = (v, min, max) => Math.max(min, Math.min(max, v));
        const x = clamp(mx, 0, this.size);
        const y = clamp(my, 0, this.size);
        const worldX = (x / this.size) * 375 - 187.5;
        // Invert Y mapping back to world Z
        const worldZ = ((this.size - y) / this.size) * 375 - 187.5;
        return new THREE.Vector3(worldX, 0, worldZ);
    }

    getLocalCoords(event) {
        const rect = this.canvas.getBoundingClientRect();
        const x = event.clientX - rect.left;
        const y = event.clientY - rect.top;
        return { x, y };
    }

    onPointerDown(e) {
        if (e.button !== 0) return; // Left only for MVP
        e.preventDefault();
        e.stopPropagation();
        this.isPointerDown = true;
        this.isDragging = false;
        this.pointerId = e.pointerId;
        this.canvas.setPointerCapture(this.pointerId);
        const { x, y } = this.getLocalCoords(e);
        this.startPos = { x, y };
    }

    onPointerMove(e) {
        if (!this.isPointerDown || e.pointerId !== this.pointerId) return;
        const { x, y } = this.getLocalCoords(e);
        const dx = x - this.startPos.x;
        const dy = y - this.startPos.y;
        if (!this.isDragging && Math.hypot(dx, dy) > this.dragThreshold) {
            this.isDragging = true;
        }
        if (this.isDragging) {
            // Pan camera to current pointer world position
            const world = this.mapToWorld(x, y);
            this.game.camera.setFreeTarget(world);
        }
    }

    onPointerUp(e) {
        if (e.pointerId !== this.pointerId) return;
        e.preventDefault();
        e.stopPropagation();
        const wasDragging = this.isDragging;
        this.isPointerDown = false;
        this.isDragging = false;
        try { this.canvas.releasePointerCapture(this.pointerId); } catch { }
        this.pointerId = null;

        const { x, y } = this.getLocalCoords(e);
        const world = this.mapToWorld(x, y);

        if (!wasDragging) {
            // Click: move champion
            this.game.champion.setTarget(world);
        }
        // After drag or click, re-follow champion
        this.game.camera.followTarget();
    }

    drawStaticMap() {
        const ctx = this.offCtx;
        ctx.fillStyle = '#222';
        ctx.fillRect(0, 0, this.size, this.size);

        // Draw Lanes (Approximation)
        ctx.strokeStyle = '#445544';
        ctx.lineWidth = 15;

        // Mid
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(this.size, this.size);
        ctx.stroke();

        // Top/Bot paths
        ctx.lineWidth = 10;
        ctx.beginPath();
        ctx.moveTo(0, this.size); // Bot Left
        ctx.lineTo(0, 0); // Top Left
        ctx.lineTo(this.size, 0); // Top Right
        ctx.stroke();

        ctx.beginPath();
        ctx.moveTo(0, this.size); // Bot Left
        ctx.lineTo(this.size, this.size); // Bot Right
        ctx.lineTo(this.size, 0); // Top Right
        ctx.stroke();

        // Draw Obstacles
        ctx.fillStyle = '#334433';
        const obstacles = this.game.map.getObstacles();
        // Note: This is tricky because obstacles are Box3s.
        // We can iterate them and draw rects.
        for (const box of obstacles) {
            const min = this.worldToMap(box.min.x, box.min.z);
            const max = this.worldToMap(box.max.x, box.max.z);
            ctx.fillRect(min.x, min.y, max.x - min.x, max.y - min.y);
        }

        this.staticMapDrawn = true;
    }

    update() {
        if (!this.staticMapDrawn) {
            this.drawStaticMap();
        }

        // Clear and draw static map
        this.ctx.drawImage(this.offscreenCanvas, 0, 0);

        // Draw Champion
        const playerPos = this.game.champion.mesh.position;
        const mapPos = this.worldToMap(playerPos.x, playerPos.z);

        // Draw Pathline
        if (this.game.champion.target) {
            const targetPos = this.game.champion.target;
            const mapTarget = this.worldToMap(targetPos.x, targetPos.z);

            this.ctx.strokeStyle = 'rgba(255, 255, 255, 0.5)';
            this.ctx.lineWidth = 2;
            this.ctx.setLineDash([4, 4]);

            this.ctx.beginPath();
            this.ctx.moveTo(mapPos.x, mapPos.y);
            this.ctx.lineTo(mapTarget.x, mapTarget.y);
            this.ctx.stroke();

            this.ctx.setLineDash([]); // Reset
        }

        // Draw Champion
        this.ctx.fillStyle = '#ffff00';
        this.ctx.beginPath();
        this.ctx.arc(mapPos.x, mapPos.y, 4, 0, Math.PI * 2);
        this.ctx.fill();

        // Draw Towers
        if (this.game.map.towers) {
            for (const tower of this.game.map.towers) {
                const tPos = this.worldToMap(tower.position.x, tower.position.z);
                this.ctx.fillStyle = tower.team === 'blue' ? '#0000ff' : '#ff0000';
                this.ctx.strokeStyle = '#ffffff';
                this.ctx.lineWidth = 1;

                this.ctx.beginPath();
                this.ctx.arc(tPos.x, tPos.y, 3, 0, Math.PI * 2);
                this.ctx.fill();
                this.ctx.stroke();
                this.ctx.fill();
                this.ctx.stroke();
            }
        }

        // Draw Minions
        if (this.game.minions) {
            for (const minion of this.game.minions) {
                if (minion.stats.dead) continue;

                const mPos = this.worldToMap(minion.mesh.position.x, minion.mesh.position.z);
                const isBlue = minion.team === 'blue';
                const base = isBlue ? '#4444ff' : '#ff4444';
                const caster = isBlue ? '#66ccff' : '#ff66ff';
                const siege = '#ffaa00';

                if (minion.type === 'siege') {
                    this.ctx.fillStyle = siege;
                    this.ctx.fillRect(mPos.x - 2.5, mPos.y - 2.5, 5, 5);
                } else if (minion.type === 'caster') {
                    this.ctx.fillStyle = caster;
                    this.ctx.beginPath();
                    this.ctx.arc(mPos.x, mPos.y, 2, 0, Math.PI * 2);
                    this.ctx.fill();
                } else {
                    this.ctx.fillStyle = base;
                    this.ctx.beginPath();
                    this.ctx.arc(mPos.x, mPos.y, 2, 0, Math.PI * 2);
                    this.ctx.fill();
                }
            }
        }

        // Draw Camera Viewport (Optional)
        // Simple focus marker for camera look-at point
        const focus = this.game.camera.getFocusPoint();
        if (focus) {
            const f = this.worldToMap(focus.x, focus.z);
            this.ctx.strokeStyle = '#ffffff';
            this.ctx.lineWidth = 1;
            this.ctx.strokeRect(f.x - 6, f.y - 6, 12, 12);
        }
    }
}
