export class Minimap {
    constructor(game) {
        this.game = game;
        this.size = 200; // px
        this.mapScale = 1.0; // Scale factor

        this.element = document.createElement('div');
        this.element.style.position = 'absolute';
        this.element.style.bottom = '20px';
        this.element.style.right = '20px';
        this.element.style.width = `${this.size}px`;
        this.element.style.height = `${this.size}px`;
        this.element.style.backgroundColor = 'rgba(0, 0, 0, 0.8)';
        this.element.style.border = '2px solid #444';
        this.element.style.pointerEvents = 'auto'; // Allow interaction if needed later

        this.canvas = document.createElement('canvas');
        this.canvas.width = this.size;
        this.canvas.height = this.size;
        this.element.appendChild(this.canvas);
        this.ctx = this.canvas.getContext('2d');

        // Cache static map data
        this.staticMapDrawn = false;
        this.offscreenCanvas = document.createElement('canvas');
        this.offscreenCanvas.width = this.size;
        this.offscreenCanvas.height = this.size;
        this.offCtx = this.offscreenCanvas.getContext('2d');
    }

    worldToMap(x, z) {
        // Map world [-100, 100] to [0, size]
        // World (0,0) is Map (size/2, size/2)
        const mapX = (x + 100) / 200 * this.size;
        const mapY = (z + 100) / 200 * this.size;
        return { x: mapX, y: mapY };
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
            }
        }

        // Draw Camera Viewport (Optional)
        // Could project camera frustum, but simple rect is enough for now
    }
}
